"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const games = {};
vm.runInNewContext(
  fs.readFileSync(path.join(root, "assets/js/games/breakout-rules.js"), "utf8"),
  { WorkTimeApp: { games } },
);
const r = games.breakoutRules;
const state = r.create();
r.move(state, -100);
assert.equal(state.x, state.paddleWidth / 2);
r.move(state, r.width + 100);
assert.equal(state.x, r.width - state.paddleWidth / 2);
r.launch(state);
assert.ok(state.vx < 0 && state.vy < 0);
Object.assign(state, { x: r.radius + 1, vx: -220, y: 250 });
r.advance(state, 0.02);
assert.ok(state.vx > 0 && state.x >= r.radius);
Object.assign(state, { x: 210, y: r.radius + 1, vy: -220 });
r.advance(state, 0.02);
assert.ok(state.vy > 0 && state.y >= r.radius);

for (const offset of [-30, 0, 30]) {
  Object.assign(state, {
    paddle: 210,
    x: 210 + offset,
    y: r.paddleY - r.radius - 1,
    vx: 0,
    vy: 240,
  });
  r.advance(state, 0.01);
  assert.ok(state.vy < 0);
  assert.equal(Math.sign(state.vx), Math.sign(offset));
}
for (const lives of [2, 1, 0]) {
  Object.assign(state, { x: 20, y: r.height + r.radius, vx: 0, vy: 240 });
  r.advance(state, 0.01);
  assert.equal(state.lives, lives);
  assert.equal(state.phase, lives ? "ready" : "lost");
  r.launch(state);
}
assert.equal(state.phase, "lost");

// Play each formation at typical and low frame rates using only paddle input.
for (const frameTime of [1 / 60, 1 / 20]) {
  const run = r.create();
  let hits = 0,
    total = 0;
  let seed = 42,
    offset = 0;
  for (let level = 1; level <= r.levels; level++) {
    assert.equal(run.level, level);
    total += run.bricks.length;
    r.launch(run);
    for (let frame = 0; frame < 180000 && run.phase === "playing"; frame++) {
      if (frame % 20 === 0) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        offset = (seed / 2 ** 32 - 0.5) * run.paddleWidth * 0.65;
      }
      r.move(run, run.x + offset);
      r.advance(run, frameTime, () => hits++);
    }
    assert.equal(run.phase, level === r.levels ? "won" : "cleared");
    assert.equal(hits, total);
    assert.equal(run.score, total * 10);
    assert.equal(run.lives, 3);
    r.nextLevel(run);
  }
}
console.log(
  "Breakout verified: serves, walls, paddle angles, life loss and all three stages at 20 and 60 fps.",
);
