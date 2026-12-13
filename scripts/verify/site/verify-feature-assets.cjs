"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..");
const definitions = require("../../../src/features/manifest.json");
const games = require("../../../src/games/manifest.json");
const { MAX_CORE_BYTES } = require("../../lib/offline-shell.cjs");
const { viteEntryCss } = require("../../lib/vite-entry-css.cjs");
const { deferredSiteStyles } = require("../../lib/site-css.cjs");
const {
  publishedAssetVersions,
} = require("../../lib/published-asset-versions.cjs");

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
  let sessionHelpersReady = false;
  let fileStyleReady;
  const context = vm.createContext({
    exports: {},
    location: { protocol: "https:" },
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
        assets: {
          async prefetch(file, style, options) {
            assert.equal(style, false);
            assert.equal(options.signal.aborted, false);
            calls.push("prefetch:" + file);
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
            if (file.startsWith("workspace/")) return fileStyleReady.promise;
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
  const cancelled = new AbortController();
  cancelled.abort();
  await assert.rejects(warm(cancelled.signal), { name: "AbortError" });
  assert.deepEqual(calls, [], "Cancellation leaves queued assets untouched");

  priority = "low";
  await warm();
  const menu = definitions["game-menu"];
  assert(calls.includes("warm-games") && !calls.includes("games"));
  assert(calls.includes(menu.style) && calls.includes("game-menu-view"));
  assert.equal(calls.at(-1), menu.runtime);
  calls.length = 0;
  await load("music", { background: signal });
  assert(calls.includes("prefetch:" + music.runtime));
  assert(!calls.includes(music.runtime));
  priority = "high";
  calls.length = 0;
  await load("game-menu");
  assert(calls.includes("games"));
  assert(!calls.includes("game-menu-view"), "Reuse the registered menu view");

  // A load event with missing helpers must reject before a game factory runs.
  context.document.querySelector = () => null;
  await assert.rejects(load("game-session"), /failed to register/);
  sessionHelpersReady = true;
  await load("game-session");
  assert.equal(
    typeof context.WorkTimeApp.games.createCompletionHistory,
    "function",
  );

  context.location.protocol = "file:";
  context.document.querySelector = (selector) =>
    selector === 'meta[name="file-style-game-session"]'
      ? { content: "workspace/assets/session.css" }
      : null;
  fileStyleReady = Promise.withResolvers();
  const fileSession = load("game-session", {
    styleReady: () => calls.push("file-style-ready"),
  });
  assert(calls.includes("workspace/assets/session.css"));
  assert(!calls.includes("file-style-ready"));
  fileStyleReady.resolve();
  await fileSession;
  assert(calls.includes("file-style-ready"));
}

function verifyArtifacts() {
  const published = path.join(root, "_site");
  const read = (file) => fs.readFileSync(path.join(published, file), "utf8");
  const shell = { self: {} };
  vm.runInNewContext(read("offline-shell.js"), shell);
  const { assets, apps } = shell.self.WORKTIME_SHELL;
  const vite = JSON.parse(read("workspace/.vite/manifest.json"));
  const versions = publishedAssetVersions(read("assets/js/site.js"));
  const defaultPaths = new Set(assets.map((url) => url.split("?")[0]));
  const workspaceModules = new Set();
  function visitWorkspace(id) {
    if (workspaceModules.has(id)) return;
    workspaceModules.add(id);
    for (const dependency of vite[id].imports ?? []) visitWorkspace(dependency);
  }
  visitWorkspace("src/workspace-entry.ts");
  const overtimeForm = Object.keys(vite).find(
    (id) =>
      vite[id].isDynamicEntry &&
      vite[id].dynamicImports?.includes("src/overtime/default-template.ts"),
  );
  for (const id of [
    "src/agenda/workspace-view.ts",
    "src/analysis/view.ts",
    "src/imports/ImportConfirmations.tsx",
    "src/components/modal-engine.ts",
    "src/components/button-popups.ts",
    overtimeForm,
    "src/workspace/SettingsPane.tsx",
    "src/workspace/YearCalendar.tsx",
    "src/workspace/pixelpets/SummaryPet.tsx",
    "src/workspace/top-pets/RanchOverlay.tsx",
    "src/workspace/top-pets/TopPets.tsx",
  ]) {
    assert(vite[id]?.isDynamicEntry && !workspaceModules.has(id), id);
    assert(defaultPaths.has("workspace/" + vite[id].file), id + " offline");
  }
  assert.match(read("assets/css/settings-pane.css"), /\.hw-label\s*\{/);
  const workspaceCss = viteEntryCss(vite, "src/workspace-entry.ts");
  const converterCss = viteEntryCss(vite, "src/converter/mount.ts");
  for (const [page, prefix, styles] of [
    ["index.html", "workspace/", workspaceCss],
    ["tools/convert-backup.html", "../workspace/", converterCss],
  ]) {
    const html = read(page);
    const links = [
      ...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g),
    ].map((match) => match[1]);
    assert.deepEqual(
      links.filter((file) => file.startsWith(prefix)),
      styles.map((file) => prefix + file),
      page,
    );
    assert(
      !links.some((file) => deferredSiteStyles.includes(file.split("?")[0])),
    );
  }
  assert(
    workspaceCss.some((file) => !converterCss.includes(file)),
    "Converter skips workspace CSS",
  );
  const baseStyles = postcss.parse(read("assets/css/site.css"));
  const agendaStyles = postcss.parse(read("assets/css/agenda-view.css"));
  for (const [selector, display] of [
    [".agenda-drawer-grip", "grid"],
    [".agenda-drawer-content-border", "block"],
  ]) {
    for (const [sheet, ruleSelector, value] of [
      [baseStyles, selector, "none"],
      [agendaStyles, `body .editor.agenda-sidebar ${selector}`, display],
    ]) {
      let actual;
      sheet.walkRules((rule) => {
        if (rule.selectors.includes(ruleSelector))
          rule.walkDecls("display", (decl) => (actual = decl.value));
      });
      assert.equal(actual, value, `${ruleSelector} must use display: ${value}`);
    }
  }
  const startupStyles = [
    "assets/css/site.css",
    ...workspaceCss.map((css) => "workspace/" + css),
    "assets/js/ui/workspace-file.min.css",
  ].map(read);
  for (const [name, marker] of Object.entries({
    "agenda-view": ".agenda-week-lane",
    "agenda-editor": "#agendaTitle",
    "calendar-year": "--year-cell-progress",
    "analysis-view": ".analysis-hover-content",
    "batch-view": "@keyframes batch-marker-enter",
    "overtime-editor": ".overtime-detail-track",
    "import-panels": ".import-history-face",
    "runtime-folder": "#runtimeFolderChange .folder-change-current",
    "settings-pane": ".settings-pane-content",
  })) {
    const file = `assets/css/${name}.css`;
    assert(defaultPaths.has(file), `${file} is cached for offline use`);
    assert(read(file).includes(marker), `${file} contains its view styles`);
    assert(
      startupStyles.every((css) => !css.includes(marker)),
      `${file} is absent from both startup bundles`,
    );
  }
  const workspaceHtml = read("index.html");
  for (const [view, entry] of [
    ["agenda", "src/agenda/workspace-view.ts"],
    ["agenda-editor", "src/agenda/mount.ts"],
  ]) {
    const styles = viteEntryCss(vite, entry)
      .filter((file) => !workspaceCss.includes(file))
      .map((file) => "workspace/" + file);
    assert(styles.some((file) => read(file).includes(".hw-combobox-trigger")));
    assert(styles.every((file) => defaultPaths.has(file)));
    const meta = workspaceHtml.match(
      new RegExp(`<meta name="file-style-${view}" content="([^"]+)">`),
    );
    assert.deepEqual(meta?.[1].split(" "), styles, view + " offline controls");
  }
  const settingsStyles = viteEntryCss(vite, "src/workspace/SettingsPane.tsx")
    .filter((file) => !workspaceCss.includes(file))
    .map((file) => "workspace/" + file);
  assert(
    settingsStyles.some((file) => read(file).includes(".date-input-native")),
    "Date control loads with settings",
  );
  assert(
    settingsStyles.every((file) => defaultPaths.has(file)),
    "Settings styles work offline",
  );
  assert.deepEqual(
    workspaceHtml
      .match(/<meta name="file-style-settings" content="([^"]+)">/)?.[1]
      .split(" "),
    settingsStyles,
    "Classic settings receive the Vite style dependencies",
  );
  for (const [id, definition] of Object.entries(definitions)) {
    assert.equal(
      vite[definition.view].isDynamicEntry,
      true,
      id + " view is lazy",
    );
    const view = "workspace/" + vite[definition.view].file;
    assert(!defaultPaths.has(view), id + " view is outside the default cache");
    const game = Object.entries(games).find(
      ([, entry]) => entry.feature === id,
    );
    const packId = game?.[0] ?? (id.startsWith("game-") ? "game-2048" : id);
    const app = apps.find((pack) => pack.id === packId);
    assert(app, id + " has an offline package");
    assert(app.files.includes(view), id + " view is in its offline package");
    assert(app.files.some((url) => url.split("?")[0] === definition.style));
    const fileStyles = viteEntryCss(vite, definition.view)
      .filter((file) => !workspaceCss.includes(file))
      .map((file) => "workspace/" + file);
    const linkedFileStyles = workspaceHtml.match(
      new RegExp(`<meta name="file-style-${id}" content="([^"]+)">`),
    );
    assert.deepEqual(linkedFileStyles?.[1].split(" ") ?? [], fileStyles, id);
    for (const file of fileStyles)
      assert.equal(
        Number(assets.includes(file)) + Number(app.files.includes(file)),
        1,
        `${id} CSS must be cached once across the core and feature package: ${file}`,
      );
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
  const classic = { WorkTimeApp: { ui: {} } };
  vm.runInNewContext(read("assets/js/ui/workspace-file.min.js"), classic);
  const localStyles = classic.WorkTimeApp.ui.fileStyles;
  for (const [view, name] of [
    ["settings", "date-input"],
    ["settings", "select"],
    ["agenda", "select"],
    ["agenda-editor", "select"],
    ["zoo-ranch", "select"],
    ["game-session", "level-picker"],
  ]) {
    const file = "assets/js/ui/file-chunks/" + name + ".css";
    assert(localStyles[view].includes(file), view + " must load " + file);
    assert.equal(read(file), fs.readFileSync(path.join(root, file), "utf8"));
    assert.equal(
      local.self.WORKTIME_SHELL.assets.includes(file),
      view !== "game-session",
    );
    if (view === "game-session")
      assert(
        local.self.WORKTIME_SHELL.apps
          .find((pack) => pack.id === "game-2048")
          .files.includes(file),
      );
  }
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
