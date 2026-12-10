"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const Zip = require("jszip");
const { directory } = require("./assets.cjs");
const games = require("../../src/games/manifest.json");
const root = path.resolve(__dirname, "../..");

async function main() {
  const media = path.join(root, directory);
  const manifest = JSON.parse(
    await fs.readFile(path.join(media, "asset-list.json"), "utf8"),
  );
  const archive = new Zip();
  let count = 0;
  for (const [name, expected] of Object.entries(manifest)) {
    if (!name.startsWith("resources/")) continue;
    const bytes = await fs.readFile(path.join(media, name));
    const actual = createHash("sha1")
      .update("blob " + bytes.length + "\0")
      .update(bytes)
      .digest("hex");
    if (actual !== expected) throw Error("Tamaweb resource mismatch: " + name);
    archive.file(name, bytes, {
      createFolders: false,
      date: new Date("2020-01-01T00:00:00Z"),
    });
    count++;
  }
  const bytes = await archive.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  const output = path.join(
    root,
    ".cache",
    path.basename(games["game-pocket-pet"].publishedArchive.file),
  );
  const temporary = output + "." + randomUUID() + ".tmp";
  await fs.mkdir(path.dirname(output), { recursive: true });
  try {
    await fs.writeFile(temporary, bytes, { flag: "wx" });
    await fs.rename(temporary, output);
  } finally {
    await fs.rm(temporary, { force: true });
  }
  console.log(output + " (" + count + " files, " + bytes.length + " bytes)");
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
