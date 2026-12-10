"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash, webcrypto } = require("node:crypto");
const Zip = require("jszip");

const root = path.resolve(__dirname, "../../..");
const gamesManifest = require("../../../src/games/manifest.json");
const asset = gamesManifest["game-pocket-pet"].publishedArchive.file;
const url = "https://fixture.invalid/HWorkTime/" + asset;
const source = fs.readFileSync(
  path.join(root, "assets/js/services/pocket-pet-pack.js"),
  "utf8",
);
const flush = () => new Promise(setImmediate);
const name = "resources/img/character/fixture.png";
const fixture = Buffer.from("fixture");
const edition = "prefetch-test";
const hash = createHash("sha1")
  .update(`blob ${fixture.length}\0`)
  .update(fixture)
  .digest("hex");
const manifest = { [name]: hash };
const entryKey = new URL(url.slice(0, -4) + "/" + name);
entryKey.searchParams.set("edition", edition);
const markerKey = new URL(url.slice(0, -4) + "/edition");
markerKey.searchParams.set("edition", edition);
let archive;

function setup({
  stored = new Map(),
  response,
  navigator = {},
  worker,
  timers,
} = {}) {
  const window = new EventTarget();
  const document = new EventTarget();
  const requests = [];
  const idle = [];
  const matches = [];
  const cache = {
    async keys() {
      return [...stored.keys()].map((url) => ({ url }));
    },
    async match(key) {
      matches.push(key);
      return stored.get(key)?.clone();
    },
    async put(key, value) {
      stored.set(key, value);
    },
    async delete(key) {
      return stored.delete(key);
    },
  };
  const games = {
    pocketOfflineData: { edition, manifest, mediaArchive: asset },
  };
  let context;
  const services = {
    resources: { managed: () => Boolean(worker) },
    assets: {
      url: (file) => new URL(file, "https://fixture.invalid/HWorkTime/").href,
      whenIdle: async () => {},
      async script(file) {
        if (file.endsWith("media-install.js"))
          vm.runInContext(
            fs.readFileSync(path.join(root, file), "utf8"),
            context,
          );
      },
    },
    backgroundActivity: {
      whenIdle: ({ signal }) =>
        new Promise((resolve) => {
          idle.push(() => {
            assert.equal(signal.aborted, false);
            resolve();
          });
        }),
    },
  };
  context = vm.createContext({
    WorkTimeApp: { games, services },
    window,
    document,
    navigator: worker
      ? { ...navigator, serviceWorker: { controller: worker } }
      : navigator,
    ...timers,
    location: { protocol: "https:" },
    caches: { open: async () => cache, has: async () => stored.size > 0 },
    AbortController,
    Blob,
    URL,
    Response,
    crypto: webcrypto,
    PocketPetZip: Zip,
    async fetch(key, { priority, signal }) {
      assert.equal(key, url);
      assert.equal(signal.aborted, false);
      requests.push(priority);
      return response ? response() : new Response(archive);
    },
  });
  vm.runInContext(source, context);
  return {
    window,
    requests,
    matches,
    pack: services.pocketPetPack,
    ready: () => document.dispatchEvent(new Event("worktime:ready")),
    async release() {
      assert.equal(idle.length, 1);
      idle.shift()();
      await flush();
    },
  };
}

async function verifyWorkerTiming(stored) {
  let now = 0;
  let deadline;
  let post;
  const worker = {
    postMessage(_request, [port]) {
      post = port.postMessage;
    },
  };
  const timers = {
    performance: { now: () => now },
    setTimeout(fn, delay) {
      return (deadline = { fn, delay });
    },
    clearTimeout() {},
    MessageChannel: class {
      constructor() {
        this.port1 = { close() {} };
        this.port2 = { postMessage: (data) => this.port1.onmessage({ data }) };
      }
    },
  };
  const cached = setup({ stored, worker, timers });
  const cacheTiming = {};
  assert.equal(
    await (await cached.pack.get("high", cacheTiming)).get(name).text(),
    "fixture",
  );
  assert.equal(cacheTiming.serviceWorker.status, "skippedCacheHit");
  assert.equal(cacheTiming.path, "pageCache");
  assert.equal(cacheTiming.read.browserFiles, 1);
  assert.equal(
    post,
    undefined,
    "complete cache does not send a Service Worker request",
  );
  assert.equal(
    deadline,
    undefined,
    "complete cache does not start the ack timer",
  );
  assert.deepEqual(cached.requests, []);

  const silent = setup({ worker, timers });
  const fallback = {};
  const opened = silent.pack.get("high", fallback);
  await flush();
  assert.equal(deadline.delay, 3000);
  now = 3000;
  deadline.fn();
  assert.equal(await (await opened).get(name).text(), "fixture");
  assert.equal(fallback.serviceWorker.status, "ackTimeout");
  assert.equal(fallback.serviceWorker.ackWaitMs, 3000);
  assert.equal(fallback.path, "pageInstaller");
  assert.equal(fallback.read.browserFiles, 0);
  assert.deepEqual(silent.requests, ["high"]);

  const ready = setup({
    stored: new Map([[markerKey.href, new Response(edition)]]),
    worker,
    timers,
  });
  const details = {};
  const active = ready.pack.get("high", details);
  await flush();
  now += 12;
  post({ accepted: true });
  assert.equal(deadline.delay, 60000);
  now += 38;
  post({
    files: [[name, new Blob([fixture])]],
    timing: { browserFiles: 1, browserCacheReadMs: 38 },
  });
  assert.equal(await (await active).get(name).text(), "fixture");
  assert.equal(details.serviceWorker.status, "ok");
  assert.equal(details.serviceWorker.ackWaitMs, 12);
  assert.equal(details.serviceWorker.replyWaitMs, 38);
  assert.equal(details.read.browserCacheReadMs, 38);
  assert.deepEqual(
    ready.requests,
    [],
    "incomplete page cache can still use the worker's media",
  );

  const unavailable = setup({ worker, timers });
  const unsupported = {};
  const olderCache = unavailable.pack.get("high", unsupported);
  await flush();
  now += 2;
  post({ unsupported: true });
  assert.equal(await (await olderCache).get(name).text(), "fixture");
  assert.equal(unsupported.serviceWorker.status, "unsupported");
  assert.equal(unsupported.serviceWorker.ackWaitMs, 2);
  assert.equal(unsupported.path, "pageInstaller");
}

