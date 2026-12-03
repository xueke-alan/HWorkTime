"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const f = fixture(),
  app = f.app;
const base = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const read = (file) => fs.readFileSync(path.join(base, file), "utf8");
const load = (file) =>
  vm.runInContext(read(file), f.context, { filename: file });
const copy = (v) => JSON.parse(JSON.stringify(v));
app.services = {};
app.data = {};
// Exercise the same lazy dependencies as the menu, also against packaged assets.
f.run("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const id = "game-twenty-four",
  entry = app.games.get(id);
const pack = require("../../lib/offline-resources.cjs")
  .offlineResources(base)
  .find((game) => game.id === id);
for (const file of [...entry.rules, entry.source, entry.style])
  assert.ok(pack.assets.includes(file), file);
for (const dependency of entry.rules) load(dependency);
load(entry.source);
assert.match(read(entry.style), /twenty-four-rail/);
f.run("assets/js/services/game-archive.js");
const r = app.games.twentyFourRules,
  archive = app.services.gameArchive;
for (const lang of ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + lang + ".js");
  load("assets/js/locales/runtime/games/" + lang + ".js");
  const loc = app.data.locales[lang];
  for (const k of [
    entry.nameKey,
    entry.descriptionKey,
    "games.twentyFour.help",
    "games.twentyFour.summary",
    "games.jump.again",
  ])
    assert.ok(loc[k], lang + ": " + k);
  assert.equal(loc["games.twentyFour.time"], undefined, lang);
}
app.i18n = {
  t: (key, args = {}) =>
    app.data.locales["zh-CN"][key].replace(/\{(\w+)\}/g, (_, k) => args[k]),
};
const ordered = Array.from({ length: 52 }, (_, i) => i);
function solvedCount(deck) {
  return Array.from({ length: 13 }, (_, i) =>
    r.solvable(deck.slice(i * 4, i * 4 + 4)),
  ).filter(Boolean).length;
}
assert.equal(solvedCount(ordered), 12);
let seed = 24;
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const counts = new Set();
for (let i = 0; i < 128; i++) {
  const s = r.create(null, random);
  assert.deepEqual(
    Array.from(s.deck).sort((a, b) => a - b),
    ordered,
  );
  counts.add(solvedCount(s.deck));
}
assert.deepEqual([...counts].sort(), [11, 12, 13]);
const perfect = ordered.slice();
[perfect[5], perfect[20]] = [perfect[20], perfect[5]];
assert.equal(solvedCount(perfect), 13);
function round() {
  return { ...r.create(null, random), deck: perfect.slice() };
}
function packed(state) {
  return { version: 1, state, best: r.total(state), highestLevel: state.level };
}
const fraction = round();
fraction.deck = [
  2,
  15,
  7,
  20,
  ...ordered.filter((n) => ![2, 15, 7, 20].includes(n)),
];
assert.equal(r.solvable(fraction.deck.slice(0, 4)), true);
assert.equal(r.solvable([0, 13, 26, 39]), false);
assert.ok(r.move(fraction, 2, "÷", 0));
assert.deepEqual(copy(r.board(fraction)[2].value), [8, 3]);
assert.ok(r.move(fraction, 1, "−", 2));
assert.deepEqual(copy(r.board(fraction)[1].value), [1, 3]);
assert.deepEqual(copy(r.board(fraction)[1].sources), [15, 7, 2]);
r.undo(fraction);
assert.equal(fraction.moves.length, 1);
assert.ok(r.move(fraction, 1, "−", 2));
assert.ok(r.move(fraction, 3, "÷", 1));
assert.deepEqual(copy(fraction.outcomes), [true]);
const zero = round();
zero.deck = fraction.deck.slice();
assert.ok(r.move(zero, 0, "−", 1));
assert.equal(r.move(zero, 2, "÷", 0), false);
assert.equal(zero.moves.length, 1);
const negative = round();
r.move(negative, 0, "−", 1);
assert.deepEqual(copy(r.board(negative)[0].value), [-1, 1]);
for (let n = 0; n <= 13; n++) {
  const s = round();
  s.outcomes = Array.from({ length: 13 }, (_, i) => i < n);
  assert.equal(r.total(s), n === 13 ? 15 : n);
  assert.equal(r.lives(s), n < 11 ? 1 : 2);
  assert.deepEqual(copy(archive.normalize(id, packed(s)).state), copy(s));
  const next = r.create(s, random);
  assert.equal(next.level, 2);
  assert.equal(next.bank, r.total(s));
  assert.equal(next.openingLives, r.lives(s));
  next.outcomes = Array(13).fill(n === 0);
  if (n === 0) {
    assert.equal(r.lives(next), 2);
    assert.equal(r.total(next), 15);
  }
  if (n === 1) {
    assert.equal(r.lives(next), 0);
    assert.equal(r.create(next), null);
  }
}
for (const corrupt of [
  { ...round(), deck: Array(52).fill(0) },
  { ...round(), moves: [[0, "÷", 0]] },
  {
    ...round(),
    moves: [
      [0, "+", 1],
      [1, "×", 2],
    ],
  },
  { ...round(), remaining: -1 },
])
  assert.throws(() => archive.normalize(id, packed(corrupt)));

