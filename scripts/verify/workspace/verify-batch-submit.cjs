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

function findSyntax(source, matches) {
  let found;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (matches(node)) found = node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  return found;
}

function extract(file, name, binding = false) {
  const source = read(file);
  const found = findSyntax(source, (node) =>
    binding
      ? node.type === "VariableDeclarator" && node.id?.name === name
      : (node.type === "AssignmentExpression" &&
          node.left?.property?.name === name) ||
        (node.type === "FunctionDeclaration" && node.id?.name === name),
  );
  assert.ok(found, "Actual runtime contains " + name);
  return (binding ? "const " : "") + source.slice(found.start, found.end) + ";";
}

const navigationCore = (() => {
  const source = read(
    published
      ? "_site/assets/js/ui/startup-runtime.min.js"
      : "assets/js/app.js",
  );
  const entry = findSyntax(
    source,
    (node) =>
      node.type === "ArrayExpression" &&
      node.elements[0]?.property?.name === "createNavigationController",
  );
  assert.ok(entry, "Startup wires the navigation controller");
  const core = entry.elements[2];
  const domain = core.properties[0].value.object.object.name;
  return `(${domain} => (${source.slice(core.start, core.end)}))(WorkTimeApp.domain)`;
})();

function setup(configure = () => {}, overtimeField) {
  const f = fixture();
  const { app: W, Node, context, document, window } = f;
  W.domain = {};
  W.services = {
    assets: {
      async style(file) {
        assert.equal(file, "assets/css/batch-view.css");
      },
    },
    archive: {
      error: (message, code) => Object.assign(Error(message), { code }),
    },
  };
  W.data = {};
  context.queueMicrotask = queueMicrotask;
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
    if (id === "batchCalcOvertime" && overtimeField) return overtimeField.input;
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
  $("batchCalcOvertime").disabled = false;
  for (const className of [
    "panel-head",
    "calendar-footer",
    "batch-template-area",
  ])
    f.workspace.append(new Node("div", { class: className }));
  $("settingsPane").hidden = true;
  W.ui.native = { createElement: (tag) => new Node(tag) };
  W.ui.motion.calendar = {};
  W.ui.animationCompat.listen = () => () => {};
  W.ui.workspaceViews = {
    batchInputMode: { value: "direct", revision: 0 },
    setTimeValue: (node, value) => {
      node.value = value;
    },
    stepNumericValue: overtimeField?.stepNumericValue,
    setNumericValue:
      overtimeField?.setNumericValue ??
      ((node, value) => {
        node.value = value ?? "";
      }),
    focusMenu() {},
  };
  W.ui.scheduleDescription = () => "08:00–17:30";
  W.i18n.duration = (minutes) => (minutes / 60).toFixed(2) + " h";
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
  configure(initial);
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
  const actions = {
    renderStats: noOp,
    renderCalendar,
    render: noOp,
    renderBatchTimeTemplates: noOp,
    leaveBatch: workspace.leaveBatch,
    toast: (message) => feedback.push(message),
    saveFeedback: (...args) => feedback.push(args),
  };
  const controller = W.ui.createNavigationController({
    core: run(navigationCore),
    model,
    element: $,
    application: owner,
    clock: { today: () => first },
    actions,
  });
  controller.bind();
  const click = (id) => $(id).onclick({ preventDefault() {} });
  const chooseMode = (mode) =>
    $("batchForm").dispatchEvent({
      type: "worktime:batch-mode-change",
      detail: mode,
    });
  function selectDay(date, shiftKey = false) {
    const card = new Node("div", { class: "day", "data-date": date });
    card.dataset.date = date;
    $("calendar").append(card);
    if (model.batchInput.mode === "overtime") {
      $("calendar").dispatchEvent({
        type: "pointerdown",
        target: card,
        pointerType: "mouse",
        button: 0,
        pointerId: 1,
      });
      assert.equal(
        $("calendar").classList.contains("is-batch-sweeping"),
        false,
      );
    }
    return $("calendar").onclick({ target: card, shiftKey, detail: 0 });
  }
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
    assert.equal(model.batchCutoff, null);
    for (const id of [
      "batchStart",
      "batchEnd",
      "batchFillStart",
      "batchCalcOvertime",
    ])
      assert.equal($(id).value, "");
    assert.equal($("batchNext").checked, false);
    assert.equal(model.batchInput.mode, "direct");
    assert.equal(W.ui.workspaceViews.batchInputMode.value, "direct");
    assert.equal($("batchForm").dataset.inputMode, "direct");
  }
  return {
    $,
    actions,
    Node,
    document,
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
    chooseMode,
    selectDay,
    submit,
    fill,
    cleared,
    saveWith: (fn) => {
      save = fn;
    },
  };
}

