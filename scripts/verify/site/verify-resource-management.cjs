"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const {
  resourceManifest,
  validateManifest,
} = require("../../lib/resource-manifest.cjs");
const { unpackAtlasPack } = require("../../top-pets/atlas-pack.cjs");
const atlasCatalog = require("../../../src/workspace/top-pets/sprite-catalog.json");

const root = path.resolve(__dirname, "../../..");
const scope = "https://example.test/worktime/";
const bytes = (n) => new Response("x".repeat(n));
const pathKey = (key) => (typeof key === "string" ? key : key.url);
const tick = () => new Promise((resolve) => setImmediate(resolve));

function storage(onKeys = () => {}, onMatch = () => {}) {
  const names = new Map();
  const open = async (name) => {
    if (!names.has(name)) names.set(name, new Map());
    const bucket = names.get(name);
    return {
      keys: async () => {
        onKeys(bucket.size);
        return [...bucket.keys()].map((url) => ({ url }));
      },
      match: async (key) => {
        onMatch(pathKey(key));
        return bucket.get(pathKey(key))?.clone();
      },
      put: async (key, response) =>
        bucket.set(
          pathKey(key),
          await new Response(await response.arrayBuffer(), response),
        ),
      delete: async (key) => bucket.delete(pathKey(key)),
    };
  };
  return {
    open,
    keys: async () => [...names.keys()],
    match: async (key, opts) => {
      onMatch(pathKey(key));
      const buckets = opts?.cacheName
        ? [names.get(opts.cacheName)]
        : names.values();
      for (const bucket of buckets) {
        const value = bucket?.get(pathKey(key));
        if (value) return value.clone();
      }
    },
    delete: async (name) => names.delete(name),
  };
}

function browserServices(caches = storage(), navigator = {}, clock = Date) {
  const scope = {
    self: {},
    navigator,
    caches,
    Response,
    Headers,
    URL,
    Date: clock,
  };
  for (const module of ["cache", "reader", "scheduler"])
    vm.runInNewContext(
      fs.readFileSync(
        path.join(root, `assets/js/services/resource-${module}.js`),
        "utf8",
      ),
      scope,
    );
  return scope.self;
}

async function verifyManifest() {
  const site = path.join(root, "_site");
  const output = JSON.parse(
    fs.readFileSync(path.join(site, "resource-manifest.json"), "utf8"),
  );
  const worker = { self: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(site, "offline-shell.js"), "utf8"),
    worker,
  );
  const regenerated = await resourceManifest(site, worker.self.WORKTIME_SHELL);
  const digest = (body) => createHash("sha256").update(body).digest("hex");
  assert.equal(
    digest(JSON.stringify(output)),
    digest(JSON.stringify(regenerated)),
    "deterministic manifest",
  );
  for (const [id, spec] of Object.entries(output.resources)) {
    if (spec.archive) continue;
    const buffer = fs.readFileSync(path.join(site, id));
    assert.equal(buffer.byteLength, spec.bytes, id);
    assert.equal(digest(buffer), spec.hash, id);
  }
  assert.equal(
    output.budget - 2 * output.baseline.residentBytes,
    output.baseline.wholeUpdateRemainingBytes,
  );
  assert.equal(output.budget, 128 * 1024 * 1024);
  assert.equal(output.automaticCacheMaxBytes, 5 * 1024 * 1024);
  assert.equal(output.resources[atlasCatalog.pack.file].expandedBytes, 3095274);
  const { features, resources } = output;
  const pocketArchive = features["game-pocket-pet"].archive;
  const pocketEntries = Object.values(resources).filter(
    (spec) => spec.archive === pocketArchive,
  );
  assert.equal(pocketEntries.length, 864);
  assert.equal(resources[pocketArchive].expandedBytes, 13_027_550);
  assert.equal(features["game-pocket-pet"].retain, true);
  assert(features["game-pocket-pet"].prefetch.includes(pocketArchive));
  assert(
    pocketEntries.every(
      (entry) => !features["game-pocket-pet"].prefetch.includes(entry.url),
    ),
  );
  const rules = "assets/js/games/2048-rules.js";
  assert(features["game-2048"].prefetchPriority > 0);
  assert(features["game-2048"].files.includes(rules));
  assert(!features["game-2048"].prefetch.includes(rules));
  assert(
    features["game-2048"].prefetch.includes("assets/js/games/2048-play.min.js"),
  );
  assert(features.ocr.prefetch.length > 0);
  assert(features.ocr.prefetch.every((id) => resources[id].tier === 3));
  const scheduledOcr = features.ocr.files.filter(
    (id) => resources[id].ocrWindow,
  );
  assert.equal(scheduledOcr.length, 4);
  assert(
    scheduledOcr.every(
      (id) => resources[id].bytes > output.automaticCacheMaxBytes,
    ),
  );
  assert(scheduledOcr.every((id) => !features.ocr.prefetch.includes(id)));
  assert(
    features["game-pocket-pet"].prefetch.some((id) => resources[id].tier === 3),
  );
  for (const id of ["game-go", "game-doudizhu"]) {
    const files = features[id].files.filter((file) =>
      file.startsWith("assets/vendor/onnxruntime/"),
    );
    assert.equal(files.length, 3);
    assert(files.every((file) => resources[file].tier === 3));
  }
  const queued = new Set(
    Object.values(features).flatMap((group) => group.prefetch),
  );
  assert(queued.has("assets/vendor/reader/pdf-worker.js"));
  for (const id of queued) {
    const { bytes, expandedBytes } = resources[id];
    assert(
      id === pocketArchive ||
        Math.max(bytes, expandedBytes || 0) <= output.automaticCacheMaxBytes,
      id,
    );
  }
  for (const [id, spec] of Object.entries(resources)) {
    if (!spec.model || id.startsWith("assets/vendor/overtime-ocr/")) continue;
    assert.equal(spec.tier, 3, id);
    assert(spec.gameModel, id);
    assert.equal(
      Boolean(spec.preferFolder),
      spec.bytes > output.automaticCacheMaxBytes,
      id,
    );
    assert.equal(queued.has(id), !spec.preferFolder, id);
  }
  assert(resources["assets/data/history/12.js"].currentHistory);
  assert(Object.values(resources).some((spec) => spec.locale === "zh-CN"));
  assert.throws(
    () => validateManifest({ a: { archive: "b" }, b: { archive: "a" } }, {}),
    /cycle/,
  );
  assert.throws(
    () =>
      validateManifest({ a: { tier: 1, archive: "b" }, b: { tier: 2 } }, {}),
    /later stage/,
  );
  assert.throws(
    () =>
      validateManifest(
        { a: { tier: 2 } },
        { test: { files: [], prefetch: ["a"] } },
      ),
    /Invalid prefetch resource/,
  );
}

