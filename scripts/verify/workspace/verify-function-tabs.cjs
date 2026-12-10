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
const ids = ["notifications", "countdown", "weather", "games", "music"];
const orderedIds = [...ids, "tools", "history"];
const tabs = orderedIds.map((id) => ({
  id,
  label: id === "history" ? "节日、历史、农历" : id,
  icon: id === "games" ? "brand-apple-arcade" : "calendar",
  controls: id === "history" ? "dateInfoPanel" : id + "Panel",
  divider: id === "history",
}));
for (const active of orderedIds) {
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
  assert.deepEqual(
    Array.from(
      markup.matchAll(/data-node-key="([^"]+)"/g),
      (match) => match[1],
    ),
    orderedIds,
  );
  assert.ok(markup.includes('href="#icon-brand-apple-arcade"'));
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
for (const active of orderedIds) {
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
const workspace = postcss.parse(
  fs.readFileSync(path.join(root, "src/styles/workspace.css"), "utf8"),
);
const pageLayout = postcss.parse(
  fs.readFileSync(path.join(root, "assets/css/layout.css"), "utf8"),
);
const notices = postcss.parse(
  fs.readFileSync(path.join(root, "src/styles/notifications.css"), "utf8"),
);
const agenda = postcss.parse(
  fs.readFileSync(path.join(root, "assets/css/agenda.css"), "utf8"),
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
const drawerArea = "body .editor.agenda-sidebar .date-info-area";
const openDrawerArea =
  "body .editor.agenda-sidebar.agenda-auxiliary-open .date-info-area";
const drawerStrip = "body .editor.agenda-sidebar .agenda-drawer-grip";
const drawerShadow = drawerStrip + "::before";
const drawerBorder =
  "body .editor.agenda-sidebar .agenda-drawer-content-border";
const sidebarWidths = [];
workspace.walkDecls(/^--editor-sidebar-width(?:-limit)?$/, (decl) => {
  sidebarWidths.push([
    decl.prop,
    decl.parent.parent.params,
    decl.value.replace(/\s+/g, ""),
  ]);
});
assert.deepEqual(sidebarWidths, [
  ["--editor-sidebar-width", undefined, "290px"],
  [
    "--editor-sidebar-width",
    "(min-width: 1151px)",
    "min(clamp(300px,calc(3.125vw+250px),320px),clamp(280px,calc(100dvh-390px),320px),var(--editor-sidebar-width-limit,320px))",
  ],
  ["--editor-sidebar-width-limit", "(1150px < width <= 1920px)", "290px"],
]);
pageLayout.walkDecls("--editor-sidebar-width", () => {
  assert.fail("The legacy layout must use the shared right sidebar width");
});
const squareArea =
  "body .editor:not(.agenda-sidebar) > .sidebar-functions > .date-info-area";
assert.equal(declaration(squareArea, "aspect-ratio"), "1");
assert.equal(declaration(squareArea, "box-sizing"), "content-box");
assert.equal(declaration(squareArea, "flex"), "none");
assert.equal(declaration(squareArea, "align-self"), "center");
assert.equal(
  declaration(squareArea, "inline-size"),
  "min(100%, var(--editor-sidebar-width))",
);
assert.equal(declaration("body .editor > .sidebar-functions", "flex"), "none");
assert.equal(
  declaration("body .editor .notification-tabs", "height"),
  "var(--sidebar-tabs-height, 32px)",
);
assert.equal(
  declaration(drawerArea, "height", agenda),
  "0",
  "The collapsed drawer reserves no content height",
);
assert.equal(
  declaration(openDrawerArea, "height", agenda),
  "max(var(--date-info-height), var(--date-info-min-height))",
  "The expanded drawer reserves only the content height",
);
assert.equal(declaration(drawerArea, "overflow", agenda), "visible");
assert.equal(
  declaration(drawerArea, "clip-path", agenda),
  "inset(var(--agenda-drawer-clip-top) 0 0)",
);
assert.equal(
  declaration(drawerArea, "--agenda-drawer-clip-top", agenda),
  "calc(0px - var(--agenda-drawer-grip-height) - var(--agenda-drawer-shadow-outset))",
);
assert.equal(declaration(drawerStrip, "width", agenda), "100%");
assert.equal(declaration(drawerStrip, "position", agenda), "absolute");
assert.equal(declaration(drawerStrip, "inset", agenda), "auto 0 100%");
assert.equal(
  declaration(drawerStrip, "height", agenda),
  "var(--agenda-drawer-grip-height)",
  "The floating grip retains its visible height and hit area",
);
assert.equal(
  declaration(drawerArea, "background", agenda),
  "var(--theme-surface-paper, var(--paper))",
);
assert.equal(declaration(drawerStrip, "background", agenda), "inherit");
assert.equal(declaration(drawerStrip, "box-shadow", agenda), "none");
assert.match(declaration(drawerShadow, "box-shadow", agenda), /^0 -/);
assert.equal(
  declaration(drawerShadow, "clip-path", agenda),
  "inset(calc(-1 * var(--agenda-drawer-shadow-outset)) 0 100%)",
);
assert.equal(declaration(drawerShadow, "pointer-events", agenda), "none");
assert(declaration(drawerStrip, "border-top", agenda));
assert.equal(declaration(drawerArea, "border-top", agenda), undefined);
assert.equal(declaration(drawerBorder, "inset", agenda), "0 0 auto");
assert.equal(
  declaration(drawerBorder, "border-top", agenda),
  "1px solid var(--line)",
);
assert.equal(declaration(drawerBorder, "opacity", agenda), "0");
assert.equal(
  declaration(".agenda-drawer-content-border", "display", agenda),
  "none",
);
assert.equal(
  declaration(
    "body .editor.agenda-sidebar.agenda-auxiliary-full-height .date-info-area",
    "top",
    agenda,
  ),
  "calc(var(--column-header-height, 68px) + 8px + var(--agenda-drawer-grip-height))",
  "The floating grip clears the full-height drawer heading by 8px",
);
assert.equal(
  declaration(
    "body .editor.agenda-sidebar .date-info-area",
    "position",
    agenda,
  ),
  "absolute",
  "Both drawer sizes use the anchored overlay",
);
assert.equal(
  declaration(
    "body .editor.agenda-sidebar:not(.agenda-auxiliary-open) .date-info-area > :not(.agenda-drawer-grip)",
    "display",
    agenda,
  ),
  "none",
  "Collapsed content stays out of the focus order",
);
assert.equal(
  declaration("body .editor.agenda-sidebar > .sidebar-functions", "flex"),
  "0 0 auto",
  "Only the bottom Tabs reserve space in agenda mode",
);
assert.equal(
  declaration("body .editor .sidebar-functions > .date-info-area", "flex"),
  "1 1 0",
  "Docked information fills the footer space above the Tabs",
);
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
  declaration("body .editor .function-tabs .notification-tab", "border-radius"),
  "0",
);
agenda.walkRules((rule) => {
  assert.doesNotMatch(
    rule.selector,
    /\.notification-tab\[aria-expanded|\.ant-tabs-ink-bar/,
    "Drawer expansion must not override Ant Design's selected Tab styles",
  );
});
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
const navigate = body.find(
  (node) => node.type === "FunctionDeclaration" && node.id.name === "navigate",
);
const drawerIsCollapsed = body.find(
  (node) => node.id?.name === "drawerIsCollapsed",
);
const tabActivation = body.filter((node) =>
  ["showFunctionTab", "activateFunctionTab", "openGames"].includes(
    node.id?.name,
  ),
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
    navigationRevision: 0,
    active: saved,
    rememberTab() {},
    previousMusicView: "notifications",
    date,
    toolIds: ["typing", "vocabulary"],
    dateViews: ["festivals", "history", "almanac"],
    selectedDateView: saved,
    icons: { calendar: "calendar" },
    bar: {},
    Event,
    gamesPanel: new EventTarget(),
    editor: { classList: { contains: () => false } },
    sidebarApps: {
      selectTab: (id, select) => select(id),
      ids: ["reader", "vocabulary"],
      controls:
        "toolsPanel readerPanel readerSidebarPanel vocabularyMiniPanel vocabularyPanel",
      leaveFor() {},
    },
    tabAfterCollapse: null,
    requestAuxiliary: () => true,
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
        music: {
          refresh() {},
          open({ mini, valid }) {
            context.musicValid = valid;
            frames.push({ mini });
          },
        },
        reader: { refresh() {} },
        typing: { refresh() {} },
        vocabulary: { refresh() {} },
        renderWorkspaceTabs(_host, tabs, activate, active) {
          frames.push({ selected: active, tabs, activate });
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
  for (const node of [
    drawerIsCollapsed,
    ...tabActivation,
    refreshTabs,
    navigate,
  ])
    vm.runInContext(controller.slice(node.start, node.end), context);
  context.refreshTabs();
  return {
    context,
    frames,
  };
};
const bootEnd = body.find(
  (node) =>
    node.type === "VariableDeclaration" &&
    node.declarations.some((decl) => decl.id.name === "toolIds"),
).start;
for (const development of [true, false]) {
  const boot = vm.runInNewContext(
    controller.slice(body[0].start, bootEnd) + "\nactive;",
    {
      WorkTimeApp: {
        isDevelopmentEnabled: () => development,
        ui: { createEventScope: () => ({}) },
      },
      localStorage: {
        getItem(key) {
          assert.equal(key, "worktime.dateInfo.activeTab");
          return "pocket-pet";
        },
      },
    },
  );
  assert.equal(boot, "games");
}

for (const saved of [
  ...orderedIds,
  "festivals",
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
  assert.deepEqual(
    Array.from(first.frames[0].tabs, (tab) => tab.id),
    orderedIds,
  );
  assert.equal(
    first.frames[0].tabs.find((tab) => tab.id === "games").icon,
    "brand-apple-arcade",
  );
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
assert.equal(run("tools", { target: "reader" }).frames[0].selected, "tools");
const gameEntry = run("weather");
let gameReselects = 0;
gameEntry.context.gamesPanel.addEventListener(
  "worktime:games-tab-reselect",
  (event) => {
    gameReselects++;
    event.preventDefault();
  },
);
gameEntry.frames[0].activate("games");
assert.equal(gameEntry.context.active, "games");
assert.equal(gameReselects, 0, "Entering Games does not request an exit");
const beforeGameReselect = gameEntry.context.navigationRevision;
gameEntry.frames[0].activate("games");
assert.equal(gameReselects, 1);
assert.equal(gameEntry.context.navigationRevision, beforeGameReselect);
gameEntry.context.activateFunctionTab("games");
assert.equal(
  gameReselects,
  1,
  "Programmatic selection does not request an exit",
);
gameEntry.context.functionTabMotion = { target: "weather" };
gameEntry.frames[0].activate("games");
assert.equal(gameReselects, 1, "A quick return to Games stays a tab switch");
const { context: tools } = run("tools");
const musicEntry = run("countdown");
assert.equal(
  musicEntry.frames[0].tabs.find((tab) => tab.id === "music").controls,
  "musicPanel",
);
musicEntry.frames[0].activate("music");
assert.deepEqual(musicEntry.frames.at(-1), { mini: true });
assert.equal(musicEntry.context.active, "countdown");
assert(musicEntry.context.musicValid());
musicEntry.context.rememberTab = () => {};
vm.runInContext(
  controller.slice(navigate.start, navigate.end),
  musicEntry.context,
);
musicEntry.frames[0].activate("weather");
assert.equal(musicEntry.context.active, "weather");
assert(
  !musicEntry.context.musicValid(),
  "A late music load cannot retake the tab",
);
tools.rememberTab = () => {};
const closed = [];
tools.WorkTimeApp.ui.overtimeApplication = {
  close: () => closed.push(tools.active),
};
tools.WorkTimeApp.ui.vocabulary.isMini = true;
vm.runInContext(controller.slice(navigate.start, navigate.end), tools);
for (const id of [
  "notifications",
  "countdown",
  "weather",
  "history",
  "games",
  "tools",
  "music",
  "reader",
  "typing",
]) {
  tools.navigate(id);
  assert.equal(tools.active, id);
  assert.equal(closed.length, 0, `${id} must leave the application open`);
}
assert.equal(tools.previousMusicView, "tools");
tools.navigate("tools");
tools.navigate("vocabulary");
assert.equal(
  closed.length,
  0,
  "Opening compact vocabulary leaves the form open",
);
vm.runInContext(
  controller.slice(
    body.find((node) => node.id?.name === "showSidebarApp").start,
    body.find((node) => node.id?.name === "showSidebarApp").end,
  ),
  tools,
);
for (const id of ["vocabulary", "reader"]) {
  tools.showSidebarApp(id, true, true);
  tools.showSidebarApp(id, false, true);
}
assert.deepEqual(
  closed,
  ["vocabulary", "vocabulary"],
  "Only expanded tools close the overtime form",
);

const expanded = new Map();
const classes = new Set([
  "agenda-sidebar",
  "is-settings-open",
  "is-page-settings-open",
]);
const tracks = [];
const grip = new Map();
const listeners = new Map();
let focusedTab;
let sidebarView = false;
let normalAreaHidden = false;
let paintedTop;
let holdTracks = false;
let observerDisconnected = false;
let areaTabIndex = "3";
const drawerGrip = {
  inert: false,
  remove() {},
  offsetHeight: 27,
  setAttribute: (key, value) => grip.set(key, value),
};
const drawerContentBorder = { setAttribute() {}, remove() {} };
const notificationTabs = {};
const timeline = { currentTime: 100 };
const drawer = vm.createContext({
  document: { timeline },
  window: {
    getComputedStyle: () => ({ opacity: "0.4" }),
    ResizeObserver: class {
      observe() {}
      disconnect() {
        observerDisconnected = true;
      }
    },
  },
  active: true,
  pane: {},
  make: (tag) => (tag === "button" ? drawerGrip : drawerContentBorder),
  t: (key) => key,
  auxiliaryArea: {
    getAttribute: () => areaTabIndex,
    setAttribute: (key, value) => {
      areaTabIndex = value;
    },
    set tabIndex(value) {
      areaTabIndex = String(value);
    },
    removeAttribute: () => {
      areaTabIndex = null;
    },
    prepend() {},
    classList: {
      contains: (name) => name === "has-sidebar-view" && sidebarView,
    },
    getBoundingClientRect: () => ({
      height: !classes.has("agenda-sidebar") && normalAreaHidden ? 0 : 260,
      top:
        paintedTop ??
        (!classes.has("agenda-sidebar")
          ? 640
          : classes.has("agenda-auxiliary-full-height")
            ? 76 + drawerGrip.offsetHeight
            : classes.has("agenda-auxiliary-open")
              ? 600
              : 900),
    }),
  },
  WorkTimeApp: {
    ui: {
      sidebarApps: {
        panel: { getBoundingClientRect: () => ({ top: 105, height: 795 }) },
      },
    },
  },
  editor: {
    style: { removeProperty() {} },
    querySelector(selector) {
      if (selector === ".date-info-area") return drawer.auxiliaryArea;
      if (selector === ".notification-tabs") return notificationTabs;
      if (selector === '.notification-tab[aria-selected="true"]')
        return { dataset: { tab: "notifications" } };
      return {
        focus: () => {
          focusedTab = selector;
        },
      };
    },
    classList: {
      contains: (name) => classes.has(name),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
    },
    querySelectorAll: () =>
      orderedIds.map((id) => ({
        dataset: { tab: id },
        setAttribute: (name, value) => expanded.set(id, value),
        removeAttribute: () => expanded.delete(id),
      })),
  },
  canAnimate: () => true,
  animationCompat: {
    animateHeld(element, frames, { duration }, startTime) {
      const { promise, resolve: finish } = Promise.withResolvers();
      const track = {
        element,
        frames,
        duration,
        startTime,
        finish,
        cancelled: false,
      };
      tracks.push(track);
      if (!holdTracks) finish();
      return {
        cancel() {
          track.cancelled = true;
          finish();
          paintedTop = undefined;
        },
        finished: promise,
      };
    },
  },
});
for (const file of process.argv.includes("--published")
  ? ["_site/assets/js/ui/agenda-feature.min.js"]
  : ["assets/js/ui/agenda-view-rules.js", "assets/js/ui/agenda-drawer.js"])
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), drawer);
drawer.WorkTimeApp.ui.animationCompat = drawer.animationCompat;
const agendaDrawer = drawer.WorkTimeApp.ui.createAgendaDrawer({
  ...drawer,
  onExit: () => agendaDrawer.syncEditor(),
  isActive: () => drawer.active,
});
agendaDrawer.bind((node, name, callback) =>
  listeners.set(node === drawerGrip ? "grip-click" : name, callback),
);
const agendaTabs = run("notifications");
agendaTabs.context.editor.classList.contains = (name) => classes.has(name);
agendaTabs.context.navigate = (id, afterRender) => {
  agendaTabs.frames.push({
    navigated: id,
    collapsed: agendaTabs.context.drawerIsCollapsed(),
  });
  afterRender?.();
};
agendaTabs.context.requestAuxiliary = (id, open) => {
  const event = new CustomEvent("worktime:auxiliaryrequest", {
    cancelable: true,
    detail: { id, open },
  });
  listeners.get("worktime:auxiliaryrequest")(event);
  return !event.defaultPrevented;
};
const activate = agendaTabs.frames[0].activate;
agendaDrawer.setOpen(false);
assert(
  !classes.has("agenda-auxiliary-open"),
  "Settings starts with the drawer closed",
);
for (const id of orderedIds) assert.equal(expanded.get(id), "false");
assert.equal(grip.get("aria-expanded"), "false");
assert.equal(grip.get("aria-label"), "expandDrawer");
listeners.get("grip-click")();
assert.equal(expanded.get("notifications"), "true");
assert.equal(grip.get("aria-expanded"), "true");
assert.equal(grip.get("aria-label"), "collapseDrawer");
assert.equal(tracks.at(-1).frames[0].transform, "translateY(300px)");
listeners.get("grip-click")();
assert.equal(focusedTab, '.notification-tab[data-tab="notifications"]');
assert.equal(
  tracks.at(-1).frames[1].clipPath,
  "inset(var(--agenda-drawer-clip-top) 0px 300px 0px)",
);
agendaDrawer.settle();
activate("tools");
assert.equal(tracks.at(-1).duration, 320);
assert.equal(expanded.get("tools"), "true");
activate("weather");
assert.equal(expanded.get("tools"), "false");
assert.equal(expanded.get("weather"), "true");
const beforeReselect = tracks.length;
activate("weather");
assert.equal(expanded.get("weather"), "true");
assert.equal(
  tracks.length,
  beforeReselect,
  "Selecting the current tab keeps the drawer open",
);
paintedTop = 690;
listeners.get("grip-click")();
assert.equal(tracks.at(-1).duration, 240);
assert.equal(tracks.at(-1).frames[0].transform, "translateY(90px)");
assert.equal(
  tracks.at(-1).frames[0].clipPath,
  "inset(var(--agenda-drawer-clip-top) 0px 90px 0px)",
);
activate("games");
assert.equal(tracks.at(-1).duration, 320);
assert.equal(expanded.get("games"), "true");
assert.deepEqual(agendaTabs.frames.slice(1), [
  { navigated: "tools", collapsed: true },
  { navigated: "weather", collapsed: false },
  { navigated: "weather", collapsed: false },
  { navigated: "games", collapsed: true },
]);
activate("music");
assert.deepEqual(agendaTabs.frames.at(-1), { mini: true });
assert.equal(expanded.get("music"), "false");
agendaTabs.context.requestAuxiliary("music", true);
assert.equal(expanded.get("music"), "true");
activate("music");
assert.equal(expanded.get("music"), "true");
assert.deepEqual(agendaTabs.frames.at(-1), { mini: true });
agendaTabs.context.requestAuxiliary("music", false);
assert.equal(
  expanded.get("music"),
  "false",
  "The player's own close command still closes the drawer",
);
agendaTabs.context.requestAuxiliary("tools", true);
assert.equal(expanded.get("tools"), "true");
assert(classes.has("is-settings-open"), "Using the drawer keeps Settings open");
sidebarView = true;
agendaDrawer.setOpen(true);
assert.equal(classes.has("agenda-auxiliary-sidebar"), true);
assert(classes.has("agenda-auxiliary-sidebar"));
assert(classes.has("agenda-auxiliary-full-height"));
assert.equal(tracks.at(-1).duration, 460);
assert.equal(tracks.at(-1).frames[0].transform, "translateY(497px)");
assert.equal(tracks.at(-1).frames[1].transform, "translateY(0px)");
for (const frame of tracks.at(-1).frames) {
  assert(!("borderRadius" in frame));
  assert(!("boxShadow" in frame));
}
sidebarView = false;
paintedTop = 340;
agendaDrawer.setOpen(true);
assert.equal(classes.has("agenda-auxiliary-sidebar"), false);
assert.equal(tracks.at(-1).frames[0].transform, "translateY(237px)");
assert.equal(tracks.at(-1).frames[1].transform, "translateY(497px)");
agendaDrawer.settle();
assert(
  !classes.has("agenda-auxiliary-full-height") &&
    !classes.has("agenda-auxiliary-sidebar"),
);
assert(classes.has("agenda-auxiliary-open"));
sidebarView = true;
agendaDrawer.setOpen(true);
agendaDrawer.settle();
const beforeClose = tracks.length;
listeners.get("grip-click")();
assert.equal(
  grip.get("aria-expanded"),
  "false",
  "The top grip closes the drawer directly",
);
assert.equal(tracks.length, beforeClose + 1);
assert.equal(tracks.at(-1).frames[1].transform, "translateY(797px)");
agendaDrawer.settle();
let compactRequests = 0;
drawer.WorkTimeApp.ui.dateInfo = {
  openDrawerMini() {
    compactRequests++;
    return true;
  },
};
listeners.get("grip-click")();
assert.equal(compactRequests, 1);
assert.equal(
  grip.get("aria-expanded"),
  "false",
  "The drawer waits for the compact view",
);
sidebarView = false;
agendaTabs.context.requestAuxiliary("tools", true);
assert.equal(
  grip.get("aria-expanded"),
  "true",
  "The bottom grip only opens the small drawer",
);
assert.equal(
  expanded.get("tools"),
  "true",
  "The current panel remains selected",
);
assert(!classes.has("agenda-auxiliary-full-height"));
agendaDrawer.setOpen(true);
assert.equal(
  grip.get("aria-expanded"),
  "true",
  "A render keeps the small drawer at the same height",
);
listeners.get("grip-click")();
assert.equal(
  grip.get("aria-expanded"),
  "false",
  "The small drawer grip closes to the bottom",
);
drawer.active = false;
agendaDrawer.setOpen(true);
assert(
  grip.get("aria-expanded") === "false" &&
    !classes.has("agenda-auxiliary-open"),
);
assert.equal(expanded.size, 0);
console.log(
  "Agenda drawer opens, switches and closes over Settings, including the music player.",
);
console.log(
  "Restored page selection, first-paint Tabs, single-item date Tabs, exclusive indicators, provider fallback and pending navigation verified without a browser.",
);

function assertBorderFade(border, grip, from, to) {
  assert.equal(border.element, drawerContentBorder);
  assert.equal(border.frames[0].opacity, from);
  assert.equal(border.frames[1].opacity, to);
  assert.equal(border.duration, grip.duration);
  assert.equal(border.startTime, grip.startTime);
}

async function verifyDrawerEntry() {
  holdTracks = true;
  classes.delete("agenda-sidebar");
  for (const fullHeight of [false, true]) {
    sidebarView = normalAreaHidden = fullHeight;
    drawer.active = true;
    const beforeEntry = tracks.length;
    agendaDrawer.syncEditor();
    const [collapse, reveal, border] = tracks.slice(beforeEntry);
    assert.equal(tracks.length, beforeEntry + 3);
    assert.equal(collapse.element, drawer.auxiliaryArea);
    assert.equal(
      collapse.frames[0].transform,
      fullHeight ? "translateY(2px)" : "translateY(40px)",
    );
    assert.equal(
      collapse.frames[1].transform,
      fullHeight ? "translateY(797px)" : "translateY(300px)",
    );
    assert.equal(reveal.element, drawerGrip);
    assert.equal(reveal.frames[0].opacity, 0);
    assert.equal(reveal.frames[1].opacity, 1);
    assert.equal(reveal.duration, collapse.duration);
    assert.equal(reveal.startTime, collapse.startTime);
    assert.equal(reveal.startTime, timeline.currentTime);
    assertBorderFade(border, reveal, 1, 0);
    assert(classes.has("agenda-auxiliary-closing"));
    agendaDrawer.syncEditor();
    assert.equal(tracks.length, beforeEntry + 3);
    collapse.finish();
    reveal.finish();
    border.finish();
    await new Promise(setImmediate);
    assert(!classes.has("agenda-auxiliary-closing"));
    assert(!classes.has("agenda-auxiliary-open"));
    assert(reveal.cancelled && border.cancelled);
    drawer.active = false;
    agendaDrawer.syncEditor(true);
  }

  sidebarView = normalAreaHidden = false;
  drawer.active = true;
  agendaDrawer.syncEditor();
  drawer.active = false;
  const beforeReverse = tracks.length;
  agendaDrawer.syncEditor();
  const reverse = agendaDrawer.animateExit();
  const [open, fade, border] = tracks.slice(beforeReverse);
  assert.equal(fade.frames[0].opacity, 0.4);
  assertBorderFade(border, fade, 0.6, 1);
  open.finish();
  fade.finish();
  border.finish();
  await reverse;
  assert(!classes.has("agenda-sidebar"));
  console.log("Drawer entry collapse and grip reveal share the same timing.");
}

async function verifyDrawerExit() {
  drawer.active = true;
  agendaDrawer.syncEditor(true);
  drawer.active = false;
  let beforeExit = tracks.length;
  agendaDrawer.syncEditor();
  const collapsedExit = agendaDrawer.animateExit();
  const [open, fade, border] = tracks.slice(beforeExit);
  assert.equal(tracks.length, beforeExit + 3);
  assert.equal(open.element, drawer.auxiliaryArea);
  assert.equal(open.frames[0].transform, "translateY(300px)");
  assert.equal(fade.element, drawerGrip);
  assert.equal(fade.frames[0].opacity, 1);
  assert.equal(fade.frames[1].opacity, 0);
  assert.equal(fade.duration, open.duration);
  assert.equal(fade.startTime, open.startTime);
  assert.equal(fade.startTime, timeline.currentTime);
  assertBorderFade(border, fade, 0, 1);
  assert(classes.has("agenda-sidebar"));
  assert(classes.has("agenda-auxiliary-open"));
  open.finish();
  fade.finish();
  await new Promise(setImmediate);
  assert(classes.has("agenda-sidebar"));
  border.finish();
  await collapsedExit;
  assert(!classes.has("agenda-sidebar"));
  assert(!classes.has("agenda-auxiliary-open"));
  assert.equal(drawerGrip.inert, false);
  assert.equal(expanded.size, 0);

  for (const fullHeight of [false, true]) {
    sidebarView = fullHeight;
    drawer.active = true;
    agendaDrawer.syncEditor(true);
    agendaDrawer.setOpen(true);
    agendaDrawer.settle();
    beforeExit = tracks.length;
    const expandedExit = agendaDrawer.animateExit();
    await new Promise(setImmediate);
    assert.equal(tracks.length, beforeExit + 2);
    const [fade, border] = tracks.slice(beforeExit);
    assert.equal(fade.element, drawerGrip);
    assertBorderFade(border, fade, 0, 1);
    assert(classes.has("agenda-sidebar"));
    assert.equal(classes.has("agenda-auxiliary-full-height"), fullHeight);
    fade.finish();
    border.finish();
    await expandedExit;
    drawer.active = false;
    agendaDrawer.syncEditor();
    assert(!classes.has("agenda-sidebar"));
    assert(!classes.has("agenda-auxiliary-full-height"));
    assert(!classes.has("agenda-auxiliary-sidebar"));
    assert.equal(drawerGrip.inert, false);
  }
  console.log(
    "Collapsed, compact and full-height drawer exit motion verified.",
  );
}
async function verifyDrawerCancellation() {
  drawer.active = true;
  sidebarView = false;
  agendaDrawer.syncEditor(true);
  listeners.get("worktime:auxiliaryrequest")({
    detail: { id: "weather", open: true },
  });
  const opening = tracks.at(-1);
  paintedTop = 690;
  let prevented = false;
  listeners.get("keydown")({
    key: "Escape",
    preventDefault: () => {
      prevented = true;
    },
  });
  const closing = tracks.at(-1);
  assert(prevented && opening.cancelled);
  assert.equal(focusedTab, '.notification-tab[data-tab="weather"]');
  assert.equal(closing.frames[0].transform, "translateY(90px)");
  paintedTop = 740;
  listeners.get("worktime:auxiliaryrequest")({
    detail: { id: "tools", open: true },
  });
  const reopening = tracks.at(-1);
  assert.equal(reopening.frames[0].transform, "translateY(140px)");
  await new Promise(setImmediate);
  assert(closing.cancelled);
  assert(!reopening.cancelled);
  assert.equal(expanded.get("tools"), "true");
  reopening.finish();
  await new Promise(setImmediate);

  const exit = agendaDrawer.animateExit();
  const leaving = tracks.slice(-2);
  assert(drawerGrip.inert);
  agendaDrawer.cancelExit();
  await exit;
  assert(leaving.every(({ cancelled }) => cancelled));
  assert(!drawerGrip.inert && classes.has("agenda-sidebar"));
  assert.equal(expanded.get("tools"), "true");

  agendaDrawer.setOpen(false);
  agendaDrawer.settle();
  const beforeDisposalExit = tracks.length;
  const disposedExit = agendaDrawer.animateExit();
  const disposedTracks = tracks.slice(beforeDisposalExit);
  assert.equal(
    disposedTracks.length,
    3,
    "A closed drawer travels and fades on exit",
  );
  agendaDrawer.dispose();
  await disposedExit;
  assert(disposedTracks.every(({ cancelled }) => cancelled));
  assert(!drawerGrip.inert && observerDisconnected);
  assert.equal(areaTabIndex, "3");
  assert.equal(expanded.size, 0);
  assert(![...classes].some((name) => name.startsWith("agenda-auxiliary-")));
  console.log(
    "Drawer reversal, Escape focus, exit cancellation and disposal verified.",
  );
}
async function verifySidebarTabHandoff() {
  for (const feature of ["vocabulary", "reader"]) {
    const { context, frames } = run(feature);
    const calls = [];
    const { promise, resolve } = Promise.withResolvers();
    const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
    const f = fixture();
    f.document.defaultView = f.window;
    f.run("assets/js/ui/sidebar-apps.js");
    const shared = f.app.ui.createSidebarApps({
      editor: f.root,
      area: f.root,
      slots: {},
      current: () => context.active,
    });
    context.sidebarApps.selectTab = shared.selectTab;
    context.sidebarApps.expanded = feature;
    context.sidebarApps.collapse = ({ focus }) => {
      calls.push([feature, focus]);
      return promise.then(() => {
        context.sidebarApps.expanded = undefined;
        return true;
      });
    };
    context.requestAuxiliary = (id) => {
      calls.push(["drawer", id]);
      return true;
    };
    context.navigate = (id) => calls.push(["navigate", id]);
    context.WorkTimeApp.ui.music.open = ({ mini }) => {
      calls.push(["music", mini]);
    };
    const activate = frames[0].activate;
    const first = activate("weather");
    const target = feature === "vocabulary" ? "tools" : "music";
    await activate(target);
    const collapse = [feature, false];
    assert.deepEqual(
      calls,
      [collapse],
      "Collapse starts before switching tabs",
    );
    resolve();
    await first;
    assert.deepEqual(calls, [
      collapse,
      ["drawer", target],
      feature === "vocabulary" ? ["navigate", target] : ["music", true],
    ]);
    assert.equal(context.sidebarApps.expanded, undefined);
  }
  console.log(
    "Bottom Tabs wait for vocabulary and reader to return to mini mode.",
  );
}

async function verifyGameFooterHandoff() {
  const { context, frames } = run("weather");
  const activate = frames[0].activate;
  const gameReady = Promise.withResolvers();
  let launchValid;
  context.navigate = (id) => {
    context.navigationRevision++;
    context.active = id;
    if (id === "games") return gameReady.promise;
  };
  const pending = context.openGames((valid) => {
    launchValid = valid;
  });
  assert.equal(context.active, "games");
  assert.equal(launchValid, undefined);
  gameReady.resolve();
  await pending;
  assert.equal(launchValid(), true);
  await activate("weather", { type: "click" });
  assert.equal(launchValid(), false);

  const interrupted = Promise.withResolvers();
  let launched = false;
  context.navigate = (id) => {
    context.navigationRevision++;
    context.active = id;
    if (id === "games") return interrupted.promise;
  };
  const stale = context.openGames(() => {
    launched = true;
  });
  await activate("weather");
  interrupted.resolve();
  await stale;
  assert.equal(launched, false);
  assert.ok(!frames[0].tabs.some((tab) => tab.id === "pocket-pet"));
}

verifySidebarTabHandoff()
  .then(verifyGameFooterHandoff)
  .then(verifyDrawerEntry)
  .then(verifyDrawerExit)
  .then(verifyDrawerCancellation)
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
