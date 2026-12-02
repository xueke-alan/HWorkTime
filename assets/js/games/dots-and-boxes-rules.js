"use strict";

// This factory is shared with the offline search worker.
WorkTimeApp.games.createDotsRules = function () {
  const layouts = new Map();
  function layout(size) {
    if (!layouts.has(size)) {
      const edges = [];
      for (const vertical of [false, true]) {
        const width = vertical ? size + 1 : size;
        const height = vertical ? size : size + 1;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const boxes = [];
            if (x < size && y < size) boxes.push(y * size + x);
            if (vertical && x > 0) boxes.push(y * size + x - 1);
            if (!vertical && y > 0) boxes.push((y - 1) * size + x);
            edges.push({ x, y, vertical, boxes });
          }
        }
      }
      layouts.set(size, edges);
    }
    return layouts.get(size);
  }
  function create(size) {
    if (![3, 4, 5].includes(size)) return null;
    return {
      size,
      turn: 1,
      path: [],
      edges: Array(layout(size).length).fill(0),
      counts: Array(size * size).fill(0),
      owners: Array(size * size).fill(0),
      scores: [0, 0],
      gain: 0,
      status: "playing",
      winner: 0,
    };
  }
  function move(state, edge) {
    if (!Number.isInteger(edge) || state.edges[edge] !== 0) return null;
    const next = {
      ...state,
      edges: state.edges.slice(),
      counts: state.counts.slice(),
      owners: state.owners.slice(),
      scores: state.scores.slice(),
      path: [...state.path, edge],
      gain: 0,
    };
    next.edges[edge] = state.turn;
    for (const box of layout(state.size)[edge].boxes) {
      if (++next.counts[box] === 4) {
        next.owners[box] = state.turn;
        next.gain++;
      }
    }
    next.scores[state.turn === 1 ? 0 : 1] += next.gain;
    if (next.path.length === next.edges.length) {
      next.winner = Math.sign(next.scores[0] - next.scores[1]);
      next.status = next.winner ? "won" : "draw";
    } else if (!next.gain) next.turn = -state.turn;
    return next;
  }
  function replay(size, path) {
    let state = create(size);
    if (!state || !Array.isArray(path) || path.length > state.edges.length)
      return null;
    for (const edge of path) {
      state = move(state, edge);
      if (!state) return null;
    }
    return state;
  }
  function restoreMatch(config) {
    if (
      !config ||
      !["local", "ai"].includes(config.mode) ||
      !["easy", "normal", "hard"].includes(config.difficulty) ||
      ![1, -1].includes(config.human)
    )
      return null;
    return replay(config.size, config.path);
  }
  return { layout, create, move, replay, restoreMatch };
};
WorkTimeApp.games.dotsRules = WorkTimeApp.games.createDotsRules();
