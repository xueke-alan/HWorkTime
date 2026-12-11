"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { offlineResources } = require("../../lib/offline-resources.cjs");
const workspace = path.resolve(__dirname, "../../..");
const root = process.argv.includes("--published")
  ? path.join(workspace, "_site")
  : path.resolve(process.argv[2] || workspace);
const app = { data: {}, services: {} };
const context = vm.createContext({ WorkTimeApp: app });
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const load = (file) => vm.runInContext(read(file), context, { filename: file });
const plain = (value) => JSON.parse(JSON.stringify(value));
const id = "game-nonogram";
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const entry = app.games.get(id);
assert.ok(entry?.lazy);
const offline = offlineResources(root).find((game) => game.id === id);
for (const asset of [...entry.rules, entry.source, entry.style]) {
  assert.ok(offline.assets.includes(asset));
  assert.ok(read(asset).length);
}
load("assets/js/games/archive-adapters.js");
load("assets/js/services/game-archive.js");
const archive = app.services.gameArchive;
const archiveKey = archive.keys[id];
const trophyTiers = [
  ["bronze", 20],
  ["silver", 25],
  ["gold", 30],
];
const completeSize = (size, elapsed = 0) =>
  Object.fromEntries(
    entry.levelIdsBySize[size].map((level) => [level, elapsed]),
  );
const makeOwner = (raw = new Map()) =>
  archive.create(() => ({
    getItem: (k) => raw.get(k) ?? null,
    setItem: (k, v) => raw.set(k, v),
    removeItem: (k) => raw.delete(k),
  }));
const unlocked = (owner) =>
  plain(
    owner
      .achievements(id)
      .filter((trophy) => trophy.unlocked)
      .map(({ tier }) => tier),
  );
const legacy28 = {
  version: 1,
  size: 28,
  current: "watermelonSlice",
  drafts: {
    heart: { elapsed: 2000, cells: Array(25).fill(2) },
    watermelonSlice: { elapsed: 4000, cells: Array(784).fill(1) },
    cassetteTape: { elapsed: 1000, cells: Array(784).fill(2) },
  },
  completed: { watermelonSlice: 3000 },
  completionStats: { watermelonSlice: { count: 2, totalElapsed: 7000 } },
  achievements: ["silver"],
  achievementDates: { silver: 2222 },
};
const withLocalSave = (save) =>
  makeOwner(new Map([[archiveKey, JSON.stringify(save)]]));
