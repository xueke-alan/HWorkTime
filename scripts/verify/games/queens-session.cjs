"use strict";
const assert = require("node:assert/strict");
const { pickerDouble } = require("../../lib/level-picker-view-double.cjs");

module.exports = async function verifySession(app, context) {
  const id = "game-queens";
  const archive = app.services.gameArchive;
  const stored = new Map();
  const owner = archive.create(() => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: (key) => stored.delete(key),
  }));
  app.services.gameArchive = { ...archive, ...owner };
  const save = () => JSON.parse(stored.get(archive.keys[id]));
  const noop = () => {};
  const timers = new Set();
  let now = 0;
  let timerId = 0;
  let picker;
  let result;
  let confirmation;
  let cancellation;
  let elements;
  let celebration = 0;
  const events = (target) =>
    Object.assign(target, {
      listeners: {},
      addEventListener(event, handler) {
        this.listeners[event] = handler;
      },
    });
  context.performance = { now: () => now };
  context.document = events({
    createDocumentFragment: () => element("fragment"),
  });
  context.window = events({
    setInterval() {
      timers.add(++timerId);
      return timerId;
    },
    clearInterval(id) {
      timers.delete(id);
    },
  });
  function element(tag) {
    const classes = new Set();
    const item = events({
      tag,
      children: [],
      dataset: {},
      style: { setProperty: noop },
      set className(value) {
        classes.clear();
        for (const name of value.split(" ")) classes.add(name);
      },
      classList: {
        contains: (name) => classes.has(name),
        toggle: (name, active) =>
          active ? classes.add(name) : classes.delete(name),
      },
      append(child) {
        this.children.push(child);
      },
      replaceChildren(...children) {
        this.children = children.flatMap((child) =>
          child.tag === "fragment" ? child.children : [child],
        );
      },
      setAttribute(name, value) {
        this[name] = value;
      },
      querySelector: () => null,
      focus() {
        context.document.activeElement = this;
      },
      remove: noop,
    });
    elements.push(item);
    return item;
  }
  app.i18n = { t: (key) => key };
  app.ui = {
    native: { createElement: element },
    mountGameResult: () => ({
      update: (value) => {
        result = value;
      },
      focus: noop,
    }),
  };
  Object.assign(app.games, {
    createIcon: () => element("svg"),
    createLevelPicker: (options) => (picker = pickerDouble(options, element)),
    createPauseCover: () => Object.assign(noop, { reset: noop }),
    createCelebration: () => ({
      play() {
        celebration++;
      },
      stop: noop,
      dispose: noop,
    }),
    createHelp: () => ({ isOpen: () => false, refresh: noop }),
    createRestartPrompt: ({ onOpen, onConfirm, onCancel }) => {
      let open = false;
      confirmation = () => {
        open = false;
        onConfirm();
      };
      cancellation = () => {
        open = false;
        onCancel();
      };
      return {
        open() {
          onOpen();
          open = true;
        },
        isOpen: () => open,
      };
    },
  });
  const byClass = (name) =>
    elements.find((item) => item.classList.contains(name));
  const cell = (index) => byClass("queens-board").children[index];
  const sendKey = (index, key, extra = {}) =>
    cell(index).listeners.keydown({ key, preventDefault: noop, ...extra });
  const click = (item) => {
    assert.ok(item && !item.hidden && !item.disabled);
    item.listeners.click();
  };
  const action = (name) =>
    elements.find((item) => item.dataset.queensAction === name);
  const card = (level) =>
    picker.grid.children.find((item) => item.card.id === level);
  function mount() {
    elements = [];
    const controller = new AbortController();
    const game = app.games
      .get(id)
      .create({ container: element("main"), signal: controller.signal });
    return { game, controller };
  }
  const { queensRules: rules, queensSolver: solver } = app.games;
  const first = rules.byId.get("lesson-1");
  const markAt = (level, index) => save().drafts[level].cells[index];
  let mounted = mount();
  assert.equal(picker.data.selectedCategoryId, "4x4");
  assert.equal(picker.data.levels.length, 170);
  assert.deepEqual(
    Array.from(picker.data.categories, (c) => c.label),
    ["4×4", "5×5", "6×6", "7×7", "8×8", "10×10", "12×12", "15×15"],
  );
  assert.deepEqual(
    Array.from(picker.data.categories, (c) => c.progress.total),
    [5, 10, 10, 20, 20, 35, 35, 35],
  );
  click(card(first.id));
  click(action("cross"));
  click(cell(0));
  assert.equal(markAt(first.id, 0), 2);
  sendKey(0, "ArrowRight");
  assert.equal(context.document.activeElement, cell(1));
  sendKey(1, " ");
  sendKey(0, " ");
  assert.ok(
    cell(0).classList.contains("is-conflicting") &&
      cell(1).classList.contains("is-conflicting"),
  );
  sendKey(0, "z", { ctrlKey: true });
  assert.equal(markAt(first.id, 0), 2);
  sendKey(1, "Delete");
  now += 1300;
  click(action("pause"));
  assert.equal(timers.size, 0);
  assert.equal(
    byClass("queens-meters").children[1].children[1].textContent,
    "0:01",
  );
  assert.equal(byClass("queens-cover").hidden, false);
  now += 10000;
  sendKey(0, "Delete");
  assert.equal(markAt(first.id, 0), 2);
  click(action("pause"));
  assert.equal(timers.size, 1);
  click(action("restart"));
  assert.equal(timers.size, 0);
  now += 5000;
  cancellation();
  assert.equal(timers.size, 1);
  click(action("choose"));
  assert.equal(save().drafts[first.id].elapsed, 1300);
  assert.ok(card(first.id).card.hasDraft);
  click(picker.categories.children[5]);
  click(card("expert-16"));
  const [progress, clock] = byClass("queens-meters").children;
  assert.equal(progress.children[1].textContent, "0 / 10");
  assert.equal(clock.children[1].textContent, "0:00");
  const mark = cell(0).children.find((item) =>
    item.classList.contains("queens-mark"),
  );
  const [crown, cross] = mark.children;
  click(cell(0));
  assert.equal(markAt("expert-16", 0), 1);
  assert.equal(progress.children[1].textContent, "1 / 10");
  assert.equal(crown.hidden, false);
  assert.equal(crown.children[0].tag, "svg");
  assert.equal(cross.hidden, true);
  cell(0).listeners.contextmenu({ preventDefault: noop });
  assert.equal(crown.hidden, true);
  assert.equal(cross.hidden, false);
  assert.equal(markAt("expert-16", 0), 2);
  assert.equal(progress.children[1].textContent, "0 / 10");
  mounted.controller.abort();
  assert.equal(timers.size, 0);
  mounted = mount();
  assert.equal(save().current, "expert-16");
  assert.equal(markAt("expert-16", 0), 2);
  click(action("choose"));
  click(picker.categories.children[0]);
  click(card(first.id));
  assert.equal(markAt(first.id, 0), 2);
  assert.equal(action("hint"), undefined);
  const answer = solver.solutions(first)[0];
  for (const index of answer) sendKey(index, " ");
  assert.deepEqual(save().completed[first.id], {
    elapsed: 1300,
  });
  assert.equal(celebration, 1);
  result.actions[1].run();
  assert.equal(save().current, "4x4-2");
  assert.equal(markAt("4x4-2", 0), 0);
  click(action("choose"));
  assert.equal(picker.data.categories[0].progress.completed, 1);
  click(picker.categories.children[1]);
  click(card("lesson-3"));
  const given = rules.byId.get("lesson-3").givens[0];
  assert.ok(cell(given).classList.contains("is-fixed"));
  sendKey(given, "x");
  assert.equal(markAt("lesson-3", given), 0);
  click(action("choose"));
  click(picker.categories.children[0]);
  click(card(first.id));
  result.actions[0].run();
  confirmation();
  now += 2100;
  for (const index of answer) sendKey(index, " ");
  assert.deepEqual(save().completed[first.id], {
    elapsed: 1300,
  });
  assert.equal(timers.size, 0);
  const exported = owner.snapshot();
  assert.equal(exported.games[id].drafts["expert-16"].cells[0], 2);
  assert.equal(owner.progressSummary(id).value, 1);
  assert.throws(() => archive.normalize(id, { ...save(), current: "unknown" }));
  const legacy = JSON.parse(JSON.stringify(exported.games[id]));
  legacy.drafts["expert-16"].hinted = true;
  legacy.completed[first.id].unaided = 2100;
  assert.deepEqual(
    JSON.parse(JSON.stringify(archive.normalize(id, legacy))),
    legacy,
  );
  await owner.replace(exported, async () => ({ persisted: true }));
  assert.deepEqual(owner.snapshot().games, exported.games);
  mounted.controller.abort();

  const old = rules.fresh();
  old.group = "expert";
  old.current = "expert-16";
  old.drafts["expert-16"] = save().drafts["expert-16"];
  const migrated = archive.normalize(id, old);
  assert.equal(migrated.group, "10x10");
  assert.equal(migrated.drafts["expert-16"].cells[0], 2);
  old.current = "expert-3";
  old.drafts["expert-3"] = rules.newDraft(rules.byId.get("expert-3"));
  old.drafts["expert-3"].cells[0] = 2;
  stored.set(archive.keys[id], JSON.stringify(old));
  mounted = mount();
  assert.equal(save().group, "legacy");
  click(action("choose"));
  assert.equal(picker.data.categories.at(-1).progress.total, 1);
  assert.equal(card("expert-3").card.hasDraft, true);
  click(picker.categories.children[7]);
  const last = picker.data.levels.find(
    (l) => l.categoryId === "15x15" && l.number === 35,
  );
  click(card(last.id));
  const board = byClass("queens-board");
  assert.equal(board.children.length, 225);
  assert.equal(new Set(board.children.map((c) => c.dataset.region)).size, 15);
  sendKey(209, "ArrowDown");
  assert.equal(context.document.activeElement, cell(224));
  sendKey(224, "x");
  mounted.controller.abort();
  mounted = mount();
  assert.equal(markAt(last.id, 224), 2);
  for (const i of solver.solutions(rules.byId.get(last.id))[0]) sendKey(i, " ");
  assert.ok(save().completed[last.id]);
  result.actions[1].run();
  assert.equal(save().current, null);
  assert.equal(picker.data.selectedCategoryId, "15x15");
  assert.equal(picker.data.categories[7].progress.completed, 1);
  mounted.controller.abort();
};
