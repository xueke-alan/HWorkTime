"use strict";
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { File } = require("node:buffer");
const { createHash, webcrypto } = require("node:crypto");
const vm = require("node:vm");
const Zip = require("jszip");
const { JSDOM } = require("jsdom");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const root = join(__dirname, "../../..");
const read = (path) => readFileSync(join(root, path), "utf8");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const error = (name) => new DOMException(name, name);
const spec = (url, body, options) => ({
  url,
  hash: hash(body),
  bytes: Buffer.byteLength(body),
  ...options,
});
const engine = "assets/vendor/rapfi/rapfi.wasm";
const model = "assets/vendor/overtime-ocr/ocr.tar";
const enginePath = "game/rapfi/rapfi.wasm";
const modelPath = "models/overtime-ocr/ocr.tar";
const pack = "assets/vendor/pocket-pet-media/pocket-pet-media-1.0.zip";
const packPath = "game/pocket-pet/media/1.0/";

function directory(name, controls, path = "") {
  const entries = new Map();
  function resolve(kind, name, { create = false } = {}) {
    if (entries.has(name)) {
      const entry = entries.get(name);
      if (entry.kind !== kind) throw error("TypeMismatchError");
      return entry;
    }
    if (!create) throw error("NotFoundError");
    const childPath = path + name;
    controls.mutations.push(childPath);
    const child =
      kind === "directory"
        ? directory(name, controls, childPath + "/")
        : file(name, childPath, controls);
    entries.set(name, child);
    return child;
  }
  const handle = {
    name,
    kind: "directory",
    queryPermission: () => Promise.resolve(controls.permission),
    requestPermission() {
      assert.ok(
        controls.activation,
        "authorization should start in the click handler",
      );
      controls.permission = "granted";
      return Promise.resolve(controls.permission);
    },
    isSameEntry: async (other) => handle === other,
    resolve: async () => null,
    getDirectoryHandle: async (...args) => resolve("directory", ...args),
    getFileHandle: async (...args) => resolve("file", ...args),
    async *values() {
      yield* entries.values();
    },
    async removeEntry(name) {
      entries.delete(name);
    },
  };
  return handle;
}

function file(name, path, controls) {
  let contents = new Blob();
  let modified = 0;
  const handle = {
    name,
    kind: "file",
    isSameEntry: async (other) => handle === other,
    async getFile() {
      await controls.beforeRead?.(path);
      return new File([contents], name, { lastModified: modified });
    },
    async createWritable() {
      let pending;
      return {
        async write(content) {
          pending = new Blob([content]);
        },
        async close() {
          if (controls.fail === path) throw error("QuotaExceededError");
          contents = pending;
          modified++;
          controls.mutations.push(path);
        },
        async abort() {
          pending = undefined;
        },
      };
    },
  };
  return handle;
}

async function get(rootHandle, path, create = false, file = false) {
  const parts = path.split("/");
  const name = file ? parts.pop() : null;
  for (const part of parts)
    rootHandle = await rootHandle.getDirectoryHandle(part, { create });
  return file ? rootHandle.getFileHandle(name, { create }) : rootHandle;
}

async function put(rootHandle, path, contents) {
  const target = await get(rootHandle, path, true, true);
  const writer = await target.createWritable();
  await writer.write(contents);
  await writer.close();
}

async function contents(rootHandle, path) {
  return (await (await get(rootHandle, path, false, true)).getFile()).text();
}

function renderDialog() {
  const { outputText } = ts.transpileModule(
    read("src/workspace/views/FolderChange.tsx"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  );
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require: (id) => require(id === "antd/es/button" ? "antd/lib/button" : id),
  });
  return renderToStaticMarkup(React.createElement(exports.default));
}

