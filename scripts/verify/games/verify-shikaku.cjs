"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const { offlineResources } = require("../../lib/offline-resources.cjs");

const workspace = path.resolve(__dirname, "../../..");
const root = process.argv.includes("--published")
  ? path.join(workspace, "_site")
  : workspace;
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const dom = new JSDOM('<main id="host"></main>', {
  url: "https://hworktime.test",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
const app = (window.WorkTimeApp = { data: {}, services: {} });
const load = (file) =>
  vm.runInContext(read(file), dom.getInternalVMContext(), { filename: file });
const id = "game-shikaku";
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const entry = app.games.get(id);
assert.ok(entry?.lazy, "Shikaku must appear in the lazy games catalog");
const offline = offlineResources(root).find((game) => game.id === id);
for (const asset of [...entry.rules, entry.source, entry.style]) {
  assert.ok(
    offline.assets.includes(asset),
    asset + " missing from the offline game",
  );
  assert.ok(read(asset).length);
}
assert.ok(read("index.html").includes('id="icon-game-shikaku"'));
entry.rules.forEach(load);
load(entry.source);
load("assets/js/games/archive-adapters.js");
load("assets/js/services/game-archive.js");
for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  load(`assets/js/locales/runtime/${locale}.js`);
  load(`assets/js/locales/runtime/games/${locale}.js`);
  assert.ok(app.data.locales[locale][entry.nameKey], locale + " game title");
  assert.ok(
    app.data.locales[locale][entry.descriptionKey],
    locale + " game description",
  );
}

const rules = app.games.shikakuRules;
assert.deepEqual(plain(rules.groups), [
  "tutorial",
  "easy",
  "medium",
  "hard",
  "expert",
]);
const skills = ["single", "coverage", "overlap", "contradiction"];
const counts = [4, 15, 25, 35, 50];
const sizes = [[4], [4, 6], [6, 8], [8, 10], [8, 10]];
const ratings = new Map();
assert.equal(rules.levels.length, 129);
assert.equal(rules.byId.size, rules.levels.length);
assert.equal(
  new Set(rules.levels.map(({ size, clues }) => `${size}:${clues.join(";")}`))
    .size,
  rules.levels.length,
);
assert.equal(
  rules.countSolutions(
    rules.problem({
      size: 2,
      clues: [
        [0, 2],
        [3, 2],
      ],
    }),
  ),
  2,
);
assert.equal(
  rules.countSolutions(
    rules.problem({
      size: 2,
      clues: [
        [0, 3],
        [3, 1],
      ],
    }),
  ),
  0,
);

for (const [tier, group] of rules.groups.entries()) {
  const levels = rules.levels.filter((level) => level.group === group);
  assert.equal(levels.length, counts[tier], group);
  assert.deepEqual(
    [...new Set(levels.map(({ size }) => size))].sort((a, b) => a - b),
    sizes[tier],
  );
  for (const [i, level] of levels.entries()) {
    assert.equal(level.id, `${group}-${i + 1}`);
    if (tier)
      assert.ok(
        level.clues.length >= Math.ceil(level.size * 1.25),
        level.id + " clue count",
      );
    assert.equal(
      level.clues.reduce((sum, [, area]) => sum + area, 0),
      level.size ** 2,
      level.id,
    );
    assert.equal(new Map(level.clues).size, level.clues.length, level.id);
    assert.ok(
      level.clues.every(
        ([cell, area]) =>
          Number.isInteger(cell) &&
          cell >= 0 &&
          cell < level.size ** 2 &&
          Number.isInteger(area) &&
          area > 0,
      ),
      level.id,
    );
    const puzzle = rules.problem(level);
    assert.equal(
      rules.countSolutions(puzzle),
      1,
      level.id + " unique solution",
    );
    const grade = tier || (i === 3 ? 2 : 1);
    const rating = rules.rate(puzzle);
    assert.equal(rating?.tier, grade, level.id + " minimum deduction tier");
    assert.ok(
      rating.steps.some(({ kind }) => kind === skills[grade - 1]),
      level.id,
    );
    const answer = rating.steps
      .filter(({ kind }) => kind === "single")
      .map(({ rect }) => [rect.a, rect.b]);
    assert.equal(answer.length, level.clues.length, level.id);
    let occupied = 0n;
    for (const [a, b] of answer) {
      const rect = rules.rectangle(level.size, a, b);
      assert.equal(
        rules.assess(level, rect, occupied),
        "",
        level.id + " valid player move",
      );
      occupied |= rect.mask;
    }
    assert.equal(
      occupied,
      (1n << BigInt(level.size ** 2)) - 1n,
      level.id + " full cover",
    );
    ratings.set(level.id, { answer, grade });
  }
}
const locale = app.data.locales["zh-CN"];
app.i18n = {
  t: (key, args) =>
    (locale[key] || key).replace(/\{(\w+)\}/g, (_, name) => args?.[name] ?? ""),
};
let picker, state, catalogVisible, result, focusedResult, restartConfirm;
let celebrations = 0;
const noop = () => {};
app.ui = {
  native: { createElement: (tag) => document.createElement(tag) },
  mountGameResult: () => ({
    update: (value) => {
      result = value;
    },
    focus: (...args) => {
      focusedResult = args;
    },
  }),
};
Object.assign(app.games, {
  createLevelPicker: (options) => {
    picker = options;
    return {
      update: (value) => {
        state = value;
      },
      setVisible: (visible) => {
        catalogVisible = visible;
      },
      focusCategory: noop,
      dispose: noop,
    };
  },
  createPauseCover: () => Object.assign(() => {}, { reset: noop }),
  createCelebration: () => ({
    stop: noop,
    play: () => {
      celebrations++;
    },
    dispose: noop,
  }),
  createHelp: () => ({ isOpen: () => false, refresh: noop }),
  createRestartPrompt: ({ onConfirm }) => {
    restartConfirm = onConfirm;
    return { isOpen: () => false, open: noop };
  },
});
const host = document.querySelector("#host");
const mount = () => {
  const controller = new window.AbortController();
  const game = app.games
    .get(id)
    .create({ container: host, signal: controller.signal });
  return { ...game, close: () => controller.abort() };
};
const archive = app.services.gameArchive;
const key = archive.keys[id];
const saved = () => JSON.parse(window.localStorage.getItem(key));
const cell = (i) => host.querySelector(`[data-cell="${i}"]`);
const click = (key) =>
  [...host.querySelectorAll("button.game-button")]
    .find((button) => button.textContent === locale[key])
    .click();
const press = (i, key) =>
  cell(i).dispatchEvent(
    new window.KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key,
    }),
  );
