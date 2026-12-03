"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const directory = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const read = (file) => fs.readFileSync(path.join(directory, file), "utf8");
const copy = (value) => JSON.parse(JSON.stringify(value));
const context = { WorkTimeApp: { games: {} } };
vm.runInNewContext(read("assets/js/games/tetris-rules.js"), context);
vm.runInNewContext(read("assets/js/games/tetris-ai.js"), context);
const rules = context.WorkTimeApp.games.tetrisRules;
const ai = context.WorkTimeApp.games.tetrisAI;
const random = () => 0.41;
const fresh = () => rules.create(random);
const drop = (s) => rules.act(s, "hard", random);
const snapshot = (s) => ({ version: 1, state: s, best: s.score });
function decide(state, depth) {
  const iterator = ai.search(state, depth);
  let step;
  do step = iterator.next();
  while (!step.done);
  return Array.from(step.value);
}
function playDecision(state, moves, rng = random) {
  let piece = state.piece;
  for (const move of moves.slice(0, -1)) {
    piece = rules.shifted(state.board, piece, move);
    assert.ok(piece, "Reachable input");
    assert.ok(rules.act(state, move, rng));
    assert.deepEqual(state.piece, piece);
  }
  assert.equal(moves.at(-1), "hard");
  const predicted = rules.place(state.board, rules.landing(state));
  assert.ok(
    rules.act(state, "hard", rng, (event) => {
      assert.deepEqual(event.rows, predicted.rows);
      assert.deepEqual(event.landed, predicted.landed);
    }),
  );
  assert.deepEqual(state.board, predicted.board);
}
{
  const state = fresh();
  state.piece = rules.spawnPiece("O");
  state.queue = ["I", "S", "T", "J", "Z"];
  for (const row of state.board.slice(-4)) {
    row.fill("J");
    row[9] = null;
  }
  for (const row of state.board.slice(-4, -2)) row[0] = row[1] = null;
  const before = copy(state);
  const moves = decide(state);
  assert.deepEqual(copy(state), before);
  state.queue.splice(3, 2, "O", "I");
  assert.deepEqual(
    decide(state),
    moves,
    "Hidden bag cannot affect the decision",
  );
  playDecision(state, moves);
  assert.equal(state.board.at(-4)[0], "O");
  assert.equal(state.board.at(-1)[9], null);
  playDecision(state, decide(state));
  assert.equal(state.lines, 4, "Save the well for the visible I");
}
{
  const state = fresh();
  state.piece = { type: "I", x: -2, y: 8, turn: 1 };
  state.board.at(-1).fill("Z", 4);
  playDecision(state, decide(state));
  assert.equal(
    state.lines,
    1,
    "Rotate from a wall and fill the gap without holes",
  );
  assert.ok(state.board.flat().every((cell) => !cell));
  state.piece = rules.spawnPiece("I");
  for (const row of state.board.slice(-15)) {
    row.fill("L");
    row[0] = null;
  }
  playDecision(state, decide(state));
  assert.equal(state.lines, 5, "Immediately lower a dangerous stack");
}

