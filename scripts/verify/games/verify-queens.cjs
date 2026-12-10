"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  asset,
  canonical,
  compare,
  distribution,
  diverse,
  loadSolver,
  neighbors,
} = require("../../queens/generate.cjs");
const { offlineResources } = require("../../lib/offline-resources.cjs");

const source = path.join(__dirname, "../../..");
const root = process.argv.includes("--published")
  ? path.join(source, "_site")
  : source;
const { solver, app, context, load } = loadSolver(root);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const id = "game-queens";
const levelsByGroup = {};
const layouts = new Set();

load(asset);
load("assets/js/games/queens-rules.js");
const rules = app.games.queensRules;
const levels = app.data.queens;
assert.equal(levels.length, 80);
assert.equal(rules.byId.size, 80);
assert.deepEqual(plain(rules.groups), [
  "tutorial",
  ...Object.keys(distribution),
]);

for (const [index, level] of levels.entries()) {
  const { rows, group, grade, givens } = level;
  const n = rows.length;
  const flat = rows.join("");
  assert.ok(
    n >= 4 && n <= 10 && rows.every((row) => row.length === n),
    level.id,
  );
  assert.ok(
    [...flat].every((value) => /^[0-9]$/.test(value) && Number(value) < n),
    level.id,
  );
  assert.equal(new Set(flat).size, n, level.id);
  for (let region = 0; region < n; region++) {
    const cells = new Set([flat.indexOf(String(region))]);
    for (const cell of cells)
      for (const other of neighbors(cell, n))
        if (Number(flat[other]) === region) cells.add(other);
    assert.equal(
      cells.size,
      [...flat].filter((cell) => Number(cell) === region).length,
      level.id,
    );
  }
  assert.equal(new Set(givens).size, givens.length, level.id);
  assert.ok(
    givens.every((cell) => Number.isInteger(cell) && cell >= 0 && cell < n * n),
    level.id,
  );
  const layout = canonical(rows);
  assert.ok(
    !layouts.has(layout),
    level.id + " repeats a rotated, mirrored, or relabeled layout",
  );
  layouts.add(layout);
  if (!level.lesson)
    assert.ok(
      diverse(rows, levels.slice(0, index)),
      level.id + " is too similar to another board",
    );

  const answers = solver.solutions(level);
  assert.equal(answers.length, 1, level.id + " must have exactly one solution");
  const answer = new Set(answers[0]);
  const rating = solver.rate(level, grade);
  assert.equal(rating?.grade, grade, level.id + " rated incorrectly");
  if (grade > 1)
    assert.equal(
      solver.rate(level, grade - 1),
      null,
      level.id + " solves at a lower difficulty",
    );
  const proved = new Set(givens);
  for (const step of rating.steps) {
    if (step.technique === "single") {
      const cell = step.candidates[0];
      assert.ok(
        answer.has(cell) && !proved.has(cell),
        level.id + " incorrect placement",
      );
      proved.add(cell);
    } else {
      assert.ok(
        step.remove.every((cell) => !answer.has(cell)),
        level.id + " incorrect elimination",
      );
    }
  }
  assert.deepEqual(proved, answer, level.id + " incomplete proof");
  const marks = rules.newDraft(level).cells;
  for (const cell of answer) if (!givens.includes(cell)) marks[cell] = 1;
  assert.ok(rules.won(level, marks), level.id);
  if (level.lesson === 1 || level.lesson === 2)
    assert.equal(
      rating.steps[0].technique,
      level.lesson === 1 ? "single" : "locked",
    );
  if (level.lesson === 3) {
    const { cells, diagonal } = solver.model(level);
    const given = cells[givens[0]];
    assert.ok(
      cells.some(
        (cell) => cell.region !== given.region && diagonal(given, cell),
      ),
    );
  }
  if (level.lesson === 4)
    assert.ok(
      ["locked", "overlap"].every((kind) =>
        rating.steps.some((step) => step.technique === kind),
      ),
    );
  if (!level.lesson) assert.equal(givens.length, 0, level.id);
  (levelsByGroup[group] ??= []).push({ level, rating });
}
assert.deepEqual(Object.keys(levelsByGroup), plain(rules.groups));
assert.deepEqual(
  levelsByGroup.tutorial.map(({ level }) => level.lesson),
  [1, 2, 3, 4],
);
assert.deepEqual(
  levelsByGroup.tutorial.map(({ level }) => level.rows.length),
  [4, 5, 5, 5],
);
for (const [index, [group, distributionBySize]] of Object.entries(
  distribution,
).entries()) {
  const entries = levelsByGroup[group];
  assert.deepEqual(
    Object.fromEntries(
      Object.keys(distributionBySize).map((size) => [
        size,
        entries.filter(({ level }) => level.rows.length === Number(size))
          .length,
      ]),
    ),
    distributionBySize,
  );
  for (const [position, { level, rating }] of entries.entries()) {
    assert.equal(level.id, group + "-" + (position + 1));
    assert.equal(rating.grade, index + 1);
    if (position > 0)
      assert.ok(compare(entries[position - 1], entries[position]) <= 0);
  }
}

app.services = {};
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
load("assets/js/games/queens-solver.js");
load("assets/js/games/queens-rules.js");
load("assets/js/games/archive-adapters.js");
load("assets/js/services/game-archive.js");
const definition = app.games.get(id);
assert.ok(definition.lazy);
const offline = offlineResources(root).find((item) => item.id === id);
for (const file of [...definition.rules, definition.source, definition.style])
  assert.ok(offline.assets.includes(file) && read(file).length > 0, file);
assert.ok(read("index.html").includes('id="icon-game-queens"'));
if (root !== source) {
  const resource = JSON.parse(read("resource-manifest.json"));
  const published = JSON.stringify(resource);
  for (const file of [...definition.rules, definition.source, definition.style])
    assert.ok(published.includes(file), "manifest must include " + file);
}
for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  const messages = app.data.locales[locale];
  for (const key of ["name", "help", "lesson1", "lesson4"])
    assert.ok(messages["games.queens." + key], locale + " " + key);
  assert.match(messages["games.queens.description"], /80/);
  app.i18n = { locale, t: (key) => messages[key] };
  const menu = app.games.list().map((game) => game.id);
  assert.equal(menu[menu.indexOf("game-sudoku") + 1], id, locale);
}

load(definition.source);
require("./queens-session.cjs")(app, context).then(() => {
  console.log(
    "80 distinct connected boards with unique solutions. Verified tutorial sequence, all four difficulty thresholds and in-group ordering.",
  );
  console.log(
    "Verified game menu, six locales, lazy and offline assets, keyboard controls, level drafts, timing, and archive round-trip.",
  );
});
