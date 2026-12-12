"use strict";

WorkTimeApp.games.register({
  id: "game-dots-and-boxes",
  create({ container, signal }) {
    const id = "game-dots-and-boxes";
    const G = WorkTimeApp.games,
      rules = G.dotsRules;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const t = (key, args) => WorkTimeApp.i18n.t("games.dots." + key, args);
    const common = (key, args) => WorkTimeApp.i18n.t("games.uttt." + key, args);
    const side = (player) => t(player === 1 ? "blue" : "red");
    const difficultyName = (level) =>
      level === "normal" ? t(level) : common(level);
    const dimensions = (size) => size + " × " + size;
    let config = { size: 5, mode: "ai", human: 1, difficulty: "normal" };
    let state = rules.create(config.size),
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
      focus = 0,
      drawnSize = 0;
    let edgeButtons = [],
      boxes = [];
    let hoveredEdge = -1,
      keyboardEdge = -1;
    const save = {};
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw !== null) {
        const saved = archive.normalize(id, JSON.parse(raw));
        const { path, ...settings } = saved.state;
        config = settings;
        state = rules.replay(config.size, path);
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
    const root = node(container, "section", "game-session game-dots");
    const page = G.createGameSetup({
      container: root,
      id: "dots-level-page",
      signal,
      visible: false,
      canInteract: () =>
        !paused && !signal.aborted && !history?.active && !prompt.isOpen(),
    });
    function sizeField() {
      return {
        id: "size",
        label: t("size"),
        value: draft.size,
        options: [3, 4, 5].map((value) => ({
          value,
          label: dimensions(value),
        })),
        onChange(value) {
          draft.size = value;
          render();
        },
      };
    }
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "dots-and-boxes",
        second: -1,
        create: ({ size }) => rules.create(size),
        play: rules.move,
        maxMoves: 60,
        validConfig: (config) =>
          Object.keys(config).length === 1 && [3, 4, 5].includes(config.size),
      }),
      signal,
      catalog: page,
      render,
      active: () => !paused && !history?.active,
      sideName: side,
      getConfig: () => ({ size: draft.size }),
      ruleName: ({ size }) => dimensions(size),
      fields: () => [sizeField()],
      mount({ position }, settings) {
        cancel();
        const offline = { state, config, focus };
        config = settings;
        state = position;
        setupOpen = false;
        focus = 0;
        render();
        edgeButtons[focus].focus({ preventScroll: true });
        return () => {
          cancel();
          ({ state, config, focus } = offline);
          setupOpen = true;
        };
      },
      onMove(move, next) {
        state = next;
        render();
      },
    });
    const play = node(root, "div", "dots-play");
    const stage = node(play, "div", "dots-stage");
    const board = node(stage, "div", "dots-board");
    WorkTimeApp.ui.native.setGroup(board);
    const controls = node(play, "aside", "dots-controls");
    const title = node(controls, "h3"),
      detail = node(controls, "p");
    const scoreboard = node(controls, "div", "dots-scores");
    const scores = [1, -1].map((player) => {
      const row = node(scoreboard, "div", "dots-score");
      row.dataset.side = player;
      const mark = node(row, "span", "dots-mark");
      mark.textContent = player === 1 ? "◇" : "○";
      mark.setAttribute("aria-hidden", "true");
      return { player, label: node(row, "span"), value: node(row, "strong") };
    });
    const status = node(controls, "p", "dots-status");
    status.setAttribute("role", "status");
    const actions = node(controls, "div", "dots-actions");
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
    const undo = button(actions, undoMove);
    const guide = node(controls, "p", "dots-guide");
    const error = node(root, "p", "dots-error");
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
    function start() {
      cancel();
      if (setupOpen) config = { ...draft };
      active = true;
      setupOpen = false;
      focus = 0;
      save.matchSession = archive.newMatchSession();
      state = rules.create(config.size);
      persist();
      render();
      edgeButtons[focus].focus();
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
    function canInteract() {
      return (
        !setupOpen &&
        !paused &&
        !covered &&
        !signal.aborted &&
        !document.hidden &&
        !history?.active
      );
    }
    function playable() {
      return (
        canInteract() &&
        state.status === "playing" &&
        (!online.playing || online.canPlay())
      );
    }
    function computerTurn() {
      return config.mode === "ai" && state.turn !== config.human;
    }
    function undoIndex() {
      if (config.mode === "local") return state.path.length - 1;
      return state.path.findLastIndex(
        (edge) => state.edges[edge] === config.human,
      );
    }
    function undoMove() {
      if (!canInteract() || online.playing) return;
      const index = undoIndex();
      if (index < 0) return;
      cancel();
      if (save.matchSession?.recorded)
        save.matchSession = archive.newMatchSession();
      focus = state.path[index];
      state = rules.replay(config.size, state.path.slice(0, index));
      persist();
      render();
      if (undo.disabled) edgeButtons[focus].focus({ preventScroll: true });
    }
    function accept(edge) {
      const next = rules.move(state, edge);
      if (!next) return;
      if (online.playing) return void online.submit(edge);
      state = next;
      if (state.status !== "playing")
        archive.recordMatch(save, id, config, state.path);
      persist();
      render();
      schedule();
    }
    function cancel() {
      generation++;
      hoveredEdge = keyboardEdge = -1;
      clearTimeout(timer);
      timer = null;
      worker?.terminate();
      worker = null;
    }
    function schedule() {
      if (!playable() || !computerTurn() || timer != null || worker) return;
      const current = generation;
      function deliver(edge) {
        if (current !== generation || !playable() || !computerTurn()) return;
        cancel();
        accept(edge);
      }
      timer = setTimeout(() => {
        timer = null;
        if (current !== generation || !playable()) return;
        if (config.difficulty === "hard") {
          try {
            worker = G.dotsAI.createWorker();
            worker.onmessage = (event) => deliver(event.data);
            worker.onerror = () => {
              if (generation === current)
                deliver(G.dotsAI.choose(rules, state, "normal"));
            };
            worker.postMessage(state);
            return;
          } catch {
            worker?.terminate();
            worker = null;
          }
        }
        deliver(
          G.dotsAI.choose(
            rules,
            state,
            config.difficulty === "easy" ? "easy" : "normal",
          ),
        );
      }, 320);
    }
    function position(el, x, y) {
      el.style.left = (100 * x) / state.size + "%";
      el.style.top = (100 * y) / state.size + "%";
    }
    function letter(x) {
      return String.fromCharCode(97 + x);
    }
    function buildBoard() {
      board.replaceChildren();
      drawnSize = state.size;
      board.style.setProperty("--dots-cell", 100 / state.size + "%");
      boxes = state.owners.map((_, i) => {
        const el = node(board, "span", "dots-box");
        position(el, i % state.size, Math.floor(i / state.size));
        return el;
      });
      edgeButtons = rules.layout(state.size).map(({ x, y, vertical }, i) => {
        const el = node(board, "button", "dots-edge");
        el.type = "button";
        el.dataset.edge = i;
        el.dataset.vertical = vertical;
        position(el, x + (vertical ? 0 : 0.5), y + (vertical ? 0.5 : 0));
        return el;
      });
      for (let y = 0; y <= state.size; y++) {
        for (let x = 0; x <= state.size; x++)
          position(node(board, "i", "dots-point"), x, y);
        const col = node(board, "span", "dots-column"),
          row = node(board, "span", "dots-row");
        col.textContent = letter(y);
        row.textContent = String(y + 1);
        position(col, y, 0);
        position(row, 0, y);
      }
    }
    function selectedEdge(event) {
      const el = event.target.closest("[data-edge]");
      return el ? Number(el.dataset.edge) : -1;
    }
    function paintCapturePreview() {
      const edge = hoveredEdge >= 0 ? hoveredEdge : keyboardEdge;
      const neighbors =
        playable() && !computerTurn() && state.edges[edge] === 0
          ? rules.layout(state.size)[edge].boxes
          : [];
      boxes.forEach((box, i) => {
        if (neighbors.includes(i) && state.counts[i] === 3)
          box.dataset.preview = String(state.turn);
        else delete box.dataset.preview;
      });
    }
    board.addEventListener(
      "pointerover",
      (event) => {
        if (event.pointerType === "touch") return;
        hoveredEdge = selectedEdge(event);
        paintCapturePreview();
      },
      { signal },
    );
    board.addEventListener(
      "pointerout",
      () => {
        hoveredEdge = -1;
        paintCapturePreview();
      },
      { signal },
    );
    board.addEventListener(
      "focusout",
      () => {
        keyboardEdge = -1;
        paintCapturePreview();
      },
      { signal },
    );
    board.addEventListener(
      "click",
      (event) => {
        const edge = selectedEdge(event);
        if (edge >= 0 && playable() && !computerTurn()) accept(edge);
      },
      { signal },
    );
    board.addEventListener(
      "focusin",
      (event) => {
        const edge = selectedEdge(event);
        if (edge < 0) return;
        edgeButtons[focus].tabIndex = -1;
        focus = edge;
        edgeButtons[focus].tabIndex = 0;
        keyboardEdge = edgeButtons[focus].matches(":focus-visible") ? edge : -1;
        if (keyboardEdge >= 0) hoveredEdge = -1;
        paintCapturePreview();
      },
      { signal },
    );
    // Each row alternates horizontal edges and vertical edges. Moving up or
    // down selects the nearest midpoint in the adjacent row.
    board.addEventListener(
      "keydown",
      (event) => {
        const direction = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[event.key];
        if (!direction || selectedEdge(event) < 0) return;
        event.preventDefault();
        const coords = rules
          .layout(state.size)
          .map((e) => [
            2 * e.x + (e.vertical ? 0 : 1),
            2 * e.y + (e.vertical ? 1 : 0),
          ]);
        const [x, y] = coords[focus],
          [dx, dy] = direction;
        let target = -1,
          closest = Infinity;
        coords.forEach(([col, row], i) => {
          if (row !== y + dy || (dx && col !== x + 2 * dx)) return;
          const distance = Math.abs(col - x);
          if (distance < closest) {
            target = i;
            closest = distance;
          }
        });
        if (target >= 0) edgeButtons[target].focus();
      },
      { signal },
    );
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
                edgeButtons[focus].focus();
                schedule();
              }
            : null,
          sections: [
            {
              id: "match",
              kind: "settings",
              fields: [
                sizeField(),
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
                mark: human === 1 ? "◇" : human === -1 ? "○" : "◇ ○",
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
      if (drawnSize !== state.size) buildBoard();
      title.textContent = online.playing ? online.title : common(config.mode);
      detail.textContent = [
        dimensions(state.size),
        ...(online.playing ? [online.side] : []),
        ...(config.mode === "ai" ? [difficultyName(config.difficulty)] : []),
      ].join(" · ");
      scores.forEach(({ player, label, value }, i) => {
        label.textContent = side(player);
        value.textContent = state.scores[i];
      });
      const params = { side: side(state.turn), gain: state.gain };
      status.textContent =
        state.status === "draw"
          ? common("resultDraw")
          : state.status === "won"
            ? common("resultSide", { side: side(state.winner) })
            : state.gain
              ? t("again", params)
              : t("turn", params);
      if (online.playing && online.status)
        status.textContent = state.gain
          ? status.textContent + " " + online.status
          : online.status;
      restart.textContent = common("restart");
      settings.textContent = online.playing
        ? online.backLabel
        : common("settings");
      undo.hidden = restart.hidden = online.playing;
      undo.textContent = common("undo");
      undo.disabled = !canInteract() || undoIndex() < 0;
      guide.textContent = t("rules");
      board.setAttribute("aria-label", t("name"));
      board.setAttribute("aria-busy", String(playable() && computerTurn()));
      board.dataset.turn = state.turn;
      boxes.forEach((el, i) => {
        el.dataset.side = state.owners[i];
      });
      paintCapturePreview();
      rules.layout(state.size).forEach(({ x, y, vertical }, i) => {
        const el = edgeButtons[i],
          owner = state.edges[i];
        el.dataset.side = owner;
        el.classList.toggle("is-last", i === state.path.at(-1));
        el.tabIndex = i === focus ? 0 : -1;
        el.setAttribute(
          "aria-disabled",
          String(!!owner || !playable() || computerTurn()),
        );
        el.setAttribute(
          "aria-label",
          t("edge", {
            from: letter(x) + (y + 1),
            to: letter(x + (vertical ? 0 : 1)) + (y + (vertical ? 2 : 1)),
            side: owner ? side(owner) : t("open"),
          }),
        );
      });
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
          dimensions(settings.size),
          settings.mode === "local"
            ? common("local")
            : difficultyName(settings.difficulty),
        ].join(" · ");
        const result = record.winner
          ? common("resultSide", { side: side(record.winner) })
          : common("resultDraw");
        return WorkTimeApp.i18n.t("games.history.matchRecord", {
          date,
          detail,
          result,
        });
      },
      onStart(record) {
        online.stop();
        cancel();
        snapshot = { config, state, setupOpen, focus };
        config = record.config;
        state = rules.create(config.size);
        setupOpen = false;
        focus = 0;
      },
      onFrame(path) {
        state = rules.replay(config.size, path);
        render();
      },
      onExit() {
        online.refresh();
        ({ config, state, setupOpen, focus } = snapshot);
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
        paused = true;
        online.stop();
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
          "--dots-size",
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
