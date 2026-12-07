"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { version } = require("../../package.json");
const { bundleSite } = require("./bundle-site.cjs");
const { checkMotionPolicy } = require("./check-motion-policy.cjs");
const { versionSite } = require("./version-site.cjs");
const {
  createSiteStage,
  discardSiteStage,
  publishSite,
} = require("./publish-site.cjs");
const { pocketMediaFilter } = require("../pocket-pet/assets.cjs");
const { bundlePocketStartup } = require("../pocket-pet/bundle-startup.cjs");
const { atlasDirectory, packPath } = require("../top-pets/atlas-pack.cjs");
const { strips } = require("../zoo-ranch/prepare-loot.cjs");
const {
  pack: topPetPack,
} = require("../../src/workspace/top-pets/sprite-catalog.json");
const root = path.resolve(__dirname, "../..");
const site = createSiteStage(root);
prepareSite(site).catch((error) => {
  try {
    discardSiteStage(root, site);
  } catch (cleanupError) {
    console.error("Could not remove the incomplete site build.", cleanupError);
  }
  throw error;
});

async function prepareSite(site) {
  const pocketPack =
    "assets/vendor/pocket-pet-media/pocket-pet-media-1.15.3.zip";
  if (
    !fs
      .statSync(path.join(root, pocketPack), { throwIfNoEntry: false })
      ?.isFile()
  )
    throw Error("Missing Pocket Companion release pack: " + pocketPack);
  const includeMedia = pocketMediaFilter(root);
  for (const entry of [
    "index.html",
    "manifest.webmanifest",
    "service-worker.js",
    "offline-shell.js",
    "assets",
    "licenses",
    "tools",
    "data",
  ]) {
    const source = path.join(root, entry);
    if (entry === "data" && !fs.existsSync(source)) continue;
    fs.cpSync(source, path.join(site, entry), {
      recursive: true,
      filter: (file) => {
        const relative = path.relative(root, file);
        const webPath = relative.split(path.sep).join("/");
        if (strips.has(webPath)) return false;
        if (relative === path.join("assets", "vendor", "top-pets"))
          return false;
        if (webPath === atlasDirectory) return false;
        if (packPath.test(webPath)) return webPath === topPetPack.file;
        return includeMedia(relative) || fs.lstatSync(file).isDirectory();
      },
    });
  }
  bundlePocketStartup(site);
  bundleSite(site);
  fs.cpSync(path.join(root, "dist/workspace"), path.join(site, "workspace"), {
    recursive: true,
  });
  // The PaddleOCR worker bundles ONNX Runtime 1.24.3 and loads these matching binaries on demand.
  const ocrRuntime = path.dirname(require.resolve("ocr-onnxruntime-web/wasm"));
  for (const file of [
    "ort-wasm-simd-threaded.jsep.mjs",
    "ort-wasm-simd-threaded.jsep.wasm",
  ])
    fs.copyFileSync(
      path.join(ocrRuntime, file),
      path.join(site, "assets/vendor/overtime-ocr", file),
    );
  const manifest = JSON.parse(
    fs.readFileSync(
      path.join(root, "dist/workspace/.vite/manifest.json"),
      "utf8",
    ),
  );
  const agendaModule = manifest["src/agenda/mount.ts"].file;
  const stylesheet = manifest["style.css"].file;
  const entry = path.join(site, "index.html");
  fs.writeFileSync(
    entry,
    fs
      .readFileSync(entry, "utf8")
      .replace(
        "</head>",
        `<link rel="stylesheet" href="workspace/${stylesheet}"><meta name="resource-manifest" content="resource-manifest.json"><meta name="workspace-module" content="workspace/${manifest["src/workspace-entry.ts"].file}"><meta name="agenda-editor-module" content="workspace/${agendaModule}"></head>`,
      ),
  );
  const converter = path.join(site, "tools/convert-backup.html");
  fs.writeFileSync(
    converter,
    fs
      .readFileSync(converter, "utf8")
      .replace(
        "</head>",
        `<link rel="stylesheet" href="../workspace/${stylesheet}"><meta name="converter-module" content="../workspace/${manifest["src/converter/mount.ts"].file}"></head>`,
      ),
  );
  versionSite(site);
  const {
    offlineShellData,
    serializeOfflineShell,
  } = require("../lib/offline-shell.cjs");
  const shell = offlineShellData(site, { published: true, version });
  const resources =
    await require("../lib/resource-manifest.cjs").resourceManifest(site, shell);
  fs.writeFileSync(
    path.join(site, "offline-shell.js"),
    serializeOfflineShell(shell),
  );
  const resourceJson = JSON.stringify(resources);
  fs.writeFileSync(
    path.join(site, "resource-manifest.json"),
    resourceJson + "\n",
  );
  fs.writeFileSync(
    path.join(site, "resource-manifest.js"),
    "self.WORKTIME_RESOURCES = " + resourceJson + ";\n",
  );
  fs.writeFileSync(
    path.join(site, ".worktime-installed-version"),
    JSON.stringify({ version }) + "\n",
  );
  fs.writeFileSync(path.join(site, ".nojekyll"), "");
  checkMotionPolicy(site);
  publishSite(root, site);
  console.log("Prepared _site for GitHub Pages.");
}
