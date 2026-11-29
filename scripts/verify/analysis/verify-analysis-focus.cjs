"use strict";
// Verify representative selection with real domain records, without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../../.."));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const app = { data: {}, domain: {} };
const realm = vm.createContext({ WorkTimeApp: app });
for (const file of [
  "assets/data/calendars.js",
  "assets/data/major-festivals.js",
  "assets/data/struggle-days.js",
  ...["time", "state", "calendar", "records", "schedule", "statistics"].map(
    (name) => "assets/js/domain/" + name + ".js",
  ),
])
  vm.runInContext(read(file), realm);
const { selectAnalysisFocusDays: select, monthlyAnalysis } =
  app.domain.statistics;
const date = (n) => "2026-11-" + String(n).padStart(2, "0");
const day = (n, fields = {}) =>
  Object.freeze({
    date: date(n),
    start: 510,
    end: 1080,
    minutes: 480,
    overtime: 0,
    consecutiveDays: 0,
    work: true,
    holiday: false,
    ...fields,
  });
const normalize = (value) => JSON.parse(JSON.stringify(value));
const dates = (days) => Array.from(select(days), (item) => item.date);
const baseline = [1, 2, 3, 4, 5].map((n) => day(n));
const overnight = day(21, {
  end: 1530,
  overtime: 750,
  minutes: 900,
});
const otherOvernight = day(22, { end: 1500, overtime: 600, minutes: 850 });
const sameDay = day(19, { end: 1268, overtime: 210, minutes: 623 });
const unusual = day(17, { start: 600, end: 990, minutes: 300, overtime: -180 });
const sample = Object.freeze([
  ...baseline,
  overnight,
  otherOvernight,
  sameDay,
  unusual,
]);
const before = JSON.stringify(sample);
assert.deepEqual(normalize(select(sample)), [
  { date: date(21), reason: "overnight" },
  { date: date(19), reason: "overtime" },
  {
    date: date(17),
    reason: "routine",
    deviationMinutes: 180,
    routineClock: "both",
  },
]);
assert.equal(
  JSON.stringify(sample),
  before,
  "Selection does not reorder or mutate domain data",
);
assert.deepEqual(
  dates([...sample].reverse()),
  dates(sample),
  "Source insertion order does not affect results",
);
assert.deepEqual(
  dates([...sample, overnight]),
  dates(sample),
  "A record appears only once by its owning date",
);
assert.deepEqual(dates([]), []);
assert.deepEqual(dates([sameDay]), [date(19)]);
assert.deepEqual(dates([overnight, sameDay]), [date(21), date(19)]);
assert.deepEqual(
  dates([otherOvernight, overnight]),
  [date(21), date(22)],
  "Missing categories are filled by remaining workload",
);
assert.deepEqual(
  dates([sameDay, ...baseline, unusual]),
  [date(19), date(17), date(5)],
  "Months without cross-day work still select diverse representatives",
);
const rest = day(27, { work: false, overtime: 480 });
const holiday = day(28, {
  work: false,
  holiday: true,
  overtime: 540,
  minutes: 540,
});
assert.deepEqual(
  normalize(select([rest, holiday, { ...overnight, work: false }])),
  [],
  "Rest days and holidays cannot qualify through hours, overnight work or fallback",
);
const sixth = day(6, { work: false, consecutiveDays: 6, overtime: 900 });
const seventh = day(7, { work: false, consecutiveDays: 7, overtime: 480 });
const eighth = day(8, { work: false, consecutiveDays: 8, overtime: 1 });
assert.deepEqual(normalize(select([sixth, seventh, eighth])), [
  { date: date(8), reason: "streak" },
]);
const fourteenth = day(14, { work: false, consecutiveDays: 14 });
const separateRun = day(23, { work: false, consecutiveDays: 7 });
assert.deepEqual(
  normalize(select([fourteenth, seventh, eighth, separateRun])),
  [
    { date: date(14), reason: "streak" },
    { date: date(23), reason: "streak" },
  ],
  "Only the longest rest-day attendance count in each continuous run is recommended",
);
assert.deepEqual(
  dates([separateRun, eighth, seventh, fourteenth]),
  dates([fourteenth, seventh, eighth, separateRun]),
  "Streak deduplication is independent of input order",
);
assert.deepEqual(
  normalize(select([...sample, seventh])),
  [
    { date: date(21), reason: "overnight" },
    { date: date(19), reason: "overtime" },
    { date: date(7), reason: "streak" },
  ],
  "A qualifying rest-day streak competes for one of the three focus slots",
);
assert.equal(
  select([day(1, { end: 1440 }), sameDay])[0].reason,
  "overnight",
  "An exact midnight ending is cross-day",
);
assert.equal(select([day(1, { end: 1439 })])[0].reason, "fallback");

