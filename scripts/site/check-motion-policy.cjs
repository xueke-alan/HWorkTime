"use strict";
const fs = require("node:fs");
const path = require("node:path");

const webAsset = /\.(?:[cm]?[jt]sx?|css|less|s[ac]ss|x?html?|svg|xml)$/i;
const motionPreference =
  /\bprefers[-_]?reduced[-_]?motion\b|\bdata-reduced-motion\b|\bworktime:motionchange\b/i;

function checkMotionPolicy(root, entries = ["."]) {
  const violations = [];
  function inspect(file) {
    if (!webAsset.test(file)) return;
    const match = motionPreference.exec(fs.readFileSync(file, "utf8"));
    if (match) violations.push(`${path.relative(root, file)} (${match[0]})`);
  }

  for (const entry of entries) {
    const source = path.join(root, entry);
    if (!fs.statSync(source).isDirectory()) {
      inspect(source);
      continue;
    }
    for (const file of fs.readdirSync(source, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (file.isFile()) inspect(path.join(file.parentPath, file.name));
    }
  }

  if (violations.length)
    throw new Error(
      `Site animations must be independent of the system motion preference. Found in:\n${violations.sort().join("\n")}`,
    );
  console.log(
    "Verified site animations are independent of the system motion preference.",
  );
}

if (require.main === module)
  checkMotionPolicy(path.resolve(process.argv[2] || "_site"));

module.exports = { checkMotionPolicy };
