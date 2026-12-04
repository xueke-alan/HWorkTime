"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  previewArchive,
  previousPreviewSite,
  livePreview,
} = require("../../site/live-preview.cjs");
const { createSiteStage, publishSite } = require("../../site/publish-site.cjs");

async function verify() {
  const { preview } = await import("vite");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hworktime-preview-"));
  const site = path.join(root, "_site");
  const workspace = path.join(site, "workspace");
  let server;
  const write = (directory, name, content) => {
    const file = path.join(directory, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  function rebuild(generation) {
    const stage = createSiteStage(root);
    write(stage, "index.html", `<title>build ${generation}</title>`);
    write(
      stage,
      ".worktime-installed-version",
      JSON.stringify({ version: `1.2.${generation}` }),
    );
    write(
      stage,
      `workspace/assets/style-${generation}.css`,
      `body{--build:${generation}}`,
    );
    write(
      stage,
      `workspace/assets/session-${generation}.js`,
      `export const build=${generation};`,
    );
    write(stage, "assets/js/games/chess.js", `// chess build ${generation}`);
    publishSite(root, stage);
  }
  async function start() {
    server = await preview({
      configFile: false,
      root,
      base: "/HWorkTime/",
      appType: "mpa",
      logLevel: "silent",
      build: { outDir: site },
      plugins: [livePreview()],
      preview: { host: "127.0.0.1", port: 0, strictPort: true, open: false },
    });
    const { port } = server.httpServer.address();
    return `http://127.0.0.1:${port}/HWorkTime/`;
  }
  const close = () =>
    new Promise((resolve, reject) =>
      server.httpServer.close((error) => (error ? reject(error) : resolve())),
    );
  try {
    fs.writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ version: "1.2.3" }),
    );
    rebuild(1);
    let base = await start();
    // Reproduce the screenshot's exact URL during preparation, including a
    // failed/incomplete staged build. The live directory must stay usable.
    const chess = base + "assets/js/games/chess.js?v=269006a2727182dd";
    const incomplete = createSiteStage(root);
    write(incomplete, "index.html", "incomplete build");
    const versionUrl = () => base + ".worktime-installed-version";
    fs.writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ version: "1.2.9" }),
    );
    assert.equal(await (await fetch(chess)).text(), "// chess build 1");
    assert.equal(await (await fetch(base)).text(), "<title>build 1</title>");
    assert.deepEqual(await (await fetch(versionUrl())).json(), {
      version: "1.2.1",
    });
    assert.throws(
      () => publishSite(root, path.join(root, "_site")),
      /Unexpected staging/,
    );
    assert.equal(await (await fetch(chess)).text(), "// chess build 1");
    // Hold the two-rename handoff open so requests actually hit its fallback.
    fs.renameSync(site, previousPreviewSite(root));
    const duringSwap = await fetch(chess);
    assert.equal(duringSwap.status, 200);
    assert.equal(await duringSwap.text(), "// chess build 1");
    assert.deepEqual(await (await fetch(versionUrl())).json(), {
      version: "1.2.1",
    });
    fs.renameSync(previousPreviewSite(root), site);
    for (const generation of [2, 3]) {
      rebuild(generation);
      assert.equal(
        await (await fetch(chess)).text(),
        `// chess build ${generation}`,
      );
      assert.equal(
        await (await fetch(base)).text(),
        `<title>build ${generation}</title>`,
      );
      assert.deepEqual(await (await fetch(versionUrl())).json(), {
        version: `1.2.${generation}`,
      });
      for (let previous = 1; previous <= generation; previous++) {
        for (const [file, type, content] of [
          [`style-${previous}.css`, "text/css", `body{--build:${previous}}`],
          [
            `session-${previous}.js`,
            "text/javascript",
            `export const build=${previous};`,
          ],
        ]) {
          const response = await fetch(
            base + "workspace/assets/" + file + "?v=old-page",
          );
          assert.equal(response.status, 200);
          assert.ok(response.headers.get("content-type").startsWith(type));
          assert.equal(await response.text(), content);
        }
      }
      assert.equal(
        fs.existsSync(path.join(workspace, "assets/style-1.css")),
        false,
        "Old resources stay outside the deployable site",
      );
    }
    assert.equal(
      fs.existsSync(path.join(previewArchive(root), "assets/style-1.css")),
      true,
    );
    await close();
    server = null;
    base = await start();
    assert.equal(
      (await fetch(base + "workspace/assets/session-1.js")).status,
      200,
      "Archive survives a preview restart",
    );
    const version = await fetch(versionUrl());
    assert.equal(version.status, 200);
    assert.equal(version.headers.get("cache-control"), "no-store");
    assert.deepEqual(await version.json(), { version: "1.2.3" });
    const worker = await fetch(base + "service-worker.js?v=old-page");
    assert.equal(worker.status, 200);
    assert.match(await worker.text(), /skipWaiting\(\)/);
    const head = await fetch(base + "workspace/assets/style-1.css", {
      method: "HEAD",
    });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    assert.equal(
      (await fetch(base + "workspace/assets/missing.css")).status,
      404,
      "Unknown files remain missing",
    );
    fs.writeFileSync(path.join(root, "private.js"), "private");
    const escape = await fetch(base + "workspace/%2e%2e%2f%2e%2e%2fprivate.js");
    assert.equal(
      escape.status,
      404,
      "Archive cannot serve paths outside its directory",
    );
    console.log(
      "Preview keeps chess.js available during staged builds and directory swaps, retains old lazy JS/CSS across rebuilds/restarts, serves fresh HTML/PWA versions, and confines paths.",
    );
  } finally {
    if (server) await close();
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith("hworktime-preview-"));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
