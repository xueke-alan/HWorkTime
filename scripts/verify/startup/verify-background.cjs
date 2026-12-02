"use strict";

// Exercise the actual decorative controller with a recording WebGL context.
// This verifies lifecycle/parameters, not GPU rasterization or visual quality.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
let source = fs.readFileSync(
  path.join(root, "assets/js/background.js"),
  "utf8",
);
if (published) {
  const runtime = fs.readFileSync(
    path.join(root, "_site/assets/js/ui/startup-runtime.min.js"),
    "utf8",
  );
  const candidates = [];
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "CallExpression" &&
      ["FunctionExpression", "ArrowFunctionExpression"].includes(
        node.callee.type,
      )
    ) {
      const body = runtime.slice(node.callee.start, node.callee.end);
      if (
        body.includes("precision highp float") &&
        body.includes('"particleBg"')
      )
        candidates.push(body);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(acorn.parse(runtime, { ecmaVersion: "latest" }));
  assert.equal(
    candidates.length,
    1,
    "Published runtime includes one background",
  );
  source = "(" + candidates[0] + ")();";
  const html = fs.readFileSync(path.join(root, "_site/index.html"), "utf8");
  assert.ok(html.includes('<canvas id="particleBg" aria-hidden="true">'));
  assert.ok(
    fs
      .readFileSync(path.join(root, "_site/licenses/topo-field.txt"), "utf8")
      .includes("Copyright (c) 2026 Meng To"),
    "Published license retains upstream copyright",
  );
}

function target() {
  const listeners = new Map();
  return {
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
    },
    removeEventListener(name, callback) {
      listeners.get(name)?.delete(callback);
    },
    emit(name, event = {}) {
      for (const callback of [...(listeners.get(name) || [])]) callback(event);
    },
    count() {
      return [...listeners.values()].reduce((sum, set) => sum + set.size, 0);
    },
  };
}

