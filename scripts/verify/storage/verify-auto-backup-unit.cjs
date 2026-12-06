"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const published = process.argv.includes("--published");
const day = "2026-12-05";
const now = Date.parse(day + "T12:19:17Z");
const flush = () => new Promise(setImmediate);

function readController() {
  if (!published) return read("assets/js/controllers/backup.js");
  const bundle = read("_site/assets/js/ui/view-runtime.min.js");
  let assignment;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "AssignmentExpression" &&
      node.left.property?.name === "createBackupController"
    )
      assignment = node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else visit(value);
    }
  }
  visit(acorn.parse(bundle, { ecmaVersion: "latest" }));
  assert.ok(assignment, "Published view bundle contains the backup controller");
  return bundle.slice(assignment.start, assignment.end);
}

const controllerSource = readController();

function start({ status, writeError }) {
  const document = new EventTarget();
  const attempts = [];
  const notices = [];
  const preferences = { state: {}, dirty: false };
  const folder = {
    state: { status, busy: false },
    async initialize() {},
    async write(name, text, { kind }) {
      attempts.push(kind);
      if (this.state.status !== "available")
        throw Object.assign(Error(this.state.status), {
          folderCode: this.state.status,
        });
      if (writeError) {
        this.state.status = "failed";
        throw writeError;
      }
    },
  };
  const WorkTimeApp = {
    domain: { time: { businessDate: () => day } },
    i18n: {
      t: (key) => (key === "copy.d09d00bfdf" ? "Backup failed: " : key),
      message: (text) => text,
    },
    services: {
      preferences: {
        page: {
          ...preferences,
          subscribe() {},
          async saveBackupAt(time, slot) {
            Object.assign(preferences.state, slot);
            return { persisted: true };
          },
        },
      },
      autoBackupFolder: folder,
      backup: {},
      backupCache: {
        create: () => ({
          warm() {},
          async capture() {
            return "{}";
          },
        }),
      },
    },
    ui: {
      confirmations: { restore: {} },
      createEventScope: () => ({
        listen: (target, type, listener) =>
          target.addEventListener(type, listener),
        handler() {},
      }),
      async loadAutoBackupFolderSettings() {},
      autoBackupFolderText: (code) => code,
      onboarding: { async mount() {} },
    },
  };
  vm.runInNewContext(controllerSource, {
    WorkTimeApp,
    document,
    window: new EventTarget(),
    Date: class extends Date {
      constructor(value = now) {
        super(value);
      }
      static now() {
        return now;
      }
    },
    setTimeout() {},
  });
  const controller = WorkTimeApp.ui.createBackupController({
    element: () => ({}),
    model: {},
    persistence: { canWrite: true, readSucceeded: true },
    backupSource: { subscribe() {} },
    actions: {
      async prepareAgendaArchive() {},
      toast: (message, tone) => notices.push({ message, tone }),
    },
  });
  controller.bind();
  document.dispatchEvent(new Event("worktime:ready"));
  return { document, controller, folder, attempts, notices, preferences };
}

async function main() {
  const fresh = start({ status: "needsInitialization" });
  await flush();
  assert.deepEqual(fresh.attempts, [], "Startup must wait for the folder");
  assert.deepEqual(fresh.notices, []);
  assert.equal(fresh.preferences.state.lastAutoBackupDate, undefined);

  fresh.folder.state.status = "available";
  // Onboarding dispatches this event after a successful folder selection.
  fresh.document.dispatchEvent(new Event("worktime:autobackupretry"));
  await flush();
  assert.deepEqual(fresh.attempts, ["day"]);
  assert.deepEqual(fresh.notices, []);
  assert.equal(fresh.preferences.state.lastAutoBackupDate, day);
  await fresh.controller.checkAutoBackup();
  assert.deepEqual(
    fresh.attempts,
    ["day"],
    "The completed slot is not written twice",
  );

  const failure = start({
    status: "available",
    writeError: Object.assign(Error("Write failed"), { folderCode: "failed" }),
  });
  await flush();
  assert.deepEqual(failure.attempts, ["day"]);
  assert.deepEqual(failure.notices, [
    { message: "Backup failed: failed", tone: "error" },
  ]);
  assert.equal(failure.preferences.state.lastAutoBackupDate, undefined);
  console.log(
    `${published ? "Published" : "Source"} automatic backup waits for setup, retries once, and reports write failures.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
