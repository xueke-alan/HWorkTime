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
const columnDelays = [0, 12, 26, 42, 58, 72, 84];
const monthLandingTime = 540;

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
    if (selector === ".agenda-card-items, .agenda-week-lane, .timetable-scroll")
      return this.all().filter((node) =>
        node.classList.contains("agenda-week-lane"),
      );
    if (selector === ".agenda-week-lane .agenda-chip[hidden]")
      return this.all().filter(
        (node) => node.hidden && node.classList.contains("agenda-chip"),
      );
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
  number.rect.left = 9;
  number.rect.width = 22;
  number.append(new Element("daynum-text", top + 10, 18));
  const dateSlot = new Element("day-date", top + 10, 20);
  dateSlot.append(number);
  if (adjacent) {
    const suffix = new Element("small");
    suffix.textContent = "11月";
    dateSlot.append(suffix);
  }
  const header = new Element("daytop", top + 10, 20);
  const kind = new Element("daykind", top + 11, 18);
  kind.rect.left = 80;
  kind.rect.width = 50;
  header.append(dateSlot, kind);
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
    if (name === "daytime") {
      const lunar = new Element("day-lunar", top + 32, 15);
      lunar.rect.left = 104;
      lunar.rect.width = 26;
      field.append(lunar);
    }
    card.append(field);
  }
  return card;
}
function fixture({
  agenda = false,
  model = {},
  core,
  random = Math.random,
} = {}) {
  const host = new Element("month-page");
  const calendar = new Element("calendar", 0, 600);
  const elements = new Map([
    ["calendar", calendar],
    ["settingsPane", { hidden: true }],
  ]);
  function element(id) {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  }
  calendar.rect.width = 1022;
  calendar.offsetTop = 0;
  if (agenda)
    calendar.closest = (selector) =>
      selector === ".agenda-mode" ? host : null;
  host.append(calendar);
  const preference = { matches: false };
  const batches = [];
  const frames = [];
  function effect(element, held) {
    let resolve;
    const finished = new Promise((done) => (resolve = done));
    const handle = {
      held,
      finished,
      cancel() {
        handle.cancelled = true;
        handle.attachedAtCancellation = host.contains(element);
        resolve();
      },
      complete: resolve,
    };
    return handle;
  }
  const app = {
    ui: {
      createEventScope: () => ({
        listen() {},
        handler(node, type, callback) {
          node[type] = callback;
        },
      }),
      animationCompat: {
        preference: () => preference,
        listen: () => () => {},
        animate: (element) => effect(element, false),
        animateHeld: (element) => effect(element, true),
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
    {
      WorkTimeApp: app,
      document,
      requestAnimationFrame: (draw) => frames.push(draw),
    },
  );
  app.ui.motion.stop = app.ui.motion.stopWithin = () => {};
  const animateCalendar = app.ui.motion.animateCalendar;
  app.ui.motion.animateCalendar = (plans, options) => {
    const handles = animateCalendar(plans, options);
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
      window: {},
      Math: Object.assign(Object.create(Math), { random }),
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
    core,
    model,
    clock: { today: () => model.today },
    actions: { closeImport() {}, render() {} },
    element,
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
    element,
    controller,
    render,
    motion: app.ui.motion.calendar,
    paintFrame() {
      for (const draw of frames.splice(0)) draw();
    },
  };
}

function verifyMonthEditorDate() {
  const app = { domain: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "assets/js/domain/time.js"), "utf8"),
    { WorkTimeApp: app },
  );
  const model = {
    month: "2026-12",
    today: "2026-12-03",
    selected: "2026-12-01",
    calendarSelected: "2026-12-01",
    batchDays: new Set(),
  };
  const { controller, document, element } = fixture({
    model,
    core: app.domain.time,
  });
  document.hidden = true;
  controller.bind();
  model.schedulePreview = { schedule: null, start: null, end: null };
  for (const id of ["prevMonth", "nextMonth", "todayButton", "monthTitle"]) {
    element(id).onclick();
    assert.equal(model.month, "2026-12", id);
    assert.equal(model.calendarSelected, "2026-12-01", id);
    assert.equal(Boolean(model.yearMode), false, id);
  }
  model.schedulePreview = null;
  for (const [button, date] of [
    ["prevMonth", "2026-11-01"],
    ["prevMonth", "2026-10-01"],
    ["nextMonth", "2026-11-01"],
    ["nextMonth", "2026-12-01"],
    ["nextMonth", "2027-01-01"],
    ["prevMonth", "2026-12-01"],
    ["todayButton", "2026-12-03"],
    ["prevMonth", "2026-11-01"],
    ["todayButton", "2026-12-03"],
  ]) {
    element(button).onclick();
    assert.equal(model.month, date.slice(0, 7));
    assert.equal(model.selected, date, "Editor follows the visible month");
    assert.equal(
      model.calendarSelected,
      button === "todayButton" ? date : null,
    );
  }
}

