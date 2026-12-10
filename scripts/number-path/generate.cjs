"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { analyze } = require("../lib/number-path-solver.cjs");
const {
  barriers,
  gateLayout,
  gateFork,
  markedGateFork,
} = require("../lib/number-path-gates.cjs");

const categories = [
  [
    "tutorial",
    [
      [3, 0],
      [3, 0],
      [3, 0],
      [4, 0],
      [4, 1],
      [4, 0],
    ],
  ],
  [
    "easy",
    [
      [4, 0, 2],
      [5, 0, 2],
    ],
  ],
  [
    "medium",
    [
      [5, 1, 3],
      [6, 1, 3],
    ],
  ],
  [
    "hard",
    [
      [6, 2, 8],
      [7, 2, 8],
    ],
  ],
  [
    "expert",
    [
      [7, 3, 10],
      [8, 3, 12],
    ],
  ],
  [
    "walls",
    [
      [4, 0],
      [5, 1, 2],
      [6, 2, 2],
      [7, 3, 2],
      [8, 3],
    ],
  ],
  [
    "holes",
    [
      [4, 0],
      [5, 1, 2],
      [6, 2, 2],
      [7, 3, 2],
      [8, 3],
    ],
  ],
];
const difficulties = ["easy", "medium", "hard", "expert"];
let seed = 0x7bf13a53;
function pick(length) {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) % length;
}
function shuffle(values) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
function neighbors(cell, size) {
  return [
    cell - size,
    cell + size,
    cell % size ? cell - 1 : -1,
    cell % size < size - 1 ? cell + 1 : -1,
  ].filter((to) => to >= 0 && to < size ** 2);
}

function randomPath(size) {
  const order = Array.from({ length: size ** 2 }, (_, i) =>
    Math.floor(i / size) % 2 ? i + size - 1 - 2 * (i % size) : i,
  );
  // Backbite moves randomize a complete grid path while preserving its validity.
  for (let step = 0; step < size ** 2 * 12; step++) {
    if (pick(2)) order.reverse();
    const options = neighbors(order[0], size).filter(
      (cell) => cell !== order[1],
    );
    if (!options.length) continue;
    const cut = order.indexOf(options[pick(options.length)]);
    order.splice(0, cut, ...order.slice(0, cut).reverse());
  }
  return order;
}

function usedEdges(order, size) {
  return new Set(
    order.slice(1).map((to, i) => {
      const from = order[i];
      return Math.min(from, to) * size ** 2 + Math.max(from, to);
    }),
  );
}

function layout(size, category, tier, tutorial) {
  const order = randomPath(size);
  const holes = [];
  if (category === "holes") {
    const count = 1 + pick(Math.max(2, size - 2));
    for (let i = 0; i < count; i++)
      holes.push(pick(2) ? order.pop() : order.shift());
    holes.sort((a, b) => a - b);
  }
  const edges = usedEdges(order, size);
  const walls =
    category === "walls"
      ? shuffle(
          order.flatMap((from) =>
            neighbors(from, size)
              .filter((to) => to > from && !edges.has(from * size ** 2 + to))
              .map((to) => [from, to]),
          ),
        )
          .slice(0, 1 + pick(Math.max(2, size - 3)))
          .sort(([a, b], [c, d]) => a - c || b - d)
      : [];
  const min =
    category === "tutorial"
      ? Math.max(3, 7 - tutorial)
      : Math.max(4, Math.round(order.length * (tier === 0 ? 0.46 : 0.29)));
  const spread =
    category === "tutorial"
      ? 2
      : Math.ceil(order.length * [0.23, 0.48, 0.41, 0.3][tier]);
  const clueCount = Math.min(order.length, min + pick(spread));
  const slots = shuffle(order.slice(1, -1));
  const shown = new Set([
    order[0],
    order.at(-1),
    ...slots.slice(0, clueCount - 2),
  ]);
  return {
    size,
    clues: order.filter((cell) => shown.has(cell)),
    ...(walls.length ? { walls } : {}),
    ...(holes.length ? { holes } : {}),
  };
}

function wallsForPath(size, order, doors) {
  const used = usedEdges(order, size);
  const cuts = barriers(size)
    .map((cut) => cut.filter(([a, b]) => !used.has(a * size ** 2 + b)))
    .filter(
      (walls) => walls.length === size - doors && gateLayout({ size, walls }),
    );
  return cuts.length ? cuts[pick(cuts.length)] : null;
}

