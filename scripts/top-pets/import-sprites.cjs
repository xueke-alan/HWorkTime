"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const { Converter } = require("opencc-js");
const { packs, colors, creativeColors } = require("./sources.cjs");
const {
  atlasDirectory: assetPath,
  writeAtlasPack,
} = require("./atlas-pack.cjs");

const root = path.resolve(__dirname, "../..");
const previousCatalog = require("../../src/workspace/top-pets/sprite-catalog.json");
const columns = 8;
const regularColorsPerPet = 8;
const creativeColorsPerPet = 4;
const expectedCount =
  (regularColorsPerPet + creativeColorsPerPet) * Object.keys(packs).length;
const traditional = Converter({ from: "cn", to: "twp" });
const cantonese = Converter({ from: "cn", to: "hk" });
const goatActions = {
  趴卧: "lie-down",
  起身: "get-up",
  待机: "idle",
  奔跑: "run",
  突进: "dash",
  跳跃: "jump",
  蹲伏: "crouch",
};

function labels(en, zh, ja, ko) {
  return {
    en,
    "zh-cn": zh,
    "zh-tw": traditional(zh),
    "zh-hk": cantonese(zh),
    ja,
    ko,
  };
}

function csvFields(line) {
  return Array.from(
    line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))/g),
    ([, quoted, plain]) => plain ?? quoted.replaceAll('""', '"'),
  );
}

function cells(file, width, height) {
  const [header, ...rows] = fs
    .readFileSync(file, "utf8")
    .trimEnd()
    .split(/\r?\n/);
  const fields = csvFields(header.replace(/^\uFEFF/, ""));
  const indices = [
    "动作目录",
    "帧号",
    "X_px",
    "Y_px",
    "宽_px",
    "高_px",
    "源视频时长_ms",
  ].map((field) => {
    const index = fields.indexOf(field);
    assert(index >= 0, `Missing field ${field} in ${file}`);
    return index;
  });
  const actions = new Map();
  for (const row of rows) {
    const values = csvFields(row);
    const [group, frame, ...measurements] = indices.map(
      (index) => values[index],
    );
    const [x, y, w, h, ms] = measurements.map(Number);
    const name = group.replace(/^\d+_/, "");
    const action = goatActions[name] ?? name;
    assert(
      [x, y, w, h].every(Number.isInteger) &&
        x >= 0 &&
        y >= 0 &&
        w > 0 &&
        h > 0 &&
        x + w <= width &&
        y + h <= height &&
        ms > 0,
      `${file} ${group} ${frame}`,
    );
    if (!actions.has(action)) actions.set(action, []);
    const frames = actions.get(action);
    assert.equal(
      Number(frame),
      frames.length + 1,
      `${file} ${group} frame order`,
    );
    frames.push({ x, y, w, h, ms: Math.round(ms * 10) / 10 });
  }
  return actions;
}

function clipsFor(actions, options) {
  const first = (...names) => names.find((name) => actions.has(name));
  const idle = first(options.idle, "idle", "sit");
  const walk = first("walk", "hop", "sneak", "run", options.air, "dash");
  const run = first("run", "dash", "hop", options.air, walk);
  const air = first(options.air, "jump", run, idle);
  return Object.fromEntries(
    Object.entries({
      idle,
      walk,
      run,
      jump: air,
      fall: first("fall", air),
      land: first("land", "crouch", "sit", idle),
      lie: first(
        options.rest,
        "sleep",
        "lie-down",
        "liedown",
        "crouch",
        "sit",
        idle,
      ),
      climb: first("jump", options.air, run, idle),
      wallgrab: first("idle-hanging", "crouch", "sit", idle),
      walldig: first("pawing", "sneak", walk, idle),
      wallnap: first(
        "idle-hanging",
        "sleep",
        "lie-down",
        "liedown",
        "crouch",
        idle,
      ),
      with_ball: first("sit", "crouch", idle),
      gesture: first(options.gesture),
      groom: first(options.groom),
      yawn: first(options.yawn),
    }).filter(([, action]) => action),
  );
}

