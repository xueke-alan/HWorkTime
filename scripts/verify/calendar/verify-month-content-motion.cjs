"use strict";

// Exercise the real navigation controller with measured DOM fixtures, without
// starting a browser. In particular, interrupted travel must release snapshots.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const contentSelector =
  ":scope > .daytime, :scope > .dayhours, :scope > .day-footer, .date-markers";
const columnDelays = [0, 12, 28, 48, 68, 84, 96];

function runtimeSource(file, target, module = false) {
  if (!process.argv.includes("--published"))
    return fs.readFileSync(path.join(root, "assets/js", file), "utf8");
  const bundle = module ? "date" : "view";
  const source = fs.readFileSync(
    path.join(root, `_site/assets/js/ui/${bundle}-runtime.min.js`),
    "utf8",
  );
  const ast = acorn.parse(source, { ecmaVersion: "latest" });
  let match;
  function visit(node, parents = []) {
    if (!node || typeof node !== "object" || match) return;
    if (
      node.type === "AssignmentExpression" &&
      source.slice(node.left.start, node.left.end) === target
    ) {
      match = module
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
  assert.ok(match, "Published runtime must contain " + target);
  return source.slice(match.start, match.end) + ";";
}

class Element {
  constructor(className = "", top = 0, height = 20) {
    this.className = className;
    this.rect = { left: 0, top, width: 140, height, bottom: top + height };
    this.children = [];
    this.removals = 0;
    this.dataset = {};
    this.attributes = new Map();
    const priorities = new Map();
    this.style = {
      setProperty(key, value, priority = "") {
        this[key] = String(value);
        priorities.set(key, priority);
      },
      getPropertyValue(key) {
        return this[key] || "";
      },
      getPropertyPriority: (key) => priorities.get(key) || "",
      removeProperty(key) {
        delete this[key];
        priorities.delete(key);
      },
    };
    this.classList = {
      contains: (name) => this.className.split(" ").includes(name),
      add: (name) => (this.className += " " + name),
      remove: (name) =>
        (this.className = this.className
          .split(" ")
          .filter((item) => item !== name)
          .join(" ")),
    };
    this.clientLeft = this.clientTop = 1;
  }
  getBoundingClientRect() {
    return { ...this.rect };
  }
  get firstChild() {
    return this.children[0] || null;
  }
  get lastElementChild() {
    return this.children.at(-1) || null;
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  animate() {}
  getAnimations() {
    return this.animations || [];
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement)
      if (
        /^\.[\w-]+$/.test(selector) &&
        node.classList.contains(selector.slice(1))
      )
        return node;
    return null;
  }
  all() {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
  contains(node) {
    return node === this || this.all().includes(node);
  }
  querySelectorAll(selector) {
    if (selector === "*") return this.all();
    if (selector === "[id]")
      return this.all().filter((node) => node.attributes.has("id"));
    if (selector === ":scope > .day")
      return this.children.filter((node) => node.classList.contains("day"));
    if (selector === ".day[data-agenda-week]")
      return this.all().filter((node) => node.dataset.agendaWeek);
    if (selector === ".day[data-date], .day[data-preview-date]")
      return this.all().filter(
        (node) =>
          node.classList.contains("day") &&
          (node.dataset.date || node.dataset.previewDate),
      );
    if (selector === ".calendar-weather-icon, .calendar-weather-outgoing")
      return this.all().filter(
        (node) =>
          node.classList.contains("calendar-weather-icon") ||
          node.classList.contains("calendar-weather-outgoing"),
      );
    if (selector === contentSelector)
      return [
        ...this.children.filter((node) =>
          ["daytime", "dayhours", "day-footer"].includes(node.className),
        ),
        ...this.all().filter((node) => node.classList.contains("date-markers")),
      ];
    if (
      selector ===
      ":scope > .calendar-weather-icon, :scope > .calendar-weather-outgoing"
    )
      return this.children.filter((node) =>
        ["calendar-weather-icon", "calendar-weather-outgoing"].includes(
          node.className,
        ),
      );
    if (selector === ".daynum small")
      return this.all().filter((node) => node.className === "small");
    if (/^\.[\w-]+$/.test(selector))
      return this.all().filter((node) =>
        node.classList.contains(selector.slice(1)),
      );
    return [];
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.remove();
      node.parentElement = this;
      this.children.push(node);
    }
  }
  after(node) {
    const parent = this.parentElement;
    node.remove();
    parent.children.splice(parent.children.indexOf(this) + 1, 0, node);
    node.parentElement = parent;
  }
  before(node) {
    const parent = this.parentElement;
    node.remove();
    parent.children.splice(parent.children.indexOf(this), 0, node);
    node.parentElement = parent;
  }
  replaceWith(node) {
    this.before(node);
    this.remove();
  }
  remove() {
    const parent = this.parentElement;
    if (parent) {
      this.removals++;
      parent.children.splice(parent.children.indexOf(this), 1);
    }
    this.parentElement = null;
  }
  cloneNode(deep = false) {
    const clone = new Element(this.className, this.rect.top, this.rect.height);
    clone.rect = { ...this.rect };
    clone.dataset = { ...this.dataset };
    clone.textContent = this.textContent;
    clone.attributes = new Map(this.attributes);
    for (const key of Object.keys(this.style))
      if (typeof this.style[key] !== "function")
        clone.style.setProperty(
          key,
          this.style[key],
          this.style.getPropertyPriority(key),
        );
    if (deep)
      clone.append(...this.children.map((child) => child.cloneNode(true)));
    return clone;
  }
}
function day(date, adjacent, top, height = 100) {
  const card = new Element("day" + (adjacent ? " adjacent" : ""), top, height);
  card.dataset[adjacent ? "previewDate" : "date"] = date;
  const number = new Element("daynum", top + 10, 20);
  number.append(new Element("number-text", top + 10, 18));
  if (adjacent) {
    const suffix = new Element("small");
    suffix.textContent = "11月";
    number.append(suffix);
  }
  const header = new Element("daytop", top + 10, 20);
  header.append(number, new Element("daykind", top + 10, 20));
  card.append(header);
  for (const [index, name] of ["daytime", "dayhours", "day-footer"].entries()) {
    if (adjacent && index > 0) continue;
    const field = new Element(
      name,
      name === "day-footer" ? top + height - 27 : top + 25 + index * 24,
    );
    field.textContent = adjacent
      ? "十三"
      : ["08:00 – 17:30", "8.00 h", "加班"][index];
    field.setAttribute("id", "source-" + name);
    card.append(field);
  }
  return card;
}
function fixture({ agenda = false, model = {} } = {}) {
  const host = new Element("month-page");
  const calendar = new Element("calendar", 0, 600);
  calendar.rect.width = 1022;
  calendar.offsetTop = 0;
  if (agenda)
    calendar.closest = (selector) =>
      selector === ".agenda-mode" ? host : null;
  host.append(calendar);
  const preference = { matches: false };
  const batches = [];
  const app = {
    ui: {
      createEventScope: () => ({}),
      animationCompat: {
        preference: () => preference,
        listen: () => () => {},
      },
    },
  };
  const document = {
    hidden: false,
    createElement: () => new Element(),
    querySelector: () => null,
    addEventListener() {},
    createRange() {
      let node;
      return {
        selectNodeContents: (target) => (node = target),
        getBoundingClientRect: () => node.rect,
      };
    },
  };
  vm.runInNewContext(
    runtimeSource("motion.js", "WorkTimeApp.ui.motion", true),
    { WorkTimeApp: app, document },
  );
  app.ui.motion.stop = app.ui.motion.stopWithin = () => {};
  app.ui.motion.animateCalendar = (plans) => {
    const handles = plans.map(() => {
      let resolve;
      const finished = new Promise((done) => (resolve = done));
      return { finished, cancel: resolve, complete: resolve };
    });
    batches.push({ plans, handles });
    return handles;
  };
  vm.runInNewContext(
    runtimeSource(
      "controllers/navigation.js",
      "WorkTimeApp.ui.createNavigationController",
    ),
    {
      WorkTimeApp: app,
      document,
      getComputedStyle: (node, pseudo) => {
        if (pseudo) {
          const paint = node.artwork?.[pseudo];
          return {
            content: paint ? '""' : "none",
            backgroundImage: paint?.background || "none",
            opacity: paint?.opacity || "0",
            getPropertyValue: (property) => paint?.[property] || "",
          };
        }
        const opacity = node.classList.contains("adjacent") ? "0.4" : "1";
        return {
          opacity,
          backgroundColor: node.backgroundColor || "rgb(255, 255, 255)",
          borderBottomWidth: "1px",
          [Symbol.iterator]: function* () {
            yield "color";
          },
          getPropertyValue: (property) =>
            node.paint?.[property] ||
            (property === "color" ? "rgb(30, 40, 50)" : ""),
        };
      },
    },
  );
  const controller = app.ui.createNavigationController({
    model,
    actions: { closeImport() {} },
    element: () => calendar,
  });
  function render(cards) {
    for (const child of [...calendar.children]) child.remove();
    calendar.append(...cards);
  }
  return {
    host,
    calendar,
    preference,
    batches,
    document,
    controller,
    render,
    motion: app.ui.motion.calendar,
  };
}
function verifyStyles() {
  const css = postcss.parse(
    fs.readFileSync(
      path.join(
        root,
        process.argv.includes("--published")
          ? "_site/assets/css/site.css"
          : "assets/css/calendar.css",
      ),
      "utf8",
    ),
  );
  const values = new Map();
  css.walkRules((rule) => {
    for (const selector of rule.selectors.map((value) =>
      value.replace(/\s*>\s*/g, ">"),
    )) {
      rule.walkDecls(({ prop, value }) =>
        values.set(selector + ":" + prop, value),
      );
      assert.ok(
        !selector.includes("#calendar") ||
          !selector.includes(".full-leave::before"),
        "Leave artwork must have the same anchor in ID-free snapshots",
      );
      assert.ok(
        !selector.includes(".day:has(.date-markers)") &&
          !selector.includes(".day:has(.dayhours)"),
        "Layout selectors only inspect the actual card's own regions",
      );
    }
  });
  assert.equal(values.get(".calendar-month-column:position"), "absolute");
  assert.equal(values.get(".calendar-month-column:overflow"), "clip");
  assert.equal(values.get(".calendar-month-column:contain"), "layout paint");
  assert.equal(
    values.get("body .workspace .calendar:not(.year-calendar):overflow-y"),
    "auto",
  );
  assert.equal(
    values.get(
      "body .workspace .calendar-navigation-columns>.calendar:overflow",
    ),
    undefined,
    "Switching never changes live scrollbar geometry",
  );
  assert.equal(values.get(".month-page:position"), "relative");
  assert.equal(values.get(".month-page:overflow"), "clip");
  assert.equal(
    values.get(
      ".calendar-navigation-columns>#calendar .date-marker-track:animation-play-state",
    ),
    "paused",
  );
  assert.equal(
    values.get(".day.full-leave::before:background-position"),
    "bottom left",
  );
  const insets = values.get(".day.full-leave::before:inset").split(/\s+/);
  assert.deepEqual(insets.slice(0, 2), ["auto", "auto"]);
  assert.deepEqual(insets.slice(2).map(parseFloat), [0.5, 0.5]);
}

function monthGrid(month, height = 600, scroll = 0) {
  const start = new Date(month + "-01T00:00:00Z");
  const lead = (start.getUTCDay() + 6) % 7;
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const weeks = Math.ceil((lead + end.getUTCDate()) / 7);
  const row = (height - 14 - (weeks - 1) * 7) / weeks;
  start.setUTCDate(start.getUTCDate() - lead);
  const cards = Array.from({ length: weeks * 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    const card = day(
      key,
      key.slice(0, 7) !== month,
      Math.floor(index / 7) * (row + 7) - scroll,
      row,
    );
    for (const node of [card, ...card.all()])
      node.rect.left += (index % 7) * 147;
    card.querySelector(".daynum").textContent = String(date.getUTCDate());
    card.querySelector(".daykind").textContent = "工作日 " + (index + 1);
    const footer = card.querySelector(".day-footer");
    if (footer) {
      const tag = new Element("pill");
      tag.textContent = "全天请假";
      footer.append(tag);
    }
    if (key.endsWith("-15")) {
      card.classList.add("full-leave");
      card
        .querySelector(".daytop")
        .append(new Element("date-markers", card.rect.top + 12, 18));
    }
    return card;
  });
  return { cards, weeks };
}
function setPage(f, page, height = 600) {
  f.calendar.rect.height = height;
  f.calendar.rect.bottom = f.calendar.rect.top + height;
  f.calendar.dataset.weeks = String(page.weeks);
  f.render(page.cards);
}
function near(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) < 1e-6,
    `${message}: ${actual} versus ${expected}`,
  );
}
const dateKey = (card) => card.dataset.date || card.dataset.previewDate;
function snapshotFacts(page) {
  return new Map(
    page.cards.map((card) => [
      dateKey(card),
      {
        rect: { ...card.rect },
        fields: [
          "daynum",
          "daykind",
          "daytime",
          "dayhours",
          "day-footer",
          "date-markers",
        ].flatMap((name) => {
          const node = card.querySelector("." + name);
          return node
            ? [{ name, rect: { ...node.rect }, text: node.textContent }]
            : [];
        }),
      },
    ]),
  );
}
function checkLayer(layer, group, source, parent, viewport, label) {
  assert.ok(layer.classList.contains("calendar"));
  assert.ok(layer.classList.contains("calendar-navigation-copy"));
  assert.equal(layer.inert, true);
  assert.equal(layer.getAttribute("aria-hidden"), "true");
  assert.equal(layer.querySelectorAll("[id]").length, 0);
  assert.equal(
    layer.style.overflow,
    "clip",
    "The original viewport crop moves with its month, including scrolled short windows",
  );
  assert.equal(layer.children.length, group.length);
  for (const copy of layer.children) {
    const expected = source.get(dateKey(copy));
    assert.ok(expected);
    assert.equal(copy.style.height, expected.rect.height + "px");
    assert.equal(copy.style.width, expected.rect.width + "px");
    const baseX =
      parent.left +
      parent.clientLeft +
      parseFloat(viewport.style.left) +
      parseFloat(copy.style.left);
    const baseY =
      parent.top +
      parent.clientTop +
      parseFloat(viewport.style.top) +
      parseFloat(layer.style.top) +
      parseFloat(copy.style.top);
    near(baseX, expected.rect.left, label + " card x");
    near(baseY, expected.rect.top, label + " card y");
    for (const field of expected.fields) {
      const node = copy.querySelector("." + field.name);
      assert.ok(node, label + " keeps " + field.name);
      assert.equal(
        node.textContent,
        field.text,
        label + " keeps the captured text",
      );
      // One column transform applies to every descendant; no local date/tag
      // coordinate compensation or font-layout change happens during travel.
      for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
        const shift = 601 * progress;
        near(
          baseX + node.rect.left - copy.rect.left,
          field.rect.left,
          label + " " + field.name + " x",
        );
        near(
          baseY + shift + node.rect.top - copy.rect.top,
          field.rect.top + shift,
          label + " " + field.name + " y",
        );
      }
    }
  }
}

