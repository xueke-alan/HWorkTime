"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const {
  runtimeServer,
  installRuntimeFixture,
} = require("../../lib/runtime-test-helpers.cjs");

async function main() {
  const server = await runtimeServer(path.resolve(__dirname, "../../.."));
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
    });
    await page.addInitScript(installRuntimeFixture);
    await page.goto(server.url);
    await page.waitForFunction(
      () => document.documentElement.dataset.appState === "ready",
    );
    let musicPanelHeight;
    async function minimize(feature) {
      const shell = feature === "reader" ? "readerDialog" : "musicDialog";
      await page.waitForFunction(
        (id) => document.getElementById(id).dataset.state === "open",
        shell,
      );
      if (feature === "reader")
        assert.equal(await page.locator("#readerFullscreen").count(), 0);
      await page
        .locator(feature === "reader" ? "#readerMinimize" : "#musicMinimize")
        .click();
      await page.waitForFunction(
        (id) => document.getElementById(id).dataset.state === "closed",
        shell,
      );
      const panel = page.locator(
        "#sidebarFunctions > .date-info-area > #" + feature + "Panel",
      );
      await panel.waitFor({ state: "visible" });
      const { height } = await panel.boundingBox();
      if (feature === "music") musicPanelHeight = height;
      else assert.equal(height, musicPanelHeight);
      if (feature === "reader")
        await page.waitForFunction(
          () =>
            document
              .querySelector("#readerMiniViewport")
              .getAttribute("aria-busy") === "false",
        );
    }
    await page.locator("#musicOpen").click();
    await page.locator("#musicMiniExpand").click();
    await minimize("music");
    await page.locator("#musicMiniExpand").click();
    await page.locator("#musicExitButton").click();
    await page.locator("#date-tab-tools").click();
    await page.locator("#readerOpen").click();
    await minimize("reader");
    await page.locator("#readerMiniExpand").click();
    await page
      .locator('#readerDialog [data-runtime-import="files"]')
      .setInputFiles({
        name: "Transition.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Reader transition preview.\n\n".repeat(400)),
      });
    await page.locator(".reader-book-open").first().click();
    await page.locator("#readerViewport iframe").waitFor();
    await minimize("reader");
    assert.deepEqual(
      await page
        .locator("#readerPanel .reader-mode-button:visible")
        .evaluateAll((buttons) => buttons.map((button) => button.id)),
      ["readerMiniSidebar", "readerMiniExpand"],
    );
    await page.locator("#readerMiniSidebar").click();
    await page.locator("#sidebarContent > #readerSidebarPanel").waitFor();
    await page.locator("#readerSidebarViewport iframe").waitFor();
    assert.equal(await page.locator("#readerPanel").isVisible(), false);
    assert.deepEqual(
      await page
        .locator("#readerSidebarPanel .reader-mode-button:visible")
        .evaluateAll((buttons) => buttons.map((button) => button.id)),
      ["readerMiniExpand"],
    );
    assert.equal(await page.locator(".reader-stage").count(), 1);
    await page.locator("#readerMiniExpand").click();
    await minimize("reader");
    assert.equal(await page.locator("#readerSidebarPanel").isVisible(), false);
    assert.equal(await page.locator("#readerMiniViewport iframe").count(), 1);
    console.log(
      "Music and reader share the bottom-right function area, including an empty reader and an open book.",
    );
  } finally {
    await browser.close();
    await server.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
