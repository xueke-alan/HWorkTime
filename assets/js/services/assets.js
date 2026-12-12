"use strict";
/** Shared classic-script loader: works over file:// and HTTP without fetch/import. */
WorkTimeApp.services.assets = (() => {
  // The source lives in services/, while the published bundle lives in js/.
  const source = document.currentScript.src;
  const root = new URL(source.slice(0, source.lastIndexOf("/assets/js/") + 1));
  const versions = WorkTimeApp.data.assetVersions || {};
  const pending = new Map();
  const elements = new Map();
  const prefetches = new Map();
  const idleListeners = new Set();
  const changed = () => idleListeners.forEach((listener) => listener());
  function whenIdle({ signal } = {}) {
    return new Promise((resolve, reject) => {
      let timer;
      function finish(error) {
        clearTimeout(timer);
        idleListeners.delete(check);
        signal?.removeEventListener("abort", abort);
        if (error) reject(error);
        else resolve();
      }
      function abort() {
        finish(new DOMException("Cancelled", "AbortError"));
      }
      function check() {
        clearTimeout(timer);
        if (!elements.size) timer = setTimeout(() => finish(), 250);
      }
      if (signal?.aborted) return abort();
      signal?.addEventListener("abort", abort, { once: true });
      idleListeners.add(check);
      check();
    });
  }
  function load(
    path,
    style = false,
    {
      fetchPriority = style &&
      WorkTimeApp.data.deferredSiteStyles?.includes(path)
        ? "high"
        : "auto",
      before,
      deferDuringCalendar = false,
    } = {},
  ) {
    if (pending.has(path)) {
      if (fetchPriority === "high" && elements.has(path))
        elements.get(path).fetchPriority = "high";
      return pending.get(path).task;
    }
    if (fetchPriority === "high") {
      const hint = prefetches.get(path)?.link;
      if (hint?.onload) hint.fetchPriority = "high";
    }
    const element = document.createElement(style ? "link" : "script");
    const task = new Promise((resolve, reject) => {
      let completed = false,
        activationTimer;
      element.fetchPriority = fetchPriority;
      elements.set(path, element);
      changed();
      const url = new URL(path, root);
      if (versions[path]) url.searchParams.set("v", versions[path]);
      if (style) {
        element.rel = "stylesheet";
        element.href = url.href;
        if (deferDuringCalendar) element.media = "not all";
      } else element.src = url.href;
      const timer = setTimeout(
        () => finish(Error("Asset timed out: " + path)),
        15000,
      );
      function finish(error) {
        if (completed) return;
        completed = true;
        clearTimeout(timer);
        clearTimeout(activationTimer);
        element.onload = element.onerror = null;
        elements.delete(path);
        changed();
        if (error) {
          element.remove();
          reject(error);
        } else resolve();
      }
      element.onload = () => {
        if (!style || !deferDuringCalendar) return finish();
        const activate = () => {
          if (
            document.querySelector(
              '.is-attendance-transition,#yearViewToggle[data-transitioning="true"],#yearCalendar[data-transitioning="true"]',
            )
          ) {
            activationTimer = setTimeout(activate, 50);
            return;
          }
          element.media = "all";
          finish();
        };
        activate();
      };
      element.onerror = () => finish(Error("Asset failed: " + path));
      if (before?.parentNode === document.head)
        document.head.insertBefore(element, before);
      else document.head.append(element);
    });
    pending.set(path, { task, element });
    // A failed load is retryable; successful scripts execute only once.
    task.catch(() => pending.delete(path));
    return task;
  }
  function script(path, options) {
    const task = load(path, false, options);
    if (!options?.validate) return task;
    return task.then(() => {
      if (options.validate()) return;
      // The load event can fire for a script whose contents failed to execute.
      const entry = pending.get(path);
      if (entry?.task === task) {
        entry.element.remove();
        pending.delete(path);
      }
      throw Error("Asset did not initialize: " + path);
    });
  }
  async function scripts(paths) {
    for (const path of paths) await load(path);
  }
  function prefetch(path, style = false, { signal } = {}) {
    const cancelled = () => new DOMException("Cancelled", "AbortError");
    if (signal?.aborted) return Promise.reject(cancelled());
    if (pending.has(path)) return pending.get(path).task;
    if (prefetches.has(path)) return prefetches.get(path).task;
    // Optional features may stay unused for the entire visit. Prefetch their
    // bytes without promising immediate use, executing scripts or applying CSS.
    const link = document.createElement("link");
    const task = new Promise((resolve, reject) => {
      const url = new URL(path, root);
      if (versions[path]) url.searchParams.set("v", versions[path]);
      link.rel = "prefetch";
      link.as = style ? "style" : "script";
      link.fetchPriority = "low";
      link.href = url.href;
      const timer = setTimeout(
        () => finish(Error("Prefetch timed out: " + path)),
        15000,
      );
      const abort = () => finish(cancelled());
      function finish(error) {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        link.onload = link.onerror = null;
        if (error) {
          link.remove();
          reject(error);
        } else resolve();
      }
      link.onload = () => finish();
      link.onerror = () => finish(Error("Prefetch failed: " + path));
      signal?.addEventListener("abort", abort, { once: true });
      document.head.append(link);
    });
    prefetches.set(path, { task, link });
    task.catch(() => prefetches.delete(path));
    return task;
  }
  function canWarm() {
    return (
      root.protocol === "file:" ||
      (navigator.onLine !== false &&
        !navigator.connection?.saveData &&
        !["slow-2g", "2g"].includes(navigator.connection?.effectiveType))
    );
  }
  async function waitForWarmup(signal) {
    const options = { signal };
    const { backgroundActivity } = WorkTimeApp.services;
    await backgroundActivity.whenIdle(options);
    await whenIdle(options);
    await backgroundActivity.whenIdle(options);
    return !signal.aborted && canWarm();
  }
  // The standard and development workspaces can become idle on the same
  // tick. Queue one optional stage at a time and re-check idle after the
  // previous stage. Direct foreground loads bypass this queue entirely.
  let warmTail = Promise.resolve();
  async function warmSequentially(tasks, signal) {
    for (const task of tasks) {
      if (signal.aborted || !canWarm()) return;
      warmTail = warmTail
        .then(async () => {
          if (signal.aborted || !canWarm() || !(await waitForWarmup(signal)))
            return;
          await task();
        })
        .catch(() => {
          // The regular entry can retry a failed optional asset.
        });
      await warmTail;
    }
  }
  async function warmDeferredStyles(signal) {
    for (const path of WorkTimeApp.data.deferredSiteStyles ?? []) {
      if (signal.aborted || !canWarm()) return;
      // The agenda entry warms these after its script and only when available.
      if (
        path === "assets/css/agenda-view.css" ||
        path === "assets/css/agenda-editor.css"
      )
        continue;
      if (pending.has(path)) continue;
      if (!(await waitForWarmup(signal))) return;
      // A failed hint leaves the normal stylesheet load available on demand.
      await prefetch(path, true, { signal }).catch(() => {});
    }
  }
  return {
    url: (path) => new URL(path, root).href,
    prefetch,
    script,
    style: (path, options) => load(path, true, options),
    scripts,
    warmDeferredStyles,
    warmSequentially,
    whenIdle,
  };
})();
