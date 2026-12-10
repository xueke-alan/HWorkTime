"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const postcss = require("postcss");
const acorn = require("acorn");
const { loadBtn } = require("./verify-btn.cjs");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const toolbarSource = read("src/workspace/ToolbarSegmented.tsx");
assert(toolbarSource.includes("import Segmented, { type SegmentedProps }"));
assert(!toolbarSource.includes('from "antd/es/radio"'));
assert(
  !/getBoundingClientRect|ResizeObserver|--view-left|--view-right/.test(
    toolbarSource,
  ),
);
const moduleEntry = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(toolbarSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText,
  {
    module: moduleEntry,
    exports: moduleEntry.exports,
    require(name) {
      if (name === "./selection-queue")
        return loadReactModule("src/workspace/selection-queue.ts");
      return name.endsWith(".css")
        ? {}
        : require(name.replace("antd/es/", "antd/lib/"));
    },
  },
);
const Toolbar = moduleEntry.exports.default;
for (const size of [undefined, "small"]) {
  const markup = renderToStaticMarkup(
    React.createElement(Toolbar, {
      size,
      value: "ordered",
      options: ["ordered", "random"],
    }),
  );
  assert.equal(
    markup.includes("toolbar-segmented--small"),
    size === "small",
    "Small controls opt in without changing existing toolbar sizing",
  );
}
for (const options of [
  ["calendar", "analysis"],
  [1, 2, 0],
  [
    {
      value: "calendar",
      label: React.createElement("span", { "data-view": "calendar" }, "日历"),
      icon: React.createElement("svg"),
    },
    { value: "analysis", label: "分析", disabled: true },
  ],
]) {
  const first = typeof options[0] === "object" ? options[0].value : options[0];
  for (const disabled of [false, true]) {
    const props = {
      value: first,
      options,
      disabled,
      name: "toolbar-test",
      "aria-label": "Views",
      "aria-controls": "calendar",
    };
    const markup = renderToStaticMarkup(React.createElement(Toolbar, props));
    const inputs = [...markup.matchAll(/<input\b[^>]*>/g)].map(
      (match) => match[0],
    );
    assert.equal(inputs.length, options.length);
    assert(
      inputs.every(
        (input) =>
          input.includes('type="radio"') &&
          input.includes('name="toolbar-test"'),
      ),
    );
    assert.equal(
      inputs.filter((input) => input.includes('checked=""')).length,
      1,
    );
    if (disabled)
      assert(inputs.every((input) => input.includes('disabled=""')));
    assert(
      markup.includes('role="radiogroup"') &&
        markup.includes('aria-controls="calendar"'),
    );
    assert(markup.includes("ant-segmented-item-selected"));
  }
}

function loadReactModule(file, imports = {}, globals = {}) {
  const entry = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(read(file), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      module: entry,
      exports: entry.exports,
      ...globals,
      require(name) {
        if (name.endsWith(".css")) return {};
        return imports[name] || require(name.replace("antd/es/", "antd/lib/"));
      },
    },
  );
  return entry.exports;
}
const menu = loadReactModule(
  "src/workspace/WorkspaceMenubar.tsx",
  {
    "./ToolbarSegmented": { default: Toolbar },
    "./selection-queue": loadReactModule("src/workspace/selection-queue.ts"),
    "../components/Btn": { default: loadBtn() },
    "../tabler-icons": loadReactModule("src/tabler-icons.tsx"),
    "../ApplicationTheme": { useLanguage() {} },
  },
  {
    document: { getElementById: () => null },
    WorkTimeApp: {
      i18n: { t: (key) => key },
      isDevelopmentEnabled: () => false,
      ui: {},
    },
  },
).default;
const menuMarkup = renderToStaticMarkup(React.createElement(menu));
const monthBoundary = menuMarkup.match(
  /<div class="workspace-function-item" data-workspace-function="month">([\s\S]*?<\/button>)<\/div>/,
);
assert.ok(
  monthBoundary,
  "React batch button must have its own function-item boundary",
);
assert.ok(monthBoundary[1].includes('id="batchToggle"'));
assert.ok(monthBoundary[1].includes('href="#icon-stacks"'));
assert.equal([...menuMarkup.matchAll(/id="batchToggle"/g)].length, 1);
assert.ok(
  !menuMarkup.replace(monthBoundary[0], "").includes('href="#icon-stacks"'),
  "No batch-edit icon can be emitted outside the gated month subtree",
);

