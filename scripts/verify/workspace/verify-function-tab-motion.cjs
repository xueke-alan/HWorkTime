"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const source = fs.readFileSync(
  path.join(root, "src/workspace/function-tab-motion.ts"),
  "utf8",
);
let compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
if (process.argv.includes("--published")) {
  let published;
  for (const file of fs.readdirSync(
    path.join(root, "_site/workspace/assets"),
  )) {
    if (!file.endsWith(".js")) continue;
    const bundle = fs.readFileSync(
      path.join(root, "_site/workspace/assets", file),
      "utf8",
    );
    if (!bundle.includes("createFunctionTabMotion")) continue;
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (
        node.type === "Property" &&
        node.key?.name === "createFunctionTabMotion"
      ) {
        assert.equal(node.value.type, "FunctionExpression");
        published =
          "exports.createFunctionTabMotion = " +
          bundle.slice(node.value.start, node.value.end) +
          ";";
      }
      for (const child of Object.values(node)) {
        if (Array.isArray(child)) child.forEach(visit);
        else if (child && typeof child === "object") visit(child);
      }
    }
    visit(acorn.parse(bundle, { ecmaVersion: "latest", sourceType: "module" }));
  }
  assert(
    published,
    "Published workspace must expose the Tab motion controller",
  );
  assert(
    fs
      .readFileSync(
        path.join(root, "_site/assets/js/ui/view-runtime.min.js"),
        "utf8",
      )
      .includes("createFunctionTabMotion"),
    "Published date-info controller must use Tab motion",
  );
  compiled = published;
}
const order = [
  "notifications",
  "countdown",
  "weather",
  "games",
  "music",
  "reader",
  "vocabulary",
  "tools",
  "history",
];
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function fixture({ initial = "notifications", reduced = false } = {}) {
  let now = 0;
  let sequence = 0;
  const timers = new Map();
  const effects = [];
  const commits = [];
  const suppressed = [];
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    timeline: {
      get currentTime() {
        return ++sequence;
      },
    },
  });
  const window = Object.assign(new EventTarget(), {
    getComputedStyle: (element) => ({
      display: element.hidden ? "none" : "flex",
      opacity: element.sampleOpacity ?? "1",
      transform: element.sampleTransform ?? "none",
    }),
    matchMedia: () => ({ matches: reduced }),
  });
  document.defaultView = window;
  const area = { ownerDocument: document, inert: false, children: [] };
  const header = { id: "dateHeader", hidden: true };
  const shared = {
    id: "dateInfoPanel",
    hidden: true,
    content: "",
    ownerDocument: document,
    inert: false,
  };
  const panels = Object.fromEntries(
    ["notifications", "games", "music", "reader", "vocabulary", "tools"].map(
      (key) => [key, { id: key, hidden: true }],
    ),
  );
  area.children = [header, shared, ...Object.values(panels)];
  const state = { active: initial };
  const keyFor = (id) =>
    ["festivals", "history", "almanac"].includes(id)
      ? "history"
      : id === "typing"
        ? "tools"
        : id;
  const tabFor = (id) =>
    ["reader", "vocabulary"].includes(id) ? "tools" : keyFor(id);
  const render = () => {
    const key = keyFor(state.active);
    for (const [id, panel] of Object.entries(panels)) panel.hidden = id !== key;
    shared.hidden = !["countdown", "weather", "history"].includes(key);
    header.hidden = key !== "history";
    shared.content = state.active;
  };
  render();
  const exports = {};
  const context = vm.createContext({
    exports,
    WorkTimeApp: { ui: {} },
    EventTarget,
    setTimeout(callback, delay) {
      const id = ++sequence;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  vm.runInContext(compiled, context);
  // Exercise the production compatibility adapter as well as the controller.
  vm.runInContext(
    fs.readFileSync(path.join(root, "assets/js/animation-compat.js"), "utf8"),
    context,
  );
  for (const element of area.children) {
    element.animate = (frames, options) => {
      let resolve, reject;
      const effect = {
        element,
        frames,
        options,
        cancelled: false,
        finished: new Promise((yes, no) => {
          resolve = yes;
          reject = no;
        }),
        finish: () => resolve(),
        reject: () => reject(Error("Interrupted")),
        cancel() {
          this.cancelled = true;
          resolve();
        },
      };
      effects.push(effect);
      return effect;
    };
  }
  let beforeLeaves = 0;
  const motion = exports.createFunctionTabMotion(area, {
    current: () => keyFor(state.active),
    animate: context.WorkTimeApp.ui.animationCompat.animateHeld,
    beforeLeave: () => beforeLeaves++,
  });
  const commit = (key) => {
    state.active = key;
    commits.push(key);
    suppressed.push(motion.running);
    render();
  };
  return {
    motion,
    state,
    area,
    shared,
    header,
    document,
    window,
    effects,
    commits,
    suppressed,
    context,
    timers,
    keyFor,
    tabFor,
    commit,
    request(key, options = {}) {
      motion.request({
        key: keyFor(key),
        order,
        commit: () => commit(key),
        ...options,
      });
    },
    get beforeLeaves() {
      return beforeLeaves;
    },
    async finishEffects() {
      effects
        .filter((effect) => !effect.cancelled)
        .forEach((effect) => effect.finish());
      await flush();
    },
    async advance(ms) {
      const until = now + ms;
      while (true) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > until) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
        await flush();
      }
      now = until;
    },
    clean() {
      assert.equal(motion.running, false);
      assert.equal(area.inert, false);
      assert.equal(timers.size, 0);
      assert(effects.every((effect) => effect.cancelled));
      motion.dispose();
    },
  };
}