// Identical seven-bags and piece budgets make the one- and four-ply runs comparable.
for (const depth of [1, 4]) {
  let pieces = 0,
    lines = 0;
  const costs = [];
  for (const seed of [47, 97]) {
    let value = seed;
    const rng = () =>
      (value = (Math.imul(1664525, value) + 1013904223) >>> 0) / 2 ** 32;
    const state = rules.create(rng);
    for (let turn = 0; turn < 64 && state.status === "playing"; turn++) {
      const start = performance.now();
      const moves = decide(state, depth);
      costs.push(performance.now() - start);
      playDecision(state, moves, rng);
      pieces++;
    }
    lines += state.lines;
  }
  if (depth === 4) {
    assert.equal(pieces, 128);
    assert.ok(lines >= 32);
  }
  costs.sort((a, b) => a - b);
  console.log(
    depth +
      "-ply: " +
      pieces +
      "/128 pieces, " +
      lines +
      " lines, p95 " +
      costs[Math.floor(costs.length * 0.95)].toFixed(1) +
      " ms per decision (unsliced CPU benchmark).",
  );
}
{
  const s = fresh(),
    pieces = [];
  for (let i = 0; i < 28; i++) {
    pieces.push(s.piece.type);
    const preview = copy(s.queue.slice(0, 3));
    for (const row of s.board) row.fill(null);
    drop(s);
    assert.deepEqual([s.piece.type, ...s.queue.slice(0, 2)], preview);
  }
  for (let i = 0; i < 28; i += 7)
    assert.equal(new Set(pieces.slice(i, i + 7)).size, 7);
}
{
  const s = fresh(),
    type = s.piece.type;
  const legacy = copy(snapshot(s));
  legacy.state.hold = "T";
  legacy.state.held = true;
  assert.deepEqual(copy(rules.restore(legacy)), copy(snapshot(s)));
  assert.equal(rules.act(s, "hold"), false);
  const ghost = rules.landing(s),
    expected = rules.cells(ghost);
  const distance = ghost.y - s.piece.y;
  const locks = [];
  rules.act(s, "hard", random, (event) => locks.push(copy(event)));
  assert.deepEqual(locks, [
    { type, landed: copy(expected), rows: [], dropDistance: distance },
  ]);
  assert.equal(s.score, 2 * distance);
  for (const [x, y] of expected) assert.equal(s.board[y][x], type);
  assert.deepEqual(copy(rules.restore(snapshot(s))), copy(snapshot(s)));
}
{
  const s = fresh();
  for (const type of rules.types) {
    s.piece = { type, x: 3, y: 6, turn: 0 };
    for (let i = 0; i < 4; i++) rules.act(s, "cw");
    assert.deepEqual(copy(s.piece), { type, x: 3, y: 6, turn: 0 });
  }
  s.piece = { type: "T", turn: 1, x: -1, y: 7 };
  assert.ok(rules.act(s, "ccw"));
  assert.deepEqual(copy(s.piece), { type: "T", turn: 0, x: 0, y: 7 });
  s.piece = { type: "I", turn: 1, x: -2, y: 7 };
  assert.ok(rules.act(s, "ccw"));
  assert.equal(s.piece.x, 0);
  assert.equal(rules.act(s, "left"), false);
  s.piece = { type: "T", turn: 0, x: 4, y: rules.height - 2 };
  assert.ok(rules.act(s, "cw"));
  assert.equal(s.piece.y, rules.height - 3);
}
for (let n = 1; n <= 4; n++) {
  const s = fresh();
  s.lines = 19;
  s.piece = { type: "I", turn: 1, x: 2, y: rules.height - 4 };
  for (const row of s.board.slice(-n)) {
    row.fill("J");
    row[4] = null;
  }
  drop(s);
  assert.equal(s.lines, 19 + n);
  assert.equal(s.score, [0, 100, 300, 500, 800][n] * 2);
  assert.equal(rules.level(s), 3);
  assert.ok(rules.gravity(s) < rules.gravity(fresh()));
  assert.equal(s.board.flat().filter(Boolean).length, 4 - n);
}
{
  const s = fresh();
  const y = s.piece.y;
  rules.advance(s, 849);
  assert.equal(s.piece.y, y);
  rules.advance(s, 1);
  assert.equal(s.piece.y, y + 1);
  assert.ok(rules.act(s, "soft"));
  assert.equal(s.score, 1);
  s.piece = rules.landing(s);
  const locks = [];
  const onLock = (event) => locks.push(event);
  rules.advance(s, 499, random, onLock);
  assert.equal(locks.length, 0);
  assert.equal(s.board.flat().filter(Boolean).length, 0);
  rules.advance(s, 1, random, onLock);
  assert.equal(locks.length, 1);
  assert.equal(locks[0].dropDistance, 0);
  assert.equal(s.board.flat().filter(Boolean).length, 4);
  const saved = copy(snapshot(s));
  const restored = rules.restore(saved);
  for (const game of [s, restored.state]) {
    for (let i = 0; i < 6; i++) {
      rules.advance(game, 100, random);
      drop(game);
    }
  }
  assert.deepEqual(copy(s), copy(restored.state));
  for (const bad of [
    null,
    {},
    { ...saved, version: 2 },
    { ...saved, state: { ...saved.state, queue: ["?"] } },
  ])
    assert.equal(rules.restore(bad), null);
}
{
  const s = fresh();
  s.piece = rules.landing(s);
  s.queue[0] = "O";
  s.board[rules.hidden][4] = "L";
  drop(s);
  assert.equal(s.status, "over");
  assert.ok(rules.restore(snapshot(s)));
  assert.equal(rules.act(s, "hold"), false);
  assert.equal(rules.advance(s, 2000), false);
}

// Mount the shipped game controller with a deterministic clock and in-memory archive.
const f = fixture();
const storage = new Map();
const key = "worktime.games.tetris.v1";
let now = 0,
  rejectWrite = false,
  activate,
  restartOptions,
  demoOptions,
  helpOptions,
  entry;
