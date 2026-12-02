"use strict";

WorkTimeApp.games.dotsAI = (() => {
  function choose(
    rules,
    state,
    difficulty,
    budget = 400,
    random = Math.random,
  ) {
    const layout = rules.layout(state.size);
    function candidates(board) {
      const moves = [];
      for (let edge = 0; edge < board.edges.length; edge++) {
        if (board.edges[edge]) continue;
        let gain = 0,
          risk = 0;
        for (const box of layout[edge].boxes) {
          if (board.counts[box] === 3) gain++;
          if (board.counts[box] === 2) risk++;
        }
        moves.push({ edge, gain, risk });
      }
      return moves.sort((a, b) => b.gain - a.gain || a.risk - b.risk);
    }
    const moves = candidates(state);
    if (!moves.length) return null;
    function pick(group) {
      return group[Math.floor(random() * group.length)].edge;
    }
    // All available captures can be taken in succession without changing sides.
    function harvest(board) {
      let total = 0;
      for (
        let capture = candidates(board)[0];
        capture?.gain;
        capture = candidates(board)[0]
      ) {
        board = rules.move(board, capture.edge);
        total += board.gain;
      }
      return total;
    }
    function baseline() {
      if (moves[0].gain)
        return pick(moves.filter((m) => m.gain === moves[0].gain));
      if (difficulty === "easy") return pick(moves);
      const safe = moves.filter((m) => !m.risk);
      if (safe.length) return pick(safe);
      const costs = moves.map((m) => harvest(rules.move(state, m.edge)));
      const lowest = Math.min(...costs);
      return pick(moves.filter((_, i) => costs[i] === lowest));
    }
    let best = baseline();
    if (difficulty !== "hard") return best;
    const deadline = performance.now() + budget;
    const expired = Symbol();
    function search(board, depth, alpha, beta) {
      if (performance.now() >= deadline) throw expired;
      const score = board.scores[0] - board.scores[1];
      if (board.status !== "playing") return score;
      if (!depth) return score + board.turn * harvest(board);
      const maximizing = board.turn === 1;
      let value = maximizing ? -Infinity : Infinity;
      for (const m of candidates(board)) {
        const child = search(rules.move(board, m.edge), depth - 1, alpha, beta);
        if (maximizing) {
          value = Math.max(value, child);
          alpha = Math.max(alpha, value);
        } else {
          value = Math.min(value, child);
          beta = Math.min(beta, value);
        }
        if (alpha >= beta) break;
      }
      return value;
    }
    try {
      for (let depth = 1; depth <= moves.length; depth++) {
        const first = best;
        let high = -Infinity,
          chosen = first;
        for (const edge of [
          first,
          ...moves.map((m) => m.edge).filter((e) => e !== first),
        ]) {
          const value =
            state.turn *
            search(
              rules.move(state, edge),
              depth - 1,
              state.turn === 1 ? high : -Infinity,
              state.turn === -1 ? -high : Infinity,
            );
          if (value > high) {
            high = value;
            chosen = edge;
          }
        }
        best = chosen;
      }
    } catch (error) {
      if (error !== expired) throw error;
    }
    return best;
  }
  function createWorker() {
    const source =
      "const rules = (" +
      WorkTimeApp.games.createDotsRules +
      ")(); const choose = " +
      choose +
      "; self.onmessage = ({data}) => self.postMessage(choose(rules, data, 'hard'));";
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    try {
      return new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { choose, createWorker };
})();
