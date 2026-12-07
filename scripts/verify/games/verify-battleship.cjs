"use strict";
const { setupDouble } = require("../../lib/level-picker-view-double.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const styles = postcss.parse(read("assets/css/battleship.css"));
const hoverRules = [];
styles.walkRules((rule) => {
  if (rule.selector.includes(".sea-cell") && rule.selector.includes(":hover"))
    hoverRules.push(rule);
});
assert.ok(hoverRules.length);
for (const rule of hoverRules)
  rule.walkDecls((decl) =>
    assert.ok(
      ["background-color", "transition-delay"].includes(decl.prop),
      "Hover feedback keeps the hit area stationary",
    ),
  );
const effects = new Set();
styles.walkAtRules("keyframes", (rule) => effects.add(rule.params));
for (const name of [
  "sea-tide",
  "sea-bob",
  "sea-strike",
  "sea-ripple",
  "sea-clear-breathe",
  "sea-clear-ring",
  "sea-mark-in",
  "sea-settle",
  "sea-ending-wave",
  "sea-ending-shine",
  "sea-ending-shade",
  "sea-ending-title",
])
  assert.ok(effects.has(name), name);
const locales = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
const app = {
  games: {},
  services: {},
  data: { locales: Object.fromEntries(locales.map((l) => [l, {}])) },
};
const ctx = vm.createContext({ WorkTimeApp: app });
const load = (file) => vm.runInContext(read(file), ctx, { filename: file });
const copy = (v) => JSON.parse(JSON.stringify(v));
load("assets/js/games/registry.js");
load("assets/js/games/ui.js");
load("assets/js/games/battleship-rules.js");
load("assets/js/games/battleship.js");
load("assets/js/services/game-archive.js");
load("assets/js/locales/battleship.js");
const R = app.games.battleshipRules,
  id = "game-battleship",
  archive = app.services.gameArchive;
const fixed = [
  [0, 1, 2, 3, 4],
  [20, 21, 22, 23],
  [40, 41, 42],
  [60, 61, 62],
  [80, 81],
];
function rng(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function match(rule = "single", mode = "local", phase = "battle") {
  return R.restore({
    mode,
    rule,
    difficulty: "normal",
    fleets: [fixed, fixed],
    phase,
    turn: 0,
    path: [],
  });
}
for (let n = 0; n < 100; n++) assert.ok(R.validFleet(R.randomFleet(rng(n))));
const placement = match("single", "local", "placement");
assert.equal(placement.boardSize, 10);
assert.ok(R.reposition(placement, 4, 85, true));
for (const [p, vertical] of [
  [99, true],
  [99, false],
  [21, false],
  [33, false],
  [34, false],
  [-1, false],
]) {
  assert.equal(R.reposition(placement, 4, p, vertical), false);
  assert.deepEqual(copy(placement.fleets[0][4]), [85, 95]);
}
assert.ok(R.reposition(placement, 4, 85, false));
assert.equal(R.fire(placement, 0), null);
R.ready(placement);
assert.equal(placement.turn, 1);
R.ready(placement);
assert.equal(placement.phase, "battle");
assert.equal(R.reposition(placement, 4, 80, false), false);
const single = match();
assert.equal(R.fire(single, 80), "hit");
assert.equal(single.turn, 1);
assert.equal(R.fire(single, 80), "hit");
assert.equal(single.turn, 0);
assert.equal(R.fire(single, 80), null);
assert.equal(single.turn, 0);
assert.equal(R.fire(single, 81), "sunk");
assert.equal(single.turn, 1);
assert.equal(single.charts[0].shots, 2);
assert.equal(single.charts[0].marks[72], "clear");
R.fire(single, 99);
assert.equal(R.fire(single, 72), null);
assert.equal(single.charts[0].shots, 2);
const streak = match("streak");
for (const p of fixed.flat()) {
  assert.equal(streak.turn, 0);
  assert.equal(streak.phase, "battle");
  assert.ok(R.fire(streak, p));
}
assert.equal(streak.winner, 0);
assert.equal(streak.charts[0].hits, 17);
assert.equal(streak.phase, "finished");
assert.equal(R.fire(streak, 99), null);
assert.deepEqual(copy(R.restore(R.encode(streak))), copy(streak));
const save = { version: 1, state: R.encode(streak) };
assert.deepEqual(copy(archive.normalize(id, copy(save))), copy(save));
for (const bad of [
  { boardSize: 11 },
  { boardSize: null },
  { boardSize: 12 },
  { path: [0, 0] },
  { fleets: [fixed, []] },
  { turn: 1 },
  { rule: "other" },
])
  assert.throws(() =>
    archive.normalize(id, { ...save, state: { ...save.state, ...bad } }),
  );

const alternate = match("streak");
alternate.fleets[1][4] = [85, 86];
const sameIntel = match("streak");
for (const s of [sameIntel, alternate]) {
  R.fire(s, 0);
  R.fire(s, 1);
}
for (const level of ["easy", "normal", "hard"]) {
  const p = R.choose(sameIntel.charts[0], level, rng(3));
  assert.equal(R.choose(alternate.charts[0], level, rng(3)), p);
  if (level !== "easy") assert.equal(p, 2);
  for (const size of [10, 12])
    for (const rule of ["single", "streak"]) {
      const random = rng(15),
        s = R.create("ai", rule, level, random, size);
      assert.ok(s.fleets.every((fleet) => R.validFleet(fleet, size)));
      R.ready(s);
      while (s.phase === "battle") {
        const chart = s.charts[s.turn],
          target = R.choose(chart, level, random);
        assert.equal(chart.marks[target], "water");
        assert.ok(R.fire(s, target));
      }
      assert.equal(s.charts[s.winner].hits, size === 12 ? 24 : 17);
      if (size === 12) assert.ok(s.path.some((p) => p >= 100 || p % 12 >= 10));
      assert.deepEqual(copy(R.restore(R.encode(s))), copy(s));
    }
}
const largeFleet = [
  [0, 1, 2, 3, 4],
  [24, 25, 26, 27],
  [48, 49, 50, 51],
  [72, 73, 74],
  [96, 97, 98],
  [120, 121, 122],
  [142, 143],
];
const largeSetup = {
  mode: "local",
  boardSize: 12,
  rule: "streak",
  difficulty: "normal",
  phase: "placement",
  turn: 0,
  path: [],
  fleets: [largeFleet, largeFleet],
};
const largeState = R.restore(largeSetup);
assert.deepEqual(
  copy(largeState.fleets[0].map((s) => s.length)),
  [5, 4, 4, 3, 3, 3, 2],
);
for (const [start, vertical] of [
  [143, false],
  [143, true],
  [11, false],
  [13, false],
]) {
  assert.equal(R.placementCells(largeState, 6, start, vertical), null);
}
assert.deepEqual(copy(R.placementCells(largeState, 6, 131, true)), [131, 143]);
assert.throws(() =>
  archive.normalize(id, {
    version: 1,
    state: { ...largeSetup, phase: "battle", path: [144] },
  }),
);
const legacySave = copy(save);
delete legacySave.state.boardSize;
assert.deepEqual(copy(archive.normalize(id, legacySave)), copy(save));
// Minimal in-memory DOM for exercising the registered game's public lifecycle.
class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.events = {};
    this.dataset = {};
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
    };
    this.attrs = {};
    this.className = "";
    this.classList = {
      add: (name) => {
        this.className += " " + name;
      },
      toggle: (name, enabled) => {
        const names = new Set(this.className.split(/\s+/));
        if (enabled) names.add(name);
        else names.delete(name);
        this.className = [...names].join(" ");
      },
    };
  }
  append(child) {
    child.parent = this;
    this.children.push(child);
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  remove() {
    this.parent.children = this.parent.children.filter(
      (child) => child !== this,
    );
  }
  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.append(child));
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  getAttribute(k) {
    return this.attrs[k] ?? null;
  }
  removeAttribute(k) {
    delete this.attrs[k];
  }
  addEventListener(k, fn) {
    this.events[k] = fn;
  }
  closest(tag) {
    return this.tag === tag ? this : this.parent?.closest(tag);
  }
  all() {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
  contains(el) {
    return this.all().includes(el);
  }
  focus() {
    ctx.document.activeElement = this;
  }
  querySelector(selector) {
    if (selector === '[data-cell][tabindex="0"]')
      return this.all().find(
        (e) => e.dataset.cell !== undefined && e.tabIndex === 0,
      );
    const [, name, value] = selector.match(
      /^\[data-(action|cell)="([^"]+)"\]$/,
    );
    return this.all().find((e) => {
      if (e.dataset[name] !== value) return false;
      for (let node = e; node; node = node.parent)
        if (node.hidden) return false;
      return true;
    });
  }
}
let saved,
  timerID = 0;