async function fixture({ withDialog = false } = {}) {
  const dom = withDialog && new JSDOM();
  const controls = {
    mutations: [],
    requests: [],
    permission: "granted",
    language: "zh-CN",
  };
  const current = directory("current", controls);
  const proposed = directory("proposed", controls);
  controls.bound = current;
  const documents = dom ? dom.window.document : new EventTarget();
  const zip = new Zip();
  zip.file("img/keep.png", "keep");
  zip.file("img/replace.png", "replace");
  const archive = await zip.generateAsync({ type: "nodebuffer" });
  const topZip = new Zip();
  topZip.file("cat/almond.png", "almond");
  const topArchive = await topZip.generateAsync({ type: "nodebuffer" });
  const topHash = hash(topArchive);
  const topUrl = `assets/images/top-pets-${topHash.slice(0, 16)}.zip`;
  const topPath = `assets/top-pets/${topHash.slice(0, 16)}/`;
  const bodies = new Map([
    [engine, "good"],
    [model, "model"],
    [pack, archive],
    [topUrl, topArchive],
  ]);
  const resources = {
    [engine]: spec(engine, "good"),
    [model]: spec(model, "model", { model: true }),
    [pack]: spec(pack, archive, {
      format: "zip",
      mediaVersion: "1.0",
      edition: "edition-a",
    }),
    [pack + "/img/keep.png"]: spec(pack + "/img/keep.png", "keep", {
      archive: pack,
      entry: "img/keep.png",
    }),
    [pack + "/img/replace.png"]: spec(pack + "/img/replace.png", "replace", {
      archive: pack,
      entry: "img/replace.png",
    }),
    [topUrl]: spec(topUrl, topArchive, { format: "zip" }),
    "assets/images/top-pets/cat/almond.png": spec(
      "assets/images/top-pets/cat/almond.png",
      "almond",
      { archive: topUrl },
    ),
  };
  let held = false;
  const database = {
    transaction() {
      const tx = {
        objectStore: () => ({
          get() {
            const request = {
              result: { handle: controls.bound, layoutVersion: 1 },
            };
            queueMicrotask(() => {
              request.onsuccess();
              tx.oncomplete();
            });
            return request;
          },
        }),
      };
      return tx;
    },
  };
  const indexedDB = {
    open() {
      const request = { result: database };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  const app = {
    games: {},
    data: {
      locales: Object.fromEntries(
        ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].map((id) => [id, {}]),
      ),
    },
    i18n: {
      t(key, values = {}) {
        return (app.data.locales[controls.language]?.[key] ?? key).replace(
          /\{(\w+)\}/g,
          (_, name) => String(values[name] ?? ""),
        );
      },
      get language() {
        return controls.language;
      },
    },
    services: {
      createUsageStatsStore: () => ({}),
      assets: {
        url: (path) => "https://example.test/" + path,
        async script() {},
      },
      archive: {
        migrate(value) {
          if (value?.schemaVersion !== 3) throw Error("Invalid backup");
        },
      },
    },
    ui: {},
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    indexedDB,
    document: documents,
    window: Object.assign(new EventTarget(), {
      showDirectoryPicker: async () => proposed,
    }),
    navigator: {
      locks: {
        async request(name, callback) {
          assert.equal(name, "worktime-runtime-folder");
          if (held) await held;
          const { promise, resolve } = Promise.withResolvers();
          held = promise;
          try {
            return await callback();
          } finally {
            held = false;
            resolve();
          }
        },
      },
    },
    Event: dom ? dom.window.Event : Event,
    Blob,
    DOMException,
    AbortController,
    AbortSignal,
    TextEncoder,
    TextDecoder,
    Response,
    crypto: webcrypto,
    performance: { now: () => controls.now?.() ?? performance.now() },
    setTimeout,
    PocketPetZip: Zip,
    async fetch(url, options) {
      assert.equal(
        held,
        false,
        "network requests must leave the folder lock free",
      );
      const path = new URL(url).pathname.slice(1);
      if (path === "resource-manifest.json") {
        if (controls.noManifest) return new Response(null, { status: 404 });
        return Response.json({ resources });
      }
      assert.equal(options.headers["X-WorkTime-Repair"], "1");
      assert.equal(options.cache, "no-store");
      controls.requests.push(path);
      await controls.beforeDownload?.(path);
      if (controls.offline) throw Error("Offline");
      return new Response(controls.invalidDownload ? "BAD!" : bodies.get(path));
    },
  });
  for (const path of [
    "assets/js/backup.js",
    "assets/js/services/usage-stats.js",
    "assets/js/games/pocket-pet-rules.js",
    "assets/js/services/runtime-folder.js",
    "assets/js/services/runtime-repair.js",
  ])
    vm.runInContext(read(path), context, { filename: path });
  const runtime = app.services.runtimeFolder;
  await runtime.initialize();
  if (dom) {
    Object.assign(dom.window.HTMLDialogElement.prototype, {
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
        this.dispatchEvent(new dom.window.Event("close"));
      },
    });
    const markup = renderDialog();
    app.ui.native = { createElement: (tag) => documents.createElement(tag) };
    app.ui.workspaceViews = {
      FolderChange(host) {
        host.innerHTML = markup;
      },
    };
    for (const path of [
      "assets/js/locales/runtime-folder.js",
      "assets/js/services/runtime-folder-text.js",
      "assets/js/ui/runtime-folder-change.js",
    ])
      vm.runInContext(read(path), context, { filename: path });
    app.services.assets = {
      ...app.services.assets,
      async style(file) {
        assert.equal(file, "assets/css/runtime-folder.css");
      },
    };
    await app.ui.showRuntimeFolderChange();
  }
  const layout = async () => {
    for (const path of [
      "backups/automatic/day",
      "backups/automatic/hour",
      "backups/manual",
      "ebooks",
      "music",
      "english",
      "game",
      "usage",
    ])
      await get(current, path, true);
  };
  return {
    runtime,
    controls,
    isLocked: () => Boolean(held),
    current,
    proposed,
    layout,
    dom,
    app,
    resources,
    topPath,
    topHash,
  };
}

