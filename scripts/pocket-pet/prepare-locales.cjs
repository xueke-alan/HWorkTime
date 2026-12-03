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

function preparePocketLocales(root, write) {
  const read = (file) =>
    JSON.parse(fs.readFileSync(path.join(root, directory, file), "utf8"));
  const dictionary = read("zh-CN.json");
  const reviewed = read("zh-CN-reviewed.json");
  for (const [locale, target] of [
    ["zh-TW", "twp"],
    ["zh-HK", "hk"],
  ]) {
    const convert = Converter({ from: "cn", to: target });
    const entries = (source) =>
      Object.fromEntries(
        Object.entries(source).map(([key, value]) => [key, convert(value)]),
      );
    write(
      directory + "/" + locale + ".json",
      JSON.stringify({
        dictionary: entries(dictionary),
        reviewed: { ...entries(reviewed), ...regional[locale] },
      }) + "\n",
    );
  }
}

module.exports = { preparePocketLocales };