const timers = new Map();
ctx.setTimeout = (fn) => {
  timers.set(++timerID, fn);
  return timerID;
};
ctx.clearTimeout = (id) => timers.delete(id);
function runTimer() {
  assert.equal(timers.size, 1);
  const [id, callback] = [...timers][0];
  timers.delete(id);
  callback();
}
ctx.document = new Element("document");
ctx.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
app.games.createGameSetup = (options) =>
  setupDouble(options, (tag) => new Element(tag));
app.games.createIcon = () => new Element("svg");
app.ui = {
  native: {
    createElement: (tag) => new Element(tag),
    setGroup: (el) => el.setAttribute("role", "group"),
  },
  animationCompat: { animate: () => ({ cancel() {} }) },
};
app.data.locales.en["games.levelStatus.returnGame"] = "Return to game";
app.i18n = {
  t: (key, params = {}) => {
    const message = app.data.locales.en[key];
    assert.ok(message, key);
    return message.replace(/\{(\w+)\}/g, (_, name) => params[name]);
  },
};
app.services.gameArchive = {
  ...archive,
  session: () => ({
    getItem: () => saved ?? null,
    setItem: (k, value) => {
      assert.equal(k, archive.keys[id]);
      saved = value;
    },
  }),
};
function mount() {
  const container = new Element("main"),
    lifetime = new AbortController();
  const api = app.games.get(id).create({ container, signal: lifetime.signal });
  const root = container.children[0];
  const click = (kind, value) => {
    const target = root.querySelector("[data-" + kind + '="' + value + '"]');
    assert.ok(target, kind + " " + value);
    target.focus();
    target.events.click?.({ target });
    root.events.click({ target });
  };
  return {
    root,
    api,
    click,
    action: (v) => click("action", v),
    cell: (p) => click("cell", p),
    close: () => {
      lifetime.abort();
      api.dispose();
    },
  };
}
function checkDeployment(ui, side) {
  const placement = ui.root
    .all()
    .find((el) => el.className.includes("sea-placement"));
  assert.equal(placement.dataset.player, String(side));
  assert.ok(
    ui.root
      .all()
      .some((e) => e.textContent === "Player " + side + " · Deployment"),
  );
  assert.ok(ui.root.querySelector('[data-action="ready"]'));
  assert.equal(ui.root.querySelector('[data-action="uncover"]'), undefined);
}
// Pick up the third segment, rotate around that segment, and drop at the board edge.
saved = JSON.stringify({
  version: 1,
  state: R.encode(match("single", "ai", "placement")),
});
let ui = mount();
const deploymentSave = saved;
assert.equal(
  ui.root.querySelector('[data-action="resume"]').textContent,
  "Continue match",
);
assert.equal(ui.root.querySelector('[data-action="ready"]'), undefined);
ui.action("local");
ui.action("ai");
assert.equal(saved, deploymentSave);
ui.action("resume");
assert.equal(
  ui.root.all().find((el) => el.className.includes("sea-placement")).dataset
    .player,
  undefined,
);
const squareButton = (p) => ui.root.querySelector('[data-cell="' + p + '"]');
const preview = () =>
  ui.root.all().find((e) => e.className === "sea-preview-layer")
    ?.firstElementChild;
