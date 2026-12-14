"use strict";
WorkTimeApp.games.register({
  id: "game-akari",
  create({ container, signal }) {
    const games = WorkTimeApp.games;
    const rules = games.akariRules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session();
    const id = "game-akari";
    const key = archive.keys[id];
    const t = (name, values) =>
      WorkTimeApp.i18n.t("games.akari." + name, values);
    const common = (name, values) =>
      WorkTimeApp.i18n.t("games.sudoku." + name, values);
    const sizeLabel = ({ size }) => `${size}×${size}`;
    let save = rules.fresh();
    let saveFailed = false;
    try {
      const raw = storage.getItem(key);
      if (raw !== null) save = archive.normalize(id, JSON.parse(raw));
    } catch {
      saveFailed = true;
    }

    const savedLegacy = rules.savedLegacy(save);
    const categories = rules.groups.map((group) => ({
      group,
      levels: rules.levels.filter((entry) => entry.group === group),
    }));
    if (savedLegacy.length)
      categories.push({ group: "legacy", levels: savedLegacy });
    const numbers = new Map(
      categories.flatMap(({ levels }) =>
        levels.map(({ id }, i) => [id, i + 1]),
      ),
    );

    const difficulty = (entry) =>
      entry.id.startsWith("tutorial-")
        ? t("tutorial")
        : common(["easy", "medium", "hard", "expert"][entry.tier - 1]);
    let level, puzzle, cells, state;
    let selected = 0;
    let tool = rules.BULB;
    let choosing = true;
    let paused = false;
    let suspended = false;
    let disposed = false;
    const history = [];
    const tiles = [];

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

    const root = node(container, "section", "game-session game-akari");
    const picker = games.createLevelPicker({
      container: root,
      id: "akari-levels",
      signal,
      onCategoryChange(group) {
        save.group = group;
        persist();
        renderPicker();
      },
      onSelectLevel: (id) => open(rules.byId.get(id)),
    });
    const play = node(root, "div", "akari-play");
    const stage = node(play, "div", "akari-stage");
    const board = node(stage, "div", "akari-board");
    board.setAttribute("role", "group");
    const cover = node(stage, "div", "akari-cover");
    const paintPause = games.createPauseCover(cover, signal);
    const rail = node(play, "aside", "akari-rail");
    const title = node(rail, "h3", "game-title");
    const nav = node(rail, "div", "akari-actions");
    const choose = button(nav, chooseLevel);
    const pause = button(nav, () => {
      paused = !paused;
      render();
      if (!paused) focusCell(selected);
    });
    const guide = node(rail, "p");
    const tools = node(rail, "div", "akari-actions");
    const bulb = button(tools, () => selectTool(rules.BULB));
    const mark = button(tools, () => selectTool(rules.MARK));
    const actions = node(rail, "div", "akari-actions");
    const undo = button(actions, undoMove);
    const restart = button(actions, () => prompt.open(restart));
    const progress = node(rail, "p", "akari-progress");
    const warning = node(rail, "p", "akari-warning");
    warning.setAttribute("role", "status");
    const resultHost = node(rail, "section", "akari-result");
    const result = WorkTimeApp.ui.mountGameResult(resultHost, signal);
    const celebration = games.createCelebration(signal);
    const help = games.createHelp({
      root: rail,
      controls: actions,
      signal,
      text: () => t("help"),
      onChange: render,
    });
    const prompt = games.createRestartPrompt({
      host: rail,
      signal,
      onConfirm: () => open(level, true),
    });

    function selectTool(next) {
      tool = next;
      render();
    }
    function playable() {
      return (
        !choosing &&
        !paused &&
        !suspended &&
        !disposed &&
        !state.solved &&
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
    }
    function renderPicker() {
      picker.update({
        selectedCategoryId: save.group,
        currentLevelId: level?.id,
        onReturn: level ? () => open(level) : null,
        canInteract: () => !suspended && !disposed,
        notice: saveFailed ? common("saveFailed") : "",
        categories: categories.map(({ group, levels }, order) => ({
          id: group,
          label: group === "legacy" ? t("legacy") : sizeLabel(levels[0]),
          order,
          progress: {
            completed: levels.filter(({ id }) => save.completed[id]).length,
            total: levels.length,
          },
        })),
        levels: [...rules.levels, ...savedLegacy].map((entry) => ({
          id: entry.id,
          categoryId: entry.group,
          number: numbers.get(entry.id),
          description:
            entry.group === "legacy" ? sizeLabel(entry) : difficulty(entry),
          label: `${common("level", { n: numbers.get(entry.id) })} · ${sizeLabel(entry)} · ${difficulty(entry)}`,
          completed: !!save.completed[entry.id],
          hasDraft:
            !!save.drafts[entry.id]?.some(Boolean) &&
            !(
              save.completed[entry.id] &&
              rules.inspect(rules.problem(entry), save.drafts[entry.id]).solved
            ),
        })),
      });
    }
    function chooseLevel() {
      celebration.stop();
      choosing = true;
      save.current = null;
      persist();
      render();
      picker.focusCategory(save.group);
    }
    function open(entry, reset = false, focus = true) {
      celebration.stop();
      level = entry;
      puzzle = rules.problem(entry);
      cells =
        (!reset && save.drafts[entry.id]) ||
        Array(entry.size ** 2).fill(rules.EMPTY);
      save.group = entry.group;
      save.current = entry.id;
      selected = puzzle.open[0];
      choosing = paused = false;
      tool = rules.BULB;
      history.length = 0;
      paintPause.reset();
      board.style.setProperty("--size", entry.size);
      const fragment = document.createDocumentFragment();
      tiles.length = 0;
      for (const [i, wall] of puzzle.walls.entries()) {
        const tile = node(fragment, "button", "akari-cell");
        tile.type = "button";
        tile.dataset.cell = String(i);
        if (wall !== null) {
          tile.classList.add("is-wall");
          tile.setAttribute("aria-disabled", "true");
          if (wall !== "#") tile.textContent = wall;
        } else {
          tile.append(games.createIcon("game-akari"));
          const cross = node(tile, "span", "akari-cross");
          cross.setAttribute("aria-hidden", "true");
          cross.textContent = "×";
        }
        tiles.push(tile);
      }
      board.replaceChildren(fragment);
      saveBoard();
      if (focus) {
        if (state.solved) result.focus("akari", "continue");
        else focusCell(selected);
      }
    }
    function position(i) {
      return {
        row: Math.floor(i / puzzle.size) + 1,
        col: (i % puzzle.size) + 1,
      };
    }
    function render() {
      picker.setVisible(choosing);
      play.hidden = choosing;
      if (choosing) {
        renderPicker();
        return;
      }
      const n = numbers.get(level.id);
      title.textContent = `${common("level", { n })} · ${sizeLabel(level)}`;
      choose.textContent = common("choose");
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = state.solved || suspended;
      const covered = !state.solved && (paused || suspended);
      paintPause(covered, common("paused"));
      cover.hidden = !covered;
      board.inert = covered || state.solved || help.isOpen();
      board.setAttribute("aria-label", t("board"));
      guide.textContent = level.id.startsWith("tutorial-")
        ? t("lesson" + level.id.slice("tutorial-".length))
        : t("controls");
      guide.hidden =
        tools.hidden =
        actions.hidden =
        progress.hidden =
          state.solved;
      bulb.textContent = t("bulb");
      bulb.setAttribute("aria-pressed", String(tool === rules.BULB));
      bulb.disabled = mark.disabled = restart.disabled = covered;
      mark.textContent = t("mark");
      mark.setAttribute("aria-pressed", String(tool === rules.MARK));
      undo.textContent = common("undo");
      undo.disabled = covered || !history.length;
      restart.textContent = common("restart");
      progress.textContent = t("progress", {
        lit: state.lit.size,
        total: puzzle.open.length,
      });
      warning.hidden = !saveFailed;
      warning.textContent = common("saveFailed");
      for (const [i, tile] of tiles.entries()) {
        const wall = puzzle.walls[i];
        const lit = state.lit.has(i);
        const conflict = state.conflicts.has(i) || state.excess.has(i);
        const matched = state.matched.has(i);
        const value = cells[i];
        tile.tabIndex = i === selected ? 0 : -1;
        tile.classList.toggle("is-lit", lit);
        tile.classList.toggle("is-bulb", value === rules.BULB);
        tile.classList.toggle("is-mark", value === rules.MARK);
        tile.classList.toggle("is-matched", matched);
        tile.classList.toggle("is-conflict", conflict);
        const label =
          wall === null
            ? t(
                value === rules.BULB
                  ? "bulb"
                  : value === rules.MARK
                    ? "mark"
                    : lit
                      ? "lit"
                      : "dark",
              )
            : t(wall === "#" ? "wall" : "clue", { n: wall });
        tile.setAttribute(
          "aria-label",
          [
            t("position", position(i)),
            label,
            conflict ? t("invalid") : matched ? t("matched") : "",
          ]
            .filter(Boolean)
            .join(" · "),
        );
      }
      help.refresh();
      resultHost.hidden = !state.solved;
      if (state.solved) {
        const sequence = level.group === "legacy" ? savedLegacy : rules.levels;
        const next = sequence[sequence.indexOf(level) + 1];
        result.update({
          game: "akari",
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
    }

    function focusCell(i) {
      tiles[selected].tabIndex = -1;
      selected = i;
      tiles[i].tabIndex = 0;
      tiles[i].focus({ preventScroll: true });
    }
    function saveBoard() {
      state = rules.inspect(puzzle, cells);
      if (state.solved) save.completed[level.id] = true;
      if (cells.some(Boolean)) save.drafts[level.id] = cells;
      else delete save.drafts[level.id];
      persist();
      render();
    }
    function changeCell(i, value) {
      if (!playable() || puzzle.walls[i] !== null) return;
      if (value === cells[i]) value = rules.EMPTY;
      if (value === cells[i]) return;
      history.push({ i, value: cells[i] });
      cells[i] = value;
      saveBoard();
      if (state.solved) {
        celebration.play(stage);
        result.focus("akari", "continue");
      }
    }
    function undoMove() {
      if (!playable() || !history.length) return;
      const { i, value } = history.pop();
      cells[i] = value;
      saveBoard();
      focusCell(i);
    }
    function cellAt(target) {
      return target.closest(".akari-cell")?.dataset.cell;
    }
    on(board, "click", (event) => {
      const cell = cellAt(event.target);
      if (cell === undefined || !playable()) return;
      focusCell(Number(cell));
      changeCell(Number(cell), tool);
    });
    on(board, "contextmenu", (event) => {
      const cell = cellAt(event.target);
      if (
        cell === undefined ||
        !playable() ||
        puzzle.walls[Number(cell)] !== null
      )
        return;
      event.preventDefault();
      focusCell(Number(cell));
      changeCell(Number(cell), rules.MARK);
    });
    on(board, "keydown", (event) => {
      const cell = cellAt(event.target);
      if (cell === undefined || !playable()) return;
      const i = Number(cell);
      const { row, col } = position(i);
      const { size } = puzzle;
      const moves = {
        ArrowUp: i - size * Number(row > 1),
        ArrowDown: i + size * Number(row < size),
        ArrowLeft: i - Number(col > 1),
        ArrowRight: i + Number(col < size),
      };
      if (Object.hasOwn(moves, event.key)) focusCell(moves[event.key]);
      else if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "z"
      )
        undoMove();
      else if (event.key.toLowerCase() === "x") {
        if (!event.repeat) changeCell(i, rules.MARK);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        changeCell(i, rules.EMPTY);
      } else return;
      event.preventDefault();
    });
    on(document, "worktime:languagechange", render);

    function dispose() {
      if (disposed) return;
      disposed = true;
      picker.dispose();
      celebration.dispose();
      root.remove();
    }
    signal.addEventListener("abort", dispose, { once: true });
    if (save.current) open(rules.byId.get(save.current), false, false);
    else render();
    return {
      resize({ height }) {
        root.style.setProperty("--akari-height", Math.floor(height) + "px");
      },
      pause() {
        suspended = true;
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
