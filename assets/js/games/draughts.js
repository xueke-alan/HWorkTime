"use strict";
WorkTimeApp.games.register({
  id: "game-draughts",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.draughtsRules,
      bank = WorkTimeApp.data.draughts;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session(),
      id = "game-draughts";
    const text = (prefix, key, params) =>
      WorkTimeApp.i18n.t("games." + prefix + "." + key, params);
    const t = (key, params) => text("draughts", key, params),
      common = (key) => text("gomoku", key),
      disc = (key, params) => text("reversi", key, params);
    const side = (s) => disc(s === 1 ? "white" : "black");
    const groups = ["beginner", "intermediate", "challenge"],
      difficulties = ["normal", "hard", "master"];
    let save = {},
      saveFailed = false;
    try {
      const raw = storage.getItem(archive.keys[id]);
      if (raw) save = archive.normalize(id, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let level = bank.find((l) => l.id === save.puzzle),
      match = save.state,
      setupOpen = !level && !match;
    let state = R.replay(level ? save.puzzlePath : (match?.path ?? []), level),
      difficulty = match?.difficulty ?? "normal";
    let category = level
        ? groups[Math.floor(bank.indexOf(level) / 4)]
        : (match?.mode ?? "ai"),
      route = [],
      focus = state.legal[0]?.path[0] ?? 32,
      notice = "";
    let paused = false,
      disposed = false,
      engine,
      request,
      failed = false,
      history,
      snapshot;
    function node(parent, tag, cls = "") {
      const e = WorkTimeApp.ui.native.createElement(tag);
      e.className = cls;
      parent.append(e);
      return e;
    }
    function button(parent, action, fn) {
      const e = node(parent, "button", "game-button");
      e.type = "button";
      e.dataset.draughtsAction = action;
      e.addEventListener(
        "click",
        () => {
          if (
            !paused &&
            !disposed &&
            !signal.aborted &&
            !history?.active &&
            !prompt.isOpen()
          )
            fn();
        },
        { signal },
      );
      return e;
    }
    const root = node(container, "section", "game-draughts game-session");
    function onCategoryChange(key) {
      if (!paused && !signal.aborted) {
        category = key;
        render();
      }
    }
    const catalog = G.createLevelPicker({
      container: root,
      id: "draughts-setup",
      signal,
      onCategoryChange,
      onSelectLevel(id) {
        if (!paused && !signal.aborted)
          startPuzzle(bank.find((entry) => entry.id === id));
      },
    });
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "draughts",
        create: () => R.initial(),
        play: R.play,
        second: -1,
      }),
      signal,
      catalog,
      render,
      sideName: side,
      active: () => !paused && !disposed && !history?.active,
      onCategoryChange,
      mount({ position, path }, config) {
        stop();
        const offline = { match, state, level, focus, notice };
        match = { ...config, path };
        state = position;
        level = null;
        route = [];
        notice = "";
        focus = state.legal[0]?.path[0] ?? 32;
        setupOpen = false;
        render();
        cells[focus].cell.focus();
        return () => {
          stop();
          ({ match, state, level, focus, notice } = offline);
          route = [];
          setupOpen = true;
        };
      },
      onMove(path, next) {
        state = next;
        match = { ...match, path: [...match.path, path] };
        route = [];
        notice = "";
        render();
      },
    });
    const play = node(root, "div", "draughts-play"),
      stage = node(play, "div", "draughts-stage"),
      board = node(stage, "div", "draughts-board");
    WorkTimeApp.ui.native.setGroup(board);
    const cells = [];
    for (let r = 0; r < 10; r++)
      for (let c = 0; c < 10; c++) {
        const s = R.square(r, c);
        if (!s) {
          node(board, "span", "draughts-light").setAttribute(
            "aria-hidden",
            "true",
          );
          continue;
        }
        const cell = node(board, "button", "draughts-square");
        cell.type = "button";
        cell.dataset.square = String(s);
        const num = node(cell, "span", "draughts-number");
        num.textContent = String(s);
        const stone = node(cell, "span", "draughts-stone");
        cells[s] = { cell, stone };
        cell.addEventListener("click", () => select(s), { signal });
        cell.addEventListener(
          "focus",
          () => {
            cells[focus].cell.tabIndex = -1;
            focus = s;
            cell.tabIndex = 0;
          },
          { signal },
        );
      }
    board.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && route.length) {
          event.preventDefault();
          route = [];
          render();
          return;
        }
        const r = R.row(focus),
          c = R.col(focus);
        const dr = { ArrowUp: -1, ArrowDown: 1 }[event.key],
          dc = { ArrowLeft: -2, ArrowRight: 2 }[event.key];
        if (dr === undefined && dc === undefined) return;
        event.preventDefault();
        const dest =
          dr === undefined
            ? R.square(r, c + dc)
            : R.square(r + dr, 1 - ((r + dr) % 2) + 2 * Math.floor(c / 2));
        if (dest) cells[dest].cell.focus();
      },
      { signal },
    );
    const controls = node(play, "div", "draughts-controls"),
      heading = node(controls, "h3"),
      goal = node(controls, "p"),
      status = node(controls, "p", "draughts-status");
    status.setAttribute("role", "status");
    const thinking = G.createThinkingIndicator(controls, "draughts-thinking");
    const actions = node(controls, "div", "draughts-choices");
    const undo = button(actions, "undo", () => {
      if (route.length) {
        route = [];
        notice = "";
        render();
        return;
      }
      if (online.playing) return;
      const n = level ? 0 : R.undoLength(match);
      if (n < 0) return;
      stop();
      notice = "";
      if (level) save.puzzlePath = [];
      else {
        match = { ...match, path: match.path.slice(0, n) };
        if (save.matchSession?.recorded)
          save.matchSession = archive.newMatchSession();
      }
      state = R.replay(level ? [] : match.path, level);
      persist();
      advance();
    });
    const restart = button(
      actions,
      "restart",
      () => !online.playing && prompt.open(restart),
    );
    const settings = button(actions, "setup", () => {
      if (online.playing) return online.back();
      stop();
      route = [];
      setupOpen = true;
      render();
      catalog.focusCategory(category);
    });
    const retry = button(actions, "retry", () => {
      failed = false;
      advance();
    });
    const next = button(actions, "next", () =>
      startPuzzle(bank[bank.indexOf(level) + 1]),
    );
    const warning = node(root, "p", "draughts-warning");
    warning.setAttribute("role", "status");
    const prompt = G.createRestartPrompt({
      host: stage,
      signal,
      onOpen() {
        stop();
        render();
      },
      onCancel: advance,
      onConfirm() {
        if (level) startPuzzle(level);
        else startMatch(match.mode, match.human, match.difficulty);
      },
    });
    function active() {
      return (
        !disposed &&
        !paused &&
        !signal.aborted &&
        !document.hidden &&
        !setupOpen &&
        !history?.active &&
        !prompt.isOpen()
      );
    }
    function canPlay() {
      return (
        active() &&
        (!online.playing || online.canPlay()) &&
        state?.status === "playing" &&
        (level
          ? !save.puzzlePath?.length
          : match.mode === "local" || match.human === state.turn)
      );
    }
    function stop() {
      request = null;
      engine?.dispose();
      engine = null;
      failed = false;
    }
    function persist() {
      Object.assign(save, {
        version: 1,
        state: match ?? null,
        puzzle: level?.id ?? null,
        puzzlePath: level ? (save.puzzlePath ?? []) : [],
      });
      if (!level && state.status !== "playing")
        archive.recordMatch(save, id, match, match.path);
      try {
        storage.setItem(archive.keys[id], JSON.stringify(save));
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
    }
    function openMatch() {
      stop();
      level = null;
      route = [];
      notice = "";
      setupOpen = false;
      category = match.mode;
      state = R.restoreMatch(match);
      focus = state.legal[0]?.path[0] ?? 32;
      persist();
      advance();
      cells[focus].cell.focus();
    }
    function startMatch(mode, human, d = difficulty) {
      match = { mode, human, difficulty: d, path: [] };
      save.matchSession = archive.newMatchSession();
      openMatch();
    }
    function startPuzzle(item) {
      stop();
      level = item;
      category = groups[Math.floor(bank.indexOf(item) / 4)];
      route = [];
      notice = "";
      setupOpen = false;
      state = R.initial(level);
      save.puzzlePath = [];
      focus = state.legal[0].path[0];
      persist();
      advance();
      cells[focus].cell.focus();
    }
    function goalText(l) {
      return [
        t("capture", { n: l.captures }),
        l.crown ? t("crown") : "",
        l.target ? t("target", { s: l.target }) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    }
    function commit(path) {
      if (online.playing) {
        route = [];
        void online.submit(path);
        return;
      }
      const updated = R.play(state, path);
      if (!updated) return;
      route = [];
      notice = "";
      if (level && !R.solved(level, [path])) {
        notice = "tryAgain";
        render();
        return;
      }
      state = updated;
      if (level) {
        save.puzzlePath = [path];
        save.solved ??= {};
        save.solved[level.id] = { path: [path], finishedAt: Date.now() };
      } else match = { ...match, path: [...match.path, path] };
      persist();
      advance();
    }
    function branches() {
      return (
        state?.legal.filter((m) => route.every((s, i) => m.path[i] === s)) ?? []
      );
    }
    function select(s) {
      if (!canPlay()) return;
      const moves = branches().filter((m) => m.path[route.length] === s);
      if (moves.length) {
        route = [...route, s];
        notice = "";
        if (moves[0].path.length === route.length) {
          commit(route);
          return;
        }
      } else if (route.length < 2) {
        route = state.legal.some((m) => m.path[0] === s) ? [s] : [];
      }
      render();
    }
    function advance() {
      if (
        active() &&
        !level &&
        match?.mode === "ai" &&
        state.status === "playing" &&
        state.turn !== match.human &&
        !request &&
        !failed
      ) {
        const token = {};
        request = token;
        engine ??= G.createDraughtsEngine();
        engine
          .move(state, match.difficulty)
          .then((path) => {
            if (request !== token || !active()) return;
            request = null;
            commit(path);
          })
          .catch(() => {
            if (request !== token) return;
            stop();
            failed = true;
            render();
          });
      }
      render();
    }
    function render() {
      root.dataset.playing = String(!setupOpen);
      catalog.setVisible(setupOpen);
      play.hidden = setupOpen;
      warning.hidden = !saveFailed;
      warning.textContent = saveFailed ? common("saveFailed") : "";
      history?.render();
      if (setupOpen) {
        const practice = groups.includes(category);
        const resume =
          match &&
          match.mode === category &&
          R.restoreMatch(match)?.status === "playing";
        online.setup({
          title: disc("setup"),
          selectedCategoryId: category,
          currentLevelId: level?.id,
          onReturn:
            match || level
              ? () => {
                  setupOpen = false;
                  advance();
                  cells[focus].cell.focus();
                }
              : null,
          categories: ["ai", "local", ...groups].map((key, i) => ({
            id: key,
            order: i,
            label:
              i === 0
                ? common("ai")
                : i === 1
                  ? disc("local")
                  : t("practice") + " · " + t(key),
          })),
          levels: bank.map((entry, i) => ({
            id: entry.id,
            categoryId: groups[Math.floor(i / 4)],
            number: i + 1,
            title: goalText(entry),
            completed: !!save.solved?.[entry.id],
          })),
          sections: practice
            ? undefined
            : [
                {
                  id: "setup",
                  kind: "settings",
                  title: category === "ai" ? common("ai") : disc("local"),
                  description: t("description"),
                  fields:
                    category === "ai"
                      ? [
                          {
                            id: "difficulty",
                            label: common("difficulty"),
                            value: difficulty,
                            options: difficulties.map((value) => ({
                              value,
                              label: common("ai" + value),
                            })),
                            onChange(value) {
                              difficulty = value;
                              render();
                            },
                          },
                        ]
                      : [],
                  actions: [
                    ...(category === "ai"
                      ? [
                          {
                            id: "white",
                            label: t("whiteFirst"),
                            run() {
                              startMatch("ai", 1);
                            },
                          },
                          {
                            id: "black",
                            label: t("blackSecond"),
                            run() {
                              startMatch("ai", -1);
                            },
                          },
                        ]
                      : [
                          {
                            id: "local",
                            label: common("startMatch"),
                            run() {
                              startMatch("local", 1);
                            },
                          },
                        ]),
                    ...(resume
                      ? [
                          {
                            id: "resume",
                            label: t("resume"),
                            run() {
                              openMatch();
                            },
                          },
                        ]
                      : []),
                  ],
                },
              ],
          notice: saveFailed ? common("saveFailed") : "",
        });
        return;
      }
      const replaying = history?.active,
        puzzleDone =
          level &&
          (replaying ? snapshot.frame.length : save.puzzlePath?.length);
      heading.textContent = online.playing
        ? online.title + " · " + online.side
        : level
          ? t("practice") + " · " + level.id.slice(1)
          : match.mode === "local"
            ? disc("local")
            : common("ai") + " · " + common("ai" + match.difficulty);
      goal.hidden = !level;
      goal.textContent = level ? goalText(level) : "";
      const count = state.legal[0]?.taken.length;
      status.textContent = failed
        ? t("engineError")
        : notice
          ? t(notice)
          : puzzleDone
            ? t("solved")
            : state.status === "draw"
              ? common("draw")
              : state.winner
                ? disc("victory", { side: side(state.winner) })
                : request
                  ? common("thinking")
                  : route.length > 1
                    ? t("nextJump")
                    : [
                        online.playing
                          ? online.status
                          : disc("turn", { side: side(state.turn) }),
                        count ? t("compulsory", { n: count }) : "",
                      ]
                        .filter(Boolean)
                        .join(" · ");
      thinking.hidden = !request;
      thinking.toggleAttribute("data-active", !!request);
      undo.textContent = common("undo");
      undo.disabled =
        !route.length && (level ? !puzzleDone : R.undoLength(match) < 0);
      restart.textContent = common("restart");
      settings.textContent = online.playing ? online.backLabel : disc("setup");
      restart.hidden = online.playing;
      undo.hidden = online.playing && !route.length;
      retry.hidden = !failed;
      retry.textContent = t("retry");
      next.hidden = !puzzleDone || bank.indexOf(level) === bank.length - 1;
      next.textContent = t("next");
      const targets = new Set(
        canPlay() ? branches().map((m) => m.path[route.length]) : [],
      );
      const last = level
        ? (replaying ? snapshot.frame : save.puzzlePath)?.at(-1)
        : match.path.at(-1);
      const preview = route.length > 1,
        jumped = preview ? branches()[0]?.taken.slice(0, route.length - 1) : [];
      board.setAttribute("aria-label", t("name"));
      board.setAttribute("aria-busy", String(!!request));
      for (let s = 1; s <= 50; s++) {
        const { cell, stone } = cells[s];
        const piece =
          preview && s === route.at(-1)
            ? state.board[route[0]]
            : preview && s === route[0]
              ? 0
              : state.board[s];
        stone.hidden = !piece;
        stone.dataset.side = piece > 0 ? "white" : "black";
        stone.classList.toggle("king", Math.abs(piece) === 2);
        cell.classList.toggle("jumped", !!jumped?.includes(s));
        cell.classList.toggle("selected", s === route.at(-1));
        cell.classList.toggle(
          "must-capture",
          !route.length && count > 0 && targets.has(s),
        );
        cell.classList.toggle("target", targets.has(s) && !!route.length);
        cell.classList.toggle("last", !!last?.includes(s));
        cell.tabIndex = s === focus ? 0 : -1;
        cell.setAttribute("aria-pressed", String(s === route.at(-1)));
        cell.setAttribute(
          "aria-label",
          [
            s,
            piece ? side(Math.sign(piece)) : common("empty"),
            Math.abs(piece) === 2 ? t("king") : "",
            targets.has(s) ? disc("legal") : "",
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
      records: () =>
        [
          ...(save.matchHistory ?? []),
          ...Object.entries(save.solved ?? {}).map(([id, record]) => ({
            ...record,
            id,
            puzzle: id,
          })),
        ].sort((a, b) => b.finishedAt - a.finishedAt),
      title: (record, date) =>
        record.puzzle
          ? [date, t("practice"), record.id.slice(1)].join(" · ")
          : G.matchRecordTitle(id, record, date),
      onStart(record) {
        online.stop();
        stop();
        snapshot = { match, level, state, setupOpen, focus, notice, frame: [] };
        notice = "";
        route = [];
        level = bank.find((l) => l.id === record.puzzle);
        match = level ? null : { ...record.config, path: [] };
        setupOpen = false;
      },
      onFrame(path) {
        snapshot.frame = path;
        if (!level) match.path = path;
        state = R.replay(path, level);
        render();
      },
      onExit() {
        online.refresh();
        ({ match, level, state, setupOpen, focus, notice } = snapshot);
        snapshot = null;
        advance();
      },
    });
    document.addEventListener("worktime:languagechange", render, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          stop();
          route = [];
        }
        advance();
      },
      { signal },
    );
    signal.addEventListener("abort", stop, { once: true });
    advance();
    return {
      pause() {
        online.stop();
        paused = true;
        route = [];
        stop();
        history.pause();
        render();
      },
      resume() {
        paused = false;
        online.refresh();
        advance();
      },
      dispose() {
        online.dispose();
        catalog.dispose();
        disposed = true;
        stop();
        history.dispose();
        root.remove();
      },
    };
  },
});
