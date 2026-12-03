"use strict";
const { setupDouble } = require("../../lib/level-picker-view-double.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { resolveObjectURL } = require("node:buffer");
const { Worker } = require("node:worker_threads");
const { randomUUID } = require("node:crypto");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const app = {
  games: {},
  services: {},
  data: {},
  isDevelopmentEnabled: () => false,
};
const context = vm.createContext({
  WorkTimeApp: app,
  window: { crypto: { randomUUID } },
  URL,
  Blob,
  performance,
  setTimeout,
  clearTimeout,
  Worker: class {
    constructor(url) {
      this.script = resolveObjectURL(url);
    }
  },
});
const load = (name) =>
  vm.runInContext(fs.readFileSync(path.join(root, name), "utf8"), context, {
    filename: name,
  });
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const id = "game-reversi",
  entry = app.games.get(id);
assert.ok(entry && entry.lazy);
const shellContext = { self: {} };
vm.runInNewContext(
  fs.readFileSync(path.join(root, "offline-shell.js"), "utf8"),
  shellContext,
);
const shell = shellContext.self.WORKTIME_SHELL;
const offline = shell.apps.find((app) => app.id === id);
const files = new Set(
  [...offline.files, ...shell.assets].map((url) => url.split("?")[0]),
);
for (const file of [
  entry.source,
  entry.style,
  ...entry.rules,
  ...entry.offline,
]) {
  assert.ok(files.has(file) && fs.existsSync(path.join(root, file)), file);
}
const css = fs.readFileSync(path.join(root, entry.style), "utf8");
assert.match(css, /\.reversi-board\s*\{[^}]*repeat\(8,/);
for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  const labels = app.data.locales[locale];
  for (const key of ["name", "description", "turn", "pass", "victory", "local"])
    assert.ok(labels["games.reversi." + key], locale + " " + key);
  app.i18n = { locale, t: (key) => labels[key] };
  const ordered = app.games.list().map((e) => e.id);
  assert.equal(ordered[ordered.indexOf("game-gomoku") + 1], id);
}
entry.rules.forEach(load);
load(entry.source);
load("assets/js/games/ui.js");
load("assets/js/services/game-archive.js");
const G = app.games,
  R = G.reversiRules,
  ai = G.reversiAI,
  archive = app.services.gameArchive;
const opening = R.create(),
  squares = (s) => Array.from(s.legal, (m) => m.square);
assert.deepEqual(squares(opening), [19, 26, 37, 44]);
const d3 = R.play(opening, 19);
assert.deepEqual([d3.black, d3.white, d3.board[27], d3.turn], [4, 1, 1, 2]);
for (const p of [0, 27, -1, 64, 3.5, "19"])
  assert.equal(R.play(opening, p), null);
// Standard opening move tree exercises diagonal, edge and multiple-ray captures.
function leaves(state, depth) {
  return depth
    ? squares(state).reduce(
        (n, p) => n + leaves(R.play(state, p), depth - 1),
        0,
      )
    : 1;
}
assert.equal(leaves(opening, 5), 1396);
const radial = Array(64).fill(0);
for (const delta of [-9, -8, -7, -1, 1, 7, 8, 9]) {
  radial[27 + delta] = 2;
  radial[27 + 2 * delta] = 1;
}
assert.equal(R.captures(radial, 1, 27).length, 8);
const edge = Array(64).fill(0);
edge[8] = 2;
edge[9] = 1;
assert.equal(R.captures(edge, 1, 7).length, 0);
assert.equal(R.position(edge.fill(1).fill(0, 62), 2).status, "won");

const config = { difficulty: "normal", human: 1, mode: "ai" };
let passed, draw, endgame;
for (let seed = 1; seed < 400 && !(passed && draw && endgame); seed++) {
  const path = [],
    players = [];
  let n = seed,
    state = R.create();
  while (state.legal.length) {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    const square = state.legal[n % state.legal.length].square;
    players.push(state.turn);
    path.push(square);
    state = R.play(state, square);
    if (state.passed && !passed) {
      passed = path.slice();
      assert.equal(R.replay(passed).turn, state.turn);
      for (const human of [1, 2])
        assert.equal(
          R.undoLength({ ...config, human, path }),
          players.lastIndexOf(human),
        );
    }
    if (path.length === 55 && state.legal.length > 1) endgame = state;
  }
  if (state.status === "draw") draw = path;
  assert.equal(R.replay(path).winner, state.winner);
}
assert.ok(passed && draw && endgame);
const drawSave = { version: 1, state: { ...config, path: draw } };
archive.recordMatch(drawSave, id, config, draw);
archive.recordMatch(drawSave, id, config, draw);
assert.equal(drawSave.matchHistory.length, 1);
assert.equal(archive.normalize(id, drawSave).matchHistory[0].winner, 0);
assert.throws(() =>
  archive.normalize(id, { ...drawSave, state: { ...config, path: [0] } }),
);
assert.throws(() =>
  archive.normalizeMatches(id, [{ ...drawSave.matchHistory[0], path: [] }]),
);
// Independent exhaustive scoring for the final five empties, including passes.
function bestMargin(s, side) {
  if (!s.legal.length) return (s.black - s.white) * (side === 1 ? 1 : -1);
  const values = squares(s).map((p) => bestMargin(R.play(s, p), side));
  return s.turn === side ? Math.max(...values) : Math.min(...values);
}
const optimal = bestMargin(endgame, endgame.turn);
for (const level of ["normal", "hard", "master"]) {
  assert.ok(
    squares(opening).includes(ai.chooseMove(R, opening.board, 1, level)),
  );
  const p = ai.chooseMove(R, endgame.board, endgame.turn, level);
  assert.equal(bestMargin(R.play(endgame, p), endgame.turn), optimal);
}

function verifySession() {
  const noop = () => {};
  let nodes = [],
    pending = [],
    replay,
    confirm,
    saved = null;
  function element() {
    const el = {
      dataset: {},
      events: {},
      classList: { toggle: noop },
      append: noop,
      setAttribute(name, value) {
        this[name] = value;
      },
      toggleAttribute(name, active) {
        this[name] = active;
      },
      addEventListener(name, fn) {
        this.events[name] = fn;
      },
      focus() {
        this.events.focus?.();
      },
      remove: noop,
    };
    nodes.push(el);
    return el;
  }
  app.services.gameArchive = {
    ...archive,
    session: () => ({
      getItem: () => saved,
      setItem: (_, value) => {
        saved = value;
      },
    }),
  };
  app.i18n = { t: (key) => key };
  context.document = element();
  app.ui = {
    native: { createElement: element, setGroup: noop },
    mountBrushResult: () => ({ paint: noop }),
  };
  Object.assign(G, {
    createIcon: element,
    createGameSetup: (options) => setupDouble(options, element),
    createRestartPrompt(opts) {
      confirm = opts.onConfirm;
      return { isOpen: () => false, open: opts.onOpen };
    },
    createCompletionHistory(opts) {
      replay = opts;
      return { render: noop, pause: noop, dispose: noop };
    },
    createThinkTurn: () => ({ cancel: noop, wait: (fn) => fn() }),
  });
  ai.createWorker = () => {
    const worker = {
      terminate: noop,
      postMessage(data) {
        this.position = data;
      },
    };
    pending.push(worker);
    return worker;
  };
  function mount() {
    nodes = [];
    return G.get(id).create({
      container: element(),
      signal: new AbortController().signal,
    });
  }
  const click = (key, value) => {
    const btn = nodes.find((el) => el.dataset[key] === String(value));
    assert.ok(btn && !btn.disabled);
    btn.events.click();
  };
  const action = (value) => click("reversiAction", value);
  const square = (p) => click("square", p);
  const data = () => JSON.parse(saved);
  const reply = (worker) =>
    worker.onmessage({
      data: R.moves(worker.position.board, worker.position.side)[0].square,
    });
  let session = mount();
  const indicator = () =>
    nodes.find((el) => el.className === "gomoku-thinking");
  assert.match(indicator().innerHTML, /href="#icon-thinking-gear"/);
  action("local");
  assert.equal(indicator()["data-active"], false);
  square(19);
  action("undo");
  assert.deepEqual(data().state.path, []);
  for (const p of draw) square(p);
  assert.equal(data().status, "draw");
  const record = data().matchHistory[0];
  session.dispose();
  session = mount();
  action("setup");
  replay.onStart(record);
  replay.onFrame(draw.slice(0, 4));
  replay.onExit();
  assert.deepEqual(data().state.path, draw);
  action("start-white");
  assert.equal(indicator()["data-active"], true);
  assert.equal(pending.at(-1).position.side, 1);
  reply(pending.at(-1));
  assert.equal(indicator()["data-active"], false);
  session.dispose();
  session = mount();
  const moves = () => R.replay(data().state.path).legal;
  square(moves()[0].square);
  const stale = pending.at(-1);
  action("undo");
  reply(stale);
  assert.equal(data().state.path.length, 1);
  square(moves()[0].square);
  const replaced = pending.at(-1);
  action("restart");
  confirm();
  reply(replaced);
  assert.deepEqual(data().state.path, []);
  const paused = pending.at(-1);
  session.pause();
  reply(paused);
  session.resume();
  assert.deepEqual(data().state.path, []);
  while (data().status === "playing") {
    if (R.replay(data().state.path).turn === 1) reply(pending.at(-1));
    else square(moves()[0].square);
  }
  assert.equal(data().matchHistory.length, 2);
  session.dispose();
}
async function verify() {
  // Execute the exact generated Blob program in an isolated Node worker.
  const source = await ai.createWorker().script.text();
  const worker = new Worker(
    'const {parentPort} = require("node:worker_threads"); globalThis.self = {postMessage: (v) => parentPort.postMessage(v)};\n' +
      source +
      '\nparentPort.on("message", (data) => self.onmessage({data}));',
    { eval: true },
  );
  try {
    const answer = new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
    });
    worker.postMessage({ board: opening.board, side: 1, difficulty: "normal" });
    assert.ok(squares(opening).includes(await answer));
  } finally {
    await worker.terminate();
  }
  verifySession();
  console.log(
    "Reversi rules, search, worker, both match modes, undo, restart, resume, archive and replay passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
