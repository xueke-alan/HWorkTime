"use strict";
// Run the calendar domain and generated date service without DOM or a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const {
  publishedAssetVersions,
} = require("../../lib/published-asset-versions.cjs");
const root = path.resolve(
  process.argv[2] || path.resolve(__dirname, "../../.."),
);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const realm = vm.createContext({
  WorkTimeApp: { data: {}, domain: {}, services: {} },
});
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
const { calendar, time } = realm.WorkTimeApp.domain;
const { calendarSeason } = realm.WorkTimeApp.services.dateInfo;
const { Solar } = require(path.join(root, "assets/vendor/lunar.js"));
for (let year = 1900; year <= 2100; year++) {
  let found = 0;
  for (const [month, first, last, term, kind] of [
    [8, 6, 9, "立秋", "autumn-tea"],
    [12, 20, 23, "冬至", "winter-solstice"],
  ])
    for (let day = first; day <= last; day++) {
      const solar = Solar.fromYmd(year, month, day);
      const expected = solar.getLunar().getJieQi() === term ? kind : null;
      assert.equal(calendarSeason(solar.toYmd()), expected, solar.toYmd());
      if (expected) found++;
    }
  assert.equal(found, 2, year + ": both terms must occur exactly once");
}
for (const date of ["1899-12-22", "2101-08-07", "2026-01-01"])
  assert.equal(calendarSeason(date), null);
assert.equal(calendarSeason("2024-12-21"), "winter-solstice");
assert.equal(calendarSeason("2026-12-22"), "winter-solstice");
assert.equal(calendarSeason("1900-08-08"), "autumn-tea");

const eve = calendar.isLongHolidayEve;
assert.equal(eve("2026-04-03"), true, "Three-day Qingming break");
assert.equal(eve("2026-04-30"), true, "Cross-month Labour Day break");
assert.equal(eve("2026-02-14"), true, "Makeup Saturday before Spring Festival");
assert.equal(eve("2026-02-13"), false, "The next day is a makeup workday");
assert.equal(eve("2026-11-13"), false, "An ordinary weekend is only two days");
assert.equal(eve("2026-05-01"), false, "A rest day is not the last workday");
assert.equal(eve("2026-04-03", { "2026-04-03": { kind: "rest" } }), false);
assert.equal(eve("2026-04-03", { "2026-04-05": { kind: "work" } }), false);
assert.equal(eve("2026-11-13", { "2026-11-16": { kind: "rest" } }), true);
assert.equal(eve("2026-11-12", { "2026-11-13": { kind: "rest" } }), true);
assert.equal(
  eve("2022-12-30"),
  true,
  "Known calendar crosses the year boundary",
);
assert.equal(eve("2027-12-31"), false, "Unknown next year is not inferred");
assert.equal(
  eve("2030-04-30"),
  false,
  "Unknown holiday calendar is not inferred",
);
assert.equal(eve("invalid"), false);
// Use the real full-day leave predicate and date-specific schedule lookup.
const state = {
  settings: { standardMinutes: 480 },
  days: {},
  scheduleRanges: [],
};
realm.getState = () => state;
realm.C = realm.WorkTimeApp.domain.schedule;
const presentation = read("assets/js/ui/presentation.js");
vm.runInContext(
  presentation.slice(
    presentation.indexOf("  function isFullLeave("),
    presentation.indexOf("  function timeAnomaly("),
  ),
  realm,
);
const breakAt = (date, days = {}) =>
  calendar.longHolidayBreak(date, days, realm.isFullLeave);
