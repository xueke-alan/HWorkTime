"use strict";
// Run the real year renderer in Node; DOM painting is deliberately excluded.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { performance } = require("node:perf_hooks");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const runtimeFactories = {
  "assets/js/ui/calendar.js": ["view", "createCalendar"],
  "assets/js/ui/presentation.js": ["core", "createDayPresentation"],
};
function read(file) {
  if (!published) return fs.readFileSync(path.join(root, file), "utf8");
  const runtime = runtimeFactories[file];
  if (!runtime) return fs.readFileSync(path.join(root, "_site", file), "utf8");
  const [bundle, name] = runtime;
  const source = fs.readFileSync(
    path.join(root, `_site/assets/js/ui/${bundle}-runtime.min.js`),
    "utf8",
  );
  const ast = require("acorn").parse(source, { ecmaVersion: "latest" });
  let factory;
  function visit(node) {
    if (!node || typeof node !== "object" || factory) return;
    if (
      node.type === "AssignmentExpression" &&
      node.left.type === "MemberExpression" &&
      node.left.property.name === name
    ) {
      factory = node;
      return;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(ast);
  assert.ok(factory, `Published ${name} is missing`);
  return source.slice(factory.start, factory.end) + ";";
}
let drawnMonths;
let monthWrites = 0,
  lastMonthMarkup = "",
  lastContentMotion = null,
  drawingCalls = 0,
  metricWrites = 0,
  legendWrites = 0;
let buildingYear = false;
let reconcileMonthFixture;
let testNow = new Date("2026-11-28T08:00:00+08:00");
let waitingDate = null;
const monthTimers = new Map();
let dataBuilds = 0,
  drawingWrites = 0,
  snapshot = null,
  revision = 0;
let drawingInserted = false;
const layoutRead = () => {
  assert.ok(
    !drawingInserted,
    "Year DOM insertion must not be followed by forced geometry reads",
  );
};
const elements = new Map();
function element(id) {
  if (elements.has(id)) return elements.get(id);
  const children = new Map();
  const attributes = new Map();
  const classes = new Set(id === "batchBar" ? ["hidden"] : []);
  const node = {
    id,
    dataset: {},
    textContent: "",
    innerHTML: "",
    get scrollWidth() {
      layoutRead();
      return 24;
    },
    style: {
      setProperty(name, value) {
        this[name] = value;
        if (id.startsWith("yearLegend")) legendWrites++;
      },
      removeProperty(name) {
        delete this[name];
      },
    },
    classList: {
      toggle(name, value) {
        if (value) classes.add(name);
        else classes.delete(name);
      },
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    setAttribute: (name, value) => attributes.set(name, String(value)),
    removeAttribute: (name) => attributes.delete(name),
    getAttribute: (name) => attributes.get(name) ?? null,
    addEventListener() {},
    remove() {},
    contains: () => false,
    getBoundingClientRect: () => {
      layoutRead();
      return { width: 24 };
    },
    querySelector(selector) {
      if (!children.has(selector))
        children.set(selector, element(id + " " + selector));
      return children.get(selector);
    },
    querySelectorAll: () => [],
  };
  elements.set(id, node);
  node.parentElement = node;
  return node;
}
const events = new Map();
const document = {
  body: element("body"),
  querySelector: element,
  addEventListener: (name, listener) => events.set(name, listener),
  removeEventListener: (name) => events.delete(name),
  hidden: false,
};
const idle = new Map(),
  frames = new Map();
let taskId = 0;
function enqueue(queue, fn) {
  queue.set(++taskId, fn);
  return taskId;
}
function runOne(queue, argument) {
  const [id, fn] = queue.entries().next().value;
  queue.delete(id);
  fn(argument);
}
const window = {
  addEventListener() {},
  removeEventListener() {},
  setTimeout(fn, delay) {
    const id = ++taskId;
    monthTimers.set(id, { fn, delay });
    return id;
  },
  clearTimeout(id) {
    monthTimers.delete(id);
  },
  setInterval: () => 1,
  clearInterval() {},
  requestIdleCallback: (fn) => enqueue(idle, fn),
  cancelIdleCallback: (id) => idle.delete(id),
  requestAnimationFrame: (fn) => enqueue(frames, fn),
  cancelAnimationFrame: (id) => frames.delete(id),
};
const app = {
  data: {},
  domain: {},
  services: { dateInfo: {} },
  i18n: {
    language: "zh-CN",
    locale: "zh-CN",
    config: { cjk: true },
    t: (key) => key,
    message: (text) => text,
    number: (value) => String(value),
    month: (value) => value,
    monthName: (value) => value,
    duration: (value) => String(value / 60),
  },
  ui: {
    workspaceViews: { oaActions: {} },
    animationCompat: {
      preference: () => ({ matches: false, addEventListener() {} }),
    },
    renderYearMonth() {},
    motion: { setToggleIcon() {}, play() {}, refreshEditorTitle() {} },
    renderYearCalendar(value, month) {
      drawingCalls++;
      if (snapshot !== value) drawingWrites++;
      snapshot = value;
      drawnMonths = value.months;
      assert.equal(month, view.month);
      drawingInserted = true;
    },
    createCalendarRenderer: () => ({
      updateSchedulePreview() {},
      finishBatchFades() {},
      updateMonthSelection(from, to) {
        return from?.startsWith(view.month) && to?.startsWith(view.month);
      },
      updateCalendar(html, options) {
        lastMonthMarkup = html;
        lastContentMotion = options?.animateContent;
        monthWrites++;
        reconcileMonthFixture?.();
      },
      updateText: (node, text) => {
        node.textContent = text;
      },
    }),
  },
};
const realm = vm.createContext({
  WorkTimeApp: app,
  document,
  window,
  getComputedStyle: () => {
    layoutRead();
    return { columnGap: "0" };
  },
});
for (const file of [
  "assets/data/calendars.js",
  "assets/data/major-festivals.js",
  "assets/data/struggle-days.js",
  "assets/data/lunar-months.js",
  "assets/js/date-info.js",
  ...[
    "time",
    "state",
    "calendar",
    "records",
    "observations",
    "schedule",
    "batch",
    "statistics",
  ].map((name) => "assets/js/domain/" + name + ".js"),
  "assets/js/ui/calendar-lunar.js",
  "assets/js/year-view.js",
  "assets/js/ui/year-renderer.js",
  "assets/js/ui/calendar.js",
])
  vm.runInContext(read(file), realm);
let state = app.domain.state.defaultState();
state.days = new Proxy(state.days, {
  ownKeys(target) {
    assert.equal(
      buildingYear,
      false,
      "One year must not enumerate the entire archive",
    );
    return Reflect.ownKeys(target);
  },
});
let view = {
  today: "2026-11-28",
  month: "2026-11",
  selected: "2026-11-28",
  viewYear: 2026,
  yearMode: false,
  yearViewMode: "heatmap",
  batchMode: false,
  batchDays: new Set(),
};
const year = {
  ...app.ui.year,
  calendarMonths(...args) {
    dataBuilds++;
    buildingYear = true;
    try {
      return app.ui.year.calendarMonths(...args);
    } finally {
      buildingYear = false;
    }
  },
};
const metricKeys = [
  "average",
  "totalOvertime",
  "workOvertime",
  "dailyHours",
  "total",
  "attendance",
  "leaveDays",
  "leaveHours",
  "restOvertimeDays",
  "holidayOvertimeDays",
];
const paints = new Map();
element("yearAnalysisCards").querySelectorAll = () =>
  metricKeys.map((key) => {
    const row = element(key);
    row.dataset.yearMetric = key;
    return row;
  });
const calendarOptions = {
  core: {
    ...app.domain.time,
    ...app.domain.calendar,
    ...app.domain.records,
    ...app.domain.schedule,
    ...app.domain.statistics,
    ...app.domain.batch,
    payday: () => ({
      date: "",
      scheduled: "",
      shiftedDays: 0,
      calendarKnown: true,
    }),
    pendingWorkdays: () => 0,
  },
  element,
  document,
  window,
  year,
  escape: String,
  getState: () => state,
  getRevision: () => revision,
  getView: () => view,
  now: () => testNow,
  getRange: () => app.domain.time.monthBounds(view.month),
  closeLeavePanel() {},
  renderTimeAnomalyNotice() {},
  renderAnalysis() {},
  stateLabel: (_, __, date) => (date === waitingDate ? "waiting" : "empty"),
  isFullLeave: () => false,
  visibleStatus: () => "",
  statusTag: () => "",
  tag: () => "",
  numbers: {
    set(node, value, options) {
      if (node.id !== "yearWatermark") metricWrites++;
      paints.set(node.id.split(" ")[0], { value, options });
    },
  },
  updateNotificationEmptyState() {},
};
app.ui.hourMinuteParts ??= (minutes) => ({ text: String(minutes) });
const calendar = app.ui.createCalendar(calendarOptions);
// The default month renders before an annual renderer exists.
const importTimingBoundaries = [];
function startTiming(phase) {
  importTimingBoundaries.push([phase, "start", monthWrites, dataBuilds]);
  return () => {
    importTimingBoundaries.push([phase, "end", monthWrites, dataBuilds]);
  };
}
calendar.renderCalendar(false, { startTiming });
assert.equal(snapshot, null);
assert.equal(dataBuilds, 0);
calendar.enableYear();
calendar.prepareYearEntry(startTiming);
assert.deepEqual(importTimingBoundaries, [
  ["monthData", "start", 0, 0],
  ["monthData", "end", 0, 0],
  ["dateCellsAndMotion", "start", 0, 0],
  ["dateCellsAndMotion", "end", 1, 0],
  ["yearPreparation", "start", 1, 0],
  ["yearPreparation", "end", 1, 1],
]);
const initial = snapshot;
assert.equal(dataBuilds, 1);
assert.equal(drawnMonths.length, 12);
assert.equal(drawnMonths.flatMap((m) => m.days).length, 365);
assert.equal(paints.get("yearWatermark").value, "2026");
assert.equal(paints.get("yearWatermark").options.animateInitial, false);
assert.equal(paints.get("yearWatermark").options.motion, false);
assert.equal(
  idle.size + frames.size,
  0,
  "First entry does not depend on idle/hover",
);
assert.equal(
  paints.get("average").options.motion,
  false,
  "Hidden numbers do not animate",
);
const initialDrawingCalls = drawingCalls;
const initialMetricWrites = metricWrites;
const preparedMonthWrites = monthWrites;
view.selected = "2026-11-16";
calendar.renderCalendar(false, {
  surfaceOnly: true,
  retainMonthSelection: true,
});
assert.equal(
  calendar.renderAttendanceView(),
  true,
  "Selection-only path retains the cached month",
);
assert.equal(monthWrites, preparedMonthWrites);
assert.equal(drawingCalls, initialDrawingCalls);
view.selected = "2026-11-28";
calendar.renderCalendar(false, {
  surfaceOnly: true,
  retainMonthSelection: true,
});
view.yearMode = true;
assert.equal(calendar.renderAttendanceView(), true);
assert.equal(element("yearPage").hidden, false);
assert.equal(element("monthPage").hidden, false);
assert.equal(element("monthPage").dataset.active, "false");
assert.equal(element("yearPage").dataset.active, "true");
assert.equal(element("calendar").classList.contains("hidden"), false);
assert.equal(
  element("monthTitle").getAttribute("aria-controls"),
  "yearCalendar",
);
for (let i = 0; i < 100; i++) {
  view.yearMode = false;
  assert.equal(calendar.renderAttendanceView(), true);
  assert.equal(element("yearPage").hidden, false);
  assert.equal(element("yearPage").dataset.active, "false");
  assert.equal(element("monthPage").dataset.active, "true");
  assert.equal(element("calendar").classList.contains("hidden"), false);
  view.yearMode = true;
  assert.equal(calendar.renderAttendanceView(), true);
}
assert.equal(
  monthWrites,
  1,
  "100 returns retain the original monthly DOM without regenerating markup",
);
assert.equal(
  drawingCalls,
  initialDrawingCalls,
  "Prepared switches do not invoke the annual React renderer",
);
assert.equal(
  metricWrites,
  initialMetricWrites,
  "Prepared switches do not repaint the annual report",
);
function render() {
  drawingInserted = false;
  const start = performance.now();
  calendar.renderYear();
  return performance.now() - start;
}
const first = render();
const warm = Array.from({ length: 100 }, render).sort((a, b) => a - b);
assert.equal(snapshot, initial);
assert.equal(dataBuilds, 1);
assert.equal(drawingWrites, 1);
for (const key of ["average", "dailyHours"]) {
  assert.equal(paints.get(key).value, 0);
  assert.equal(paints.get(key).options.decimals, 2);
  assert.equal(paints.get(key).options.unit, "h");
}
view.month = "2026-10";
render();
assert.equal(snapshot, initial, "Selecting a month retains annual data");
for (const mode of ["calendar", "heatmap", "calendar", "heatmap"]) {
  view.yearViewMode = mode;
  events.get("worktime:yearviewchange")();
}
assert.equal(dataBuilds, 1);
assert.equal(frames.size + idle.size, 0);
// In-place edits, replacement state, language, date and leap year invalidate.
state.days["2026-11-02"] = {
  actual: { start: "08:00", end: "20:00", nextDay: false },
};
revision++;
assert.equal(
  calendar.renderAttendanceView(),
  false,
  "Changed data must refresh before a fast surface switch",
);
render();
assert.equal(dataBuilds, 2);
assert.ok(paints.get("average").value > 0);
state = { ...state, settings: { ...state.settings, standardMinutes: 420 } };
render();
assert.equal(dataBuilds, 3);
view.today = "2026-11-29";
render();
assert.equal(dataBuilds, 4);
app.i18n.language = "zh-TW";
render();
assert.equal(dataBuilds, 5);
view.viewYear = 2028;
render();
assert.equal(dataBuilds, 6);
assert.equal(drawnMonths.flatMap((m) => m.days).length, 366);
assert.equal(paints.get("yearWatermark").value, "2028");
assert.equal(paints.get("yearWatermark").options.motion, false);
view.yearViewMode = "calendar";
view.viewYear = 2026;
render();
assert.equal(dataBuilds, 6, "An unchanged cached year is reused");
assert.equal(paints.get("yearWatermark").value, "2026");
assert.equal(paints.get("yearWatermark").options.motion, true);
revision++;
render();
assert.equal(dataBuilds, 7);
// Background neighbors compute one year per idle slice, with cancellation.
calendar.prepareNeighboringYears(-1);
const beforeWarm = dataBuilds;
runOne(idle, { timeRemaining: () => 1 });
assert.equal(dataBuilds, beforeWarm);
runOne(idle, { timeRemaining: () => 30 });
assert.equal(dataBuilds, beforeWarm + 1);
view.yearMode = false;
while (idle.size) runOne(idle, { timeRemaining: () => 30 });
assert.equal(dataBuilds, beforeWarm + 1);
view.month = "1900-01";
drawingInserted = false;
calendar.prepareYearEntry();
assert.equal(snapshot.year, 1900);
assert.equal(frames.size + idle.size, 0);
const visited = new Set();
let lunarReads = 0;
const lookupLunar = (date) => {
  lunarReads++;
  return app.services.dateInfo.calendarLunar(date);
};
for (const yr of [2026, 2027, 2028, 2029, 2030, 2028, 2027]) {
  const previous = lunarReads;
  const months = app.ui.year.calendarMonths(state, yr, view.today, lookupLunar);
  const count = months.reduce((sum, m) => sum + m.days.length, 0);
  assert.equal(lunarReads - previous, visited.has(yr) ? 0 : count);
  visited.add(yr);
}
assert.ok(initial.months.some((m) => m.days.some((d) => d.badge === "work")));
assert.ok(initial.months.some((m) => m.days.some((d) => d.badge === "rest")));
assert.ok(initial.months.every((m) => m.days.every((d) => d.lunar)));
// Retaining a monthly page must not retain an expired "waiting for clock-out"
// status, and a future update must be rescheduled when returning to that page.
state = app.domain.state.defaultState();
revision++;
view.month = "2026-11";
view.today = view.selected = waitingDate = "2026-11-28";
view.viewYear = 2026;
view.yearMode = false;
calendar.renderCalendar();
assert.equal(monthTimers.size, 1);
const beforeReturn = monthWrites;
view.yearMode = true;
calendar.renderCalendar();
assert.equal(
  monthTimers.size,
  0,
  "Hidden monthly pages do not run clock-out timers",
);
view.yearMode = false;
calendar.renderCalendar();
assert.equal(monthWrites, beforeReturn);
assert.equal(
  monthTimers.size,
  1,
  "Returning resumes the pending clock-out update",
);
view.yearMode = true;
calendar.renderCalendar();
testNow = new Date("2026-11-29T00:00:00+08:00");
view.yearMode = false;
calendar.renderCalendar();
assert.equal(
  monthWrites,
  beforeReturn + 1,
  "Expired monthly status is rebuilt on return",
);
const outgoingSnapshot = snapshot;
element("yearPage").classList.add("is-attendance-outgoing");
revision++;
calendar.prepareYearEntry();
assert.equal(
  snapshot,
  outgoingSnapshot,
  "An outgoing year keeps its original drawing during overlap",
);
element("yearPage").classList.remove("is-attendance-outgoing");
calendar.prepareYearEntry();
assert.notEqual(
  snapshot,
  outgoingSnapshot,
  "Hidden annual data refreshes once the transition finishes",
);
drawingInserted = false;
view.yearMode = true;
view.viewYear = 2027;
view.month = "2027-11";
const beforeDeferredLegend = legendWrites;
const updateReport = calendar.renderYearNavigation({ deferDetails: true });
assert.ok(
  legendWrites > beforeDeferredLegend,
  "Year legend updates with footer text at the concealed data handoff",
);
assert.ok(element("calendarFoot").textContent.includes("2027"));
const enteredLegendWrites = legendWrites;
updateReport();
assert.equal(
  legendWrites,
  enteredLegendWrites,
  "Cell animation completion updates only the sidebar, never the visible footer legend",
);
// The sidebar can retain 2027 while a queued 2028 -> 2027 pair completes.
// Its report cache must not suppress the legend's return to the previous year.
for (const year of [2028, 2027]) {
  view.viewYear = year;
  view.month = year + "-11";
  drawingInserted = false;
  const before = legendWrites;
  calendar.renderYearNavigation({ deferDetails: true });
  assert.ok(
    legendWrites > before,
    "Each committed queued year restores its own scale before entry: " + year,
  );
  assert.ok(element("calendarFoot").textContent.includes(String(year)));
}
// Run the actual footer writer behind the page controller's hold boundary.
// Keep its outgoing text, legend visibility and scale until the exit completes.
view.yearMode = false;
drawingInserted = false;
calendar.renderCalendar();
const monthFooter = element("calendarFoot").textContent;
const hiddenLegendWrites = legendWrites;
const releaseYearFooter = calendar.holdAttendanceFooter();
view.yearMode = true;
view.viewYear = 2030;
view.month = "2030-11";
drawingInserted = false;
calendar.renderCalendar();
assert.equal(element("calendarFoot").textContent, monthFooter);
assert.equal(element("yearLegend").classList.contains("hidden"), true);
assert.equal(legendWrites, hiddenLegendWrites);
releaseYearFooter();
assert.ok(element("calendarFoot").textContent.includes("2030"));
assert.equal(element("yearLegend").classList.contains("hidden"), false);
assert.ok(legendWrites > hiddenLegendWrites);
const releasedLegendWrites = legendWrites;
releaseYearFooter();
assert.equal(
  legendWrites,
  releasedLegendWrites,
  "Footer handoff is idempotent",
);

const yearFooter = element("calendarFoot").textContent;
const releaseMonthFooter = calendar.holdAttendanceFooter();
view.yearMode = false;
drawingInserted = false;
calendar.renderCalendar();
assert.equal(element("calendarFoot").textContent, yearFooter);
assert.equal(element("yearLegend").classList.contains("hidden"), false);
releaseMonthFooter();
const coldMonthFooter = element("calendarFoot").textContent;
assert.equal(
  lastContentMotion,
  true,
  "Ordinary month updates retain content motion",
);
assert.notEqual(coldMonthFooter, yearFooter);
assert.equal(element("yearLegend").classList.contains("hidden"), true);
view.yearMode = true;
drawingInserted = false;
calendar.renderCalendar();
view.yearMode = false;
assert.equal(calendar.renderAttendanceView(), true);
assert.equal(
  element("calendarFoot").textContent,
  coldMonthFooter,
  "A month first built during a held exit caches its own text, not the outgoing year text",
);
view.yearMode = false;
for (const preview of [{ schedule: null, start: null, end: null }, null]) {
  view.schedulePreview = preview;
  calendar.renderSchedulePreview(false);
  for (const id of ["prevMonth", "nextMonth", "todayButton"])
    assert.equal(element(id).disabled, Boolean(preview), id);
  assert.equal(
    element("monthTitle").getAttribute("aria-disabled"),
    String(Boolean(preview)),
  );
  assert.equal(element("monthTitle").tabIndex, preview ? -1 : 0);
}
view.analysisMode = true;
calendar.renderCalendar();
assert.equal(element("monthTitle").getAttribute("aria-disabled"), "false");
assert.equal(element("monthTitle").tabIndex, 0);
assert.equal(element("monthTitle").getAttribute("aria-pressed"), "false");
assert.equal(
  element("monthTitle").getAttribute("aria-label"),
  "copy.d298e51191",
  "Analysis exposes the year-view action to keyboard and assistive technology",
);
assert.equal(element("monthTitle").dataset.actionHint, "calendarHint.yearView");
view.batchMode = true;
calendar.renderCalendar();
assert.equal(element("monthTitle").getAttribute("aria-disabled"), "true");
assert.equal(element("monthTitle").tabIndex, -1);
view.analysisMode = false;
view.batchDraft = { canSubmit: false };
calendar.renderCalendar();
assert.equal(
  lastContentMotion,
  false,
  "Batch previews skip expensive per-field snapshots",
);
assert.equal(element("batchSave").disabled, true);
assert.equal(element("batchSubmitContinue").disabled, true);
assert.equal(element("batchSelectionCount").textContent, "batch.selected");
view.batchDraft = { canSubmit: true };
calendar.renderCalendar();
assert.equal(element("batchSave").disabled, false);
assert.equal(element("batchSubmitContinue").disabled, false);
view.batchSaving = true;
calendar.renderCalendar();
for (const id of ["batchSave", "batchSubmitContinue", "batchToggle"])
  assert.equal(element(id).disabled, true, "Saving locks batch action " + id);
view.batchSaving = false;
view.month = "2026-11";
view.today = "2026-11-05";
state = {
  ...state,
  days: {
    ...state.days,
    "2026-11-02": { estimate: { start: "08:00", end: "17:30" } },
    "2026-11-03": { draft: { start: "08:00", end: "" } },
    "2026-11-09": { estimate: { start: "08:00", end: "17:30" } },
  },
};
const eligibleDates = () =>
  [
    ...lastMonthMarkup.matchAll(
      /<div class="[^"]*\bbatch-eligible\b[^"]*" data-date="([^"]+)"/g,
    ),
  ].map(([, date]) => date);
view.batchInput = { mode: "direct" };
calendar.renderCalendar();
const directDates = eligibleDates();
assert.ok(directDates.includes("2026-11-02"));
view.batchInput = { mode: "overtime" };
const cutoffDateMarkup = (date) =>
  lastMonthMarkup.match(
    new RegExp(`data-date="${date}"([^>]*)>(<div class="daytop">.*?)</div>`),
  );
const cutoffIcon = (date) =>
  cutoffDateMarkup(date)?.[1].match(/data-batch-cutoff-icon="([\w-]+)"/)?.[1];
view.batchCutoff = null;
calendar.renderCalendar();
assert.deepEqual(
  eligibleDates(),
  directDates.filter((date) => !["2026-11-02", "2026-11-09"].includes(date)),
);
assert.match(
  lastMonthMarkup,
  /class="[^"]*batch-has-time[^"]*" data-date="2026-11-02"[^>]*aria-disabled="true"/,
);
assert.equal(cutoffIcon("2026-11-02"), "label-important-filled");
assert.match(
  lastMonthMarkup,
  /class="[^"]*batch-eligible batch-has-time[^"]*" data-date="2026-11-03"/,
);
assert.doesNotMatch(cutoffDateMarkup("2026-11-03")[1], /aria-disabled="true"/);
assert.equal(cutoffIcon(view.today), "flag-3-filled");
assert.equal(cutoffIcon("2026-11-06"), "label-important");
const cutoffHeader = cutoffDateMarkup("2026-11-06")[2];
assert.deepEqual(
  [...cutoffHeader.matchAll(/<use href="#icon-([\w-]+)"/g)].map(
    ([, icon]) => icon,
  ),
  ["label-important", "label-important-filled", "flag-3-filled"],
);
view.batchCutoff = "2026-11-06";
view.batchDays = new Set(
  app.domain.batch.averageBatchDays(state, view.month, view.batchCutoff),
);
calendar.renderCalendar();
const averageCutoff = lastMonthMarkup.match(
  /<div class="[^"]*batch-cutoff-selected[^"]*" data-date="2026-11-06"[^>]*>/,
)?.[0];
const averagePending = lastMonthMarkup.match(
  /<div class="[^"]*batch-fill-pending[^"]*" data-date="2026-11-05"[^>]*>/,
)?.[0];
assert.ok(averageCutoff, "A future eligible workday is available as a cutoff");
assert.match(averageCutoff, /aria-pressed="true"[^>]*batch.cutoffMarker/);
assert.ok(averagePending);
assert.match(averagePending, /aria-pressed="false"[^>]*batch.pendingMarker/);
assert.match(
  lastMonthMarkup,
  /class="[^"]*batch-has-time[^"]*batch-fill-pending[^"]*" data-date="2026-11-03" data-batch-cutoff-icon="label-important-filled"/,
  "A workday with one clock entered uses the arrow for dates being filled",
);
assert.match(lastMonthMarkup, /data-date="2026-11-07" aria-disabled="true"/);
assert.equal(cutoffIcon("2026-11-04"), "label-important-filled");
assert.equal(cutoffIcon("2026-11-05"), "label-important-filled");
assert.equal(cutoffIcon("2026-11-06"), "flag-3-filled");
assert.equal(cutoffIcon("2026-11-07"), undefined);
assert.equal(cutoffIcon("2026-11-09"), "label-important");
assert.match(cutoffDateMarkup("2026-11-09")[1], /aria-disabled="true"/);
assert.equal(cutoffDateMarkup("2026-11-06")[2], cutoffHeader);
assert.equal(
  element("batchSelectionCount").textContent,
  "batch.averagePendingCount",
);
view.batchCutoff = "2026-11-04";
view.batchDays.clear();
calendar.renderCalendar();
assert.equal(cutoffIcon("2026-11-03"), "label-important-filled");
assert.equal(cutoffIcon("2026-11-04"), "flag-3-filled");
assert.equal(cutoffIcon("2026-11-06"), "label-important");
view.batchCutoff = null;
calendar.renderCalendar();
assert.equal(cutoffIcon("2026-11-03"), "label-important-filled");
assert.equal(cutoffIcon("2026-11-04"), "label-important-filled");
view.batchCutoff = "2026-11-07";
calendar.renderCalendar();
assert.equal(cutoffIcon("2026-11-06"), "label-important");
assert.equal(cutoffIcon("2026-11-07"), undefined);
view.batchCutoff = null;
view.today = "2026-11-07";
calendar.renderCalendar();
assert.equal(cutoffIcon("2026-11-06"), "flag-3-filled");
assert.match(cutoffDateMarkup(view.today)[1], /aria-disabled="true"/);
view.today = "2026-12-01";
calendar.renderCalendar();
assert.equal(cutoffIcon("2026-11-30"), "flag-3-filled");
console.log(
  JSON.stringify({
    firstPreparedEntryMs: +first.toFixed(2),
    warmP95Ms: +warm[95].toFixed(2),
    initialDays: initial.months.flatMap((m) => m.days).length,
    measured: "Node data/controller work only; excludes layout and painting",
  }),
);
console.log(
  "Annual data: eager entry, 100 retained month/year returns, invalidation, reports, leap years, neighboring cache, lunar reuse and clock-out deadlines verified.",
);

