"use strict";
// Exercise the real controller and native renderer in Node, without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const f = fixture();
Object.defineProperties(f.Node.prototype, {
  firstChild: {
    get() {
      return this.children[0] || null;
    },
  },
  childElementCount: {
    get() {
      return this.children.length;
    },
  },
});
f.Node.prototype.replaceChildren = function (...nodes) {
  for (const child of [...this.children]) child.remove();
  this.append(...nodes);
};
f.Node.prototype.prepend = function (node) {
  node.remove();
  node.parentElement = this;
  this.children.unshift(node);
};
let now = Date.parse("2026-11-29T08:00:00Z");
class ClockDate extends Date {
  constructor(value = now) {
    super(value);
  }
}
const observers = [];
class Observer {
  constructor(callback) {
    this.callback = callback;
    observers.push(this);
  }
  observe() {}
  disconnect() {
    this.disconnected = true;
  }
}
const ids = [
  "storageNotice",
  "timeAnomalyNotice",
  "notificationList",
  "notificationClear",
  "notificationScrollTrack",
  "notificationScrollThumb",
  "notificationErrorCount",
  "notificationWarningCount",
  "notificationInfoCount",
  "notificationAllCount",
  "notificationFilterEmpty",
  "notificationFilter-all",
  "notificationFilter-error",
  "notificationFilter-warning",
  "notificationFilter-info",
  "notificationFilterSlot-all",
  "notificationFilterSlot-error",
  "notificationFilterSlot-warning",
  "notificationFilterSlot-info",
  "oaStaleNotice",
  "setupNotice",
  "yearNotice",
  "notificationEmpty",
  "dayEnd",
];
const panel = new f.Node("section", { id: "editorInfo" });
f.workspace.append(panel);
for (const id of ids) {
  const node = new f.Node("div", {
    id,
    class: id.endsWith("Notice") ? "hidden" : "",
  });
  panel.append(node);
}
const $ = (id) => f.document.getElementById(id);
$("notificationFilter-all").focus = () => {
  f.document.activeElement = $("notificationFilter-all");
};
for (const id of ids.filter(
  (id) => id.endsWith("Notice") || id === "notificationFilterEmpty",
))
  $("notificationList").append($(id));
const list = $("notificationList");
list.scrollHeight = 1000;
let hovering = false;
const matches = panel.matches.bind(panel);
panel.matches = (selector) =>
  selector === ":hover" ? hovering : matches(selector);
const storageDescription = new f.Node("span", { id: "storageNoticeText" });
$("storageNotice").append(storageDescription);
$("setupNotice").dataset.i18nText = '{"0":"setup.description"}';
let language = "zh-CN";
f.app.i18n = {
  get locale() {
    return language;
  },
  t: (key) => language + ":" + key,
  canonical: (message) => message,
  message: (message) => language + ":" + message,
};
const entry = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(read("src/workspace/Notice.tsx"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { module: entry, exports: entry.exports, WorkTimeApp: f.app },
);
f.app.ui.workspaceViews.mountNotice = entry.exports.mountNotice;
f.app.ui.workspaceViews.mountNotificationScrollbar = () => ({
  refresh() {},
  dispose() {},
});
Object.assign(f.context, {
  Date: ClockDate,
  MutationObserver: Observer,
  setTimeout() {
    assert.fail(
      "Notifications must not schedule dismissal or countdown timers",
    );
  },
});
let source = read("assets/js/ui/notifications.js");
const published =
  process.argv.includes("--built") || process.argv.includes("--published");
if (published) {
  source = read("_site/assets/js/ui/application-runtime.min.js");
  let assignment;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "AssignmentExpression" &&
      node.left?.property?.name === "createNotifications"
    )
      assignment = node;
    for (const value of Object.values(node))
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  assert.ok(assignment, "Built site contains notification controller");
  source = source.slice(assignment.start, assignment.end);
}