const data = new Map();
const storage = {
  getItem: (k) => data.get(k) ?? null,
  setItem: (k, v) => data.set(k, v),
};
Object.assign(
  archive,
  archive.create(() => storage),
);
const key = archive.keys[id],
  stored = () => JSON.parse(storage.getItem(key));
Object.assign(f.context, {
  setTimeout: f.window.setTimeout,
  clearTimeout: f.window.clearTimeout,
});
app.ui.native = { createElement: f.document.createElement };
f.document.createElementNS = (_, tag) => f.document.createElement(tag);
app.games.createPauseCover = () => () => {};
app.games.createRestartPrompt = () => ({ isOpen: () => false });
app.games.createHelp = () => ({ isOpen: () => false, refresh() {} });
f.Node.prototype.replaceChildren = function (...nodes) {
  for (const child of [...this.children]) child.remove();
  this.append(...nodes);
};
function tick(ms) {
  f.advance(ms);
}
function mount() {
  const abort = new AbortController();
  const session = app.games
    .get(id)
    .create({ container: f.root, signal: abort.signal });
  const items = f.root.querySelectorAll("button");
  const action = (name) =>
    items.find((el) => el.dataset.twentyFourAction === name);
  return {
    session,
    action,
    click(name) {
      action(name).dispatchEvent({ type: "click" });
    },
    close() {
      abort.abort();
      session.dispose();
      assert.equal(f.timers.size, 0);
    },
  };
}
let view = mount();
const stock = () => f.root.querySelector(".twenty-four-stock");
const discard = () => f.root.querySelector(".twenty-four-discard");
const stat = (id) =>
  f.root
    .querySelector(".twenty-four-rail")
    .children.find((el) => el.dataset.stat === id);
const lives = () =>
  f.root
    .querySelectorAll(".twenty-four-joker")
    .map((card) => !card.classList.contains("is-spent"));
