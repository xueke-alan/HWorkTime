"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { Converter } = require("opencc-js");
const { directory } = require("./assets.cjs");

const regional = {
  "zh-TW": { import: "匯入", export: "匯出" },
  "zh-HK": {
    import: "匯入",
    export: "匯出",
    default: "預設",
    settings: "設定",
    "system settings": "系統設定",
    "system settin…": "系統設定",
    "classic menu:": "經典選單：",
    "tap effects:": "點按效果：",
  },
};

const letterWords = {
  "zh-TW": {
    公交车: "公車",
    红薯: "地瓜",
    土豆: "馬鈴薯",
    自行车: "腳踏車",
    酸奶: "優格",
    地铁: "捷運",
    勺子: "湯匙",
    烤红薯: "烤地瓜",
  },
  "zh-HK": {
    公交车: "巴士",
    红薯: "番薯",
    土豆: "薯仔",
    自行车: "單車",
    酸奶: "乳酪",
    便当: "飯盒",
    勺子: "匙羹",
    烤红薯: "烤番薯",
  },
};

function preparePocketLocales(root, write) {
  const read = (file) =>
    JSON.parse(fs.readFileSync(path.join(root, directory, file), "utf8"));
  const dictionary = read("zh-CN.json");
  const reviewed = read("zh-CN-reviewed.json");
  const names = read("zh-CN-names.json");
  const letterCorpus = read("zh-CN-letters.json");
  const letterLexicon = new Set(
    letterCorpus.sentences.flatMap((sentence) =>
      sentence.slice(0, -1).split(" "),
    ),
  );
  const generator = fs.readFileSync(
    path.join(root, directory, "src/Utils.js"),
    "utf8",
  );
  const nameRoots = new Set(
    JSON.parse(generator.match(/const firstNames = (\[[^\r\n]+\]);/)[1]),
  );
  const suffixes = [
    ...generator
      .match(/const suffixes = (\[[^\r\n]+\]);/)[1]
      .matchAll(/'([^']+)'/g),
  ].map(([, suffix]) => suffix);
  for (const [table, expected] of [
    [names.roots, nameRoots],
    [names.suffixes, new Set(suffixes)],
  ]) {
    if (Object.keys(table).length !== expected.size)
      throw Error(
        "Pocket Companion name lexicon differs from the generated name pool",
      );
    for (const name of expected) {
      if (
        !Object.hasOwn(table, name) ||
        !/^[\p{Script=Han}]+(?:·[\p{Script=Han}]+)*$/u.test(table[name])
      )
        throw Error("Missing Pocket Companion name transliteration: " + name);
    }
  }
  for (const [locale, target] of [
    ["zh-TW", "twp"],
    ["zh-HK", "hk"],
  ]) {
    const convert = Converter({ from: "cn", to: target });
    const convertName = Converter({
      from: "cn",
      to: target === "twp" ? "tw" : "hk",
    });
    const entries = (source) =>
      Object.fromEntries(
        Object.entries(source).map(([key, value]) => [key, convert(value)]),
      );
    write(
      directory + "/" + locale + ".json",
      JSON.stringify({
        dictionary: entries(dictionary),
        reviewed: { ...entries(reviewed), ...regional[locale] },
        names: Object.fromEntries(
          Object.entries(names).map(([type, table]) => [
            type,
            Object.fromEntries(
              Object.entries(table).map(([name, value]) => [
                name,
                convertName(value),
              ]),
            ),
          ]),
        ),
        letterCorpus: {
          ...letterCorpus,
          labels: Object.fromEntries(
            [...letterLexicon].map((word) => [
              word,
              letterWords[locale][word] ?? convert(word),
            ]),
          ),
        },
      }) + "\n",
    );
  }
}

module.exports = { preparePocketLocales };