const beforePickup = saved;
ui.cell(99);
assert.equal(preview(), undefined);
ui.cell(2);
assert.equal(preview().style.left, "0%");
assert.equal(squareButton(24).dataset.drop, "blocked");
assert.equal(squareButton(19).dataset.drop, "blocked");
assert.equal(ui.root.querySelector('[data-action="ready"]').disabled, true);
const hover = (p) =>
  ui.root.events.pointerover({ target: squareButton(p), pointerType: "mouse" });
hover(19);
assert.equal(preview().dataset.drop, "blocked");
assert.equal(preview().style.left, "70%");
ui.cell(19);
ui.action("ready");
assert.equal(saved, beforePickup);
let prevented = false;
ui.root.events.contextmenu({
  target: squareButton(2),
  preventDefault() {
    prevented = true;
  },
});
assert.ok(prevented);
assert.equal(preview().dataset.axis, "v");
assert.equal(preview().style.top, "-20%");
assert.equal(preview().dataset.drop, "blocked");
hover(28);
assert.equal(preview().dataset.drop, "allowed");
assert.equal(preview().style.top, "0%");
assert.equal(preview().style.left, "80%");
assert.equal(saved, beforePickup);
ui.cell(28);
assert.equal(preview(), undefined);
assert.deepEqual(JSON.parse(saved).state.fleets[0][0], [8, 18, 28, 38, 48]);
ui.close();
saved = null;
ui = mount();
const categories = ui.root
  .all()
  .find((e) => e.className === "game-level-picker-categories");
