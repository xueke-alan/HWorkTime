"use strict";
// Exercise actual navigation without browser automation; page reconciliation is tested separately.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");
function readYearCss() {
  const published = process.argv.includes("--published");
  return require("postcss").parse(
    (published
      ? ["_site/assets/css/site.css", "_site/assets/css/calendar-year.css"]
      : ["assets/css/calendar.css"]
    )
      .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
      .join("\n"),
  );
}
function verifyAttendancePaintHandoff() {
  const css = readYearCss();
  let activeOpacity,
    inactiveOpacity,
    incomingVeils = 0;
  css.walkRules((rule) => {
    for (const selector of rule.selectors) {
      const normalized = selector.replace(/\s*>\s*/g, ">").replace(/["']/g, "");
      if (
        !normalized.startsWith(".panel-content") ||
        !normalized.includes(".month-page")
      )
        continue;
      rule.walkDecls("opacity", (decl) => {
        if (normalized.endsWith("[data-active=true]"))
          activeOpacity = Number(decl.value);
        if (
          normalized.endsWith(":is(.month-page, .year-page)") ||
          normalized.endsWith(":is(.month-page,.year-page)")
        )
          inactiveOpacity = Number(decl.value);
        if (normalized.endsWith(".is-attendance-incoming")) {
          assert.ok(
            normalized.startsWith(".panel-content.is-attendance-preparing>"),
            "An incoming page may be hidden only before native animations are installed; its entry fill can finish while the toolbar is still running",
          );
          assert.equal(Number(decl.value), 0);
          incomingVeils++;
        }
      });
    }
  });
  assert.equal(activeOpacity, 1, "Entry releases to an opaque active page");
  assert.equal(
    inactiveOpacity,
    0,
    "Exit releases to a transparent inactive page",
  );
  assert.ok(
    incomingVeils > 0,
    "Preparation still conceals the destination before its native delayed entry",
  );
  const footer = new Map();
  css.walkRules((rule) => {
    for (const selector of rule.selectors) {
      const normalized = selector.replace(/\s+/g, "").replace(/["']/g, "");
      if (!normalized.startsWith("body.calendar-footer[data-")) continue;
      const declarations = Object.fromEntries(
        rule.nodes
          .filter((node) => node.type === "decl")
          .map((decl) => [decl.prop, decl.value]),
      );
      footer.set(normalized, declarations);
      if (declarations.opacity === "0")
        assert.ok(
          normalized.includes("[data-attendance-transition=leaving]") ||
            normalized.includes("[data-year-transition=leaving]"),
          "A footer veil cannot survive into the resting entry state",
        );
    }
  });
  for (const phase of [
    "attendance-transition=leaving",
    "year-transition=leaving",
  ])
    assert.ok(
      [...footer].some(
        ([selector, declarations]) =>
          selector.includes("[data-" + phase + "]") &&
          selector.includes("#calendarFoot") &&
          selector.includes("#yearLegend") &&
          declarations.opacity === "0",
      ),
      "Text and legend must share the same concealed handoff: " + phase,
    );
  assert.ok(
    [...footer].every(
      ([selector, declarations]) =>
        !selector.includes("[data-attendance-transition=preparing]") ||
        declarations.opacity !== "0",
    ),
    "Preparation must retain the old footer instead of hiding it on click",
  );
  assert.ok(
    [...footer].some(
      ([selector, declarations]) =>
        selector.includes("[data-attendance-transition]") &&
        declarations.transition === "none",
    ),
    "CSS transitions must not compete with the native footer entry",
  );
}
function verifyYearModeStyles() {
  const css = readYearCss();
  const normalized = (selector) => selector.replace(/\s+/g, "");
  function declarations(selector, applies = () => true) {
    const result = {};
    css.walkRules((rule) => {
      if (
        !applies(rule) ||
        !rule.selectors.some(
          (part) => normalized(part) === normalized(selector),
        )
      )
        return;
      rule.walkDecls((decl) => {
        result[decl.prop] = decl.value;
      });
    });
    assert.ok(Object.keys(result).length, selector);
    return result;
  }
  const desktop = (rule) =>
    rule.parent.type === "root" ||
    (rule.parent.name === "media" &&
      normalized(rule.parent.params) === "(min-width:1151px)");
  const calendar = declarations("body .workspace .year-calendar", desktop);
  assert.equal(calendar.overflow, "hidden", "Year grid fits the desktop panel");
  assert.equal(calendar["align-items"], "stretch");
  assert.equal(
    declarations("body .calendar-footer .year-legend", desktop)[
      "justify-content"
    ],
    "flex-start",
    "The year legend stays at the start of the shared footer",
  );
  const number = declarations(
    ".year-calendar.is-mode-transition .year-day-number",
  );
  assert.match(number.transition, /(?:^|,)\s*transform\s+280ms/);
  assert.match(number.transition, /(?:^|,)\s*color\s+280ms/);
  assert.ok(
    !number.transition.includes("opacity"),
    "Numbers morph without disappearing",
  );
  const heat = declarations(".year-days");
  const detail = declarations(".year-calendar-detail .year-days");
  assert.equal(heat["--year-number-shift"], "0%");
  assert.equal(detail["--year-number-shift"], "-20%");
  assert.equal(Number(heat["--year-number-scale"]), 1);
  assert.equal(Number(detail["--year-number-scale"]), 0.9);
  assert.equal(Number(heat["--year-detail-opacity"]), 0);
  assert.equal(Number(detail["--year-detail-opacity"]), 1);
  assert.match(
    declarations(".year-day-number").transform,
    /^translate3d\(0,\s*var\(--year-number-shift\),\s*0\)\s+scale\(var\(--year-number-scale\)\)$/,
    "Date text keeps the same compositing transform at rest and in motion",
  );
  assert.equal(
    declarations(".year-detail-cell").top,
    "-2px",
    "Single and rotating lunar/festival notes move up together",
  );
  for (const selector of [".year-detail-cell", ".year-day-badge"])
    assert.match(
      declarations(
        ".year-calendar.is-mode-transition.year-calendar-detail " + selector,
      ).transition,
      /^opacity\s+(?:180|220)ms/,
      "Each interior has a real opacity transition: " + selector,
    );
  assert.match(
    declarations(
      ".year-calendar.is-mode-transition :is(.year-detail-cell, .year-day-badge)",
    ).transition,
    /^opacity\s+120ms/,
  );
  css.walkRules((rule) => {
    if (
      !rule.selector.includes(".year-calendar-detail") ||
      !rule.selector.includes(".year-day-badge")
    )
      return;
    rule.walkDecls((decl) =>
      assert.ok(
        !["display", "width", "height", "text-indent"].includes(decl.prop),
        "A badge cannot change geometry at the start of its fade",
      ),
    );
  });
}
function read(file) {
  if (!process.argv.includes("--published"))
    return fs.readFileSync(path.join(root, file), "utf8");
  const factory = {
    "navigation.js": "createNavigationController",
    "agenda-entry.js": "createAgendaEntry",
    "calendar-renderer.js": "createCalendarRenderer",
    "animation-compat.js": "animationCompat",
    "motion.js": "motion",
  }[path.basename(file)];
  const module = ["animationCompat", "motion"].includes(factory);
  const directory = path.join(root, "_site/assets/js/ui");
  for (const name of fs
    .readdirSync(directory)
    .filter((name) => name.endsWith("-runtime.min.js"))) {
    const source = fs.readFileSync(path.join(directory, name), "utf8");
    if (!source.includes(factory)) continue;
    const ast = acorn.parse(source, { ecmaVersion: "latest" });
    let assignment;
    function visit(node, parents = []) {
      if (!node || typeof node !== "object" || assignment) return;
      if (
        node.type === "AssignmentExpression" &&
        node.left.type === "MemberExpression" &&
        node.left.property.name === factory
      ) {
        assignment = module
          ? parents.findLast(
              (parent) =>
                parent.type === "CallExpression" &&
                ["ArrowFunctionExpression", "FunctionExpression"].includes(
                  parent.callee.type,
                ),
            )
          : node;
        return;
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value))
          value.forEach((child) => visit(child, [...parents, node]));
        else if (value && typeof value === "object")
          visit(value, [...parents, node]);
      }
    }
    visit(ast);
    if (assignment) return source.slice(assignment.start, assignment.end) + ";";
  }
  throw Error("Published factory missing: " + factory);
}

class Element {
  contains(node) {
    return node === this || this.children.some((child) => child.contains(node));
  }
  constructor(tag = "div", attributes = {}) {
    this.localName = tag;
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attributes };
    this.childNodes = [];
    this.parentElement = null;
    this.dataset = {};
    this.inert = false;
    this.hidden = false;
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
      removeProperty(name) {
        delete this[name];
      },
    };
    this.classList = {
      contains: (name) => (this.attrs.class || "").split(" ").includes(name),
      add: (...names) => {
        this.attrs.class = [
          ...new Set([...(this.attrs.class || "").split(" "), ...names]),
        ]
          .filter(Boolean)
          .join(" ");
      },
      remove: (...names) => {
        this.attrs.class = (this.attrs.class || "")
          .split(" ")
          .filter((part) => !names.includes(part))
          .join(" ");
      },
      toggle: (name, value) => {
        if (value) this.classList.add(name);
        else this.classList.remove(name);
      },
    };
    for (const [key, value] of Object.entries(attributes))
      this.setAttribute(key, value);
  }
  addEventListener(type, fn) {
    this[type] = fn;
  }
  removeEventListener(type) {
    delete this[type];
  }
  get attributes() {
    return Object.entries(this.attrs).map(([name, value]) => ({ name, value }));
  }
  get children() {
    return this.childNodes;
  }
  get lastElementChild() {
    return this.children.at(-1);
  }
  set innerHTML(value) {
    assert.equal(value, "");
    this.replaceChildren();
  }
  prepend(...nodes) {
    this.replaceChildren(...nodes, ...this.children);
  }
  append(...nodes) {
    this.replaceChildren(...this.children, ...nodes);
  }
  remove() {
    this.parentElement?.replaceChildren(
      ...this.parentElement.children.filter((child) => child !== this),
    );
  }
  cloneNode(deep) {
    const copy = new Element(this.localName, this.attrs);
    if (deep)
      copy.replaceChildren(
        ...this.children.map((child) => child.cloneNode(true)),
      );
    return copy;
  }
  replaceWith(node) {
    this.parentElement.replaceChildren(
      ...this.parentElement.children.map((child) =>
        child === this ? node : child,
      ),
    );
  }
  get innerHTML() {
    return this.childNodes.map((node) => node.outerHTML).join("");
  }
  get outerHTML() {
    return `<${this.localName} ${JSON.stringify(this.attrs)}>${this.innerHTML}</${this.localName}>`;
  }
  setAttribute(key, value) {
    this.attrs[key] = value;
    if (key.startsWith("data-"))
      this.dataset[
        key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
      ] = value;
  }
  hasAttribute(key) {
    return key in this.attrs;
  }
  getAttribute(key) {
    return this.attrs[key] ?? null;
  }
  removeAttribute(key) {
    delete this.attrs[key];
    if (key.startsWith("data-"))
      delete this.dataset[
        key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
      ];
  }
  matches(selector) {
    if (selector === "[data-workspace-function]")
      return this.hasAttribute("data-workspace-function");
    if (selector === "[data-year-date]")
      return this.hasAttribute("data-year-date");
    return selector
      .split(",")
      .some(
        (part) =>
          part.trim().startsWith(".") &&
          this.classList.contains(part.trim().slice(1)),
      );
  }
  closest(selector) {
    return this.matches(selector)
      ? this
      : this.parentElement?.closest(selector) || null;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  querySelectorAll(selector) {
    return this.childNodes.flatMap((node) => [
      ...(node.matches(selector) ? [node] : []),
      ...node.querySelectorAll(selector),
    ]);
  }
  replaceChildren(...nodes) {
    for (const node of this.childNodes) node.parentElement = null;
    this.childNodes = [];
    for (const node of nodes) {
      if (node.parentElement)
        node.parentElement.childNodes = node.parentElement.childNodes.filter(
          (child) => child !== node,
        );
      node.parentElement = this;
      this.childNodes.push(node);
    }
  }
  getClientRects() {
    return [{}];
  }
}

async function verifyPageMotion() {
  const handles = [];
  const preference = { matches: false };
  const document = {
    hidden: false,
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
  };
  const app = {
    ui: {
      animationCompat: {
        preference: () => preference,
        listen: () => () => {},
        animate(node, frames, options, startTime) {
          let finish;
          const handle = {
            node,
            frames,
            options,
            startTime,
            cancelled: false,
            finished: new Promise((resolve) => {
              finish = resolve;
            }),
            finish() {
              finish();
            },
            cancel() {
              this.cancelled = true;
              finish();
            },
          };
          handles.push(handle);
          return handle;
        },
      },
    },
  };
  vm.runInNewContext(read("assets/js/motion.js"), {
    WorkTimeApp: app,
    document,
    clearTimeout() {},
    getComputedStyle: () => ({
      opacity: "0.5",
      transform: "translateY(-12px)",
    }),
  });
  const motion = app.ui.motion;
  motion.mount();
  const page = new Element();
  motion.playCalendarPage(page, 1);
  assert.equal(handles[0].frames[0].transform, "translateY(24px)");
  assert.equal(handles[0].options.duration, 280);
  assert.equal(handles[0].options.easing, motion.calendar.easing);
  motion.playCalendarPage(page, -1);
  assert.equal(handles[0].cancelled, true);
  assert.equal(handles[1].frames[0].transform, "translateY(-24px)");
  await Promise.resolve();
  assert.equal(
    handles[1].cancelled,
    false,
    "Stale completion cannot cancel the reverse animation",
  );
  handles[1].finish();
  await Promise.resolve();
  assert.equal(motion.isAnimating(page), false);
  motion.playCalendarPage(page, 1, { fadeOnly: true });
  assert.equal(handles[2].frames[0].transform, undefined);
  preference.matches = true;
  document.hidden = true;
  motion.playCalendarPage(page, 1);
  assert.equal(handles.length, 3);
  document.hidden = false;
  motion.playCalendarPage(page, 1, { entering: false });
  assert.equal(handles.length, 4, "System preferences do not skip page motion");
  preference.matches = false;
  assert.equal(handles[3].options.duration, 180);
  assert.equal(handles[3].options.easing, "ease-in");
  assert.equal(handles[3].frames[0].opacity, 1);
  assert.equal(handles[3].frames.at(-1).transform, "translateY(-24px)");
  motion.playCalendarPage(page, -1, { fromCurrent: true });
  assert.equal(handles[3].cancelled, true);
  assert.equal(handles[4].frames[0].opacity, "0.5");
  assert.equal(handles[4].frames[0].transform, "translateY(-12px)");
  assert.equal(handles[4].options.duration, 280);
  handles[4].finish();
  await Promise.resolve();
  motion.playCalendarPage(page, -1, { entering: false });
  assert.equal(handles[5].frames.at(-1).transform, "translateY(24px)");
  assert.equal(handles[5].options.duration, 180);
  motion.playCalendarPage(page, 1, { delay: 120, startTime: 500 });
  assert.equal(handles[6].options.delay, 120);
  assert.equal(
    handles[6].startTime,
    500,
    "An explicitly shared view transition clock reaches the native effect",
  );
  // Evaluate the real easing parameters across the entire transition. There
  // must always be visible content, including when the old page reaches zero.
  function ease(progress, x1, y1, x2, y2) {
    const bezier = (t, a, b) =>
      3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
    let low = 0,
      high = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (low + high) / 2;
      if (bezier(mid, x1, x2) < progress) low = mid;
      else high = mid;
    }
    return bezier((low + high) / 2, y1, y2);
  }
  const leave = motion.calendar.analysisLeaveDuration;
  const enter = motion.calendar.analysisEnterDuration;
  const delay = leave - motion.calendar.viewOverlapDuration;
  const enterCurve = motion.calendar.easing.match(/[\d.]+/g).map(Number);
  assert.equal(motion.calendar.viewOverlapDuration, 0);
  assert.equal(delay + enter, 460);
  for (let ms = 0; ms <= delay + enter; ms++) {
    const old = ms >= leave ? 0 : 1 - ease(ms / leave, 0.42, 0, 1, 1);
    const incoming =
      ms <= delay
        ? 0
        : ms >= delay + enter
          ? 1
          : ease((ms - delay) / enter, ...enterCurve);
    assert.ok(
      old < 1e-6 || incoming < 1e-6,
      "Old and new text must never blend at " + ms + "ms",
    );
  }
  motion.dispose();
}

