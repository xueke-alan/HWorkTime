"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const ts = require("typescript");
const project = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");

// Serialize transactions and snapshot values as the browser does. The handle
// doubles retain their shared directory identity when stored in a transaction.
function indexedDB() {
  const data = new Map();
  let tail = Promise.resolve(),
    nextId = 0;
  function copy(value) {
    if (!value || typeof value !== "object" || value instanceof Directory)
      return value;
    if (Array.isArray(value)) return value.map(copy);
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, copy(item)]),
    );
  }
  const db = {
    createObjectStore(name) {
      data.set(name, new Map());
      return { createIndex() {} };
    },
    transaction() {
      const before = tail;
      let finish;
      tail = new Promise((resolve) => (finish = resolve));
      let snapshot,
        id,
        requests = 0,
        active = true;
      before.then(() => {
        snapshot = new Map(
          [...data].map(([name, items]) => [name, new Map(items)]),
        );
        id = nextId;
        setImmediate(complete);
      });
      function complete() {
        if (!active || requests) return;
        active = false;
        for (const [key, value] of snapshot) data.set(key, value);
        nextId = id;
        tx.oncomplete?.();
        finish();
      }
      function request(action) {
        assert(active, "request issued outside a live transaction");
        const req = {};
        requests++;
        before.then(() => {
          if (!active) return;
          req.result = action();
          requests--;
          req.onsuccess?.();
          setImmediate(complete);
        });
        return req;
      }
      const tx = {
        objectStore(name) {
          return {
            get: (key) => request(() => copy(snapshot.get(name).get(key))),
            getAll: () =>
              request(() => [...snapshot.get(name).values()].map(copy)),
            put: (value, key) =>
              request(() => {
                const saved = copy(value);
                if (name === "pending") key = saved.id ||= ++id;
                snapshot.get(name).set(key, saved);
                return key;
              }),
            delete: (key) => request(() => snapshot.get(name).delete(key)),
            index: () => ({
              getAll: (scope) =>
                request(() =>
                  [...snapshot.get(name).values()]
                    .filter((value) => value.scope === scope)
                    .map(copy),
                ),
            }),
          };
        },
        abort() {
          if (!active) throw Error("Already closed");
          active = false;
          tx.onabort?.();
          finish();
        },
      };
      return tx;
    },
  };
  return {
    open() {
      const request = { result: db };
      queueMicrotask(() => {
        if (!data.size) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}

class Directory {
  constructor(location, writes = { count: 0, fail: false }) {
    this.location = location;
    this.writes = writes;
  }
  async isSameEntry(other) {
    return this.location === other.location;
  }
  async getDirectoryHandle(name, { create = false } = {}) {
    const location = path.join(this.location, name);
    if (create) await fs.mkdir(location, { recursive: true });
    await this.require(location, true);
    return new Directory(location, this.writes);
  }
  async require(location, directory) {
    try {
      const metadata = await fs.stat(location);
      if (metadata.isDirectory() !== directory)
        throw new DOMException("Wrong type", "TypeMismatchError");
    } catch (error) {
      if (error.code === "ENOENT")
        throw new DOMException("Missing", "NotFoundError");
      throw error;
    }
  }
  async getFileHandle(name, { create = false } = {}) {
    const location = path.join(this.location, name);
    if (create) await (await fs.open(location, "a")).close();
    await this.require(location, false);
    return {
      getFile: async () => {
        const bytes = await fs.readFile(location);
        return { size: bytes.length, text: async () => bytes.toString("utf8") };
      },
      createWritable: async () => {
        let data;
        return {
          write: async (value) => {
            data = value;
          },
          close: async () => {
            if (this.writes.fail) throw Error("Simulated interrupted write");
            await fs.writeFile(location, data);
            this.writes.count++;
          },
          abort: async () => {},
        };
      },
    };
  }
}

function fakeTime() {
  let now = 0,
    next = 0;
  const timers = new Map();
  function schedule(fn, delay, periodic, owner) {
    const id = ++next;
    timers.set(id, {
      fn,
      at: now + delay,
      period: periodic ? delay : 0,
      owner,
    });
    return id;
  }
  function surface() {
    const window = new EventTarget();
    const document = Object.assign(new EventTarget(), {
      hidden: false,
      focused: true,
    });
    document.hasFocus = () => document.focused;
    window.navigator = { locks: {} };
    window.setTimeout = (fn, delay) => schedule(fn, delay, false, window);
    window.setInterval = (fn, delay) => schedule(fn, delay, true, window);
    window.clearTimeout = window.clearInterval = (id) => timers.delete(id);
    return { window, document };
  }
  return {
    now: () => now,
    surface,
    freeze(window) {
      for (const [id, timer] of timers)
        if (timer.owner === window) timers.delete(id);
    },
    async advance(ms) {
      const finish = now + ms;
      for (;;) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > finish) break;
        const [id, timer] = next;
        now = timer.at;
        if (timer.period) timer.at += timer.period;
        else timers.delete(id);
        await timer.fn();
        await new Promise(setImmediate);
      }
      now = finish;
    },
  };
}

function folder(root) {
  let tail = Promise.resolve();
  return {
    root,
    allowed: true,
    getLocalRoot() {
      return this.root;
    },
    withLocalFiles(action) {
      const job = tail.then(() =>
        this.allowed && this.root ? action(this.root) : null,
      );
      tail = job.catch(() => {});
      return job;
    },
  };
}

const WorkTimeApp = { services: {} };
let nextId = 0;
const uuid = () => `fixture-${++nextId}`;
const view = (value) => JSON.parse(JSON.stringify(value));
const playDate = "2026-12-08";
const base = new Date(`${playDate}T23:59:58`).getTime();

async function createFactories() {
  const context = vm.createContext({
    WorkTimeApp,
    window: {},
    document: {},
    structuredClone,
  });
  if (published) {
    const core = path.join(project, "_site/assets/js/ui/core-runtime.min.js");
    const source = ts.createSourceFile(
      core,
      await fs.readFile(core, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    );
    const names = new Set(["createUsageStatsStore", "createUsageStats"]);
    function visit(node) {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) &&
        names.delete(node.left.name.text)
      ) {
        vm.runInContext(node.getText(source) + ";", context, {
          filename: core,
        });
      } else ts.forEachChild(node, visit);
    }
    visit(source);
    assert.equal(
      names.size,
      0,
      "both factories are in the published core bundle",
    );
    return WorkTimeApp.services;
  }
  for (const file of ["usage-stats-store.js", "usage-stats.js"]) {
    const filename = path.resolve(
      __dirname,
      "../../../assets/js/services",
      file,
    );
    vm.runInContext(await fs.readFile(filename, "utf8"), context, { filename });
  }
  return WorkTimeApp.services;
}