assert.deepEqual(
  categories.children.map((e) => e.dataset.action),
  ["ai", "local", "online"],
);
assert.equal(ui.root.querySelector('[data-action="resume"]'), undefined);
ui.action("hard");
ui.action("local");
assert.equal(categories.children[1].getAttribute("aria-pressed"), "true");
assert.equal(ui.root.querySelector('[data-action="hard"]'), undefined);
ui.action("ai");
assert.equal(
  ui.root.querySelector('[data-action="hard"]').getAttribute("aria-pressed"),
  "true",
);
ui.action("local");
ui.action("streak");
ui.action("start");
checkDeployment(ui, 1);
ui.action("random");
assert.equal(
  ui.root.all().filter((e) => e.className === "sea-ship-slot").length,
  5,
);
ui.action("ship-2");
const keyboard = ui.root.querySelector('[data-cell="0"]');
ui.root.events.keydown({
  target: keyboard,
  key: "ArrowRight",
  preventDefault() {},
});
assert.equal(ctx.document.activeElement.dataset.cell, "1");
ui.root.events.keydown({
  target: ctx.document.activeElement,
  key: "Escape",
  preventDefault() {},
});
assert.equal(preview(), undefined);
ui.action("ready");
checkDeployment(ui, 2);
ui.api.pause();
ui.api.resume();
checkDeployment(ui, 2);
ui.action("ready");
const targetFleet = JSON.parse(saved).state.fleets[1],
  first = targetFleet[0][0];
const byClass = (name) =>
  ui.root.all().find((e) => e.className.split(" ").includes(name));
const waters = (owner) => byClass("sea-local-match").children[owner];
const target = () =>
  byClass("sea-local-match")
    ? waters(1 - JSON.parse(saved).state.turn)
    : byClass("sea-target");
