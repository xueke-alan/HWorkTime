"use strict";
/** Browser installation capability; harmless on file:// and unsupported browsers. */
WorkTimeApp.services.pwaInstall = (() => {
  let deferred = null;
  let installed = false;
  let canReload = () => false;
  let pendingUpdate = null;
  let preparingUpdate = false;
  let reloadRequested = false;
  let updateStatus = null;
  let checkingSince = 0;
  let statusTimer;
  const listeners = new Set();
  const updateListeners = new Set();
  const notify = () => listeners.forEach((listener) => listener());
  function publishUpdate(phase, version) {
    clearTimeout(statusTimer);
    if (updateStatus?.phase === phase && updateStatus?.version === version)
      return;
    updateStatus = phase ? { phase, version } : null;
    updateListeners.forEach((listener) => listener(updateStatus));
  }
  function showUpdateResult(result) {
    if (!updateStatus || result === "blocked" || result === "reloading") return;
    const phase =
      result === "failed" &&
      (preparingUpdate || updateStatus.phase === "reloading")
        ? "updateFailed"
        : result;
    function show() {
      publishUpdate(phase);
      statusTimer = setTimeout(() => publishUpdate(), 2000);
    }
    // Let the existing footer roll settle for a quick check result.
    const remaining =
      updateStatus.phase === "checking"
        ? 600 - (performance.now() - checkingSince)
        : 0;
    if (remaining > 0) statusTimer = setTimeout(show, remaining);
    else show();
  }
  const standalone = () =>
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true;
  const canUse = () => !!deferred && !standalone() && !installed;
  function onBeforeInstall(event) {
    event.preventDefault();
    installed = false;
    deferred = event;
    notify();
    document.dispatchEvent(new Event("worktime:installavailable"));
  }
  function onInstalled() {
    installed = true;
    deferred = null;
    notify();
  }
  window.addEventListener("beforeinstallprompt", onBeforeInstall);
  window.addEventListener("appinstalled", onInstalled);
  function replacementWorker(workers, registration, previous) {
    const controller = workers.controller;
    return (
      (controller !== previous && controller) ||
      registration?.waiting ||
      registration?.installing ||
      (registration?.active !== previous && registration?.active)
    );
  }
  async function findCandidate(workers, registration, previous, signal) {
    const replacement = () =>
      replacementWorker(workers, registration, previous);
    const available = replacement();
    if (available || !previous) return available;

    let discover;
    const found = new Promise((resolve) => {
      discover = () => {
        const worker = replacement();
        if (worker) resolve(worker);
      };
    });
    registration.addEventListener("updatefound", discover, { signal });
    workers.addEventListener("controllerchange", discover, { signal });
    try {
      // Discovery and takeover can happen before update() settles.
      return await Promise.race([
        found,
        registration.update().then(
          () => replacement() || previous,
          (error) => {
            const worker = replacement();
            if (worker) return worker;
            throw error;
          },
        ),
      ]);
    } finally {
      registration.removeEventListener("updatefound", discover);
      workers.removeEventListener("controllerchange", discover);
    }
  }
  function waitForControl(workers, registration, candidate, previous, signal) {
    return new Promise((resolve, reject) => {
      let requestedActivation = false;
      function finish() {
        const controller = workers.controller;
        const controlled =
          controller?.state === "activated" &&
          (controller === candidate || controller !== previous);
        const failed = signal.aborted || candidate.state === "redundant";
        if (!controlled && !failed) {
          if (registration?.waiting === candidate && !requestedActivation) {
            requestedActivation = true;
            try {
              candidate.postMessage({ action: "site-update:activate" });
            } catch {
              // The worker can start activating before the message is sent.
            }
          }
          return;
        }
        workers.removeEventListener("controllerchange", finish);
        candidate.removeEventListener("statechange", finish);
        signal.removeEventListener("abort", finish);
        if (controlled && !signal.aborted) resolve(controller);
        else reject(Error("Service worker did not take control"));
      }
      workers.addEventListener("controllerchange", finish);
      candidate.addEventListener("statechange", finish);
      signal.addEventListener("abort", finish);
      finish();
    });
  }
  function waitToReload(signal) {
    return new Promise((resolve) => {
      const timer = setTimeout(finish, 600);
      function finish() {
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      }
      signal.addEventListener("abort", finish, { once: true });
      if (signal.aborted) finish();
    });
  }
  async function installedVersion(signal) {
    const read = new AbortController();
    const timer = setTimeout(() => read.abort(), 4000);
    try {
      const response = await fetch("./.worktime-installed-version", {
        cache: "no-store",
        signal: AbortSignal.any([signal, read.signal]),
      });
      if (!response.ok) return;
      const { version } = await response.json();
      if (
        typeof version === "string" &&
        /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version)
      )
        return version;
    } finally {
      clearTimeout(timer);
    }
  }
  async function applyUpdate(signal, setDeadline) {
    const workers = navigator.serviceWorker;
    const pageVersion = document.getElementById("siteVersion")?.textContent;
    if (!pageVersion) return "failed";
    const previous = workers.controller;
    const scope = new URL("./", location.href).href;
    let registration = await workers.getRegistration(scope);
    signal.throwIfAborted();
    if (registration?.scope !== scope) registration = undefined;
    let candidate = replacementWorker(workers, registration, previous);
    let controller = previous;
    let version;
    // An already installed update is usable even if the next online check fails.
    if (registration && !candidate && previous?.state === "activated") {
      version = await installedVersion(signal).catch(() => undefined);
      signal.throwIfAborted();
      candidate = replacementWorker(workers, registration, previous);
    }
    if (
      !candidate &&
      (!version || version === pageVersion || workers.controller !== previous)
    ) {
      registration ??= await workers.register("./service-worker.js", {
        updateViaCache: "none",
      });
      signal.throwIfAborted();
      candidate = await findCandidate(workers, registration, previous, signal);
      signal.throwIfAborted();
      if (!candidate) return "failed";
    }
    if (candidate) {
      if (candidate !== previous && candidate.state !== "activated") {
        setDeadline(75000);
        preparingUpdate = true;
        if (previous || updateStatus) publishUpdate("preparing");
      }
      controller = await waitForControl(
        workers,
        registration,
        candidate,
        previous,
        signal,
      );
      if (controller !== previous || !version)
        version = await installedVersion(signal);
      signal.throwIfAborted();
    }
    if (!version || workers.controller !== controller) return "failed";
    if (version === pageVersion) return "current";
    setDeadline(0);
    if (canReload()) {
      publishUpdate("reloading", version);
      await waitToReload(signal);
      signal.throwIfAborted();
      if (workers.controller !== controller) return "failed";
      if (canReload()) {
        location.reload();
        reloadRequested = true;
        // A canceled navigation leaves this document and its footer in place.
        setTimeout(() => {
          reloadRequested = false;
          showUpdateResult("failed");
        }, 8000);
        return "reloading";
      }
    }
    publishUpdate("blocked", version);
    return "blocked";
  }
  const updatesSupported = () =>
    /^https?:$/.test(location.protocol) &&
    window.isSecureContext &&
    "serviceWorker" in navigator;
  function updateUnavailable() {
    if (location.protocol === "file:") return "local";
    if (!updatesSupported()) return "unsupported";
    if (navigator.onLine === false) return "offline";
  }
  function checkForUpdate({ background = false } = {}) {
    if (reloadRequested) return Promise.resolve("reloading");
    if (!background && (!pendingUpdate || !updateStatus)) {
      checkingSince = performance.now();
      publishUpdate(preparingUpdate ? "preparing" : "checking");
    }
    if (pendingUpdate) return pendingUpdate;

    const reason = updateUnavailable();
    if (reason) {
      showUpdateResult(reason);
      return Promise.resolve(reason);
    }

    const controller = new AbortController();
    const stop = () => controller.abort();
    let timer;
    function setDeadline(ms) {
      clearTimeout(timer);
      if (ms) timer = setTimeout(stop, ms);
    }
    setDeadline(30000);
    window.addEventListener("pagehide", stop, { once: true });
    // Registration and its update request do not accept abort signals.
    const interrupted = new Promise((resolve) => {
      controller.signal.addEventListener(
        "abort",
        () => resolve(navigator.onLine === false ? "offline" : "failed"),
        { once: true },
      );
    });
    pendingUpdate = Promise.race([
      applyUpdate(controller.signal, setDeadline),
      interrupted,
    ])
      .catch(() => (navigator.onLine === false ? "offline" : "failed"))
      .then((result) => {
        showUpdateResult(result);
        return result;
      })
      .finally(() => {
        setDeadline(0);
        window.removeEventListener("pagehide", stop);
        pendingUpdate = null;
        preparingUpdate = false;
      });
    return pendingUpdate;
  }
  function initialize({ canReload: mayReload }) {
    canReload = mayReload;
    if (standalone()) installed = true;
    if (updatesSupported()) void checkForUpdate({ background: true });
    notify();
  }
  async function prompt() {
    if (!canUse()) return false;
    const event = deferred;
    deferred = null;
    notify();
    try {
      await event.prompt();
      const result = await event.userChoice;
      if (result.outcome === "accepted") installed = true;
      return result.outcome === "accepted";
    } catch {
      return false;
    } finally {
      notify();
    }
  }
  return {
    initialize,
    checkForUpdate,
    subscribeUpdate(listener) {
      updateListeners.add(listener);
      listener(updateStatus);
      return () => updateListeners.delete(listener);
    },
    prompt,
    get state() {
      return {
        installable: canUse(),
        installed: installed || standalone(),
        supported: window.isSecureContext && "serviceWorker" in navigator,
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();

/** Settings entry stays available even when the browser has no install API. */
(() => {
  const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  const copy = {
    heading: ["安装", "安裝", "安裝", "App", "導入", "설치"],
    install: [
      "安装为 APP",
      "安裝為 APP",
      "安裝為 APP",
      "Install as app",
      "アプリとしてインストール",
      "앱으로 설치",
    ],
    installed: [
      "APP 已安装",
      "APP 已安裝",
      "APP 已安裝",
      "App installed",
      "インストール済み",
      "앱 설치됨",
    ],
    manual: [
      "当前浏览器暂未提供直接安装功能。你可以在浏览器菜单中选择“安装应用”或“添加到主屏幕”。如果正在打开本地文件，请先打开网站在线地址再安装。",
      "目前瀏覽器尚未提供直接安裝功能。你可以在瀏覽器選單中選擇「安裝應用程式」或「加入主畫面」。若正在開啟本機檔案，請先開啟網站網址再安裝。",
      "目前瀏覽器尚未提供直接安裝功能。你可以在瀏覽器選單中選擇「安裝應用程式」或「加入主畫面」。若正在開啟本機檔案，請先開啟網站網址再安裝。",
      "Direct installation is not currently available. Use Install app or Add to home screen in your browser menu. If you opened a local file, open the online website first.",
      "現在、直接インストールは利用できません。ブラウザーのメニューで「アプリをインストール」または「ホーム画面に追加」を選択してください。ローカルファイルの場合は先に公開サイトを開いてください。",
      "현재 직접 설치를 사용할 수 없습니다. 브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요. 로컬 파일을 열었다면 온라인 웹사이트를 먼저 여세요.",
    ],
  };
  const t = (key) =>
    copy[key][Math.max(0, languages.indexOf(WorkTimeApp.i18n.language))];
  let mounted = false;
  function mount() {
    const host = document.querySelector(".auto-backup-settings");
    if (!host || mounted) return;
    mounted = true;
    const service = WorkTimeApp.services.pwaInstall;
    const heading = document.getElementById("appInstallLabel");
    const button = document.getElementById("appInstallButton");
    let pending = false;
    function render() {
      heading.textContent = t("heading");
      const label = t(service.state.installed ? "installed" : "install");
      button.dataset.hintText = label;
      button.setAttribute("aria-label", label);
      button.disabled = pending || service.state.installed;
    }
    button.addEventListener("click", async () => {
      if (pending || service.state.installed) return;
      if (!service.state.installable) {
        window.alert(t("manual"));
        return;
      }
      pending = true;
      try {
        // Invoke synchronously from the click to retain browser user activation.
        const result = service.prompt();
        render();
        await result;
      } finally {
        pending = false;
        render();
      }
    });
    const unsubscribe = service.subscribe(render);
    document.addEventListener("worktime:languagechange", render);
    window.addEventListener(
      "pagehide",
      () => {
        unsubscribe();
        document.removeEventListener("worktime:languagechange", render);
      },
      { once: true },
    );
    render();
  }
  document.addEventListener("worktime:ready", mount, { once: true });
  document.addEventListener("worktime:settings-mounted", mount, { once: true });
})();
