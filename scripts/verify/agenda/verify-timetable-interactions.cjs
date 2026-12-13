"use strict";
// Pure date slicing plus the actual gesture controller with fixed geometry.
// No layout engine, network or wall-clock thresholds.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const published = process.argv.includes("--published");
const root = path.resolve(__dirname, "../../..");
const dates = Array.from(
  { length: 7 },
  (_, i) => "2026-12-" + String(i + 7).padStart(2, "0"),
);
const { window } = new JSDOM("<main></main>");
const { document } = window;
const calendar = document.querySelector("main");
const frames = new Map();
let timer = 0,
  parses = 0;
const frame = () => {
  const callbacks = [...frames.values()];
  frames.clear();
  callbacks.forEach((run) => run());
};
const app = {
  domain: {},
  services: {},
  ui: {},
  data: {},
  i18n: { t: (key) => key, date: (date) => date, locale: "en" },
};
const context = vm.createContext({
  WorkTimeApp: app,
  document,
  window,
  innerHeight: 1000,
  innerWidth: 1400,
  AbortController: window.AbortController,
  requestAnimationFrame(run) {
    frames.set(++timer, run);
    return timer;
  },
  cancelAnimationFrame(id) {
    frames.delete(id);
  },
  getComputedStyle: () => ({
    paddingLeft: "0",
    paddingRight: "0",
    paddingBottom: "0",
    borderRadius: "0",
    getPropertyValue: () => "",
  }),
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  Date: class extends Date {
    static parse(value) {
      parses++;
      return Date.parse(value);
    }
  },
});
const load = (file) =>
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
    filename: file,
  });
load("assets/js/domain/time.js");
load("assets/js/domain/agenda.js");
if (published) load("_site/assets/js/ui/agenda-feature.min.js");
else {
  load("assets/js/ui/agenda-timeline-math.js");
  load("assets/js/ui/agenda-timetable.js");
}
const math = app.ui.agendaTimelineMath;
function timed(id, date, start = "09:00", end = "10:00", endDate = date) {
  return { id, date, endDate, start, end, allDay: false };
}
const archive = Array.from({ length: 10000 }, (_, i) =>
  timed(
    String(i),
    new Date(Date.UTC(2017, 0, 1) + (i % 3650) * 86400000)
      .toISOString()
      .slice(0, 10),
  ),
);
function verifyMath() {
  parses = 0;
  const visible = math.slice(archive, dates);
  assert.equal(visible.length, 14);
  assert(
    parses <= 35,
    "Parse at most seven day boundaries and fourteen visible intervals",
  );
  const items = [
    timed("overnight", "2024-02-28", "23:30", "01:00", "2024-02-29"),
    timed("midnight", "2024-02-29", "23:45", "00:00", "2024-03-01"),
    timed("point", "2024-03-01", "10:37", ""),
    timed("multi", "2024-02-27", "22:00", "01:15", "2024-03-02"),
    { ...timed("all-day", "2024-03-01"), allDay: true },
  ];
  const project = (keys) =>
    Array.from(math.slice(items, keys), (s) => [
      s.date,
      s.item.id,
      s.start,
      s.end,
      s.continuesBefore,
      s.continuesAfter,
    ]);
  assert.deepEqual(project([]), []);
  assert.deepEqual(project(["2024-02-29", "2024-03-01"]), [
    ["2024-02-29", "overnight", 0, 60, true, false],
    ["2024-02-29", "midnight", 1425, 1440, false, false],
    ["2024-02-29", "multi", 0, 1440, true, true],
    ["2024-03-01", "point", 637, null, false, false],
    ["2024-03-01", "multi", 0, 1440, true, true],
  ]);
  assert.deepEqual(
    project(["2024-03-01", "2024-02-28"]).map((s) => s[1]),
    ["point", "multi", "overnight", "multi"],
    "Filtered dates preserve input order",
  );
}

