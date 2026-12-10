"use strict";
WorkTimeApp.games.register({
  id: "game-nonogram",
  create({ container, signal }) {
    const games = WorkTimeApp.games;
    const rules = games.nonogramRules;
    const levels = WorkTimeApp.data.nonogram;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const key = archive.keys["game-nonogram"];
    const t = (id, args) => WorkTimeApp.i18n.t("games.nonogram." + id, args);
    const common = (id, args) => WorkTimeApp.i18n.t("games.sudoku." + id, args);
    let data = rules.fresh(),
      saveFailed = false;
    let announcedTiers = [];
    try {
      const raw = storage.getItem(key);
      if (raw !== null)
        data = archive.normalize("game-nonogram", JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let level = levels.find((item) => item.id === data.current);
    let choosing = !level,
      paused = false,
      suspended = false,
      disposed = false;
    let erasing = false,
      selected = 0,
      highlighted = -1;
    let draft,
      clues,
      solved,
      stroke,
      pointer,
      lastCell,
      started = null,
      timer;
    const history = [];
    const cells = [],
      rows = [],
      cols = [];
    const labels = ["unmarked", "filled", "crossed"];
    const celebration = games.createCelebration(signal);

    function node(parent, tag, className = "") {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      parent.append(element);
      return element;
    }
    function on(target, event, callback) {
      target.addEventListener(event, callback, { signal });
    }
    function button(parent, action) {
      const element = node(parent, "button", "game-button");
      element.type = "button";
      on(element, "click", () => {
        if (!disposed && !suspended) action();
      });
      return element;
    }
    const root = node(container, "section", "game-session game-nonogram");
    const catalog = games.createLevelPicker({
      container: root,
      id: "nonogram-levels",
      signal,
      onCategoryChange(size) {
        data.size = size;
        save();
        renderCatalog();
      },
      onSelectLevel(id) {
        open(levels.find((entry) => entry.id === id));
      },
    });
    const play = node(root, "div", "nonogram-play");
    const stage = node(play, "div", "nonogram-stage");
    const frame = node(stage, "div", "nonogram-frame");
    const viewport = node(frame, "div", "nonogram-viewport");
    const board = node(viewport, "div", "nonogram-board");
    board.setAttribute("role", "group");
    const cover = node(frame, "div", "nonogram-cover");
    const paintPause = games.createPauseCover(cover, signal);
    const rail = node(play, "aside", "nonogram-rail");
    const controls = node(rail, "div", "nonogram-controls");
    const header = node(controls, "header", "nonogram-header");
    const title = node(header, "h3", "game-title");
    const clock = node(header, "div", "game-stat nonogram-clock");
    const clockLabel = node(clock, "span");
    const clockValue = node(clock, "strong");
    const actions = node(controls, "div", "nonogram-actions");
    const pause = button(actions, () => {
      paused = !paused;
      checkpoint();
      render();
      if (!paused) focusCell(selected);
    });
    const choose = button(actions, chooseLevel);
    const resultHost = node(controls, "section", "nonogram-result");
    const result = WorkTimeApp.ui.mountGameResult(resultHost, signal);
    const toolbar = node(controls, "div", "nonogram-tools");
    const erase = button(toolbar, () => {
      erasing = !erasing;
      renderTools();
    });
    const undo = button(toolbar, undoEdit);
    const restart = button(toolbar, () => prompt.open(restart));
    const tutorial = node(controls, "p", "nonogram-tutorial");
    const warning = node(controls, "p", "nonogram-warning");
    warning.setAttribute("role", "status");
    const help = games.createHelp({
      root: rail,
      controls: toolbar,
      signal,
      text: () => t("help"),
      onChange(open) {
        finishStroke();
        board.inert = open || paused || suspended || solved;
        syncClock();
      },
    });
    const prompt = games.createRestartPrompt({
      host: rail,
      signal,
      onOpen() {
        finishStroke();
        stopClock();
      },
      onCancel: syncClock,
      onConfirm() {
        open(level, true);
      },
    });

    function playable() {
      return (
        !choosing &&
        !solved &&
        !paused &&
        !suspended &&
        !disposed &&
        !signal.aborted &&
        !document.hidden &&
        !help.isOpen() &&
        !prompt.isOpen()
      );
    }
    function elapsed() {
      return (
        draft.elapsed +
        (started === null ? 0 : Math.floor(performance.now() - started))
      );
    }
    function format(ms) {
      const seconds = Math.floor(ms / 1000);
      return (
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
      );
    }
    function paintTime() {
      clockValue.textContent = format(elapsed());
    }
    function stopClock() {
      if (started !== null) draft.elapsed = elapsed();
      started = null;
      window.clearInterval(timer);
    }
    function syncClock() {
      stopClock();
      if (playable()) {
        started = performance.now();
        timer = window.setInterval(paintTime, 500);
      }
      if (draft) paintTime();
    }
    function save() {
      try {
        let snapshot = data;
        if (level && started !== null) {
          snapshot = {
            ...data,
            drafts: {
              ...data.drafts,
              [level.id]: { ...draft, elapsed: elapsed() },
            },
          };
        }
        const unlocked = storage.setItem(key, JSON.stringify(snapshot));
        if (unlocked?.length) announcedTiers = unlocked;
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
      paintFeedback();
    }
    function paintFeedback() {
      const translate = WorkTimeApp.i18n.t;
      warning.textContent = saveFailed
        ? common("saveFailed")
        : announcedTiers
            .map((tier) =>
              translate("games.achievements.justUnlocked", {
                trophy: translate("games.achievements." + tier),
              }),
            )
            .join(" · ");
      warning.hidden = !saveFailed && !announcedTiers.length;
    }
    function renderCatalog() {
      catalog.update({
        selectedCategoryId: data.size,
        currentLevelId: level?.id,
        onReturn: level ? () => open(level) : null,
        notice: saveFailed ? common("saveFailed") : "",
        categories: rules.sizes.map((size) => {
          const group = levels.filter((entry) => entry.rows.length === size);
          let completed = 0;
          let count = 0;
          let totalElapsed = 0;
          for (const { id } of group) {
            if (Object.hasOwn(data.completed, id)) completed++;
            const stats = data.completionStats[id];
            if (!stats) continue;
            count += stats.count;
            totalElapsed += stats.totalElapsed;
          }
          return {
            id: size,
            order: size,
            label: size + "×" + size,
            progress: { completed, total: group.length },
            summary: count
              ? t("average") + " " + format(totalElapsed / count)
              : undefined,
          };
        }),
        levels: levels.map((entry, i) => {
          const best = data.completed[entry.id];
          const time = best === undefined ? undefined : format(best);
          return {
            id: entry.id,
            categoryId: entry.rows.length,
            number: i + 1,
            label: common("level", { n: i + 1 }),
            completed: best !== undefined,
            hasDraft: !!data.drafts[entry.id]?.cells.some(Boolean),
            bestTime: time
              ? { text: time, label: t("best") + " " + time }
              : undefined,
          };
        }),
      });
    }
    function chooseLevel() {
      finishStroke();
      stopClock();
      choosing = true;
      data.current = null;
      paused = false;
      paintPause.reset();
      celebration.stop();
      clearReveal();
      save();
      render();
      catalog.focusCategory(data.size);
    }
    function open(entry, reset = false) {
      finishStroke();
      announcedTiers = [];
      stopClock();
      celebration.stop();
      clearReveal();
      paintPause.reset();
      level = entry;
      data.current = entry.id;
      data.size = entry.rows.length;
      if (reset || !data.drafts[entry.id])
        data.drafts[entry.id] = rules.newDraft(entry);
      draft = data.drafts[entry.id];
      solved = rules.won(entry, draft.cells);
      choosing = paused = erasing = false;
      selected = 0;
      history.length = 0;
      buildBoard();
      save();
      render();
      viewport.scrollLeft = 0;
      viewport.scrollTop = 0;
      syncClock();
      if (solved) {
        result.focus("nonogram", "continue");
        revealColor(false);
      } else {
        clearReveal();
        focusCell(0);
      }
    }
    function buildBoard() {
      cells.length = rows.length = cols.length = 0;
      highlighted = -1;
      board.replaceChildren();
      clues = rules.clues(level);
      const n = data.size;
      const depth = (lines) => Math.max(1, ...lines.map((line) => line.length));
      const rowClues = clues.rows.map((values) => values.join(" ") || "0");
      const colDepth = depth(clues.cols);
      play.style.setProperty("--n", n);
      play.style.setProperty(
        "--row-units",
        Math.max(1.6, depth(clues.rows) * 0.68 + 0.45),
      );
      play.style.setProperty(
        "--col-units",
        Math.max(1.3, colDepth * 0.56 + 0.25),
      );
      // Reserve room for clue text at the board's minimum font size.
      play.style.setProperty(
        "--row-clue-min",
        Math.max(...rowClues.map((text) => text.length)) * 5 + 3 + "px",
      );
      play.style.setProperty("--col-clue-min", colDepth * 9 + 2 + "px");
      const fragment = document.createDocumentFragment();
      node(fragment, "span", "nonogram-corner").textContent = n + "×" + n;
      clues.cols.forEach((values) => {
        const el = node(fragment, "span", "nonogram-col");
        el.textContent = values.join("\n") || "0";
        cols.push(el);
      });
      for (let r = 0; r < n; r++) {
        const el = node(fragment, "span", "nonogram-row");
        el.textContent = rowClues[r];
        rows.push(el);
        for (let c = 0; c < n; c++) {
          const cell = node(fragment, "button", "nonogram-cell");
          cell.type = "button";
          cell.tabIndex = -1;
          cell.dataset.index = String(cells.length);
          if (c && c % 5 === 0) cell.classList.add("group-left");
          if (r && r % 5 === 0) cell.classList.add("group-top");
          cells.push(cell);
        }
      }
      cells[0].tabIndex = 0;
      board.append(fragment);
    }
    function paintCell(i) {
      const v = draft.cells[i];
      cells[i].dataset.value = String(v);
      cells[i].setAttribute(
        "aria-label",
        t("cell", {
          row: Math.floor(i / data.size) + 1,
          col: (i % data.size) + 1,
          value: t(labels[v]),
        }),
      );
    }
    function paintClues() {
      const n = data.size;
      for (let i = 0; i < n; i++) {
        rows[i].classList.toggle(
          "is-matched",
          rules.satisfied(draft.cells, i * n, 1, n, clues.rows[i]),
        );
        cols[i].classList.toggle(
          "is-matched",
          rules.satisfied(draft.cells, i, n, n, clues.cols[i]),
        );
      }
    }
    function highlight(i) {
      if (i === highlighted) return;
      const n = data.size;
      function mark(index, active) {
        if (index < 0) return;
        const row = Math.floor(index / n),
          col = index % n;
        rows[row].classList.toggle("is-active", active);
        cols[col].classList.toggle("is-active", active);
        for (let j = 0; j < n; j++) {
          cells[row * n + j].classList.toggle("is-active", active);
          cells[j * n + col].classList.toggle("is-active", active);
        }
      }
      mark(highlighted, false);
      mark(i, true);
      highlighted = i;
    }
    function focusCell(i) {
      cells[selected].tabIndex = -1;
      selected = i;
      cells[i].tabIndex = 0;
      cells[i].focus({ preventScroll: true });
      highlight(i);
    }
    function revealCell(cell) {
      // Keep keyboard navigation clear of the sticky clues in a scrolled board.
      function scrollOffset(start, length, offset, span, gutter) {
        return (
          Math.min(0, start - offset - gutter) ||
          Math.max(0, start + length - offset - span)
        );
      }
      if (viewport.scrollWidth > viewport.clientWidth)
        viewport.scrollLeft += scrollOffset(
          cell.offsetLeft,
          cell.offsetWidth,
          viewport.scrollLeft,
          viewport.clientWidth,
          rows[0].offsetWidth,
        );
      if (viewport.scrollHeight > viewport.clientHeight)
        viewport.scrollTop += scrollOffset(
          cell.offsetTop,
          cell.offsetHeight,
          viewport.scrollTop,
          viewport.clientHeight,
          cols[0].offsetHeight,
        );
    }
    function renderTools() {
      erase.textContent = common("erase");
      erase.setAttribute("aria-pressed", String(erasing));
      erase.disabled = !playable();
      undo.textContent = common("undo");
      undo.disabled = !history.length || !playable();
    }
    function render() {
      catalog.setVisible(choosing);
      play.hidden = choosing;
      help.refresh();
      paintFeedback();
      if (choosing) {
        renderCatalog();
        return;
      }
      title.textContent =
        data.size +
        "×" +
        data.size +
        " · " +
        common("level", { n: levels.indexOf(level) + 1 });
      clockLabel.textContent = common("time");
      paintTime();
      choose.textContent = common("choose");
      restart.textContent = common("restart");
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = solved;
      tutorial.hidden = level !== levels[0] || solved;
      tutorial.textContent = t("tutorial");
      board.setAttribute("aria-label", t("board"));
      cells.forEach((_, i) => paintCell(i));
      paintClues();
      paintPause(!solved && (paused || suspended), common("paused"));
      cover.hidden = solved || !(paused || suspended);
      board.inert = solved || paused || suspended || help.isOpen();
      board.classList.toggle("is-solved", solved);
      toolbar.hidden = solved;
      renderTools();
      resultHost.hidden = !solved;
      if (solved) {
        highlight(-1);
        const next = levels[levels.indexOf(level) + 1];
        result.update({
          game: "nonogram",
          title: t(level.id),
          detail:
            t("best") + " " + format(data.completed[level.id] ?? draft.elapsed),
          actions: [
            {
              id: "again",
              label: common("restart"),
              run: () => prompt.open(resultHost.querySelector("button")),
            },
            {
              id: "continue",
              label: common(next ? "next" : "choose"),
              run: () => (next ? open(next) : chooseLevel()),
            },
          ],
        });
      }
    }

    // Reveal each answer pixel with its own material color.
    let revealTimers = [];
    function clearReveal() {
      revealTimers.forEach((id) => window.clearInterval(id));
      revealTimers = [];
      cells.forEach((c) => {
        c.classList.toggle("is-revealed", false);
        c.style.setProperty("--reveal-color", "");
      });
    }
    function revealColor(animate) {
      clearReveal();
      const colors = games.nonogramArt.colors(level);
      const n = data.size;
      const filled = [];
      for (let i = 0; i < cells.length; i++)
        if (draft.cells[i] === 1) {
          cells[i].style.setProperty("--reveal-color", colors[i]);
          filled.push(i);
        }
      if (!animate) {
        for (const i of filled) cells[i].classList.add("is-revealed");
        return;
      }
      // Include the lead-in and the final pixel's fade in the 1.4s budget.
      // Do not clamp the step: large boards would exceed the total duration.
      const duration = 180;
      const lead = 80;
      board.style.setProperty("--reveal-duration", duration + "ms");
      const step = (1400 - lead - duration) / Math.max(1, n * n - 1);
      for (const i of filled) {
        const row = Math.floor(i / n);
        const col = i % n;
        const delay = (row * n + col) * step + lead;
        const id = window.setInterval(() => {
          window.clearInterval(id);
          if (!disposed && !signal.aborted)
            cells[i].classList.add("is-revealed");
        }, delay);
        revealTimers.push(id);
      }
    }

    function applyCell(i) {
      const previous = draft.cells[i];
      rules.paint(draft.cells, stroke, i);
      if (previous !== draft.cells[i]) paintCell(i);
    }
    function finishStroke() {
      if (!stroke) return;
      const previous = stroke;
      stroke = null;
      if (pointer !== null && board.hasPointerCapture(pointer))
        board.releasePointerCapture(pointer);
      pointer = null;
      if (!previous.before.size) return;
      history.push(previous);
      solved = rules.won(level, draft.cells);
      if (solved) {
        stopClock();
        rules.recordCompletion(data, level.id, draft.elapsed);
        render();
        celebration.play(stage);
        revealColor(true);
        result.focus("nonogram", "continue");
      } else {
        paintClues();
        undo.disabled = false;
      }
      save();
    }
    function undoEdit() {
      if (!playable() || stroke || !history.length) return;
      const previous = history.pop();
      rules.undo(draft.cells, previous);
      for (const i of previous.before.keys()) paintCell(i);
      paintClues();
      undo.disabled = !history.length;
      save();
    }
    const indexOf = (element) =>
      element?.classList.contains("nonogram-cell") && board.contains(element)
        ? Number(element.dataset.index)
        : -1;
    on(board, "contextmenu", (event) => event.preventDefault());
    on(board, "pointerdown", (event) => {
      const i = indexOf(event.target);
      if (i < 0 || stroke || !playable() || ![0, 2].includes(event.button))
        return;
      event.preventDefault();
      pointer = event.pointerId;
      board.setPointerCapture(pointer);
      focusCell(i);
      let mark = 1;
      if (event.button === 2) mark = 2;
      else if (erasing) mark = 0;
      else if (event.pointerType === "touch") mark = [1, 2, 0][draft.cells[i]];
      stroke = rules.startStroke(draft.cells, i, mark);
      applyCell(i);
      lastCell = i;
      paintClues();
    });
    on(board, "pointermove", (event) => {
      if (!playable() || (stroke && event.pointerId !== pointer)) return;
      const i = indexOf(
        stroke
          ? document.elementFromPoint(event.clientX, event.clientY)
          : event.target,
      );
      if (i < 0) {
        lastCell = -1;
        return;
      }
      highlight(i);
      if (!stroke || i === lastCell) return;
      // Fill crossed cells even when a fast drag skips intermediate pointer events.
      const n = data.size,
        from = lastCell < 0 ? i : lastCell;
      const r = Math.floor(from / n),
        c = from % n;
      const dr = Math.floor(i / n) - r,
        dc = (i % n) - c;
      const steps = Math.max(Math.abs(dr), Math.abs(dc), 1);
      for (let j = 1; j <= steps; j++)
        applyCell(
          Math.round(r + (dr * j) / steps) * n +
            Math.round(c + (dc * j) / steps),
        );
      lastCell = i;
      paintClues();
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
      on(board, event, (e) => {
        if (e.pointerId === pointer) finishStroke();
      });
    on(board, "pointerleave", () => {
      if (!stroke && !solved) highlight(indexOf(document.activeElement));
    });
    on(board, "focusin", (e) => {
      const i = indexOf(e.target);
      if (i >= 0) highlight(i);
    });
    function single(i, value) {
      pointer = null;
      stroke = rules.startStroke(draft.cells, i, value);
      applyCell(i);
      finishStroke();
    }
    on(board, "click", (e) => {
      const i = indexOf(e.target);
      if (!e.detail && i >= 0 && playable() && !stroke)
        single(i, erasing ? 0 : 1);
    });
    on(board, "keydown", (e) => {
      const i = indexOf(e.target);
      if (i < 0 || !playable() || stroke) return;
      const n = data.size,
        c = i % n,
        r = Math.floor(i / n);
      const moves = {
        ArrowLeft: i - Number(c > 0),
        ArrowRight: i + Number(c < n - 1),
        ArrowUp: i - n * Number(r > 0),
        ArrowDown: i + n * Number(r < n - 1),
      };
      if (Object.hasOwn(moves, e.key)) {
        focusCell(moves[e.key]);
        revealCell(cells[selected]);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z")
        undoEdit();
      else if ([" ", "x", "X", "Delete", "Backspace"].includes(e.key)) {
        if (!e.repeat)
          single(i, e.key === " " ? 1 : e.key.toLowerCase() === "x" ? 2 : 0);
      } else return;
      e.preventDefault();
    });
    function checkpoint() {
      finishStroke();
      syncClock();
      if (draft) save();
    }
    on(document, "visibilitychange", () => {
      checkpoint();
      if (draft) renderTools();
    });
    on(window, "pagehide", () => {
      finishStroke();
      stopClock();
      if (draft) save();
    });
    on(window, "pageshow", syncClock);
    on(document, "worktime:languagechange", render);
    function dispose() {
      catalog.dispose();
      if (disposed) return;
      disposed = true;
      checkpoint();
      clearReveal();
      celebration.dispose();
      root.remove();
    }
    signal.addEventListener("abort", dispose, { once: true });
    if (level) open(level);
    else render();
    return {
      resize({ height }) {
        root.style.setProperty("--nonogram-height", Math.floor(height) + "px");
      },
      pause() {
        suspended = true;
        checkpoint();
        celebration.stop();
        render();
      },
      resume() {
        suspended = false;
        syncClock();
        render();
      },
      dispose,
    };
  },
});
