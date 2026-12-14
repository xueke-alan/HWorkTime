"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { localeAssets } = require("../../lib/offline-resources.cjs");

const workspace = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const root = published ? path.join(workspace, "_site") : workspace;
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const copy = (value) => JSON.parse(JSON.stringify(value));
const catalog = "assets/js/games/catalog.js";

const oldSaves = {
  "game-nonogram": {
    version: 1,
    size: 30,
    current: "level301",
    drafts: {
      heart: { elapsed: 3000, cells: [2, ...Array(24).fill(0)] },
      level301: { elapsed: 4000, cells: Array(900).fill(1) },
    },
    completed: { heart: 2000, level301: 3500 },
  },
  "game-queens": {
    version: 1,
    group: "tutorial",
    current: "lesson-2",
    drafts: {
      "lesson-2": {
        elapsed: 1500,
        cells: [2, ...Array(24).fill(0)],
        hinted: true,
      },
    },
    completed: { "lesson-1": { elapsed: 2000, unaided: 2500 } },
  },
  "game-shikaku": {
    version: 1,
    group: "tutorial",
    current: "tutorial-1",
    drafts: {
      "tutorial-1": [
        [0, 0],
        [1, 2],
      ],
    },
    completed: { "tutorial-2": true },
  },
  "game-number-path": {
    version: 1,
    category: "tutorial",
    current: "tutorial-1",
    drafts: { "tutorial-1": { path: [0, 3], elapsed: 1800 } },
    completed: { "tutorial-2": 2200 },
  },
};
const normalized = {
  ...oldSaves,
  "game-queens": { ...oldSaves["game-queens"], group: "5x5" },
  "game-nonogram": {
    ...oldSaves["game-nonogram"],
    current: null,
    drafts: { heart: oldSaves["game-nonogram"].drafts.heart },
    completed: { heart: 2000 },
    completionStats: { heart: { count: 1, totalElapsed: 2000 } },
    trophyRevision: 2,
    achievements: [],
    achievementDates: {},
  },
};
const ids = Object.keys(oldSaves);
const storageKey = (id) => `worktime.games.${id.slice(5)}.v1`;

function runtime() {
  const requests = [];
  const raw = new Map();
  const storage = {
    getItem: (key) => raw.get(key) ?? null,
    setItem: (key, text) => raw.set(key, text),
    removeItem: (key) => raw.delete(key),
  };
  const app = {
    data: {},
    services: {},
    ui: { loadFeature: async (id) => requests.push(id) },
    isDevelopmentEnabled: () => false,
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    window: { navigator: {}, localStorage: storage, dispatchEvent() {} },
    TextEncoder,
    btoa,
    atob,
    Response,
    Blob,
    CompressionStream,
    DecompressionStream,
    Event,
    setTimeout,
    clearTimeout,
  });
  const load = (file) =>
    vm.runInContext(read(file), context, { filename: file });
  const loaded = new Set();
  async function script(file) {
    if (loaded.has(file)) return;
    requests.push(file);
    load(file);
    loaded.add(file);
  }
  app.services.assets = {
    script,
    async scripts(files) {
      for (const file of files) await script(file);
    },
    async style(file) {
      requests.push(file);
    },
  };
  [
    "assets/js/games/registry.js",
    "assets/js/games/archive-adapters.js",
    "assets/js/services/game-archive.js",
    "assets/js/services/backup-cache.js",
    "assets/js/backup.js",
  ].forEach(load);
  return { app, storage, requests, load };
}

async function verify() {
  const source = runtime();
  // The menu has already loaded the catalog when it asks for summaries.
  // Nonogram counts only IDs present in that catalog.
  const menu = runtime();
  menu.load(catalog);
  const { app, storage, requests } = source;
  const { gameArchive: archive, backup, backupCache } = app.services;
  const manifest = published
    ? JSON.parse(read("resource-manifest.json"))
    : null;
  const shellFiles = new Set(manifest?.shell.map((url) => url.split("?")[0]));
  const viewRuntime = published ? read("assets/js/ui/view-runtime.min.js") : "";
  for (const [id, save] of Object.entries(oldSaves)) {
    const key = storageKey(id);
    assert.equal(archive.keys[id], key);
    menu.storage.setItem(key, JSON.stringify({ ...save, completed: {} }));
    const menuArchive = menu.app.services.gameArchive;
    assert.deepEqual(
      copy(menuArchive.progressSummary(id)),
      { kind: "saved" },
      id,
    );
    storage.setItem(key, JSON.stringify(save));
    menu.storage.setItem(key, JSON.stringify(save));
    assert.deepEqual(
      copy(menuArchive.progressSummary(id)),
      {
        kind: "completed",
        value: Object.keys(normalized[id].completed).length,
      },
      id,
    );
    if (published)
      assert.ok(
        viewRuntime.includes(key),
        `${id}: adapter bundled into the site`,
      );
  }
  assert.deepEqual(menu.requests, [], "menu summaries need no game assets");
  const cache = backupCache.create({
    source: { snapshot: () => ({}), export: () => ({ modules: [] }) },
  });
  const exported = JSON.parse(await cache.capture());
  cache.dispose();
  assert.deepEqual(
    exported.games.games,
    normalized,
    "export restores legacy data",
  );
  const entries = ids.map((id) => app.games.get(id));

  function verifyRulesOnly(app, requests) {
    assert.equal(requests[0], catalog);
    assert.deepEqual(
      new Set(requests.slice(1)),
      new Set(entries.flatMap((entry) => Array.from(entry.rules))),
    );
    for (const { id, rules } of entries) {
      assert.ok(
        app.games.get(id).lazy,
        `${id}: backup leaves the game interface unloaded`,
      );
      assert.deepEqual(
        requests.filter((file) => rules.includes(file)),
        Array.from(rules),
        id,
      );
    }
  }
  verifyRulesOnly(app, requests);

  const destination = runtime();
  const legacyBackup = {
    ...exported,
    games: { ...exported.games, games: oldSaves },
  };
  const text = await backup.encode(JSON.stringify(legacyBackup));
  const imported = await destination.app.services.backup.decode(
    text,
    async (value) => {
      await destination.app.games.prepareArchive(
        Object.keys(value.games.games),
      );
      return destination.app.services.gameArchive.validate(value.games);
    },
  );
  verifyRulesOnly(destination.app, destination.requests);
  await destination.app.services.gameArchive.replace(imported, async () => ({
    persisted: true,
  }));
  for (const [id, save] of Object.entries(normalized))
    assert.deepEqual(
      JSON.parse(destination.storage.getItem(storageKey(id))),
      save,
      id,
    );
  assert.deepEqual(
    copy(destination.app.services.gameArchive.snapshot().games),
    exported.games.games,
  );

  for (const { id, rules, source, style, offline } of entries) {
    if (manifest) {
      const files = manifest.features[id].files;
      for (const file of [
        ...rules,
        source,
        style,
        ...offline,
        ...localeAssets("games"),
      ]) {
        assert.ok(
          files.includes(file),
          `${id}: ${file} missing from its offline package`,
        );
        assert.ok(read(file).length, file);
      }
      for (const file of [...rules, source, style])
        assert.ok(
          !shellFiles.has(file),
          `${id}: ${file} must stay out of the offline shell`,
        );
    }
    const start = destination.requests.length;
    await destination.app.games.load(id);
    assert.deepEqual(destination.requests.slice(start), [
      "game-session",
      style,
      source,
    ]);
    assert.equal(typeof destination.app.games.get(id).create, "function");
    console.log(
      `${id}: lazy launch and legacy backup round trip passed${published ? ", including offline package" : ""}.`,
    );
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
