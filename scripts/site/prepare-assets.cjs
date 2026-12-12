"use strict";
/** Reproducible runtime catalogs; editorial locale sources remain separate. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const assert = require("node:assert/strict");
const { minify_sync: minify } = require("terser");
const { buildSiteStyles, deferredSiteStyles } = require("../lib/site-css.cjs");
const { extraGameAssets, gameStyle } = require("../lib/offline-resources.cjs");
const {
  games: declaredGames,
  localeSources: gameLocaleSources,
  validateGameManifest,
  validateGameLocales,
  gameArchiveMetadata,
  bundleArchiveAdapters,
  archiveRegistrations,
} = require("../lib/game-manifest.cjs");
const topPetCatalog = require("../../src/workspace/top-pets/sprite-catalog.json");
const {
  prepareAtlasFiles,
  readAtlasPack,
} = require("../top-pets/atlas-pack.cjs");
const {
  coversCurrent,
  prepareCovers,
} = require("../zoo-ranch/prepare-covers.cjs");
const root = path.resolve(__dirname, "../..");
function prepareAssets({ check = false } = {}) {
  validateGameManifest(root);
  readAtlasPack(root, topPetCatalog);
  assert(
    coversCurrent(root, topPetCatalog),
    "Stale Zoo Ranch covers; run pnpm run prepare:assets",
  );
  require("../pocket-pet/prepare-media.cjs").prepareMedia(root, check);
  require("../lib/trophy-rive.cjs").prepareTrophies(root, { check });
  function write(relative, source) {
    const file = path.join(root, relative);
    if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === source) return;
    if (check) {
      throw Error(
        "Stale runtime asset: " + relative + "; run npm run prepare:assets",
      );
    } else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temporary =
        file + "." + require("node:crypto").randomUUID() + ".tmp";
      try {
        fs.writeFileSync(temporary, source, { flag: "wx" });
        fs.renameSync(temporary, file);
      } finally {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
      }
    }
  }
  const petKinds = Object.entries(topPetCatalog.pets);
  write(
    "src/workspace/top-pets/pet-roster.json",
    JSON.stringify(
      {
        defaults: topPetCatalog.defaults,
        colors: Object.fromEntries(
          petKinds.map(([kind, { variants }]) => [kind, Object.keys(variants)]),
        ),
      },
      null,
      2,
    ) + "\n",
  );
  write(
    "src/workspace/top-pets/pet-display.json",
    JSON.stringify(
      {
        labels: Object.fromEntries(
          petKinds.map(([kind, { labels }]) => [kind, labels]),
        ),
        atlases: Object.fromEntries(
          petKinds.map(([kind, { variants }]) => {
            const hashes = [];
            const layouts = [];
            for (const [color, { url, layout }] of Object.entries(variants)) {
              const prefix = `assets/images/top-pets/${kind}/${color}.png?v=`;
              const hash = url.slice(prefix.length);
              assert(
                url.startsWith(prefix) && /^[a-f0-9]{16}$/.test(hash),
                url,
              );
              hashes.push(hash);
              layouts.push(layout);
            }
            return [kind, { hashes, layouts }];
          }),
        ),
      },
      null,
      2,
    ) + "\n",
  );
  const pixelpets = "src/workspace/pixelpets";
  function spriteOptions(file, variable) {
    const { body } = acorn.parse(
      fs.readFileSync(path.join(root, pixelpets, file), "utf8"),
      { ecmaVersion: "latest", sourceType: "module" },
    );
    return body
      .flatMap((node) => (node.declaration ?? node).declarations ?? [])
      .find(({ id }) => id.name === variable).init;
  }
  const names = (file, variable) =>
    spriteOptions(file, variable).elements.map(({ properties }) => {
      const name = properties.find(({ key }) => key.name === "name").value
        .value;
      assert.equal(typeof name, "string");
      return name;
    });
  write(
    pixelpets + "/appearance-names.json",
    JSON.stringify(
      {
        coats: names("cat-sprite.js", "PATTERNS"),
        breeds: names("dog-sprite.js", "DOG_PATTERNS"),
        defaultBreed: spriteOptions("dog-sprite.js", "DEFAULT_DOG_BREED").value,
      },
      null,
      2,
    ) + "\n",
  );
  require("../pocket-pet/prepare-locales.cjs").preparePocketLocales(
    root,
    write,
  );
  require("../pocket-pet/prepare-offline.cjs").prepareOffline(root, write);
  // Embed pinned Tabler SVGs so controls also work on file://.
  const kitchen = require("../lib/emoji-kitchen.cjs");
  const artwork = kitchen.edition(root);
  if (!check) kitchen.prepareVolumes(root, artwork);
  write(
    "assets/js/emoji-kitchen-edition.js",
    "WorkTimeApp.data.emojiKitchenEdition=" + JSON.stringify(artwork) + ";\n",
  );
  const {
    iconSymbols,
    standaloneIcon,
    controlIconCatalog,
  } = require("./tabler-icons.cjs");
  const symbols = iconSymbols();
  write("assets/icons/local-cafe.svg", standaloneIcon("coffee"));
  const entryHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sprite = /(<svg class="icon-sprite"[^>]*>)[\s\S]*?<\/svg>/g;
  if ([...entryHtml.matchAll(sprite)].length !== 1)
    throw Error("Expected one icon sprite in index.html");
  const eol = entryHtml.includes("\r\n") ? "\r\n" : "\n";
  // Keep the first-paint logo inline and identical to the header asset.
  const startupLogo = fs
    .readFileSync(
      path.join(root, "assets/icons/hworktime-wordmark.svg"),
      "utf8",
    )
    .trim()
    .replace("<svg ", '<svg id="startupLogo" ');
  write(
    "index.html",
    entryHtml
      .replace(/<svg id="startupLogo"[\s\S]*?<\/svg>/, () => startupLogo)
      .replace(sprite, (_, opening) =>
        [opening, ...symbols, "</svg>"].join(eol),
      ),
  );
  // The standalone converter shares ConfigProvider icons with the workspace.
  const converterHtml = fs.readFileSync(
    path.join(root, "tools/convert-backup.html"),
    "utf8",
  );
  const controlSprite = [
    '<svg class="icon-sprite" xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true" style="position:absolute;overflow:hidden">',
    ...iconSymbols(controlIconCatalog),
    "</svg>",
  ].join("\n");
  write(
    "tools/convert-backup.html",
    converterHtml.includes('class="icon-sprite"')
      ? converterHtml.replace(
          /<svg class="icon-sprite"[^>]*>[\s\S]*?<\/svg>/,
          controlSprite,
        )
      : converterHtml.replace("<body>", "<body>" + controlSprite),
  );
  // Generate identities/dependencies before embedding this catalog in view-runtime.
  // Classic bundles also work when a browser forbids ES module imports over file://.
  const fileModules =
    require("./file-workspace-bundle.cjs").fileWorkspaceBundle(
      root,
      write,
      check,
    );
  for (const [name, entry] of Object.entries({
    converter: "src/converter/mount.ts",
  })) {
    const bundle = require("esbuild").buildSync({
      absWorkingDir: root,
      entryPoints: [entry],
      outfile: "assets/js/ui/" + name + "-file.min.js",
      bundle: true,
      format: "iife",
      charset: "utf8",
      jsx: "automatic",
      target: "es2022",
      minify: true,
      legalComments: "eof",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
    });
    for (const file of bundle.outputFiles) {
      write(path.relative(root, file.path), file.text.replace(/\r\n/g, "\n"));
    }
  }
  require("./rummikub-worker.cjs").rummikubWorker(root, write);
  require("./game-engines.cjs").prepareGameEngines(root, write);
  const entries = declaredGames.map(([id, game]) => {
    const {
      nameKey,
      descriptionKey,
      menuNeighbor,
      menuOrder,
      search,
      source,
      rules,
      archive,
      presentation,
      feature,
      development,
      play,
    } = game;
    const style = gameStyle(game);
    const prefetchBytes = [...rules, source, style].reduce(
      (bytes, file) =>
        bytes +
        Buffer.byteLength(
          fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n"),
        ),
      0,
    );
    return {
      id,
      nameKey,
      descriptionKey,
      icon: id,
      menuNeighbor,
      menuOrder,
      search,
      source,
      rules,
      style,
      presentation,
      feature,
      development,
      play,
      offline: extraGameAssets(root, id),
      archiveAliases: archive?.aliases && Object.keys(archive.aliases),
      ...gameArchiveMetadata(root, id, archive),
      prefetchBytes,
    };
  });
  write(
    "assets/js/games/catalog.js",
    '"use strict";\n// Generated menu identities; game implementations load only on demand.\nWorkTimeApp.games.define(' +
      JSON.stringify(entries) +
      ");\n",
  );
  write("assets/js/games/archive-adapters.js", bundleArchiveAdapters(root));
  const archiveService = "assets/js/services/game-archive.js";
  write(
    archiveService,
    archiveRegistrations(
      fs.readFileSync(path.join(root, archiveService), "utf8"),
    ),
  );
  for (const [, { play, rules, source }] of declaredGames) {
    if (!play) continue;
    const scripts = [...rules, source]
      .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
      .join("\n;\n");
    write(
      play,
      minify(scripts, {
        compress: true,
        mangle: true,
        format: { comments: false },
      }).code + "\n",
    );
  }
  // Calendar cells only use the lunar month and day. Generate their month
  // boundaries from the same provider used for the detailed almanac.
  const { Solar } = require(path.join(root, "assets/vendor/lunar.js"));
  let first = Solar.fromYmd(1900, 1, 1);
  const starts = [],
    months = [],
    monthNames = [],
    dayNames = [];
  let offset = 0;
  assert.equal(first.getLunar().getDay(), 1);
  for (let day = 0; day < 30; day++)
    dayNames.push(first.next(day).getLunar().getDayInChinese());
  while (first.getYear() <= 2100) {
    const lunarMonth = first.getLunar();
    const number = lunarMonth.getMonth();
    monthNames[Math.abs(number) - 1] = lunarMonth
      .getMonthInChinese()
      .replace(/^[闰閏]/, "");
    const after29 = first.next(29);
    const length = after29.getLunar().getDay() === 1 ? 29 : 30;
    starts.push(offset);
    months.push(number);
    offset += length;
    first = length === 29 ? after29 : after29.next(1);
  }
  const markerTerms = {};
  for (let year = 1900; year <= 2100; year++) {
    const terms = Solar.fromYmd(year, 7, 1).getLunar().getJieQiTable();
    // The winter-solstice entry in Chinese belongs to the previous year.
    markerTerms[year] = [terms.DONG_ZHI.toYmd(), terms["立秋"].toYmd()];
    assert(markerTerms[year].every((date) => date.startsWith(year + "-")));
  }
  write(
    "assets/data/lunar-months.js",
    "// Generated from lunar.js (MIT, 6tail). See licenses/lunar-javascript.txt.\nWorkTimeApp.data.lunarMonths=" +
      JSON.stringify({ starts, months, monthNames, dayNames, markerTerms }) +
      ";\n",
  );
  // Keep the complete upstream API available to the almanac and festival details.
  const lunar = minify(
    fs.readFileSync(path.join(root, "assets/vendor/lunar.js"), "utf8"),
    {
      compress: false,
      mangle: true,
      format: { comments: false },
    },
  );
  write(
    "assets/vendor/lunar.min.js",
    "/*! Generated from lunar.js; Copyright (c) 2018 6tail. MIT: licenses/lunar-javascript.txt */\n" +
      lunar.code +
      "\n",
  );
  // Keep editable UI modules separate while bounding offline startup bytes.
  // Preserve classic-script dependency order, expressions and exported names.
  // Compact contiguous entry groups to leave room for every active locale.
  for (const [name, modules] of [
    [
      "core",
      [
        "domain/time",
        "domain/state",
        "domain/calendar",
        "domain/records",
        "domain/schedule",
        "domain/batch",
        "domain/statistics",
        "domain/observations",
        "domain/agenda",
        "domain/validation",
        "legacy-v2",
        "legacy-conversion",
        "services/typing-storage",
        "services/vocabulary-storage",
        "services/background-activity",
        "services/usage-stats-store",
        "services/usage-stats",
        "archive",
        "ui/presentation",
        "ui/elements",
        "ui/storage-status",
        "ui/workspace",
        "services/application",
        "services/save-session",
        "services/derived",
        "services/import-index",
        "services/bootstrap",
        "services/clock",
        "services/clipboard",
        "services/downloads",
        "emoji-kitchen-edition",
        "services/emoji-kitchen",
        "auto-backup-folder-loader",
        "services/pwa-install",
        "services/ocr-prefetch",
        "services/pocket-pet-pack",
        "indexed-storage",
        "imports",
        "backup",
      ],
    ],
    [
      "application",
      [
        "ui/hold-action",
        "ui/notifications",
        "ui/summary",
        "ui/calendar-lunar",
        "ui/calendar-renderer",
        "ui/calendar",
        "ui/sidebar-scrollbars",
        "ui/sidebar-row-motion",
        "ui/sidebar-transition",
        "ui/right-sidebar-motion",
        "ui/sidebar-panels",
        "controllers/templates",
        "controllers/secondary",
        "controllers/day-editor",
        "controllers/dialogs",
        "calendar-weather",
      ],
    ],
    [
      "analysis",
      ["ui/analysis-graphics", "ui/analysis-renderer", "ui/analysis"],
    ],
    ["year", ["year-view", "ui/year-renderer"]],
  ]) {
    const runtime = minify(
      modules
        .map((module) =>
          fs.readFileSync(path.join(root, "assets/js", module + ".js"), "utf8"),
        )
        .join("\n;\n"),
      { compress: true, mangle: true, format: { comments: false } },
    );
    write(
      "assets/js/ui/" + name + "-runtime.min.js",
      "// Generated by scripts/site/prepare-assets.cjs; edit the source modules.\n" +
        runtime.code +
        "\n",
    );
  }
  const secondary = minify(
    [
      "controllers/settings",
      "controllers/personal-settings",
      "controllers/imports",
      "games/ui",
      "music-i18n",
      "reader-i18n",
    ]
      .map((name) =>
        fs.readFileSync(path.join(root, "assets/js", name + ".js"), "utf8"),
      )
      .join("\n;\n"),
    { compress: true, mangle: true, format: { comments: false } },
  );
  write(
    "assets/js/ui/secondary-runtime.min.js",
    "// Generated by scripts/site/prepare-assets.cjs; edit the source modules.\n" +
      secondary.code +
      "\n",
  );
  const mediaText = ["music", "reader"]
    .map((name) =>
      fs.readFileSync(
        path.join(root, "assets/js/" + name + "-i18n.js"),
        "utf8",
      ),
    )
    .join("\n");
  write(
    "assets/js/ui/media-text-runtime.min.js",
    minify(mediaText, { compress: true, mangle: true }).code + "\n",
  );
  // Preserve expressions and exported properties; only local names/format shrink.
  const agendaFeature = minify(
    [
      "agenda-schedule",
      "agenda-layout",
      "agenda-drag",
      "agenda-timeline-math",
      "agenda-timetable",
      "agenda-card-renderer",
      "agenda-chip-motion",
      "agenda-view-rules",
      "agenda-drawer",
      "agenda-month-mode",
      "agenda-editor",
      "agenda-memo",
      "agenda",
    ]
      .map((name) =>
        fs.readFileSync(path.join(root, "assets/js/ui", name + ".js"), "utf8"),
      )
      .join("\n;\n"),
    { compress: true, mangle: true, format: { comments: false } },
  );
  write("assets/js/ui/agenda-feature.min.js", agendaFeature.code + "\n");
  const agenda = minify(
    [
      "popover",
      "date-picker",
      "agenda-entry",
      "editor",
      "../services/backup-cache",
      "../services/runtime-folder-text",
      "../services/runtime-folder",
      "../services/auto-backup-folder",
      "../controllers/backup",
      "../controllers/navigation",
    ]
      .map((name) =>
        fs.readFileSync(path.join(root, "assets/js/ui", name + ".js"), "utf8"),
      )
      .join("\n;\n"),
    { compress: true, mangle: true, format: { comments: false } },
  );
  write(
    "assets/js/ui/agenda-runtime.min.js",
    "// Generated by scripts/site/prepare-assets.cjs; edit the UI source modules.\n" +
      agenda.code +
      "\n",
  );
  // Optional workspaces stay lazy, but their small modules share one request.
  // Keep dependency order and retry the whole unit if its download fails.
  for (const feature of ["music", "reader"]) {
    const modules = [
      `services/${feature}-storage`,
      `services/${feature}-library`,
      ...(feature === "reader" ? ["services/reader-adapters"] : []),
      `controllers/${feature}`,
      "ui/runtime-import",
      `ui/${feature}`,
    ];
    const runtime = minify(
      modules
        .map((name) =>
          fs.readFileSync(path.join(root, "assets/js", name + ".js"), "utf8"),
        )
        .join("\n;\n"),
      { compress: true, mangle: true, format: { comments: false } },
    );
    write(
      `assets/js/ui/${feature}-runtime.min.js`,
      "// Generated by scripts/site/prepare-assets.cjs; edit the source modules.\n" +
        runtime.code +
        "\n",
    );
  }
  const typingRuntime = minify(
    ["typing-engine", "../data/typing/catalog", "ui/typing"]
      .map((name) =>
        fs.readFileSync(path.join(root, "assets/js", name + ".js"), "utf8"),
      )
      .join("\n;\n"),
    { compress: true, mangle: true, format: { comments: false } },
  );
  write(
    "assets/js/ui/typing-runtime.min.js",
    "// Generated by scripts/site/prepare-assets.cjs.\n" +
      typingRuntime.code +
      "\n",
  );
  // Larger view definitions are staged after core services, before the app.
  const vocabularyRuntime = minify(
    ["services/vocabulary-local-dictionary", "ui/vocabulary"]
      .map((name) =>
        fs.readFileSync(path.join(root, "assets/js", name + ".js"), "utf8"),
      )
      .join("\n;\n"),
    { compress: true, mangle: true, format: { comments: false } },
  );
  write(
    "assets/js/ui/vocabulary-runtime.min.js",
    "// Generated by scripts/site/prepare-assets.cjs.\n" +
      vocabularyRuntime.code +
      "\n",
  );
  for (const [name, modules] of [
    [
      "date",
      [
        "../data/sources",
        "../data/lunar-months",
        "date-info",
        "../data/weather-cities",
        "weather-config",
        "weather",
        "weather-ui",
        "work-countdown",
        "payday",
        "animation-compat",
        "motion",
      ],
    ],
    ["games-panel", ["controllers/games"]],
    [
      "view",
      [
        "games/registry",
        "games/archive-adapters",
        "services/game-archive",
        "services/pocket-pet-status",
        "ui/media-text-runtime.min",
        "music",
        "reader",
        "typing",
        "vocabulary",
        "ui/countdown-focus",
        "ui/sidebar-apps",
        "date-info-ui",
        "summary-numbers",
        "ui/application-runtime.min",
        "ui/agenda-runtime.min",
      ],
    ],
    [
      "startup",
      [
        "services/resources",
        "app",
        "onboarding",
        "background",
        "notification-motion",
        "startup",
      ],
    ],
  ]) {
    const runtime = minify(
      modules
        .map((module) =>
          fs.readFileSync(path.join(root, "assets/js", module + ".js"), "utf8"),
        )
        .join("\n;\n"),
      { compress: true, mangle: true, format: { comments: false } },
    );
    write(
      "assets/js/ui/" + name + "-runtime.min.js",
      "// Generated by scripts/site/prepare-assets.cjs; edit the source modules.\n" +
        (name === "startup"
          ? `WorkTimeApp.data.deferredSiteStyles=${JSON.stringify(deferredSiteStyles)};\n`
          : "") +
        runtime.code +
        "\n",
    );
  }
  for (const [file, styles] of buildSiteStyles(root)) write(file, styles);
  const data = {};
  const context = vm.createContext({ WorkTimeApp: { data } });
  vm.runInContext(
    fs.readFileSync(path.join(root, "assets/data/klotski-names.js"), "utf8"),
    context,
  );
  const locales = ["zh-CN", "en", "zh-TW", "zh-HK", "ko", "ja"];
  for (const name of new Set([
    ...locales,
    ...locales.slice(1).map((id) => "content-" + id),
    "media",
    "oa",
    "additions",
    "offline-applications",
    "typing",
    "vocabulary",
    "table",
    ...gameLocaleSources,
  ]))
    vm.runInContext(
      fs.readFileSync(
        path.join(root, "assets/js/locales", name + ".js"),
        "utf8",
      ),
      context,
    );
  validateGameLocales(data.locales);
  const catalogKeys = Object.keys(data.locales["zh-CN"]);
  // Navigation, backup summaries and playback shortcuts are visible before their feature opens.
  const sharedLabels = new Set([
    "title",
    "name",
    "description",
    "subtitle",
    "tab",
    "start",
    "retry",
    "loading",
    "loadFailed",
    "close",
    "backupIncluded",
    "backupPreserved",
    "previous",
    "next",
    "play",
    "pause",
    "placeholderTitle",
    "placeholderMessage",
    "placeholderClose",
  ]);
  const gameLabels = new Set(
    declaredGames.flatMap(([, game]) => [
      game.nameKey,
      game.descriptionKey,
      ...(game.coreLocaleKeys ?? []),
    ]),
  );
  const gamePrefixes = declaredGames.flatMap(
    ([, game]) => game.coreLocalePrefixes ?? [],
  );
  function languageModule(key) {
    const parts = key.split(".");
    if (
      sharedLabels.has(parts.at(-1)) ||
      gameLabels.has(key) ||
      gamePrefixes.some((prefix) => key.startsWith(prefix))
    )
      return "core";
    if (parts[0] === "media" && ["reader", "music"].includes(parts[1]))
      return parts[1];
    if (["typing", "vocabulary"].includes(parts[0])) return parts[0];
    // Shared game-menu, archive and history labels stay in the shell.
    if (
      parts[0] === "games" &&
      parts.length >= 3 &&
      !["progress", "history", "archive", "menu"].includes(parts[1])
    )
      return "games";
    return "core";
  }
  const groups = Object.groupBy(catalogKeys, languageModule);
  const runtime = vm.createContext({ WorkTimeApp: { data: {} } });
  for (const id of locales) {
    const content =
      id === "en" ? data.contentEnglish : data.contentLocales?.[id] || {};
    // The base catalog is loaded before every optional locale. Reuse its key
    // order on disk, then reconstruct complete independent catalogs at runtime.
    assert.deepEqual(
      Object.keys(data.locales[id]).sort(),
      [...catalogKeys].sort(),
      "Runtime catalog keys: " + id,
    );
    const values = (keys) =>
      JSON.stringify(keys.map((key) => data.locales[id][key]));
    const catalog =
      id === "zh-CN"
        ? JSON.stringify(
            Object.fromEntries(
              groups.core.map((key) => [key, data.locales[id][key]]),
            ),
          )
        : `Object.fromEntries(WorkTimeApp.data.localeGroups.core.map((key,i)=>[key,values[i]]))`;
    const expression =
      id === "zh-CN" ? catalog : `(values=>${catalog})(${values(groups.core)})`;
    let source =
      '"use strict";\n// Generated by scripts/site/prepare-assets.cjs.\nWorkTimeApp.data.locales ||= {};\nWorkTimeApp.data.locales[' +
      JSON.stringify(id) +
      "] = " +
      expression +
      ";\nWorkTimeApp.data.contentLocales ||= {};\nWorkTimeApp.data.contentLocales[" +
      JSON.stringify(id) +
      "] = " +
      JSON.stringify(content) +
      ";\n" +
      (id === "en"
        ? "WorkTimeApp.data.contentEnglish = WorkTimeApp.data.contentLocales.en;\n"
        : "");
    if (id === "zh-CN") {
      source +=
        'WorkTimeApp.data.localeGroups={core:Object.keys(WorkTimeApp.data.locales["zh-CN"])};\n';
    }
    vm.runInContext(source, runtime);
    for (const [group, keys] of Object.entries(groups)) {
      if (group === "core") continue;
      const target = `WorkTimeApp.data.locales[${JSON.stringify(id)}]`;
      const groupName = JSON.stringify(group);
      const part =
        id === "zh-CN"
          ? `{const messages=${JSON.stringify(Object.fromEntries(keys.map((key) => [key, data.locales[id][key]])))};WorkTimeApp.data.localeGroups[${groupName}]=Object.keys(messages);Object.assign(${target},messages);}\n`
          : `{const values=${values(keys)};const keys=WorkTimeApp.data.localeGroups[${groupName}];const catalog=${target};keys.forEach((key,i)=>catalog[key]=values[i]);}\n`;
      write(`assets/js/locales/runtime/${group}/${id}.js`, part);
      vm.runInContext(part, runtime);
    }
    assert.deepEqual(
      Object.entries(runtime.WorkTimeApp.data.locales[id]).sort(),
      Object.entries(data.locales[id]).sort(),
      "Runtime catalog must preserve all translations: " + id,
    );
    write("assets/js/locales/runtime/" + id + ".js", source);
  }
  write(
    "offline-shell.js",
    require("../lib/offline-shell.cjs").offlineShell(root, { fileModules }),
  );
}
if (require.main === module) {
  const check = process.argv.includes("--check");
  (async () => {
    await require("../zoo-ranch/prepare-loot.cjs").prepareLoot(root, check);
    if (!check) {
      const atlases = await prepareAtlasFiles(root, topPetCatalog);
      await prepareCovers(root, topPetCatalog, atlases);
    }
    prepareAssets({ check });
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
module.exports = { prepareAssets };
