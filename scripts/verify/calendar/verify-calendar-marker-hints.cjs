"use strict";
// Check calendar marker data and real React content without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const realm = vm.createContext({
  WorkTimeApp: { data: {}, domain: {}, services: {} },
});
for (const language of [
  "zh-CN",
  "zh-TW",
  "zh-HK",
  "en",
  "ja",
  "ko",
  "content-en",
  "additions",
])
  vm.runInContext(read("assets/js/locales/" + language + ".js"), realm);
let language = "zh-CN";
realm.WorkTimeApp.i18n = {
  number: (value) => String(value),
  t: (key, values = {}) => {
    const text = realm.WorkTimeApp.data.locales[language][key];
    assert.equal(typeof text, "string", key);
    return text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  },
};
const escape = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const decode = (value) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
let employmentDate = "2024-11-13";
let batchMode = false;
realm.getView = () => ({ batchMode });
let days = {};
let scheduleRanges = [];
realm.getState = () => ({
  personal: { employmentDate },
  days,
  settings: { standardMinutes: 480 },
  scheduleRanges,
});
realm.esc = escape;
for (const file of [
  "assets/data/calendars.js",
  "assets/data/major-festivals.js",
  "assets/data/struggle-days.js",
  "assets/data/lunar-months.js",
  "assets/js/domain/time.js",
  "assets/js/domain/calendar.js",
  "assets/js/domain/schedule.js",
  "assets/js/date-info.js",
])
  vm.runInContext(read(file), realm);
