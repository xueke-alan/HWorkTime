"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { JSDOM } = require("jsdom");
const {
  historyDatabase,
} = require("../../lib/rummikub-history-test-store.cjs");
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const copy = (value) => JSON.parse(JSON.stringify(value));
const delay = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check) {
  for (let i = 0; i < 100 && !check(); i++) await delay(20);
  assert(check(), "UI update timed out");
}
function fixture() {
  const disk = historyDatabase();
  const dom = new JSDOM("<main></main>");
  const app = {
    games: {},
    services: {},
    i18n: { t: (key) => key.split(".").at(-1) },
  };
  const ctx = vm.createContext({
    WorkTimeApp: app,
    indexedDB: disk.indexedDB,
    IDBKeyRange: disk.IDBKeyRange,
    window: dom.window,
    document: dom.window.document,
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
  });
  ctx.TextEncoder = TextEncoder;
  for (const file of [
    "games/rummikub-rules",
    "games/rummikub-grid",
    "services/rummikub-history",
    "games/rummikub-history-view",
    "services/backup-cache",
  ])
    vm.runInContext(
      fs.readFileSync(path.join(root, "assets/js", file + ".js"), "utf8"),
      ctx,
      { filename: file },
    );
  return { disk, dom, app, store: app.services.rummikubHistory };
}
async function main() {
  const { disk, dom, app, store } = fixture();
  const R = app.games.rummikubRules;
  let deal = R.create(2, "normal", 123, false);
  const steps = [{ deal, layout: [], operation: "start" }];
  while (!R.finished(deal)) {
    const action = R.drawAction(R.view(deal));
    deal = R.apply(deal, action);
    if (R.checking(deal)) deal = R.resolveBlocked(deal, false);
    steps.push({ deal, layout: [], operation: action.type });
  }
  const match = (n) => ({
    id: n.toString(16).padStart(32, "0"),
    names: ["Alice", "Bob"],
    startedAt: 1,
    completedAt: n + 1,
    result: R.result(deal),
    steps,
  });
  await Promise.all(
    Array.from({ length: 25 }, (_, i) => store.save(match(i + 1))),
  );
  await store.save(match(25));
  const page = await store.list();
  assert.equal(page.length, 20);
  assert.equal(page[0].id, match(25).id);
  assert(!page[0].steps);
  const last = page.at(-1);
  assert.equal((await store.list([last.completedAt, last.id])).length, 5);
  assert.equal((await store.get(match(1).id)).steps.length, steps.length);
  await store.remove(match(25).id);
  await store.save(match(25));
  assert.equal(await store.get(match(25).id), undefined);
  const backup = copy(await store.capture());
  assert.equal(backup.matches.length, 24);
  assert.deepEqual(backup.deleted, [match(25).id]);
  const restored = fixture();
  await restored.store.save(match(25));
  await restored.store.merge(backup);
  assert.equal(await restored.store.get(match(25).id), undefined);
  assert.equal((await restored.store.capture()).matches.length, 24);
  const failedRestore = await restored.store.merge(
    { version: 1, matches: [match(26)], deleted: [match(1).id] },
    async () => ({ persisted: false }),
  );
  assert.equal(failedRestore.persisted, false);
  assert.equal(await restored.store.get(match(26).id), undefined);
  assert(await restored.store.get(match(1).id));
  const invalid = copy(backup);
  invalid.matches[0].steps[1].operation = "play";
  assert.throws(() => restored.store.validate(invalid), /Invalid replay/);
  disk.full(true);
  await assert.rejects(store.save(match(26)), { name: "QuotaExceededError" });
  let applied = false;
  await assert.rejects(
    store.merge({ version: 1, matches: [match(26)], deleted: [] }, async () => {
      applied = true;
      return { persisted: true };
    }),
    { name: "QuotaExceededError" },
  );
  assert.equal(applied, false);
  assert.equal((await store.capture()).matches.length, 24);
  disk.full(false);
  await store.save(match(26));
  app.services.gameArchive = {
    keys: {},
    storageKeys: [],
    REVISION: "revision",
    JOURNAL: "journal",
    create: () => ({ snapshot: () => ({ version: 1, games: {} }) }),
  };
  app.services.backup = { MAX_BYTES: 100 * 1024 * 1024 };
  const cache = app.services.backupCache.create({
    source: { snapshot: () => ({}), export: async () => ({ modules: [] }) },
    getGames: () => ({ getItem: () => null }),
    prepareGames: async () => {},
  });
  const fullBackup = JSON.parse(await cache.capture());
  assert.equal(fullBackup.rummikubHistory.matches.length, 25);
  assert.deepEqual(fullBackup.rummikubHistory.deleted, [match(25).id]);
  const controller = fs.readFileSync(
    path.join(root, "assets/js/controllers/backup.js"),
    "utf8",
  );
  const assignment = acorn
    .parse(controller, { ecmaVersion: "latest" })
    .body.find(
      (node) =>
        node.expression?.left?.property?.name === "createBackupController",
    );
  const declaration = assignment.expression.right.body.body.find((node) =>
    node.declarations?.some(({ id }) => id.name === "readBackupText"),
  );
  app.services.backup.decode = (text, validate) => validate(JSON.parse(text));
  app.services.archive = { migrate: (value) => value };
  app.services.gameArchive.validate = (value) => value;
  app.games.prepareArchive = async () => {};
  const readBackup = vm.runInNewContext(
    controller.slice(declaration.start, declaration.end) + "\nreadBackupText",
    { WorkTimeApp: app, FULL_FORMAT: "worktime-full-backup" },
  );
  const legacy = { ...fullBackup };
  delete legacy.rummikubHistory;
  assert.equal(
    (await readBackup(JSON.stringify(legacy))).rummikubHistory,
    undefined,
  );
  assert.equal(
    (await readBackup(JSON.stringify(fullBackup))).rummikubHistory.matches
      .length,
    25,
  );
  assert.equal((await store.capture()).matches.length, 25);
  app.services.backup.MAX_BYTES = 100;
  await assert.rejects(cache.capture(), /rummikubHistoryTooLarge/);
  cache.dispose();
  const doc = dom.window.document;
  const abort = new AbortController();
  let closed = false;
  app.games.createRummikubHistoryView({
    parent: doc.querySelector("main"),
    signal: abort.signal,
    onClose: () => {
      closed = true;
    },
    botName: String,
  });
  const find = (label) =>
    [...doc.querySelectorAll("button")].find((el) => el.textContent === label);
  await until(() => doc.querySelectorAll(".tm-history-match").length === 20);
  find("historyMore").click();
  await until(() => doc.querySelectorAll(".tm-history-match").length === 25);
  assert.equal(doc.querySelectorAll(".tm-history-match").length, 25);
  find("historyReplay").click();
  await until(() => doc.querySelector("input[type=range]"));
  assert.equal(doc.querySelectorAll(".tm-history-hand .tm-tile").length, 28);
  find("historyNext").click();
  assert.equal(doc.querySelector("input[type=range]").value, "1");
  find("Alice").click();
  assert.equal(doc.querySelector("input[type=range]").value, "1");
  assert.equal(
    doc.querySelectorAll(".tm-history-hand .tm-tile").length,
    steps[1].deal.hands[0].length,
  );
  find("historyAll").click();
  find("historyPrevious").click();
  assert.equal(doc.querySelector("input[type=range]").value, "0");
  const range = doc.querySelector("input[type=range]");
  range.value = "3";
  range.dispatchEvent(new dom.window.Event("change"));
  assert.equal(doc.querySelector("input[type=range]").value, "3");
  const speed = doc.querySelector("select");
  speed.value = "4";
  speed.dispatchEvent(new dom.window.Event("change"));
  find("historyPlay").click();
  await delay(300);
  find("historyPause").click();
  assert.equal(doc.querySelector("input[type=range]").value, "4");
  find("history").click();
  await until(() => find("historyDelete"));
  dom.window.confirm = () => true;
  find("historyDelete").click();
  await until(
    () => !doc.querySelector(".tm-history-match")?.textContent.includes("27"),
  );
  assert.equal((await store.capture()).matches.length, 24);
  find("backRoom").click();
  assert(closed);
  abort.abort();
  dom.window.close();
  restored.dom.window.close();
  console.log(
    "Rummikub history pagination, transactional quota failure, backup merge, tombstones and replay controls verified.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
