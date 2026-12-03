"use strict";
WorkTimeApp.games.register({
  id: "game-hanzi-search",
  nameKey: "games.hanziSearch.name",
  descriptionKey: "games.hanziSearch.description",
  icon: "game-hanzi-search",
  create({ container, signal }) {
    const { createAttempt, difficulties, levels, resultRemarkTier } =
      WorkTimeApp.games.hanziSearchRules;
    const gameId = "game-hanzi-search";
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const storageKey = archive.keys[gameId];
    const t = (key, values) =>
      WorkTimeApp.i18n.t("games.hanziSearch." + key, values);
    const starsByTier = {
      mocking: 1,
      teasing: 2,
      normal: 3,
      impressed: 4,
      awe: 5,
    };
    let puzzles = [];
    let artwork = new Map();
    let artworkTimer = null;
    let round = 0;
    let stage = 0;
    let stageStartElapsed = 0;
    let mistakes = 0;
    let elapsed = 0;
    let activeSince = null;
    let clockFrame = null;
    let levelTimeFormat;
    let suspended = false;
    let countdownTimer = null;
    let countdownDeadline = null;
    let countdownRemaining = 0;
    let wrongTimer = null;
    let markedCell = null;
    let currentLevel = null;
    let selectedCategory = difficulties[0].id;
    let choosing = true;
    let unlockedTiers = [];
    let resultRemarkKey;
    let resultStars;
    const bestTimes = readBestTimes();
    const pickerId = "hanzi-search-levels";
    const celebration = WorkTimeApp.games.createCelebration(signal);

    function node(parent, tag, className = "") {
      const element = document.createElement(tag);
      element.className = className;
      parent.append(element);
      return element;
    }

    function button(parent, handler, appearance = "hanzi-search-action") {
      const element = node(parent, "button", "game-button " + appearance);
      element.type = "button";
      element.addEventListener("click", handler, { signal });
      return element;
    }

    function pickerButton(parent) {
      const trigger = button(parent, openPicker, "hanzi-search-secondary");
      trigger.dataset.hanziSearchAction = "levels";
      trigger.setAttribute("aria-controls", pickerId);
      return trigger;
    }

    const root = node(container, "section", "game-session hanzi-search");
    const play = node(root, "div", "hanzi-search-view hanzi-search-play");
    play.hidden = true;
    const header = node(play, "header", "hanzi-search-header");
    const prompt = node(header, "div", "hanzi-search-prompt");
    prompt.setAttribute("aria-live", "polite");
    const promptLabel = node(prompt, "span");
    const target = node(
      prompt,
      "strong",
      "hanzi-search-glyph hanzi-search-target",
    );
    target.id = "hanzi-search-target";
    const indicator = node(header, "div", "hanzi-search-indicator");
    const liveClock = node(indicator, "span", "hanzi-search-live-clock");
    liveClock.setAttribute("role", "timer");
    const question = node(indicator, "span", "hanzi-search-question");
    const track = node(play, "div", "hanzi-search-panels");
    const panels = Array.from({ length: 3 }, (_, index) => {
      const panel = node(track, "section", "hanzi-search-panel");
      panel.hidden = true;
      const heading = node(panel, "header", "hanzi-search-panel-header");
      const label = node(heading, "span");
      label.id = `hanzi-search-panel-${index + 1}`;
      panel.setAttribute("aria-labelledby", label.id);
      const glyph = node(
        heading,
        "strong",
        "hanzi-search-glyph hanzi-search-target",
      );
      glyph.id = `${label.id}-target`;
      glyph.lang = "zh-Hans";
      const body = node(panel, "div", "hanzi-search-panel-body");
      const waiting = node(body, "div", "hanzi-search-waiting");
      const countdown = node(body, "div", "hanzi-search-countdown");
      countdown.hidden = true;
      countdown.tabIndex = -1;
      countdown.setAttribute("role", "timer");
      const board = node(body, "div", "hanzi-search-board");
      board.lang = "zh-Hans";
      board.hidden = true;
      board.addEventListener("click", (event) => choose(event, index), {
        signal,
      });
      const timing = node(body, "div", "hanzi-search-panel-timing");
      timing.hidden = true;
      const timingLabel = node(timing, "span");
      const timingValue = node(timing, "strong");
      return {
        panel,
        heading,
        label,
        glyph,
        waiting,
        countdown,
        board,
        timing,
        timingLabel,
        timingValue,
        elapsed: null,
      };
    });
    const feedback = node(play, "p", "game-sr-only");
    feedback.setAttribute("role", "status");
    const playActions = node(play, "div", "hanzi-search-actions");
    const playPicker = pickerButton(playActions);
    const playRestart = button(
      playActions,
      restart,
      "hanzi-search-secondary hanzi-search-restart",
    );

    const result = node(
      root,
      "div",
      "hanzi-search-view hanzi-search-summary hanzi-search-result",
    );
    result.hidden = true;
    const resultTitle = node(result, "h3");
    const stats = node(result, "div", "hanzi-search-stats");
    const timeStat = node(stats, "dl", "hanzi-search-time");
    const timeLabel = node(timeStat, "dt");
    timeLabel.hidden = true;
    const timeReading = node(timeStat, "dd");
    timeReading.id = "hanzi-search-time-value";
    const timeValue = node(timeReading, "span", "hanzi-search-time-value");
    const recordBadge = node(timeReading, "span", "hanzi-search-record");
    recordBadge.hidden = true;
    const stageTimes = node(stats, "dl", "hanzi-search-stage-times");
    stageTimes.hidden = true;
    const stageReadings = panels.map(() => {
      const entry = node(stageTimes, "div");
      return { label: node(entry, "dt"), value: node(entry, "dd") };
    });
    const mistakeStat = node(stats, "dl");
    const mistakeLabel = node(mistakeStat, "dt");
    const mistakeValue = node(mistakeStat, "dd");
    const trophyNotice = node(result, "p", "hanzi-search-trophy-notice");
    trophyNotice.id = "hanzi-search-trophy-notice";
    trophyNotice.setAttribute("role", "status");
    trophyNotice.hidden = true;
    const resultRemark = node(result, "p", "hanzi-search-result-remark");
    resultRemark.id = "hanzi-search-result-remark";
    const resultRating = node(result, "div", "hanzi-search-result-rating");
    resultRating.id = "hanzi-search-result-rating";
    resultRating.setAttribute("role", "img");
    const ratingView = WorkTimeApp.ui.mountHanziSearchRating(
      resultRating,
      signal,
    );
    const resultActions = node(result, "div", "hanzi-search-actions");
    const resultPicker = pickerButton(resultActions);
    const nextButton = button(
      resultActions,
      next,
      "hanzi-search-action hanzi-search-next",
    );
    const replayButton = button(
      resultActions,
      replay,
      "hanzi-search-secondary hanzi-search-replay",
    );
    replayButton.textContent = t("replayLevel");
    const resultDescription = `${timeReading.id} ${trophyNotice.id} ${resultRemark.id} ${resultRating.id}`;
    nextButton.setAttribute("aria-describedby", resultDescription);
    replayButton.setAttribute("aria-describedby", resultDescription);

    let screen = null;
    const catalog = WorkTimeApp.games.createLevelPicker({
      container: root,
      id: pickerId,
      signal,
      visible: true,
      appearance: { size: "large", levelColumns: 3 },
      onCategoryChange(id) {
        selectedCategory = id;
        renderPicker();
      },
      onSelectLevel(id) {
        if (!choosing || suspended || signal.aborted) return;
        const level = levels.find((entry) => entry.id === id);
        if (!level) return;
        if (level === currentLevel && screen === play) closePicker();
        else begin(level);
      },
    });

    function renderPicker() {
      const sections = [{ id: "levels" }];
      if (selectedCategory !== "creative")
        sections.push({ id: "challenges", title: t("challenges") });
      catalog.update({
        categories: [
          ...difficulties.map(({ id, columns }, order) => ({
            id,
            groupId: "hanzi",
            order,
            label: `${t("hanzi")}-${t(id)}`,
            description: `${columns} × ${columns}`,
          })),
          { id: "creative", groupId: "creative", label: t("creative") },
        ],
        categoryGroups: [
          { id: "hanzi", separatorAfter: true },
          { id: "creative" },
        ],
        sections,
        selectedCategoryId: selectedCategory,
        currentLevelId: screen === play ? currentLevel?.id : null,
        onReturn: screen ? closePicker : null,
        levels: levels.map(
          ({ id, categoryId, number, columns, group, mode, kind }) => {
            const completed = Object.hasOwn(bestTimes, id);
            const time = completed ? formatLevelTime(bestTimes[id]) : null;
            const titleKey = kind ?? mode;
            return {
              id,
              categoryId,
              number,
              title: titleKey ? t(titleKey) : [...group].join(" "),
              description: kind ? `${columns} × ${columns}` : undefined,
              sectionId: mode ? "challenges" : undefined,
              completed,
              bestTime: time
                ? { text: time, label: t("bestTime", { time }) }
                : undefined,
            };
          },
        ),
      });
    }

    function openPicker() {
      if (choosing || suspended || signal.aborted) return;
      stopClock();
      pauseCountdown();
      celebration.stop();
      clearFeedback();
      choosing = true;
      screen.hidden = true;
      renderPicker();
      catalog.setVisible(true);
      if (currentLevel?.categoryId === selectedCategory)
        catalog.focus(currentLevel.id);
      else catalog.focusCategory(selectedCategory);
    }

    function closePicker() {
      if (!choosing || !screen || signal.aborted) return;
      choosing = false;
      catalog.setVisible(false);
      screen.hidden = false;
      (screen === play ? playPicker : resultPicker).focus({
        preventScroll: true,
      });
      resumeTiming();
    }

    function showScreen(next) {
      if (screen) screen.hidden = true;
      screen = next;
      screen.hidden = false;
    }

    function translate() {
      root.setAttribute("aria-label", t("name"));
      panels.forEach(({ label, waiting, countdown }, index) => {
        label.textContent = t("stage", { current: index + 1 });
        stageReadings[index].label.textContent = label.textContent;
        waiting.textContent = t(
          index === 0 && currentLevel?.kind === "emoji" && !puzzles.length
            ? "loadingArtwork"
            : "waiting",
        );
        countdown.setAttribute("aria-label", t("countdown"));
      });
      liveClock.setAttribute("aria-label", t("levelElapsed"));
      recordBadge.textContent = t("newRecord");
      levelTimeFormat = new Intl.NumberFormat(WorkTimeApp.i18n.locale, {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      });
      for (const view of panels) {
        view.timingLabel.textContent = t("levelElapsed");
        if (view.elapsed !== null)
          view.timingValue.textContent = formatLevelTime(view.elapsed);
      }
      mistakeLabel.textContent = t("mistakes");
      nextButton.textContent = t("nextLevel");
      playPicker.textContent = resultPicker.textContent = t("chooseLevel");
      playRestart.textContent = t("restart");
      if (screen === play) {
        updateQuestionLabel();
        renderClock();
      }
      if (screen === result) renderResult();
      if (choosing) renderPicker();
    }

    function nextLevel() {
      if (!currentLevel || currentLevel.kind) return;
      return levels[levels.indexOf(currentLevel) + 1];
    }

    function updateQuestionLabel() {
      const creative = Boolean(currentLevel.kind);
      const glyphLanguage = creative ? WorkTimeApp.i18n.locale : "zh-Hans";
      promptLabel.textContent = t(creative ? "creativeTarget" : "target");
      target.lang = glyphLanguage;
      panels[0].board.lang = glyphLanguage;
      question.textContent = t("level", {
        difficulty: t(currentLevel.categoryId),
        number: currentLevel.number,
      });
    }

    function startClock() {
      if (suspended || play.hidden || activeSince !== null) return;
      activeSince = performance.now();
      clockFrame = window.requestAnimationFrame(tickClock);
    }

    function stopClock() {
      if (activeSince === null) return;
      elapsed += performance.now() - activeSince;
      activeSince = null;
      if (clockFrame !== null) {
        window.cancelAnimationFrame(clockFrame);
        clockFrame = null;
      }
      renderClock();
    }

    function renderClock() {
      const active = activeSince === null ? 0 : performance.now() - activeSince;
      liveClock.textContent = formatLevelTime(elapsed + active);
    }

    function tickClock() {
      clockFrame = null;
      if (activeSince === null || signal.aborted) return;
      renderClock();
      clockFrame = window.requestAnimationFrame(tickClock);
    }

    function pauseCountdown() {
      if (countdownDeadline === null) return;
      countdownRemaining = Math.max(0, countdownDeadline - performance.now());
      countdownDeadline = null;
      window.clearTimeout(countdownTimer);
      countdownTimer = null;
    }

    function resumeTiming() {
      if (suspended || play.hidden || signal.aborted || !puzzles.length) return;
      const { countdown } = panels[stage];
      if (countdown.hidden) startClock();
      else if (countdownDeadline === null) {
        countdownDeadline = performance.now() + countdownRemaining;
        updateCountdown();
      }
    }

    function updateCountdown() {
      if (signal.aborted || countdownDeadline === null) return;
      const { countdown } = panels[stage];
      const remaining = countdownDeadline - performance.now();
      if (remaining <= 0) {
        const moveFocus = document.activeElement === countdown;
        countdownDeadline = countdownTimer = null;
        countdown.hidden = true;
        showBoard(moveFocus);
        return;
      }
      const seconds = Math.ceil(remaining / 1000);
      countdown.textContent = String(seconds);
      countdownTimer = window.setTimeout(
        updateCountdown,
        remaining - (seconds - 1) * 1000,
      );
    }

    function clearFeedback() {
      window.clearTimeout(wrongTimer);
      wrongTimer = null;
      if (markedCell) delete markedCell.dataset.feedback;
      markedCell = null;
      feedback.textContent = "";
    }

    function renderGlyph(host, glyph) {
      host.textContent = "";
      host.replaceChildren();
      const art = artwork.get(glyph);
      if (!art) {
        host.textContent = glyph;
        return;
      }
      const image = node(host, "img", "hanzi-search-art");
      image.src = art.url;
      image.alt = art.emoji.join(" + ");
      image.draggable = false;
    }

    function showBoard(moveFocus) {
      const { columns, cells } = puzzles[stage];
      const { board } = panels[stage];
      board.style.setProperty("--hanzi-columns", String(columns));
      board.dataset.mode = currentLevel.mode ?? "fixed";
      cells.forEach((char, index) => {
        const tile = node(
          board,
          "button",
          "hanzi-search-glyph hanzi-search-tile",
        );
        tile.type = "button";
        tile.dataset.cell = String(index);
        if (currentLevel.mode === "shake" || currentLevel.mode === "gradient") {
          const glyph = node(tile, "span", "hanzi-search-moving-glyph");
          glyph.textContent = char;
          glyph.style.setProperty(
            "--hanzi-color-phase",
            `${-Math.random() * 4.2}s`,
          );
          if (currentLevel.mode === "shake") {
            glyph.dataset.axis = Math.random() < 0.5 ? "x" : "y";
            glyph.style.setProperty(
              "--hanzi-shake-distance",
              Math.random() < 0.5 ? "0.1em" : "-0.1em",
            );
          }
        } else if (artwork.size) renderGlyph(tile, char);
        else tile.textContent = char;
      });
      board.hidden = false;
      startClock();
      if (moveFocus) board.firstElementChild.focus({ preventScroll: true });
    }

    function replay() {
      if (choosing || suspended || signal.aborted || screen !== result) return;
      begin(currentLevel, puzzles);
    }

    function restart() {
      if (choosing || suspended || signal.aborted || screen !== play) return;
      begin(currentLevel, puzzles);
    }

    function next() {
      if (choosing || suspended || signal.aborted || screen !== result) return;
      const level = nextLevel();
      if (level) begin(level);
    }

    function begin(level, previous = []) {
      const attempt = ++round;
      window.clearTimeout(artworkTimer);
      stopClock();
      pauseCountdown();
      clearFeedback();
      celebration.stop();
      choosing = false;
      catalog.setVisible(false);
      puzzles = [];
      artwork.clear();
      target.textContent = "";
      target.replaceChildren();
      stage = 0;
      currentLevel = level;
      selectedCategory = level.categoryId;
      mistakes = 0;
      elapsed = 0;
      renderClock();
      const creative = Boolean(level.kind);
      nextButton.hidden = creative;
      nextButton.disabled = !nextLevel();
      const trio = Boolean(level.mode);
      play.classList.toggle("hanzi-search-trio", trio);
      play.classList.toggle("hanzi-search-creative", creative);
      play.classList.toggle("hanzi-search-dense", level.columns === 20);
      play.classList.toggle("hanzi-search-numbers", level.kind === "numbers");
      play.classList.toggle("hanzi-search-letters", level.kind === "letters");
      play.classList.toggle("hanzi-search-emoji", level.kind === "emoji");
      play.style.setProperty(
        "--hanzi-board-width",
        `${440 + (level.columns - 4) * 40}px`,
      );
      play.style.setProperty(
        "--hanzi-panel-width",
        `${290 + (level.columns - 4) * 36}px`,
      );
      prompt.hidden = trio;
      panels.forEach((view, index) => {
        const {
          panel,
          heading,
          label,
          glyph,
          waiting,
          countdown,
          board,
          timing,
        } = view;
        panel.hidden = !trio && index > 0;
        panel.dataset.status = "waiting";
        heading.hidden = !trio;
        label.removeAttribute("aria-current");
        glyph.textContent = "";
        waiting.hidden = !trio;
        countdown.hidden = true;
        countdown.setAttribute("aria-describedby", trio ? glyph.id : target.id);
        board.hidden = true;
        board.inert = false;
        board.replaceChildren();
        timing.hidden = true;
        view.elapsed = null;
      });
      updateQuestionLabel();
      showScreen(play);
      if (level.kind === "emoji") {
        const { waiting } = panels[0];
        waiting.textContent = t("loadingArtwork");
        waiting.hidden = false;
        prepareEmoji(level, previous, attempt);
      } else {
        puzzles = createAttempt(level, { previous });
        startStage();
      }
    }

    async function prepareEmoji(level, previous, attempt) {
      const pending = () =>
        attempt === round && !signal.aborted && !puzzles.length;
      function finish(items) {
        if (!pending()) return;
        window.clearTimeout(artworkTimer);
        artwork = new Map(items.map((item) => [item.id, item]));
        puzzles = createAttempt(level, {
          previous,
          artworkIds: [...artwork.keys()],
        });
        startStage();
      }
      artworkTimer = window.setTimeout(() => finish([]), 5000);
      try {
        const items =
          await WorkTimeApp.services.emojiKitchen.sampleLookalikes();
        if (!pending()) return;
        if (items.length !== 3) {
          finish([]);
          return;
        }
        await Promise.all(
          items.map((item) => {
            const image = document.createElement("img");
            image.src = item.url;
            return image.decode();
          }),
        );
        finish(items);
      } catch {
        finish([]);
      }
    }

    function startStage() {
      const { panel, label, glyph, waiting, countdown } = panels[stage];
      stageStartElapsed = elapsed;
      renderGlyph(currentLevel.mode ? glyph : target, puzzles[stage].target);
      panel.dataset.status = "current";
      label.setAttribute("aria-current", "step");
      waiting.hidden = true;
      countdown.hidden = false;
      countdownRemaining = 3000;
      resumeTiming();
      if (!play.hidden && !suspended) {
        countdown.focus({ preventScroll: true });
        if (currentLevel.mode)
          panel.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }

    function choose(event, index) {
      const view = panels[index];
      const { panel, label, board, timing, timingValue } = view;
      if (
        index !== stage ||
        suspended ||
        play.hidden ||
        board.hidden ||
        signal.aborted
      )
        return;
      const tile = event.target.closest("button[data-cell]");
      if (!tile || !board.contains(tile)) return;
      clearFeedback();
      const { cells, target: glyph } = puzzles[stage];
      if (cells[Number(tile.dataset.cell)] !== glyph) {
        mistakes++;
        markedCell = tile;
        tile.dataset.feedback = "wrong";
        feedback.textContent = t("wrong");
        wrongTimer = window.setTimeout(clearFeedback, 360);
        return;
      }
      stopClock();
      view.elapsed = elapsed - stageStartElapsed;
      if (stage + 1 < puzzles.length) {
        board.inert = true;
        tile.dataset.feedback = "correct";
        panel.dataset.status = "done";
        label.removeAttribute("aria-current");
        timingValue.textContent = formatLevelTime(view.elapsed);
        timing.hidden = false;
        stage++;
        startStage();
        return;
      }
      showResult(recordBestTime());
      celebration.play(result, { singleBurst: true });
    }

    function formatLevelTime(milliseconds) {
      return `${levelTimeFormat.format(Math.round(milliseconds) / 1000)} sec`;
    }

    function readBestTimes() {
      try {
        const raw = storage.getItem(storageKey);
        if (raw !== null)
          return archive.normalize(gameId, JSON.parse(raw)).bestTimes;
      } catch {
        // Restricted storage still allows records for the current session.
      }
      return {};
    }

    function recordBestTime() {
      const { id } = currentLevel;
      const time = Math.round(elapsed);
      const savedTime = readBestTimes()[id] ?? Infinity;
      const previous = Math.min(bestTimes[id] ?? Infinity, savedTime);
      const best = Math.min(time, previous);
      bestTimes[id] = best;
      let unlocked = [];
      if (best < savedTime) {
        try {
          unlocked = storage.setItem(
            storageKey,
            JSON.stringify({ version: 1, bestTimes: { [id]: best } }),
          );
        } catch {
          // Keep the best result in memory if storage is unavailable.
        }
      }
      return { isRecord: previous !== Infinity && time < previous, unlocked };
    }

    function renderResult() {
      const trio = puzzles.length > 1;
      replayButton.textContent = t(
        currentLevel.kind ? "playAgain" : "replayLevel",
      );
      resultTitle.textContent = t(trio ? "totalElapsed" : "levelElapsed");
      timeLabel.textContent = resultTitle.textContent;
      timeValue.textContent = formatLevelTime(elapsed);
      stageTimes.hidden = !trio;
      if (trio)
        stageReadings.forEach(({ value }, index) => {
          value.textContent = formatLevelTime(panels[index].elapsed);
        });
      const translateMessage = WorkTimeApp.i18n.t;
      trophyNotice.hidden = unlockedTiers.length === 0;
      trophyNotice.textContent = unlockedTiers
        .map((tier) =>
          translateMessage("games.achievements.justUnlocked", {
            trophy: translateMessage("games.achievements." + tier),
          }),
        )
        .join(" · ");
      resultRemark.textContent = t(resultRemarkKey);
      resultRating.setAttribute(
        "aria-label",
        t("resultRating", { stars: resultStars }),
      );
    }

    function showResult({ isRecord, unlocked }) {
      unlockedTiers = unlocked;
      const tier = resultRemarkTier(
        elapsed,
        currentLevel.columns,
        puzzles.length,
      );
      resultRemarkKey = `resultRemark.${tier}.${Math.floor(Math.random() * 15)}`;
      resultStars = starsByTier[tier];
      ratingView.update(resultStars);
      renderResult();
      recordBadge.hidden = !isRecord;
      mistakeValue.textContent = String(mistakes);
      showScreen(result);
      (nextButton.disabled ? replayButton : nextButton).focus({
        preventScroll: true,
      });
    }

    document.addEventListener("worktime:languagechange", translate, { signal });
    translate();
    return {
      pause() {
        suspended = true;
        stopClock();
        pauseCountdown();
        celebration.stop();
      },
      resume() {
        suspended = false;
        resumeTiming();
      },
      dispose() {
        round++;
        stopClock();
        window.clearTimeout(artworkTimer);
        window.clearTimeout(wrongTimer);
        window.clearTimeout(countdownTimer);
        celebration.dispose();
        catalog.dispose();
        root.remove();
      },
    };
  },
});
