"use strict";
// Exercise SVG reconciliation and animation frames with an XML DOM in Node.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { DOMParser, XMLSerializer } = require(
  require.resolve("@xmldom/xmldom", { paths: [require.resolve("epubjs")] }),
);
const root = path.resolve(
  process.argv.slice(2).find((argument) => !argument.startsWith("--")) ||
    path.join(__dirname, "../../.."),
);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const parser = new DOMParser();
const serializer = new XMLSerializer();
const parse = (markup) =>
  parser.parseFromString(
    '<svg xmlns="http://www.w3.org/2000/svg">' + markup + "</svg>",
    "application/xml",
  ).documentElement;
const prototype = Object.getPrototypeOf(parse(""));
const styles = new WeakMap();
const kebab = (name) => name.replace(/[A-Z]/g, (s) => "-" + s.toLowerCase());
function simple(node, selector) {
  const negatives = [...selector.matchAll(/:not\(([^)]+)\)/g)];
  if (negatives.some(([, part]) => simple(node, part))) return false;
  selector = selector.replace(/:not\([^)]+\)/g, "");
  const tag = selector.match(/^[\w-]+/)?.[0];
  if (tag && node.tagName !== tag) return false;
  for (const [, name] of selector.matchAll(/\.([\w-]+)/g))
    if (!(node.getAttribute("class") || "").split(" ").includes(name))
      return false;
  for (const [, name, operator, value] of selector.matchAll(
    /\[([\w-]+)(?:(\*=|=)["']?([^"'\]]+)["']?)?\]/g,
  )) {
    if (!node.hasAttribute(name)) return false;
    if (operator === "=" && node.getAttribute(name) !== value) return false;
    if (operator === "*=" && !node.getAttribute(name).includes(value))
      return false;
  }
  return true;
}
function matches(node, selector) {
  return selector.split(",").some((part) => {
    const pieces = part.trim().split(/\s+/);
    if (!simple(node, pieces.pop())) return false;
    let parent = node.parentElement;
    while (pieces.length) {
      const piece = pieces.pop();
      while (parent && !simple(parent, piece)) parent = parent.parentElement;
      if (!parent) return false;
      parent = parent.parentElement;
    }
    return true;
  });
}
Object.defineProperties(prototype, {
  id: {
    get() {
      return this.getAttribute("id");
    },
  },
  dataset: {
    get() {
      const node = this;
      return new Proxy(
        {},
        {
          get: (_target, name) =>
            node.getAttribute("data-" + kebab(name)) ?? undefined,
          set: (_target, name, value) => {
            node.setAttribute("data-" + kebab(name), String(value));
            return true;
          },
          deleteProperty: (_target, name) => {
            node.removeAttribute("data-" + kebab(name));
            return true;
          },
        },
      );
    },
  },
  style: {
    get() {
      if (!styles.has(this)) {
        const values = new Map();
        styles.set(
          this,
          new Proxy(
            {
              getPropertyValue: (name) => values.get(name) || "",
              setProperty: (name, value) => values.set(name, String(value)),
              removeProperty: (name) => values.delete(name),
            },
            {
              get: (target, name) =>
                name in target ? target[name] : values.get(kebab(name)) || "",
              set: (_target, name, value) => {
                values.set(kebab(name), String(value));
                return true;
              },
            },
          ),
        );
      }
      return styles.get(this);
    },
  },
  classList: {
    get() {
      const node = this;
      return {
        contains: (name) =>
          (node.getAttribute("class") || "").split(" ").includes(name),
        add: (name) =>
          node.setAttribute(
            "class",
            (node.getAttribute("class") || "") + " " + name,
          ),
        remove: (name) =>
          node.setAttribute(
            "class",
            (node.getAttribute("class") || "")
              .split(" ")
              .filter((s) => s !== name)
              .join(" "),
          ),
      };
    },
  },
  innerHTML: {
    get() {
      return [...this.childNodes]
        .map((node) => serializer.serializeToString(node))
        .join("");
    },
    set(markup) {
      this.replaceChildren(
        ...[...parse(markup).children].map((node) =>
          this.ownerDocument.importNode(node, true),
        ),
      );
    },
  },
});
prototype.matches = function (selector) {
  return matches(this, selector);
};
prototype.querySelectorAll = function (selector) {
  if (selector.startsWith(":scope > "))
    return [...this.children].filter((node) =>
      matches(node, selector.slice(9)),
    );
  return [...this.children].flatMap((node) => [
    ...(matches(node, selector) ? [node] : []),
    ...node.querySelectorAll(selector),
  ]);
};
prototype.querySelector = function (selector) {
  return this.querySelectorAll(selector)[0] || null;
};
prototype.append = function (...nodes) {
  nodes.forEach((node) => this.appendChild(node));
};
prototype.replaceChildren = function (...nodes) {
  while (this.firstChild) this.removeChild(this.firstChild);
  this.append(...nodes);
};
prototype.remove = function () {
  this.parentNode?.removeChild(this);
};
prototype.animate = function () {};
prototype.getBoundingClientRect = function () {
  return { width: parseFloat(this.style.width) || 100 };
};
const app = {
  ui: {
    animationCompat: { preference: () => preference },
    numbers: { settle() {}, reveal() {} },
  },
  i18n: { duration: String },
};
const preference = { matches: false };
const realm = vm.createContext({ WorkTimeApp: app });
for (const [file, runtime, name] of [
  ["analysis-graphics", "application", "createAnalysisGraphics"],
  ["analysis-renderer", "agenda", "createAnalysisRenderer"],
]) {
  let source = read(`assets/js/ui/${file}.js`);
  if (process.argv.includes("--published")) {
    const bundle = read(`_site/assets/js/ui/${runtime}-runtime.min.js`);
    source = null;
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (
        node.type === "AssignmentExpression" &&
        node.left?.property?.name === name
      )
        source = bundle.slice(node.start, node.end);
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
      }
    }
    visit(acorn.parse(bundle, { ecmaVersion: "latest" }));
    assert(source, `Published runtime contains ${name}`);
  }
  vm.runInContext(source, realm);
}
const graphics = app.ui.createAnalysisGraphics({
  escape: String,
  t: String,
  number: String,
  date: String,
});
const data = {
  referenceStart: 480,
  referenceEnd: 1050,
  chartDays: [],
  days: [],
  calendarDays: [
    { date: "2026-11-21", work: true },
    { date: "2026-11-22", work: true },
  ],
  longest: { dates: [], count: 0 },
  asOf: "2026-11-30",
};
function axis(overnight, end = 1800) {
  const markup = graphics.chart(
    {
      ...data,
      chartDays: overnight
        ? [{ date: "2026-11-21", start: 480, end, work: true, overtime: 60 }]
        : [],
    },
    1000,
    600,
  );
  return parse(markup)
    .querySelectorAll(".analysis-lane")
    .map((node) => serializer.serializeToString(node))
    .join("");
}
let now = 0,
  frame;
