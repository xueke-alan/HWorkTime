"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const f = fixture(),
  { app } = f;
app.services = {};
app.data = {};
for (const file of [
  "games/registry",
  "games/catalog",
  "games/playing-card",
  "games/spider-solitaire-rules",
  "services/game-archive",
  "games/spider-solitaire",
])
  f.run("assets/js/" + file + ".js");
const id = "game-spider-solitaire",
  game = app.games.get(id);
const rules = app.games.spiderRules,
  archive = app.services.gameArchive;
const plain = (s) => JSON.parse(JSON.stringify(s));
const ordered = Array.from({ length: 104 }, (_, i) => i);
const base = { version: 1, level: 1, deck: ordered, elapsed: 0, path: [] };
for (const level of rules.levels) {
  const state = rules.create(level);
  assert.equal(new Set(state.deck).size, 104);
  assert.deepEqual(
    plain(state.columns.map((c) => c.length)),
    [6, 6, 6, 6, 5, 5, 5, 5, 5, 5],
  );
  assert.deepEqual(plain(state.hidden), [5, 5, 5, 5, 4, 4, 4, 4, 4, 4]);
  for (let suit = 0; suit < level; suit++)
    for (let rank = 1; rank <= 13; rank++) {
      assert.equal(
        state.deck.filter(
          (c) => rules.suit(c, level) === suit && rules.rank(c) === rank,
        ).length,
        8 / level,
      );
    }
  const before = plain(state);
  assert.equal(rules.play(state, []), true);
  assert.equal(state.stock.length, 40);
  assert.equal(rules.undo(state), true);
  assert.deepEqual(plain(state), before);
}
assert.equal(rules.restore({ ...base, deck: Array(104).fill(1) }), null);
assert.equal(rules.restore({ ...base, path: [[0, 0, 1]] }), null);
assert.throws(() => archive.normalize(id, { ...base, version: 2 }));
const mixed = rules.restore({ ...base, level: 2 });
mixed.columns = [[16], [4], [5], [], [], [], [], [], [], []]; // heart 4, spade 5, spade 6
mixed.hidden.fill(0);
assert.equal(rules.play(mixed, [0, 0, 1]), true);
assert.equal(rules.play(mixed, [1, 0, 2]), false);
assert.equal(rules.play(mixed, []), false);
assert.equal(rules.play(mixed, [1, 1, 3]), true);
assert.equal(rules.play(mixed, [1, 0, 2]), true);
assert.ok(rules.movable(mixed, 2, 0));
assert.ok(rules.play(mixed, [2, 0, 0]));
assert.deepEqual(plain(mixed.columns[0]), [5, 4]);
const dual = rules.restore(base);
dual.columns = Array.from({ length: 10 }, (_, i) =>
  i < 2 ? Array.from({ length: 12 }, (_, j) => 13 * i + 12 - j) : [50 + i],
);
dual.hidden.fill(0);
dual.stock = [0, 13, ...ordered.slice(77, 85)];
assert.equal(rules.play(dual, []), true);
assert.equal(dual.runs.length, 2);
assert.deepEqual(plain(dual.columns.slice(0, 2)), [[], []]);

// Assign physical cards to deal positions in the order a known solution uncovers them.
// Each group uses a separate pack of thirteen cards, including all four suits.
function solvableDeal() {
  const piles = Array.from({ length: 10 }, () => []);
  for (let i = 0; i < 104; i++) piles[i < 54 ? i % 10 : (i - 54) % 10].push(i);
  const deck = Array(104),
    path = Array.from({ length: 5 }, () => []);
  const fullest = (except) =>
    piles.reduce(
      (best, p, i) =>
        i !== except && (best === -1 || p.length > piles[best].length)
          ? i
          : best,
      -1,
    );
  for (let group = 0; group < 8; group++) {
    const shortest = Math.min(...piles.map((pile) => pile.length || Infinity));
    const target = piles.findIndex((pile) => pile.length === shortest);
    deck[piles[target].pop()] = group * 13 + 12;
    for (let rank = 12; rank >= 1; rank--) {
      const source = fullest(target);
      assert.ok(piles[source].length);
      path.push([source, piles[source].length - 1, target]);
      deck[piles[source].pop()] = group * 13 + rank - 1;
    }
  }
  return { deck, path };
}
const solution = solvableDeal();
const winning = rules.restore({ ...base, level: 4, deck: solution.deck });
let beforeWin;
for (const move of solution.path) {
  beforeWin = plain(winning);
  assert.equal(rules.play(winning, move), true, JSON.stringify(move));
}
assert.equal(winning.runs.length, 8);
assert.equal(winning.columns.flat().length, 0);
assert.deepEqual(
  plain(rules.restore(archive.normalize(id, rules.encode(winning)))),
  plain(winning),
);
assert.ok(rules.undo(winning));
assert.deepEqual(plain(winning), beforeWin);