async function verify() {
  archive = await new Zip()
    .file(name, fixture)
    .generateAsync({ type: "nodebuffer" });
  const stored = new Map();
  let complete;
  const response = new Promise((resolve) => (complete = resolve));
  const app = setup({ response: () => response, stored });
  assert.deepEqual(app.requests, []);
  app.ready();
  await app.release();
  assert.deepEqual(app.requests, []);
  await app.release();
  assert.deepEqual(app.requests, ["low"]);
  const foreground = app.pack.get();
  assert.equal(stored.size, 0);
  complete(new Response(archive));
  const blob = (await foreground).get(name);
  assert.equal(await blob.text(), "fixture");
  assert.deepEqual(app.requests, ["low"]);
  await flush();
  assert.equal(await stored.get(entryKey.href).clone().text(), "fixture");
  assert.equal(stored.has(url), false, "only extracted entries are persisted");

  const reopened = setup({ stored, navigator: { onLine: false } });
  const cacheDetails = {};
  const cachedFiles = await reopened.pack.get("high", cacheDetails);
  assert.equal(await cachedFiles.get(name).text(), "fixture");
  assert.equal(cacheDetails.read.browserFiles, 1);
  assert.equal(cacheDetails.read.zipSource, undefined);
  const matchesAfterLoad = reopened.matches.length;
  const reuse = {};
  assert.equal(await reopened.pack.get("high", reuse), cachedFiles);
  assert.equal(reuse.path, "pageMemory");
  assert.equal(
    reopened.matches.length,
    matchesAfterLoad,
    "reopening in the same page reuses the extracted files",
  );
  await verifyWorkerTiming(stored);
  assert.deepEqual(reopened.requests, []);
  const legacy = new Map([[url, new Response(archive)]]);
  const upgraded = setup({ stored: legacy });
  assert.equal(await (await upgraded.pack.get()).get(name).text(), "fixture");
  await flush();
  assert.equal(
    legacy.has(url),
    false,
    "a legacy ZIP is removed only after expansion",
  );
  assert.deepEqual(upgraded.requests, []);

  const offline = { onLine: false };
  const reconnect = setup({ navigator: offline });
  reconnect.ready();
  offline.onLine = true;
  reconnect.window.dispatchEvent(new Event("online"));
  await reconnect.release();
  assert.deepEqual(reconnect.requests, []);
  await reconnect.release();
  assert.deepEqual(reconnect.requests, ["low"]);

  const saveData = setup({ navigator: { connection: { saveData: true } } });
  saveData.ready();
  assert.deepEqual(saveData.requests, []);
  assert.ok(await saveData.pack.get());
  assert.deepEqual(saveData.requests, ["high"]);
  saveData.window.dispatchEvent(new Event("pagehide"));
  assert.equal(await saveData.pack.get(), null);

  let fail = true;
  const retry = setup({
    response: () =>
      fail
        ? new Response("<html></html>", {
            headers: { "content-type": "text/html" },
          })
        : new Response(archive),
  });
  await assert.rejects(retry.pack.get(), /unavailable/);
  fail = false;
  assert.equal(await (await retry.pack.get()).get(name).text(), "fixture");
  assert.deepEqual(retry.requests, ["high", "high"]);

  if (process.argv.includes("--published")) {
    const site = path.join(root, "_site");
    const startup = fs.readFileSync(
      path.join(site, "assets/js/ui/core-runtime.min.js"),
      "utf8",
    );
    assert.ok(startup.includes("pocketPetPack"));
    const offline = { WorkTimeApp: { games: {} } };
    vm.runInNewContext(
      fs.readFileSync(
        path.join(site, "assets/vendor/pocket-companion/offline-data.js"),
        "utf8",
      ),
      offline,
    );
    assert.equal(
      offline.WorkTimeApp.games.pocketOfflineData.mediaArchive,
      asset,
    );
    const resources = JSON.parse(
      fs.readFileSync(path.join(site, "resource-manifest.json"), "utf8"),
    );
    assert.equal(resources.features["game-pocket-pet"].archive, asset);
    const shell = { self: {} };
    vm.runInNewContext(
      fs.readFileSync(path.join(site, "offline-shell.js"), "utf8"),
      shell,
    );
    assert.equal(
      shell.self.WORKTIME_SHELL.version,
      require("../../../package.json").version,
    );
    assert.ok(!shell.self.WORKTIME_SHELL.assets.includes(asset));
  }
  console.log(
    "Pocket Companion archive idle download, cache and retry passed.",
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