// Median deviation is bidirectional, uses both clocks, and has a sample/size floor.
for (const fields of [
  { start: 540 },
  { start: 480 },
  { end: 1110 },
  { end: 1050 },
  { start: 525, end: 1095 },
]) {
  const selected = select([...baseline, day(17, fields)]);
  assert.equal(selected[0].date, date(17));
  assert.equal(selected[0].reason, "routine");
  assert.equal(selected[0].deviationMinutes, 30);
  assert.equal(
    selected[0].routineClock,
    fields.start && fields.end ? "both" : fields.start ? "start" : "end",
  );
}
for (const [fields, clock] of [
  [{ start: 570, end: 1090 }, "start"],
  [{ start: 520, end: 1140 }, "end"],
])
  assert.equal(select([...baseline, day(17, fields)])[0].routineClock, clock);
assert.ok(
  select([...baseline, day(17, { end: 1109 })]).every(
    (item) => item.reason !== "routine",
  ),
);
assert.ok(
  select([day(1), day(2, { end: 1200 })]).every(
    (item) => item.reason !== "routine",
  ),
  "Two workdays do not establish a routine",
);
assert.equal(
  select([day(1), day(2), day(3, { start: 570 })])[0].reason,
  "routine",
);
assert.equal(
  select([
    day(1, { start: 510 }),
    day(2, { start: 511 }),
    day(3, { start: 512 }),
    day(4, { start: 600 }),
  ])[0].deviationMinutes,
  88.5,
  "Even-sized samples use the average of their two middle clock values",
);
assert.deepEqual(
  dates([day(1), day(2), day(3)]),
  [date(3), date(2), date(1)],
  "No overtime or deviation falls back to newest equal-workload records",
);
assert.equal(
  dates([day(1), day(2, { overtime: -60 })])[0],
  date(2),
  "Negative overtime is clamped to zero for workload comparisons",
);
const ties = [
  day(10, { overtime: 100, minutes: 500, end: 1100 }),
  day(11, { overtime: 100, minutes: 600, end: 1050 }),
  day(12, { overtime: 100, minutes: 600, end: 1200 }),
  day(13, { overtime: 100, minutes: 600, end: 1200 }),
];
for (let index = 0; index < ties.length - 1; index++)
  assert.deepEqual(
    dates(ties.slice(index, index + 2)),
    [date(11 + index), date(10 + index)],
    "Workday ties compare effective hours, end time, then newest date",
  );

// The selector consumes observed days, never chart-only plans or carry-ins.
const state = app.domain.state.defaultState();
state.settings.configured = true;
const record = (key, end, nextDay = false, kind = "work") => ({
  kind,
  oa: {
    date: key,
    start: "08:30",
    end,
    nextDay,
    status: "complete",
    source: "test",
    raw: "",
  },
});
state.days = {
  "2026-10-31": record("2026-10-31", "06:00", true),
  [date(19)]: record(date(19), "21:08"),
  [date(21)]: record(date(21), "01:00", true, "rest"),
  [date(25)]: record(date(25), ""),
  [date(30)]: {
    kind: "rest",
    actual: {
      start: "08:30",
      end: "05:00",
      nextDay: true,
      effectiveMinutes: null,
    },
  },
};
let analysis = monthlyAnalysis(state, "2026-11", "2026-11-29", true);
assert.equal(analysis.carryIn.length, 1);
assert.ok(analysis.chartDays.some((item) => item.date === date(30)));
assert.deepEqual(dates(analysis.days), [date(19)]);
const observedDays = JSON.stringify(analysis.days);
select(analysis.days);
assert.equal(JSON.stringify(analysis.days), observedDays);
analysis = monthlyAnalysis(state, "2026-11", "2026-12-01", true);
assert.equal(
  dates(analysis.days).filter((key) => key === date(30)).length,
  0,
  "An isolated rest-day overnight record remains ineligible at month end",
);
const december = monthlyAnalysis(state, "2026-12", "2026-12-01", true);
assert.equal(december.carryIn.length, 1);
assert.deepEqual(
  dates(december.days),
  [],
  "The continuation creates no new December focus date",
);

