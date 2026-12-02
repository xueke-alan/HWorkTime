"use strict";
WorkTimeApp.games.junqiAI = (() => {
  function choose(rules, state, level, random = Math.random) {
    const values = [0, 6, 3, 4, 5, 6, 8, 10, 13, 16, 12, 8, 100];
    function evaluate(position, player) {
      if (position.winner) return position.winner === player ? 10000 : -10000;
      if (position.status === "draw") return 0;
      let total = 0;
      const enemyFlag = position.board.indexOf(player === 1 ? -12 : 12);
      position.board.forEach((unit, p) => {
        if (!unit || unit === rules.hidden) return;
        const rank = Math.abs(unit),
          friendly = rules.side(unit) === player;
        let worth = values[rank];
        if (rank < 11) {
          if (rules.camps.has(p)) worth += 0.8;
          if (rules.rail[p].length) worth += 0.25;
          if (friendly && enemyFlag >= 0)
            worth -=
              0.09 *
              (Math.abs((p % 5) - (enemyFlag % 5)) +
                Math.abs(Math.floor(p / 5) - Math.floor(enemyFlag / 5)));
        }
        total += friendly ? worth : -worth;
      });
      return total;
    }
    function candidates(position, limit) {
      const actions = rules.actions(position);
      // Keep tactical captures ahead of quiet moves, varying equally ranked options.
      return actions
        .map((action) => {
          let priority = random();
          if (action < 60) priority += 0.5;
          else {
            const from = Math.floor(action / 60) - 1,
              target = position.board[action % 60];
            if (target) {
              const unit = position.board[from],
                survivor = rules.combat(unit, target);
              priority +=
                values[Math.abs(target)] * (survivor !== target) -
                values[Math.abs(unit)] * (survivor !== unit);
            }
          }
          return { action, priority };
        })
        .sort((a, b) => b.priority - a.priority)
        .slice(0, limit);
    }
    function sample(position, action) {
      const unseen = position.unseen;
      return rules.apply(
        position,
        action,
        action < 60 ? unseen[Math.floor(random() * unseen.length)] : 0,
      );
    }
    const player = state.turn;
    function search(position, depth) {
      if (!depth || position.status !== "playing")
        return evaluate(position, player);
      const maximizing = position.turn === player;
      let best = maximizing ? -Infinity : Infinity;
      for (const { action } of candidates(position, 5)) {
        const value = search(sample(position, action), depth - 1);
        best = maximizing ? Math.max(best, value) : Math.min(best, value);
      }
      return best;
    }
    const [depth, samples, width] = {
      normal: [1, 2, 8],
      hard: [1, 8, 14],
      master: [2, 8, 16],
    }[level];
    let best = -Infinity,
      chosen;
    const options = candidates(state, width);
    for (const { action } of options) {
      let score = 0;
      for (let i = 0; i < samples; i++)
        score += search(sample(state, action), depth);
      if (score > best) {
        best = score;
        chosen = action;
      }
    }
    return chosen;
  }
  function createWorker() {
    const source =
      "const rules=(" +
      WorkTimeApp.games.createJunqiRules +
      ")(); const choose=" +
      choose +
      "; self.onmessage=({data})=>self.postMessage(choose(rules,data.state,data.difficulty));";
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
