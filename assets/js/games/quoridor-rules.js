"use strict";

WorkTimeApp.games.createQuoridorRules = function () {
  // Cells are row-major 0..80; each of the 64 intersections has two wall slots.
  const size = 9,
    cells = 81,
    anchors = 64;
  const directions = [-9, 1, 9, -1];
  const row = (cell) => Math.floor(cell / size);
  const index = (side) => (side === 1 ? 0 : 1);
  const goal = (side) => (side === 1 ? 0 : 8);
  const wall = (anchor, vertical) => cells + anchor + (vertical ? anchors : 0);
  const anchorOf = (action) => (action - cells) % anchors;
  const vertical = (action) => action >= cells + anchors;
  const base = Array.from(
    { length: cells },
    (_, i) =>
      (row(i) > 0 ? 1 : 0) |
      (i % size < 8 ? 2 : 0) |
      (row(i) < 8 ? 4 : 0) |
      (i % size > 0 ? 8 : 0),
  );
  function create() {
    return {
      pawns: [76, 4],
      stock: [10, 10],
      walls: [],
      wallOwners: {},
      links: base.slice(),
      path: [],
      turn: 1,
      status: "playing",
      winner: 0,
    };
  }
  function steps(state) {
    if (state.status !== "playing") return [];
    const me = state.pawns[index(state.turn)],
      other = state.pawns[index(-state.turn)];
    const moves = [];
    for (let dir = 0; dir < 4; dir++) {
      if (!(state.links[me] & (1 << dir))) continue;
      const next = me + directions[dir];
      if (next !== other) moves.push(next);
      else if (state.links[next] & (1 << dir))
        moves.push(next + directions[dir]);
      else
        for (const side of [(dir + 1) % 4, (dir + 3) % 4]) {
          if (state.links[next] & (1 << side))
            moves.push(next + directions[side]);
        }
    }
    return moves;
  }
  // Breadth-first search ignores the mobile opponent when checking wall legality.
  function route(state, side) {
    const start = state.pawns[index(side)],
      queue = [start],
      parent = new Int8Array(cells).fill(-1);
    parent[start] = start;
    for (let head = 0; head < queue.length; head++) {
      let cell = queue[head];
      if (row(cell) === goal(side)) {
        const path = [cell];
        while (cell !== start) {
          cell = parent[cell];
          path.push(cell);
        }
        return path.reverse();
      }
      for (let dir = 0; dir < 4; dir++) {
        if (!(state.links[cell] & (1 << dir))) continue;
        const next = cell + directions[dir];
        if (parent[next] !== -1) continue;
        parent[next] = cell;
        queue.push(next);
      }
    }
    return [];
  }
  function projectWall(state, action) {
    if (
      !Number.isInteger(action) ||
      action < cells ||
      action >= cells + 2 * anchors ||
      state.status !== "playing" ||
      !state.stock[index(state.turn)]
    )
      return null;
    const anchor = anchorOf(action),
      upright = vertical(action);
    if (state.walls.includes(wall(anchor, !upright))) return null;
    const topLeft = Math.floor(anchor / 8) * size + (anchor % 8);
    const dir = upright ? 1 : 2,
      link = 1 << dir;
    const pair = [topLeft, topLeft + (upright ? size : 1)];
    if (pair.some((cell) => !(state.links[cell] & link))) return null;
    const links = state.links.slice();
    for (const cell of pair) {
      links[cell] &= ~link;
      links[cell + directions[dir]] &= ~(1 << ((dir + 2) % 4));
    }
    return { ...state, links };
  }
  function preview(state, action) {
    const candidate = projectWall(state, action);
    return candidate &&
      route(candidate, 1).length &&
      route(candidate, -1).length
      ? candidate
      : null;
  }
  function advance(state, action) {
    const player = index(state.turn);
    if (action >= cells) {
      const candidate = preview(state, action);
      if (!candidate) return null;
      const stock = state.stock.slice();
      stock[player]--;
      return {
        ...candidate,
        stock,
        walls: [...state.walls, action],
        wallOwners: { ...state.wallOwners, [action]: state.turn },
        turn: -state.turn,
      };
    }
    if (!steps(state).includes(action)) return null;
    const pawns = state.pawns.slice();
    pawns[player] = action;
    const won = row(action) === goal(state.turn);
    return {
      ...state,
      pawns,
      turn: won ? state.turn : -state.turn,
      winner: won ? state.turn : 0,
      status: won ? "won" : "playing",
    };
  }
  function move(state, action) {
    const next = advance(state, action);
    return next && { ...next, path: [...state.path, action] };
  }
  function replay(path) {
    if (!Array.isArray(path)) return null;
    let state = create();
    for (const action of path) {
      state = advance(state, action);
      if (!state) return null;
    }
    return { ...state, path: path.slice() };
  }
  function restoreMatch(config) {
    if (
      !config ||
      !["ai", "local"].includes(config.mode) ||
      !["easy", "normal", "hard"].includes(config.difficulty) ||
      ![1, -1].includes(config.human)
    )
      return null;
    return replay(config.path);
  }
  return {
    create,
    steps,
    index,
    wall,
    vertical,
    anchorOf,
    projectWall,
    preview,
    route,
    advance,
    move,
    replay,
    restoreMatch,
  };
};
WorkTimeApp.games.quoridorRules = WorkTimeApp.games.createQuoridorRules();