function checkPublicChart(board, sunkCount) {
  const nodes = board.all();
  assert.equal(
    nodes.filter((e) => e.className.includes("sea-ship-slot")).length,
    sunkCount,
  );
  const names = Array.from(R.lengths, (_, i) =>
    app.i18n.t("games.battleship.ship" + i),
  );
  for (const cell of nodes.filter(
    (e) => e.dataset.mark && e.dataset.mark !== "sunk",
  )) {
    assert.equal(cell.dataset.occupied, undefined);
    assert.ok(!names.some((name) => cell.attrs["aria-label"].includes(name)));
  }
}
function checkLocalLayout(shooter, handoff = false) {
  const [left, right, info] = byClass("sea-local-match").children;
  const state = R.restore(JSON.parse(saved).state);
  const headers = ["Player 1", "Player 2"];
  assert.equal(
    byClass("sea-status").children[1].textContent,
    handoff ? "Please pass the device" : headers[shooter] + " to fire",
  );
  assert.equal(ui.root.querySelector('[data-action="pass"]'), undefined);
  assert.equal(ui.root.querySelector('[data-action="uncover"]'), undefined);
  for (const [i, pane] of [left, right].entries()) {
    assert.equal(pane.dataset.player, String(i + 1));
    assert.equal(
      pane.children[0].children[0].textContent,
      headers[i] + " waters",
    );
    assert.equal(
      pane.all().filter((e) => e.dataset.cell !== undefined).length,
      i === shooter ? 0 : state.boardSize ** 2,
    );
    const card = info.children[i];
    assert.equal(card.dataset.player, pane.dataset.player);
    assert.equal(
      card.children[0].children[0].textContent,
      headers[i] + " fleet",
    );
    const { hits, shots } = state.charts[i];
    assert.equal(
      card.children[1].children[0].textContent,
      app.i18n.t("games.battleship.accuracy", { hits, shots }),
    );
  }
  assert.equal(byClass("sea-footer").parent, info);
}
checkPublicChart(waters(0), 0);
checkPublicChart(target(), 0);
checkLocalLayout(0);
assert.equal(byClass("sea-footer").children[0], byClass("sea-status"));
assert.equal(byClass("sea-footer").children[1].dataset.action, "setup");
const initialTarget = target();
const firstCell = ui.root.querySelector('[data-cell="' + first + '"]');
assert.ok(
  target()
    .all()
    .every((e) => !e.className.includes("sea-hull")),
);
ui.cell(first);
assert.equal(target(), initialTarget);
assert.equal(ui.root.querySelector('[data-cell="' + first + '"]'), firstCell);
assert.equal(firstCell.dataset.impact, "hit");
assert.ok(firstCell.className.split(" ").includes("last"));
assert.equal(JSON.parse(saved).state.turn, 0);
assert.equal(
  ui.root.querySelector('[data-cell="' + first + '"]').dataset.mark,
  "hit",
);
assert.ok(
  target()
    .all()
    .every((e) => !e.className.includes("sea-hull")),
);
for (const p of targetFleet[4]) ui.cell(p);
checkPublicChart(target(), 1);
const miss = Array.from({ length: 100 }, (_, p) => p).find(
  (p) =>
    !targetFleet.flat().includes(p) && squareButton(p).dataset.mark === "water",
);
ui.cell(miss);
const aimed = initialTarget
  .all()
  .filter((e) => e.className.split(" ").includes("last"));