const paths = (list) => Array.from(list, ({ path }) => path);
const issues = (list) =>
  Object.fromEntries(Array.from(list, ({ path, code }) => [path, code]));

async function verifyScanAndRepair() {
  const { runtime, controls, current, layout, resources } = await fixture();
  await layout();
  assert.equal((await runtime.scanRepair()).paths.length, 0);
  await current.removeEntry("english");
  await put(current, "english", "personal folder conflict");
  await current.removeEntry("music");
  await assert.rejects(runtime.getDirectory("music"), {
    folderCode: "needsInitialization",
  });
  assert.equal(runtime.state.canRepair, true);
  const personal = {
    "backups/manual/corrupt.json": "broken",
    "backups/manual/valid.json": '{"schemaVersion":3}',
    "ebooks/empty.epub": "",
    "saves/pocket-pet.json": "{=",
    "game/usage-stats.json": '{"schemaVersion":2}',
    "usage/stats.json":
      '{"schemaVersion":1,"fileId":"stats-a","revision":0,"dailyTotalsMs":{},"lastAppliedSequenceByWriter":{}}',
    "server/server-info.json": "??",
    "game/rapfi/unknown.bin": "leave alone",
  };
  for (const [path, contents] of Object.entries(personal))
    await put(current, path, contents);
  await put(current, enginePath, "badd");
  await put(current, modelPath, "model");
  await put(current, packPath + "img/keep.png", "keep");
  const resourcePath = "resources/" + resources[engine].hash;
  await put(current, resourcePath, "badd");
  controls.mutations.length = 0;
  let clock = 0;
  controls.now = () => (clock += 100);
  const updates = [];
  const preview = await runtime.scanRepair({
    progress: (update) => updates.push(update),
  });
  controls.now = null;
  assert.equal(updates[0].total, undefined, "discovery has no item total yet");
  const determinate = updates.filter(({ total }) => total !== undefined);
  const { total } = determinate.at(-1);
  assert.equal(determinate[0].completed, 0);
  assert.equal(determinate.at(-1).completed, total);
  assert.ok(
    determinate.some(({ completed }) => completed > 0 && completed < total),
  );
  assert.ok(
    determinate.every(
      (update, index) =>
        update.total === total &&
        (!index || update.completed >= determinate[index - 1].completed),
    ),
  );
  assert.deepEqual(controls.mutations, []);
  assert.deepEqual(controls.requests, []);
  assert.deepEqual(
    paths(preview.paths).sort(),
    [
      enginePath,
      resourcePath,
      "music",
      packPath + "edition",
      packPath + "img/replace.png",
    ].sort(),
  );
  assert.deepEqual(issues(preview.issues), {
    english: "repairConflict",
    "backups/manual/corrupt.json": "repairUnverified",
    "ebooks/empty.epub": "repairEmpty",
    "saves/pocket-pet.json": "repairUnverified",
    "game/usage-stats.json": "repairUnverified",
  });
  assert.equal(
    preview.bytes,
    resources[pack].bytes + resources[engine].bytes * 2,
  );
  const result = await runtime.repairFolder(preview);
  assert.equal(result.repaired.length, 5);
  assert.equal(await contents(current, enginePath), "good");
  assert.equal(await contents(current, resourcePath), "good");
  assert.equal(
    await contents(current, packPath + "img/replace.png"),
    "replace",
  );
  assert.equal(await contents(current, packPath + "edition"), "edition-a");
  assert.equal(await contents(current, "english"), "personal folder conflict");
  for (const [path, original] of Object.entries(personal))
    assert.equal(await contents(current, path), original);
  assert.equal(controls.mutations.includes(modelPath), false);
  assert.equal(controls.mutations.includes(packPath + "img/keep.png"), false);
  assert.equal((await runtime.getDirectory("music")).kind, "directory");
  assert.equal((await runtime.scanRepair()).paths.length, 0);
}

