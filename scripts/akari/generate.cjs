"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");
const app = { data: { akari: [] }, games: {} };
vm.runInNewContext(
  fs.readFileSync(path.join(root, "assets/js/games/akari-rules.js"), "utf8"),
  { WorkTimeApp: app },
);
const rules = app.games.akariRules;
let seed = 0x3bf3ce9b;
function random() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 2 ** 32;
}
function shuffled(values) {
  const copy = values.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sample(size) {
  const density = 0.2 + random() * 0.18;
  const layout = Array.from({ length: size ** 2 }, () =>
    random() < density ? "#" : ".",
  );
  const puzzle = rules.problem({ size, layout });
  if (puzzle.open.length < size ** 2 * 0.6) return null;
  const lit = new Set();
  const bulbs = new Set();
  for (const i of shuffled(puzzle.open)) {
    if (lit.has(i)) continue;
    bulbs.add(i);
    for (const j of puzzle.visible[i]) lit.add(j);
  }
  for (let i = 0; i < layout.length; i++) {
    if (layout[i] === "#") layout[i] = "0";
  }
  for (const { i, adjacent } of rules.problem({ size, layout }).clues)
    layout[i] = String(adjacent.filter((j) => bulbs.has(j)).length);
  return layout;
}

function signature({ size, layout }) {
  const variants = [];
  for (const transpose of [false, true]) {
    for (const flipRows of [false, true]) {
      for (const flipColumns of [false, true]) {
        const result = [];
        for (const [i, cell] of [...layout].entries()) {
          let row = Math.floor(i / size);
          let column = i % size;
          if (transpose) [row, column] = [column, row];
          if (flipRows) row = size - 1 - row;
          if (flipColumns) column = size - 1 - column;
          result[row * size + column] = cell;
        }
        variants.push(result.join(""));
      }
    }
  }
  return variants.sort()[0];
}

// Drop each clue unless removing it admits an alternative solution.
function reduced(size) {
  const layout = sample(size);
  if (!layout) return null;
  const initial = rules.problem({ size, layout });
  if (rules.solve(initial).count !== 1) return null;
  const clues = shuffled(initial.clues);
  for (const { i } of clues) {
    const before = layout[i];
    layout[i] = "#";
    if (rules.solve(rules.problem({ size, layout })).count !== 1)
      layout[i] = before;
  }
  return layout;
}

// Reproduce the original IDs and layouts so drafts remain playable.
const originalGroups = ["tutorial", "easy", "medium", "hard", "expert"];
const levels = originalGroups.map(() => []);
const seen = new Set();
function add(size, layout, tier, group = tier) {
  const entry = { size, layout: layout.join(""), tier };
  const key = signature(entry);
  if (seen.has(key)) return false;
  seen.add(key);
  levels[group].push(entry);
  return true;
}

// Prefer small teaching boards with a visible example of each basic rule.
const lessons = [
  { size: 3, has: (layout) => layout[4] === "4" },
  { size: 4, has: (layout) => layout.includes("0") && layout.includes("2") },
  { size: 4, has: (layout) => layout.includes("#") && layout.includes("0") },
  { size: 5, has: (layout) => layout.includes("#") && layout.includes("1") },
];
for (const [i, { size, has }] of lessons.entries()) {
  for (let attempt = 0; levels[0].length === i; attempt++) {
    if (attempt === 20000)
      throw new Error("Could not generate teaching board " + (i + 1));
    const layout = sample(size);
    if (!layout) continue;
    if (i >= 2) {
      const clue = layout.findIndex((cell) => cell === (i === 2 ? "2" : "0"));
      if (clue >= 0) layout[clue] = "#";
    }
    if (!has(layout)) continue;
    const puzzle = rules.problem({ size, layout });
    if (rules.rate(puzzle) === 1 && rules.solve(puzzle).count === 1)
      add(size, layout, 1, 0);
  }
}

const targets = {
  5: { 1: 7 },
  6: { 1: 8, 2: 10 },
  8: { 2: 15, 3: 15, 4: 15 },
  10: { 3: 20, 4: 35 },
};
for (const [sizeLabel, remaining] of Object.entries(targets)) {
  const size = Number(sizeLabel);
  for (let attempt = 0; Object.values(remaining).some(Boolean); attempt++) {
    if (attempt === 60000)
      throw new Error(
        "Unfilled " +
          size +
          "×" +
          size +
          " targets " +
          JSON.stringify(remaining),
      );
    const layout = reduced(size);
    if (!layout) continue;
    const tier = rules.rate(rules.problem({ size, layout }));
    if (remaining[tier] && add(size, layout, tier)) remaining[tier]--;
  }
  console.log("Generated " + size + "×" + size);
}

const original = levels.flatMap((entries, i) => {
  const group = originalGroups[i];
  return entries.map((entry, index) => ({
    id: group + "-" + (index + 1),
    group,
    ...entry,
  }));
});

const targetsBySize = {
  5: { 2: 3, 3: 5, 4: 2 },
  6: { 2: 2, 3: 5, 4: 3 },
  7: { 3: 5, 4: 10 },
  8: { 4: 15 },
  10: { 4: 35 },
  12: { 4: 35 },
  15: { 4: 35 },
};
const output = [];
const placements = new Set();
for (const [dimension, remaining] of Object.entries(targetsBySize)) {
  const size = Number(dimension);
  const group = dimension + "x" + dimension;
  const batch = [];
  function select(board) {
    const puzzle = rules.problem(board);
    const { tier, unresolved } = rules.difficulty(puzzle);
    if (!remaining[tier]) return;
    if (size >= 12 && unresolved < puzzle.open.length / 2) return;
    const { answer, count } = rules.solve(puzzle);
    if (count !== 1) throw Error("Expected one solution");
    const key = signature({
      size,
      layout: Array.from(answer, (v) => (v === rules.BULB ? "1" : "0")),
    });
    if (placements.has(key)) return;
    placements.add(key);
    batch.push({ board: { ...board, group, tier }, unresolved });
    remaining[tier]--;
  }
  for (const board of original) {
    if (board.size === size && remaining[board.tier]) select(board);
  }
  for (let attempt = 0; Object.values(remaining).some(Boolean); attempt++) {
    if (attempt === 20000) throw Error("Unable to fill " + group);
    const layout = reduced(size);
    if (!layout) continue;
    const board = { size, layout: layout.join("") };
    const key = signature(board);
    if (seen.has(key)) continue;
    seen.add(key);
    select(board);
  }
  batch.sort(
    (a, b) => a.board.tier - b.board.tier || a.unresolved - b.unresolved,
  );
  batch.forEach(({ board }, i) =>
    output.push({ id: group + "-" + (i + 1), ...board }),
  );
  console.log(group, batch.length);
}
const active = new Set(output.map((level) => level.id));
const legacy = original
  .filter((level) => !active.has(level.id))
  .map((level) => ({ ...level, group: "legacy" }));
function serialize(name, entries) {
  return (
    "WorkTimeApp.data." +
    name +
    " = [\n" +
    entries.map((level) => "  " + JSON.stringify(level) + ",").join("\n") +
    "\n];\n"
  );
}
fs.writeFileSync(
  path.join(root, "assets/data/akari.js"),
  '"use strict";\n// Generated by node scripts/akari/generate.cjs.\n' +
    serialize("akari", output) +
    serialize("akariLegacy", legacy),
);
console.log("Generated " + output.length + " unique Akari levels");
