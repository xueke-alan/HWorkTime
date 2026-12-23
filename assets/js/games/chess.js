"use strict";

WorkTimeApp.games.register({
  id: "game-chess",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.chessRules,
      id = "game-chess";
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const tr = (key, args) => WorkTimeApp.i18n.t("games." + key, args);
    const t = (key) => tr("chess." + key);
    const side = (color) =>
      tr("reversi." + (color === "w" ? "white" : "black"));
    let save = {},
      saveFailed = false;
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw !== null) save = archive.normalize(id, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let match = save.state,
      state = match && R.restoreMatch(match);
    let setupOpen = !match,
      difficulty = match?.difficulty ?? "normal",
      human = match?.human ?? 1;
    let selected = null,
      promotion = null,
      focus = 52,
      paused = false,
      disposed = false;
    let engine = null,
      request = null,
      failed = false,
      history,
      snapshot;
    function node(parent, tag, cls = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    function listen(el, event, fn) {
      el.addEventListener(event, fn, { signal });
    }
    function button(parent, key, fn) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      el.dataset.chessAction = key;
      listen(el, "click", () => {
        if (active()) fn();
      });
      return el;
    }
    const root = node(container, "section", "game-session game-chess");
    const page = G.createGameSetup({
      container: root,
      id: "chess-setup",
      signal,
      visible: false,
      actionAttribute: "data-chess-action",
      canInteract: active,
    });
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "chess",
        create: R.create,
        maxMoves: 20000,
        turn: (position) => (position.game.turn() === "w" ? 0 : 1),
        // chess.js mutates the replay board. A pending submission must not.
        legal: (position, move) =>
          typeof move === "string" &&
          position.game
            .moves({ verbose: true })
            .some((candidate) => candidate.lan === move),
        play: (position, move) => (R.play(position, move, 1) ? position : null),
        copyPosition(position) {
          const copy = structuredClone(position);
          // Preserve the engine prototype and its full repetition history.
          Object.setPrototypeOf(
            copy.game,
            Object.getPrototypeOf(position.game),
          );
          return copy;
        },
      }),
      signal,
      catalog: page,
      render,
      active,
      sideName: (color) => side(color === 1 ? "w" : "b"),
      mount({ position, path }, config) {
        cancel();
        const offline = { match, state, focus };
        match = { ...config, path, undosRemaining: 0 };
        state = position;
        focus = 52;
        setupOpen = false;
        selected = promotion = null;
        render();
        cells[focus].el.focus();
        return () => {
          cancel();
          ({ match, state, focus } = offline);
          selected = promotion = null;
          setupOpen = true;
        };
      },
      onMove: commit,
    });
    const levels = Object.keys(R.levels);

    const play = node(root, "div", "chess-play");
    const stage = node(play, "div", "chess-stage");
    const frame = node(stage, "div", "chess-frame");
    const board = node(frame, "div", "chess-board");
    WorkTimeApp.ui.native.setGroup(board);
    // A shared silhouette for each type keeps both armies legible on either square color.
    const art = node(frame, "div", "chess-art");
    art.setAttribute("aria-hidden", "true");
    art.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><defs>
      <linearGradient id="chess-light" x2=".3" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#fffefa"/><stop offset="1" stop-color="#e0d7c6"/></linearGradient>
      <linearGradient id="chess-dark" x2=".3" y2="1"><stop stop-color="#53575b"/><stop offset="1" stop-color="#181a1d"/></linearGradient>
      <g id="chess-base"><path d="M14 48q0-3 4-4h24q4 1 4 4l2 2v3H12v-3z"/><path d="M15 48h30" fill="none"/></g>
      <g id="chess-p"><path d="M21 44q5-8 6-17h6q1 9 6 17z"/><ellipse cx="30" cy="27" rx="9" ry="3"/><circle cx="30" cy="17" r="8"/><use href="#chess-base"/></g>
      <g id="chess-r"><path d="m21 44 2-20h14l2 20zM18 9h5v5h5V9h5v5h5V9h5v15H18z"/><path d="M18 20h25M23 29h14" fill="none"/><use href="#chess-base"/></g>
      <g id="chess-n"><path d="M18 44q2-9 10-19l-8 3-7-2 1-5L27 8l1-6 7 4q16 6 10 38z"/><path d="M32 8q7 4 9 16" fill="none"/><circle cx="25" cy="16" r="1.5" fill="var(--chess-detail)" stroke="none"/><use href="#chess-base"/></g>
      <g id="chess-b"><path d="M20 44q6-7 7-14h6q1 7 7 14z"/><path d="M30 7q-17 18-6 22 6 4 12 0 10-7-6-22z"/><path d="m33 14-6 8" fill="none"/><circle cx="30" cy="6" r="3"/><ellipse cx="30" cy="31" rx="8" ry="2"/><use href="#chess-base"/></g>
      <g id="chess-q"><path d="m20 44 5-14h10l5 14zM21 30 15 13l9 9 1-14 6 13 5-13 1 14 9-9-7 17z"/><path d="M22 32h16"/><circle cx="15" cy="12" r="2"/><circle cx="25" cy="8" r="2"/><circle cx="36" cy="8" r="2"/><circle cx="46" cy="12" r="2"/><use href="#chess-base"/></g>
      <g id="chess-k"><path d="M20 44q4-6 5-14h10q1 8 5 14z"/><path d="M28 18v-7h-5V7h5V2h4v5h5v4h-5v7z"/><path d="M24 31q-13-17-2-17 5 0 8 4 3-4 8-4 11 0-2 17z"/><path d="M24 32h12"/><use href="#chess-base"/></g>
    </defs></svg>`;
    function piece(node, value) {
      const code = value ? value.color + value.type : "";
      if (node.dataset.code === code) return;
      node.dataset.code = code;
      // All identifiers come from chess.js piece types.
      node.innerHTML = value
        ? `<svg viewBox="0 0 60 60" aria-hidden="true" focusable="false"><use href="#chess-${value.type}"/></svg>`
        : "";
    }
    const cells = Array.from({ length: 64 }, (_, i) => {
      const el = node(board, "button", "chess-square");
      el.type = "button";
      el.dataset.tone = ((i % 8) + Math.floor(i / 8)) % 2 ? "dark" : "light";
      const rank = node(el, "span", "chess-rank"),
        file = node(el, "span", "chess-file");
      const token = node(el, "span", "chess-piece");
      listen(el, "focus", () => {
        cells[focus].el.tabIndex = -1;
        focus = i;
        el.tabIndex = 0;
      });
      listen(el, "click", () => activate(el.dataset.square));
      return { el, rank, file, token };
    });
    listen(board, "keydown", (event) => {
      const delta = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[event.key];
      if (!delta || !available() || promotion) return;
      event.preventDefault();
      const clamp = (value) => Math.max(0, Math.min(7, value));
      cells[
        clamp(Math.floor(focus / 8) + delta[1]) * 8 +
          clamp((focus % 8) + delta[0])
      ].el.focus();
    });
    const picker = node(stage, "div", "chess-promotion");
    picker.setAttribute("role", "group");
    const pickerTitle = node(picker, "strong");
    const promoteButtons = ["q", "r", "b", "n"].map((type) =>
      button(picker, "promote-" + type, () => {
        if (!promotion || !available()) return;
        commit(promotion + type);
        cells[focus].el.focus();
      }),
    );
    listen(picker, "keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        promotion = null;
        render();
        cells[focus].el.focus();
      }
    });
    const panel = node(play, "div", "chess-controls");
    const heading = node(panel, "h3");
    const status = node(panel, "p", "chess-status");
    status.setAttribute("role", "status");
    const taken = node(panel, "div", "chess-taken");
    const takenHeading = node(taken, "small");
    const armies = ["w", "b"].map(() => node(taken, "div", "chess-taken-row"));
    const actions = node(panel, "div", "chess-actions");
    const undo = button(actions, "undo", () => {
      if (online.playing) return;
      const length = R.undoLength(match);
      if (length < 0) return;
      cancel();
      if (save.matchSession?.recorded)
        save.matchSession = archive.newMatchSession();
      match = {
        ...match,
        path: match.path.slice(0, length),
        undosRemaining: match.undosRemaining - 1,
      };
      state = R.restoreMatch(match);
      selected = promotion = null;
      persist();
      advance();
    });
    const restart = button(
      actions,
      "restart",
      () => !online.playing && prompt.open(restart),
    );
    const settings = button(actions, "settings", () => {
      if (online.playing) return online.back();
      cancel();
      selected = promotion = null;
      setupOpen = true;
      human = match.human;
      difficulty = match.difficulty;
      render();
      page.focusReturn();
    });
    const retry = button(actions, "retry", () => {
      failed = false;
      advance();
    });
    const warning = node(root, "p");
    warning.setAttribute("role", "status");
    const prompt = G.createRestartPrompt({
      host: stage,
      signal,
      onOpen: cancel,
      onCancel: advance,
      onConfirm() {
        human = match.human;
        difficulty = match.difficulty;
        start();
      },
    });
    const setupPrompt = G.createRestartPrompt({
      host: page.overlayHost,
      signal,
      onOpen: cancel,
      onCancel: render,
      onConfirm: start,
    });
    function active() {
      return (
        !paused &&
        !disposed &&
        !signal.aborted &&
        !document.hidden &&
        !history?.active &&
        !prompt.isOpen() &&
        !setupPrompt.isOpen()
      );
    }
    function available() {
      return active() && !setupOpen;
    }
    function humanTurn() {
      if (online.playing) return online.canPlay();
      return (state.game.turn() === "w" ? 1 : 2) === match.human;
    }
    function cancel() {
      for (const animation of board.getAnimations?.({ subtree: true }) ?? [])
        animation.cancel();
      request?.cancel();
      request = null;
      engine?.dispose();
      engine = null;
      failed = false;
    }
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
    function start() {
      cancel();
      match = { difficulty, human, undosRemaining: 4, path: [] };
      state = R.create();
      save.matchSession = archive.newMatchSession();
      selected = promotion = null;
      setupOpen = false;
      focus = 52;
      persist();
      advance();
      cells[focus].el.focus();
    }
    function activate(square) {
      if (
        !available() ||
        promotion ||
        state.status !== "playing" ||
        !humanTurn()
      )
        return;
      const game = state.game;
      if (selected && selected !== square) {
        const moves = game
          .moves({ square: selected, verbose: true })
          .filter((move) => move.to === square);
        if (moves.length) {
          if (moves[0].promotion) {
            promotion = selected + square;
            render();
            promoteButtons[0].focus();
          } else commit(moves[0].lan);
          return;
        }
      }
      selected =
        selected !== square && game.get(square)?.color === game.turn()
          ? square
          : null;
      render();
    }
    function slide(from, to) {
      const source = cells.findIndex((c) => c.el.dataset.square === from);
      const dest = cells.findIndex((c) => c.el.dataset.square === to);
      if (source >= 0 && dest >= 0) {
        const dx = ((source % 8) - (dest % 8)) * 100,
          dy = (Math.floor(source / 8) - Math.floor(dest / 8)) * 100;
        cells[dest].token.animate?.(
          [{ transform: `translate(${dx}%,${dy}%)` }, { transform: "none" }],
          { duration: 180, easing: "ease-out" },
        );
      }
    }
    function commit(move, confirmed) {
      if (online.playing && !confirmed) {
        if (!online.canPlay()) return false;
        selected = promotion = null;
        void online.submit(move);
        return true;
      }
      if (confirmed) state = confirmed;
      else if (!R.play(state, move, match.human)) return false;
      const from = move.slice(0, 2),
        to = move.slice(2, 4);
      const castling =
        state.game.get(to).type === "k" &&
        Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2;
      match = { ...match, path: [...match.path, move] };
      selected = promotion = null;
      if (!online.playing) persist();
      advance();
      slide(from, to);
      if (castling) {
        const short = to[0] === "g";
        slide((short ? "h" : "a") + from[1], (short ? "f" : "d") + from[1]);
      }
      return true;
    }
    function advance() {
      if (
        available() &&
        !online.playing &&
        state.status === "playing" &&
        !humanTurn() &&
        !failed &&
        !request
      ) {
        const turn = G.createThinkTurn({
          advanced: match.difficulty === "hard",
        });
        request = turn;
        engine ??= G.createChessEngine();
        const error = () => {
          if (request === turn) {
            cancel();
            failed = true;
            render();
          }
        };
        engine
          .move(match.path, match.difficulty)
          .then((move) => {
            if (request !== turn) return;
            turn.wait(() => {
              if (request !== turn || !available()) return;
              request = null;
              if (!commit(move)) {
                cancel();
                failed = true;
                render();
              }
            });
          })
          .catch(error);
      }
      render();
    }
    function render() {
      page.setVisible(setupOpen);
      play.hidden = setupOpen;
      warning.textContent = tr("xiangqi.saveFailed");
      warning.hidden = setupOpen || !saveFailed;
      history?.render();
      if (setupOpen) {
        online.setup({
          title: tr("reversi.setup"),
          categories: [{ id: "versus", label: tr("xiangqi.aiVersus") }],
          selectedCategoryId: "versus",
          notice: saveFailed ? tr("xiangqi.saveFailed") : "",
          onReturn: match
            ? () => {
                setupOpen = false;
                advance();
                cells[focus].el.focus();
              }
            : null,
          sections: [
            {
              id: "options",
              kind: "settings",
              fields: [
                {
                  id: "difficulty",
                  label: tr("xiangqi.aiDifficulty"),
                  value: difficulty,
                  options: levels.map((value) => ({ value, label: t(value) })),
                  onChange(value) {
                    difficulty = value;
                    render();
                  },
                },
                {
                  id: "side",
                  label: tr("xiangqi.aiStartMatch"),
                  value: human,
                  options: [1, 2].map((value) => {
                    const id = value === 1 ? "white" : "black";
                    return { id, value, label: t(id) };
                  }),
                  onChange(value) {
                    human = value;
                    render();
                  },
                },
              ],
              actions: [
                {
                  id: "start",
                  label: tr("xiangqi.aiStartButton"),
                  run(source) {
                    if (match && state.status === "playing")
                      setupPrompt.open(source);
                    else start();
                  },
                },
              ],
            },
            { id: "engine", kind: "settings", description: t("engineName") },
          ],
        });
        return;
      }
      const game = state.game,
        last = match.path.at(-1) ?? "";
      heading.textContent = [
        online.playing ? online.title : t(match.difficulty),
        t(match.human === 1 ? "white" : "black"),
      ].join(" · ");
      const result =
        state.status === "draw"
          ? t(state.reason)
          : state.reason === "mate"
            ? t("mate") +
              " · " +
              (online.playing
                ? tr("reversi.victory", {
                    side: side(state.winner === 1 ? "w" : "b"),
                  })
                : tr(
                    state.status === "won" ? "xiangqi.aiWon" : "xiangqi.aiLost",
                  ))
            : online.playing
              ? online.status
              : failed
                ? t("error")
                : history?.active
                  ? tr("reversi.turn", { side: side(game.turn()) })
                  : humanTurn()
                    ? tr("xiangqi.aiTurn")
                    : tr("gomoku.thinking");
      status.textContent =
        (game.isCheck() && state.status === "playing"
          ? t("check") + " · "
          : "") + result;
      board.setAttribute("aria-busy", String(!!request));
      board.setAttribute("aria-label", t("name"));
      const targets = new Set(
        selected
          ? game.moves({ square: selected, verbose: true }).map((m) => m.to)
          : [],
      );
      for (const [i, { el, rank, file, token }] of cells.entries()) {
        const square = R.squareAt(i, match.human),
          value = game.get(square);
        el.dataset.square = square;
        el.tabIndex = focus === i ? 0 : -1;
        el.classList.toggle("selected", selected === square);
        el.classList.toggle("legal", targets.has(square));
        el.classList.toggle(
          "last",
          last.slice(0, 2) === square || last.slice(2, 4) === square,
        );
        el.classList.toggle(
          "check",
          value?.type === "k" && value.color === game.turn() && game.isCheck(),
        );
        el.setAttribute(
          "aria-label",
          [
            square,
            value ? side(value.color) + " " + t(value.type) : "",
            targets.has(square) ? tr("reversi.legal") : "",
          ]
            .filter(Boolean)
            .join(" · "),
        );
        el.setAttribute("aria-pressed", String(selected === square));
        rank.textContent = i % 8 === 0 ? square[1] : "";
        file.textContent = i >= 56 ? square[0] : "";
        piece(token, value);
      }
      picker.hidden = !promotion;
      pickerTitle.textContent = t("promote");
      ["q", "r", "b", "n"].forEach((type, i) => {
        promoteButtons[i].textContent = t(type);
      });
      takenHeading.textContent = t("captures");
      for (const [i, row] of armies.entries()) {
        const color = i ? "b" : "w",
          list = state.captures.filter((p) => p.color === color);
        row.hidden = !list.length;
        row.replaceChildren(
          ...list.map((p) => {
            const token = WorkTimeApp.ui.native.createElement("span");
            token.className = "chess-piece";
            piece(token, p);
            token.setAttribute("role", "img");
            token.setAttribute("aria-label", side(p.color) + " " + t(p.type));
            return token;
          }),
        );
      }
      taken.hidden = !state.captures.length;
      undo.textContent = tr("xiangqi.undoRemaining", {
        remaining: match.undosRemaining,
      });
      undo.disabled = R.undoLength(match) < 0;
      restart.textContent = tr("xiangqi.restart");
      settings.textContent = online.playing
        ? online.backLabel
        : tr("xiangqi.aiSettings");
      undo.hidden = restart.hidden = online.playing;
      retry.textContent = t("retry");
      retry.hidden = !failed;
    }
    history = G.createCompletionHistory({
      root,
      host: page.historyHost,
      playbackHost: panel,
      kind: "match",
      signal,
      records: () => save.matchHistory ?? [],
      title: (record, date) => G.matchRecordTitle(id, record, date),
      onStart(record) {
        online.stop();
        cancel();
        snapshot = { state, match, setupOpen, focus };
        match = { ...record.config, path: [] };
        selected = promotion = null;
        setupOpen = false;
      },
      onFrame(path) {
        match = { ...match, path };
        state = R.restoreMatch(match);
        render();
      },
      onExit() {
        online.refresh();
        ({ state, match, setupOpen, focus } = snapshot);
        snapshot = null;
        advance();
      },
    });
    listen(document, "worktime:languagechange", render);
    listen(document, "visibilitychange", () => {
      if (document.hidden) cancel();
      advance();
    });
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
        history.dispose();
        cancel();
        root.remove();
      },
    };
  },
});
