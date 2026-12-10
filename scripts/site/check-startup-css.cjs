"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  sourceCssBytes,
  startupCssCeilings,
} = require("../performance/performance-budgets.json");

function checkStartupCss(root) {
  const published = fs.existsSync(
    path.join(root, "workspace/.vite/manifest.json"),
  );
  function measure(page, startupStyles = []) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    const files = new Set(startupStyles);
    for (const [, href] of html.matchAll(
      /<link rel="stylesheet" href="([^"?#]+)(?:[?#][^"]*)?">/g,
    ))
      files.add(path.posix.join(path.posix.dirname(page), href));
    assert(files.size, `No startup CSS found in ${page}`);
    return [...files].reduce(
      (bytes, file) => bytes + fs.statSync(path.join(root, file)).size,
      0,
    );
  }
  // In a published file:// launch the entry links also style the classic
  // workspace. A source checkout loads its classic entry CSS in boot.js.
  const workspace = measure(
    "index.html",
    published ? [] : ["assets/js/ui/workspace-file.min.css"],
  );
  const converter = measure(
    "tools/convert-backup.html",
    published ? [] : ["assets/js/ui/converter-file.min.css"],
  );
  const ceiling = published ? sourceCssBytes : startupCssCeilings.fileWorkspace;
  assert(
    workspace <= ceiling,
    `Workspace startup CSS: ${workspace} B exceeds ${ceiling} B`,
  );
  assert(
    converter <= startupCssCeilings.converter,
    `Converter startup CSS: ${converter} B exceeds ${startupCssCeilings.converter} B`,
  );
  console.log(
    `Startup CSS · ${published ? "published" : "source file://"} workspace ${workspace}/${ceiling} B (target ${sourceCssBytes} B), converter ${converter}/${startupCssCeilings.converter} B.`,
  );
}

if (require.main === module)
  checkStartupCss(path.resolve(process.argv[2] || "_site"));
module.exports = { checkStartupCss };
