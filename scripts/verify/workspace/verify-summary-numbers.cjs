"use strict";

// Exercise the number renderer and summary props in Node, without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");

class Node {
  children = [];
  className = "";
  textContent = "";
  dataset = {};
  listeners = new Map();
  style = { setProperty() {}, removeProperty() {} };
  classList = {
    contains: (name) => this.className.split(" ").includes(name),
    add: (...names) => {
      this.className = [...new Set([...this.className.split(" "), ...names])]
        .filter(Boolean)
        .join(" ");
    },
    remove: (...names) => {
      this.className = this.className
        .split(" ")
        .filter((name) => !names.includes(name))
        .join(" ");
    },
    toggle: (name, on) =>
      on ? this.classList.add(name) : this.classList.remove(name),
  };
  append(...nodes) {
    for (const node of nodes) node.parent = this;
    this.children.push(...nodes);
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    this.parent.children = this.parent.children.filter((node) => node !== this);
  }
  contains(node) {
    return this === node || this.children.some((child) => child.contains(node));
  }
  setAttribute() {}
  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }
  removeEventListener(name) {
    this.listeners.delete(name);
  }
  querySelectorAll(selector) {
    const names = selector.split(",").map((part) => part.trim().slice(1));
    return this.children.flatMap((child) => [
      ...(names.some((name) => child.classList.contains(name)) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0];
  }
}

const reduced = { matches: false };
const document = Object.assign(new Node(), {
  hidden: false,
  createElement: () => new Node(),
  documentElement: new Node(),
});
const app = {
  i18n: {
    t: (key) => key,
    number: (value, options) =>
      new Intl.NumberFormat("en", options).format(value),
    decimalSeparator: ".",
  },
  ui: {
    animationCompat: { preference: () => reduced, listen: () => () => {} },
  },
};
let nextCallback = 0;
const timers = new Map(),
  idleCallbacks = new Map();
const requestIdleCallback = (callback) => {
  const id = ++nextCallback;
  idleCallbacks.set(id, callback);
  return id;
};
const context = vm.createContext({
  WorkTimeApp: app,
  document,
  Element: Node,
  setTimeout: (callback, delay) => {
    const id = ++nextCallback;
    timers.set(id, { callback, delay });
    return id;
  },
  clearTimeout: (id) => timers.delete(id),
  requestIdleCallback,
  cancelIdleCallback: (id) => idleCallbacks.delete(id),
});
let source = fs.readFileSync(
  path.join(root, "assets/js/summary-numbers.js"),
  "utf8",
);
if (process.argv.includes("--published")) {
  const bundle = fs.readFileSync(
    path.join(root, "_site/assets/js/ui/view-runtime.min.js"),
    "utf8",
  );
  source = "";
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "CallExpression" &&
      node.callee?.type === "ArrowFunctionExpression"
    ) {
      const entry = bundle.slice(node.start, node.end);
      if (
        entry.includes(".ui.numbers=") &&
        entry.includes('"summary-number-track"') &&
        (!source || entry.length < source.length)
      )
        source = entry;
    }
    for (const item of Object.values(node)) {
      if (Array.isArray(item)) item.forEach(visit);
      else if (item && typeof item === "object") visit(item);
    }
  }
  visit(acorn.parse(bundle, { ecmaVersion: "latest" }));
  assert(source, "Published runtime owns numeric tracks");
}
vm.runInContext(source, context);
const numbers = app.ui.numbers;
const options = { decimals: 2, reserveSign: true, retainIntegerWidth: true };
const field = new Node();
const all = (selector) => field.querySelectorAll(selector);
const sign = () => all(".summary-number-sign")[0];
const finalDigits = () =>
  all(".summary-number-track").map((track) =>
    track.children[0].textContent.trim(),
  );

numbers.set(field, 19.54, options);
numbers.settle();
numbers.set(field, 0, options);
assert.deepEqual(finalDigits(), ["", "0", "0", "0"]);
assert.deepEqual(
  all(".summary-number-outgoing").map((node) => node.textContent),
  ["1", "9", "5", "4"],
  "Every previous digit rolls, including the high digit rolling to blank",
);
assert.equal(all(".summary-number-accessible")[0].textContent, "0.00");
assert.equal(
  all(".summary-number-track")[0].children[0].textContent,
  "\u00a0",
  "Blank slots retain a text baseline throughout the animation",
);
numbers.settle();
assert.equal(all(".summary-number-outgoing").length, 0);
assert.equal(all(".summary-number-column").length, 4);
numbers.set(field, 10, options);
numbers.settle();
numbers.set(field, 0, options);
assert.equal(all(".summary-number-outgoing")[0].textContent, "1");
assert.equal(finalDigits()[0], "", "10.00 -> 0.00 still animates the tens");
numbers.set(field, -0.4, options);
assert.ok(sign().classList.contains("number-sign-in"));
numbers.set(field, 0, options);
assert.ok(sign().classList.contains("number-sign-out"));
assert.equal(sign().textContent, "-");
numbers.settle();
assert.equal(sign().dataset.numberSignHidden, "true");
const unchanged = field.children[0];
numbers.set(field, 0, options);
assert.equal(field.children[0], unchanged, "Unchanged values do not restart");
numbers.set(field, -12.34, { ...options, deferAnimation: true });
assert.equal(sign().style.animationPlayState, "paused");
numbers.reveal(field);
assert.equal(sign().style.animationPlayState, "running");
reduced.matches = true;
numbers.set(field, 0, options);
assert.equal(all(".summary-number-outgoing").length, 4);
assert.ok(sign().classList.contains("number-sign-out"));
reduced.matches = false;
const ordinary = new Node();
numbers.set(ordinary, "2026", { preserveText: true });
numbers.settle();
numbers.set(ordinary, "2027", { preserveText: true });
assert.equal(ordinary.querySelectorAll(".summary-number-column").length, 4);
assert.equal(
  ordinary.querySelectorAll(".summary-number-outgoing")[0].dataset.numberBefore,
  "6",
  "Existing date text and rolling remain supported",
);

