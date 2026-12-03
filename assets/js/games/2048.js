"use strict";
WorkTimeApp.games.register({
  id: "game-2048",
  nameKey: "games.puzzleName",
  descriptionKey: "games.puzzleDescription",
  icon: "game-2048",
  create({ container, signal }) {
    const gameId = "game-2048";
    const archive = WorkTimeApp.services.gameArchive;
    const gameStorage = archive.session();
    const rules = WorkTimeApp.games.rules2048;
    const compat = WorkTimeApp.ui.animationCompat;
    const key = archive.keys[gameId];
    const t = (name) => WorkTimeApp.i18n.t("games.puzzle." + name);
    const pendingAchievements = new Set();
    let winningTrophy = false,
      announcedTiers = [],
      achievementTimer;
    function recordAchievements(values) {
      for (const tier of archive.earnedAchievements(gameId, values))
        pendingAchievements.add(tier);
    }
    function achievementText(tier) {
      const translate = WorkTimeApp.i18n.t;
      return translate("games.achievements.justUnlocked", {
        trophy: translate("games.achievements." + tier),
      });
    }
    let state,
      previous = null,
      best = 0,
      aiBest = 0,
      playerSave = null,
      saveFailed = false,
      elapsed = null,
      savedElapsed = null,
      runningSince = null,
      clockTimer = null;
    let paused = false,
      awaitingResume = false,
      demonstrating = false,
      aiTimer = null,
      aiSteps = 0,
      aiRevision = 0,
      aiRunning = false,
      disposed = false,
      confirming = false,
      confirmationAction = "restart",
      pointer = null,
      moving = false,
      revision = 0,
      animations = [];
    try {
      const saved = rules.restore(JSON.parse(gameStorage.getItem(key)));
      if (saved) {
        ({ state, previous, best, aiBest, elapsed } = saved);
        awaitingResume = true;
        if (!saved.aiDemo) recordAchievements(state.board);
      }
      savedElapsed = elapsed;
      if (saved?.aiDemo) {
        playerSave = { state, previous, best };
        state = saved.aiDemo.state;
        aiSteps = saved.aiDemo.steps;
        demonstrating = true;
        previous = null;
      }
    } catch {
      saveFailed = true;
    }
    state ||= rules.create();
    awaitingResume &&= canResume();
    function canResume() {
      return !rules.won(state) && !rules.lost(state.board);
    }
    function blocked() {
      return paused || awaitingResume || disposed || signal.aborted;
    }
    function node(tag, className, parent) {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      parent?.append(element);
      return element;
    }
    const root = node("section", "game-2048 game-session", container);
    const header = node("div", "puzzle-header game-hud", root);
    const scores = node("div", "puzzle-scores", header);
    const timeBox = node("div", "game-stat puzzle-time", scores);
    const timeLabel = node("span", "", timeBox);
    timeLabel.id = "puzzle-time-label";
    const timeValue = node("strong", "", timeBox);
    timeValue.dataset.puzzleTime = "";
    timeValue.setAttribute("role", "timer");
    timeValue.setAttribute("aria-labelledby", timeLabel.id);
    const scoreBox = node("div", "game-stat", scores);
    const scoreLabel = node("span", "", scoreBox);
    const score = node("strong", "", scoreBox);
    score.dataset.puzzleScore = "";
    const aiBestBox = node("div", "game-stat", scores);
    const aiBestLabel = node("span", "", aiBestBox);
    const aiBestValue = node("strong", "", aiBestBox);
    aiBestValue.dataset.puzzleAiBest = "";
    const bestBox = node("div", "game-stat", scores);
    const bestLabel = node("span", "", bestBox);
    const bestValue = node("strong", "", bestBox);
    bestValue.dataset.puzzleBest = "";
    function button(parent, action, callback, iconName) {
      const element = node("button", "game-button", parent);
      element.type = "button";
      element.dataset.puzzleAction = action;
      if (iconName) element.append(WorkTimeApp.games.createIcon(iconName));
      element.addEventListener(
        "click",
        () => {
          if (!blocked()) callback();
        },
        { signal },
      );
      return element;
    }
    const actions = node("div", "puzzle-actions game-controls", root);
    const ai = button(actions, "ai", () => {
      if (confirming) return;
      stopAI();
      stopMotion();
      clearPointer();
      confirmationAction = demonstrating ? "aiStop" : "ai";
      confirming = true;
      render();
      cancel.focus();
    });
    ai.classList.add("game-icon-button");
    const undo = button(actions, "undo", () => {
      if (demonstrating || confirming || !previous) return;
      stopMotion();
      state = rules.snapshot(previous);
      previous = null;
      save();
      render();
      board.focus({ preventScroll: true });
    });
    const restart = button(actions, "restart", () => {
      stopAI();
      stopMotion();
      confirmationAction = "restart";
      confirming = true;
      render();
      cancel.focus();
    });
    undo.classList.add("game-icon-button");
    restart.classList.add("game-icon-button");
    const confirmation = node("div", "puzzle-confirm", root);
    const confirmText = document.createElement("p");
    confirmText.id = "puzzle-confirm-description";
    const confirmActions = node("div", "puzzle-actions", confirmation);
    const cancel = button(
      confirmActions,
      "cancel",
      () => {
        confirming = false;
        render();
        (confirmationAction !== "restart" ? ai : restart).focus();
        scheduleAI();
      },
      "close",
    );
    node("span", "button-label", cancel);
    const confirm = button(
      confirmActions,
      "confirm",
      () => {
        confirming = false;
        stopAI();
        if (confirmationAction === "aiStop") {
          ({ state, previous, best } = playerSave);
          playerSave = null;
          demonstrating = false;
          aiSteps = 0;
          recordAchievements(state.board);
        } else {
          if (confirmationAction === "ai") {
            if (!demonstrating)
              playerSave = {
                state: rules.snapshot(state),
                previous: previous ? rules.snapshot(previous) : null,
                best,
              };
            demonstrating = true;
            aiSteps = 0;
          } else {
            demonstrating = false;
            elapsed = null;
          }
          state = rules.create();
          previous = null;
          playerSave = demonstrating ? playerSave : null;
        }
        save();
        render();
        board.focus();
        scheduleAI();
      },
      "restart-alt",
    );
    node("span", "button-label", confirm);
    const paintRestartCover = WorkTimeApp.games.createRestartCover({
      cover: confirmation,
      cancel: cancel,
      accept: confirm,
      signal,
      description: confirmText,
      labels: () => ({
        title: t(
          confirmationAction === "aiStop"
            ? "aiStop"
            : confirmationAction === "ai"
              ? "aiStart"
              : "confirmTitle",
        ),
        cancel: t("cancel"),
        accept: t(
          confirmationAction === "aiStop"
            ? "aiStop"
            : confirmationAction === "ai"
              ? "aiStart"
              : "confirm",
        ),
      }),
    });
    const board = node("div", "puzzle-board", root);
    WorkTimeApp.ui.native.setGroup(board);
    const grid = node("div", "puzzle-grid", board);
    grid.setAttribute("role", "table");
    const cells = Array.from({ length: 4 }, () => {
      const row = node("div", "puzzle-row", grid);
      row.setAttribute("role", "row");
      return Array.from({ length: 4 }, () => {
        const cell = node("div", "puzzle-cell", row);
        cell.setAttribute("role", "cell");
        return cell;
      });
    }).flat();
    const layer = node("div", "puzzle-motion", board);
    layer.setAttribute("aria-hidden", "true");
    const overlay = node("div", "puzzle-overlay", board);
    board.append(confirmation);
    const resultView = WorkTimeApp.ui.mountGameResult(overlay, signal);
    function resumePlay() {
      if (!awaitingResume || paused || disposed || signal.aborted) return;
      awaitingResume = false;
      render();
      (confirming ? cancel : board).focus({ preventScroll: true });
      scheduleAI();
    }
    function continueGame() {
      if (confirming || blocked()) return;
      state.continued = true;
      save();
      render();
      board.focus();
    }
    function retryGame() {
      if (confirming || blocked()) return;
      confirmationAction = "restart";
      confirming = true;
      render();
      cancel.focus();
    }
    const status = node("p", "puzzle-status game-sr-only", root);
    status.setAttribute("role", "status");
    const notice = node("div", "game-notice", root);
    const aiNotice = node("p", "puzzle-status", notice);
    aiNotice.setAttribute("role", "status");
    const achievementNotice = node("p", "puzzle-achievement", notice);
    achievementNotice.setAttribute("role", "status");
    const warning = node("p", "puzzle-save-warning", notice);
    warning.setAttribute("role", "status");
    function currentElapsed() {
      return runningSince === null
        ? elapsed
        : elapsed + Math.floor(performance.now() - runningSince);
    }
    function paintTime() {
      const seconds = Math.floor((currentElapsed() ?? 0) / 1000);
      const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
      const text = minutes + ":" + String(seconds % 60).padStart(2, "0");
      if (timeValue.textContent === text) return;
      timeValue.textContent = text;
      timeValue.style.setProperty("--puzzle-time-length", text.length);
    }
    function syncClock() {
      const running =
        elapsed !== null &&
        !demonstrating &&
        !confirming &&
        !blocked() &&
        !document.hidden &&
        canResume();
      if (running && runningSince === null) {
        runningSince = performance.now();
        clockTimer = setInterval(paintTime, 250);
      } else if (!running && runningSince !== null) {
        elapsed = currentElapsed();
        runningSince = null;
        clearInterval(clockTimer);
        clockTimer = null;
      }
      paintTime();
    }
    function saveClock() {
      if (pendingAchievements.size || currentElapsed() !== savedElapsed) save();
    }
    function save() {
      const time = currentElapsed();
      let unlocked = [];
      try {
        unlocked = gameStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            ...(demonstrating ? playerSave : { state, best, previous }),
            aiBest,
            elapsed: time,
            aiDemo: demonstrating ? { state, steps: aiSteps } : null,
            ...(pendingAchievements.size && {
              achievements: [...pendingAchievements],
            }),
          }),
        );
        pendingAchievements.clear();
        savedElapsed = time;
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
      warning.hidden = !saveFailed;
      if (unlocked.length) announceAchievements(unlocked);
    }
    function paintAchievementNotice() {
      const message = announcedTiers.map(achievementText).join(" · ");
      if (achievementNotice.textContent !== message)
        achievementNotice.textContent = message;
    }
    function announceAchievements(tiers) {
      const atWin = !demonstrating && rules.won(state);
      if (atWin && tiers.includes("bronze")) winningTrophy = true;
      const visibleTiers = tiers.filter((tier) => !atWin || tier !== "bronze");
      if (!visibleTiers.length || signal.aborted) return;
      announcedTiers = [...announcedTiers, ...visibleTiers];
      paintAchievementNotice();
      clearTimeout(achievementTimer);
      achievementTimer = setTimeout(() => {
        announcedTiers = [];
        paintAchievementNotice();
      }, 4200);
    }
    function paintTile(element, value) {
      element.textContent = value || "";
      element.dataset.value = value;
      element.dataset.level = value ? Math.min(11, Math.log2(value)) : 0;
      element.classList.toggle("puzzle-long-number", value >= 16384);
    }
    function render() {
      const inputBlocked = blocked();
      timeBox.hidden = demonstrating;
      timeLabel.textContent = t("time");
      syncClock();
      scoreLabel.textContent = t("score");
      bestLabel.textContent = t("best");
      aiBestBox.hidden = !demonstrating;
      aiBestLabel.textContent = t("aiBest");
      const counters = [
        [score, state.score],
        [bestValue, best],
        [aiBestValue, aiBest],
      ];
      const digits = Math.max(
        4,
        String(state.score).length,
        String(best).length,
        demonstrating ? String(aiBest).length : 0,
      );
      const counterSize = Math.min(1.5, 6.5 / digits) + "rem";
      for (const [element, value] of counters) {
        WorkTimeApp.games.paintCounter(element, value);
        element.style.fontSize = counterSize;
      }
      root.dataset.mode = demonstrating ? "ai" : "manual";
      WorkTimeApp.games.setIcon(
        ai,
        demonstrating ? "stop-circle" : "robot-face",
      );
      ai.dataset.hintText = t(demonstrating ? "aiStop" : "ai");
      ai.setAttribute("aria-label", t(demonstrating ? "aiStop" : "ai"));
      ai.setAttribute("aria-pressed", String(demonstrating));
      ai.disabled = inputBlocked || confirming;
      aiNotice.hidden = !demonstrating || awaitingResume;
      aiNotice.textContent = t(
        rules.lost(state.board) ? "aiFinished" : "aiRunning",
      );
      WorkTimeApp.games.setIcon(undo, "undo");
      undo.dataset.hintText = t("undo");
      undo.setAttribute("aria-label", t("undo"));
      WorkTimeApp.games.setIcon(restart, "restart-alt");
      restart.dataset.hintText = t("restart");
      restart.setAttribute("aria-label", t("restart"));
      const aiConfirmation = confirming && confirmationAction !== "restart";
      confirmation.classList.toggle("puzzle-ai-confirm", aiConfirmation);
      confirmText.hidden = !aiConfirmation;
      if (aiConfirmation) {
        confirmText.textContent = t(
          confirmationAction === "ai" ? "aiConfirmHint" : "aiStopHint",
        );
        confirmation.setAttribute("aria-describedby", confirmText.id);
      } else confirmation.removeAttribute("aria-describedby");
      const showingConfirmation = confirming && !awaitingResume;
      confirmation.hidden = !showingConfirmation;
      paintRestartCover(showingConfirmation);
      undo.disabled = inputBlocked || demonstrating || !previous || confirming;
      restart.disabled = inputBlocked || confirming;
      board.tabIndex = inputBlocked ? -1 : 0;
      board.setAttribute("aria-label", t("board"));
      grid.setAttribute("aria-label", t("board"));
      grid.inert = inputBlocked || confirming;
      cells.forEach((cell, index) => {
        paintTile(cell, state.board[index]);
        cell.setAttribute(
          "aria-label",
          state.board[index] ? String(state.board[index]) : t("empty"),
        );
      });
      const won = rules.won(state),
        lost = rules.lost(state.board);
      if (!won) winningTrophy = false;
      overlay.hidden =
        !awaitingResume &&
        (demonstrating || moving || confirming || (!won && !lost));
      overlay.dataset.result = awaitingResume ? "paused" : won ? "won" : "lost";
      const pauseLabel = WorkTimeApp.i18n.t("games.pauseOverlay");
      if (awaitingResume) {
        resultView.update({
          game: "puzzle",
          title: pauseLabel,
          actions: [{ id: "resume", label: t("resume"), run: resumePlay }],
        });
      } else if (!overlay.hidden) {
        const actions = won
          ? [{ id: "continue", label: t("continue"), run: continueGame }]
          : [];
        actions.push({ id: "retry", label: t("restart"), run: retryGame });
        resultView.update({
          game: "puzzle",
          title: t(won ? "won" : "lost"),
          detail:
            won && winningTrophy
              ? t("wonHint") + " · " + achievementText("bronze")
              : t(won ? "wonHint" : "lostHint"),
          actions,
        });
      }
      status.textContent =
        (awaitingResume
          ? pauseLabel
          : t(won ? "won" : lost ? "lost" : "playing")) +
        " · " +
        t("score") +
        " " +
        state.score +
        (won && winningTrophy && !moving
          ? " · " + achievementText("bronze")
          : "");
      paintAchievementNotice();
      warning.hidden = !saveFailed;
      warning.textContent = t("saveFailed");
    }
    function stopMotion() {
      revision++;
      animations.forEach((animation) => animation.cancel());
      animations = [];
      layer.replaceChildren();
      cells.forEach((cell) => cell.classList.remove("puzzle-in-motion"));
      moving = false;
    }
    async function animateTurn(result, duration = 230) {
      if (paused || !board.clientWidth) {
        render();
        return;
      }
      const token = revision;
      moving = true;
      render();
      const bounds = layer.getBoundingClientRect();
      const boxes = cells.map((cell) => cell.getBoundingClientRect());
      result.paths.forEach(({ from, to, value }) => {
        const ghost = node("div", "puzzle-cell puzzle-ghost", layer);
        paintTile(ghost, value);
        Object.assign(ghost.style, {
          left: boxes[from].left - bounds.left + "px",
          top: boxes[from].top - bounds.top + "px",
          width: boxes[from].width + "px",
          height: boxes[from].height + "px",
        });
        animations.push(
          compat.animate(
            ghost,
            [
              { transform: "translate(0, 0)" },
              {
                transform: `translate(${boxes[to].left - boxes[from].left}px, ${boxes[to].top - boxes[from].top}px)`,
              },
            ],
            {
              duration: duration * (130 / 230),
              fill: "both",
              easing: "ease-out",
            },
          ),
        );
      });
      cells.forEach((cell) => cell.classList.add("puzzle-in-motion"));
      await Promise.all(animations.map((animation) => animation.finished));
      if (token !== revision || disposed) return;
      layer.replaceChildren();
      cells.forEach((cell) => cell.classList.remove("puzzle-in-motion"));
      animations = [];
      const merged = result.paths
        .filter((path) => path.merged)
        .map((path) => path.to);
      for (const index of new Set([...merged, result.spawned])) {
        animations.push(
          compat.animate(
            cells[index],
            [
              {
                transform: `scale(${index === result.spawned ? 0.8 : 1.08})`,
                opacity: index === result.spawned ? 0 : 1,
              },
              { transform: "scale(1)", opacity: 1 },
            ],
            { duration: duration * (100 / 230), easing: "ease-out" },
          ),
        );
      }
      await Promise.all(animations.map((animation) => animation.finished));
      if (token !== revision || disposed) return;
      animations = [];
      moving = false;
      render();
    }
    function stopAI() {
      aiRevision++;
      clearTimeout(aiTimer);
      aiTimer = null;
      aiRunning = false;
    }
    function aiInterval() {
      return 100 + 150 * (1 - Math.min(aiSteps / 60, 1)) ** 2;
    }
    function scheduleAI(delay = aiInterval()) {
      if (
        !demonstrating ||
        blocked() ||
        confirming ||
        aiTimer !== null ||
        aiRunning ||
        rules.lost(state.board)
      )
        return;
      const token = aiRevision;
      aiTimer = setTimeout(async () => {
        aiTimer = null;
        if (blocked() || confirming) return;
        aiRunning = true;
        const started = performance.now();
        const interval = aiInterval();
        const direction = rules.chooseMove(state.board);
        if (direction) await play(direction, true, interval * 0.75);
        if (token !== aiRevision) return;
        aiRunning = false;
        scheduleAI(Math.max(0, interval - (performance.now() - started)));
      }, delay);
    }
    function play(direction, automatic = false, duration = 230) {
      if (blocked() || confirming) return;
      if (demonstrating && !automatic) return;
      const result = rules.turn(state, direction);
      if (!result) return;
      stopMotion();
      state = result.state;
      if (demonstrating) {
        aiSteps++;
        if (state.board.some((value) => value >= 2048)) state.continued = true;
        if (state.score > aiBest) {
          aiBest = state.score;
        }
      } else {
        previous = result.previous;
        best = Math.max(best, state.score);
        if (!automatic)
          recordAchievements(
            result.paths
              .filter((path) => path.merged)
              .map((path) => state.board[path.to]),
          );
        elapsed ??= 0;
        syncClock();
      }
      save();
      return animateTurn(result, duration);
    }
    const keys = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
      w: "up",
      s: "down",
      a: "left",
      d: "right",
    };
    const panel = container.closest(".work-main, .game-shell") || container;
    panel.addEventListener(
      "keydown",
      (event) => {
        if (
          blocked() ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.target.closest(
            "input, textarea, select, [contenteditable=true]",
          )
        )
          return;
        const direction = keys[event.key] || keys[event.key.toLowerCase()];
        if (direction) {
          event.preventDefault();
          event.stopPropagation();
          play(direction);
        }
      },
      { signal },
    );
    board.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !event.isPrimary ||
          event.button !== 0 ||
          event.target.closest("button") ||
          blocked() ||
          demonstrating ||
          confirming ||
          rules.won(state) ||
          rules.lost(state.board)
        )
          return;
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
        board.setPointerCapture(event.pointerId);
        board.focus({ preventScroll: true });
      },
      { signal },
    );
    board.addEventListener(
      "pointerup",
      (event) => {
        if (pointer?.id !== event.pointerId) return;
        const dx = event.clientX - pointer.x,
          dy = event.clientY - pointer.y;
        pointer = null;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
        play(
          Math.abs(dx) > Math.abs(dy)
            ? dx > 0
              ? "right"
              : "left"
            : dy > 0
              ? "down"
              : "up",
        );
      },
      { signal },
    );
    const clearPointer = () => {
      const id = pointer?.id;
      pointer = null;
      if (id !== undefined && board.hasPointerCapture(id))
        board.releasePointerCapture(id);
    };
    board.addEventListener("pointercancel", clearPointer, { signal });
    board.addEventListener("lostpointercapture", clearPointer, { signal });
    document.addEventListener("worktime:languagechange", render, { signal });
    window.addEventListener("pagehide", saveClock, { signal });
    signal.addEventListener(
      "abort",
      () => {
        paused = true;
        clearTimeout(achievementTimer);
        stopAI();
        clearPointer();
        stopMotion();
        syncClock();
        saveClock();
      },
      { once: true },
    );
    save();
    render();
    return {
      resize({ width, height }) {
        clearPointer();
        stopMotion();
        root.style.setProperty(
          "--puzzle-size",
          Math.max(180, Math.min(560, width, height - 200)) + "px",
        );
        render();
      },
      pause() {
        paused = true;
        awaitingResume = canResume();
        stopAI();
        clearPointer();
        stopMotion();
        render();
        saveClock();
      },
      resume() {
        paused = false;
        render();
        scheduleAI();
      },
      dispose() {
        disposed = true;
        clearTimeout(achievementTimer);
        stopAI();
        clearPointer();
        stopMotion();
        syncClock();
        saveClock();
        root.remove();
      },
    };
  },
});
