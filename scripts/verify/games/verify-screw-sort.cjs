"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const solutions = require("./screw-sort-solutions.json");
const published = process.argv.includes("--published");
const root = path.resolve(__dirname, "../../..", published ? "_site" : ".");
const app = { data: {}, services: {}, games: {} };
const context = vm.createContext({ WorkTimeApp: app });
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
// At narrow widths the four cases share one shrinkable row. Their sockets
// must also be allowed to contract below their contents' intrinsic width.
const sheet = require("postcss").parse(read("assets/css/screw-sort.css"));
function style(selector, prop) {
  let value;
  sheet.walkRules(selector, (rule) =>
    rule.walkDecls(prop, (decl) => {
      value = decl.value;
    }),
  );
  return value;
}
assert.equal(style(".screw-case-line", "display"), "flex");
assert.equal(
  style('.screw-case-line[data-capacity="3"]', "width"),
  "min(100%, 26rem)",
);
assert.equal(style(".screw-box", "min-width"), "0");
assert.equal(style(".screw-box", "flex"), "0 1 6rem");
assert.equal(
  style(".screw-sockets", "grid-template-columns"),
  "repeat(3, minmax(0, 1fr))",
);
const load = (file) => vm.runInContext(read(file), context, { filename: file });
load("assets/data/screw-sort.js");
load("assets/js/games/screw-sort-rules.js");
load("assets/js/services/game-archive.js");
const rules = app.games.screwSortRules,
  levels = app.data.screwSort;
const archive = app.services.gameArchive,
  game = "game-screw-sort";
const copy = (obj) => JSON.parse(JSON.stringify(obj));
function snapshot(state) {
  return copy({ ...state, removed: [...state.removed] });
}
const forks = {
  reserve: [8, 0],
  routes: [14, 12],
  lattice: [16, 5],
  "last-slot": [27, 22],
};
const records = rules.fresh();
assert.deepEqual(
  Array.from(levels, (l) => l.id),
  Object.keys(solutions),
);
assert.equal(levels.length, 100);
assert.deepEqual(
  [1, 11, 23, 34, 43, 50].map((n) => levels[n - 1].id),
  ["first", "fork", "reserve", "routes", "lattice", "last-slot"],
);
// The belly window admits the central pin. Swinging it reveals the heart's
// left pin and covers the pin that was visible through the window.
const first = levels[0],
  loose = rules.create(first);
assert.ok(!rules.exposed(first, loose, 4) && rules.exposed(first, loose, 8));
assert.ok(rules.move(first, loose, 1).some((e) => e.type === "swing"));
const pivot = loose.poses[0],
  bracket = first.boards[0];
assert.equal(pivot.x, first.screws[0].x);
assert.equal(pivot.y, first.screws[0].y);
assert.ok(pivot.angle > Math.PI / 4);
assert.ok(rules.exposed(first, loose, 4) && !rules.exposed(first, loose, 8));
const cx = bracket.x + bracket.w * bracket.center.x - pivot.x,
  cy = bracket.y + bracket.h * bracket.center.y - pivot.y;
assert.ok(
  Math.abs(cx * pivot.cos - cy * pivot.sin) < 1e-7 &&
    cx * pivot.sin + cy * pivot.cos > 0,
);
assert.ok(!rules.covers(bracket, null, first.screws[8].x, first.screws[8].y));
assert.ok(
  rules.covers(
    { ...bracket, windows: [] },
    null,
    first.screws[8].x,
    first.screws[8].y,
  ),
);
assert.ok(
  new Set(levels.flatMap((l) => l.boards.map((b) => b.shape))).size >= 30,
);
const legacyPath = [1, 2, 7, 5, 0, 3, 4, 6, 8];
const migrated = archive.normalize(game, {
  version: 1,
  current: "first",
  drafts: { first: { path: [1, 2], elapsed: 931 } },
  completed: { first: legacyPath },
});
assert.equal(migrated.drafts.first.legacySteps, 2);
assert.equal(migrated.legacyWins.first, legacyPath.length);
assert.deepEqual(copy(archive.normalize(game, copy(migrated))), copy(migrated));
const oldLevel = levels[49],
  oldPath = [10];
// A genuine wood-era draft can be resumed in acrylic even when that order
// of screws is inaccessible on the new illustration.
assert.equal(rules.replay(oldLevel, oldPath), null);
const previousDraft = archive.normalize(game, {
  version: 1,
  physics: 1,
  current: oldLevel.id,
  drafts: { [oldLevel.id]: { path: oldPath, elapsed: 21 } },
  completed: {},
}).drafts[oldLevel.id];
assert.equal(previousDraft.previousSteps, oldPath.length);
const previousState = rules.replay(
  oldLevel,
  oldPath,
  0,
  previousDraft.previousSteps,
);
assert.ok(previousState);
assert.equal(
  rules.undo(oldLevel, previousState).path.length,
  oldPath.length - 1,
);
const resumed = rules.replay(first, [1, 2], 2);
assert.ok(rules.move(first, resumed, 0));
assert.deepEqual(
  snapshot(rules.undo(first, resumed)),
  snapshot(rules.replay(first, [1, 2], 2)),
);
let moves = 0,
  drops = 0,
  cascades = 0,
  fullDirect = 0;