async function verifyEmptyMotion() {
  const f = fixture();
  f.document.documentElement = new f.Node("html");
  const panel = new f.Node("section", { id: "editorInfo" });
  const empty = new f.Node("div", { id: "notificationEmpty" });
  const parts = ["icon", "title", "description"].map(
    (name) => new f.Node("div", { class: `notification-empty-${name}` }),
  );
  parts[2].style.opacity = "0.65";
  empty.append(...parts);
  panel.append(empty);
  f.root.append(panel);
  let sync;
  f.context.MutationObserver = class {
    constructor(callback) {
      sync = callback;
    }
    observe() {}
    disconnect() {
      sync = null;
    }
  };
  let source = read("assets/js/notification-motion.js");
  if (published) {
    const bundle = read("_site/assets/js/ui/startup-runtime.min.js");
    let entry;
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (
        node.type === "CallExpression" &&
        node.callee?.type === "ArrowFunctionExpression"
      ) {
        const code = bundle.slice(node.start, node.end);
        if (
          code.includes(".notificationMotion=") &&
          code.includes("notificationEmpty") &&
          (!entry || code.length < entry.length)
        )
          entry = code;
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
      }
    }
    visit(acorn.parse(bundle, { ecmaVersion: "latest" }));
    assert(entry, "Published startup contains notification motion");
    source = entry;
  }
  panel.hidden = true;
  vm.runInContext(source, f.context);
  const motion = f.app.ui.notificationMotion;
  motion.setEmpty(true);
  assert.equal(f.effects.length, 0);
  panel.hidden = false;
  sync();
  assert.deepEqual(
    f.effects.map((effect) => effect.element),
    parts,
  );
  assert(
    f.effects.every(
      (effect) => effect.startTime === 100 && effect.options.delay === 0,
    ),
  );
  assert.equal(f.effects[2].keyframes[1].opacity, "0.65");
  sync();
  assert.equal(f.effects.length, 3);
  motion.setEmpty(false);
  const interrupted = f.effects.at(-1);
  motion.setEmpty(true);
  assert(interrupted.cancelled);
  await Promise.resolve();
  assert(!empty.classList.contains("hidden"));
  motion.setEmpty(false);
  f.effects.at(-1).finish();
  await Promise.resolve();
  assert(empty.classList.contains("hidden"));
  motion.setEmpty(true);
  panel.hidden = true;
  sync();
  assert(f.effects.every((effect) => effect.cancelled));
  motion.dispose();
  assert.equal(sync, null);
  console.log(
    "Notification empty-state tracks share a frame and clean up on replacement and hide.",
  );
}
vm.runInContext(source, f.context);
const state = { days: {} };
const notices = f.app.ui.createNotifications({
  element: $,
  document: f.document,
  window: f.window,
  escape: (text) => text,
  core: { oaStaleness: () => null },
  getState: () => state,
  getView: () => ({ selected: "2026-11-29" }),
  getRange: () => ["2026-11-01", "2026-11-30"],
  timeAnomaly: (day) => day.issue,
});
const scrollRequests = [];
let reducedScroll = false;
f.window.matchMedia = () => ({ matches: reducedScroll });
list.scrollTo = (request) => {
  scrollRequests.push(request);
  if (request.behavior !== "smooth") list.scrollTop = request.top;
};
const finishScroll = () => {
  const request = scrollRequests.at(-1);
  if (request?.behavior === "smooth") list.scrollTop = request.top;
  list.dispatchEvent({ type: "scrollend" });
};
const filter = (tone) =>
  $("notificationFilter-" + tone).dispatchEvent({ type: "click" });
