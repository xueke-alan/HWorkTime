"use strict";
require("../../lib/browser-test-setup.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { launchGame } = require("../../lib/game-test-helpers.cjs");

const languages = ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"];

async function checkNameOrder(menu) {
  const { names, locale } = await menu.evaluate((panel) => ({
    names: [...panel.querySelectorAll(".game-menu-entry")].map((element) =>
      ["game-nonogram", "game-queens"].includes(element.dataset.game)
        ? WorkTimeApp.i18n.t("games.sudoku.name")
        : element.dataset.game === "game-memory"
          ? WorkTimeApp.i18n.t("games.link.name")
          : element.dataset.game === "game-chess"
            ? WorkTimeApp.i18n.t("games.xiangqi.name")
            : ["game-reversi", "game-draughts"].includes(element.dataset.game)
              ? WorkTimeApp.i18n.t("games.gomoku.name")
              : element.querySelector(".game-menu-name").textContent,
    ),
    locale: WorkTimeApp.i18n.locale,
  }));
  assert.deepEqual(
    names,
    [...names].sort(new Intl.Collator(locale, { numeric: true }).compare),
    "Games follow localized name order",
  );
}

async function checkLayout(menu, context) {
  await checkNameOrder(menu);
  const result = await menu.evaluate((panel) => {
    const list = panel.querySelector(".game-menu-list");
    const detail = panel.querySelector(".game-menu-detail");
    const header = panel.querySelector(".game-menu-header");
    const title = header.querySelector("h2");
    const panelBounds = panel.getBoundingClientRect();
    const listBounds = list.getBoundingClientRect();
    const detailBounds = detail.getBoundingClientRect();
    const headerTop = header.getBoundingClientRect().top;
    const detailTop = detail.scrollTop;
    const titleBounds = title.getBoundingClientRect();
    const description = detail.querySelector(".game-menu-description");
    const play = detail.querySelector(".game-menu-play");
    const trophies = detail.querySelector(".game-menu-trophies");
    const text = description.textContent;
    description.textContent = "Short.";
    const shortHeight = description.getBoundingClientRect().height;
    const playOffset = play.offsetTop;
    const trophyOffset = trophies?.offsetTop;
    description.textContent = "A longer game description. ".repeat(30);
    const stableDescription =
      description.getBoundingClientRect().height === shortHeight &&
      description.scrollHeight > description.clientHeight &&
      play.offsetTop === playOffset &&
      trophies?.offsetTop === trophyOffset;
    description.textContent = text;
    list.scrollTop = list.scrollHeight;
    const listScrolled = list.scrollTop;
    detail.scrollTop = detail.scrollHeight;
    const result = {
      stableDescription,
      split:
        listBounds.right <= detailBounds.left + 1 &&
        Math.abs(listBounds.top - detailBounds.top) < 1 &&
        listBounds.width > 0 &&
        detailBounds.width > 0,
      titleFits: titleBounds.right <= panelBounds.right,
      titleOnly: header.querySelector("button") === null,
      scrollable:
        (list.scrollHeight <= list.clientHeight || listScrolled > 0) &&
        (detail.scrollHeight <= detail.clientHeight ||
          detail.scrollTop > detailTop) &&
        list.scrollTop === listScrolled &&
        header.getBoundingClientRect().top === headerTop,
      horizontalOverflow: [panel, list, detail, ...list.children]
        .filter((element) => element.scrollWidth > element.clientWidth + 1)
        .map((element) => ({
          element: element.id || element.dataset.game || element.className,
          width: element.clientWidth,
          scrollWidth: element.scrollWidth,
        })),
    };
    list.scrollTop = 0;
    detail.scrollTop = 0;
    return result;
  });
  const { horizontalOverflow, ...checks } = result;
  assert.ok(
    Object.values(checks).every(Boolean) && horizontalOverflow.length === 0,
    JSON.stringify({ ...context, result }),
  );
  const selected = menu.locator('.game-menu-entry[aria-pressed="true"]');
  assert.equal(await selected.count(), 1);
  assert.equal(
    await menu.locator(".game-menu-detail h3").textContent(),
    await selected.textContent(),
  );
  const description = await menu
    .locator(".game-menu-description")
    .textContent();
  assert.ok(description && !description.startsWith("games."));
  assert.ok(await menu.locator(".game-menu-play").isVisible());
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.WORKTIME_BROWSER_CHANNEL || "msedge",
    headless: true,
  });
  const output = path.resolve("test-results/game-menu");
  fs.mkdirSync(output, { recursive: true });
  try {
    for (const viewport of [
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 740 },
    ]) {
      const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
      const errors = [];
      const gameRequests = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        if (
          /\/(?:games\/(?:2048|jump|snake|tank)(?:-rules)?\.js|css\/(?:2048|jump|snake|tank)\.css)(?:\?|$)/.test(
            request.url(),
          )
        )
          gameRequests.push(request.url());
      });
      await page.route(/^https?:/, (route) => route.abort());
      await page.goto(pathToFileURL(path.resolve("index.html")).href);
      await page.waitForFunction(
        () => document.documentElement.dataset.appState === "ready",
      );
      await page.locator("#date-tab-games").click();
      const sidebar = page.locator("#gamesPanel");
      const shell = page.locator("#gameShell");
      const entries = sidebar.locator(".game-menu-entry");
      const play = sidebar.locator(".game-menu-play");
      await entries.first().waitFor();
      assert.equal(
        await entries.count(),
        await page.evaluate(() => WorkTimeApp.games.list().length),
      );
      assert.equal(await entries.first().getAttribute("aria-pressed"), "true");
      assert.equal(await sidebar.locator(".game-menu-progress").count(), 0);
      await sidebar.locator('[data-game="game-2048"]').click();
      const trophies = sidebar.locator(".game-menu-trophy");
      const trophyNote = sidebar.locator(".game-menu-trophy-note");
      assert.equal(await trophyNote.count(), 0);
      assert.deepEqual(
        await trophies.evaluateAll((buttons) =>
          buttons.map((button) => button.dataset.tier),
        ),
        ["bronze", "gold", "silver"],
      );
      assert.equal(await sidebar.locator('[data-unlocked="false"]').count(), 3);
      if (viewport.width === 320) {
        const gold = sidebar.locator('.game-menu-trophy[data-tier="gold"]');
        await gold.focus();
        await gold.hover();
        assert.equal(await page.getByRole("tooltip").count(), 0);
        await gold.click();
        assert.equal(await trophies.count(), 3);
        assert.equal(await gold.getAttribute("aria-pressed"), "true");
        assert.equal(
          await sidebar.locator(".game-menu-description").count(),
          1,
        );
        assert.equal(await play.count(), 1);
        assert.equal(
          await sidebar.locator(".game-menu-intro").getAttribute("aria-hidden"),
          "true",
        );
        assert.equal(
          await sidebar
            .locator(".game-menu-detail-header .game-menu-artwork")
            .count(),
          1,
        );
        assert.match(
          await sidebar
            .locator(".game-menu-trophy-condition")
            .last()
            .textContent(),
          /8192/,
        );
        assert.equal(await sidebar.locator(".game-menu-detail h3").count(), 1);
        await page.evaluate(() => {
          const key = WorkTimeApp.services.gameArchive.keys["game-2048"];
          localStorage.setItem(
            key,
            JSON.stringify({
              version: 1,
              state: {
                board: [2, 2, ...Array(14).fill(0)],
                score: 0,
                continued: false,
              },
              best: 0,
              previous: null,
              achievements: ["bronze", "silver", "gold"],
            }),
          );
          window.dispatchEvent(new StorageEvent("storage", { key }));
        });
        await sidebar
          .locator('[data-tier="gold"][data-unlocked="true"]')
          .waitFor();
        assert.equal(
          await sidebar.locator('[data-unlocked="true"]').count(),
          3,
        );
        await gold.click();
        assert.equal(await trophies.count(), 3);
        await sidebar.locator('[data-game="game-2048"]').click();
        assert.equal(await trophies.count(), 3);
        assert.equal(
          await sidebar.locator(".game-menu-trophy-condition").count(),
          0,
        );
        assert.ok(await play.isVisible());
        await page.evaluate(() => {
          const key = WorkTimeApp.services.gameArchive.keys["game-2048"];
          localStorage.removeItem(key);
          window.dispatchEvent(new StorageEvent("storage", { key }));
        });
      }
      await sidebar.locator('[data-game="game-jump"]').click();
      assert.equal(await trophies.count(), 0);
      assert.equal(
        await trophyNote.textContent(),
        await page.evaluate(() =>
          WorkTimeApp.i18n.t("games.achievements.notAvailable"),
        ),
      );
      await entries.first().click();

      await entries.first().focus();
      await page.keyboard.press("ArrowDown");
      assert.equal(
        await entries.nth(1).evaluate((el) => el === document.activeElement),
        true,
      );
      await page.keyboard.press("ArrowUp");
      assert.equal(
        await entries.first().evaluate((el) => el === document.activeElement),
        true,
      );
      await page.keyboard.press("End");
      assert.equal(
        await entries.last().evaluate((el) => el === document.activeElement),
        true,
      );
      assert.equal(await entries.last().getAttribute("aria-pressed"), "true");
      const selectedId = await entries.last().getAttribute("data-game");
      await page.keyboard.press("Tab");
      assert.equal(
        await play.evaluate((el) => el === document.activeElement),
        true,
      );

      for (const language of languages) {
        await page.evaluate((id) => WorkTimeApp.i18n.setLanguage(id), language);
        await checkLayout(sidebar, { viewport, language, menu: "sidebar" });
        assert.equal(
          await sidebar
            .locator(`[data-game="${selectedId}"]`)
            .getAttribute("aria-pressed"),
          "true",
        );
        assert.equal(
          await play.evaluate((el) => el === document.activeElement),
          true,
        );
      }
      // Daily automatic backups may load rules for archive validation, while
      // browsing the menu must still avoid loading game implementations.
      assert.deepEqual(
        gameRequests.filter((url) => !url.includes("-rules.js")),
        [],
      );
      assert.equal(await shell.getAttribute("data-state"), "closed");

      await page.evaluate(() => WorkTimeApp.i18n.setLanguage("zh-CN"));
      await entries.last().focus();
      await page.keyboard.press("Home");
      assert.equal(await entries.first().getAttribute("aria-pressed"), "true");
      await sidebar.screenshot({
        path: path.join(output, `${viewport.width}.png`),
      });
      await page.keyboard.press("Enter");
      await page.locator(".game-2048").waitFor();
      await page.locator('#gameShell[data-state="open"]').waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await shell.getAttribute("data-state"), "open");
      assert.ok(await page.locator(".game-2048").isVisible());
      assert.equal(await shell.locator(".game-library").count(), 0);
      assert.ok(gameRequests.every((url) => !url.endsWith("/snake.js")));
      await page.evaluate(() => WorkTimeApp.i18n.setLanguage("ko"));
      const nameOrder = await entries.evaluateAll((buttons) =>
        buttons.map((button) => button.dataset.game),
      );
      await launchGame(page, "game-snake");
      await page.locator(".game-snake").waitFor();
      await page.locator("#gameExitButton").click();
      await page.locator('#gameShell[data-state="closed"]').waitFor({
        state: "attached",
      });
      assert.deepEqual(
        await entries.evaluateAll((buttons) =>
          buttons.map((button) => button.dataset.game),
        ),
        nameOrder,
        "Playing a game leaves the sidebar in name order",
      );
      assert.equal(
        await sidebar
          .locator('[data-game="game-snake"]')
          .getAttribute("aria-pressed"),
        "true",
      );
      await page.evaluate(() => {
        localStorage.setItem(
          "worktime.games.usage.v1",
          JSON.stringify({
            "game-jump": { count: 99999, lastPlayed: Date.now() },
          }),
        );
      });
      await page.reload();
      await page.waitForFunction(
        () => document.documentElement.dataset.appState === "ready",
      );
      await page.evaluate(() => WorkTimeApp.i18n.setLanguage("ko"));
      assert.deepEqual(
        await sidebar
          .locator(".game-menu-entry")
          .evaluateAll((buttons) =>
            buttons.map((button) => button.dataset.game),
          ),
        nameOrder,
        "Name order persists across reloads and ignores old play history",
      );
      await checkNameOrder(sidebar);
      assert.deepEqual(errors, []);
      console.log(
        `${viewport.width}px: six languages, split layout, scrolling, keyboard, and sidebar launch passed.`,
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
