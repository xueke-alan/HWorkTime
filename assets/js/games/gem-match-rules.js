"use strict";
WorkTimeApp.games.gemMatchRules = (() => {
  const size = 8,
    count = size * size,
    colors = 6;
  const row = (i) => Math.floor(i / size);
  const col = (i) => i % size;
  const tile = (color, kind = "plain") => ({ color, kind });
  const index = (i) => Number.isInteger(i) && i >= 0 && i < count;
  const adjacent = (a, b) =>
    index(a) &&
    index(b) &&
    Math.abs(row(a) - row(b)) + Math.abs(col(a) - col(b)) === 1;
  const pick = (choices, random) =>
    choices[Math.floor(random() * choices.length)];
  const palette = Array.from({ length: colors }, (_, i) => i);
  const stageMoves = 12,
    carryLimit = 3;
  const stageTarget = (stage) => 450 + Math.min(stage - 1, 8) * 50;
  const openingChallenge = () => ({
    stage: 1,
    points: 0,
    left: stageMoves,
    reason: null,
  });
  function finishTurn(challenge, gain, playable) {
    let { stage, points, left } = challenge;
    left--;
    points += gain;
    while (points >= stageTarget(stage)) {
      points -= stageTarget(stage);
      stage++;
      left = stageMoves + Math.min(carryLimit, left);
    }
    return { stage, points, left, reason: endReason(playable, left) };
  }
  function endReason(playable, left) {
    if (!playable) return "board";
    return left === 0 ? "moves" : null;
  }

  // Merge intersecting runs, but leave parallel matches as separate groups.
  function matches(board) {
    const groups = [];
    function record(cells, direction) {
      const group = {
        cells: new Set(cells),
        directions: new Set([direction]),
        longest: cells.length,
      };
      for (let i = groups.length - 1; i >= 0; i--) {
        const other = groups[i];
        if (!cells.some((cell) => other.cells.has(cell))) continue;
        for (const cell of other.cells) group.cells.add(cell);
        for (const dir of other.directions) group.directions.add(dir);
        group.longest = Math.max(group.longest, other.longest);
        groups.splice(i, 1);
      }
      groups.push(group);
    }
    for (const direction of ["row", "column"]) {
      const stride = direction === "row" ? 1 : size;
      for (let line = 0; line < size; line++) {
        const first = direction === "row" ? line * size : line;
        let start = 0;
        while (start < size) {
          const cell = first + start * stride;
          const color = board[cell].color;
          let end = start + 1;
          while (
            end < size &&
            color !== null &&
            board[first + end * stride].color === color
          )
            end++;
          if (end - start >= 3)
            record(
              Array.from({ length: end - start }, (_, i) => cell + i * stride),
              direction,
            );
          start = end;
        }
      }
    }
    return groups;
  }
  function swap(board, a, b) {
    const next = board.slice();
    [next[a], next[b]] = [next[b], next[a]];
    return next;
  }
  function legal(board, a, b) {
    if (!adjacent(a, b)) return false;
    if (board[a].kind === "rainbow" || board[b].kind === "rainbow") return true;
    if (board[a].color === board[b].color) return false;
    return matches(swap(board, a, b)).some(
      (group) => group.cells.has(a) || group.cells.has(b),
    );
  }
  function hasMove(board) {
    return board.some(
      (_, i) => legal(board, i, i + 1) || legal(board, i, i + size),
    );
  }
  function create(random = Math.random) {
    const board = [];
    for (let i = 0; i < count; i++) {
      const choices = palette.filter(
        (c) =>
          !(
            col(i) >= 2 &&
            board[i - 1].color === c &&
            board[i - 2].color === c
          ) &&
          !(
            row(i) >= 2 &&
            board[i - size].color === c &&
            board[i - 2 * size].color === c
          ),
      );
      board.push(tile(pick(choices, random)));
    }
    if (!hasMove(board)) {
      // A known playable, match-free opening even for a constant random source.
      for (let i = 0; i < count; i++)
        board[i] = tile((row(i) + col(i)) % colors);
      board[0] = board[2] = board[9] = tile(5);
    }
    return {
      board,
      score: 0,
      moves: 0,
      chain: 0,
      over: false,
      challenge: openingChallenge(),
    };
  }
  function special(group, preferred) {
    const kind =
      group.longest >= 5
        ? "rainbow"
        : group.directions.size > 1
          ? "bomb"
          : group.longest === 4
            ? [...group.directions][0]
            : null;
    if (!kind) return null;
    const cells = [...group.cells];
    const mean = (coord) =>
      cells.reduce((sum, i) => sum + coord(i), 0) / cells.length;
    const x = mean(col),
      y = mean(row);
    const distance = (i) => (col(i) - x) ** 2 + (row(i) - y) ** 2;
    const at =
      preferred.find((i) => group.cells.has(i)) ??
      cells.sort((a, b) => distance(a) - distance(b) || a - b)[0];
    return { at, kind };
  }
  function resolve(board, groups, preferred, rainbowPair, random, depth) {
    const hit = new Set(),
      created = new Map();
    for (const group of groups) {
      for (const i of group.cells) hit.add(i);
      const piece = special(group, preferred);
      if (piece)
        created.set(
          piece.at,
          tile(
            piece.kind === "rainbow" ? null : board[piece.at].color,
            piece.kind,
          ),
        );
    }
    // A rainbow caught in a blast clears the most plentiful color on this board.
    const totals = Array(colors).fill(0);
    for (const piece of board) if (piece.color !== null) totals[piece.color]++;
    const mostCommon = totals.indexOf(Math.max(...totals));
    let target = mostCommon;
    if (rainbowPair) {
      const [a, b] = rainbowPair;
      target = board[a].color ?? board[b].color;
      hit.add(a);
      hit.add(b);
    }
    // Set iteration visits newly added cells once, including chained specials.
    for (const i of hit) {
      const kind = board[i].kind;
      if (kind === "plain") continue;
      for (let j = 0; j < count; j++) {
        if (
          (kind === "row" && row(i) === row(j)) ||
          (kind === "column" && col(i) === col(j)) ||
          (kind === "bomb" &&
            Math.abs(row(i) - row(j)) <= 1 &&
            Math.abs(col(i) - col(j)) <= 1) ||
          (kind === "rainbow" && (target === null || board[j].color === target))
        )
          hit.add(j);
      }
    }
    const cleared = [...hit].filter((i) => !created.has(i));
    const next = board.slice(),
      falls = [];
    for (const i of cleared) next[i] = null;
    for (const [i, piece] of created) next[i] = piece;
    for (let c = 0; c < size; c++) {
      let dest = size - 1;
      for (let r = size - 1; r >= 0; r--) {
        const from = r * size + c;
        if (!next[from]) continue;
        const to = dest-- * size + c;
        if (to !== from) {
          next[to] = next[from];
          next[from] = null;
          falls.push({ to, rows: row(to) - r });
        }
      }
      const slots = dest + 1;
      for (; dest >= 0; dest--) {
        const to = dest * size + c;
        // Bound pathological refill streaks without dropping unsettled matches.
        const choices =
          depth < 32
            ? palette
            : palette.filter((color) =>
                [to - 1, to + 1, to - size, to + size].every(
                  (i) => !adjacent(i, to) || next[i]?.color !== color,
                ),
              );
        next[to] = tile(pick(choices, random));
        falls.push({ to, rows: slots });
      }
    }
    return { board: next, cleared, falls, gain: cleared.length * 10 * depth };
  }
  function turn(state, a, b, random = Math.random) {
    if (state.over || !legal(state.board, a, b)) return null;
    const swapped = swap(state.board, a, b),
      waves = [];
    let board = swapped,
      score = state.score,
      groups = matches(board);
    let rainbowPair = [a, b].some((i) => board[i].kind === "rainbow")
      ? [a, b]
      : null;
    while (groups.length || rainbowPair) {
      const wave = resolve(
        board,
        groups,
        waves.length ? [] : [b, a],
        rainbowPair,
        random,
        waves.length + 1,
      );
      waves.push(wave);
      board = wave.board;
      score += wave.gain;
      groups = matches(board);
      rainbowPair = null;
    }
    const challenge = finishTurn(
      state.challenge,
      score - state.score,
      hasMove(board),
    );
    return {
      swapped,
      waves,
      state: {
        board,
        score,
        moves: state.moves + 1,
        chain: waves.length,
        challenge,
        over: challenge.reason !== null,
      },
    };
  }
  function restore(save) {
    const state = save?.state;
    const natural = (n) => Number.isSafeInteger(n) && n >= 0;
    if (
      save?.version !== 1 ||
      !state ||
      !natural(save.best) ||
      ![state.score, state.moves, state.chain].every(natural) ||
      save.best < state.score ||
      !Array.isArray(state.board) ||
      state.board.length !== count
    )
      return null;
    const board = [];
    for (const p of state.board) {
      if (
        !p ||
        !(p.kind === "rainbow"
          ? p.color === null
          : ["plain", "row", "column", "bomb"].includes(p.kind) &&
            palette.includes(p.color))
      )
        return null;
      board.push(tile(p.color, p.kind));
    }
    if (matches(board).length) return null;
    const playable = hasMove(board);
    let challenge = openingChallenge();
    if (Object.hasOwn(state, "challenge")) {
      const c = state.challenge;
      if (
        !c ||
        !natural(c.stage) ||
        c.stage < 1 ||
        !natural(c.points) ||
        c.points >= stageTarget(c.stage) ||
        c.points > state.score ||
        !natural(c.left) ||
        c.left > stageMoves + (c.stage === 1 ? 0 : carryLimit) ||
        c.reason !== endReason(playable, c.left)
      )
        return null;
      challenge = {
        stage: c.stage,
        points: c.points,
        left: c.left,
        reason: c.reason,
      };
    } else challenge.reason = endReason(playable, challenge.left);
    if (state.over !== (challenge.reason !== null)) return null;
    return {
      version: 1,
      best: save.best,
      state: {
        board,
        score: state.score,
        moves: state.moves,
        chain: state.chain,
        challenge,
        over: state.over,
      },
    };
  }
  // Stable save slots, with distinct silhouettes for quick matching on a small board.
  const artwork = Object.freeze([
    "EK-02128",
    "EK-06908",
    "EK-07516",
    "EK-07805",
    "EK-08406",
    "EK-08214",
  ]);
  return Object.freeze({
    size,
    artwork,
    stageTarget,
    create,
    turn,
    restore,
    matches,
    hasMove,
    adjacent,
  });
})();