function progressAt(time, timing) {
  const x = Math.max(0, Math.min(1, (time - timing.delay) / timing.duration));
  const [a, b, c, d] = timing.easing.match(/[\d.]+/g).map(Number);
  const value = (t, first, second) =>
    3 * (1 - t) ** 2 * t * first + 3 * (1 - t) * t ** 2 * second + t ** 3;
  let low = 0,
    high = 1;
  for (let i = 0; i < 40; i++) {
    const t = (low + high) / 2;
    if (value(t, a, c) < x) low = t;
    else high = t;
  }
  return value((low + high) / 2, b, d);
}

async function verifyColumns() {
  for (const months of [
    ["2027-02", "2027-03"],
    ["2026-07", "2026-08"],
    ["2026-08", "2026-09"],
    ["2027-01", "2027-02"],
    ["2026-11", "2026-12"],
    ["2026-12", "2027-01"],
    ["2028-02", "2028-03"],
  ]) {
    for (const direction of [1, -1]) {
      for (const scroll of [0, 75]) {
        const f = fixture();
        const order = direction > 0 ? months : [...months].reverse();
        const before = monthGrid(order[0], 600, scroll),
          after = monthGrid(order[1], 600, scroll);
        const oldFacts = snapshotFacts(before),
          newFacts = snapshotFacts(after);
        setPage(f, before);
        const parent = {
          ...f.host.rect,
          clientLeft: f.host.clientLeft,
          clientTop: f.host.clientTop,
        };
        const originalStyle = f.calendar.getAttribute("style");
        let completed = 0;
        f.controller.animateCalendarNavigation(
          direction,
          () => {
            assert.equal(f.calendar.dataset.calendarTravel, "month");
            setPage(f, after);
            // A reused React date can change its text/metrics during reconciliation.
            // The old drawing must already be independent of those changes.
            for (const card of before.cards)
              card.querySelector(".daykind").textContent =
                "changed after capture";
          },
          () => completed++,
        );
        assert.ok(f.calendar.parentElement === f.host);
        assert.equal(f.calendar.removals, 0);
        assert.equal(f.calendar.style.height, undefined);
        assert.equal(f.calendar.style.width, undefined);
        assert.equal(f.calendar.dataset.calendarTravel, undefined);
        const columns = f.host.querySelectorAll(".calendar-month-column");
        const { plans, handles } = f.batches[0];
        assert.equal(columns.length, 7);
        assert.equal(
          plans.length,
          14,
          "Exactly two whole-layer effects per column, independent of card and tag counts",
        );
        for (const viewport of columns) {
          const column = Number(viewport.dataset.column);
          const [oldLayer, newLayer] = viewport.children;
          const oldPlan = plans.find((plan) => plan.element === oldLayer);
          const newPlan = plans.find((plan) => plan.element === newLayer);
          assert.equal(oldLayer.dataset.weeks, String(before.weeks));
          assert.equal(newLayer.dataset.weeks, String(after.weeks));
          checkLayer(
            oldLayer,
            before.cards.filter((_, index) => index % 7 === column),
            oldFacts,
            parent,
            viewport,
            "old",
          );
          checkLayer(
            newLayer,
            after.cards.filter((_, index) => index % 7 === column),
            newFacts,
            parent,
            viewport,
            "new",
          );
          assert.equal(oldPlan.options, newPlan.options);
          assert.equal(newPlan.options.duration, 420);
          assert.equal(
            newPlan.options.delay,
            columnDelays[direction > 0 ? column : 6 - column],
          );
          assert.equal(newPlan.options.fill, "both");
          assert.equal(newPlan.frames[0].opacity, 0);
          assert.equal(newPlan.frames[1].opacity, 1);
          assert.equal(
            newPlan.frames[0].transform,
            `translateY(${direction * 601}px)`,
          );
          assert.equal(
            oldPlan.frames[1].transform,
            `translateY(${-direction * 601}px)`,
          );
          assert.equal(
            oldLayer.style.transform,
            oldPlan.frames[1].transform,
            "Released old effects stay completely outside the crop",
          );
          assert.equal(newLayer.style.transform, "translateY(0px)");
          const lastFrame = progressAt(516 - 1000 / 60, oldPlan.options);
          assert.ok(
            direction > 0 ? 600 - 601 * lastFrame <= 0 : 601 * lastFrame >= 600,
            "The last frame contains no residual old-card edge",
          );
          for (const [index, card] of after.cards.entries())
            if (index % 7 === column)
              assert.equal(card.style.visibility, "hidden");
        }
        assert.equal(
          Math.max(
            ...plans.map((plan) => plan.options.duration + plan.options.delay),
          ),
          516,
        );
        const first = direction > 0 ? 0 : 6;
        handles[first * 2].complete();
        handles[first * 2 + 1].complete();
        await new Promise(setImmediate);
        assert.equal(columns[first].parentElement, null);
        for (const [index, card] of after.cards.entries())
          assert.equal(
            card.style.visibility || "",
            index % 7 === first ? "" : "hidden",
            "Handoff is per column, without a global last-frame redraw",
          );
        assert.equal(completed, 0);
        handles.forEach((handle) => handle.complete());
        await new Promise(setImmediate);
        assert.equal(completed, 1);
        assert.equal(
          f.host.querySelectorAll(".calendar-month-column").length,
          0,
        );
        assert.equal(
          f.host.classList.contains("calendar-navigation-columns"),
          false,
        );
        assert.equal(f.calendar.removals, 0);
        assert.equal(f.calendar.getAttribute("style"), originalStyle);
        assert.ok(after.cards.every((card) => !card.style.visibility));
        f.controller.finishCalendarNavigation();
        assert.equal(completed, 1);
      }
    }
  }
}

