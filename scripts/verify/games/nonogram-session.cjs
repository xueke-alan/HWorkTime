"use strict";
const assert = require("node:assert/strict");

// Drive the registered factory with in-memory nodes, storage and a manual clock.
module.exports = function session(app, context, owner) {
  const noop = () => {};
  let time = 0,
    hit,
    result,
    catalog,
    cardGrid;
  let timerId = 0;
  let restartConfirm;
  const timers = new Map();
  const listeners = (el) =>
    Object.assign(el, {
      events: {},
      addEventListener(name, fn) {
        this.events[name] = fn;
      },
    });
  context.document = listeners({ elementFromPoint: () => hit });
  context.window = listeners({
    setInterval(callback, delay) {
      timers.set(++timerId, { callback, delay });
      return timerId;
    },
    clearInterval(id) {
      timers.delete(id);
    },
  });
  context.performance = { now: () => time };
  const elements = [];
  function element() {
    const classes = new Set();
    const el = listeners({
      children: [],
      dataset: {},
      style: {
        setProperty(key, value) {
          this[key] = value;
        },
      },
      classList: {
        add: (c) => classes.add(c),
        contains: (c) => classes.has(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      },
      set className(value) {
        classes.clear();
        value.split(" ").forEach((c) => classes.add(c));
      },
      append(child) {
        if (child.fragment) this.children.push(...child.children);
        else this.children.push(child);
      },
      replaceChildren() {
        this.children = [];
      },
      contains(child) {
        return this.children.includes(child);
      },
      setAttribute(name, value) {
        this[name] = value;
      },
      setPointerCapture(p) {
        this.pointer = p;
      },
      hasPointerCapture(p) {
        return this.pointer === p;
      },
      releasePointerCapture() {
        this.pointer = null;
      },
      focus() {
        context.document.activeElement = this;
      },
      remove: noop,
      scrollIntoView: noop,
    });
    elements.push(el);
    return el;
  }
  context.document.createDocumentFragment = () =>
    Object.assign(element(), { fragment: true });
  const archive = app.services.gameArchive;
  app.services.gameArchive = { ...archive, ...owner };
  const key = archive.keys["game-nonogram"];
  const save = () => JSON.parse(owner.session().getItem(key));
  app.i18n = { t: (k) => k };
  app.ui = {
    native: { createElement: element },
    mountGameResult: () => ({
      update(data) {
        result = data;
      },
      focus: noop,
    }),
  };
  Object.assign(app.games, {
    createLevelPicker: (options) => {
      catalog = require("../../lib/level-picker-view-double.cjs").pickerDouble(
        options,
        element,
        (text) =>
          Object.assign(element(), { textContent: text, nodeValue: text }),
      );
      cardGrid = catalog.grid;
      return catalog;
    },
    createPauseCover: () => Object.assign(noop, { reset: noop }),
    createCelebration: () => ({ stop: noop, play: noop, dispose: noop }),
    createHelp: () => ({ isOpen: () => false, refresh: noop }),
    createRestartPrompt: ({ onConfirm }) => {
      restartConfirm = onConfirm;
      return { isOpen: () => false };
    },
  });
  const byClass = (name) => elements.find((el) => el.classList.contains(name));
  const byText = (name) => elements.find((el) => el.textContent === name);
  const groupSummary = () =>
    catalog.data.categories.find(
      ({ id }) => id === catalog.data.selectedCategoryId,
    )?.summary;
  const click = (el) => {
    assert.ok(el && !el.disabled && !el.hidden);
    el.events.click();
  };
  function mount() {
    elements.length = 0;
    const game = app.games.get("game-nonogram").create({
      container: element(),
      signal: new AbortController().signal,
    });
    return game;
  }
  let game = mount();
  assert.equal(groupSummary(), undefined);
  assert.equal(cardGrid.children[0].card.bestTime, undefined);
  click(cardGrid.children[0]);
  const play = byClass("nonogram-play");
  const rail = byClass("nonogram-rail");
  const controls = byClass("nonogram-controls");
  const frame = byClass("nonogram-frame");
  assert.deepEqual(play.children, [byClass("nonogram-stage"), rail]);
  assert.deepEqual(frame.children, [
    byClass("nonogram-viewport"),
    byClass("nonogram-cover"),
  ]);
  assert.ok(rail.contains(controls));
  for (const name of [
    "header",
    "actions",
    "tools",
    "result",
    "tutorial",
    "warning",
  ])
    assert.ok(controls.contains(byClass("nonogram-" + name)), name);
  const clockCard = byClass("nonogram-clock");
  assert.ok(clockCard.classList.contains("game-stat"));
  assert.deepEqual(
    clockCard.children.map((el) => el.textContent),
    ["games.sudoku.time", "0:00"],
  );
  for (const height of [510, 320.5]) {
    game.resize({ width: 960, height });
    assert.equal(
      byClass("game-nonogram").style["--nonogram-height"],
      Math.floor(height) + "px",
    );
  }
  for (const label of [
    "games.sudoku.zoomIn",
    "games.nonogram.fill",
    "games.nonogram.cross",
  ])
    assert.equal(byText(label), undefined);
  const board = () => byClass("nonogram-board");
  const cell = (i) =>
    board().children.find((el) => el.dataset.index === String(i));
  function event(name, i, args = {}) {
    hit = cell(i);
    board().events[name]({
      target: hit,
      button: 0,
      pointerId: 1,
      preventDefault: noop,
      ...args,
    });
  }
  for (const mark of [1, 2, 0]) {
    event("pointerdown", 0, { pointerType: "touch" });
    event("pointerup", 0, { pointerType: "touch" });
    assert.equal(save().drafts.heart.cells[0], mark);
  }
  const erase = byText("games.sudoku.erase");
  event("pointerdown", 0);
  event("pointerup", 0);
  click(erase);
  event("pointerdown", 0);
  event("pointerup", 0);
  assert.equal(save().drafts.heart.cells[0], 0);
  click(erase);
  event("pointerdown", 5);
  event("pointermove", 9);
  event("pointermove", 5);
  event("pointerup", 5);
  assert.deepEqual(save().drafts.heart.cells.slice(5, 10), [1, 1, 1, 1, 1]);
  const matched = () =>
    board()
      .children.filter((el) => el.classList.contains("nonogram-row"))[1]
      .classList.contains("is-matched");
  assert.ok(matched());
  click(byText("games.sudoku.undo"));
  assert.ok(!matched());
  assert.deepEqual(save().drafts.heart.cells.slice(5, 10), [0, 0, 0, 0, 0]);
  event("pointerdown", 0, { button: 2 });
  event("pointerup", 0);
  assert.equal(save().drafts.heart.cells[0], 2);
  event("keydown", 0, { key: "ArrowRight" });
  assert.equal(context.document.activeElement, cell(1));
  event("keydown", 1, { key: " " });
  time += 1700;
  click(byText("games.sudoku.pause"));
  assert.equal(byClass("nonogram-cover").hidden, false);
  assert.equal(clockCard.children[1].textContent, "0:01");
  time += 50000;
  event("keydown", 0, { key: "Delete" });
  assert.equal(save().drafts.heart.cells[0], 2);
  click(byText("games.sudoku.resume"));
  time += 300;
  game.pause();
  assert.equal(save().drafts.heart.elapsed, 2000);
  time += 7000;
  game.resume();
  click(byText("games.sudoku.choose"));
  click(cardGrid.children[1]);
  event("keydown", 2, { key: "x" });
  game.dispose();
  game = mount();
  assert.equal(save().current, "umbrella");
  assert.equal(cell(2).dataset.value, "2");
  click(byText("games.sudoku.choose"));
  click(cardGrid.children[0]);
  assert.equal(cell(1).dataset.value, "1");
  assert.equal(save().drafts.heart.elapsed, 2000);
  event("keydown", 0, { key: "Delete" });
  time += 1000;
  const image = app.data.nonogram[0].rows.join("");
  for (let i = 0; i < image.length; i++)
    if (image[i] === "#" && cell(i).dataset.value !== "1")
      event("keydown", i, { key: " " });
  assert.equal(result.title, "games.nonogram.heart");
  assert.equal(save().completed.heart, 3000);
  assert.ok(!save().drafts.heart.cells.includes(2));
  const heart = app.data.nonogram[0];
  const assertPainting = (level, revealed) => {
    const colors = app.games.nonogramArt.colors(level);
    colors.forEach((color, i) => {
      assert.equal(cell(i).style["--reveal-color"], color || "");
      assert.equal(
        cell(i).classList.contains("is-revealed"),
        !!color && revealed,
      );
    });
  };
  const assertRevealTiming = (level) => {
    const delays = [...timers.values()].map((timer) => timer.delay);
    assert.equal(
      delays.length,
      [...level.rows.join("")].filter((c) => c === "#").length,
    );
    const duration = Number.parseFloat(board().style["--reveal-duration"]);
    assert.equal(duration, 180);
    assert.ok(Math.min(...delays) >= 0);
    assert.ok(
      Math.max(...delays) + duration <= 1500,
      "the last fade must finish within 1.5s",
    );
    assert.deepEqual(
      delays,
      [...delays].sort((a, b) => a - b),
    );
  };
  assertPainting(heart, false);
  assertRevealTiming(heart);
  for (const timer of [...timers.values()]) timer.callback();
  assertPainting(heart, true);
  assert.equal(timers.size, 0);
  click(byText("games.sudoku.choose"));
  const heartBestTime = { text: "0:03", label: "games.nonogram.best 0:03" };
  assert.deepEqual({ ...cardGrid.children[0].card.bestTime }, heartBestTime);
  assert.equal(cardGrid.children[1].card.bestTime, undefined);
  assert.equal(groupSummary(), "games.nonogram.average 0:03");
  click(cardGrid.children[0]);
  assertPainting(heart, true); // restored solved board paints immediately
  assert.equal(timers.size, 0);
  restartConfirm();
  for (let i = 0; i < 25; i++) {
    assert.equal(cell(i).style["--reveal-color"] || "", "");
    assert.ok(!cell(i).classList.contains("is-revealed"));
  }
  time += 7000;
  for (const [i, mark] of [...image].entries())
    if (mark === "#") event("keydown", i, { key: " " });
  const oldHeartCells = Array.from({ length: 25 }, (_, i) => cell(i));
  result.actions.find((action) => action.id === "continue").run();
  assert.equal(save().current, "umbrella");
  assert.equal(cell(2).dataset.value, "2");
  assert.equal(timers.size, 1);
  assert.equal(
    [...timers.values()][0].delay,
    500,
    "only the next puzzle's clock remains",
  );
  for (const oldCell of oldHeartCells) {
    assert.equal(oldCell.style["--reveal-color"], "");
    assert.ok(!oldCell.classList.contains("is-revealed"));
  }
  for (let i = 0; i < 25; i++)
    assert.equal(cell(i).style["--reveal-color"] || "", "");
  game.dispose();
  game = mount();
  click(byText("games.sudoku.choose"));
  assert.deepEqual({ ...cardGrid.children[0].card.bestTime }, heartBestTime);
  assert.equal(groupSummary(), "games.nonogram.average 0:05");
  const visibleCards = () => cardGrid.children.filter((card) => !card.hidden);
  for (const [n, completed, total] of [
    [5, 1, 15],
    [10, 0, 15],
    [15, 0, 30],
    [20, 0, 30],
    [25, 0, 30],
  ]) {
    click(byText(`${n}×${n} · ${completed}/${total}`));
    assert.equal(visibleCards().length, total);
    assert.equal(save().size, n);
    assert.equal(
      groupSummary(),
      n === 5 ? "games.nonogram.average 0:05" : undefined,
    );
  }
  click(visibleCards().at(-1));
  assert.equal(save().current, "sundial");
  assert.equal(board().children.length, 1 + 25 + 25 + 625);
  event("keydown", 0, { key: "x" });
  click(byText("games.sudoku.choose"));
  click(visibleCards()[0]);
  assert.equal(save().current, "octopus");
  assert.equal(board().children.length, 1 + 25 + 25 + 625);
  const viewport = byClass("nonogram-viewport");
  Object.assign(viewport, {
    clientWidth: 200,
    clientHeight: 200,
    scrollWidth: 280,
    scrollHeight: 290,
  });
  Object.assign(cell(624), {
    offsetLeft: 270,
    offsetTop: 280,
    offsetWidth: 10,
    offsetHeight: 10,
  });
  byClass("nonogram-row").offsetWidth = 30;
  byClass("nonogram-col").offsetHeight = 40;
  event("keydown", 599, { key: "ArrowDown" });
  assert.equal(context.document.activeElement, cell(624));
  assert.deepEqual([viewport.scrollLeft, viewport.scrollTop], [80, 90]);
  event("keydown", 624, { key: "x" });
  game.dispose();
  game = mount();
  assert.equal(cell(624).dataset.value, "2");
  time += 1000;
  const octopus = app.data.nonogram.find((level) => level.id === "octopus");
  for (const [i, mark] of [...octopus.rows.join("")].entries())
    if (mark === "#") event("keydown", i, { key: " " });
  assert.equal(result.title, "games.nonogram.octopus");
  assert.equal(save().completed.octopus, 1000);
  assertPainting(octopus, false);
  assertRevealTiming(octopus);
  result.actions.find((action) => action.id === "continue").run();
  assert.equal(save().current, "dragonfly");
  click(byText("games.sudoku.choose"));
  click(byText("28×28 · 0/30"));
  assert.equal(visibleCards().length, 30);
  assert.equal(save().size, 28);
  click(visibleCards()[0]);
  assert.equal(save().current, "watermelonSlice");
  assert.equal(board().children.length, 1 + 28 + 28 + 784);
  const watermelon = app.data.nonogram.find(
    (level) => level.id === "watermelonSlice",
  );
  time += 1000;
  for (const [i, mark] of [...watermelon.rows.join("")].entries())
    if (mark === "#") event("keydown", i, { key: " " });
  assert.equal(result.title, "games.nonogram.watermelonSlice");
  assert.equal(save().completed.watermelonSlice, 1000);
  assertPainting(watermelon, false);
  assertRevealTiming(watermelon);
  result.actions.find((action) => action.id === "continue").run();
  assert.equal(save().current, "cassetteTape");
  event("keydown", 783, { key: "x" });
  game.dispose();
  game = mount();
  assert.equal(save().current, "cassetteTape");
  assert.equal(cell(783).dataset.value, "2");
  click(byText("games.sudoku.choose"));
  assert.ok(byText("28×28 · 1/30"));
  click(byText("30×30 · 29/30"));
  assert.equal(visibleCards().length, 30);
  assert.equal(visibleCards()[1].card.bestTime.text, "0:10");
  assert.equal(groupSummary(), "games.nonogram.average 0:12");
  click(visibleCards()[0]);
  const mandala = app.data.nonogram.find((level) => level.id === "mandala");
  time += 1000;
  for (const [i, mark] of [...mandala.rows.join("")].entries())
    if (mark === "#") event("keydown", i, { key: " " });
  assertPainting(mandala, false);
  assertRevealTiming(mandala);
  assert.equal(
    byClass("nonogram-warning").textContent,
    "games.achievements.justUnlocked",
  );
  click(byText("games.sudoku.choose"));
  assert.equal(groupSummary(), "games.nonogram.average 0:11");
  click(byText("25×25 · 1/30"));
  assert.equal(groupSummary(), "games.nonogram.average 0:01");
  click(visibleCards()[1]);
  assert.equal(save().current, "dragonfly");
  game.dispose();
  assert.equal(timers.size, 0, "dispose clears the clock and reveal timers");
  app.services.gameArchive = archive;
};