const rapid = new Node();
numbers.set(rapid, 1, { animateInitial: false });
numbers.set(rapid, 2);
const interrupted = rapid.querySelector(".summary-number-track");
Object.assign(interrupted, {
  parentElement: { getBoundingClientRect: () => ({ top: 100, height: 20 }) },
  firstElementChild: interrupted.children[0],
  getBoundingClientRect: () => ({ top: 116 }),
});
interrupted.children[0].getBoundingClientRect = () => ({ top: 116 });
interrupted.children[1].getBoundingClientRect = () => ({ top: 96 });
const staleRoll = interrupted.listeners.get("animationend");
const createNumberNode = document.createElement;
document.createElement = () =>
  Object.assign(createNumberNode(), {
    style: {
      setProperty(name, value) {
        this[name] = value;
      },
      removeProperty(name) {
        delete this[name];
      },
    },
  });
numbers.set(rapid, 3);
document.createElement = createNumberNode;
const newest = rapid.querySelector(".summary-number-track");
assert.equal(newest.children[1].textContent, "1");
assert.equal(newest.style["--number-start"], "80%");
staleRoll({ target: interrupted });
assert.equal(newest.children[0].textContent, "3");
assert.equal(
  rapid.querySelector(".summary-number-accessible").textContent,
  "3",
);
numbers.settle(rapid);
assert.equal(newest.style["--number-start"], undefined);

const clock = new Node();
const clockOptions = {
  preserveText: true,
  animateInitial: false,
  clockParts: true,
};
for (const [before, after] of [
  ["H:M", "08:30"],
  ["08:30", "H:M"],
  ["08:30", "17:45"],
]) {
  numbers.set(clock, before, clockOptions);
  numbers.settle(clock);
  numbers.set(clock, after, clockOptions);
  assert.deepEqual(
    clock
      .querySelectorAll(".summary-number-track")
      .map((track) => track.children[0].textContent),
    after.split(":"),
    "Hours and minutes each occupy a centered rolling slot with a static colon",
  );
  assert.deepEqual(
    clock
      .querySelectorAll(".summary-number-outgoing")
      .map((node) => node.dataset.numberBefore),
    before.split(":"),
    "Hours and minutes roll both from and back to H:M placeholders",
  );
  assert.deepEqual(
    clock
      .querySelectorAll(".summary-number-placeholder")
      .map((row) => row.dataset.numberBefore || row.textContent),
    before === "H:M" || after === "H:M" ? ["H", "M"] : [],
    "Each incoming or outgoing placeholder uses one naturally shaped letter",
  );
  assert.equal(clock.querySelectorAll(".summary-number-clock-part").length, 2);
  assert.equal(
    clock.querySelectorAll(".summary-number-clock-separator").length,
    1,
  );
}
numbers.settle(clock);
reduced.matches = true;
numbers.set(clock, "H:M", clockOptions);
assert.equal(clock.querySelectorAll(".summary-number-outgoing").length, 2);
reduced.matches = false;
const ordinaryClock = new Node();
numbers.set(ordinaryClock, "08:30", { preserveText: true });
assert.equal(
  ordinaryClock.querySelectorAll(".summary-number-column").length,
  4,
);

// The two persistent import clocks defer all terminal DOM/style cleanup until
// their next update; ordinary calendar numbers retain bounded idle cleanup.
numbers.settle();
const retainedClock = new Node();
const retainedOptions = { ...clockOptions, retainCompleted: true };
numbers.set(retainedClock, "H:M", retainedOptions);
numbers.set(retainedClock, "08:54", retainedOptions);
const retainedWrapper = retainedClock.children[0];
const retainedTracks = retainedClock.querySelectorAll(".summary-number-track");
const retainedState = retainedTracks.map((track) => ({
  track,
  className: track.className,
  children: [...track.children],
}));
for (const track of retainedTracks)
  track.listeners.get("animationend")({ target: track });
assert.equal(
  timers.size,
  0,
  "Completed import clocks schedule no cleanup timer",
);
assert.equal(idleCallbacks.size, 0);
for (const { track, className, children } of retainedState) {
  assert.equal(track.className, className);
  assert.deepEqual(
    track.children,
    children,
    "Completion keeps the final paint untouched",
  );
}
numbers.set(retainedClock, "08:54", retainedOptions);
assert.equal(
  retainedClock.children[0],
  retainedWrapper,
  "Same-value renders retain the final DOM",
);
numbers.set(retainedClock, "17:50", retainedOptions);
assert(
  retainedTracks.every((track) => track.children.length === 1),
  "The next update releases previous outgoing rows",
);
for (const track of retainedClock.querySelectorAll(".summary-number-track"))
  track.listeners.get("animationend")?.({ target: track });
