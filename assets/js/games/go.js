"use strict";
WorkTimeApp.games.register({
  id: "game-go",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      rules = G.goRules,
      id = "game-go";
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const tr = (key, params) => WorkTimeApp.i18n.t("games." + key, params);
    const t = (key, params) => tr("go." + key, params);
    const side = (color) => tr("reversi." + (color === 1 ? "black" : "white"));
    const engine = G.createGoEngine();
    let save = {},
      saveFailed = false;
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw) save = archive.normalize(id, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let match = save.state,
      state = match && rules.restoreMatch(match);
    let setupOpen = !state,
      setupMode = match?.mode ?? "ai",
      size = match?.size ?? 19;
    let difficulty = match?.difficulty ?? "normal",
      paused = false,
      disposed = false;
    let focus = 0,
      busy = false,
      failed = false,
      illegal = false,
      generation = 0;
    let history,
      snapshot,
      cells = [],
      undoIndex = match ? rules.undoLength(match) : -1;
    function node(parent, tag, className) {
      const el = WorkTimeApp.ui.native.createElement(tag);
      if (className) el.className = className;
      parent.append(el);
      return el;
    }
    const root = node(container, "section", "game-go game-session");
    const setup = G.createGameSetup({
      container: root,
      id: "go-setup",
      signal,
      visible: false,
      actionAttribute: "data-go-action",
      canInteract: () => active() && !prompt.isOpen(),
    });
    function sizeField() {
      return {
        id: "size",
        label: t("size"),
        value: size,
        options: [19, 13, 9].map((value) => ({
          value,
          label: t("size" + value),
        })),
        onChange(value) {
          size = value;
          render();
        },
      };
    }
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "go",
        create: ({ size }) => rules.create(size),
        play: (position, move) => rules.play(position, move, "local"),
        validConfig: (config) =>
          Object.keys(config).length === 1 && rules.sizes.includes(config.size),
        // Keep the board turn intact for resuming play. A second signature
        // is required from the other seat after every change to dead stones.
        turn: (position) =>
          (position.accepted ? 3 - position.turn : position.turn) - 1,
        finished: (position) => position.status === "won",
      }),
      signal,
      catalog: setup,
      render,
      active,
      sideName: side,
      fields: () => [sizeField()],
      getConfig: () => ({ size }),
      ruleName: (config) => t("size" + config.size),
      mount({ position, path }, config) {
        cancel();
        const offline = { match, state, focus };
        match = { ...config, path };
        state = position;
        setupOpen = false;
        focus = Math.floor(state.board.length / 2);
        render();
        cells[focus].focus();
        return () => {
          cancel();
          ({ match, state, focus } = offline);
          setupOpen = true;
        };
      },
      onMove(action, next) {
        state = next;
        match = { ...match, path: [...match.path, action] };
        resignPrompt.hidden = true;
        illegal = false;
        render();
      },
    });
    const labels = [];
    function label(el, key) {
      labels.push([el, key]);
      return el;
    }
    function button(parent, action, key, callback) {
      const el = label(node(parent, "button", "game-button"), key);
      el.type = "button";
      el.dataset.goAction = action;
      el.addEventListener(
        "click",
        () => {
          if (active()) callback();
        },
        { signal },
      );
      return el;
    }
    const play = node(root, "div", "go-play");
    const stage = node(play, "div", "go-stage");
    const board = node(stage, "div", "go-board");
    WorkTimeApp.ui.native.setGroup(board);
    const controls = node(play, "div", "go-controls");
    const title = node(controls, "h3");
    const detail = node(controls, "p", "go-detail");
    const status = node(controls, "p", "go-status");
    status.setAttribute("role", "status");
    const points = node(controls, "p", "go-score");
    const actions = node(controls, "div", "go-actions");
    const pass = button(actions, "pass", "go.pass", () => act("pass"));
    const resign = button(actions, "resign", "go.resign", () => {
      resignPrompt.hidden = false;
      confirmResign.focus();
    });
    const resignPrompt = node(controls, "div", "go-actions");
    resignPrompt.hidden = true;
    const confirmResign = button(
      resignPrompt,
      "confirm-resign",
      "go.confirmResign",
      () => act("resign"),
    );
    button(resignPrompt, "keep-playing", "go.resume", () => {
      resignPrompt.hidden = true;
      resign.focus();
    });
    const accept = button(actions, "confirm", "go.confirm", () =>
      act("confirm"),
    );
    const resume = button(actions, "resume", "go.resume", () => {
      cancel();
      act("resume");
    });
    const retry = button(actions, "retry", "go.retry", () => {
      failed = false;
      advance();
    });
    const undo = button(actions, "undo", "gomoku.undo", () => {
      if (online.playing || undoIndex < 0) return;
      cancel();
      if (save.matchSession?.recorded)
        save.matchSession = archive.newMatchSession();
      match = { ...match, path: match.path.slice(0, undoIndex) };
      state = rules.restoreMatch(match);
      changed();
    });
    const settings = button(actions, "setup", "reversi.setup", () => {
      if (online.playing) return online.back();
      cancel();
      setupOpen = true;
      setupMode = match.mode;
      size = match.size;
      difficulty = match.difficulty;
      render();
      setup.focusReturn();
    });
    const warning = label(node(root, "p", "go-warning"), "gomoku.saveFailed");
    let pendingHuman;
    const prompt = G.createRestartPrompt({
      host: root,
      signal,
      onOpen: cancel,
      onCancel: advance,
      onConfirm: () => start(pendingHuman),
    });
    function newMatch(human, source) {
      pendingHuman = human;
      if (match && state.status !== "won" && match.path.length)
        prompt.open(source);
      else start(human);
    }
    function start(human) {
      cancel();
      match = { size, difficulty, human, mode: setupMode, path: [] };
      state = rules.create(size);
      setupOpen = false;
      focus = Math.floor((size * size) / 2);
      save.matchSession = archive.newMatchSession();
      changed();
      cells[focus]?.focus();
    }
    function active() {
      return (
        !paused &&
        !disposed &&
        !document.hidden &&
        !signal.aborted &&
        !history?.active &&
        !prompt.isOpen()
      );
    }
    function cancel() {
      generation++;
      busy = failed = illegal = false;
      resignPrompt.hidden = true;
      engine.cancel();
    }
    function changed() {
      save.version = 1;
      save.state = match;
      save.status = state.status;
      if (state.status === "won")
        archive.recordMatch(save, id, match, match.path);
      try {
        storage.setItem(archive.keys[id], JSON.stringify(save));
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
      undoIndex = rules.undoLength(match);
      advance();
    }
    function act(action) {
      if (online.playing && !online.canPlay()) return false;
      const next = rules.play(
        state,
        action,
        online.playing ? "local" : match.mode,
      );
      if (!next) {
        illegal = true;
        render();
        return false;
      }
      resignPrompt.hidden = true;
      illegal = false;
      if (online.playing) {
        void online.submit(action);
        return true;
      }
      state = next;
      match = { ...match, path: [...match.path, action] };
      changed();
      return true;
    }
    function needsAI() {
      return (
        match?.mode === "ai" &&
        (state.status === "playing"
          ? state.turn !== match.human
          : state.status === "scoring" && !state.reviewed)
      );
    }
    function advance() {
      if (active() && !setupOpen && !failed && !busy && needsAI()) {
        busy = true;
        const token = generation;
        engine
          .request(state, match.difficulty)
          .then((action) => {
            if (token !== generation || !active()) return;
            busy = false;
            if (!act(action)) throw Error("Invalid AI action");
          })
          .catch(() => {
            if (token !== generation) return;
            cancel();
            failed = true;
            render();
          });
      }
      render();
    }
    function buildBoard(n) {
      board.replaceChildren();
      board.style.setProperty("--go-size", String(n));
      const low = n === 19 ? 3 : n === 13 ? 3 : 2,
        high = n - 1 - low,
        mid = (n - 1) / 2;
      cells = Array.from({ length: n * n }, (_, p) => {
        const x = p % n,
          y = Math.floor(p / n);
        const el = node(board, "button", "go-cell");
        el.type = "button";
        el.dataset.point = String(p);
        if (!x) el.classList.add("left");
        if (!y) el.classList.add("top");
        if (x === n - 1) el.classList.add("right");
        if (y === n - 1) el.classList.add("bottom");
        const stone = node(el, "span", "go-stone");
        if (
          ([low, high].includes(x) && [low, high].includes(y)) ||
          (x === mid && y === mid) ||
          (n === 19 &&
            [low, mid, high].includes(x) &&
            [low, mid, high].includes(y))
        )
          stone.classList.add("star");
        return el;
      });
      focus = Math.min(focus, cells.length - 1);
    }
    board.addEventListener(
      "click",
      (e) => {
        const el = e.target.closest("[data-point]");
        if (
          el &&
          active() &&
          !setupOpen &&
          el.getAttribute("aria-disabled") !== "true"
        )
          act(Number(el.dataset.point));
      },
      { signal },
    );
    board.addEventListener(
      "focusin",
      (e) => {
        const p = Number(e.target.dataset.point);
        if (!Number.isInteger(p)) return;
        cells[focus].tabIndex = -1;
        focus = p;
        cells[focus].tabIndex = 0;
      },
      { signal },
    );
    board.addEventListener(
      "keydown",
      (e) => {
        const offset = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[e.key];
        if (!offset || !active()) return;
        e.preventDefault();
        const n = state.size,
          clamp = (v) => Math.max(0, Math.min(n - 1, v));
        cells[
          clamp(Math.floor(focus / n) + offset[1]) * n +
            clamp((focus % n) + offset[0])
        ].focus();
      },
      { signal },
    );
    function render() {
      for (const [el, key] of labels) el.textContent = tr(key);
      warning.hidden = setupOpen || !saveFailed;
      setup.setVisible(setupOpen);
      play.hidden = setupOpen;
      history?.render();
      if (setupOpen) {
        online.setup({
          title: tr("reversi.setup"),
          categories: [
            { id: "ai", label: tr("gomoku.ai"), order: 0 },
            { id: "local", label: tr("reversi.local"), order: 1 },
          ],
          selectedCategoryId: setupMode,
          onCategoryChange(mode) {
            setupMode = mode;
            render();
          },
          introduction: t("description"),
          notice: saveFailed ? tr("gomoku.saveFailed") : "",
          onReturn: match
            ? () => {
                setupOpen = false;
                advance();
                cells[focus].focus();
              }
            : null,
          sections: [
            {
              id: "match",
              kind: "settings",
              fields: [
                sizeField(),
                ...(setupMode === "ai"
                  ? [
                      {
                        id: "difficulty",
                        label: tr("gomoku.difficulty"),
                        value: difficulty,
                        options: ["easy", "normal", "hard"].map((value) => ({
                          value,
                          label: t(value),
                        })),
                        onChange(value) {
                          difficulty = value;
                          render();
                        },
                      },
                    ]
                  : []),
              ],
              actions:
                setupMode === "ai"
                  ? [
                      {
                        id: "black",
                        label: tr("gomoku.first"),
                        run: (source) => newMatch(1, source),
                      },
                      {
                        id: "white",
                        label: tr("gomoku.second"),
                        run: (source) => newMatch(2, source),
                      },
                    ]
                  : [
                      {
                        id: "start",
                        label: tr("gomoku.startMatch"),
                        run: (source) => newMatch(1, source),
                      },
                    ],
            },
          ],
        });
        return;
      }
      if (cells.length !== state.board.length) buildBoard(state.size);
      const scoring = state.status === "scoring",
        finished = !!state.winner;
      const counted = finished && match.path.at(-1) === "confirm";
      const total = scoring || counted ? rules.score(state) : null;
      const humanTurn = online.playing
        ? online.canPlay()
        : match.mode === "local" || state.turn === match.human;
      title.textContent = t("name") + " · " + t("size" + state.size);
      detail.textContent = [
        online.playing
          ? online.title + " · " + online.side
          : match.mode === "ai"
            ? "KataGo · " + t(match.difficulty)
            : tr("reversi.local"),
        t("komi"),
      ].join(" · ");
      const turnText = tr("reversi.turn", { side: side(state.turn) });
      status.textContent = finished
        ? counted
          ? t("result", {
              side: side(state.winner),
              n:
                Math.abs(total.margin) /
                (WorkTimeApp.i18n.locale.startsWith("zh") ? 2 : 1),
            })
          : t("resigned", {
              side: side(3 - state.winner),
              winner: side(state.winner),
            })
        : failed
          ? t("failed")
          : busy
            ? tr("gomoku.thinking")
            : scoring
              ? t(match.mode === "ai" ? "review" : "agree", {
                  side: side(state.accepted ? 3 - state.turn : state.turn),
                })
              : illegal
                ? t("illegal")
                : (state.passes
                    ? t("passed", { side: side(3 - state.turn) }) + " "
                    : "") + turnText;
      if (online.playing) {
        settings.textContent = online.backLabel;
        if (!finished && (!illegal || !humanTurn))
          status.textContent = scoring
            ? status.textContent + " " + online.status
            : online.status;
      }
      undo.hidden = online.playing;
      points.hidden = !total;
      if (total)
        points.textContent = t("points", {
          black: total.black,
          white: total.white,
        });
      pass.hidden = resign.hidden = state.status !== "playing";
      pass.disabled = resign.disabled = !humanTurn || busy;
      resume.hidden = accept.hidden = !scoring;
      accept.disabled = busy || (online.playing && !humanTurn);
      resume.disabled = online.playing && !humanTurn;
      retry.hidden = !failed;
      undo.disabled = undoIndex < 0;
      board.setAttribute("aria-label", title.textContent);
      board.setAttribute("aria-busy", String(busy));
      cells.forEach((cell, p) => {
        const color = state.board[p],
          dead = state.dead.includes(p);
        cell.dataset.stone = String(color);
        cell.dataset.owner = String(total?.owner[p] || 0);
        cell.classList.toggle("dead", dead);
        cell.classList.toggle(
          "last",
          p === state.recent[0] && !scoring && !finished,
        );
        cell.tabIndex = p === focus ? 0 : -1;
        cell.setAttribute(
          "aria-disabled",
          String(
            finished ||
              busy ||
              (online.playing && !humanTurn) ||
              (scoring ? !color : !humanTurn || !!color),
          ),
        );
        const coord =
          "ABCDEFGHJKLMNOPQRST"[p % state.size] +
          (state.size - Math.floor(p / state.size));
        cell.setAttribute(
          "aria-label",
          [
            coord,
            color ? side(color) : tr("gomoku.empty"),
            dead ? t("dead") : "",
          ]
            .filter(Boolean)
            .join(" "),
        );
      });
    }
    history = G.createCompletionHistory({
      root,
      host: setup.historyHost,
      playbackHost: controls,
      kind: "match",
      signal,
      records: () => save.matchHistory ?? [],
      title: (record, date) =>
        t("size" + record.config.size) +
        " · " +
        tr("history.matchRecord", {
          date,
          detail:
            record.config.mode === "local"
              ? tr("reversi.local")
              : t(record.config.difficulty),
          result: tr("reversi.victory", { side: side(record.winner) }),
        }),
      onStart(record) {
        online.stop();
        cancel();
        snapshot = { match, state, setupOpen, focus };
        match = { ...record.config, path: [] };
        state = rules.create(match.size);
        setupOpen = false;
      },
      onFrame(path) {
        match = { ...match, path };
        state = rules.restoreMatch(match);
        render();
      },
      onExit() {
        online.refresh();
        ({ match, state, setupOpen, focus } = snapshot);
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
        online.stop();
        paused = true;
        history.pause();
        cancel();
        render();
      },
      resume() {
        paused = false;
        online.refresh();
        advance();
      },
      dispose() {
        online.dispose();
        disposed = true;
        cancel();
        history.dispose();
        root.remove();
      },
    };
  },
});
