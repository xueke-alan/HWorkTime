"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { localeAssets, offlineResources } = require("./offline-resources.cjs");

const MAX_CORE_BYTES = 5 * 1024 * 1024;
const sha256 = (bytes) =>
  crypto.createHash("sha256").update(bytes).digest("hex");

/** Pair each deployable entry with the assets its current build actually requests. */
function offlineShell(root, { published = false, version, fileModules } = {}) {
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
      ? ["src/workspace-entry.ts", "src/converter/mount.ts", "style.css"]
      : ["src/file-workspace.ts"]),
    "src/agenda/mount.ts",
    "src/imports/ImportConfirmations.tsx",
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
    ...["core", "date", "view", "startup", "secondary"].map(
      (name) => "assets/js/ui/" + name + "-runtime.min.js",
    ),
    ...localeAssets(),
    "assets/vendor/lunar.min.js",
    "assets/data/international-festivals.js",
    "assets/data/festivals.js",
    "assets/css/analysis.css",
    "assets/css/agenda-details.css",
    "assets/js/ui/agenda-feature.min.js",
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
  const apps = offlineResources(root).map(
    ({ id, nameKey, development, views, assets }) => {
      const urls = new Set(assets.map(versioned));
      includeModules(urls, views);
      includeStyles(urls);
      const files = [...urls].filter((url) => !entries.has(url)).sort();
      for (const url of files) {
        const file = url.split("?")[0];
        const body = sourceBytes(file);
        resources[url] ||= {
          size: body.length,
          hash: sha256(body),
          ...(!published && /\.(?:js|css|html|json|webmanifest|svg)$/.test(file)
            ? { normalize: true }
            : {}),
        };
      }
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
      ...assets.map(
        (asset) => asset + ":" + sha256(sourceBytes(asset.split("?")[0])),
      ),
      sha256(sourceBytes("service-worker.js")),
      JSON.stringify(apps),
    ].join("\n"),
  ).slice(0, 16);
  version ||= JSON.parse(read("package.json").toString()).version;
  return (
    "// Generated by scripts/lib/offline-shell.cjs; do not edit.\nself.WORKTIME_SHELL = " +
    JSON.stringify({
      cache: "worktime-shell-" + version + "-" + digest,
      assets,
      apps,
      resources,
    }) +
    ";\n"
  );
}
module.exports = { offlineShell, MAX_CORE_BYTES };