numbers.settle(retainedClock);
assert.equal(
  retainedClock.querySelectorAll(".summary-number-outgoing").length,
  0,
);
assert.equal(timers.size, 0, "Explicit settle releases retained clocks");

vm.runInContext(
  fs.readFileSync(path.join(root, "assets/js/ui/presentation.js"), "utf8"),
  context,
);
const overtimeField = new Node();
for (const [minutes, expected] of [
  [-10, "-0h10m"],
  [0, "0h00m"],
  [10, "0h10m"],
  [59, "0h59m"],
  [60, "1h00m"],
  [-61, "-1h01m"],
  [1439, "23h59m"],
  [-0.1, "0h00m"],
])
  assert.equal(app.ui.hourMinuteParts(minutes).text, expected);
app.ui.renderHourMinutes(overtimeField, -10);
const overtimeHours = overtimeField.querySelector(".duration-hours"),
  overtimeMinutes = overtimeField.querySelector(".duration-minutes");
assert.equal(overtimeHours.children.at(-1).textContent, "h");
assert.equal(overtimeMinutes.children.at(-1).textContent, "m");
assert.ok(overtimeHours.classList.contains("summary-number-value"));
assert.ok(overtimeMinutes.classList.contains("summary-number-value"));
assert.equal(
  overtimeHours.querySelector(".summary-number-sign").dataset.numberSignHidden,
  "false",
);
assert.equal(
  overtimeMinutes.querySelectorAll(".summary-number-column").length,
  2,
);
app.ui.renderHourMinutes(overtimeField, 65);
assert.equal(overtimeField.querySelector(".duration-hours"), overtimeHours);
assert.equal(overtimeField.querySelector(".duration-minutes"), overtimeMinutes);
assert.ok(overtimeHours.querySelectorAll(".number-roll-up").length > 0);
assert.ok(overtimeMinutes.querySelectorAll(".number-roll-down").length > 0);
assert.ok(overtimeHours.querySelectorAll(".number-sign-out").length > 0);
numbers.settle();
assert.equal(
  overtimeHours.querySelectorAll(".summary-number-spacer").length,
  0,
);
assert.equal(
  overtimeMinutes.querySelectorAll(".summary-number-sign").length,
  0,
);
app.ui.renderHourMinutes(overtimeField, 59, { motion: false });
assert.equal(
  overtimeHours.querySelectorAll(".summary-number-outgoing").length,
  0,
);
assert.equal(
  overtimeMinutes.querySelectorAll(".summary-number-outgoing").length,
  0,
);
const monthLabel = new Node();
const yearField = new Node();
yearField.className = "year-month-year";
const monthField = new Node();
monthField.className = "year-month-month";
monthLabel.append(yearField, monthField);
monthLabel.querySelector = (selector) =>
  monthLabel.querySelectorAll(selector)[0];
for (const [before, after, expected, outgoing] of [
  ["12", "1", ["1", ""], ["2"]],
  ["10", "9", ["9", ""], ["1", "0"]],
  ["9", "10", ["1", "0"], ["9", "\u00a0"]],
  ["1", "12", ["1", "2"], ["\u00a0"]],
]) {
  app.ui.renderYearMonth(monthLabel, "2026", before);
  numbers.settle();
  app.ui.renderYearMonth(monthLabel, "2026", after);
  assert.deepEqual(
    monthField
      .querySelectorAll(".summary-number-track")
      .map((track) => track.children[0].textContent.trim()),
    expected,
    "Numeric month keeps its first digit in the left column",
  );
  assert.deepEqual(
    monthField
      .querySelectorAll(".summary-number-outgoing")
      .map((node) => node.textContent),
    outgoing,
    "Month digits roll within their left-aligned columns",
  );
  assert.ok(
    monthField
      .querySelectorAll(".summary-number-digit")
      .every((node) => node.textContent.length > 0),
    "All final and outgoing rows retain a text baseline",
  );
  numbers.settle();
  assert.equal(monthField.querySelectorAll(".summary-number-column").length, 2);
  assert.ok(!monthLabel.classList.contains("has-single-digit-month"));
}
app.ui.renderYearMonth(monthLabel, "2026", "January", { wordMonth: true });
assert.equal(monthField.querySelectorAll(".summary-number-word").length, 1);
assert.equal(
  monthField.querySelectorAll(".summary-number-accessible")[0].textContent,
  "January",
);

