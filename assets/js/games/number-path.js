"use strict";
WorkTimeApp.games.register({
  id: "game-number-path",
  create({ container, signal }) {
    const games = WorkTimeApp.games;
    const rules = games.numberPathRules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const gameId = "game-number-path";
    const key = archive.keys[gameId];
    const t = (id, args) => WorkTimeApp.i18n.t("games.numberPath." + id, args);
    const common = (id, args) => WorkTimeApp.i18n.t("games.sudoku." + id, args);
    const sizeLabel = (level) => `${level.size}×${level.size}`;
    let data = rules.fresh();
    let saveFailed = false;
    try {
      const raw = storage.getItem(key);
      if (raw !== null) data = archive.normalize(gameId, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }
    let level = rules.byId.get(data.current);
    let draft;
    let choosing = !level;
    let paused = false;
    let suspended = false;
    let disposed = false;
    let solved = false;
    let started = null;
    let timer;
    let pointer = null;
    let selected;
    let feedback;
    const cells = [];

    const on = (target, event, callback) =>
      target.addEventListener(event, callback, { signal });
    function node(parent, tag, className) {
      const el = WorkTimeApp.ui.native.createElement(tag);
      if (className) el.className = className;
      parent.append(el);
      return el;
    }
    function button(parent, action) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      on(el, "click", () => {
        if (!disposed && !suspended) action(el);
      });
      return el;
    }
    const root = node(container, "section", "game-session game-number-path");
    const picker = games.createLevelPicker({
      container: root,
      signal,
      id: "number-path-levels",
      onCategoryChange(category) {
        data.category = category;
        save();
        renderPicker();
      },
      onSelectLevel(id) {
        open(rules.byId.get(id));
      },
    });
    const play = node(root, "div", "number-path-play");
    const stage = node(play, "div", "number-path-stage");
    const board = node(stage, "div", "number-path-board");
    board.setAttribute("role", "group");
    const sheet = node(stage, "div", "number-path-pause");
    const paintPause = games.createPauseCover(sheet, signal);
    const rail = node(play, "aside", "number-path-rail");
    const title = node(rail, "h3", "game-title");
    const clock = node(rail, "div", "game-stat number-path-clock");
    const clockLabel = node(clock, "span");
    const clockValue = node(clock, "strong");
    const meter = node(rail, "progress", "number-path-meter");
    const meterText = node(rail, "p", "number-path-meter-text");
    const instruction = node(rail, "p", "number-path-instruction");
    const status = node(rail, "p", "number-path-status");
    status.setAttribute("role", "status");
    const actions = node(rail, "div", "number-path-actions");
    const pause = button(actions, () => {
      paused = !paused;
      checkpoint();
      render();
      if (!paused) focusCell(draft.path.at(-1) ?? level.clues[0]);
    });
    const choose = button(actions, chooseLevel);
    choose.dataset.numberPathAction = "choose";
    const tools = node(rail, "div", "number-path-actions");
    const undo = button(tools, () => undoStep());
    const restart = button(tools, (source) => prompt.open(source));
    const resultHost = node(rail, "section", "number-path-result");
    const result = WorkTimeApp.ui.mountGameResult(resultHost, signal);
    const warning = node(rail, "p", "number-path-warning");
    warning.setAttribute("role", "status");
    const celebration = games.createCelebration(signal);
    const help = games.createHelp({
      root: rail,
      controls: tools,
      signal,
      text: () => t("help"),
      onChange() {
        checkpoint();
        updateControls();
      },
    });
    const prompt = games.createRestartPrompt({
      host: root,
      signal,
      labels: () => ({
        title: t("restartQuestion"),
        cancel: t("cancel"),
        accept: common("restart"),
      }),
      onOpen() {
        endDrag();
        stopClock();
        save();
      },
      onCancel() {
        syncClock();
        updateControls();
      },
      onConfirm: () => open(level, true),
    });

    function playable() {
      return (
        !choosing &&
        !paused &&
        !suspended &&
        !solved &&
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
      return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    }
    function paintClock() {
      clockValue.textContent = format(elapsed());
    }
    function stopClock() {
      if (started === null) return;
      draft.elapsed = elapsed();
      started = null;
      window.clearInterval(timer);
    }
    function syncClock() {
      stopClock();
      if (playable()) {
        started = performance.now();
        timer = window.setInterval(paintClock, 500);
      }
      if (draft) paintClock();
    }
    function save() {
      try {
        const snapshot =
          started === null
            ? data
            : {
                ...data,
                drafts: {
                  ...data.drafts,
                  [level.id]: { ...draft, elapsed: elapsed() },
                },
              };
        storage.setItem(key, JSON.stringify(snapshot));
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
      warning.hidden = !saveFailed;
      warning.textContent = common("saveFailed");
    }
    function checkpoint() {
      endDrag();
      syncClock();
      if (draft) save();
    }
    function renderPicker() {
      picker.update({
        selectedCategoryId: data.category,
        currentLevelId: level?.id,
        onReturn: level ? () => open(level) : null,
        sections:
          data.category === "walls"
            ? [
                { id: "levels", title: t("ordinaryWalls") },
                { id: "gates", title: t("gates") },
              ]
            : undefined,
        categoryGroups: [
          { id: "learn", separatorAfter: true },
          { id: "classic", separatorAfter: true },
          { id: "variants" },
        ],
        categories: rules.groups.map((category, order) => {
          const levels = rules.levels.filter(
            (entry) => entry.category === category.id,
          );
          return {
            ...category,
            order,
            label: t(category.id),
            description: ["shapes", "marked-gates"].includes(category.id)
              ? t("expert")
              : undefined,
            progress: {
              completed: levels.filter(({ id }) =>
                Object.hasOwn(data.completed, id),
              ).length,
              total: levels.length,
            },
          };
        }),
        levels: rules.levels.map((entry) => ({
          id: entry.id,
          categoryId: entry.category,
          sectionId: entry.set,
          number: entry.number,
          title:
            entry.category === "tutorial"
              ? t(entry.id + "Title")
              : !entry.set && ["walls", "holes"].includes(entry.category)
                ? t(entry.difficulty)
                : sizeLabel(entry),
          completed: Object.hasOwn(data.completed, entry.id),
          hasDraft:
            Boolean(data.drafts[entry.id]?.path.length) &&
            !rules.won(entry, data.drafts[entry.id].path),
        })),
        notice: saveFailed ? common("saveFailed") : "",
      });
    }
    function chooseLevel() {
      endDrag();
      stopClock();
      celebration.stop();
      choosing = true;
      data.current = null;
      paused = false;
      paintPause.reset();
      save();
      render();
      picker.focusCategory(data.category);
    }
    function open(entry, reset = false) {
      if (!entry || suspended || disposed) return;
      endDrag();
      stopClock();
      celebration.stop();
      paintPause.reset();
      level = entry;
      data.current = entry.id;
      data.category = entry.category;
      if (reset || !data.drafts[entry.id])
        data.drafts[entry.id] = rules.newDraft();
      draft = data.drafts[entry.id];
      solved = rules.won(level, draft.path);
      choosing = paused = false;
      feedback = null;
      buildBoard();
      save();
      render();
      syncClock();
      if (solved) result.focus("number-path", "continue");
      else focusCell(draft.path.at(-1) ?? level.clues[0]);
    }

    const svg = (tag) =>
      document.createElementNS("http://www.w3.org/2000/svg", tag);
    let route;
    function buildBoard() {
      const { size, walls } = level;
      board.style.setProperty("--number-path-size", size);
      board.classList.remove("is-clearing");
      board.replaceChildren();
      cells.length = 0;
      for (let i = 0; i < size ** 2; i++) {
        const active = rules.validCell(level, i);
        const cell = node(
          board,
          active ? "button" : "span",
          "number-path-cell",
        );
        cells.push(cell);
        if (!active) {
          cell.classList.add("is-hole");
          cell.setAttribute("aria-hidden", "true");
          continue;
        }
        cell.type = "button";
        cell.tabIndex = -1;
        cell.dataset.cell = String(i);
        const number = level.numbers.get(i);
        if (number) {
          const badge = node(cell, "span", "number-path-clue");
          badge.textContent = String(number);
          if (number === 1) badge.classList.add("is-start");
          if (number === level.clues.length) badge.classList.add("is-finish");
        }
        const mark = level.marks.get(i);
        if (mark) {
          const symbol = node(cell, "span", "number-path-mark");
          symbol.dataset.shape = mark;
          symbol.textContent = mark === "straight" ? "━" : "┗";
          symbol.setAttribute("aria-hidden", "true");
        }
      }
      selected = undefined;
      const drawing = svg("svg");
      drawing.setAttribute("class", "number-path-drawing");
      drawing.setAttribute("viewBox", `0 0 ${size} ${size}`);
      drawing.setAttribute("aria-hidden", "true");
      route = svg("polyline");
      route.setAttribute("class", "number-path-route");
      drawing.append(route);
      for (const [a, b] of walls ?? []) {
        const col = b % size;
        const row = Math.floor(b / size);
        const horizontal = b - a === size;
        const wall = svg("path");
        wall.setAttribute("class", "number-path-wall");
        wall.setAttribute(
          "d",
          horizontal ? `M${col} ${row}h1` : `M${col} ${row}v1`,
        );
        drawing.append(wall);
      }
      board.append(drawing);
    }
    function focusCell(i) {
      if (!rules.validCell(level, i)) return;
      if (selected !== undefined) cells[selected].tabIndex = -1;
      selected = i;
      cells[i].tabIndex = 0;
      cells[i].focus({ preventScroll: true });
    }
    function paintRoute() {
      const { path } = draft;
      const occupied = new Set(path);
      const head = path.at(-1);
      route.setAttribute(
        "points",
        path
          .map(
            (i) =>
              `${(i % level.size) + 0.5},${Math.floor(i / level.size) + 0.5}`,
          )
          .join(" "),
      );
      for (const [i, cell] of cells.entries()) {
        if (!rules.validCell(level, i)) continue;
        const number = level.numbers.get(i);
        cell.classList.toggle("is-visited", occupied.has(i));
        cell.classList.toggle("is-head", head === i);
        const label = t("cell", {
          row: Math.floor(i / level.size) + 1,
          col: (i % level.size) + 1,
        });
        const details = [label];
        if (number) details.push(t("checkpoint", { number }));
        const mark = level.marks.get(i);
        if (mark) details.push(t(mark));
        if (occupied.has(i)) details.push(t(head === i ? "head" : "visited"));
        cell.setAttribute("aria-label", details.join(" · "));
      }
      meter.max = level.count;
      meter.value = path.length;
      meter.setAttribute("aria-label", t("coverage"));
      meterText.textContent = t("progress", {
        count: path.length,
        total: level.count,
      });
      status.textContent = feedback ? t(feedback) : "";
      updateControls();
    }
    function updateControls() {
      board.inert = !playable();
      undo.disabled = !draft?.path.length || !playable();
      restart.disabled = !draft?.path.length;
    }
    function render() {
      play.hidden = choosing;
      picker.setVisible(choosing);
      if (choosing) {
        renderPicker();
        return;
      }
      title.textContent = `${t(level.set ?? level.category)} · ${common("level", { n: level.number })} · ${sizeLabel(level)}`;
      board.setAttribute("aria-label", t("board"));
      clockLabel.textContent = common("time");
      paintClock();
      choose.textContent = common("choose");
      undo.textContent = common("undo");
      restart.textContent = common("restart");
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = solved;
      const covered = !solved && (paused || suspended);
      paintPause(covered, common("paused"));
      sheet.hidden = !covered;
      instruction.hidden =
        solved ||
        !["tutorial", "walls", "holes", "shapes", "marked-gates"].includes(
          level.category,
        );
      instruction.textContent = instruction.hidden
        ? ""
        : t(
            (level.category === "tutorial" ? level.id : level.category) +
              "Hint",
          );
      tools.hidden = solved;
      resultHost.hidden = !solved;
      help.refresh();
      paintRoute();
      if (solved) {
        const next = rules.levels[rules.levels.indexOf(level) + 1];
        result.update({
          game: "number-path",
          title: t("solved"),
          detail: t("best", { time: format(data.completed[level.id]) }),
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

    function undoStep() {
      if (!playable() || !draft.path.length) return;
      draft.path.pop();
      feedback = null;
      save();
      paintRoute();
      focusCell(draft.path.at(-1) ?? level.clues[0]);
    }
    function move(cell) {
      if (!playable()) return false;
      if (cell === draft.path.at(-1)) return true;
      if (draft.path.length > 1 && cell === draft.path.at(-2)) {
        undoStep();
        return true;
      }
      feedback = rules.canExtend(level, draft.path, cell);
      if (feedback) {
        status.textContent = t(feedback);
        return false;
      }
      draft.path.push(cell);
      solved = rules.won(level, draft.path);
      if (solved) {
        endDrag();
        stopClock();
        data.completed[level.id] = Math.min(
          data.completed[level.id] ?? Infinity,
          draft.elapsed,
        );
        save();
        render();
        board.classList.add("is-clearing");
        celebration.play(stage);
        result.focus("number-path", "continue");
      } else {
        save();
        paintRoute();
        focusCell(cell);
      }
      return true;
    }
    function endDrag() {
      if (pointer === null) return;
      const id = pointer;
      pointer = null;
      if (board.hasPointerCapture(id)) board.releasePointerCapture(id);
    }
    function cellAt(target) {
      const button = target?.closest?.("[data-cell]");
      return button && board.contains(button)
        ? Number(button.dataset.cell)
        : -1;
    }
    on(board, "pointerdown", (event) => {
      if (!playable() || event.button !== 0 || pointer !== null) return;
      const cell = cellAt(event.target);
      if (cell < 0) return;
      event.preventDefault();
      if (move(cell) && !solved) {
        pointer = event.pointerId;
        board.setPointerCapture(pointer);
        focusCell(cell);
      }
    });
    on(board, "pointermove", (event) => {
      if (pointer === null || event.pointerId !== pointer || !playable())
        return;
      const from = draft.path.at(-1);
      const target = cellAt(
        document.elementFromPoint(event.clientX, event.clientY),
      );
      if (target < 0 || target === from) return;
      const n = level.size;
      const sameRow = Math.floor(from / n) === Math.floor(target / n);
      const sameCol = from % n === target % n;
      if (!sameRow && !sameCol) return;
      // Pointer events may skip cells along a straight stroke. Validate every edge.
      const step = Math.sign(target - from) * (sameRow ? 1 : n);
      for (let i = from + step; i !== target + step; i += step) {
        if (!move(i) || solved) break;
      }
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
      on(board, event, (e) => {
        if (e.pointerId === pointer) endDrag();
      });
    on(board, "click", (event) => {
      if (event.detail !== 0 || pointer !== null) return;
      const cell = cellAt(event.target);
      if (cell >= 0) move(cell);
    });
    on(board, "keydown", (event) => {
      if (!playable() || pointer !== null) return;
      const cell = cellAt(event.target);
      if (cell < 0) return;
      const directions = {
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
      };
      if (Object.hasOwn(directions, event.key)) {
        const [dy, dx] = directions[event.key];
        const n = level.size;
        let row = Math.floor(cell / n) + dy;
        let col = (cell % n) + dx;
        while (row >= 0 && row < n && col >= 0 && col < n) {
          if (rules.validCell(level, row * n + col)) {
            focusCell(row * n + col);
            break;
          }
          row += dy;
          col += dx;
        }
      } else if (
        event.key === "Backspace" ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z")
      )
        undoStep();
      else return;
      event.preventDefault();
    });
    on(document, "visibilitychange", () => {
      checkpoint();
      updateControls();
    });
    on(document, "worktime:languagechange", render);
    on(window, "pagehide", () => {
      endDrag();
      stopClock();
      if (draft) save();
    });
    on(window, "pageshow", syncClock);
    function dispose() {
      if (disposed) return;
      disposed = true;
      endDrag();
      stopClock();
      if (draft) save();
      celebration.dispose();
      picker.dispose();
      root.remove();
    }
    signal.addEventListener("abort", dispose, { once: true });
    warning.hidden = !saveFailed;
    warning.textContent = common("saveFailed");
    if (level) open(level);
    else render();
    return {
      resize({ height }) {
        root.style.setProperty(
          "--number-path-height",
          Math.floor(height) + "px",
        );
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
