"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

async function verify() {
  const { window } = new JSDOM('<main id="calendar"></main>');
  const { document } = window;
  const calendar = document.querySelector("main");
  calendar.setPointerCapture = () => {};
  calendar.hasPointerCapture = () => false;
  document.timeline = { currentTime: 0 };
  const frames = new Map();
  let serial = 0;
  const app = {
    domain: {},
    i18n: { date: String, t: String },
    ui: { popover: { point() {}, clearPointer() {} } },
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    document,
    window,
    AbortController: window.AbortController,
    innerWidth: 1000,
    innerHeight: 800,
    getComputedStyle: () => ({
      display: "block",
      opacity: "1",
      paddingLeft: "0",
      paddingRight: "0",
      paddingBottom: "0",
      getPropertyValue: () => "",
    }),
    requestAnimationFrame(fn) {
      frames.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  });
  const controller = process.argv.includes("--published")
    ? "_site/assets/js/ui/agenda-feature.min"
    : "assets/js/ui/agenda-drag";
  for (const file of [
    "assets/js/domain/time",
    "assets/js/domain/agenda",
    controller,
  ])
    vm.runInContext(
      fs.readFileSync(path.join(__dirname, "../../..", file + ".js"), "utf8"),
      context,
      { filename: file },
    );
  const rules = app.domain.agenda;
  const dates = Array.from({ length: 42 }, (_, i) =>
    new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10),
  );
  for (const [i, date] of dates.entries()) {
    const card = document.createElement("div");
    card.className = "day";
    card.dataset.date = date;
    card.innerHTML = '<div class="daytop"></div>';
    const x = (i % 7) * 100,
      y = Math.floor(i / 7) * 100;
    card.getBoundingClientRect = () => new window.DOMRect(x, y, 100, 100);
    card.firstChild.getBoundingClientRect = () =>
      new window.DOMRect(x, y, 100, 20);
    Object.defineProperty(card, "offsetWidth", { value: 100 });
    calendar.append(card);
  }
  const chip = document.createElement("button");
  chip.className = "agenda-chip";
  chip.dataset.agendaEdit = "active";
  chip.innerHTML =
    '<span class="agenda-chip-title">Test</span><span data-agenda-resize="end"></span>';
  chip.getBoundingClientRect = () => new window.DOMRect(0, 25, 200, 20);
  calendar.children[1].append(chip);
  const item = {
    id: "active",
    date: dates[0],
    endDate: dates[2],
    start: "21:30",
    end: "00:00",
    allDay: false,
    title: "Test",
    note: "",
    status: "pending",
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  };
  const history = Array.from({ length: 1000 }, (_, i) => ({
    ...item,
    id: String(i),
    date: "2025-01-01",
    endDate: "2025-01-02",
  }));
  const items = [...history, item];
  const state = {
    active: true,
    items,
    dateItems: rules.forDates(items, dates),
  };
  let scans = 0,
    segments = 0,
    saved;
  const original = rules.segments;
  rules.segments = (entries, days) => {
    segments++;
    assert.ok(
      entries.length <= 1,
      "An event spanning multiple dates is not duplicated",
    );
    return original(entries, days);
  };
  const forDates = rules.forDates;
  rules.forDates = (...args) => {
    scans++;
    return forDates(...args);
  };
  const drag = app.ui.createAgendaDrag({
    calendar,
    getState: () => state,
    settle() {},
    notify: assert.fail,
    save(candidate) {
      saved = candidate;
      return true;
    },
  });
  function pointer(type, x, y) {
    const event = new window.MouseEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
    });
    Object.assign(event, { pointerType: "mouse", pointerId: 1 });
    (type === "pointerdown" ? chip.lastChild : document).dispatchEvent(event);
    for (const [id, fn] of [...frames]) {
      frames.delete(id);
      fn(0);
    }
  }
  pointer("pointerdown", 195, 35);
  pointer("pointermove", 350, 35);
  assert.ok(drag.active);
  assert.equal(segments, 6);
  pointer("pointermove", 355, 35);
  pointer("pointermove", 150, 135);
  assert.equal(
    document.querySelectorAll('[data-preview-stage="active"]').length,
    2,
  );
  assert.equal(segments, 6, "Repeated previews reuse the original week lanes");
  assert.equal(scans, 0, "Reuse the calendar date index");
  state.items = items.slice().reverse();
  state.dateItems = null;
  drag.refresh();
  pointer("pointermove", 250, 135);
  pointer("pointermove", 255, 135);
  assert.equal(scans, 1, "Rebuild a missing index once after a data change");
  assert.equal(segments, 12);
  pointer("pointerup", 255, 135);
  await new Promise(setImmediate);
  assert.equal(saved.endDate, dates[10], "Midnight ends remain exclusive");
  assert.equal(scans, 1, "Commit reuses visible events");
  assert.equal(drag.active, false);
  drag.dispose();
  window.close();
  console.log(
    "Agenda resize verified with 1,000 historical entries, cached rows and midnight release.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
