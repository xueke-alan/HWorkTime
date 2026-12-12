"use strict";
// Exercise the shared controllers in an isolated DOM, with no page or browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const ts = require("typescript");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function load(file, imports = {}, context = {}) {
  const exports = {};
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  vm.runInNewContext(
    outputText,
    { exports, require: (name) => imports[name], ...context },
    { filename: file },
  );
  return exports;
}

function fieldPaint() {
  const { partText, fieldState, fieldAttribute, validationChanges } = load(
    "src/components/field-paint.ts",
  );
  const { window } = new JSDOM("<label><span></span><input></label>");
  const root = window.document.querySelector("label");
  const part = root.querySelector("span"),
    input = root.querySelector("input");
  const observer = new window.MutationObserver(() => {});
  const changes = [],
    validate = validationChanges();
  const onChange = (value) => changes.push(value.valid);
  function paint() {
    partText(part, "08");
    fieldState(root, input, false);
    fieldAttribute(input, "aria-valuenow", 0);
    validate({ valid: true }, onChange);
  }
  paint();
  const textNode = part.firstChild;
  observer.observe(root, {
    childList: true,
    attributes: true,
    subtree: true,
    characterData: true,
  });
  for (let n = 0; n < 100; n++) paint();
  assert.equal(part.firstChild, textNode);
  assert.equal(
    observer.takeRecords().length,
    0,
    "Stable fields do not mutate their DOM",
  );
  assert.deepEqual(changes, [true]);
  fieldState(root, input, true);
  fieldAttribute(input, "aria-valuenow", null);
  assert.equal(input.hasAttribute("aria-valuenow"), false);
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(root.dataset.error, "true");
  assert.equal(observer.takeRecords().length, 3);
  validate({ valid: false }, onChange);
  validate({
    toJSON: () => assert.fail("Do not serialize validation without a listener"),
  });
  validate({ valid: false }, onChange);
  assert.deepEqual(changes, [true, false, false]);
  observer.disconnect();
  window.close();
}

function historyTimeline() {
  const { default: Timeline } = load(
    "src/workspace/views/HistoryTimeline.tsx",
    {
      "react/jsx-runtime": require("react/jsx-runtime"),
      "../../ApplicationTheme": { useLanguage() {} },
    },
    {
      WorkTimeApp: {
        i18n: { t: (key, values) => (values ? "BCE " + values.year : key) },
      },
    },
  );
  const events = [
    { year: -100, text: "A < B" },
    { year: 2026, text: "First" },
    { year: 2026, text: "Second" },
  ];
  const markup = require("react-dom/server").renderToStaticMarkup(
    require("react").createElement(Timeline, { events }),
  );
  const list = JSDOM.fragment(markup).querySelector("ol.history-timeline");
  assert.equal(list.getAttribute("aria-label"), "copy.be78b20585");
  assert.deepEqual(
    Array.from(list.querySelectorAll("li.history-event"), (row) => [
      row.querySelector("strong").textContent,
      row.querySelector(".history-event-content p").textContent,
    ]),
    [
      ["BCE 100", "A < B"],
      ["2026", "First"],
      ["2026", "Second"],
    ],
  );
}

async function headings() {
  const { registerSidebarHeading } = load("src/workspace/sidebar-headings.ts");
  const { window } = new JSDOM("<aside><header></header><main></main></aside>");
  const { document } = window;
  const host = document.querySelector("header");
  const main = document.querySelector("main");
  const entries = [];
  let observers = 0;
  window.MutationObserver = class extends window.MutationObserver {
    constructor(callback) {
      super(callback);
      observers++;
    }
  };
  const reads = new Map();
  window.getComputedStyle = (node) => {
    reads.set(node, (reads.get(node) || 0) + 1);
    return node.style;
  };
  for (let i = 0; i < 12; i++) {
    const branch = document.createElement("section");
    const marker = document.createElement("span");
    const group = document.createElement("div");
    marker.hidden = group.hidden = true;
    branch.hidden = i > 0;
    branch.append(marker);
    main.append(branch);
    host.append(group);
    const remove = registerSidebarHeading(host, marker, group);
    entries.push({ branch, group, remove });
  }
  const visible = () =>
    entries.flatMap(({ group }, i) => (group.hidden ? [] : [i]));
  assert.deepEqual(visible(), [0]);
  assert.equal(observers, 1, "All headings share one observer");
  reads.clear();
  entries[0].branch.hidden = true;
  entries[1].branch.hidden = entries[2].branch.hidden = false;
  host.dispatchEvent(new window.Event("worktime:sync-sidebar-headings"));
  assert.deepEqual(visible(), [1, 2], "Explicit sync is immediate");
  await Promise.resolve();
  assert.equal(
    reads.get(main),
    1,
    "One style read per shared ancestor per switch",
  );
  assert.equal(
    Math.max(...reads.values()),
    1,
    "No second pass after a manual sync",
  );
  entries[2].branch.style.display = "none";
  await Promise.resolve();
  assert.deepEqual(visible(), [1]);
  main.hidden = true;
  entries[2].remove();
  assert.deepEqual(visible(), [], "Detach preserves other pending changes");
  main.hidden = false;
  window.dispatchEvent(new window.Event("resize"));
  assert.deepEqual(visible(), [1]);
  entries.forEach(({ remove }, i) => {
    if (i !== 2) remove();
  });
  reads.clear();
  main.hidden = true;
  window.dispatchEvent(new window.Event("resize"));
  host.dispatchEvent(new window.Event("worktime:sync-sidebar-headings"));
  await Promise.resolve();
  assert.equal(
    reads.size,
    0,
    "Final unmount removes all observers and listeners",
  );
  window.close();
}

