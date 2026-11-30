"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "../../..");
const source = fs.readFileSync(
  path.join(root, "src/workspace/date-info-motion.ts"),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function fixture() {
  let now = 0;
  let sequence = 0;
  let reduced = false;
  const timers = new Map();
  const effects = [];
  const document = {
    hidden: false,
    defaultView: { matchMedia: () => ({ matches: reduced }) },
    createElement(tag) {
      return {
        tag,
        ownerDocument: document,
        children: [],
        attributes: new Map(),
        hidden: false,
        setAttribute(name, value) {
          this.attributes.set(name, value);
        },
        removeAttribute(name) {
          this.attributes.delete(name);
        },
        append(...children) {
          this.children.push(...children);
        },
        replaceChildren(...children) {
          this.children = children;
        },
        animate(frames, options) {
          let resolve;
          const effect = {
            frames,
            options,
            cancelled: false,
            finished: new Promise((done) => {
              resolve = done;
            }),
            cancel() {
              this.cancelled = true;
              resolve();
            },
            finish: () => resolve(),
          };
          effects.push(effect);
          return effect;
        },
      };
    },
  };
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require() {},
    setTimeout(callback, delay) {
      const id = ++sequence;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  const panel = document.createElement("section");
  const motion = exports.createDateInfoMotion(panel);
  return {
    panel,
    document,
    motion,
    effects,
    timers,
    reduced: () => (reduced = true),
    hasSkeleton: () =>
      panel.children.some((node) =>
        node.className?.split(" ").includes("date-info-skeleton"),
      ),
    advance(ms) {
      const until = now + ms;
      while (true) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > until) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
      }
      now = until;
    },
    show(request, text = "Ready") {
      const content = document.createElement("article");
      content.textContent = text;
      panel.replaceChildren(content);
      request.ready();
    },
  };
}

