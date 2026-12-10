"use strict";

self.WorkTimeResourceReader = function createResourceReader(options) {
  const {
    manifest,
    cache,
    fromLocal,
    toLocal,
    fromInstalled,
    verify,
    fetchAsset,
  } = options;
  const active = new Map();
  const durations = new Map();
  let writes = Promise.resolve();

  function backup(action) {
    const task = writes.then(() =>
      navigator.locks
        ? navigator.locks.request("worktime-resource-heavy", action)
        : action(),
    );
    writes = task.catch(() => false);
    return writes;
  }

  async function get(
    id,
    request,
    {
      cacheOnly = false,
      persist = true,
      priority = "high",
      background = false,
    } = {},
  ) {
    const spec = manifest.resources[id];
    if (!spec) throw Error(`Unknown resource: ${id}`);
    const key = id + (cacheOnly ? ":cached" : "") + (persist ? "" : ":read");
    let task = active.get(key);
    if (!task) {
      task = search();
      active.set(key, task);
      task
        .then(
          (result) => result.saved,
          () => {},
        )
        .finally(() => {
          if (active.get(key) === task) active.delete(key);
        });
    }
    const result = await task;
    return { response: result.response.clone(), saved: result.saved };

    async function valid(promise) {
      try {
        const response = await promise;
        if (await verify(id, response, spec)) return response;
      } catch {
        // A failing source does not prevent an independent source from serving the file.
      }
    }

    async function search() {
      const local = () =>
        spec.ocrWindow ? Promise.resolve() : valid(fromLocal(id, spec));
      const checkStored = async (response) => {
        if (!response) return;
        const verified = await valid(response);
        if (!verified) await cache.remove(id, spec).catch(() => {});
        return verified;
      };
      const wrapper = () => cache.match(id, spec).catch(() => undefined);
      const stored = async () => checkStored(await wrapper());

      let match;
      if (spec.tier === 3 || spec.bytes > 1024 * 1024) {
        const [disk, browser] = await Promise.all([
          spec.ocrWindow
            ? undefined
            : fromLocal(id, spec).catch(() => undefined),
          wrapper(),
        ]);
        const sources = [
          { source: "local", response: disk, check: valid },
          { source: "cache", response: browser, check: checkStored },
        ];
        const latency = (source) => durations.get(id + ":" + source) ?? 0;
        sources.sort((a, b) => latency(a.source) - latency(b.source));
        for (const { source, response, check } of sources) {
          if (!response) continue;
          const start = Date.now();
          const verified = await check(response);
          durations.set(id + ":" + source, Date.now() - start);
          if (!verified) continue;
          match = { response: verified, source };
          break;
        }
      } else {
        const reads = [
          local().then((response) => ({ response, source: "local" })),
          stored().then((response) => ({ response, source: "cache" })),
        ];
        match = await Promise.any(
          reads.map(async (read) => {
            const item = await read;
            if (!item.response) throw Error("Missing resource");
            return item;
          }),
        ).catch(() => undefined);
      }

      let source = match?.source;
      let response = match?.response;
      if (!response && !spec.ocrWindow) {
        response = await valid(fromInstalled(spec.url));
        if (response) source = "installed";
      }
      if (!response && !cacheOnly && !spec.archive) {
        response = await valid(fetchAsset(spec.url, request, priority));
        if (response) source = "network";
      }
      if (!response) throw Error(`Resource unavailable: ${id}`);
      if (!persist)
        return { response, saved: Promise.resolve(source !== "network") };

      const browserCopy =
        (source === "network" || (source === "local" && !spec.preferFolder)) &&
        (await (cache.canAutoStore?.(spec) ??
          spec.bytes <= (manifest.automaticCacheMaxBytes ?? Infinity)))
          ? response.clone()
          : null;
      const folderCopy =
        source !== "local" && !spec.expandedBytes && !spec.ocrWindow
          ? response.clone()
          : null;
      const saved = backup(async () => {
        const existing = source !== "network";
        let localAvailable = source === "local";
        if (folderCopy) {
          localAvailable = Boolean(source === "cache" && (await local()));
          if (!localAvailable)
            localAvailable = await toLocal(id, spec, folderCopy).catch(
              () => false,
            );
          else void folderCopy.body?.cancel();
        }
        if (spec.preferFolder && localAvailable) {
          void browserCopy?.body?.cancel();
          return true;
        }
        if (browserCopy) {
          if (
            source === "network" ||
            !(await cache.match(id, spec).catch(() => undefined))
          ) {
            const stored = await cache
              .store(id, spec, browserCopy, localAvailable, { background })
              .catch(() => false);
            if (!stored) void browserCopy.body?.cancel().catch(() => {});
            return stored || localAvailable || existing;
          }
          void browserCopy.body?.cancel();
        }
        return localAvailable || existing;
      });
      return { response, saved };
    }
  }

  return { get, backup };
};
