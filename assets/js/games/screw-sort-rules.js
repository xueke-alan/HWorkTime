"use strict";
WorkTimeApp.games.screwSortRules = (() => {
  const capacity = 5;
  function hangingPose(level, board, removed) {
    const pin = level.screws[board.screws.find((id) => !removed.has(id))];
    const dx = board.x + board.center.x * board.w - pin.x;
    const dy = board.y + board.center.y * board.h - pin.y;
    const angle = Math.hypot(dx, dy) < 1e-7 ? 0 : Math.atan2(dx, dy);
    return {
      x: pin.x,
      y: pin.y,
      angle,
      cos: Math.cos(angle),
      sin: Math.sin(angle),
    };
  }
  function create(level) {
    const removed = new Set();
    const activeBoxes = level.activeBoxes ?? 2;
    return {
      path: [],
      removed,
      legacySteps: 0,
      previousSteps: 0,
      poses: level.boards.map((b) =>
        b.screws.length === 1 ? hangingPose(level, b, removed) : null,
      ),
      left: level.boards.map((b) => b.screws.length),
      boxes: level.queue
        .slice(0, activeBoxes)
        .map((color, queueIndex) => ({ color, queueIndex, count: 0 })),
      next: activeBoxes,
      tray: [],
    };
  }
  function covers(board, pose, x, y) {
    // Move the fixed screw center into the plank's local, unrotated space.
    if (pose) {
      const dx = x - pose.x,
        dy = y - pose.y;
      x = pose.x + pose.cos * dx + pose.sin * dy;
      y = pose.y - pose.sin * dx + pose.cos * dy;
    }
    x = (x - board.x) / board.w;
    y = (y - board.y) / board.h;
    if (x < 0 || x > 1 || y < 0 || y > 1) return false;
    return (
      inRing(board.outline, x, y) &&
      !board.windows?.some((ring) => inRing(ring, x, y))
    );
  }
  function inRing(ring, x, y) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j],
        [bx, by] = ring[i];
      const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      if (
        Math.abs(cross) < 1e-9 &&
        (x - ax) * (x - bx) + (y - ay) * (y - by) <= 1e-9
      )
        return true;
      if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay))
        inside = !inside;
    }
    return inside;
  }
  function exposed(level, state, id, classic = false) {
    if (!Number.isInteger(id)) return false;
    const screw = level.screws[id];
    if (!screw || state.removed.has(id)) return false;
    return !level.boards.some(
      (board, i) =>
        state.left[i] &&
        (classic
          ? board.depth < level.boards[screw.board].depth &&
            screw.x >= board.x &&
            screw.x <= board.x + board.w &&
            screw.y >= board.y &&
            screw.y <= board.y + board.h
          : i < screw.board && covers(board, state.poses[i], screw.x, screw.y)),
    );
  }
  function canMove(level, state, id, classic = false) {
    return (
      exposed(level, state, id, classic) &&
      (state.tray.length < capacity ||
        state.boxes.some((box) => box?.color === level.screws[id].color))
    );
  }
  // Draining the tray can fill a replacement box and advance the queue again.
  function settle(level, state, slot, events) {
    while (state.boxes[slot]?.count === 3) {
      const color = level.queue[state.next];
      state.boxes[slot] = color
        ? { color, queueIndex: state.next, count: 0 }
        : null;
      events.push({ type: "box", slot, color });
      if (!color) break;
      state.next++;
      while (state.boxes[slot].count < 3 && state.tray.includes(color)) {
        const index = state.tray.indexOf(color);
        state.tray.splice(index, 1);
        state.boxes[slot].count++;
        events.push({ type: "drain", slot, index, color });
      }
    }
  }
  function move(level, state, id, classic = false) {
    if (!canMove(level, state, id, classic)) return null;
    const { color, board } = level.screws[id];
    const slot = state.boxes.findIndex((box) => box?.color === color);
    const events = [{ type: "screw", id, slot, color }];
    state.path.push(id);
    state.removed.add(id);
    if (--state.left[board] === 0) {
      state.poses[board] = null;
      events.push({ type: "drop", board });
    } else if (state.left[board] === 1) {
      state.poses[board] = hangingPose(
        level,
        level.boards[board],
        state.removed,
      );
      events.push({ type: "swing", board });
    }
    if (classic) state.legacySteps++;
    if (slot < 0) state.tray.push(color);
    else {
      state.boxes[slot].count++;
      settle(level, state, slot, events);
    }
    return events;
  }
  function replay(level, path, legacySteps = 0, previousSteps = legacySteps) {
    if (
      !Array.isArray(path) ||
      path.length > level.screws.length ||
      !Number.isInteger(legacySteps) ||
      legacySteps < 0 ||
      !Number.isInteger(previousSteps) ||
      previousSteps < legacySteps ||
      previousSteps > path.length ||
      (previousSteps > 0 && !level.previous)
    )
      return null;
    const state = create(previousSteps ? level.previous : level);
    for (let i = 0; i < previousSteps; i++)
      if (!move(level.previous, state, path[i], i < legacySteps)) return null;
    if (previousSteps) {
      state.previousSteps = previousSteps;
      state.poses = level.boards.map((b, i) =>
        state.left[i] === 1 ? hangingPose(level, b, state.removed) : null,
      );
    }
    for (let i = previousSteps; i < path.length; i++)
      if (!move(level, state, path[i])) return null;
    return state;
  }
  const undo = (level, state) =>
    state.path.length
      ? replay(
          level,
          state.path.slice(0, -1),
          Math.min(state.legacySteps, state.path.length - 1),
          Math.min(state.previousSteps, state.path.length - 1),
        )
      : state;
  const won = (level, state) =>
    state.path.length === level.screws.length &&
    !state.tray.length &&
    state.boxes.every((box) => !box);
  const fresh = () => ({
    version: 1,
    physics: 1,
    design: 2,
    current: null,
    drafts: {},
    completed: {},
    legacyWins: {},
    previousWins: {},
  });
  function restore(input) {
    const record = (v) =>
      v !== null && typeof v === "object" && !Array.isArray(v);
    if (
      !record(input) ||
      input.version !== 1 ||
      (input.physics !== undefined && input.physics !== 1) ||
      (input.design !== undefined && input.design !== 2) ||
      (input.previousWins !== undefined && !record(input.previousWins)) ||
      (input.legacyWins !== undefined && !record(input.legacyWins)) ||
      !record(input.drafts) ||
      !record(input.completed)
    )
      return null;
    const data = fresh();
    const levels = WorkTimeApp.data.screwSort;
    // Verify historical moves against the board on which they were played.
    // New moves after a restored prefix always use the hanging outlines.
    for (const [id, draft] of Object.entries(input.drafts)) {
      const level = levels.find((l) => l.id === id);
      if (
        !level ||
        !record(draft) ||
        !Number.isSafeInteger(draft.elapsed) ||
        draft.elapsed < 0
      )
        return null;
      const steps =
        input.physics === undefined
          ? draft.path?.length
          : (draft.legacySteps ?? 0);
      const previous =
        input.design === undefined
          ? draft.path?.length
          : (draft.previousSteps ?? steps);
      if (!replay(level, draft.path, steps, previous)) return null;
      data.drafts[id] = { elapsed: draft.elapsed, path: draft.path.slice() };
      if (steps) data.drafts[id].legacySteps = steps;
      if (previous) data.drafts[id].previousSteps = previous;
    }
    for (const [id, path] of Object.entries(input.completed)) {
      const level = levels.find((l) => l.id === id);
      const steps =
        input.physics === undefined
          ? path?.length
          : (input.legacyWins?.[id] ?? 0);
      const previous =
        input.design === undefined
          ? path?.length
          : (input.previousWins?.[id] ?? steps);
      const state = level && replay(level, path, steps, previous);
      if (!state || !won(level, state)) return null;
      data.completed[id] = state.path;
      if (steps) data.legacyWins[id] = steps;
      if (previous) data.previousWins[id] = previous;
    }
    if (
      input.current !== null &&
      (typeof input.current !== "string" ||
        !Object.hasOwn(data.drafts, input.current))
    )
      return null;
    data.current = input.current;
    return data;
  }
  return {
    capacity,
    covers,
    create,
    exposed,
    canMove,
    move,
    replay,
    undo,
    won,
    fresh,
    restore,
  };
})();