async function verify() {
  const fast = fixture();
  let request = fast.motion.begin("history:2026-10-01:zh-CN");
  request.loading("history", "Loading");
  assert.equal(fast.panel.attributes.get("aria-busy"), "true");
  assert.equal(fast.panel.children[0].attributes.get("role"), "status");
  fast.advance(149);
  assert(!fast.hasSkeleton(), "Fast loads must never flash a skeleton");
  fast.show(request);
  fast.advance(1000);
  assert(!fast.hasSkeleton());
  assert.equal(fast.timers.size, 0);
  assert(!fast.panel.attributes.has("aria-busy"));
  assert.equal(fast.effects.length, 1, "Ready content enters immediately");
  assert.equal(fast.effects[0].options.duration, 360);
  assert(
    fast.effects[0].frames.every(
      (frame) => !("transform" in frame) && !("translate" in frame),
    ),
    "Date content reveals only change opacity",
  );
  fast.effects[0].finish();
  await new Promise(setImmediate);
  request = fast.motion.begin("history:2026-10-01:zh-CN");
  fast.show(request);
  assert.equal(fast.effects.length, 1, "Routine refreshes do not replay entry");
  request = fast.motion.begin("history:2026-10-02:zh-CN");
  fast.show(request);
  assert.equal(fast.effects.length, 2, "Cached date changes still fade in");
  fast.motion.begin(null);
  assert(fast.effects[1].cancelled, "Leaving settles the current fade");
  request = fast.motion.begin("history:2026-10-02:zh-CN");
  fast.show(request);
  assert.equal(fast.effects.length, 3, "Reopening cached content fades in");
  fast.motion.dispose();

  const outer = fixture();
  request = outer.motion.begin("history:2026-10-01:zh-CN", {
    animateEntry: false,
  });
  outer.show(request);
  assert.equal(outer.effects.length, 0, "Tab entry suppresses the nested fade");
  request = outer.motion.begin("history:2026-10-01:zh-CN");
  outer.show(request);
  assert.equal(
    outer.effects.length,
    0,
    "Refreshing the shown content stays still",
  );
  request = outer.motion.begin("history:2026-10-02:zh-CN");
  outer.show(request);
  assert.equal(
    outer.effects.length,
    1,
    "Internal date changes keep their reveal",
  );
  outer.motion.stopEntry();
  assert(outer.effects[0].cancelled);
  request = outer.motion.begin("almanac:2026-10-02:zh-CN", {
    animateEntry: false,
  });
  request.loading("almanac", "Loading");
  outer.motion.stopEntry();
  assert(request.current(), "Stopping entry must preserve the data request");
  request = outer.motion.begin("almanac:2026-10-02:zh-CN");
  outer.show(request);
  assert.equal(
    outer.effects.length,
    2,
    "Data arriving after tab motion can reveal normally",
  );
  outer.motion.dispose();

  for (const mode of ["history", "festivals", "almanac"]) {
    const slow = fixture();
    request = slow.motion.begin(`${mode}:2026-10-01:zh-CN`);
    request.loading(mode, "Loading");
    slow.advance(149);
    assert(!slow.hasSkeleton());
    slow.advance(1);
    assert(slow.hasSkeleton(), "Slow loads reveal the skeleton at 150 ms");
    const skeleton = slow.panel.children[1];
    assert(skeleton.className.includes(`date-info-skeleton--${mode}`));
    assert.equal(skeleton.attributes.get("aria-hidden"), "true");
    assert.equal(skeleton.children.length, 3);
    slow.show(request);
    assert(!slow.hasSkeleton());
    assert.equal(slow.effects.length, 1, "Completion adds no minimum wait");
    slow.motion.dispose();
    assert.equal(slow.timers.size, 0);
  }

  const race = fixture();
  const old = race.motion.begin("history:2026-10-01:zh-CN");
  old.loading("history", "Loading");
  race.advance(100);
  race.motion.begin("almanac:2026-10-01:zh-CN");
  const latest = race.motion.begin("history:2026-10-01:zh-CN");
  latest.loading("history", "Loading");
  assert(
    !old.current(),
    "A-B-A navigation must invalidate the first A request",
  );
  old.loading("festivals", "Stale");
  old.ready();
  race.advance(50);
  assert(!race.hasSkeleton(), "Old timers cannot reveal a new page early");
  race.show(latest);
  race.advance(1000);
  assert(!race.hasSkeleton(), "Late callbacks cannot restore a stale skeleton");
  assert.equal(race.effects.length, 1);
  const retry = race.motion.begin("history:2026-10-01:zh-CN");
  retry.loading("history", "Loading");
  race.show(retry, "Error with retry button");
  assert(!race.panel.attributes.has("aria-busy"));
  race.advance(200);
  assert(!race.hasSkeleton(), "A failure also clears the pending skeleton");
  race.motion.dispose();
  assert(!retry.current());

  const systemPreference = fixture();
  systemPreference.reduced();
  request = systemPreference.motion.begin("festivals:2026-10-01:zh-CN");
  systemPreference.show(request);
  assert.equal(systemPreference.effects.length, 1);
  systemPreference.motion.dispose();

  for (const state of ["hidden", "unsupported", "throwing"]) {
    const f = fixture();
    if (state === "hidden") f.document.hidden = true;
    if (state === "unsupported") f.panel.animate = undefined;
    if (state === "throwing")
      f.panel.animate = () => {
        throw Error("Unavailable");
      };
    request = f.motion.begin("festivals:2026-10-01:zh-CN");
    f.show(request);
    assert.equal(f.effects.length, 0);
    assert.equal(f.panel.children[0].textContent, "Ready");
    f.motion.dispose();
  }

  const disposed = fixture();
  request = disposed.motion.begin("history:2026-10-01:zh-CN");
  request.loading("history", "Loading");
  disposed.motion.dispose();
  disposed.advance(1000);
  assert.equal(disposed.timers.size, 0);
  assert(!disposed.hasSkeleton());
  assert(!request.current());
  console.log(
    "Date information motion verified without a browser: delayed skeletons, immediate cached/loaded content, date changes, request races, errors, interruption, reduced motion and cleanup.",
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
