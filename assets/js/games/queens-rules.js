"use strict";
WorkTimeApp.games.queensRules = (() => {
  const levels = WorkTimeApp.data.queens;
  const groups = ["tutorial", "easy", "medium", "hard", "expert"];
  const byId = new Map(levels.map((level) => [level.id, level]));
  const solver = WorkTimeApp.games.queensSolver;

  function conflicts(level, cells) {
    const { blocks } = solver.model(level);
    const occupied = [
      ...level.givens,
      ...cells.flatMap((cell, index) => (cell === 1 ? [index] : [])),
    ];
    return new Set(
      occupied.filter((index) =>
        occupied.some((other) => blocks[index][other]),
      ),
    );
  }

  function won(level, cells) {
    return (
      level.givens.length + cells.filter((cell) => cell === 1).length ===
        level.rows.length && conflicts(level, cells).size === 0
    );
  }

  const fresh = () => ({
    version: 1,
    group: groups[0],
    current: null,
    drafts: {},
    completed: {},
  });

  const newDraft = (level) => ({
    cells: Array(level.rows.length ** 2).fill(0),
    elapsed: 0,
  });

  function complete(previous, draft) {
    return {
      ...previous,
      elapsed: Math.min(previous?.elapsed ?? Infinity, draft.elapsed),
    };
  }

  const record = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  const time = (value) => Number.isSafeInteger(value) && value >= 0;
  function restore(input) {
    if (
      !record(input) ||
      input.version !== 1 ||
      !groups.includes(input.group) ||
      !record(input.drafts) ||
      !record(input.completed)
    )
      return null;
    const save = fresh();
    save.group = input.group;
    for (const [id, draft] of Object.entries(input.drafts)) {
      const level = byId.get(id);
      if (
        !level ||
        !record(draft) ||
        !time(draft.elapsed) ||
        (Object.hasOwn(draft, "hinted") && typeof draft.hinted !== "boolean") ||
        !Array.isArray(draft.cells) ||
        draft.cells.length !== level.rows.length ** 2 ||
        !Array.from(draft.cells).every(
          (cell) => cell === 0 || cell === 1 || cell === 2,
        ) ||
        !level.givens.every((index) => draft.cells[index] === 0)
      )
        return null;
      save.drafts[id] = {
        elapsed: draft.elapsed,
        cells: [...draft.cells],
      };
      if (Object.hasOwn(draft, "hinted")) save.drafts[id].hinted = draft.hinted;
    }
    for (const [id, best] of Object.entries(input.completed)) {
      if (!byId.has(id) || !record(best) || !time(best.elapsed)) return null;
      save.completed[id] = { elapsed: best.elapsed };
      // Preserve the historical timing record in existing saves and backups.
      if (Object.hasOwn(best, "unaided")) {
        if (
          best.unaided !== null &&
          (!time(best.unaided) || best.unaided < best.elapsed)
        )
          return null;
        save.completed[id].unaided = best.unaided;
      }
    }
    if (
      input.current !== null &&
      (!Object.hasOwn(save.drafts, input.current) ||
        byId.get(input.current)?.group !== save.group)
    )
      return null;
    save.current = input.current;
    return save;
  }

  return { groups, byId, conflicts, won, fresh, newDraft, complete, restore };
})();
