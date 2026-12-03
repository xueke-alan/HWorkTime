"use strict";
const assert = require("node:assert/strict");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");

const gameId = "game-2048";
const tiers = ["bronze", "silver", "gold"];
const copy = (value) => JSON.parse(JSON.stringify(value));
const state = (...tiles) => ({
  board: [...tiles, ...Array(16 - tiles.length).fill(0)],
  score: 0,
  continued: tiles.some((tile) => tile >= 2048),
});
const save = (board, extra) => ({
  version: 1,
  state: board,
  best: 0,
  previous: null,
  ...extra,
});

function gameFixture() {
  const { app, context, document, window, Node, run, advance } = fixture();
  class Element extends Node {
    set id(value) {
      this.setAttribute("id", value);
    }
    replaceChildren(...children) {
      for (const node of [...this.children]) node.remove();
      this.append(...children);
    }
    matches(selector) {
      return super.matches(
        selector.replace("[contenteditable=true]", '[contenteditable="true"]'),
      );
    }
  }
  const values = new Map();
  let registration, result;
  let rejectWrite = false;
  window.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      if (rejectWrite) throw Error("Storage is full");
      values.set(key, value);
    },
    removeItem: (key) => values.delete(key),
  };
  window.navigator = {};
  Object.assign(context, {
    performance: { now: () => 0 },
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    setInterval() {},
    clearInterval() {},
  });
  document.createElement = (tag) => new Element(tag);
  app.i18n.t = (key, values) => values?.trophy ?? key;
  app.services = {};
  app.games = {
    register(entry) {
      registration = entry;
    },
    createIcon: () => new Element("svg"),
    createRestartCover: () => () => {},
    setIcon() {},
    paintCounter() {},
  };
  app.ui.native = { createElement: document.createElement, setGroup() {} };
  app.ui.mountGameResult = () => ({ update: (value) => (result = value) });
  run("assets/js/services/game-archive.js");
  run("assets/js/games/2048-rules.js");
  run("assets/js/games/2048.js");
  const archive = app.services.gameArchive;
  const key = archive.keys[gameId];
  return {
    archive,
    advance,
    key,
    rules: app.games.rules2048,
    seed: (data) => values.set(key, JSON.stringify(data)),
    read: () => JSON.parse(values.get(key)),
    rejectWrites: (value) => (rejectWrite = value),
    open() {
      const abort = new AbortController();
      const container = new Element("div");
      const game = registration.create({ container, signal: abort.signal });
      const board = container.querySelector(".puzzle-board");
      board.clientWidth = 0;
      return {
        board,
        move(key = "ArrowLeft") {
          container.dispatchEvent({
            type: "keydown",
            key,
            target: board,
            stopPropagation() {},
          });
        },
        resume() {
          result.actions.find(({ id }) => id === "resume").run();
        },
        result: () => result,
        notice: () =>
          container.querySelector(".puzzle-achievement").textContent,
        click(action) {
          container
            .querySelectorAll("button")
            .find(({ dataset }) => dataset.puzzleAction === action)
            .dispatchEvent({ type: "click" });
        },
        close() {
          abort.abort();
          game.dispose();
        },
      };
    },
  };
}

async function verify() {
  {
    const f = gameFixture();
    f.seed(save(state(1024, 1024, 2)));
    const game = f.open();
    game.resume();
    game.move();
    assert.deepEqual(f.read().achievements, ["bronze"]);
    assert.match(game.result().detail, /achievements\.bronze/);
    game.click("undo");
    assert.deepEqual(f.read().achievements, ["bronze"]);
    game.move();
    assert.doesNotMatch(game.result().detail, /achievements\.bronze/);
    game.click("restart");
    game.click("confirm");
    assert.deepEqual(f.read().achievements, ["bronze"]);
    game.close();
  }
  {
    const f = gameFixture();
    f.seed(save(state(4096, 4096, 2)));
    const game = f.open();
    assert.deepEqual(f.read().achievements, tiers.slice(0, 2));
    game.resume();
    game.board.clientWidth = 280;
    game.move();
    assert.deepEqual(
      f.read().achievements,
      tiers,
      "Gold is saved before animation finishes",
    );
    assert.match(game.notice(), /achievements\.gold/);
    game.close();
  }
  {
    const f = gameFixture();
    f.seed(save(state(8192, 2)));
    const status = () =>
      copy(f.archive.achievements(gameId).map(({ unlocked }) => unlocked));
    assert.deepEqual(
      status(),
      [false, false, false],
      "Viewing the menu does not unlock an old board",
    );
    assert.deepEqual(copy(f.archive.achievements("game-snake")), []);
    const game = f.open();
    assert.deepEqual(status(), [true, true, true]);
    for (const tier of tiers) assert.ok(game.notice().includes(tier));
    const backup = f.archive.snapshot();
    assert.deepEqual(
      copy(f.archive.validate(backup).games[gameId].achievements),
      tiers,
    );
    const restored = gameFixture();
    await restored.archive.replace(backup, async () => ({ persisted: true }));
    assert.deepEqual(restored.read().achievements, tiers);
    const restoredGame = restored.open();
    assert.equal(restoredGame.notice(), "");
    restoredGame.close();
    game.close();
    const reopened = f.open();
    assert.equal(reopened.notice(), "");
    f.archive.session().setItem(f.key, JSON.stringify(save(state(2, 2))));
    assert.deepEqual(
      f.read().achievements,
      tiers,
      "A stale save cannot erase stored trophies",
    );
    reopened.close();
  }
  {
    const f = gameFixture();
    f.seed(
      save(state(2, 2), { aiDemo: { state: state(4096, 4096, 2), steps: 0 } }),
    );
    f.rules.chooseMove = () => "left";
    const game = f.open();
    game.resume();
    f.advance(250);
    assert.equal(f.read().aiDemo.state.board[0], 8192);
    assert.equal(f.read().achievements, undefined);
    game.click("ai");
    game.click("confirm");
    assert.equal(f.read().achievements, undefined);
    game.close();
  }
  {
    const f = gameFixture();
    f.seed(save(state(1024, 1024, 2)));
    const game = f.open();
    game.resume();
    f.rejectWrites(true);
    game.move();
    assert.equal(f.read().achievements, undefined);
    f.rejectWrites(false);
    game.click("undo");
    assert.deepEqual(
      f.read().achievements,
      ["bronze"],
      "A failed write is retried with the pending trophy",
    );
    game.close();
  }
}

verify()
  .then(() => {
    console.log(
      "2048 achievements: live merges, cumulative unlocks, legacy boards, AI exclusion, replay, failed writes and archive compatibility passed.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
