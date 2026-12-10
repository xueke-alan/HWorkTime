"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { unit } = require("./verify-offline-shell-unit.cjs");
const root = path.resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ||
    path.join(__dirname, "../../.."),
);
async function browser() {
  require("../../lib/browser-test-setup.cjs");
  const { chromium } = require("playwright");
  const { startupServer } = require("../../lib/startup-test-server.cjs");
  const server = await startupServer(root);
  let instance;
  try {
    instance = await chromium.launch({
      channel: process.env.WORKTIME_BROWSER_CHANNEL || "msedge",
      headless: true,
    });
    const context = await instance.newContext({
      locale: "zh-CN",
      reducedMotion: "reduce",
    });
    // Simulate going offline before the deferred settings runtime is warmed.
    await context.addInitScript(() => {
      window.requestIdleCallback = () => 1;
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Engine caches have independent tests; keep this test focused on the installed shell.
    await context.route(
      /\/assets\/vendor\/(pikafish|utttai|rapfi|misty-jungle)\//,
      (route) => route.abort(),
    );
    await page.goto(server.url);
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.appState === "ready" &&
        !document.documentElement.classList.contains("app-loading"),
    );
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.equal(
      await page.locator('script[src*="secondary-runtime.min.js"]').count(),
      0,
    );
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.appState === "ready" &&
        !document.documentElement.classList.contains("app-loading"),
    );
    assert.ok((await page.locator(".day[data-date]").count()) >= 28);
    const settings = page.locator("#settingsPane");
    const settingsButton = page.locator("#pageSettingsOpen");
    await settingsButton.click();
    await page
      .locator('#settingsPane:visible, [data-secondary-status="failed"]')
      .first()
      .waitFor();
    assert.equal(
      await settings.isVisible(),
      true,
      "settings must open offline before the secondary runtime has warmed",
    );
    await settingsButton.click();
    await settings.waitFor({ state: "hidden" });
    await require("../../lib/workspace-menu-test-helpers.cjs").selectWorkspaceCommand(
      page,
      "analysis",
    );
    await page.locator("#analysisPlot").waitFor({ state: "visible" });
    assert.equal(
      await page.locator('link[href*="analysis-view.css"]').count(),
      1,
    );
    assert.deepEqual(errors, []);
    console.log(
      "HTTP shell installed, reloaded offline and opened deferred settings and analysis: " +
        root,
    );
  } finally {
    await instance?.close();
    await server.close();
  }
}
async function verify() {
  await unit();
  if (!process.argv.includes("--unit")) await browser();
}
if (require.main === module)
  verify().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
module.exports = { unit };