assert.deepEqual(
  f.root
    .querySelector(".twenty-four-rail")
    .children.slice(0, 5)
    .map((el) => el.dataset.stat),
  ["level", "total", "lives", "points", "best"],
);
assert.deepEqual(
  f.root
    .querySelector(".twenty-four-actions")
    .children.map((el) => el.dataset.twentyFourAction),
  ["reset", "undo", "skip"],
);
assert.equal(stock().children[0].textContent, "12");
assert.equal(stock().parentElement, stat("lives").parentElement);
assert.equal(
  discard().parentElement,
  f.root.querySelector(".twenty-four-table"),
);
assert.equal(f.root.querySelector(".twenty-four-hint"), null);
assert.deepEqual(lives(), [true, true]);
assert.equal(f.root.querySelectorAll(".twenty-four-joker-back").length, 2);
assert.match(read("index.html"), /id="icon-joker"/);
tick(0);
tick(220);
view.close();
assert.equal(stored().dealStage, 2);
view = mount();
assert.ok(view.action("skip").disabled);
view.click("pause");
assert.equal(view.action("card-2").hidden, true);
tick(220);
assert.equal(view.action("card-2").hidden, false);
view.close();
data.clear();
view = mount();
for (let i = 0; i < 4; i++) {
  stock().rect = { ...stock().rect, left: 400, top: 60, width: 40, height: 56 };
  view.action("card-" + i).rect = {
    ...stock().rect,
    left: 100,
    top: 100,
    width: 100,
    height: 140,
  };
  tick(i ? 220 : 0);
  const flight = f.effects.at(-1);
  assert.equal(flight.element, view.action("card-" + i));
  assert.match(
    flight.keyframes[0].transform,
    /translate\(300px, -40px\) scale\(0.4, 0.4\)/,
  );
  const shown = [0, 1, 2, 3].filter((n) => !view.action("card-" + n).hidden);
  assert.equal(shown.length, i + 1);
  assert.ok(view.action("skip").disabled);
}
tick(220);
assert.equal(view.action("skip").disabled, false);
const beforeWaiting = stored();
assert.equal(f.timers.size, 0);
tick(600000);
assert.deepEqual(stored(), beforeWaiting);
assert.equal(view.action("skip").disabled, false);
view.click("card-0");
view.click("+");
view.click("card-1");
assert.equal(stored().state.moves.length, 1);
assert.equal(
  view.action("card-0").querySelectorAll(".twenty-four-mini").length,
  2,
);
view.click("card-0");
view.click("+");
view.click("card-2");
const partial = stored();
assert.equal(
  view.action("card-0").querySelectorAll(".twenty-four-mini").length,
  3,
);
view.click("reset");
const restoredHand = stored();
assert.deepEqual(restoredHand.state, { ...partial.state, moves: [] });
assert.equal(restoredHand.dealStage, 5);
assert.equal(view.action("reset").disabled, true);
assert.equal(view.action("undo").disabled, true);
for (let i = 0; i < 4; i++)
  assert.equal(view.action("card-" + i).hidden, false);