realm.C = {
  ...realm.WorkTimeApp.domain.time,
  ...realm.WorkTimeApp.domain.calendar,
  ...realm.WorkTimeApp.domain.schedule,
};
const presentation = read("assets/js/ui/presentation.js");
vm.runInContext(
  presentation.slice(
    presentation.indexOf("  function isFullLeave("),
    presentation.indexOf("  function timeAnomaly("),
  ),
  realm,
);
const calendar = read("assets/js/ui/calendar.js");
vm.runInContext(
  calendar.slice(
    calendar.indexOf("  function dateMarkers("),
    calendar.indexOf("  function updateMonthTitle("),
  ),
  realm,
);
const day = "2026-11-13";
const payday = {
  date: day,
  scheduled: "2026-11-15",
  shiftedDays: 2,
  calendarKnown: true,
};
function drawMarkers(date, salary, batchWorkday = false, averageBatch = false) {
  return realm.dateMarkers(
    date,
    realm.getState(),
    salary,
    "payday detail",
    batchWorkday,
    averageBatch,
  );
}
function markerData(date, salary) {
  const drawing = drawMarkers(date, salary);
  if (!drawing.html) return [];
  return JSON.parse(
    decode(drawing.html.match(/data-date-marker-info="([^"]*)"/)[1]),
  );
}
const markers = markerData(day, payday);
assert.equal(
  markers.length,
  2,
  "Coincident anniversary and payday retain independent details",
);
assert.equal(markers[0].employmentDate, employmentDate);
assert.equal(markers[1].scheduled, payday.scheduled);
assert.equal(markers[1].shiftedDays, 2);
assert.ok(markers.every((item) => !item.icon && !item.hint));
employmentDate = "2020-02-29";
assert.equal(markerData("2027-03-01", payday)[0].employmentDate, "2020-02-29");
const compiled = ts.transpileModule(
  read("src/workspace/CalendarMarkerHint.tsx"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const moduleState = { exports: {} };
vm.runInNewContext(compiled, {
  module: moduleState,
  exports: moduleState.exports,
  require,
  WorkTimeApp: realm.WorkTimeApp,
});
const { default: Content, readCalendarMarkers } = moduleState.exports;
const render = (items) =>
  renderToStaticMarkup(React.createElement(Content, { markers: items }));
for (language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  const html = render(markers);
  assert.equal((html.match(/<section /g) || []).length, 2);
  assert.equal((html.match(/<dl /g) || []).length, 2);
  for (const date of ["2026-11-13", "2024-11-13", "2026-11-15"])
    assert.ok(
      html.includes('<time dateTime="' + date + '">' + date + "</time>"),
    );
  assert.ok(
    !html.includes("calendarMarker."),
    "All six locales render translated details",
  );
}
language = "zh-CN";
assert.ok(render(markers).includes("提前 2 天"));
assert.ok(render([{ ...markers[1], shiftedDays: 0 }]).includes("每月15日发薪"));
assert.ok(render([{ ...markers[1], calendarKnown: false }]).includes("未内置"));
assert.equal(
  (
    render([{ ...markers[0], date: markers[0].employmentDate }]).match(
      /<time /g,
    ) || []
  ).length,
  1,
  "First employment day does not repeat the same date",
);
assert.ok(
  render([{ ...markers[1], label: '<img src=x onerror="fail()">' }]).includes(
    "&lt;img",
  ),
);
for (const value of [
  undefined,
  "{bad",
  "[]",
  '[{"kind":"payday","date":"bad","label":"x"}]',
  JSON.stringify([{ ...markers[1], scheduled: {} }]),
])
  assert.equal(readCalendarMarkers(value), undefined);
assert.equal(readCalendarMarkers(JSON.stringify(markers)).length, 2);

// Draw actual event data, including three events on a single date.
employmentDate = "2026-01-01";
const salary = { ...payday, date: "2026-04-10" };
const milestone = markerData(salary.date, salary);
assert.deepEqual(
  milestone.map((item) => item.kind),
  ["payday", "milestone"],
);
assert.equal(milestone[1].label, "入职第 100 天");
for (const [date, expected] of [
  ["2026-04-09", false],
  ["2026-04-10", true],
  ["2026-04-11", false],
  ["2026-07-19", true],
  ["2025-12-31", false],
])
  assert.equal(
    markerData(date, salary).some((item) => item.kind === "milestone"),
    expected,
    date,
  );
employmentDate = "";
assert.ok(
  !markerData("2026-04-10", salary).some((item) => item.kind === "milestone"),
);
const winter = markerData("2026-12-22", salary);
const autumn = markerData("2026-08-07", salary);
assert.equal(winter[0].kind, "winter-solstice");
assert.equal(autumn[0].kind, "autumn-tea");
assert.equal(markerData("2101-12-22", salary).length, 0);
employmentDate = "2026-04-30";
const eveSalary = { ...salary, date: employmentDate };
const combined = markerData(employmentDate, eveSalary);
assert.deepEqual(
  combined.map((item) => item.kind),
  ["employment", "payday", "holiday-eve"],
);
days = { "2026-05-02": { kind: "work" } };
assert.ok(
  !markerData(employmentDate, eveSalary).some(
    (item) => item.kind === "holiday-eve",
  ),
);
days = {};
// Qingming plus two days of leave must display the full five-day break.
const leaveDays = {
  "2025-04-07": { leaveMinutes: 480 },
  "2025-04-08": { leaveMinutes: 480 },
};
days = leaveDays;
let leaveMarker = markerData("2025-04-03", salary).find(
  (item) => item.kind === "holiday-eve",
);
assert.equal(leaveMarker.note, "明天开始，休息 5 天\n含请假 2 天");
assert.equal(leaveMarker.label, "长假前夕");
assert.ok(render([leaveMarker]).includes("明天开始，休息 5 天\n含请假 2 天"));
assert.ok(
  drawMarkers("2025-04-03", salary).html.includes(
    "明天开始，休息 5 天\n含请假 2 天",
  ),
);
assert.ok(
  !markerData("2025-04-07", salary).some((item) => item.kind === "holiday-eve"),
);
for (language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  leaveMarker = markerData("2025-04-03", salary).find(
    (item) => item.kind === "holiday-eve",
  );
  assert.ok(
    leaveMarker.note.includes("5") && leaveMarker.note.includes("2"),
    language,
  );
  assert.doesNotMatch(
    render([leaveMarker]),
    /\{(?:days|leaveDays)\}|calendarMarker\./,
  );
}
language = "zh-CN";
days = {
  "2025-04-07": { leaveMinutes: 240 },
  "2025-04-08": { leaveMinutes: 480 },
};
assert.equal(
  markerData("2025-04-03", salary).find((item) => item.kind === "holiday-eve")
    .note,
  "明天开始，休息 3 天",
);
scheduleRanges = [
  {
    start: "2025-04-07",
    end: "2025-04-08",
    schedule: { standardMinutes: 240 },
  },
];
days = {
  "2025-04-07": { leaveMinutes: 240 },
  "2025-04-08": { leaveMinutes: 240 },
};
assert.equal(
  markerData("2025-04-03", salary).find((item) => item.kind === "holiday-eve")
    .note,
  "明天开始，休息 5 天\n含请假 2 天",
);
scheduleRanges = [];
days = {};
assert.equal(
  markerData("2025-04-03", salary).find((item) => item.kind === "holiday-eve")
    .note,
  "明天开始，休息 3 天",
);
days = Object.fromEntries(
  ["29", "30", "31"].map((day) => [
    "2027-12-" + day,
    { kind: "work", leaveMinutes: 480 },
  ]),
);
assert.equal(
  markerData("2027-12-28", salary).find((item) => item.kind === "holiday-eve")
    .note,
  "明天开始，至少休息 3 天\n含请假 3 天",
);
days = { "2025-04-03": { leaveMinutes: 480 } };
assert.equal(
  markerData("2025-04-02", salary).find((item) => item.kind === "holiday-eve")
    .note,
  "明天开始，休息 4 天\n含请假 1 天",
);
assert.ok(
  !markerData("2025-04-03", salary).some((item) => item.kind === "holiday-eve"),
);
// Exercise real consecutive-day counts on both sides of every title boundary.
for (const [count, title] of [
  [2, null],
  [3, "小长假前夕"],
  [4, "小长假前夕"],
  [5, "长假前夕"],
  [6, "长假前夕"],
  [7, "长假前夕"],
  [8, "度假前夕"],
  [9, "度假前夕"],
]) {
  days = {};
  const cursor = realm.C.localDate("2026-11-02");
  for (let index = 1; index <= count + 1; index++) {
    cursor.setDate(cursor.getDate() + 1);
    days[realm.C.dateKey(cursor)] = { kind: index <= count ? "rest" : "work" };
  }
  const event = markerData("2026-11-02", salary).find(
    (item) => item.kind === "holiday-eve",
  );
  const countdown = realm.C.nextHolidayCountdown(
    "2026-11-02",
    "2026-11-03",
    days,
    realm.isFullLeave,
  );
  assert.equal(countdown?.date, title ? "2026-11-03" : undefined);
  if (title) assert.equal(countdown.workdays, 0);
  if (title === null) assert.equal(event, undefined);
  else {
    assert.equal(event.label, title, String(count));
    assert.ok(render([event]).includes(title));
    const html = drawMarkers("2026-11-02", salary).html;
    assert.ok(html.includes('aria-label="' + title + '"'));
    assert.ok(
      decode(html.match(/data-date-marker-hint="([^"]*)"/)[1]).startsWith(
        title + " · ",
      ),
    );
  }
}
days = {};
for (language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  employmentDate = "2026-01-01";
  const events = [
    ...markerData("2026-12-22", salary),
    ...markerData("2026-08-07", salary),
    ...markerData("2026-04-30", salary),
    ...markerData("2026-04-10", salary).filter(
      (item) => item.kind === "milestone",
    ),
  ];
  assert.equal(readCalendarMarkers(JSON.stringify(events)).length, 4);
  const html = render(events);
  assert.equal((html.match(/<section /g) || []).length, 4);
  for (const item of events) {
    assert.ok(
      html.includes(escape(item.label).replace(/'/g, "&#x27;")),
      language + ": " + item.kind,
    );
    assert.ok(html.includes(escape(item.note).replace(/'/g, "&#x27;")));
  }
  assert.ok(!html.includes("calendarMarker."));
  for (const icon of ["dumpling", "bubble-tea-2", "beach", "trophy"])
    assert.ok(html.includes('<use href="#icon-' + icon + '"'));
  assert.doesNotMatch(html, /🥟|🧋|🏖|🏆/);
}
language = "zh-CN";
for (const [date, icon] of [
  ["2026-12-22", "dumpling"],
  ["2026-08-07", "bubble-tea-2"],
  ["2026-04-30", "beach"],
  ["2026-04-10", "trophy"],
]) {
  const html = drawMarkers(date, salary).html;
  assert.ok(html.includes('<use href="#icon-' + icon + '"'), date);
  assert.doesNotMatch(html, /<text\b|🥟|🧋|🏖|🏆/);
}
assert.ok(render(milestone).includes('dateTime="2026-01-01"'));
assert.ok(render(milestone).includes("自然日累计，含入职当天"));
assert.equal(
  readCalendarMarkers(JSON.stringify([{ ...winter[0], note: {} }])),
  undefined,
);

// All badges share one fixed slot; the copied first icon closes the scroll loop.
employmentDate = "2026-04-30";
const drawing = drawMarkers(employmentDate, eveSalary);
assert.ok(drawing.html.includes('data-count="3"'));
const icons = drawing.html.match(/<svg .*?<\/svg>/g);
assert.equal(icons.length, 4);
assert.equal(icons[0], icons.at(-1));
batchMode = true;
const batchDrawing = drawMarkers(employmentDate, eveSalary);
assert.equal(
  batchDrawing.html,
  '<span class="date-markers date-marker-spacer" aria-hidden="true"></span>',
  "Batch editing preserves only the marker slot's layout",
);
assert.equal(
  batchDrawing.label,
  "",
  "Hidden date markers do not remain in the date's accessible label",
);
assert.equal(
  drawMarkers("2026-04-28", eveSalary).html,
  "",
  "A date without markers gains no slot during batch editing",
);
for (const date of [employmentDate, "2026-04-28"]) {
  const eligible = drawMarkers(date, eveSalary, true);
  assert.match(eligible.html, /class="date-markers batch-date-checkbox"/);
  assert.match(
    eligible.html,
    /class="batch-checkbox-outline" href="#icon-square-rounded-check"/,
  );
  assert.match(
    eligible.html,
    /class="batch-checkbox-filled" href="#icon-square-rounded-check-filled"/,
  );
  assert.equal(eligible.label, "");
  const cutoff = drawMarkers(date, eveSalary, true, true);
  assert.match(cutoff.html, /class="date-markers batch-date-cutoff"/);
  assert.equal(cutoff.label, "");
}
batchMode = false;
assert.equal(
  drawMarkers(employmentDate, eveSalary).html,
  drawing.html,
  "Leaving batch editing restores the normal date markers",
);
employmentDate = "";
const single = drawMarkers("2026-12-22", salary);
assert.ok(single.html.includes('data-count="1"'));
assert.equal((single.html.match(/<svg /g) || []).length, 1);
// Exercise the old hint's actual admission guard to prevent two popups.
const popover = read("assets/js/ui/popover.js");
let legacyTimers = 0;
const legacy = {
  WorkTimeApp: { ui: { popover: {} } },
  close() {},
  target: null,
  openedByClick: false,
  setTimeout() {
    legacyTimers++;
  },
};
const legacyOpenStart = popover.indexOf("  const clickTrigger =");
const legacyOpenEnd = popover.indexOf(
  "  WorkTimeApp.ui.popover.dismissHint",
  legacyOpenStart,
);
assert(legacyOpenStart >= 0 && legacyOpenEnd > legacyOpenStart);
vm.runInNewContext(popover.slice(legacyOpenStart, legacyOpenEnd), legacy);
legacy.open({
  matches: (selector) => selector.split(",").includes(".date-markers"),
});
assert.equal(legacyTimers, 0);
const owner = read("src/workspace/CalendarSourceHint.tsx");
assert.ok(owner.includes('from "antd/es/tooltip"'));
assert.ok(owner.includes(".date-markers[data-date-marker-hint]"));
assert.ok(owner.includes('document.addEventListener("pointerup", pointerup)'));
assert.ok(owner.includes('document.addEventListener("focusin", open)'));
const compiledOwner = ts.transpileModule(owner, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
class TestNode {}
class TestPointer {
  constructor(pointerType) {
    this.pointerType = pointerType;
    this.target = new TestNode();
  }
}
let closed = 0;
const leaveRealm = {
  PointerEvent: TestPointer,
  Node: TestNode,
  target: { contains: () => true },
  close: () => {
    closed++;
  },
};
vm.runInNewContext(
  compiledOwner.slice(
    compiledOwner.indexOf("function leave("),
    compiledOwner.indexOf("function keydown("),
  ),
  leaveRealm,
);
leaveRealm.leave(new TestPointer("touch"));
assert.equal(
  closed,
  0,
  "Touch pointer-out must not immediately dismiss a just-opened marker tooltip",
);
leaveRealm.leave(new TestPointer("mouse"));
assert.equal(closed, 1, "Mouse leave continues to dismiss the tooltip");
console.log(
  "Calendar marker Ant Tooltip: structured payday/anniversary data, coincident events, leap dates, six-locale React layout, escaping/fallback and native-popup exclusion verified without a browser.",
);
