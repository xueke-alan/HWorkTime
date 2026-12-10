"use strict";

WorkTimeApp.services.resources = (() => {
  const workers = navigator.serviceWorker;
  const manifest = document.querySelector(
    'meta[name="resource-manifest"]',
  )?.content;
  let started = false;
  let ocrCacheUntil = () => 0;
  let reportedOcrCacheUntil;
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const managed = () => Boolean(manifest && workers?.controller);

  function publish(forceHidden = false, retry = false) {
    if (!started || !managed()) return;
    const { language, config } = WorkTimeApp.i18n;
    const locale = config.history === "zh-CN" ? "" : config.history + "/";
    const month = String(new Date().getMonth() + 1).padStart(2, "0");
    const connection = navigator.connection;
    reportedOcrCacheUntil = ocrCacheUntil();
    workers.controller.postMessage({
      action: "resources:page",
      visible: !forceHidden && !document.hidden && navigator.onLine !== false,
      slow:
        !!connection?.saveData ||
        ["slow-2g", "2g"].includes(connection?.effectiveType),
      locale: language,
      history: `assets/data/history/${locale}${month}.js`,
      development: WorkTimeApp.isDevelopmentEnabled(),
      ocrCacheUntil: reportedOcrCacheUntil,
      retry,
    });
  }

  function start() {
    if (started || !manifest || !workers) return;
    started = true;
    try {
      localStorage.removeItem("worktime.resource-local-models");
    } catch {
      // Resource selection does not depend on local storage access.
    }
    publish();
    workers.addEventListener("controllerchange", () => publish(), options);
    document.addEventListener("visibilitychange", () => publish(), options);
    document.addEventListener(
      "worktime:languagechange",
      () => publish(),
      options,
    );
    addEventListener("online", () => publish(false, true), options);
    addEventListener("offline", () => publish(true), options);
    addEventListener(
      "pagehide",
      (event) => {
        publish(true);
        if (!event.persisted) lifetime.abort();
      },
      options,
    );
    addEventListener(
      "pageshow",
      (event) => {
        if (event.persisted) publish();
      },
      options,
    );
  }

  function atlasRequest(data) {
    const controller = workers?.controller;
    if (!manifest || !controller) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      const finish = (reply) => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(reply);
      };
      const timeout = setTimeout(() => finish(undefined), 15000);
      channel.port1.onmessage = (event) => finish(event.data);
      try {
        controller.postMessage({ action: "resources:atlas", ...data }, [
          channel.port2,
        ]);
      } catch {
        channel.port2.close();
        finish(undefined);
      }
    });
  }

  return {
    start,
    managed,
    configured: () => Boolean(manifest && workers),
    setOcrCacheCalendar(getUntil) {
      ocrCacheUntil = getUntil;
    },
    refreshOcrCache() {
      if (started && ocrCacheUntil() !== reportedOcrCacheUntil) publish();
    },
    async readAtlas(read) {
      return (await atlasRequest({ read }))?.blob;
    },
    async storeAtlases(entries, local, complete) {
      return (await atlasRequest({ entries, local, complete }))?.ok === true;
    },
    prioritize(id) {
      if (!managed()) return false;
      workers.controller.postMessage({ action: "resources:prioritize", id });
      return true;
    },
  };
})();
