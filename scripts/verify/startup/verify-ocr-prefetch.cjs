"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(
  path.join(__dirname, "../../../assets/js/services/ocr-prefetch.js"),
  "utf8",
);
const flush = () => new Promise(setImmediate);
function verifyCalendarWindow() {
  const domain = { domain: {}, data: {} };
  const context = vm.createContext({ WorkTimeApp: domain });
  for (const file of [
    "assets/data/calendars.js",
    "assets/data/major-festivals.js",
    "assets/data/struggle-days.js",
    "assets/js/domain/time.js",
    "assets/js/domain/calendar.js",
  ])
    vm.runInContext(
      fs.readFileSync(path.join(__dirname, "../../..", file), "utf8"),
      context,
    );
  const { overtimeCacheUntil } = domain.domain.calendar;
  const friday = Date.parse("2026-12-11T00:00:00+08:00");
  assert.equal(overtimeCacheUntil("2026-12-09"), friday);
  assert.equal(overtimeCacheUntil("2026-12-10"), friday);
  assert.equal(
    overtimeCacheUntil("2026-12-11"),
    0,
    "Sunday does not extend the window",
  );
  assert.equal(
    overtimeCacheUntil("2026-12-08", { "2026-12-11": { leaveMinutes: 480 } }),
    0,
    "full-day leave does not start a rest period",
  );
  const makeup = { "2026-12-12": { kind: "work" } };
  const saturday = Date.parse("2026-12-12T00:00:00+08:00");
  assert.equal(overtimeCacheUntil("2026-12-09", makeup), 0);
  assert.equal(overtimeCacheUntil("2026-12-10", makeup), saturday);
  assert.equal(overtimeCacheUntil("2026-12-11", makeup), saturday);
  const holiday = Date.parse("2026-09-30T00:00:00+08:00");
  assert.equal(overtimeCacheUntil("2026-09-28"), holiday);
  assert.equal(overtimeCacheUntil("2026-09-29"), holiday);
  assert.equal(overtimeCacheUntil("2026-09-30"), 0);
}

function setup({ protocol = "https:", controlled = true, fail = false } = {}) {
  const window = new EventTarget();
  window.isSecureContext = true;
  const document = new EventTarget();
  document.readyState = "loading";
  document.baseURI = "https://fixture.invalid/WorkTime/";
  const workers = new EventTarget();
  workers.controller = controlled ? {} : null;
  const navigator = { serviceWorker: workers, onLine: true };
  const requests = [];
  const idle = [];
  const services = {
    backgroundActivity: {
      whenIdle: ({ signal }) =>
        new Promise((resolve, reject) =>
          idle.push(() => {
            if (signal.aborted) reject(signal.reason);
            else resolve();
          }),
        ),
    },
    assets: { whenIdle: async () => {} },
  };
  vm.runInNewContext(source, {
    WorkTimeApp: { services },
    window,
    document,
    navigator,
    location: { protocol },
    URL,
    AbortController,
    fetch: async (url, options) => {
      requests.push(url.href);
      assert.equal(options.priority, "low");
      assert(options.signal);
      if (fail) {
        fail = false;
        throw Error("Offline");
      }
      return new Response("model");
    },
  });
  return {
    window,
    document,
    workers,
    navigator,
    requests,
    idle,
    async release() {
      assert(idle.length, "Waiting for shared idle admission");
      idle.shift()();
      await flush();
    },
    async ready() {
      document.dispatchEvent(new Event("worktime:ready"));
      await flush();
    },
    async load() {
      document.readyState = "complete";
      window.dispatchEvent(new Event("load"));
      await flush();
    },
  };
}
async function verify() {
  verifyCalendarWindow();
  const app = setup({ controlled: false });
  await app.ready();
  assert.equal(app.idle.length, 0, "Wait for page load");
  await app.load();
  assert.equal(app.idle.length, 0, "Wait for worker control on first visit");
  app.workers.controller = {};
  app.workers.dispatchEvent(new Event("controllerchange"));
  await flush();
  app.window.dispatchEvent(new Event("online"));
  assert.equal(app.idle.length, 1, "Concurrent triggers share one job");
  assert.equal(app.requests.length, 0);
  await app.release();
  assert.equal(app.requests.length, 0, "Recheck activity after asset idle");
  await app.release();
  assert.equal(app.requests.length, 1);
  await app.release();
  await app.release();
  assert.deepEqual(
    app.requests.map((url) => url.split("/").pop()),
    ["PP-OCRv6_tiny_det.tar", "PP-OCRv6_tiny_rec.tar"],
  );
  app.window.dispatchEvent(new Event("online"));
  await flush();
  assert.equal(app.requests.length, 2, "Completed jobs do not repeat");

  const retry = setup({ fail: true });
  await retry.load();
  await retry.ready();
  await retry.release();
  await retry.release();
  assert.equal(retry.requests.length, 1);
  retry.window.dispatchEvent(new Event("online"));
  await retry.release();
  await retry.release();
  assert.equal(retry.requests.length, 2, "Failed downloads can retry");
  retry.window.dispatchEvent(new Event("pagehide"));
  await retry.release();
  assert.equal(
    retry.requests.length,
    2,
    "Departure cancels the remaining model",
  );

  const offline = setup();
  offline.navigator.onLine = false;
  await offline.load();
  await offline.ready();
  assert.equal(offline.idle.length, 0);
  offline.navigator.onLine = true;
  offline.window.dispatchEvent(new Event("online"));
  await offline.release();
  await offline.release();
  assert.equal(offline.requests.length, 1);

  const local = setup({ protocol: "file:" });
  await local.load();
  await local.ready();
  assert.equal(local.idle.length, 0, "Local files do not fetch models");
  console.log(
    "OCR prefetch: load, worker control, idle, deduplication, retry and cancellation passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
