"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const file = published
  ? "_site/assets/js/ui/agenda-feature.min.js"
  : "assets/js/ui/agenda-view-rules.js";
const app = { ui: {} };
vm.runInNewContext(
  fs.readFileSync(path.join(root, file), "utf8"),
  { WorkTimeApp: app },
  { filename: file },
);
if (published) assert.equal(typeof app.ui.createAgenda, "function");
const { drawerTravelMode, drawerMotion, canUseMonthTransition } =
  app.ui.agendaViewRules;

for (const [next, fullHeight, revealGrip, hasSidebarView, expected] of [
  ["sidebar", false, false, false, "sidebar"],
  ["mini", true, false, false, "sidebar"],
  ["mini", false, false, false, "mini"],
  ["closed", true, false, false, "sidebar"],
  ["closed", false, true, true, "sidebar"],
  ["closed", false, true, false, "mini"],
  ["closed", false, false, true, "mini"],
]) {
  assert.equal(
    drawerTravelMode(next, { fullHeight, revealGrip, hasSidebarView }),
    expected,
    JSON.stringify({ next, fullHeight, revealGrip, hasSidebarView }),
  );
}

const opening = "cubic-bezier(0.22, 1, 0.36, 1)";
const closing = "cubic-bezier(0.4, 0, 0.2, 1)";
for (const [next, from, to, surfaceTop, offsets, duration, easing] of [
  ["sidebar", 900, 103, 103, [797, 0], 460, opening],
  ["mini", 900, 600, 600, [300, 0], 320, opening],
  ["closed", 690, 900, 600, [90, 300], 240, closing],
  ["mini", 690, 600, 600, [90, 0], 320, opening],
  ["closed", undefined, 900, 600, [0, 300], 240, closing],
  ["mini", 0, 580, 600, [0, 0], 320, closing],
  ["mini", 600, 600, 600, [0, 0], 320, closing],
]) {
  assert.deepEqual(
    structuredClone(drawerMotion(next, { from, to, surfaceTop })),
    {
      keyframes: offsets.map((offset) => ({
        transform: `translateY(${offset}px)`,
        clipPath: `inset(var(--agenda-drawer-clip-top) 0px ${offset}px 0px)`,
      })),
      duration,
      easing,
    },
    JSON.stringify({ next, from, to, surfaceTop }),
  );
}

const monthState = {
  active: false,
  monthModePending: false,
  weekView: 0,
  yearMode: false,
  analysisMode: false,
  batchMode: false,
  schedulePreview: false,
  selected: "2026-12-01",
  month: "2026-12",
};
for (const [view, changes, expected] of [
  ["agenda", {}, true],
  ["calendar", {}, false],
  ["calendar", { active: true }, true],
  ["calendar", { monthModePending: true }, true],
  ["analysis", { active: true }, false],
  ["year", { active: true }, false],
  ["agenda", { weekView: 1 }, false],
  ["agenda", { weekView: 2 }, false],
  ["agenda", { weekView: 3 }, false],
  ["agenda", { yearMode: true }, false],
  ["agenda", { analysisMode: true }, false],
  ["agenda", { batchMode: true }, false],
  ["agenda", { schedulePreview: true }, false],
  ["agenda", { selected: "2027-01-01" }, false],
  ["calendar", { monthModePending: true, weekView: 1 }, false],
  ["calendar", { active: true, selected: "2026-11-30" }, false],
]) {
  assert.equal(
    canUseMonthTransition(view, { ...monthState, ...changes }),
    expected,
    JSON.stringify({ view, changes }),
  );
}

console.log(
  `Agenda drawer geometry and month transition rules verified in ${published ? "the published bundle" : "source"}.`,
);
