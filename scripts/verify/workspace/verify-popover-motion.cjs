"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
let source = read("assets/js/ui/popover.js");
if (process.argv.includes("--published")) {
  const runtime = read("_site/assets/js/ui/agenda-runtime.min.js");
  let adapter, hint;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "AssignmentExpression" &&
      node.left?.property?.name === "popover"
    )
      adapter = runtime.slice(node.start, node.end);
    if (
      node.type === "CallExpression" &&
      node.callee?.type === "ArrowFunctionExpression"
    ) {
      const code = runtime.slice(node.start, node.end);
      if (
        code.includes('"siteHint"') &&
        code.includes(".dismissHint=") &&
        (!hint || code.length < hint.length)
      )
        hint = code;
    }
    for (const item of Object.values(node)) {
      if (Array.isArray(item)) item.forEach(visit);
      else if (item && typeof item === "object") visit(item);
    }
  }
  visit(acorn.parse(runtime, { ecmaVersion: "latest" }));
  assert(adapter && hint);
  source = `${adapter};${hint};`;
}

const f = fixture();
Object.defineProperties(f.Node.prototype, {
  id: {
    get() {
      return this.getAttribute("id") || "";
    },
    set(value) {
      this.setAttribute("id", value);
    },
  },
  parentNode: {
    get() {
      return this.parentElement;
    },
  },
});
f.Node.prototype.before = function (node) {
  const parent = this.parentElement;
  node.remove();
  parent.children.splice(parent.children.indexOf(this), 0, node);
  node.parentElement = parent;
};
f.Node.prototype.replaceWith = function (node) {
  this.before(node);
  this.remove();
};
const body = new f.Node("body");
body.append(f.workspace);
f.document.body = body;
f.document.documentElement = new f.Node("html");
f.document.createComment = () => new f.Node("comment");
f.window.innerWidth = 180;
const observers = [];
const timers = new Map();
let next = 0;
const computed = f.context.getComputedStyle;
Object.assign(f.context, {
  Node: f.Node,
  Element: f.Node,
  HTMLElement: f.Node,
  HTMLDetailsElement: class {},
  AbortController,
  requestAnimationFrame: f.window.requestAnimationFrame,
  cancelAnimationFrame: f.window.cancelAnimationFrame,
  getComputedStyle: (node) => ({ ...computed(node), *[Symbol.iterator]() {} }),
  setTimeout(callback) {
    const id = ++next;
    timers.set(id, callback);
    return id;
  },
  clearTimeout(id) {
    timers.delete(id);
  },
  MutationObserver: class {
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe() {
      this.active = true;
    }
    disconnect() {
      this.active = false;
    }
  },
});
vm.runInContext(source, f.context);
const hint = body.querySelector("#siteHint");
hint.rect.width = 90;
hint.rect.height = 25;
hint.getBoundingClientRect = () => {
  const left = parseFloat(hint.style.left) || 0;
  const top = parseFloat(hint.style.top) || 0;
  return { ...hint.rect, left, top, right: left + 90, bottom: top + 25 };
};
function anchor(text, left, top) {
  const button = new f.Node("button", { "data-hint-text": text });
  Object.assign(button.rect, {
    left,
    right: left + 20,
    top,
    bottom: top + 20,
    width: 20,
    height: 20,
  });
  Object.assign(button.dataset, { hintText: text, hint: "detail" });
  body.append(button);
  return button;
}
const a = anchor("A", 1, 5);
const b = anchor("B", 155, 110);
const fire = (type, target) => f.document.dispatchEvent({ type, target });
const runTimers = () => {
  for (const [id, callback] of [...timers]) {
    timers.delete(id);
    callback();
  }
};
fire("pointerover", a);
const stale = [...timers.values()][0];
fire("focusin", b);
runTimers();
stale();
assert.equal(hint.textContent, "B");
assert.equal(hint.style.left, "80px");
assert.equal(hint.dataset.popArrowSide, "bottom");
assert.equal(a.getAttribute("aria-describedby"), null);
b.hidden = true;
observers
  .filter((observer) => observer.active)
  .forEach((observer) => observer.callback([{ target: b }]));
assert(hint.hidden);
assert.equal(b.getAttribute("aria-describedby"), null);
fire("focusin", a);
runTimers();
assert.equal(hint.style.left, "10px");
assert.equal(hint.dataset.popArrowSide, "top");

const menu = new f.Node("div", { popover: "auto" }, 28, 96);
body.append(menu);
const api = f.app.ui.popover.create(menu, { trigger: () => a });
a.focus();
api.show();
assert(hint.hidden);
f.frame();
const arrow = body.querySelector(".pop-arrow");
assert(arrow && !menu.contains(arrow));
assert.equal(arrow.dataset.popArrowSide, "top");
const tracks = f.effects.slice(-2);
assert.deepEqual(
  tracks.map((effect) => effect.element),
  [menu, arrow],
);
assert(
  tracks.every(
    (effect) => effect.startTime === 100 && effect.options.duration === 160,
  ),
);
fire("scroll", menu);
f.frame();
assert.equal(f.effects.at(-1), tracks[1]);
f.document.dispatchEvent({ type: "keydown", key: "Escape" });
assert(!api.isOpen());
assert.equal(body.querySelector(".pop-arrow"), null);
assert.equal(f.document.activeElement, a);
assert(tracks.every((effect) => effect.cancelled));
api.destroy();
console.log(
  "Popover motion verified with narrow-edge geometry, stale hints, hidden anchors, shared menu-arrow timing and focus restoration.",
);
