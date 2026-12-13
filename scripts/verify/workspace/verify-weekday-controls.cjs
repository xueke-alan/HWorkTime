"use strict";
// Run the real agenda setup/visibility/layout functions against a small Node host.
// CSS checks verify grid participation and cascade; no browser is launched.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const source = read("assets/js/ui/agenda.js");
const functions = new Map();
function visit(node) {
  if (!node || typeof node !== "object") return;
  if (node.type === "FunctionDeclaration") functions.set(node.id.name, node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") visit(value);
  }
}
visit(acorn.parse(source, { ecmaVersion: "latest" }));
const start = source.indexOf(
  "  const weekdays = calendar.previousElementSibling;",
);
const end = source.indexOf("  let agendaDrag =", start);
assert.ok(start > 0 && end > start);
const setup =
  source.slice(start, end) +
  "\nlet monthCardLayout;\n" +
  [
    "paintWorkdaySwitchHidden",
    "finishWorkdaySwitchMotion",
    "showWorkdaySwitch",
    "monthCardsKey",
    "applyWeekLayout",
  ]
    .map((name) => {
      const fn = functions.get(name);
      assert.ok(fn, name);
      return source.slice(fn.start, fn.end);
    })
    .join("\n");

class Element extends EventTarget {
  constructor(tag = "div") {
    super();
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.attrs = new Map();
    this.hidden = false;
    this.inert = false;
    this.disabled = false;
    this.classes = new Set();
    this.classList = {
      toggle: (name, active) => {
        if (active) this.classes.add(name);
        else this.classes.delete(name);
      },
    };
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
      removeProperty(name) {
        delete this[name];
      },
    };
  }
  append(child) {
    child.remove();
    this.children.push(child);
    child.parentElement = this;
  }
  remove() {
    if (this.parentElement) {
      const list = this.parentElement.children;
      list.splice(list.indexOf(this), 1);
      this.parentElement = null;
    }
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  querySelectorAll(selector) {
    if (selector === ":scope > [data-weekday]")
      return this.children.filter((child) => child.attrs.has("data-weekday"));
    throw Error("Unexpected selector " + selector);
  }
  click() {
    for (let node = this; node; node = node.parentElement)
      if (node.hidden || node.inert) return;
    if (!this.disabled) this.dispatchEvent(new Event("click"));
  }
}
const header = new Element();
const labels = Array.from({ length: 7 }, () => new Element("span"));
for (const label of labels) {
  label.setAttribute("data-weekday", "");
  header.append(label);
}
const calendar = new Element();
calendar.previousElementSibling = header;
const effects = [];
let button,
  host,
  switches = 0,
  focusReturns = 0,
  animated = false;
const props = new WeakMap();
const dates = Array.from({ length: 21 }, (_, index) => String(index));
const native = {
  createElement: (tag) => new Element(tag),
  upgradeButtons(owner) {
    host = owner;
    button = owner.children[0];
    const mount = new Element("span");
    mount.className = "hw-btn-mount";
    owner.append(mount);
    mount.append(button);
    props.set(button, { hidden: button.hidden });
  },
  updateButton(target, patch) {
    props.set(target, { ...props.get(target), ...patch });
    target.hidden = patch.hidden;
    target.inert = patch.inert;
    target.setAttribute("aria-hidden", patch["aria-hidden"]);
  },
};
const context = vm.createContext({
  calendar,
  document: { createElement: (tag) => new Element(tag), activeElement: null },
  $: (id) => {
    assert.equal(id, "agendaWorkdaysOnly");
    return button;
  },
  WorkTimeApp: {
    i18n: { language: "zh-CN" },
    ui: {
      native,
      workspaceViews: {
        focusMenu() {
          assert.equal(host.inert, false, "Move focus before hiding its host");
          focusReturns++;
        },
      },
    },
  },
  scope: new AbortController(),
  active: false,
  weekView: 0,
  busy: false,
  requestedView: null,
  workdaysOnly: false,
  model: { batchMode: false },
  t: (key) => key,
  canAnimate: () => animated,
  getComputedStyle: () => ({
    opacity: "1",
    transform: "none",
    columnGap: "7px",
  }),
  weekDates: (weeks) => dates.slice(0, weeks * 7),
  visibleWeekDates(weeks) {
    return dates
      .slice(0, weeks * 7)
      .filter((_, index) => !context.workdaysOnly || index % 7 < 5);
  },
  dayCards: () => [],
  changeWeekdayColumns(change) {
    switches++;
    change();
    vm.runInContext("applyWeekLayout()", context);
  },
  animationCompat: {
    animate() {
      let complete;
      const effect = {
        finished: new Promise((resolve) => {
          complete = resolve;
        }),
        finish: () => complete(),
        cancel: () => complete(),
      };
      effects.push(effect);
      return effect;
    },
  },
});
vm.runInContext(setup, context);
function layout(active, weeks) {
  context.active = active;
  context.weekView = weeks;
  vm.runInContext("applyWeekLayout()", context);
}
function hidden(expected) {
  assert.equal(
    host.hidden,
    expected,
    "The control host has the final visibility",
  );
  assert.equal(
    button.hidden,
    expected,
    "The actual Btn has matching visibility",
  );
  assert.equal(
    props.get(button).hidden,
    expected,
    "React cannot restore stale hidden props",
  );
}
function unchangedLabels() {
  assert.deepEqual(header.querySelectorAll(":scope > [data-weekday]"), labels);
  assert.equal(
    header.children.length,
    8,
    "Seven permanent labels and one out-of-flow control slot",
  );
  assert.notEqual(
    button.parentElement,
    header,
    "The button is not a weekday-grid item",
  );
}

