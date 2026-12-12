import assert from "node:assert/strict";
import { setupDouble } from "../../lib/level-picker-view-double.cjs";
import fs from "node:fs/promises";
import vm from "node:vm";
import { createHash } from "node:crypto";
import postcss from "postcss";

export async function verifySession(root) {
  const css = postcss.parse(
    await fs.readFile(root + "/assets/css/mahjong.css", "utf8"),
  );
  const declarations = (selector) =>
    Object.fromEntries(
      css.nodes
        .find((node) => node.selector === selector)
        .nodes.map(({ prop, value }) => [prop, value]),
    );
  const layout = declarations('.mahjong-game[data-screen="table"]');
  assert.equal(layout.display, "grid");
  assert.equal(layout["align-items"], "start");
  assert.match(layout["grid-template-columns"], /^minmax\(0, 1fr\) /);
  assert.equal(
    declarations('.game-content:has(> .mahjong-game[data-screen="table"])')[
      "container-type"
    ],
    "size",
  );
  assert.match(layout.width, /cqh/);
  assert.equal(declarations(".mahjong-board")["min-height"], "100cqh");
  const ratio = Number(declarations(".mahjong-board")["aspect-ratio"]);
  assert(ratio >= 1 && ratio <= 1.15);
  const center = declarations(".mahjong-center");
  assert.equal(center.width, "min(100%, var(--status-width))");
  assert.equal(center["min-height"], "var(--status-height)");
  assert.equal(center.height, undefined);
  assert.equal(center.overflow, undefined);
  const river = declarations(".mahjong-river");
  const sides = declarations(".mahjong-river:is(.seat-1, .seat-3)");
  assert.equal(
    sides["grid-template-columns"] ?? river["grid-template-columns"],
    "repeat(6, var(--tile-w))",
  );
  assert.equal(sides["grid-auto-flow"], "row");
  assert.equal(sides["align-content"], "start");
  for (const [seat, mode, direction] of [
    [3, "vertical-rl", "ltr"],
    [1, "vertical-lr", "rtl"],
  ]) {
    const layout = declarations(".mahjong-river.seat-" + seat);
    assert.equal(layout["writing-mode"], mode);
    assert.equal(layout.direction, direction);
  }
  assert.equal(
    declarations(".mahjong-river:is(.seat-1, .seat-3) .mahjong-tile")[
      "writing-mode"
    ],
    "horizontal-tb",
  );
  assert.equal(declarations(".mahjong-hand")["--tile-w"], "var(--hand-w)");
  assert.equal(declarations(".mahjong-back").width, "var(--opponent-w)");
  assert.equal(
    declarations(".mahjong-board")["--opponent-w"],
    "calc(var(--hand-w) * 0.8)",
  );
  assert.equal(declarations(".mahjong-tray").position, "relative");
  assert.equal(declarations(".mahjong-tray")["margin-block-start"], undefined);
  assert.equal(
    declarations(".mahjong-tray")["grid-template-columns"],
    "minmax(max-content, 1fr) max-content minmax(0, 1fr)",
  );
  assert.equal(
    declarations(".mahjong-tray > .mahjong-melds")["justify-content"],
    "flex-start",
  );
  assert.equal(declarations(".mahjong-action-slot").position, "absolute");
  assert.equal(declarations(".mahjong-hand-group").position, "relative");
  assert.equal(declarations(".mahjong-hand-group")["justify-self"], "center");
  assert.equal(declarations(".mahjong-action-slot")["inset-inline-end"], "0");
  assert(
    parseInt(declarations(".mahjong-actions .game-button")["min-height"]) >= 44,
  );
  const sprite = await fs.readFile(
    root + "/assets/images/mahjong/suits.svg",
    "utf8",
  );
  for (const suit of ["s", "p"]) {
    for (const rank of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "5r"]) {
      const id = rank[0] + suit + (rank[1] || "");
      const group = sprite.match(
        new RegExp('<g id="face-' + id + '"[^>]*>([\\s\\S]*?)</g>'),
      );
      assert(group, id);
      if (rank !== "1")
        assert.equal(
          Array.from(group[1].matchAll(/href="#(?:stick|dot)"/g)).length,
          Number(rank[0]),
          id,
        );
    }
  }
  const tableAreas = [];
  css.walkRules(".mahjong-board", (rule) => {
    const dimensions = Object.fromEntries(
      rule.nodes.map((decl) => [decl.prop, decl.value]),
    );
    if (dimensions["--status-width"]) {
      assert.match(dimensions["--status-width"], /^\d+px$/);
      assert.match(dimensions["--status-height"], /^\d+px$/);
      assert(
        parseInt(dimensions["--status-width"]) >
          parseInt(dimensions["--status-height"]),
      );
    }
    rule.walkDecls("grid-template-areas", (decl) =>
      tableAreas.push({
        parent: rule.parent.params,
        rows: decl.value.match(/"[^"]+"/g),
      }),
    );
  });
  assert(
    tableAreas.some(
      ({ rows }) =>
        rows.includes('"left field right"') &&
        rows.includes('"tray tray tray"'),
    ),
  );
  const games = {},
    app = { games, services: {} },
    cached = new Map(),
    calls = [];
  const bytes = new Uint8Array([13, 34, 8]),
    sha256 = createHash("sha256").update(bytes).digest("hex");
  games.mahjongAssets = {
    files: {
      mcr: ["first"],
      riichi: ["second"],
      hangzhou: ["hangzhou/model.00", "hangzhou/model.01"],
    },
    resources: Object.fromEntries(
      ["first", "second", "hangzhou/model.00", "hangzhou/model.01"].map((f) => [
        f,
        { sha256, size: 3 },
      ]),
    ),
  };
  let available = false;
  const document = { baseURI: "https://example.test/HWorkTime/" };
  const context = {
    WorkTimeApp: app,
    document,
    URL,
    crypto,
    Response,
    Uint8Array,
    ArrayBuffer,
    caches: {
      async open() {
        return {
          match: async (url) => cached.get(url.href)?.clone(),
          put: async (url, value) => cached.set(url.href, value),
        };
      },
    },
    fetch: async (url) => {
      calls.push(url.pathname);
      if (!available) throw Error("Offline");
      return new Response(bytes);
    },
  };
  vm.runInNewContext(
    await fs.readFile(root + "/assets/js/games/mahjong-rules.js", "utf8"),
    context,
  );
  const load = () =>
    games.mahjongRules.resources("mcr", new AbortController().signal, () => {});
  await assert.rejects(load, /Offline/);
  available = true;
  assert.deepEqual(new Uint8Array((await load()).first), bytes);
  available = false;
  await load();
  assert.equal(calls.length, 2);
  cached.set([...cached.keys()][0], new Response([0, 0, 0]));
  await assert.rejects(load, /Offline/);
  available = true;
  await load();
  assert(calls.every((p) => p.endsWith("/first")));
  available = false;
  const parts = new Map([
    ["model.00", bytes],
    ["model.01", new Uint8Array(3)],
  ]);
  const loadHangzhou = () =>
    games.mahjongRules.resources(
      "hangzhou",
      new AbortController().signal,
      () => {},
      parts,
    );
  await assert.rejects(loadHangzhou, /model.01.*SHA-256/);
  parts.delete("model.00");
  parts.set("model.01", bytes);
  await loadHangzhou();
  parts.clear();
  await loadHangzhou();
  available = true;

  // The shell supplies native controls and a worker. Drive the same factory in
  // Node so pause, switch and late worker replies can be tested deterministically.
  const animations = [],
    timers = new Map();
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.attributes = {};
      this.style = {};
      this.children = [];
      this.dataset = {};
      this.classList = {
        add: (name) => {
          this.className += " " + name;
        },
      };
    }
    append(...items) {
      items.forEach((item) => (item.parentNode = this));
      this.children.push(...items);
    }
    replaceChildren(...items) {
      this.children.forEach((item) => (item.parentNode = null));
      this.children = [];
      this.append(...items);
    }
    get firstChild() {
      return this.children[0];
    }
    get lastElementChild() {
      return this.children.at(-1);
    }
    getBoundingClientRect() {
      return this.rect || { left: 25, top: 30, width: 20, height: 24 };
    }
    animate(frames, timing) {
      const animation = {
        target: this,
        frames,
        timing,
        state: "running",
        pause() {
          this.state = "paused";
        },
        play() {
          this.state = "running";
        },
        cancel() {
          this.state = "cancelled";
        },
      };
      animations.push(animation);
      return animation;
    }
    querySelector(selector) {
      return selector.startsWith(".") ? all(this, selector.slice(1))[0] : null;
    }
    contains(element) {
      return this.children.some(
        (child) => child === element || child.contains(element),
      );
    }
    remove() {
      if (this.parentNode)
        this.parentNode.children = this.parentNode.children.filter(
          (child) => child !== this,
        );
      this.parentNode = null;
    }
    removeAttribute(key) {
      delete this.attributes[key];
    }
    addEventListener() {}
    setAttribute(key, value) {
      this.attributes[key] = value;
    }
    focus() {}
  }
  const rootEl = new Element(),
    workers = [],
    store = new Map();
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const visit = (node, label) =>
    node.children.find((n) => n.textContent === label) ||
    node.children.map((n) => visit(n, label)).find(Boolean);
  const all = (node, cls) => [
    ...(node.className?.split(" ").includes(cls) ? [node] : []),
    ...node.children.flatMap((n) => all(n, cls)),
  ];
  class TestWorker {
    constructor() {
      workers.push(this);
    }
    terminate() {
      this.terminated = true;
    }
    postMessage(msg) {
      this.messages = (this.messages || 0) + 1;
      this.sent = msg;
    }
    emit(data) {
      this.onmessage({ data });
    }
  }
  Object.assign(context, {
    Blob,
    Worker: TestWorker,
    AbortController,
    setTimeout(callback, delay) {
      timers.set(callback, delay);
      return callback;
    },
    clearTimeout(callback) {
      timers.delete(callback);
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    location: new URL(document.baseURI),
  });
  Object.assign(document, {
    createElement: (tag) => new Element(tag),
    createTextNode: (text) =>
      Object.assign(new Element("#text"), {
        nodeValue: text,
        textContent: text,
      }),
    addEventListener() {},
  });
  app.i18n = { t: (key) => key.split(".").at(-1) };
  app.services = {
    gameArchive: {
      keys: { "game-mahjong": "mahjong" },
      session: () => ({
        getItem: (key) => store.get(key),
        setItem: (key, v) => store.set(key, v),
      }),
    },
  };
  games.register = (entry) => (games.entry = entry);
  app.ui = {
    native: {
      createElement: document.createElement,
      createBadge: () => new Element("span"),
      setGroup: () => {},
    },
  };
  vm.runInNewContext(
    await fs.readFile(root + "/assets/js/games/ui.js", "utf8"),
    context,
  );
  games.createGameSetup = (options) =>
    setupDouble(options, (tag) => new Element(tag));
  games.createIcon = (name) => {
    const icon = new Element("svg");
    icon.dataset.icon = name;
    return icon;
  };
  games.createRestartPrompt = () => ({ open() {} });
  vm.runInNewContext(
    await fs.readFile(root + "/assets/js/games/mahjong-hongzhong.js", "utf8"),
    context,
  );
  vm.runInNewContext(
    await fs.readFile(root + "/assets/js/games/mahjong-sichuan.js", "utf8"),
    context,
  );
  games.mahjongRules.resources = async () => ({
    "worker.mjs": new ArrayBuffer(1),
  });
  vm.runInNewContext(
    await fs.readFile(root + "/assets/js/games/mahjong.js", "utf8"),
    context,
  );
  const controller = games.entry.create({
    container: rootEl,
    signal: new AbortController().signal,
  });
  const stage = rootEl.children[0].children[0];
  const picker = all(rootEl, "game-setup-page")[0];
  assert.equal(
    all(picker, "game-level-picker-heading")[0].textContent,
    "choose",
  );
  assert.equal(all(picker, "game-level-picker-action").length, 5);
  const open = async (label) => {
    assert.equal(picker.hidden, false);
    const card = all(picker, "game-level-picker-action").find((n) =>
      visit(n, label),
    );
    assert(card);
    card.onclick();
    await tick();
    assert.equal(picker.hidden, true);
  };
  await open("mcr");
  const view = {
    players: [0, 1, 2, 3].map(() => ({
      hand: [],
      count: 13,
      river: [],
      melds: [],
      score: 0,
    })),
    round: 0,
    remaining: 1,
  };
  const reply = {
    view,
    actions: [
      { code: 0, event: { type: "none" } },
      { code: 1, event: { type: "hora" } },
    ],
  };
  workers[0].emit(reply);
  const faces = [
    "1s",
    "1p",
    "8s",
    "2m",
    "C",
    "P",
    "F",
    "5pr",
    "5sr",
    "5mr",
    "E",
    "9p",
    "N",
    "1s",
  ];
  const fullView = {
    ...view,
    drawn: "1s",
    players: view.players.map((p, i) => ({
      ...p,
      hand: i === 0 ? faces : [],
      count: [14, 1, 10, 13][i],
      river: Array.from({ length: 24 }, (_, j) => faces[j % faces.length]),
      melds:
        i === 1
          ? [
              ["1s", "2s", "3s"],
              ["8m", "8m", "8m"],
              ["?", "?", "?", "?"],
              ["P", "P", "P"],
            ]
          : [],
    })),
  };
  const fullReply = {
    view: fullView,
    actions: [{ code: 9, event: { type: "dahai", pai: "1s" } }],
  };
  workers[0].emit(fullReply);
  const controls = all(rootEl, "mahjong-controls")[0];
  const control = (label) =>
    controls.children.find(
      (button) => button.attributes["aria-label"] === label,
    );
  assert.deepEqual(
    controls.children.map((button) => button.children[1].textContent),
    ["pause", "restart", "types"],
  );
  assert.deepEqual(
    controls.children.map((button) => button.children[0].dataset.icon),
    ["pause", "restart-alt", "grid-4x4"],
  );
  control("pause").onclick();
  assert.equal(control("resume").children[0].dataset.icon, "play-arrow");
  control("resume").onclick();
  assert.equal(all(stage, "mahjong-badge").length, 4);
  const field = all(stage, "mahjong-field")[0];
  assert(
    all(stage, "mahjong-badge").every((badge) => badge.parentNode === field),
  );
  for (const [seat, corner] of [
    "self",
    "right-seat",
    "far-seat",
    "left-seat",
  ].entries()) {
    assert.equal(
      declarations(".mahjong-badge.seat-" + seat)["grid-area"],
      corner,
    );
    css.walkRules(".mahjong-field", (rule) =>
      rule.walkDecls("grid-template-areas", (decl) =>
        assert(decl.value.includes(corner)),
      ),
    );
  }
  assert.deepEqual(
    all(stage, "mahjong-badge")
      .map((b) => b.className.split(" ").at(-1))
      .sort(),
    ["seat-0", "seat-1", "seat-2", "seat-3"],
  );
  assert.equal(all(stage, "mahjong-back").length, 24);
  assert.equal(all(stage, "mahjong-river").length, 4);
  for (const [seat, pile] of all(stage, "mahjong-river").entries())
    assert.deepEqual(
      pile.children.map((tile) => tile.dataset.tile),
      fullView.players[seat].river,
    );
  assert.equal(all(stage, "mahjong-set").length, 4);
  const hand = all(stage, "mahjong-hand")[0];
  assert.equal(hand.children.length, 14);
  assert.equal(hand.children.at(-1).dataset.tile, "1s");
  assert(hand.children.at(-1).className.includes("mahjong-drawn"));
  assert.equal(all(hand, "mahjong-suit-art").length, 7);
  assert.equal(all(hand, "mahjong-wan").length, 2);
  assert.equal(hand.children.filter((n) => "red" in n.dataset).length, 3);
  assert(hand.children.every((n) => n.attributes["aria-label"]));
  const count = workers[0].messages;
  const discard = hand.children.at(-1);
  assert.equal(discard.tag, "button");
  discard.onclick();
  discard.onclick();
  assert.equal(workers[0].messages, count + 1);
  assert.equal(workers[0].sent.code, 9);
  const claims = ["chi", "chi", "pon", "ankan", "hora", "none"].map(
    (type, i) => ({
      code: 100 + i,
      event: {
        type,
        pai: "3s",
        consumed: i === 0 ? ["1s", "2s"] : ["2s", "4s"],
      },
    }),
  );
  const slot = all(stage, "mahjong-action-slot")[0];
  assert.equal(slot.parentNode, hand.parentNode);
  for (const a of claims) {
    workers[0].emit({ view: fullView, actions: claims });
    const buttons = all(stage, "mahjong-actions")[0].children;
    assert.equal(slot, all(stage, "mahjong-action-slot")[0]);
    assert.equal(slot.dataset.open, "true");
    assert.equal(all(slot, "mahjong-actions")[0].inert, false);
    assert.deepEqual(
      buttons
        .slice(0, 2)
        .map((b) => all(b, "mahjong-tile").map((n) => n.dataset.tile)),
      [
        ["1s", "2s", "3s"],
        ["2s", "3s", "4s"],
      ],
    );
    buttons.find((b) => b.dataset.move === String(a.code)).onclick();
    assert.equal(all(stage, "mahjong-call-art").length, 0);
    assert.equal(slot.dataset.open, "false");
    assert.equal(all(slot, "mahjong-actions")[0].inert, true);
    assert(
      all(slot, "mahjong-actions")[0].children.length,
      "Keep exiting controls mounted for their transition",
    );
    assert.equal(workers[0].sent.code, a.code);
  }
  workers[0].emit(reply);
  controller.pause();
  workers[0].emit({ ...reply, move: [0, -1, -1, -1] });
  const save = () => JSON.parse(store.get("mahjong"));
  assert.equal(save().tables.mcr.moves.length, 0);
  controller.resume();
  assert.equal(save().tables.mcr.moves.length, 1);
  control("types").onclick();
  const savedCard = all(picker, "game-level-picker-action").find((n) =>
    visit(n, "mcr"),
  );
  assert(
    savedCard.children.some((child) =>
      child.textContent.startsWith("resume · "),
    ),
  );
  await open("riichi");
  assert(workers[0].terminated);
  workers[0].emit({ ...reply, move: [1, -1, -1, -1] });
  assert.equal(save().mode, "riichi");
  assert.deepEqual(
    save().tables.riichi.lineup,
    Array.from(workers[1].sent.lineup),
  );
  assert.equal(workers[1].sent.lineup.length, 3);
  assert.equal(save().tables.mcr.moves.length, 1);
  workers[1].emit(reply);
  workers[1].emit({
    ...reply,
    view: {
      ...view,
      offered: { seat: 3, tile: "C" },
      honba: 2,
      dora: ["1s", "2s", "3s", "4s", "5pr"],
    },
  });
  const indicators = all(all(stage, "mahjong-center")[0], "mahjong-dora");
  assert.deepEqual(
    indicators.map((row) => row.children.length),
    [1, 5],
  );
  workers[1].emit({
    ...reply,
    view: {
      ...view,
      round: 4,
      honba: 2,
      dora: ["5pr"],
      ended: true,
      result: {
        type: "hora",
        winners: [{ seat: 2, labels: ["立直"], points: 3900 }],
      },
    },
  });
  assert.equal(all(stage, "mahjong-dora")[0].children[0].dataset.tile, "5pr");
  assert.equal(all(stage, "mahjong-ranking").length, 1);
  assert(all(stage, "mahjong-settlement")[0].textContent.includes("3900"));
  control("types").onclick();
  await open("mcr");
  assert.equal(workers[2].sent.moves.length, 1);
  workers[2].emit(reply);
  workers[2].emit({
    ...reply,
    view: { ...view, result: { type: "draw" }, ended: true },
  });
  assert(all(stage, "mahjong-victory")[0].hidden);
  workers[2].emit({
    ...reply,
    view: {
      ...view,
      ended: true,
      result: { type: "hora", seat: 0, labels: ["清一色"], total: 24 },
    },
  });
  assert(all(stage, "mahjong-settlement")[0].textContent.includes("清一色"));
  control("types").onclick();
  games.mahjongRules.resources = () => {
    throw Error("Local AI requested a model");
  };
  await open("hongzhong");
  assert.equal(workers[3].sent.mode, "hongzhong");
  workers[3].emit({
    ...reply,
    view: {
      ...view,
      ended: false,
      result: {
        type: "hora",
        seat: 1,
        kind: "selfDraw",
        birds: ["2s", "C"],
        hits: 1,
        kongDelta: [0, 0, 0, 0],
      },
    },
  });
  assert.deepEqual(
    all(stage, "mahjong-birds")[0]
      .children.slice(0, 2)
      .map((n) => n.dataset.tile),
    ["2s", "C"],
  );
  assert.equal(all(stage, "mahjong-ledger")[0].children.length, 5);
  const compass = all(stage, "mahjong-turn")[0];
  assert(compass.hidden);
  const victory = all(stage, "mahjong-victory")[0];
  assert.equal(victory.hidden, false);
  controller.refresh();
  assert.equal(all(stage, "mahjong-victory")[0], victory);
  assert.equal(victory.hidden, false);
  control("nextHand").onclick();
  assert.equal(workers[3].sent.type, "next");
  workers[3].emit({ ...reply, move: "next", view: { ...view, round: 1 } });
  assert(victory.hidden);
  const stored = games.mahjongRules.restoreArchive(save());
  assert.equal(stored.tables.hongzhong.moves[0], "next");
  assert.equal(stored.tables.mcr.moves.length, 1);
  assert(stored.tables.riichi);
  // A restored position is static. Only newly committed discards travel.
  const local = workers[3];
  for (const [caller, giver, group, settled, kind] of [
    [0, 3, ["1s", "2s", "3s"], 0, "chi"],
    [1, 0, ["C", "C", "C"], 0, "pon"],
    [2, 1, ["2p", "2p", "2p", "2p"], 0, "daiminkan"],
    [3, -1, ["?", "?", "?", "?"], 0, "ankan"],
    [0, -1, ["5s", "5s", "5s", "5sr"], 3, "kakan"],
  ]) {
    const consumed = group.slice(settled, giver < 0 ? group.length : -1);
    const before = {
      ...view,
      turnSeat: caller,
      players: view.players.map((p, i) => ({
        ...p,
        hand: i === 0 && caller === 0 ? [...consumed, "N"] : [],
        river: i === giver ? [group.at(-1)] : [],
        melds: i === caller && settled ? [group.slice(0, settled)] : [],
      })),
    };
    local.emit({ view: before, actions: [] });
    assert.equal(compass.dataset.seat, String(caller));
    const rack = caller
      ? all(stage, "mahjong-rack").find((n) =>
          n.className.endsWith("seat-" + caller),
        )
      : hand;
    const sources = caller ? all(rack, "mahjong-back") : hand.children;
    for (const src of sources)
      src.rect = { left: 65, top: 30, width: 20, height: 24 };
    if (giver >= 0)
      all(stage, "mahjong-river")[giver].lastElementChild.rect = {
        left: 115,
        top: 30,
        width: 20,
        height: 24,
      };
    const after = {
      ...before,
      turnSeat: 1,
      players: before.players.map((p, i) => ({
        ...p,
        hand: caller === 0 && i === 0 ? ["N"] : p.hand,
        count: i === caller ? p.count - consumed.length : p.count,
        river: [],
        melds: i === caller ? [group] : [],
      })),
    };
    const start = animations.length;
    local.emit({ view: after, actions: [], move: [0, 0, 0, 0] });
    const [art] = all(stage, "mahjong-call-art");
    assert.equal(art.dataset.kind, kind);
    assert(art.parentNode.className.includes("seat-" + caller));
    const batch = animations.slice(start);
    const toMeld = batch.filter(
      (a) => a.target.parentNode.className === "mahjong-set",
    );
    assert.equal(toMeld.length, group.length - settled);
    if (giver >= 0)
      assert(
        toMeld
          .at(-1)
          .frames[0].transform.includes(caller === 2 ? "-90px" : "90px"),
      );
    assert.equal(compass.dataset.seat, String(caller));
    controller.pause();
    assert(batch.every((a) => a.state === "paused"));
    controller.resume();
    assert(
      batch.every((a) => a.state === "running" && stage.contains(a.target)),
    );
    assert.equal(compass, all(stage, "mahjong-turn")[0]);
    for (const a of batch) a.onfinish();
    assert.deepEqual(all(stage, "mahjong-call-art"), [art]);
    art.onanimationend();
    assert.equal(all(stage, "mahjong-call-art").length, 0);
    assert.equal(compass.dataset.seat, "1");
  }
  const previousMotions = animations.length;
  local.emit(fullReply);
  assert.equal(animations.length, previousMotions);
  const drawn = all(stage, "mahjong-hand")[0].lastElementChild;
  const origin = { left: 85, top: 102, width: 40, height: 48 };
  drawn.rect = origin;
  drawn.onclick();
  const survivor = hand.children.find((n) => n.dataset.tile === "9p");
  survivor.rect = { left: 60, top: 30, width: 20, height: 24 };
  let state = fullView;
  for (const seat of [0, 1, 2, 3]) {
    if (seat) {
      const [advance, delay] = [...timers][0];
      assert(delay >= 780 && delay <= 1400);
      const badge = all(stage, "mahjong-badge").find((n) =>
        n.className.endsWith("seat-" + seat),
      );
      assert("thinking" in badge.dataset);
      advance();
      const rack = all(stage, "mahjong-rack").find((n) =>
        n.className.endsWith("seat-" + seat),
      );
      rack.querySelector(".mahjong-backs").lastElementChild.rect = origin;
    }
    state = {
      ...state,
      players: state.players.map((p, i) => ({
        ...p,
        count: i === seat + 1 ? 14 : 13,
        river: i === seat ? [...p.river, "1s"] : p.river,
      })),
    };
    local.emit({ view: state, actions: [], move: [9, -1, -1, -1] });
    const flight = animations.findLast(
      (a) => a.target.parentNode?.className === "mahjong-river seat-" + seat,
    );
    assert.equal(compass.dataset.seat, String(seat));
    if (seat === 0) {
      const shift = animations.at(-1);
      assert.equal(shift.target.dataset.tile, "9p");
      assert.equal(shift.target.parentNode, hand);
      assert.equal(
        shift.frames[0].transform,
        "translate(35px, 0px) scale(1, 1)",
      );
      shift.onfinish();
      assert.equal(timers.size, 0);
    }
    assert.equal(
      flight.target.parentNode.className,
      "mahjong-river seat-" + seat,
    );
    assert.equal(
      flight.frames[0].transform,
      seat === 2
        ? "translate(-70px, -84px) scale(2, 2)"
        : "translate(70px, 84px) scale(2, 2)",
    );
    assert.equal(flight.frames[1].transform, "none");
    assert.equal(timers.size, 0, "Wait for landing before the next decision");
    controller.pause();
    assert.equal(flight.state, "paused");
    controller.resume();
    controller.refresh();
    assert.equal(flight.state, "running");
    assert(stage.contains(flight.target));
    if (seat !== 3) {
      flight.onfinish();
      assert.equal(timers.size, 1);
      assert(!("flying" in flight.target.dataset));
    }
  }
  controller.dispose();
  assert.equal(animations.at(-1).state, "cancelled");
  animations.at(-1).onfinish();
  assert.equal(timers.size, 0);
  assert(workers[3].terminated);
  const mount = () =>
    games.entry.create({
      container: rootEl,
      signal: new AbortController().signal,
    });
  let bloodUI = mount();
  async function openBlood() {
    all(rootEl, "game-level-picker-action")
      .find((n) => visit(n, "sichuan"))
      .onclick();
    await tick();
    const worker = workers.at(-1);
    assert.equal(worker.sent.mode, "sichuan");
    const { Table, choose } = games.sichuanEngine(games.hongzhongEngine());
    const table = new Table(worker.sent.seed, worker.sent.salt);
    worker.emit({ view: table.view(), actions: table.options[0] });
    return { worker, table, choose };
  }
  const currentHand = () => all(rootEl, "mahjong-hand")[0].children;
  const tray = () => all(rootEl, "mahjong-actions")[0];
  let blood = await openBlood();
  const triple = blood.table.options[0][0].event.tiles;
  for (const id of triple.slice(0, 2)) {
    currentHand()
      .find(
        (n) => n.dataset.tile === id && n.attributes["aria-pressed"] !== "true",
      )
      .onclick();
  }
  assert(tray().firstChild.disabled);
  bloodUI.dispose();
  bloodUI = mount();
  blood = await openBlood();
  assert.equal(
    currentHand().filter((n) => n.attributes["aria-pressed"] === "true").length,
    2,
  );
  currentHand()
    .find(
      (n) =>
        n.dataset.tile === triple[2] && n.attributes["aria-pressed"] !== "true",
    )
    .onclick();
  assert(!tray().firstChild.disabled);
  tray().firstChild.onclick();
  const exchangeCode = blood.worker.sent.code;
  const four = blood.table.options.map((_, s) =>
    s === 0 ? exchangeCode : blood.choose(blood.table.decision(s)),
  );
  blood.table.step(four);
  blood.worker.emit({
    view: blood.table.view(),
    actions: blood.table.options[0],
    move: four,
  });
  assert.equal(save().tables.sichuan.exchange, undefined);
  assert.equal(tray().children.length, 3);
  tray().children[2].onclick();
  assert.equal(blood.worker.sent.code, 302);
  bloodUI.dispose();
  games.mahjongRules.resources = async () => ({
    "worker.mjs": new ArrayBuffer(1),
  });
  const hangUI = mount();
  const hangCard = all(rootEl, "game-level-picker-action").find((n) =>
    visit(n, "hangzhou"),
  );
  assert.equal(all(hangCard, "mahjong-god").length, 1);
  hangCard.onclick();
  await tick();
  const worker = workers.at(-1);
  assert.equal(worker.sent.mode, "hangzhou");
  worker.emit({
    view: { ...fullView, dealer: 3, catchSeat: 2 },
    actions: reply.actions,
  });
  assert(visit(rootEl, "r2600"));
  assert(all(rootEl, "mahjong-hand").some((n) => all(n, "mahjong-god").length));
  worker.emit({
    view: {
      ...fullView,
      dealer: 3,
      ended: true,
      result: {
        type: "hora",
        seat: 3,
        factors: [["baotou", 2]],
        fan: 2,
        delta: [-16, -16, -16, 48],
      },
    },
    actions: [],
  });
  assert(
    all(rootEl, "mahjong-settlement").some((n) =>
      n.textContent.includes("baotou ×2"),
    ),
  );
  assert.equal(all(rootEl, "mahjong-ledger")[0].children.length, 5);
  hangUI.dispose();
}
