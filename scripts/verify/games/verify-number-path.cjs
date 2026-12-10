"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const {
  analyze,
  findContinuation,
} = require("../../lib/number-path-solver.cjs");
const {
  gateLayout,
  gateFork,
  markedGateFork,
} = require("../../lib/number-path-gates.cjs");
const { signature } = require("../../number-path/generate.cjs");
const { offlineResources } = require("../../lib/offline-resources.cjs");

const workspace = path.resolve(__dirname, "../../..");
const root = process.argv.includes("--published")
  ? path.join(workspace, "_site")
  : workspace;
const read = (asset) => fs.readFileSync(path.join(root, asset), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const id = "game-number-path";
const dom = new JSDOM('<main id="host"></main>', {
  url: "https://hworktime.test",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
const app = (window.WorkTimeApp = { data: {}, services: {} });
const load = (asset) =>
  vm.runInContext(read(asset), dom.getInternalVMContext(), { filename: asset });

function verifyGatePrefix(
  level,
  solution,
  { prefix, preview, opened, rerouted },
) {
  const { id, size, clues } = level;
  assert.notEqual(prefix.at(-1), solution[prefix.length - 1], id);
  assert.deepEqual(
    prefix.slice(0, -1),
    solution.slice(0, prefix.length - 1),
    id,
  );
  assert.deepEqual(preview.slice(0, prefix.length), prefix, id);
  assert.equal(
    preview.length,
    prefix.length + 3,
    `${id} has a plausible continuation after the fork`,
  );
  assert.equal(
    findContinuation(level, prefix),
    undefined,
    `${id} wrong fork is impossible under the original rules`,
  );
  assert.deepEqual(rerouted.slice(0, prefix.length), prefix, id);
  assert.equal(rerouted.length, size ** 2, id);
  assert.deepEqual(
    rerouted.filter((cell) => clues.includes(cell)),
    clues,
    id,
  );
  assert.equal(
    Math.abs(rerouted.indexOf(opened[0]) - rerouted.indexOf(opened[1])),
    1,
    `${id} uses the extra gate`,
  );
}

function verifyRoute(rules, board, route) {
  const prefix = [];
  for (const cell of route) {
    assert.equal(
      rules.canExtend(board, prefix, cell),
      null,
      `${board.id} follows the runtime rules`,
    );
    prefix.push(cell);
  }
  assert.equal(prefix.length, board.count, board.id);
  assert.ok(rules.won(board, prefix), board.id);
}

async function verify() {
  load("assets/js/games/registry.js");
  load("assets/js/games/catalog.js");
  const entry = app.games.get(id);
  assert.ok(entry?.lazy, "Number Path has an entry in the lazy games catalog");
  const off = offlineResources(root).find((game) => game.id === id);
  for (const asset of [...entry.rules, entry.source, entry.style]) {
    assert.ok(
      off.assets.includes(asset),
      `${asset} is in the offline game pack`,
    );
    assert.equal(
      read(asset),
      fs.readFileSync(path.join(workspace, asset), "utf8"),
    );
  }
  assert.ok(read("index.html").includes('id="icon-game-number-path"'));
  for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    load(`assets/js/locales/runtime/${locale}.js`);
    load(`assets/js/locales/runtime/games/${locale}.js`);
    const messages = app.data.locales[locale];
    assert.ok(messages[entry.nameKey]);
    assert.ok(messages[entry.descriptionKey]);
    assert.ok(messages["games.numberPath.marked-gates"]);
    assert.ok(messages["games.numberPath.marked-gatesHint"]);
    const gameMessages = Object.entries(messages).filter(([key]) =>
      key.startsWith("games.numberPath."),
    );
    assert.equal(gameMessages.length, 52);
    assert.equal(messages["games.numberPath.nextNumber"], undefined);
    assert.equal(messages["games.numberPath.gatesHint"], undefined);
    assert.ok(
      gameMessages.every(([, text]) => typeof text === "string" && text.length),
    );
  }
  entry.rules.forEach(load);
  load(entry.source);
  load("assets/js/games/archive-adapters.js");
  load("assets/js/services/game-archive.js");
  const rules = app.games.numberPathRules;
  const archive = app.services.gameArchive;
  const levels = plain(app.data.numberPath);
  const counts = {
    tutorial: 6,
    easy: 4,
    medium: 6,
    hard: 16,
    expert: 22,
    walls: 16,
    holes: 8,
    shapes: 8,
    "marked-gates": 8,
  };
  const sizes = {
    tutorial: [3, 4],
    easy: [4, 5],
    medium: [5, 6],
    hard: [6, 7],
    expert: [7, 8],
    walls: [4, 5, 6, 7, 8],
    holes: [4, 5, 6, 7, 8],
    shapes: [7, 8],
    "marked-gates": [7, 8],
  };
  const tiers = ["easy", "medium", "hard", "expert"];
  const solutions = new Map();
  assert.equal(levels.length, 94);
  assert.equal(rules.byId.size, 94);
  assert.equal(
    new Set(levels.map(signature)).size,
    94,
    "no duplicate puzzle under rotation, reflection or reversal",
  );
  assert.equal(analyze({ size: 3, clues: [0, 1] }).solutions.length, 0);
  assert.equal(analyze({ size: 3, clues: [0, 8] }).solutions.length, 2);
  assert.equal(analyze({ size: 3, clues: [0, 8] }, 2).complete, false);
  // An isolated three-cell route checks both directions of each shape rule.
  for (const [path, mark] of [
    [[0, 1, 2], "straight"],
    [[6, 3, 0], "straight"],
    [[0, 1, 4], "turn"],
    [[8, 5, 4], "turn"],
  ]) {
    const holes = Array.from({ length: 9 }, (_, i) => i).filter(
      (i) => !path.includes(i),
    );
    const board = { size: 3, clues: [path[0], path[2]], holes };
    assert.deepEqual(
      analyze({ ...board, marks: [[path[1], mark]] }).solutions,
      [path],
    );
    const wrong = mark === "straight" ? "turn" : "straight";
    assert.equal(
      analyze({ ...board, marks: [[path[1], wrong]] }).solutions.length,
      0,
    );
  }
  assert.equal(findContinuation({ size: 3, clues: [0, 8] }, [0, 8]), undefined);

  const gateMix = [];
  const markedGateMix = [];

  for (const [category, count] of Object.entries(counts)) {
    const group = levels.filter((level) => level.category === category);
    assert.equal(group.length, count, category);
    assert.deepEqual(
      [...new Set(group.map((level) => level.size))].sort((a, b) => a - b),
      sizes[category],
    );
    let previous = 0;
    for (const [index, level] of group.entries()) {
      const gates = category === "walls" && index >= 8;
      const markedGates = category === "marked-gates";
      assert.equal(level.set, gates ? "gates" : undefined);
      assert.equal(
        level.id,
        gates ? `gates-${index - 7}` : `${category}-${index + 1}`,
      );
      if (gates && index === 8) previous = 0;
      const { id, size, clues, walls = [], holes = [], marks = [] } = level;
      const inGrid = (cell) =>
        Number.isInteger(cell) && cell >= 0 && cell < size ** 2;
      assert.ok(clues.length >= 2 && clues.every(inGrid), id);
      assert.equal(new Set(clues).size, clues.length, id);
      assert.equal(Boolean(holes.length), category === "holes", id);
      assert.equal(
        Boolean(walls.length),
        category === "walls" || markedGates,
        id,
      );
      assert.equal(
        Boolean(marks.length),
        category === "shapes" || markedGates,
        id,
      );
      assert.ok(
        holes.every((cell) => inGrid(cell) && !clues.includes(cell)),
        id,
      );
      assert.equal(new Set(holes).size, holes.length, id);
      assert.ok(
        walls.every(
          ([a, b]) =>
            inGrid(a) &&
            inGrid(b) &&
            (b === a + size || (a % size !== size - 1 && b === a + 1)),
        ),
        id,
      );
      assert.equal(new Set(walls.map(String)).size, walls.length, id);
      const analysis = analyze(level);
      assert.ok(analysis.complete, id);
      assert.equal(
        analysis.solutions.length,
        1,
        `${id} has exactly one legal solution`,
      );
      assert.equal(tiers[analysis.rating.tier], level.difficulty, id);
      if (tiers.includes(category))
        assert.equal(level.difficulty, category, id);
      if (category === "shapes" || markedGates) {
        assert.equal(level.difficulty, "expert", id);
        assert.ok(clues.length <= size + 3, `${id} has fewer numbered clues`);
        assert.equal(new Map(marks).size, marks.length, id);
        assert.ok(
          marks.every(
            ([cell, kind]) =>
              inGrid(cell) &&
              !clues.includes(cell) &&
              ["straight", "turn"].includes(kind),
          ),
          `${id} marks only unnumbered cells`,
        );
        for (const kind of ["straight", "turn"]) {
          assert.ok(
            marks.filter(([, shape]) => shape === kind).length >= 3,
            id,
          );
          const without = {
            ...level,
            marks: marks.filter(([, shape]) => shape !== kind),
          };
          assert.equal(
            analyze(without).solutions.length,
            2,
            `${id} needs the ${kind} clues`,
          );
        }
      }
      if (category !== "tutorial")
        assert.ok(
          analysis.rating.score >= previous,
          `${id} increases in difficulty`,
        );
      previous = analysis.rating.score;
      if (category === "walls" && !gates)
        assert.equal(
          analyze({ ...level, walls: [] }).solutions.length,
          2,
          `${id} needs its walls`,
        );
      const [solution] = analysis.solutions;
      const runtime = rules.byId.get(id);
      if (gates || markedGates) {
        assert.equal(level.difficulty, "expert", id);
        assert.ok(
          clues.length <= Math.floor(size ** 2 * 0.27),
          `${id} has sparse checkpoints`,
        );
        const doors = gateLayout(level);
        assert.ok(
          doors && [2, 3].includes(doors.length),
          `${id} has two or three separated doors`,
        );
        (markedGates ? markedGateMix : gateMix).push(`${size}×${doors.length}`);
      }
      if (gates) {
        const fork = gateFork(level, analysis);
        assert.ok(
          fork,
          `${id} has a branch that depends on later clues and a gate`,
        );
        verifyGatePrefix(level, solution, fork);
        const { prefix, checkpoint, reordered } = fork;
        assert.ok(
          clues.indexOf(checkpoint) >
            clues.findIndex((cell) => !prefix.includes(cell)),
          `${id} needs a clue beyond the next number`,
        );
        assert.deepEqual(reordered.slice(0, prefix.length), prefix, id);
        assert.equal(reordered.length, size ** 2, id);
        const digitOrder = reordered.filter((cell) => clues.includes(cell));
        assert.notDeepEqual(digitOrder, clues, id);
        assert.deepEqual(
          digitOrder.filter((cell) => cell !== checkpoint),
          clues.filter((cell) => cell !== checkpoint),
          id,
        );
      }
      if (markedGates) {
        assert.ok(clues.length <= size + 2, `${id} has sparse numbered clues`);
        const fork = markedGateFork(level, analysis);
        assert.ok(
          fork,
          `${id} has the same wrong fork under two independent relaxations`,
        );
        verifyGatePrefix(level, solution, fork);
        const {
          prefix,
          relaxed: [markCell, kind],
          withoutClue,
          opened,
          rerouted,
        } = fork;
        assert.equal(runtime.marks.get(markCell), kind, id);
        assert.ok(!prefix.includes(markCell), `${id} needs a later mark`);
        assert.deepEqual(withoutClue.slice(0, prefix.length), prefix, id);
        const markIndex = withoutClue.indexOf(markCell);
        assert.equal(
          rules.canExtend(
            runtime,
            withoutClue.slice(0, markIndex + 1),
            withoutClue[markIndex + 1],
          ),
          kind + "Required",
          `${id} alternative violates the removed mark`,
        );
        const remainingMarks = new Map(runtime.marks);
        remainingMarks.delete(markCell);
        verifyRoute(rules, { ...runtime, marks: remainingMarks }, withoutClue);
        const remainingWalls = new Set(runtime.blocked);
        assert.ok(remainingWalls.delete(opened.join(":")), id);
        verifyRoute(rules, { ...runtime, blocked: remainingWalls }, rerouted);
      }
      verifyRoute(rules, runtime, solution);
      solutions.set(id, solution);
    }
  }
  const expectedMix = ["7×2", "7×2", "7×3", "7×3", "8×2", "8×2", "8×3", "8×3"];
  assert.deepEqual(gateMix.sort(), expectedMix);
  assert.deepEqual(markedGateMix.sort(), expectedMix);
  for (const size of [7, 8]) {
    assert.equal(
      levels.filter(
        (level) => level.category === "shapes" && level.size === size,
      ).length,
      4,
    );
  }

  const tutorial = rules.byId.get("tutorial-1");
  const solution = solutions.get(tutorial.id);
  const last = rules.byId.get("tutorial-4");
  assert.equal(
    rules.canExtend(last, [last.clues[0]], last.clues.at(-1)),
    "inOrder",
  );
  assert.equal(
    rules.canExtend(
      {
        ...last,
        clues: [last.clues[0], last.clues.at(-1)],
        numbers: new Map([
          [last.clues[0], 1],
          [last.clues.at(-1), 2],
        ]),
      },
      [last.clues[0]],
      last.clues.at(-1),
    ),
    "finishLast",
  );
  const wall = rules.byId.get("walls-1");
  const [[a, b]] = wall.walls;
  assert.equal(rules.canExtend(wall, [a], b), "blockedEdge");
  const gaps = rules.byId.get("holes-1");
  assert.equal(
    rules.canExtend(gaps, [], gaps.holes.values().next().value),
    "missingCell",
  );
  const corrupt = rules.fresh();
  corrupt.drafts[tutorial.id] = {
    path: [solution[0], solution[2]],
    elapsed: 0,
  };
  assert.equal(rules.restore(corrupt), null);
  corrupt.drafts[tutorial.id].path = [solution[0], solution[1], solution[0]];
  assert.equal(rules.restore(corrupt), null);

  const noop = () => {};
  let now = 0;
  let picker, result, prompt, pointer;
  Object.defineProperty(window.performance, "now", { value: () => now });
  window.HTMLElement.prototype.setPointerCapture = (id) => {
    pointer = id;
  };
  window.HTMLElement.prototype.hasPointerCapture = (id) => pointer === id;
  window.HTMLElement.prototype.releasePointerCapture = () => {
    pointer = null;
  };
  app.i18n = { t: (key) => key };
  app.ui = {
    native: { createElement: document.createElement.bind(document) },
    mountGameResult: () => ({
      update(props) {
        result = props;
      },
      focus: noop,
    }),
  };
  Object.assign(app.games, {
    createLevelPicker(options) {
      picker = {
        ...options,
        update(data) {
          Object.assign(this, data);
        },
        setVisible(value) {
          this.visible = value;
        },
        focusCategory: noop,
        dispose: noop,
      };
      return picker;
    },
    createPauseCover: () => Object.assign(noop, { reset: noop }),
    createCelebration: () => ({ stop: noop, play: noop, dispose: noop }),
    createHelp: () => ({ isOpen: () => false, refresh: noop }),
    createRestartPrompt(options) {
      prompt = options;
      return { isOpen: () => false, open: options.onOpen };
    },
  });
  const container = document.querySelector("#host");
  const board = () => container.querySelector(".number-path-board");
  const cell = (i) => board().querySelector(`[data-cell="${i}"]`);
  const click = (label) =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "games.sudoku." + label)
      .click();
  const save = () => JSON.parse(window.localStorage.getItem(archive.keys[id]));
  function session() {
    const abort = new window.AbortController();
    const game = app.games.get(id).create({ container, signal: abort.signal });
    return { game, close: () => abort.abort() };
  }
  const send = (target, type) => {
    const event = new window.MouseEvent(type, { bubbles: true, button: 0 });
    Object.defineProperty(event, "pointerId", { value: 3 });
    target.dispatchEvent(event);
  };
  let current = session();
  assert.equal(picker.visible, true);
  assert.deepEqual(
    plain(picker.categories).map(({ progress }) => progress.total),
    Object.values(counts),
  );
  picker.onSelectLevel(tutorial.id);
  assert.equal(document.activeElement, cell(solution[0]));
  cell(solution[1]).click();
  assert.deepEqual(save().drafts[tutorial.id].path, []);
  send(cell(solution[0]), "pointerdown");
  document.elementFromPoint = () => cell(solution[2]);
  send(board(), "pointermove");
  send(board(), "pointerup");
  assert.deepEqual(
    save().drafts[tutorial.id].path,
    solution.slice(0, 3),
    "a fast straight drag draws intermediate cells",
  );
  cell(solution[2]).dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Backspace", bubbles: true }),
  );
  assert.deepEqual(save().drafts[tutorial.id].path, solution.slice(0, 2));
  assert.equal(document.activeElement, cell(solution[1]));
  now += 1200;
  click("pause");
  cell(solution[2]).click();
  assert.deepEqual(save().drafts[tutorial.id].path, solution.slice(0, 2));
  now += 9000;
  click("resume");
  click("choose");
  assert.equal(
    picker.levels.find((item) => item.id === tutorial.id).hasDraft,
    true,
  );
  assert.equal(
    save().drafts[tutorial.id].elapsed,
    1200,
    "paused time is excluded",
  );
  picker.onCategoryChange("holes");
  picker.onSelectLevel(gaps.id);
  const gapSolution = solutions.get(gaps.id);
  assert.equal(board().querySelectorAll(".is-hole").length, gaps.holes.size);
  cell(gapSolution[0]).click();
  click("choose");
  picker.onCategoryChange("walls");
  assert.deepEqual(
    plain(picker.sections).map(({ id }) => id),
    ["levels", "gates"],
  );
  assert.equal(
    picker.levels.filter(
      (item) => item.categoryId === "walls" && !item.sectionId,
    ).length,
    8,
  );
  assert.equal(
    picker.levels.filter((item) => item.sectionId === "gates").length,
    8,
  );
  picker.onSelectLevel(wall.id);
  assert.equal(
    board().querySelectorAll(".number-path-wall").length,
    wall.walls.length,
  );
  click("choose");
  const challenge = rules.byId.get("gates-1");
  const gateDraft = solutions.get(challenge.id).slice(0, 4);
  picker.onSelectLevel(challenge.id);
  assert.equal(board().querySelector(".is-next"), null);
  assert.equal(container.querySelector(".number-path-status").textContent, "");
  assert.equal(
    board().querySelectorAll(".number-path-wall").length,
    challenge.walls.length,
  );
  assert.equal(
    container.querySelector(".number-path-instruction").textContent,
    "games.numberPath.wallsHint",
  );
  for (const next of gateDraft) cell(next).click();
  click("choose");
  assert.equal(
    picker.levels.find((item) => item.id === challenge.id).hasDraft,
    true,
  );
  const shapeBoard = rules.byId.get("shapes-1");
  const shapeSolution = solutions.get(shapeBoard.id);
  const wrongTurns = new Map();
  for (const [index, head] of shapeSolution.entries()) {
    const mark = shapeBoard.marks.get(head);
    if (!mark || wrongTurns.has(mark)) continue;
    const prefix = shapeSolution.slice(0, index + 1);
    for (let next = 0; next < shapeBoard.count; next++) {
      if (rules.canExtend(shapeBoard, prefix, next) === mark + "Required") {
        wrongTurns.set(mark, { prefix, next });
        break;
      }
    }
  }
  assert.equal(
    wrongTurns.size,
    2,
    "each mark can reject an otherwise legal move",
  );
  picker.onCategoryChange("shapes");
  assert.equal(
    picker.categories.find(({ id }) => id === "shapes").description,
    "games.numberPath.expert",
  );
  picker.onSelectLevel(shapeBoard.id);
  assert.equal(
    board().querySelectorAll(".number-path-mark").length,
    shapeBoard.marks.size,
  );
  assert.equal(
    container.querySelector(".number-path-instruction").textContent,
    "games.numberPath.shapesHint",
  );
  const { prefix: shapeDraft, next: blockedTurn } = wrongTurns.get("straight");
  for (const position of shapeDraft) cell(position).click();
  assert.match(
    cell(shapeDraft.at(-1)).getAttribute("aria-label"),
    /games\.numberPath\.straight/,
  );
  cell(blockedTurn).click();
  assert.equal(
    container.querySelector(".number-path-status").textContent,
    "games.numberPath.straightRequired",
  );
  assert.deepEqual(save().drafts[shapeBoard.id].path, shapeDraft);
  cell(shapeSolution[shapeDraft.length]).click();
  assert.equal(save().drafts[shapeBoard.id].path.length, shapeDraft.length + 1);
  click("undo");
  assert.deepEqual(save().drafts[shapeBoard.id].path, shapeDraft);
  click("choose");
  assert.equal(
    picker.levels.find((item) => item.id === shapeBoard.id).hasDraft,
    true,
  );
  const combined = rules.byId.get("marked-gates-1");
  const combinedDraft = solutions.get(combined.id).slice(0, 5);
  picker.onCategoryChange("marked-gates");
  assert.equal(
    picker.categories.find(({ id }) => id === "marked-gates").description,
    "games.numberPath.expert",
  );
  picker.onSelectLevel(combined.id);
  assert.equal(
    board().querySelectorAll(".number-path-wall").length,
    combined.walls.length,
  );
  assert.equal(
    board().querySelectorAll(".number-path-mark").length,
    combined.marks.size,
  );
  assert.equal(
    container.querySelector(".number-path-instruction").textContent,
    "games.numberPath.marked-gatesHint",
  );
  for (const next of combinedDraft) cell(next).click();
  click("choose");
  assert.equal(
    picker.levels.find((item) => item.id === combined.id).hasDraft,
    true,
  );
  picker.onCategoryChange("tutorial");
  assert.equal(picker.sections, undefined);
  picker.onSelectLevel(tutorial.id);
  assert.deepEqual(save().drafts[gaps.id].path, gapSolution.slice(0, 1));
  assert.equal(document.activeElement, cell(solution[1]));
  now += 800;
  current.close();
  assert.equal(container.children.length, 0);
  current = session();
  assert.equal(picker.visible, false);
  assert.equal(document.activeElement, cell(solution[1]));
  assert.equal(save().drafts[tutorial.id].elapsed, 2000);
  assert.deepEqual(save().drafts[challenge.id].path, gateDraft);
  assert.deepEqual(save().drafts[shapeBoard.id].path, shapeDraft);
  assert.deepEqual(save().drafts[combined.id].path, combinedDraft);
  for (const next of solution.slice(2)) cell(next).click();
  assert.equal(result.title, "games.numberPath.solved");
  assert.equal(save().completed[tutorial.id], 2000);
  assert.deepEqual(plain(archive.progressSummary(id)), {
    kind: "completed",
    value: 1,
  });
  click("choose");
  assert.equal(
    picker.levels.find((item) => item.id === tutorial.id).completed,
    true,
  );
  assert.equal(
    picker.levels.find((item) => item.id === tutorial.id).hasDraft,
    false,
  );
  assert.equal(picker.categories[0].progress.completed, 1);
  picker.onSelectLevel(tutorial.id);
  prompt.onConfirm();
  assert.deepEqual(save().drafts[tutorial.id].path, []);
  assert.equal(
    save().completed[tutorial.id],
    2000,
    "restarting keeps the best time",
  );
  current.close();
  const snapshot = archive.snapshot();
  assert.deepEqual(plain(snapshot.games[id]), save());
  window.localStorage.removeItem(archive.keys[id]);
  await archive.replace(snapshot, async () => ({ persisted: true }));
  assert.deepEqual(
    plain(snapshot.games[id]),
    save(),
    "progress survives export and import",
  );
  console.log(
    "Number Path: verified 94 unique solutions, 8 combined gate and mark forks, shared picker, controls, per-level saves and archive round trip.",
  );
}

verify().then(
  () => window.close(),
  (error) => {
    window.close();
    console.error(error);
    process.exitCode = 1;
  },
);
