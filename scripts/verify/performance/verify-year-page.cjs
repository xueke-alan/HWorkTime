"use strict";
// Run the actual React reconciler against a layout-free Node host. This checks
// ownership and identity, not browser style/layout/paint performance.
process.env.NODE_ENV = "production";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "../../..");
let allocations = 0;
let lunarReads = 0;
class Node {
  constructor(type, name, ownerDocument) {
    this.nodeType = type;
    this.nodeName = name;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
    this.nodeValue = "";
  }
  appendChild(node) {
    return this.insertBefore(node, null);
  }
  insertBefore(node, before) {
    if (node.parentNode) node.parentNode.removeChild(node);
    const index = before
      ? this.childNodes.indexOf(before)
      : this.childNodes.length;
    assert.ok(index >= 0);
    this.childNodes.splice(index, 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node) {
    const index = this.childNodes.indexOf(node);
    assert.ok(index >= 0);
    this.childNodes.splice(index, 1);
    node.parentNode = null;
    return node;
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get textContent() {
    return this.nodeType === 3
      ? this.nodeValue
      : this.childNodes.map((child) => child.textContent).join("");
  }
  set textContent(text) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    if (text) this.appendChild(this.ownerDocument.createTextNode(String(text)));
  }
  addEventListener() {}
  removeEventListener() {}
  contains(node) {
    for (; node; node = node.parentNode) if (node === this) return true;
    return false;
  }
}
class Element extends Node {
  constructor(tag, document) {
    super(1, tag.toUpperCase(), document);
    allocations++;
    this.tagName = tag.toUpperCase();
    this.localName = tag;
    this.namespaceURI = "http://www.w3.org/1999/xhtml";
    this.attrs = {};
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
      removeProperty(name) {
        delete this[name];
      },
    };
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  removeAttribute(name) {
    delete this.attrs[name];
  }
  getAttribute(name) {
    return this.attrs[name] ?? null;
  }
  get disabled() {
    return "disabled" in this.attrs;
  }
  get hidden() {
    return "hidden" in this.attrs;
  }
  set hidden(value) {
    if (value) this.attrs.hidden = "";
    else delete this.attrs.hidden;
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
}
const document = new Node(9, "#document", null);
document.ownerDocument = document;
document.createElement = (tag) => new Element(tag, document);
document.createElementNS = (_, tag) => document.createElement(tag);
document.createTextNode = (text) => {
  const node = new Node(3, "#text", document);
  node.nodeValue = text;
  return node;
};
document.documentElement = document.createElement("html");
document.body = document.createElement("body");
document.activeElement = document.body;
global.window = {
  document,
  HTMLIFrameElement: class {},
  HTMLElement: Element,
  event: undefined,
};
global.document = document;
global.Element = global.HTMLElement = global.HTMLButtonElement = Element;
document.defaultView = window;

const React = require("react");
const { createRoot } = require("react-dom/client");
const { flushSync } = require("react-dom");
require.extensions[".css"] = () => {};
for (const extension of [".ts", ".tsx"])
  require.extensions[extension] = (module, filename) => {
    const load = module.require.bind(module);
    module.require = (id) => load(id.replace(/^antd\/es\//, "antd/lib/"));
    module._compile(
      ts.transpileModule(fs.readFileSync(filename, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
      }).outputText,
      filename,
    );
  };
const { default: YearCalendar, loadYearView } = require(
  path.join(root, "src/workspace/YearCalendarSlot.tsx"),
);
global.WorkTimeApp = { ui: {} };
function snapshot(year) {
  return {
    year,
    restLabel: "休",
    workLabel: "班",
    totalHint: "总加班",
    averageHint: "平均加班",
    months: Array.from({ length: 12 }, (_, i) => {
      const key = year + "-" + String(i + 1).padStart(2, "0");
      return {
        month: i + 1,
        key,
        label: i + 1 + "月",
        description: key,
        overtime: "12",
        average: "0.50",
        offset: (new Date(year, i, 1).getDay() + 6) % 7,
        days: Array.from(
          { length: new Date(year, i + 1, 0).getDate() },
          (_, d) => ({
            date: key + "-" + String(d + 1).padStart(2, "0"),
            number: d + 1,
            description: key + " day " + (d + 1),
            today: i === 0 && d === 0,
            weekend: d % 7 > 4,
            holiday: d === 0,
            makeup: d === 1,
            color: { background: "#f4e7d6", text: "#3c4a45" },
            get lunar() {
              lunarReads++;
              return "初一";
            },
            festivals: d === 0 ? ["节日"] : [],
            badge: d === 0 ? "rest" : d === 1 ? "work" : "",
          }),
        ),
      };
    }),
  };
}
function all(node, predicate) {
  return [
    node,
    ...node.childNodes.flatMap((child) => all(child, predicate)),
  ].filter(predicate);
}
const host = document.createElement("div");
const view = createRoot(host);
const beforeMount = allocations;
flushSync(() => view.render(React.createElement(YearCalendar)));
const shellAllocations = allocations - beforeMount;
const page = host.firstChild;
const buttons = () => all(page, (node) => node.localName === "button");
const sections = () =>
  all(page, (node) => node.getAttribute?.("class") === "year-month");
assert.equal(
  shellAllocations,
  3,
  "Initial render allocates only the year shell",
);
assert.equal(
  buttons().length,
  0,
  "Initial shell allocates no empty day buttons",
);
assert.equal(sections().length, 0, "Initial shell allocates no empty months");
assert.equal(WorkTimeApp.ui.renderYearCalendar, undefined);

async function verifyYearPage() {
  await loadYearView();
  const { renderYearCalendar } = WorkTimeApp.ui;
  const a = snapshot(2026);
  renderYearCalendar(a, "2026-11");
  assert.equal(host.firstChild, page, "Data fills the existing year surface");
  const originalButtons = buttons();
  const originalSections = sections();
  const count = allocations;
  assert.equal(originalButtons.length, 504);
  assert.equal(originalSections.length, 12);
  assert.equal(originalButtons.filter((node) => !node.disabled).length, 365);
  assert.equal(
    all(page, (node) => node.getAttribute?.("class") === "year-day-number")
      .length,
    504,
  );
  assert.equal(
    all(page, (node) =>
      /year-ink|year-detail-colors|year-heat-labels/.test(
        node.getAttribute?.("class") || "",
      ),
    ).length,
    0,
  );
  for (let i = 0; i < 100; i++) {
    page.setAttribute("data-active", String(i % 2 === 0));
    renderYearCalendar(a, "2026-11");
  }
  assert.equal(allocations, count, "Warm entry allocates no elements");
  assert.deepEqual(buttons(), originalButtons);
  assert.deepEqual(sections(), originalSections);
  page.setAttribute("data-active", "true");
  const previousReads = lunarReads;
  renderYearCalendar(a, "2026-06");
  assert.equal(
    page.getAttribute("data-active"),
    "true",
    "React data updates retain controller visibility",
  );
  assert.equal(sections()[5].getAttribute("aria-current"), "true");
  assert.equal(sections()[10].getAttribute("aria-current"), null);
  assert.equal(allocations, count, "Month selection retains content nodes");
  assert.equal(
    lunarReads,
    previousReads,
    "Month selection skips date rendering",
  );
  console.log(
    JSON.stringify({
      initialYearShellElements: shellAllocations,
      firstYearButtons: originalButtons.length,
      monthSelectionDayReads: lunarReads - previousReads,
      measured: "Node React host element allocations and date data reads",
    }),
  );
  const focused = buttons().find(
    (node) => node.getAttribute("data-year-date") === "2026-01-01",
  );
  focused.focus();
  renderYearCalendar(snapshot(2028), "2028-06");
  assert.equal(buttons().filter((node) => !node.disabled).length, 366);
  assert.deepEqual(
    buttons(),
    originalButtons,
    "Changing year reuses all 504 controls",
  );
  assert.deepEqual(sections(), originalSections);
  assert.equal(
    document.activeElement,
    originalSections[0],
    "Padding no longer traps date focus",
  );
  const updated = snapshot(2028);
  updated.months[0].days[0].description = "updated record";
  renderYearCalendar(updated, "2028-06");
  assert.equal(
    buttons()
      .find((node) => node.getAttribute("data-year-date") === "2028-01-01")
      .getAttribute("aria-label"),
    "updated record",
  );
  flushSync(() => view.unmount());
  assert.equal(host.childNodes.length, 0);
  const css = require("postcss").parse(
    fs.readFileSync(path.join(root, "assets/css/calendar.css"), "utf8"),
  );
  const surfaces = css.nodes.find(
    (node) =>
      node.type === "rule" &&
      node.selector === ".panel-content > :is(.month-page, .year-page)",
  );
  assert.ok(surfaces);
  assert.ok(!surfaces.nodes.some((node) => node.prop === "will-change"));
  const composited = css.nodes.find(
    (node) =>
      node.type === "rule" &&
      node.selectors.includes(".panel-content > .year-page"),
  );
  assert.ok(
    composited?.selectors.includes(
      ".panel-content > .month-page:is(.is-attendance-incoming, .is-attendance-outgoing)",
    ),
  );
  assert.ok(
    composited.nodes.some(
      (node) =>
        node.prop === "will-change" && node.value === "transform, opacity",
    ),
  );
  assert.ok(
    surfaces.nodes.some(
      (node) =>
        node.prop === "contain" &&
        node.value.includes("layout") &&
        node.value.includes("paint"),
    ),
  );
  assert.ok(
    !surfaces.nodes.some((node) =>
      ["display", "position", "visibility"].includes(node.prop),
    ),
    "Mode changes cannot replace or remove permanent drawing surfaces",
  );
  assert.equal(
    all(
      page,
      (node) =>
        node.getAttribute?.("hidden") !== null &&
        node.getAttribute?.("hidden") !== undefined,
    ).length,
    0,
  );
  assert.ok(
    !css.nodes.some(
      (node) =>
        node.type === "rule" &&
        /(?:month-page|year-page)\[hidden\]/.test(node.selector),
    ),
    "Inactive calendar pages must remain laid out",
  );
  const declarations = (selector) => {
    const rule = css.nodes.find(
      (node) => node.type === "rule" && node.selector === selector,
    );
    assert.ok(rule, selector);
    return Object.fromEntries(
      rule.nodes
        .filter((node) => node.type === "decl")
        .map((node) => [node.prop, node.value]),
    );
  };
  assert.equal(declarations("body .year-day")["display"], "grid");
  assert.equal(declarations(".year-day-number").position, "relative");
  assert.equal(
    declarations(".year-day-number")["grid-area"],
    "1 / 1 / -1 / -1",
  );
  assert.equal(
    declarations(".year-day-number").transform.replace(/\s+/g, " "),
    "translate3d(0, var(--year-number-shift), 0) scale(var(--year-number-scale))",
  );
  assert.equal(
    declarations(".year-day-number").opacity,
    undefined,
    "Retained date numbers must never fade out during a display-mode change",
  );
  assert.equal(
    declarations(".year-detail-cell").opacity,
    "var(--year-detail-opacity)",
  );
  assert.ok(!css.toString().includes("is-mode-leaving"));
  assert.ok(
    declarations(".year-watermark").transition.includes("opacity 280ms"),
  );
  assert.ok(!declarations(".year-watermark").transition.includes("transform"));
  assert.equal(declarations(".year-detail-cell")["grid-area"], "2 / 1 / 3 / 2");
  assert.equal(declarations(".year-detail-cell").overflow, "hidden");
  assert.equal(
    declarations(".year-day-note-track > span").flex,
    "0 0 var(--year-note-height)",
  );
  assert.ok(
    !css.toString().includes("view-transition-old(year-display)"),
    "Annual mode text must never be overlaid by a second snapshot",
  );
  assert.ok(css.toString().includes("--year-cell-progress"));
  console.log(
    "Actual React year page: 12 months, 504 stable buttons, one number per slot, separate number/note grid rows, clipped notes, retained updates, focus and unmount verified (no browser).",
  );
}

verifyYearPage().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
