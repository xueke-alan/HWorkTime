"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { randomUUID } = require("node:crypto");
const root = path.resolve(__dirname, "../../..");
const sourceRoot = process.argv.includes("--published")
  ? path.join(root, "_site")
  : root;
const gameId = "game-ultimate-ttt";
const tiers = ["bronze", "silver", "gold"];
const copy = (value) => JSON.parse(JSON.stringify(value));
const values = new Map();
let rejectWrite = false;
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem(key, text) {
    if (rejectWrite) throw Error("Storage full");
    values.set(key, text);
  },
  removeItem: (key) => values.delete(key),
};
const context = vm.createContext({
  WorkTimeApp: { games: {}, services: {} },
  window: { crypto: { randomUUID } },
});
for (const file of [
  "assets/js/games/ultimate-ttt-rules.js",
  "assets/js/services/game-archive.js",
])
  vm.runInContext(
    fs.readFileSync(path.join(sourceRoot, file), "utf8"),
    context,
  );
const app = context.WorkTimeApp;
const archive = app.services.gameArchive.create(() => storage);
const rules = app.games.ultimateTttRules;
const key = app.services.gameArchive.keys[gameId];
const games = JSON.parse(
  fs.readFileSync(
    path.join(root, "scripts/utttai/bakeoff-results.json"),
    "utf8",
  ),
).games;
const makeSave = (game, difficulty, human, mode = "ai", path = game.path) => ({
  version: 1,
  state: { mode, difficulty, human, chain: game.chain, path },
});
const write = (save) =>
  copy(archive.session().setItem(key, JSON.stringify(save)));
const read = () => JSON.parse(storage.getItem(key));
const unlocked = () =>
  copy(
    archive
      .achievements(gameId)
      .filter((entry) => entry.unlocked)
      .map((entry) => entry.tier),
  );

async function verify() {
  for (const chain of [false, true]) {
    for (const human of [1, -1]) {
      const game = games.find(
        (game) =>
          game.chain === chain &&
          rules.replay(game.path, chain).winner === human,
      );
      assert.ok(game, "real completed fixture for each rule and human side");
      for (const [index, difficulty] of ["easy", "normal", "hard"].entries()) {
        values.clear();
        const save = makeSave(game, difficulty, human);
        const expected = tiers.slice(0, index + 1);
        assert.deepEqual(write(save), expected);
        assert.deepEqual(unlocked(), expected);
        assert.deepEqual(
          copy(app.services.gameArchive.normalize(gameId, save).achievements),
          expected,
        );
        assert.deepEqual(
          write(save),
          [],
          "repeated ending does not announce again",
        );
        write(makeSave(game, difficulty, human, "ai", game.path.slice(0, -1)));
        write(makeSave(game, difficulty, human, "ai", []));
        assert.deepEqual(
          read().achievements,
          expected,
          "undo and restart retain trophies",
        );
        const backup = archive.snapshot();
        values.clear();
        await archive.replace(backup, async () => ({ persisted: true }));
        assert.deepEqual(
          unlocked(),
          expected,
          "archive round trip retains trophies",
        );
      }
      for (const save of [
        makeSave(game, "hard", human, "local"),
        makeSave(game, "hard", -human),
        makeSave(game, "hard", human, "ai", game.path.slice(0, -1)),
      ]) {
        values.clear();
        assert.deepEqual(write(save), []);
        assert.deepEqual(
          unlocked(),
          [],
          "local, losses and unfinished games excluded",
        );
      }
      values.clear();
      const save = makeSave(game, "hard", human, "ai", []);
      save.matchHistory = [
        {
          id: randomUUID(),
          finishedAt: Date.now(),
          config: makeSave(game, "hard", human).state,
          path: game.path,
        },
      ];
      assert.deepEqual(
        copy(app.services.gameArchive.normalize(gameId, save).achievements),
        tiers,
        "legacy winning history restores trophies even after a restart",
      );
      rejectWrite = true;
      assert.throws(() => write(save), /Storage full/);
      assert.deepEqual(unlocked(), [], "failed writes do not unlock trophies");
      rejectWrite = false;
      assert.deepEqual(
        write(save),
        tiers,
        "retry unlocks preserved winning history",
      );
    }
  }
  const draw = games.find(
    (game) => rules.replay(game.path, game.chain).status === "draw",
  );
  assert.ok(draw);
  values.clear();
  assert.deepEqual(write(makeSave(draw, "hard", 1)), []);
  assert.deepEqual(unlocked(), [], "draws do not unlock trophies");
  for (const locale of ["zh-CN", "en", "zh-TW", "zh-HK", "ko", "ja"]) {
    app.data = { locales: { [locale]: {} } };
    for (const id of ["zh-CN", "en", "zh-TW", "zh-HK", "ko", "ja"])
      app.data.locales[id] ||= {};
    vm.runInContext(
      fs.readFileSync(
        path.join(root, "assets/js/locales/ultimate-ttt.js"),
        "utf8",
      ),
      context,
    );
    for (const tier of ["Bronze", "Silver", "Gold"])
      assert.ok(app.data.locales[locale]["games.uttt.trophy" + tier]);
  }
  console.log(
    "Ultimate tic-tac-toe trophies: three difficulties, both rules and sides, exclusions, legacy history, persistence, retry, archive and six locales passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
