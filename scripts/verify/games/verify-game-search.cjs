"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const compiled = ts.transpileModule(read("src/games/menu-search.ts"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});
const searchModule = {};
vm.runInNewContext(compiled.outputText, { exports: searchModule });
const { searchGames } = searchModule;
const app = {
  data: {},
  games: {
    define: (entries) => {
      app.entries = Array.from(entries);
    },
  },
};
const context = vm.createContext({ WorkTimeApp: app });
for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  vm.runInContext(read("assets/js/locales/runtime/" + locale + ".js"), context);
}
vm.runInContext(read("assets/js/games/catalog.js"), context);
const title = (key) => app.data.locales.en[key];
const ids = (query) =>
  Array.from(searchGames(app.entries, query, title), (entry) => entry.id);
const filterIds = (ids) =>
  app.entries
    .filter((entry) => ids.includes(entry.id))
    .map((entry) => entry.id);

// Every catalog entry must be reachable by each Chinese name, even with a different UI language.
for (const entry of app.entries) {
  for (const locale of ["zh-CN", "zh-TW", "zh-HK"]) {
    const name = app.data.locales[locale][entry.nameKey];
    assert.equal(
      searchGames(app.entries, name, () => "")[0]?.id,
      entry.id,
      name,
    );
  }
}
for (const locale of ["en", "ja", "ko"]) {
  const localTitle = (key) => app.data.locales[locale][key];
  for (const entry of app.entries) {
    assert.ok(
      searchGames(app.entries, localTitle(entry.nameKey), localTitle).includes(
        entry,
      ),
    );
  }
}
for (const query of [
  "c",
  "cj",
  "jzq",
  "chaoj",
  "chaoji",
  "ＣＨＡＯ　ＪＩ",
  "超级",
  "超級",
])
  assert.ok(ids(query).includes("game-ultimate-ttt"), query);
for (const query of ["hao", "upernotagame", "cjq"])
  assert.ok(!ids(query).includes("game-ultimate-ttt"), query);
for (const query of [
  "k",
  "kd",
  "kdh",
  "kdhb",
  "kou",
  "koud",
  "koudai",
  "kou dai",
  "koudaihuoban",
  "huoban",
  "hb",
  "口袋",
  "口袋夥伴",
  "口袋宝贝",
  "口袋寶貝",
  "Pocket Companion",
  "Pocket Pet",
  "koudai baobei",
  "ＫＯＵ　ＤＡＩ",
])
  assert.ok(ids(query).includes("game-pocket-pet"), query);
assert.ok(!ids("oudai").includes("game-pocket-pet"));
const chess = filterIds([
  "game-xiangqi",
  "game-chess",
  "game-gomoku",
  "game-go",
  "game-draughts",
  "game-chinese-checkers",
  "game-junqi",
  "game-reversi",
  "game-connect-four",
  "game-battleship",
  "game-jungle",
  "game-ultimate-ttt",
  "game-dots-and-boxes",
  "game-quoridor",
  "game-aeroplane",
]);
for (const query of ["棋类", "棋類", "qilei", "ql"])
  assert.deepEqual(ids(query), chess);
for (const query of ["国际跳棋", "國際跳棋", "guojitiaoqi", "gjtq", "checkers"])
  assert.equal(ids(query)[0], "game-draughts");
const qi = ids("qi");
for (const query of ["步步为营", "步步為營", "bubuweiying", "bbwy", "Quoridor"])
  assert.equal(ids(query)[0], "game-quoridor");
for (const query of [
  "四子连珠",
  "四連棋",
  "Connect Four",
  "sizilianzhu",
  "szlz",
])
  assert.equal(ids(query)[0], "game-connect-four");
for (const query of ["点格棋", "點格棋", "diangeqi", "dgq", "Dots and Boxes"])
  assert.equal(ids(query)[0], "game-dots-and-boxes");
for (const query of ["中国跳棋", "中國跳棋", "zgtq", "Chinese Checkers"])
  assert.equal(ids(query)[0], "game-chinese-checkers");
assert.deepEqual(qi.slice(0, chess.length), chess);
assert.ok(qi.indexOf("game-billiards") >= chess.length);
const cards = filterIds([
  "game-twenty-four",
  "game-uno",
  "game-spider-solitaire",
  "game-paodekuai",
  "game-doudizhu",
]);
for (const query of ["卡牌", "纸牌", "紙牌", "zhipai", "ka pai"])
  assert.deepEqual(ids(query), cards);
for (const query of ["sao lei", "cai di lei", "cdl"])
  assert.ok(ids(query).includes("game-minesweeper"));
for (const query of ["taiqiu", "zhuoqiu"])
  assert.ok(ids(query).includes("game-billiards"));
assert.equal(ids(" ＵＮＯ ")[0], "game-uno");
assert.equal(ids("2048")[0], "game-2048");
for (const query of ["24点", "二十四點", "Make 24", "ershisidian"])
  assert.equal(ids(query)[0], "game-twenty-four");
for (const query of ["数方", "數方", "四角切割", "Shikaku", "shufang"])
  assert.equal(ids(query)[0], "game-shikaku");
for (const query of [
  "点灯",
  "點燈",
  "电灯",
  "電燈",
  "Akari",
  "Light Up",
  "diandeng",
])
  assert.equal(ids(query)[0], "game-akari");
for (const query of [
  "皇后",
  "皇后解谜",
  "皇后解謎",
  "皇后谜题",
  "皇后謎題",
  "Queens",
  "huanghou",
])
  assert.equal(ids(query)[0], "game-queens");
for (const query of ["一笔画", "數字一筆畫", "Number Path", "yibihua"])
  assert.equal(ids(query)[0], "game-number-path");
assert.deepEqual(ids("完全不存在的游戏"), []);
assert.equal(searchGames(app.entries, "　 ", title), app.entries);
console.log(
  "Game search verified against the catalog and all six interface languages.",
);