assert.equal(aimed.length, 1);
assert.equal(aimed[0].dataset.impact, "miss");
assert.equal(JSON.parse(saved).state.turn, 1);
checkLocalLayout(1, true);
assert.ok(target().contains(ctx.document.activeElement));
assert.equal(waters(1), initialTarget);
const afterMiss = saved;
ui.root.events.click({ target: firstCell });
assert.equal(saved, afterMiss);
ui.close();
ui = mount();
checkPublicChart(waters(1), 1);
checkPublicChart(target(), 0);
checkLocalLayout(1, true);
assert.ok(
  ui.root
    .all()
    .some((e) => e.className.includes("last") && e.dataset.mark === "miss"),
);
assert.ok(ui.root.all().every((e) => e.dataset.impact === undefined));
ui.action("setup");
ui.action("resume");
checkLocalLayout(1, true);
ui.cell(JSON.parse(saved).state.fleets[0][0][0]);
checkLocalLayout(1);
ui.close();
// In single-shot play even a hit immediately enables only the other player's target.
const singleMatch = match("single");
saved = JSON.stringify({ version: 1, state: R.encode(singleMatch) });
ui = mount();
for (const shooter of [0, 1]) {
  ui.cell(singleMatch.fleets[1 - shooter][0][0]);
  checkLocalLayout(1 - shooter, true);
  checkPublicChart(waters(0), 0);
  checkPublicChart(waters(1), 0);
}
ui.close();
// Play the expanded board from setup through deployment, restore and victory.
saved = null;
ui = mount();
assert.equal(
  ui.root.querySelector('[data-action="size-10"]').getAttribute("aria-pressed"),
  "true",
);
ui.action("size-12");
ui.action("local");
ui.action("start");
ui.action("random");
assert.ok(R.validFleet(JSON.parse(saved).state.fleets[0], 12));
ui.action("setup");
ui.action("size-10");
ui.action("resume");
assert.equal(byClass("sea-grid").style["--sea-size"], "12");
assert.ok(squareButton(143).getAttribute("aria-label").startsWith("L12"));
ui.close();

saved = JSON.stringify({ version: 1, state: largeSetup });
ui = mount();
ui.cell(143);
ui.root.events.contextmenu({ target: squareButton(143), preventDefault() {} });
assert.equal(preview().dataset.axis, "v");
assert.equal(squareButton(143).dataset.drop, "allowed");
ui.cell(143);
assert.deepEqual(JSON.parse(saved).state.fleets[0][6], [131, 143]);
ui.action("ready");
ui.action("ready");
checkLocalLayout(0);
checkPublicChart(waters(0), 0);
checkPublicChart(waters(1), 0);
for (const key of ["ArrowRight", "ArrowDown"]) {
  ui.root.events.keydown({
    target: squareButton(143),
    key,
    preventDefault() {},
  });
  assert.equal(ctx.document.activeElement.dataset.cell, "143");
}
ui.cell(11);
checkLocalLayout(1, true);
ui.cell(143);
checkLocalLayout(1);
const savedHit = archive.normalize(id, JSON.parse(saved));
ui.close();
saved = JSON.stringify(savedHit);
ui = mount();
assert.equal(squareButton(143).dataset.mark, "hit");
const fleetToSink = savedHit.state.fleets[0];
for (const [i, ship] of fleetToSink.entries()) {
  for (const p of ship) if (p !== 143) ui.cell(p);
  const state = R.restore(JSON.parse(saved).state);
  assert.equal(state.charts[1].sunk.filter(Boolean).length, i + 1);
  assert.equal(state.phase, i < 6 ? "battle" : "finished");
  checkPublicChart(waters(0), i + 1);
  if (i === 1) {
    assert.ok(
      waters(0)
        .all()
        .some((e) => e.attrs["aria-label"]?.includes("Battleship 1")),
    );
    assert.ok(
      !waters(0)
        .all()
        .some((e) => e.attrs["aria-label"]?.includes("Battleship 2")),
    );
  }
}
assert.equal(JSON.parse(saved).state.turn, 1);
ui.close();

