"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..");

function fixture({ deferred = false, oaUrl = "https://example.com/oa" } = {}) {
  const elements = new Map(
    [
      "importOpen",
      "importOASite",
      "sourceOpen",
      "oaShortcut",
      "importDialog",
    ].map((id) => [id, Object.assign(new EventTarget(), { dataset: {} })]),
  );
  const element = (id) => elements.get(id);
  const dialog = element("importDialog");
  const document = new EventTarget();
  const window = new EventTarget();
  const focus = (value) => {
    document.hasFocus = () => value;
    window.dispatchEvent(new Event(value ? "focus" : "blur"));
  };
  document.hasFocus = () => true;
  window.open = () => focus(false);

  const reads = [];
  const controller = {
    openImport: () => (dialog.open = true),
    readReturnedClipboard: (valid) => reads.push(valid),
    editOALink() {},
  };
  const { promise: loading, resolve: release } = Promise.withResolvers();
  const context = vm.createContext({ document, window, Event, URL });
  const run = (file) =>
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
      filename: file,
    });
  run("assets/js/namespace.js");
  run("assets/js/ui/elements.js");
  run("assets/js/controllers/secondary.js");
  const app = vm.runInContext("WorkTimeApp", context);
  app.ui.workspaceViews = { oaActions: {} };
  const manager = app.ui.secondaryControllers;
  const register = manager.register;
  manager.register = (...args) => {
    const record = register(...args);
    if (!deferred) record.value = controller;
    return record;
  };
  app.services.assets = { script: () => loading };
  app.i18n = { t: (key) => key };
  app.ui.secondary.imports = () => ({ bind() {}, ...controller });
  const noticeElement = () => ({
    dataset: {},
    style: {},
    setAttribute() {},
    append() {},
    remove() {},
  });
  document.createElement = noticeElement;
  document.body = noticeElement();
  context.HTMLElement = class {};
  context.innerWidth = 1280;
  context.innerHeight = 800;
  app.ui
    .createImportController({
      element,
      model: { state: { oaUrl } },
      actions: { finishSidebarNavigation() {} },
    })
    .bind();
  return {
    click: (id) => element(id).onclick(),
    dialog,
    focus,
    reads,
    shortcut: app.ui.workspaceViews.oaActions.shortcut,
    async release() {
      release();
      await new Promise(setImmediate);
    },
  };
}

async function main() {
  const manual = fixture();
  manual.click("importOpen");
  assert.equal(manual.dialog.open, true);
  manual.focus(false);
  manual.focus(true);
  manual.shortcut.open();
  manual.focus(true);
  assert.equal(manual.reads.length, 0);

  const website = fixture();
  website.click("importOASite");
  assert.equal(website.dialog.open, true);
  assert.equal(website.reads.length, 0);
  website.focus(true);
  website.focus(false);
  website.focus(true);
  assert.equal(website.reads.length, 1);
  assert.equal(website.reads[0](), true);
  website.dialog.dispatchEvent(new Event("sidebar-hide"));
  assert.equal(website.reads[0](), false);

  const alternate = fixture();
  alternate.click("importOASite");
  alternate.dialog.dispatchEvent(new Event("sidebar-hide"));
  alternate.focus(true);
  assert.equal(alternate.reads.length, 0);

  const missing = fixture({ oaUrl: "" });
  missing.click("importOASite");
  missing.focus(false);
  missing.focus(true);
  assert.equal(missing.reads.length, 0);

  for (const replaced of [false, true]) {
    const cold = fixture({ deferred: true });
    cold.click("importOASite");
    if (replaced) cold.click("importOpen");
    cold.focus(true);
    assert.equal(cold.reads.length, 0);
    await cold.release();
    assert.equal(cold.dialog.open, true);
    assert.equal(cold.reads.length, replaced ? 0 : 1);
  }
  console.log("OA clipboard reads are limited to the right entry.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