async function verifyBudgetAndReads() {
  const platform = browserServices();
  const manifest = {
    budget: 20,
    baseline: { residentBytes: 3 },
    resources: {
      "one.js": { url: "one.js", tier: 1, hash: "one", bytes: 5 },
      "two.js": { url: "two.js", tier: 2, hash: "two", bytes: 5 },
      "old.tar": { url: "old.tar", tier: 3, hash: "old", bytes: 6 },
      "new.tar": { url: "new.tar", tier: 3, hash: "new", bytes: 6 },
    },
  };
  const cache = platform.WorkTimeResourceCache(
    manifest,
    scope,
    async () => new Set([cache.key("two.js", manifest.resources["two.js"])]),
  );
  for (const id of ["one.js", "two.js", "old.tar", "new.tar"]) {
    const spec = manifest.resources[id];
    assert.equal(await cache.store(id, spec, bytes(spec.bytes)), true);
  }
  for (const id of ["one.js", "two.js", "new.tar"])
    assert(await cache.match(id, manifest.resources[id]));
  assert.equal(
    await cache.match("old.tar", manifest.resources["old.tar"]),
    undefined,
  );
  assert.equal(
    await cache.put("worktime-shell-test", scope + "large.js", bytes(16)),
    false,
  );

  let hits = 0;
  let writes = 0;
  let local;
  const reader = platform.WorkTimeResourceReader({
    manifest,
    cache,
    fromLocal: async () => local && bytes(6),
    fromInstalled: async () => undefined,
    toLocal: async () => {
      writes++;
      return false;
    },
    verify: async (_id, response, spec) =>
      response && (await response.clone().text()).length === spec.bytes,
    fetchAsset: async () => {
      hits++;
      await tick();
      return bytes(6);
    },
  });
  const read = () => reader.get("old.tar");
  const first = await Promise.all([read(), read(), read()]);
  assert.deepEqual(await Promise.all(first.map(({ saved }) => saved)), [
    true,
    true,
    true,
  ]);
  assert.equal(hits, 1, "foreground and preload share one download");
  assert.equal(writes, 1, "the shared download makes one backup attempt");
  await cache.remove("old.tar", manifest.resources["old.tar"]);
  local = true;
  const { response, saved } = await reader.get("old.tar", null, {
    cacheOnly: true,
  });
  assert.equal(await saved, true);
  assert.equal(await response.text(), "xxxxxx");
  assert.equal(hits, 1, "a valid runtime copy avoids a download");
  assert.equal(writes, 1, "reading a runtime copy does not rewrite it");
  assert(await cache.match("one.js", manifest.resources["one.js"]));
  local = false;
  const cachedRead = await reader.get("one.js", null, {
    cacheOnly: true,
    persist: false,
  });
  assert.equal(await cachedRead.saved, true);
  assert.equal(writes, 1, "an atlas read does not enqueue a folder copy");

  const persistence = platform.WorkTimeResourceReader({
    manifest,
    cache: {
      match: async () => {
        throw Error("Cache unavailable");
      },
      store: async () => {
        if (browserRejects) throw Error("Quota exceeded");
        return false;
      },
    },
    fromLocal: async () => undefined,
    fromInstalled: async () => undefined,
    toLocal: async () => folderSaved,
    verify: async (_id, response) => Boolean(response),
    fetchAsset: async () => bytes(5),
  });
  let folderSaved = false;
  let browserRejects = false;
  async function readWithoutCache() {
    const { response, saved } = await persistence.get("two.js");
    assert.equal(await response.text(), "xxxxx");
    return saved;
  }
  assert.equal(await readWithoutCache(), false, "a refused write is reported");
  browserRejects = true;
  assert.equal(await readWithoutCache(), false, "a rejected write is reported");
  folderSaved = true;
  assert.equal(
    await readWithoutCache(),
    true,
    "a valid folder copy is sufficient",
  );
}

