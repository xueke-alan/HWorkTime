"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { resolveObjectURL } = require("node:buffer");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const app = { games: {}, services: {}, data: {} };
const stored = new Map();
const context = vm.createContext({
  WorkTimeApp: app,
  URL,
  Blob,
  performance,
  setTimeout,
  clearTimeout,
  CustomEvent,
  window: {
    crypto,
    dispatchEvent() {},
    localStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    },
  },
  Worker: class {
    constructor(url) {
      this.source = resolveObjectURL(url);
    }
  },
});
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const load = (file) => vm.runInContext(read(file), context, { filename: file });
const copy = (value) => JSON.parse(JSON.stringify(value));
const id = "game-chinese-checkers";
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const entry = app.games.get(id);
assert.ok(entry?.lazy);
const shell = { self: {} };
vm.runInNewContext(read("offline-shell.js"), shell);
const manifest = shell.self.WORKTIME_SHELL;
const offline = manifest.apps.find((item) => item.id === id);
const files = new Set(
  [...offline.files, ...manifest.assets].map((name) => name.split("?")[0]),
);
for (const file of [
  entry.source,
  entry.style,
  ...entry.rules,
  ...entry.offline,
])
  assert.ok(files.has(file) && fs.existsSync(path.join(root, file)), file);
assert.match(read(entry.style), /\.checkers-board::before/);
assert.match(
  read(entry.style),
  /\[data-checkers-action="start"\]\s*\{\s*justify-self:\s*start/,
);
assert.ok(read("index.html").includes('id="icon-game-chinese-checkers"'));
for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  for (const key of [
    "name",
    "instructions",
    "description",
    "red",
    "blue",
    "green",
    "purple",
    "gold",
    "cyan",
    "players",
    "playerCount",
    "local",
    "turn",
    "moving",
  ])
    assert.ok(app.data.locales[locale]["games.chineseCheckers." + key]);
}
entry.rules.forEach(load);
load(entry.source);
load("assets/js/games/ui.js");
load("assets/js/services/game-archive.js");
const G = app.games,
  R = G.chineseCheckersRules,
  ai = G.chineseCheckersAI;
const archive = app.services.gameArchive,
  saveKey = archive.keys[id];
const initial = R.create();
assert.deepEqual(
  [
    initial.board.length,
    initial.turn,
    ...[1, 2].map((side) => initial.board.filter((p) => p === side).length),
  ],
  [121, 1, 10, 10],
);
const at = (q, r) => R.points.findIndex((p) => p.q === q && p.r === r);
const from = at(0, 0),
  to = at(2, 2);
const board = Array(121).fill(0);
board[from] = 1;
assert.deepEqual([...R.routes(board, from).keys()], [...R.neighbors[from]]);
board[at(2, 0)] = 2;
assert.ok(!R.routes(board, from).has(at(4, 0)), "no long hop");
assert.ok(!R.routes(board, from).has(at(3, 0)), "no hop after a step");
board[at(2, 0)] = 0;
for (const [q, r, side] of [
  [1, 0, 1],
  [2, 1, 2],
  [0, 1, 2],
  [1, 2, 1],
])
  board[at(q, r)] = side;
const routes = R.routes(board, from);
assert.deepEqual(
  copy(routes.get(to)),
  [from, at(2, 0), to],
  "fixed order among shortest routes",
);
assert.deepEqual(
  copy(routes.get(at(0, 2))),
  [from, at(0, 2)],
  "stop after first hop",
);
assert.ok(!routes.has(from) && !routes.has(at(1, 0)));
const moved = R.play({ ...initial, board }, [from, to]);
assert.equal(moved.turn, 2);
assert.equal(moved.board.filter(Boolean).length, board.filter(Boolean).length);
assert.equal(board[from], 1);
assert.equal(R.play(moved, [to, from]), null);
for (const bad of [[-1, 5], ["1", 3], null, [from, from], [from, at(0, 1)]])
  assert.equal(R.play({ ...initial, board }, bad), null);
