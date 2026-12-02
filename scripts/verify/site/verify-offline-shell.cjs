"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ||
    path.join(__dirname, "../../.."),
);
async function unit() {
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
    failure = false,
    quota = false,
    status = 200,
    htmlFallback = "",
    readPack = false,
    corrupt = "";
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
      addAll: async (requests) => {
        for (const { url, cache } of requests) {
          assert.equal(cache, "reload");
          store.set(url, assetResponse("shell:" + url, url));
        }
      },
    };
  };
  let context;
  context = vm.createContext({
    self: {
      location: { origin: "https://fixture.invalid" },
      registration: { scope },
      clients: { claim: async () => {} },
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
      requests++;
      if (failure) throw Error("offline");
      const url = key(request);
      const file = new URL(url).pathname.slice(new URL(scope).pathname.length);
      const body =
        readPack && !url.includes(corrupt || "never-matches")
          ? fs.readFileSync(path.join(root, file))
          : "network";
      return assetResponse(body, url);
    },
    URL,
    Request,
    Response,
    TextEncoder,
    TextDecoder,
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
  await assert.rejects(lifecycle("install"), /Unexpected offline asset type/);
  htmlFallback = "";
  await lifecycle("install");
  stores.set("worktime-shell-old", new Map());
  stores.set("foreign", new Map());
  await lifecycle("activate");
  assert.deepEqual([...stores.keys()].sort(), ["foreign", cacheName].sort());
  async function fetchAsset(asset, mode) {
    let response;
    const waits = [];
    handlers.get("fetch")({
      request: { url: new URL(asset, scope).href, method: "GET", mode },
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
  const installedEntry = "shell:" + new URL("index.html", scope).href;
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
  assert.ok(
    (await (await fetchAsset("./", "navigate")).text()).startsWith("shell:"),
  );
  assert.equal((await fetchAsset("assets/missing.js")).type, "error");
  failure = false;
  status = 503;
  assert.ok(
    (await (await fetchAsset("index.html", "navigate")).text()).startsWith(
      "shell:",
    ),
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
  const { assets, apps, resources } = context.self.WORKTIME_SHELL;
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
  console.log(
    "Offline shell: core precache, version cleanup, transport/cache fallback, verified app download, duplicate requests and removal passed.",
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
