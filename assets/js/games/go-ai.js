"use strict";

// The same factory runs in the dedicated worker and in the command-line verifier.
WorkTimeApp.games.createGoAI = function (rules) {
  const stride = 19,
    area = stride * stride;
  const index = (p, size) => Math.floor(p / size) * stride + (p % size);
  const budgets = { easy: 4, normal: 12, hard: 32 };
  const ladders = new WeakMap();
  function ladderMap(board, size) {
    if (ladders.has(board)) return ladders.get(board);
    const trapped = [],
      attacks = [[], [], []],
      visited = new Set();
    for (let p = 0; p < board.length; p++) {
      if (!board[p] || visited.has(p)) continue;
      const chain = rules.group(board, p, size),
        color = board[p];
      for (const q of chain.stones) visited.add(q);
      if (chain.liberties.length > 2) continue;
      let budget = size * 12;
      // Force atari on each attacking turn. Defenders can also capture an adjacent chain.
      function caught(position, defend, ancestors) {
        if (!position[p]) return true;
        if (--budget < 0) return false;
        const hash = rules.key(position);
        if (ancestors.has(hash)) return false;
        const group = rules.group(position, p, size);
        if (group.liberties.length > (defend ? 1 : 2)) return false;
        const options = new Set(group.liberties);
        if (defend)
          for (const q of group.border) {
            if (position[q] !== 3 - color) continue;
            const liberties = rules.group(position, q, size).liberties;
            if (liberties.length === 1) options.add(liberties[0]);
          }
        const path = new Set(ancestors).add(hash);
        for (const move of options) {
          const next = rules.placement(
            position,
            size,
            defend ? color : 3 - color,
            move,
          );
          if (next && caught(next, !defend, path) !== defend) return !defend;
        }
        return defend;
      }
      let capture = false;
      if (chain.liberties.length === 1)
        capture = caught(board, true, new Set());
      else
        for (const move of chain.liberties) {
          const next = rules.placement(board, size, 3 - color, move);
          if (next && caught(next, true, new Set([rules.key(board)]))) {
            capture = true;
            attacks[color].push(move);
          }
        }
      if (capture) trapped.push(...chain.stones);
    }
    const result = { trapped, attacks };
    ladders.set(board, result);
    return result;
  }
  function encode(state) {
    const { size, board, turn } = state;
    const spatial = new Float32Array(22 * area),
      global = new Float32Array(19);
    const put = (plane, p) => {
      spatial[plane * area + index(p, size)] = 1;
    };
    const visited = new Set(),
      legal = [];
    const { owner } = rules.score({ ...state, dead: [] });
    for (let p = 0; p < board.length; p++) {
      put(0, p);
      if (owner[p]) put(owner[p] === turn ? 18 : 19, p);
      if (!board[p]) {
        const next = rules.placement(board, size, turn, p);
        if (next && state.seen.has(rules.key(next))) put(6, p);
        else if (next) legal.push(p);
      } else if (!visited.has(p)) {
        const group = rules.group(board, p, size);
        for (const stone of group.stones) {
          visited.add(stone);
          put(board[p] === turn ? 1 : 2, stone);
          if (group.liberties.length <= 3)
            put(2 + group.liberties.length, stone);
        }
      }
    }
    const history =
      state.status === "scoring" ? state.recent.slice(0, 1) : state.recent;
    history.forEach((move, i) => {
      if (move === "pass") global[i] = 1;
      else put(9 + i, move);
    });
    const previous = state.previous[0] ?? board;
    [board, previous, state.previous[1] ?? previous].forEach((position, i) => {
      const ladder = ladderMap(position, size);
      for (const p of ladder.trapped) put(14 + i, p);
      if (!i) for (const p of ladder.attacks[3 - turn]) put(17, p);
    });
    global[5] = (turn === 1 ? -rules.komi : rules.komi) / 20;
    global[6] = 1;
    global[7] = 0.5;
    global[14] = Number(state.passes === 1);
    // Odd-sized boards with 7.5 komi use opposite half-point parity by side.
    global[18] = turn === 1 ? -0.5 : 0.5;
    legal.push("pass");
    return { spatial, global, legal };
  }
  function probabilities(logits) {
    const max = Math.max(...logits),
      exps = logits.map((x) => Math.exp(x - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    if (!Number.isFinite(sum) || !sum) throw Error("Invalid KataGo logits");
    return exps.map((x) => x / sum);
  }
  async function evaluate(ort, session, state) {
    const { spatial, global, legal } = encode(state);
    const tensor = (data, channels, n) =>
      new ort.Tensor("float32", data, [1, channels, n, n]);
    const inputs = {
      InputSpatial: tensor(spatial, 22, 19),
      InputGlobal: tensor(global, 19, 1),
      InputMask: tensor(spatial.subarray(0, area), 1, 19),
    };
    let outputs;
    try {
      outputs = await session.run(inputs, [
        "OutputPolicy",
        "OutputPolicyPass",
        "OutputValue",
        "OutputOwnership",
      ]);
      const priors = probabilities(
        legal.map((p) =>
          p === "pass"
            ? outputs.OutputPolicyPass.data[0]
            : outputs.OutputPolicy.data[index(p, state.size)],
        ),
      );
      // With positional superko the game cannot end by cyclic no-result.
      const [win, loss] = probabilities(
        [...outputs.OutputValue.data].slice(0, 2),
      );
      const own = outputs.OutputOwnership.data;
      const dead = [],
        checked = new Set();
      for (let p = 0; p < state.board.length; p++) {
        if (!state.board[p] || checked.has(p)) continue;
        const chain = rules.group(state.board, p, state.size);
        let ownership = 0;
        for (const q of chain.stones) {
          checked.add(q);
          ownership += Math.tanh(own[index(q, state.size)]);
        }
        const sign = state.board[p] === state.turn ? 1 : -1;
        if ((sign * ownership) / chain.stones.size < -0.65) dead.push(p);
      }
      return { legal, priors, value: win - loss, dead };
    } finally {
      for (const t of [
        ...Object.values(inputs),
        ...Object.values(outputs ?? {}),
      ])
        t.dispose();
    }
  }
  async function choose(ort, session, state, difficulty) {
    const root = { visits: 0, sum: 0 };
    async function visit(node, position) {
      let value;
      if (!node.edges) {
        const result = await evaluate(ort, session, position);
        value = result.value;
        if (position.status === "scoring") {
          const marked = rules.play(position, { suggest: result.dead }, "ai");
          value =
            Math.sign(rules.score(marked).margin) *
            (position.turn === 1 ? 1 : -1);
          node.terminal = value;
        }
        node.edges = result.legal.map((move, i) => ({
          move,
          prior: result.priors[i],
          visits: 0,
          sum: 0,
        }));
      } else if (node.terminal !== undefined) value = node.terminal;
      else {
        let best,
          high = -Infinity;
        for (const edge of node.edges) {
          const quality = edge.visits
            ? -edge.sum / edge.visits
            : node.sum / node.visits - 0.25;
          const score =
            quality +
            (1.5 * edge.prior * Math.sqrt(node.visits)) / (1 + edge.visits);
          if (score > high) {
            best = edge;
            high = score;
          }
        }
        value = -(await visit(best, rules.play(position, best.move)));
      }
      node.sum += value;
      node.visits++;
      return value;
    }
    for (let n = 0; n <= budgets[difficulty]; n++) await visit(root, state);
    return root.edges.sort(
      (a, b) => b.visits - a.visits || b.prior - a.prior,
    )[0].move;
  }
  return { encode, evaluate, choose };
};
