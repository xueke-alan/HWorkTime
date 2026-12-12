"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const postcss = require("postcss");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const rootPath = path.resolve(__dirname, "../../..");
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
function setup() {
  const f = fixture();
  const observers = [];
  class Observer {
    targets = new Set();
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe(target) {
      this.targets.add(target);
    }
    unobserve(target) {
      this.targets.delete(target);
    }
    disconnect() {
      this.targets.clear();
      this.disconnected = true;
    }
  }
  f.window.ResizeObserver = f.window.MutationObserver = Observer;
  f.Node.prototype.setPointerCapture = function (id) {
    this.capture = id;
  };
  f.Node.prototype.hasPointerCapture = function (id) {
    return this.capture === id;
  };
  f.Node.prototype.releasePointerCapture = function () {
    this.capture = undefined;
  };
  f.run("assets/js/ui/sidebar-scrollbars.js");
  f.root.setAttribute("data-left-stage", "");
  const history = new f.Node(
    "section",
    {
      "data-left-page": "history",
      "data-left-place": "center",
    },
    0,
    700,
  );
  const detail = new f.Node(
    "dialog",
    {
      id: "sourceDialog",
      class: "import-detail-view",
      "data-left-page": "detail",
      "data-left-place": "right",
    },
    0,
    700,
  );
  f.root.append(history, detail);
  const source = new f.Node("div", { id: "sourceBody" }, 80, 600);
  detail.append(source);
  const makePort = (
    parent,
    className,
    top,
    height = 300,
    scrollHeight = 900,
  ) => {
    const port = new f.Node("div", { class: className }, top, height);
    port.scrollHeight = scrollHeight;
    port.style.overflowY = "auto";
    parent.append(port);
    return port;
  };
  const historyPort = makePort(history, "sidebar-history-scroll", 100);
  const records = makePort(source, "import-parsed-list", 100);
  const row = f.row(historyPort, 110, 40);
  f.row(historyPort, 160, 40);
  const detailRow = f.row(records, 110, 40);
  f.row(records, 160, 40);
  const rawField = f.row(source, 440, 160, {
    class: "import-detail-raw-field",
  });
  const raw = new f.Node(
    "textarea",
    { class: "import-detail-raw-text" },
    450,
    140,
  );
  raw.scrollHeight = 700;
  rawField.append(raw);
  const manager = f.app.ui.createSidebarScrollbars(f);
  const historyTrack = history.querySelector("[data-left-scrollbar]");
  const recordTrack = detail.children.find((node) =>
    node.hasAttribute("data-left-scrollbar"),
  );
  const rawTrack = rawField.querySelector("[data-left-scrollbar]");
  return {
    ...f,
    observers,
    manager,
    history,
    detail,
    source,
    historyPort,
    records,
    historyRow: row,
    detailRow,
    raw,
    rawField,
    historyTrack,
    recordTrack,
    rawTrack,
    makePort,
  };
}
function verifyInputAndGeometry() {
  const f = setup();
  const { manager, historyPort: port, historyTrack: track } = f;
  const thumb = track.firstElementChild;
  assert(port.hasAttribute("data-left-custom-scroll"));
  assert.equal(port.getAttribute("tabindex"), "0");
  assert.equal(f.raw.getAttribute("tabindex"), null);
  assert.equal(track.getAttribute("aria-hidden"), "true");
  assert.equal(
    f.records.parentElement,
    f.source,
    "No layout wrappers change detail selectors",
  );
  assert.equal(track.style.top, "103px");
  assert.equal(track.style.left, "268px");
  assert.equal(track.style.height, "294px");
  assert.equal(thumb.style.height, "98px");
  assert.equal(
    f.rawTrack.parentElement,
    f.rawField,
    "The raw thumb inherits its field row's motion",
  );
  assert.equal(f.rawTrack.style.top, "13px");
  port.scrollTop = 600;
  port.dispatchEvent({ type: "scroll" });
  assert.equal(thumb.style.transform, "translate3d(0, 196px, 0)");
  port.scrollTop = -20;
  port.dispatchEvent({ type: "scroll" });
  assert.equal(thumb.style.transform, "translate3d(0, 0px, 0)");
  port.scrollTop = 0;
  track.dispatchEvent({ type: "wheel", deltaY: 120, deltaMode: 0 });
  assert.equal(port.scrollTop, 120);
  track.dispatchEvent({ type: "wheel", deltaY: 2, deltaMode: 1 });
  assert.equal(port.scrollTop, 152);
  track.dispatchEvent({ type: "wheel", deltaY: 1, deltaMode: 2 });
  assert.equal(port.scrollTop, 452);
  track.dispatchEvent({
    type: "wheel",
    deltaY: 1,
    deltaMode: 2,
    ctrlKey: true,
  });
  assert.equal(port.scrollTop, 452, "Pinch/zoom gestures are preserved");
  port.scrollTop = 0;
  track.dispatchEvent({
    type: "pointerdown",
    target: thumb,
    button: 0,
    pointerId: 7,
    clientY: 20,
  });
  track.dispatchEvent({ type: "pointermove", pointerId: 7, clientY: 118 });
  assert.equal(
    port.scrollTop,
    300,
    "Thumb drag maps the full content range to its available track",
  );
  assert.equal(track.capture, 7);
  assert.equal(f.document.activeElement, port);
  track.dispatchEvent({ type: "pointerup", pointerId: 7 });
  assert.equal(track.capture, undefined);
  assert(!track.hasAttribute("data-dragging"));
  track.rect.top = 103;
  track.dispatchEvent({
    type: "pointerdown",
    button: 0,
    pointerId: 8,
    clientY: 250,
  });
  assert.equal(
    port.scrollTop,
    300,
    "Clicking the track centers the thumb at the pointer",
  );
  manager.collect(f.history);
  assert.equal(
    track.capture,
    undefined,
    "Navigation releases an interrupted drag",
  );
  port.scrollHeight = 300;
  f.observers[0].callback();
  f.frame();
  assert(track.hidden, "No thumb is drawn for a list that fits");
  port.scrollHeight = 900;
  f.observers[0].callback();
  f.frame();
  assert(!track.hidden);
  port.clientHeight = 12;
  manager.collect(f.history);
  track.dispatchEvent({
    type: "pointerdown",
    button: 0,
    pointerId: 9,
    clientY: 3,
  });
  assert.equal(
    track.capture,
    undefined,
    "Tiny tracks never divide by zero while dragging",
  );
  const results = f.makePort(
    f.history,
    "sidebar-history-scroll",
    430,
    100,
    400,
  );
  f.observers[1].callback([{ target: f.history, addedNodes: [results] }]);
  f.frame();
  assert(
    results.hasAttribute("data-left-custom-scroll"),
    "Async result scrollports are enhanced",
  );
  assert.equal(f.root.querySelectorAll("[data-left-scrollbar]").length, 4);
  results.remove();
  f.observers[1].callback([{ target: f.history, removedNodes: [results] }]);
  f.frame();
  assert(!results.hasAttribute("data-left-custom-scroll"));
  assert.equal(f.root.querySelectorAll("[data-left-scrollbar]").length, 3);
  const number = new f.Node("span");
  f.root.append(number);
  f.observers[1].callback([{ target: number, addedNodes: [] }]);
  assert.equal(
    f.frames.size,
    0,
    "Summary number updates never force scrollbar layout reads",
  );
  f.observers[1].callback([{ target: f.historyPort, addedNodes: [] }]);
  assert.equal(
    f.frames.size,
    1,
    "Only actual scrollport mutations request a measurement",
  );
  manager.dispose();
  assert.equal(f.frames.size, 0);
  assert(f.observers.every((observer) => observer.disconnected));
  assert.equal(f.root.querySelectorAll("[data-left-scrollbar]").length, 0);
  assert(!port.hasAttribute("data-left-custom-scroll"));
  assert.equal(port.getAttribute("tabindex"), null);
  assert(
    [...port.listeners.values(), ...track.listeners.values()].every(
      (set) => !set.size,
    ),
  );
}
function verifyMeasurementFreeze() {
  const f = setup();
  let reads = 0;
  Object.defineProperty(f.historyPort, "scrollHeight", {
    get() {
      reads++;
      return 900;
    },
  });
  const release = f.manager.hold();
  const measured = reads;
  assert(measured > 0);
  f.manager.collect(f.history);
  f.manager.collect(f.detail);
  assert.equal(
    reads,
    measured,
    "Both pages reuse one pre-animation scrollbar measurement",
  );
  const releaseNested = f.manager.hold();
  for (let index = 0; index < 20; index++) {
    f.observers[0].callback();
    f.observers[1].callback([{ target: f.historyPort }]);
  }
  assert.equal(
    f.frames.size,
    0,
    "Resize and content observers do not add layout work while rows are moving",
  );
  f.historyPort.scrollTop = 600;
  f.historyPort.dispatchEvent({ type: "scroll" });
  assert.equal(
    f.historyTrack.firstElementChild.style.transform,
    "translate3d(0, 196px, 0)",
  );
  assert.equal(
    reads,
    measured,
    "Thumb updates only write a transform, without measuring layout",
  );
  release();
  release();
  assert.equal(
    f.frames.size,
    0,
    "A second active animation still owns the frozen geometry",
  );
  releaseNested();
  assert.equal(
    f.frames.size,
    1,
    "All deferred observer work coalesces into one update after motion",
  );
  f.frame();
  assert.equal(reads, measured * 2);
  f.manager.dispose();
}
async function verifySharedMotion() {
  const f = setup();
  f.row(f.history, 60, 30);
  f.row(f.detail, 60, 30);
  let heightReads = 0;
  Object.defineProperty(f.historyPort, "scrollHeight", {
    get() {
      heightReads++;
      return 900;
    },
  });
  const motion = f.app.ui.createSidebarTransition({
    ...f,
    scrollbars: f.manager,
  });
  f.historyTrack.dispatchEvent({
    type: "pointerdown",
    target: f.historyTrack.firstElementChild,
    button: 0,
    pointerId: 2,
    clientY: 10,
  });
  motion.transition({ to: f.detail });
  assert.equal(
    f.historyTrack.capture,
    undefined,
    "Navigation releases pointer capture before preparing the target page",
  );
  f.frame();
  assert.equal(
    heightReads,
    2,
    "The real page coordinator requests one scrollbar snapshot, not one per page",
  );
  f.observers[0].callback();
  f.frame();
  assert.equal(
    heightReads,
    2,
    "Moving a heading does not remeasure its scrolling siblings",
  );
  const first = f.effects.find((effect) => effect.element === f.historyRow);
  const oldTrack = f.effects.find(
    (effect) => effect.element === f.historyTrack,
  );
  assert(first && oldTrack);
  assert.deepEqual(oldTrack.keyframes, first.keyframes);
  assert.deepEqual(oldTrack.options, first.options);
  assert.equal(
    oldTrack.options.delay,
    f.app.ui.sidebarRowMotion.timing.stagger,
  );
  assert.equal(oldTrack.startTime, first.startTime);
  assert.equal(first.keyframes.at(-1).translate, "40px 0px");
  oldTrack.finish();
  await settle();
  assert(!oldTrack.cancelled, "The old scrollbar keeps its fill until handoff");
  assert(!f.effects.some((effect) => effect.element === f.recordTrack));
  assert.equal(oldTrack.keyframes.at(-1).opacity, 0);
  f.effects.forEach((effect) => effect.finish());
  await settle();
  const incoming = f.effects.find((effect) => effect.element === f.detailRow);
  const newTrack = f.effects.find((effect) => effect.element === f.recordTrack);
  assert(
    incoming && newTrack,
    JSON.stringify(f.effects.map((effect) => [...effect.element.attrs])),
  );
  assert.deepEqual(newTrack.keyframes, incoming.keyframes);
  assert.deepEqual(newTrack.options, incoming.options);
  assert.equal(
    newTrack.options.delay,
    f.app.ui.sidebarRowMotion.timing.stagger,
  );
  assert.equal(newTrack.startTime, incoming.startTime);
  assert.equal(incoming.keyframes[0].translate, "-40px 0px");
  assert.equal(
    f.recordTrack.style.opacity,
    "0",
    "The entering scrollbar is concealed before its first frame",
  );
  assert(
    !f.effects.some((effect) => effect.element === f.rawTrack),
    "Raw thumbs inherit field motion without doubling translation",
  );
  motion.finish();
  await settle();
  assert.equal(
    oldTrack.cancelPose.opacity,
    "0",
    "A completed exit stays invisible until its page is parked",
  );
  assert.equal(
    oldTrack.cancelPose.translate,
    oldTrack.keyframes.at(-1).translate,
  );
  assert.equal(f.history.getAttribute("data-left-place"), "right");
  assert.equal(f.recordTrack.style.opacity, undefined);
  assert.equal(f.recordTrack.style.translate, undefined);
  assert.equal(f.recordTrack.style.transition, undefined);
  // Empty -> loaded history uses the same late-entry path as the real React list.
  f.historyRow.remove();
  f.historyPort.children.forEach((row) => row.remove());
  motion.transition({ to: f.history, instant: true });
  const late = f.row(f.historyPort, 110, 40);
  const before = f.effects.length;
  const reveal = motion.revealRows([late]);
  assert(reveal);
  const lateEffects = f.effects.slice(before);
  assert.equal(lateEffects.length, 2);
  assert.equal(lateEffects[1].element, f.historyTrack);
  assert.deepEqual(lateEffects[1].options, lateEffects[0].options);
  motion.transition({ to: f.detail });
  assert(
    lateEffects.every((effect) => effect.cancelled),
    "Rapid navigation clears late row and scrollbar together",
  );
  f.frame();
  f.window.dispatchEvent({ type: "resize" });
  await settle();
  assert.equal(f.timers.size, 0, "Resize settles the navigation immediately");
  f.frame();
  assert.equal(f.frames.size + f.timers.size, 0);
  motion.dispose();
  f.manager.dispose();
  assert.equal(f.frames.size + f.timers.size, 0);
}
function verifyCSS() {
  const published = process.argv.includes("--published");
  const startupCss = published
    ? readWorkspaceCss(path.join(rootPath, "_site/workspace"))
    : fs.readFileSync(
        path.join(rootPath, "assets/js/ui/workspace-file.min.css"),
        "utf8",
      );
  const overview = new Map();
  postcss.parse(startupCss).each((rule) => {
    if (
      rule.type === "rule" &&
      rule.selectors.includes("body .summary-sidebar #cards")
    )
      rule.walkDecls((decl) => overview.set(decl.prop, decl.value));
  });
  assert.equal(
    overview.get("padding"),
    "0 15px 12px",
    "Overview startup inset",
  );
  assert.equal(overview.get("overflow-y"), "auto", "Overview startup scroll");
  assert.equal(overview.get("scrollbar-gutter"), "stable");

  const importCss = fs.readFileSync(
    path.join(
      rootPath,
      published
        ? "_site/assets/css/import-panels.css"
        : "src/styles/import-panels.css",
    ),
    "utf8",
  );
  let nativeHidden = false,
    gutter = false,
    thumb = false;
  postcss.parse(startupCss + "\n" + importCss).walkRules((rule) => {
    if (rule.selector.includes("[data-left-custom-scroll]")) {
      rule.walkDecls("scrollbar-width", (decl) => {
        nativeHidden ||= decl.value === "none";
      });
      rule.walkDecls("scrollbar-gutter", (decl) => {
        gutter ||= decl.value === "auto";
      });
    }
    if (
      rule.selector.includes("[data-left-scrollbar]") &&
      !rule.selector.includes(":hover")
    )
      rule.walkDecls("position", (decl) => {
        thumb ||= decl.value === "absolute";
      });
  });
  assert(
    nativeHidden && gutter && thumb,
    "Painted thumbs hide native chrome and reserve no extra gutter width",
  );
}
(async () => {
  verifyCSS();
  verifyInputAndGeometry();
  verifyMeasurementFreeze();
  await verifySharedMotion();
  console.log(
    "Sidebar painted scrollbars verified without a browser: scroll/drag/track input, async lists, exact row timing, retained exit, raw-field inheritance, resizing and cleanup.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
