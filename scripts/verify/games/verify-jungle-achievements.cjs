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
const gameId = "game-jungle";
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
  "assets/js/games/jungle-rules.js",
  "assets/js/services/game-archive.js",
])
  vm.runInContext(
    fs.readFileSync(path.join(sourceRoot, file), "utf8"),
    context,
  );
const app = context.WorkTimeApp;
const archive = app.services.gameArchive.create(() => storage);
const rules = app.games.jungleRules;
const key = app.services.gameArchive.keys[gameId];
// Deterministic legal games from the initial board exercise the real referee.
const games = [];
let seed = 123456789;
function random(limit) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % limit;
}
for (let attempt = 0; attempt < 1000; attempt++) {
  let state = rules.create();
  while (state.status === "playing") {
    const moves = rules.legal(state.board, state.turn);
    state = rules.move(state, ...moves[random(moves.length)]);
  }
  if (!games.some((game) => game.winner === state.winner))
    games.push({ path: copy(state.path), winner: state.winner });
  if (games.length === 3) break;
}
assert.equal(games.length, 3, "fixtures include red win, blue win and draw");
const makeSave = (game, difficulty, human, mode = "ai", path = game.path) => ({
  version: 1,
  state: { mode, difficulty, human, path },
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
  for (const human of [1, -1]) {
    const game = games.find((game) => rules.replay(game.path).winner === human);
    assert.ok(game, "real completed fixture for each human side");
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
  const draw = games.find((game) => rules.replay(game.path).status === "draw");
  assert.ok(draw);
  values.clear();
  assert.deepEqual(write(makeSave(draw, "hard", 1)), []);
  assert.deepEqual(unlocked(), [], "draws do not unlock trophies");
  for (const locale of ["zh-CN", "en", "zh-TW", "zh-HK", "ko", "ja"]) {
    app.data = { locales: { [locale]: {} }, localeGroups: {} };
    for (const id of ["zh-CN", "en", "zh-TW", "zh-HK", "ko", "ja"])
      app.data.locales[id] ||= {};
    vm.runInContext(
      fs.readFileSync(path.join(root, "assets/js/locales/jungle.js"), "utf8"),
      context,
    );
    for (const tier of ["Bronze", "Silver", "Gold"])
      assert.ok(app.data.locales[locale]["games.jungle.trophy" + tier]);
    const expected = copy(app.data.locales[locale]);
    vm.runInContext(
      fs.readFileSync(
        path.join(sourceRoot, "assets/js/locales/runtime/games/zh-CN.js"),
        "utf8",
      ),
      context,
    );
    vm.runInContext(
      fs.readFileSync(
        path.join(
          sourceRoot,
          "assets/js/locales/runtime/games",
          locale + ".js",
        ),
        "utf8",
      ),
      context,
    );
    for (const tier of ["Bronze", "Silver", "Gold"])
      assert.equal(
        app.data.locales[locale]["games.jungle.trophy" + tier],
        expected["games.jungle.trophy" + tier],
        "runtime catalog contains the trophy requirement",
      );
  }
  console.log(
    "Jungle trophies: three difficulties, both sides, exclusions, legacy history, persistence, retry, archive and six locales passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
