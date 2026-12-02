"use strict";
// Exercise the real analysis controller with a deterministic clock and a Node host.
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../../.."));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const app = { data: {}, domain: {}, ui: {} },
  realm = vm.createContext({ WorkTimeApp: app });
for (const file of [
  "assets/data/calendars.js",
  "assets/data/major-festivals.js",
  "assets/data/struggle-days.js",
  "assets/js/locales/runtime/zh-CN.js",
  ...["time", "state", "calendar", "records", "schedule", "statistics"].map(
    (name) => "assets/js/domain/" + name + ".js",
  ),
])
  vm.runInContext(read(file), realm);
let state = app.domain.state.defaultState();
state.settings.configured = true;
for (const [date, end] of [
  ["2026-11-02", "18:00"],
  ["2026-11-03", "21:00"],
  ["2026-11-04", "19:00"],
])
  state.days[date] = {
    kind: "work",
    oa: {
      date,
      start: "08:30",
      end,
      nextDay: false,
      status: "complete",
      source: "test",
      raw: "",
    },
  };
const seededDays = state.days;
let now = 0,
  nextTimer = 1;
const timers = new Map();
function advance(milliseconds) {
  const end = now + milliseconds;
  for (;;) {
    const pending = [...timers.entries()]
      .filter(([, timer]) => timer.at <= end)
      .sort((a, b) => a[1].at - b[1].at)[0];
    if (!pending) break;
    now = pending[1].at;
    timers.delete(pending[0]);
    pending[1].callback();
  }
  now = end;
}
const view = {
  month: "2026-11",
  today: "2026-11-28",
  selected: "2026-11-03",
  analysisMode: false,
};
const doc = { hidden: false, activeElement: null },
  handlers = new Map(),
  elements = new Map(),
  resizeCallbacks = [],
  visibilityCallbacks = [];
let groups = [],
  sidebar,
  metricGroups,
  width = 1000;
const hoverCalls = [];
function classes() {
  const names = new Set();
  return {
    toggle(name, force) {
      if (force) names.add(name);
      else names.delete(name);
    },
    contains: (name) => names.has(name),
  };
}
function element(id) {
  if (!elements.has(id))
    elements.set(id, {
      id,
      dataset: {},
      style: {
        setProperty(name, value) {
          this[name] = value;
        },
      },
      hidden: id === "analysisPage",
      classList: classes(),
      getBoundingClientRect: () => ({ width, height: 420 }),
      querySelectorAll: () => groups,
      querySelector(selector) {
        if (selector.includes("data-lane")) return null;
        const date = selector.match(/data-date="([^"]+)"/)?.[1];
        return date
          ? groups.find((group) => group.dataset.date === date)
          : null;
      },
      contains: (target) => groups.includes(target),
      focus() {
        doc.activeElement = this;
      },
    });
  return elements.get(id);
}
function group(day) {
  return {
    dataset: { date: day.date },
    classList: classes(),
    hasAttribute: () => false,
    matches: (selector) => selector === ".analysis-range",
    closest(selector) {
      return selector === ".analysis-hit" ? null : this;
    },
    focus() {
      doc.activeElement = this;
      handlers.get(element("analysisPlot"))?.focusin?.({ target: this });
    },
    blur() {
      if (doc.activeElement === this) doc.activeElement = null;
    },
  };
}
app.i18n = {
  language: "zh-CN",
  changing: false,
  t(key, params) {
    if (key === "analysis.focusReasonConsecutive")
      return `连续上班第 ${params.days} 天。`;
    if (key.startsWith("analysis.departure"))
      return app.data.locales["zh-CN"][key]?.replace(
        /\{(\w+)\}/g,
        (_, name) => params[name],
      );
    return key;
  },
  number: String,
  date: (value) => value,
  weekday: () => "Tue",
  duration: (value) => (value == null ? "—" : (value / 60).toFixed(2) + " h"),
};
app.ui.createEventScope = () => ({
  listen(target, type, fn) {
    if (!handlers.has(target)) handlers.set(target, {});
    handlers.get(target)[type] = fn;
  },
  dispose() {},
});
vm.runInContext(read("assets/js/ui/analysis-graphics.js"), realm);
const { clock: actualClock, chartLayout } = app.ui.createAnalysisGraphics({
  escape: String,
  t: (key) => app.i18n.t("analysis." + key),
  number: String,
  date: String,
});
app.ui.createAnalysisGraphics = () => ({
  chartLayout,
  clock: actualClock,
  chart: (data) => data.chartDays,
  timelineLegend: () => "legend",
  chartLegend: () => "chart legend",
});
app.ui.createAnalysisRenderer = () => ({
  feedback() {},
  stopFeedback() {},
  stopMotion() {},
  runMotion() {},
  canAnimate: () => false,
  preference: { matches: true },
  syncMarkup(target, markup) {
    if (target === element("analysisPlot")) groups = Array.from(markup, group);
  },
});
app.ui.animationCompat = { listen: () => () => {} };
app.ui.renderAnalysisSidebar = (value) => {
  sidebar = value;
};
app.ui.renderAnalysisHover = (value) => hoverCalls.push(value);
app.ui.positionAnalysisHover = () => {};
app.ui.renderAnalysisMetrics = (value) => {
  metricGroups = value;
};
app.ui.afterAnalysisRender = (callback) => callback();
const window = {
  document: doc,
  setTimeout(callback, delay) {
    const id = nextTimer++;
    timers.set(id, { callback, at: now + delay });
    return id;
  },
  clearTimeout(id) {
    timers.delete(id);
  },
  matchMedia: () => ({ matches: true }),
  ResizeObserver: class {
    constructor(callback) {
      resizeCallbacks.push(callback);
    }
    observe() {}
    disconnect() {}
  },
  MutationObserver: class {
    constructor(callback) {
      visibilityCallbacks.push(callback);
    }
    observe() {}
    disconnect() {}
  },
};
vm.runInContext(read("assets/js/ui/analysis.js"), realm);
const controller = app.ui.createAnalysis({
  element,
  escape: String,
  getState: () => state,
  getView: () => view,
  window,
});
controller.render();
view.analysisMode = true;
element("analysisPage").hidden = false;
controller.render();
const firstDeparture = metricGroups.find((group) => group.key === "Late")
  .items[0];
