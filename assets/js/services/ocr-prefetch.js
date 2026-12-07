"use strict";
/** Reuse the worker's verified model storage without loading the OCR engine. */
(() => {
  if (
    !/^https?:$/.test(location.protocol) ||
    !window.isSecureContext ||
    !navigator.serviceWorker
  )
    return;
  const lifetime = new AbortController();
  const files = ["PP-OCRv6_tiny_det.tar", "PP-OCRv6_tiny_rec.tar"];
  let ready = false;
  let running = false;
  async function warm() {
    if (
      WorkTimeApp.services.resources?.configured() ||
      !ready ||
      running ||
      lifetime.signal.aborted ||
      document.readyState !== "complete" ||
      !navigator.serviceWorker.controller ||
      navigator.onLine === false
    )
      return;
    running = true;
    const options = { signal: lifetime.signal };
    try {
      while (files.length) {
        const { backgroundActivity, assets } = WorkTimeApp.services;
        await backgroundActivity.whenIdle(options);
        await assets.whenIdle(options);
        await backgroundActivity.whenIdle(options);
        lifetime.signal.throwIfAborted();
        if (!navigator.serviceWorker.controller || navigator.onLine === false)
          return;
        const response = await fetch(
          new URL("assets/vendor/overtime-ocr/" + files[0], document.baseURI),
          { ...options, priority: "low" },
        );
        if (!response.ok) return;
        await response.arrayBuffer();
        files.shift();
      }
    } catch {
      // Background failures are silent; online/controller changes can retry.
    } finally {
      running = false;
    }
  }
  document.addEventListener(
    "worktime:ready",
    () => {
      ready = true;
      void warm();
    },
    { once: true },
  );
  window.addEventListener("load", warm);
  window.addEventListener("online", warm);
  navigator.serviceWorker.addEventListener("controllerchange", warm);
  window.addEventListener(
    "pagehide",
    () => {
      lifetime.abort();
      window.removeEventListener("load", warm);
      window.removeEventListener("online", warm);
      navigator.serviceWorker.removeEventListener("controllerchange", warm);
    },
    { once: true },
  );
})();