async function verifyInterruption() {
  const f = fixture();
  setPage(f, monthGrid("2026-11"));
  let completed = 0;
  f.controller.animateCalendarNavigation(
    1,
    () => setPage(f, monthGrid("2026-12")),
    () => completed++,
  );
  const oldColumns = f.host.querySelectorAll(".calendar-month-column");
  const previousLive = [...f.calendar.children];
  f.controller.animateCalendarNavigation(
    -1,
    () => setPage(f, monthGrid("2026-11")),
    () => completed++,
  );
  const columns = f.host.querySelectorAll(".calendar-month-column");
  assert.ok(oldColumns.every((column) => column.parentElement === null));
  assert.ok(previousLive.every((card) => !card.style.visibility));
  assert.equal(completed, 1);
  await new Promise(setImmediate);
  assert.equal(
    f.host.querySelectorAll(".calendar-month-column").length,
    columns.length,
    "Stale completion cannot clear replacement columns",
  );
  f.controller.finishCalendarNavigation();
  await new Promise(setImmediate);
  assert.equal(completed, 2);
  assert.equal(f.calendar.removals, 0);
  assert.ok(f.calendar.children.every((card) => !card.style.visibility));
  assert.equal(f.host.children.length, 1);
}

async function verifyDifferentPageHeights() {
  for (const direction of [1, -1]) {
    for (const [oldHeight, newHeight] of [
      [600, 780],
      [780, 600],
      [600.5, 780.25],
    ]) {
      const f = fixture();
      setPage(f, monthGrid("2026-11", oldHeight), oldHeight);
      const next = monthGrid("2026-12", newHeight);
      next.cards[0].style.setProperty("visibility", "visible", "important");
      f.controller.animateCalendarNavigation(direction, () =>
        setPage(f, next, newHeight),
      );
      const { plans, handles } = f.batches[0];
      const distance = direction > 0 ? oldHeight + 1 : -(newHeight + 1);
      for (let i = 0; i < plans.length; i += 2) {
        assert.equal(
          plans[i].frames[1].transform,
          `translateY(${-distance}px)`,
        );
        assert.equal(
          plans[i + 1].frames[0].transform,
          `translateY(${distance}px)`,
        );
        for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
          const oldTop = -distance * progress;
          const newTop = distance * (1 - progress);
          near(
            direction > 0
              ? newTop - (oldTop + oldHeight)
              : oldTop - (newTop + newHeight),
            1,
            "Different page heights must not open a large gap between columns",
          );
        }
      }
      handles.forEach((handle) => handle.complete());
      await new Promise(setImmediate);
      assert.equal(
        next.cards[0].style.getPropertyValue("visibility"),
        "visible",
      );
      assert.equal(
        next.cards[0].style.getPropertyPriority("visibility"),
        "important",
      );
      assert.equal(f.calendar.removals, 0);
    }
  }
}

