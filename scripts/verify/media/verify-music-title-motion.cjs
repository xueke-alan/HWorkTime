"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
let files = [
  ts.transpileModule(read("src/music/playback.tsx"), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
];
if (process.argv.includes("--published")) {
  const directory = "_site/workspace/assets";
  files = fs
    .readdirSync(path.join(root, directory))
    .filter((name) => name.endsWith(".js"))
    .map((name) => read(`${directory}/${name}`));
}
let effectCode;
for (const file of files.filter((file) =>
  file.includes("site-music-name-track"),
)) {
  const tree = ts.createSourceFile(
    "playback.js",
    file,
    ts.ScriptTarget.ES2022,
    true,
  );
  function visit(node) {
    if (ts.isFunctionLike(node) && node.parameters.length === 4) {
      const body = node.getText(tree);
      if (
        body.includes("is-scrolling") &&
        body.includes("visibilitychange") &&
        body.includes("ResizeObserver")
      )
        effectCode = body;
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}
assert(effectCode, "Workspace includes the music name observer");
let sequence = 0;
const frames = new Map();
const observers = [];
const effects = [];
const document = new EventTarget();
document.hidden = false;
document.defaultView = {
  requestAnimationFrame(run) {
    const id = ++sequence;
    frames.set(id, run);
    return id;
  },
  cancelAnimationFrame: (id) => frames.delete(id),
};
const classes = new Set();
const container = {
  ownerDocument: document,
  isConnected: true,
  clientWidth: 80,
  classList: {
    toggle: (name, active) =>
      active ? classes.add(name) : classes.delete(name),
    remove: (name) => classes.delete(name),
  },
};
let width = 240;
const original = { getBoundingClientRect: () => ({ width }) };
const track = {
  animate(keyframes, options) {
    const effect = {
      keyframes,
      options,
      cancel() {
        this.cancelled = true;
      },
    };
    effects.push(effect);
    return effect;
  },
};
const observe = vm.runInNewContext(`(${effectCode})`, {
  ResizeObserver: class {
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
  },
});
function paint() {
  for (const [id, frame] of [...frames]) {
    frames.delete(id);
    frame();
  }
}
let dispose = observe(container, track, original, true);
paint();
assert.equal(effects[0].keyframes.at(-1).transform, "translateX(-264px)");
observers[0].callback();
observers[0].callback();
assert.equal(frames.size, 1);
paint();
assert.equal(
  effects.length,
  1,
  "Routine playback measurements do not restart the title",
);
document.hidden = true;
document.dispatchEvent(new Event("visibilitychange"));
assert(effects[0].cancelled);
assert(!classes.has("is-scrolling"));
document.hidden = false;
document.dispatchEvent(new Event("visibilitychange"));
paint();
assert.equal(effects.length, 2);
const oldMeasurement = observers[0].callback;
dispose();
width = 24;
dispose = observe(container, track, original, true);
oldMeasurement();
paint();
assert.equal(
  effects.length,
  2,
  "A short replacement stays still after old resize callbacks",
);
width = 140;
observers.at(-1).callback();
paint();
assert.equal(effects.length, 3);
container.clientWidth = 180;
observers.at(-1).callback();
paint();
assert(effects.at(-1).cancelled);
assert(!classes.has("is-scrolling"));
dispose();
assert(observers.every((observer) => observer.disconnected));
assert.equal(frames.size, 0);
console.log(
  "Footer track title motion verified with unchanged measurements, backgrounding, replacement, widening and disposal.",
);
