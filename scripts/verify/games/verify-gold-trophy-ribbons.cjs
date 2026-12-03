"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const native = require("@napi-rs/canvas");
const root = path.resolve(__dirname, "../../..");
const frames = new Map();
const windowEvents = new Map();
const documentEvents = new Map();
let nextFrame = 0,
  clock = 0,
  observe,
  disconnected = false,
  seed = 17;
const random = Object.create(Math);
random.random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const viewport = {
  Promise,
  devicePixelRatio: 1,
  requestAnimationFrame: (callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  },
  cancelAnimationFrame: (id) => frames.delete(id),
  addEventListener: (name, callback) => windowEvents.set(name, callback),
  removeEventListener: (name) => windowEvents.delete(name),
};
const children = [];
const host = {
  clientWidth: 240,
  clientHeight: 300,
  prepend: (canvas) => children.unshift(canvas),
};
const document = {
  hidden: false,
  createElement(name) {
    assert.equal(name, "canvas");
    const canvas = native.createCanvas(1, 1);
    canvas.setAttribute = () => {};
    canvas.remove = () => children.splice(children.indexOf(canvas), 1);
    return canvas;
  },
  addEventListener: (name, callback) => documentEvents.set(name, callback),
  removeEventListener: (name) => documentEvents.delete(name),
};
const vendor = {};
const source = fs
  .readFileSync(
    path.join(root, "assets/vendor/canvas-confetti/confetti.module.mjs"),
    "utf8",
  )
  .replace(
    "export default module.exports;",
    "exports.default = module.exports;",
  )
  .replace(
    "export var create = module.exports.create;",
    "exports.create = module.exports.create;",
  );
vm.runInNewContext(source, {
  exports: vendor,
  window: viewport,
  document,
  requestAnimationFrame: viewport.requestAnimationFrame,
  cancelAnimationFrame: viewport.cancelAnimationFrame,
  Path2D: native.Path2D,
  DOMMatrix: native.DOMMatrix,
  Math: random,
  matchMedia() {
    throw Error("Confetti must not read system animation preferences");
  },
});
const controller = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(
      path.join(root, "src/games/gold-trophy-ribbons.ts"),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  {
    exports: controller,
    require: () => vendor,
    window: viewport,
    document,
    ResizeObserver: class {
      constructor(callback) {
        observe = callback;
      }
      observe() {}
      disconnect() {
        disconnected = true;
      }
    },
  },
);
function advance(count) {
  for (let i = 0; i < count; i++) {
    const pending = [...frames.values()];
    frames.clear();
    clock += 1000 / 60;
    for (const callback of pending) callback(clock);
    assert.ok(
      frames.size <= 2,
      "One emission loop and one shared particle renderer are sufficient",
    );
  }
}
function pixels() {
  const canvas = children[0];
  const data = canvas
    .getContext("2d")
    .getImageData(0, 0, canvas.width, canvas.height).data;
  let count = 0,
    upper = 0,
    top = 0;
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      if (data[i + 3] < 10) continue;
      count++;
      if (y < canvas.height * 0.6) upper++;
      if (y < canvas.height * 0.2) top++;
      assert.ok(
        data[i] >= data[i + 1] && data[i + 1] > data[i + 2],
        "All emitted ribbons stay in the golden palette",
      );
    }
  return { count, upper, top };
}
const fountain = controller.createGoldTrophyRibbons(host);
assert.equal(children.length, 1);
assert.equal(
  frames.size,
  0,
  "Collapsed gold trophies have no continuous animation",
);
fountain.start();
advance(160);
assert.ok(
  pixels().upper > 100,
  "Ribbons rise from the bottom into the cup area",
);
assert.ok(
  pixels().top > 40,
  "The taller fountain visibly reaches the top of the panel",
);
const output = path.join(root, ".cache/rive-trophy");
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(
  path.join(output, "gold-ribbons.png"),
  children[0].toBuffer("image/png"),
);
const pending = [...frames.keys()];
fountain.start();
fountain.start();
assert.deepEqual(
  [...frames.keys()],
  pending,
  "Repeated celebration does not restart or duplicate the fountain",
);
advance(500);
assert.ok(
  pixels().count > 100,
  "The fountain keeps emitting beyond the first particle lifetime",
);
assert.ok(
  pixels().count < 15000,
  "Finite particle lifetimes keep the panel from filling up",
);
viewport.devicePixelRatio = 2;
host.clientWidth = 260;
host.clientHeight = 320;
observe();
assert.equal(children[0].width, 520);
assert.equal(children[0].height, 640);
advance(80);
assert.ok(
  pixels().upper > 100,
  "Resizing keeps the fountain working at full pixel density",
);
host.clientWidth = 0;
observe();
assert.equal(
  frames.size,
  0,
  "Hidden sidebar regions pause both fountain loops",
);
host.clientWidth = 260;
observe();
advance(30);
assert.ok(pixels().count > 100, "Showing the sidebar resumes its fountain");
document.hidden = true;
documentEvents.get("visibilitychange")();
assert.equal(frames.size, 0);
assert.equal(
  pixels().count,
  0,
  "Hidden documents release both animation loops and clear particles",
);
document.hidden = false;
documentEvents.get("visibilitychange")();
advance(60);
assert.ok(pixels().count > 100);
fountain.stop();
assert.equal(frames.size, 0);
assert.equal(pixels().count, 0, "Closing clears the canvas immediately");
fountain.start();
advance(30);
fountain.dispose();
assert.equal(frames.size, 0);
assert.equal(children.length, 0);
assert.ok(disconnected);
assert.equal(windowEvents.size + documentEvents.size, 0);
fountain.start();
assert.equal(frames.size, 0, "Disposed fountains cannot restart");
host.clientWidth = 240;
host.clientHeight = 90;
viewport.devicePixelRatio = 1;
const compact = controller.createGoldTrophyRibbons(host, { compact: true });
compact.start();
advance(160);
assert.ok(
  pixels().count > 100,
  "The small showcase gets a visible golden ribbon fountain",
);
assert.ok(
  pixels().top > 10,
  "Compact ribbons reach the upper part of the small region",
);
fs.writeFileSync(
  path.join(output, "gold-ribbons-compact.png"),
  children[0].toBuffer("image/png"),
);
compact.dispose();
assert.equal(frames.size, 0);
assert.equal(children.length, 0);
console.log(
  "Golden ribbon native rendering, continuous emission, replay continuity, density, DPR resize, visibility and disposal passed.",
);
