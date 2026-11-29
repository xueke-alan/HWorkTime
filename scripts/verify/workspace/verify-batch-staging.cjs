"use strict";
// Exercise the real controller, state owner and generated runtime without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const first = "2026-11-16",
  second = "2026-11-17",
  third = "2026-11-18";
const baseRecord = {
  start: "08:00",
  end: "17:30",
  nextDay: false,
  effectiveMinutes: null,
};

function extract(file, name, binding = false) {
  const source = read(file);
  let found;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      binding
        ? node.type === "VariableDeclarator" && node.id?.name === name
        : node.type === "AssignmentExpression" &&
          node.left?.property?.name === name
    )
      found = node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  assert.ok(found, "Actual runtime contains " + name);
  return (binding ? "const " : "") + source.slice(found.start, found.end) + ";";
}

function setup() {
  const f = fixture();
  const { app: W, Node, context, document, window } = f;
  W.domain = {};
  W.services = {
    archive: {
      error: (message, code) => Object.assign(Error(message), { code }),
    },
  };
  W.data = {};
  const run = (source) => vm.runInContext(source, context);
  for (const file of [
    "assets/js/language-config.js",
    ...["calendars", "major-festivals", "struggle-days"].map(
      (name) => "assets/data/" + name + ".js",
    ),
    ...[
      "preferences",
      "time",
      "state",
      "calendar",
      "records",
      "schedule",
      "batch",
      "statistics",
      "observations",
      "agenda",
      "validation",
    ].map((name) => "assets/js/domain/" + name + ".js"),
    "assets/js/services/application.js",
    "assets/js/ui/workspace.js",
    "assets/js/ui/elements.js",
  ])
    run(read(file));
  if (published) {
    // Test the emitted factories as well as the readable source dependencies.
    run(
      extract(
        "_site/assets/js/ui/core-runtime.min.js",
        "WorkTimeDomainBatch",
        true,
      ).replace("const WorkTimeDomainBatch=", "const PublishedBatch="),
    );
    W.domain.batch = vm.runInContext("PublishedBatch", context);
    run(
      extract(
        "_site/assets/js/ui/core-runtime.min.js",
        "WorkTimeServiceApplication",
        true,
      ).replace(
        "const WorkTimeServiceApplication=",
        "const PublishedApplication=",
      ),
    );
    W.services.application = vm.runInContext("PublishedApplication", context);
    run(extract("_site/assets/js/ui/core-runtime.min.js", "createWorkspace"));
  }
  const nodes = new Map();
  const $ = (id) => {
    if (!nodes.has(id)) {
      const node = new Node("div", { id });
      node.validity = { valid: true };
      node.checked = false;
      node.replaceChildren = function (...children) {
        for (const child of [...this.children]) child.remove();
        this.append(...children);
      };
      nodes.set(id, node);
      f.workspace.append(node);
    }
    return nodes.get(id);
  };
  const source = read("assets/js/controllers/navigation.js");
  for (const [, id] of source.matchAll(/\$\("([^"]+)"\)/g)) $(id);
  for (const className of [
    "panel-head",
    "calendar-footer",
    "batch-template-area",
  ])
    f.workspace.append(new Node("div", { class: className }));
  $("batchModeToggle").append(new Node("span", { class: "button-label" }));
  $("settingsPane").hidden = true;
  W.ui.native = { createElement: (tag) => new Node(tag) };
  W.ui.motion.calendar = {};
  W.ui.animationCompat.listen = () => () => {};
  W.ui.workspaceViews = {
    setTimeValue: (node, value) => {
      node.value = value;
    },
    setNumberValue: (node, value) => {
      node.value = value;
    },
    focusMenu() {},
  };
  W.ui.scheduleDescription = () => "08:00–17:30";
  const D = W.domain;
  const C = Object.assign({}, ...Object.values(D));
  const initial = D.state.defaultState();
  initial.settings.configured = true;
  initial.personal.employmentDate = "2024-01-01";
  initial.days[second] = {
    oa: {
      date: second,
      start: "08:00",
      end: "",
      nextDay: false,
      status: "pending",
      source: "OA",
      raw: "",
    },
    actual: { ...baseRecord },
    leaveMinutes: 60,
    note: "original",
    extension: { keep: true },
  };
  initial.days[third] = { draft: { start: "08:00", end: "", nextDay: false } };
  initial.days["2026-11-19"] = { leaveMinutes: 480 };
  initial.days["2026-11-20"] = { plannedOvertime: true };
  initial.days["2026-10-19"] = {
    estimate: { ...baseRecord },
    note: "other month",
  };
  const writes = [],
    feedback = [];
  let save = () => Promise.resolve({ persisted: true });
  const owner = W.services.application.createState({
    state: initial,
    core: C,
    persistence: {
      commit(state, changes) {
        writes.push({ state, changes });
        return save();
      },
    },
  });
  const model = W.services.application.create({
    state: owner.state,
    writable: true,
    readError: null,
    corrupt: false,
    today: first,
  });
  Object.defineProperty(model, "state", { get: () => owner.state });
  const noOp = () => {};
  const renders = { calendar: 0 };
  const renderCalendar = () => renders.calendar++;
  const workspace = W.ui.createWorkspace({
    model,
    element: $,
    document,
    window,
    sidebarPanels: {},
    notifications: {},
    renderStats: noOp,
    renderCalendar,
    renderEditor: noOp,
  });
  run(
    published
      ? extract(
          "_site/assets/js/ui/agenda-runtime.min.js",
          "createNavigationController",
        )
      : source,
  );
  const controller = W.ui.createNavigationController({
    core: C,
    model,
    element: $,
    application: owner,
    clock: { today: () => first },
    actions: {
      renderStats: noOp,
      renderCalendar,
      render: noOp,
      renderBatchTimeTemplates: noOp,
      leaveBatch: workspace.leaveBatch,
      toast: (message) => feedback.push(message),
      saveFeedback: (...args) => feedback.push(args),
    },
  });
  controller.bind();
  const click = (id) => $(id).onclick({ preventDefault() {} });
  const submit = () => $("batchForm").onsubmit({ preventDefault() {} });
  function fill(dates, end = "18:30", start = "08:00", nextDay = false) {
    model.batchDays = new Set(dates);
    model.batchAnchor = dates[0];
    $("batchStart").value = start;
    $("batchEnd").value = end;
    $("batchNext").checked = nextDay;
    controller.refreshBatchPreview();
  }
  function cleared() {
    assert.equal(model.batchMode, true);
    assert.equal(model.batchDays.size, 0);
    assert.equal(model.batchAnchor, null);
    for (const id of ["batchStart", "batchEnd", "batchCalcOvertime"])
      assert.equal($(id).value, "");
    assert.equal($("batchNext").checked, false);
    assert.equal(model.batchInput.mode, "direct");
  }
  return {
    $,
    W,
    D,
    owner,
    model,
    controller,
    initial: plain(initial),
    writes,
    feedback,
    renders,
    click,
    submit,
    fill,
    cleared,
    saveWith: (fn) => {
      save = fn;
    },
  };
}

async function verify() {
  {
    const toggles = setup();
    toggles.click("batchToggle");
    toggles.fill([first], "", "");
    assert.equal(toggles.$("batchNextToggle").disabled, false);
    toggles.click("batchNextToggle");
    assert.equal(
      toggles.model.batchInput.direct.nextDay,
      true,
      "Overnight can be selected before entering either clock",
    );
    assert.equal(toggles.model.batchDraft.canStage, false);
    toggles.$("batchStart").value = "22:00";
    toggles.$("batchEnd").value = "00:00";
    toggles.controller.refreshBatchPreview();
    assert.equal(toggles.model.batchDraft.canStage, true);
    assert.equal(toggles.model.batchDraft.record.nextDay, true);
    toggles.$("batchEnd").value = "";
    toggles.controller.refreshBatchPreview();
    assert.equal(
      toggles.model.batchInput.direct.nextDay,
      true,
      "Clearing clock-out preserves the overnight selection",
    );
    toggles.$("batchEnd").value = "01:";
    toggles.controller.refreshBatchPreview();
    assert.equal(
      toggles.$("batchNextToggle").disabled,
      false,
      "Partial clock-out leaves the overnight toggle enabled",
    );
    assert.equal(toggles.model.batchDraft.canStage, false);
    toggles.click("batchModeToggle");
    assert.equal(
      toggles.$("batchNextToggle").disabled,
      true,
      "Overtime calculation mode cannot toggle overnight",
    );
    toggles.click("batchModeToggle");
    assert.equal(toggles.$("batchNext").checked, true);
    toggles.click("batchNextToggle");
    assert.equal(toggles.model.batchInput.direct.nextDay, false);
    toggles.controller.dispose();
  }
  let f = setup();
  for (let index = 0; index < 3; index++) {
    const before = f.renders.calendar;
    f.click("batchToggle");
    assert.equal(f.model.batchMode, true);
    assert.equal(
      f.renders.calendar - before,
      1,
      "Entering batch must render the month once, after its preview is ready",
    );
    f.click("batchToggle");
    assert.equal(f.model.batchMode, false);
    assert.equal(f.renders.calendar - before, 2, "Leaving renders once too");
  }
  f.click("batchToggle");
  f.fill([first, second]);
  f.click("batchStage");
  f.cleared();
  assert.equal(
    f.model.batchDraft.canConfirm,
    true,
    "Blank fields must allow confirming staged entries",
  );
  assert.equal(f.model.batchDraft.canStage, false);
  f.fill([third], "19:30");
  f.click("batchStage");
  f.fill([first], "20:30");
  f.click("batchStage");
  assert.equal(
    f.model.batchPreview.state.days[first].estimate.end,
    "20:30",
    "Latest batch wins on repeated dates",
  );
  assert.equal(f.model.batchPreview.state.days[third].estimate.end, "19:30");
  assert.deepEqual(plain(f.owner.state), f.initial);
  assert.equal(f.writes.length, 0, "Staging must never persist");
  f.click("batchAutoSelect");
  for (const date of [first, second, third, "2026-11-19", "2026-11-20"])
    assert.equal(
      f.model.batchDays.has(date),
      false,
      "Auto selection uses staged entries and eligibility",
    );
  f.click("batchCancel");
  assert.equal(f.model.batchMode, false);
  assert.equal(f.model.batchStaged.length, 0);
  assert.equal(f.model.batchPreview, null);
  assert.deepEqual(plain(f.owner.state), f.initial);
  f.click("batchToggle");
  assert.equal(
    f.model.batchStaged.length,
    0,
    "Re-entry starts a clean session",
  );
  f.fill([second]);
  f.click("batchReset");
  f.cleared();
  const deleted = f.model.batchPreview.state.days[second];
  assert.equal(deleted.actual, undefined);
  assert.equal(deleted.note, undefined);
  assert.deepEqual(plain(deleted.oa), f.initial.days[second].oa);
  assert.equal(deleted.leaveMinutes, 60);
  assert.deepEqual(plain(deleted.extension), { keep: true });
  f.click("batchToggle");
  assert.deepEqual(
    plain(f.owner.state),
    f.initial,
    "Toolbar exit discards staged deletion",
  );
  assert.equal(f.writes.length, 0);

  f = setup();
  f.click("batchToggle");
  f.fill([first], "06:00", "22:00", true);
  f.click("batchStage");
  f.cleared();
  assert.equal(f.model.batchPreview.state.days[first].estimate.nextDay, true);
  f.fill([second]);
  f.click("batchReset");
  f.fill([second], "20:00");
  await f.submit();
  assert.equal(
    f.writes.length,
    1,
    "All batches and the current selection save once",
  );
  assert.equal(f.model.batchMode, false);
  assert.equal(f.model.batchStaged.length, 0);
  assert.equal(
    f.owner.state.days[second].actual.end,
    "20:00",
    "Fill after deletion wins",
  );
  assert.equal(f.owner.state.days[first].estimate.nextDay, true);
  assert.deepEqual(
    plain(f.owner.state.days["2026-10-19"]),
    f.initial.days["2026-10-19"],
  );
  assert.equal(
    f.owner.state.days[third].draft.end,
    "",
    "Unselected data stays unchanged",
  );

  f = setup();
  f.click("batchToggle");
  f.fill([first], "18:30");
  f.click("batchStage");
  f.fill([first]);
  f.click("batchReset");
  await f.submit();
  assert.equal(
    f.owner.state.days[first],
    undefined,
    "Deletion after fill wins",
  );

  f = setup();
  f.click("batchToggle");
  f.fill([first]);
  f.click("batchModeToggle");
  f.$("batchCalcOvertime").value = "2";
  f.controller.refreshBatchPreview();
  const overtime = plain(f.model.batchDraft.record);
  assert.ok(overtime);
  f.click("batchStage");
  f.cleared();
  await f.submit();
  assert.deepEqual(plain(f.owner.state.days[first].estimate), overtime);

  f = setup();
  f.click("batchToggle");
  f.fill([first]);
  f.click("batchStage");
  f.fill([third], "");
  assert.equal(f.model.batchDraft.canConfirm, false);
  f.click("batchStage");
  await f.submit();
  assert.equal(
    f.writes.length,
    0,
    "Invalid current input blocks staging and confirmation",
  );
  assert.equal(f.model.batchStaged.length, 1);
  assert.ok(f.$("batchError").textContent);
  f.fill([third], "20:00");
  const stagedBefore = plain(f.model.batchStaged);
  let finish;
  f.saveWith(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.submit();
  assert.equal(f.model.batchSaving, true);
  assert.equal(f.$("batchForm").inert, true);
  assert.deepEqual(
    plain(f.owner.state),
    f.initial,
    "Pending writes do not publish",
  );
  f.click("batchCancel");
  f.click("batchStage");
  await f.submit();
  assert.equal(f.model.batchMode, true);
  assert.equal(f.writes.length, 1, "Double confirmation is ignored");
  finish({ persisted: false, error: Error("disk full") });
  await pending;
  assert.equal(f.model.batchSaving, false);
  assert.equal(f.$("batchForm").inert, false);
  assert.equal(f.model.batchMode, true);
  assert.equal(f.$("batchEnd").value, "20:00");
  assert.equal(f.model.batchDays.has(third), true);
  assert.deepEqual(plain(f.model.batchStaged), stagedBefore);
  assert.deepEqual(plain(f.owner.state), f.initial);
  f.saveWith(() => Promise.resolve({ persisted: true }));
  await f.submit();
  assert.equal(f.writes.length, 2);
  assert.equal(f.model.batchMode, false);
  assert.equal(f.owner.state.days[first].estimate.end, "18:30");
  assert.equal(f.owner.state.days[third].estimate.end, "20:00");

  f = setup();
  let replays = 0;
  const replay = f.D.batch.applyBatchOperations;
  f.D.batch.applyBatchOperations = (...args) => {
    replays++;
    return replay(...args);
  };
  f.click("batchToggle");
  f.fill([first]);
  f.click("batchStage");
  const stagedState = f.model.batchPreview.state;
  const replaysAfterStage = replays;
  f.controller.refreshBatchPreview();
  f.controller.refreshBatchPreview();
  assert.equal(
    f.model.batchPreview.state,
    stagedState,
    "Selection-only refreshes retain the staged state and derived caches",
  );
  assert.equal(
    replays,
    replaysAfterStage,
    "Unchanged sessions do not replay prior operations",
  );
  f.fill([first]);
  f.click("batchReset");
  assert.equal(
    replays,
    replaysAfterStage,
    "Deletion reuses its computed candidate instead of replaying the session",
  );
  await f.owner.saveBatch(["2026-11-23"], baseRecord, "2026-11");
  f.controller.refreshBatchPreview();
  assert.equal(
    replays,
    replaysAfterStage + 1,
    "An authoritative state change invalidates the session cache",
  );
  assert.equal(f.model.batchPreview.state.days[first], undefined);
  assert.equal(
    f.model.batchPreview.state.days["2026-11-23"].estimate.end,
    "17:30",
  );

  f = setup();
  const single = {
    reset: "none",
    month: "2026-11",
    dates: [first],
    record: baseRecord,
  };
  await f.owner.confirmBatch(single);
  assert.equal(
    f.owner.state.days[first].estimate.end,
    "17:30",
    "Single-batch API remains compatible",
  );
  assert.equal(
    f.D.batch.applyBatchOperations(f.owner.state, []),
    f.owner.state,
  );
  console.log(
    "Single-render batch entry/exit, staging, cancellation, ordered edits, atomic confirmation and retry verified" +
      (published ? " in _site." : "."),
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
