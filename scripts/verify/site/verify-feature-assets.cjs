"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "../../..");
const definitions = require("../../../src/features/manifest.json");
const { MAX_CORE_BYTES } = require("../../lib/offline-shell.cjs");

async function verifyLocaleIsolation() {
  const requests = [];
  const warmups = [];
  const catalogs = { "zh-CN": {}, en: {} };
  const document = new EventTarget();
  document.documentElement = {};
  document.querySelectorAll = () => [];
  const app = {
    data: {
      locales: catalogs,
      languages: [{ id: "zh-CN" }, { id: "en" }],
    },
    services: {
      assets: {
        async script(file, options) {
          const [, group, language] = file.match(
            /\/runtime\/([^/]+)\/([^/]+)\.js$/,
          );
          const key = group + "/" + language;
          if (options?.fetchPriority === "low") warmups.push(key);
          else requests.push(key);
          if (group === "music") throw Error("Music package unavailable");
          catalogs[language]["games.title"] = language;
        },
      },
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "assets/js/i18n.js"), "utf8"),
    {
      WorkTimeApp: app,
      navigator: { language: "zh-CN" },
      document,
      Event,
      CustomEvent,
    },
  );
  const { i18n } = app;
  await i18n.ready;
  await assert.rejects(i18n.loadModule("music"), /Music package unavailable/);
  await i18n.prewarmModule("games");
  assert.deepEqual(warmups, ["games/zh-CN"]);
  await i18n.setLanguage("en");
  assert.deepEqual(
    requests,
    ["music/zh-CN"],
    "Warming keeps the module inactive",
  );
  await i18n.loadModule("games");
  assert.equal(i18n.t("games.title"), "en");
  assert.deepEqual(requests, ["music/zh-CN", "games/zh-CN", "games/en"]);
}

async function verifyLoader() {
  const calls = [];
  const secondaryRuntime = "assets/js/ui/secondary-runtime.min.js";
  let valid = false;
  let fail = false;
  let priority = "high";
  let waitForActivity = async () => {};
  let sessionHelpersReady = false;
  const context = vm.createContext({
    exports: {},
    location: { protocol: "https:" },
    navigator: { connection: { saveData: false, effectiveType: "4g" } },
    require: (name) => {
      if (name === "./manifest.json") return { default: definitions };
      if (name === "../media/music-entry")
        return {
          registerMusicViews() {
            calls.push("music-view");
          },
        };
      if (name === "../vocabulary/entry")
        return {
          registerVocabularyViews() {
            calls.push("vocabulary-view");
          },
        };
      if (name === "../games/menu") {
        calls.push("game-menu-view");
        return { renderGameMenu() {}, mountGameToolbar() {} };
      }
      if (name === "../games/session-views")
        return { registerSessionViews() {} };
      throw Error("Unexpected view " + name);
    },
    document: {
      querySelector() {
        throw Error(
          "Only session styles require insertion before the base stylesheet",
        );
      },
    },
    WorkTimeApp: {
      ui: {},
      games: {},
      services: {
        backgroundActivity: {
          whenIdle: (options) => waitForActivity(options),
        },
        assets: {
          async whenIdle() {
            calls.push("asset-idle");
          },
          async script(file, options) {
            calls.push(file);
            assert.equal(options.fetchPriority, priority);
            if (file === secondaryRuntime && !options.validate)
              throw Error("Settings runtime unavailable");
            if (file === secondaryRuntime && sessionHelpersReady)
              for (const name of [
                "createCompletionHistory",
                "createCelebration",
                "createPauseCover",
                "createRestartPrompt",
              ])
                context.WorkTimeApp.games[name] = () => {};
            if (fail && file.endsWith("/fsrs.js"))
              throw Error("Missing prerequisite");
            if (options.validate && !options.validate())
              throw Error("Runtime failed to register");
          },
          async style(file, options) {
            calls.push(file);
            assert.equal(options.fetchPriority, priority);
            assert.equal(options.before, null);
          },
        },
      },
      i18n: {
        async loadModule(group) {
          calls.push(group);
        },
        async prewarmModule(group) {
          calls.push("warm-" + group);
        },
      },
    },
  });
  const source = fs.readFileSync(
    path.join(root, "src/features/load.ts"),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  });
  vm.runInContext(compiled.outputText, context);
  const load = context.exports.loadFeature;
  const music = definitions.music;
  await assert.rejects(
    load("music", { validate: () => valid }),
    /failed to register/,
  );
  assert.equal(calls.at(-1), music.runtime);
  assert(
    calls.includes("music-view") &&
      calls.includes("music") &&
      calls.includes(music.style),
  );
  assert(!calls.includes(secondaryRuntime));
  valid = true;
  await load("music", { validate: () => valid });

  const vocabulary = definitions.vocabulary;
  calls.length = 0;
  fail = true;
  await assert.rejects(load("vocabulary"), /Missing prerequisite/);
  assert(!calls.includes(vocabulary.runtime));
  fail = false;
  calls.length = 0;
  await load("vocabulary", {
    styleReady() {
      calls.push("style-ready");
    },
  });
  assert.deepEqual(
    calls.filter((file) => vocabulary.scripts.includes(file)),
    vocabulary.scripts,
  );
  assert(calls.indexOf("style-ready") < calls.indexOf(vocabulary.runtime));
  assert.equal(calls.at(-1), vocabulary.runtime);

  calls.length = 0;
  const signal = new AbortController().signal;
  const warm = (background = signal) => load("game-menu", { background });
  context.navigator.connection.saveData = true;
  await warm();
  assert.deepEqual(calls, [], "Respect data saver");
  context.navigator.connection.saveData = false;
  context.navigator.connection.effectiveType = "2g";
  await warm();
  assert.deepEqual(calls, [], "Skip slow connections");
  context.navigator.connection.effectiveType = "4g";
  const cancelled = new AbortController();
  waitForActivity = ({ signal }) =>
    new Promise((resolve, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      }),
    );
  const waiting = warm(cancelled.signal);
  cancelled.abort();
  await assert.rejects(waiting, { name: "AbortError" });
  assert.deepEqual(calls, [], "Cancellation leaves queued assets untouched");

  priority = "low";
  waitForActivity = async (options) => {
    assert.equal(options.signal, signal);
    calls.push("activity-idle");
  };
  await warm();
  const menu = definitions["game-menu"];
  assert.deepEqual(calls.slice(0, 3), [
    "activity-idle",
    "asset-idle",
    "activity-idle",
  ]);
  assert(calls.includes("warm-games") && !calls.includes("games"));
  assert(calls.includes(menu.style) && !calls.includes("game-menu-view"));
  assert.equal(calls.at(-1), menu.runtime);
  priority = "high";
  calls.length = 0;
  await load("game-menu");
  assert(calls.includes("games") && !calls.includes("activity-idle"));
  assert(calls.includes("game-menu-view"));

  // A load event with missing helpers must reject before a game factory runs.
  context.document.querySelector = () => null;
  await assert.rejects(load("game-session"), /failed to register/);
  sessionHelpersReady = true;
  await load("game-session");
  assert.equal(
    typeof context.WorkTimeApp.games.createCompletionHistory,
    "function",
  );
}