const checkBreak = (date, days, total, leave, complete = true) => {
  const actual = breakAt(date, days);
  assert.ok(actual, date);
  assert.equal(actual.days, total, date + ": total days");
  assert.equal(actual.leaveDays, leave, date + ": full-day leave count");
  assert.equal(actual.complete, complete, date + ": calendar coverage");
};
const twoDaysLeave = {
  "2025-04-07": { leaveMinutes: 480 },
  "2025-04-08": { leaveMinutes: 480 },
};
checkBreak("2025-04-03", {}, 3, 0);
checkBreak("2025-04-03", twoDaysLeave, 5, 2);
checkBreak(
  "2025-04-03",
  { ...twoDaysLeave, "2025-04-05": { leaveMinutes: 480 } },
  5,
  2,
);
assert.equal(
  breakAt("2025-04-07", twoDaysLeave),
  null,
  "No eve badge on full-day leave itself",
);
checkBreak(
  "2025-04-03",
  { "2025-04-07": { leaveMinutes: 240 }, "2025-04-08": { leaveMinutes: 480 } },
  3,
  0,
);
checkBreak("2025-04-02", { "2025-04-03": { leaveMinutes: 480 } }, 4, 1);
checkBreak("2025-04-11", { "2025-04-14": { leaveMinutes: 480 } }, 3, 1);
checkBreak(
  "2022-12-30",
  { "2023-01-03": { leaveMinutes: 480 }, "2023-01-04": { leaveMinutes: 480 } },
  5,
  2,
);
state.scheduleRanges = [
  {
    start: "2025-04-07",
    end: "2025-04-08",
    schedule: { standardMinutes: 240 },
  },
];
checkBreak(
  "2025-04-03",
  { "2025-04-07": { leaveMinutes: 240 }, "2025-04-08": { leaveMinutes: 240 } },
  5,
  2,
);
state.scheduleRanges = [];
const yearEndLeave = Object.fromEntries(
  ["29", "30", "31"].map((day) => [
    "2027-12-" + day,
    { kind: "work", leaveMinutes: 480 },
  ]),
);
checkBreak("2027-12-28", yearEndLeave, 3, 3, false);
assert.equal(breakAt("2027-12-30", yearEndLeave), null);
const countdown = (today, through, days = {}) =>
  calendar.nextHolidayCountdown(today, through, days, realm.isFullLeave);
assert.equal(countdown("2027-12-31", "2028-01-31"), null);
assert.equal(countdown("2025-04-04", "2025-04-06"), null);
assert.equal(countdown("2025-04-03", "2025-04-30").date, "2025-04-04");
assert.equal(
  countdown("2025-04-02", "2025-04-30", {
    "2025-04-03": { leaveMinutes: 240 },
  }).workdays,
  1,
);
// Overtime splits the five-day break into one day off and a new three-day break.
const split = { ...twoDaysLeave, "2025-04-05": { plannedOvertime: true } };
assert.equal(breakAt("2025-04-03", split), null);
checkBreak("2025-04-05", split, 3, 2);
const afterSplit = countdown("2025-04-03", "2025-04-30", split);
assert.equal(afterSplit.date, "2025-04-06");
assert.equal(afterSplit.workdays, 1);
assert.equal(countdown("2025-04-05", "2025-04-30", split).workdays, 0);
assert.equal(
  countdown("2025-04-03", "2025-04-30", {
    ...twoDaysLeave,
    "2025-04-06": { plannedOvertime: true },
  }),
  null,
);
assert.equal(time.employmentDay("2024-02-29", "2024-06-07").days, 100);
assert.equal(time.employmentDay("2026-01-01", "2026-01-01").days, 1);
assert.equal(time.employmentDay("2026-01-01", "2025-12-31").started, false);
assert.equal(time.employmentDay("", "2026-04-10"), null);

const css = postcss.parse(read("assets/css/calendar.css"));
const declaration = (rule, property) =>
  rule.nodes.find((node) => node.prop === property)?.value;
