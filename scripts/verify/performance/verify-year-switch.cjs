"use strict";
// Run the real year renderer in Node; DOM painting is deliberately excluded.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { performance } = require("node:perf_hooks");
const root = path.resolve(__dirname, "../../..");
function read(file) {
  if (
    !process.argv.includes("--published") ||
    file !== "assets/js/ui/calendar.js"
  )
    return fs.readFileSync(path.join(root, file), "utf8");
  const source = fs.readFileSync(
    path.join(root, "_site/assets/js/ui/view-runtime.min.js"),
    "utf8",
  );
  const ast = require("acorn").parse(source, { ecmaVersion: "latest" });
  let factory;
  function visit(node) {
    if (!node || typeof node !== "object" || factory) return;
    if (
      node.type === "AssignmentExpression" &&
      node.left.type === "MemberExpression" &&
      node.left.property.name === "createCalendar"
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
  assert.ok(factory, "Published calendar controller is missing");
  return source.slice(factory.start, factory.end) + ";";
}
let drawnMonths;
let monthWrites = 0,
  lastContentMotion = null,
  drawingCalls = 0,
  metricWrites = 0,
  legendWrites = 0;
let buildingYear = false;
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
      updateCalendar(_html, options) {
        lastContentMotion = options?.animateContent;
        monthWrites++;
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
    "schedule",
    "batch",
    "statistics",
  ].map((name) => "assets/js/domain/" + name + ".js"),
  "assets/js/year-view.js",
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
  "weekendOvertimeDays",
  "holidayOvertimeDays",
];
const paints = new Map();
element("yearAnalysisCards").querySelectorAll = () =>
  metricKeys.map((key) => {
    const row = element(key);
    row.dataset.yearMetric = key;
    return row;
  });
const calendar = app.ui.createCalendar({
  core: {
    ...app.domain.time,
    ...app.domain.calendar,
    ...app.domain.records,
    ...app.domain.schedule,
    ...app.domain.statistics,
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
});
// Startup prepares actual data and the independent year page synchronously.
calendar.renderCalendar();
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
view.batchStaged = [
  {
    reset: "none",
    month: view.month,
    dates: [view.month + "-02"],
    record: { start: "08:00", end: "18:00", nextDay: false },
  },
];
view.batchDraft = { canStage: false, canConfirm: true };
calendar.renderCalendar();
assert.equal(
  lastContentMotion,
  false,
  "Batch previews skip expensive per-field snapshots",
);
assert.equal(
  element("batchSave").disabled,
  false,
  "Staged entries can be confirmed without a new selection",
);
assert.equal(element("batchStage").disabled, true);
assert.equal(element("batchStagedCount").hidden, false);
view.batchSaving = true;
calendar.renderCalendar();
for (const id of ["batchSave", "batchStage", "batchCancel", "batchToggle"])
  assert.equal(element(id).disabled, true, "Saving locks batch action " + id);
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
