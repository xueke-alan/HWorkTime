"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");
// Exercise the actual editor, controller and domain code without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const postcss = require("postcss");
const numeric = require("./verify-number-input.cjs").mount({
  id: "dayLeave",
  precision: 1,
  min: 0,
  step: 0.5,
  emptyValue: 0,
});
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const published = process.argv.includes("--published");
function extract(file, name, assignment = false) {
  const source = read(file);
  let found;
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (
      assignment
        ? node.type === "AssignmentExpression" &&
          node.left.property?.name === name
        : node.type === "FunctionDeclaration" && node.id.name === name
    )
      found = node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") walk(value);
    }
  }
  walk(acorn.parse(source, { ecmaVersion: "latest" }));
  assert(found, "Actual function exists: " + name);
  return source.slice(found.start, found.end);
}
const context = vm.createContext({ structuredClone });
for (const file of [
  "assets/js/namespace.js",
  "assets/js/language-config.js",
  ...["calendars", "major-festivals", "struggle-days"].map(
    (name) => `assets/data/${name}.js`,
  ),
  ...[
    "time",
    "state",
    "calendar",
    "records",
    "schedule",
    "statistics",
    "batch",
    "validation",
  ].map((name) => `assets/js/domain/${name}.js`),
]) {
  const target = published ? "_site/" + file : file;
  vm.runInContext(read(target), context, { filename: target });
}
const W = vm.runInContext("WorkTimeApp", context);
const D = W.domain;
const C = Object.assign({}, ...Object.values(D));
const state = D.state.defaultState();
state.settings.configured = true;
const model = { state, selected: "2026-11-20", today: "2026-11-29" };
const nodes = new Map();
const numberWrites = [];
const listeners = new Map();
const errors = [];
async function fire(node, type, event = {}) {
  if (node instanceof EventTarget)
    node.dispatchEvent(
      Object.assign(
        new Event(type, { cancelable: true, bubbles: true }),
        event,
      ),
    );
  for (const callback of listeners.get(node)?.get(type) || [])
    await callback({ target: node, preventDefault() {}, ...event });
}
const $ = (id) => {
  if (!nodes.has(id)) {
    const classes = new Set();
    nodes.set(id, {
      id,
      value: "",
      checked: false,
      hidden: false,
      dataset: {},
      attributes: new Map(),
      setAttribute(name, value) {
        this.attributes.set(name, String(value));
      },
      getAttribute(name) {
        return this.attributes.get(name);
      },
      removeAttribute(name) {
        this.attributes.delete(name);
      },
      focus() {
        this.focused = true;
      },
      select() {
        this.selected = true;
      },
      click() {
        return fire(this, "click");
      },
      dispatchEvent(event) {
        void fire(this, event.type, event);
      },
      closest() {
        return $("dayActionRow");
      },
      matches() {
        return classes.has("is-unavailable") || classes.has("is-past-date");
      },
      contains(node) {
        return [
          this,
          $("dayLeave"),
          $("dayLeaveFull"),
          $("dayLeaveDone"),
        ].includes(node);
      },
      validity: { badInput: false },
      textContent: "",
      classList: {
        remove(name) {
          classes.delete(name);
        },
        toggle(name, enabled) {
          if (enabled) classes.add(name);
          else classes.delete(name);
        },
        contains: (name) => classes.has(name),
      },
      querySelector: () => ({}),
      getClientRects: () => [],
    });
  }
  return nodes.get(id);
};
nodes.set("dayLeave", numeric.input);
$("dayLeavePanel").hidden = true;
$("dayDefaultActions").children = [
  $("dayLeaveArea"),
  $("plannedOvertimeArea"),
  $("clearMonthManual"),
];
context.document = $("document");
$("editorDate").querySelectorAll = () => [{}, {}, {}];
context.Event = Event;
W.i18n = {
  t: (key) => key,
  date: (date) => date,
  message: (message) => message,
};
W.ui.createEventScope = () => ({
  listen(node, type, callback) {
    if (!listeners.has(node)) listeners.set(node, new Map());
    const events = listeners.get(node);
    if (!events.has(type)) events.set(type, []);
    events.get(type).push(callback);
  },
  handler(node, type, callback) {
    this.listen(node, type.slice(2), callback);
  },
  dispose() {
    listeners.clear();
  },
});
W.ui.workspaceViews = {
  monthManualClear: {},
  timeTemplateDialog: {},
  TimeTemplates() {},
  transitionDayActions(_normal, _panel, _open, reveal) {
    reveal();
  },
  cancelDayActionsTransition() {},
  dayActions: {},
  setNumericValue: numeric.component.setNumericValue,
  getNumericValue: numeric.component.getNumericValue,
  validateNumericValue: numeric.component.validateNumericValue,
  setTimeValue: (node, value) => {
    node.value = value;
  },
  setTimeError() {},
};
W.ui.renderYearMonth = () => {};
W.ui.headerDateMarkup = () => "";
W.ui.scheduleDescription = () => "08:00–17:30";
W.services.countdown = { setState() {} };
W.ui.dateInfo = { setDate() {} };
const editorFile = published
  ? "_site/assets/js/ui/view-runtime.min.js"
  : "assets/js/ui/editor.js";
const editorSource = "assets/js/ui/editor.js";
const scope = {
  WorkTimeApp: W,
  document: context.document,
  C,
  $,
  getState: () => state,
  getView: () => model,
  previewDay() {},
  numbers: {
    set(element, value, options) {
      element.textContent = value;
      numberWrites.push({ element, value, options });
    },
  },
};
vm.runInContext(extract(editorFile, "createEditor", true) + ";", context);
const editor = W.ui.createEditor({
  core: C,
  element: $,
  escape: (value) => value,
  getState: scope.getState,
  getView: scope.getView,
  renderTimeTemplates() {},
  timeAnomaly: () => false,
  numbers: scope.numbers,
});
const paint = editor.renderEditor;
const formDay = vm.runInNewContext(
  "(" + extract(editorSource, "formDay") + ")",
  scope,
);
const signature = vm.runInNewContext(
  "(" + extract(editorSource, "editorSignature") + ")",
  scope,
);
for (const name of [
  "setLeavePanel",
  "openLeavePanel",
  "closeLeavePanel",
  "updateLeaveButton",
])
  scope[name] = vm.runInNewContext(
    "(" + extract(editorSource, name) + ")",
    scope,
  );