// Read the actual TSX view with lightweight hooks, capturing its paint contract.
let tree;
const exportsObject = {};
const jsx = (type, props) => ({ type, props });
const transpiled = ts.transpileModule(
  fs.readFileSync(path.join(root, "src/workspace/SummaryCards.tsx"), "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;
vm.runInNewContext(transpiled, {
  exports: exportsObject,
  WorkTimeApp: app,
  require: (name) => {
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "" };
    if (name === "react")
      return {
        useRef: () => ({ current: new Node() }),
        useLayoutEffect: (callback) => callback(),
      };
    if (name === "../mount-view")
      return { mountView: () => ({ render: (value) => (tree = value) }) };
    throw Error("Unexpected dependency: " + name);
  },
});
const paints = [];
const metrics = Array.from({ length: 9 }, (_, i) => ({
  label: String(i),
  title: String(i),
  value: i === 7 ? 2.25 : i === 8 ? 3.75 : null,
  options: {
    unit: i === 2 || i === 6 ? "d" : "h",
    decimals: 2,
    ...(i >= 7 ? { reserveSign: false } : {}),
    ...(i === 8 ? { placeholder: "—" } : {}),
  },
  parts: i === 2 ? { days: "17", hours: "6.5" } : undefined,
}));
metrics[0].value = 5 / 3;
const summaryView = exportsObject.mountSummary(new Node());
const summaryViewProps = {
  metrics,
  negative: false,
  target: {
    target: 1.5,
    total: null,
    daily: null,
    restDays: 2,
    remainingText: null,
  },
  paint: (element, value, options) => paints.push({ value, ...options }),
};
summaryView.render(summaryViewProps);
const rowLabels = [];
const cardKeys = [];
const dividerRows = [];
let hasMissingValue = false;
function visit(node) {
  if (Array.isArray(node)) return node.forEach(visit);
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "function") return visit(node.type(node.props));
  if (node.props?.["data-ui"] === "card") {
    assert.equal(node.props["data-left-motion-row"], "");
    assert.equal(node.props.className, "overview-metric-card");
    cardKeys.push(node.props["data-summary-card"]);
  }
  if (node.type === "dt") rowLabels.push(node.props.children);
  if (node.props?.["data-summary-divider"])
    dividerRows.push([
      node.props.children[0].props.children,
      node.props["data-summary-divider"],
    ]);
  if (node.type === "dd" && node.props.children === "—") hasMissingValue = true;
  visit(node.props?.children);
}
visit(tree);
assert.deepEqual(cardKeys, ["average", "target", "balance", "totals"]);
assert.deepEqual(rowLabels, ["5", "7", "2", "8", "3", "4", "6"]);
assert.deepEqual(dividerRows, [
  ["3", "before"],
  ["4", "after"],
]);
assert.equal(paints.length, 16);
assert.ok(paints.every(({ value }) => value !== null));
const averagePaints = paints.filter(({ value }) => value === metrics[0].value);
for (const [value, expected] of [
  [metrics[0].value, ["1.67", "1.6667"]],
  [0, ["0.00", "0.0000"]],
  [-1 / 60, ["-0.02", "-0.0167"]],
]) {
  const displayed = averagePaints.map((options) => {
    assert.equal(options.unit, "h");
    const field = new Node();
    numbers.set(field, value, options);
    return field.querySelector(".summary-number-accessible").textContent;
  });
  assert.deepEqual(displayed, expected);
}
const dailyTarget = paints.find(({ value }) => value === 1.5);
assert.equal(dailyTarget.reserveSign, false);
assert.equal(dailyTarget.retainIntegerWidth, false);
assert.ok(
  paints
    .filter((paint) => paint !== dailyTarget)
    .every(({ retainIntegerWidth }) => retainIntegerWidth),
);
const targetField = new Node();
numbers.set(targetField, dailyTarget.value, dailyTarget);
assert.equal(targetField.querySelectorAll(".summary-number-sign").length, 0);
assert.equal(targetField.querySelectorAll(".summary-number-column").length, 3);
assert.equal(
  targetField.querySelectorAll(".summary-number-accessible")[0].textContent,
  "1.50",
);
// Clearing a month's balance keeps exactly the same numeric slots, including
// its invisible sign. Layout must allow for those slots rather than split a title.
const balanceHours = new Node();
const balanceMinutes = new Node();
const balanceOptions = { reserveSign: true, retainIntegerWidth: true };
const balanceSlots = () =>
  [balanceHours, balanceMinutes].map(
    (field) =>
      field.querySelectorAll(".summary-number-column").length +
      field.querySelectorAll(".summary-number-sign").length,
  );
numbers.set(balanceHours, "-33", balanceOptions);
numbers.set(balanceMinutes, "52", { ...balanceOptions, reserveSign: false });
numbers.settle();
const occupiedSlots = balanceSlots();
numbers.set(balanceHours, "00", balanceOptions);
numbers.set(balanceMinutes, "00", { ...balanceOptions, reserveSign: false });
assert.deepEqual(balanceSlots(), occupiedSlots);
numbers.settle();
assert.deepEqual(balanceSlots(), occupiedSlots);
assert.equal(
  balanceHours.querySelector(".summary-number-sign").dataset.numberSignHidden,
  "true",
);
assert.ok(paints.filter(({ decimals }) => decimals === 2).length >= 8);
assert.equal(paints.find(({ unit }) => unit === "h/d").value, 0);
assert.equal(paints.find(({ unit }) => unit === "m").value, "00");
const restDays = paints.find(
  ({ unit, decimals }) => unit === "d" && decimals === 0,
);
assert.equal(
  restDays.value,
  2,
  "Rest-day counts use the shared number renderer",
);
assert.equal(restDays.reserveSign, false);
const attendanceDays = paints.find(({ value }) => value === "17");
const attendanceHours = paints.find(({ value }) => value === "6.5");
const leave = paints.find(({ value }) => value === 2.25);
const workOvertimeRequirement = paints.find(({ value }) => value === 3.75);
assert.equal(workOvertimeRequirement.unit, "h");
assert.equal(workOvertimeRequirement.decimals, 2);
for (const paint of [
  attendanceDays,
  attendanceHours,
  leave,
  workOvertimeRequirement,
])
  assert.equal(paint.reserveSign, false);