// Classic saved games still reveal only sunk hulls and record each winning shot once.
for (const rule of ["single", "streak"]) {
  const s = match(rule);
  if (rule === "streak")
    s.fleets[1] = fixed.map((ship) =>
      ship.map((p) => (p % 10) * 10 + Math.floor(p / 10)),
    );
  const shots = s.fleets[1].flat();
  for (const p of shots.slice(0, -1)) {
    R.fire(s, p);
    if (s.turn === 1)
      R.fire(
        s,
        s.charts[1].marks.findIndex(
          (m, q) =>
            m === "water" && !s.fleets[0].some((ship) => ship.includes(q)),
        ),
      );
  }
  saved = JSON.stringify({ version: 1, state: R.encode(s) });
  ui = mount();
  checkLocalLayout(0, rule === "single");
  const targetCells = target()
    .all()
    .filter((cell) => cell.dataset.mark !== undefined);
  const previousMarks = targetCells.map((cell) => cell.dataset.mark);
  assert.ok(
    targetCells.every((cell) => !cell.className.includes("sea-new-clear")),
  );
  ui.cell(shots.at(-1));
  assert.equal(JSON.parse(saved).state.phase, "finished");
  assert.equal(
    target()
      .all()
      .filter((e) => e.dataset.impact === "sunk").length,
    1,
  );
  const ripples = targetCells.filter((cell) =>
    cell.className.includes("sea-new-clear"),
  );
  assert.ok(ripples.length);
  assert.deepEqual(
    ripples,
    targetCells.filter(
      (cell, i) =>
        cell.dataset.mark === "clear" && previousMarks[i] === "water",
    ),
  );
  const slots = target()
    .all()
    .filter((e) => e.className.includes("sea-ship-slot"));
  assert.equal(slots.length, 5);
  const models = ["carrier", "battleship", "cruiser", "submarine", "destroyer"];
  for (const [i, ship] of s.fleets[1].entries()) {
    const slot = slots.find((e) =>
      e.firstElementChild.className.split(" ").includes("sea-" + models[i]),
    );
    assert.ok(slot, models[i]);
    assert.equal(slot.attrs["aria-hidden"], "true");
    assert.equal(slot.dataset.sunk, "true");
    const vertical = rule === "streak";
    assert.equal(slot.dataset.axis, vertical ? "v" : "h");
    assert.equal(
      slot.style.gridColumn,
      2 + (ship[0] % 10) + " / span " + (vertical ? 1 : ship.length),
    );
    assert.equal(
      slot.style.gridRow,
      2 + Math.floor(ship[0] / 10) + " / span " + (vertical ? ship.length : 1),
    );
  }
  assert.equal(byClass("sea-result").hidden, true);
  assert.equal(byClass("sea-board-result"), undefined);
  assert.equal(byClass("sea-local-match").dataset.outcome, undefined);
  const finalBoard = target();
  runTimer();
  assert.equal(target(), finalBoard);
  assert.equal(byClass("sea-result").hidden, false);
  assert.equal(byClass("sea-result-title").textContent, "Victory");
  assert.equal(byClass("sea-result").children[1].textContent, "Player 1 wins");
  assert.deepEqual(
    [waters(0), waters(1)].map(
      (board) =>
        board.all().find((e) => e.className === "sea-board-result").textContent,
    ),
    ["Victory", "Defeat"],
  );
  assert.equal(byClass("sea-local-match").dataset.resultAnimation, "");
  assert.equal(ui.root.querySelector('[data-action="pass"]'), undefined);
  ui.action("setup");
  ui.action("resume");
  assert.equal(byClass("sea-result").hidden, false);
  assert.equal(byClass("sea-local-match").dataset.resultAnimation, undefined);
  ui.close();
}

