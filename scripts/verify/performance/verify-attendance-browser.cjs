"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { startupServer } = require("../../lib/startup-test-server.cjs");

async function verifyYearDisplay(page, output) {
  const fits = [];
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(120);
    await page.locator("#monthTitle").click();
    await page.waitForFunction(
      () =>
        document.getElementById("yearPage").dataset.active === "true" &&
        !document.querySelector(".is-attendance-transition"),
    );
    for (const [index, detail] of [
      [0, false],
      [1, true],
    ]) {
      await page
        .locator("#yearViewToggle .ant-segmented-item")
        .nth(index)
        .click();
      await page.waitForFunction(
        (detail) =>
          document
            .getElementById("yearCalendar")
            .classList.contains("year-calendar-detail") === detail &&
          document.getElementById("yearViewToggle").dataset.transitioning !==
            "true",
        detail,
      );
      const fit = await page.locator("#yearCalendar").evaluate((e) => ({
        height: e.clientHeight,
        scroll: e.scrollHeight,
        bottom: e.getBoundingClientRect().bottom,
        last: e.lastElementChild.getBoundingClientRect().bottom,
        documentHeight: document.documentElement.scrollHeight,
        viewportHeight: innerHeight,
      }));
      assert.ok(
        fit.scroll <= fit.height + 1,
        `${width}×${height}: annual surface must fit without scrolling`,
      );
      assert.ok(
        fit.last <= fit.bottom + 1,
        "December must be fully inside the annual surface",
      );
      assert.ok(
        fit.documentHeight <= fit.viewportHeight + 1,
        "Desktop workspace must fit the viewport",
      );
      fits.push({ width, height, detail, ...fit });
      await page.screenshot({
        path: path.join(
          output,
          `fit-${width}-${height}-${detail ? "calendar" : "heatmap"}.png`,
        ),
      });
    }
    await page.locator("#monthTitle").click();
    await page.waitForFunction(
      () =>
        document.getElementById("monthPage").dataset.active === "true" &&
        !document.querySelector(".is-attendance-transition"),
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(100);
  async function rapid(selector) {
    return page.evaluate(async (selector) => {
      const root = document.querySelector(selector),
        labels = [...root.querySelectorAll(".ant-segmented-item")];
      if (!root.checkVisibility())
        throw Error(
          "Selector must be visible for the rapid-click audit: " + selector,
        );
      const samples = [],
        frames = [];
      const initial = labels.findIndex(
          (e) => e.querySelector("input")?.checked,
        ),
        history = [],
        snapshotErrors = [],
        phases = [];
      const localMotion = {
        samples: 0,
        pageFades: 0,
        numbers: [],
        notes: [],
        watermark: [],
      };
      let skips = 0;
      let running = true,
        paints = 0,
        pseudoAnimations = 0;
      const surface = document.getElementById("yearPage");
      const animateSurface = surface.animate.bind(surface);
      let cancelledSurfaces = 0;
      surface.animate = (frames, timing) => {
        const animation = animateSurface(frames, timing);
        const phase = {
          start: performance.now(),
          ready: performance.now(),
          end: 0,
          duration: timing.duration,
        };
        phases.push(phase);
        animation.finished.then(
          () => {
            phase.end = performance.now();
          },
          () => {
            cancelledSurfaces++;
          },
        );
        return animation;
      };
      const native = document.startViewTransition?.bind(document);
      if (native)
        document.startViewTransition = (callback) => {
          paints++;
          const t = native(callback);
          const phase = { start: performance.now(), ready: 0, end: 0 };
          phases.push(phase);
          const skip = t.skipTransition.bind(t);
          t.skipTransition = () => {
            skips++;
            skip();
          };
          t.finished.then(
            () => {
              phase.end = performance.now();
            },
            () => {},
          );
          t.ready.then(
            () => {
              phase.ready = performance.now();
              pseudoAnimations = Math.max(
                pseudoAnimations,
                document
                  .getAnimations()
                  .filter((a) => a.animationName?.includes("view-transition"))
                  .length,
              );
            },
            (e) => snapshotErrors.push(e.message),
          );
          return t;
        };
      const start = performance.now();
      function frame(t) {
        frames.push(t);
        if (selector === "#yearViewToggle") {
          const grid = document.getElementById("yearCalendar");
          const number = grid.querySelector(
            "[data-year-date] .year-day-number",
          );
          if (
            grid
              .getAnimations({ subtree: true })
              .some((a) => a.transitionProperty === "--year-number-shift")
          )
            localMotion.samples++;
          if (Number(getComputedStyle(surface).opacity) < 0.999)
            localMotion.pageFades++;
          localMotion.numbers.push(
            new DOMMatrix(getComputedStyle(number).transform).m42,
          );
          localMotion.notes.push(
            Number(
              getComputedStyle(
                number.parentElement.querySelector(".year-detail-cell"),
              ).opacity,
            ),
          );
          localMotion.watermark.push(
            Number(
              getComputedStyle(document.getElementById("yearWatermark"))
                .opacity,
            ),
          );
        }
        pseudoAnimations = Math.max(
          pseudoAnimations,
          document
            .getAnimations()
            .filter((a) => a.animationName?.includes("view-transition")).length,
        );
        const candidates = [
          ...root.querySelectorAll(
            ".ant-segmented-thumb,.ant-segmented-item-selected",
          ),
        ];
        samples.push({
          time: performance.now() - start,
          highlight: candidates.some((e) => {
            const s = getComputedStyle(e),
              p = getComputedStyle(e, "::before");
            return (
              Number(s.opacity) > 0.01 &&
              Number(p.opacity) > 0.01 &&
              p.content !== "none" &&
              p.backgroundColor !== "rgba(0, 0, 0, 0)"
            );
          }),
        });
        if (running) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
      for (let i = 0; i < 19; i++) {
        labels[i % 2 ? 0 : 1].click();
        await new Promise((r) => setTimeout(r, 40));
        history.push(
          labels.findIndex((e) => e.querySelector("input")?.checked),
        );
      }
      const clicksFinished = performance.now() - start;
      await new Promise((r) => setTimeout(r, 1000));
      const waitStarted = performance.now();
      while (
        root.dataset.transitioning === "true" &&
        performance.now() - waitStarted < 5000
      )
        await new Promise((r) => setTimeout(r, 16));
      running = false;
      surface.animate = animateSurface;
      if (native) document.startViewTransition = native;
      const deltas = frames
        .slice(1)
        .map((t, i) => t - frames[i])
        .sort((a, b) => a - b);
      return {
        selector,
        initial,
        history,
        snapshotErrors,
        phases,
        skips,
        paints,
        cancelledSurfaces,
        localMotion,
        pseudoAnimations,
        clicksFinished,
        lostHighlight: samples.filter((s) => !s.highlight).length,
        frames: deltas.length,
        max: Math.max(...deltas),
        p95: deltas[Math.floor(deltas.length * 0.95)],
        selected: labels.findIndex((e) => e.querySelector("input")?.checked),
      };
    }, selector);
  }
  const workspace = await rapid(".workspace-views");
  await page.locator(".workspace-views .ant-segmented-item").nth(0).click();
  await page.waitForFunction(
    () =>
      document.getElementById("analysisToggle").getAttribute("aria-pressed") ===
        "false" &&
      document.getElementById("monthPage").dataset.active === "true" &&
      document.getElementById("panelContent").getAnimations().length === 0,
  );
  await page.locator("#monthTitle").click();
  await page.waitForFunction(
    () =>
      document.getElementById("yearPage").dataset.active === "true" &&
      !document.querySelector(".is-attendance-transition"),
  );
  const year = await rapid("#yearViewToggle");
  console.log("Rapid selector samples", JSON.stringify({ workspace, year }));
  assert.equal(
    new Set(year.history).size,
    2,
    "Both annual modes must actually respond to repeated clicks",
  );
  assert.equal(
    workspace.lostHighlight,
    0,
    "Workspace selector reference must retain its highlight",
  );
  assert.equal(
    year.lostHighlight,
    0,
    "Rapid annual-mode clicks must retain the highlight every frame",
  );
  assert.equal(year.selected, 1, "The last annual-mode click wins");
  assert.equal(
    year.phases.length,
    0,
    "Annual mode changes must never animate page opacity",
  );
  assert.equal(year.skips, 0);
  assert.ok(
    year.localMotion.samples > 0,
    "Date numbers must have a real card-local movement transition",
  );
  assert.equal(year.localMotion.pageFades, 0);
  assert.ok(
    new Set(year.localMotion.numbers.map((n) => Math.round(n * 100))).size > 3,
    "Numbers move continuously rather than disappearing or jumping",
  );
  assert.ok(
    year.localMotion.notes.some((n) => n > 0 && n < 1),
    "Lunar/festival text fades independently",
  );
  assert.ok(
    year.localMotion.watermark.some((n) => n > 0 && n < 0.055),
    "Year watermark fades independently",
  );
  assert.equal(year.paints, 0, "Date modes must never blend old/new snapshots");
  assert.equal(year.pseudoAnimations, 0);
  assert.equal(year.cancelledSurfaces, 0);
  assert.equal(
    await page.locator("#yearCalendar.year-calendar-detail").count(),
    1,
  );
  const result = { fits, workspace, year };
  fs.writeFileSync(
    path.join(output, "display.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(
    "Annual display browser audit",
    JSON.stringify({ workspace, year }),
  );
}

async function verify() {
  const server = await startupServer(process.argv[2] || "_site");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const output = path.resolve("test-results/attendance-browser");
  fs.mkdirSync(output, { recursive: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ["clipboard-read", "clipboard-write"],
      serviceWorkers: "block",
    });
    await context.route(/^https?:/, (r) =>
      r.request().url().startsWith(server.url) ? r.continue() : r.abort(),
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(server.url + "manifest.webmanifest");
    await page.evaluate(async () => {
      localStorage.setItem("worktime.installReminder.dismissed.v1", "true");
      const handle = await navigator.storage.getDirectory();
      for (const name of ["backups", "ebooks", "music", "english", "game"])
        await handle.getDirectoryHandle(name, { create: true });
      const backups = await handle.getDirectoryHandle("backups"),
        automatic = await backups.getDirectoryHandle("automatic", {
          create: true,
        });
      for (const name of ["day", "hour"])
        await automatic.getDirectoryHandle(name, { create: true });
      await backups.getDirectoryHandle("manual", { create: true });
      await new Promise((resolve, reject) => {
        const request = indexedDB.open("worktime-backup-folder", 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore("settings");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction("settings", "readwrite");
          tx.objectStore("settings").put(
            { handle, layoutVersion: 1, migration: [] },
            "runtime",
          );
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });
    await page.goto(server.url);
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.appState === "ready" &&
        !document.documentElement.classList.contains("app-loading"),
    );
    await page.waitForTimeout(850);
    console.log(
      await page.evaluate(() => ({
        folder: WorkTimeApp.services.runtimeFolder.state,
        secondary: WorkTimeApp.ui.secondaryControllers.state,
        dialogs: [...document.querySelectorAll("dialog[open]")].map((e) => ({
          id: e.id,
          text: e.textContent.slice(0, 150),
        })),
      })),
    );
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.screenshot({ path: path.join(output, "month.png") });
    const switches = [];
    for (const forward of [true, false]) {
      const sample = await page.evaluate(async (forward) => {
        const month = document.getElementById("monthPage"),
          year = document.getElementById("yearPage");
        const controls = [...document.querySelectorAll("#yearCalendar button")];
        const header = document
          .querySelector(".workspace-header")
          .getBoundingClientRect().height;
        const start = performance.now(),
          frames = [],
          effects = [];
        document.getElementById("monthTitle").click();
        await new Promise((resolve) => {
          function frame() {
            const m = getComputedStyle(month),
              y = getComputedStyle(year);
            frames.push({
              time: performance.now() - start,
              month: Number(m.opacity),
              year: Number(y.opacity),
              my: new DOMMatrix(m.transform).m42,
              yy: new DOMMatrix(y.transform).m42,
              monthAnimating: month.getAnimations().length > 0,
              yearAnimating: year.getAnimations().length > 0,
            });
            for (const element of [month, year])
              for (const animation of element.getAnimations()) {
                if (!effects.some((e) => e.element === element.id))
                  effects.push({
                    element: element.id,
                    ...animation.effect.getTiming(),
                    keyframes: animation.effect.getKeyframes(),
                  });
              }
            if (performance.now() - start < 650) requestAnimationFrame(frame);
            else resolve();
          }
          requestAnimationFrame(frame);
        });
        return {
          forward,
          motionOffset:
            performance
              .getEntriesByName("worktime:attendance-animation-start")
              .find((e) => e.startTime >= start).startTime - start,
          frames,
          effects,
          stable: controls.every(
            (c, i) =>
              document.querySelectorAll("#yearCalendar button")[i] === c,
          ),
          headerDelta:
            document.querySelector(".workspace-header").getBoundingClientRect()
              .height - header,
          monthInert: month.inert,
          yearInert: year.inert,
        };
      }, forward);
      assert.equal(sample.stable, true);
      assert.equal(
        sample.headerDelta,
        0,
        "Switching must not resize the toolbar or the calendar viewport",
      );
      assert.equal(
        sample.effects.length,
        2,
        "Both native page animations must exist",
      );
      const outgoing = sample.effects.find(
        (e) => e.element === (forward ? "monthPage" : "yearPage"),
      );
      const incoming = sample.effects.find(
        (e) => e.element === (forward ? "yearPage" : "monthPage"),
      );
      assert.equal(outgoing.duration, 180);
      assert.equal(incoming.duration, 280);
      assert.equal(incoming.delay, 180);
      assert.ok(
        sample.frames
          .filter(
            (f) =>
              f.time > sample.motionOffset + 465 &&
              !(forward ? f.yearAnimating : f.monthAnimating),
          )
          .every((f) => (forward ? f.year : f.month) >= 0.999),
        "An entered page must stay opaque after its native fill is released, including while toolbar cleanup is pending",
      );
      assert.ok(
        sample.frames.every((f) => f.month < 0.001 || f.year < 0.001),
        "Sequential pages must never overlay two sets of text",
      );
      assert.ok(
        sample.frames
          .filter(
            (f) =>
              f.time > sample.motionOffset + 185 &&
              !(forward ? f.monthAnimating : f.yearAnimating),
          )
          .every((f) => (forward ? f.month : f.year) < 0.001),
        "The outgoing page must stay transparent after its native exit finishes",
      );
      assert.ok(
        sample.frames.some((f) =>
          forward ? f.my < 0 && f.yy > 0 : f.my < 0 && f.yy > 0,
        ),
        "The original opposite vertical directions must be visible",
      );
      assert.ok(
        sample.frames.some((f) => f.month > 0.05) &&
          sample.frames.some((f) => f.year > 0.05),
        "Both exit and entry must visibly play",
      );
      assert.equal(sample.monthInert, forward);
      assert.equal(sample.yearInert, !forward);
      switches.push(sample);
      if (forward)
        await page.screenshot({ path: path.join(output, "year.png") });
      if (forward) {
        for (const id of ["nextMonth", "prevMonth"]) {
          await page.locator("#" + id).click();
          await page.waitForFunction(
            () =>
              document.getElementById("yearCalendar").dataset.transitioning ===
              "true",
          );
          const motion = await page
            .locator("#yearCalendar")
            .evaluate((grid) => {
              const effects = grid
                .getAnimations({ subtree: true })
                .filter((a) => a.animationName === "year-cell-leave");
              return {
                count: effects.length,
                duration: effects[0]?.effect.getTiming().duration,
                masks: [...grid.querySelectorAll(".year-days")].map(
                  (days) =>
                    (
                      getComputedStyle(days).maskImage.match(
                        /linear-gradient/g,
                      ) || []
                    ).length,
                ),
                pageEffects: document.getElementById("yearPage").getAnimations()
                  .length,
              };
            });
          assert.equal(motion.count, 12);
          assert.equal(motion.duration, 304);
          assert.ok(motion.masks.every((count) => count === 42));
          assert.equal(motion.pageEffects, 0);
          await page.waitForFunction(
            () =>
              document.getElementById("yearCalendar").dataset.transitioning !==
              "true",
          );
        }
      }
    }
    // A queued opposite intent must leave the original native effects running.
    const initialMarks = await page.evaluate(
      () =>
        performance.getEntriesByName("worktime:attendance-animation-start")
          .length,
    );
    await page.locator("#monthTitle").click();
    await page.waitForFunction(() =>
      document
        .getElementById("yearPage")
        .getAnimations()
        .some((a) => a.effect.getTiming().duration === 280),
    );
    await page.evaluate(() => {
      const a = document
        .getElementById("yearPage")
        .getAnimations()
        .find((a) => a.effect.getTiming().duration === 280);
      window.queueProof = {
        animation: a,
        start: a.startTime,
        natural: false,
        rejected: false,
      };
      a.finished.then(
        () => {
          window.queueProof.natural = true;
        },
        () => {
          window.queueProof.rejected = true;
        },
      );
    });
    await page.locator("#monthTitle").click();
    assert.ok(
      await page.evaluate(
        () =>
          window.queueProof.animation.playState !== "idle" &&
          !window.queueProof.rejected,
      ),
      "An opposite click must not cancel the existing entry",
    );
    await page.locator("#monthTitle").click();
    await page.waitForFunction(
      () =>
        !document.querySelector(".is-attendance-transition") &&
        document.getElementById("yearPage").dataset.active === "true",
    );
    const same = await page.evaluate(() => ({
      marks: performance.getEntriesByName("worktime:attendance-animation-start")
        .length,
      natural: window.queueProof.natural,
      rejected: window.queueProof.rejected,
    }));
    assert.equal(
      same.marks - initialMarks,
      1,
      "Returning to the active destination must not replay an animation",
    );
    assert.ok(same.natural && !same.rejected);
    const beforeQueued = await page.evaluate(
      () =>
        performance.getEntriesByName("worktime:attendance-animation-start")
          .length,
    );
    await page.locator("#monthTitle").click();
    await page.waitForTimeout(50);
    await page.locator("#monthTitle").click();
    await page.waitForFunction(
      () =>
        !document.querySelector(".is-attendance-transition") &&
        document.getElementById("yearPage").dataset.active === "true",
    );
    const queuedStarts = await page.evaluate(
      (n) =>
        performance
          .getEntriesByName("worktime:attendance-animation-start")
          .slice(n)
          .map((e) => e.startTime),
      beforeQueued,
    );
    assert.equal(queuedStarts.length, 2);
    assert.ok(
      queuedStarts[1] - queuedStarts[0] >= 450,
      "The pending page starts only after the complete previous 460 ms timeline",
    );
    await page.locator("#monthTitle").click();
    await page.waitForFunction(
      () =>
        !document.querySelector(".is-attendance-transition") &&
        document.getElementById("monthPage").dataset.active === "true",
    );
    assert.equal(
      await page.locator("#monthPage").getAttribute("data-active"),
      "true",
    );
    assert.equal(await page.locator(".is-attendance-transition").count(), 0);
    await page.locator("#pageSettingsOpen").click();
    await page.waitForFunction(
      () => !document.getElementById("settingsPane").hidden,
    );
    await page.waitForTimeout(450);
    await page.locator("#pageSettingsOpen").click();
    await page.waitForTimeout(450);
    await page.locator("#batchToggle").click();
    await page.waitForFunction(
      () =>
        document.getElementById("batchToggle").getAttribute("aria-pressed") ===
        "true",
    );
    await page.locator("#batchToggle").click();
    await page.waitForFunction(
      () =>
        document.getElementById("batchToggle").getAttribute("aria-pressed") ===
        "false",
    );
    await page.waitForTimeout(350);
    assert.ok(
      await page
        .locator("#batchToggle")
        .evaluate(
          (e) =>
            Math.abs(
              e.getBoundingClientRect().right -
                e.parentElement.getBoundingClientRect().right,
            ) < 1,
        ),
      "Batch action must stay at the trailing edge of the shared slot",
    );
    await page.locator("#monthTitle").click();
    assert.equal(
      await page.locator(".agenda-toolbar-outgoing").count(),
      0,
      "Calendar toolbar changes must not create duplicate ghost controls",
    );
    await page.waitForTimeout(650);
    await page.locator("#yearViewToggle .ant-segmented-item").nth(1).click();
    await page.waitForTimeout(240);
    await page.locator("#yearViewToggle .ant-segmented-item").nth(0).click();
    await page.waitForTimeout(240);
    await page.locator("#monthTitle").click();
    await page.waitForTimeout(650);
    for (const width of [1280, 1080, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(120);
      await page.locator("#monthTitle").click();
      await page.waitForTimeout(650);
      const dimensions = await page.locator("#yearPage").evaluate((e) => ({
        width: e.getBoundingClientRect().width,
        buttons: [...e.querySelectorAll("button:not(:disabled)")].map((b) => ({
          w: b.getBoundingClientRect().width,
          h: b.getBoundingClientRect().height,
        })),
      }));
      assert.ok(dimensions.width > 0 && dimensions.buttons.length >= 365);
      assert.ok(
        dimensions.buttons.every((b) => b.w > 0 && b.h >= 23),
        "Date controls remain visible at each responsive width",
      );
      await page.screenshot({
        path: path.join(output, `year-${width}.png`),
        fullPage: width < 1151,
      });
      await page.locator("#monthTitle").click();
      await page.waitForTimeout(650);
    }
    await verifyYearDisplay(page, output);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(output, "motion.json"),
      JSON.stringify(switches, null, 2),
    );
    console.log(
      "Browser verified: sequential 180/280 ms native animations, opposite vertical directions, twelve shuffled annual masks, stable controls/toolbar, complete-animation queues, settings and 1440/1280/1080/390 px layouts.",
    );
    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