const leaveField = new Node();
numbers.set(leaveField, 0, leave);
numbers.settle();
numbers.set(leaveField, leave.value, leave);
assert.ok(leaveField.querySelectorAll(".number-roll-up").length > 0);
assert.equal(
  leaveField.querySelectorAll(".summary-number-accessible")[0].textContent,
  "2.25",
);
assert.ok(
  paints
    .filter(
      (paint) =>
        paint.unit !== "m" &&
        ![
          restDays,
          dailyTarget,
          attendanceDays,
          attendanceHours,
          leave,
          workOvertimeRequirement,
        ].includes(paint),
    )
    .every(({ reserveSign }) => reserveSign),
  "Signed summary fields, including workday overtime, reserve and fade their sign",
);
const unavailableMetrics = metrics.map((metric, i) =>
  i === 8 ? { ...metric, value: null } : metric,
);
summaryView.render({ ...summaryViewProps, metrics: unavailableMetrics });
visit(tree);
assert.equal(hasMissingValue, true);
// Exercise the sidebar's real hook across updates using the real number renderer.
const sidebarValueExports = {};
const sidebarRefs = [];
let refIndex = 0;
const sidebarEffects = [];
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(path.join(root, "src/analysis/SidebarValue.tsx"), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText,
  {
    exports: sidebarValueExports,
    WorkTimeApp: app,
    document,
    require: (name) => {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react")
        return {
          useRef: (initial) =>
            (sidebarRefs[refIndex++] ??= { current: initial }),
          useLayoutEffect: (callback) => sidebarEffects.push(callback),
        };
      throw Error("Unexpected dependency: " + name);
    },
  },
);
const sidebarField = new Node();
sidebarRefs.push({ current: sidebarField });
function paintSidebar(value) {
  refIndex = 0;
  sidebarValueExports.default({ value });
  sidebarEffects.splice(0).forEach((effect) => effect());
}
paintSidebar("08:56");
assert.equal(
  sidebarField.querySelectorAll(".summary-number-outgoing").length,
  0,
);
paintSidebar("09:10");
assert.ok(sidebarField.querySelectorAll(".summary-number-outgoing").length > 0);
for (const [before, after] of [
  ["09:10", "—"],
  ["—", "10.23 h"],
  ["10.23 h", "—"],
  ["—", "推迟 44 min"],
]) {
  paintSidebar(after);
  assert.equal(
    sidebarField.querySelector(".summary-number-accessible").textContent,
    after,
  );
  const outgoing = sidebarField.querySelectorAll(".summary-number-outgoing");
  assert.equal(
    outgoing.length,
    1,
    "A format/placeholder change rolls one complete value",
  );
  assert.equal(
    outgoing[0].textContent,
    before,
    "Rapid updates retain only the latest outgoing value",
  );
}
numbers.settle(sidebarField);
assert.equal(
  sidebarField.querySelectorAll(".summary-number-outgoing").length,
  0,
);
paintSidebar("20 d");
numbers.settle(sidebarField);
paintSidebar("0 d");
assert.equal(
  sidebarField.querySelector(".summary-number-outgoing").textContent,
  "2",
  "A shrinking count rolls its disappearing digit without moving the unit",
);
for (const [before, after] of [
  ["10.17 h", "9.50 h"],
  ["推迟 34 min", "推迟 9 min"],
  ["推迟 9 min", "提前 44 min"],
  ["11/19 · 周四", "11/20 · 周五"],
  ["11/9 · 周一", "11/10 · 周二"],
  ["09:59", "10:00"],
  ["18 / 2 d", "9 / 12 d"],
]) {
  paintSidebar(before);
  numbers.settle(sidebarField);
  const literalSlots = sidebarField.children.filter(
    (_, index) => index % 2 === 0,
  );
  paintSidebar(after);
  const outgoing = sidebarField.querySelectorAll(".summary-number-outgoing");
  assert.ok(outgoing.length > 0, before + " -> " + after);
  assert.ok(
    outgoing.every((node) => /^[\d\s]+$/.test(node.textContent)),
    "Only individual digits enter outgoing tracks: " + after,
  );
  assert.equal(sidebarField.querySelectorAll(".summary-number-word").length, 0);
  assert.deepEqual(
    sidebarField.children.filter((_, index) => index % 2 === 0),
    literalSlots,
    "Literal hosts remain stationary",
  );
  assert.deepEqual(
    literalSlots.map((node) => node.textContent),
    after.split(/(\d+(?:[.,]\d+)?)/g).filter((_, index) => index % 2 === 0),
  );
}
for (const value of ["—", "+235 min", "−20.08 h", "+5 min", "−20.08 h"]) {
  paintSidebar(value);
  numbers.settle(sidebarField);
  if (value === "—") continue;
  const sign = sidebarField.querySelectorAll(".analysis-sidebar-sign");
  assert.equal(sign.length, 1);
  assert.equal(sign[0].textContent, value[0]);
  assert.ok(
    sidebarField
      .querySelectorAll(".summary-number-digit")
      .filter((node) => !node.classList.contains("summary-number-outgoing"))
      .every((node) => node.textContent.trim()),
    "Signed values never retain blank digit slots after a width/unit change",
  );
}
for (const value of ["8.00 h", "+225 min", "−20.25 h", "25 d", "21 / 4 d"]) {
  for (const before of ["—", "9 d"]) {
    paintSidebar(before);
    numbers.settle(sidebarField);
    paintSidebar(value);
    const units = sidebarField.querySelectorAll(".analysis-sidebar-unit");
    assert.equal(units.length, 1, before + " -> " + value);
    assert.equal(units[0].textContent, value.match(/\s+(?:min|h|d)$/)[0]);
    assert.ok(
      !units[0].querySelectorAll(".summary-number-column").length,
      "Units stay outside the rolling digits",
    );
    numbers.settle(sidebarField);
  }
}
document.hidden = true;
paintSidebar("—");
assert.equal(
  sidebarField.querySelectorAll(".summary-number-outgoing").length,
  0,
);
document.hidden = false;