async function verifyBatchWrites() {
  let scans = 0;
  let enumerated = 0;
  let estimates = 0;
  const caches = storage((count) => {
    enumerated += count;
  });
  const keys = caches.keys;
  caches.keys = async () => {
    scans++;
    return keys();
  };
  const platform = browserServices(caches, {
    storage: {
      estimate: async () => {
        estimates++;
        return { quota: 1024, usage: 0 };
      },
    },
  });
  const resources = Object.fromEntries(
    Array.from({ length: 384 }, (_, n) => [
      `atlas-${n}.png`,
      { tier: 2, hash: `a${n}`, bytes: 1 },
    ]),
  );
  const cache = platform.WorkTimeResourceCache(
    {
      budget: 384,
      baseline: { residentBytes: 0 },
      resources,
    },
    scope,
  );
  const entries = Object.entries(resources);
  const batch = (items) =>
    items.map(([id, spec]) => ({ id, spec, response: bytes(spec.bytes) }));
  for (let i = 0; i < entries.length; i += 16)
    assert.equal(await cache.storeBatch(batch(entries.slice(i, i + 16))), true);
  assert.equal(scans, 24, "scan once per batch");
  assert.equal(estimates, 24, "read device quota once per batch");
  assert.equal(
    enumerated,
    4416,
    "only inspect cache entries present at batch start",
  );
  assert.equal(await cache.hasAll(entries), true);
  assert.equal(
    await cache.storeBatch(batch(entries.slice(0, 16))),
    true,
    "replacing the same keys uses no extra budget",
  );

  const smallResources = {
    "old.tar": { tier: 3, hash: "old", bytes: 4 },
    "new.tar": { tier: 3, hash: "new", bytes: 4 },
    "extra.tar": { tier: 3, hash: "extra", bytes: 4 },
  };
  const small = browserServices().WorkTimeResourceCache(
    {
      budget: 6,
      baseline: { residentBytes: 5 },
      resources: smallResources,
    },
    scope,
  );
  assert.equal(
    await small.storeBatch(batch(Object.entries(smallResources).slice(0, 1))),
    true,
  );
  assert.equal(
    await small.storeBatch(batch(Object.entries(smallResources).slice(1))),
    false,
  );
  assert.equal(
    await small.match("old.tar", smallResources["old.tar"]),
    undefined,
  );
  assert(
    await small.match("new.tar", smallResources["new.tar"]),
    "a batch retains writes completed before a budget refusal",
  );
  assert.equal(
    await small.match("extra.tar", smallResources["extra.tar"]),
    undefined,
  );
  assert.equal(
    await small.hasSpace("extra.tar", smallResources["extra.tar"]),
    false,
  );
  assert.equal(
    await small.store(
      "extra.tar",
      smallResources["extra.tar"],
      bytes(4),
      false,
      { evict: false },
    ),
    false,
    "a background model must not evict an earlier third-tier resource",
  );
  assert(await small.match("new.tar", smallResources["new.tar"]));
  assert.equal(
    await small.hasSpaceFor(Object.entries(smallResources).slice(1), {
      background: false,
    }),
    false,
    "a batch cannot reclaim the copy it must keep",
  );
  const extra = ["extra.tar", smallResources["extra.tar"]];
  assert.equal(
    await small.hasSpaceFor([extra, extra], { background: false }),
    true,
    "count each destination only once",
  );

  let releaseLock;
  const queuedCaches = storage();
  const queued = browserServices(queuedCaches, {
    locks: {
      request(name, { signal }, action) {
        assert.equal(name, "worktime-cache-budget");
        return new Promise((resolve, reject) => {
          const cancel = () => reject(signal.reason);
          signal.addEventListener("abort", cancel, { once: true });
          releaseLock = () => {
            signal.removeEventListener("abort", cancel);
            if (!signal.aborted) resolve(action());
          };
        });
      },
    },
  }).WorkTimeResourceCache({ budget: 20, resources: {} }, scope);
  const controller = new AbortController();
  const name = "worktime-shell-next";
  const url = scope + "index.html";
  const writing = queued.putBatch([{ name, url, response: bytes(4) }], {
    signal: controller.signal,
  });
  controller.abort();
  await assert.rejects(writing, { name: "AbortError" });
  releaseLock();
  assert.equal(await queuedCaches.match(url), undefined);

  const retry = queued.putBatch([{ name, url, response: bytes(4) }], {
    signal: new AbortController().signal,
  });
  releaseLock();
  assert.equal(await retry, true);
  assert.equal(await (await queuedCaches.match(url)).text(), "xxxx");
}

async function verifyAutomaticCachePolicy() {
  const caches = storage();
  const platform = browserServices(caches);
  const resources = Object.fromEntries(
    [
      ["core.js", 1, 3],
      ["pinned.js", 2, 3],
      ["old.js", 2, 3],
      ["recent.js", 3, 3],
      ["large.bin", 3, 8],
      ["background.js", 3, 5],
      ["fill.js", 2, 3],
      ["foreground.js", 2, 3],
    ].map(([id, tier, bytes]) => [id, { url: id, tier, bytes, hash: id }]),
  );
  const manifest = { budget: 20, automaticCacheMaxBytes: 6, resources };
  const cache = platform.WorkTimeResourceCache(
    manifest,
    scope,
    async () => new Set([cache.key("pinned.js", resources["pinned.js"])]),
  );
  const store = (id, options) =>
    cache.store(id, resources[id], bytes(resources[id].bytes), false, options);
  for (const id of ["core.js", "pinned.js", "old.js", "recent.js"])
    assert.equal(await store(id), true);
  assert.equal(await store("large.bin"), false);
  assert.equal(
    await cache.put(
      "worktime-app-runtime-test",
      scope + "large.bin",
      bytes(8),
      {
        automatic: true,
      },
    ),
    false,
    "the size limit also covers unlisted resources",
  );
  assert.equal(await store("large.bin", { automatic: false }), true);
  assert.equal(
    await cache.hasSpace("background.js", resources["background.js"]),
    true,
  );
  assert.equal(await store("background.js", { background: true }), true);
  assert.equal(
    await cache.match("large.bin", resources["large.bin"]),
    undefined,
  );
  assert.equal(
    await store("fill.js", { background: true }),
    true,
    "can fill the entire budget",
  );
  assert.equal(
    await cache.hasSpace("foreground.js", resources["foreground.js"]),
    false,
  );
  assert.equal(await store("foreground.js", { background: true }), false);
  assert.equal(
    await store("foreground.js"),
    true,
    "actual use can replace a cached optional file",
  );
  for (const id of ["core.js", "pinned.js", "foreground.js"])
    assert(await cache.match(id, resources[id]));

  const reader = platform.WorkTimeResourceReader({
    manifest,
    cache,
    fromLocal: async () => undefined,
    fromInstalled: async () => undefined,
    toLocal: async () => false,
    verify: async (_id, response) => Boolean(response),
    fetchAsset: async () => bytes(8),
  });
  const { response, saved } = await reader.get("large.bin");
  assert.equal(await response.text(), "xxxxxxxx");
  assert.equal(
    await saved,
    false,
    "large files remain usable without a cached copy",
  );
}

