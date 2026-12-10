"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const acorn = require("acorn");
const manifest = require("../../src/games/manifest.json");
const features = require("../../src/features/manifest.json");
const { gameAssetCollections, gameStyle } = require("./offline-resources.cjs");

const games = Object.entries(manifest);
const localeSources = games.map(([, game]) => game.localeSource);

function validateGameManifest(root) {
  const storageKeys = new Set();
  const archiveAliases = new Set();
  for (const [id, game] of games) {
    function requirePath(field, file) {
      assert(
        typeof file === "string" &&
          file &&
          !path.isAbsolute(file) &&
          !file.includes("\\") &&
          path.posix.normalize(file) === file &&
          !file.split("/").includes(".."),
        `${id}: invalid ${field} path ${file}`,
      );
    }
    function requireFile(field, file) {
      requirePath(field, file);
      assert(
        fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile(),
        `${id}: ${field} references missing file ${file}`,
      );
    }
    assert.match(id, /^game-[a-z0-9-]+$/, `${id}: invalid game ID`);
    for (const field of ["nameKey", "descriptionKey", "icon", "localeSource"])
      assert(
        typeof game[field] === "string" && game[field],
        `${id}: missing ${field}`,
      );
    requireFile("source", game.source);
    requireFile("style", gameStyle(game));
    if (game.play) requirePath("play", game.play);
    validateFactory(root, id, game.source);
    assert(
      !game.menuNeighbor ||
        (id !== game.menuNeighbor &&
          Object.hasOwn(manifest, game.menuNeighbor)),
      `${id}: unknown menuNeighbor ${game.menuNeighbor}`,
    );
    assert(
      !game.feature || Object.hasOwn(features, game.feature),
      `${id}: unknown feature ${game.feature}`,
    );
    assert(Array.isArray(game.rules), `${id}: missing rules array`);
    for (const file of game.rules)
      if (file !== game.engine?.manifest?.file) requireFile("rules", file);
    assert(Array.isArray(game.offline), `${id}: missing offline array`);
    for (const asset of game.offline) {
      if (typeof asset === "string") requireFile("offline", asset);
      else
        assert(
          Object.hasOwn(gameAssetCollections, asset?.collection),
          `${id}: unknown offline collection ${asset?.collection}`,
        );
    }
    requireFile("localeSource", `assets/js/locales/${game.localeSource}.js`);
    requireFile("test", game.test);
    if (game.engine) {
      const { assets, bundle, manifest, worker } = game.engine;
      for (const file of Object.values(assets))
        requireFile("engine.assets", file);
      assert(
        ["gzip", "base64"].includes(bundle.encoding),
        `${id}: invalid engine encoding`,
      );
      for (const output of [bundle, manifest, worker].filter(Boolean)) {
        requirePath("engine output", output.file);
        assert.match(
          output.property,
          /^[A-Za-z_$][\w$]*$/,
          `${id}: invalid engine property`,
        );
      }
      if (worker) {
        requireFile("engine.worker.entry", worker.entry);
        for (const file of worker.imports)
          requireFile("engine.worker.imports", file);
      }
    }
    if (game.publishedArchive?.file)
      requireFile("publishedArchive.file", game.publishedArchive.file);
    if (game.prefetch?.omitRules)
      assert(game.play, `${id}: prefetch.omitRules requires a combined entry`);
    if (game.archive) {
      const { storageKey, adapter, aliases, achievementDatesKey, service } =
        game.archive;
      if (service) {
        assert(
          !storageKey && !adapter,
          `${id}: external archive has a local key or adapter`,
        );
        requireFile("archive.source", game.archive.source);
        continue;
      }
      for (const key of [
        storageKey,
        ...Object.values(aliases ?? {}),
        ...(achievementDatesKey ? [achievementDatesKey] : []),
      ]) {
        assert(
          typeof key === "string" && key && !storageKeys.has(key),
          `${id}: missing or duplicate archive key ${key}`,
        );
        storageKeys.add(key);
      }
      for (const alias of Object.keys(aliases ?? {})) {
        assert.match(
          alias,
          /^game-[a-z0-9-]+$/,
          `${id}: invalid archive alias ${alias}`,
        );
        assert(
          !Object.hasOwn(manifest, alias) && !archiveAliases.has(alias),
          `${id}: duplicate archive alias ${alias}`,
        );
        archiveAliases.add(alias);
      }
      if (adapter) requireFile("archive.adapter", adapter);
      for (const bank of [
        game.archive.levelIdsBySize,
        game.archive.retiredLevels,
      ]) {
        if (!bank) continue;
        const { source } = bank;
        assert(
          game.rules.includes(source),
          `${id}: archive level bank must be a game dependency`,
        );
      }
    }
  }
}