// Empty and populated cards retain the same value slots and clock structure.
let sidebarView;
let focusDatesState;
let focusDatesNode;
let nextDayMarkers = 0;
const sidebarExports = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(
      path.join(root, "src/analysis/AnalysisSidebar.tsx"),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText,
  {
    exports: sidebarExports,
    WorkTimeApp: app,
    require: (name) => {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react")
        return {
          useState: (initial) => {
            focusDatesState ??= initial;
            return [
              focusDatesState,
              (value) => {
                focusDatesState = value;
              },
            ];
          },
        };
      if (name === "./sidebar")
        return { sidebar: { useSnapshot: () => ({ value: sidebarView }) } };
      if (name === "./SidebarValue") return { default: "rolling-value" };
      if (name === "./FadingText") return { default: "fading-text" };
      if (name === "./NextDayMarker") return { default: "next-day-marker" };
      if (name === "../workspace/SidebarLayout")
        return { SidebarHeader: "header" };
      if (name === "../ApplicationTheme") return { useLanguage() {} };
      if (name.endsWith(".css")) return {};
      if (name.startsWith("antd/")) return { default: name };
      throw Error("Unexpected dependency: " + name);
    },
  },
);
function sidebarSlots() {
  const slots = [];
  nextDayMarkers = 0;
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    if (typeof node.type === "function") return walk(node.type(node.props));
    if (node.type === "rolling-value") slots.push(node.props.value);
    if (node.type === "next-day-marker") nextDayMarkers++;
    if (node.props?.id === "analysisFocusDates") focusDatesNode = node;
    walk(node.props?.children);
  }
  walk(sidebarExports.default());
  return slots;
}
const rows = [
  { label: "first", value: "13 min" },
  { label: "second", value: "3.58 h" },
];
sidebarView = { observationMetrics: [], choices: [], focus: null };
const emptySlots = sidebarSlots();
assert.equal(nextDayMarkers, 0);
assert.equal(emptySlots.filter((value) => value === "—").length, 8);
sidebarView = {
  ...sidebarView,
  observationMetrics: rows,
  focus: {
    title: "10/10 · 周六",
    kind: "工作日",
    reason: "reason",
    times: [{ clock: "08:56" }, { clock: "21:10" }],
    rows,
  },
};
assert.equal(sidebarSlots().length, emptySlots.length);
sidebarView = {
  ...sidebarView,
  focus: {
    ...sidebarView.focus,
    times: [
      { next: false, clock: "08:00" },
      { next: true, clock: "07:00" },
    ],
  },
};
assert.ok(sidebarSlots().includes("07:00"));
assert.equal(
  nextDayMarkers,
  1,
  "A next-day sidebar clock has one marker outside its numeric host",
);
sidebarView = {
  ...sidebarView,
  choices: [{ date: "2026-11-19", label: "11/19" }],
  pinned: "2026-11-19",
};
sidebarSlots();
assert.equal(focusDatesNode.props["aria-hidden"], false);
assert.equal(focusDatesNode.props.children[0].props["aria-pressed"], true);
sidebarView = { ...sidebarView, choices: [], pinned: null };
sidebarSlots();
assert.equal(focusDatesNode.props["aria-hidden"], true);
assert.equal(focusDatesNode.props.inert, true);
assert.equal(
  focusDatesNode.props.children[0].props["data-analysis-focus"],
  "2026-11-19",
  "Outgoing dates stay mounted for their fade-out",
);
assert.equal(focusDatesNode.props.children[0].props["aria-pressed"], true);

// Complete many real digit tracks together without a browser. The completion
// frame must keep its DOM/styles, and deferred cleanup must yield between batches.
numbers.settle();
assert.equal(timers.size, 0);
const motionField = new Node();
const tracks = () => motionField.querySelectorAll(".summary-number-track");
const outgoingCount = () =>
  motionField.querySelectorAll(".summary-number-outgoing").length;