const window = {
  Element: parse("").constructor,
  document: { hidden: false },
  performance: { now: () => now },
  requestAnimationFrame: (callback) => {
    frame = callback;
    return 1;
  },
  cancelAnimationFrame() {},
  CSS: { supports: (_type, value) => /^(#|color-mix\()/.test(value) },
  DOMMatrix: class {
    m41 = 0;
  },
  getComputedStyle: (node) => ({
    getPropertyValue: (name) =>
      node.style.getPropertyValue(name) ||
      (name === "opacity"
        ? node.matches('.analysis-legend-conditional[data-active="false"]')
          ? "0"
          : "1"
        : name === "fill" && node.matches(".analysis-date")
          ? node.matches('[data-workday="false"], .is-future')
            ? "#aaa"
            : node.matches(".is-today")
              ? "#c36"
              : "#555"
          : name === "stroke" || name === "fill"
            ? "#555"
            : ""),
    get opacity() {
      return this.getPropertyValue("opacity");
    },
  }),
};
const nodes = new Map();
const renderer = app.ui.createAnalysisRenderer({
  window,
  element: (id) => {
    if (!nodes.has(id)) nodes.set(id, parse(""));
    return nodes.get(id);
  },
  onFrame() {},
});
const container = parse("");
const tick = (minute) =>
  container.querySelector('[data-minute="' + minute + '"]:not([data-exiting])');
const y = (grid) => Number(grid.querySelector("line").getAttribute("y1"));
const carryLane = () =>
  container.querySelector('.analysis-lane[data-lane="carry"]');
const translateY = (node) =>
  Number(
    node.getAttribute("transform")?.match(/translate\(0\s+(-?[\d.]+)\)/)?.[1] ||
      0,
  );
function transition(expand) {
  renderer.animated = false;
  renderer.syncMarkup(container, axis(!expand));
  const lane = container.querySelector('[data-lane="start"]');
  const shared = tick(480),
    before = y(shared);
  const sharedEnd = tick(1050);
  const extra = expand ? null : carryLane();
  const extraBottom = expand ? null : tick(1440);
  const target = parse(axis(expand));
  const targetY = y(target.querySelector('[data-minute="480"]'));
  renderer.animated = true;
  renderer.syncMarkup(container, axis(expand));
  assert.equal(
    container.querySelector('[data-lane="start"]'),
    lane,
    "The axis lane is retained across clock modes",
  );
  assert.equal(
    tick(480),
    shared,
    "A common clock tick retains the same DOM node",
  );
  assert.equal(y(shared), before);
  assert.equal(
    tick(1050),
    sharedEnd,
    "Evening ticks also retain their identity",
  );
  assert.equal(lane.style.opacity, "", "The whole axis never fades");
  const changing = expand ? carryLane() : extra;
  const from = translateY(changing);
  const changingBottom = expand ? tick(1440) : extraBottom;
  const bottomFrom = y(changingBottom);
  assert.equal(changing.style.opacity, expand ? "0" : "1");
  renderer.runMotion();
  now += 140;
  frame(now);
  assert.equal(y(shared), before, "Grid lines wait while the data fades out");
  assert.equal(changing.style.opacity, expand ? "0" : "1");
  now += 180;
  frame(now);
  assert.ok(
    y(shared) > Math.min(before, targetY) &&
      y(shared) < Math.max(before, targetY),
  );
  assert.equal(
    shared.style.opacity,
    "",
    "Common ticks remain visible while moving",
  );
  assert.ok(
    Number(changing.style.opacity) > 0 && Number(changing.style.opacity) < 1,
  );
  assert.ok(
    expand ? translateY(changing) > from : translateY(changing) < from,
    "The compact continuation band slides vertically while fading",
  );
  assert.equal(lane.style.opacity, "");
  assert.equal(sharedEnd.style.opacity, "");
  assert.ok(
    expand ? y(changingBottom) < bottomFrom : y(changingBottom) > bottomFrom,
    "The lower range enters from below and exits downward",
  );
  assert.ok(
    Number(changingBottom.style.opacity) > 0 &&
      Number(changingBottom.style.opacity) < 1,
  );
  now += 180;
  frame(now);
  assert.equal(y(shared), targetY);
  assert.equal(container.querySelectorAll("[data-exiting]").length, 0);
  assert.equal(Boolean(tick(0)), expand);
  assert.equal(shared.style.opacity, "");
  if (expand) assert.equal(carryLane().getAttribute("transform"), null);
}
transition(true);
transition(false);
// Interrupt an expansion and reverse immediately: no detached exit rows remain.
renderer.animated = true;
renderer.syncMarkup(container, axis(true));
renderer.runMotion();
now += 310;
frame(now);
renderer.stopMotion(false);
renderer.syncMarkup(container, axis(false));
renderer.runMotion();
now += 1000;
frame(now);
assert.equal(container.querySelectorAll("[data-exiting]").length, 0);
assert.equal(tick(0), null);
assert.equal(container.querySelector('[data-lane="start"]').style.opacity, "");
// Reverse an exit into another entry as well; obsolete band nodes are removed.
renderer.animated = false;
renderer.syncMarkup(container, axis(true));
renderer.animated = true;
renderer.syncMarkup(container, axis(false));
renderer.runMotion();
now += 310;
frame(now);
renderer.stopMotion(false);
renderer.syncMarkup(container, axis(true));
renderer.runMotion();
now += 1000;
frame(now);
assert.equal(
  container.querySelectorAll('.analysis-lane[data-lane="carry"]').length,
  1,
);
assert.equal(carryLane().getAttribute("transform"), null);
assert.equal(carryLane().style.opacity, "");
// Conditional chart legends fade in permanent slots without changing geometry.
const legend = parse("");
legend.setAttribute("id", "analysisChartLegend");
const legendMarkup = (end) =>
  graphics.chartLegend({
    ...data,
    chartDays: [{ date: "2026-11-21", start: 480, end, work: true }],
  });
for (const [end, late, midnight] of [
  [1260, false, false],
  [1261, true, false],
  [1440, true, false],
  [1800, true, true],
]) {
  const markup = parse(legendMarkup(end));
  assert.equal(
    markup.querySelector('[data-key="late"]').dataset.active === "true",
    late,
  );
  assert.equal(
    markup.querySelector('[data-key="midnight"]').dataset.active === "true",
    midnight,
  );
}
for (const key of ["late", "midnight"])
  assert.equal(
    parse(graphics.chartLegend(data))
      .querySelector('[data-key="' + key + '"]')
      .getAttribute("aria-hidden"),
    "true",
    "Unused legend slots stay in layout but are hidden from assistive technology",
  );
const carryOnly = graphics.chartLegend({
  ...data,
  carryIn: [{ date: "2026-11-20", end: 1800 }],
});
assert.ok(
  parse(carryOnly).querySelector('[data-key="midnight"]').dataset.active ===
    "true",
  "Carry-in alone needs its continuation legend",
);
renderer.animated = false;
renderer.syncMarkup(legend, legendMarkup(1260));
const observed = legend.querySelector('[data-key="observed"]');
renderer.animated = true;
renderer.syncMarkup(legend, legendMarkup(1800));
const special = legend.querySelector('[data-key="late"]');
assert.equal(special.style.opacity, "0");
assert.equal(special.style.width, "");
renderer.runMotion();
now += 100;
frame(now);
assert.ok(
  Number(special.style.opacity) > 0 && Number(special.style.opacity) < 1,
);
for (const item of legend.children) {
  assert.equal(
    item.style.width,
    "",
    "Legend widths remain unchanged during fading",
  );
  assert.equal(item.style.marginInlineStart, "");
  assert.equal(item.style.transform, "");
}
now += 300;
frame(now);
assert.equal(special.style.width, "");
assert.equal(legend.querySelector('[data-key="observed"]'), observed);
renderer.syncMarkup(legend, legendMarkup(1260));
renderer.runMotion();
now += 100;
frame(now);
assert.ok(
  Number(special.style.opacity) > 0 && Number(special.style.opacity) < 1,
);
assert.equal(special.getAttribute("aria-hidden"), "true");
// Reverse a disappearing legend before it finishes.
renderer.stopMotion(false);
renderer.syncMarkup(legend, legendMarkup(1800));
renderer.runMotion();
now += 500;
frame(now);
assert.equal(legend.querySelectorAll('[data-key="late"]').length, 1);
assert.equal(legend.querySelectorAll('[data-key="midnight"]').length, 1);
assert.equal(legend.querySelectorAll("[data-exiting]").length, 0);
renderer.syncMarkup(legend, legendMarkup(1260));
renderer.runMotion();
now += 500;
frame(now);
assert.equal(legend.querySelector('[data-key="late"]').dataset.active, "false");
assert.equal(
  legend.querySelector('[data-key="midnight"]').dataset.active,
  "false",
);
assert.equal(legend.children.length, 5);
assert.equal(legend.querySelector('[data-key="late"]'), special);
// Month background bands fade at fixed geometry, with no overlap between the
// old month and the incoming date-by-date reveal, even for unequal month lengths.
const backgrounds = parse("");
function backgroundMarkup(count, allWork = false) {
  const month = count === 28 ? "2027-02" : count === 30 ? "2026-11" : "2026-10";
  const markup = graphics.chart(
    {
      ...data,
      calendarDays: Array.from({ length: count }, (_, index) => ({
        date: month + "-" + String(index + 1).padStart(2, "0"),
        work: allWork || (index !== 0 && index % 7 < 5),
        holiday: index === 0,
      })),
    },
    1000,
    600,
  );
  return serializer.serializeToString(
    parse(markup).querySelector(".analysis-rest-bands"),
  );
}
const dimensions = (band) =>
  ["x", "y", "width", "height"].map((name) => band.getAttribute(name));
for (const [from, to] of [
  [31, 30],
  [30, 28],
  [28, 31],
]) {
  renderer.animated = false;
  renderer.syncMarkup(backgrounds, backgroundMarkup(from));
  const group = backgrounds.querySelector(".analysis-rest-bands");
  const oldDimensions = [...group.children].map(dimensions);
  const expected = [
    ...parse(backgroundMarkup(to)).querySelector(".analysis-rest-bands")
      .children,
  ].map(dimensions);
  renderer.animated = true;
  renderer.syncMarkup(backgrounds, backgroundMarkup(to));
  const incoming = [...group.children].filter(
    (node) => node.tagName === "rect",
  );
  const outgoing = group.querySelector(".analysis-rest-bands-outgoing");
  const started = now;
  renderer.runMotion();
  for (const time of [0, 110, 139, 140, 220, 299, 300, 400, 499, 500, 1100]) {
    now = started + time;
    frame(now);
    assert.deepEqual(
      incoming.map(dimensions),
      expected,
      "Incoming bands use their final width and position on every frame",
    );
    if (outgoing.parentNode) {
      assert.deepEqual([...outgoing.children].map(dimensions), oldDimensions);
      if (time <= 140)
        assert.equal(
          Number(outgoing.style.opacity),
          1,
          "Background colors wait until the latter part of the data fade-out",
        );
      if (time >= 300) assert.equal(Number(outgoing.style.opacity), 0);
    }
    if (time <= 300)
      assert.ok(incoming.every((band) => Number(band.style.opacity) === 0));
    if (time === 400) {
      assert.ok(
        incoming.every(
          (band) =>
            Number(band.style.opacity) > 0 && Number(band.style.opacity) < 1,
        ),
      );
      assert.ok(
        incoming.every(
          (band) => band.style.opacity === incoming[0].style.opacity,
        ),
        "Background bands reveal together as the first data returns",
      );
    }
  }
  assert.equal(group.querySelector(".analysis-rest-bands-outgoing"), null);
  assert.ok(incoming.every((band) => band.style.opacity === ""));
}
renderer.syncMarkup(backgrounds, backgroundMarkup(30));
renderer.runMotion();
now += 220;
frame(now);
const interruptedBandLayer = backgrounds.querySelector(
  ".analysis-rest-bands-outgoing",
);
const interruptedBandOpacity = interruptedBandLayer.style.opacity;
renderer.stopMotion(false);
assert.equal(interruptedBandLayer.style.opacity, interruptedBandOpacity);
assert.ok(
  interruptedBandLayer.parentNode,
  "An interrupted visible background survives until the next transition captures it",
);
renderer.syncMarkup(backgrounds, backgroundMarkup(28));
assert.equal(
  interruptedBandLayer.style.opacity,
  interruptedBandOpacity,
  "A new background transition retains the actual partial opacity",
);
renderer.runMotion();
now += 1000;
frame(now);
assert.equal(
  backgrounds.querySelectorAll(".analysis-rest-bands-outgoing").length,
  0,
);
assert.deepEqual(
  [...backgrounds.querySelector(".analysis-rest-bands").children].map(
    dimensions,
  ),
  [
    ...parse(backgroundMarkup(28)).querySelector(".analysis-rest-bands")
      .children,
  ].map(dimensions),
);
renderer.syncMarkup(backgrounds, backgroundMarkup(28, true));
renderer.runMotion();
now += 1000;
frame(now);
assert.equal(
  backgrounds.querySelectorAll(".analysis-rest-band").length,
  0,
  "An all-workday month clears every old background band",
);
// One shared clock hands off from old data, to backgrounds, to new data.
const layeredPlot = parse("");
function layeredMarkup(overnight) {
  return graphics.chart(
    {
      ...data,
      chartDays: [
        {
          date: "2026-11-01",
          start: 480,
          end: overnight ? 1800 : 1200,
          work: false,
          overtime: 60,
        },
      ],
      calendarDays: [
        { date: "2026-11-01", work: false },
        { date: "2026-11-02", work: false },
        ...(!overnight ? [{ date: "2026-11-03", work: true }] : []),
      ],
    },
    1000,
    600,
  );
}
renderer.animated = false;
renderer.syncMarkup(layeredPlot, layeredMarkup(true));
const morningTick = layeredPlot.querySelector(
  '[data-lane="start"] [data-minute="480"]',
);
const beforeMorning = y(morningTick);
const connector = layeredPlot.querySelector(
  '[data-key="range-2026-11-01"] .analysis-connector',
);
renderer.animated = true;
renderer.syncMarkup(layeredPlot, layeredMarkup(false));
const oldBands = layeredPlot.querySelector(".analysis-rest-bands-outgoing");
renderer.runMotion();
const newBand = [
  ...layeredPlot.querySelector(".analysis-rest-bands").children,
].find((node) => node.tagName === "rect");
now += 110;
frame(now);
assert.ok(
  Number(connector.style.opacity) > 0 && Number(connector.style.opacity) < 1,
);
assert.equal(y(morningTick), beforeMorning);
assert.equal(Number(oldBands.style.opacity), 1);
now += 110;
frame(now);
assert.equal(Number(connector.style.opacity), 0);
assert.notEqual(
  y(morningTick),
  beforeMorning,
  "Background motion overlaps the tail of the old data fade",
);
assert.ok(
  Number(oldBands.style.opacity) > 0 && Number(oldBands.style.opacity) < 1,
);
now += 80;
frame(now);
assert.equal(Number(connector.style.opacity), 0);
assert.equal(Number(oldBands.style.opacity), 0);
now += 100;
frame(now);
assert.equal(Number(connector.style.opacity), 0);
assert.ok(
  Number(newBand.style.opacity) > 0 && Number(newBand.style.opacity) < 1,
);
now += 50;
frame(now);
assert.ok(
  Number(connector.style.opacity) > 0 && Number(connector.style.opacity) < 1,
  "The new data starts before the background finishes, shortening the empty interval",
);
assert.notEqual(y(morningTick), 18);
now += 50;
frame(now);
assert.equal(y(morningTick), 18);
assert.equal(Number(newBand.style.opacity), 1);
assert.ok(
  Number(connector.style.opacity) > 0 && Number(connector.style.opacity) < 1,
);
now += 599;
frame(now);
assert.ok(Number(connector.style.opacity) < 1);
now += 1;
frame(now);
assert.equal(window.getComputedStyle(connector).opacity, "1");
assert.equal(layeredPlot.querySelector(".analysis-rest-bands-outgoing"), null);
renderer.animated = false;
renderer.syncMarkup(layeredPlot, layeredMarkup(false));
layeredPlot.querySelector(".analysis-range").remove();
renderer.animated = true;
renderer.syncMarkup(layeredPlot, layeredMarkup(false));
const newRange = layeredPlot.querySelector(".analysis-range");
const newConnector = newRange.querySelector(".analysis-connector");
renderer.runMotion();
now += 400;
frame(now);
assert.equal(
  Number(newConnector.style.opacity),
  0,
  "New records start with the overlapping data reveal",
);
now += 150;
frame(now);
assert.ok(
  Number(newConnector.style.opacity) > 0 &&
    Number(newConnector.style.opacity) < 1,
);
now += 550;
frame(now);
assert.equal(window.getComputedStyle(newConnector).opacity, "1");
// The first and last dates leave together, enter at most 300ms apart, and finish
// together for every month length. Endpoint shapes share the connector's clock.
function monthMarkup(count, variant, empty = false, indices = [0, count - 1]) {
  const month = count === 28 ? "2027-02" : count === 30 ? "2026-11" : "2026-10";
  const calendarDays = Array.from({ length: count }, (_, index) => ({
    date: month + "-" + String(index + 1).padStart(2, "0"),
    work: true,
  }));
  return graphics.chart(
    {
      ...data,
      calendarDays,
      chartDays: empty
        ? []
        : indices.map((index) => ({
            date: calendarDays[index].date,
            start: variant ? 510 : 480,
            end: variant ? 1300 : 1200,
            work: true,
            overtime: 60,
          })),
    },
    1000,
    600,
  );
}
// End-of-month labels extrapolate from the trailing columns, while day 1
// stays fixed throughout expansion, contraction and interrupted transitions.
for (const [from, to] of [
  [28, 31],
  [31, 29],
  [29, 30],
  [30, 28],
]) {
  const plot = parse("");
  renderer.animated = false;
  renderer.syncMarkup(plot, monthMarkup(from, false));
  const first = plot.querySelector('[data-key="date-0"]'),
    firstX = Number(first.getAttribute("x")),
    tail = plot.querySelectorAll(".analysis-day").slice(-2),
    step =
      Number(tail[1].getAttribute("x")) - Number(tail[0].getAttribute("x")),
    previousLast =
      Number(tail[1].getAttribute("x")) +
      Number(tail[1].getAttribute("width")) / 2;
  renderer.animated = true;
  renderer.syncMarkup(plot, monthMarkup(to, true));
  if (to > from) {
    const added = plot.querySelector('[data-key="date-' + from + '"]');
    assert.ok(
      Math.abs(Number(added.getAttribute("x")) - (previousLast + step)) < 1e-9,
      "New dates start one trailing-column width beyond the previous last date",
    );
  }
  renderer.runMotion();
  const started = now;
  for (const elapsed of [140, 300, 500, 1100]) {
    now = started + elapsed;
    frame(now);
    assert.equal(Number(first.getAttribute("x")), firstX);
  }
  const target = parse(monthMarkup(to, true));
  assert.equal(plot.querySelectorAll(".analysis-day").length, to);
  for (const day of plot.querySelectorAll(".analysis-day")) {
    const expected = target.querySelector(
      '.analysis-day[data-date="' + day.dataset.date + '"]',
    );
    assert.equal(day.getAttribute("x"), expected.getAttribute("x"));
    assert.equal(day.getAttribute("width"), expected.getAttribute("width"));
  }
}
for (const count of [28, 29, 30, 31]) {
  const cohort = parse("");
  renderer.animated = false;
  renderer.syncMarkup(cohort, monthMarkup(count, false));
  renderer.animated = true;
  renderer.syncMarkup(cohort, monthMarkup(count, true));
  const marks = cohort.querySelectorAll(".analysis-connector");
  const endpoints = cohort.querySelectorAll(
    '.analysis-point[data-lane="start"]',
  );
  const started = now;
  renderer.runMotion();
  for (const elapsed of [110, 220, 400, 450, 700, 701, 1099, 1100]) {
    now = started + elapsed;
    frame(now);
    if (elapsed === 110)
      assert.equal(
        marks[0].style.opacity,
        marks[1].style.opacity,
        "Old dates fade without staggering",
      );
    if (elapsed >= 220 && elapsed <= 400)
      assert.ok(marks.every((mark) => Number(mark.style.opacity) === 0));
    if (elapsed === 450) {
      assert.ok(Number(marks[0].style.opacity) > 0);
      assert.equal(Number(marks[1].style.opacity), 0);
    }
    if (elapsed === 701)
      assert.ok(marks.every((mark) => Number(mark.style.opacity) > 0));
    if (elapsed === 1099)
      assert.ok(marks.every((mark) => Number(mark.style.opacity) < 1));
    if (elapsed < 1100)
      marks.forEach((mark, index) =>
        assert.equal(mark.style.opacity, endpoints[index].style.opacity),
      );
  }
  assert.ok(
    marks.every((mark) => window.getComputedStyle(mark).opacity === "1"),
  );
  renderer.syncMarkup(cohort, monthMarkup(count, false));
  renderer.runMotion();
  now += 650;
  frame(now);
  const partial = marks.map((mark) => mark.style.opacity);
  renderer.stopMotion(false);
  renderer.syncMarkup(cohort, monthMarkup(count, true));
  assert.deepEqual(
    marks.map((mark) => mark.style.opacity),
    partial,
    "Interruptions restart from the visible data opacity",
  );
  renderer.runMotion();
  now += 1100;
  frame(now);
  assert.equal(cohort.querySelectorAll("[data-exiting]").length, 0);
  renderer.syncMarkup(cohort, monthMarkup(count, true, true));
  renderer.runMotion();
  now += 220;
  frame(now);
  assert.ok(
    cohort
      .querySelectorAll(".analysis-range")
      .every((range) => Number(range.style.opacity) === 0),
  );
  now += 880;
  frame(now);
  assert.equal(cohort.querySelectorAll(".analysis-range").length, 0);
}
// Sparse dates use their visible order, rather than waiting for missing dates.
for (const indices of [[4, 14, 27], [27]]) {
  const sparse = parse("");
  renderer.animated = false;
  renderer.syncMarkup(sparse, monthMarkup(31, false, false, indices));
  renderer.animated = true;
  renderer.syncMarkup(sparse, monthMarkup(31, true, false, indices));
  const marks = sparse.querySelectorAll(".analysis-connector");
  const started = now;
  renderer.runMotion();
  for (const elapsed of [400, 401, 550, 551, 700, 701, 1100]) {
    now = started + elapsed;
    frame(now);
    if (elapsed === 400) assert.equal(Number(marks[0].style.opacity), 0);
    if (elapsed === 401)
      assert.ok(
        Number(marks[0].style.opacity) > 0,
        "The earliest occupied date starts at 400ms, including a single late-month record",
      );
    if (marks.length === 3) {
      if (elapsed === 550) assert.equal(Number(marks[1].style.opacity), 0);
      if (elapsed === 551) assert.ok(Number(marks[1].style.opacity) > 0);
      if (elapsed === 700) assert.equal(Number(marks[2].style.opacity), 0);
      if (elapsed === 701) assert.ok(Number(marks[2].style.opacity) > 0);
    }
  }
  assert.ok(
    marks.every((mark) => window.getComputedStyle(mark).opacity === "1"),
  );
}
// A continuation and another record in the same column share their reveal time.
const continuations = parse("");
function continuationMarkup(variant) {
  return graphics.chart(
    {
      ...data,
      chartDays: [
        {
          date: "2026-11-21",
          start: variant ? 510 : 480,
          end: 1800,
          work: true,
          overtime: 60,
        },
        {
          date: "2026-11-22",
          start: variant ? 510 : 480,
          end: 1200,
          work: true,
          overtime: 60,
        },
      ],
    },
    1000,
    600,
  );
}
renderer.animated = false;
renderer.syncMarkup(continuations, continuationMarkup(false));
renderer.animated = true;
renderer.syncMarkup(continuations, continuationMarkup(true));
const carryConnector = continuations.querySelector(
  ".is-continuation .analysis-connector",
);
const sameDateConnector = continuations.querySelector(
  '[data-key="range-2026-11-22"] .analysis-connector',
);
renderer.runMotion();
now += 750;
frame(now);
assert.ok(
  Number(carryConnector.style.opacity) > 0 &&
    Number(carryConnector.style.opacity) < 1,
);
assert.equal(carryConnector.style.opacity, sameDateConnector.style.opacity);
now += 350;
frame(now);
const reversal = parse("");
renderer.animated = false;
renderer.syncMarkup(reversal, monthMarkup(31, false));
const revived = reversal.querySelector(".analysis-range");
renderer.animated = true;
renderer.syncMarkup(reversal, monthMarkup(30, true));
renderer.runMotion();
const pendingFrame = frame;
renderer.runMotion();
assert.equal(
  frame,
  pendingFrame,
  "Repeated render notifications keep one frame loop",
);
now += 110;
frame(now);
const visibleOpacity = Number(revived.style.opacity);
assert.ok(visibleOpacity > 0 && visibleOpacity < 1);
renderer.stopMotion(false);
renderer.syncMarkup(reversal, monthMarkup(31, true));
assert.equal(reversal.querySelector(".analysis-range"), revived);
assert.equal(revived.style.opacity, "");
assert.equal(
  revived.style.pointerEvents,
  "",
  "A revived date remains interactive",
);
assert.equal(
  Number(revived.querySelector(".analysis-connector").style.opacity),
  visibleOpacity,
  "A revived date preserves its actual group opacity without jumping",
);
renderer.runMotion();
const currentFrame = frame;
pendingFrame(now + 1100);
assert.equal(
  frame,
  currentFrame,
  "A released frame cannot take over the active loop",
);
now += 1100;
frame(now);
assert.equal(reversal.querySelectorAll(".analysis-range").length, 2);
assert.equal(reversal.querySelectorAll("[data-exiting]").length, 0);
// Date fills follow the axis clock for workday, future and today changes.
const dateColors = parse("");
const dateMarkup = (work, state = "") =>
  '<svg class="analysis-plot"><text class="analysis-date ' +
  state +
  '" data-key="date-0" data-workday="' +
  work +
  '" x="72" y="20">1</text></svg>';
for (const [before, after] of [
  [dateMarkup(true), dateMarkup(false)],
  [dateMarkup(false), dateMarkup(true)],
  [dateMarkup(true), dateMarkup(true, "is-future")],
  [dateMarkup(true), dateMarkup(true, "is-today")],
]) {
  renderer.animated = false;
  renderer.syncMarkup(dateColors, before);
  const label = dateColors.querySelector(".analysis-date"),
    initial = window.getComputedStyle(label).getPropertyValue("fill");
  renderer.animated = true;
  renderer.syncMarkup(dateColors, after);
  assert.ok(label.style.fill.includes(initial));
  renderer.runMotion();
  now += 320;
  frame(now);
  assert.match(label.style.fill, /color-mix/);
  assert.ok(
    !label.style.fill.includes(" 100%"),
    "Date color is blended midway through axis motion",
  );
  renderer.stopMotion(false);
  const interruptedFill = label.style.fill;
  renderer.syncMarkup(dateColors, before);
  assert.ok(
    label.style.fill.includes(interruptedFill),
    "A reversed color starts at the visible blended fill",
  );
  renderer.runMotion();
  now += 500;
  frame(now);
  assert.equal(label.style.fill, "");
  assert.equal(
    window.getComputedStyle(label).getPropertyValue("fill"),
    initial,
  );
}
// Streak bands and underlines always exit left without shrinking. Returning
// halfway through an exit retains visible geometry.
const streakPlot = parse("");
const streakMarkup = (start, width) =>
  '<svg class="analysis-plot" viewBox="0 0 1000 420">' +
  '<g class="analysis-grid"><line x1="56" x2="1000"/></g>' +
  '<rect class="analysis-longest-band" data-key="longest-band" x="' +
  start +
  '" y="356" width="' +
  width +
  '" height="56"/>' +
  '<line class="analysis-longest-underline" data-key="longest-underline" x1="' +
  start +
  '" x2="' +
  (start + width) +
  '" y1="412" y2="412" opacity="' +
  (width ? 1 : 0) +
  '"/></svg>';
const shiftX = (node) =>
  Number(
    node.getAttribute("transform")?.match(/translate\(([-\d.e+]+) /)?.[1] || 0,
  );
for (const start of [80, 440, 800]) {
  renderer.animated = false;
  renderer.syncMarkup(streakPlot, streakMarkup(start, 160));
  const band = streakPlot.querySelector(".analysis-longest-band"),
    underline = streakPlot.querySelector(".analysis-longest-underline");
  renderer.animated = true;
  renderer.syncMarkup(streakPlot, streakMarkup(56, 0));
  renderer.runMotion();
  now += 320;
  frame(now);
  assert.equal(Number(band.getAttribute("width")), 160);
  assert.equal(
    Number(underline.getAttribute("x2")) - Number(underline.getAttribute("x1")),
    160,
  );
  assert.equal(Math.sign(shiftX(band)), -1);
  assert.equal(shiftX(band), shiftX(underline));
  assert.equal(
    Number(band.style.opacity),
    1,
    "Streak opacity is held during the main slide",
  );
  now += 160;
  frame(now);
  const remaining = start + 160 + shiftX(band) - 56;
  assert.ok(
    remaining > 0 && remaining < 24,
    "Fading starts only as the trailing edge nears the boundary",
  );
  assert.ok(Number(band.style.opacity) > 0 && Number(band.style.opacity) < 1);
  assert.equal(band.style.opacity, underline.style.opacity);
  const visibleX = Number(band.getAttribute("x")) + shiftX(band),
    visibleOpacity = band.style.opacity;
  renderer.stopMotion(false);
  renderer.syncMarkup(streakPlot, streakMarkup(start, 160));
  assert.equal(Number(band.getAttribute("x")) + shiftX(band), visibleX);
  assert.equal(band.style.opacity, visibleOpacity);
  renderer.runMotion();
  now += 500;
  frame(now);
  assert.equal(Number(band.getAttribute("x")), start);
  assert.equal(band.getAttribute("transform"), null);
  renderer.syncMarkup(streakPlot, streakMarkup(56, 0));
  renderer.runMotion();
  now += 500;
  frame(now);
  assert.equal(Number(band.getAttribute("width")), 0);
  assert.equal(underline.getAttribute("opacity"), "0");
  assert.equal(band.getAttribute("transform"), null);
}
// New streaks slide in from the left at their final width, even when their
// destination is near the right edge. Interruptions resume the visible slide.
for (const start of [80, 440, 800]) {
  renderer.animated = false;
  renderer.syncMarkup(streakPlot, streakMarkup(56, 0));
  renderer.animated = true;
  renderer.syncMarkup(streakPlot, streakMarkup(start, 160));
  const band = streakPlot.querySelector(".analysis-longest-band"),
    underline = streakPlot.querySelector(".analysis-longest-underline");
  assert.equal(Number(band.getAttribute("width")), 160);
  assert.equal(
    Number(band.getAttribute("x")) + 160 + shiftX(band),
    56,
    "The full-width band begins just outside the left boundary",
  );
  assert.equal(shiftX(band), shiftX(underline));
  renderer.runMotion();
  now += 320;
  frame(now);
  assert.equal(Number(band.getAttribute("width")), 160);
  assert.equal(
    Number(underline.getAttribute("x2")) - Number(underline.getAttribute("x1")),
    160,
  );
  assert.equal(shiftX(band), shiftX(underline));
  assert.ok(
    shiftX(band) < 0 &&
      Number(band.getAttribute("x")) + 160 + shiftX(band) > 56,
  );
  const visibleX = Number(band.getAttribute("x")) + shiftX(band);
  renderer.stopMotion(false);
  renderer.syncMarkup(streakPlot, streakMarkup(start, 160));
  assert.equal(Number(band.getAttribute("x")) + shiftX(band), visibleX);
  renderer.runMotion();
  now += 500;
  frame(now);
  assert.equal(Number(band.getAttribute("x")), start);
  assert.equal(band.getAttribute("transform"), null);
  assert.equal(underline.getAttribute("transform"), null);
  // Reverse a new entrance into an exit and keep moving left at fixed width.
  renderer.animated = false;
  renderer.syncMarkup(streakPlot, streakMarkup(56, 0));
  renderer.animated = true;
  renderer.syncMarkup(streakPlot, streakMarkup(start, 160));
  renderer.runMotion();
  now += 320;
  frame(now);
  const enteringX = shiftX(band);
  renderer.stopMotion(false);
  renderer.syncMarkup(streakPlot, streakMarkup(56, 0));
  assert.equal(shiftX(band), enteringX);
  renderer.runMotion();
  now += 160;
  frame(now);
  assert.ok(shiftX(band) < enteringX);
  assert.equal(Number(band.getAttribute("width")), 160);
  now += 340;
  frame(now);
  assert.equal(band.getAttribute("width"), "0");
}
// Nonanimated redraws settle directly to the new scale.
preference.matches = true;
renderer.animated = false;
renderer.syncMarkup(dateColors, dateMarkup(true));
renderer.syncMarkup(dateColors, dateMarkup(false));
assert.equal(dateColors.querySelector(".analysis-date").style.fill, "");
assert.equal(
  window
    .getComputedStyle(dateColors.querySelector(".analysis-date"))
    .getPropertyValue("fill"),
  "#aaa",
);
renderer.syncMarkup(streakPlot, streakMarkup(800, 160));
renderer.syncMarkup(streakPlot, streakMarkup(56, 0));
assert.equal(
  streakPlot.querySelector(".analysis-longest-band").getAttribute("width"),
  "0",
);
assert.equal(
  streakPlot.querySelector(".analysis-longest-band").getAttribute("transform"),
  null,
);
renderer.syncMarkup(reversal, monthMarkup(28, false, true));
assert.equal(reversal.querySelectorAll(".analysis-range").length, 0);
renderer.syncMarkup(reversal, monthMarkup(28, true));
assert.equal(reversal.querySelectorAll(".analysis-range").length, 2);
assert.ok(
  reversal
    .querySelectorAll(".analysis-connector")
    .every((mark) => mark.style.opacity === ""),
);
renderer.syncMarkup(backgrounds, backgroundMarkup(31));
renderer.syncMarkup(backgrounds, backgroundMarkup(28, true));
assert.equal(backgrounds.querySelectorAll(".analysis-rest-band").length, 0);
renderer.syncMarkup(container, axis(true));
assert.equal(y(tick(0)), 18);
assert.equal(tick(0).style.opacity, "");
renderer.syncMarkup(legend, legendMarkup(1800));
assert.equal(legend.querySelector('[data-key="late"]').style.opacity, "");
renderer.syncMarkup(legend, legendMarkup(1260));
assert.equal(legend.querySelector('[data-key="late"]').dataset.active, "false");
console.log(
  "Shared 1100ms chart timeline, synchronized data marks, 300ms bounded reveal, fixed bands, axis handoff, month lengths, interrupted reversals and direct redraws verified without a browser.",
);
