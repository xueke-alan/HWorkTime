"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..");
const app = { games: {}, services: {} };
const context = vm.createContext({ WorkTimeApp: app });
function load(file) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
    filename: file,
  });
}
load("assets/js/games/gem-match-rules.js");
load("assets/js/services/game-archive.js");
const rules = app.games.gemMatchRules;
const tile = (color, kind = "plain") => ({ color, kind });
const dead = () =>
  Array.from({ length: 64 }, (_, i) =>
    tile(1 + ((Math.floor(i / 8) + (i % 8)) % 5)),
  );
const legacyState = (board) => ({
  board,
  score: 0,
  moves: 0,
  chain: 0,
  over: false,
});
const opening = { stage: 1, points: 0, left: 12, reason: null };
const state = (board) => ({ ...legacyState(board), challenge: { ...opening } });
const plain = (x) => JSON.parse(JSON.stringify(x));
function rng(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function play(board, a, b, seed = 521) {
  const before = JSON.stringify(board);
  const result = rules.turn(state(board), a, b, rng(seed));
  assert.ok(result);
  assert.equal(JSON.stringify(board), before);
  assert.equal(result.state.moves, 1);
  assert.equal(result.state.chain, result.waves.length);
  assert.equal(
    result.state.score,
    result.waves.reduce((sum, w, i) => {
      assert.equal(new Set(w.cleared).size, w.cleared.length);
      assert.equal(w.gain, w.cleared.length * 10 * (i + 1));
      return sum + w.gain;
    }, 0),
  );
  assert.equal(rules.matches(result.state.board).length, 0);
  assert.equal(result.state.over, !rules.hasMove(result.state.board));
  return result;
}
const testOpening = (random) => {
  const start = rules.create(random);
  assert.deepEqual(plain(start.challenge), opening);
  assert.equal(rules.matches(start.board).length, 0);
  assert.ok(rules.hasMove(start.board));
};
for (let i = 0; i < 100; i++) testOpening(rng(i));
testOpening(() => 0);
assert.equal(rules.hasMove(dead()), false);
assert.equal(rules.adjacent(7, 8), false);
assert.equal(rules.turn(state(dead()), 0, 1), null);
// A normal swap can consume the last available move. Fill it back with the dead pattern.
const lastBoard = dead();
for (const i of [0, 2, 9]) lastBoard[i] = tile(0);
lastBoard[1] = tile(dead()[9].color);
const lastColors = [dead()[0].color, dead()[1].color, dead()[2].color];
const finalTurn = rules.turn(
  state(lastBoard),
  9,
  1,
  () => (lastColors.shift() + 0.1) / 6,
);
assert.equal(finalTurn.state.over, true);
assert.deepEqual(plain(finalTurn.state.board), dead());
assert.equal(finalTurn.state.challenge.reason, "board");

// Refill three cells deterministically. A distant rainbow keeps the board playable.
function lastSwap(points, left, stage = 1, playable = true) {
  const cells = lastBoard.slice();
  if (playable) cells[63] = tile(null, "rainbow");
  const before = {
    ...state(cells),
    score: points + (stage - 1) * 850,
    challenge: { stage, points, left, reason: null },
  };
  const refill = [1, 2, 3];
  return rules.turn(before, 9, 1, () => (refill.shift() + 0.1) / 6).state;
}
assert.deepEqual(plain(lastSwap(420, 1).challenge), {
  stage: 2,
  points: 0,
  left: 12,
  reason: null,
});
assert.deepEqual(plain(lastSwap(440, 3).challenge), {
  stage: 2,
  points: 20,
  left: 14,
  reason: null,
});
assert.equal(lastSwap(440, 9).challenge.left, 15);
const exhausted = lastSwap(410, 1);
assert.equal(exhausted.over, true);
assert.deepEqual(plain(exhausted.challenge), {
  stage: 1,
  points: 440,
  left: 0,
  reason: "moves",
});
assert.ok(
  rules.restore({ version: 1, best: exhausted.score, state: exhausted }),
);
assert.equal(rules.turn(exhausted, 62, 63), null);
assert.equal(lastSwap(410, 1, 1, false).challenge.reason, "board");
assert.deepEqual(plain(lastSwap(420, 1, 1, false).challenge), {
  stage: 2,
  points: 0,
  left: 12,
  reason: "board",
});
for (const stage of [9, 10, 100]) {
  assert.equal(rules.stageTarget(stage), 850);
  assert.equal(lastSwap(820, 1, stage).challenge.stage, stage + 1);
}
assert.equal(rules.stageTarget(8), 800);

function formation(indices, from, to) {
  const board = dead();
  for (const i of indices) if (i !== to) board[i] = tile(0);
  board[from] = tile(0);
  assert.equal(rules.matches(board).length, 0);
  return play(board, from, to).waves[0];
}
const horizontal = [25, 26, 27, 28];
const four = formation(horizontal, 19, 27);
assert.deepEqual([...four.cleared].sort(), [25, 26, 28]);
assert.equal(four.board[27].kind, "row");
const five = formation([...horizontal, 29], 19, 27);
assert.equal(five.board[27].kind, "rainbow");
assert.equal(five.board[27].color, null);
const column = formation([11, 19, 27, 35], 26, 27);
assert.equal(column.board[35].kind, "column");
const cross = formation([25, 26, 27, 19, 35], 28, 27);
assert.equal(cross.cleared.length, 4);
assert.equal(cross.board[35].kind, "bomb");
const elbow = formation([25, 26, 27, 35, 43], 19, 27);
assert.equal(elbow.board[43].kind, "bomb");
const priority = formation([25, 26, 27, 28, 29, 35, 43], 19, 27);
assert.ok(priority.board.some((p) => p.kind === "rainbow"));
const board = dead();
board[0] = tile(null, "rainbow");
board[1] = tile(0, "row");
board[5] = tile(3, "column");
board[61] = tile(2, "bomb");
let wave = play(board, 0, 1).waves[0];
assert.ok(
  [0, 1, 2, 3, 4, 5, 6, 7, 13, 21, 29, 37, 45, 53, 61, 52, 54, 60, 62].every(
    (i) => wave.cleared.includes(i),
  ),
);
board[1] = tile(null, "rainbow");
assert.ok(rules.hasMove(board));
const all = play(board, 0, 1);
assert.equal(all.waves[0].cleared.length, 64);
assert.ok(all.waves.length > 1);
const multi = rules.turn(
  {
    ...state(board),
    score: 440,
    challenge: { stage: 1, points: 440, left: 1, reason: null },
  },
  0,
  1,
  rng(521),
).state;
assert.ok(multi.challenge.stage >= 3);
let spent = 0;
for (let i = 1; i < multi.challenge.stage; i++) spent += rules.stageTarget(i);
assert.equal(multi.challenge.points, multi.score - spent);
assert.equal(multi.challenge.left, 15);
assert.deepEqual(plain(multi.board), plain(all.state.board));
// This cascade only reaches the target after its first wave.
const rescue = rules.turn(
  {
    ...state(board),
    challenge: { stage: 9, points: 200, left: 1, reason: null },
    score: 5200,
  },
  0,
  1,
  rng(521),
);
assert.ok(rescue.waves[0].gain + 200 < 850);
assert.ok(rescue.state.challenge.stage >= 10);
assert.ok(rescue.state.challenge.left >= 12);
assert.equal(rescue.state.over, false);
const invalidSwap = { ...state(lastBoard), challenge: { ...opening, left: 1 } };
assert.equal(rules.turn(invalidSwap, 3, 4), null);
assert.equal(invalidSwap.challenge.left, 1);
const archive = app.services.gameArchive;
const id = "game-gem-match",
  key = archive.keys[id];
const save = { version: 1, state: all.state, best: all.state.score };
for (const [cells, over] of [
  [board, false],
  [dead(), true],
]) {
  const old = {
    version: 1,
    best: 920,
    state: { ...legacyState(cells), score: 810, moves: 10, chain: 2, over },
  };
  const archiveData = {
    type: archive.TYPE,
    version: 1,
    exportedAt: new Date().toISOString(),
    games: { [id]: old },
  };
  const migrated = plain(archive.validate(archiveData).games[id]);
  assert.deepEqual(migrated, {
    ...old,
    state: {
      ...old.state,
      challenge: { ...opening, reason: over ? "board" : null },
    },
  });
  assert.deepEqual(plain(rules.restore(migrated)), migrated);
}
assert.deepEqual(plain(rules.restore(save)), plain(save));
assert.deepEqual(
  plain(
    archive.validate({
      type: archive.TYPE,
      version: 1,
      exportedAt: new Date().toISOString(),
      games: { [id]: save },
    }).games[id],
  ),
  plain(save),
);
for (const invalid of [
  { ...save, version: 2 },
  { ...save, best: -1 },
  ...[
    { ...opening, stage: 0 },
    { ...opening, points: 450 },
    { ...opening, left: 16 },
    { ...opening, left: 0 },
    { ...opening, reason: "moves" },
    {},
  ].map((challenge) => ({ ...save, state: { ...all.state, challenge } })),
  { ...save, state: { ...all.state, over: !all.state.over } },
  { ...save, state: { ...all.state, board: Array(64).fill(tile(2)) } },
  { ...save, state: { ...all.state, board: Array(64).fill(tile(9)) } },
])
  assert.equal(rules.restore(invalid), null);

// Run the registered game with a held animation, leave mid-swap, and reopen the saved turn.
function testSession() {
  const noop = () => {};
  class Element {
    children = [];
    attrs = {};
    dataset = {};
    events = {};
    clientWidth = 40;
    append(child) {
      this.children.push(child);
    }
    addEventListener(name, fn) {
      this.events[name] = fn;
    }
    setAttribute(k, v) {
      this.attrs[k] = v;
    }
    getAttribute(k) {
      return this.attrs[k];
    }
    getBoundingClientRect() {
      const i = Number(this.dataset.cell || 0);
      return { left: (i % 8) * 40, top: Math.floor(i / 8) * 40 };
    }
    closest() {
      return this;
    }
    setPointerCapture() {}
    focus() {}
    remove() {}
  }
  const records = new Map();
  app.services.gameArchive = {
    ...archive,
    ...archive.create(() => ({
      getItem: (k) => records.get(k) ?? null,
      setItem: (k, v) => records.set(k, v),
    })),
  };
  app.services.emojiKitchen = { get: (id) => ({ url: id }) };
  let factory,
    cover,
    restart,
    animations = 0;
  Object.assign(app.games, {
    register(entry) {
      factory = entry;
    },
    setIcon: noop,
    createRestartPrompt(options) {
      restart = options.onConfirm;
      return { open: noop, isOpen: () => false };
    },
    createHelp: () => ({ isOpen: () => false, refresh: noop }),
  });
  app.ui = {
    native: { createElement: () => new Element() },
    mountGameResult: () => ({
      update: (data) => {
        cover = data;
      },
      focus: noop,
    }),
    animationCompat: {
      animate() {
        animations++;
        const { promise, resolve } = Promise.withResolvers();
        return { finished: promise, cancel: resolve };
      },
    },
  };
  app.i18n = { t: (key) => key };
  context.Math = Object.assign(Object.create(Math), { random: rng(58) });
  context.document = new Element();
  load("assets/js/games/gem-match.js");
  let host, controller;
  function mount() {
    host = new Element();
    controller = new AbortController();
    return factory.create({ container: host, signal: controller.signal });
  }
  const initial = dead();
  initial[0] = tile(null, "rainbow");
  initial[1] = tile(null, "rainbow");
  records.set(
    key,
    JSON.stringify({ version: 1, best: 0, state: legacyState(initial) }),
  );
  let game = mount();
  assert.deepEqual(JSON.parse(records.get(key)).state.challenge, opening);
  const grid = host.children[0].children[0].children[0];
  grid.events.keydown({
    target: grid.children[0],
    key: "ArrowRight",
    preventDefault: noop,
    stopPropagation: noop,
  });
  assert.equal(grid.children[1].tabIndex, 0);
  grid.events.pointerdown({
    target: grid.children[0],
    isPrimary: true,
    button: 0,
    pointerId: 7,
    clientX: 10,
    clientY: 10,
  });
  grid.events.pointerup({ pointerId: 7, clientX: 50, clientY: 10 });
  assert.equal(animations, 2);
  const completed = JSON.parse(records.get(key));
  assert.ok(rules.restore(completed));
  assert.equal(completed.state.moves, 1);
  assert.ok(completed.state.challenge.stage >= 2);
  game.pause();
  controller.abort();
  game.dispose();
  game = mount();
  assert.equal(cover.actions[0].id, "resume");
  cover.actions[0].run();
  const restored = host.children[0].children[0].children[0];
  const meters = host.children[0].children[1].children[0].children;
  const displayed = (name) =>
    meters.find((m) => m.dataset.stat === name).children[1].textContent;
  assert.equal(displayed("stage"), String(completed.state.challenge.stage));
  assert.equal(displayed("left"), String(completed.state.challenge.left));
  assert.equal(
    displayed("needed"),
    String(
      rules.stageTarget(completed.state.challenge.stage) -
        completed.state.challenge.points,
    ),
  );
  assert.deepEqual(
    restored.children.map((el) => el.children[0].dataset.kind),
    completed.state.board.map((p) => p.kind),
  );
  assert.equal(JSON.parse(records.get(key)).best, completed.best);
  restart();
  const fresh = JSON.parse(records.get(key));
  assert.equal(fresh.best, completed.best);
  assert.equal(fresh.state.moves, 0);
  assert.deepEqual(fresh.state.challenge, opening);
  controller.abort();
  game.dispose();
  for (const [ended, title] of [
    [exhausted, "outOfMoves"],
    [finalTurn.state, "over"],
  ]) {
    records.set(
      key,
      JSON.stringify({ version: 1, best: completed.best, state: ended }),
    );
    game = mount();
    assert.equal(cover.title, "games.gemMatch." + title);
    assert.equal(
      cover.detail.includes("games.gemMatch.shortfall"),
      title === "outOfMoves",
    );
    assert.equal(cover.actions[0].id, "retry");
    controller.abort();
    game.dispose();
  }
}
testSession();
const extra = require("../../lib/offline-resources.cjs").extraGameAssets(
  root,
  "gem-match",
);
assert.equal(extra.length, 6);
for (const [i, file] of extra.entries()) {
  assert.equal(path.basename(file, ".webp"), rules.artwork[i]);
  assert.equal(
    fs.readFileSync(path.join(root, file)).toString("ascii", 8, 12),
    "WEBP",
  );
}
console.log(
  "Gem Match endless stages, scoring, final-move promotion, both loss conditions, legacy saves, interrupted sessions and offline artwork verified.",
);
if (process.argv.includes("--published")) {
  const site = path.join(root, "_site");
  const read = (file) => fs.readFileSync(path.join(site, file), "utf8");
  let entry;
  vm.runInNewContext(read("assets/js/games/catalog.js"), {
    WorkTimeApp: {
      games: {
        define(entries) {
          entry = entries.find((game) => game.id === id);
        },
      },
    },
  });
  assert.deepEqual([...entry.offline], extra);
  const self = {};
  vm.runInNewContext(read("offline-shell.js"), { self });
  const pack = self.WORKTIME_SHELL.apps.find((app) => app.id === id);
  const required = [...entry.rules, entry.source, entry.style, ...extra];
  const installed = pack.files.map((file) => file.split("?")[0]);
  for (const file of required) {
    assert.ok(installed.includes(file), file);
    assert.deepEqual(
      fs.readFileSync(path.join(site, file)),
      fs.readFileSync(path.join(root, file)),
      file,
    );
  }
  assert.ok(read("index.html").includes('id="icon-game-gem-match"'));
  assert.ok(
    self.WORKTIME_SHELL.cache.startsWith(
      "worktime-shell-" + require("../../../package.json").version + "-",
    ),
  );
  console.log(
    "Published game entry, scripts, style, icon, version and offline pack verified.",
  );
}
