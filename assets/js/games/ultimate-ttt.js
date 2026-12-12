"use strict";

WorkTimeApp.games.register({
  id: "game-ultimate-ttt",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.ultimateTttRules;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const t = (key, params) => WorkTimeApp.i18n.t("games.uttt." + key, params);
    const compat = WorkTimeApp.ui.animationCompat;
    let matchHistory = null,
      replaySnapshot = null,
      announcedTiers = [];
    const matchSave = {};
    let options = {
      mode: "ai",
      difficulty: "normal",
      human: 1,
      chain: false,
      path: [],
    };
    let state = R.create(),
      active = false,
      setupOpen = true,
      paused = false,
      covered = false;
    let checkedState = null,
      lockedWinner = null,
      continuedAt = 0;
    let thinking = false,
      engineError = false,
      failed = false,
      generation = 0,
      focus = 0,
      previewCell = -1,
      previewTimer = 0;
    let engine = null,
      disposed = false,
      animations = [];
    try {
      const raw = storage.getItem(archive.keys["game-ultimate-ttt"]);
      if (raw !== null) {
        const saved = archive.normalize("game-ultimate-ttt", JSON.parse(raw));
        options = saved.state;
        matchSave.achievements = saved.achievements ?? [];
        matchSave.matchHistory = saved.matchHistory ?? [];
        matchSave.matchSession =
          saved.matchSession ?? archive.newMatchSession();
        state = R.replay(options.path, options.chain);
        if (state.status !== "playing") matchSave.matchSession.recorded = true;
        active = true;
        setupOpen = false;
      }
    } catch {
      failed = true;
    }
    let draft = { ...options };
    function node(parent, tag, cls = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    function paintMark(element, mark) {
      element.replaceChildren();
      if (!mark) return;
      if (mark !== "X" && mark !== "O") {
        element.textContent = mark;
        return;
      }
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "uttt-symbol");
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("focusable", "false");
      const shape = document.createElementNS(
        svg.namespaceURI,
        mark === "O" ? "circle" : "path",
      );
      if (mark === "O") {
        shape.setAttribute("cx", "50");
        shape.setAttribute("cy", "50");
        shape.setAttribute("r", "35");
      } else shape.setAttribute("d", "M20 20 80 80M80 20 20 80");
      svg.append(shape);
      element.append(svg);
    }
    const root = node(container, "section", "game-ultimate-ttt game-session");
    const catalog = G.createGameSetup({
      container: root,
      id: "uttt-level-page",
      signal,
      visible: false,
      actionAttribute: "data-uttt-action",
      canInteract: () =>
        !paused && !disposed && !covered && !matchHistory?.active,
    });
    function chainField() {
      return {
        id: "chain",
        kind: "checkbox",
        label: t("chain"),
        description: t("chainRules"),
        controlAttribute: "data-uttt-option",
        value: draft.chain,
        onChange(value) {
          draft.chain = value;
          render();
        },
      };
    }
    const online = G.createBoardOnline({
      game: G.createBoardProtocol({
        id: "ultimate-ttt",
        second: -1,
        create: ({ chain }) => R.create(chain),
        play: R.move,
        maxMoves: 810,
        validConfig: (config) =>
          Object.keys(config).length === 1 && typeof config.chain === "boolean",
      }),
      signal,
      catalog,
      render,
      active: () => !paused && !matchHistory?.active && !disposed,
      sideName: (player) => (player === 1 ? "X" : "O"),
      getConfig: () => ({ chain: draft.chain }),
      ruleName: ({ chain }) => t(chain ? "chain" : "classic"),
      fields: () => [chainField()],
      onOpen: cancel,
      mount({ position }, settings) {
        cancel();
        const offline = { state, options, focus, engineError, announcedTiers };
        options = settings;
        state = position;
        setupOpen = false;
        engineError = false;
        announcedTiers = [];
        focus = R.legal(state)[0] ?? 0;
        render();
        cells[focus].focus({ preventScroll: true });
        return () => {
          cancel();
          ({ state, options, focus, engineError, announcedTiers } = offline);
          setupOpen = true;
          resultLayer.hidden = true;
        };
      },
      onMove(move, next) {
        accept(next);
      },
    });
    const buttons = [];
    function button(parent, action, key, callback) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      el.dataset.utttAction = action;
      el.addEventListener(
        "click",
        () => {
          if (!paused && !disposed) callback();
        },
        { signal },
      );
      if (key) buttons.push({ el, key });
      return el;
    }
    function startMatch() {
      options = { ...draft, path: [] };
      active = true;
      setupOpen = false;
      restartMatch(options.mode === "ai");
      cells[focus].focus();
    }
    const play = node(root, "div", "uttt-play");
    const stage = node(play, "div", "uttt-stage");
    const board = node(stage, "div", "uttt-board");
    WorkTimeApp.ui.native.setGroup(board);
    const regions = Array.from({ length: 9 }, (_, r) => {
      const el = node(board, "div", "uttt-region");
      el.dataset.region = r;
      const marks = node(el, "div", "uttt-marks");
      const owner = node(el, "span", "uttt-owner");
      owner.setAttribute("aria-hidden", "true");
      return { el, marks, owner };
    });
    const cells = Array.from({ length: 81 }, (_, p) => {
      const el = node(regions[Math.floor(p / 9)].marks, "button", "uttt-cell");
      el.type = "button";
      el.dataset.cell = p;
      el.addEventListener(
        "pointerenter",
        (event) => {
          if (event.pointerType === "touch") return;
          clearPreview();
          previewCell = p;
          previewTimer = window.setTimeout(() => {
            previewTimer = 0;
            renderPreview();
          }, 100);
          renderPreview();
        },
        { signal },
      );
      el.addEventListener(
        "pointerleave",
        () => {
          clearPreview();
          renderPreview();
        },
        { signal },
      );
      el.addEventListener(
        "click",
        () => {
          if (
            !playable() ||
            thinking ||
            (options.mode === "ai" && state.turn !== options.human)
          )
            return;
          const next = R.move(state, p);
          if (next && online.playing) void online.submit(p);
          else if (next) accept(next);
        },
        { signal },
      );
      el.addEventListener(
        "focus",
        () => {
          cells[focus].tabIndex = -1;
          focus = p;
          el.tabIndex = 0;
          if (el.matches(":focus-visible")) {
            clearPreview();
            previewCell = p;
            renderPreview();
          }
        },
        { signal },
      );
      el.addEventListener(
        "keydown",
        (event) => {
          const offset = {
            ArrowLeft: -1,
            ArrowRight: 1,
            ArrowUp: -9,
            ArrowDown: 9,
          }[event.key];
          if (!offset) return;
          event.preventDefault();
          const flat = R.flat(p),
            next = flat + offset;
          if (
            next < 0 ||
            next >= 81 ||
            (Math.abs(offset) === 1 &&
              Math.floor(next / 9) !== Math.floor(flat / 9))
          )
            return;
          cells[R.flat(next)].focus();
        },
        { signal },
      );
      return el;
    });
    const resultLayer = node(board, "div", "uttt-result-layer");
    resultLayer.hidden = true;
    const resultView = WorkTimeApp.ui.mountGameResult(resultLayer, signal);
    function renderOutcome(mark) {
      const key =
        state.status === "draw"
          ? "resultDraw"
          : options.mode === "local"
            ? "resultSide"
            : state.winner === options.human
              ? "resultWin"
              : "resultLoss";
      resultView.update({
        game: "uttt",
        mark,
        title: t(key, { side: mark }),
        detail: announcedTiers.length
          ? announcedTiers
              .map((tier) =>
                WorkTimeApp.i18n.t("games.achievements.justUnlocked", {
                  trophy: WorkTimeApp.i18n.t("games.achievements." + tier),
                }),
              )
              .join(" · ")
          : undefined,
        actions: [
          {
            id: "result-back",
            label: t("resultBack"),
            run: () => {
              if (paused || disposed) return;
              resultLayer.hidden = true;
              cells[focus].focus({ preventScroll: true });
            },
          },
          ...(online.playing
            ? []
            : [
                {
                  id: "result-restart",
                  label: t("restart"),
                  run: () => {
                    if (paused || disposed) return;
                    restartMatch();
                    cells[focus].focus({ preventScroll: true });
                  },
                },
              ]),
        ],
      });
    }
    const controls = node(play, "aside", "uttt-controls");
    const objective = node(controls, "header", "uttt-objective");
    const matchTitle = node(objective, "h3"),
      detail = node(objective, "p", "uttt-muted");
    const score = node(controls, "div", "uttt-score");
    const scoreRows = ["X", "O"].map((mark) => {
      const card = node(score, "div", "uttt-score-row");
      card.dataset.mark = mark;
      const symbol = node(card, "span", "uttt-score-symbol");
      paintMark(symbol, mark);
      return { label: node(card, "span"), value: node(card, "strong"), mark };
    });
    const status = node(controls, "p", "uttt-status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const target = node(controls, "p", "uttt-muted");
    const previewNote = node(controls, "p", "uttt-preview-note");
    const thinkingIndicator = WorkTimeApp.games.createThinkingIndicator(
      controls,
      "uttt-thinking",
    );
    const error = node(controls, "section", "uttt-engine-error");
    const errorText = node(error, "p");
    errorText.setAttribute("role", "alert");
    button(error, "retry", "retry", () => {
      cancel();
      engineError = false;
      advanceTurn();
      render();
    });
    const actions = node(controls, "div", "uttt-actions");
    const undo = button(actions, "undo", "undo", () => {
      if (online.playing) return;
      resultLayer.hidden = true;
      cancel();
      engineError = false;
      let length = state.path.length - 1;
      if (options.mode === "ai")
        while (length > 0 && (length % 2 ? -1 : 1) !== options.human) length--;
      state = R.replay(state.path.slice(0, Math.max(0, length)), options.chain);
      if (state.path.length < continuedAt) continuedAt = 0;
      persist();
      render();
      advanceTurn();
    });
    const restart = button(
      actions,
      "restart",
      "restart",
      () => !online.playing && prompt.open(restart),
    );
    const settings = button(actions, "settings", "settings", () => {
      resultLayer.hidden = true;
      if (online.playing) return online.back();
      cancel();
      draft = { ...options };
      setupOpen = true;
      render();
      if (draft.mode === "ai") warm();
    });
    const guide = node(controls, "section", "uttt-guide");
    const summary = node(guide, "h4");
    const rulesText = node(guide, "p");
    const chainRules = node(guide, "p");
    const saveError = node(root, "p", "uttt-save-error");
    saveError.setAttribute("role", "status");
    const prompt = G.createRestartPrompt({
      host: root,
      signal,
      onOpen() {
        covered = true;
        cancel({ keepEngine: setupOpen && draft.mode === "ai" });
      },
      onCancel() {
        covered = false;
        render();
        advanceTurn();
      },
      onConfirm() {
        covered = false;
        if (setupOpen) startMatch();
        else restartMatch();
      },
    });
    const lockedPrompt = G.createRestartPrompt({
      host: stage,
      signal,
      labels: () => ({
        title: lockedWinner
          ? t("lockedWin", { side: lockedWinner === 1 ? "X" : "O" })
          : t("lockedDraw"),
        cancel: t("continueMatch"),
        accept: t("restart"),
      }),
      onOpen() {
        covered = true;
        cancel();
        render();
      },
      onCancel() {
        covered = false;
        continuedAt = state.path.length;
        render();
        advanceTurn();
      },
      onConfirm() {
        covered = false;
        restartMatch();
        cells[focus].focus({ preventScroll: true });
      },
    });
    function restartMatch(keepEngine = false) {
      announcedTiers = [];
      matchSave.matchSession = archive.newMatchSession();
      resultLayer.hidden = true;
      cancel({ keepEngine });
      state = R.create(options.chain);
      continuedAt = 0;
      engineError = false;
      persist();
      render();
      advanceTurn();
    }
    function playable() {
      return (
        !disposed &&
        !matchHistory?.active &&
        !paused &&
        !covered &&
        !setupOpen &&
        (!online.playing || online.canPlay()) &&
        !document.hidden &&
        state.status === "playing"
      );
    }
    function clearPreview() {
      window.clearTimeout(previewTimer);
      previewTimer = 0;
      previewCell = -1;
    }
    function showResult() {
      const mark = state.winner === 1 ? "X" : state.winner === -1 ? "O" : "=";
      resultLayer.dataset.mark = mark;
      renderOutcome(mark);
      resultLayer.hidden = false;
    }
    function cancel({ keepEngine = false } = {}) {
      clearPreview();
      generation++;
      thinking = false;
      if (!keepEngine) {
        engine?.dispose();
        engine = null;
      }
      animations.forEach((a) => a.cancel());
      animations = [];
      root.querySelectorAll(".uttt-ghost").forEach((el) => el.remove());
    }
    function warm() {
      if (
        online.selected ||
        disposed ||
        paused ||
        document.hidden ||
        draft.mode !== "ai"
      )
        return;
      engine ||= G.createUltimateTttEngine();
      const current = engine;
      current.load().catch(() => {
        if (engine !== current || disposed) return;
        engineError = true;
        render();
      });
    }
    function persist() {
      if (matchHistory?.active) return;
      options.path = state.path.slice();
      try {
        const unlocked = storage.setItem(
          archive.keys["game-ultimate-ttt"],
          JSON.stringify({ version: 1, state: options, ...matchSave }),
        );
        failed = false;
        return unlocked;
      } catch {
        failed = true;
        return [];
      }
    }
    function accept(next) {
      if (matchHistory?.active) return;
      clearPreview();
      const erased = next.cleared.map((p) => ({ p, mark: state.board[p] }));
      state = next;
      announcedTiers = [];
      if (
        state.status === "won" &&
        options.mode === "ai" &&
        state.winner === options.human
      ) {
        matchSave.achievements = [
          ...new Set([
            ...(matchSave.achievements || []),
            ...archive.earnedAchievements("game-ultimate-ttt", [
              ["easy", "normal", "hard"].indexOf(options.difficulty) + 1,
            ]),
          ]),
        ];
      }
      if (!online.playing && state.status === "won")
        archive.recordMatch(
          matchSave,
          "game-ultimate-ttt",
          options,
          state.path,
        );
      announcedTiers = online.playing ? [] : persist();
      if (state.status !== "playing") showResult();
      render();
      if (!resultLayer.hidden && board.contains(document.activeElement))
        resultView.focus("uttt", "result-back");
      for (const { p, mark } of erased) {
        const ghost = node(cells[p], "span", "uttt-ghost");
        paintMark(ghost, mark === 1 ? "X" : "O");
        ghost.dataset.side = mark;
        ghost.setAttribute("aria-hidden", "true");
        const animation = compat.animate(
          ghost,
          [{ opacity: 0.7 }, { opacity: 0, transform: "scale(.65)" }],
          { duration: 240 },
        );
        animations.push(animation);
        animation.finished.then(
          () => ghost.remove(),
          () => ghost.remove(),
        );
      }
      advanceTurn();
    }
    function advanceTurn() {
      if (!playable() || online.playing) return;
      if (!continuedAt && checkedState !== state) {
        checkedState = state;
        lockedWinner = R.lockedResult(state);
      }
      if (!continuedAt && lockedWinner !== null) {
        const position = state;
        // Wait for the game shell to finish its initial focus handling.
        queueMicrotask(() => {
          if (state === position && playable()) lockedPrompt.open(cells[focus]);
        });
        return;
      }
      if (
        options.mode !== "ai" ||
        state.turn === options.human ||
        thinking ||
        engineError
      )
        return;
      thinking = true;
      const token = ++generation;
      engine ||= G.createUltimateTttEngine();
      render();
      engine
        .search(state, options.difficulty)
        .then((result) => {
          if (token !== generation || !playable()) return;
          thinking = false;
          root.dataset.engine = result.engine;
          root.dataset.simulations = result.simulations;
          const next = R.move(state, result.move);
          if (!next) throw Error("Illegal move");
          accept(next);
        })
        .catch(() => {
          if (token !== generation || disposed) return;
          cancel();
          engineError = true;
          render();
        });
    }
    function render() {
      matchHistory?.render();
      catalog.setVisible(setupOpen);
      play.hidden = setupOpen;
      if (setupOpen) {
        const ai = draft.mode === "ai";
        online.setup({
          title: WorkTimeApp.i18n.t("games.reversi.setup"),
          categories: ["ai", "local"].map((id) => ({
            id,
            controlId: "mode-" + id,
            label: t(id),
          })),
          selectedCategoryId: draft.mode,
          onCategoryChange(mode) {
            draft.mode = mode;
            if (mode === "local") cancel();
            render();
            if (mode === "ai") warm();
          },
          introduction: t("description"),
          notice: failed ? t("saveError") : "",
          onReturn: active
            ? () => {
                setupOpen = false;
                render();
                advanceTurn();
                cells[focus].focus();
              }
            : null,
          sections: [
            {
              id: "match",
              kind: "settings",
              fields: [
                ...(ai
                  ? [
                      {
                        id: "difficulty",
                        label: t("difficulty"),
                        value: draft.difficulty,
                        options: ["easy", "normal", "hard"].map((value) => ({
                          id: "difficulty-" + value,
                          value,
                          label: t(value),
                        })),
                        onChange(value) {
                          draft.difficulty = value;
                          render();
                          warm();
                        },
                      },
                    ]
                  : []),
                chainField(),
              ],
              actionLabel: ai ? t("side") : undefined,
              actions: (ai ? [1, -1] : [0]).map((human) => ({
                id: human ? "human-" + human : "start-local",
                label: human ? t(human === 1 ? "first" : "second") : t("start"),
                mark: human === 1 ? "×" : human === -1 ? "○" : "× ○",
                run(source) {
                  if (human) draft.human = human;
                  if (active && state.path.length) prompt.open(source);
                  else startMatch();
                },
              })),
            },
            ...(ai
              ? [{ id: "engine", kind: "settings", description: t("engine") }]
              : []),
          ],
        });
      }
      for (const { el, key } of buttons) el.textContent = t(key);
      for (const [el, key, icon] of [
        [undo, "undo", "undo"],
        [restart, "restart", "restart-alt"],
        [settings, "settings", "grid-4x4"],
      ]) {
        const caption =
          online.playing && el === settings ? online.backLabel : t(key);
        el.replaceChildren(G.createIcon(icon));
        node(el, "span").textContent = caption;
        el.setAttribute("aria-label", caption);
      }
      undo.hidden = restart.hidden = online.playing;
      matchTitle.textContent = online.playing ? online.title : t(options.mode);
      detail.textContent = [
        online.playing
          ? online.side
          : options.mode === "ai"
            ? t(options.difficulty)
            : "",
        options.chain ? t("chain") : t("classic"),
      ]
        .filter(Boolean)
        .join(" · ");
      const [x, o] = R.counts(state);
      scoreRows.forEach(({ label, value }, i) => {
        label.textContent = ":";
        value.textContent = String(i === 0 ? x : o);
      });
      status.textContent =
        state.status === "draw"
          ? t("draw")
          : state.status === "won"
            ? t(state.reason === "territory" ? "territoryWin" : "lineWin", {
                side: state.winner === 1 ? "X" : "O",
              })
            : engineError
              ? t("engineError")
              : thinking
                ? t("thinking")
                : t("turn", { side: state.turn === 1 ? "X" : "O" });
      if (online.playing && online.status) status.textContent = online.status;
      status.dataset.thinking = String(thinking);
      if (!resultLayer.hidden) renderOutcome(resultLayer.dataset.mark);
      thinkingIndicator.toggleAttribute(
        "data-active",
        thinking &&
          !setupOpen &&
          !paused &&
          !engineError &&
          state.status === "playing",
      );
      if (thinking)
        thinkingIndicator.dataset.side = state.turn === 1 ? "x" : "o";
      target.textContent =
        state.status !== "playing"
          ? ""
          : state.target === -1
            ? t("free")
            : t("target", { region: state.target + 1 });
      error.hidden = !engineError;
      errorText.textContent = t("engineError");
      undo.disabled =
        state.path.length <=
        (options.mode === "ai" && options.human === -1 ? 1 : 0);
      summary.textContent = t("rules");
      rulesText.textContent = t("shortRules");
      chainRules.textContent = t("shortChain");
      chainRules.hidden = !options.chain;
      saveError.hidden = setupOpen || !failed;
      saveError.textContent = t("saveError");
      board.setAttribute("aria-label", t("board"));
      board.setAttribute("aria-busy", String(thinking));
      const legal = new Set(R.legal(state));
      regions.forEach(({ el, owner }, r) => {
        el.dataset.owner = state.regions[r];
        el.classList.toggle(
          "is-active",
          state.status === "playing" &&
            !state.regions[r] &&
            (state.target === -1 || state.target === r),
        );
        const mark =
          state.regions[r] === 1
            ? "X"
            : state.regions[r] === -1
              ? "O"
              : state.regions[r] === 2
                ? "—"
                : "";
        if (owner.dataset.mark !== mark) {
          paintMark(owner, mark);
          owner.dataset.mark = mark;
        }
      });
      cells.forEach((el, p) => {
        const mark =
          state.board[p] === 1 ? "X" : state.board[p] === -1 ? "O" : "";
        if (el.dataset.mark !== mark) {
          paintMark(el, mark);
          el.dataset.mark = mark;
        }
        el.dataset.side = state.board[p];
        el.classList.toggle(
          "is-last",
          state.path.at(-1) === p && !!state.board[p],
        );
        el.setAttribute(
          "aria-disabled",
          String(!legal.has(p) || thinking || !playable()),
        );
        el.setAttribute(
          "aria-label",
          t("cell", {
            region: Math.floor(p / 9) + 1,
            cell: (p % 9) + 1,
            mark: mark || t("empty"),
          }),
        );
        el.tabIndex = focus === p ? 0 : -1;
      });
      root.dataset.status = state.status;
      renderPreview();
    }
    function renderPreview() {
      const canPreview =
        playable() &&
        !thinking &&
        !engineError &&
        (options.mode === "local" || state.turn === options.human);
      const next =
        canPreview && previewCell >= 0
          ? R.move(state, previewCell, false)
          : null;
      const playing = next?.status === "playing";
      regions.forEach(({ el }, r) => {
        el.classList.toggle(
          "is-preview",
          !previewTimer &&
            !!playing &&
            !next.regions[r] &&
            (next.target === -1 || next.target === r),
        );
      });
      board.dataset.preview = playing
        ? next.target === -1
          ? "free"
          : String(next.target)
        : "";
      previewNote.textContent = !next
        ? ""
        : !playing
          ? t("previewEnd")
          : next.target === -1
            ? t("previewFree")
            : t("previewTarget", { region: next.target + 1 });
    }
    document.addEventListener("worktime:languagechange", render, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          cancel();
          render();
        } else if (setupOpen) warm();
        else advanceTurn();
      },
      { signal },
    );
    signal.addEventListener("abort", cancel, { once: true });
    matchHistory = G.createCompletionHistory({
      root,
      host: catalog.historyHost,
      playbackHost: controls,
      kind: "match",
      signal,
      records: () => matchSave.matchHistory ?? [],
      title: (record, date) =>
        G.matchRecordTitle("game-ultimate-ttt", record, date),
      onStart(record) {
        online.stop();
        replaySnapshot = {
          options,
          state,
          active,
          setupOpen,
          focus,
          resultHidden: resultLayer.hidden,
        };
        cancel();
        options = { ...record.config, path: [] };
        active = true;
        setupOpen = false;
        resultLayer.hidden = true;
      },
      onFrame(path) {
        state = R.replay(path, options.chain);
        render();
      },
      onExit() {
        online.refresh();
        ({ options, state, active, setupOpen, focus } = replaySnapshot);
        resultLayer.hidden = replaySnapshot.resultHidden;
        replaySnapshot = null;
        render();
        if (!setupOpen) advanceTurn();
      },
    });
    if (active) persist();
    render();
    if (setupOpen) warm();
    else advanceTurn();
    return {
      pause() {
        matchHistory.pause();
        paused = true;
        online.stop();
        cancel();
        render();
      },
      resume() {
        paused = false;
        online.refresh();
        render();
        if (setupOpen) warm();
        else advanceTurn();
      },
      resize({ width, height }) {
        root.dataset.compact = String(width < 800);
        root.style.setProperty(
          "--uttt-size",
          Math.max(
            180,
            Math.min(
              720,
              width < 800 ? width - 16 : width - 300,
              width < 800 ? Infinity : height - 30,
            ),
          ) + "px",
        );
      },
      dispose() {
        online.dispose();
        matchHistory.dispose();
        disposed = true;
        cancel();
        root.remove();
      },
    };
  },
});