function gateLevel(size, doors, seen) {
  const maxClues = Math.floor(size ** 2 * 0.27);
  for (let attempt = 0; attempt < 1600; attempt++) {
    const order = randomPath(size);
    const walls = wallsForPath(size, order, doors);
    if (!walls) continue;
    let level = { size, clues: order, walls };
    // Remove a clue only when the remaining clues still determine a unique path.
    for (const cell of shuffle(order.slice(1, -1))) {
      const trial = {
        ...level,
        clues: level.clues.filter((clue) => clue !== cell),
      };
      if (analyze(trial, 6500).rating) level = trial;
    }
    if (level.clues.length > maxClues) continue;
    const key = signature(level);
    if (seen.has(key)) continue;
    const result = analyze(level);
    if (!gateFork(level, result, 30000)) continue;
    seen.add(key);
    return { level, score: result.rating.score };
  }
  throw Error(
    `Could not find a sparse ${size}×${size} board with ${doors} gates`,
  );
}

function shapeLevel(size, seen, doors = 0) {
  const budget = 10000;
  const target = size + (doors ? 1 : 2);
  const shapes = ["straight", "turn"];
  const attempts = doors ? 1600 : 600;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const order = randomPath(size);
    const walls = doors ? wallsForPath(size, order, doors) : null;
    if (doors && !walls) continue;
    let level = { size, clues: order, marks: [], ...(walls && { walls }) };
    const positions = shuffle(
      Array.from({ length: order.length - 2 }, (_, i) => i + 1),
    );
    // Replace numbered clues with the shape used by the route at those cells.
    // Keep each replacement only while the remaining information gives one solution.
    for (const i of positions) {
      if (level.clues.length <= target) break;
      const cell = order[i];
      const mark =
        cell - order[i - 1] === order[i + 1] - cell ? "straight" : "turn";
      const trial = {
        ...level,
        clues: level.clues.filter((clue) => clue !== cell),
        marks: [...level.marks, [cell, mark]],
      };
      if (analyze(trial, budget).rating) level = trial;
    }
    if (level.clues.length > target + 1) continue;
    for (const mark of shuffle([...level.marks])) {
      const trial = {
        ...level,
        marks: level.marks.filter((entry) => entry !== mark),
      };
      if (trial.marks.filter(([, shape]) => shape === mark[1]).length < 3)
        continue;
      if (analyze(trial, budget).rating) level = trial;
    }
    if (level.marks.length > Math.floor(size ** 2 / 3)) continue;
    if (
      !shapes.every(
        (shape) => level.marks.filter(([, kind]) => kind === shape).length >= 3,
      )
    )
      continue;
    level.marks.sort(([a], [b]) => a - b);
    const key = signature(level);
    if (seen.has(key)) continue;
    const result = analyze(level, budget);
    if (result.rating?.tier !== 3) continue;
    if (
      !shapes.every((shape) => {
        const trial = {
          ...level,
          marks: level.marks.filter(([, kind]) => kind !== shape),
        };
        return analyze(trial, budget).solutions.length === 2;
      })
    )
      continue;
    if (doors && !markedGateFork(level, result, 30000)) continue;
    seen.add(key);
    return { level, score: result.rating.score };
  }
  throw Error(
    `Could not find an expert ${size}×${size} straight and turn board with ${doors} gates`,
  );
}

function signature({ size, clues, walls = [], holes = [], marks = [] }) {
  let best;
  for (const transpose of [false, true]) {
    for (const flipRow of [false, true]) {
      for (const flipCol of [false, true]) {
        function transform(cell) {
          let row = Math.floor(cell / size),
            col = cell % size;
          if (transpose) [row, col] = [col, row];
          return (
            (flipRow ? size - 1 - row : row) * size +
            (flipCol ? size - 1 - col : col)
          );
        }
        const digits = clues.map(transform);
        const wallsKey = walls
          .map((wall) =>
            wall
              .map(transform)
              .sort((a, b) => a - b)
              .join("-"),
          )
          .sort();
        const holesKey = holes.map(transform).sort((a, b) => a - b);
        const marksKey = marks
          .map(([cell, kind]) => [transform(cell), kind])
          .sort(([a], [b]) => a - b);
        for (const sequence of [digits, [...digits].reverse()]) {
          const key = JSON.stringify([
            size,
            sequence,
            wallsKey,
            holesKey,
            marksKey,
          ]);
          if (!best || key < best) best = key;
        }
      }
    }
  }
  return best;
}

