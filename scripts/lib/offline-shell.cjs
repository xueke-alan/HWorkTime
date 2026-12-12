"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { localeAssets, offlineResources } = require("./offline-resources.cjs");
const { atlasFile } = require("../zoo-ranch/prepare-loot.cjs");
const { deferredSiteStyles } = require("./site-css.cjs");

const MAX_CORE_BYTES = 5 * 1024 * 1024;
const sha256 = (bytes) =>
  crypto.createHash("sha256").update(bytes).digest("hex");

/** Pair each deployable entry with the assets its current build actually requests. */
function offlineShellData(
  root,
  { published = false, version, fileModules } = {},
) {
  const bytes = new Map();
  function read(asset) {
    const file = path.resolve(root, asset);
    if (!file.startsWith(path.resolve(root) + path.sep))
      throw Error("Offline asset escapes site");
    if (!bytes.has(asset)) bytes.set(asset, fs.readFileSync(file));
    return bytes.get(asset);
  }
  function sourceBytes(file) {
    const source = read(file);
    return !published && /\.(?:js|css|html|json|webmanifest|svg)$/.test(file)
      ? Buffer.from(source.toString().replace(/\r\n?/g, "\n"))
      : source;
  }
  function versioned(file) {
    if (file.startsWith("assets/emoji-kitchen/")) return file;
    return published && /\.(?:css|js)$/.test(file)
      ? file + "?v=" + sha256(read(file)).slice(0, 16)
      : file;
  }
  const entries = new Set([
    "index.html",
    "manifest.webmanifest",
    "assets/icons/hworktime-wordmark.svg",
    atlasFile,
  ]);
  for (const page of ["index.html", "tools/convert-backup.html"]) {
    entries.add(page);
    for (const match of read(page)
      .toString()
      .matchAll(/\b(?:src|href)="([^"#]+)"/g)) {
      if (
        /^(?:\w+:|\/)/.test(match[1]) ||
        !/\.(?:js|css|svg|png|webmanifest)(?:\?|$)/.test(match[1])
      )
        continue;
      entries.add(path.posix.join(path.posix.dirname(page), match[1]));
    }
  }
  const modules = published
    ? JSON.parse(read("workspace/.vite/manifest.json"))
    : fileModules;
  const overtimeTemplate = "src/overtime/default-template.ts";
  // Vite can give the form's shared chunk a generated manifest key.
  const overtimeForm = published
    ? Object.keys(modules).find(
        (id) =>
          modules[id].isDynamicEntry &&
          modules[id].dynamicImports?.includes(overtimeTemplate),
      )
    : "src/overtime/Application.tsx";
  if (!overtimeForm) throw Error("Missing offline overtime form entry");
  function includeModules(target, roots) {
    const seen = new Set();
    function add(id) {
      if (seen.has(id)) return;
      const module = modules[id];
      if (!module) throw Error("Missing offline module: " + id);
      seen.add(id);
      const prefix = published ? "workspace/" : "";
      for (const file of [
        module.file,
        ...(module.css || []),
        ...(module.assets || []),
      ])
        target.add(prefix + file);
      for (const dependency of module.imports || []) add(dependency);
    }
    roots.forEach(add);
  }
  includeModules(entries, [
    ...(published
      ? ["src/workspace-entry.ts", "src/converter/mount.ts"]
      : ["src/file-workspace.ts"]),
    "src/agenda/mount.ts",
    "src/agenda/workspace-view.ts",
    "src/workspace/SettingsPane.tsx",
    "src/imports/ImportConfirmations.tsx",
    "src/components/modal-engine.ts",
    "src/components/button-popups.ts",
    "src/analysis/view.ts",
    "src/workspace/YearCalendar.tsx",
    "src/workspace/pixelpets/SummaryPet.tsx",
    "src/workspace/top-pets/RanchOverlay.tsx",
    "src/workspace/top-pets/TopPets.tsx",
    overtimeForm,
    overtimeTemplate,
    "src/overtime/template.ts",
  ]);
  for (const file of [
    ...(!published
      ? [
          "assets/js/ui/workspace-file.min.js",
          "assets/js/ui/workspace-file.min.css",
          "assets/js/ui/converter-file.min.js",
          "assets/js/ui/converter-file.min.css",
        ]
      : []),
    ...["core", "date", "view", "startup", "secondary", "analysis", "year"].map(
      (name) => "assets/js/ui/" + name + "-runtime.min.js",
    ),
    ...localeAssets(),
    "assets/vendor/lunar.min.js",
    "assets/data/international-festivals.js",
    "assets/data/festivals.js",
    ...deferredSiteStyles,
    "assets/js/ui/agenda-feature.min.js",
    "assets/js/ui/runtime-folder-change.js",
    "assets/js/services/runtime-repair.js",
    "assets/js/games/pocket-pet-rules.js",
    "assets/js/games/pocket-pet-media.js",
    "assets/vendor/pocket-companion/resources/data/CharacterDefinitions.js",
    "assets/vendor/pocket-companion/resources/data/GrowthChart.js",
    "assets/vendor/pocket-companion/src/OfflinePet.js",
  ])
    entries.add(versioned(file));

  function includeStyles(target) {
    for (const asset of target) {
      const file = asset.split("?")[0];
      if (!file.endsWith(".css")) continue;
      for (const match of read(file)
        .toString()
        .matchAll(/url\(\s*["']?([^\s)"']+)/g)) {
        if (/^(?:data:|https?:|\/|#)/.test(match[1])) continue;
        target.add(
          path.posix.normalize(
            path.posix.join(path.posix.dirname(file), match[1]),
          ),
        );
      }
    }
  }
  includeStyles(entries);
  const assets = [...entries].sort();
  const coreBytes = assets.reduce(
    (size, url) => size + sourceBytes(url.split("?")[0]).length,
    0,
  );
  if (coreBytes > MAX_CORE_BYTES)
    throw Error("Offline work shell exceeds 5 MiB: " + coreBytes);

  const resources = {};
  function resource(url) {
    const file = url.split("?")[0];
    const body = sourceBytes(file);
    resources[url] = {
      size: body.length,
      hash: sha256(body),
      ...(!published && /\.(?:js|css|html|json|webmanifest|svg)$/.test(file)
        ? { normalize: true }
        : {}),
    };
  }
  for (const asset of assets) resource(asset);
  const apps = offlineResources(root).map(
    ({ id, nameKey, development, views, assets }) => {
      const urls = new Set(assets.map(versioned));
      includeModules(urls, views);
      includeStyles(urls);
      const files = [...urls].filter((url) => !entries.has(url)).sort();
      for (const url of files) if (!resources[url]) resource(url);
      const identity = files
        .map((url) => url + ":" + resources[url].hash)
        .join("\n");
      return {
        id,
        nameKey,
        ...(development ? { development } : {}),
        cache: "worktime-app-" + id + "-" + sha256(identity).slice(0, 16),
        size: files.reduce((total, url) => total + resources[url].size, 0),
        files,
      };
    },
  );
  const models = Object.keys(resources).filter((url) =>
    /^assets\/vendor\/(?:.*\.(?:onnx(?:\.\d+)?|nnue)|aeroplane\/model\.js|rapfi\/[^/]+\.bin(?:\.lz4)?|scan\/scan_normal\.data|stockfish\/stockfish-19-lite-single\.wasm)(?:\?|$)/.test(
      url,
    ),
  );
  for (const name of ["PP-OCRv6_tiny_det.tar", "PP-OCRv6_tiny_rec.tar"]) {
    const url = "assets/vendor/overtime-ocr/" + name;
    resource(url);
    models.push(url);
  }
  const kitchen = require("./emoji-kitchen.cjs").edition(root);
  const files = [kitchen.base + "index.js", kitchen.base + "volumes.json"];
  for (const file of files) {
    const body = sourceBytes(file);
    resources[file] = { size: body.length, hash: sha256(body) };
  }
  const volumeBytes = JSON.parse(read(files[1])).reduce(
    (size, volume) => size + volume.size,
    0,
  );
  apps.push({
    id: "emoji-kitchen",
    nameKey: "offline.emojiKitchen",
    cache: "worktime-app-emoji-kitchen-" + kitchen.revision,
    size:
      volumeBytes +
      files.reduce((size, file) => size + resources[file].size, 0),
    files,
    base: kitchen.base,
    perVolume: kitchen.perVolume,
    count: kitchen.count,
  });
  const digest = sha256(
    [
      ...assets.map((asset) => asset + ":" + resources[asset].hash),
      sha256(sourceBytes("service-worker.js")),
      JSON.stringify(apps),
      JSON.stringify(models.map((url) => [url, resources[url].hash])),
    ].join("\n"),
  ).slice(0, 16);
  version ||= JSON.parse(read("package.json").toString()).version;
  return {
    cache: "worktime-shell-" + version + "-" + digest,
    version,
    assets,
    apps,
    resources,
    models,
  };
}

function serializeOfflineShell(data) {
  return (
    "// Generated by scripts/lib/offline-shell.cjs; do not edit.\nself.WORKTIME_SHELL = " +
    JSON.stringify(data) +
    ";\n"
  );
}

function offlineShell(root, options) {
  return serializeOfflineShell(offlineShellData(root, options));
}

module.exports = {
  offlineShell,
  offlineShellData,
  serializeOfflineShell,
  MAX_CORE_BYTES,
};
