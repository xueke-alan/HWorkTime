"use strict";

WorkTimeApp.services.resources = (() => {
  const workers = navigator.serviceWorker;
  const manifest = document.querySelector(
    'meta[name="resource-manifest"]',
  )?.content;
  const key = "worktime.resource-local-models";
  let started = false;
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const managed = () => Boolean(manifest && workers?.controller);

  function localModels() {
    try {
      const models = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(models)
        ? models.filter((id) => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  }

  function publish(forceHidden = false, retry = false) {
    if (!started || !managed()) return;
    const { language, config } = WorkTimeApp.i18n;
    const locale = config.history === "zh-CN" ? "" : config.history + "/";
    const month = String(new Date().getMonth() + 1).padStart(2, "0");
    const connection = navigator.connection;
    workers.controller.postMessage({
      action: "resources:page",
      visible: !forceHidden && !document.hidden && navigator.onLine !== false,
      slow:
        !!connection?.saveData ||
        ["slow-2g", "2g"].includes(connection?.effectiveType),
      locale: language,
      history: `assets/data/history/${locale}${month}.js`,
      development: WorkTimeApp.isDevelopmentEnabled(),
      localModels: localModels(),
      retry,
    });
  }

  function start() {
    if (started || !manifest || !workers) return;
    started = true;
    publish();
    workers.addEventListener(
      "controllerchange",
      () => {
        publish();
        showSettings();
      },
      options,
    );
    document.addEventListener("visibilitychange", () => publish(), options);
    document.addEventListener(
      "worktime:languagechange",
      () => publish(),
      options,
    );
    addEventListener("online", () => publish(false, true), options);
    addEventListener("offline", () => publish(true), options);
    addEventListener(
      "storage",
      (event) => {
        if (event.key === key) publish();
      },
      options,
    );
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
    showSettings();
  }

  let settingsBound = false;
  function showSettings() {
    const settings = document.getElementById("resourceModelSettings");
    if (!settings || !managed()) return;
    settings.hidden = false;
    function labels() {
      const chinese = WorkTimeApp.i18n.language.startsWith("zh");
      settings.querySelector("summary").textContent = chinese
        ? "模型资源"
        : "Model resources";
      settings.querySelector(".help").textContent = chinese
        ? "勾选后只从运行文件夹读取对应模型。OCR 使用 models/overtime-ocr，游戏模型使用 game/ 下的对应目录。"
        : "Checked groups load only from the runtime folder. Use models/overtime-ocr for OCR and the matching game/ directory for game models.";
    }
    labels();
    if (settingsBound) return;
    settingsBound = true;
    document.addEventListener("worktime:languagechange", labels, options);
    settings.addEventListener(
      "toggle",
      () => {
        if (!settings.open || !managed()) return;
        const channel = new MessageChannel();
        channel.port1.onmessage = (event) => {
          channel.port1.close();
          const groups = new Map();
          for (const id of event.data.models) {
            const group = id.split("/")[2];
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push(id);
          }
          const list = document.getElementById("resourceModelList");
          list.replaceChildren(
            ...[...groups].map(([name, ids]) => {
              const row = document.createElement("div");
              const label = document.createElement("label");
              const input = document.createElement("input");
              input.type = "checkbox";
              input.checked = ids.every((id) => localModels().includes(id));
              input.addEventListener("change", () => {
                const next = localModels().filter((id) => !ids.includes(id));
                if (input.checked) next.push(...ids);
                WorkTimeApp.services.resources.setLocalModels(next);
              });
              label.append(input, ` ${name}`);
              row.append(label);
              return row;
            }),
          );
        };
        workers.controller.postMessage({ action: "resources:models" }, [
          channel.port2,
        ]);
      },
      options,
    );
  }

  return {
    start,
    managed,
    configured: () => Boolean(manifest && workers),
    localModels,
    storeAtlases(entries, local, complete) {
      if (!managed()) return Promise.resolve(false);
      return new Promise((resolve) => {
        const channel = new MessageChannel();
        const finish = (ok) => {
          clearTimeout(timeout);
          channel.port1.close();
          resolve(ok);
        };
        const timeout = setTimeout(() => finish(false), 15000);
        channel.port1.onmessage = (event) => finish(event.data.ok === true);
        workers.controller.postMessage(
          { action: "resources:atlas", entries, local, complete },
          [channel.port2],
        );
      });
    },
    setLocalModels(ids) {
      localStorage.setItem(key, JSON.stringify([...new Set(ids)]));
      publish();
    },
    modelUrl(url) {
      const target = new URL(url);
      const root = WorkTimeApp.services.assets.url("");
      if (
        !target.href.startsWith(root) ||
        !localModels().includes(target.href.slice(root.length).split("?")[0])
      )
        return target;
      if (!managed())
        throw Error("Local models require the installed resource service");
      target.searchParams.set("source", "local");
      return target;
    },
    prioritize(id) {
      if (!managed()) return false;
      workers.controller.postMessage({ action: "resources:prioritize", id });
      return true;
    },
  };
})();