// Real attendance, including ordinary eight-hour days, seeds streaks across
// months/years. Missing, incomplete and zero-length records interrupt them.
for (const [month, previousDates, target] of [
  [
    "2026-11",
    [26, 27, 28, 29, 30, 31].map((n) => `2026-10-${n}`),
    "2026-11-01",
  ],
  [
    "2027-01",
    [26, 27, 28, 29, 30, 31].map((n) => `2026-12-${n}`),
    "2027-01-01",
  ],
  [
    "2028-03",
    [24, 25, 26, 27, 28, 29].map((n) => `2028-02-${n}`),
    "2028-03-01",
  ],
]) {
  const input = app.domain.state.defaultState();
  input.settings.configured = true;
  for (const key of previousDates) input.days[key] = record(key, "17:30");
  input.days[target] = record(target, "17:30", false, "rest");
  const readAnalysis = (manual = true, options = {}) =>
    monthlyAnalysis(input, month, target, manual, options);
  assert.equal(readAnalysis().days[0].consecutiveDays, 7);
  assert.deepEqual(normalize(select(readAnalysis().days)), [
    { date: target, reason: "streak" },
  ]);
  const next = target.slice(0, 8) + "02";
  input.days[next] = record(next, "17:30", false, "rest");
  const continued = monthlyAnalysis(input, month, next, true);
  assert.deepEqual(
    normalize(select(continued.days)),
    [{ date: next, reason: "streak" }],
    "A cross-month streak contributes just its longest candidate",
  );
  delete input.days[next];
  for (const broken of [
    undefined,
    record(previousDates[2], ""),
    record(previousDates[2], "08:30"),
  ]) {
    input.days[previousDates[2]] = broken;
    assert.equal(readAnalysis().days[0].consecutiveDays, 4);
    assert.deepEqual(dates(readAnalysis().days), []);
  }
  input.days[previousDates[2]] = record(previousDates[2], "17:30");
  input.days[previousDates[2]] = {
    kind: "work",
    actual: { start: "08:30", end: "17:30", nextDay: false },
  };
  assert.equal(readAnalysis().days[0].consecutiveDays, 7);
  assert.equal(readAnalysis(false).days[0].consecutiveDays, 4);
  input.days[previousDates[5]] = record(previousDates[5], "00:30", true);
  assert.equal(
    readAnalysis().days[0].consecutiveDays,
    7,
    "Overnight attendance counts once",
  );
  input.days[target] = record(target, "17:30", false, "work");
  assert.equal(
    readAnalysis(true, { workdaysOnly: true }).days[0].consecutiveDays,
    7,
  );
  const planned = monthlyAnalysis(input, month, previousDates[5], true);
  assert.equal(planned.days.length, 0);
}

const locales = Object.fromEntries(
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].map((language) => [
    language,
    {},
  ]),
);
vm.runInNewContext(read("assets/js/locales/additions.js"), {
  WorkTimeApp: { data: { locales } },
});
for (const [language, messages] of Object.entries(locales)) {
  for (const key of ["focusReasonOvernight", "focusReasonOvertime"])
    assert.ok(
      messages["analysis." + key].includes("{value}"),
      language + ": " + key,
    );
  for (const token of ["{overtime}", "{hours}"])
    assert.ok(
      messages["analysis.focusReasonWorkload"].includes(token),
      language,
    );
  assert.ok(messages["analysis.sidebarNoFocus"]);
  assert.ok(messages["analysis.focusReasonRoutine"]);
  assert.ok(messages["analysis.focusReasonRoutineStart"]);
  assert.ok(messages["analysis.focusReasonRoutineEnd"]);
  assert.ok(!messages["analysis.focusReasonRoutine"].includes("{value}"));
  assert.ok(messages["analysis.focusReasonConsecutive"].includes("{days}"));
}
assert.equal(
  locales["zh-CN"]["analysis.sidebarNoFocus"],
  "暂无可查看的完整记录",
);
assert.equal(
  locales["zh-CN"]["analysis.focusReasonRoutine"],
  "上下班时间和平时差别较大。",
);
assert.equal(
  locales["zh-CN"]["analysis.focusReasonRoutineStart"],
  "上班时间和平时差别较大。",
);
assert.equal(
  locales["zh-CN"]["analysis.focusReasonRoutineEnd"],
  "下班时间和平时差别较大。",
);
assert.equal(
  locales["zh-CN"]["analysis.focusReasonOvertime"],
  "记录中加班最多，累计 {value}。",
);
assert.equal(
  locales.en["analysis.focusReasonOnly"],
  "The only complete record available.",
);
console.log(
  "Focus-date diversity, rest-day seven-day eligibility, cross-month/year/leap-day attendance, median thresholds, deterministic ties and six-language reasons verified without a browser.",
);
