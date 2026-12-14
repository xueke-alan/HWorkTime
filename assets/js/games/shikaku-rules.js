"use strict";
WorkTimeApp.games.shikakuRules = (() => {
  const groups = [
    "tutorial",
    "easy",
    "medium",
    "8x8",
    "10x10",
    "12x12",
    "15x15",
  ];
  const previousGroups = { hard: "8x8", expert: "8x8", "11x15": "15x15" };
  const levels = WorkTimeApp.data.shikaku;
  const legacy = WorkTimeApp.data.shikakuLegacy ?? [];
  const byId = new Map(
    [...levels, ...legacy].map((level) => [level.id, level]),
  );
  const bit = (cell) => 1n << BigInt(cell);
  const row = (cols, cell) => Math.floor(cell / cols);

  function rectangle(cols, a, b) {
    const top = Math.min(row(cols, a), row(cols, b));
    const bottom = Math.max(row(cols, a), row(cols, b));
    const left = Math.min(a % cols, b % cols);
    const right = Math.max(a % cols, b % cols);
    const cells = [];
    let mask = 0n;
    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        const cell = r * cols + c;
        cells.push(cell);
        mask |= bit(cell);
      }
    }
    return { top, bottom, left, right, cells, mask };
  }

  function problem(level) {
    const { rows, cols, clues } = level;
    const digits = new Map(clues);
    const candidates = clues.map(([cell, area], clue) => {
      const options = [];
      const r = row(cols, cell);
      const c = cell % cols;
      for (let height = 1; height <= rows; height++) {
        const width = area / height;
        if (!Number.isInteger(width) || width > cols) continue;
        for (
          let top = Math.max(0, r - height + 1);
          top <= Math.min(r, rows - height);
          top++
        ) {
          for (
            let left = Math.max(0, c - width + 1);
            left <= Math.min(c, cols - width);
            left++
          ) {
            const a = top * cols + left;
            const b = (top + height - 1) * cols + left + width - 1;
            const rect = rectangle(cols, a, b);
            if (rect.cells.some((i) => i !== cell && digits.has(i))) continue;
            options.push({ ...rect, a, b, clue });
          }
        }
      }
      return options;
    });
    const all = candidates.flat();
    const cover = Array.from({ length: rows * cols }, () => []);
    for (const rect of all) {
      for (const cell of rect.cells) cover[cell].push(rect);
    }
    return { candidates, cover };
  }

  // Exact cover counts solutions independently of the human-style deductions.
  function countSolutions({ cover }) {
    const bits = cover.map((_, i) => bit(i));
    function search(occupied) {
      let best;
      for (let cell = 0; cell < cover.length; cell++) {
        if (occupied & bits[cell]) continue;
        const options = cover[cell].filter((rect) => !(rect.mask & occupied));
        if (!options.length) return 0;
        if (!best || options.length < best.length) best = options;
      }
      if (!best) return 1;
      let count = 0;
      for (const rect of best) {
        count += search(occupied | rect.mask);
        if (count >= 2) return 2;
      }
      return count;
    }
    return search(0n);
  }

  function nextStep(state, cover, tier) {
    if (state.options.some((options) => !options.length))
      return { kind: "conflict" };
    for (const [clue, options] of state.options.entries()) {
      if (!state.fixed.has(clue) && options.length === 1)
        return { kind: "single", clue, rect: options[0] };
    }
    if (state.fixed.size === state.options.length) return { kind: "solved" };
    if (tier < 2) return { kind: "stalled" };

    const remaining = new Set(state.options.flat());
    for (const [cell, options] of cover.entries()) {
      if (state.occupied & bit(cell)) continue;
      const supports = options.filter((rect) => remaining.has(rect));
      if (!supports.length) return { kind: "conflict", cell };
      const { clue } = supports[0];
      if (
        supports.length < state.options[clue].length &&
        supports.every((rect) => rect.clue === clue)
      )
        return {
          kind: "coverage",
          clue,
          cell,
          remove: state.options[clue].filter(
            (rect) => !(rect.mask & bit(cell)),
          ),
        };
    }
    if (tier < 3) return { kind: "stalled" };

    for (const [clue, options] of state.options.entries()) {
      if (state.fixed.has(clue)) continue;
      const shared = options.reduce(
        (mask, rect) => mask & rect.mask,
        options[0].mask,
      );
      for (const cell of options[0].cells) {
        if (!(shared & bit(cell))) continue;
        const remove = cover[cell].filter(
          (rect) => rect.clue !== clue && remaining.has(rect),
        );
        if (remove.length) return { kind: "overlap", clue, cell, remove };
      }
    }
    if (tier < 4) return { kind: "stalled" };

    // Try one rectangle and apply only the first three tiers inside the trial.
    for (const options of state.options) {
      if (options.length < 2) continue;
      for (const rect of options) {
        const trial = {
          options: state.options.slice(),
          fixed: new Set(state.fixed),
          occupied: state.occupied,
        };
        apply(trial, { rect });
        const { end } = deduce(trial, cover, 3);
        if (end.kind === "conflict")
          return {
            kind: "contradiction",
            clue: rect.clue,
            rect,
            remove: [rect],
          };
      }
    }
    return { kind: "stalled" };
  }

  function apply(state, { rect, remove }) {
    if (remove) {
      const rejected = new Set(remove);
      for (const clue of new Set(remove.map((option) => option.clue))) {
        state.options[clue] = state.options[clue].filter(
          (option) => !rejected.has(option),
        );
      }
    } else {
      state.fixed.add(rect.clue);
      state.occupied |= rect.mask;
      state.options = state.options.map((options, clue) =>
        clue === rect.clue
          ? [rect]
          : options.filter((option) => !(option.mask & rect.mask)),
      );
    }
  }

  function start({ candidates }) {
    return {
      options: candidates.slice(),
      fixed: new Set(),
      occupied: 0n,
    };
  }

  function deduce(state, cover, tier) {
    const steps = [];
    for (;;) {
      const step = nextStep(state, cover, tier);
      if (
        !["single", "coverage", "overlap", "contradiction"].includes(step.kind)
      )
        return { end: step, steps };
      steps.push(step);
      apply(state, step);
    }
  }

  function rate(puzzle) {
    for (let tier = 1; tier <= 4; tier++) {
      const { end, steps } = deduce(start(puzzle), puzzle.cover, tier);
      if (end.kind === "solved") return { tier, steps };
      if (end.kind === "conflict") return null;
    }
    return null;
  }

  function assess(level, rect, occupied) {
    if (rect.mask & occupied) return "occupied";
    const found = level.clues.filter(([cell]) =>
      Boolean(rect.mask & bit(cell)),
    );
    if (found.length !== 1) return "oneClue";
    return found[0][1] === rect.cells.length ? "" : "wrongArea";
  }

  const fresh = () => ({
    version: 1,
    group: groups[0],
    current: null,
    drafts: {},
    completed: {},
  });
  const record = (value) =>
    value && typeof value === "object" && !Array.isArray(value);
  function restore(input) {
    if (
      !record(input) ||
      input.version !== 1 ||
      !(
        groups.includes(input.group) ||
        input.group === "legacy" ||
        Object.hasOwn(previousGroups, input.group)
      ) ||
      !record(input.drafts) ||
      !record(input.completed)
    )
      return null;
    const save = fresh();
    save.group = Object.hasOwn(previousGroups, input.group)
      ? previousGroups[input.group]
      : input.group;
    for (const [id, regions] of Object.entries(input.drafts)) {
      const level = byId.get(id);
      if (
        !level ||
        !Array.isArray(regions) ||
        regions.length > level.clues.length
      )
        return null;
      let occupied = 0n;
      const cleaned = [];
      for (const pair of regions) {
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          !Array.from(pair).every(
            (i) => Number.isInteger(i) && i >= 0 && i < level.rows * level.cols,
          )
        )
          return null;
        const rect = rectangle(level.cols, ...pair);
        if (assess(level, rect, occupied)) return null;
        occupied |= rect.mask;
        cleaned.push([rect.cells[0], rect.cells.at(-1)]);
      }
      save.drafts[id] = cleaned;
    }
    for (const [id, done] of Object.entries(input.completed)) {
      if (!byId.has(id) || done !== true) return null;
      save.completed[id] = true;
    }
    if (
      input.current !== null &&
      (!byId.has(input.current) || !Object.hasOwn(save.drafts, input.current))
    )
      return null;
    save.current = input.current;
    if (save.current) save.group = byId.get(save.current).group;
    if (
      save.group === "legacy" &&
      !legacy.some(({ id }) => save.drafts[id] || save.completed[id])
    )
      save.group = "8x8";
    return save;
  }

  return {
    groups,
    levels,
    legacy,
    byId,
    rectangle,
    problem,
    countSolutions,
    rate,
    assess,
    fresh,
    restore,
  };
})();
