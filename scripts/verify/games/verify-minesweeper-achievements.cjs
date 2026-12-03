"use strict";
// Runs the real game, clock, rules and archive entirely in Node; no browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const id = "game-minesweeper";
const tiers = ["bronze", "silver", "gold"];
const copy = (value) => JSON.parse(JSON.stringify(value));
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--site") ? "_site" : ".",
);
function setup() {
  const { app, context, document, window, Node } = fixture();
  const run = (file) =>
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
      filename: file,
    });
  class Element extends Node {
    set id(value) {
      this.setAttribute("id", value);
    }
    get id() {
      return this.getAttribute("id");
    }
    replaceChildren(...children) {
      for (const child of [...this.children]) child.remove();
      this.append(...children);
    }
  }
  let now = 0,
    registration,
    failWrites = false;
  const values = new Map();
  Object.assign(window, {
    navigator: {},
    getComputedStyle: () => ({ paddingTop: "0", paddingBottom: "0" }),
    setInterval: () => 1,
    clearInterval() {},
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem(key, value) {
        if (failWrites) throw Error("Storage full");
        values.set(key, value);
      },
      removeItem: (key) => values.delete(key),
    },
  });
  context.performance = { now: () => now };
  document.hidden = false;
  document.createElement = (tag) => new Element(tag);
  app.services = {};
  app.games = {
    register: (entry) => (registration = entry),
    createIcon: () => new Element("svg"),
    createSelect: () => ({
      trigger: new Element("button"),
      sync() {},
      close() {},
    }),
    createPauseCover: () => Object.assign(() => {}, { reset() {} }),
    createRestartCover: () => () => {},
    createCelebration: () => ({ play() {}, stop() {}, dispose() {} }),
    setIcon() {},
    paintCounter() {},
  };
  app.ui.native = { createElement: document.createElement };
  app.ui.mountGameResult = () => ({ update() {} });
  run("assets/js/games/minesweeper-rules.js");
  run("assets/js/services/game-archive.js");
  run("assets/js/games/minesweeper.js");
  const archive = app.services.gameArchive;
  const key = archive.keys[id];
  const read = () => JSON.parse(values.get(key));
  return {
    app,
    archive,
    read,
    seed: (data) => values.set(key, JSON.stringify(data)),
    reject: (value) => (failWrites = value),
    time: (value) => (now = value),
    open(level = "hard", change = true) {
      const container = new Element("div");
      const abort = new AbortController();
      const lifecycle = registration.create({
        container,
        signal: abort.signal,
      });
      const board = container.querySelector(".mine-board");
      const click = (action) =>
        container
          .querySelectorAll("button")
          .find((button) => button.dataset.mineAction === action)
          .dispatchEvent({ type: "click" });
      if (change) {
        const select = container.querySelector("select");
        select.value = level;
        select.dispatchEvent({ type: "change" });
      }
      const reveal = (index) => {
        const cell = container.querySelectorAll(".mine-cell")[index];
        board.dispatchEvent({ type: "click", target: { closest: () => cell } });
      };
      return {
        lifecycle,
        click,
        reveal,
        notice: () =>
          container.querySelector(".mine-trophy-notice").textContent,
        start: () => reveal(0),
        finish() {
          const state = read().state;
          state.mines.forEach((mine, index) => {
            if (!mine) reveal(index);
          });
        },
        hidden() {
          document.hidden = true;
          document.dispatchEvent({ type: "visibilitychange" });
          document.hidden = false;
          document.dispatchEvent({ type: "visibilitychange" });
        },
        pagehide: () => window.dispatchEvent({ type: "pagehide" }),
        close() {
          abort.abort();
          lifecycle.dispose();
        },
      };
    },
  };
}
async function verify() {
  for (const [duration, expected] of [
    [300000.01, []],
    [300000, tiers.slice(0, 1)],
    [180000.01, tiers.slice(0, 1)],
    [180000, tiers.slice(0, 2)],
    [120000.01, tiers.slice(0, 2)],
    [120000, tiers],
  ]) {
    const f = setup(),
      game = f.open();
    game.start();
    f.time(duration);
    game.finish();
    assert.equal(f.read().state.status, "won");
    assert.deepEqual(
      f.read().achievements,
      expected,
      `exact time boundary ${duration}`,
    );
    assert.deepEqual(
      copy(
        f.archive
          .achievements(id)
          .filter((t) => t.unlocked)
          .map((t) => t.tier),
      ),
      expected,
    );
    game.close();
  }
  for (const level of ["easy", "medium"]) {
    const f = setup(),
      game = f.open(level);
    game.start();
    f.time(1000);
    game.finish();
    assert.deepEqual(f.read().achievements, [], "only Expert qualifies");
    game.close();
  }
  {
    const f = setup(),
      game = f.open();
    game.start();
    f.time(1000);
    game.reveal(f.read().state.mines.findIndex(Boolean));
    assert.equal(f.read().state.status, "lost");
    assert.deepEqual(f.read().achievements, [], "losses never award trophies");
    for (const value of [-1, Infinity, NaN, "120000"])
      assert.deepEqual(
        copy(f.archive.earnedAchievements(id, [value])),
        [],
        "invalid duration",
      );
    game.close();
  }
  for (const interruption of [
    "pause",
    "suspend",
    "hidden",
    "pagehide",
    "confirmation",
    "reload",
  ]) {
    const f = setup();
    let game = f.open();
    game.start();
    f.time(1000);
    if (interruption === "pause") {
      game.click("pause");
      game.click("resume");
    }
    if (interruption === "suspend") {
      game.lifecycle.pause();
      game.lifecycle.resume();
    }
    if (interruption === "hidden") game.hidden();
    if (interruption === "pagehide") game.pagehide();
    if (interruption === "confirmation") {
      game.click("restart");
      game.click("cancel");
    }
    if (interruption === "reload") {
      game.close();
      game = f.open("hard", false);
    }
    game.finish();
    assert.equal(f.read().state.status, "won");
    assert.equal(f.read().stats.hard.wins, 1);
    assert.deepEqual(
      f.read().achievements,
      [],
      interruption + " excludes trophies",
    );
    assert.match(game.notice(), /trophyExcluded/);
    game.click("restart");
    game.click("confirm");
    game.start();
    f.time(2000);
    game.finish();
    assert.deepEqual(
      f.read().achievements,
      tiers,
      "new round restores eligibility",
    );
    game.close();
  }
  {
    const f = setup(),
      game = f.open();
    game.start();
    f.time(120000);
    f.reject(true);
    game.finish();
    assert.deepEqual(copy(f.archive.achievements(id).map((t) => t.unlocked)), [
      false,
      false,
      false,
    ]);
    f.reject(false);
    game.click("restart");
    game.click("confirm");
    assert.deepEqual(
      f.read().achievements,
      tiers,
      "failed writes retry after restart",
    );
    const backup = f.archive.snapshot();
    assert.deepEqual(
      copy(f.archive.validate(backup).games[id].achievements),
      tiers,
    );
    const restored = setup();
    await restored.archive.replace(backup, async () => ({ persisted: true }));
    assert.deepEqual(restored.read().achievements, tiers, "backup round trip");
    const reopened = restored.open("hard", false);
    assert.doesNotMatch(
      reopened.notice(),
      /justUnlocked/,
      "no repeated unlock notification",
    );
    reopened.close();
    game.close();
  }
  {
    const f = setup(),
      game = f.open();
    game.start();
    const legacy = f.read();
    legacy.stats.hard = { best: 1000, wins: 1 };
    delete legacy.achievements;
    game.close();
    f.seed(legacy);
    const restored = f.open("hard", false);
    restored.finish();
    assert.deepEqual(
      f.read().achievements,
      [],
      "legacy records cannot prove uninterrupted play",
    );
    restored.close();
    assert.equal(
      f.app.games.minesweeperRules.restore({
        ...legacy,
        achievements: ["platinum"],
      }),
      null,
    );
    assert.equal(
      f.app.games.minesweeperRules.restore({
        ...legacy,
        achievements: ["gold", "gold"],
      }),
      null,
    );
    const session = f.archive.session();
    session.setItem(
      f.archive.keys[id],
      JSON.stringify({ ...legacy, achievements: tiers }),
    );
    session.setItem(f.archive.keys[id], JSON.stringify(legacy));
    assert.deepEqual(
      f.read().achievements,
      tiers,
      "stale saves cannot erase trophies",
    );
  }
  // Check the actual generated locale bundles, including published artifacts.
  const app = { data: { locales: {}, localeGroups: {} } };
  const context = vm.createContext({ WorkTimeApp: app });
  for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    app.data.locales[locale] = {};
    vm.runInContext(
      fs.readFileSync(
        path.join(root, "assets/js/locales/runtime/games", locale + ".js"),
        "utf8",
      ),
      context,
    );
    for (const [index, tier] of ["Bronze", "Silver", "Gold"].entries())
      assert.ok(
        app.data.locales[locale]["games.mine.trophy" + tier].includes(
          String([300, 180, 120][index]),
        ),
      );
    assert.ok(app.data.locales[locale]["games.mine.trophyExcluded"]);
  }
  console.log(
    "Minesweeper trophies: exact boundaries, difficulty, interruptions, restart, persistence, retry, backup, legacy saves and six locales passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
