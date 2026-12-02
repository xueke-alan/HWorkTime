"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const read = (file) =>
  fs.readFileSync(path.join(root, published ? "_site" : "", file), "utf8");
const f = fixture();
Object.defineProperty(f.Node.prototype, "id", {
  get() {
    return this.getAttribute("id") || "";
  },
  set(value) {
    this.setAttribute("id", value);
  },
});
let observed = 0;
f.context.ResizeObserver = class {
  observe() {
    observed++;
  }
  disconnect() {
    observed--;
  }
};
f.app.ui.native = { createElement: f.document.createElement, setGroup() {} };
f.app.games = {};
vm.runInContext(read("assets/js/games/ui.js"), f.context);
f.app.games.createIcon = () => new f.Node("svg");

const signal = new AbortController();
const levels = f.app.games.createLevelPage(
  f.root,
  "test-levels",
  signal.signal,
);
const grid = new f.Node("div");
levels.entries.append(grid);
const cards = Array.from({ length: 30 }, () => new f.Node("button"));
const opened = [];
cards.forEach((card, index) =>
  card.addEventListener("click", () => {
    if (!card.hidden && !signal.signal.aborted) opened.push(index);
  }),
);
grid.append(...cards);
const ranges = levels.addRanges(grid);
assert.equal(f.effects.length, 0);
assert.equal(observed, 1);
levels.entries.scrollTop = 80;
ranges.reveal(10);
assert.equal(levels.entries.scrollTop, 0);
assert.equal(f.effects.at(-1).keyframes[0].transform, "translateX(-14px)");
ranges.reveal(20);
assert(f.effects[0].cancelled);
cards[24].dispatchEvent({ type: "click" });
assert.deepEqual(opened, [24]);
ranges.reveal(10);
assert.equal(f.effects.at(-1).keyframes[0].transform, "translateX(14px)");
assert.equal(
  levels.categories.children[1].getAttribute("aria-pressed"),
  "true",
);
levels.entries.scrollTop = 70;
ranges.reveal(12);
assert.equal(levels.entries.scrollTop, 70);
assert.equal(f.effects.length, 3);
levels.selectCategory("unranked");
assert.equal(f.effects.at(-1).keyframes[0].transform, "translateX(0px)");
signal.abort();
assert.equal(observed, 0);
assert(f.effects.every((effect) => effect.cancelled));
ranges.reveal(0);
assert(cards[0].hidden);
assert.equal(levels.entries.dataset.category, "unranked");

for (const [game, integration] of [
  ["garden", /\.addRanges\(/],
  ["lights-out", /\.selectCategory\(data\.chapter, data\.chapter\)/],
])
  assert.match(read(`assets/js/games/${game}.js`), integration, game);
console.log(
  "Game level catalog verified with ordered ranges, stationary categories, latest selection, stable scroll and abort cleanup.",
);