const categoriesRemainVisible = () => {
  for (const tone of ["all", "error", "warning", "info"]) {
    assert.equal(!!$("notificationFilter-" + tone).disabled, false);
    assert.equal($("notificationFilterSlot-" + tone).inert, false);
    assert.notEqual(
      $("notificationFilterSlot-" + tone).getAttribute("aria-hidden"),
      "true",
    );
  }
};
notices.decorateStaticNotices();
assert.equal($("notificationEmpty").classList.contains("hidden"), false);
assert.equal($("notificationAllCount").textContent, "0");
assert.equal($("notificationClear").disabled, true);
categoriesRemainVisible();
filter("warning");
assert.equal(
  $("notificationFilter-warning").getAttribute("aria-pressed"),
  "true",
);
assert.equal($("notificationEmpty").classList.contains("hidden"), false);
filter("all");
assert.equal($("storageNoticeText"), storageDescription);
assert.equal(
  $("setupNotice").querySelector(".notification-body").dataset.i18nText,
  '{"0":"setup.description"}',
);
$("storageNotice").classList.remove("hidden");
observers[0].callback();
const storageTime = $("storageNotice").querySelector("time");
assert.equal(storageTime.dateTime, new ClockDate().toISOString());
assert.ok(
  storageTime.textContent.includes("2026"),
  "Notification timestamps include the full year",
);
assert.equal(
  $("storageNotice").querySelector("h3").textContent,
  "zh-CN:notifications.storageTitle",
);
notices.toast("saved", "countdown");
now += 60_000;
notices.toast(() => language + ":dynamic", "error");
const feedback = list.querySelectorAll(".feedback-notice");
assert.equal(feedback.length, 2);
assert.equal(
  list.children.at(-1),
  feedback[1],
  "Arrival order ignores severity",
);
assert.equal(feedback[0].querySelector("time").dateTime, storageTime.dateTime);
assert.equal(
  feedback[1].querySelector(".notification-body").title,
  "zh-CN:dynamic",
  "Full explanations remain available when clamped",
);
assert.equal($("notificationErrorCount").textContent, "2");
assert.equal($("notificationWarningCount").textContent, "0");
assert.equal($("notificationInfoCount").textContent, "1");
assert.equal($("notificationAllCount").textContent, "3");
f.frame();
assert.equal(
  list.scrollTop,
  0,
  "New notices do not jump immediately to the bottom",
);
assert.equal(scrollRequests.at(-1).behavior, "smooth");
assert.equal(scrollRequests.at(-1).top, 1000);
finishScroll();
assert.equal(list.scrollTop, 1000);
const times = feedback.map((item) => item.querySelector("time").dateTime);
filter("warning");
assert.equal($("notificationFilterEmpty").classList.contains("hidden"), false);
assert.equal($("notificationEmpty").classList.contains("hidden"), true);
assert.equal(
  $("notificationErrorCount").textContent,
  "2",
  "Counts do not change with the filter",
);
$("setupNotice").classList.remove("hidden");
observers[0].callback();
assert.equal($("notificationWarningCount").textContent, "1");
assert.equal($("notificationFilterEmpty").classList.contains("hidden"), true);
$("setupNotice").classList.add("hidden");
observers[0].callback();
assert.equal(
  $("notificationFilter-warning").getAttribute("aria-pressed"),
  "true",
  "An empty selected category remains selectable",
);
assert.equal($("notificationFilterEmpty").classList.contains("hidden"), false);
categoriesRemainVisible();
filter("error");
assert.equal(feedback[0].classList.contains("notification-filtered"), true);
assert.equal(feedback[1].classList.contains("notification-filtered"), false);
filter("warning");
list.scrollTop = 75;
const beforeUnmatched = scrollRequests.length;
notices.toast("unmatched");
f.frame();
assert.equal(list.scrollTop, 75);
assert.equal(
  scrollRequests.length,
  beforeUnmatched,
  "Unmatched notices do not move the selection",
);
language = "en";
now += 86_400_000;
notices.refreshLanguage();
assert.deepEqual(
  feedback.map((item) => item.querySelector("time").dateTime),
  times,
);
assert.equal(storageTime.dateTime, times[0]);
assert.equal(
  feedback[0].querySelector(".notification-body").textContent,
  "en:saved",
);
assert.equal(
  feedback[1].querySelector(".notification-body").textContent,
  "en:dynamic",
);
filter("all");
const requestCount = scrollRequests.length;
list.scrollTop = 125;
panel.dispatchEvent({ type: "pointerenter", pointerType: "mouse" });
hovering = true;
notices.toast("hovered");
f.frame();
assert.equal(list.scrollTop, 125);
assert.equal(
  scrollRequests.length,
  requestCount,
  "Hover defers new automatic scrolling",
);
hovering = false;
panel.dispatchEvent({ type: "pointerleave", pointerType: "mouse" });
f.frame();
assert.equal(scrollRequests.at(-1).behavior, "smooth");
finishScroll();
list.scrollTop = 200;
notices.toast("queued");
panel.dispatchEvent({ type: "pointerenter", pointerType: "mouse" });
hovering = true;
f.frame();
assert.equal(
  list.scrollTop,
  200,
  "Pointer entry before the next frame prevents scrolling",
);
hovering = false;
panel.dispatchEvent({ type: "pointerleave", pointerType: "mouse" });
f.frame();
list.scrollTop = 450;
panel.dispatchEvent({ type: "pointerenter", pointerType: "mouse" });
hovering = true;
assert.equal(
  scrollRequests.at(-1).behavior,
  "instant",
  "Hover stops an in-progress smooth scroll",
);
assert.equal(scrollRequests.at(-1).top, 450);
hovering = false;
panel.dispatchEvent({ type: "pointerleave", pointerType: "mouse" });
f.frame();
assert.equal(scrollRequests.at(-1).behavior, "smooth");
finishScroll();
panel.hidden = true;
list.scrollTop = 300;
notices.toast("hidden");
f.frame();
assert.equal(list.scrollTop, 300);
panel.hidden = false;
observers[0].callback();
f.frame();
assert.equal(
  list.scrollTop,
  300,
  "Reopening also scrolls smoothly instead of jumping",
);
finishScroll();
reducedScroll = true;
notices.toast("reduced motion");
f.frame();
assert.equal(scrollRequests.at(-1).behavior, "smooth");
finishScroll();
reducedScroll = false;
state.days["2026-11-29"] = { issue: { start: "18:00", end: "08:00" } };
notices.renderTimeAnomalyNotice();
assert.equal($("timeAnomalyNotice").classList.contains("hidden"), false);
assert.equal($("notificationErrorCount").textContent, "3");
delete state.days["2026-11-29"];
notices.renderTimeAnomalyNotice();
assert.equal($("notificationErrorCount").textContent, "2");
assert.equal($("dayEnd").getAttribute("aria-invalid"), "false");
for (const id of ["setupNotice", "yearNotice", "oaStaleNotice"])
  $(id).classList.remove("hidden");
