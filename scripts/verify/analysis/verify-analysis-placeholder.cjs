"use strict";
// Run the real renderer against a small DOM host, without launching a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../../.."));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
class Node {
  childNodes = [];
  dataset = {};
  className = "";
  style = { setProperty() {}, removeProperty() {} };
  attributes = new Map();
  classList = {
    contains: (name) => this.className.split(" ").includes(name),
    add: (...names) => (this.className += " " + names.join(" ")),
    remove: (...names) => {
      this.className = this.className
        .split(" ")
        .filter((s) => !names.includes(s))
        .join(" ");
    },
    toggle: (name, on) =>
      on ? this.classList.add(name) : this.classList.remove(name),
  };
  get textContent() {
    return this.childNodes.map((node) => node.textContent).join("");
  }
  set textContent(value) {
    this.childNodes = [{ textContent: value }];
  }
  set innerHTML(value) {
    this.textContent = value;
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node.parent)
        node.parent.childNodes = node.parent.childNodes.filter(
          (n) => n !== node,
        );
      node.parent = this;
      this.childNodes.push(node);
    }
  }
  replaceChildren(...nodes) {
    this.childNodes = [];
    this.append(...nodes);
  }
  cloneNode() {
    const node = new Node();
    node.className = this.className;
    return node;
  }
  matches(selector) {
    return selector
      .split(",")
      .some((part) => this.className.split(" ").includes(part.trim().slice(1)));
  }
  querySelectorAll(selector) {
    return this.childNodes.flatMap((child) => [
      ...(child.matches?.(selector) ? [child] : []),
      ...(child.querySelectorAll?.(selector) || []),
    ]);
  }
  contains(node) {
    return (
      this === node || this.childNodes.some((child) => child.contains?.(node))
    );
  }
  remove() {
    this.parent.childNodes = this.parent.childNodes.filter(
      (node) => node !== this,
    );
  }
  listeners = new Map();
  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }
  removeEventListener(name) {
    this.listeners.delete(name);
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  animate() {}
}
const nodes = new Map();
const element = (id) => {
  if (!nodes.has(id)) nodes.set(id, new Node());
  return nodes.get(id);
};
const preference = { matches: false };
let frame;
const app = {
  ui: {
    animationCompat: { preference: () => preference },
    numbers: {
      set(target, value) {
        const number = new Node();
        number.textContent = value;
        target.replaceChildren(number);
      },
      reveal() {},
      settle() {},
    },
  },
};
const window = {
  document: { hidden: false, createElement: () => new Node() },
  Element: Node,
  performance: { now: () => 0 },
  requestAnimationFrame: (callback) => {
    frame = callback;
    return 1;
  },
  cancelAnimationFrame() {},
};
vm.runInNewContext(read("assets/js/ui/analysis-renderer.js"), {
  WorkTimeApp: app,
});
const renderer = app.ui.createAnalysisRenderer({
  element,
  window,
  onFrame() {},
});
const field = new Node();
field.className = "analysis-metric-value";
renderer.syncMarkup(field, "提前 1 min");
renderer.animated = true;
function transition(before, after) {
  renderer.syncMarkup(field, after);
  const [incoming, outgoing] = field.childNodes;
  const finalNodes = [...incoming.childNodes];
  assert.equal(incoming.textContent, after);
  assert.equal(
    outgoing.textContent,
    before,
    "The entire previous value rolls together",
  );
  assert.equal(outgoing.attributes.get("aria-hidden"), "true");
  assert.ok(incoming.style.transform.includes("100%"));
  renderer.runMotion();
  frame(200);
  assert.notEqual(outgoing.style.transform, "translateY(0%)");
  frame(450);
  assert.deepEqual(
    field.childNodes,
    [incoming, outgoing],
    "Natural completion never unwraps or removes metric rows",
  );
  assert.equal(incoming.style.transform, "translateY(0%)");
  // The controller explicitly stops before the next render, releasing rows
  // then rather than on the terminal animation frame.
  renderer.stopMotion(false);
  assert.deepEqual(
    field.childNodes,
    finalNodes,
    "Settling retains the exact incoming DOM",
  );
  assert.equal(field.dataset.value, after);
  assert.ok(!field.className.includes("analysis-value-rolling"));
}
transition("提前 1 min", "-");
transition("-", "−20.29%");
renderer.syncMarkup(field, "-");
renderer.stopMotion(false);
assert.equal(
  field.textContent,
  "-",
  "Rapid switching settles the row before the next update",
);
transition("-", "+6.40 h");
renderer.animated = false;
renderer.syncMarkup(field, "-");
assert.equal(field.textContent, "-");
assert.ok(!field.className.includes("analysis-value-rolling"));

