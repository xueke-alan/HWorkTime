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
const id = "game-quoridor",
  entry = app.games.get(id);
assert.ok(entry?.lazy);
entry.rules.forEach(load);
load(entry.source);
load("assets/js/services/game-archive.js");
assert.equal(typeof app.games.get(id).create, "function");
assert.match(read(entry.style), /\.quoridor-slot/);
const shell = { self: {} };
vm.runInNewContext(read("offline-shell.js"), shell);
const manifest = shell.self.WORKTIME_SHELL;
const assets = [
  ...manifest.apps.find((a) => a.id === id).files,
  ...manifest.assets,
].map((url) => url.split("?")[0]);
for (const file of [
  entry.source,
  entry.style,
  ...entry.rules,
  ...entry.offline,
])
  assert.ok(assets.includes(file), file);
for (const locale of ["zh-CN", "en", "ja", "ko", "zh-TW", "zh-HK"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  for (const name of [
    "name",
    "description",
    "first",
    "second",
    "normal",
    "turn",
    "rules",
    "blue",
    "red",
    "horizontal",
    "vertical",
    "walk",
    "routes",
    "invalidWall",
    "confirmWall",
    "walls",
    "steps",
  ])
    assert.ok(
      app.data.locales[locale]["games.quoridor." + name],
      locale + "/" + name,
    );
}

const R = app.games.quoridorRules,
  ai = app.games.quoridorAI,
  archive = app.services.gameArchive;
const initial = R.create(),
  H = (i) => R.wall(i, false),
  V = (i) => R.wall(i, true);
assert.deepEqual(Array.from(R.steps(initial)), [67, 77, 75]);
const withPawns = (pawns, path = []) => ({ ...R.replay(path), pawns, turn: 1 });
assert.deepEqual(Array.from(R.steps(withPawns([40, 31]))), [22, 41, 49, 39]);
assert.deepEqual(
  Array.from(R.steps(withPawns([40, 31], [H(19)]))),
  [32, 30, 41, 49, 39],
);
assert.deepEqual(
  Array.from(R.steps(withPawns([40, 31], [H(19), V(28)]))),
  [30, 49, 39],
);
assert.deepEqual(Array.from(R.steps(withPawns([13, 4]))), [5, 3, 14, 22, 12]);
assert.deepEqual(
  Array.from(R.steps(withPawns([40, 31], [H(27)]))),
  [41, 49, 39],
);
assert.equal(R.route(initial, 1).length, 9);
const projected = R.preview(initial, H(59));
assert.ok(R.route(projected, 1).length > 9);
assert.deepEqual(Array.from(initial.stock), [10, 10]);
assert.equal(initial.walls.length, 0);
const firstWall = R.move(initial, H(59));
assert.deepEqual(Array.from(firstWall.stock), [9, 10]);
assert.equal(firstWall.turn, -1);
for (const action of [H(59), H(60), V(59), 209, -1, 1.5, "67", null])
  assert.equal(R.move(firstWall, action), null);
assert.ok(R.move(firstWall, H(61)));
assert.equal(R.move({ ...initial, stock: [0, 10] }, V(15)), null);
// These two walls would seal the bottom-right pair of cells against the board edges.
const pocket = withPawns([80, 4], [H(63)]);
assert.equal(R.preview(pocket, V(62)), null);
assert.equal(R.preview({ ...pocket, turn: -1 }, V(62)), null);
const winPath = [67, 3, 58, 4, 49, 3, 40, 4, 31, 3, 22, 4, 13, 3, 4];
const won = R.replay(winPath);
assert.equal(won.winner, 1);
assert.equal(won.status, "won");
assert.equal(R.move(won, H(1)), null);
assert.equal(R.replay([...winPath, 12]), null);
for (const level of ["easy", "normal", "hard"]) {
  for (const state of [initial, firstWall, withPawns([40, 31], [H(19)])])
    assert.ok(R.move(state, ai.choose(R, state, level)));
  assert.equal(ai.choose(R, R.replay(winPath.slice(0, -1)), level), 4);
  assert.equal(ai.choose(R, won, level), null);
  let game = initial;
  while (!game.winner && game.path.length < 160) {
    game = R.move(game, ai.choose(R, game, level));
    assert.ok(game);
  }
  assert.ok(game.winner, level + " self-play must reach a goal row");
}
for (const mode of ["local", "ai"]) {
  const config = { mode, difficulty: "hard", human: -1 };
  for (const path of [[H(59), V(15), 75], winPath]) {
    const save = {
      version: 1,
      state: { ...config, path },
      matchSession: archive.newMatchSession(),
    };
    archive.recordMatch(save, id, config, path);
    archive.recordMatch(save, id, config, path);
    const restored = archive.normalize(id, JSON.parse(JSON.stringify(save)));
    assert.deepEqual(
      structuredClone(R.restoreMatch(restored.state)),
      structuredClone(R.replay(path)),
    );
    assert.equal(restored.matchHistory?.length || 0, path === winPath ? 1 : 0);
  }
  assert.throws(() =>
    archive.normalize(id, { version: 1, state: { ...config, path: [67, 67] } }),
  );
}
async function verifyWorker() {
  const script = await ai.createWorker().script.text();
  let selected;
  const worker = {
    self: {
      postMessage(action) {
        selected = action;
      },
    },
  };
  vm.runInNewContext(script, worker);
  worker.self.onmessage({ data: initial });
  assert.equal(selected, ai.choose(R, initial, "hard"));
}
function verifySession() {
  const noop = () => {};
  const nodes = [],
    motions = [],
    timers = new Map(),
    values = new Map();
  let sequence = 0,
    prompt,
    playback,
    latestWorker;
  function element() {
    const el = {
      children: [],
      dataset: {},
      events: {},
      attributes: {},
      style: { setProperty: noop },
      getAnimations() {
        return [];
      },
      animate(frames, options) {
        motions.push({ side: this.dataset.side, frames, options });
      },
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
    };
    nodes.push(el);
    return el;
  }
  Object.assign(context, {
    document: Object.assign(element(), { createElementNS: element }),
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
  app.ui = {
    native: { createElement: element, setGroup: noop },
  };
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
      return { render: noop, pause: noop, dispose: noop };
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
  const resultImage = () => find("quoridor-result").children[0].children[0];
  const choose = (label) =>
    nodes
      .find((el) => el.events.click && !el.hidden && el.textContent === label)
      .events.click();

  const runTimer = () => {
    assert.equal(timers.size, 1);
    const [[k, fn]] = timers;
    timers.delete(k);
    fn();
  };
  const click = (el) => el.events.click();
  let game = mount();
  choose("Hard");
  click(
    nodes.find((el) => el.dataset.pickerAction === "start--1" && !el.hidden),
  );
  runTimer();
  const stale = latestWorker;
  click(find("quoridor-actions").children[0]);
  prompt.onConfirm();
  stale.onmessage({ data: 67 });
  assert.deepEqual(saved().state.path, []);
  runTimer();
  latestWorker.onmessage({ data: 67 });
  assert.deepEqual(saved().state.path, [67]);
  assert.equal(motions.length, 1);
  assert.equal(motions[0].side, 1);
  assert.equal(motions[0].frames.length, 2);
  game.dispose();
  values.clear();
  game = mount();
  choose(app.data.locales.en["games.uttt.local"]);
  click(
    nodes.find((el) => el.dataset.pickerAction === "start-0" && !el.hidden),
  );
  const slot = (i) => nodes.filter((el) => el.className === "quoridor-slot")[i];
  const cell = (i) => nodes.filter((el) => el.className === "quoridor-cell")[i];
  const placed = () => find("quoridor-walls").children;
  const board = find("quoridor-board");
  const pieces = board.children.filter(
    (el) => el.className === "quoridor-pawn",
  );
  assert.deepEqual(
    pieces.map((el) => el.dataset.side),
    [1, -1],
  );
  assert.equal(board.dataset.turn, 1);
  assert.equal(cell(67).dataset.legal, true);
  choose("How to play");
  assert.equal(find("quoridor-guide").hidden, false);
  choose("How to play");
  assert.equal(find("quoridor-guide").hidden, true);
  choose("Horizontal wall");
  slot(59).events.pointerenter({ pointerType: "mouse" });
  assert.equal(placed()[0].dataset.kind, "hover");
  slot(59).events.pointerleave();
  assert.equal(placed().length, 0);
  slot(59).events.pointerenter({ pointerType: "touch" });
  assert.equal(placed().length, 0);
  click(slot(59));
  assert.equal(placed()[0].dataset.kind, "preview");
  choose("Show routes");
  const routes = nodes.find((el) => el.attributes.class === "quoridor-routes");
  routes.children.forEach((line, i) => {
    const squares = line.attributes.points.split(" ").map((point) => {
      const [x, y] = point.split(",").map(Number);
      return (x - 20) / 40 + (9 * (y - 20)) / 40;
    });
    assert.deepEqual(squares, Array.from(R.route(projected, i === 0 ? 1 : -1)));
  });
  assert.notEqual(
    routes.children[0].attributes.transform,
    routes.children[1].attributes.transform,
  );
  slot(35).events.pointerenter({ pointerType: "mouse" });
  assert.equal(placed()[0].dataset.kind, "hover");
  slot(35).events.pointerleave();
  assert.equal(placed()[0].dataset.kind, "preview");
  choose("Show routes");
  assert.equal(routes.style.display, "none");
  choose("Move pawn");
  assert.equal(placed().length, 0);
  assert.deepEqual(saved().state.path, []);
  choose("Horizontal wall");
  click(slot(59));
  click(slot(59));
  click(slot(59));
  assert.deepEqual(saved().state.path, [H(59)]);
  assert.equal(board.dataset.turn, -1);
  assert.equal(placed()[0].dataset.side, 1);
  choose("Vertical wall");
  slot(59).events.pointerenter({ pointerType: "mouse" });
  assert.equal(placed().at(-1).dataset.kind, "invalid");
  click(slot(59));
  click(slot(59));
  assert.equal(placed().at(-1).dataset.kind, "invalid");
  assert.deepEqual(saved().state.path, [H(59)]);
  game.dispose();
  game = mount();
  assert.equal(placed().length, 1);
  assert.equal(placed()[0].dataset.side, 1);
  assert.equal(motions.length, 1);
  click(cell(13));
  assert.deepEqual(saved().state.path, [H(59), 13]);
  assert.equal(motions.at(-1).side, -1);
  choose("Horizontal wall");
  click(slot(35));
  click(slot(35));
  choose("Vertical wall");
  click(slot(15));
  click(slot(15));
  const owners = () => placed().map((el) => el.dataset.side);
  assert.deepEqual(owners(), [1, 1, -1]);
  game.dispose();
  game = mount();
  assert.deepEqual(owners(), [1, 1, -1]);
  const archived = saved().state;
  playback.onStart({ config: archived });
  playback.onFrame(archived.path.slice(0, 1));
  assert.deepEqual(owners(), [1]);
  const replayMotionCount = motions.length;
  playback.onFrame(archived.path.slice(0, 2));
  assert.equal(motions.length, replayMotionCount + 1);
  assert.equal(motions.at(-1).side, -1);
  playback.onFrame(archived.path);
  assert.deepEqual(owners(), [1, 1, -1]);
  playback.onExit();
  game.dispose();
  for (const [path, landing] of [
    [[67, 13, 58, 22, 49, 31, 40], 49],
    [[...winPath.slice(0, 13), H(32)], 3],
  ]) {
    values.set(
      key,
      JSON.stringify({
        version: 1,
        state: { mode: "local", human: 1, difficulty: "normal", path },
      }),
    );
    game = mount();
    const before = motions.length;
    click(cell(landing));
    assert.equal(motions.length, before + 1);
    assert.equal(motions.at(-1).frames.length, 3);
    assert.equal(motions.at(-1).frames[1].offset, 0.5);
    game.dispose();
  }
  values.set(
    key,
    JSON.stringify({
      version: 1,
      state: {
        mode: "local",
        difficulty: "normal",
        human: 1,
        path: winPath.slice(0, -1),
      },
    }),
  );
  game = mount();
  click(cell(4));
  assert.equal(saved().matchHistory.length, 1);
  const before = values.get(key);
  playback.onStart(saved().matchHistory[0]);
  playback.onFrame(winPath.slice(0, 3));
  playback.onExit();
  resultImage().events.load();
  assert.equal(find("quoridor-result").hidden, true);
  assert.equal(values.get(key), before);
  game.dispose();

  values.set(
    key,
    JSON.stringify({
      version: 1,
      state: {
        mode: "ai",
        difficulty: "hard",
        human: -1,
        path: winPath.slice(0, -1),
      },
    }),
  );
  game = mount();
  const result = find("quoridor-result");
  runTimer();
  latestWorker.onmessage({ data: 4 });
  assert.equal(result.hidden, true, "Wait for the defeat image to load");
  const loss = resultImage();
  assert.match(loss.src, /loss-brush\.png$/);
  loss.events.load();
  assert.equal(result.hidden, false);
  runTimer();
  assert.equal(result.hidden, true);

  click(find("quoridor-actions").children[1]);
  click(
    nodes.find((el) => el.dataset.pickerAction === "start-1" && !el.hidden),
  );
  winPath.forEach((action, turn) => {
    if (turn % 2 === 0) click(cell(action));
    else {
      runTimer();
      latestWorker.onmessage({ data: action });
    }
  });
  assert.equal(result.hidden, true, "Wait for the victory image to load");
  const win = resultImage();
  assert.notEqual(win, loss);
  assert.match(win.src, /win-brush\.png$/);
  assert.equal(timers.size, 0);
  win.events.load();
  assert.equal(result.hidden, false);
  runTimer();
  assert.equal(result.hidden, true);
  game.dispose();
  assert.equal(timers.size, 0);
}
verifyWorker()
  .then(() => {
    verifySession();
    console.log(
      "Quoridor rules, wall previews, search, session lifecycle, archives, locales and offline assets verified.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
