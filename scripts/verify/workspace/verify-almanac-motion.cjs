"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
let compiled = ts.transpileModule(read("src/workspace/almanac-motion.ts"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
function visit(node, callback) {
  if (!node || typeof node !== "object") return;
  callback(node);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach((part) => visit(part, callback));
    else if (child && typeof child === "object") visit(child, callback);
  }
}
if (process.argv.includes("--published")) {
  let factory;
  for (const file of fs.readdirSync(
    path.join(root, "_site/workspace/assets"),
  )) {
    if (!file.endsWith(".js")) continue;
    const source = read("_site/workspace/assets/" + file);
    if (!source.includes("createAlmanacMotion")) continue;
    visit(
      acorn.parse(source, { ecmaVersion: "latest", sourceType: "module" }),
      (node) => {
        if (
          node.type === "Property" &&
          node.key?.name === "createAlmanacMotion"
        )
          factory = source.slice(node.value.start, node.value.end);
      },
    );
  }
  assert(factory, "Published workspace exports the almanac motion factory");
  compiled = "exports.createAlmanacMotion = " + factory + ";";
}

const flush = async () => {
  for (let index = 0; index < 12; index++) await Promise.resolve();
};

function setup() {
  const f = fixture();
  f.document.defaultView = f.window;
  f.window.getComputedStyle = (element) => ({
    ...f.context.getComputedStyle(element),
    // The real footer removes the clash paragraph's normal vertical padding.
    // A detached fade copy must keep that context-dependent box geometry.
    padding:
      element.style.padding ??
      (element.matches(".almanac-clash") && !element.closest(".almanac-footer")
        ? "2px 0px"
        : "0px"),
  });
  Object.assign(f.context, {
    exports: {},
    setTimeout: f.window.setTimeout,
    clearTimeout: f.window.clearTimeout,
  });
  // Add text/animation operations to the shared, entirely in-memory DOM fixture.
  Object.defineProperty(f.Node.prototype, "textContent", {
    get() {
      return (
        this._text || this.children.map((child) => child.textContent).join("")
      );
    },
    set(value) {
      this._text = value;
    },
  });
  const clone = f.Node.prototype.cloneNode;
  f.Node.prototype.cloneNode = function (deep) {
    const copy = clone.call(this, deep);
    copy._text = this._text;
    return copy;
  };
  f.Node.prototype.replaceChildren = function (...children) {
    for (const child of [...this.children]) child.remove();
    this.append(...children);
  };
  const motionOperations = [];
  const bounds = f.Node.prototype.getBoundingClientRect;
  f.Node.prototype.getBoundingClientRect = function () {
    if (this.matches(".almanac-divider") || this.matches(".almanac-watermark"))
      motionOperations.push("measure");
    return bounds.call(this);
  };
  f.Node.prototype.animate = function (frames, options) {
    motionOperations.push("animate");
    return f.app.ui.animationCompat.animate(this, frames, options);
  };
  vm.runInContext(compiled, f.context);
  const panel = new f.Node("section", { id: "dateInfoPanel" });
  f.root.append(panel);
  const motion = f.context.exports.createAlmanacMotion(panel);
  const node = (tag, text, className) => {
    const element = new f.Node(tag, { class: className || "" });
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const refresh = () => {};
  Object.assign(f.app.i18n, {
    language: "zh-CN",
    config: { almanac: true },
    message: (text) => text,
  });
  f.app.data = { dateInfo: { festivals: [1], internationalByDate: {} } };
  f.app.services = {
    weather: { setDemand: refresh },
    dateInfo: {
      getContent(_view, date) {
        return {
          ok: true,
          rows: [
            ["干支", "甲子 乙丑 " + date],
            ["生肖", "马"],
            ["宜", "祭祀、" + date],
            ["忌", "开市、" + date],
            ["冲煞", date],
          ],
          almanac: { month: "冬月", day: date, details: [["值神", date]] },
        };
      },
    },
  };
  const entryOptions = [];
  const measured = [];
  for (const id of ["music", "reader", "typing", "vocabulary"])
    f.app.ui[id] = { refresh };
  f.app.ui.numbers = { set: refresh };
  Object.assign(f.app.ui.workspaceViews, {
    dispose: refresh,
    mountAlmanacLayout(grid) {
      const left = { "2027-01-01": 160, "2027-01-02": 210, "2027-01-03": 120 }[
        f.context.date
      ];
      const divider = grid.querySelector(".almanac-divider");
      divider.rect = { ...divider.rect, left, right: left + 1, width: 1 };
      const marks = grid.querySelectorAll(".almanac-watermark");
      marks[0].rect.left = left / 2;
      marks[1].rect.left = (left + 320) / 2;
      measured.push(left);
      return refresh;
    },
  });
  const outer = { running: false };
  const inner = { running: false };
  Object.assign(f.context, {
    node,
    disposed: false,
    date: "2027-01-01",
    active: "almanac",
    pinnedGameTab: "pocket-pet",
    pinnedGameId: "game-pocket-pet",
    selectedDateView: "almanac",
    defaultDateView: "festivals",
    dateViews: ["festivals", "history", "almanac"],
    renderedAlmanacKey: null,
    dateContentKey: null,
    renderedView: null,
    readerInSidebar: false,
    countdownNodes: null,
    almanacMotion: motion,
    functionTabMotion: outer,
    dateViewMotion: inner,
    functionTab: () => "history",
    tabController: null,
    g: { Solar: true },
    bar: { closest: () => f.root },
    editor: f.root,
    Event,
    panel,
    area: f.root,
    dateHeader: node("div"),
    dateHeading: node("time"),
    historyTimeline: node("div"),
    disposeAlmanacLayout: null,
    exitCountdownFocus: refresh,
    synchronizeTimer: refresh,
    refreshTools: refresh,
    syncDateDisplay: refresh,
    toolIds: ["typing", "vocabulary"],
    dateInfoMotion: {
      begin(_key, options) {
        entryOptions.push(options);
        return { ready: refresh };
      },
    },
  });
  for (const id of [
    "notices",
    "toolsPanel",
    "gamesPanel",
    "musicPanel",
    "readerPanel",
    "readerSidebarPanel",
    "typingPanel",
    "vocabularyPanel",
  ])
    f.context[id] = node("section");
  f.context.sidebarApps = { render() {} };
  const source = read("assets/js/date-info-ui.js");
  const body = acorn.parse(source, { ecmaVersion: "latest" }).body[0].expression
    .callee.body.body;
  const render = body.find(
    (node) => node.type === "FunctionDeclaration" && node.id.name === "render",
  );
  vm.runInContext(source.slice(render.start, render.end), f.context);
  return {
    ...f,
    panel,
    motion,
    outer,
    inner,
    entryOptions,
    measured,
    motionOperations,
    render: f.context.render,
  };
}

async function verify() {
  const drawer = setup();
  drawer.root.classList.add("agenda-sidebar");
  const layoutEvents = [];
  drawer.root.addEventListener("worktime:auxiliarylayout", () =>
    layoutEvents.push(drawer.root.classList.contains("has-sidebar-view")),
  );
  drawer.context.active = "vocabulary";
  drawer.render();
  drawer.context.sidebarApps.expanded = "vocabulary";
  drawer.render();
  drawer.context.active = "reader";
  drawer.context.sidebarApps.expanded = "reader";
  drawer.render();
  drawer.context.sidebarApps.expanded = undefined;
  drawer.render();
  assert.deepEqual(layoutEvents, [true, false]);
  drawer.motion.dispose();

  const f = setup();
  f.render();
  assert.equal(
    f.effects.length,
    0,
    "Initial content keeps the standard panel entry",
  );
  assert.equal(f.entryOptions.at(-1).animateEntry, false);
  f.context.date = "2027-01-02";
  f.render();
  assert.equal(
    f.entryOptions.at(-1).animateEntry,
    false,
    "Text owns the reveal, keeping the rules opaque",
  );
  assert.equal(f.measured.at(-1), 210, "Measure new wrapping before motion");
  assert(
    f.motionOperations.lastIndexOf("measure") <
      f.motionOperations.indexOf("animate"),
    "Read all divider and watermark positions before starting effects",
  );
  const fades = f.effects.filter((effect) => "opacity" in effect.keyframes[0]);
  assert.equal(
    fades.length,
    12,
    "Six changed text regions crossfade individually",
  );
  assert(fades.every((effect) => effect.options.duration === 360));
  assert(f.effects.every((effect) => effect.startTime === 100));
  assert(
    fades.every((effect) =>
      effect.keyframes.every(
        (frame) => !("transform" in frame) && !("translate" in frame),
      ),
    ),
    "Content text crossfades without translation",
  );
  assert(
    fades.some(
      (effect) =>
        effect.keyframes[0].opacity === 0 && effect.keyframes[1].opacity === 1,
    ),
  );
  assert(fades.some((effect) => effect.keyframes[1].opacity === 0));
  const outgoingClash = fades.find((effect) =>
    effect.element.matches(".almanac-clash.almanac-motion-outgoing"),
  ).element;
  assert.equal(
    f.window.getComputedStyle(outgoingClash).padding,
    "0px",
    "The outgoing clash text keeps its baseline after leaving the footer",
  );
  assert(
    fades.every((effect) => effect.options.fill === "both"),
    "Old text stays hidden until the divider finishes",
  );
  const dividerEffect = f.effects.find((effect) =>
    effect.element.matches(".almanac-divider"),
  );
  assert.equal(dividerEffect.keyframes[0].translate, "-50px 0px");
  assert.equal(dividerEffect.keyframes[1].translate, "0px 0px");
  assert.equal(dividerEffect.options.duration, 300);
  assert(
    !("opacity" in dividerEffect.keyframes[0]),
    "The I-shaped rule remains visible",
  );
  assert(
    f.effects.every((effect) => effect.element !== f.panel),
    "The complete pane never fades or moves",
  );
  assert.equal(f.panel.querySelectorAll(".almanac-motion-layer").length, 1);

  // Simulate an intermediate visual position, then change date again.
  dividerEffect.element.rect.left = 185;
  f.context.date = "2027-01-03";
  const previous = [...f.effects];
  f.render();
  assert(previous.every((effect) => effect.cancelled));
  const reverse = f.effects
    .filter((effect) => !effect.cancelled)
    .find((effect) => effect.element.matches(".almanac-divider"));
  assert.equal(
    reverse.keyframes[0].translate,
    "65px 0px",
    "Rapid changes start from the current visual position",
  );
  assert.equal(f.panel.querySelectorAll(".almanac-motion-layer").length, 1);
  f.effects.forEach((effect) => effect.finish());
  await flush();
  assert.equal(f.panel.querySelectorAll(".almanac-motion-layer").length, 0);
  assert.equal(f.timers.size, 0);
  const count = f.effects.length;
  const sheet = f.panel.querySelector(".almanac-sheet");
  f.render();
  assert.equal(f.effects.length, count, "Same-date refreshes stay still");
  assert.equal(f.panel.querySelector(".almanac-sheet"), sheet);
  f.motion.dispose();

  const race = setup();
  const dateInfoSource = ts.transpileModule(
    read("src/workspace/date-info-motion.ts"),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    },
  ).outputText;
  race.context.require = () => {};
  vm.runInContext(dateInfoSource, race.context);
  race.context.dateInfoMotion = race.context.exports.createDateInfoMotion(
    race.panel,
  );
  const requests = new Map();
  race.app.services.dateInfo.loadLunar = () => {
    const deferred = Promise.withResolvers();
    requests.set(race.context.date, deferred);
    return deferred.promise;
  };
  race.context.g.Solar = false;
  for (const day of ["01", "02", "03"]) {
    race.context.date = "2027-01-" + day;
    race.render();
  }
  assert.equal(requests.size, 3);
  assert.equal(race.panel.getAttribute("aria-busy"), "true");
  race.context.g.Solar = true;
  requests.get("2027-01-03").resolve();
  await flush();
  assert.equal(race.panel.getAttribute("aria-busy"), null);
  const latestSheet = race.panel.querySelector(".almanac-sheet");
  assert.match(latestSheet.textContent, /2027-01-03/);
  requests.get("2027-01-02").resolve();
  await flush();
  assert.equal(race.panel.querySelector(".almanac-sheet"), latestSheet);
  race.context.active = "music";
  race.render();
  requests.get("2027-01-01").resolve();
  await flush();
  assert(race.panel.hidden);
  assert.equal(race.context.active, "music");
  assert.equal(race.timers.size, 0);
  race.context.dateInfoMotion.dispose();
  race.motion.dispose();

  const noHistory = setup();
  noHistory.context.require = () => {};
  vm.runInContext(dateInfoSource, noHistory.context);
  noHistory.context.dateInfoMotion =
    noHistory.context.exports.createDateInfoMotion(noHistory.panel);
  noHistory.context.active = "history";
  const historyDownload = Promise.withResolvers();
  let historyLoads = 0;
  Object.assign(noHistory.app.services.dateInfo, {
    historyData: () => ({}),
    loadHistory: () => {
      historyLoads++;
      return historyDownload.promise;
    },
    getContent: () => ({ ok: false, message: "No history for this date" }),
  });
  noHistory.render();
  historyDownload.resolve();
  await flush();
  assert.equal(historyLoads, 1);
  assert.match(noHistory.panel.textContent, /No history for this date/);
  noHistory.render();
  assert.equal(
    historyLoads,
    1,
    "An ordinary refresh leaves the loaded view in place",
  );
  noHistory.context.dateInfoMotion.dispose();
  noHistory.motion.dispose();

  const systemPreference = setup();
  systemPreference.window.matchMedia = () => ({ matches: true });
  systemPreference.render();
  systemPreference.context.date = "2027-01-02";
  systemPreference.render();
  assert.ok(systemPreference.effects.length > 0);
  systemPreference.motion.dispose();

  for (const reason of ["outer", "inner", "hidden", "unsupported"]) {
    const f = setup();
    f.render();
    if (reason === "outer") f.outer.running = true;
    if (reason === "inner") f.inner.running = true;
    if (reason === "hidden") f.document.hidden = true;
    if (reason === "unsupported") f.Node.prototype.animate = undefined;
    f.context.date = "2027-01-02";
    f.render();
    assert.equal(f.effects.length, 0, reason);
    assert.equal(f.panel.querySelectorAll(".almanac-motion-layer").length, 0);
    f.motion.dispose();
  }
  for (const event of [
    "resize",
    "blur",
    "visibilitychange",
    "dispose",
    "timeout",
  ]) {
    const f = setup();
    f.render();
    f.context.date = "2027-01-02";
    f.render();
    if (event === "dispose") f.motion.dispose();
    else if (event === "timeout") f.advance(460);
    else if (event === "visibilitychange") {
      f.document.hidden = true;
      f.document.dispatchEvent({ type: event });
    } else f.window.dispatchEvent({ type: event });
    assert(
      f.effects.every((effect) => effect.cancelled),
      event,
    );
    assert.equal(f.panel.querySelectorAll(".almanac-motion-layer").length, 0);
    assert.equal(f.timers.size, 0);
    f.motion.dispose();
  }
  console.log(
    "Almanac date motion verified without a browser: real date rendering, text crossfades, horizontal divider travel, rapid reversal, fixed rules, loading/tab handoff and cleanup.",
  );
}

const watchdog = setTimeout(() => {
  console.error("Almanac motion verification did not settle.");
  process.exitCode = 1;
}, 10000);
verify()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => clearTimeout(watchdog));
