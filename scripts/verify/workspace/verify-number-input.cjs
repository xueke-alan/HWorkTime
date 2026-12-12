"use strict";
// Exercise the actual component lifecycle and native events without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "../../..");
function load(file, imports = {}, globals = {}) {
  const entry = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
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
          : name.endsWith(".css")
            ? {}
            : require(name)),
    },
  );
  return entry.exports;
}
const fieldPaint = load("src/components/field-paint.ts");
const model = load("src/components/number-input-model.ts");
class Field extends EventTarget {
  constructor(props) {
    super();
    Object.assign(
      this,
      {
        disabled: false,
        readOnly: false,
        required: false,
        min: "",
        max: "",
        selectionStart: 0,
        selectionEnd: 0,
      },
      props,
    );
    this.attributes = {};
    this.value = props.value ?? "";
    this.form = new EventTarget();
  }
  get value() {
    return this.text;
  }
  set value(value) {
    this.text = String(value);
    this.selectionStart = this.selectionEnd = this.text.length;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  setCustomValidity(message) {
    this.validationMessage = message;
  }
  get validity() {
    return { badInput: false, valid: !this.validationMessage };
  }
  focus() {
    this.focused = true;
  }
  select() {
    this.selected = true;
    this.selectionStart = 0;
    this.selectionEnd = this.value.length;
  }
}
function event(input, type, details = {}) {
  const e = Object.assign(
    new Event(type, { cancelable: true, bubbles: true }),
    details,
  );
  input.dispatchEvent(e);
  return e;
}
function mount(initial = {}) {
  let props = initial,
    cursor = 0,
    handle;
  const refs = [],
    deps = [],
    effects = [],
    cleanups = [],
    observers = [];
  const input = new Field({
    ...initial,
    value: initial.value ?? initial.defaultValue ?? "",
  });
  const host = { dataset: {} };
  const hooks = {
    ...React,
    useRef(value) {
      return (refs[cursor++] ??= { current: value });
    },
    useLayoutEffect(run, next) {
      const index = cursor++;
      if (!deps[index] || next.some((v, i) => !Object.is(v, deps[index][i]))) {
        deps[index] = next;
        effects.push(() => {
          const cleanup = run();
          if (cleanup) cleanups.push(cleanup);
        });
      }
    },
    useImperativeHandle(ref, create) {
      handle = create();
      if (ref) ref.current = handle;
    },
  };
  const component = load(
    "src/components/NumberInput.tsx",
    { react: hooks, "./number-input-model": model },
    {
      MutationObserver: class {
        constructor(callback) {
          observers.push(callback);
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
    effects.splice(0).forEach((run) => run());
    return tree;
  }
  render();
  return {
    input,
    host,
    component,
    handle: () => handle,
    edit(value) {
      input.value = value;
      event(input, "input");
    },
    observe() {
      observers.forEach((callback) => callback());
    },
    update(next) {
      props = { ...props, ...next };
      Object.assign(input, next);
      render();
    },
    dispose() {
      cleanups.forEach((run) => run());
    },
  };
}
async function main() {
  for (const text of ["0", "1.0", "1.5", "", "-", ".", "1."])
    assert.equal(model.normalizeNumberDraft(text), text);
  for (const text of ["1.25", "1e2", "NaN", "Infinity", "1,5", "１２"])
    assert.equal(model.normalizeNumberDraft(text), null);
  assert.equal(model.validateNumberDraft("1.25").precisionError, true);
  assert.equal(model.validateNumberDraft("-1", { min: 0 }).rangeError, true);
  assert.equal(model.validateNumberDraft("9", { max: 8 }).rangeError, true);
  assert.equal(model.validateNumberDraft(".").status, "incomplete");
  assert.equal(model.stepNumberValue(1, 0.5, { max: 1.25 }), 1.2);
  const changes = [],
    commits = [];
  const field = mount({
    precision: 1,
    min: 0,
    max: 8,
    step: 0.5,
    emptyValue: 0,
    onChange: (text, meta) => changes.push([text, meta]),
    onCommit: (value) => commits.push(value),
  });
  const { input, component } = field;
  assert.equal(input.value, "0.0");
  component.setNumericValue(input, 1);
  assert.equal(input.value, "1.0");
  assert.equal(changes.length, 0, "Programmatic writes are silent");
  field.edit("");
  assert.equal(input.value, "");
  field.edit("1.");
  assert.equal(input.value, "1.", "Do not pad or move the caret while editing");
  event(input, "blur");
  assert.equal(input.value, "1.0");
  field.edit("1.5");
  event(input, "keydown", { key: "ArrowUp" });
  assert.equal(input.value, "2.0");
  event(input, "keydown", { key: "ArrowDown" });
  assert.equal(input.value, "1.5");
  assert.equal(
    changes.length,
    5,
    "Each user edit, including a step, emits once",
  );
  event(input, "keydown", { key: "Enter" });
  assert.equal(commits.at(-1), 1.5);
  field.edit("1.25");
  assert.equal(
    input.value,
    "1.5",
    "Reject excessive precision without rounding",
  );
  input.select();
  assert.equal(
    event(input, "beforeinput", { data: "1.25", inputType: "insertFromPaste" })
      .defaultPrevented,
    true,
  );
  field.edit("9.0");
  assert.equal(component.validateNumericValue(input).status, "invalid");
  assert.equal(field.host.dataset.error, "true");
  assert.equal(input.validity.valid, false);
  field.edit("");
  event(input, "blur");
  assert.equal(input.value, "0.0");
  component.setNumericValue(input, 1.25);
  assert.equal(input.value, "1.3");
  assert.equal(component.getNumericValue(input), 1.25);
  assert.equal(input.getAttribute("aria-valuenow"), "1.25");
  event(input, "blur");
  assert.equal(
    component.getNumericValue(input),
    1.25,
    "Merely visiting a record preserves exact stored hours",
  );
  input.max = 1.25;
  field.observe();
  assert.equal(
    component.validateNumericValue(input).status,
    "valid",
    "Validate original values rather than rounded display",
  );
  input.disabled = true;
  input.readOnly = true;
  field.observe();
  assert.equal(field.host.dataset.disabled, "true");
  const previous = input.value;
  event(input, "keydown", { key: "ArrowUp" });
  assert.equal(input.value, previous);
  field.edit("2.0");
  assert.equal(
    input.value,
    previous,
    "Disabled/read-only inputs reject edit events",
  );
  field.handle().selectAll();
  assert.equal(input.selected, true);
  assert.equal(field.handle().getInput(), input);
  const hours = mount({ defaultValue: "1.00", precision: 2, unit: "h" });
  hours.edit("1.2");
  assert.equal(hours.input.value, "1.2");
  event(hours.input, "blur");
  assert.equal(hours.input.value, "1.20");
  hours.dispose();
  const reset = mount({ defaultValue: 2, emptyValue: 0 });
  reset.edit("3.5");
  reset.input.form.dispatchEvent(new Event("reset"));
  await new Promise(setImmediate);
  assert.equal(reset.input.value, "2.0");
  reset.edit("3.5");
  const preventedReset = new Event("reset", { cancelable: true });
  preventedReset.preventDefault();
  reset.input.form.dispatchEvent(preventedReset);
  await new Promise(setImmediate);
  assert.equal(reset.input.value, "3.5");
  reset.input.form.dispatchEvent(new Event("reset"));
  reset.component.setNumericValue(reset.input, 6);
  await new Promise(setImmediate);
  assert.equal(
    reset.input.value,
    "6.0",
    "A queued reset must not overwrite a newer programmatic value",
  );
  reset.update({ value: 4 });
  assert.equal(reset.input.value, "4.0");
  reset.update({ value: null });
  assert.equal(reset.input.value, "0.0");
  for (const [icon, unit] of [
    [null, undefined],
    [React.createElement("svg"), undefined],
    [null, "h"],
    [React.createElement("svg"), "小时"],
  ]) {
    const actual = load("src/components/NumberInput.tsx", {
      "./number-input-model": model,
    });
    const html = renderToStaticMarkup(
      React.createElement(actual.default, {
        icon,
        unit,
        defaultValue: 1,
        "aria-label": "Hours",
      }),
    );
    assert.match(html, /value="1.0"/);
    assert.match(html, /inputMode="decimal"/);
    assert.match(html, /aria-label="Hours"/);
    if (unit) assert(html.includes(unit));
  }
  field.dispose();
  reset.dispose();
  const count = changes.length;
  field.edit("2.0");
  assert.equal(changes.length, count);
  console.log(
    "Number input verified: formatting, drafts, precision, exact legacy values, keyboard, adornments, validation, reset and disposal without a browser.",
  );
}
module.exports = { mount, model, event };
if (require.main === module)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
