"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..");
const tick = () => new Promise(setImmediate);
function harness({ reducedMotion = false, width = 1440 } = {}) {
  const listeners = new Map();
  const classes = new Set();
  const tracks = [];
  const surfaceHandoffs = [];
  const presentationStates = [];
  const fadeOuts = [];
  let now = 1000;
  let measurements = 0;
  let scrollRestore;
  const make = () => ({
    style: { opacity: "", transform: "", willChange: "" },
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    removeEventListener(type, listener) {
      if (listeners.get(type) === listener) listeners.delete(type);
    },
    setAttribute(key, value) {
      this[key] = value;
    },
    focus() {
      this.focused = true;
    },
    contains() {
      return false;
    },
    children: [],
    append(element) {
      this.children.push(element);
    },
    getClientRects: () => [{}],
    classList: { toggle() {} },
    inert: false,
  });
  const left = make(),
    right = make(),
    body = make(),
    footer = make();
  const calendarHeader = make(),
    calendarContent = make(),
    brand = make(),
    actions = make(),
    overview = make(),
    cards = [make(), make(), make()];
  calendarHeader.getBoundingClientRect = () => ({
    left: 252,
    bottom: 83,
    width: 642,
  });
  body.querySelector = (selector) =>
    ({
      ":scope > .workspace-header": calendarHeader,
      ":scope > section.panel": calendarContent,
      ":scope > .sidebar-brand": brand,
      ".summary-sidebar > .sidebar-actions": actions,
      '.summary-sidebar #cards[data-left-place="center"]': overview,
    })[selector];
  overview.querySelectorAll = () => cards;
  const shell = make(),
    surface = make(),
    appFooter = make(),
    header = make(),
    content = make(),
    trigger = make();
  const workspace = {
    clientLeft: 0,
    clientTop: 0,
    children: [],
    querySelector(query) {
      if (query.includes(".work-main")) return left;
      if (query.includes(".editor")) return right;
      return null;
    },
    querySelectorAll: () => [shell],
    dispatchEvent(event) {
      assert.equal(event.type, "worktime:workspaceexpansionchange");
      presentationStates.push(shell.dataset.state);
    },
    getBoundingClientRect() {
      measurements++;
      return { left: 15, top: 27, right: 1215, width: 1200 };
    },
    classList: {
      add: (value) => classes.add(value),
      remove: (...values) => values.forEach((value) => classes.delete(value)),
      contains: (value) => classes.has(value),
    },
  };
  let backdrop, divider;
  left.before = (element) => {
    if (element.className === "workspace-expansion-backdrop")
      backdrop = element;
    else divider = element;
  };
  left.style.transitionProperty = "background-color";
  footer.offsetHeight = 41;
  left.querySelector = (query) =>
    query.includes(".work-body") ? body : footer;
  left.getBoundingClientRect = () => {
    measurements++;
    return { left: 15, top: 32, width: 880, height: 700 };
  };
  right.offsetWidth = 300;
  shell.dataset = {};
  shell.hidden = true;
  const controls = [make(), make()];
  for (const control of controls) {
    control.tabIndex = 0;
    control.getClientRects = () => [{}];
    control.closest = () => null;
  }
  shell.querySelectorAll = () => controls;
  shell.querySelector = (query) =>
    query.includes(".game-surface") ? surface : appFooter;
  const document = {
    ...make(),
    hidden: false,
    timeline: {
      get currentTime() {
        return now;
      },
    },
    createElement(name) {
      assert.equal(name, "div");
      return {
        ...make(),
        remove() {
          if (backdrop === this) backdrop = null;
          if (divider === this) divider = null;
        },
      };
    },
    documentElement: { style: { overflow: "auto" } },
    querySelector: (selector) => (selector === ".workspace" ? workspace : null),
  };
  const window = {
    ...make(),
    matchMedia: () => ({ matches: reducedMotion }),
    scrollTo: (x, y) => {
      scrollRestore = [x, y];
    },
  };
  const states = [];
  const context = vm.createContext({
    document,
    window,
    Event,
    innerWidth: width,
    innerHeight: 800,
    scrollX: 2,
    scrollY: 85,
    performance: { now: () => now },
    getComputedStyle: (element) => ({
      opacity: "1",
      transform: "none",
      background: "rgb(255, 255, 255)",
      borderBottomWidth: "1px",
      borderBottomColor: "black",
      border: "1px solid black",
      borderRadius: "16px",
      boxShadow: "none",
      ...Object.fromEntries(
        Object.entries(element.style).filter(([, value]) => value !== ""),
      ),
      ...element.painted,
      getPropertyValue(property) {
        surfaceHandoffs.push({
          property,
          transition: element.style.transitionProperty,
          backdropPresent: !!backdrop,
          panelRestored: !classes.has("has-expansion-backdrop"),
        });
        return "rgb(255, 255, 255)";
      },
    }),
    WorkTimeApp: { ui: { createSiteFooter: () => () => {} } },
  });
  function load(file) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
  }
  load("assets/js/animation-compat.js");
  context.WorkTimeApp.ui.animationCompat.animateHeld = (
    element,
    [from, to],
    options,
    epoch,
  ) => {
    const { promise, resolve } = Promise.withResolvers();
    let fraction = 0;
    element.painted = from;
    const track = {
      element,
      from,
      to,
      options,
      epoch,
      finished: promise,
      progress: () => fraction,
      sample(pose, progress) {
        element.painted = pose;
        fraction = progress;
      },
      finish() {
        this.sample(to, 1);
        resolve();
      },
      cancel() {
        delete element.painted;
        resolve();
      },
    };
    tracks.push(track);
    return track;
  };
  load("assets/js/controllers/workspace-expansion.js");
  const expansion = context.WorkTimeApp.ui.createWorkspaceExpansion({
    shell,
    header,
    content,
    returnFocus: () => trigger,
    onChange: (state) => states.push(state),
    onFadeOut: () =>
      fadeOuts.push({ opacity: content.style.opacity, tracks: tracks.length }),
  });
  return {
    expansion,
    left,
    right,
    body,
    footer,
    calendarHeader,
    calendarContent,
    rows: [brand, actions, ...cards],
    shell,
    surface,
    appFooter,
    header,
    content,
    trigger,
    tracks,
    states,
    fadeOuts,
    surfaceHandoffs,
    presentationStates,
    controls,
    classes,
    document,
    listeners,
    get backdrop() {
      return backdrop;
    },
    get divider() {
      return divider;
    },
    get measurements() {
      return measurements;
    },
    get scrollRestore() {
      return scrollRestore;
    },
    advance(ms) {
      now += ms;
    },
    resize(next) {
      context.innerWidth = next;
      listeners.get("resize")();
    },
  };
}

