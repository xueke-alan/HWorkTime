"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const postcss = require("postcss");
const ts = require("typescript");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const rootPath = path.resolve(__dirname, "../../..");
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
function page(f, parent, id, position = "right", top = 0, height = 600) {
  const orders = {
    a: 10,
    b: 20,
    c: 30,
    overview: 10,
    cards: 10,
    import: 20,
    imports: 20,
    importDialog: 20,
    sourceDialog: 30,
    agenda: 40,
    history: 10,
    results: 20,
    records: 20,
    next: 30,
  };
  const element = new f.Node(
    "section",
    {
      id,
      "data-left-page": id,
      "data-sidebar-order": String(orders[id] ?? ""),
      "data-left-place": position,
      "aria-hidden": String(position !== "center"),
    },
    top,
    height,
  );
  element.inert = position !== "center";
  parent.append(element);
  return element;
}
async function finishEffects(f) {
  f.effects
    .filter((effect) => !effect.done)
    .forEach((effect) => effect.finish());
  await settle();
}
async function complete(f) {
  for (let round = 0; round < 12; round++) {
    f.frame();
    await finishEffects(f);
    if (!f.frames.size && f.effects.every((effect) => effect.done)) return;
  }
  assert.fail("The latest-target queue must terminate");
}
async function verifyOverviewTiming() {
  for (const count of [1, 4]) {
    const f = fixture();
    f.root.setAttribute("data-left-stage", "");
    const overview = page(f, f.root, "overview", "center");
    const imports = page(f, f.root, "import");
    const cards = Array.from({ length: count }, (_, index) =>
      f.row(overview, 40 + index * 45),
    );
    f.row(imports, 40);
    const motion = f.app.ui.createSidebarTransition({
      root: f.root,
      document: f.document,
      window: f.window,
    });
    const outgoing = motion.transition({ to: imports });
    f.frame();
    const leaving = f.effects.filter((effect) =>
      cards.includes(effect.element),
    );
    assert.equal(leaving.length, count);
    assert(
      leaving.every(
        (effect, index) =>
          effect.element === cards[index] &&
          effect.options.delay === index * 20 &&
          effect.options.duration === 180 &&
          effect.startTime === leaving[0].startTime,
      ),
    );
    await complete(f);
    assert((await outgoing).completed);
    const start = f.effects.length;
    const incoming = motion.transition({ to: overview });
    await complete(f);
    assert((await incoming).completed);
    const entering = f.effects
      .slice(start)
      .filter((effect) => cards.includes(effect.element));
    assert.equal(entering.length, count);
    assert(
      entering.every(
        (effect, index) =>
          effect.element === cards[index] &&
          effect.options.delay === index * 20 &&
          effect.startTime === entering[0].startTime &&
          effect.options.duration === 260 &&
          effect.keyframes[0].translate === "40px 0px",
      ),
    );
    motion.dispose();
  }
}
async function verifyCoordinator() {
  const f = fixture();
  const { timing } = f.app.ui.sidebarRowMotion;
  const { distance } = timing;
  f.root.setAttribute("data-left-stage", "");
  const busy = [],
    log = [];
  const motion = f.app.ui.createSidebarTransition({
    ...f,
    onBusy: (value) => busy.push(value),
  });
  const a = page(f, f.root, "a", "center"),
    b = page(f, f.root, "b"),
    c = page(f, f.root, "c");
  const old = [f.row(a, 0, 100), f.row(a, 300, 100)];
  for (let i = 0; i < 1000; i++) f.row(a, 1000 + i * 40);
  const incoming = [
    f.row(b, 0, 80),
    f.row(b, 140, 60),
    f.row(b, 310, 40),
    f.row(b, 380, 40),
  ];
  f.row(c, 120, 80);
  const draft = new f.Node("textarea", { id: "draft" });
  draft.value = "retained draft";
  draft.scrollTop = 20;
  incoming[0].append(draft);
  b.scrollTop = 35;
  const bounds = incoming.map((row) => ({ ...row.getBoundingClientRect() }));
  const first = motion.transition({
    to: b,
    prepare() {
      log.push("prepare-b");
    },
    commit() {
      log.push("commit-b");
    },
  });
  assert.deepEqual(log, ["prepare-b"]);
  assert(a.inert && b.inert);
  assert.equal(b.getAttribute("data-left-place"), "left");
  assert.equal(f.stats().cloned, 0);
  f.frame();
  assert.deepEqual(
    f.effects.map(({ element }) => element),
    old,
  );
  const exits = f.effects.slice();
  assert.deepEqual(
    exits.map((effect) => effect.options.delay),
    [0, timing.stagger],
  );
  for (const effect of exits) {
    assert.equal(effect.options.duration, timing.leave);
    assert.equal(effect.startTime, f.document.timeline.currentTime);
    assert.equal(effect.keyframes[1].translate, `${distance}px 0px`);
  }
  exits[0].finish();
  await settle();
  assert.equal(f.effects.length, old.length, "Entry waits for the final exit");
  f.document.timeline.currentTime += timing.leave + timing.stagger;
  await finishEffects(f);
  assert.equal(f.effects.length, 6, "Only visible real rows animate");
  assert.deepEqual(log, ["prepare-b", "commit-b"]);
  assert(f.stats().styleReads < 20);
  assert.equal(b.getAttribute("data-left-place"), "center");
  const enteringEffects = f.effects.slice(2);
  assert.equal(a.getAttribute("data-left-place"), "right");
  assert.deepEqual(
    enteringEffects.map((effect) => effect.options.delay),
    [0, 1, 2, 3].map((index) => index * timing.stagger),
  );
  for (const effect of enteringEffects) {
    assert.equal(effect.options.duration, timing.enter);
    assert.equal(effect.startTime, f.document.timeline.currentTime);
    assert.equal(effect.keyframes[0].translate, `${-distance}px 0px`);
    assert.equal(effect.keyframes[1].translate, "0px 0px");
  }
  let deferredValue = 0;
  motion.defer("data", () => {
    deferredValue = 1;
  });
  motion.defer("data", () => {
    deferredValue = 2;
  });
  assert.equal(deferredValue, 0);
  const skipped = motion.transition({
    to: c,
    prepare() {
      assert.fail("A superseded target must not prepare");
    },
  });
  const latest = motion.transition({
    to: a,
    prepare() {
      log.push("prepare-a");
    },
  });
  assert.equal((await skipped).completed, false);
  assert.equal((await first).completed, false);
  assert(enteringEffects.every((effect) => effect.cancelled));
  assert.equal(deferredValue, 2);
  assert(log.indexOf("commit-b") < log.indexOf("prepare-a"));
  assert.deepEqual(
    incoming.map((row) => ({ ...row.getBoundingClientRect() })),
    bounds,
  );
  assert.equal(draft.value, "retained draft");
  assert.equal(draft.scrollTop, 20);
  assert.equal(b.scrollTop, 35);
  assert.equal(f.document.getElementById("draft"), draft);
  f.frame();
  assert.equal(f.effects[6].keyframes[1].translate, `${-distance}px 0px`);
  await finishEffects(f);
  assert.equal(f.effects.at(-1).keyframes[0].translate, `${distance}px 0px`);
  await complete(f);
  assert.equal((await latest).completed, true);
  assert.equal(a.getAttribute("data-left-place"), "center");
  assert.equal(b.getAttribute("data-left-place"), "left");
  assert(!a.inert && b.inert);
  assert.equal(f.stats().cloned, 0);
  assert.equal(f.root.querySelector(".left-motion-layer"), null);
  assert.equal(f.frames.size + f.timers.size, 0);
  assert(busy.includes(true) && busy.at(-1) === false);
  motion.dispose();
}
async function verifyRecovery() {
  const f = fixture();
  f.root.setAttribute("data-left-stage", "");
  const a = page(f, f.root, "a", "center"),
    b = page(f, f.root, "b");
  const ar = f.row(a, 30, 80),
    br = f.row(b, 30, 100);
  br.style.opacity = "0.65";
  const motion = f.app.ui.createSidebarTransition(f);
  motion.transition({ to: b });
  f.frame();
  f.window.dispatchEvent({ type: "resize" });
  assert.equal(b.getAttribute("data-left-place"), "center");
  assert.equal(br.style.opacity, "0.65");
  assert.equal(br.style.translate, undefined);
  assert.equal(ar.style.opacity, undefined);
  assert.equal(f.frames.size + f.timers.size, 0);
  motion.transition({ to: a });
  f.frame();
  f.advance(2000);
  await settle();
  assert.equal(a.getAttribute("data-left-place"), "center");
  assert.equal(ar.style.translate, undefined);
  const native = f.app.ui.animationCompat.animateHeld;
  let calls = 0;
  f.app.ui.animationCompat.animateHeld = (...args) => {
    if (++calls === 2) throw Error("Partial native failure");
    return native(...args);
  };
  motion.transition({ to: b });
  f.frame();
  await finishEffects(f);
  assert(f.effects.at(-1).cancelled);
  assert(!b.inert && a.inert);
  f.app.ui.animationCompat.animateHeld = native;
  motion.transition({
    to: a,
    prepare() {
      throw Error("Preparation failed");
    },
  });
  assert.equal(b.getAttribute("data-left-place"), "center");
  assert(!b.inert);
  let ready;
  const pending = motion.transition({
    to: a,
    prepare: () =>
      new Promise((resolve) => {
        ready = resolve;
      }),
  });
  f.document.hidden = true;
  f.document.dispatchEvent({ type: "visibilitychange" });
  assert.equal(b.getAttribute("data-left-place"), "center");
  ready();
  await settle();
  await pending;
  assert.equal(a.getAttribute("data-left-place"), "center");
  assert.equal(f.frames.size, 0);
  f.document.hidden = false;
  motion.transition({ to: b });
  f.frame();
  motion.dispose();
  assert.equal(f.frames.size + f.timers.size, 0);
  assert(
    [
      ...f.document.listeners.values(),
      ...f.window.listeners.values(),
      ...f.root.listeners.values(),
    ].every((set) => !set.size),
  );
}
async function verifyMotionWorkBudget() {
  const f = fixture();
  f.root.setAttribute("data-left-stage", "");
  const a = page(f, f.root, "overview", "center"),
    b = page(f, f.root, "records"),
    c = page(f, f.root, "next");
  const old = f.row(a, 40, 40);
  old.style.setProperty("will-change", "contents");
  const port = new f.Node("div", { class: "import-parsed-list" }, 100, 240);
  port.style.overflowY = "auto";
  b.append(port);
  const records = [];
  for (let index = 0; index < 10000; index++)
    records.push(f.row(port, 100 + (index - 5000) * 40, 40));
  f.row(c, 60, 40);
  const motion = f.app.ui.createSidebarTransition(f);
  const before = f.stats().geometryReads;
  const preparation = Promise.withResolvers();
  motion.transition({ to: b, prepare: () => preparation.promise });
  let idle = false;
  const wait = motion.whenIdle().then(() => {
    idle = true;
  });
  f.frame();
  const writes = f.stats().styleWrites;
  await finishEffects(f);
  assert.equal(
    f.stats().styleWrites,
    writes,
    "Hold the exit while the target prepares",
  );
  assert(!f.effects[0].cancelled);
  assert.equal(f.effects.length, 1);
  assert.equal(b.getAttribute("data-left-place"), "left");
  assert.equal(old.style.getPropertyValue("will-change"), "translate, opacity");
  preparation.resolve();
  await settle();
  const measured = f.stats().geometryReads - before;
  assert(
    measured < 100,
    "10,000 records require only logarithmic search plus visible row boxes",
  );
  assert.equal(
    f.effects.length,
    7,
    "Only the outgoing row and six visible records animate",
  );
  assert.equal(f.effects[1].element, records[5000]);
  assert(!idle);
  motion.transition({ to: c });
  f.effects.forEach((effect) => effect.finish());
  await settle();
  assert(
    !idle,
    "Queued navigation must finish before background history work resumes",
  );
  assert.equal(old.style.getPropertyValue("will-change"), "contents");
  await complete(f);
  await wait;
  assert(idle);
  assert.equal(records[5000].style.getPropertyValue("will-change"), "");
  const late = f.row(c, 140, 40);
  const reveal = motion.revealRows([late]);
  assert(reveal);
  idle = false;
  const lateWait = motion.whenIdle().then(() => {
    idle = true;
  });
  await settle();
  assert(!idle);
  f.window.dispatchEvent({ type: "resize" });
  await lateWait;
  assert(
    idle,
    "Resize releases both native effects and waiting background work",
  );
  motion.transition({
    to: a,
    prepare: () => Promise.reject(Error("prepare failed")),
  });
  await motion.whenIdle();
  motion.dispose();
  await motion.whenIdle();
  assert.equal(f.frames.size + f.timers.size, 0);
  console.log(
    JSON.stringify({
      records: 10000,
      visibleRows: 6,
      geometryReads: measured,
      measured:
        "Node DOM-call count; excludes browser layout, painting and frame rate",
    }),
  );
}
async function verifyFailedHandoff() {
  const f = fixture();
  f.root.setAttribute("data-left-stage", "");
  const motion = f.app.ui.createSidebarTransition(f);
  const from = page(f, f.root, "from", "center");
  const to = page(f, f.root, "to");
  const old = f.row(from, 100, 60);
  f.row(to, 200, 40);
  const preparation = Promise.withResolvers();
  const transition = motion.transition({
    to,
    prepare: () => preparation.promise,
  });
  f.frame();
  await finishEffects(f);
  assert.equal(f.effects.length, 1);
  preparation.reject(Error("Target preparation failed"));
  assert.equal((await transition).completed, false);
  assert(f.effects[0].cancelled);
  assert(!from.inert);
  assert.equal(from.getAttribute("data-left-place"), "center");
  assert.equal(old.style.getPropertyValue("will-change"), "");
  assert.equal(f.frames.size + f.timers.size, 0);
  motion.dispose();
}

