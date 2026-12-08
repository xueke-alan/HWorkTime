"use strict";

// Used by the service worker so shell, install, and opportunistic writes share one budget.
self.WorkTimeResourceCache = function createResourceCache(
  manifest,
  scope,
  pinned = async () => new Set(),
) {
  const prefix = "worktime-";
  const managed = prefix + "resources-v1";
  const lastUse = new Map();
  const metadata = new Map();
  let writes = Promise.resolve();

  function locked(action) {
    if (navigator.locks)
      return navigator.locks.request(prefix + "cache-budget", action);
    const task = writes.then(action);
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

  async function entries() {
    const result = [];
    for (const name of await caches.keys()) {
      if (!name.startsWith(prefix)) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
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
        const old = name === managed && request.url !== key(id, spec || {});
        const date = lastUse.get(request.url) || info.saved;
        result.push({
          name,
          cache,
          request,
          index,
          size: info.size,
          date,
          old,
          tier: spec?.tier,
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

  function reserveFor(spec) {
    return spec.tier === 3 ? manifest.baseline.residentBytes : 0;
  }

  function putBatch(items) {
    return locked(async () => {
      const current = await entries();
      const stored = new Map(current.map((entry) => [entry.index, entry]));
      const incoming = new Set(items.map(({ name, url }) => name + " " + url));
      const space = await capacity(current);
      let occupied = space.occupied;
      let protectedKeys;

      for (const { name, url, response, options = {} } of items) {
        const index = name + " " + url;
        const previous = stored.get(index);
        const bytes = options.bytes ?? (await response.clone().blob()).size;
        const ceiling = Math.min(
          manifest.budget - (options.reserve || 0),
          space.deviceBudget,
        );
        let required = occupied + bytes - (previous?.size || 0) - ceiling;

        if (required > 0) {
          if (options.evict === false) return false;
          protectedKeys ??= await pinned();
          const candidates = [...stored.values()].filter(
            (entry) =>
              !incoming.has(entry.index) &&
              entry.name === managed &&
              !protectedKeys.has(entry.request.url) &&
              (entry.old || entry.tier === 3),
          );
          candidates.sort(
            (a, b) =>
              Number(b.old) - Number(a.old) ||
              Number(b.local) - Number(a.local) ||
              a.date - b.date,
          );
          if (candidates.reduce((sum, item) => sum + item.size, 0) < required)
            return false;
          for (const item of candidates) {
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
          old: name === managed && url !== key(id, spec || {}),
          tier: spec?.tier,
          local: !!options.local,
        });
        occupied += bytes - (previous?.size || 0);
        metadata.set(index, { size: bytes, saved, local: !!options.local });
      }
      return true;
    });
  }

  function managedWrite(id, spec, response, local, evict = true) {
    return {
      name: managed,
      url: key(id, spec),
      response,
      options: {
        bytes: spec.bytes,
        local,
        reserve: reserveFor(spec),
        evict,
      },
    };
  }

  async function match(id, spec) {
    const url = key(id, spec);
    const response = await caches.match(url, { cacheName: managed });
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

  return {
    put: (name, url, response, options) =>
      putBatch([{ name, url, response, options }]),
    putBatch,
    key,
    match,
    reader,
    hasSpace(id, spec) {
      return locked(async () => {
        const current = await entries();
        const { occupied, deviceBudget } = await capacity(current);
        const index = managed + " " + key(id, spec);
        const previous = current.find((entry) => entry.index === index);
        return (
          occupied + spec.bytes - (previous?.size || 0) <=
          Math.min(manifest.budget - reserveFor(spec), deviceBudget)
        );
      });
    },
    async hasAll(items) {
      const urls = new Set(
        (await (await caches.open(managed)).keys()).map(({ url }) => url),
      );
      return items.every(([id, spec]) => urls.has(key(id, spec)));
    },
    dropCopies(ids) {
      return locked(async () => {
        const removing = new Set(ids);
        for (const name of await caches.keys()) {
          if (!name.startsWith(prefix)) continue;
          const cache = await caches.open(name);
          for (const request of await cache.keys()) {
            if (
              request.url.startsWith(scope) &&
              removing.has(identity(request.url))
            ) {
              await cache.delete(request);
              metadata.delete(name + " " + request.url);
              lastUse.delete(request.url);
            }
          }
        }
      });
    },
    store: (id, spec, response, local, { evict } = {}) =>
      putBatch([managedWrite(id, spec, response, local, evict)]),
    storeBatch: (items) =>
      putBatch(
        items.map(({ id, spec, response, local }) =>
          managedWrite(id, spec, response, local),
        ),
      ),
    remove: async (id, spec) =>
      (await caches.open(managed)).delete(key(id, spec)),
  };
};