async function finish(tracks) {
  tracks.forEach((track) => track.finish());
  await tick();
}

async function verify() {
  const work = harness();
  const {
    expansion,
    left,
    right,
    body,
    footer,
    calendarHeader,
    calendarContent,
    rows,
    shell,
    header,
    content,
    trigger,
    tracks,
  } = work;
  expansion.open();
  await tick();
  const backdrop = work.backdrop;
  assert.equal(backdrop["aria-hidden"], "true");
  assert.deepEqual(
    [backdrop.style.width, backdrop.style.height, backdrop.style.top],
    ["1200px", "700px", "5px"],
  );
  assert.equal(work.measurements, 2, "Measure workspace and left panel once");
  assert.equal(
    tracks.length,
    3 + rows.length,
    "The workspace layout finishes before swapping content",
  );
  const [side, surface, divider, ...summary] = tracks;
  assert.equal(side.element, right);
  assert.equal(side.to.transform, "translateX(88px) scale(0.88)");
  assert.equal(side.to.opacity, "0");
  assert.deepEqual([side.options.delay, side.options.duration], [0, 330]);
  assert.equal(surface.element, backdrop);
  assert.equal(surface.from.transform, "scaleX(" + 880 / 1200 + ")");
  assert.equal(surface.to.transform, "scaleX(1)");
  assert.deepEqual(
    [surface.options.delay, surface.options.duration],
    [48, 352],
  );
  assert.equal(divider.element, work.divider);
  assert.equal(divider.element.className, "workspace-expansion-divider");
  assert.equal(divider.element.style.top, "55px");
  assert.equal(divider.from.transform, "translateX(237px) scaleX(0.535)");
  assert.equal(divider.to.transform, "translateX(0px) scaleX(1)");
  assert.deepEqual(
    [divider.options.delay, divider.options.duration],
    [48, 352],
  );
  summary.forEach((track, index) => {
    assert.equal(track.element, rows[index]);
    assert.equal(track.from.opacity, "1");
    assert.equal(track.to.opacity, "0");
    assert.equal(track.options.delay, index * 32);
    assert.equal(track.options.duration, 240);
  });
  assert.equal(new Set(tracks.map(({ epoch }) => epoch)).size, 1);
  assert.ok(side.options.duration > surface.options.delay);
  const layoutCount = tracks.length;
  await finish([side]);
  assert.equal(
    tracks.length,
    layoutCount,
    "Sidebar exit cannot reveal the app early",
  );
  assert.equal(shell.style.opacity, "1");
  assert.equal(header.style.opacity, "0");
  assert.equal(content.style.opacity, "0");
  work.advance(400);
  await finish(tracks.slice(1));
  const fade = tracks.slice(layoutCount);
  assert.deepEqual(
    fade.map(({ element }) => element),
    [
      calendarHeader,
      calendarContent,
      divider.element,
      backdrop.children[0],
      header,
      content,
    ],
  );
  assert.equal(backdrop.style.transform, "scaleX(1)");
  for (const [index, track] of fade.entries()) {
    assert.equal(track.from.opacity, index < 3 ? "1" : "0");
    assert.equal(track.to.opacity, index < 3 ? "0" : "1");
    assert.deepEqual([track.options.delay, track.options.duration], [0, 200]);
    assert.equal(track.epoch, 1400);
  }
  assert.equal(
    surface.options.delay + surface.options.duration + fade[0].options.duration,
    600,
  );
  for (const { from, to } of tracks)
    for (const key of [...Object.keys(from), ...Object.keys(to)])
      assert.ok(["transform", "opacity"].includes(key), key);
  assert.equal(work.appFooter.style.minHeight, "41px");
  for (const panel of [left, body, footer, shell, work.surface, work.appFooter])
    assert.ok(
      !tracks.some((track) => track.element === panel),
      "The frame and footer stay in place",
    );
  assert.equal(shell.dataset.state, "opening");
  const tab = {
    key: "Tab",
    preventDefault() {
      this.prevented = true;
    },
  };
  work.listeners.get("keydown")(tab);
  assert.equal(tab.prevented, true);
  assert.equal(work.controls[0].focused, undefined);
  await finish(fade);
  assert.deepEqual(work.states, ["opening", "open"]);
  work.document.activeElement = work.controls.at(-1);
  work.listeners.get("keydown")(tab);
  assert.equal(work.controls[0].focused, true);
  assert.equal(work.classes.has("is-game-transitioning"), false);
  assert.equal(backdrop.style.willChange, "");

  const openingCount = tracks.length;
  expansion.close();
  assert.deepEqual(work.fadeOuts, []);
  const fadeOut = tracks.slice(openingCount);
  assert.equal(fadeOut.length, 6);
  assert.equal(fadeOut.at(-1).element, content);
  assert.equal(fadeOut.at(-1).options.duration, 200);
  assert.equal(backdrop.style.transform, "scaleX(1)");
  await finish(fadeOut);
  const closeLayoutAt = openingCount + fadeOut.length;
  assert.deepEqual(work.fadeOuts, [{ opacity: "0", tracks: closeLayoutAt }]);
  const closing = tracks.slice(closeLayoutAt);
  assert.equal(closing.length, layoutCount);
  assert.deepEqual(
    closing.slice(0, 3).map(({ options }) => options.delay),
    [90, 0, 0],
  );
  assert.deepEqual(
    closing.slice(0, 3).map(({ options }) => options.duration),
    [310, 352, 352],
  );
  assert.deepEqual(
    closing.slice(3).map(({ element }) => element),
    rows.toReversed(),
  );
  assert.equal(
    fadeOut[0].options.duration +
      closing[0].options.delay +
      closing[0].options.duration,
    600,
  );
  await finish(closing);
  assert.equal(work.backdrop, null);
  assert.equal(work.divider, null);
  assert.equal(work.appFooter.style.minHeight, undefined);
  assert.equal(work.classes.size, 0);
  assert.deepEqual(work.surfaceHandoffs, [
    {
      property: "background-color",
      transition: "color",
      backdropPresent: true,
      panelRestored: true,
    },
  ]);
  assert.equal(left.style.transitionProperty, "background-color");
  assert.deepEqual(work.presentationStates, [
    "opening",
    "open",
    "closing",
    "closed",
  ]);
  assert.equal(body.style.transform, "");
  for (const element of [
    header,
    content,
    calendarHeader,
    calendarContent,
    footer,
    ...rows,
  ])
    assert.equal(element.style.opacity, "");
  assert.equal(right.style.opacity, "");
  assert.equal(shell.hidden, true);
  assert.equal(left.inert, false);
  assert.equal(trigger.focused, true);
  assert.deepEqual(work.scrollRestore, [2, 85]);
  assert.equal(work.document.documentElement.style.overflow, "auto");

  const nearEdge = harness({ width: 1250 });
  nearEdge.expansion.open();
  assert.equal(nearEdge.tracks[0].to.transform, "translateX(45px) scale(0.88)");
  await finish(nearEdge.tracks.slice());
  await finish(nearEdge.tracks.slice(layoutCount));
  nearEdge.resize(1440);
  assert.equal(nearEdge.right.style.transform, "translateX(88px) scale(0.88)");
  nearEdge.expansion.dispose();
  assert.equal(nearEdge.right.style.transform, "");

  const slow = harness();
  const ready = Promise.withResolvers();
  slow.expansion.open(ready.promise);
  await finish(slow.tracks.slice());
  assert.equal(
    slow.tracks.length,
    layoutCount,
    "Full width is held until a late app is ready",
  );
  assert.equal(slow.content.style.opacity, "0");
  assert.equal(slow.backdrop.style.transform, "scaleX(1)");
  assert.equal(slow.calendarHeader.style.opacity, "1");
  assert.equal(slow.calendarContent.style.opacity, "1");
  ready.resolve();
  await tick();
  await finish(slow.tracks.slice(layoutCount));
  assert.equal(slow.shell.dataset.state, "open");

  const reversed = harness();
  const abandoned = Promise.withResolvers();
  reversed.expansion.open(abandoned.promise);
  const paintedSide = {
    opacity: "0.5",
    transform: "translateX(44px) scale(0.94)",
  };
  reversed.tracks[0].sample(paintedSide, 0.5);
  reversed.tracks[1].sample({ transform: "scaleX(0.8)" }, 0.25);
  reversed.tracks[4].sample({ opacity: "0.75" }, 0.25);
  reversed.expansion.close();
  await tick();
  const reversal = reversed.tracks.slice(layoutCount);
  assert.equal(reversal[0].from.opacity, paintedSide.opacity);
  assert.equal(reversal[0].from.transform, paintedSide.transform);
  assert.equal(reversal[0].options.duration, 155);
  assert.equal(reversal[1].from.transform, "scaleX(0.8)");
  assert.equal(reversal[1].options.duration, 88);
  assert.equal(reversal.at(-1).from.opacity, "0.75");
  abandoned.resolve();
  await finish(reversal);
  assert.deepEqual(reversed.states, ["opening", "closing", "closed"]);
  assert.equal(
    reversed.tracks.some((track) => track.element === reversed.content),
    false,
  );

  const reopened = harness();
  reopened.expansion.open();
  await finish(reopened.tracks.slice());
  await finish(reopened.tracks.slice(layoutCount));
  reopened.expansion.close();
  reopened.tracks.at(-1).sample({ opacity: "0.4" }, 0.6);
  reopened.expansion.open();
  await tick();
  assert.equal(reopened.tracks.at(-1).from.opacity, "0.4");
  assert.equal(reopened.tracks.at(-1).options.duration, 120);
  assert.equal(reopened.tracks.at(-1).options.delay, 0);
  await finish(reopened.tracks.slice(openingCount + fadeOut.length));
  assert.deepEqual(reopened.states, [
    "opening",
    "open",
    "closing",
    "opening",
    "open",
  ]);

  const compact = harness({ width: 480 });
  compact.expansion.open();
  await tick();
  assert.equal(compact.backdrop, undefined);
  assert.equal(compact.tracks.length, 1);
  assert.equal(compact.tracks[0].options.duration, 600);
  await finish(compact.tracks.slice());
  compact.expansion.close();
  assert.equal(compact.tracks[1].options.duration, 600);
  await finish([compact.tracks[1]]);
  assert.equal(compact.shell.hidden, true);

  const reduced = harness({ reducedMotion: true });
  const reducedReady = Promise.withResolvers();
  reduced.expansion.open(reducedReady.promise);
  await tick();
  assert.equal(reduced.shell.dataset.state, "opening");
  assert.equal(reduced.tracks.length, layoutCount);
  reducedReady.resolve();
  await finish(reduced.tracks.slice());
  assert.equal(reduced.shell.dataset.state, "opening");
  assert.equal(reduced.tracks.length, openingCount);
  await finish(reduced.tracks.slice(layoutCount));
  assert.equal(reduced.shell.dataset.state, "open");
  reduced.expansion.dispose();
  assert.equal(reduced.shell.hidden, true);

  const resized = harness();
  const pending = Promise.withResolvers();
  resized.expansion.open(pending.promise);
  resized.resize(740);
  await tick();
  assert.equal(resized.backdrop, null);
  assert.equal(resized.shell.style.opacity, "0");
  assert.equal(resized.right.style.transform, "none");
  pending.resolve();
  await tick();
  assert.equal(resized.shell.dataset.state, "open");
  resized.expansion.close();
  resized.document.hidden = true;
  resized.listeners.get("visibilitychange")();
  assert.equal(resized.shell.dataset.state, "closed");

  const site = process.argv.includes("--published") ? "_site/" : "";
  const css = fs.readFileSync(
    path.join(
      root,
      site + (site ? "assets/css/site.css" : "assets/css/site-runtime.css"),
    ),
    "utf8",
  );
  assert.match(
    css,
    /\.workspace-expansion-backdrop\{[^}]*transform-origin:\s*left center/,
  );
  assert.match(
    css,
    /\.workspace-expansion-divider\{[^}]*transform-origin:\s*left center/,
  );
  assert.match(
    css,
    /\.workspace\.has-expansion-backdrop>\.game-shell:not\(\[data-state=[^\]]*open[^\]]*\]\)>:is\(\.game-surface,\.workspace-footer\)\{visibility:hidden/,
  );
  assert.doesNotMatch(css, /\.workspace\.is-game-expanded\{[^}]*overflow/);
  assert.match(
    css,
    /\.workspace\.has-expansion-backdrop>\.work-main\{[^}]*transition-property:color/,
  );
  assert.match(
    css,
    /\.workspace-page-toolbar\[hidden\]\{display:none!important/,
  );
  assert.match(
    css,
    /\.workspace-header>\.workspace-page-toolbar\{[^}]*--workspace-inline-gutter/,
  );
  const layers = [
    "\\.workspace\\.has-expansion-backdrop>\\.editor",
    "\\.workspace-expansion-backdrop",
    "\\.workspace\\.has-expansion-backdrop>\\.work-main",
    "\\.game-shell",
  ].map((selector) =>
    Number(css.match(new RegExp(selector + "\\{[^}]*z-index:(\\d+)"))?.[1]),
  );
  assert.ok(
    layers.every(
      (layer, index) =>
        Number.isFinite(layer) && (index === 0 || layer > layers[index - 1]),
    ),
    "The left background and its contents paint above the right sidebar and below the game shell",
  );
  assert.match(
    css,
    /\.game-shell:is\(\[data-state=[^)]*opening[^)]*closing[^)]*\)\{pointer-events:none/,
  );
  const view = fs.readFileSync(
    path.join(root, site + "assets/js/ui/view-runtime.min.js"),
    "utf8",
  );
  assert.doesNotMatch(
    view,
    /createWorkspaceExpansion|createWorkspacePageTransition/,
  );
  const manifest = { self: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(root, site + "offline-shell.js"), "utf8"),
    manifest,
  );
  const controller = "assets/js/controllers/workspace-expansion.js";
  const { assets, apps } = manifest.self.WORKTIME_SHELL;
  assert(!assets.some((url) => url.startsWith(controller)));
  for (const id of ["game-2048", "music", "reader", "typing"])
    assert(
      apps
        .find((app) => app.id === id)
        .files.some((url) => url.startsWith(controller)),
    );
  for (const app of ["games-panel", "music", "reader", "typing"]) {
    const runtime = fs.readFileSync(
      path.join(root, site + "assets/js/ui/" + app + "-runtime.min.js"),
      "utf8",
    );
    assert.match(runtime, /\.createWorkspacePageTransition\(/, app);
    assert.doesNotMatch(
      runtime,
      /(?:createWorkspaceExpansion|createWorkspacePageTransition)=function/,
      app,
    );
    if (app !== "games-panel") {
      assert.match(
        runtime,
        /\.querySelector\("\.panel-content-viewport"\)\.append\(/,
      );
      const style = fs.readFileSync(
        path.join(root, site + "assets/css/" + app + ".css"),
        "utf8",
      );
      assert.doesNotMatch(
        style,
        /calendar-footer[^{}]*\{[^}]*visibility:\s*hidden/,
      );
      assert.doesNotMatch(
        style,
        /\.work-body:has\([^{}]+\)\s*>\s*\.workspace-header/,
      );
      if (app === "reader") {
        assert.doesNotMatch(
          runtime,
          /readerFullscreen|requestFullscreen|exitFullscreen/,
        );
        assert.doesNotMatch(style, /:fullscreen/);
        assert.match(
          style,
          /\.reader-dialog\[hidden\][^{}]*\{[^}]*display:\s*none/,
        );
      }
      if (app === "typing")
        assert.doesNotMatch(
          style,
          /(?:\.typing-dialog|\.typing-toolbar)\s*\{[^}]*background/,
        );
      assert.doesNotMatch(runtime, /\.createSiteFooter\(/);
    }
  }
  console.log(
    "Workspace expansion: overlapping compositor tracks, fixed content geometry, late readiness, reversal, responsive cleanup and shared runtime passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
