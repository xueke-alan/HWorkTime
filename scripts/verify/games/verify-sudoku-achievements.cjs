"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const app = { data: {}, games: {}, services: {} };
const context = vm.createContext({
  WorkTimeApp: app,
  window: { navigator: {}, dispatchEvent() {} },
});
for (const file of [
  "assets/data/sudoku.js",
  "assets/js/games/sudoku-rules.js",
  "assets/js/services/game-archive.js",
])
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
const service = app.services.gameArchive;
const id = "game-sudoku",
  key = service.keys[id];
const tiers = ["bronze", "silver", "gold"];
const copy = (value) => JSON.parse(JSON.stringify(value));
const groups = app.data.sudoku.groups;
const group = (id) => groups.find((entry) => entry.id === id);
const blank = () => ({
  version: 1,
  group: "easy",
  current: null,
  drafts: {},
  completed: {},
});
const complete = (save, puzzles, hints = 0) => {
  for (const puzzle of puzzles)
    save.completed[puzzle.id] = { elapsed: 20, hints };
  return save;
};
function fixture() {
  const values = new Map();
  let blocked = false,
    notifications = 0;
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      if (blocked) throw Error("Full storage");
      values.set(key, value);
    },
    removeItem: (key) => values.delete(key),
  };
  const owner = service.create(
    () => storage,
    () => {},
    () => notifications++,
  );
  const session = owner.session();
  return {
    owner,
    storage,
    values,
    block: (value) => (blocked = value),
    write: (save) => copy(session.setItem(key, JSON.stringify(save))),
    read: () => JSON.parse(values.get(key)),
    earned: () =>
      copy(
        owner
          .achievements(id)
          .filter((t) => t.unlocked)
          .map((t) => t.tier),
      ),
    notifications: () => notifications,
  };
}
// Real metadata defines hard variants; board size alone never implies difficulty.
for (const [category, expected] of [
  ["easy", []],
  ["medium", []],
  ["hard", ["bronze"]],
  ["expert", ["bronze"]],
  ["windmill", []],
]) {
  const f = fixture();
  assert.deepEqual(
    f.write(complete(blank(), group(category).puzzles.slice(0, 1))),
    expected,
  );
}
{
  const f = fixture(),
    p = group("killer").puzzles.find((p) => p.difficulty === "hard");
  const save = complete(blank(), [p], 1);
  assert.deepEqual(f.write(save), []);
  save.completed[p.id].hints = 0;
  assert.deepEqual(f.write(save), ["bronze"]);
  assert.deepEqual(
    f.write(save),
    [],
    "Repeated completion does not announce again",
  );
  assert.deepEqual(
    f.write(blank()),
    [],
    "Clearing progress retains earned trophies",
  );
  assert.deepEqual(f.earned(), ["bronze"]);
}
function mixed(total, hardCount) {
  const save = blank();
  complete(save, group("expert").puzzles.slice(0, hardCount));
  for (const g of groups.filter(
    (g) => !["easy", "medium", "hard", "expert"].includes(g.id),
  )) {
    const hard = g.puzzles.filter((p) => p.difficulty === "hard");
    complete(
      save,
      hard.length ? hard.slice(0, hardCount) : g.puzzles.slice(0, total),
    );
  }
  return save;
}
for (const [total, hardCount, expected] of [
  [5, 1, tiers.slice(0, 2)],
  [15, 3, tiers],
]) {
  const f = fixture(),
    save = mixed(total, hardCount);
  const last = group("tenBox").puzzles[total - 1];
  delete save.completed[last.id];
  assert.deepEqual(f.write(save), total === 5 ? ["bronze"] : tiers.slice(0, 2));
  complete(save, [last]);
  f.write(save);
  assert.deepEqual(
    f.earned(),
    expected,
    "Every category is required; routes may be mixed",
  );
  assert.deepEqual(f.write(save), []);
  const normalized = service.normalize(id, copy(f.read()));
  assert.deepEqual(copy(normalized.achievements), expected);
  const archive = service.validate({
    type: service.TYPE,
    version: 1,
    exportedAt: new Date().toISOString(),
    games: { [id]: f.read() },
  });
  const restored = fixture();
  restored.write(archive.games[id]);
  assert.deepEqual(
    restored.earned(),
    expected,
    "Backup round trip retains trophies",
  );
}
{
  // All quantity routes can earn gold without any hard puzzle; grant lower tiers too.
  const save = blank();
  for (const g of groups.filter(
    (g) => !["medium", "hard", "expert"].includes(g.id),
  ))
    complete(
      save,
      g.puzzles.filter((p) => p.difficulty !== "hard").slice(0, 15),
    );
  const f = fixture();
  assert.deepEqual(f.write(save), tiers);
  // An unknown ID and repeated records never fill a missing category.
  for (const p of group("tenBox").puzzles) delete save.completed[p.id];
  save.completed.unknown = { elapsed: 1, hints: 0 };
  assert.deepEqual(fixture().write(save), []);
}
{
  const f = fixture(),
    legacy = mixed(15, 3);
  f.values.set(key, JSON.stringify(legacy));
  assert.deepEqual(
    f.earned(),
    tiers,
    "Existing progress is recognized before a write",
  );
  assert.deepEqual(
    f.write(legacy),
    [],
    "Backfill does not reannounce old achievements",
  );
  assert.deepEqual(f.read().achievements, tiers);
  delete app.data.sudoku;
  assert.deepEqual(
    f.earned(),
    tiers,
    "Persisted menu trophies do not require loading the puzzle bank",
  );
  app.data.sudoku = { groups };
}
{
  const f = fixture(),
    save = mixed(15, 3);
  f.block(true);
  assert.throws(() => f.write(save), /Full storage/);
  assert.equal(f.notifications(), 0);
  f.block(false);
  assert.deepEqual(
    f.write(save),
    tiers,
    "Failed writes retry all pending trophies",
  );
  f.storage.setItem(service.JOURNAL, "pending");
  assert.deepEqual(f.earned(), []);
  assert.throws(() => f.write(save), /stale/);
}
assert.throws(
  () => service.normalize(id, { ...blank(), achievements: ["platinum"] }),
  /invalid/,
);
console.log(
  "Sudoku trophies: real difficulty metadata, merged classics, per-category mixed routes, thresholds, assistance exclusion, deduplication, legacy backfill, persistence, backup and failed writes passed.",
);
