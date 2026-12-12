"use strict";
// Exercise the actual component's native event handlers without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const postcss = require("postcss");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function extract(file, matches, select = (node) => node) {
  const source = read(file);
  let found;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (matches(node)) {
      assert.ok(!found, "Unique extraction in " + file);
      found = select(node);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  assert.ok(found, "Found runtime code in " + file);
  return source.slice(found.start, found.end);
}
function load(file, imports = {}, globals = {}) {
  const entry = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(read(file), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      module: entry,
      exports: entry.exports,
      AbortController,
      Event,
      queueMicrotask,
      ...globals,
      require: (name) =>
        imports[name] ??
        (name === "./field-paint"
          ? fieldPaint
          : name === "./segment-selection"
            ? segmentSelection
            : name.endsWith(".css")
              ? {}
              : require(name)),
    },
  );
  return entry.exports;
}
const fieldPaint = load("src/components/field-paint.ts");
const segmentSelection = load("src/components/segment-selection.ts");
const model = load("src/components/time-input-model.ts");
for (const [raw, expected] of [
  ["0824", "08:24"],
  ["08:24", "08:24"],
  ["824", "82:4"],
  ["08", "08:"],
  ["", ""],
])
  assert.equal(model.normalizeTimeDraft(raw), expected);
for (const raw of [
  "08::24",
  "08：24",
  "08.24",
  "08。24",
  "08:240",
  "1e2",
  "-1",
  " 0824",
  "１２３４",
])
  assert.equal(model.normalizeTimeDraft(raw), null);
assert.equal(model.padTimeDraft("8:4"), "08:04");
assert.equal(model.padTimeDraft("08:"), "08:");
for (const text of ["00:00", "23:59", "08:24"])
  assert.equal(model.validateTimeDraft(text).status, "valid");
for (const text of ["24:00", "25:70", "82:4", "12:60"])
  assert.equal(model.validateTimeDraft(text).status, "invalid");
assert.equal(
  model.validateTimeDraft("24:00", { allow24HourEnd: true }).status,
  "valid",
);
assert.equal(
  model.validateTimeDraft("24:01", { allow24HourEnd: true }).minuteError,
  true,
);
assert.equal(
  model.validateTimeDraft("08:24", { min: "09:00" }).rangeError,
  true,
);
assert.equal(
  model.validateTimeDraft("08:24", { max: "08:00" }).rangeError,
  true,
);
assert.equal(
  model.validateTimeDraft("08:24", { min: "08:24", max: "08:24" }).status,
  "valid",
);
assert.equal(model.validateTimeDraft("17:3").status, "incomplete");
assert.equal(model.validateTimeDraft("17:3", {}, true).minuteError, true);
assert.equal(
  model.validateTimeDraft("", { required: true }, true).status,
  "invalid",
);