view.click("card-0");
view.click("+");
view.click("card-1");
view.session.pause();
const draft = stored();
tick(120000);
view.session.resume();
assert.deepEqual(stored(), draft);
view.close();
view = mount();
assert.equal(view.action("skip").disabled, true);
view.click("pause");
const preview = view.action("card-0").querySelectorAll(".twenty-four-mini");
for (const [i, mini] of preview.entries()) {
  const card = draft.state.deck[i];
  const suit = ["♠", "♥", "♣", "♦"][Math.floor(card / 13)];
  const rank = (card % 13) + 1;
  const expected = { 1: "A", 11: "J", 12: "Q", 13: "K" }[rank] || String(rank);
  const face = mini.querySelector(".poker-card-face");
  assert.equal(face.querySelector(".poker-pip").textContent, suit);
  for (const corner of [
    face.querySelector(".poker-corner"),
    face.querySelector(".poker-opposite"),
  ]) {
    assert.equal(corner.children[0].textContent, expected);
    assert.equal(corner.children[1].textContent, suit);
  }
}
assert.equal(preview.length, 2);
view.click("undo");
assert.equal(stored().state.moves.length, 0);
assert.deepEqual(stored().state.deck, draft.state.deck);
discard().rect = {
  ...discard().rect,
  left: 20,
  top: 10,
  width: 40,
  height: 56,
};
const beforeDiscard = f.effects.length;
view.click("skip");
const outgoing = f.effects.slice(beforeDiscard);
assert.equal(outgoing.length, 4);
assert.ok(
  outgoing.every(
    (motion) =>
      motion.startTime === outgoing[0].startTime &&
      motion.keyframes[1].transform !== motion.keyframes[0].transform,
  ),
);
view.click("skip");
assert.deepEqual(stored().state.outcomes, [false]);
for (let left = 11; left > 0; left--) {
  assert.ok(view.action("skip").disabled);
  tick(260);
  assert.equal(stock().children[0].textContent, String(left));
  assert.equal(stock().classList.contains("is-empty"), false);
  tick(0);
  for (let stage = 1; stage <= 4; stage++) tick(220);
  view.click("skip");
}
tick(260);
tick(0);
for (let stage = 1; stage <= 4; stage++) tick(220);
assert.equal(stock().classList.contains("is-empty"), true);
view.close();
// Resume an old save with 20 ms left and solve its final A,2,3,4 hand.
const legacy = round();
legacy.deck = [...perfect.slice(4), ...perfect.slice(0, 4)];
legacy.level = 2;
legacy.openingLives = 1;
legacy.outcomes = Array(12).fill(true);
legacy.remaining = 20;
legacy.moves = [
  [0, "×", 1],
  [0, "×", 2],
];
storage.setItem(key, JSON.stringify(packed(legacy)));
view = mount();
assert.equal(Object.hasOwn(stored().state, "remaining"), false);
assert.deepEqual(stored().state.moves, legacy.moves);
assert.equal(stock().classList.contains("is-empty"), true);
assert.deepEqual(lives(), [false, true]);
view.click("pause");
view.click("card-0");
view.click("×");
tick(600000);
view.click("card-3");
assert.ok(f.root.querySelector(".twenty-four-result").hidden);
tick(260);
assert.equal(f.effects.at(-1).element, discard());
tick(420);
assert.equal(f.root.querySelector(".twenty-four-result").hidden, false);
assert.equal(stock().children[0].textContent, "13");
const result = stored();
assert.equal(r.total(result.state), 15);
assert.equal(result.best, 15);
assert.deepEqual(lives(), [true, true]);
assert.equal(stat("points").children[1].textContent, "15");
view.close();
view = mount();
assert.deepEqual(stored(), result);
view.click("advance");
assert.equal(stored().state.bank, 15);
assert.equal(stored().state.level, 3);
view.close();
const final = round();
Object.assign(final, {
  level: 2,
  openingLives: 1,
  bank: 7,
  outcomes: Array(9).fill(true),
});
const expired = { ...final, remaining: 0 };
const expiredSave = archive.normalize(id, { ...packed(expired), best: 16 });
assert.deepEqual(copy(expiredSave.state.outcomes), [
  ...final.outcomes,
  false,
  false,
  false,
  false,
]);
assert.equal(r.lives(expiredSave.state), 0);
assert.equal(r.total(expiredSave.state), 16);

storage.setItem(key, JSON.stringify(packed(final)));
view = mount();
assert.deepEqual(lives(), [false, true]);
view.click("pause");
for (let i = 0; i < 4; i++) {
  view.click("skip");
  if (i === 3) break;
  tick(260);
  tick(0);
  for (let stage = 1; stage <= 4; stage++) tick(220);
  assert.deepEqual(lives(), [false, true]);
  assert.equal(f.root.querySelector(".twenty-four-result").hidden, true);
}
tick(260);
tick(420);
assert.deepEqual(lives(), [false, false]);
assert.equal(r.lives(stored().state), 0);
assert.equal(stored().best, 16);
view.click("advance");
assert.deepEqual(lives(), [true, true]);
assert.equal(stored().state.level, 1);
assert.equal(stored().best, 16);
assert.equal(stored().highestLevel, 2);
view.close();
console.log(
  "24-point decks, exact arithmetic, 0–15 scoring, jokers, untimed play, legacy saves, and all six locales passed.",
);
