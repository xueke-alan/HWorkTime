"use strict";
WorkTimeApp.games.tetrisRules = (() => {
  const width = 10,
    height = 22,
    hidden = 2;
  const spawnShapes = {
    I: ["....", "IIII", "....", "...."],
    J: ["J..", "JJJ", "..."],
    L: ["..L", "LLL", "..."],
    O: ["OO", "OO"],
    S: [".SS", "SS.", "..."],
    T: [".T.", "TTT", "..."],
    Z: ["ZZ.", ".ZZ", "..."],
  };
  const types = Object.keys(spawnShapes);
  const shapes = Object.fromEntries(
    Object.entries(spawnShapes).map(([type, rows]) => {
      const turns = [
        rows.flatMap((row, y) =>
          [...row].flatMap((cell, x) => (cell === "." ? [] : [[x, y]])),
        ),
      ];
      for (let i = 1; i < 4; i++)
        turns.push(turns[i - 1].map(([x, y]) => [rows.length - 1 - y, x]));
      return [type, turns];
    }),
  );
  // Clockwise SRS tests in game coordinates (positive y points down).
  // A counterclockwise transition uses the opposite offsets in the same order.
  const kicks = [
    [
      [-1, 0],
      [-1, -1],
      [0, 2],
      [-1, 2],
    ],
    [
      [1, 0],
      [1, 1],
      [0, -2],
      [1, -2],
    ],
    [
      [1, 0],
      [1, -1],
      [0, 2],
      [1, 2],
    ],
    [
      [-1, 0],
      [-1, 1],
      [0, -2],
      [-1, -2],
    ],
  ];
  const iKicks = [
    [
      [-2, 0],
      [1, 0],
      [-2, 1],
      [1, -2],
    ],
    [
      [-1, 0],
      [2, 0],
      [-1, -2],
      [2, 1],
    ],
    [
      [2, 0],
      [-1, 0],
      [2, -1],
      [-1, 2],
    ],
    [
      [1, 0],
      [-2, 0],
      [1, 2],
      [-2, -1],
    ],
  ];
  const row = () => Array(width).fill(null);
  const level = (state) => 1 + Math.floor(state.lines / 10);
  const gravity = (state) =>
    Math.max(65, Math.round(850 * 0.82 ** (level(state) - 1)));
  const cells = (piece) =>
    shapes[piece.type][piece.turn].map(([x, y]) => [piece.x + x, piece.y + y]);
  function fits(board, piece) {
    for (const [dx, dy] of shapes[piece.type][piece.turn]) {
      const x = piece.x + dx,
        y = piece.y + dy;
      if (x < 0 || x >= width || y < 0 || y >= height || board[y][x] !== null)
        return false;
    }
    return true;
  }
  const grounded = (state) =>
    !fits(state.board, { ...state.piece, y: state.piece.y + 1 });
  function completesRow(state) {
    const placed = cells(state.piece);
    return placed.some(([, y]) =>
      state.board[y].every(
        (type, x) =>
          type !== null || placed.some(([px, py]) => px === x && py === y),
      ),
    );
  }
  const lockDelay = (state) => (completesRow(state) ? 100 : 500);
  function landing(state) {
    const piece = { ...state.piece };
    while (fits(state.board, { ...piece, y: piece.y + 1 })) piece.y++;
    return piece;
  }
  function refill(state, random) {
    if (state.queue.length >= 3) return;
    const bag = [...types];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    state.queue.push(...bag);
  }
  function spawnPiece(type) {
    return {
      type,
      turn: 0,
      x: type === "O" ? 4 : 3,
      y: type === "I" ? hidden - 1 : hidden,
    };
  }
  function spawn(state, random) {
    state.piece = spawnPiece(state.queue.shift());
    refill(state, random);
    state.elapsed = 0;
    state.resets = 0;
    if (!fits(state.board, state.piece)) state.status = "over";
  }
  function create(random = Math.random) {
    const state = {
      board: Array.from({ length: height }, row),
      piece: null,
      queue: [],
      lines: 0,
      score: 0,
      status: "playing",
      elapsed: 0,
      resets: 0,
    };
    refill(state, random);
    spawn(state, random);
    return state;
  }
  function place(board, piece) {
    const landed = cells(piece);
    const lockedBoard = board.slice();
    for (const [x, y] of landed) {
      if (lockedBoard[y] === board[y]) lockedBoard[y] = board[y].slice();
      lockedBoard[y][x] = piece.type;
    }
    const rows = [];
    const left = lockedBoard.filter((line, y) => {
      if (line === board[y] || line.includes(null)) return true;
      rows.push(y);
      return false;
    });
    return {
      landed,
      rows,
      lockedBoard,
      board: rows.length
        ? [...Array.from({ length: rows.length }, row), ...left]
        : lockedBoard,
    };
  }
  function lock(state, random, onLock, dropDistance = 0) {
    const { type } = state.piece;
    const { landed, rows, lockedBoard, board } = place(
      state.board,
      state.piece,
    );
    const cleared = rows.length;
    state.score += [0, 100, 300, 500, 800][cleared] * level(state);
    state.lines += cleared;
    state.board = board;
    spawn(state, random);
    onLock?.({
      type,
      landed,
      rows,
      dropDistance,
      ...(cleared && { lockedBoard }),
    });
  }
  function adjust(state, piece) {
    if (!piece) return false;
    const onFloor = grounded(state);
    state.piece = piece;
    if (onFloor && state.resets < 15) {
      state.resets++;
      state.elapsed = 0;
    } else if (!onFloor && grounded(state)) state.elapsed = 0;
    return true;
  }
  function shifted(board, piece, action) {
    switch (action) {
      case "left":
      case "right":
        const moved = {
          ...piece,
          x: piece.x + (action === "left" ? -1 : 1),
        };
        return fits(board, moved) ? moved : null;
      case "cw":
      case "ccw": {
        if (piece.type === "O") return null;
        const sign = action === "cw" ? 1 : -1;
        const turn = (piece.turn + sign + 4) % 4;
        const offsets = (piece.type === "I" ? iKicks : kicks)[
          sign === 1 ? piece.turn : turn
        ];
        for (const [x, y] of [[0, 0], ...offsets]) {
          const moved = {
            ...piece,
            turn,
            x: piece.x + x * sign,
            y: piece.y + y * sign,
          };
          if (fits(board, moved)) return moved;
        }
        return null;
      }
    }
    return null;
  }
  function act(state, action, random = Math.random, onLock, onSoftLanding) {
    if (state.status !== "playing") return false;
    const piece = state.piece;
    switch (action) {
      case "left":
      case "right":
      case "cw":
      case "ccw":
        return adjust(state, shifted(state.board, piece, action));
      case "soft": {
        const moved = !grounded(state);
        if (moved) {
          piece.y++;
          state.elapsed = 0;
          state.score++;
        }
        const onFloor = grounded(state);
        if (onFloor && completesRow(state)) lock(state, random, onLock);
        else if (!moved) return false;
        else if (onFloor) onSoftLanding?.(cells(piece));
        return true;
      }
      case "hard": {
        state.piece = landing(state);
        const distance = state.piece.y - piece.y;
        state.score += 2 * distance;
        lock(state, random, onLock, distance);
        return true;
      }
      default:
        return false;
    }
  }
  function advance(state, ms, random = Math.random, onLock) {
    let changed = false;
    while (ms > 0 && state.status === "playing") {
      const onFloor = grounded(state);
      const remaining = Math.max(
        0,
        (onFloor ? lockDelay(state) : gravity(state)) - state.elapsed,
      );
      if (ms < remaining) {
        state.elapsed += ms;
        break;
      }
      ms -= remaining;
      state.elapsed = 0;
      if (onFloor) lock(state, random, onLock);
      else state.piece.y++;
      changed = true;
    }
    return changed;
  }
  const count = (n) => Number.isSafeInteger(n) && n >= 0;
  function restore(save) {
    const s = save?.state,
      p = s?.piece;
    const aiRecord = count(save?.aiBest) ? { aiBest: save.aiBest } : {};
    if (
      save?.version === 1 &&
      s === null &&
      save.best === 0 &&
      aiRecord.aiBest > 0
    )
      return { version: 1, state: null, best: 0, ...aiRecord };
    if (
      save?.version !== 1 ||
      !count(save.best) ||
      !p ||
      !types.includes(p.type) ||
      !count(p.turn) ||
      p.turn > 3 ||
      !Number.isInteger(p.x) ||
      !Number.isInteger(p.y) ||
      !Array.isArray(s.board) ||
      s.board.length !== height ||
      !s.board.every(
        (r) =>
          Array.isArray(r) &&
          r.length === width &&
          r.includes(null) &&
          r.every((v) => v === null || types.includes(v)),
      ) ||
      !Array.isArray(s.queue) ||
      s.queue.length < 3 ||
      s.queue.length > 9 ||
      !s.queue.every((v) => types.includes(v)) ||
      !count(s.score) ||
      !count(s.lines) ||
      !count(s.resets) ||
      s.resets > 15 ||
      !Number.isFinite(s.elapsed) ||
      s.elapsed < 0 ||
      s.elapsed > 850 ||
      !["playing", "over"].includes(s.status) ||
      !cells(p).every(
        ([x, y]) => x >= 0 && x < width && y >= 0 && y < height,
      ) ||
      fits(s.board, p) !== (s.status === "playing")
    )
      return null;
    return {
      version: 1,
      ...aiRecord,
      best: Math.max(save.best, s.score),
      state: {
        board: s.board.map((r) => [...r]),
        piece: { type: p.type, x: p.x, y: p.y, turn: p.turn },
        queue: [...s.queue],
        score: s.score,
        lines: s.lines,
        status: s.status,
        elapsed: s.elapsed,
        resets: s.resets,
      },
    };
  }
  return {
    width,
    height,
    hidden,
    types,
    cells,
    fits,
    shifted,
    spawnPiece,
    place,
    level,
    gravity,
    landing,
    create,
    act,
    advance,
    restore,
  };
})();
