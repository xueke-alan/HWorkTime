"use strict";

WorkTimeApp.games.register({
  id: "game-gomoku",
  nameKey: "games.gomoku.name",
  descriptionKey: "games.gomoku.description",
  icon: "game-gomoku",
  create({ container, signal }) {
    const compat = WorkTimeApp.ui.animationCompat;
    let resultEffect = null;
    const resultImages = Object.fromEntries(
      ["win", "loss", "draw", "solve"].map((outcome) => {
        const image = new Image();
        image.src = "assets/images/gomoku/" + outcome + "-brush.png";
        return [outcome, image];
      }),
    );
    const archive = WorkTimeApp.services.gameArchive;
    let history = null,
      replaySnapshot = null;
    let matchHistory = null,
      matchReplaySnapshot = null;
    let online = null,
      onlineSnapshot = null,
      onlineReplay = null,
      onlineHead = null,
      onlineSending = false,
      onlineForbidden = false;
    const recordedRooms = new Set();
    const gomokuOnlineLabels = new Set([
      "onlineHelp",
      "onlineJoinPreview",
      "onlinePreviousProgress",
      "onlineStatusWaitingPlayer",
      "onlineStatusYourTurn",
      "onlineStatusTheirTurn",
      "onlineStatusSendingMove",
      "onlineStatusFinished",
    ]);
    const replaying = () => history?.active || matchHistory?.active;
    const storage = archive.session(),
      key = archive.keys["game-gomoku"];
    const rules = WorkTimeApp.games.gomokuRules,
      levels = WorkTimeApp.data.gomoku;
    const t = (name, params) =>
      WorkTimeApp.i18n.t("games.gomoku." + name, params);
    let save = { version: 1, current: null, drafts: {}, completed: {} },
      saveFailed = false;
    try {
      const raw = storage.getItem(key);
      if (raw !== null)
        save = archive.normalize("game-gomoku", JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let level = levels.find(({ id }) => id === save.current);
    let returnLevel = level ?? (save.match ? { id: "ai", group: "ai" } : null);
    let match = save.match ?? { difficulty: "normal", human: 1, path: [] };
    const engine = WorkTimeApp.games.createGomokuEngine();
    let thinking = false,
      aiFailed = false;
    let thought = null,
      searchGeneration = 0;
    const isMatch = () => level?.id === "ai";
    const isOnline = () => level?.id === "online";
    const onlineActive = () =>
      !paused && !signal.aborted && !document.hidden && !replaying();
    const onlineColor = (seat) => t(seat === 0 ? "black" : "white");
    const onlineRule = (forbidden) => t(forbidden ? "forbidden" : "freestyle");
    const onlineText = (name, params) =>
      WorkTimeApp.i18n.t(
        "games." +
          (gomokuOnlineLabels.has(name) ? "gomoku." : "battleship.") +
          name,
        params,
      );
    if (!level && save.match) level = { id: "ai", group: "ai" };
    let state = isMatch()
      ? rules.restoreMatch(match)
      : level
        ? rules.restore(level, save.drafts[level.id].path)
        : null;
    let renderedBoard = state?.board.slice() ?? null;
    save.matchSession ||= archive.newMatchSession();
    if (save.match && rules.restoreMatch(save.match).status !== "playing")
      save.matchSession.recorded = true;
    let group = level?.group ?? "easy",
      focus = state?.path.at(-1) ?? 112,
      paused = false,
      preview = null;
    function node(parent, tag, className) {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      parent.append(element);
      return element;
    }
    function button(parent, action, callback) {
      const element = node(parent, "button", "game-button");
      element.type = "button";
      element.dataset.gomokuAction = action;
      element.addEventListener(
        "click",
        (event) => {
          if (!paused && !signal.aborted) callback(event.detail === 0);
        },
        { signal },
      );
      return element;
    }
    const root = node(container, "section", "game-gomoku game-session");
    let selectedDifficulty = match.difficulty;
    let selectedForbidden = save.forbidden ?? false;
    let forbiddenNotice = null;
    const catalog = WorkTimeApp.games.createLevelPicker({
      container: root,
      id: "gomoku-level-page",
      signal,
      onCategoryChange(name) {
        if (!paused && !signal.aborted) {
          if (name !== "online") closeOnline();
          group = name;
          if (name === "online" && !online) openOnline();
          render();
        }
      },
      onSelectLevel(id) {
        if (!paused && !signal.aborted)
          start(
            levels.findIndex((entry) => entry.id === id),
            true,
          );
      },
    });
    function openMatch(keyboard) {
      closeOnline();
      settle();
      level = { id: "ai", group: "ai" };
      returnLevel = level;
      group = "ai";
      state = rules.restoreMatch(match);
      renderedBoard = state.board.slice();
      focus = state.path.at(-1) ?? 112;
      update();
      render();
      scheduleAI();
      if (keyboard) cells[focus].focus();
    }

    function onlinePhase() {
      if (onlineSnapshot?.status !== "Connected") return null;
      const { local, view } = onlineSnapshot;
      if (!view?.actors[1] || view.actors[local?.seat] !== local?.actorId)
        return null;
      return view.state.winner === null ? "battle" : "finished";
    }

    function canPlayOnline() {
      return (
        onlineActive() &&
        !onlineSending &&
        onlinePhase() === "battle" &&
        !onlineSnapshot.local.pending &&
        onlineSnapshot.view.state.turn === onlineSnapshot.local.seat
      );
    }

    function onlinePosition() {
      const { position, winner } = onlineSnapshot.view.state;
      const status =
        winner === null
          ? "playing"
          : winner === "draw"
            ? "draw"
            : winner === onlineSnapshot.local.seat
              ? "won"
              : "lost";
      return { ...position, status };
    }

    function openOnline() {
      online = WorkTimeApp.games.createOnlineLobby({
        game: WorkTimeApp.games.gomokuOnline,
        signal,
        t: onlineText,
        active: onlineActive,
        isLobbyVisible: () => !level && group === "online",
        getConfig: () => ({ forbidden: onlineForbidden }),
        phase: onlinePhase,
        onLobbyChange: render,
        onSnapshot: showOnline,
        onEnter() {
          settle();
          level = { id: "online", group: "online" };
          state = onlinePosition();
          onlineHead = onlineSnapshot.view.state.head;
          renderedBoard = state.board.slice();
          focus = state.path.at(-1) ?? 112;
          render();
          cells[focus].focus({ preventScroll: true });
        },
        onLeave() {
          onlineSnapshot = null;
          onlineSending = false;
          level = state = null;
          render();
        },
        progressText: ({ finished, started, moves }) =>
          onlineText(
            finished
              ? "onlinePreviousFinished"
              : started
                ? "onlinePreviousProgress"
                : "onlineStatusWaitingPlayer",
            { moves },
          ),
        roomText: (snapshot) =>
          [
            onlineRule(snapshot.room.config.forbidden),
            t("matchPlayed", {
              played: snapshot.view?.state.position.path.length ?? 0,
            }),
          ].join(" · "),
        joinText: ({ code, host, config }) =>
          t("onlineJoinPreview", {
            code,
            host,
            rule: onlineRule(config.forbidden),
          }),
        playerText: (seat, name) => onlinePlayer(seat, name),
      });
    }

    function onlinePlayer(seat, name) {
      return t("onlinePlayerSeat", { side: onlineColor(seat), name });
    }

    function closeOnline() {
      online?.dispose();
      online = onlineSnapshot = null;
      onlineSending = false;
    }

    function showOnline(snapshot) {
      const previous = onlineSnapshot;
      const previousSaveFailed = saveFailed;
      onlineSnapshot = snapshot;
      const phase = onlinePhase();
      if (snapshot.status === "Connected") {
        online.message =
          phase === "finished"
            ? "Finished"
            : !phase
              ? "WaitingPlayer"
              : snapshot.view.state.turn === snapshot.local.seat
                ? "YourTurn"
                : "TheirTurn";
      }
      if (phase === "finished" && !recordedRooms.has(snapshot.room.roomId)) {
        try {
          save.matchHistory = storage.recordOnlineGomoku({
            roomId: snapshot.room.roomId,
            finishedAt: snapshot.finishedAt,
            human: snapshot.local.seat + 1,
            forbidden: snapshot.room.config.forbidden,
            path: snapshot.view.state.position.path,
          });
          recordedRooms.add(snapshot.room.roomId);
          saveFailed = false;
        } catch {
          saveFailed = true;
        }
        if (
          !level &&
          group === "online" &&
          (!saveFailed || previousSaveFailed !== saveFailed)
        )
          render();
      }
      if (!isOnline() || onlineReplay) {
        if (!level && online.entered && previous?.status !== snapshot.status)
          render();
        return;
      }
      const changed = phase && snapshot.view.state.head !== onlineHead;
      const animate =
        changed && phase === "finished" && state.status === "playing";
      if (changed) {
        state = onlinePosition();
        onlineHead = snapshot.view.state.head;
        forbiddenNotice = null;
      }
      if (
        changed ||
        previous?.status !== snapshot.status ||
        previousSaveFailed !== saveFailed
      )
        render();
      if (animate) showResult();
    }
    const play = node(root, "div", "gomoku-play");
    const stage = node(play, "div", "gomoku-stage");
    const board = node(stage, "div", "gomoku-board");
    WorkTimeApp.ui.native.setGroup(board);
    const art = node(board, "div", "gomoku-art");
    art.setAttribute("aria-hidden", "true");
    const grid = Array.from(
      { length: 15 },
      (_, i) => `M${i + 0.5} .5v14M.5 ${i + 0.5}h14`,
    ).join("");
    art.innerHTML = `<svg viewBox="0 0 15 15" focusable="false"><path d="${grid}"/>${[48, 56, 112, 168, 176].map((p) => `<circle cx="${(p % 15) + 0.5}" cy="${Math.floor(p / 15) + 0.5}" r=".075"/>`).join("")}</svg>`;
    let hoveredSquare = null;
    const cells = Array.from({ length: 225 }, (_, p) => {
      const cell = node(board, "button", "gomoku-cell");
      cell.type = "button";
      cell.dataset.square = p;
      const stone = node(cell, "span", "gomoku-stone");
      stone.setAttribute("aria-hidden", "true");
      cell.addEventListener(
        "focus",
        () => {
          focus = p;
          updateBlockedHint(p);
        },
        { signal },
      );
      cell.addEventListener(
        "pointerenter",
        () => {
          hoveredSquare = p;
          updateBlockedHint(p);
        },
        { signal },
      );
      cell.addEventListener(
        "pointerleave",
        () => {
          hoveredSquare = null;
        },
        { signal },
      );
      cell.addEventListener("click", () => attempt(p), { signal });
      return cell;
    });
    function updateBlockedHint(p) {
      const blackTurn = isOnline()
        ? canPlayOnline() &&
          onlineSnapshot.room.config.forbidden &&
          onlineSnapshot.local.seat === 0
        : isMatch() && match.forbidden && match.human === 1;
      const reason =
        blackTurn &&
        !paused &&
        !thinking &&
        !preview &&
        state.status === "playing" &&
        state.path.length % 2 === 0 &&
        !state.board[p]
          ? rules.forbiddenReason(state.board, p)
          : null;
      const cell = cells[p];
      if (!reason) {
        delete cell.dataset.forbidden;
        cell.removeAttribute("aria-description");
        return;
      }
      cell.dataset.forbidden = reason;
      cell.setAttribute("aria-description", t(reason));
    }
    const controls = node(play, "div", "gomoku-controls");
    const resultLayer = node(board, "div", "gomoku-result");
    resultLayer.hidden = true;
    resultLayer.setAttribute("aria-hidden", "true");
    const brush = WorkTimeApp.ui.mountBrushResult(
      resultLayer,
      "gomoku",
      signal,
    );
    const { image: resultArt, wash: resultWash, splash: resultSplash } = brush;
    const objective = node(controls, "div", "gomoku-objective");
    const title = node(objective, "h3", "gomoku-level-title");
    const goalText = node(objective, "p", "gomoku-detail");
    const played = node(objective, "p", "gomoku-detail");
    const feedback = node(controls, "div", "gomoku-feedback");
    const status = node(feedback, "p", "gomoku-status");
    status.setAttribute("role", "status");
    const thinkingIndicator = WorkTimeApp.games.createThinkingIndicator(
      controls,
      "gomoku-thinking",
    );
    const actions = node(controls, "div", "gomoku-actions");
    const undo = button(actions, "undo", (keyboard) => {
      settle();
      if (isMatch()) {
        const path = [...state.path];
        do {
          path.pop();
        } while (path.length && (path.length % 2) + 1 !== match.human);
        match.path = path;
        state = rules.restoreMatch(match);
        renderedBoard = state.board.slice();
        update();
        render();
        scheduleAI();
        if (keyboard) cells[focus].focus();
        return;
      }
      const path = state.path.slice(
        0,
        state.path.length - (state.path.length % 2 ? 1 : 2),
      );
      state = rules.restore(level, path);
      renderedBoard = state.board.slice();
      update();
      render();
      if (keyboard) cells[focus].focus();
    });
    const restart = button(actions, "restart", (keyboard) => {
      if (isMatch()) {
        restartPrompt.open(restart);
        return;
      }
      settle();
      state = rules.create(level);
      renderedBoard = state.board.slice();
      update();
      render();
      scheduleAI();
      if (keyboard) cells[focus].focus();
    });
    const restartPrompt = WorkTimeApp.games.createRestartPrompt({
      host: stage,
      signal,
      onOpen() {
        paused = true;
        settle();
      },
      onCancel() {
        paused = false;
        render();
        scheduleAI();
      },
      onConfirm() {
        paused = false;
        save.matchSession = archive.newMatchSession();
        match.path = [];
        state = rules.restoreMatch(match);
        renderedBoard = state.board.slice();
        update();
        render();
        scheduleAI();
        cells[focus].focus({ preventScroll: true });
      },
    });
    const next = button(actions, "next", (keyboard) =>
      start(levels.indexOf(level) + 1, keyboard),
    );
    actions.prepend(next);
    const choose = button(actions, "choose", () => {
      settle();
      if (isOnline()) {
        level = state = null;
        render();
        catalog.focusCategory("online");
        return;
      }
      const index = levels.indexOf(level);
      level = null;
      save.current = null;
      persist();
      render();
      if (index < 0) catalog.focusCategory("ai");
      else catalog.focus(levels[index].id);
    });
    const warning = node(root, "p", "gomoku-warning");
    warning.setAttribute("role", "status");
    function persist() {
      if (replaying()) return;
      try {
        storage.setItem(key, JSON.stringify(save));
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
    }
    function update(record = false) {
      if (replaying() || isOnline()) return;
      if (isMatch()) {
        match.path = [...state.path];
        save.match = { ...match, path: [...match.path] };
        if (["won", "lost"].includes(state.status))
          archive.recordMatch(save, "game-gomoku", match, state.path);
        save.current = null;
        persist();
        return;
      }
      if (state.status === "won") {
        if (record) archive.addCompletion(save, level.id, state.path);
        save.completed[level.id] ??= { path: [...state.path] };
        delete save.drafts[level.id];
        save.current = null;
      } else {
        save.drafts[level.id] = { path: [...state.path] };
        save.current = level.id;
      }
      persist();
    }
    function settle() {
      forbiddenNotice = null;
      searchGeneration++;
      thought?.cancel();
      thought = null;
      clearResult();
      engine.cancel();
      thinking = false;
      preview = null;
      board.removeAttribute("data-replying");
    }
    function thinkFor(board) {
      return WorkTimeApp.games.createThinkTurn({
        simple:
          board.filter(Boolean).length < 4 ||
          board.filter((stone) => !stone).length === 1 ||
          rules.threats(board, 1, isMatch() && match.forbidden).length > 0 ||
          rules.threats(board, 2, isMatch() && match.forbidden).length > 0,
        advanced: isMatch()
          ? match.difficulty !== "normal"
          : level.group === "hard",
      });
    }
    function clearResult() {
      const effect = resultEffect;
      resultEffect = null;
      clearTimeout(effect?.timer);
      effect?.decode?.cancel();
      effect?.animations.forEach((animation) => animation.cancel());
      resultLayer.hidden = true;
      delete resultLayer.dataset.result;
    }
    function showResult() {
      if (replaying()) return;
      if (
        paused ||
        signal.aborted ||
        document.hidden ||
        preview ||
        !level ||
        state.status === "playing"
      )
        return;
      clearResult();
      const outcome =
        state.status === "won"
          ? isMatch() || isOnline()
            ? "win"
            : "solve"
          : state.status === "lost"
            ? "loss"
            : "draw";
      const effect = { animations: [], decode: null, timer: null };
      resultEffect = effect;
      brush.paint(resultImages[outcome].src);
      effect.decode = compat.decode(resultArt);
      effect.decode.finished.then(() => {
        if (resultEffect !== effect) return;
        if (
          paused ||
          signal.aborted ||
          document.hidden ||
          !resultArt.naturalWidth
        ) {
          clearResult();
          return;
        }
        resultLayer.dataset.result = outcome;
        resultLayer.hidden = false;
        const animated = typeof resultArt.animate === "function";
        brush.paint(resultImages[outcome].src, animated);
        if (animated) {
          const track = (element, frames, duration, delay = 0) =>
            effect.animations.push(
              compat.animate(element, frames, {
                duration,
                delay,
                fill: "both",
                easing: "ease-in-out",
              }),
            );
          track(
            resultArt,
            [
              { opacity: 0, transform: "scale(1.06)", offset: 0 },
              { opacity: 1, transform: "scale(1)", offset: 400 / 2200 },
              { opacity: 1, transform: "scale(1)", offset: 1700 / 2200 },
              { opacity: 0, transform: "scale(1)", offset: 1 },
            ],
            2200,
          );
          track(
            resultWash,
            [
              { opacity: 0, transform: "scale(.82)", offset: 0 },
              { opacity: 0.35, transform: "scale(.94)", offset: 0.3 },
              { opacity: 0.2, transform: "scale(1)", offset: 0.7 },
              { opacity: 0, transform: "scale(1.06)", offset: 1 },
            ],
            2100,
          );
          track(
            resultSplash,
            [
              { opacity: 0, transform: "scale(.9)", offset: 0 },
              { opacity: 0.15, transform: "scale(.98)", offset: 0.35 },
              { opacity: 0, transform: "scale(1.04)", offset: 1 },
            ],
            1600,
            150,
          );
        }
        effect.timer = setTimeout(
          () => {
            if (resultEffect === effect) clearResult();
          },
          animated ? 2200 : 1800,
        );
      });
    }
    function start(index, keyboard) {
      if (!levels[index]) return;
      closeOnline();
      settle();
      level = levels[index];
      returnLevel = level;
      group = level.group;
      state = rules.restore(level, save.drafts[level.id]?.path ?? []);
      renderedBoard = state.board.slice();
      focus = 112;
      update();
      render();
      if (keyboard) cells[focus].focus();
    }
    function attempt(p) {
      if (paused || signal.aborted || preview || thinking || !level) return;
      if (isOnline()) {
        if (!canPlayOnline() || state.board[p]) return;
        const { view, local, room } = onlineSnapshot;
        const reason =
          room.config.forbidden && local.seat === 0
            ? rules.forbiddenReason(state.board, p)
            : null;
        forbiddenNotice = reason;
        if (reason) {
          render();
          return;
        }
        focus = p;
        onlineSending = true;
        const session = online.session;
        render();
        void session
          .submit({ type: "move", cell: p, head: view.state.head })
          .finally(() => {
            if (online?.session !== session || signal.aborted) return;
            onlineSending = false;
            render();
          });
        return;
      }
      if (isMatch()) {
        if (
          state.status !== "playing" ||
          (state.path.length % 2) + 1 !== match.human ||
          state.board[p]
        )
          return;
        const reason =
          match.forbidden && match.human === 1
            ? rules.forbiddenReason(state.board, p)
            : null;
        if (reason) {
          forbiddenNotice = reason;
          render();
          return;
        }
        forbiddenNotice = null;
        state = rules.restoreMatch({ ...match, path: [...state.path, p] });
        focus = p;
        update();
        render();
        scheduleAI();
        showResult();
        return;
      }
      const black = rules.placeStone(state, p, 1);
      if (!black) return;
      focus = p;
      const white =
        black.status === "playing" ? rules.puzzleReply(level, black) : null;
      if (black.status === "playing" && white == null) {
        state = black;
        searchPuzzleReply();
        return;
      }
      state = white == null ? black : rules.placeStone(black, white, 2);
      update(true);
      if (white != null) {
        preview = black.board;
        const generation = searchGeneration;
        thought = thinkFor(preview);
        thought.wait(() => {
          if (generation !== searchGeneration || paused || signal.aborted)
            return;
          thought = null;
          preview = null;
          render();
          showResult();
        });
      }
      render();
      if (!preview) showResult();
    }
    function afterStonePaint() {
      // Let the board paint before a cold engine can occupy the main thread.
      return new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    }
    async function searchPuzzleReply() {
      if (replaying() || paused || document.hidden || signal.aborted) return;
      const generation = searchGeneration;
      const position = state;
      thinking = true;
      thought = thinkFor(position.board);
      render();
      await afterStonePaint();
      if (generation !== searchGeneration || signal.aborted) return;
      // Bound worker startup as well as the search so offline play can continue.
      const deadline = setTimeout(() => engine.cancel(), 4000);
      let white;
      try {
        ({ move: white } = await engine.search(position, "hard", level.board));
      } catch {
        // Use the local tactical defense if the engine is unavailable.
      } finally {
        clearTimeout(deadline);
      }
      if (generation !== searchGeneration || signal.aborted) return;
      thought.wait(() => {
        if (generation !== searchGeneration || paused || signal.aborted) return;
        const reply = white ?? rules.vctFallbackReply(level, position);
        state = rules.placeStone(position, reply, 2);
        thought = null;
        thinking = false;
        update();
        render();
        showResult();
      });
    }
    async function scheduleAI() {
      if (replaying()) return;
      if (restartPrompt.isOpen()) return;
      if (
        !isMatch() ||
        paused ||
        document.hidden ||
        signal.aborted ||
        thinking ||
        state.status !== "playing" ||
        (state.path.length % 2) + 1 === match.human
      )
        return;
      aiFailed = false;
      thinking = true;
      const generation = searchGeneration;
      const wins = rules.threats(state.board, 3 - match.human, match.forbidden);
      const blocks = rules.threats(state.board, match.human, match.forbidden);
      const forced =
        wins[0] ??
        (blocks.length === 1 &&
        rules.legalMove(
          state.board,
          blocks[0],
          3 - match.human,
          match.forbidden,
        )
          ? blocks[0]
          : null);
      const quick = forced !== null || state.path.length === 1;
      thought = quick ? null : thinkFor(state.board);
      render();
      await afterStonePaint();
      if (generation !== searchGeneration || paused || signal.aborted) return;
      try {
        if (forced !== null) {
          // Keep decisive replies brisk while leaving a short, natural pause.
          await new Promise((resolve) =>
            setTimeout(resolve, 220 + Math.random() * 130),
          );
        }
        const p =
          forced ??
          (
            await engine.search(
              state,
              match.difficulty,
              undefined,
              match.forbidden,
            )
          ).move;
        if (generation !== searchGeneration || paused || signal.aborted) return;
        const nextState = rules.restoreMatch({
          ...match,
          path: [...state.path, p],
        });
        if (!nextState) throw Error("Invalid AI move");
        const finish = () => {
          thought = null;
          thinking = false;
          state = nextState;
          update();
          render();
          showResult();
        };
        if (thought) thought.wait(finish);
        else finish();
      } catch {
        if (generation !== searchGeneration || signal.aborted) return;
        settle();
        aiFailed = true;
        render();
      }
    }
    function render() {
      if (signal.aborted) return;
      history?.render();
      matchHistory?.render();
      root.dataset.category = group;
      catalog.update({
        onReturn:
          group === "online"
            ? online?.entered && onlinePhase()
              ? online.enterGame
              : null
            : returnLevel
              ? () =>
                  returnLevel.id === "ai"
                    ? openMatch(true)
                    : start(levels.indexOf(returnLevel), true)
              : null,
      });
      catalog.setVisible(!level);
      play.hidden = !level;
      root.dataset.playing = String(!!level);
      warning.hidden = !saveFailed && !forbiddenNotice;
      warning.textContent = forbiddenNotice
        ? t(forbiddenNotice)
        : t("saveFailed");
      (level ? feedback : root).append(warning);
      if (!level) {
        catalog.update({
          selectedCategoryId: group,
          currentLevelId: returnLevel?.id,
          categories: ["easy", "medium", "hard", "ai", "online"].map(
            (name, i) => ({
              id: name,
              order: i,
              label: t(name),
            }),
          ),
          levels: levels.map((entry, index) => ({
            id: entry.id,
            categoryId: entry.group,
            number: index + 1,
            label: t("level", { number: index + 1 }),
            completed: Object.hasOwn(save.completed, entry.id),
            hasDraft: !!save.drafts[entry.id]?.path.length,
          })),
          sections:
            group === "ai"
              ? [
                  {
                    id: "ai",
                    kind: "settings",
                    title: t("ai"),
                    description: t("engineName"),
                    fields: [
                      {
                        id: "difficulty",
                        label: t("difficulty"),
                        value: selectedDifficulty,
                        options: ["normal", "hard", "master"].map((value) => ({
                          value,
                          label: t("ai" + value),
                        })),
                        onChange(value) {
                          selectedDifficulty = value;
                          render();
                        },
                      },
                      {
                        id: "forbidden",
                        kind: "toggle",
                        label: t("forbidden"),
                        value: selectedForbidden ? "on" : "off",
                        options: [
                          { value: "off", label: t("freestyle") },
                          {
                            value: "on",
                            label: t("forbidden"),
                            description: t("forbiddenNote"),
                          },
                        ],
                        onChange(value) {
                          selectedForbidden = value === "on";
                          save.forbidden = selectedForbidden;
                          persist();
                          render();
                        },
                      },
                    ],
                  },
                  {
                    id: "start",
                    kind: "settings",
                    title: t("startMatch"),
                    actions: [1, 2].map((human) => ({
                      id: "start-" + human,
                      label:
                        t("start") +
                        " · " +
                        t(human === 1 ? "first" : "second"),
                      run() {
                        match = {
                          difficulty: selectedDifficulty,
                          human,
                          forbidden: selectedForbidden,
                          path: [],
                        };
                        save.matchSession = archive.newMatchSession();
                        openMatch(true);
                      },
                    })),
                  },
                ]
              : group === "online"
                ? [
                    {
                      id: "online-room",
                      kind: "settings",
                      fields: online?.session
                        ? []
                        : [
                            {
                              id: "online-rule",
                              kind: "toggle",
                              label: t("onlineRule"),
                              value: onlineForbidden ? "on" : "off",
                              options: [
                                { value: "off", label: onlineRule(false) },
                                {
                                  value: "on",
                                  label: onlineRule(true),
                                  description: t("forbiddenNote"),
                                },
                              ],
                              onChange(value) {
                                onlineForbidden = value === "on";
                                render();
                              },
                            },
                          ],
                      content: online?.panel,
                    },
                  ]
                : undefined,
          notice: forbiddenNotice
            ? t(forbiddenNotice)
            : saveFailed
              ? t("saveFailed")
              : "",
        });
        return;
      }
      if (isOnline()) {
        title.textContent = t("online");
        const { local, room, view } = onlineSnapshot ?? {};
        const seat = onlineReplay ? onlineReplay.human - 1 : local.seat;
        goalText.textContent = [
          onlineRule(onlineReplay?.forbidden ?? room.config.forbidden),
          t("onlineYourColor", { side: onlineColor(seat) }),
          ...(!onlineReplay
            ? view.names.map((name, i) =>
                onlinePlayer(i, name ?? onlineText("onlinePreviousUnnamed")),
              )
            : []),
        ].join(" · ");
        played.textContent = t("matchPlayed", { played: state.path.length });
        status.textContent =
          state.status !== "playing"
            ? t("match" + state.status)
            : onlineReplay
              ? ""
              : onlineText(
                  "onlineStatus" +
                    (onlineSending &&
                    ["Busy", "Connected"].includes(onlineSnapshot.status)
                      ? "SendingMove"
                      : onlineSnapshot.status === "Connected"
                        ? online.message
                        : onlineSnapshot.status),
                );
      } else if (isMatch()) {
        title.textContent = t("ai") + " · " + t("ai" + match.difficulty);
        goalText.textContent =
          t(match.human === 1 ? "first" : "second") +
          " · " +
          t(match.forbidden ? "forbidden" : "freestyle");
        played.textContent = t("matchPlayed", { played: state.path.length });
        status.textContent = t(
          aiFailed
            ? "aiFailed"
            : thinking
              ? match.human === 1
                ? "replying"
                : "blackThinking"
              : state.status === "playing"
                ? "matchTurn"
                : "match" + state.status,
        );
      } else {
        title.textContent = t("level", { number: levels.indexOf(level) + 1 });
        WorkTimeApp.games.paintDetailNumbers(
          goalText,
          t(level.vct ? "vctObjective" : "objective", {
            goal: level.goal,
          }),
        );
        WorkTimeApp.games.paintDetailNumbers(
          played,
          t("played", {
            played: Math.ceil(state.path.length / 2),
          }),
        );
        status.textContent = t(
          preview || thinking
            ? "replying"
            : state.status === "playing"
              ? "turn"
              : state.status,
        );
      }
      thinkingIndicator.dataset.side =
        isMatch() && match.human === 2 ? "black" : "white";
      thinkingIndicator.toggleAttribute(
        "data-active",
        !paused && !aiFailed && (thinking || !!preview),
      );
      for (const [control, name, icon] of [
        [undo, "undo", "undo"],
        [restart, "restart", "restart-alt"],
        [next, "next", "play-arrow"],
        [choose, "choose", "grid-4x4"],
      ]) {
        control.replaceChildren(WorkTimeApp.games.createIcon(icon));
        const label = node(control, "span", "gomoku-action-label");
        const text = t(name === "choose" && isOnline() ? "onlineLobby" : name);
        label.textContent = text;
        control.setAttribute("aria-label", text);
      }
      undo.hidden = restart.hidden = isOnline();
      undo.disabled =
        state.path.length <= (isMatch() && match.human === 2 ? 1 : 0);
      next.hidden =
        isMatch() ||
        isOnline() ||
        state.status !== "won" ||
        !!preview ||
        level === levels.at(-1);
      board.setAttribute(
        "aria-label",
        isOnline()
          ? t("online")
          : isMatch()
            ? t("ai") + " · " + t(match.human === 1 ? "first" : "second")
            : t("board"),
      );
      board.toggleAttribute("data-replying", !!preview || thinking);
      const displayed = preview ?? state.board;
      const previousBoard = renderedBoard;
      const blocked =
        (isOnline() && !canPlayOnline()) ||
        (isMatch() && (state.path.length % 2) + 1 !== match.human);
      cells.forEach((cell, p) => {
        cell.dataset.stone = displayed[p];
        delete cell.dataset.forbidden;
        cell.removeAttribute("aria-description");
        if (previousBoard && previousBoard[p] === 0 && displayed[p] !== 0) {
          const stone = cell.querySelector(".gomoku-stone");
          if (typeof stone?.animate === "function")
            stone.animate(
              [
                { transform: "scale(.86)" },
                { transform: "scale(1.04)", offset: 0.72 },
                { transform: "scale(1)" },
              ],
              { duration: 140, easing: "cubic-bezier(.2,.75,.25,1)" },
            );
        }
        cell.tabIndex = focus === p ? 0 : -1;
        cell.classList.toggle(
          "is-last",
          (preview ? state.path.at(-2) : state.path.at(-1)) === p,
        );
        cell.classList.toggle("is-winning", !preview && state.line.includes(p));
        cell.setAttribute(
          "aria-disabled",
          String(
            !!displayed[p] ||
              !!preview ||
              thinking ||
              blocked ||
              state.status !== "playing",
          ),
        );
        cell.setAttribute(
          "aria-label",
          t("square", {
            row: Math.floor(p / 15) + 1,
            column: (p % 15) + 1,
            piece: t(
              displayed[p] === 1
                ? "black"
                : displayed[p] === 2
                  ? "white"
                  : "empty",
            ),
          }),
        );
      });
      for (const p of new Set([focus, hoveredSquare]))
        if (p !== null) updateBlockedHint(p);
      renderedBoard = displayed.slice();
    }
    board.addEventListener(
      "keydown",
      (event) => {
        if (paused || signal.aborted) return;
        const offset = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[event.key];
        if (!offset) return;
        event.preventDefault();
        const x = Math.max(0, Math.min(14, (focus % 15) + offset[0]));
        const y = Math.max(0, Math.min(14, Math.floor(focus / 15) + offset[1]));
        cells[focus].tabIndex = -1;
        focus = y * 15 + x;
        cells[focus].tabIndex = 0;
        cells[focus].focus();
      },
      { signal },
    );
    document.addEventListener("worktime:languagechange", render, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!online) return;
        if (document.hidden) {
          online.stop();
          clearResult();
        } else if (onlineActive()) {
          onlineSnapshot = onlineSnapshot && {
            ...onlineSnapshot,
            status: "Busy",
          };
          void online.refresh();
        }
        render();
      },
      { signal },
    );
    signal.addEventListener(
      "abort",
      () => {
        closeOnline();
        settle();
      },
      { once: true },
    );
    matchHistory = WorkTimeApp.games.createCompletionHistory({
      root,
      host: catalog.historyHost,
      playbackHost: controls,
      kind: "match",
      signal,
      records: () => save.matchHistory ?? [],
      title: (record, date) =>
        WorkTimeApp.games.matchRecordTitle("game-gomoku", record, date),
      onStart(record) {
        matchReplaySnapshot = {
          state,
          focus,
          level,
          returnLevel,
          group,
          match,
        };
        online?.stop();
        settle();
        if (record.config.mode === "online") {
          onlineReplay = record.config;
          level = { id: "online", group: "online" };
          state = rules.createDuel();
          group = "online";
        } else {
          match = { ...record.config, path: [] };
          level = { id: "ai", group: "ai" };
          group = "ai";
        }
      },
      onFrame(path) {
        state = onlineReplay
          ? rules.restoreDuel(path, onlineReplay.forbidden, onlineReplay.human)
          : rules.restoreMatch({ ...match, path });
        render();
      },
      onExit() {
        ({ state, focus, level, returnLevel, group, match } =
          matchReplaySnapshot);
        matchReplaySnapshot = null;
        onlineReplay = null;
        renderedBoard = state?.board.slice() ?? null;
        render();
        void online?.refresh();
        if (level) scheduleAI();
      },
    });
    history = WorkTimeApp.games.createCompletionHistory({
      root,
      host: controls,
      before: actions,
      signal,
      records: () =>
        !level || isMatch() || isOnline()
          ? null
          : (save.completionHistory?.[level.id] ?? []),
      steps: (path) => Math.ceil(path.length / 2),
      onStart() {
        replaySnapshot = { state, focus };
        settle();
      },
      onFrame(path) {
        state = rules.create(level);
        path.forEach((p, index) => {
          state = rules.placeStone(state, p, (index % 2) + 1);
        });
        render();
      },
      onExit() {
        ({ state, focus } = replaySnapshot);
        replaySnapshot = null;
        render();
        if (
          !paused &&
          !document.hidden &&
          state.status === "playing" &&
          state.path.length % 2
        )
          searchPuzzleReply();
      },
    });
    render();
    return {
      pause() {
        history.pause();
        matchHistory.pause();
        paused = true;
        online?.stop();
        if (isMatch()) settle();
        else {
          thought?.pause();
          clearResult();
        }
        render();
      },
      resume() {
        paused = false;
        thought?.resume();
        if (online) {
          onlineSnapshot = onlineSnapshot && {
            ...onlineSnapshot,
            status: "Busy",
          };
          render();
          void online.refresh();
        }
        scheduleAI();
      },
      dispose() {
        closeOnline();
        catalog.dispose();
        history.dispose();
        matchHistory.dispose();
        settle();
        root.remove();
      },
    };
  },
});