async function checkPackaging() {
  const site = path.join(project, "_site");
  const read = (file) => fs.readFile(path.join(site, file), "utf8");
  const html = await read("index.html");
  assert.match(html, /src="assets\/js\/site\.js\?/);
  const boot = await read("assets/js/site.js");
  assert.ok(
    /location\.protocol\s*!==\s*"file:"|"file:"\s*!==\s*location\.protocol/.test(
      boot,
    ),
    "Boot still chooses the classic bundle on file URLs",
  );
  assert.match(boot, /\["core",\s*"date",\s*"view",\s*"startup"\]/);
  const offline = await read("offline-shell.js");
  for (const runtime of ["core", "view", "startup"])
    assert(offline.includes(`assets/js/ui/${runtime}-runtime.min.js`));
  const signals = {
    startup: /usageStats\?\.start\(/,
    view: /usageStats\?\.migrateDirectory/,
    "games-panel": /usageStats\?\.setGame/,
    music: /usageStats\?\.musicMeter/,
    reader: /usageStats\?\.setTool\("reader"/,
    vocabulary: /usageStats\?\.setTool\("vocabulary"/,
    typing: /usageStats\?\.setTool\("typing"/,
  };
  for (const [name, signal] of Object.entries(signals))
    assert.match(
      await read(`assets/js/ui/${name}-runtime.min.js`),
      signal,
      name,
    );
}

function makeApp(factories, clock, directory, db, enhance = (store) => store) {
  const surface = clock.surface();
  const store = factories.createUsageStatsStore(db, uuid);
  const stats = factories.createUsageStats({
    ...surface,
    store: enhance(store),
    uuid,
    getFolder: () => directory,
    monotonic: clock.now,
    wall: () => base + clock.now(),
  });
  return { ...surface, stats, store };
}

async function seed(directory, file) {
  await fs.mkdir(path.join(directory.location, "game"), { recursive: true });
  await fs.writeFile(
    path.join(directory.location, "game/usage-stats.json"),
    JSON.stringify(file),
  );
}

async function main() {
  if (published) await checkPackaging();
  const factories = await createFactories();
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "worktime-usage-"));
  try {
    const dir = new Directory(path.join(temp, "game-and-tools"));
    const directory = folder(dir);
    const db = indexedDB();
    const clock = fakeTime();
    const first = makeApp(factories, clock, directory, db);
    first.stats.start();
    await first.stats.read("game");
    first.stats.setGame("game-sudoku");
    await first.stats.read("game");
    await clock.advance(4000);
    const second = makeApp(factories, clock, directory, db);
    second.stats.start();
    second.stats.setGame("game-gomoku");
    await second.stats.read("game");
    first.document.focused = false;
    first.window.dispatchEvent(new Event("blur"));
    let result = view(await first.stats.read("game", playDate));
    assert.deepEqual(result.today, { "game-sudoku": 2000 });
    assert.deepEqual(result.allTime, { "game-sudoku": 4000 });
    await clock.advance(3000);
    second.document.hidden = true;
    second.document.dispatchEvent(new Event("visibilitychange"));
    result = view(await second.stats.read("game", "2026-12-09"));
    assert.deepEqual(result.today, {
      "game-sudoku": 2000,
      "game-gomoku": 1000,
    });
    assert.deepEqual(result.last7Days, {
      "game-sudoku": 4000,
      "game-gomoku": 1000,
    });
    second.stats.setGame(null);
    assert.deepEqual(
      view((await second.stats.read("game")).allTime),
      result.allTime,
    );

    second.document.hidden = false;
    second.document.dispatchEvent(new Event("visibilitychange"));
    second.stats.setGame("game-gomoku");
    await second.stats.read("game");
    await clock.advance(15000);
    assert.equal(
      (await second.stats.read("game")).allTime["game-gomoku"],
      16000,
      "15 s checkpoint with game still open",
    );
    second.window.dispatchEvent(new Event("pagehide"));
    await second.stats.read("game");
    await clock.advance(60000);
    second.window.dispatchEvent(new Event("pageshow"));
    await second.stats.read("game");
    await clock.advance(1000);
    second.stats.setGame(null);
    assert.equal(
      (await second.stats.read("game")).allTime["game-gomoku"],
      17000,
    );

    const player = second.stats.musicMeter();
    second.stats.setTool("reader", true);
    player.observe(0, 2, true);
    await clock.advance(1000);
    player.observe(2, 2, true);
    second.document.hidden = true;
    second.document.dispatchEvent(new Event("visibilitychange"));
    await clock.advance(2000);
    player.observe(6, 2, false);
    player.observe(90, 1, true, true);
    await clock.advance(1000);
    player.observe(91, 1, false);
    await clock.advance(3000);
    player.observe(91, 1, true, true);
    await clock.advance(1000);
    player.observe(92, 1, false);
    second.document.hidden = false;
    second.document.dispatchEvent(new Event("visibilitychange"));
    second.stats.setTool("reader", false);
    second.stats.setTool("vocabulary", true);
    second.stats.setTool("typing", true);
    await clock.advance(1000);
    second.stats.setTool("vocabulary", false);
    await clock.advance(1000);
    second.stats.setTool("typing", false);
    assert.deepEqual(view((await second.stats.read("usage")).allTime), {
      reader: 1000,
      music: 5000,
      vocabulary: 1000,
      typing: 2000,
    });
    player.close();
    assert(
      (await fs.stat(path.join(dir.location, "usage/stats.json"))).isFile(),
    );

    // A frozen writer loses its generation and cannot submit stale work.
    const owner = await first.store.lease("frozen", () => base + clock.now());
    assert(owner);
    let at = base + clock.now() + 5999;
    assert.equal(await second.store.lease("successor", () => at), null);
    at++;
    assert(await second.store.lease("successor", () => at));
    const rootId = await first.store.bind(dir);
    assert.equal(
      await first.store.record(
        rootId,
        "game",
        [{ key: "game-sudoku", date: playDate, ms: 50 }],
        owner,
        () => at,
      ),
      false,
    );

    // Track the last known revision, hold updates against rolled-back copies.
    const rollback = new Directory(path.join(temp, "rollback"));
    const target = folder(rollback);
    const working = makeApp(factories, clock, target, indexedDB());
    const binding = await working.store.bind(rollback);
    const old = {
      schemaVersion: 1,
      fileId: "existing",
      revision: 10,
      dailyTotalsMs: { [playDate]: { "game-sudoku": 10 } },
      lastAppliedSequenceByWriter: { fixture: 10 },
    };
    const full = {
      ...old,
      revision: 20,
      dailyTotalsMs: { [playDate]: { "game-sudoku": 20 } },
      lastAppliedSequenceByWriter: { fixture: 20 },
    };
    await seed(rollback, full);
    assert.equal(
      (await working.stats.read("game", playDate)).today["game-sudoku"],
      20,
    );
    await working.store.record(binding, "game", [
      { date: playDate, key: "game-sudoku", ms: 1 },
    ]);
    await working.store.record(binding, "game", [
      { date: playDate, key: "game-sudoku", ms: 1 },
    ]);
    await seed(rollback, old);
    result = await working.stats.read("game", playDate);
    assert.equal(result.status, "rollback");
    assert.equal(result.pending, 2);
    assert.equal(rollback.writes.count, 0);
    const fresh = makeApp(factories, clock, target, indexedDB());
    assert.equal(
      (await fresh.stats.read("game", playDate)).today["game-sudoku"],
      10,
    );
    await seed(rollback, full);
    assert.equal(
      (await working.stats.read("game", playDate)).today["game-sudoku"],
      22,
    );
    assert.equal((await working.stats.read("game", playDate)).pending, 0);
    assert.equal(rollback.writes.count, 1);

    // An unconfirmed successful write survives another tab recovery exactly once.
    let failConfirm = true;
    const shaky = makeApp(factories, clock, target, indexedDB(), (store) => ({
      ...store,
      async confirm(...args) {
        if (failConfirm) {
          failConfirm = false;
          throw Error("Interrupted after file close");
        }
        return store.confirm(...args);
      },
    }));
    await shaky.stats.read("game", playDate);
    await shaky.store.record(await shaky.store.bind(rollback), "game", [
      { date: playDate, key: "game-sudoku", ms: 3 },
    ]);
    assert.equal(
      (await shaky.stats.read("game", playDate)).status,
      "writeError",
    );
    assert.equal(
      (await shaky.stats.read("game", playDate)).today["game-sudoku"],
      25,
    );
    assert.equal(rollback.writes.count, 2);
    const queued = makeApp(factories, clock, target, indexedDB());
    await queued.stats.read("game", playDate);
    await queued.store.record(await queued.store.bind(rollback), "game", [
      { date: playDate, key: "game-sudoku", ms: 5 },
    ]);
    queued.window.navigator.locks = null;
    assert.equal(
      (await queued.stats.read("game", playDate)).status,
      "noFileLock",
    );
    assert.equal(rollback.writes.count, 2);
    queued.window.navigator.locks = {};
    rollback.writes.fail = true;
    assert.equal(
      (await queued.stats.read("game", playDate)).status,
      "writeError",
    );
    rollback.writes.fail = false;
    assert.equal(
      (await queued.stats.read("game", playDate)).today["game-sudoku"],
      30,
    );
    assert.equal(rollback.writes.count, 3);

    // A folder switch leaves pending records with the original directory even
    // when the new directory contains an exact copy of the statistics file.
    const copyRoot = new Directory(path.join(temp, "copy"));
    const originalFile = JSON.parse(
      await fs.readFile(
        path.join(rollback.location, "game/usage-stats.json"),
        "utf8",
      ),
    );
    await seed(copyRoot, originalFile);
    const originalBinding = await queued.store.bind(rollback);
    await queued.store.record(originalBinding, "game", [
      { date: playDate, key: "game-sudoku", ms: 9 },
    ]);
    queued.stats.start();
    target.root = copyRoot;
    queued.document.dispatchEvent(new Event("worktime:runtimefolderchange"));
    assert.equal(
      (await queued.stats.read("game", playDate)).today["game-sudoku"],
      30,
    );
    assert.equal(copyRoot.writes.count, 0);
    target.root = rollback;
    queued.document.dispatchEvent(new Event("worktime:runtimefolderchange"));
    assert.equal(
      (await queued.stats.read("game", playDate)).today["game-sudoku"],
      39,
    );
    const statsPath = path.join(rollback.location, "game/usage-stats.json");
    const saved = await fs.readFile(statsPath, "utf8");
    await queued.store.record(originalBinding, "game", [
      { date: playDate, key: "game-sudoku", ms: 1 },
    ]);
    await fs.writeFile(statsPath, "{incomplete");
    assert.equal(
      (await queued.stats.read("game", playDate)).status,
      "invalidFile",
    );
    assert.equal(await fs.readFile(statsPath, "utf8"), "{incomplete");
    await fs.writeFile(statsPath, saved);
    assert.equal(
      (await queued.stats.read("game", playDate)).today["game-sudoku"],
      40,
    );
    queued.stats.dispose();
    await queued.stats.flush();

    // Staged measurements follow a successful folder migration even before a file exists.
    const oldRoot = new Directory(path.join(temp, "old-root"));
    const newRoot = new Directory(path.join(temp, "new-root"));
    const moving = folder(oldRoot);
    moving.allowed = false;
    const moved = makeApp(factories, clock, moving, indexedDB());
    const original = await moved.store.bind(oldRoot);
    await moved.store.record(original, "game", [
      { date: playDate, key: "game-sudoku", ms: 7 },
    ]);
    await moved.stats.read("game", playDate);
    await moved.stats.migrateDirectory(oldRoot, newRoot);
    moving.root = newRoot;
    moving.allowed = true;
    moved.stats.start();
    moved.document.dispatchEvent(new Event("worktime:runtimefolderchange"));
    assert.equal(
      (await moved.stats.read("game", playDate)).today["game-sudoku"],
      7,
    );
    const unbound = folder(null);
    const lateBinding = makeApp(factories, clock, unbound, indexedDB());
    await lateBinding.store.record(null, "usage", [
      { date: playDate, key: "reader", ms: 5 },
    ]);
    assert.equal(
      (await lateBinding.stats.read("usage", playDate)).status,
      "staged",
    );
    unbound.root = newRoot;
    lateBinding.stats.start();
    assert.equal(
      (await lateBinding.stats.read("usage", playDate)).today.reader,
      5,
    );
    lateBinding.stats.dispose();
    moved.stats.dispose();
    first.stats.dispose();
    second.stats.dispose();
    await Promise.all([
      lateBinding.stats.flush(),
      moved.stats.flush(),
      first.stats.flush(),
      second.stats.flush(),
    ]);
    console.log(
      "Usage statistics verified with fake clocks, transactions and temporary directory files.",
    );
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
