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

const goAssets = {
  worker: "assets/vendor/katago/worker.mjs",
  model: "assets/vendor/katago/b6c96.onnx",
  rules: "assets/js/games/go-rules.js",
  ai: "assets/js/games/go-ai.js",
  runtime: "assets/vendor/mahjong/ort.wasm.min.mjs",
  glue: "assets/vendor/mahjong/ort-wasm-simd-threaded.mjs",
  wasm: "assets/vendor/mahjong/ort-wasm-simd-threaded.wasm",
};
const gameEngines = {
  mahjong: [
    "mahjong",
    /^(worker\.mjs|ort.*\.(mjs|wasm)|(?:riichi|fan)\.wasm|(?:kdens[012]|mortal|tanyao)\.onnx)$/,
  ],
  aeroplane: ["aeroplane", /^(manifest|model)\.js$/],
  gomoku: ["rapfi", /^(manifest|worker-source)\.js$|\.(?:wasm|lz4|bin)$/],
  jungle: ["misty-jungle", /^(manifest|worker-source)\.js$|\.wasm$/],
  "ultimate-ttt": ["utttai", /^(manifest|worker-source)\.js$|\.(?:wasm|onnx)$/],
  draughts: ["scan", /^scan_normal\.(?:wasm\.js|wasm|data)$/],
  chess: ["stockfish", /^stockfish-19-lite-single\.(js|wasm)$/],
  xiangqi: ["pikafish", /^(manifest|worker)\.js$|\.(?:wasm|nnue)$/],
  rummikub: ["rummikub", /^worker-source\.js$/],
};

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
function extraGameAssets(root, name) {
  const extra = [];
  if (name === "hanzi-search") extra.push("assets/fonts/seven-segment.ttf");
  if (name === "zoo-ranch")
    extra.push(
      "assets/fonts/fusion-pixel-12px.woff2",
      "licenses/fusion-pixel-font.txt",
      ...files(root, "assets/images/zoo-ranch", (file) =>
        file.endsWith(".png"),
      ).filter(
        (file) => !require("../zoo-ranch/prepare-loot.cjs").strips.has(file),
      ),
    );
  if (name === "pocket-pet")
    extra.push(
      ...pocketCompanionAssets(root),
      "assets/fonts/fusion-pixel-12px.woff2",
      "licenses/fusion-pixel-font.txt",
      "licenses/pocket-pet.txt",
      "licenses/pocket-pet-upstream.txt",
      "licenses/pocket-pet-terms.txt",
    );
  if (name === "mahjong")
    extra.push(...files(root, "assets/vendor/mahjong/hangzhou", () => true));
  if (name === "gem-match") {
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
    for (const id of app.games.gemMatchRules.artwork)
      extra.push(picture(Number(id.slice(3)), info));
  }
  if (name === "go")
    extra.push(
      ...Object.values(goAssets).filter((file) => file !== goAssets.rules),
    );
  if (name === "junqi")
    extra.push(
      "assets/images/xiangqi/ink-wash.svg",
      "assets/images/xiangqi/ink-splash.svg",
    );
  if (name === "reversi" || name === "junqi")
    extra.push(
      ...["win", "draw", "loss"].map(
        (result) => "assets/images/gomoku/" + result + "-brush.png",
      ),
    );
  if (name === "quoridor")
    extra.push(
      "assets/images/gomoku/win-brush.png",
      "assets/images/gomoku/loss-brush.png",
    );
  if (name === "chinese-checkers")
    extra.push(
      "assets/images/gomoku/win-brush.png",
      "assets/images/gomoku/loss-brush.png",
      "assets/images/xiangqi/ink-wash.svg",
      "assets/images/xiangqi/ink-splash.svg",
    );
  if (name === "memory" || name === "hanzi-search") {
    const { edition, picture } = require("./emoji-kitchen.cjs");
    const info = edition(root);
    const starter =
      name === "memory"
        ? info.starter
        : [
            ...new Set(
              info.hanziSearch?.groups
                .slice(0, info.hanziSearch.starterCount)
                .flat(),
            ),
          ];
    extra.push(info.base + "index.js", ...starter.map((n) => picture(n, info)));
  }
  if (name === "paodekuai" || name === "doudizhu")
    extra.push("assets/vendor/douzero/worker.mjs");
  if (name === "doudizhu")
    extra.push(
      ...files(root, "assets/vendor/douzero", (file) => file.endsWith(".onnx")),
      ...files(root, "assets/vendor/mahjong", (file) =>
        /^ort.*\.(wasm|mjs)$/.test(file),
      ),
    );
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
const gameViews = new Map(
  Object.values(definitions)
    .filter(({ gameId }) => gameId)
    .map((entry) => [entry.gameId, entry]),
);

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
    ...games.map(
      ({ id, nameKey, development, rules, source, play, style, offline }) => {
        const gameView = gameViews.get(id) ?? session;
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
              style,
              ...(id === "game-pocket-pet"
                ? extraGameAssets(root, "pocket-pet")
                : offline),
            ]),
          ],
        };
      },
    ),
  ];
}
module.exports = { extraGameAssets, localeAssets, offlineResources, goAssets };
