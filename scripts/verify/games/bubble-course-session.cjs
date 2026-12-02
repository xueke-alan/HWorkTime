"use strict";
// Exercise the registered factory in Node. Views record their inputs and the
// frame clock advances on demand, including idle frames for prismatic ammo.
const assert = require("node:assert/strict");
module.exports = function verifyCourseSession(app, context, solutions) {
  const noop = () => {};
  const key = app.services.gameArchive.keys["game-bubble-shooter"];
  const saved = new Map([[key, JSON.stringify({ version: 1, best: 731 })]]);
  const storage = {
    getItem: (k) => saved.get(k) ?? null,
    setItem: (k, v) => saved.set(k, v),
    removeItem: (k) => saved.delete(k),
  };
  const archive = app.services.gameArchive;
  app.services.gameArchive = { ...archive, ...archive.create(() => storage) };
  const pen = new Proxy(
    { createRadialGradient: () => ({ addColorStop: noop }) },
    {
      get: (target, name) => target[name] ?? noop,
    },
  );
  let elements = [],
    cover,
    activate,
    confirm,
    frames = new Map(),
    serial = 0,
    time = 0;
  function element() {
    const el = {
      children: [],
      events: {},
      dataset: {},
      clientWidth: 320,
      clientHeight: 382,
      append(child) {
        this.children.push(child);
      },
      replaceChildren() {
        this.children = [];
      },
      addEventListener(name, fn) {
        this.events[name] = fn;
      },
      setAttribute: noop,
      getContext: () => pen,
      focus: noop,
      remove: noop,
    };
    elements.push(el);
    return el;
  }
  app.ui = {
    native: { createElement: element },
    mountSessionCover(host, game, signal, fn) {
      activate = fn;
      return {
        display(value) {
          cover = value;
        },
      };
    },
  };
  app.i18n = {
    t: (key, params = {}) =>
      (app.data.locales["zh-CN"][key] ?? key).replace(
        /\{(\w+)\}/g,
        (_, k) => params[k],
      ),
  };
  Object.assign(app.games, {
    createPauseCover: () => Object.assign(noop, { reset: noop }),
    createRestartPrompt(opts) {
      confirm = opts.onConfirm;
      return { open: opts.onOpen };
    },
    createHelp: () => ({ refresh: noop }),
    setIcon: (el, icon) => {
      el.icon = icon;
    },
    paintCounter: (el, value) => {
      el.value = value;
    },
    paintLevelCard: (el, options) => {
      el.disabled = options.locked;
      el.card = options;
    },
    createLevelPage: () => ({
      page: element(),
      header: element(),
      entries: element(),
      categories: element(),
      refresh: noop,
      setReturn: noop,
      selectCategory: noop,
    }),
  });
  Object.assign(context, {
    window: element(),
    document: element(),
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame(fn) {
      frames.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  });
  const mount = () => {
    elements = [];
    return app.games
      .get("game-bubble-shooter")
      .create({ container: element(), signal: { aborted: false } });
  };
  const findClass = (name) => elements.find((el) => el.className === name);
  const click = (el) => {
    assert.ok(el && !el.disabled);
    el.events.click();
  };
  const boardKey = (key) =>
    findClass("bubble-board").events.keydown({ key, preventDefault: noop });
  function advance(milliseconds) {
    for (let elapsed = 0; elapsed < milliseconds; elapsed += 40) {
      time += 40;
      for (const [id, fn] of [...frames]) {
        frames.delete(id);
        fn(time);
      }
    }
  }
  let game = mount();
  const records = () => JSON.parse(saved.get(key));
  const grid = () => findClass("game-level-grid bubble-course-grid");
  const endless = () =>
    elements.find(
      (el) =>
        el.textContent === app.i18n.t("games.bubble.endlessLocked") ||
        el.textContent === app.i18n.t("games.bubble.endless"),
    );
  assert.equal(grid().children.length, 20);
  assert.equal(endless().disabled, true);
  assert.equal(grid().children[1].disabled, true);
  click(grid().children[0]);
  for (const [i, path] of solutions.entries()) {
    assert.equal(records().campaign.number, i + 1);
    let previous = 0;
    for (const [degrees, swap] of path) {
      if (swap) {
        boardKey("x");
        advance(360);
      }
      for (let j = 0; j < Math.abs(degrees - previous); j += 2)
        boardKey(degrees > previous ? "ArrowRight" : "ArrowLeft");
      previous = degrees;
      boardKey(" ");
      advance(3000);
    }
    assert.equal(records().campaign.completed, i + 1);
    assert.equal(cover.title, app.i18n.t("games.bubble.won", { n: i + 1 }));
    assert.equal(records().best, 731);
    if (i === 18) {
      click(elements.find((el) => el.icon === "apps"));
      assert.equal(endless().disabled, true);
      assert.equal(grid().children[19].disabled, false);
      click(grid().children[19]);
    } else {
      if (i === 19)
        assert.equal(
          cover.actions[0].label,
          app.i18n.t("games.bubble.enterEndless"),
        );
      activate();
    }
  }
  const stats = () => findClass("bubble-stats").children;
  assert.equal(stats()[1].children[1].value, 731);
  assert.equal(stats()[2].children[1].value, 1);
  assert.equal(
    findClass("bubble-course-title").textContent,
    app.i18n.t("games.bubble.endless"),
  );
  game.dispose();
  game = mount();
  assert.equal(endless().disabled, false);
  assert.ok(grid().children.every((el) => el.card.complete));
  click(grid().children[19]);
  const initial = records().campaign;
  for (
    let i = 0;
    i < 100 && cover.title !== app.i18n.t("games.bubble.lost");
    i++
  ) {
    boardKey(" ");
    advance(2500);
  }
  assert.equal(cover.title, app.i18n.t("games.bubble.lost"));
  activate();
  assert.deepEqual(records().campaign, initial);
  assert.equal(stats()[1].children[1].value, 0);
  click(elements.find((el) => el.icon === "restart-alt"));
  confirm();
  click(elements.find((el) => el.icon === "apps"));
  const rules = app.games.bubbleShooterRules;
  const create = rules.create;
  // A one-color endless draw gives a repeatable win through the real entry point.
  rules.create = (level, points) => create(level, points, () => 0);
  click(endless());
  assert.equal(stats()[1].children[1].value, 731);
  for (let i = 1; i <= 2; i++) {
    boardKey(" ");
    advance(2500);
    assert.equal(cover.title, app.i18n.t("games.bubble.won", { n: i }));
    activate();
  }
  assert.ok(records().best > 731);
  assert.equal(stats()[0].children[1].value, records().best);
  assert.deepEqual(records().campaign, initial);
  rules.create = create;
  game.dispose();
  assert.equal(frames.size, 0);
};
