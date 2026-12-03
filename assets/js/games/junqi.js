"use strict";

WorkTimeApp.games.register({
  id: "game-junqi",
  nameKey: "games.junqi.name",
  descriptionKey: "games.junqi.description",
  icon: "game-junqi",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.junqiRules;
    const id = "game-junqi";
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const t = (key, params) =>
      WorkTimeApp.i18n.t(
        (["setup", "local", "victory"].includes(key)
          ? "games.reversi."
          : "games.junqi.") + key,
        params,
      );
    const shared = (key) => WorkTimeApp.i18n.t("games.gomoku." + key);
    const sideName = (side) =>
      WorkTimeApp.i18n.t("games.jungle." + (side === 1 ? "red" : "blue"));
    const coordinate = (p) => "ABCDE"[p % 5] + (Math.floor(p / 5) + 1);
    let save = {},
      saveFailed = false;
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw !== null) save = archive.normalize(id, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let match = save.state,
      state = match ? R.restoreMatch(match) : R.create();
    let layout = match && R.deal(match.seed),
      selected = -1;
    let setupOpen = !match,
      paused = false,
      disposed = false;
    let difficulty = match?.difficulty ?? "normal";
    let focus = (match?.path.at(-1) ?? 0) % 60;
    let task = null,
      history,
      snapshot,
      resultTimer;
    function node(parent, tag, className = "") {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      parent.append(element);
      return element;
    }
    const root = node(container, "section", "game-junqi game-session");
    const catalog = G.createLevelPage(
      root,
      "junqi-setup",
      signal,
      "games.reversi.setup",
    );
    function button(parent, action, callback) {
      const element = node(parent, "button", "game-button");
      element.type = "button";
      element.dataset.junqiAction = action;
      element.addEventListener(
        "click",
        () => {
          if (
            !paused &&
            !disposed &&
            !signal.aborted &&
            !history?.active &&
            !prompt.isOpen()
          )
            callback();
        },
        { signal },
      );
      return element;
    }
    const aiMode = button(catalog.categories, "ai", () =>
      difficultyButtons[0].focus(),
    );
    aiMode.setAttribute("aria-controls", catalog.entries.id);
    const local = button(catalog.categories, "local", () => start("local", 1));
    const setup = node(catalog.entries, "div", "gomoku-match-setup");
    const setupHeading = node(setup, "h3", "gomoku-level-title");
    const description = node(setup, "p", "gomoku-detail");
    const difficultyLabel = node(setup, "h4", "gomoku-start-title");
    const choices = node(setup, "div", "gomoku-difficulties");
    const levels = ["normal", "hard", "master"];
    const difficultyButtons = levels.map((level) =>
      button(choices, level, () => {
        difficulty = level;
        render();
      }),
    );
    const startLabel = node(setup, "h4", "gomoku-start-title");
    const starts = node(setup, "div", "gomoku-start-options");
    const red = button(starts, "start-red", () => start("ai", 1));
    const blue = button(starts, "start-blue", () => start("ai", 2));
    const play = node(root, "div", "gomoku-play");
    const stage = node(play, "div", "gomoku-stage");
    const frame = node(stage, "div", "junqi-frame");
    const board = node(frame, "div", "junqi-board");
    WorkTimeApp.ui.native.setGroup(board);
    const svgNS = "http://www.w3.org/2000/svg";
    const art = document.createElementNS(svgNS, "svg");
    art.setAttribute("viewBox", "0 0 500 772");
    art.setAttribute("aria-hidden", "true");
    board.append(art);
    const x = (p) => 54 + 98 * (p % 5),
      y = (p) => 34 + 61 * Math.floor(p / 5) + (p >= 30 ? 33 : 0);
    function shape(tag, attributes) {
      const el = document.createElementNS(svgNS, tag);
      for (const [key, value] of Object.entries(attributes))
        el.setAttribute(key, value);
      art.append(el);
    }
    for (const [network, type] of [
      [R.road, "road"],
      [R.rail, "rail"],
      [R.rail, "sleepers"],
    ])
      network.forEach((stops, p) =>
        stops
          .filter((q) => q > p)
          .forEach((q) =>
            shape("line", {
              x1: x(p),
              y1: y(p),
              x2: x(q),
              y2: y(q),
              class: type,
            }),
          ),
      );
    const cells = Array.from({ length: 60 }, (_, p) => {
      if (R.camps.has(p))
        shape("circle", { cx: x(p), cy: y(p), r: 22, class: "camp" });
      else
        shape("rect", {
          x: x(p) - 19,
          y: y(p) - 12,
          width: 38,
          height: 24,
          rx: 5,
          class: "station",
        });
      const cell = node(board, "button", "junqi-cell");
      cell.type = "button";
      cell.style.left = x(p) / 5 + "%";
      cell.style.top = y(p) / 7.72 + "%";
      const stone = node(cell, "span", "junqi-piece");
      cell.addEventListener(
        "focus",
        () => {
          cells[focus].cell.tabIndex = -1;
          focus = p;
          cell.tabIndex = 0;
        },
        { signal },
      );
      cell.addEventListener(
        "click",
        () => {
          if (
            !available() ||
            state.status !== "playing" ||
            (match.mode === "ai" && match.human !== state.turn)
          )
            return;
          const moves = R.actions(state);
          if (moves.includes(p)) makeMove(p);
          else if (selected >= 0 && moves.includes(R.encode(selected, p)))
            makeMove(R.encode(selected, p));
          else {
            selected =
              p !== selected &&
              moves.some((a) => a >= 60 && Math.floor(a / 60) - 1 === p)
                ? p
                : -1;
            render();
          }
        },
        { signal },
      );
      return { cell, stone };
    });
    board.addEventListener(
      "keydown",
      (event) => {
        const offset = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[event.key];
        if (!offset || !available()) return;
        event.preventDefault();
        cells[
          Math.min(11, Math.max(0, Math.floor(focus / 5) + offset[1])) * 5 +
            Math.min(4, Math.max(0, (focus % 5) + offset[0]))
        ].cell.focus();
      },
      { signal },
    );
    const result = node(frame, "div", "gomoku-result");
    result.setAttribute("aria-hidden", "true");
    result.hidden = true;
    const brush = WorkTimeApp.ui.mountBrushResult(result, "gomoku", signal);
    const controls = node(play, "div", "gomoku-controls");
    const heading = node(controls, "h3", "gomoku-level-title");
    const score = node(controls, "div", "junqi-score");
    const scores = [1, 2].map((side) => {
      const item = node(score, "span");
      item.dataset.side = String(side);
      return { label: node(item, "span"), count: node(item, "strong") };
    });
    const feedback = node(controls, "div", "gomoku-feedback");
    const status = node(feedback, "p", "gomoku-status");
    status.setAttribute("role", "status");
    const thinking = G.createThinkingIndicator(controls, "gomoku-thinking");
    const actions = node(controls, "div", "gomoku-actions");
    const undo = button(actions, "undo", () => {
      const length = R.undoLength(match);
      if (length < 0) return;
      cancel();
      if (save.matchSession?.recorded)
        save.matchSession = archive.newMatchSession();
      match = { ...match, path: match.path.slice(0, length) };
      state = R.restoreMatch(match);
      selected = -1;
      focus = (match.path.at(-1) ?? 0) % 60;
      persist();
      advance();
    });
    const restart = button(actions, "restart", () => prompt.open(restart));
    const settings = button(actions, "setup", () => {
      cancel();
      setupOpen = true;
      difficulty = match.difficulty;
      render();
      catalog.back.focus();
    });
    const actionLabels = [
      [undo, "undo"],
      [restart, "restart-alt"],
      [settings, "grid-4x4"],
    ].map(([el, icon]) => {
      el.append(G.createIcon(icon));
      return node(el, "span", "gomoku-action-label");
    });
    const warning = node(root, "p", "gomoku-warning");
    warning.setAttribute("role", "status");
    const prompt = G.createRestartPrompt({
      host: stage,
      signal,
      onOpen() {
        cancel();
        render();
      },
      onCancel: advance,
      onConfirm() {
        start(match.mode, match.human, match.difficulty);
      },
    });
    function persist() {
      save.version = 1;
      save.state = match;
      save.status = state.status;
      if (state.status !== "playing")
        archive.recordMatch(save, id, match, match.path);
      try {
        storage.setItem(archive.keys[id], JSON.stringify(save));
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
    }
    function start(mode, human, level = difficulty) {
      cancel();
      match = {
        mode,
        human,
        difficulty: level,
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
        path: [],
      };
      layout = R.deal(match.seed);
      selected = -1;
      state = R.create();
      save.matchSession = archive.newMatchSession();
      focus = 19;
      setupOpen = false;
      persist();
      advance();
      cells[focus].cell.focus();
    }
    function available() {
      return (
        !paused &&
        !disposed &&
        !signal.aborted &&
        !document.hidden &&
        !setupOpen &&
        !history?.active &&
        !prompt.isOpen()
      );
    }
    function cancel() {
      for (const animation of board.getAnimations?.({ subtree: true }) ?? [])
        animation.cancel();
      task?.worker?.terminate();
      task?.pace.cancel();
      clearTimeout(task?.timer);
      task = null;
      clearTimeout(resultTimer);
      result.hidden = true;
    }
    function advance() {
      if (
        available() &&
        state.status === "playing" &&
        match.mode === "ai" &&
        match.human !== state.turn &&
        !task
      ) {
        const request = {
          pace: G.createThinkTurn({
            simple: R.actions(state).length === 1,
            advanced: match.difficulty !== "normal",
          }),
        };
        task = request;
        // A blocked or unavailable worker still leaves offline play usable.
        function finish(square) {
          if (task !== request || request.finished) return;
          request.finished = true;
          clearTimeout(request.timer);
          request.worker?.terminate();
          request.pace.wait(() => {
            if (task !== request || !available()) return;
            task = null;
            makeMove(
              R.actions(state).includes(square)
                ? square
                : G.junqiAI.choose(R, state, "normal"),
            );
          });
        }
        try {
          request.worker = G.junqiAI.createWorker();
          request.worker.onmessage = (event) => finish(event.data);
          request.worker.onerror = () => finish(null);
          request.timer = setTimeout(() => finish(null), 3500);
          request.worker.postMessage({
            state,
            difficulty: match.difficulty,
          });
        } catch {
          finish(null);
        }
      }
      render();
    }
    function makeMove(square) {
      if (!R.actions(state).includes(square)) return;
      const next = R.apply(state, square, layout[square]);
      selected = -1;
      if (!next) return;
      const previous = state.board;
      state = next;
      match = { ...match, path: [...match.path, square] };
      persist();
      advance();
      for (const [p, { stone }] of cells.entries()) {
        if (previous[p] === state.board[p]) continue;
        stone.animate?.(
          square < 60
            ? [{ transform: "rotateY(90deg)" }, { transform: "rotateY(0)" }]
            : [{ opacity: 0.45 }, { opacity: 1 }],
          { duration: 180, easing: "ease-out" },
        );
      }
      if (state.status !== "playing") {
        const outcome = !state.winner
          ? "draw"
          : match.mode === "local" || state.winner === match.human
            ? "win"
            : "loss";
        brush.paint("assets/images/gomoku/" + outcome + "-brush.png");
        result.hidden = false;
        resultTimer = setTimeout(() => {
          result.hidden = true;
        }, 2100);
      }
    }
    function render() {
      root.dataset.playing = String(!setupOpen);
      catalog.page.hidden = !setupOpen;
      play.hidden = setupOpen;
      warning.hidden = !saveFailed;
      warning.textContent = shared("saveFailed");
      (setupOpen ? setup : feedback).append(warning);
      history?.render();
      if (setupOpen) {
        catalog.refresh();
        catalog.setReturn(
          match
            ? () => {
                setupOpen = false;
                advance();
                cells[focus].cell.focus();
              }
            : null,
        );
        aiMode.textContent = setupHeading.textContent = shared("ai");
        aiMode.setAttribute("aria-pressed", "true");
        local.textContent = t("local");
        description.textContent = t("rules");
        difficultyLabel.textContent = shared("difficulty");
        for (const [i, el] of difficultyButtons.entries()) {
          el.textContent = shared("ai" + levels[i]);
          el.setAttribute("aria-pressed", String(levels[i] === difficulty));
        }
        startLabel.textContent = shared("startMatch");
        red.textContent = t("redFirst");
        blue.textContent = t("blueSecond");
        return;
      }
      heading.textContent =
        match.mode === "local"
          ? t("local")
          : [
              shared("ai"),
              shared("ai" + match.difficulty),
              shared(match.human === 1 ? "first" : "second"),
            ].join(" · ");
      for (const [i, item] of scores.entries()) {
        item.label.textContent = sideName(i + 1);
        item.count.textContent = String(
          state.board.filter((v) => v && v !== R.hidden && R.side(v) === i + 1)
            .length,
        );
      }
      const turn =
        state.status === "draw"
          ? shared("draw")
          : state.winner
            ? t("victory", { side: sideName(state.winner) })
            : task
              ? shared("thinking")
              : t("turn", { side: sideName(state.turn) });
      status.textContent = turn;
      thinking.toggleAttribute("data-active", !!task);
      thinking.dataset.side = state.turn === 1 ? "black" : "white";
      actionLabels[0].textContent = shared("undo");
      actionLabels[1].textContent = shared("restart");
      actionLabels[2].textContent = t("setup");
      undo.disabled = R.undoLength(match) < 0;
      board.setAttribute("aria-label", t("name"));
      board.setAttribute("aria-busy", String(!!task));
      const moves = R.actions(state);
      const names = t("ranks").split("|");
      for (const [p, { cell, stone }] of cells.entries()) {
        const unit = state.board[p],
          covered = unit === R.hidden;
        const legal = selected >= 0 && moves.includes(R.encode(selected, p));
        stone.hidden = !unit;
        stone.textContent = covered
          ? "★"
          : unit
            ? names[Math.abs(unit) - 1]
            : "";
        cell.dataset.side = covered
          ? "hidden"
          : unit
            ? String(R.side(unit))
            : "";
        cell.classList.toggle("is-target", legal);
        cell.classList.toggle(
          "is-last",
          match.path.length > 0 && match.path.at(-1) % 60 === p,
        );
        cell.setAttribute("aria-pressed", String(selected === p));
        cell.tabIndex = focus === p ? 0 : -1;
        const label = covered
          ? t("covered")
          : unit
            ? sideName(R.side(unit)) + " " + stone.textContent
            : shared("empty");
        cell.setAttribute(
          "aria-label",
          [coordinate(p), label, legal ? t("target") : ""]
            .filter(Boolean)
            .join(" · "),
        );
      }
    }
    history = G.createCompletionHistory({
      root,
      host: catalog.categories,
      playbackHost: controls,
      kind: "match",
      signal,
      records: () => save.matchHistory ?? [],
      title: (record, date) => G.matchRecordTitle(id, record, date),
      onStart(record) {
        cancel();
        snapshot = { state, match, setupOpen, focus, layout, selected };
        selected = -1;
        match = { ...record.config, path: [] };
        layout = R.deal(match.seed);
        state = R.create();
        setupOpen = false;
      },
      onFrame(path) {
        match = { ...match, path };
        state = R.restoreMatch(match);
        render();
      },
      onExit() {
        ({ state, match, setupOpen, focus, layout, selected } = snapshot);
        snapshot = null;
        advance();
      },
    });
    document.addEventListener("worktime:languagechange", render, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) cancel();
        advance();
      },
      { signal },
    );
    signal.addEventListener("abort", cancel, { once: true });
    advance();
    return {
      pause() {
        paused = true;
        history.pause();
        cancel();
        render();
      },
      resume() {
        paused = false;
        advance();
      },
      dispose() {
        disposed = true;
        history.dispose();
        cancel();
        root.remove();
      },
    };
  },
});