const chapters = Array.from({ length: 10 }, () => ({
  peak: 0,
  depth: 0,
  greedyWins: 0,
  cases: 0,
}));
function reachableByPointer(level, state, id) {
  const pin = level.screws[id];
  // A screw head can protrude beyond its glass. Check the visible portion of
  // the target when another enabled head overlaps it in stacking order.
  const blockers = level.screws.filter(
    (other, i) =>
      (other.board < pin.board || (other.board === pin.board && i > id)) &&
      Math.hypot(other.x - pin.x, other.y - pin.y) < 22 &&
      rules.canMove(level, state, i),
  );
  function free(x, y) {
    return !blockers.some((p) => Math.hypot(p.x - x, p.y - y) < 11);
  }
  if (free(pin.x, pin.y)) return true;
  for (const radius of [3, 6, 9]) {
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * i) / 12;
      const x = pin.x + radius * Math.cos(a),
        y = pin.y + radius * Math.sin(a);
      if (
        free(x, y) &&
        !level.boards.some(
          (b, j) =>
            j < pin.board &&
            state.left[j] &&
            rules.covers(b, state.poses[j], x, y),
        )
      )
        return true;
    }
  }
  return false;
}
// Finish the fullest matching box, then favor the preview color or a piece
// near release. Passing the screw IDs in reverse varies the tie-break.
function greedyWin(level, ids) {
  const state = rules.create(level);
  while (true) {
    let selected,
      best = -1;
    for (const id of ids) {
      if (!rules.canMove(level, state, id)) continue;
      const screw = level.screws[id];
      const box = state.boxes.find((b) => b?.color === screw.color);
      const priority =
        (box
          ? 30 + 5 * box.count
          : level.queue[state.next] === screw.color
            ? 10
            : 0) +
        3 -
        state.left[screw.board];
      if (priority > best) {
        selected = id;
        best = priority;
      }
    }
    if (selected === undefined) return Number(rules.won(level, state));
    rules.move(level, state, selected);
  }
}
for (const [index, level] of levels.entries()) {
  const path = solutions[level.id],
    ids = level.screws.map((_, i) => i);
  let state = rules.create(level);
  const metrics = chapters[Math.floor(index / 10)];
  const limits =
    index < 20
      ? [3, 4, 3, 6, 2, 3]
      : index < 40
        ? [5, 6, 5, 10, 2, 4]
        : index < 50
          ? [7, 8, 10, 16, 3, 4]
          : index < 80
            ? [8, 9, 16, 24, 4, 6]
            : [9, 10, 24, 32, 5, 7];
  const depth = Math.max(
    ...level.screws.map(
      (s) =>
        1 +
        level.boards
          .slice(0, s.board)
          .filter((b, i) => rules.covers(b, state.poses[i], s.x, s.y)).length,
    ),
  );
  [new Set(level.queue).size, level.queue.length, depth].forEach((value, i) => {
    assert.ok(
      value >= limits[i * 2] && value <= limits[i * 2 + 1],
      level.id + " curriculum range: " + value,
    );
  });
  assert.equal(state.boxes.length, index < 50 ? 2 : 3);
  metrics.depth = Math.max(metrics.depth, depth);
  metrics.cases += level.queue.length;
  metrics.greedyWins +=
    greedyWin(level, ids) + greedyWin(level, [...ids].reverse());
  for (const screw of level.screws)
    assert.ok(
      rules.covers(level.boards[screw.board], null, screw.x, screw.y),
      "every screw is anchored in solid acrylic",
    );
  assert.equal(ids.length, level.queue.length * 3);
  for (const color of new Set(level.queue))
    assert.equal(
      level.screws.filter((s) => s.color === color).length,
      3 * level.queue.filter((c) => c === color).length,
    );
  // A pin behind translucent material is visible but cannot be removed.
  for (const id of ids.filter((i) => !rules.exposed(level, state, i))) {
    const s = level.screws[id];
    const covers = level.boards.filter(
      (b, i) => i < s.board && rules.covers(b, state.poses[i], s.x, s.y),
    );
    assert.ok(covers.length);
    assert.equal(rules.move(level, state, id), null);
  }
  for (const [index, id] of path.entries()) {
    const fork = forks[level.id];
    if (fork && index === fork[0]) {
      const wrong = rules.replay(level, state.path);
      assert.ok(rules.move(level, wrong, fork[1]));
      assert.ok(
        !rules.won(level, wrong) &&
          !ids.some((i) => rules.canMove(level, wrong, i)),
        level.id + " losing branch",
      );
      assert.deepEqual(snapshot(rules.undo(level, wrong)), snapshot(state));
    }
    if (state.tray.length === 5) fullDirect++;
    assert.ok(
      reachableByPointer(level, state, id),
      level.id + " occluded screw head " + id,
    );
    const before = snapshot(state),
      events = rules.move(level, state, id);
    assert.ok(events, level.id + " move " + index);
    assert.equal(rules.move(level, state, id), null);
    assert.ok(state.tray.length <= 5);
    metrics.peak = Math.max(metrics.peak, state.tray.length);
    assert.ok(
      state.tray.every((c) => !state.boxes.some((b) => b?.color === c)),
    );
    assert.deepEqual(snapshot(rules.undo(level, state)), before);
    const save = rules.fresh();
    save.current = level.id;
    save.drafts[level.id] = { path: state.path, elapsed: index * 2451 };
    const draft = archive.normalize(game, copy(save)).drafts[level.id];
    assert.equal(draft.elapsed, index * 2451);
    state = rules.replay(level, draft.path);
    drops += events.filter((e) => e.type === "drop").length;
    if (events.filter((e) => e.type === "box").length > 1) cascades++;
    moves++;
  }
  assert.ok(rules.won(level, state));
  assert.ok(state.left.every((n) => n === 0));
  records.completed[level.id] = state.path;
}
assert.ok(fullDirect > 0);
assert.ok(cascades > 0, "a replacement box must fill entirely from the tray");
assert.equal(
  drops,
  levels.reduce((n, l) => n + l.boards.length, 0),
);
assert.deepEqual(copy(archive.normalize(game, records)), copy(records));
const key = archive.keys[game];
assert.deepEqual(
  copy(
    archive
      .create(() => ({
        getItem: (k) => (k === key ? JSON.stringify(records) : null),
      }))
      .progressSummary(game),
  ),
  { kind: "completed", value: 100 },
);
for (const bad of [[-1], [99], [0, 0], ["1"], [null], ["constructor"]])
  assert.equal(rules.replay(levels[0], bad), null);