const runTimer = (delay) => {
  const entry = [...timers].find(([, timer]) => timer.delay === delay);
  assert.ok(entry, "Expected a scheduled timer at " + delay + "ms");
  timers.delete(entry[0]);
  entry[1].callback();
};
const runIdle = (remaining = 10) => {
  const entry = [...idleCallbacks][0];
  assert.ok(entry, "Expected an idle cleanup");
  idleCallbacks.delete(entry[0]);
  entry[1]({ timeRemaining: () => remaining });
};
numbers.set(motionField, "1".repeat(80));
const beforeCompletion = tracks().map((track) => ({
  track,
  className: track.className,
  children: [...track.children],
  playState: track.style.animationPlayState,
}));
for (const { track } of beforeCompletion) {
  const end = track.listeners.get("animationend");
  end({ target: track.children[0] });
  assert.ok(track.listeners.has("animationend"), "Ignore bubbled child events");
  end({ target: track });
}
for (const { track, className, children, playState } of beforeCompletion) {
  assert.equal(track.className, className, "No completion-frame style change");
  assert.deepEqual(track.children, children, "No completion-frame DOM change");
  assert.equal(track.style.animationPlayState, playState);
  assert.equal(track.listeners.size, 0);
}
assert.equal(timers.size, 1, "All digits share one deferred cleanup timer");
assert.equal(idleCallbacks.size, 0, "Allow the terminal frame to paint first");
runTimer(32);
assert.equal(outgoingCount(), 80, "Wait for an idle slot before DOM cleanup");
runIdle(0);
assert.equal(outgoingCount(), 79, "A busy idle slot performs only one cleanup");
runTimer(32);
runIdle();
assert.equal(
  outgoingCount(),
  63,
  "Even a long idle slot cleans at most 16 tracks",
);
while (timers.size) {
  runTimer(32);
  runIdle();
}
assert.equal(outgoingCount(), 0);
assert.equal(idleCallbacks.size, 0);
assert.ok(tracks().every((track) => track.children[0].textContent === "1"));

numbers.set(motionField, "2".repeat(80));
for (const track of tracks())
  track.listeners.get("animationend")({ target: track });
runTimer(32);
numbers.set(motionField, "3".repeat(80));
assert.equal(idleCallbacks.size, 0, "Replacement cancels stale idle cleanup");
assert.equal(outgoingCount(), 80, "Replacement keeps its own outgoing digits");
numbers.settle(motionField);
assert.equal(outgoingCount(), 0, "Explicit settle is immediate");
assert.equal(timers.size, 0);

// Missing animation events and missing idle APIs still reach and clean the target.
delete context.requestIdleCallback;
numbers.set(motionField, 4);
runTimer(500);
assert.equal(outgoingCount(), 1, "Fallback completion also defers DOM cleanup");
runTimer(32);
assert.equal(outgoingCount(), 0);
context.requestIdleCallback = requestIdleCallback;
numbers.set(motionField, 5);
tracks()[0].listeners.get("animationcancel")({ target: tracks()[0] });
runTimer(32);
assert.equal(idleCallbacks.size, 1);
numbers.dispose();
assert.equal(outgoingCount(), 0);
assert.equal(timers.size, 0);
assert.equal(idleCallbacks.size, 0, "Disposal cancels queued idle work");

const postcss = require("postcss");
for (const [file, selectors] of [
  ["assets/css/motion.css", [".number-roll-up", ".number-roll-down"]],
  ["assets/css/summary.css", [".number-sign-in", ".number-sign-out"]],
]) {
  const css = postcss.parse(fs.readFileSync(path.join(root, file), "utf8"));
  for (const selector of selectors) {
    let animation;
    css.walkRules(selector, (rule) => {
      rule.walkDecls("animation", (decl) => (animation = decl.value));
    });
    assert.match(animation, /\bbackwards\b/);
    assert.doesNotMatch(animation, /\bboth\b|\bforwards\b/);
  }
  if (file.endsWith("motion.css"))
    css.walkAtRules("keyframes", (rule) => {
      if (!/^number-roll-/.test(rule.params)) return;
      rule.walkRules("to", (end) => {
        end.walkDecls("transform", (decl) => assert.equal(decl.value, "none"));
      });
    });
}

// Use the real domain and controller to check leave totals and day/hour conversion.
let summaryProps;
const domainApp = {
  domain: {},
  data: {
    calendars: { schedules: {} },
    struggleDays: [],
    majorFestivals: { years: {}, fixed: {}, movableNames: [] },
  },
  i18n: { ...app.i18n, plural: (value) => String(value) },
  ui: {
    workspaceViews: {
      mountSummary: () => ({ render: (props) => (summaryProps = props) }),
    },
  },
};
const domainContext = vm.createContext({ WorkTimeApp: domainApp });
for (const file of [
  "domain/time",
  "domain/state",
  "domain/calendar",
  "domain/records",
  "domain/schedule",
  "domain/statistics",
  "ui/summary",
])
  vm.runInContext(
    fs.readFileSync(path.join(root, "assets/js", file + ".js"), "utf8"),
    domainContext,
  );
const core = Object.assign({}, ...Object.values(domainApp.domain));
core.pendingWorkdays = (state, start, end, asOf) =>
  domainApp.domain.statistics.pendingWorkdays(
    state,
    start,
    end,
    asOf,
    new Date("2026-10-27T04:00:00Z"),
  );
