"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { directory } = require("./assets.cjs");

function prepareMedia(root, check) {
  const dir = path.join(root, directory);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(dir, "asset-list.json")),
  );
  const localMedia = process.env.HWORKTIME_POCKET_LOCAL_MEDIA === "1";
  let installed = 0;
  for (const [name, expected] of localMedia ? Object.entries(manifest) : []) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    const hash = crypto
      .createHash("sha1")
      .update("blob " + bytes.length + "\0")
      .update(bytes)
      .digest("hex");
    if (hash !== expected) throw Error("Tamaweb resource mismatch: " + name);
    installed++;
  }
  const total = Object.keys(manifest).length;
  const ready = localMedia && installed === total;
  if (installed && installed !== total)
    throw Error("Incomplete Tamaweb media: " + installed + "/" + total);
  const output = path.join(dir, "media.json");
  const content =
    JSON.stringify({
      ready,
      installed,
      total,
      menuIcons: ready && fs.existsSync(path.join(dir, "main-menu-icons.png")),
    }) + "\n";
  if (fs.existsSync(output) && fs.readFileSync(output, "utf8") === content)
    return;
  if (check) throw Error("Stale pocket companion media manifest");
  fs.writeFileSync(output, content);
}
module.exports = { prepareMedia };
