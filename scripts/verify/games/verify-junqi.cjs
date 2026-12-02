const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(process.argv[2] || ".");
const context = {
  WorkTimeApp: { games: {}, services: {} },
  window: { crypto: require("node:crypto").webcrypto },
};
for (const file of [
  "games/junqi-rules",
  "games/junqi-ai",
  "services/game-archive",
])
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "assets/js", file + ".js"), "utf8"),
    context,
  );
const G = context.WorkTimeApp.games,
  R = G.junqiRules,
  ai = G.junqiAI,
  archive = context.WorkTimeApp.services.gameArchive;
const state = R.create(),
  layout = R.deal(42);
assert.equal(R.actions(state).length, 50);
assert.equal(layout.filter((v) => v > 0).length, 25);
assert.equal(layout.filter((v) => v < 0).length, 25);
for (const p of R.camps) assert.equal(layout[p], 0);
assert.deepEqual(layout, R.deal(42));
assert.notDeepEqual(layout, R.deal(43));
function position(pieces, unseen = []) {
  const s = R.create();
  s.board.fill(0);
  s.unseen = unseen;
  Object.assign(s.board, pieces);
  return s;
}
let s = position({ 5: 1 });
assert.ok(R.targets(s.board, 5).includes(52));
s.board[5] = 2;
assert.ok(!R.targets(s.board, 5).includes(52));
s.board[15] = R.hidden;
assert.ok(!R.targets(s.board, 5).includes(20));
s.board[11] = -3;
assert.ok(!R.targets(s.board, 5).includes(11));
assert.ok(!R.road[26].includes(31));
assert.ok(R.rail[27].includes(32));
assert.equal(R.combat(1, -11), 1);
assert.equal(R.combat(8, -11), -11);
assert.equal(R.combat(10, -11), 0);
assert.equal(R.combat(8, -10), 0);
assert.equal(R.combat(5, -5), 0);
assert.equal(R.combat(5, -8), -8);
const capture = R.encode(0, 1);
s = position({ 0: 2, 1: -12, 4: -2 });
for (const difficulty of ["normal", "hard", "master"])
  assert.equal(ai.choose(R, s, difficulty), capture);
assert.equal(R.apply(s, capture).winner, 1);
s.unseen = [-11];
assert.ok(!R.actions(s).includes(capture));
s.unseen = [];
s.board[9] = -11;
assert.ok(!R.actions(s).includes(capture));
s = position({ 0: 4, 1: -4 });
assert.equal(R.apply(s, capture).winner, 1);
s = position({ 0: 2, 59: -2 });
s.quiet = 79;
assert.equal(R.apply(s, R.encode(0, 1)).status, "draw");
const match = {
  seed: 42,
  path: [],
  mode: "ai",
  difficulty: "normal",
  human: 2,
};
let game = state;
for (let ply = 0; ply < 50; ply++) {
  const action = ai.choose(R, game, "normal");
  assert.ok(R.actions(game).includes(action));
  game = R.apply(game, action, layout[action]);
  match.path.push(action);
  if (game.status !== "playing") break;
}
assert.deepEqual(R.restoreMatch(match), game);
const archiveSave = archive.normalize("game-junqi", {
  version: 1,
  state: match,
});
assert.deepEqual(R.restoreMatch(archiveSave.state), game);
assert.equal(R.restoreMatch({ ...match, path: [11] }), null);
assert.equal(R.undoLength({ ...match, path: [0] }), -1);
assert.equal(R.undoLength({ ...match, path: [0, 1, 2] }), 1);
console.log(
  "Junqi board, combat, local search, win/draw, undo and saved deal verified.",
);

// Exercise the standalone Worker source against the same public position.
let workerSource;
context.Blob = class {
  constructor(parts) {
    workerSource = parts.join("");
  }
};
context.URL = { createObjectURL: () => "test-worker", revokeObjectURL() {} };
context.Worker = class {};
ai.createWorker();
let reply;
const self = {
  postMessage(action) {
    reply = action;
  },
};
vm.runInNewContext(workerSource, { self });
self.onmessage({ data: { state: R.create(), difficulty: "master" } });
assert.ok(R.actions(R.create()).includes(reply));