function fixture(options = {}) {
  const classes = new Set(),
    window = target(),
    canvas = Object.assign(target(), {
      width: 300,
      height: 150,
      hidden: false,
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
      },
    }),
    preference = Object.assign(target(), { matches: options.reduced || false }),
    document = Object.assign(target(), {
      hidden: options.hidden || false,
      documentElement: {
        dataset: { appState: options.failed ? "failed" : "ready" },
      },
      getElementById: () => (options.noCanvas ? null : canvas),
    }),
    resources = new Set(),
    values = {},
    shaderSources = [],
    frames = new Map(),
    timers = new Map(),
    draws = [];
  let now = 0,
    nextFrame = 0,
    contexts = 0,
    programs = 0,
    currentProgram = null,
    lost = false,
    theme = "21,126,104";
  const allocate = () => {
    const resource = {};
    resources.add(resource);
    return resource;
  };
  const release = (resource) => {
    assert.ok(
      resources.delete(resource),
      "Release each live GPU resource once",
    );
  };
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ARRAY_BUFFER: 5,
    STATIC_DRAW: 6,
    FLOAT: 7,
    TRIANGLE_STRIP: 8,
    createShader: () => (options.noShader ? null : allocate()),
    shaderSource: (shader, text) => shaderSources.push(text),
    compileShader() {},
    getShaderParameter: () => !options.compileFailure,
    createProgram: () => {
      programs++;
      return options.noProgram ? null : allocate();
    },
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => !options.linkFailure,
    useProgram: (program) => (currentProgram = program),
    createBuffer: () => (options.noBuffer ? null : allocate()),
    bindBuffer() {},
    bufferData(type, data) {
      assert.deepEqual(Array.from(data), [-1, -1, 1, -1, -1, 1, 1, 1]);
    },
    getAttribLocation: () => (options.noPosition ? -1 : 0),
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    getUniformLocation: (program, name) => (options.noUniform ? null : name),
    uniform1f: (name, value) => (values[name] = value),
    uniform2f: (name, x, y) => (values[name] = [x, y]),
    uniform3fv: (name, color) => (values[name] = Array.from(color)),
    viewport: (x, y, width, height) => (values.viewport = [width, height]),
    drawArrays(type, offset, count) {
      if (options.drawFailure) throw Error("Draw unavailable");
      assert.equal(type, gl.TRIANGLE_STRIP);
      assert.equal(count, 4);
      assert.ok(!document.hidden && !lost);
      draws.push({ now, time: values.u_time });
    },
    deleteShader: release,
    deleteProgram(program) {
      assert.notEqual(
        program,
        currentProgram,
        "Unbind the program before deleting it",
      );
      release(program);
    },
    deleteBuffer: release,
    isContextLost: () => lost,
  };
  canvas.getContext = (kind, attributes) => {
    contexts++;
    assert.equal(kind, "webgl");
    assert.equal(attributes.alpha, true);
    assert.equal(attributes.premultipliedAlpha, true);
    assert.equal(attributes.antialias, false);
    if (options.contextThrows) throw Error("WebGL blocked");
    return options.noContext ? null : gl;
  };
  const app = {
    ui: {
      animationCompat: {
        preference: () => preference,
        listen(query, callback) {
          query.addEventListener("change", callback);
          return () => query.removeEventListener("change", callback);
        },
      },
    },
  };
  const context = {
    document,
    WorkTimeApp: app,
    innerWidth: 1200,
    innerHeight: 800,
    devicePixelRatio: options.dpr ?? 3,
    performance: { now: () => now },
    getComputedStyle: () => ({ getPropertyValue: () => theme }),
    addEventListener: window.addEventListener,
    removeEventListener: window.removeEventListener,
    requestAnimationFrame(callback) {
      frames.set(++nextFrame, callback);
      return nextFrame;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout(callback, delay) {
      timers.set(++nextFrame, { callback, at: now + delay });
      return nextFrame;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  vm.runInNewContext(source, context);
  function tick(timestamp) {
    now = timestamp;
    for (const [id, timer] of [...timers]) {
      if (timer.at > now) continue;
      timers.delete(id);
      timer.callback();
    }
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(now));
  }
  if (options.autoReveal !== false) {
    app.ui.background.reveal();
    tick(200);
  }
  return {
    app,
    canvas,
    document,
    window,
    preference,
    context,
    resources,
    values,
    shaderSources,
    frames,
    timers,
    draws,
    programs: () => programs,
    contexts: () => contexts,
    tick,
    theme(value) {
      theme = value;
      document.emit("worktime:themechange");
    },
    lose() {
      lost = true;
      resources.clear(); // A lost context invalidates all its objects.
      let prevented = false;
      canvas.emit("webglcontextlost", {
        preventDefault: () => (prevented = true),
      });
      assert.ok(prevented, "Allow native context restoration");
    },
    restore() {
      lost = false;
      canvas.emit("webglcontextrestored");
    },
    assertStopped() {
      assert.equal(frames.size, 0);
      assert.equal(timers.size, 0);
      assert.equal(resources.size, 0);
      assert.equal(
        window.count() + document.count() + canvas.count() + preference.count(),
        0,
      );
      assert.equal(canvas.hidden, true);
      assert.equal(classes.has("is-visible"), false);
      assert.equal(canvas.width + canvas.height, 0);
    },
  };
}

const pending = fixture({ autoReveal: false });
pending.theme("37,99,166");
pending.window.emit("resize");
pending.document.emit("visibilitychange");
pending.tick(1000);
assert.equal(
  pending.contexts(),
  0,
  "No GPU allocation before the intro finishes",
);
assert.equal(pending.frames.size, 0, "No frame loop before the fade");
assert.equal(pending.draws.length, 0);
pending.app.ui.background.reveal();
pending.app.ui.background.reveal();
assert.equal(pending.timers.size, 1, "Repeated reveal keeps a single delay");
pending.tick(1199);
assert.equal(
  pending.contexts(),
  0,
  "The 200ms pre-fade delay is also GPU idle",
);
assert.equal(pending.canvas.classList.contains("is-visible"), false);
pending.tick(1200);
assert.equal(pending.contexts(), 1);
assert.equal(pending.draws.length, 1, "First draw coincides with the fade");
assert.equal(pending.canvas.classList.contains("is-visible"), true);
assert.deepEqual(pending.values.u_color, [37 / 255, 99 / 255, 166 / 255]);
pending.app.ui.background.reveal();
assert.equal(
  pending.timers.size,
  0,
  "A revealed field does not restart its delay",
);
pending.app.ui.background.dispose();
pending.assertStopped();
for (const event of ["pagehide", "worktime:failed"]) {
  const cancelled = fixture({ autoReveal: false });
  cancelled.app.ui.background.reveal();
  (event === "pagehide" ? cancelled.window : cancelled.document).emit(event);
  cancelled.tick(200);
  assert.equal(
    cancelled.contexts(),
    0,
    "Disposal cancels deferred GPU startup",
  );
  cancelled.assertStopped();
}

const normal = fixture();
assert.equal(normal.canvas.hidden, false);
assert.deepEqual(normal.values.viewport, [1200, 800]);
assert.deepEqual(normal.values.u_resolution, [1200, 800]);
assert.equal(normal.values.u_dpr, 1);
assert.deepEqual(normal.values.u_color, [21 / 255, 126 / 255, 104 / 255]);
assert.equal(normal.shaderSources.length, 2);
assert.ok(normal.shaderSources[1].includes("* 0.14"));
assert.ok(normal.shaderSources[1].includes("* 0.035"));
for (let timestamp = 5; timestamp <= 1000; timestamp += 5)
  normal.tick(200 + timestamp);
assert.ok(normal.draws.length >= 30 && normal.draws.length <= 31, "30 FPS cap");
assert.ok(Math.abs(normal.draws.at(-1).time - 1) < 0.04, "Use elapsed seconds");
assert.equal(normal.frames.size, 1);
normal.app.ui.background.mount();
assert.equal(
  normal.contexts(),
  1,
  "Repeated mount must not create another context",
);
assert.equal(normal.frames.size, 1);
const obsoleteFrame = [...normal.frames.values()][0];
normal.theme("37,99,166");
const currentFrame = [...normal.frames.keys()][0];
const beforeRestart = normal.draws.length;
obsoleteFrame(5000);
assert.equal(normal.frames.size, 1);
assert(
  normal.frames.has(currentFrame),
  "An obsolete callback cannot replace the current RAF",
);
assert.equal(normal.draws.length, beforeRestart);
assert.deepEqual(normal.values.u_color, [37 / 255, 99 / 255, 166 / 255]);
normal.theme("");
assert.deepEqual(normal.values.u_color, [21 / 255, 126 / 255, 104 / 255]);
normal.context.innerWidth = 360;
normal.context.innerHeight = 640;
normal.context.devicePixelRatio = 1;
normal.window.emit("resize");
assert.deepEqual(normal.values.viewport, [360, 640]);
normal.document.hidden = true;
normal.document.emit("visibilitychange");
const paused = normal.draws.at(-1).time;
const drawCount = normal.draws.length;
normal.tick(60000);
normal.theme("118,82,163");
assert.equal(normal.draws.length, drawCount);
assert.equal(normal.frames.size, 0);
normal.document.hidden = false;
normal.document.emit("visibilitychange");
assert.equal(
  normal.draws.at(-1).time,
  paused,
  "No terrain jump after background pause",
);
assert.deepEqual(normal.values.u_color, [118 / 255, 82 / 255, 163 / 255]);
normal.lose();
assert.equal(normal.frames.size, 0);
assert.equal(normal.canvas.hidden, true);
normal.restore();
assert.equal(normal.programs(), 2);
assert.equal(normal.canvas.hidden, false);
assert.equal(normal.frames.size, 1);
normal.preference.matches = true;
normal.preference.emit("change");
assert.equal(normal.frames.size, 1);
assert.ok(normal.resources.size > 0);
assert.equal(normal.canvas.hidden, false);
normal.preference.matches = false;
normal.preference.emit("change");
assert.equal(normal.canvas.hidden, false);
normal.app.ui.background.dispose();
normal.app.ui.background.dispose();
normal.assertStopped();
normal.app.ui.background.mount();
assert.equal(
  normal.frames.size,
  0,
  "Remount waits for its fade before drawing",
);
normal.tick(60200);
assert.equal(normal.frames.size, 1, "Remount recreates resources");
normal.window.emit("pagehide");
normal.assertStopped();

for (const failure of [
  "noContext",
  "contextThrows",
  "compileFailure",
  "linkFailure",
  "noProgram",
  "noShader",
  "noBuffer",
  "noPosition",
  "noUniform",
  "drawFailure",
]) {
  const broken = fixture({ [failure]: true });
  assert.equal(typeof broken.app.ui.background.mount, "function");
  broken.assertStopped();
}
const reduced = fixture({ reduced: true });
reduced.tick(200);
assert.equal(
  reduced.contexts(),
  1,
  "System motion preferences do not suppress the background after the intro",
);
reduced.app.ui.background.dispose();
reduced.assertStopped();
const hidden = fixture({ hidden: true });
assert.equal(
  hidden.contexts(),
  0,
  "Hidden startup waits before allocating WebGL",
);
hidden.document.hidden = false;
hidden.document.emit("visibilitychange");
assert.equal(hidden.draws.length, 1);
hidden.document.emit("worktime:failed");
hidden.assertStopped();
hidden.document.documentElement.dataset.appState = "failed";
hidden.app.ui.background.mount();
hidden.assertStopped();
for (const options of [{ noCanvas: true }, { failed: true }]) {
  const skipped = fixture(options);
  assert.equal(skipped.contexts(), 0);
  assert.equal(skipped.frames.size, 0);
}
const lost = fixture();
lost.lose();
lost.app.ui.background.dispose();
lost.assertStopped();
lost.restore(); // Restoration while unmounted must not start a new frame loop.
assert.equal(lost.frames.size, 0);
lost.app.ui.background.mount();
lost.tick(400);
assert.equal(lost.frames.size, 1);
lost.app.ui.background.dispose();
lost.assertStopped();
console.log(
  `Topo Field ${published ? "published runtime" : "source"}: theme, sizing, timing, fallback and lifecycle verified without a browser.`,
);
