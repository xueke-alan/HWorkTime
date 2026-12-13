"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function assignment(source, property) {
  let implementation;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "AssignmentExpression" &&
      node.left?.property?.name === property
    )
      implementation = source.slice(node.start, node.end);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  assert(implementation, `Agenda runtime contains ${property}`);
  return implementation;
}

const f = fixture();
const published = process.argv.includes("--published");
const source = read(
  published
    ? "_site/assets/js/ui/agenda-feature.min.js"
    : "assets/js/ui/agenda-chip-motion.js",
);
vm.runInContext(assignment(source, "createAgendaChipMotion"), f.context);
const create = (className, parent = f.workspace) => {
  const element = new f.Node("div", { class: className });
  parent.append(element);
  return element;
};
const bounds = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
const calendar = create("calendar");
calendar.rect = bounds(0, 0, 700, 340);
function segment(date, end, x, y, selected = false) {
  const lane = create("agenda-week-lane", calendar);
  const column = create("agenda-lane-content", lane);
  const chip = create("agenda-chip" + (selected ? " is-selected" : ""), column);
  chip.setAttribute("data-agenda-edit", "cross-week");
  Object.assign(chip.dataset, {
    agendaEdit: "cross-week",
    agendaSegmentStart: date,
    agendaSegmentEnd: end,
  });
  chip.rect = bounds(x, y, 90, 20);
  const status = create("agenda-chip-status", chip);
  status.rect = bounds(x + 70, y + 4, 12, 12);
  return { chip, status };
}

const first = segment("2026-12-04", "2026-12-06", 390, 60, true);
const second = segment("2026-12-07", "2026-12-08", 100, 230);
const query = calendar.querySelectorAll.bind(calendar);
calendar.querySelectorAll = (selector) =>
  selector.includes(":not([hidden])")
    ? [first.chip, second.chip].filter((chip) => !chip.hidden)
    : query(selector);
const { weekendChipPlans, weekToFortnightChipPlans } =
  f.app.ui.createAgendaChipMotion({ calendar, document: f.document });
const spanning = {
  id: "cross-week",
  date: "2026-12-04",
  end: "2026-12-07",
  rect: bounds(380, 45, 120, 20),
  parts: [],
};
const saved = [
  spanning,
  {
    id: "cross-week",
    date: "2026-12-07",
    end: "2026-12-08",
    rect: bounds(24, 150, 175, 20),
    parts: [{ key: "agenda-chip-status", rect: bounds(173, 154, 12, 12) }],
  },
];
const timing = { duration: 360, fill: "both" };
const transition = {
  animations: [],
  styles: new Map(),
  inert: new Map(),
  exits: [],
};
let plans = weekendChipPlans(saved, timing, transition);
assert.equal(plans.length, 2);
assert.equal(plans[1].frames[0].transform, "translate(-76px, -80px)");
assert.equal(
  plans[1].frames[0].width,
  "175px",
  "Use the actual second-week segment, even when an older block overlaps",
);
assert(plans.every((plan) => plan.options === timing));
assert(first.chip.classList.contains("is-selected"));

const outgoing = new f.Node("button", {
  id: "old-action",
  "data-agenda-edit": "gone",
});
const old = {
  id: "gone",
  date: "2026-12-05",
  end: "2026-12-05",
  rect: bounds(540, 95, 100, 24),
  parts: [],
  exit: outgoing,
};
old.rect.toJSON = () => ({ ...old.rect });
plans = weekToFortnightChipPlans(
  [...saved, old],
  new Map(),
  timing,
  transition,
);
assert.equal(plans.length, 3);
assert.equal(plans[1].element, second.chip);
assert.equal(plans[1].frames[0].width, "175px");
assert(
  !plans.some((plan) => [first.status, second.status].includes(plan.element)),
  "Status markers inherit the ribbon's right edge",
);
assert.equal(outgoing.id, "");
assert.equal(outgoing.getAttribute("data-agenda-edit"), null);
assert.equal(outgoing.parentElement.getAttribute("aria-hidden"), "true");
assert.equal(outgoing.parentElement.inert, true);

transition.animations = plans.map((plan) =>
  f.app.ui.animationCompat.animate(plan.element, plan.frames, plan.options),
);
const agenda = read("assets/js/ui/agenda.js");
const program = acorn.parse(agenda, { ecmaVersion: "latest" });
const factory = program.body.find(
  (node) => node.expression?.left?.property?.name === "createAgenda",
).expression.right;
const finish = factory.body.body.find(
  (node) => node.id?.name === "finishWeekTransition",
);
Object.assign(f.context, {
  calendar,
  weekTransition: transition,
  timetable: { render() {}, setContentHidden() {} },
  agendaLayout: { settleText() {}, render() {} },
  fitMonthCards() {},
});
vm.runInContext(
  agenda.slice(finish.start, finish.end) + "; finishWeekTransition();",
  f.context,
);
assert(transition.animations.every((effect) => effect.cancelled));
assert.equal(calendar.querySelector(".agenda-chip-view-exits"), null);
assert(first.chip.classList.contains("is-selected"));
console.log(
  "Agenda chip plans verified with matching cross-week segments, anchored status, inert copies and interruption cleanup.",
);
