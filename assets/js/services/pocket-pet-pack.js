"use strict";
WorkTimeApp.services.pocketPetPack = (() => {
  const path = "assets/vendor/pocket-pet-media/pocket-pet-media-1.15.3.zip";
  const directory = "assets/vendor/pocket-companion/";
  const cacheName = "worktime-pocket-pet-media";
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const service = WorkTimeApp.services;
  const now = () => globalThis.performance?.now() ?? Date.now();
  const elapsed = (start) => Math.round((now() - start) * 10) / 10;
  let pageInstaller;
  let pageMedia;
  let pageMediaReady = false;
  let warming = false;
  const web = () =>
    /^https?:$/.test(location.protocol) && !lifetime.signal.aborted;

  function workerRequest(request, timing) {
    const controller = navigator.serviceWorker.controller;
    if (!controller) {
      if (timing) timing.status = "noController";
      return Promise.resolve(null);
    }
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const sentAt = now();
      let acknowledgedAt;
      function record(status) {
        if (!timing) return;
        timing.status = status;
        if (acknowledgedAt === undefined) timing.ackWaitMs = elapsed(sentAt);
        else timing.replyWaitMs = elapsed(acknowledgedAt);
      }
      function close() {
        clearTimeout(timeout);
        channel.port1.close();
        lifetime.signal.removeEventListener("abort", cancel);
      }
      function cancel() {
        record("aborted");
        close();
        reject(lifetime.signal.reason);
      }
      function noResponse() {
        record(acknowledgedAt === undefined ? "ackTimeout" : "replyTimeout");
        close();
        resolve(null);
      }
      let timeout = setTimeout(noResponse, 3000);
      channel.port1.onmessage = ({ data }) => {
        if (data.accepted) {
          acknowledgedAt = now();
          if (timing) timing.ackWaitMs = elapsed(sentAt);
          clearTimeout(timeout);
          timeout = setTimeout(noResponse, 60000);
          return;
        }
        record(
          data.unsupported
            ? "unsupported"
            : data.ok === false
              ? "error"
              : acknowledgedAt === undefined
                ? "replyWithoutAck"
                : "ok",
        );
        close();
        resolve(data.unsupported ? null : data);
      };
      lifetime.signal.addEventListener("abort", cancel, { once: true });
      try {
        controller.postMessage(
          { action: "resources:pocket-pet-media", ...request },
          [channel.port2],
        );
      } catch {
        record("postFailed");
        close();
        resolve(null);
      }
    });
  }

  async function createPageInstaller() {
    const { assets } = service;
    await Promise.all([
      assets.script(directory + "offline-data.js"),
      assets.script(directory + "media-install.js"),
    ]);
    const { edition, manifest } = WorkTimeApp.games.pocketOfflineData;
    const media = globalThis.WorkTimePocketMedia;
    const url = assets.url(path);
    const cache = async () => globalThis.caches?.open(cacheName);
    const key = (name) => media.fallbackKey(url, edition, name);

    async function* archives(priority, timing) {
      await assets.script(directory + "zip-runtime.js");
      const legacy = await cache()
        .then((store) => store?.match(url))
        .catch(() => null);
      if (legacy)
        yield { blob: await legacy.blob(), source: "legacyBrowserZip" };
      const blob = await media.measure(timing, "zipDownloadMs", async () => {
        const response = await fetch(url, {
          signal: lifetime.signal,
          priority,
          cache: "no-store",
          mode: "same-origin",
        });
        if (
          !response.ok ||
          /^text\/html\b/i.test(response.headers.get("content-type") || "") ||
          Number(response.headers.get("content-length")) > media.maxZipBytes
        )
          throw Error("Pocket Companion media is unavailable");
        return response.blob();
      });
      yield { blob, source: "pageFetch" };
    }

    return media.createInstaller({
      edition,
      version: path.slice(path.lastIndexOf("-") + 1, -4),
      entries: Object.fromEntries(
        Object.keys(manifest).map((name) => [name, {}]),
      ),
      verify: async (name, blob) =>
        (await media.digest(
          new Blob([`blob ${blob.size}\0`, blob]),
          "SHA-1",
        )) === manifest[name],
      withRoot: async (action) => service.runtimeFolder?.withLocalFiles(action),
      archives,
      browser: {
        async complete() {
          const marker = await (await cache())?.match(key());
          return (await marker?.text()) === edition;
        },
        async read(name) {
          return (await (await cache())?.match(key(name)))?.blob();
        },
        async reader() {
          const store = await cache();
          if (!store) return null;
          const urls = new Set((await store.keys()).map(({ url }) => url));
          return async (name) => {
            const url = key(name);
            if (!urls.has(url)) return null;
            return (await store.match(url))?.blob();
          };
        },
        async save(files) {
          const store = await cache();
          if (!store) return false;
          await media.inBatches(files, ([name, blob]) =>
            store.put(key(name), new Response(blob)),
          );
          await store.put(key(), new Response(edition));
          await store.delete(url);
          return true;
        },
      },
    });
  }

  function localInstaller() {
    pageInstaller ||= createPageInstaller().catch((error) => {
      pageInstaller = undefined;
      throw error;
    });
    return pageInstaller;
  }

  async function readMedia(priority, details) {
    const managed = service.resources?.managed();
    const workerTiming = { status: managed ? undefined : "notManaged" };
    if (details) details.serviceWorker = workerTiming;
    const cacheCheckStarted = now();
    if (
      managed &&
      (await globalThis.caches?.has?.(cacheName).catch(() => false))
    ) {
      const installer = await localInstaller().catch(() => null);
      const cached = await installer?.readCached().catch(() => null);
      if (details) details.pageCacheCheckMs = elapsed(cacheCheckStarted);
      if (cached) {
        workerTiming.status = "skippedCacheHit";
        if (details) {
          details.path = "pageCache";
          details.read = cached.timing;
        }
        void installer.preserveFolder(cached.files).catch(() => {});
        return cached.files;
      }
    }
    const result = managed && (await workerRequest({}, workerTiming));
    if (result) {
      if (details) {
        details.path = "serviceWorker";
        details.read = result.timing;
      }
      return result.files ? new Map(result.files) : null;
    }
    const started = now();
    const installer = await localInstaller();
    if (details) {
      details.path = "pageInstaller";
      details.pageSetupMs = elapsed(started);
    }
    const { files, timing } = await installer.prepare(priority);
    if (details) details.read = timing;
    return files;
  }

  async function get(priority = "high", details) {
    if (!web()) {
      if (details) details.serviceWorker = { status: "notUsed" };
      return null;
    }
    if (pageMedia && details)
      details.path = pageMediaReady ? "pageMemory" : "pendingPageRequest";
    pageMedia ||= readMedia(priority, details).then(
      (files) => {
        pageMediaReady = Boolean(files);
        if (!files) pageMedia = undefined;
        return files;
      },
      (error) => {
        pageMedia = undefined;
        throw error;
      },
    );
    return pageMedia;
  }

  async function portrait(name) {
    if (!web()) return null;
    if (pageMedia) return (await pageMedia)?.get(name);
    const result =
      service.resources?.managed() && (await workerRequest({ name }));
    if (result) return result.blob;
    return (await (await localInstaller()).portrait(name))?.blob;
  }

  async function preserve() {
    if (!web()) return false;
    const result =
      service.resources?.managed() && (await workerRequest({ warm: true }));
    if (result) return result.ok;
    return (await (await localInstaller()).prepare("low")).saved;
  }

  function canWarm() {
    const connection = navigator.connection;
    return (
      web() &&
      !service.resources?.managed() &&
      navigator.onLine !== false &&
      !connection?.saveData &&
      !["slow-2g", "2g"].includes(connection?.effectiveType)
    );
  }

  async function warm() {
    if (warming || !canWarm()) return;
    warming = true;
    try {
      await service.backgroundActivity.whenIdle(options);
      await service.assets.whenIdle(options);
      await service.backgroundActivity.whenIdle(options);
      if (canWarm()) await preserve();
    } catch {
      // Reconnect or opening the game can retry.
    } finally {
      warming = false;
    }
  }

  document.addEventListener(
    "worktime:ready",
    () => {
      if (!web()) return;
      void warm();
      window.addEventListener("online", warm, options);
      const folder = service.runtimeFolder;
      if (!folder) return;
      const availableRevision = () =>
        folder.state.status === "available" && !folder.state.busy
          ? folder.state.revision
          : undefined;
      let revision = availableRevision();
      const unsubscribe = folder.subscribe(() => {
        const next = availableRevision();
        if (next === undefined || next === revision) return;
        revision = next;
        void preserve().catch(() => {});
      });
      lifetime.signal.addEventListener("abort", unsubscribe, { once: true });
    },
    { ...options, once: true },
  );
  const stop = () => {
    lifetime.abort();
    pageMedia = undefined;
    pageMediaReady = false;
  };
  document.addEventListener("worktime:failed", stop, options);
  window.addEventListener("pagehide", stop, options);
  return { get, portrait };
})();
