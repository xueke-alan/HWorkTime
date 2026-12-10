"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Zip = require("jszip");

async function publishVocabulary(root, site) {
  const archive = await Zip.loadAsync(
    fs.readFileSync(
      path.join(root, "scripts/vocabulary/HWorkTime-Vocabulary-Data.zip"),
    ),
  );
  const prefix = "HWorkTime-LocalDictionary/";
  async function read(file) {
    const name = prefix + file;
    const entry = archive.file(name);
    assert.equal(entry?.unsafeOriginalName, name, name);
    return entry.async("nodebuffer");
  }
  const manifest = await read("manifest.json");
  const { format, generation, cards, checksums } = JSON.parse(manifest);
  assert.equal(format, 2);
  assert.match(generation, /^[a-f0-9]{64}$/);
  const dictionary = path.join(site, "assets/data/vocabulary/dictionary");
  const directory = path.join(dictionary, generation);
  fs.mkdirSync(directory, { recursive: true });

  const catalog = fs.readFileSync(
    path.join(root, "assets/data/vocabulary/catalog.js"),
    "utf8",
  );
  const entries = JSON.parse(
    catalog
      .slice(catalog.indexOf("=") + 1)
      .trim()
      .replace(/;$/, ""),
  ).entries;
  const words = new Map(entries.map(({ id, word }) => [id, word]));
  assert.equal(
    words.size,
    cards,
    "The release dictionary must match the catalog",
  );
  for (const [shard, checksum] of Object.entries(checksums)) {
    assert.match(shard, /^[a-f0-9]{2}$/);
    const name = shard + ".json";
    const data = await read(generation + "/" + name);
    assert.equal(
      createHash("sha256").update(data).digest("hex"),
      checksum,
      name,
    );
    for (const [id, row] of Object.entries(JSON.parse(data))) {
      assert(words.has(id) && row.id === id && row.word === words.get(id), id);
      words.delete(id);
    }
    fs.writeFileSync(path.join(directory, name), data);
  }
  assert.equal(words.size, 0, "Missing cards in the release dictionary");
  fs.writeFileSync(path.join(dictionary, "manifest.json"), manifest);
}

module.exports = { publishVocabulary };