async function verify() {
  for (const [from, to, sign] of [
    ["notifications", "countdown", -1],
    ["tools", "weather", 1],
    ["notifications", "history", -1],
    ["history", "music", 1],
    ["countdown", "weather", -1],
    ["weather", "countdown", 1],
  ]) {
    const f = fixture({ initial: from });
    const oldContent = f.shared.content;
    f.request(to);
    assert.equal(
      f.state.active,
      from,
      "Keep the old content until exit finishes",
    );
    assert.equal(f.shared.content, oldContent);
    assert.equal(f.area.inert, true);
    assert.equal(f.motion.target, to);
    assert(f.effects.every((effect) => effect.options.duration === 120));
    assert(
      f.effects.every(
        (effect) =>
          effect.frames[1].transform === `translateX(${-sign * 16}px)`,
      ),
    );
    const count = f.effects.length;
    await f.finishEffects();
    assert.equal(f.state.active, to);
    assert.equal(
      f.area.inert,
      false,
      "The new pane can receive focus during entry",
    );
    assert.equal(f.shared.content, to);
    const entering = f.effects.slice(count);
    assert(entering.length);
    assert(entering.every((effect) => effect.options.duration === 180));
    assert.equal(new Set(entering.map((effect) => effect.startTime)).size, 1);
    assert(entering.every((effect) => Number.isFinite(effect.startTime)));
    assert(entering.every((effect) => effect.frames[0].opacity === 0));
    assert(
      entering.every(
        (effect) => effect.frames[0].transform === `translateX(${sign * 16}px)`,
      ),
    );
    assert(
      !f.effects.some((effect) => effect.element === f.area),
      "The frame and Tabs remain fixed",
    );
    if (to === "history")
      assert(entering.some((effect) => effect.element === f.header));
    assert.deepEqual(
      f.suppressed,
      [true],
      "The outer transition owns the reveal",
    );
    await f.finishEffects();
    f.clean();
  }

  const latest = fixture();
  latest.request("countdown");
  latest.request("tools");
  latest.request("weather");
  assert.equal(
    latest.effects.length,
    1,
    "Same-direction clicks reuse the exit",
  );
  await latest.finishEffects();
  assert.deepEqual(latest.commits, ["weather"]);
  // Keep the in-flight entry continuous and process only the latest target.
  let idle = false;
  void latest.motion.whenIdle().then(() => (idle = true));
  latest.request("countdown");
  latest.request("notifications");
  assert(
    latest.effects[1].cancelled,
    "A new destination takes over immediately",
  );
  assert.equal(latest.motion.target, "notifications");
  await latest.finishEffects();
  assert.equal(idle, false, "Entry completion cannot release a queued switch");
  assert.equal(latest.effects[2].frames[1].transform, "translateX(-16px)");
  await latest.finishEffects();
  await latest.finishEffects();
  assert.deepEqual(latest.commits, ["weather", "notifications"]);
  assert(idle);
  latest.clean();

  const reverse = fixture({ initial: "weather" });
  reverse.request("tools");
  reverse.shared.sampleOpacity = "0.38";
  reverse.shared.sampleTransform = "matrix(1, 0, 0, 1, -10, 0)";
  reverse.request("countdown");
  assert(reverse.effects[0].cancelled);
  assert.equal(reverse.effects[1].frames[0].opacity, "0.38");
  assert.equal(
    reverse.effects[1].frames[0].transform,
    reverse.shared.sampleTransform,
  );
  assert.equal(reverse.effects[1].frames[1].transform, "translateX(-16px)");
  await reverse.finishEffects();
  await reverse.finishEffects();
  assert.deepEqual(reverse.commits, ["countdown"]);
  reverse.clean();

  const back = fixture();
  back.request("weather");
  back.area.children.find(
    (element) => element.id === "notifications",
  ).sampleTransform = "matrix(1, 0, 0, 1, 7, 0)";
  back.request("notifications");
  assert(back.effects[0].cancelled);
  assert.equal(back.effects[1].frames[0].transform, "matrix(1, 0, 0, 1, 7, 0)");
  assert.equal(back.effects[1].frames[1].transform, "translateX(0px)");
  assert.equal(back.area.inert, false);
  await back.finishEffects();
  assert.deepEqual(back.commits, ["notifications"]);
  back.clean();

  for (const key of ["notifications", "festivals", "reader"]) {
    const f = fixture({ initial: key });
    f.request(key === "festivals" ? "almanac" : key);
    assert.equal(f.effects.length, 0, "The same function pane does not slide");
    f.clean();
  }

  const systemPreference = fixture({ reduced: true });
  systemPreference.request("weather");
  assert.ok(systemPreference.effects.length > 0);
  await systemPreference.finishEffects();
  await systemPreference.finishEffects();
  systemPreference.clean();

  for (const reason of ["hidden", "instant", "unsupported", "throwing"]) {
    const f = fixture();
    if (reason === "hidden") f.document.hidden = true;
    for (const element of f.area.children) {
      if (reason === "unsupported") element.animate = undefined;
      if (reason === "throwing")
        element.animate = () => {
          throw Error("Unavailable");
        };
    }
    f.request("weather", { instant: reason === "instant" });
    await flush();
    assert.deepEqual(f.commits, ["weather"]);
    assert.equal(f.effects.length, 0);
    f.clean();
  }

  for (const event of ["visibilitychange", "resize", "blur"]) {
    const f = fixture();
    f.request("history");
    if (event === "visibilitychange") {
      f.document.hidden = true;
      f.document.dispatchEvent(new Event(event));
    } else f.window.dispatchEvent(new Event(event));
    await flush();
    assert.deepEqual(f.commits, ["history"]);
    f.clean();
  }

  const timeout = fixture();
  timeout.request("weather");
  await timeout.advance(600);
  assert.deepEqual(timeout.commits, ["weather"]);
  timeout.clean();
  const rejection = fixture();
  rejection.request("weather");
  rejection.effects[0].reject();
  await flush();
  await rejection.finishEffects();
  rejection.clean();
  const disposed = fixture();
  disposed.request("weather");
  disposed.motion.dispose();
  await flush();
  assert.deepEqual(disposed.commits, []);
  disposed.request("tools");
  disposed.clean();

  const resized = fixture();
  resized.request("tools", {
    commit() {
      resized.commit("tools");
      resized.window.dispatchEvent(new Event("resize"));
    },
  });
  await resized.finishEffects();
  assert.equal(
    resized.effects.length,
    1,
    "A resize during render must not restart entry",
  );
  resized.clean();

  const inert = fixture();
  inert.area.inert = true;
  inert.motion.finish();
  assert.equal(
    inert.area.inert,
    true,
    "Idle events preserve other controllers' inert state",
  );
  inert.request("weather");
  await inert.finishEffects();
  await inert.finishEffects();
  assert.equal(
    inert.area.inert,
    true,
    "Restore the original interaction state",
  );
  inert.motion.dispose();

  // Use the actual navigation entry point, including remembered state and
  // post-render actions, rather than duplicating its implementation in the test.
  const controller = fs.readFileSync(
    path.join(root, "assets/js/date-info-ui.js"),
    "utf8",
  );
  const body = acorn.parse(controller, { ecmaVersion: "latest" }).body[0]
    .expression.callee.body.body;
  const navigate = body.find(
    (node) =>
      node.type === "FunctionDeclaration" && node.id.name === "navigate",
  );
  const drawerIsCollapsed = body.find(
    (node) => node.id?.name === "drawerIsCollapsed",
  );
  const showSidebarApp = body.find(
    (node) => node.id?.name === "showSidebarApp",
  );
  const dateInfo = body.find(
    (node) => node.expression?.left?.property?.name === "dateInfo",
  ).expression.right;
  const compactEntries = dateInfo.properties.filter(
    (node) => node.key.name === "openDrawerMini",
  );
  const motionKey = body
    .flatMap((node) => node.declarations ?? [])
    .find((node) => node.id.name === "motionKey");
  assert(navigate && motionKey && compactEntries.length === 1);
  const f = fixture();
  f.context.navigationRevision = 0;
  const remembered = [];
  const selected = [];
  Object.assign(f.context, {
    disposed: false,
    date: "2026-11-29",
    functionTab: f.tabFor,
    functionTabOrder: order,
    functionTabMotion: f.motion,
    dateViewMotion: null,
    dateViews: ["festivals", "history", "almanac"],
    selectedDateView: "festivals",
    tabController: { select: (id) => selected.push(id) },
    rememberTab: () => remembered.push(f.context.active),
    render: () => f.commit(f.context.active),
    active: "notifications",
    sidebarApps: {
      mode: (id) =>
        ["reader", "vocabulary"].includes(id) ? "mini" : undefined,
      leaveFor() {},
    },
    editor: { classList: { contains: () => false } },
    isDevelopmentEnabled: () => true,
    requestAuxiliary: () => true,
  });
  f.context.WorkTimeApp.i18n = { changing: false };
  f.context.WorkTimeApp.ui.vocabulary = { isMini: true };
  vm.runInContext(
    `const ${controller.slice(motionKey.start, motionKey.end)};`,
    f.context,
  );
  for (const node of [drawerIsCollapsed, navigate, showSidebarApp])
    vm.runInContext(controller.slice(node.start, node.end), f.context);
  let opened = 0;
  f.context.navigate("weather", () => opened++);
  assert.equal(f.context.active, "notifications");
  assert.deepEqual(selected, ["weather"]);
  await f.finishEffects();
  assert.equal(f.context.active, "weather");
  assert.deepEqual(remembered, ["weather"]);
  assert.equal(
    opened,
    1,
    "Auxiliary actions wait until the target is rendered",
  );
  await f.finishEffects();
  vm.runInContext(
    `WorkTimeApp.ui.dateInfo = {${compactEntries
      .map((node) => controller.slice(node.start, node.end))
      .join(",")}};`,
    f.context,
  );
  for (const [id, method] of [
    ["music", () => f.context.navigate("music")],
    ["reader", () => f.context.showSidebarApp("reader", false)],
    ["vocabulary", () => f.context.showSidebarApp("vocabulary", false)],
  ]) {
    await f.context.navigate("tools", undefined, { instant: true });
    const firstEffect = f.effects.length;
    const opened = method();
    const exit = f.effects[firstEffect];
    assert.equal(exit.element.id, "tools");
    assert.equal(exit.options.duration, 120);
    assert.equal(exit.frames[1].opacity, 0);
    assert.equal(
      exit.frames[1].transform,
      id === "music" ? "translateX(-16px)" : "translateX(0px)",
    );
    assert.equal(selected.at(-1), f.tabFor(id));
    await f.finishEffects();
    assert.equal(f.context.active, id);
    const enter = f.effects.at(-1);
    assert.equal(enter.element.id, id);
    assert.equal(enter.options.duration, 180);
    assert.equal(enter.frames[0].opacity, 0);
    assert.equal(
      enter.frames[0].transform,
      id === "music" ? "translateX(16px)" : "translateX(0px)",
    );
    await f.finishEffects();
    await opened;
  }
  await f.context.navigate("tools", undefined, { instant: true });
  const beforeHandoff = f.effects.length;
  for (const id of ["reader", "vocabulary"]) {
    f.context.editor.classList.contains = () => false;
    await f.context.showSidebarApp(id, true, true);
    assert.equal(f.context.active, id);
    assert.equal(selected.at(-1), "tools");
    const drawerRequests = [];
    f.context.requestAuxiliary = (...args) => drawerRequests.push(args);
    f.context.editor.classList.contains = (name) => name === "agenda-sidebar";
    await f.context.showSidebarApp(id, true, true);
    assert.deepEqual(drawerRequests, [["tools", true]]);
    f.context.sidebarApps.expanded = id;
    f.context.sidebarApps.collapse = () => {
      f.context.sidebarApps.expanded = undefined;
    };
    assert.equal(f.context.WorkTimeApp.ui.dateInfo.openDrawerMini(), true);
    assert.equal(f.context.WorkTimeApp.ui.dateInfo.openDrawerMini(), false);
  }
  assert.equal(f.effects.length, beforeHandoff);
  f.clean();

  const mount = body.find(
    (node) => node.type === "FunctionDeclaration" && node.id.name === "mount",
  );
  const dateMotionSetup = mount.body.body.find(
    (node) =>
      node.type === "ExpressionStatement" &&
      node.expression.type === "AssignmentExpression" &&
      node.expression.left.name === "dateViewMotion",
  );
  const syncDisplay = body.find(
    (node) =>
      node.type === "FunctionDeclaration" && node.id.name === "syncDateDisplay",
  );
  assert(dateMotionSetup);
  assert(syncDisplay);
  function dateFixture(initial = "festivals", drawerClasses = []) {
    const f = fixture({ initial });
    const remembered = [];
    let display;
    Object.assign(f.context, {
      disposed: false,
      navigationRevision: 0,
      editor: {
        classList: { contains: (name) => drawerClasses.includes(name) },
      },
      date: "2026-11-29",
      active: initial,
      sidebarApps: { leaveFor() {} },
      selectedDateView: initial,
      dateViews: ["festivals", "history", "almanac"],
      functionTab: f.tabFor,
      motionKey: f.keyFor,
      functionTabOrder: order,
      functionTabMotion: f.motion,
      dateInfoMotion: null,
      almanacMotion: null,
      dateSwitch: {},
      panel: f.shared,
      tabController: { select() {} },
      rememberTab: () => remembered.push(f.context.active),
      render: () => f.commit(f.context.active),
    });
    f.context.WorkTimeApp.i18n = { changing: false, config: { almanac: true } };
    f.context.WorkTimeApp.ui.workspaceViews = {
      createFunctionTabMotion: f.context.exports.createFunctionTabMotion,
      DateInfoDisplay: (_host, props) => (display = props),
    };
    for (const node of [
      drawerIsCollapsed,
      dateMotionSetup,
      navigate,
      syncDisplay,
    ])
      vm.runInContext(controller.slice(node.start, node.end), f.context);
    f.context.syncDateDisplay();
    return { ...f, remembered, display, dateMotion: f.context.dateViewMotion };
  }

  for (const [classes, target] of [
    [["agenda-sidebar"], "weather"],
    [["agenda-sidebar"], "history"],
    [
      ["agenda-sidebar", "agenda-auxiliary-open", "agenda-auxiliary-closing"],
      "weather",
    ],
  ]) {
    const f = dateFixture("festivals", classes);
    let renderedOnOpen;
    await f.context.navigate(target, () => {
      renderedOnOpen = f.context.active;
    });
    assert.equal(
      renderedOnOpen,
      target,
      "The drawer opens on the committed tab",
    );
    assert.equal(
      f.effects.length,
      0,
      "Collapsed drawers skip tab content motion",
    );
    f.dateMotion.dispose();
    f.clean();
  }

  for (const [from, to, sign] of [
    ["festivals", "history", -1],
    ["history", "almanac", -1],
    ["almanac", "history", 1],
    ["history", "festivals", 1],
    ["festivals", "almanac", -1],
    ["almanac", "festivals", 1],
  ]) {
    const f = dateFixture(from);
    f.shared.scrollTop = 80;
    let settled = false;
    const completed = f.display.onChange(to).then(() => (settled = true));
    assert.equal(f.context.active, from, "Keep the old date view during exit");
    assert.equal(f.shared.content, from);
    assert.equal(f.display.getValue(), to, "Keep the clicked segment selected");
    assert.equal(f.shared.inert, true);
    assert.equal(f.area.inert, false, "Keep the date controls interactive");
    assert.equal(f.effects.length, 1);
    assert.equal(f.effects[0].element, f.shared);
    assert.equal(f.effects[0].options.duration, 120);
    assert.equal(f.effects[0].frames[1].opacity, 0);
    assert.equal(
      f.effects[0].frames[1].transform,
      `translateX(${-sign * 16}px)`,
    );
    await f.finishEffects();
    assert.equal(f.context.active, to);
    assert.equal(f.context.selectedDateView, to);
    assert.deepEqual(f.remembered, [to]);
    assert.equal(f.shared.scrollTop, 0);
    assert.equal(f.shared.inert, false);
    assert.equal(settled, false, "The Segmented queue waits for content entry");
    assert.equal(f.effects.length, 2);
    assert.equal(f.effects[1].element, f.shared);
    assert.equal(f.effects[1].options.duration, 180);
    assert.equal(f.effects[1].frames[0].opacity, 0);
    assert.equal(
      f.effects[1].frames[0].transform,
      `translateX(${sign * 16}px)`,
    );
    assert(f.effects.every((effect) => effect.element !== f.header));
    await f.finishEffects();
    assert(settled);
    await completed;
    f.dateMotion.dispose();
    f.clean();
  }

  const dateRapid = dateFixture();
  const first = dateRapid.display.onChange("history");
  const last = dateRapid.display.onChange("almanac");
  await dateRapid.finishEffects();
  await dateRapid.finishEffects();
  await Promise.all([first, last]);
  assert.deepEqual(dateRapid.remembered, ["almanac"]);
  dateRapid.dateMotion.dispose();
  dateRapid.clean();

  for (const duringEntry of [false, true]) {
    const f = dateFixture();
    const pending = f.display.onChange("almanac");
    if (duringEntry) await f.finishEffects();
    f.context.navigate("weather");
    await pending;
    assert.equal(f.dateMotion.running, false);
    assert.equal(f.shared.inert, false);
    await f.finishEffects();
    await f.finishEffects();
    assert.equal(f.context.active, "weather");
    assert.equal(f.context.selectedDateView, "almanac");
    f.dateMotion.dispose();
    f.clean();
  }
  console.log(
    "Function Tab motion verified without a browser: ordered exits/entries, date sub-tabs, fixed date controls, queued selection, shared panes, rapid clicks, reverse navigation, loading handoff, fallbacks and cleanup.",
  );
}

const watchdog = setTimeout(() => {
  console.error("Function Tab motion verification did not settle.");
  process.exitCode = 1;
}, 10000);
verify()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => clearTimeout(watchdog));
