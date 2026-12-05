/* The generated manifest follows source and published entry URLs exactly. */
importScripts("./offline-shell.js");
const SHELL = self.WORKTIME_SHELL;
const CACHE = SHELL.cache;
const RUNTIME = CACHE.replace("worktime-shell-", "worktime-app-runtime-");
const ENTRY = new URL("./index.html", self.registration.scope).href;
const PRECACHE = new Set(
  SHELL.assets.map((asset) => new URL(asset, self.registration.scope).href),
);
const APPS = new Map(SHELL.apps.map((app) => [app.id, app]));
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
const petFiles = new Map((APPS.get("game-pocket-pet")?.files || [])
  .filter(file => absoluteUrl(file).startsWith(petBase))
  .map(file => [absoluteUrl(file.split("?")[0]), absoluteUrl(file)]));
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
  return app.files.every((file) => urls.has(absoluteUrl(file)));
}
async function applicationResponse(url) {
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
      await cache?.put(cacheKey, modelResponse(file, blob)).catch(() => {});
  }
}
async function appDownload(app) {
  if (await appReady(app)) return;
  const cache = await caches.open(app.cache);
  try {
    await cache.delete(marker);
    for (const file of app.files) {
      const url = absoluteUrl(file);
      if (MODEL_FILES.has(file)) {
        const model = await loadModel(
          file,
          new Request(url, { cache: "reload" }),
          { pack: true },
        );
        if (!model.ok) throw Error("Invalid offline resource: " + file);
        await cache.put(url, model);
        continue;
      }
      let response =
        (await applicationResponse(url)) || (await caches.match(url));
      if (!(await verifyResponse(file, response))) {
        response = await fetch(new Request(url, { cache: "reload" }));
        if (!(await verifyResponse(file, response)))
          throw Error("Invalid offline resource: " + file);
      }
      await cache.put(url, response);
    }
    if (app.id === "emoji-kitchen") await downloadKitchenVolumes(app, cache);
    await cache.put(marker, new Response(app.id));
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
        await cache.put(url, response);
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
self.addEventListener("install", (event) => {
  // A failed dependency keeps the previous worker and its complete shell active.
  event.waitUntil(
    (async () => {
      const entries = await Promise.all(
        SHELL.assets.map(async (file) => {
          const key = absoluteUrl(file);
          const url = new URL(key);
          if (!url.search)
            url.searchParams.set("v", SHELL.resources[file].hash.slice(0, 16));
          const response = await fetch(new Request(url, { cache: "reload" }));
          if (!(await verifyResponse(file, response)))
            throw Error("Invalid offline shell resource: " + file);
          return [key, response];
        }),
      );
      const cache = await caches.open(CACHE);
      await Promise.all(
        entries.map(([key, response]) => cache.put(key, response)),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (
          (name.startsWith("worktime-shell-") && name !== CACHE) ||
          (name.startsWith("worktime-app-runtime-") && name !== RUNTIME)
        )
          await caches.delete(name);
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
  if (url.href.startsWith(absoluteUrl("assets/vendor/pocket-pet-media/")))
    return;
  // Top pets persist the validated PNGs after unpacking the download.
  const scopedPath = url.href
    .slice(self.registration.scope.length)
    .split("?")[0];
  if (/^assets\/images\/top-pets-[a-f0-9]{16}\.zip$/.test(scopedPath))
    return;
  const petFile = petFiles.get(url.origin + url.pathname);
  if (petFile && (!url.search || petFile === url.href)) {
    event.respondWith(applicationResponse(petFile).catch(() => undefined)
      .then(cached => cached || fetch(event.request)));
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
  const immutable =
    url.searchParams.has("v") && /\/assets\//.test(url.pathname);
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
        await cache.put(event.request, response.clone());
        // Bound historical content-hash variants of dynamically loaded assets.
        if (immutable)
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
