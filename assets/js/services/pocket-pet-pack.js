"use strict";
WorkTimeApp.services.pocketPetPack = (() => {
  const path = "assets/vendor/pocket-pet-media/pocket-pet-media-1.15.3.zip";
  const cacheName = "worktime-pocket-pet-media";
  const maxBytes = 20 * 1024 * 1024;
  const lifetime = new AbortController();
  let download;
  let invalidating;
  let warming = false;
  const web = () => /^https?:$/.test(location.protocol);
  const url = () => WorkTimeApp.services.assets.url(path);
  const cache = async () => globalThis.caches?.open(cacheName);
  const validSize = (blob) => blob.size > 0 && blob.size <= maxBytes;

  async function read(priority) {
    const key = url();
    const store = await cache().catch(() => null);
    const saved = await store?.match(key).catch(() => null);
    const cached = await saved?.blob().catch(() => null);
    if (cached && validSize(cached)) return cached;
    if (saved) await store.delete(key).catch(() => {});
    const response = await fetch(key, {
      signal: lifetime.signal,
      priority,
      cache: "no-store",
      mode: "same-origin",
    });
    if (
      response.status !== 200 ||
      /^text\/html\b/i.test(response.headers.get("content-type") || "") ||
      Number(response.headers.get("content-length")) > maxBytes
    )
      throw Error("Pocket Companion media is unavailable");
    const blob = await response.blob();
    if (!validSize(blob)) throw Error("Invalid Pocket Companion media size");
    await store?.put(key, new Response(blob)).catch(() => {});
    return blob;
  }

  async function get(priority = "high") {
    if (invalidating) await invalidating;
    if (!web() || lifetime.signal.aborted) return null;
    if (!download) {
      download = read(priority);
      download.catch(() => (download = undefined));
    }
    return download;
  }

  async function discard(blob) {
    if (!download || (await download.catch(() => null)) !== blob) return;
    invalidating ||= cache()
      .then((store) => store?.delete(url()))
      .catch(() => {})
      .finally(() => {
        download = undefined;
        invalidating = undefined;
      });
    await invalidating;
  }

  function canWarm() {
    const connection = navigator.connection;
    return (
      web() &&
      !lifetime.signal.aborted &&
      navigator.onLine !== false &&
      !connection?.saveData &&
      !["slow-2g", "2g"].includes(connection?.effectiveType)
    );
  }

  async function warm() {
    if (warming || download || !canWarm()) return;
    warming = true;
    try {
      const { assets, backgroundActivity } = WorkTimeApp.services;
      const options = { signal: lifetime.signal };
      await backgroundActivity.whenIdle(options);
      await assets.whenIdle(options);
      await backgroundActivity.whenIdle(options);
      if (canWarm()) await get("low");
    } catch {
      // A later online event or explicit game launch can retry.
    } finally {
      warming = false;
    }
  }

  const options = { signal: lifetime.signal };
  document.addEventListener(
    "worktime:ready",
    () => {
      void warm();
      window.addEventListener("online", warm, options);
    },
    { ...options, once: true },
  );
  const stop = () => {
    lifetime.abort();
    download = undefined;
  };
  document.addEventListener("worktime:failed", stop, options);
  window.addEventListener("pagehide", stop, options);
  return { get, discard };
})();