async function verifyOcrCacheWindow() {
  let now = 1000;
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  const caches = storage();
  const makeCache = () =>
    browserServices(caches, {}, Clock).WorkTimeResourceCache(manifest, scope);
  const ocr = { tier: 3, hash: "ocr", bytes: 8, ocrWindow: true };
  const regular = { tier: 2, hash: "regular", bytes: 4 };
  const manifest = {
    budget: 8,
    automaticCacheMaxBytes: 5,
    resources: { "ocr.wasm": ocr, "ordinary.js": regular },
  };
  const cache = makeCache();
  assert.equal(await cache.store("ordinary.js", regular, bytes(4)), true);
  assert.equal(await cache.store("ocr.wasm", ocr, bytes(8)), false);
  await cache.setOcrCacheUntil(2000);
  assert.equal(await cache.hasSpace("ocr.wasm", ocr), true);
  assert.equal(
    await cache.store("ocr.wasm", ocr, bytes(8), false, { background: true }),
    true,
  );
  assert.equal(await cache.match("ordinary.js", regular), undefined);
  assert.equal(await cache.store("ordinary.js", regular, bytes(4)), false);
  const restored = makeCache();
  assert.equal(await restored.getOcrCacheUntil(), 2000);
  assert.equal(
    await (await restored.match("ocr.wasm", ocr)).text(),
    "xxxxxxxx",
  );
  now = 2000;
  assert.equal(await restored.match("ocr.wasm", ocr), undefined);
  await restored.setOcrCacheUntil(0);
  assert.equal(await restored.store("ordinary.js", regular, bytes(4)), true);
}

async function verifyScheduler() {
  const platform = browserServices();
  const started = [];
  const stop = new Map();
  const resources = {
    a: { tier: 2, bytes: 1 },
    b: { tier: 2, bytes: 1, locale: "zh-CN" },
    c: { tier: 2, bytes: 1, currentHistory: true },
    inactiveLanguage: { tier: 2, bytes: 1, locale: "en" },
    inactiveHistory: { tier: 2, bytes: 1, currentHistory: true },
    onDemand: { tier: 2, bytes: 1 },
    model: { tier: 3, bytes: 4 },
    local: { tier: 3, bytes: 4 },
    largeGame: { tier: 3, bytes: 20, gameModel: true },
    smallGame: { tier: 3, bytes: 10, gameModel: true },
  };
  const features = {
    regular: { prefetch: ["c", "inactiveHistory"] },
    puzzle: {
      files: ["a", "b", "onDemand", "inactiveLanguage"],
      prefetch: ["a", "b", "inactiveLanguage"],
      prefetchPriority: 1,
    },
    models: { prefetch: ["model", "local"] },
    games: { prefetch: ["largeGame", "smallGame"], prefetchPriority: 2 },
  };
  const queue = platform.WorkTimeResourceScheduler(
    { resources, features },
    (id) => {
      started.push(id);
      return new Promise((resolve) =>
        stop.set(id, () =>
          resolve({ response: new Response(), saved: Promise.resolve(true) }),
        ),
      );
    },
  );
  const active = {
    visible: true,
    locale: "zh-CN",
    history: "c",
    localModels: ["local"],
  };
  const hidden = queue.page("hidden", { ...active, visible: false });
  void queue.prioritize("games");
  assert.deepEqual(started, []);
  const done = queue.page("first", active);
  void queue.page("second", active);
  await Promise.resolve();
  await tick();
  assert.deepEqual(started, ["a", "b"], "two total downloads across both tabs");
  stop.get("a")();
  await tick();
  assert.deepEqual(started, ["a", "b", "c"]);
  stop.get("c")();
  await tick();
  assert.deepEqual(
    started,
    ["a", "b", "c"],
    "stage three waits for every stage-two task",
  );
  stop.get("b")();
  await tick();
  assert.deepEqual(started, ["a", "b", "c", "model"]);
  stop.get("model")();
  await tick();
  assert.deepEqual(
    started,
    ["a", "b", "c", "model", "local"],
    "a legacy local-only choice does not block automatic downloads",
  );
  stop.get("local")();
  await tick();
  assert.deepEqual(started, ["a", "b", "c", "model", "local", "smallGame"]);
  stop.get("smallGame")();
  await tick();
  assert.deepEqual(started, [
    "a",
    "b",
    "c",
    "model",
    "local",
    "smallGame",
    "largeGame",
  ]);
  stop.get("largeGame")();
  await Promise.all([hidden, done]);

  const attempts = [];
  let unavailable = true;
  const retry = platform.WorkTimeResourceScheduler(
    {
      resources,
      features: {
        puzzle: { prefetch: ["a"] },
        models: { prefetch: ["model"] },
      },
    },
    async (id) => {
      attempts.push(id);
      return {
        response: new Response(),
        saved: Promise.resolve(id !== "a" || !unavailable),
      };
    },
  );
  await retry.page("retry", active);
  assert.deepEqual(
    attempts,
    ["a", "a", "model"],
    "a second-stage resource with no durable copy is deferred after two attempts",
  );
  unavailable = false;
  await retry.page("retry", { ...active, retry: true });
  assert.deepEqual(
    attempts,
    ["a", "a", "model", "a"],
    "a reconnect can retry deferred work",
  );

  const retainedOrder = [];
  const retained = platform.WorkTimeResourceScheduler(
    {
      resources: {
        a: resources.a,
        b: resources.b,
        zip: { tier: 3, bytes: 12, format: "zip" },
      },
      features: {
        ordinary: { prefetch: ["a"] },
        pocket: { prefetch: ["b", "zip"], archive: "zip", retain: true },
      },
    },
    async (id) => {
      retainedOrder.push(id);
      return { response: new Response(), saved: Promise.resolve(true) };
    },
  );
  await retained.page("retained", active);
  assert.deepEqual(retainedOrder, ["zip", "b", "a"]);
}

