"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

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

const gameEngines = {
  aeroplane: ["aeroplane", /^(manifest|model)\.js$/],
  gomoku: ["rapfi", /^(manifest|worker-source)\.js$|\.(?:wasm|lz4|bin)$/],
  jungle: ["misty-jungle", /^(manifest|worker-source)\.js$|\.wasm$/],
  "ultimate-ttt": ["utttai", /^(manifest|worker-source)\.js$|\.(?:wasm|onnx)$/],
  xiangqi: ["pikafish", /^(manifest|worker)\.js$|\.(?:wasm|nnue)$/],
  rummikub: ["rummikub", /^worker-source\.js$/],
};

function extraGameAssets(root, name) {
  const extra = [];
  const engine = gameEngines[name];
  if (engine)
    extra.push(
      ...files(root, "assets/vendor/" + engine[0], (file) =>
        engine[1].test(file),
      ),
    );
  if (name === "xiangqi" || name === "gomoku")
    extra.push(
      ...files(root, "assets/images/" + name, (file) =>
        /-brush\.png$/.test(file),
      ),
    );
  if (name === "jungle") extra.push("assets/js/games/jungle-resources.js");
  return extra;
}

const definitions = require("../../src/features/manifest.json");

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
  let games;
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "assets/js/games/catalog.js"), "utf8"),
    {
      WorkTimeApp: {
        games: {
          define: (entries) => {
            games = entries;
          },
        },
      },
    },
  );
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
    ...games.map(({ id, nameKey, rules, source, style, offline }) => ({
      id,
      nameKey,
      views: [menu.view, session.view],
      assets: [
        ...featureAssets(menu),
        ...featureAssets(session),
        ...rules,
        source,
        style,
        ...offline,
      ],
    })),
  ];
}
module.exports = { extraGameAssets, localeAssets, offlineResources };