async function verifyDefaultCutoffs() {
  for (const [month, today, boundary, cutoff] of [
    ["2026-11", "2026-11-07", "2026-11-07", "2026-11-06"],
    ["2020-02", first, "2020-02-29", "2020-02-28"],
    ["2027-01", first, "2027-01-31", "2027-01-29"],
    ["2026-11", second, second, first],
  ]) {
    const f = setup((state) => {
      if (boundary !== second) state.days[boundary] = { kind: "rest" };
    });
    f.model.month = month;
    f.model.today = today;
    await f.click("batchToggle");
    f.chooseMode("overtime");
    assert.equal(f.model.batchCutoff, cutoff);
    assert.ok(f.model.batchDays.size > 0);
    assert.ok(
      !f.model.batchDays.has(boundary),
      "An unavailable boundary is excluded from the fill",
    );
    await f.selectDay(boundary);
    assert.equal(f.model.batchCutoff, cutoff);
    const workday = [...f.model.batchDays][0];
    await f.selectDay(workday);
    assert.equal(f.model.batchCutoff, workday);
    await f.selectDay(boundary);
    assert.equal(f.model.batchCutoff, workday);
    f.chooseMode("direct");
    assert.equal(f.model.batchCutoff, null);
    f.chooseMode("overtime");
    assert.equal(f.model.batchCutoff, cutoff);
  }
}

async function verifyAverageNumberField() {
  const { JSDOM } = require("jsdom");
  const { createElement } = require("react");
  const ts = require("typescript");
  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const { window } = dom;
  const keys = [
    "window",
    "document",
    "HTMLElement",
    "HTMLInputElement",
    "Element",
    "Node",
    "SVGElement",
    "Event",
    "AbortController",
    "MutationObserver",
    "getComputedStyle",
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, global[key]]));
  Object.assign(
    global,
    Object.fromEntries(keys.map((key) => [key, window[key]])),
  );
  const { createRoot } = require("react-dom/client");
  const { flushSync } = require("react-dom");
  function load(file) {
    const { outputText } = ts.transpileModule(read("src/components/" + file), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    const exports = {};
    vm.compileFunction(outputText, ["exports", "require"])(exports, (name) =>
      name.endsWith(".css")
        ? {}
        : name.startsWith("./")
          ? load(name.slice(2) + ".ts")
          : require(name),
    );
    return exports;
  }
  const numberField = load("NumberInput.tsx");
  const root = createRoot(window.document.getElementById("root"));
  try {
    flushSync(() =>
      root.render(
        createElement(numberField.default, {
          id: "batchCalcOvertime",
          placeholder: "1.50",
          unit: "h",
          min: -24,
          max: 24,
          step: 0.01,
          precision: 2,
        }),
      ),
    );
    const input = window.document.getElementById("batchCalcOvertime");
    assert.equal(input.getAttribute("role"), "spinbutton");
    assert.equal(input.inputMode, "decimal");
    assert.equal(
      input.closest(".number-input").querySelector(".number-input-unit")
        .textContent,
      "h",
    );
    const f = setup(
      (state) => {
        state.days = {
          "2026-12-01": { actual: { ...baseRecord } },
          "2026-12-02": { actual: { ...baseRecord } },
          "2026-12-03": { draft: { start: "08:00", end: "" } },
        };
      },
      { input, ...numberField },
    );
    f.model.month = "2026-12";
    f.model.today = "2026-12-10";
    await f.click("batchToggle");
    f.chooseMode("overtime");
    const cutoff = "2026-12-09";
    await f.selectDay(cutoff);
    f.$("batchFillStart").value = "08:00";
    f.controller.refreshBatchPreview();
    assert.equal(f.model.batchDraft.issue, "batch.needAverage");
    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    ).set;
    const enter = async (value) => {
      setValue.call(input, value);
      const renders = f.renders.calendar;
      flushSync(() =>
        input.dispatchEvent(new window.Event("input", { bubbles: true })),
      );
      assert.equal(
        f.renders.calendar,
        renders,
        "Calendar rendering must wait for the number control to accept the edit",
      );
      await Promise.resolve();
    };
    input.focus();
    f.document.activeElement = input;
    const wheel = (deltaY, ctrlKey = false) => {
      const event = new window.WheelEvent("wheel", {
        deltaY,
        ctrlKey,
        cancelable: true,
      });
      input.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await enter("1.505");
    assert.equal(f.model.batchDraft.canSubmit, false);
    await enter("-24.01");
    assert.equal(input.validity.valid, false);
    assert.equal(f.model.batchDraft.canSubmit, false);
    await enter("-1.50");
    assert.equal(input.validity.valid, true);
    assert.equal(wheel(-1, true), false, "A zoom gesture must not edit hours");
    assert.equal(wheel(-1), true);
    assert.equal(input.value, "-1.49");
    assert.equal(wheel(1), true);
    assert.equal(input.value, "-1.50");
    await enter("24");
    wheel(-1);
    assert.equal(input.value, "24.00");
    await enter("1.50");
    assert.equal(
      f.model.batchDraft.canSubmit,
      true,
      "Correcting the draft must immediately enable submission",
    );
    assert.equal(f.$("batchPreviewStatus").textContent, "");
    const operations = f.model.batchDraft.operations;
    assert.equal(operations.length, 5);
    input.blur();
    assert.equal(input.value, "1.50");
    await f.submit();
    assert.equal(f.writes.length, 1);
    assert.equal(Object.keys(f.owner.state.days).length, 7);
    assert.equal(
      f.D.statistics.cumulativeAverageOvertime(
        f.owner.state,
        "2026-12-01",
        cutoff,
      )[cutoff].averageMinutes,
      90,
    );
  } finally {
    flushSync(() => root.unmount());
    await new Promise(setImmediate);
    window.close();
    Object.assign(global, previous);
  }
}

