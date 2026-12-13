"use strict";
const fs = require("node:fs");
const path = require("node:path");
// The committed gzip bundles must match on Windows and Linux.
const { gzip } = require("pako");
const { games } = require("../lib/game-manifest.cjs");

// These classic scripts embed engine binaries for file://. HTTP and the
// service worker load the individual assets declared in the game packs.
const fileOnlyEngines = new Set([
  "assets/vendor/pikafish/engine.js",
  "assets/vendor/rapfi/offline.js",
  "assets/vendor/utttai/offline.js",
  "assets/vendor/misty-jungle/engine.js",
]);
for (const [, { engine }] of games) {
  if (engine?.bundle) fileOnlyEngines.add(engine.bundle.file);
  if (engine?.worker) fileOnlyEngines.add(engine.worker.file);
}

function prepareGameEngines(root, write) {
  const read = (file) => fs.readFileSync(path.join(root, file));
  const normalizedScript = (file) =>
    read(file).toString().replace(/\r\n/g, "\n");
  const assign = ({ file, property }, value) =>
    write(file, `WorkTimeApp.games.${property}=${JSON.stringify(value)};\n`);

  for (const [, { engine }] of games) {
    if (!engine) continue;
    const { assets, bundle, manifest, worker } = engine;
    if (manifest) assign(manifest, assets);
    if (worker) {
      // Classic workers on file: cannot import adjacent modules.
      assign(
        worker,
        [
          "globalThis.WorkTimeApp = { games: {} };",
          ...[...worker.imports, worker.entry].map(normalizedScript),
        ].join("\n"),
      );
    }
    assign(
      bundle,
      Object.fromEntries(
        Object.entries(assets).map(([name, file]) => {
          const script = /\.m?js$/.test(file);
          const value =
            bundle.encoding === "gzip"
              ? Buffer.from(
                  gzip(script ? normalizedScript(file) : read(file)),
                ).toString("base64")
              : read(file).toString(script ? "utf8" : "base64");
          return [name, value];
        }),
      ),
    );
  }
}

module.exports = { prepareGameEngines, fileOnlyEngines };
