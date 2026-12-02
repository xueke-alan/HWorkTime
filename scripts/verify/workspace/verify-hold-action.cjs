"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const read = (file) =>
  fs.readFileSync(path.join(root, published ? "_site" : "", file), "utf8");
function assignment(source, name) {
  let code;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "AssignmentExpression" &&
      node.left?.property?.name === name
    )
      code = source.slice(node.start, node.end);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  assert(code, `Runtime is missing ${name}`);
  return code;
}
const f = fixture();
const style = f.context.getComputedStyle;
Object.assign(f.context, {
  getComputedStyle: (node) => ({ ...style(node), strokeDashoffset: "63" }),
  setTimeout: f.window.setTimeout,
  clearTimeout: f.window.clearTimeout,
});
vm.runInContext(
  assignment(
    read(
      published
        ? "assets/js/ui/core-runtime.min.js"
        : "assets/js/ui/elements.js",
    ),
    "createEventScope",
  ),
  f.context,
);
vm.runInContext(
  assignment(
    read(
      published
        ? "assets/js/ui/application-runtime.min.js"
        : "assets/js/ui/hold-action.js",
    ),
    "createHoldAction",
  ),
  f.context,
);
for (const cancelShortAfterFeedback of [false, true]) {
  const button = new f.Node("button");
  const ring = new f.Node("svg", { class: "hold-progress" });
  f.root.append(button);
  button.append(ring);
  const calls = [];
  let enabled = true;
  const controller = f.app.ui.createHoldAction({
    button,
    enabled: () => enabled,
    onShort: () => calls.push("short"),
    onLong: () => calls.push("long"),
    cancelShortAfterFeedback,
  });
  const down = () =>
    button.dispatchEvent({ type: "pointerdown", button: 0, pointerId: 1 });
  const click = (detail = 1) =>
    button.onclick?.({ detail, preventDefault() {} });
  down();
  f.advance(199);
  assert(!button.classList.contains("is-holding"));
  f.advance(1);
  assert(button.classList.contains("is-holding"));
  button.dispatchEvent({ type: "pointerup" });
  assert.equal(f.effects.at(-1).keyframes[0].strokeDashoffset, "63");
  click();
  assert.deepEqual(calls, cancelShortAfterFeedback ? [] : ["short"]);
  calls.length = 0;
  down();
  button.dispatchEvent({ type: "lostpointercapture" });
  click();
  f.advance(2500);
  assert.deepEqual(calls, []);
  down();
  f.advance(1999);
  assert(!button.classList.contains("is-completing"));
  f.advance(1);
  assert(button.classList.contains("is-completing"));
  button.dispatchEvent({ type: "pointerup" });
  click();
  f.advance(450);
  assert.deepEqual(calls, ["long"]);
  down();
  f.advance(2000);
  f.window.dispatchEvent({ type: "blur" });
  f.advance(450);
  assert.deepEqual(calls, ["long"]);
  enabled = false;
  down();
  click(0);
  f.advance(2500);
  assert.deepEqual(calls, ["long"]);
  enabled = true;
  down();
  controller.dispose();
  f.advance(2500);
  assert.deepEqual(calls, ["long"]);
  assert.equal(f.timers.size, 0);
  assert(!button.classList.contains("is-holding"));
}
console.log(
  "Native holds verified at 200/2000 ms, with short-press policies, loss of capture, blur, disabling and disposal.",
);