const rules = [];
for (const file of [
  "src/styles/toolbar-segmented.css",
  "assets/css/calendar.css",
  "assets/css/analysis.css",
  "assets/css/editor.css",
]) {
  const css = postcss.parse(read(file));
  css.walkRules((rule) => rules.push(rule));
  css.walkDecls((decl) =>
    assert(
      !/--view-left|--view-right|--year-footer-shift|--leave-value-offset|--leave-unit-offset/.test(
        decl.value,
      ),
    ),
  );
}
function value(selector, property) {
  return rules
    .filter((rule) => rule.selector === selector)
    .flatMap((rule) => rule.nodes.filter((node) => node.prop === property))
    .at(-1)?.value;
}
assert.equal(
  value(
    ".toolbar-segmented.ant-segmented .ant-segmented-item-selected::before,\n.toolbar-segmented.ant-segmented .ant-segmented-thumb::before",
    "opacity",
  ),
  "1",
);
assert.equal(
  value(".toolbar-segmented.ant-segmented .ant-segmented-item::after", "width"),
  "auto",
  "Hover paint stays within the option",
);
assert.equal(
  value(".toolbar-segmented.ant-segmented .ant-segmented-thumb", "background"),
  "transparent",
  "The library thumb uses the same inset paint as the resting selection",
);
assert(
  !/visibility:\s*hidden/.test(
    rules
      .find(
        (rule) =>
          rule.selector ===
          ".toolbar-segmented.ant-segmented .ant-segmented-thumb",
      )
      .toString(),
  ),
  "The library thumb stays visible throughout its native motion lifecycle",
);
assert.equal(
  value(".analysis-legends", "padding-inline-start"),
  "calc(var(--analysis-legend-inset, 56px) - 4px)",
  "The legend dot's center aligns with the first chart column",
);
assert.equal(
  value(
    "body .calendar-footer .year-scale > :is(.year-min, .year-max)",
    "width",
  ),
  "auto",
);
assert.equal(
  value("body .editor #dayForm .leave-inline #dayLeave", "position"),
  undefined,
  "Ant's numeric input must stay in its control's normal flow",
);
assert.equal(
  value("body .editor #dayForm .leave-inline #dayLeave", "opacity"),
  undefined,
  "The panel owns visibility rather than its nested numeric input",
);

const calendar = read("assets/js/ui/calendar.js");
assert(
  !/updateYearFooterShift|prepareYearLegendLabel|scrollWidth|_clearTimer/.test(
    calendar,
  ),
);
const legendRealm = vm.createContext({});
const yearRenderer = read("assets/js/ui/year-renderer.js");
const calendarFactory = acorn
  .parse(yearRenderer, { ecmaVersion: "latest" })
  .body.find((node) => node.expression?.type === "AssignmentExpression")
  .expression.right;
const legendFunction = calendarFactory.body.body.find(
  (node) =>
    node.type === "FunctionDeclaration" &&
    node.id.name === "setYearLegendLabels",
);
assert(legendFunction);
vm.runInContext(
  yearRenderer.slice(legendFunction.start, legendFunction.end),
  legendRealm,
);
const labels = [0, 1].map(() => ({
  textContent: "",
  setAttribute(name, text) {
    this[name] = text;
  },
  getBoundingClientRect() {
    assert.fail("Legend updates must not measure labels");
  },
}));
legendRealm.setYearLegendLabels([
  [labels[0], "-12.5 h"],
  [labels[1], "20 h"],
]);
assert.equal(labels[0].textContent, "-12.5 h");
assert.equal(labels[1]["aria-hidden"], "false");
legendRealm.setYearLegendLabels([
  [labels[0], ""],
  [labels[1], ""],
]);
assert(
  labels.every(
    (label) => label.textContent === "" && label["aria-hidden"] === "true",
  ),
);

const leaveDocument = { body: {} };
function node() {
  const attributes = new Map();
  return {
    inert: false,
    unavailable: false,
    matches() {
      return this.unavailable;
    },
    setAttribute(name, text) {
      attributes.set(name, text);
    },
    getAttribute: (name) => attributes.get(name),
    focus() {
      leaveDocument.activeElement = this;
    },
    getBoundingClientRect() {
      assert.fail("Leave editing must not measure positions");
    },
  };
}
const panel = node(),
  toggle = node(),
  area = node(),
  action = node(),
  unavailable = node(),
  leaveInput = node();
