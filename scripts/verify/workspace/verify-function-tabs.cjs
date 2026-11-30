"use strict";
// Check the real Ant Design markup and footer constraints without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const postcss = require("postcss");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const source = fs.readFileSync(
  path.join(root, "src/workspace/tabs.tsx"),
  "utf8",
);
const moduleEntry = { exports: {} };
const mounts = [];
vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText,
  {
    module: moduleEntry,
    exports: moduleEntry.exports,
    WorkTimeApp: { i18n: { t: (key) => key } },
    require(name) {
      if (name === "../mount-view")
        return {
          mountView(host) {
            const mounted = { host, frames: [], disposed: false };
            mounts.push(mounted);
            return {
              render: (content) => mounted.frames.push(content),
              dispose: () => {
                mounted.disposed = true;
              },
            };
          },
        };
      return require(name.replace("antd/es/", "antd/lib/"));
    },
  },
);
const ids = [
  "notifications",
  "countdown",
  "weather",
  "games",
  "music",
  "tools",
];
const tabs = [...ids, "history"].map((id) => ({
  id,
  label: id === "history" ? "节日、历史、农历" : id,
  icon: "calendar",
  controls: id === "history" ? "dateInfoPanel" : id + "Panel",
  divider: id === "history",
}));
for (const active of [...ids, "history"]) {
  const markup = renderToStaticMarkup(
    React.createElement(moduleEntry.exports.FunctionTabs, {
      tabs,
      active,
      activate: () => {},
    }),
  );
  assert.equal((markup.match(/role="tab"/g) || []).length, tabs.length);
  assert.equal((markup.match(/role="tablist"/g) || []).length, 2);
  assert.equal((markup.match(/aria-selected="true"/g) || []).length, 1);
  assert.equal((markup.match(/data-has-active-tab="true"/g) || []).length, 1);
  assert.equal((markup.match(/data-has-active-tab="false"/g) || []).length, 1);
  const ancestors = [];
  let found = false;
  for (const match of markup.matchAll(/<(\/?)([\w-]+)\b([^>]*)>/g)) {
    const [, closing, tag, attributes] = match;
    if (closing) {
      ancestors.pop();
      continue;
    }
    if (
      attributes.includes('role="tab"') &&
      ancestors.some((node) => node.includes('data-node-key="history"'))
    ) {
      found = true;
      assert.ok(ancestors.some((node) => node.includes('role="tablist"')));
      assert.ok(ancestors.some((node) => node.includes("date-info-tabs")));
      assert.ok(attributes.includes(`aria-selected="${active === "history"}"`));
    }
    if (
      !["input", "img", "br", "hr", "link", "meta"].includes(tag) &&
      !match[0].endsWith("/>")
    )
      ancestors.push(attributes);
  }
  assert.equal(
    found,
    true,
    "date information uses a separate single-item Tabs",
  );
}
for (const active of [...ids, "history"]) {
  const host = {};
  const state = moduleEntry.exports.renderWorkspaceTabs(
    host,
    tabs,
    () => {},
    active,
  );
  const mounted = mounts.at(-1);
  assert.equal(mounted.frames.length, 1);
  assert.equal(
    mounted.frames[0].props.active,
    active,
    "First paint uses the restored selection",
  );
  state.select("weather");
  assert.equal(mounted.frames.at(-1).props.active, "weather");
  moduleEntry.exports.renderWorkspaceTabs(host, tabs, () => {}, "history");
  assert.equal(
    mounted.frames.at(-1).props.active,
    "history",
    "Rebuilding tabs uses the current page",
  );
  moduleEntry.exports.renderWorkspaceTabs(host, null);
  assert.equal(mounted.disposed, true);
}
const css = postcss.parse(
  fs.readFileSync(path.join(root, "src/styles/sidebar-layout.css"), "utf8"),
);
const notices = postcss.parse(
  fs.readFileSync(path.join(root, "src/styles/notifications.css"), "utf8"),
);
function declaration(selector, property, stylesheet = css) {
  let value;
  stylesheet.walkRules((rule) => {
    if (rule.selector.replace(/\s+/g, " ").trim() === selector)
      rule.walkDecls(property, (decl) => (value = decl.value));
  });
  return value;
}
const item =
  "body .editor .function-tabs.ant-tabs > .ant-tabs-nav .ant-tabs-tab";
