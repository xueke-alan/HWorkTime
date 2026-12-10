"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const read = (name) =>
  fs.readFileSync(
    path.join(root, published ? "_site" : "", "assets/js/games", name + ".js"),
    "utf8",
  );

function setup(immediate = false) {
  const f = fixture();
  const signal = new AbortController();
  const writes = [];
  let game;
  Object.defineProperty(f.Node.prototype, "id", {
    get() {
      return this.getAttribute("id") || "";
    },
    set(value) {
      this.setAttribute("id", value);
    },
  });
  f.Node.prototype.replaceChildren = function (...nodes) {
    for (const child of [...this.children]) child.remove();
    this.append(
      ...nodes.flatMap((node) =>
        node.tagName === "FRAGMENT" ? [...node.children] : [node],
      ),
    );
  };
  f.document.createDocumentFragment = () => new f.Node("fragment");
  f.document.createElementNS = (_namespace, name) => new f.Node(name);
  f.document.createTextNode = (nodeValue) =>
    Object.assign(new f.Node("text"), { nodeValue });
  Object.defineProperty(f.Node.prototype, "firstChild", {
    get() {
      return this.children[0];
    },
  });
  f.context.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  f.context.setTimeout = f.window.setTimeout;
  f.context.clearTimeout = f.window.clearTimeout;
  f.app.ui.native = {
    createElement: f.document.createElement,
    createBadge: () => new f.Node("span"),
    setGroup() {},
  };
  f.app.games = { register: (value) => (game = value) };
  const rows = ["#######", "#@$ . #", "#     #", "#######"];
  f.app.data = {
    sokoban: {
      chapters: [{ id: "first", skin: "forest" }],
      levels: Array.from({ length: 20 }, (_, i) => ({ id: `test-${i}`, rows })),
    },
  };
  f.app.services = {
    gameArchive: {
      keys: { "game-sokoban": "worktime.games.sokoban.v1" },
      session: () => ({
        getItem: () => null,
        setItem: (_key, value) => writes.push(JSON.parse(value)),
      }),
      addCompletion(record, id, moves) {
        (record.completionHistory[id] ??= []).push(moves);
      },
    },
  };
  for (const name of ["ui", "sokoban-rules", "sokoban"])
    vm.runInContext(read(name), f.context);
  f.app.games.createIcon = () => new f.Node("svg");
  let picker;
  f.app.games.createLevelPicker = (options) => {
    picker = require("../../lib/level-picker-view-double.cjs").pickerDouble(
      options,
      (tag) => new f.Node(tag),
      (text) => Object.assign(new f.Node("text"), { nodeValue: text }),
    );
    return picker;
  };
  f.app.games.createCompletionHistory = () => ({
    render() {},
    pause() {},
    dispose() {},
  });
  f.app.games.createRestartCover = () => () => {};
  if (immediate) {
    const animate = f.app.ui.animationCompat.animate;
    f.app.ui.animationCompat.animate = (...args) => {
      const effect = animate(...args);
      effect.finish();
      return effect;
    };
  }
  const session = game.create({ container: f.root, signal: signal.signal });
  const scope = f.root.querySelector(".game-sokoban");
  const action = (name) => {
    if (name === "level-0") {
      picker.data.onSelectLevel("test-0", scope);
      return;
    }
    const button = scope
      .querySelectorAll("button")
      .find((button) => button.dataset.sokobanAction === name);
    assert(button, name);
    button.dispatchEvent({ type: "click" });
  };
  const saved = () => writes.at(-1);
  const path = () => saved().drafts["test-0"].path;
  action("level-0");
  const board = scope.querySelector(".sokoban-board");
  const pieces = () =>
    board.children
      .filter((node) => node.dataset.piece)
      .map((node) => [
        node.dataset.piece,
        node.style.gridColumn,
        node.style.gridRow,
      ]);
  return { ...f, session, signal, writes, scope, saved, action, path, pieces };
}