class Field extends EventTarget {
  constructor(props = {}) {
    super();
    Object.assign(
      this,
      {
        disabled: false,
        readOnly: false,
        required: false,
        placeholder: "",
        dataset: {},
        attributes: {},
        selectionStart: 0,
        selectionEnd: 0,
      },
      props,
    );
    this.value = props.value ?? "";
    this.form = new EventTarget();
    this.ownerDocument = new EventTarget();
  }
  get value() {
    return this.text;
  }
  set value(text) {
    this.text = String(text);
    this.selectionStart = this.selectionEnd = this.text.length;
  }
  setSelectionRange(start, end, direction = "none") {
    this.selectionStart = Math.min(start, this.value.length);
    this.selectionEnd = Math.min(end, this.value.length);
    this.selectionDirection = direction;
  }
  setAttribute(name, text) {
    this.attributes[name] = String(text);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  setCustomValidity(text) {
    this.validationMessage = text;
  }
  focus() {
    this.focused = true;
    this.ownerDocument.activeElement = this;
    this.dispatchEvent(new Event("focus"));
  }
  blur() {
    this.focused = false;
    this.ownerDocument.activeElement = null;
    this.dispatchEvent(new Event("blur"));
  }
  select() {
    this.setSelectionRange(0, this.value.length);
    this.dispatchEvent(new Event("select"));
  }
  closest() {
    return null;
  }
}
function event(input, name, details = {}) {
  const ev = Object.assign(
    new Event(name, { cancelable: true, bubbles: true }),
    details,
  );
  input.dispatchEvent(ev);
  return ev;
}
function mount(initial = {}, ownerDocument) {
  let props = initial,
    cursor = 0;
  const refs = [],
    effects = [],
    pending = [],
    cleanup = [];
  let handle;
  const observers = [];
  const input = new Field({
    ...props,
    value: props.value ?? props.defaultValue ?? "",
  });
  if (ownerDocument) input.ownerDocument = ownerDocument;
  const parts = Object.fromEntries(
    ["hour", "separator", "minute"].map((name) => [
      name,
      {
        textContent: "",
        dataset: {},
        style: {
          setProperty(name, value) {
            this[name] = value;
          },
        },
      },
    ]),
  );
  const placeholderDisplay = { textContent: "" };
  const display = {};
  const fades = [];
  const ui = {
    animationCompat: {
      animate(element, frames, options) {
        assert.equal(element, display);
        const { promise, resolve } = Promise.withResolvers();
        const fade = {
          frames,
          options,
          finish: resolve,
          cancelled: false,
          cancel() {
            fade.cancelled = true;
            resolve();
          },
          finished: promise,
        };
        fades.push(fade);
        return fade;
      },
    },
  };
  const host = {
    dataset: {},
    querySelector(name) {
      if (name === ".time-input-display") return display;
      if (name === "[data-time-placeholder]") return placeholderDisplay;
      return parts[name.slice(11, -1)];
    },
  };
  const hooks = {
    ...React,
    useRef(initialValue) {
      const index = cursor++;
      return (refs[index] ??= { current: initialValue });
    },
    useLayoutEffect(run, deps) {
      const index = cursor++;
      if (
        !effects[index] ||
        deps.some((value, i) => !Object.is(value, effects[index][i]))
      ) {
        effects[index] = deps;
        pending.push(() => {
          const dispose = run();
          if (dispose) cleanup.push(dispose);
        });
      }
    },
    useImperativeHandle(ref, create) {
      handle = create();
      if (ref) ref.current = handle;
    },
  };
  const component = load(
    "src/components/TimeInput.tsx",
    { react: hooks, "./time-input-model": model },
    {
      WorkTimeApp: { ui },
      MutationObserver: class {
        constructor(callback) {
          this.callback = callback;
          observers.push(this);
        }
        observe() {}
        disconnect() {}
      },
    },
  );
  function render() {
    cursor = 0;
    const tree = component.default(props);
    tree.props.ref.current = host;
    tree.props.children[1].props.ref.current = input;
    input.placeholder = tree.props.children[1].props.placeholder;
    pending.splice(0).forEach((run) => run());
    return tree;
  }
  render();
  const type = (text) => {
    for (const digit of text)
      event(input, "beforeinput", { data: digit, inputType: "insertText" });
  };
  return {
    input,
    host,
    parts,
    placeholderDisplay,
    fades,
    ui,
    component,
    type,
    handle: () => handle,
    update(next) {
      props = { ...props, ...next };
      render();
    },
    observe() {
      observers.forEach((observer) => observer.callback());
    },
    dispose() {
      cleanup.forEach((dispose) => dispose());
    },
  };
}
function mountRange() {
  const doc = new EventTarget();
  const first = mount({ defaultValue: "08:00" }, doc);
  const second = mount({ defaultValue: "17:00" }, doc);
  const fields = [first, second];
  const listeners = new Map();
  const group = {
    ownerDocument: doc,
    addEventListener(type, handler, options) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      const entry = { handler, capture: !!options.capture };
      listeners.get(type).add(entry);
      options.signal.addEventListener(
        "abort",
        () => listeners.get(type).delete(entry),
        { once: true },
      );
    },
  };
  const snapshots = [];
  fields.forEach((field, index) => {
    const input = field.input;
    input.closest = (selector) =>
      selector === ".day-time-range"
        ? group
        : selector === ".time-input"
          ? field.host
          : null;
    input.matches = (selector) => selector === "[data-time-input]";
    input.getBoundingClientRect = () => ({
      left: index * 110,
      right: index * 110 + 90,
      width: 90,
    });
    field.host.querySelectorAll = () => Object.values(field.parts);
    [field.parts.hour, field.parts.separator, field.parts.minute].forEach(
      (part, i) => {
        part.getBoundingClientRect = () => ({
          left: index * 110 + 10 + [0, 20, 26][i],
          width: i === 1 ? 6 : 20,
        });
      },
    );
    const nativeDispatch = input.dispatchEvent.bind(input);
    input.dispatchEvent = (ev) => {
      Object.defineProperty(ev, "target", { value: input, configurable: true });
      if (ev.type === "pointerdown" || ev.type === "pointerup")
        doc.dispatchEvent(ev);
      for (const entry of listeners.get(ev.type) || [])
        if (entry.capture) entry.handler(ev);
      if (!ev.cancelBubble) nativeDispatch(ev);
      for (const entry of listeners.get(ev.type) || [])
        if (!entry.capture) entry.handler(ev);
      return !ev.defaultPrevented;
    };
    input.focus = () => {
      if (doc.activeElement === input) return;
      const old = doc.activeElement;
      doc.activeElement = input;
      if (old) {
        event(old, "blur", { relatedTarget: input });
        event(old, "focusout", { relatedTarget: input });
      }
      event(input, "focus");
    };
    input.blur = () => {
      doc.activeElement = null;
      event(input, "blur", { relatedTarget: null });
      event(input, "focusout", { relatedTarget: null });
    };
    input.addEventListener("input", () =>
      snapshots.push(fields.map((entry) => entry.input.value)),
    );
  });
  const componentFor = (input) =>
    fields.find((field) => field.input === input).component;
  const api = {
    setTimeValue: (input, value) =>
      componentFor(input).setTimeValue(input, value),
    setTimeRangeSelection: (input, selection) =>
      componentFor(input).setTimeRangeSelection(input, selection),
  };
  const range = load("src/components/time-range.ts", {
    "./TimeInput": api,
    "./time-input-model": model,
  });
  const unbind = range.bindTimeRange(group, first.input, second.input);
  return {
    doc,
    first,
    second,
    snapshots,
    focus(index, position) {
      fields[index].input.focus();
      fields[index].input.setSelectionRange(position, position);
    },
    key(key, options = {}) {
      return event(doc.activeElement, "keydown", { key, ...options });
    },
    edit(inputType, data) {
      return event(doc.activeElement, "beforeinput", { inputType, data });
    },
    selected() {
      return fields.every((field) =>
        Object.values(field.parts).every(
          (part) => part.dataset.selected === "true",
        ),
      );
    },
    dispose() {
      unbind();
      fields.forEach((field) => field.dispose());
    },
  };
}
function verifyRange() {
  {
    const range = mountRange();
    range.focus(1, 0);
    range.edit("deleteContentBackward");
    assert.equal(range.doc.activeElement, range.first.input);
    assert.equal(
      range.first.input.value,
      "08:0",
      "Backspace at clock-out head continues at clock-in tail",
    );
    assert.equal(range.first.input.selectionStart, 4);
    assert.equal(range.second.input.value, "17:00");
    range.edit("deleteContentBackward");
    assert.equal(
      range.first.input.value,
      "08:",
      "Repeated deletion keeps going in the previous field",
    );
    range.dispose();
  }
  {
    const range = mountRange();
    range.focus(0, 5);
    range.edit("deleteContentForward");
    assert.equal(range.doc.activeElement, range.second.input);
    assert.equal(
      range.second.input.value,
      "7:00",
      "Forward Delete crosses into clock-out",
    );
    assert.equal(range.first.input.value, "08:00");
    range.dispose();
  }
  for (const backwards of [false, true]) {
    const range = mountRange();
    range.focus(backwards ? 1 : 0, backwards ? 5 : 0);
    for (let i = 0; i < 10; i++)
      range.key(backwards ? "ArrowLeft" : "ArrowRight", { shiftKey: true });
    assert.equal(
      range.selected(),
      true,
      "Shift arrows select both clocks in either direction",
    );
    let copied;
    event(range.doc.activeElement, "copy", {
      clipboardData: {
        setData: (_type, value) => {
          copied = value;
        },
      },
    });
    assert.equal(copied, "08:00 – 17:00");
    range.edit(backwards ? "deleteContentForward" : "deleteContentBackward");
    assert.deepEqual(
      [range.first.input.value, range.second.input.value],
      ["", ""],
    );
    assert.ok(
      range.snapshots.every((snapshot) =>
        snapshot.every((value) => value === ""),
      ),
      "Observers only see the coordinated result, never half-cleared clocks",
    );
    range.dispose();
  }
  {
    const range = mountRange();
    range.focus(0, 0);
    range.key("a", { ctrlKey: true });
    assert.equal(
      range.selected(),
      true,
      "Ctrl+A selects the whole joined input",
    );
    range.edit("insertText", "0");
    assert.equal(range.first.input.value, "0");
    assert.equal(range.second.input.value, "");
    range.first.type("800");
    assert.equal(
      range.first.input.value,
      "08:00",
      "Typing replaces the combined selection",
    );
    range.dispose();
  }
  {
    const range = mountRange();
    range.focus(1, 5);
    range.key("Home", { shiftKey: true });
    assert.equal(range.selected(), true);
    event(range.doc.activeElement, "cut", { clipboardData: { setData() {} } });
    assert.deepEqual(
      [range.first.input.value, range.second.input.value],
      ["", ""],
    );
    range.dispose();
  }
  {
    const range = mountRange();
    range.focus(0, 3);
    for (let i = 0; i < 6; i++) range.key("ArrowRight", { shiftKey: true });
    range.edit("deleteContentForward");
    assert.deepEqual(
      [range.first.input.value, range.second.input.value],
      ["08:", ":0"],
      "Partial cross-field deletion preserves the hour/minute boundary",
    );
    range.dispose();
  }
  for (const backwards of [false, true]) {
    const range = mountRange();
    range.focus(backwards ? 1 : 0, backwards ? 5 : 0);
    event(backwards ? range.second.input : range.first.input, "pointerdown", {
      button: 0,
      clientX: backwards ? 166 : 10,
    });
    event(range.doc, "pointermove", { clientX: backwards ? 10 : 166 });
    event(range.doc, "pointerup");
    assert.equal(
      range.selected(),
      true,
      "Dragging across both fields preserves one visible selection",
    );
    event(range.doc.activeElement, "click");
    assert.equal(
      range.selected(),
      true,
      "A drag must not collapse to a single clock segment on click",
    );
    range.edit("deleteContentBackward");
    assert.deepEqual(
      [range.first.input.value, range.second.input.value],
      ["", ""],
    );
    range.dispose();
  }
  {
    const range = mountRange();
    range.focus(0, 0);
    range.key("End", { shiftKey: true });
    range.second.component.setTimeValue(range.second.input, "19:00");
    range.edit("deleteContentForward");
    assert.equal(
      range.second.input.value,
      "19:00",
      "Programmatic writes invalidate old combined selections",
    );
    range.dispose();
  }
  {
    const range = mountRange();
    range.focus(0, 0);
    range.second.input.disabled = true;
    assert.equal(
      range.key("a", { ctrlKey: true }).defaultPrevented,
      false,
      "Overtime mode keeps the start field's own editing semantics",
    );
    range.second.input.disabled = false;
    range.first.component.setTimeValue(range.first.input, "08:");
    range.focus(0, 3);
    range.key("ArrowRight");
    assert.equal(
      range.first.input.value,
      "08:",
      "Internal focus handoffs do not pad partial drafts",
    );
    range.dispose();
  }
  const css = postcss.parse(read("src/components/time-range.css"));
  const base = "body .editor";
  const declarations = (selector) => {
    const rule = css.nodes.find(
      (node) =>
        node.type === "rule" &&
        node.selector.replace(/\s+/g, " ").trim() === selector,
    );
    assert.ok(rule, selector);
    return Object.fromEntries(
      rule.nodes
        .filter((node) => node.type === "decl")
        .map((node) => [node.prop, node.value]),
    );
  };
  assert.match(
    declarations(base + " .day-time-range").transition,
    /border-color 180ms/,
  );
  assert.match(
    declarations(
      base + " .day-time-range .nextday-control > .nextday-toggle::before",
    ).transition,
    /background-color 160ms/,
  );
  const badge = declarations(base + " .day-end-nextday::after");
  assert.equal(badge.top, "calc(-0.4em + 4px)");
  assert.match(badge.transition, /opacity 160ms/);
  assert.equal(
    declarations(base + " .day-time-range .time-input")[
      "--time-inline-padding"
    ],
    "6px",
  );
  assert.equal(
    css.nodes.some(
      (node) =>
        node.type === "atrule" &&
        node.params === "(prefers-reduced-motion: reduce)",
    ),
    false,
  );
}
async function verify() {
  verifyRange();
  const templateClock = mount({ placeholder: "09:00" });
  const { input: clock, fades } = templateClock;
  const writeClock = (text, options) =>
    templateClock.component.setTimeValue(clock, text, options);
  const fadeFromPlaceholder = { fadeFromPlaceholder: true };
  writeClock("08:00", fadeFromPlaceholder);
  assert.equal(clock.value, "08:00");
  assert.equal(clock.placeholder, "09:00");
  assert.equal(templateClock.placeholderDisplay.textContent, "");
  assert.equal(templateClock.parts.hour.textContent, "08");
  assert.equal(fades[0].frames[0].color, "var(--time-placeholder)");
  assert.equal(fades[0].frames[1].color, "var(--time-color)");
  assert.equal(fades[0].options.duration, 180);
  writeClock("08:00", fadeFromPlaceholder);
  assert.equal(fades.length, 1);
  assert.equal(fades[0].cancelled, false);
  writeClock("10:15", fadeFromPlaceholder);
  assert.equal(fades[0].cancelled, true);
  await Promise.resolve();
  templateClock.handle().selectMinute();
  templateClock.type("3");
  assert.equal(fades[1].cancelled, true);
  writeClock("10:30", fadeFromPlaceholder);
  fades[2].finish();
  await Promise.resolve();
  writeClock("");
  assert.equal(fades[2].cancelled, false);
  assert.equal(templateClock.placeholderDisplay.textContent, "09:00");
  writeClock("08:00", fadeFromPlaceholder);
  writeClock("08:00");
  assert.equal(
    fades[3].cancelled,
    false,
    "Same-value write preserves the local fade",
  );
  templateClock.component.cancelTimeInputFades({
    querySelectorAll: () => [clock],
  });
  assert.equal(fades[3].cancelled, true);
  assert.equal(clock.value, "08:00");
  clock.ownerDocument.defaultView = { matchMedia: () => ({ matches: true }) };
  writeClock("07:30", fadeFromPlaceholder);
  assert.equal(clock.value, "07:30");
  assert.equal(fades.length, 4);
  clock.ownerDocument.defaultView = undefined;
  delete templateClock.ui.animationCompat;
  writeClock("08:30", fadeFromPlaceholder);
  assert.equal(clock.value, "08:30");
  assert.equal(fades.length, 4);
  templateClock.dispose();
  const { getEventListeners } = require("node:events");
  const shared = new EventTarget();
  const idle = Array.from({ length: 24 }, () =>
    mount({ defaultValue: "08:00" }, shared),
  );
  const listeners = () => getEventListeners(shared, "selectionchange").length;
  assert.equal(listeners(), 0, "Idle fields have no selection listeners");
  const active = idle[0];
  active.input.focus();
  assert.equal(listeners(), 1);
  active.input.setSelectionRange(1, 4);
  event(shared, "selectionchange");
  let writes = 0;
  for (const field of idle) {
    for (const part of Object.values(field.parts)) {
      part.style.setProperty = () => writes++;
      Object.freeze(part.dataset);
    }
  }
  for (let i = 0; i < 20; i++) event(shared, "selectionchange");
  assert.equal(writes, 0, "Unchanged selection never rewrites inline styles");
  for (const field of idle)
    for (const part of Object.values(field.parts))
      part.dataset = { ...part.dataset };
  active.input.blur();
  assert.equal(listeners(), 0);
  idle[1].input.focus();
  assert.equal(listeners(), 1);
  for (const field of idle) field.dispose();
  assert.equal(
    listeners(),
    0,
    "Focused field releases its listener on unmount",
  );

  const selection = mount({ defaultValue: "08:00" });
  const selectionText = () =>
    [selection.parts.hour, selection.parts.separator, selection.parts.minute]
      .map((part) => part.textContent)
      .join("");
  selection.handle().selectAll();
  assert.equal(selectionText(), "08:00");
  for (const part of Object.values(selection.parts))
    assert.equal(part.dataset.selected, "true");
  selection.handle().selectMinute();
  assert.equal(selection.parts.hour.dataset.selected, "false");
  assert.equal(selection.parts.separator.dataset.selected, "false");
  assert.equal(selection.parts.minute.dataset.selected, "true");
  assert.equal(
    selectionText(),
    "08:00",
    "Switching between full and partial selection never repaints a second set of glyphs",
  );
  selection.input.setSelectionRange(1, 4);
  event(selection.input.ownerDocument, "selectionchange");
  assert.equal(selection.parts.hour.style["--time-selection-start"], "50%");
  assert.equal(selection.parts.hour.style["--time-selection-end"], "100%");
  assert.equal(selection.parts.separator.dataset.selected, "true");
  assert.equal(selection.parts.minute.style["--time-selection-start"], "0%");
  assert.equal(selection.parts.minute.style["--time-selection-end"], "50%");
  selection.input.setSelectionRange(4, 4);
  event(selection.input, "keyup");
  assert.ok(
    Object.values(selection.parts).every(
      (part) => part.dataset.selected === "false",
    ),
  );
  selection.handle().selectHour();
  selection.input.blur();
  assert.ok(
    Object.values(selection.parts).every(
      (part) => part.dataset.selected === "false",
    ),
    "Blur clears painted selection",
  );
  selection.input.focus();
  event(selection.input, "select");
  assert.equal(selection.parts.hour.dataset.selected, "true");
  selection.dispose();
  selection.input.setSelectionRange(3, 5);
  event(selection.input.ownerDocument, "selectionchange");
  assert.equal(
    selection.parts.minute.dataset.selected,
    "false",
    "Unmount also removes document selection listeners",
  );
  const changes = [],
    commits = [],
    validations = [];
  const view = mount({
    onChange: (text) => changes.push(text),
    onCommit: (text) => commits.push(text),
    onValidationChange: (meta) => validations.push(meta.status),
  });
  const { input, type, component } = view;
  let nativeEdits = 0;
  input.addEventListener("input", () => nativeEdits++);
  type("08");
  assert.equal(input.value, "08:");
  assert.equal(input.selectionStart, 3);
  assert.equal(view.host.dataset.error, "false");
  assert.ok(
    input.validationMessage,
    "Incomplete input blocks native form submission before it turns red",
  );
  type("24");
  assert.equal(input.value, "08:24");
  assert.equal(
    nativeEdits,
    4,
    "Each edit emits exactly one native input event",
  );
  assert.equal(changes.length, 4);
  input.blur();
  assert.deepEqual(commits, ["08:24"]);
  input.setSelectionRange(0, 0);
  event(input, "click");
  type("17");
  assert.equal(input.value, "17:24");
  assert.equal(input.selectionStart, 3);
  assert.equal(input.selectionEnd, 5);
  type("3");
  assert.equal(input.value, "17:3");
  assert.equal(
    view.host.dataset.error,
    "false",
    "Correction of a previously touched input is not prematurely red",
  );
  assert.equal(
    view.parts.separator.textContent,
    ":",
    "Partial minutes have exactly one separator",
  );
  for (const forbidden of [":", "：", ".", "。", "a", " ", "+", "e", "１"]) {
    type(forbidden);
    assert.equal(input.value, "17:3");
  }
  input.blur();
  assert.equal(input.value, "17:03");
  assert.equal(commits.at(-1), "17:03");
  view.handle().selectAll();
  type("2570");
  input.blur();
  assert.equal(input.value, "25:70");
  assert.equal(view.parts.hour.dataset.error, "true");
  assert.equal(view.parts.minute.dataset.error, "true");
  assert.equal(commits.at(-1), "17:03", "Invalid drafts never reach onCommit");
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(event(input, "paste").defaultPrevented, true);
  assert.equal(event(input, "drop").defaultPrevented, true);
  assert.equal(input.value, "25:70");
  const beforeWrites = nativeEdits;
  component.setTimeValue(input, "09:30");
  assert.equal(view.parts.hour.textContent, "09");
  assert.equal(
    nativeEdits,
    beforeWrites,
    "Programmatic writes do not trigger autosave",
  );
  assert.equal(view.host.dataset.error, "false");
  component.setTimeError(input, true);
  assert.equal(view.host.dataset.error, "true");
  component.setTimeError(input, false);
  assert.equal(view.host.dataset.error, "false");
  component.setTimeValue(input, "12:70");
  component.setTimeError(input, false);
  assert.equal(
    view.host.dataset.error,
    "true",
    "Business validation cannot clear format errors",
  );
  component.setTimeValue(input, "08:");
  assert.equal(component.validateTimeValue(input).status, "invalid");
  assert.equal(view.parts.minute.dataset.error, "true");
  view.handle().selectAll();
  type("824");
  assert.equal(input.value, "82:4");
  assert.equal(view.parts.hour.dataset.error, "true");
  view.handle().selectAll();
  event(input, "beforeinput", { inputType: "deleteContentBackward" });
  assert.equal(input.value, "");
  type("8");
  event(input, "keydown", { key: "ArrowRight" });
  type("4");
  input.blur();
  assert.equal(input.value, "08:04");
  view.handle().selectHour();
  event(input, "beforeinput", { inputType: "deleteContentBackward" });
  assert.equal(input.value, ":04", "Deleting hours preserves minutes");
  type("09");
  assert.equal(input.value, "09:04");
  event(input, "beforeinput", { inputType: "deleteContentBackward" });
  assert.equal(input.value, "09:", "Deleting minutes preserves hours");
  component.setTimeValue(input, "17:3");
  view.handle().selectHour();
  assert.equal(
    input.value,
    "17:03",
    "Clicking back to hours pads an existing minute digit",
  );
  event(input.form, "reset");
  await Promise.resolve();
  assert.equal(input.value, "");
  assert.ok(
    validations.includes("incomplete") &&
      validations.includes("invalid") &&
      validations.includes("valid"),
  );
  const placeholder = mount({
    placeholder: "17:30",
    enterUsesPlaceholder: true,
  });
  assert.equal(placeholder.placeholderDisplay.textContent, "17:30");
  assert.equal(placeholder.input.value, "");
  event(placeholder.input, "keydown", { key: "Enter" });
  assert.equal(placeholder.input.value, "17:30");
  assert.equal(placeholder.placeholderDisplay.textContent, "");
  placeholder.component.setTimeValue(placeholder.input, "");
  assert.equal(placeholder.placeholderDisplay.textContent, "17:30");
  placeholder.input.placeholder = "08:00";
  placeholder.observe();
  assert.equal(placeholder.placeholderDisplay.textContent, "08:00");
  const disabled = mount({ disabled: true });
  disabled.type("1234");
  assert.equal(disabled.input.value, "");
  const readonly = mount({ readOnly: true, defaultValue: "08:00" });
  readonly.type("3");
  assert.equal(readonly.input.value, "08:00");
  readonly.component.setTimeValue(readonly.input, "");
  readonly.input.placeholder = "17:30";
  readonly.update({ enterUsesPlaceholder: true });
  event(readonly.input, "keydown", { key: "Enter" });
  assert.equal(
    readonly.input.value,
    "",
    "Read-only placeholder cannot be accepted by Enter",
  );
  const noAdvance = mount({ autoAdvance: false });
  noAdvance.type("08");
  assert.equal(noAdvance.input.selectionStart, 2);
  event(noAdvance.input, "keydown", { key: "ArrowRight" });
  noAdvance.type("24");
  assert.equal(noAdvance.input.value, "08:24");
  const noPad = mount({ padOnBlur: false, defaultValue: "17:3" });
  noPad.input.blur();
  assert.equal(noPad.input.value, "17:3");
  assert.equal(noPad.host.dataset.error, "true");
  const boundary = mount({ allow24HourEnd: true });
  boundary.type("2400");
  assert.equal(boundary.host.dataset.error, "false");
  boundary.update({ allow24HourEnd: false });
  assert.equal(boundary.host.dataset.error, "true");
  const required = mount({ required: true });
  event(required.input, "invalid");
  assert.equal(required.host.dataset.error, "true");
  required.input.disabled = true;
  required.observe();
  assert.equal(required.input.validationMessage, "");
  const controlled = mount({ value: "08:24" });
  controlled.handle().selectHour();
  controlled.type("17");
  await Promise.resolve();
  assert.equal(
    controlled.input.value,
    "08:24",
    "Controlled consumer may reject a proposed draft",
  );
  controlled.update({ value: "17:30" });
  assert.equal(controlled.parts.hour.textContent, "17");
  controlled.input.value = "1234";
  event(controlled.input, "input");
  await Promise.resolve();
  assert.equal(controlled.input.value, "17:30");
  const accepted = mount({
    value: "08:24",
    onChange: (value) => accepted.update({ value }),
  });
  accepted.handle().selectHour();
  accepted.type("17");
  await Promise.resolve();
  assert.equal(accepted.input.value, "17:24");
  assert.equal(accepted.input.selectionStart, 3);
  assert.equal(accepted.input.selectionEnd, 5);
  input.value = "17::3";
  event(input, "input", { inputType: "insertText", data: ":" });
  assert.equal(input.value, "");
  const composition = mount({ defaultValue: "08:24" });
  event(composition.input, "compositionstart");
  composition.input.value = "08:。";
  event(composition.input, "compositionend", { data: "。" });
  assert.equal(composition.input.value, "08:24");
  const initial = mount({ defaultValue: "09:30" });
  initial.type("1");
  event(initial.input.form, "reset");
  await Promise.resolve();
  assert.equal(initial.input.value, "09:30");
  event(initial.input.form, "reset");
  initial.component.setTimeValue(initial.input, "11:24");
  await Promise.resolve();
  assert.equal(
    initial.input.value,
    "11:24",
    "Loading a new date after reset wins over the queued reset paint",
  );
  initial.input.form.addEventListener("reset", (ev) => ev.preventDefault(), {
    once: true,
  });
  event(initial.input.form, "reset");
  await Promise.resolve();
  assert.equal(
    initial.input.value,
    "11:24",
    "Cancelled reset preserves the draft",
  );
  const erase = mount();
  erase.type("08");
  event(erase.input, "beforeinput", { inputType: "deleteContentBackward" });
  event(erase.input, "beforeinput", { inputType: "deleteContentBackward" });
  assert.equal(
    erase.input.value,
    "",
    "Backspacing the remaining hour digits clears the generated colon",
  );
  for (const v of [
    view,
    placeholder,
    disabled,
    readonly,
    noAdvance,
    noPad,
    boundary,
    required,
    controlled,
    accepted,
    composition,
    initial,
    erase,
  ])
    v.dispose();
  const edits = changes.length;
  type("7");
  assert.equal(changes.length, edits, "Unmount removes native listeners");

  // Render with real React to verify public props and the one-input form contract.
  const real = load("src/components/TimeInput.tsx", {
    "./time-input-model": model,
  });
  const html = renderToStaticMarkup(
    React.createElement(real.default, {
      name: "start",
      defaultValue: "08:24",
      "aria-label": "Start",
      width: 120,
      align: "left",
      theme: { accent: "pink" },
    }),
  );
  assert.equal((html.match(/<input/g) || []).length, 1);
  assert.ok(
    html.includes('name="start"') &&
      html.includes('aria-label="Start"') &&
      html.includes('value="08:24"'),
  );
  assert.ok(
    html.includes("--time-accent:pink") && html.includes("width:120px"),
  );
  assert.ok(!/allow24HourEnd|enterUsesPlaceholder|onCommit/.test(html));
  const css = postcss.parse(read("src/components/time-input.css"));
  assert.ok(css.nodes.length > 10);
  const geometry = css.nodes.find(
    (node) => node.type === "rule" && node.selector === ".time-input",
  );
  assert.ok(
    geometry.nodes.some(
      (node) => node.prop === "font-size" && node.value === "16px",
    ),
  );
  assert.ok(
    geometry.nodes.some(
      (node) => node.prop === "font-weight" && node.value === "700",
    ),
  );
  const nativeSelection = css.nodes.find(
    (node) =>
      node.type === "rule" &&
      node.selector.endsWith("input.time-input-native::selection"),
  );
  assert.ok(
    nativeSelection.nodes.some(
      (node) =>
        node.prop === "color" && node.value === "transparent" && node.important,
    ),
    "Native selection must not expose text with a different baseline",
  );
  const paintedSelection = css.nodes.find(
    (node) =>
      node.type === "rule" && node.selector.includes('[data-selected="true"]'),
  );
  assert.ok(
    paintedSelection.nodes.every(
      (node) => node.type !== "decl" || node.prop === "background-image",
    ),
    "Selection painting cannot change glyph geometry",
  );
  assert.ok(
    read("src/components/TimeInput.tsx").includes('import "./time-input.css"'),
  );
  assert.ok(!read("src/components/TimeInput.tsx").includes('from "antd'));
  for (const file of [
    "src/workspace/DayEditor.tsx",
    "src/workspace/BatchEditor.tsx",
    "src/workspace/WorkScheduleSettings.tsx",
    "src/workspace/TimeTemplateDialog.tsx",
    "src/workspace/views/BreakFields.tsx",
    "src/workspace/views/AgendaScheduleFields.tsx",
  ])
    assert.ok(
      read(file).includes("<TimeInput"),
      file + " uses the public component",
    );
  assert.ok(
    !read("src/workspace/views/AgendaScheduleFields.tsx").includes(
      'type="time"',
    ),
  );
  const button = require("antd/lib/button");
  const timeRange = load("src/components/TimeRange.tsx", {
    "antd/es/button": button,
  });
  const timeRangeHooks = load("src/components/time-range.ts", {
    "./TimeInput": real,
    "./time-input-model": model,
  });
  const settingsI18n = {
    WorkTimeApp: {
      services: {
        preferences: {
          page: {
            state: { overtimeApplicationEnabled: true },
            async saveOvertimeApplicationEnabled() {
              return { persisted: true };
            },
          },
        },
      },
      i18n: {
        t: (key) =>
          ({
            "settings.breakOne": "休息时间 一",
            "settings.breakTwo": "休息时间 二",
            "settings.editWorkScheduleTitle": "编辑工时排班时间",
            "settings.workHours": "上下班时间段",
            "settings.workDuration": "工作时长",
            "settings.scheduleDay": "仅该日",
            "settings.scheduleEditMode": "编辑模式",
            "settings.confirmSchedule": "确认",
            "copy.aa0a705310": "动态加班要求",
          })[key] || key,
      },
    },
  };
  const breaks = load(
    "src/workspace/views/BreakFields.tsx",
    {
      "../../ApplicationTheme": { useLanguage() {} },
      "../../components/TimeInput": real,
      "../../components/TimeRange": timeRange,
      "../../components/time-range": timeRangeHooks,
    },
    settingsI18n,
  );
  const settingsIcons = load("src/tabler-icons.tsx");
  const settings = load(
    "src/workspace/WorkScheduleSettings.tsx",
    {
      "antd/es/button": button,
      "../ApplicationTheme": { useLanguage() {} },
      "../components/Btn": { default: require("./verify-btn.cjs").loadBtn() },
      "../components/NumberInput": load("src/components/NumberInput.tsx", {
        "./number-input-model": load("src/components/number-input-model.ts"),
      }),
      "../components/Select": load("src/components/Select.tsx", {
        "./select-model": load("src/components/select-model.ts"),
        "../tabler-icons": settingsIcons,
      }),
      "../components/TimeInput": real,
      "../components/TimeRange": timeRange,
      "../components/time-range": timeRangeHooks,
      "../tabler-icons": settingsIcons,
      "./PreferenceFields": {
        usePreference: (_key, read, save) => ({
          value: read(),
          busy: false,
          failed: false,
          save,
        }),
      },
      "./SwitchField": load("src/workspace/SwitchField.tsx", {
        "./switch-binding": load("src/workspace/switch-binding.ts"),
        "antd/es/switch": require("antd/lib/switch"),
      }),
      "./schedule-range-choice": load(
        "src/workspace/schedule-range-choice.ts",
        {
          "../controller-state": load("src/controller-state.ts"),
        },
      ),
      "./views/BreakFields": breaks,
    },
    settingsI18n,
  );
  const scheduleHtml = renderToStaticMarkup(
    React.createElement(settings.default),
  ).replaceAll(' data-sidebar-motion-group=""', "");
  assert.doesNotMatch(
    scheduleHtml,
    /currentSchedule|scheduleRangeDate|editScheduleTitle|修改排班时间/,
  );
  assert.equal((scheduleHtml.match(/<h3\b/g) ?? []).length, 2);
  assert.match(scheduleHtml, /<fieldset id="scheduleEditFields" disabled=""/);
  assert.match(
    scheduleHtml,
    /id="settingsForm".*id="scheduleConfirm".*<\/form><hr class="settings-content-divider"\/?><form id="overtimeRequirementsForm"/,
  );
  assert.match(
    scheduleHtml,
    /id="settingsForm" aria-labelledby="scheduleWorkHoursTitle"[^>]*><h3 id="scheduleWorkHoursTitle"><svg width="20" height="20"[^>]*aria-hidden="true"[^>]*><use href="#icon-clock-edit"><\/use><\/svg><span>编辑工时排班时间<\/span><\/h3>/,
  );
  assert.match(
    scheduleHtml,
    /class="schedule-work-header"><fieldset id="scheduleWorkHoursFields" disabled=""><span id="scheduleWorkHoursLabel" class="label">上下班时间段<\/span><div[^>]*role="group" aria-labelledby="scheduleWorkHoursLabel".*id="standardStart".*id="standardEnd".*<\/fieldset><button[^>]*id="scheduleEditToggle".*id="scheduleEditToggleLabel"[^>]*>编辑<\/span>/,
  );
  assert.match(
    scheduleHtml,
    /<h3 id="overtimeRequirementsTitle"><svg width="20" height="20"[^>]*aria-hidden="true"[^>]*><use href="#icon-adjustments-plus"><\/use><\/svg><span>动态加班要求<\/span><\/h3>/,
  );
  assert.match(
    scheduleHtml,
    /<button(?=[^>]*id="scheduleEditToggle")[^>]*class="[^"]*\bant-btn-lg\b/,
  );
  const clocks = scheduleHtml.slice(
    scheduleHtml.indexOf('id="scheduleWorkHoursFields"'),
    scheduleHtml.indexOf('class="schedule-apply-row"'),
  );
  assert.match(
    clocks,
    /id="standardStart".*id="standardEnd".*休息时间 一.*休息时间 二/,
  );
  assert.equal((clocks.match(/time-range-same-day/g) ?? []).length, 3);
  assert.equal((clocks.match(/<input /g) ?? []).length, 6);
  assert.equal((clocks.match(/<button /g) ?? []).length, 1);
  assert.doesNotMatch(clocks, /nextday-control/);
  assert.match(
    scheduleHtml,
    /<fieldset id="scheduleApplyFields" disabled=""><div class="schedule-apply-row"><label class="label" for="scheduleWorkDuration">工作时长<\/label><label[^>]*for="scheduleRangeChoice">编辑模式<\/label>.*<input(?=[^>]*id="scheduleWorkDuration")(?=[^>]*readOnly="")(?=[^>]*tabindex="-1")[^>]*\/?>.*class="number-input-unit"[^>]*>h<\/span>/i,
  );
  assert.match(
    scheduleHtml,
    /<label id="scheduleRangeChoiceLabel"[^>]*for="scheduleRangeChoice">编辑模式<\/label>/,
  );
  assert.match(
    scheduleHtml,
    /class="schedule-apply-row">.*<button id="scheduleRangeChoice" role="combobox"[^>]*aria-labelledby="scheduleRangeChoiceLabel"[^>]*>.*?仅该日.*?<\/button>.*?<button[^>]*id="scheduleConfirm"/,
  );
  const scheduleConfirm = scheduleHtml.match(
    /<button(?=[^>]*id="scheduleConfirm")(?=[^>]*type="submit")[^>]*class="[^"]*\bhw-btn\b[^"]*"[^>]*>(.*?)<\/button>/,
  )?.[1];
  assert.ok(scheduleConfirm);
  assert.match(scheduleConfirm, /确认/);
  assert.doesNotMatch(scheduleConfirm, /<svg\b/);

  // Run the daily page's actual focus handoff with real TimeInput handlers.
  const dailyPage = load("src/workspace/DayEditor.tsx", {
    react: { ...React, useRef: (current) => ({ current }) },
    "../components/TimeInput": real,
    "../components/TimeRange": load("src/components/TimeRange.tsx", {
      "antd/es/button": { default: () => null },
    }),
    "../components/time-range": load("src/components/time-range.ts", {
      react: { useLayoutEffect() {} },
      "./TimeInput": real,
      "./time-input-model": model,
    }),
    "../tabler-icons": load("src/tabler-icons.tsx"),
    "./DayActions": { default: () => null, DayResetButton: () => null },
    "./SidebarLayout": { SidebarHeader: () => null },
    "./views/TimeTemplates": { TimeTemplateEditToggle: () => null },
    "antd/es/button": { default: () => null },
    "antd/es/card": { default: () => null },
  });
  const dailyFields = new Map();
  function findDailyFields(node) {
    if (!React.isValidElement(node)) return;
    if (["dayStart", "dayEnd"].includes(node.props.id))
      dailyFields.set(node.props.id, node.props);
    React.Children.forEach(node.props.children, findDailyFields);
    for (const key of ["start", "end", "alternateEnd"])
      React.Children.forEach(node.props[key], findDailyFields);
  }
  findDailyFields(dailyPage.default());
  const focusStart = mount(dailyFields.get("dayStart"));
  const focusEnd = mount({
    ...dailyFields.get("dayEnd"),
    defaultValue: "17:30",
  });
  const assertEndUnfocused = (message) =>
    assert.notEqual(
      focusEnd.input.ownerDocument.activeElement,
      focusEnd.input,
      message,
    );
  focusStart.input.focus();
  focusStart.type("080");
  assertEndUnfocused("A partial start clock cannot advance");
  focusStart.type("0");
  assert.equal(focusStart.input.value, "08:00");
  assert.equal(focusEnd.input.ownerDocument.activeElement, focusEnd.input);
  assert.equal(focusEnd.input.selectionStart, 0);
  assert.equal(
    focusEnd.input.selectionEnd,
    2,
    "The end hour is ready to replace",
  );
  focusEnd.input.blur();
  focusStart.handle().selectHour();
  focusStart.type("09");
  assertEndUnfocused("Editing hours keeps focus on the start minutes");
  focusStart.type("30");
  assert.equal(focusEnd.input.ownerDocument.activeElement, focusEnd.input);
  focusEnd.input.blur();
  focusStart.handle().selectAll();
  focusStart.type("2970");
  assertEndUnfocused("Invalid completed clocks cannot advance");
  focusStart.component.setTimeValue(focusStart.input, "8:0");
  focusStart.input.blur();
  assert.equal(focusStart.input.value, "08:00");
  assertEndUnfocused("Padding on blur cannot steal focus back into the form");
  focusStart.component.setTimeValue(focusStart.input, "10:00");
  assertEndUnfocused("Restoring a saved clock cannot move focus");
  for (const state of ["disabled", "readOnly"]) {
    focusEnd.input[state] = true;
    focusStart.handle().selectAll();
    focusStart.type("0830");
    assertEndUnfocused("Do not advance into a " + state + " end field");
    focusEnd.input[state] = false;
  }
  focusStart.dispose();
  focusEnd.dispose();

  // Bind the real daily controller and distinguish drafts from committed clocks.
  const dailyTimeProps = new Map();
  const editorSource = ts.createSourceFile(
    "DayEditor.tsx",
    read("src/workspace/DayEditor.tsx"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  function readDailyTimeProps(node) {
    if (
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(editorSource) === "TimeInput"
    ) {
      const attributes = node.attributes.properties.filter(ts.isJsxAttribute);
      const id = attributes.find(
        (attribute) => attribute.name.getText(editorSource) === "id",
      )?.initializer?.text;
      if (["dayStart", "dayEnd"].includes(id))
        dailyTimeProps.set(id, {
          enterUsesPlaceholder: attributes.some(
            (attribute) =>
              attribute.name.getText(editorSource) === "enterUsesPlaceholder",
          ),
        });
    }
    ts.forEachChild(node, readDailyTimeProps);
  }
  readDailyTimeProps(editorSource);
  assert.equal(dailyTimeProps.size, 2);
  const start = mount({
      defaultValue: "08:00",
      ...dailyTimeProps.get("dayStart"),
    }),
    end = mount({ defaultValue: "17:30", ...dailyTimeProps.get("dayEnd") });
  const nodes = new Map([
    ["dayStart", start.input],
    ["dayEnd", end.input],
  ]);
  const element = (id) => {
    if (!nodes.has(id)) nodes.set(id, new Field());
    return nodes.get(id);
  };
  const state = { selected: "2026-11-29", state: { days: {} } };
  const saves = [],
    shownErrors = [],
    noticeMessages = [],
    saveOutcomes = [],
    document = new EventTarget(),
    abort = new AbortController();
  const app = {
    domain: { time: {} },
    i18n: { t: (text) => text },
    ui: {
      workspaceViews: {
        getNumericValue: (input) => Number(input.value || 0),
        validateNumericValue: () => ({ status: "valid" }),
      },
      fieldErrors: {
        show: (element, error) => shownErrors.push({ element, error }),
        clear() {},
      },
      createEventScope: () => ({
        listen: (node, name, callback) =>
          node.addEventListener(name, callback, { signal: abort.signal }),
        handler: (node, name, callback) =>
          node.addEventListener(name.slice(2), callback, {
            signal: abort.signal,
          }),
        dispose: () => abort.abort(),
      }),
    },
  };
  vm.runInNewContext(read("assets/js/domain/time.js"), { WorkTimeApp: app });
  app.domain.calendar = { calendarInfo: () => ({ work: false }) };
  app.domain.schedule = {
    scheduleForDate: () => ({
      configured: true,
      standardMinutes: 480,
      breaks: [],
    }),
  };
  vm.runInNewContext(read("assets/js/domain/records.js"), { WorkTimeApp: app });
  // Use the actual app's dependency wiring, rather than supplying all domain
  // functions in the fixture and accidentally masking missing injections.
  const coreCode = extract(
    "assets/js/app.js",
    (node) =>
      node.type === "ArrayExpression" &&
      node.elements[0]?.property?.name === "createDayController",
    (node) => node.elements[2],
  );
  const core = vm.runInNewContext("(" + coreCode + ")", { D: app.domain });
  assert.equal(
    typeof core.timeMin,
    "function",
    "App injects time validation into the daily controller",
  );
  const dayControllerCode = process.argv.includes("--published")
    ? extract(
        "_site/assets/js/ui/application-runtime.min.js",
        (node) =>
          node.type === "AssignmentExpression" &&
          node.left.type === "MemberExpression" &&
          node.left.property.name === "createDayController",
      ) + ";"
    : read("assets/js/controllers/day-editor.js");
  vm.runInNewContext(dayControllerCode, {
    WorkTimeApp: app,
    document,
    Event,
  });
  let calendarRenders = 0,
    statsRenders = 0,
    persist = true,
    saveBarrier;
  const actions = {
    saveFeedback: (saved, message, error) =>
      saveOutcomes.push({ saved, message, error }),
    render() {},
    toast: (message, tone) => noticeMessages.push({ message, tone }),
    previewDay() {},
    renderStats() {
      statsRenders++;
    },
    renderCalendar() {
      calendarRenders++;
    },
    updateResetDayButton() {},
    updatePlannedOvertime() {},
    formDay() {
      if (
        [start.input.value, end.input.value].some(
          (text) => text && app.domain.time.timeMin(text) === null,
        )
      )
        throw Error("Invalid clock");
      return {
        start: start.input.value,
        end: end.input.value,
        nextDay: element("dayNext").checked,
      };
    },
  };
  app.ui.workspaceViews.monthManualClear = {};
  const controller = app.ui.createDayController({
    core,
    element,
    model: state,
    application: {
      async resetDay() {
        return {
          persisted: persist,
          error: persist ? null : { code: "LOCK_BUSY" },
        };
      },
      async saveDay(date, day) {
        saves.push(day);
        state.state.days[date] = day;
        if (saveBarrier) await saveBarrier;
        return { persisted: persist };
      },
    },
    actions,
  });
  controller.bind();
  start.handle().selectHour();
  start.type("25");
  await Promise.resolve();
  const beforeInvalid = saves.length;
  start.input.blur();
  await Promise.resolve();
  assert.equal(
    start.input.value,
    "25:00",
    "Daily controller no longer reverts invalid drafts",
  );
  assert.equal(saves.length, beforeInvalid);
  event(element("dayNext"), "input");
  await Promise.resolve();
  assert.equal(
    saves.length,
    beforeInvalid,
    "Other save triggers cannot persist an invalid time",
  );
  start.handle().selectAll();
  const beforeTyping = saves.length,
    beforeCalendar = calendarRenders,
    beforeStats = statsRenders;
  start.type("0924");
  await Promise.resolve();
  assert.equal(start.input.value, "09:24");
  assert.equal(saves.length, beforeTyping, "Valid clock drafts are not saved");
  assert.equal(calendarRenders, beforeCalendar, "Typing cannot update cards");
  assert.equal(statsRenders, beforeStats, "Typing cannot update saved totals");
  start.input.blur();
  await new Promise(setImmediate);
  assert.equal(
    saves.at(-1).start,
    "09:24",
    "Leaving the clock field commits its validated draft",
  );
  assert.equal(saves.length, beforeTyping + 1);
  assert.equal(calendarRenders, beforeCalendar + 1);
  assert.equal(statsRenders, beforeStats + 1);
  const beforeEnd = saves.length;
  end.handle().selectAll();
  end.type("1830");
  await Promise.resolve();
  assert.equal(
    saves.length,
    beforeEnd,
    "Clock-out also stays local while typing",
  );
  event(end.input, "keydown", { key: "Enter" });
  await Promise.resolve();
  assert.equal(saves.length, beforeEnd + 1);
  assert.equal(saves.at(-1).end, "18:30", "Enter commits clock-out");
  assert.equal(
    element("dayNextToggle").disabled,
    false,
    "Overnight can be selected with a valid clock-out",
  );
  event(element("dayNextToggle"), "click");
  await Promise.resolve();
  assert.equal(saves.at(-1).nextDay, true);
  const beforeClearEnd = saves.length;
  end.handle().selectAll();
  event(end.input, "beforeinput", { inputType: "deleteContentBackward" });
  await Promise.resolve();
  assert.equal(end.input.value, "");
  assert.equal(
    element("dayNext").checked,
    true,
    "Deleting clock-out preserves the overnight selection",
  );
  assert.equal(
    element("dayNextToggle").disabled,
    false,
    "Deleting clock-out leaves the overnight toggle enabled",
  );
  assert.equal(
    saves.at(-1).end,
    "18:30",
    "Clearing remains an uncommitted draft",
  );
  assert.equal(saves.length, beforeClearEnd);
  event(end.input, "keydown", { key: "Enter" });
  await Promise.resolve();
  assert.equal(saves.length, beforeClearEnd + 1);
  assert.equal(
    saves.at(-1).nextDay,
    true,
    "Saving the cleared clock preserves the overnight flag",
  );
  event(element("dayNextToggle"), "click");
  await Promise.resolve();
  assert.equal(
    element("dayNext").checked,
    false,
    "The overnight toggle can turn off without clock-out",
  );
  assert.equal(saves.length, beforeClearEnd + 2);
  assert.equal(
    end.input.value,
    "",
    "Enter never fills an empty daily clock from its placeholder",
  );
  assert.equal(
    saves.at(-1).end,
    "",
    "Enter commits an intentionally cleared clock",
  );
  start.input.placeholder = "08:00";
  start.handle().selectAll();
  event(start.input, "beforeinput", { inputType: "deleteContentBackward" });
  event(start.input, "keydown", { key: "Enter" });
  await new Promise(setImmediate);
  assert.equal(start.input.value, "");
  assert.equal(
    saves.at(-1).start,
    "",
    "Clock-in also clears instead of accepting a scheduled placeholder",
  );
  assert.equal(
    saves.at(-1).end,
    "",
    "Clearing clock-in preserves the empty clock-out",
  );
  const afterClear = saves.length;
  start.input.focus();
  event(start.input, "keydown", { key: "Enter" });
  await new Promise(setImmediate);
  assert.equal(
    saves.length,
    afterClear,
    "Enter on an already empty clock never creates a midnight record",
  );
  const beforeProgrammatic = saves.length;
  start.component.setTimeValue(start.input, "10:30");
  assert.equal(
    saves.length,
    beforeProgrammatic,
    "Template/date writes do not cause unintended saves",
  );
  // Screenshot regression: a planned rest day with only clock-in completed.
  // Use the editor's real form reader and real record domain for this scenario.
  state.state.days[state.selected] = { plannedOvertime: true };
  start.component.setTimeValue(start.input, "");
  end.component.setTimeValue(end.input, "");
  element("dayLeave").validity = { badInput: false };
  element("dayNext").checked = false;
  const formCode = extract(
    "assets/js/ui/editor.js",
    (node) => node.type === "FunctionDeclaration" && node.id.name === "formDay",
  );
  actions.formDay = vm.runInNewContext("(" + formCode + ")", {
    C: { ...app.domain.time, ...app.domain.records, ...app.domain.schedule },
    $: element,
    getState: () => state.state,
    getView: () => state,
    WorkTimeApp: app,
  });
  start.input.focus();
  start.type("0800");
  event(start.input, "keydown", { key: "Enter" });
  await Promise.resolve();
  const day = state.state.days[state.selected];
  assert.equal(
    day.draft.start,
    "08:00",
    "Enter saves clock-in with an empty clock-out",
  );
  assert.equal(day.draft.end, "");
  assert.equal(day.plannedOvertime, true);
  const r = app.domain.records.effectiveRecord(day, true);
  const plannedCode = extract(
    "assets/js/ui/calendar.js",
    (node) =>
      node.type === "VariableDeclarator" && node.id.name === "showPlannedHours",
    (node) => node.init,
  );
  const showPlannedHours = vm.runInNewContext("(" + plannedCode + ")", {
    planned: true,
    info: { work: false },
    r,
    calc: { minutes: null },
  });
  assert.equal(
    showPlannedHours,
    false,
    "A saved clock-in replaces the planned-hours placeholder",
  );
  const timeCode = extract(
    "assets/js/ui/calendar.js",
    (node) =>
      node.type === "VariableDeclarator" &&
      node.id.name === "time" &&
      node.init?.test?.name === "showPlannedHours",
    (node) => node.init,
  );
  const cardTime = vm.runInNewContext("(" + timeCode + ")", {
    showPlannedHours,
    r,
    C: app.domain.records,
    timePart: vm.runInNewContext(
      "(" +
        extract(
          "assets/js/ui/calendar.js",
          (node) =>
            node.type === "FunctionDeclaration" && node.id.name === "timePart",
        ) +
        ")",
      { esc: String },
    ),
    WorkTimeApp: app,
  });
  assert.ok(
    cardTime.includes("08:00"),
    "The real calendar formatter includes the saved clock-in",
  );
  assert.match(
    cardTime,
    /class="day-time-value day-time-placeholder">H:M<\/span>/,
  );

  state.state.days[state.selected] = {};
  start.component.setTimeValue(start.input, "");
  event(element("dayNextToggle"), "click");
  await Promise.resolve();
  const flaggedDay = state.state.days[state.selected];
  assert.deepEqual(JSON.parse(JSON.stringify(flaggedDay.draft)), {
    start: "",
    end: "",
    nextDay: true,
  });
  assert.equal(element("dayNextToggle").getAttribute("aria-pressed"), "true");
  assert.equal(app.domain.records.effectiveRecord(flaggedDay, true), null);
  assert.equal(
    app.domain.records.manualSource(flaggedDay, true).nextDay,
    true,
    "Reopening the editor can restore the saved overnight selection",
  );
  start.component.setTimeValue(start.input, "22:00");
  end.component.setTimeValue(end.input, "01:00");
  event(end.input, "blur");
  await Promise.resolve();
  const overnight = app.domain.records.effectiveRecord(
    state.state.days[state.selected],
    true,
  );
  assert.equal(overnight.nextDay, true);
  assert.equal(app.domain.records.duration(overnight, { breaks: [] }), 180);

  persist = false;
  state.storageFailed = true;
  const beforeFailure = shownErrors.length;
  assert.equal(await controller.saveDayEdit({ markTime: false }), false);
  assert.equal(
    shownErrors.length - beforeFailure,
    0,
    "Failed saves use the storage notification without duplicating an editor warning",
  );
  persist = true;
  const beforeRecovery = shownErrors.length;
  assert.equal(await controller.saveDayEdit({ markTime: false }), true);
  assert.equal(shownErrors.length - beforeRecovery, 0);
  const formReader = actions.formDay;
  actions.formDay = () => {
    throw Error("Invalid leave duration");
  };
  assert.equal(await controller.saveDayEdit(), false);
  assert.equal(noticeMessages.at(-1).message, "Invalid leave duration");
  assert.equal(
    noticeMessages.at(-1).tone,
    "error",
    "Validation feedback reaches the notification center",
  );
  actions.formDay = formReader;
  const previousClocks = [start.input.value, end.input.value];
  start.component.setTimeValue(start.input, "08:0");
  end.component.setTimeValue(end.input, "17:00");
  const beforeTransfer = {
    saves: saves.length,
    notices: noticeMessages.length,
  };
  event(end.input, "blur", { relatedTarget: start.input });
  await new Promise(setImmediate);
  assert.equal(
    saves.length,
    beforeTransfer.saves,
    "Cross-field deletion cannot save a partially edited clock",
  );
  assert.equal(
    noticeMessages.length,
    beforeTransfer.notices,
    "Internal editing does not raise a premature validation toast",
  );
  start.component.setTimeValue(start.input, previousClocks[0]);
  end.component.setTimeValue(end.input, previousClocks[1]);
  persist = false;
  element("clearManual").dispatchEvent(new Event("click"));
  await new Promise(setImmediate);
  assert.equal(saveOutcomes.at(-1).saved, false);
  assert.equal(
    saveOutcomes.at(-1).error.code,
    "LOCK_BUSY",
    "Reset failures forward their actual cause to the shared warning path",
  );
  const templateControllerCode = process.argv.includes("--published")
    ? extract(
        "_site/assets/js/ui/application-runtime.min.js",
        (node) =>
          node.type === "AssignmentExpression" &&
          node.left.type === "MemberExpression" &&
          node.left.property.name === "createTemplateController",
      ) + ";"
    : read("assets/js/controllers/templates.js");
  vm.runInNewContext(templateControllerCode, { WorkTimeApp: app });
  app.domain.state = { TIME_TEMPLATE_LIMIT: 8 };
  app.ui.workspaceViews.timeTemplateDialog = {};
  app.ui.workspaceViews.setTimeValue = (input, value, options) =>
    (input === start.input ? start : end).component.setTimeValue(
      input,
      value,
      options,
    );
  actions.saveDayEdit = controller.saveDayEdit;
  const updateResetCode = extract(
    "assets/js/ui/editor.js",
    (node) =>
      node.type === "FunctionDeclaration" &&
      node.id.name === "updateResetDayButton",
  );
  actions.updateResetDayButton = vm.runInNewContext(
    "(" + updateResetCode + ")",
    {
      $: element,
      getState: () => state.state,
      getView: () => state,
      WorkTimeApp: app,
    },
  );
  state.month = state.selected.slice(0, 7);
  delete state.state.days[state.selected];
  state.state.timeTemplates = [
    { id: "night", name: "Night", start: "22:00", end: "06:00", nextDay: true },
  ];
  actions.updateResetDayButton({});
  persist = true;
  start.component.setTimeValue(start.input, "");
  end.component.setTimeValue(end.input, "");
  const { promise, resolve } = Promise.withResolvers();
  saveBarrier = promise;
  const templates = app.ui.createTemplateController({
    model: state,
    element,
    actions,
  });
  templates.bind();
  const templateList = element("timeTemplateList");
  templateList.closest = (selector) =>
    selector === "[data-template-fill]"
      ? { dataset: { templateFill: "night" } }
      : null;
  event(templateList, "click");
  assert.equal(start.input.value, "22:00");
  assert.equal(end.input.value, "06:00");
  assert.equal(element("dayNext").checked, true);
  assert.equal(start.fades.length, 1);
  assert.equal(end.fades.length, 1);
  start.fades[0].finish();
  end.fades[0].finish();
  await Promise.resolve();
  assert.equal(element("clearManual").disabled, true);
  resolve();
  await new Promise(setImmediate);
  assert.equal(element("clearManual").disabled, false);
  templates.dispose();
  controller.dispose();
  start.dispose();
  end.dispose();
  if (process.argv.includes("--published")) {
    const publishedCore = extract(
      "_site/assets/js/ui/startup-runtime.min.js",
      (node) =>
        node.type === "ArrayExpression" &&
        node.elements[0]?.property?.name === "createDayController",
      (node) => node.elements[2],
    );
    const publishedProperties = acorn.parseExpressionAt(publishedCore, 0, {
      ecmaVersion: "latest",
    }).properties;
    assert.ok(
      publishedProperties.some((property) => property.key.name === "timeMin"),
      "Published app injects time validation into the daily controller",
    );
    const files = (directory) =>
      fs
        .readdirSync(directory, { withFileTypes: true })
        .flatMap((entry) =>
          entry.isDirectory()
            ? files(path.join(directory, entry.name))
            : [path.join(directory, entry.name)],
        );
    const outputs = files(path.join(root, "_site/workspace"));
    const js = outputs
      .filter((file) => file.endsWith(".js"))
      .map((file) => fs.readFileSync(file, "utf8"))
      .join("\n");
    const css = outputs
      .filter((file) => file.endsWith(".css"))
      .map((file) => fs.readFileSync(file, "utf8"))
      .join("\n");
    assert.ok(
      js.includes("data-time-input") &&
        js.includes("data-time-hour") &&
        js.includes("data-time-placeholder") &&
        js.includes("fadeFromPlaceholder") &&
        js.includes("insertFromPaste"),
    );
    assert.ok(
      css.includes(".time-input-display") &&
        css.includes("[data-time-placeholder]") &&
        css.includes("--time-danger") &&
        css.includes("[data-time-input]") &&
        css.includes("--time-selection-start") &&
        css.includes("font-size:16px") &&
        css.includes("font-weight:700"),
    );
    assert.ok(
      read("_site/assets/js/ui/workspace-file.min.css").includes(
        "[data-time-placeholder]",
      ),
    );
    assert.ok(
      files(path.join(root, "_site/assets/js/ui/file-chunks")).some((file) =>
        fs.readFileSync(file, "utf8").includes("fadeFromPlaceholder"),
      ),
    );
    assert.ok(
      read("_site/offline-shell.js").includes(
        "worktime-shell-" +
          require(path.join(root, "package.json")).version +
          "-",
      ),
    );
  }
  console.log(
    "TimeInput: parsing, real native handlers, controlled values, validation and page integration passed (no browser).",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