assert.equal(firstDeparture.label, "20:30前");
assert.equal(firstDeparture.title, "工作日下班时间早于 20:30");
function cleanEntry() {
  assert.ok(sidebar.choices.length);
  assert.equal(sidebar.pinned, sidebar.choices[0].date);
  assert.ok(!groups.some((item) => item.classList.contains("is-selected")));
  assert.equal(hoverCalls.at(-1), null);
}
cleanEntry();
assert.equal(
  element("analysisDetails").style["--analysis-legend-inset"],
  56 + (1000 - 56) / 30 / 2 + "px",
  "The legend starts at the first date's data line, including half a date column",
);
for (const month of ["2027-02", "2028-02", "2026-10", "2026-11"]) {
  view.month = month;
  controller.render();
  assert.equal(
    element("analysisDetails").style["--analysis-legend-inset"],
    56 + (1000 - 56) / 30 / 2 + "px",
    "Switching 28/29/30/31-day months keeps the legend aligned at the same x",
  );
}
cleanEntry();
assert.ok(
  hoverCalls.every((value) => value === null),
  "Entering must not open any tooltip",
);
const second = sidebar.choices[1].date;
handlers.get(element("analysisFocusDates")).click({
  target: { closest: () => ({ dataset: { analysisFocus: second } }) },
});
assert.equal(sidebar.pinned, second);
assert.equal(hoverCalls.at(-1).date, second);
assert.ok(
  groups
    .find((item) => item.dataset.date === second)
    .classList.contains("is-selected"),
);
width = 1100;
resizeCallbacks[0]();
assert.equal(
  element("analysisDetails").style["--analysis-legend-inset"],
  56 + (1100 - 56) / 30 / 2 + "px",
  "Legend alignment follows the resized plot",
);
assert.equal(
  hoverCalls.at(-1).date,
  second,
  "Explicit link survives chart resize",
);
groups.find((item) => item.dataset.date === second).focus();
view.analysisMode = false;
element("analysisPage").hidden = true;
visibilityCallbacks[0]();
view.analysisMode = true;
element("analysisPage").hidden = false;
controller.render();
cleanEntry();
assert.equal(
  doc.activeElement,
  null,
  "Stale chart focus does not reopen the tooltip",
);
const first = sidebar.choices[0].date;
handlers.get(element("analysisFocusDates")).click({
  target: { closest: () => ({ dataset: { analysisFocus: first } }) },
});
assert.equal(hoverCalls.at(-1).date, first);
handlers.get(element("analysisFocusDates")).keydown({ key: "Escape" });
assert.equal(hoverCalls.at(-1), null);
assert.ok(!groups.some((item) => item.classList.contains("is-selected")));
const pointer = handlers.get(element("analysisPlot"));
function hit(date) {
  return {
    closest(selector) {
      return selector === ".analysis-hit"
        ? this
        : groups.find((item) => item.dataset.date === date);
    },
  };
}
function enter(date, pointerType = "mouse") {
  pointer.pointerover({ target: hit(date), pointerType });
}
function leave(date, relatedTarget = element("analysisPlot")) {
  pointer.pointerout({ target: hit(date), relatedTarget });
}
function choose(date) {
  handlers.get(element("analysisFocusDates")).click({
    target: { closest: () => ({ dataset: { analysisFocus: date } }) },
  });
}
function closed() {
  assert.equal(hoverCalls.at(-1), null);
  assert.ok(!groups.some((item) => item.classList.contains("is-selected")));
}
const [a, b, c] = groups.map((item) => item.dataset.date);
pointer.pointerover({
  target: {
    closest: (selector) => (selector === ".analysis-hit" ? null : groups[0]),
  },
  pointerType: "mouse",
});
advance(160);
closed();
choose(a);
assert.equal(
  sidebar.focus.rows[1].value,
  "−80 min",
  "Earlier departures use a negative difference from the workday average",
);
pointer.pointerover({ target: element("analysisPlot"), pointerType: "mouse" });
pointer.pointerleave();
assert.equal(
  hoverCalls.at(-1).date,
  a,
  "Blank chart space does not cancel a sidebar popup",
);
enter(a);
leave(a);
closed();
pointer.pointerleave();
closed();
choose(a);
enter(b);
closed();
advance(159);
closed();
advance(1);
assert.equal(hoverCalls.at(-1).date, b);
assert.equal(
  sidebar.focus.rows[1].value,
  "+100 min",
  "Later departures use a positive difference from the workday average",
);
leave(b);
closed();
advance(500);
closed();
assert.equal(
  sidebar.pinned,
  a,
  "Hover cancellation keeps the sidebar selection",
);
const beforeSweep = hoverCalls.filter(Boolean).length;
enter(a);
advance(60);
leave(a, hit(b));
enter(b);
advance(60);
leave(b, hit(c));
enter(c);
advance(159);
closed();
advance(1);
assert.equal(hoverCalls.at(-1).date, c);
assert.equal(
  hoverCalls.filter(Boolean).length,
  beforeSweep + 1,
  "Rapid passes open only the final settled popup",
);
leave(c);
enter(a);
advance(80);
pointer.pointerout({ target: hit(a), relatedTarget: hit(a) });
enter(a);
advance(80);
assert.equal(
  hoverCalls.at(-1).date,
  a,
  "Staying on one line does not restart the timer",
);
leave(a);
enter(b);
advance(80);
leave(b);
advance(1000);
closed();
enter(a);
advance(80);
pointer.pointerleave();
advance(160);
closed();
enter(b);
choose(c);
advance(160);
assert.equal(
  hoverCalls.at(-1).date,
  c,
  "A sidebar click cancels a pending hover",
);
enter(c);
leave(c);
closed();
enter(a, "touch");
assert.equal(timers.size, 0);
pointer.pointerdown({
  target: hit(a),
  pointerType: "touch",
  preventDefault() {},
});
closed();
assert.equal(sidebar.pinned, a);
groups.find((item) => item.dataset.date === a).focus();
assert.equal(
  hoverCalls.at(-1).date,
  a,
  "Keyboard inspection remains immediate",
);
enter(b);
assert.equal(doc.activeElement, null);
advance(160);
assert.equal(hoverCalls.at(-1).date, b);
leave(b);
closed();
enter(a);
width += 100;
resizeCallbacks[0]();
advance(160);
closed();
enter(a);
state = {
  ...state,
  days: {
    ...state.days,
    [a]: { ...state.days[a], oa: { ...state.days[a].oa, end: "19:15" } },
  },
};
controller.render();
advance(160);
closed();
enter(b);
view.analysisMode = false;
element("analysisPage").hidden = true;
visibilityCallbacks[0]();
advance(160);
closed();
view.analysisMode = true;
element("analysisPage").hidden = false;
controller.render();
cleanEntry();
enter(a);
doc.hidden = true;
handlers.get(doc).visibilitychange();
advance(160);
closed();
doc.hidden = false;
const restDays = Object.fromEntries(
  [
    ["2026-11-05", "00:30", true],
    ["2026-11-06", "09:00", false],
  ].map(([date, end, nextDay]) => [
    date,
    {
      ...seededDays[a],
      kind: "rest",
      oa: { ...seededDays[a].oa, date, end, nextDay },
    },
  ]),
);
state = { ...state, days: { ...seededDays, ...restDays } };
controller.render();
assert.deepEqual(
  Array.from(sidebar.choices, (choice) => choice.date),
  [b, a, c],
);
choose(b);
assert.equal(sidebar.focus.reason, "analysis.focusReasonOvertime");
enter("2026-11-05");
advance(160);
assert.equal(hoverCalls.at(-1).date, "2026-11-05");
assert.ok(sidebar.focus.title.startsWith("2026-11-05"));
assert.equal(sidebar.focus.reason, "连续上班第 4 天。");
assert.equal(
  sidebar.focus.rows[1].value,
  "+310 min",
  "Overnight departures compare on the extended clock and remain positive",
);
assert.equal(sidebar.pinned, b);
leave("2026-11-05");
closed();
pointer.pointerdown({
  target: hit("2026-11-06"),
  pointerType: "mouse",
  preventDefault() {},
});
assert.equal(
  sidebar.pinned,
  "2026-11-06",
  "Rest-day clicks can pin the focus date",
);
assert.ok(sidebar.focus.title.startsWith("2026-11-06"));
groups.find((item) => item.dataset.date === "2026-11-06").focus();
assert.equal(
  hoverCalls.at(-1).date,
  "2026-11-06",
  "Keyboard inspection supports rest days",
);
pointer.pointerdown({
  target: hit("2026-11-06"),
  pointerType: "touch",
  preventDefault() {},
});
closed();
assert.equal(
  sidebar.pinned,
  "2026-11-06",
  "Touch selection supports rest days",
);
pointer.pointerleave();
state = { ...state, days: restDays };
controller.render();
assert.equal(sidebar.choices.length, 0);
assert.equal(sidebar.pinned, "2026-11-06");
assert.ok(sidebar.focus.title.startsWith("2026-11-06"));
assert.equal(
  sidebar.focus.rows[1].value,
  "—",
  "Without workdays there is no workday average to compare",
);
assert.equal(sidebar.focus.reason, "连续上班第 2 天。");
assert.equal(
  groups.length,
  2,
  "Rest-day records remain available in the chart",
);
state = { ...state, days: { [a]: seededDays[a] } };
controller.render();
assert.equal(sidebar.choices.length, 1);
assert.equal(sidebar.pinned, a);
assert.equal(sidebar.focus.reason, "analysis.focusReasonOnly");
assert.equal(sidebar.focus.rows[1].value, "analysis.unchanged");
state = { ...state, days: { ...seededDays, ...restDays } };
controller.render();
pointer.pointerdown({
  target: hit("2026-11-06"),
  pointerType: "mouse",
  preventDefault() {},
});
assert.ok(!sidebar.choices.some((choice) => choice.date === "2026-11-06"));
state = {
  ...state,
  days: {
    ...state.days,
    [c]: { ...state.days[c], oa: { ...state.days[c].oa, end: "19:01" } },
  },
};
controller.render();
assert.equal(
  sidebar.pinned,
  "2026-11-06",
  "Refresh retains a valid manual selection outside the top three",
);
choose(a);
state = {
  ...state,
  days: { ...state.days, [a]: { ...state.days[a], kind: "rest" } },
};
controller.render();
assert.ok(!sidebar.choices.some((choice) => choice.date === a));
assert.equal(
  sidebar.pinned,
  a,
  "A date changed to a rest day retains the focus",
);
assert.ok(sidebar.focus.title.startsWith(a));
pointer.pointerleave();
assert.equal(
  hoverCalls.at(-1).date,
  a,
  "A valid rest-day link survives refresh",
);
handlers.get(element("analysisFocusDates")).keydown({ key: "Escape" });
closed();
const futureDate = "2026-11-30";
state = {
  ...state,
  days: {
    ...state.days,
    [futureDate]: {
      kind: "rest",
      actual: {
        start: "08:00",
        end: "01:00",
        nextDay: true,
        effectiveMinutes: null,
      },
    },
  },
};
controller.render();
assert.ok(!sidebar.choices.some((choice) => choice.date === futureDate));
pointer.pointerdown({
  target: hit(futureDate),
  pointerType: "mouse",
  preventDefault() {},
});
assert.equal(sidebar.pinned, futureDate);
assert.equal(sidebar.focus.reason, "analysis.focusReasonPlanned");
assert.equal(sidebar.focus.rows[1].value, "—");
state = {
  ...state,
  days: Object.fromEntries(
    Object.entries(state.days).filter(
      ([date]) => date !== futureDate && date !== a,
    ),
  ),
};
controller.render();
assert.equal(
  sidebar.pinned,
  b,
  "Deleting the pinned record selects the highest-priority date",
);
assert.equal(sidebar.focus.reason, "analysis.focusReasonOvertime");
const novemberState = state;
state = {
  ...state,
  days: {
    ...state.days,
    "2026-10-02": {
      ...seededDays[a],
      oa: { ...seededDays[a].oa, date: "2026-10-02" },
    },
  },
};
view.month = "2026-10";
controller.render();
assert.equal(sidebar.pinned, "2026-10-02");
view.month = "2026-11";
state = novemberState;
controller.render();
assert.equal(
  sidebar.pinned,
  b,
  "Switching months resets focus to the first recommendation",
);
state = { ...state, days: {} };
controller.render();
assert.equal(sidebar.pinned, null);
assert.equal(sidebar.focus, null);
assert.equal(sidebar.choices.length, 0);
assert.equal(hoverCalls.at(-1), null);
state = {
  ...state,
  days: Object.fromEntries(
    Array.from({ length: 14 }, (_, index) => {
      const date = `2026-11-${String(9 + index).padStart(2, "0")}`;
      return [
        date,
        {
          kind: index % 7 < 5 ? "work" : "rest",
          oa: { ...seededDays[a].oa, date, end: "17:30" },
        },
      ];
    }),
  ),
};
controller.render();
assert.ok(sidebar.choices.some((choice) => choice.date === "2026-11-22"));
assert.ok(!sidebar.choices.some((choice) => choice.date === "2026-11-21"));
assert.ok(!sidebar.choices.some((choice) => choice.date === "2026-11-15"));
choose("2026-11-22");
assert.equal(sidebar.focus.reason, "连续上班第 14 天。");
choose("2026-11-21");
assert.equal(sidebar.focus.reason, "连续上班第 13 天。");
for (const [start, end, reason] of [
  ["09:30", "17:30", "analysis.focusReasonRoutineStart"],
  ["08:30", "16:30", "analysis.focusReasonRoutineEnd"],
  ["09:30", "16:30", "analysis.focusReasonRoutine"],
]) {
  state = {
    ...state,
    days: Object.fromEntries(
      [2, 3, 4].map((index) => {
        const date = `2026-11-0${index}`;
        return [
          date,
          {
            kind: "work",
            oa: {
              ...seededDays[a].oa,
              date,
              start: index === 4 ? start : "08:30",
              end: index === 4 ? end : "17:30",
            },
          },
        ];
      }),
    ),
  };
  controller.render();
  choose("2026-11-04");
  assert.equal(
    sidebar.focus.reason,
    reason,
    "Routine copy names the relevant clock",
  );
}
state = { ...state, days: seededDays };
controller.render();
const continuation = group({ date: a });
continuation.dataset.segmentDate = b;
groups.push(continuation);
const continuationHit = {
  closest: (selector) =>
    selector === ".analysis-hit" ? continuationHit : continuation,
};
pointer.pointerover({ target: continuationHit, pointerType: "mouse" });
advance(160);
assert.equal(
  hoverCalls.at(-1).date,
  a,
  "Inspecting a next-date segment shows its original record",
);
assert.ok(continuation.classList.contains("is-selected"));
assert.ok(
  groups
    .find((item) => item.dataset.date === a)
    .classList.contains("is-selected"),
);
continuation.focus();
assert.equal(
  hoverCalls.at(-1).date,
  a,
  "Keyboard inspection also retains record ownership",
);
continuation.blur();
pointer.pointerleave();
closed();
const priorDate = "2026-10-31";
state = {
  ...state,
  days: {
    [priorDate]: {
      kind: "work",
      oa: { ...seededDays[a].oa, date: priorDate, end: "06:00", nextDay: true },
    },
  },
};
controller.render();
const incoming = group({ date: priorDate });
incoming.dataset.segmentDate = "2026-11-01";
groups.push(incoming);
const incomingHit = {
  closest: (selector) =>
    selector === ".analysis-hit" ? incomingHit : incoming,
};
pointer.pointerover({ target: incomingHit, pointerType: "mouse" });
advance(160);
assert.equal(
  hoverCalls.at(-1).date,
  priorDate,
  "Month-start continuation can inspect the previous month's record",
);
assert.equal(
  sidebar.focus,
  null,
  "A carry-in does not create an observed day in this month's sidebar",
);
pointer.pointerleave();
closed();
state = { ...state, days: seededDays };
state = {
  ...state,
  days: {
    [a]: {
      ...seededDays[a],
      oa: { ...seededDays[a].oa, end: "00:30", nextDay: true },
    },
  },
};
controller.render();
enter(a);
advance(160);
const nextEnd = hoverCalls.at(-1).rows.find((row) => row.key === "end");
assert.equal(
  nextEnd.value,
  "00:30",
  "Hover clock text does not contain a next-day prefix",
);
assert.equal(nextEnd.next, true);
assert.equal(sidebar.focus.times[1].clock, "00:30");
assert.equal(sidebar.focus.times[1].next, true);
const nextMetric = metricGroups
  .flatMap((group) => group.items)
  .find((item) => item.key === "latest");
