"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { offlineResources } = require("../../lib/offline-resources.cjs");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../../.."));
const app = { data: {}, services: {} };
const context = vm.createContext({ WorkTimeApp: app });
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const load = (file) => vm.runInContext(read(file), context, { filename: file });
const plain = (value) => JSON.parse(JSON.stringify(value));
const id = "game-nonogram";
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const entries = app.games.resources();
const entry = app.games.get(id);
assert.equal(
  entries[entries.findIndex((g) => g.id === id) - 1].id,
  "game-sudoku",
);
assert.ok(entry.lazy);
const offline = offlineResources(root).find((game) => game.id === id);
for (const asset of [...entry.rules, entry.source, entry.style]) {
  assert.ok(offline.assets.includes(asset));
  assert.ok(read(asset).length);
}
entry.rules.forEach(load);
load(entry.source);
load("assets/js/services/game-archive.js");
const levels = app.data.nonogram;
const rules = app.games.nonogramRules;
const counts = [
  [5, 5],
  [10, 5],
  [15, 20],
  [20, 20],
  [25, 20],
];
assert.equal(new Set(levels.map((level) => level.id)).size, levels.length);
assert.equal(
  new Set(levels.map((level) => level.rows.join())).size,
  levels.length,
);
assert.deepEqual(
  plain(rules.sizes),
  counts.map(([size]) => size),
);
assert.deepEqual(
  plain(levels.map((level) => level.rows.length)),
  counts.flatMap(([size, count]) => Array(count).fill(size)),
);
assert.ok(read("index.html").includes('id="icon-game-nonogram"'));

// Only retain placements consistent with known cells. A cell is deduced when
// every remaining placement agrees. A completed board certifies uniqueness
// and playability without search or using the stored picture as a hint.
function placements(n, groups) {
  const masks = [];
  function place(k, start, mask) {
    if (k === groups.length) {
      masks.push(mask);
      return;
    }
    const width = groups[k];
    const remaining = groups
      .slice(k + 1)
      .reduce((sum, length) => sum + length + 1, 0);
    for (let offset = start; offset + width + remaining <= n; offset++)
      place(k + 1, offset + width + 1, mask | (((1 << width) - 1) << offset));
  }
  place(0, 0, 0);
  return masks;
}
function deduce(n, clues) {
  const cells = Array(n * n).fill(-1);
  const lines = [...clues.rows, ...clues.cols].map((groups, line) => ({
    options: placements(n, groups),
    indexes: Array.from({ length: n }, (_, i) =>
      line < n ? line * n + i : i * n + line - n,
    ),
  }));
  let changed;
  do {
    changed = false;
    for (const line of lines) {
      line.options = line.options.filter((mask) =>
        line.indexes.every(
          (index, i) => cells[index] < 0 || cells[index] === ((mask >> i) & 1),
        ),
      );
      assert.ok(line.options.length);
      const all = line.options.reduce((a, b) => a & b);
      const any = line.options.reduce((a, b) => a | b);
      line.indexes.forEach((index, i) => {
        if (cells[index] !== -1 || (all ^ any) & (1 << i)) return;
        cells[index] = (all >> i) & 1;
        changed = true;
      });
    }
  } while (changed);
  return cells;
}
for (const level of levels) {
  const n = level.rows.length;
  assert.ok(level.rows.every((row) => row.length === n && /^[.#]+$/.test(row)));
  const answer = [...level.rows.join("")].map((char) => Number(char === "#"));
  assert.deepEqual(deduce(n, rules.clues(level)), answer, level.id);
  assert.ok(rules.won(level, answer));
  const withCrosses = answer.map((cell, i) => (!cell && i % 2 ? 2 : cell));
  assert.ok(rules.won(level, withCrosses));
  withCrosses[answer.indexOf(0)] = 1;
  assert.ok(!rules.won(level, withCrosses));
}
const reference = rules.clues(levels.find((level) => level.id === "mirror"));
const asText = (lines) =>
  Array.from(lines, (groups) => groups.join(" ")).join("|");
assert.equal(
  asText(reference.rows),
  "2 3 3 2|1 1|3 3|1 1|9 9|4 4|4 1 1 4|2 2|2 1 1 2|2 1 4 1 2|9 9|7 1 1 7|8 8|9 9|2 6 6 2|6 6|1 4 4 1|2 1 1 1 1 2|1 1|1 1",
);
assert.equal(
  asText(reference.cols),
  "1 2 9 1 1|1 1 1 9 2|1 1 1 4|1 1 1 8|1 2 6|2 3 7|1 2 9|2 1 5|1 4 4|1|1|1 4 4|2 1 5|1 2 9|2 3 7|1 2 6|1 1 1 8|1 1 1 4|1 1 1 9 2|1 2 9 1 1",
);
for (const lang of ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + lang + ".js");
  load("assets/js/locales/runtime/games/" + lang + ".js");
  app.i18n = { locale: lang, t: (key) => app.data.locales[lang][key] };
  const ids = app.games.list().map((game) => game.id);
  assert.equal(Math.abs(ids.indexOf(id) - ids.indexOf("game-sudoku")), 1);
  for (const key of [
    "name",
    "description",
    "tutorial",
    "cell",
    ...levels.map((level) => level.id),
  ])
    assert.ok(
      app.data.locales[lang]["games.nonogram." + key],
      lang + " " + key,
    );
}
async function verifyArchive() {
  const archive = app.services.gameArchive;
  const raw = new Map();
  const owner = archive.create(() => ({
    getItem: (k) => raw.get(k) ?? null,
    setItem: (k, v) => raw.set(k, v),
    removeItem: (k) => raw.delete(k),
  }));
  const session = require("./nonogram-session.cjs");
  session(app, context, owner);
  const exported = owner.snapshot();
  const value = exported.games[id];
  assert.ok(value.drafts.heart && value.drafts.umbrella);
  assert.ok(value.completed.heart > 0);
  assert.equal(value.current, "dragonfly");
  assert.equal(value.drafts.dragonfly.cells.length, 625);
  assert.ok(value.completed.octopus > 0);
  await owner.replace(exported, async () => ({ persisted: true }));
  assert.deepEqual(plain(owner.snapshot().games), plain(exported.games));
  assert.equal(owner.progressSummary(id).value, 2);
  for (const invalid of [
    { ...value, current: "missing" },
    { ...value, size: 99 },
    { ...value, completed: { heart: -1 } },
    { ...value, drafts: { heart: { elapsed: 0, cells: [5] } } },
  ])
    assert.throws(() => archive.normalize(id, invalid));
}
verifyArchive().then(() =>
  console.log(
    `Verified ${levels.length} deduction-solvable nonograms, reference clues, six languages, session input, timing and archive round-trip.`,
  ),
);
