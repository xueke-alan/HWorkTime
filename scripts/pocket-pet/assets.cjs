"use strict";
const fs = require("node:fs");
const path = require("node:path");

const directory = "assets/vendor/pocket-companion";

const isLocalMedia = (name) =>
  /^(?:resources\/(?:img|sounds|font)\/|main-menu-icons\.png$)/.test(name);

function pocketMediaFilter(root) {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, directory, "asset-list.json"), "utf8"),
  );
  const { ready } = JSON.parse(
    fs.readFileSync(path.join(root, directory, "media.json"), "utf8"),
  );
  return (file) => {
    const normalized = file.split(path.sep).join("/");
    if (!normalized.startsWith(directory + "/")) return true;
    const name = normalized.slice(directory.length + 1);
    if (isLocalMedia(name))
      return (
        ready &&
        (name === "main-menu-icons.png" || Object.hasOwn(manifest, name))
      );
    if (name.startsWith("src/libs/font-awesome/webfonts/"))
      return Object.hasOwn(manifest, name);
    return true;
  };
}

module.exports = { directory, isLocalMedia, pocketMediaFilter };