async function verifySnapshotPaint() {
  const f = fixture();
  const before = monthGrid("2026-11");
  const active = before.cards[0].querySelector(".daynum");
  active.paint = { transform: "matrix(1, 0, 0, 1, 0, -7)", opacity: "0.6" };
  f.calendar.animations = [
    {
      effect: {
        target: active,
        getKeyframes: () => [
          { transform: "none", opacity: 0 },
          { transform: "translateY(-10px)", opacity: 1 },
        ],
      },
    },
  ];
  setPage(f, before);
  f.controller.animateCalendarNavigation(1, () => {
    f.calendar.animations = [];
    setPage(f, monthGrid("2026-12"));
  });
  const first = f.host
    .querySelectorAll(".calendar-month-column")[0]
    .children[0].children[0].querySelector(".daynum");
  assert.equal(
    first.style.transform,
    active.paint.transform,
    "A running digit strip keeps its painted pose in the old snapshot",
  );
  assert.equal(first.style.opacity, "0.6");
  f.controller.finishCalendarNavigation();
  await new Promise(setImmediate);
}

function verifyWeatherOwnership() {
  const calendar = new Element("calendar");
  const host = new Element("month-page calendar-navigation-columns");
  host.append(calendar);
  calendar.append(day("2026-11-28", false, 0));
  const app = {
    ui: {
      animationCompat: {
        preference: () => ({ matches: false }),
        listen: () => () => {},
        animate() {
          assert.fail(
            "Weather must not run a separate reveal during month travel",
          );
        },
        decode() {
          assert.fail("The column reveal owns new weather visibility");
        },
      },
    },
    services: {
      preferences: {
        page: { state: { weatherDays: 5 }, subscribe: () => () => {} },
      },
    },
    i18n: { city: (value) => value, message: (value) => value },
  };
  const document = {
    hidden: false,
    createElement: () => new Element(),
    addEventListener() {},
    removeEventListener() {},
  };
  vm.runInNewContext(
    runtimeSource(
      "calendar-weather.js",
      "WorkTimeApp.ui.createCalendarWeather",
    ),
    { WorkTimeApp: app, document },
  );
  const weather = app.ui.createCalendarWeather({
    calendar,
    weather: {
      snapshot: () => ({
        city: { name: "Test" },
        record: { daily: [{ date: "2026-11-28", weatherCode: 0 }] },
      }),
      weatherText: () => "Clear",
      subscribe: () => () => {},
      setDemand() {},
    },
    weatherUI: { iconFor: () => "clear-day", resumeImages() {} },
    now: () => new Date("2026-11-28T00:00:00Z"),
    businessDate: () => "2026-11-28",
  });
  weather.refresh();
  const picture = calendar.querySelector(".calendar-weather-icon");
  assert.ok(picture);
  assert.ok(
    !picture.style.opacity,
    "Weather reaches its resting appearance before the month drawing is captured",
  );
  weather.dispose();
}

