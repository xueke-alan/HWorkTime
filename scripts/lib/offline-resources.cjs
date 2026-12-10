"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {
  directory: pocketDirectory,
  pocketMediaFilter,
} = require("../pocket-pet/assets.cjs");

const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
const localeAssets = (group) =>
  languages.map(
    (id) =>
      "assets/js/locales/runtime/" + (group ? group + "/" : "") + id + ".js",
  );

function files(root, directory, matches) {
  return fs
    .readdirSync(path.join(root, directory), { withFileTypes: true })
    .flatMap((entry) => {
      const file = directory + "/" + entry.name;
      return entry.isDirectory()
        ? files(root, file, matches)
        : matches(entry.name)
          ? [file]
          : [];
    })
    .sort();
}

function pocketCompanionAssets(root) {
  const include = pocketMediaFilter(root);
  const css = pocketDirectory + "/styles.css";
  const media = JSON.parse(
    fs.readFileSync(path.join(root, pocketDirectory, "media.json"), "utf8"),
  );
  const scripts = JSON.parse(
    fs.readFileSync(path.join(root, pocketDirectory, "scripts.json"), "utf8"),
  );
  const bundled = new Set(
    scripts.bundle
      ? scripts.files.map((file) => `${pocketDirectory}/${file}`)
      : [],
  );
  // The parent uses these two scripts independently of the game frame.
  bundled.delete(`${pocketDirectory}/language.js`);
  bundled.delete(`${pocketDirectory}/src/OfflinePet.js`);
  // Imported media uses the stylesheet embedded in offline-data.js, whose
  // image and font references are resolved against the installed folder.
  return files(root, pocketDirectory, () => true).filter(
    (name) =>
      include(name) && (media.ready || name !== css) && !bundled.has(name),
  );
}

function kitchenStarters(root, starterIds) {
  const { edition, picture } = require("./emoji-kitchen.cjs");
  const info = edition(root);
  return [
    info.base + "index.js",
    ...starterIds(info).map((id) => picture(id, info)),
  ];
}

const gameAssetCollections = {
  "pocket-companion": pocketCompanionAssets,
  "zoo-ranch-art": (root) =>
    files(root, "assets/images/zoo-ranch", (file) =>
      file.endsWith(".png"),
    ).filter(
      (file) => !require("../zoo-ranch/prepare-loot.cjs").strips.has(file),
    ),
  "hanzi-search-starters": (root) =>
    kitchenStarters(root, ({ hanziSearch }) => [
      ...new Set(hanziSearch?.groups.slice(0, hanziSearch.starterCount).flat()),
    ]),
  "memory-starters": (root) => kitchenStarters(root, ({ starter }) => starter),
  "gem-match-art": (root) => {
    const { edition, picture } = require("./emoji-kitchen.cjs");
    const info = edition(root);
    const app = { games: {} };
    vm.runInNewContext(
      fs.readFileSync(
        path.join(root, "assets/js/games/gem-match-rules.js"),
        "utf8",
      ),
      { WorkTimeApp: app },
    );
    return app.games.gemMatchRules.artwork.map((id) =>
      picture(Number(id.slice(3)), info),
    );
  },
};
const manifest = require("../../src/games/manifest.json");
const definitions = require("../../src/features/manifest.json");

function extraGameAssets(root, name) {
  const id = name.startsWith("game-") ? name : "game-" + name;
  const { offline, rules, engine } = manifest[id];
  return [
    ...offline.flatMap((asset) =>
      typeof asset === "string"
        ? [asset]
        : gameAssetCollections[asset.collection](root),
    ),
    ...(engine?.worker ? [engine.worker.entry] : []),
    ...Object.values(engine?.assets ?? {}).filter(
      (file) => !rules.includes(file),
    ),
  ];
}

const gameStyle = (game) => game.style ?? definitions[game.feature]?.style;

function featureAssets(entry) {
  return [
    ...localeAssets(entry.locale),
    entry.style,
    ...(entry.runtime ? [entry.runtime] : []),
    ...(entry.scripts || []),
    ...(entry.offline || []),
  ];
}
function offlineResources(root) {
  const menu = definitions["game-menu"];
  const session = definitions["game-session"];
  return [
    ...Object.entries(definitions)
      .filter(([, entry]) => entry.nameKey)
      .map(([id, entry]) => ({
        nameKey: entry.nameKey,
        development: entry.development,
        views: [entry.view],
        id,
        assets: [
          ...featureAssets(entry),
          ...(id === "reader"
            ? files(root, "assets/vendor/reader", (file) =>
                file.endsWith(".js"),
              )
            : []),
          ...(id === "typing"
            ? files(root, "assets/data/typing", (file) =>
                /^en-\d+\.js$/.test(file),
              )
            : []),
        ],
      })),
    ...Object.entries(manifest).map(([id, game]) => {
      const { nameKey, development, feature, rules, source, play } = game;
      const gameView = definitions[feature] ?? session;
      return {
        id,
        nameKey,
        development,
        views: [menu.view, gameView.view],
        assets: [
          ...new Set([
            ...featureAssets(menu),
            ...featureAssets(gameView),
            ...rules,
            play || source,
            gameStyle(game),
            ...extraGameAssets(root, id),
          ]),
        ],
      };
    }),
  ];
}
module.exports = {
  extraGameAssets,
  gameAssetCollections,
  gameStyle,
  localeAssets,
  offlineResources,
};
