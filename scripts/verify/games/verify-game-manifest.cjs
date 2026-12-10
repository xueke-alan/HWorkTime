"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const manifest = require("../../../src/games/manifest.json");
const {
  extraGameAssets,
  localeAssets,
  offlineResources,
} = require("../../lib/offline-resources.cjs");

const workspace = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const root = published ? path.join(workspace, "_site") : workspace;
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const clone = (value) => JSON.parse(JSON.stringify(value));
const catalog = "assets/js/games/catalog.js";

const config = { mode: "local", human: 1, difficulty: "normal", path: [] };
const state = (state) => ({ version: 1, state });
const emptyLevels = { version: 1, current: null, drafts: {}, completed: {} };
const poker = { version: 1, seed: 218, actions: [], history: [[1000, 10]] };
const fixtures = {
  "game-hanzi-search": () => ({ version: 1, bestTimes: { "easy-日目": 1700 } }),
  "game-pocket-pet": () => ({
    version: 1,
    name: "小安",
    sleeping: false,
    ageMs: 1000,
    lastAt: 2000,
    stats: { hunger: 60, energy: 45, cleanliness: 50, happiness: 72 },
  }),
  "game-tamaweb": () => ({
    format: "tamaweb-1.15.3",
    data: {
      pet: { name: "小安", sprite: "default", stats: { hunger: 60 } },
      last_time: 3000,
    },
  }),
  "game-mine-survey": () => ({ version: 1, best: 1580, checkpoint: null }),
  "game-mahjong": () => ({
    version: 1,
    mode: "riichi",
    tables: {
      riichi: { version: 1, mode: "riichi", seed: 33, salt: 18, moves: [] },
    },
  }),
  "game-2048": () => ({
    ...state({
      board: [2, 4, ...Array(14).fill(0)],
      score: 4,
      continued: false,
    }),
    best: 12,
    previous: null,
  }),
  "game-twenty-four": ({ games }) => ({
    ...state(games.twentyFourRules.create()),
    highestLevel: 1,
    best: 0,
  }),
  "game-gem-match": ({ games }) => {
    const { challenge, ...legacy } = games.gemMatchRules.create();
    return { ...state(legacy), best: 60 };
  },
  "game-watermelon": () => 3400,
  "game-minesweeper": ({ games }) => ({
    ...state(games.minesweeperRules.create()),
    elapsed: 0,
    manualPaused: false,
    stats: Object.fromEntries(
      Object.keys(games.minesweeperRules.levels).map((level) => [
        level,
        { wins: 1, best: 13000 },
      ]),
    ),
  }),
  "game-snake": ({ games }) => ({
    ...state(games.snakeRules.create()),
    best: Object.fromEntries(
      Object.keys(games.snakeRules.modes).map((mode) => [mode, 20]),
    ),
  }),
  "game-tetris": () => ({ ...state(null), best: 0, aiBest: 2200 }),
  "game-sudoku": () => ({ ...emptyLevels, group: "fog" }),
  "game-jump": () => 176,
  "game-ball-sort": () => ({ ...emptyLevels, chapter: 0 }),
  "game-screw-sort": ({ data }) => {
    const level = data.screwSort[0].id;
    return {
      ...emptyLevels,
      current: level,
      drafts: { [level]: { path: [], elapsed: 800 } },
    };
  },
  "game-bubble-shooter": () => ({ version: 1, best: 3800 }),
  "game-zuma": () => 2900,
  "game-sokoban": () => ({ ...emptyLevels, chapter: 0 }),
  "game-link": () => ({
    state: null,
    best: { zen: 120, quest: 230, tide: 110 },
  }),
  "game-memory": ({ games }) => ({
    ...state(games.memoryRules.create()),
    best: {},
  }),
  "game-spider-solitaire": ({ games }) =>
    games.spiderRules.encode(games.spiderRules.create()),
  "game-garden": ({ games }) => ({
    ...state(games.gardenRules.create(0, 123)),
    previous: null,
    records: [3],
  }),
  "game-tank": () => ({ best: 2100, custom: null, muted: true }),
  "game-xiangqi": () => emptyLevels,
  "game-chess": () =>
    state({ difficulty: "normal", human: 1, undosRemaining: 4, path: [] }),
  "game-gomoku": () => emptyLevels,
  "game-go": () => state({ ...config, size: 9 }),
  "game-draughts": () => state(config),
  "game-chinese-checkers": () => state(config),
  "game-junqi": () => state({ ...config, seed: 42 }),
  "game-reversi": () => state(config),
  "game-connect-four": () => state({ ...config, mode: "ai" }),
  "game-battleship": ({ games }) => {
    const rules = games.battleshipRules;
    return state(rules.encode(rules.create("local", "single", "normal")));
  },
  "game-sliding-puzzle": ({ games }) => ({
    version: 1,
    size: 3,
    sessions: { 3: games.slidingPuzzleRules.create(3, () => 0.4) },
    best: { 3: { moves: 18, time: 2100 } },
  }),
  "game-klotski": ({ games, data }) => {
    const level = data.klotski[0];
    return {
      ...emptyLevels,
      chapter: 0,
      classics: false,
      current: level.id,
      drafts: { [level.id]: games.klotskiRules.create(level) },
    };
  },
  "game-lights-out": ({ games, data }) => {
    const level = data.lightsOut[0];
    return {
      ...emptyLevels,
      chapter: 0,
      current: level.id,
      drafts: { [level.id]: games.lightsOutRules.create(level) },
    };
  },
  "game-jungle": () => state(config),
  "game-ultimate-ttt": () => state({ ...config, chain: false, path: [0] }),
  "game-dots-and-boxes": () => state({ ...config, size: 3, path: [0] }),
  "game-quoridor": () => state(config),
  "game-uno": ({ games }) => state(games.unoRules.create()),
  "game-paodekuai": () => poker,
  "game-doudizhu": () => poker,
  "game-rummikub": ({ games }) => ({
    ...state(games.rummikubRules.create(4, "normal", 3, false)),
    layout: [],
  }),
  "game-aeroplane": ({ games }) => state(games.aeroplaneRules.create()),
  "game-breakout": () => 2740,
  "game-billiards": ({ games }) => state(games.billiardsRules.create()),
};