const state = core.defaultState();
const record = { start: "08:00", end: "17:30", nextDay: false };
state.days = {
  "2026-10-01": { kind: "work", actual: record },
  "2026-10-05": { kind: "work", actual: record, leaveMinutes: 90 },
  "2026-10-06": { kind: "work", leaveMinutes: 480 },
  "2026-10-07": {
    kind: "work",
    draft: { start: "08:00", end: "", nextDay: false },
    leaveMinutes: 60,
  },
  "2026-10-08": { kind: "rest", actual: record, leaveMinutes: 480 },
  "2026-10-09": { kind: "work", leaveMinutes: 999 },
  "2026-09-30": { kind: "work", leaveMinutes: 120 },
  "2026-11-01": { kind: "work", leaveMinutes: 60 },
};
state.scheduleRanges = [
  {
    start: "2026-10-09",
    end: "2026-10-09",
    schedule: { standardMinutes: 300 },
  },
];
assert.equal(core.summary(state, "2026-10-01", "2026-10-31").leaveMinutes, 930);
assert.equal(
  core.summary(state, "2026-10-01", "2026-10-31", false).leaveMinutes,
  930,
  "Leave includes incomplete/full-leave workdays, respects per-date schedules and excludes rest days and other months",
);
let range = ["2026-10-01", "2026-10-31"];
const controller = domainApp.ui.createSummary({
  core,
  element: () => ({ classList: { toggle() {} } }),
  getState: () => state,
  getView: () => ({ today: "2026-10-27" }),
  getRange: () => range,
  isStorageFailed: () => false,
  numbers: { set() {} },
});
controller.renderStats();
assert.equal(summaryProps.metrics[7].value, 15.5);
assert.equal(summaryProps.metrics[7].label, "summary.leaveHours");
assert.equal(summaryProps.metrics[2].parts.days, "01");
assert.equal(summaryProps.metrics[2].parts.hours, "6.5");
const referenceSummary = core.summary;
const targetMinutes = core.selectOvertimeRequirement(
  state,
  ...range,
).targetMinutes;
assert.equal(targetMinutes, 90);
assert.equal(summaryProps.metrics[8].label, "summary.workOvertimeRequirement");
assert.equal(summaryProps.metrics[8].value, (1.8125 * targetMinutes) / 60);
for (const difference of [-60, 0, 60]) {
  core.summary = (...args) => ({
    ...referenceSummary(...args),
    attendance: 1,
    workOvertime: targetMinutes + difference,
  });
  controller.renderStats();
  assert.equal(summaryProps.metrics[1].label, "short.hoursBalance");
  assert.equal(summaryProps.metrics[1].title, "summary.hoursBalance");
  assert.equal(summaryProps.metrics[1].value, Math.abs(difference));
  assert.equal(summaryProps.negative, difference < 0);
}
for (const [attendance, standardMinutes, days, hours] of [
  [0, 480, "00", "0.0"],
  [0.5, 480, "00", "4.0"],
  [17.8125, 480, "17", "6.5"],
  [17.99999, 480, "18", "0.0"],
  [2.5, 450, "02", "3.8"],
]) {
  core.summary = (...args) => ({ ...referenceSummary(...args), attendance });
  state.settings.standardMinutes = standardMinutes;
  controller.renderStats();
  assert.equal(summaryProps.metrics[2].parts.days, days);
  assert.equal(summaryProps.metrics[2].parts.hours, hours);
  assert.equal(
    summaryProps.metrics[8].value,
    (attendance * targetMinutes) / 60,
  );
}
state.days = {};
core.summary = referenceSummary;
controller.renderStats();
assert.equal(summaryProps.metrics[7].value, 0, "No leave renders as 0.00 h");
assert.equal(summaryProps.metrics[8].value, 0);
state.days = { "2026-10-01": { kind: "work", actual: record } };
const originalTargetMinutes = state.overtimeRequirements[0];
state.overtimeRequirements[0] = 0;
controller.renderStats();
assert.equal(summaryProps.metrics[8].value, 0);
state.overtimeRequirements[0] = null;
controller.renderStats();
assert.equal(summaryProps.metrics[8].value, null);
state.overtimeRequirements[0] = originalTargetMinutes;
state.settings.configured = false;
controller.renderStats();
assert.equal(summaryProps.metrics[8].value, null);
assert.equal(summaryProps.metrics[2].parts.days, "00");
assert.equal(summaryProps.metrics[2].parts.hours, "0.0");
range = ["invalid", "invalid"];
state.settings.configured = true;
controller.renderStats();
assert.equal(summaryProps.metrics[8].value, null);
assert.equal(summaryProps.metrics[2].parts.days, "00");
// Production state snapshots are frozen. Mutable previews above must still repaint.
Object.freeze(state);
let minute = 1;
domainContext.Date = class extends Date {
  static now() {
    return minute * 60000;
  }
};
controller.renderStats();
let previous = summaryProps;
for (let i = 0; i < 100; i++) controller.renderStats();
assert.equal(
  summaryProps,
  previous,
  "Reuse the last painted metrics during selection changes",
);
minute++;
controller.renderStats();
assert.notEqual(
  summaryProps,
  previous,
  "The workday clock invalidates metrics",
);
previous = summaryProps;
domainApp.i18n.language = "ja";
controller.renderStats();
assert.notEqual(summaryProps, previous);
previous = summaryProps;
let deferred;
domainApp.ui.sidebarTransition = {
  defer: (_, paint) => {
    deferred = paint;
  },
};
range = ["2026-10-01", "2026-10-31"];
controller.renderStats();
range = ["invalid", "invalid"];
controller.renderStats();
deferred();
assert.equal(summaryProps, previous, "A rapid return drops the deferred month");
range = ["2026-10-01", "2026-10-31"];
controller.renderStats();
deferred();
assert.notEqual(summaryProps, previous);
assert.equal(summaryProps.metrics[7].value, 0);
console.log(
  "Summary formatting, leave aggregation, day/hour conversion and numeric rolls verified.",
);