assert.throws(() =>
  archive.normalize(game, { ...records, current: "missing" }),
);
assert.throws(() =>
  archive.normalize(game, {
    ...records,
    drafts: { first: { path: [], elapsed: -1 } },
  }),
);
assert.throws(() =>
  archive.normalize(game, { ...records, completed: { first: [1] } }),
);
if (published) {
  let entry, registration;
  app.games.define = (entries) => {
    entry = entries.find((e) => e.id === game);
  };
  load("assets/js/games/catalog.js");
  assert.ok(entry);
  assert.deepEqual(Array.from(entry.rules), [
    "assets/data/screw-sort.js",
    "assets/js/games/screw-sort-rules.js",
  ]);
  app.games.register = (definition) => {
    registration = definition;
  };
  load(entry.source);
  assert.equal(registration.id, game);
  const offline = require("../../lib/offline-resources.cjs")
    .offlineResources(root)
    .find((pack) => pack.id === game);
  for (const file of [...entry.rules, entry.source, entry.style])
    assert.ok(offline.assets.includes(file), "Offline resource " + file);
  assert.match(read(entry.style), /\.screw-plank/);
  assert.ok(read("index.html").includes('id="icon-game-screw-sort"'));
  for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    load("assets/js/locales/runtime/" + locale + ".js");
    load("assets/js/locales/runtime/games/" + locale + ".js");
    const table = app.data.locales[locale];
    assert.ok(table[entry.nameKey] && table[entry.descriptionKey]);
    assert.equal(table["games.screwSort.levels"].split("|").length, 6);
    assert.equal(table["games.screwSort.colors"].split("|").length, 10);
    assert.equal(table["games.screwSort.chapters"].split("|").length, 10);
  }
}
assert.equal(chapters.at(-1).depth, 7);
assert.ok(chapters.at(-1).greedyWins < chapters[0].greedyWins);
const buckle = levels
  .flatMap((l) => l.boards)
  .find((b) => b.shape === "buckle");
assert.equal(buckle.windows.length, 2);
for (const ring of buckle.windows) {
  const x =
    buckle.x +
    (buckle.w * ring.reduce((sum, p) => sum + p[0], 0)) / ring.length;
  const y =
    buckle.y +
    (buckle.h * ring.reduce((sum, p) => sum + p[1], 0)) / ring.length;
  assert.ok(!rules.covers(buckle, null, x, y));
  assert.ok(rules.covers({ ...buckle, windows: [] }, null, x, y));
}
console.table(chapters.map((metrics, i) => ({ chapter: i + 1, ...metrics })));
require("./screw-sort-session.cjs")(app, context, load, solutions)
  .then(() =>
    console.log(
      `Verified 100 levels, ${moves} moves with undo and restore, four losing forks, ${drops} glass drops, ${cascades} box cascades, session timing and interrupted animations.`,
    ),
  )
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
