"use strict";
// Squares 1–50 follow FMJD notation. White is +1, black −1, kings have magnitude 2.
WorkTimeApp.games.draughtsRules = (() => {
  const row = (s) => Math.floor((s - 1) / 5);
  const col = (s) => 2 * ((s - 1) % 5) + (1 - (row(s) % 2));
  const square = (r, c) =>
    r >= 0 && r < 10 && c >= 0 && c < 10 && (r + c) % 2 === 1
      ? 1 + r * 5 + Math.floor(c / 2)
      : 0;
  const rays = Array.from({ length: 51 }, (_, s) =>
    [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ].map(([dr, dc]) => {
      const ray = [];
      for (
        let n = 1, next;
        (next = square(row(s) + n * dr, col(s) + n * dc));
        n++
      )
        ray.push(next);
      return ray;
    }),
  );
  function moves(board, turn) {
    const quiet = [],
      captures = [];
    let maximum = 0;
    for (let start = 1; start <= 50; start++) {
      const piece = board[start];
      if (Math.sign(piece) !== turn) continue;
      const king = Math.abs(piece) === 2;
      // The moving piece vacates its origin. Already jumped pieces still block rays.
      const occupied = (s) => (s === start ? 0 : board[s]);
      function search(at, path, taken) {
        let extended = false;
        for (const ray of rays[at]) {
          let i = 0;
          if (king) while (i < ray.length && !occupied(ray[i])) i++;
          const victim = ray[i];
          if (
            !victim ||
            Math.sign(occupied(victim)) !== -turn ||
            taken.includes(victim)
          )
            continue;
          for (let j = i + 1; j < ray.length && !occupied(ray[j]); j++) {
            extended = true;
            search(ray[j], [...path, ray[j]], [...taken, victim]);
            if (!king) break;
          }
        }
        if (!extended && taken.length && taken.length >= maximum) {
          if (taken.length > maximum) captures.length = 0;
          maximum = taken.length;
          captures.push({ path, taken });
        }
      }
      search(start, [start], []);
      if (maximum) continue;
      for (const ray of rays[start]) {
        for (const dest of ray) {
          if (board[dest] || (!king && row(dest) - row(start) !== -turn)) break;
          quiet.push({ path: [start, dest], taken: [] });
          if (!king) break;
        }
      }
    }
    return maximum ? captures : quiet;
  }
  function position(board, turn) {
    return (
      (turn === 1 ? "W" : "B") +
      board
        .slice(1)
        .map((p) => "BbewW"[p + 2])
        .join("")
    );
  }
  function ending(board) {
    const pieces = [[], []];
    board.forEach((p, s) => {
      if (p) pieces[p > 0 ? 0 : 1].push(s);
    });
    for (const side of [0, 1]) {
      const lone = pieces[side],
        other = pieces[1 - side];
      if (
        lone.length !== 1 ||
        Math.abs(board[lone[0]]) !== 2 ||
        !other.some((s) => Math.abs(board[s]) === 2)
      )
        continue;
      if (other.length <= 2) return 10;
      if (other.length === 3) {
        const aloneOnDiagonal =
          row(lone[0]) + col(lone[0]) === 9 &&
          !other.some((s) => row(s) + col(s) === 9);
        return aloneOnDiagonal ? 10 : 32;
      }
    }
    return Infinity;
  }
  function initial(level) {
    const board = Array(51).fill(0);
    if (level) {
      for (const [side, pieces] of [
        [1, level.white],
        [-1, level.black],
      ])
        for (const s of pieces) board[Math.abs(s)] = side * (s < 0 ? 2 : 1);
    } else {
      board.fill(-1, 1, 21);
      board.fill(1, 31);
    }
    const turn = level?.turn ?? 1;
    const legal = moves(board, turn);
    return {
      board,
      turn,
      legal,
      status: legal.length ? "playing" : "won",
      winner: legal.length ? 0 : -turn,
      quiet: 0,
      remaining: ending(board),
      seen: [position(board, turn)],
    };
  }
  const equalPath = (a, b) =>
    Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
  function play(state, path) {
    if (state.status !== "playing") return null;
    const move = state.legal.find((m) => equalPath(m.path, path));
    if (!move) return null;
    const board = state.board.slice(),
      start = path[0],
      dest = path.at(-1),
      piece = board[start],
      turn = -state.turn;
    board[start] = 0;
    for (const s of move.taken) board[s] = 0;
    board[dest] =
      Math.abs(piece) === 1 && row(dest) === (piece > 0 ? 0 : 9)
        ? piece * 2
        : piece;
    const legal = moves(board, turn);
    const quiet =
      Math.abs(piece) === 2 && !move.taken.length ? state.quiet + 1 : 0;
    const key = position(board, turn),
      seen = quiet ? [...state.seen, key] : [key];
    // Once the 16-move countdown starts a subsequent capture does not restart it (6.3).
    const limit =
      Number.isFinite(state.remaining) && board.filter(Boolean).length < 4
        ? Infinity
        : ending(board);
    const remaining = Math.min(state.remaining - 1, limit);
    const draw =
      quiet >= 50 ||
      remaining <= 0 ||
      seen.filter((s) => s === key).length >= 3;
    const status = !legal.length ? "won" : draw ? "draw" : "playing";
    return {
      board,
      turn,
      legal,
      status,
      winner: status === "won" ? -turn : 0,
      quiet,
      remaining,
      seen,
    };
  }
  function replay(path, level) {
    if (!Array.isArray(path) || path.length > 6000) return null;
    let state = initial(level);
    for (const move of path) {
      state = play(state, move);
      if (!state) return null;
    }
    return state;
  }
  function restoreMatch(match) {
    if (
      !match ||
      !["local", "ai"].includes(match.mode) ||
      ![1, -1].includes(match.human) ||
      !["normal", "hard", "master"].includes(match.difficulty)
    )
      return null;
    return replay(match.path);
  }
  function undoLength(match) {
    if (!match?.path.length) return -1;
    const n = match.path.length - 1;
    if (match.mode !== "ai") return n;
    return (n % 2 === 0 ? 1 : -1) === match.human ? n : n - 1;
  }
  function fromHub(state, token) {
    const [from, to, ...captured] = token.split(/[-x]/i).map(Number);
    return state.legal.find(
      ({ path, taken }) =>
        path[0] === from &&
        path.at(-1) === to &&
        taken.length > 0 === /x/i.test(token) &&
        taken.length === captured.length &&
        taken.every((s) => captured.includes(s)),
    )?.path;
  }
  function solved(level, path) {
    if (!Array.isArray(path) || path.length !== 1) return false;
    const state = initial(level),
      move = state.legal.find((m) => equalPath(m.path, path[0]));
    if (!move || move.taken.length !== level.captures) return false;
    const dest = move.path.at(-1);
    return (
      (!level.crown ||
        (Math.abs(state.board[move.path[0]]) === 1 &&
          row(dest) === (state.turn === 1 ? 0 : 9))) &&
      (!level.target || dest === level.target)
    );
  }
  return {
    row,
    col,
    square,
    moves,
    initial,
    position,
    play,
    replay,
    restoreMatch,
    undoLength,
    fromHub,
    solved,
  };
})();