vm.runInContext(
  published
    ? extract(editorFile, "createDayController", true) + ";"
    : read("assets/js/controllers/day-editor.js"),
  context,
);
const controller = W.ui.createDayController({
  core: C,
  element: $,
  model,
  actions: {
    previewDay() {},
    formDay,
    renderStats() {},
    renderCalendar() {},
    updateResetDayButton() {},
    updatePlannedOvertime() {},
    openLeavePanel: scope.openLeavePanel,
    closeLeavePanel: scope.closeLeavePanel,
    toast(message) {
      errors.push(message);
    },
  },
  application: {
    async saveDay(date, day) {
      state.days[date] = day;
      return { persisted: true };
    },
  },
});
vm.runInContext(
  published
    ? extract(editorFile, "createTemplateController", true) + ";"
    : read("assets/js/controllers/templates.js"),
  context,
);
const oa = {
  date: model.selected,
  start: "08:00",
  end: "17:30",
  nextDay: false,
  status: "complete",
  source: "fixture",
  raw: "",
};
const manual = {
  start: "09:00",
  end: "19:00",
  nextDay: false,
  effectiveMinutes: null,
};
function select(day, date = "2026-11-20") {
  model.selected = date;
  state.days[date] = day;
  paint();
  assert.equal(
    controller.hasDraft(),
    false,
    "Freshly painted values are saved",
  );
}
async function verifySourceSwitch() {
  const button = $("daySourceSwitch"),
    badge = $("daySourceBadge"),
    timerQueue = new Map(),
    requests = [],
    feedback = [],
    renders = { calendar: 0, stats: 0 };
  const originalRects = badge.getClientRects;
  badge.getClientRects = () => [{}];
  badge.ownerDocument = context.document;
  context.getComputedStyle = () => ({
    getPropertyValue: (name) =>
      ({
        "--day-source-travel-duration": published ? ".48s" : "480ms",
        "--day-source-last-trail-delay": "80ms",
        "--day-source-switch-fade-out": published ? ".12s" : "120ms",
      })[name],
  });
  context.setTimeout = (callback, duration) => {
    const id = Symbol();
    timerQueue.set(id, { callback, duration });
    return id;
  };
  context.clearTimeout = (id) => timerQueue.delete(id);
  const finishMotion = (expectedDuration = 560) => {
    assert.equal(timerQueue.size, 1);
    const [id, { callback, duration }] = timerQueue.entries().next().value;
    assert.equal(duration, expectedDuration);
    timerQueue.delete(id);
    callback();
  };
  W.ui.motion = { calendar: {}, stop() {} };
  context.window = $("window");
  context.document.querySelector = (selector) => $(selector);
  $("settingsPane").hidden = true;
  vm.runInContext(
    published
      ? extract(
          "_site/assets/js/ui/agenda-runtime.min.js",
          "createNavigationController",
          true,
        ) + ";"
      : read("assets/js/controllers/navigation.js"),
    context,
  );
  const navigation = W.ui.createNavigationController({
    core: C,
    element: $,
    model,
    actions: {
      previewDay: editor.previewDay,
      renderEditor: () => assert.fail("The sidebar preserves current inputs"),
      renderCalendar: () => renders.calendar++,
      renderStats: () => renders.stats++,
      saveFeedback: (...args) => feedback.push(args),
    },
    application: {
      toggleSourcePriority(date) {
        const day = state.days[date];
        state.days[date] = { ...day, sourcePriority: C.alternateSource(day) };
        return new Promise((settle) => requests.push({ date, settle }));
      },
    },
  });
  navigation.bind();

  const pendingOA = { ...oa, status: "pending", end: "" };
  select({});
  for (const day of [
    { oa: pendingOA, draft: { start: oa.start, end: "", nextDay: false } },
    { oa: { ...oa, start: "", end: "" }, actual: manual },
    { oa: pendingOA },
  ]) {
    select(day);
    if (timerQueue.size) finishMotion();
    assert.equal(button.hidden, true);
  }
  select({ oa: pendingOA, actual: manual });
  assert.equal(button.hidden, false);
  assert.equal(button.getAttribute("data-target"), "manual");
  assert.equal(button.getAttribute("aria-label"), "source.switchManual");
  assert.equal(
    C.effectiveRecord(state.days[model.selected], true).end,
    manual.end,
  );

  $("dayEnd").value = "20:00";
  button.focus();
  const click = (detail) => fire(button, "click", { detail });
  const firstClick = click(0);
  assert.equal(requests.length, 1, "A keyboard-generated click switches");
  assert.equal(state.days[model.selected].sourcePriority, "manual");
  assert.equal(state.days[model.selected].oa, pendingOA);
  assert.equal(state.days[model.selected].actual, manual);
  assert.equal($("dayEnd").value, "20:00");
  assert.equal(badge.getAttribute("data-source"), "manual");
  assert.equal(
    button.getAttribute("data-target"),
    "manual",
    "Fade out in place",
  );
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.equal(button.focused, true);
  await click(1);
  assert.equal(requests.length, 1, "Ignore activation during travel");
  finishMotion();
  assert.equal(button.getAttribute("data-target"), "oa");
  assert.equal(button.getAttribute("data-hint-text"), "source.switchOA");
  assert.equal(button.getAttribute("aria-disabled"), undefined);
  assert.equal(button.tabIndex, 0);
  requests[0].settle({ persisted: true });
  await firstClick;

  const secondClick = click(1);
  assert.equal(state.days[requests[1].date].sourcePriority, "oa");
  const staleTravel = timerQueue.values().next().value.callback;
  select({ oa, actual: manual, sourcePriority: "manual" }, "2026-11-21");
  assert.equal(button.getAttribute("aria-disabled"), "true");
  staleTravel();
  assert.equal(button.getAttribute("aria-disabled"), "true");
  finishMotion();
  assert.equal(button.getAttribute("data-target"), "oa");
  assert.equal(button.getAttribute("data-date"), "2026-11-21");
  const error = Error("Storage failure");
  $("dayEnd").value = "21:00";
  requests[1].settle({ persisted: false, error });
  await secondClick;
  assert.deepEqual(feedback, [[false, undefined, error]]);
  assert.deepEqual(renders, { calendar: 4, stats: 4 });
  assert.equal(
    $("dayEnd").value,
    "21:00",
    "Save completion leaves later edits intact",
  );

  const both = { oa, actual: manual, sourcePriority: "manual" };
  select({ actual: manual }, "2026-11-22");
  assert.equal(button.hidden, false, "Keep the outgoing button until it fades");
  assert.equal(button.getAttribute("data-target"), "oa", "Retain its position");
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.equal(button.tabIndex, -1);
  await click(1);
  assert.equal(requests.length, 2);
  const staleFade = timerQueue.values().next().value.callback;
  select(both, "2026-11-21");
  assert.equal(
    timerQueue.size,
    0,
    "Returning to both sources reverses the fade",
  );
  staleFade();
  assert.equal(button.hidden, false);
  assert.equal(button.getAttribute("aria-disabled"), undefined);
  select({ actual: manual }, "2026-11-22");
  finishMotion(120);
  assert.equal(button.hidden, true);
  assert.equal(button.getAttribute("data-target"), "");

  select(both, "2026-11-21");
  assert.equal(button.hidden, false, "Reveal again after a completed exit");
  assert.equal(button.getAttribute("data-target"), "oa");
  assert.equal(button.getAttribute("aria-disabled"), undefined);
  assert.equal(timerQueue.size, 0, "Same-source entry uses its CSS transition");

  const originalQuery = badge.querySelector;
  badge.querySelector = () =>
    assert.fail("A date change must not start a badge pulse during travel");
  const bothOA = { ...both, sourcePriority: "oa" };
  select(bothOA, "2026-11-23");
  select(bothOA, "2026-11-24");
  finishMotion();
  assert.equal(button.getAttribute("data-date"), "2026-11-24");
  badge.querySelector = originalQuery;

  navigation.dispose();
  badge.getClientRects = originalRects;
}
async function verifyBadgePulse() {
  const badge = $("daySourceBadge"),
    document = context.document,
    pulses = [];
  const icon = { getClientRects: () => [{}] };
  let reduced = false,
    visibility = "visible";
  badge.querySelector = (selector) => {
    assert.equal(selector, ".day-source-badge");
    return icon;
  };
  badge.ownerDocument = document;
  document.documentElement = $("documentElement");
  document.defaultView = {
    matchMedia(query) {
      assert.equal(query, "(prefers-reduced-motion: reduce)");
      return { matches: reduced };
    },
    getComputedStyle: () => ({ visibility }),
  };
  W.ui.animationCompat = {
    animate(element, frames, options) {
      assert.equal(element, icon);
      const beatEasing = "cubic-bezier(0.16, 1, 0.3, 1)";
      assert.deepEqual(JSON.parse(JSON.stringify(frames)), [
        { scale: "1", rotate: "0deg", offset: 0, easing: "ease-out" },
        { scale: "0.97", rotate: "-3deg", offset: 0.0625, easing: beatEasing },
        { scale: "1.14", rotate: "6deg", offset: 0.175, easing: "ease-in-out" },
        { scale: "0.99", rotate: "2deg", offset: 0.35, easing: beatEasing },
        { scale: "1.09", rotate: "-4deg", offset: 0.45, easing: "ease-in-out" },
        { scale: "0.99", rotate: "-1deg", offset: 0.65, easing: beatEasing },
        { scale: "1.025", rotate: "1deg", offset: 0.75, easing: "ease-out" },
        { scale: "1", rotate: "0deg", offset: 0.875 },
        { scale: "1", rotate: "0deg", offset: 1 },
      ]);
      assert.equal(options.duration, 640);
      const pulse = {
        cancel() {
          this.cancelled = true;
          this.finish();
        },
      };
      pulse.finished = new Promise((resolve) => {
        pulse.finish = resolve;
      });
      pulses.push(pulse);
      return pulse;
    },
  };

  select({}, "2026-11-02");
  select({}, "2026-11-03");
  select({ actual: manual }, "2026-11-04");
  assert.equal(pulses.length, 0, "Empty and newly visible badges do not pulse");
  select({ actual: manual }, "2026-11-05");
  assert.equal(pulses.length, 1, "Manual dates pulse in place");
  select({ actual: { ...manual, end: "20:00" } }, "2026-11-05");
  editor.previewDay();
  assert.equal(pulses.length, 1, "Same-day paints and previews do not pulse");
  assert(!pulses[0].cancelled);

  select({ actual: manual }, "2026-11-06");
  assert.equal(pulses.length, 2);
  assert(pulses[0].cancelled, "A rapid switch cancels the preceding pulse");
  await Promise.resolve();
  assert(
    !pulses[1].cancelled,
    "A stale completion leaves the new pulse running",
  );
  select({ oa }, "2026-11-09");
  assert(pulses[1].cancelled, "Changing source cancels the latest pulse");
  assert.equal(pulses.length, 2);
  assert.equal(badge.getAttribute("data-motion"), "travel");

  select({ oa }, "2026-11-10");
  assert.equal(pulses.length, 3, "Imported dates pulse in place");
  select({}, "2026-11-11");
  assert(pulses[2].cancelled, "A disappearing badge cancels the pulse");
  assert.equal(badge.getAttribute("data-motion"), "fade");

  select({ oa }, "2026-11-12");
  reduced = true;
  select({ oa }, "2026-11-13");
  assert.equal(pulses.length, 4, "System preferences do not suppress pulses");
  reduced = false;
  visibility = "hidden";
  select({ oa }, "2026-11-16");
  visibility = "visible";
  assert.equal(pulses.length, 4, "Hidden badges skip pulses");
  select({ oa }, "2026-11-17");
  assert.equal(pulses.length, 5);
  pulses[4].finish();
  await Promise.resolve();
  assert(pulses[4].cancelled, "Finishing a pulse clears its animation");
  select({ oa }, "2026-11-18");
  assert.equal(pulses.length, 6);
  editor.dispose();
  assert(pulses[5].cancelled, "Disposal cancels the running pulse");
}
async function main() {
  for (const [day, position, motion] of [
    [{}, undefined, undefined],
    [{ actual: manual }, "manual", "fade"],
    [{ actual: manual }, "manual", "fade"],
    [{}, "manual", "fade"],
    [{ oa }, "oa", "fade"],
    [{ actual: manual }, "manual", "travel"],
    [{ actual: manual }, "manual", "travel"],
    [{ oa }, "oa", "travel"],
    [{ actual: manual }, "manual", "travel"],
    [{ oa }, "oa", "travel"],
    [{}, "oa", "fade"],
    [{ actual: manual }, "manual", "fade"],
  ]) {
    select(day);
    assert.equal($("daySourceBadge").getAttribute("data-position"), position);
    assert.equal($("daySourceBadge").getAttribute("data-motion"), motion);
  }
  for (const [day, expected] of [
    [{}, ""],
    [{ oa }, "oa"],
    [{ actual: manual }, "manual"],
    [{ oa, actual: manual }, "oa"],
    [{ oa, actual: manual, sourcePriority: "manual" }, "manual"],
    [{ oa: { ...oa, end: "" }, actual: manual }, "oa"],
    [{ oa: { ...oa, start: "", end: "" } }, ""],
    [{ draft: { start: "", end: "" } }, ""],
    [{ estimate: { effectiveMinutes: 480 } }, "manual"],
  ]) {
    select(day);
    assert.equal($("daySourceBadge").getAttribute("data-source"), expected);
    assert.equal(
      $("daySourceBadge").getAttribute("aria-hidden"),
      String(!expected),
    );
    assert.equal(
      $("daySourceBadge").getAttribute("aria-label"),
      expected ? "source." + expected + "Title" : "",
    );
  }
  for (const day of [
    {},
    { oa },
    { actual: manual },
    { oa, actual: manual },
    { oa: { ...oa, start: "20:00", end: "01:00", nextDay: true } },
    { oa: { ...oa, end: "", status: "pending" } },
    { oa: { ...oa, start: "", status: "pending" } },
    { oa: { ...oa, start: "", end: "", status: "off" } },
    { draft: { start: "", end: "01:00", nextDay: true } },
  ]) {
    select(day);
    assert.equal($("dayImportedStart").textContent, day.oa?.start || "H:M");
    assert.equal($("dayImportedEnd").textContent, day.oa?.end || "H:M");
    const hasImportedClocks = !!(day.oa?.start || day.oa?.end);
    assert.equal($("sourceOpen").inert, !hasImportedClocks);
    assert.equal(
      $("sourceOpen").getAttribute("aria-hidden"),
      String(!hasImportedClocks),
    );
    for (const [id, value] of [
      ["dayImportedStart", day.oa?.start],
      ["dayImportedEnd", day.oa?.end],
    ]) {
      const write = numberWrites.findLast((entry) => entry.element === $(id));
      assert.equal(
        write.options.clockParts,
        true,
        "Use the card's hour/minute rolling renderer",
      );
      assert.equal(write.options.preserveText, true);
      assert.equal(write.options.animateInitial, false);
      assert.equal(write.options.retainCompleted, true);
      assert.equal($(id).classList.contains("is-placeholder"), !value);
    }
    assert.equal(
      $("dayImportedNext").getAttribute("aria-hidden"),
      String(!(day.oa?.end && day.oa.nextDay)),
    );
    assert.equal(
      $("dayImportedNoData").getAttribute("aria-hidden"),
      String(hasImportedClocks),
      "Only one status is exposed for each imported clock state",
    );
    const record = day.draft || day.actual || {};
    assert.equal($("dayStart").value, record.start || "");
    assert.equal($("dayEnd").value, record.end || "");
    assert.equal($("dayNext").checked, !!record.nextDay);
    const before = JSON.stringify(day);
    const candidate = formDay();
    assert.equal(JSON.stringify(day), before, "Preview does not mutate state");
    for (const key of ["oa", "actual", "estimate", "draft", "sourcePriority"])
      assert.equal(candidate[key], day[key], "Preview retains " + key);
    assert.equal(
      C.calculate(model.selected, candidate, state.settings, true).minutes,
      C.calculate(model.selected, day, state.settings, true).minutes,
    );
  }
  select({ oa });
  $("dayStart").value = "25:00";
  editor.previewDay();
  assert.equal($("dayValidationMessage").textContent, "copy.f311d6abc7");
  $("dayStart").value = "08:00";
  editor.previewDay();
  assert.equal($("dayValidationMessage").textContent, "");

  select({ oa, actual: manual });
  const beforeManual = signature();
  state.days[model.selected].actual = { ...manual, end: "20:00" };
  assert.notEqual(
    signature(),
    beforeManual,
    "Hidden-by-OA manual changes repaint",
  );
  select({ oa, actual: manual, sourcePriority: "manual" });
  const beforeOA = signature();
  state.days[model.selected].oa = { ...oa, start: "07:00" };
  assert.notEqual(signature(), beforeOA, "Hidden-by-manual OA changes repaint");

  select({ oa });
  $("dayLeave").value = "1.5";
  assert(controller.hasDraft());
  assert(await controller.saveDayEdit({ markTime: false }));
  assert.equal(state.days[model.selected].leaveMinutes, 90);
  assert.equal(
    C.manualSource(state.days[model.selected], true),
    undefined,
    "Leave-only saves do not manufacture manual punches",
  );
  assert.equal(controller.hasDraft(), false);

  controller.bind();
  scope.updateLeaveButton();
  await $("dayLeaveToggle").click();
  assert.equal($("dayLeaveToggle").getAttribute("aria-expanded"), "true");
  assert.equal($("dayLeaveToggle").inert, true);
  assert.equal($("dayLeavePanel").inert, false);
  assert.equal($("clearMonthManual").inert, true);
  assert($("dayLeave").focused && $("dayLeave").selected);
  $("dayLeave").value = "2";
  await fire($("document"), "keydown", { key: "Escape" });
  assert.equal($("dayLeave").value, "1.5", "Cancel restores saved leave");
  assert.equal(state.days[model.selected].leaveMinutes, 90);
  assert.equal($("dayLeavePanel").inert, true);
  assert.equal($("dayLeaveToggle").inert, false);
  assert.equal($("clearMonthManual").inert, false);
  assert.equal($("dayLeavePanel").hidden, true);
  assert.equal($("dayDefaultActions").hidden, false);
  for (let i = 0; i < 5; i++) {
    await $("dayLeaveToggle").click();
    assert.equal($("dayDefaultActions").hidden, true);
    assert.equal($("dayLeavePanel").hidden, false);
    scope.closeLeavePanel();
    scope.closeLeavePanel();
    assert.equal($("dayDefaultActions").hidden, false);
    assert.equal($("dayLeavePanel").hidden, true);
  }

  await $("dayLeaveToggle").click();
  await fire($("dayLeave"), "keydown", { key: "ArrowUp" });
  assert.equal(Number($("dayLeave").value), 2);
  await fire($("dayLeave"), "keydown", { key: "ArrowDown" });
  assert.equal(Number($("dayLeave").value), 1.5);
  $("dayLeave").value = "2";
  await fire($("dayLeave"), "keydown", { key: "Enter" });
  await new Promise(setImmediate);
  assert.equal($("dayLeaveToggle").getAttribute("aria-expanded"), "false");
  assert.equal(state.days[model.selected].leaveMinutes, 120);

  for (const value of ["-1", "25", "invalid"]) {
    await $("dayLeaveToggle").click();
    $("dayLeave").value = value;
    await $("dayLeaveDone").click();
    assert.equal(state.days[model.selected].leaveMinutes, 120);
    assert.equal($("dayLeaveToggle").getAttribute("aria-expanded"), "true");
    scope.closeLeavePanel();
  }
  assert.equal(errors.length, 3, "Invalid hours are rejected without saving");
  await $("dayLeaveToggle").click();
  await $("dayLeaveFull").click();
  assert.equal(
    state.days[model.selected].leaveMinutes,
    C.scheduleForDate(state, model.selected).standardMinutes,
  );
  assert.equal($("dayLeaveToggle").getAttribute("aria-expanded"), "false");
  select({}, "2026-11-22");
  scope.updateLeaveButton();
  assert.equal($("dayLeaveArea").inert, true);
  for (const id of [
    "dayLeaveToggle",
    "dayLeave",
    "dayLeaveFull",
    "dayLeaveDone",
  ])
    assert.equal($(id).disabled, true, "Rest days disable leave editing");
  select({ oa });
  scope.updateLeaveButton();

  select({ oa, leaveMinutes: 75 });
  assert.equal($("dayLeave").value, "1.3");
  assert.equal(controller.hasDraft(), false);
  await $("dayLeaveToggle").click();
  scope.closeLeavePanel();
  assert.equal(
    formDay().leaveMinutes,
    75,
    "Cancelling never rounds an existing record",
  );
  $("dayStart").value = "09:00";
  assert(await controller.saveDayEdit());
  assert.equal(
    state.days[model.selected].leaveMinutes,
    75,
    "Saving punches preserves untouched leave precision",
  );

  select({ oa: { ...oa, end: "", status: "pending" } });
  $("dayStart").value = "08:00";
  assert(await controller.saveDayEdit());
  paint();
  assert.equal(
    $("dayStart").value,
    "08:00",
    "Explicit matching OA draft stays editable",
  );
  assert.equal(controller.hasDraft(), false);
  state.timeTemplates = [
    {
      id: "end-only",
      name: "End only",
      start: "",
      end: "01:00",
      nextDay: true,
    },
    {
      id: "start-only",
      name: "Start only",
      start: "09:00",
      end: "",
      nextDay: false,
    },
  ];
  let batchPunches;
  let templateSaveSucceeds = false;
  W.ui
    .createTemplateController({
      model,
      element: $,
      core: C,
      application: {
        async saveTemplate(template, editing) {
          assert.equal(template.id, "start-only");
          assert.equal(editing, true);
          return { persisted: templateSaveSucceeds };
        },
        async removeTemplate(id) {
          assert.equal(id, "start-only");
          return { persisted: true };
        },
      },
      actions: {
        saveDayEdit: controller.saveDayEdit,
        toast() {},
        saveFeedback() {},
        updateBatchNextToggle() {},
        refreshBatchPreview() {
          batchPunches = [
            $("batchStart").value,
            $("batchEnd").value,
            $("batchNext").checked,
          ];
        },
      },
    })
    .bind();
  for (const id of ["addTimeTemplate", "batchAddTimeTemplate"]) {
    $(id).dataset = {};
    $(id).querySelector = () => $(id + "Icon");
  }
  for (const id of ["timeTemplateList", "batchTimeTemplateList"])
    $(id).querySelectorAll = () => [];
  const templateState = W.ui.workspaceViews.timeTemplateDialog;
  const clickPoint = {
    detail: 1,
    pageX: 123,
    pageY: 456,
    clientX: 23,
    clientY: 56,
  };
  await fire($("addTimeTemplate"), "click", clickPoint);
  assert.equal(templateState.open, true);
  assert.deepEqual({ ...templateState.request.origin }, { x: 123, y: 456 });
  await fire($("batchAddTimeTemplate"), "click", { ...clickPoint, detail: 0 });
  assert.equal(templateState.request.origin, undefined);
  templateState.open = false;
  function clickTemplate(id, batch = false, event = {}) {
    const key = batch ? "batchTemplate" : "templateFill";
    const selector = batch ? "[data-batch-template]" : "[data-template-fill]";
    return fire(
      $(batch ? "batchTimeTemplateList" : "timeTemplateList"),
      "click",
      {
        ...event,
        target: {
          closest: (query) =>
            query === selector ? { dataset: { [key]: id } } : null,
        },
      },
    );
  }
  const templateSections = [
    ["editTimeTemplates", "timeTemplateList", "timeTemplateSectionTitle"],
    [
      "batchEditTimeTemplates",
      "batchTimeTemplateList",
      "batchTimeTemplateSectionTitle",
    ],
  ];
  for (const [button, , title] of templateSections) {
    $(button).setAttribute("aria-pressed", "false");
    $(title).textContent = "copy.a4de4da184";
    $(title).dataset.i18nText = '{"0":"copy.a4de4da184"}';
  }
  function checkTemplateMode(day, batch) {
    for (const [index, [button, list, title]] of templateSections.entries()) {
      const editing = index === 0 ? day : batch;
      const label = editing ? "editor.editTimeTemplates" : "copy.a4de4da184";
      assert.equal($(button).getAttribute("aria-pressed"), String(editing));
      assert.equal($(list).dataset.editing, editing ? "true" : undefined);
      assert.equal($(title).textContent, label);
      assert.equal(JSON.parse($(title).dataset.i18nText)[0], label);
    }
  }
  await fire($("editTimeTemplates"), "click");
  checkTemplateMode(true, false);
  const previousStart = $("dayStart").value;
  await clickTemplate("start-only", false, clickPoint);
  const editRequest = templateState.request;
  assert.equal(editRequest.template.id, "start-only");
  assert.equal($("dayStart").value, previousStart);
  assert.deepEqual({ ...editRequest.origin }, { x: 123, y: 456 });
  const templateChanges = {
    name: "Start only",
    start: "09:00",
    end: "",
    nextDay: false,
  };
  await editRequest.save(templateChanges);
  assert.equal(templateState.open, true);
  assert.equal(templateState.error, "copy.61e356982e");
  checkTemplateMode(true, false);
  templateSaveSucceeds = true;
  await editRequest.save(templateChanges);
  assert.equal(templateState.open, false, "Saving starts the leave animation");
  assert.equal(
    templateState.request,
    editRequest,
    "Keep the form for the leave",
  );
  checkTemplateMode(false, false);
  await fire($("batchEditTimeTemplates"), "click");
  checkTemplateMode(false, true);
  await clickTemplate("start-only", true, { ...clickPoint, detail: 0 });
  assert.equal(templateState.request.template.id, "start-only");
  assert.equal(templateState.request.origin, undefined);
  assert.equal(batchPunches, undefined);
  templateState.open = false;
  checkTemplateMode(false, true);
  await fire($("batchEditTimeTemplates"), "click");
  checkTemplateMode(false, false);
  await fire($("batchEditTimeTemplates"), "click");
  await clickTemplate("start-only", true, clickPoint);
  await templateState.request.save(templateChanges);
  checkTemplateMode(false, false);
  assert.equal(templateState.open, false);
  await fire($("batchEditTimeTemplates"), "click");
  await clickTemplate("start-only", true, clickPoint);
  const deleteRequest = templateState.request;
  await deleteRequest.remove();
  assert.equal(
    templateState.open,
    false,
    "Deleting starts the leave animation",
  );
  assert.equal(templateState.request, deleteRequest);
  checkTemplateMode(false, false);
  await clickTemplate("end-only");
  paint();
  assert.equal(
    $("dayStart").value,
    "",
    "An end-only template clears the manual start after saving",
  );
  assert.equal($("dayEnd").value, "01:00");
  assert.equal($("dayNext").checked, true);
  assert.equal(
    state.days[model.selected].oa.end,
    "",
    "Template leaves imported clocks intact",
  );
  assert.equal(
    C.effectiveRecord(state.days[model.selected], true).end,
    "01:00",
  );
  await clickTemplate("start-only");
  paint();
  assert.equal($("dayStart").value, "09:00");
  assert.equal($("dayEnd").value, "");
  assert.equal($("dayNext").checked, false);

  $("batchStart").value = "08:00";
  await clickTemplate("end-only", true);
  assert.deepEqual(batchPunches, ["", "01:00", true]);
  await clickTemplate("start-only", true);
  assert.deepEqual(batchPunches, ["09:00", "", false]);

  select({
    oa,
    actual: manual,
    sourcePriority: "manual",
    plannedOvertime: true,
  });
  $("dayStart").value = "";
  $("dayEnd").value = "";
  $("dayNext").checked = false;
  assert(await controller.saveDayEdit());
  paint();
  assert.equal($("dayStart").value, "");
  assert.equal($("dayEnd").value, "");
  assert.equal(C.manualSource(state.days[model.selected], true), undefined);
  assert.equal(state.days[model.selected].oa, oa);
  assert.equal(state.days[model.selected].sourcePriority, "manual");
  assert.equal(
    C.effectiveRecord(state.days[model.selected], true).start,
    "08:00",
  );

  const reset = D.batch.resetBatchDay({
    oa,
    actual: manual,
    leaveMinutes: 60,
    note: "x",
  });
  select(reset);
  assert.equal($("dayStart").value, "");
  assert.equal($("dayImportedStart").textContent, "08:00");
  select({}, "2026-11-23");
  assert.equal(
    $("dayImportedStart").textContent,
    "H:M",
    "Navigation clears previous import",
  );
  select({ estimate: manual }, "2026-11-24");
  assert.equal($("dayStart").value, "09:00");
  const legacy = C.editedDay(
    { oa, actual: manual },
    { ...oa, leaveMinutes: 60 },
  );
  assert.equal(
    legacy.actual,
    manual,
    "Default editing API retains effective-source behavior",
  );

  // Render the actual page structure with Ant buttons and stub unrelated views.
  const container = ({ children, id, className }) =>
    React.createElement("div", { id, className }, children);
  const btn = Object.assign(container, { Group: container });
  const input = ({ id, disabled, "aria-label": label }) =>
    React.createElement("input", { id, disabled, "aria-label": label });
  const submissions = [];
  const templateView = {
    open: true,
    busy: false,
    request: {
      version: 1,
      template: null,
      origin: { x: 123, y: 456 },
      save: (fields) => submissions.push({ ...fields }),
    },
    error: "",
  };
  function loadEditorComponent(file, hooks = React) {
    const module = { exports: {} };
    vm.runInNewContext(
      ts.transpileModule(read(file), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText,
      {
        module,
        exports: module.exports,
        WorkTimeApp: W,
        FormData: function (form) {
          return new Map(Object.entries(form.values));
        },
        require(name) {
          if (name === "react") return hooks;
          if (["react-dom", "react/jsx-runtime"].includes(name))
            return require(name);
          if (
            [
              "./DayEditor",
              "./BatchEditor",
              "./DayActions",
              "./MonthManualClear",
              "./SidebarLayout",
              "./ToolbarSegmented",
              "./TimeTemplateDialog",
            ].includes(name)
          )
            return loadEditorComponent(
              "src/workspace/" + name.slice(2) + ".tsx",
            );
          if (name.endsWith("sidebar-theme"))
            return { SidebarTheme: container };
          if (name === "./YearCalendarSlot")
            return { useYearView: () => ({ view: null }) };
          if (name === "../analysis/load")
            return { useAnalysisView: () => ({ view: null }) };
          if (name === "../overtime/state")
            return { useApplication: () => ({ Form: null, context: null }) };
          if (name === "./views/TimeTemplates")
            return loadEditorComponent("src/workspace/views/TimeTemplates.tsx");
          if (name.endsWith("/TimeRange"))
            return loadEditorComponent("src/components/TimeRange.tsx");
          if (name.endsWith("/Btn")) return { default: btn };
          if (name === "../controller-state")
            return loadEditorComponent("src/controller-state.ts");
          if (["./batch-input-mode", "./selection-queue"].includes(name))
            return loadEditorComponent(
              "src/workspace/" + name.slice(2) + ".ts",
            );
          if (name.endsWith("ApplicationTheme")) return { useLanguage() {} };
          if (name.endsWith("/time-range")) return { useTimeRange() {} };
          if (name.endsWith("useOutsideDismiss"))
            return { useOutsideDismiss() {} };
          if (name === "./sidebar-modal-motion")
            return loadEditorComponent(
              "src/workspace/sidebar-modal-motion.ts",
              hooks,
            );
          if (name.endsWith("month-manual-clear"))
            return {
              useMonthManualClear: () => W.ui.workspaceViews.monthManualClear,
            };
          if (name === "./time-template-dialog")
            return {
              timeTemplateDialog: templateView,
              useTimeTemplateDialog: () => templateView,
            };
          if (name.endsWith("NumberInput")) return { default: input };
          if (name.endsWith("day-actions-state"))
            return {
              useDayActions: () => ({
                leaveLabel: "请假",
                overtimeLabel: "计划加班",
                overtimeIcon: "#icon-today",
              }),
            };
          if (name.endsWith("/TimeInput"))
            return loadEditorComponent("src/components/TimeInput.tsx");
          if (name === "./segment-selection")
            return loadEditorComponent("src/components/segment-selection.ts");
          if (name === "./field-paint")
            return loadEditorComponent("src/components/field-paint.ts");
          if (name === "./time-input-model")
            return loadEditorComponent("src/components/time-input-model.ts");
          if (name === "../tabler-icons")
            return loadEditorComponent("src/tabler-icons.tsx");
          if (name === "antd/es/button") return require("antd/lib/button");
          if (name === "antd/es/segmented")
            return require("antd/lib/segmented");
          if (
            name === "../components/DeferredModal" &&
            file.endsWith("TimeTemplateDialog.tsx")
          )
            return {
              default: (props) => {
                assert.equal(props.getContainer, false);
                assert.equal(props.rootClassName, "sidebar-modal-root");
                assert.equal(props.className, "sidebar-modal");
                assert.equal(props.destroyOnHidden, true);
                assert.equal(props.transitionName, "sidebar-modal-zoom");
                assert.equal(props.maskTransitionName, "sidebar-modal-mask");
                assert.equal(props.mousePosition, templateView.request.origin);
                return props.modalRender(
                  React.createElement(
                    React.Fragment,
                    null,
                    props.title,
                    props.children,
                    props.footer,
                  ),
                );
              },
            };
          if (name.startsWith("antd/")) return { default: container };
          return { default: () => null };
        },
      },
    );
    return module.exports;
  }
  const html = renderToStaticMarkup(
    React.createElement(
      loadEditorComponent("src/workspace/WorkEditor.tsx").default,
    ),
  ).replace(/ data-sidebar-motion-group="[^"]*"/g, "");
  const TimeTemplates = loadEditorComponent(
    "src/workspace/views/TimeTemplates.tsx",
  ).default;
  for (const [batch, templateAttr] of [
    [false, "data-template-fill"],
    [true, "data-batch-template"],
  ]) {
    const markup = renderToStaticMarkup(
      React.createElement(TimeTemplates, {
        items: state.timeTemplates.slice(0, 1),
        batch,
        nextDay: " next day",
      }),
    );
    assert.match(
      markup,
      /^<div class="time-template-chip"><button\b.*<\/button><\/div>$/,
      "Each slot contains one button for applying or editing the template",
    );
    assert.equal(markup.match(/<button\b/g).length, 1);
    assert(markup.includes(`${templateAttr}="end-only"`));
  }
  const dayForm = html.slice(
    html.indexOf('id="dayForm"'),
    html.indexOf("</form>", html.indexOf('id="dayForm"')),
  );
  const batchForm = html.slice(
    html.indexOf('id="batchForm"'),
    html.indexOf("</form>", html.indexOf('id="batchForm"')),
  );
  for (const [form, edit, add, list] of [
    [dayForm, "editTimeTemplates", "addTimeTemplate", "timeTemplateList"],
    [
      batchForm,
      "batchEditTimeTemplates",
      "batchAddTimeTemplate",
      "batchTimeTemplateList",
    ],
  ]) {
    const header = form.match(
      /class="template-header-actions"[^>]*>(.*?)<\/div>/,
    )?.[1];
    assert(header);
    assert.match(
      header,
      new RegExp(
        `<button[^>]*id="${edit}"[^>]*aria-controls="${list}"[^>]*aria-pressed="false"[^>]*>[^]*?href="#icon-edit"[^]*?<button[^>]*id="${add}"`,
      ),
    );
  }
  assert.match(dayForm, /id="timeTemplateSectionTitle"[^>]*>打卡模板<\/span>/);
  assert.match(
    batchForm,
    /id="batchTimeTemplateSectionTitle"[^>]*>打卡模板<\/span>/,
  );
  const sidebar = html.slice(
    html.indexOf('id="sidebarContent"'),
    html.indexOf('id="sidebarFunctions"'),
  );
  const templateForm = sidebar.slice(sidebar.indexOf('id="timeTemplateForm"'));
  assert.match(sidebar, /id="timeTemplateDialog"/);
  assert.match(
    templateForm,
    /<h3 id="timeTemplateTimeTitle">editor\.punchTimes<\/h3>/,
  );
  assert.match(
    templateForm,
    /class="day-time-range" role="group" aria-labelledby="timeTemplateTimeTitle"/,
  );
  assert.match(
    templateForm,
    /id="timeTemplateStart".*id="timeTemplateEnd".*id="timeTemplateNextToggle"/,
  );
  const formState = [];
  let hook = 0;
  const templateDialog = loadEditorComponent(
    "src/workspace/TimeTemplateDialog.tsx",
    {
      ...React,
      useRef: (current) => ({ current }),
      useLayoutEffect() {},
      useState(initial) {
        const slot = hook++;
        formState[slot] ??= initial;
        return [
          formState[slot],
          (value) => {
            formState[slot] = value;
          },
        ];
      },
    },
  ).default;
  function renderTemplateForm() {
    hook = 0;
    const fields = templateDialog().props.children;
    return fields.type(fields.props).props;
  }
  const templateModal = templateDialog().props;
  assert.equal(templateModal.modalRender(null).props.inert, false);
  const [cancelTemplate, saveTemplate] =
    templateModal.footer.props.children[1].props.children;
  assert.equal(cancelTemplate.props.type, "default");
  assert.equal(saveTemplate.props.type, "primary");
  assert.equal(saveTemplate.props.form, "timeTemplateForm");
  assert.equal(templateModal.width, "100%");
  const failingField = {
    id: "timeTemplateName",
    focus() {
      this.focused = true;
    },
    validity: { valid: false },
  };
  let firstInvalid = failingField;
  const submission = {
    preventDefault() {
      this.defaultPrevented = true;
    },
    currentTarget: {
      values: { name: "Night shift", start: "20:00", end: "06:00" },
      querySelector(selector) {
        assert.equal(selector, "input:invalid");
        return firstInvalid;
      },
    },
  };
  const displayedError = () => renderTemplateForm().children[2].props.children;
  const templateFields = renderTemplateForm();
  assert.equal(templateFields.noValidate, true);
  assert.equal(
    templateFields.children[0].props.children[1].props.pattern,
    ".*\\S.*",
  );
  templateFields.onSubmit(submission);
  assert.equal(submission.defaultPrevented, true);
  assert.equal(failingField.focused, true);
  assert.equal(displayedError(), "copy.4879ecef90");
  assert.equal(submissions.length, 0);
  failingField.validity.valid = true;
  renderTemplateForm().onInput({ target: failingField });
  assert.equal(displayedError(), "");
  firstInvalid = { ...failingField, id: "timeTemplateEnd", focused: false };
  renderTemplateForm().onSubmit(submission);
  assert.equal(firstInvalid.focused, true);
  assert.equal(displayedError(), "copy.77858a28a7");
  assert.equal(submissions.length, 0);
  firstInvalid = null;
  renderTemplateForm().children[1].props.children[1].props.onNextChange(true);
  renderTemplateForm().onSubmit(submission);
  assert.deepEqual(submissions, [
    { name: "Night shift", start: "20:00", end: "06:00", nextDay: true },
  ]);
  templateView.error = "Save failed";
  assert.equal(displayedError(), "Save failed");
  templateView.busy = true;
  const busyTemplate = templateDialog().props;
  assert.equal(busyTemplate.keyboard, false);
  assert.equal(busyTemplate.mask.closable, false);
  busyTemplate.onCancel();
  assert.equal(templateView.open, true, "Busy template cannot close");
  templateView.busy = false;
  cancelTemplate.props.onClick();
  assert.equal(templateView.open, false);
  const closingTemplate = templateDialog().props;
  assert.equal(closingTemplate.modalRender(null).props.inert, true);
  assert.equal(closingTemplate.children.key, templateModal.children.key);
  assert.equal(closingTemplate.mousePosition, templateModal.mousePosition);
  const oldRequest = templateView.request;
  for (const origin of [undefined, { x: NaN, y: 8 }]) {
    templateView.request = {
      ...oldRequest,
      origin,
      version: oldRequest.version + 1,
    };
    templateView.open = true;
    const reopened = templateDialog().props;
    assert.equal(reopened.mousePosition.x, 0);
    assert.equal(reopened.mousePosition.y, 0);
    assert.notEqual(reopened.children.key, closingTemplate.children.key);
    closingTemplate.afterOpenChange(false);
    assert.equal(templateView.open, true);
    assert.equal(reopened.modalRender(null).props.inert, false);
  }
  templateView.request = oldRequest;
  templateView.request.template = { name: "Night shift", nextDay: true };
  const deleteTemplate = templateDialog().props.footer.props.children[0];
  assert.equal(deleteTemplate.props.variant, "text");
  assert.equal(deleteTemplate.props.color, "danger");
  assert.equal(
    deleteTemplate.props.className,
    "sidebar-modal-secondary-action",
  );
  const batchOrder = [
    "batchMode",
    "batchInputSection",
    "batchManualTitle",
    "batchStart",
    "batchEnd",
    "batchNextToggle",
    "batchResetTime",
    "batchFillStart",
    "batchCalcOvertime",
    "batchTimeTemplateList",
    "batchSelectionCount",
    "batchPreviewStatus",
    "batchSubmitContinue",
    "batchSave",
  ];
  let previousBatch = -1;
  for (const id of batchOrder) {
    const index = batchForm.indexOf('id="' + id + '"');
    assert(index > previousBatch, "Batch section order: " + id);
    previousBatch = index;
  }
  assert.doesNotMatch(
    batchForm,
    /batch-toolbar|batchAutoSelect|batchClearSelection|batch-preview-card|id="batchPreview"/,
  );
  const batchHeading = batchForm.slice(
    0,
    batchForm.indexOf('id="batchInputSection"'),
  );
  assert.doesNotMatch(batchHeading, />batch\.method</);
  assert.match(
    batchForm,
    /id="batchSelectionCount" class="summary-number-accessible" role="status" aria-atomic="true"/,
  );
  const [batchModeControl] = batchHeading.match(
    /<div\b[^>]*id="batchMode"[^>]*>/,
  );
  assert.match(batchModeControl, /class="[^"]*toolbar-segmented/);
  assert.match(batchModeControl, /aria-label="batch\.method"/);
  assert.match(batchModeControl, /aria-controls="batchInputSection"/);
  assert.match(batchHeading, /role="radiogroup"/);
  const modeItems = [
    ...batchHeading.matchAll(/<label\b[^>]*>(.*?)<\/label>/g),
  ].map(([, markup]) => markup);
  assert.equal(modeItems.length, 2);
  for (const item of modeItems)
    assert.match(item, /<input\b[^>]*type="radio"[^>]*name="batchMode"/);
  assert.match(modeItems[0], /checked=""[^>]*\/>.*>batch\.direct<\/div>/);
  assert.match(modeItems[1], />batch\.averageOvertime<\/div>/);
  assert.doesNotMatch(modeItems[1], /checked=""/);
  assert.match(batchForm, /<div id="batchOvertimeFields" hidden="">/);
  const [overtimeInput] = batchForm.match(
    /<input\b[^>]*id="batchCalcOvertime"[^>]*>/,
  );
  assert.doesNotMatch(overtimeInput, /\bdisabled\b/);
  const [fillStartInput] = batchForm.match(
    /<input\b[^>]*id="batchFillStart"[^>]*>/,
  );
  assert.match(fillStartInput, /\bdata-time-input=""/);
  assert.match(fillStartInput, /\brequired=""/);
  assert.match(fillStartInput, /\bplaceholder="00:00"/);
  assert.doesNotMatch(fillStartInput, /\b(?:disabled|readonly)\b/i);
  assert.doesNotMatch(batchForm, /batchCutoffDate|batch-cutoff-display/);
  assert.match(
    batchForm,
    /<label[^>]*for="batchFillStart"[^>]*>补全上班时间<\/label>/,
  );
  assert(
    batchForm.includes('class="day-time-range"'),
    "Batch clocks reuse the daily editor's joined input outline",
  );
  const [batchResetButton] = batchForm.match(
    /<button\b[^>]*id="batchResetTime"[^>]*>.*?<\/button>/,
  );
  assert.match(batchResetButton, /\btype="button"/);
  assert.match(batchResetButton, /aria-controls="batchStart batchEnd"/);
  assert.match(batchResetButton, /href="#icon-eraser"/);
  assert.match(batchResetButton, />重置<\/span>/);
  assert(
    batchForm.includes('class="day-action-group batch-editor-actions"'),
    "Batch actions reuse the daily editor's action group",
  );
  assert(
    /<form[^>]*id="batchForm"[^>]*novalidate=""/i.test(html),
    "The active batch mode determines submission validity",
  );
  const batchCss = postcss.parse(read("src/styles/batch-editor.css"));
  const batchRules = new Map(
    batchCss.nodes
      .filter((node) => node.type === "rule")
      .map((rule) => [
        rule.selector,
        Object.fromEntries(rule.nodes.map(({ prop, value }) => [prop, value])),
      ]),
  );
  assert.equal(
    batchRules.get("body .editor #batchForm #batchOvertimeFields")[
      "grid-template-columns"
    ],
    "repeat(2, minmax(0, 1fr))",
  );
  const batchActionLayout = batchRules.get(
    "body .editor #batchForm .batch-footer .day-action-row .batch-editor-actions",
  );
  assert.equal(batchActionLayout["grid-template-columns"], "minmax(0, 1fr)");
  assert.equal(batchActionLayout["justify-items"], "end");
  const batchInstruction = batchRules.get(
    "body .editor #batchForm #batchPreviewStatus",
  );
  assert.equal(batchInstruction.order, "-1");
  assert.equal(batchInstruction["text-align"], "right");
  assert.equal(
    batchRules.get("body .editor #batchForm .batch-footer::before")[
      "border-block-start"
    ],
    "1px solid var(--line)",
  );
  const batchSwitcher = batchRules.get("body .editor #batchForm #batchMode");
  assert.equal(batchSwitcher.width, "100%");
  assert.equal(batchSwitcher["min-height"], "var(--control-height)");
  assert.equal(
    batchRules.get("body .editor #batchForm #batchMode .ant-segmented-item")
      .flex,
    "1 1 0",
  );
  assert.equal(
    batchRules.get(
      "body .editor #batchForm :is(#batchSubmitContinue, #batchSave)",
    ).width,
    "50%",
  );
  assert.deepEqual(
    batchRules.get(
      'body .editor #batchForm[data-input-mode="overtime"] #batchSubmitContinue',
    ),
    { visibility: "hidden" },
  );
  assert.match(batchForm, /<button\b[^>]*id="batchSave"[^>]*ant-btn-primary/);
  const batchActions = batchForm.slice(
    batchForm.indexOf('class="day-action-group batch-editor-actions"'),
  );
  const buttons = [...batchActions.matchAll(/<button[^>]*>/g)].map(
    ([button]) => button,
  );
  assert.equal(buttons.length, 2);
  assert.match(buttons[0], /id="batchSubmitContinue"[^>]*type="button"/);
  assert.match(buttons[1], /id="batchSave"[^>]*type="submit"/);
  assert.equal((batchForm.match(/ant-btn-primary/g) || []).length, 1);
  for (const [id, label] of [
    ["batchStart", "上班打卡时间"],
    ["batchEnd", "下班打卡时间"],
  ]) {
    const [clock] = batchForm.match(
      new RegExp(`<input\\b[^>]*id="${id}"[^>]*>`),
    );
    assert(clock.includes(`aria-label="${label}"`));
  }
  const order = [
    "dayImportedData",
    "dayImportedStart",
    "dayImportedEnd",
    "dayImportedNext",
    "sourceOpen",
    "dayImportedNoData",
    "daySchedule",
    "dayManualTitle",
    "timeTemplateList",
    "dayLeaveArea",
    "dayValidationMessage",
  ];
  let previous = -1;
  for (const id of order) {
    const index = dayForm.indexOf('id="' + id + '"');
    assert(index > previous, "Section order: " + id);
    previous = index;
  }
  assert.doesNotMatch(dayForm, /\bid="dayPreview(?:Body)?"/);
  assert.match(dayForm, /<p id="dayValidationMessage" role="status"><\/p>/);
  const imported = dayForm.slice(0, dayForm.indexOf("</section>"));
  assert(
    !/<(?:input|select|textarea)\b/.test(imported),
    "Imported data cannot be edited",
  );
  assert.equal([...dayForm.matchAll(/id="sourceOpen"/g)].length, 1);
  const range = imported.slice(imported.indexOf('class="day-imported-range"'));
  assert.match(
    range,
    /id="dayImportedStart"[^>]*>H:M<\/span><span class="day-imported-separator" aria-hidden="true">–<\/span>/,
  );
  assert.match(
    range,
    /id="dayImportedEnd"[^>]*>H:M<\/span><\/span><sup id="dayImportedNext"[^>]*>\+1<\/sup><span class="day-imported-status"><button\b[^>]*id="sourceOpen"[^>]*>.*?<\/button><span id="dayImportedNoData"/,
  );
  const [sourceButton] = range.match(
    /<button\b[^>]*id="sourceOpen"[^>]*>.*?<\/button>/,
  );
  assert.match(sourceButton, /\bant-btn-variant-text\b/);
  assert.match(sourceButton, /\bant-btn-sm\b/);
  assert.match(sourceButton, /\btype="button"/);
  assert.match(sourceButton, /\binert=""/);
  assert.match(sourceButton, /\baria-hidden="true"/);
  assert.match(sourceButton, /aria-label="查看记录来源"/);
  assert.match(sourceButton, /<svg[^>]*width="18"[^>]*height="18"/);
  assert.match(sourceButton, /<use href="#icon-circles-relation"><\/use>/);
  assert.doesNotMatch(sourceButton.replace(/<[^>]+>/g, ""), /\S/);
  assert(
    !/<(?:dl|dt|dd)\b/.test(imported),
    "Imported clocks use a single time range",
  );
  assert(
    !imported.includes("暂无导入数据"),
    "Empty imports retain the visible H:M range",
  );
  assert(
    imported.includes('href="#icon-database-down"'),
    "Import heading reuses the OA card icon",
  );
  assert(
    dayForm.includes('href="#icon-pencil-plus"'),
    "Manual heading reuses the manual card icon",
  );
  assert(dayForm.includes("手动录入"));
  const resetPosition = dayForm.indexOf('id="clearManual"');
  assert(
    resetPosition > dayForm.indexOf('id="dayNextToggle"') &&
      resetPosition < dayForm.indexOf('id="daySourceBadge"'),
    "Day reset is beside the time inputs",
  );
  const [resetButton] = dayForm.match(
    /<button\b[^>]*id="clearManual"[^>]*>.*?<\/button>/,
  );
  assert.match(resetButton, /aria-label="重置当天填写"/);
  assert.match(resetButton, /href="#icon-eraser"/);
  assert.match(resetButton, />重置<\/span>/);
  assert.doesNotMatch(resetButton, /ant-btn-color-dangerous/);
  const clearMonth = dayForm.indexOf('id="clearMonthManual"');
  assert(
    clearMonth > dayForm.indexOf('id="dayLeaveToggle"') &&
      clearMonth < dayForm.indexOf('id="dayLeavePanel"'),
    "Month clear is beside the leave toggle",
  );
  const badge = dayForm.slice(dayForm.indexOf('id="daySourceBadge"'));
  assert.match(
    badge,
    /<div class="day-source-switch-track"><div class="day-source-badge-pose day-source-switch-pose"><button id="daySourceSwitch" class="day-source-switch" type="button" hidden=""><svg[^>]+aria-hidden="true"[^>]*><use href="#icon-refresh"/,
  );
  const trails = [
    ...badge.matchAll(
      /class="day-source-badge-pose day-source-badge-trail" data-trail="(\d)" aria-hidden="true"><svg [^>]*focusable="false"><use href="#icon-rosette-discount-check"/g,
    ),
  ];
  assert.deepEqual(
    trails.map((trail) => trail[1]),
    ["1", "2", "3", "4"],
  );
  assert(trails.at(-1).index < badge.indexOf('class="day-source-badge"'));
  assert(
    !dayForm.includes("hw-label-title"),
    "Manual time inputs have no visible field titles",
  );
  for (const [id, label] of [
    ["dayStart", "上班打卡时间"],
    ["dayEnd", "下班打卡时间"],
  ])
    assert(
      dayForm.includes('id="' + id + '" aria-label="' + label + '"'),
      "Unlabelled time inputs retain accessible names",
    );
  const minus = dayForm.indexOf('href="#icon-minus"');
  assert(
    minus > dayForm.indexOf('id="dayStart"') &&
      minus < dayForm.indexOf('id="dayEnd"'),
    "Minus icon sits between the two manual time inputs",
  );
  const css = postcss.parse(
    read("src/styles/sidebar-controls.css") +
      read("src/styles/day-editor.css") +
      read("src/styles/sidebar-modal.css"),
  );
  const rules = new Map();
  css.walkRules((rule) =>
    rules.set(
      rule.selector.replace(/\s+/g, " ").trim(),
      Object.fromEntries(
        rule.nodes
          .filter((node) => node.type === "decl")
          .map((node) => [node.prop, node.value]),
      ),
    ),
  );
  const modal = "body .editor .sidebar-modal";
  assert.equal(rules.get(modal + "-root").animation, undefined);
  assert.equal(
    rules.get(modal + ".sidebar-modal-zoom-leave-active").animation,
    "sidebar-modal-collapse 180ms cubic-bezier(1, 0, 0.8, 1) both",
  );
  assert.equal(
    rules.get(modal + "-root .ant-modal-mask.sidebar-modal-mask-leave-active")
      .animation,
    "sidebar-modal-fade-out 180ms ease-in both",
  );
  const keyframes = new Map();
  css.walkAtRules("keyframes", (rule) => {
    if (rule.params.startsWith("sidebar-modal-"))
      keyframes.set(
        rule.params,
        rule.nodes.map(({ nodes }) =>
          Object.fromEntries(nodes.map(({ prop, value }) => [prop, value])),
        ),
      );
  });
  const expanded = { opacity: "1", transform: "none" };
  const collapsed = { opacity: "0", transform: "scale(0.2)" };
  assert.deepEqual(keyframes.get("sidebar-modal-expand"), [
    collapsed,
    expanded,
  ]);
  assert.deepEqual(keyframes.get("sidebar-modal-collapse"), [
    expanded,
    collapsed,
  ]);
  assert.deepEqual(keyframes.get("sidebar-modal-fade-out"), [
    { opacity: "1" },
    { opacity: "0" },
  ]);
  assert.doesNotMatch(css.toString(), /prefers-reduced-motion/);
  const wrap = rules.get(modal + "-root .ant-modal-wrap");
  assert.equal(wrap["inset-inline"], "20px");
  assert.equal(wrap.overflow, "visible");
  assert.equal(rules.get(modal)["max-inline-size"], "none");
  assert.equal(rules.get(modal + " .ant-modal-body").overflow, "auto");
  assert.equal(
    rules.get(modal + "-actions .ant-btn")["min-block-size"],
    "32px",
  );
  assert.equal(
    rules.get(
      "body .editor :is(.sidebar-modal-actions, .sidebar-modal-primary-actions)",
    )["flex-wrap"],
    "wrap",
  );
  const track = "body .editor #dayForm .day-source-badge-track";
  const pose = "body .editor #dayForm .day-source-badge-pose";
  const trail = "body .editor #dayForm .day-source-badge-trail";
  const travel = `${track}[data-motion="travel"] .day-source-badge-trail`;
  assert.equal(rules.get(pose + " > svg").transform, "rotate(12deg)");
  assert.doesNotMatch(css.toString(), /day-source-(?:badge|switch)-sway/);
  const sourceTrack =
    "body .editor #dayForm :is(.day-source-badge-track, .day-source-switch-track)";
  const sourceSwitch = "body .editor #dayForm .day-source-switch";
  assert.equal(rules.get(sourceTrack)["pointer-events"], "none");
  assert.equal(rules.get(sourceTrack)["grid-area"], "1 / 1");
  assert.match(
    rules.get(sourceSwitch).transition,
    /^opacity 180ms ease-out,\s*color var\(--ui-motion\) ease-out$/,
  );
  assert.equal(rules.get(sourceSwitch).width, "28px");
  assert.equal(rules.get(sourceSwitch + " > svg").width, "18px");
  assert.match(
    rules.get(sourceSwitch).color,
    /var\(--day-source-switch-color\) 58%,\s*var\(--ui-surface\)/,
  );
  assert.equal(
    rules.get(sourceSwitch + ":is(:hover, :focus-visible)").color,
    "var(--day-source-switch-color)",
  );
  assert.equal(
    rules.get(sourceSwitch)["--day-source-switch-fade-out"],
    "120ms",
  );
  const sourceSwitchExit = rules.get(sourceSwitch + '[aria-disabled="true"]');
  const sourceSwitchEntry = rules.get(sourceSwitch + ":not([hidden])");
  assert.equal(sourceSwitchEntry.opacity, "0");
  assert.equal(sourceSwitchExit.opacity, "0");
  assert.equal(sourceSwitchEntry.transform, undefined);
  assert.equal(sourceSwitchExit.transform, undefined);
  assert.equal(
    sourceSwitchExit["transition-duration"],
    "var(--day-source-switch-fade-out), var(--ui-motion)",
  );
  assert.equal(rules.get(sourceSwitch + " > svg").animation, undefined);
  assert.equal(rules.get(sourceSwitch + " > svg").transform, undefined);
  assert.equal(
    rules.get(track)["--day-source-travel-easing"],
    "cubic-bezier(0.45, 0, 0.55, 1)",
  );
  assert.equal(
    rules.get(track)["--day-source-progress"],
    "var(--day-source-target)",
  );
  assert.equal(
    rules.get(trail)["--day-source-trail-progress"],
    "var(--day-source-target)",
  );
  assert.equal(
    rules.get(pose)["--day-source-pose-progress"],
    "var(--day-source-progress)",
  );
  assert.equal(
    rules.get(trail)["--day-source-pose-progress"],
    "var(--day-source-trail-progress)",
  );
  const arc = rules
    .get(pose)
    .transform.match(
      /-50px \+ (\d+)px \* var\(--day-source-pose-progress\) \+ (\d+)px \*/,
    );
  assert(arc, "Badge uses a curved translation");
  assert(
    Number(arc[2]) > 0 && Number(arc[2]) < Number(arc[1]),
    "The arc's horizontal component stays monotonic",
  );
  assert.equal(rules.get(trail).visibility, "hidden");
  assert.equal(rules.get(trail).opacity, "0");
  assert.equal(rules.get(travel).visibility, "visible");
  const trailGap = rules
    .get(travel)
    ["--day-source-trail-gap"].replace(/\s+/g, " ");
  assert.match(
    trailGap,
    /max\( var\(--day-source-progress\) - var\(--day-source-trail-progress\), var\(--day-source-trail-progress\) - var\(--day-source-progress\) \)/,
  );
  assert.match(
    rules.get(travel).opacity,
    /min\(1, 8 \* var\(--day-source-trail-gap\)\)/,
  );
  assert.match(rules.get(travel).transition, /var\(--day-source-trail-delay\)/);
  assert.deepEqual(
    [1, 2, 3, 4].map((layer) => {
      const rule = rules.get(`${trail}[data-trail="${layer}"]`);
      return [
        rule["--day-source-trail-delay"],
        rule["--day-source-trail-opacity"],
      ];
    }),
    [
      ["20ms", "0.12"],
      ["40ms", "0.08"],
      ["60ms", "0.05"],
      ["var(--day-source-last-trail-delay)", "0.03"],
    ],
  );
  assert.equal(rules.get(track)["--day-source-last-trail-delay"], "80ms");
  css.walkDecls("visibility", (decl) => {
    if (
      decl.value === "visible" &&
      decl.parent.selector.includes(".day-source-badge-trail")
    )
      assert.equal(decl.parent.parent.type, "root");
  });
  assert.equal(rules.get("body .editor .day-imported-stage").display, "grid");
  assert.equal(rules.get("body .editor #dayForm")["padding-top"], "0");
  assert.equal(
    rules.get("body .editor :is(#dayForm, #batchForm) .day-manual-time-fields")[
      "grid-template-columns"
    ],
    "minmax(0, 1fr) max-content",
  );
  assert.equal(rules.get("body .editor .day-time-separator").width, "18px");
  assert.equal(rules.get("body .editor .day-time-separator").height, "18px");
  assert.equal(
    rules.get("body .editor .day-data-title .day-data-icon").width,
    "20px",
  );
  assert.equal(
    rules.get("body .editor :is(#dayForm, #batchForm) .day-data-title")[
      "align-items"
    ],
    "baseline",
  );
  assert.equal(
    rules.get(
      'body .editor .ant-btn.nextday-toggle:not([aria-pressed="true"]):not(:hover):not(:active)',
    ).background,
    "transparent",
  );
  const importedClocks = rules.get("body .editor .day-imported-clocks");
  assert.equal(importedClocks.display, "grid");
  assert.equal(
    importedClocks["grid-template-columns"],
    "max-content 16px max-content",
  );
  const importedStatus = "body .editor .day-imported-status";
  const statusItem = importedStatus + " > .day-imported-status-item";
  const exitingStatus = rules.get(statusItem + '[aria-hidden="true"]');
  assert.equal(rules.get(importedStatus).display, "grid");
  assert.equal(rules.get(importedStatus)["align-self"], "stretch");
  assert.equal(
    rules.get(importedStatus)["--day-imported-status-fade"],
    "120ms",
  );
  assert.equal(rules.get(statusItem)["grid-area"], "1 / 1");
  assert.equal(rules.get(statusItem)["justify-self"], "start");
  assert.match(
    rules.get(statusItem).transition,
    /opacity var\(--day-imported-status-fade\) ease,\s*visibility 0s linear/,
  );
  assert.equal(
    rules.get(statusItem)["transition-delay"],
    "var(--day-imported-status-fade)",
    "Incoming status waits for the outgoing fade",
  );
  assert.equal(exitingStatus.opacity, "0");
  assert.equal(exitingStatus.visibility, "hidden");
  assert.equal(exitingStatus["pointer-events"], "none");
  assert.equal(
    exitingStatus["transition-delay"],
    "0s, var(--day-imported-status-fade)",
  );
  const sourceButtonStyle = rules.get(
    "body .editor .day-imported-source-button.ant-btn",
  );
  assert.equal(sourceButtonStyle["--icon-size-button"], "18px");
  assert.equal(sourceButtonStyle["align-self"], "end");
  assert.equal(sourceButtonStyle.width, "18px");
  assert.equal(sourceButtonStyle.height, "18px");
  assert.equal(sourceButtonStyle["margin-block-end"], "4px");
  assert.equal(sourceButtonStyle["--ant-btn-bg-color-hover"], "transparent");
  assert.equal(sourceButtonStyle["--ant-btn-bg-color-active"], "transparent");
  assert.equal(
    sourceButtonStyle["--ant-btn-text-color-hover"],
    "var(--ui-accent, var(--accent))",
  );
  assert.equal(
    sourceButtonStyle["--ant-btn-text-color-active"],
    "var(--ant-btn-text-color)",
  );
  assert.equal(
    rules.get("body .editor .day-imported-source-button.ant-btn:hover")[
      "--ant-btn-text-color-active"
    ],
    "var(--ant-btn-text-color-hover)",
  );
  assert.equal(
    rules.get(
      "body .editor .day-imported-source-button.ant-btn:not(:hover, :focus-visible)",
    )["--ant-btn-text-color"],
    "var(--muted)",
  );
  assert.equal(
    rules.get("body .editor .day-imported-range")["align-items"],
    "baseline",
  );
  assert.equal(
    rules.get('body .editor #dayImportedNext[aria-hidden="true"]').visibility,
    "hidden",
  );
  assert.equal(
    rules.get("body .editor :is(#dayForm, #batchForm) .manual-time-reset")[
      "--icon-size-button"
    ],
    "16px",
  );
  assert.equal(
    rules.get("body .editor #dayForm #dayDefaultActions")[
      "--day-action-columns"
    ],
    "repeat(2, minmax(0, 1fr))",
  );
  const templates = rules.get(
    "body .editor .time-template-area .time-template-list",
  );
  assert.equal(templates.display, "grid");
  assert.equal(templates["grid-template-columns"], "repeat(3, minmax(0, 1fr))");
  assert.equal(
    rules.get("body .editor .time-template-area .time-template-chip").width,
    "100%",
  );
  function verifyTemplateButtonStyles(css) {
    const normalize = (selector) => selector.replace(/\s+/g, "");
    function rule(selector) {
      let match;
      css.walkRules((candidate) => {
        if (normalize(candidate.selector) === normalize(selector))
          match = candidate;
      });
      assert(match, `Missing template button rule: ${selector}`);
      return match;
    }
    const value = (rule, prop) =>
      rule.nodes.find((node) => node.type === "decl" && node.prop === prop)
        ?.value;
    const header = rule("body .editor .template-header-actions");
    assert.equal(value(header, "--template-header-button-size"), "28px");
    assert.equal(value(header, "gap"), "4px");
    const headerButton = rule("body .editor .template-header-actions .ant-btn");
    for (const prop of ["width", "min-width", "height"])
      assert.equal(
        value(headerButton, prop),
        "var(--template-header-button-size)",
      );
    const fill = rule(
      "body .editor .time-template-chip > .template-fill.ant-btn",
    );
    assert.equal(value(fill, "width"), "100%");
    assert.equal(value(fill, "padding-inline"), "4px");
    const quiet = rule(
      "body .editor :is(#timeTemplateList, #batchTimeTemplateList)[data-editing] .template-fill:not(:hover, :focus-visible)",
    );
    assert.equal(value(quiet, "--ant-btn-text-color"), "var(--muted)");
    assert.match(value(quiet, "border-color"), /var\(--muted\)/);
    assert.deepEqual(
      quiet.nodes.map(({ prop }) => prop),
      ["--ant-btn-text-color", "border-color"],
    );
    const highlighted = rule(
      "body .editor :is(#timeTemplateList, #batchTimeTemplateList)[data-editing] .template-fill:is(:hover, :focus-visible)",
    );
    for (const prop of ["color", "border-color"])
      assert.match(value(highlighted, prop), /^(?:#000|black)$/);
  }
  verifyTemplateButtonStyles(css);
  assert(
    !rules.has("body .editor .day-imported-data.is-empty .day-imported-clocks"),
    "Empty clocks remain visible",
  );
  assert.equal(
    rules.get(
      "body .editor .day-imported-clock.is-placeholder, body .editor .day-imported-clock.is-placeholder + .day-imported-separator",
    ).color,
    "var(--clock-placeholder)",
  );
  const separator = rules.get(
    "body .editor .day-imported-clock .summary-number-clock-separator",
  );
  assert.equal(separator.top, "-1px");
  assert.equal(separator["margin-inline"], "1px");
  const noData = rules.get("body .editor .day-imported-no-data");
  assert.equal(noData["font-size"], "18px");
  assert.equal(noData.color, "var(--clock-placeholder)");
  assert.equal(noData["line-height"], "1.3");
  assert.equal(noData["font-weight"], "700");
  const steadyClock = rules.get(
    "body .editor .day-imported-clock .summary-number-track",
  );
  assert.equal(steadyClock["will-change"], "transform");
  for (const name of ["day-import-clock-up", "day-import-clock-down"]) {
    let terminal;
    css.walkAtRules("keyframes", (keyframes) => {
      if (keyframes.params !== name) return;
      keyframes.walkRules("to", (rule) =>
        rule.walkDecls("transform", (decl) => {
          terminal = decl.value;
        }),
      );
    });
    assert.equal(
      terminal,
      steadyClock.transform,
      "Import clock terminal and resting states keep the same compositor transform",
    );
  }
  for (const key of [
    "manualSource: D.records.manualSource",
    "editedDay: D.records.editedDay",
  ])
    assert(read("assets/js/app.js").includes(key), "App wires " + key);
  if (published) {
    for (const marker of [
      "dayImportedStart",
      "dayImportedEnd",
      "dayImportedNoData",
      "sourceOpen",
      "daySourceSwitch",
      "retainCompleted",
      "manualOnly",
    ])
      assert(
        read(editorFile).includes(marker),
        "Published runtime contains " + marker,
      );
    const builtFiles = (directory) =>
      fs
        .readdirSync(directory, { withFileTypes: true })
        .flatMap((entry) =>
          entry.isDirectory()
            ? builtFiles(path.join(directory, entry.name))
            : [path.join(directory, entry.name)],
        );
    const built = builtFiles(path.join(root, "_site/workspace"))
      .filter((file) => /\.(js|css)$/.test(file))
      .map((file) => fs.readFileSync(file, "utf8"))
      .join("\n");
    const localWorkspaceStyles = read(
      "_site/assets/js/ui/workspace-file.min.css",
    );
    for (const output of [
      readWorkspaceCss(path.join(root, "_site/workspace")),
      localWorkspaceStyles,
    ])
      verifyTemplateButtonStyles(postcss.parse(output));
    for (const output of [built, localWorkspaceStyles]) {
      assert.match(
        output,
        /\.sidebar-modal-zoom-leave-active\s*\{[^}]*animation:\s*sidebar-modal-collapse/,
      );
      assert.match(
        output,
        /\.sidebar-modal-mask-leave-active\s*\{[^}]*animation:\s*sidebar-modal-fade-out/,
      );
      assert.doesNotMatch(output, /batch-cutoff-display/);
    }
    assert.match(
      read("_site/assets/css/batch-view.css"),
      /#batchOvertimeFields\s+\.time-input\s*\{[^}]*--time-height:\s*var\(--input-height\)/,
    );
    const fileWorkspaceEntry = read(
      "_site/assets/js/ui/workspace-file.min.js",
    ).match(
      /loadFileWorkspace = \(\) => WorkTimeApp\.ui\.fileChunks\.load\("([a-f0-9]{16})"\)/,
    )?.[1];
    assert(fileWorkspaceEntry, "Published local workspace entry exists");
    for (const output of [
      built,
      read(`_site/assets/js/ui/file-chunks/${fileWorkspaceEntry}.js`),
    ]) {
      assert.match(output, /transitionName:\s*"sidebar-modal-zoom"/);
      assert.match(output, /maskTransitionName:\s*"sidebar-modal-mask"/);
      for (const id of ["timeTemplateDialog", "clearMonthManualDialog"])
        assert(output.includes(id), "Published workspace contains " + id);
      assert.match(output, /"batchEditTimeTemplates"/);
      assert.match(output, /"editTimeTemplates"/);
      assert.doesNotMatch(output, /data-(?:batch-)?template-edit/);
      assert.match(output, /id:\s*"batchFillStart",\s*placeholder:\s*"00:00"/);
      assert.doesNotMatch(output, /batchCutoffDate/);
    }
    assert(
      built.includes("dayImportedTitle") && built.includes("dayManualTitle"),
    );
    assert.match(built, /"batchResetTime"/);
    assert.match(built, /"clearManual"/);
    assert.match(
      built,
      /\.manual-time-reset\s*\{[^}]*--icon-size-button:\s*16px/,
    );
    assert.match(built, /id:\s*"clearMonthManual"[^}]*danger:\s*!0/);
    assert.match(
      built,
      /#dayDefaultActions\s+#clearMonthManual\s*\{[^}]*grid-area:\s*1\s*\/\s*2/,
    );
    assert(
      built.includes("day-imported-stage") &&
        built.includes("summary-number-clock-separator"),
    );
    assert.match(
      built,
      /id:\s*"sourceOpen",\s*type:\s*"text",\s*size:\s*"small"/,
    );
    assert.match(
      built,
      /\.day-imported-source-button\.ant-btn\s*\{[^}]*--icon-size-button:\s*18px[^}]*--ant-btn-bg-color-hover:\s*transparent[^}]*--ant-btn-bg-color-active:\s*transparent[^}]*align-self:\s*end[^}]*width:\s*18px[^}]*margin-block-end:\s*4px/,
    );
    assert.match(
      built,
      /\.day-imported-source-button\.ant-btn\s*\{[^}]*--ant-btn-text-color-hover:\s*var\(--ui-accent,\s*var\(--accent\)\)[^}]*--ant-btn-text-color-active:\s*var\(--ant-btn-text-color\)/,
    );
    assert.match(
      built,
      /\.day-imported-source-button\.ant-btn:hover\s*\{[^}]*--ant-btn-text-color-active:\s*var\(--ant-btn-text-color-hover\)/,
    );
    assert.match(
      built,
      /\.day-imported-source-button\.ant-btn:not\(:hover,\s*:focus-visible\)\s*\{[^}]*--ant-btn-text-color:\s*var\(--muted\)/,
    );
    assert.match(
      built,
      /\.day-imported-range\s*\{[^}]*align-items:\s*baseline/,
    );
    assert(
      /\.day-imported-clocks\s*\{[^}]*grid-template-columns:\s*max-content 16px max-content/.test(
        built,
      ) &&
        /\.day-imported-status\s*>\s*\.day-imported-status-item\s*\{[^}]*grid-area:\s*1\s*\/\s*1[^}]*transition-delay:\s*var\(--day-imported-status-fade\)/.test(
          built,
        ),
      "Published row reserves the same status slot and waits for exit before entry",
    );
    assert.match(built, /data-trail/);
    assert.match(built, /@property\s+--day-source-trail-progress/);
    assert.match(built, /daySourceSwitch/);
    assert.match(built, /"#icon-refresh"/);
    assert(
      /\.day-source-switch\s*\{[^}]*transition:\s*opacity (?:180ms|0?\.18s) ease-out,\s*color var\(--ui-motion\) ease-out/.test(
        built,
      ),
      "Published button fades in without a transform transition",
    );
    assert(
      /@starting-style\s*\{[^{}]*\.day-source-switch:not\(\[hidden\]\)\s*\{[^}]*opacity:\s*0/.test(
        built,
      ) &&
        /\.day-source-switch\[aria-disabled="?true"?\]\s*\{[^}]*opacity:\s*0/.test(
          built,
        ),
      "Published button fades on entry and exit",
    );
    assert(
      /\.day-source-switch\s*\{[^}]*--day-source-switch-fade-out:\s*(?:120ms|0?\.12s)[^}]*width:\s*28px/.test(
        built,
      ) && /\.day-source-switch\s*>\s*svg\s*\{[^}]*width:\s*18px/.test(built),
      "Published button uses the 18px glyph and 120ms fade-out",
    );
    assert.doesNotMatch(
      built,
      /day-source-(?:(?:badge|switch)-sway|switch-hidden-transform)/,
    );
    assert.match(built, /--day-source-last-trail-delay:\s*(?:80ms|0?\.08s)/);
    assert.match(
      built,
      /--day-source-travel-easing:\s*cubic-bezier\(0?\.45,\s*0,\s*0?\.55,\s*1\)/,
    );
    assert.match(read("_site/index.html"), /<symbol id="icon-refresh"/);
    assert(
      built.includes("batchSubmitContinue") && built.includes("batchSave"),
      "Published workspace includes both submission actions",
    );
    const locales = vm.createContext({ WorkTimeApp: { data: {} } });
    for (const language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
      vm.runInContext(
        read(`_site/assets/js/locales/runtime/${language}.js`),
        locales,
      );
      for (const key of [
        "importedData",
        "manualData",
        "noImportedData",
        "noData",
      ])
        assert.equal(
          typeof locales.WorkTimeApp.data.locales[language]["editor." + key],
          "string",
        );
      for (const key of [
        "fillStart",
        "submitContinue",
        "submitExit",
        "saveFailed",
      ])
        assert.equal(
          typeof locales.WorkTimeApp.data.locales[language]["batch." + key],
          "string",
          "Published submission translation: " + language + "/" + key,
        );
    }
  }
  await verifySourceSwitch();
  await verifyBadgePulse();
  controller.dispose();
  numeric.dispose();
  console.log(
    "Editor data sections verified: independent sources, badge pulses, saves, clearing, templates, navigation, calculations and layout without a browser.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
