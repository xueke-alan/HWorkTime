"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const postcss = require("postcss");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
let source = read("assets/js/ui/countdown-focus.js");
if (published) {
  const runtime = read("_site/assets/js/ui/view-runtime.min.js");
  let assignment;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "AssignmentExpression" &&
      node.left?.property?.name === "createCountdownFocus"
    )
      assignment = node;
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === "object") visit(child);
    }
  }
  visit(acorn.parse(runtime, { ecmaVersion: "latest" }));
  assert.ok(assignment, "Published runtime contains the focus controller");
  source = runtime.slice(assignment.start, assignment.end) + ";";
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
function setup({
  reduced = false,
  hidden = false,
  noAnimation = false,
  mode = "done",
} = {}) {
  const f = fixture();
  const { Node, document, window, workspace } = f;
  Node.prototype.before = function (node) {
    const parent = this.parentElement;
    node.remove();
    parent.children.splice(parent.children.indexOf(this), 0, node);
    node.parentElement = parent;
  };
  Node.prototype.replaceWith = function (node) {
    this.before(node);
    this.remove();
  };
  document.createComment = () => new Node("comment");
  document.body = new Node("body");
  document.hidden = hidden;
  const canvas = new Node("canvas", { id: "particleBg", class: "is-visible" });
  const appRoot = new Node("div", { id: "worktime-app" });
  const wrap = new Node("main", { class: "wrap" });
  const dialog = new Node("dialog");
  const main = new Node("section", { class: "work-main" });
  const editor = new Node("aside", { class: "editor" });
  const mascot = new Node("div", { class: "mascot" });
  const area = new Node("div", { class: "date-info-area" });
  const panel = new Node("section", {
    id: "dateInfoPanel",
    class: "countdown-panel",
  });
  const tabs = new Node("div", { class: "notification-tabs" });
  const box = new Node("div", { class: "work-countdown" });
  const button = new Node("button");
  const restIcon = new Node("svg", { class: "countdown-rest-icon" });
  const doneIcon = new Node("svg", { class: "countdown-done-icon" });
  const message = new Node("p", { class: "countdown-message" });
  const time = new Node("strong", { class: "countdown-time" });
  const detail = new Node("p", { class: "countdown-end" });
  restIcon.style.display = mode === "rest" ? "block" : "none";
  restIcon.style.opacity = "0.075";
  doneIcon.style.display = mode === "done" ? "block" : "none";
  doneIcon.style.opacity = "0.6";
  time.hidden = mode !== "running";
  box.append(restIcon, doneIcon, message, time, detail);
  const content =
    mode === "done"
      ? [doneIcon, message, detail]
      : mode === "rest"
        ? [restIcon, message, detail]
        : [message, time, detail];
  document.body.append(canvas, appRoot);
  appRoot.append(wrap, dialog);
  wrap.append(workspace);
  workspace.append(main, editor, mascot);
  main.append(f.root);
  editor.append(area, tabs);
  area.append(panel);
  panel.append(button, box);
  const baseStyle = f.context.getComputedStyle;
  f.context.getComputedStyle = (element) => {
    const style = baseStyle(element);
    const away =
      document.body.classList.contains("is-countdown-focused") &&
      !document.body.classList.contains("is-countdown-transitioning") &&
      element.classList.contains("countdown-focus-panel");
    return {
      ...style,
      display: element.hidden ? "none" : element.style.display || "block",
      opacity: away ? "0" : style.opacity,
      translate: away ? (element === main ? "-32px 0px" : "32px 0px") : "none",
    };
  };
  main.inert = true;
  window.scrollX = 7;
  window.scrollY = 130;
  window.scrollTo = (x, y) => {
    window.scrollX = x;
    window.scrollY = y;
  };
  const changes = [];
  f.app.ui.animationCompat.preference = () => ({ matches: reduced });
  if (noAnimation) f.app.ui.animationCompat = null;
  vm.runInContext(source, f.context);
  let focus;
  focus = f.app.ui.createCountdownFocus({
    panel,
    button,
    onChange: () => changes.push(focus.isOpen),
  });
  const finish = async () => {
    for (let pass = 0; pass < 3; pass++) {
      f.effects
        .filter((effect) => !effect.cancelled && !effect.done)
        .forEach((effect) => effect.finish());
      await flush();
    }
  };
  const checkBackground = () => {
    assert.equal(canvas.parentElement, document.body);
    assert.equal(canvas.inert, false);
    assert.equal(canvas.hidden, false);
    assert.equal(canvas.className, "is-visible");
    assert.ok(!f.effects.some((effect) => effect.element === canvas));
  };
  const checkRestored = () => {
    assert.equal(focus.isOpen, false);
    assert.equal(panel.parentElement, area);
    assert.equal(area.children.length, 1);
    assert.equal(panel.children[1], box, "Keep the live ticking content");
    assert.equal(
      document.body.classList.contains("is-countdown-focused"),
      false,
    );
    assert.equal(
      document.body.classList.contains("is-countdown-transitioning"),
      false,
    );
    assert.equal(main.inert, true, "Preserve a pre-existing inert state");
    assert.equal(editor.inert, false);
    assert.equal(dialog.inert, false);
    assert.equal(mascot.classList.contains("countdown-focus-hidden"), false);
    assert.equal(window.scrollX, 7);
    assert.equal(window.scrollY, 130);
    assert.ok(
      f.effects.every((effect) => effect.cancelled),
      "Release all fill effects",
    );
    checkBackground();
  };
  return {
    ...f,
    canvas,
    panel,
    area,
    main,
    editor,
    button,
    content,
    box,
    tabs,
    focus,
    changes,
    finish,
    checkBackground,
    checkRestored,
  };
}
async function verify() {
  const f = setup();
  f.focus.toggle();
  assert.equal(
    f.panel.parentElement === f.area,
    true,
    "Keep live compact content in the sidebar until it finishes exiting",
  );
  assert.equal(
    f.effects.length,
    2,
    "Animate complete panels without hiding their children separately",
  );
  assert.equal(
    f.document.body.classList.contains("is-countdown-focused"),
    false,
    "Retain compact font sizes and button styles during the exit",
  );
  assert.deepEqual(
    f.changes,
    [],
    "Do not swap the compact icon during its exit",
  );
  f.effects[0].finish();
  await flush();
  assert.equal(
    f.panel.parentElement === f.area,
    true,
    "Wait for the right sidebar too before moving its live content",
  );
  assert.equal(f.effects.length, 2);
  f.effects[1].finish();
  await flush();
  assert.equal(
    f.panel.parentElement === f.document.body,
    true,
    "Move content to the fullscreen layer only after both panels exit",
  );
  assert.equal(f.focus.isOpen, true);
  assert.equal(f.document.activeElement, f.button);
  assert.equal(f.editor.inert, true);
  assert.equal(
    f.tabs.classList.contains("countdown-focus-hidden"),
    false,
    "Keep the complete sidebar painted during its exit",
  );
  assert.equal(f.effects.length, 6);
  const [left, right, control, ...reveals] = f.effects;
  const content = reveals[0];
  assert.equal(left.element, f.main);
  assert.equal(right.element, f.editor);
  assert.equal(left.keyframes[1].translate, "-32px 0px");
  assert.equal(right.keyframes[1].translate, "32px 0px");
  assert.equal(left.keyframes[1].opacity, "0");
  assert.equal(right.keyframes[1].opacity, "0");
  assert.equal(
    f.document.body.classList.contains("is-countdown-transitioning"),
    true,
  );
  assert.equal(
    f.context.getComputedStyle(f.main).opacity,
    "1",
    "The stylesheet must not hide the outgoing panels before they animate",
  );
  assert.equal(
    content.options.delay,
    0,
    "Reveal immediately at handoff without an empty pause",
  );
  assert.equal(control.element, f.button);
  assert.equal(control.options.delay, 0);
  assert.deepEqual(
    reveals.map((effect) => effect.element.className),
    f.content.map((element) => element.className),
  );
  assert.deepEqual(
    reveals.map((effect) => effect.options.delay),
    [0, 0, 0],
  );
  assert(
    [control, ...reveals].every(
      (effect) => effect.startTime === control.startTime,
    ),
  );
  assert.ok(reveals.every((effect) => effect.options.duration >= 600));
  assert.equal(
    reveals[0].keyframes[1].opacity,
    "0.6",
    "Preserve the icon's muted color",
  );
  assert.equal(reveals[1].keyframes[1].opacity, "1");
  assert.ok(
    !f.effects.some((effect) => effect.element === f.panel),
    "A parent fade must not hide the individual reveal timing",
  );
  assert.equal(content.keyframes[0].opacity, "0");
  assert.equal(content.keyframes[0].translate, "0px 12px");
  assert.equal(left.startTime, 100);
  assert.equal(right.startTime, left.startTime);
  assert.equal(content.startTime, 100);
  f.checkBackground();
  await f.finish();
  assert.equal(
    f.document.body.classList.contains("is-countdown-transitioning"),
    false,
  );
  assert.equal(f.context.getComputedStyle(f.main).opacity, "0");
  f.focus.toggle();
  const closing = f.effects.slice(6);
  assert.equal(closing[0].keyframes[0].translate, "-32px 0px");
  assert.equal(closing[1].keyframes[0].translate, "32px 0px");
  assert.equal(closing[0].keyframes[1].translate, "-32px 0px");
  assert.equal(
    closing[0].keyframes[1].opacity,
    "0",
    "Keep the sidebar offscreen while its content is still in fullscreen",
  );
  assert.equal(closing[2].keyframes[1].opacity, "0");
  closing.forEach((effect) => effect.finish());
  await flush();
  assert.equal(
    f.panel.parentElement === f.area,
    true,
    "Dock content before the sidebar's first returning frame",
  );
  assert.equal(f.focus.isOpen, false, "Restore the compact control at handoff");
  assert.ok(
    closing.every((effect) => effect.cancelled),
    "Release all fullscreen fade effects before revealing compact content",
  );
  const returning = f.effects.slice(12);
  assert.equal(returning.length, 2);
  assert.equal(returning[1].element === f.editor, true);
  assert.equal(returning[1].keyframes[0].opacity, "0");
  assert.equal(returning[1].keyframes[1].opacity, "1");
  assert.equal(returning[1].keyframes[1].translate, "none");
  assert.equal(returning[1].options.delay, 0);
  await f.finish();
  f.checkRestored();
  assert.deepEqual(f.changes, [true, false]);
  assert.equal(f.document.activeElement, f.button);

  // Rapid Escape/click during entry and teardown must defeat stale completions.
  const interrupted = setup();
  interrupted.focus.toggle();
  interrupted.focus.close();
  interrupted.focus.close();
  assert.equal(interrupted.effects.length, 4);
  assert.equal(
    interrupted.panel.parentElement === interrupted.area,
    true,
    "Reversing an incomplete exit keeps the same live compact content",
  );
  interrupted.focus.close({ animate: false, restoreFocus: false });
  await flush();
  interrupted.checkRestored();

  const revealInterrupted = setup();
  revealInterrupted.focus.toggle();
  revealInterrupted.effects.forEach((effect) => effect.finish());
  await flush();
  assert.equal(
    revealInterrupted.panel.parentElement === revealInterrupted.document.body,
    true,
  );
  revealInterrupted.focus.close();
  revealInterrupted.focus.close({ animate: false, restoreFocus: false });
  await flush();
  revealInterrupted.checkRestored();

  const reopened = setup();
  reopened.focus.toggle();
  await reopened.finish();
  reopened.focus.close();
  reopened.focus.toggle();
  await reopened.finish();
  assert.equal(reopened.focus.isOpen, true);
  assert.equal(reopened.panel.parentElement, reopened.document.body);
  assert.deepEqual(
    reopened.changes,
    [true],
    "Reopening keeps the live node in its focused host",
  );
  reopened.focus.close({ animate: false });
  reopened.checkRestored();

  const returningInterrupted = setup();
  returningInterrupted.focus.toggle();
  await returningInterrupted.finish();
  returningInterrupted.focus.close();
  returningInterrupted.effects
    .filter((effect) => !effect.cancelled)
    .forEach((effect) => effect.finish());
  await flush();
  assert.equal(
    returningInterrupted.panel.parentElement === returningInterrupted.area,
    true,
  );
  returningInterrupted.focus.close({ animate: false, restoreFocus: false });
  await flush();
  returningInterrupted.checkRestored();

  for (const mode of ["rest", "running"]) {
    const other = setup({ mode });
    other.focus.toggle();
    other.effects.forEach((effect) => effect.finish());
    await flush();
    assert.deepEqual(
      other.effects.slice(3).map((effect) => effect.element.className),
      other.content.map((element) => element.className),
      "Only visible content participates in the staggered reveal",
    );
    assert.deepEqual(
      other.effects.slice(3).map((effect) => effect.options.delay),
      [0, 0, 0],
    );
    await other.finish();
    other.focus.close();
    await other.finish();
    other.checkRestored();
  }
  interrupted.focus.toggle();
  await interrupted.finish();
  interrupted.focus.close();
  await interrupted.finish();
  interrupted.checkRestored();

  const systemPreference = setup({ reduced: true });
  systemPreference.focus.toggle();
  assert.ok(systemPreference.effects.length > 0);
  await systemPreference.finish();
  systemPreference.focus.close();
  await systemPreference.finish();
  systemPreference.checkRestored();

  for (const options of [{ hidden: true }, { noAnimation: true }]) {
    const instant = setup(options);
    instant.focus.toggle();
    assert.equal(instant.focus.isOpen, true);
    assert.equal(instant.effects.length, 0);
    instant.checkBackground();
    instant.focus.close();
    instant.checkRestored();
  }
  for (const closing of [false, true]) {
    const hidden = setup();
    hidden.focus.toggle();
    if (closing) hidden.focus.close();
    hidden.document.hidden = true;
    hidden.focus.settle();
    await flush();
    if (!closing) hidden.focus.close({ animate: false });
    hidden.checkRestored();
  }
  const fallback = setup();
  Object.assign(fallback.context, { EventTarget, setTimeout, clearTimeout });
  vm.runInContext(read("assets/js/animation-compat.js"), fallback.context);
  // Use the real compatibility layer with DOM nodes that have no animate API.
  const noNative = fallback.app.ui.createCountdownFocus({
    panel: fallback.panel,
    button: fallback.button,
    onChange() {},
  });
  noNative.toggle();
  await flush();
  assert.equal(noNative.isOpen, true);
  noNative.close();
  await flush();
  assert.equal(noNative.isOpen, false);
  fallback.checkRestored();
  // A costly first layout must not backdate new native effects past their exit.
  const slow = setup();
  Object.assign(slow.context, { EventTarget, setTimeout, clearTimeout });
  vm.runInContext(read("assets/js/animation-compat.js"), slow.context);
  const native = [],
    backdated = [];
  for (const element of [
    slow.main,
    slow.editor,
    slow.button,
    ...slow.content,
  ]) {
    element.animate = (frames, options) => {
      let finish;
      const animation = {
        frames,
        options,
        finished: new Promise((resolve) => {
          finish = resolve;
        }),
        finish: () => finish(),
        cancel: () => finish(),
        set startTime(value) {
          backdated.push(value);
        },
      };
      slow.document.timeline.currentTime += 400;
      native.push(animation);
      return animation;
    };
  }
  const slowFocus = slow.app.ui.createCountdownFocus({
    panel: slow.panel,
    button: slow.button,
    onChange() {},
  });
  slowFocus.toggle();
  assert.equal(native.length, 2);
  assert.equal(slow.panel.parentElement === slow.area, true);
  native.forEach((animation) => animation.finish());
  await flush();
  assert.equal(native.length, 6);
  assert.equal(slow.panel.parentElement === slow.document.body, true);
  assert.deepEqual(
    backdated,
    [100, 100, 900, 900, 900, 900],
    "Tracks share their phase clock, and layout handoff takes a fresh clock",
  );
  assert.equal(
    slow.document.body.classList.contains("is-countdown-transitioning"),
    true,
  );
  native.forEach((animation) => animation.finish());
  await flush();
  assert.equal(
    slow.document.body.classList.contains("is-countdown-transitioning"),
    false,
  );
  slowFocus.close();
  native.forEach((animation) => animation.finish());
  await flush();
  assert.equal(slow.panel.parentElement === slow.area, true);
  native.forEach((animation) => animation.finish());
  await flush();
  slow.checkRestored();
  const css = postcss.parse(
    read((published ? "_site/" : "") + "assets/css/date-info.css"),
  );
  for (const state of ["is-countdown-focused", "is-countdown-transitioning"]) {
    for (const selector of [`body.${state}`, `html:has(body.${state})`]) {
      assert.ok(
        css.nodes.some(
          (rule) =>
            rule.type === "rule" &&
            rule.selectors.includes(selector) &&
            rule.nodes.some(
              (node) => node.prop === "overflow" && node.value === "hidden",
            ),
        ),
        `Prevent scrollbars on ${selector}, including panel exit and return`,
      );
    }
  }
  const fullScreen = css.nodes.find(
    (rule) =>
      rule.selector ===
      "body.is-countdown-focused > #dateInfoPanel.countdown-panel",
  );
  assert.ok(
    fullScreen.nodes.some(
      (node) => node.prop === "background" && node.value === "transparent",
    ),
  );
  assert.ok(!css.toString().includes("countdown-focus-ancestor"));
  const moving = css.nodes.find(
    (rule) =>
      rule.selector === "body.is-countdown-focused .countdown-focus-panel",
  );
  assert.ok(moving);
  assert.ok(
    !moving.nodes.some((node) =>
      ["opacity", "visibility", "translate"].includes(node.prop),
    ),
    "The moving phase cannot apply the hidden resting pose",
  );
  const away = css.nodes.find(
    (rule) =>
      rule.selector ===
      "body.is-countdown-focused:not(.is-countdown-transitioning) .countdown-focus-panel",
  );
  const rightRule = css.nodes.find(
    (rule) =>
      rule.selector ===
      "body.is-countdown-focused:not(.is-countdown-transitioning) .countdown-focus-panel.editor",
  );
  assert.ok(
    away.nodes.some(
      (node) => node.prop === "translate" && node.value === "-32px 0",
    ),
  );
  assert.ok(
    rightRule.nodes.some(
      (node) => node.prop === "translate" && node.value === "32px 0",
    ),
  );
  assert.ok(
    read("assets/js/date-info-ui.js").includes("countdownFocus.settle()"),
  );
  console.log(
    "Countdown focus: complete-panel exit, sequenced reveal, visible background, reversal and cleanup verified" +
      (published ? " in published runtime." : "."),
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
