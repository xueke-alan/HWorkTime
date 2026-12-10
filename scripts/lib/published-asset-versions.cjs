"use strict";
const assert = require("node:assert/strict");
const acorn = require("acorn");
const vm = require("node:vm");

function publishedAssetVersions(source) {
  const script = acorn.parse(source, { ecmaVersion: "latest" });
  const registration = script.body.find(
    (node) =>
      node.type === "ForOfStatement" &&
      source.slice(node.body.start, node.body.end).includes("assetVersions"),
  );
  assert(registration, "Published asset versions must be registered");
  const assetVersions = {};
  vm.runInNewContext(source.slice(registration.start, registration.end), {
    WorkTimeApp: { data: { assetVersions } },
  });
  return assetVersions;
}

module.exports = { publishedAssetVersions };
