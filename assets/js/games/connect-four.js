"use strict";

WorkTimeApp.games.register({
  id: "game-connect-four",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.connectFourRules;
    const id = "game-connect-four";
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const t = (key, params) =>
      WorkTimeApp.i18n.t("games.connectFour." + key, params);
    const shared = (key) => WorkTimeApp.i18n.t("games.gomoku." + key);
    const sideName = (side) => t(side === 1 ? "coral" : "indigo");
    const levelName = (level) => WorkTimeApp.i18n.t("games.chess." + level);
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
    let focus = match?.path.at(-1) ?? 3;
    let task = null,
      history,
      snapshot;
    function node(parent, tag, className = "") {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      parent.append(element);
      return element;
    }
    const root = node(container, "section", "game-connect-four game-session");
    const catalog = G.createGameSetup({
      container: root,
      id: "connect-four-setup",
      signal,
      visible: false,
      actionAttribute: "data-connect-four-action",
      canInteract: () =>
        !paused &&
        !disposed &&
        !signal.aborted &&
        !history?.active &&
        !prompt.isOpen(),
    });
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "connect-four",
        create: R.create,
        play: R.play,
        maxMoves: 42,
      }),
      signal,
      catalog,
      sideName,
      render,
      active: () => !paused && !disposed && !history?.active,
      mount({ position, path }, config) {
        cancel();
        const offline = { state, match, focus };
        match = { ...config, path };
        state = position;
        setupOpen = false;
        focus = path.at(-1) ?? 3;
        render();
        columns[focus].button.focus({ preventScroll: true });
        return () => {
          cancel();
          ({ state, match, focus } = offline);
          setupOpen = true;
        };
      },
      onMove: makeMove,
    });
    function button(parent, action, callback) {
      const element = node(parent, "button", "game-button");
      element.type = "button";
      element.dataset.connectFourAction = action;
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
    const levels = ["easy", "normal", "hard"];
    const play = node(root, "div", "gomoku-play");
    const stage = node(play, "div", "gomoku-stage");
    const board = node(stage, "div", "connect-four-board");
    WorkTimeApp.ui.native.setGroup(board);
    const columns = Array.from({ length: 7 }, (_, col) => {
      const button = node(board, "button", "connect-four-column");
      button.type = "button";
      const slots = Array.from({ length: 6 }, () => {
        const hole = node(button, "span", "connect-four-hole");
        hole.setAttribute("aria-hidden", "true");
        return node(hole, "span", "connect-four-disc");
      });
      button.addEventListener(
        "focus",
        () => {
          columns[focus].button.tabIndex = -1;
          focus = col;
          button.tabIndex = 0;
        },
        { signal },
      );
      button.addEventListener(
        "click",
        () => {
          if (available() && state.turn === match.human) makeMove(col);
        },
        { signal },
      );
      button.addEventListener(
        "keydown",
        (event) => {
          if (!available() || !["ArrowLeft", "ArrowRight"].includes(event.key))
            return;
          event.preventDefault();
          columns[
            Math.max(
              0,
              Math.min(6, col + (event.key === "ArrowRight" ? 1 : -1)),
            )
          ].button.focus();
        },
        { signal },
      );
      return { button, slots };
    });
    const controls = node(play, "div", "gomoku-controls");
    const heading = node(controls, "h3", "gomoku-level-title");
    const feedback = node(controls, "div", "gomoku-feedback");
    const status = node(feedback, "p", "gomoku-status");
    status.setAttribute("role", "status");
    const thinking = G.createThinkingIndicator(controls, "gomoku-thinking");
    const actions = node(controls, "div", "gomoku-actions");
    const undo = button(actions, "undo", () => {
      if (online.playing) return;
      const length = R.undoLength(match);
      if (length < 0) return;
      cancel();
      if (save.matchSession?.recorded)
        save.matchSession = archive.newMatchSession();
      focus = match.path[length];
      match = { ...match, path: match.path.slice(0, length) };
      state = R.replay(match.path);
      persist();
      advance();
    });
    const restart = button(actions, "restart", () => {
      if (!online.playing) prompt.open(restart);
    });
    const settings = button(actions, "setup", () => {
      if (online.playing) return online.back();
      cancel();
      setupOpen = true;
      difficulty = match.difficulty;
      render();
      catalog.focusReturn();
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
        start(match.human, match.difficulty);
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
    function start(human, level = difficulty) {
      cancel();
      match = { mode: "ai", human, difficulty: level, path: [] };
      state = R.create();
      save.matchSession = archive.newMatchSession();
      focus = 3;
      setupOpen = false;
      persist();
      advance();
      columns[focus].button.focus();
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
            simple: state.board.slice(0, 7).filter((v) => !v).length === 1,
            advanced: match.difficulty === "hard",
          }),
        };
        task = request;
        // A blocked or unavailable worker still leaves offline play usable.
        function finish(column) {
          if (task !== request || request.finished) return;
          request.finished = true;
          clearTimeout(request.timer);
          request.worker?.terminate();
          request.pace.wait(() => {
            if (task !== request || !available()) return;
            task = null;
            makeMove(
              R.landing(state.board, column) >= 0
                ? column
                : G.connectFourAI.chooseMove(R, state, "easy"),
            );
          });
        }
        try {
          request.worker = G.connectFourAI.createWorker();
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
    function makeMove(column, confirmed) {
      if (online.playing && !confirmed) {
        if (online.canPlay() && R.play(state, column))
          void online.submit(column);
        return;
      }
      const next = confirmed ?? R.play(state, column);
      if (!next) return;
      state = next;
      match = { ...match, path: [...match.path, column] };
      if (!online.playing) persist();
      advance();
      const row = Math.floor(next.last / 7);
      columns[column].slots[row].animate?.(
        [
          { transform: "translateY(-" + (row + 1) * 119 + "%)" },
          { transform: "translateY(0)" },
        ],
        { duration: 140 + 26 * row, easing: "cubic-bezier(.45,0,.85,1)" },
      );
    }
    function render() {
      root.dataset.playing = String(!setupOpen);
      catalog.setVisible(setupOpen);
      play.hidden = setupOpen;
      warning.hidden = !saveFailed;
      warning.textContent = shared("saveFailed");
      feedback.append(warning);
      history?.render();
      if (setupOpen) {
        online.setup({
          title: WorkTimeApp.i18n.t("games.reversi.setup"),
          categories: [{ id: "ai", label: shared("ai") }],
          selectedCategoryId: "ai",
          introduction: t("description"),
          notice: saveFailed ? shared("saveFailed") : "",
          onReturn: match
            ? () => {
                setupOpen = false;
                advance();
                columns[focus].button.focus();
              }
            : null,
          sections: [
            {
              id: "match",
              kind: "settings",
              fields: [
                {
                  id: "difficulty",
                  label: shared("difficulty"),
                  value: difficulty,
                  options: levels.map((value) => ({
                    value,
                    label: levelName(value),
                  })),
                  onChange(value) {
                    difficulty = value;
                    render();
                  },
                },
              ],
              actionLabel: shared("startMatch"),
              actions: [
                {
                  id: "start-first",
                  label: t("first") + " · " + sideName(1),
                  run: () => start(1),
                },
                {
                  id: "start-second",
                  label: t("second") + " · " + sideName(2),
                  run: () => start(2),
                },
              ],
            },
          ],
        });
        return;
      }
      heading.textContent = online.playing
        ? online.title + " · " + online.side
        : shared("ai") + " - " + levelName(match.difficulty);
      status.textContent =
        state.status === "draw"
          ? shared("draw")
          : state.winner
            ? t("victory", { side: sideName(state.winner) })
            : online.playing
              ? online.status
              : task
                ? shared("thinking")
                : t("turn", { side: sideName(state.turn) });
      thinking.toggleAttribute("data-active", !!task);
      board.dataset.player = String(match.human);
      actionLabels[0].textContent = shared("undo");
      actionLabels[1].textContent = shared("restart");
      actionLabels[2].textContent = online.playing
        ? online.backLabel
        : t("setup");
      undo.hidden = restart.hidden = online.playing;
      undo.disabled = online.playing || R.undoLength(match) < 0;
      board.setAttribute("aria-label", t("name"));
      board.setAttribute("aria-busy", String(!!task));
      columns.forEach(({ button, slots }, col) => {
        const landing = R.landing(state.board, col);
        const canDrop =
          available() &&
          state.status === "playing" &&
          state.turn === match.human &&
          (!online.playing || online.canPlay()) &&
          landing >= 0;
        button.setAttribute("aria-disabled", String(!canDrop));
        button.tabIndex = col === focus ? 0 : -1;
        const discs = [];
        slots.forEach((disc, row) => {
          const p = row * 7 + col;
          const side = state.board[p];
          if (side) discs.unshift(sideName(side));
          disc.dataset.side = String(side);
          disc.classList.toggle("is-preview", canDrop && landing === p);
          disc.classList.toggle("is-winning", state.winning.includes(p));
          disc.classList.toggle("is-last", state.last === p);
        });
        button.setAttribute(
          "aria-label",
          [
            t("column", { n: col + 1 }),
            discs.join(", ") || shared("empty"),
            landing < 0
              ? t("full")
              : t("row", { n: 6 - Math.floor(landing / 7) }),
          ].join(" · "),
        );
      });
    }
    history = G.createCompletionHistory({
      root,
      host: catalog.historyHost,
      playbackHost: controls,
      kind: "match",
      signal,
      records: () => save.matchHistory ?? [],
      title: (record, date) => G.matchRecordTitle(id, record, date),
      onStart(record) {
        online.stop();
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
        online.refresh();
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
        online.stop();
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
        disposed = true;
        online.dispose();
        history.dispose();
        cancel();
        root.remove();
      },
    };
  },
});
