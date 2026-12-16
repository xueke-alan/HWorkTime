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
const matches = f.Node.prototype.matches;
f.Node.prototype.matches = function (selector) {
  return selector.split(",").some((part) => {
    const name = part.trim();
    return name === ":disabled"
      ? this.hasAttribute("disabled")
      : matches.call(this, name);
  });
};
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
f.Node.prototype.replaceChildren = function (...nodes) {
  for (const child of [...this.children]) child.remove();
  this.append(...nodes);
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
    observe(target, options) {
      this.active = true;
      this.target = target;
      this.options = options;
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
const trackingBody = () =>
  observers.some(
    (item) => item.active && item.target === body && item.options.subtree,
  );
assert.equal(trackingBody(), false, "Closed popovers do not observe the body");
fire("pointerover", a);
const stale = [...timers.values()][0];
fire("focusin", b);
runTimers();
stale();
assert.equal(hint.textContent, "B");
assert.equal(trackingBody(), true);
assert.equal(hint.style.left, "80px");
assert.equal(hint.dataset.popArrowSide, "bottom");
assert.equal(a.getAttribute("aria-describedby"), null);
b.hidden = true;
observers
  .filter((observer) => observer.active)
  .forEach((observer) => observer.callback([{ target: b }]));
assert(hint.hidden);
assert.equal(
  trackingBody(),
  false,
  "Closing the last hint releases the observer",
);
assert.equal(b.getAttribute("aria-describedby"), null);
const day = new f.Node("div", { class: "day", "data-date": "2026-12-30" });
Object.assign(day.rect, {
  left: 30,
  right: 150,
  width: 120,
  top: 70,
  bottom: 170,
  height: 100,
});
body.append(day);
const countdown = anchor("9 workdays", 80, 110);
countdown.classList.add("day-break-countdown");
day.append(countdown);
fire("pointerover", countdown);
runTimers();
assert.equal(hint.style.top, "37px", "8px above the entire date card");
assert.equal(hint.style.left, "45px");
assert.equal(hint.dataset.popArrowSide, "bottom");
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

async function verifyPetHint() {
  const requests = [];
  const actions = [];
  f.app.ui.createElements = () => ({ icon: (id) => `#icon-${id}` });
  f.app.services = {
    appBridge: { dispatch: (...args) => actions.push(args) },
  };
  f.app.games = {
    pocketPetMedia: {
      readPortrait(sprite) {
        const request = Promise.withResolvers();
        requests.push({ sprite, ...request });
        return request.promise;
      },
    },
  };
  const released = [];
  f.context.URL = {
    createObjectURL: () => "blob:portrait",
    revokeObjectURL: (url) => released.push(url),
  };
  const createElement = f.document.createElement;
  let sleepPixel = 255;
  f.document.createElement = (tag) => {
    const node = createElement(tag);
    if (tag === "canvas")
      node.getContext = () => ({
        drawImage: (_image, ...args) =>
          assert.deepEqual(args, [72, 72, 24, 24, 0, 0, 24, 24]),
        getImageData: () => ({
          data: new Uint8ClampedArray([0, 0, 0, sleepPixel]),
        }),
      });
    return node;
  };
  const awake = "Mood\t81%\nFullness\t96%\nSleep status\tAwake";
  const awakeRows = ["Mood", "81%", "Fullness", "96%", "Sleep status", "Awake"];
  const readRows = (details) =>
    details.firstElementChild.children.map((item) => item.textContent);
  const pet = anchor(awake, 60, 110);
  pet.setAttribute("data-hint-trigger", "click");
  pet.setAttribute("aria-label", "View companion details");
  pet.setAttribute("aria-expanded", "false");
  Object.assign(pet.dataset, {
    hintPetName: "<Mochi>",
    hintPetOpenLabel: "Open Pocket Companion",
    hintPetGrowth: "Child",
    hintPetSprite: "first.png",
    hintPetFrameSize: "24",
    hintPetPose: "awake",
  });
  fire("pointerover", pet);
  fire("focusin", pet);
  runTimers();
  assert.equal(requests.length, 0);
  assert(hint.hidden);
  fire("click", pet);
  assert.equal(requests[0].sprite, "first.png");
  const [header, details] = hint.children;
  const [identity, tile] = header.children;
  const [name, meta] = identity.children;
  const [growth, action] = meta.children;
  const frame = tile.firstElementChild;
  assert.equal(name.tagName, "STRONG");
  assert.equal(name.textContent, "<Mochi>");
  assert.equal(name.title, "<Mochi>");
  assert.equal(meta.className, "site-pet-hint-meta");
  assert.equal(growth.textContent, "Child");
  assert.equal(growth.hidden, false);
  assert.deepEqual(readRows(details), awakeRows);
  assert(!tile.hidden);
  assert(frame.hidden);
  assert.equal(frame.dataset.pose, "awake");
  assert.equal(pet.getAttribute("aria-expanded"), "true");
  assert.equal(pet.getAttribute("aria-describedby"), null);
  assert.equal(hint.getAttribute("role"), "region");
  assert.equal(hint.getAttribute("aria-label"), "View companion details");
  assert.equal(action.tagName, "BUTTON");
  assert.equal(action.getAttribute("aria-label"), "Open Pocket Companion");
  assert.equal(action.innerHTML, "#icon-arrow-up-right");
  f.document.dispatchEvent({ type: "keydown", key: "Tab", target: pet });
  assert.equal(f.document.activeElement, action);
  f.document.dispatchEvent({
    type: "keydown",
    key: "Tab",
    shiftKey: true,
    target: action,
  });
  assert.equal(f.document.activeElement, pet);

  const observer = observers.find(
    (observer) =>
      observer.active &&
      observer.target === pet &&
      observer.options.attributeFilter.includes("data-hint-pet-name"),
  );
  assert.ok(observer);
  const refresh = (attributeName) =>
    observer.callback([{ target: pet, attributeName }]);
  pet.dataset.hintPetName = "A very long name for a Pocket Companion";
  refresh("data-hint-pet-name");
  assert.equal(name.textContent, pet.dataset.hintPetName);
  assert.equal(name.title, pet.dataset.hintPetName);
  pet.dataset.hintPetGrowth = "Teen";
  assert(observer.options.attributeFilter.includes("data-hint-pet-growth"));
  refresh("data-hint-pet-growth");
  assert.equal(growth.textContent, "Teen");
  assert.equal(requests.length, 1);
  const asleep = "Mood\t81%\nFullness\t96%\nSleep status\tAsleep";
  pet.dataset.hintText = asleep;
  pet.dataset.hintPetPose = "asleep";
  refresh("data-hint-text");
  assert.deepEqual(readRows(details), [...awakeRows.slice(0, -1), "Asleep"]);
  assert.equal(frame.dataset.pose, "asleep");
  assert.equal(requests.length, 1);

  pet.dataset.hintPetSprite = "second.png";
  refresh("data-hint-pet-sprite");
  assert.equal(requests[1].sprite, "second.png");
  assert(!tile.hidden);
  assert(frame.hidden);
  requests[0].resolve(new Blob());
  await new Promise(setImmediate);
  assert.equal(frame.firstElementChild, null);
  requests[1].resolve(new Blob());
  await new Promise(setImmediate);
  const image = frame.firstElementChild;
  assert.equal(image.src, "blob:portrait");
  assert.equal(image.alt, "");
  Object.assign(image, { naturalWidth: 96, naturalHeight: 96 });
  image.onload();
  assert.equal(image.style.width, "400%");
  assert.equal(tile.hidden, false);
  assert.equal(frame.hidden, false);
  assert(frame.classList.contains("has-second-frame"));
  assert(frame.classList.contains("has-sleep-frame"));
  sleepPixel = 0;
  image.onload();
  assert(!frame.classList.contains("has-sleep-frame"));
  assert.equal(frame.dataset.pose, "asleep");
  pet.dataset.hintText = awake;
  pet.dataset.hintPetPose = "awake";
  refresh("data-hint-pet-pose");
  assert.equal(frame.dataset.pose, "awake");
  assert.equal(frame.firstElementChild, image);
  assert.equal(requests.length, 2);
  fire("pointerout", pet);
  fire("pointerover", a);
  fire("pointerdown", name);
  fire("click", name);
  assert.equal(hint.hidden, false);
  fire("pointerdown", pet);
  assert.equal(hint.hidden, false);
  fire("click", pet);
  assert(hint.hidden);
  assert.equal(pet.getAttribute("aria-expanded"), "false");
  assert.equal(hint.getAttribute("role"), "tooltip");
  assert.deepEqual(released, ["blob:portrait"]);

  fire("click", pet);
  requests[2].resolve(null);
  await new Promise(setImmediate);
  const missingTile = hint.children[0].children[1];
  assert(!missingTile.hidden);
  assert(missingTile.firstElementChild.hidden);
  assert.deepEqual(readRows(hint.children[1]), awakeRows);
  f.document.dispatchEvent({ type: "keydown", key: "Escape", target: pet });
  assert(hint.hidden);
  assert.equal(pet.getAttribute("aria-expanded"), "false");

  Object.assign(pet.dataset, {
    hintText: "Hatching",
    hintPetGrowth: "",
    hintPetPose: "egg",
    hintPetSprite: "egg.png",
    hintPetFrameSize: "16",
  });
  fire("click", pet);
  assert.equal(requests[3].sprite, "egg.png");
  requests[3].resolve(new Blob());
  await new Promise(setImmediate);
  const eggTile = hint.children[0].children[1];
  const [eggGrowth, eggAction] = hint.querySelector(
    ".site-pet-hint-meta",
  ).children;
  assert(eggGrowth.hidden);
  assert(!eggAction.hidden);
  const eggFrame = eggTile.firstElementChild;
  const eggImage = eggFrame.firstElementChild;
  Object.assign(eggImage, { naturalWidth: 32, naturalHeight: 16 });
  eggImage.onload();
  assert.equal(eggFrame.dataset.pose, "egg");
  assert(eggFrame.classList.contains("has-second-frame"));
  assert(!eggFrame.classList.contains("has-sleep-frame"));
  assert.equal(hint.children[1].textContent, "Hatching");
  fire("pointerdown", a);
  assert(hint.hidden);
  assert.equal(pet.getAttribute("aria-expanded"), "false");

  const empty = anchor("No companion details available", 60, 110);
  empty.setAttribute("data-hint-trigger", "click");
  empty.dataset.hintPetName = "Pocket Pet";
  empty.dataset.hintPetOpenLabel = "Open Pocket Companion";
  fire("click", empty);
  assert.equal(hint.children[1].textContent, "No companion details available");
  const emptyTile = hint.children[0].children[1];
  assert(!emptyTile.hidden);
  assert(emptyTile.firstElementChild.hidden);
  assert.equal(requests.length, 4);
  hint.querySelector(".site-pet-hint-open").onclick();
  assert(hint.hidden);
  assert.equal(f.document.activeElement, empty);
  assert.deepEqual(actions, [["game-pocket-pet", "open"]]);
  fire("focusin", a);
  runTimers();
  assert.equal(empty.getAttribute("aria-expanded"), "false");
  assert.equal(hint.textContent, "A");
}

verifyPetHint()
  .then(() => {
    console.log(
      "Popover motion, focus restoration, and live pet hints with deferred portraits verified.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
