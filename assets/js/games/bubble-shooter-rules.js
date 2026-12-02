"use strict";
WorkTimeApp.games.bubbleShooterRules = (() => {
  const radius = 16,
    diameter = 32,
    columns = 10;
  const width = diameter * columns,
    height = 382;
  const rowHeight = radius * Math.sqrt(3),
    top = 8,
    danger = 302;
  const launcher = { x: width / 2, y: 347 };
  const maxAngle = Math.PI * 0.4;
  const colorCount = 5;
  function rollPrism(level, random) {
    return level >= 2 && random() < 1 / 6;
  }
  const rowSize = (row) => columns - (row % 2);
  const key = ({ row, col }) => row * columns + col;
  function center({ row, col }, offset) {
    return {
      x: radius + col * diameter + (row % 2) * radius,
      y: top + radius + row * rowHeight + offset,
    };
  }
  function neighbors({ row, col }) {
    const left = col - 1 + (row % 2);
    return [
      [row, col - 1],
      [row, col + 1],
      [row - 1, left],
      [row - 1, left + 1],
      [row + 1, left],
      [row + 1, left + 1],
    ]
      .filter(([r, c]) => r >= 0 && c >= 0 && c < rowSize(r))
      .map(([r, c]) => ({ row: r, col: c }));
  }
  function pick(colors, random) {
    return colors[Math.floor(random() * colors.length)];
  }
  function create(level = 1, score = 0, random = Math.random) {
    const cells = [];
    const colors = Array.from(
      { length: Math.min(colorCount, level + 3) },
      (_, i) => i,
    );
    const rows = Math.min(6, 4 + Math.floor((level - 1) / 2));
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < rowSize(row); col++) {
        const color =
          col && random() < 0.24 ? cells.at(-1).color : pick(colors, random);
        cells.push({ row, col, color });
      }
    }
    const present = [...new Set(cells.map((cell) => cell.color))];
    const interval = Math.max(5, 8 - Math.floor((level - 1) / 2));
    return {
      cells,
      level,
      score,
      interval,
      remaining: interval,
      offset: 0,
      current: pick(present, random),
      next: pick(present, random),
      currentPrism: false,
      nextPrism: level === 2 || rollPrism(level, random),
      status: "playing",
    };
  }
  function swap(state) {
    if (state.status !== "playing") return false;
    [state.current, state.next] = [state.next, state.current];
    [state.currentPrism, state.nextPrism] = [
      state.nextPrism,
      state.currentPrism,
    ];
    return true;
  }
  const levelCount = 20;
  function newCampaign() {
    return { number: 1, completed: 0 };
  }
  function restoreCampaign(value) {
    if (!value || !Number.isInteger(value.number) || value.number < 1)
      return null;
    // Archives from the three retired routes keep their endless high score.
    const legacy = ["classic", "mechanism", "challenge"];
    if (
      legacy.includes(value.route) &&
      legacy.every(
        (route) =>
          Number.isInteger(value.completed?.[route]) &&
          value.completed[route] >= 0 &&
          value.completed[route] <= 40,
      ) &&
      value.number <= Math.min(40, value.completed[value.route] + 1)
    )
      return newCampaign();
    if (
      !Number.isInteger(value.completed) ||
      value.completed < 0 ||
      value.completed > levelCount ||
      value.number > Math.min(levelCount, value.completed + 1)
    )
      return null;
    return { number: value.number, completed: value.completed };
  }
  function parseRow(line, row) {
    const cells = [];
    for (const [col, token] of [...line].entries()) {
      if (token === ".") continue;
      if (token === "#") cells.push({ row, col, stone: true });
      else if (/[A-E]/.test(token))
        cells.push({ row, col, color: token.charCodeAt(0) - 65, ice: true });
      else cells.push({ row, col, color: Number(token) });
    }
    return cells;
  }
  function courseRandom(state) {
    state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
    return state.seed / 2 ** 32;
  }
  function boardColors(state) {
    return [
      ...new Set(
        state.cells.filter((cell) => !cell.stone).map((cell) => cell.color),
      ),
    ];
  }
  function createLevel(definition) {
    // Reserve absolute rows above the visible ceiling. A descending row keeps
    // its column parity, horizontal position and six neighbours throughout.
    const roof = definition.waves.length + (definition.waves.length % 2);
    const state = {
      definition,
      roof,
      wave: 0,
      seed: definition.seed,
      cells: definition.board.map((line, i) => parseRow(line, roof + i)).flat(),
      level: definition.number,
      score: 0,
      shots: 0,
      interval: definition.interval,
      remaining: definition.interval,
      offset: -roof * rowHeight,
      currentPrism: false,
      nextPrism: false,
      status: "playing",
    };
    const colors = boardColors(state);
    state.current = pick(colors, () => courseRandom(state));
    state.next = pick(colors, () => courseRandom(state));
    return state;
  }
  function reload(state, random) {
    if (state.definition) random = () => courseRandom(state);
    const colors = boardColors(state);
    state.currentPrism = state.nextPrism;
    state.current = state.next;
    if (!state.currentPrism && !colors.includes(state.current))
      state.current = pick(colors, random);
    state.next = pick(colors, random);
    state.nextPrism = rollPrism(state.level, random);
  }
  function connected(seeds, board, accept) {
    const seen = new Set(seeds.map(key)),
      queue = [...seeds];
    for (let i = 0; i < queue.length; i++) {
      for (const slot of neighbors(queue[i])) {
        const id = key(slot),
          cell = board.get(id);
        if (cell && !seen.has(id) && accept(cell)) {
          seen.add(id);
          queue.push(cell);
        }
      }
    }
    return seen;
  }
  // Intersect each ray segment with the ceiling, side wall and inflated circles.
  // The guide and the moving shot both use these same points.
  function trace(state, angle) {
    angle = Math.max(-maxAngle, Math.min(maxAngle, angle));
    let dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const points = [launcher];
    const occupied = new Set(state.cells.map(key));
    for (;;) {
      const { x, y } = points.at(-1);
      const wall =
        dx === 0 ? Infinity : ((dx < 0 ? radius : width - radius) - x) / dx;
      const roof = state.roof ?? 0;
      let distance = (top + radius + roof * rowHeight + state.offset - y) / dy;
      let hit = null;
      for (const cell of state.cells) {
        const p = center(cell, state.offset);
        const ax = p.x - x,
          ay = p.y - y;
        const along = ax * dx + ay * dy,
          perpendicular = ax * dy - ay * dx;
        const square = diameter ** 2 - perpendicular ** 2;
        if (along <= 0 || square < 0) continue;
        const entry = Math.max(0, along - Math.sqrt(square));
        if (entry <= distance) {
          distance = entry;
          hit = cell;
        }
      }
      if (wall < distance) {
        points.push({ x: dx < 0 ? radius : width - radius, y: y + wall * dy });
        dx = -dx;
        continue;
      }
      const contact = { x: x + distance * dx, y: y + distance * dy };
      points.push(contact);
      const candidates = hit
        ? neighbors(hit)
        : Array.from({ length: rowSize(roof) }, (_, col) => ({
            row: roof,
            col,
          }));
      let slot = null,
        closest = Infinity;
      for (const cell of candidates) {
        if (cell.row < roof || occupied.has(key(cell))) continue;
        const p = center(cell, state.offset);
        const gap = Math.hypot(p.x - contact.x, p.y - contact.y);
        if (gap < closest) {
          closest = gap;
          slot = cell;
        }
      }
      const colors = points
        .slice(1)
        .map((_, bounces) =>
          state.currentPrism
            ? (state.current + bounces) % colorCount
            : state.current,
        );
      if (slot) slot.color = colors.at(-1);
      return { points, slot, colors };
    }
  }
  function settle(state, slot, random = Math.random) {
    const popped = [],
      fallen = [],
      offset = state.offset;
    if (!slot) {
      state.status = "lost";
      return { popped, fallen, offset, bonus: false };
    }
    const shot = { ...slot, color: slot.color ?? state.current };
    const board = new Map(state.cells.map((cell) => [key(cell), cell]));
    board.set(key(shot), shot);
    const cluster = connected(
      [shot],
      board,
      (cell) => !cell.ice && !cell.stone && cell.color === shot.color,
    );
    if (cluster.size >= 3) {
      for (const id of cluster) {
        popped.push(board.get(id));
        board.delete(id);
      }
      for (const cell of popped) {
        for (const pos of neighbors(cell)) {
          const frozen = board.get(key(pos));
          if (frozen?.ice) board.set(key(pos), { ...frozen, ice: false });
        }
      }
      const anchors = [...board.values()].filter(
        (cell) => cell.row === (state.roof ?? 0) || cell.stone,
      );
      const supported = connected(anchors, board, () => true);
      for (const [id, cell] of board) {
        if (!supported.has(id)) {
          fallen.push(cell);
          board.delete(id);
        }
      }
    }
    state.cells = [...board.values()];
    state.score += popped.length * 10 + fallen.length * 20;
    if (state.definition) state.shots++;
    const clear = state.cells.every((cell) => cell.stone);
    const hasWave =
      state.definition && state.wave < state.definition.waves.length;
    const bonus = fallen.length >= 5 && !clear;
    if (clear && !hasWave) state.status = "won";
    else {
      if (!bonus) state.remaining--;
      if (state.remaining === 0 || clear) {
        state.offset += rowHeight;
        if (hasWave) {
          state.roof--;
          state.cells.push(
            ...parseRow(state.definition.waves[state.wave++], state.roof),
          );
        }
        state.remaining = state.interval;
      }
      if (
        state.cells.some(
          (cell) => center(cell, state.offset).y + radius >= danger,
        )
      )
        state.status = "lost";
      if (state.status === "playing") reload(state, random);
    }
    return { popped, fallen, offset, bonus };
  }
  return {
    width,
    height,
    radius,
    danger,
    launcher,
    top,
    maxAngle,
    center,
    create,
    rowHeight,
    levelCount,
    newCampaign,
    restoreCampaign,
    createLevel,
    swap,
    trace,
    settle,
  };
})();
