/* The generated manifest follows source and published entry URLs exactly. */
importScripts("./offline-shell.js");
try {
  importScripts(
    "./resource-manifest.js",
    "./assets/js/services/resource-cache.js",
    "./assets/js/services/resource-reader.js",
    "./assets/js/services/resource-scheduler.js",
  );
  if (self.WORKTIME_RESOURCES.features["game-pocket-pet"]?.archive)
    importScripts(
      "./assets/vendor/pocket-companion/zip-runtime.js",
      "./assets/vendor/pocket-companion/media-install.js",
    );
} catch (error) {
  // The unbuilt workspace has an offline shell but no generated resource manifest.
  if (self.WORKTIME_RESOURCES) throw error;
}
const SHELL = self.WORKTIME_SHELL;
const RESOURCES = self.WORKTIME_RESOURCES;
const RESOURCE_CACHE =
  RESOURCES &&
  self.WorkTimeResourceCache(
    RESOURCES,
    self.registration.scope,
    pinnedResourceKeys,
  );
const CACHE = SHELL.cache;
const RUNTIME = CACHE.replace("worktime-shell-", "worktime-app-runtime-");
const ENTRY = new URL("./index.html", self.registration.scope).href;
const PRECACHE = new Set(
  SHELL.assets.map((asset) => new URL(asset, self.registration.scope).href),
);
const APPS = new Map(SHELL.apps.map((app) => [app.id, app]));
const pocketArchive = RESOURCES?.features["game-pocket-pet"]?.archive;
const APP_URLS = new Map();
const INSTALLING = new Map();
const absoluteUrl = (file) => new URL(file, self.registration.scope).href;
const MODEL_CACHE = "worktime-models-v1";
const MODEL_FILES = new Set(SHELL.models ?? []);
const MODELS = new Map(
  [...MODEL_FILES].map((file) => [absoluteUrl(file.split("?")[0]), file]),
);
// Embedded game documents request their own relative URLs, including iframe
// navigation. Resolve them to the exact versioned entry in the installed pack.
const petBase = absoluteUrl("assets/vendor/pocket-companion/");
const petFiles = new Map(
  (APPS.get("game-pocket-pet")?.files || [])
    .filter((file) => absoluteUrl(file).startsWith(petBase))
    .map((file) => [absoluteUrl(file.split("?")[0]), absoluteUrl(file)]),
);
const marker = absoluteUrl(".worktime-offline-pack");
for (const app of APPS.values())
  for (const file of app.files) {
    const url = absoluteUrl(file);
    if (!APP_URLS.has(url)) APP_URLS.set(url, []);
    APP_URLS.get(url).push({ app, file });
  }
function executableAssetType(pathname) {
  if (/\.m?js$/i.test(pathname))
    return /^(?:application|text)\/(?:x-)?(?:java|ecma)script$/i;
  if (/\.css$/i.test(pathname)) return /^text\/css$/i;
  return null;
}
function matchesAssetType(response, type) {
  return (
    !type ||
    type.test(response?.headers.get("content-type")?.split(";")[0].trim() || "")
  );
}
async function appReady(app) {
  if (!(await caches.match(marker, { cacheName: app.cache }))) return false;
  if (app.id === "emoji-kitchen") return true;
  const cache = await caches.open(app.cache);
  const urls = new Set((await cache.keys()).map(({ url }) => url));
  if (!RESOURCES) return app.files.every((file) => urls.has(absoluteUrl(file)));
  const policy = await getModelPolicy();
  for (const id of RESOURCES.features[app.id].files) {
    const spec = RESOURCES.resources[id];
    if (id === pocketArchive) {
      if (!(await atlasReady(id))) return false;
      continue;
    }
    if (await atlasReady(id)) continue;
    if (spec.model && (policy.has(id) || spec.preferFolder)) {
      if (await hasRuntimeModel(id, spec)) continue;
      if (policy.has(id)) return false;
    }
    if (
      !urls.has(absoluteUrl(spec.url)) &&
      !(await RESOURCE_CACHE.match(id, spec))
    ) {
      return false;
    }
  }
  return true;
}

