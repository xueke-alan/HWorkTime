"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { version } = require("../../package.json");
const { bundleSite } = require("./bundle-site.cjs");
const { fileOnlyEngines } = require("./game-engines.cjs");
const {
  fileViewEntries,
  viteEntryAssets,
  viteEntryCss,
  modulePreloads,
} = require("../lib/vite-entry-css.cjs");
const { checkMotionPolicy } = require("./check-motion-policy.cjs");
const { checkStartupCss } = require("./check-startup-css.cjs");
const { checkStartupAssets } = require("./check-startup-assets.cjs");
const { versionSite } = require("./version-site.cjs");
const { publishVocabulary } = require("./publish-vocabulary.cjs");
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
  const includeMedia = pocketMediaFilter(root);
  const full = process.argv.includes("--full");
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
        if (!full && fileOnlyEngines.has(webPath)) return false;
        if (strips.has(webPath)) return false;
        if (relative === path.join("assets", "vendor", "top-pets"))
          return false;
        if (webPath === atlasDirectory) return false;
        if (packPath.test(webPath)) return webPath === topPetPack.file;
        return includeMedia(relative) || fs.lstatSync(file).isDirectory();
      },
    });
  }
  await publishVocabulary(root, site);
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
    fs.readFileSync(path.join(site, "workspace/.vite/manifest.json"), "utf8"),
  );
  const agendaModule = manifest["src/agenda/mount.ts"].file;
  const workspace = viteEntryAssets(manifest, "src/workspace-entry.ts");
  const converterEntry = viteEntryAssets(manifest, "src/converter/mount.ts");
  const styleLinks = (styles, prefix) =>
    styles
      .map((file) => `<link rel="stylesheet" href="${prefix}${file}">`)
      .join("\n");
  // The published file:// entry uses the classic JS loader. Give its lazy
  // features the CSS that Vite would otherwise load with their module imports.
  const featureStyles = fileViewEntries
    .map(([id, view]) => {
      const styles = viteEntryCss(manifest, view)
        .filter((file) => !workspace.styles.includes(file))
        .map((file) => `workspace/${file}`);
      return styles.length
        ? `<meta name="file-style-${id}" content="${styles.join(" ")}">`
        : "";
    })
    .join("");
  const entry = path.join(site, "index.html");
  fs.writeFileSync(
    entry,
    fs
      .readFileSync(entry, "utf8")
      .replace(
        "</title>",
        "</title>\n" + modulePreloads(workspace.modules, "workspace/"),
      )
      .replace(
        "</head>",
        `${styleLinks(workspace.styles, "workspace/")}${featureStyles}<meta name="resource-manifest" content="resource-manifest.json"><meta name="workspace-module" content="workspace/${manifest["src/workspace-entry.ts"].file}"><meta name="agenda-editor-module" content="workspace/${agendaModule}"></head>`,
      ),
  );
  const converter = path.join(site, "tools/convert-backup.html");
  fs.writeFileSync(
    converter,
    fs
      .readFileSync(converter, "utf8")
      .replace(
        "</title>",
        "</title>\n" + modulePreloads(converterEntry.modules, "../workspace/"),
      )
      .replace(
        "</head>",
        `${styleLinks(converterEntry.styles, "../workspace/")}<meta name="converter-module" content="../workspace/${manifest["src/converter/mount.ts"].file}"></head>`,
      ),
  );
  versionSite(site);
  checkStartupCss(site);
  checkStartupAssets(site);
  const {
    offlineShellData,
    serializeOfflineShell,
  } = require("../lib/offline-shell.cjs");
  const shell = offlineShellData(site, { published: true, version });
  const resources =
    await require("../lib/resource-manifest.cjs").resourceManifest(site, shell);
  let fileBytes = 0;
  for (const file of fileOnlyEngines) {
    if (Object.hasOwn(resources.resources, file))
      throw Error("Local engine referenced by an online package: " + file);
    const bytes = fs.statSync(path.join(root, file)).size;
    const output = fs.statSync(path.join(site, file), {
      throwIfNoEntry: false,
    });
    if (!bytes || (full ? output?.size !== bytes : output))
      throw Error("Unexpected local engine output: " + file);
    fileBytes += bytes;
  }
  console.log(
    `Local game engines: ${fileOnlyEngines.size} files, ${fileBytes} bytes ${full ? "included" : "excluded"}.`,
  );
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
  console.log(
    full ? "Prepared _site for local use." : "Prepared _site for GitHub Pages.",
  );
}
