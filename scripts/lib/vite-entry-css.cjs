"use strict";
const fs = require("node:fs");
const path = require("node:path");

// Vite applies each chunk's static imports before its own stylesheet.
function viteEntryCss(manifest, entry) {
  const visited = new Set();
  const styles = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    const chunk = manifest[id];
    if (!chunk) throw Error("Missing Vite manifest entry: " + id);
    for (const dependency of chunk.imports || []) visit(dependency);
    for (const style of chunk.css || []) styles.add(style);
  }
  visit(entry);
  return [...styles];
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

module.exports = { viteEntryCss, readWorkspaceCss };