async function verifyAverageMode() {
  const known = "2026-11-02";
  const startOnly = "2026-11-03";
  const endOnly = "2026-11-04";
  const changedSchedule = "2026-11-05";
  const cutoff = "2026-11-06";
  const weekend = "2026-11-07";
  const fullLeave = "2026-11-19";
  const planned = "2026-11-20";
  const future = "2026-11-27";
  const f = setup((state) => {
    state.days[known] = { actual: { ...baseRecord } };
    state.days[startOnly] = {
      leaveMinutes: 240,
      draft: { start: "10:00", end: "", nextDay: false },
    };
    state.days[endOnly] = {
      oa: {
        date: endOnly,
        start: "",
        end: "16:00",
        nextDay: false,
        status: "pending",
        source: "OA",
        raw: "",
      },
    };
    state.days[weekend] = { kind: "rest" };
    state.scheduleRanges = [
      {
        start: changedSchedule,
        end: changedSchedule,
        schedule: { ...state.settings, workStart: "09:30", workEnd: "18:30" },
      },
    ];
  });
  const pending = () => [...f.model.batchDays];
  const average = (state, date = cutoff) =>
    f.D.statistics.cumulativeAverageOvertime(
      state,
      known.slice(0, 7) + "-01",
      date,
    )[date].averageMinutes;
  function enter(value) {
    f.$("batchCalcOvertime").value = value;
    f.controller.refreshBatchPreview();
  }
  function enterStart(value) {
    const input = f.$("batchFillStart");
    input.value = value;
    input.dispatchEvent({ type: "input" });
  }
  await f.click("batchToggle");
  f.chooseMode("overtime");
  assert.equal(f.model.batchCutoff, f.model.today);
  assert.equal(f.$("batchFillStart").value, "");
  assert.equal(f.$("batchPreviewStatus").textContent, "batch.chooseCutoff");
  assert.equal(f.model.batchDraft.canSubmit, false);
  await f.selectDay(cutoff);
  assert.equal(f.model.batchCutoff, cutoff);
  assert.deepEqual(pending(), [startOnly, endOnly, changedSchedule, cutoff]);
  await f.selectDay(startOnly, true);
  assert.deepEqual(pending(), [startOnly]);
  for (const date of [known, weekend, fullLeave, planned, "2026-10-30"]) {
    await f.selectDay(date, true);
    assert.equal(f.model.batchCutoff, startOnly);
    assert.deepEqual(pending(), [startOnly]);
  }
  assert.ok(future > f.model.today);
  await f.selectDay(future);
  assert.equal(f.model.batchCutoff, future);
  assert.ok(pending().includes(future));
  for (const date of [weekend, fullLeave, planned])
    assert.ok(!pending().includes(date));
  f.model.batchCutoff = weekend;
  await f.submit();
  assert.equal(f.model.batchCutoff, f.model.today);
  assert.ok(pending().includes(first));
  assert.equal(f.$("batchPreviewStatus").textContent, "batch.chooseCutoff");
  assert.equal(f.writes.length, 0);
  await f.selectDay(cutoff);
  assert.deepEqual(pending(), [startOnly, endOnly, changedSchedule, cutoff]);
  enter("1.50");
  for (const value of ["", "08:", "24:00"]) {
    enterStart(value);
    assert.equal(f.model.batchDraft.canSubmit, false);
    assert.equal(f.model.batchDraft.issue, "batch.needStart");
  }
  await f.submit();
  assert.equal(f.$("batchPreviewStatus").textContent, "batch.needStart");
  assert.equal(f.writes.length, 0);
  enterStart("16:01");
  assert.equal(f.model.batchDraft.issue, "batch.averageUnreachable");
  assert.equal(f.model.batchPreview.state, f.owner.state);
  enterStart("08:15");
  assert.equal(f.model.batchDraft.canSubmit, true);
  enter("24");
  assert.equal(f.model.batchDraft.canSubmit, false);
  assert.equal(
    f.$("batchPreviewStatus").textContent,
    "batch.averageUnreachable",
  );
  enter("1.50");
  const preview = f.model.batchPreview.state;
  assert.equal(average(preview), 90);
  assert.equal(preview.days[startOnly].estimate.start, "10:00");
  assert.equal(preview.days[endOnly].actual.start, "08:15");
  assert.equal(preview.days[endOnly].actual.end, "16:00");
  assert.deepEqual(plain(preview.days[endOnly].oa), f.initial.days[endOnly].oa);
  assert.equal(preview.days[changedSchedule].estimate.start, "08:15");
  assert.equal(preview.days[cutoff].estimate.start, "08:15");
  assert.deepEqual(plain(preview.days[known]), f.initial.days[known]);
  assert.equal(f.writes.length, 0);
  await f.click("batchSubmitContinue");
  assert.equal(f.writes.length, 0);
  assert.equal(f.model.batchMode, true);
  f.saveWith(async () => ({ persisted: false, error: Error("full") }));
  await f.submit();
  assert.equal(f.model.batchCutoff, cutoff);
  assert.deepEqual(pending(), [startOnly, endOnly, changedSchedule, cutoff]);
  assert.equal(f.$("batchFillStart").value, "08:15");
  assert.equal(f.$("batchCalcOvertime").value, "1.50");
  assert.equal(f.$("batchError").textContent, "batch.saveFailed");
  assert.deepEqual(plain(f.owner.state), f.initial);

  f.saveWith(async () => ({ persisted: true }));
  await f.submit();
  assert.equal(f.model.batchMode, false);
  assert.equal(f.writes.length, 2);
  assert.equal(average(f.owner.state), 90);
  for (const date of [startOnly, endOnly, changedSchedule, cutoff])
    assert.deepEqual(
      plain(f.owner.state.days[date]),
      plain(preview.days[date]),
    );
  assert.deepEqual(
    plain(f.owner.state.days["2026-10-19"]),
    f.initial.days["2026-10-19"],
  );

  await f.click("batchToggle");
  f.cleared();
  f.model.today = cutoff;
  f.chooseMode("overtime");
  assert.equal(f.model.batchCutoff, null);
  await f.selectDay(cutoff);
  assert.deepEqual(
    pending(),
    [],
    "Previously submitted records count as complete",
  );
  assert.equal(f.$("batchPreviewStatus").textContent, "batch.chooseCutoff");
  assert.equal(f.model.batchDraft.canSubmit, false);
  await f.selectDay(cutoff);
  assert.equal(f.model.batchCutoff, null);
  assert.deepEqual(pending(), []);
  const nextCutoff = "2026-11-09";
  await f.selectDay(nextCutoff);
  assert.deepEqual(pending(), [nextCutoff]);
  enterStart("08:15");
  enter("1.50");
  assert.equal(f.model.batchDraft.canSubmit, true);
  await f.submit();
  assert.equal(f.writes.length, 3);
  assert.equal(f.model.batchMode, false);
  assert.equal(average(f.owner.state, nextCutoff), 90);

  const negative = setup();
  await negative.click("batchToggle");
  negative.chooseMode("overtime");
  await negative.selectDay(known);
  negative.$("batchFillStart").value = "08:00";
  negative.$("batchCalcOvertime").value = "0.01";
  negative.controller.refreshBatchPreview();
  assert.equal(average(negative.model.batchPreview.state, known), 1);
  negative.$("batchCalcOvertime").value = "-1.00";
  negative.controller.refreshBatchPreview();
  assert.ok(negative.model.batchDraft.canSubmit);
  assert.equal(average(negative.model.batchPreview.state, known), -60);
  await negative.click("batchToggle");
  assert.equal(negative.writes.length, 0);
  assert.equal(negative.owner.state.days[known], undefined);

  const overnight = setup((state) => {
    state.days[known] = { draft: { start: "", end: "02:00", nextDay: true } };
  });
  await overnight.click("batchToggle");
  overnight.chooseMode("overtime");
  await overnight.selectDay(known);
  overnight.$("batchFillStart").value = "22:00";
  const hours = overnight.$("batchCalcOvertime");
  hours.value = "-3.00";
  hours.dispatchEvent({ type: "input" });
  await Promise.resolve();
  assert.equal(overnight.model.batchDraft.issue, "batch.averageUnreachable");
  hours.value = "-4.00";
  hours.dispatchEvent({ type: "input" });
  await Promise.resolve();
  assert.equal(overnight.model.batchDraft.canSubmit, true);
  assert.deepEqual(
    plain(overnight.model.batchPreview.state.days[known].estimate),
    {
      start: "22:00",
      end: "02:00",
      nextDay: true,
      effectiveMinutes: null,
    },
  );
}

