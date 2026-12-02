"use strict";

// Self-contained so the offline worker and the match use exactly the same rules.
WorkTimeApp.games.createReversiRules = function () {
  const directions = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ];
  const rays = Array.from({ length: 64 }, (_, square) =>
    directions.map(([dx, dy]) => {
      const line = [];
      let x = (square % 8) + dx,
        y = Math.floor(square / 8) + dy;
      while (x >= 0 && x < 8 && y >= 0 && y < 8) {
        line.push(y * 8 + x);
        x += dx;
        y += dy;
      }
      return line;
    }),
  );
  function captures(board, side, square) {
    const flips = [];
    if (board[square] !== 0 || !Number.isInteger(square)) return flips;
    for (const ray of rays[square]) {
      let count = 0;
      while (count < ray.length && board[ray[count]] === 3 - side) count++;
      if (count && board[ray[count]] === side)
        for (let i = 0; i < count; i++) flips.push(ray[i]);
    }
    return flips;
  }
  function moves(board, side) {
    const legal = [];
    for (let square = 0; square < 64; square++) {
      const flips = captures(board, side, square);
      if (flips.length) legal.push({ square, flips });
    }
    return legal;
  }
  function place(board, side, move) {
    const next = board.slice();
    next[move.square] = side;
    for (const p of move.flips) next[p] = side;
    return next;
  }
  function counts(board) {
    let black = 0,
      white = 0;
    for (const disc of board) {
      if (disc === 1) black++;
      if (disc === 2) white++;
    }
    return [black, white];
  }
  function position(board, turn) {
    let legal = moves(board, turn);
    let passed = 0;
    if (!legal.length) {
      legal = moves(board, 3 - turn);
      if (legal.length) {
        passed = turn;
        turn = 3 - turn;
      }
    }
    const [black, white] = counts(board);
    const winner = legal.length || black === white ? 0 : black > white ? 1 : 2;
    const status = legal.length ? "playing" : winner ? "won" : "draw";
    return { board, turn, legal, passed, black, white, winner, status };
  }
  function create() {
    const board = Array(64).fill(0);
    board[27] = board[36] = 2;
    board[28] = board[35] = 1;
    return position(board, 1);
  }
  function play(state, square) {
    const move = state.legal.find((m) => m.square === square);
    return move
      ? position(place(state.board, state.turn, move), 3 - state.turn)
      : null;
  }
  function replay(path) {
    if (!Array.isArray(path) || path.length > 60) return null;
    let state = create();
    for (const square of path) {
      state = play(state, square);
      if (!state) return null;
    }
    return state;
  }
  function restoreMatch(match) {
    if (
      !match ||
      !["ai", "local"].includes(match.mode) ||
      !["normal", "hard", "master"].includes(match.difficulty) ||
      ![1, 2].includes(match.human)
    )
      return null;
    return replay(match.path);
  }
  // Derive movers by replaying: passes mean alternating path indices are insufficient.
  function undoLength(match) {
    if (match.mode === "local") return match.path.length - 1;
    let state = create(),
      last = -1;
    for (const [i, square] of match.path.entries()) {
      if (state.turn === match.human) last = i;
      state = play(state, square);
    }
    return last;
  }
  return {
    captures,
    moves,
    place,
    counts,
    position,
    create,
    play,
    replay,
    restoreMatch,
    undoLength,
  };
};
WorkTimeApp.games.reversiRules = WorkTimeApp.games.createReversiRules();
