"use strict";

WorkTimeApp.games.createConnectFourRules = function () {
  // Squares run left to right, starting at the top. Every winning quartet
  // belongs to exactly one window, including overlapping and crossing wins.
  const windows = [];
  const through = Array.from({ length: 42 }, () => []);
  for (let row = 0; row < 6; row++) {
    for (let column = 0; column < 7; column++) {
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
      ]) {
        const end = column + 3 * dx;
        if (end < 0 || end >= 7 || row + 3 * dy >= 6) continue;
        const line = Array.from(
          { length: 4 },
          (_, i) => (row + i * dy) * 7 + column + i * dx,
        );
        windows.push(line);
        for (const square of line) through[square].push(line);
      }
    }
  }
  function landing(board, column) {
    if (!Number.isInteger(column) || column < 0 || column >= 7) return -1;
    for (let square = 35 + column; square >= 0; square -= 7)
      if (!board[square]) return square;
    return -1;
  }
  function winsAt(board, square, side) {
    return through[square].some((line) =>
      line.every((p) => p === square || board[p] === side),
    );
  }
  function create() {
    return {
      board: Array(42).fill(0),
      turn: 1,
      status: "playing",
      last: -1,
      winner: 0,
      winning: [],
    };
  }
  function play(state, column) {
    if (state.status !== "playing") return null;
    const square = landing(state.board, column);
    if (square < 0) return null;
    const board = state.board.slice();
    const side = state.turn;
    board[square] = side;
    const winning = [
      ...new Set(
        through[square]
          .filter((line) => line.every((p) => board[p] === side))
          .flat(),
      ),
    ];
    return {
      board,
      turn: 3 - side,
      last: square,
      winning,
      winner: winning.length ? side : 0,
      status: winning.length ? "won" : board.includes(0) ? "playing" : "draw",
    };
  }
  function replay(path) {
    if (!Array.isArray(path) || path.length > 42) return null;
    let state = create();
    for (const column of path) {
      state = play(state, column);
      if (!state) return null;
    }
    return state;
  }
  function restoreMatch(match) {
    if (
      match?.mode !== "ai" ||
      ![1, 2].includes(match.human) ||
      !["easy", "normal", "hard"].includes(match.difficulty)
    )
      return null;
    return replay(match.path);
  }
  function undoLength(match) {
    const last = match.path.length - 1;
    return last % 2 === match.human - 1 ? last : Math.max(-1, last - 1);
  }
  return {
    windows,
    landing,
    winsAt,
    create,
    play,
    replay,
    restoreMatch,
    undoLength,
  };
};
WorkTimeApp.games.connectFourRules = WorkTimeApp.games.createConnectFourRules();
