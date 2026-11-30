"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const tick = () => new Promise(setImmediate);
async function verify() {
  const handlers = new Map();
  const warmed = [];
  const idleWaiters = [];
  let idleAllowed = true;
  const games = [
    {
      id: "game-snake",
      rules: ["snake-rules.js"],
      style: "snake.css",
      source: "snake.js",
      prefetchBytes: 128 * 1024,
    },
    {
      id: "game-puzzle",
      rules: ["puzzle-rules.js"],
      style: "puzzle.css",
      source: "puzzle.js",
      prefetchBytes: 250 * 1024,
    },
    {
      id: "game-chess",
      rules: [],
      style: "chess.css",
      source: "chess.js",
      prefetchBytes: 32 * 1024,
    },
  ];
  const context = vm.createContext({
    AbortController,
    setTimeout,
    clearTimeout,
    document: { hidden: false },
    navigator: {
      onLine: true,
      connection: { saveData: false, effectiveType: "4g" },
    },
    location: { protocol: "https:" },
    window: {
      addEventListener: (name, handler) => handlers.set(name, handler),
    },
    WorkTimeApp: {
      games: { resources: () => games },
      services: {
        backgroundActivity: {
          whenIdle: () =>
            idleAllowed
              ? Promise.resolve()
              : new Promise((resolve) => idleWaiters.push(resolve)),
        },
        assets: {
          whenIdle: async () => {},
          prefetch: async (file, style) => {
            assert.equal(style, file.endsWith(".css"));
            warmed.push(file);
          },
        },
      },
    },
  });
  const source = (file) =>
    fs.readFileSync(path.join(__dirname, "../../../assets/js", file), "utf8");
  vm.runInContext(source("services/game-prefetch.js"), context);
  const scheduler = context.WorkTimeApp.services.gamePrefetch;
  const current = () => true;
  await tick();
  assert(!source("startup.js").includes("game-prefetch.js"));
  assert.deepEqual(
    warmed,
    [],
    "Work-only sessions fetch no optional game assets",
  );

  context.navigator.connection.saveData = true;
  scheduler.select("game-snake", current);
  context.navigator.connection.saveData = false;
  context.navigator.connection.effectiveType = "2g";
  scheduler.select("game-snake", current);
  context.navigator.connection.effectiveType = "4g";
  context.location.protocol = "file:";
  scheduler.select("game-snake", current);
  context.location.protocol = "https:";
  assert.deepEqual(warmed, [], "Save-data, 2G and file sessions skip prefetch");

  idleAllowed = false;
  scheduler.select("game-chess", current);
  scheduler.select("game-snake", current);
  await tick();
  assert.deepEqual(warmed, []);
  idleAllowed = true;
  idleWaiters.splice(0).forEach((resolve) => resolve());
  await tick();
  assert.deepEqual(warmed, ["snake-rules.js", "snake.css", "snake.js"]);
  scheduler.select("game-snake", current);
  await tick();
  assert.equal(warmed.length, 3, "A completed game is not prefetched twice");

  idleAllowed = false;
  scheduler.select("game-puzzle", current);
  scheduler.cancel();
  idleAllowed = true;
  idleWaiters.splice(0).forEach((resolve) => resolve());
  await tick();
  assert.equal(warmed.length, 3, "Foreground launch cancels queued work");
  scheduler.select("game-puzzle", () => false);
  await tick();
  assert.equal(warmed.length, 3, "A closed menu cannot trigger a download");
  scheduler.select("game-puzzle", current);
  await tick();
  assert.deepEqual(warmed.slice(3), [
    "puzzle-rules.js",
    "puzzle.css",
    "puzzle.js",
  ]);
  scheduler.select("game-chess", current);
  await tick();
  assert.equal(warmed.length, 6, "The page cannot exceed its prefetch budget");
  handlers.get("pagehide")();
  scheduler.select("game-chess", current);
  await tick();
  assert.equal(warmed.length, 6);
  vm.runInContext(
    fs.readFileSync(
      path.join(
        __dirname,
        "../../../assets/js/services/background-activity.js",
      ),
      "utf8",
    ),
    context,
  );
  const idle = context.WorkTimeApp.services.backgroundActivity;
  let finishLoad;
  const engine = idle.trackModel({
    load: () =>
      new Promise((resolve) => {
        finishLoad = resolve;
      }),
    search: () => Promise.reject(Error("cancelled search")),
  });
  let time = 0;
  const timers = new Set();
  context.Date = class extends Date {
    static now() {
      return time;
    }
  };
  context.setTimeout = (fn) => {
    timers.add(fn);
    return fn;
  };
  context.clearTimeout = (fn) => timers.delete(fn);
  context.document.readyState = "complete";
  context.document.documentElement = { classList: { contains: () => false } };
  context.document.body = { classList: { contains: () => false } };
  context.document.querySelector = () => null;
  context.window.removeEventListener = () => {};
  context.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  async function advance() {
    time += 2100;
    const pending = [...timers];
    timers.clear();
    pending.forEach((fn) => fn());
    await tick();
  }
  idle.start();
  await advance();
  await idle.whenIdle();
  const loading = engine.load();
  let open = false;
  const wait = idle.whenIdle().then(() => {
    open = true;
  });
  await advance();
  assert(!open, "Active model loading gates background tasks");
  const finishOther = idle.beginModelTask();
  finishLoad();
  await loading;
  await advance();
  assert(!open, "One completed task cannot release another model");
  finishOther();
  await advance();
  await wait;
  await assert.rejects(engine.search(), /cancelled search/);
  await advance();
  await idle.whenIdle();
  idle.dispose();
  let downloadCount = 0,
    idleRequested = false;
  const jungleContext = vm.createContext({
    URL,
    AbortSignal,
    Blob,
    crypto: require("node:crypto").webcrypto,
    document: { baseURI: "https://example.com/" },
    fetch: async () => {
      downloadCount++;
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) };
    },
    WorkTimeApp: {
      data: {},
      services: { assets: { script: async () => {} } },
      games: {
        mistyJungleResources: {
          name: "engine.wasm",
          size: 0,
          hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        },
      },
    },
  });
  vm.runInContext(
    fs.readFileSync(
      path.join(__dirname, "../../../assets/js/games/jungle-resources.js"),
      "utf8",
    ),
    jungleContext,
  );
  const jungle = jungleContext.WorkTimeApp.games.jungleResources;
  const background = jungle.load("low", () => {
    idleRequested = true;
    return new Promise(() => {});
  });
  await tick();
  assert(idleRequested);
  assert.equal(downloadCount, 0);
  const foreground = jungle.load();
  await tick();
  assert.equal(
    downloadCount,
    1,
    "Foreground Jungle loading releases the shared idle wait without duplicating downloads",
  );
  const buffers = await Promise.all([background, foreground]);
  assert.notEqual(
    buffers[0],
    buffers[1],
    "Workers receive independent buffers",
  );
  console.log(
    "Game prefetch: selection, save-data, cancellation, budget and foreground engine deduplication passed.",
  );
}
if (require.main === module)
  verify().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
module.exports = { verify };