const legacySilver = withLocalSave(legacy28);
const legacyTrophies = {
  ...legacy28,
  completed: {
    ...completeSize(20),
    ...completeSize(25),
    ...legacy28.completed,
    ...completeSize(30),
  },
  achievements: ["bronze", "silver", "gold"],
  achievementDates: { bronze: 1111, silver: 2222, gold: 3333 },
};
const legacyOwner = withLocalSave(legacyTrophies);
assert.equal(app.data.nonogram, undefined);
assert.deepEqual(unlocked(legacySilver), []);
assert.deepEqual(unlocked(legacyOwner), ["bronze", "silver", "gold"]);
assert.deepEqual(
  plain(legacyOwner.achievements(id).map(({ earnedAt }) => earnedAt)),
  [null, 1111, 3333],
);
assert.equal(legacyOwner.progressSummary(id).value, 90);
entry.rules.forEach(load);
load(entry.source);
const levels = app.data.nonogram;
const rules = app.games.nonogramRules;
const art = app.games.nonogramArt;
assert.match(
  read("assets/css/nonogram.css"),
  /transition:\s*background\s+var\(--reveal-duration,\s*180ms\)\s+ease/,
);
assert.ok(entry.rules.includes("assets/js/games/nonogram-art.js"));
assert.deepEqual(
  plain(art.ids).sort(),
  plain(levels.map((level) => level.id)).sort(),
);
for (const level of levels) {
  const colors = art.colors(level);
  assert.equal(colors.length, level.rows.length ** 2, level.id);
  assert.ok(Object.isFrozen(colors));
  assert.equal(art.colors(level), colors, "reuse the immutable painting");
  for (const [i, pixel] of [...level.rows.join("")].entries())
    if (pixel === "#") assert.match(colors[i], /^#[\da-f]{6}$/i, level.id);
    else
      assert.equal(colors[i], null, level.id + " background must stay empty");
  assert.ok(new Set(colors.filter(Boolean)).size >= 3, level.id);
}
// Material boundaries that should remain recognizable when palettes evolve.
const painted = (id, r, c) => {
  const level = levels.find((entry) => entry.id === id);
  return art.colors(level)[r * level.rows.length + c];
};
assert.equal(painted("pine", 9, 4), "#5c4834"); // brown trunk
assert.equal(painted("mushroom", 7, 4), "#ede7d6"); // ivory stem
assert.equal(painted("apple", 2, 10), "#7fa84d"); // green leaf
assert.equal(painted("snowman", 4, 6), "#edf7fc"); // snow face, below hat
assert.equal(painted("oceanSailboat", 28, 2), "#629bc9"); // blue water
const counts = [
  [5, 15],
  [10, 15],
  [15, 30],
  [20, 30],
  [25, 30],
  [30, 30],
];
assert.equal(levels.length, 150);
assert.equal(entry.levelIdsBySize[28], undefined);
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
for (const [size] of counts)
  assert.deepEqual(
    plain(entry.levelIdsBySize[size]),
    plain(
      levels.filter((level) => level.rows.length === size).map(({ id }) => id),
    ),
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
  let rounds = 0;
  let initialKnown = 0;
  const lines = [...clues.rows, ...clues.cols].map((groups, line) => ({
    options: placements(n, groups),
    indexes: Array.from({ length: n }, (_, i) =>
      line < n ? line * n + i : i * n + line - n,
    ),
  }));
  let changed;
  do {
    changed = false;
    // Read the previous round throughout: row/column scan order must not
    // influence the difficulty measurement.
    const next = [...cells];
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
        next[index] = (all >> i) & 1;
        changed = true;
      });
    }
    if (changed) {
      cells.splice(0, cells.length, ...next);
      rounds++;
      if (rounds === 1) initialKnown = cells.filter((cell) => cell >= 0).length;
    }
  } while (changed);
  return { cells, rounds, initialKnown };
}
const advancedDifficulty = [];
for (const level of levels) {
  const n = level.rows.length;
  assert.ok(level.rows.every((row) => row.length === n && /^[.#]+$/.test(row)));
  const answer = [...level.rows.join("")].map((char) => Number(char === "#"));
  const deduction = deduce(n, rules.clues(level));
  assert.deepEqual(deduction.cells, answer, level.id);
  if (n === 30) {
    const enlarged = level.rows.every((row, r) =>
      [...row].every(
        (cell, c) => cell === level.rows[r - (r % 2)][c - (c % 2)],
      ),
    );
    assert.ok(!enlarged, level.id + ` must be native ${n}×${n} pixel art`);
    // Editorial bounds for this group, measured with the same solver for all
    // pictures. These are dependency rounds, not a prediction of human time.
    assert.ok(deduction.rounds >= 8 && deduction.rounds <= 14, level.id);
    const initial = deduction.initialKnown / (n * n);
    assert.ok(initial >= 0.28 && initial <= 0.48, level.id);
    const density = answer.reduce((sum, cell) => sum + cell, 0) / (n * n);
    assert.ok(density >= 0.23 && density <= 0.51, level.id);
    const columns = level.rows.map((_, c) =>
      level.rows.map((row) => row[c]).join(""),
    );
    for (const lines of [level.rows, columns])
      assert.ok(
        lines.filter((line) => !line.includes("#")).length <= 6,
        level.id,
      );
    advancedDifficulty.push(deduction.rounds);
  }
  assert.ok(rules.won(level, answer));
  const withCrosses = answer.map((cell, i) => (!cell && i % 2 ? 2 : cell));
  assert.ok(rules.won(level, withCrosses));
  withCrosses[answer.indexOf(0)] = 1;
  assert.ok(!rules.won(level, withCrosses));
}
function solvedDraft(id, elapsed) {
  const level = levels.find((level) => level.id === id);
  return {
    elapsed,
    cells: [...level.rows.join("")].map((pixel) => Number(pixel === "#")),
  };
}
// Replaced pictures cannot inherit old marks or best times. Earlier puzzles
// and drafts for the new pictures must survive both migration and reloading.
const legacy = {
  version: 1,
  size: 30,
  current: "level301",
  drafts: {
    heart: solvedDraft("heart", 7000),
    umbrella: solvedDraft("umbrella", 4000),
    level301: { elapsed: 1234, cells: Array(900).fill(1) },
    level330: { elapsed: 2000, cells: Array(900).fill(0) },
    mandala: {
      ...rules.newDraft(levels.find((level) => level.id === "mandala")),
      elapsed: 9000,
    },
  },
  completed: {
    heart: 3000,
    umbrella: 4000,
    level301: 1000,
    level330: 1500,
    mandala: 5000,
  },
};
const migrated = rules.restore(legacy);
assert.ok(migrated);
assert.equal(migrated.current, null);
assert.equal(migrated.size, 30);
assert.deepEqual(Object.keys(migrated.drafts), [
  "heart",
  "umbrella",
  "mandala",
]);
assert.deepEqual(plain(migrated.completed), {
  heart: 3000,
  umbrella: 4000,
  mandala: 5000,
});
assert.deepEqual(plain(migrated.completionStats), {
  heart: { count: 2, totalElapsed: 10000 },
  umbrella: { count: 1, totalElapsed: 4000 },
  mandala: { count: 1, totalElapsed: 5000 },
});
assert.deepEqual(plain(rules.restore(migrated)), plain(migrated));
assert.deepEqual(
  plain(
    rules.restore({
      ...legacy,
      completionStats: { heart: { count: 1, totalElapsed: 7000 } },
    }),
  ),
  plain(migrated),
);
rules.recordCompletion(migrated, "heart", 8000);
assert.deepEqual(plain(rules.restore(migrated).completionStats.heart), {
  count: 3,
  totalElapsed: 18000,
});
assert.equal(rules.restore({ ...legacy, current: "level331" }), null);
assert.equal(rules.restore({ ...legacy, size: 25 }), null);
assert.equal(
  rules.restore({
    ...legacy,
    drafts: { ...legacy.drafts, level301: { elapsed: 0, cells: [1] } },
  }),
  null,
);
assert.equal(rules.restore({ ...legacy, completed: { level301: -1 } }), null);
assert.equal(rules.restore({ ...legacy28, size: 25 }), null);
assert.equal(rules.restore({ ...legacy28, drafts: {} }), null);
assert.equal(rules.restore({ ...legacy28, current: null }).size, 25);
console.log(
  `30 native 30×30 pictures: ${Math.min(...advancedDifficulty)}–${Math.max(...advancedDifficulty)} synchronous deduction rounds; legacy progress migrated selectively.`,
);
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
  const ids = app.games
    .list()
    .map((game) => game.id)
    .filter((gameId) => gameId !== "game-shikaku");
  assert.equal(Math.abs(ids.indexOf(id) - ids.indexOf("game-sudoku")), 1);
  for (const key of [
    "name",
    "description",
    "tutorial",
    "cell",
    "average",
    ...levels.map((level) => level.id),
  ])
    assert.ok(
      app.data.locales[lang]["games.nonogram." + key],
      lang + " " + key,
    );
  assert.match(
    app.data.locales[lang]["games.nonogram.description"],
    new RegExp(`\\b${levels.length}\\b`),
  );
  assert.equal(
    app.data.locales[lang]["games.nonogram.watermelonSlice"],
    undefined,
  );
  for (const [tier, size] of trophyTiers) {
    const key = "games.nonogram.trophy" + tier[0].toUpperCase() + tier.slice(1);
    assert.ok(app.i18n.t(key)?.includes(`${size}×${size}`), lang + " " + key);
  }
}
async function verifyArchive() {
  const migratedArchive = legacyOwner.snapshot();
  const migratedSave = migratedArchive.games[id];
  assert.equal(migratedSave.size, 25);
  assert.equal(migratedSave.current, null);
  assert.deepEqual(plain(migratedSave.drafts), {
    heart: legacy28.drafts.heart,
  });
  assert.equal(migratedSave.completed.watermelonSlice, undefined);
  assert.equal(migratedSave.completionStats.watermelonSlice, undefined);
  assert.deepEqual(plain(migratedSave.achievementDates), {
    silver: 1111,
    gold: 3333,
  });
  const restoredLegacy = makeOwner();
  await restoredLegacy.replace(
    {
      ...migratedArchive,
      games: { [id]: legacyTrophies },
    },
    async () => ({ persisted: true }),
  );
  assert.deepEqual(
    plain(restoredLegacy.snapshot().games),
    plain(migratedArchive.games),
  );
  const carried = legacySilver.snapshot().games[id];
  assert.deepEqual(plain(carried.achievements), []);
  assert.deepEqual(plain(carried.achievementDates), {});
  assert.deepEqual(
    plain(legacySilver.session().setItem(archiveKey, JSON.stringify(carried))),
    [],
  );
  for (const [tier, size] of trophyTiers) {
    const owner = makeOwner();
    const storage = owner.session();
    const write = (save) =>
      plain(storage.setItem(archiveKey, JSON.stringify(save)));
    const save = rules.fresh();
    save.completed = { ...completeSize(15), ...completeSize(size) };
    const [finalLevel] = entry.levelIdsBySize[size];
    delete save.completed[finalLevel];
    save.drafts[finalLevel] = solvedDraft(finalLevel, 100);
    assert.deepEqual(write(save), []);
    assert.deepEqual(unlocked(owner), []);
    save.completed[finalLevel] = 100;
    assert.deepEqual(plain(archive.normalize(id, save).achievements), [tier]);
    assert.deepEqual(write(save), [tier]);
    assert.deepEqual(unlocked(owner), [tier]);
    assert.deepEqual(write(save), []);
    const award = owner.achievements(id).find((entry) => entry.tier === tier);
    assert.ok(award.earnedAt > 0);
    const restored = makeOwner();
    await restored.replace(owner.snapshot(), async () => ({ persisted: true }));
    assert.deepEqual(
      plain(restored.achievements(id)),
      plain(owner.achievements(id)),
    );
  }
  const completed = completeSize(30, 10000);
  delete completed.mandala;
  const [, oldLevel] = entry.levelIdsBySize[30];
  const owner = makeOwner(
    new Map([
      [
        archiveKey,
        JSON.stringify({
          ...rules.fresh(),
          completed,
          drafts: { [oldLevel]: solvedDraft(oldLevel, 71000) },
        }),
      ],
    ]),
  );
  const session = require("./nonogram-session.cjs");
  session(app, context, owner);
  const exported = owner.snapshot();
  const value = exported.games[id];
  assert.ok(value.drafts.heart && value.drafts.umbrella);
  assert.equal(value.drafts.sundial.cells[0], 2);
  assert.ok(value.completed.heart > 0);
  assert.deepEqual(plain(value.completionStats.heart), {
    count: 2,
    totalElapsed: 10000,
  });
  assert.equal(value.current, "dragonfly");
  assert.equal(value.drafts.dragonfly.cells.length, 625);
  assert.ok(value.completed.octopus > 0);
  assert.ok(value.completed.sundial > 0);
  assert.ok(value.completed.mandala > 0);
  assert.deepEqual(plain(value.achievements), ["gold"]);
  await owner.replace(exported, async () => ({ persisted: true }));
  assert.deepEqual(plain(owner.snapshot().games), plain(exported.games));
  assert.equal(owner.progressSummary(id).value, 33);
  for (const invalid of [
    { ...value, current: "missing" },
    { ...value, size: 99 },
    { ...value, completed: { heart: -1 } },
    { ...value, completionStats: { heart: { count: 0, totalElapsed: 0 } } },
    { ...value, drafts: { heart: { elapsed: 0, cells: [5] } } },
  ])
    assert.throws(() => archive.normalize(id, invalid));
}
verifyArchive().then(() =>
  console.log(
    `Verified ${levels.length} deduction-solvable, multicolor nonograms, six languages, reveal lifecycle, session input, trophy unlocks and archive round-trip.`,
  ),
);
