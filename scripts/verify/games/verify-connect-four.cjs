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
const id = "game-connect-four",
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
assert.match(css, /\.connect-four-board\s*\{[^}]*repeat\(7,/);
for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  const labels = app.data.locales[locale];
  for (const key of [
    "name",
    "description",
    "turn",
    "row",
    "victory",
    "full",
    "column",
    "indigo",
    "coral",
    "first",
    "second",
    "setup",
  ])
    assert.ok(labels["games.connectFour." + key], locale + " " + key);
  app.i18n = { locale, t: (key) => labels[key] };
  const ordered = app.games.list().map((e) => e.id);
  assert.equal(ordered.filter((game) => game === id).length, 1);
  for (const level of ["easy", "normal", "hard"])
    assert.ok(labels["games.chess." + level]);
}
entry.rules.forEach(load);
load(entry.source);
load("assets/js/games/ui.js");
load("assets/js/services/game-archive.js");
const G = app.games,
  R = G.connectFourRules,
  ai = G.connectFourAI,
  archive = app.services.gameArchive;
const moves = (digits) => Array.from(digits, Number);
const position = (digits) => R.replay(moves(digits));
const opening = R.create();
assert.equal(R.windows.length, 69);
assert.equal(R.play(opening, 3).last, 38);
assert.equal(R.play(position("3"), 3).last, 31);
assert.equal(opening.board[38], 0);
for (const col of [-1, 7, "2", 1.5, null])
  assert.equal(R.play(opening, col), null);
assert.equal(R.play(position("111111"), 1), null);
const diagonal = moves("0112422343533");
for (const [path, delta] of [
  [moves("0616253"), 1],
  [moves("0101010"), 7],
  [diagonal, 6],
  [diagonal.map((c) => 6 - c), 8],
]) {
  const s = R.replay(path);
  assert.equal(s.winner, 1);
  const line = Array.from(s.winning).sort((a, b) => a - b);
  assert.equal(line.length, 4);
  assert.equal(line[3] - line[0], 3 * delta);
  assert.equal(R.play(s, 0), null);
}
const draw = moves("032135450443415626450255203213263004666111");
const finalWin = moves("502060110155322252336064205434511144364663");
assert.equal(R.replay(draw).status, "draw");
assert.equal(R.replay(finalWin).winner, 2);
const config = { mode: "ai", human: 2, difficulty: "normal" };
for (const [path, winner] of [
  [draw, 0],
  [finalWin, 2],
]) {
  const save = { version: 1, state: { ...config, path } };
  archive.recordMatch(save, id, config, path);
  archive.recordMatch(save, id, config, path);
  const restored = archive.normalize(id, save);
  assert.equal(restored.matchHistory.length, 1);
  assert.equal(restored.matchHistory[0].winner, winner);
  assert.deepEqual(Array.from(restored.state.path), path);
}
assert.throws(() =>
  archive.normalize(id, {
    version: 1,
    state: { ...config, path: [...draw, 1] },
  }),
);
assert.equal(
  R.restoreMatch({ ...config, path: [], difficulty: "master" }),
  null,
);
for (const difficulty of ["easy", "normal", "hard"]) {
  const choose = (digits) => ai.chooseMove(R, position(digits), difficulty);
  assert.equal(choose("061626"), 3); // Win now even if the opponent also threatens.
  assert.equal(choose("606152"), 3); // Block the only winning reply.
  assert.notEqual(choose("333333"), 3);
  assert.equal(ai.chooseMove(R, R.replay(draw), difficulty), null);
}
// Column 1 creates two horizontal threats. Whatever the reply, the next move wins.
assert.equal(ai.chooseMove(R, position("63525"), "hard"), 1);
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
  const action = (value) => click("connectFourAction", value);
  const columns = () =>
    nodes.filter((el) => el.className === "connect-four-column");
  const data = () => JSON.parse(saved);
  const path = () => data().state.path;
  const reply = (worker, col) => worker.onmessage({ data: col });
  let session = mount();
  action("start-first");
  assert.equal(data().state.difficulty, "normal");
  const board = columns();
  assert.equal(board.length, 7);
  board[2].events.keydown({ key: "ArrowRight", preventDefault: noop });
  assert.equal(board[3].tabIndex, 0);
  board[4].events.click();
  board[3].events.click();
  assert.deepEqual(path(), [4]);
  const old = pending.at(-1);
  action("undo");
  reply(old, 3);
  assert.deepEqual(path(), []);
  board[2].events.click();
  reply(pending.at(-1), 5);
  action("undo");
  assert.deepEqual(path(), []);
  action("setup");
  action("hard");
  action("start-second");
  assert.equal(data().state.human, 2);
  assert.equal(pending.at(-1).position.difficulty, "hard");
  reply(pending.at(-1), 3);
  columns()[2].events.click();
  const abandoned = pending.at(-1);
  session.dispose();
  session = mount();
  assert.deepEqual(path(), [3, 2]);
  const resumed = pending.at(-1);
  reply(abandoned, 0);
  assert.deepEqual(path(), [3, 2]);
  action("restart");
  confirm();
  reply(resumed, 0);
  assert.deepEqual(path(), []);
  const paused = pending.at(-1);
  session.pause();
  reply(paused, 0);
  assert.deepEqual(path(), []);
  session.resume();
  for (const [i, col] of moves("0101010").entries()) {
    if (i % 2 === 0) reply(pending.at(-1), col);
    else columns()[col].events.click();
  }
  assert.equal(data().status, "won");
  const record = data().matchHistory[0];
  assert.equal(record.winner, 1);
  action("setup");
  replay.onStart(record);
  replay.onFrame(record.path.slice(0, 4));
  replay.onExit();
  assert.deepEqual(path(), record.path);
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
    worker.postMessage({ state: position("63525"), difficulty: "hard" });
    assert.equal(await answer, 1);
  } finally {
    await worker.terminate();
  }
  verifySession();
  console.log(
    "Connect Four rules, tactics, worker, session lifecycle, archive, locales and offline assets passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