async function gestures() {
  window.HTMLElement.prototype.getAnimations = () => [];
  Object.defineProperty(calendar, "clientHeight", { value: 882 });
  for (const date of dates) {
    const card = document.createElement("div");
    card.className = "day";
    card.dataset.date = date;
    card.dataset.agendaWeek = "";
    card.innerHTML = '<span class="daytop"></span>';
    calendar.append(card);
  }
  const saved = [],
    inputs = [],
    created = [],
    points = [];
  let items = archive,
    schedules = 0,
    columns = 0;
  app.ui.agendaTimelineMath = {
    ...math,
    slice(items, days) {
      inputs.push(items.length);
      return math.slice(items, days);
    },
    columns(segments) {
      columns++;
      return math.columns(segments);
    },
  };
  app.ui.popover = { point: (_, p) => points.push(p), clearPointer() {} };
  app.ui.mountTimetable = (host) => ({
    render({ columns }) {
      host.replaceChildren();
      columns.forEach(({ date, events }, index) => {
        const scroll = document.createElement("div");
        scroll.className = "timetable-scroll";
        const column = document.createElement("div");
        column.className = "timetable-column";
        column.dataset.timetableDate = date;
        for (const { id, style } of events) {
          const chip = document.createElement("button");
          chip.className = "timetable-event";
          chip.dataset.timetableDate = date;
          chip.dataset.timetableItem = chip.dataset.agendaEdit = id;
          chip.style.width = style.width;
          chip.style.left = style.left;
          chip.innerHTML =
            '<span class="agenda-chip-time"></span><span data-timetable-resize="end"></span>';
          column.append(chip);
        }
        const left = index * 100;
        const rect = {
          left,
          right: left + 90,
          top: 0,
          bottom: 720,
          width: 90,
          height: 720,
        };
        scroll.getBoundingClientRect = () => rect;
        column.getBoundingClientRect = () => ({
          ...rect,
          top: -scroll.scrollTop,
        });
        scroll.append(column);
        host.append(scroll);
      });
    },
    dispose() {},
  });
  let active = true;
  const api = app.ui.createAgendaTimetable({
    calendar,
    getState: () => ({
      active,
      weeks: 1,
      items,
      get schedules() {
        schedules++;
        return dates.map(() => ({
          workStart: "08:00",
          workEnd: "20:00",
          breaks: [],
        }));
      },
      newItem: null,
    }),
    describe: () => ({}),
    chip: () => '<button><span class="agenda-chip-time"></span></button>',
    create: (fields) => created.push({ ...fields }),
    edit: () => true,
    save(item, date) {
      saved.push([date, item.date, item.start, item.endDate, item.end]);
      items = items.map((i) => (i.id === item.id ? item : i));
    },
    select() {},
  });
  api.render();
  const scroll = calendar.querySelector(".timetable-scroll");
  const surface = scroll.firstElementChild;
  const dispatch = (target, type, y, x = 30, pointerId = 1) => {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, {
      clientX: x,
      clientY: y,
      isPrimary: true,
      pointerId,
      button: 0,
    });
    target.dispatchEvent(event);
  };
  const move = (y, x) => {
    dispatch(document, "pointermove", y, x);
    frame();
  };
  const initial = columns;
  dispatch(surface, "pointerdown", 60);
  move(62);
  assert.equal(points.length, 0);
  move(90);
  const preview = calendar.querySelector(".timetable-preview");
  assert(
    preview && document.body.classList.contains("agenda-timetable-dragging"),
  );
  for (let i = 0; i < 30; i++) move(90 + (i % 6));
  assert.equal(
    columns,
    initial + 1,
    "Only the creation column is arranged for 31 samples in a quarter-hour",
  );
  assert.equal(points.length, 31, "The pointer hint follows every sample");
  assert.equal(calendar.querySelector(".timetable-preview"), preview);
  move(99);
  scroll.scrollTop = 1;
  dispatch(scroll, "scroll");
  move(99);
  assert.equal(
    columns,
    initial + 3,
    "A changed snap step or scroll position invalidates preview geometry",
  );
  // Release outside the initial column before the next scheduled frame.
  dispatch(document, "pointermove", 119);
  dispatch(document, "pointerup", 135, 130);
  assert.deepEqual(created, [
    {
      date: dates[0],
      endDate: dates[0],
      start: "09:00",
      end: "10:15",
      allDay: false,
    },
  ]);
  assert.deepEqual(
    inputs,
    [10000, 1, 1, 1, 1],
    "Preview only slices the moving item",
  );
  assert.equal(schedules, 1, "No schedule lookup while scrolling or dragging");
  assert.equal(
    document.querySelector(".timetable-preview,.timetable-hint"),
    null,
  );
  assert(!document.body.classList.contains("agenda-timetable-dragging"));

  const stamp = "2026-12-07T00:00:00Z";
  const meeting = {
    ...timed("meeting", dates[0], "09:07", "10:02"),
    title: "Review",
    note: "",
    status: "pending",
    createdAt: stamp,
    updatedAt: stamp,
  };
  items = [meeting, timed("colleague", dates[0]), timed("client", dates[1])];
  frame();
  const button = (id) =>
    calendar.querySelector('[data-agenda-edit="' + id + '"]');
  const overlay = () => calendar.querySelector(".is-moving-preview");
  const origin = button("meeting");
  const colleague = button("colleague");
  const client = button("client");
  const before = [colleague.style.width, client.style.width];
  const previous = columns;
  dispatch(origin, "pointerdown", 80);
  move(95, 130);
  const moving = overlay();
  assert.equal(moving.dataset.timetableDate, dates[1]);
  assert.equal(origin.style.visibility, "hidden");
  assert.equal(colleague.style.width, before[1]);
  assert.equal(client.style.width, before[0]);
  assert.equal(
    columns,
    previous + 2,
    "Only origin and destination change lanes",
  );
  move(95, 95);
  assert.equal(overlay(), moving, "Crossing the gutter keeps the preview");
  move(95, 230);
  assert.equal(overlay(), moving, "A single moving node follows the pointer");
  assert.equal(
    client.style.width,
    before[1],
    "Previous destination recovers its lane",
  );
  dispatch(document, "pointerup", 95, 195);
  assert.equal(overlay(), null);
  assert.equal(origin.style.visibility, "");
  assert.equal(colleague.style.width, before[0]);
  assert.deepEqual(saved, [], "A gutter release cancels the move");
  frame();

  dispatch(button("meeting"), "pointerdown", 80);
  move(95, 130);
  dispatch(document, "pointercancel", 95, 130, 2);
  assert(overlay(), "A separate pointer cannot cancel the active drag");
  dispatch(document, "pointercancel", 95, 130);
  assert.equal(overlay(), null);
  assert.deepEqual(saved, []);
  frame();

  // Simulate a release awaiting its animation, then blur and start a new drag.
  let finish;
  const finished = new Promise((resolve) => {
    finish = resolve;
  });
  dispatch(button("meeting"), "pointerdown", 80);
  move(95, 130);
  overlay().getAnimations = () => [{ finished }];
  dispatch(document, "pointerup", 95, 130);
  window.dispatchEvent(new window.Event("blur"));
  frame();
  dispatch(button("meeting"), "pointerdown", 80);
  move(95, 230);
  const latest = overlay();
  assert(latest);
  finish();
  await new Promise(setImmediate);
  assert.equal(
    overlay(),
    latest,
    "A cancelled release cannot settle the next gesture",
  );
  assert.deepEqual(saved, []);
  dispatch(document, "pointerup", 95, 130);
  await new Promise(setImmediate);
  assert.deepEqual(
    saved,
    [[dates[1], dates[1], "09:22", dates[1], "10:17"]],
    "Relative movement preserves off-grid minutes and duration",
  );
  assert.equal(overlay(), null);
  frame();
  const handle = button("meeting").querySelector("[data-timetable-resize]");
  dispatch(handle, "pointerdown", 137, 130);
  move(180, 230);
  assert(document.body.classList.contains("agenda-timetable-resizing"));
  dispatch(document, "pointerup", 180, 230);
  await new Promise(setImmediate);
  assert.deepEqual(
    saved[1],
    [dates[1], dates[1], "09:22", dates[1], "11:00"],
    "A resize snaps the edge but does not change columns",
  );
  assert.equal(saved.length, 2);
  assert.equal(
    document.querySelector(".timetable-preview,.timetable-hint"),
    null,
  );
  assert(!document.body.classList.contains("agenda-timetable-resizing"));
  active = false;
  api.render();
  assert.equal(calendar.querySelector(".agenda-timetable"), null);
  active = true;
  api.render({ animate: false });
  api.render();
  assert(!calendar.querySelector(".agenda-timetable.has-divider-motion"));
  assert(calendar.querySelector(".timetable-scroll"));
  active = false;
  api.render();
  active = true;
  api.render();
  assert(calendar.querySelector(".agenda-timetable.has-divider-motion"));
  api.dispose();
  assert.equal(frames.size, 0);
}
verifyMath();
gestures()
  .then(() => {
    console.log(
      "Timetable · 10,000 items, ≤35 date parses · 31 pointer samples, one column layout · overnight, move, resize and cancellation passed.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => window.close());
