"use strict";
WorkTimeApp.games.akariRules = (() => {
  const levels = WorkTimeApp.data.akari;
  const groups = [...new Set(levels.map((level) => level.group))];
  const legacy = WorkTimeApp.data.akariLegacy ?? [];
  const byId = new Map(
    [...levels, ...legacy].map((level) => [level.id, level]),
  );
  const previousGroups = {
    tutorial: "5x5",
    easy: "5x5",
    medium: "6x6",
    hard: "8x8",
    expert: "10x10",
  };
  const EMPTY = 0,
    BULB = 1,
    MARK = 2;

  function problem({ size, layout }) {
    const walls = [...layout].map((cell) => (cell === "." ? null : cell));
    const open = walls.flatMap((wall, i) => (wall === null ? [i] : []));
    const horizontal = [];
    const vertical = [];
    const segments = [];
    for (const stride of [1, size]) {
      const lines = stride === 1 ? horizontal : vertical;
      const coordinate =
        stride === 1
          ? (cell) => cell % size
          : (cell) => Math.floor(cell / size);
      for (const cell of open) {
        if (coordinate(cell) && walls[cell - stride] === null) continue;
        const line = [cell];
        for (let distance = 1; distance + coordinate(cell) < size; distance++) {
          const next = cell + stride * distance;
          if (walls[next] !== null) break;
          line.push(next);
        }
        for (const i of line) lines[i] = line;
        segments.push(line);
      }
    }
    const visible = open.reduce((result, i) => {
      result[i] = [...horizontal[i], ...vertical[i].filter((j) => j !== i)];
      return result;
    }, []);
    const clues = walls.flatMap((wall, i) => {
      if (wall === null || wall === "#") return [];
      const adjacent = [
        i >= size ? i - size : -1,
        i + size,
        i % size ? i - 1 : -1,
        i % size < size - 1 ? i + 1 : -1,
      ].filter((cell) => walls[cell] === null);
      return [{ i, adjacent, target: Number(wall) }];
    });
    const constraints = [
      ...clues.map(({ adjacent, target }) => ({
        cells: adjacent,
        min: target,
        max: target,
      })),
      ...segments.map((cells) => ({ cells, min: 0, max: 1 })),
      ...open.map((i) => ({
        cells: visible[i],
        min: 1,
        max: visible[i].length,
      })),
    ];
    return { size, walls, open, segments, visible, clues, constraints };
  }

  function inspect(puzzle, cells) {
    const lit = new Set();
    const conflicts = new Set();
    const excess = new Set();
    const matched = new Set();
    for (const i of puzzle.open) {
      if (cells[i] !== BULB) continue;
      for (const j of puzzle.visible[i]) {
        lit.add(j);
        if (j !== i && cells[j] === BULB) conflicts.add(i);
      }
    }
    for (const { i, adjacent, target } of puzzle.clues) {
      const count = adjacent.filter((j) => cells[j] === BULB).length;
      if (count === target) matched.add(i);
      if (count > target) excess.add(i);
    }
    return {
      lit,
      conflicts,
      excess,
      matched,
      solved:
        !conflicts.size &&
        lit.size === puzzle.open.length &&
        matched.size === puzzle.clues.length,
    };
  }

  function bounds({ cells, min, max }, state) {
    const unknown = [];
    let count = 0;
    for (const i of cells) {
      if (state[i] === EMPTY) unknown.push(i);
      if (state[i] === BULB) count++;
    }
    return {
      unknown,
      min: Math.max(0, min - count),
      max: Math.min(unknown.length, max - count),
    };
  }

  // A constraint either forces all of its remaining cells or bounds their sum.
  function propagate(puzzle, state, overlap = false) {
    for (;;) {
      const pending = [];
      let changed = false;
      for (const constraint of puzzle.constraints) {
        const { unknown, min, max } = bounds(constraint, state);
        if (min > max) return false;
        if (!unknown.length) continue;
        if (min === unknown.length || max === 0) {
          for (const i of unknown) state[i] = max === 0 ? MARK : BULB;
          changed = true;
        } else if (overlap && (min > 0 || max < unknown.length)) {
          pending.push({ unknown, min, max });
        }
      }
      if (changed) continue;
      if (!overlap) return true;
      // Compare overlapping sums. A lower bound in A and an upper bound in B
      // bound A's exclusive cells from below and B's from above.
      compare: for (const a of pending) {
        if (!a.min) continue;
        for (const b of pending) {
          if (b.max === b.unknown.length || a === b) continue;
          const onlyA = a.unknown.filter((i) => !b.unknown.includes(i));
          if (onlyA.length === a.unknown.length) continue;
          const onlyB = b.unknown.filter((i) => !a.unknown.includes(i));
          const difference = a.min - b.max;
          if (difference > onlyA.length) return false;
          if (difference !== onlyA.length || !(onlyA.length + onlyB.length))
            continue;
          for (const i of onlyA) state[i] = BULB;
          for (const i of onlyB) state[i] = MARK;
          changed = true;
          break compare;
        }
      }
      if (!changed) return true;
    }
  }

  function solve(puzzle) {
    let count = 0;
    let answer = null;
    function search(state) {
      if (!propagate(puzzle, state)) return;
      let options;
      for (const constraint of puzzle.constraints) {
        const { unknown, min } = bounds(constraint, state);
        if (min && (!options || unknown.length < options.length))
          options = unknown;
      }
      const cell = options?.[0] ?? puzzle.open.find((i) => state[i] === EMPTY);
      if (cell === undefined) {
        count++;
        answer ??= state;
        return;
      }
      const withBulb = state.slice();
      withBulb[cell] = BULB;
      search(withBulb);
      if (count < 2) {
        state[cell] = MARK;
        search(state);
      }
    }
    search(new Uint8Array(puzzle.walls.length));
    return { count, answer };
  }

  function difficulty(puzzle) {
    const state = new Uint8Array(puzzle.walls.length);
    const remaining = () => puzzle.open.filter((i) => state[i] === EMPTY);
    if (!propagate(puzzle, state)) return null;
    const basic = remaining().length;
    if (!basic) return { tier: 1, unresolved: 0 };
    if (!propagate(puzzle, state, true)) return null;
    const unresolved = remaining().length;
    if (!unresolved) return { tier: 2, unresolved: basic };
    // Hard boards resolve after one or two contradiction deductions with
    // basic propagation. Expert boards need a longer chain or stronger trials.
    for (let trialCount = 0; trialCount < 2; trialCount++) {
      let forced = false;
      for (const i of remaining()) {
        for (const value of [BULB, MARK]) {
          const trial = state.slice();
          trial[i] = value;
          if (!propagate(puzzle, trial)) {
            state[i] = value === BULB ? MARK : BULB;
            if (!propagate(puzzle, state, true)) return null;
            forced = true;
            break;
          }
        }
        if (forced) break;
      }
      if (!remaining().length) return { tier: 3, unresolved };
      if (!forced) break;
    }
    return { tier: 4, unresolved };
  }
  const rate = (puzzle) => difficulty(puzzle)?.tier ?? null;

  const savedLegacy = (save) =>
    legacy.filter(
      ({ id }) => save.current === id || save.drafts[id] || save.completed[id],
    );
  const fresh = () => ({
    version: 1,
    group: groups[0],
    current: null,
    completed: {},
    drafts: {},
  });
  function restore(input) {
    if (
      !input ||
      input.version !== 1 ||
      !(
        groups.includes(input.group) ||
        input.group === "legacy" ||
        Object.hasOwn(previousGroups, input.group)
      )
    )
      return null;
    const save = fresh();
    save.group = Object.hasOwn(previousGroups, input.group)
      ? previousGroups[input.group]
      : input.group;
    const current = byId.get(input.current);
    if (current) {
      save.group = current.group;
      save.current = current.id;
    }
    for (const { id, size, layout } of byId.values()) {
      if (input.completed?.[id] === true) save.completed[id] = true;
      const cells = input.drafts?.[id];
      if (
        Array.isArray(cells) &&
        cells.length === size ** 2 &&
        Array.from(cells).every(
          (cell, i) =>
            cell === EMPTY ||
            (layout[i] === "." && (cell === BULB || cell === MARK)),
        )
      )
        save.drafts[id] = cells.slice();
    }
    if (save.group === "legacy" && !savedLegacy(save).length)
      save.group = groups[0];
    return save;
  }

  return {
    groups,
    levels,
    byId,
    EMPTY,
    BULB,
    MARK,
    problem,
    inspect,
    solve,
    rate,
    difficulty,
    savedLegacy,
    fresh,
    restore,
  };
})();
