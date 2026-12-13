"use strict";

// Run the real keyed calendar reconciler with a small DOM fixture, never a browser.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
class Element {
  constructor(tag = "div", className = "", text = "") {
    this.localName = tag;
    this.tagName = tag.toUpperCase();
    this.attrs = className ? { class: className } : {};
    this.dataset = {};
    this.childNodes = [];
    this.parentElement = null;
    this.text = text;
    this.clientLeft = this.clientTop = 1;
    this.stylePropertyWrites = 0;
    const styles = () =>
      new Map(
        (this.attrs.style || "")
          .split(";")
          .filter(Boolean)
          .map((entry) => {
            const colon = entry.indexOf(":");
            return [
              entry.slice(0, colon).trim(),
              entry.slice(colon + 1).trim(),
            ];
          }),
      );
    const setStyle = (name, value) => {
      this.stylePropertyWrites++;
      const values = styles();
      if (value) values.set(name, String(value));
      else values.delete(name);
      if (values.size)
        this.attrs.style = [...values]
          .map(([key, text]) => key + ":" + text)
          .join(";");
      else delete this.attrs.style;
    };
    const propertyName = (name) =>
      name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
    this.style = new Proxy(
      {},
      {
        get: (_, name) =>
          name === "setProperty"
            ? setStyle
            : name === "removeProperty"
              ? (name) => setStyle(name, "")
              : styles().get(propertyName(name)) || "",
        set: (_, name, value) => {
          setStyle(propertyName(name), value);
          return true;
        },
      },
    );
    this.classList = {
      contains: (name) => (this.attrs.class || "").split(" ").includes(name),
      add: (name) => {
        if (!this.classList.contains(name))
          this.attrs.class = `${this.attrs.class || ""} ${name}`.trim();
      },
      toggle: (name, enabled) => {
        if (enabled) this.classList.add(name);
        else
          this.className = this.className
            .split(" ")
            .filter((item) => item !== name)
            .join(" ");
      },
    };
  }
  get attributes() {
    return Object.entries(this.attrs).map(([name, value]) => ({ name, value }));
  }
  get className() {
    return this.attrs.class || "";
  }
  set className(value) {
    this.attrs.class = value;
  }
  getBoundingClientRect() {
    if (this.paintedBounds) return this.paintedBounds;
    if (this.matches(".record-source-dot")) {
      const toggle = this.closest(".source-toggle"),
        secondary =
          toggle &&
          ((toggle.matches(".oa") && this.matches(".manual")) ||
            (toggle.matches(".manual") && this.matches(".oa")));
      return secondary
        ? { left: 129.25, top: 84.5, width: 12, height: 12 }
        : { left: 110.25, top: 80.5, width: 16, height: 16 };
    }
    return this.matches(".day")
      ? { left: 100, top: 50, width: 180, height: 140 }
      : { left: 110, top: 80, width: 120, height: 20 };
  }
  get children() {
    return this.childNodes;
  }
  get lastElementChild() {
    return this.children.at(-1) || null;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
    if (name.startsWith("data-")) this.dataset[name.slice(5)] = String(value);
  }
  getAttribute(name) {
    return this.attrs[name] ?? null;
  }
  hasAttribute(name) {
    return name in this.attrs;
  }
  removeAttribute(name) {
    delete this.attrs[name];
  }
  get textContent() {
    return this.text + this.children.map((child) => child.textContent).join("");
  }
  set textContent(value) {
    this.text = String(value);
    this.replaceChildren();
  }
  get innerHTML() {
    return this.text + this.children.map((child) => child.outerHTML).join("");
  }
  get outerHTML() {
    return `<${this.localName} ${JSON.stringify(this.attrs)}>${this.innerHTML}</${this.localName}>`;
  }
  matches(selectors) {
    return selectors.split(",").some((selector) => {
      const part = selector.trim().split(/\s+/).at(-1);
      const tag = part.match(/^[a-z]+/)?.[0];
      return (
        (!tag || tag === this.localName) &&
        [...part.matchAll(/\.([\w-]+)/g)].every(([, name]) =>
          this.classList.contains(name),
        ) &&
        [...part.matchAll(/\[([\w-]+)\]/g)].every(([, name]) =>
          this.hasAttribute(name),
        )
      );
    });
  }
  querySelectorAll(selector) {
    const direct = selector.startsWith(":scope > ");
    const query = direct ? selector.slice(9) : selector;
    return this.children.flatMap((child) => [
      ...(child.matches(query) ? [child] : []),
      ...(direct ? [] : child.querySelectorAll(query)),
    ]);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  closest(selector) {
    return this.matches(selector)
      ? this
      : this.parentElement?.closest(selector) || null;
  }
  contains(node) {
    return node === this || this.children.some((child) => child.contains(node));
  }
  animate(frames, options) {
    let root = this;
    while (root.parentElement) root = root.parentElement;
    return root.onAnimate(this, frames, options);
  }
  getAnimations() {
    let root = this;
    while (root.parentElement) root = root.parentElement;
    return root.animationsFor?.(this) || [];
  }
  remove() {
    if (this.parentElement) {
      let root = this;
      while (root.parentElement) root = root.parentElement;
      root.onRemove?.(this);
      this.parentElement.childNodes = this.parentElement.children.filter(
        (child) => child !== this,
      );
    }
    this.parentElement = null;
  }
  insertBefore(node, before) {
    node.remove();
    node.parentElement = this;
    const index = before ? this.children.indexOf(before) : -1;
    this.childNodes.splice(index < 0 ? this.children.length : index, 0, node);
    let root = this;
    while (root.parentElement) root = root.parentElement;
    root.onInsert?.(node);
  }
  append(...nodes) {
    nodes.forEach((node) => this.insertBefore(node, null));
  }
  prepend(node) {
    this.insertBefore(node, this.children[0] || null);
  }
  replaceChildren(...nodes) {
    this.children.slice().forEach((child) => child.remove());
    this.append(...nodes);
  }
  replaceWith(node) {
    const parent = this.parentElement;
    parent.insertBefore(node, this);
    this.remove();
  }
  cloneNode(deep) {
    const copy = new Element(this.localName, "", this.text);
    for (const [name, value] of Object.entries(this.attrs))
      copy.setAttribute(name, value);
    if (deep)
      copy.append(...this.children.map((child) => child.cloneNode(true)));
    return copy;
  }
}
function card(date, filled) {
  const node = new Element("div", "day");
  node.setAttribute("data-date", date);
  const time = new Element("div", "daytime");
  const clocks = new Element("span", "daytime-content");
  if (filled)
    clocks.append(new Element("span", "day-time-value", "08:50 – 20:50"));
  time.append(clocks);
  const hours = new Element("div", "dayhours");
  if (filled) hours.append(new Element("span", "day-total-hours", "10.00 h"));
  const footer = new Element("div", "day-footer");
  const average = new Element("div", "day-average");
  if (filled) average.append(new Element("span", "day-average-value", "1.60"));
  footer.append(average);
  node.append(new Element("div", "daytop", date), time, hours, footer);
  return node;
}
function sourceIcon(node, source) {
  const icon = new Element("svg", "record-source-dot " + source),
    drawing = new Element("use");
  drawing.setAttribute(
    "href",
    "#icon-" + (source === "manual" ? "pencil-plus" : "database-down"),
  );
  icon.setAttribute("data-hint-text", "source hint");
  icon.append(drawing);
  node.querySelector(".daytime-content").append(icon);
  return icon;
}
function tags(node, labels) {
  const status = new Element("div", "daystatus"),
    group = new Element("div", "day-status-tags");
  group.append(...labels.map((label) => new Element("span", "pill", label)));
  status.append(group);
  node.querySelector(".day-footer").append(status);
}
function sourcePair(node, priority = "oa") {
  const system = sourceIcon(node, "oa"),
    manual = sourceIcon(node, "manual"),
    toggle = new Element("button", "source-toggle " + priority);
  toggle.setAttribute("aria-pressed", String(priority === "manual"));
  toggle.append(system, manual);
  node.querySelector(".daytime-content").append(toggle);
}
async function settle(effects) {
  effects.forEach((effect) => effect.finish());
  for (let index = 0; index < 4; index++) await Promise.resolve();
}
function rendererSource() {
  if (!process.argv.includes("--published"))
    return fs.readFileSync(
      path.join(root, "assets/js/ui/calendar-renderer.js"),
      "utf8",
    );
  const source = fs.readFileSync(
    path.join(root, "_site/assets/js/ui/view-runtime.min.js"),
    "utf8",
  );
  let found;
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "AssignmentExpression" &&
      node.left.type === "MemberExpression" &&
      node.left.property.name === "createCalendarRenderer"
    )
      found = source.slice(node.start, node.end) + ";";
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") walk(value);
    }
  }
  walk(acorn.parse(source, { ecmaVersion: "latest" }));
  assert(found);
  return found;
}
function fixture() {
  let styleReads = 0,
    fullStyleScans = 0;
  const calendar = new Element("div", "calendar"),
    cells = new Map(),
    templates = new Map(),
    effects = [],
    insertions = [],
    detachments = [],
    numberMotions = [],
    numberWrites = [];
  calendar.onRemove = (node) =>
    detachments.push(node, ...node.querySelectorAll("*"));
  calendar.onInsert = (node) => {
    for (const field of [
      node,
      ...node.querySelectorAll(".daytime-content, .dayhours, .day-average"),
    ])
      if (
        field.matches(".daytime-content, .dayhours, .day-average") &&
        field.textContent.trim()
      )
        insertions.push({ field, opacity: field.style.opacity });
  };
  const flags = {
    loading: false,
    hidden: false,
    reduced: false,
    artwork: false,
  };
  const document = {
    activeElement: null,
    get hidden() {
      return flags.hidden;
    },
    documentElement: { classList: { contains: () => flags.loading } },
    defaultView: { matchMedia: () => ({ matches: flags.reduced }) },
    createElement(tag) {
      if (tag !== "template") return new Element(tag);
      return {
        content: null,
        set innerHTML(key) {
          this.content = templates.get(key).cloneNode(true);
        },
      };
    },
  };
  const W = {
    ui: {
      motion: { calendar: { contentDuration: 300, easing: "ease-out" } },
      native: {
        createElement: (tag) => new Element(tag),
      },
      calendarCells(specs) {
        const nodes = specs.map(({ key, tag }) => {
          if (!cells.has(key)) cells.set(key, new Element(tag));
          return cells.get(key);
        });
        if (
          calendar.children.length !== nodes.length ||
          nodes.some((node, index) => calendar.children[index] !== node)
        )
          calendar.replaceChildren(...nodes);
        return nodes;
      },
      animationCompat: {
        preference: () => ({ matches: flags.reduced }),
        animate(field, frames, options) {
          if (
            "opacity" in frames[0] &&
            !options.pseudoElement &&
            options.easing !== "linear"
          )
            assert.equal(
              field.style.opacity,
              String(frames[0].opacity),
              "Data must already have its starting opacity when the animation is created",
            );
          let resolve;
          const effect = {
            field,
            frames,
            options,
            cancelled: false,
            finished: new Promise((done) => {
              resolve = done;
            }),
            finish: () => resolve(),
            effect: { getComputedTiming: () => ({ progress: 0.5 }) },
            cancel() {
              this.opacityAfterNativeCancel = field.style.opacity || "1";
              this.cancelled = true;
              resolve();
            },
          };
          effects.push(effect);
          return effect;
        },
      },
    },
  };
  calendar.onAnimate = W.ui.animationCompat.animate;
  calendar.animationsFor = (field) =>
    effects.filter((effect) => effect.field === field && !effect.cancelled);
  // Use the actual compatibility adapter, including its native-cancel-before-
  // notification ordering, to catch a one-frame rollback at completion.
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "assets/js/animation-compat.js"), "utf8"),
    {
      WorkTimeApp: W,
      EventTarget,
      setTimeout,
      clearTimeout,
    },
  );
  W.ui.animationCompat.preference = () => ({ matches: flags.reduced });
  vm.runInNewContext(rendererSource(), {
    WorkTimeApp: W,
    AbortController,
    Element,
    getComputedStyle: (field, pseudo) => {
      styleReads++;
      const artwork = flags.artwork && pseudo === "::before";
      const toggle = field.closest(".source-toggle"),
        secondary =
          toggle &&
          ((toggle.matches(".oa") && field.matches(".manual")) ||
            (toggle.matches(".manual") && field.matches(".oa")));
      const values = {
        opacity: field.sampleOpacity || field.style.opacity || "1",
        color: field.matches(".record-source-dot.manual")
          ? "#c87318"
          : "#19876b",
        display: "block",
        content: artwork ? '\"\"' : pseudo ? "none" : "normal",
        backgroundImage: artwork ? "url(holiday.svg)" : "none",
        transform:
          field.sampleTransform ||
          (secondary
            ? "matrix(0.75, 0, 0, 0.75, 19, 0)"
            : "matrix(1, 0, 0, 1, 0, 0)"),
        width: field.matches(".record-source-dot") ? "16px" : "120px",
        height: field.matches(".record-source-dot") ? "16px" : "20px",
        "box-sizing": "border-box",
        "transform-origin": "0px 16px",
      };
      return {
        ...values,
        getPropertyValue: (name) => values[name] || "",
        [Symbol.iterator]() {
          fullStyleScans++;
          return Object.keys(values)[Symbol.iterator]();
        },
      };
    },
  });
  const renderer = W.ui.createCalendarRenderer({
    element: () => calendar,
    document,
    weatherLayer: { refresh() {} },
    numbers: {
      settle() {},
      set(field, value, options) {
        numberMotions.push(options.motion);
        numberWrites.push({ field, value, options });
        field.textContent = value;
      },
    },
  });
  function render(key, data, options) {
    const template = new Element();
    template.append(...data);
    templates.set(key, template);
    renderer.updateCalendar(key, options);
  }
  return {
    calendar,
    renderer,
    effects,
    flags,
    render,
    insertions,
    detachments,
    numberMotions,
    numberWrites,
    stats: () => ({ styleReads, fullStyleScans }),
  };
}
async function main() {
  const batchDates = Array.from({ length: 42 }, (_, index) =>
    new Date(Date.UTC(2026, 10, index + 1)).toISOString().slice(0, 10),
  );
  const scheduleTimes = (start) => [start + "–17:30", "12:00–13:30", "—"];
  const schedulePreview = (times) => ({ times, signature: times.join("|") });
  const selection = fixture();
  const [from, to] = batchDates;
  const sourceCard = card(from, true);
  sourceCard.classList.add("selected");
  sourceCard.setAttribute("aria-pressed", "true");
  selection.render("focus first", [sourceCard, card(to, true)], {
    animateContent: false,
  });
  const [oldDay, newDay] = selection.calendar.children;
  const writes = selection.numberWrites.length;
  assert(selection.renderer.updateMonthSelection(from, to));
  assert(!oldDay.classList.contains("selected"));
  assert(newDay.classList.contains("selected"));
  assert.equal(
    oldDay.querySelector(".day-select").getAttribute("aria-pressed"),
    "false",
  );
  assert.equal(
    newDay.querySelector(".day-select").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(selection.numberWrites.length, writes);
  for (const reduced of [false, true]) {
    const preview = fixture();
    preview.flags.reduced = reduced;
    const previewCards = batchDates.map((date) => card(date, true));
    previewCards[0]
      .querySelector(".daytime")
      .append(new Element("span", "day-lunar", "十月廿三"));
    previewCards[0]
      .querySelector(".daytop")
      .append(new Element("span", "date-markers", "Payday"));
    tags(previewCards[0], ["Attendance"]);
    previewCards[0]
      .querySelector(".day-status-tags")
      .append(new Element("div", "schedule-change-tag", "New hours"));
    preview.render("attendance", previewCards, { animateContent: false });
    const header = preview.calendar.querySelector(".daytop");
    const attendance = preview.calendar.querySelector(".daytime");
    const clocks = attendance.querySelector(".daytime-content");
    const lunar = attendance.querySelector(".day-lunar");
    const before = preview.stats().styleReads;
    const writes = preview.numberWrites.length;
    preview.renderer.updateSchedulePreview(() =>
      schedulePreview(scheduleTimes("08:00")),
    );
    const outgoing = preview.effects.slice();
    assert.ok(outgoing.some(({ field }) => field === clocks));
    assert.ok(outgoing.some(({ field }) => field.matches(".date-markers")));
    assert.ok(
      outgoing.every(
        ({ field, frames }) =>
          !field.matches(".schedule-change-tag") &&
          !field.contains(lunar) &&
          frames.at(-1).opacity === 0,
      ),
    );
    assert.ok(!preview.calendar.classList.contains("is-schedule-preview"));
    assert.equal(preview.calendar.querySelector(".day-schedule-preview"), null);
    await settle(outgoing);
    assert.equal(preview.calendar.querySelector(".daytop"), header);
    assert.ok(preview.calendar.classList.contains("is-schedule-preview"));
    assert.equal(preview.calendar.querySelector(".daytime"), attendance);
    assert.equal(preview.calendar.querySelector(".day-lunar"), lunar);
    assert.equal(preview.numberWrites.length - writes, batchDates.length * 3);
    assert.ok(
      preview.numberWrites
        .slice(writes)
        .every(
          ({ field, options }) =>
            field.parentElement.matches(".day-schedule-preview") &&
            options.animateInitial === false,
        ),
    );
    assert.equal(preview.stats().styleReads, before);
    assert.equal(
      preview.calendar.querySelector(".day-schedule-preview").children.length,
      3,
    );
    const moving = preview.effects.length;
    assert.equal(moving - outgoing.length, 42);
    assert.ok(
      preview.effects
        .slice(outgoing.length)
        .every(
          ({ field, frames }) =>
            field.matches(".day-schedule-preview") && frames[0].opacity === 0,
        ),
    );
    const body = preview.calendar.querySelector(".day-schedule-preview");
    const updatedTimes = ["08:30–17:30", "12:15–13:45", "17:30–18:00"];
    const initialWrites = preview.numberWrites.length;
    preview.renderer.updateSchedulePreview(() => schedulePreview(updatedTimes));
    assert.equal(preview.calendar.querySelector(".day-schedule-preview"), body);
    assert.deepEqual(
      body.children.map((field) => field.textContent),
      updatedTimes,
    );
    const updatedWrites = preview.numberWrites.slice(initialWrites);
    assert.equal(updatedWrites.length, batchDates.length * 3);
    assert.ok(
      updatedWrites.every(
        ({ options }) => options.motion && options.preserveText,
      ),
    );
    preview.renderer.updateSchedulePreview(() => schedulePreview(updatedTimes));
    assert.equal(
      preview.numberWrites.length,
      initialWrites + updatedWrites.length,
    );
    assert.equal(preview.effects.length, moving);
    const hue = (node) => node.style["--schedule-shift-hue"];
    const color = hue(body);
    preview.renderer.updateSchedulePreview((date) =>
      schedulePreview(
        date === batchDates[0]
          ? [updatedTimes[0], "12:30–13:45", updatedTimes[2]]
          : updatedTimes,
      ),
    );
    const [, sameShift, anotherSameShift] = preview.calendar.querySelectorAll(
      ".day-schedule-preview",
    );
    assert.notEqual(
      hue(body),
      color,
      "A different break changes the shift color",
    );
    assert.equal(hue(sameShift), color, "Unchanged shifts keep their color");
    assert.equal(
      hue(anotherSameShift),
      color,
      "Equal shifts share their color",
    );
    preview.renderer.updateSchedulePreview(null);
    assert.ok(preview.calendar.classList.contains("is-schedule-preview"));
    const returning = preview.effects.slice(moving);
    assert.equal(returning.length, 42);
    assert.ok(
      returning.every(
        ({ field, frames }) =>
          field.matches(".day-schedule-preview") && frames.at(-1).opacity === 0,
      ),
    );
    const closeEffects = preview.effects.length;
    await settle(returning);
    assert.equal(preview.calendar.querySelector(".daytop"), header);
    assert.equal(
      preview.calendar.classList.contains("is-schedule-preview"),
      false,
    );
    assert.equal(preview.calendar.querySelector(".daytime"), attendance);
    assert.ok(
      preview.effects
        .slice(closeEffects)
        .some(
          ({ field, frames }) => field === clocks && frames[0].opacity === 0,
        ),
    );
    assert.equal(preview.calendar.querySelector(".day-lunar"), lunar);
    assert.ok(preview.effects.every(({ field }) => !field.contains(lunar)));
    assert.equal(preview.calendar.querySelector(".day-schedule-preview"), null);
    assert.equal(preview.stats().styleReads, before);
    await settle(preview.effects);
    assert.equal(
      preview.calendar.querySelectorAll(".calendar-day-content-outgoing")
        .length,
      0,
    );
    preview.renderer.dispose();
  }
  const rapidPreview = fixture();
  rapidPreview.render("attendance", [card(from, true)], {
    animateContent: false,
  });
  rapidPreview.renderer.updateSchedulePreview(() =>
    schedulePreview(scheduleTimes("08:00")),
  );
  const cancelled = rapidPreview.effects.slice();
  rapidPreview.renderer.updateSchedulePreview(null);
  await settle(cancelled);
  assert.ok(cancelled.every(({ cancelled }) => cancelled));
  assert.ok(!rapidPreview.calendar.classList.contains("is-schedule-preview"));
  rapidPreview.renderer.updateSchedulePreview(() =>
    schedulePreview(scheduleTimes("08:00")),
  );
  const pending = rapidPreview.effects.slice(cancelled.length);
  rapidPreview.renderer.updateSchedulePreview(() =>
    schedulePreview(scheduleTimes("09:00")),
  );
  await settle(pending);
  assert.equal(
    rapidPreview.calendar.querySelector(".day-schedule-preview").children[0]
      .textContent,
    "09:00–17:30",
  );
  rapidPreview.renderer.dispose();
  const batch = fixture();
  const month = fixture();
  const monthCards = (editedHours) =>
    batchDates.map((date, index) => {
      const node = card(date, true);
      if (index === 10)
        node.querySelector(".day-total-hours").textContent = editedHours;
      return node;
    });
  month.render("before edit", monthCards("10.00 h"), { animateContent: false });
  const initialNumberWrites = month.numberWrites.length;
  const retainedNumber = month.calendar.querySelector(".day-total-hours");
  month.render("after edit", monthCards("11.00 h"));
  const changedWrites = month.numberWrites.slice(initialNumberWrites);
  assert.equal(initialNumberWrites, 126, "Three fields per date in the grid");
  assert.equal(changedWrites.length, 3, "Only the edited date updates numbers");
  assert.equal(
    changedWrites.find((entry) => entry.value === "11.00").options.motion,
    true,
  );
  assert.equal(
    month.calendar.querySelector(".day-total-hours"),
    retainedNumber,
  );
  month.calendar.classList.add("agenda-mode");
  month.render("after edit", monthCards("11.00 h"));
  assert.equal(
    month.numberWrites.length,
    initialNumberWrites + changedWrites.length,
  );
  month.calendar.className = "calendar";
  month.render("after edit", monthCards("11.00 h"), { animateContent: false });
  assert.equal(
    month.numberWrites.length,
    initialNumberWrites * 2 + changedWrites.length,
  );
  console.log(
    `42-day grid: ${changedWrites.length} number writes for a single edit, ${initialNumberWrites} for initial render.`,
  );

  const cutoffIcons = [
    "label-important",
    "label-important-filled",
    "flag-3-filled",
  ];
  const batchCards = (enabled, preview = false, cutoffIcon = "") =>
    batchDates.map((date, index) => {
      const node = card(date, true);
      tags(node, [preview ? "preview" : "recorded"]);
      const corner = new Element("span", "worktime-corner");
      corner.append(new Element("svg"));
      node.querySelector(".daystatus").append(corner);
      if (enabled) {
        if (index < 21) node.classList.add("batch-eligible");
        else node.setAttribute("aria-disabled", "true");
        if (index === 0) {
          const marker = new Element(
            "span",
            "date-markers " +
              (cutoffIcon ? "batch-date-cutoff" : "batch-date-checkbox"),
          );
          if (cutoffIcon) {
            const svg = new Element("svg");
            for (const icon of cutoffIcons) {
              const layer = new Element("use");
              layer.setAttribute("href", "#icon-" + icon);
              svg.append(layer);
            }
            marker.append(svg);
            node.setAttribute("data-batch-cutoff-icon", cutoffIcon);
          }
          node.querySelector(".daytop").append(marker);
          if (preview) node.classList.add("batchselected");
        }
      }
      if (preview) {
        const average = node.querySelector(".day-average");
        average.classList.add("batch-average-affected");
        average.querySelector(".day-average-value").textContent = "1.80";
        node.querySelector(".day-total-hours").textContent = "11.00 h";
      }
      return node;
    });
  const cancel = fixture();
  cancel.calendar.classList.add("is-batch-editing");
  const selectedDays = 23;
  const previews = batchCards(true, true, "flag-3-filled").slice(
    0,
    selectedDays,
  );
  for (const [index, preview] of previews.entries()) {
    preview.removeAttribute("aria-disabled");
    preview.classList.add("batch-eligible");
    preview.classList.add("batchselected");
    preview.querySelector(".day-time-value").textContent = "08:55 – 20:40";
    preview.querySelector(".worktime-corner").style.opacity = "0";
    if (index > 0) {
      const marker = new Element("span", "date-markers batch-date-checkbox");
      marker.append(new Element("svg"));
      preview.querySelector(".daytop").append(marker);
    }
  }
  cancel.render("before batch cancel", previews, { animateContent: false });
  const edited = cancel.calendar.children.slice();
  const normal = [
    batchCards(false)[0],
    ...batchDates.slice(1, selectedDays).map((date) => card(date, false)),
  ];
  const normalMarker = new Element("span", "date-markers");
  normalMarker.append(new Element("svg"));
  normal[0].querySelector(".daytop").append(normalMarker);
  cancel.render("batch cancel", normal, {
    animateContent: false,
    batchMotion: { entering: false, duration: 330, easing: "linear" },
  });
  assert.deepEqual(cancel.calendar.children, edited);
  assert(!cancel.calendar.classList.contains("is-batch-editing"));
  assert.equal(cancel.calendar.querySelector(".batch-date-cutoff"), null);
  assert.equal(cancel.calendar.querySelector(".batch-date-checkbox"), null);
  assert(edited[0].querySelector(".date-markers"));
  const fades = cancel.effects;
  assert.equal(
    fades.length,
    selectedDays + 5,
    "Each card's outgoing paint shares a fade and restored fields crossfade in",
  );
  assert(
    fades.every(({ options }) => options.duration === 330 && !options.delay),
  );
  const outgoing = cancel.calendar.querySelectorAll(
    ".calendar-day-content-outgoing",
  );
  assert.equal(outgoing.length, selectedDays);
  assert(outgoing.every((group) => group.children.length === 5));
  assert.equal(cancel.stats().fullStyleScans, 0);
  assert.ok(
    cancel.stats().styleReads <= selectedDays * 17,
    "Batch snapshots avoid querying unused pseudo-elements",
  );
  assert(
    outgoing
      .flatMap((group) =>
        group.children.flatMap((layer) => layer.querySelectorAll("*")),
      )
      .every(
        (copy) => copy.hasAttribute("style") && copy.stylePropertyWrites === 0,
      ),
    "Each outgoing node must receive its computed paint in one style write",
  );
  cancel.renderer.finishBatchFades();
  assert.equal(
    cancel.calendar.querySelectorAll(".calendar-day-content-outgoing").length,
    0,
  );
  assert.equal(
    edited[0].querySelector(".day-time-value").textContent,
    "08:50 – 20:50",
  );
  assert(edited.slice(1).every((day) => !day.querySelector(".day-time-value")));

  const empty = fixture();
  empty.calendar.classList.add("is-batch-editing");
  const existingRecords = batchCards(false).slice(0, selectedDays);
  const withoutPreview = existingRecords.map((day) => {
    sourcePair(day);
    const copy = day.cloneNode(true);
    copy.querySelector(".source-toggle").setAttribute("disabled", "");
    const marker = new Element("span", "date-markers batch-date-checkbox");
    marker.append(new Element("svg"));
    copy.querySelector(".daytop").append(marker);
    return copy;
  });
  empty.render("empty batch", withoutPreview, { animateContent: false });
  const totals = empty.calendar.querySelectorAll(".day-total-hours");
  empty.render("cancel empty batch", existingRecords, {
    animateContent: false,
    batchMotion: {
      entering: false,
      previewChanged: false,
      duration: 330,
      easing: "linear",
    },
  });
  assert.equal(empty.effects.length, selectedDays);
  assert.equal(empty.stats().fullStyleScans, 0);
  assert.deepEqual(empty.calendar.querySelectorAll(".day-total-hours"), totals);
  assert.equal(
    empty.calendar.querySelectorAll(".source-toggle[disabled]").length,
    0,
  );
  assert(empty.effects.every(({ field }) => field.children.length === 1));
  empty.renderer.dispose();
  assert.equal(
    empty.calendar.querySelectorAll(".calendar-day-content-outgoing").length,
    0,
  );

  batch.render("month before batch", batchCards(false), {
    animateContent: false,
  });
  const retainedFields = batch.calendar.querySelectorAll(
    ".day, .dayhours, .day-footer, .day-average, .daystatus, .worktime-corner",
  );
  for (let index = 0; index < 3; index++) {
    let checkbox;
    for (const [mode, enabled, preview] of [
      ["enter", true, false],
      ["preview", true, true],
      ["uncheck", true, false],
      ["leave", false, false],
    ]) {
      batch.render(`${mode} batch ${index}`, batchCards(enabled, preview), {
        animateContent: false,
      });
      assert.deepEqual(
        batch.calendar.querySelectorAll(
          ".day, .dayhours, .day-footer, .day-average, .daystatus, .worktime-corner",
        ),
        retainedFields,
        "Batch switching and preview changes retain all CSS fade owners",
      );
      assert(
        retainedFields.every((field) => !batch.detachments.includes(field)),
        "Opacity transitions must stay connected, including the lower rows",
      );
      assert.equal(batch.effects.length, 0, "CSS alone owns batch dimming");
      const marker = batch.calendar.querySelector(".batch-date-checkbox");
      if (mode === "enter") {
        assert(marker);
        checkbox = marker;
      } else if (enabled) {
        assert.equal(
          marker,
          checkbox,
          "Keep the checkbox transition connected",
        );
        assert.equal(
          marker.closest(".day").classList.contains("batchselected"),
          preview,
        );
        assert(!batch.detachments.includes(marker));
      }
      assert.equal(
        batch.calendar.querySelector(".day-average-value").textContent,
        preview ? "1.80" : "1.60",
      );
      assert.equal(
        batch.calendar.querySelector(".daystatus").textContent,
        preview ? "preview" : "recorded",
      );
    }
  }
  let cutoffLayers;
  for (const icon of [...cutoffIcons, cutoffIcons[0]]) {
    batch.render(
      `cutoff icon ${icon}`,
      batchCards(true, icon === "flag-3-filled", icon),
      {
        animateContent: false,
      },
    );
    const marker = batch.calendar.querySelector(".batch-date-cutoff");
    const layers = marker.querySelectorAll("use");
    cutoffLayers ??= layers;
    assert.equal(
      marker.closest(".day").getAttribute("data-batch-cutoff-icon"),
      icon,
    );
    assert.deepEqual(
      layers,
      cutoffLayers,
      "Crossfades keep every icon layer mounted",
    );
    assert(!batch.detachments.includes(marker));
  }
  const css = fs.readFileSync(
    path.join(root, "assets/css/calendar.css"),
    "utf8",
  );
  const rules = require("postcss")
    .parse(css)
    .nodes.filter((node) => node.type === "rule");
  assert(
    rules.some(
      (rule) =>
        rule.selector.includes(".calendar.is-batch-editing") &&
        /\.day:is\(\.batch-eligible, \.batch-has-time\):not\(\s*\.batchselected,\s*\.batch-fill-pending\s*\)/.test(
          rule.selector,
        ) &&
        rule.nodes.some(
          (node) => node.prop === "opacity" && node.value === "0.3",
        ),
    ),
    "Batch dimming excludes both the cutoff and the dates being filled",
  );
  assert(
    rules.some(
      (rule) =>
        rule.selector.includes(
          ".calendar .day-footer > :is(.day-average, .daystatus)",
        ) &&
        rule.nodes.some(
          (node) =>
            node.prop === "transition" && node.value.includes("opacity 180ms"),
        ),
    ),
    "Retained footer fields keep the existing opacity transition",
  );
  const sourceStyles = process.argv.includes("--published")
    ? ["site", "batch-view"].flatMap(
        (file) =>
          require("postcss").parse(
            fs.readFileSync(
              path.join(root, `_site/assets/css/${file}.css`),
              "utf8",
            ),
          ).nodes,
      )
    : rules;
  for (const [selector, property, expected] of [
    [
      ".date-markers.batch-date-cutoff",
      "color",
      "color-mix(in srgb, var(--ink) 60%, var(--paper, #fff))",
    ],
    [
      "[data-batch-cutoff-icon=label-important-filled] .batch-date-cutoff",
      "color",
      "var(--theme-accent-dark, var(--accent))",
    ],
    [
      ".batch-has-time[aria-disabled=true][data-batch-cutoff-icon=label-important-filled] .batch-date-cutoff",
      "color",
      "#369778",
    ],
    [".day[aria-disabled=true] > .day-select", "cursor", "default"],
    [".day[data-batch-cutoff-icon]", "border-style", "dashed"],
    [
      ".day.batch-fill-pending[data-batch-cutoff-icon=label-important-filled]",
      "border-style",
      "solid",
    ],
    [".day.batch-cutoff-selected", "border-style", "solid"],
    [".day.batchselected", "box-shadow", "var(--day-selection-shadow)"],
  ])
    assert.ok(
      sourceStyles.some(
        (rule) =>
          rule.selector
            ?.replaceAll('"', "")
            .replace(/\s*>\s*/g, " > ")
            .replace(/\s+/g, " ")
            .endsWith(selector) &&
          rule.nodes.some(
            ({ prop, value }) =>
              prop === property &&
              value.replace(/\s/g, "").replace(/,white\)/g, ",#fff)") ===
                expected.replace(/\s/g, ""),
          ),
      ),
      `${selector} uses ${expected} for ${property}`,
    );
  const surfaceMotionStyles = process.argv.includes("--published")
    ? sourceStyles
    : require("postcss").parse(
        fs.readFileSync(path.join(root, "assets/css/motion.css"), "utf8"),
      ).nodes;
  const batchSurface = surfaceMotionStyles.find((rule) =>
    rule.selector
      ?.split(",")
      .some(
        (selector) =>
          selector.trim().replace(/\s*>\s*/g, ">") ===
          "html:not(.app-loading) body #calendar[data-batch-calendar-motion]>.day",
      ),
  );
  assert.ok(
    batchSurface,
    "Batch card timing must override the default #calendar card rule",
  );
  assert.ok(
    batchSurface.nodes.some(
      ({ prop, value }) =>
        prop === "transition-duration" &&
        value === "var(--calendar-batch-duration)",
    ),
    "The whole card opacity follows the sidebar exit duration",
  );
  assert(
    sourceStyles.some(
      (rule) =>
        rule.selector?.includes(".batch-date-cutoff) use") &&
        rule.nodes.some(
          (node) =>
            node.prop === "transition" &&
            node.value.includes("opacity var(--motion-fast)"),
        ),
    ),
    "Cutoff layers share the batch checkbox opacity transition",
  );
  for (const icon of cutoffIcons)
    assert(
      sourceStyles.some(
        (rule) =>
          rule.selector
            ?.replaceAll('"', "")
            .includes(
              `[data-batch-cutoff-icon=${icon}] .batch-date-cutoff use[href=#icon-${icon}]`,
            ) &&
          rule.nodes.some(
            (node) => node.prop === "opacity" && node.value === "1",
          ),
      ),
      `${icon} fades in only for its matching cutoff state`,
    );
  for (const [selector, amount] of [
    [".day[data-batch-cutoff-icon=label-important-filled]", "8%"],
    [
      ".day.batch-fill-pending[data-batch-cutoff-icon=label-important-filled]",
      "14%",
    ],
    [
      ".day.batch-has-time[aria-disabled=true][data-batch-cutoff-icon=label-important-filled]",
      "3%",
    ],
    [".day.batch-cutoff-selected", "20%"],
  ])
    assert(
      sourceStyles.some(
        (rule) =>
          rule.selector?.includes(".calendar.is-batch-editing") &&
          rule.selector.replaceAll('"', "").endsWith(selector) &&
          rule.nodes.some(
            ({ prop, value }) =>
              prop === "background-color" &&
              value.includes("var(--theme-edge") &&
              value.includes(`) ${amount},`),
          ),
      ),
      `${selector} uses a ${amount} theme tint`,
    );
  const sourceTransition = sourceStyles.find((rule) =>
    rule.selector?.includes(".record-source-dot[data-source-transition]"),
  );
  assert.ok(sourceTransition, "Only marked source icons get the transition");
  const sourceDeclarations = Object.fromEntries(
    sourceTransition.nodes.map(({ prop, value }) => [prop, value]),
  );
  assert.equal(
    sourceDeclarations.transition,
    "transform 320ms var(--motion-ease)",
  );
  assert.equal(sourceDeclarations["will-change"], "transform");
  const nextDayTransition = sourceStyles.find((rule) =>
    rule.selector?.includes(".day-next-day[data-next-day-transition]"),
  );
  assert.ok(
    nextDayTransition?.nodes.some(
      ({ prop, value }) =>
        prop === "transition" && value === "opacity 180ms var(--motion-ease)",
    ),
    "The next-day marker transitions opacity in both directions",
  );
  batch.renderer.dispose();
  const batchPlans = fixture();
  const summaryCard = (value) => {
    const node = card("2026-11-30", false);
    node.classList.add("weekend");
    const summary = new Element("div", "day-planned-summary");
    summary.append(
      new Element("span", "day-total-hours day-planned-hours", value),
    );
    node.querySelector(".dayhours").append(summary);
    return node;
  };
  batchPlans.render("planned before batch", [summaryCard("1.60")], {
    animateContent: false,
  });
  const summary = batchPlans.calendar.querySelector(".day-planned-summary");
  batchPlans.render("planned batch preview", [summaryCard("1.80")], {
    animateContent: false,
  });
  assert.equal(
    batchPlans.calendar.querySelector(".day-planned-summary"),
    summary,
  );
  assert.equal(summary.textContent, "1.80");
  batchPlans.render("planned batch reset", [card("2026-11-30", false)], {
    animateContent: false,
  });
  assert.equal(
    batchPlans.effects.length,
    0,
    "Batch updates suppress planned and artwork reveals too",
  );
  assert.equal(
    batchPlans.stats().styleReads,
    0,
    "Batch updates need no decorative snapshots",
  );
  batchPlans.renderer.dispose();
  const artwork = fixture();
  artwork.flags.artwork = true;
  const holiday = card("2026-11-28", false);
  holiday.setAttribute("data-holiday", "holiday");
  artwork.render("before artwork transition", [holiday], {
    animateContent: false,
  });
  const changedHoliday = holiday.cloneNode(true);
  changedHoliday.classList.add("rest-overtime");
  artwork.render("artwork transition", [changedHoliday]);
  assert.equal(artwork.effects.length, 2, "Artwork crossfades both layers");
  const outgoingArtwork = artwork.calendar.querySelector(
    ".calendar-artwork-outgoing",
  );
  assert.ok(outgoingArtwork, "The old decoration still paints mid-transition");
  assert.equal(
    outgoingArtwork.style.opacity,
    "0",
    "Releasing the native fill cannot make the old decoration visible again",
  );
  artwork.render("artwork transition", [changedHoliday], {
    animateContent: false,
  });
  assert.ok(
    !artwork.calendar.contains(outgoingArtwork),
    "A snapshot cannot keep painting when batch mode disables content motion",
  );
  assert.ok(
    artwork.effects.every((effect) => effect.cancelled),
    "Both artwork layers stop even when the calendar markup is unchanged",
  );
  artwork.calendar.dataset.calendarTravel = "vertical";
  artwork.render("vertical page travel", [holiday]);
  assert.equal(
    artwork.effects.length,
    2,
    "The vertical page animation owns the artwork change",
  );
  artwork.renderer.dispose();
  const planned = fixture();
  function plannedCard(label, minutes) {
    const day = card("2026-11-30", false);
    day
      .querySelector(".daytime-content")
      .append(new Element("span", "day-planned-label", "Planned overtime"));
    const button = new Element("button", "overtime-application-trigger");
    button.setAttribute("aria-label", label);
    button.setAttribute("data-average-minutes", minutes);
    button.append(new Element("svg"), new Element("span", "", label));
    day.append(button);
    return day;
  }
  const triggerSelector = ":scope > .overtime-application-trigger";
  planned.render("planned overtime", [plannedCard("Form", "145")]);
  const day = planned.calendar.children[0];
  const trigger = day.querySelector(triggerSelector);
  assert.ok(trigger, "The date card owns a direct application button");
  planned.render("translated form", [plannedCard("申请表", "150")]);
  assert.equal(day.querySelector(triggerSelector), trigger);
  assert.equal(trigger.lastElementChild.textContent, "申请表");
  assert.equal(trigger.getAttribute("aria-label"), "申请表");
  assert.equal(trigger.getAttribute("data-average-minutes"), "150");
  const beforePreview = planned.effects.length;
  planned.renderer.updateSchedulePreview(() =>
    schedulePreview(scheduleTimes("08:30")),
  );
  await settle(planned.effects.slice(beforePreview));
  assert.ok(planned.calendar.classList.contains("is-schedule-preview"));
  const beforeReturn = planned.effects.length;
  planned.renderer.updateSchedulePreview(null);
  await settle(planned.effects.slice(beforeReturn));
  assert.equal(day.querySelector(triggerSelector), trigger);
  const previewEffects = planned.effects.slice(beforePreview);
  assert.ok(
    previewEffects.some(({ field }) => field.matches(".daytime-content")),
  );
  assert.ok(
    previewEffects.every(({ field }) => field !== trigger),
    "Schedule preview must not reveal the hover-only application button",
  );
  planned.render("removed overtime", [card("2026-11-30", false)], {
    animateContent: false,
  });
  assert.equal(day.querySelector(triggerSelector), null);
  planned.renderer.dispose();
  const bulk = fixture(),
    perField = fixture();
  const dates = Array.from(
    { length: 29 },
    (_, index) => "2026-08-" + String(index + 1).padStart(2, "0"),
  );
  const filledDates = () =>
    dates.map((date) => {
      const node = card(date, true);
      sourceIcon(node, "manual");
      return node;
    });
  perField.render("filled for per-field removal", filledDates(), {
    animateContent: false,
  });
  perField.render(
    "per-field removal",
    dates.map((date) => card(date, false)),
  );
  assert.ok(perField.stats().fullStyleScans >= dates.length * 3);
  perField.renderer.dispose();
  bulk.render("bulk filled", filledDates(), { animateContent: false });
  const readsBeforeDelete = bulk.stats().styleReads;
  bulk.render(
    "bulk delete",
    dates.map((date) => card(date, false)),
    { animateContent: false },
  );
  assert.equal(bulk.calendar.children.length, dates.length);
  assert.equal(bulk.stats().fullStyleScans, 0);
  assert.equal(
    bulk.stats().styleReads,
    readsBeforeDelete,
    "Bulk deletion must not read computed styles for outgoing snapshots",
  );
  assert.equal(
    bulk.effects.length,
    0,
    "Bulk deletion must not schedule one animation per disappearing field",
  );
  assert.equal(
    bulk.calendar.querySelectorAll(".calendar-day-content-outgoing").length,
    0,
  );
  bulk.render(
    "bulk pending",
    dates.map((date) => {
      const node = card(date, false);
      tags(node, ["待录入"]);
      return node;
    }),
    { animateContent: false },
  );
  const readsBeforeAdding = bulk.stats().styleReads;
  bulk.render(
    "bulk added",
    dates.map((date) => card(date, true)),
    {
      animateContent: false,
    },
  );
  assert.equal(
    bulk.stats().styleReads,
    readsBeforeAdding,
    "Bulk import does not snapshot outgoing status tags",
  );
  assert.equal(
    bulk.calendar.querySelectorAll(".calendar-day-content-outgoing").length,
    0,
  );
  bulk.renderer.dispose();
  // Completing a partial record adds totals/source reveals alongside existing
  // clocks. Those independent reveals must not suppress placeholder rolling.
  for (const addSource of [false, true]) {
    const clocks = fixture();
    const partialCard = () => {
      const node = card("2026-11-30", false);
      node
        .querySelector(".daytime-content")
        .append(
          new Element("span", "day-time-value", "08:00"),
          new Element("span", "day-time-value day-time-placeholder", "H:M"),
        );
      return node;
    };
    clocks.render("partial record", [partialCard()], { animateContent: false });
    const previousEnd = clocks.calendar.querySelectorAll(".day-time-value")[1];
    const complete = card("2026-11-30", true);
    complete
      .querySelector(".daytime-content")
      .replaceChildren(
        new Element("span", "day-time-value", "08:00"),
        new Element("span", "day-time-value", "17:30"),
      );
    if (addSource) sourceIcon(complete, "manual");
    clocks.numberWrites.length = 0;
    clocks.render("completed clock-out", [complete]);
    const end = clocks.numberWrites.find(({ value }) => value === "17:30");
    assert.equal(end.options.clockParts, true);
    assert.ok(!end.field.classList.contains("day-time-placeholder"));
    assert.equal(
      end.field,
      previousEnd,
      "Keep the placeholder's number history",
    );
    assert.equal(
      end.options.motion,
      true,
      "H:M rolls into digits while new totals and source icons fade in",
    );
    assert.ok(
      clocks.numberWrites
        .filter(({ field }) => !field.matches(".day-time-value"))
        .every(({ options }) => !options.motion),
      "New totals use their group reveal without overlapping digit rolls",
    );
    assert.ok(
      !clocks.effects.some(({ field }) => field.matches(".daytime-content")),
    );
    clocks.numberWrites.length = 0;
    clocks.render("clear clock-out during totals reveal", [partialCard()]);
    const cleared = clocks.numberWrites.find(({ value }) => value === "H:M");
    assert.equal(cleared.field, previousEnd);
    assert.ok(cleared.field.classList.contains("day-time-placeholder"));
    assert.equal(
      cleared.options.motion,
      true,
      "Cleared clocks roll back to H:M",
    );
    clocks.renderer.dispose();
  }
  const f = fixture();
  f.render("empty", [card("2026-11-02", false), card("2026-11-03", false)]);
  assert.equal(f.effects.length, 0);
  const header = f.calendar.children[0].querySelector(".daytop");
  f.render("import", [card("2026-11-02", true), card("2026-11-03", false)]);
  assert(f.insertions.length > 0);
  assert(
    f.insertions.every(({ opacity }) => opacity === "0"),
    "New data is hidden before attachment, not after reconciliation",
  );
  assert(
    f.numberMotions.every((motion) => !motion),
    "The group fade must not overlap digit rolling",
  );
  assert.equal(
    f.effects.length,
    3,
    "Fade clocks, hours and cumulative average",
  );
  assert.equal(
    f.calendar.children[0].querySelector(".daytop"),
    header,
    "Retain the date header",
  );
  for (const effect of f.effects) {
    assert.equal(effect.frames[0].opacity, 0);
    assert.equal(effect.frames[1].opacity, 1);
    assert.equal(effect.options.duration, 300);
    assert(!effect.field.closest(".daytop"));
  }
  f.render("selected", [card("2026-11-02", true), card("2026-11-03", false)]);
  assert.equal(f.effects.length, 3, "Unchanged data does not replay");
  assert(
    f.effects.every((effect) => !effect.cancelled),
    "Selection does not cut off the reveal",
  );
  f.effects.forEach((effect) => effect.finish());
  await Promise.resolve();
  assert(
    f.effects.every((effect) => effect.opacityAfterNativeCancel === "1"),
    "Native fill cleanup cannot flash back to the hidden pose",
  );
  await Promise.resolve();
  await Promise.resolve();
  assert(
    f.effects.every((effect) => effect.field.style.opacity === ""),
    "Release temporary opacity after finishing",
  );
  f.render("second import", [
    card("2026-11-02", true),
    card("2026-11-03", true),
  ]);
  assert.equal(f.effects.length, 6, "Only newly filled dates animate");
  f.renderer.dispose();
  assert(
    f.effects.every(
      (effect) => effect.field.style.opacity === "" && effect.cancelled,
    ),
  );
  for (const suppress of ["hidden", "loading", "navigation", "disabled"]) {
    const off = fixture();
    off.render("empty", [card("2026-11-02", false)]);
    if (suppress === "navigation")
      off.calendar.dataset.calendarTravel = "month";
    else if (suppress !== "disabled") off.flags[suppress] = true;
    off.render("filled", [card("2026-11-02", true)], {
      animateContent: suppress !== "disabled",
    });
    assert.equal(off.effects.length, 0, suppress);
  }
  const incoming = fixture();
  incoming.render("new month", [card("2026-09-01", true)]);
  assert.equal(
    incoming.effects.length,
    3,
    "Importing a different month also reveals new attendance",
  );
  incoming.render("replace", [card("2026-10-01", false)]);
  assert(
    incoming.effects.every((effect) => effect.cancelled),
    "Removed dates release their reveal",
  );
  const handoff = fixture();
  handoff.render("empty", [card("2026-11-02", false)]);
  handoff.render("initial", [card("2026-11-02", true)]);
  handoff.effects.forEach(({ field }) => {
    field.sampleOpacity = "0.4";
  });
  const replacement = card("2026-11-02", true);
  replacement.querySelector(".day-time-value").textContent = "08:51 – 20:51";
  replacement.querySelector(".day-total-hours").textContent = "10.01 h";
  replacement.querySelector(".day-average-value").textContent = "1.61";
  handoff.render("updated during reveal", [replacement]);
  assert.equal(handoff.effects.length, 4);
  for (const effect of handoff.effects.slice(3)) {
    assert.equal(
      effect.frames[0].opacity,
      0.4,
      "Replaced content continues from its painted opacity",
    );
    assert.equal(
      effect.options.duration,
      150,
      "Keep the remaining reveal time",
    );
  }
  assert.equal(handoff.effects[0].cancelled, true);
  assert(
    handoff.effects.slice(1, 3).every((effect) => !effect.cancelled),
    "Retained hours and average groups continue their original reveal",
  );
  handoff.effects.forEach((effect) => effect.finish());
  await Promise.resolve();
  assert(
    handoff.effects
      .slice(3)
      .every((effect) => effect.opacityAfterNativeCancel === "1"),
  );
  await Promise.resolve();
  await Promise.resolve();
  handoff.renderer.dispose();
  const retained = fixture();
  retained.render("empty before retained reveal", [card("2026-11-19", false)]);
  const firstPair = card("2026-11-19", true);
  sourcePair(firstPair);
  retained.render("reveal retained group", [firstPair]);
  const clockReveal = retained.effects.find(({ field }) =>
    field.matches(".daytime-content"),
  );
  clockReveal.field.sampleOpacity = "0.4";
  const editedPair = card("2026-11-19", true);
  sourcePair(editedPair);
  editedPair.querySelector(".day-time-value").textContent = "08:51 – 20:51";
  retained.render("edit clocks during retained reveal", [editedPair]);
  assert.equal(
    retained.calendar.querySelector(".daytime-content"),
    clockReveal.field,
  );
  await settle(retained.effects);
  assert.equal(
    clockReveal.opacityAfterNativeCancel,
    "1",
    "Finishing a retained source group cannot briefly expose its sampled mid-animation opacity",
  );
  retained.renderer.dispose();
  const removed = fixture(),
    original = card("2026-11-21", true);
  sourceIcon(original, "manual");
  tags(original, ["加班", "请假"]);
  removed.render("before reset", [original], { animateContent: false });
  const fixedHeader = removed.calendar.children[0].querySelector(".daytop");
  removed.render("reset", [card("2026-11-21", false)]);
  assert.equal(
    removed.effects.length,
    5,
    "Fade time with its source icon, hours, average and both removed tags",
  );
  const oldDrawing = removed.calendar.querySelectorAll(
    ".calendar-day-content-outgoing",
  );
  assert.equal(oldDrawing.length, 5);
  assert.equal(
    removed.calendar.children[0].querySelector(".daytop"),
    fixedHeader,
  );
  assert.ok(oldDrawing.some((field) => field.textContent.includes("08:50")));
  assert.ok(oldDrawing.some((field) => field.textContent.includes("加班")));
  assert.ok(
    oldDrawing.some(
      (field) =>
        field.querySelector("use")?.getAttribute("href") ===
        "#icon-pencil-plus",
    ),
  );
  for (const effect of removed.effects) {
    assert.equal(effect.frames[0].opacity, 1);
    assert.equal(effect.frames[1].opacity, 0);
    assert.equal(effect.options.duration, 220);
    assert.equal(effect.field.getAttribute("aria-hidden"), "true");
    assert.equal(effect.field.inert, true);
    assert.equal(effect.field.style.left, "9px");
    assert.equal(effect.field.style.top, "29px");
    assert.equal(
      effect.field.querySelectorAll(
        ".day-time-value, .day-total-hours, .record-source-dot, [data-hint-text]",
      ).length,
      0,
      "Snapshots cannot be reconciled or trigger hints",
    );
  }
  removed.render("selection during exit", [card("2026-11-21", false)]);
  assert.equal(
    removed.effects.length,
    5,
    "Selection does not restart disappearance",
  );
  assert.ok(removed.effects.every((effect) => !effect.cancelled));
  await settle(removed.effects);
  assert.ok(
    removed.effects.every((effect) => effect.opacityAfterNativeCancel === "0"),
    "Native exit cleanup must expose transparent snapshots before their DOM removal",
  );
  assert.equal(
    removed.calendar.querySelectorAll(".calendar-day-content-outgoing").length,
    0,
  );
  // A manual override can be added/reset while the OA clocks remain visible.
  const icons = fixture(),
    oaOnly = card("2026-11-19", true);
  sourceIcon(oaOnly, "oa");
  icons.render("system only", [oaOnly], { animateContent: false });
  const override = card("2026-11-19", true);
  sourcePair(override);
  icons.render("manual added", [override]);
  assert.equal(
    icons.effects.length,
    1,
    "Only the newly added manual icon fades in",
  );
  assert.ok(icons.effects[0].field.matches(".record-source-dot.manual"));
  assert.equal(icons.effects[0].frames[0].opacity, 0);
  assert.equal(icons.effects[0].frames[1].opacity, 1);
  const unchangedOverride = card("2026-11-19", true);
  sourcePair(unchangedOverride);
  icons.render("selected during icon reveal", [unchangedOverride]);
  assert.equal(
    icons.effects.length,
    1,
    "A retained source toggle does not restart its icon reveal",
  );
  // Reset halfway through the reveal must start from its painted opacity.
  icons.effects[0].field.sampleOpacity = "0.4";
  const resetOA = card("2026-11-19", true);
  sourceIcon(resetOA, "oa");
  icons.render("manual reset", [resetOA]);
  assert.equal(icons.effects.length, 2);
  assert.equal(icons.effects[1].frames[0].opacity, 0.4);
  assert.equal(icons.effects[1].frames[1].opacity, 0);
  assert.equal(
    icons.effects[1].field.querySelector("use").getAttribute("href"),
    "#icon-pencil-plus",
  );
  const iconGhost = icons.effects[1].field,
    frozenIcon = iconGhost.children[0];
  assert.equal(
    frozenIcon.style.width,
    "16px",
    "A scaled icon must retain its original SVG viewport, not be resized to its 12px painted bounds",
  );
  assert.equal(
    frozenIcon.style.position,
    "absolute",
    "The outgoing root cannot enter a new inline formatting context",
  );
  assert.equal(frozenIcon.style.transform, "matrix(0.75, 0, 0, 0.75, 19, 0)");
  assert.equal(frozenIcon.style.left, "-19px");
  assert.equal(frozenIcon.style.top, "-4px");
  assert.equal(iconGhost.style.left, "28.25px");
  assert.equal(iconGhost.style.top, "33.5px");
  assert.ok(icons.effects[0].cancelled);
  assert.equal(
    icons.calendar.querySelectorAll(".record-source-dot.oa").length,
    1,
  );
  icons.renderer.dispose();
  assert.equal(
    icons.calendar.querySelectorAll(".calendar-day-content-outgoing").length,
    0,
  );
  const movingExit = fixture(),
    movingPair = card("2026-11-19", true);
  sourcePair(movingPair);
  movingExit.render("before moving exit", [movingPair], {
    animateContent: false,
  });
  const movingIcon = movingExit.calendar.querySelector(
    ".record-source-dot.manual",
  );
  movingIcon.sampleTransform = "matrix(0.9, 0, 0, 0.9, 8.25, 0)";
  movingIcon.paintedBounds = {
    left: 118.5,
    top: 82.1,
    width: 14.4,
    height: 14.4,
  };
  const movingReset = card("2026-11-19", true);
  sourceIcon(movingReset, "oa");
  movingExit.render("reset mid transform", [movingReset]);
  const movingGhost = movingExit.effects[0].field,
    movingCopy = movingGhost.children[0];
  assert.equal(movingCopy.style.width, "16px");
  assert.equal(movingCopy.style.transform, movingIcon.sampleTransform);
  const viewportX =
      100 +
      1 +
      parseFloat(movingGhost.style.left) +
      parseFloat(movingCopy.style.left) +
      8.25,
    viewportY =
      50 +
      1 +
      parseFloat(movingGhost.style.top) +
      parseFloat(movingCopy.style.top) +
      16 * (1 - 0.9);
  assert.ok(
    Math.abs(viewportX - 118.5) < 1e-6,
    "The fade starts at exactly the currently painted horizontal coordinate",
  );
  assert.ok(
    Math.abs(viewportY - 82.1) < 1e-6,
    "The transform origin cannot introduce a vertical step either",
  );
  assert.equal(movingExit.effects[0].frames.length, 2);
  assert.ok(
    movingExit.effects[0].frames.every(
      (frame) => Object.keys(frame).join() === "opacity",
    ),
    "Disappearance changes opacity alone, never geometry",
  );
  movingExit.renderer.dispose();
  const concurrent = fixture(),
    base = card("2026-11-19", true);
  sourceIcon(base, "oa");
  concurrent.render("OA before overlap", [base], { animateContent: false });
  const newPair = card("2026-11-19", true);
  sourcePair(newPair);
  concurrent.render("manual icon entering", [newPair]);
  const iconReveal = concurrent.effects[0],
    retainedIcon = iconReveal.field,
    retainedToggle = concurrent.calendar.querySelector(".source-toggle"),
    retainedDots = retainedToggle.children.slice();
  assert.equal(
    concurrent.calendar.querySelectorAll("[data-source-transition]").length,
    0,
  );
  const manualFirst = card("2026-11-19", true);
  sourcePair(manualFirst, "manual");
  concurrent.render("switch priority during fade", [manualFirst]);
  assert.equal(
    concurrent.effects.length,
    1,
    "Switching priority leaves transform entirely to CSS",
  );
  assert.equal(
    concurrent.calendar.querySelector(".source-toggle"),
    retainedToggle,
  );
  assert.equal(retainedToggle.getAttribute("aria-pressed"), "true");
  assert.deepEqual(
    retainedToggle.querySelectorAll("[data-source-transition]"),
    retainedDots,
  );
  assert.ok(
    !iconReveal.cancelled,
    "Source switching must not cancel the icon's opacity effect",
  );
  assert.equal(
    concurrent.calendar.querySelector(".record-source-dot.manual"),
    retainedIcon,
  );
  const systemFirst = card("2026-11-19", true);
  sourcePair(systemFirst);
  concurrent.render("reverse priority during overlap", [systemFirst]);
  assert.equal(retainedToggle.getAttribute("aria-pressed"), "false");
  assert.equal(concurrent.effects.length, 1);
  assert.ok(
    !iconReveal.cancelled,
    "Reversing priority leaves the same reveal running",
  );
  await settle([iconReveal]);
  assert.equal(iconReveal.opacityAfterNativeCancel, "1");
  assert.deepEqual(
    retainedToggle.querySelectorAll("[data-source-transition]"),
    retainedDots,
  );
  const readsBeforeSwitch = concurrent.stats().styleReads;
  concurrent.render("switch priority at rest", [manualFirst]);
  assert.equal(concurrent.stats().styleReads, readsBeforeSwitch);
  assert.equal(concurrent.effects.length, 1);
  concurrent.render("suppress motion", [systemFirst], {
    animateContent: false,
  });
  assert.equal(retainedToggle.getAttribute("aria-pressed"), "false");
  assert.equal(
    retainedToggle.querySelectorAll("[data-source-transition]").length,
    0,
  );
  concurrent.render("switch priority again", [manualFirst]);
  assert.deepEqual(
    retainedToggle.querySelectorAll("[data-source-transition]"),
    retainedDots,
  );
  concurrent.renderer.dispose();
  assert.equal(
    retainedToggle.querySelectorAll("[data-source-transition]").length,
    0,
  );
  const clockRange = (nextDay, priority) => {
    const node = card("2026-11-20", true),
      end = new Element("span", "day-time-end"),
      marker = new Element("span", "day-next-day", "⁺¹");
    marker.setAttribute("aria-hidden", String(!nextDay));
    end.append(new Element("span", "day-time-value", "00:00"), marker);
    node.querySelector(".daytime-content").append(end);
    if (priority) sourcePair(node, priority);
    return node;
  };
  for (const priority of [null, "oa"]) {
    const clocks = fixture(),
      sameDay = clockRange(false, priority),
      nextDay = clockRange(true, priority);
    clocks.render("same-day end", [sameDay], { animateContent: false });
    const marker = clocks.calendar.querySelector(".day-next-day"),
      source = clocks.calendar.querySelector(".source-toggle");
    assert.equal(marker.hasAttribute("data-next-day-transition"), false);
    clocks.render("next-day end", [nextDay]);
    assert.equal(clocks.calendar.querySelector(".day-next-day"), marker);
    assert.equal(marker.getAttribute("aria-hidden"), "false");
    assert.equal(marker.hasAttribute("data-next-day-transition"), true);
    clocks.render("return to same day", [sameDay]);
    assert.equal(clocks.calendar.querySelector(".day-next-day"), marker);
    assert.equal(marker.getAttribute("aria-hidden"), "true");
    assert.equal(marker.hasAttribute("data-next-day-transition"), true);
    assert.equal(clocks.calendar.querySelector(".source-toggle"), source);
    clocks.render("next-day end without motion", [nextDay], {
      animateContent: false,
    });
    assert.equal(marker.getAttribute("aria-hidden"), "false");
    assert.equal(marker.hasAttribute("data-next-day-transition"), false);
    clocks.renderer.dispose();
  }
  const partial = fixture(),
    twoTags = card("2026-11-21", true),
    oneTag = card("2026-11-21", true);
  tags(twoTags, ["加班", "请假"]);
  tags(oneTag, ["加班"]);
  partial.render("two tags", [twoTags], { animateContent: false });
  partial.render("one tag", [oneTag]);
  assert.equal(
    partial.effects.length,
    1,
    "An individual removed tag fades while retained tags stay visible",
  );
  assert.equal(partial.effects[0].field.textContent, "请假");
  partial.render("new month during exit", [card("2026-12-01", false)]);
  assert.ok(
    partial.effects[0].cancelled,
    "Removed cards release outgoing animation handles",
  );
  for (const suppress of ["hidden", "loading", "navigation", "disabled"]) {
    const off = fixture(),
      before = card("2026-11-21", true);
    sourceIcon(before, "manual");
    tags(before, ["加班"]);
    off.render("before reset", [before], { animateContent: false });
    if (suppress === "navigation")
      off.calendar.dataset.calendarTravel = "month";
    else if (suppress !== "disabled") off.flags[suppress] = true;
    off.render("reset", [card("2026-11-21", false)], {
      animateContent: suppress !== "disabled",
    });
    assert.equal(
      off.effects.length,
      0,
      "Suppress outgoing effects: " + suppress,
    );
    assert.equal(
      off.calendar.querySelectorAll(".calendar-day-content-outgoing").length,
      0,
    );
  }
  console.log(
    "Attendance content motion verified: 42-cell batch fade continuity, planned/artwork suppression, reveal, reset fade-out, individual source icons and tags, frozen paint, interruption, cleanup and navigation suppression without a browser.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
