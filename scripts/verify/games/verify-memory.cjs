"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const directory = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const read = (file) => fs.readFileSync(path.join(directory, file), "utf8");
const copy = (value) => JSON.parse(JSON.stringify(value));
const f = fixture();
const app = f.app;
app.services = {};
app.data = {};
f.run("assets/js/games/registry.js");
f.run("assets/js/games/catalog.js");
f.run("assets/js/games/memory-rules.js");
f.run("assets/js/services/game-archive.js");
const rules = app.games.memoryRules;
const archive = app.services.gameArchive;
const key = archive.keys["game-memory"];
const saved = (state, best = {}) => ({ version: 1, state, best });
const plainState = (s) =>
  copy(archive.normalize("game-memory", saved(s)).state);
function pairCards(s) {
  return [...new Set(s.deck)].map((id) => [
    s.deck.indexOf(id),
    s.deck.lastIndexOf(id),
  ]);
}
for (const mode of ["casual", "challenge"]) {
  for (const [level, { pairs, limit }] of Object.entries(rules.levels)) {
    let prev;
    for (let i = 0; i < 25; i++) {
      const deck = rules.create(mode, level, prev);
      assert.notEqual(deck.theme, prev);
      assert.equal(new Set(deck.deck).size, pairs);
      assert.ok(deck.deck.every((id) => rules.fusionFace(id)));
      assert.equal(deck.deck.length, pairs * 2);
      assert.deepEqual(plainState(deck), copy(deck));
      prev = deck.theme;
    }
    const s = rules.create(mode, level);
    const ordered = pairCards(s);
    const [a, b] = ordered[0];
    const other = ordered[1][0];
    rules.advance(s, 1000);
    assert.equal(s.elapsed, 0);
    assert.ok(rules.flip(s, a));
    assert.equal(rules.flip(s, a), false);
    assert.equal(s.attempts, 0);
    assert.ok(rules.flip(s, other));
    assert.equal(rules.flip(s, b), false);
    rules.advance(s, 799);
    assert.equal(plainState(s).reveal, 1);
    rules.advance(s, 1);
    assert.equal(s.open.length, 0);
    for (const [first, second] of ordered) {
      if (first === ordered.at(-1)[0]) rules.advance(s, limit - s.elapsed - 1);
      assert.ok(rules.flip(s, first));
      assert.ok(rules.flip(s, second));
      assert.equal(rules.flip(s, first), false);
    }
    const best = {};
    rules.recordWin(s, best);
    assert.equal(s.phase, "won");
    assert.equal(s.attempts, pairs + 1);
    assert.deepEqual(
      copy(archive.normalize("game-memory", saved(s, best))),
      copy(saved(s, best)),
    );
    const firstRecord = copy(best);
    const better =
      mode === "casual"
        ? { attempts: pairs, elapsed: limit + 10 }
        : { attempts: pairs + 3, elapsed: 1700 };
    rules.recordWin({ ...s, ...better }, best);
    rules.recordWin(s, best);
    assert.deepEqual(copy(best[mode + "." + level]), better);
    assert.notDeepEqual(copy(best), firstRecord);
    if (mode === "challenge") {
      const losing = rules.create(mode, level);
      const cards = pairCards(losing).flat();
      for (const index of cards.slice(0, -1)) rules.flip(losing, index);
      rules.advance(losing, limit);
      assert.equal(losing.phase, "lost");
      assert.equal(rules.flip(losing, cards.at(-1)), false);
      assert.deepEqual(plainState(losing), copy(losing));
    }
  }
}
function availablePairs(s) {
  const pairs = [];
  for (let i = 0; i < s.deck.length; i++) {
    if (s.deck[i] === null) continue;
    for (let j = i + 1; j < s.deck.length; j++)
      if (s.deck[j] !== null && rules.face(s, i) === rules.face(s, j))
        pairs.push([i, j]);
  }
  return pairs;
}
function verifyRelay(mode, sets) {
  let crossSet = 0;
  for (const [level, { pairs }] of Object.entries(rules.levels)) {
    let sawMissingPicture = false,
      sawOddCount = false;
    for (let seed = 1; seed <= 16; seed++) {
      let rng = seed;
      const random = () =>
        (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32;
      const s = rules.create(mode, level, undefined, random);
      const size = 2 * pairs;
      assert.equal(s.deal.length, sets * size);
      const opening = s.deal.slice(0, size);
      sawMissingPicture ||= new Set(opening).size < pairs;
      sawOddCount ||= opening.some(
        (face) => opening.filter((value) => value === face).length % 2 === 1,
      );
      // Try two other removal orders on exactly the same shuffled deal.
      for (const fromEnd of [false, true]) {
        const alternate = plainState(s);
        for (let turn = 0; turn < sets * pairs; turn++) {
          const options = availablePairs(alternate);
          assert.ok(options.length, "every nonempty board must have a match");
          const [a, b] = options.at(fromEnd ? -1 : 0);
          assert.ok(rules.flip(alternate, a));
          assert.ok(rules.flip(alternate, b));
          rules.advance(alternate, rules.clearTime + rules.dealTime);
        }
        assert.equal(alternate.phase, "won");
      }
      const other = s.deck.findIndex(
        (_, i) => rules.face(s, i) !== rules.face(s, 0),
      );
      rules.flip(s, 0);
      rules.flip(s, other);
      rules.advance(s, 799);
      assert.deepEqual(plainState(s), copy(s));
      rules.advance(s, 1);
      assert.equal(s.matched.length, 0);
      for (let n = 0; n < sets * pairs; n++) {
        const matches = availablePairs(s);
        assert.ok(matches.length, "relay board ran out of pairs");
        const different = matches.find(
          ([a, b]) =>
            Math.floor(s.deck[a] / size) !== Math.floor(s.deck[b] / size),
        );
        const [a, b] =
          different ?? matches[Math.floor(random() * matches.length)];
        if (different) crossSet++;
        const before = [...s.deck],
          stock = rules.reserve(s);
        rules.flip(s, a);
        rules.flip(s, b);
        rules.advance(s, rules.clearTime - 1);
        assert.equal(rules.flip(s, a), false);
        assert.deepEqual(plainState(s), copy(s));
        rules.advance(s, 1);
        assert.equal(s.matched.length, n + 1);
        for (let i = 0; i < size; i++)
          if (i !== a && i !== b) assert.equal(s.deck[i], before[i]);
        if (stock) {
          assert.equal(rules.reserve(s), stock - 2);
          assert.deepEqual(
            [rules.face(s, a), rules.face(s, b)],
            Array.from(
              s.deal.slice(s.deal.length - stock, s.deal.length - stock + 2),
            ),
          );
          assert.ok(s.deck[a] >= size && s.deck[b] === s.deck[a] + 1);
          assert.equal(rules.flip(s, a), false);
          assert.deepEqual(plainState(s), copy(s));
          rules.advance(s, rules.dealTime);
        } else {
          assert.equal(s.deck[a], null);
          assert.equal(s.deck[b], null);
          assert.equal(rules.flip(s, a), false);
        }
      }
      assert.equal(s.phase, "won");
      assert.deepEqual(plainState(s), copy(s));
      const best = {};
      rules.recordWin(s, best);
      rules.recordWin({ ...s, elapsed: 0, attempts: s.attempts + 1 }, best);
      assert.equal(best[mode + "." + level].attempts, s.attempts);
      assert.deepEqual(
        copy(archive.normalize("game-memory", saved(s, best))),
        copy(saved(s, best)),
      );
    }
    assert.ok(
      sawMissingPicture && sawOddCount,
      level + " must mix pictures across sets",
    );
  }
  assert.ok(crossSet > 0);
}
verifyRelay("relay", 3);
verifyRelay("rainbow", 7);
const glyphs = "赤橙黄绿蓝靛紫";
assert.equal(rules.rainbowFaces.length, 42);
const validFaces = new Set();
for (const { word, ink } of rules.rainbowFaces) {
  assert.ok(
    glyphs.includes(word) && Number.isInteger(ink) && ink >= 0 && ink < 7,
  );
  assert.notEqual(word, glyphs[ink]);
  validFaces.add(word + ink);
}
assert.equal(validFaces.size, 42);
const relay = rules.create("relay", "easy");
// Picture 5 is absent from green. Green's single 1 can match either blue 1.
const mixed = copy(relay);
const prefix = [0, 0, 0, 1, 2, 2, 2, 3, 3, 3, 4, 4, 1, 1];
const symbols = [0, 1, 2, 3, 4, 5];
mixed.deal = prefix.concat(
  symbols.flatMap((id) =>
    Array(6 - prefix.filter((v) => v === id).length).fill(id),
  ),
);
assert.deepEqual(plainState(mixed), mixed);
rules.flip(mixed, 0);
rules.flip(mixed, 1);
rules.advance(mixed, rules.clearTime);
assert.deepEqual([rules.face(mixed, 0), rules.face(mixed, 1)], [1, 1]);
const restored = plainState(mixed);
rules.advance(restored, rules.dealTime);
rules.flip(restored, 3);
rules.flip(restored, 0);
rules.advance(restored, rules.clearTime);
assert.deepEqual(Array.from(restored.matched), [0, 1]);
const corrupt = copy(mixed);
corrupt.deal[corrupt.deal.lastIndexOf(5)] = 4;
assert.equal(rules.restore(saved(corrupt)), null);
// A pre-change v1 deal can resume mid-refill with the original reserve order.
const legacy = copy(relay);
legacy.deal = Array.from({ length: 6 }, () => symbols).flat();
rules.flip(legacy, 0);
rules.flip(legacy, 6);
rules.advance(legacy, rules.clearTime);
const resumed = plainState(legacy);
assert.deepEqual(resumed, copy(legacy));
for (const game of [legacy, resumed]) {
  rules.advance(game, rules.dealTime);
  rules.flip(game, 0);
  rules.flip(game, 6);
  rules.advance(game, 800);
  const [a, b] = availablePairs(game)[0];
  rules.flip(game, a);
  rules.flip(game, b);
  rules.advance(game, rules.clearTime + rules.dealTime);
}
assert.deepEqual(copy(resumed), copy(legacy));
for (const bad of [
  { ...relay, deck: relay.deck.map(() => 0) },
  { ...relay, deal: relay.deal.slice(1) },
  { ...relay, incoming: [0, 1], reveal: 1 },
  { ...relay, matched: [rules.face(relay, 0)] },
])
  assert.equal(rules.restore(saved(bad)), null);
const fresh = rules.create();
for (const bad of [
  { ...fresh, deck: fresh.deck.slice(1) },
  { ...fresh, theme: "?" },
  { ...fresh, mode: "other" },
  { ...fresh, phase: "won" },
  { ...fresh, open: [0, 0] },
  { ...fresh, elapsed: -1 },
])
  assert.throws(() => archive.normalize("game-memory", saved(bad)));
assert.throws(() =>
  archive.normalize(
    "game-memory",
    saved(fresh, { "challenge.easy": { attempts: 6, elapsed: 60000 } }),
  ),
);

// Exercise the registered controller with a controllable clock and the real archive.
const data = new Map();
const storage = {
  getItem: (k) => data.get(k) ?? null,
  setItem: (k, v) => data.set(k, v),
  removeItem: (k) => data.delete(k),
};
const owner = archive.create(() => storage);
Object.assign(archive, owner);
let now = 0,
  confirm,
  cancel,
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
app.ui.mountSessionCover = () => ({
  display(value) {
    result = value;
  },
  focus() {},
});
app.games.createPauseCover = () => () => {};
app.games.createRestartPrompt = (options) => {
  let opened = false;
  confirm = () => {
    opened = false;
    options.onConfirm();
  };
  cancel = () => {
    opened = false;
    options.onCancel();
  };
  return {
    isOpen: () => opened,
    open() {
      options.onOpen();
      opened = true;
    },
  };
};
const flush = () => new Promise((resolve) => setImmediate(resolve));
let loads = 0,
  activeImages = 0,
  peakImages = 0,
  failImage = false;
const requestedImages = [];
Object.assign(f.context, {
  atob,
  AbortController,
  navigator: { onLine: true },
  location: { protocol: "https:" },
  Image: class {
    set src(url) {
      requestedImages.push(url);
      peakImages = Math.max(peakImages, ++activeImages);
      queueMicrotask(() => {
        activeImages--;
        if (failImage) this.onerror?.();
        else this.onload?.();
      });
    }
    removeAttribute() {}
  },
});
f.Node.prototype.getContext = () => ({ drawImage() {}, clearRect() {} });
app.services.assets = {
  url: (file) => file,
  script: async (file) => {
    loads++;
    f.run(file);
  },
};
f.run("assets/js/emoji-kitchen-edition.js");
f.run("assets/js/services/emoji-kitchen.js");
f.run("assets/js/games/memory.js");
const game = app.games.get("game-memory");
const advance = (ms) => {
  now += ms;
  f.advance(ms);
};
const stored = () => JSON.parse(storage.getItem(key));
function mount() {
  const abort = new AbortController();
  const session = game.create({ container: f.root, signal: abort.signal });
  const board = f.root.querySelector(".memory-board");
  const controls = f.root.querySelector(".memory-actions").children;
  return {
    session,
    board,
    click(i) {
      board.dispatchEvent({ type: "click", target: board.children[i] });
    },
    pause() {
      controls[0].dispatchEvent({ type: "click" });
    },
    restart() {
      controls[1].dispatchEvent({ type: "click" });
    },
    dispose() {
      abort.abort();
      session.dispose();
      assert.equal(f.timers.size, 0);
    },
  };
}
async function verifyController() {
  const kitchen = app.services.emojiKitchen;
  assert.equal(loads, 0);
  assert.equal(requestedImages.length, 0);
  assert(kitchen.get("EK-10000").url.endsWith("/62/EK-10000.webp"));
  assert.throws(() => kitchen.get("EK-00000"));
  assert.equal(loads, 0);
  const [sample, item] = await Promise.all([
    kitchen.sample(18),
    kitchen.describe("EK-00001"),
  ]);
  assert.equal(loads, 1);
  assert.equal(requestedImages.length, 0);
  assert.equal(sample.complete, true);
  for (const field of ["id", "shape", "family"])
    assert.equal(new Set(sample.items.map((x) => x[field])).size, 18);
  const filtered = await kitchen.sample(3, {
    category: item.category,
    exclude: [item.id],
  });
  assert(
    filtered.complete &&
      filtered.items.every(
        (x) => x.category === item.category && x.id !== item.id,
      ),
  );
  assert.equal(
    (await kitchen.sample(1, { category: "missing" })).complete,
    false,
  );
  assert.equal((await kitchen.sample(24, { starter: true })).complete, true);
  f.context.navigator.onLine = false;
  f.context.caches = { match: async () => undefined };
  assert.equal(await kitchen.starterOnly(), true);
  const offlineDraw = await kitchen.sample(25);
  assert.equal(offlineDraw.complete, false);
  assert.equal(offlineDraw.items.length, 24);
  f.context.caches.match = async () => ({});
  assert.equal(await kitchen.starterOnly(), false);
  f.context.navigator.onLine = true;
  let view = mount();
  await flush();
  assert.equal(view.board.children.length, 16);
  assert.equal(f.timers.size, 0);
  assert.equal(
    view.board.children[0].getAttribute("aria-label"),
    "games.memory.card",
  );
  view.board.dispatchEvent({
    type: "keydown",
    key: "ArrowRight",
    target: view.board.children[0],
  });
  assert.equal(f.document.activeElement, view.board.children[1]);
  view.click(0);
  const deck = stored().state.deck;
  for (const badId of ["EK-00000", "EK-10001", stored().state.artwork[1]]) {
    const invalid = stored();
    invalid.state.artwork[0] = badId;
    assert.equal(rules.restore(invalid), null);
  }
  function fusionArtwork() {
    return view.board
      .querySelectorAll(".memory-illustration")
      .map((front) => front.dataset.art);
  }
  const artwork = fusionArtwork();
  assert.equal(artwork.length, deck.length);
  assert.equal(new Set(artwork).size, deck.length / 2);
  for (const [a, b] of pairCards(stored().state))
    assert.equal(artwork[a], artwork[b]);
  assert.ok(
    view.board.children[0]
      .getAttribute("aria-label")
      .includes((await kitchen.describe(artwork[0])).emoji.join(" + ")),
  );
  view.click(deck.findIndex((id) => id !== deck[0]));
  advance(320);
  view.session.pause();
  const checkpoint = stored();
  assert.equal(checkpoint.state.reveal, 480);
  assert.equal(owner.progressSummary("game-memory").kind, "saved");
  assert.deepEqual(
    copy(archive.validate(owner.snapshot()).games["game-memory"]),
    checkpoint,
  );
  assert.ok(
    view.board.inert && view.board.classList.contains("memory-concealed"),
  );
  advance(5000);
  view.session.resume();
  view.click(2);
  assert.deepEqual(stored(), checkpoint);
  view.dispose();
  view = mount();
  await flush();
  assert.deepEqual(fusionArtwork(), artwork);
  assert.ok(view.board.inert);
  view.pause();
  advance(479);
  assert.equal(view.board.children[0].dataset.up, "true");
  advance(1);
  assert.equal(view.board.children[0].dataset.up, "false");
  assert.equal(stored().state.elapsed, 800);
  view.restart();
  advance(2000);
  cancel();
  view.click(0);
  assert.equal(stored().state.elapsed, 800);
  view.restart();
  confirm();
  await flush();
  const newRound = stored().state;
  assert.notEqual(newRound.theme, checkpoint.state.theme);
  assert.equal(newRound.attempts, 0);
  for (const index of pairCards(newRound).flat()) view.click(index);
  assert.equal(result.title, "games.memory.won");
  assert.equal(owner.progressSummary("game-memory").value, 1);
  const choose = async (id) => {
    f.root
      .querySelector(".memory-settings")
      .querySelectorAll("button")
      .find((el) => el.textContent === "games.memory." + id)
      .dispatchEvent({ type: "click" });
    await flush();
  };
  await choose("challenge");
  await choose("easy");
  assert.equal(view.board.children.length, 12);
  assert.equal(stored().state.mode, "challenge");
  view.click(0);
  await choose("hard");
  cancel();
  assert.equal(stored().state.level, "easy");
  const otherTab = stored();
  otherTab.best["challenge.hard"] = { elapsed: 32450, attempts: 20 };
  storage.setItem(key, JSON.stringify(otherTab));
  advance(60000);
  assert.equal(result.title, "games.memory.lost");
  assert.equal(stored().state.phase, "lost");
  assert.deepEqual(
    stored().best["challenge.hard"],
    otherTab.best["challenge.hard"],
  );
  await choose("relay");
  const firstRelay = stored().state;
  assert.equal(firstRelay.level, "easy");
  const [slotA, slotB] = availablePairs(firstRelay)[0];
  view.click(slotA);
  view.click(slotB);
  advance(96);
  view.pause();
  const midClear = stored();
  assert.equal(midClear.state.reveal, rules.clearTime - 96);
  advance(3000);
  view.click(slotA);
  assert.deepEqual(stored(), midClear);
  view.dispose();
  view = mount();
  await flush();
  assert.ok(view.board.inert);
  view.pause();
  advance(midClear.state.reveal);
  const midDeal = stored();
  assert.equal(midDeal.state.incoming.length, 2);
  assert.equal(view.board.children[slotA].dataset.up, "false");
  assert.equal(view.board.children[slotB].dataset.set, "2");
  assert.equal(
    view.board.children[slotA].getAttribute("aria-label"),
    "games.memory.setCard",
  );
  advance(75);
  view.session.pause();
  const backup = owner.snapshot();
  assert.equal(backup.games["game-memory"].state.reveal, rules.dealTime - 75);
  view.dispose();
  view = mount();
  await flush();
  view.pause();
  advance(rules.dealTime - 75);
  assert.equal(stored().state.incoming.length, 0);
  while (rules.reserve(stored().state)) {
    const [a, b] = availablePairs(stored().state)[0];
    view.click(a);
    view.click(b);
    advance(rules.clearTime + rules.dealTime);
  }
  const [emptyA, emptyB] = availablePairs(stored().state)[0];
  view.click(emptyA);
  view.click(emptyB);
  advance(rules.clearTime);
  assert.ok(
    view.board.children[emptyA].disabled &&
      view.board.children[emptyB].disabled,
  );
  const firstLive = stored().state.deck.findIndex((id) => id !== null);
  view.board.dispatchEvent({
    type: "keydown",
    key: "Home",
    target: view.board.children[firstLive],
  });
  assert.equal(f.document.activeElement, view.board.children[firstLive]);
  while (stored().state.phase === "playing") {
    const [a, b] = availablePairs(stored().state)[0];
    view.click(a);
    view.click(b);
    advance(rules.clearTime);
  }
  assert.equal(result.title, "games.memory.won");
  assert.equal(stored().best["relay.easy"].attempts, 18);
  assert.ok(view.board.children.every((tile) => tile.disabled));
  await choose("relay");
  await choose("standard");
  const [r1, r2] = availablePairs(stored().state)[0];
  view.click(r1);
  view.click(r2);
  view.restart();
  confirm();
  await flush();
  advance(3000);
  assert.equal(stored().state.phase, "ready");
  assert.equal(stored().state.matched.length, 0);
  assert.deepEqual(Object.keys(rules.levels), [
    "easy",
    "standard",
    "hard",
    "expert",
    "master",
  ]);
  for (const [level, rows, seconds] of [
    ["expert", 5, 150],
    ["master", 6, 180],
  ]) {
    const before = requestedImages.length;
    await choose(level);
    assert.equal(requestedImages.length - before, rules.levels[level].pairs);
    assert.equal(peakImages, 4);
    assert.equal(view.board.children.length, rows * 6);
    assert.equal(Number(view.board.style.getPropertyValue("--rows")), rows);
    assert.equal(Number(view.board.style.getPropertyValue("--columns")), 6);
    assert.equal(rules.levels[level].limit, seconds * 1000);
  }
  view.dispose();
  for (const theme of rules.themes) {
    const state = rules.create("casual", "master");
    state.theme = theme;
    // Decks saved before fusion artwork use the original 18 themed IDs.
    const oldIds = [...new Set(state.deck)];
    state.deck = state.deck.map((id) => oldIds.indexOf(id));
    storage.setItem(key, JSON.stringify(saved(state)));
    view = mount();
    await flush();
    const faces = view.board
      .querySelectorAll(".memory-face")
      .map((el) => el.textContent);
    assert.ok(
      faces.every(
        (glyph) =>
          typeof glyph === "string" && glyph.trim() && glyph !== "undefined",
      ),
    );
    assert.equal(new Set(faces).size, 18);
    view.dispose();
  }
  // Exact matches, letter-only matches and ink-only matches in the shipped UI.
  view = mount();
  await flush();
  const beforeRainbow = requestedImages.length;
  await choose("rainbow");
  assert.equal(stored().state.theme, "rainbow");
  view.dispose();
  const rainbow = rules.create("rainbow", "easy");
  const faceId = (word, ink) =>
    rules.rainbowFaces.findIndex(
      (face) => face.word === word && face.ink === ink,
    );
  const blueRed = faceId("赤", 4),
    greenRed = faceId("赤", 3),
    blueYellow = faceId("黄", 4);
  const rainbowSymbols = [
    blueRed,
    greenRed,
    blueYellow,
    faceId("蓝", 0),
    faceId("紫", 2),
    faceId("绿", 1),
  ];
  const opening = [
    blueRed,
    greenRed,
    blueYellow,
    blueRed,
    ...rainbowSymbols,
    ...rainbowSymbols.slice(-2),
  ];
  rainbow.deal = opening.concat(
    rainbowSymbols.flatMap((id) =>
      Array(14 - opening.filter((v) => v === id).length).fill(id),
    ),
  );
  storage.setItem(key, JSON.stringify(saved(rainbow)));
  const previousT = app.i18n.t;
  app.i18n.t = (id, args) =>
    id.endsWith(".rainbowFace")
      ? args.word + "/" + args.ink
      : previousT(id, args);
  view = mount();
  await flush();
  const front = view.board.children[0].querySelector(".memory-face");
  assert.equal(front.textContent, "赤");
  assert.equal(front.dataset.ink, "4");
  assert.equal(
    view.board.children[0].getAttribute("aria-label"),
    "games.memory.setCard",
  );
  for (const mismatch of [1, 2]) {
    view.click(0);
    assert.match(
      view.board.children[0].getAttribute("aria-label"),
      /赤\/games\.memory\.ink4/,
    );
    view.click(mismatch);
    advance(800);
    assert.equal(stored().state.matched.length, 0);
  }
  view.click(0);
  view.click(3);
  advance(rules.clearTime);
  advance(75);
  view.session.pause();
  const rainbowBackup = owner.snapshot();
  view.dispose();
  view = mount();
  await flush();
  assert.ok(view.board.inert && stored().state.reveal === rules.dealTime - 75);
  view.pause();
  advance(rules.dealTime - 75);
  const seenSets = new Set(["1", "2"]);
  while (stored().state.phase === "playing") {
    const state = stored().state;
    const [a, b] = availablePairs(state)[0];
    view.click(a);
    view.click(b);
    advance(rules.clearTime + rules.dealTime);
    const next = stored().state;
    for (const slot of [a, b]) {
      if (next.deck[slot] === null) continue;
      const set = view.board.children[slot].dataset.set;
      assert.equal(
        set,
        String(1 + Math.floor(next.deck[slot] / next.deck.length)),
      );
      seenSets.add(set);
      const face = rules.rainbowFaces[rules.face(next, slot)];
      const element = view.board.children[slot].querySelector(".memory-face");
      assert.equal(element.textContent, face.word);
      assert.equal(element.dataset.ink, String(face.ink));
    }
  }
  assert.deepEqual([...seenSets], ["1", "2", "3", "4", "5", "6", "7"]);
  assert.equal(stored().best["rainbow.easy"].attempts, 44);
  assert.equal(requestedImages.length, beforeRainbow);
  assert.equal(stored().best["relay.easy"], undefined);
  view.dispose();
  app.i18n.t = previousT;
  async function roundTrip() {
    for (const checkpoint of [backup, rainbowBackup]) {
      storage.removeItem(key);
      await owner.replace(checkpoint, async () => ({ persisted: true }));
      assert.deepEqual(stored(), copy(checkpoint.games["game-memory"]));
    }
  }

  const descriptor = app.games
    .resources()
    .find((entry) => entry.id === game.id);
  const shell = { self: {} };
  vm.runInNewContext(read("offline-shell.js"), shell);
  const pack = shell.self.WORKTIME_SHELL.apps.find(
    (item) => item.id === game.id,
  );
  const urls = new Set(pack.files.map((file) => file.split("?")[0]));
  const rainbowBack = "assets/images/games/memory-rainbow.svg";
  for (const file of [
    descriptor.source,
    descriptor.style,
    ...descriptor.rules,
    rainbowBack,
    "assets/images/games/memory-bodies.svg",
    "assets/images/games/memory-expressions.svg",
  ])
    assert.ok(urls.has(file) && read(file).length, file);
  assert.ok(
    read(descriptor.style).includes("../images/games/memory-rainbow.svg"),
  );
  assert.match(read("index.html"), /id="icon-game-memory"/);
  const rainbowNames = {
    "zh-CN": "彩虹接力",
    "zh-TW": "彩虹接力",
    "zh-HK": "彩虹接力",
    en: "Rainbow relay",
    ja: "虹色リレー",
    ko: "무지개 릴레이",
  };
  for (const [locale, rainbowName] of Object.entries(rainbowNames)) {
    vm.runInContext(
      read("assets/js/locales/runtime/" + locale + ".js"),
      f.context,
    );
    const catalog = app.data.locales[locale];
    assert.equal(catalog["games.memory.rainbow"], rainbowName);
    const part = "assets/js/locales/runtime/games/" + locale + ".js";
    assert.ok(urls.has(part));
    vm.runInContext(read(part), f.context);
    app.i18n.locale = locale;
    app.i18n.t = (key) => catalog[key];
    const localized = mount();
    await flush();
    const modeButtons = f.root
      .querySelector(".memory-settings")
      .querySelectorAll("button");
    assert.ok(modeButtons.some((el) => el.textContent === rainbowName));
    localized.dispose();
    const games = app.games.list().map((entry) => entry.id);
    assert.equal(games[games.indexOf("game-link") + 1], game.id);
    assert.ok(catalog[game.nameKey] && catalog[game.descriptionKey]);
    for (const key of [
      "relay",
      "relayHint",
      "rainbow",
      "rainbowHint",
      "rainbowFace",
      "rainbowMiss",
      "fusionFace",
      ...Array.from({ length: 6 }, (_, i) => "mixBody" + i),
      ...Array.from({ length: 6 }, (_, i) => "mixExpression" + i),
      ...Array.from({ length: 7 }, (_, i) => "ink" + i),
      "setCard",
      "stock",
      "expert",
      "master",
    ])
      assert.ok(catalog["games.memory." + key], locale + " " + key);
    for (const theme of rules.themes)
      for (let i = 0; i < rules.levels.master.pairs; i++)
        assert.ok(catalog["games.memory." + theme + i]);
  }
  await roundTrip();
  app.i18n.t = previousT;
  storage.removeItem(key);
  failImage = true;
  view = mount();
  await flush();
  assert(view.board.inert);
  const failedIds = stored().state.artwork;
  failImage = false;
  const retry = f.root
    .querySelectorAll("button")
    .find((el) => el.textContent === "games.memory.artRetry");
  retry.dispatchEvent({ type: "click" });
  await flush();
  assert(!view.board.inert);
  assert.deepEqual(stored().state.artwork, failedIds);
  view.dispose();
  assert.equal(loads, 1);
  console.log(
    "Memory verified: 0 startup artwork requests, 1 shared index, 18 images for master, peak concurrency 4, relay and rainbow, old and new saves, retry, six locales.",
  );
}
verifyController().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
