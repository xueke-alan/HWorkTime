"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { bundleSite } = require("./bundle-site.cjs");
const { checkMotionPolicy } = require("./check-motion-policy.cjs");
const { versionSite } = require("./version-site.cjs");
const root = path.resolve(__dirname, "../..");
const site = path.join(root, "_site");
// Only this fixed generated directory may be replaced.
fs.rmSync(site, { recursive: true, force: true });
fs.mkdirSync(site);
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
  fs.cpSync(source, path.join(site, entry), { recursive: true });
}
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
      `<link rel="stylesheet" href="workspace/${stylesheet}"><meta name="workspace-module" content="workspace/${manifest["src/workspace-entry.ts"].file}"><meta name="agenda-editor-module" content="workspace/${agendaModule}"></head>`,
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
fs.writeFileSync(
  path.join(site, "offline-shell.js"),
  require("../lib/offline-shell.cjs").offlineShell(site, {
    published: true,
    version: require("../../package.json").version,
  }),
);
fs.writeFileSync(path.join(site, ".nojekyll"), "");
checkMotionPolicy(site);
console.log("Prepared _site for GitHub Pages.");
