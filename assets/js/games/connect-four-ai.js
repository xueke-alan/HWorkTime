"use strict";

WorkTimeApp.games.connectFourAI = (() => {
  function chooseMove(rules, state, difficulty) {
    if (state.status !== "playing") return null;
    const order = [3, 2, 4, 1, 5, 0, 6];
    const board = state.board.slice();
    const next = Array.from({ length: 7 }, (_, col) =>
      rules.landing(board, col),
    );
    const legal = order.filter((col) => next[col] >= 0);
    const { turn } = state;
    const immediate = legal.find((col) => rules.winsAt(board, next[col], turn));
    if (immediate !== undefined) return immediate;

    function drop(col, side) {
      const square = next[col];
      board[square] = side;
      next[col] -= 7;
      return square;
    }
    function undo(col, square) {
      board[square] = 0;
      next[col] = square;
    }
    const safe = legal.filter((col) => {
      const square = drop(col, turn);
      const losing = order.some(
        (c) => next[c] >= 0 && rules.winsAt(board, next[c], 3 - turn),
      );
      undo(col, square);
      return !losing;
    });
    const candidates = safe.length ? safe : legal;
    if (candidates.length <= 1) return candidates[0] ?? null;
    function evaluate(side) {
      let score = 0;
      for (let p = 3; p < 42; p += 7)
        if (board[p]) score += board[p] === side ? 4 : -4;
      const weights = [0, 1, 8, 36];
      for (const line of rules.windows) {
        let mine = 0,
          theirs = 0,
          empty = -1;
        for (const p of line) {
          if (board[p] === side) mine++;
          else if (board[p]) theirs++;
          else empty = p;
        }
        if (mine && theirs) continue;
        const playable = empty >= 0 && next[empty % 7] === empty;
        score += weights[mine] - weights[theirs];
        if (playable) score += (Number(mine === 3) - Number(theirs === 3)) * 55;
      }
      return score;
    }
    const deadline = difficulty === "hard" ? performance.now() + 600 : Infinity;
    const remaining = board.filter((cell) => !cell).length;
    const timeout = Error("Search deadline");
    function search(side, depth, alpha, beta, ply) {
      if (performance.now() >= deadline) throw timeout;
      if (ply === remaining) return 0;
      if (!depth) return evaluate(side);
      let best = -Infinity;
      for (const col of order) {
        if (next[col] < 0) continue;
        if (rules.winsAt(board, next[col], side)) return 100000 - ply;
        const square = drop(col, side);
        const score = -search(3 - side, depth - 1, -beta, -alpha, ply + 1);
        undo(col, square);
        best = Math.max(best, score);
        alpha = Math.max(alpha, score);
        if (alpha >= beta) break;
      }
      return best === -Infinity ? 0 : best;
    }
    const maxDepth = { easy: 2, normal: 5, hard: 10 }[difficulty];
    let bestColumn = candidates[0];
    for (
      let depth = difficulty === "hard" ? 1 : maxDepth;
      depth <= maxDepth;
      depth++
    ) {
      let best = -Infinity;
      const scored = [];
      try {
        for (const col of candidates) {
          const square = drop(col, turn);
          const beta = difficulty === "easy" ? Infinity : -best;
          const score = -search(3 - turn, depth - 1, -Infinity, beta, 1);
          undo(col, square);
          scored.push({ col, score });
          best = Math.max(best, score);
        }
      } catch (error) {
        if (error !== timeout) throw error;
        break;
      }
      const top = scored.filter(
        (move) => move.score >= best - (difficulty === "easy" ? 12 : 0),
      );
      bestColumn =
        top[difficulty === "easy" ? Math.floor(Math.random() * top.length) : 0]
          .col;
      if (Math.abs(best) > 99000) break;
      candidates.splice(candidates.indexOf(bestColumn), 1);
      candidates.unshift(bestColumn);
    }
    return bestColumn;
  }
  function createWorker() {
    const source =
      "const rules = (" +
      WorkTimeApp.games.createConnectFourRules +
      ")(); const chooseMove = " +
      chooseMove +
      "; self.onmessage = ({data}) => self.postMessage(chooseMove(rules, data.state, data.difficulty));";
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    try {
      return new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { chooseMove, createWorker };
})();
