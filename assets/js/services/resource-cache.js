"use strict";

// Used by the service worker so shell, install, and opportunistic writes share one budget.
self.WorkTimeResourceCache = function createResourceCache(
  manifest,
  scope,
  pinned = async () => new Set(),
) {
  const prefix = "worktime-";
  const managed = prefix + "resources-v1";
  const ocr = prefix + "resources-ocr-v1";
  const ocrWindowKey = new URL(".worktime-ocr-cache-until", scope).href;
  const ocrWindowHeader = "X-WorkTime-Ocr-Cache-Until";
  const automaticLimit = manifest.automaticCacheMaxBytes ?? Infinity;
  const lastUse = new Map();
  const metadata = new Map();
  let writes = Promise.resolve();
  let ocrWindow;

  function readOcrWindow() {
    return (ocrWindow ??= caches
      .match(ocrWindowKey, { cacheName: ocr })
      .then((response) => Number(response?.headers.get(ocrWindowHeader)) || 0)
      .catch(() => 0));
  }

  async function getOcrCacheUntil() {
    const until = await readOcrWindow();
    return until > Date.now() ? until : 0;
  }

  function setOcrCacheUntil(until) {
    return locked(async () => {
      if (until <= Date.now()) until = 0;
      if ((await readOcrWindow()) === until) return;
      if (until) {
        const cache = await caches.open(ocr);
        await cache.put(
          ocrWindowKey,
          new Response(null, { headers: { [ocrWindowHeader]: String(until) } }),
        );
      } else await caches.delete(ocr);
      ocrWindow = Promise.resolve(until);
    });
  }

  function locked(action, signal) {
    if (navigator.locks)
      return signal
        ? navigator.locks.request(prefix + "cache-budget", { signal }, action)
        : navigator.locks.request(prefix + "cache-budget", action);
    const task = writes.then(() => {
      signal?.throwIfAborted();
      return action();
    });
    writes = task.catch(() => {});
    return task;
  }

  function identity(url) {
    return url.slice(scope.length).split("?")[0];
  }

  function key(id, spec) {
    const url = new URL(id, scope);
    url.searchParams.set("sha256", spec.hash);
    return url.href;
  }

  function evictable(name, spec) {
    return (
      (name === managed && spec?.tier !== 1) ||
      name === ocr ||
      name.startsWith(prefix + "app-runtime-") ||
      name === prefix + "models-v1"
    );
  }

  const cacheName = (spec) => (spec?.ocrWindow ? ocr : managed);
  const canAutoStore = async (spec) =>
    spec.ocrWindow
      ? Boolean(await getOcrCacheUntil())
      : spec.bytes <= automaticLimit;

  async function entries(signal) {
    const result = [];
    for (const name of await caches.keys()) {
      signal?.throwIfAborted();
      if (!name.startsWith(prefix)) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        signal?.throwIfAborted();
        if (!request.url.startsWith(scope)) continue;
        const id = identity(request.url);
        const spec = manifest.resources[id];
        const index = name + " " + request.url;
        let info = metadata.get(index);
        if (!info) {
          const response = await cache.match(request);
          if (!response) continue;
          const recorded = response.headers.get("X-WorkTime-Bytes");
          info = {
            size:
              recorded === null
                ? (await response.blob()).size
                : Number(recorded),
            saved: Number(response.headers.get("X-WorkTime-Saved")),
            local: response.headers.get("X-WorkTime-Local") === "1",
          };
          metadata.set(index, info);
        }
        const old =
          (name === managed || name === ocr) &&
          request.url !== key(id, spec || {});
        const date = lastUse.get(request.url) || info.saved;
        result.push({
          name,
          cache,
          request,
          index,
          size: info.size,
          date,
          old,
          evictable: evictable(name, spec),
          local: info.local,
        });
      }
    }
    return result;
  }

  async function capacity(current) {
    const occupied = current.reduce((sum, entry) => sum + entry.size, 0);
    const estimate = await navigator.storage
      ?.estimate?.()
      ?.catch(() => undefined);
    const deviceBudget =
      estimate?.quota && Number.isFinite(estimate.usage)
        ? occupied + Math.max(0, estimate.quota - estimate.usage)
        : manifest.budget;
    return { occupied, deviceBudget };
  }

  function reclaimable(entry, protectedKeys, background, keepOcr) {
    return (
      entry.evictable &&
      entry.request.url !== ocrWindowKey &&
      !(keepOcr && entry.name === ocr && !entry.old) &&
      !protectedKeys.has(entry.request.url) &&
      (!background || entry.old || entry.size > automaticLimit)
    );
  }

  function putBatch(items, { signal } = {}) {
    return locked(async () => {
      signal?.throwIfAborted();
      const current = await entries(signal);
      const stored = new Map(current.map((entry) => [entry.index, entry]));
      const incoming = new Set(items.map(({ name, url }) => name + " " + url));
      const space = await capacity(current);
      let occupied = space.occupied;
      let protectedKeys;

      for (const { name, url, response, options = {} } of items) {
        signal?.throwIfAborted();
        const index = name + " " + url;
        const previous = stored.get(index);
        const bytes = options.bytes ?? (await response.clone().blob()).size;
        const keepOcr = name === ocr && Boolean(await getOcrCacheUntil());
        if (
          name === ocr ? !keepOcr : options.automatic && bytes > automaticLimit
        )
          return false;
        const ceiling = Math.min(manifest.budget, space.deviceBudget);
        let required = occupied + bytes - (previous?.size || 0) - ceiling;

        if (required > 0) {
          if (options.evict === false) return false;
          protectedKeys ??= await pinned();
          const activeOcr = keepOcr || Boolean(await getOcrCacheUntil());
          const candidates = [...stored.values()].filter(
            (entry) =>
              !incoming.has(entry.index) &&
              reclaimable(
                entry,
                protectedKeys,
                options.background && !keepOcr,
                activeOcr,
              ),
          );
          candidates.sort(
            (a, b) =>
              Number(b.old) - Number(a.old) ||
              Number(b.size > automaticLimit) -
                Number(a.size > automaticLimit) ||
              Number(b.local) - Number(a.local) ||
              a.date - b.date,
          );
          if (candidates.reduce((sum, item) => sum + item.size, 0) < required)
            return false;
          for (const item of candidates) {
            signal?.throwIfAborted();
            if (await item.cache.delete(item.request.url)) {
              required -= item.size;
              occupied -= item.size;
              stored.delete(item.index);
              metadata.delete(item.index);
            }
            if (required <= 0) break;
          }
          if (required > 0) return false;
        }

        const headers = new Headers(response.headers);
        const saved = Date.now();
        headers.set("X-WorkTime-Bytes", String(bytes));
        headers.set("X-WorkTime-Saved", String(saved));
        if (options.local) headers.set("X-WorkTime-Local", "1");
        const cache = await caches.open(name);
        signal?.throwIfAborted();
        if (keepOcr && !(await getOcrCacheUntil())) return false;
        await cache.put(
          url,
          new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers,
          }),
        );
        const id = identity(url);
        const spec = manifest.resources[id];
        stored.set(index, {
          name,
          cache,
          request: { url },
          index,
          size: bytes,
          date: lastUse.get(url) || saved,
          old:
            (name === managed || name === ocr) && url !== key(id, spec || {}),
          evictable: evictable(name, spec),
          local: !!options.local,
        });
        occupied += bytes - (previous?.size || 0);
        metadata.set(index, { size: bytes, saved, local: !!options.local });
      }
      return true;
    }, signal);
  }

  function managedWrite(id, spec, response, local, options) {
    return {
      name: cacheName(spec),
      url: key(id, spec),
      response,
      options: { automatic: true, ...options, bytes: spec.bytes, local },
    };
  }

  async function match(id, spec) {
    if (spec.ocrWindow && !(await getOcrCacheUntil())) return;
    const url = key(id, spec);
    const response = await caches.match(url, { cacheName: cacheName(spec) });
    if (response) lastUse.set(url, Date.now());
    return response;
  }

  async function reader() {
    const cache = await caches.open(managed);
    const urls = new Set((await cache.keys()).map(({ url }) => url));
    return async (id, spec) => {
      const url = key(id, spec);
      if (!urls.has(url)) return undefined;
      const response = await cache.match(url);
      if (response) lastUse.set(url, Date.now());
      return response;
    };
  }

  function hasSpaceFor(items, { background = true } = {}) {
    return locked(async () => {
      const keepOcr = Boolean(await getOcrCacheUntil());
      const current = await entries();
      const sizes = new Map(current.map(({ index, size }) => [index, size]));
      const incoming = new Set();
      let additional = 0;
      for (const [id, spec] of items) {
        if (spec.ocrWindow ? !keepOcr : spec.bytes > automaticLimit)
          return false;
        const index = cacheName(spec) + " " + key(id, spec);
        if (incoming.has(index)) continue;
        incoming.add(index);
        additional += Math.max(0, spec.bytes - (sizes.get(index) || 0));
      }
      if (!additional) return true;
      const { occupied, deviceBudget } = await capacity(current);
      const required =
        occupied + additional - Math.min(manifest.budget, deviceBudget);
      if (required <= 0) return true;
      const protectedKeys = await pinned();
      return (
        current.reduce(
          (total, entry) =>
            total +
            (!incoming.has(entry.index) &&
            reclaimable(entry, protectedKeys, background, keepOcr)
              ? entry.size
              : 0),
          0,
        ) >= required
      );
    });
  }

  return {
    put: (name, url, response, options) =>
      putBatch([{ name, url, response, options }]),
    putBatch,
    key,
    match,
    reader,
    getOcrCacheUntil,
    setOcrCacheUntil,
    canAutoStore,
    touch: (url) => lastUse.set(url, Date.now()),
    hasSpace: (id, spec) =>
      hasSpaceFor([[id, spec]], { background: !spec.ocrWindow }),
    hasSpaceFor,
    async hasAll(items) {
      const urls = new Set(
        (await (await caches.open(managed)).keys()).map(({ url }) => url),
      );
      return items.every(([id, spec]) => urls.has(key(id, spec)));
    },
    store: async (id, spec, response, local, options) => {
      if (options?.automatic !== false && !(await canAutoStore(spec)))
        return false;
      return putBatch([managedWrite(id, spec, response, local, options)]);
    },
    storeBatch: (items) =>
      putBatch(
        items.map(({ id, spec, response, local }) =>
          managedWrite(id, spec, response, local),
        ),
      ),
    remove: async (id, spec) =>
      (await caches.open(cacheName(spec))).delete(key(id, spec)),
  };
};