function validateFactory(root, id, file) {
  const { body } = acorn.parse(fs.readFileSync(path.join(root, file), "utf8"), {
    ecmaVersion: "latest",
  });
  const factories = body.flatMap(({ expression }) => {
    const callee = expression?.callee;
    return callee?.object?.object?.name === "WorkTimeApp" &&
      callee.object.property?.name === "games" &&
      callee.property?.name === "register"
      ? [expression.arguments[0]]
      : [];
  });
  assert.equal(factories.length, 1, `${id}: ${file} must register one factory`);
  const properties = factories[0]?.properties ?? [];
  assert.deepEqual(
    properties.map(({ key }) => key?.name).sort(),
    ["create", "id"],
    `${id}: put catalog metadata in the game manifest`,
  );
  assert.equal(
    properties.find(({ key }) => key.name === "id").value.value,
    id,
    file,
  );
}

function validateGameLocales(catalogs) {
  for (const [
    id,
    { nameKey, descriptionKey, coreLocaleKeys = [], archive },
  ] of games) {
    const trophyKeys = (archive?.trophies ?? []).map(
      ({ requirementKey }) => requirementKey,
    );
    for (const [locale, catalog] of Object.entries(catalogs))
      for (const key of [
        nameKey,
        descriptionKey,
        ...coreLocaleKeys,
        ...trophyKeys,
      ])
        assert(catalog[key]?.trim(), `${id}: ${locale} is missing ${key}`);
  }
}

function gameArchiveMetadata(root, id, archive) {
  if (archive?.retiredLevels) {
    const { source, dataKey } = archive.retiredLevels;
    const bank = { WorkTimeApp: { data: {} } };
    vm.runInNewContext(fs.readFileSync(path.join(root, source), "utf8"), bank, {
      filename: source,
    });
    const levels = bank.WorkTimeApp.data[dataKey];
    assert(
      Array.isArray(levels),
      `${id}: missing retired level bank ${dataKey}`,
    );
    return { retiredIds: levels.map((level) => level.id) };
  }
  if (!archive?.levelIdsBySize) return {};
  const { source, dataKey } = archive.levelIdsBySize;
  const bank = { WorkTimeApp: { data: {} } };
  vm.runInNewContext(fs.readFileSync(path.join(root, source), "utf8"), bank, {
    filename: source,
  });
  const levels = bank.WorkTimeApp.data[dataKey];
  assert(
    Array.isArray(levels) && levels.length,
    `${id}: missing level bank ${dataKey}`,
  );
  const groups = Object.groupBy(levels, (level) => level.rows.length);
  for (const { target } of archive.trophies ?? [])
    assert(
      groups[target]?.length,
      `${id}: no levels for trophy size ${target}`,
    );
  return {
    levelIdsBySize: Object.fromEntries(
      Object.entries(groups).map(([size, levels]) => [
        size,
        levels.map(({ id }) => id),
      ]),
    ),
  };
}

function bundleArchiveAdapters(root) {
  const imports = [];
  const adapters = [];
  for (const [id, { archive }] of games) {
    if (!archive?.adapter) continue;
    const name = `adapter${imports.length}`;
    imports.push(
      `import ${name} from ${JSON.stringify("./" + archive.adapter)};`,
    );
    adapters.push(`${JSON.stringify(id)}: ${name}`);
  }
  const source = buildSync({
    stdin: {
      contents: [
        ...imports,
        `WorkTimeApp.data.gameArchiveAdapters = {${adapters.join(",")}};`,
      ].join("\n"),
      resolveDir: root,
    },
    bundle: true,
    format: "iife",
    legalComments: "none",
    minify: true,
    write: false,
  }).outputFiles[0].text;
  const app = { data: {} };
  vm.runInNewContext(source, { WorkTimeApp: app });
  for (const [id, adapter] of Object.entries(app.data.gameArchiveAdapters))
    for (const method of ["restore", "summarize"])
      assert.equal(
        typeof adapter[method],
        "function",
        `${id}: archive.adapter requires ${method}()`,
      );
  return (
    '"use strict";\n// Generated by scripts/site/prepare-assets.cjs.\n' + source
  );
}

function archiveRegistrations(source) {
  const registrations = Object.fromEntries(
    games
      .filter(([, { archive }]) => archive?.storageKey)
      .map(([id, { archive }]) => {
        const {
          storageKey,
          aliases,
          trophies,
          completionHistory,
          matchHistory,
          achievementDatesKey,
        } = archive;
        return [
          id,
          {
            storageKey,
            aliases,
            trophies,
            completionHistory,
            matchHistory,
            achievementDatesKey,
          },
        ];
      }),
  );
  const marker =
    /(^  \/\/ BEGIN GENERATED GAME ARCHIVE REGISTRATIONS\r?\n)[\s\S]*?(^  \/\/ END GENERATED GAME ARCHIVE REGISTRATIONS)/m;
  assert(
    marker.test(source),
    "Missing generated game archive registration markers",
  );
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  return source.replace(
    marker,
    (_, start, end) =>
      `${start}  // prettier-ignore${eol}  const declaredArchives = ${JSON.stringify(registrations)};${eol}${end}`,
  );
}

module.exports = {
  manifest,
  games,
  localeSources,
  validateGameManifest,
  validateGameLocales,
  gameArchiveMetadata,
  bundleArchiveAdapters,
  archiveRegistrations,
};