const dateTab = "body .editor .function-tabs.date-info-tabs";
const notificationRail = "body .editor #editorInfo .notification-summary";
assert.equal(
  declaration("body .editor > .sidebar-functions", "--sidebar-tab-width"),
  "40px",
);
assert.equal(declaration(item, "padding"), "0");
assert.equal(declaration(item, "flex"), "0 0 var(--sidebar-tab-width)");
assert.equal(declaration(item, "height"), "100%");
assert.equal(declaration(item, "width"), "var(--sidebar-tab-width)");
assert.equal(declaration(dateTab, "width"), declaration(item, "width"));
assert.equal(
  declaration(notificationRail, "width", notices),
  declaration(dateTab, "width"),
);
assert.equal(declaration(notificationRail, "inset-inline-end", notices), "0");
assert.equal(declaration("body .editor .notification-tabs", "padding"), "0");
assert.equal(
  declaration("body .editor .function-tabs .ant-tabs-nav-list", "width"),
  "auto",
);
assert.equal(
  declaration(
    "body .editor .function-tabs.ant-tabs > .ant-tabs-nav::before",
    "border",
  ),
  "0",
);
assert.equal(declaration(dateTab, "margin-inline-start"), "auto");
assert.equal(
  declaration(
    'body .editor .function-tabs[data-has-active-tab="false"] .ant-tabs-ink-bar',
    "display",
  ),
  "none",
  "Inactive Tabs groups suppress the indicator left behind by a previous selection",
);
const controller = fs.readFileSync(
  path.join(root, "assets/js/date-info-ui.js"),
  "utf8",
);
assert.ok(controller.includes("workspaceViews.HistoryTimeline"));
assert.ok(
  controller.includes('node("section", undefined, "festival-section")'),
);
assert.ok(controller.includes('node("dl", undefined, "date-info-rows")'));
assert.ok(controller.includes('node("div", undefined, "almanac-sheet")'));
assert.ok(!controller.includes("workspaceViews.DateInformation"));
const body = acorn.parse(controller, { ecmaVersion: "latest" }).body[0]
  .expression.callee.body.body;
const refreshTabs = body.find(
  (node) =>
    node.type === "FunctionDeclaration" && node.id.name === "refreshTabs",
);
const functionTab = body
  .filter((node) => node.type === "VariableDeclaration")
  .flatMap((node) => node.declarations)
  .find((node) => node.id.name === "functionTab");
assert.ok(refreshTabs && functionTab);
const run = (saved, { date = "", target } = {}) => {
  const frames = [];
  const providers = [
    "notifications",
    "countdown",
    "weather",
    "history",
    "festivals",
    "almanac",
  ].map((id) => ({ id, label: id, icon: "calendar" }));
  const context = vm.createContext({
    disposed: false,
    active: saved,
    date,
    toolIds: ["reader", "typing", "vocabulary"],
    dateViews: ["festivals", "history", "almanac"],
    selectedDateView: saved,
    icons: { calendar: "calendar" },
    bar: {},
    functionTabMotion: target ? { target } : null,
    updateNotificationBadge() {},
    updateWeatherTabIcon() {},
    render() {
      frames.push({ rendered: context.active });
    },
    WorkTimeApp: {
      services: {
        dateInfo: {
          list: () => providers.map((provider) => ({ ...provider })),
        },
      },
      i18n: { t: (key) => key, config: { almanac: true } },
      ui: {
        musicText: () => "music",
        music: { refresh() {} },
        reader: { refresh() {} },
        typing: { refresh() {} },
        vocabulary: { refresh() {} },
        renderWorkspaceTabs(_host, tabs, _activate, active) {
          frames.push({ selected: active, tabs });
          return { select() {} };
        },
      },
    },
  });
  vm.runInContext(
    "const functionTab = " +
      controller.slice(functionTab.init.start, functionTab.init.end) +
      ";",
    context,
  );
  vm.runInContext(
    controller.slice(refreshTabs.start, refreshTabs.end),
    context,
  );
  context.refreshTabs();
  return { context, frames };
};
for (const saved of [
  ...ids,
  "festivals",
  "history",
  "almanac",
  "reader",
  "typing",
  "vocabulary",
]) {
  const expected = ["festivals", "history", "almanac"].includes(saved)
    ? "history"
    : ["reader", "typing", "vocabulary"].includes(saved)
      ? "tools"
      : saved;
  const first = run(saved);
  assert.equal(
    first.frames.length,
    1,
    "Selection restores before the first selected date is available",
  );
  assert.equal(first.frames[0].selected, expected, saved);
  const ready = run(saved, { date: "2026-11-29" });
  assert.equal(ready.frames[0].selected, expected);
  assert.equal(
    ready.frames[1].rendered,
    saved,
    "Content and selected Tab use the same restored state",
  );
}
assert.equal(
  run("missing-provider").frames[0].selected,
  "notifications",
  "Invalid saved pages use the notification fallback",
);
assert.equal(
  run("notifications", { target: "weather" }).frames[0].selected,
  "weather",
  "Refreshing keeps an in-flight navigation target selected",
);
console.log(
  "Restored page selection, first-paint Tabs, single-item date Tabs, exclusive indicators, provider fallback and pending navigation verified without a browser.",
);