async function verifyKlotskiHandoff() {
  const source = read("klotski");
  const factory = acorn.parse(source, { ecmaVersion: "latest" }).body[1]
    .expression.arguments[0];
  const create = factory.properties.find(
    (property) => property.key.name === "create",
  ).value;
  const code = create.body.body.filter((node) =>
    ["finishWin", "stopWin"].includes(node.id?.name),
  );
  assert.equal(code.length, 2);
  const frame = fixture();
  const moves = new frame.Node("div");
  const cover = new frame.Node("div");
  const board = new frame.Node("div");
  let shown = 0;
  let focused = 0;
  const state = {
    pieceButtons: [moves],
    cover,
    boardHost: board,
    compat: frame.app.ui.animationCompat,
    winRevision: 1,
    winPending: true,
    escaped: false,
    disposed: false,
    paused: false,
    choosing: false,
    visible: true,
    escapeAnimation: null,
    coverAnimation: null,
    renderResult: () => shown++,
    resultView: { focus: () => focused++ },
  };
  vm.createContext(state);
  vm.runInContext(
    code.map((node) => source.slice(node.start, node.end)).join("\n"),
    state,
  );
  const settle = Promise.withResolvers();
  const first = state.finishWin(1, { finished: settle.promise });
  assert.equal(
    frame.effects.length,
    0,
    "The win waits for the last real piece movement",
  );
  settle.resolve();
  await new Promise(setImmediate);
  assert.equal(frame.effects[0].element, moves);
  state.stopWin();
  await first;
  assert.equal(
    shown + focused,
    0,
    "Leaving midway cannot open or focus a stale win cover",
  );
  const final = state.finishWin(state.winRevision);
  frame.effects.at(-1).finish();
  await final;
  assert.equal(frame.effects.at(-1).element, cover);
  assert.equal(shown, 1);
  assert.equal(focused, 1);
  state.stopWin();
  assert(frame.effects.at(-1).cancelled);
}

async function verify() {
  const f = setup();
  const baseline = f.pieces();
  const writes = f.writes.length;
  f.action("l");
  assert.equal(f.effects.length, 0);
  assert.equal(f.writes.length, writes);
  f.action("r");
  const push = f.effects.slice();
  assert.deepEqual(
    push.map((effect) => effect.element.dataset.piece),
    ["player", "box-0"],
  );
  assert(
    push.every(
      (effect) => effect.startTime === 100 && effect.options.duration === 120,
    ),
  );
  assert.equal(f.path().length, 1);
  f.action("r");
  f.action("undo");
  assert(push.every((effect) => effect.cancelled));
  assert.equal(f.path().length, 0);
  assert.deepEqual(f.pieces(), baseline);
  await new Promise(setImmediate);
  assert.equal(f.path().length, 0, "Obsolete tap cannot replay after undo");
  f.effects.forEach((effect) => effect.finish());
  await new Promise(setImmediate);
  f.action("r");
  f.action("restart");
  f.action("reset");
  assert.deepEqual(f.pieces(), baseline);
  assert.equal(f.path().length, 0);
  f.action("r");
  f.action("r");
  f.action("choose");
  await new Promise(setImmediate);
  assert.equal(f.saved().current, null);
  assert.equal(
    f.path().length,
    1,
    "Returning to the catalog keeps only committed steps",
  );
  f.action("level-0");
  f.action("r");
  assert(f.scope.classList.contains("is-won"));
  assert.equal(f.saved().completionHistory["test-0"].length, 1);
  const direct = setup(true);
  direct.action("r");
  await new Promise(setImmediate);
  direct.action("r");
  assert.deepEqual(f.pieces(), direct.pieces());
  assert.deepEqual(f.saved(), direct.saved());
  f.signal.abort();
  const beforeDispose = f.writes.length;
  assert(f.effects.filter((effect) => !effect.done).length === 0);
  await new Promise(setImmediate);
  assert.equal(f.writes.length, beforeDispose);
  direct.signal.abort();
  f.session.dispose();
  direct.session.dispose();
  await verifyKlotskiHandoff();
  console.log(
    "Sokoban rules and real session agree across moving undo, restart, catalog return, abort and immediate visual completion.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
