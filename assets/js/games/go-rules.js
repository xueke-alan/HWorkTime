"use strict";

WorkTimeApp.games.createGoRules = function () {
  const sizes = [9, 13, 19];
  const komi = 7.5;
  const neighbors = new Map(
    sizes.map((size) => [
      size,
      Array.from({ length: size * size }, (_, p) =>
        [
          p % size ? p - 1 : -1,
          p % size < size - 1 ? p + 1 : -1,
          p - size,
          p + size,
        ].filter((q) => q >= 0 && q < size * size),
      ),
    ]),
  );
  const key = (board) => String.fromCharCode(...board);
  function create(size = 19) {
    if (!sizes.includes(size)) return null;
    const board = new Uint8Array(size * size);
    return {
      size,
      board,
      turn: 1,
      seen: new Set([key(board)]),
      status: "playing",
      recent: [],
      previous: [],
      passes: 0,
      dead: [],
      accepted: 0,
      reviewed: false,
      winner: 0,
    };
  }
  // Flood-fill once per chain. Liberties and bordering regions are distinct points.
  function group(board, start, size) {
    const color = board[start],
      stones = new Set([start]),
      border = new Set();
    for (const p of stones) {
      for (const q of neighbors.get(size)[p]) {
        if (board[q] === color) stones.add(q);
        else border.add(q);
      }
    }
    return { stones, border, liberties: [...border].filter((q) => !board[q]) };
  }
  function placement(board, size, turn, p) {
    if (!Number.isInteger(p) || p < 0 || p >= board.length || board[p])
      return null;
    const next = board.slice();
    next[p] = turn;
    const checked = new Set();
    for (const q of neighbors.get(size)[p]) {
      if (next[q] !== 3 - turn || checked.has(q)) continue;
      const chain = group(next, q, size);
      for (const stone of chain.stones) {
        checked.add(stone);
        if (!chain.liberties.length) next[stone] = 0;
      }
    }
    return neighbors.get(size)[p].some((q) => !next[q]) ||
      group(next, p, size).liberties.length
      ? next
      : null;
  }
  function score(state) {
    const board = state.board.slice();
    for (const p of state.dead) board[p] = 0;
    const owner = board.slice(),
      visited = new Set();
    for (let p = 0; p < board.length; p++) {
      if (board[p] || visited.has(p)) continue;
      const region = group(board, p, state.size);
      const colors = new Set([...region.border].map((q) => board[q]));
      const color = colors.size === 1 ? colors.values().next().value : 0;
      for (const q of region.stones) {
        visited.add(q);
        owner[q] = color;
      }
    }
    const black = owner.reduce((n, c) => n + (c === 1), 0);
    const white = owner.reduce((n, c) => n + (c === 2), 0);
    return { owner, black, white, margin: black - white - komi };
  }
  function play(state, move, mode = "local") {
    if (!state || state.status === "won") return null;
    if (state.status === "scoring") {
      if (move === "resume")
        return {
          ...state,
          status: "playing",
          passes: 0,
          dead: [],
          accepted: 0,
          reviewed: false,
        };
      if (move === "confirm") {
        if (mode === "local" && !state.accepted)
          return { ...state, accepted: 1 };
        return {
          ...state,
          winner: score(state).margin > 0 ? 1 : 2,
          status: "won",
        };
      }
      const dead = new Set(state.dead);
      if (Number.isInteger(move) && state.board[move]) {
        for (const p of group(state.board, move, state.size).stones) {
          if (state.dead.includes(move)) dead.delete(p);
          else dead.add(p);
        }
      } else if (
        mode === "ai" &&
        !state.reviewed &&
        Array.isArray(move?.suggest) &&
        move.suggest.length <= state.board.length
      ) {
        for (const p of move.suggest) {
          if (!Number.isInteger(p) || !state.board[p]) return null;
          if (!dead.has(p))
            for (const q of group(state.board, p, state.size).stones)
              dead.add(q);
        }
      } else return null;
      return { ...state, dead: [...dead], reviewed: true, accepted: 0 };
    }
    if (move === "resign")
      return { ...state, status: "won", winner: 3 - state.turn };
    const pass = move === "pass";
    const board = pass
      ? state.board
      : placement(state.board, state.size, state.turn, move);
    if (!board) return null;
    let seen = state.seen;
    if (!pass) {
      const hash = key(board);
      if (seen.has(hash)) return null;
      seen = new Set(seen).add(hash);
    }
    const passes = pass ? state.passes + 1 : 0;
    return {
      ...state,
      board,
      seen,
      passes,
      turn: 3 - state.turn,
      status: passes === 2 ? "scoring" : "playing",
      recent: [move, ...state.recent.slice(0, 4)],
      previous: [state.board, ...state.previous.slice(0, 1)],
    };
  }
  function restoreMatch(match, onStep) {
    if (
      !match ||
      !sizes.includes(match.size) ||
      !["ai", "local"].includes(match.mode) ||
      ![1, 2].includes(match.human) ||
      !["easy", "normal", "hard"].includes(match.difficulty) ||
      !Array.isArray(match.path)
    )
      return null;
    let state = create(match.size);
    for (const [i, action] of match.path.entries()) {
      onStep?.(state, action, i);
      state = play(state, action, match.mode);
      if (!state) return null;
    }
    return state;
  }
  function undoLength(match) {
    if (match.mode === "local") return match.path.length - 1;
    let last = -1;
    restoreMatch(match, (before, action, i) => {
      if (
        before.status === "playing"
          ? before.turn === match.human
          : typeof action !== "object"
      )
        last = i;
    });
    return last;
  }
  return {
    sizes,
    komi,
    create,
    group,
    neighbors,
    key,
    placement,
    score,
    play,
    restoreMatch,
    undoLength,
  };
};
WorkTimeApp.games.goRules = WorkTimeApp.games.createGoRules();
