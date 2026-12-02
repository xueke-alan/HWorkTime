"use strict";
WorkTimeApp.games.register({
  id: "game-memory",
  nameKey: "games.memory.name",
  descriptionKey: "games.memory.description",
  icon: "game-memory",
  create({ container, signal }) {
    const rules = WorkTimeApp.games.memoryRules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session(),
      key = archive.keys["game-memory"];
    const t = (id, args) => WorkTimeApp.i18n.t("games.memory." + id, args);
    const common = (id) => WorkTimeApp.i18n.t("games.jump." + id);
    const symbols = {
      nature: [
        "🌿",
        "☀️",
        "🌙",
        "🌷",
        "🍄",
        "🦋",
        "🌵",
        "❄️",
        "🐚",
        "🌈",
        "🍁",
        "🌊",
        "🌲",
        "⚡",
        "🪨",
        "🔥",
        "🪶",
        "⛄",
      ],
      fruit: [
        "🍒",
        "🍋",
        "🍐",
        "🍇",
        "🍉",
        "🍎",
        "🍊",
        "🍌",
        "🍍",
        "🥝",
        "🍑",
        "🍓",
        "🥭",
        "🥥",
        "🫐",
        "🍈",
        "🍅",
        "🫒",
      ],
      geometry: [
        "●",
        "▲",
        "■",
        "◆",
        "★",
        "♥",
        "✚",
        "⬟",
        "➜",
        "∞",
        "☰",
        "◐",
        "☾",
        "⌛",
        "≈",
        "∠",
        "⊥",
        "⊗",
      ],
    };
    let saved,
      lastSave = null,
      failed = false;
    try {
      lastSave = storage.getItem(key);
      if (lastSave !== null)
        saved = archive.normalize("game-memory", JSON.parse(lastSave));
    } catch {
      failed = true;
    }
    const kitchen = WorkTimeApp.services.emojiKitchen;
    let state =
      saved?.state ??
      rules.create(undefined, undefined, undefined, Math.random, true);
    let needsArtwork = !saved;
    let artworkStatus = "";
    let artworkTask;
    const illustrations = new Map();
    const best = saved?.best ?? {};
    let paused = state.phase === "playing",
      suspended = false,
      disposed = false;
    let stamp = null,
      timer = null,
      pending = null,
      focusIndex = 0;
    const now = () => Math.floor(performance.now());
    const listen = (el, event, fn) =>
      el.addEventListener(event, fn, { signal });
    function node(parent, tag, className = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = className;
      parent.append(el);
      return el;
    }
    function button(parent, action) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      listen(el, "click", () => {
        if (!disposed && !suspended && !prompt.isOpen()) action(el);
      });
      return el;
    }
    container.classList.add("game-content-memory");
    const root = node(container, "section", "game-session game-memory");
    const table = node(root, "div", "memory-table");
    const board = node(table, "div", "memory-board");
    let faces = [];
    WorkTimeApp.ui.native.setGroup(board);
    const pauseLayer = node(table, "div", "memory-cover");
    pauseLayer.hidden = true;
    const paintPause = WorkTimeApp.games.createPauseCover(pauseLayer, signal);
    const panel = node(root, "aside", "memory-panel");
    const settings = node(panel, "div", "memory-settings");
    function choices(label, ids, field) {
      const group = node(settings, "fieldset");
      const legend = node(group, "legend");
      const buttons = ids.map((id) => {
        const el = button(group, (trigger) => {
          if (state[field] === id) return;
          changeGame({ ...state, [field]: id }, trigger);
        });
        return { id, el };
      });
      return () => {
        legend.textContent = t(label);
        for (const { id, el } of buttons) {
          el.textContent = t(id);
          el.setAttribute("aria-pressed", String(state[field] === id));
        }
      };
    }
    const modeChoices = choices("mode", rules.modes, "mode");
    const levelChoices = choices(
      "difficulty",
      Object.keys(rules.levels),
      "level",
    );
    const stats = node(panel, "div", "memory-stats");
    const meters = Object.fromEntries(
      ["pairs", "attempts", "time", "record"].map((name) => {
        const el = node(stats, "div", "game-stat");
        return [name, { label: node(el, "span"), value: node(el, "strong") }];
      }),
    );
    const stock = node(stats, "div", "memory-stock");
    const controls = node(panel, "div", "memory-actions");
    const pause = button(controls, () => {
      if (state.phase !== "playing") return;
      settle();
      paused = !paused && state.phase === "playing";
      save();
      render();
      if (!paused && state.phase === "playing")
        board.children[focusIndex].focus();
    });
    const restart = button(controls, (trigger) => changeGame(state, trigger));
    const hint = node(panel, "p", "memory-hint");
    const result = node(panel, "div", "memory-result");
    const resultView = WorkTimeApp.ui.mountSessionCover(
      result,
      "memory",
      signal,
      () => {
        if (!suspended && !disposed) newGame(state);
      },
    );
    const warning = node(panel, "p", "memory-warning");
    const retryArt = button(panel, () => prepareArtwork());
    warning.setAttribute("role", "status");
    const status = node(panel, "div", "game-sr-only");
    status.setAttribute("role", "status");
    const prompt = WorkTimeApp.games.createRestartPrompt({
      host: table,
      signal,
      onOpen() {
        settle();
        stop();
        save();
        board.dataset.frozen = "true";
      },
      onCancel() {
        pending = null;
        render();
      },
      onConfirm() {
        newGame(pending);
        pending = null;
      },
    });
    function save() {
      if (needsArtwork) return;
      try {
        let text = JSON.stringify({ version: 1, state, best });
        if (text === lastSave) return;
        const current = storage.getItem(key);
        if (current !== null && current !== lastSave) {
          const other = archive.normalize("game-memory", JSON.parse(current));
          for (const [id, record] of Object.entries(other.best))
            rules.remember(best, id, record);
          text = JSON.stringify({ version: 1, state, best });
        }
        storage.setItem(key, text);
        lastSave = text;
        failed = false;
      } catch {
        failed = true;
      }
    }
    function changeGame(config, trigger) {
      if (state.phase === "playing") {
        pending = { mode: config.mode, level: config.level };
        prompt.open(trigger);
      } else newGame(config);
    }
    function newGame(config) {
      stop();
      artworkTask?.abort();
      illustrations.clear();
      state = rules.create(
        config.mode,
        config.level,
        state.theme,
        Math.random,
        true,
      );
      needsArtwork = state.mode !== "rainbow";
      artworkStatus = "";
      paused = false;
      focusIndex = 0;
      status.textContent = "";
      buildBoard();
      if (needsArtwork) prepareArtwork();
      save();
      render();
      board.children[0].focus({ preventScroll: true });
    }
    function loadPicture(url, cancel) {
      return new Promise((resolve, reject) => {
        const image = new Image();
        const abort = () => {
          image.removeAttribute("src");
          finish(new Error("Picture load cancelled"));
        };
        function finish(error) {
          image.onload = image.onerror = null;
          cancel.removeEventListener("abort", abort);
          if (error) reject(error);
          else resolve(image);
        }
        if (cancel.aborted) return abort();
        cancel.addEventListener("abort", abort, { once: true });
        image.onload = () => finish();
        image.onerror = () => finish(new Error("Picture unavailable"));
        image.src = url;
      });
    }
    async function prepareArtwork() {
      artworkTask?.abort();
      const job = new AbortController();
      artworkTask = job;
      const cancel = job.signal;
      artworkStatus = "artLoading";
      render();
      try {
        let items;
        if (needsArtwork) {
          const draw = await kitchen.sample(rules.levels[state.level].pairs);
          if (cancel.aborted) return;
          if (!draw.complete) throw Error("Insufficient distinct artwork");
          items = draw.items;
          state.artwork = items.map((item) => item.id);
          needsArtwork = false;
          save();
        } else {
          items = await Promise.all(
            state.artwork.map((id) => kitchen.describe(id)),
          );
        }
        let next = 0;
        async function worker() {
          while (!cancel.aborted && next < items.length) {
            const item = items[next++];
            if (illustrations.has(item.id)) continue;
            const image = await loadPicture(item.url, cancel);
            if (!cancel.aborted)
              illustrations.set(item.id, {
                image,
                label: item.emoji.join(" + "),
              });
          }
        }
        await Promise.all(
          Array.from({ length: Math.min(4, items.length) }, worker),
        );
        if (cancel.aborted) return;
        artworkStatus = "";
      } catch {
        if (cancel.aborted) return;
        job.abort();
        artworkStatus = "artFailed";
      }
      render();
    }
    function buildBoard() {
      board.replaceChildren();
      faces = [];
      root.dataset.theme = state.theme;
      const { columns } = rules.levels[state.level];
      board.style.setProperty("--columns", columns);
      board.style.setProperty("--rows", state.deck.length / columns);
      for (const i of state.deck.keys()) {
        const tile = node(board, "button", "memory-card");
        tile.type = "button";
        tile.dataset.index = i;
        const inner = node(tile, "span", "memory-card-inner");
        inner.setAttribute("aria-hidden", "true");
        node(inner, "span", "memory-back");
        const front = node(inner, "span", "memory-face");
        faces.push(front);
        const mix =
          !rules.isRelay(state.mode) && rules.fusionFace(state.deck[i]);
        if (needsArtwork || state.artwork) {
          const canvas = node(front, "canvas", "memory-illustration");
          canvas.width = canvas.height = 128;
        } else if (mix) {
          front.classList.add("memory-fusion");
          front.style.setProperty("--mix-body", mix.body * 20 + "%");
          front.style.setProperty(
            "--mix-expression",
            mix.expression * 20 + "%",
          );
        }
      }
    }
    function clock(milliseconds, round = Math.floor) {
      const seconds = round(milliseconds / 1000);
      return (
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
      );
    }
    function paintTime() {
      const limit = rules.levels[state.level].limit;
      const value =
        state.mode === "challenge"
          ? clock(limit - state.elapsed, Math.ceil)
          : clock(state.elapsed);
      if (meters.time.value.textContent !== value)
        meters.time.value.textContent = value;
    }
    function stop() {
      clearTimeout(timer);
      timer = stamp = null;
    }
    function settle() {
      if (stamp === null) return false;
      const next = now();
      const revealing = !!state.reveal,
        incoming = state.incoming?.length,
        phase = state.phase;
      rules.advance(state, Math.max(0, next - stamp));
      stamp = next;
      if (
        revealing !== !!state.reveal ||
        incoming !== state.incoming?.length ||
        phase !== state.phase
      ) {
        rules.recordWin(state, best);
        save();
        return true;
      }
      return false;
    }
    function schedule() {
      clearTimeout(timer);
      if (
        paused ||
        artworkStatus ||
        suspended ||
        disposed ||
        document.hidden ||
        signal.aborted ||
        prompt.isOpen() ||
        state.phase !== "playing"
      ) {
        stop();
        return;
      }
      stamp ??= now();
      const delay = Math.min(
        1000 - (state.elapsed % 1000),
        state.reveal || 1000,
      );
      timer = setTimeout(() => {
        if (settle()) {
          render();
          if (state.phase !== "playing") resultView.focus("again");
        } else {
          paintTime();
          schedule();
        }
      }, delay);
    }
    function render() {
      if (disposed || signal.aborted) return;
      const finished = ["won", "lost"].includes(state.phase);
      modeChoices();
      levelChoices();
      const relay = rules.isRelay(state.mode);
      const total = rules.goal(state.mode, state.level);
      const record = best[state.mode + "." + state.level];
      for (const [name, meter] of Object.entries(meters))
        meter.label.textContent = t(name);
      if (state.mode === "challenge")
        meters.time.label.textContent = t("remaining");
      meters.pairs.value.textContent = state.matched.length + " / " + total;
      stock.hidden = !relay;
      if (relay) stock.textContent = t("stock", { n: rules.reserve(state) });
      meters.attempts.value.textContent = state.attempts;
      meters.record.value.textContent = !record
        ? "—"
        : state.mode === "challenge"
          ? clock(record.elapsed)
          : t("count", { n: record.attempts });
      paintTime();
      hint.textContent = relay
        ? t(state.mode + "Hint") + " " + t("hint")
        : t("hint");
      board.inert =
        !!artworkStatus || paused || suspended || finished || prompt.isOpen();
      board.setAttribute("aria-label", t("name"));
      board.classList.toggle("memory-concealed", paused || suspended);
      board.dataset.frozen = String(paused || suspended || prompt.isOpen());
      const clearing =
        relay &&
        state.open.length === 2 &&
        rules.face(state, state.open[0]) === rules.face(state, state.open[1]);
      const moveFocus =
        board.children[focusIndex] === document.activeElement &&
        state.deck[focusIndex] === null;
      if (focusIndex < 0 || state.deck[focusIndex] === null)
        focusIndex = state.deck.findIndex((id) => id !== null);
      for (const [i, tile] of Array.from(board.children).entries()) {
        const empty = state.deck[i] === null;
        const matched = !relay && state.matched.includes(state.deck[i]);
        const up = matched || state.open.includes(i);
        const picture = rules.face(state, i);
        const set =
          relay && !empty
            ? 1 + Math.floor(state.deck[i] / state.deck.length)
            : 0;
        tile.dataset.set = String(set);
        tile.dataset.empty = String(empty);
        tile.disabled = empty;
        const rainbow =
          state.mode === "rainbow" && !empty
            ? rules.rainbowFaces[picture]
            : null;
        const kitchenFace = needsArtwork || !!state.artwork;
        const artworkId = !empty && state.artwork?.[picture];
        const art = illustrations.get(artworkId);
        const mix = !kitchenFace && !relay && rules.fusionFace(picture);
        const symbol =
          empty || mix || kitchenFace
            ? ""
            : rainbow
              ? rainbow.word
              : symbols[state.theme][picture];
        if (rainbow) faces[i].dataset.ink = String(rainbow.ink);
        else delete faces[i].dataset.ink;
        if (kitchenFace) {
          const canvas = faces[i].children[0];
          const id = art ? artworkId : "";
          if (canvas.dataset.art !== id) {
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, 128, 128);
            if (art) ctx.drawImage(art.image, 0, 0, 128, 128);
            canvas.dataset.art = id;
          }
        } else if (faces[i].textContent !== symbol)
          faces[i].textContent = symbol;
        const motion =
          clearing && up ? "clear" : state.incoming?.includes(i) ? "deal" : "";
        if (tile.dataset.motion !== motion) {
          tile.style.setProperty(
            "--memory-motion-duration",
            (motion === "deal" ? rules.dealTime : rules.clearTime) + "ms",
          );
          tile.style.setProperty(
            "--memory-motion-delay",
            (motion
              ? state.reveal -
                (motion === "deal" ? rules.dealTime : rules.clearTime)
              : 0) + "ms",
          );
          tile.dataset.motion = motion;
        }
        tile.dataset.up = String(up);
        tile.dataset.matched = String(matched);
        tile.tabIndex = i === focusIndex ? 0 : -1;
        tile.setAttribute(
          "aria-disabled",
          String(empty || up || !!state.reveal || board.inert),
        );
        const label = set
          ? t("setCard", { n: i + 1, set })
          : t("card", { n: i + 1 });
        tile.setAttribute(
          "aria-label",
          up && !paused && !suspended
            ? [
                label,
                rainbow
                  ? t("rainbowFace", {
                      word: rainbow.word,
                      ink: t("ink" + rainbow.ink),
                    })
                  : kitchenFace
                    ? (art?.label ?? "")
                    : mix
                      ? t("fusionFace", {
                          body: t("mixBody" + mix.body),
                          expression: t("mixExpression" + mix.expression),
                        })
                      : t(state.theme + picture),
                ...(matched ? [t("matched")] : []),
              ].join(" · ")
            : label,
        );
      }
      if (moveFocus && focusIndex >= 0 && !board.inert)
        board.children[focusIndex].focus({ preventScroll: true });
      paintPause(paused, common("paused"));
      pauseLayer.hidden = !paused;
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = !!artworkStatus || state.phase !== "playing";
      restart.textContent = common("restart");
      restart.hidden = finished;
      result.hidden = !finished;
      if (finished) {
        resultView.display({
          title: t(state.phase),
          detail: t("summary", {
            n: state.attempts,
            time: clock(state.elapsed),
          }),
          actions: [{ id: "again", label: common("again") }],
          confirming: false,
        });
      }
      warning.hidden = !artworkStatus && !failed;
      warning.textContent = artworkStatus
        ? t(artworkStatus)
        : failed
          ? t("saveFailed")
          : "";
      retryArt.hidden = artworkStatus !== "artFailed";
      retryArt.textContent = t("artRetry");
      schedule();
    }
    listen(board, "click", (event) => {
      const tile = event.target.closest(".memory-card");
      if (
        !tile ||
        artworkStatus ||
        paused ||
        suspended ||
        disposed ||
        document.hidden ||
        prompt.isOpen()
      )
        return;
      const index = Number(tile.dataset.index);
      settle();
      if (rules.flip(state, index)) {
        focusIndex = index;
        const relayMatch =
          rules.isRelay(state.mode) &&
          state.open.length === 2 &&
          rules.face(state, state.open[0]) === rules.face(state, index);
        status.textContent = (
          rules.isRelay(state.mode)
            ? relayMatch
            : state.matched.includes(state.deck[index])
        )
          ? t("matched") +
            " · " +
            (state.matched.length + Number(relayMatch)) +
            "/" +
            rules.goal(state.mode, state.level)
          : state.reveal
            ? t(state.mode === "rainbow" ? "rainbowMiss" : "miss")
            : "";
        rules.recordWin(state, best);
        save();
      } else if (state.phase === "lost") save();
      render();
      if (state.phase === "won" || state.phase === "lost")
        resultView.focus("again");
    });
    listen(board, "keydown", (event) => {
      const columns = rules.levels[state.level].columns;
      const i = Number(event.target.dataset.index);
      if (!Number.isInteger(i)) return;
      const step = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -columns,
        ArrowDown: columns,
        Home: 1,
        End: -1,
      }[event.key];
      if (!step) return;
      event.preventDefault();
      let target =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? state.deck.length - 1
            : i + step;
      while (board.children[target]) {
        if (
          (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
          Math.floor(i / columns) !== Math.floor(target / columns)
        )
          break;
        if (state.deck[target] === null) {
          target += step;
          continue;
        }
        board.children[focusIndex].tabIndex = -1;
        focusIndex = target;
        board.children[target].tabIndex = 0;
        board.children[target].focus();
        break;
      }
    });
    function park() {
      settle();
      stop();
      if (state.phase === "playing") paused = true;
      if (state.phase !== "ready") save();
      render();
    }
    listen(document, "worktime:languagechange", () => {
      const phase = state.phase;
      settle();
      if (phase !== state.phase) save();
      render();
    });
    listen(document, "visibilitychange", () => {
      if (document.hidden) park();
    });
    listen(window, "blur", park);
    listen(window, "pagehide", park);
    buildBoard();
    signal.addEventListener("abort", () => artworkTask?.abort(), {
      once: true,
    });
    if (needsArtwork || state.artwork) prepareArtwork();
    render();
    return {
      pause() {
        suspended = true;
        park();
      },
      resume() {
        suspended = false;
        render();
      },
      dispose() {
        disposed = true;
        artworkTask?.abort();
        illustrations.clear();
        settle();
        stop();
        if (state.phase !== "ready") save();
        root.remove();
        container.classList.remove("game-content-memory");
      },
    };
  },
});
