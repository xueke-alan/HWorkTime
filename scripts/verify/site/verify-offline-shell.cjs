"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ||
    path.join(__dirname, "../../.."),
);
async function startupUpdate() {
  const source = fs.readFileSync(
    path.join(root, "assets/js/services/pwa-install.js"),
    "utf8",
  );
  if (process.argv.includes("--published")) {
    const core = fs.readFileSync(
      path.join(root, "assets/js/ui/core-runtime.min.js"),
      "utf8",
    );
    const startup = fs.readFileSync(
      path.join(root, "assets/js/ui/startup-runtime.min.js"),
      "utf8",
    );
    assert.ok(core.includes('updateViaCache:"none"'), "Worker cache mode");
    assert.ok(core.includes(".update()"), "Worker update check");
    assert.ok(core.includes('"controllerchange"'), "Worker takeover listener");
    assert.ok(startup.includes("pwaInstall.initialize("), "Startup wiring");
  }
  async function start({
    first = false,
    result,
    canReload = true,
    version = "4.1.0",
  } = {}) {
    const previous = new EventTarget();
    const candidate = new EventTarget();
    const workers = new EventTarget();
    const window = new EventTarget();
    const navigator = { serviceWorker: workers };
    const WorkTimeApp = { services: {} };
    let updates = 0,
      reloads = 0;
    const registration = {
      active: first ? null : previous,
      waiting: result === "waiting" ? candidate : null,
      async update() {
        updates++;
        if (result === "offline") throw Error("offline");
        if (result === "installing") this.installing = candidate;
      },
    };
    workers.controller = registration.active;
    workers.register = async (url, options) => {
      assert.equal(url, "./service-worker.js");
      assert.equal(options.updateViaCache, "none");
      return registration;
    };
    window.navigator = navigator;
    window.isSecureContext = true;
    const document = new EventTarget();
    document.getElementById = (id) => {
      assert.equal(id, "siteVersion");
      return { textContent: "4.1.0" };
    };
    vm.runInNewContext(source, {
      WorkTimeApp,
      window,
      navigator,
      document,
      location: { protocol: "https:", reload: () => reloads++ },
      fetch: async (url, options) => {
        assert.equal(url, "./.worktime-installed-version");
        assert.equal(options.cache, "no-store");
        return Response.json({ version });
      },
    });
    WorkTimeApp.services.pwaInstall.initialize({ canReload: () => canReload });
    await new Promise(setImmediate);
    return {
      updates,
      get reloads() {
        return reloads;
      },
      state(value) {
        candidate.state = value;
        candidate.dispatchEvent(new Event("statechange"));
      },
      claim() {
        workers.controller = candidate;
        workers.dispatchEvent(new Event("controllerchange"));
      },
    };
  }
  const update = await start({ result: "installing" });
  assert.equal(update.updates, 1);
  update.state("installed");
  update.state("activating");
  assert.equal(update.reloads, 0, "Wait for the new navigation controller");
  update.claim();
  assert.equal(update.reloads, 0, "Wait for activation to finish after claim");
  update.state("activated");
  update.claim();
  assert.equal(update.reloads, 1, "Reload once after the new shell takes over");

  const waiting = await start({ result: "waiting" });
  assert.equal(waiting.updates, 0);
  waiting.state("activated");
  waiting.claim();
  assert.equal(waiting.reloads, 1);

  const failed = await start({ result: "installing" });
  failed.state("redundant");
  failed.claim();
  assert.equal(failed.reloads, 0);

  const alreadyActive = await start({ version: "4.1.1" });
  assert.equal(
    alreadyActive.reloads,
    1,
    "Recover a stale page after early activation",
  );

  for (const options of [
    {},
    { first: true },
    { result: "offline" },
    { result: "installing", canReload: false },
  ]) {
    const unchanged = await start(options);
    unchanged.state("activated");
    unchanged.claim();
    assert.equal(unchanged.reloads, 0);
  }
}
async function unit() {
  await startupUpdate();
  if (process.argv.includes("--published")) {
    const { version } = require("../../../package.json");
    const { offlineShell } = require("../../lib/offline-shell.cjs");
    const { versionHtml } = require("../../site/version-site.cjs");
    assert.equal(
      fs.readFileSync(path.join(root, "offline-shell.js"), "utf8"),
      offlineShell(root, { published: true, version }),
      "Published cache must match the release version and actual asset bytes",
    );
    for (const entryPath of ["index.html", "tools/convert-backup.html"]) {
      const html = fs.readFileSync(path.join(root, entryPath), "utf8");
      assert.equal(html, versionHtml(html, root, { entryPath }), entryPath);
    }
  }
  const handlers = new Map(),
    stores = new Map();
  const scope = "https://fixture.invalid/WorkTime/";
  let requests = 0,
    activations = 0,
    readingShell = true,
    failure = false,
    quota = false,
    status = 200,
    htmlFallback = "",
    readPack = false,
    corrupt = "",
    permission = "denied",
    writeFailure = false;
  const disk = new Map();
  function folder(prefix = "") {
    return {
      queryPermission: async (options) => {
        assert.equal(options.mode, "readwrite");
        return permission;
      },
      getDirectoryHandle: async (name) => folder(prefix + name + "/"),
      getFileHandle: async (name, { create }) => {
        const file = prefix + name;
        if (!create && !disk.has(file)) throw Error("Not found");
        return {
          getFile: async () => disk.get(file),
          createWritable: async () => {
            let pending;
            return {
              write: async (blob) => {
                pending = blob;
              },
              close: async () => {
                if (writeFailure) throw Error("Write failed");
                disk.set(file, pending);
              },
              abort: async () => {
                pending = null;
              },
            };
          },
        };
      },
    };
  }
  function idbRequest(result) {
    const request = { result };
    queueMicrotask(() => request.onsuccess());
    return request;
  }
  const key = (request) =>
    typeof request === "string" ? request : request.url;
  function assetResponse(body, url) {
    const pathname = new URL(url).pathname;
    const type = pathname.endsWith(".js")
      ? "text/javascript"
      : pathname.endsWith(".css")
        ? "text/css"
        : "text/html";
    return url.includes(htmlFallback) && htmlFallback
      ? new Response("<!doctype html>", {
          headers: { "content-type": "text/html" },
        })
      : new Response(body, { status, headers: { "content-type": type } });
  }
  const cacheFor = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      match: async (request) => store.get(key(request))?.clone(),
      put: async (request, response) => {
        if (quota) throw Error("quota");
        store.set(key(request), response);
      },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (request) => store.delete(key(request)),
    };
  };
  let context;
  context = vm.createContext({
    self: {
      location: { origin: "https://fixture.invalid" },
      registration: { scope },
      clients: { claim: async () => {} },
      skipWaiting: async () => {
        activations++;
      },
      addEventListener: (name, handler) => handlers.set(name, handler),
    },
    importScripts: () =>
      vm.runInContext(
        fs.readFileSync(path.join(root, "offline-shell.js"), "utf8"),
        context,
      ),
    caches: {
      has: async (name) => stores.has(name),
      open: async (name) => cacheFor(name),
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
      async match(request, { cacheName } = {}) {
        for (const name of cacheName ? [cacheName] : stores.keys()) {
          const found = stores.get(name)?.get(key(request));
          if (found) return found.clone();
        }
      },
    },
    fetch: async (request) => {
      if (request.cache === "only-if-cached")
        return new Response(null, { status: 504 });
      requests++;
      if (failure) throw Error("offline");
      const url = key(request);
      const file = new URL(url).pathname.slice(new URL(scope).pathname.length);
      if (readingShell) {
        assert.equal(request.cache, "reload");
        assert.match(new URL(url).searchParams.get("v"), /^[a-f0-9]{16}$/);
      }
      const body =
        (readingShell || readPack) && !url.includes(corrupt || "never-matches")
          ? fs.readFileSync(path.join(root, file))
          : "network";
      return assetResponse(body, url);
    },
    URL,
    Request,
    Response,
    Headers,
    TextEncoder,
    TextDecoder,
    indexedDB: {
      open(name, version) {
        assert.equal(name, "worktime-backup-folder");
        assert.equal(version, 1);
        return idbRequest({
          close() {},
          transaction(store) {
            assert.equal(store, "settings");
            return {
              objectStore: () => ({
                get: (key) => {
                  assert.equal(key, "runtime");
                  return idbRequest({ handle: folder(), layoutVersion: 1 });
                },
              }),
            };
          },
        });
      },
    },
    crypto: require("node:crypto").webcrypto,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(
    fs.readFileSync(path.join(root, "service-worker.js"), "utf8"),
    context,
  );
  const cacheName = context.self.WORKTIME_SHELL.cache;
  async function lifecycle(name) {
    let task;
    handlers.get(name)({
      waitUntil: (value) => {
        task = value;
      },
    });
    await task;
  }
  htmlFallback = "/secondary-runtime.min.js";
  await assert.rejects(lifecycle("install"), /Invalid offline shell resource/);
  htmlFallback = "";
  corrupt = "/index.html";
  await assert.rejects(
    lifecycle("install"),
    /Invalid offline shell resource: index\.html/,
  );
  assert.equal(activations, 0, "Stale HTML must leave the old worker active");
  assert.equal(
    stores.has(cacheName),
    false,
    "Invalid shell must not be cached",
  );
  corrupt = "";
  await lifecycle("install");
  readingShell = false;
  assert.equal(activations, 1, "A verified shell can activate immediately");
  stores.set("worktime-shell-old", new Map());
  stores.set("foreign", new Map());
  await lifecycle("activate");
  assert.deepEqual([...stores.keys()].sort(), ["foreign", cacheName].sort());
  async function fetchAsset(asset, mode, cache) {
    let response;
    const waits = [];
    handlers.get("fetch")({
      request: { url: new URL(asset, scope).href, method: "GET", mode, cache },
      respondWith: (task) => {
        response = task;
      },
      waitUntil: (task) => waits.push(task),
    });
    const result = await response;
    await Promise.all(waits);
    return result;
  }
  const style = "assets/css/probe.css?v=2";
  const cache = cacheFor(cacheName);
  await cache.put(
    new URL("assets/css/probe.css?v=1", scope).href,
    new Response("old"),
  );
  assert.equal(await (await fetchAsset(style)).text(), "network");
  assert.equal(
    (await cache.keys()).some((request) =>
      request.url.endsWith("probe.css?v=1"),
    ),
    false,
  );
  const before = requests;
  assert.equal(await (await fetchAsset(style)).text(), "network");
  assert.equal(
    requests,
    before,
    "content hashes must hit cache without network",
  );
  const installedEntry = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.equal(
    await (await fetchAsset("./", "navigate")).text(),
    installedEntry,
  );
  assert.equal(
    await (await fetchAsset("index.html", "navigate")).text(),
    installedEntry,
  );
  assert.equal(
    requests,
    before,
    "an active worker must keep the installed entry paired with its assets",
  );
  assert.deepEqual(
    await (await fetchAsset(".worktime-installed-version")).json(),
    { version: require("../../../package.json").version },
  );
  const script = "assets/js/ui/probe.js?v=2";
  const scriptUrl = new URL(script, scope).href;
  htmlFallback = "/probe.js";
  assert.equal((await fetchAsset(script)).type, "error");
  assert.equal(await cache.match(scriptUrl), undefined);
  await cache.put(scriptUrl, assetResponse("<!doctype html>", scriptUrl));
  assert.equal((await fetchAsset(script)).type, "error");
  htmlFallback = "";
  assert.equal(await (await fetchAsset(script)).text(), "network");
  assert.equal(
    (await cache.match(scriptUrl)).headers.get("content-type"),
    "text/javascript",
  );
  failure = true;
  assert.equal(
    await (await fetchAsset("./", "navigate")).text(),
    installedEntry,
  );
  assert.equal((await fetchAsset("assets/missing.js")).type, "error");
  failure = false;
  status = 503;
  assert.equal(
    await (await fetchAsset("index.html", "navigate")).text(),
    installedEntry,
  );
  status = 200;
  quota = true;
  assert.equal(await (await fetchAsset("data/weather.json")).text(), "network");
  const outside = requests;
  assert.equal(await fetchAsset("https://other.invalid/test"), undefined);
  assert.equal(
    await fetchAsset("assets/vendor/misty-jungle/test.wasm"),
    undefined,
  );
  assert.equal(requests, outside);
  quota = false;
  const { assets, apps, resources, models } = context.self.WORKTIME_SHELL;
  assert(
    !assets.some((asset) =>
      /\/(game-session\.css|rummikub[^/]*\.js|vocabulary-runtime\.min\.js)/.test(
        asset,
      ),
    ),
  );
  assert.equal(new Set(apps.map((app) => app.id)).size, apps.length);
  const game = apps.find((app) => app.id === "game-2048");
  const worker = apps.find((app) => app.id === "game-rummikub");
  assert(
    worker.files.some((asset) => asset.includes("rummikub/worker-source.js")),
  );
  async function message(action, id) {
    let task, reply;
    handlers.get("message")({
      data: { action, id },
      ports: [
        {
          postMessage: (value) => {
            reply = value;
          },
        },
      ],
      waitUntil: (value) => {
        task = value;
      },
    });
    await task;
    return reply;
  }
  assert.equal(
    (await message("offline:list")).apps.find(({ id }) => id === game.id).ready,
    false,
  );
  assert.equal((await message("offline:download", "absent")).error, true);
  readPack = true;
  const asset = game.files.find((file) => file.includes("/2048.js"));
  corrupt = asset;
  assert.equal((await message("offline:download", game.id)).error, true);
  assert.equal(
    stores.has(game.cache),
    false,
    "An incomplete download cannot leave an installed cache",
  );
  corrupt = "";
  const downloads = await Promise.all([
    message("offline:download", game.id),
    message("offline:download", game.id),
  ]);
  assert(downloads.every((value) => value.ready));
  assert.equal(
    (await message("offline:list")).apps.find(({ id }) => id === game.id).ready,
    true,
  );
  const previousCache = game.cache.replace(/[a-f0-9]{16}$/, "0".repeat(16));
  const installed = stores.get(game.cache);
  stores.set(previousCache, installed);
  stores.delete(game.cache);
  await lifecycle("activate");
  assert.equal(stores.get(previousCache), installed);
  failure = true;
  const content = await (await fetchAsset(asset)).arrayBuffer();
  assert.equal(
    Buffer.from(content).toString(),
    fs.readFileSync(path.join(root, asset.split("?")[0]), "utf8"),
  );
  assert.ok(resources[asset].size > 0);
  const installedUrl = new URL(asset, scope).href;
  installed.set(installedUrl, assetResponse("older bytes", installedUrl));
  assert.equal((await fetchAsset(asset)).type, "error");
  assert.equal((await message("offline:remove", game.id)).ready, false);
  assert.ok(!stores.has(previousCache));
  assert.equal((await fetchAsset(asset)).type, "error");
  failure = false;
  const jungle = apps.find((app) => app.id === "game-jungle");
  const wasm = jungle.files.find((file) => file.endsWith(".wasm"));
  assert.equal((await message("offline:download", jungle.id)).ready, true);
  failure = true;
  assert.equal(
    (await (await fetchAsset(wasm)).arrayBuffer()).byteLength,
    resources[wasm].size,
  );
  assert.equal(stores.get(cacheName).has(new URL(wasm, scope).href), false);
  const kitchen = apps.find(({ id }) => id === "emoji-kitchen");
  const memory = apps.find(({ id }) => id === "game-memory");
  const seed = memory.files.filter(
    (file) => file.startsWith(kitchen.base) && file.endsWith(".webp"),
  );
  assert.equal(seed.length, 24);
  assert.equal(
    assets.filter((file) => file.startsWith(kitchen.base)).length,
    0,
  );
  failure = false;
  assert.equal((await message("offline:download", memory.id)).ready, true);
  failure = true;
  assert.deepEqual(
    Buffer.from(await (await fetchAsset(seed[0])).arrayBuffer()),
    fs.readFileSync(path.join(root, seed[0])),
  );
  failure = false;
  corrupt = kitchen.base + "pack/2.bin";
  assert.equal((await message("offline:download", kitchen.id)).error, true);
  const savedChunks = [...stores.get(kitchen.cache).keys()].filter((url) =>
    url.endsWith(".bin"),
  );
  assert(savedChunks.length > 0);
  assert(
    !(await message("offline:list")).apps.find(({ id }) => id === kitchen.id)
      .ready,
  );
  corrupt = "";
  const beforeResume = requests;
  assert.equal((await message("offline:download", kitchen.id)).ready, true);
  assert.equal(
    requests - beforeResume,
    Math.ceil(kitchen.count / kitchen.perVolume) - savedChunks.length,
  );
  failure = true;
  const beforePictures = requests;
  for (const number of [1, 160, 161, kitchen.count]) {
    const file =
      kitchen.base +
      Math.floor((number - 1) / kitchen.perVolume) +
      "/EK-" +
      String(number).padStart(5, "0") +
      ".webp";
    const image = await fetchAsset(file);
    assert.equal(image.headers.get("content-type"), "image/webp");
    assert.deepEqual(
      Buffer.from(await image.arrayBuffer()),
      fs.readFileSync(path.join(root, file)),
    );
  }
  assert.equal(requests, beforePictures);
  assert.equal((await message("offline:remove", kitchen.id)).ready, false);
  assert(!stores.has(kitchen.cache));
  assert(stores.has(memory.cache));
  const groups = new Map();
  for (const file of models) {
    assert(resources[file]?.hash);
    assert(!assets.includes(file));
    const group = file.split("/")[2];
    groups.set(group, (groups.get(group) || 0) + 1);
  }
  assert.deepEqual(Object.fromEntries(groups), {
    mahjong: 12,
    pikafish: 1,
    stockfish: 1,
    rapfi: 4,
    katago: 1,
    scan: 1,
    utttai: 1,
    douzero: 3,
    aeroplane: 1,
    "overtime-ocr": 2,
  });
  const [detection, recognition] = models.filter((file) =>
    file.endsWith(".tar"),
  );
  const diskPath = (file) => "models/" + file.split("/").slice(2).join("/");
  function modelKey(file) {
    const url = new URL(file, scope);
    url.searchParams.set("sha256", resources[file].hash);
    return url.href;
  }
  failure = false;
  const beforeModels = requests;
  const [coldProbe, ...warmed] = await Promise.all([
    fetchAsset(detection, "same-origin", "only-if-cached"),
    fetchAsset(detection),
    fetchAsset(detection),
  ]);
  assert.equal(coldProbe.type, "error");
  assert(warmed.every((response) => response.status === 200));
  assert.equal(
    requests,
    beforeModels + 1,
    "Concurrent model requests share a download",
  );
  const modelCache = stores.get("worktime-models-v1");
  assert(modelCache.has(modelKey(detection)));
  assert.equal(disk.size, 0);
  permission = "granted";
  failure = true;
  const beforePromotion = requests;
  assert.equal(
    (await fetchAsset(detection, "same-origin", "only-if-cached")).status,
    200,
  );
  assert.equal(requests, beforePromotion);
  assert.equal(disk.get(diskPath(detection)).size, resources[detection].size);
  assert(!modelCache.has(modelKey(detection)));
  assert.equal(
    (await fetchAsset(detection, "same-origin", "only-if-cached")).status,
    200,
  );
  assert.equal(requests, beforePromotion);

  failure = false;
  disk.set(diskPath(detection), new Blob(["obsolete"]));
  corrupt = detection;
  assert.equal((await fetchAsset(detection)).type, "error");
  assert.equal(await disk.get(diskPath(detection)).text(), "obsolete");
  corrupt = "";
  assert.equal((await fetchAsset(detection)).status, 200);
  assert.equal(disk.get(diskPath(detection)).size, resources[detection].size);

  writeFailure = true;
  assert.equal((await fetchAsset(recognition)).status, 200);
  assert(!disk.has(diskPath(recognition)));
  assert(modelCache.has(modelKey(recognition)));
  writeFailure = false;
  assert.equal((await fetchAsset(recognition)).status, 200);
  assert.equal(
    disk.get(diskPath(recognition)).size,
    resources[recognition].size,
  );

  const mahjong = models.find((file) => file.endsWith("r2600.onnx.06"));
  const legacyMahjong = cacheFor("worktime-mahjong-resources-v1");
  await legacyMahjong.put(
    modelKey(mahjong),
    new Response(fs.readFileSync(path.join(root, mahjong))),
  );
  failure = true;
  const beforeMahjong = requests;
  assert.equal(
    (await fetchAsset(mahjong)).headers.get("X-WorkTime-Model-Resource"),
    "1",
  );
  assert.equal(
    disk.get("game/mahjong/hangzhou/r2600.onnx.06").size,
    resources[mahjong].size,
  );
  assert.equal(requests, beforeMahjong);
  const newShard = models.find((file) => file.endsWith("kdens0.onnx"));
  failure = false;
  const streamed = await fetchAsset(newShard);
  assert.equal(streamed.headers.get("X-WorkTime-Model-Resource"), "1");
  assert.equal(
    (await streamed.arrayBuffer()).byteLength,
    resources[newShard].size,
  );
  assert.equal(
    disk.get("game/mahjong/kdens0.onnx").size,
    resources[newShard].size,
  );

  const aeroplane = apps.find(({ id }) => id === "game-aeroplane");
  const aeroplaneModel = models.find((file) =>
    file.includes("aeroplane/model.js"),
  );
  assert.equal((await message("offline:download", aeroplane.id)).ready, true);
  assert.ok(disk.has("game/aeroplane/model.js"));
  await message("offline:remove", aeroplane.id);
  failure = true;
  const retry = new URL(aeroplaneModel, scope);
  retry.searchParams.set("retry", "1");
  const retryResponse = await fetchAsset(retry);
  assert.equal(retryResponse.headers.get("Content-Type"), "text/javascript");
  assert.match(await retryResponse.text(), /aeroplaneModel/);
  console.log(
    "Offline shell: startup updates, verified precache, app downloads, model integrity and cache fallback passed.",
  );
}
async function browser() {
  require("../../lib/browser-test-setup.cjs");
  const { chromium } = require("playwright");
  const { startupServer } = require("../../lib/startup-test-server.cjs");
  const server = await startupServer(root);
  let instance;
  try {
    instance = await chromium.launch({
      channel: process.env.WORKTIME_BROWSER_CHANNEL || "msedge",
      headless: true,
    });
    const context = await instance.newContext({
      locale: "zh-CN",
      reducedMotion: "reduce",
    });
    // Simulate going offline before the deferred settings runtime is warmed.
    await context.addInitScript(() => {
      window.requestIdleCallback = () => 1;
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Engine caches have independent tests; keep this test focused on the installed shell.
    await context.route(
      /\/assets\/vendor\/(pikafish|utttai|rapfi|misty-jungle)\//,
      (route) => route.abort(),
    );
    await page.goto(server.url);
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.appState === "ready" &&
        !document.documentElement.classList.contains("app-loading"),
    );
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.equal(
      await page.locator('script[src*="secondary-runtime.min.js"]').count(),
      0,
    );
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.appState === "ready" &&
        !document.documentElement.classList.contains("app-loading"),
    );
    assert.ok((await page.locator(".day[data-date]").count()) >= 28);
    const settings = page.locator("#settingsPane");
    const settingsButton = page.locator("#pageSettingsOpen");
    await settingsButton.click();
    await page
      .locator('#settingsPane:visible, [data-secondary-status="failed"]')
      .first()
      .waitFor();
    assert.equal(
      await settings.isVisible(),
      true,
      "settings must open offline before the secondary runtime has warmed",
    );
    await settingsButton.click();
    await settings.waitFor({ state: "hidden" });
    await require("../../lib/workspace-menu-test-helpers.cjs").selectWorkspaceCommand(
      page,
      "analysis",
    );
    await page.locator("#analysisPlot").waitFor({ state: "visible" });
    assert.equal(await page.locator('link[href*="analysis.css"]').count(), 1);
    assert.deepEqual(errors, []);
    console.log(
      "HTTP shell installed, reloaded offline and opened deferred settings and analysis: " +
        root,
    );
  } finally {
    await instance?.close();
    await server.close();
  }
}
async function verify() {
  await unit();
  if (!process.argv.includes("--unit")) await browser();
}
if (require.main === module)
  verify().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
module.exports = { unit };
