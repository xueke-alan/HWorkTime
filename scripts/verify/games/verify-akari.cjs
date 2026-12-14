"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const { offlineResources } = require("../../lib/offline-resources.cjs");

const workspace = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const root = published ? path.join(workspace, "_site") : workspace;
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const dom = new JSDOM("<main></main>", {
  url: "https://hworktime.test",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
const app = (window.WorkTimeApp = {
  data: {},
  services: {},
  isDevelopmentEnabled: () => false,
});
Object.assign(window, { TextEncoder });
const load = (file) =>
  vm.runInContext(read(file), dom.getInternalVMContext(), { filename: file });
const id = "game-akari";
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const entry = app.games.get(id);
assert.ok(entry?.lazy);
const copy = (value) => JSON.parse(JSON.stringify(value));
const offline = offlineResources(root).find((game) => game.id === id);
const manifest = published && JSON.parse(read("resource-manifest.json"));
const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
for (const asset of [
  ...entry.rules,
  entry.source,
  entry.style,
  ...languages.map((locale) => `assets/js/locales/runtime/games/${locale}.js`),
]) {
  assert.ok(offline.assets.includes(asset), asset);
  if (published) {
    assert.ok(manifest.features[id].files.includes(asset), asset);
    assert.equal(
      read(asset),
      fs.readFileSync(path.join(workspace, asset), "utf8"),
      asset,
    );
  }
}
assert.ok(read("index.html").includes('id="icon-game-akari"'));
load("assets/js/games/archive-adapters.js");
load("assets/js/services/game-archive.js");
load("assets/js/services/backup-cache.js");
load("assets/js/backup.js");
for (const locale of languages) {
  load(`assets/js/locales/runtime/${locale}.js`);
  load(`assets/js/locales/runtime/games/${locale}.js`);
  assert.equal(app.data.locales[locale]["games.akari.hint"], undefined);
  assert.match(app.data.locales[locale][entry.descriptionKey], /155/);
  assert.ok(app.data.locales[locale]["games.akari.legacy"]);
  for (const key of [
    entry.nameKey,
    entry.descriptionKey,
    "games.akari.help",
    "games.akari.lesson4",
  ]) {
    assert.ok(app.data.locales[locale][key], `${locale} ${key}`);
  }
}

function verifyMenuOrder() {
  const group = [
    id,
    "game-nonogram",
    "game-shikaku",
    "game-sudoku",
    "game-queens",
  ];
  for (const locale of languages) {
    app.i18n = { locale, t: (key) => app.data.locales[locale][key] ?? key };
    const menu = Array.from(app.games.list(), (game) => game.id);
    assert.deepEqual(
      menu.slice(menu.indexOf(id), menu.indexOf(id) + group.length),
      group,
      locale,
    );
  }
}

async function verifyLegacyBackup() {
  const archive = app.services.gameArchive;
  const oldKey = "worktime.games.akari.v1";
  const oldSave = {
    version: 1,
    group: "tutorial",
    current: "tutorial-2",
    completed: { "tutorial-1": true },
    drafts: { "tutorial-2": [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  };
  const oldArchive = {
    type: "worktime-games",
    version: 1,
    exportedAt: "2026-11-01T00:00:00.000Z",
    games: { [id]: oldSave },
  };
  const migratedSave = { ...oldSave, group: "legacy" };
  const migratedArchive = { ...oldArchive, games: { [id]: migratedSave } };
  const storage = window.localStorage;
  const requests = [];
  const loaded = new Set();
  const script = async (file) => {
    if (loaded.has(file)) return;
    requests.push(file);
    load(file);
    loaded.add(file);
  };
  app.services.assets = {
    script,
    async scripts(files) {
      for (const file of files) await script(file);
    },
    async style(file) {
      requests.push(file);
    },
  };
  app.ui = {
    async loadFeature(feature) {
      requests.push(feature);
    },
  };
  if (published) {
    const runtime = read("assets/js/ui/view-runtime.min.js");
    assert.ok(
      runtime.includes(oldKey),
      "startup view bundles the lightweight adapter",
    );
  }
  assert.equal(archive.keys[id], oldKey);
  assert.ok(archive.storageKeys.includes(oldKey));
  storage.setItem(oldKey, JSON.stringify(oldSave));
  verifyMenuOrder();
  assert.deepEqual(copy(archive.progressSummary(id)), {
    kind: "completed",
    value: 1,
  });
  assert.equal(
    app.games.akariRules,
    undefined,
    "menu summary needs no game rules",
  );
  assert.equal(app.data.akari, undefined, "menu summary needs no puzzle data");
  assert.deepEqual(requests, []);

  const cache = app.services.backupCache.create({
    source: { snapshot: () => ({}), export: () => ({ modules: [] }) },
  });
  const exported = JSON.parse(await cache.capture());
  cache.dispose();
  assert.deepEqual(exported.games.games, migratedArchive.games);
  assert.deepEqual(
    requests,
    Array.from(entry.rules),
    "backup loads only the ordered rules and data",
  );
  assert.ok(app.games.get(id).lazy);
  storage.removeItem(oldKey);
  const imported = await app.services.backup.decode(
    JSON.stringify({ ...exported, games: oldArchive }),
    async (backup) => {
      await app.games.prepareArchive(Object.keys(backup.games.games));
      return archive.validate(backup.games);
    },
  );
  assert.deepEqual(copy(imported), migratedArchive);
  await archive.replace(imported, async () => ({ persisted: true }));
  assert.deepEqual(JSON.parse(storage.getItem(oldKey)), migratedSave);
  assert.deepEqual(copy(archive.snapshot().games), migratedArchive.games);
  assert.ok(app.games.get(id).lazy, "import/export leaves the game entry lazy");

  await app.games.load(id);
  assert.deepEqual(requests, [
    ...entry.rules,
    "game-session",
    entry.style,
    entry.source,
  ]);
  assert.equal(typeof app.games.get(id).create, "function");
  assert.equal(app.games.get(id).nameKey, entry.nameKey);
  verifyMenuOrder();
  storage.clear();
}

function verifyRulesAndSession() {
  const rules = app.games.akariRules;
  const { EMPTY, BULB, MARK } = rules;
  const sizes = [5, 6, 7, 8, 10, 12, 15];
  const counts = [10, 10, 15, 15, 35, 35, 35];
  const answers = new Map();
  assert.deepEqual(
    copy(rules.groups),
    sizes.map((n) => n + "x" + n),
  );
  assert.equal(rules.levels.length, 155);
  const distinct = new Set();
  const placements = new Set();
  for (const [category, group] of rules.groups.entries()) {
    const levels = rules.levels.filter((level) => level.group === group);
    assert.equal(levels.length, counts[category]);
    let previous;
    for (const level of levels) {
      assert.equal(level.size, sizes[category]);
      assert.equal(level.layout.length, level.size ** 2);
      assert.match(level.layout, /^[.#0-4]+$/);
      const puzzle = rules.problem(level);
      const { count, answer } = rules.solve(puzzle);
      assert.equal(count, 1, level.id + " unique solution");
      const rating = rules.difficulty(puzzle);
      assert.equal(rating.tier, level.tier, level.id + " difficulty");
      assert.ok(level.tier >= (level.size >= 8 ? 4 : level.size === 7 ? 3 : 2));
      if (level.size >= 12)
        assert.ok(rating.unresolved >= puzzle.open.length / 2);
      if (previous)
        assert.ok(
          rating.tier > previous.tier ||
            (rating.tier === previous.tier &&
              rating.unresolved >= previous.unresolved),
          level.id + " out of order",
        );
      previous = rating;
      const bulbs = Array.from(answer, (v) => Number(v === BULB)).join("");
      assert.ok(!placements.has(bulbs), level.id + " repeated bulbs");
      placements.add(bulbs);
      assert.equal(
        rules.inspect(puzzle, answer).solved,
        true,
        level.id + " valid solution",
      );
      const signature = `${level.size}:${level.layout}`;
      assert.ok(!distinct.has(signature), level.id + " repeated layout");
      distinct.add(signature);
      answers.set(level.id, answer);
    }
  }

  const blank = rules.problem({ size: 2, layout: "...." });
  assert.equal(rules.solve(blank).count, 2);
  const impossible = rules.problem({ size: 2, layout: "0.##" });
  assert.equal(rules.solve(impossible).count, 0);
  const walls = rules.problem({ size: 3, layout: ".#..0...." });
  const trial = Array(9).fill(EMPTY);
  trial[0] = trial[2] = BULB;
  assert.equal(
    rules.inspect(walls, trial).conflicts.size,
    0,
    "wall blocks light",
  );
  assert.equal(
    rules.inspect(walls, trial).lit.has(7),
    false,
    "no diagonal light",
  );
  trial[3] = BULB;
  const invalid = rules.inspect(walls, trial);
  assert.deepEqual([...invalid.conflicts], [0, 3]);
  assert.deepEqual([...invalid.excess], [4]);

  const locale = app.data.locales["zh-CN"];
  app.i18n = {
    t: (key, args) =>
      (locale[key] || key).replace(
        /\{(\w+)\}/g,
        (_, name) => args?.[name] ?? "",
      ),
  };
  let picker, pickerState, pickerVisible, result, focusedResult, restart;
  let celebrations = 0;
  const noop = () => {};
  app.ui = {
    native: { createElement: (tag) => document.createElement(tag) },
    mountGameResult: () => ({
      update: (value) => {
        result = value;
      },
      focus: (...args) => {
        focusedResult = args;
      },
    }),
  };
  Object.assign(app.games, {
    createLevelPicker: (options) => {
      picker = options;
      return {
        update: (value) => {
          pickerState = value;
        },
        setVisible: (value) => {
          pickerVisible = value;
        },
        focusCategory: noop,
        dispose: noop,
      };
    },
    createPauseCover: () => Object.assign(noop, { reset: noop }),
    createCelebration: () => ({
      stop: noop,
      play: () => {
        celebrations++;
      },
      dispose: noop,
    }),
    createHelp: () => ({ isOpen: () => false, refresh: noop }),
    createRestartPrompt: ({ onConfirm }) => {
      restart = onConfirm;
      return { isOpen: () => false, open: noop };
    },
  });
  const host = document.querySelector("main");
  const archive = app.services.gameArchive;
  const saved = () => JSON.parse(window.localStorage.getItem(archive.keys[id]));
  const mount = () => {
    const controller = new window.AbortController();
    const game = app.games
      .get(id)
      .create({ container: host, signal: controller.signal });
    return { ...game, close: () => controller.abort() };
  };
  const cell = (i) => host.querySelector(`[data-cell="${i}"]`);
  const click = (key) =>
    [...host.querySelectorAll(".game-button")]
      .find((button) => button.textContent === locale[key])
      .click();
  const press = (i, key) =>
    cell(i).dispatchEvent(
      new window.KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
      }),
    );
  let game = mount();
  assert.equal(pickerVisible, true);
  assert.deepEqual(
    Array.from(pickerState.categories, ({ progress }) => progress.total),
    counts,
  );
  assert.deepEqual(
    Array.from(pickerState.categories, (c) => c.label),
    sizes.map((n) => n + "×" + n),
  );
  assert.equal(pickerState.selectedCategoryId, "5x5");
  picker.onCategoryChange("15x15");
  assert.equal(saved().group, "15x15");
  const last = pickerState.levels.find(
    (l) => l.categoryId === "15x15" && l.number === 35,
  );
  picker.onSelectLevel(last.id);
  assert.equal(host.querySelectorAll(".akari-cell").length, 225);
  assert.match(host.querySelector(".game-title").textContent, /35.*15×15/);
  press(209, "ArrowDown");
  assert.equal(document.activeElement, cell(224));
  press(224, "ArrowRight");
  assert.equal(document.activeElement, cell(224));
  const bulbs = Array.from(answers.get(last.id).entries())
    .filter(([, value]) => value === BULB)
    .map(([i]) => i);
  cell(bulbs[0]).click();
  game.close();
  game = mount();
  assert.equal(saved().drafts[last.id][bulbs[0]], BULB);
  for (const i of bulbs.slice(1)) cell(i).click();
  assert.equal(saved().completed[last.id], true);
  result.actions.find(({ id }) => id === "continue").run();
  assert.ok(pickerVisible);
  assert.equal(pickerState.selectedCategoryId, "15x15");
  assert.equal(pickerState.categories.at(-1).progress.completed, 1);
  game.close();

  // Saved tutorial boards still support the original moves and lesson order.
  celebrations = 0;
  const old = {
    ...rules.fresh(),
    group: "tutorial",
    current: "tutorial-1",
    drafts: { "tutorial-2": [MARK, ...Array(15).fill(EMPTY)] },
  };
  window.localStorage.setItem(archive.keys[id], JSON.stringify(old));
  game = mount();
  click("games.sudoku.choose");
  assert.equal(pickerState.categories.at(-1).label, "旧版关卡");
  assert.equal(pickerState.categories.at(-1).progress.total, 2);
  answers.set(
    "tutorial-1",
    rules.solve(rules.problem(rules.byId.get("tutorial-1"))).answer,
  );
  picker.onSelectLevel("tutorial-1");
  assert.equal(pickerVisible, false);
  assert.equal(cell(4).textContent, "4");
  cell(4).click();
  assert.equal(saved().drafts["tutorial-1"], undefined, "walls are immutable");
  press(1, "ArrowDown");
  assert.equal(document.activeElement, cell(4));
  cell(1).click();
  cell(0).click();
  assert.ok(
    cell(0).classList.contains("is-conflict"),
    "adjacent bulbs conflict",
  );
  click("games.sudoku.undo");
  assert.equal(saved().drafts["tutorial-1"][0], EMPTY);
  click("games.akari.mark");
  cell(0).click();
  assert.equal(saved().drafts["tutorial-1"][0], MARK);
  press(0, "Delete");
  assert.equal(saved().drafts["tutorial-1"][0], EMPTY);
  cell(0).dispatchEvent(
    new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
  );
  assert.equal(saved().drafts["tutorial-1"][0], MARK);
  click("games.sudoku.choose");
  assert.equal(pickerVisible, true);
  assert.ok(pickerState.levels.find(({ id }) => id === "tutorial-1").hasDraft);
  pickerState.onReturn();
  game.close();
  game = mount();
  assert.ok(cell(0).classList.contains("is-mark"));
  game.pause();
  cell(3).click();
  assert.equal(saved().drafts["tutorial-1"][3], EMPTY);
  game.resume();
  for (const [i, value] of answers.get("tutorial-1").entries()) {
    if (i !== 1 && value === BULB) cell(i).click();
  }
  assert.equal(saved().completed["tutorial-1"], true);
  assert.equal(celebrations, 1);
  assert.deepEqual(focusedResult, ["akari", "continue"]);
  assert.equal(result.game, "akari");
  assert.equal(archive.progressSummary(id).value, 1);
  click("games.sudoku.choose");
  assert.equal(
    pickerState.levels.find(({ id }) => id === "tutorial-1").hasDraft,
    false,
  );
  pickerState.onReturn();
  result.actions.find(({ id }) => id === "continue").run();
  assert.equal(saved().current, "tutorial-2");
  assert.equal(saved().drafts["tutorial-2"][0], MARK);
  restart();
  assert.equal(saved().drafts["tutorial-2"], undefined);
  const save = saved();
  save.drafts["tutorial-1"][4] = BULB;
  assert.equal(archive.normalize(id, save).drafts["tutorial-1"], undefined);
  game.close();
  assert.equal(host.children.length, 0);
}

verifyLegacyBackup()
  .then(verifyRulesAndSession)
  .then(() =>
    console.log(
      "Akari menu order, lazy loading, offline assets, legacy backup round trip, and 155 puzzles passed",
    ),
  )
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => window.close());