const config = { mode: "local", human: 1, difficulty: "normal" };
assert.equal(R.restoreMatch({ ...config, path: [[7, 9]] }), null);
assert.throws(() =>
  archive.normalize(id, { state: { ...config, path: [[7, 9]] } }),
);

async function verify() {
  // Execute the exact worker payload, including the serialized rules, in an isolated JS realm.
  const worker = ai.createWorker();
  let reply;
  const workerEnv = {
    performance,
    self: {
      postMessage: (value) => {
        reply = value;
      },
    },
  };
  vm.runInNewContext(await worker.source.text(), workerEnv);
  assert.equal(new Set(R.goals.flat()).size, 60);
  for (const players of [2, 3, 4, 5, 6]) {
    let state = R.create(players);
    const path = [];
    const sides = state.sides;
    assert.equal(sides.length, players);
    assert.equal(state.board.filter(Boolean).length, 10 * players);
    for (const side of sides) {
      const home = R.goals[R.opposite[side]];
      assert.equal(home.length, 10);
      for (const p of home) {
        assert.equal(state.board[p], side);
        const { q, r } = R.points[p];
        assert.ok(R.goals[side].includes(at(-q, -r)));
      }
    }
    while (!state.winner && path.length < 500) {
      if (path.length < players) assert.equal(state.turn, sides[path.length]);
      workerEnv.self.onmessage({
        data: {
          board: state.board,
          side: state.turn,
          sides,
          difficulty: "normal",
          previous: path[state.lastTurns[state.turn]],
        },
      });
      path.push(reply);
      state = R.play(state, reply);
      assert.ok(state);
    }
    assert.equal(R.count(state.board, state.winner), 10);
    const match = { ...config, players, path };
    const save = { state: match };
    archive.recordMatch(save, id, match, path);
    const restored = archive.normalize(id, copy(save));
    assert.equal(restored.state.players, players);
    assert.equal(restored.matchHistory[0].config.players, players);
    assert.deepEqual(
      copy(
        archive.restoreRecordedMatch(id, restored.matchHistory[0].config, path),
      ),
      copy(state),
    );
  }
  for (const players of [1, 7, 2.5, "3", null])
    assert.equal(R.restoreMatch({ ...config, players, path: [] }), null);
  assert.equal(
    R.restoreMatch({ ...config, human: 2, players: 3, path: [] }),
    null,
  );
  assert.deepEqual(
    copy(R.restoreMatch({ ...config, path: [] })),
    copy(R.create(2)),
  );
  for (const difficulty of ["normal", "hard", "master"]) {
    workerEnv.self.onmessage({
      data: { board: initial.board, side: 1, difficulty },
    });
    assert.ok(R.play(initial, reply), difficulty);
    const six = R.create(6);
    for (const side of six.sides.slice(0, 2)) {
      workerEnv.self.onmessage({
        data: { board: six.board, side, sides: six.sides, difficulty },
      });
      assert.ok(R.play({ ...six, turn: side }, reply));
    }
  }
  const path = [];
  let state = initial,
    chainIndex = -1;
  while (!state.winner && path.length < 250) {
    const move = ai.choose(R, {
      board: state.board,
      side: state.turn,
      difficulty: "normal",
      previous: path.at(-2),
    });
    if (
      chainIndex < 0 &&
      R.routes(state.board, move[0]).get(move[1]).length > 2
    )
      chainIndex = path.length;
    path.push(move);
    state = R.play(state, move);
  }
  assert.ok(state.winner && chainIndex >= 0);
  assert.equal(R.count(state.board, state.winner), 10);
  assert.equal(R.play(state, path[0]), null);
  assert.deepEqual(copy(R.replay(path)), copy(state));
  const saved = { state: { ...config, path } };
  archive.recordMatch(saved, id, config, path);
  archive.recordMatch(saved, id, config, path);
  const restored = archive.normalize(id, copy(saved));
  assert.equal(restored.matchHistory.length, 1);
  assert.equal(restored.matchHistory[0].winner, state.winner);
  verifySession(path, chainIndex);
  console.log(
    "Chinese Checkers rules, AI worker, full match, replay, session lifecycle and offline resources verified.",
  );
}

