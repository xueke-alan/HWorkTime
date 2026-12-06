"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { directory } = require("./assets.cjs");

function prepareOffline(root, write) {
  const read = (name) =>
    fs
      .readFileSync(path.join(root, directory, name), "utf8")
      .replace(/\r\n/g, "\n");
  const json = (name) => JSON.parse(read(name));
  const boot = read("boot.js");
  const hash = crypto.createHash("sha256").update(boot).digest("base64");
  const frame = read("index.html")
    .replace(
      "script-src 'self'",
      "script-src 'self' file: 'sha256-" + hash + "'",
    )
    .replace("font-src 'self'", "font-src 'self' file:")
    .replace(
      '<link rel="stylesheet" href="embedded.css" />',
      '<style id="embedded-style">' +
        read("embedded.css").replaceAll("../../fonts/", "assets/fonts/") +
        "</style>",
    )
    .replace(
      '<script src="boot.js"></script>',
      () => "<script>" + boot + "</script>",
    );
  const manifest = Object.fromEntries(
    Object.entries(json("asset-list.json")).filter(([name]) =>
      name.startsWith("resources/"),
    ),
  );
  const edition = crypto
    .createHash("sha256")
    .update(JSON.stringify(manifest))
    .digest("hex");
  const data = {
    frame,
    edition,
    manifest,
    resources: {
      "media.json": json("media.json"),
      "screen.html": read("screen.html"),
      "scripts.json": json("scripts.json"),
    },
    styles: Object.fromEntries(
      [
        "themes.css",
        "styles.css",
        "src/libs/font-awesome/css/fontawesome.min.css",
        "src/libs/font-awesome/css/solid.min.css",
      ].map((name) => [name, read(name)]),
    ),
  };
  write(
    directory + "/offline-data.js",
    "WorkTimeApp.games.pocketOfflineData=" + JSON.stringify(data) + ";\n",
  );
  for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    const words =
      locale === "en"
        ? {}
        : locale === "zh-CN"
          ? {
              dictionary: json("zh-CN.json"),
              reviewed: json("zh-CN-reviewed.json"),
              names: json("zh-CN-names.json"),
              letterCorpus: json("zh-CN-letters.json"),
            }
          : ["ja", "ko"].includes(locale)
            ? {
                reviewed: json(locale + ".json"),
              }
            : json(locale + ".json");
    write(
      directory + "/offline-" + locale + ".js",
      "WorkTimeApp.games.pocketOfflineWords ||= {};\n" +
        "WorkTimeApp.games.pocketOfflineWords[" +
        JSON.stringify(locale) +
        "]=" +
        JSON.stringify(words) +
        ";\n",
    );
  }
  const zip = fs.readFileSync(
    require.resolve("jszip/dist/jszip.min.js"),
    "utf8",
  );
  const license = fs
    .readFileSync(require.resolve("jszip/LICENSE.markdown"), "utf8")
    .replace(/\r\n/g, "\n")
    .split("\nGPL version 3")[0]
    .trimEnd();
  write(
    directory + "/zip-runtime.js",
    "/*\n" +
      license +
      "\n*/\n" +
      "(() => { const module = { exports: {} }, exports = module.exports;\n" +
      zip +
      "\nglobalThis.PocketPetZip = module.exports; })();\n",
  );
}
module.exports = { prepareOffline };
