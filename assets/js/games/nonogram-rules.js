"use strict";
WorkTimeApp.games.nonogramRules = (() => {
  const levels = WorkTimeApp.data.nonogram;
  const sizes = [...new Set(levels.map((level) => level.rows.length))];
  const byId = new Map(levels.map((level) => [level.id, level]));
  // Keep dimensions for validating drafts from earlier catalogs.
  const retired28 = new Set([
    "watermelonSlice",
    "cassetteTape",
    "bambooPanda",
    "typewriter",
    "filmProjector",
    "accordion",
    "rhinoceros",
    "waterTower",
    "harborSeal",
    "toriiGate",
    "sewingMachine",
    "streetcar",
    "toucan",
    "pineapple",
    "shoreCrab",
    "camperVan",
    "hedgehog",
    "broccoli",
    "sunflower",
    "snareDrum",
    "harvestPumpkin",
    "igloo",
    "monstera",
    "lotusBlossom",
    "giraffe",
    "mapleLeaf",
    "lunarRover",
    "flamingo",
    "microscope",
    "maracas",
  ]);
  // The original enlarged 30×30 pictures were also replaced.
  function retiredSize(id) {
    if (retired28.has(id)) return 28;
    if (typeof id === "string" && /^level3(?:0[1-9]|[12]\d|30)$/.test(id))
      return 30;
  }
  function runs(line) {
    const groups = [];
    let length = 0;
    for (const filled of line) {
      if (filled) length++;
      else if (length) {
        groups.push(length);
        length = 0;
      }
    }
    if (length) groups.push(length);
    return groups;
  }
  function clues(level) {
    const rows = level.rows.map((row) => [...row].map((cell) => cell === "#"));
    return {
      rows: rows.map(runs),
      cols: rows.map((_, col) => runs(rows.map((row) => row[col]))),
    };
  }
  function satisfied(cells, start, stride, size, clue) {
    const actual = runs(
      Array.from({ length: size }, (_, i) => cells[start + stride * i] === 1),
    );
    return (
      actual.length === clue.length && actual.every((n, i) => n === clue[i])
    );
  }
  function won(level, cells) {
    const size = level.rows.length;
    return level.rows.every((row, r) =>
      [...row].every(
        (cell, c) => (cells[r * size + c] === 1) === (cell === "#"),
      ),
    );
  }
  function startStroke(cells, index, tool) {
    return { value: cells[index] === tool ? 0 : tool, before: new Map() };
  }
  function paint(cells, stroke, index) {
    if (cells[index] === stroke.value || stroke.before.has(index)) return;
    stroke.before.set(index, cells[index]);
    cells[index] = stroke.value;
  }
  function undo(cells, stroke) {
    for (const [index, value] of stroke.before) cells[index] = value;
  }
  const fresh = () => ({
    version: 1,
    size: sizes[0],
    current: null,
    drafts: {},
    completed: {},
    completionStats: {},
  });
  const newDraft = (level) => ({
    cells: Array(level.rows.length ** 2).fill(0),
    elapsed: 0,
  });
  const record = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v);
  const time = (v) => Number.isSafeInteger(v) && v >= 0;
  function recordCompletion(save, id, elapsed) {
    save.completed[id] = Math.min(save.completed[id] ?? Infinity, elapsed);
    const previous = save.completionStats[id];
    const count = (previous?.count ?? 0) + 1;
    const totalElapsed = (previous?.totalElapsed ?? 0) + elapsed;
    if (Number.isSafeInteger(count) && time(totalElapsed))
      save.completionStats[id] = { count, totalElapsed };
  }
  function restore(input) {
    if (
      !record(input) ||
      input.version !== 1 ||
      (!sizes.includes(input.size) && input.size !== 28) ||
      !record(input.drafts) ||
      !record(input.completed)
    )
      return null;
    const save = fresh();
    save.size = input.size === 28 ? 25 : input.size;
    for (const [id, draft] of Object.entries(input.drafts)) {
      const level = byId.get(id);
      const size = level?.rows.length ?? retiredSize(id);
      if (
        !size ||
        !record(draft) ||
        !time(draft.elapsed) ||
        !Array.isArray(draft.cells) ||
        draft.cells.length !== size ** 2 ||
        !Array.from(draft.cells).every((v) => v === 0 || v === 1 || v === 2)
      )
        return null;
      if (level)
        save.drafts[id] = { elapsed: draft.elapsed, cells: [...draft.cells] };
    }
    for (const [id, best] of Object.entries(input.completed)) {
      if ((!byId.has(id) && !retiredSize(id)) || !time(best)) return null;
      if (byId.has(id)) save.completed[id] = best;
    }
    if (input.completionStats !== undefined) {
      if (!record(input.completionStats)) return null;
      for (const [id, stats] of Object.entries(input.completionStats)) {
        if (
          !Object.hasOwn(input.completed, id) ||
          !record(stats) ||
          !Number.isSafeInteger(stats.count) ||
          stats.count < 1 ||
          !time(stats.totalElapsed) ||
          stats.totalElapsed / stats.count < input.completed[id]
        )
          return null;
        if (byId.has(id))
          save.completionStats[id] = {
            count: stats.count,
            totalElapsed: stats.totalElapsed,
          };
      }
    }
    for (const [id, best] of Object.entries(save.completed)) {
      const stats = save.completionStats[id];
      if (stats) {
        // A slower single-run total leaves the stored best as a separate attempt.
        if (stats.count === 1 && stats.totalElapsed > best)
          recordCompletion(save, id, best);
        continue;
      }
      recordCompletion(save, id, best);
      // A completed draft preserves the most recent run in older saves.
      const draft = save.drafts[id];
      if (draft && draft.elapsed !== best && won(byId.get(id), draft.cells))
        recordCompletion(save, id, draft.elapsed);
    }
    const removedSize = retiredSize(input.current);
    if (removedSize) {
      if (
        input.size !== removedSize ||
        !Object.hasOwn(input.drafts, input.current)
      )
        return null;
      return save;
    }
    if (
      input.current !== null &&
      (!byId.has(input.current) ||
        !Object.hasOwn(save.drafts, input.current) ||
        byId.get(input.current).rows.length !== input.size)
    )
      return null;
    save.current = input.current;
    return save;
  }
  return {
    sizes,
    clues,
    satisfied,
    won,
    startStroke,
    paint,
    undo,
    fresh,
    newDraft,
    recordCompletion,
    restore,
  };
})();