async function verifyYearCellMotion() {
  const timers = new Map();
  let timerId = 0,
    seed = 7;
  const random = Object.create(Math);
  random.random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const app = {
    ui: {
      animationCompat: {
        preference: () => ({ matches: false }),
        listen: () => () => {},
      },
    },
  };
  vm.runInNewContext(read("assets/js/motion.js"), {
    WorkTimeApp: app,
    Math: random,
    document: {
      hidden: false,
      querySelector: () => null,
      addEventListener() {},
      removeEventListener() {},
    },
    setTimeout(fn) {
      const id = ++timerId;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  const grid = new Element();
  const months = Array.from({ length: 12 }, () => {
    const month = new Element("div", { class: "year-days" });
    month.replaceChildren(
      ...Array.from(
        { length: 42 },
        () => new Element("button", { class: "year-day" }),
      ),
    );
    return month;
  });
  grid.replaceChildren(...months);
  let effects;
  grid.getAnimations = () => {
    effects = months.map(() => {
      let finish;
      return {
        animationName: grid.classList.contains("is-year-cells-entering")
          ? "year-cell-enter"
          : "year-cell-leave",
        finished: new Promise((resolve) => {
          finish = resolve;
        }),
        finish: () => finish(),
      };
    });
    return effects;
  };
  const motion = app.ui.motion;
  const leaving = motion.playYearCells(grid, false);
  assert.equal(
    effects.length,
    12,
    "Only month masks animate, not individual date layers",
  );
  const ranksFor = (month, entering) => {
    const mask = month.style["mask-image"];
    const pattern = entering
      ? /calc\(var\(--year-cell-progress\) \* [\d.]+ - ([\d.]+)\)/g
      : /calc\(1 - var\(--year-cell-progress\) \* [\d.]+ \+ ([\d.]+)\)/g;
    return [...mask.matchAll(pattern)]
      .filter((_, i) => i % 2 === 0)
      .map((m) => Math.round((Number(m[1]) * (entering ? 200 : 140)) / 4));
  };
  const original = months.map((month) => ranksFor(month, false));
  for (const ranks of original) {
    assert.deepEqual(
      [...ranks].sort((a, b) => a - b),
      Array.from({ length: 42 }, (_, i) => i),
    );
    assert.notDeepEqual(
      ranks,
      [...ranks].sort((a, b) => a - b),
    );
  }
  assert.notDeepEqual(
    original[0],
    original[1],
    "Each month shuffles independently",
  );
  assert.ok(
    months.every(
      (month) => month.style["mask-position"].split(",").length === 42,
    ),
  );
  effects.slice(0, -1).forEach((effect) => effect.finish());
  await new Promise(setImmediate);
  assert.equal(
    grid.classList.contains("is-year-cells-hidden"),
    false,
    "Do not exchange dates while any old slot remains visible",
  );
  effects.at(-1).finish();
  await leaving.finished;
  assert.equal(grid.classList.contains("is-year-cells-hidden"), true);
  const entering = motion.playYearCells(grid, true);
  assert.equal(grid.classList.contains("is-year-cells-hidden"), false);
  assert.deepEqual(
    months.map((month) => ranksFor(month, true)),
    original,
    "Entry reuses the same scattered slots without reallocating controls",
  );
  effects.forEach((effect) => effect.finish());
  await entering.finished;
  assert.equal(grid.classList.contains("is-year-cells-entering"), false);
  assert.ok(
    months.every(
      (month) =>
        month.style["mask-image"] === undefined &&
        month.style["mask-position"] === undefined,
    ),
    "Release all transient masks after entry",
  );
  assert.equal(timers.size, 0);
  const cancelled = motion.playYearCells(grid, false);
  motion.stop(grid);
  await cancelled.finished;
  assert.equal(grid.classList.contains("is-year-cells-leaving"), false);
  assert.equal(grid.classList.contains("is-year-cells-hidden"), false);
  assert.equal(timers.size, 0);
  grid.getAnimations = undefined;
  const fallback = motion.playYearCells(grid, true);
  for (const tick of [...timers.values()]) tick();
  await fallback.finished;
  assert.equal(timers.size, 0);
  motion.dispose();
}

async function verifyNativeMotion() {
  // Exercise the real compatibility adapter as well as motion.js. Mocking only
  // animate() cannot catch native clock alignment that skips an entire effect.
  let now = 2000;
  let nextTimer = 0;
  const timers = new Map();
  const natives = [];
  const app = { ui: {}, i18n: {} };
  const document = {
    hidden: false,
    timeline: { currentTime: 0 }, // Last painted frame before a long task.
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
  };
  const realm = vm.createContext({
    WorkTimeApp: app,
    document,
    EventTarget,
    setTimeout(fn, delay) {
      const id = ++nextTimer;
      timers.set(id, { fn, at: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });
  for (const file of ["assets/js/animation-compat.js", "assets/js/motion.js"])
    vm.runInContext(read(file), realm);
  function surface({ rejectClock = false } = {}) {
    return {
      animate(frames, options) {
        let resolve;
        let start = null;
        const native = {
          frames,
          options,
          cancelled: false,
          completed: false,
          progress: null,
          finished: new Promise((done) => {
            resolve = done;
          }),
          cancel() {
            this.cancelled = true;
          },
          sample() {
            if (this.cancelled) return;
            const elapsed = now - start - (options.delay || 0);
            this.progress = Math.max(
              0,
              Math.min(1, elapsed / options.duration),
            );
            if (this.progress === 1 && !this.completed) {
              this.completed = true;
              resolve();
            }
          },
        };
        Object.defineProperty(native, "startTime", {
          get: () => start,
          set(value) {
            if (rejectClock && value !== now)
              throw Error("Explicit clock alignment is unavailable");
            start = value;
            native.sample();
          },
        });
        natives.push(native);
        return native;
      },
    };
  }
  function frame(after) {
    now += after;
    for (const native of natives) {
      if (native.cancelled) continue;
      if (native.startTime === null) native.startTime = now;
      native.sample();
    }
  }
  const out = app.ui.motion.playCalendarPage(surface(), 1, { entering: false });
  const incoming = app.ui.motion.playCalendarPage(surface(), 1, { delay: 120 });
  assert.ok(natives.every((native) => native.startTime === null));
  await Promise.resolve();
  assert.ok(
    natives.every((native) => !native.cancelled && !native.completed),
    "Long layout work before creation must not finish animations before their first frame",
  );
  frame(16);
  assert.ok(natives.every((native) => native.startTime === 2016));
  assert.ok(natives.every((native) => native.progress === 0));
  frame(90);
  assert.equal(
    natives[0].progress,
    0.5,
    "The outgoing surface must actually move over its 180ms duration",
  );
  assert.equal(natives[1].progress, 0);
  frame(90);
  await Promise.resolve();
  assert.equal(natives[0].completed, true);
  assert.equal(natives[1].completed, false);
  assert.ok(
    natives[1].progress > 0,
    "Incoming animation is already playing when exit completes",
  );
  frame(220);
  await Promise.all([out.finished, incoming.finished]);
  assert.equal(natives[1].completed, true);

  const optional = app.ui.animationCompat.animate(
    surface({ rejectClock: true }),
    [{ opacity: 0 }, { opacity: 1 }],
    { duration: 280 },
    1000,
  );
  const last = natives.at(-1);
  await Promise.resolve();
  assert.equal(
    last.cancelled,
    false,
    "An unsupported optional startTime setter must not cancel a valid native animation",
  );
  // Completion remains controlled by the native promise (or its watchdog).
  frame(16);
  assert.equal(last.progress, 0);
  frame(280);
  await optional.finished;
  assert.equal(last.completed, true);

  const retainedPage = surface();
  const held = app.ui.motion.playCalendarPage(retainedPage, 1, {
    entering: false,
    duration: 312,
    hold: true,
  });
  const heldNative = natives.at(-1);
  frame(16);
  frame(312);
  await held.finished;
  assert.equal(
    heldNative.cancelled,
    false,
    "Keep the completed exit fill applied",
  );
  app.ui.motion.stop(retainedPage);
  assert.equal(
    heldNative.cancelled,
    true,
    "Release the exit fill at the handoff",
  );
  app.ui.motion.dispose();
  console.log(
    "Native motion adapter: stale document timestamp, first-frame startup, full exit/entry progress and unsupported clock alignment verified without a browser.",
  );
}

async function verifyYearToolbar() {
  const postcss = require("postcss");
  const published = process.argv.includes("--published");
  const css = postcss.parse(
    (published
      ? [
          "_site/assets/css/site.css",
          "_site/assets/js/ui/workspace-file.min.css",
        ]
      : ["src/styles/menubar.css"]
    )
      .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
      .join("\n"),
  );
  let hiddenDisplay, hiddenVisibility, slotDisplay;
  const functionGridSelectors = new Set();
  const paintGates = new Map();
  css.walkRules((rule) => {
    const selectors = rule.selectors.map((selector) =>
      selector.replace(/\s+/g, " ").replace(/\s*>\s*/g, ">"),
    );
    if (
      selectors.includes(
        ".workspace-tool-buttons .agenda-toolbar-slot>[hidden]",
      )
    ) {
      rule.walkDecls("display", (decl) => {
        hiddenDisplay = decl;
      });
      rule.walkDecls("visibility", (decl) => {
        hiddenVisibility = decl;
      });
    }
    if (selectors.includes(".workspace-tool-buttons .agenda-toolbar-slot"))
      rule.walkDecls("display", (decl) => {
        slotDisplay = decl.value;
      });
    if (
      rule.nodes.some(
        (decl) => decl.prop === "display" && decl.value === "grid",
      )
    )
      for (const selector of selectors)
        if (
          selector.startsWith(".workspace-tool-buttons .agenda-toolbar-slot>")
        )
          functionGridSelectors.add(selector);
    const forcedOpacity = rule.nodes.find(
      (node) => node.prop === "opacity" && node.important && node.value === "0",
    );
    if (forcedOpacity)
      for (const selector of rule.selectors) {
        const normalized = selector
          .replace(/\s+/g, " ")
          .replace(/\s*>\s*/g, ">")
          .replace(/["']/g, "")
          .trim();
        for (const mode of ["month", "year", "agenda"])
          if (
            normalized.includes(
              `:not([data-active-function=${mode}])>[data-workspace-function=${mode}]`,
            )
          )
            paintGates.set(mode, {
              selector: normalized,
              declarations: rule.nodes,
            });
      }
  });
  assert.equal(
    hiddenDisplay?.value,
    "none",
    "Hidden batch button must stay hidden before optional agenda CSS loads",
  );
  assert.equal(
    hiddenDisplay.important,
    true,
    "Hidden state outranks legacy #batchToggle display:inline-flex",
  );
  assert.equal(hiddenVisibility?.value, "hidden");
  assert.equal(hiddenVisibility.important, true);
  assert.equal(slotDisplay, "grid");
  assert.deepEqual(
    [...functionGridSelectors],
    [
      ".workspace-tool-buttons .agenda-toolbar-slot>[data-workspace-function]:not([hidden])",
    ],
    "Only visible function controls contribute to the toolbar width",
  );
  for (const mode of ["month", "year", "agenda"]) {
    const gate = paintGates.get(mode);
    assert.ok(
      gate,
      "Parent must exclude inactive " +
        mode +
        " subtrees independently of hidden flags",
    );
    assert.ok(!gate.selector.includes("[hidden]"));
    assert.ok(
      gate.declarations.some(
        (decl) =>
          decl.prop === "visibility" &&
          decl.value === "hidden" &&
          decl.important,
      ),
    );
    assert.ok(
      gate.declarations.some(
        (decl) =>
          decl.prop === "pointer-events" &&
          decl.value === "none" &&
          decl.important,
      ),
    );
  }
  const agendaSource = fs.readFileSync(
    path.join(root, "assets/js/ui/agenda.js"),
    "utf8",
  );
  assert.ok(
    !agendaSource.includes("cloneToolbarControl"),
    "Optional agenda must not resurrect a second toolbar animation owner",
  );
  assert.ok(agendaSource.includes("return renderContextToolbar(incoming)"));
  const nodes = new Map(),
    listeners = new Map(),
    timers = new Map();
  const element = (id) => {
    if (!nodes.has(id)) {
      const node = new Element();
      node.after = () => {};
      nodes.set(id, node);
    }
    return nodes.get(id);
  };
  const toolbarRegion = new Element("div", {
    class: "workspace-context-actions",
  });
  const toolbarSlot = new Element("div", { class: "agenda-toolbar-slot" });
  const toolbarDivider = new Element("span", {
    class: "workspace-action-divider",
  });
  toolbarRegion.append(toolbarSlot, toolbarDivider);
  const monthControl = new Element("div", {
    "data-workspace-function": "month",
  });
  monthControl.append(element("batchToggle"));
  toolbarSlot.append(monthControl);
  monthControl.after = (node) => toolbarSlot.append(node);
  element("batchToggle").after = () =>
    assert.fail("Do not inject the annual root inside a React button boundary");
  let props,
    modeHost,
    focused,
    focusHandoffs = 0,
    reduced = false,
    timerId = 0,
    renders = 0,
    changes = 0;
  const handles = [];
  const rhythm = {
    analysisLeaveDuration: 180,
    analysisEnterDuration: 280,
    yearDisplayLeaveDuration: 360,
    yearDisplayEnterDuration: 280,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  };
  const app = {
    isDevelopmentEnabled: () => false,
    services: {
      assets: {
        script: () => assert.fail("Year controls must be ready at startup"),
      },
    },
    i18n: { t: (key) => key },
    ui: {
      native: {
        createButton(parent, props) {
          const button = element(props.id);
          button.hidden = props.hidden;
          button.setAttribute("aria-pressed", props["aria-pressed"]);
          parent.append(button);
          return button;
        },
        destroyButton(button) {
          button.remove();
        },
      },
      motion: { calendar: rhythm },
      animationCompat: {
        preference: () => ({ matches: reduced }),
        animate(node, frames, options) {
          assert.notEqual(
            node,
            element("yearPage"),
            "Display mode changes must never animate the whole annual page",
          );
          assert.notEqual(
            node,
            element("yearCalendar"),
            "Display mode changes must never fade the whole date grid",
          );
          if (node === monthControl || node === modeHost) {
            assert.equal(
              handles.filter(
                (handle) =>
                  (handle.node === monthControl || handle.node === modeHost) &&
                  !handle.completed &&
                  !handle.cancelled,
              ).length,
              0,
              "Never run two component effects at once",
            );
            const visible = toolbarSlot.children.filter(
              (control) =>
                control.getAttribute("data-workspace-function") ===
                toolbarSlot.dataset.activeFunction,
            );
            assert.equal(
              visible.length,
              1,
              "Only one live function control may be exposed at any animation boundary",
            );
            assert.equal(visible[0], node);
            assert.equal(
              node.style.opacity,
              "0",
              "A released native fill must never reveal an unfaded base frame",
            );
            assert.equal(
              node.style.transition,
              "none",
              "CSS hover transitions must not compete with toolbar travel",
            );
          }
          let finish;
          const handle = {
            node,
            frames,
            options,
            finished: new Promise((resolve) => {
              finish = resolve;
            }),
            finish: () => {
              handle.completed = true;
              finish();
            },
            cancel() {
              this.cancelled = true;
              finish();
            },
          };
          handles.push(handle);
          return handle;
        },
      },
      workspaceViews: {
        dispose() {},
        focusMenu() {
          assert.equal(monthControl.inert, false);
          focused = null;
          focusHandoffs++;
        },
        YearDisplay(host, value) {
          modeHost = host;
          props = value;
          renders++;
        },
      },
    },
  };
  const document = {
    get activeElement() {
      return focused;
    },
    createElement: () => new Element(),
    addEventListener: (name, fn) => listeners.set(name, fn),
    dispatchEvent: (event) => {
      if (event.type === "worktime:yearviewchange") changes++;
    },
    startViewTransition: () =>
      assert.fail("Two annual snapshots must never blend date text"),
  };
  vm.runInNewContext(read("assets/js/ui/agenda-entry.js"), {
    WorkTimeApp: app,
    AbortController,
    Event,
  });
  const model = {
    today: "2026-11-29",
    month: "2026-11",
    yearMode: false,
    yearViewMode: "heatmap",
  };
  const yearDestinations = [];
  const entry = app.ui.createAgendaEntry({
    model,
    document,
    element,
    window: {
      addEventListener() {},
      performance: { now: () => 0 },
      clearTimeout: (id) => timers.delete(id),
      setTimeout(fn) {
        const id = ++timerId;
        timers.set(id, () => {
          timers.delete(id);
          fn();
        });
        return id;
      },
    },
    actions: {
      requestSettingsExit: (fn) => fn(),
      finishCalendarNavigation: () =>
        assert.fail("Mode changes must preserve waiting parent requests"),
      transitionYearView: (target) => yearDestinations.push(target),
    },
  });
  const flush = async () => {
    for (const fn of [...timers.values()]) fn();
    await new Promise(setImmediate);
  };
  const settle = async (handle) => {
    handle.finish();
    await new Promise(setImmediate);
  };
  await entry.bind();
  model.yearMode = true;
  await app.ui.selectWorkspaceView("calendar");
  assert.deepEqual(yearDestinations, [false]);
  model.yearMode = false;
  let batchCaptureChecks = 0;
  listeners.get("click")({
    target: {
      closest(selector) {
        batchCaptureChecks++;
        return selector.split(",").includes("#batchToggle")
          ? { id: "batchToggle", disabled: false }
          : null;
      },
    },
    preventDefault: () =>
      assert.fail("Batch clicks must reach navigation directly"),
    stopImmediatePropagation: () =>
      assert.fail("Batch clicks must not be replayed"),
  });
  assert.equal(batchCaptureChecks, 1);
  focused = element("batchToggle");
  model.yearMode = true;
  const firstToolbar = entry.renderToolbar();
  assert.equal(focusHandoffs, 1);
  assert.equal(monthControl.inert, true);
  const agendaToolbarRealm = {
    model,
    disposed: false,
    active: false,
    monthMode: { transition: null },
    weekView: 0,
    busy: false,
    workspace: new Element(),
    viewToggle: new Element(),
    toolbarControls: {
      attendance: element("batchToggle"),
      year: modeHost,
      analysis: null,
    },
    renderModes() {},
    renderYearDisplay() {},
    renderContextToolbar: (control) => {
      assert.equal(control, modeHost);
      return entry.renderToolbar();
    },
  };
  const agendaToolbar = agendaSource.match(
    /^  function syncWorkspaceMode\(\) \{[\s\S]*?^  function renderToolbar\(\) \{[\s\S]*?^  \}/m,
  );
  assert.ok(agendaToolbar, "Optional agenda exposes its toolbar renderer");
  vm.runInNewContext(agendaToolbar[0], agendaToolbarRealm);
  for (let i = 0; i < 3; i++)
    assert.equal(
      agendaToolbarRealm.renderToolbar(),
      firstToolbar,
      "Optional renderer shares the existing in-flight queue",
    );
  assert.equal(
    element("todayButton").getAttribute("aria-label"),
    "calendarHint.thisYear",
  );
  assert.equal(
    monthControl.hidden,
    false,
    "Keep the live outgoing control until exit completes",
  );
  assert.equal(modeHost.hidden, true);
  assert.equal(handles[0].options.duration, 180);
  assert.equal(handles[0].frames[1].transform, "translateX(12px)");
  assert.equal(handles[0].frames[0].opacity, 1);
  assert.equal(handles[0].frames[1].opacity, 0);
  model.yearMode = false;
  assert.equal(entry.renderToolbar(), firstToolbar);
  model.yearMode = true;
  assert.equal(entry.renderToolbar(), firstToolbar);
  assert.equal(
    handles.length,
    1,
    "Repeated requests cannot restart an unfinished exit",
  );
  assert.equal(monthControl.hidden, false);
  assert.equal(modeHost.hidden, true);
  await settle(handles[0]);
  assert.equal(monthControl.hidden, true);
  assert.equal(modeHost.hidden, false);
  assert.equal(handles[1].frames[0].transform, "translateX(12px)");
  assert.equal(handles[1].frames[1].transform, "translateX(0px)");
  assert.equal(handles[1].frames[0].opacity, 0);
  assert.equal(handles[1].frames[1].opacity, 1);
  assert.equal(
    modeHost.style.opacity,
    "1",
    "Entry releases to its resting alpha",
  );
  assert.equal(modeHost.style.transform, "translateX(0px)");
  assert.equal(handles[1].options.duration, 280);
  await settle(handles[1]);
  await firstToolbar;
  assert.equal(
    handles.length,
    2,
    "Last target matching the incoming control does not replay",
  );
  assert.equal(modeHost.style.opacity, undefined);
  assert.equal(monthControl.style.opacity, undefined);
  assert.equal(toolbarSlot.dataset.activeFunction, "year");
  // Reproduce a React/native child refresh that resets hidden and opacity.
  // The real CSS gate still forces the entire inactive subtree to opacity zero.
  monthControl.hidden = false;
  element("batchToggle").hidden = false;
  monthControl.style.opacity = "1";
  assert.notEqual(
    toolbarSlot.dataset.activeFunction,
    monthControl.getAttribute("data-workspace-function"),
  );
  assert.ok(
    paintGates
      .get("month")
      .declarations.some(
        (decl) =>
          decl.prop === "opacity" && decl.value === "0" && decl.important,
      ),
  );
  await entry.renderToolbar();
  assert.equal(monthControl.hidden, true);
  assert.equal(
    toolbarSlot.children.length,
    2,
    "Toolbar animation must never clone either component",
  );
  model.yearMode = false;
  const returnToolbar = entry.renderToolbar();
  model.yearMode = true;
  const queuedToolbar = entry.renderToolbar();
  const beforeReturn = handles.length;
  assert.equal(queuedToolbar, returnToolbar);
  await settle(handles[beforeReturn - 1]);
  assert.equal(modeHost.hidden, true);
  assert.equal(monthControl.hidden, false);
  await settle(handles[beforeReturn]);
  assert.equal(
    handles.length,
    beforeReturn + 2,
    "The next exit starts only after the previous entry finishes",
  );
  await settle(handles[beforeReturn + 1]);
  await settle(handles[beforeReturn + 2]);
  await returnToolbar;
  assert.equal(modeHost.hidden, false);
  assert.equal(monthControl.hidden, true);
  assert.ok(handles.every((handle) => !handle.cancelled));
  const beforeEmpty = handles.length;
  model.analysisMode = true;
  const emptyToolbar = entry.renderToolbar();
  assert.equal(handles.length, beforeEmpty + 2);
  const dividerExit = handles.at(-1);
  assert.equal(dividerExit.node, toolbarDivider);
  assert.equal(dividerExit.frames[0].opacity, 1);
  assert.equal(dividerExit.frames[1].opacity, 0);
  assert.equal(dividerExit.frames[1].transform, "scaleY(0)");
  assert.equal(dividerExit.options.duration, 180);
  assert.equal(toolbarRegion.hidden, false);
  await settle(handles[beforeEmpty]);
  assert.equal(
    toolbarRegion.hidden,
    false,
    "The empty region stays painted until its separator finishes fading",
  );
  assert.equal(toolbarDivider.style.opacity, "0");
  await settle(dividerExit);
  await emptyToolbar;
  assert.equal(toolbarRegion.hidden, true);
  assert.equal(toolbarDivider.style.opacity, undefined);
  model.analysisMode = false;
  const refillToolbar = entry.renderToolbar();
  const dividerEntry = handles.at(-1);
  assert.equal(dividerEntry.node, toolbarDivider);
  assert.equal(dividerEntry.frames[0].opacity, 0);
  assert.equal(dividerEntry.frames[1].opacity, 1);
  assert.equal(dividerEntry.options.duration, 280);
  assert.equal(toolbarRegion.hidden, false);
  await settle(handles.at(-2));
  await settle(dividerEntry);
  await refillToolbar;
  assert.equal(toolbarDivider.style.opacity, undefined);
  assert.equal(toolbarDivider.style.transform, undefined);
  assert.equal(modeHost.hidden, false);
  document.hidden = true;
  model.yearMode = false;
  const instantMonth = entry.renderToolbar();
  model.yearMode = true;
  await Promise.all([instantMonth, entry.renderToolbar()]);
  assert.equal(toolbarSlot.dataset.activeFunction, "year");
  assert.equal(monthControl.hidden, true);
  assert.equal(modeHost.inert, false);
  document.hidden = false;
  element("yearCalendar").dataset.transitioning = "true";
  props.onChange("calendar");
  assert.equal(
    model.yearViewMode,
    "heatmap",
    "A mode request waits for an active year scatter",
  );
  assert.equal(
    modeHost.dataset.transitioning,
    undefined,
    "A waiter must not claim the same surface lock",
  );
  listeners.get("worktime:attendance-request")();
  delete element("yearCalendar").dataset.transitioning;
  await flush();
  assert.equal(model.yearViewMode, "heatmap");
  const modeEffects = [];
  const grid = element("yearCalendar");
  grid.getAnimations = () => {
    assert.equal(element("yearPage").style.opacity, undefined);
    assert.equal(grid.style.opacity, undefined);
    assert.equal(grid.classList.contains("is-mode-transition"), true);
    const effect = (transitionProperty, className) => {
      let finish;
      return {
        transitionProperty,
        effect: { target: new Element("span", { class: className }) },
        finished: new Promise((resolve) => {
          finish = resolve;
        }),
        finish: () => finish(),
      };
    };
    const shift = effect("transform", "year-day-number"),
      notes = effect("opacity", "year-detail-cell"),
      badge = effect("opacity", "year-day-badge"),
      ticker = effect("transform", "year-day-note-track"),
      watermark = effect("opacity"),
      background = effect("background-color");
    modeEffects.push({
      shift,
      notes,
      badge,
      watermark,
      background,
      finish() {
        shift.finish();
        notes.finish();
        badge.finish();
        watermark.finish();
        background.finish();
      },
    });
    return [shift, notes, badge, ticker];
  };
  element("yearWatermark").getAnimations = () => [modeEffects.at(-1).watermark];
  element("yearPage").getAnimations = () => [modeEffects.at(-1).background];
  const modes = () => modeEffects;
  const start = async (mode) => {
    props.onChange(mode);
    await new Promise(setImmediate);
  };
  let finishSourcePaint;
  app.ui.motion.afterCalendarPaint = () =>
    new Promise((resolve) => {
      finishSourcePaint = resolve;
    });
  props.onChange("calendar");
  assert.equal(grid.classList.contains("is-mode-transition"), true);
  assert.equal(
    grid.classList.contains("year-calendar-detail"),
    false,
    "Capture the source pose before applying target variables",
  );
  assert.equal(changes, 0);
  finishSourcePaint();
  delete app.ui.motion.afterCalendarPaint;
  await new Promise(setImmediate);
  assert.equal(
    changes,
    1,
    "Apply card destinations immediately so retained numbers can move smoothly",
  );
  assert.equal(element("yearPage").style.opacity, undefined);
  props.onChange("heatmap");
  props.onChange("calendar");
  assert.equal(modes().length, 1);
  await settle(modes()[0].notes);
  assert.equal(
    modeHost.dataset.transitioning,
    "true",
    "Note fade completion must not interrupt number movement",
  );
  assert.equal(modes().length, 1);
  await settle(modes()[0].shift);
  assert.equal(
    modeHost.dataset.transitioning,
    "true",
    "Number movement also waits for the watermark and background transition",
  );
  await settle(modes()[0].watermark);
  await settle(modes()[0].background);
  assert.equal(
    modeHost.dataset.transitioning,
    "true",
    "The badge fade also owns the mode queue",
  );
  await settle(modes()[0].badge);
  assert.equal(
    modes().length,
    1,
    "Matching final mode does not replay card motion",
  );
  assert.equal(modeHost.dataset.transitioning, undefined);
  assert.equal(
    grid.classList.contains("is-mode-transition"),
    true,
    "Finishing a mode releases the queue without invalidating every date's transition rules",
  );
  assert.equal(
    element("yearPage").classList.contains("is-year-mode-transition"),
    true,
  );
  await start("heatmap");
  props.onChange("calendar");
  await settle(modes()[1]);
  assert.equal(model.yearViewMode, "calendar");
  assert.equal(modes().length, 3);
  await settle(modes()[2]);
  assert.equal(changes, 3);
  let thumbReads = 0;
  modeHost.getAnimations = () => {
    thumbReads++;
    return [];
  };
  await start("heatmap");
  let pageComplete = false;
  const pageTask = props.onChange("calendar").then(() => {
    pageComplete = true;
  });
  assert.equal(
    pageComplete,
    false,
    "The business callback exposes its page completion promise",
  );
  await settle(modes()[3]);
  assert.equal(
    model.yearViewMode,
    "calendar",
    "The domain queue only handles page motion; shared Segmented owns the thumb",
  );
  assert.equal(thumbReads, 0);
  assert.equal(pageComplete, false);
  await settle(modes()[4]);
  await pageTask;
  assert.equal(pageComplete, true);
  await start("heatmap");
  props.onChange("calendar");
  listeners.get("worktime:attendance-request")();
  await settle(modes()[5]);
  assert.equal(model.yearViewMode, "heatmap");
  assert.equal(modeHost.dataset.transitioning, undefined);
  assert.equal(renders, 1, "All switches retain the prepared selector root");
  assert.ok(handles.every((handle) => !handle.cancelled));
  assert.equal(grid.classList.contains("is-mode-transition"), true);
  document.hidden = true;
  await start("calendar");
  assert.equal(model.yearViewMode, "calendar");
  assert.equal(modeHost.dataset.transitioning, undefined);
  assert.equal(
    grid.classList.contains("is-mode-transition"),
    false,
    "Hidden pages disarm retained transitions before changing mode",
  );
  await start("heatmap");
  document.hidden = false;
  grid.getAnimations = undefined;
  element("yearWatermark").getAnimations = undefined;
  element("yearPage").getAnimations = undefined;
  props.onChange("calendar");
  assert.equal(grid.classList.contains("year-calendar-detail"), true);
  await flush();
  assert.equal(
    grid.classList.contains("is-mode-transition"),
    true,
    "Timed fallback also preserves the resting paint rules",
  );
  assert.equal(modeHost.dataset.transitioning, undefined);
  assert.equal(element("yearPage").style.opacity, undefined);
  assert.equal(timers.size, 0);
  model.yearMode = false;
  entry.renderToolbar();
  assert.equal(grid.classList.contains("is-mode-transition"), false);
  assert.equal(
    element("yearPage").classList.contains("is-year-mode-transition"),
    false,
  );
  await settle(handles.at(-1));
  await settle(handles.at(-1));
  assert.equal(monthControl.hidden, false);
  entry.dispose();
  console.log(
    "Function toolbar: first-load hidden CSS, single live owner/effect, right exit/entry, transparent base, optional renderer coalescing and rapid latest-target requests verified without a browser.",
  );
}

async function verifyNavigation() {
  const nodes = new Map();
  const element = (id) => {
    if (!nodes.has(id)) {
      const node = new Element();
      node.getBoundingClientRect = () => {
        if (["monthPage", "yearPage"].includes(id))
          throw Error(
            "A prepared page switch must not measure calendar geometry",
          );
        return { height: 720 };
      };
      nodes.set(id, node);
    }
    return nodes.get(id);
  };
  const handles = [],
    preference = { matches: false };
  const pageMotions = [];
  const windowListeners = new Map();
  const activePageAnimations = new Map();
  let autoFinish = false,
    toolbarGate;
  const yearView = Promise.withResolvers();
  const app = {
    ui: {
      createEventScope: () => ({
        handler(node, event, fn) {
          node[event] = fn;
        },
        listen(node, event, fn, capture) {
          if (node === element("yearCalendar") && !capture) node[event] = fn;
          if (node === window) windowListeners.set(event, fn);
        },
      }),
      animationCompat: {
        preference: () => preference,
        listen() {},
        animate(node, frames, options, startTime) {
          let finish;
          const finished = new Promise((resolve) => {
            finish = resolve;
          });
          const handle = {
            finished,
            cancel() {
              this.cancelled = true;
              finish();
            },
            finish() {
              this.completed = true;
              finish();
            },
            node,
            position: 0,
            progress() {
              return this.position;
            },
            options,
            frames,
            startTime,
          };
          handles.push(handle);
          if (autoFinish) Promise.resolve().then(() => handle.finish());
          return handle;
        },
      },
      motion: {
        calendar: {
          analysisEnterDuration: 280,
          analysisLeaveDuration: 180,
          viewOverlapDuration: 0,
          pageNavigationDuration: 520,
          pageNavigationEasing: "cubic-bezier(0.4, 0, 0.2, 1)",
        },
        stop(node) {
          activePageAnimations.get(node)?.cancel();
          activePageAnimations.delete(node);
        },
        stopWithin() {},
        play() {},
        playEditorSurface() {},
        playYearCells(node, entering) {
          const handle = app.ui.animationCompat.animate(
            node,
            entering
              ? [{ opacity: 0 }, { opacity: 1 }]
              : [{ opacity: 1 }, { opacity: 0 }],
            { duration: entering ? 364 : 304 },
          );
          activePageAnimations.set(node, handle);
          handle.finished.then(() => {
            if (activePageAnimations.get(node) === handle)
              activePageAnimations.delete(node);
          });
          return handle;
        },
        playCalendarPage(node, direction, options) {
          pageMotions.push({ node, direction, options });
          this.stop(node);
          const {
            entering,
            fadeOnly,
            from,
            delay = 0,
            startTime,
            axis = "y",
            distance = 24,
            duration,
            easing,
            hold,
          } = options;
          const resting = fadeOnly
            ? { opacity: 1 }
            : { opacity: 1, transform: "none" };
          const shifted = fadeOnly
            ? { opacity: 0 }
            : {
                opacity: 0,
                transform: `${axis === "x" ? "translateX" : "translateY"}(${distance * direction * (entering ? 1 : -1)}px)`,
              };
          const handle = app.ui.animationCompat.animate(
            node,
            entering ? [from || shifted, resting] : [from || resting, shifted],
            {
              duration: duration ?? (entering ? 280 : 180),
              easing: easing ?? (entering ? "ease-out" : "ease-in"),
              delay,
            },
            startTime,
          );
          activePageAnimations.set(node, handle);
          if (!hold)
            handle.finished.then(() => {
              if (activePageAnimations.get(node) === handle)
                activePageAnimations.delete(node);
            });
          return handle;
        },
      },
    },
  };
  const document = {
    hidden: false,
    dispatchEvent() {},
    timeline: { currentTime: 100 },
    querySelector: element,
    querySelectorAll: () => [],
  };
  const frames = new Map(),
    timers = new Map();
  let frameId = 0;
  const window = {
    setTimeout(fn) {
      const id = ++frameId;
      timers.set(id, () => {
        timers.delete(id);
        fn();
      });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    requestAnimationFrame(fn) {
      frames.set(++frameId, fn);
      return frameId;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  };
  function paint() {
    const queued = [...frames.values()];
    frames.clear();
    for (const frame of queued) frame();
  }
  vm.runInNewContext(read("assets/js/controllers/navigation.js"), {
    WorkTimeApp: app,
    document,
    window,
    Event,
    getComputedStyle: () => ({
      opacity: "0.5",
      transform: "translateY(-12px)",
    }),
  });
  let editorRenders = 0,
    coldRenders = 0;
  let renders = 0,
    fullYearRenders = 0,
    completed = 0;
  const model = { yearMode: false, batchMode: false };
  const committedYears = [],
    summaries = [],
    reports = [];
  let footerHeld = false,
    footerPaint;
  let analysisReady;
  const sidebarPaints = [];
  element("calendarFoot").textContent = "month";
  const navigation = app.ui.createNavigationController({
    model,
    element,
    clock: { today: () => "2026-11-28" },
    core: { validDate: (value) => !Number.isNaN(Date.parse(value)) },
    actions: {
      prepareAnalysis: () => analysisReady,
      prepareYearView: () => yearView.promise,
      render({ renderSidebar } = {}) {
        renderSidebar?.(() => sidebarPaints.push(model.analysisMode));
        if (model.yearMode) fullYearRenders++;
        renders++;
      },
      renderYearToolbar() {
        return toolbarGate;
      },
      holdAttendanceFooter() {
        footerHeld = true;
        return () => {
          if (!footerHeld) return;
          footerHeld = false;
          footerPaint?.();
          footerPaint = null;
        };
      },
      renderCalendar() {
        coldRenders++;
        renders++;
      },
      renderAttendanceView() {
        renders++;
        const text = model.yearMode ? "year" : "month";
        const paint = () => {
          element("calendarFoot").textContent = text;
        };
        if (footerHeld) footerPaint = paint;
        else paint();
        element("monthPage").dataset.active = String(!model.yearMode);
        element("yearPage").dataset.active = String(model.yearMode);
        return true;
      },
      closeImport() {},
      closeSettings() {},
      renderEditor() {
        editorRenders++;
      },
      renderStats() {
        summaries.push(model.viewYear);
      },
      prepareYearEntry() {},
      renderYearNavigation({ deferDetails } = {}) {
        if (deferDetails)
          assert.equal(
            element(".calendar-footer").dataset.yearTransition,
            "leaving",
            "Year text and scale are exchanged behind the outgoing footer veil",
          );
        const year = model.viewYear;
        committedYears.push(year);
        grid.replaceChildren(month(year));
        if (deferDetails) return () => reports.push(year);
        reports.push(year);
      },
      prepareNeighboringYears() {},
    },
  });
  async function finishAttendanceTracks(from = 0) {
    // Main pages run together; the shared footer has one exit and one entry.
    for (let phase = 0; phase < 2; phase++) {
      for (const handle of handles.slice(from))
        if (!handle.completed && !handle.cancelled) handle.finish();
      await new Promise(setImmediate);
    }
  }
  const entering = navigation.transitionPage({
    direction: 1,
    sidebarTransition: true,
    yearTitle: true,
    update() {
      model.yearMode = true;
    },
    onComplete() {
      completed++;
    },
  });
  assert.equal(
    model.yearMode,
    true,
    "Prepare destination before fading the old page",
  );
  assert.equal(renders, 1);
  assert.equal(element("calendarFoot").textContent, "month");
  assert.equal(footerHeld, true);
  assert.equal(
    handles.length,
    4,
    "Exit and entry tracks are queued in the same task",
  );
  assert.equal(handles[0].node, element("monthPage"));
  assert.equal(handles[1].node, element("yearPage"));
  assert.equal(handles[0].options.duration, 180);
  assert.equal(handles[1].options.duration, 280);
  assert.equal(handles[1].options.delay, 180);
  assert.ok(handles.every((handle) => handle.startTime === undefined));
  assert.equal(handles[0].frames.at(-1).transform, "translateY(-24px)");
  assert.equal(handles[1].frames[0].transform, "translateY(24px)");
  assert.equal(
    element("monthPage").classList.contains("is-attendance-outgoing"),
    true,
  );
  assert.equal(element("panelContent").inert, false);
  handles[0].finish();
  await new Promise(setImmediate);
  assert.equal(
    renders,
    1,
    "No computation or render is scheduled at the invisible midpoint",
  );
  assert.equal(handles.length, 4, "Entry never waits for exit completion");
  for (const handle of handles.slice(2)) {
    assert.equal(handle.frames[0].opacity, 1);
    assert.equal(handle.frames[1].opacity, 0);
    assert.equal(handle.options.duration, 180);
    assert.ok(handle.frames.every((frame) => !("transform" in frame)));
  }
  await finishAttendanceTracks();
  await entering;
  assert.equal(element("calendarFoot").textContent, "year");
  assert.equal(footerHeld, false);
  assert.equal(handles.length, 6);
  assert.ok(
    handles.slice(4).every((handle) => handle.options.duration === 280),
  );
  assert.equal(completed, 1);
  assert.equal(element("panelContent").inert, false);
  assert.equal(
    element("monthPage").classList.contains("is-attendance-outgoing"),
    false,
  );
  assert.equal(
    element("panelContent").classList.contains("is-attendance-transition"),
    false,
  );

  autoFinish = true;
  for (let i = 0; i < 100; i++) {
    const before = handles.length;
    const target = !model.yearMode;
    const switching = navigation.transitionPage({
      yearTitle: target,
      update() {
        model.yearMode = target;
      },
    });
    assert.equal(model.yearMode, target);
    assert.equal(handles[before].options.duration, 180);
    assert.equal(handles[before + 1].options.duration, 280);
    assert.equal(handles[before + 1].options.delay, 180);
    await switching;
    assert.equal(element("panelContent").inert, false);
  }
  assert.equal(renders, 101);
  assert.equal(
    coldRenders,
    0,
    "100 prepared toggles never invoke full calendar rendering",
  );
  assert.equal(frames.size + timers.size, 0);
  autoFinish = false;
  handles.length = 0;
  const beforeCancel = renders;
  let finishToolbar;
  toolbarGate = new Promise((resolve) => {
    finishToolbar = resolve;
  });
  const returning = navigation.transitionPage({
    yearTitle: false,
    update() {
      model.yearMode = false;
    },
  });
  const exitingHandles = handles.slice();
  const reverse = navigation.transitionPage({
    yearTitle: true,
    update() {
      model.yearMode = true;
    },
  });
  assert.ok(exitingHandles.every((handle) => !handle.cancelled));
  assert.equal(
    handles.length,
    4,
    "A queued reverse cannot interrupt or restart the active animation",
  );
  assert.equal(model.yearMode, false);
  await finishAttendanceTracks();
  assert.equal(
    handles.length,
    6,
    "Page completion must also wait for the function-area entry",
  );
  finishToolbar();
  await new Promise(setImmediate);
  toolbarGate = null;
  assert.equal(handles.length, 10);
  assert.equal(
    handles[7].options.delay,
    180,
    "The queued view gets its complete original timeline",
  );
  assert.equal(handles[7].frames[0].opacity, 0);
  await finishAttendanceTracks(6);
  await Promise.all([returning, reverse]);
  assert.equal(model.yearMode, true);
  assert.equal(renders, beforeCancel + 2);
  assert.equal(element("panelContent").inert, false);
  for (const target of [false, true]) {
    let finishChrome;
    toolbarGate = new Promise((resolve) => {
      finishChrome = resolve;
    });
    const before = handles.length;
    const switching = navigation.transitionPage({
      yearTitle: target,
      update() {
        model.yearMode = target;
      },
    });
    await finishAttendanceTracks(before);
    const incoming = element(target ? "yearPage" : "monthPage");
    assert.equal(
      activePageAnimations.has(incoming),
      false,
      "The native entry fill is already released",
    );
    assert.equal(incoming.dataset.active, "true");
    assert.equal(
      incoming.classList.contains("is-attendance-incoming"),
      true,
      "Reproduce the interval before toolbar cleanup",
    );
    assert.equal(
      element("panelContent").classList.contains("is-attendance-preparing"),
      false,
    );
    verifyAttendancePaintHandoff();
    finishChrome();
    await switching;
    toolbarGate = null;
    assert.equal(incoming.classList.contains("is-attendance-incoming"), false);
    assert.equal(incoming.dataset.active, "true");
  }

  // Preparation retains the old footer. Its native exit, masked content handoff
  // and entry remain ordered even when painting preparation is delayed.
  for (const target of [false, true]) {
    let finishPreparation;
    app.ui.motion.afterCalendarPaint = () =>
      new Promise((resolve) => {
        finishPreparation = resolve;
      });
    element("yearLegend").classList.toggle("hidden", !target);
    element("yearLegend").classList.toggle("is-inactive", target);
    const before = handles.length;
    const oldText = element("calendarFoot").textContent;
    const switching = navigation.transitionPage({
      yearTitle: target,
      update() {
        assert.equal(
          element(".calendar-footer").dataset.attendanceTransition,
          "preparing",
          "Preparation retains the footer until its animated exit",
        );
        model.yearMode = target;
      },
    });
    assert.equal(
      handles.length,
      before,
      "Preparation has not installed effects",
    );
    assert.equal(
      element(".calendar-footer").dataset.attendanceTransition,
      "preparing",
    );
    assert.equal(element("calendarFoot").textContent, oldText);
    finishPreparation();
    await new Promise(setImmediate);
    assert.equal(
      element(".calendar-footer").dataset.attendanceTransition,
      "leaving",
    );
    const tracks = handles.slice(before);
    assert.equal(tracks.length, 3);
    assert.equal(tracks[2].frames[0].opacity, 1);
    assert.equal(tracks[2].frames[1].opacity, 0);
    assert.equal(element("calendarFoot").textContent, oldText);
    assert.ok(tracks.every((handle) => handle.node !== element("yearLegend")));
    tracks.forEach((handle) => handle.finish());
    await new Promise(setImmediate);
    assert.equal(
      element("calendarFoot").textContent,
      target ? "year" : "month",
    );
    assert.equal(
      element(".calendar-footer").dataset.attendanceTransition,
      "entering",
    );
    assert.equal(handles.length, before + 4);
    handles.at(-1).finish();
    await switching;
    assert.equal(
      element(".calendar-footer").dataset.attendanceTransition,
      undefined,
    );
    delete app.ui.motion.afterCalendarPaint;
  }
  element("yearLegend").classList.remove("hidden", "is-inactive");

  handles.length = 0;
  const beforeSame = renders;
  const sameRequests = [false, true, false].map((target) =>
    navigation.transitionPage({
      yearTitle: target,
      update() {
        model.yearMode = target;
      },
    }),
  );
  assert.equal(handles.length, 4);
  await finishAttendanceTracks();
  await Promise.all(sameRequests);
  assert.equal(
    handles.length,
    6,
    "Only the last destination is retained; matching the active view adds no animation",
  );
  assert.equal(renders, beforeSame + 1);

  model.yearMode = false;
  handles.length = 0;
  autoFinish = true;
  const beforeOrdinary = renders;
  const ordinary = navigation.transitionPage({ direction: 1, update() {} });
  assert.equal(
    renders,
    beforeOrdinary,
    "Other page transitions retain their exit animation",
  );
  assert.ok(handles.every((handle) => handle.options.duration === 180));
  assert.ok(handles.every((handle) => handle.startTime === 100));
  await ordinary;
  assert.equal(renders, beforeOrdinary + 1);
  app.ui.rightSidebarMotion = { run: () => Promise.resolve(false) };
  const unchanged = renders;
  await navigation.transitionPage({
    direction: 1,
    update() {
      assert.fail("Failed sidebar readiness cannot commit the page");
    },
  });
  assert.equal(renders, unchanged);
  assert.equal(element("panelContent").inert, false);
  delete app.ui.rightSidebarMotion;
  autoFinish = false;
  handles.length = 0;
  // Resize/navigation interruption settles once, without leaving inert content.
  const interrupted = navigation.transitionPage({
    yearTitle: true,
    update() {
      model.yearMode = true;
    },
  });
  const beforeSettle = renders;
  navigation.finishCalendarNavigation();
  await interrupted;
  assert.equal(
    renders,
    beforeSettle,
    "Interrupting never redraws an already prepared page",
  );
  assert.equal(element("panelContent").inert, false);
  document.hidden = true;
  handles.length = 0;
  await navigation.transitionPage({
    yearTitle: true,
    update() {
      model.yearMode = true;
    },
  });
  assert.equal(handles.length, 0);
  assert.equal(model.yearMode, true);
  summaries.length = 0;

  document.hidden = false;
  const grid = element("yearCalendar");
  const month = (year) =>
    new Element("section", { "data-year-month": year + "-01" });
  grid.replaceChildren(month(2026));
  grid.animate = () => {};
  element("calendar").animate = () => {};
  grid.cloneNode =
    grid.after =
    grid.getBoundingClientRect =
      () => {
        throw Error(
          "Year navigation must not clone, slide or measure the live grid",
        );
      };
  navigation.bind();
  model.month = "2026-11";
  model.viewYear = 2026;
  model.batchDays = new Set();
  model.returnMonth = model.month;
  model.yearMode = false;
  const coldYear = element("monthTitle").onclick();
  assert.equal(
    model.yearMode,
    false,
    "Keep the month until the year view is ready",
  );
  await element("monthTitle").onclick();
  yearView.resolve();
  await coldYear;
  assert.equal(
    model.yearMode,
    false,
    "Reversing a pending year view request keeps the month",
  );
  model.yearMode = true;
  // Click the real title twice while its exit is still running. The second
  // target must be based on the pending destination, not the visible model.
  const beforeTitleReverse = renders;
  autoFinish = true;
  const titleReturn = element("monthTitle").onclick();
  windowListeners.get("resize")();
  assert.equal(element("panelContent").inert, false);
  assert.ok(
    handles.slice(-4).every((handle) => !handle.cancelled),
    "Layout resize notifications must not erase the page animations",
  );
  const titleReverse = element("monthTitle").onclick();
  for (const handle of handles) handle.finish();
  await Promise.all([titleReturn, titleReverse]);
  autoFinish = false;
  assert.equal(model.yearMode, true);
  assert.equal(renders, beforeTitleReverse + 2);
  assert.equal(element("panelContent").inert, false);
  handles.length = 0;
  summaries.length = 0;
  const nextYear = element("nextMonth").onclick;
  const previousYear = element("prevMonth").onclick;
  const settle = async (handle) => {
    handle.finish();
    await new Promise(setImmediate);
  };
  nextYear();
  assert.equal(
    model.viewYear,
    2026,
    "Keep old dates until every old slot fades out",
  );
  assert.deepEqual(committedYears, []);
  element("yearViewToggle").dataset.transitioning = "true";
  paint();
  assert.equal(
    grid.dataset.transitioning,
    undefined,
    "Year navigation must wait without blocking an active mode change",
  );
  delete element("yearViewToggle").dataset.transitioning;
  for (const timer of [...timers.values()]) timer();
  await new Promise(setImmediate);
  assert.deepEqual(committedYears, []);
  assert.equal(handles.length, 1);
  assert.equal(grid.dataset.transitioning, "true");
  assert.equal(element(".calendar-footer").dataset.yearTransition, "leaving");
  const firstLeave = handles[0];
  nextYear();
  nextYear();
  previousYear();
  nextYear();
  assert.equal(
    handles.length,
    1,
    "Rapid year requests cannot interrupt the current scatter",
  );
  assert.ok(!firstLeave.cancelled);
  await settle(firstLeave);
  assert.deepEqual(committedYears, [2027]);
  assert.equal(handles.length, 2);
  assert.equal(element(".calendar-footer").dataset.yearTransition, "entering");
  await settle(handles[1]);
  assert.equal(handles.length, 3);
  assert.deepEqual(
    committedYears,
    [2027],
    "Wait for next exit before exchanging data",
  );
  await settle(handles[2]);
  assert.deepEqual(
    committedYears,
    [2027, 2029],
    "Intermediate queued years are coalesced",
  );
  await settle(handles[3]);
  assert.deepEqual(summaries, [2029]);
  assert.deepEqual(reports, [2029]);
  assert.equal(grid.dataset.transitioning, undefined);
  assert.equal(element(".calendar-footer").dataset.yearTransition, undefined);
  assert.equal(grid.inert, false);
  assert.ok(
    handles.every(
      (handle) =>
        handle.node === grid &&
        !handle.cancelled &&
        handle.frames.every((frame) => !("transform" in frame)),
    ),
  );
  assert.equal(model.month, "2029-11");
  const beforeSameYear = committedYears.length;
  handles.length = 0;
  previousYear();
  paint();
  nextYear();
  previousYear();
  await settle(handles[0]);
  await settle(handles[1]);
  assert.equal(
    committedYears.length,
    beforeSameYear + 1,
    "Last request matching the active year creates no extra scatter",
  );
  assert.equal(model.viewYear, 2028);
  for (const mode of ["heatmap", "calendar"]) {
    model.yearViewMode = mode;
    model.viewYear = 2030;
    model.month = model.returnMonth = "2030-06";
    handles.length = 0;
    const currentYear = element("todayButton").onclick;
    currentYear();
    paint();
    assert.equal(
      model.viewYear,
      2030,
      "Return to this year preserves the running scatter",
    );
    nextYear();
    currentYear();
    currentYear();
    assert.equal(
      handles.length,
      1,
      "Repeated current-year requests do not interrupt the active animation",
    );
    await settle(handles[0]);
    await settle(handles[1]);
    assert.equal(model.viewYear, 2026);
    assert.equal(
      model.yearMode,
      true,
      "Current-year command must never leave the annual page",
    );
    assert.equal(model.yearViewMode, mode);
    assert.equal(
      model.month,
      "2026-11",
      "Current-year command selects the current month across years",
    );
    assert.equal(model.returnMonth, model.month);
    assert.equal(
      handles.length,
      2,
      "Matching pending current-year requests need no additional animation",
    );
    model.month = model.returnMonth = "2026-06";
    const beforeMonthReset = summaries.length;
    currentYear();
    paint();
    await new Promise(setImmediate);
    assert.equal(model.month, "2026-11");
    assert.equal(model.returnMonth, model.month);
    assert.equal(summaries.length, beforeMonthReset + 1);
    assert.equal(handles.length, 2, "Resetting the month skips year animation");
    currentYear();
    paint();
    await new Promise(setImmediate);
    assert.equal(
      handles.length,
      2,
      "Already showing this year does not replay a scatter",
    );
  }
  // Restore the fixture's year for date selection assertions below.
  model.viewYear = 2029;
  model.month = model.returnMonth = "2029-11";

  const june = new Element("section", {
    class: "year-month",
    "data-year-month": "2029-06",
  });
  const date = new Element("button", { "data-year-date": "2029-06-09" });
  june.replaceChildren(date);
  grid.replaceChildren(june);
  grid.click({ target: date });
  assert.equal(model.month, "2029-06");
  assert.equal(model.returnMonth, model.month);
  assert.equal(model.yearMode, true);
  document.hidden = true;
  element("settingsPane").hidden = true;
  grid.querySelector = () => null;
  await grid.dblclick({ target: date });
  assert.equal(model.yearMode, false);
  assert.equal(model.selected, "2029-06-09");

  // Leaving before the scatter starts discards the pending year without
  // changing the working date or rebuilding an unchanged day editor.
  model.batchDays = new Set();
  model.returnMonth = model.month;
  await element("monthTitle").onclick();
  assert.equal(model.yearMode, true);
  const beforeEditor = editorRenders;
  document.hidden = false;
  nextYear();
  assert.equal(frames.size, 1);
  autoFinish = true;
  const returnToMonth = navigation.transitionYearView(false);
  assert.equal(model.yearMode, false);
  assert.equal(
    element("yearPage").classList.contains("is-attendance-outgoing"),
    true,
  );
  assert.equal(
    frames.size + timers.size,
    0,
    "Returning cancels stale year work",
  );
  await returnToMonth;
  assert.equal(model.yearMode, false);
  assert.equal(model.month, "2029-06");
  assert.equal(model.selected, "2029-06-09");
  assert.equal(editorRenders, beforeEditor);
  assert.equal(
    fullYearRenders,
    0,
    "Attendance year entry must skip the full workspace render",
  );

  for (const hidden of [false, true]) {
    document.hidden = hidden;
    model.month = "2028-02";
    model.selected = "2028-02-12";
    model.returnMonth = "2026-11";
    model.yearMode = false;
    model.analysisMode = true;
    model.yearViewMode = "calendar";
    model.batchDays = new Set(["2028-02-12"]);
    const beforeRenders = fullYearRenders;
    const beforeMotions = pageMotions.length;
    model.batchMode = true;
    await element("monthTitle").onclick();
    assert.equal(
      model.analysisMode,
      true,
      "Batch editing still blocks the title",
    );
    assert.equal(model.yearMode, false);
    model.batchMode = false;
    await element("monthTitle").onclick();
    assert.equal(
      model.analysisMode,
      false,
      "The title leaves monthly analysis",
    );
    assert.equal(model.yearMode, true);
    assert.equal(model.viewYear, 2028);
    assert.equal(model.yearViewMode, "heatmap");
    assert.equal(model.returnMonth, "2028-02");
    assert.equal(model.selected, "2028-02-12");
    assert.equal(model.batchDays.size, 0);
    assert.equal(
      fullYearRenders,
      beforeRenders + 1,
      "Analysis entry refreshes the workspace and persisted view",
    );
    assert.equal(
      pageMotions.length,
      beforeMotions,
      "Analysis entry must not animate the hidden monthly attendance page",
    );
    assert.equal(element("panelContent").inert, false);
    await element("monthTitle").onclick();
    assert.equal(model.yearMode, false);
    assert.equal(model.analysisMode, false);
    assert.equal(
      model.month,
      "2028-02",
      "Returning retains the analysis month",
    );
  }
  document.hidden = true;
  model.yearMode = true;
  model.month = "2027-01";
  model.returnMonth = "2026-11";
  element("settingsPane").hidden = false;
  await navigation.showAttendanceMonth();
  assert.equal(model.yearMode, false);
  assert.equal(model.month, "2026-11");
  assert.equal(element("settingsPane").hidden, false);

  model.analysisMode = false;
  let finishAnalysisLoad;
  analysisReady = new Promise((resolve) => {
    finishAnalysisLoad = resolve;
  });
  const cancelledAnalysis = navigation.transitionAnalysis(true);
  assert.equal(model.analysisMode, false, "a cold analysis view stays hidden");
  await navigation.transitionAnalysis(false);
  finishAnalysisLoad();
  await cancelledAnalysis;
  assert.equal(model.analysisMode, false, "a stale load cannot switch views");
  await navigation.transitionAnalysis(true);
  assert.equal(model.analysisMode, true, "a ready analysis view can open");
  await navigation.transitionAnalysis(false);
  assert.equal(model.analysisMode, false);

  // All six workspace routes finish the same exit before starting entry.
  document.hidden = false;
  autoFinish = false;
  const clockApp = { ui: {} };
  vm.runInNewContext(read("assets/js/motion.js"), {
    WorkTimeApp: clockApp,
    document: {
      hidden: false,
      querySelector: () => null,
      addEventListener() {},
      removeEventListener() {},
    },
  });
  app.ui.motion.calendar.workspace = clockApp.ui.motion.calendar.workspace;
  app.ui.animationCompat.animateHeld = app.ui.animationCompat.animate;
  const tick = () => new Promise(setImmediate);
  const timing = app.ui.motion.calendar.workspace;
  for (const [from, to, sign] of [
    ["calendar", "agenda", 1],
    ["agenda", "calendar", -1],
    ["calendar", "analysis", 1],
    ["analysis", "agenda", 1],
    ["agenda", "analysis", -1],
    ["analysis", "calendar", -1],
  ]) {
    const target = to === "analysis";
    const rightPage = target
      ? "analysisSidebar"
      : to === "agenda"
        ? "agendaDayDetails"
        : "dayEditor";
    handles.length = 0;
    sidebarPaints.length = 0;
    const exit = Promise.withResolvers();
    app.ui.rightSidebarMotion = {
      async run(page, commit, options) {
        assert.equal(page, rightPage);
        assert(!("modeDirection" in options));
        await Promise.all([options.ready, exit.promise]);
        if (options.valid()) commit();
      },
    };
    const switching =
      from === "analysis" || target
        ? navigation.transitionAnalysis(target, null, null, {
            fromAgenda: from === "agenda",
            rightPage,
          })
        : navigation.transitionPage({
            workspaceMode: from,
            rightPage,
            direction: sign,
            update() {},
          });
    await tick();
    const [outgoing, fade] = handles;
    assert.equal(
      outgoing.node,
      element(from === "analysis" ? "analysisPage" : "monthPage"),
    );
    assert.equal(outgoing.frames[1].transform, `translateX(${-24 * sign}px)`);
    assert.equal(outgoing.options.duration, timing.leave);
    assert.equal(outgoing.options.easing, timing.exitEase);
    assert.equal(fade.node, element("calendarFoot"));
    assert.deepEqual(fade.options, outgoing.options);
    assert.equal(fade.startTime, outgoing.startTime);
    fade.finish();
    await tick();
    assert.equal(handles.length, 2, "Footer alone cannot trigger entry");
    assert.equal(model.analysisMode, from === "analysis");
    outgoing.finish();
    await tick();
    assert.equal(model.analysisMode, target);
    assert.equal(outgoing.cancelled, true);
    assert.equal(
      handles[2].node,
      element(target ? "analysisPage" : "monthPage"),
    );
    assert.equal(handles[2].frames[0].transform, `translateX(${24 * sign}px)`);
    assert.equal(handles[2].options.duration, timing.enter);
    assert.equal(handles[2].options.easing, timing.enterEase);
    assert.equal(
      handles[2].startTime,
      undefined,
      "Entry must not be backdated",
    );
    assert.equal(handles[3].node, element("calendarFoot"));
    assert.deepEqual(handles[3].options, handles[2].options);
    assert.equal(handles[3].startTime, handles[2].startTime);
    assert.deepEqual(
      sidebarPaints,
      [],
      "The old editor stays mounted during its exit",
    );
    exit.resolve();
    await tick();
    assert.deepEqual(sidebarPaints, [target]);
    handles[2].finish();
    handles[3].finish();
    await switching;
    assert.deepEqual(
      sidebarPaints,
      [target],
      "Editor handoff happens only once",
    );
    delete app.ui.rightSidebarMotion;
    assert.equal(element("panelContent").inert, false);
  }
  handles.length = 0;
  model.yearMode = true;
  const fromYear = navigation.transitionAnalysis(true);
  await tick();
  assert.equal(handles[0].node, element("yearPage"));
  assert.equal(handles[2].node, element("yearLegend"));
  for (const handle of handles) {
    assert.equal(handle.options.duration, timing.leave);
    handle.finish();
  }
  await tick();
  assert.equal(handles[3].node, element("analysisPage"));
  assert.equal(handles[3].options.duration, timing.enter);
  handles[3].finish();
  handles[4].finish();
  await fromYear;
  assert.equal(model.yearMode, false);
  document.hidden = true;
  await navigation.transitionAnalysis(false);
  document.hidden = false;
  handles.length = 0;
  window.getComputedStyle = () => ({
    opacity: "0.65",
    transform: "translateX(-7px)",
  });
  const cancelled = navigation.transitionAnalysis(true);
  await tick();
  const recovery = navigation.interruptWorkspaceView("calendar");
  assert.equal(handles[2].frames[0].transform, "translateX(-7px)");
  assert.equal(handles[2].frames[0].opacity, "0.65");
  handles.forEach((handle) => handle.finish());
  await Promise.all([cancelled, recovery]);
  assert.equal(model.analysisMode, false);
  assert.equal(element("panelContent").inert, false);
  handles.length = 0;

  const toAgenda = navigation.transitionPage({
    workspaceMode: "calendar",
    rightPage: "agendaDayDetails",
    direction: 1,
    update() {},
  });
  handles[0].finish();
  handles[1].finish();
  await tick();
  assert.equal(handles[2].node, element("monthPage"));
  const toAnalysis = navigation.transitionAnalysis(true, null, null, {
    fromAgenda: true,
  });
  await tick();
  assert.equal(handles[4].node, element("monthPage"));
  assert.equal(handles[4].frames[0].opacity, "0.65");
  assert.equal(handles[4].frames[0].transform, "translateX(-7px)");
  handles[4].finish();
  handles[5].finish();
  await tick();
  handles.forEach((handle) => handle.finish());
  await Promise.all([toAgenda, toAnalysis]);
  assert.equal(model.analysisMode, true);
  assert.equal(element("panelContent").inert, false);
  document.hidden = true;
  await navigation.transitionAnalysis(false);
  document.hidden = false;
  handles.length = 0;

  const interruptedEntry = navigation.transitionAnalysis(true);
  await tick();
  handles[0].finish();
  handles[1].finish();
  await tick();
  assert.equal(model.analysisMode, true);
  const resumed = navigation.transitionAnalysis(false);
  await tick();
  assert.equal(handles[4].node, element("analysisPage"));
  assert.equal(handles[4].frames[0].opacity, "0.65");
  assert.equal(handles[4].frames[0].transform, "translateX(-7px)");
  handles[4].finish();
  handles[5].finish();
  await tick();
  assert.equal(handles[6].node, element("monthPage"));
  assert.equal(handles[6].frames[0].opacity, 0);
  handles.forEach((handle) => handle.finish());
  await Promise.all([interruptedEntry, resumed]);
  assert.equal(model.analysisMode, false);
  for (const name of ["monthPage", "analysisPage"])
    assert.equal(
      element(name).classList.contains("is-workspace-leaving"),
      false,
    );
  assert.equal(element("panelContent").inert, false);

  // Exercise the real sidebar queue with the calendar controller, including a
  // reverse request arriving before the first sidebar entry has completed.
  document.hidden = false;
  autoFinish = false;
  handles.length = 0;
  const sidebarFixture = fixture();
  const add = (parent, attributes) => {
    const node = new sidebarFixture.Node("div", attributes);
    parent.append(node);
    return node;
  };
  const editor = add(sidebarFixture.workspace, { class: "editor" });
  const content = add(editor, { id: "sidebarContent" });
  const dayEditor = add(content, { id: "dayEditor", "data-sidebar-page": "" });
  add(dayEditor, { "data-sidebar-motion-group": "" });
  add(dayEditor, { "data-sidebar-motion-group": "" });
  const yearReport = add(content, {
    id: "yearAnalysisSidebar",
    "data-sidebar-page": "",
  });
  add(yearReport, { "data-sidebar-motion-group": "" });
  yearReport.hidden = true;
  sidebarFixture.document.defaultView = sidebarFixture.window;
  sidebarFixture.document.documentElement = new sidebarFixture.Node("html");
  sidebarFixture.window.getComputedStyle = vm.runInContext(
    "getComputedStyle",
    sidebarFixture.context,
  );
  sidebarFixture.window.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  sidebarFixture.run("assets/js/ui/right-sidebar-motion.js");
  const sidebar = (app.ui.rightSidebarMotion =
    sidebarFixture.app.ui.createRightSidebarMotion(content));
  const liveSidebar = () =>
    sidebarFixture.effects.filter(({ cancelled }) => !cancelled);
  const finishSidebar = () =>
    liveSidebar().forEach((effect) => effect.finish());
  const switchBoth = (target) =>
    navigation.transitionPage({
      yearTitle: target,
      update() {
        model.yearMode = target;
        dayEditor.hidden = target;
        yearReport.hidden = !target;
      },
    });
  const nextPaint = () => new Promise(setImmediate);
  const toYear = switchBoth(true);
  const firstExit = handles[0];
  assert.equal(firstExit.node, element("monthPage"));
  assert.ok(
    liveSidebar().every((effect) => effect.startTime === firstExit.startTime),
  );
  assert.equal(
    liveSidebar().length,
    2,
    "Both columns start leaving immediately",
  );
  assert.equal(
    firstExit.options.duration,
    Math.max(
      ...liveSidebar().map(({ options }) => options.duration + options.delay),
    ),
    "Calendar fades through the last sidebar row",
  );
  assert.equal(model.yearMode, false);
  assert.equal(element("monthPage").inert, true);
  handles.forEach((handle) => handle.finish());
  await nextPaint();
  assert.equal(
    model.yearMode,
    false,
    "Calendar cannot commit before the sidebar exits",
  );
  assert.equal(
    firstExit.cancelled,
    undefined,
    "The outgoing drawing stays faded until commit",
  );
  finishSidebar();
  await nextPaint();
  assert.equal(model.yearMode, true);
  assert.equal(firstExit.cancelled, true);
  assert.ok(
    handles.some(
      (handle) => handle.node === element("yearPage") && !handle.completed,
    ),
  );
  assert.equal(
    liveSidebar().length,
    1,
    "Both entrances begin at the shared commit",
  );
  assert.equal(element("calendarFoot").textContent, "year");

  const waiting = handles.length;
  const yearEntry = liveSidebar()[0];
  const toMonth = switchBoth(false);
  for (const handle of handles.slice(0, waiting))
    if (!handle.completed && !handle.cancelled) handle.finish();
  await nextPaint();
  assert.equal(model.yearMode, true);
  assert.equal(yearEntry.cancelled, true);
  assert.equal(handles[waiting].node, element("yearPage"));
  assert.equal(liveSidebar().length, 1);
  finishSidebar();
  await nextPaint();
  assert.equal(
    model.yearMode,
    true,
    "Sidebar cannot commit before the calendar exits",
  );
  await finishAttendanceTracks(waiting);
  await Promise.all([toYear, toMonth]);
  assert.equal(model.yearMode, false);
  assert.ok(
    handles.some(
      (handle) =>
        handle.node === element("monthPage") && handle.frames[0].opacity === 0,
    ),
  );
  assert.equal(element("monthPage").inert, false);
  assert.equal(footerHeld, false);

  finishSidebar();
  await nextPaint();
  const forced = switchBoth(true);
  const cancelledExit = handles.at(-1);
  sidebar.finish();
  await finishAttendanceTracks();
  await forced;
  assert.equal(model.yearMode, true);
  assert.equal(cancelledExit.cancelled, true);
  assert.equal(element("yearPage").inert, false);
  assert.equal(
    element(".calendar-footer").dataset.attendanceTransition,
    undefined,
  );
  assert.deepEqual(liveSidebar(), []);
  sidebar.dispose();
  console.log(
    "Month/year transitions share the sidebar's exit start and entry handoff.",
  );
}

(async () => {
  verifyAttendancePaintHandoff();
  verifyYearModeStyles();
  await verifyPageMotion();
  await verifyNativeMotion();
  await verifyYearCellMotion();
  await verifyYearToolbar();
  await verifyNavigation();
  console.log(
    "Year motion: sequential 180ms exit/280ms entry, continuous number movement and independent note/background transitions, 12 independently shuffled sets of 42 stable slots, complete-animation/latest-target queues, thumb coordination, fallback and cleanup verified without a browser.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
