"use strict";
WorkTimeApp.games.register({
  id: "game-queens",
  create({ container, signal }) {
    const games = WorkTimeApp.games;
    const { queensRules: rules, queensSolver: solver } = games;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const key = archive.keys["game-queens"];
    const t = (name, args) => WorkTimeApp.i18n.t("games.queens." + name, args);
    const common = (name, args) =>
      WorkTimeApp.i18n.t("games.sudoku." + name, args);
    let save = rules.fresh();
    let saveFailed = false;
    try {
      const raw = storage.getItem(key);
      if (raw !== null)
        save = archive.normalize("game-queens", JSON.parse(raw));
    } catch {
      saveFailed = true;
    }

    const savedLegacy = rules.legacy.filter(
      ({ id }) => save.drafts[id] || save.completed[id],
    );
    const levels = [...WorkTimeApp.data.queens, ...savedLegacy];
    const grouped = new Map(
      rules.groups.map((group) => [
        group,
        levels.filter((level) => level.group === group),
      ]),
    );
    if (savedLegacy.length) grouped.set("legacy", savedLegacy);
    let level = rules.byId.get(save.current);
    let draft;
    let choosing = !level;
    let paused = false;
    let suspended = false;
    let disposed = false;
    let solved = false;
    let focusIndex = 0;
    let tool = 1;
    let started = null;
    let timer;
    let cells = [];
    const history = [];
    const celebration = games.createCelebration(signal);

    function node(parent, tag, className = "") {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      parent.append(element);
      return element;
    }
    function on(target, event, handler) {
      target.addEventListener(event, handler, { signal });
    }
    function button(parent, action, handler) {
      const control = node(parent, "button", "game-button");
      control.type = "button";
      control.dataset.queensAction = action;
      on(control, "click", () => {
        if (!disposed && !suspended) handler(control);
      });
      return control;
    }

    const root = node(container, "section", "game-session game-queens");
    const catalog = games.createLevelPicker({
      container: root,
      id: "queens-levels",
      signal,
      onCategoryChange(group) {
        if (!choosing || suspended || !grouped.has(group)) return;
        save.group = group;
        persist();
        renderCatalog();
      },
      onSelectLevel(id) {
        if (choosing && !suspended && rules.byId.has(id))
          open(rules.byId.get(id));
      },
    });
    const play = node(root, "div", "queens-play");
    const stage = node(play, "div", "queens-stage");
    const frame = node(stage, "div", "queens-frame");
    const board = node(frame, "div", "queens-board");
    board.setAttribute("role", "group");
    const cover = node(frame, "div", "queens-cover");
    const paintPause = games.createPauseCover(cover, signal);
    const rail = node(play, "aside", "queens-rail");
    const controls = node(rail, "div", "queens-controls");
    const title = node(controls, "h3", "game-title");
    const meters = node(controls, "div", "queens-meters");
    function stat() {
      const box = node(meters, "div", "game-stat");
      return { label: node(box, "span"), value: node(box, "strong") };
    }
    const progress = stat();
    const clock = stat();
    const actions = node(controls, "div", "queens-actions");
    const pause = button(actions, "pause", () => {
      paused = !paused;
      checkpoint();
      render();
      if (!paused) focusCell(focusIndex);
    });
    const choose = button(actions, "choose", chooseLevel);
    const toolbar = node(controls, "div", "queens-toolbar");
    const queen = button(toolbar, "queen", () => setTool(1));
    const cross = button(toolbar, "cross", () => setTool(2));
    const erase = button(toolbar, "erase", () => setTool(0));
    const undo = button(toolbar, "undo", undoEdit);
    const utilities = node(controls, "div", "queens-actions queens-utilities");
    const restart = button(utilities, "restart", (source) =>
      prompt.open(source),
    );
    const lesson = node(controls, "p", "queens-lesson");
    const warning = node(controls, "p", "queens-warning");
    warning.setAttribute("role", "status");
    const resultHost = node(controls, "section", "queens-result");
    const result = WorkTimeApp.ui.mountGameResult(resultHost, signal);
    const help = games.createHelp({
      root: rail,
      controls: utilities,
      signal,
      text: () => t("help"),
      onChange: modalChanged,
    });
    const prompt = games.createRestartPrompt({
      host: rail,
      signal,
      labels: () => ({
        title: common("confirm"),
        cancel: common("cancel"),
        accept: common("reset"),
      }),
      onOpen() {
        stopClock();
        persist();
        board.inert = true;
      },
      onCancel: modalChanged,
      onConfirm: () => open(level, true),
    });

    function playable() {
      return Boolean(
        draft &&
        !choosing &&
        !solved &&
        !paused &&
        !suspended &&
        !disposed &&
        !signal.aborted &&
        !document.hidden &&
        !help.isOpen() &&
        !prompt.isOpen(),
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
      clock.value.textContent = format(elapsed());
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
    function persist() {
      try {
        const snapshot =
          started === null
            ? save
            : {
                ...save,
                drafts: {
                  ...save.drafts,
                  [level.id]: { ...draft, elapsed: elapsed() },
                },
              };
        storage.setItem(key, JSON.stringify(snapshot));
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
      paintWarning();
    }
    function paintWarning() {
      warning.textContent = saveFailed ? common("saveFailed") : "";
      warning.hidden = !saveFailed;
    }
    function checkpoint() {
      syncClock();
      if (draft) persist();
    }
    function modalChanged() {
      checkpoint();
      board.inert = !playable();
    }

    const number = (entry) => grouped.get(entry.group).indexOf(entry) + 1;
    const sizeOf = (entry) => entry.rows.length + "×" + entry.rows.length;
    const difficulty = (entry) =>
      entry.lesson
        ? t("tutorial")
        : common(["easy", "medium", "hard", "expert"][entry.grade - 1]);
    function renderCatalog() {
      catalog.update({
        selectedCategoryId: save.group,
        currentLevelId: level?.id,
        notice: saveFailed ? common("saveFailed") : "",
        categories: [...grouped.keys()].map((id, order) => ({
          id,
          order,
          label: id === "legacy" ? t("legacy") : sizeOf(grouped.get(id)[0]),
          progress: {
            completed: grouped
              .get(id)
              .filter((entry) => Boolean(save.completed[entry.id])).length,
            total: grouped.get(id).length,
          },
        })),
        levels: levels.map((entry) => {
          const n = number(entry);
          const size = sizeOf(entry);
          const best = save.completed[entry.id];
          const unfinished = save.drafts[entry.id];
          return {
            id: entry.id,
            categoryId: entry.group,
            number: n,
            description: entry.group === "legacy" ? size : difficulty(entry),
            label:
              common("level", { n }) + " · " + size + " · " + difficulty(entry),
            completed: Boolean(best),
            hasDraft: Boolean(
              unfinished &&
              unfinished.cells.some(Boolean) &&
              !rules.won(entry, unfinished.cells),
            ),
            ...(best && {
              bestTime: {
                text: format(best.elapsed),
                label: t("best") + " " + format(best.elapsed),
              },
            }),
          };
        }),
        onReturn: level ? () => open(level) : null,
      });
    }
    function chooseLevel() {
      stopClock();
      choosing = true;
      paused = false;
      save.current = null;
      celebration.stop();
      persist();
      render();
      catalog.focusCategory(save.group);
    }
    function open(entry, reset = false) {
      if (disposed || suspended || signal.aborted) return;
      stopClock();
      celebration.stop();
      paintPause.reset();
      level = entry;
      save.current = entry.id;
      save.group = entry.group;
      if (reset || !save.drafts[entry.id])
        save.drafts[entry.id] = rules.newDraft(entry);
      draft = save.drafts[entry.id];
      choosing = paused = false;
      solved = rules.won(level, draft.cells);
      history.length = 0;
      tool = 1;
      focusIndex = 0;
      buildBoard();
      syncClock();
      persist();
      render();
      if (solved) result.focus("queens", "continue");
      else focusCell(focusIndex);
    }

    function buildBoard() {
      const { size, cells: coordinates, groups } = solver.model(level);
      const fragment = document.createDocumentFragment();
      play.style.setProperty("--queens-n", size);
      // Show regions in reading order. Seed IDs encode the solution row.
      const labels = new Map();
      cells = coordinates.map(({ row, column, region }, index) => {
        if (!labels.has(region)) labels.set(region, labels.size);
        const label = labels.get(region);
        const cell = node(fragment, "button", "queens-cell");
        cell.type = "button";
        cell.dataset.region = label;
        cell.dataset.queensCell = index;
        const fixed = level.givens.includes(index);
        if (groups[2 * size + region].cells[0] === index) {
          const letter = node(cell, "span", "queens-region-letter");
          letter.textContent = String.fromCharCode(65 + label);
          letter.setAttribute("aria-hidden", "true");
        }
        const mark = node(cell, "span", "queens-mark");
        mark.setAttribute("aria-hidden", "true");
        const crown = node(mark, "span", "queens-crown");
        crown.append(games.createIcon("game-queens"));
        const x = node(mark, "span");
        x.textContent = "×";
        // Put the strong border on one side of each region boundary.
        cell.classList.toggle(
          "queens-edge-top",
          row > 0 && coordinates[index - size].region !== region,
        );
        cell.classList.toggle(
          "queens-edge-left",
          column > 0 && coordinates[index - 1].region !== region,
        );
        on(cell, "click", () => {
          if (!playable()) return;
          focusCell(index);
          edit(index, tool);
        });
        on(cell, "contextmenu", (event) => {
          event.preventDefault();
          if (!playable()) return;
          focusCell(index);
          edit(index, 2);
        });
        on(cell, "keydown", (event) => handleKey(event, index, size));
        return { cell, crown, x, fixed, row, column, region: label };
      });
      board.replaceChildren(fragment);
    }
    function focusCell(index) {
      cells[focusIndex].cell.tabIndex = -1;
      focusIndex = index;
      cells[index].cell.tabIndex = 0;
      cells[index].cell.focus({ preventScroll: true });
    }
    function handleKey(event, index, size) {
      if (!playable() || event.altKey) return;
      const { row, column } = cells[index];
      const moves = {
        ArrowUp: index - size * Number(row > 0),
        ArrowDown: index + size * Number(row + 1 < size),
        ArrowLeft: index - Number(column > 0),
        ArrowRight: index + Number(column + 1 < size),
      };
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() !== "z") return;
        undoEdit();
      } else if (Object.hasOwn(moves, event.key)) focusCell(moves[event.key]);
      else {
        const value = { " ": 1, x: 2, Delete: 0, Backspace: 0 };
        const press =
          event.key.length === 1 ? event.key.toLowerCase() : event.key;
        if (!Object.hasOwn(value, press)) return;
        if (!event.repeat) edit(index, value[press]);
      }
      event.preventDefault();
    }
    function setTool(value) {
      tool = value;
      paintTools();
    }
    function edit(index, value) {
      if (!playable() || cells[index].fixed) return;
      const before = draft.cells[index];
      const next = before === value ? 0 : value;
      if (next === before) return;
      history.push({ index, before });
      draft.cells[index] = next;
      afterEdit();
    }
    function undoEdit() {
      if (!playable() || !history.length) return;
      const { index, before } = history.pop();
      draft.cells[index] = before;
      afterEdit();
    }
    function afterEdit() {
      solved = rules.won(level, draft.cells);
      if (solved) {
        stopClock();
        save.completed[level.id] = rules.complete(
          save.completed[level.id],
          draft,
        );
      }
      persist();
      render();
      if (solved) {
        celebration.play(stage);
        result.focus("queens", "continue");
      }
    }

    function paintBoard() {
      const conflicts = rules.conflicts(level, draft.cells);
      cells.forEach(({ cell, crown, x, fixed, row, column, region }, index) => {
        const value = fixed ? 1 : draft.cells[index];
        crown.hidden = value !== 1;
        x.hidden = value !== 2;
        cell.tabIndex = index === focusIndex ? 0 : -1;
        cell.classList.toggle("is-fixed", fixed);
        cell.classList.toggle("is-conflicting", conflicts.has(index));
        cell.setAttribute(
          "aria-label",
          t("cell", {
            row: row + 1,
            column: column + 1,
            region: String.fromCharCode(65 + region),
            state: t(fixed ? "fixed" : ["empty", "queen", "crossed"][value]),
          }) + (conflicts.has(index) ? " · " + t("conflict") : ""),
        );
        cell.setAttribute("aria-disabled", String(fixed));
      });
    }
    function paintTools() {
      for (const [value, control] of [erase, queen, cross].entries())
        control.setAttribute("aria-pressed", String(tool === value));
      queen.textContent = t("place");
      cross.textContent = t("cross");
      erase.textContent = common("erase");
      undo.textContent = common("undo");
      undo.disabled = !history.length;
    }
    function paintResult() {
      const next = grouped.get(level.group)[number(level)];
      const best = save.completed[level.id];
      result.update({
        game: "queens",
        title: common("won"),
        detail: t("best") + " " + format(best?.elapsed ?? draft.elapsed),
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
    function render() {
      if (disposed || signal.aborted) return;
      catalog.setVisible(choosing);
      play.hidden = choosing;
      paintWarning();
      if (choosing) {
        renderCatalog();
        return;
      }
      title.textContent =
        difficulty(level) +
        " · " +
        common("level", { n: number(level) }) +
        " · " +
        sizeOf(level);
      const placed =
        level.givens.length + draft.cells.filter((cell) => cell === 1).length;
      progress.label.textContent = t("queen");
      progress.value.textContent = placed + " / " + level.rows.length;
      clock.label.textContent = common("time");
      paintTime();
      choose.textContent = common("choose");
      restart.textContent = common("restart");
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = solved;
      lesson.hidden = !level.lesson || solved;
      lesson.textContent = level.lesson ? t("lesson" + level.lesson) : "";
      board.setAttribute("aria-label", t("board", { size: sizeOf(level) }));
      board.inert = !playable();
      paintPause(!solved && (paused || suspended), common("paused"));
      cover.hidden = solved || !(paused || suspended);
      toolbar.hidden = utilities.hidden = solved;
      toolbar.inert = utilities.inert = paused || suspended;
      paintBoard();
      paintTools();
      help.refresh();
      resultHost.hidden = !solved;
      if (solved) paintResult();
    }

    on(document, "visibilitychange", () => {
      checkpoint();
      board.inert = !playable();
    });
    on(window, "pagehide", () => {
      stopClock();
      if (draft) persist();
    });
    on(window, "pageshow", syncClock);
    on(document, "worktime:languagechange", render);
    function dispose() {
      if (disposed) return;
      disposed = true;
      stopClock();
      if (draft) persist();
      catalog.dispose();
      celebration.dispose();
      root.remove();
    }
    signal.addEventListener("abort", dispose, { once: true });
    if (level) open(level);
    else render();
    return {
      resize({ height }) {
        root.style.setProperty("--queens-height", Math.floor(height) + "px");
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
