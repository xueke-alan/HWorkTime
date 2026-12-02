"use strict";

WorkTimeApp.games.chineseCheckersAI = (() => {
  function choose(
    rules,
    { board, side, difficulty, previous, sides = [1, 2] },
  ) {
    const limits = { normal: [1, 100], hard: [2, 350], master: [4, 950] };
    const [depthLimit, ms] = limits[difficulty];
    const until = performance.now() + ms;
    const timeout = {};
    const distances = rules.points.map((a) =>
      rules.points.map((b) =>
        Math.max(
          Math.abs(a.q - b.q),
          Math.abs(a.r - b.r),
          Math.abs(a.q + a.r - b.q - b.r),
        ),
      ),
    );
    function score(cells, player) {
      const goals = rules.goals[player];
      const open = goals.filter((p) => cells[p] !== player);
      if (!open.length) return 10000;
      let cost = 0,
        furthest = 0;
      for (let p = 0; p < cells.length; p++) {
        if (cells[p] !== player || goals.includes(p)) continue;
        const distance = Math.min(...open.map((g) => distances[p][g]));
        furthest = Math.max(furthest, distance);
        const { q, r, x } = rules.points[p];
        const lateral = player <= 2 ? x : player <= 4 ? q + 2 * r : q - r;
        cost += distance * 5 + Math.abs(lateral) * 0.15;
      }
      // Reward filling deep holes first and moving the stragglers out of camp.
      for (const p of open) {
        const { q, r } = rules.points[p];
        cost += Math.abs(player <= 2 ? r : player <= 4 ? q : q + r) * 1.5;
      }
      return -cost - furthest * 3;
    }
    function utility(cells, player) {
      return (
        score(cells, player) -
        Math.max(
          ...sides.filter((s) => s !== player).map((s) => score(cells, s)),
        )
      );
    }
    function ranked(cells, player) {
      return rules
        .moves(cells, player)
        .map((move) => {
          const next = rules.place(cells, move);
          return {
            move,
            next,
            value: utility(next, player),
          };
        })
        .sort((a, b) => b.value - a.value);
    }
    // Each simulated player pursues their own camp and competes with the leading rival.
    function multiplayerReply(cells, mover, depth) {
      if (performance.now() >= until) throw timeout;
      const turn = rules.nextTurn(cells, sides, mover);
      const candidates = ranked(cells, turn);
      if (!candidates.length) return cells;
      if (depth === 1 || candidates[0].value >= 9000) return candidates[0].next;
      let bestBoard,
        bestValue = -Infinity;
      for (const { next } of candidates.slice(0, 4)) {
        const reply = multiplayerReply(next, turn, depth - 1);
        const value = utility(reply, turn);
        if (value > bestValue) {
          bestBoard = reply;
          bestValue = value;
        }
      }
      return bestBoard;
    }
    function search(cells, turn, depth, alpha, beta) {
      if (performance.now() >= until) throw timeout;
      let best = -Infinity;
      const candidates = ranked(cells, turn);
      for (const { next, value } of candidates) {
        const result =
          depth === 1 || value >= 9000
            ? value
            : -search(next, 3 - turn, depth - 1, -beta, -Math.max(alpha, best));
        best = Math.max(best, result);
        if (best >= beta || depth === 1) break;
      }
      return best;
    }
    const root = ranked(board, side);
    if (!root.length) return null;
    function reversal([from, to]) {
      return previous?.[0] === to && previous[1] === from ? 3 : 0;
    }
    root.sort(
      (a, b) => b.value - reversal(b.move) - (a.value - reversal(a.move)),
    );
    let best = root[0].move;
    if (root[0].value >= 9000) return best;
    for (let depth = 2; depth <= depthLimit; depth++) {
      let choice = best,
        high = -Infinity;
      try {
        for (const { move, next } of root) {
          const penalty = reversal(move);
          const future =
            sides.length === 2
              ? -search(next, 3 - side, depth - 1, -Infinity, -high - penalty)
              : utility(multiplayerReply(next, side, depth - 1), side);
          const value = future - penalty;
          if (value > high) {
            high = value;
            choice = move;
          }
        }
      } catch (error) {
        if (error !== timeout) throw error;
        break;
      }
      best = choice;
      root.unshift(
        root.splice(
          root.findIndex((item) => item.move === best),
          1,
        )[0],
      );
    }
    return best;
  }
  function createWorker() {
    const source =
      "const rules = (" +
      WorkTimeApp.games.createChineseCheckersRules +
      ")(); const choose = " +
      choose +
      "; self.onmessage = ({data}) => self.postMessage(choose(rules, data));";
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