assert.match(nextMetric.numeric, /00:30<\/span><sup[^>]*>\+1<\/sup>/);
assert.doesNotMatch(nextMetric.numeric, />analysis\.nextDay</);
pointer.pointerleave();
closed();
state = { ...state, days: seededDays };
controller.render();
enter(a);
assert.equal(timers.size, 1);
controller.dispose();
advance(1000);
closed();
assert.equal(timers.size, 0);
const graphicsApp = { ui: {}, i18n: app.i18n };
vm.runInNewContext(read("assets/js/ui/analysis-graphics.js"), {
  WorkTimeApp: graphicsApp,
});
const graphics = graphicsApp.ui.createAnalysisGraphics({
  escape: String,
  t: (key) => key,
  number: String,
  date: (value) => value,
});
const data = {
  ...app.domain.statistics.monthlyAnalysis(state, view.month, view.today, true),
  referenceStart: 510,
  referenceEnd: 1080,
};
const svg = graphics.chart(data, 1000, 420);
const ranges = [
  ...svg.matchAll(/<g class="analysis-range[^"]*"[^>]*>([\s\S]*?)<\/g>/g),
];
assert.equal(ranges.length, 3);
function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => [
      match[1],
      match[2],
    ]),
  );
}
for (const [, content] of ranges) {
  const hitArea = attributes(
    content.match(/<rect class="analysis-hit"[^>]*>/)[0],
  );
  const connector = attributes(
    content.match(/<line class="analysis-connector"[^>]*>/)[0],
  );
  assert.equal(Number(hitArea.width), 12);
  assert.equal(Number(hitArea.x), Number(connector.x1) - 6);
  assert.equal(Number(hitArea.y), Number(connector.y1) - 6);
  assert.equal(
    Number(hitArea.height),
    Number(connector.y2) - Number(connector.y1) + 12,
  );
}
console.log(
  "Analysis interactions verified without a browser: diverse focus dates including rest days, pin retention, plans, deletion/month changes, line-local hit areas, 160ms dwell, sidebar popup takeover, keyboard/touch and timer cleanup.",
);