const memory = new Map();
const storage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, v),
  removeItem: (k) => memory.delete(k),
};
const owner = archive.create(() => storage);
Object.assign(archive, owner);
const key = archive.keys[id],
  saved = () => JSON.parse(storage.getItem(key));
let now = 0,
  confirm,
  cancel,
  helpToggle,
  result;
Object.assign(f.context, {
  performance: { now: () => now },
  setTimeout: f.window.setTimeout,
  clearTimeout: f.window.clearTimeout,
});
f.Node.prototype.replaceChildren = function (...nodes) {
  for (const child of [...this.children]) child.remove();
  this.append(...nodes);
};
app.ui.native = { createElement: f.document.createElement, setGroup() {} };
app.games.createPauseCover = () => () => {};
app.ui.mountSessionCover = () => ({
  display(v) {
    result = v;
  },
  focus() {},
});
app.games.createHelp = (options) => {
  assert.ok(options.controls.classList.contains("spider-actions"));
  let open = false;
  helpToggle = (value) => {
    open = value;
    options.onChange(value);
  };
  return { isOpen: () => open, refresh() {} };
};
app.games.createRestartPrompt = (options) => {
  let open = false;
  cancel = () => {
    open = false;
    options.onCancel();
  };
  confirm = () => {
    open = false;
    options.onConfirm();
  };
  return {
    isOpen: () => open,
    open() {
      options.onOpen();
      open = true;
    },
  };
};
const advance = (ms) => {
  now += ms;
  f.advance(ms);
};
function mount(snapshot) {
  if (snapshot) storage.setItem(key, JSON.stringify(snapshot));
  const abort = new AbortController();
  const session = game.create({ container: f.root, signal: abort.signal });
  const board = f.root.querySelector(".spider-board");
  const top = (i) => board.children[i].lastElementChild;
  let captured = null;
  board.setPointerCapture = (id) => {
    captured = id;
  };
  board.releasePointerCapture = () => {
    captured = null;
  };
  board.hasPointerCapture = (id) => captured === id;
  const send = (type, target, extra = {}) =>
    board.dispatchEvent({ type, target, stopPropagation() {}, ...extra });
  const action = (i) =>
    f.root
      .querySelector(".spider-actions")
      .children[i].dispatchEvent({ type: "click" });
  return {
    session,
    board,
    top,
    send,
    drag(card, target, type = "mouse", cancel = false) {
      f.document.elementFromPoint = () => target;
      const pointer = {
        pointerId: 1,
        pointerType: type,
        isPrimary: true,
        button: 0,
        clientX: 30,
        clientY: 20,
      };
      send("pointerdown", card, pointer);
      send("pointermove", board, { ...pointer, clientX: 55 });
      send(cancel ? "pointercancel" : "pointerup", board, {
        ...pointer,
        clientX: 55,
      });
    },
    action,
    dispose() {
      abort.abort();
      session.dispose();
      assert.equal(f.timers.size, 0);
    },
  };
}
async function checkSession() {
  const finishCard = async () => {
    const active = f.effects.filter((e) => !e.done);
    assert.equal(active.length, 1, "Only one card may be in flight");
    const copies = f.root.querySelector(".spider-flying").children;
    assert.equal(copies.length, 1);
    assert.ok(!copies[0].classList.contains("in-flight"));
    active[0].finish();
    await new Promise((resolve) => setImmediate(resolve));
  };
  let v;
  for (const input of ["keyboard", "mouse", "touch"]) {
    v = mount(base);
    assert.equal(v.board.children.length, 10);
    v.send("click", v.top(0));
    v.send("click", v.top(1));
    assert.deepEqual(saved().path, []);
    v.drag(v.top(0), v.top(1), "touch", true);
    v.drag(v.top(0), null);
    assert.deepEqual(saved().path, []);
    assert.equal(f.root.querySelector(".spider-flying").children.length, 0);
    if (input === "keyboard") {
      v.send("keydown", v.top(0), { key: "Enter" });
      v.send("keydown", v.top(0), { key: "ArrowRight" });
      assert.equal(f.document.activeElement, v.top(1));
      v.send("keydown", v.top(1), { key: "Enter" });
    } else {
      v.drag(v.top(0), v.top(1), input);
    }
    assert.deepEqual(saved().path, [[0, 5, 1]], input);
    assert.equal(v.top(0).tagName, "BUTTON");
    v.action(0);
    assert.deepEqual(saved().path, []);
    v.send("click", v.top(0));
    v.send("keydown", v.top(0), { key: "Escape" });
    v.send("click", v.top(1));
    assert.deepEqual(saved().path, []);
    v.dispose();
  }
  v = mount(base);
  const rail = f.root.querySelector(".spider-rail");
  const table = f.root.querySelector(".spider-table");
  const message = f.root.querySelector(".spider-message");
  const warning = f.root.querySelector(".spider-warning");
  assert.deepEqual(
    Array.from(rail.children, (el) => el.className),
    [
      "spider-levels",
      "spider-stats",
      "spider-actions",
      "spider-message",
      "spider-warning",
    ],
  );
  assert.deepEqual(rail.parentElement.children.slice(0, 2), [table, rail]);
  const dock = table.querySelector(".spider-dock");
  assert.deepEqual(
    dock.children.map((el) => el.className),
    ["spider-progress", "spider-stock"],
  );
  const progress = dock.querySelector(".spider-progress");
  assert.ok(
    !progress
      .querySelector(".spider-foundations")
      .classList.contains("is-filled"),
  );
  for (const col of v.board.children) {
    const card = col.lastElementChild,
      rank = rules.rank(Number(card.dataset.card));
    const face = card.querySelector(".poker-card-face");
    const label = [
      "A",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "J",
      "Q",
      "K",
    ][rank - 1];
    assert.equal(face.querySelector(".poker-pip").textContent, "♠");
    assert.deepEqual(
      face.querySelectorAll(".poker-corner b").map((n) => n.textContent),
      [label, label],
    );
  }
  assert.equal(progress.querySelector("strong").textContent, "0 / 8");
  assert.deepEqual(
    rail
      .querySelector(".spider-stats")
      .querySelectorAll("span")
      .map((el) => el.textContent),
    ["games.spider.moves", "games.spider.time"],
  );
  assert.equal(
    table.querySelector(".spider-scroll").firstElementChild,
    v.board,
  );
  assert.ok(!message.textContent && warning.hidden);
  const cards = rail.querySelectorAll(".spider-stats .game-stat");
  assert.deepEqual(
    cards.map((card) => card.querySelector("strong").textContent),
    ["0", "0:00"],
  );
  assert.deepEqual(
    rail
      .querySelector(".spider-actions")
      .querySelectorAll("button")
      .map((el) => el.textContent),
    ["games.spider.undo", "games.jump.pause", "games.jump.restart"],
  );
  const stock = () =>
    f.root.querySelector(".spider-stock").dispatchEvent({ type: "click" });
  stock();
  assert.equal(cards[0].querySelector("strong").textContent, "1");
  await finishCard();
  assert.ok(!v.top(0).classList.contains("in-flight"));
  assert.ok(v.top(1).classList.contains("in-flight"));
  stock();
  assert.equal(saved().path.length, 1);
  advance(375);
  v.session.pause();
  assert.equal(saved().elapsed, 375);
  advance(6000);
  v.session.resume();
  assert.ok(v.board.inert);
  const pauseButton = rail.querySelector(".spider-actions").children[1];
  assert.equal(pauseButton.textContent, "games.jump.resume");
  assert.ok(
    !pauseButton.disabled &&
      !rail.inert &&
      !table.querySelector(".spider-cover").hidden,
  );
  v.action(1);
  assert.ok(!v.board.inert && table.querySelector(".spider-cover").hidden);
  assert.equal(f.root.querySelector(".spider-flying").children.length, 0);
  advance(125);
  helpToggle(true);
  advance(2000);
  helpToggle(false);
  v.action(2);
  advance(1500);
  cancel();
  stock();
  assert.equal(saved().elapsed, 500);
  assert.deepEqual(saved().path, [[], []]);
  v.dispose();
  v = mount();
  assert.ok(v.board.inert);
  v.action(1);
  v.action(0);
  assert.deepEqual(saved().path, [[]]);
  f.root
    .querySelector(".spider-levels")
    .lastElementChild.dispatchEvent({ type: "click" });
  cancel();
  assert.equal(saved().level, 1);
  f.root
    .querySelector(".spider-levels")
    .lastElementChild.dispatchEvent({ type: "click" });
  confirm();
  assert.equal(saved().level, 4);
  assert.deepEqual(saved().path, []);
  for (let i = 0; i < 54; i++) {
    const target = v.board.children[i % 10].children[Math.floor(i / 10)];
    assert.equal(v.board.querySelectorAll(".in-flight").length, 54 - i);
    assert.ok(target.classList.contains("in-flight"));
    await finishCard();
    assert.ok(
      !target.classList.contains("in-flight"),
      "Opening deals across columns, one row at a time",
    );
  }
  assert.equal(f.root.querySelector(".spider-flying").children.length, 0);
  v.dispose();
  // Stack K through 2 on column zero, then deal the matching ace from stock.
  const deck = Array(104);
  const pathToRun = [];
  const piles = rules.restore(base).columns;
  deck[piles[0].at(-1)] = 12;
  for (let rank = 12; rank >= 2; rank--) {
    const from = 1 + ((12 - rank) % 9);
    pathToRun.push([from, piles[from].length - 1, 0]);
    deck[piles[from].pop()] = rank - 1;
  }
  deck[54] = 0;
  const remaining = ordered.filter((card) => !deck.includes(card));
  for (let i = 0; i < deck.length; i++) deck[i] ??= remaining.shift();
  const beforeDeal = { ...base, deck, path: pathToRun };
  v = mount(beforeDeal);
  const longColumn = v.board.children[0];
  assert.equal(longColumn.style.getPropertyValue("--backs"), "5");
  assert.equal(longColumn.style.getPropertyValue("--face-gaps"), "11");
  v.action(1);
  const flights = f.root.querySelector(".spider-flying");
  const count = f.root.querySelector(".spider-progress strong");
  for (const interrupt of [true, false]) {
    stock();
    assert.equal(longColumn.style.getPropertyValue("--face-gaps"), "12");
    assert.equal(rules.restore(saved()).runs.length, 1);
    for (let i = 0; i < 10; i++) {
      assert.equal(v.board.querySelectorAll(".in-flight").length, 10 - i);
      assert.ok(v.top(i).classList.contains("in-flight"));
      await finishCard();
    }
    for (let i = 0; i < 13; i++) {
      const hidden = v.board.children[0].querySelectorAll(".in-flight");
      assert.equal(hidden.length, i + 1);
      assert.equal(rules.rank(Number(hidden[0].dataset.card)), i + 1);
      assert.equal(count.textContent, "0 / 8");
      await finishCard();
      if (interrupt && i === 3) {
        assert.equal(
          f.root.querySelector(".spider-foundations .poker-corner b")
            .textContent,
          "4",
        );
        v.action(0);
        await new Promise((resolve) => setImmediate(resolve));
        break;
      }
    }
    assert.equal(flights.children.length, 0);
    assert.equal(count.textContent, interrupt ? "0 / 8" : "1 / 8");
    if (interrupt) assert.deepEqual(saved(), beforeDeal);
  }
  v.dispose();
  v = mount(rules.encode(winning));
  v.action(1);
  const [from, row, to] = solution.path.at(-1);
  v.drag(v.board.children[from].children[row], v.top(to));
  for (let i = 0; i < 13; i++) {
    assert.ok(f.root.querySelector(".spider-result").hidden);
    await finishCard();
  }
  assert.ok(!f.root.querySelector(".spider-result").hidden);
  assert.equal(result.title, "games.spider.won");
  assert.equal(
    f.root.querySelector(".spider-progress strong").textContent,
    "8 / 8",
  );
  assert.ok(
    f.root.querySelector(".spider-foundations").classList.contains("is-filled"),
  );
  assert.equal(owner.progressSummary(id).kind, "saved");
  assert.deepEqual(
    plain(archive.validate(owner.snapshot()).games[id]),
    saved(),
  );
  v.dispose();
}
const descriptor = app.games.resources().find((entry) => entry.id === id);
const css = postcss.parse(read(descriptor.style));
function declaration(selector, property) {
  let value;
  css.walkRules((rule) => {
    if (rule.selectors.includes(selector))
      rule.walkDecls(property, (decl) => {
        value = decl.value;
      });
  });
  return value;
}
assert.equal(declaration(".game-spider", "display"), "grid");
assert.match(declaration(".game-spider", "width"), /^min\(100%,\s*92rem\)$/);
assert.equal(declaration(".game-spider", "margin-inline"), "auto");
assert.equal(declaration(".spider-scroll", "container-type"), "size");
assert.equal(declaration(".spider-scroll", "scrollbar-gutter"), "stable");
assert.equal(
  declaration(".spider-scroll", "font-size"),
  declaration(".spider-flying", "font-size"),
);
assert.equal(declaration(".spider-card", "font"), "inherit");
assert.equal(
  declaration(".spider-card .poker-corner:not(.poker-opposite)", "display"),
  "flex",
);
assert.equal(declaration(".spider-board", "min-width"), "0");
assert.match(
  declaration(".spider-board", "column-gap"),
  /^clamp\(3px,\s*2cqw\s*-\s*4px,\s*22px\)$/,
);
assert.match(
  declaration(".spider-card:not(:last-child)", "--fit-step"),
  /100cqh.*140%.*var\(--face-gaps\)/,
);
assert.equal(declaration(".game-content-spider", "display"), "flex");
assert.equal(declaration(".game-spider", "flex"), "1");
assert.equal(declaration(".spider-table", "align-self"), "stretch");
assert.equal(declaration(".spider-table", "height"), undefined);
const stockButton = ".game-spider .spider-dock button.spider-stock";
assert.equal(declaration(stockButton, "outline"), "none");
assert.equal(declaration(stockButton, "background"), "transparent");
assert.equal(declaration(".spider-stats", "display"), "grid");
assert.equal(declaration(".spider-rail", "border"), undefined);
assert.equal(
  declaration(".spider-foundations", "width"),
  declaration(".spider-stock-art", "width"),
);
assert.match(declaration(".spider-stock-art", "width"), /clamp\(3\.25rem,/);
assert.equal(declaration(".spider-dock", "justify-content"), "space-between");
assert.equal(declaration(".spider-card.is-movable", "touch-action"), "none");
assert.equal(declaration(".spider-levels", "flex"), "none");
assert.equal(declaration(".spider-scroll", "overflow"), "auto");
assert.match(
  declaration(".spider-board", "grid-template-columns"),
  /^repeat\(10,\s*minmax\(0,\s*1fr\)\)$/,
);
const shell = { self: {} };
vm.runInNewContext(read("offline-shell.js"), shell);
const files = new Set(
  shell.self.WORKTIME_SHELL.apps
    .find((pack) => pack.id === id)
    .files.map((file) => file.split("?")[0]),
);
for (const file of [
  descriptor.source,
  descriptor.style,
  ...descriptor.rules,
  "assets/js/games/playing-card.js",
])
  assert.ok(files.has(file) && read(file).length, file);
assert.match(read("index.html"), /id="icon-game-spider-solitaire"/);
for (const lang of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  f.run("assets/js/locales/runtime/" + lang + ".js");
  const part = "assets/js/locales/runtime/games/" + lang + ".js";
  assert.ok(files.has(part));
  f.run(part);
  const catalog = app.data.locales[lang];
  for (const k of [
    "name",
    "description",
    "level1",
    "level2",
    "level4",
    "help",
    "fill",
    "won",
  ])
    assert.ok(catalog["games.spider." + k], lang + " " + k);
}
checkSession().then(() =>
  console.log(
    "Spider Solitaire verified: full-height table, corner piles, shared poker faces, mouse and touch dragging, deal and collection flights, three levels, pause, undo, save and offline assets.",
  ),
);