{
  const s = match("streak", "ai");
  const shots = s.fleets[0].flat();
  R.fire(s, 99);
  for (const p of shots.slice(0, -1)) R.fire(s, p);
  saved = JSON.stringify({ version: 1, state: R.encode(s) });
  const choose = R.choose;
  R.choose = () => shots.at(-1);
  ui = mount();
  ui.action("resume");
  runTimer();
  R.choose = choose;
  assert.equal(JSON.parse(saved).state.phase, "finished");
  assert.equal(byClass("sea-result").hidden, true);
  const ownBoard = byClass("sea-own");
  runTimer();
  assert.equal(byClass("sea-own"), ownBoard);
  assert.equal(ownBoard.dataset.fleetResult, "loser");
  assert.equal(byClass("sea-result-title").textContent, "Defeat");
  const badge = byClass("sea-board-result");
  assert.ok(ownBoard.contains(badge));
  assert.equal(badge.dataset.outcome, "defeat");
  assert.equal(badge.textContent, "Defeat");
  assert.equal(byClass("sea-layout").dataset.resultAnimation, "");
  ui.close();
}
for (const level of ["easy", "normal", "hard"]) {
  saved = null;
  ui = mount();
  const expanded = level === "hard";
  if (expanded) ui.action("size-12");
  ui.action(level);
  ui.action("start");
  ui.action("ready");
  assert.equal(byClass("sea-port").children[1], byClass("sea-rosters"));
  assert.equal(byClass("sea-port").children[2], byClass("sea-scores"));
  assert.equal(target().parent, byClass("sea-footer").parent);
  assert.equal(
    byClass("sea-own")
      .all()
      .filter((e) => e.className === "sea-ship-slot").length,
    expanded ? 7 : 5,
  );
  checkPublicChart(target(), 0);
  ui.cell(0);
  assert.equal(timers.size, 1);
  const before = saved;
  ui.api.pause();
  assert.equal(timers.size, 0);
  assert.equal(saved, before);
  ui.api.resume();
  assert.equal(timers.size, 1);
  ui.action("setup");
  assert.equal(timers.size, 0);
  ui.action("resume");
  assert.equal(timers.size, 1);
  ui.close();
  assert.equal(timers.size, 0);
  ui = mount();
  ui.api.resume();
  assert.equal(timers.size, 0);
  assert.equal(byClass("sea-own"), undefined);
  assert.equal(
    ui.root.querySelector('[data-action="resume"]').textContent,
    "Continue match",
  );
  ui.action("resume");
  assert.equal(saved, before);
  assert.equal(timers.size, 1);
  const [timer, callback] = [...timers][0];
  timers.delete(timer);
  callback();
  assert.ok(
    byClass("sea-own")
      .all()
      .some((e) => e.dataset.impact),
  );
  assert.equal(JSON.parse(saved).state.path.length, 2);
  assert.equal(timers.size, 0);
  // Play the registered UI to a finish, including every scheduled computer turn.
  let state = R.restore(JSON.parse(saved).state);
  while (state.phase === "battle") {
    if (state.turn === 0) ui.cell(R.choose(state.charts[0], "hard", rng(8)));
    else {
      assert.equal(timers.size, 1);
      const [id, run] = [...timers][0];
      timers.delete(id);
      run();
    }
    state = R.restore(JSON.parse(saved).state);
  }
  assert.equal(state.charts[state.winner].hits, expanded ? 24 : 17);
  runTimer();
  assert.equal(timers.size, 0);
  ui.close();
}
if (process.argv[2]) {
  const published = {
    data: {},
    games: {
      define: (entries) => {
        published.entries = entries;
      },
    },
  };
  const context = vm.createContext({ WorkTimeApp: published, self: {} });
  const run = (file) => vm.runInContext(read(file), context);
  run("assets/js/games/catalog.js");
  run("offline-shell.js");
  const entry = published.entries.find((e) => e.id === id);
  assert.ok(entry);
  const shell = context.self.WORKTIME_SHELL,
    offline = shell.apps.find((a) => a.id === id);
  const files = [...offline.files, ...shell.assets].map((f) => f.split("?")[0]);
  for (const file of [entry.source, entry.style, ...entry.rules])
    assert.ok(files.includes(file) && read(file).length, file);
  assert.ok(read("index.html").includes('id="icon-game-battleship"'));
  for (const l of locales) {
    run("assets/js/locales/runtime/" + l + ".js");
    run("assets/js/locales/runtime/games/" + l + ".js");
    for (const [key, value] of Object.entries(app.data.locales[l]))
      assert.equal(published.data.locales[l][key], value);
  }
}
console.log(
  "Battleship fleets, firing rules, AI, local handoffs, keyboard, resume, archive and complete games passed.",
);