observers[0].callback();
notices.toast("warning feedback", "warning");
const errorItems = list
  .querySelectorAll(".info-notification")
  .filter(
    (item) =>
      item.classList.contains("tone-error") &&
      !item.classList.contains("hidden"),
  );
const errorTimes = errorItems.map(
  (item) => item.querySelector("time").dateTime,
);
filter("error");
assert.equal($("notificationClear").disabled, false);
$("notificationClear").dispatchEvent({ type: "click" });
assert.equal($("notificationInfoCount").textContent, "0");
assert.equal($("notificationWarningCount").textContent, "0");
assert.equal($("notificationAllCount").textContent, String(errorItems.length));
assert.equal($("notificationClear").disabled, true);
assert.ok(
  errorItems.every(
    (item) =>
      item.isConnected && !item.classList.contains("notification-dismissed"),
  ),
);
assert.deepEqual(
  errorItems.map((item) => item.querySelector("time").dateTime),
  errorTimes,
  "Clearing preserves every error and its original time",
);
assert.equal(
  list
    .querySelectorAll(".feedback-notice")
    .some((item) => !item.classList.contains("tone-error")),
  false,
  "Clear applies across the active filter",
);
for (const id of ["setupNotice", "yearNotice", "oaStaleNotice"]) {
  assert.ok($(id).classList.contains("notification-dismissed"));
  assert.equal(
    $(id).classList.contains("hidden"),
    false,
    "Dismissing a status does not modify its underlying condition",
  );
}
notices.updateNotificationEmptyState();
notices.refreshLanguage();
assert.equal(
  $("notificationWarningCount").textContent,
  "0",
  "Routine rendering and translation do not resurrect dismissed warnings",
);
notices.toast("new info");
assert.equal($("notificationInfoCount").textContent, "1");
assert.equal($("notificationClear").disabled, false);
$("notificationClear").dispatchEvent({ type: "click" });
$("setupNotice").classList.add("hidden");
observers[0].callback();
$("setupNotice").classList.remove("hidden");
observers[0].callback();
assert.equal(
  $("setupNotice").classList.contains("notification-dismissed"),
  false,
);
assert.equal(
  $("notificationWarningCount").textContent,
  "1",
  "A fresh warning occurrence can appear after an earlier one was cleared",
);
$("notificationClear").dispatchEvent({ type: "click" });
notices.dispose();
assert.ok(observers[0].disconnected);
assert.equal(list.querySelectorAll(".feedback-notice").length, 0);
assert.equal(f.frames.size, 0);
assert.equal($("storageNoticeText"), storageDescription);
assert.equal($("notificationAllCount").textContent, "0");
assert.equal($("notificationClear").listeners.get("click").size, 0);
categoriesRemainVisible();
notices.toast("ignored");
assert.equal(list.querySelectorAll(".feedback-notice").length, 0);
notices.mount();
notices.decorateStaticNotices();
assert.equal($("storageNotice").querySelectorAll("h3").length, 1);
for (const id of [
  "storageNotice",
  "timeAnomalyNotice",
  "setupNotice",
  "yearNotice",
  "oaStaleNotice",
])
  $(id).classList.add("hidden");
