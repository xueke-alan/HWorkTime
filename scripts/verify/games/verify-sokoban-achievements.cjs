"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const app = { data: {}, games: {}, services: {} };
const context = vm.createContext({
  WorkTimeApp: app,
  window: { navigator: {}, dispatchEvent() {} },
});
for (const file of [
  "assets/data/sokoban.js",
  "assets/js/games/sokoban-rules.js",
  "assets/js/services/game-archive.js",
])
  vm.runInContext(
    fs.readFileSync(path.join(root, published ? "_site" : "", file), "utf8"),
    context,
  );
const service = app.services.gameArchive;
const bank = app.data.sokoban;
const id = "game-sokoban",
  key = service.keys[id];
const tiers = ["bronze", "silver", "gold"];
const copy = (value) => JSON.parse(JSON.stringify(value));
function saveFor(counts) {
  return {
    version: 1,
    chapter: 0,
    current: null,
    drafts: {},
    completed: Object.fromEntries(
      counts.flatMap((count, index) =>
        bank.levels
          .slice(index * 20, index * 20 + count)
          .map((level) => [level.id, { path: level.solution }]),
      ),
    ),
  };
}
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
    values,
    block: (value) => (blocked = value),
    notifications: () => notifications,
    write: (save) => copy(session.setItem(key, JSON.stringify(save))),
    read: () => JSON.parse(values.get(key)),
    earned: () =>
      copy(
        owner
          .achievements(id)
          .filter((t) => t.unlocked)
          .map((t) => t.tier),
      ),
  };
}
// Both the total and every required difficulty threshold must be met.
for (const [counts, expected] of [
  [[14, 0, 5, 0, 0, 0, 0], []],
  [[16, 0, 4, 0, 0, 0, 0], []],
  [[15, 0, 5, 0, 0, 0, 0], ["bronze"]],
  [[20, 20, 0, 4, 6, 5, 5], ["bronze"]],
  [[20, 19, 0, 5, 5, 5, 5], ["bronze"]],
  [[20, 20, 0, 5, 5, 5, 5], tiers.slice(0, 2)],
  [[20, 20, 19, 10, 10, 10, 10], tiers.slice(0, 2)],
  [[20, 20, 20, 10, 9, 11, 10], tiers.slice(0, 2)],
  [[20, 20, 20, 10, 10, 10, 10], tiers],
]) {
  const f = fixture(),
    save = saveFor(counts);
  assert.deepEqual(f.write(save), expected, counts.join(","));
  assert.deepEqual(f.earned(), expected);
  assert.deepEqual(
    f.write(save),
    [],
    "Repeated wins never reannounce trophies",
  );
}
// Check each required chapter independently, including a shortfall in the last tier.
for (let chapter = 3; chapter < 7; chapter++) {
  const counts = [20, 20, 1, 5, 5, 5, 5];
  counts[chapter]--;
  assert.deepEqual(fixture().write(saveFor(counts)), ["bronze"]);
}
for (let chapter = 4; chapter < 7; chapter++) {
  const counts = [20, 20, 20, 20, 10, 10, 10];
  counts[chapter]--;
  assert.deepEqual(fixture().write(saveFor(counts)), tiers.slice(0, 2));
}
{
  const save = saveFor([15, 0, 5, 0, 0, 0, 0]);
  const level = bank.levels[40];
  const f = fixture();
  save.completed[level.id].path = level.solution.slice(0, -1);
  save.completed.unknown = { path: "r" };
  save.drafts[level.id] = { path: level.solution };
  assert.deepEqual(
    f.write(save),
    [],
    "Unknown levels, unfinished paths and drafts do not count",
  );
  save.completed[level.id].path = "invalid";
  assert.deepEqual(f.write(save), []);
  save.completed[level.id].path = level.solution;
  assert.deepEqual(
    f.write(save),
    ["bronze"],
    "A corrected path invalidates cached validation",
  );
  f.write(saveFor([0, 0, 0, 0, 0, 0, 0]));
  assert.deepEqual(f.earned(), ["bronze"], "Earned trophies remain permanent");
}
{
  const f = fixture(),
    legacy = saveFor([20, 20, 20, 10, 10, 10, 10]);
  f.values.set(key, JSON.stringify(legacy));
  assert.deepEqual(
    f.earned(),
    tiers,
    "Legacy progress awards trophies on read",
  );
  assert.deepEqual(
    f.write(legacy),
    [],
    "Backfill does not announce old trophies again",
  );
  assert.deepEqual(f.read().achievements, tiers);
  const normalized = service.normalize(id, copy(legacy));
  assert.deepEqual(copy(normalized.achievements), tiers);
  const archive = service.validate({
    type: service.TYPE,
    version: 1,
    exportedAt: new Date().toISOString(),
    games: { [id]: legacy },
  });
  const restored = fixture();
  restored.write(archive.games[id]);
  assert.deepEqual(
    restored.earned(),
    tiers,
    "Backup round trip retains trophies",
  );
  delete app.data.sokoban;
  assert.deepEqual(
    f.earned(),
    tiers,
    "Persisted trophies work before the level bank loads",
  );
  app.data.sokoban = bank;
}
{
  const f = fixture(),
    save = saveFor([20, 20, 20, 10, 10, 10, 10]);
  f.block(true);
  assert.throws(() => f.write(save), /Full storage/);
  assert.equal(f.notifications(), 0);
  f.block(false);
  assert.deepEqual(f.write(save), tiers, "Failed writes retry trophy awards");
  f.values.set(service.JOURNAL, "pending");
  assert.deepEqual(f.earned(), []);
  assert.throws(() => f.write(save), /stale/);
}
assert.throws(
  () =>
    service.normalize(id, {
      ...saveFor([0, 0, 0, 0, 0, 0, 0]),
      achievements: ["platinum"],
    }),
  /invalid/,
);
// Requirements must also survive generation into every lazy runtime catalog.
const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
app.data.locales = Object.fromEntries(
  languages.map((language) => [language, {}]),
);
app.data.localeGroups = {};
vm.runInContext(
  fs.readFileSync(path.join(root, "assets/js/locales/sokoban.js"), "utf8"),
  context,
);
const expected = copy(app.data.locales);
for (const language of [
  "zh-CN",
  ...languages.filter((language) => language !== "zh-CN"),
]) {
  vm.runInContext(
    fs.readFileSync(
      path.join(
        root,
        published ? "_site" : "",
        "assets/js/locales/runtime/games",
        language + ".js",
      ),
      "utf8",
    ),
    context,
  );
  for (const tier of ["Bronze", "Silver", "Gold"]) {
    const key = "games.sokoban.trophy" + tier;
    assert.ok(expected[language][key]);
    assert.equal(
      app.data.locales[language][key],
      expected[language][key],
      language + " runtime requirement",
    );
  }
}
console.log(
  "Sokoban trophies: thresholds, chapter requirements, verified solutions, deduplication, backfill, persistence, backup and failed writes passed.",
);
