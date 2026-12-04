"use strict";

// Exercise the real editor transition and domain calculations without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const source = read("assets/js/ui/editor.js");
let paintBody;
function walk(node) {
  if (!node || typeof node !== "object") return;
  if (node.type === "FunctionDeclaration" && node.id.name === "paintEditor")
    paintBody = node.body;
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") walk(value);
  }
}
walk(acorn.parse(source, { ecmaVersion: "latest" }));
assert(paintBody);
// Replace only DOM painting; signatures, cancellation and callbacks run unchanged.
const isolated =
  source.slice(0, paintBody.start) +
  "{ recordPaint(getState(), getView()); }" +
  source.slice(paintBody.end);

function fixture() {
  const paints = [],
    animations = [],
    flags = { visible: true, hidden: false, loading: false, reduced: false };
  const form = {
    inert: false,
    style: {
      opacity: "",
      removeProperty(name) {
        this[name] = "";
      },
    },
    getClientRects: () => (flags.visible ? [{}] : []),
  };
  const document = {
    get hidden() {
      return flags.hidden;
    },
    documentElement: { classList: { contains: () => flags.loading } },
  };
  const context = vm.createContext({
    document,
    structuredClone,
    getComputedStyle: () => ({ visibility: "visible", opacity: "1" }),
    recordPaint(state, view) {
      paints.push({
        date: view.selected,
        end: state.days[view.selected]?.oa?.end,
      });
    },
  });
  for (const file of [
    "assets/js/namespace.js",
    "assets/js/language-config.js",
    ...["calendars", "major-festivals", "struggle-days"].map(
      (name) => `assets/data/${name}.js`,
    ),
    ...["time", "state", "calendar", "records", "schedule", "statistics"].map(
      (name) => `assets/js/domain/${name}.js`,
    ),
  ])
    vm.runInContext(read(file), context, { filename: file });
  const W = vm.runInContext("WorkTimeApp", context),
    D = W.domain,
    state = D.state.defaultState(),
    view = { selected: "2026-11-20", today: "2026-11-29" };
  W.ui.animationCompat = {
    preference: () => ({ matches: flags.reduced }),
    animate(element, frames, options) {
      assert.equal(element, form);
      let resolve;
      const animation = {
        frames: JSON.parse(JSON.stringify(frames)),
        options,
        cancelled: false,
        finished: new Promise((done) => {
          resolve = done;
        }),
        finish() {
          this.opacityAfterNativeCancel = form.style.opacity || "1";
          resolve();
        },
        cancel() {
          this.cancelled = true;
          resolve();
        },
      };
      animations.push(animation);
      return animation;
    },
  };
  W.ui.workspaceViews = { cancelDayActionsTransition() {} };
  vm.runInContext(isolated, context, { filename: "assets/js/ui/editor.js" });
  const editor = W.ui.createEditor({
    core: {
      ...D.time,
      ...D.records,
      ...D.calendar,
      ...D.schedule,
      ...D.statistics,
    },
    element: () => form,
    getState: () => state,
    getView: () => view,
  });
  function setEnd(end, date = view.selected) {
    state.days[date] = {
      oa: { start: "08:50", end, nextDay: false, status: "complete" },
    };
  }
  return { editor, state, view, form, flags, paints, animations, setEnd };
}
const settle = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
async function main() {
  for (const initiallyEmpty of [true, false]) {
    const empty = fixture();
    if (initiallyEmpty) empty.editor.renderEditor({ animateUpdate: true });
    assert.equal(empty.animations.length, 0);
    empty.setEnd("20:50");
    empty.editor.renderEditor({ animateUpdate: true });
    assert.equal(
      empty.animations.length,
      1,
      "New data only needs an incoming fade",
    );
    assert.equal(
      empty.paints.at(-1).end,
      "20:50",
      "Paint appearing data immediately",
    );
    assert.equal(empty.animations[0].frames[0].opacity, 0);
    assert.equal(empty.animations[0].frames[1].opacity, 1);
    assert.equal(empty.animations[0].options.duration, 300);
    assert.equal(
      empty.form.style.opacity,
      "",
      "The resting pose stays visible underneath the running reveal",
    );
    empty.editor.renderEditor();
    assert(
      !empty.animations[0].cancelled,
      "Ordinary refreshes must not cut the reveal short",
    );
    assert.equal(empty.form.inert, false);
    empty.animations[0].finish();
    assert.equal(
      empty.animations[0].opacityAfterNativeCancel,
      "1",
      "Completing the reveal cannot flash the hidden preparation pose",
    );
    await settle();
    empty.editor.renderEditor({ animateUpdate: true });
    assert.equal(
      empty.animations.length,
      1,
      "Repeated data does not replay appearance",
    );
    empty.editor.dispose();
  }
  const f = fixture();
  f.setEnd("20:40");
  f.editor.renderEditor();
  assert.equal(f.animations.length, 0, "First paint is immediate");
  f.setEnd("20:50");
  f.editor.renderEditor({ animateUpdate: true });
  assert.equal(f.paints.length, 1, "Keep old content during fade out");
  assert.equal(f.form.inert, true);
  assert.equal(f.animations[0].options.duration, 120);
  assert.equal(f.animations[0].frames[1].opacity, 0);
  f.animations[0].finish();
  assert.equal(
    f.animations[0].opacityAfterNativeCancel,
    "0",
    "Fade-out holds zero while content is updated",
  );
  await settle();
  assert.equal(f.paints.at(-1).end, "20:50");
  assert.equal(f.animations[1].frames[0].opacity, 0);
  assert.equal(f.animations[1].frames[1].opacity, 1);
  assert.equal(f.animations[1].options.duration, 300);
  assert.equal(f.form.inert, false);
  f.animations[1].finish();
  await settle();
  assert(f.animations[1].cancelled, "Release completed fill effects");
  f.editor.renderEditor({ animateUpdate: true });
  assert.equal(f.animations.length, 2, "Unchanged data remains still");
  f.state.days[f.view.selected].oa.importId = "new-source";
  f.editor.renderEditor({ animateUpdate: true });
  assert.equal(f.animations.length, 2, "Evidence-only changes remain still");

  f.setEnd("20:40", "2026-11-19");
  f.editor.renderEditor({ animateUpdate: true });
  assert.equal(
    f.animations.length,
    2,
    "Changes to earlier dates leave the current editor still",
  );

  f.setEnd("21:10");
  f.editor.renderEditor({ animateUpdate: true });
  assert.equal(f.animations.length, 3);
  const cancelled = f.animations.at(-1);
  const before = f.paints.length;
  f.view.selected = "2026-11-23";
  f.editor.renderEditor();
  await settle();
  assert(cancelled.cancelled);
  assert.equal(
    f.paints.length,
    before + 1,
    "Cancelled import cannot repaint later",
  );
  assert.equal(f.paints.at(-1).date, "2026-11-23");
  assert.equal(f.form.inert, false);

  const latest = fixture();
  latest.setEnd("20:20");
  latest.editor.renderEditor();
  latest.setEnd("20:40");
  latest.editor.renderEditor({ animateUpdate: true });
  latest.setEnd("21:00");
  latest.editor.renderEditor({ animateUpdate: true });
  await settle();
  assert(latest.animations[0].cancelled);
  assert.equal(latest.paints.length, 1);
  latest.animations[1].finish();
  await settle();
  assert.equal(latest.paints.at(-1).end, "21:00");
  latest.editor.dispose();
  await settle();
  assert.equal(latest.form.inert, false);
  assert(latest.animations.at(-1).cancelled);
  const paintCount = latest.paints.length;
  latest.editor.renderEditor();
  assert.equal(latest.paints.length, paintCount);

  const disposed = fixture();
  disposed.setEnd("20:20");
  disposed.editor.renderEditor();
  disposed.setEnd("21:00");
  disposed.editor.renderEditor({ animateUpdate: true });
  disposed.editor.dispose();
  await settle();
  assert.equal(disposed.paints.length, 1, "Disposal cancels pending painting");
  assert.equal(disposed.form.inert, false);

  const systemPreference = fixture();
  systemPreference.editor.renderEditor();
  systemPreference.flags.reduced = true;
  systemPreference.setEnd("21:00");
  systemPreference.editor.renderEditor({ animateUpdate: true });
  assert.equal(systemPreference.animations.length, 1);
  systemPreference.editor.dispose();

  for (const flag of ["hidden", "loading", "visible"]) {
    const off = fixture();
    off.editor.renderEditor();
    off.flags[flag] = flag !== "visible";
    off.setEnd("21:00");
    off.editor.renderEditor({ animateUpdate: true });
    assert.equal(off.animations.length, 0, flag);
    assert.equal(off.paints.at(-1).end, "21:00", flag);
  }
  assert.match(
    read("assets/js/controllers/imports.js"),
    /actions\.render\(\{\s*animateEditorUpdate:\s*true\b/,
  );
  assert.match(
    read("assets/js/ui/workspace.js"),
    /renderEditor\(\{ animateUpdate: animateEditorUpdate \}\)/,
  );
  assert.match(read("assets/js/app.js"), /lifecycle\.defer\(disposeEditor\)/);
  console.log(
    "Editor import fade verified: content changes, earlier dates, no-op imports, outgoing/incoming phases, navigation, rapid imports, hidden views and disposal without a browser.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