Object.assign(f.context, {
  performance: { now: () => now },
  setTimeout: f.window.setTimeout,
  clearTimeout: f.window.clearTimeout,
});
f.Node.prototype.replaceChildren = function (...nodes) {
  for (const child of [...this.children]) child.remove();
  this.append(...nodes);
};
f.Node.prototype.setPointerCapture = function (id) {
  this.pointerId = id;
};
f.Node.prototype.hasPointerCapture = function (id) {
  return this.pointerId === id;
};
f.Node.prototype.releasePointerCapture = function () {
  this.pointerId = null;
};
f.window.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem(k, v) {
    if (rejectWrite) throw Error("Storage is full");
    storage.set(k, v);
  },
  removeItem: (k) => storage.delete(k),
};
f.window.navigator = {};
f.app.services = {};
vm.runInContext(read("assets/js/services/game-archive.js"), f.context);
Object.assign(f.app.ui, {
  native: { createElement: f.document.createElement, setGroup() {} },
  mountSessionCover(_el, _id, _signal, callback) {
    activate = callback;
    return { display() {}, focus() {} };
  },
});
f.app.games = {
  tetrisRules: rules,
  tetrisAI: ai,
  register: (value) => {
    entry = value;
  },
  createIcon: () => new f.Node("svg"),
  setIcon() {},
  paintCounter: (el, v) => {
    el.textContent = String(v);
  },
  createPauseCover: () => Object.assign(() => {}, { reset() {} }),
  createRestartPrompt: (opts) => {
    if (opts.labels) demoOptions = opts;
    else restartOptions = opts;
    return { open: opts.onOpen, isOpen: () => false };
  },
  createHelp: (opts) => {
    helpOptions = opts;
    return { isOpen: () => false, refresh() {} };
  },
};
vm.runInContext(read("assets/js/games/tetris.js"), f.context);
function mount() {
  const abort = new AbortController();
  const game = entry.create({ container: f.root, signal: abort.signal });
  const root = f.root.querySelector(".game-tetris"),
    board = root.querySelector(".tetris-board");
  return {
    game,
    root,
    board,
    pause: () =>
      root
        .querySelectorAll("button")
        .find((el) => el.dataset.tetrisAction === "pause")
        .dispatchEvent({ type: "click" }),
    pointer: (type, props = {}) =>
      board.dispatchEvent({
        type,
        button: 0,
        pointerId: 1,
        pointerType: "mouse",
        clientX: 30,
        clientY: 40,
        ...props,
      }),
    press: (code, repeat = false) =>
      root.dispatchEvent({ type: "keydown", code, repeat, target: board }),
    release: (code) =>
      root.dispatchEvent({ type: "keyup", code, target: board }),
    dispose() {
      abort.abort();
      game.dispose();
    },
  };
}
function advance(ms) {
  for (let elapsed = 0; elapsed < ms; elapsed++) {
    now++;
    f.advance(1);
    const frames = [...f.frames.values()];
    f.frames.clear();
    frames.forEach((fn) => fn(now));
  }
}
const saved = () => JSON.parse(storage.get(key));
let view = mount();
assert.equal(view.root.dataset.status, "ready");
activate();
const initial = saved().state;
assert.equal(view.root.querySelectorAll(".tetris-grid > span").length, 200);
for (const key of ["Space", "KeyX", "KeyZ", "KeyC", "KeyP"]) view.press(key);
assert.equal(view.root.dataset.paused, "false");
assert.deepEqual(saved().state, initial);
assert.equal(view.root.querySelector(".tetris-pad"), null);
assert.equal(view.root.querySelectorAll(".tetris-slot").length, 3);
const sidebar = view.root.querySelector(".tetris-sidebar");
assert.ok(sidebar.children[0].classList.contains("tetris-hud"));
assert.ok(sidebar.children[1].classList.contains("tetris-controls"));
const preview = initial.queue.slice(0, 3);
view.pointer("pointerdown");
advance(400);
view.pointer("pointerup");
view.pause();
const paused = saved();
assert.ok(paused.state.score >= 3);
assert.equal(f.frames.size, 0);
advance(5000);
view.press("Space");
assert.deepEqual(saved(), paused);
view.dispose();
view = mount();
assert.equal(view.root.dataset.paused, "true");
assert.equal(f.frames.size, 0);
assert.deepEqual(
  view.root.querySelectorAll(".tetris-slot").map((el) => el.dataset.piece),
  preview,
);
view.pause();
advance(900);
view.game.pause();
assert.ok(saved().state.piece.y > paused.state.piece.y);
view.game.resume();
assert.equal(f.frames.size, 0);
view.pause();
view.press("KeyS");
advance(1500);
view.release("KeyS");
view.pause();
assert.equal(saved().state.piece.type, preview[0]);
const best = saved().best;
restartOptions.onOpen();
restartOptions.onConfirm();
assert.equal(saved().state.score, 0);
assert.equal(saved().best, best);
view.dispose();
assert.equal(f.frames.size, 0);
assert.equal(f.timers.size, 0);