function generate() {
  const bank = [];
  const seen = new Set();
  for (const [category, groups] of categories) {
    const levels = [];
    for (const [size, tier, count = 1] of groups) {
      const batch = [];
      for (let attempt = 0; batch.length < count; attempt++) {
        if (attempt === 5000)
          throw Error(
            `Could not fill ${category} ${size}×${size} tier ${tier}`,
          );
        const level = layout(
          size,
          category,
          tier,
          levels.length + batch.length,
        );
        if (category === "tutorial") {
          const lesson = levels.length;
          const [start, second, ...later] = level.clues;
          if (
            lesson === 1 &&
            !later.some((cell) => neighbors(start, size).includes(cell))
          )
            continue;
          if (lesson === 3 && !neighbors(start, size).includes(later.at(-1)))
            continue;
          if (
            lesson === 5 &&
            neighbors(start, size).every(
              (cell) => cell !== second && later.includes(cell),
            )
          )
            continue;
        }
        const result = analyze(level, 12000);
        if (result.rating?.tier !== tier) continue;
        if (
          category === "walls" &&
          analyze({ ...level, walls: [] }, 12000).solutions.length !== 2
        )
          continue;
        if (
          category === "tutorial" &&
          levels.length === 5 &&
          !result.rating.score
        )
          continue;
        const key = signature(level);
        if (seen.has(key)) continue;
        seen.add(key);
        batch.push({ level, score: result.rating.score });
      }
      levels.push(...batch.map(({ level, score }) => ({ level, score, tier })));
    }
    if (category !== "tutorial")
      levels.sort(
        (a, b) =>
          a.tier - b.tier || a.score - b.score || a.level.size - b.level.size,
      );
    bank.push(
      ...levels.map(({ level, tier }, i) => ({
        id: `${category}-${i + 1}`,
        category,
        difficulty: difficulties[tier],
        ...level,
      })),
    );
    process.stdout.write(`${category}: ${levels.length}\n`);
  }
  // Generate these after the original 70 so their IDs and boards stay stable.
  const gates = [7, 8].flatMap((size) =>
    [2, 3].flatMap((doors) =>
      Array.from({ length: 2 }, () => gateLevel(size, doors, seen)),
    ),
  );
  gates.sort((a, b) => a.score - b.score);
  process.stdout.write(`multiple gates: ${gates.length}\n`);
  const withGates = bank.flatMap((level) =>
    level.id === "walls-8"
      ? [
          level,
          ...gates.map(({ level }, i) => ({
            id: `gates-${i + 1}`,
            category: "walls",
            set: "gates",
            difficulty: "expert",
            ...level,
          })),
        ]
      : [level],
  );
  const shapes = [7, 8].flatMap((size) =>
    Array.from({ length: 4 }, () => shapeLevel(size, seen)),
  );
  shapes.sort((a, b) => a.score - b.score);
  process.stdout.write(`straight and turn: ${shapes.length}\n`);
  const markedGates = [7, 8].flatMap((size) =>
    [2, 3].flatMap((doors) =>
      Array.from({ length: 2 }, () => shapeLevel(size, seen, doors)),
    ),
  );
  markedGates.sort((a, b) => a.score - b.score);
  process.stdout.write(`gates and turns: ${markedGates.length}\n`);
  return [
    ...withGates,
    ...shapes.map(({ level }, i) => ({
      id: `shapes-${i + 1}`,
      category: "shapes",
      difficulty: "expert",
      ...level,
    })),
    ...markedGates.map(({ level }, i) => ({
      id: `marked-gates-${i + 1}`,
      category: "marked-gates",
      difficulty: "expert",
      ...level,
    })),
  ];
}

module.exports = { signature };

if (require.main === module) {
  const bank = generate();
  const output =
    '"use strict";\n// Generated by scripts/number-path/generate.cjs.\n' +
    "WorkTimeApp.data.numberPath = [\n" +
    bank.map((level) => "  " + JSON.stringify(level) + ",").join("\n") +
    "\n];\n";
  fs.writeFileSync(
    path.join(__dirname, "../../assets/data/number-path.js"),
    output,
  );
}
