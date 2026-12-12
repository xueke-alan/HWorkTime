"use strict";

// Exercise the actual React component's layout effects with a deterministic hook
// runtime. No browser or DOM library is required for these lifecycle checks.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const compile = (file) =>
  ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
function publishedReveal() {
  const assets = path.join(root, "_site/workspace/assets");
  for (const file of fs
    .readdirSync(assets)
    .filter((name) => name.endsWith(".js"))) {
    const bundle = fs.readFileSync(path.join(assets, file), "utf8");
    if (!bundle.includes("data-history-reveal-row")) continue;
    const program = acorn.parse(bundle, {
      ecmaVersion: "latest",
      sourceType: "module",
    });
    let implementation;
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (
        node.type === "FunctionDeclaration" ||
        node.type === "FunctionExpression"
      ) {
        const body = bundle.slice(node.start, node.end);
        if (
          body.includes("[data-history-reveal-row]") &&
          body.includes(".sidebar-history-scroll") &&
          (!implementation || body.length < implementation.length)
        )
          implementation = body;
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
      }
    }
    visit(program);
    if (implementation)
      return `\nexports.revealHistoryGroup = (${implementation});`;
  }
  assert.fail("Published workspace is missing history crossfade");
}
const published = process.argv.includes("--published") ? publishedReveal() : "";
function fixture({ revealRows, viewport } = {}) {
  const effects = [],
    listeners = new Map(),
    slots = [],
    pending = [],
    timers = new Map();
  let now = 0,
    nextTimer = 0;
  const clock = {
    setTimeout(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  let cursor = 0,
    dirty = true,
    tree;
  const state = {
    history: [],
    historySession: 0,
    historyMode: true,
    historyVisible: false,
    historyLoadStatus: "loading",
    historyCardCount: 3,
    historyValidDates: null,
    historyCountMode: true,
    historyRevealed: false,
    historyPresented: false,
    historySkeletonElapsed: false,
    historyTransitioning: false,
    canMerge: true,
  };
  const records = new Proxy(state, {
    set(target, key, value) {
      if (target[key] !== value) {
        target[key] = value;
        dirty = true;
      }
      return true;
    },
  });
  const document = {
    hidden: false,
    timeline: {
      get currentTime() {
        return now;
      },
    },
    getElementById: (id) => {
      assert.equal(
        id,
        "importHistoryDates",
        "First-load fade only targets the date suffix",
      );
      return count;
    },
    addEventListener(name, handler) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(handler);
    },
    removeEventListener(name, handler) {
      listeners.get(name)?.delete(handler);
      if (!listeners.get(name)?.size) listeners.delete(name);
    },
  };
  const node = () => ({
    ownerDocument: document,
    style: {
      opacity: "",
      removeProperty(key) {
        this[key] = "";
      },
    },
    getClientRects: () => (records.historyVisible ? [{}] : []),
    animate(frames, options) {
      let resolve;
      const effect = {
        target: this,
        frames,
        options,
        cancelled: false,
        finished: new Promise((done) => {
          resolve = done;
        }),
        finish() {
          resolve();
        },
        cancel() {
          this.cancelled = true;
          resolve();
        },
      };
      effects.push(effect);
      return effect;
    },
  });
  const container = node(),
    cards = node(),
    count = node();
  count.id = "importHistoryDates";
  const rowNodes = [];
  container.querySelectorAll = (selector) => {
    assert.equal(selector, "[data-left-motion-row]");
    while (rowNodes.length < records.historyCardCount) rowNodes.push(node());
    return rowNodes.slice(0, records.historyCardCount);
  };
  const contentNodes = [],
    skeletonNodes = [];
  let boundsReads = 0;
  const scrollport = viewport && {
    clientTop: 0,
    clientHeight: viewport.visible * 40,
    getBoundingClientRect: () => ({ top: 0 }),
    scrollTop: viewport.first * 40,
  };
  cards.querySelectorAll = (selector) => {
    const nodes =
      selector === ".import-history-content" ? contentNodes : skeletonNodes;
    while (nodes.length < records.history.length) {
      const index = nodes.length;
      const face = node();
      face.closest = () => scrollport;
      face.getBoundingClientRect = () => {
        boundsReads++;
        const top = index * 40 - scrollport.scrollTop;
        return { top, bottom: top + 40 };
      };
      const lines = [node(), node(), node()];
      face.querySelectorAll = (query) => {
        assert.equal(query, "[data-history-reveal-row]");
        return lines;
      };
      nodes.push(face);
    }
    return nodes.slice(0, records.history.length);
  };
  const changed = (before, next) =>
    !before || next.some((value, index) => value !== before[index]);
  const react = {
    useRef(initial) {
      const index = cursor++;
      slots[index] ||= { current: initial };
      return slots[index];
    },
    useState(initial) {
      const index = cursor++;
      slots[index] ||= {
        value: typeof initial === "function" ? initial() : initial,
      };
      return [
        slots[index].value,
        (next) => {
          slots[index].value =
            typeof next === "function" ? next(slots[index].value) : next;
          dirty = true;
        },
      ];
    },
    useCallback(callback, deps) {
      const index = cursor++;
      if (changed(slots[index]?.deps, deps)) slots[index] = { callback, deps };
      return slots[index].callback;
    },
    useLayoutEffect(callback, deps) {
      const index = cursor++,
        previous = slots[index];
      if (changed(previous?.deps, deps))
        pending.push(() => {
          previous?.cleanup?.();
          slots[index] = { deps, cleanup: callback() };
        });
    },
  };
  const motion = {};
  vm.runInNewContext(compile("src/imports/history-motion.ts") + published, {
    exports: motion,
    ...clock,
    getComputedStyle: () => ({ visibility: "visible" }),
  });
  const exports = {};
  vm.runInNewContext(compile("src/imports/ImportRecords.tsx"), {
    exports,
    WorkTimeApp: {
      ui: { revealSidebarRows: revealRows },
      i18n: { t: (key, values) => `${key}:${values?.count ?? ""}` },
    },
    require(name) {
      if (name === "react") return react;
      if (name === "react/jsx-runtime")
        return {
          jsx: (type, props, key) => ({ type, props, key }),
          jsxs: (type, props, key) => ({ type, props, key }),
        };
      if (name === "./records")
        return { records, useImportRecords: () => records };
      if (name === "./history-motion") return motion;
      if (name === "../ApplicationTheme") return { useLanguage() {} };
      if (name === "../tabler-icons") return {};
      if (
        name.startsWith("antd/") ||
        name === "../components/Btn" ||
        name === "../components/DeferredModal"
      )
        return () => {};
      if (name === "../components/useOutsideDismiss")
        return { useOutsideDismiss() {} };
      throw Error(name);
    },
  });
  function attach(element) {
    if (!element || typeof element !== "object") return;
    if (Array.isArray(element)) {
      element.forEach(attach);
      return;
    }
    if (element.props?.ref)
      element.props.ref.current =
        element.props.id === "importHistoryList" ? container : cards;
    attach(element.props?.children);
  }
  let sessionKey;
  function render() {
    let guard = 0;
    do {
      assert(guard++ < 10, "Component must settle");
      cursor = 0;
      dirty = false;
      const boundary = exports.ImportHistory();
      if (boundary.key !== sessionKey) {
        slots.forEach((slot) => slot?.cleanup?.());
        slots.length = 0;
        pending.length = 0;
        contentNodes.length = skeletonNodes.length = rowNodes.length = 0;
        sessionKey = boundary.key;
      }
      tree = boundary.type();
      slots.forEach((slot) => {
        if (slot?.current === container || slot?.current === cards)
          slot.current = null;
      });
      attach(tree);
      while (pending.length) pending.shift()();
    } while (dirty);
    return tree;
  }
  return {
    records,
    effects,
    listeners,
    document,
    render,
    scrollport,
    boundsReads: () => boundsReads,
    startSession() {
      records.historySession++;
      records.history = [];
      records.historyValidDates = null;
      records.historyVisible = true;
      records.historyLoadStatus = "loading";
      records.historyRevealed = false;
      records.historyPresented = false;
      records.historySkeletonElapsed = false;
      return render();
    },
    countTree: () => exports.ImportHistoryCount(),
    buttonTree: () => exports.ImportHistoryMergeButton(),
    async finishEffects() {
      effects.forEach((effect) => effect.finish());
      await new Promise(setImmediate);
      return render();
    },
    advance(ms) {
      const target = now + ms;
      while (true) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > target) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
        render();
      }
      now = target;
      return tree;
    },
    visibility(hidden) {
      document.hidden = hidden;
      [...(listeners.get("visibilitychange") || [])].forEach((handler) =>
        handler(),
      );
      return render();
    },
    dispose() {
      slots.forEach((slot) => slot?.cleanup?.());
      assert.equal(timers.size, 0, "Unmount must clear skeleton/reveal timers");
    },
  };
}
async function verifyLifecycle() {
  const rowRequests = [];
  let rowCancelled = 0,
    completeRows;
  const rowFinished = new Promise((resolve) => {
    completeRows = resolve;
  });
  const late = fixture({
    revealRows(elements) {
      rowRequests.push(elements);
      if (rowRequests.length > 1) return null;
      return {
        finished: rowFinished,
        cancel() {
          if (rowCancelled) return;
          rowCancelled++;
          completeRows();
        },
      };
    },
  });
  late.records.historyVisible = true;
  late.records.historyCardCount = 0;
  late.records.historyLoadStatus = "ready";
  late.records.historyRevealed = true;
  late.records.historySkeletonElapsed = true;
  late.render();
  assert.equal(rowRequests.length, 0);
  late.records.historyCardCount = 3;
  late.records.history = ["late-a", "late-b", "late-c"].map((id) => ({ id }));
  late.render();
  assert.equal(
    rowRequests[0].length,
    3,
    "Cards arriving after the page animation must request the shared row entry",
  );
  late.records.history = late.records.history.slice();
  late.render();
  assert.equal(
    rowCancelled,
    0,
    "A data refresh must not cut the current row entry short",
  );
  assert.equal(
    rowRequests[1][0],
    rowRequests[0][0],
    "Ready data keeps the same real card shell",
  );
  late.records.historyVisible = false;
  late.render();
  assert.equal(
    rowCancelled,
    1,
    "Leaving history settles pending row entry effects",
  );
  late.dispose();
  await rowFinished;
  const guardedRequests = [];
  const guarded = fixture({
    revealRows(elements) {
      guardedRequests.push(elements);
      return null;
    },
  });
  guarded.records.historyVisible = true;
  guarded.records.historyTransitioning = true;
  guarded.render();
  guarded.records.history = [{ id: "ready-during-page-entry" }];
  guarded.records.historyLoadStatus = "ready";
  guarded.render();
  assert.equal(
    guardedRequests.length,
    2,
    "Report late mounts to the coordinator before paint, even during entry",
  );
  guarded.records.historyTransitioning = false;
  guarded.render();
  assert.equal(
    guardedRequests.length,
    3,
    "Page handoff retries the rows that arrived while it was running",
  );
  guarded.dispose();
  const f = fixture();
  f.render();
  f.records.history = ["a", "b", "c"].map((id) => ({ id }));
  f.records.historyLoadStatus = "ready";
  f.render();
  assert.equal(
    f.effects.length,
    0,
    "Loading in the background must not consume the first reveal",
  );
  assert(!f.records.historyRevealed);
  f.records.historyVisible = true;
  f.records.historyMode = false;
  f.render();
  assert.equal(
    f.effects.length,
    0,
    "Parse results cannot reveal history behind them",
  );
  f.records.historyMode = true;
  f.records.historyTransitioning = true;
  f.render();
  assert.equal(f.effects.length, 0, "Wait until the page transition finishes");
  f.records.historyTransitioning = false;
  f.render();
  f.advance(299);
  assert.equal(f.effects.length, 0, "Fast reads keep the skeleton for 300 ms");
  assert(!f.records.historySkeletonElapsed);
  f.advance(1);
  assert.equal(f.effects.length, 19);
  assert(f.records.historyRevealed);
  assert(
    f.effects.every(
      (effect) => effect.options.duration === 300 && !effect.cancelled,
    ),
    "Publishing the reveal flag must not cancel its effects",
  );
  f.records.history = f.records.history.slice();
  f.render();
  assert.equal(f.effects.length, 19);
  assert(f.effects.every((effect) => !effect.cancelled));
  f.records.historyVisible = false;
  f.render();
  const nextSkeleton = f.startSession();
  assert.equal(cardSlots(nextSkeleton).length, 3);
  assert(
    cardSlots(nextSkeleton).every(
      (slot) => slot.props.skeleton && !slot.props.entry,
    ),
    "Every revisit starts with count-only skeletons, without old card data",
  );
  assert(!f.records.historyRevealed && !f.records.historySkeletonElapsed);
  f.records.history = ["fresh-a", "fresh-b", "fresh-c"].map((id) => ({ id }));
  f.records.historyLoadStatus = "ready";
  f.render();
  f.advance(299);
  assert.equal(
    f.effects.length,
    19,
    "Even a fast repeat read gets a complete skeleton interval",
  );
  f.advance(1);
  assert.equal(
    f.effects.length,
    38,
    "A fresh visit owns its own skeleton/content crossfade",
  );
  assert.equal(cardSlots(f.render())[0].props.entry.log.id, "fresh-a");
  await f.finishEffects();
  assert(!cardSlots(f.render()).some((slot) => slot.props.skeleton));
  const thirdSkeleton = f.startSession();
  assert(
    cardSlots(thirdSkeleton).every(
      (slot) => slot.props.skeleton && !slot.props.entry,
    ),
  );
  assert(
    f.effects.every((effect) => effect.cancelled),
    "Previous session effects cannot touch new skeletons",
  );
  f.dispose();
  assert.equal(f.listeners.size, 0);
  const background = fixture();
  background.document.hidden = true;
  background.records.history = [{ id: "one" }];
  background.records.historyVisible = true;
  background.records.historyLoadStatus = "ready";
  background.render();
  background.advance(1000);
  assert.equal(background.effects.length, 0);
  assert(!background.records.historySkeletonElapsed);
  background.visibility(false);
  background.advance(299);
  assert.equal(background.effects.length, 0);
  background.advance(1);
  assert.equal(
    background.effects.length,
    7,
    "Returning to the foreground reveals ready data",
  );
  background.dispose();

  function hasClass(element, name) {
    if (!element || typeof element !== "object") return false;
    if (Array.isArray(element))
      return element.some((item) => hasClass(item, name));
    return (
      element.props?.className?.split(" ").includes(name) ||
      hasClass(element.props?.children, name)
    );
  }
  function cardSlots(element) {
    if (!element || typeof element !== "object") return [];
    if (Array.isArray(element)) return element.flatMap(cardSlots);
    if (typeof element.props?.skeleton === "boolean") return [element];
    return cardSlots(element.props?.children);
  }
  const hasSkeleton = (tree) =>
    cardSlots(tree).some((slot) => slot.props.skeleton);
  const fast = fixture();
  fast.records.historyVisible = true;
  const placeholderKeys = cardSlots(fast.render()).map((slot) => slot.key);
  assert(
    fast.buttonTree().props.disabled,
    "Loading keeps classification disabled",
  );
  fast.advance(50);
  fast.records.history = [{ id: "fast" }];
  fast.records.historyLoadStatus = "ready";
  assert(hasSkeleton(fast.render()));
  assert(!hasClass(fast.countTree(), "import-history-count-skeleton"));
  assert.equal(
    fast.countTree().props.children.props.className,
    "muted",
    "The known count must stay visible",
  );
  fast.records.historyValidDates = 90;
  assert(hasClass(fast.countTree(), "is-history-preparing"));
  fast.advance(249);
  assert.equal(fast.effects.length, 0);
  const crossing = fast.advance(1);
  assert(
    !fast.buttonTree().props.disabled,
    "Classification is available on the first crossfade frame",
  );
  assert(
    hasSkeleton(crossing),
    "Keep the outgoing skeleton mounted throughout the crossfade",
  );
  assert.equal(
    cardSlots(crossing)[0].key,
    placeholderKeys[0],
    "Skeleton and real data retain the same keyed card shell",
  );
  assert.equal(cardSlots(crossing)[0].props.preparing, false);
  assert(
    !cardSlots(crossing)[0].props.busy,
    "A visual handoff must not turn the delete icon into its gray busy state",
  );
  assert(!hasClass(fast.countTree(), "import-history-count-skeleton"));
  assert(!hasClass(fast.countTree(), "is-history-preparing"));
  assert.equal(
    fast.effects.length,
    7,
    "Read completion must not restart the wait",
  );
  assert.equal(
    fast.effects.filter(
      (effect) =>
        effect.frames[0].opacity === 1 && effect.frames[1].opacity === 0,
    ).length,
    3,
  );
  assert(
    fast.effects.every(
      (effect) => effect.options.delay === 0 && effect.startTime === 300,
    ),
  );
  fast.advance(150);
  assert(
    hasSkeleton(fast.render()),
    "Mid-transition there is always an outgoing layer behind the incoming content",
  );
  assert(
    !hasSkeleton(await fast.finishEffects()),
    "Remove the skeleton only after native effects finish",
  );
  assert(!cardSlots(fast.render())[0].props.busy);
  assert(fast.records.historyPresented);
  assert(
    !fast.buttonTree().props.disabled,
    "Displayed data enables classification",
  );
  fast.startSession();
  assert(
    fast.buttonTree().props.disabled,
    "Each visit waits for its own data reveal",
  );
  assert.equal(cardSlots(fast.render())[0].key, placeholderKeys[0]);
  assert(fast.effects.every((effect) => effect.cancelled));
  fast.dispose();

  for (const elapsed of [0, 80, 160]) {
    const leaving = fixture();
    leaving.records.historyVisible = true;
    leaving.records.historyLoadStatus = "ready";
    leaving.records.history = ["first", "second", "third"].map((id) => ({
      id,
    }));
    leaving.render();
    leaving.advance(300 + elapsed);
    const presented = leaving.records.historyPresented;
    leaving.records.historyTransitioning = true;
    assert(
      hasSkeleton(leaving.render()),
      "Returning to overview must not remove the outgoing skeleton mid-reveal",
    );
    assert(
      leaving.effects.every((effect) => !effect.cancelled),
      "Starting the page exit must not force every card to its final opacity",
    );
    assert.equal(
      leaving.records.historyPresented,
      presented,
      "Navigation cannot publish reveal completion early",
    );
    leaving.advance(60);
    assert(
      hasSkeleton(leaving.render()),
      "The crossfade continues during exit",
    );
    leaving.records.historyVisible = false;
    leaving.render();
    assert(
      leaving.effects.every((effect) => effect.cancelled),
      "The parked page releases its reveal effects",
    );
    leaving.records.historyTransitioning = false;
    assert(hasSkeleton(leaving.startSession()));
    assert(!leaving.records.historyPresented);
    leaving.dispose();
  }

  const slow = fixture();
  slow.records.historyVisible = true;
  slow.render();
  assert(hasSkeleton(slow.advance(500)));
  slow.records.history = [{ id: "slow" }];
  slow.records.historyLoadStatus = "ready";
  assert(hasSkeleton(slow.render()));
  assert.equal(
    slow.effects.length,
    7,
    "Slow reads crossfade with no extra delay",
  );
  assert(!hasSkeleton(await slow.finishEffects()));
  slow.dispose();

  const interrupted = fixture();
  interrupted.records.historyVisible = true;
  interrupted.render();
  interrupted.advance(100);
  interrupted.records.historyVisible = false;
  interrupted.records.history = [{ id: "interrupted" }];
  interrupted.records.historyLoadStatus = "ready";
  interrupted.render();
  interrupted.advance(500);
  assert(!interrupted.records.historySkeletonElapsed);
  interrupted.records.historyVisible = true;
  interrupted.render();
  interrupted.advance(299);
  assert.equal(interrupted.effects.length, 0);
  interrupted.advance(1);
  assert.equal(interrupted.effects.length, 7);
  interrupted.dispose();

  const staleTimer = fixture();
  staleTimer.records.historyVisible = true;
  staleTimer.render();
  staleTimer.advance(299);
  // The controller can advance the visit before React cleans up old effects.
  staleTimer.records.historySession++;
  staleTimer.advance(1);
  assert(!staleTimer.records.historySkeletonElapsed);
  staleTimer.advance(300);
  assert(staleTimer.records.historySkeletonElapsed);
  staleTimer.dispose();

  const staleReveal = fixture();
  staleReveal.records.historyVisible = true;
  staleReveal.records.historyLoadStatus = "ready";
  staleReveal.records.historySkeletonElapsed = true;
  staleReveal.records.history = [{ id: "stale" }];
  staleReveal.document.hidden = true;
  staleReveal.render();
  staleReveal.records.historySession++;
  staleReveal.records.history = [];
  staleReveal.records.historyLoadStatus = "loading";
  staleReveal.records.historySkeletonElapsed = false;
  staleReveal.visibility(false);
  assert.equal(staleReveal.effects.length, 0);
  assert(!staleReveal.records.historyRevealed);
  staleReveal.dispose();

  const hiddenMidway = fixture();
  hiddenMidway.records.historyVisible = true;
  hiddenMidway.render();
  hiddenMidway.advance(100);
  hiddenMidway.visibility(true);
  hiddenMidway.records.history = [{ id: "hidden" }];
  hiddenMidway.records.historyLoadStatus = "ready";
  hiddenMidway.render();
  hiddenMidway.advance(1000);
  assert(!hiddenMidway.records.historySkeletonElapsed);
  hiddenMidway.visibility(false);
  hiddenMidway.advance(299);
  assert.equal(hiddenMidway.effects.length, 0);
  hiddenMidway.advance(1);
  assert.equal(hiddenMidway.effects.length, 7);
  hiddenMidway.dispose();

  const failed = fixture();
  failed.records.historyVisible = true;
  failed.render();
  failed.advance(50);
  failed.records.historyLoadStatus = "error";
  assert(hasClass(failed.render(), "import-history-load-error"));
  failed.advance(300);
  assert(!failed.records.historySkeletonElapsed);
  failed.records.historyLoadStatus = "loading";
  failed.render();
  failed.advance(300);
  assert(failed.records.historySkeletonElapsed);
  failed.records.history = [{ id: "retry" }];
  failed.records.historyLoadStatus = "ready";
  failed.render();
  assert.equal(failed.effects.length, 7);
  failed.dispose();

  const empty = fixture();
  empty.records.historyVisible = true;
  empty.records.historyCardCount = 0;
  empty.records.historyLoadStatus = "ready";
  assert(!hasSkeleton(empty.render()));
  assert(!hasClass(empty.countTree(), "import-history-count-skeleton"));
  empty.dispose();
  const archive = fixture({ viewport: { first: 5000, visible: 6 } });
  Object.assign(archive.records, {
    historyVisible: true,
    historySkeletonElapsed: true,
    historyLoadStatus: "ready",
    historyCardCount: 10000,
    history: Array.from({ length: 10000 }, (_, index) => ({
      id: String(index),
    })),
  });
  archive.render();
  assert.equal(
    archive.effects.length,
    37,
    "Only six visible pairs and the date suffix animate",
  );
  assert(
    archive.effects.every(
      (effect) =>
        effect.startTime === 0 &&
        effect.options.delay === 0 &&
        effect.options.duration === 300,
    ),
  );
  assert(archive.boundsReads() <= 30, "Probe only the viewport boundaries");
  await archive.finishEffects();
  assert.equal(archive.scrollport.scrollTop, 200000);
  archive.dispose();
  console.log(
    "History visit lifecycle verified: count-only skeletons on every entry, persistent shells within each visit, overlapping content crossfade, 300 ms minimum, fast/slow reads, interruption, error/retry, fresh reopening and cleanup without a browser.",
  );
}
verifyLifecycle().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