function resumePosition(s) {
  storage.set(key, JSON.stringify(snapshot(s)));
  const session = mount();
  session.pause();
  return session;
}
function livePosition(session) {
  const occupied = session.root
    .querySelectorAll(".tetris-grid > span")
    .map((tile, index) =>
      tile.dataset.piece && !tile.classList.contains("is-ghost") ? index : -1,
    )
    .filter((index) => index >= 0);
  const first = Math.min(...occupied);
  return [first % rules.width, Math.floor(first / rules.width)];
}
{
  const s = fresh();
  s.piece = { type: "O", x: 4, y: rules.hidden, turn: 0 };
  const v = resumePosition(s);
  const position = (x, y) => assert.deepEqual(livePosition(v), [x, y]);
  v.press("ArrowLeft");
  v.press("ArrowLeft", true);
  position(3, 0);
  advance(149);
  position(3, 0);
  advance(1);
  position(2, 0);
  advance(45);
  position(1, 0);
  v.press("ArrowRight");
  position(2, 0);
  v.press("KeyS");
  position(2, 1);
  advance(150);
  position(3, 4);
  v.release("ArrowRight");
  v.release("ArrowLeft");
  v.release("KeyS");
  position(2, 4);
  v.press("KeyD");
  v.release("KeyD");
  position(3, 4);
  v.press("KeyA");
  v.release("KeyA");
  position(2, 4);
  v.pointer("pointerdown");
  advance(100);
  v.pointer("pointerup");
  position(1, 4);
  v.pointer("pointerdown", { clientX: 240 });
  v.pointer("pointerup", { clientX: 240 });
  position(0, 4);
  v.pointer("pointerdown", { button: 2 });
  position(1, 4);
  v.pointer("pointerdown", { pointerType: "touch", clientX: 240 });
  v.pointer("pointerup", { pointerType: "touch", clientX: 240 });
  position(2, 4);
  v.pointer("pointerdown");
  advance(199);
  position(2, 4);
  advance(1);
  position(2, 5);
  advance(45);
  position(2, 6);
  v.pointer("pointerup");
  advance(50);
  position(2, 6);
  v.pointer("pointerdown");
  v.pointer("pointercancel");
  advance(220);
  position(2, 6);
  v.pointer("pointerdown");
  v.pause();
  advance(250);
  assert.equal(f.timers.size, 0);
  v.pause();
  position(2, 6);
  v.pointer("pointerdown");
  advance(200);
  v.pointer("pointermove", { button: 2, buttons: 3 });
  position(3, 7);
  v.pointer("pointermove", { button: 0, buttons: 2 });
  v.pointer("pointerup", { button: 2, buttons: 0 });
  advance(100);
  position(3, 7);
  v.dispose();
}
{
  const s = fresh();
  s.piece = { type: "T", turn: 0, x: 3, y: rules.hidden };
  const v = resumePosition(s);
  v.press("KeyW");
  v.press("ArrowUp");
  v.pointer("wheel", { deltaY: -100 });
  v.pause();
  assert.equal(saved().state.piece.turn, 3);
  v.pause();
  v.pointer("wheel", { deltaY: 100 });
  v.pointer("wheel", { deltaY: -100, ctrlKey: true });
  v.pause();
  assert.equal(saved().state.piece.turn, 2);
  v.pause();
  v.pointer("pointerdown", { pointerType: "touch" });
  v.pointer("pointermove", { pointerType: "touch", clientY: 10 });
  v.pointer("pointerup", { pointerType: "touch", clientY: 10 });
  v.pause();
  assert.equal(saved().state.piece.turn, 3);
  assert.equal(saved().state.piece.x, 3);
  v.dispose();
}
for (const rows of [[21], [18, 20], [19, 20, 21], [18, 19, 20, 21]]) {
  const s = fresh();
  s.piece = { type: "I", turn: 1, x: 2, y: rules.hidden };
  s.board[16][1] = "S";
  s.board[1][0] = "Z";
  for (const y of rows) {
    s.board[y].fill("L");
    s.board[y][4] = null;
  }
  s.queue[0] = "T";
  s.piece = rules.landing(s);
  const v = resumePosition(s);
  const effects = v.root.querySelector(".tetris-effects");
  advance(99);
  assert.equal(effects.children.length, 0);
  advance(1);
  const sweeps = effects.querySelectorAll(".tetris-sweep");
  assert.deepEqual(
    sweeps.map((el) => el.style.gridRow).sort(),
    rows.map((y) => y - rules.hidden + 1 + " / span 1").sort(),
  );
  for (const sweep of sweeps) {
    assert.equal(sweep.dataset.lines, String(rows.length));
    for (const [x, cell] of sweep.children.entries())
      assert.equal(
        cell.style.getPropertyValue("--ripple-delay"),
        20 + (9 - x) * 16 + "ms",
      );
    assert.equal(sweep.children.length, rules.width);
    assert.equal(sweep.children[4].dataset.piece, "I");
    assert.equal(sweep.children[5].dataset.piece, "L");
  }
  const falling = effects.querySelectorAll(".tetris-fall");
  const moving = falling.find((row) =>
    row.children.some((cell) => cell.dataset.piece === "S"),
  );
  const destination = 16 + rows.length;
  assert.equal(
    moving.style.gridRow,
    destination - rules.hidden + 1 + " / span 1",
  );
  assert.equal(
    moving.style.getPropertyValue("--fall-from"),
    -100 * rows.length + "%",
  );
  const tile = v.root.querySelectorAll(".tetris-grid > span")[
    (destination - rules.hidden) * rules.width + 1
  ];
  assert.ok(tile.classList.contains("is-falling"));
  const hiddenRow = falling.find((row) =>
    row.children.some((cell) => cell.dataset.piece === "Z"),
  );
  assert.equal(hiddenRow.style.gridRow, rows.length + " / span 1");
  assert.equal(effects.children.length, sweeps.length + falling.length);
  assert.equal(effects.querySelectorAll(".tetris-impact").length, 0);
  const trails = effects.querySelectorAll(".tetris-trail");
  assert.equal(trails.length, 0);
  const landed = saved();
  v.press("ArrowLeft");
  v.release("ArrowLeft");
  assert.equal(effects.querySelectorAll(".tetris-sweep").length, rows.length);
  effects.dispatchEvent({
    type: "animationend",
    target: sweeps[0].children[0],
  });
  effects.dispatchEvent({
    type: "animationend",
    pseudoElement: "::after",
    target: sweeps[0],
  });
  assert.equal(effects.querySelectorAll(".tetris-sweep").length, rows.length);
  effects.dispatchEvent({ type: "animationend", target: moving });
  assert.ok(!tile.classList.contains("is-falling"));
  effects.dispatchEvent({ type: "animationend", target: sweeps[0] });
  assert.equal(
    effects.querySelectorAll(".tetris-sweep").length,
    rows.length - 1,
  );
  v.game.pause();
  assert.equal(saved().state.piece.x, landed.state.piece.x - 1);
  assert.equal(effects.children.length, 0);
  assert.equal(v.root.querySelectorAll(".is-falling").length, 0);
  v.dispose();
}
for (const alreadyGrounded of [false, true]) {
  const s = fresh();
  s.piece = {
    type: "O",
    turn: 0,
    x: 0,
    y: rules.height - (alreadyGrounded ? 2 : 3),
  };
  s.board.at(-1).fill("T", 2);
  const v = resumePosition(s);
  v.press("ArrowDown");
  v.release("ArrowDown");
  const sweep = v.root.querySelector(".tetris-sweep");
  assert.ok(
    sweep,
    "Soft drop clears in the input event, before the next clock tick",
  );
  assert.equal(
    sweep.children[9].style.getPropertyValue("--ripple-delay"),
    "20ms",
  );
  assert.equal(saved().state.lines, 1);
  assert.equal(saved().state.score, alreadyGrounded ? 100 : 101);
  assert.equal(saved().state.piece.type, s.queue[0]);
  v.dispose();
}
for (const method of ["gravity", "grounded-key", "key", "mouse"]) {
  const s = fresh();
  s.piece = rules.landing(s);
  const accelerated = method === "key" || method === "mouse";
  if (accelerated) s.piece.y -= 2;
  else if (method === "gravity") s.piece.y--;
  const v = resumePosition(s);
  if (method === "mouse") {
    v.pointer("pointerdown");
    advance(200);
  } else if (method === "gravity") {
    advance(rules.gravity(s));
  } else {
    v.press("ArrowDown");
  }
  const effects = v.root.querySelector(".tetris-effects");
  const grid = v.root.querySelector(".tetris-grid");
  if (accelerated) {
    advance(44);
    assert.equal(
      grid.querySelectorAll(".tetris-impact").length,
      0,
      "Still above the floor",
    );
    advance(1);
  }
  const impacts = grid.querySelectorAll(".tetris-impact");
  assert.equal(
    impacts.length,
    accelerated ? 4 : 0,
    "Immediately on contact: " + method,
  );
  assert.equal(
    effects.children.length,
    0,
    "No duplicate painted landing cells",
  );
  for (const tile of impacts) {
    grid.dispatchEvent({
      type: "animationend",
      animationName: "tetris-impact",
      target: tile,
    });
    assert.equal(tile.dataset.piece, s.piece.type);
    assert.ok(!tile.classList.contains("tetris-impact"));
  }
  advance(250);
  assert.equal(
    grid.querySelectorAll(".tetris-impact").length,
    0,
    "Holding does not retrigger",
  );
  if (method === "mouse") v.pointer("pointerup");
  else if (method !== "gravity") v.release("ArrowDown");
  assert.equal(
    grid.querySelectorAll(".tetris-impact").length,
    0,
    "Release does not retrigger",
  );
  advance(250);
  assert.equal(
    grid.querySelectorAll(".tetris-impact").length,
    0,
    "Lock does not retrigger",
  );
  restartOptions.onOpen();
  restartOptions.onConfirm();
  assert.equal(effects.children.length, 0);
  v.dispose();
}
{
  // Moving off a ledge gives gravity a fresh landing after the initial soft drop.
  const s = fresh();
  s.piece = { type: "O", x: 3, y: 14, turn: 0 };
  s.board[17][3] = "I";
  const contacts = [];
  rules.act(s, "soft", random, undefined, (cells) => contacts.push(cells));
  assert.equal(contacts.length, 1);
  rules.act(s, "right");
  const locks = [];
  rules.advance(s, 5000, random, (event) => locks.push(event));
  assert.equal(locks.length, 1);
  assert.equal(locks[0].dropDistance, 0);
}
{
  const s = fresh();
  s.piece = rules.landing(s);
  s.queue[0] = "O";
  s.board[rules.hidden][4] = "L";
  const v = resumePosition(s);
  v.press("ArrowDown");
  advance(500);
  assert.equal(v.root.dataset.status, "over");
  assert.equal(v.root.querySelector(".tetris-effects").children.length, 0);
  assert.equal(f.timers.size, 0);
  v.dispose();
}
assert.equal(f.frames.size, 0);
assert.equal(f.timers.size, 0);
const css = require("postcss").parse(read("assets/css/tetris.css"));
{
  // A nearly complete row gives the demo a deterministic first lock and visible sweep.
  function createDemo() {
    const state = fresh();
    state.score = 100000;
    state.board.at(-1).fill("J", 4);
    state.piece = rules.spawnPiece("I");
    return state;
  }
  f.app.games.tetrisRules = { ...rules, create: createDemo };
  for (const fromReady of [false, true]) {
    storage.clear();
    const manual = fromReady ? null : copy(snapshot(fresh()));
    if (manual) storage.set(key, JSON.stringify(manual));
    let session = mount();
    function toggleDemo() {
      const button = session.root.querySelector(".tetris-ai");
      button.dispatchEvent({ type: "click" });
      demoOptions.onConfirm();
    }
    toggleDemo();
    assert.equal(session.root.dataset.demo, "true");
    const position = livePosition(session);
    session.press("ArrowLeft");
    session.pointer("wheel", { deltaY: 1 });
    assert.deepEqual(livePosition(session), position);
    f.window.dispatchEvent({ type: "blur" });
    session.root.dispatchEvent({
      type: "focusout",
      relatedTarget: f.workspace,
    });
    helpOptions.onChange(true);
    helpOptions.onChange(false);
    restartOptions.onOpen();
    demoOptions.onOpen();
    assert.equal(session.root.dataset.paused, "false");
    assert.equal(f.frames.size, 1);
    session.pause();
    function setHidden(hidden) {
      f.document.hidden = hidden;
      if (hidden) session.game.pause();
      else session.game.resume();
      f.document.dispatchEvent({ type: "visibilitychange" });
    }
    setHidden(true);
    advance(100);
    setHidden(false);
    assert.equal(f.frames.size, 0);
    assert.equal(f.timers.size, 0);
    assert.equal(session.root.dataset.paused, "true");
    session.pause();
    setHidden(true);
    assert.equal(f.frames.size, 0);
    for (
      let i = 0;
      i < 2000 && !session.root.querySelector(".tetris-sweep");
      i++
    )
      advance(1);
    assert.ok(
      session.root.querySelector(".tetris-sweep"),
      "The demo clears a line in the background",
    );
    setHidden(false);
    assert.equal(session.root.dataset.paused, "false");
    assert.equal(f.frames.size, 1);
    assert.equal(f.timers.size, 0);
    const appearance = () =>
      session.root
        .querySelectorAll(".tetris-grid > span")
        .map((tile) => [
          tile.dataset.piece,
          tile.classList.contains("is-ghost"),
        ]);
    const afterClear = appearance();
    advance(299);
    assert.deepEqual(
      appearance(),
      afterClear,
      "Let the right-to-left sweep finish",
    );
    const sweep = session.root.querySelector(".tetris-sweep");
    // This fixture delivers animationend explicitly. A subsequent lock must not
    // recolor or tear down an earlier effect before that event arrives.
    for (
      let i = 0;
      i < 2000 && !session.root.querySelector(".tetris-impact");
      i++
    )
      advance(1);
    assert.ok(
      session.root.querySelector(".tetris-impact"),
      "AI hard drop bounces",
    );
    assert.equal(session.root.querySelector(".tetris-sweep"), sweep);
    assert.equal(sweep.dataset.piece, "I");
    session.root
      .querySelector(".tetris-effects")
      .dispatchEvent({ type: "animationend", target: sweep });
    assert.equal(session.root.querySelector(".tetris-sweep"), null);
    assert.ok(saved().aiBest >= 100);
    assert.equal(
      saved().achievements,
      undefined,
      "AI scores cannot earn trophies",
    );
    assert.deepEqual(saved().state, manual?.state ?? null);
    assert.equal(saved().best, manual?.best ?? 0);
    restartOptions.onOpen();
    restartOptions.onConfirm();
    assert.equal(session.root.dataset.demo, "true");
    assert.equal(
      session.root.querySelector(".tetris-hud").children[0].children[1]
        .textContent,
      "100000",
    );
    toggleDemo();
    assert.equal(session.root.dataset.demo, "false");
    assert.equal(session.root.dataset.status, fromReady ? "ready" : "playing");
    assert.equal(session.root.dataset.paused, String(!fromReady));
    toggleDemo();
    advance(1000);
    session.dispose();
    session = mount();
    assert.equal(session.root.dataset.demo, "false");
    assert.equal(session.root.dataset.status, fromReady ? "ready" : "playing");
    assert.equal(session.root.dataset.paused, String(!fromReady));
    assert.deepEqual(saved().state, manual?.state ?? null);
    assert.ok(saved().aiBest >= 100);
    session.dispose();
    assert.equal(f.frames.size, 0);
    assert.equal(f.timers.size, 0);
  }
  f.app.games.tetrisRules = rules;
}
{
  const archive = f.app.services.gameArchive;
  const tiers = ["bronze", "silver", "gold"];
  const thresholds = [10000, 30000, 100000];
  assert.deepEqual(
    copy(archive.achievements("game-tetris").map(({ target }) => target)),
    thresholds,
  );
  for (const [index, target] of thresholds.entries()) {
    storage.clear();
    const state = fresh();
    state.score = target - 1;
    const session = resumePosition(state);
    assert.deepEqual(
      saved().achievements ?? [],
      tiers.slice(0, index),
      "Scores below the threshold cannot unlock the next trophy",
    );
    session.press("ArrowDown");
    session.release("ArrowDown");
    assert.equal(saved().state.score, target);
    assert.deepEqual(saved().achievements, tiers.slice(0, index + 1));
    const backup = archive.snapshot();
    assert.deepEqual(
      copy(archive.validate(backup).games["game-tetris"].achievements),
      tiers.slice(0, index + 1),
      "Archive round trips preserve trophies",
    );
    session.dispose();
    const reopened = mount();
    assert.equal(
      reopened.root.querySelector(".tetris-achievement").textContent,
      "",
    );
    reopened.dispose();
    assert.equal(f.timers.size, 0);
  }
  storage.clear();
  storage.set(key, JSON.stringify({ ...snapshot(fresh()), best: 100000 }));
  const legacy = mount();
  assert.deepEqual(
    saved().achievements,
    tiers,
    "Legacy manual best unlocks all reached tiers",
  );
  assert.ok(legacy.root.querySelector(".tetris-achievement").textContent);
  f.document.dispatchEvent({ type: "worktime:languagechange" });
  restartOptions.onOpen();
  restartOptions.onConfirm();
  assert.equal(saved().state.score, 0);
  assert.deepEqual(saved().achievements, tiers, "Restart preserves trophies");
  archive.session().setItem(key, JSON.stringify(snapshot(fresh())));
  assert.deepEqual(
    saved().achievements,
    tiers,
    "A stale writer cannot erase trophies",
  );
  legacy.dispose();
  assert.equal(f.timers.size, 0);
  storage.clear();
  const state = fresh();
  state.score = 9999;
  const retry = resumePosition(state);
  rejectWrite = true;
  retry.press("ArrowDown");
  retry.release("ArrowDown");
  assert.equal(saved().achievements, undefined);
  assert.equal(retry.root.querySelector(".tetris-achievement").textContent, "");
  rejectWrite = false;
  restartOptions.onOpen();
  restartOptions.onConfirm();
  assert.equal(saved().state.score, 0);
  assert.deepEqual(
    saved().achievements,
    ["bronze"],
    "Failed writes retain the earned trophy across restart",
  );
  retry.dispose();
  assert.equal(f.timers.size, 0);
  console.log(
    "Tetris trophies: score boundaries, cumulative unlocks, manual legacy best, AI exclusion, restart, archive round trips, stale writes and failed-write retries passed.",
  );
}
function style(selector, property) {
  const rule = css.nodes.find((node) => node.selector === selector);
  return rule?.nodes.find((node) => node.prop === property)?.value;
}
assert.match(
  style(".tetris-layout", "grid-template"),
  /"preview board sidebar"/,
);
assert.equal(style(".tetris-layout", "align-items"), "start");
assert.equal(style(".tetris-board", "width"), "calc(10 * var(--cell))");
assert.equal(style(".tetris-slot", "width"), "calc(4 * var(--cell))");
assert.equal(style(".tetris-slot", "height"), "calc(2 * var(--cell))");
assert.equal(
  style(".tetris-shape", "--preview-cell"),
  "calc(var(--cell) * .7)",
);
assert.equal(
  style(".tetris-shape", "grid-auto-columns"),
  "var(--preview-cell)",
);
assert.equal(style(".tetris-shape", "grid-auto-rows"), "var(--preview-cell)");
const scoreLabel = require("postcss")
  .parse(read("assets/css/game-session.css"))
  .nodes.find((rule) => rule.selector === ".game-stat > span");