function verifyStyles() {
  // Batch editing rules are shipped separately from the startup styles.
  const styles = process.argv.includes("--published")
    ? ["_site/assets/css/site.css", "_site/assets/css/batch-view.css"]
    : ["assets/css/calendar.css"];
  const css = postcss.parse(
    styles
      .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
      .join("\n"),
  );
  const values = new Map();
  css.walkRules((rule) => {
    for (const selector of rule.selectors.map((value) =>
      value
        .replace(/\s*>\s*/g, ">")
        .replace(/\s+/g, " ")
        .replace(/,\s*/g, ","),
    )) {
      rule.walkDecls(({ prop, value }) =>
        values.set(selector + ":" + prop, value),
      );
      assert.ok(
        !selector.includes("#calendar") ||
          !rule.nodes.some(({ value }) =>
            /(?:full-leave-beach|overtime)\.svg/.test(value ?? ""),
          ),
        "Leave and overtime artwork must match in ID-free snapshots",
      );
      assert.ok(
        !selector.includes(".day:has(.date-markers)") &&
          !selector.includes(".day:has(.dayhours)"),
        "Layout selectors only inspect the actual card's own regions",
      );
    }
  });
  assert.equal(values.get(".calendar-month-column:position"), "absolute");
  assert.equal(
    values.get(".workspace:not(.agenda-mode) .calendar .day-lunar:grid-column"),
    "2",
  );
  assert.equal(
    values.get(
      ".calendar-month-shared-face :is(.daynum,.daykind,.day-lunar):transform-origin",
    ),
    "0 0",
  );
  assert.equal(values.get(".calendar-month-column:overflow"), "clip");
  assert.equal(values.get(".calendar-month-column:contain"), "layout paint");
  assert.equal(
    values.get(
      ".calendar-navigation-columns>#calendar.calendar-month-covered:opacity",
    ),
    "0",
  );
  assert.equal(values.get(".calendar-month-shared:isolation"), "isolate");
  assert.equal(
    values.get(".calendar-month-shared:contain"),
    "size layout paint",
  );
  assert.equal(values.get(".calendar-month-shared:will-change"), "transform");
  assert.equal(
    values.get(
      "body .workspace .calendar.calendar-month-shared-face:will-change",
    ),
    "opacity",
  );
  assert.equal(values.get(".calendar-month-shared-face>.day:inset"), "0");
  assert.equal(
    values.get(".calendar-month-shared-face:last-child:mix-blend-mode"),
    "plus-lighter",
  );
  assert.equal(
    values.get("body .workspace .calendar:not(.year-calendar):overflow-y"),
    "auto",
  );
  assert.equal(
    values.get(
      "body .calendar .date-markers.date-marker-spacer:pointer-events",
    ),
    "none",
  );
  assert.equal(
    values.get("body .calendar.is-batch-editing .worktime-corner:opacity"),
    "0",
  );
  const weather = ":is(.calendar-weather-icon,.calendar-weather-outgoing)";
  assert.equal(
    values.get(`.calendar .day>${weather}:filter`),
    undefined,
    "Weather does not animate a filter on each picture",
  );
  assert.equal(
    values.get(`.calendar.is-batch-editing .day>${weather} img:opacity`),
    "0",
  );
  assert.equal(
    values.get(".panel-content>:is(.month-page,.year-page):will-change"),
    undefined,
  );
  assert.match(
    values.get(
      ".panel-content>.month-page:is(.is-attendance-incoming,.is-attendance-outgoing):will-change",
    ),
    /^transform,\s*opacity$/,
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
  assert.match(
    values.get("body .calendar .day.full-leave:background"),
    /full-leave-beach\.svg["']?\) center 70%\s*\/\s*cover no-repeat padding-box$/,
    "Leave artwork stays in the card background below the inset shadow",
  );
  assert.equal(
    values.get(".day.full-leave::before:background-image"),
    undefined,
    "Leave artwork must not cover the selection shadow from a pseudo-element",
  );
  assert.match(
    values.get(
      "body .calendar .day:is(.planned-overtime-day,.rest-overtime):not(.full-leave):background",
    ),
    /overtime\.svg["']?\) center bottom\s*\/\s*100% auto\s+no-repeat padding-box$/,
    "Overtime artwork scales with the card width and stays anchored to the bottom",
  );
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
          "day-lunar",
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

function checkSharedCard({
  viewport,
  key,
  oldFacts,
  newFacts,
  plans,
  parent,
  direction,
}) {
  const [oldLayer, newLayer, mover] = viewport.children;
  const [oldFace, newFace] = mover.children;
  const old = oldFacts.get(key).rect;
  const next = newFacts.get(key).rect;
  assert.equal(mover.className, "calendar-month-shared");
  assert.equal(mover.children.length, 2);
  for (const [face, layer, facts] of [
    [oldFace, oldLayer, oldFacts],
    [newFace, newLayer, newFacts],
  ]) {
    assert.equal(face.dataset.weeks, layer.dataset.weeks);
    assert.equal(face.getAttribute("aria-hidden"), "true");
    assert.equal(face.querySelectorAll("[id]").length, 0);
    assert.equal(face.children.length, 1);
    const [card] = face.children;
    assert.equal(dateKey(card), key);
    assert.ok(layer.children.every((day) => dateKey(day) !== key));
    for (const { name, text } of facts.get(key).fields)
      assert.equal(card.querySelector("." + name)?.textContent, text);
  }
  const [exit, enter, move, fadeOut, fadeIn] = [
    oldLayer,
    newLayer,
    mover,
    oldFace,
    newFace,
  ].map((element) => plans.find((plan) => plan.element === element));
  assert.ok(
    [enter, move, fadeOut, fadeIn].every(
      (plan) => plan.options === exit.options,
    ),
  );
  assert.equal(fadeOut.frames[0].opacity, 1);
  assert.equal(fadeOut.frames[1].opacity, 0);
  assert.equal(fadeIn.frames[0].opacity, 0);
  assert.equal(fadeIn.frames[1].opacity, 1);
  assert.equal(
    exit.frames.at(-1).opacity,
    0,
    "Scrolled old rows fade before handoff",
  );
  assert.equal(oldLayer.style.opacity, "0");
  assert.equal(oldFace.style.opacity, "0");
  assert.equal(newFace.style.opacity, "1");
  for (const plan of [exit, enter, move, fadeOut, fadeIn])
    for (const frame of plan.frames)
      assert.ok(
        Object.keys(frame).every((key) =>
          ["transform", "opacity", "offset"].includes(key),
        ),
        "Month travel must not animate layout properties, including on the last shared row",
      );
  const scaled = old.width !== next.width || old.height !== next.height;
  const translation = `translate(${old.left - next.left}px, ${old.top - next.top}px)`;
  assert.equal(
    move.frames[0].transform,
    scaled
      ? translation +
          ` scale(${old.width / next.width}, ${old.height / next.height})`
      : translation,
  );
  assert.equal(
    move.frames[1].transform,
    scaled ? "translate(0px, 0px) scale(1, 1)" : "translate(0px, 0px)",
  );
  for (const dimension of ["width", "height"]) {
    near(
      parseFloat(mover.style[dimension]),
      next[dimension],
      "fixed destination layout",
    );
    if (scaled)
      near(
        parseFloat(oldFace.style[dimension]),
        old[dimension],
        "source snapshot keeps its original layout",
      );
  }
  if (scaled)
    assert.equal(
      oldFace.style.transform,
      `scale(${next.width / old.width}, ${next.height / old.height})`,
    );
  // Convert each label to a fraction of its own card. Both faces occupy the
  // same mover, so equal fractions mean equal painted bounds at every sample.
  for (const name of ["daynum", "daykind", "day-lunar"]) {
    const geometry = [
      [oldFace, oldFacts, old],
      [newFace, newFacts, next],
    ].map(([face, facts, card]) => {
      const label = facts
        .get(key)
        .fields.find((field) => field.name === name).rect;
      const plan = plans.find(
        ({ element }) => element === face.querySelector("." + name),
      );
      if (plan) assert.equal(plan.options, move.options);
      return [0, 1].map((i) => {
        const [dx, dy, sx, sy] = plan
          ? plan.frames[i].transform
              .match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)
              .map(Number)
          : [0, 0, 1, 1];
        return [
          (label.left - card.left + dx) / card.width,
          (label.top - card.top + dy) / card.height,
          (label.width * sx) / card.width,
          (label.height * sy) / card.height,
        ];
      });
    });
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      const [outgoing, incoming] = geometry.map(([start, end]) =>
        start.map((value, i) => value + (end[i] - value) * progress),
      );
      outgoing.forEach((value, i) =>
        near(value, incoming[i], name + " bounds during crossfade"),
      );
    }
  }
  near(
    parent.top +
      parent.clientTop +
      parseFloat(viewport.style.top) +
      parseFloat(mover.style.top),
    next.top,
    "shared card lands at the target top",
  );
  near(
    parent.left +
      parent.clientLeft +
      parseFloat(viewport.style.left) +
      parseFloat(mover.style.left),
    next.left,
    "shared card lands at the target left",
  );

  const startShift = parseFloat(enter.frames[0].transform.slice(11));
  const endShift = parseFloat(exit.frames.at(-1).transform.slice(11));
  const neighboringOld = oldFacts.get(
    dateKey(oldLayer.children.at(direction > 0 ? -1 : 0)),
  ).rect;
  const neighboringNew = newFacts.get(
    dateKey(newLayer.children.at(direction > 0 ? 0 : -1)),
  ).rect;
  for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
    const sharedTop = old.top + (next.top - old.top) * progress;
    const sharedBottom = old.bottom + (next.bottom - old.bottom) * progress;
    const outgoingShift = endShift * progress;
    const incomingShift = startShift * (1 - progress);
    near(
      direction > 0
        ? sharedTop - neighboringOld.bottom - outgoingShift
        : neighboringOld.top + outgoingShift - sharedBottom,
      7,
      "Outgoing rows keep their gap to the single moving card",
    );
    near(
      direction > 0
        ? neighboringNew.top + incomingShift - sharedBottom
        : sharedTop - neighboringNew.bottom - incomingShift,
      7,
      "Incoming rows keep their gap to the single moving card",
    );
  }
}

async function verifyColumns() {
  for (const months of [
    ["2026-06", "2026-07"],
    ["2026-09", "2026-10"],
    ["2027-02", "2027-03"],
    ["2026-07", "2026-08"],
    ["2026-08", "2026-09"],
    ["2027-01", "2027-02"],
    ["2026-11", "2026-12"],
    ["2026-11", "2027-01"],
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
        const overlap = [...oldFacts.keys()].filter((date) =>
          newFacts.has(date),
        );
        assert.ok(overlap.length === 0 || overlap.length === 7);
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
        assert.ok(handles.every((handle) => handle.held));
        assert.equal(columns.length, 7);
        if (before.weeks === after.weeks)
          assert.equal(
            plans.length,
            (overlap.length ? 5 : 2) * 7,
            "Matching heading geometry needs no corrective animations",
          );
        for (const viewport of columns) {
          const column = Number(viewport.dataset.column);
          const [oldLayer, newLayer] = viewport.children;
          const commonDate = overlap[column];
          assert.equal(viewport.children.length, commonDate ? 3 : 2);
          const oldPlan = plans.find((plan) => plan.element === oldLayer);
          const newPlan = plans.find((plan) => plan.element === newLayer);
          assert.equal(oldLayer.dataset.weeks, String(before.weeks));
          assert.equal(newLayer.dataset.weeks, String(after.weeks));
          checkLayer(
            oldLayer,
            before.cards.filter(
              (card, index) =>
                index % 7 === column && dateKey(card) !== commonDate,
            ),
            oldFacts,
            parent,
            viewport,
            "old",
          );
          checkLayer(
            newLayer,
            after.cards.filter(
              (card, index) =>
                index % 7 === column && dateKey(card) !== commonDate,
            ),
            newFacts,
            parent,
            viewport,
            "new",
          );
          assert.equal(oldPlan.options, newPlan.options);
          assert.equal(newPlan.options.fill, "both");
          assert.equal(newPlan.frames[0].opacity, 0);
          const fadeEnd = newPlan.frames[1];
          assert.equal(fadeEnd.offset, 0.75);
          assert.equal(fadeEnd.opacity, 1);
          assert.equal(fadeEnd.transform, undefined);
          assert.equal(newPlan.frames.at(-1).opacity, 1);
          assert.equal(newPlan.frames.at(-1).transform, "translateY(0px)");
          if (order[0] === "2026-11" && order[1] === "2026-12" && !scroll) {
            const lastRow = after.cards[after.cards.length - 7 + column].rect;
            const travel = parseFloat(newPlan.frames[0].transform.slice(11));
            const firstVisible =
              1 - (f.calendar.rect.bottom - lastRow.top) / travel;
            const fullyVisible =
              1 - (f.calendar.rect.bottom - lastRow.bottom) / travel;
            assert.ok(
              firstVisible / fadeEnd.offset > 0.95,
              "The entering bottom row is already nearly opaque",
            );
            assert.ok(
              fadeEnd.offset < fullyVisible,
              "The bottom row finishes fading before it clears the crop",
            );
          }
          if (commonDate) {
            checkSharedCard({
              viewport,
              key: commonDate,
              oldFacts,
              newFacts,
              plans,
              parent,
              direction,
            });
          } else {
            assert.equal(
              newPlan.frames[0].transform,
              `translateY(${direction * 601}px)`,
            );
            assert.equal(
              oldPlan.frames[1].transform,
              `translateY(${-direction * 601}px)`,
            );
            const lastFrame = progressAt(
              monthLandingTime - 1000 / 60,
              oldPlan.options,
            );
            assert.ok(
              600 - 601 * lastFrame <= 0,
              "The last frame contains no residual old-card edge",
            );
          }
          assert.equal(
            oldLayer.style.transform,
            oldPlan.frames.at(-1).transform,
            "Released effects keep the ending position",
          );
          assert.equal(newLayer.style.transform, "translateY(0px)");
        }
        assert.equal(f.calendar.inert, true);
        assert.ok(f.calendar.classList.contains("calendar-month-covered"));
        assert.ok(
          after.cards.every((card) => !card.style.visibility),
          "Covering the live grid does not restyle individual cards",
        );
        assert.ok(
          plans.every(
            ({ options }) =>
              options.duration + options.delay === monthLandingTime,
          ),
          "Staggered paths and fades share one landing time",
        );
        const columnTimings = columns.map(
          ({ firstChild }) =>
            plans.find(({ element }) => element === firstChild).options,
        );
        assert.deepEqual(
          columnTimings.map(({ delay }) => delay).sort((a, b) => a - b),
          columnDelays,
          "Every start delay is assigned to exactly one column",
        );
        const first = columnTimings.findIndex(({ delay }) => delay === 0);
        const early = columnTimings[first];
        const late = columnTimings.find(
          ({ delay }) => delay === columnDelays.at(-1),
        );
        assert.ok(
          progressAt(monthLandingTime * 0.1, early) < 0.06,
          "The first column eases into motion",
        );
        assert.ok(progressAt(columnDelays[3], early) > 0);
        near(
          progressAt(columnDelays[3], late),
          0,
          "The last column keeps its delayed start",
        );
        const tail = monthLandingTime - (3 * 1000) / 60;
        assert.ok(progressAt(tail, early) < 1 && progressAt(tail, late) < 1);
        assert.ok(
          (progressAt(tail, early) - progressAt(tail, late)) * 601 < 2,
          "Three frames before landing, the start offsets differ by less than two pixels over a full page of travel",
        );
        near(progressAt(monthLandingTime, early), 1, "First column lands");
        near(progressAt(monthLandingTime, late), 1, "Last column lands");
        const firstHandles = handles.filter((_, index) =>
          columns[first].contains(plans[index].element),
        );
        firstHandles.slice(0, -1).forEach((handle) => handle.complete());
        await new Promise(setImmediate);
        assert.equal(columns[first].parentElement, f.host);
        firstHandles.at(-1).complete();
        await new Promise(setImmediate);
        assert.equal(columns[first].parentElement, f.host);
        assert.notEqual(columns[first].style.opacity, "0");
        assert.ok(firstHandles.every((handle) => !handle.cancelled));
        assert.equal(f.calendar.inert, true);
        assert.ok(f.calendar.classList.contains("calendar-month-covered"));
        assert.equal(completed, 0);
        handles.forEach((handle) => handle.complete());
        await new Promise(setImmediate);
        assert.equal(completed, 0);
        assert.ok(after.cards.every((card) => !card.style.visibility));
        assert.ok(columns.every((column) => column.style.opacity === "0"));
        assert.ok(!f.calendar.classList.contains("calendar-month-covered"));
        assert.ok(!f.calendar.inert);
        f.paintFrame();
        assert.ok(columns.every((column) => column.parentElement === f.host));
        assert.ok(handles.every((handle) => !handle.cancelled));
        f.paintFrame();
        await new Promise(setImmediate);
        assert.equal(completed, 1);
        assert.ok(
          handles.every(
            (handle) => handle.cancelled && !handle.attachedAtCancellation,
          ),
        );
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

async function verifyInterruption(afterHandoff) {
  let randomValue = 0.9;
  const f = fixture({ random: () => randomValue });
  setPage(f, monthGrid("2026-11"));
  let completed = 0;
  f.controller.animateCalendarNavigation(
    1,
    () => setPage(f, monthGrid("2026-12")),
    () => completed++,
  );
  const oldColumns = f.host.querySelectorAll(".calendar-month-column");
  const delays = (batch, columns) =>
    columns.map(
      ({ firstChild }) =>
        batch.plans.find(({ element }) => element === firstChild).options.delay,
    );
  assert.deepEqual(delays(f.batches[0], oldColumns), columnDelays);
  const previousLive = [...f.calendar.children];
  if (afterHandoff) {
    f.batches[0].handles.forEach((handle) => handle.complete());
    await new Promise(setImmediate);
    assert.ok(oldColumns.every((column) => column.style.opacity === "0"));
    f.paintFrame();
  }
  randomValue = 0.5;
  f.controller.animateCalendarNavigation(
    -1,
    () => {
      assert.ok(!f.calendar.classList.contains("calendar-month-covered"));
      setPage(f, monthGrid("2026-11"));
    },
    () => completed++,
  );
  const columns = f.host.querySelectorAll(".calendar-month-column");
  assert.deepEqual(
    delays(f.batches[1], columns),
    [0, 72, 12, 58, 26, 84, 42],
    "A replacement transition shuffles its start order again",
  );
  assert.ok(oldColumns.every((column) => column.parentElement === null));
  assert.ok(previousLive.every((card) => !card.style.visibility));
  assert.equal(completed, 1);
  f.paintFrame();
  await new Promise(setImmediate);
  assert.equal(
    f.host.querySelectorAll(".calendar-month-column").length,
    columns.length,
    "Stale completion cannot clear replacement columns",
  );
  f.controller.finishCalendarNavigation();
  await new Promise(setImmediate);
  assert.equal(completed, 2);
  assert.ok(!f.calendar.classList.contains("calendar-month-covered"));
  assert.equal(f.calendar.removals, 0);
  assert.ok(f.calendar.children.every((card) => !card.style.visibility));
  assert.equal(f.host.children.length, 1);
}

function verifyPartiallyVisibleSharedWeek() {
  for (const direction of [1, -1]) {
    const f = fixture();
    const months =
      direction > 0 ? ["2026-11", "2026-12"] : ["2026-12", "2026-11"];
    const before = monthGrid(months[0]);
    const after = monthGrid(months[1]);
    const boundary =
      direction > 0 ? before.cards.slice(-7) : before.cards.slice(0, 7);
    boundary[0].rect.width = 0;
    const clone = boundary[0].cloneNode.bind(boundary[0]);
    boundary[0].cloneNode = (deep) => {
      assert.equal(deep, false, "Zero-sized cards omit their contents");
      return clone(deep);
    };
    setPage(f, before);
    f.controller.animateCalendarNavigation(direction, () => setPage(f, after));
    const columns = f.host.querySelectorAll(".calendar-month-column");
    for (const [index, column] of columns.entries()) {
      const [oldLayer, newLayer, mover] = column.children;
      const key = dateKey(boundary[index]);
      const layers = [oldLayer, newLayer, mover].filter((layer) =>
        layer?.querySelectorAll(".day").some((card) => dateKey(card) === key),
      );
      assert.deepEqual(layers, [index === 0 ? newLayer : mover]);
    }
    f.controller.finishCalendarNavigation();
  }
}

async function verifyDifferentPageHeights() {
  for (const direction of [1, -1]) {
    for (const [oldHeight, newHeight] of [
      [600, 780],
      [780, 600],
      [600.5, 780.25],
    ]) {
      const f = fixture();
      const months =
        direction > 0 ? ["2027-02", "2027-03"] : ["2027-03", "2027-02"];
      setPage(f, monthGrid(months[0], oldHeight), oldHeight);
      const next = monthGrid(months[1], newHeight);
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

async function verifyResizedSharedWeek() {
  for (const direction of [1, -1]) {
    const f = fixture();
    const months =
      direction > 0 ? ["2026-11", "2026-12"] : ["2026-12", "2026-11"];
    const before = monthGrid(months[0], 600.5, 40);
    const after = monthGrid(months[1], 780.25, 75);
    for (const card of after.cards) {
      card.rect.left += 1.5;
      card.rect.width -= 3;
      // A wrapped day type shifts both right-hand labels on a narrow card.
      card.querySelector(".daykind").rect.top += 16;
      card.querySelector(".day-lunar").rect.top += 16;
    }
    setPage(f, before, 600.5);
    f.controller.animateCalendarNavigation(direction, () =>
      setPage(f, after, 780.25),
    );
    const { plans, handles } = f.batches[0];
    const oldFacts = snapshotFacts(before);
    const newFacts = snapshotFacts(after);
    const sharedDates = [
      "2026-11-30",
      ...Array.from({ length: 6 }, (_, i) => "2026-12-0" + (i + 1)),
    ];
    const columns = f.host.querySelectorAll(".calendar-month-column");
    const parent = {
      ...f.host.rect,
      clientLeft: f.host.clientLeft,
      clientTop: f.host.clientTop,
    };
    assert.equal(columns.length, sharedDates.length);
    for (const [index, viewport] of columns.entries())
      checkSharedCard({
        viewport,
        key: sharedDates[index],
        oldFacts,
        newFacts,
        plans,
        parent,
        direction,
      });
    handles.forEach((handle) => handle.complete());
    await new Promise(setImmediate);
    assert.ok(after.cards.every((card) => !card.style.visibility));
  }
}

async function verifySnapshotPaint() {
  const f = fixture();
  const before = monthGrid("2026-11");
  const query = f.calendar.querySelectorAll.bind(f.calendar);
  f.calendar.querySelectorAll = (selector) => {
    assert.notEqual(
      selector,
      "*",
      "Snapshot sampling skips unanimated descendants",
    );
    return query(selector);
  };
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

function verifyBatchedOverlaySetup() {
  const f = fixture();
  const append = f.host.append.bind(f.host);
  const borderReads = { clientTop: 0, clientLeft: 0 };
  let attachments = 0;
  for (const border of Object.keys(borderReads))
    Object.defineProperty(f.host, border, {
      get() {
        assert.equal(
          attachments,
          0,
          "Read host geometry before inserting layers",
        );
        borderReads[border]++;
        return 1;
      },
    });
  f.host.append = (...layers) => {
    attachments++;
    assert.equal(layers.length, 7);
    assert.ok(layers.every((layer) => layer.children.length === 3));
    append(...layers);
  };
  setPage(f, monthGrid("2026-11"));
  f.controller.animateCalendarNavigation(1, () =>
    setPage(f, monthGrid("2026-12")),
  );
  assert.deepEqual(borderReads, { clientTop: 1, clientLeft: 1 });
  assert.equal(attachments, 1);
  f.controller.finishCalendarNavigation();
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
  calendar.classList.add("is-schedule-preview");
  weather.refresh();
  assert.equal(calendar.querySelector(".calendar-weather-icon"), null);
  calendar.classList.remove("is-schedule-preview");
  weather.refresh();
  assert.ok(calendar.querySelector(".calendar-weather-icon"));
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

  const backgrounded = fixture();
  setPage(backgrounded, monthGrid("2026-11"));
  backgrounded.controller.animateCalendarNavigation(1, () =>
    setPage(backgrounded, monthGrid("2026-12")),
  );
  backgrounded.document.hidden = true;
  backgrounded.batches[0].handles.forEach((handle) => handle.complete());
  await new Promise(setImmediate);
  assert.equal(backgrounded.host.children.length, 1);
  assert.ok(
    backgrounded.calendar.children.every((card) => !card.style.visibility),
  );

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
    for (const card of [before, after])
      card.getBoundingClientRect = () =>
        assert.fail("Full-page travel needs only the calendar bounds");
    f.render([before]);
    f.controller.animateCalendarNavigation(
      1,
      () => {
        assert.equal(
          f.calendar.dataset.calendarTravel,
          axis === "x" ? "horizontal" : "vertical",
        );
        f.render([after]);
      },
      undefined,
      { axis },
    );
    assert.equal(f.calendar.dataset.calendarTravel, undefined);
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
    const hidden = day("2026-11-30", true, 0);
    f.render([hidden, ...rows(direction > 0 ? 0 : 1)]);
    const lane = new Element("agenda-week-lane");
    const overflow = new Element("agenda-chip");
    overflow.hidden = true;
    overflow.append(new Element("agenda-chip-title"));
    lane.append(overflow);
    lane.scrollTop = 39;
    lane.scrollLeft = 3;
    f.calendar.append(lane);
    f.controller.animateCalendarNavigation(direction, () =>
      f.render(rows(direction > 0 ? 1 : 0)),
    );
    const { plans } = f.batches[0];
    assert.equal(plans.length, 2);
    assert.ok(plans[0].element.style.clipPath.startsWith("inset("));
    const snapshot = plans[0].element;
    assert.equal(snapshot.children[0].children.length, 0);
    assert.ok(snapshot.children[1].querySelector(".daynum"));
    const copiedLane = snapshot.querySelector(".agenda-week-lane");
    assert.equal(copiedLane.scrollTop, 39);
    assert.equal(copiedLane.scrollLeft, 3);
    assert.equal(copiedLane.querySelector(".agenda-chip").children.length, 0);
    assert.ok(hidden.querySelector(".daynum"), "The live grid remains intact");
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

async function verifyHeldDeadline() {
  const app = { ui: {} };
  let timeout;
  vm.runInNewContext(
    runtimeSource(
      "animation-compat.js",
      "WorkTimeApp.ui.animationCompat",
      true,
    ),
    {
      WorkTimeApp: app,
      setTimeout(fn) {
        timeout = fn;
        return 1;
      },
      clearTimeout() {},
    },
  );
  for (const stalled of [false, true]) {
    let finish;
    const native = {
      playState: "running",
      currentTime: 421,
      finished: new Promise((resolve) => {
        finish = resolve;
      }),
      cancel() {},
    };
    const handle = app.ui.animationCompat.animateHeld(
      { animate: () => native },
      [],
      { duration: 468 },
    );
    let done = false;
    handle.finished.then(() => {
      done = true;
    });
    timeout();
    await Promise.resolve();
    assert.equal(
      done,
      false,
      "Wall time alone cannot hand off a still-moving row",
    );
    if (stalled) timeout();
    else {
      native.currentTime = 468;
      native.playState = "finished";
      finish();
    }
    await handle.finished;
    handle.cancel();
  }
}

async function verify() {
  await verifyHeldDeadline();
  verifyStyles();
  verifyMonthEditorDate();
  const { motion } = fixture();
  assert.equal(motion.monthNavigationDuration, monthLandingTime);
  assert.deepEqual(Array.from(motion.monthColumnDelays), columnDelays);
  await verifyColumns();
  verifyPartiallyVisibleSharedWeek();
  await verifyInterruption(false);
  await verifyInterruption(true);
  await verifyDifferentPageHeights();
  await verifyResizedSharedWeek();
  await verifySnapshotPaint();
  verifyBatchedOverlaySetup();
  verifyWeatherOwnership();
  await verifyFallbacks();
  await verifyOtherViews();
  console.log(
    "Month transitions verified without a browser: shared-date transforms and crossfade, resized and scrolled weeks, frozen paint, native-clock handoff, interruption and no-overlap fallback" +
      (process.argv.includes("--published") ? " against _site." : "."),
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
