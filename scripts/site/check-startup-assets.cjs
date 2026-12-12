"use strict";
// Deterministic byte counts for the published document and its startup graph.
// Deliberately excludes fonts, images and optional feature requests.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { gzipSync } = require("node:zlib");
const { JSDOM } = require("jsdom");
const {
  startupGraph,
  sourceJavaScriptBytes,
  blockingJavaScriptBytes,
} = require("../performance/performance-budgets.json");

// Register factories without executing application code. Deferred scripts may
// reference an export bundled with the entry, but never a missing script or
// a dependency cycle (the classic loader waits for each dependency).
function fileWorkspaceBytes(root, read) {
  const base = "assets/js/ui/";
  const loader = read(base + "workspace-file.min.js");
  const entry = loader
    .toString()
    .match(/loadFileWorkspace\s*=.*?\.load\("([a-f0-9]+)"\)/)?.[1];
  assert(entry, "Missing file workspace entry");
  const modules = new Map();
  const directory = base + "file-chunks/";
  const context = vm.createContext({
    WorkTimeApp: {
      ui: {
        fileChunks: {
          define(id, deps, factory) {
            assert(!modules.has(id), "Duplicate classic module: " + id);
            assert.equal(typeof factory, "function");
            modules.set(id, Object.values(deps));
          },
        },
      },
    },
  });
  let bytes = loader.length;
  for (const file of fs.readdirSync(path.join(root, directory))) {
    if (!file.endsWith(".js")) continue;
    const chunk = read(directory + file);
    vm.runInContext(chunk.toString(), context, { filename: file });
    assert(
      modules.has(path.basename(file, ".js")),
      "Unregistered file: " + file,
    );
    if (file === entry + ".js") bytes += chunk.length;
  }
  assert.deepEqual(
    modules.get(entry),
    [],
    "One local script must serve all startup dependencies",
  );
  const visited = new Set(),
    visiting = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    assert(modules.has(id), "Missing classic dependency: " + id);
    assert(!visiting.has(id), "Cyclic classic dependency: " + id);
    visiting.add(id);
    for (const dependency of modules.get(id)) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of modules.keys()) visit(id);
  return bytes;
}

function hints(script, protocol) {
  const urls = [];
  vm.runInNewContext(script, {
    location: { protocol },
    document: {
      createElement(tag) {
        assert.equal(tag, "link");
        return {};
      },
      head: {
        append(link) {
          assert.equal(link.rel, "modulepreload");
          urls.push(link.href);
        },
      },
    },
  });
  return urls;
}

function checkStartupAssets(root) {
  const read = (name) => fs.readFileSync(path.join(root, name));
  const manifest = JSON.parse(read("workspace/.vite/manifest.json"));
  function check(page, entry, name) {
    const directory = path.posix.dirname(page);
    const { window } = new JSDOM(read(page).toString());
    const { document } = window;
    const preload = document.querySelector("head script[data-entry-preload]");
    assert(
      preload && document.querySelector("script") === preload,
      page + " early entry hints",
    );
    const prefix = path.posix.relative(directory, "workspace") + "/";
    const modules = new Set();
    function visit(key) {
      const chunk = manifest[key];
      const url = prefix + chunk.file;
      if (modules.has(url)) return;
      modules.add(url);
      for (const dependency of chunk.imports || []) visit(dependency);
    }
    visit(entry);
    assert.equal(
      document.querySelector(`meta[name="${name}-module"]`).content,
      prefix + manifest[entry].file,
    );
    for (const protocol of ["http:", "https:"])
      assert.deepEqual(
        hints(preload.textContent, protocol).sort(),
        [...modules].sort(),
        page + " preloads exactly its static dependencies",
      );
    assert.deepEqual(
      hints(preload.textContent, "file:"),
      [],
      "Local files use classic chunks",
    );
    const files = new Set([page]);
    const urls = [
      ...modules,
      ...Array.from(
        document.querySelectorAll(
          'script[src],link[rel="stylesheet"],link[rel="preload"][as="script"]',
        ),
        (tag) => tag.getAttribute("src") || tag.getAttribute("href"),
      ),
    ];
    for (const url of urls) {
      const file = path.posix.join(directory, url.split(/[?#]/)[0]);
      assert(!file.startsWith("../") && !path.isAbsolute(file), file);
      assert(!files.has(file), "Duplicate startup URL for " + file);
      files.add(file);
    }
    let blocking = 0;
    for (const tag of document.querySelectorAll(
      'script[src]:not([defer]):not([async]):not([type="module"])',
    ))
      blocking += read(
        path.posix.join(directory, tag.getAttribute("src").split(/[?#]/)[0]),
      ).length;
    assert(
      blocking <= blockingJavaScriptBytes,
      page + " blocking JS: " + blocking,
    );
    window.close();
    const totals = { files: files.size, bytes: 0, gzip: 0, blocking };
    let javascript = 0;
    for (const file of files) {
      const bytes = read(file);
      if (file.endsWith(".js")) javascript += bytes.length;
      totals.bytes += bytes.length;
      totals.gzip += gzipSync(bytes, { level: 9 }).length;
    }
    for (const [metric, actual] of Object.entries(totals)) {
      const limit = startupGraph[name][metric];
      assert(
        actual <= limit,
        `${page} startup ${metric}: ${actual} exceeds ${limit}`,
      );
    }
    const moduleBytes = [...modules].reduce(
      (sum, url) => sum + read(path.posix.join(directory, url)).length,
      0,
    );
    const local =
      javascript -
      moduleBytes +
      (name === "workspace"
        ? fileWorkspaceBytes(root, read)
        : read("assets/js/ui/converter-file.min.js").length);
    for (const [protocol, size] of [
      ["http", javascript],
      ["file", local],
    ])
      assert(
        size <= sourceJavaScriptBytes,
        `${page} ${protocol} JS: ${size} exceeds ${sourceJavaScriptBytes}`,
      );
    console.log(
      `Startup · ${name} · ${files.size} files · ${totals.bytes} B · gzip ${totals.gzip} B · JS ${javascript} B · file:// JS ${local} B · blocking JS ${blocking} B`,
    );
    return totals;
  }
  return {
    workspace: check("index.html", "src/workspace-entry.ts", "workspace"),
    converter: check(
      "tools/convert-backup.html",
      "src/converter/mount.ts",
      "converter",
    ),
  };
}

if (require.main === module)
  checkStartupAssets(path.resolve(process.argv[2] || "_site"));
module.exports = { checkStartupAssets };
