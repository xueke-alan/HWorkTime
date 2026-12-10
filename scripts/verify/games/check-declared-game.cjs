"use strict";
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const manifest = require("../../../src/games/manifest.json");

const [id, ...args] = process.argv.slice(2);
if (!id || !Object.hasOwn(manifest, id)) {
  console.error(
    `Usage: pnpm run check:game <${Object.keys(manifest).join(" | ")}> [--published]`,
  );
  process.exitCode = 1;
} else {
  const root = path.resolve(__dirname, "../../..");
  const result = spawnSync(
    process.execPath,
    [path.join(root, manifest[id].test), ...args],
    { cwd: root, stdio: "inherit" },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
