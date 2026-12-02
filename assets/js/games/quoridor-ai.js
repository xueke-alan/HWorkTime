"use strict";
WorkTimeApp.games.quoridorAI = (() => {
  function choose(rules, state, level) {
    function ranked(board, horizon) {
      const side = board.turn,
        opponentPath = rules.route(board, -side);
      const actions = new Set(rules.steps(board));
      if (board.stock[rules.index(side)]) {
        // A useful blocking wall must remove an edge from the opponent's current shortest route.
        for (let i = 1; i < Math.min(horizon + 1, opponentPath.length); i++) {
          const a = Math.min(opponentPath[i - 1], opponentPath[i]);
          const vertical =
            Math.abs(opponentPath[i - 1] - opponentPath[i]) === 1;
          const x = a % 9,
            y = Math.floor(a / 9);
          for (const [col, row] of [
            [x, y],
            [x - (vertical ? 0 : 1), y - (vertical ? 1 : 0)],
          ]) {
            if (col >= 0 && col < 8 && row >= 0 && row < 8)
              actions.add(rules.wall(row * 8 + col, vertical));
          }
        }
      }
      const options = [];
      for (const action of actions) {
        const next = rules.advance(board, action);
        if (!next) continue;
        const own = rules.route(next, side).length,
          rival = rules.route(next, -side).length;
        const reserve =
          next.stock[rules.index(side)] - next.stock[rules.index(-side)];
        const score = next.winner ? 1000 : rival - own + 0.2 * reserve;
        options.push({ action, next, score });
      }
      return options.sort((a, b) => b.score - a.score);
    }
    if (state.status !== "playing") return null;
    const options = ranked(
      state,
      level === "easy" ? 1 : level === "normal" ? 5 : 81,
    );
    if (!options.length) return null;
    if (level !== "hard" || options[0].next.winner) return options[0].action;
    let best = options[0].action,
      high = -Infinity;
    for (const option of options.slice(0, 12)) {
      const reply = ranked(option.next, 81)[0];
      const score = reply ? -reply.score + option.score * 0.025 : option.score;
      if (score > high) {
        high = score;
        best = option.action;
      }
    }
    return best;
  }
  function createWorker() {
    const source =
      "const rules = (" +
      WorkTimeApp.games.createQuoridorRules +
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