function runtime() {
  const requests = [];
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, text) => data.set(key, text),
    removeItem: (key) => data.delete(key),
  };
  const app = {
    data: {},
    services: {},
    ui: { loadFeature: async (id) => requests.push(id) },
    isDevelopmentEnabled: () => true,
  };
  const window = {
    navigator: {},
    localStorage: storage,
    dispatchEvent() {},
    addEventListener() {},
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    window,
    TextEncoder,
    btoa,
    atob,
    Response,
    Blob,
    CompressionStream,
    DecompressionStream,
    Event,
    URL,
    setTimeout,
    clearTimeout,
  });
  const load = (file) =>
    vm.runInContext(read(file), context, { filename: file });
  const loaded = new Set();
  async function script(file, options) {
    if (loaded.has(file)) return;
    requests.push(file);
    load(file);
    if (options?.validate) assert.ok(options.validate(), file);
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
    "assets/js/backup.js",
  ].forEach(load);
  return { app, storage, requests, script };
}

async function verify(ids) {
  const offline = new Map(
    offlineResources(root).map((game) => [game.id, game.assets]),
  );
  const site = published && JSON.parse(read("resource-manifest.json"));
  const shell = new Set(site ? site.shell.map((url) => url.split("?")[0]) : []);
  const source = runtime();
  await source.script(catalog);
  const { gameArchive, backup } = source.app.services;
  const archive = {
    type: "worktime-games",
    version: 1,
    exportedAt: "2026-11-01T00:00:00.000Z",
    games: {},
  };
  for (const id of ids) {
    const definition = manifest[id];
    const entry = source.app.games.get(id);
    assert.ok(entry?.lazy, id);
    assert.deepEqual(clone(entry.rules), definition.rules, id);
    for (const file of [
      ...entry.rules,
      entry.play ?? entry.source,
      entry.style,
      ...extraGameAssets(root, id),
      ...localeAssets("games"),
    ]) {
      assert.ok(
        offline.get(id).includes(file),
        `${id}: missing offline asset ${file}`,
      );
      if (published)
        assert.ok(
          site.features[id].files.includes(file) || shell.has(file),
          `${id}: missing published file ${file}`,
        );
      assert.ok(read(file).length, file);
    }
    if (!definition.archive?.storageKey) continue;
    const before = source.requests.length;
    await source.app.games.prepareArchive([id]);
    assert.deepEqual(
      source.requests.slice(before),
      definition.rules.filter(
        (file) => !source.requests.slice(0, before).includes(file),
      ),
      id,
    );
    assert.ok(
      source.app.games.get(id).lazy,
      `${id}: archive does not launch the game`,
    );
    assert.equal(gameArchive.keys[id], definition.archive.storageKey);
    assert.equal(
      typeof fixtures[id],
      "function",
      `${id}: missing v1 archive fixture`,
    );
    archive.games[id] = clone(fixtures[id](source.app));
    source.storage.setItem(
      gameArchive.keys[id],
      JSON.stringify(archive.games[id]),
    );
    for (const [alias, key] of Object.entries(
      definition.archive.aliases ?? {},
    )) {
      assert.equal(gameArchive.keys[alias], key);
      archive.games[alias] = clone(fixtures[alias](source.app));
      source.storage.setItem(key, JSON.stringify(archive.games[alias]));
    }
  }
  const exported = clone(gameArchive.snapshot().games);
  assert.deepEqual(
    Object.keys(exported).sort(),
    Object.keys(archive.games).sort(),
  );
  const destination = runtime();
  const destinationArchive = destination.app.services.gameArchive;
  const legacy = await backup.encode(JSON.stringify(archive));
  const imported = await destination.app.services.backup.decode(
    legacy,
    async (value) => {
      await destination.app.games.prepareArchive(Object.keys(value.games));
      return destinationArchive.validate(value);
    },
    { allowGameArchive: true },
  );
  await destinationArchive.replace(imported, async () => ({ persisted: true }));
  assert.deepEqual(clone(destinationArchive.snapshot().games), exported);
  for (const id of ids) {
    const entry = source.app.games.get(id);
    const before = source.requests.length;
    await source.app.games.load(id);
    const requested = source.requests.slice(before);
    assert.equal(requested.at(-1), entry.play ?? entry.source);
    assert.ok(requested.includes(entry.style), id);
    assert.equal(typeof source.app.games.get(id).create, "function", id);
  }
  console.log(
    `${ids.length} games passed offline asset and lazy launch checks; ${Object.keys(exported).length} v1 saves passed export/import.`,
  );
}

const ids = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
verify(
  ids.length
    ? ids
    : Object.keys(manifest).filter(
        (id) => fixtures[id] || manifest[id].archive?.service,
      ),
).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
