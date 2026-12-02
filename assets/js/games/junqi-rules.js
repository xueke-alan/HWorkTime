"use strict";
WorkTimeApp.games.createJunqiRules = function () {
  // Positive ranks are red, negative ranks blue. Both players see the same board.
  const hidden = 99,
    engineer = 1,
    bomb = 10,
    mine = 11,
    flag = 12;
  const camps = new Set([11, 13, 17, 21, 23, 36, 38, 42, 46, 48]);
  const counts = [0, 3, 3, 3, 2, 2, 2, 2, 1, 1, 2, 3, 1];
  const pieces = [];
  for (const sign of [1, -1])
    counts.forEach((count, rank) =>
      pieces.push(...Array(count).fill(sign * rank)),
    );
  const road = Array.from({ length: 60 }, () => []);
  const rail = Array.from({ length: 60 }, () => []);
  for (let p = 0; p < 60; p++) {
    const r = Math.floor(p / 5),
      c = p % 5;
    for (let q = p + 1; q < 60; q++) {
      const s = Math.floor(q / 5),
        d = q % 5;
      const dx = Math.abs(c - d),
        dy = s - r;
      if (dx > 1 || dy > 1 || (dx && dy && !(camps.has(p) || camps.has(q))))
        continue;
      if (r === 5 && s === 6 && (dx || c % 2)) continue;
      road[p].push(q);
      road[q].push(p);
      const railway = !dy
        ? [1, 5, 6, 10].includes(r)
        : !dx &&
          ((r >= 1 && s <= 10 && (c === 0 || c === 4)) || (r === 5 && c === 2));
      if (railway) {
        rail[p].push(q);
        rail[q].push(p);
      }
    }
  }
  function deal(seed) {
    const bag = pieces.slice();
    let random = seed >>> 0;
    for (let i = bag.length - 1; i > 0; i--) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((random / 4294967296) * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    return Array.from({ length: 60 }, (_, p) => (camps.has(p) ? 0 : bag.pop()));
  }
  function create() {
    return {
      board: Array.from({ length: 60 }, (_, p) => (camps.has(p) ? 0 : hidden)),
      unseen: pieces.slice(),
      turn: 1,
      quiet: 0,
      status: "playing",
      winner: 0,
    };
  }
  const side = (piece) => (piece > 0 ? 1 : 2);
  const encode = (p, q) => 60 + p * 60 + q;
  function targets(board, p) {
    const unit = board[p],
      rank = Math.abs(unit);
    if (!unit || rank >= mine) return [];
    const reached = new Set(road[p]);
    // Only engineers may turn at railway junctions. Occupied stops block passage.
    const visited = new Set([p]);
    function follow(from, step) {
      for (const to of rail[from]) {
        if ((step && to - from !== step) || visited.has(to)) continue;
        visited.add(to);
        reached.add(to);
        if (!board[to]) follow(to, rank === engineer ? 0 : to - from);
      }
    }
    follow(p, 0);
    return [...reached].filter((q) => {
      const other = board[q];
      if (!other) return true;
      if (other === hidden || side(unit) === side(other) || camps.has(q))
        return false;
      if (Math.abs(other) === flag && board.includes(-Math.sign(unit) * mine))
        return false;
      return true;
    });
  }
  function actions(state) {
    if (state.status !== "playing") return [];
    const out = [];
    state.board.forEach((unit, p) => {
      if (unit === hidden) out.push(p);
      else if (unit && side(unit) === state.turn)
        for (const q of targets(state.board, p)) {
          if (
            Math.abs(state.board[q]) === flag &&
            state.unseen.includes(-Math.sign(unit) * mine)
          )
            continue;
          out.push(encode(p, q));
        }
    });
    return out;
  }
  // Larger ranks win. Only engineers clear mines and survive. Bombs trade.
  function combat(unit, other) {
    if (!other || Math.abs(other) === flag) return unit;
    const a = Math.abs(unit),
      b = Math.abs(other);
    if (a === bomb || b === bomb || a === b) return 0;
    if (b === mine) return a === engineer ? unit : other;
    return a > b ? unit : other;
  }
  function apply(state, action, reveal) {
    const board = state.board.slice();
    let unseen = state.unseen,
      quiet = state.quiet + 1,
      winner = 0;
    if (action < 60) {
      const index = unseen.indexOf(reveal);
      if (index < 0) return null;
      unseen = unseen.slice();
      unseen.splice(index, 1);
      board[action] = reveal;
      quiet = 0;
    } else {
      const p = Math.floor(action / 60) - 1,
        q = action % 60;
      if (board[q]) quiet = 0;
      if (Math.abs(board[q]) === flag) winner = state.turn;
      board[q] = combat(board[p], board[q]);
      board[p] = 0;
    }
    const next = {
      board,
      unseen,
      turn: 3 - state.turn,
      quiet,
      winner,
      status: "playing",
    };
    if (!winner && !unseen.length && !actions(next).length)
      next.winner = state.turn;
    next.status = next.winner ? "won" : quiet >= 80 ? "draw" : "playing";
    return next;
  }
  function restoreMatch(match) {
    if (
      !match ||
      !["ai", "local"].includes(match.mode) ||
      ![1, 2].includes(match.human) ||
      !["normal", "hard", "master"].includes(match.difficulty) ||
      !Number.isInteger(match.seed) ||
      match.seed < 0 ||
      match.seed > 4294967295 ||
      !Array.isArray(match.path) ||
      match.path.length > 8000
    )
      return null;
    const layout = deal(match.seed);
    let state = create();
    for (const action of match.path) {
      if (!actions(state).includes(action)) return null;
      state = apply(state, action, layout[action]);
    }
    return state;
  }
  function undoLength(match) {
    let ply = match.path.length - 1;
    if (match.mode === "ai" && (ply % 2 === 0 ? 1 : 2) !== match.human) ply--;
    return ply;
  }
  return {
    hidden,
    camps,
    road,
    rail,
    create,
    deal,
    targets,
    actions,
    combat,
    apply,
    restoreMatch,
    undoLength,
    encode,
    side,
  };
};
WorkTimeApp.games.junqiRules = WorkTimeApp.games.createJunqiRules();
