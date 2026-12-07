"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const rows = require("../../src/games/zoo-ranch/loot-atlas.json");

const directory = "assets/images/zoo-ranch";
const atlasFile = `${directory}/loot-atlas.png`;
const strips = new Set(rows.map((name) => `${directory}/${name}.png`));

async function prepareLoot(root, check) {
  const canvas = createCanvas(64, 16 * rows.length);
  const context = canvas.getContext("2d");
  for (const [row, name] of rows.entries()) {
    const strip = await loadImage(path.join(root, directory, name + ".png"));
    assert(
      strip.width === 64 && strip.height === 16,
      `Invalid loot strip: ${name}`,
    );
    context.drawImage(strip, 0, row * 16);
  }
  const file = path.join(root, atlasFile);
  const data = canvas.toBuffer("image/png");
  if (fs.existsSync(file) && fs.readFileSync(file).equals(data)) return;
  assert(!check, `Stale ${atlasFile}`);
  fs.writeFileSync(file, data);
}

module.exports = { atlasFile, strips, prepareLoot };