async function verifyInterruptions() {
  const { runtime, controls, current, proposed, layout } = await fixture();
  await layout();
  await put(current, enginePath, "badd");
  await put(current, packPath + "img/keep.png", "keep");
  const expected = async (code) => {
    const result = await runtime.repairFolder(await runtime.scanRepair());
    assert.equal(issues(result.issues)[enginePath], code);
    assert.equal(await contents(current, enginePath), "badd");
    await assert.rejects(get(current, packPath + "edition", false, true), {
      name: "NotFoundError",
    });
    return result;
  };
  controls.offline = true;
  await expected("repairDownloadFailed");
  controls.noManifest = true;
  assert.equal(
    issues((await runtime.scanRepair()).issues).resources,
    "repairManifestUnavailable",
  );
  controls.noManifest = controls.offline = false;
  controls.invalidDownload = true;
  await expected("repairChecksumFailed");
  controls.invalidDownload = false;
  controls.fail = enginePath;
  // Stop after the failed engine write to keep the pack fixture pending.
  controls.beforeDownload = (path) => {
    if (path === pack) throw Error("Pack unavailable");
  };
  await expected("repairWriteFailed");
  controls.fail = null;
  const abort = new AbortController();
  await current.removeEntry("music");
  controls.beforeDownload = () => abort.abort();
  const cancelled = await runtime.repairFolder(await runtime.scanRepair(), {
    signal: abort.signal,
  });
  assert.equal(cancelled.cancelled, true);
  assert.deepEqual(Array.from(cancelled.repaired), ["music"]);
  assert.equal(await contents(current, enginePath), "badd");
  controls.beforeDownload = async (path) => {
    if (path === engine) await put(current, enginePath, "edit");
  };
  const changed = await runtime.repairFolder(await runtime.scanRepair());
  assert.equal(issues(changed.issues)[enginePath], "repairChanged");
  assert.equal(await contents(current, enginePath), "edit");
  controls.beforeDownload = () => {
    controls.bound = proposed;
  };
  const switched = await runtime.repairFolder(await runtime.scanRepair());
  assert.equal(switched.stopped, "sourceChanged");
  assert.equal(await contents(current, enginePath), "edit");
  await assert.rejects(get(proposed, enginePath, false, true), {
    name: "NotFoundError",
  });
}

async function verifyOtherCacheTypes() {
  const { runtime, current, layout, topPath, topHash } = await fixture();
  await layout();
  await put(current, modelPath, "BAD!!");
  await put(current, topPath + "cat/almond.png", "BADPNG");
  const result = await runtime.repairFolder(await runtime.scanRepair());
  assert.equal(result.issues.length, 0);
  assert.equal(result.repaired.length, 3);
  assert.equal(await contents(current, modelPath), "model");
  assert.equal(await contents(current, topPath + "cat/almond.png"), "almond");
  assert.equal(await contents(current, topPath + ".complete"), topHash);
}

async function verifyScanBinding() {
  const { runtime, controls, current, proposed, layout, isLocked } =
    await fixture();
  await layout();
  const name = "ebooks/book.txt";
  await put(current, name, "example");
  controls.beforeRead = (path) => {
    if (path !== name) return;
    assert.equal(isLocked(), false, "Scanning keeps the folder lock free");
    controls.bound = proposed;
  };
  await assert.rejects(runtime.scanRepair(), { folderCode: "sourceChanged" });
}

