"use strict";
WorkTimeApp.games.numberPathRules = (() => {
  const groups = [
    { id: "tutorial", groupId: "learn" },
    ...["easy", "medium", "hard", "expert"].map((id) => ({
      id,
      groupId: "classic",
    })),
    ...["walls", "holes", "shapes", "marked-gates"].map((id) => ({
      id,
      groupId: "variants",
    })),
  ];
  function beside(level, from, to) {
    return (
      Math.abs(Math.floor(from / level.size) - Math.floor(to / level.size)) +
        Math.abs((from % level.size) - (to % level.size)) ===
      1
    );
  }
  function edgeKey(from, to) {
    return Math.min(from, to) + ":" + Math.max(from, to);
  }
  const byId = new Map();
  const totals = new Map();
  const levels = WorkTimeApp.data.numberPath.map((level) => {
    const number = (totals.get(level.category) ?? 0) + 1;
    totals.set(level.category, number);
    const holes = new Set(level.holes);
    const board = {
      ...level,
      number,
      numbers: new Map(level.clues.map((cell, i) => [cell, i + 1])),
      marks: new Map(level.marks),
      holes,
      blocked: new Set(level.walls?.map(([a, b]) => edgeKey(a, b))),
      count: level.size ** 2 - holes.size,
    };
    byId.set(level.id, board);
    return board;
  });
  function validCell(level, cell) {
    return (
      Number.isInteger(cell) &&
      cell >= 0 &&
      cell < level.size ** 2 &&
      !level.holes.has(cell)
    );
  }
  function nextNumber(level, path) {
    for (let i = path.length - 1; i >= 0; i--) {
      const number = level.numbers.get(path[i]);
      if (number) return number + 1;
    }
    return 1;
  }
  function canExtend(level, path, cell) {
    if (!validCell(level, cell)) return "missingCell";
    if (!path.length) return cell === level.clues[0] ? null : "startAtOne";
    const from = path.at(-1);
    if (!beside(level, from, cell)) return "adjacentOnly";
    if (level.blocked.has(edgeKey(from, cell))) return "blockedEdge";
    if (path.includes(cell)) return "alreadyVisited";
    const number = level.numbers.get(cell);
    if (number && number !== nextNumber(level, path)) return "inOrder";
    if (number === level.clues.length && path.length !== level.count - 1)
      return "finishLast";
    const mark = level.marks.get(from);
    if (mark) {
      const straight = from - path.at(-2) === cell - from;
      if (straight !== (mark === "straight")) return mark + "Required";
    }
    return null;
  }
  const won = (level, path) =>
    path.length === level.count && path.at(-1) === level.clues.at(-1);
  const fresh = () => ({
    version: 1,
    category: "tutorial",
    current: null,
    drafts: {},
    completed: {},
  });
  const newDraft = () => ({ path: [], elapsed: 0 });
  const record = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  const time = (value) => Number.isSafeInteger(value) && value >= 0;
  function restore(input) {
    if (
      !record(input) ||
      input.version !== 1 ||
      !totals.has(input.category) ||
      !record(input.drafts) ||
      !record(input.completed)
    )
      return null;
    const save = fresh();
    save.category = input.category;
    for (const [id, best] of Object.entries(input.completed)) {
      if (!byId.has(id) || !time(best)) return null;
      save.completed[id] = best;
    }
    for (const [id, draft] of Object.entries(input.drafts)) {
      const level = byId.get(id);
      if (
        !level ||
        !record(draft) ||
        !time(draft.elapsed) ||
        !Array.isArray(draft.path) ||
        draft.path.length > level.count
      )
        return null;
      const path = [];
      for (const cell of draft.path) {
        if (canExtend(level, path, cell)) return null;
        path.push(cell);
      }
      if (
        won(level, path) &&
        (!Object.hasOwn(save.completed, id) ||
          save.completed[id] > draft.elapsed)
      )
        return null;
      save.drafts[id] = { path, elapsed: draft.elapsed };
    }
    if (
      input.current !== null &&
      (!Object.hasOwn(save.drafts, input.current) ||
        byId.get(input.current)?.category !== input.category)
    )
      return null;
    save.current = input.current;
    return save;
  }
  return {
    groups,
    levels,
    byId,
    validCell,
    canExtend,
    nextNumber,
    won,
    fresh,
    newDraft,
    restore,
  };
})();
