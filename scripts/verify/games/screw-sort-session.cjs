"use strict";
// Drive the registered session with a Node clock and lightweight view doubles.
const assert = require("node:assert/strict");
module.exports = async function verifySession(app, context, load, solutions) {
  const id = "game-screw-sort",
    archive = app.services.gameArchive;
  const saved = new Map(),
    key = archive.keys[id];
  app.services.gameArchive = {
    ...archive,
    ...archive.create(() => ({
      getItem: (k) => saved.get(k) ?? null,
      setItem: (k, v) => saved.set(k, v),
    })),
  };
  const noop = () => {};
  const animations = [];
  const heldFlights = [];
  let holdFlight = false,
    holdUnlock = false;
  let now = 0,
    tick,
    result,
    registered,
    returnToGame,
    restart,
    root;
  const turns = () => new Promise((resolve) => setImmediate(resolve));
  // Only the selectors used by this view are needed here.
  class Element {
    constructor(tag) {
      this.className = "";
      this.tag = tag;
      this.children = [];
      this.clientLeft = this.clientTop = 0;
      this.dataset = {};
      this.events = {};
      this.style = { setProperty: noop };
      this.classList = { add: noop, toggle: noop };
    }
    append(child) {
      this.children.push(child);
      child.parent = this;
    }
    remove() {
      this.parent.children = this.parent.children.filter((el) => el !== this);
    }
    replaceChildren() {
      this.children = [];
    }
    addEventListener(key, fn) {
      this.events[key] = fn;
    }
    setAttribute(k, v) {
      this[k] = v;
    }
    removeAttribute(k) {
      delete this[k];
    }
    get parentElement() {
      return this.parent;
    }
    getBoundingClientRect() {
      return {
        left:
          this.className === "screw-box"
            ? this.parent.children.indexOf(this) * 96
            : 0,
        top: 0,
        bottom: this.className === "screw-stage" ? 210 : 26,
        width: 26,
        height: 26,
      };
    }
    focus() {
      context.document.activeElement = this;
    }
    contains(el) {
      return el === this || this.children.some((c) => c.contains(el));
    }
    all() {
      return this.children.flatMap((c) => [c, ...c.all()]);
    }
    querySelectorAll(selector) {
      return this.all().filter((el) =>
        selector === "button[data-screw]"
          ? el.tag === "button" && el.dataset.screw !== undefined
          : el.className === selector.slice(1),
      );
    }
    querySelector(selector) {
      const [first, ...rest] = selector.split(" ");
      const el = this.all().find((c) => {
        if (first[0] === ".")
          return c.className.split(" ").includes(first.slice(1));
        if (first === "button:enabled")
          return c.tag === "button" && !c.disabled;
        const match = first.match(/^\[data-(\w+)="(\d+)"\]$/);
        return (
          match &&
          c.dataset[match[1]] !== undefined &&
          String(c.dataset[match[1]]) === match[2]
        );
      });
      return rest.length ? el?.querySelector(rest.join(" ")) : el;
    }
    closest() {
      return this;
    }
  }
  app.ui = {
    native: { createElement: (tag) => new Element(tag) },
    animationCompat: {
      animate: (el, frames) => {
        animations.push({ el, frames });
        if (
          (holdFlight && el.className === "screw-flight") ||
          (holdUnlock && el.className === "screw-shackle")
        ) {
          let cancel;
          const finished = new Promise((resolve) => {
            cancel = resolve;
          });
          if (el.className === "screw-flight") heldFlights.push(cancel);
          return { finished, cancel };
        }
        return { finished: Promise.resolve(), cancel: noop };
      },
    },
    mountGameResult: () => ({
      update: (r) => {
        result = r;
      },
      focus: noop,
    }),
  };
  Object.assign(app.games, {
    register: (entry) => {
      registered = entry;
    },
    levelRanges: (count) =>
      Array.from({ length: Math.ceil(count / 10) }, (_, id) => ({
        id,
        label: String(id),
      })),
    createLevelPicker: (options) => {
      const picker =
        require("../../lib/level-picker-view-double.cjs").pickerDouble(
          options,
          (tag) => new Element(tag),
          (text) => Object.assign(new Element("#text"), { nodeValue: text }),
        );
      root.grid = picker.grid;
      const update = picker.update;
      picker.update = (next) => {
        update(next);
        root.selectedRange = picker.data.selectedCategoryId;
        returnToGame = picker.data.onReturn;
      };
      return picker;
    },
    createHelp: () => ({ refresh: noop }),
    createRestartPrompt: (o) => {
      restart = o.onConfirm;
      return { open: noop, isOpen: () => false };
    },
  });
  const dictionary = app.data.locales?.["zh-CN"] ?? {};
  app.i18n = { t: (k) => dictionary[k] ?? k };
  Object.assign(context, {
    getComputedStyle: (el) => ({ transform: el.style.transform || "none" }),
    DOMMatrix: class {
      constructor(value) {
        const angle = Number(value.slice(7, -4));
        this.a = Math.cos(angle);
        this.b = Math.sin(angle);
      }
    },
    performance: { now: () => now },
    setInterval: (fn) => {
      tick = fn;
      return 1;
    },
    clearInterval: () => {
      tick = null;
    },
    window: new Element("window"),
    document: Object.assign(new Element("document"), {
      createElementNS: (ns, tag) =>
        Object.assign(new Element(tag), { namespaceURI: ns }),
      hasFocus: () => true,
      body: new Element("body"),
    }),
  });
  load("assets/js/games/screw-sort.js");
  const record = () => JSON.parse(saved.get(key));
  const mount = () => {
    root = new Element("root");
    return registered.create({
      container: root,
      signal: new AbortController().signal,
    });
  };
  const get = (cls) => root.querySelector("." + cls);
  function checkRack(level, state) {
    const cases = get("screw-case-line").children;
    const active = state.boxes
      .filter(Boolean)
      .sort((a, b) => a.queueIndex - b.queueIndex);
    const preview = level.queue[state.next];
    assert.equal(cases.length, active.length + Number(!!preview));
    function checkPin(hole, color) {
      const head = hole.querySelector(".screw-head");
      assert.equal(head?.dataset.color, color);
      if (color) assert.equal(head.tag, "span");
    }
    active.forEach((box, i) => {
      const el = cases[i];
      assert.equal(el.dataset.queue, box.queueIndex);
      assert.equal(el.dataset.color, box.color);
      assert.ok(!el.querySelector(".screw-case-lock"));
      const sockets = el.querySelector(".screw-sockets").children;
      assert.equal(sockets.length, 3);
      sockets.forEach((hole, j) =>
        checkPin(hole, j < box.count ? box.color : undefined),
      );
    });
    if (preview) {
      assert.equal(cases.at(-1).dataset.color, preview);
      assert.ok(cases.at(-1).querySelector(".screw-case-lock"));
    }
    assert.equal(get("screw-tray").children.length, 5);
    get("screw-tray").children.forEach((hole, i) =>
      checkPin(hole, state.tray[i]),
    );
    assert.ok(
      !get("screw-rack")
        .all()
        .some((el) => ["small", "b"].includes(el.tag)),
    );
  }
  const take = (i) => {
    const board = get("screw-board"),
      head = board.querySelector('[data-screw="' + i + '"]');
    assert.ok(head && !head.disabled);
    board.events.click({ target: head });
  };
  let session = mount();
  assert.equal(root.grid.children.length, 100);
  function checkUnlocked(count) {
    root.grid.children.forEach((card, i) =>
      assert.equal(card.disabled, i >= count),
    );
  }
  checkUnlocked(1);
  root.grid.children[1].events.click();
  assert.equal(get("screw-play").hidden, true);
  root.grid.children[0].events.click();
  const side = get("screw-side"),
    court = get("screw-court");
  for (const name of [
    "screw-header",
    "screw-timer",
    "screw-controls",
    "screw-hint",
    "screw-cover",
  ])
    assert.ok(side.contains(get(name)), name + " belongs to the right column");
  assert.equal(get("screw-timer").tag, "dl");
  assert.equal(get("screw-controls").hidden, false);
  assert.ok(get("screw-cover").hidden);
  assert.deepEqual(court.children.slice(0, 2), [
    get("screw-stage"),
    get("screw-rack"),
  ]);
  now += 2500;
  take(solutions.first[0]);
  const spin = animations.find((a) => a.el.className === "screw-flight-head");
  assert.match(
    spin.frames.at(-1).transform,
    /translateY\(-70%\).*rotate\(-540deg\)/,
  );
  assert.ok(
    animations.some(
      (a) =>
        a.el.className === "screw-thread" &&
        a.frames[0].transform === "scaleY(0)",
    ),
  );
  assert.ok(
    !animations.some(
      (a) => a.el.dataset.board === 0 || a.el.className === "screw-flight",
    ),
  );
  // Undo during extraction. Neither the piece nor the screw should then fly.
  get("screw-controls").children[0].events.click();
  await turns();
  assert.deepEqual(record().drafts.first, { path: [], elapsed: 2500 });
  assert.ok(!get("screw-flight"));
  assert.ok(
    !animations.some(
      (a) => a.el.dataset.board === 0 || a.el.className === "screw-flight",
    ),
  );
  assert.equal(
    get("screw-board").querySelector('[data-board="0"]').style.transform,
    undefined,
  );
  // Both pins on the same piece can spin and fly together. A second touch on
  // the same head must not reserve a second socket. Finish flights in reverse.
  holdFlight = true;
  const burst = solutions.first.slice(0, 2);
  const board = get("screw-board");
  for (const id of burst) {
    const target = board.querySelector('[data-screw="' + id + '"]');
    assert.ok(!target.disabled);
    const touch = { target, pointerType: "touch", button: 0 };
    board.events.pointerup(touch);
    board.events.pointerup(touch);
    board.events.click(touch);
  }
  assert.deepEqual(record().drafts.first.path, burst);
  assert.equal(court.querySelectorAll(".screw-flight").length, 2);
  await turns();
  assert.equal(heldFlights.length, 2);
  heldFlights.pop()();
  await turns();
  assert.equal(court.querySelectorAll(".screw-flight").length, 2);
  heldFlights.pop()();
  await turns();
  assert.equal(court.querySelectorAll(".screw-flight").length, 0);
  checkRack(
    app.data.screwSort[0],
    app.games.screwSortRules.replay(app.data.screwSort[0], burst),
  );
  get("screw-controls").children[0].events.click();
  get("screw-controls").children[0].events.click();
  holdFlight = true;
  take(solutions.first[0]);
  await turns();
  const swinging = animations.findLast((a) => a.el.dataset.board === 0);
  assert.ok(swinging && swinging.frames.at(-1).transform.startsWith("rotate("));
  assert.ok(animations.some((a) => a.el.className === "screw-flight"));
  session.pause();
  await turns();
  assert.ok(!get("screw-flight"));
  holdFlight = false;
  const clock = record().drafts.first.elapsed;
  now += 120000;
  tick();
  session.resume();
  now += 1250;
  session.dispose();
  assert.equal(tick, null);
  assert.deepEqual(record().drafts.first, {
    path: [solutions.first[0]],
    elapsed: clock + 1250,
  });
  session = mount();
  assert.equal(get("screw-play").hidden, false);
  get("screw-panel-tools").children[0].events.click();
  now += 9000;
  returnToGame();
  assert.equal(record().drafts.first.elapsed, clock + 1250);
  for (const i of solutions.first.slice(1)) take(i);
  await turns();
  assert.deepEqual(record().completed.first, solutions.first);
  assert.ok(get("screw-controls").hidden && get("screw-hint").hidden);
  assert.equal(get("screw-cover").hidden, false);
  assert.equal(result.detail, undefined);
  assert.equal(result.actions[0].id, "continue");
  checkRack(
    app.data.screwSort[0],
    app.games.screwSortRules.replay(app.data.screwSort[0], solutions.first),
  );
  assert.ok(
    animations.some(
      (a) =>
        a.el.className === "screw-plank" &&
        a.frames.at(-1).transform.startsWith("translateY(214px) rotate("),
    ),
  );
  result.actions.find((action) => action.id === "continue").run();
  const second = app.data.screwSort[1].id;
  assert.equal(get("screw-controls").hidden, false);
  assert.equal(record().current, second);
  take(solutions[second][0]);
  restart();
  await turns();
  assert.deepEqual(record().drafts[second], { path: [], elapsed: 0 });
  get("screw-panel-tools").children[0].events.click();
  checkUnlocked(2);
  session.dispose();
  const levels = app.data.screwSort;
  const boundary = levels[49];
  // A pre-lock save can have a later win and an active draft beyond a gap.
  const older = record();
  older.current = boundary.id;
  older.drafts[boundary.id] = {
    path: solutions[boundary.id].slice(0, 1),
    elapsed: 4200,
  };
  older.completed[levels[10].id] = solutions[levels[10].id];
  saved.set(key, JSON.stringify(older));
  session = mount();
  checkUnlocked(2);
  assert.ok(get("screw-play").hidden);
  root.grid.children[49].events.click();
  assert.ok(get("screw-play").hidden);
  root.grid.children[1].events.click();
  session.dispose();
  assert.deepEqual(record().drafts[boundary.id], older.drafts[boundary.id]);
  function completeThrough(count) {
    const progress = record();
    progress.current = null;
    for (const l of levels.slice(0, count))
      progress.completed[l.id] = solutions[l.id];
    saved.set(key, JSON.stringify(progress));
  }
  completeThrough(49);
  session = mount();
  checkUnlocked(50);
  assert.equal(root.selectedRange, 4);
  root.grid.children[49].events.click();
  assert.deepEqual(record().drafts[boundary.id], older.drafts[boundary.id]);
  for (const pin of solutions[boundary.id].slice(1)) {
    take(pin);
    await turns();
  }
  result.actions.find((action) => action.id === "continue").run();
  const thirdBox = app.data.screwSort[50];
  assert.equal(record().current, thirdBox.id);
  checkRack(thirdBox, app.games.screwSortRules.create(thirdBox));
  get("screw-panel-tools").children[0].events.click();
  assert.equal(root.selectedRange, 5);
  checkUnlocked(51);
  session.dispose();
  completeThrough(99);
  session = mount();
  checkUnlocked(100);
  // Interrupt the first box unlock and finish the final level.
  const level = app.data.screwSort.at(-1),
    rules = app.games.screwSortRules;
  root.grid.children.at(-1).events.click();
  let model = rules.create(level),
    interrupted = false;
  checkRack(level, model);
  for (const id of solutions[level.id]) {
    const events = rules.move(level, model, id);
    holdUnlock =
      !interrupted && events.some((e) => e.type === "box" && e.color);
    take(id);
    await turns();
    if (holdUnlock) {
      const next = solutions[level.id][model.path.length];
      take(next);
      assert.deepEqual(record().drafts[level.id].path, [...model.path, next]);
      get("screw-controls").children[0].events.click();
      await turns();
      checkRack(level, model);
      assert.equal(root.querySelectorAll(".screw-flight").length, 0);
      get("screw-controls").children[0].events.click();
      await turns();
      checkRack(level, rules.undo(level, model));
      holdUnlock = false;
      interrupted = true;
      take(id);
      await turns();
    }
    checkRack(level, model);
  }
  assert.ok(interrupted);
  assert.ok(get("screw-panel-tools").children[0].hidden);
  result.actions.find((action) => action.id === "continue").run();
  assert.ok(get("screw-play").hidden);
  checkUnlocked(100);
  assert.ok(
    animations.some(
      (a) =>
        a.el.className === "screw-box" &&
        /^translateX\(96px\)/.test(a.frames[0].transform),
    ),
  );
  assert.ok(
    animations.some(
      (a) =>
        a.el.className === "screw-box" &&
        a.frames[0].opacity === 0 &&
        a.el.querySelector(".screw-case-lock"),
    ),
  );
  session.dispose();
};
