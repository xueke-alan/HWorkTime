"use strict";

const { findContinuation } = require("./number-path-solver.cjs");
const edge = (a, b) => `${Math.min(a, b)}:${Math.max(a, b)}`;

// Each barrier crosses the board from edge to edge. Missing wall segments
// are the only connections between the two sides.
function barriers(size) {
  const cuts = [];
  for (let split = 2; split <= size - 2; split++) {
    cuts.push(
      Array.from({ length: size }, (_, row) => {
        const cell = row * size + split - 1;
        return [cell, cell + 1];
      }),
    );
    cuts.push(
      Array.from({ length: size }, (_, col) => {
        const cell = (split - 1) * size + col;
        return [cell, cell + size];
      }),
    );
  }
  return cuts;
}

function gateLayout({ size, walls }) {
  if (walls.length < size - 3 || walls.length > size - 2) return null;
  const blocked = new Set(walls.map(([a, b]) => edge(a, b)));
  const barrier = barriers(size).find(
    (cut) =>
      cut.filter(([a, b]) => blocked.has(edge(a, b))).length === walls.length,
  );
  if (!barrier) return null;
  const isDoor = ([a, b]) => !blocked.has(edge(a, b));
  // Adjacent gaps form one wide opening, so each door needs a wall between it
  // and the next door along the barrier.
  if (
    barrier.some((pair, i) => i > 0 && isDoor(pair) && isDoor(barrier[i - 1]))
  )
    return null;
  return barrier.filter(isDoor);
}

function crossingOrder(path, doors) {
  const keys = new Set(doors.map(([a, b]) => edge(a, b)));
  return path
    .slice(1)
    .flatMap((cell, i) =>
      keys.has(edge(path[i], cell)) ? [`${path[i]}>${cell}`] : [],
    )
    .join(",");
}

function findGateFork(
  level,
  analysis,
  budget,
  relaxations,
  { differentCrossings = false } = {},
) {
  const doors = gateLayout(level);
  if (!doors || analysis.rating?.tier !== 3) return null;
  const [solution] = analysis.solutions;
  const correctCrossings = crossingOrder(solution, doors);
  if (correctCrossings.split(",").filter(Boolean).length !== doors.length)
    return null;

  // Compare the very same wrong turn in all three searches. It has room to
  // keep moving, and each relaxation on its own is enough to make it solvable.
  for (const { index, alternative } of analysis.rating.forks) {
    const prefix = [...solution.slice(0, index), alternative];
    const choices = relaxations(level, new Set(prefix));
    if (!choices.length || prefix.length + 3 >= solution.length) continue;
    const preview = findContinuation(level, prefix, { budget, lookahead: 3 });
    if (!preview) continue;
    for (const { change, relaxed } of choices) {
      const withoutClue = findContinuation(change, prefix, { budget });
      if (
        !withoutClue ||
        (differentCrossings &&
          crossingOrder(withoutClue, doors) === correctCrossings)
      )
        continue;
      for (const [wallIndex, opened] of level.walls.entries()) {
        const wider = {
          ...level,
          walls: level.walls.filter((_, i) => i !== wallIndex),
        };
        const rerouted = findContinuation(wider, prefix, { budget });
        if (rerouted)
          return { prefix, relaxed, opened, preview, withoutClue, rerouted };
      }
    }
  }
  return null;
}

function gateFork(level, analysis, budget = Infinity) {
  const fork = findGateFork(
    level,
    analysis,
    budget,
    ({ clues }, touched) =>
      clues
        .slice(1, -1)
        .filter((cell) => !touched.has(cell))
        .slice(1)
        .map((checkpoint) => ({
          relaxed: checkpoint,
          change: {
            ...level,
            clues: clues.filter((cell) => cell !== checkpoint),
          },
        })),
    { differentCrossings: true },
  );
  if (!fork) return null;
  const { relaxed: checkpoint, withoutClue: reordered, ...paths } = fork;
  return { checkpoint, reordered, ...paths };
}

function markedGateFork(level, analysis, budget = Infinity) {
  return findGateFork(level, analysis, budget, ({ marks }, touched) =>
    marks
      .filter(([cell]) => !touched.has(cell))
      .map((mark) => ({
        relaxed: mark,
        change: { ...level, marks: marks.filter((entry) => entry !== mark) },
      })),
  );
}

module.exports = { barriers, gateLayout, gateFork, markedGateFork };