notices.updateNotificationEmptyState();
notices.toast("only info");
notices.toast("only warning", "warning");
$("notificationClear").dispatchEvent({ type: "click" });
assert.equal($("notificationAllCount").textContent, "0");
assert.equal($("notificationEmpty").classList.contains("hidden"), false);
assert.equal($("notificationClear").disabled, true);
notices.toast("specific unsaved reason", "warning", "errorTitle");
const unsavedNotice = list.children.at(-1);
assert.ok(unsavedNotice.classList.contains("tone-warning"));
assert.equal(unsavedNotice.classList.contains("tone-error"), false);
assert.equal(
  unsavedNotice.querySelector("h3").textContent,
  "en:notifications.errorTitle",
);
assert.equal($("notificationWarningCount").textContent, "1");
assert.equal($("notificationErrorCount").textContent, "0");
$("notificationClear").dispatchEvent({ type: "click" });
assert.equal(
  $("notificationAllCount").textContent,
  "0",
  "Unsaved-operation warnings can be cleared",
);
console.log(
  "Clearing non-errors, protected errors, counts, status dismissal, category filters and smooth follow scrolling verified without a browser.",
);

// Exercise the actual painted scrollbar with native scroll geometry in a Node host.
{
  const s = fixture();
  class Watch {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const exported = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(read("src/workspace/notification-scrollbar.ts"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      module: exported,
      exports: exported.exports,
      window: s.window,
      document: s.document,
      ResizeObserver: Watch,
      MutationObserver: Watch,
    },
  );
  const port = new s.Node("div"),
    track = new s.Node("div"),
    thumb = new s.Node("span");
  s.root.append(port, track);
  track.append(thumb);
  port.clientHeight = track.clientHeight = 100;
  track.rect = { ...track.rect, top: 10, bottom: 110, height: 100 };
  port.scrollHeight = 1000;
  port.scrollTo = ({ top }) => {
    port.scrollTop = Math.max(
      0,
      Math.min(port.scrollHeight - port.clientHeight, top),
    );
  };
  port.focus = () => {};
  track.setPointerCapture = (id) => {
    track.capture = id;
  };
  track.hasPointerCapture = (id) => track.capture === id;
  track.releasePointerCapture = () => {
    track.capture = null;
  };
  const scrollbar = exported.exports.mountNotificationScrollbar(
    port,
    track,
    thumb,
  );
  s.frame();
  assert.equal(track.hidden, false);
  assert.equal(thumb.style.height, "24px");
  port.scrollHeight = 110;
  scrollbar.refresh();
  s.frame();
  assert.equal(
    thumb.style.height,
    "75px",
    "The thumb grows proportionally while keeping room to drag",
  );
  port.scrollHeight = 1000;
  port.scrollTop = 450;
  port.dispatchEvent({ type: "scroll" });
  s.frame();
  assert.equal(thumb.style.transform, "translateY(38px)");
  track.dispatchEvent({
    type: "pointerdown",
    target: thumb,
    button: 0,
    pointerId: 1,
    clientY: 60,
  });
  track.dispatchEvent({ type: "pointermove", pointerId: 2, clientY: 110 });
  assert.equal(port.scrollTop, 450, "Unrelated pointers do not drag the thumb");
  track.dispatchEvent({ type: "pointermove", pointerId: 1, clientY: 110 });
  assert.equal(port.scrollTop, 900);
  s.frame();
  assert.equal(
    thumb.style.transform,
    "translateY(76px)",
    "The thumb reaches the end of the track",
  );
  track.dispatchEvent({ type: "pointerup", pointerId: 1 });
  assert.equal(track.hasAttribute("data-dragging"), false);
  assert.equal(track.capture, null);
  track.dispatchEvent({
    type: "pointerdown",
    target: track,
    button: 0,
    pointerId: 3,
    clientY: 60,
  });
  assert.equal(
    port.scrollTop,
    450,
    "Track clicks center the thumb at the pointer",
  );
  track.dispatchEvent({ type: "pointercancel", pointerId: 3 });
  track.dispatchEvent({
    type: "pointerdown",
    target: thumb,
    button: 0,
    pointerId: 4,
    clientY: 60,
  });
  port.scrollHeight = 2000;
  track.dispatchEvent({ type: "pointermove", pointerId: 4, clientY: 110 });
  assert.equal(
    port.scrollTop,
    1900,
    "Content added during dragging remains reachable at the bottom",
  );
  track.dispatchEvent({ type: "pointermove", pointerId: 4, clientY: 10 });
  assert.equal(port.scrollTop, 0);
  track.clientHeight = 200;
  track.rect = { ...track.rect, height: 200, bottom: 210 };
  track.dispatchEvent({ type: "pointermove", pointerId: 4, clientY: 210 });
  assert.equal(
    port.scrollTop,
    1900,
    "Resizing while dragging preserves the bottom endpoint",
  );
  track.rect = { ...track.rect, height: 400, bottom: 410 };
  track.dispatchEvent({ type: "pointermove", pointerId: 4, clientY: 210 });
  assert.equal(
    port.scrollTop,
    950,
    "Transformed pointer coordinates map to the middle of the layout track",
  );
  track.dispatchEvent({ type: "pointermove", pointerId: 4, clientY: 410 });
  assert.equal(port.scrollTop, 1900);
  track.dispatchEvent({ type: "pointerup", pointerId: 4 });
  track.clientHeight = 100;
  track.rect = { ...track.rect, height: 100, bottom: 110 };
  port.scrollHeight = 1000;
  port.scrollTop = 450;
  track.dispatchEvent({ type: "wheel", deltaY: 2, deltaMode: 1 });
  assert.equal(port.scrollTop, 482);
  track.dispatchEvent({ type: "wheel", deltaY: 100, ctrlKey: true });
  assert.equal(port.scrollTop, 482, "Control-wheel stays available to zoom");
  port.scrollHeight = 100;
  scrollbar.refresh();
  s.frame();
  assert.equal(
    track.hidden,
    true,
    "Filtering to a short list removes the scrollbar",
  );
  port.scrollHeight = 1200;
  scrollbar.refresh();
  s.frame();
  assert.equal(track.hidden, false);
  track.clientHeight = 20;
  track.rect = { ...track.rect, height: 20, bottom: 30 };
  scrollbar.refresh();
  s.frame();
  assert.equal(
    thumb.style.height,
    "15px",
    "Even a short track retains drag travel",
  );
  track.dispatchEvent({
    type: "pointerdown",
    target: track,
    button: 0,
    pointerId: 5,
    clientY: 30,
  });
  assert.equal(
    port.scrollTop,
    1100,
    "A short track still reaches the last content pixel",
  );
  track.dispatchEvent({ type: "pointerup", pointerId: 5 });
  scrollbar.dispose();
  assert.equal(track.hidden, true);
  assert.equal(s.frames.size, 0);
  track.dispatchEvent({ type: "wheel", deltaY: 100 });
  assert.equal(
    port.scrollTop,
    1100,
    "Disposed scrollbars release input listeners",
  );
}

// Storage notices classify errors without leaking technical messages or needing action buttons.
{
  const s = fixture();
  s.window.document = s.document;
  const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  s.app.data = {
    locales: Object.fromEntries(languages.map((language) => [language, {}])),
  };
  vm.runInContext(read("assets/js/locales/additions.js"), s.context);
  let language = "zh-CN";
  s.app.i18n.t = (key) => s.app.data.locales[language][key];
  vm.runInContext(read("assets/js/ui/storage-status.js"), s.context);
  const text = new s.Node("span"),
    notice = new s.Node("div");
  const status = s.app.ui.createStorageStatus({
    window: s.window,
    element(id) {
      assert.ok(["storageNotice", "storageNoticeText"].includes(id));
      return id === "storageNotice" ? notice : text;
    },
  });
  status.mount({
    accessError: { code: "LOCK_BUSY", message: "raw engine error" },
  });
  assert.ok(text.textContent.includes("窗口"));
  assert.ok(text.textContent.includes("关闭"));
  assert.equal(text.textContent.includes("raw engine error"), false);
  vm.runInContext(read("assets/js/ui/workspace.js"), s.context);
  const messages = [];
  const workspace = s.app.ui.createWorkspace({
    model: {},
    document: s.document,
    window: s.window,
    notifications: { toast: (...args) => messages.push(args) },
    getSaveFailureMessage: status.warningMessage,
  });
  workspace.saveFeedback(false, "ambiguous old message");
  const [savedReason, severity, title] = messages.at(-1);
  assert.equal(severity, "warning");
  assert.equal(
    title,
    "errorTitle",
    "Incomplete operations retain their descriptive heading",
  );
  assert.equal(savedReason(), s.app.i18n.t("storageNotice.multipleWindows"));
  for (const [code, key] of [
    ["QUOTA_EXCEEDED", "full"],
    ["STORAGE_UNAVAILABLE", "unavailable"],
    ["STORAGE_TIMEOUT", "slow"],
    ["UNSUPPORTED_VERSION", "unsupported"],
  ]) {
    status.commit(
      { persisted: false, error: { code, message: "raw engine error" } },
      true,
    );
    assert.equal(text.textContent, s.app.i18n.t("storageNotice." + key));
  }
  assert.equal(
    savedReason(),
    s.app.i18n.t("storageNotice.multipleWindows"),
    "Later failures do not rewrite a previous notification's cause",
  );
  workspace.saveFeedback(false, undefined, { code: "QUOTA_EXCEEDED" });
  assert.equal(messages.at(-1)[0](), s.app.i18n.t("storageNotice.full"));
  workspace.saveFeedback(true, "saved successfully");
  assert.equal(messages.at(-1)[0], "saved successfully");
  assert.equal(messages.at(-1)[1], "countdown");
  status.accessFailed({ code: "LOCK_BUSY" });
  language = "en";
  s.document.dispatchEvent({ type: "worktime:languagechange" });
  assert.equal(text.textContent, s.app.i18n.t("storageNotice.multipleWindows"));
  assert.equal(
    savedReason(),
    s.app.i18n.t("storageNotice.multipleWindows"),
    "Captured reasons still translate with the notification page",
  );
  status.externalUpdate();
  assert.equal(text.textContent, s.app.i18n.t("storageNotice.externalUpdate"));
  status.recoveryFailed({ message: "raw engine error" });
  assert.equal(text.textContent, s.app.i18n.t("storageNotice.recoveryFailed"));
  status.commit({ persisted: true }, false);
  assert.equal(notice.classList.contains("hidden"), true);
  status.dispose();
}
console.log(
  "Painted scrollbar dragging, track input, overflow visibility and plain-language storage notices verified without a browser.",
);

async function verifyAnimatedClear() {
  const clear = $("notificationClear");
  const clickClear = () => clear.dispatchEvent({ type: "click" });
  const waitForClear = () => new Promise(setImmediate);
  const count = (tone) => $("notification" + tone + "Count").textContent;
  function place(item, top) {
    item.animate = () => assert.fail("Use the animation compatibility layer");
    Object.assign(item.rect, { top, bottom: top + 12, height: 12 });
    return item;
  }
  function add(text, top, tone = "info") {
    notices.toast(text, tone);
    return place(list.children.at(-1), top);
  }
  filter("all");
  const only = add("last notification", 4);
  clickClear();
  assert.equal($("notificationEmpty").classList.contains("hidden"), true);
  f.effects.at(-1).finish();
  await waitForClear();
  assert.equal(only.isConnected, false);
  assert.equal($("notificationEmpty").classList.contains("hidden"), false);

  const first = add("visible info", 4);
  const second = add("partly visible info", 33);
  const offscreen = add("offscreen info", 45);
  const warning = add("filtered warning", 4, "warning");
  const error = add("protected error", 4, "error");
  filter("info");
  list.scrollTop = 12;
  let effectsStart = f.effects.length;
  clickClear();
  const effects = f.effects.slice(effectsStart);
  assert.deepEqual(
    effects.map((effect) => effect.element),
    [first, second],
  );
  for (const effect of effects) {
    assert.equal(effect.options.duration, 180);
    assert.equal(effect.options.fill, "forwards");
    assert.equal(effect.keyframes.at(-1).opacity, 0);
    assert.equal(effect.keyframes.at(-1).transform, "translateY(-3px)");
  }
  assert.equal(count("All"), "5");
  assert.equal(clear.disabled, true);
  const arriving = add("arrived while clearing", 5);
  clickClear();
  f.frame();
  assert.equal(list.scrollTop, 12);
  assert.equal(f.effects.length, effectsStart + 2);
  effects[0].finish();
  await waitForClear();
  assert.equal(first.isConnected, true);
  assert.equal(count("All"), "6");
  effects[1].finish();
  await waitForClear();
  assert.ok(effects.every((effect) => effect.cancelled));
  assert.ok(
    [first, second, offscreen, warning].every((item) => !item.isConnected),
  );
  assert.ok(error.isConnected && arriving.isConnected);
  assert.equal(count("All"), "2");
  assert.equal(clear.disabled, false);

  filter("all");
  const status = place($("setupNotice"), 21);
  status.classList.remove("hidden");
  notices.updateNotificationEmptyState();
  effectsStart = f.effects.length;
  clickClear();
  const statusExit = f.effects.find(
    (effect, index) => index >= effectsStart && effect.element === status,
  );
  assert.ok(statusExit);
  status.classList.add("hidden");
  notices.updateNotificationEmptyState();
  status.classList.remove("hidden");
  notices.updateNotificationEmptyState();
  assert.equal(statusExit.cancelled, true);
  f.effects.slice(effectsStart).forEach((effect) => effect.finish());
  await waitForClear();
  assert.equal(arriving.isConnected, false);
  assert.equal(status.classList.contains("notification-dismissed"), false);
  assert.equal(count("Warning"), "1");

  clickClear();
  const switching = f.effects.at(-1);
  assert.equal(switching.element, status);
  filter("error");
  assert.equal(switching.cancelled, true);
  assert.equal(count("All"), "1");
  assert.equal(error.classList.contains("notification-filtered"), false);
  filter("all");

  const closingRow = add("cleared when panel closes", 5);
  clickClear();
  const closing = f.effects.at(-1);
  assert.equal(closing.element, closingRow);
  panel.hidden = true;
  notices.updateNotificationEmptyState();
  assert.equal(closing.cancelled, true);
  assert.equal(closingRow.isConnected, false);
  panel.hidden = false;
  notices.updateNotificationEmptyState();

  const reduced = add("reduced motion", 5);
  reducedScroll = true;
  effectsStart = f.effects.length;
  clickClear();
  assert.equal(f.effects.length, effectsStart + 1);
  assert.equal(f.effects.at(-1).element, reduced);
  f.effects.at(-1).finish();
  await waitForClear();
  reducedScroll = false;
  assert.equal(reduced.isConnected, false);
  assert.equal(count("All"), "1");

  const disposingRow = add("controller disposed during clear", 5);
  clickClear();
  const disposing = f.effects.at(-1);
  assert.equal(disposing.element, disposingRow);
  notices.dispose();
  await waitForClear();
  assert.equal(disposing.cancelled, true);
  assert.equal(f.frames.size, 0);
  console.log(
    "Notification clear animation and interruption verified under both motion preferences without a browser.",
  );
}

verifyAnimatedClear()
  .then(verifyEmptyMotion)
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