// Exercise the real status and month markup together, including in the release bundle.
calendar.dispose();
vm.runInContext(read("assets/js/ui/presentation.js"), realm);
const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
const catalogs = published
  ? languages.map((language) => "runtime/" + language)
  : [...languages, "content-en", "additions"];
for (const catalog of catalogs)
  vm.runInContext(read(`assets/js/locales/${catalog}.js`), realm);
app.i18n.language = "zh-CN";
app.i18n.t = (key, values = {}) =>
  (app.data.locales[app.i18n.language][key] ?? key).replace(
    /\{(\w+)\}/g,
    (token, name) => values[name] ?? token,
  );
app.ui.native = {
  createBadge: ({ text, className, textClass }) => ({
    outerHTML: `<span class="${className}"><span class="${textClass}">${text}</span></span>`,
  }),
};
const presentation = app.ui.createDayPresentation(calendarOptions);
const attendanceCalendar = app.ui.createCalendar({
  ...calendarOptions,
  ...presentation,
});
state = app.domain.state.defaultState();
view.batchMode = false;
view.batchSaving = false;
element("batchBar").classList.add("hidden");
drawingInserted = false;

function attendanceCard(date, days, today = "2026-11-30", time = "09:00") {
  if (state.days !== days) state = { ...state, days };
  view.today = today;
  view.month = date.slice(0, 7);
  view.selected = date;
  testNow = new Date(`${today}T${time}:00+08:00`);
  attendanceCalendar.renderCalendar();
  const card = lastMonthMarkup
    .split(/<div class="day(?=[" ])/)
    .find((markup) => markup.includes(` data-date="${date}"`));
  assert.ok(card, date);
  return card;
}
{
  const start = "2026-12-30",
    today = "2026-12-17",
    leave = {
      [start]: { leaveMinutes: 480 },
      "2026-12-31": { leaveMinutes: 480 },
    };
  const card = attendanceCard(start, leave, today);
  assert.match(card, /aria-label="[^"]*距离放假还有 8 个工作日/);
  assert.match(
    card,
    /data-hint="detail" data-hint-text="距离放假还有 8 个工作日">8<\/span>/,
  );
  assert.match(card, /全天请假/);
  assert.equal(lastMonthMarkup.match(/class="day-break-countdown"/g).length, 1);
  assert.match(
    attendanceCard(
      start,
      { ...leave, "2026-12-26": { plannedOvertime: true } },
      today,
    ),
    /day-break-countdown"[^>]*>9<\/span>/,
  );
  assert.match(
    attendanceCard(start, leave, "2026-12-29"),
    /day-break-countdown"[^>]*>0<\/span>/,
  );
  assert.doesNotMatch(
    attendanceCard(start, leave, start),
    /day-break-countdown/,
  );
  assert.doesNotMatch(attendanceCard(start, {}, today), /day-break-countdown/);
  const preview = lastMonthMarkup
    .split('data-preview-date="2027-01-01"')[1]
    .split("data-preview-date=")[0];
  assert.match(preview, /day-break-countdown"[^>]*>10<\/span>/);
  assert.equal(lastMonthMarkup.match(/class="day-break-countdown"/g).length, 1);
  assert.match(
    attendanceCard("2027-01-01", {}, today),
    /day-break-countdown"[^>]*>10<\/span>/,
  );
  const earlier = { ...leave, "2026-12-25": { leaveMinutes: 480 } };
  assert.doesNotMatch(
    attendanceCard(start, earlier, today),
    /day-break-countdown/,
  );
  assert.match(
    attendanceCard("2026-12-25", earlier, today),
    /day-break-countdown"[^>]*>5<\/span>/,
  );
  assert.match(
    attendanceCard(start, earlier, "2026-12-25"),
    /day-break-countdown"[^>]*>2<\/span>/,
  );
  for (const language of languages) {
    app.i18n.language = language;
    const hint = app.i18n.t("calendar.holidayCountdown", { days: 8 });
    assert.ok(hint.includes("8") && !hint.includes("{"), language);
    assert.ok(attendanceCard(start, leave, today).includes(hint), language);
  }
  app.i18n.language = "zh-CN";
}
function checkAttendance(card, label, color) {
  const badge = card.match(
    /class="pill (amber|red)"><span class="pill-text">(疑似旷工|考勤异常)<\/span>/,
  );
  if (!label) return assert.equal(badge, null);
  assert.deepEqual(badge?.slice(1), [color, label], card);
  assert.ok(card.match(/aria-label="([^"]*)"/)[1].includes(label));
}
function checkPendingAttendance(card) {
  checkAttendance(card);
  assert.match(
    card,
    /class="pill amber"><span class="pill-text">待录入<\/span>/,
  );
  assert.match(card, /aria-label="[^"]*待录入/);
}
const manual = (start, end, nextDay = false) => ({
  draft: { start, end, nextDay },
});
{
  const { batch } = app.domain;
  const cutoff = "2026-12-10";
  const month = "2026-12";
  const complete = { actual: { start: "08:00", end: "17:30" } };
  const original = {
    ...state,
    days: {
      "2026-12-01": complete,
      "2026-12-02": complete,
      "2026-12-03": manual("08:00", ""),
    },
  };
  const dates = batch.averageBatchDays(original, month, cutoff);
  const operations = batch.planAverageBatch(
    original,
    month,
    cutoff,
    dates,
    1.5,
    "08:00",
  );
  const preview = batch.applyBatchOperations(original, operations);
  view.batchMode = true;
  view.batchInput = { mode: "overtime" };
  view.batchCutoff = cutoff;
  view.batchDays = new Set(dates);
  view.batchDraft = { canSubmit: false };
  assert.doesNotMatch(
    attendanceCard("2026-12-03", original.days, cutoff),
    />20:00</,
  );
  assert.equal(element("batchSave").disabled, true);
  assert.equal(dates.length, 6);
  view.batchDraft = { canSubmit: true };
  for (const date of dates) {
    const card = attendanceCard(date, preview.days, cutoff);
    assert.match(card, /batch-fill-pending/);
    assert.match(card, /class="day-time-value[^"]*">20:00<\/span>/);
    assert.match(card, /class="day-average-value/);
  }
  assert.equal(element("batchSave").disabled, false);
  view.batchMode = false;
  view.batchInput = view.batchCutoff = view.batchDraft = null;
  view.batchDays.clear();
}
const oa = (start, end, status = "pending") => ({
  oa: { start, end, nextDay: false, status },
});
const workday = "2026-11-13";
const neighbors = {
  "2026-11-12": oa("", "18:00"),
  "2026-11-14": oa("08:00", ""),
};
for (const day of [{}, oa("", "", "off")])
  checkAttendance(
    attendanceCard(workday, { ...neighbors, [workday]: day }, "2026-11-14"),
    "疑似旷工",
    "red",
  );
for (const day of [
  { leaveMinutes: 60 },
  { leaveMinutes: 480 },
  { kind: "rest" },
])
  checkAttendance(attendanceCard(workday, { ...neighbors, [workday]: day }));
const singlePunchBounds = {
  "2026-11-11": oa("08:00", ""),
  "2026-11-15": oa("", "18:00"),
};
checkAttendance(attendanceCard(workday, singlePunchBounds), "疑似旷工", "red");
for (const days of [
  { "2026-11-12": neighbors["2026-11-12"] },
  { "2026-11-14": neighbors["2026-11-14"] },
  { ...neighbors, "2026-11-12": manual("08:00", "18:00") },
  { ...neighbors, "2026-11-14": manual("00:00", "00:00") },
  {
    "2026-10-29": manual("08:00", "18:00"),
    "2026-11-29": manual("00:00", "00:00"),
  },
  {
    "2026-11-12": neighbors["2026-11-12"],
    "2026-11-14": oa("", "", "off"),
    "2026-11-15": { actual: { start: "", end: "", effectiveMinutes: 480 } },
  },
])
  checkAttendance(attendanceCard(workday, days));
checkAttendance(attendanceCard(workday, singlePunchBounds, "2026-11-14"));
checkAttendance(
  attendanceCard(workday, singlePunchBounds, "2026-11-15"),
  "疑似旷工",
  "red",
);
singlePunchBounds["2026-11-15"] = manual("08:00", "18:00");
revision++;
checkAttendance(attendanceCard(workday, singlePunchBounds, "2026-11-15"));

const novemberSample = {
  "2026-11-05": oa("08:45", "20:44", "complete"),
  "2026-11-10": oa("", "", "off"),
  "2026-11-11": oa("08:51", ""),
  "2026-11-22": oa("09:12", "15:38", "complete"),
  "2026-11-27": oa("08:55", "18:38", "complete"),
};
for (const day of ["06", "09", "10", "23", "24"])
  checkAttendance(
    attendanceCard(`2026-11-${day}`, novemberSample),
    "疑似旷工",
    "red",
  );
for (const day of ["07", "08"])
  checkAttendance(attendanceCard(`2026-11-${day}`, novemberSample));
checkAttendance(
  attendanceCard("2026-11-11", novemberSample),
  "考勤异常",
  "red",
);
checkAttendance(
  attendanceCard("2026-11-09", {
    ...novemberSample,
    "2026-11-09": manual("08:49", "18:42"),
  }),
  "疑似旷工",
  "red",
);
checkAttendance(
  attendanceCard("2025-12-31", {
    "2025-12-29": oa("08:45", "20:44", "complete"),
    "2026-01-02": oa("08:00", ""),
  }),
  "疑似旷工",
  "red",
);
const crossMonth = {
  "2026-02-28": oa("", "18:00"),
  "2026-03-02": oa("08:00", ""),
};
checkAttendance(attendanceCard("2026-03-01", crossMonth));
checkAttendance(
  attendanceCard("2026-03-01", {
    ...crossMonth,
    "2026-03-01": { kind: "work" },
  }),
  "疑似旷工",
  "red",
);
for (const day of [oa("08:00", ""), { ...oa("", "18:00"), kind: "rest" }]) {
  checkPendingAttendance(
    attendanceCard("2026-07-01", { "2026-07-01": day }, "2026-07-02"),
  );
  checkAttendance(
    attendanceCard("2026-07-01", {
      "2026-07-01": day,
      "2026-08-01": oa("08:00", ""),
    }),
    "考勤异常",
    "red",
  );
}
const historicalSinglePunch = attendanceCard("2026-07-31", {
  "2026-07-31": oa("08:00", ""),
});
assert.match(historicalSinglePunch, /data-attendance-status="pending"/);
assert.doesNotMatch(historicalSinglePunch, /待录入|考勤异常/);
for (const day of [
  manual("08:00", ""),
  { ...manual("", "18:00"), kind: "rest" },
  {
    ...oa("08:00", "18:00", "complete"),
    ...manual("08:00", ""),
    sourcePriority: "manual",
  },
])
  checkAttendance(attendanceCard(workday, { [workday]: day }));
const singlePunch = { [workday]: oa("08:00", "") };
assert.match(attendanceCard(workday, singlePunch, workday), />等下班<\/span>/);
checkPendingAttendance(attendanceCard(workday, singlePunch, workday, "19:00"));
checkAttendance(attendanceCard(workday, singlePunch, "2026-11-12"));
const manuallyFilled = { ...singlePunch[workday], ...manual("", "18:00") };
for (const sourcePriority of ["oa", "manual"])
  checkAttendance(
    attendanceCard(workday, {
      [workday]: { ...manuallyFilled, sourcePriority },
      "2026-11-14": oa("08:00", ""),
    }),
    "考勤异常",
    "red",
  );
checkAttendance(
  attendanceCard(workday, {
    [workday]: { ...manuallyFilled, ...oa("08:00", "18:00", "complete") },
  }),
);
assert.match(
  attendanceCard(workday, { [workday]: manual("20:00", "02:00") }),
  /class="pill red"><span class="pill-text">异常<\/span>/,
);

state = app.domain.state.defaultState();
const { parseText, applyObservation, deleteImport } = app.domain.observations;
const decemberToday = "2026-12-04";
const decemberCard = (date) => attendanceCard(date, state.days, decemberToday);
function importDecember(id, raw) {
  const { records, warnings } = parseText(raw, 2026);
  assert.equal(warnings.length, 0);
  for (const record of records) applyObservation(state, record, id);
  state.imports.push({ id, records });
  revision++;
}
importDecember(
  "morning",
  "12/1\n周二\n08:00\n17:30\n12/2\n周三\n08:00\n17:30\n12/3\n周四\n08:00",
);
const third = "2026-12-03";
for (const date of ["2026-12-01", "2026-12-02"])
  assert.match(decemberCard(date), /data-attendance-status="oa"/);
const morningCard = decemberCard(third);
checkPendingAttendance(morningCard);
assert.match(morningCard, /08:00.*H:M/);
checkPendingAttendance(decemberCard(decemberToday));
importDecember("blank", "12/4\n周五\n--");
checkPendingAttendance(decemberCard(third));
state.days[decemberToday].draft = manual("08:00", "17:30").draft;
revision++;
checkPendingAttendance(decemberCard(third));
importDecember("future", "12/5\n周六\n08:00");
checkPendingAttendance(decemberCard(third));
importDecember("next-day", "12/4\n周五\n08:00");
checkAttendance(decemberCard(third), "考勤异常", "red");
assert.equal(deleteImport(state, "next-day").restored, 1);
revision++;
checkPendingAttendance(decemberCard(third));
importDecember("clock-out", "12/3\n周四\n08:00\n17:30");
const completedCard = decemberCard(third);
assert.match(completedCard, /data-attendance-status="oa"/);
assert.match(completedCard, /08:00.*17:30/);
assert.doesNotMatch(completedCard, /待录入|考勤异常/);

for (const language of languages) {
  app.i18n.language = language;
  assert.notEqual(
    presentation.visibleStatus("missingPunch", {}),
    "status.missingPunch",
  );
  assert.notEqual(
    presentation.visibleStatus("suspectedLeave", {}),
    "status.suspectedLeave",
  );
}
attendanceCalendar.dispose();
console.log(
  "Monthly attendance tags, accessible labels, and locale catalogs verified.",
);

async function verifyImportDeletionFade() {
  const fadeCalendar = app.ui.createCalendar(calendarOptions);
  fadeCalendar.enableYear();
  view.month = "2026-12";
  view.selected = "2026-12-01";
  view.batchMode = view.yearMode = view.analysisMode = false;
  fadeCalendar.renderCalendar();
  state = { ...state };

  const dates = Array.from(
    { length: 29 },
    (_, index) => "2026-12-" + String(index + 1).padStart(2, "0"),
  );
  const visibleBounds = {
    left: 5,
    right: 100,
    top: 5,
    bottom: 60,
    width: 95,
    height: 55,
  };
  const group = (date, name, textContent) => ({
    date,
    name,
    textContent,
    style: { opacity: "" },
    matches: (selector) => selector === name,
    querySelector: () => null,
  });
  const makeCard = (date, bounds = visibleBounds) => ({
    dataset: { date },
    fields: [
      group(date, ".daytop", "1"),
      group(date, ".daytime-content", "08:45 – 21:00"),
      group(date, ".dayhours", "10.00 h"),
      group(date, ".day-footer", "2.00 h"),
    ],
    getBoundingClientRect: () => bounds,
    querySelector: () => null,
    matches() {
      return !!this.showOvertimeButton;
    },
    querySelectorAll(selectors) {
      return this.fields.filter(({ name }) =>
        selectors.split(", ").includes(name),
      );
    },
    animate() {},
  });
  const offscreen = "2026-12-30";
  element("calendar").children = [
    ...dates.map((date) => makeCard(date)),
    makeCard(offscreen, { ...visibleBounds, top: 500, bottom: 555 }),
    makeCard("2026-12-31"),
  ];
  const calendarHost = element("calendar");
  calendarHost.contains = (node) =>
    calendarHost.children.some(
      (card) => card === node || card.fields.includes(node),
    );
  element("monthPage").getBoundingClientRect = () => ({
    left: 0,
    right: 600,
    top: 0,
    bottom: 800,
  });
  window.innerWidth = 600;
  window.innerHeight = 400;
  window.matchMedia = (query) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
  });
  document.hidden = true;
  assert.equal(fadeCalendar.fadeAttendanceDeletion(dates), undefined);
  document.hidden = false;
  assert.equal(fadeCalendar.fadeAttendanceDeletion([offscreen]), undefined);
  delete element("calendar").children.at(-1).animate;
  assert.equal(fadeCalendar.fadeAttendanceDeletion(["2026-12-31"]), undefined);

  const effects = [];
  const createEffect = (direction) => (field, frames, timing) => {
    const outgoing = direction === "out";
    assert.deepEqual(JSON.parse(JSON.stringify(frames)), [
      { opacity: outgoing ? 1 : 0 },
      { opacity: outgoing ? 0 : 1 },
    ]);
    if (outgoing) assert.equal(timing.duration, 120);
    assert.equal(timing.fill, outgoing ? "both" : "backwards");
    let settle;
    const effect = {
      field,
      direction,
      duration: timing.duration,
      finished: new Promise((resolve) => {
        settle = resolve;
      }),
      finish: () => settle(),
      cancel() {
        effect.cancelled = true;
        settle();
      },
    };
    effects.push(effect);
    return effect;
  };
  app.ui.animationCompat.animateHeld = createEffect("out");
  app.ui.animationCompat.animate = createEffect("in");
  const first = calendarHost.children[0];
  first.showOvertimeButton = true;
  first.fields.push(group(dates[0], ".overtime-application-trigger", "申请表"));
  calendarHost.children[1].fields.push(
    group(dates[1], ".overtime-application-trigger", "隐藏的申请表"),
  );
  const completed = fadeCalendar.fadeAttendanceDeletion([...dates, offscreen]);
  assert.deepEqual(
    [...new Set(effects.map((effect) => effect.field.date))],
    dates,
  );
  assert.equal(
    effects.length,
    29 * 3 + 1,
    "At most one animation per content group",
  );
  assert(effects.every(({ field }) => field.name !== ".daytop"));
  effects.forEach((effect) => effect.finish());
  await completed;
  assert(
    effects.every((effect) => !effect.cancelled),
    "Hold the fade until the direct update",
  );
  const pendingTag = group(dates[0], ".day-footer", "待录入");
  first.fields = [pendingTag];
  const buildsBeforeDeletion = dataBuilds;
  const framesBeforeDeletion = new Set(frames.keys());
  fadeCalendar.renderCalendar(false, {
    animateContent: false,
    revealAttendanceDeletion: true,
    deferYearPreparation: true,
  });
  assert.equal(
    dataBuilds,
    buildsBeforeDeletion,
    "Month refresh skips the hidden year's rebuild",
  );
  assert(
    effects
      .filter(({ direction }) => direction === "out")
      .every((effect) => effect.cancelled),
  );
  const reveals = effects.filter(({ direction }) => direction === "in");
  assert(
    reveals.some(({ field }) => field === pendingTag),
    "A newly rendered pending tag fades in",
  );
  assert(
    !reveals.some(
      ({ field }) => field.name === ".overtime-application-trigger",
    ),
  );
  assert.equal(lastContentMotion, false);
  await Promise.resolve();
  assert.deepEqual(
    [...frames.keys()],
    [...framesBeforeDeletion],
    "Keep the year work out of the visible fade",
  );
  reveals.forEach((effect) => effect.finish());
  await new Promise(setImmediate);
  const [yearEntryFrame] = [...frames.keys()].filter(
    (id) => !framesBeforeDeletion.has(id),
  );
  assert.ok(yearEntryFrame, "Yield a paint before rebuilding the hidden year");
  const drawYearEntry = frames.get(yearEntryFrame);
  frames.delete(yearEntryFrame);
  drawYearEntry();
  assert.equal(dataBuilds, buildsBeforeDeletion);
  const yearEntryTimer = [...monthTimers].find(([, job]) => job.delay === 0);
  assert.ok(yearEntryTimer);
  monthTimers.delete(yearEntryTimer[0]);
  yearEntryTimer[1].fn();
  assert.equal(dataBuilds, buildsBeforeDeletion + 1);
  fadeCalendar.renderCalendar();
  assert.equal(
    lastContentMotion,
    true,
    "Future calendar updates keep their normal motion",
  );

  const downstream = makeCard("2026-12-31");
  downstream.showOvertimeButton = true;
  downstream.dataset.attendanceStatus = "suspectedLeave";
  downstream.fields.push(
    group("2026-12-31", ".day-average", "累计平均"),
    group("2026-12-31", ".daystatus", "疑似旷工"),
    group("2026-12-31", ".day-planned-summary", "预计工时"),
    group("2026-12-31", ".overtime-application-trigger", "申请表"),
  );
  downstream.querySelector = (selector) =>
    selector === ".day-planned-hours"
      ? { dataset: { referenceDate: dates.at(-1) } }
      : null;
  calendarHost.children[calendarHost.children.length - 1] = downstream;
  state = { ...state };
  const beforeNavigation = effects.length;
  const interrupted = fadeCalendar.fadeAttendanceDeletion(dates);
  assert.deepEqual(
    effects
      .slice(beforeNavigation)
      .filter(({ field }) => field.date === "2026-12-31")
      .map(({ field }) => field.name),
    [
      ".day-average",
      ".daystatus",
      ".day-planned-summary",
      ".overtime-application-trigger",
    ],
    "Dependent average, attendance status and planned overtime also fade",
  );
  view.month = "2027-01";
  view.selected = "2027-01-01";
  fadeCalendar.renderCalendar();
  assert(effects.every((effect) => effect.cancelled));
  assert.equal(
    lastContentMotion,
    false,
    "The navigation refresh takes over directly",
  );
  await interrupted;

  view.month = "2026-12";
  view.selected = "2026-12-01";
  fadeCalendar.renderCalendar();
  state = { ...state };
  const hiddenDuringFade = fadeCalendar.fadeAttendanceDeletion(dates);
  document.hidden = true;
  events.get("visibilitychange")();
  await hiddenDuringFade;
  assert(effects.every((effect) => effect.cancelled));
  document.hidden = false;

  const last = makeCard("2026-12-31");
  last.fields = [];
  calendarHost.children[calendarHost.children.length - 1] = last;
  const effectCount = effects.length;
  assert.equal(fadeCalendar.fadeAttendanceDeletion(["2026-12-31"]), undefined);
  assert.equal(
    effects.length,
    effectCount,
    "Empty content has no fade-out wait",
  );
  const newTag = group("2026-12-31", ".day-footer", "待录入");
  last.fields = [newTag];
  fadeCalendar.renderCalendar(false, {
    animateContent: false,
    revealAttendanceDeletion: true,
  });
  assert.equal(effects.at(-1).field, newTag);
  assert.equal(effects.at(-1).direction, "in");

  state = { ...state };
  const disposed = fadeCalendar.fadeAttendanceDeletion(dates);
  fadeCalendar.dispose();
  await disposed;
  assert(effects.every((effect) => effect.cancelled));

  const addedCalendar = app.ui.createCalendar(calendarOptions);
  const importedDates = dates.slice(0, 20);
  const oldStatus = makeCard("2026-12-31");
  oldStatus.dataset.attendanceStatus = "pending";
  calendarHost.children = [oldStatus];
  const dependentStatus = makeCard("2026-12-31");
  dependentStatus.dataset.attendanceStatus = "suspectedLeave";
  dependentStatus.fields.push(group("2026-12-31", ".daystatus", "疑似旷工"));
  reconcileMonthFixture = () => {
    calendarHost.children = [
      ...importedDates.map((date) => makeCard(date)),
      dependentStatus,
    ];
  };
  const beforeAddition = effects.length;
  const existingFrames = new Set(frames.keys());
  addedCalendar.renderCalendar(false, {
    animateContent: false,
    revealImportedDates: importedDates,
  });
  reconcileMonthFixture = null;
  const [entry] = [...frames].filter(([id]) => !existingFrames.has(id));
  assert(entry, "Import schedules the reveal for a frame after the refresh");
  const [entryId, runEntry] = entry;
  const newTime = calendarHost.children[0].fields.find(
    ({ name }) => name === ".daytime-content",
  );
  assert.equal(
    newTime.style.opacity,
    "0",
    "Hold the initial pose before the first frame",
  );
  assert.equal(effects.length, beforeAddition);
  assert.equal(
    lastContentMotion,
    false,
    "Use the renderer's direct reconciliation mode",
  );
  addedCalendar.renderCalendar();
  assert(
    frames.has(entryId),
    "A repeat refresh cannot cancel the scheduled reveal",
  );
  frames.delete(entryId);
  runEntry(16);
  const added = effects.slice(beforeAddition);
  assert.equal(
    newTime.style.opacity,
    "",
    "Native motion takes over without leaving an inline opacity",
  );
  assert(
    added.every(
      ({ direction, duration }) => direction === "in" && duration === 260,
    ),
  );
  assert.equal(added.length, 20 * 3 + 1);
  assert.deepEqual(
    [...new Set(added.map(({ field }) => field.date))],
    [...importedDates, "2026-12-31"],
  );
  assert.equal(
    added.at(-1).field.name,
    ".daystatus",
    "A dependent status tag also fades in",
  );
  addedCalendar.renderCalendar();
  assert(
    added.every(({ cancelled }) => !cancelled),
    "A redraw of the same month keeps the reveal running",
  );
  addedCalendar.renderCalendar(false, {
    animateContent: false,
    revealImportedDates: importedDates,
  });
  assert.equal(newTime.style.opacity, "0");
  document.hidden = true;
  events.get("visibilitychange")();
  assert.equal(
    newTime.style.opacity,
    "",
    "Hiding the page restores a scheduled entry's initial pose",
  );
  document.hidden = false;
  addedCalendar.dispose();
  assert(added.every(({ cancelled }) => cancelled));
  console.log(
    "Import fades remain active under the system reduced-motion preference, with direct updates, navigation, visibility and disposal verified.",
  );
}
function verifyBatchMonthReuse() {
  const month = "2026-12";
  const saved = app.domain.state.defaultState();
  let original = saved;
  let preview = saved;
  let calculations = 0;
  const batchView = {
    ...view,
    month,
    today: month + "-10",
    selected: month + "-10",
    calendarSelected: month + "-10",
    analysisMode: false,
    yearMode: false,
    batchMode: false,
    batchDays: new Set(),
    agendaViewWeeks: 0,
  };
  const restoreTiming = app.ui.sidebarRowMotion;
  app.ui.sidebarRowMotion = { timing: { enter: 450, easing: "ease" } };
  const calendar = app.ui.createCalendar({
    ...calendarOptions,
    core: {
      ...calendarOptions.core,
      calculate(...args) {
        calculations++;
        return calendarOptions.core.calculate(...args);
      },
    },
    getView: () => batchView,
    getState: () => (batchView.batchMode ? preview : original),
    getOriginalState: () => original,
    getRange: () => app.domain.time.monthBounds(month),
  });
  try {
    drawingInserted = false;
    calendar.renderCalendar();
    assert.match(
      lastMonthMarkup,
      /class="[^"]*\bselected" data-date="2026-12-10"[^>]*aria-pressed="true"/,
    );
    batchView.batchMode = true;
    batchView.batchInput = { mode: "overtime" };
    batchView.batchDays.add(batchView.today);
    preview = {
      ...saved,
      days: { "2026-12-10": { estimate: { start: "08:55", end: "20:40" } } },
    };
    calendar.renderCalendar();
    assert.match(lastMonthMarkup, /08:55/);
    assert.match(
      lastMonthMarkup,
      /class="day batch-eligible batchselected batch-cutoff-selected batch-fill-pending today" data-date="2026-12-10" data-batch-cutoff-icon="flag-3-filled"/,
      "Preview clocks retain the selected cutoff and its pending status",
    );

    let before = calculations;
    const exit = calendar.startBatchCalendarMotion(false, 330);
    assert.equal(
      calculations,
      before,
      "Cancel reuses the saved month's date calculations",
    );
    assert.doesNotMatch(
      lastMonthMarkup,
      /08:55|aria-pressed="true"|\bselected" data-date="2026-12-10"/,
    );
    const restoredMarkup = lastMonthMarkup;
    exit.handoff();
    batchView.batchMode = false;
    batchView.calendarSelected = null;
    calendar.renderCalendar();
    exit.finish();
    assert.equal(calculations, before, "Handoff reuses the restored grid");

    batchView.batchMode = true;
    preview = original;
    calendar.renderCalendar();
    before = calculations;
    calendar.startBatchCalendarMotion(false, 330).finish(false);
    assert.equal(calculations, before, "An empty draft also reuses the grid");
    assert.equal(lastMonthMarkup, restoredMarkup);

    batchView.batchMode = true;
    preview = original = { ...saved };
    calendar.renderCalendar();
    before = calculations;
    calendar.startBatchCalendarMotion(false, 330).finish(false);
    assert.equal(
      calculations - before,
      31,
      "New saved state invalidates the cached grid",
    );
    assert.equal(lastMonthMarkup, restoredMarkup);
  } finally {
    calendar.dispose();
    app.ui.sidebarRowMotion = restoreTiming;
  }
}
verifyBatchMonthReuse();
verifyImportDeletionFade().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