async function verifyPublishedWorker() {
  const site = path.join(root, "_site");
  const handlers = new Map();
  const requestLog = [];
  const oldPolicy = new Map();
  const fixture = "assets/vendor/overtime-ocr/PP-OCRv6_tiny_det.tar";
  oldPolicy.set("worktime-resource-policy", [fixture]);
  const data = fs.readFileSync(path.join(site, fixture));
  let allowed = true;
  let corrupted = false;
  let online = true;
  let mediaWriteFails = false;
  let quotaFull = false;
  let pocketEntryLookups = 0;
  let lookupsBeforePocketDownload;
  const mediaFiles = new Map();
  const mediaFolders = new Set();
  const missing = () => new DOMException("Missing", "NotFoundError");
  const mediaTree = (prefix) => ({
    async getDirectoryHandle(name, { create } = {}) {
      const key = `${prefix}/${name}`;
      if (create) mediaFolders.add(key);
      if (!mediaFolders.has(key)) throw missing();
      return mediaTree(key);
    },
    async getFileHandle(name, { create } = {}) {
      const key = `${prefix}/${name}`;
      if (create && !mediaFiles.has(key)) mediaFiles.set(key, new Blob());
      if (!mediaFiles.has(key)) throw missing();
      return {
        getFile: async () => mediaFiles.get(key),
        createWritable: async () => {
          if (name.endsWith(".onnx")) {
            const chunks = [];
            return new WritableStream({
              write: (chunk) => chunks.push(chunk),
              close: () => mediaFiles.set(key, new Blob(chunks)),
            });
          }
          let content;
          return {
            write: async (bytes) => {
              if (mediaWriteFails && name.endsWith(".png"))
                throw Error("Interrupted write");
              content = new Blob([bytes]);
            },
            close: async () => mediaFiles.set(key, content),
            abort: async () => {},
          };
        },
      };
    },
  });
  const folder = {
    queryPermission: async () => (allowed ? "granted" : "denied"),
    async getDirectoryHandle(name, options) {
      if (name === "game")
        return mediaTree("").getDirectoryHandle(name, options);
      assert(["models", "overtime-ocr", "resources"].includes(name));
      return folder;
    },
    async getFileHandle(name) {
      if (name !== path.basename(fixture)) throw Error("Missing file");
      return { getFile: async () => new Blob([corrupted ? "corrupt" : data]) };
    },
  };
  const request = (result) => {
    const outcome = { result };
    queueMicrotask(() => outcome.onsuccess?.());
    return outcome;
  };
  const self = {
    location: new URL(scope),
    registration: { scope },
    addEventListener: (type, fn) => handlers.set(type, fn),
    clients: { claim: async () => {} },
  };
  const cached = storage(undefined, (url) => {
    if (url.includes("/pocket-pet-media-1.15.3/resources/"))
      pocketEntryLookups++;
  });
  const context = vm.createContext({
    self,
    navigator: {
      storage: {
        estimate: async () => (quotaFull ? { quota: 1, usage: 1 } : undefined),
      },
    },
    caches: cached,
    crypto,
    Response,
    Headers,
    Request,
    URL,
    TextDecoder,
    TextEncoder,
    Blob,
    ArrayBuffer,
    Uint8Array,
    AbortSignal,
    setImmediate,
    clearImmediate,
    setTimeout,
    clearTimeout,
    indexedDB: {
      deleteDatabase(name) {
        assert.equal(name, "worktime-resource-policy");
        oldPolicy.delete(name);
        return request(undefined);
      },
      open: (name) =>
        request({
          transaction() {
            const transaction = {
              objectStore: () => ({
                get: () =>
                  request(
                    name === "worktime-backup-folder"
                      ? { layoutVersion: 1, handle: folder }
                      : oldPolicy.get(name),
                  ),
              }),
            };
            queueMicrotask(() => transaction.oncomplete?.());
            return transaction;
          },
          close() {},
        }),
    },
    importScripts: (...files) =>
      files.forEach((file) =>
        vm.runInContext(
          fs.readFileSync(path.join(site, file), "utf8"),
          context,
        ),
      ),
    fetch: async (input) => {
      const url = new URL(input.url);
      const id = url.pathname.slice(new URL(scope).pathname.length);
      requestLog.push(id);
      if (id.endsWith("/pocket-pet-media-1.15.3.zip"))
        lookupsBeforePocketDownload ??= pocketEntryLookups;
      if (!online) throw Error("Offline");
      if (id === fixture && input.headers.get("range") === "bytes=8-15")
        return new Response(data.subarray(8, 16), {
          status: 206,
          headers: { "Content-Range": `bytes 8-15/${data.length}` },
        });
      return new Response(fs.readFileSync(path.join(site, id)), {
        headers: {
          "Content-Type": /\.m?js$/.test(id)
            ? "text/javascript"
            : id.endsWith(".css")
              ? "text/css"
              : "application/octet-stream",
        },
      });
    },
  });
  vm.runInContext(
    fs.readFileSync(path.join(site, "service-worker.js"), "utf8"),
    context,
  );
  async function fetchThroughWorker(id, options) {
    let response;
    let wait;
    handlers.get("fetch")({
      request: new Request(scope + id, options),
      respondWith: (value) => {
        response = value;
      },
      waitUntil: (value) => {
        wait = value;
      },
    });
    const actual = await response;
    await wait;
    return actual;
  }
  const local = await fetchThroughWorker(fixture);
  assert.equal((await local.blob()).size, data.length);
  assert.deepEqual(requestLog, [], "a valid runtime copy is reused");
  const managed = await cached.open("worktime-resources-v1");
  const hashURL = (resource) => {
    const url = new URL(resource.url, scope);
    url.searchParams.set("sha256", resource.hash);
    return url.href;
  };
  const modelKey = hashURL(self.WORKTIME_RESOURCES.resources[fixture]);
  await managed.delete(modelKey);
  corrupted = true;
  const fallback = await fetchThroughWorker(fixture + "?source=local");
  assert.deepEqual(Buffer.from(await fallback.arrayBuffer()), data);
  assert.deepEqual(
    requestLog,
    [fixture],
    "old pages can download a missing model",
  );
  corrupted = false;
  allowed = false;
  online = false;
  assert.equal(
    (
      await fetchThroughWorker(fixture, {
        cache: "only-if-cached",
        mode: "same-origin",
      })
    ).status,
    200,
  );
  assert.deepEqual(requestLog, [fixture], "the cached model works offline");
  allowed = true;
  online = true;
  const partial = await fetchThroughWorker(fixture, {
    headers: { Range: "bytes=8-15" },
  });
  assert.equal(partial.status, 206);
  assert.equal(
    partial.headers.get("Content-Range"),
    `bytes 8-15/${data.length}`,
  );
  assert.deepEqual(
    Buffer.from(await partial.arrayBuffer()),
    data.subarray(8, 16),
  );
  assert.deepEqual(
    requestLog.slice(1),
    [fixture],
    "range requests reach the host",
  );
  assert.equal((await fetchThroughWorker(fixture + "?v=unknown")).status, 200);
  assert.ok(oldPolicy.has("worktime-resource-policy"));
  let activation;
  handlers.get("activate")({ waitUntil: (task) => (activation = task) });
  await activation;
  assert.equal(oldPolicy.size, 0, "activation removes the obsolete policy");
  assert(await managed.match(modelKey), "activation preserves model caches");
  requestLog.length = 0;

  const oldChunk = "workspace/assets/previous-edition-AbCdEf12.js";
  await (
    await cached.open("worktime-shell-previous")
  ).put(
    scope + oldChunk,
    new Response("old edition", {
      headers: { "Content-Type": "text/javascript" },
    }),
  );
  online = false;
  assert.equal(
    await (await fetchThroughWorker(oldChunk)).text(),
    "old edition",
  );
  assert.deepEqual(
    requestLog,
    [],
    "old hashed chunk uses its exact cached URL",
  );
  online = true;

  const script = "assets/js/games/2048-play.min.js";
  const pair = await Promise.all([
    fetchThroughWorker(script),
    fetchThroughWorker(script),
  ]);
  assert(pair.every((result) => result.ok));
  assert.equal((await fetchThroughWorker(script)).status, 200);
  assert.deepEqual(requestLog, [script]);

  async function message(data, source) {
    let wait;
    let answer;
    handlers.get("message")({
      data,
      source,
      ports: [
        {
          postMessage: (result) => {
            answer = result;
          },
        },
      ],
      waitUntil: (value) => {
        wait = value;
      },
    });
    await wait;
    return answer;
  }
  const offline = (action) => message({ action, id: "game-2048" });
  assert.equal((await offline("offline:download")).ready, true);
  const installed = self.WORKTIME_SHELL.apps.find(
    ({ id }) => id === "game-2048",
  );
  const references = await (await cached.open(installed.cache)).keys();
  assert.deepEqual(
    references.map(({ url }) => url),
    [scope + ".worktime-offline-pack"],
  );
  assert.equal(
    requestLog.filter((id) => id === script).length,
    1,
    "the offline pack reuses the cached launch script",
  );
  assert.equal((await offline("offline:remove")).ready, false);

  const atlasPack = atlasCatalog.pack.file;
  const atlases = [...(await unpackAtlasPack(site, atlasCatalog))].map(
    ([id, buffer]) => [id, new Blob([buffer])],
  );
  const storeAtlases = (entries, complete) =>
    message({ action: "resources:atlas", entries, complete, local: true });
  assert.equal(
    (await storeAtlases([atlases[0], [atlases[1][0], new Blob(["invalid"])]]))
      .ok,
    false,
  );
  const firstAtlas = atlases[0][0];
  const readAtlas = (read) => message({ action: "resources:atlas", read });
  const beforeAtlasReads = requestLog.length;
  assert.equal((await readAtlas(firstAtlas)).blob, undefined);
  const atlasKey = new URL(firstAtlas, scope);
  atlasKey.searchParams.set(
    "sha256",
    self.WORKTIME_RESOURCES.resources[firstAtlas].hash,
  );
  assert.equal(await cached.match(atlasKey.href), undefined);
  assert.equal(
    (await storeAtlases(atlases.slice(0, 16), atlasPack)).ok,
    false,
    "partial atlas set cannot be marked complete",
  );
  for (let i = 16; i < atlases.length; i += 16)
    assert.equal((await storeAtlases(atlases.slice(i, i + 16))).ok, true);
  assert.equal((await storeAtlases([], atlasPack)).ok, true);
  const { blob } = await readAtlas(firstAtlas);
  assert.equal(blob.type, "image/png");
  assert.deepEqual(await blob.arrayBuffer(), await atlases[0][1].arrayBuffer());
  assert.equal(requestLog.length, beforeAtlasReads, "atlas reads stay offline");
  assert.equal((await fetchThroughWorker(firstAtlas)).status, 200);

  const pocket = self.WORKTIME_RESOURCES;
  const zip = pocket.features["game-pocket-pet"].archive;
  const sampleName = "resources/img/misc/egg_normal_01.png";
  const sample = Object.values(pocket.resources).find(
    (spec) => spec.archive === zip && spec.entry === sampleName,
  );
  const legacy = await cached.open("worktime-pocket-pet-media");
  const mediaDirectory = "/game/pocket-pet/media/1.15.3/";
  let expansions = 0;
  let mediaHashes = 0;
  const digestMedia = context.WorkTimePocketMedia.digest;
  context.WorkTimePocketMedia.digest = (...args) => {
    mediaHashes++;
    return digestMedia(...args);
  };
  const readZip = context.PocketPetZip.loadAsync.bind(context.PocketPetZip);
  context.PocketPetZip.loadAsync = (...args) => {
    expansions++;
    return readZip(...args);
  };
  const media = (options) =>
    message({ action: "resources:pocket-pet-media", ...options });
  const coldPrefetch = new Map(
    Object.values(pocket.features).map((group) => [group, group.prefetch]),
  );
  const startupResources = (visible) =>
    message(
      {
        action: "resources:page",
        visible,
        locale: "zh-CN",
        history: "assets/data/history/12.js",
      },
      { id: "pocket-startup" },
    );
  allowed = true;
  mediaWriteFails = true;
  for (const group of coldPrefetch.keys()) group.prefetch = [];
  pocket.features["game-pocket-pet"].prefetch = [zip];
  const [launch] = await Promise.all([media(), startupResources(true)]);
  await startupResources(false);
  for (const [group, prefetch] of coldPrefetch) group.prefetch = prefetch;
  assert.equal(launch.files.length, 864);
  assert.equal(launch.timing.browserFiles, 0);
  assert.equal(launch.timing.zipSource, "network");
  assert(launch.timing.zipDownloadMs >= 0);
  assert(launch.timing.zipLookupMs >= launch.timing.zipDownloadMs);
  assert(launch.timing.zipUnpackMs >= 0);
  assert.equal(expansions, 1);
  assert.equal(
    lookupsBeforePocketDownload,
    0,
    "cold launch does not query every absent cache entry",
  );
  assert.equal(
    mediaHashes,
    1,
    "verified release ZIP has no repeated per-file hash work",
  );
  assert.equal(requestLog.filter((id) => id === zip).length, 1);
  assert.equal(await managed.match(hashURL(pocket.resources[zip])), undefined);
  assert.equal(await legacy.match(scope + zip), undefined);
  assert(await managed.match(hashURL(sample)));
  assert.equal(await mediaFiles.get(mediaDirectory + "edition").text(), "");
  quotaFull = true;
  const competingWrite = await vm.runInContext(
    `RESOURCE_CACHE.put("worktime-app-runtime-pressure",
      self.registration.scope + "unrelated.bin",
      new Response(new Uint8Array(11 * 1024 * 1024)))`,
    context,
  );
  quotaFull = false;
  assert.equal(
    competingWrite,
    false,
    "Cache pressure cannot evict retained game media",
  );
  assert(await managed.match(hashURL(sample)));

  const { features, resources } = self.WORKTIME_RESOURCES;
  const modules = JSON.parse(
    fs.readFileSync(path.join(site, "workspace/.vite/manifest.json"), "utf8"),
  );
  const smallChunk =
    "workspace/" + modules["src/games/rive-trophy-player.ts"].file;
  const largeChunk =
    "workspace/" +
    Object.values(modules).find(({ file }) => /^assets\/opencv-/.test(file))
      .file;
  const cacheReadsStart = requestLog.length;
  assert.equal((await fetchThroughWorker(smallChunk)).ok, true);
  assert.equal((await fetchThroughWorker(largeChunk)).ok, true);
  online = false;
  assert.equal((await fetchThroughWorker(smallChunk)).ok, true);
  assert.equal(await cached.match(scope + largeChunk), undefined);
  assert.deepEqual(requestLog.slice(cacheReadsStart), [smallChunk, largeChunk]);
  online = true;

  const folderModel = features["game-ultimate-ttt"].files.find(
    (id) => resources[id].preferFolder,
  );
  const browserModel = features["game-chess"].prefetch.find(
    (id) => resources[id].gameModel,
  );
  assert(folderModel && browserModel);
  const originalPrefetch = new Map(
    Object.values(features).map((group) => [group, group.prefetch]),
  );
  for (const group of originalPrefetch.keys()) group.prefetch = [];
  const historyId = "assets/data/history/12.js";
  const page = (visible = true, ocrCacheUntil) =>
    message(
      {
        action: "resources:page",
        visible,
        retry: true,
        locale: "zh-CN",
        history: historyId,
        ocrCacheUntil,
        localModels: [fixture, folderModel, browserModel],
      },
      { id: "model-test" },
    );
  try {
    allowed = false;
    quotaFull = true;
    features["game-chess"].prefetch = [browserModel];
    let start = requestLog.length;
    await page();
    assert.deepEqual(
      requestLog.slice(start),
      [],
      "a full cache does not cause a model download",
    );

    allowed = true;
    quotaFull = false;
    features["game-chess"].prefetch = [];
    assert(
      !originalPrefetch
        .get(features["game-ultimate-ttt"])
        .includes(folderModel),
    );
    features.date.prefetch = [historyId];
    start = requestLog.length;
    await page();
    assert.deepEqual(requestLog.slice(start), [historyId]);
    const fetchedModel = await fetchThroughWorker(folderModel);
    assert.equal(
      (await fetchedModel.blob()).size,
      resources[folderModel].bytes,
    );
    assert.deepEqual(requestLog.slice(start), [historyId, folderModel]);
    assert.equal(
      mediaFiles.get(`/game/utttai/${path.basename(folderModel)}`).size,
      resources[folderModel].bytes,
    );
    assert.equal(
      await managed.match(hashURL(resources[folderModel])),
      undefined,
    );
    online = false;
    const fromFolder = await fetchThroughWorker(folderModel);
    assert.equal((await fromFolder.blob()).size, resources[folderModel].bytes);
    assert.deepEqual(requestLog.slice(start), [historyId, folderModel]);
    online = true;
    assert.equal(
      (await message({ action: "offline:download", id: "game-ultimate-ttt" }))
        .ready,
      true,
    );
    assert.equal(
      await managed.match(hashURL(resources[folderModel])),
      undefined,
    );

    allowed = false;
    features["game-chess"].prefetch = [browserModel];
    start = requestLog.length;
    await page();
    assert.deepEqual(requestLog.slice(start), [browserModel]);
    assert(await managed.match(hashURL(resources[browserModel])));

    start = requestLog.length;
    const scheduled = features.ocr.files.filter(
      (id) => resources[id].ocrWindow,
    );
    await page(true, Date.now() + 3600000);
    assert.deepEqual(requestLog.slice(start).sort(), [...scheduled].sort());
    const windowCache = "worktime-resources-ocr-v1";
    for (const id of scheduled)
      assert(
        await cached.match(hashURL(resources[id]), { cacheName: windowCache }),
      );
    online = false;
    const warmOcr = await fetchThroughWorker(largeChunk);
    assert.equal(warmOcr.ok, true);
    await warmOcr.arrayBuffer();
    assert.equal(requestLog.length - start, scheduled.length);

    online = true;
    start = requestLog.length;
    await page(true, 0);
    assert.equal(
      requestLog.length,
      start,
      "An expired window does not warm OCR files",
    );
    assert(!(await cached.keys()).includes(windowCache));
    const coldOcr = await fetchThroughWorker(largeChunk);
    assert.equal(coldOcr.ok, true);
    await coldOcr.arrayBuffer();
    assert.deepEqual(requestLog.slice(start), [largeChunk]);
    assert(!(await cached.keys()).includes(windowCache));
  } finally {
    await page(false);
    for (const [group, prefetch] of originalPrefetch) group.prefetch = prefetch;
    allowed = true;
    quotaFull = false;
    online = true;
  }

  online = false;
  allowed = false;
  assert.equal(
    (await media()).files.length,
    864,
    "browser cache opens independently offline",
  );
  assert.equal(expansions, 1);
  allowed = true;
  mediaWriteFails = false;
  assert.equal((await media({ warm: true })).ok, true);
  assert.equal(
    await mediaFiles.get(mediaDirectory + "edition").text(),
    pocket.resources[zip].edition,
  );
  assert.equal(mediaFiles.get(mediaDirectory + sampleName).size, sample.bytes);
  await managed.put(hashURL(sample), new Response("damaged"));
  assert.equal((await media({ name: sampleName })).blob.size, sample.bytes);
  assert.equal(
    expansions,
    1,
    "the runtime folder repairs an invalid extracted entry without ZIP access",
  );
  await cached.delete("worktime-resources-v1");
  quotaFull = true;
  assert.equal(
    (await media({ warm: true })).ok,
    false,
    "quota failure leaves the existing folder copy usable",
  );
  assert.equal((await media()).files.length, 864);
  quotaFull = false;
  const runtimeLaunch = await media();
  assert.equal(
    runtimeLaunch.files.length,
    864,
    "runtime folder restores a missing browser cache offline",
  );
  assert(
    runtimeLaunch.timing.runtimeFiles > 0,
    "the folder supplies missing files",
  );
  assert.equal(
    runtimeLaunch.timing.runtimeFiles + runtimeLaunch.timing.browserFiles,
    864,
    "a retry can reuse files cached before the budget refusal",
  );
  assert(runtimeLaunch.timing.runtimeFolderReadMs >= 0);
  assert.equal(runtimeLaunch.timing.zipSource, undefined);
  assert.equal((await media({ name: sampleName })).blob.size, sample.bytes);
  assert.equal(expansions, 1);

  await cached.delete("worktime-resources-v1");
  allowed = false;
  await legacy.put(
    scope + zip,
    new Response(fs.readFileSync(path.join(site, zip))),
  );
  const migrated = await media();
  assert.equal(migrated.files.length, 864);
  assert.equal(migrated.timing.zipSource, "legacyBrowserZip");
  assert.equal(migrated.timing.zipDownloadMs, undefined);
  assert.equal(await legacy.match(scope + zip), undefined);
  assert.equal(expansions, 2);
  assert.equal(
    requestLog.filter((id) => id === zip).length,
    1,
    "cached ZIP migration uses no network",
  );
}