async function verifyCalendarFadeTiming() {
  const f = setup();
  const calendar = f.$("calendar");
  const cards = [first, "", second, third].map((date) => {
    const card = new f.Node("div", { class: "day" });
    card.dataset.date = date;
    calendar.append(card);
    return card;
  });
  const fades = [];
  f.W.ui.animationCompat.animate = (marker, frames, options, startTime) => {
    let finish;
    const finished = new Promise((resolve) => {
      finish = resolve;
    });
    fades.push({ marker, frames: plain(frames), options, startTime, finish });
    return { finished, cancel: finish };
  };
  const calendarUpdates = [];
  const clearMarkers = () => {
    calendar
      .querySelectorAll(".batch-date-checkbox")
      .forEach((marker) => marker.remove());
  };
  const preparedMonth = { html: "", refreshAt: null };
  f.W.services.dateInfo = {};
  const createBatchMotion = vm.runInNewContext(
    "let batchCalendarMotion, batchCalendarStage;" +
      extract("assets/js/ui/calendar.js", "monthDataKey") +
      extract("assets/js/ui/calendar.js", "startBatchCalendarMotion") +
      "startBatchCalendarMotion",
    {
      WorkTimeApp: f.W,
      $: f.$,
      getView: () => ({ ...f.model }),
      getState: () => f.model.batchPreview?.state ?? f.owner.state,
      getOriginalState: () => f.owner.state,
      getRevision: () => 0,
      overtimeApplicationEnabled: () => false,
      cachedNormalMonth: () => null,
      batchCalendarView: () => ({}),
      buildMonthCards: () => preparedMonth,
      updateCalendar(_, { batchMotion }) {
        calendarUpdates.push(batchMotion);
        calendar.classList.toggle("is-batch-editing", batchMotion.entering);
        if (batchMotion.entering) {
          for (const card of cards) {
            if (card.dataset.date)
              card.append(new f.Node("span", { class: "batch-date-checkbox" }));
          }
        } else clearMarkers();
      },
      finishBatchFades() {},
    },
  );
  let batchMotion;
  f.actions.startBatchCalendarMotion = (entering, duration) =>
    (batchMotion = createBatchMotion(entering, duration));
  const requests = [];
  let committing = false;
  f.W.ui.rightSidebarMotion = {
    get target() {
      return requests.at(-1)?.page;
    },
    run(page, commit, options) {
      if (committing) {
        commit();
        return Promise.resolve(true);
      }
      return new Promise((resolve) => {
        if (!requests.length) options.ready(390);
        requests.push({ page, commit, options, resolve });
      });
    },
  };
  const handoff = () => {
    const { commit, options, resolve } = requests[0];
    assert.equal(options.waitForEnter, true);
    committing = true;
    try {
      commit();
    } finally {
      committing = false;
    }
    assert.equal(
      batchMotion.takePreparedMonth(f.owner.state, f.model),
      preparedMonth,
      "Reuse the calendar prepared for the animation at entry and exit",
    );
    return Promise.resolve(options.onEnter(450, 490)).then(() => {
      requests.shift();
      resolve(true);
      requests[0]?.options.ready(360);
    });
  };
  const editing = () => calendar.classList.contains("is-batch-editing");
  const styles = Promise.withResolvers();
  f.W.services.assets.style = () => styles.promise;
  const entering = f.click("batchToggle");
  assert.equal(editing(), false, "The calendar waits for the batch stylesheet");
  styles.resolve();
  await new Promise(setImmediate);
  assert.equal(editing(), true, "Card styles start with the sidebar exit");
  assert.equal(
    calendar.style.getPropertyValue("--calendar-batch-duration"),
    "390ms",
  );
  assert.equal(calendar.dataset.batchCheckboxPending, "");
  const batchEntryEasing = "cubic-bezier(0.3, 0.15, 0.7, 0.85)";
  assert.equal(
    calendar.style.getPropertyValue("--calendar-batch-ease"),
    batchEntryEasing,
  );
  assert.equal(calendarUpdates[0].easing, batchEntryEasing);
  assert.equal(calendar.inert, true);
  assert.equal(fades.length, 0);
  assert.equal(f.model.batchMode, false);
  const leaving = f.click("batchToggle");
  assert.equal(
    calendarUpdates.length,
    1,
    "A queued exit waits for its sidebar phase",
  );
  const entered = handoff();
  assert.equal(f.model.batchMode, true);
  assert.equal(calendar.dataset.batchCheckboxPending, undefined);
  assert.equal(calendar.inert, false);
  assert.deepEqual(
    fades.map(({ marker }) => marker.parentElement.dataset.date),
    [first, second, third],
  );
  assert.deepEqual(
    fades.map(({ options }) => options.delay),
    [0, 82.5, 165],
  );
  for (const { frames, options, startTime, finish } of fades) {
    assert.deepEqual(frames, [{ opacity: 0 }, { opacity: 1 }]);
    assert.equal(options.duration, 150);
    assert.equal(options.easing, "linear");
    assert.equal(options.fill, "backwards");
    assert.equal(startTime, 490);
    finish();
  }
  await entered;
  await entering;
  assert.equal(
    editing(),
    false,
    "The calendar previews normal mode during the batch sidebar exit",
  );
  assert.equal(f.model.batchMode, true);
  assert.equal(calendarUpdates[1].previewChanged, false);
  assert.equal(calendar.style.getPropertyValue("--calendar-batch-ease"), "");
  assert.equal(
    calendar.style.getPropertyValue("--calendar-batch-duration"),
    "360ms",
  );
  assert.equal(calendar.querySelectorAll(".batch-date-checkbox").length, 0);
  await handoff();
  await leaving;
  assert.equal(f.model.batchMode, false);
  assert.equal(calendar.dataset.batchCalendarMotion, undefined);
  assert.equal(calendar.inert, false);
  assert.equal(fades.length, 3, "Exit has no staggered checkbox entry");
  f.controller.dispose();
}

