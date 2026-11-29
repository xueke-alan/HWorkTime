"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require("playwright");
const { startupServer } = require("../../lib/startup-test-server.cjs");

async function main() {
  const root = path.resolve(process.argv[2] || "_site");
  const label = process.argv[3] || "current";
  const rate = Number(process.argv[4] || 4);
  const trace = process.env.ATTENDANCE_TRACE === "1";
  const years = Number(process.env.ATTENDANCE_YEARS || 0);
  let archive = null;
  if (years) {
    const app = { domain: {} };
    vm.runInNewContext(
      fs.readFileSync(path.join(root, "assets/js/domain/state.js"), "utf8"),
      { WorkTimeApp: app },
    );
    archive = app.domain.state.defaultState();
    const currentYear = new Date().getFullYear();
    for (let year = currentYear - years + 1; year <= currentYear; year++)
      for (let month = 1; month <= 12; month++)
        for (let day = 1; day <= new Date(year, month, 0).getDate(); day++) {
          archive.days[
            `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
          ] = {
            actual: {
              start: "08:00",
              end: "18:30",
              nextDay: false,
              effectiveMinutes: null,
            },
          };
        }
  }
  const output = path.resolve("test-results/attendance-profile", label);
  fs.mkdirSync(output, { recursive: true });
  const server = await startupServer(root);
  const browser = await chromium.launch({
    channel: "msedge",
    headless: process.env.ATTENDANCE_HEADED !== "1",
  });
  const runs = [];
  const metadata = {
    label,
    rate,
    browser: browser.version(),
    recordYears: years,
    profile: process.env.ATTENDANCE_PROFILE || "configured",
    settled: process.env.ATTENDANCE_SETTLE === "1",
    headless: process.env.ATTENDANCE_HEADED !== "1",
    viewport: { width: 1440, height: 900 },
  };
  try {
    for (let run = 0; run < Number(process.env.ATTENDANCE_RUNS || 3); run++) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: "zh-CN",
        timezoneId: "Asia/Shanghai",
        serviceWorkers: "block",
        reducedMotion: "no-preference",
        permissions: ["clipboard-read", "clipboard-write"],
      });
      await context.route(/^https?:/, (route) =>
        new URL(route.request().url()).origin === new URL(server.url).origin
          ? route.continue()
          : route.abort(),
      );
      const page = await context.newPage();
      if (process.env.ATTENDANCE_PROFILE !== "fresh") {
        // A real browser-owned directory capability models a configured profile,
        // without granting the test access to any user files or mocking layout.
        await page.goto(server.url + "manifest.webmanifest");
        await page.evaluate(async (archive) => {
          if (archive)
            localStorage.setItem("worktime-local-v1", JSON.stringify(archive));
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
        }, archive);
      }
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
      page.on("requestfailed", (r) =>
        console.log("REQUEST FAILED", r.url(), r.failure()),
      );
      page.on("console", (m) => {
        if (m.type() === "error") console.log("CONSOLE", m.text());
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate });
      await page.addInitScript(() => {
        window.attendanceAudit = { tasks: [], frames: [], ready: 0 };
        new PerformanceObserver((list) =>
          window.attendanceAudit.tasks.push(
            ...list
              .getEntries()
              .map((e) => ({ start: e.startTime, duration: e.duration })),
          ),
        ).observe({ type: "longtask", buffered: true });
        document.addEventListener(
          "worktime:ready",
          () => {
            window.attendanceAudit.ready = performance.now();
          },
          { once: true },
        );
        function tick(t) {
          window.attendanceAudit.frames.push(t);
          if (
            !window.attendanceAudit.reveal &&
            window.attendanceAudit.ready &&
            !document.documentElement.classList.contains("app-loading")
          )
            window.attendanceAudit.reveal = performance.now();
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      if (process.env.ATTENDANCE_CSS)
        await page.addInitScript((css) => {
          const observer = new MutationObserver(() => {
            if (!document.head) return;
            const style = document.createElement("style");
            style.textContent = css;
            document.head.append(style);
            observer.disconnect();
          });
          observer.observe(document, { childList: true, subtree: true });
        }, process.env.ATTENDANCE_CSS);
      if (trace && run === 0)
        await cdp.send("Tracing.start", {
          categories: "devtools.timeline,blink.user_timing",
          transferMode: "ReturnAsStream",
        });
      await page.goto(server.url);
      console.log(
        label,
        run,
        "loaded",
        await page.evaluate(() => ({
          state: document.documentElement.dataset.appState,
          errors: document.querySelector("#startupError")?.textContent,
        })),
      );
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.appState === "ready" &&
          !document.documentElement.classList.contains("app-loading") &&
          window.attendanceAudit.reveal,
        null,
        { timeout: 30000 },
      );
      const startup = await page.evaluate(() => ({
        ...window.attendanceAudit,
        nodes: document.querySelectorAll("*").length,
      }));
      console.log(label, run, "ready", startup.ready);
      console.log(
        "profile",
        await page.evaluate(() => ({
          folder: WorkTimeApp.services.runtimeFolder.state.status,
          skipInstall: localStorage.getItem(
            "worktime.installReminder.dismissed.v1",
          ),
          dialogs: [...document.querySelectorAll("dialog[open]")].map(
            (d) => d.id,
          ),
        })),
      );
      const measurements = [];
      if (process.env.ATTENDANCE_SETTLE === "1") await page.waitForTimeout(800);
      async function measure(name, selector) {
        console.log(label, run, name);
        const start = await page.evaluate(
          ({ name, selector }) => {
            performance.mark(name + ":click");
            const start = performance.now();
            document.querySelector(selector).click();
            return { start, handler: performance.now() - start };
          },
          { name, selector },
        );
        await page.waitForTimeout(750);
        measurements.push(
          await page.evaluate(
            ({ name, start }) => {
              const audit = window.attendanceAudit;
              const frames = audit.frames;
              const deltas = frames
                .slice(1)
                .map((t, i) => ({ end: t, delta: t - frames[i] }))
                .filter(
                  (f) =>
                    f.end >= start.start &&
                    f.end < start.start + start.handler + 700,
                )
                .map((f) => f.delta)
                .sort((a, b) => a - b);
              const motionStart = performance
                .getEntriesByName("worktime:attendance-animation-start")
                .find((e) => e.startTime >= start.start)?.startTime;
              const motionFrames = frames
                .slice(1)
                .map((t, i) => ({
                  start: frames[i],
                  end: t,
                  delta: t - frames[i],
                }))
                .filter(
                  (f) => f.start >= motionStart && f.end <= motionStart + 400,
                )
                .map((f) => f.delta)
                .sort((a, b) => a - b);
              return {
                name,
                handler: start.handler,
                max: Math.max(...deltas),
                p95: deltas[Math.floor(deltas.length * 0.95)],
                over25: deltas.filter((d) => d > 25).length,
                preparation:
                  motionStart === undefined ? null : motionStart - start.start,
                animation: motionFrames.length
                  ? {
                      max: Math.max(...motionFrames),
                      p95: motionFrames[Math.floor(motionFrames.length * 0.95)],
                      over25: motionFrames.filter((d) => d > 25).length,
                    }
                  : null,
                tasks: audit.tasks.filter(
                  (t) =>
                    t.start + t.duration >= start.start &&
                    t.start < start.start + start.handler + 700,
                ),
              };
            },
            { name, start },
          ),
        );
        console.log(JSON.stringify(measurements.at(-1)));
      }
      // First use is separate from subsequent warm toggles.
      for (let i = 0; i < 6; i++)
        await measure(
          i % 2 ? "year-to-month-" + i : "month-to-year-" + i,
          "#monthTitle",
        );
      await measure("settings", "#pageSettingsOpen");
      if (trace && run === 0) {
        const complete = new Promise((resolve) =>
          cdp.once("Tracing.tracingComplete", resolve),
        );
        await cdp.send("Tracing.end");
        const { stream } = await complete;
        const parts = [];
        while (true) {
          const data = await cdp.send("IO.read", { handle: stream });
          parts.push(
            data.base64Encoded
              ? Buffer.from(data.data, "base64").toString()
              : data.data,
          );
          if (data.eof) break;
        }
        await cdp.send("IO.close", { handle: stream });
        fs.writeFileSync(path.join(output, "trace.json"), parts.join(""));
        await page.screenshot({ path: path.join(output, "settings.png") });
      }
      const result = {
        run,
        startup: {
          ready: startup.ready,
          reveal: startup.reveal,
          nodes: startup.nodes,
          tasks: startup.tasks,
        },
        measurements,
        errors,
      };
      runs.push(result);
      fs.writeFileSync(
        path.join(output, "results.json"),
        JSON.stringify({ ...metadata, runs }, null, 2),
      );
      console.log(JSON.stringify(result));
      await context.close();
    }
    fs.writeFileSync(
      path.join(output, "results.json"),
      JSON.stringify({ ...metadata, runs }, null, 2),
    );
  } finally {
    await browser.close();
    await server.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