function subject(frame, context, options) {
  const width = options.crop ?? frame.w;
  const pixels = context.getImageData(frame.x, frame.y, width, frame.h);
  const components = [];
  const visited = new Uint8Array(width * frame.h);
  for (let p = 0; p < visited.length; ++p) {
    if (visited[p] || pixels.data[p * 4 + 3] === 0) continue;
    const points = [p];
    visited[p] = 1;
    for (let i = 0; i < points.length; ++i) {
      const point = points[i];
      const x = point % width;
      const y = Math.floor(point / width);
      for (
        let cy = Math.max(0, y - 1);
        cy <= Math.min(frame.h - 1, y + 1);
        ++cy
      ) {
        for (
          let cx = Math.max(0, x - 1);
          cx <= Math.min(width - 1, x + 1);
          ++cx
        ) {
          const next = cy * width + cx;
          if (visited[next] || pixels.data[next * 4 + 3] === 0) continue;
          points.push(next);
          visited[next] = 1;
        }
      }
    }
    components.push(points);
  }
  components.sort((a, b) => b.length - a.length);
  assert(components.length, "Transparent source frame");
  const bounds = (points) => {
    let left = width,
      top = frame.h,
      right = -1,
      bottom = -1;
    for (const point of points) {
      const x = point % width;
      const y = Math.floor(point / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return [left, top, right, bottom];
  };
  const [left, top, right, bottom] = bounds(components[0]);
  const kept = [...components[0]];
  // Detached pixels within a pixel of the silhouette may be eyes, markings or feather tips.
  for (const points of components.slice(1)) {
    const [x1, y1, x2, y2] = bounds(points);
    if (x1 <= right + 2 && x2 >= left - 2 && y1 <= bottom + 2 && y2 >= top - 2)
      kept.push(...points);
    else for (const point of points) pixels.data[point * 4 + 3] = 0;
  }
  return { pixels, bounds: bounds(kept), ms: frame.ms };
}

function spriteSheet(actions, poses, context, options) {
  const extracted = new Map();
  for (const action of new Set(Object.values(poses))) {
    extracted.set(
      action,
      actions.get(action).map((frame) => subject(frame, context, options)),
    );
  }
  const frames = [...extracted.values()].flat();
  const idle = extracted.get(poses.idle);
  const [idleLeft, , idleRight] = idle[0].bounds;
  const center = Math.round((idleLeft + idleRight) / 2);
  const left = Math.min(...frames.map(({ bounds }) => bounds[0]));
  const top = Math.min(...frames.map(({ bounds }) => bounds[1]));
  const right = Math.max(...frames.map(({ bounds }) => bounds[2]));
  const foot = Math.max(...frames.map(({ bounds }) => bounds[3]));
  const size = Math.max(
    foot - top + 2,
    2 * Math.max(center - left, right - center) + 3,
  );
  const sheet = createCanvas(
    columns * size,
    Math.ceil(frames.length / columns) * size,
  );
  const ctx = sheet.getContext("2d");
  let index = 0;
  const clips = {};
  for (const [action, sequence] of extracted) {
    clips[action] = { first: index, durations: sequence.map(({ ms }) => ms) };
    for (const {
      pixels,
      bounds: [x, y, lastX, lastY],
    } of sequence) {
      const dx = (index % columns) * size + Math.floor(size / 2) - center;
      const dy = Math.floor(index / columns) * size + size - 1 - foot;
      ctx.putImageData(pixels, dx, dy, x, y, lastX - x + 1, lastY - y + 1);
      index++;
    }
  }
  return { sheet, size, clips };
}

function paintSample(ctx, sheet, size, index, x, y, mirror = false) {
  ctx.save();
  ctx.translate(x + (mirror ? 34 : 0), y);
  if (mirror) ctx.scale(-1, 1);
  ctx.drawImage(
    sheet,
    (index % columns) * size,
    Math.floor(index / columns) * size,
    size,
    size,
    0,
    0,
    34,
    34,
  );
  ctx.restore();
}

function variantFiles(source, creativeSource, folder) {
  const base = path.join(source, folder);
  const files = fs
    .readdirSync(base)
    .filter((file) => /^\d+_.+\.png$/.test(file))
    .sort();
  assert.equal(files.length, regularColorsPerPet, base);
  const regular = files.map((file) => ({
    colorName: file.replace(/^\d+_|\.png$/g, ""),
    image: path.join(base, file),
    index: path.join(base, `${file.slice(0, -4)}_帧索引.csv`),
    palette: colors,
    prefix: "",
  }));
  const creative = path.join(creativeSource, folder);
  const variants = fs
    .readdirSync(creative, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d+_.+$/.test(entry.name))
    .map(({ name }) => name)
    .sort();
  assert.equal(variants.length, creativeColorsPerPet, creative);
  return regular.concat(
    variants.map((name) => ({
      colorName: name.replace(/^\d+_/, ""),
      image: path.join(creative, name, "精灵图.png"),
      index: path.join(creative, name, "精灵图_帧索引.csv"),
      palette: creativeColors,
      prefix: "creative-",
    })),
  );
}

async function importSprites(source, creativeSource, contactFile) {
  const pets = {};
  const colorLabels = {};
  const layouts = [];
  const layoutIds = new Map();
  const atlases = new Map();
  const contact =
    contactFile && createCanvas(840, Math.ceil(expectedCount / 7) * 80);
  const qa = contact?.getContext("2d");
  if (qa) {
    qa.fillStyle = "#eee9e2";
    qa.fillRect(0, 0, contact.width, contact.height);
    qa.fillStyle = "#252224";
    qa.font = "10px Arial";
    qa.imageSmoothingEnabled = false;
  }
  let count = 0;
  for (const [type, [folder, names, options = {}]] of Object.entries(packs)) {
    const variants = {};
    const [en, zh, ja, ko] = names.split("|");
    const files = variantFiles(source, creativeSource, folder);
    for (const file of files) {
      const { colorName, palette, prefix } = file;
      assert(
        Object.hasOwn(palette, colorName),
        `Missing color labels for ${colorName}`,
      );
      const [colorId, colorEn, colorJa, colorKo] =
        palette[colorName].split("|");
      const color = prefix + colorId;
      assert(
        !Object.hasOwn(variants, color),
        `Duplicate ${type} color ${color}`,
      );
      colorLabels[color] ??= labels(colorEn, colorName, colorJa, colorKo);
      const image = await loadImage(file.image);
      const ctx = createCanvas(image.width, image.height).getContext("2d");
      ctx.drawImage(image, 0, 0);
      const actions = cells(file.index, image.width, image.height);
      const poses = clipsFor(actions, options);
      assert(poses.idle && poses.walk, `${file.image} needs idle and movement`);
      if (type === "cat") {
        assert.equal(actions.size, 25, file.image);
        assert(
          poses.idle === options.idle && poses.groom && poses.yawn,
          `${file.image} needs the merged cat poses`,
        );
      }
      const { sheet, size, clips } = spriteSheet(actions, poses, ctx, options);
      const layout = { size, poses, clips };
      const key = JSON.stringify(layout);
      if (!layoutIds.has(key)) {
        layoutIds.set(key, layouts.length);
        layouts.push(layout);
      }
      const bytes = sheet.toBuffer("image/png");
      const revision = createHash("sha256")
        .update(bytes)
        .digest("hex")
        .slice(0, 16);
      const asset = `${assetPath}/${type}/${color}.png`;
      atlases.set(asset, bytes);
      variants[color] = {
        url: `${asset}?v=${revision}`,
        layout: layoutIds.get(key),
      };
      if (qa) {
        const x = (count % 7) * 120;
        const y = Math.floor(count / 7) * 80;
        const stride = clips[poses.run ?? poses.gesture ?? poses.idle];
        paintSample(qa, sheet, size, clips[poses.idle].first, x, y);
        paintSample(
          qa,
          sheet,
          size,
          stride.first + Math.floor(stride.durations.length / 2),
          x + 39,
          y,
        );
        paintSample(qa, sheet, size, clips[poses.idle].first, x + 78, y, true);
        qa.fillText(type, x + 3, y + 51);
        qa.fillText(color, x + 3, y + 64);
      }
      ++count;
    }
    for (const color of Object.keys(previousCatalog.pets[type]?.variants ?? {}))
      assert(
        Object.hasOwn(variants, color),
        `Missing saved color ${type}/${color}`,
      );
    pets[type] = {
      labels: labels(en, zh, ja, ko),
      variants,
    };
  }
  const defaults = { cat: "orange-tabby", fox: "red-fox" };
  const manifest = { columns, defaults, pets, colorLabels, layouts };
  assert.equal(count, expectedCount);
  await writeAtlasPack(
    root,
    { ...manifest, pack: previousCatalog.pack },
    (file) => atlases.get(file),
  );
  if (contact) fs.writeFileSync(contactFile, contact.toBuffer("image/png"));
  console.log(
    `Imported ${count} sprite sheets and ${layouts.length} animation layouts.`,
  );
}

const [, , source, creativeSource, contactFile] = process.argv;
assert(
  source && creativeSource,
  'Usage: node scripts/top-pets/import-sprites.cjs "base sheets" "creative sheets" [contact-sheet.png]',
);
importSprites(
  path.resolve(source),
  path.resolve(creativeSource),
  contactFile,
).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
