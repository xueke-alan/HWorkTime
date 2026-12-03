"use strict";
WorkTimeApp.games.register({
  id: "game-tetris",
  nameKey: "games.tetris.name",
  descriptionKey: "games.tetris.description",
  icon: "game-tetris",
  create({ container, signal }) {
    const games = WorkTimeApp.games,
      rules = games.tetrisRules;
    const gameId = "game-tetris";
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const key = archive.keys[gameId];
    const pendingAchievements = new Set();
    let announcedTiers = [],
      achievementTimer;
    function recordAchievements(score) {
      const before = pendingAchievements.size;
      for (const tier of archive.earnedAchievements(gameId, [score]))
        pendingAchievements.add(tier);
      return pendingAchievements.size !== before;
    }
    const t = (id, params) => WorkTimeApp.i18n.t("games.tetris." + id, params);
    const common = (id) => WorkTimeApp.i18n.t("games.snake." + id);
    const demoText = (id) => WorkTimeApp.i18n.t("games.puzzle." + id);
    let demo = false,
      playerState = null,
      aiBest = 0;
    let search = null,
      moves = [],
      nextMove = 0;
    let state = null,
      best = 0,
      paused = false,
      suspended = false,
      disposed = false;
    let frame = null,
      backgroundTimer = null,
      last = 0,
      lastSaved = 0,
      saveFailed = false;
    try {
      const saved = rules.restore(JSON.parse(storage.getItem(key)));
      if (saved) {
        ({ state, best } = saved);
        aiBest = saved.aiBest ?? 0;
        paused = state?.status === "playing";
      }
    } catch {
      saveFailed = true;
    }
    function node(tag, cls, parent) {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    const on = (el, event, fn) => el.addEventListener(event, fn, { signal });
    const root = node("section", "game-tetris game-session", container);
    const layout = node("div", "tetris-layout", root);
    const side = node("div", "tetris-sidebar", layout);
    const hud = node("div", "tetris-hud game-hud", side);
    const meters = ["score", "best", "lines", "level"].map((id) => {
      const box = node("div", "game-stat", hud);
      return {
        id,
        label: node("span", "", box),
        value: node("strong", "", box),
      };
    });
    const preview = node("div", "tetris-card", layout);
    const nextLabel = node("span", "", preview);
    const slots = Array.from({ length: 3 }, () => {
      const slot = node("span", "tetris-slot", preview);
      slot.setAttribute("role", "img");
      return slot;
    });
    const board = node("div", "tetris-board", layout);
    board.tabIndex = 0;
    WorkTimeApp.ui.native.setGroup(board);
    const grid = node("div", "tetris-grid", board);
    grid.setAttribute("aria-hidden", "true");
    const tiles = Array.from(
      { length: rules.width * (rules.height - rules.hidden) },
      () => node("span", "", grid),
    );
    const effects = node("div", "tetris-effects", board);
    effects.setAttribute("aria-hidden", "true");
    const fallingRows = new Map();
    const bouncing = new Set();
    function finishBounce(tile) {
      if (bouncing.delete(tile)) tile.classList.remove("tetris-impact");
    }
    on(grid, "animationend", (event) => {
      if (event.animationName === "tetris-impact") finishBounce(event.target);
    });
    function revealRow(row) {
      for (const tile of fallingRows.get(row) || [])
        tile.classList.remove("is-falling");
      fallingRows.delete(row);
    }
    function clearEffects() {
      for (const tile of bouncing) finishBounce(tile);
      for (const row of fallingRows.keys()) revealRow(row);
      effects.replaceChildren();
    }
    on(effects, "animationend", (event) => {
      if (event.target.parentElement !== effects) return;
      if (
        event.pseudoElement &&
        event.target.classList.contains("tetris-sweep")
      )
        return;
      revealRow(event.target);
      event.target.remove();
    });
    function bounce(landed) {
      for (const [x, y] of landed) {
        if (y < rules.hidden) continue;
        const tile = tiles[(y - rules.hidden) * rules.width + x];
        bouncing.add(tile);
        tile.classList.add("tetris-impact");
      }
    }
    function showLock({ type, landed, rows, dropDistance, lockedBoard }) {
      if (!playing()) return;
      // A new clear changes row coordinates. Other locks can finish their effects independently.
      if (rows.length) clearEffects();
      function mark(kind, x, y, width = 1, height = 1) {
        const el = node("span", "tetris-" + kind, effects);
        el.dataset.piece = type;
        el.style.gridColumn = x + 1 + " / span " + width;
        el.style.gridRow = y - rules.hidden + 1 + " / span " + height;
        return el;
      }
      if (dropDistance) {
        // Each occupied column leaves one trail behind its topmost cell.
        const tops = new Map();
        for (const [x, y] of landed) tops.set(x, Math.min(tops.get(x) ?? y, y));
        for (const [x, top] of tops) {
          const from = Math.max(rules.hidden, top - dropDistance);
          if (top > from) mark("trail", x, from, 1, top - from);
        }
      }
      if (!rows.length) {
        if (dropDistance > 0) bounce(landed);
        return;
      }
      // Render from the just-locked board while input uses the compacted board.
      let fall = 0;
      for (let y = rows.at(-1); y >= 0; y--) {
        const cleared = rows.includes(y);
        const targetY = cleared ? y : y + fall;
        if (cleared) fall++;
        if (targetY < rules.hidden || !lockedBoard[y].some(Boolean)) continue;
        const row = mark(cleared ? "sweep" : "fall", 0, targetY, rules.width);
        if (cleared) row.dataset.lines = String(rows.length);
        const covered = [];
        for (const [x, piece] of lockedBoard[y].entries()) {
          if (!piece) continue;
          const cell = node("span", "tetris-tile", row);
          cell.dataset.piece = piece;
          cell.style.gridColumn = String(x + 1);
          if (cleared) {
            cell.style.setProperty(
              "--ripple-delay",
              20 + (rules.width - 1 - x) * 16 + "ms",
            );
          } else {
            const tile = tiles[(targetY - rules.hidden) * rules.width + x];
            tile.classList.add("is-falling");
            covered.push(tile);
          }
        }
        if (!cleared) {
          row.style.setProperty("--fall-from", -100 * fall + "%");
          fallingRows.set(row, covered);
        }
      }
    }
    const cover = node("div", "tetris-cover", board);
    const paintPause = games.createPauseCover(cover, signal);
    const coverView = WorkTimeApp.ui.mountSessionCover(
      cover,
      "tetris",
      signal,
      start,
    );
    const controls = node("div", "tetris-controls game-controls", side);
    function button(parent, id) {
      const el = node("button", "game-button", parent);
      el.type = "button";
      el.dataset.tetrisAction = id;
      return el;
    }
    const pause = button(controls, "pause"),
      restart = button(controls, "restart");
    for (const el of [pause, restart]) el.classList.add("game-icon-button");
    restart.append(games.createIcon("restart-alt"));
    pause.append(games.createIcon("pause"));
    on(pause, "click", togglePause);
    const ai = button(side, "ai");
    ai.classList.add("tetris-ai");
    const aiPrompt = games.createRestartPrompt({
      host: board,
      signal,
      onOpen: pausePlayer,
      labels: () => ({
        title: demoText(demo ? "aiStopHint" : "aiConfirmHint"),
        cancel: WorkTimeApp.i18n.t("games.restartCancel"),
        accept: demoText(demo ? "aiStop" : "aiStart"),
      }),
      onConfirm() {
        if (!demo) {
          playerState = state;
          demo = true;
          start();
        } else {
          cancelClock();
          demo = false;
          state = playerState;
          playerState = null;
          paused = state?.status === "playing";
          save();
          render();
          ai.focus({ preventScroll: true });
        }
      },
    });
    on(ai, "click", () => aiPrompt.open(ai));
    const prompt = games.createRestartPrompt({
      host: board,
      signal,
      onOpen: pausePlayer,
      onConfirm: start,
    });
    on(restart, "click", () => prompt.open(restart));
    const help = games.createHelp({
      root,
      controls,
      signal,
      text: () => t("help"),
      onChange(open) {
        if (open) pausePlayer();
      },
    });
    const warning = node("p", "tetris-warning", root);
    warning.setAttribute("role", "status");
    const achievementNotice = node(
      "p",
      "tetris-warning tetris-achievement",
      root,
    );
    achievementNotice.setAttribute("role", "status");
    function paintAchievements() {
      const translate = WorkTimeApp.i18n.t;
      achievementNotice.textContent = announcedTiers
        .map((tier) =>
          translate("games.achievements.justUnlocked", {
            trophy: translate("games.achievements." + tier),
          }),
        )
        .join(" · ");
    }
    // Insertion order gives the most recently pressed horizontal direction priority.
    const held = new Map();
    const repeatTimers = new Map();
    const axisOf = (action) => (action === "soft" ? "down" : "across");
    function activeAction(axis) {
      let active;
      for (const action of held.values())
        if (axisOf(action) === axis) active = action;
      return active;
    }
    function changeRepeat(axis, before) {
      const action = activeAction(axis);
      if (action === before) return;
      clearTimeout(repeatTimers.get(axis));
      repeatTimers.delete(axis);
      if (!action) return;
      function pulse(delay) {
        input(action);
        if (playing() && activeAction(axis) === action)
          repeatTimers.set(
            axis,
            setTimeout(() => pulse(45), delay),
          );
      }
      pulse(action === "soft" ? 45 : 150);
    }
    function press(source, action) {
      if (demo || !playing() || held.has(source)) return;
      const axis = axisOf(action),
        before = activeAction(axis);
      held.set(source, action);
      changeRepeat(axis, before);
    }
    function release(source) {
      if (!held.has(source)) return;
      const axis = axisOf(held.get(source)),
        before = activeAction(axis);
      held.delete(source);
      changeRepeat(axis, before);
    }
    let gesture = null;
    function endGesture() {
      if (!gesture) return;
      const { id, timer } = gesture;
      gesture = null;
      clearTimeout(timer);
      release(id);
      if (board.hasPointerCapture(id)) board.releasePointerCapture(id);
    }
    function pointerDown(event) {
      if (
        demo ||
        !playing() ||
        event.target.closest("button") ||
        ![0, 2].includes(event.button)
      )
        return;
      event.preventDefault();
      board.focus({ preventScroll: true });
      if (event.button === 2) {
        input("right");
        return;
      }
      if (gesture) return;
      board.setPointerCapture(event.pointerId);
      gesture = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        dropping: false,
        timer: setTimeout(() => {
          gesture.dropping = true;
          press(event.pointerId, "soft");
        }, 200),
      };
    }
    on(board, "pointerdown", pointerDown);
    on(board, "pointermove", (event) => {
      // Additional mouse button presses and releases arrive as pointermove.
      if (event.pointerType === "mouse") {
        if (event.button === 0 && !(event.buttons & 1)) pointerUp(event);
        else if (
          (event.button === 0 && event.buttons & 1) ||
          (event.button === 2 && event.buttons & 2)
        )
          pointerDown(event);
        return;
      }
      if (
        event.pointerType !== "touch" ||
        gesture?.id !== event.pointerId ||
        gesture.dropping
      )
        return;
      if (
        gesture.y - event.clientY >= 22 &&
        gesture.y - event.clientY > Math.abs(gesture.x - event.clientX)
      ) {
        endGesture();
        input("cw");
      }
    });
    function pointerUp(event) {
      if (gesture?.id !== event.pointerId || event.button !== 0) return;
      const { dropping, x } = gesture;
      endGesture();
      if (dropping || !playing()) return;
      if (event.pointerType === "touch") {
        const bounds = board.getBoundingClientRect();
        input(x < bounds.left + bounds.width / 2 ? "left" : "right");
      } else input("left");
    }
    on(board, "pointerup", pointerUp);
    board.addEventListener(
      "wheel",
      (event) => {
        if (
          demo ||
          !playing() ||
          !event.deltaY ||
          event.ctrlKey ||
          event.metaKey
        )
          return;
        event.preventDefault();
        input(event.deltaY < 0 ? "cw" : "ccw");
      },
      { passive: false, signal },
    );
    for (const event of ["pointercancel", "lostpointercapture"])
      on(board, event, (e) => {
        if (gesture?.id === e.pointerId) endGesture();
      });
    on(board, "contextmenu", (event) => {
      if (playing()) event.preventDefault();
    });
    function playing() {
      return (
        state?.status === "playing" &&
        !paused &&
        !suspended &&
        !disposed &&
        !signal.aborted &&
        (demo || !document.hidden)
      );
    }
    function save() {
      const manual = demo ? playerState : state;
      if (demo) aiBest = Math.max(aiBest, state?.score ?? 0);
      if (!manual && !aiBest) return;
      best = Math.max(best, manual?.score ?? 0);
      recordAchievements(best);
      try {
        const unlocked = storage.setItem(
          key,
          JSON.stringify({
            version: 1,
            best,
            state: manual,
            ...(aiBest && { aiBest }),
            ...(pendingAchievements.size && {
              achievements: [...pendingAchievements],
            }),
          }),
        );
        saveFailed = false;
        if (unlocked.length && !signal.aborted && !disposed) {
          announcedTiers = [...new Set([...announcedTiers, ...unlocked])];
          paintAchievements();
          clearTimeout(achievementTimer);
          achievementTimer = setTimeout(() => {
            announcedTiers = [];
            paintAchievements();
          }, 4200);
        }
      } catch {
        saveFailed = true;
      }
      lastSaved = performance.now();
      warning.textContent = saveFailed ? common("saveFailed") : "";
    }
    function unscheduleTick() {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (backgroundTimer !== null) clearTimeout(backgroundTimer);
      backgroundTimer = null;
    }
    function cancelClock() {
      unscheduleTick();
      search = null;
      moves = [];
      nextMove = 0;
      held.clear();
      endGesture();
      for (const timer of repeatTimers.values()) clearTimeout(timer);
      repeatTimers.clear();
      clearEffects();
    }
    function startClock() {
      if (frame !== null || backgroundTimer !== null || !playing()) return;
      last = performance.now();
      if (document.hidden) {
        backgroundTimer = setTimeout(() => {
          backgroundTimer = null;
          tick(performance.now());
        }, 100);
      } else frame = window.requestAnimationFrame(tick);
    }
    function tick(now) {
      frame = null;
      if (!playing()) return;
      if (demo) {
        tickDemo(now);
        startClock();
        return;
      }
      const before = state.piece;
      const changed = rules.advance(
        state,
        Math.min(250, Math.max(0, now - last)),
        Math.random,
        showLock,
      );
      last = now;
      if (changed) {
        if (state.piece !== before || now - lastSaved >= 800) save();
        render();
        if (state.status === "over") {
          cancelClock();
          coverView.focus("start");
        }
      }
      if (playing()) frame = window.requestAnimationFrame(tick);
    }
    function tickDemo(now) {
      if (!moves.length) {
        search ??= games.tetrisAI.search(state);
        const deadline = performance.now() + 4;
        do {
          const part = search.next();
          if (part.done) {
            moves = part.value;
            search = null;
            break;
          }
        } while (performance.now() < deadline);
      }
      if (now < nextMove || !moves.length) return;
      const before = state.board;
      const lines = state.lines;
      rules.act(state, moves.shift(), Math.random, showLock);
      nextMove = now + (state.lines > lines ? 320 : 85);
      if (before !== state.board) save();
      render();
      if (state.status === "over") {
        cancelClock();
        coverView.focus("start");
      }
    }
    function start() {
      if (suspended || disposed || signal.aborted || document.hidden) return;
      cancelClock();
      paintPause.reset();
      state = rules.create();
      paused = false;
      save();
      render();
      board.focus({ preventScroll: true });
      startClock();
    }
    function freeze() {
      if (state?.status === "playing") paused = true;
      cancelClock();
      save();
      render();
    }
    function pausePlayer() {
      if (!demo) freeze();
    }
    function togglePause() {
      if (
        state?.status !== "playing" ||
        suspended ||
        help.isOpen() ||
        aiPrompt.isOpen() ||
        prompt.isOpen() ||
        document.hidden
      )
        return;
      if (!paused) return freeze();
      paused = false;
      render();
      board.focus({ preventScroll: true });
      startClock();
    }
    function input(id) {
      if (demo || !playing()) return;
      const boardBefore = state.board;
      if (!rules.act(state, id, Math.random, showLock, bounce)) return;
      if (state.status === "over") cancelClock();
      if (
        recordAchievements(state.score) ||
        state.board !== boardBefore ||
        performance.now() - lastSaved >= 800
      )
        save();
      render();
      if (state.status === "over") coverView.focus("start");
      else board.focus({ preventScroll: true });
    }
    function paintPreview() {
      nextLabel.textContent = t("next");
      slots.forEach((slot, i) => {
        const type = state?.queue[i] || "";
        if (slot.dataset.piece === type) return;
        slot.dataset.piece = type;
        slot.replaceChildren();
        slot.setAttribute("aria-label", type || "—");
        if (!type) return;
        const shape = node("span", "tetris-shape", slot);
        const coords = rules.cells({ type, turn: 0, x: 0, y: 0 });
        const minY = Math.min(...coords.map(([, y]) => y));
        for (const [x, y] of coords) {
          const cell = node("i", "tetris-tile", shape);
          cell.dataset.piece = type;
          cell.style.gridArea = y - minY + 1 + " / " + (x + 1);
        }
      });
    }
    function describe(el, label) {
      el.setAttribute("aria-label", label);
      el.dataset.hintText = label;
    }
    function render() {
      if (signal.aborted || disposed) return;
      const status = state?.status || "ready";
      root.dataset.status = status;
      root.dataset.paused = String(paused);
      root.dataset.demo = String(demo);
      const values = {
        score: state?.score ?? 0,
        best: Math.max(demo ? aiBest : best, state?.score ?? 0),
        lines: state?.lines ?? 0,
        level: state ? rules.level(state) : 1,
      };
      for (const { id, label, value } of meters) {
        label.textContent =
          id === "best" && demo
            ? demoText("aiBest")
            : id === "score" || id === "best"
              ? common(id)
              : t(id);
        games.paintCounter(value, values[id]);
      }
      paintPreview();
      const colors = state
        ? state.board.slice(rules.hidden).flat()
        : Array(tiles.length).fill(null);
      const ghosts = new Set();
      if (status === "playing") {
        for (const [x, y] of rules.cells(rules.landing(state)))
          ghosts.add((y - rules.hidden) * rules.width + x);
        for (const [x, y] of rules.cells(state.piece)) {
          if (y >= rules.hidden)
            colors[(y - rules.hidden) * rules.width + x] = state.piece.type;
        }
      }
      tiles.forEach((tile, i) => {
        if (!colors[i] && bouncing.size) finishBounce(tile);
        const ghost = ghosts.has(i) && !colors[i];
        const type = colors[i] || (ghost ? state.piece.type : "");
        if (tile.dataset.piece !== type) tile.dataset.piece = type;
        tile.classList.toggle("is-ghost", ghost);
      });
      board.setAttribute("aria-label", t("board"));
      describe(restart, common("restart"));
      ai.textContent = demoText(demo ? "aiStop" : "ai");
      ai.setAttribute("aria-pressed", String(demo));
      describe(pause, common(paused ? "resume" : "pause"));
      games.setIcon(pause, paused ? "play-arrow" : "pause");
      pause.disabled = status !== "playing";
      restart.disabled = status === "ready";
      paintPause(status === "playing" && paused, common("paused"));
      cover.hidden = status === "playing" && !paused;
      if (status !== "playing") {
        const ended = status === "over";
        coverView.display({
          title: t(ended ? "over" : "name"),
          detail: ended ? t("result", values) : t("description"),
          confirming: false,
          actions: [
            { id: "start", label: common(ended ? "restart" : "start") },
          ],
        });
      }
      warning.textContent = saveFailed ? common("saveFailed") : "";
      paintAchievements();
    }
    const keys = {
      ArrowLeft: "left",
      ArrowRight: "right",
      ArrowDown: "soft",
      ArrowUp: "cw",
      KeyW: "cw",
      KeyA: "left",
      KeyS: "soft",
      KeyD: "right",
    };
    on(root, "keydown", (event) => {
      const action = keys[event.code];
      if (
        !action ||
        demo ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        help.isOpen() ||
        prompt.isOpen() ||
        aiPrompt.isOpen() ||
        !playing()
      )
        return;
      event.preventDefault();
      if (event.repeat) return;
      if (action === "cw") input(action);
      else press(event.code, action);
    });
    on(root, "keyup", (event) => release(event.code));
    on(window, "blur", pausePlayer);
    on(root, "focusout", (event) => {
      if (
        playing() &&
        event.relatedTarget &&
        !root.contains(event.relatedTarget)
      )
        pausePlayer();
    });
    on(window, "pagehide", () => {
      if (demo) {
        unscheduleTick();
        save();
      } else freeze();
    });
    on(window, "pageshow", () => {
      if (demo) startClock();
    });
    on(document, "visibilitychange", () => {
      if (demo) {
        unscheduleTick();
        startClock();
      } else if (document.hidden) freeze();
    });
    on(document, "worktime:languagechange", () => {
      render();
      help.refresh();
    });
    on(signal, "abort", () => {
      cancelClock();
      clearTimeout(achievementTimer);
    });
    if (recordAchievements(best)) save();
    render();
    return {
      resize({ height }) {
        root.style.height = height + "px";
      },
      pause() {
        // The game host also sends pause when the document becomes hidden.
        if (demo && document.hidden) return;
        suspended = true;
        if (demo) unscheduleTick();
        else freeze();
      },
      resume() {
        suspended = false;
        if (demo) startClock();
        render();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        cancelClock();
        clearTimeout(achievementTimer);
        save();
        root.remove();
      },
    };
  },
});