for (let count = 2; count <= 6; count++) {
  let animation;
  css.walkRules(
    `body .calendar .date-marker-track[data-count="${count}"]`,
    (rule) => {
      animation = declaration(rule, "animation");
    },
  );
  assert.equal(
    animation,
    `date-marker-scroll-${count} ${count * 3}s ease-in-out infinite`,
  );
  let cycle;
  css.walkAtRules("keyframes", (rule) => {
    if (rule.params === `date-marker-scroll-${count}`) cycle = rule;
  });
  assert.ok(cycle);
  for (let index = 0; index < count; index++) {
    const frame = cycle.nodes[index];
    const stops = frame.selector.split(",").map(parseFloat);
    assert.equal(
      declaration(frame, "transform"),
      `translateY(-${index * 100}%)`,
    );
    assert.ok(Math.abs((stops[0] * count) / 100 - index) < 0.000001);
    assert.ok(Math.abs((stops[1] * count) / 100 - index - 0.9) < 0.000001);
  }
  assert.equal(
    declaration(cycle.nodes.at(-1), "transform"),
    `translateY(-${count * 100}%)`,
  );
}
let paused = false;
const conditionalMarkers = [];
css.walkAtRules("media", (rule) => {
  if (!rule.params.includes("prefers-reduced-motion")) return;
  rule.walkRules((child) => {
    if (child.selector.includes(".date-marker-track"))
      conditionalMarkers.push(child.selector);
  });
});
assert.deepEqual(conditionalMarkers, [], "Date-marker scrolling is unchanged");
css.walkRules((rule) => {
  if (
    rule.selector ===
    ".calendar-navigation-columns > #calendar .date-marker-track"
  )
    paused = declaration(rule, "animation-play-state") === "paused";
});
assert.ok(paused, "Month navigation freezes the live marker track");
const app = read("assets/js/app.js");
const calendarCore = app.slice(
  app.indexOf("const calendarUI ="),
  app.indexOf("lifecycle.defer(() => calendarUI.dispose()"),
);
assert.ok(
  calendarCore.includes("longHolidayBreak: D.calendar.longHolidayBreak"),
);
assert.ok(calendarCore.includes("employmentDay: D.time.employmentDay"));
assert.ok(
  calendarCore.includes(
    "nextHolidayCountdown: D.calendar.nextHolidayCountdown",
  ),
);
if (process.argv[2]) {
  // Verify the active published bundles and their cache versions, not just copies
  // of the editable source files included in the site directory.
  const { createHash } = require("node:crypto");
  const versions = publishedAssetVersions(read("assets/js/site.js"));
  for (const file of [
    "assets/js/ui/date-runtime.min.js",
    "assets/js/ui/core-runtime.min.js",
    "assets/js/ui/startup-runtime.min.js",
    "assets/js/ui/view-runtime.min.js",
    "assets/css/site-runtime.css",
  ]) {
    const content = fs.readFileSync(path.join(root, file));
    assert.equal(
      versions[file],
      createHash("sha256").update(content).digest("hex").slice(0, 16),
      file + ": published version must match the final content",
    );
  }
  assert.ok(
    read("assets/js/ui/date-runtime.min.js").includes("calendarSeason"),
  );
  assert.ok(
    read("assets/js/ui/core-runtime.min.js").includes("isLongHolidayEve"),
  );
  assert.ok(
    read("assets/js/ui/startup-runtime.min.js").includes("longHolidayBreak"),
  );
  assert.ok(
    read("assets/js/ui/view-runtime.min.js").includes("date-marker-track"),
  );
  assert.ok(
    read("assets/js/ui/core-runtime.min.js").includes("nextHolidayCountdown"),
  );
  assert.ok(
    read("assets/js/ui/view-runtime.min.js").includes("day-break-countdown"),
  );
  assert.ok(
    read("assets/css/site-runtime.css").includes(".day-break-countdown"),
  );
  for (let count = 2; count <= 6; count++)
    assert.ok(
      read("assets/css/site.css").includes("date-marker-scroll-" + count),
    );
  const workspaceFiles = fs.readdirSync(path.join(root, "workspace/assets"));
  assert.ok(
    workspaceFiles.some(
      (file) =>
        file.endsWith(".js") &&
        read("workspace/assets/" + file).includes('"winter-solstice"'),
    ),
    "React marker details must be present in the published workspace",
  );
  const locales = vm.createContext({ WorkTimeApp: { data: {} } });
  for (const language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    vm.runInContext(
      read("assets/js/locales/runtime/" + language + ".js"),
      locales,
    );
    for (const kind of [
      "winter-solstice",
      "autumn-tea",
      "holiday-eve",
      "milestone",
    ])
      for (const suffix of ["", "Note"])
        assert.equal(
          typeof locales.WorkTimeApp.data.locales[language][
            "calendarMarker." + kind + suffix
          ],
          "string",
          language + ": published event translation",
        );
  }
  const version = require("../../../package.json").version;
  assert.ok(
    read("offline-shell.js").includes("worktime-shell-" + version + "-"),
  );
  console.log(
    "Published bundles, React marker content, offline cache version and content hashes verified.",
  );
}
console.log(
  "Calendar events: 1900–2100 solar terms, holiday/makeup/manual/year boundaries, calendar-day counting and 2–6 item CSS scroll cycles verified without a browser.",
);
