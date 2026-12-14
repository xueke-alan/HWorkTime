"use strict";
WorkTimeApp.games.register({
  id: "game-shikaku",
  create({ container, signal }) {
    const games = WorkTimeApp.games;
    const rules = games.shikakuRules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const key = archive.keys["game-shikaku"];
    const t = (id, args) => WorkTimeApp.i18n.t("games.shikaku." + id, args);
    const common = (id, args) => WorkTimeApp.i18n.t("games.sudoku." + id, args);
    const sizeLabel = ({ rows, cols }) => `${rows}×${cols}`;
    let saveFailed = false;
    let save = rules.fresh();
    try {
      const raw = storage.getItem(key);
      if (raw !== null)
        save = archive.normalize("game-shikaku", JSON.parse(raw));
    } catch {
      saveFailed = true;
    }

    const savedLegacy = rules.legacy.filter(
      ({ id }) => save.drafts[id] || save.completed[id],
    );
    const levels = [...rules.levels, ...savedLegacy];
    const categories = new Map(
      rules.groups.map((group) => [
        group,
        levels.filter((level) => level.group === group),
      ]),
    );
    if (savedLegacy.length) categories.set("legacy", savedLegacy);
    const numbers = new Map(
      [...categories.values()].flatMap((levels) =>
        levels.map(({ id }, i) => [id, i + 1]),
      ),
    );

    let level, regions, digits, colors, owners, occupied, complete;
    let regionLayer;
    let choosing = true;
    let paused = false;
    let suspended = false;
    let disposed = false;
    let selected = 0;
    let anchor = -1;
    let gesture = null;
    let message = null;
    const history = [];
    const cells = [];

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
      on(element, "click", action);
      return element;
    }

    const root = node(container, "section", "game-session game-shikaku");
    const catalog = games.createLevelPicker({
      container: root,
      id: "shikaku-levels",
      signal,
      onCategoryChange(group) {
        save.group = group;
        persist();
        renderCatalog();
      },
      onSelectLevel(id) {
        open(rules.byId.get(id));
      },
    });
    const play = node(root, "div", "shikaku-play");
    const stage = node(play, "div", "shikaku-stage");
    const board = node(stage, "div", "shikaku-board");
    board.setAttribute("role", "group");
    const cover = node(stage, "div", "shikaku-cover");
    const paintPause = games.createPauseCover(cover, signal);
    const rail = node(play, "aside", "shikaku-rail");
    const title = node(rail, "h3", "game-title");
    const nav = node(rail, "div", "shikaku-actions");
    const choose = button(nav, chooseLevel);
    const pause = button(nav, () => {
      paused = !paused;
      cancelSelection();
      render();
      if (!paused) focusCell(selected);
    });
    const guide = node(rail, "p", "shikaku-guide");
    const actions = node(rail, "div", "shikaku-actions");
    const undo = button(actions, undoEdit);
    const restart = button(actions, () => prompt.open(restart));
    const feedback = node(rail, "p", "shikaku-feedback");
    feedback.setAttribute("role", "status");
    const warning = node(rail, "p", "shikaku-warning");
    warning.setAttribute("role", "status");
    const resultHost = node(rail, "section", "shikaku-result");
    const result = WorkTimeApp.ui.mountGameResult(resultHost, signal);
    const celebration = games.createCelebration(signal);
    const help = games.createHelp({
      root: rail,
      controls: actions,
      signal,
      text: () => t("help"),
      onChange() {
        cancelSelection();
        render();
      },
    });
    const prompt = games.createRestartPrompt({
      host: rail,
      signal,
      onOpen() {
        cancelSelection();
      },
      onConfirm() {
        open(level, true);
      },
    });

    function playable() {
      return (
        !choosing &&
        !paused &&
        !suspended &&
        !complete &&
        !disposed &&
        !signal.aborted &&
        !document.hidden &&
        !help.isOpen() &&
        !prompt.isOpen()
      );
    }
    function persist() {
      try {
        storage.setItem(key, JSON.stringify(save));
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
      warning.hidden = !saveFailed;
      warning.textContent = common("saveFailed");
    }
    function renderCatalog() {
      catalog.update({
        selectedCategoryId: save.group,
        currentLevelId: level?.id,
        onReturn: level ? () => open(level) : null,
        canInteract: () => !suspended && !disposed,
        notice: saveFailed ? common("saveFailed") : "",
        categoryGroups: [
          { id: "tutorial", separatorAfter: true },
          { id: "rated" },
        ],
        categories: [...categories].map(([group, levels], order) => ({
          id: group,
          label:
            group === "tutorial" || group === "legacy"
              ? t(group)
              : group.includes("x")
                ? sizeLabel(levels[0])
                : common(group),
          groupId: group === "tutorial" ? group : "rated",
          order,
          progress: {
            completed: levels.filter(({ id }) => save.completed[id]).length,
            total: levels.length,
          },
        })),
        levels: levels.map((entry) => ({
          id: entry.id,
          categoryId: entry.group,
          number: numbers.get(entry.id),
          description: sizeLabel(entry),
          label: `${common("level", { n: numbers.get(entry.id) })} · ${sizeLabel(entry)}`,
          completed: !!save.completed[entry.id],
          hasDraft:
            !!save.drafts[entry.id]?.length &&
            !isComplete(entry, save.drafts[entry.id]),
        })),
      });
    }
    function chooseLevel() {
      cancelSelection();
      celebration.stop();
      choosing = true;
      save.current = null;
      persist();
      render();
      catalog.focusCategory(save.group);
    }

    function open(entry, reset = false, focus = true) {
      cancelSelection();
      celebration.stop();
      level = entry;
      digits = new Map(entry.clues);
      colors = new Map(entry.clues.map(([i], n) => [i, n % 8]));
      if (reset || !save.drafts[entry.id]) save.drafts[entry.id] = [];
      regions = save.drafts[entry.id];
      save.group = entry.group;
      save.current = entry.id;
      selected = 0;
      choosing = paused = false;
      message = null;
      history.length = 0;
      paintPause.reset();
      play.style.setProperty("--rows", entry.rows);
      play.style.setProperty("--cols", entry.cols);
      const fragment = document.createDocumentFragment();
      cells.length = 0;
      for (let i = 0; i < entry.rows * entry.cols; i++) {
        const cell = node(fragment, "button", "shikaku-cell");
        cell.type = "button";
        cell.dataset.cell = String(i);
        cell.textContent = digits.get(i) ?? "";
        cells.push(cell);
      }
      regionLayer = node(fragment, "div", "shikaku-regions");
      regionLayer.setAttribute("aria-hidden", "true");
      board.replaceChildren(fragment);
      paintRegions();
      if (complete) save.completed[entry.id] = true;
      persist();
      render();
      if (focus) {
        if (complete) result.focus("shikaku", "continue");
        else focusCell(selected);
      }
    }

    // All committed rectangles are disjoint and contain different clues.
    const isComplete = (entry, draft) => draft.length === entry.clues.length;
    function paintRegions() {
      owners = Array(cells.length).fill(-1);
      occupied = 0n;
      regionLayer.replaceChildren();
      for (const [i, [a, b]] of regions.entries()) {
        const rect = rules.rectangle(level.cols, a, b);
        for (const cell of rect.cells) owners[cell] = i;
        occupied |= rect.mask;
        const clue = rect.cells.find((cell) => digits.has(cell));
        const region = node(regionLayer, "div", "shikaku-region");
        region.dataset.color = colors.get(clue);
        region.style.gridArea = `${rect.top + 1} / ${rect.left + 1} / ${rect.bottom + 2} / ${rect.right + 2}`;
      }
      complete = isComplete(level, regions);
      paintLabels();
    }

    function coordinates(i) {
      return { row: Math.floor(i / level.cols) + 1, col: (i % level.cols) + 1 };
    }
    function paintLabels() {
      for (const [i, cell] of cells.entries()) {
        cell.tabIndex = selected === i ? 0 : -1;
        const position = t("position", coordinates(i));
        const label = digits.has(i) ? t("clue", { n: digits.get(i) }) : "";
        cell.setAttribute(
          "aria-label",
          [position, label, owners[i] >= 0 ? t("covered") : ""]
            .filter(Boolean)
            .join(" · "),
        );
      }
    }
    function paintSelection(end = anchor) {
      const preview =
        anchor >= 0 && end >= 0
          ? rules.rectangle(level.cols, anchor, end)
          : null;
      const marked = new Set(preview?.cells);
      const blocked = Boolean(
        preview && rules.assess(level, preview, occupied),
      );
      for (const [i, cell] of cells.entries()) {
        cell.classList.toggle("is-anchor", anchor === i);
        cell.classList.toggle("is-preview", marked.has(i));
        cell.classList.toggle("is-invalid", blocked && marked.has(i));
      }
    }
    function render() {
      catalog.setVisible(choosing);
      play.hidden = choosing;
      if (choosing) {
        renderCatalog();
        return;
      }
      const n = numbers.get(level.id);
      title.textContent = `${common("level", { n })} · ${sizeLabel(level)}`;
      choose.textContent = common("choose");
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = complete || suspended;
      guide.textContent =
        level.group === "tutorial" ? t("lesson" + n) : t("controls");
      guide.hidden = complete;
      actions.hidden = complete;
      undo.textContent = common("undo");
      undo.disabled = !history.length || paused || suspended;
      restart.textContent = common("restart");
      warning.hidden = !saveFailed;
      warning.textContent = common("saveFailed");
      feedback.hidden = !message || complete;
      feedback.textContent = message ? t(message) : "";
      board.setAttribute("aria-label", t("board"));
      board.inert = complete || paused || suspended || help.isOpen();
      const covered = !complete && (paused || suspended);
      paintPause(covered, common("paused"));
      cover.hidden = !covered;
      resultHost.hidden = !complete;
      help.refresh();
      if (complete) {
        const sequence = level.group === "legacy" ? savedLegacy : rules.levels;
        const next = sequence[sequence.indexOf(level) + 1];
        result.update({
          game: "shikaku",
          title: t("solved"),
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
      paintLabels();
      paintSelection();
    }

    function focusCell(i) {
      if (cells[selected]) cells[selected].tabIndex = -1;
      selected = i;
      cells[i].tabIndex = 0;
      cells[i].focus({ preventScroll: true });
    }
    function cancelSelection() {
      const id = gesture?.id;
      gesture = null;
      anchor = -1;
      if (id !== undefined && board.hasPointerCapture(id))
        board.releasePointerCapture(id);
      paintSelection();
    }
    function place(a, b) {
      const rect = rules.rectangle(level.cols, a, b);
      const error = rules.assess(level, rect, occupied);
      anchor = -1;
      if (error) {
        message = error;
        render();
        return;
      }
      update([...regions, [rect.cells[0], rect.cells.at(-1)]]);
    }
    function remove(i) {
      if (owners[i] < 0) return;
      update(regions.filter((_, index) => index !== owners[i]));
    }
    function update(next) {
      history.push(regions);
      writeRegions(next);
      if (complete) {
        celebration.play(stage);
        result.focus("shikaku", "continue");
      }
    }
    function writeRegions(next) {
      cancelSelection();
      message = null;
      regions = next;
      save.drafts[level.id] = regions;
      paintRegions();
      if (complete) save.completed[level.id] = true;
      persist();
      render();
    }
    function undoEdit() {
      if (playable() && history.length) writeRegions(history.pop());
    }
    function tap(i) {
      if (anchor >= 0) place(anchor, i);
      else if (owners[i] >= 0) remove(i);
      else if (digits.get(i) === 1) place(i, i);
      else {
        message = null;
        anchor = i;
        render();
      }
    }
    const cellAt = (target) =>
      target?.classList.contains("shikaku-cell") && board.contains(target)
        ? Number(target.dataset.cell)
        : -1;
    on(board, "pointerdown", (event) => {
      const i = cellAt(event.target);
      if (i < 0 || event.button !== 0 || gesture || !playable()) return;
      event.preventDefault();
      focusCell(i);
      gesture = { id: event.pointerId, first: i, dragged: false };
      board.setPointerCapture(event.pointerId);
    });
    on(board, "pointermove", (event) => {
      if (gesture?.id !== event.pointerId) return;
      const i = cellAt(document.elementFromPoint(event.clientX, event.clientY));
      if (i >= 0 && i !== gesture.first) gesture.dragged = true;
      if (gesture.dragged) {
        message = null;
        anchor = gesture.first;
        paintSelection(i);
      }
    });
    on(board, "pointerup", (event) => {
      if (gesture?.id !== event.pointerId) return;
      const { first, dragged } = gesture;
      gesture = null;
      if (board.hasPointerCapture(event.pointerId))
        board.releasePointerCapture(event.pointerId);
      const end = cellAt(
        document.elementFromPoint(event.clientX, event.clientY),
      );
      if (!playable() || end < 0) cancelSelection();
      else if (dragged || end !== first) place(first, end);
      else tap(first);
    });
    for (const event of ["pointercancel", "lostpointercapture"])
      on(board, event, (e) => {
        if (gesture?.id === e.pointerId) cancelSelection();
      });
    on(board, "click", (e) => {
      const i = cellAt(e.target);
      if (!e.detail && i >= 0 && playable()) tap(i);
    });
    on(board, "keydown", (event) => {
      const i = cellAt(event.target);
      if (i < 0 || !playable() || gesture) return;
      const { row, col } = coordinates(i);
      const { rows, cols } = level;
      const moves = {
        ArrowUp: i - cols * Number(row > 1),
        ArrowDown: i + cols * Number(row < rows),
        ArrowLeft: i - Number(col > 1),
        ArrowRight: i + Number(col < cols),
      };
      if (Object.hasOwn(moves, event.key)) {
        const target = moves[event.key];
        focusCell(target);
        paintSelection(target);
      } else if (event.key === "Escape" && anchor >= 0) {
        cancelSelection();
        event.stopPropagation();
      } else if (event.key === "Delete" || event.key === "Backspace") {
        remove(i);
      } else if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "z"
      ) {
        undoEdit();
      } else if (event.key === " " || event.key === "Enter") {
        if (!event.repeat) tap(i);
      } else return;
      event.preventDefault();
    });
    on(document, "visibilitychange", () => {
      if (document.hidden) cancelSelection();
    });
    on(document, "worktime:languagechange", render);

    function dispose() {
      if (disposed) return;
      disposed = true;
      cancelSelection();
      catalog.dispose();
      celebration.dispose();
      root.remove();
    }
    signal.addEventListener("abort", dispose, { once: true });
    if (save.current) open(rules.byId.get(save.current), false, false);
    else render();
    return {
      resize({ height }) {
        root.style.setProperty("--shikaku-height", Math.floor(height) + "px");
      },
      pause() {
        suspended = true;
        cancelSelection();
        celebration.stop();
        render();
      },
      resume() {
        suspended = false;
        render();
      },
      dispose,
    };
  },
});