let game = mount();
assert.ok(catalogVisible);
assert.deepEqual(
  plain(state.categories.map(({ progress }) => progress.total)),
  counts,
);
assert.ok(
  state.levels.every(
    ({ id, description, locked }) =>
      !locked &&
      description === `${rules.byId.get(id).size}×${rules.byId.get(id).size}`,
  ),
);
picker.onCategoryChange("expert");
assert.equal(state.selectedCategoryId, "expert");
assert.equal(saved().group, "expert");
picker.onSelectLevel("tutorial-1");
assert.equal(catalogVisible, false);
assert.equal(host.querySelectorAll(".shikaku-cell").length, 16);
press(0, "Enter");
assert.deepEqual(saved().drafts["tutorial-1"], [[0, 0]]);
press(1, "Enter");
press(3, "Enter");
assert.equal(
  host.querySelector(".shikaku-feedback").textContent,
  locale["games.shikaku.oneClue"],
);
assert.deepEqual(saved().drafts["tutorial-1"], [[0, 0]]);

const board = host.querySelector(".shikaku-board");
let capture, hit;
board.setPointerCapture = (pointer) => {
  capture = pointer;
};
board.hasPointerCapture = (pointer) => capture === pointer;
board.releasePointerCapture = () => {
  capture = undefined;
};
document.elementFromPoint = () => hit;
function pointer(i, name, pointerType = "touch") {
  hit = cell(i);
  const event = new window.MouseEvent(name, {
    bubbles: true,
    cancelable: true,
    button: 0,
  });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    pointerType: { value: pointerType },
  });
  hit.dispatchEvent(event);
}
pointer(2, "pointerdown");
pointer(1, "pointermove");
pointer(1, "pointerup");
assert.deepEqual(saved().drafts["tutorial-1"], [
  [0, 0],
  [1, 2],
]);
press(1, "Delete");
assert.deepEqual(saved().drafts["tutorial-1"], [[0, 0]]);
click("games.sudoku.undo");
assert.deepEqual(saved().drafts["tutorial-1"], [
  [0, 0],
  [1, 2],
]);
assert.equal(
  [...host.querySelectorAll(".shikaku-actions")].at(-1).textContent,
  locale["games.sudoku.undo"] + locale["games.sudoku.restart"],
);
click("games.sudoku.choose");
assert.ok(catalogVisible);
assert.ok(state.levels.find(({ id }) => id === "tutorial-1").hasDraft);
state.onReturn();
game.close();
game = mount();
assert.equal(host.querySelectorAll(".shikaku-region").length, 2);
game.pause();
press(3, "Enter");
press(15, "Enter");
assert.equal(saved().drafts["tutorial-1"].length, 2);
game.resume();
for (const [a, b] of ratings.get("tutorial-1").answer) {
  if (a === 0 || a === 1) continue;
  press(a, "Enter");
  press(b, "Enter");
}
assert.equal(saved().completed["tutorial-1"], true);
assert.equal(celebrations, 1);
assert.deepEqual(focusedResult, ["shikaku", "continue"]);
assert.equal(result.title, locale["games.shikaku.solved"]);
assert.deepEqual(plain(archive.normalize(id, saved())), saved());
assert.throws(() =>
  archive.normalize(id, {
    ...saved(),
    drafts: {
      "tutorial-1": [
        [0, 0],
        [0, 0],
      ],
    },
  }),
);
result.actions.find(({ id }) => id === "continue").run();
assert.equal(saved().current, "tutorial-2");
restartConfirm();
assert.equal(saved().current, "tutorial-2");
assert.deepEqual(saved().drafts["tutorial-2"], []);
game.close();
dom.window.close();
console.log(
  "Shikaku verified: 129 unique puzzles, minimum deduction tier for each, six locales, shared picker, edits, completion and save recovery.",
);