function calendars() {
  const app = { ui: {} };
  vm.runInNewContext(read("assets/js/ui/calendar-keys.js"), {
    WorkTimeApp: app,
  });
  const { syncMonth, move } = app.ui.calendarKeys;
  const { window } = new JSDOM(
    "<main><div id='month'></div><div id='year'></div></main>",
  );
  const { document } = window;
  const month = document.getElementById("month");
  const year = document.getElementById("year");
  for (const calendar of [month, year])
    calendar.addEventListener("keydown", move);
  const key = (value, modifiers) => {
    const event = new window.KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: value,
      ...modifiers,
    });
    document.activeElement.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const buttons = Array.from({ length: 15 }, (_, i) => {
    const day = document.createElement("div");
    const button = document.createElement("button");
    day.className = "day";
    if (i) day.dataset.date = "2026-12-" + String(i).padStart(2, "0");
    else day.dataset.previewDate = "2026-11-30";
    button.className = "day-select";
    day.append(button);
    month.append(day);
    return button;
  });
  buttons[1].parentElement.classList.add("today");
  buttons[3].parentElement.classList.add("selected");
  buttons[4].setAttribute("aria-disabled", "true");
  buttons[5].parentElement.hidden = true;
  const stop = () => buttons.flatMap((b, i) => (b.tabIndex === 0 ? [i] : []));
  syncMonth(month);
  assert.deepEqual(stop(), [3]);
  const query = month.querySelectorAll;
  month.querySelectorAll = () =>
    assert.fail("A retained selection should not scan all the days");
  syncMonth(month, buttons[2]);
  assert.deepEqual(stop(), [2]);
  month.querySelectorAll = query;
  buttons[2].focus();
  for (const name of ["Tab", " ", "Enter", "Escape"]) assert(!key(name));
  for (const modifier of [
    "altKey",
    "shiftKey",
    "metaKey",
    "ctrlKey",
    "isComposing",
  ])
    assert(!key("ArrowRight", { [modifier]: true }));
  for (const [name, i] of [
    ["ArrowRight", 3],
    ["ArrowRight", 6],
    ["ArrowDown", 13],
    ["ArrowUp", 6],
    ["Home", 1],
    ["End", 6],
  ]) {
    assert(key(name));
    assert.equal(document.activeElement, buttons[i]);
    assert.deepEqual(stop(), [i]);
  }
  assert(buttons[3].parentElement.classList.contains("selected"));
  month.parentElement.classList.add("agenda-mode");
  month.classList.add("agenda-week-view");
  for (const i of [0, 1, 3])
    buttons[i].parentElement.setAttribute("data-agenda-week", "");
  syncMonth(month);
  assert.deepEqual(stop(), [3]);
  buttons[3].focus();
  key("Home");
  assert.equal(document.activeElement, buttons[0]);
  key("ArrowRight");
  assert.equal(document.activeElement, buttons[1]);
  const days = {};
  for (const date of ["01-01", "02-28", "02-29", "03-01", "03-07", "12-31"]) {
    const button = document.createElement("button");
    button.dataset.yearDate = "2024-" + date;
    days[date] = button;
    year.append(button);
  }
  days["02-28"].focus();
  for (const [name, date] of [
    ["ArrowRight", "02-29"],
    ["ArrowDown", "03-07"],
    ["ArrowUp", "02-29"],
    ["ArrowRight", "03-01"],
  ]) {
    assert(key(name));
    assert.equal(document.activeElement, days[date]);
  }
  days["12-31"].focus();
  key("End");
  assert.equal(document.activeElement, days["12-31"]);
  window.close();
}

async function deferred() {
  // Drive effect cleanup deterministically, without wall-clock races or network.
  let current;
  const react = {
    useState(initial) {
      const row = current,
        i = row.cursor++;
      if (!(i in row.state))
        row.state[i] = typeof initial === "function" ? initial() : initial;
      return [
        row.state[i],
        (next) => {
          row.state[i] = typeof next === "function" ? next(row.state[i]) : next;
        },
      ];
    },
    useEffect(effect, deps) {
      if (current.deps && deps.every((v, i) => v === current.deps[i])) return;
      current.cleanup?.();
      current.deps = deps;
      current.cleanup = effect();
    },
  };
  const { createDeferredModule } = load("src/components/deferred-module.ts", {
    react,
  });
  const requests = [];
  const useModule = createDeferredModule(
    () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
  );
  function component() {
    const row = { state: [] };
    return (open) => {
      current = row;
      row.cursor = 0;
      return useModule(open);
    };
  }
  const a = component(),
    b = component();
  a(false);
  b(false);
  assert.equal(requests.length, 0);
  a(true);
  b(true);
  assert.equal(requests.length, 1, "Concurrent opens share a request");
  a(false);
  requests[0].reject(new Error("offline"));
  await new Promise(setImmediate);
  assert.equal(a(false).retry, undefined, "Closed views ignore late failures");
  b(true).retry();
  b(true);
  a(true);
  b(false);
  assert.equal(requests.length, 2);
  const engine = { default: () => null };
  requests[1].resolve(engine);
  await new Promise(setImmediate);
  assert.equal(b(false).module, undefined);
  assert.equal(a(true).module, engine);
  assert.equal(
    a(false).module,
    engine,
    "Mounted views can finish their exit animations",
  );
  assert.equal(component()(true).module, engine);
  assert.equal(requests.length, 2);
}

async function main() {
  calendars();
  fieldPaint();
  historyTimeline();
  await headings();
  await deferred();
  console.log(
    "Workspace keyboard, stable input updates, timeline, shared heading reads, teardown and deferred controls passed.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
