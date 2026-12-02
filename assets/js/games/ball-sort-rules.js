"use strict";
WorkTimeApp.games.ballSortRules = (() => {
  const capacity = 4;
  const chapterStarts = [0, 9, 18, 24, 30, 36];
  const chapterCount = chapterStarts.length;
  const chapterFor = (index) =>
    chapterStarts.findLastIndex((start) => start <= index);
  // Ball IDs are their original slot, so moving or undoing a ball never
  // transfers its revealed color to another ball in the same position.
  function create(level) {
    return {
      tubes: level.tubes.map((tube, i) =>
        Array.from(tube, (_, slot) => i * capacity + slot),
      ),
      path: [],
      revealed: [],
    };
  }
  const color = (level, ball) =>
    level.tubes[Math.floor(ball / capacity)][ball % capacity];
  function canMove(level, state, from, to) {
    const source = state.tubes[from],
      target = state.tubes[to];
    return Boolean(
      Number.isInteger(from) &&
      Number.isInteger(to) &&
      from !== to &&
      source?.length &&
      target &&
      target.length < capacity &&
      (!target.length ||
        color(level, source.at(-1)) === color(level, target.at(-1))),
    );
  }
  function sorted(level, tube) {
    return (
      tube.length === capacity &&
      tube.every((ball) => color(level, ball) === color(level, tube[0]))
    );
  }
  function won(level, state) {
    return state.tubes.every((tube) => !tube.length || sorted(level, tube));
  }
  function move(level, state, from, to) {
    if (!canMove(level, state, from, to) || won(level, state)) return false;
    const source = state.tubes[from];
    state.tubes[to].push(source.pop());
    const exposed = source.at(-1);
    if (level.hidden.includes(exposed) && !state.revealed.includes(exposed))
      state.revealed.push(exposed);
    state.path.push([from, to]);
    return true;
  }
  function undo(state) {
    const last = state.path.pop();
    if (!last) return false;
    const [from, to] = last;
    state.tubes[from].push(state.tubes[to].pop());
    return true;
  }
  function replay(level, path) {
    if (!Array.isArray(path)) return null;
    const state = create(level);
    for (const step of path) {
      if (
        !Array.isArray(step) ||
        step.length !== 2 ||
        !move(level, state, ...step)
      )
        return null;
    }
    return state;
  }
  const fresh = () => ({
    version: 1,
    chapter: 0,
    current: null,
    drafts: {},
    completed: {},
  });
  const record = (value) =>
    value && typeof value === "object" && !Array.isArray(value);
  function restore(input) {
    const levels = WorkTimeApp.data.ballSort;
    if (
      !record(input) ||
      input.version !== 1 ||
      !Number.isInteger(input.chapter) ||
      input.chapter < 0 ||
      input.chapter >= chapterCount ||
      !record(input.drafts) ||
      !record(input.completed)
    )
      return null;
    const data = fresh();
    data.chapter = input.chapter;
    for (const [id, draft] of Object.entries(input.drafts)) {
      const level = levels.find((entry) => entry.id === id);
      if (
        !level ||
        !record(draft) ||
        !Array.isArray(draft.revealed) ||
        draft.revealed.length > level.hidden.length ||
        !draft.revealed.every((ball) => level.hidden.includes(ball))
      )
        return null;
      const state = replay(level, draft.path);
      if (!state) return null;
      data.drafts[id] = {
        path: state.path,
        revealed: [...new Set([...state.revealed, ...draft.revealed])],
      };
    }
    for (const [id, path] of Object.entries(input.completed)) {
      const level = levels.find((entry) => entry.id === id);
      const state = level && replay(level, path);
      if (!state || !won(level, state)) return null;
      data.completed[id] = state.path;
    }
    if (
      input.current !== null &&
      (typeof input.current !== "string" ||
        !Object.hasOwn(data.drafts, input.current))
    )
      return null;
    data.current = input.current;
    if (data.current)
      data.chapter = chapterFor(
        levels.findIndex((level) => level.id === data.current),
      );
    return data;
  }
  return {
    capacity,
    chapterFor,
    chapterCount,
    create,
    color,
    canMove,
    sorted,
    won,
    move,
    undo,
    replay,
    restore,
    fresh,
  };
})();
