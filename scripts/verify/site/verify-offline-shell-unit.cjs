"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ||
    path.join(__dirname, "../../.."),
);
function fakeClock() {
  const timers = new Map();
  let time = 0,
    nextTimer = 0;
  return {
    context: {
      performance: { now: () => time },
      setTimeout(run, ms) {
        const id = ++nextTimer;
        timers.set(id, { at: time + ms, run });
        return id;
      },
      clearTimeout(id) {
        timers.delete(id);
      },
    },
    advance(ms) {
      const end = time + ms;
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        const [id, { at, run }] = next;
        time = at;
        timers.delete(id);
        run();
      }
      time = end;
    },
  };
}
async function startupUpdate() {
  const source = fs.readFileSync(
    path.join(root, "assets/js/services/pwa-install.js"),
    "utf8",
  );
  if (process.argv.includes("--published")) {
    const core = fs.readFileSync(
      path.join(root, "assets/js/ui/core-runtime.min.js"),
      "utf8",
    );
    const startup = fs.readFileSync(
      path.join(root, "assets/js/ui/startup-runtime.min.js"),
      "utf8",
    );
    assert.ok(core.includes('updateViaCache:"none"'), "Worker cache mode");
    assert.ok(
      core.includes(".getRegistration("),
      "Reuse existing worker registration",
    );
    assert.ok(core.includes(".update()"), "Worker update check");
    assert.ok(core.includes('"controllerchange"'), "Worker takeover listener");
    assert.match(core, /\.subscribeUpdate\(/, "Footer progress subscription");
    assert.match(core, /\.checkForUpdate\(/, "Footer update check");
    assert.ok(core.includes('"updatefound"'), "Early update discovery");
    assert.ok(startup.includes("pwaInstall.initialize("), "Startup wiring");
  }
  const tick = () => new Promise(setImmediate);
  async function start({
    first = false,
    result,
    allowReload = true,
    version = "4.1.0",
    nextVersion = "4.1.1",
    protocol = "https:",
    online = true,
    secure = true,
    stallVersion = false,
    activationSendFails = false,
  } = {}) {
    const previous = Object.assign(new EventTarget(), {
      state: "activated",
      version,
    });
    const candidate = new EventTarget();
    const workers = new EventTarget();
    const window = new EventTarget();
    const clock = fakeClock();
    const navigator = { serviceWorker: workers, onLine: online };
    const WorkTimeApp = { services: {} };
    let updates = 0,
      registrations = 0,
      reloads = 0,
      activationRequests = 0,
      finishRequest,
      status;
    candidate.postMessage = (message) => {
      assert.equal(message.action, "site-update:activate");
      activationRequests++;
      if (activationSendFails) throw Error("Worker is already activating");
    };
    const registration = Object.assign(new EventTarget(), {
      scope: "https://fixture.invalid/WorkTime/",
      active: first ? null : previous,
      installing: first ? candidate : null,
      waiting: result === "waiting" ? candidate : null,
      async update() {
        updates++;
        if (result === "networkError") throw Error("Update request failed");
        if (result === "installing") this.installing = candidate;
        if (result === "updatefound")
          await new Promise((resolve) => {
            finishRequest = resolve;
          });
      },
    });
    workers.controller = registration.active;
    workers.getRegistration = async (scope) => {
      assert.equal(scope, registration.scope);
      return first ? undefined : registration;
    };
    workers.register = async (url, options) => {
      assert.equal(url, "./service-worker.js");
      assert.equal(options.updateViaCache, "none");
      registrations++;
      return registration;
    };
    window.navigator = navigator;
    window.isSecureContext = secure;
    const document = new EventTarget();
    document.getElementById = (id) => {
      assert.equal(id, "siteVersion");
      return { textContent: "4.1.0" };
    };
    vm.runInNewContext(source, {
      WorkTimeApp,
      window,
      navigator,
      document,
      AbortController,
      AbortSignal,
      URL,
      ...clock.context,
      location: {
        protocol,
        href: registration.scope,
        reload: () => reloads++,
      },
      fetch: async (url, options) => {
        assert.equal(url, "./.worktime-installed-version");
        assert.equal(options.cache, "no-store");
        if (stallVersion && workers.controller === previous)
          await new Promise((_, reject) => {
            options.signal.addEventListener("abort", () =>
              reject(options.signal.reason),
            );
          });
        return Response.json({
          version: workers.controller === candidate ? nextVersion : version,
        });
      },
    });
    const { initialize, checkForUpdate, subscribeUpdate } =
      WorkTimeApp.services.pwaInstall;
    subscribeUpdate((value) => {
      status = value;
    });
    initialize({ canReload: () => allowReload });
    await tick();
    return {
      checkForUpdate,
      advance: clock.advance,
      get status() {
        return status;
      },
      get updates() {
        return updates;
      },
      get registrations() {
        return registrations;
      },
      get reloads() {
        return reloads;
      },
      get activationRequests() {
        return activationRequests;
      },
      setReloadAllowed(allowed) {
        allowReload = allowed;
      },
      recoverNetwork() {
        result = undefined;
        navigator.onLine = true;
      },
      hide() {
        window.dispatchEvent(new Event("pagehide"));
      },
      discover() {
        registration.installing = candidate;
        candidate.state = "installing";
        registration.dispatchEvent(new Event("updatefound"));
      },
      finishRequest() {
        finishRequest();
      },
      state(value) {
        candidate.state = value;
        if (value === "installed") {
          registration.installing = null;
          registration.waiting = candidate;
        }
        if (value === "redundant") {
          registration.installing = null;
          registration.waiting = null;
        }
        candidate.dispatchEvent(new Event("statechange"));
      },
      claim() {
        registration.active = candidate;
        registration.installing = null;
        registration.waiting = null;
        workers.controller = candidate;
        workers.dispatchEvent(new Event("controllerchange"));
      },
    };
  }
  const update = await start({ result: "updatefound" });
  assert.equal(update.status, null, "A background check begins quietly");
  const manual = update.checkForUpdate();
  assert.equal(update.checkForUpdate(), manual, "Share the startup check");
  assert.equal(update.updates, 1);
  assert.equal(update.status.phase, "checking");
  update.discover();
  await tick();
  assert.equal(update.status.phase, "preparing", "Show discovery immediately");
  update.state("installed");
  assert.equal(update.activationRequests, 1);
  update.state("activating");
  assert.equal(update.reloads, 0, "Wait for the new navigation controller");
  update.claim();
  assert.equal(update.reloads, 0, "Wait for activation to finish after claim");
  update.state("activated");
  update.claim();
  await tick();
  assert.equal(update.status.phase, "reloading");
  assert.equal(update.status.version, "4.1.1");
  update.advance(599);
  assert.equal(
    update.reloads,
    0,
    "Let the reload message appear before leaving",
  );
  update.advance(1);
  assert.equal(await manual, "reloading");
  assert.equal(await update.checkForUpdate(), "reloading");
  assert.equal(update.reloads, 1, "Reload even while update() is pending");
  update.finishRequest();

  const waiting = await start({
    result: "waiting",
    stallVersion: true,
    activationSendFails: true,
  });
  const waitingCheck = waiting.checkForUpdate();
  assert.equal(waiting.updates, 0);
  assert.equal(
    waiting.registrations,
    0,
    "Reuse the worker that is already waiting",
  );
  assert.equal(waiting.status.phase, "preparing");
  assert.equal(waiting.activationRequests, 1);
  waiting.state("activated");
  await tick();
  assert.equal(waiting.reloads, 0, "Activation alone does not grant control");
  waiting.advance(35000);
  assert.equal(
    waiting.status.phase,
    "preparing",
    "Preparation has its own deadline",
  );
  waiting.claim();
  await tick();
  waiting.advance(600);
  assert.equal(await waitingCheck, "reloading");
  assert.equal(waiting.reloads, 1);

  const failed = await start({ result: "installing" });
  const failedCheck = failed.checkForUpdate();
  failed.state("redundant");
  assert.equal(await failedCheck, "failed");
  assert.equal(failed.status.phase, "updateFailed");
  assert.equal(failed.reloads, 0);
  failed.recoverNetwork();
  assert.equal(await failed.checkForUpdate(), "current");

  const timedOut = await start({ result: "installing" });
  const timedCheck = timedOut.checkForUpdate();
  timedOut.advance(75000);
  assert.equal(await timedCheck, "failed");
  assert.equal(timedOut.status.phase, "updateFailed");
  timedOut.state("activated");
  timedOut.claim();
  await tick();
  assert.equal(timedOut.reloads, 0, "Late activation cannot reload the page");
  const retry = timedOut.checkForUpdate();
  await tick();
  timedOut.advance(600);
  assert.equal(await retry, "reloading");
  assert.equal(timedOut.reloads, 1);

  const delayedRequest = await start({ result: "updatefound" });
  const delayedCheck = delayedRequest.checkForUpdate();
  delayedRequest.advance(30000);
  assert.equal(await delayedCheck, "failed");
  delayedRequest.discover();
  delayedRequest.finishRequest();
  await tick();
  assert.equal(delayedRequest.status.phase, "failed", "Ignore late discovery");

  const slowVersion = await start({ stallVersion: true, result: "installing" });
  const slowCheck = slowVersion.checkForUpdate();
  assert.equal(slowVersion.status.phase, "checking");
  assert.equal(slowVersion.updates, 0);
  slowVersion.advance(4000);
  await tick();
  assert.equal(
    slowVersion.updates,
    1,
    "A stalled version response must not hold up discovery",
  );
  assert.equal(slowVersion.status.phase, "preparing");
  slowVersion.state("activated");
  slowVersion.claim();
  await tick();
  slowVersion.advance(600);
  assert.equal(await slowCheck, "reloading");

  const alreadyActive = await start({
    version: "4.1.1",
    result: "networkError",
  });
  assert.equal(alreadyActive.status.phase, "reloading");
  const alreadyActiveCheck = alreadyActive.checkForUpdate();
  alreadyActive.advance(600);
  assert.equal(await alreadyActiveCheck, "reloading");
  assert.equal(
    alreadyActive.updates,
    0,
    "The installed update needs no network check",
  );
  assert.equal(
    alreadyActive.reloads,
    1,
    "Recover a stale page after early activation",
  );
  alreadyActive.advance(8000);
  assert.equal(
    alreadyActive.status.phase,
    "updateFailed",
    "A canceled reload allows retry",
  );
  const retryReload = alreadyActive.checkForUpdate();
  await tick();
  alreadyActive.advance(600);
  assert.equal(await retryReload, "reloading");
  assert.equal(alreadyActive.reloads, 2);

  const unchanged = await start();
  assert.equal(unchanged.status, null);
  assert.equal(await unchanged.checkForUpdate(), "current");
  unchanged.advance(599);
  assert.equal(unchanged.status.phase, "checking");
  unchanged.advance(1);
  assert.equal(unchanged.status.phase, "current");
  unchanged.advance(1600);
  assert.equal(await unchanged.checkForUpdate(), "current");
  unchanged.advance(400);
  assert.equal(
    unchanged.status.phase,
    "checking",
    "Retry cancels the old reset",
  );
  unchanged.advance(200);
  assert.equal(unchanged.status.phase, "current");
  unchanged.advance(2000);
  assert.equal(unchanged.status, null);
  assert.equal(unchanged.reloads, 0);

  for (const first of [true, false]) {
    const sameRelease = await start({
      first,
      result: "installing",
      nextVersion: "4.1.0",
    });
    assert.equal(sameRelease.status?.phase, first ? undefined : "preparing");
    const sameCheck = sameRelease.checkForUpdate();
    assert.equal(sameRelease.status.phase, "preparing");
    sameRelease.state("activated");
    sameRelease.claim();
    assert.equal(await sameCheck, "current");
    assert.equal(sameRelease.reloads, 0);
  }

  const blocked = await start({ result: "installing", allowReload: false });
  const blockedCheck = blocked.checkForUpdate();
  blocked.state("activated");
  blocked.claim();
  assert.equal(await blockedCheck, "blocked");
  assert.equal(blocked.reloads, 0);
  blocked.advance(3000);
  assert.equal(blocked.status.phase, "blocked");
  assert.equal(blocked.status.version, "4.1.1");
  blocked.recoverNetwork();
  blocked.setReloadAllowed(true);
  const blockedRetry = blocked.checkForUpdate();
  await tick();
  blocked.advance(600);
  assert.equal(await blockedRetry, "reloading");
  assert.equal(blocked.reloads, 1);

  const edited = await start({ version: "4.1.1" });
  const editedCheck = edited.checkForUpdate();
  assert.equal(edited.status.phase, "reloading");
  edited.setReloadAllowed(false);
  edited.advance(600);
  assert.equal(
    await editedCheck,
    "blocked",
    "Protect work started during the roll",
  );
  assert.equal(edited.status.phase, "blocked");
  assert.equal(edited.reloads, 0);

  const hidden = await start({ version: "4.1.1" });
  const hiddenCheck = hidden.checkForUpdate();
  hidden.hide();
  assert.equal(await hiddenCheck, "failed");
  hidden.advance(600);
  assert.equal(hidden.reloads, 0, "Page exit cancels the pending reload");

  const offline = await start({ online: false });
  assert.equal(await offline.checkForUpdate(), "offline");
  assert.equal(offline.updates, 0);
  offline.recoverNetwork();
  assert.equal(await offline.checkForUpdate(), "current");
  const networkError = await start({ result: "networkError" });
  assert.equal(await networkError.checkForUpdate(), "failed");
  const invalidVersion = await start({ version: "invalid" });
  assert.equal(await invalidVersion.checkForUpdate(), "failed");
  assert.equal(invalidVersion.reloads, 0);
  const local = await start({ protocol: "file:" });
  assert.equal(await local.checkForUpdate(), "local");
  const unsupported = await start({ secure: false });
  assert.equal(await unsupported.checkForUpdate(), "unsupported");
}
async function footerUpdate() {
  const { JSDOM } = require("jsdom");
  const dom = new JSDOM(
    `<footer class="calendar-footer"><span class="site-meta">
      <button class="site-update-button" type="button">
        <span class="site-update-sizer">HWorkTime <span id="siteVersion">4.1.0</span></span>
        <span class="site-update-label" aria-hidden="true">HWorkTime 4.1.0</span>
      </button>
      <span class="site-update-status summary-number-accessible" role="status"></span>
    </span></footer><section></section>`,
    { pretendToBeVisual: true },
  );
  const { document } = dom.window;
  const clock = fakeClock();
  let language = "en";
  let checks = 0,
    progress = null;
  const subscribers = new Set();
  function publish(phase, version) {
    progress = phase ? { phase, version } : null;
    subscribers.forEach((listener) => listener(progress));
  }
  const WorkTimeApp = {
    i18n: {
      t: (key, values) =>
        language + ":" + key + (values?.version ? " " + values.version : ""),
      decimalSeparator: ".",
    },
    services: {
      pwaInstall: {
        checkForUpdate() {
          checks++;
          publish("checking");
        },
        subscribeUpdate(listener) {
          subscribers.add(listener);
          listener(progress);
          return () => subscribers.delete(listener);
        },
      },
    },
    ui: {},
  };
  const context = vm.createContext({
    WorkTimeApp,
    document,
    Element: dom.window.Element,
    ...clock.context,
  });
  for (const file of ["summary-numbers.js", "ui/workspace.js"])
    vm.runInContext(
      fs.readFileSync(path.join(root, "assets/js", file), "utf8"),
      context,
    );
  WorkTimeApp.ui.mountFooterApps = () => () => {};
  const footer = document.querySelector("footer");
  const expanded = document.querySelector("section");
  const disposeMain = WorkTimeApp.ui.createSiteFooter(footer);
  let disposeExpanded = WorkTimeApp.ui.createSiteFooter(expanded, true);
  try {
    const button = expanded.querySelector("button");
    const mainButton = footer.querySelector("button");
    const status = expanded.querySelector('[role="status"]');
    const display = button.querySelector(".site-update-label");
    const sizer = button.querySelector(".site-update-sizer");
    const text = () =>
      display.querySelector(".summary-number-accessible").textContent;
    const displayed = (state) => language + ":siteUpdate.short." + state;
    assert.equal(document.querySelectorAll("#siteVersion").length, 1);
    assert.equal(text(), "HWorkTime 4.1.0");
    assert.equal(display.querySelector(".summary-number-outgoing"), null);
    assert.match(
      button.getAttribute("aria-label"),
      /4\.1\.0.*siteUpdate.check/,
    );
    button.click();
    mainButton.click();
    assert.equal(checks, 1);
    assert.equal(button.getAttribute("aria-disabled"), "true");
    assert.equal(status.textContent, "en:siteUpdate.checking");
    assert.equal(text(), displayed("checking"));
    assert.equal(sizer.textContent, "HWorkTime 4.1.0");
    assert.equal(
      display.querySelector(".summary-number-outgoing").textContent,
      "HWorkTime 4.1.0",
    );
    assert.equal(display.querySelectorAll(".summary-number-word").length, 1);
    publish("preparing");
    assert.equal(status.textContent, "en:siteUpdate.preparing");
    assert.equal(text(), displayed("preparing"));
    assert.equal(mainButton.getAttribute("aria-disabled"), "true");
    assert.equal(mainButton.dataset.hintText, status.textContent);
    assert.equal(
      mainButton.querySelector(".summary-number-accessible").textContent,
      text(),
    );
    publish("reloading", "4.1.1");
    assert.equal(text(), displayed("reloading"));
    assert.equal(status.textContent, "en:siteUpdate.reloading 4.1.1");
    assert.equal(button.dataset.hintText, status.textContent);
    assert.equal(button.getAttribute("aria-disabled"), "true");
    language = "zh-CN";
    document.dispatchEvent(new dom.window.Event("worktime:languagechange"));
    assert.equal(status.textContent, "zh-CN:siteUpdate.reloading 4.1.1");
    publish("blocked", "4.1.1");
    assert.equal(button.getAttribute("aria-disabled"), "false");
    assert.equal(text(), displayed("blocked"));
    assert.equal(status.textContent, "zh-CN:siteUpdate.blocked 4.1.1");
    button.click();
    assert.equal(checks, 2);
    assert.equal(text(), displayed("checking"));
    publish();
    assert.equal(text(), "HWorkTime 4.1.0");
    assert.equal(status.textContent, "");
    assert.equal(button.dataset.hintText, "zh-CN:siteUpdate.check");

    publish("preparing");
    disposeExpanded();
    disposeExpanded = null;
    assert.equal(
      subscribers.size,
      1,
      "Disposal unsubscribes the expanded footer",
    );
    publish("blocked", "4.1.1");
    assert.equal(text(), displayed("preparing"));
    disposeExpanded = WorkTimeApp.ui.createSiteFooter(expanded, true);
    assert.equal(
      expanded.querySelector('[role="status"]').textContent,
      "zh-CN:siteUpdate.blocked 4.1.1",
      "Newly mounted footers render the shared status immediately",
    );
  } finally {
    disposeExpanded?.();
    disposeMain();
    WorkTimeApp.ui.numbers.dispose();
    dom.window.close();
  }
  const css = require("postcss").parse(
    fs.readFileSync(
      path.join(
        root,
        "assets/css",
        process.argv.includes("--published")
          ? "site-runtime.css"
          : "layout.css",
      ),
      "utf8",
    ),
  );
  function declarations(selector) {
    const properties = {};
    css.walkRules((rule) => {
      if (rule.selectors.includes(selector))
        rule.walkDecls((decl) => (properties[decl.prop] = decl.value));
    });
    return properties;
  }
  assert.equal(declarations(".site-update-sizer").visibility, "hidden");
  assert.equal(declarations(".site-update-sizer").position, undefined);
  const button = declarations(".site-update-button");
  const label = declarations(".site-update-label");
  assert.equal(button["--site-update-inline-padding"], "8px");
  assert.equal(button.padding, "0 var(--site-update-inline-padding)");
  assert.equal(label["inset-inline"], "var(--site-update-inline-padding)");
  assert.equal(label.position, "absolute");
  assert.equal(label["place-items"], "center");
  assert.equal(label.overflow, "hidden");
  // The outgoing and incoming rows both center against the full text area.
  assert.equal(
    declarations(".site-update-label .summary-number-word").flex,
    "1",
  );
  assert.equal(
    declarations(".site-update-label .summary-number-digit")["text-align"],
    "center",
  );
}
function verifyUpdateCopy() {
  const locales = {};
  const context = vm.createContext({ WorkTimeApp: { data: { locales } } });
  for (const language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    vm.runInContext(
      fs.readFileSync(
        path.join(root, `assets/js/locales/runtime/${language}.js`),
        "utf8",
      ),
      context,
    );
    const copy = locales[language];
    assert.ok(copy["siteUpdate.preparing"], language);
    assert.ok(copy["siteUpdate.short.preparing"], language);
    assert.ok(copy["siteUpdate.updateFailed"], language);
    assert.ok(copy["siteUpdate.short.updateFailed"], language);
    assert.match(copy["siteUpdate.reloading"], /\{version\}/, language);
    assert.match(copy["siteUpdate.blocked"], /\{version\}/, language);
  }
  assert.equal(locales["zh-CN"]["siteUpdate.short.preparing"], "正在准备更新");
}
async function unit() {
  await startupUpdate();
  await footerUpdate();
  if (process.argv.includes("--published")) {
    verifyUpdateCopy();
    const { version } = require("../../../package.json");
    const { offlineShell } = require("../../lib/offline-shell.cjs");
    const { versionHtml } = require("../../site/version-site.cjs");
    assert.equal(
      fs.readFileSync(path.join(root, "offline-shell.js"), "utf8"),
      offlineShell(root, { published: true, version }),
      "Published cache must match the release version and actual asset bytes",
    );
    assert.deepEqual(
      JSON.parse(
        fs.readFileSync(path.join(root, ".worktime-installed-version"), "utf8"),
      ),
      { version },
    );
    const manifest = require(path.join(root, "workspace/.vite/manifest.json"));
    const fileLoader = fs.readFileSync(
      path.join(root, "assets/js/ui/workspace-file.min.js"),
      "utf8",
    );
    const fileEntry = fileLoader.match(/\.fileChunks\.load\("([\da-f]+)"\)/)[1];
    const workspaceEntry = manifest["src/workspace-entry.ts"];
    for (const files of [
      [`assets/js/ui/file-chunks/${fileEntry}.js`],
      [
        workspaceEntry.file,
        ...workspaceEntry.imports.map((entry) => manifest[entry].file),
      ].map((file) => "workspace/" + file),
    ]) {
      assert.ok(
        files.some((file) => {
          const workspace = fs.readFileSync(path.join(root, file), "utf8");
          return (
            workspace.includes("site-update-button") &&
            workspace.includes(version)
          );
        }),
        "Footer button displays the release version",
      );
    }
    for (const entryPath of ["index.html", "tools/convert-backup.html"]) {
      const html = fs.readFileSync(path.join(root, entryPath), "utf8");
      assert.equal(html, versionHtml(html, root, { entryPath }), entryPath);
    }
  }
  const handlers = new Map(),
    stores = new Map();
  const scope = "https://fixture.invalid/WorkTime/";
  let requests = 0,
    activations = 0,
    claims = 0,
    activationClock,
    stalledDeletion,
    readingShell = true,
    failure = false,
    quota = false,
    status = 200,
    htmlFallback = "",
    readPack = false,
    corrupt = "",
    staleOnce = false,
    permission = "denied",
    writeFailure = false;
  const disk = new Map();
  function folder(prefix = "") {
    return {
      queryPermission: async (options) => {
        assert.equal(options.mode, "readwrite");
        return permission;
      },
      getDirectoryHandle: async (name) => folder(prefix + name + "/"),
      getFileHandle: async (name, { create }) => {
        const file = prefix + name;
        if (!create && !disk.has(file)) throw Error("Not found");
        return {
          getFile: async () => disk.get(file),
          createWritable: async () => {
            let pending;
            return {
              write: async (blob) => {
                pending = blob;
              },
              close: async () => {
                if (writeFailure) throw Error("Write failed");
                disk.set(file, pending);
              },
              abort: async () => {
                pending = null;
              },
            };
          },
        };
      },
    };
  }
  function idbRequest(result) {
    const request = { result };
    queueMicrotask(() => request.onsuccess());
    return request;
  }
  const key = (request) =>
    typeof request === "string" ? request : request.url;
  function assetResponse(body, url) {
    const pathname = new URL(url).pathname;
    const type = pathname.endsWith(".js")
      ? "text/javascript"
      : pathname.endsWith(".css")
        ? "text/css"
        : "text/html";
    return url.includes(htmlFallback) && htmlFallback
      ? new Response("<!doctype html>", {
          headers: { "content-type": "text/html" },
        })
      : new Response(body, { status, headers: { "content-type": type } });
  }
  const cacheFor = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      match: async (request) => store.get(key(request))?.clone(),
      put: async (request, response) => {
        if (quota) throw Error("quota");
        store.set(key(request), response);
      },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (request) => store.delete(key(request)),
    };
  };
  let context;
  context = vm.createContext({
    self: {
      location: { origin: "https://fixture.invalid" },
      registration: { scope },
      clients: { claim: async () => claims++ },
      skipWaiting: async () => {
        activations++;
      },
      addEventListener: (name, handler) => handlers.set(name, handler),
    },
    importScripts: () =>
      vm.runInContext(
        fs.readFileSync(path.join(root, "offline-shell.js"), "utf8"),
        context,
      ),
    caches: {
      has: async (name) => stores.has(name),
      open: async (name) => cacheFor(name),
      keys: async () => [...stores.keys()],
      delete: async (name) => {
        if (name === stalledDeletion) return new Promise(() => {});
        return stores.delete(name);
      },
      async match(request, { cacheName } = {}) {
        for (const name of cacheName ? [cacheName] : stores.keys()) {
          const found = stores.get(name)?.get(key(request));
          if (found) return found.clone();
        }
      },
    },
    fetch: async (request) => {
      if (request.cache === "only-if-cached")
        return new Response(null, { status: 504 });
      request.signal?.throwIfAborted();
      requests++;
      if (failure) throw Error("offline");
      const url = key(request);
      const file = new URL(url).pathname.slice(new URL(scope).pathname.length);
      if (readingShell) {
        assert.equal(request.cache, "reload");
        assert.match(new URL(url).searchParams.get("v"), /^[a-f0-9]{16}$/);
        if (
          staleOnce &&
          file === "index.html" &&
          !new URL(url).searchParams.has("retry")
        )
          return assetResponse("stale entry", url);
      }
      const body =
        (readingShell || readPack) && !url.includes(corrupt || "never-matches")
          ? fs.readFileSync(path.join(root, file))
          : "network";
      return assetResponse(body, url);
    },
    URL,
    Request,
    Response,
    Headers,
    AbortController,
    TextEncoder,
    TextDecoder,
    indexedDB: {
      open(name, version) {
        assert.equal(name, "worktime-backup-folder");
        assert.equal(version, 1);
        return idbRequest({
          close() {},
          transaction(store) {
            assert.equal(store, "settings");
            return {
              objectStore: () => ({
                get: (key) => {
                  assert.equal(key, "runtime");
                  return idbRequest({ handle: folder(), layoutVersion: 1 });
                },
              }),
            };
          },
        });
      },
    },
    crypto: require("node:crypto").webcrypto,
    setTimeout: (...args) =>
      (activationClock?.context.setTimeout ?? setTimeout)(...args),
    clearTimeout: (id) =>
      (activationClock?.context.clearTimeout ?? clearTimeout)(id),
  });
  vm.runInContext(
    fs.readFileSync(path.join(root, "service-worker.js"), "utf8"),
    context,
  );
  const cacheName = context.self.WORKTIME_SHELL.cache;
  async function lifecycle(name) {
    let task;
    handlers.get(name)({
      waitUntil: (value) => {
        task = value;
      },
    });
    await task;
  }
  htmlFallback = "/secondary-runtime.min.js";
  await assert.rejects(lifecycle("install"), /Invalid offline shell resource/);
  htmlFallback = "";
  corrupt = "/index.html";
  await assert.rejects(
    lifecycle("install"),
    /Invalid offline shell resource: index\.html/,
  );
  assert.equal(activations, 0, "Stale HTML must leave the old worker active");
  assert.equal(
    stores.has(cacheName),
    false,
    "Invalid shell must not be cached",
  );
  corrupt = "";
  const oldCache = "worktime-shell-old";
  const shell = context.self.WORKTIME_SHELL;
  const reused = "assets/icons/hworktime-wordmark.svg";
  const old = cacheFor(oldCache);
  for (const [file, body] of [
    [reused, fs.readFileSync(path.join(root, reused))],
    ["index.html", "invalid cached entry"],
  ]) {
    const url = new URL(file, scope).href;
    await old.put(url, assetResponse(body, url));
  }
  const beforeInstall = requests;
  staleOnce = true;
  await lifecycle("install");
  readingShell = false;
  assert.equal(activations, 1, "A verified shell can activate immediately");
  assert.equal(
    requests - beforeInstall,
    shell.assets.length,
    "Reuse a verified cached asset and retry the stale network entry once",
  );
  stores.set("foreign", new Map());
  await lifecycle("activate");
  assert.deepEqual([...stores.keys()].sort(), ["foreign", cacheName].sort());

  activationClock = fakeClock();
  // Hold a cache deletion open after the new worker has claimed the page.
  stalledDeletion = oldCache;
  stores.set(oldCache, new Map());
  let activationFinished = false;
  const activation = lifecycle("activate").then(() => {
    activationFinished = true;
  });
  await new Promise(setImmediate);
  assert.equal(claims, 2, "Cache cleanup must not delay claiming the page");
  assert.equal(activationFinished, false);
  activationClock.advance(4000);
  await Promise.race([
    activation,
    new Promise((_, reject) =>
      setImmediate(() =>
        reject(Error("Cache cleanup is still blocking activation")),
      ),
    ),
  ]);
  activationClock = undefined;
  stalledDeletion = undefined;
  stores.delete(oldCache);
  async function fetchAsset(asset, mode, cache) {
    let response;
    const waits = [];
    handlers.get("fetch")({
      request: { url: new URL(asset, scope).href, method: "GET", mode, cache },
      respondWith: (task) => {
        response = task;
      },
      waitUntil: (task) => waits.push(task),
    });
    const result = await response;
    await Promise.all(waits);
    return result;
  }
  const style = "assets/css/probe.css?v=2";
  const cache = cacheFor(cacheName);
  await cache.put(
    new URL("assets/css/probe.css?v=1", scope).href,
    new Response("old"),
  );
  assert.equal(await (await fetchAsset(style)).text(), "network");
  assert.equal(
    (await cache.keys()).some((request) =>
      request.url.endsWith("probe.css?v=1"),
    ),
    false,
  );
  const before = requests;
  assert.equal(await (await fetchAsset(style)).text(), "network");
  assert.equal(
    requests,
    before,
    "content hashes must hit cache without network",
  );
  const installedEntry = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.equal(
    await (await fetchAsset("./", "navigate")).text(),
    installedEntry,
  );
  assert.equal(
    await (await fetchAsset("index.html", "navigate")).text(),
    installedEntry,
  );
  assert.equal(
    requests,
    before,
    "an active worker must keep the installed entry paired with its assets",
  );
  assert.deepEqual(
    await (await fetchAsset(".worktime-installed-version")).json(),
    { version: require("../../../package.json").version },
  );
  const script = "assets/js/ui/probe.js?v=2";
  const scriptUrl = new URL(script, scope).href;
  htmlFallback = "/probe.js";
  assert.equal((await fetchAsset(script)).type, "error");
  assert.equal(await cache.match(scriptUrl), undefined);
  await cache.put(scriptUrl, assetResponse("<!doctype html>", scriptUrl));
  assert.equal((await fetchAsset(script)).type, "error");
  htmlFallback = "";
  assert.equal(await (await fetchAsset(script)).text(), "network");
  assert.equal(
    (await cache.match(scriptUrl)).headers.get("content-type"),
    "text/javascript",
  );
  failure = true;
  assert.equal(
    await (await fetchAsset("./", "navigate")).text(),
    installedEntry,
  );
  assert.equal((await fetchAsset("assets/missing.js")).type, "error");
  failure = false;
  status = 503;
  assert.equal(
    await (await fetchAsset("index.html", "navigate")).text(),
    installedEntry,
  );
  status = 200;
  quota = true;
  assert.equal(await (await fetchAsset("data/weather.json")).text(), "network");
  const outside = requests;
  assert.equal(await fetchAsset("https://other.invalid/test"), undefined);
  assert.equal(
    await fetchAsset("assets/vendor/misty-jungle/test.wasm"),
    undefined,
  );
  assert.equal(requests, outside);
  quota = false;
  const { assets, apps, resources, models } = context.self.WORKTIME_SHELL;
  assert(
    !assets.some((asset) =>
      /\/(game-session\.css|rummikub[^/]*\.js|vocabulary-runtime\.min\.js)/.test(
        asset,
      ),
    ),
  );
  assert.equal(new Set(apps.map((app) => app.id)).size, apps.length);
  const game = apps.find((app) => app.id === "game-2048");
  const worker = apps.find((app) => app.id === "game-rummikub");
  assert(
    worker.files.some((asset) => asset.includes("rummikub/worker-source.js")),
  );
  async function message(action, id) {
    let task, reply;
    handlers.get("message")({
      data: { action, id },
      ports: [
        {
          postMessage: (value) => {
            reply = value;
          },
        },
      ],
      waitUntil: (value) => {
        task = value;
      },
    });
    await task;
    return reply;
  }
  assert.equal(
    (await message("offline:list")).apps.find(({ id }) => id === game.id).ready,
    false,
  );
  assert.equal((await message("offline:download", "absent")).error, true);
  readPack = true;
  const asset = game.files.find((file) => file.includes("/2048-play.min.js"));
  assert(asset, "2048 offline pack contains its combined launch script");
  corrupt = asset;
  assert.equal((await message("offline:download", game.id)).error, true);
  assert.equal(
    stores.has(game.cache),
    false,
    "An incomplete download cannot leave an installed cache",
  );
  corrupt = "";
  const downloads = await Promise.all([
    message("offline:download", game.id),
    message("offline:download", game.id),
  ]);
  assert(downloads.every((value) => value.ready));
  assert.equal(
    (await message("offline:list")).apps.find(({ id }) => id === game.id).ready,
    true,
  );
  const previousCache = game.cache.replace(/[a-f0-9]{16}$/, "0".repeat(16));
  const installed = stores.get(game.cache);
  stores.set(previousCache, installed);
  stores.delete(game.cache);
  await lifecycle("activate");
  assert.equal(stores.get(previousCache), installed);
  failure = true;
  const content = await (await fetchAsset(asset)).arrayBuffer();
  assert.equal(
    Buffer.from(content).toString(),
    fs.readFileSync(path.join(root, asset.split("?")[0]), "utf8"),
  );
  assert.ok(resources[asset].size > 0);
  const installedUrl = new URL(asset, scope).href;
  installed.set(installedUrl, assetResponse("older bytes", installedUrl));
  assert.equal((await fetchAsset(asset)).type, "error");
  assert.equal((await message("offline:remove", game.id)).ready, false);
  assert.ok(!stores.has(previousCache));
  assert.equal((await fetchAsset(asset)).type, "error");
  failure = false;
  const jungle = apps.find((app) => app.id === "game-jungle");
  const wasm = jungle.files.find((file) => file.endsWith(".wasm"));
  assert.equal((await message("offline:download", jungle.id)).ready, true);
  failure = true;
  assert.equal(
    (await (await fetchAsset(wasm)).arrayBuffer()).byteLength,
    resources[wasm].size,
  );
  assert.equal(stores.get(cacheName).has(new URL(wasm, scope).href), false);
  const kitchen = apps.find(({ id }) => id === "emoji-kitchen");
  const memory = apps.find(({ id }) => id === "game-memory");
  const seed = memory.files.filter(
    (file) => file.startsWith(kitchen.base) && file.endsWith(".webp"),
  );
  assert.equal(seed.length, 24);
  assert.equal(
    assets.filter((file) => file.startsWith(kitchen.base)).length,
    0,
  );
  failure = false;
  assert.equal((await message("offline:download", memory.id)).ready, true);
  failure = true;
  assert.deepEqual(
    Buffer.from(await (await fetchAsset(seed[0])).arrayBuffer()),
    fs.readFileSync(path.join(root, seed[0])),
  );
  failure = false;
  corrupt = kitchen.base + "pack/2.bin";
  assert.equal((await message("offline:download", kitchen.id)).error, true);
  const savedChunks = [...stores.get(kitchen.cache).keys()].filter((url) =>
    url.endsWith(".bin"),
  );
  assert(savedChunks.length > 0);
  assert(
    !(await message("offline:list")).apps.find(({ id }) => id === kitchen.id)
      .ready,
  );
  corrupt = "";
  const beforeResume = requests;
  assert.equal((await message("offline:download", kitchen.id)).ready, true);
  assert.equal(
    requests - beforeResume,
    Math.ceil(kitchen.count / kitchen.perVolume) - savedChunks.length,
  );
  failure = true;
  const beforePictures = requests;
  for (const number of [1, 160, 161, kitchen.count]) {
    const file =
      kitchen.base +
      Math.floor((number - 1) / kitchen.perVolume) +
      "/EK-" +
      String(number).padStart(5, "0") +
      ".webp";
    const image = await fetchAsset(file);
    assert.equal(image.headers.get("content-type"), "image/webp");
    assert.deepEqual(
      Buffer.from(await image.arrayBuffer()),
      fs.readFileSync(path.join(root, file)),
    );
  }
  assert.equal(requests, beforePictures);
  assert.equal((await message("offline:remove", kitchen.id)).ready, false);
  assert(!stores.has(kitchen.cache));
  assert(stores.has(memory.cache));
  const groups = new Map();
  for (const file of models) {
    assert(resources[file]?.hash);
    assert(!assets.includes(file));
    const group = file.split("/")[2];
    groups.set(group, (groups.get(group) || 0) + 1);
  }
  assert.deepEqual(Object.fromEntries(groups), {
    mahjong: 12,
    pikafish: 1,
    stockfish: 1,
    rapfi: 4,
    katago: 1,
    scan: 1,
    utttai: 1,
    douzero: 3,
    aeroplane: 1,
    "overtime-ocr": 2,
  });
  const [detection, recognition] = models.filter((file) =>
    file.endsWith(".tar"),
  );
  const diskPath = (file) => "models/" + file.split("/").slice(2).join("/");
  function modelKey(file) {
    const url = new URL(file, scope);
    url.searchParams.set("sha256", resources[file].hash);
    return url.href;
  }
  failure = false;
  const beforeModels = requests;
  const [coldProbe, ...warmed] = await Promise.all([
    fetchAsset(detection, "same-origin", "only-if-cached"),
    fetchAsset(detection),
    fetchAsset(detection),
  ]);
  assert.equal(coldProbe.type, "error");
  assert(warmed.every((response) => response.status === 200));
  assert.equal(
    requests,
    beforeModels + 1,
    "Concurrent model requests share a download",
  );
  const modelCache = stores.get("worktime-models-v1");
  assert(modelCache.has(modelKey(detection)));
  assert.equal(disk.size, 0);
  permission = "granted";
  failure = true;
  const beforePromotion = requests;
  assert.equal(
    (await fetchAsset(detection, "same-origin", "only-if-cached")).status,
    200,
  );
  assert.equal(requests, beforePromotion);
  assert.equal(disk.get(diskPath(detection)).size, resources[detection].size);
  assert(!modelCache.has(modelKey(detection)));
  assert.equal(
    (await fetchAsset(detection, "same-origin", "only-if-cached")).status,
    200,
  );
  assert.equal(requests, beforePromotion);

  failure = false;
  disk.set(diskPath(detection), new Blob(["obsolete"]));
  corrupt = detection;
  assert.equal((await fetchAsset(detection)).type, "error");
  assert.equal(await disk.get(diskPath(detection)).text(), "obsolete");
  corrupt = "";
  assert.equal((await fetchAsset(detection)).status, 200);
  assert.equal(disk.get(diskPath(detection)).size, resources[detection].size);

  writeFailure = true;
  assert.equal((await fetchAsset(recognition)).status, 200);
  assert(!disk.has(diskPath(recognition)));
  assert(modelCache.has(modelKey(recognition)));
  writeFailure = false;
  assert.equal((await fetchAsset(recognition)).status, 200);
  assert.equal(
    disk.get(diskPath(recognition)).size,
    resources[recognition].size,
  );

  const mahjong = models.find((file) => file.endsWith("r2600.onnx.06"));
  const legacyMahjong = cacheFor("worktime-mahjong-resources-v1");
  await legacyMahjong.put(
    modelKey(mahjong),
    new Response(fs.readFileSync(path.join(root, mahjong))),
  );
  failure = true;
  const beforeMahjong = requests;
  assert.equal(
    (await fetchAsset(mahjong)).headers.get("X-WorkTime-Model-Resource"),
    "1",
  );
  assert.equal(
    disk.get("game/mahjong/hangzhou/r2600.onnx.06").size,
    resources[mahjong].size,
  );
  assert.equal(requests, beforeMahjong);
  const newShard = models.find((file) => file.endsWith("kdens0.onnx"));
  failure = false;
  const streamed = await fetchAsset(newShard);
  assert.equal(streamed.headers.get("X-WorkTime-Model-Resource"), "1");
  assert.equal(
    (await streamed.arrayBuffer()).byteLength,
    resources[newShard].size,
  );
  assert.equal(
    disk.get("game/mahjong/kdens0.onnx").size,
    resources[newShard].size,
  );

  const aeroplane = apps.find(({ id }) => id === "game-aeroplane");
  const aeroplaneModel = models.find((file) =>
    file.includes("aeroplane/model.js"),
  );
  assert.equal((await message("offline:download", aeroplane.id)).ready, true);
  assert.ok(disk.has("game/aeroplane/model.js"));
  await message("offline:remove", aeroplane.id);
  failure = true;
  const retry = new URL(aeroplaneModel, scope);
  retry.searchParams.set("retry", "1");
  const retryResponse = await fetchAsset(retry);
  assert.equal(retryResponse.headers.get("Content-Type"), "text/javascript");
  assert.match(await retryResponse.text(), /aeroplaneModel/);
  console.log(
    "Offline shell: startup updates, verified precache, app downloads, model integrity and cache fallback passed.",
  );
}

if (require.main === module)
  unit().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
module.exports = { unit };
