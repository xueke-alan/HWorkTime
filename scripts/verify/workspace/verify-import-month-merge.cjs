"use strict";

// Exercise the domain, persistence owner and React output entirely in Node.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const importTimings = [];
const context = vm.createContext({
  structuredClone,
  crypto: webcrypto,
  performance,
  console: {
    ...console,
    info(label, timing) {
      if (label === "[HWorkTime 考勤导入]") importTimings.push(timing);
    },
  },
  setTimeout,
  clearTimeout,
  document: {},
  getComputedStyle: (element) => ({ opacity: element.opacity || "1" }),
});
const run = (file) =>
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
    filename: file,
  });
run("assets/js/namespace.js");
if (published) run("_site/assets/js/games/registry.js");
run("assets/js/language-config.js");
for (const name of ["calendars", "major-festivals", "struggle-days"])
  run("assets/data/" + name + ".js");
for (const name of [
  "time",
  "state",
  "preferences",
  "calendar",
  "records",
  "schedule",
  "batch",
  "statistics",
  "observations",
  "agenda",
  "validation",
])
  run("assets/js/domain/" + name + ".js");
run("assets/js/archive.js");
run("assets/js/services/application.js");
run("assets/js/services/import-index.js");
run("assets/js/imports.js");
const W = vm.runInContext("WorkTimeApp", context);
const D = W.domain;
const A = W.services.archive;
const plain = (value) => JSON.parse(JSON.stringify(value));
function importApplication(owner) {
  // Exercise the exact two projections used by app startup, without a browser.
  const source = fs.readFileSync(path.join(root, "assets/js/app.js"), "utf8");
  const tree = require("acorn").parse(source, { ecmaVersion: "latest" });
  let initializer;
  let operations;
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (node.type === "VariableDeclarator" && node.id?.name === "application")
      initializer = node.init;
    if (
      node.type === "ArrayExpression" &&
      node.elements[0]?.type === "MemberExpression" &&
      node.elements[0].property.name === "createImportController"
    )
      operations = node.elements[1];
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(walk);
      else if (child && typeof child === "object") walk(child);
    }
  };
  walk(tree);
  assert(
    initializer && operations,
    "Startup must declare the application and import controller routes",
  );
  let writes = 0;
  const application = vm.runInNewContext(
    "(" + source.slice(initializer.start, initializer.end) + ")",
    {
      stateOwner: owner,
      saveSession: {
        commit(operation) {
          writes++;
          return Promise.resolve(operation);
        },
      },
    },
  );
  assert.equal(
    typeof application.canMergeImportsByMonth,
    "function",
    "Startup must expose the merge availability query",
  );
  assert.equal(
    typeof application.canMergeImportsByMonth(),
    "boolean",
    "Availability queries stay synchronous",
  );
  assert.equal(
    writes,
    0,
    "Checking availability never invokes the save session",
  );
  const names = vm.runInNewContext(
    source.slice(operations.start, operations.end),
  );
  const routed = Object.fromEntries(
    Array.from(names, (name) => [name, application[name]]),
  );
  for (const name of [
    "canMergeImportsByMonth",
    "mergeImportsByMonth",
    "importRecords",
    "deduplicateImports",
    "removeImport",
    "saveOAUrl",
  ])
    assert.equal(
      typeof routed[name],
      "function",
      "Import controller receives " + name,
    );
  return routed;
}
const record = (date, start = "08:00", end = "18:00", nextDay = false) => ({
  date,
  start,
  end,
  nextDay,
  status: !start && !end ? "off" : start && end ? "complete" : "pending",
  source: "paste",
  raw:
    date.slice(5).replace("-", "/") +
    "\n" +
    (start || end ? [start, end].filter(Boolean).join("\n") : "--"),
});
const log = (id, at, records) => ({
  id,
  at,
  year: 2026,
  records,
  count: records.length,
  sources: [{ name: "paste", raw: records.map((row) => row.raw).join("\n\n") }],
});
function fixture() {
  const old = log("old", "2026-01-02T00:00:00Z", [
    record("2025-12-31"),
    record("2026-01-01"),
    record("2026-01-02"),
  ]);
  old.sources[0].raw += "\n\n01/03\n08:00\n17:00"; // Explicitly rejected during the original import.
  old.count++;
  const recent = log("recent", "2026-01-03T00:00:00Z", [
    record("2026-01-01", "", ""),
    record("2026-01-02", "09:00", ""),
    record("2026-01-04", "22:00", "06:00", true),
  ]);
  const firstTie = log("tie-a", recent.at, [
    record("2026-01-05", "08:00", "18:30"),
  ]);
  const lastTie = log("tie-b", recent.at, [
    record("2026-01-05", "08:00", "19:00"),
    record("2026-01-05", "08:00", "19:30"),
  ]);
  const state = D.state.defaultState();
  state.imports = [recent, old, firstTie, lastTie]; // Timestamp takes precedence over array position.
  for (const entry of [old, recent, firstTie, lastTie])
    for (const row of entry.records)
      D.observations.applyObservation(state, row, entry.id);
  Object.assign(state.days["2026-01-01"], {
    actual: {
      start: "10:00",
      end: "20:00",
      nextDay: false,
      effectiveMinutes: 510,
    },
    note: "keep",
    leaveMinutes: 30,
    sourcePriority: "manual",
    extension: { keep: true },
  });
  state.days["2026-02-10"] = { note: "other month" };
  state._archive = {
    recordExtras: {
      [A.ids.imports]: {
        "tie-b": { id: "tie-b", order: 3, headerTag: "latest" },
      },
      [A.ids.observations]: {
        '["recent",1]': { id: '["recent",1]', order: 1, winnerTag: "pending" },
      },
      [A.ids.evidence]: {
        '["recent",0]': { id: '["recent",0]', order: 0, evidenceTag: "source" },
      },
    },
    dataExtras: {
      [A.ids.observations]: { '["recent",1]': { audit: "preserve" } },
    },
    unknownModules: [
      {
        id: "custom.audit",
        version: 1,
        records: [{ id: "keep", order: 0, data: { keep: true } }],
      },
    ],
  };
  return state;
}
function owner(state, commit = async () => ({ persisted: true }), extra = {}) {
  return W.services.application.createState({
    state,
    core: D.observations,
    persistence: { loadIssue: null, commit, ...extra },
  });
}
function assertMerged(state) {
  assert.equal(state.imports.length, 2);
  const byMonth = new Map(
    state.imports.map((entry) => [entry.records[0].date.slice(0, 7), entry]),
  );
  const december = byMonth.get("2025-12");
  const january = byMonth.get("2026-01");
  assert.equal(december.year, 2025);
  assert.equal(december.count, 1);
  assert.equal(january.count, 4);
  assert.equal(january.at, "2026-01-03T00:00:00Z");
  assert.equal(january.id, "tie-b");
  assert.equal(state.days["2026-01-01"].oa.status, "off");
  assert.equal(state.days["2026-01-02"].oa.status, "pending");
  assert.equal(state.days["2026-01-02"].oa.end, "");
  assert.equal(state.days["2026-01-04"].oa.nextDay, true);
  assert.equal(state.days["2026-01-05"].oa.end, "19:30");
  assert.equal(state.days["2026-01-03"], undefined);
  assert.equal(state.days["2026-01-01"].actual.effectiveMinutes, 510);
  assert.equal(state.days["2026-01-01"].note, "keep");
  assert.equal(state.days["2026-01-01"].leaveMinutes, 30);
  assert.equal(state.days["2026-01-01"].sourcePriority, "manual");
  assert(state.days["2026-01-01"].extension.keep);
  assert.equal(state.days["2026-02-10"].note, "other month");
  for (const entry of state.imports) {
    assert.equal(entry.count, entry.records.length);
    assert.equal(entry.sources.length, entry.records.length);
    entry.records.forEach((row, index) => {
      assert(row.date.startsWith(entry.records[0].date.slice(0, 7)));
      assert.equal(entry.sources[index].raw, row.raw);
      assert.equal(state.days[row.date].oa.importId, entry.id);
    });
  }
  assert(
    !january.sources
      .map((source) => source.raw)
      .join("\n")
      .includes("01/03"),
  );
  const januaryRaw = january.sources.map((source) => source.raw).join("\n");
  assert(!januaryRaw.includes("18:30"));
  assert(!januaryRaw.includes("19:00"));
  assert.equal(
    state._archive.recordExtras[A.ids.observations]['["tie-b",1]'].winnerTag,
    "pending",
  );
  assert.equal(
    state._archive.dataExtras[A.ids.observations]['["tie-b",1]'].audit,
    "preserve",
  );
  assert.equal(
    state._archive.recordExtras[A.ids.evidence]['["tie-b",1]'].evidenceTag,
    "source",
  );
}
async function verifyDomainAndPersistence() {
  const input = fixture();
  const before = JSON.stringify(input);
  const groups = D.observations.mergeImportsByMonth(input.imports);
  assert.deepEqual(plain(D.observations.datesForImport(input, "tie-b")), [
    "2026-01-05",
  ]);
  assert.deepEqual(plain(D.observations.datesForImport(input, "tie-a")), []);
  assert.equal(groups.length, 2);
  assert.equal(
    JSON.stringify(input),
    before,
    "Pure planning does not mutate input",
  );
  let writes = 0;
  let changes;
  const current = owner(input, async (candidate, patch) => {
    writes++;
    changes = patch;
    assertMerged(candidate);
    return { persisted: true };
  });
  assert(current.canMergeImportsByMonth());
  const result = await current.mergeImportsByMonth();
  assert(result.applied && result.persisted);
  assert.equal(result.months, 2);
  assert.equal(result.dates, 5);
  assertMerged(current.state);
  assert(changes.imports.includes("old") && changes.imports.includes("tie-b"));
  assert(!current.canMergeImportsByMonth());
  assert(!(await current.mergeImportsByMonth()).applied);
  assert.equal(writes, 1, "Repeated merging does not write");
  const encoded = A.encode(current.state);
  const restored = A.decode(encoded);
  assertMerged(restored);
  assert.equal(restored._archive.unknownModules[0].id, "custom.audit");
  assert(
    !owner(restored).canMergeImportsByMonth(),
    "Restoring a merged archive remains idempotent",
  );
  const reordered = plain(restored);
  reordered.imports.reverse();
  assert(
    !owner(reordered).canMergeImportsByMonth(),
    "Storage replay positions do not trigger a second merge",
  );
  const index = W.services.importIndex.create({ core: D.observations });
  const withoutRaw = log("no-raw", "2026-01-04T00:00:00Z", [
    { ...record("2026-01-06"), raw: "" },
  ]);
  assert.equal(
    index.logsForDate([withoutRaw], "2026-01-06").length,
    1,
    "Accepted dates retain source links even without raw text",
  );
  for (const entry of restored.imports)
    for (const row of entry.records)
      assert(
        index
          .logsForDate(restored.imports, row.date)
          .some((item) => item.id === entry.id),
      );
  const deleted = owner(restored);
  const january = deleted.state.imports.find((entry) => entry.id === "tie-b");
  const deletion = await deleted.removeImport(january.id);
  assert.deepEqual(plain(deletion.affectedDates).sort(), [
    "2026-01-01",
    "2026-01-02",
    "2026-01-04",
    "2026-01-05",
  ]);
  assert.equal(deleted.state.imports.length, 1);
  assert.equal(deleted.state.days["2026-01-01"].oa, undefined);
  assert.equal(deleted.state.days["2026-01-01"].note, "keep");
  assert.equal(deleted.state.days["2026-01-01"].actual.effectiveMinutes, 510);
  assert(deleted.state.days["2025-12-31"].oa);
  A.decode(A.encode(deleted.state));
  const overlapping = owner(fixture());
  const fallback = await overlapping.removeImport("tie-b");
  assert.deepEqual(plain(fallback.affectedDates), ["2026-01-05"]);
  assert.equal(overlapping.state.days["2026-01-05"].oa.importId, "tie-a");
  assert.equal(overlapping.state.days["2026-01-05"].oa.end, "18:30");
  const mixed = owner(fixture());
  const mixedImport = await mixed.importRecords(
    log("mixed", "2026-01-06T00:00:00Z", [
      record("2026-01-05", "08:00", "19:30"),
      record("2026-01-06"),
    ]),
  );
  assert.deepEqual(plain(mixedImport.affectedDates), ["2026-01-06"]);
  const update = log("new-import", "2026-01-04T00:00:00Z", [
    record("2026-01-02", "08:30", "20:00"),
  ]);
  const later = owner(plain(current.state));
  await later.importRecords(update);
  assert(later.canMergeImportsByMonth());
  await later.mergeImportsByMonth();
  assert.equal(later.state.imports.length, 2);
  assert.equal(later.state.days["2026-01-02"].oa.end, "20:00");
  assert(!later.canMergeImportsByMonth());
}
async function verifyFailuresAndWaiting() {
  let fail = true;
  const current = owner(fixture(), async () => ({
    persisted: !fail,
    error: fail ? Error("quota") : null,
  }));
  const before = current.state;
  const result = await current.mergeImportsByMonth();
  assert(!result.applied && !result.persisted);
  assert.equal(
    current.state,
    before,
    "Failed atomic writes retain the original state",
  );
  fail = false;
  await current.mergeImportsByMonth();
  assertMerged(current.state);
  let writes = 0;
  let release;
  const pending = owner(fixture(), () => {
    writes++;
    return writes === 1
      ? new Promise((resolve) => {
          release = resolve;
        })
      : Promise.resolve({ persisted: true });
  });
  const memo = pending.saveMemo("pending memo");
  assert(
    pending.canMergeImportsByMonth(),
    "An unrelated pending save must not disable a merge that can wait for it",
  );
  const merging = pending.mergeImportsByMonth();
  await Promise.resolve();
  assert.equal(writes, 1, "Merge waits for existing writes");
  release({ persisted: true });
  await Promise.all([memo, merging]);
  assert.equal(pending.state.memo, "pending memo");
  assertMerged(pending.state);
  let concurrentWrites = 0;
  const concurrent = owner(fixture(), async () => {
    concurrentWrites++;
    return { persisted: true };
  });
  await Promise.all([
    concurrent.mergeImportsByMonth(),
    concurrent.mergeImportsByMonth(),
  ]);
  assert.equal(concurrentWrites, 1);
  const full = fixture();
  const lazy = plain(full);
  lazy.imports = lazy.imports.map((entry) => ({
    ...entry,
    _lazy: true,
    records: [],
    sources: [],
  }));
  let hydrated = 0;
  const deferred = owner(lazy, undefined, {
    hydrateImports: async () => {
      hydrated++;
      return full;
    },
  });
  assert(!deferred.canMergeImportsByMonth());
  await deferred.mergeImportsByMonth();
  assert.equal(hydrated, 1);
  assertMerged(deferred.state);
  const empty = owner(D.state.defaultState());
  assert(!empty.canMergeImportsByMonth());
  assert(!(await empty.mergeImportsByMonth()).applied);
}
function loadHistoryMotion(globals = {}) {
  const ts = require("typescript");
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(
      fs.readFileSync(path.join(root, "src/imports/history-motion.ts"), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
    { exports, setTimeout, clearTimeout, ...globals },
  );
  return exports;
}

function verifyHistoryMotion() {
  const timers = new Map();
  let nextTimer = 0;
  const motion = loadHistoryMotion({
    setTimeout(callback) {
      const id = ++nextTimer;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });
  const logs = ["first", "middle", "last"].map((id) => ({ id }));
  let entries = motion.reconcileHistoryEntries([], logs);
  entries = motion.reconcileHistoryEntries(entries, [logs[0], logs[2]]);
  assert.deepEqual(
    plain(entries).map(({ log, leaving }) => [log.id, leaving]),
    [
      ["first", false],
      ["middle", true],
      ["last", false],
    ],
    "Keep the deleted card in place while its height collapses",
  );
  entries = motion.reconcileHistoryEntries(entries, [logs[2]]);
  assert.deepEqual(
    plain(entries).map(({ log, leaving }) => [log.id, leaving]),
    [
      ["first", true],
      ["middle", true],
      ["last", false],
    ],
    "Rapid deletions retain independent exit slots without moving later cards abruptly",
  );
  entries = motion.reconcileHistoryEntries(entries, [logs[1], logs[2]]);
  assert.deepEqual(
    plain(entries).map(({ log, leaving }) => [log.id, leaving]),
    [
      ["first", true],
      ["middle", false],
      ["last", false],
    ],
    "Restoring an ID reverses its exit instead of duplicating it",
  );
  entries = motion.reconcileHistoryEntries(entries, []);
  assert(
    entries.every((entry) => entry.leaving),
    "Deleting the final card also animates",
  );

  function fixture({ hidden = false, visible = true } = {}) {
    function eventTarget() {
      const listeners = new Map();
      return {
        listeners,
        addEventListener(type, callback) {
          listeners.set(type, callback);
        },
        removeEventListener(type, callback) {
          if (listeners.get(type) === callback) listeners.delete(type);
        },
        emit(type, event) {
          listeners.get(type)?.(event);
        },
      };
    }
    const document = { ...eventTarget(), hidden };
    const element = {
      ...eventTarget(),
      ownerDocument: document,
      getClientRects: () => (visible ? [{}] : []),
    };
    let exits = 0;
    const cancel = motion.afterHistoryExit(element, () => {
      exits++;
    });
    return { document, element, cancel, exits: () => exits };
  }
  const active = fixture();
  assert.equal(active.exits(), 0, "Do not unmount at the start of deletion");
  active.element.emit("transitionend", {
    target: active.element,
    propertyName: "opacity",
  });
  active.element.emit("transitionend", {
    target: {},
    propertyName: "grid-template-rows",
  });
  assert.equal(
    active.exits(),
    0,
    "Wait for the slot collapse, not opacity or a child transition",
  );
  active.element.emit("transitionend", {
    target: active.element,
    propertyName: "grid-template-rows",
  });
  assert.equal(active.exits(), 1);
  assert.equal(timers.size, 0);
  assert.equal(active.element.listeners.size, 0);
  assert.equal(active.document.listeners.size, 0);

  const interrupted = fixture();
  const fallback = [...timers.values()][0];
  interrupted.cancel();
  fallback();
  assert.equal(
    interrupted.exits(),
    0,
    "Unmount/reappearance cancels stale removal callbacks",
  );
  assert.equal(timers.size, 0);
  const missingEvent = fixture();
  [...timers.values()][0]();
  assert.equal(
    missingEvent.exits(),
    1,
    "A missing transition event cannot leave a stale card",
  );
  const background = fixture();
  background.document.hidden = true;
  background.document.emit("visibilitychange");
  assert.equal(background.exits(), 1);
  assert.equal(fixture({ hidden: true }).exits(), 1);
  assert.equal(fixture({ visible: false }).exits(), 1);
  assert.equal(timers.size, 0);
}

async function verifyFirstHistoryReveal() {
  const timers = new Map();
  let timerId = 0;
  const motion = loadHistoryMotion({
    setTimeout(callback, delay) {
      const id = ++timerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    getComputedStyle: () => ({ visibility: "visible" }),
  });
  const document = { hidden: false, timeline: { currentTime: -10000 } };
  const effects = [];
  const makeElement = (from = 0) => ({
    ownerDocument: document,
    visible: true,
    getClientRects() {
      return this.visible ? [{}] : [];
    },
    style: {
      opacity: "",
      removeProperty(key) {
        this[key] = "";
      },
    },
    animate(frames, options) {
      assert.equal(
        this.style.opacity,
        String(from),
        "Prepare the first frame before starting",
      );
      const field = this;
      let finish;
      const effect = {
        element: this,
        frames,
        options,
        cancelled: false,
        finished: new Promise((done) => {
          finish = done;
        }),
        finish: () => finish(),
        cancel() {
          this.cancelled = true;
          this.restingOpacity = field.style.opacity || "1";
          finish();
        },
      };
      effects.push(effect);
      return effect;
    },
  });
  const cards = makeElement(),
    count = makeElement();
  document.hidden = true;
  assert.equal(motion.revealHistoryGroup([cards, count]), null);
  document.hidden = false;
  cards.visible = false;
  assert.equal(motion.revealHistoryGroup([cards, count]), null);
  cards.visible = true;
  const cancel = motion.revealHistoryGroup([cards, count]);
  assert.equal(
    effects.length,
    2,
    "One group effect and one matching statistics effect",
  );
  for (const effect of effects) {
    assert.equal(effect.options.duration, 300);
    assert.equal(effect.frames[0].opacity, 0);
    assert.equal(effect.frames[1].opacity, 1);
    assert.equal(
      effect.startTime,
      undefined,
      "Do not backdate effects to a stale document clock",
    );
  }
  assert.equal(cards.style.opacity, "");
  assert.equal(count.style.opacity, "");
  effects.forEach((effect) => effect.finish());
  await new Promise(setImmediate);
  assert(
    effects.every(
      (effect) => effect.cancelled && effect.restingOpacity === "1",
    ),
  );
  assert.equal(timers.size, 0);
  cancel();
  const close = motion.revealHistoryGroup([cards, count]);
  close();
  assert(effects.slice(2).every((effect) => effect.cancelled));
  assert.equal(timers.size, 0);
  count.animate = undefined;
  motion.revealHistoryGroup([cards, count]);
  assert.equal(
    cards.style.opacity,
    "",
    "Unsupported animations still settle visible",
  );
  assert.equal(count.style.opacity, "");
  assert.equal(timers.size, 0);
  const nextContent = makeElement(),
    nextCount = makeElement(),
    skeleton = makeElement(1);
  let completions = 0;
  const finishCrossfade = motion.revealHistoryGroup(
    [nextContent, nextCount],
    [skeleton],
    () => completions++,
  );
  const crossfade = effects.slice(-3);
  assert.equal(crossfade[2].frames[0].opacity, 1);
  assert.equal(crossfade[2].frames[1].opacity, 0);
  assert.equal(
    completions,
    0,
    "Outgoing content remains mounted until completion",
  );
  crossfade.forEach((effect) => effect.finish());
  await new Promise(setImmediate);
  assert.equal(completions, 1);
  assert.equal(
    skeleton.style.opacity,
    "0",
    "Removing native fill cannot flash the skeleton back on",
  );
  finishCrossfade();
  assert.equal(completions, 1);
  assert.equal(timers.size, 0);

  const face = (from = 0) => {
    const element = makeElement(from);
    element.lines = [makeElement(from), makeElement(from), makeElement(from)];
    element.querySelectorAll = (selector) => {
      assert.equal(selector, "[data-history-reveal-row]");
      return element.lines;
    };
    return element;
  };
  const incoming = [face(), face(), face()],
    outgoing = [face(1), face(1), face(1)];
  const dates = makeElement();
  dates.id = "importHistoryDates";
  document.timeline.currentTime = 300;
  const beforeWave = effects.length;
  let waveFinished = 0;
  const wave = motion.revealHistoryGroup(
    [...incoming, dates],
    outgoing,
    () => waveFinished++,
  );
  const waveEffects = effects.slice(beforeWave);
  assert.equal(
    waveEffects.length,
    19,
    "Three cards each own three incoming/outgoing lines, plus the date suffix",
  );
  assert(
    waveEffects.every(
      (effect) => effect.options.delay === 0 && effect.startTime === 300,
    ),
    "Every visible skeleton and data line starts on the same frame",
  );
  assert(
    waveEffects.every(
      (effect) =>
        effect.options.fill === "both" && effect.options.duration === 300,
    ),
  );
  waveEffects[0].finish();
  await new Promise(setImmediate);
  assert.equal(waveFinished, 0);
  assert(
    waveEffects.every((effect) => !effect.cancelled),
    "Early lines retain native fill until the complete wave finishes",
  );
  const fallback = [...timers.values()][0];
  assert.equal(
    fallback.delay,
    400,
    "The watchdog is independent of the number of cards and lines",
  );
  fallback.callback();
  assert.equal(waveFinished, 1);
  assert(waveEffects.every((effect) => effect.cancelled));
  assert(outgoing.every((element) => element.style.opacity === "0"));
  assert(incoming.every((element) => element.style.opacity === ""));
  wave();
  assert.equal(waveFinished, 1);
  assert.equal(timers.size, 0);

  let boxes = 0;
  const port = {
    clientTop: 0,
    clientHeight: 300,
    getBoundingClientRect: () => ({ top: 100 }),
  };
  const archive = Array.from({ length: 1000 }, (_, index) => {
    const element = face();
    element.closest = () => port;
    element.getBoundingClientRect = () => {
      boxes++;
      const top = 100 + (index - 500) * 100;
      return { top, bottom: top + 100 };
    };
    return element;
  });
  const placeholders = archive.map(() => face(1));
  const beforeArchive = effects.length;
  const archiveWave = motion.revealHistoryGroup(
    [...archive, dates],
    placeholders,
  );
  assert.equal(
    effects.length - beforeArchive,
    19,
    "Only the three visible archive cards create line effects",
  );
  assert(
    boxes < 30,
    "Visible crossfades use bounded box reads for a long archive",
  );
  assert.equal(
    effects[beforeArchive].options.delay,
    0,
    "Scrolling deep in the archive never adds a delay for preceding cards",
  );
  archiveWave();
  assert.equal(timers.size, 0);
}

function verifyMarkup() {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const ts = require("typescript");
  const historyMotion = loadHistoryMotion();
  const catalogs = Object.fromEntries(
    ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].map((id) => [id, {}]),
  );
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "assets/js/locales/additions.js"), "utf8"),
    { WorkTimeApp: { data: { locales: catalogs } } },
  );
  for (const catalog of Object.values(catalogs)) {
    assert.equal(catalog["import.mergePrompt"].split("\n").length, 2);
    assert.equal(catalog["import.deleteSummary"].split("\n").length, 2);
    assert(catalog["import.historyRecords"].includes("{count}"));
    assert(catalog["import.historyDates"].includes("{count}"));
    assert(catalog["import.monthWorkdays"].includes("{recorded}/{count}"));
    assert(catalog["import.importedAt"].includes("{time}"));
  }
  const view = {
    rows: [],
    historyMode: true,
    historyVisible: true,
    historyTransitioning: false,
    historyLoadStatus: "ready",
    historyCardCount: 0,
    historyPresented: true,
    mergeBusy: false,
    canMerge: true,
    merge() {},
    historyAction: null,
    actionBusy: false,
  };
  const iconExports = {};
  vm.runInNewContext(
    ts.transpileModule(
      fs.readFileSync(path.join(root, "src/tabler-icons.tsx"), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
        },
      },
    ).outputText,
    { exports: iconExports, require },
  );
  const exports = {};
  let modalProps;
  const source = ts.transpileModule(
    fs.readFileSync(path.join(root, "src/imports/ImportRecords.tsx"), "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
  vm.runInNewContext(source, {
    exports,
    WorkTimeApp: {
      i18n: {
        t: (key, values) =>
          key === "oa.records"
            ? `${values.count} 条记录`
            : catalogs["zh-CN"][key]
              ? catalogs["zh-CN"][key].replace(
                  /\{(\w+)\}/g,
                  (_, name) => values?.[name] ?? "",
                )
              : "自动合并",
      },
    },
    require: (name) => {
      if (name === "../components/Btn")
        return require("./verify-btn.cjs").loadBtn();
      // Modal portals are client-only. Inspect their configuration and render
      // the actual content/footer slots without starting a browser.
      if (name === "../components/DeferredModal")
        return (props) => {
          modalProps = props;
          return props.open
            ? props.modalRender(
                React.createElement(
                  "section",
                  { role: "dialog" },
                  React.createElement("h2", null, props.title),
                  props.children,
                  props.footer,
                ),
              )
            : null;
        };
      if (name === "../ApplicationTheme") return { useLanguage() {} };
      if (name === "./records") return { useImportRecords: () => view };
      if (name === "./history-motion") return historyMotion;
      if (name === "../tabler-icons") return iconExports;
      return require(name);
    },
  });
  const html = () =>
    renderToStaticMarkup(React.createElement(exports.ImportHistoryMergeButton));
  const loadingLabel = (markup) =>
    markup.match(
      /<span class="import-history-button-label">[\s\S]*?<\/span>/,
    )?.[0];
  assert.match(html(), /id="mergeImports"/);
  assert.match(html(), /href="#icon-list-details"/);
  assert.match(html(), /按月合并/);
  assert(!html().includes("disabled="));
  const mergeLabel = loadingLabel(html());
  assert(mergeLabel);
  view.mergeBusy = true;
  assert.match(html(), /disabled=""/);
  assert.match(html(), /ant-btn-loading/);
  assert.match(html(), /aria-busy="true"/);
  assert.equal(
    loadingLabel(html()),
    mergeLabel,
    "Loading preserves the header button's label footprint",
  );
  view.mergeBusy = false;
  view.canMerge = false;
  assert.match(html(), /disabled=""/);
  view.historyMode = false;
  assert.match(
    html(),
    /id="mergeImports"/,
    "The parked history page retains its button and grid footprint",
  );
  assert.match(html(), /disabled=""/);
  assert.match(html(), /inert=""/);
  view.historyMode = true;
  assert.match(html(), /id="mergeImports"/);
  const actionHtml = (fromDetail = false) =>
    renderToStaticMarkup(
      React.createElement(exports.ImportHistoryAction, { fromDetail }),
    );
  view.historyAction = {
    kind: "delete",
    message: catalogs["zh-CN"]["import.deleteSummary"].replace(
      "{affected}",
      "90",
    ),
    dateRange: { start: "2026-09-01", end: "2026-11-29" },
  };
  assert.match(actionHtml(), /<p>删除这次导入？<\/p>/);
  assert.match(actionHtml(), /<time[^>]*>2026\/09\/01<\/time>/);
  assert.match(actionHtml(), /<time[^>]*>2026\/11\/29<\/time>/);
  assert.match(
    actionHtml(),
    /class="import-history-action-detail">涉及 90 个日期。/,
  );
  view.historyAction.dateRange = { start: "2026-11-29", end: "2026-11-29" };
  assert.equal((actionHtml().match(/<time /g) || []).length, 1);
  assert.match(actionHtml(), /id="confirmDeleteImport"/);
  assert.match(actionHtml(), /id="cancelHistoryAction"/);
  assert.match(actionHtml(), /role="dialog"/);
  assert.equal(modalProps.getContainer, false, "Keep modal inside history");
  assert.equal(modalProps.scrollLock, false, "Do not lock the whole page");
  assert.equal(modalProps.destroyOnHidden, true);
  assert.equal(modalProps.width, "100%", "Fit the sidebar rather than 560px");
  assert.equal(modalProps.mask.closable, true);
  assert.equal(modalProps.mask.blur, false);
  const deleteLabel = loadingLabel(actionHtml());
  assert(deleteLabel);
  view.actionBusy = true;
  assert.match(actionHtml(), /id="cancelHistoryAction"[^>]*disabled=""/);
  assert.match(actionHtml(), /ant-btn-loading/);
  assert.equal(
    loadingLabel(actionHtml()),
    deleteLabel,
    "Deletion loading leaves the full label in normal flow",
  );
  assert.equal(modalProps.keyboard, false, "Do not dismiss during deletion");
  assert.equal(
    modalProps.mask.closable,
    false,
    "Do not dismiss via mask during deletion",
  );
  view.actionBusy = false;
  view.historyAction.fromDetail = true;
  view.historyMode = false;
  assert.equal(actionHtml(), "");
  assert.match(actionHtml(true), /id="confirmDeleteImport"/);
  view.historyMode = true;
  view.historyAction = {
    kind: "merge",
    message: catalogs["zh-CN"]["import.mergePrompt"],
  };
  assert.match(actionHtml(), /<p>按月合并导入记录？<\/p>/);
  assert.match(
    actionHtml(),
    /class="import-history-action-detail">重复日期保留最新记录。/,
  );
  assert.match(actionHtml(), /id="confirmMergeImports"/);
  const confirmLabel = loadingLabel(actionHtml());
  assert(confirmLabel);
  view.mergeBusy = true;
  assert.match(actionHtml(), /ant-btn-loading/);
  assert.match(actionHtml(), /aria-busy="true"/);
  assert.equal(
    loadingLabel(actionHtml()),
    confirmLabel,
    "Merging cannot introduce a label reflow while busy",
  );
  assert.equal(modalProps.keyboard, false, "Do not dismiss during merge");
  view.mergeBusy = false;
  view.historyAction = {
    kind: "classified",
    message: catalogs["zh-CN"]["import.mergeUnchanged"],
  };
  const classifiedMarkup = actionHtml();
  assert.match(classifiedMarkup, /<p>已按月份分类<\/p>/);
  assert.match(classifiedMarkup, /知道了/);
  assert(!classifiedMarkup.includes('id="confirmMergeImports"'));
  assert.equal((classifiedMarkup.match(/<button /g) || []).length, 1);
  view.historyAction = null;
  assert.equal(
    actionHtml(),
    "",
    "Completed actions do not show a result modal",
  );
  view.historyAction = { kind: "merge", message: "重试合并", error: true };
  assert.match(actionHtml(), /role="alert"/);
  assert.match(actionHtml(), /id="confirmMergeImports"/);
  view.historyMode = false;
  assert.equal(actionHtml(), "", "History modals stay out of parse results");
  view.historyMode = true;
  view.historyAction = null;
  assert.equal(actionHtml(), "");
  const conflict = '已有 08:49–18:17；本次 08:48–18:25 <来源> & "校对"';
  view.rows = [
    {
      date: "2026-11-04",
      time: "08:48 - 18:25",
      restDay: "",
      anomaly: "",
      conflict,
    },
    {
      date: "2026-11-03",
      time: "09:10 -",
      restDay: "",
      anomaly: "缺少下班时间",
      conflict,
    },
    {
      date: "2026-11-02",
      time: "-",
      restDay: "休息日",
      anomaly: "",
      conflict: "",
    },
  ];
  const markup = renderToStaticMarkup(React.createElement(exports.ImportRows));
  const articles = [
    ...markup.matchAll(/<article[^>]*>([\s\S]*?)<\/article>/g),
  ].map((match) => match[1]);
  assert.equal(articles.length, 3);
  assert(!markup.includes("data-conflict="));
  assert(!markup.includes("<select"));
  assert(!markup.includes('class="conflict"'));
  assert.match(articles[0], /class="import-record-conflict"/);
  assert.match(articles[0], /data-hint="detail"/);
  assert.match(articles[0], /tabindex="0"/);
  assert.match(
    articles[0],
    /data-hint-text="已有 08:49–18:17；本次 08:48–18:25 &lt;来源&gt; &amp; &quot;校对&quot;"/,
  );
  assert.match(articles[0], /href="#icon-info"/);
  assert.match(articles[1], /href="#icon-warning"/);
  assert.equal(
    (articles[1].match(/role="img"/g) || []).length,
    1,
    "Anomaly and conflict share one status icon",
  );
  assert(articles[1].includes("缺少下班时间\n已有"));
  assert(
    !markup.replace(/<[^>]*>/g, "").includes("已有"),
    "Conflict details are not visible row text",
  );
  assert(articles[0].includes("08:48 - 18:25"));
  assert(!articles[2].includes('role="img"'));
  view.history = [
    {
      id: "month",
      when: "2026/11/29",
      title: "2026/11/01 - 2026/11/29",
      range: "2026/11/01 - 2026/11/29",
      count: 29,
      workdays: 21,
      recordedWorkdays: 19,
    },
  ];
  const historyMarkup = renderToStaticMarkup(
    React.createElement(exports.ImportHistory),
  );
  const historyText = historyMarkup.replace(/<[^>]*>/g, "");
  assert.match(historyText, /29 条记录.*工作日记录：19\/21/);
  assert.match(historyMarkup, /class="import-history-entry"/);
  assert.match(historyMarkup, /class="import-history-entry-clip"/);
  assert.equal(
    (historyMarkup.match(/data-history-reveal-row=""/g) || []).length,
    3,
    "Data cards expose their title and two metadata rows for the matching wave",
  );
  assert.match(historyMarkup, /<h3>2026\/11\/01 - 2026\/11\/29<\/h3>/);
  assert.match(historyText, /导入时间：2026\/11\/29/);
  assert.match(
    historyMarkup,
    /<button type="button" class="import-history-open" data-view-import="month"/,
  );
  assert.equal(
    (historyMarkup.match(/<button /g) || []).length,
    2,
    "A card has one native detail action and a separate delete button",
  );
  assert(
    !historyMarkup.includes('href="#icon-info"'),
    "The card no longer has an info button",
  );
  assert(
    !historyMarkup.includes("import-history-complete"),
    "Incomplete workday coverage has no check",
  );
  view.history[0].recordedWorkdays = 21;
  const completeMarkup = renderToStaticMarkup(
    React.createElement(exports.ImportHistory),
  );
  assert.match(
    completeMarkup,
    /<svg[^>]*width="1em"[^>]*height="1em"[^>]*class="import-history-complete"/,
  );
  assert.match(completeMarkup.replace(/<[^>]*>/g, ""), /工作日记录：21\/21/);
  assert.match(completeMarkup, /href="#icon-checks"/);
  view.history[0].workdays = 0;
  view.history[0].recordedWorkdays = 0;
  assert(
    !renderToStaticMarkup(React.createElement(exports.ImportHistory)).includes(
      "import-history-complete",
    ),
    "A month with no expected workdays must not claim complete coverage",
  );
  view.history[0].workdays = 21;
  view.history[0].recordedWorkdays = 19;
  view.historyLoadStatus = "loading";
  view.historyCardCount = 3;
  const skeletonMarkup = renderToStaticMarkup(
    React.createElement(exports.ImportHistory),
  );
  assert.equal(
    (
      skeletonMarkup.match(
        /class="import-history-face import-history-skeleton"/g,
      ) || []
    ).length,
    3,
  );
  assert.match(skeletonMarkup, /aria-busy="true"/);
  assert(!skeletonMarkup.includes("data-history-id="));
  assert.equal(
    (skeletonMarkup.match(/class="history-skeleton-action"/g) || []).length,
    3,
  );
  assert.equal(
    (skeletonMarkup.match(/class="history-skeleton-icon"/g) || []).length,
    3,
  );
  assert.equal(
    (skeletonMarkup.match(/class="import-history-meta"/g) || []).length,
    3,
  );
  const countMarkup = () =>
    renderToStaticMarkup(React.createElement(exports.ImportHistoryCount));
  assert.match(countMarkup(), /id="importHistoryCount" class="muted"/);
  assert.match(countMarkup(), /<span>共 3 条记录<\/span>/);
  assert(
    !countMarkup().includes("skeleton"),
    "Known record count needs no skeleton",
  );
  assert(!countMarkup().includes("有效日期"), "Unknown valid dates stay empty");
  view.historyValidDates = 90;
  assert.match(
    countMarkup(),
    /id="importHistoryDates" class="is-history-preparing"/,
  );
  assert.match(countMarkup(), /90 个有效日期/);
  view.historyCountMode = false;
  view.resultsCountText = "90 条记录 · 0 条异常";
  assert.match(countMarkup(), /90 条记录 · 0 条异常/);
  assert(!countMarkup().includes("importHistoryDates"));
  view.historyCountMode = true;
  view.historyLoadStatus = "error";
  view.historyLoadError = "读取失败";
  assert.match(
    renderToStaticMarkup(React.createElement(exports.ImportHistory)),
    /role="alert"/,
  );
  view.historyLoadStatus = "ready";
  const handoffMarkup = renderToStaticMarkup(
    React.createElement(exports.ImportHistory),
  );
  assert.equal(
    (handoffMarkup.match(/<article /g) || []).length,
    1,
    "A handoff retains one card frame rather than two full card layers",
  );
  assert.match(
    handoffMarkup,
    /class="import-history-face import-history-skeleton"/,
  );
  assert.match(
    handoffMarkup,
    /class="import-history-face import-history-content is-history-preparing"/,
  );
  assert(
    !handoffMarkup.includes(
      'class="import-history-cards is-history-preparing"',
    ),
    "The card frames must never fade to transparent",
  );
  assert.match(
    handoffMarkup,
    /class="import-history-entry" inert=""/,
    "The card remains inert during its initial crossfade",
  );
  const handoffDelete = handoffMarkup.match(
    /<button[^>]*data-delete-import="month"[^>]*>/,
  )?.[0];
  assert(
    handoffDelete && !handoffDelete.includes('disabled=""'),
    "Crossfading preserves the delete button's normal red appearance",
  );
  view.actionBusy = true;
  const busyHistoryMarkup = renderToStaticMarkup(
    React.createElement(exports.ImportHistory),
  );
  assert.match(
    busyHistoryMarkup,
    /<button[^>]*data-delete-import="month"[^>]*disabled=""/,
    "Real delete/merge operations still disable card actions",
  );
  view.actionBusy = false;
  const css = require("postcss").parse(
    fs.readFileSync(path.join(root, "assets/css/summary.css"), "utf8") +
      fs.readFileSync(
        path.join(root, "src/styles/summary-sidebar.css"),
        "utf8",
      ) +
      fs.readFileSync(path.join(root, "src/styles/import-panels.css"), "utf8") +
      fs.readFileSync(path.join(root, "assets/css/dialogs.css"), "utf8") +
      fs.readFileSync(path.join(root, "src/components/btn.css"), "utf8"),
  );
  const declarations = (selector) => {
    const result = {};
    css.walkRules((rule) => {
      if (rule.selector.replace(/\s+/g, " ").trim() === selector)
        rule.walkDecls((decl) => (result[decl.prop] = decl.value));
    });
    return result;
  };
  assert.equal(
    declarations("body #importDialog .sidebar-history-heading").display,
    "grid",
  );
  const button = declarations(
    "body #importDialog .sidebar-history-heading > .import-history-merge",
  );
  assert.equal(button["justify-self"], "end");
  assert.equal(button["--control-height"], "28px");
  const count = declarations(
    "body #importDialog .sidebar-history-heading #importHistoryCount",
  );
  assert.equal(count["grid-row"], "2");
  assert.equal(count["text-align"], "left");
  const entryStyle = declarations("body #importDialog .import-history-entry");
  const faceStyle = declarations("body #importDialog .import-history-face");
  assert.equal(
    faceStyle["grid-area"],
    "1 / 1",
    "Both faces occupy one layout cell during the handoff",
  );
  assert.equal(faceStyle.display, "grid");
  assert.equal(
    declarations("body #importDialog .import-history-content")[
      "pointer-events"
    ],
    "none",
  );
  assert.equal(
    declarations(
      "body #importDialog .import-history-content [data-delete-import]",
    )["pointer-events"],
    "auto",
    "The delete action remains clickable above the stretched card button",
  );
  const openStyle = declarations("body #importDialog .import-history-open");
  assert.equal(openStyle.position, "absolute");
  assert.equal(openStyle.inset, "0");
  assert.equal(openStyle["z-index"], "1");
  assert.equal(
    declarations("body #importDialog .import-history-open:focus-visible")
      .outline,
    "none",
    "Card navigation must not paint a focus ring",
  );
  assert.equal(
    declarations(
      "body #importDialog .import-history-item [data-delete-import]",
    )["z-index"],
    "2",
    "Delete stays above the card's detail control",
  );
  const completeStyle = declarations(
    "body #importDialog .import-history-complete",
  );
  assert.equal(completeStyle.width, "1.5em");
  assert.equal(completeStyle.height, "1.5em");
  assert.equal(completeStyle.color, "var(--ui-badge-success-text)");
  assert.equal(
    declarations("body #importDialog .import-history-skeleton h3")["min-width"],
    "0",
  );
  const skeletonAction = declarations(
    "body #importDialog .history-skeleton-action",
  );
  assert.equal(skeletonAction.width, "1.428571rem");
  assert.equal(skeletonAction.height, "1.428571rem");
  assert.equal(
    declarations("body #importDialog .history-skeleton-title").width,
    "23ch",
  );
  assert.equal(entryStyle["grid-template-rows"], "1fr");
  assert.match(entryStyle.transition, /grid-template-rows 260ms/);
  const leavingStyle = declarations(
    "body #importDialog .import-history-entry.is-leaving",
  );
  assert.equal(leavingStyle["grid-template-rows"], "0fr");
  assert.equal(leavingStyle.opacity, "0");
  assert.equal(leavingStyle["pointer-events"], "none");
  const clipStyle = declarations(
    "body #importDialog .import-history-entry-clip",
  );
  assert.equal(clipStyle["min-height"], "0");
  assert.equal(clipStyle.overflow, "hidden");
  assert.equal(
    declarations("body #importDialog .import-history-region").position,
    "relative",
  );
  for (const selector of [
    "body :is(#importDialog, #sourceDialog) .import-history-modal-root",
    "body :is(#importDialog, #sourceDialog) .import-history-modal-root .ant-modal-mask",
    "body :is(#importDialog, #sourceDialog) .import-history-modal-root .ant-modal-wrap",
  ])
    assert.equal(declarations(selector).position, "absolute");
  assert.equal(
    declarations(
      "body :is(#importDialog, #sourceDialog) .import-history-modal-root",
    ).inset,
    "0",
  );
  const modalWrap = declarations(
    "body :is(#importDialog, #sourceDialog) .import-history-modal-root .ant-modal-wrap",
  );
  assert.equal(modalWrap["padding-inline"], "20px");
  assert.equal(
    declarations(
      "body :is(#importDialog, #sourceDialog) .import-history-modal",
    )["max-width"],
    "none",
  );
  assert.equal(
    modalWrap["align-items"],
    "safe center",
    "Short history areas must allow scrolling to all modal content",
  );
  assert.equal(
    declarations(
      "body :is(#importDialog, #sourceDialog) .import-history-action-buttons",
    ).display,
    "grid",
  );
  const loadingIcon = declarations(".hw-btn-loading-overlay");
  assert.equal(
    loadingIcon.position,
    "absolute",
    "The spinner must not squeeze or wrap the button label",
  );
  assert.equal(loadingIcon.inset, "0");
  assert.equal(loadingIcon["place-items"], "center");
  const loadingText = declarations(
    ".hw-btn[data-btn-loading-overlay] > .hw-btn-content",
  );
  assert.equal(loadingText.visibility, "hidden");
  assert(
    !loadingText.display && !loadingText.position,
    "Busy labels keep their original width, line wrapping and height",
  );
  assert.equal(
    declarations(
      "body :is(#importDialog, #sourceDialog) .import-history-action-range > time",
    )["white-space"],
    "nowrap",
    "Keep each date intact when the range wraps",
  );
  css.walkRules((rule) => {
    assert(
      !rule.selector.split(",").includes("#deleteImportDialog"),
      "Remove the legacy fixed-width delete dialog rule",
    );
  });
}
async function verifyController() {
  run("assets/js/ui/workspace.js");
  const calendarMotion = [],
    deletionReveals = [],
    importReveals = [],
    fadedDates = [],
    deletionSaveFailures = [];
  let releaseDeletionFade;
  const workspace = W.ui.createWorkspace({
    document: { querySelector: () => null },
    model: {},
    notifications: {
      renderOAStaleNotice() {},
      updateNotificationEmptyState() {},
    },
    renderStats() {},
    renderCalendar(
      _keepLeavePanel,
      {
        animateContent,
        revealAttendanceDeletion,
        revealImportedDates,
        startTiming,
      } = {},
    ) {
      calendarMotion.push(animateContent);
      deletionReveals.push(revealAttendanceDeletion);
      importReveals.push(revealImportedDates && plain(revealImportedDates));
      for (const phase of [
        "monthData",
        "dateCellsAndMotion",
        "yearPreparation",
      ])
        startTiming?.(phase)();
    },
    renderEditor() {},
  });
  const makeController = (
    stateOwner,
    animated = false,
    hydrate = () => stateOwner.hydrateImports(),
  ) => {
    const application = importApplication(stateOwner);
    const elements = new Map();
    const listeners = new Map();
    const element = (id) => {
      if (!elements.has(id))
        elements.set(id, {
          id,
          parentElement: { id: "importResultsStage" },
          value: "",
          disabled: false,
          open: false,
          dataset: {},
          style: { opacity: "" },
          inert: false,
          getClientRects: () => [{}],
          classList: {
            values: new Set(),
            add(value) {
              this.values.add(value);
            },
            remove(value) {
              this.values.delete(value);
            },
            toggle(value, force) {
              const present = force ?? !this.values.has(value);
              if (present) this.values.add(value);
              else this.values.delete(value);
            },
            contains(value) {
              return this.values.has(value);
            },
          },
          setAttribute() {},
          removeAttribute() {},
          querySelector() {
            return id === "sourceBody" ? null : element(id + "-heading");
          },
          querySelectorAll() {
            return [];
          },
          close() {
            this.open = false;
            listeners.get(id + ":close")?.();
          },
        });
      return elements.get(id);
    };
    const view = {
      rows: [],
      history: [],
      historyLoadStatus: "idle",
      historyCardCount: 0,
      historyLoadError: "",
      historyVisible: false,
      historyTransitioning: false,
      historyRevealed: false,
      historyMode: true,
      mergeBusy: false,
      canMerge: false,
    };
    const messages = [];
    let renders = 0;
    const transitions = [];
    let activeTransition,
      queuedTransition,
      currentPage = "importHistoryPage";
    const shared = {
      defer(key, paint) {
        paint();
      },
      reset(scope, page) {
        currentPage = page.id;
      },
      finish() {
        activeTransition?.finish();
      },
      transition(request) {
        if (activeTransition) {
          queuedTransition = request;
          return;
        }
        if (request.to.id === currentPage) {
          request.prepare?.();
          request.commit?.();
          return;
        }
        view.historyTransitioning = true;
        const track = {
          ...request,
          finish() {
            if (activeTransition !== track) return;
            currentPage = request.to.id;
            request.commit?.();
            activeTransition = null;
            view.historyTransitioning = false;
            const next = queuedTransition;
            queuedTransition = null;
            if (next) shared.transition(next);
          },
        };
        activeTransition = track;
        request.prepare?.();
        transitions.push(track);
      },
    };
    W.ui.sidebarTransition = animated ? shared : undefined;
    W.ui.importRecords = view;
    W.ui.secondary = {};
    W.ui.workspaceViews = { oaActions: {} };
    W.ui.confirmations = { removal: {}, close() {} };
    W.ui.createEventScope = () => ({
      listen(node, event, handler) {
        listeners.set(node.id + ":" + event, handler);
      },
      handler(node, event, handler) {
        node[event] = handler;
      },
      dispose() {},
    });
    W.i18n = {
      locale: "zh-CN",
      message: (value) => value,
      t: (key, values = {}) => key + JSON.stringify(values),
    };
    run(
      published
        ? "_site/assets/js/ui/secondary-runtime.min.js"
        : "assets/js/controllers/imports.js",
    );
    const index = W.services.importIndex.create({ core: D.observations });
    const metrics = { calendars: 0, descriptions: 0 };
    const describe = index.describe.bind(index);
    index.describe = (...args) => {
      metrics.descriptions++;
      return describe(...args);
    };
    const controller = W.ui.secondary.imports({
      element,
      core: {
        ...D.observations,
        ...D.time,
        ...D.calendar,
        calendarInfo(...args) {
          metrics.calendars++;
          return D.calendar.calendarInfo(...args);
        },
      },
      escape: (value) =>
        String(value)
          .replaceAll("&", "&amp;")
          .replaceAll('"', "&quot;")
          .replaceAll("<", "&lt;"),
      model: {
        get state() {
          return stateOwner.state;
        },
        selected: "2026-01-02",
      },
      application,
      hydrateImports: hydrate,
      importIndex: index,
      actions: {
        render(options) {
          renders++;
          workspace.render(options);
        },
        fadeAttendanceDeletion(dates) {
          fadedDates.push(plain(dates));
          return new Promise((resolve) => {
            releaseDeletionFade = resolve;
          });
        },
        toast(message, kind) {
          messages.push({ message, kind });
        },
        open(id, options) {
          options?.beforeOpen?.();
          const wasOpen = element(id).open;
          element(id).open = true;
          if (id === "importDialog" && !wasOpen)
            listeners.get("importDialog:sidebar-open")?.();
          if (id === "sourceDialog" && !wasOpen && element("importDialog").open)
            listeners.get("importDialog:sidebar-hide")?.();
        },
        clone: () => assert.fail("Deletion preview must not clone all history"),
        saveFeedback(saved) {
          if (!saved) deletionSaveFailures.push(saved);
        },
      },
      clock: {
        year: () => 2026,
        today: () => "2026-01-04",
        now: () => new Date("2026-01-04T00:00:00Z"),
      },
      clipboard: {},
    });
    controller.bind();
    return {
      controller,
      view,
      element,
      messages,
      listeners,
      transitions,
      renders: () => renders,
      metrics: () => ({ ...metrics }),
      remountHistoryList() {
        const previous = element("importHistoryList");
        elements.delete("importHistoryList");
        const current = element("importHistoryList");
        assert.notEqual(
          current,
          previous,
          "A new visit creates a new list node",
        );
        return current;
      },
    };
  };
  const settle = async () => {
    for (let i = 0; i < 32; i++) await Promise.resolve();
  };
  let writes = 0;
  let release;
  const application = owner(fixture(), () => {
    writes++;
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  const ui = makeController(application);
  ui.controller.openImport();
  await settle();
  assert(ui.view.historyMode && ui.view.canMerge);
  ui.element("pasteText").value = "01/10\n08:00\n18:00";
  ui.element("pasteText").oninput();
  assert(
    ui.view.historyMode,
    "Keep history and merge visible until parsing succeeds",
  );
  assert(!ui.view.canMerge, "Pending input disables the history action");
  await ui.view.merge();
  assert.equal(writes, 0);
  ui.listeners.get("importDialog:close")();
  assert(
    ui.element("pasteText").value,
    "A stale native close cannot reset a reopened draft",
  );
  ui.element("importDialog").close();
  ui.controller.openImport();
  await settle();
  ui.view.merge();
  assert.equal(writes, 0, "Opening the merge prompt must not write data");
  assert.equal(ui.view.historyAction.kind, "merge");
  ui.view.cancelHistoryAction();
  assert.equal(ui.view.historyAction, null);
  assert.equal(writes, 0, "Cancelling the merge leaves data untouched");
  ui.view.merge();
  const merging = ui.view.confirmHistoryAction();
  assert(ui.view.mergeBusy);
  assert(ui.element("pasteText").disabled);
  await settle();
  await ui.view.merge();
  assert.equal(writes, 1, "Repeated button clicks are ignored while saving");
  release({ persisted: true });
  await merging;
  assert(!ui.view.mergeBusy && ui.view.canMerge);
  assert(!ui.element("pasteText").disabled);
  assert.equal(ui.view.history.length, 2);
  assert.equal(ui.renders(), 1);
  assert.equal(
    ui.view.historyAction,
    null,
    "Merging closes without a result modal",
  );
  assert.equal(
    ui.messages.length,
    0,
    "Successful merging needs no extra notice",
  );
  assertMerged(application.state);
  await ui.view.merge();
  assert.equal(ui.view.historyAction.kind, "classified");
  assert.equal(ui.view.historyAction.message, "import.mergeUnchanged{}");
  await ui.view.confirmHistoryAction();
  assert.equal(writes, 1, "Already classified imports are never written again");
  ui.view.cancelHistoryAction();
  assert.equal(ui.view.historyAction, null);
  // A visit remounts the list, while its permanent page owns delegation.
  assert.equal(ui.remountHistoryList().onclick, undefined);
  await ui.element("importHistoryPage").onclick({
    target: {
      closest: (selector) =>
        selector === "[data-view-import]"
          ? { dataset: { viewImport: "tie-b" } }
          : null,
    },
  });
  await settle();
  assert(ui.element("sourceDialog").open, "A remounted card opens its details");
  assert(ui.element("sourceBody").innerHTML.includes("19:30"));
  assert(!ui.element("sourceBody").innerHTML.includes("18:30"));
  assert.doesNotMatch(ui.element("sourceBody").innerHTML, /aria-current/);
  ui.element("pasteText").value = "02/10\n08:00\n18:00";
  ui.controller.openImport();
  assert(!ui.view.historyMode, "Parse results hide the history action");
  await ui.view.merge();
  assert.equal(writes, 1);
  ui.element("importDialog").close();
  await settle();
  assert(ui.view.historyMode);
  ui.controller.dispose();
  assert.equal(ui.view.merge, undefined);
  const sources = makeController(owner(fixture()));
  const body = sources.element("sourceBody");
  let detailPaints = 0;
  let detailMarkup = "";
  Object.defineProperty(body, "innerHTML", {
    get: () => detailMarkup,
    set(value) {
      detailPaints++;
      detailMarkup = value;
    },
  });
  const scrolls = [];
  const list = Object.assign(new EventTarget(), {
    scrollTop: 0,
    clientTop: 2,
    clientHeight: 100,
    getBoundingClientRect: () => ({ top: 100 }),
    scrollTo(options) {
      scrolls.push(plain(options));
      if (options.behavior === "instant") this.scrollTop = options.top;
    },
  });
  const row = {
    parentElement: list,
    getBoundingClientRect: () => ({ top: 315 - list.scrollTop, height: 30 }),
  };
  let reducedMotion = false;
  let narrowScreen = false;
  let layoutObserver;
  const sidebarScrolls = [];
  sources.element("sourceDialog").closest = (selector) => {
    assert.equal(selector, ".summary-sidebar");
    return { scrollIntoView: (options) => sidebarScrolls.push(plain(options)) };
  };
  context.window = {
    ResizeObserver: class {
      constructor(callback) {
        this.notify = callback;
        layoutObserver = this;
      }
      observe(target) {
        assert.equal(target, list);
      }
      disconnect() {
        this.disconnected = true;
      }
    },
    matchMedia(query) {
      if (query === "(max-width: 1150px)") return { matches: narrowScreen };
      assert.equal(query, "(prefers-reduced-motion: reduce)");
      return {
        get matches() {
          return reducedMotion;
        },
      };
    },
  };
  const pulses = [];
  W.ui.animationCompat = {
    animate(target, frames, timing) {
      assert.equal(target, row);
      assert.equal(timing.duration, 1400);
      assert.equal(frames.length, 5);
      assert.equal(frames[0].boxShadow, frames[4].boxShadow);
      assert.equal(frames[1].boxShadow, frames[3].boxShadow);
      assert.notEqual(frames[0].boxShadow, frames[1].boxShadow);
      const pulse = { cancelled: false };
      pulses.push(pulse);
      return {
        finished: new Promise(() => {}),
        cancel() {
          pulse.cancelled = true;
        },
      };
    },
  };
  body.querySelector = (selector) => {
    assert.equal(selector, 'article[aria-current="true"]');
    assert(sources.element("sourceDialog").open);
    return row;
  };
  let entryValid = true;
  await sources.controller.showSources("2026-01-04", () => entryValid);
  assert.match(body.innerHTML, /aria-current="true"><strong[^>]*>2026\/01\/04/);
  assert.deepEqual(scrolls, [], "Wait for the list to enter before scrolling");
  assert.equal(pulses.length, 0);
  list.clientHeight = 0;
  sources.listeners.get("sourceDialog:sidebar-entered")();
  assert.deepEqual(scrolls, [], "A zero-height list waits for layout");
  list.clientHeight = 100;
  layoutObserver.notify();
  assert(layoutObserver.disconnected);
  assert.deepEqual(scrolls, [{ top: 178, behavior: "smooth" }]);
  assert.equal(list.scrollTop, 0, "Do not jump to the record");
  assert.equal(body.scrollTop, 0, "Leave the outer detail panel at the top");
  list.scrollTop = 130;
  list.dispatchEvent(new Event("scrollend"));
  list.dispatchEvent(new Event("scroll"));
  assert.equal(pulses.length, 0, "An early scrollend cannot trigger the cue");
  entryValid = false;
  list.scrollTop = 155;
  list.dispatchEvent(new Event("scroll"));
  list.dispatchEvent(new Event("scroll"));
  assert.equal(
    pulses.length,
    1,
    "A committed reveal cues the visible row once",
  );
  await sources.controller.showSources("2026-01-04");
  assert.equal(detailPaints, 1, "Reuse the open detail and its scrollport");
  assert.equal(scrolls.length, 1, "Do not recenter a fully visible record");
  assert.equal(list.scrollTop, 155);
  assert.equal(pulses.length, 2, "Repeat clicks replay the cue in place");
  assert(pulses[0].cancelled);
  list.scrollTop = 40;
  await sources.controller.showSources("2026-01-04");
  assert.equal(
    detailPaints,
    1,
    "An offscreen record keeps the same scrollport",
  );
  assert.equal(scrolls.length, 2, "Reveal a record that was scrolled away");
  assert.deepEqual(scrolls.at(-1), { top: 178, behavior: "smooth" });
  assert(pulses[1].cancelled);
  await sources.controller.showSources("2026-01-05");
  const [highlight] = body.innerHTML.match(
    /<article[^>]*aria-current="true".*?<\/article>/g,
  );
  assert.match(
    highlight,
    /19:30/,
    "Highlight the effective row for duplicates",
  );
  assert.equal([...body.innerHTML.matchAll(/aria-current="true"/g)].length, 1);
  assert.equal(detailPaints, 2, "Render updated detail for a new record");
  assert.equal(scrolls.length, 3);
  assert.deepEqual(scrolls.at(-1), { top: 178, behavior: "smooth" });
  list.scrollTop = 178;
  list.dispatchEvent(new Event("scroll"));
  assert.equal(pulses.length, 3, "Only the latest scroll request pulses");
  W.i18n.locale = "en";
  sources.listeners.get("undefined:worktime:languagechange")();
  await settle();
  assert.equal(detailPaints, 3, "Repaint for the new locale");
  assert.equal(pulses.length, 3, "Updating the locale does not pulse");
  assert(pulses[2].cancelled);

  reducedMotion = true;
  list.scrollTop = 0;
  await sources.controller.showSources("2026-01-05");
  assert.deepEqual(scrolls.at(-1), { top: 178, behavior: "smooth" });
  list.scrollTop = 178;
  list.dispatchEvent(new Event("scrollend"));
  assert.equal(
    pulses.length,
    4,
    "The source click cues the row in reduced motion",
  );
  assert.equal(detailPaints, 3);
  narrowScreen = true;
  await sources.controller.showSources("2026-01-05");
  assert.deepEqual(sidebarScrolls, [{ block: "nearest" }]);
  assert.equal(pulses.length, 5);
  assert(pulses[3].cancelled, "Repeat clicks replay the cue in reduced motion");
  sources.element("sourceDialog").close();
  assert(pulses[4].cancelled, "Closing removes the running cue");
  list.scrollTop = 0;
  await sources.controller.showSources("2026-01-05");
  sources.listeners.get("sourceDialog:sidebar-entered")();
  sources.element("sourceDialog").close();
  list.scrollTop = 178;
  list.dispatchEvent(new Event("scroll"));
  assert.equal(pulses.length, 5, "Closing also clears a pending cue");
  sources.controller.dispose();
  delete W.ui.animationCompat;
  delete context.window;
  const failing = owner(fixture(), async () => ({
    persisted: false,
    error: Error("quota"),
  }));
  const before = failing.state;
  const retry = makeController(failing);
  retry.controller.openImport();
  await settle();
  await retry.view.merge();
  await retry.view.confirmHistoryAction();
  assert.equal(failing.state, before);
  assert(!retry.view.mergeBusy && retry.view.canMerge);
  assert(!retry.element("pasteText").disabled);
  assert(retry.view.historyAction.message.startsWith("import.mergeFailed"));
  assert(retry.view.historyAction.error);
  retry.controller.dispose();
  const incoming = owner(fixture(), async (_state, _changes, startPhase) => {
    startPhase?.("writeQueue");
    await Promise.resolve();
    startPhase?.("transactionCommit");
    return { persisted: true };
  });
  const confirmation = makeController(incoming);
  confirmation.element("pasteText").value = "01/05\n08:00\n20:15";
  confirmation.controller.openImport();
  assert(confirmation.view.rows[0].conflict.includes("19:30"));
  assert(confirmation.view.rows[0].conflict.includes("20:15"));
  await confirmation.element("commitImport").onclick();
  await settle();
  assert.equal(
    incoming.state.days["2026-01-05"].oa.end,
    "20:15",
    "Confirming a conflict accepts the incoming record without an option control",
  );
  assert.equal(incoming.state.imports.at(-1).records[0].end, "20:15");
  assert.equal(importTimings.length, 1);
  const [timing] = importTimings;
  assert.equal(timing.status, "saved");
  assert.equal(timing.recordCount, 1);
  assert.equal(
    calendarMotion.at(-1),
    false,
    "Single-date imports also use the direct update and entry fade",
  );
  assert.deepEqual(importReveals.at(-1), ["2026-01-05"]);
  for (const phase of [
    "selectRecords",
    "hydrateImports",
    "mergeRecords",
    "writeQueue",
    "transactionCommit",
    "calendarRefresh",
    "historyRefreshStart",
  ])
    assert(timing.phasesMs[phase] >= 0, "Import measures " + phase);
  for (const phase of [
    "monthData",
    "dateCellsAndMotion",
    "yearPreparation",
    "other",
  ])
    assert(timing.calendarPhasesMs[phase] >= 0, "Import measures " + phase);
  assert(timing.historyRefreshMs >= 0 && timing.historyRefreshMs !== null);
  const measured = Object.values(timing.phasesMs).reduce(
    (sum, elapsed) => sum + elapsed,
    0,
  );
  assert(
    Math.abs(timing.totalMs - measured) <= 0.07,
    "Background history timing is separate",
  );
  confirmation.controller.dispose();
  const batchOwner = owner(D.state.defaultState());
  const batchImport = makeController(batchOwner);
  batchImport.element("pasteText").value = Array.from(
    { length: 20 },
    (_, index) => "01/" + String(index + 1).padStart(2, "0") + "\n08:00\n18:00",
  ).join("\n\n");
  batchImport.controller.openImport();
  const fadesBeforeImport = fadedDates.length;
  await batchImport.element("commitImport").onclick();
  await settle();
  assert.equal(batchOwner.state.imports[0].records.length, 20);
  assert.equal(
    calendarMotion.at(-1),
    false,
    "Bulk imports use direct reconciliation",
  );
  assert.deepEqual(
    importReveals.at(-1).sort(),
    Object.keys(batchOwner.state.days).sort(),
  );
  assert.equal(
    fadedDates.length,
    fadesBeforeImport,
    "Bulk imports do not wait for an outgoing fade",
  );
  assert.equal(importTimings.at(-1).recordCount, 20);
  batchImport.controller.dispose();
  // Match the user's screen: one 26-day import plus four overlapping test imports.
  const screenState = D.state.defaultState();
  const sampleTexts = [
    Array.from(
      { length: 26 },
      (_, index) =>
        "11/" + String(index + 1).padStart(2, "0") + "\n08:49\n18:17",
    ).join("\n\n"),
    "10/30\n08:40\n18:10\n10/31\n08:45\n18:20\n11/01\n--\n11/02\n08:52\n18:06",
    "10/31\n08:45\n19:20\n11/01\n09:00\n17:30\n11/02\n08:55\n18:40\n11/03\n08:50\n18:30",
    "11/02\n--\n11/03\n09:10\n11/04\n08:48\n18:25",
    "10/30\n08:35\n18:35\n11/03\n09:05\n19:05\n11/05\n--\n11/06\n09:15",
  ];
  sampleTexts.forEach((raw, index) => {
    const parsed = D.observations.parseText(raw, 2026, "paste", "2026-11-28");
    assert.equal(parsed.warnings.length, 0);
    const entry = log(
      "screen-" + index,
      "2026-11-28T03:0" + index + ":00Z",
      parsed.records,
    );
    screenState.imports.push(entry);
    for (const record of parsed.records)
      D.observations.applyObservation(screenState, record, entry.id);
  });
  const screenOwner = owner(screenState);
  const screen = makeController(screenOwner);
  screen.controller.openImport();
  await settle();
  assert.equal(screen.view.history.length, 5);
  assert.equal(screen.view.historyValidDates, 28);
  assert.equal(screen.view.historyCardCount, 5);
  assert(
    screen.view.canMerge,
    "The 5 imports / 28 dates screen enables Auto Merge through startup routing",
  );
  await screen.view.merge();
  assert.equal(screenOwner.state.imports.length, 5);
  await screen.view.confirmHistoryAction();
  assert.equal(screenOwner.state.imports.length, 2);
  assert.equal(screenOwner.state.days["2026-11-02"].oa.status, "off");
  assert.equal(screenOwner.state.days["2026-11-06"].oa.status, "pending");
  assert(
    screen.view.canMerge,
    "Classification remains clickable after merging",
  );
  screen.controller.dispose();

  const monthState = D.state.defaultState();
  for (const month of ["09", "10", "11"]) {
    const row = record(`2026-${month}-02`);
    monthState.imports.push(
      log(`month-${month}`, "2026-11-29T00:00:00Z", [row]),
    );
  }
  const monthUI = makeController(owner(monthState));
  monthUI.controller.openImport();
  await settle();
  for (const [month, expected, recorded] of [
    ["09", 22, 1],
    ["10", 18, 0],
    ["11", 21, 1],
  ]) {
    assert.equal(
      monthUI.view.history.find((entry) => entry.id === `month-${month}`)
        .workdays,
      expected,
      "Count complete months, including unimported and future workdays",
    );
    assert.equal(
      monthUI.view.history.find((entry) => entry.id === `month-${month}`)
        .recordedWorkdays,
      recorded,
      "Count only imported workday dates, excluding holiday records",
    );
  }
  monthUI.controller.dispose();

  const sortedState = D.state.defaultState();
  sortedState.imports = [
    log("september", "2026-11-30T02:10:00Z", [record("2026-09-30")]),
    log("november", "2026-11-29T16:03:00Z", [
      record("2026-11-01"),
      record("2026-11-29"),
    ]),
    log("october", "2026-11-29T16:03:00Z", [record("2026-10-31")]),
    log("same-range-newer-import", "2026-11-30T03:00:00Z", [
      record("2026-11-01"),
      record("2026-11-29", "08:00", "19:00"),
    ]),
    log("later-start", "2026-11-28T00:00:00Z", [record("2026-11-29")]),
    log("next-year", "2026-11-27T00:00:00Z", [record("2027-01-01")]),
    log("no-dates", "2026-12-01T00:00:00Z", []),
  ];
  const sortedOwner = owner(sortedState);
  const importsBeforeSorting = plain(sortedOwner.state.imports);
  const sortedUI = makeController(sortedOwner);
  sortedUI.controller.openImport();
  await settle();
  assert.deepEqual(
    plain(sortedUI.view.history.map((entry) => entry.id)),
    [
      "next-year",
      "later-start",
      "same-range-newer-import",
      "november",
      "october",
      "september",
      "no-dates",
    ],
    "History sorts by record end/start dates descending, with import time breaking ties and undated cards last",
  );
  assert.deepEqual(
    plain(sortedOwner.state.imports),
    importsBeforeSorting,
    "Presentation sorting preserves import storage and replay order",
  );
  sortedUI.controller.dispose();

  const customState = plain(monthState);
  customState.days["2026-11-30"] = { kind: "rest" };
  const customUI = makeController(owner(customState));
  customUI.controller.openImport();
  await settle();
  assert.equal(
    customUI.view.history.find((entry) => entry.id === "month-11").workdays,
    20,
    "Respect personal calendar overrides",
  );
  assert.equal(
    customUI.view.history.find((entry) => entry.id === "month-11")
      .recordedWorkdays,
    1,
  );
  customUI.controller.dispose();

  const coverageState = D.state.defaultState();
  coverageState.imports = [
    log(
      "full",
      "2026-11-29T00:00:00Z",
      Array.from({ length: 30 }, (_, i) =>
        record(`2026-09-${String(i + 1).padStart(2, "0")}`),
      ),
    ),
    log("partial", "2026-11-29T00:01:00Z", [
      record("2026-09-01"),
      record("2026-09-01"),
      record("2026-09-02", "22:00", "06:00", true),
      record("2026-09-06"),
    ]),
    log("rest-only", "2026-11-29T00:02:00Z", [record("2026-09-06")]),
    log("rejected-only", "2026-11-29T00:03:00Z", []),
    log("cross-month", "2026-11-29T00:04:00Z", [
      record("2026-09-30"),
      record("2026-10-01"),
      record("2026-10-10"),
    ]),
    log("missing-punches", "2026-11-29T00:05:00Z", [
      record("2026-09-07", "08:00", ""),
      record("2026-09-08", "", "18:00"),
      record("2026-09-09", "", ""),
      record("2026-09-10", "08:00", ""),
      record("2026-09-10", "", "18:00"),
      { ...record("2026-09-11", "22:00", "06:00"), status: "pending" },
    ]),
    log(
      "november-missing-punch",
      "2026-11-29T16:03:00Z",
      Array.from({ length: 29 }, (_, index) => {
        const day = index + 1;
        const date = `2026-11-${String(day).padStart(2, "0")}`;
        return day === 27 ? record(date, "08:00", "") : record(date);
      }),
    ),
  ];
  for (const id of ["partial", "rejected-only"])
    coverageState.imports.find((entry) => entry.id === id).sources[0].raw +=
      "\n\n09/03\n08:00\n18:00";
  const fullRows = coverageState.imports[0].records;
  coverageState.imports.push(
    log("hole", "2026-11-29T00:05:00Z", [
      ...fullRows.filter((row) => row.date !== "2026-09-15"),
      record("2026-09-01"),
    ]),
    log(
      "workdays-only",
      "2026-11-29T00:06:00Z",
      fullRows.filter((row) => D.calendar.calendarInfo(row.date).work),
    ),
    log("full-duplicate", "2026-11-29T00:07:00Z", [
      ...fullRows,
      record("2026-09-01"),
    ]),
    ...[
      [2024, "02", 29],
      [2026, "02", 28],
      [2026, "01", 31],
    ].map(([year, month, days]) => ({
      ...log(
        `full-${year}-${month}`,
        "2026-11-29T00:08:00Z",
        Array.from({ length: days }, (_, i) =>
          record(`${year}-${month}-${String(i + 1).padStart(2, "0")}`),
        ),
      ),
      year,
    })),
  );
  const coverageUI = makeController(owner(coverageState));
  coverageUI.controller.openImport();
  await settle();
  for (const [id, recorded, total] of [
    ["full", 22, 22],
    ["partial", 2, 22],
    ["rest-only", 0, 22],
    ["rejected-only", 0, 22],
    ["cross-month", 2, 40],
    ["missing-punches", 0, 22],
    ["november-missing-punch", 19, 21],
  ]) {
    const entry = coverageUI.view.history.find((entry) => entry.id === id);
    assert.equal(
      entry.recordedWorkdays,
      recorded,
      `${id}: unique accepted workday dates with a complete punch pair only`,
    );
    assert.equal(
      entry.workdays,
      total,
      `${id}: entire covered months including makeup workdays`,
    );
  }
  for (const [id, title] of [
    ["full", "2026/09"],
    ["full-duplicate", "2026/09"],
    ["full-2024-02", "2024/02"],
    ["full-2026-02", "2026/02"],
    ["full-2026-01", "2026/01"],
    ["partial", "2026/09/01 - 2026/09/06"],
    ["hole", "2026/09/01 - 2026/09/30"],
    ["workdays-only", "2026/09/01 - 2026/09/30"],
    ["cross-month", "2026/09/30 - 2026/10/10"],
    ["rejected-only", "2026/09/03 - 2026/09/03"],
  ])
    assert.equal(
      coverageUI.view.history.find((entry) => entry.id === id).title,
      title,
      `${id}: abbreviate only a complete accepted calendar month`,
    );
  coverageUI.controller.dispose();
  const overrideState = plain(coverageState);
  overrideState.days["2026-09-01"] = { kind: "rest" };
  overrideState.days["2026-09-06"] = { kind: "work" };
  const overrideUI = makeController(owner(overrideState));
  overrideUI.controller.openImport();
  await settle();
  assert.equal(
    overrideUI.view.history.find((entry) => entry.id === "rest-only")
      .recordedWorkdays,
    1,
    "Personal work/rest overrides apply to the numerator",
  );
  assert.equal(
    overrideUI.view.history.find((entry) => entry.id === "full")
      .recordedWorkdays,
    22,
  );
  assert.equal(
    overrideUI.view.history.find((entry) => entry.id === "full").workdays,
    22,
  );
  overrideUI.controller.dispose();

  // The controller prepares real panes and commits their semantic mode at handoff.
  const fading = makeController(owner(fixture()), true);
  fading.controller.openImport();
  await settle();
  fading.element("pasteText").value = "01/02\n08:50\n20:50";
  fading.element("pasteText").oninput();
  assert(fading.view.historyMode);
  assert.equal(fading.transitions.length, 0);
  fading.controller.openImport();
  assert(
    fading.view.historyMode,
    "History remains the committed page during preparation",
  );
  assert.equal(fading.transitions.length, 1);
  assert.equal(fading.transitions[0].refresh, true);
  assert.equal(fading.transitions[0].scope.id, "importResultsStage");
  assert.equal(fading.transitions[0].to.id, "importResultsPage");
  assert.equal(
    fading.view.rows[0].date,
    "2026-01-02",
    "The hidden real result list is ready before animation",
  );
  fading.transitions[0].finish();
  assert(!fading.view.historyMode);
  assert.equal(fading.view.history.length, 0);
  const resultsSession = fading.view.historySession;
  fading.element("pasteText").value = "";
  fading.element("pasteText").oninput();
  assert(
    fading.view.historySession > resultsSession,
    "History skeleton state is rebuilt in preparation, before result exit completes",
  );
  assert.equal(fading.view.history.length, 0);
  assert(!fading.view.historyMode, "The departing real results remain intact");
  assert.equal(fading.view.rows.length, 1);
  assert.equal(fading.transitions.length, 2);
  assert.equal(fading.transitions[1].to.id, "importHistoryPage");
  fading.transitions[1].finish();
  assert(fading.view.historyMode);
  assert.equal(fading.view.rows.length, 0);
  assert(!fading.view.historyTransitioning);
  fading.element("pasteText").value = "not attendance";
  fading.controller.openImport();
  assert.equal(
    fading.transitions.length,
    2,
    "Invalid text keeps the current history pane",
  );
  fading.element("pasteText").value = "01/03\n08:50\n20:40";
  fading.controller.openImport();
  const ongoing = fading.transitions.at(-1);
  fading.element("pasteText").value = "";
  fading.element("pasteText").oninput();
  assert.equal(
    fading.transitions.length,
    3,
    "The last target waits for the current pair",
  );
  ongoing.finish();
  assert.equal(fading.transitions.length, 4);
  fading.transitions.at(-1).finish();
  assert(fading.view.historyMode);
  assert.equal(fading.view.rows.length, 0);
  fading.controller.dispose();
  await settle();

  const repeatedMonth = D.state.defaultState();
  for (let day = 1; day <= 31; day++)
    repeatedMonth.imports.push(
      log(`day-${day}`, "2026-01-31T00:00:00Z", [
        record(`2026-01-${String(day).padStart(2, "0")}`),
      ]),
    );
  const efficient = makeController(owner(repeatedMonth));
  efficient.controller.openImport();
  await settle();
  assert.equal(efficient.view.history.length, 31);
  assert.equal(
    efficient.metrics().calendars,
    31,
    "A month shared by 31 cards is evaluated once per date, rather than 31 full walks",
  );
  assert.equal(
    efficient.metrics().descriptions,
    31,
    "Each import is described only once in a history load",
  );
  efficient.element("importDialog").close();
  efficient.controller.openImport();
  await settle();
  assert.equal(
    efficient.metrics().calendars,
    62,
    "The next visit recomputes current workday data; no detailed presentation cache is retained",
  );
  efficient.controller.dispose();
  let finishMovement,
    finishHydration,
    readCalls = 0;
  let idleBarrier = new Promise((resolve) => {
    finishMovement = resolve;
  });
  const scheduled = makeController(owner(plain(repeatedMonth)), false, () => {
    readCalls++;
    return new Promise((resolve) => {
      finishHydration = resolve;
    });
  });
  scheduled.controller.openImport();
  W.ui.sidebarTransition = { whenIdle: () => idleBarrier, finish() {} };
  await settle();
  assert.equal(
    readCalls,
    0,
    "History hydration and cleanup wait until row movement finishes",
  );
  assert.equal(scheduled.metrics().calendars, 0);
  finishMovement();
  await settle();
  assert.equal(readCalls, 1);
  idleBarrier = new Promise((resolve) => {
    finishMovement = resolve;
  });
  finishHydration();
  await settle();
  assert.equal(
    scheduled.metrics().calendars,
    0,
    "A second movement started during I/O also postpones date formatting and calendar work",
  );
  assert.equal(scheduled.view.historyLoadStatus, "loading");
  finishMovement();
  await settle();
  assert.equal(scheduled.view.historyLoadStatus, "ready");
  assert.equal(scheduled.metrics().calendars, 31);
  scheduled.controller.dispose();
  W.ui.sidebarTransition = undefined;

  // Each history visit retains only the skeleton count, with a fresh read.
  const coldState = D.state.defaultState();
  for (const [index, date] of [
    "2026-09-01",
    "2026-10-01",
    "2026-11-01",
  ].entries())
    coldState.imports.push(
      log(`cold-${index}`, "2026-11-29T00:00:00Z", [record(date)]),
    );
  let readCount = 0,
    finishRead;
  const cold = makeController(owner(plain(coldState)), false, () => {
    readCount++;
    return new Promise((resolve) => {
      finishRead = resolve;
    });
  });
  cold.controller.openImport();
  cold.controller.openImport();
  await settle();
  assert.equal(
    readCount,
    1,
    "Repeated requests during one visit share a single read",
  );
  assert.equal(cold.view.historyLoadStatus, "loading");
  assert.equal(cold.view.historyCardCount, 3);
  assert.equal(cold.view.history.length, 0);
  cold.element("importDialog").close();
  assert(!cold.view.historyVisible);
  finishRead();
  await settle();
  assert.equal(cold.view.historyLoadStatus, "idle");
  assert.equal(
    cold.view.history.length,
    0,
    "Closed pages cannot cache completed card data",
  );
  assert.equal(cold.view.historyValidDates, null);
  assert.equal(cold.view.historyCardCount, 3);
  assert(
    !cold.view.historyRevealed,
    "Finishing in a closed page cannot restore the old reveal state",
  );
  cold.controller.openImport();
  assert.equal(cold.view.historyLoadStatus, "loading");
  assert.equal(cold.view.history.length, 0);
  await settle();
  assert(cold.view.historyVisible);
  assert.equal(readCount, 2, "Reopening always reloads the card data");
  finishRead();
  await settle();
  assert.equal(cold.view.history.length, 3);
  cold.view.historyRevealed = true;
  cold.view.historySkeletonElapsed = true;
  const previousSession = cold.view.historySession;
  cold.element("importDialog").close();
  cold.controller.openImport();
  assert.equal(cold.view.history.length, 0);
  assert(!cold.view.historyRevealed && !cold.view.historySkeletonElapsed);
  assert(cold.view.historySession > previousSession);
  await settle();
  assert.equal(readCount, 3);
  const staleRead = finishRead;
  cold.element("importDialog").close();
  cold.controller.openImport();
  await settle();
  assert.equal(readCount, 4);
  staleRead();
  await settle();
  assert.equal(
    cold.view.historyLoadStatus,
    "loading",
    "An old visit cannot finish a newer visit's skeleton",
  );
  assert.equal(cold.view.history.length, 0);
  finishRead();
  await settle();
  assert.equal(cold.view.historyLoadStatus, "ready");
  assert.equal(cold.view.history.length, 3);
  cold.listeners.get("importDialog:sidebar-hide")();
  assert.equal(
    cold.view.history.length,
    0,
    "Opening a nested detail releases card data after the exit",
  );
  assert.equal(cold.view.historyCardCount, 3);
  cold.listeners.get("sourceDialog:close")();
  assert.equal(
    cold.view.historyLoadStatus,
    "loading",
    "Returning from a nested detail starts with skeletons too",
  );
  await settle();
  assert.equal(readCount, 5);
  finishRead();
  await settle();
  cold.controller.dispose();

  let attempts = 0;
  const failedRead = makeController(
    owner(plain(coldState)),
    false,
    async () => {
      if (++attempts === 1) throw Error("read failed");
    },
  );
  failedRead.controller.openImport();
  await settle();
  assert.equal(failedRead.view.historyLoadStatus, "error");
  assert(
    failedRead.view.historyLoadError.startsWith("import.historyLoadFailed"),
  );
  assert.equal(
    failedRead.messages.length,
    0,
    "Load failure belongs to the history region",
  );
  failedRead.view.retryHistory();
  await settle();
  assert.equal(failedRead.view.historyLoadStatus, "ready");
  assert.equal(failedRead.view.historyLoadError, "");
  failedRead.controller.dispose();

  const zero = makeController(owner(D.state.defaultState()), false, () =>
    assert.fail("Empty history needs no load"),
  );
  zero.controller.openImport();
  assert.equal(zero.view.historyLoadStatus, "ready");
  assert.equal(zero.view.historyCardCount, 0);
  zero.controller.dispose();

  let releaseParsedRead;
  const parsedWhileLoading = makeController(
    owner(plain(coldState)),
    false,
    () =>
      new Promise((resolve) => {
        releaseParsedRead = resolve;
      }),
  );
  parsedWhileLoading.controller.openImport();
  await settle();
  parsedWhileLoading.element("pasteText").value = "01/02\n08:50\n20:50";
  parsedWhileLoading.controller.openImport();
  const parsedCount = parsedWhileLoading.view.resultsCountText;
  assert(!parsedWhileLoading.view.historyCountMode);
  assert(!parsedWhileLoading.view.historyMode);
  releaseParsedRead();
  await settle();
  assert.equal(parsedWhileLoading.view.historyLoadStatus, "idle");
  assert.equal(parsedWhileLoading.view.history.length, 0);
  assert(!parsedWhileLoading.view.historyMode);
  assert.equal(
    parsedWhileLoading.view.resultsCountText,
    parsedCount,
    "Late history data cannot overwrite the parse-result count",
  );
  assert(!parsedWhileLoading.view.historyCountMode);
  parsedWhileLoading.controller.dispose();

  let deletePersists = true;
  const deletingOwner = owner(fixture(), async () => ({
    persisted: deletePersists,
  }));
  const deleting = makeController(deletingOwner);
  deleting.controller.openImport();
  await settle();
  const beforeDeletion = deletingOwner.state;
  deleting.remountHistoryList();
  const requestDeletion = (id = "tie-b") =>
    deleting.element("importHistoryPage").onclick({
      target: {
        closest: (selector) =>
          selector === "[data-delete-import]"
            ? { dataset: { deleteImport: id } }
            : selector === "[data-view-import]"
              ? { dataset: { viewImport: id } }
              : null,
      },
    });
  await requestDeletion("old");
  assert(
    !deleting.element("sourceDialog").open,
    "Delete takes priority over card navigation",
  );
  assert.deepEqual(
    plain(deleting.view.historyAction.dateRange),
    {
      start: "2025-12-31",
      end: "2026-01-02",
    },
    "Cross-year delete range includes accepted dates, excluding rejected raw dates",
  );
  deleting.view.cancelHistoryAction();
  deleting.remountHistoryList();
  await requestDeletion();
  assert.equal(deleting.view.historyAction.kind, "delete");
  assert.deepEqual(plain(deleting.view.historyAction.dateRange), {
    start: "2026-01-05",
    end: "2026-01-05",
  });
  assert(
    deleting.view.historyAction.message.startsWith("import.deleteSummary"),
  );
  assert.equal(
    deletingOwner.state,
    beforeDeletion,
    "Delete prompt does not mutate data",
  );
  deleting.view.cancelHistoryAction();
  assert.equal(deleting.view.historyAction, null);
  assert.equal(deletingOwner.state, beforeDeletion, "Cancel keeps the import");
  assert.equal(fadedDates.length, 0, "Cancel leaves the calendar untouched");
  await deleting.element("importHistoryPage").onclick({
    target: {
      closest: (selector) =>
        selector === "[data-view-import]"
          ? { dataset: { viewImport: "tie-b" } }
          : null,
    },
  });
  assert.equal(deleting.view.sourceImportId, "tie-b");
  deleting.element("sourceDialog").onclick({
    target: {
      closest: (selector) =>
        selector === "[data-delete-import]"
          ? { dataset: { deleteImport: "tie-b" } }
          : null,
    },
  });
  assert.equal(deleting.view.historyAction.fromDetail, true);
  const rendersBeforeDelete = calendarMotion.length;
  const confirming = deleting.view.confirmHistoryAction();
  await settle();
  assert.equal(deleting.view.historyAction, null, "Close before fading");
  assert(
    deleting.view.actionBusy,
    "Deletion retains its busy guard during the fade",
  );
  assert.deepEqual(fadedDates, [["2026-01-05"]]);
  assert.equal(
    calendarMotion.length,
    rendersBeforeDelete,
    "Hold the old cells during their fade",
  );
  releaseDeletionFade();
  await confirming;
  assert.equal(deleting.element("sourceDialog").open, false);
  assert.equal(deleting.view.sourceImportId, null);
  assert.equal(
    deletionReveals.at(-1),
    true,
    "Saved deletions reveal their new date card contents",
  );
  assert.equal(
    calendarMotion.at(-1),
    false,
    "Deletion uses direct calendar reconciliation",
  );
  assert(!deletingOwner.state.imports.some((entry) => entry.id === "tie-b"));
  assert.equal(
    deleting.view.historyAction,
    null,
    "Deleting closes without a result modal",
  );
  assert.equal(
    deleting.messages.length,
    0,
    "Successful deletion needs no extra notice",
  );
  assert(!deleting.view.actionBusy && !deleting.element("pasteText").disabled);
  deletePersists = false;
  await requestDeletion("old");
  await deleting.view.confirmHistoryAction();
  assert.equal(
    deletionReveals.at(-1),
    false,
    "Unsaved deletions skip the reveal as well",
  );
  assert.equal(fadedDates.length, 1, "An unsaved deletion skips the fade");
  assert.equal(
    calendarMotion.at(-1),
    false,
    "An unsaved deletion also updates directly",
  );
  assert.equal(deletionSaveFailures.at(-1), false);
  assert.equal(
    importTimings.length,
    2,
    "Deleting does not report import timings",
  );
  deleting.controller.dispose();
}
(async () => {
  await verifyDomainAndPersistence();
  await verifyFailuresAndWaiting();
  verifyHistoryMotion();
  await verifyFirstHistoryReveal();
  verifyMarkup();
  await verifyController();
  console.log(
    "Monthly import merge verified: chronology, ties, cross-year split, winning evidence, manual data, archive extensions/restore, source links, deletion, reimport, atomic failure/retry, pending writes, hydration, idempotence and React/button layout without a browser.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