function verifyArtifacts() {
  const published = path.join(root, "_site");
  const read = (file) => fs.readFileSync(path.join(published, file), "utf8");
  const shell = { self: {} };
  vm.runInNewContext(read("offline-shell.js"), shell);
  const { assets, apps } = shell.self.WORKTIME_SHELL;
  const vite = JSON.parse(read("workspace/.vite/manifest.json"));
  const versions = JSON.parse(
    read("assets/js/site.js").match(/assetVersions,(\{[^\n]+\})\);/)[1],
  );
  const defaultPaths = new Set(assets.map((url) => url.split("?")[0]));
  for (const [id, definition] of Object.entries(definitions)) {
    assert.equal(
      vite[definition.view].isDynamicEntry,
      true,
      id + " view is lazy",
    );
    const view = "workspace/" + vite[definition.view].file;
    assert(!defaultPaths.has(view), id + " view is outside the default cache");
    const packId =
      definition.gameId ?? (id.startsWith("game-") ? "game-2048" : id);
    const app = apps.find((pack) => pack.id === packId);
    assert(app.files.includes(view), id + " view is in its offline package");
    assert(app.files.some((url) => url.split("?")[0] === definition.style));
  }
  for (const app of apps)
    for (const url of app.files) {
      const [file, version] = url.split("?v=");
      assert.equal(
        version,
        versions[file],
        "Offline application URLs must match the runtime loader",
      );
    }
  const local = { self: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "offline-shell.js"), "utf8"),
    local,
  );
  assert(
    local.self.WORKTIME_SHELL.assets.some((file) =>
      file.startsWith("assets/js/ui/file-chunks/"),
    ),
  );
  for (const app of local.self.WORKTIME_SHELL.apps) {
    if (app.id === "emoji-kitchen") {
      assert.equal(app.files.length, 2);
      assert(app.files.every((file) => file.startsWith(app.base)));
      assert(!assets.some((file) => file.startsWith(app.base)));
      continue;
    }
    const chunks = app.files.filter((file) =>
      file.startsWith("assets/js/ui/file-chunks/"),
    );
    assert(
      chunks.length,
      app.id + " has a separately installable classic view",
    );
    assert(
      chunks.every((file) => !local.self.WORKTIME_SHELL.assets.includes(file)),
    );
  }
  const coreBytes = assets.reduce(
    (sum, url) =>
      sum + fs.statSync(path.join(published, url.split("?")[0])).size,
    0,
  );
  assert(coreBytes <= MAX_CORE_BYTES);
  console.log(
    "Published offline core: " +
      assets.length +
      " URLs, " +
      (coreBytes / 1024 / 1024).toFixed(2) +
      " MiB. Verified " +
      apps.length +
      " application packages and classic/module entry parity.",
  );
}

verifyLoader()
  .then(verifyLocaleIsolation)
  .then(verifyArtifacts)
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