async function verify2048Launch() {
  const requests = [];
  const app = {
    games: {},
    services: { assets: {} },
    ui: {},
    isDevelopmentEnabled: () => false,
  };
  const site = path.join(root, "_site");
  const context = vm.createContext({ WorkTimeApp: app, URLSearchParams });
  const declare = (file) =>
    vm.runInContext(fs.readFileSync(path.join(site, file), "utf8"), context);
  const loaded = new Set();
  const script = async (file, opts) => {
    if (loaded.has(file)) return;
    loaded.add(file);
    requests.push(file);
    declare(file);
    if (opts?.validate) assert(opts.validate());
  };
  app.services.assets = {
    script,
    scripts: async (files) => {
      for (const file of files) await script(file);
    },
    style: async () => {},
  };
  app.ui.loadFeature = async () => {};
  declare("assets/js/games/registry.js");
  await app.games.prepareArchive(["game-2048"]);
  assert.deepEqual(requests, [
    "assets/js/games/catalog.js",
    "assets/js/games/2048-rules.js",
  ]);
  const rules = app.games.rules2048;
  assert.equal(typeof rules.move, "function");
  const puzzle = await app.games.load("game-2048");
  assert.equal(typeof puzzle.create, "function");
  assert.equal(
    app.games.rules2048,
    rules,
    "the combined entry reuses already loaded rules",
  );
  assert.equal(requests.at(-1), "assets/js/games/2048-play.min.js");
  await app.games.load("game-2048");
  assert.equal(requests.length, 3);
}

(async () => {
  const unitOnly = process.argv.includes("--unit");
  if (!unitOnly) await verifyManifest();
  await verifyBudgetAndReads();
  await verifyBatchWrites();
  await verifyAutomaticCachePolicy();
  await verifyOcrCacheWindow();
  await verifyScheduler();
  if (!unitOnly) {
    await verifyPublishedWorker();
    await verify2048Launch();
  }
  console.log(
    "Verified cache budget, automatic model reads, and shared stage ordering" +
      (unitOnly ? "." : ", plus the published manifest and worker routes."),
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