function verifySession(path, chainIndex) {
  // Lightweight views let the real session run through clicks, animation completion and reload in Node.
  const noop = () => {};
  let elements, animation, worker, replay, restart;
  let random = 0;
  context.Math = Object.create(Math);
  context.Math.random = () => random;
  class Element {
    constructor() {
      elements.push(this);
      this.dataset = {};
      this.style = {};
      this.events = {};
      this.children = [];
      this.classes = new Set();
      this.classList = {
        toggle: (name, active) =>
          active ? this.classes.add(name) : this.classes.delete(name),
      };
    }
    setAttribute(k, v) {
      this[k] = v;
    }
    toggleAttribute(k, v) {
      this[k] = v;
    }
    addEventListener(k, fn) {
      this.events[k] = fn;
    }
    append(child) {
      this.children.push(child);
    }
    remove() {}
    focus() {
      this.events.focus?.();
    }
    animate(frames) {
      animation = { frames, cancel: noop };
      return animation;
    }
  }
  const el = () => new Element();
  context.document = {
    hidden: false,
    addEventListener: noop,
    createElementNS: el,
  };
  app.ui = {
    native: { createElement: el, setGroup: noop },
    mountBrushResult: () => ({ paint: noop }),
  };
  app.i18n = {
    t: (key, params) =>
      app.data.locales.en[key]
        ?.replace("{side}", params?.side ?? "")
        .replace("{count}", params?.count ?? ""),
  };
  Object.assign(G, {
    createLevelPage: () => ({
      page: el(),
      back: el(),
      categories: el(),
      entries: el(),
      refresh: noop,
      setReturn: noop,
    }),
    createRestartPrompt: (options) => {
      restart = options.onConfirm;
      return { isOpen: () => false };
    },
    createIcon: el,
    createCompletionHistory: (options) => {
      replay = options;
      return {
        render: noop,
        pause: noop,
        dispose: noop,
      };
    },
    createThinkTurn: () => ({ cancel: noop, wait: (fn) => fn() }),
  });
  ai.createWorker = () => (worker = { postMessage: noop, terminate: noop });
  function mount() {
    elements = [];
    return G.get(id).create({
      container: el(),
      signal: new AbortController().signal,
    });
  }
  const cell = (p) => elements.find((e) => e.dataset.square === String(p));
  const action = (key) =>
    elements.find((e) => e.dataset.checkersAction === key).events.click();
  const current = () => JSON.parse(stored.get(saveKey));
  const byClass = (name) => elements.find((e) => e.className === name);
  const xy = (p) => [
    parseFloat(cell(p).style.left),
    parseFloat(cell(p).style.top),
  ];
  function checkView(side) {
    const home = R.goals[R.opposite[side]];
    assert.ok(home.every((p) => xy(p)[0] < 50 && xy(p)[1] > 50));
    assert.equal(
      elements.find((e) => e.dataset.home === String(side)).dataset.seat,
      "0",
    );
    const coords = R.points.map((_, p) => xy(p));
    assert.equal(new Set(coords.map((pair) => pair.join(","))).size, 121);
    const bottomTips = coords.filter(
      ([, y]) => y === Math.max(...coords.map((pair) => pair[1])),
    );
    assert.equal(bottomTips.length, 2);
    assert.ok(
      bottomTips.some(([x]) => x < 50) && bottomTips.some(([x]) => x > 50),
    );
    const center = at(0, 0);
    cell(center).focus();
    byClass("checkers-board").events.keydown({
      key: "ArrowUp",
      preventDefault: noop,
    });
    const focused = elements.find(
      (e) => e.dataset.square !== undefined && e.tabIndex === 0,
    );
    const [x, y] = xy(Number(focused.dataset.square));
    assert.ok(Math.abs(x - 50) < 0.001 && y < 50);
  }
  const indicator = () =>
    elements.find((e) => e.className === "xiangqi-thinking");
  let session = mount();
  assert.match(indicator().innerHTML, /href="#icon-thinking-gear"/);
  action("local");
  action("players-6");
  action("start");
  assert.equal(current().state.players, 6);
  assert.deepEqual(current().state.path, []);
  let six = R.create(6);
  for (const side of six.sides) {
    checkView(side);
    assert.equal(indicator()["data-active"], false);
    const [from, to] = R.moves(six.board, side)[0];
    cell(from).events.click();
    cell(to).events.click();
    assert.equal(animation.frames.at(-1).left, cell(to).style.left);
    assert.equal(animation.frames.at(-1).top, cell(to).style.top);
    animation.onfinish();
    six = R.play(six, [from, to]);
  }
  assert.equal(current().state.path.length, 6);
  session.dispose();
  session = mount();
  for (const [p, disc] of six.board.entries())
    assert.equal(cell(p).dataset.stone, String(disc));
  action("setup");
  action("ai");
  action("players-6");
  action("start");
  six = R.create(6);
  for (const side of six.sides) {
    checkView(1);
    const move = R.moves(six.board, side)[0];
    assert.equal(indicator()["data-active"], side !== 1);
    if (side !== 1)
      assert.equal(indicator().dataset.side, cell(move[0]).dataset.stone);
    if (side === 1) {
      cell(move[0]).events.click();
      cell(move[1]).events.click();
    } else worker.onmessage({ data: move });
    assert.equal(indicator()["data-active"], false);
    animation.onfinish();
    six = R.play(six, move);
  }
  assert.equal(current().state.path.length, 6);
  action("undo");
  assert.deepEqual(current().state.path, []);
  session.dispose();
  const prefix = path.slice(0, chainIndex),
    [from, to] = path[chainIndex];
  stored.set(saveKey, JSON.stringify({ state: { ...config, path: prefix } }));
  session = mount();
  cell(from).events.click();
  assert.ok(cell(to).classes.has("is-legal"));
  cell(to).events.click();
  assert.ok(animation.frames.length >= 5);
  const committed = current();
  assert.deepEqual(committed.state.path, copy(path.slice(0, chainIndex + 1)));
  const stale = animation;
  cell(from).events.click();
  session.dispose();
  stale.onfinish();
  session = mount();
  assert.equal(cell(to).dataset.stone, String(R.replay(prefix).turn));
  assert.deepEqual(current(), committed);
  const [nextFrom, nextTo] = path[chainIndex + 1];
  cell(nextFrom).events.click();
  cell(nextTo).events.click();
  animation.onfinish();
  assert.deepEqual(current().state.path, copy(path.slice(0, chainIndex + 2)));
  action("undo");
  assert.deepEqual(current().state.path, committed.state.path);
  action("setup");
  action("ai");
  random = 0.75;
  action("start");
  checkView(2);
  assert.equal(indicator().dataset.side, cell(path[0][0]).dataset.stone);
  assert.equal(indicator()["data-active"], true);
  const oldWorker = worker;
  session.pause();
  assert.equal(indicator()["data-active"], false);
  session.resume();
  assert.equal(indicator()["data-active"], true);
  assert.notEqual(worker, oldWorker);
  oldWorker.onmessage({ data: path[0] });
  assert.deepEqual(current().state.path, []);
  worker.onmessage({ data: path[0] });
  assert.deepEqual(current().state.path, copy([path[0]]));
  session.dispose();
  for (const players of [2, 3, 4, 5, 6]) {
    for (const [seat, side] of R.layouts[players].entries()) {
      random = (seat + 0.5) / players;
      session = mount();
      action("setup");
      action("ai");
      action("players-" + players);
      action("start");
      assert.equal(current().state.human, side);
      checkView(side);
      const details = byClass("checkers-details").children;
      assert.equal(
        byClass("checkers-mode").textContent,
        app.data.locales.en["games.gomoku.ai"],
      );
      assert.equal(details[2].textContent, players + " players");
      assert.ok(
        !elements.some((e) => e.dataset.checkersAction?.startsWith("start-")),
      );
      session.dispose();
    }
  }
  random = 0;
  session = mount();
  checkView(6);
  replay.onStart({ config: { ...config, mode: "ai", players: 6, human: 3 } });
  replay.onFrame([]);
  checkView(3);
  replay.onExit();
  checkView(6);
  restart();
  assert.equal(current().state.human, 1);
  checkView(1);
  session.dispose();
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
