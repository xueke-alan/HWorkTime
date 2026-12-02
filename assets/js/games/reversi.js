"use strict";

WorkTimeApp.games.register({
  id: "game-reversi",
  nameKey: "games.reversi.name",
  descriptionKey: "games.reversi.description",
  icon: "game-reversi",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.reversiRules;
    const id = "game-reversi";
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const t = (key, params) =>
      WorkTimeApp.i18n.t("games.reversi." + key, params);
    const shared = (key) => WorkTimeApp.i18n.t("games.gomoku." + key);
    const sideName = (side) => t(side === 1 ? "black" : "white");
    const coordinate = (p) => "abcdefgh"[p % 8] + (Math.floor(p / 8) + 1);
    let save = {},
      saveFailed = false;
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw !== null) save = archive.normalize(id, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let match = save.state,
      state = match ? R.replay(match.path) : R.create();
    let setupOpen = !match,
      paused = false,
      disposed = false;
    let difficulty = match?.difficulty ?? "normal";
    let focus = match?.path.at(-1) ?? 19;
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
    const root = node(container, "section", "game-reversi game-session");
    const catalog = G.createLevelPage(
      root,
      "reversi-setup",
      signal,
      "games.reversi.setup",
    );
    function button(parent, action, callback) {
      const element = node(parent, "button", "game-button");
      element.type = "button";
      element.dataset.reversiAction = action;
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
    const black = button(starts, "start-black", () => start("ai", 1));
    const white = button(starts, "start-white", () => start("ai", 2));
    const play = node(root, "div", "gomoku-play");
    const stage = node(play, "div", "gomoku-stage");
    const frame = node(stage, "div", "reversi-frame");
    const columns = node(frame, "div", "reversi-columns");
    const rows = node(frame, "div", "reversi-rows");
    for (const axis of [columns, rows])
      axis.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 8; i++) {
      node(columns, "span").textContent = "abcdefgh"[i];
      node(rows, "span").textContent = String(i + 1);
    }
    const board = node(frame, "div", "reversi-board");
    WorkTimeApp.ui.native.setGroup(board);
    const cells = Array.from({ length: 64 }, (_, p) => {
      const cell = node(board, "button", "gomoku-cell reversi-cell");
      cell.type = "button";
      cell.dataset.square = String(p);
      const stone = node(cell, "span", "gomoku-stone");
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
            available() &&
            (match.mode === "local" || state.turn === match.human)
          )
            makeMove(p);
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
        const clamp = (n) => Math.min(7, Math.max(0, n));
        cells[
          clamp(Math.floor(focus / 8) + offset[1]) * 8 +
            clamp((focus % 8) + offset[0])
        ].cell.focus();
      },
      { signal },
    );
    const result = node(frame, "div", "gomoku-result reversi-result");
    result.setAttribute("aria-hidden", "true");
    result.hidden = true;
    const brush = WorkTimeApp.ui.mountBrushResult(result, "gomoku", signal);
    const controls = node(play, "div", "gomoku-controls");
    const heading = node(controls, "h3", "gomoku-level-title");
    const score = node(controls, "div", "reversi-score");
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
      state = R.replay(match.path);
      focus = state.legal[0].square;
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
      match = { mode, human, difficulty: level, path: [] };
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
            simple: state.legal.length === 1,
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
              state.legal.some((m) => m.square === square)
                ? square
                : state.legal[0].square,
            );
          });
        }
        try {
          request.worker = G.reversiAI.createWorker();
          request.worker.onmessage = (event) => finish(event.data);
          request.worker.onerror = () => finish(null);
          request.timer = setTimeout(() => finish(null), 3500);
          request.worker.postMessage({
            board: state.board,
            side: state.turn,
            difficulty: match.difficulty,
          });
        } catch {
          finish(null);
        }
      }
      render();
    }
    function makeMove(square) {
      const next = R.play(state, square);
      if (!next) return;
      const previous = state.board;
      state = next;
      match = { ...match, path: [...match.path, square] };
      persist();
      advance();
      for (const [p, { stone }] of cells.entries()) {
        if (previous[p] === state.board[p]) continue;
        const rotate = state.board[p] === 1 ? 0 : 180;
        const frames = previous[p]
          ? [
              { transform: "rotateY(" + (rotate - 180) + "deg)" },
              { transform: "rotateY(" + rotate + "deg)" },
            ]
          : [
              { transform: "scale(.8) rotateY(" + rotate + "deg)" },
              { transform: "scale(1) rotateY(" + rotate + "deg)" },
            ];
        stone.animate?.(frames, { duration: 250, easing: "ease-out" });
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
        description.textContent = t("description");
        difficultyLabel.textContent = shared("difficulty");
        for (const [i, el] of difficultyButtons.entries()) {
          el.textContent = shared("ai" + levels[i]);
          el.setAttribute("aria-pressed", String(levels[i] === difficulty));
        }
        startLabel.textContent = shared("startMatch");
        black.textContent = shared("first");
        white.textContent = shared("second");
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
        item.count.textContent = String(i ? state.white : state.black);
      }
      const turn =
        state.status === "draw"
          ? shared("draw")
          : state.winner
            ? t("victory", { side: sideName(state.winner) })
            : task
              ? shared("thinking")
              : t("turn", { side: sideName(state.turn) });
      status.textContent =
        (state.passed
          ? t("pass", { side: sideName(state.passed) }) + " "
          : "") + turn;
      thinking.toggleAttribute("data-active", !!task);
      thinking.dataset.side = state.turn === 1 ? "black" : "white";
      actionLabels[0].textContent = shared("undo");
      actionLabels[1].textContent = shared("restart");
      actionLabels[2].textContent = t("setup");
      undo.disabled = R.undoLength(match) < 0;
      board.setAttribute("aria-label", t("name"));
      board.setAttribute("aria-busy", String(!!task));
      const legal = new Set(state.legal.map((move) => move.square));
      for (const [p, { cell }] of cells.entries()) {
        const disc = state.board[p],
          last = match.path.at(-1) === p;
        cell.dataset.stone = String(disc);
        cell.classList.toggle("is-last", last);
        cell.classList.toggle("is-legal", legal.has(p));
        cell.tabIndex = focus === p ? 0 : -1;
        cell.setAttribute(
          "aria-disabled",
          String(
            !legal.has(p) ||
              !available() ||
              (match.mode === "ai" && match.human !== state.turn),
          ),
        );
        cell.setAttribute(
          "aria-label",
          [
            coordinate(p),
            disc ? sideName(disc) : legal.has(p) ? t("legal") : shared("empty"),
            last ? t("last") : "",
          ]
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
        snapshot = { state, match, setupOpen, focus };
        match = { ...record.config, path: [] };
        state = R.create();
        setupOpen = false;
      },
      onFrame(path) {
        match = { ...match, path };
        state = R.replay(path);
        render();
      },
      onExit() {
        ({ state, match, setupOpen, focus } = snapshot);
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