unavailable.unavailable = true;
let leaveSelected = false;
leaveInput.select = () => (leaveSelected = true);
panel.contains = (element) => element === leaveInput;
const row = {
  children: [area, action, unavailable],
  contains(element) {
    return element === toggle || this.children.includes(element);
  },
};
toggle.focus();
const editor = read("assets/js/ui/editor.js");
const leaveRealm = vm.createContext({
  document: leaveDocument,
  WorkTimeApp: {
    ui: {
      workspaceViews: {
        transitionDayActions(_normal, _panel, _open, reveal) {
          reveal();
        },
      },
    },
  },
  $: (id) =>
    ({
      dayLeavePanel: panel,
      dayLeaveToggle: toggle,
      dayDefaultActions: row,
      dayLeave: leaveInput,
    })[id],
});
vm.runInContext(
  editor.slice(
    editor.indexOf("  function setLeavePanel("),
    editor.indexOf("  function openLeavePanel("),
  ),
  leaveRealm,
);
leaveRealm.setLeavePanel(true);
assert.equal(panel.inert, false);
assert.equal(toggle.getAttribute("aria-expanded"), "true");
assert.equal(area.inert, true);
assert.equal(panel.hidden, false);
assert.equal(row.hidden, true);
assert.equal(row.inert, true);
assert.equal(action.inert, true);
assert.equal(leaveDocument.activeElement, leaveInput);
assert.equal(leaveSelected, true);
leaveRealm.setLeavePanel(false, true);
assert.equal(panel.inert, true);
assert.equal(toggle.inert, false);
assert.equal(leaveDocument.activeElement, toggle);
assert.equal(action.inert, false);
assert.equal(unavailable.inert, true);
assert.equal(panel.hidden, true);
assert.equal(row.hidden, false);
assert.equal(row.inert, false);

let reads = 0,
  draws = 0,
  plotWidth = 760,
  desktop = true,
  drawnWidth,
  legendInset;
const plot = {
  getBoundingClientRect() {
    reads++;
    return { width: plotWidth, height: 420 };
  },
  querySelector() {
    assert.fail("Legend indentation must not query SVG geometry");
  },
};
const analysis = read("assets/js/ui/analysis.js");
const graphics = { ui: {} };
vm.runInNewContext(read("assets/js/ui/analysis-graphics.js"), {
  WorkTimeApp: graphics,
});
const { chartLayout } = graphics.ui.createAnalysisGraphics({});
const chartRealm = vm.createContext({
  currentData: { calendarDays: Array(30) },
  getView: () => ({ analysisMode: true }),
  window: { matchMedia: () => ({ matches: desktop }), document: {} },
  plot,
  $: () => ({
    style: {
      setProperty(name, value) {
        assert.equal(name, "--analysis-legend-inset");
        legendInset = value;
      },
    },
  }),
  chartLayout,
  groupFrom: () => null,
  lastSize: "",
  selectedDate: null,
  selectedSegment: null,
  cancelHover() {},
  syncMarkup() {
    draws++;
  },
  chart: (_data, width) => {
    drawnWidth = width;
    return "svg";
  },
  selectDate() {},
});
vm.runInContext(
  analysis.slice(
    analysis.indexOf("  function drawChart("),
    analysis.indexOf("  const resize ="),
  ),
  chartRealm,
);
chartRealm.drawChart();
chartRealm.drawChart();
assert.equal(reads, 2, "Only responsive plot dimensions are read");
assert.equal(draws, 1);
assert.equal(legendInset, 56 + (760 - 56) / 60 + "px");
desktop = false;
plotWidth = 1000;
chartRealm.drawChart();
assert.equal(
  drawnWidth,
  1000,
  "Wide mobile charts keep SVG units aligned with legend CSS pixels",
);
assert.equal(legendInset, 56 + (1000 - 56) / 60 + "px");
plotWidth = 500;
chartRealm.drawChart();
assert.equal(
  drawnWidth,
  760,
  "Narrow charts retain the scrollable minimum width",
);
assert.equal(legendInset, 56 + (760 - 56) / 60 + "px");
assert(!/getScreenCTM|legendX/.test(analysis));
console.log(
  "Native toolbar Segmented, inset thumb paint, input states, typed callbacks, legend labels, leave focus/inert handling and measurement-free legend indentation verified.",
);