async function verifyLateRowEntry() {
  const f = fixture();
  const { distance, enter } = f.app.ui.sidebarRowMotion.timing;
  let displayHolds = 0;
  f.app.ui.holdImportRecords = () => {
    displayHolds++;
    return () => {
      displayHolds--;
    };
  };
  f.root.setAttribute("data-left-stage", "");
  const overview = page(f, f.root, "overview", "center");
  const history = page(f, f.root, "history");
  history.setAttribute("data-sidebar-order", "20");
  f.row(overview, 20, 80);
  const existing = f.row(history, 40, 60);
  const motion = f.app.ui.createSidebarTransition(f);
  motion.transition({ to: history });
  await complete(f);
  const late = f.row(history, 140, 60);
  const second = f.row(history, 230, 60);
  second.style.transition = "opacity 180ms ease-out";
  const offscreen = f.row(history, 1200, 60);
  const before = f.effects.length;
  const reveal = motion.revealRows([existing, late, second, offscreen]);
  assert(reveal);
  assert.equal(
    displayHolds,
    1,
    "Hydration cannot resize the real rows during their late entry",
  );
  const effects = f.effects.slice(before);
  assert.equal(
    effects.length,
    2,
    "Only late visible rows enter; existing page entrants do not replay",
  );
  assert.deepEqual(
    effects.map((effect) => effect.element),
    [late, second],
  );
  assert.equal(
    late.style.opacity,
    "0",
    "Prepare the concealed first pose synchronously, before new cards can flash",
  );
  assert.equal(effects[0].keyframes[0].translate, `${-distance}px 0px`);
  assert.equal(effects[0].options.duration, enter);
  assert.equal(effects[0].options.delay, 0);
  assert.equal(
    effects[1].options.delay,
    f.app.ui.sidebarRowMotion.timing.stagger,
  );
  assert.equal(effects[1].startTime, effects[0].startTime);
  assert.equal(
    second.style.transition,
    "none",
    "Native entry must not also start the card's CSS opacity transition",
  );
  assert.equal(motion.revealRows([late, second]), null);
  f.advance(enter + 150);
  assert.equal(
    effects[1].cancelled,
    false,
    "Late rows have time for their full stagger",
  );
  effects.forEach((effect) => effect.finish());
  await reveal.finished;
  assert.equal(displayHolds, 0);
  assert.equal(late.style.opacity, undefined);
  assert.equal(late.style.translate, undefined);
  assert.equal(second.style.transition, "opacity 180ms ease-out");
  assert(
    effects.every(
      (effect) =>
        effect.cancelPose.opacity === "1" &&
        effect.cancelPose.translate === "0px 0px",
    ),
  );
  const newest = f.row(history, 320, 60);
  const waiting = f.row(history, 390, 60);
  const interrupted = motion.revealRows([newest, waiting]);
  const [partialEntry, delayedEntry] = f.effects.slice(-2);
  const readStyle = f.context.getComputedStyle;
  f.context.getComputedStyle = (element) => {
    const style = readStyle(element);
    if (element === newest && !partialEntry.cancelled)
      return { ...style, opacity: "0.35", translate: "11px 0px" };
    if (element === waiting && !delayedEntry.cancelled)
      return { ...style, opacity: "0", translate: `${-distance}px 0px` };
    return style;
  };
  motion.transition({ to: overview });
  await interrupted.finished;
  assert.equal(
    newest.style.opacity,
    "0.35",
    "A partially visible skeleton keeps its opacity until the departure frame",
  );
  assert.equal(newest.style.translate, "11px 0px");
  assert.equal(
    waiting.style.opacity,
    "0",
    "Concealed skeletons stay concealed",
  );
  const beforeExit = f.effects.length;
  f.frame();
  const exiting = f.effects.slice(beforeExit);
  assert.equal(
    exiting.find((effect) => effect.element === newest).keyframes[0].opacity,
    "0.35",
  );
  assert.equal(
    exiting.find((effect) => effect.element === newest).keyframes[0].translate,
    "11px 0px",
  );
  assert.equal(
    exiting.find((effect) => effect.element === waiting).keyframes[0].opacity,
    "0",
  );
  await complete(f);
  assert.equal(newest.style.opacity, undefined);
  assert.equal(newest.style.translate, undefined);
  assert.equal(waiting.style.opacity, undefined);
  const hidden = f.row(history, 460, 60);
  assert.equal(
    motion.revealRows([hidden]),
    null,
    "A parked history page cannot consume its next reveal",
  );
  motion.transition({ to: history });
  await complete(f);
  const reverse = f.row(history, 530, 60);
  const reverseReveal = motion.revealRows([reverse]);
  assert.equal(
    f.effects.at(-1).keyframes[0].translate,
    `${-distance}px 0px`,
    "Late rows follow their page's last entry direction",
  );
  f.document.hidden = true;
  f.document.dispatchEvent({ type: "visibilitychange" });
  await reverseReveal.finished;
  motion.dispose();
  assert.equal(f.timers.size + f.frames.size, 0);
  assert.equal(displayHolds, 0);
}
async function verifyLateHistoryHandoff() {
  const f = fixture();
  f.root.setAttribute("data-left-stage", "");
  const overview = page(f, f.root, "overview", "center");
  const history = page(f, f.root, "history");
  history.setAttribute("data-sidebar-order", "20");
  f.row(overview, 20, 80);
  const first = f.row(history, 40, 60);
  const motion = f.app.ui.createSidebarTransition(f);

  motion.transition({ to: history });
  f.frame();
  await finishEffects(f);
  const entryEffects = f.effects.filter((effect) => !effect.done);
  const late = f.row(history, 130, 60);
  late.style.setProperty("visibility", "visible");
  assert.equal(motion.revealRows([first, late]), null);
  assert.equal(
    late.style.visibility,
    "hidden",
    "Hide rows mounted after entry measurement",
  );
  assert.equal(first.style.visibility, undefined);
  motion.transition({ to: overview });

  entryEffects.forEach((effect) => effect.finish());
  await settle();
  assert(!f.effects.some((effect) => effect.element === late));
  assert.equal(late.style.visibility, "visible");
  assert.equal(
    late.style.opacity,
    "0",
    "The queued exit inherits a concealed first frame",
  );
  f.frame();
  const lateExit = f.effects.findLast((effect) => effect.element === late);
  assert.equal(Number(lateExit.keyframes[0].opacity), 0);
  await complete(f);
  assert.equal(history.getAttribute("data-left-place"), "left");
  assert.equal(late.style.opacity, undefined);
  assert.equal(late.style.visibility, "visible");
  motion.dispose();
}
async function verifyNestedStages() {
  const f = fixture();
  f.root.setAttribute("data-left-stage", "");
  const imports = page(f, f.root, "imports", "center");
  const overview = page(f, f.root, "overview");
  f.row(overview, 40, 80);
  const nested = new f.Node("div", { "data-left-stage": "" }, 100, 300);
  imports.append(nested);
  const history = page(f, nested, "history", "center", 100, 300);
  const results = page(f, nested, "results", "right", 100, 300);
  const historyRow = f.row(history, 120, 60);
  const resultsRow = f.row(results, 120, 80);
  const motion = f.app.ui.createSidebarTransition(f);
  motion.transition({ scope: nested, to: results });
  f.frame();
  assert(f.effects.some((effect) => effect.element === historyRow));
  motion.transition({ scope: f.root, to: overview });
  let ignored;
  motion.defer("late-parse", () => {
    motion.transition({ scope: nested, to: history }).then((result) => {
      ignored = !result.completed;
    });
  });
  await finishEffects(f);
  const before = f.effects.length;
  f.effects.forEach((effect) => effect.finish());
  await settle();
  assert(
    ignored,
    "A queued parent exit wins over an older deferred inner refresh",
  );
  f.frame();
  assert(
    f.effects.slice(before).some((effect) => effect.element === historyRow),
  );
  assert(
    !f.effects.slice(before).some((effect) => effect.element === resultsRow),
    "Parent navigation uses the last committed child page",
  );
  await complete(f);
  assert.equal(overview.getAttribute("data-left-place"), "center");
  assert.equal(imports.getAttribute("data-left-place"), "left");
  const entering = motion.transition({ to: imports });
  f.frame();
  await finishEffects(f);
  const parentEntry = f.effects.at(-1);
  assert.equal(parentEntry.element, historyRow);
  const droppedChild = motion.transition({
    scope: nested,
    to: results,
    prepare() {
      assert.fail("Superseded child prepared");
    },
  });
  const latestChild = motion.transition({ scope: nested, to: history });
  assert.equal((await droppedChild).completed, false);
  assert.equal(parentEntry.cancelled, false);
  await complete(f);
  assert.equal((await entering).completed, true);
  assert.equal((await latestChild).completed, true);
  motion.dispose();
}
async function verifyParkedSiblingRepair() {
  const f = fixture();
  f.root.setAttribute("data-left-stage", "");
  const a = page(f, f.root, "overview", "center");
  const b = page(f, f.root, "import");
  const orphan = page(f, f.root, "stale-page", "center");
  const childStage = new f.Node("div", { "data-left-stage": "" }, 0, 600);
  orphan.append(childStage);
  const history = page(f, childStage, "history", "center");
  const stale = f.row(history, 500, 60);
  stale.style.visibility = "visible";
  f.row(a, 30, 80);
  f.row(b, 80, 100);
  const motion = f.app.ui.createSidebarTransition(f);
  motion.transition({ to: b });
  assert.notEqual(
    orphan.getAttribute("data-left-place"),
    "center",
    "Preparation reconciles an unowned third page before drawing",
  );
  assert.equal(orphan.getAttribute("aria-hidden"), "true");
  assert(orphan.inert);
  f.frame();
  assert(!f.effects.some((effect) => effect.element === stale));
  // Model an obsolete visibility update while the current pair is running.
  orphan.setAttribute("data-left-place", "center");
  motion.finish();
  assert.notEqual(
    orphan.getAttribute("data-left-place"),
    "center",
    "Completion parks every non-target sibling, including stale updates",
  );
  assert.equal(
    history.getAttribute("data-left-place"),
    "center",
    "An inactive parent's nested selection remains cached",
  );
  for (const target of [a, b, a, b, a]) {
    motion.transition({ to: target });
    await complete(f);
    assert.equal(
      [a, b, orphan].filter(
        (peer) => peer.getAttribute("data-left-place") === "center",
      ).length,
      1,
    );
  }
  motion.dispose();
}
async function verifyPanels() {
  const f = fixture();
  const { distance } = f.app.ui.sidebarRowMotion.timing;
  const node = (parent, tag, id, className = "", top = 0, height = 40) => {
    const n = new f.Node(tag, { id, class: className }, top, height);
    parent.append(n);
    return n;
  };
  const background = node(new f.Node("html"), "body", "background");
  background.append(f.workspace);
  const workMain = node(f.workspace, "section", "workMain", "work-main panel");
  workMain.append(f.root);
  const header = node(f.root, "header", "oaHeader", "oa-entry sidebar-actions");
  const open = node(header, "button", "importOpen");
  const stage = node(f.root, "div", "leftStage", "left-page-viewport", 50, 450);
  stage.setAttribute("data-left-stage", "");
  const cards = page(f, stage, "cards", "center", 50, 450);
  f.row(cards, 60);
  f.row(cards, 140);
  const host = node(stage, "div", "oaHost", "sidebar-oa-workspace", 50, 450);
  const imports = page(f, host, "importDialog", "right", 50, 450);
  imports.tagName = "DIALOG";
  const input = node(imports, "textarea", "pasteText", "", 60, 90);
  input.value = "retained draft";
  input.setAttribute("data-left-motion-row", "");
  f.row(imports, 180);
  const source = page(f, host, "sourceDialog", "right", 50, 450);
  source.tagName = "DIALOG";
  const sourceHeader = node(
    source,
    "div",
    "sourceHeader",
    "dialog-head",
    60,
    30,
  );
  const sourceTitle = node(sourceHeader, "h2", "sourceTitle", "", 60, 30);
  sourceTitle.setAttribute("tabindex", "-1");
  const raw = node(source, "textarea", "importDetailRawText", "", 60, 140);
  raw.setAttribute("data-left-motion-row", "");
  const editor = node(f.workspace, "aside", "editor", "editor");
  const settings = node(editor, "section", "settingsPane");
  settings.hidden = true;
  const settingsButton = node(workMain, "button", "pageSettingsOpen");
  const outside = node(editor, "button", "editorAction");
  const tabs = node(settings, "div", "settingsTabs", "settings-tabs");
  const tab = node(tabs, "button", "settingsWorkTab");
  tab.setAttribute("data-settings-command", "work");
  tab.setAttribute("aria-controls", "workSettingsPane");
  node(settings, "section", "workSettingsPane");
  node(settings, "section", "personalSettingsPane");
  const more = node(tabs, "button", "settingsPageTab");
  more.setAttribute("data-settings-command", "");
  more.setAttribute("aria-controls", "pageDisplaySettingsPane");
  const moreSettings = node(settings, "section", "pageDisplaySettingsPane");
  const generalSettings = node(moreSettings, "section", "moreGeneralSettings");
  const petSettings = node(moreSettings, "section", "morePetSettings");
  const onlineSettings = node(moreSettings, "section", "moreOnlineSettings");
  onlineSettings.setAttribute("data-more-settings-page", "online");
  generalSettings.setAttribute("data-more-settings-page", "general");
  petSettings.setAttribute("data-more-settings-page", "pets");
  petSettings.hidden = true;
  onlineSettings.hidden = true;
  let notifyEditorChange;
  f.window.MutationObserver = class {
    constructor(callback) {
      notifyEditorChange = callback;
    }
    observe(element, options) {
      assert.equal(element, editor);
      assert.deepEqual(Array.from(options.attributeFilter), ["class"]);
    }
    disconnect() {
      notifyEditorChange = null;
    }
  };
  f.app.ui.motion.setToggleIcon = (button, active, icon) => {
    assert.equal(button, settingsButton);
    button.setAttribute("data-test-icon", active ? "#icon-close" : icon);
  };
  let applicationCloses = 0;
  f.app.ui.overtimeApplication = {
    close() {
      applicationCloses++;
      editor.classList.remove("is-overtime-application-open");
      notifyEditorChange();
    },
  };
  f.run("assets/js/ui/sidebar-panels.js");
  let pendingBatch = false;
  const panels = f.app.ui.createSidebarPanels({
    ...f,
    leaveBatch() {},
    cancelPendingBatch() {
      pendingBatch = false;
    },
  });
  editor.classList.add("is-overtime-application-open");
  notifyEditorChange();
  assert.equal(
    settingsButton.getAttribute("aria-controls"),
    "overtimeApplication",
  );
  assert.equal(settingsButton.getAttribute("aria-label"), "overtime.close");
  assert.equal(settingsButton.getAttribute("aria-pressed"), "true");
  assert.equal(settingsButton.getAttribute("data-test-icon"), "#icon-close");
  settingsButton.dispatchEvent({ type: "click" });
  assert.equal(applicationCloses, 1);
  assert.equal(settings.hidden, true);
  assert.equal(settingsButton.getAttribute("aria-controls"), "settingsPane");
  assert.equal(settingsButton.getAttribute("aria-pressed"), "false");
  assert.equal(settingsButton.getAttribute("data-test-icon"), "#icon-settings");
  delete f.app.ui.overtimeApplication;

  let miniMode = false;
  const titles = ["Vocabulary"];
  f.app.ui.motion.syncEditorTitle = () => {
    titles.push(
      editor.classList.contains("is-page-settings-open") && !settings.hidden
        ? "Settings"
        : !miniMode
          ? "Vocabulary"
          : "Date",
    );
  };
  let vocabularyCollapses = 0;
  f.app.ui.sidebarApps = {
    get visiblePanel() {
      return !miniMode;
    },
    collapseForSettings() {
      assert.equal(settings.hidden, true);
      if (miniMode) return false;
      vocabularyCollapses++;
      miniMode = true;
      return true;
    },
  };
  let openWhenReady;
  let settingsStyle = Promise.withResolvers();
  const importStyle = Promise.withResolvers();
  let styleRequests = 0;
  f.app.services = {
    ...f.app.services,
    assets: {
      style(file, options) {
        if (file === "assets/css/import-panels.css") return importStyle.promise;
        assert.equal(file, "assets/css/settings-pane.css");
        assert.equal(options.fetchPriority, "high");
        styleRequests++;
        return settingsStyle.promise;
      },
    },
  };
  f.app.ui.secondaryControllers = {
    cancelSettings() {
      if (!openWhenReady) return false;
      openWhenReady = undefined;
      return true;
    },
    deferSettings(run) {
      openWhenReady = run;
      return true;
    },
  };
  pendingBatch = true;
  settingsButton.dispatchEvent({ type: "click" });
  assert.equal(
    pendingBatch,
    false,
    "Settings cancel batch entry before loading",
  );
  assert.equal(settings.hidden, true);
  assert.equal(!miniMode, true);
  assert.equal(styleRequests, 0);
  settingsButton.dispatchEvent({ type: "click" });
  assert.equal(openWhenReady, undefined);
  assert.equal(settings.hidden, true);
  settingsButton.dispatchEvent({ type: "click" });
  delete f.app.ui.secondaryControllers;
  openWhenReady();
  assert.equal(settings.hidden, true, "Settings wait for their stylesheet");
  settingsStyle.reject(Error("Offline stylesheet unavailable"));
  await new Promise(setImmediate);
  assert.equal(settings.hidden, true);
  assert.equal(!miniMode, true, "Failure preserves the outgoing panel");
  settingsStyle = Promise.withResolvers();
  settingsButton.dispatchEvent({ type: "click" });
  settingsStyle.resolve();
  await new Promise(setImmediate);
  assert.equal(styleRequests, 2, "The next open retries the stylesheet");
  assert.equal(!miniMode, false);
  assert.deepEqual(titles, ["Vocabulary", "Settings"]);
  settingsButton.dispatchEvent({ type: "click" });
  assert.equal(settings.hidden, true);
  assert.equal(miniMode, true);
  assert.equal(!miniMode, false);
  assert.equal(f.document.activeElement, settingsButton);

  miniMode = false;
  settingsButton.dispatchEvent({ type: "click" });
  f.document.dispatchEvent({ type: "keydown", key: "Escape" });
  assert.equal(settings.hidden, true);
  assert.equal(miniMode, true);
  assert.equal(!miniMode, false);

  settingsButton.dispatchEvent({ type: "click" });
  panels.closeSettings({ animate: false });
  assert.equal(
    miniMode,
    true,
    "Navigation can leave vocabulary in its mini panel",
  );
  const titleCount = titles.length;
  settingsButton.dispatchEvent({ type: "click" });
  settingsButton.dispatchEvent({ type: "click" });
  assert.equal(
    titles.length,
    titleCount,
    "Keep the mini mode when settings opened from it",
  );
  assert.equal(vocabularyCollapses, 2);
  assert.equal(styleRequests, 2, "Reopening uses the loaded stylesheet");
  delete f.app.ui.sidebarApps;

  let readerSidebar = false;
  let miniActivations = 0;
  let activeTool = "tools";
  const collapse = Promise.withResolvers();
  f.app.ui.dateInfo = { isActive: (id) => id === activeTool };
  f.app.ui.loadFeature = async (feature, { validate }) => {
    assert.equal(feature, "reader");
    assert.equal(validate(), true);
  };
  function readerSettingsCollapse() {
    assert.equal(settings.hidden, true);
    miniActivations++;
    return collapse.promise.then(() => {
      readerSidebar = false;
    });
  }
  f.app.ui.createReaderWorkspace = () => ({
    open() {
      activeTool = "reader";
      readerSidebar = true;
    },
    get isSidebar() {
      return readerSidebar;
    },
    get isMini() {
      return activeTool === "reader" && !readerSidebar;
    },
    expandSidebar({ fadeBackground }) {
      assert.equal(fadeBackground, false);
      readerSidebar = true;
    },
  });
  f.app.ui.sidebarApps = {
    get visiblePanel() {
      return readerSidebar;
    },
    collapseForSettings() {
      if (!readerSidebar) return false;
      void readerSettingsCollapse();
      return true;
    },
  };
  f.context.location = { hash: "#dev" };
  f.run("assets/js/reader.js");
  assert.equal(f.app.ui.reader.isSidebar, false);
  await f.app.ui.reader.open();
  assert.equal(f.app.ui.reader.isSidebar, true);
  let settingsTransition;
  f.app.ui.rightSidebarMotion = {
    run(_page, commit) {
      return (settingsTransition = Promise.resolve(commit()));
    },
  };
  const readerTitles = [];
  f.app.ui.motion.syncEditorTitle = () => {
    readerTitles.push(
      !settings.hidden ? "Settings" : readerSidebar ? "Reader" : "Date",
    );
  };
  settingsButton.dispatchEvent({ type: "click" });
  assert.equal(
    settings.hidden,
    false,
    "Settings opens while the reader is still collapsing",
  );
  assert.equal(miniActivations, 1);
  assert.equal(f.app.ui.reader.isSidebar, true);
  collapse.resolve();
  await settingsTransition;
  assert.equal(f.app.ui.reader.isMini, true);
  assert.equal(settings.hidden, false);
  settingsButton.dispatchEvent({ type: "click" });
  await settingsTransition;
  assert.equal(f.app.ui.reader.isMini, true);
  assert.equal(settings.hidden, true);
  assert.equal(
    miniActivations,
    1,
    "Closing settings keeps the same mini reader",
  );
  assert.deepEqual(readerTitles, ["Settings"]);
  f.app.ui.reader.expandSidebar({ fadeBackground: false });
  assert.equal(f.app.ui.reader.isSidebar, true);
  activeTool = "tools";
  await f.app.ui.reader.open();
  assert.equal(f.app.ui.reader.isSidebar, true);
  settingsButton.dispatchEvent({ type: "click" });
  await settingsTransition;
  f.document.dispatchEvent({ type: "keydown", key: "Escape" });
  await settingsTransition;
  assert.equal(settings.hidden, true);
  assert.equal(f.app.ui.reader.isMini, true);
  assert.equal(miniActivations, 2);
  delete f.app.ui.dateInfo;
  delete f.app.ui.reader;
  delete f.app.ui.sidebarApps;

  const settingsPages = [];
  let settingsTarget;
  f.app.ui.rightSidebarMotion = {
    get target() {
      return settingsTarget;
    },
    run(page, commit) {
      settingsPages.push(page);
      commit();
      return Promise.resolve(true);
    },
  };
  settingsButton.dispatchEvent({ type: "click" });
  await f.app.ui.selectSettingsTab(more.id);
  assert.equal(settingsPages.at(-1), generalSettings.id);
  assert.equal(generalSettings.hidden, false);
  assert.equal(onlineSettings.hidden, true);
  await f.app.ui.selectPageSettingsTab("online");
  assert.equal(settingsPages.at(-1), onlineSettings.id);
  assert.equal(onlineSettings.hidden, false);
  assert.equal(generalSettings.hidden, true);
  await f.app.ui.selectPageSettingsTab("general");
  assert.equal(settingsPages.at(-1), generalSettings.id);
  assert.equal(
    moreSettings.getAttribute("data-active-more-settings-page"),
    "general",
  );
  assert.equal(generalSettings.hidden, false);
  assert.equal(onlineSettings.hidden, true);
  assert.equal(petSettings.hidden, true);
  await f.app.ui.selectPageSettingsTab("pets");
  assert.equal(settingsPages.at(-1), petSettings.id);
  assert.equal(petSettings.hidden, false);
  assert.equal(generalSettings.hidden, true);
  settingsTarget = "settings-closed";
  await f.app.ui.selectPageSettingsTab("general");
  assert.equal(settingsPages.at(-1), petSettings.id);
  settingsTarget = undefined;
  await f.app.ui.selectPageSettingsTab("general");
  assert.equal(settingsPages.at(-1), generalSettings.id);
  await f.app.ui.selectSettingsTab(tab.id);
  assert.equal(moreSettings.hidden, true);
  await f.app.ui.selectPageSettingsTab("online");
  assert.equal(moreSettings.hidden, true);
  let managed = false;
  await f.app.ui.openPageSettingsTab("pets", () => {
    assert.equal(moreSettings.hidden, false);
    assert.equal(petSettings.hidden, false);
    managed = true;
  });
  assert(managed);
  settingsButton.dispatchEvent({ type: "click" });
  settingsButton.dispatchEvent({ type: "click" });
  assert.equal(
    settingsPages.at(-1),
    petSettings.id,
    "Opening settings remembers the selected subtab",
  );
  settingsButton.dispatchEvent({ type: "click" });
  delete f.app.ui.rightSidebarMotion;

  const hiddenPages = [];
  const onHidden = () =>
    hiddenPages.push(imports.getAttribute("data-left-place"));
  imports.addEventListener("sidebar-hide", onHidden);
  open.focus();
  panels.open("importDialog");
  assert(
    !imports.open,
    "Keep the import dialog hidden while its stylesheet loads",
  );
  importStyle.resolve();
  await new Promise(setImmediate);
  f.frame();
  assert.equal(
    f.app.ui.workspaceViews.oaActions.back,
    "copy.13e491d46e",
    "The header starts in the same frame as the overview exit",
  );
  assert(
    imports.open,
    "The hidden real dialog prepares without replacing the old page",
  );
  assert.equal(cards.getAttribute("data-left-place"), "center");
  assert.equal(
    f.document.activeElement,
    open,
    "Focus waits until entry completes",
  );
  await complete(f);
  assert.equal(f.document.activeElement, input);
  assert.equal(imports.getAttribute("data-left-place"), "center");
  let sourceEntries = 0;
  source.addEventListener("sidebar-entered", () => {
    assert(source.open && !source.inert);
    assert.equal(source.getAttribute("data-left-place"), "center");
    sourceEntries++;
  });
  panels.open("sourceDialog");
  f.frame();
  assert.equal(sourceEntries, 0, "The detail waits for its rows to enter");
  assert.equal(
    hiddenPages.length,
    0,
    "Card data cannot be cleared while the real history rows are still leaving",
  );
  assert.equal(
    f.app.ui.workspaceViews.oaActions.back,
    "copy.e1fa5c7224",
    "Nested header state starts with nested navigation",
  );
  await complete(f);
  assert(imports.open && source.open);
  assert.equal(sourceEntries, 1);
  assert.equal(
    f.document.activeElement?.id,
    sourceTitle.id,
    "Detail entry focuses its title, not the long raw textarea",
  );
  assert.deepEqual(
    hiddenPages,
    ["right"],
    "The history owner releases cached data only after its page is parked",
  );
  source.close();
  f.frame();
  assert.equal(
    f.app.ui.workspaceViews.oaActions.back,
    "copy.13e491d46e",
    "Returning updates the header before the outgoing dialog closes",
  );
  assert(
    source.open,
    "Native closure is deferred until the live departing content is finished",
  );
  await complete(f);
  f.closeEvents();
  assert(!source.open && imports.open);
  assert.equal(input.value, "retained draft");
  assert.equal(f.document.activeElement, input);
  panels.open("sourceDialog");
  f.frame();
  open.dispatchEvent({ type: "click" });
  assert(
    !f.effects.at(-1).cancelled,
    "The return takes over on the next microtask",
  );
  await complete(f);
  f.closeEvents();
  assert.equal(imports.getAttribute("data-left-place"), "center");
  assert.equal(sourceEntries, 1, "Skip entry effects when a return is queued");
  f.document.dispatchEvent({ type: "keydown", key: "Escape" });
  f.frame();
  assert.equal(
    f.app.ui.workspaceViews.oaActions.back,
    "",
    "The split OA button returns while rows are still leaving",
  );
  await complete(f);
  f.closeEvents();
  assert.equal(cards.getAttribute("data-left-place"), "center");
  assert.equal(f.document.activeElement, open);

  const click = (target, init = {}) => {
    const event = {
      type: "click",
      target,
      ...init,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        event.defaultPrevented = true;
      },
      stopImmediatePropagation() {
        event.propagationStopped = true;
      },
    };
    f.document.dispatchEvent(event);
    return event;
  };
  let focused = true;
  f.document.hasFocus = () => focused;
  const setWindowFocus = (value, timeStamp) => {
    focused = value;
    f.window.dispatchEvent({ type: value ? "focus" : "blur", timeStamp });
  };
  const pointerDown = (target, timeStamp) =>
    f.document.dispatchEvent({
      type: "pointerdown",
      target,
      timeStamp,
      pointerId: 1,
      isPrimary: true,
      button: 0,
    });
  const pointerClick = (target) => click(target, { detail: 1, pointerId: 1 });
  panels.open("importDialog", { motionDuration: 0 });
  assert.equal(f.frames.size, 0);
  click(input);
  assert.equal(imports.getAttribute("data-left-place"), "center");
  const deletePanel = node(imports, "div", "deleteImportDialog");
  const deleteConfirm = node(deletePanel, "button", "confirmDeleteImport");
  const records = f.app.ui.importRecords;
  records.historyMode = true;
  records.historyAction = { kind: "delete" };
  records.cancelHistoryAction = () => {
    records.historyAction = null;
  };
  assert(!click(deleteConfirm).defaultPrevented);
  assert(records.historyAction, "A click inside the modal keeps it open");
  for (const target of [background, f.workspace]) {
    assert(!pointerClick(target).defaultPrevented);
    assert(records.historyAction, "Only a panel click can dismiss the modal");
  }
  setWindowFocus(false, 10);
  pointerDown(outside, 11);
  setWindowFocus(true, 12);
  assert(!pointerClick(outside).defaultPrevented);
  assert(records.historyAction, "The window activation keeps the modal open");
  pointerDown(outside, 13);
  const dismissal = pointerClick(outside);
  assert(dismissal.defaultPrevented && dismissal.propagationStopped);
  assert.equal(records.historyAction, null);
  await complete(f);
  assert(imports.open, "The first outside click only dismisses the modal");
  pointerClick(background);
  pointerClick(f.workspace);
  assert.equal(imports.getAttribute("data-left-place"), "center");
  outside.focus();
  const exit = click(outside);
  assert(!exit.defaultPrevented && !exit.propagationStopped);
  await complete(f);
  f.closeEvents();
  assert(!imports.open);
  assert.equal(cards.getAttribute("data-left-place"), "center");
  assert.equal(f.document.activeElement, outside);

  const sourceOpen = node(editor, "button", "sourceOpen");
  const sourceIcon = node(sourceOpen, "svg");
  assert(!click(sourceIcon).propagationStopped);
  panels.open("importDialog", { motionDuration: 0 });
  panels.open("sourceDialog", { motionDuration: 0 });
  click(raw);
  assert.equal(source.getAttribute("data-left-place"), "center");
  setWindowFocus(false, 20);
  setWindowFocus(true, 22);
  pointerDown(sourceIcon, 21);
  assert(!pointerClick(sourceIcon).propagationStopped);
  assert.equal(source.getAttribute("data-left-place"), "center");
  pointerDown(sourceIcon, 23);
  const entriesBeforeRepeat = sourceEntries;
  const repeat = pointerClick(sourceIcon);
  assert(!repeat.defaultPrevented && !repeat.propagationStopped);
  panels.open("sourceDialog");
  await complete(f);
  assert(source.open && imports.open);
  assert.equal(source.getAttribute("data-left-place"), "center");
  assert.equal(
    sourceEntries,
    entriesBeforeRepeat,
    "Keep the current detail page",
  );
  assert.equal(input.value, "retained draft");
  const keyboardRepeat = click(sourceOpen);
  assert(
    !keyboardRepeat.defaultPrevented && !keyboardRepeat.propagationStopped,
  );
  click(outside);
  await complete(f);
  f.closeEvents();
  assert(!source.open && !imports.open);
  assert.equal(cards.getAttribute("data-left-place"), "center");

  panels.open("sourceDialog");
  setWindowFocus(false, 30);
  setWindowFocus(true, 31);
  settingsButton.focus();
  pointerDown(settingsButton, 32);
  pointerClick(settingsButton);
  await complete(f);
  f.closeEvents();
  assert(!source.open);
  assert.equal(cards.getAttribute("data-left-place"), "center");
  assert.equal(f.document.activeElement, settingsButton);
  panels.open("importDialog", { motionDuration: 0 });
  setWindowFocus(false, 40);
  pointerDown(background, 41);
  setWindowFocus(true, 42);
  pointerClick(background);
  pointerDown(outside, 43);
  pointerClick(outside);
  await complete(f);
  f.closeEvents();
  assert(!imports.open, "A background activation uses up the skipped click");
  await verifyNavigationExits(f, panels);
  await verifyAgendaSidebar(f, {
    panels,
    stage,
    header,
    cards,
    imports,
    source,
  });

  panels.open("importDialog");
  f.frame();
  await finishEffects(f);
  const initialEntry = f.effects.findLast((effect) => effect.element === input);
  assert.equal(initialEntry.keyframes[0].translate, `${-distance}px 0px`);
  await complete(f);

  open.dispatchEvent({ type: "click" });
  f.frame();
  const returnTrack = f.effects.findLast((effect) => effect.element === input);
  const getStyle = f.context.getComputedStyle;
  f.context.getComputedStyle = (element) =>
    element === input && !returnTrack.cancelled
      ? { ...getStyle(element), opacity: "0.4", translate: "-18px 0px" }
      : getStyle(element);
  const parsed = [];
  for (let index = 0; index < 250; index++) {
    panels.open("importDialog", {
      beforeOpen() {
        assert(imports.open, "A reversed exit keeps the live dialog open");
        parsed.push(index);
      },
    });
    if (index < 249) open.dispatchEvent({ type: "click" });
  }
  panels.open("importDialog", {
    beforeOpen() {
      assert.fail("A duplicate request for the queued import must not parse");
    },
  });
  assert.deepEqual(parsed, [], "Queued requests do no parse work");
  assert.equal(
    f.frames.size,
    0,
    "Only the latest request starts on the microtask",
  );
  assert.equal(returnTrack.cancelled, false);
  const beforeReopen = f.effects.length;
  await complete(f);
  f.closeEvents();
  assert.deepEqual(parsed, [249], "Only the last queued import prepares text");
  const queuedEntry = f.effects
    .slice(beforeReopen)
    .find((effect) => effect.element === input);
  assert(
    f.effects.slice(beforeReopen).every((effect) => effect.options.delay === 0),
  );
  assert.deepEqual(
    structuredClone(queuedEntry.keyframes),
    [
      { opacity: "0.4", translate: "-18px 0px" },
      { opacity: "1", translate: "0px 0px" },
    ],
    "A reopened dialog returns from the current painted pose",
  );
  f.context.getComputedStyle = getStyle;
  panels.open("importDialog", {
    beforeOpen() {
      assert(
        imports.open,
        "An explicit refresh of the active dialog can parse",
      );
      parsed.push("refresh");
    },
  });
  assert.deepEqual(parsed, [249, "refresh"]);

  imports.removeEventListener("sidebar-hide", onHidden);
  panels.dispose();
  assert(!Object.hasOwn(imports, "close") && !Object.hasOwn(source, "close"));
  assert.equal(f.app.ui.sidebarTransition, undefined);
  assert.equal(f.app.ui.revealSidebarRows, undefined);
  assert.equal(f.document.listeners.get("pointerdown").size, 0);
  assert.equal(f.document.listeners.get("pointercancel").size, 0);
  assert.equal(f.window.listeners.get("focus").size, 0);
}
async function verifyHeldAdapter() {
  const f = fixture(),
    app = { ui: {} },
    native = [];
  let adapter = fs.readFileSync(
    path.join(rootPath, "assets/js/animation-compat.js"),
    "utf8",
  );
  if (process.argv.includes("--published")) {
    const bundle = fs.readFileSync(
      path.join(rootPath, "_site/assets/js/ui/date-runtime.min.js"),
      "utf8",
    );
    let wrapper;
    function visit(node, parents = []) {
      if (!node || typeof node !== "object" || wrapper) return;
      if (
        node.type === "AssignmentExpression" &&
        node.left?.property?.name === "animationCompat"
      )
        wrapper = parents.findLast(
          (parent) =>
            parent.type === "CallExpression" &&
            ["FunctionExpression", "ArrowFunctionExpression"].includes(
              parent.callee.type,
            ),
        );
      for (const child of Object.values(node)) {
        if (Array.isArray(child))
          child.forEach((value) => visit(value, [...parents, node]));
        else if (child && typeof child === "object")
          visit(child, [...parents, node]);
      }
    }
    visit(acorn.parse(bundle, { ecmaVersion: "latest" }));
    assert(
      wrapper,
      "Published native animation adapter must retain its closure",
    );
    adapter = bundle.slice(wrapper.start, wrapper.end) + ";";
  }
  vm.runInNewContext(adapter, {
    WorkTimeApp: app,
    EventTarget,
    setTimeout: f.window.setTimeout,
    clearTimeout: f.window.clearTimeout,
  });
  const element = {
    style: {},
    animate() {
      let resolve;
      const n = {
        cancelled: 0,
        finished: new Promise((done) => {
          resolve = done;
        }),
        finish() {
          resolve();
        },
        cancel() {
          this.cancelled++;
          this.pose = { ...element.style };
          resolve();
        },
      };
      native.push(n);
      return n;
    },
  };
  const held = app.ui.animationCompat.animateHeld(
    element,
    [{ opacity: 0 }, { opacity: 1 }],
    { duration: 360 },
  );
  native[0].finish();
  await held.finished;
  assert.equal(
    native[0].cancelled,
    0,
    "Native completion retains the last painted frame",
  );
  element.style.opacity = "1";
  element.style.translate = "0px 0px";
  held.cancel();
  held.cancel();
  assert.equal(native[0].cancelled, 1);
  assert.equal(native[0].pose.opacity, "1");
  const ordinary = app.ui.animationCompat.animate(element, [], {
    duration: 100,
  });
  native[1].finish();
  await ordinary.finished;
  assert.equal(
    native[1].cancelled,
    1,
    "Other animations keep the existing automatic release behavior",
  );
  const fallback = app.ui.animationCompat.animateHeld({}, [], {
    duration: 100,
  });
  await fallback.finished;
  fallback.cancel();
  assert.equal(f.timers.size, 0);
}
function verifyDisplayFreeze() {
  const module = { exports: {} };
  let read,
    notifications = 0;
  const code = ts.transpileModule(
    fs.readFileSync(path.join(rootPath, "src/controller-state.ts"), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require() {
      return {
        useSyncExternalStore(subscribe, get) {
          read = get;
          subscribe(() => {
            notifications++;
          });
          return get();
        },
      };
    },
  });
  const store = module.exports.controllerState({ value: 0 });
  const original = store.useSnapshot();
  const first = store.hold(),
    second = store.hold();
  store.state.value = 1;
  store.state.value = 2;
  assert.equal(store.state.value, 2, "Business data can keep updating");
  assert.equal(
    read(),
    original,
    "Even a parent re-render reads the frozen display snapshot",
  );
  assert.equal(notifications, 0);
  first();
  assert.equal(read(), original);
  second();
  second();
  assert.equal(read().value, 2);
  assert.equal(
    notifications,
    1,
    "Release applies only the latest display state once",
  );
}
function verifyScrollCSS() {
  const source = ["summary-sidebar.css", "import-panels.css"]
    .map((file) =>
      fs.readFileSync(path.join(rootPath, "src/styles", file), "utf8"),
    )
    .join("\n");
  const css = postcss.parse(source);
  const selectorKey = (value) => value.replace(/\s|["']/g, "");
  const declarations = (selector, tree = css) => {
    const result = {};
    tree.walkRules((rule) => {
      if (rule.selectors.some((s) => selectorKey(s) === selectorKey(selector)))
        rule.walkDecls((decl) => {
          result[decl.prop] = decl.value;
        });
    });
    return result;
  };
  const pane = declarations("body .summary-sidebar [data-left-page]");
  assert.equal(pane.width, "100%");
  assert.equal(pane.height, "100%");
  assert.equal(pane.inset, "0");
  const native = declarations(
    "body .summary-sidebar :is(#importDialog, #sourceDialog).sidebar-oa-pane[data-left-page]",
  );
  assert.equal(
    native.position,
    "absolute",
    "The stronger native [open] rule cannot change page positioning",
  );
  assert.equal(native.height, "100%");
  assert.equal(native.width, "100%");
  assert.equal(native.inset, "0");
  assert.equal(native.overflow, "hidden");
  assert.equal(
    declarations('body .summary-sidebar [data-left-place="right"]').opacity,
    "0",
    "Nested explicit visibility cannot reveal an inactive ancestor's card subtree",
  );
  assert.equal(
    declarations('body .summary-sidebar [data-left-place="left"]').opacity,
    "0",
  );
  assert.equal(
    declarations('body .summary-sidebar [data-left-place="center"]').opacity,
    "1",
  );
  assert.equal(declarations(".left-page-viewport").overflow, "clip");
  assert.equal(
    declarations("body .summary-sidebar #cards")["overflow-x"],
    "hidden",
  );
  const list = declarations(
    "body .summary-sidebar #sourceDialog.import-detail-view #sourceBody > .import-parsed-list",
  );
  assert.equal(list["overflow-x"], "hidden");
  assert.equal(list["overflow-y"], "auto");
  assert.equal(list["padding-inline"], "15px");
  assert.equal(
    declarations(
      "body .summary-sidebar #sourceDialog.import-detail-view #sourceBody > .import-parsed-list > article",
    )["padding-inline"],
    "0.428571rem",
  );
  const currentRecordSelector =
    'body .summary-sidebar #sourceBody > .import-parsed-list > article[aria-current="true"]';
  const currentRecord = declarations(currentRecordSelector);
  assert.equal(
    currentRecord.background,
    "var(--ui-highlight, var(--accent-light))",
  );
  assert.equal(currentRecord["box-shadow"], "var(--source-record-outline)");
  assert.match(currentRecord["--source-record-outline"], /^inset 0 0 0 1px/);
  const detailInsetSelector =
    "body .summary-sidebar #sourceDialog.import-detail-view #sourceBody > :is(.import-detail-toolbar, .import-detail-raw-label, .import-detail-raw-field, p)";
  const details = declarations(detailInsetSelector);
  assert.equal(
    details["margin-inline"],
    "15px",
    "Both parent IDs override the legacy 6px label and toolbar margins",
  );
  assert.equal(details["min-width"], "0");
  assert.equal(selectorKey(details["max-width"]), "calc(100%-30px)");
  const rawText = declarations(
    "body .summary-sidebar #sourceDialog.import-detail-view .import-detail-raw-text",
  );
  assert.equal(
    rawText["min-width"],
    "0",
    "Textarea intrinsic columns must not widen the raw record field",
  );
  assert.equal(rawText["max-width"], "100%");
  assert.equal(rawText["box-sizing"], "border-box");
  assert(!source.includes("left-motion-layer"));
  const workspace = fs.readFileSync(
    path.join(rootPath, "src/styles/workspace.css"),
    "utf8",
  );
  const cascade = process.argv.includes("--published")
    ? readWorkspaceCss(path.join(rootPath, "_site/workspace")) +
      fs.readFileSync(
        path.join(rootPath, "_site/assets/css/import-panels.css"),
        "utf8",
      )
    : source + "\n" + workspace;
  const publishedCSS = postcss.parse(cascade);
  assert.equal(
    declarations(currentRecordSelector, publishedCSS)["box-shadow"],
    "var(--source-record-outline)",
  );
  const heading = declarations(
    "body .summary-sidebar .sidebar-history-heading",
    publishedCSS,
  );
  assert.equal(
    heading.flex,
    "none",
    "The history header keeps its height while the list enters",
  );
  const countSlot = declarations(
    "body #importDialog .sidebar-history-heading > .import-history-count-slot",
    publishedCSS,
  );
  assert.equal(
    selectorKey(countSlot["grid-column"]),
    "1/-1",
    "The actual count grid item spans both columns, including the parked merge button",
  );
  assert.equal(countSlot["grid-row"], "2");
  assert.match(
    declarations("[data-left-running] .sidebar-history-heading", publishedCSS)[
      "will-change"
    ],
    /translate.*opacity/,
  );
  const normalize = (value) => value.replace(/\s|["']/g, "");
  let outerPadding;
  let compiledDetailMargin;
  postcss.parse(cascade).walkRules((rule) => {
    if (
      rule.selectors.some(
        (selector) =>
          selectorKey(selector) === selectorKey(detailInsetSelector),
      )
    )
      rule.walkDecls("margin-inline", (decl) => {
        compiledDetailMargin = decl.value;
      });
    if (
      rule.selectors.some(
        (selector) => normalize(selector) === "body.work-body>.summary-sidebar",
      )
    )
      rule.walkDecls("padding-inline", (decl) => {
        outerPadding = decl.value;
      });
  });
  assert.equal(
    outerPadding,
    "0",
    "The final compiled cascade must not add another 15px outside sidebar scrollports",
  );
  assert.equal(
    compiledDetailMargin,
    "15px",
    "The published viewer must retain the stronger 15px inset rule",
  );
  const scrollport = declarations("body .summary-sidebar #cards");
  assert.match(
    scrollport["padding-inline-end"],
    /15px.*--summary-scrollbar-width/,
  );
  assert.equal(scrollport["scrollbar-width"], "thin");
  const summary = fs.readFileSync(
    path.join(rootPath, "src/workspace/SummarySidebar.tsx"),
    "utf8",
  );
  assert.doesNotMatch(
    summary,
    /data-left-page="overview"[^>]*data-sidebar-motion="together"/,
  );
  const cards = fs.readFileSync(
    path.join(rootPath, "src/workspace/SummaryCards.tsx"),
    "utf8",
  );
  assert.match(
    cards,
    /className="overview-metric-card"[^>]*data-left-motion-row=""/,
  );
  const declaredPages = [
    ...summary.matchAll(
      /data-left-page="([^"]+)"\s+data-sidebar-order="(\d+)"/g,
    ),
  ];
  assert.deepEqual(
    declaredPages.map((match) => [match[1], Number(match[2])]),
    [
      ["overview", 10],
      ["import", 20],
      ["history", 10],
      ["results", 20],
      ["source", 30],
    ],
  );
  assert(
    summary.includes(
      'sidebar.style.setProperty("--summary-scrollbar-width", value)',
    ),
    "All scrollports inherit the measured scrollbar width so their right edges stay aligned",
  );
}
async function verifyAgendaSidebar(
  f,
  { panels, stage, header, cards, imports, source },
) {
  const text = fs.readFileSync(
    path.join(rootPath, "assets/js/ui/agenda.js"),
    "utf8",
  );
  assert.match(text, /summaryPage\.setAttribute\("data-sidebar-order", "40"\)/);
  const controller = acorn
    .parse(text, { ecmaVersion: "latest" })
    .body.find(
      (node) => node.expression?.left?.property?.name === "createAgenda",
    ).expression.right;
  const functions = controller.body.body
    .filter((node) =>
      ["syncOverviewHost", "syncSidebarMode"].includes(node.id?.name),
    )
    .map((node) => text.slice(node.start, node.end));
  assert.equal(functions.length, 2);
  const bind = vm.runInContext(
    `({ actions, summaryPage, summary, overviewDialog }) => {
      let active = false;
      let sidebarMode = null;
      const monthMode = { transition: null };
      const canAnimate = () => !document.hidden;
      ${functions.join("\n")}
      return (mode) => {
        active = mode;
        syncSidebarMode(syncOverviewHost());
      };
    }`,
    f.context,
  );
  const summaryPage = page(f, stage, "agenda", "right", 50, 450);
  const summary = new f.Node("section", { id: "agendaSummary" });
  summaryPage.append(summary);
  const memo = f.row(summary, 60, 100);
  const title = f.row(summary, 200, 30);
  const group = new f.Node("section", { "data-left-motion-row": "" }, 240, 150);
  group.append(new f.Node("h3", {}, 240, 32));
  group.append(new f.Node("button", { "data-agenda-jump": "task" }, 272, 48));
  group.append(
    new f.Node("button", { "data-agenda-expand": "today" }, 320, 36),
  );
  summary.append(group);
  const agendaRows = [memo, title, group];
  const input = new f.Node("textarea", { id: "agendaMemo" });
  input.value = "retained memo";
  memo.append(input);
  const overviewDialog = new f.Node("dialog");
  const dialogHost = new f.Node("div", { class: "agenda-overview-host" });
  overviewDialog.append(dialogHost);
  f.workspace.append(overviewDialog);
  const options = {
    actions: {
      ...panels,
      finishSidebarNavigation: panels.finishNavigationMotion,
    },
    summaryPage,
    summary,
    overviewDialog,
  };
  const select = bind(options);
  const matchMedia = f.window.matchMedia;
  const { distance, headingDistance } = f.app.ui.sidebarRowMotion.timing;
  const place = (node) => node.getAttribute("data-left-place");
  const menu = new f.Node("button");
  f.workspace.append(menu);
  f.app.ui.workspaceViews.focusMenu = () => menu.focus();

  select(false);
  cards.focus();
  let start = f.effects.length;
  select(true);
  assert.equal(f.document.activeElement, menu);
  assert.equal(panels.open("importDialog"), false);
  f.frame();
  assert(!header.hidden && header.inert && cards.inert && summaryPage.inert);
  const [headerExit, ...cardExits] = f.effects.slice(start);
  assert.equal(headerExit.element, header);
  assert.equal(headerExit.keyframes.at(-1).opacity, 0);
  assert.equal(
    headerExit.keyframes.at(-1).translate,
    `${headingDistance}px 0px`,
  );
  assert.equal(headerExit.options.delay, 0);
  assert(
    cardExits.length &&
      cardExits.every(({ element }) => cards.contains(element)),
  );
  assert(
    cardExits.every(
      ({ options, startTime }, index) =>
        options.delay === index * f.app.ui.sidebarRowMotion.timing.stagger &&
        startTime === headerExit.startTime,
    ),
  );
  await finishEffects(f);
  assert(header.hidden && header.inert && summaryPage.inert);
  assert.equal(place(cards), "right");
  const incoming = f.effects.slice(start + 1 + cardExits.length);
  assert.deepEqual(
    incoming.map(({ element }) => element),
    agendaRows,
    "The complete agenda card enters as one motion target",
  );
  assert.equal(incoming[0].keyframes[0].translate, `${-distance}px 0px`);
  await complete(f);
  assert.equal(place(summaryPage), "center");
  assert.equal(summaryPage.inert, false);

  start = f.effects.length;
  select(false);
  f.frame();
  assert(header.hidden && summaryPage.inert);
  assert.deepEqual(
    f.effects.slice(start).map(({ element }) => element),
    agendaRows,
    "The complete agenda card exits as one motion target",
  );
  assert.equal(
    f.effects[start].keyframes.at(-1).translate,
    `${-distance}px 0px`,
  );
  await finishEffects(f);
  assert(!header.hidden && header.inert && cards.inert);
  const headerEntry = f.effects[start + agendaRows.length];
  assert.equal(headerEntry.element, header);
  assert.equal(headerEntry.keyframes[0].translate, `${headingDistance}px 0px`);
  await complete(f);
  assert(!header.inert);
  assert.equal(header.getAttribute("aria-hidden"), "false");

  select(true);
  f.frame();
  select(false);
  await complete(f);
  assert.equal(place(cards), "center");
  assert(summaryPage.inert && !header.hidden);

  select(true);
  f.frame();
  f.window.matchMedia = () => ({ matches: true });
  select(true);
  assert.equal(place(summaryPage), "center");
  assert.equal(summary.parentElement, dialogHost);
  assert(f.effects.every((effect) => effect.done));
  select(false);
  f.window.matchMedia = matchMedia;

  panels.open("importDialog", { motionDuration: 0 });
  panels.open("sourceDialog", { motionDuration: 0 });
  const oaActions = f.app.ui.workspaceViews.oaActions;
  const back = oaActions.back;
  start = f.effects.length;
  select(true);
  f.frame();
  assert(source.open && imports.open && !header.hidden);
  assert(back && oaActions.back === back);
  assert.equal(f.effects[start].element, header);
  assert.equal(
    f.effects[start + 1].element.closest("[data-left-page]"),
    source,
  );
  await complete(f);
  f.closeEvents();
  assert(!source.open && !imports.open);
  assert.equal(oaActions.back, "");
  assert.equal(place(summaryPage), "center");

  start = f.effects.length;
  f.window.matchMedia = () => ({ matches: true });
  select(true);
  assert.equal(summary.parentElement, dialogHost);
  overviewDialog.show();
  f.window.matchMedia = matchMedia;
  select(true);
  assert(!overviewDialog.open);
  assert.equal(summary.parentElement, summaryPage);
  assert.equal(input.value, "retained memo");

  f.window.matchMedia = () => ({ matches: true });
  select(false);
  assert.equal(place(cards), "center");
  select(true);
  assert.equal(place(summaryPage), "center");
  assert.equal(summary.parentElement, dialogHost);
  select(false);
  assert.equal(summary.parentElement, summaryPage);
  assert.equal(f.effects.length, start);
  f.window.matchMedia = matchMedia;

  const restore = bind(options);
  restore(true);
  assert.equal(place(summaryPage), "center");
  assert(header.hidden && !summaryPage.inert);
  assert.equal(f.effects.length, start);
  panels.showAgendaSidebar(null, { instant: true });

  let arrive;
  const handoff = new Promise((resolve) => {
    arrive = resolve;
  });
  const staged = panels.showAgendaSidebar(summaryPage, { handoff });
  f.frame();
  await finishEffects(f);
  assert(!header.hidden && summaryPage.inert);
  assert.notEqual(place(summaryPage), "center");
  arrive(true);
  await complete(f);
  assert((await staged).completed);
  assert.equal(place(summaryPage), "center");

  const cancelled = panels.showAgendaSidebar(null, {
    handoff: Promise.resolve(false),
  });
  assert.equal((await cancelled).completed, false);
  assert.equal(place(summaryPage), "center");
  assert.equal(summaryPage.inert, false);
  assert(header.hidden && header.inert);
  panels.showAgendaSidebar(null, { instant: true });

  let rejectHandoff;
  const cancelledExit = panels.showAgendaSidebar(summaryPage, {
    handoff: new Promise((resolve) => {
      rejectHandoff = () => resolve(false);
    }),
  });
  f.frame();
  await finishEffects(f);
  assert(!header.hidden && header.inert);
  rejectHandoff();
  assert.equal((await cancelledExit).completed, false);
  assert(!header.hidden && !header.inert);
  assert.equal(header.style.getPropertyValue("translate"), "");
  assert.equal(place(cards), "center");
}
async function verifyNavigationExits(f, panels) {
  // Run the real navigation entry points up to their shared close operation;
  // stop unrelated calendar painting after the actual sidebar request is made.
  const source = fs.readFileSync(
    path.join(rootPath, "assets/js/controllers/navigation.js"),
    "utf8",
  );
  const names = new Set([
    "transitionAnalysis",
    "transitionPage",
    "commitPageTransition",
    "commitAttendanceTransition",
    "animateMonthColumns",
    "animateMonth",
  ]);
  const functions = [];
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "FunctionDeclaration" && names.has(node.id.name))
      functions.push(source.slice(node.start, node.end));
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === "object") visit(child);
    }
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  assert.equal(functions.length, names.size);
  const stop = Error("Stop after the real sidebar exit");
  const model = { yearMode: false, analysisMode: false, state: { days: {} } };
  f.app.services = { assets: { style: async () => {} } };
  const calendar = new f.Node("section", { id: "calendar" });
  f.workspace.append(calendar);
  Object.assign(f.context, {
    model,
    actions: {
      render() {},
      async prepareAnalysis() {},
      closeImport() {
        panels.closeImport();
        throw stop;
      },
    },
    $: f.document.getElementById,
    resettingBatch: false,
    bound: true,
    pageTransition: null,
    workspaceRecovery: null,
    pendingAnalysis: null,
    analysisRequest: 0,
    pendingYearStyle: null,
    pendingBatchStyle: null,
    yearOrigin: null,
    discardAttendanceRequests() {},
    stopAttendanceTransition() {},
    cancelYearNavigation() {},
  });
  vm.runInContext(functions.join("\n"), f.context);
  const cases = [
    ["analysis from history", () => f.context.transitionAnalysis(true)],
    [
      "year from history",
      () =>
        f.context.commitAttendanceTransition({
          update() {
            model.yearMode = true;
          },
        }),
    ],
    [
      "page mode from a nested detail",
      () =>
        f.context.commitPageTransition({
          sidebarTransition: true,
          update() {
            model.yearMode = true;
          },
        }),
    ],
    ["month arrow from history", () => f.context.animateMonth(1)],
    [
      "alternate month travel from history",
      () =>
        f.context.animateMonth(
          1,
          () => {},
          () => {},
          { axis: "x" },
        ),
    ],
  ];
  for (const [name, invoke] of cases) {
    model.yearMode = model.analysisMode = false;
    panels.open("importDialog", { motionDuration: 0 });
    if (name.includes("nested"))
      panels.open("sourceDialog", { motionDuration: 0 });
    const before = f.effects.length;
    await assert.rejects(
      async () => invoke(),
      (error) => error === stop,
      name,
    );
    assert.equal(
      f.frames.size,
      1,
      name + " schedules the unified sidebar animation",
    );
    f.frame();
    assert(f.effects.length > before, name + " includes row exits");
    assert(
      f.effects
        .slice(before)
        .every((effect) => effect.element.closest("[data-left-page]")),
    );
    panels.finishNavigationMotion();
    f.closeEvents();
  }
  assert(
    !source.includes("transition.summaryTransition"),
    "Page changes must not fade the entire sidebar over its independent row animation",
  );
}
(async () => {
  verifyScrollCSS();
  verifyDisplayFreeze();
  await verifyHeldAdapter();
  await verifyCoordinator();
  await verifyOverviewTiming();
  await verifyFailedHandoff();
  await verifyRecovery();
  await verifyMotionWorkBudget();
  await verifyLateRowEntry();
  await verifyLateHistoryHandoff();
  await verifyNestedStages();
  await verifyParkedSiblingRepair();
  await verifyPanels();
  console.log(
    "Real sidebar slots verified without a browser: sequential exit and entry, readiness, latest-target queue, retained fill, exact zero pose, display freeze, drafts/focus, navigation and cleanup.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
