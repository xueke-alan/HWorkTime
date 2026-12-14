"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");
const app = { data: { shikaku: [] }, games: {} };
vm.runInNewContext(
  fs.readFileSync(path.join(root, "assets/js/games/shikaku-rules.js"), "utf8"),
  { WorkTimeApp: app },
);
const rules = app.games.shikakuRules;
let seed = 0x62eb93a1;
function random() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 2 ** 32;
}
const choose = (options) => options[Math.floor(random() * options.length)];

function sample(rows, cols = rows) {
  const occupied = Array(rows * cols).fill(false);
  const clues = [];
  for (let start = 0; start < occupied.length; start++) {
    if (occupied[start]) continue;
    const options = [];
    for (
      let height = 1;
      height <= Math.min(5, rows - Math.floor(start / cols));
      height++
    ) {
      for (
        let width = 1;
        width <= Math.min(5, cols - (start % cols));
        width++
      ) {
        if (width * height > 16) continue;
        const cells = [];
        for (let r = 0; r < height; r++) {
          for (let c = 0; c < width; c++) cells.push(start + r * cols + c);
        }
        if (cells.every((cell) => !occupied[cell])) options.push(cells);
      }
    }
    const large = options.filter((cells) => cells.length >= 2);
    const cells = choose(large.length && random() < 0.9 ? large : options);
    for (const cell of cells) occupied[cell] = true;
    clues.push([choose(cells), cells.length]);
  }
  return { rows, cols, clues: clues.sort(([a], [b]) => a - b) };
}

function signature({ rows, cols, clues }) {
  const symmetries = [];
  for (const transpose of rows === cols ? [false, true] : [false]) {
    for (const flipRows of [false, true]) {
      for (const flipCols of [false, true]) {
        const transformed = clues.map(([cell, area]) => {
          let r = Math.floor(cell / cols);
          let c = cell % cols;
          if (transpose) [r, c] = [c, r];
          if (flipRows) r = rows - 1 - r;
          if (flipCols) c = cols - 1 - c;
          return [r * cols + c, area];
        });
        symmetries.push(transformed.sort(([a], [b]) => a - b).join(";"));
      }
    }
  }
  return rows + "x" + cols + ":" + symmetries.sort()[0];
}

const tutorials = [
  {
    rows: 4,
    cols: 4,
    clues: [
      [0, 1],
      [1, 2],
      [3, 4],
      [4, 3],
      [8, 6],
    ],
  },
  {
    rows: 4,
    cols: 4,
    clues: [
      [0, 4],
      [4, 2],
      [5, 4],
      [7, 2],
      [12, 4],
    ],
  },
  {
    rows: 4,
    cols: 4,
    clues: [
      [0, 3],
      [1, 4],
      [3, 4],
      [9, 2],
      [12, 3],
    ],
  },
];
for (const level of tutorials) {
  const puzzle = rules.problem(level);
  if (rules.countSolutions(puzzle) !== 1 || rules.rate(puzzle)?.tier !== 1)
    throw Error(`Invalid teaching puzzle: ${JSON.stringify(level)}`);
}
const seen = new Set(tutorials.map(signature));
const targets = {
  4: { 1: 6, 2: 1 },
  6: { 1: 9, 2: 10 },
  8: { 2: 15, 3: 15, 4: 20 },
  10: { 3: 20, 4: 30 },
};
const graded = Array.from({ length: 5 }, () => []);
const techniques = ["", "single", "coverage", "overlap", "contradiction"];
for (const [dimension, counts] of Object.entries(targets)) {
  const size = Number(dimension);
  for (let attempts = 0; Object.values(counts).some(Boolean); attempts++) {
    if (attempts >= 200000)
      throw Error(`Unable to fill ${size}×${size}: ${JSON.stringify(counts)}`);
    const level = sample(size);
    if (level.clues.length < Math.ceil(size * 1.25)) continue;
    if (
      level.clues.filter(([, area]) => area === 1).length > Math.floor(size / 2)
    )
      continue;
    const puzzle = rules.problem(level);
    const rating = rules.rate(puzzle);
    if (!rating || !counts[rating.tier]) continue;
    const key = signature(level);
    if (seen.has(key) || rules.countSolutions(puzzle) !== 1) continue;
    if (size === 4 && rating.tier === 2) {
      if (rating.steps[0].kind !== "coverage") continue;
      tutorials.push(level);
    } else {
      const steps = rating.steps.filter(
        ({ kind }) => kind === techniques[rating.tier],
      );
      graded[rating.tier].push({
        level,
        hardestMoves: steps.length,
        totalMoves: rating.steps.length,
      });
    }
    seen.add(key);
    counts[rating.tier]--;
    if (!Object.values(counts).some(Boolean))
      process.stdout.write(
        `${size}×${size}: ${attempts + 1} layouts sampled\n`,
      );
  }
}

