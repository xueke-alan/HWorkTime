"use strict";

WorkTimeApp.games.register({
  id: "game-xiangqi",
  create({ container, signal }) {
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const key = archive.keys["game-xiangqi"];
    const rules = WorkTimeApp.games.xiangqiRules;
    const levels = WorkTimeApp.data.xiangqi;
    const compat = WorkTimeApp.ui.animationCompat;
    const t = (name, params) =>
      WorkTimeApp.i18n.t("games.xiangqi." + name, params);
    const groupFor = ({ goal }) =>
      goal <= 3 ? goal : goal <= 5 ? 4 : goal <= 8 ? 5 : 6;
    const groupLabel = (group) =>
      t(group <= 3 ? "goal" + group : "classics" + group);
    const glyphs = {
      K: "帥",
      A: "仕",
      E: "相",
      H: "馬",
      R: "車",
      C: "炮",
      P: "兵",
      k: "將",
      a: "士",
      e: "象",
      h: "馬",
      r: "車",
      c: "砲",
      p: "卒",
    };
    let save = { version: 1, current: null, drafts: {}, completed: {} };
    let saveFailed = false;
    let history = null,
      replaySnapshot = null;
    let matchHistory = null,
      matchReplaySnapshot = null;
    const replaying = () => history?.active || matchHistory?.active;
    try {
      const raw = storage.getItem(key);
      if (raw !== null)
        save = archive.normalize("game-xiangqi", JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let level = levels.find(({ id }) => id === save.current);
    let returnLevel = level;
    let selectedGroup = level ? groupFor(level) : 1;
    let path = save.drafts[save.current]?.path ?? [];
    let position = level ? rules.restore(level, path) : null;
    let selected = null;
    let focus = position?.board.search(/[AEHRCPK]/) ?? 0;
    let message = null;
    let paused = false;
    let presentation = null;
    let resultEffect = null;
    const initialPosition = rules.initialPosition;
    const versusLevel = { id: "versus", position: initialPosition };
    let versus = false;
    let difficulty = "normal";
    let humanRed = true;
    const handicaps = new Set();
    const undoLimit = 4;
    let undosRemaining = 0;
    let versusInitialBoard = rules.parse(initialPosition);
    if (!level && save.match) {
      versus = true;
      level = versusLevel;
      difficulty = save.match.difficulty;
      humanRed = save.match.humanRed;
      save.match.handicaps.forEach((piece) => handicaps.add(piece));
      undosRemaining = save.match.undosRemaining;
      versusInitialBoard = save.match.initialBoard;
      path = [...save.match.path];
      position = rules.restoreMatch(save.match);
      focus = path.length ? rules.decode(path.at(-1))[1] : humanRed ? 76 : 13;
    }
    const humanTurn = () => (path.length % 2 === 0) === humanRed;
    save.matchSession ||= archive.newMatchSession();
    if (save.match && rules.restoreMatch(save.match).status !== "playing")
      save.matchSession.recorded = true;
    const puzzleReplyPending = () =>
      !versus &&
      !!level &&
      position?.status === "playing" &&
      path.length % 2 === 1;
    const flipped = () => versus && !humanRed;
    let engine = null;
    let thinking = false;
    let renderedPathLength = 0;
    let engineError = false;
    let engineReady = false;
    let searchGeneration = 0;
    let thought = null;

    function node(parent, tag, className) {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      parent.append(element);
      return element;
    }
    function listen(target, type, callback) {
      target.addEventListener(type, callback, { signal });
    }
    function button(parent, action, callback) {
      const element = node(parent, "button", "game-button");
      element.type = "button";
      element.dataset.xiangqiAction = action;
      listen(element, "click", (event) => {
        if (!paused && !signal.aborted) callback(event.detail === 0);
      });
      return element;
    }
    const root = node(container, "section", "game-xiangqi game-session");
    function onCategoryChange(id) {
      if (paused || signal.aborted) return;
      if (id === "ai") switchMode(true);
      else {
        versus = false;
        selectedGroup = id;
        render();
      }
    }
    const catalog = WorkTimeApp.games.createLevelPicker({
      container: root,
      id: "xiangqi-level-page",
      signal,
      onCategoryChange,
      onSelectLevel(id) {
        if (!paused && !signal.aborted)
          start(
            levels.findIndex((entry) => entry.id === id),
            true,
          );
      },
    });
    const play = node(root, "div", "xiangqi-play");
    const stage = node(play, "div", "xiangqi-stage");
    const captures = node(stage, "div", "xiangqi-captures");
    const captureTop = node(captures, "div", "xiangqi-capture-top");
    const captureBottom = node(captures, "div", "xiangqi-capture-bottom");
    let captureHistory = [];
    let captureSource = null;
    const captureAnimations = new Map();
    const pendingCaptures = new Map();
    WorkTimeApp.ui.native.setGroup(captureTop);
    WorkTimeApp.ui.native.setGroup(captureBottom);
    const board = node(stage, "div", "xiangqi-board");
    WorkTimeApp.ui.native.setGroup(board);
    const art = node(board, "div", "xiangqi-art");
    art.setAttribute("aria-hidden", "true");
    art.innerHTML = `<svg viewBox="0 0 9 10" focusable="false">
      <path d="M.5 .5H8.5V9.5H.5Z M.5 1.5h8m-8 1h8m-8 1h8m-8 1h8
        m-8 1h8m-8 1h8m-8 1h8m-8 1h8
        M1.5 .5v4m1-4v4m1-4v4m1-4v4m1-4v4m1-4v4m1-4v4
        M1.5 5.5v4m1-4v4m1-4v4m1-4v4m1-4v4m1-4v4m1-4v4
        M3.5 .5l2 2m0-2-2 2m0 5 2 2m0-2-2 2"/>
      <text x="2.5" y="5.02">楚河</text><text x="6.5" y="5.02">漢界</text>
    </svg>`;
    const cells = Array.from(
      { length: rules.rows * rules.columns },
      (_, square) => {
        const cell = node(board, "button", "xiangqi-cell");
        cell.type = "button";
        cell.dataset.square = square;
        const piece = node(cell, "span", "xiangqi-piece");
        piece.setAttribute("aria-hidden", "true");
        listen(cell, "click", () => {
          if (paused || signal.aborted || presentation) return;
          setFocus(square);
          activate(square);
        });
        return { cell, piece };
      },
    );
    const resultLayer = node(board, "div", "xiangqi-result");
    resultLayer.hidden = true;
    resultLayer.setAttribute("aria-hidden", "true");
    const brush = WorkTimeApp.ui.mountBrushResult(
      resultLayer,
      "xiangqi",
      signal,
    );
    const {
      image: resultArt,
      wash: resultWash,
      splash: resultSplash,
      frame: resultFrame,
    } = brush;
    for (const name of ["win", "loss", "stalemate"]) {
      const preload = new Image();
      preload.src = "assets/images/xiangqi/" + name + "-brush.png";
    }
    const controls = node(play, "div", "xiangqi-controls");
    const objective = node(controls, "div", "xiangqi-objective");
    const levelTitle = node(objective, "h3", "xiangqi-level-title");
    const fastest = node(objective, "p", "xiangqi-detail");
    const played = node(objective, "p", "xiangqi-detail");
    const status = node(controls, "p", "xiangqi-status");
    status.setAttribute("role", "status");
    const thinkingIndicator = WorkTimeApp.games.createThinkingIndicator(
      controls,
      "xiangqi-thinking",
    );
    const actions = node(controls, "div", "xiangqi-actions");
    const undo = button(actions, "undo", undoRound);
    const restart = button(actions, "restart", (keyboard) => {
      if (online.playing) return;
      if (versus) {
        restartPrompt.open(restart);
        return;
      }
      cancelSearch();
      stopPresentation();
      path = [];
      updatePosition();
      render();
      if (keyboard) focusBoard();
    });
    const restartPrompt = WorkTimeApp.games.createRestartPrompt({
      host: stage,
      signal,
      onOpen() {
        paused = true;
        cancelSearch();
        settle();
      },
      onCancel() {
        paused = false;
        render();
        replyVersus();
      },
      onConfirm() {
        paused = false;
        startVersus(true);
      },
    });
    const next = button(actions, "next", (keyboard) =>
      start(levels.indexOf(level) + 1, keyboard),
    );
    actions.prepend(next);
    const choose = button(actions, "choose", () => {
      if (online.playing) return online.back();
      if (versus) {
        cancelSearch();
        level = null;
        render();
        catalog.focusCategory("ai");
        return;
      }
      cancelSearch();
      stopPresentation();
      const index = levels.indexOf(level);
      level = null;
      save.current = null;
      persist();
      render();
      catalog.focus(levels[index].id);
    });
    const warning = node(root, "p", "xiangqi-warning");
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

    function cancelSearch(release = false) {
      const searching = thinking;
      searchGeneration++;
      thought?.cancel();
      thought = null;
      thinking = false;
      board.removeAttribute("data-replying");
      if (release || searching || engine?.busy) {
        engine?.dispose();
        engine = null;
        engineReady = false;
      }
    }

    const startingBoard = rules.parse(initialPosition);
    const sideName = (side) =>
      WorkTimeApp.i18n.t(
        side === 1 ? "games.jungle.red" : "games.reversi.black",
      );
    function displayOnline(next) {
      path = next.path;
      position = {
        ...next,
        status:
          next.winner && (next.winner === 1) !== humanRed
            ? "lost"
            : next.status,
      };
      selected = message = null;
      render();
    }
    const online = WorkTimeApp.games.createBoardOnline({
      game: WorkTimeApp.games.createBoardProtocol({
        id: "xiangqi",
        create: () => ({
          board: startingBoard,
          boards: [startingBoard],
          path: [],
          turn: 1,
          status: "playing",
        }),
        play(state, move) {
          if (!rules.legal(state.board, state.turn === 1, move)) return null;
          const board = rules.apply(state.board, move),
            path = [...state.path, move],
            turn = 3 - state.turn;
          const outcome = rules.result(board, turn === 1);
          const repeat =
            outcome === "playing" &&
            state.boards.includes(board) &&
            rules.repetition(startingBoard, path);
          const winner =
            outcome !== "playing"
              ? state.turn
              : repeat && repeat.loser !== null
                ? repeat.loser
                  ? 2
                  : 1
                : 0;
          return {
            board,
            boards: [...state.boards, board],
            path,
            turn,
            outcome: repeat?.outcome ?? outcome,
            winner,
            status: winner ? "won" : repeat ? "draw" : "playing",
          };
        },
      }),
      signal,
      catalog,
      render,
      active: () => !paused && !replaying(),
      sideName,
      onOpen: () => cancelSearch(true),
      onCategoryChange,
      mount({ position: next }, config) {
        const previous = {
          versus,
          humanRed,
          versusInitialBoard,
          level,
          path,
          position,
          focus,
          engineError,
          renderedPathLength,
        };
        cancelSearch(true);
        stopPresentation();
        level = versusLevel;
        versus = true;
        humanRed = config.human === 1;
        versusInitialBoard = startingBoard;
        engineError = false;
        focus = humanRed ? 76 : 13;
        renderedPathLength = next.path.length;
        displayOnline(next);
        focusBoard();
        return () => {
          stopPresentation();
          clearResult();
          selected = message = null;
          ({
            versus,
            humanRed,
            versusInitialBoard,
            level,
            path,
            position,
            focus,
            engineError,
            renderedPathLength,
          } = previous);
        };
      },
      onMove(move, next) {
        displayOnline(next);
        if (position.status !== "playing") showResult();
      },
    });
    function switchMode(value) {
      cancelSearch(!value);
      stopPresentation();
      versus = value;
      engineError = false;
      level = null;
      position = null;
      path = [];
      selected = message = null;
      render();
      if (value) prepareEngine();
    }

    function startVersus(keyboard = false) {
      save.matchSession = archive.newMatchSession();
      cancelSearch();
      stopPresentation();
      level = versusLevel;
      path = [];
      undosRemaining = undoLimit - handicaps.size;
      const initialBoard = rules.parse(initialPosition).split("");
      const pairs = humanRed
        ? [
            [0, 8],
            [1, 7],
            [19, 25],
          ]
        : [
            [81, 89],
            [82, 88],
            [64, 70],
          ];
      ["R", "H", "C"].forEach((piece, index) => {
        if (handicaps.has(piece)) {
          const square = pairs[index][Math.random() < 0.5 ? 0 : 1];
          initialBoard[square] = ".";
        }
      });
      versusInitialBoard = initialBoard.join("");
      position = { board: versusInitialBoard, status: "playing" };
      saveMatch();
      selected = message = null;
      engineError = false;
      focus = 76;
      if (!humanRed) focus = 13;
      render();
      if (keyboard) focusBoard();
      prepareEngine();
      if (!humanRed) replyVersus();
    }

    async function prepareEngine() {
      if (online.selected) return;
      const generation = searchGeneration;
      try {
        engine ??= WorkTimeApp.games.createXiangqiEngine();
        await engine.load();
        if (generation !== searchGeneration || signal.aborted) return;
        engineError = false;
        engineReady = true;
        render();
      } catch {
        if (generation !== searchGeneration || signal.aborted) return;
        engineError = true;
        render();
      }
    }

    function saveMatch() {
      if (replaying()) return;
      save.match = {
        difficulty,
        humanRed,
        handicaps: [...handicaps],
        undosRemaining,
        initialBoard: versusInitialBoard,
        path: [...path],
      };
      if (["won", "lost"].includes(position.status))
        archive.recordMatch(save, "game-xiangqi", save.match, path);
      save.current = null;
      persist();
    }

    function versusPosition() {
      position = rules.matchPosition(versusInitialBoard, path, humanRed);
      selected = message = null;
      saveMatch();
    }

    function fen(value) {
      value = value.replace(
        /[heHE]/g,
        (piece) => ({ h: "n", H: "N", e: "b", E: "B" })[piece],
      );
      return (
        Array.from({ length: 10 }, (_, row) =>
          value
            .slice(row * 9, row * 9 + 9)
            .replace(/\.+/g, (empty) => String(empty.length)),
        ).join("/") +
        (path.length % 2 === 0 ? " w" : " b") +
        " - - 0 1"
      );
    }

    async function searchMove(board, red, difficulty, timeout = 0) {
      engine ??= WorkTimeApp.games.createXiangqiEngine();
      const moveText = await engine.search(fen(board), difficulty, timeout);
      if (!/^[a-i][0-9][a-i][0-9]$/.test(moveText))
        throw Error("Invalid engine move");
      const square = (file, rank) =>
        (9 - Number(rank)) * 9 + file.charCodeAt(0) - 97;
      const move = rules.encode(
        square(moveText[0], moveText[1]),
        square(moveText[2], moveText[3]),
      );
      if (!rules.legalMoves(board, red).includes(move))
        throw Error("Illegal engine move");
      return move;
    }

    function puzzleThinkTurn(value) {
      return WorkTimeApp.games.createThinkTurn({
        simple: rules.legalMoves(value, false).length === 1,
        advanced: groupFor(level) === 6,
      });
    }

    async function replyPuzzle() {
      if (
        replaying() ||
        !puzzleReplyPending() ||
        presentation ||
        thinking ||
        paused ||
        document.hidden ||
        signal.aborted
      )
        return;
      const generation = searchGeneration;
      const redBoard = position.board;
      const turn = puzzleThinkTurn(redBoard);
      thought = turn;
      thinking = true;
      render();
      let defense;
      try {
        defense = await searchMove(redBoard, false, "hard", 10000);
      } catch {
        if (generation !== searchGeneration || signal.aborted) return;
        defense = rules.suggest(redBoard, false);
      }
      if (generation !== searchGeneration || signal.aborted) return;
      turn.wait(() => {
        if (
          generation !== searchGeneration ||
          paused ||
          document.hidden ||
          signal.aborted
        )
          return;
        thought = null;
        thinking = false;
        const redMove = path.at(-1);
        path = [...path, defense];
        updatePosition();
        showRound(redBoard, redMove, defense, true);
      });
    }

    async function replyVersus() {
      if (online.selected) return;
      if (replaying()) return;
      if (restartPrompt.isOpen()) return;
      if (
        thinking ||
        paused ||
        document.hidden ||
        signal.aborted ||
        !level ||
        !versus ||
        humanTurn() ||
        position.status !== "playing"
      )
        return;
      const generation = searchGeneration;
      thinking = true;
      engineError = false;
      const turn = WorkTimeApp.games.createThinkTurn({
        simple:
          path.length < 4 ||
          rules.legalMoves(position.board, !humanRed).length === 1,
        advanced: difficulty !== "normal",
      });
      thought = turn;
      render();
      try {
        let move = await searchMove(position.board, !humanRed, difficulty);
        if (generation !== searchGeneration || signal.aborted) return;
        engineReady = true;
        move = rules.avoidPerpetualCheck(versusInitialBoard, path, move);
        turn.wait(() => {
          if (
            generation !== searchGeneration ||
            signal.aborted ||
            paused ||
            document.hidden
          )
            return;
          thought = null;
          path.push(move);
          versusPosition();
          thinking = false;
          render();
          if (position.status !== "playing") showResult();
        });
        return;
      } catch {
        if (generation !== searchGeneration || signal.aborted) return;
        turn.cancel();
        thought = null;
        engineError = true;
      }
      if (generation !== searchGeneration || signal.aborted) return;
      thinking = false;
      render();
      if (position.status !== "playing") showResult();
    }

    function updatePosition(
      nextPosition = rules.restore(level, path),
      record = false,
    ) {
      position = nextPosition;
      if (position.status !== "won") {
        save.drafts[level.id] = { path };
        save.current = level.id;
      } else {
        if (record) archive.addCompletion(save, level.id, path);
        save.completed[level.id] ??= { path };
        delete save.drafts[level.id];
        save.current = null;
      }
      selected = message = null;
      persist();
    }

    function stopPresentation(cancelCaptures = true) {
      if (cancelCaptures) cancelCaptureAnimations();
      clearResult();
      const current = presentation;
      if (!current) return;
      presentation = null;
      current.thought?.cancel();
      board.removeAttribute("data-replying");
      current.animation?.cancel();
    }

    function clearResult() {
      const effect = resultEffect;
      resultEffect = null;
      clearTimeout(effect?.timer);
      effect?.animations.forEach((animation) => animation.cancel());
      resultLayer.hidden = true;
      delete resultLayer.dataset.result;
    }

    function showResult() {
      if (replaying()) return;
      clearResult();
      if (
        paused ||
        signal.aborted ||
        document.hidden ||
        position.status === "draw" ||
        position.status === "playing"
      )
        return;
      const outcome =
        position.status === "won"
          ? position.outcome === "stalemate"
            ? "stalemate"
            : "win"
          : "loss";
      const effect = { animations: [] };
      resultEffect = effect;
      resultLayer.dataset.result = outcome;
      resultLayer.hidden = false;
      const animated = typeof resultArt.animate === "function";
      brush.paint("assets/images/xiangqi/" + outcome + "-brush.png", animated);
      if (animated) {
        const track = (element, frames, options) => {
          effect.animations.push(
            compat.animate(element, frames, { fill: "both", ...options }),
          );
        };
        track(
          resultArt,
          [
            { opacity: 0, transform: "scale(1.55) rotate(-8deg)", offset: 0 },
            {
              opacity: 1,
              transform: "scale(0.97) rotate(-4deg)",
              offset: 0.122,
            },
            { opacity: 1, transform: "scale(1) rotate(-4deg)", offset: 0.19 },
            { opacity: 1, transform: "scale(1) rotate(-4deg)", offset: 0.75 },
            { opacity: 0, transform: "scale(1.04) rotate(-4deg)", offset: 1 },
          ],
          { duration: 1800, easing: "ease-out" },
        );
        track(
          resultFrame,
          [
            { transform: "translate(0, 0)" },
            { transform: "translate(-2px, 1px)" },
            { transform: "translate(2px, -1px)" },
            { transform: "translate(-1px, 0)" },
            { transform: "translate(0, 0)" },
          ],
          { duration: 100, delay: 170 },
        );
        track(
          resultWash,
          [
            { opacity: 0, transform: "scale(.45)", offset: 0 },
            { opacity: 0.8, transform: "scale(.85)", offset: 0.32 },
            { opacity: 0.5, transform: "scale(1)", offset: 0.6 },
            { opacity: 0, transform: "scale(1.1)", offset: 1 },
          ],
          { duration: 1550, delay: 100, easing: "ease-out" },
        );
        track(
          resultSplash,
          [
            { opacity: 0, transform: "scale(.4)", offset: 0 },
            { opacity: 0.75, transform: "scale(.85)", offset: 0.13 },
            { opacity: 0.45, transform: "scale(1)", offset: 0.4 },
            { opacity: 0, transform: "scale(1.07)", offset: 1 },
          ],
          { duration: 1250, delay: 150, easing: "ease-out" },
        );
      }
      effect.timer = setTimeout(() => {
        if (resultEffect === effect) clearResult();
      }, 1800);
    }

    function showRound(before, move, reply, redAlreadyShown = false) {
      const redBoard = redAlreadyShown ? before : rules.apply(before, move);
      const round = {
        board: redAlreadyShown ? position.board : redBoard,
        red: rules.decode(move),
        black: redAlreadyShown ? rules.decode(reply) : [],
        waiting: !redAlreadyShown && reply !== null,
        thought: null,
      };
      presentation = round;
      render();

      function slide([from, to], duration, done) {
        if (typeof cells[to].piece.animate !== "function") {
          releaseCapture(to);
          done();
          return;
        }
        const source = cells[from].cell.getBoundingClientRect();
        const target = cells[to].cell.getBoundingClientRect();
        round.animation = compat.animate(
          cells[to].piece,
          [
            {
              transform: `translate(${source.x - target.x}px, ${source.y - target.y}px)`,
            },
            { transform: "none" },
          ],
          { duration, easing: "ease-out" },
        );
        round.animation.finished.then(() => {
          if (presentation === round) done();
        });
        releaseCapture(to, round.animation);
      }

      function finish() {
        stopPresentation(false);
        render();
        showResult();
      }

      function afterRed() {
        if (reply === undefined) {
          stopPresentation(false);
          replyPuzzle();
          return;
        }
        if (reply === null) {
          finish();
          return;
        }
        round.thought = puzzleThinkTurn(redBoard);
        if (paused || document.hidden) round.thought.pause();
        round.thought.wait(() => {
          if (
            presentation !== round ||
            paused ||
            document.hidden ||
            signal.aborted
          )
            return;
          round.board = position.board;
          round.black = rules.decode(reply);
          round.waiting = false;
          render();
          slide(round.black, 150, finish);
        });
      }

      if (redAlreadyShown) slide(round.black, 150, finish);
      else slide(round.red, 110, afterRed);
    }

    function start(index, keyboard) {
      cancelSearch();
      stopPresentation();
      level = levels[index];
      returnLevel = level;
      selectedGroup = groupFor(level);
      path = save.drafts[level.id]?.path ?? [];
      updatePosition();
      focus = position.board.search(/[AEHRCPK]/);
      render();
      board.toggleAttribute("data-pointer-entry", !keyboard);
      focusBoard();
      replyPuzzle();
    }

    function canUndo() {
      if (online.playing) return false;
      return (
        path.length > (versus && !humanRed ? 1 : 0) &&
        (!versus || undosRemaining > 0)
      );
    }

    function undoRound(keyboard) {
      if (!canUndo()) return;
      stopPresentation();
      cancelSearch();
      path = path.slice(
        0,
        versus ? (humanTurn() ? -2 : -1) : path.length % 2 ? -1 : -2,
      );
      if (versus) {
        undosRemaining--;
        versusPosition();
      } else updatePosition();
      render();
      if (versus) prepareEngine();
      if (keyboard || undo.disabled) focusBoard();
    }

    function activate(square) {
      if (online.playing && !online.canPlay()) return;
      if (versus && (thinking || !humanTurn())) return;
      if (puzzleReplyPending()) return;
      if (position.status !== "playing") return;
      message = null;
      if (
        position.board[square] !== "." &&
        rules.side(position.board[square]) === (!versus || humanRed)
      ) {
        selected = selected === square ? null : square;
        render();
      } else if (selected !== null) attempt(square);
      else render();
    }

    function attempt(square) {
      const before = position.board;
      const move = rules.encode(selected, square);
      if (versus) {
        if (
          thinking ||
          !humanTurn() ||
          !rules.destinations(before, humanRed, selected).includes(move)
        ) {
          message = "illegal";
          render();
          return;
        }
        if (online.playing) return void online.submit(move);
        path.push(move);
        versusPosition();
        render();
        if (position.status !== "playing") showResult();
        else replyVersus();
        return;
      }
      const scripted = position.node?.[1][move] !== undefined;
      const nextPosition = rules.playRound(
        position,
        move,
        scripted ? undefined : null,
      );
      if (!nextPosition) {
        message = "illegal";
        render();
      } else {
        const { defense } = nextPosition;
        path = defense === null ? [...path, move] : [...path, move, defense];
        updatePosition(scripted ? nextPosition : undefined, true);
        showRound(before, move, puzzleReplyPending() ? undefined : defense);
      }
    }

    function setFocus(square) {
      cells[focus].cell.tabIndex = -1;
      focus = square;
      cells[focus].cell.tabIndex = 0;
    }
    function focusBoard() {
      cells[focus].cell.focus({ preventScroll: true });
    }
    listen(board, "focusin", (event) => {
      if (event.target.matches(".xiangqi-cell"))
        setFocus(Number(event.target.dataset.square));
    });
    listen(board, "focusout", () => {
      board.removeAttribute("data-pointer-entry");
    });

    listen(root, "keydown", (event) => {
      if (paused || signal.aborted) return;
      board.removeAttribute("data-pointer-entry");
      if (event.key === "Escape" && presentation) {
        event.preventDefault();
        event.stopPropagation();
        settle();
        return;
      }
      if (event.key === "Escape" && selected !== null) {
        event.preventDefault();
        event.stopPropagation();
        selected = message = null;
        render();
        return;
      }
      if (!board.contains(event.target)) return;
      const offset = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[event.key];
      if (!Array.isArray(offset)) return;
      event.preventDefault();
      if (presentation) return;
      const direction = flipped() ? -1 : 1;
      const x = (focus % rules.columns) + offset[0] * direction;
      const y = Math.floor(focus / rules.columns) + offset[1] * direction;
      if (x >= 0 && x < rules.columns && y >= 0 && y < rules.rows) {
        setFocus(y * rules.columns + x);
        focusBoard();
      }
    });

    function settle() {
      if (presentation?.waiting) {
        if (paused || document.hidden) presentation.thought?.pause();
      } else stopPresentation();
      render();
    }

    function levelLabel(entry, index) {
      return entry.title ?? t("level", { number: index + 1 });
    }

    function render() {
      history?.render();
      matchHistory?.render();
      const reverse = flipped();
      art.querySelectorAll("text").forEach((text, index) => {
        text.setAttribute("x", String((index === 0) !== reverse ? 2.5 : 6.5));
      });
      root.dataset.mode = versus ? "versus" : "puzzles";
      root.dataset.thinking = String(thinking || !!presentation?.waiting);
      root.dataset.plies = String(versus ? path.length : 0);
      root.dataset.category = versus ? "ai" : String(selectedGroup);
      catalog.setVisible(!level);
      root.dataset.playing = String(!!level);
      play.hidden = !level;
      warning.hidden = !saveFailed;
      warning.textContent = t("saveFailed");
      const warningParent = level ? controls : root;
      if (warning.parentElement !== warningParent)
        warningParent.append(warning);
      if (!level) {
        cancelCaptureAnimations();
        captureSource = null;
        captureHistory = [];
        online.setup({
          selectedCategoryId: versus ? "ai" : selectedGroup,
          currentLevelId: returnLevel?.id,
          onReturn:
            !versus && returnLevel
              ? () => start(levels.indexOf(returnLevel), true)
              : null,
          categories: [
            ...[1, 2, 3, 4, 5, 6].map((group) => ({
              id: group,
              order: group,
              label: groupLabel(group),
            })),
            { id: "ai", label: t("aiVersus") },
          ],
          levels: levels.map((entry, index) => ({
            id: entry.id,
            categoryId: groupFor(entry),
            number: index + 1,
            title: entry.title,
            label: levelLabel(entry, index),
            completed: Object.hasOwn(save.completed, entry.id),
            hasDraft: !!save.drafts[entry.id]?.path.length,
          })),
          sections: versus
            ? [
                {
                  id: "ai",
                  kind: "settings",
                  title: t("aiVersus"),
                  description: t("engineName"),
                  fields: [
                    {
                      id: "difficulty",
                      label: t("aiDifficulty"),
                      value: difficulty,
                      options: ["normal", "hard", "master"].map((value) => ({
                        value,
                        label: t("ai" + value),
                      })),
                      onChange(value) {
                        difficulty = value;
                        render();
                      },
                    },
                  ],
                  actions: [
                    ...["R", "H", "C"].map((value) => ({
                      id: "handicap-" + value,
                      label: t("aiHandicap" + value),
                      pressed: handicaps.has(value),
                      run() {
                        if (handicaps.has(value)) handicaps.delete(value);
                        else handicaps.add(value);
                        render();
                      },
                    })),
                  ],
                },
                {
                  id: "start",
                  kind: "settings",
                  title: t("aiStartMatch"),
                  description: t("aiHandicapHint", { limit: undoLimit }),
                  actions: [true, false].map((red) => ({
                    id: red ? "start-red" : "start-black",
                    label:
                      t("aiStartButton") + " · " + t(red ? "aiRed" : "aiBlack"),
                    run() {
                      humanRed = red;
                      startVersus(true);
                    },
                  })),
                },
              ]
            : undefined,
          notice: saveFailed ? t("saveFailed") : "",
        });
        return;
      }
      const index = levels.indexOf(level);
      const won = position.status === "won";
      const ended = position.status !== "playing";
      const displayed = presentation?.board ?? position.board;
      renderCaptures();
      const blackTurn =
        !!presentation?.waiting ||
        puzzleReplyPending() ||
        (versus && !humanTurn() && !ended);
      const active = selected;
      const redTurn = presentation
        ? presentation.black.length > 0
        : path.length % 2 === 0;
      const checkedSquare = rules.checked(displayed, redTurn)
        ? displayed.indexOf(redTurn ? "K" : "k")
        : -1;
      levelTitle.textContent = online.playing
        ? online.title
        : versus
          ? t("aiVersus") + " · " + t("ai" + difficulty)
          : levelLabel(level, index);
      fastest.hidden = false;
      WorkTimeApp.games.paintDetailNumbers(
        fastest,
        online.playing
          ? online.side
          : versus
            ? [
                t(humanRed ? "aiRed" : "aiBlack"),
                ...["R", "H", "C"]
                  .filter((piece) => handicaps.has(piece))
                  .map((piece) => t("aiHandicap" + piece)),
              ].join(" · ")
            : t("fastest", {
                goal: t("longGoal", { number: level.goal }),
              }),
      );
      WorkTimeApp.games.paintDetailNumbers(
        played,
        t(versus ? "aiPlayed" : "played", {
          played: versus ? path.length : Math.ceil(path.length / 2),
        }),
      );
      const loading =
        !online.playing && versus && !engineReady && !engineError && !ended;
      status.textContent =
        versus && engineError
          ? t("aiError")
          : loading
            ? t("aiLoading")
            : versus
              ? t(
                  message ??
                    (ended
                      ? position.outcome === "repetition"
                        ? "aiDrawRepetition"
                        : position.outcome === "perpetualCheck"
                          ? won
                            ? "aiWonPerpetualCheck"
                            : "aiLostPerpetualCheck"
                          : won
                            ? "aiWon"
                            : "aiLost"
                      : blackTurn
                        ? humanRed
                          ? "replying"
                          : "redThinking"
                        : checkedSquare !== -1
                          ? "inCheck"
                          : "aiTurn"),
                )
              : t(
                  message ??
                    (blackTurn
                      ? "replying"
                      : ended && !presentation
                        ? position.outcome === "repetition"
                          ? "aiDrawRepetition"
                          : won && position.outcome === "stalemate"
                            ? "blackStalemate"
                            : position.status
                        : redTurn && checkedSquare !== -1
                          ? "inCheck"
                          : "turn"),
                );
      if (online.playing)
        status.textContent = ended
          ? position.status === "draw"
            ? t("aiDrawRepetition")
            : WorkTimeApp.i18n.t("games.reversi.victory", {
                side: sideName(position.winner),
              })
          : message
            ? t(message)
            : online.status;
      undo.hidden = restart.hidden = online.playing;
      thinkingIndicator.toggleAttribute(
        "data-active",
        versus ? !ended && !engineError && (loading || thinking) : blackTurn,
      );
      if (versus)
        thinkingIndicator.dataset.side = loading
          ? path.length % 2 === 0
            ? "red"
            : "black"
          : humanRed
            ? "black"
            : "red";
      else if (blackTurn) thinkingIndicator.dataset.side = "black";
      else delete thinkingIndicator.dataset.side;
      board.setAttribute("aria-label", t("board"));
      board.toggleAttribute("data-replying", blackTurn);
      for (const [control, name, icon] of [
        [undo, "undo", "undo"],
        [restart, "restart", "restart-alt"],
        [next, "next", "play-arrow"],
        [choose, "choose", "grid-4x4"],
      ]) {
        const symbol = WorkTimeApp.games.createIcon(icon);
        const caption = t(name);
        control.replaceChildren();
        if (control === undo && versus) {
          const icons = node(control, "span", "xiangqi-undo-icons");
          icons.setAttribute("aria-hidden", "true");
          icons.append(symbol);
          node(icons, "span", "xiangqi-undo-dot");
          node(icons, "span", "xiangqi-undo-count").textContent =
            String(undosRemaining);
          control.setAttribute(
            "aria-label",
            t("undoRemaining", { remaining: undosRemaining }),
          );
        } else {
          control.append(symbol);
          control.setAttribute("aria-label", caption);
        }
        node(control, "span", "xiangqi-action-label").textContent = caption;
      }
      undo.disabled = !canUndo();
      next.hidden =
        versus || !won || !!presentation || index === levels.length - 1;
      if (versus) {
        choose.querySelector("span.xiangqi-action-label").textContent =
          online.playing ? online.backLabel : t("aiSettings");
        choose.setAttribute(
          "aria-label",
          online.playing ? online.backLabel : t("aiSettings"),
        );
      }

      const legal = new Set(
        active === null || presentation
          ? []
          : rules
              .destinations(displayed, versus ? humanRed : true, active)
              .map((move) => rules.decode(move)[1]),
      );
      const singleMove = path.length % 2 === 1;
      const red =
        presentation?.red ??
        (path.length ? rules.decode(path.at(singleMove ? -1 : -2)) : []);
      const black =
        presentation?.black ??
        (path.length >= (singleMove ? 3 : 2)
          ? rules.decode(path.at(singleMove ? -2 : -1))
          : []);
      cells.forEach(({ cell, piece }, square) => {
        const displaySquare = reverse ? cells.length - 1 - square : square;
        cell.style.gridRow = String(
          Math.floor(displaySquare / rules.columns) + 1,
        );
        cell.style.gridColumn = String((displaySquare % rules.columns) + 1);
        const occupant = displayed[square];
        const own = rules.side(occupant);
        piece.textContent = glyphs[occupant] ?? "";
        cell.tabIndex = square === focus ? 0 : -1;
        cell.classList.toggle("is-red", own);
        cell.classList.toggle("is-selected", active === square);
        cell.classList.toggle("is-legal", legal.has(square));
        cell.classList.toggle(
          "is-capture",
          legal.has(square) && occupant !== ".",
        );
        cell.classList.toggle(
          "is-last-from",
          red[0] === square || black[0] === square,
        );
        cell.classList.toggle(
          "is-last-to",
          red[1] === square || black[1] === square,
        );
        cell.classList.toggle("is-last-red", red.includes(square));
        cell.classList.toggle("is-check", checkedSquare === square);
        cell.setAttribute("aria-pressed", String(active === square));
        cell.setAttribute(
          "aria-disabled",
          String(
            (online.playing && !online.canPlay()) ||
              ended ||
              !!presentation ||
              thinking ||
              puzzleReplyPending(),
          ),
        );
        cell.setAttribute(
          "aria-label",
          t("square", {
            column: (displaySquare % rules.columns) + 1,
            row: Math.floor(displaySquare / rules.columns) + 1,
            piece:
              occupant === "."
                ? t("empty")
                : t(own ? "red" : "black", {
                    piece: t("piece" + occupant.toLowerCase()),
                  }),
          }),
        );
      });
      if (path.length < renderedPathLength) renderedPathLength = path.length;
      if (versus && path.length > renderedPathLength) {
        const [from, to] = rules.decode(path.at(-1));
        const movingPiece = cells[to].piece;
        const fromRect = cells[from].cell.getBoundingClientRect();
        const toRect = cells[to].cell.getBoundingClientRect();
        renderedPathLength = path.length;
        if (
          typeof movingPiece.animate === "function" &&
          fromRect.width > 0 &&
          toRect.width > 0
        ) {
          const motion = movingPiece.animate(
            [
              {
                transform: `translate(${fromRect.left - toRect.left}px, ${fromRect.top - toRect.top}px)`,
              },
              { transform: "translate(0, 0)" },
            ],
            { duration: 240, easing: "cubic-bezier(.2,.75,.25,1)" },
          );
          releaseCapture(to, motion);
        }
      }
    }
    function renderCaptures() {
      syncCaptureSize();
      const taken = { red: [], black: [] };
      let value = versus ? versusInitialBoard : rules.parse(level.position);
      const source = value;
      if (versus) {
        const fullBoard = rules.parse(initialPosition);
        for (let square = 0; square < fullBoard.length; square++) {
          if (fullBoard[square] !== "." && value[square] === ".")
            taken[humanRed ? "red" : "black"].push({
              piece: fullBoard[square],
              square,
              id: "handicap-" + square,
              ply: -1,
            });
        }
      }
      // A scripted defense is recorded before its animation is shown.
      const hiddenDefense = presentation?.waiting && path.length % 2 === 0;
      const visiblePlies = path.length - Number(hiddenDefense ?? false);
      const visiblePath = path.slice(0, visiblePlies);
      const continuing =
        source === captureSource &&
        captureHistory.every((move, index) => visiblePath[index] === move);
      const flights = [];
      for (const [ply, move] of visiblePath.entries()) {
        const [, to] = rules.decode(move);
        const victim = value[to];
        if (victim !== ".")
          taken[rules.side(victim) ? "black" : "red"].push({
            piece: victim,
            square: to,
            id: "ply-" + ply,
            ply,
          });
        value = rules.apply(value, move);
      }
      for (const [tray, red, bottom] of [
        [captureTop, flipped(), false],
        [captureBottom, !flipped(), true],
      ]) {
        const pieces = taken[red ? "red" : "black"];
        tray.setAttribute(
          "aria-label",
          t(red ? "capturedByRed" : "capturedByBlack"),
        );
        const existing = new Map(
          [...tray.children].map((token) => [token.dataset.captureId, token]),
        );
        pieces.forEach(({ piece, square, id, ply }, index) => {
          const previous = existing.get(id);
          const token =
            previous ??
            node(tray, "span", "xiangqi-piece xiangqi-captured-piece");
          token.dataset.captureId = id;
          existing.delete(id);
          if (
            !previous &&
            continuing &&
            ply >= captureHistory.length &&
            typeof token.animate === "function"
          )
            flights.push({ token, square });
          token.textContent = glyphs[piece];
          token.classList.toggle("is-red", rules.side(piece));
          token.style.gridColumn = String(3 - (index % 3));
          const row = Math.floor(index / 3);
          token.style.gridRow = String(
            bottom ? Math.ceil(pieces.length / 3) - row : row + 1,
          );
          token.setAttribute(
            "aria-label",
            t(rules.side(piece) ? "red" : "black", {
              piece: t("piece" + piece.toLowerCase()),
            }),
          );
        });
        for (const token of existing.values()) {
          captureAnimations.get(token)?.cancel();
          captureAnimations.delete(token);
          token.remove();
        }
      }
      captureSource = source;
      captureHistory = visiblePath;
      for (const { token, square } of flights) {
        const from = cells[square].piece.getBoundingClientRect();
        const to = token.getBoundingClientRect();
        if (!from.width || !to.width) continue;
        const dx = from.left - to.left;
        const dy = from.top - to.top;
        const distance = Math.hypot(dx, dy);
        const bend = Math.min(from.width * 0.65, distance * 0.12);
        const frames = Array.from({ length: 21 }, (_, index) => {
          const t = index / 20;
          return {
            transform: `translate(${dx * (1 - t)}px, ${dy * (1 - t) - 4 * bend * t * (1 - t)}px)`,
            offset: t,
          };
        });
        const animation = token.animate(frames, {
          duration: Math.min(520, Math.max(340, 280 + distance * 0.4)),
          easing: "cubic-bezier(.35,0,.2,1)",
          fill: "both",
        });
        animation.pause();
        animation.currentTime = 0;
        captureAnimations.set(token, animation);
        pendingCaptures.set(square, { token, animation });
        animation.finished.then(
          () => captureAnimations.delete(token),
          () => {},
        );
      }
    }
    function syncCaptureSize() {
      const piece = cells[0].piece;
      const pieceRect = piece.getBoundingClientRect();
      const cellRect = cells[0].cell.getBoundingClientRect();
      stage.style.setProperty(
        "--capture-column-gap",
        Math.max(0, cellRect.width - pieceRect.width) + "px",
      );
      stage.style.setProperty(
        "--capture-row-gap",
        Math.max(0, cellRect.height - pieceRect.height) + "px",
      );
      stage.style.setProperty(
        "--capture-size",
        piece.getBoundingClientRect().width + "px",
      );
      stage.style.setProperty(
        "--capture-font",
        getComputedStyle(piece).fontSize,
      );
      stage.style.setProperty(
        "--capture-inset",
        Math.max(
          0,
          (cells[0].cell.getBoundingClientRect().height -
            piece.getBoundingClientRect().height) /
            2 +
            parseFloat(getComputedStyle(board).borderTopWidth),
        ) + "px",
      );
    }
    function releaseCapture(square, motion = null) {
      const pending = pendingCaptures.get(square);
      if (!pending) return;
      pendingCaptures.delete(square);
      const play = () => {
        if (captureAnimations.get(pending.token) === pending.animation)
          pending.animation.play();
      };
      if (motion)
        motion.finished.then(play, () => {
          pending.animation.cancel();
          captureAnimations.delete(pending.token);
        });
      else play();
    }
    function cancelCaptureAnimations() {
      for (const animation of captureAnimations.values()) animation.cancel();
      captureAnimations.clear();
      pendingCaptures.clear();
    }
    const captureResize = new ResizeObserver(() => {
      cancelCaptureAnimations();
      if (level) syncCaptureSize();
    });
    captureResize.observe(board);
    listen(document, "worktime:languagechange", render);
    listen(window, "blur", settle);
    listen(document, "visibilitychange", () => {
      if (document.hidden) {
        if (versus || puzzleReplyPending()) cancelSearch(true);
        settle();
      } else if (versus) {
        prepareEngine();
        replyVersus();
      } else {
        presentation?.thought?.resume();
        replyPuzzle();
      }
    });
    signal.addEventListener(
      "abort",
      () => {
        captureResize.disconnect();
        stopPresentation();
        cancelSearch(true);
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
        WorkTimeApp.games.matchRecordTitle("game-xiangqi", record, date),
      onStart(record) {
        online.stop();
        matchReplaySnapshot = {
          path,
          position,
          selected,
          focus,
          message,
          level,
          returnLevel,
          versus,
          difficulty,
          humanRed,
          undosRemaining,
          versusInitialBoard,
          handicaps: [...handicaps],
        };
        cancelSearch();
        stopPresentation();
        versus = true;
        level = versusLevel;
        ({ difficulty, humanRed, undosRemaining } = record.config);
        versusInitialBoard = record.config.initialBoard;
        handicaps.clear();
        record.config.handicaps.forEach((piece) => handicaps.add(piece));
        selected = message = null;
      },
      onFrame(prefix) {
        path = prefix;
        position = rules.matchPosition(versusInitialBoard, path, humanRed);
        render();
      },
      onExit() {
        online.refresh();
        ({
          path,
          position,
          selected,
          focus,
          message,
          level,
          returnLevel,
          versus,
          difficulty,
          humanRed,
          undosRemaining,
          versusInitialBoard,
        } = matchReplaySnapshot);
        handicaps.clear();
        matchReplaySnapshot.handicaps.forEach((piece) => handicaps.add(piece));
        matchReplaySnapshot = null;
        render();
        if (level) {
          if (versus) replyVersus();
          else replyPuzzle();
        }
      },
    });
    history = WorkTimeApp.games.createCompletionHistory({
      root,
      host: controls,
      before: actions,
      signal,
      records: () =>
        !level || versus ? null : (save.completionHistory?.[level.id] ?? []),
      steps: (path) => Math.ceil(path.length / 2),
      onStart() {
        replaySnapshot = { path, position, selected, focus, message };
        cancelSearch();
        stopPresentation();
        selected = message = null;
      },
      onFrame(prefix, finished) {
        path = prefix;
        position = finished
          ? rules.restore(level, path)
          : {
              ...rules.restore(level, []),
              board: path.reduce(
                (board, move) => rules.apply(board, move),
                rules.parse(level.position),
              ),
            };
        render();
      },
      onExit() {
        ({ path, position, selected, focus, message } = replaySnapshot);
        replaySnapshot = null;
        render();
        replyPuzzle();
      },
    });
    render();
    replyPuzzle();
    return {
      pause() {
        online.stop();
        history.pause();
        matchHistory.pause();
        paused = true;
        if (versus || puzzleReplyPending()) cancelSearch(true);
        settle();
      },
      resume() {
        paused = false;
        online.refresh();
        presentation?.thought?.resume();
        if (versus) {
          prepareEngine();
          replyVersus();
        } else replyPuzzle();
      },
      resize() {
        if (presentation) settle();
      },
      dispose() {
        online.dispose();
        catalog.dispose();
        history.dispose();
        matchHistory.dispose();
        captureResize.disconnect();
        cancelSearch(true);
        stopPresentation();
        root.remove();
      },
    };
  },
});
