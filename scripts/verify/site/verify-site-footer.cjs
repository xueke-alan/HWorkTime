"use strict";
require("../../lib/browser-test-setup.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { runtimeServer } = require("../../lib/runtime-test-helpers.cjs");
const { launchGame } = require("../../lib/game-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const site = path.resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) || root,
);

(async () => {
  const server = process.argv.includes("--preview")
    ? { url: "http://127.0.0.1:4173/HWorkTime/", close: async () => {} }
    : process.argv.includes("--http")
      ? await runtimeServer(site)
      : null;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(
      (server?.url || pathToFileURL(path.join(site, "index.html")).href) +
        "#dev",
    );
    if (process.argv.includes("--preview")) await page.reload();
    await page.waitForFunction(
      () => document.documentElement.dataset.appState === "ready",
    );
    const calendarFooter = page.locator(".calendar-footer");
    assert(await calendarFooter.locator(".site-meta").count());
    assert.equal(
      await calendarFooter.locator(".site-audio-activity").count(),
      0,
    );
    await page.evaluate(() => WorkTimeApp.ui.vocabulary.open());
    assert.equal(await page.locator(".vocabulary-speech-activity").count(), 0);
    await launchGame(page, "game-2048");

    async function verifyShell(id, contentSelector) {
      await page.locator(`${id}[data-state="open"]`).waitFor();
      const footer = page.locator(`${id} > .workspace-footer`);
      assert.equal(await footer.count(), 1);
      assert(await footer.isVisible());
      assert.equal(await footer.locator(".site-audio-activity").count(), 0);
      assert.equal(await footer.locator("[id]").count(), 0);
      await page.mouse.move(0, 0);
      assert.equal(
        await footer
          .locator(".site-meta")
          .evaluate((el) => getComputedStyle(el).opacity),
        "0.6",
      );
      await footer.hover();
      await page.waitForTimeout(200);
      assert.equal(
        await footer
          .locator(".site-meta")
          .evaluate((el) => getComputedStyle(el).opacity),
        "1",
      );
      await page.mouse.move(0, 0);
      await footer.locator("a").focus();
      await page.waitForTimeout(200);
      assert.equal(
        await footer
          .locator(".site-meta")
          .evaluate((el) => getComputedStyle(el).opacity),
        "1",
      );
      const bounds = await footer.boundingBox();
      const content = await page
        .locator(`${id} ${contentSelector}`)
        .boundingBox();
      assert(
        content.y + content.height <= bounds.y + 1,
        "Footer must not cover content",
      );
      const shell = await page.locator(id).boundingBox();
      assert(bounds.y + bounds.height <= shell.y + shell.height + 1);
    }

    async function verifyInlineShell(id) {
      const shell = page.locator(`${id}[data-state="open"]`);
      await shell.waitFor();
      assert.equal(await shell.locator("footer").count(), 0);
      assert.equal(await calendarFooter.count(), 1);
      assert(await calendarFooter.isVisible());
      const content = await shell.boundingBox();
      const footer = await calendarFooter.boundingBox();
      assert(content.y + content.height <= footer.y + 1);
    }

    await verifyInlineShell("#gameShell");
    await page.locator("#gameExitButton").click();
    await page.locator("#gameShell").waitFor({ state: "hidden" });
    await page.evaluate(() => WorkTimeApp.ui.typing.open());
    await verifyShell("#typingDialog", ".typing-main");
    await page.locator("#typingExitButton").click();
    await page.locator("#typingDialog").waitFor({ state: "hidden" });
    await page.evaluate(() => WorkTimeApp.ui.music.open());
    await verifyInlineShell("#musicDialog");
    fs.mkdirSync(path.join(root, ".cache/footer"), { recursive: true });
    await page.screenshot({ path: path.join(root, ".cache/footer/music.png") });
    await page.evaluate(() => WorkTimeApp.ui.music.close());
    await page.locator("#musicDialog").waitFor({ state: "hidden" });
    const hasReader = fs.existsSync(
      path.join(site, "assets/js/ui/reader-runtime.min.js"),
    );
    // Published builds intentionally omit the dormant reading workspace.
    if (hasReader) {
      await page.evaluate(async () => {
        await WorkTimeApp.services.assets.style("assets/css/reader.css");
        await WorkTimeApp.services.assets.script(
          "assets/js/ui/reader-runtime.min.js",
        );
        await WorkTimeApp.ui.reader.open();
      });
      await verifyShell("#readerDialog", ".reader-main");
      await page.locator("#readerFullscreen").click();
      await page.waitForFunction(() => !!document.fullscreenElement);
      assert(await page.locator("#readerDialog .workspace-footer").isVisible());
      await page.evaluate(() => document.exitFullscreen());
    } else {
      await page.evaluate(() => WorkTimeApp.ui.typing.open());
      await verifyShell("#typingDialog", ".typing-main");
    }
    const activeShell = hasReader ? "#readerDialog" : "#typingDialog";
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const footer = await page
      .locator(`${activeShell} .workspace-footer`)
      .boundingBox();
    assert(footer.x >= 0 && footer.x + footer.width <= 391);
    assert(footer.y + footer.height <= 845);
    assert.deepEqual(errors, []);
    console.log(
      "Shared footer identity, expanded modes, hover/focus and narrow layout verified.",
    );
    await context.close();
  } finally {
    await browser.close();
    await server?.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