async function verifyFallbacks() {
  const systemPreference = fixture();
  setPage(systemPreference, monthGrid("2026-11"));
  systemPreference.preference.matches = true;
  systemPreference.controller.animateCalendarNavigation(1, () =>
    setPage(systemPreference, monthGrid("2026-12")),
  );
  assert.equal(systemPreference.batches.length, 1);
  systemPreference.controller.finishCalendarNavigation();

  for (const state of ["hidden", "unavailable", "still", "zero"]) {
    const f = fixture();
    setPage(f, monthGrid("2026-11"));
    if (state === "hidden") f.document.hidden = true;
    if (state === "unavailable") f.calendar.animate = undefined;
    if (state === "zero") f.calendar.rect.height = 0;
    let completed = 0;
    f.controller.animateCalendarNavigation(
      state === "still" ? 0 : 1,
      () => setPage(f, monthGrid("2026-12")),
      () => completed++,
    );
    assert.equal(f.batches.length, 0);
    assert.equal(completed, 1);
    assert.equal(f.host.querySelectorAll(".calendar-month-column").length, 0);
    assert.ok(f.calendar.children.every((card) => !card.style.visibility));
  }
  const f = fixture();
  setPage(f, monthGrid("2026-11"));
  assert.throws(
    () =>
      f.controller.animateCalendarNavigation(1, () => {
        throw Error("render failed");
      }),
    /render failed/,
  );
  assert.equal(f.calendar.dataset.calendarTravel, undefined);
  assert.equal(f.host.classList.contains("calendar-navigation-columns"), false);
  assert.ok(f.calendar.children.every((card) => !card.style.visibility));
}

