"use strict";
const fs = require("node:fs");
const path = require("node:path");

// Every view that can request component styles through fileViewStyles().
const fileViewEntries = Object.entries({
  ...require("../../src/features/manifest.json"),
  settings: { view: "src/workspace/SettingsPane.tsx" },
  agenda: { view: "src/agenda/workspace-view.ts" },
  "agenda-editor": { view: "src/agenda/mount.ts" },
}).map(([id, { view }]) => [id, view]);

// Preserve Vite's dependency-first CSS order. Dynamic imports have their own
// loading policy and must stay out of both the initial styles and fetch hints.
function viteEntryAssets(manifest, entry) {
  const visited = new Set();
  const styles = new Set();
  const modules = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    const chunk = manifest[id];
    if (!chunk) throw Error("Missing Vite manifest entry: " + id);
    modules.add(chunk.file);
    for (const dependency of chunk.imports || []) visit(dependency);
    for (const style of chunk.css || []) styles.add(style);
  }
  visit(entry);
  return { styles: [...styles], modules: [...modules] };
}

function viteEntryCss(manifest, entry) {
  return viteEntryAssets(manifest, entry).styles;
}

function modulePreloads(modules, prefix) {
  // file:// uses classic chunks. Only create module links for the HTTP entry
  // and keep the exact hashed URL requested by the subsequent dynamic import.
  const urls = JSON.stringify(modules.map((file) => prefix + file)).replaceAll(
    "<",
    "\\u003c",
  );
  return `<script data-entry-preload>if(/^https?:$/.test(location.protocol))for(const href of ${urls}){const link=document.createElement("link");link.rel="modulepreload";link.href=href;document.head.append(link)}</script>\n`;
}

function readWorkspaceCss(workspace) {
  const read = (file) => fs.readFileSync(path.join(workspace, file), "utf8");
  return viteEntryCss(
    JSON.parse(read(".vite/manifest.json")),
    "src/workspace-entry.ts",
  )
    .map(read)
    .join("\n");
}

module.exports = {
  fileViewEntries,
  viteEntryAssets,
  viteEntryCss,
  modulePreloads,
  readWorkspaceCss,
};
