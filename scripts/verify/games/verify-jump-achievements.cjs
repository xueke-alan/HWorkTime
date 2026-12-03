"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const id = "game-jump";
const tiers = ["bronze", "silver", "gold"];
const targets = [100, 300, 600];
const copy = (value) => JSON.parse(JSON.stringify(value));

function setup() {
  const f = fixture();
  const { app, window, document, context, Node } = f;
  const run = (file) =>
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
      filename: file,
    });
  let now = 0,
    registration,
    start,
    restart,
    rejectWrite = false;
  const values = new Map();
  window.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, text) {
      if (rejectWrite) throw Error("Storage full");
      values.set(key, String(text));
    },
    removeItem: (key) => values.delete(key),
  };
  window.navigator = {};
  window.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  Object.assign(context, {
    performance: { now: () => now },
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
  });
  const drawing = new Proxy(
    {},
    {
      get: () => () => ({ addColorStop() {} }),
    },
  );
  document.createElement = (tag) => {
    const node = new Node(tag);
    node.rect.width = 0;
    node.getContext = () => drawing;
    return node;
  };
  app.services = {};
  app.games = {
    register: (value) => (registration = value),
    createIcon: () => document.createElement("svg"),
    paintCounter: (node, value) => (node.textContent = String(value)),
    setIcon() {},
    createPauseCover() {
      const paint = () => {};
      paint.reset = () => {};
      return paint;
    },
    createRestartPrompt(options) {
      restart = options.onConfirm;
      return { open() {} };
    },
  };
  app.ui.native = { createElement: document.createElement, setGroup() {} };
  app.ui.mountSessionCover = (host, game, signal, callback) => {
    start = callback;
    return { display() {}, focus() {} };
  };
  app.i18n.t = (key, params) => params?.trophy ?? key;
  run("assets/js/services/game-archive.js");
  run("assets/js/games/jump-rules.js");
  run("assets/js/games/jump.js");
  const archive = app.services.gameArchive;
  const key = archive.keys[id];
  const rules = app.games.jumpRules;
  const originalJump = rules.jump;
  let current;
  rules.create = (
    (create) => () =>
      (current = create(() => 0.5))
  )(rules.create);
  rules.jump = (state, duration) => {
    const result = originalJump(state, duration, () => 0.5);
    current = result.state;
    return result;
  };
  return {
    archive,
    key,
    values,
    rules,
    reject: (value) => (rejectWrite = value),
    status: () =>
      copy(archive.achievements(id).map((trophy) => trophy.unlocked)),
    open() {
      const abort = new AbortController();
      const container = document.createElement("div");
      const game = registration.create({ container, signal: abort.signal });
      const stage = container.querySelector(".jump-stage");
      const notice = container.querySelector(".jump-achievement");
      const tick = (ms) => {
        now += ms;
        const callbacks = [...f.frames.values()];
        f.frames.clear();
        callbacks.forEach((callback) => callback(now));
      };
      return {
        start: () => start(),
        restart: () => restart(),
        notice: () => notice.textContent,
        jump(offset = 0) {
          const target = current.platforms.at(-1);
          const hold =
            (Math.hypot(
              target.x - current.position.x,
              target.z - current.position.z,
            ) +
              offset -
              40) /
            0.32;
          stage.dispatchEvent({ type: "keydown", code: "Space" });
          now += Math.max(0, hold);
          stage.dispatchEvent({ type: "keyup", code: "Space" });
          tick(0);
          tick(800);
          return current.score;
        },
        expire: () => f.advance(4200),
        close() {
          abort.abort();
          game.dispose();
          assert.equal(f.timers.size, 0);
          assert.equal(f.frames.size, 0);
        },
      };
    },
  };
}

async function verify() {
  const f = setup();
  for (const [index, target] of targets.entries()) {
    f.values.set(f.key, String(target - 1));
    assert.deepEqual(
      f.status(),
      tiers.map((_, i) => i < index),
    );
    assert.deepEqual(copy(f.archive.session().setItem(f.key, String(target))), [
      tiers[index],
    ]);
    assert.deepEqual(
      f.status(),
      tiers.map((_, i) => i <= index),
    );
    assert.deepEqual(copy(f.archive.session().setItem(f.key, "0")), []);
    assert.equal(
      f.values.get(f.key),
      String(target),
      "Stale saves preserve trophies",
    );
    assert.equal(f.archive.validate(f.archive.snapshot()).games[id], target);
  }
  const backup = f.archive.snapshot();
  f.values.clear();
  await f.archive.replace(backup, async () => ({ persisted: true }));
  assert.deepEqual(f.status(), [true, true, true]);
  const old = f.open();
  assert.equal(
    old.notice(),
    "",
    "Historical records do not repeat notifications",
  );
  old.close();

  const live = setup();
  const game = live.open();
  game.start();
  let score = 0;
  for (const [index, target] of targets.entries()) {
    while (score < target) score = game.jump();
    assert.equal(score, target);
    assert.deepEqual(
      live.status(),
      tiers.map((_, i) => i <= index),
    );
    assert.ok(game.notice().includes(tiers[index]));
    game.expire();
    assert.equal(game.notice(), "");
  }
  game.jump(200);
  assert.equal(live.values.get(live.key), "600", "A miss preserves the record");
  game.restart();
  assert.deepEqual(live.status(), [true, true, true]);
  game.close();

  const retry = setup();
  const retryGame = retry.open();
  retryGame.start();
  for (let i = 0; i < 11; i++) retryGame.jump();
  assert.equal(retry.values.get(retry.key), "90");
  retry.reject(true);
  retryGame.jump();
  assert.equal(retryGame.notice(), "");
  assert.deepEqual(retry.status(), [false, false, false]);
  retry.reject(false);
  retryGame.restart();
  assert.equal(retry.values.get(retry.key), "100");
  assert.deepEqual(retry.status(), [true, false, false]);
  retryGame.close();

  for (const language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    const app = { data: { locales: {} } };
    for (const lang of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"])
      app.data.locales[lang] = {};
    vm.runInNewContext(
      fs.readFileSync(path.join(root, "assets/js/locales/jump.js"), "utf8"),
      { WorkTimeApp: app },
    );
    assert.ok(
      app.data.locales[language]["games.jump.trophy"].includes("{score}"),
    );
  }
  console.log(
    "Jump trophies: boundaries, real center streaks, live notices, legacy best, stale writes, retries, restart, disposal and backup round trips passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
