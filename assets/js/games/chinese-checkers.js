"use strict";

WorkTimeApp.games.register({
  id: "game-chinese-checkers",
  nameKey: "games.chineseCheckers.name",
  descriptionKey: "games.chineseCheckers.description",
  icon: "game-chinese-checkers",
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
    const catalog = G.createLevelPage(
      root,
      "checkers-setup",
      signal,
      "games.reversi.setup",
    );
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
    function selectMode(mode) {
      setupMode = mode;
      render();
    }
    const aiMode = button(catalog.categories, "ai", () => selectMode("ai"));
    aiMode.setAttribute("aria-controls", catalog.entries.id);
    const local = button(catalog.categories, "local", () =>
      selectMode("local"),
    );
    const setup = node(catalog.entries, "div", "gomoku-match-setup");
    const setupHeading = node(setup, "h3", "gomoku-level-title");
    const description = node(setup, "p", "gomoku-detail");
    const playerLabel = node(setup, "h4", "gomoku-start-title");
    const playerChoices = node(setup, "div", "checkers-player-count");
    const counts = [2, 3, 4, 5, 6];
    const playerButtons = counts.map((n) =>
      button(playerChoices, "players-" + n, () => {
        players = n;
        render();
      }),
    );
    const difficultyLabel = node(setup, "h4", "gomoku-start-title");
    const choices = node(setup, "div", "gomoku-difficulties");
    const levels = ["normal", "hard", "master"];
    const difficultyButtons = levels.map((level) =>
      button(choices, level, () => {
        difficulty = level;
        render();
      }),
    );
    const startButton = button(setup, "start", () => start(setupMode));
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
    const restart = button(actions, "restart", () => prompt.open(restart));
    const settings = button(actions, "setup", () => {
      cancel();
      setupOpen = true;
      difficulty = match.difficulty;
      players = match.players ?? 2;
      setupMode = match.mode;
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
    function makeMove(move) {
      const next = R.play(state, move);
      if (!next) return;
      const [from, to] = move;
      const route = R.routes(state.board, from).get(to);
      const mover = state.turn;
      state = next;
      match = { ...match, path: [...match.path, move] };
      persist();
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
                cells[focus].focus();
              }
            : null,
        );
        const ai = setupMode === "ai";
        aiMode.textContent = shared("ai");
        setupHeading.textContent = ai ? shared("ai") : t("local");
        aiMode.setAttribute("aria-pressed", String(ai));
        local.setAttribute("aria-pressed", String(!ai));
        local.textContent = t("local");
        description.textContent = t("instructions");
        playerLabel.textContent = t("playerCount");
        for (const [i, el] of playerButtons.entries()) {
          el.textContent = t("players", { count: counts[i] });
          el.setAttribute("aria-pressed", String(players === counts[i]));
        }
        difficultyLabel.hidden = choices.hidden = !ai;
        difficultyLabel.textContent = shared("difficulty");
        for (const [i, el] of difficultyButtons.entries()) {
          el.textContent = shared("ai" + levels[i]);
          el.setAttribute("aria-pressed", String(levels[i] === difficulty));
        }
        startButton.textContent = shared("startMatch");
        return;
      }
      const ai = match.mode === "ai";
      headingMode.textContent = ai ? shared("ai") : t("local");
      const details = ai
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
      orient(ai ? match.human : state.winner || activeSide);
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
          : task
            ? side + " · " + shared("thinking")
            : t("turn", { side });
      actionLabels[0].textContent = shared("undo");
      actionLabels[1].textContent = shared("restart");
      actionLabels[2].textContent = t("setup");
      undo.disabled = undoLength() < 0;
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
