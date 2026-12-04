"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const asset = "assets/vendor/pocket-pet-media/pocket-pet-media-1.15.3.zip";
const url = "https://fixture.invalid/HWorkTime/" + asset;
const source = fs.readFileSync(
  path.join(root, "assets/js/services/pocket-pet-pack.js"),
  "utf8",
);
const flush = () => new Promise(setImmediate);

function setup({ stored = new Map(), response, navigator = {} } = {}) {
  const window = new EventTarget();
  const document = new EventTarget();
  const requests = [];
  const idle = [];
  const cache = {
    async match(key) {
      return stored.get(key)?.clone();
    },
    async put(key, value) {
      stored.set(key, value);
    },
    async delete(key) {
      return stored.delete(key);
    },
  };
  const services = {
    assets: {
      url: (file) => new URL(file, "https://fixture.invalid/HWorkTime/").href,
      whenIdle: async () => {},
    },
    backgroundActivity: {
      whenIdle: ({ signal }) =>
        new Promise((resolve) => {
          idle.push(() => {
            assert.equal(signal.aborted, false);
            resolve();
          });
        }),
    },
  };
  vm.runInNewContext(source, {
    WorkTimeApp: { services },
    window,
    document,
    navigator,
    location: { protocol: "https:" },
    caches: { open: async () => cache },
    AbortController,
    Response,
    async fetch(key, { priority, signal }) {
      assert.equal(key, url);
      assert.equal(signal.aborted, false);
      requests.push(priority);
      return response ? response() : new Response("fixture");
    },
  });
  return {
    window,
    requests,
    pack: services.pocketPetPack,
    ready: () => document.dispatchEvent(new Event("worktime:ready")),
    async release() {
      assert.equal(idle.length, 1);
      idle.shift()();
      await flush();
    },
  };
}

async function verify() {
  const stored = new Map();
  let complete;
  const response = new Promise((resolve) => (complete = resolve));
  const app = setup({ response: () => response, stored });
  assert.deepEqual(app.requests, []);
  app.ready();
  await app.release();
  assert.deepEqual(app.requests, []);
  await app.release();
  assert.deepEqual(app.requests, ["low"]);
  const foreground = app.pack.get();
  assert.equal(stored.size, 0);
  complete(new Response("fixture"));
  const blob = await foreground;
  assert.equal(await blob.text(), "fixture");
  assert.deepEqual(app.requests, ["low"]);

  const reopened = setup({ stored, navigator: { onLine: false } });
  assert.equal(await (await reopened.pack.get()).text(), "fixture");
  assert.deepEqual(reopened.requests, []);
  await app.pack.discard(blob);
  assert.equal(stored.size, 0);

  const offline = { onLine: false };
  const reconnect = setup({ navigator: offline });
  reconnect.ready();
  offline.onLine = true;
  reconnect.window.dispatchEvent(new Event("online"));
  await reconnect.release();
  assert.deepEqual(reconnect.requests, []);
  await reconnect.release();
  assert.deepEqual(reconnect.requests, ["low"]);

  const saveData = setup({ navigator: { connection: { saveData: true } } });
  saveData.ready();
  assert.deepEqual(saveData.requests, []);
  assert.ok(await saveData.pack.get());
  assert.deepEqual(saveData.requests, ["high"]);
  saveData.window.dispatchEvent(new Event("pagehide"));
  assert.equal(await saveData.pack.get(), null);

  let fail = true;
  const retry = setup({
    response: () =>
      fail
        ? new Response("<html></html>", {
            headers: { "content-type": "text/html" },
          })
        : new Response("fixture"),
  });
  await assert.rejects(retry.pack.get(), /unavailable/);
  fail = false;
  assert.equal(await (await retry.pack.get()).text(), "fixture");
  assert.deepEqual(retry.requests, ["high", "high"]);

  if (process.argv.includes("--published")) {
    const site = path.join(root, "_site");
    const startup = fs.readFileSync(
      path.join(site, "assets/js/ui/core-runtime.min.js"),
      "utf8",
    );
    assert.ok(startup.includes(asset));
    assert.ok(startup.includes("pocketPetPack"));
    const shell = { self: {} };
    vm.runInNewContext(
      fs.readFileSync(path.join(site, "offline-shell.js"), "utf8"),
      shell,
    );
    assert.equal(
      shell.self.WORKTIME_SHELL.version,
      require("../../../package.json").version,
    );
    assert.ok(!shell.self.WORKTIME_SHELL.assets.includes(asset));
  }
  console.log(
    "Pocket Companion archive idle download, cache and retry passed.",
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
