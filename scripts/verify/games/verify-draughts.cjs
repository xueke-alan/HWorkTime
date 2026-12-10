"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const { randomUUID, createHash } = require("node:crypto");
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const read = (file) => fs.readFileSync(path.join(root, file));
const app = { games: {}, data: {}, services: {} },
  context = vm.createContext({
    WorkTimeApp: app,
    window: { crypto: { randomUUID } },
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    Blob,
    atob,
  });
const load = (file) =>
  vm.runInContext(read(file).toString(), context, { filename: file });
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const G = app.games,
  id = "game-draughts",
  def = G.get(id);
def.rules.forEach(load);
load(def.source);
load("assets/js/services/game-archive.js");
const archive = app.services.gameArchive,
  R = G.draughtsRules,
  bank = app.data.draughts;
const plain = (x) => JSON.parse(JSON.stringify(x));
const initial = R.initial();
assert.equal(initial.turn, 1);
assert.equal(initial.board.filter((v) => v === 1).length, 20);
assert.equal(initial.board.filter((v) => v === -1).length, 20);
function nodes(s, depth) {
  return depth
    ? s.legal.reduce((n, m) => n + nodes(R.play(s, m.path), depth - 1), 0)
    : 1;
}
assert.deepEqual(
  [1, 2, 3, 4].map((n) => nodes(initial, n)),
  [9, 81, 658, 4265],
);
assert.equal(R.play(initial, [31, 35]), null);
assert.equal(new Set(bank.map((l) => l.id)).size, 12);
for (const level of bank) {
  const state = R.initial(level);
  let solutions = 0;
  for (const move of state.legal) {
    const end = R.play(state, move.path),
      s = move.path.at(-1);
    const expected =
      move.taken.length === level.captures &&
      (!level.target || level.target === s) &&
      (!level.crown || end.board[s] === 2);
    assert.equal(R.solved(level, [move.path]), !!expected);
    if (expected) solutions++;
    assert.equal(R.play(end, move.path), null);
    if (move.path.length > 2)
      assert.equal(R.play(state, move.path.slice(0, -1)), null);
    const token = [move.path[0], s, ...move.taken].join("x");
    assert.deepEqual(
      plain(R.play(state, R.fromHub(state, token)).board),
      plain(end.board),
    );
  }
  assert(solutions > 0, level.id);
}
assert.equal(R.initial(bank[4]).legal.length, 2, "two equivalent solutions");
const forks = [
  [47, 24, 8, 21, 32, 10],
  [47, 24, 2, 11, 28, 10],
];
for (const path of forks) assert(R.solved(bank[11], [path]));
assert.equal(R.fromHub(R.initial(bank[11]), "47x10"), undefined);
assert.notDeepEqual(
  plain(R.replay([forks[0]], bank[11]).board),
  plain(R.replay([forks[1]], bank[11]).board),
);
const fixture = (white, black, turn = 1) => R.initial({ white, black, turn });
const transit = fixture([13], [8, 7]);
assert.equal(R.play(transit, [13, 2, 11]).board[11], 1);
assert.equal(R.play(fixture([12], [7]), [12, 1]).board[1], 2);
assert.equal(R.play(fixture([40], [44]), [40, 49]).winner, 1);
assert.equal(fixture([6], [1, 7], 1).winner, -1);
assert(fixture([-28], [22, 33]).legal.every((m) => m.taken.length === 1));
assert.equal(R.play(fixture([6, 16], [20, 21, 2, 11]), [16, 27]), null);
const two = fixture([-32], [-2]);
assert.equal(two.remaining, 10);
const three = fixture([-46, -20, -32], [-2]);
assert.equal(three.remaining, 32);
assert.equal(fixture([-20, -31, -33], [-5]).remaining, 10);
assert.equal(
  R.play({ ...two, remaining: 1 }, two.legal[0].path).status,
  "draw",
);
assert.equal(
  R.play({ ...three, quiet: 49 }, three.legal[0].path).status,
  "draw",
);
const last = fixture([-28], [-33]);
assert.equal(
  R.play({ ...last, remaining: 1 }, last.legal[0].path).status,
  "won",
);
const repeated = R.play(two, two.legal[0].path).seen.at(-1);
assert.equal(
  R.play({ ...two, seen: [repeated, repeated] }, two.legal[0].path).status,
  "draw",
);
const config = { mode: "local", human: 1, difficulty: "normal" };
const gamePath = [];
let game = initial;
for (let ply = 0; game.status === "playing" && ply < 600; ply++) {
  const m = game.legal[(ply * 7) % game.legal.length];
  gamePath.push(m.path);
  game = R.play(game, m.path);
}
assert.notEqual(game.status, "playing");
const completed = { state: { ...config, path: gamePath } };
archive.recordMatch(completed, id, config, gamePath);
assert.equal(
  archive.normalize(id, completed).matchHistory[0].winner,
  game.winner,
);
assert.throws(() =>
  archive.normalize(id, { state: { ...config, path: [[31, 35]] } }),
);
assert.throws(() =>
  archive.normalize(id, {
    puzzle: "d01",
    solved: { d01: { path: [[40, 31]], finishedAt: 0 } },
  }),
);
const prefix = "assets/vendor/scan/scan_normal.";
for (const [ext, digest] of [
  ["wasm", "09d853610de235e9220e6ee4f62280cd83be731336888fce135e60708685c6a8"],
  ["data", "c7a688b8184db2eb2a7fd13d93643ae332b9cd889331fd435afe475713adcebc"],
]) {
  assert(def.offline.includes(prefix + ext));
  assert(
    createHash("sha256")
      .update(read(prefix + ext))
      .digest("hex") === digest,
  );
}
assert(def.offline.includes(prefix + "wasm.js"));
if (process.argv.includes("--published")) {
  const scope = { self: {} };
  vm.runInNewContext(read("offline-shell.js").toString(), scope);
  const manifest = scope.self.WORKTIME_SHELL;
  const files = manifest.apps.find((app) => app.id === id).files;
  for (const asset of [def.source, def.style, ...def.rules, ...def.offline]) {
    const url = files.find((file) => file.split("?")[0] === asset);
    assert(url, asset + " missing from offline package");
    assert.equal(
      manifest.resources[url].hash,
      createHash("sha256").update(read(asset)).digest("hex"),
    );
  }
  assert(!manifest.assets.some((file) => file.includes("vendor/scan/")));
  assert(read("index.html").includes('id="icon-game-draughts"'));
}

