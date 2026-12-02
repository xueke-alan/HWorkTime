"use strict";

WorkTimeApp.games.createChineseCheckersRules = function () {
  const widths = [1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1];
  const points = [];
  const index = new Map();
  const goals = Array.from({ length: 7 }, () => []);
  const colors = ["", "red", "blue", "green", "purple", "gold", "cyan"];
  const opposite = [0, 2, 1, 4, 3, 6, 5];
  const layouts = [
    [],
    [],
    [1, 2],
    [1, 5, 4],
    [1, 3, 2, 4],
    [1, 3, 5, 2, 4],
    [1, 3, 5, 2, 4, 6],
  ];
  for (const [row, width] of widths.entries()) {
    const r = row - 8;
    for (let col = 0; col < width; col++) {
      const x = 2 * col + 1 - width;
      const q = (x - r) / 2;
      const id = points.length;
      points.push({ q, r, x, row, col });
      index.set(q + "," + r, id);
      if (row < 4) goals[1].push(id);
      if (row > 12) goals[2].push(id);
      if (q > 4) goals[3].push(id);
      if (q < -4) goals[4].push(id);
      if (q + r > 4) goals[5].push(id);
      if (q + r < -4) goals[6].push(id);
    }
  }
  const directions = [
    [1, 0],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1],
  ];
  const neighbors = points.map(({ q, r }) =>
    directions.map(([dq, dr]) => index.get(q + dq + "," + (r + dr)) ?? -1),
  );
  function routes(board, from) {
    const found = new Map();
    if (!Number.isInteger(from) || !board[from]) return found;
    for (const to of neighbors[from]) {
      if (board[to] === 0) found.set(to, [from, to]);
    }
    // Every hop preserves axial parity, so step destinations never enter the hop queue.
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const here = queue[i];
      for (const [dir, over] of neighbors[here].entries()) {
        if (over === from || !board[over]) continue;
        const to = neighbors[over][dir];
        if (board[to] !== 0 || found.has(to)) continue;
        found.set(to, [...(found.get(here) ?? [from]), to]);
        queue.push(to);
      }
    }
    return found;
  }
  function moves(board, side) {
    const result = [];
    for (let from = 0; from < board.length; from++) {
      if (board[from] === side)
        for (const to of routes(board, from).keys()) result.push([from, to]);
    }
    return result;
  }
  function count(board, side) {
    return goals[side].filter((p) => board[p] === side).length;
  }
  function create(players = 2) {
    const board = Array(points.length).fill(0);
    if (!Number.isInteger(players) || players < 2 || players > 6) return null;
    const sides = layouts[players];
    for (const side of sides)
      for (const p of goals[opposite[side]]) board[p] = side;
    return {
      board,
      sides,
      turn: 1,
      winner: 0,
      status: "playing",
      ply: 0,
      lastTurns: {},
    };
  }
  function nextTurn(board, sides, current) {
    let i = sides.indexOf(current);
    for (let offset = 0; offset < sides.length; offset++) {
      i = (i + 1) % sides.length;
      const side = sides[i];
      if (board.some((piece, p) => piece === side && routes(board, p).size))
        return side;
    }
    return current;
  }
  function place(board, [from, to]) {
    const next = board.slice();
    next[to] = next[from];
    next[from] = 0;
    return next;
  }
  function play(state, move) {
    if (state.winner || !Array.isArray(move) || move.length !== 2) return null;
    const [from, to] = move;
    if (state.board[from] !== state.turn || !routes(state.board, from).has(to))
      return null;
    const board = place(state.board, move);
    const winner = count(board, state.turn) === 10 ? state.turn : 0;
    return {
      board,
      sides: state.sides,
      turn: nextTurn(board, state.sides, state.turn),
      ply: state.ply + 1,
      lastTurns: { ...state.lastTurns, [state.turn]: state.ply },
      winner,
      status: winner ? "won" : "playing",
    };
  }
  function replay(path, players = 2) {
    if (!Array.isArray(path)) return null;
    let state = create(players);
    if (!state) return null;
    for (const move of path) {
      state = play(state, move);
      if (!state) return null;
    }
    return state;
  }
  function restoreMatch(match) {
    const players = match?.players === undefined ? 2 : match.players;
    if (
      !match ||
      !["ai", "local"].includes(match.mode) ||
      !["normal", "hard", "master"].includes(match.difficulty) ||
      !Number.isInteger(players) ||
      !layouts[players]?.includes(match.human)
    )
      return null;
    return replay(match.path, players);
  }
  return {
    points,
    layouts,
    colors,
    opposite,
    nextTurn,
    goals,
    neighbors,
    routes,
    moves,
    count,
    create,
    place,
    play,
    replay,
    restoreMatch,
  };
};
WorkTimeApp.games.chineseCheckersRules =
  WorkTimeApp.games.createChineseCheckersRules();
