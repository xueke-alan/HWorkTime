"use strict";
// Verify calendar-date splitting and SVG geometry with the real domain in Node.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../../.."));
const app = { data: {}, domain: {}, ui: {}, i18n: { duration: String } };
const realm = vm.createContext({ WorkTimeApp: app });
for (const file of [
  "assets/data/calendars.js",
  "assets/data/major-festivals.js",
  "assets/data/struggle-days.js",
  ...["time", "state", "calendar", "records", "schedule", "statistics"].map(
    (name) => "assets/js/domain/" + name + ".js",
  ),
  "assets/js/ui/analysis-graphics.js",
])
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), realm);
const graphics = app.ui.createAnalysisGraphics({
  escape: String,
  t: (key) => key,
  number: String,
  date: String,
});
const state = app.domain.state.defaultState();
state.settings.configured = true;
const record = (date, end = "06:00", nextDay = true) => ({
  kind: "work",
  oa: {
    date,
    start: "08:00",
    end,
    nextDay,
    status: "complete",
    source: "test",
    raw: "",
  },
});
function analysis(month, includeManual = true, asOf = "2029-01-01") {
  return {
    ...app.domain.statistics.monthlyAnalysis(state, month, asOf, includeManual),
    referenceStart: 480,
    referenceEnd: 1050,
  };
}
function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]),
  );
}
function draw(data, width = 1000, height = 420) {
  const svg = graphics.chart(data, width, height);
  assert.ok(!/NaN|Infinity/.test(svg));
  const streakTrack = attributes(
    svg.match(/<svg data-key="streak-track"[^>]*>/)[0],
  );
  assert.equal(
    streakTrack.overflow,
    "hidden",
    "Sliding streaks are clipped at the date area, away from the clock labels",
  );
  assert.equal(Number(streakTrack.x), 56);
  assert.equal(Number(streakTrack.width), width - 56);
  assert.equal(streakTrack.viewBox, "56 0 " + (width - 56) + " " + height);
  const bands = [
    ...svg.matchAll(/<rect class="analysis-rest-band"[^>]*>/g),
  ].map(([tag]) => attributes(tag));
  const restDays = data.calendarDays
    .map((day, index) => ({ ...day, index }))
    .filter((day) => !day.work);
  assert.equal(
    bands.length,
    restDays.length,
    "Each rest day has one continuous band",
  );
  bands.forEach((band, index) => {
    const firstWidth = (width - 56) / 30,
      step = (width - 56 - firstWidth) / (data.calendarDays.length - 1),
      dayIndex = restDays[index].index,
      expectedX = dayIndex === 0 ? 56 : 56 + firstWidth + (dayIndex - 1) * step;
    assert.equal(band["data-key"], "rest-" + restDays[index].index);
    assert.equal(
      band["data-state"],
      restDays[index].holiday ? "holiday" : "rest",
    );
    assert.ok(Math.abs(Number(band.x) - expectedX) < 1e-9);
    assert.ok(
      Math.abs(Number(band.width) - (dayIndex === 0 ? firstWidth : step)) <
        1e-9,
    );
    assert.equal(Number(band.y), 18);
    assert.equal(
      Number(band.height),
      height - 76 - 18,
      "The band spans every lane and the spaces between them",
    );
  });
  if (bands.length) {
    assert.ok(
      svg.lastIndexOf('<rect class="analysis-rest-band"') <
        svg.indexOf('<g class="analysis-lane"'),
      "All bands render behind grid lines and records",
    );
  }
  const segments = [
    ...svg.matchAll(/(<g class="analysis-range[^>]*>)([\s\S]*?)<\/g>/g),
  ].map(([, tag, content]) => ({
    ...attributes(tag),
    content,
    line: attributes(
      content.match(/<line class="analysis-connector"[^>]*>/)[0],
    ),
  }));
  assert.equal(
    new Set(segments.map((segment) => segment["data-key"])).size,
    segments.length,
    "Each segment has its own stable animation identity",
  );
  for (const segment of segments) {
    assert.ok(Number(segment.line.y1) >= 18);
    assert.ok(Number(segment.line.y2) <= height - 76);
    assert.ok(Number(segment.line.y2) >= Number(segment.line.y1));
    assert.ok(Number(segment.line.x1) > 56 && Number(segment.line.x1) < width);
  }
  const labels = [
    ...svg.matchAll(
      /<text x="([\d.]+)"[^>]*text-anchor="start">([^<]+)<\/text>/g,
    ),
  ];
  assert.ok(labels.length);
  assert.ok(
    labels.every(
      ([, x, label]) => Number(x) === 0 && !label.includes("nextDay"),
    ),
    "Clock labels align with the cards and never extend past 24:00",
  );
  assert.ok(
    [...svg.matchAll(/data-minute="([\d.]+)"/g)].every(
      ([, minute]) => Number(minute) <= 1440,
    ),
  );
  return { svg, segments };
}
state.days = {
  "2026-11-21": record("2026-11-21"),
  "2026-11-22": record("2026-11-22", "20:00", false),
};
const data = analysis("2026-11");
assert.equal(data.count, 2);
for (const [width, height] of [
  [760, 320],
  [760, 420],
  [1000, 600],
  [1600, 800],
]) {
  const { svg, segments } = draw(data, width, height);
  assert.equal(segments.length, 3);
  assert.ok(svg.includes(">00:00</text>") && svg.includes(">24:00</text>"));
  const midnightGrids = [
    ...svg.matchAll(/<g class="([^"]*)" data-minute="1440">([\s\S]*?)<\/g>/g),
  ];
  assert.equal(
    midnightGrids.length,
    1,
    "Midnight has one horizontal reference",
  );
  assert.ok(midnightGrids[0][1].includes("analysis-grid-reference"));
  const midnightLine = attributes(midnightGrids[0][2].match(/<line[^>]*>/)[0]);
  assert.equal(Number(midnightLine.x1), 56);
  assert.equal(Number(midnightLine.x2), width);
  assert.equal(Number(midnightLine.y1), height - 76);
  assert.equal(Number(midnightLine.y2), height - 76);
  assert.ok(midnightGrids[0][2].includes(">24:00</text>"));
  const primary = segments.find(
    (segment) => segment["data-key"] === "range-2026-11-21",
  );
  const carry = segments.find(
    (segment) => segment["data-key"] === "carry-2026-11-21",
  );
  assert.equal(primary["data-date"], carry["data-date"]);
  assert.equal(carry["data-segment-date"], "2026-11-22");
  assert.equal(
    Number(primary.line.y2),
    height - 76,
    "The original column stops at midnight",
  );
  assert.equal(Number(carry.line.y1), 18, "The next date resumes at 00:00");
  assert.equal(
    Number(carry.line.y2),
    78,
    "The longest continuation ends at the bottom of a fixed 60px band",
  );
  assert.equal(
    Number(primary.line.y1),
    94,
    "The main chart starts after the 60px band and 16px gap",
  );
  assert.ok(svg.includes('class="analysis-axis-break"'));
  const band = svg.match(
    /<g class="analysis-lane" data-lane="carry"[^>]*>([\s\S]*?)<path class="analysis-axis-break"/,
  )[1];
  assert.equal(
    (band.match(/<text /g) || []).length,
    1,
    "Only midnight is labeled before the morning lane's first time",
  );
  assert.ok(band.includes(">00:00</text>"));
  assert.equal((band.match(/<line /g) || []).length, 1);
  assert.ok(!band.includes('data-minute="360"'));
  const axisBreak = attributes(
    svg.match(/<path class="analysis-axis-break"[^>]*>/)[0],
  );
  assert.equal(axisBreak.d, "M11 59l4 -6 M17 59l4 -6");
  assert.ok(svg.includes(">08:00</text>"));
  assert.ok(
    Math.abs(
      Number(carry.line.x1) - Number(primary.line.x1) - (width - 56) / 30,
    ) < 1e-9,
  );
  for (const [segment, key] of [
    [primary, "end-midnight"],
    [carry, "start-midnight"],
  ]) {
    const marker = attributes(
      segment.content.match(
        new RegExp('<path data-key="' + key + '"[^>]*>'),
      )[0],
    );
    assert.ok(marker.class.includes("analysis-midnight"));
    assert.equal(marker.opacity, "1");
    assert.equal(
      marker.d.replace(/M[-\d.]+ [-\d.]+/g, "M"),
      "Ml4 -6 Ml4 -6",
      "Matching double slashes identify both midnight endpoints",
    );
  }
}
for (const [end, minutes] of [
  ["00:01", 1],
  ["06:07", 367],
  ["12:00", 720],
  ["23:59", 1439],
]) {
  state.days = {
    "2026-11-21": record("2026-11-21", end),
    "2026-11-22": record("2026-11-22", "20:00", false),
  };
  const { svg, segments } = draw(analysis("2026-11"));
  const carry = segments.find((segment) =>
    segment.class.includes("is-continuation"),
  );
  const current = segments.find(
    (segment) => segment["data-key"] === "range-2026-11-22",
  );
  assert.equal(
    Number(carry.line.y2),
    78,
    "Even long next-date work stays in its independent compact band",
  );
  assert.ok(Number(current.line.y1) >= 94);
  assert.ok(
    carry["aria-label"].includes(end),
    "The exact departure time remains available in the record details",
  );
  const band = svg.match(
    /<g class="analysis-lane" data-lane="carry"[^>]*>([\s\S]*?)<path class="analysis-axis-break"/,
  )[1];
  assert.ok(!band.includes('data-minute="' + minutes + '"'));
}
state.days = { "2026-11-21": record("2026-11-21", "07:00") };
const morning = draw(analysis("2026-11")).svg;
assert.ok(
  morning.includes(">00:00</text>") && morning.includes(">08:00</text>"),
);
assert.ok(!morning.includes(">07:00</text>"));
assert.ok(!morning.includes('data-minute="420"'));
state.days = {
  "2026-11-20": record("2026-11-20", "01:00"),
  "2026-11-21": record("2026-11-21", "06:00"),
};
const multiple = draw(analysis("2026-11")).segments.filter((segment) =>
  segment.class.includes("is-continuation"),
);
assert.deepEqual(
  multiple.map((segment) => Number(segment.line.y2)),
  [28, 78],
  "All continuations share the compact band's linear scale",
);
state.days = { "2026-11-21": record("2026-11-21", "00:00") };
assert.equal(
  draw(analysis("2026-11")).segments.length,
  1,
  "Exactly midnight needs no zero-length extra segment",
);
assert.ok(
  !draw(analysis("2026-11")).svg.includes('data-lane="carry"'),
  "No zero-duration band is reserved",
);
for (const [origin, month, first] of [
  ["2026-11-30", "2026-12", "2026-12-01"],
  ["2026-12-31", "2027-01", "2027-01-01"],
  ["2028-02-29", "2028-03", "2028-03-01"],
]) {
  state.days = { [origin]: record(origin) };
  const closing = analysis(origin.slice(0, 7));
  assert.ok(
    !draw(closing).svg.includes('data-lane="carry"'),
    "A hidden next-month continuation does not reserve a band",
  );
  assert.equal(
    draw(closing).segments.length,
    1,
    "A month-end continuation is not drawn outside the visible calendar",
  );
  const opening = analysis(month);
  assert.equal(opening.count, 0);
  assert.equal(opening.chartDays.length, 0);
  assert.equal(opening.overtimeMinutes, 0);
  assert.equal(opening.longest.count, 0);
  assert.equal(opening.carryIn.length, 1);
  const { segments } = draw(opening);
  assert.equal(segments.length, 1);
  assert.equal(segments[0]["data-date"], origin);
  assert.equal(segments[0]["data-segment-date"], first);
  assert.equal(Number(segments[0].line.y1), 18);
  assert.equal(Number(segments[0].line.y2), 78);
}
state.days = {
  "2026-11-30": {
    kind: "work",
    actual: { start: "08:00", end: "06:00", nextDay: true },
  },
};
assert.equal(
  analysis("2026-12", false).carryIn.length,
  0,
  "Carry-in respects the manual-record filter",
);
assert.equal(analysis("2026-12", true).carryIn.length, 1);
const future = analysis("2026-11", true, "2026-11-29");
assert.equal(future.count, 0);
assert.ok(draw(future).segments[0].class.includes("is-future"));
state.days = { "2026-11-21": record("2026-11-21", "20:00", false) };
assert.equal(
  (draw(analysis("2026-11")).svg.match(/class="analysis-lane"/g) || []).length,
  2,
  "Ordinary months retain the compact arrival/departure scales",
);
state.days = {};
const holidayMonth = analysis("2026-10");
const calendarDay = (date) =>
  holidayMonth.calendarDays.find((day) => day.date === date);
assert.equal(
  calendarDay("2026-10-01").holiday,
  true,
  "Published holiday dates get the holiday band even without records",
);
assert.equal(
  calendarDay("2026-10-11").holiday,
  false,
  "Ordinary weekends keep the rest-day color",
);
assert.equal(
  calendarDay("2026-10-10").work,
  true,
  "Makeup workdays have no rest-day band",
);
draw(holidayMonth);
const december = analysis("2026-12");
assert.equal(
  december.calendarDays.find((day) => day.date === "2026-12-25").holiday,
  false,
  "Festival names do not imply a published holiday",
);
state.days = { "2026-10-01": { kind: "work" } };
const override = analysis("2026-10");
assert.equal(
  override.calendarDays[0].holiday,
  false,
  "A user workday override removes the holiday band",
);
draw(override);
// Month length may change only the columns after day 1. Check rendered SVG,
// independently of the layout helper, including bands spanning the first day.
for (const width of [760, 1000, 1600]) {
  const firstWidth = (width - 56) / 30,
    firstCenter = 56 + firstWidth / 2;
  for (const month of ["2027-02", "2028-02", "2026-11", "2026-10"]) {
    const base = analysis(month),
      count = base.calendarDays.length,
      step = (width - 56 - firstWidth) / (count - 1),
      edge = (index) =>
        index === 0 ? 56 : 56 + firstWidth + (index - 1) * step,
      chartDays = base.calendarDays.map((day) => ({
        ...day,
        start: 480,
        end: 1200,
        overtime: 60,
      }));
    for (const [start, length] of [
      [0, 3],
      [1, count - 1],
      [count - 1, 1],
    ]) {
      const { svg, segments } = draw(
        {
          ...base,
          chartDays,
          days: chartDays,
          longest: {
            start: base.calendarDays[start].date,
            count: length,
            dates: base.calendarDays
              .slice(start, start + length)
              .map((day) => day.date),
          },
        },
        width,
      );
      const labels = [...svg.matchAll(/<text data-key="date-\d+"[^>]*>/g)].map(
          ([tag]) => attributes(tag),
        ),
        days = [...svg.matchAll(/<svg class="analysis-day[^>]*>/g)].map(
          ([tag]) => attributes(tag),
        ),
        band = attributes(
          svg.match(/<rect class="analysis-longest-band"[^>]*>/)[0],
        ),
        underline = attributes(
          svg.match(/<line class="analysis-longest-underline"[^>]*>/)[0],
        );
      assert.equal(labels.length, count);
      assert.equal(days.length, count);
      assert.equal(
        Number(labels[0].x),
        firstCenter,
        "Day 1 stays fixed across all month lengths",
      );
      for (let index = 0; index < count; index++) {
        const columnWidth = index === 0 ? firstWidth : step,
          center = edge(index) + columnWidth / 2;
        assert.ok(Math.abs(Number(days[index].x) - edge(index)) < 1e-9);
        assert.ok(Math.abs(Number(days[index].width) - columnWidth) < 1e-9);
        assert.ok(Math.abs(Number(labels[index].x) - center) < 1e-9);
        assert.ok(Math.abs(Number(segments[index].line.x1) - center) < 1e-9);
        if (index)
          assert.ok(
            Math.abs(
              Number(days[index - 1].x) +
                Number(days[index - 1].width) -
                Number(days[index].x),
            ) < 1e-9,
          );
      }
      assert.equal(Number(days.at(-1).x) + Number(days.at(-1).width), width);
      assert.ok(Math.abs(Number(band.x) - edge(start)) < 1e-9);
      assert.ok(
        Math.abs(Number(band.width) - (edge(start + length) - edge(start))) <
          1e-9,
      );
      assert.ok(Math.abs(Number(underline.x1) - edge(start)) < 1e-9);
      assert.ok(Math.abs(Number(underline.x2) - edge(start + length)) < 1e-9);
    }
  }
}
console.log(
  "Midnight splitting, matching endpoints, adjacent-day geometry, month/year/leap-day carry-in, statistics and axis alignment verified without a browser.",
);