async function verifyDialog() {
  const { current, controls, dom, app, layout } = await fixture({
    withDialog: true,
  });
  try {
    await layout();
    await current.removeEntry("music");
    const probe = "ebooks/progress.txt";
    await put(current, probe, "test");
    const { document } = dom.window;
    const button = (name) => document.querySelector(`[data-${name}]`);
    assert.equal(
      document.querySelector(".dialog-foot").firstElementChild,
      button("repair"),
    );
    assert.equal(button("repair").textContent, "修复运行文件夹");
    await button("select").onclick();
    button("migrate").checked = true;
    controls.permission = "prompt";
    await button("repair").onclick();
    assert.equal(button("authorize").hidden, false);
    let clock = 0;
    controls.now = () => (clock += 100);
    const reading = Promise.withResolvers();
    const release = Promise.withResolvers();
    controls.beforeRead = async (path) => {
      if (path !== probe) return;
      reading.resolve();
      await release.promise;
    };
    controls.activation = true;
    const task = button("authorize").onclick();
    controls.activation = false;
    const progress = button("progress");
    const track = button("progress-track");
    assert.equal(progress.hasAttribute("value"), false);
    try {
      await Promise.race([
        reading.promise,
        task.then(() => assert.fail("No file checks were observed")),
      ]);
      assert.equal(track.hidden, false);
      assert.ok(progress.value > 0 && progress.value < 1);
      assert.equal(
        track.style.getPropertyValue("--folder-repair-progress"),
        String(progress.value),
      );
      assert.equal(button("path").textContent, probe);
      assert.equal(button("back").textContent, "返回");
      assert.equal(button("repair-close").textContent, "关闭");
      assert.equal(button("back").hidden, false);
      assert.equal(button("repair-close").hidden, false);
      assert.equal(button("close").hidden, true);
      assert.equal(button("abort").hidden, true);
    } finally {
      release.resolve();
    }
    await task;
    controls.beforeRead = controls.now = null;
    assert.equal(button("progress"), progress);
    assert.equal(track.hidden, false);
    assert.equal(progress.value, 1);
    assert.equal(button("percent").textContent, "100%");
    const [completed, total] = button("stats").textContent.split(" / ");
    assert.equal(completed, total);
    assert.ok(Number(total) > 0);
    assert.equal(button("path").textContent, "全部检查完毕");
    assert.equal(button("submit").textContent, "开始修复");
    assert.match(button("repair-details").textContent, /补建目录 · music/);
    assert.equal(document.activeElement, button("submit"));
    await button("submit").onclick();
    assert.match(button("status").textContent, /已修复 1 项/);
    const back = button("back");
    const cancel = button("close");
    const deferredWave = Promise.withResolvers();
    back.addEventListener(
      "click",
      (event) => {
        const target = event.currentTarget;
        setImmediate(() => deferredWave.resolve(target));
      },
      { once: true, capture: true },
    );
    back.click();
    const waveTarget = await deferredWave.promise;
    assert.equal(waveTarget, back);
    assert.equal(waveTarget.hidden, true);
    assert.notEqual(waveTarget, cancel);
    assert.equal(cancel.hidden, false);
    assert.equal(cancel.textContent, "取消");
    assert.equal(button("target").textContent, "proposed");
    assert.equal(button("migrate").checked, true);
    assert.equal(document.activeElement, button("repair"));
    for (const language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
      controls.language = language;
      document.dispatchEvent(new dom.window.Event("worktime:languagechange"));
      assert.equal(
        button("repair").textContent,
        app.ui.runtimeFolderText("repairFolder"),
      );
      assert.notEqual(button("repair").textContent, "repairFolder");
    }

    const dialog = document.getElementById("runtimeFolderChange");
    const resumedRead = Promise.withResolvers();
    const releaseRead = Promise.withResolvers();
    controls.beforeRead = async (path) => {
      if (path !== probe) return;
      resumedRead.resolve();
      await releaseRead.promise;
    };
    const checking = button("repair").onclick();
    try {
      await Promise.race([
        resumedRead.promise,
        checking.then(() => assert.fail("Check did not pause")),
      ]);
      button("back").onclick();
      assert.equal(dialog.open, true);
      assert.equal(button("locations").hidden, false);
      assert.equal(button("target").textContent, "proposed");
      assert.equal(button("migrate").checked, true);
      assert.equal(document.activeElement, dialog.querySelector("h2"));
    } finally {
      releaseRead.resolve();
    }
    await checking;
    controls.beforeRead = null;
    assert.equal(button("locations").hidden, false);
    assert.equal(button("back").hidden, true);

    await put(current, enginePath, "badd");
    await button("repair").onclick();
    const downloading = Promise.withResolvers();
    const releaseDownload = Promise.withResolvers();
    controls.beforeDownload = async () => {
      downloading.resolve();
      await releaseDownload.promise;
    };
    const repairing = button("submit").onclick();
    try {
      await Promise.race([
        downloading.promise,
        repairing.then(() => assert.fail("Repair did not pause")),
      ]);
      assert.equal(button("repair-close").disabled, false);
      button("repair-close").onclick();
      assert.equal(dialog.open, false);
    } finally {
      releaseDownload.resolve();
    }
    await repairing;
    assert.equal(dialog.open, false);
    assert.equal(await contents(current, enginePath), "badd");
  } finally {
    dom.window.close();
  }
}

(async () => {
  await verifyScanAndRepair();
  await verifyInterruptions();
  await verifyOtherCacheTypes();
  await verifyScanBinding();
  await verifyDialog();
  console.log(
    "Verified runtime folder repair, interruption safety, protected data and dialog flow.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
