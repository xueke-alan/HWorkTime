"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Zip = require("jszip");
const atlasCatalog = require("../../src/workspace/top-pets/sprite-catalog.json");
const { unpackAtlasPack } = require("../top-pets/atlas-pack.cjs");
const { mediaManifest } = require("../pocket-pet/assets.cjs");
const games = require("../../src/games/manifest.json");

const budget = 128 * 1024 * 1024;
const automaticCacheMaxBytes = 5 * 1024 * 1024;
const pathname = (url) => url.split("?")[0];
const hash = (buffer) => createHash("sha256").update(buffer).digest("hex");
const localeOf = (id) =>
  /^assets\/js\/locales\/runtime\/[^/]+\/([^/]+)\.js$/.exec(id)?.[1];
const isHeavy = (file) =>
  (/^assets\/vendor\/(?:rive-trophy|onnxruntime|pikafish|stockfish|rapfi|katago|scan|utttai|douzero|rummikub|pocket-companion|overtime-ocr)\//.test(
    file,
  ) &&
    file !== "assets/vendor/douzero/worker.mjs") ||
  /^assets\/(?:images\/games\/link-(?!animals\.png)|vendor\/reader\/(?:cmaps\/|pdf[^/]*\.(?:m?js)$))/.test(
    file,
  );