// Use the actual number renderer as well: the 400ms chart job must not cut
// short digits staggered to 448ms, nor trigger cleanup at either endpoint.
const timers = new Map();
let timerId = 0;
window.document.documentElement = new Node();
window.document.addEventListener = () => {};
window.document.removeEventListener = () => {};
app.ui.animationCompat.listen = () => () => {};
vm.runInNewContext(read("assets/js/summary-numbers.js"), {
  WorkTimeApp: app,
  document: window.document,
  Element: Node,
  setTimeout: (callback) => {
    const id = ++timerId;
    timers.set(id, callback);
    return id;
  },
  clearTimeout: (id) => timers.delete(id),
});
app.i18n = { decimalSeparator: "." };
const metrics = element("analysisMetrics");
metrics.append(field);
renderer.syncMarkup(field, "17:30");
renderer.animated = true;
renderer.syncMarkup(field, "21:05");
const tracks = field.querySelectorAll(".summary-number-track");
const saved = tracks.map((track) => ({
  track,
  className: track.className,
  children: [...track.childNodes],
}));
assert.equal(tracks.length, 4);
renderer.runMotion();
frame(400);
assert.equal(
  timers.size,
  4,
  "Staggered digits continue after chart completion",
);
for (const { track, className, children } of saved) {
  assert.deepEqual(track.childNodes, children);
  assert.equal(track.className, className);
  track.listeners.get("animationend")({ target: track });
  assert.deepEqual(
    track.childNodes,
    children,
    "Digit completion preserves DOM",
  );
  assert.equal(track.className, className, "Digit completion preserves layers");
}
assert.equal(timers.size, 0, "No metric cleanup is scheduled after rolling");
renderer.stopMotion(false);
assert.equal(field.querySelectorAll(".summary-number-outgoing").length, 0);
renderer.syncMarkup(field, "08:45");
renderer.runMotion();
window.document.hidden = true;
frame(100);
assert.equal(field.querySelectorAll(".summary-number-outgoing").length, 0);
assert.equal(timers.size, 0, "Hidden pages release all pending digit work");
window.document.hidden = false;
const rules = new Map();
postcss.parse(read("assets/css/analysis.css")).walkRules((rule) => {
  rules.set(
    rule.selector,
    Object.fromEntries(
      rule.nodes.filter((n) => n.type === "decl").map((n) => [n.prop, n.value]),
    ),
  );
});
assert.equal(rules.get(".analysis-value-outgoing").position, "absolute");
assert.equal(rules.get(".analysis-value-outgoing").width, "max-content");
assert.equal(
  rules.get(".analysis-metric-group-Comparison .analysis-value-outgoing")[
    "inset-inline-end"
  ],
  "0",
);
assert.equal(
  rules.get(".analysis-value-rolling")["clip-path"],
  "inset(0 -100vw)",
);
assert.equal(
  rules.get(
    ".analysis-metric-value .number-roll-up,\n.analysis-metric-value .number-roll-down,\n.analysis-value-row,\n.analysis-ratio-row",
  )["will-change"],
  "transform",
);
const locales = Object.fromEntries(
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].map((language) => [
    language,
    {},
  ]),
);
vm.runInNewContext(read("assets/js/locales/additions.js"), {
  WorkTimeApp: { data: { locales } },
});
for (const [language, messages] of Object.entries(locales)) {
  assert.ok(messages["analysis.later"].includes("min"), language);
  assert.ok(messages["analysis.earlier"].includes("min"), language);
  assert.equal(messages["analysis.morePoints"], "+{value}%", language);
  assert.equal(messages["analysis.fewerPoints"], "−{value}%", language);
}
console.log(
  "Analysis units and complete value/placeholder rolls verified without a browser.",
);