for (const prop of ["font-size", "color"])
  assert.equal(
    style(".tetris-card", prop),
    scoreLabel.nodes.find((decl) => decl.prop === prop).value,
  );
assert.equal(
  style(".tetris-controls", "grid-template-columns"),
  "repeat(3, minmax(0, 1fr))",
);
for (const [name, selector, duration] of [
  ["trail", ".tetris-trail", 100],
  ["impact", ".tetris-grid > .tetris-impact", 90],
  ["sweep", ".tetris-sweep", 300],
  ["ripple", ".tetris-sweep > .tetris-tile", 135],
  ["wave", ".tetris-sweep::after", 144],
  ["fall", ".tetris-fall", 145],
]) {
  const keyframes = "tetris-" + name;
  assert.ok(
    css.nodes.some(
      (rule) => rule.name === "keyframes" && rule.params === keyframes,
    ),
  );
  assert.ok(
    css.nodes.some(
      (rule) =>
        rule.selector === selector &&
        rule.nodes.some(
          (decl) =>
            decl.prop === "animation" &&
            decl.value.startsWith(keyframes + " " + duration + "ms"),
        ),
    ),
  );
}
if (process.argv.includes("--published")) {
  const app = { games: {}, data: {} };
  const runtime = vm.createContext({ WorkTimeApp: app, self: {} });
  const run = (file) =>
    vm.runInContext(read(file), runtime, { filename: file });
  run("assets/js/games/registry.js");
  run("assets/js/games/catalog.js");
  const game = app.games.get("game-tetris");
  assert.ok(game.lazy);
  assert.match(read("index.html"), /<symbol id="icon-game-tetris"/);
  run("offline-shell.js");
  const pack = runtime.self.WORKTIME_SHELL.apps.find(
    (item) => item.id === game.id,
  );
  const urls = new Set(pack.files.map((url) => url.split("?")[0]));
  assert.ok(game.rules.includes("assets/js/games/tetris-ai.js"));
  for (const file of [game.source, game.style, ...game.rules]) {
    assert.ok(urls.has(file), file);
    assert.ok(read(file).length);
  }
  const locales = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  for (const locale of locales) {
    const strings = "assets/js/locales/runtime/games/" + locale + ".js";
    assert.ok(urls.has(strings));
    run("assets/js/locales/runtime/" + locale + ".js");
    run(strings);
    const catalog = app.data.locales[locale];
    assert.equal(catalog["games.tetris.hold"], undefined);
    for (const letter of ["W", "A", "S", "D"])
      assert.ok(
        catalog["games.tetris.help"].includes(letter),
        locale + " control " + letter,
      );
    for (const key of [
      game.nameKey,
      game.descriptionKey,
      "games.tetris.help",
      "games.tetris.next",
      ...[
        "ai",
        "aiBest",
        "aiStop",
        "aiStart",
        "aiConfirmHint",
        "aiStopHint",
      ].map((key) => "games.puzzle." + key),
      "games.snake.resume",
    ])
      assert.ok(catalog[key]?.trim(), locale + " " + key);
  }
}
console.log(
  "Tetris controls, lock effects, AI playback, sweep timing, offline dependencies and isolated saves verified.",
);