async function verifyBatchSettingsHandoff() {
  const f = setup();
  const style = Promise.withResolvers();
  f.W.services.assets.style = () => style.promise;
  const settings = f.$("settingsPane");
  let settingsCloses = 0;
  f.actions.closeSettings = () => {
    settingsCloses++;
    settings.hidden = true;
  };

  const opening = f.click("batchToggle");
  f.controller.cancelPendingBatch();
  settings.hidden = false;
  style.resolve();
  await opening;
  assert.equal(f.model.batchMode, false);
  assert.equal(settings.hidden, false);
  assert.equal(settingsCloses, 0);

  await f.click("batchToggle");
  assert.equal(f.model.batchMode, true);
  assert.equal(settingsCloses, 1);

  const reverse = setup();
  const reverseStyle = Promise.withResolvers();
  reverse.W.services.assets.style = () => reverseStyle.promise;
  let settingsPending = true;
  reverse.W.ui.secondaryControllers = {
    cancelSettings() {
      settingsPending = false;
      return true;
    },
  };
  const reverseOpening = reverse.click("batchToggle");
  assert.equal(settingsPending, false);
  reverseStyle.resolve();
  await reverseOpening;
  assert.equal(reverse.model.batchMode, true);
}

async function verify() {
  await verifyBatchSettingsHandoff();
  await verifyCalendarFadeTiming();
  {
    const toggles = setup();
    await toggles.click("batchToggle");
    toggles.fill([first], "", "");
    assert.equal(toggles.$("batchNextToggle").disabled, false);
    toggles.click("batchNextToggle");
    assert.equal(
      toggles.$("batchNext").checked,
      true,
      "Overnight can be selected before entering either clock",
    );
    assert.equal(toggles.model.batchDraft.canSubmit, false);
    toggles.$("batchStart").value = "22:00";
    toggles.$("batchEnd").value = "00:00";
    toggles.controller.refreshBatchPreview();
    assert.equal(toggles.model.batchDraft.canSubmit, true);
    assert.equal(toggles.model.batchDraft.operations[0].record.nextDay, true);
    toggles.$("batchEnd").value = "";
    toggles.controller.refreshBatchPreview();
    assert.equal(
      toggles.$("batchNext").checked,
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
    assert.equal(toggles.model.batchDraft.canSubmit, false);
    assert.equal(toggles.$("batchOvertimeFields").hidden, true);
    assert.equal(toggles.$("batchCalcOvertime").disabled, false);
    toggles.chooseMode("overtime");
    assert.equal(toggles.$("batchOvertimeFields").hidden, false);
    assert.equal(toggles.W.ui.workspaceViews.batchInputMode.value, "overtime");
    toggles.chooseMode("invalid");
    assert.equal(toggles.model.batchInput.mode, "overtime");
    assert.equal(
      toggles.$("batchNextToggle").disabled,
      true,
      "Overtime calculation mode cannot toggle overnight",
    );
    toggles.chooseMode("direct");
    assert.equal(toggles.W.ui.workspaceViews.batchInputMode.value, "direct");
    assert.equal(toggles.$("batchNext").checked, true);
    toggles.click("batchNextToggle");
    assert.equal(toggles.$("batchNext").checked, false);
    toggles.controller.dispose();
  }
  let f = setup();
  for (let index = 0; index < 3; index++) {
    const before = f.renders.calendar;
    await f.click("batchToggle");
    assert.equal(f.model.batchMode, true);
    assert.equal(
      f.renders.calendar - before,
      1,
      "Entering batch must render the month once, after its preview is ready",
    );
    await f.click("batchToggle");
    assert.equal(f.model.batchMode, false);
    assert.equal(f.renders.calendar - before, 2, "Leaving renders once too");
  }
  await f.click("batchToggle");
  assert.equal(f.$("batchPreviewStatus").textContent, "batch.chooseDates");
  f.fill([first, second], "02:00", "22:00", true);
  assert.equal(f.$("batchPreviewStatus").textContent, "");
  assert.equal(f.model.batchPreview.state.days[first].estimate.end, "02:00");
  assert.deepEqual(plain(f.owner.state), f.initial);
  assert.equal(f.writes.length, 0, "Preview does not persist");
  await f.click("batchSubmitContinue");
  f.cleared();
  assert.equal(f.document.activeElement, f.$("batchStart"));
  assert.equal(f.model.month, "2026-11");
  assert.equal(f.model.batchDraft.canSubmit, false);
  assert.equal(f.writes.length, 1);
  assert.equal(f.owner.state.days[first].estimate.end, "02:00");
  assert.equal(f.owner.state.days[first].estimate.nextDay, true);

  await f.selectDay(first);
  assert.deepEqual([...f.model.batchDays], [first]);
  await f.selectDay(first);
  assert.equal(f.model.batchDays.size, 0);
  await f.selectDay(third);
  assert.deepEqual([...f.model.batchDays], [third]);
  f.fill([third], "02:00", "22:00", true);
  assert.equal(f.$("batchResetTime").disabled, false);
  f.click("batchResetTime");
  assert.equal(f.$("batchStart").value, "");
  assert.equal(f.$("batchEnd").value, "");
  assert.equal(f.$("batchNext").checked, true);
  assert.equal(f.$("batchResetTime").disabled, true);
  assert.deepEqual([...f.model.batchDays], [third]);
  assert.equal(f.model.batchAnchor, third);
  assert.equal(f.model.batchDraft.canSubmit, false);
  await f.click("batchSubmitContinue");
  await f.submit();
  assert.equal(f.writes.length, 1, "Incomplete input cannot be submitted");

  f.fill([third], "19:30");
  await f.click("batchToggle");
  assert.equal(f.model.batchMode, false);
  assert.equal(f.model.batchPreview, null);
  assert.equal(f.owner.state.days[first].estimate.end, "02:00");
  assert.deepEqual(plain(f.owner.state.days[third]), f.initial.days[third]);
  assert.equal(f.writes.length, 1, "Toolbar exit only discards current input");

  await f.click("batchToggle");
  f.cleared();
  f.fill([first, third], "20:00");
  const beforeFailure = plain(f.owner.state);
  let finish;
  f.saveWith(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const modeControl = f.W.ui.workspaceViews.batchInputMode;
  const revisionBeforeSave = modeControl.revision;
  const pending = f.submit();
  assert.equal(modeControl.revision, revisionBeforeSave + 1);
  assert.equal(f.model.batchSaving, true);
  assert.equal(f.$("batchForm").inert, true);
  assert.equal(f.$("batchForm").getAttribute("aria-busy"), "true");
  assert.deepEqual(
    plain(f.owner.state),
    beforeFailure,
    "Pending writes do not publish",
  );
  await f.click("batchToggle");
  f.chooseMode("overtime");
  assert.equal(modeControl.value, "direct");
  assert.deepEqual([...f.model.batchDays], [first, third]);
  await f.click("batchSubmitContinue");
  await f.submit();
  assert.equal(f.model.batchMode, true);
  assert.equal(f.writes.length, 2, "Both submit actions share the same lock");
  finish({ persisted: false, error: Error("disk full") });
  await pending;
  assert.equal(f.model.batchSaving, false);
  assert.equal(f.$("batchForm").inert, false);
  assert.equal(f.$("batchForm").getAttribute("aria-busy"), null);
  assert.equal(f.model.batchMode, true);
  assert.equal(f.$("batchEnd").value, "20:00");
  assert.deepEqual([...f.model.batchDays], [first, third]);
  assert.equal(f.$("batchError").textContent, "batch.saveFailed");
  assert.deepEqual(plain(f.owner.state), beforeFailure);

  f.saveWith(async () => ({ persisted: true }));
  await f.submit();
  assert.equal(f.writes.length, 3);
  assert.equal(f.model.batchMode, false);
  assert.equal(f.owner.state.days[first].estimate.end, "20:00");
  assert.equal(f.owner.state.days[third].estimate.end, "20:00");
  assert.deepEqual(
    plain(f.owner.state.days[second]),
    beforeFailure.days[second],
  );
  assert.deepEqual(
    plain(f.owner.state.days["2026-10-19"]),
    f.initial.days["2026-10-19"],
  );

  await verifyDefaultCutoffs();
  await verifyAverageNumberField();
  await verifyAverageMode();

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
    "Batch entry, direct and average submissions, cancellation, locking and retry verified" +
      (published ? " in _site." : "."),
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