async function resourceManifest(root, shell) {
  const resources = {};
  const features = {};
  const models = new Set(shell.models.map(pathname));
  const gameModels = new Set(
    shell.apps
      .filter(({ id }) => id.startsWith("game-"))
      .flatMap(({ files }) =>
        files.map(pathname).filter((id) => models.has(id)),
      ),
  );
  const shellFiles = [...new Set(shell.assets.map(pathname))];

  function register(url, tier, options = {}) {
    const id = pathname(url);
    assert.equal(path.posix.normalize(id), id, `Invalid resource path ${url}`);
    assert(
      !id.startsWith("..") && !path.isAbsolute(id),
      `Invalid resource path ${url}`,
    );
    const previous = resources[id];
    if (previous) {
      if (!previous.aliases.includes(url)) previous.aliases.push(url);
      return id;
    }
    const { entries, ...spec } = options;
    const locale = localeOf(id);
    const data = entries?.get(id) || fs.readFileSync(path.join(root, id));
    const digest = hash(data);
    const offline = shell.resources[url];
    if (offline) {
      assert.equal(data.length, offline.size, id);
      assert.equal(digest, offline.hash, id);
    }
    resources[id] = {
      url,
      aliases: [url],
      tier,
      bytes: data.length,
      hash: digest,
      ...(locale ? { locale } : {}),
      ...(models.has(id) ? { model: true } : {}),
      ...(gameModels.has(id) ? { gameModel: true } : {}),
      ...(gameModels.has(id) && data.length > automaticCacheMaxBytes
        ? { preferFolder: true }
        : {}),
      ...spec,
    };
    return id;
  }

  shell.assets.forEach((url) => register(url, 1));
  for (const app of shell.apps) {
    const files = app.files.map((url) =>
      register(
        url,
        gameModels.has(pathname(url)) || isHeavy(pathname(url)) ? 3 : 2,
      ),
    );
    features[app.id] = {
      files: [...new Set(files)],
      ...(app.development ? { development: true } : {}),
    };
  }
  for (const url of shell.models) register(url, 3);
  const ocrFiles = shell.models.filter((url) =>
    url.startsWith("assets/vendor/overtime-ocr/"),
  );
  features.ocr = { files: ocrFiles.map(pathname) };
  async function addPocketArchive(pocket, { file: pocketPack }) {
    const { edition, manifest: pocketMedia } = mediaManifest(root);
    const pocketArchive = await Zip.loadAsync(
      fs.readFileSync(path.join(root, pocketPack)),
    );
    pocket.archive = register(pocketPack, 3, {
      format: "zip",
      edition,
      mediaVersion: path
        .basename(pocketPack)
        .slice("pocket-pet-media-".length, -4),
      expandedBytes: 0,
    });
    pocket.files.push(pocket.archive);
    for (const [name, expected] of Object.entries(pocketMedia)) {
      const entry = pocketArchive.file(name);
      assert(
        entry &&
          (!entry.unsafeOriginalName || entry.unsafeOriginalName === name),
        name,
      );
      const bytes = await entry.async("nodebuffer");
      const upstream = createHash("sha1")
        .update(`blob ${bytes.length}\0`)
        .update(bytes)
        .digest("hex");
      assert.equal(upstream, expected, name);
      const id = `${pocketPack.slice(0, -4)}/${name}`;
      register(id, 3, {
        archive: pocket.archive,
        entry: name,
        entries: new Map([[id, bytes]]),
      });
      resources[pocket.archive].expandedBytes += bytes.length;
    }
  }
  async function addAtlasArchive(group) {
    const atlases = await unpackAtlasPack(root, atlasCatalog);
    const atlasPack = register(atlasCatalog.pack.file, 2, { format: "zip" });
    resources[atlasPack].expandedBytes = 0;
    for (const id of atlases.keys()) {
      register(id, 2, { archive: atlasPack, entries: atlases });
      resources[atlasPack].expandedBytes += resources[id].bytes;
    }
    group.files.push(atlasPack);
  }
  const archiveWriters = {
    "pocket-media": addPocketArchive,
    "pet-atlases": addAtlasArchive,
  };
  for (const [id, { publishedArchive }] of Object.entries(games)) {
    if (!publishedArchive) continue;
    const addArchive = archiveWriters[publishedArchive.kind];
    assert(
      typeof addArchive === "function" &&
        Object.hasOwn(archiveWriters, publishedArchive.kind),
      id + ": unknown published archive kind",
    );
    assert(features[id], id + ": missing offline package");
    await addArchive(features[id], publishedArchive);
  }

  const history = "assets/data/history";
  const supplemental = [register("data/weather.json", 2)];
  for (const dir of ["", "en/", "zh-HK/", "zh-TW/"])
    for (let month = 1; month <= 12; month++)
      supplemental.push(
        register(`${history}/${dir}${String(month).padStart(2, "0")}.js`, 2, {
          currentHistory: true,
        }),
      );
  features.date = { files: supplemental };
  const modules = JSON.parse(
    fs.readFileSync(path.join(root, "workspace/.vite/manifest.json"), "utf8"),
  );
  const ocr = modules["src/overtime/ocr.ts"];
  const ocrBuildFiles = [
    ...ocr.assets,
    ...ocr.dynamicImports.flatMap((id) => {
      const { file, assets = [] } = modules[id];
      return [file, ...assets];
    }),
  ];
  const scheduledOcr = [
    "assets/vendor/overtime-ocr/ort-wasm-simd-threaded.jsep.wasm",
  ];
  for (const pattern of [
    /^assets\/opencv-.*\.js$/,
    /^assets\/worker-entry-.*\.js$/,
    /^assets\/ort-wasm-simd-threaded\.jsep-.*\.wasm$/,
  ]) {
    const file = ocrBuildFiles.find((file) => pattern.test(file));
    assert(file, "Missing OCR asset: " + pattern);
    scheduledOcr.push("workspace/" + file);
  }
  features.ocr.files.push(
    ...scheduledOcr.map((file) => register(file, 3, { ocrWindow: true })),
  );
  for (const { file, imports, css, assets } of Object.values(modules)) {
    const spec = resources["workspace/" + file];
    if (!spec) continue;
    const dependencies = [
      ...(imports || []).map((id) => modules[id].file),
      ...(css || []),
      ...(assets || []),
    ].map((id) => "workspace/" + id);
    if (dependencies.length) spec.dependencies = [...new Set(dependencies)];
  }
  for (const [id, group] of Object.entries(features)) {
    const game = games[id];
    const { omitRules, priority, retain } = game?.prefetch ?? {};
    const exclude = omitRules ? game.rules : [];
    if (priority) group.prefetchPriority = priority;
    if (retain) group.retain = true;
    group.prefetch = group.files.filter((file) => {
      const spec = resources[file];
      return (
        spec.tier !== 1 &&
        ((retain && group.archive === file) ||
          Math.max(spec.bytes, spec.expandedBytes || 0) <=
            automaticCacheMaxBytes) &&
        !exclude.includes(file)
      );
    });
  }
  const resident = Object.keys(resources).filter((id) => {
    const item = resources[id];
    return (
      item.tier === 1 ||
      (item.tier === 2 &&
        item.format !== "zip" &&
        (!item.locale || item.locale === "zh-CN") &&
        (!item.currentHistory || id === `${history}/12.js`))
    );
  });
  validateManifest(resources, features);
  const residentBytes = resident.reduce(
    (sum, id) => sum + resources[id].bytes,
    0,
  );

  return {
    version: shell.version,
    budget,
    automaticCacheMaxBytes,
    shell: shellFiles,
    resources,
    features,
    baseline: {
      locale: "zh-CN",
      historyMonth: 12,
      residentBytes,
      wholeUpdateRemainingBytes: budget - 2 * residentBytes,
    },
  };
}

function validateManifest(resources, features) {
  const visited = new Set();
  const visiting = new Set();
  function inspect(id) {
    assert(resources[id], `Unknown resource ${id}`);
    assert(!visiting.has(id), `Resource dependency cycle: ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    const { archive, dependencies = [], tier } = resources[id];
    for (const dependency of [...dependencies, ...(archive ? [archive] : [])]) {
      inspect(dependency);
      assert(
        resources[dependency].tier <= tier,
        `Resource ${id} requires a later stage: ${dependency}`,
      );
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of Object.keys(resources)) inspect(id);
  for (const { files, prefetch = [] } of Object.values(features)) {
    for (const id of files) inspect(id);
    const dependencies = new Set(files);
    for (const id of prefetch)
      assert(
        dependencies.has(id) && [2, 3].includes(resources[id].tier),
        `Invalid prefetch resource ${id}`,
      );
  }
}

module.exports = { resourceManifest, validateManifest };
