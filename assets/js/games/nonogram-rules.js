"use strict";
WorkTimeApp.games.nonogramRules = (() => {
  const levels = WorkTimeApp.data.nonogram;
  const sizes = [...new Set(levels.map((level) => level.rows.length))];
  const byId = new Map(levels.map((level) => [level.id, level]));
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
  });
  const newDraft = (level) => ({
    cells: Array(level.rows.length ** 2).fill(0),
    elapsed: 0,
  });
  const record = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v);
  const time = (v) => Number.isSafeInteger(v) && v >= 0;
  function restore(input) {
    if (
      !record(input) ||
      input.version !== 1 ||
      !sizes.includes(input.size) ||
      !record(input.drafts) ||
      !record(input.completed)
    )
      return null;
    const save = fresh();
    save.size = input.size;
    for (const [id, draft] of Object.entries(input.drafts)) {
      const level = byId.get(id);
      if (
        !level ||
        !record(draft) ||
        !time(draft.elapsed) ||
        !Array.isArray(draft.cells) ||
        draft.cells.length !== level.rows.length ** 2 ||
        !Array.from(draft.cells).every((v) => v === 0 || v === 1 || v === 2)
      )
        return null;
      save.drafts[id] = { elapsed: draft.elapsed, cells: [...draft.cells] };
    }
    for (const [id, best] of Object.entries(input.completed)) {
      if (!byId.has(id) || !time(best)) return null;
      save.completed[id] = best;
    }
    if (
      input.current !== null &&
      (!byId.has(input.current) ||
        !Object.hasOwn(save.drafts, input.current) ||
        byId.get(input.current).rows.length !== save.size)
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
    restore,
  };
})();
