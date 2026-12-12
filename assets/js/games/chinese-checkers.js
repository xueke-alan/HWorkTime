"use strict";

WorkTimeApp.games.register({
  id: "game-chinese-checkers",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.chineseCheckersRules;
    const id = "game-chinese-checkers";
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const t = (key, params) =>
      WorkTimeApp.i18n.t(
        (["setup", "victory", "legal", "last"].includes(key)
          ? "games.reversi."
          : "games.chineseCheckers.") + key,
        params,
      );
    const shared = (key) => WorkTimeApp.i18n.t("games.gomoku." + key);
    const sideName = (side) => t(R.colors[side]);
    const coordinate = (p) =>
      String.fromCharCode(65 + R.points[p].col) + (R.points[p].row + 1);
    const seats = R.layouts[6];
    let viewSeat = -1,
      positions = [];
    function project(point, seat) {
      let { q, r } = point;
      for (let i = 0; i < seat; i++) [q, r] = [q + r, -q];
      // Project the hex lattice onto a flat-topped star with two lower tips.
      return { x: 50 + q * 5.5, y: 50 + ((q + 2 * r) * 11) / 3 };
    }
    let save = {},
      saveFailed = false;
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw !== null) save = archive.normalize(id, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let match = save.state,
      state = match ? R.replay(match.path, match.players) : R.create();
    let setupOpen = !match,
      paused = false,
      disposed = false;
    let difficulty = match?.difficulty ?? "normal";
    let players = match?.players ?? 2,
      setupMode = match?.mode ?? "ai";
    const homeFocus = () =>
      R.goals[R.opposite[match?.mode === "ai" ? match.human : state.turn]][0];
    let focus = match?.path.at(-1)?.[1] ?? homeFocus();
    let selected = null,
      destinations = new Map(),
      flight = null;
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
    const root = node(
      container,
      "section",
      "game-chinese-checkers game-session",
    );
    const catalog = G.createGameSetup({
      container: root,
      id: "checkers-setup",
      signal,
      visible: false,
      actionAttribute: "data-checkers-action",
      canInteract: () =>
        !paused &&
        !disposed &&
        !signal.aborted &&
        !history?.active &&
        !prompt.isOpen(),
    });
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "chinese-checkers",
        create: () => R.create(2),
        play: R.play,
        maxMoves: Number.MAX_SAFE_INTEGER,
      }),
      signal,
      catalog,
      sideName,
      render,
      active: () => !paused && !disposed && !history?.active,
      mount({ position, path }, config) {
        cancel();
        const offline = { state, match, focus };
        match = { ...config, players: 2, path };
        state = position;
        setupOpen = false;
        focus = R.goals[R.opposite[match.human]][0];
        render();
        cells[focus].focus({ preventScroll: true });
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
      element.dataset.checkersAction = action;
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
    const levels = ["normal", "hard", "master"];
    const play = node(root, "div", "gomoku-play");
    const stage = node(play, "div", "gomoku-stage");
    const frame = node(stage, "div", "checkers-frame");
    const board = node(frame, "div", "checkers-board");
    WorkTimeApp.ui.native.setGroup(board);
    const camps = R.layouts[6].map((side) => {
      const camp = node(board, "span", "checkers-camp");
      camp.dataset.home = String(side);
      return { side, camp };
    });
    // The lattice is invariant under 60-degree seat rotations. Draw each edge once.
    const svgNS = "http://www.w3.org/2000/svg";
    const grid = document.createElementNS(svgNS, "svg");
    grid.setAttribute("class", "checkers-grid");
    grid.setAttribute("viewBox", "0 0 100 100");
    grid.setAttribute("preserveAspectRatio", "none");
    grid.setAttribute("aria-hidden", "true");
    const lines = document.createElementNS(svgNS, "path");
    const gridPoints = R.points.map((point) => project(point, 0));
    const edges = R.neighbors.flatMap((neighbors, p) =>
      neighbors
        .filter((to) => to > p)
        .map(
          (to) =>
            "M" +
            gridPoints[p].x +
            " " +
            gridPoints[p].y +
            "L" +
            gridPoints[to].x +
            " " +
            gridPoints[to].y,
        ),
    );
    lines.setAttribute("d", edges.join(""));
    grid.append(lines);
    board.append(grid);
    const cells = R.points.map((point, p) => {
      const cell = node(board, "button", "checkers-cell");
      cell.type = "button";
      cell.dataset.square = String(p);
      cell.addEventListener(
        "focus",
        () => {
          cells[focus].tabIndex = -1;
          focus = p;
          cell.tabIndex = 0;
        },
        { signal },
      );
      cell.addEventListener(
        "click",
        () => {
          if (!available() || !canMove()) return;
          if (state.board[p] === state.turn) {
            selected = p;
            destinations = R.routes(state.board, p);
            render();
          } else if (destinations.has(p)) makeMove([selected, p]);
        },
        { signal },
      );
      return cell;
    });
    function orient(side) {
      const seat = seats.indexOf(side);
      if (seat === viewSeat) return;
      viewSeat = seat;
      positions = R.points.map((point, p) => {
        const { x, y } = project(point, seat);
        const style = { left: x + "%", top: y + "%" };
        Object.assign(cells[p].style, style);
        return style;
      });
      for (const [i, { camp }] of camps.entries())
        camp.dataset.seat = String((i - seat + 6) % 6);
    }
    board.addEventListener(
      "keydown",
      (event) => {
        const dirs = {
          ArrowRight: [0, 5],
          ArrowLeft: [3, 2],
          ArrowDown: [1],
          ArrowUp: [4],
        }[event.key];
        if (!dirs) return;
        event.preventDefault();
        const to = dirs
          .map((dir) => R.neighbors[focus][(dir + viewSeat) % 6])
          .find((p) => p >= 0);
        if (to !== undefined) cells[to].focus();
      },
      { signal },
    );
    const traveler = node(board, "span", "checkers-traveler");
    traveler.hidden = true;
    const result = node(frame, "div", "gomoku-result checkers-result");
    result.setAttribute("aria-hidden", "true");
    result.hidden = true;
    const brush = WorkTimeApp.ui.mountBrushResult(result, "gomoku", signal);
    const controls = node(play, "div", "gomoku-controls");
    const heading = node(controls, "h3", "gomoku-level-title");
    const headingMode = node(heading, "span", "checkers-mode");
    const headingDetails = node(heading, "span", "checkers-details");
    const detailTokens = Array.from({ length: 3 }, () =>
      node(headingDetails, "span"),
    );
    const score = node(controls, "div", "checkers-score");
    const scores = R.layouts[6].map((side) => {
      const item = node(score, "span");
      item.dataset.side = String(side);
      return {
        side,
        item,
        label: node(item, "span"),
        count: node(item, "strong"),
      };
    });
    const feedback = node(controls, "div", "gomoku-feedback");
    const status = node(feedback, "p", "gomoku-status");
    status.setAttribute("role", "status");
    const thinking = G.createThinkingIndicator(controls, "xiangqi-thinking");
    const actions = node(controls, "div", "gomoku-actions");
    function undoLength() {
      const last = match.path.length - 1;
      if (last < 0 || match.mode === "local") return last;
      return state.lastTurns[match.human] ?? -1;
    }
    const undo = button(actions, "undo", () => {
      if (online.playing) return;
      const length = undoLength();
      if (length < 0) return;
      cancel();
      if (save.matchSession?.recorded)
        save.matchSession = archive.newMatchSession();
      match = { ...match, path: match.path.slice(0, length) };
      state = R.replay(match.path, match.players);
      focus = match.path.at(-1)?.[1] ?? homeFocus();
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
      players = match.players ?? 2;
      setupMode = match.mode;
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
        start(match.mode, match.difficulty, match.players ?? 2);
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
    function start(mode, level = difficulty, size = players) {
      cancel();
      state = R.create(size);
      const human =
        mode === "ai" ? state.sides[Math.floor(Math.random() * size)] : 1;
      match = { mode, human, difficulty: level, players: size, path: [] };
      save.matchSession = archive.newMatchSession();
      focus = homeFocus();
      setupOpen = false;
      persist();
      advance();
      cells[focus].focus();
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
    function canMove() {
      return (
        !flight &&
        (!online.playing || online.canPlay()) &&
        !state.winner &&
        (match.mode === "local" || match.human === state.turn)
      );
    }
    function cancel() {
      selected = null;
      destinations.clear();
      flight?.cancel();
      flight = null;
      traveler.hidden = true;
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
        !flight &&
        !task
      ) {
        const request = {
          pace: G.createThinkTurn({
            advanced: match.difficulty !== "normal",
          }),
        };
        task = request;
        const query = {
          board: state.board,
          side: state.turn,
          difficulty: match.difficulty,
          sides: state.sides,
          previous: match.path[state.lastTurns[state.turn]],
        };
        function finish(move) {
          if (task !== request || request.finished) return;
          request.finished = true;
          request.worker?.terminate();
          clearTimeout(request.timer);
          request.pace.wait(() => {
            if (task !== request || !available()) return;
            task = null;
            if (!R.play(state, move))
              move = G.chineseCheckersAI.choose(R, {
                ...query,
                difficulty: "normal",
              });
            if (move) makeMove(move);
          });
        }
        try {
          request.worker = G.chineseCheckersAI.createWorker();
          request.worker.onmessage = (event) => finish(event.data);
          request.worker.onerror = () => finish(null);
          request.timer = setTimeout(() => finish(null), 2400);
          request.worker.postMessage(query);
        } catch {
          finish(null);
        }
      }
      render();
    }
    function makeMove(move, confirmed) {
      if (online.playing && !confirmed) {
        if (online.canPlay() && R.play(state, move)) void online.submit(move);
        return;
      }
      const next = confirmed ?? R.play(state, move);
      if (!next) return;
      if (flight) cancel();
      const [from, to] = move;
      const route = R.routes(state.board, from).get(to);
      const mover = state.turn;
      state = next;
      match = { ...match, path: [...match.path, move] };
      if (!online.playing) persist();
      selected = null;
      destinations.clear();
      const frames = [];
      for (let i = 0; i < route.length; i++) {
        const here = positions[route[i]];
        if (i) {
          const before = positions[route[i - 1]];
          frames.push({
            left: (parseFloat(before.left) + parseFloat(here.left)) / 2 + "%",
            top: (parseFloat(before.top) + parseFloat(here.top)) / 2 - 1 + "%",
            transform: "translate(-50%, -50%) scale(1.15)",
          });
        }
        frames.push({ ...here, transform: "translate(-50%, -50%) scale(1)" });
      }
      traveler.dataset.stone = String(mover);
      traveler.hidden = false;
      const animation = traveler.animate(frames, {
        duration: (route.length - 1) * 180,
        fill: "both",
      });
      flight = animation;
      render();
      animation.onfinish = () => {
        if (flight !== animation) return;
        flight = null;
        traveler.hidden = true;
        animation.cancel();
        advance();
        if (state.winner) {
          const outcome =
            match.mode === "local" || match.human === state.winner
              ? "win"
              : "loss";
          brush.paint("assets/images/gomoku/" + outcome + "-brush.png");
          result.hidden = false;
          resultTimer = setTimeout(() => {
            result.hidden = true;
          }, 2100);
        }
      };
    }
    function render() {
      thinking.toggleAttribute("data-active", !!task);
      if (task) thinking.dataset.side = String(state.turn);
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
          categories: [
            { id: "ai", label: shared("ai") },
            { id: "local", label: t("local") },
          ],
          selectedCategoryId: setupMode,
          onCategoryChange(mode) {
            setupMode = mode;
            render();
          },
          introduction: t("instructions"),
          notice: saveFailed ? shared("saveFailed") : "",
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
                {
                  id: "players",
                  label: t("playerCount"),
                  value: players,
                  options: [2, 3, 4, 5, 6].map((count) => ({
                    id: "players-" + count,
                    value: count,
                    label: t("players", { count }),
                  })),
                  onChange(value) {
                    players = value;
                    render();
                  },
                },
                ...(setupMode === "ai"
                  ? [
                      {
                        id: "difficulty",
                        label: shared("difficulty"),
                        value: difficulty,
                        options: levels.map((value) => ({
                          value,
                          label: shared("ai" + value),
                        })),
                        onChange(value) {
                          difficulty = value;
                          render();
                        },
                      },
                    ]
                  : []),
              ],
              actions: [
                {
                  id: "start",
                  label: shared("startMatch"),
                  run: () => start(setupMode),
                },
              ],
            },
          ],
        });
        return;
      }
      const ai = match.mode === "ai";
      headingMode.textContent = online.playing
        ? online.title
        : ai
          ? shared("ai")
          : t("local");
      const details = online.playing
        ? [online.side]
        : ai
          ? [shared("ai" + match.difficulty), sideName(match.human)]
          : [];
      details.push(t("players", { count: state.sides.length }));
      detailTokens.forEach((token, i) => {
        token.hidden = i >= details.length;
        token.textContent = details[i] ?? "";
      });
      const activeSide = flight
        ? state.board[match.path.at(-1)[1]]
        : state.turn;
      orient(ai || online.playing ? match.human : state.winner || activeSide);
      for (const { side, camp } of camps) {
        const target = R.opposite[activeSide] === side;
        camp.hidden = !state.sides.includes(side) && !target;
        camp.classList.toggle("is-target", target);
      }
      for (const { side, item, label, count } of scores) {
        item.hidden = !state.sides.includes(side);
        label.textContent = sideName(side);
        count.textContent = R.count(state.board, side) + "/10";
      }
      const side = sideName(activeSide);
      status.textContent = flight
        ? t("moving", { side })
        : state.winner
          ? t("victory", { side: sideName(state.winner) })
          : online.playing
            ? online.status
            : task
              ? side + " · " + shared("thinking")
              : t("turn", { side });
      actionLabels[0].textContent = shared("undo");
      actionLabels[1].textContent = shared("restart");
      actionLabels[2].textContent = online.playing
        ? online.backLabel
        : t("setup");
      undo.hidden = restart.hidden = online.playing;
      undo.disabled = online.playing || undoLength() < 0;
      board.setAttribute("aria-label", t("name"));
      board.setAttribute("aria-busy", String(!!task || !!flight));
      for (const [p, cell] of cells.entries()) {
        const disc = state.board[p];
        const last = match.path.at(-1)?.[1] === p;
        cell.dataset.stone = String(flight && last ? 0 : disc);
        cell.classList.toggle("is-last", last && !flight);
        cell.classList.toggle("is-legal", destinations.has(p));
        cell.setAttribute("aria-pressed", String(p === selected));
        cell.tabIndex = focus === p ? 0 : -1;
        cell.setAttribute(
          "aria-disabled",
          String(!canMove() || (disc !== state.turn && !destinations.has(p))),
        );
        cell.setAttribute(
          "aria-label",
          [
            coordinate(p),
            disc
              ? sideName(disc)
              : destinations.has(p)
                ? t("legal")
                : shared("empty"),
            last ? t("last") : "",
          ]
            .filter(Boolean)
            .join(" · "),
        );
      }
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
        state = R.create(match.players);
        setupOpen = false;
      },
      onFrame(path) {
        match = { ...match, path };
        state = R.replay(path, match.players);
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
