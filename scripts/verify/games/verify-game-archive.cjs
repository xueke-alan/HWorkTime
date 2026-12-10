"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { unit } = require("./verify-game-archive-unit.cjs");
const root = path.resolve(__dirname, "../../..");
const siteRoot =
  process.argv[2] && !process.argv[2].startsWith("--")
    ? path.resolve(process.argv[2])
    : root;
async function ui() {
  require("../../lib/browser-test-setup.cjs");
  const { launchGame } = require("../../lib/game-test-helpers.cjs");
  const {
    downloadBackup,
    importBackupFile,
  } = require("../../lib/backup-test-file.cjs");
  const { pathToFileURL } = require("node:url");
  const { chromium } = require("playwright");
  const browser = await chromium.launch({
    channel: process.env.WORKTIME_BROWSER_CHANNEL || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(/^https?:/, (route) => route.abort());
    await page.goto(pathToFileURL(path.join(siteRoot, "index.html")).href);
    const ready = () =>
      page.waitForFunction(
        () => document.documentElement.dataset.appState === "ready",
      );
    const launch = async () => {
      await page.waitForFunction(() => WorkTimeApp.services.assets.whenIdle());
      await page.evaluate(() => WorkTimeApp.ui.dateInfo.selectTab("games"));
      await page.locator('#gamesPanel [data-game="game-2048"]').waitFor();
      await launchGame(page, "game-2048");
    };
    await ready();
    const key = "worktime.games.2048.v1";
    await page.evaluate((key) => {
      const state = {
        board: [2, 2, 4, 0, ...Array(12).fill(0)],
        score: 0,
        continued: false,
      };
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          state,
          previous: null,
          best: 0,
        }),
      );
    }, key);
    await launch();
    await page.keyboard.press("ArrowLeft");
    const score = page.locator("[data-puzzle-score]");
    const best = page.locator("[data-puzzle-best]");
    const saved = () =>
      page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    await page.waitForFunction(
      () => document.querySelector("[data-puzzle-score]")?.textContent === "4",
    );
    const original = await saved();
    assert.equal(original.state.score, 4);
    assert.equal(original.best, 4);
    await page.reload();
    await ready();
    await launch();
    assert.equal(await score.textContent(), "4");
    assert.equal(await best.textContent(), "4");
    const { elapsed: originalElapsed, ...originalProgress } = original;
    const { elapsed: reloadedElapsed, ...reloadedProgress } = await saved();
    assert.deepEqual(reloadedProgress, originalProgress);
    assert.ok(reloadedElapsed >= originalElapsed);
    await page.locator("#gameExitButton").click();
    await page.locator("#gameShell").waitFor({ state: "hidden" });
    const persisted = await saved();

    const restore = page.locator("#restoreDialog");
    const workBackup = await page.evaluate(() =>
      JSON.stringify(
        WorkTimeApp.services.archive.encode(
          WorkTimeApp.domain.state.defaultState(),
        ),
      ),
    );
    await importBackupFile(page, workBackup);
    await restore.waitFor();
    const backup = await downloadBackup(page);
    await restore.locator('[data-close="restoreDialog"]').click();
    await restore.waitFor({ state: "hidden" });
    const rejected = await page.evaluate(
      (save) =>
        "WORKTIME:GAMES:1:JSON:" +
        JSON.stringify({
          type: WorkTimeApp.services.gameArchive.TYPE,
          version: 1,
          exportedAt: new Date().toISOString(),
          games: { "game-2048": { ...save, best: 128 } },
        }),
      original,
    );
    const unsupported = await page.evaluate(() =>
      WorkTimeApp.i18n.t("gameArchive.gameOnly"),
    );
    await importBackupFile(page, rejected);
    await page
      .locator("#feedbackList .tone-error")
      .getByText(unsupported, {
        exact: false,
      })
      .waitFor({ state: "attached" });
    assert.equal(await page.locator("#restoreDialog").isVisible(), false);
    assert.deepEqual(await saved(), persisted);

    await page.evaluate((key) => localStorage.removeItem(key), key);
    await importBackupFile(page, backup);
    await page.locator("#restoreDialog").waitFor({ state: "visible" });
    await page.locator("#confirmRestore").click();
    await page.locator("#restoreDialog").waitFor({ state: "hidden" });
    const restored = await saved();
    assert.deepEqual(restored.state, original.state);
    assert.deepEqual(restored.previous, original.previous);
    assert.equal(restored.best, original.best);
    assert.equal(restored.elapsed, persisted.elapsed);
    await launch();
    assert.equal(await score.textContent(), "4");
    assert.equal(await best.textContent(), "4");
    assert.deepEqual(errors, []);
    console.log(
      "2048 reload and full restore passed. Legacy game-only backup left saves intact.",
    );
  } finally {
    await browser.close();
  }
}

(async () => {
  await unit();
  if (!process.argv.includes("--unit")) await ui();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