async function verifyOtherViews() {
  for (const [agenda, axis] of [
    [true, "x"],
    [true, "y"],
    [false, "x"],
  ]) {
    const f = fixture({ agenda });
    const before = day("2026-12-01", false, 0),
      after = day("2027-01-01", false, 0);
    before.dataset.agendaWeek = after.dataset.agendaWeek = "true";
    f.render([before]);
    f.controller.animateCalendarNavigation(
      1,
      () => f.render([after]),
      undefined,
      { axis },
    );
    const { plans, handles } = f.batches[0];
    assert.equal(plans.length, 2);
    assert.equal(plans[1].element, f.calendar);
    assert.ok(
      plans.every(
        (plan) =>
          plan.options.delay === undefined && plan.options.duration === 520,
      ),
    );
    handles.forEach((handle) => handle.complete());
    await new Promise(setImmediate);
    assert.ok(f.calendar.parentElement === f.host);
  }
  for (const direction of [1, -1]) {
    const f = fixture({ agenda: true });
    f.calendar.classList.add("agenda-week-view");
    const dates = ["2026-12-01", "2026-12-02", "2026-12-03"];
    const rows = (start) =>
      dates.slice(start, start + 2).map((date, index) => {
        const card = day(date, false, index * 300);
        card.dataset.agendaWeek = date;
        return card;
      });
    f.render(rows(direction > 0 ? 0 : 1));
    f.controller.animateCalendarNavigation(direction, () =>
      f.render(rows(direction > 0 ? 1 : 0)),
    );
    const { plans } = f.batches[0];
    assert.equal(plans.length, 2);
    assert.ok(plans[0].element.style.clipPath.startsWith("inset("));
    assert.equal(
      plans[1].frames[0].transform,
      `translateY(${direction * 300}px)`,
    );
    assert.equal(plans[1].options.duration, 320);
    f.controller.finishCalendarNavigation();
    await new Promise(setImmediate);
  }
  for (const model of [{ yearMode: true }, { analysisMode: true }]) {
    const f = fixture({ model });
    let completed = 0;
    f.controller.animateCalendarNavigation(
      1,
      () => f.render([day("2026-12-01", false, 0)]),
      () => completed++,
    );
    assert.equal(f.batches.length, 0);
    assert.equal(completed, 1);
  }
}

async function verify() {
  verifyStyles();
  const { motion } = fixture();
  assert.equal(motion.monthNavigationDuration, 420);
  assert.deepEqual(Array.from(motion.monthColumnDelays), columnDelays);
  await verifyColumns();
  await verifyInterruption();
  await verifyDifferentPageHeights();
  await verifySnapshotPaint();
  verifyWeatherOwnership();
  await verifyFallbacks();
  await verifyOtherViews();
  console.log(
    "Seven coherent month columns: stable header/data/tag geometry across 4/5/6-week months, frozen paint, complete content fade, scrollbar/crop safety, per-column handoff, interruption and fallback verified without a browser" +
      (process.argv.includes("--published") ? " against _site." : "."),
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