const groups = [
  tutorials,
  ...graded
    .slice(1)
    .map((group) =>
      group
        .sort(
          (a, b) =>
            a.hardestMoves - b.hardestMoves ||
            a.level.rows - b.level.rows ||
            a.totalMoves - b.totalMoves,
        )
        .map(({ level }) => level),
    ),
];

const original = groups.flatMap((levels, index) => {
  const group = ["tutorial", "easy", "medium", "hard", "expert"][index];
  return levels.map((level, i) => ({
    id: group + "-" + (i + 1),
    group,
    ...level,
  }));
});
const active = original.filter((level) => level.rows < 8);
const legacy = [];
for (const rows of [8, 10]) {
  const all = original.filter((level) => level.rows === rows);
  // Keep the most demanding published boards and their original save IDs.
  for (const [i, level] of all.entries()) {
    const retired = i < all.length - 35;
    (retired ? legacy : active).push({
      ...level,
      group: retired ? "legacy" : rows + "x" + rows,
    });
  }
}
function challenge(rows, cols, minimumDeductions) {
  const group = rows + "x" + cols;
  const pool = [];
  for (let attempt = 1; attempt <= 50000; attempt++) {
    const board = sample(rows, cols);
    if (
      board.clues.length < Math.ceil((rows * cols) / 6) ||
      board.clues.filter(([, area]) => area === 1).length > Math.floor(rows / 2)
    )
      continue;
    const puzzle = rules.problem(board);
    const rating = rules.rate(puzzle);
    if (rating?.tier !== 4) continue;
    const count = (kind) =>
      rating.steps.filter((step) => step.kind === kind).length;
    const contradictions = count("contradiction"),
      overlaps = count("overlap"),
      coverage = count("coverage");
    if (contradictions + overlaps < minimumDeductions) continue;
    const key = signature(board);
    if (seen.has(key) || rules.countSolutions(puzzle) !== 1) continue;
    seen.add(key);
    pool.push({ board, contradictions, overlaps, coverage });
    if (pool.length === 35) {
      console.log(group, attempt, "layouts sampled");
      return pool
        .sort(
          (a, b) =>
            a.contradictions - b.contradictions ||
            a.overlaps - b.overlaps ||
            a.coverage - b.coverage,
        )
        .map(({ board }, i) => ({
          id: group + "-" + (i + 1),
          group,
          ...board,
        }));
    }
  }
  throw Error(
    "Insufficient challenge boards for " + group + ": " + pool.length,
  );
}
active.push(...challenge(12, 12, 4));
// Keep the rectangular puzzles under their original IDs for existing saves.
legacy.push(
  ...challenge(11, 15, 6).map((level) => ({ ...level, group: "legacy" })),
);
active.push(...challenge(15, 15, 6));
function serialize(name, levels) {
  return (
    "WorkTimeApp.data." +
    name +
    " = [\n" +
    levels.map((level) => "  " + JSON.stringify(level) + ",").join("\n") +
    "\n];\n"
  );
}
fs.writeFileSync(
  path.join(root, "assets/data/shikaku.js"),
  '"use strict";\n// Original puzzles generated by scripts/shikaku/generate.cjs. Keep published IDs stable.\n' +
    serialize("shikaku", active) +
    serialize("shikakuLegacy", legacy),
);
