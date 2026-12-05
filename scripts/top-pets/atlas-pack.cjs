"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Zip = require("jszip");

const atlasDirectory = "assets/images/top-pets";
const catalogFile = "src/workspace/top-pets/sprite-catalog.json";
const packPath = /^assets\/images\/top-pets-[a-f0-9]{16}\.zip$/;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function atlasEntries(catalog) {
  return Object.values(catalog.pets).flatMap(({ variants }) =>
    Object.values(variants).map(({ url }) => {
      const [file, hash] = url.split("?v=");
      assert(file.startsWith(atlasDirectory + "/"), `Invalid atlas ${url}`);
      const name = file.slice(atlasDirectory.length + 1);
      assert.match(name, /^[a-z0-9-]+\/[a-z0-9-]+\.png$/);
      assert.match(hash, /^[a-f0-9]{16}$/);
      return { file, hash, name };
    }),
  );
}

async function writeAtlasPack(root, catalog, readAtlas) {
  const zip = new Zip();
  const entries = atlasEntries(catalog).sort((a, b) =>
    a.name.localeCompare(b.name, "en"),
  );
  for (const { name, file, hash } of entries) {
    const bytes = readAtlas(file);
    assert.equal(sha256(bytes).slice(0, 16), hash, file);
    zip.file(name, bytes, {
      date: new Date("1980-01-01T00:00:00Z"),
      createFolders: false,
    });
  }
  const bytes = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
    platform: "DOS",
  });
  const hash = sha256(bytes);
  const file = `${atlasDirectory}-${hash.slice(0, 16)}.zip`;
  const target = path.join(root, file);
  if (!fs.existsSync(target) || !fs.readFileSync(target).equals(bytes))
    fs.writeFileSync(target, bytes);

  const previous = catalog.pack?.file;
  fs.writeFileSync(
    path.join(root, catalogFile),
    JSON.stringify({ ...catalog, pack: { file, size: bytes.length, hash } }) +
      "\n",
  );
  if (previous && previous !== file && packPath.test(previous))
    fs.rmSync(path.join(root, previous), { force: true });
}

function readAtlasPack(root, catalog) {
  const { file, size, hash } = catalog.pack;
  assert.match(file, packPath);
  assert.equal(file, `${atlasDirectory}-${hash.slice(0, 16)}.zip`);
  const bytes = fs.readFileSync(path.join(root, file));
  assert.equal(bytes.length, size, file);
  assert.equal(sha256(bytes), hash, file);
  return bytes;
}

async function unpackAtlasPack(root, catalog) {
  const zip = await Zip.loadAsync(readAtlasPack(root, catalog));
  const entries = atlasEntries(catalog);
  assert.equal(Object.keys(zip.files).length, entries.length);
  const atlases = new Map();
  for (const { file, name, hash } of entries) {
    const entry = zip.file(name);
    assert.equal(entry?.unsafeOriginalName, name, `Invalid ZIP entry ${name}`);
    const bytes = await entry.async("nodebuffer");
    assert.equal(sha256(bytes).slice(0, 16), hash, file);
    assert(!atlases.has(file), `Duplicate atlas ${file}`);
    atlases.set(file, bytes);
  }
  return atlases;
}

async function prepareAtlasFiles(root, catalog) {
  const atlases = await unpackAtlasPack(root, catalog);
  for (const [file, bytes] of atlases) {
    const target = path.join(root, file);
    if (fs.existsSync(target) && fs.readFileSync(target).equals(bytes))
      continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
  return atlases;
}

module.exports = {
  atlasDirectory,
  packPath,
  writeAtlasPack,
  readAtlasPack,
  unpackAtlasPack,
  prepareAtlasFiles,
};
