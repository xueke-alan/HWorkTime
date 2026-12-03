"use strict";
const { setupDouble } = require("../../lib/level-picker-view-double.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { resolveObjectURL } = require("node:buffer");
const { randomUUID } = require("node:crypto");
const root = path.resolve(process.argv[2] || ".");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const app = { data: {}, games: {}, services: {} };
const context = vm.createContext({
  WorkTimeApp: app,
  performance,
  window: { crypto: { randomUUID } },
  URL,
  Blob,
  Worker: class {
    constructor(url) {
      this.script = resolveObjectURL(url);
    }
  },
});
const load = (file) => vm.runInContext(read(file), context, { filename: file });
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const id = "game-dots-and-boxes",
  entry = app.games.get(id);
assert.ok(entry?.lazy);
entry.rules.forEach(load);
load(entry.source);
load("assets/js/services/game-archive.js");
assert.equal(typeof app.games.get(id).create, "function");
assert.match(read(entry.style), /\.dots-edge/);
const shell = { self: {} };
vm.runInNewContext(read("offline-shell.js"), shell);
const manifest = shell.self.WORKTIME_SHELL;
const assets = [
  ...manifest.apps.find((a) => a.id === id).files,
  ...manifest.assets,
].map((url) => url.split("?")[0]);
for (const file of [entry.source, entry.style, ...entry.rules])
  assert.ok(assets.includes(file), file);
for (const locale of ["zh-CN", "en", "ja", "ko", "zh-TW", "zh-HK"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  assert.ok(app.data.locales[locale]["games.uttt.undo"], locale + "/undo");
  for (const name of [
    "name",
    "description",
    "first",
    "second",
    "normal",
    "again",
    "turn",
    "rules",
    "edge",
    "blue",
    "red",
    "open",
    "size",
  ])
    assert.ok(
      app.data.locales[locale]["games.dots." + name],
      locale + "/" + name,
    );
}
const R = app.games.dotsRules,
  ai = app.games.dotsAI,
  archive = app.services.gameArchive;
const omit = (missing) =>
  R.replay(
    3,
    Array.from({ length: 24 }, (_, i) => i).filter((i) => !missing.includes(i)),
  );
for (const size of [3, 4, 5]) {
  const initial = R.create(size);
  assert.equal(initial.edges.length, 2 * size * (size + 1));
  assert.equal(initial.owners.length, size * size);
  const layout = R.layout(size);
  assert.equal(layout.filter((e) => e.boxes.length === 1).length, 4 * size);
  for (const level of ["easy", "normal"]) {
    let board = initial;
    while (board.status === "playing") {
      const next = R.move(
        board,
        ai.choose(R, board, level, 0, () => 0),
      );
      assert.ok(next);
      assert.equal(
        next.scores[0] + next.scores[1],
        next.owners.filter(Boolean).length,
      );
      if (next.status === "playing")
        assert.equal(next.turn, next.gain ? board.turn : -board.turn);
      board = next;
    }
    assert.equal(board.scores[0] + board.scores[1], size * size);
    assert.deepEqual(R.replay(size, board.path), board);
    assert.equal(ai.choose(R, board, level), null);
  }
  assert.equal(initial.path.length, 0);
  for (const value of [-1, initial.edges.length, 0.1, "1"])
    assert.equal(R.move(initial, value), null);
  assert.equal(R.replay(size, [0, 0]), null);
}
const pair = omit([13]);
const double = R.move(pair, 13);
assert.equal(double.gain, 2);
assert.deepEqual(Array.from(double.owners.slice(0, 2)), [pair.turn, pair.turn]);
const forced = omit([11, 23, 16, 17, 18, 19]);
assert.ok([11, 23].includes(ai.choose(R, forced, "normal")));
const sacrifice = omit([12, 13, 16, 17, 18, 19]);
assert.equal(ai.choose(R, sacrifice, "normal"), 13);
assert.equal(ai.choose(R, sacrifice, "hard", 0), 13);
assert.equal(ai.choose(R, sacrifice, "hard"), 12);
const safeBoard = R.replay(3, [0, 12]);
const safe = ai.choose(R, safeBoard, "normal");
assert.ok(![3, 13].includes(safe));
const drawPath = [
  35, 17, 34, 5, 9, 7, 18, 30, 22, 25, 33, 23, 21, 28, 37, 27, 24, 38, 1, 12,
  16, 2, 15, 0, 32, 6, 11, 31, 29, 10, 13, 39, 19, 14, 36, 4, 3, 26, 20, 8,
];
const draw = R.replay(4, drawPath);
assert.deepEqual(Array.from(draw.scores), [8, 8]);
assert.equal(draw.status, "draw");
for (const board of [double, draw]) {
  const config = {
    size: board.size,
    mode: "local",
    difficulty: "hard",
    human: -1,
  };
  const save = {
    version: 1,
    state: { ...config, path: board.path },
    matchSession: archive.newMatchSession(),
  };
  archive.recordMatch(save, id, config, board.path);
  archive.recordMatch(save, id, config, board.path);
  const restored = archive.normalize(id, JSON.parse(JSON.stringify(save)));
  assert.deepEqual(R.restoreMatch(restored.state), board);
  assert.equal(restored.matchHistory.length, 1);
  assert.equal(restored.matchHistory[0].config.size, board.size);
  assert.equal(restored.matchHistory[0].winner, board.winner);
  assert.throws(() =>
    archive.normalize(id, { ...save, state: { ...save.state, path: [1, 1] } }),
  );
}
async function verifyWorker() {
  const source = await ai.createWorker().script.text();
  let selected;
  const worker = {
    self: {
      postMessage(edge) {
        selected = edge;
      },
    },
    performance,
  };
  vm.runInNewContext(source, worker);
  worker.self.onmessage({ data: sacrifice });
  assert.equal(selected, 12);
  verifySession();
  console.log(
    "Dots and Boxes verified: board sizes, scoring, undo, AI, worker, archive, six locales and offline assets.",
  );
}
// Drive the registered UI with an in-memory view, storage and timer queue.
function verifySession() {
  const noop = () => {};
  const nodes = [],
    timers = new Map(),
    values = new Map();
  let sequence = 0,
    prompt,
    playback,
    replaying = false,
    latestWorker;
  function element() {
    const el = {
      children: [],
      dataset: {},
      events: {},
      attributes: {},
      style: { setProperty: noop },
      classList: { toggle: noop },
      append(child) {
        this.children.push(child);
      },
      replaceChildren() {
        this.children = [];
      },
      setAttribute(key, value) {
        this.attributes[key] = value;
      },
      addEventListener(type, run) {
        this.events[type] = run;
      },
      focus: noop,
      remove: noop,
      closest() {
        return this.dataset.edge === undefined ? null : this;
      },
    };
    nodes.push(el);
    return el;
  }
  Object.assign(context, {
    document: element(),
    setTimeout(fn) {
      timers.set(++sequence, fn);
      return sequence;
    },
    clearTimeout(key) {
      timers.delete(key);
    },
    Worker: class {
      constructor() {
        latestWorker = this;
      }
      postMessage() {}
      terminate() {}
    },
  });
  app.ui = { native: { createElement: element, setGroup: noop } };
  app.i18n = {
    t(key, params = {}) {
      return app.data.locales.en[key].replace(
        /\{(\w+)\}/g,
        (_, name) => params[name],
      );
    },
  };
  Object.assign(app.games, {
    createGameSetup: (options) => setupDouble(options, element),
    createRestartPrompt(options) {
      prompt = options;
      return { open: options.onOpen, isOpen: () => false };
    },
    createCompletionHistory(options) {
      playback = options;
      return {
        get active() {
          return replaying;
        },
        render: noop,
        pause: noop,
        dispose: noop,
      };
    },
  });
  const key = archive.keys[id];
  app.services.gameArchive = {
    ...archive,
    session: () => ({
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
    }),
  };
  const saved = () => JSON.parse(values.get(key));
  const mount = () => {
    nodes.length = 0;
    return app.games
      .get(id)
      .create({ container: element(), signal: new AbortController().signal });
  };
  const find = (cls) => nodes.find((el) => el.className === cls);
  const choose = (label) =>
    nodes
      .find((el) => el.events.click && !el.hidden && el.textContent === label)
      .events.click();
  const undo = () =>
    find("dots-actions").children.find((el) => el.textContent === "Undo");
  const score = () =>
    find("dots-scores").children.map((row) => row.children.at(-1).textContent);
  const boardEdge = (index) =>
    find("dots-board").children.find((el) => Number(el.dataset.edge) === index);
  const boardClick = (index) => {
    find("dots-board").events.click({ target: boardEdge(index) });
  };
  const runTimer = () => {
    assert.equal(timers.size, 1);
    const [[key, fn]] = timers;
    timers.delete(key);
    fn();
  };
  let game = mount();
  choose("3 × 3");
  choose("Hard");
  nodes.find((el) => el.dataset.pickerAction === "start--1").events.click();
  assert.equal(saved().state.human, -1);
  assert.equal(undo().disabled, true);
  boardClick(1);
  assert.equal(saved().state.path.length, 0);
  runTimer();
  const stale = latestWorker;
  game.pause();
  stale.onmessage({ data: 0 });
  assert.equal(saved().state.path.length, 0);
  game.resume();
  runTimer();
  latestWorker.onmessage({ data: 0 });
  assert.equal(undo().disabled, true);
  undo().events.click();
  assert.deepEqual(saved().state.path, [0]);
  boardClick(1);
  runTimer();
  const undone = latestWorker;
  assert.equal(undo().disabled, false);
  undo().events.click();
  undone.onmessage({ data: 2 });
  assert.deepEqual(saved().state.path, [0]);
  assert.equal(undo().disabled, true);
  assert.equal(boardEdge(1).tabIndex, 0);
  assert.equal(boardEdge(1).attributes["aria-disabled"], "false");
  assert.equal(timers.size, 0);
  boardClick(1);
  runTimer();
  const replaced = latestWorker;
  find("dots-actions").children[0].events.click();
  prompt.onConfirm();
  replaced.onmessage({ data: 2 });
  assert.equal(saved().state.path.length, 0);
  game.dispose();
  assert.equal(timers.size, 0);
  const config = { size: 3, mode: "local", human: 1, difficulty: "normal" };
  const opening = [0, 3, 12, 2, 5, 14];
  values.set(
    key,
    JSON.stringify({
      version: 1,
      state: { ...config, mode: "ai", difficulty: "hard", path: opening },
    }),
  );
  game = mount();
  boardClick(1);
  for (const edge of [13, 15, 6]) {
    runTimer();
    latestWorker.onmessage({ data: edge });
  }
  assert.deepEqual(score(), [0, 2]);
  undo().events.click();
  assert.deepEqual(saved().state.path, opening);
  assert.deepEqual(score(), [0, 0]);
  assert.equal(boardEdge(1).attributes["aria-disabled"], "false");
  assert.equal(timers.size, 0);
  game.dispose();
  game = mount();
  assert.deepEqual(score(), [0, 0]);
  assert.equal(boardEdge(14).dataset.side, -1);
  assert.equal(boardEdge(13).dataset.side, 0);
  game.dispose();
  const hover = (edge) => {
    const board = find("dots-board");
    board.events.pointerover({ target: boardEdge(edge), pointerType: "mouse" });
  };
  const previews = () =>
    nodes.filter((el) => el.className === "dots-box" && el.dataset.preview);
  values.set(
    key,
    JSON.stringify({ version: 1, state: { ...config, path: [0, 12, 3] } }),
  );
  game = mount();
  const pending = values.get(key);
  hover(13);
  assert.deepEqual(
    previews().map((el) => el.dataset.preview),
    ["-1"],
  );
  assert.equal(previews()[0], find("dots-box"));
  hover(1);
  assert.equal(previews().length, 0);
  hover(13);
  find("dots-board").events.pointerout();
  assert.equal(previews().length, 0);
  assert.equal(values.get(key), pending);
  game.dispose();
  values.set(
    key,
    JSON.stringify({ version: 1, state: { ...config, path: pair.path } }),
  );
  game = mount();
  hover(13);
  assert.deepEqual(
    previews().map((el) => el.dataset.preview),
    Array(2).fill(String(pair.turn)),
  );
  boardClick(13);
  assert.equal(previews().length, 0);
  assert.equal(saved().matchHistory.length, 1);
  assert.equal(find("dots-status").textContent.includes("wins"), true);
  const before = values.get(key),
    record = saved().matchHistory[0];
  replaying = true;
  playback.onStart(record);
  playback.onFrame(record.path.slice(0, 1));
  assert.equal(undo().disabled, true);
  undo().events.click();
  replaying = false;
  playback.onExit();
  assert.equal(values.get(key), before);
  assert.equal(undo().disabled, false);
  undo().events.click();
  assert.deepEqual(saved().state.path, Array.from(pair.path));
  assert.deepEqual(score(), Array.from(pair.scores));
  assert.equal(boardEdge(13).attributes["aria-disabled"], "false");
  assert.equal(find("dots-board").dataset.turn, pair.turn);
  assert.deepEqual(saved().matchHistory, [record]);
  assert.equal(saved().matchSession.recorded, false);
  boardClick(13);
  assert.equal(saved().matchHistory.length, 2);
  assert.equal(saved().matchSession.recorded, true);
  assert.equal(timers.size, 0);
  game.dispose();
}
verifyWorker().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
