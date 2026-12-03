"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {
  archivePreviewWorkspace,
  previewArchive,
  previousPreviewSite,
} = require("./live-preview.cjs");

function createSiteStage(root) {
  const cache = path.resolve(root, ".cache");
  fs.mkdirSync(cache, { recursive: true });
  return fs.mkdtempSync(path.join(cache, "site-build-"));
}

function discardSiteStage(root, stage) {
  if (!fs.existsSync(stage)) return;
  const target = fs.realpathSync(stage);
  if (
    path.dirname(target) !== path.join(fs.realpathSync(root), ".cache") ||
    !path.basename(target).startsWith("site-build-")
  )
    throw Error("Unexpected staging directory");
  fs.rmSync(target, { recursive: true, force: true });
}

// Prepare and validate everything before replacing the site used by preview.
// Keep the last complete site available to its HTTP fallback during the swap.
function publishSite(root, stage) {
  root = path.resolve(root);
  const cache = path.join(root, ".cache");
  stage = path.resolve(stage);
  if (
    path.dirname(stage) !== cache ||
    !path.basename(stage).startsWith("site-build-") ||
    !fs.statSync(stage).isDirectory()
  )
    throw Error("Unexpected staging directory");
  const site = path.join(root, "_site");
  const previous = previousPreviewSite(root);
  if (path.dirname(previous) !== cache)
    throw Error("Unexpected previous site directory");
  archivePreviewWorkspace(site, previewArchive(root));
  // Both mutation targets are fixed, resolved children of this workspace.
  fs.rmSync(previous, { recursive: true, force: true });
  const existing = fs.existsSync(site);
  if (existing) fs.renameSync(site, previous);
  try {
    fs.renameSync(stage, site);
  } catch (error) {
    if (existing) fs.renameSync(previous, site);
    throw error;
  }
}

module.exports = { createSiteStage, discardSiteStage, publishSite };