async function pinnedResourceKeys() {
  const pinned = new Set();
  for (const app of APPS.values()) {
    if (
      INSTALLING.get(app.id)?.action !== "offline:download" &&
      !(await caches.match(marker, { cacheName: app.cache }))
    )
      continue;
    for (const id of RESOURCES.features[app.id].files) {
      pinned.add(RESOURCE_CACHE.key(id, RESOURCES.resources[id]));
      if (id === pocketArchive)
        for (const [entry, spec] of atlasEntries(id))
          pinned.add(RESOURCE_CACHE.key(entry, spec));
    }
  }
  return pinned;
}
async function applicationResponse(url) {
  if (RESOURCES && url.startsWith(self.registration.scope)) {
    const id = new URL(url).pathname.slice(
      new URL(self.registration.scope).pathname.length,
    );
    const spec = RESOURCES.resources[id];
    if (
      spec &&
      (!new URL(url).search ||
        spec.aliases.includes(url.slice(self.registration.scope.length)))
    ) {
      const response = await RESOURCE_CACHE.match(id, spec);
      if (response) return response;
    }
  }
  const names = await caches.keys();
  for (const { app, file } of APP_URLS.get(url) || []) {
    const older = appCacheNames(app, names).filter(
      (name) => name !== app.cache,
    );
    for (const cacheName of [app.cache, ...older]) {
      if (!(await caches.match(marker, { cacheName }))) continue;
      const cached = await caches.match(url, { cacheName });
      // A new pack identifier may still refer to unchanged, installed assets.
      if (
        cached &&
        (cacheName === app.cache || (await verifyResponse(file, cached)))
      )
        return cached;
    }
  }
}
function appCacheNames(app, names) {
  const prefix = "worktime-app-" + app.id + "-";
  return names.filter(
    (name) =>
      name.startsWith(prefix) &&
      /^[a-f0-9]{16}$/.test(name.slice(prefix.length)),
  );
}
async function verifyResponse(file, response, spec = SHELL.resources[file]) {
  if (
    !response?.ok ||
    !matchesAssetType(response, executableAssetType(file.split("?")[0]))
  )
    return false;
  let data = await response.clone().arrayBuffer();
  if (spec.normalize)
    data = new TextEncoder().encode(
      new TextDecoder("utf-8", { ignoreBOM: true })
        .decode(data)
        .replace(/\r\n?/g, "\n"),
    );
  if (data.byteLength !== spec.size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return (
    [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("") ===
    spec.hash
  );
}
async function savedRuntimeFolder() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("worktime-backup-folder", 1);
    // Only the page initializes the settings database and requests permission.
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction("settings")
        .objectStore("settings")
        .get("runtime");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
async function withModelFile(file, create, action) {
  if (!globalThis.indexedDB) return null;
  const [group, ...path] = file
    .split("?")[0]
    .slice("assets/vendor/".length)
    .split("/");
  const name = path.pop();
  const access = async () => {
    const runtime = await savedRuntimeFolder();
    let folder = runtime?.handle;
    if (
      runtime?.layoutVersion !== 1 ||
      (await folder?.queryPermission({ mode: "readwrite" })) !== "granted"
    )
      return null;
    for (const part of [
      group === "overtime-ocr" ? "models" : "game",
      group,
      ...path,
    ])
      folder = await folder.getDirectoryHandle(part, { create });
    return action(await folder.getFileHandle(name, { create }));
  };
  try {
    const locks = globalThis.navigator?.locks;
    return await (locks
      ? locks.request("worktime-runtime-folder", access)
      : access());
  } catch {
    return null;
  }
}

function hasRuntimeModel(id, spec) {
  return withModelFile(
    id,
    false,
    async (handle) => (await handle.getFile()).size === spec.bytes,
  );
}

async function withRuntimeRoot(action) {
  if (!globalThis.indexedDB) return null;
  const access = async () => {
    const runtime = await savedRuntimeFolder();
    if (runtime?.layoutVersion !== 1) return null;
    const folder = runtime.handle;
    if ((await folder?.queryPermission({ mode: "readwrite" })) !== "granted")
      return null;
    return action(folder);
  };
  try {
    return await (navigator.locks
      ? navigator.locks.request("worktime-runtime-folder", access)
      : access());
  } catch {
    return null;
  }
}

async function withResourceFile(id, spec, create, action) {
  if (spec.model) return withModelFile(id, create, action);
  return withRuntimeRoot(async (folder) => {
    const resources = await folder.getDirectoryHandle("resources", { create });
    return action(await resources.getFileHandle(spec.hash, { create }));
  });
}

function resourceResponse(id, body) {
  const types = {
    js: "text/javascript",
    mjs: "text/javascript",
    css: "text/css",
    png: "image/png",
    webp: "image/webp",
    svg: "image/svg+xml",
    json: "application/json",
    woff2: "font/woff2",
    wasm: "application/wasm",
  };
  return new Response(body, {
    headers: {
      "Content-Type": types[id.split(".").at(-1)] || "application/octet-stream",
      "Content-Length": String(body.size),
    },
  });
}

const RESOURCE_READER =
  RESOURCES &&
  self.WorkTimeResourceReader({
    manifest: RESOURCES,
    cache: RESOURCE_CACHE,
    canPersist: (id) => !localModels.has(id),
    verify: (id, response, spec) =>
      verifyResponse(id, response, { size: spec.bytes, hash: spec.hash }),
    fromLocal: async (id, spec) => {
      const blob = await withResourceFile(id, spec, false, (handle) =>
        handle.getFile(),
      );
      return (
        blob &&
        (spec.model ? modelResponse(id, blob) : resourceResponse(id, blob))
      );
    },
    toLocal: async (id, spec, response) =>
      Boolean(
        await withResourceFile(id, spec, true, async (handle) => {
          const writable = await handle.createWritable();
          try {
            await response.body.pipeTo(writable);
            return true;
          } catch (error) {
            await writable.abort().catch(() => {});
            throw error;
          }
        }),
      ),
    fromInstalled: async (url) =>
      (await applicationResponse(absoluteUrl(url))) ||
      (await caches.match(absoluteUrl(url))),
    fetchAsset: (url, request, priority) =>
      fetch(
        new Request(absoluteUrl(url), {
          cache: request?.cache === "reload" ? "reload" : "no-cache",
          priority,
        }),
      ),
  });
const RESOURCE_SCHEDULER =
  RESOURCES &&
  self.WorkTimeResourceScheduler(RESOURCES, async (id) => {
    if (id === pocketArchive) {
      if ((await atlasReady(id)) && !(await pocketMedia.needsFolder()))
        return { response: new Response(), saved: Promise.resolve(true) };
      const { saved } = await pocketMedia.prepare("low");
      return { response: new Response(), saved };
    }
    if (await atlasReady(id))
      return { response: new Response(), saved: Promise.resolve(true) };
    const spec = RESOURCES.resources[id];
    const cacheOnly =
      !!spec.gameModel &&
      !(await withRuntimeRoot(() => true)) &&
      !(await RESOURCE_CACHE.hasSpace(id, spec).catch(() => false));
    return RESOURCE_READER.get(id, null, {
      priority: "low",
      localOnly: spec.model && localModels.has(id),
      cacheOnly,
      evict: !spec.gameModel,
    });
  });

const atlasMarker = (spec) => absoluteUrl(".worktime-atlas-" + spec.hash);
async function atlasReady(id) {
  const spec = RESOURCES?.resources[id];
  return (
    spec?.expandedBytes &&
    Boolean(await caches.match(atlasMarker(spec), { cacheName: CACHE })) &&
    RESOURCE_CACHE.hasAll(atlasEntries(id))
  );
}
const atlasEntries = (id) =>
  Object.entries(RESOURCES.resources).filter(([, spec]) => spec.archive === id);

const pocketMedia = pocketArchive && createPocketMediaInstaller();

function createPocketMediaInstaller() {
  const media = globalThis.WorkTimePocketMedia;
  const spec = RESOURCES.resources[pocketArchive];
  const entries = Object.fromEntries(
    atlasEntries(pocketArchive).map(([id, entry]) => [
      entry.entry,
      { id, ...entry },
    ]),
  );
  const url = absoluteUrl(spec.url);
  const legacy = "worktime-pocket-pet-media";
  const legacyKey = (name) => media.fallbackKey(url, spec.edition, name);

  async function* archives(priority, timing) {
    const sources = [
      [
        "browserZip",
        () =>
          RESOURCE_CACHE.match(pocketArchive, spec).then((response) =>
            response?.blob(),
          ),
      ],
      [
        "legacyBrowserZip",
        () =>
          caches
            .match(url, { cacheName: legacy })
            .then((response) => response?.blob()),
      ],
      [
        "runtimeFolderZip",
        () =>
          withResourceFile(pocketArchive, spec, false, (handle) =>
            handle.getFile(),
          ),
      ],
      [
        "network",
        () =>
          media.measure(timing, "zipDownloadMs", async () => {
            const response = await fetch(
              new Request(url, { cache: "no-store", priority }),
            );
            if (
              !response.ok ||
              Number(response.headers.get("content-length")) > media.maxZipBytes
            )
              return null;
            return response.blob();
          }),
      ],
    ];
    for (const [source, read] of sources) {
      const blob = await read().catch(() => null);
      if (blob?.size === spec.bytes && (await media.digest(blob)) === spec.hash)
        yield { blob, source };
    }
  }

  async function readCached(name, match = RESOURCE_CACHE.match) {
    const entry = entries[name];
    const response = await match(entry.id, entry);
    if (!response) return null;
    const blob = await response.blob();
    if (blob.size === entry.bytes) return blob;
    await RESOURCE_CACHE.remove(entry.id, entry).catch(() => {});
    return null;
  }

  return media.createInstaller({
    edition: spec.edition,
    version: spec.mediaVersion,
    entries,
    verify: async (name, blob) =>
      blob.size === entries[name].bytes &&
      (await media.digest(blob)) === entries[name].hash,
    // archives() has already verified the exact published ZIP. Its expansion
    // still checks the allowlist and sizes. Loose files require a hash check.
    verifyArchiveEntry: (name, blob) => blob.size === entries[name].bytes,
    withRoot: withRuntimeRoot,
    archives,
    async readFallback() {
      if (!(await caches.match(legacyKey(), { cacheName: legacy })))
        return null;
      return async (name) =>
        (await caches.match(legacyKey(name), { cacheName: legacy }))?.blob();
    },
    async removeLocalZip(root) {
      try {
        const resourceFolder = await root.getDirectoryHandle("resources");
        await resourceFolder.removeEntry(spec.hash);
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
      }
    },
    browser: {
      read: readCached,
      async reader() {
        const match = await RESOURCE_CACHE.reader();
        return (name) => readCached(name, match);
      },
      async save(files) {
        // Budget and eviction are shared with other managed resources.
        if (
          files.length &&
          !(await RESOURCE_CACHE.storeBatch(
            files.map(([name, blob]) => {
              const entry = entries[name];
              return {
                id: entry.id,
                spec: entry,
                response: resourceResponse(entry.id, blob),
              };
            }),
          ))
        )
          return false;
        if (!(await atlasReady(pocketArchive))) {
          if (!(await RESOURCE_CACHE.hasAll(atlasEntries(pocketArchive))))
            return false;
          if (
            !(await putResource(
              CACHE,
              atlasMarker(spec),
              new Response(spec.hash),
            ))
          )
            return false;
        }
        await RESOURCE_CACHE.remove(pocketArchive, spec).catch(() => {});
        if ((await caches.keys()).includes(legacy)) {
          const store = await caches.open(legacy);
          await store.delete(url).catch(() => {});
          await store
            .match(legacyKey())
            .then(async (marker) => {
              if (!marker) return;
              await media.inBatches(Object.keys(entries), (name) =>
                store.delete(legacyKey(name)),
              );
              await store.delete(legacyKey());
            })
            .catch(() => {});
        }
        return true;
      },
    },
  });
}

async function localModelRange(response, range) {
  const bounds = /^bytes=(\d*)-(\d*)$/i.exec(range || "");
  if (!bounds || (!bounds[1] && !bounds[2])) return response;
  const blob = await response.blob();
  const [, first, last] = bounds;
  const start = first ? Number(first) : Math.max(0, blob.size - Number(last));
  const end = Math.min(blob.size - 1, first && last ? Number(last) : Infinity);
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  if (start > end || start >= blob.size) {
    headers.set("Content-Range", `bytes */${blob.size}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${blob.size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, headers });
}
let localModels = new Set();
let modelPolicy;
async function modelPolicyStore(mode, operation) {
  if (!globalThis.indexedDB) return;
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("worktime-resource-policy", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("settings");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("settings", mode);
      const request = operation(transaction.objectStore("settings"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function getModelPolicy() {
  modelPolicy ||= modelPolicyStore("readonly", (store) =>
    store.get("models"),
  ).then(
    (ids) => (localModels = new Set(ids || [])),
    () => localModels,
  );
  return modelPolicy;
}

async function updateModelPolicy(ids) {
  const next = [...new Set(ids)]
    .filter((id) => RESOURCES.resources[id]?.model)
    .sort();
  await getModelPolicy();
  if (
    next.length === localModels.size &&
    next.every((id) => localModels.has(id))
  )
    return;
  const newlyLocal = next.filter((id) => !localModels.has(id));
  localModels = new Set(next);
  modelPolicy = Promise.resolve(localModels);
  await modelPolicyStore("readwrite", (store) =>
    store.put(next, "models"),
  ).catch(() => {});
  if (newlyLocal.length)
    await RESOURCE_CACHE.dropCopies(newlyLocal).catch(() => {});
}

async function putResource(name, url, response, options) {
  if (RESOURCE_CACHE) return RESOURCE_CACHE.put(name, url, response, options);
  await (await caches.open(name)).put(url, response);
  return true;
}
function modelResponse(file, body) {
  const asset = file.split("?")[0];
  const type = asset.endsWith(".js")
    ? "text/javascript"
    : asset.endsWith(".wasm")
      ? "application/wasm"
      : "application/octet-stream";
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(body.size),
      "X-WorkTime-Model-Resource": "1",
    },
  });
}
const MODEL_LOADING = new Map();
function loadModel(file, request, options = {}) {
  // Foreground OCR and idle warming may request the same model together.
  // Streaming callers retain their own response/progress lifecycle.
  if (options.stream) return readModel(file, request, options);
  const cacheOnly = request.cache === "only-if-cached";
  const key = file + (options.pack ? ":pack" : cacheOnly ? ":local" : "");
  let task = MODEL_LOADING.get(key);
  if (!task) {
    task = readModel(file, request, options).finally(() => {
      MODEL_LOADING.delete(key);
    });
    MODEL_LOADING.set(key, task);
  }
  return task.then((response) => response.clone());
}
async function readModel(file, request, { pack, stream } = {}) {
  const { hash } = SHELL.resources[file];
  const url = absoluteUrl(file);
  const key = new URL(url);
  key.searchParams.set("sha256", hash);
  const cacheKey = key.href;
  const verified = (response) =>
    verifyResponse(file, response).catch(() => false);
  const local = await withModelFile(file, false, (handle) => handle.getFile());
  if (local && (await verified(modelResponse(file, local))))
    return modelResponse(file, local);

  const cache = await caches.open(MODEL_CACHE).catch(() => null);
  let response = await cache?.match(cacheKey).catch(() => null);
  const cached = await verified(response);
  if (!cached) {
    // Reuse an installed pack or a valid copy from previous loaders before fetching.
    response = await applicationResponse(url).catch(() => null);
    if (!response) response = await caches.match(url).catch(() => null);
    if (!response && file.startsWith("assets/vendor/mahjong/"))
      response = await caches
        .match(cacheKey, { cacheName: "worktime-mahjong-resources-v1" })
        .catch(() => null);
    if (!(await verified(response))) {
      response = await fetch(request);
      if (stream && response.ok && response.body) {
        // Mahjong reports bytes as they arrive and verifies its own input.
        // Persist a copy after verifying it without delaying that progress.
        const copy = response.clone();
        stream(
          (async () => {
            if (await verified(copy)) await persist(await copy.blob());
          })(),
        );
        const headers = new Headers(response.headers);
        headers.set("X-WorkTime-Model-Resource", "1");
        return new Response(response.body, { headers });
      }
      if (!(await verified(response))) return Response.error();
    }
  }
  const body = await response.blob();
  await persist(body);
  return modelResponse(file, body);

  async function persist(blob) {
    const saved = await withModelFile(file, true, async (handle) => {
      const writable = await handle.createWritable();
      try {
        await writable.write(blob);
        await writable.close();
        return true;
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
    });
    if (saved) await cache?.delete(cacheKey).catch(() => {});
    else if (!pack && !cached)
      await putResource(MODEL_CACHE, cacheKey, modelResponse(file, blob)).catch(
        () => {},
      );
  }
}
async function appDownload(app) {
  if (await appReady(app)) return;
  const cache = await caches.open(app.cache);
  try {
    await cache.delete(marker);
    if (RESOURCES && app.id !== "emoji-kitchen") {
      const policy = await getModelPolicy();
      for (const id of RESOURCES.features[app.id].files) {
        if (id === pocketArchive) {
          const { saved } = await pocketMedia.prepare();
          if (!(await saved)) throw Error("Offline cache budget exceeded");
          continue;
        }
        if (await atlasReady(id)) continue;
        const spec = RESOURCES.resources[id];
        const localOnly = Boolean(spec.model && policy.has(id));
        const { response, saved } = await RESOURCE_READER.get(id, null, {
          localOnly,
        });
        await saved;
        if (
          localOnly ||
          (spec.preferFolder && (await hasRuntimeModel(id, spec))) ||
          (await RESOURCE_CACHE.match(id, spec))
        )
          void response.body?.cancel();
        else if (!(await RESOURCE_CACHE.store(id, spec, response)))
          throw Error("Offline cache budget exceeded");
      }
    } else
      for (const file of app.files) {
        const url = absoluteUrl(file);
        if (MODEL_FILES.has(file)) {
          const model = await loadModel(
            file,
            new Request(url, { cache: "reload" }),
            { pack: true },
          );
          if (!model.ok) throw Error("Invalid offline resource: " + file);
          if (!(await putResource(app.cache, url, model)))
            throw Error("Offline cache budget exceeded");
          continue;
        }
        let response =
          (await applicationResponse(url)) || (await caches.match(url));
        if (!(await verifyResponse(file, response))) {
          response = await fetch(new Request(url, { cache: "reload" }));
          if (!(await verifyResponse(file, response)))
            throw Error("Invalid offline resource: " + file);
        }
        if (!(await putResource(app.cache, url, response)))
          throw Error("Offline cache budget exceeded");
      }
    if (app.id === "emoji-kitchen") await downloadKitchenVolumes(app, cache);
    if (!(await putResource(app.cache, marker, new Response(app.id))))
      throw Error("Offline cache budget exceeded");
  } catch (error) {
    // Verified kitchen volumes have immutable URLs and can resume individually.
    if (app.id !== "emoji-kitchen") await caches.delete(app.cache);
    throw error;
  }
  for (const name of appCacheNames(app, await caches.keys()))
    if (name !== app.cache) await caches.delete(name).catch(() => {});
}
async function downloadKitchenVolumes(app, cache) {
  const manifest = await cache.match(absoluteUrl(app.base + "volumes.json"));
  const specs = await manifest.json();
  if (specs.length !== Math.ceil(app.count / app.perVolume))
    throw Error("Invalid artwork volumes");
  let next = 0,
    failed;
  async function worker() {
    while (!failed && next < specs.length) {
      const i = next++;
      const file = app.base + "pack/" + i + ".bin";
      const url = absoluteUrl(file);
      try {
        if (await verifyResponse(file, await cache.match(url), specs[i]))
          continue;
        const response = await fetch(new Request(url, { cache: "reload" }));
        if (!(await verifyResponse(file, response, specs[i])))
          throw Error("Invalid artwork volume " + i);
        if (!(await putResource(app.cache, url, response)))
          throw Error("Offline cache budget exceeded");
      } catch (error) {
        failed = error;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (failed) throw failed;
}
async function kitchenPicture(request, app, number) {
  // Serve a small Blob slice. Never unpack a whole library or enumerate its cached keys.
  try {
    if (await caches.match(marker, { cacheName: app.cache })) {
      const index = number - 1;
      const response = await caches.match(
        absoluteUrl(
          app.base + "pack/" + Math.floor(index / app.perVolume) + ".bin",
        ),
        { cacheName: app.cache },
      );
      if (response) {
        const blob = await response.blob();
        const position = (index % app.perVolume) * 4;
        const bounds = new DataView(
          await blob.slice(position, position + 8).arrayBuffer(),
        );
        const start = bounds.getUint32(0, true),
          end = bounds.getUint32(4, true);
        if (start < end && end <= blob.size)
          return new Response(blob.slice(start, end), {
            headers: { "Content-Type": "image/webp" },
          });
      }
      await (await caches.open(app.cache)).delete(marker);
    }
    // A game-only installation includes a small, independently usable selection.
    const stored =
      APP_URLS.has(request.url) && (await applicationResponse(request.url));
    if (stored) return stored;
  } catch {
    /* HTTP cache/network remains available when storage is unavailable. */
  }
  return fetch(request);
}
function changeApp(app, action) {
  const pending = INSTALLING.get(app.id);
  if (pending?.action === action) return pending.task;
  const task = Promise.resolve(pending?.task)
    .catch(() => {})
    .then(async () => {
      if (action === "offline:download") await appDownload(app);
      else
        for (const name of appCacheNames(app, await caches.keys()))
          await caches.delete(name);
    })
    .finally(() => {
      if (INSTALLING.get(app.id)?.task === task) INSTALLING.delete(app.id);
    });
  INSTALLING.set(app.id, { action, task });
  return task;
}
self.addEventListener("message", (event) => {
  const port = event.ports[0];
  const { action, id } = event.data || {};
  if (action === "site-update:activate") {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (RESOURCE_SCHEDULER && action === "resources:page" && event.source?.id) {
    const {
      visible,
      slow,
      locale,
      development,
      history,
      localModels: models,
      retry,
    } = event.data;
    event.waitUntil(
      updateModelPolicy(Array.isArray(models) ? models : []).then(() =>
        RESOURCE_SCHEDULER.page(event.source.id, {
          visible,
          slow,
          locale,
          development,
          history,
          localModels: [...localModels],
          retry,
        }),
      ),
    );
    return;
  }
  if (RESOURCES && port && action === "resources:models") {
    port.postMessage({
      models: Object.keys(RESOURCES.resources).filter(
        (file) => RESOURCES.resources[file].model,
      ),
    });
    return;
  }
  if (RESOURCE_SCHEDULER && action === "resources:prioritize") {
    event.waitUntil(RESOURCE_SCHEDULER.prioritize(id));
    return;
  }
  if (port && action === "resources:pocket-pet-media") {
    if (!pocketMedia) {
      port.postMessage({ unsupported: true });
      return;
    }
    port.postMessage({ accepted: true });
    event.waitUntil(
      (async () => {
        try {
          if (event.data.name) {
            const result = await pocketMedia.portrait(event.data.name);
            port.postMessage({ blob: result?.blob });
            await result?.saved;
            return;
          }
          if (
            event.data.warm &&
            (await atlasReady(pocketArchive)) &&
            !(await pocketMedia.needsFolder())
          ) {
            port.postMessage({ ok: true });
            return;
          }
          const { files, saved, timing } = await pocketMedia.prepare(
            event.data.warm ? "low" : "high",
          );
          if (event.data.warm) port.postMessage({ ok: await saved });
          else port.postMessage({ files: [...files], timing });
          await saved;
        } catch {
          port.postMessage({ ok: false });
        }
      })(),
    );
    return;
  }
  if (RESOURCE_CACHE && port && action === "resources:atlas") {
    event.waitUntil(
      (async () => {
        try {
          const batch = [];
          for (const [file, blob] of event.data.entries) {
            const spec = RESOURCES.resources[file];
            if (!spec?.archive) throw Error("Unknown atlas");
            const response = resourceResponse(file, blob);
            if (
              !(await verifyResponse(file, response, {
                size: spec.bytes,
                hash: spec.hash,
              }))
            )
              throw Error("Invalid atlas");
            batch.push({ id: file, spec, response, local: event.data.local });
          }
          if (batch.length && !(await RESOURCE_CACHE.storeBatch(batch)))
            throw Error("Could not preserve atlas");
          if (event.data.complete) {
            const id = event.data.complete;
            const spec = RESOURCES.resources[id];
            if (
              !spec?.expandedBytes ||
              !(await RESOURCE_CACHE.hasAll(atlasEntries(id)))
            )
              throw Error("Incomplete atlas archive");
            const confirmed = await putResource(
              CACHE,
              atlasMarker(spec),
              new Response(spec.hash),
            );
            if (!confirmed) throw Error("Could not preserve atlas marker");
            await RESOURCE_CACHE.remove(id, spec);
          }
          port.postMessage({ ok: true });
        } catch {
          port.postMessage({ ok: false });
        }
      })(),
    );
    return;
  }
  if (
    !port ||
    !["offline:list", "offline:download", "offline:remove"].includes(action)
  )
    return;
  event.waitUntil(
    (async () => {
      try {
        if (action === "offline:list") {
          const apps = await Promise.all(
            [...APPS.values()].map(
              async ({ id, nameKey, development, size, cache }) => ({
                id,
                nameKey,
                development,
                size,
                ready: await appReady(APPS.get(id)),
                ...(id === "emoji-kitchen" && (await caches.has(cache))
                  ? { partial: true }
                  : {}),
              }),
            ),
          );
          port.postMessage({ apps });
          return;
        }
        const app = APPS.get(id);
        if (!app) throw Error("Unknown offline app");
        await changeApp(app, action);
        port.postMessage({ ready: await appReady(app) });
      } catch {
        port.postMessage({ error: true });
      }
    })(),
  );
});
async function readShellAsset(file, previous, signal) {
  const key = absoluteUrl(file);
  const { hash } = SHELL.resources[file];
  const cached = await previous?.match(key).catch(() => undefined);
  if (cached && (await verifyResponse(file, cached).catch(() => false)))
    return cached;

  const url = new URL(key);
  if (!url.search) url.searchParams.set("v", hash.slice(0, 16));
  async function download() {
    const response = await fetch(new Request(url, { cache: "reload", signal }));
    if (!(await verifyResponse(file, response)))
      throw Error("Invalid offline shell resource: " + file);
    return response;
  }
  try {
    return await download();
  } catch {
    signal.throwIfAborted();
    // An edge cache can temporarily serve a stale page during a deployment.
    url.searchParams.set("retry", Date.now().toString(36));
    return download();
  }
}
async function installShell() {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const previousName = (await caches.keys()).findLast(
      (name) => name.startsWith("worktime-shell-") && name !== CACHE,
    );
    const previous = previousName && (await caches.open(previousName));
    const entries = [];
    let index = 0;
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, async () => {
        try {
          while (index < SHELL.assets.length) {
            signal.throwIfAborted();
            const file = SHELL.assets[index++];
            const response = await readShellAsset(file, previous, signal);
            entries.push({ name: CACHE, url: absoluteUrl(file), response });
          }
        } catch (error) {
          controller.abort(error);
          throw error;
        }
      }),
    );
    const failed = results.find(({ status }) => status === "rejected");
    if (failed) throw signal.reason;
    signal.throwIfAborted();

    if (RESOURCE_CACHE) {
      // Check the shared cache budget once for the verified shell.
      if (!(await RESOURCE_CACHE.putBatch(entries)))
        throw Error("Offline cache budget exceeded");
    } else {
      const cache = await caches.open(CACHE);
      for (const { url, response } of entries) await cache.put(url, response);
    }
    signal.throwIfAborted();
    await self.skipWaiting();
  } catch (error) {
    // Keep the previous worker and its complete shell active.
    await caches.delete(CACHE).catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
self.addEventListener("install", (event) => event.waitUntil(installShell()));
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys().catch(() => []);
      const previousShell =
        RESOURCES &&
        names
          .filter(
            (name) => name.startsWith("worktime-shell-") && name !== CACHE,
          )
          .at(-1);
      const previousRuntime =
        previousShell &&
        previousShell.replace("worktime-shell-", "worktime-app-runtime-");
      await Promise.allSettled(
        names
          .filter(
            (name) =>
              (name.startsWith("worktime-shell-") &&
                name !== CACHE &&
                name !== previousShell) ||
              (name.startsWith("worktime-app-runtime-") &&
                name !== RUNTIME &&
                name !== previousRuntime),
          )
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    !url.href.startsWith(self.registration.scope)
  )
    return;
  if (url.href === absoluteUrl(".worktime-installed-version")) {
    event.respondWith(Response.json({ version: SHELL.version }));
    return;
  }
  // The shared Pocket Companion downloader stores the archive once per edition.
  if (
    !RESOURCES &&
    url.href.startsWith(absoluteUrl("assets/vendor/pocket-pet-media/"))
  )
    return;
  // Top pets persist the validated PNGs after unpacking the download.
  const scopedPath = url.href
    .slice(self.registration.scope.length)
    .split("?")[0];
  const managed = RESOURCES?.resources[scopedPath];
  // Older pages can still fetch the delivery ZIP while the new installer owns persistence.
  if (pocketArchive && scopedPath === pocketArchive) return;
  const range = event.request.headers?.get?.("range");
  let resourceVersion = url;
  if (managed?.model && scopedPath.startsWith("assets/vendor/aeroplane/")) {
    resourceVersion = new URL(url);
    resourceVersion.searchParams.delete("retry");
  }
  const knownVersion =
    managed &&
    (!resourceVersion.search ||
      managed.aliases.some(
        (alias) => absoluteUrl(alias) === resourceVersion.href,
      ));
  const managedRead =
    managed &&
    managed.tier !== 1 &&
    event.request.mode !== "navigate" &&
    knownVersion &&
    !range;
  if (managed?.model || managedRead) {
    const loaded = (async () => {
      const localOnly =
        managed.model &&
        (url.searchParams.get("source") === "local" ||
          (await getModelPolicy()).has(scopedPath));
      if (!localOnly && !managedRead)
        return { response: await fetch(event.request) };
      const result = await RESOURCE_READER.get(scopedPath, event.request, {
        localOnly,
        cacheOnly: event.request.cache === "only-if-cached",
      });
      return localOnly && range
        ? { ...result, response: await localModelRange(result.response, range) }
        : result;
    })();
    event.respondWith(
      loaded.then(
        ({ response }) => response,
        () => Response.error(),
      ),
    );
    event.waitUntil(
      loaded.then(
        ({ saved }) => saved,
        () => {},
      ),
    );
    return;
  }
  if (/^assets\/images\/top-pets-[a-f0-9]{16}\.zip$/.test(scopedPath)) return;
  const petFile = petFiles.get(url.origin + url.pathname);
  if (petFile && (!url.search || petFile === url.href)) {
    event.respondWith(
      applicationResponse(petFile)
        .catch(() => undefined)
        .then((cached) => cached || fetch(event.request)),
    );
    return;
  }
  const model = MODELS.get(url.origin + url.pathname);
  if (
    model &&
    event.request.mode !== "navigate" &&
    !event.request.headers?.has("range") &&
    !/^assets\/vendor\/(pikafish|rapfi|utttai)\//.test(model)
  ) {
    const expected = new URL(model, self.registration.scope);
    if (model.startsWith("assets/vendor/aeroplane/"))
      url.searchParams.delete("retry");
    if (!url.search || url.search === expected.search) {
      const writes = [];
      const response = loadModel(model, event.request, {
        stream: model.startsWith("assets/vendor/mahjong/")
          ? (write) => writes.push(write.catch(() => {}))
          : null,
      }).catch(() => Response.error());
      event.respondWith(response);
      event.waitUntil(response.then(() => Promise.all(writes)));
      return;
    }
  }
  // Engines own their large binary/offline packages, avoiding duplicate model storage.
  const library = APPS.get("emoji-kitchen");
  if (library && url.href.startsWith(absoluteUrl(library.base))) {
    const path = url.href.slice(absoluteUrl(library.base).length);
    const image = /^(\d+)\/EK-(\d{5})\.webp$/.exec(path);
    if (image) {
      const n = Number(image[2]);
      if (
        n > 0 &&
        n <= library.count &&
        Number(image[1]) === Math.floor((n - 1) / library.perVolume)
      ) {
        event.respondWith(kitchenPicture(event.request, library, n));
        return;
      }
    }
  }
  const engineAsset =
    /\/assets\/vendor\/(pikafish|utttai|rapfi|misty-jungle|mahjong)\//.test(
      url.pathname,
    ) && !/\/(manifest|worker|worker-source)\.js$/.test(url.pathname);
  if (engineAsset) {
    if (APP_URLS.has(url.href))
      event.respondWith(
        applicationResponse(url.href)
          .catch(() => undefined)
          .then((cached) => cached || fetch(event.request)),
      );
    return;
  }
  const navigation = event.request.mode === "navigate";
  const isEntry =
    url.pathname === new URL(ENTRY).pathname ||
    url.href.split(/[?#]/)[0] === self.registration.scope;
  const installedPage =
    navigation &&
    (isEntry || PRECACHE.has(new URL(url.pathname, url.origin).href));
  const versioned =
    url.searchParams.has("v") && /\/assets\//.test(url.pathname);
  const immutable =
    versioned ||
    /^workspace\/(?:assets\/)?[^/]+-[\w-]{8}\.[a-z0-9]+$/i.test(scopedPath);
  const cachedFirst = !navigation && (immutable || PRECACHE.has(url.href));
  const assetType = executableAssetType(url.pathname);
  const optional = !navigation && APP_URLS.has(url.href);
  async function network(cache) {
    const response = await fetch(event.request);
    // A static host can return its HTML entry with 200 for a missing asset.
    if (response.ok && !matchesAssetType(response, assetType))
      return Response.error();
    // Keep the installed entry paired with the assets from the same build.
    if (response.ok && response.type !== "opaque" && !installedPage) {
      try {
        const saved = await putResource(
          optional ? RUNTIME : CACHE,
          event.request.url,
          response.clone(),
        );
        // Bound historical content-hash variants of dynamically loaded assets.
        if (saved && versioned && cache)
          for (const request of await cache.keys())
            if (
              request.url !== url.href &&
              new URL(request.url).pathname === url.pathname &&
              !PRECACHE.has(request.url)
            )
              await cache.delete(request);
      } catch {
        // Quota/cache failures must never hide a successful network response.
      }
    }
    return response;
  }
  const background = [];
  const response = (async () => {
    let cache, cached;
    try {
      cache = await caches.open(optional ? RUNTIME : CACHE);
      cached = await cache.match(
        installedPage
          ? isEntry
            ? ENTRY
            : new URL(url.pathname, url.origin).href
          : event.request,
      );
      if (!matchesAssetType(cached, assetType)) cached = undefined;
    } catch {
      // Private browsing or storage pressure can disable CacheStorage.
    }
    if ((installedPage || cachedFirst) && cached) return cached;
    if (RESOURCES && immutable && !cached) {
      const previous = await caches.match(event.request).catch(() => undefined);
      if (previous && matchesAssetType(previous, assetType)) return previous;
    }
    if (optional) {
      const installed = await applicationResponse(url.href).catch(
        () => undefined,
      );
      if (matchesAssetType(installed, assetType) && installed) return installed;
    }
    const request = network(cache);
    background.push(request);
    if (navigation && cached) {
      // A slow connection should not block an installed application's cached entry.
      let timer;
      try {
        return await Promise.race([
          request
            .then((response) => (response.ok ? response : cached))
            .catch(() => cached),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(cached), 3000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    try {
      const response = await request;
      return !response.ok && cached ? cached : response;
    } catch {
      return cached || Response.error();
    }
  })();
  event.respondWith(response);
  event.waitUntil(response.then(() => Promise.allSettled(background)));
});
