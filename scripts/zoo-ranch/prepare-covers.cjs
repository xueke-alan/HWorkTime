"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

const imageFile = "assets/images/zoo-ranch/catalog-covers.png";
const indexFile = "src/games/zoo-ranch/catalog-covers.json";
const growthFile = "src/workspace/top-pets/ranch-growth-profiles.json";
const cell = 48;
const columns = 12;
const artworkSize = 34;
const threeStageSpan = 26;
const defaultFrame = ["idle", 0];
const poses = {
  bat: ["fly-idle", 0],
  bear: ["roar", 8],
  cat: ["sit", 7],
  crow: ["caw", 4],
  dragonfly: ["fly-idle", 1],
  falcon: ["fall", 2],
  fox: ["idle", 5],
  frog: ["hop", 7],
  "baby-hedgehog": ["jump", 2],
  "baby-otter": ["sit", 0],
  lion: ["with_ball", 0],
  mouse: ["sniff", 6],
  parrot: ["gesture", 0],
  puppy: ["idle", 5],
  raccoon: ["sit", 7],
  tiger: ["sit", 1],
  turtle: ["run", 0],
  wolf: ["howl", 15],
};
// The raccoon's shorter sitting pose still uses its original growth schedule.
const growthStageOverrides = { raccoon: 3 };
const hash = (data) => createHash("sha256").update(data).digest("hex");

function sourceRevision(catalog) {
  return hash(
    JSON.stringify({
      catalog,
      poses,
      growthStageOverrides,
      defaultFrame,
      cell,
      columns,
      artworkSize,
      threeStageSpan,
    }),
  );
}

function coversCurrent(root, catalog) {
  try {
    const data = JSON.parse(
      fs.readFileSync(path.join(root, indexFile), "utf8"),
    );
    return (
      data.source === sourceRevision(catalog) &&
      data.hash === hash(fs.readFileSync(path.join(root, imageFile))) &&
      data.growthHash === hash(fs.readFileSync(path.join(root, growthFile)))
    );
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return false;
    throw error;
  }
}

function opaqueBounds(ctx, size) {
  const { data } = ctx.getImageData(0, 0, size, size);
  let left = size;
  let top = size;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (data[(y * size + x) * 4 + 3] <= 32) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  assert(right >= left, "Cover pose must contain an animal");
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

async function prepareCovers(root, catalog, atlases) {
  if (coversCurrent(root, catalog)) return;
  const variants = Object.entries(catalog.pets).flatMap(
    ([type, { variants }]) =>
      Object.entries(variants).map(([color, atlas]) => ({
        type,
        color,
        ...atlas,
      })),
  );
  const rows = Math.ceil(variants.length / columns);
  const sheet = createCanvas(columns * cell, rows * cell);
  const sheetContext = sheet.getContext("2d");
  sheetContext.imageSmoothingEnabled = false;
  const largestFrame = Math.max(...catalog.layouts.map(({ size }) => size));
  const frame = createCanvas(largestFrame, largestFrame);
  const frameContext = frame.getContext("2d");
  const cells = {};
  const growthProfiles = {};

  for (const [index, { type, color, url, layout }] of variants.entries()) {
    const { size, poses: layoutPoses, clips } = catalog.layouts[layout];
    const [pose, offset] = poses[type] ?? defaultFrame;
    const clip = clips[layoutPoses[pose] ?? pose];
    assert(
      clip && offset < clip.durations.length,
      `Invalid cover pose: ${type}/${color}`,
    );
    const sourceIndex = clip.first + offset;
    const atlas = await loadImage(atlases.get(url.split("?v=")[0]));
    frameContext.clearRect(0, 0, largestFrame, largestFrame);
    frameContext.drawImage(
      atlas,
      (sourceIndex % catalog.columns) * size,
      Math.floor(sourceIndex / catalog.columns) * size,
      size,
      size,
      0,
      0,
      size,
      size,
    );
    const { left, top, width, height } = opaqueBounds(frameContext, size);
    const span = Math.max(width, height);
    if (
      color ===
      (catalog.defaults[type] ?? Object.keys(catalog.pets[type].variants)[0])
    )
      growthProfiles[type] =
        growthStageOverrides[type] ?? (span >= threeStageSpan ? 3 : 2);
    const scale = Math.min(3, artworkSize / span);
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const x = (index % columns) * cell + Math.floor((cell - w) / 2);
    const y = Math.floor(index / columns) * cell + Math.floor((cell - h) / 2);
    sheetContext.drawImage(frame, left, top, width, height, x, y, w, h);
    cells[`${type}/${color}`] = index;
  }

  const image = sheet.toBuffer("image/png");
  const imagePath = path.join(root, imageFile);
  if (!fs.existsSync(imagePath) || !fs.readFileSync(imagePath).equals(image))
    fs.writeFileSync(imagePath, image);
  const growth = JSON.stringify(growthProfiles, null, 2) + "\n";
  fs.writeFileSync(path.join(root, growthFile), growth);
  const data = {
    source: sourceRevision(catalog),
    hash: hash(image),
    growthHash: hash(growth),
    columns,
    rows,
    cell,
    cells,
  };
  fs.writeFileSync(path.join(root, indexFile), JSON.stringify(data) + "\n");
}

module.exports = { coversCurrent, prepareCovers };
