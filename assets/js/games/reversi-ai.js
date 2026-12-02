"use strict";

WorkTimeApp.games.reversiAI = (() => {
  function chooseMove(rules, board, side, difficulty) {
    const [maxDepth, budget, endgame] = {
      normal: [3, 120, 5],
      hard: [5, 450, 8],
      master: [8, 1100, 12],
    }[difficulty];
    const deadline = performance.now() + budget;
    const corners = [0, 7, 56, 63];
    const neighbors = [
      [1, 8, 9],
      [6, 14, 15],
      [48, 49, 57],
      [54, 55, 62],
    ];
    const root = rules.moves(board, side);
    if (!root.length) return null;
    const empty = board.filter((p) => !p).length;
    const timeout = Error("Search deadline");
    function evaluate(cells, turn, mobility, empties) {
      const sign = turn === 1 ? 1 : -1;
      const [black, white] = rules.counts(cells);
      let score = (black - white) * sign * (empties < 16 ? 3 : 0.5);
      score += 7 * (mobility - rules.moves(cells, 3 - turn).length);
      for (const [i, corner] of corners.entries()) {
        if (cells[corner]) score += cells[corner] === turn ? 110 : -110;
        else
          for (const p of neighbors[i]) {
            if (cells[p]) score += cells[p] === turn ? -18 : 18;
          }
      }
      return score;
    }
    function order(moves) {
      return moves.sort(
        (a, b) =>
          Number(corners.includes(b.square)) -
          Number(corners.includes(a.square)),
      );
    }
    function search(cells, turn, depth, alpha, beta, passed, empties) {
      if (performance.now() >= deadline) throw timeout;
      const moves = rules.moves(cells, turn);
      if (!moves.length) {
        if (!passed)
          return -search(cells, 3 - turn, depth, -beta, -alpha, true, empties);
        const [black, white] = rules.counts(cells);
        const margin = (black - white) * (turn === 1 ? 1 : -1);
        return Math.sign(margin) * 10000 + margin;
      }
      if (!depth) return evaluate(cells, turn, moves.length, empties);
      for (const move of order(moves)) {
        const value = -search(
          rules.place(cells, turn, move),
          3 - turn,
          depth - 1,
          -beta,
          -alpha,
          false,
          empties - 1,
        );
        alpha = Math.max(alpha, value);
        if (alpha >= beta) break;
      }
      return alpha;
    }
    order(root);
    let best = root[0];
    for (
      let depth = 1;
      depth <= (empty <= endgame ? empty : maxDepth);
      depth++
    ) {
      let score = -Infinity,
        chosen = best;
      try {
        for (const move of root) {
          const value = -search(
            rules.place(board, side, move),
            3 - side,
            depth - 1,
            -Infinity,
            -score,
            false,
            empty - 1,
          );
          if (value > score) {
            score = value;
            chosen = move;
          }
        }
      } catch (error) {
        if (error !== timeout) throw error;
        break;
      }
      best = chosen;
      root.splice(root.indexOf(best), 1);
      root.unshift(best);
    }
    return best.square;
  }
  function createWorker() {
    const source =
      "const rules = (" +
      WorkTimeApp.games.createReversiRules +
      ")();\n" +
      "const chooseMove = " +
      chooseMove +
      ";\n" +
      "self.onmessage = ({data}) => self.postMessage(chooseMove(rules, data.board, data.side, data.difficulty));";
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