for (const locale of ["zh-CN", "zh-HK", "zh-TW", "en", "ja", "ko"]) {
  for (const part of ["", "games/"])
    load("assets/js/locales/runtime/" + part + locale + ".js");
  for (const key of ["name", "target", "king", "engineError", "blackSecond"])
    assert(app.data.locales[locale]["games.draughts." + key]);
}
// Run the production worker in a Node VM with local file transport for XHR/fetch.
async function engines() {
  let base = "https://offline.invalid/HWorkTime/";
  const commands = [];
  app.services.assets = {
    url: (file) => new URL(file, base).href,
    script: async (file) => load(file),
  };
  async function resource(file) {
    if (String(file).startsWith("blob:")) return fetch(file);
    const name = new URL(file, base + prefix + "wasm.js").pathname
      .split("/")
      .pop();
    return new Response(read("assets/vendor/scan/" + name), {
      headers: {
        "Content-Type": name.endsWith(".wasm")
          ? "application/wasm"
          : "application/octet-stream",
      },
    });
  }
  context.Worker = class {
    constructor(url) {
      const location = new URL(url),
        bridge = this;
      class XHR {
        open(_, file) {
          this.file = file;
        }
        send() {
          resource(this.file)
            .then((r) => r.arrayBuffer())
            .then((bytes) => {
              this.response = bytes;
              this.status = 200;
              this.onload();
            })
            .catch((e) => bridge.onerror(e));
        }
      }
      const env = {
        location,
        crypto: require("node:crypto").webcrypto,
        URLSearchParams,
        postMessage: (data) =>
          queueMicrotask(() => bridge.onmessage?.({ data })),
        importScripts() {},
        console,
        performance,
        setTimeout,
        clearTimeout,
        WebAssembly,
        URL,
        ArrayBuffer,
        Uint8Array,
        XMLHttpRequest: XHR,
        fetch: resource,
      };
      env.self = env;
      this.scope = vm.createContext(env);
      this.ready = (async () => {
        const script =
          location.protocol === "blob:"
            ? await (await fetch(url.split("#")[0])).text()
            : read(prefix + "wasm.js").toString();
        vm.runInContext(script, this.scope);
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
  for (const protocol of ["https", "file"]) {
    if (protocol === "file") base = "file:///offline/";
    const engine = G.createDraughtsEngine();
    try {
      let state = initial;
      for (const level of ["normal", "hard", "master"]) {
        const path = await engine.move(state, level);
        state = R.play(state, path);
        assert(state);
      }
      const combination = R.initial(bank[11]);
      assert(R.play(combination, await engine.move(combination, "hard")));
    } finally {
      engine.dispose();
    }
  }
  assert.equal(new Set(commands.filter((c) => c.startsWith("level "))).size, 3);
  assert(commands.includes("set-param name=eval value=pattern"));
}
async function session() {
  let saved = null,
    nodes = [],
    requests = [],
    replay,
    picker,
    pickerModel;
  const noop = () => {};
  function element() {
    const el = {
      dataset: {},
      events: {},
      classList: { toggle: noop },
      append: noop,
      remove: noop,
      setAttribute: noop,
      toggleAttribute: noop,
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
      setItem: (_, v) => {
        saved = v;
      },
    }),
  };
  Object.assign(G, {
    createLevelPicker(options) {
      picker = options;
      return {
        historyHost: element(),
        focusCategory: noop,
        setVisible: noop,
        dispose: noop,
        update(model) {
          pickerModel = model;
        },
      };
    },
    createCompletionHistory: (opts) => {
      replay = opts;
      return {
        get active() {
          return playing;
        },
        render: noop,
        pause: noop,
        dispose: noop,
      };
    },
    createThinkingIndicator: element,
    createRestartPrompt: (opts) => ({
      open: opts.onConfirm,
      isOpen: () => false,
    }),
    createDraughtsEngine: () => ({
      dispose: noop,
      move: () =>
        new Promise((resolve, reject) => requests.push({ resolve, reject })),
    }),
  });
  let playing = false;
  function mount() {
    nodes = [];
    return G.get(id).create({
      container: element(),
      signal: new AbortController().signal,
    });
  }
  const data = () => JSON.parse(saved),
    tick = () => new Promise((r) => setImmediate(r));
  function click(key, value) {
    const e = nodes.find((n) => n.dataset[key] === String(value));
    assert(e && !e.disabled && !e.hidden, key + " " + value);
    e.events.click();
  }
  const action = (v) => click("draughtsAction", v),
    square = (v) => click("square", v);
  function category(id) {
    assert.ok(
      pickerModel.categories.some((entry) => entry.id === id),
      id,
    );
    picker.onCategoryChange(id);
  }
  function start(id) {
    const command = pickerModel.sections
      ?.flatMap(({ actions }) => actions)
      .find((action) => action.id === id);
    assert.ok(command, id);
    command.run();
  }
  let view = mount();
  start("white");
  square(31);
  square(26);
  const stale = requests.at(-1);
  action("undo");
  stale.resolve([16, 21]);
  await tick();
  assert.deepEqual(data().state.path, []);
  square(31);
  square(26);
  requests.at(-1).reject(Error("failed"));
  await tick();
  action("retry");
  requests.at(-1).resolve([16, 21]);
  await tick();
  assert.deepEqual(data().state.path, [
    [31, 26],
    [16, 21],
  ]);
  action("setup");
  category("intermediate");
  assert.ok(
    pickerModel.levels.some(
      ({ id, categoryId }) =>
        id === "d05" && categoryId === pickerModel.selectedCategoryId,
    ),
  );
  picker.onSelectLevel("d05");
  square(6);
  square(17);
  assert.deepEqual(data().puzzlePath, []);
  view.dispose();
  view = mount();
  square(27);
  square(16);
  square(7);
  assert.deepEqual(data().solved.d05.path, [[27, 16, 7]]);
  action("setup");
  const before = saved;
  playing = true;
  replay.onStart({ puzzle: "d05" });
  replay.onFrame([[27, 16, 7]]);
  playing = false;
  replay.onExit();
  assert.equal(saved, before);
  category("ai");
  start("resume");
  assert.equal(data().state.path.length, 2);
  action("setup");
  category("local");
  start("local");
  square(31);
  square(26);
  square(16);
  square(21);
  action("undo");
  assert.deepEqual(data().state.path, [[31, 26]]);
  action("restart");
  assert.deepEqual(data().state.path, []);
  view.dispose();
  saved = JSON.stringify(completed);
  view = mount();
  action("setup");
  const prior = saved;
  playing = true;
  replay.onStart(completed.matchHistory[0]);
  replay.onFrame(gamePath.slice(0, 2));
  playing = false;
  replay.onExit();
  assert.equal(saved, prior);
  category("ai");
  start("black");
  const old = requests.at(-1);
  view.pause();
  old.resolve([31, 26]);
  await tick();
  assert.deepEqual(data().state.path, []);
  view.resume();
  requests.at(-1).resolve([31, 26]);
  await tick();
  assert.deepEqual(data().state.path, [[31, 26]]);
  view.dispose();
}
(async () => {
  await engines();
  await session();
  console.log(
    "Draughts verified: FMJD rules, 12 tactics, real Scan WASM (HTTP/file transports), three levels, sessions and archive replay.",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
