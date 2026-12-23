"use strict";
// Bundle only the published copy; index.html remains usable directly offline.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { minify_sync: minify } = require("terser");

function assignVersions(versions) {
  const directories = Object.create(null);
  for (const [file, version] of Object.entries(versions)) {
    const offset = file.lastIndexOf("/") + 1;
    const prefix = file.slice(0, offset);
    const files = (directories[prefix] ??= Object.create(null));
    files[file.slice(offset)] = version;
  }
  return (
    "for(const [prefix,files] of Object.entries(" +
    JSON.stringify(directories) +
    "))for(const [file,version] of Object.entries(files))" +
    "WorkTimeApp.data.assetVersions[prefix+file]=version;\n"
  );
}

function bundleSite(root) {
  const entry = path.join(root, "index.html");
  let html = fs.readFileSync(entry, "utf8");
  const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)];
  const scripts = [
    ...html.matchAll(/<script (defer )?src="([^"]+)"><\/script>/g),
  ];
  const read = (asset) => {
    const file = path.resolve(root, asset);
    if (!file.startsWith(path.resolve(root) + path.sep))
      throw Error("Asset escapes site directory");
    return fs.readFileSync(file, "utf8");
  };
  // Dynamic resources need the same content-addressed cache invalidation as HTML dependencies.
  function dynamicFiles(directory) {
    return fs
      .readdirSync(path.join(root, directory), { withFileTypes: true })
      .flatMap((entry) => {
        const asset = directory + "/" + entry.name;
        return entry.isDirectory()
          ? dynamicFiles(asset)
          : /\.(js|css)$/.test(asset)
            ? [asset]
            : [];
      });
  }
  const assetVersions = Object.fromEntries(
    [
      "assets/js/locales/runtime",
      "assets/js/ui/file-chunks",
      "assets/js/games",
      "assets/css",
      "assets/data",
      "assets/vendor/pocket-companion",
      "assets/vendor/reader",
      "assets/vendor/rive-trophy",
      "assets/vendor/pikafish",
      "assets/vendor/chess",
      "assets/vendor/planck",
      "assets/vendor/stockfish",
      "assets/vendor/scan",
      "assets/vendor/misty-jungle",
      "assets/vendor/utttai",
      "assets/vendor/aeroplane",
      "assets/vendor/rummikub",
      "assets/vendor/onnxruntime",
      "assets/vendor/katago",
      "assets/vendor/rapfi",
      "assets/vendor/vocabulary",
    ]
      .flatMap(dynamicFiles)
      .concat([
        "assets/vendor/lunar.min.js",
        "assets/js/ui/core-runtime.min.js",
        "assets/js/ui/date-runtime.min.js",
        "assets/js/ui/view-runtime.min.js",
        "assets/js/ui/agenda-feature.min.js",
        "assets/js/ui/analysis-runtime.min.js",
        "assets/js/ui/year-runtime.min.js",
        "assets/js/ui/games-panel-runtime.min.js",
        "assets/js/ui/startup-runtime.min.js",
        "assets/js/ui/secondary-runtime.min.js",
        "assets/js/auto-backup-folder.js",
        "assets/js/services/music-library.js",
        "assets/js/services/music-storage.js",
        "assets/js/controllers/music.js",
        "assets/js/controllers/workspace-expansion.js",
        "assets/js/ui/music.js",
        "assets/js/ui/music-runtime.min.js",
        "assets/js/ui/typing-runtime.min.js",
        "assets/js/ui/vocabulary-runtime.min.js",
        "assets/js/vocabulary-engine.js",
        "assets/js/services/reader-storage.js",
        "assets/js/services/reader-library.js",
        "assets/js/services/reader-adapters.js",
        "assets/js/controllers/reader.js",
        "assets/js/ui/reader.js",
        "assets/js/ui/reader-runtime.min.js",
        "assets/js/services/runtime-import.js",
        "assets/js/services/game-prefetch.js",
        "assets/js/services/game-online-session.js",
        "assets/js/services/rummikub-history.js",
        "assets/js/services/shared-folder-transport.js",
        "assets/js/services/runtime-migration.js",
        "assets/js/services/runtime-repair.js",
        "assets/js/ui/runtime-folder-change.js",
      ])
      .map((asset) => [
        asset,
        crypto
          .createHash("sha256")
          .update(read(asset))
          .digest("hex")
          .slice(0, 16),
      ]),
  );
  // The converter has no site.js. It only needs hashes for locale catalogs.
  const earlyVersions = Object.fromEntries(
    Object.entries(assetVersions).filter(([asset]) =>
      asset.startsWith("assets/js/locales/runtime/"),
    ),
  );
  function classicSource(files, versions = null) {
    return files
      .map(
        (file) =>
          "/* " +
          file +
          " */\n" +
          read(file) +
          (file === "assets/js/namespace.js"
            ? "\n;WorkTimeApp.data.assetVersions = {};\n" +
              (versions ? assignVersions(versions) : "")
            : ""),
      )
      .join("\n;\n");
  }
  function writeScript(asset, source) {
    const { code } = minify(source, {
      ecma: 2022,
      compress: { passes: 2 },
      format: { comments: "some" },
    });
    fs.writeFileSync(path.join(root, asset), code + "\n");
  }
  const versions = Object.fromEntries(
    Array.from({ length: 12 }, (_, index) => {
      const month = String(index + 1).padStart(2, "0");
      const hash = crypto
        .createHash("sha256")
        .update(read("assets/data/history/" + month + ".js"))
        .digest("hex")
        .slice(0, 16);
      return [month, hash];
    }),
  );
  for (const language of ["en", "zh-TW", "zh-HK"])
    versions[language] = Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => {
        const month = String(index + 1).padStart(2, "0");
        return [
          month,
          crypto
            .createHash("sha256")
            .update(
              read("assets/data/history/" + language + "/" + month + ".js"),
            )
            .digest("hex")
            .slice(0, 16),
        ];
      }),
    );
  // Keep CSS in the same directory so relative image URLs retain their meaning.
  fs.writeFileSync(
    path.join(root, "assets/css/site.css"),
    styles.map((match) => read(match[1])).join("\n"),
  );
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (tag) =>
    tag === styles[0][0]
      ? '<link rel="stylesheet" href="assets/css/site.css">'
      : "",
  );
  for (const deferred of [false, true]) {
    const group = scripts.filter((match) => Boolean(match[1]) === deferred);
    const asset = deferred ? "assets/js/site.js" : "assets/js/site-theme.js";
    const source = classicSource(group.map((match) => match[2]));
    const bundle =
      (deferred
        ? '"use strict";\n' +
          assignVersions(assetVersions) +
          "WorkTimeApp.data.historyVersions = " +
          JSON.stringify(versions) +
          ";\n"
        : "") + source;
    writeScript(asset, bundle);
    for (const [index, match] of group.entries())
      html = html.replace(
        match[0],
        index === 0
          ? "<script " +
              (deferred ? "defer " : "") +
              'src="' +
              asset +
              '"></script>'
          : "",
      );
  }
  // Download independent stages in parallel; boot.js still executes them in order.
  // Low priority lets the render-blocking stylesheet and theme finish first.
  const preloads = ["core", "date", "view", "startup"].map(
    (stage) =>
      '<link rel="preload" as="script" href="assets/js/ui/' +
      stage +
      '-runtime.min.js" fetchpriority="low">',
  );
  html = html.replace(
    '<script defer src="assets/js/site.js"></script>',
    preloads.join("\n") + '\n<script defer src="assets/js/site.js"></script>',
  );
  fs.writeFileSync(entry, html);
  // The converter used to download the separate domain sources before doing
  // any work. Keep their order and global bindings in a single deferred entry.
  // The script loader derives the site root from the /assets/js/ segment.
  const converter = path.join(root, "tools/convert-backup.html");
  const page = fs.readFileSync(converter, "utf8");
  const deferredScripts = /<script defer src="([^"]+)"><\/script>/g;
  const converterFiles = [...page.matchAll(deferredScripts)].map((match) =>
    path.posix.join("tools", match[1]),
  );
  if (
    converterFiles[0] !== "assets/js/namespace.js" ||
    converterFiles.at(-1) !== "tools/convert-backup.js"
  )
    throw Error("Unexpected converter bootstrap order");
  writeScript(
    "assets/js/backup-converter.js",
    classicSource(converterFiles, earlyVersions),
  );
  fs.writeFileSync(
    converter,
    page.replace(deferredScripts, (_, src) =>
      src === "convert-backup.js"
        ? '<script defer src="../assets/js/backup-converter.js"></script>'
        : "",
    ),
  );
  console.log(
    `Bundled ${styles.length} styles and ${scripts.length + converterFiles.length} scripts into 4 entry bundles.`,
  );
}
if (require.main === module)
  bundleSite(path.resolve(process.argv[2] || "_site"));
module.exports = { bundleSite };
