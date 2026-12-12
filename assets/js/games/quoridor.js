"use strict";

WorkTimeApp.games.register({
  id: "game-quoridor",
  create({ container, signal }) {
    const id = "game-quoridor";
    const G = WorkTimeApp.games,
      rules = G.quoridorRules;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const t = (key, args) => WorkTimeApp.i18n.t("games.quoridor." + key, args);
    const common = (key, args) => WorkTimeApp.i18n.t("games.uttt." + key, args);
    const side = (player) => t(player === 1 ? "blue" : "red");
    const difficultyName = (level) =>
      level === "normal" ? t(level) : common(level);
    let config = { mode: "ai", human: 1, difficulty: "normal" };
    let state = rules.create(),
      active = false,
      setupOpen = true;
    let paused = false,
      covered = false,
      failed = false,
      history,
      snapshot;
    let timer,
      worker,
      generation = 0,
      resultTimer;
    let tool = "walk",
      pending = null,
      hoveredWall = null,
      showRoutes = false,
      wallFocus = 0;
    const save = {};
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw !== null) {
        const saved = archive.normalize(id, JSON.parse(raw));
        const { path, ...settings } = saved.state;
        config = settings;
        state = rules.replay(path);
        save.matchHistory = saved.matchHistory || [];
        save.matchSession =
          saved.matchSession ||
          archive.newMatchSession(state.status !== "playing");
        active = true;
        setupOpen = false;
      }
    } catch {
      failed = true;
    }
    let draft = { ...config };
    function node(parent, tag, className = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = className;
      parent.append(el);
      return el;
    }
    function button(parent, run) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      el.addEventListener(
        "click",
        () => {
          if (!paused && !covered && !history?.active) run();
        },
        { signal },
      );
      return el;
    }
    const root = node(container, "section", "game-session game-quoridor");
    const page = G.createGameSetup({
      container: root,
      id: "quoridor-level-page",
      signal,
      visible: false,
      canInteract: () =>
        !paused && !signal.aborted && !history?.active && !prompt.isOpen(),
    });
    function pawn(parent, player) {
      const piece = node(parent, "span", "quoridor-pawn");
      piece.dataset.side = player;
      piece.setAttribute("aria-hidden", "true");
      node(piece, "i", "quoridor-cloak");
      return piece;
    }
    const play = node(root, "div", "quoridor-play");
    const stage = node(play, "div", "quoridor-stage");
    const board = node(stage, "div", "quoridor-board");
    WorkTimeApp.ui.native.setGroup(board);
    const result = node(stage, "div", "quoridor-result");
    result.hidden = true;
    result.setAttribute("aria-hidden", "true");
    const resultFrame = node(result, "div", "gomoku-result-frame");
    const controls = node(play, "aside", "quoridor-controls");
    const title = node(controls, "h3"),
      detail = node(controls, "p");
    const scoreboard = node(controls, "div", "quoridor-scores");
    const scores = [1, -1].map((player) => {
      const row = node(scoreboard, "div", "quoridor-score");
      row.dataset.side = player;
      const mark = node(row, "span", "quoridor-mark");
      pawn(mark, player);
      mark.setAttribute("aria-hidden", "true");
      return {
        player,
        row,
        label: node(row, "span"),
        value: node(row, "strong"),
      };
    });
    const status = node(controls, "p", "quoridor-status");
    status.setAttribute("role", "status");
    const tools = node(controls, "div", "quoridor-tools");
    const toolButtons = ["walk", "horizontal", "vertical"].map((key) => {
      const el = button(tools, () => {
        if (!playable() || computerTurn()) return;
        tool = key;
        pending = null;
        hoveredWall = null;
        render();
      });
      return { key, el };
    });
    const routes = button(tools, () => {
      showRoutes = !showRoutes;
      render();
    });
    const hint = node(controls, "p", "quoridor-hint");
    hint.setAttribute("role", "status");
    const actions = node(controls, "div", "quoridor-actions");
    const restart = button(
      actions,
      () => !online.playing && prompt.open(restart),
    );
    const settings = button(actions, () => {
      if (online.playing) return online.back();
      cancel();
      draft = { ...config };
      setupOpen = true;
      render();
      page.focusCategory(draft.mode);
    });
    const guideTitle = button(actions, () => {
      guideText.hidden = !guideText.hidden;
      guideTitle.setAttribute("aria-expanded", String(!guideText.hidden));
    });
    const guideText = node(controls, "p", "quoridor-guide");
    guideText.id = "quoridor-guide-text";
    guideText.hidden = true;
    guideTitle.setAttribute("aria-controls", guideText.id);
    guideTitle.setAttribute("aria-expanded", "false");
    const error = node(root, "p", "quoridor-error");
    error.setAttribute("role", "status");
    const prompt = G.createRestartPrompt({
      host: root,
      signal,
      onOpen() {
        covered = true;
        cancel();
        render();
      },
      onCancel() {
        covered = false;
        render();
        schedule();
      },
      onConfirm() {
        covered = false;
        start();
      },
    });
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "quoridor",
        create: rules.create,
        play: (state, move) =>
          Number.isInteger(move) ? rules.move(state, move) : null,
        second: -1,
      }),
      signal,
      catalog: page,
      render,
      sideName: side,
      active: () => !paused && !history?.active,
      mount({ position }, settings) {
        cancel();
        const offline = { state, config, tool, showRoutes, wallFocus };
        state = position;
        config = settings;
        setupOpen = false;
        tool = "walk";
        showRoutes = false;
        wallFocus = 0;
        positionPawns();
        render();
        focusBoard();
        return () => {
          cancel();
          ({ state, config, tool, showRoutes, wallFocus } = offline);
          setupOpen = true;
          positionPawns();
        };
      },
      onMove: accept,
    });
    function start() {
      cancel();
      if (setupOpen) config = { ...draft };
      active = true;
      setupOpen = false;
      tool = "walk";
      showRoutes = false;
      wallFocus = 0;
      save.matchSession = archive.newMatchSession();
      state = rules.create();
      positionPawns();
      persist();
      render();
      focusBoard();
      schedule();
    }
    function persist() {
      try {
        storage.setItem(
          archive.keys[id],
          JSON.stringify({
            version: 1,
            state: { ...config, path: state.path },
            ...save,
          }),
        );
        failed = false;
      } catch {
        failed = true;
      }
    }
    function playable() {
      return (
        !setupOpen &&
        !paused &&
        !covered &&
        !signal.aborted &&
        !document.hidden &&
        !history?.active &&
        (!online.playing || online.canPlay()) &&
        state.status === "playing"
      );
    }
    function computerTurn() {
      return config.mode === "ai" && state.turn !== config.human;
    }
    function showResult() {
      const outcome =
        config.mode === "local" || config.human === state.winner
          ? "win"
          : "loss";
      const current = generation;
      resultFrame.replaceChildren();
      const image = node(resultFrame, "img", "gomoku-result-art");
      image.alt = "";
      image.draggable = false;
      image.addEventListener(
        "load",
        () => {
          if (current !== generation) return;
          result.hidden = false;
          resultTimer = setTimeout(() => {
            result.hidden = true;
          }, 2100);
        },
        { once: true, signal },
      );
      image.src = "assets/images/gomoku/" + outcome + "-brush.png";
    }
    function accept(action, confirmed) {
      if (online.playing && !confirmed) return void online.submit(action);
      const next = confirmed ?? rules.move(state, action);
      if (!next) return;
      const previous = state;
      state = next;
      positionPawns(previous);
      tool = "walk";
      pending = null;
      hoveredWall = null;
      if (state.status !== "playing") {
        if (!online.playing) archive.recordMatch(save, id, config, state.path);
        showResult();
      }
      if (!online.playing) persist();
      render();
      schedule();
    }
    function cancel() {
      generation++;
      pending = null;
      hoveredWall = null;
      clearTimeout(resultTimer);
      result.hidden = true;
      clearTimeout(timer);
      timer = null;
      worker?.terminate();
      worker = null;
    }
    function schedule() {
      if (!playable() || !computerTurn() || timer != null || worker) return;
      const current = generation;
      function deliver(action) {
        if (current !== generation || !playable() || !computerTurn()) return;
        cancel();
        accept(action);
      }
      timer = setTimeout(() => {
        timer = null;
        if (current !== generation || !playable()) return;
        if (config.difficulty === "hard") {
          try {
            worker = G.quoridorAI.createWorker();
            worker.onmessage = (event) => deliver(event.data);
            worker.onerror = () => {
              if (generation === current)
                deliver(G.quoridorAI.choose(rules, state, "normal"));
            };
            worker.postMessage(state);
            return;
          } catch {
            worker?.terminate();
            worker = null;
          }
        }
        deliver(
          G.quoridorAI.choose(
            rules,
            state,
            config.difficulty === "easy" ? "easy" : "normal",
          ),
        );
      }, 320);
    }
    function coordinate(col, row) {
      return String.fromCharCode(65 + col) + (9 - row);
    }
    function place(el, col, row) {
      el.style.left = (100 * col) / 9 + "%";
      el.style.top = (100 * row) / 9 + "%";
    }
    const cells = Array.from({ length: 81 }, (_, i) => {
      const el = button(board, () => {
        if (playable() && !computerTurn() && tool === "walk") accept(i);
      });
      el.className = "quoridor-cell";
      place(el, i % 9, Math.floor(i / 9));
      if (i < 9 || i >= 72) el.dataset.goal = i < 9 ? "1" : "-1";
      return el;
    });
    const slots = Array.from({ length: 64 }, (_, anchor) => {
      const el = button(board, () => {
        if (!playable() || computerTurn() || tool === "walk") return;
        const action = rules.wall(anchor, tool === "vertical");
        if (pending === action && rules.preview(state, action)) accept(action);
        else {
          pending = action;
          wallFocus = anchor;
          render();
        }
      });
      el.className = "quoridor-slot";
      place(el, (anchor % 8) + 1, Math.floor(anchor / 8) + 1);
      function hover(enter) {
        if (tool === "walk" || !playable() || computerTurn()) return;
        const action = rules.wall(anchor, tool === "vertical");
        if (enter) hoveredWall = action;
        else if (hoveredWall === action) hoveredWall = null;
        else return;
        paintPreview();
      }
      el.addEventListener(
        "pointerenter",
        (event) => {
          if (event.pointerType !== "touch") hover(true);
        },
        { signal },
      );
      el.addEventListener("pointerleave", () => hover(false), { signal });
      el.addEventListener(
        "focus",
        () => {
          if (el.matches(":focus-visible")) hover(true);
        },
        { signal },
      );
      el.addEventListener("blur", () => hover(false), { signal });
      el.addEventListener(
        "keydown",
        (event) => {
          const delta = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
          }[event.key];
          if (!delta) return;
          event.preventDefault();
          const clamp = (n) => Math.min(7, Math.max(0, n));
          wallFocus =
            8 * clamp(Math.floor(anchor / 8) + delta[1]) +
            clamp((anchor % 8) + delta[0]);
          el.tabIndex = -1;
          slots[wallFocus].tabIndex = 0;
          slots[wallFocus].focus();
        },
        { signal },
      );
      return el;
    });
    const svgNS = "http://www.w3.org/2000/svg";
    const routeLayer = document.createElementNS(svgNS, "svg");
    routeLayer.setAttribute("class", "quoridor-routes");
    routeLayer.setAttribute("aria-hidden", "true");
    routeLayer.setAttribute("viewBox", "0 0 360 360");
    board.append(routeLayer);
    const routeLines = [1, -1].map((player) => {
      const line = document.createElementNS(svgNS, "polyline");
      // Parallel lanes keep both players visible along a shared corridor.
      line.setAttribute(
        "transform",
        "translate(" + 2 * player + " " + 2 * player + ")",
      );
      routeLayer.append(line);
      return line;
    });
    const pieces = [1, -1].map((player) => pawn(board, player));
    function positionPawns(previous) {
      state.pawns.forEach((cell, i) => {
        const origin = previous?.pawns[i];
        if (origin === cell) return;
        const piece = pieces[i];
        const running = piece.getAnimations();
        const current = running.length ? getComputedStyle(piece) : piece.style;
        const centered = "translate(-50%, -50%)";
        const from = {
          left: current.left,
          top: current.top,
          transform: running.length ? current.transform : centered,
        };
        for (const animation of running) animation.cancel();
        place(piece, (cell % 9) + 0.5, Math.floor(cell / 9) + 0.5);
        if (origin === undefined) return;
        const distance =
          Math.abs((cell % 9) - (origin % 9)) +
          Math.abs(Math.floor(cell / 9) - Math.floor(origin / 9));
        const frames = [from];
        if (distance > 1)
          frames.push({
            offset: 0.5,
            transform: "translate(-50%, -83%) scale(1.1)",
          });
        frames.push({
          left: piece.style.left,
          top: piece.style.top,
          transform: centered,
        });
        piece.animate(frames, {
          duration: distance > 1 ? 300 : 220,
          easing: "ease-in-out",
        });
      });
    }
    positionPawns();
    const wallLayer = node(board, "div", "quoridor-walls");
    function drawWall(action, kind) {
      const anchor = rules.anchorOf(action),
        el = node(wallLayer, "span", "quoridor-wall");
      place(el, (anchor % 8) + 1, Math.floor(anchor / 8) + 1);
      el.dataset.orientation = rules.vertical(action)
        ? "vertical"
        : "horizontal";
      el.dataset.kind = kind;
      el.dataset.side =
        kind === "placed" ? state.wallOwners[action] : state.turn;
    }
    function focusBoard() {
      const target =
        tool === "walk"
          ? cells.find((cell) => !cell.disabled)
          : slots[wallFocus];
      (target && !target.disabled ? target : routes).focus();
    }
    function paintPreview() {
      const candidate = hoveredWall ?? pending;
      const proposal =
        candidate === null ? null : rules.projectWall(state, candidate);
      const projected = proposal || state;
      const paths = [1, -1].map((side) =>
        showRoutes || proposal ? rules.route(projected, side) : [],
      );
      const validWall = proposal && paths.every((path) => path.length);
      paths.forEach((path, i) => {
        const points = showRoutes
          ? path
              .map(
                (square) =>
                  (square % 9) * 40 +
                  20 +
                  "," +
                  (Math.floor(square / 9) * 40 + 20),
              )
              .join(" ")
          : "";
        routeLines[i].setAttribute("points", points);
      });
      routeLayer.style.display = showRoutes ? "" : "none";
      wallLayer.replaceChildren();
      for (const action of state.walls) drawWall(action, "placed");
      if (candidate !== null)
        drawWall(
          candidate,
          !validWall ? "invalid" : candidate === pending ? "preview" : "hover",
        );
      hint.hidden = tool === "walk";
      hint.textContent = t(
        candidate === null || (validWall && candidate !== pending)
          ? "selectWall"
          : validWall
            ? "confirmWall"
            : "invalidWall",
      );
    }
    function paintBoard() {
      const legal = rules.steps(state);
      const enabled = playable() && !computerTurn();
      board.dataset.turn = state.turn;
      cells.forEach((el, i) => {
        const side = i === state.pawns[0] ? 1 : i === state.pawns[1] ? -1 : 0;
        el.dataset.side = side;
        el.dataset.legal = tool === "walk" && enabled && legal.includes(i);
        el.disabled = !enabled || tool !== "walk" || !legal.includes(i);
        el.setAttribute(
          "aria-label",
          [
            coordinate(i % 9, Math.floor(i / 9)),
            side && (side === 1 ? t("blue") : t("red")),
          ]
            .filter(Boolean)
            .join(" "),
        );
      });
      board.dataset.tool = tool;
      slots.forEach((el, i) => {
        el.hidden = tool === "walk";
        el.disabled = !enabled;
        el.tabIndex = i === wallFocus ? 0 : -1;
        el.setAttribute(
          "aria-label",
          t(tool) + " " + coordinate(i % 8, Math.floor(i / 8)),
        );
      });
      paintPreview();
      for (const { key, el } of toolButtons) {
        el.textContent = t(key);
        el.disabled =
          !enabled || (key !== "walk" && !state.stock[rules.index(state.turn)]);
        el.setAttribute("aria-pressed", String(key === tool));
      }
      routes.textContent = t("routes");
      routes.setAttribute("aria-pressed", String(showRoutes));
    }
    function render() {
      page.setVisible(setupOpen);
      play.hidden = setupOpen;
      if (setupOpen)
        online.setup({
          title: WorkTimeApp.i18n.t("games.reversi.setup"),
          categories: ["ai", "local"].map((id, order) => ({
            id,
            order,
            label: common(id),
          })),
          selectedCategoryId: draft.mode,
          onCategoryChange(mode) {
            draft.mode = mode;
            render();
          },
          introduction: t("description"),
          notice: failed ? common("saveError") : "",
          onReturn: active
            ? () => {
                setupOpen = false;
                render();
                focusBoard();
                schedule();
              }
            : null,
          sections: [
            {
              id: "match",
              kind: "settings",
              fields: [
                ...(draft.mode === "ai"
                  ? [
                      {
                        id: "difficulty",
                        label: common("difficulty"),
                        value: draft.difficulty,
                        options: ["easy", "normal", "hard"].map((value) => ({
                          value,
                          label: difficultyName(value),
                        })),
                        onChange(value) {
                          draft.difficulty = value;
                          render();
                        },
                      },
                    ]
                  : []),
              ],
              actions: (draft.mode === "ai" ? [1, -1] : [0]).map((human) => ({
                id: "start-" + human,
                label: human
                  ? t(human === 1 ? "first" : "second")
                  : common("start"),
                decorate(host) {
                  for (const player of human ? [human] : [1, -1])
                    pawn(host, player);
                },
                run(source) {
                  draft.human = human || 1;
                  if (active && state.path.length && state.status === "playing")
                    prompt.open(source);
                  else start();
                },
              })),
            },
          ],
        });
      history?.render();
      error.hidden = setupOpen || !failed;
      error.textContent = common("saveError");
      if (setupOpen) return;
      title.textContent = online.playing
        ? online.title + " · " + online.side
        : common(config.mode);
      detail.textContent = [
        "9 × 9",
        ...(config.mode === "ai" ? [difficultyName(config.difficulty)] : []),
      ].join(" · ");
      scores.forEach(({ player, label, value, row }, i) => {
        label.textContent = side(player);
        value.textContent = t("walls", { count: state.stock[i] });
        row.dataset.active = state.turn === player;
      });
      status.textContent =
        (state.winner
          ? common("resultSide", { side: side(state.winner) })
          : online.playing
            ? online.status
            : t("turn", { side: side(state.turn) })) +
        " · " +
        t("steps", { count: state.path.length });
      restart.textContent = common("restart");
      restart.hidden = online.playing;
      settings.textContent = online.playing
        ? online.backLabel
        : common("settings");
      guideTitle.textContent = t("guide");
      guideText.textContent = t("rules");
      board.setAttribute("aria-label", t("name"));
      board.setAttribute("aria-busy", String(playable() && computerTurn()));
      paintBoard();
    }
    history = G.createCompletionHistory({
      root,
      host: page.historyHost,
      playbackHost: controls,
      kind: "match",
      signal,
      records: () => save.matchHistory || [],
      title(record, date) {
        const settings = record.config;
        const detail = [
          "9 × 9",
          settings.mode === "local"
            ? common("local")
            : difficultyName(settings.difficulty),
        ].join(" · ");
        const result = common("resultSide", { side: side(record.winner) });
        return WorkTimeApp.i18n.t("games.history.matchRecord", {
          date,
          detail,
          result,
        });
      },
      onStart(record) {
        online.stop();
        cancel();
        snapshot = { config, state, setupOpen, tool, showRoutes };
        config = record.config;
        state = rules.create();
        positionPawns();
        setupOpen = false;
        tool = "walk";
        showRoutes = false;
      },
      onFrame(path) {
        const previous = state;
        state = rules.replay(path);
        positionPawns(
          Math.abs(previous.path.length - path.length) === 1
            ? previous
            : undefined,
        );
        render();
      },
      onExit() {
        online.refresh();
        ({ config, state, setupOpen, tool, showRoutes } = snapshot);
        positionPawns();
        snapshot = null;
        render();
        schedule();
      },
    });
    document.addEventListener("worktime:languagechange", render, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) cancel();
        else schedule();
        render();
      },
      { signal },
    );
    signal.addEventListener("abort", cancel, { once: true });
    render();
    schedule();
    return {
      pause() {
        online.stop();
        paused = true;
        history.pause();
        cancel();
        render();
      },
      resume() {
        paused = false;
        online.refresh();
        render();
        schedule();
      },
      resize({ width, height }) {
        const compact = width < 800;
        root.dataset.compact = compact;
        root.style.setProperty(
          "--quoridor-size",
          Math.max(
            160,
            Math.min(
              660,
              compact ? width - 24 : width - 290,
              compact ? Infinity : height - 28,
            ),
          ) + "px",
        );
      },
      dispose() {
        online.dispose();
        cancel();
        history.dispose();
        root.remove();
      },
    };
  },
});
