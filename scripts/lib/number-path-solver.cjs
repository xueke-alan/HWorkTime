"use strict";

// Exhaustive search over ordered paths. Each filter is a necessary condition
// for a completion, so a fully explored search with one solution proves uniqueness.
function searchBoard(
  { size, clues, holes = [], walls = [], marks = [] },
  budget,
  { prefix = [clues[0]], lookahead = Infinity, limit = 2 } = {},
) {
  const cells = size ** 2;
  const removed = new Set(holes);
  const blocked = new Set(walls.map(([a, b]) => a * cells + b));
  const shapes = new Map(marks);
  const adjacent = Array.from({ length: cells }, (_, cell) => {
    if (removed.has(cell)) return [];
    const col = cell % size;
    return [
      col > 0 ? cell - 1 : -1,
      col + 1 < size ? cell + 1 : -1,
      cell - size,
      cell + size,
    ].filter(
      (to) =>
        to >= 0 &&
        to < cells &&
        !removed.has(to) &&
        !blocked.has(Math.min(cell, to) * cells + Math.max(cell, to)),
    );
  });
  const numbers = new Int16Array(cells).fill(-1);
  clues.forEach((cell, index) => (numbers[cell] = index));
  const count = cells - removed.size;
  const finish = clues.at(-1);
  const visited = new Uint8Array(cells);
  visited[clues[0]] = 1;
  const queue = new Int16Array(cells);
  const seen = new Int32Array(cells);
  let stamp = 0;
  let nodes = 0;
  const solutions = [];
  const path = [clues[0]];
  const minimum = Math.min(count, prefix.length + lookahead);

  function flood(start, target = -1) {
    const mark = ++stamp;
    seen[start] = mark;
    queue[0] = start;
    let end = 1;
    for (let i = 0; i < end; i++) {
      for (const to of adjacent[queue[i]]) {
        if (visited[to] || seen[to] === mark) continue;
        if (to === target) return 1;
        if (target !== -1 && numbers[to] !== -1) continue;
        seen[to] = mark;
        queue[end++] = to;
      }
    }
    return target === -1 ? end : 0;
  }

  function matchesShape(previous, head, to) {
    const shape = shapes.get(head);
    return !shape || (head - previous === to - head) === (shape === "straight");
  }

  function candidates(previous, head, next, remaining) {
    return adjacent[head].filter(
      (to) =>
        !visited[to] &&
        (numbers[to] === -1 || numbers[to] === next) &&
        (to !== finish || remaining === 1) &&
        matchesShape(previous, head, to),
    );
  }

  function viable(previous, head, next, left, tier) {
    if (!left) return head === finish;
    const moves = candidates(previous, head, next, left);
    if (!moves.length) return false;
    const forced = [];
    for (let cell = 0; cell < cells; cell++) {
      if (visited[cell] || removed.has(cell)) continue;
      const exits = adjacent[cell].filter((to) => !visited[to]);
      const needed = cell === finish ? 1 : 2;
      if (shapes.has(cell)) {
        // A marked, unvisited cell needs two remaining edges of the right
        // shape. If one is from the current head, it must be the next cell.
        if (
          exits.some((a, i) =>
            exits.slice(i + 1).some((b) => matchesShape(a, cell, b)),
          )
        )
          continue;
        if (
          !moves.includes(cell) ||
          !exits.some((to) => matchesShape(head, cell, to))
        )
          return false;
      } else {
        if (exits.length >= needed) continue;
        if (exits.length + 1 < needed || !moves.includes(cell)) return false;
      }
      forced.push(cell);
      if (forced.length > 1) return false;
    }
    if (tier >= 1 && flood(finish) !== left) return false;
    if (tier >= 2) {
      // A segment cannot go through a checkpoint belonging to any other segment.
      for (let i = next; i < clues.length; i++) {
        if (!flood(i === next ? head : clues[i - 1], clues[i])) return false;
      }
    }
    return true;
  }

  function search(head, next, left) {
    if (++nodes > budget) return;
    const previous = path.at(-2);
    if (!viable(previous, head, next, left, 2)) return;
    if (path.length >= minimum) {
      solutions.push([...path]);
      return;
    }
    for (const to of candidates(previous, head, next, left)) {
      visited[to] = 1;
      path.push(to);
      search(to, next + Number(numbers[to] === next), left - 1);
      path.pop();
      visited[to] = 0;
      if (solutions.length >= limit || nodes > budget) break;
    }
  }
  function searchFromPrefix() {
    if (prefix[0] !== clues[0]) return;
    let next = 1;
    for (const cell of prefix.slice(1)) {
      if (
        !candidates(
          path.at(-2),
          path.at(-1),
          next,
          count - path.length,
        ).includes(cell)
      )
        return;
      path.push(cell);
      visited[cell] = 1;
      if (numbers[cell] === next) next++;
    }
    search(path.at(-1), next, count - path.length);
  }
  searchFromPrefix();

  function grade(solution) {
    const decisions = [0, 0, 0, 0];
    const forks = [];
    let ambiguity = 0;
    let next = 1;
    function survives(previous, to, checkpoint, left, tier) {
      visited[to] = 1;
      const result = viable(
        previous,
        to,
        checkpoint + Number(numbers[to] === checkpoint),
        left,
        tier,
      );
      visited[to] = 0;
      return result;
    }
    for (let i = 1; i < count; i++) {
      const chosen = solution[i];
      const head = solution[i - 1];
      const left = count - i;
      for (const other of candidates(solution[i - 2], head, next, left)) {
        if (other === chosen) continue;
        ambiguity++;
        let tier = 0;
        while (tier < 3 && survives(head, other, next, left - 1, tier)) tier++;
        decisions[tier]++;
        if (tier === 3) forks.push({ index: i, alternative: other });
      }
      visited[chosen] = 1;
      if (numbers[chosen] === next) next++;
    }
    const tier = Math.max(0, decisions.findLastIndex(Boolean));
    return {
      tier,
      decisions,
      forks,
      score:
        ambiguity + decisions[1] * 3 + decisions[2] * 6 + decisions[3] * 12,
    };
  }

  const complete = nodes <= budget;
  return {
    solutions,
    complete,
    nodes,
    rating:
      complete && limit === 2 && solutions.length === 1
        ? grade(solutions[0])
        : null,
  };
}

function analyze(level, budget = Infinity) {
  return searchBoard(level, budget);
}

function findContinuation(
  level,
  prefix,
  { budget = Infinity, lookahead = Infinity } = {},
) {
  return searchBoard(level, budget, { prefix, lookahead, limit: 1 })
    .solutions[0];
}

module.exports = { analyze, findContinuation };