async function verify() {
  hidden(true);
  unchangedLabels();
  layout(false, 0);
  hidden(true);
  context.model.batchMode = true;
  layout(false, 0);
  hidden(true);
  layout(true, 1);
  hidden(true);
  assert.equal(
    header.style["--agenda-columns"],
    "7",
    "Batch mode keeps seven columns even while agenda state is being released",
  );
  assert.equal(labels.filter((label) => !label.hidden).length, 7);
  button.click();
  assert.equal(
    switches,
    0,
    "Batch/attendance cannot activate the agenda-only control",
  );
  context.model.batchMode = false;
  layout(true, 0);
  hidden(true);
  layout(true, 1);
  hidden(false);
  unchangedLabels();
  button.click();
  assert.equal(switches, 1);
  assert.equal(labels.filter((label) => !label.hidden).length, 5);
  assert.equal(button.attrs.get("aria-checked"), "true");
  context.busy = true;
  button.click();
  assert.equal(switches, 1);
  context.busy = false;
  button.click();
  assert.equal(switches, 2);
  assert.equal(labels.filter((label) => !label.hidden).length, 7);
  for (const weeks of [2, 3]) {
    layout(true, weeks);
    hidden(true);
    unchangedLabels();
  }
  layout(false, 0);
  hidden(true);
  animated = true;
  context.workdaysOnly = true;
  context.active = true;
  context.weekView = 1;
  vm.runInContext("applyWeekLayout(true)", context);
  hidden(false);
  assert.equal(labels.filter((label) => !label.hidden).length, 5);
  assert.equal(button.attrs.get("aria-checked"), "true");
  context.active = false;
  vm.runInContext("applyWeekLayout(true)", context);
  hidden(true);
  assert.equal(effects.length, 0, "Page switches skip nested control motion");
  context.workdaysOnly = false;
  layout(true, 1);
  context.document.activeElement = button;
  layout(false, 0);
  assert.equal(host.inert, true);
  assert.equal(focusReturns, 1);
  button.click();
  assert.equal(
    switches,
    2,
    "An exiting control stops accepting input immediately",
  );
  layout(true, 1);
  effects.at(-1).finish();
  await Promise.resolve();
  await Promise.resolve();
  hidden(false);
  assert.equal(host.inert, false);
  layout(false, 0);
  vm.runInContext("finishWorkdaySwitchMotion()", context);
  await Promise.resolve();
  hidden(true);
  unchangedLabels();

  const css = postcss.parse(
    read("assets/css/agenda.css") + read("src/components/btn.css"),
  );
  function declarations(selector) {
    const result = {};
    css.walkRules((rule) => {
      if (rule.selectors.includes(selector))
        rule.walkDecls((decl) => {
          result[decl.prop] = { value: decl.value, important: decl.important };
        });
    });
    return result;
  }
  assert.equal(
    declarations(".weekdays > .agenda-workday-control").position.value,
    "absolute",
  );
  const surface = declarations(
    ".weekdays .agenda-workday-control .agenda-workday-switch",
  );
  assert.equal(surface.position.value, "relative");
  assert.equal(surface.inset.value, "auto");
  for (const selector of [
    ".hw-btn[hidden]",
    ".weekdays .agenda-workday-control[hidden]",
    ".weekdays .agenda-workday-switch[hidden]",
  ]) {
    const display = declarations(selector).display;
    assert.equal(display.value, "none");
    assert.equal(
      display.important,
      true,
      "Hidden wins over Ant/custom display rules",
    );
  }
  assert.equal(
    (read("src/workspace/CalendarPanel.tsx").match(/data-weekday=""/g) ?? [])
      .length,
    7,
  );
  assert.doesNotMatch(
    read("assets/css/agenda.css"),
    /\.weekdays\.agenda-single-weekdays > span/,
  );
  console.log(
    "Weekday controls: seven stable header slots, no batch/attendance icon, one-week click/toggle, busy guard, animated reversal, focus return and hidden CSS precedence verified (no browser).",
  );
}
module.exports = verify;
if (require.main === module)
  verify().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
