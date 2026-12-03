"use strict";
const { setupDouble } = require("../../lib/level-picker-view-double.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { randomUUID } = require("node:crypto");
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const id = "game-chess",
  app = { data: {}, services: {} };
const context = vm.createContext({
  WorkTimeApp: app,
  window: { crypto: { randomUUID } },
  URL,
  Blob,
  atob,
  setTimeout,
  clearTimeout,
});
const load = (file) => vm.runInContext(read(file), context, { filename: file });
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const G = app.games,
  entry = G.get(id);
entry.rules.forEach(load);
load(entry.source);
load("assets/js/services/game-archive.js");
const R = G.chessRules,
  archive = app.services.gameArchive;
const config = { difficulty: "normal", human: 1, undosRemaining: 4 };
const match = (path) => ({ ...config, path });
const mate = ["f2f3", "e7e5", "g2g4", "d8h4"];
const repetition = [
  "g1f3",
  "g8f6",
  "f3g1",
  "f6g8",
  "g1f3",
  "g8f6",
  "f3g1",
  "f6g8",
];
assert.equal(R.create().game.moves().length, 20);
assert.equal(R.create().game.board().flat().filter(Boolean).length, 32);
for (let i = 0; i < 64; i++)
  assert.equal(R.squareAt(i, 1), R.squareAt(63 - i, 2));
assert.equal(R.squareAt(56, 1), "a1");
assert.equal(R.squareAt(0, 2), "h1");
function fixture(fen) {
  const s = R.create();
  s.game.load(fen);
  return s;
}
const castle = "4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1";
assert(R.play(fixture(castle), "e1g1", 1));
assert(!R.play(fixture("4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1"), "e1g1", 1));
assert(!R.play(fixture("4r1k1/8/8/3pP3/8/8/8/4K3 w - d6 0 1"), "e5d6", 1));
const ep = R.restoreMatch(match(["e2e4", "a7a6", "e4e5", "d7d5", "e5d6"]));
assert.equal(ep.captures[0].type, "p");
assert.equal(ep.game.get("d5"), undefined);
for (const type of "qrbn") {
  const s = fixture("7k/P7/8/8/8/8/8/4K3 w - - 0 1");
  assert(!R.play(s, "a7a8", 1));
  assert(R.play(s, "a7a8" + type, 1));
  assert.equal(s.game.get("a8").type, type);
}
for (const [fen, reason] of [
  ["7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", "stalemate"],
  ["4k3/8/8/8/8/8/8/4K3 w - - 0 1", "material"],
  ["4k3/8/8/8/8/8/8/R3K3 w - - 100 51", "fifty"],
])
  assert.equal(R.outcome(fixture(fen).game, 1).reason, reason);
assert.equal(R.restoreMatch(match(mate)).winner, 2);
assert.equal(R.restoreMatch(match(repetition)).reason, "repetition");
assert.equal(R.restoreMatch(match([...repetition, "e2e4"])), null);
for (const human of [1, 2])
  for (let n = 0; n < 6; n++) {
    const players = Array.from({ length: n }, (_, i) => (i % 2) + 1);
    assert.equal(
      R.undoLength({ ...config, human, path: players }),
      players.lastIndexOf(human),
    );
  }
let recorded;
for (const [moves, winner] of [
  [mate, 2],
  [repetition, 0],
]) {
  recorded = { version: 1, state: match(moves) };
  archive.recordMatch(recorded, id, config, moves);
  archive.recordMatch(recorded, id, config, moves);
  const restored = archive.validate({
    version: 1,
    type: archive.TYPE,
    exportedAt: new Date().toISOString(),
    games: { [id]: recorded },
  });
  assert.equal(restored.games[id].matchHistory.length, 1);
  assert.equal(restored.games[id].matchHistory[0].winner, winner);
}
assert.throws(() =>
  archive.normalize(id, { version: 1, state: match(["e2e5"]) }),
);
const prefix = "assets/vendor/stockfish/stockfish-19-lite-single";
for (const name of [prefix + ".js", prefix + ".wasm"])
  assert(entry.offline.includes(name));
for (const name of [
  "chess-js-LICENSE.txt",
  "stockfish-COPYING.txt",
  "SOURCES.txt",
])
  assert(read("licenses/chess/" + name).length > 100);
for (const locale of ["zh-CN", "en", "zh-HK", "zh-TW", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  for (const key of [
    "name",
    "description",
    "easy",
    "normal",
    "hard",
    "mate",
    "fifty",
    "promote",
    "retry",
  ])
    assert.ok(
      app.data.locales[locale]["games.chess." + key],
      locale + " " + key,
    );
}
// Run the distributed worker and its WASM with a local byte loader, exercising the same UCI adapter.
async function realEngine() {
  const script = read(prefix + ".js"),
    wasm = fs.readFileSync(path.join(root, prefix + ".wasm"));
  const base = "https://offline.invalid/HWorkTime/";
  app.services.assets = {
    url: (file) => new URL(file, base).href,
    script: async (file) => load(file),
  };
  const commands = [];
  context.Worker = class {
    constructor(url) {
      const location = new URL(url),
        bridge = this;
      const env = {
        location,
        WorkerGlobalScope: {},
        onmessage: null,
        console,
        performance,
        setTimeout,
        clearTimeout,
        ReadableStream,
        Headers,
        Response,
        TextEncoder,
        TextDecoder,
        WebAssembly,
        URL,
        fetch: async (resource) => {
          if (String(resource).startsWith("blob:")) return fetch(resource);
          assert.equal(
            new URL(resource).pathname,
            "/HWorkTime/" + prefix + ".wasm",
          );
          return new Response(wasm, {
            headers: { "Content-Type": "application/wasm" },
          });
        },
        postMessage(data) {
          queueMicrotask(() => bridge.onmessage?.({ data }));
        },
      };
      env.self = env;
      this.scope = vm.createContext(env);
      this.ready = (async () => {
        const source =
          location.protocol === "blob:"
            ? await (await fetch(url.split("#")[0])).text()
            : script;
        vm.runInContext(source, this.scope);
      })();
    }
    postMessage(data) {
      commands.push(data);
      this.ready
        .then(() => this.scope.onmessage({ data }))
        .catch((e) => this.onerror(e));
    }
    terminate() {
      this.onmessage = null;
    }
  };
  for (const protocol of ["https:", "file:"]) {
    context.location = { protocol };
    for (const [level, { skill, depth }] of Object.entries(R.levels)) {
      const engine = G.createChessEngine(),
        position = ["e2e4"];
      try {
        const move = await engine.move(position, level);
        assert(R.restoreMatch(match([...position, move])));
        assert(commands.includes("setoption name Skill Level value " + skill));
        assert(commands.includes("go depth " + depth));
        assert(commands.includes("position startpos moves e2e4"));
      } finally {
        engine.dispose();
      }
    }
  }
}

async function session() {
  let saved = null,
    nodes = [],
    requests = [],
    replay,
    returnToMatch;
  const noop = () => {};
  function element() {
    const el = {
      dataset: {},
      events: {},
      classList: { toggle: noop },
      append: noop,
      replaceChildren: noop,
      remove: noop,
      setAttribute(k, v) {
        this[k] = v;
      },
      addEventListener(k, fn) {
        this.events[k] = fn;
      },
      focus() {
        this.events.focus?.();
      },
    };
    nodes.push(el);
    return el;
  }
  context.document = element();
  app.ui = { native: { createElement: element, setGroup: noop } };
  app.i18n = { t: (key) => key };
  app.services.gameArchive = {
    ...archive,
    session: () => ({
      getItem: () => saved,
      setItem: (_, s) => {
        saved = s;
      },
    }),
  };
  Object.assign(G, {
    createGameSetup(options) {
      const view = setupDouble(options, element);
      returnToMatch = () => view.data.onReturn();
      return view;
    },
    createCompletionHistory: (opts) => {
      replay = opts;
      return { render: noop, dispose: noop, pause: noop };
    },
    createRestartPrompt: (opts) => ({
      isOpen: () => false,
      open: () => opts.onConfirm(),
    }),
    createThinkTurn: () => ({ cancel: noop, wait: (fn) => fn() }),
    createChessEngine: () => ({
      dispose: noop,
      move: () =>
        new Promise((resolve, reject) => requests.push({ resolve, reject })),
    }),
  });
  function mount() {
    nodes = [];
    return G.get(id).create({
      container: element(),
      signal: new AbortController().signal,
    });
  }
  function click(key, value) {
    const button = nodes.find((n) => n.dataset[key] === value);
    assert(button && !button.disabled);
    button.events.click();
  }
  const action = (v) => click("chessAction", v),
    square = (v) => click("square", v),
    data = () => JSON.parse(saved);
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  let view = mount();
  action("start");
  assert.equal(nodes.filter((n) => n.dataset.square).length, 64);
  square("e2");
  square("e4");
  assert.deepEqual(data().state.path, ["e2e4"]);
  const stale = requests.at(-1);
  action("undo");
  stale.resolve("e7e5");
  await tick();
  assert.deepEqual(data().state.path, []);
  assert.equal(data().state.undosRemaining, 3);
  square("f2");
  square("f3");
  view.dispose();
  const exited = requests.at(-1);
  view = mount();
  exited.resolve("e7e5");
  await tick();
  assert.deepEqual(data().state.path, ["f2f3"]);
  requests.at(-1).reject(Error("worker failed"));
  await tick();
  action("retry");
  requests.at(-1).resolve("e7e5");
  await tick();
  square("g2");
  square("g4");
  requests.at(-1).resolve("d8h4");
  await tick();
  assert.equal(data().status, "lost");
  assert.equal(data().matchHistory.length, 1);
  action("settings");
  const before = saved;
  replay.onStart(data().matchHistory[0]);
  replay.onFrame(mate.slice(0, 2));
  replay.onExit();
  assert.equal(saved, before);
  action("black");
  action("hard");
  action("start");
  assert.equal(nodes.find((n) => n.dataset.square).dataset.square, "h1");
  const old = requests.at(-1);
  view.pause();
  old.resolve("a2a4");
  await tick();
  view.resume();
  requests.at(-1).resolve("e2e4");
  await tick();
  assert.deepEqual(data().state.path, ["e2e4"]);
  action("settings");
  returnToMatch();
  square("e7");
  square("e5");
  const abandoned = requests.at(-1);
  action("restart");
  abandoned.resolve("f1c4");
  await tick();
  assert.deepEqual(data().state.path, []);
  view.dispose();
  const advancePawn = [
    "a2a4",
    "h7h5",
    "a4a5",
    "h5h4",
    "a5a6",
    "h4h3",
    "a6b7",
    "h3g2",
  ];
  saved = JSON.stringify({ version: 1, state: match(advancePawn) });
  view = mount();
  square("b7");
  square("a8");
  assert.deepEqual(data().state.path, advancePawn);
  action("promote-n");
  assert.equal(data().state.path.at(-1), "b7a8n");
  assert.equal(R.restoreMatch(data().state).game.get("a8").type, "n");
  view.dispose();
}
(async () => {
  await realEngine();
  await session();
  console.log(
    "Chess rules, archives, dual orientation, session lifecycle and all three real Stockfish levels passed (HTTP and file asset modes).",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
