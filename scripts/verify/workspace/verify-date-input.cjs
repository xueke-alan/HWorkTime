"use strict";
// Exercise date editing, real component handlers and personal settings without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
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
const model = load("src/components/date-input-model.ts");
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
  setSelectionRange(start, end) {
    this.selectionStart = Math.min(start, this.value.length);
    this.selectionEnd = Math.min(end, this.value.length);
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
function mount(initial = {}) {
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
  const parts = Object.fromEntries(
    ["year", "separator-year", "month", "separator-month", "day"].map(
      (name) => [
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
      ],
    ),
  );
  const host = {
    dataset: {},
    querySelector: (name) => parts[name.slice(11, -1)],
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
    "src/components/DateInput.tsx",
    { react: hooks, "./date-input-model": model },
    {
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

async function verify() {
  for (const [raw, expected] of [
    ["", ""],
    ["2", "2"],
    ["202", "202"],
    ["2024", "2024-"],
    ["2024-", "2024-"],
    ["20240", "2024-0"],
    ["2024-0", "2024-0"],
    ["202402", "2024-02-"],
    ["2024022", "2024-02-2"],
    ["20240229", "2024-02-29"],
    ["2024-2-9", "2024-2-9"],
  ])
    assert.equal(model.normalizeDateDraft(raw), expected);
  for (const raw of [
    "2024/2/9",
    "２０２４",
    "2024-002-29",
    "202402291",
    " 2024",
    "2024---",
  ])
    assert.equal(model.normalizeDateDraft(raw), null);
  for (const value of ["1900-01-01", "2000-02-29", "2024-02-29", "9999-12-31"])
    assert.equal(
      model.validateDateDraft(value, { min: "1900-01-01", max: "9999-12-31" })
        .status,
      "valid",
    );
  for (const value of [
    "1900-02-29",
    "2100-02-29",
    "2023-02-29",
    "2026-04-31",
    "2026-00-01",
    "2026-13-01",
    "2026-01-00",
    "2026-01-32",
    "0000-01-01",
  ])
    assert.equal(model.validateDateDraft(value).status, "invalid", value);
  assert.equal(
    model.validateDateDraft("1899-12-31", { min: "1900-01-01" }).rangeError,
    true,
  );
  assert.equal(
    model.validateDateDraft("2027-01-01", { max: "2026-12-31" }).rangeError,
    true,
  );
  assert.equal(model.validateDateDraft("2026-0-").status, "incomplete");
  assert.equal(model.validateDateDraft("26-01-01", {}, true).yearError, true);
  assert.equal(
    model.padDateDraft("26-2-9"),
    "26-02-09",
    "Never invent missing year digits",
  );

  const deletion = mount({ defaultValue: "2006-01-01" });
  const deletedDisplay = () =>
    ["year", "separator-year", "month", "separator-month", "day"]
      .map((part) => deletion.parts[part].textContent)
      .join("");
  deletion.input.focus();
  for (const expected of [
    "2006-01-0",
    "2006-01-",
    "2006-0",
    "2006-",
    "200",
    "20",
    "2",
    "",
  ]) {
    event(deletion.input, "beforeinput", {
      inputType: "deleteContentBackward",
    });
    assert.equal(
      deletion.input.value,
      expected,
      "Backspace removes unneeded trailing separators",
    );
    assert.equal(
      deletedDisplay(),
      expected,
      "Displayed separators follow the remaining digits",
    );
    assert.equal(
      deletion.input.selectionStart,
      expected.length,
      "Caret follows the shrinking date",
    );
  }
  deletion.type("20060101");
  assert.equal(
    deletion.input.value,
    "2006-01-01",
    "Typing reverses the deletion sequence",
  );
  deletion.input.setSelectionRange(6, 10);
  event(deletion.input, "beforeinput", { inputType: "deleteByCut" });
  assert.equal(
    deletion.input.value,
    "2006-0",
    "Selected suffix deletion removes its obsolete separator",
  );
  deletion.type("1");
  assert.equal(
    deletion.input.value,
    "2006-01-",
    "Completing the month restores its separator",
  );
  deletion.component.setDateValue(deletion.input, "2006-01-01");
  deletion.input.value = "2006-0-";
  event(deletion.input, "input", { inputType: "deleteContentBackward" });
  assert.equal(
    deletion.input.value,
    "2006-0",
    "Noncancelable native deletion uses the same separator rules",
  );
  assert.equal(deletedDisplay(), "2006-0");
  deletion.component.setDateValue(deletion.input, "2006-01-01");
  deletion.input.setSelectionRange(0, 0);
  event(deletion.input, "beforeinput", { inputType: "deleteContentForward" });
  assert.equal(
    deletion.input.value,
    "006-01-01",
    "Deleting earlier digits retains later segment positions",
  );
  deletion.dispose();

  const changes = [],
    commits = [];
  const view = mount({
    min: "1900-01-01",
    max: "9999-12-31",
    onChange: (value) => changes.push(value),
    onCommit: (value) => commits.push(value),
  });
  const { input, component, type, host, parts } = view;
  let edits = 0;
  input.addEventListener("input", () => edits++);
  input.focus();
  const display = () =>
    [
      parts.year,
      parts["separator-year"],
      parts.month,
      parts["separator-month"],
      parts.day,
    ]
      .map((part) => part.textContent)
      .join("");
  for (const [digit, expected] of [
    ["2", "2"],
    ["0", "20"],
    ["2", "202"],
    ["4", "2024-"],
  ]) {
    type(digit);
    assert.equal(input.value, expected);
    assert.equal(
      display(),
      expected,
      "Mirror and native input reveal the same separators",
    );
  }
  assert.equal(input.selectionStart, 5);
  assert.equal(host.dataset.error, "false");
  assert.ok(input.validationMessage, "Partial date blocks form submission");
  type("0");
  assert.equal(input.value, "2024-0");
  assert.equal(display(), "2024-0");
  type("2");
  assert.equal(input.value, "2024-02-");
  assert.equal(display(), "2024-02-");
  assert.equal(input.selectionStart, 8);
  type("29");
  input.blur();
  assert.equal(input.value, "2024-02-29");
  assert.equal(edits, 8);
  assert.equal(changes.length, 8);
  assert.deepEqual(commits, ["2024-02-29"]);
  assert.equal(input.validationMessage, "");
  view.handle().selectYear();
  assert.equal(parts.year.dataset.selected, "true");
  type("2023");
  assert.equal(input.value, "2023-02-29");
  assert.equal(parts.day.dataset.error, "true");
  input.blur();
  assert.equal(commits.length, 1, "Invalid date cannot commit");
  assert.equal(input.getAttribute("aria-invalid"), "true");
  view.handle().selectDay();
  type("8");
  input.blur();
  assert.equal(input.value, "2023-02-08");
  assert.equal(commits.at(-1), "2023-02-08");
  view.handle().selectMonth();
  type("9");
  event(input, "keydown", { key: "ArrowRight" });
  assert.equal(input.value, "2023-09-08");
  assert.equal(input.selectionStart, 8);
  assert.equal(input.selectionEnd, 10);
  event(input, "keydown", { key: "ArrowLeft" });
  assert.equal(input.selectionStart, 5);
  assert.equal(event(input, "keydown", { key: "Tab" }).defaultPrevented, false);
  assert.equal(
    event(input, "keydown", { key: "Tab", shiftKey: true }).defaultPrevented,
    false,
  );
  for (const forbidden of ["-", "/", ".", "a", " ", "１"]) type(forbidden);
  assert.equal(input.value, "2023-09-08");
  assert.equal(
    event(input, "paste", { clipboardData: { getData: () => "20000909" } })
      .defaultPrevented,
    true,
  );
  assert.equal(event(input, "drop").defaultPrevented, true);
  input.value = "2000-09-09";
  event(input, "input", { inputType: "insertFromPaste" });
  assert.equal(
    input.value,
    "2023-09-08",
    "Fallback input event cannot bypass paste ban",
  );
  input.value = "2000-09-09";
  event(input, "input", { inputType: "insertFromDrop" });
  assert.equal(input.value, "2023-09-08");

  const before = edits;
  component.setDateValue(input, "2026-04-30");
  assert.equal(edits, before, "Programmatic refresh does not autosave");
  assert.equal(parts.year.textContent, "2026");
  component.setDateError(input, true);
  assert.equal(host.dataset.error, "true");
  component.setDateError(input, false);
  assert.equal(host.dataset.error, "false");
  input.setSelectionRange(4, 4);
  event(input, "beforeinput", { inputType: "deleteContentForward" });
  assert.equal(
    input.value,
    "2026-4-30",
    "Delete beside separator stays within month",
  );
  component.setDateValue(input, "2026-04-30");
  input.setSelectionRange(0, 4);
  event(input, "beforeinput", { inputType: "deleteContentBackward" });
  assert.equal(input.value, "-04-30", "Deleting year preserves month and day");
  view.handle().selectYear();
  type("2024");
  assert.equal(input.value, "2024-04-30");
  view.handle().selectAll();
  event(input, "beforeinput", { inputType: "deleteByCut" });
  assert.equal(input.value, "");
  input.blur();
  assert.equal(commits.at(-1), "", "Empty optional date can commit");
  type("26");
  input.blur();
  assert.equal(parts.year.dataset.error, "true");
  assert.equal(component.validateDateValue(input).status, "invalid");
  component.setDateValue(input, "2026-01-01");
  input.setSelectionRange(6, 6);
  event(input, "click");
  assert.equal(parts.month.dataset.selected, "true");
  type("2");
  event(input, "keydown", { key: "Enter" });
  assert.equal(input.value, "2026-02-01");
  assert.equal(input.focused, false);

  input.disabled = true;
  view.observe();
  const disabledValue = input.value;
  type("9");
  assert.equal(input.value, disabledValue);
  assert.equal(host.dataset.disabled, "true");
  input.disabled = false;
  input.readOnly = true;
  type("9");
  assert.equal(input.value, disabledValue);
  input.readOnly = false;
  view.handle().selectAll();
  const frozen = parts.day.dataset.selected;
  view.dispose();
  input.setSelectionRange(0, 0);
  event(input.ownerDocument, "selectionchange");
  type("9");
  assert.equal(input.value, disabledValue, "Unmount removes editing listeners");
  assert.equal(
    parts.day.dataset.selected,
    frozen,
    "Unmount removes selection listeners",
  );

  const controlled = mount({ value: "2024-02-29" });
  controlled.handle().selectAll();
  controlled.type("20260101");
  await Promise.resolve();
  assert.equal(
    controlled.input.value,
    "2024-02-29",
    "Controlled parent may reject edits",
  );
  controlled.update({ value: "2026-01-01" });
  assert.equal(controlled.parts.year.textContent, "2026");
  controlled.handle().selectAll();
  controlled.update({ onChange: (value) => controlled.update({ value }) });
  controlled.type("20250228");
  await Promise.resolve();
  assert.equal(
    controlled.input.value,
    "2025-02-28",
    "Controlled parent may accept edits",
  );
  controlled.dispose();

  const required = mount({ required: true });
  required.input.blur();
  assert.equal(required.host.dataset.error, "true");
  required.dispose();
  const reset = mount({ defaultValue: "2026-01-01" });
  reset.handle().selectAll();
  reset.type("20240229");
  event(reset.input.form, "reset");
  await Promise.resolve();
  assert.equal(reset.input.value, "2026-01-01");
  reset.dispose();

  await personalIntegration();
  const markup = renderToStaticMarkup(
    React.createElement(
      load("src/components/DateInput.tsx", { "./date-input-model": model })
        .default,
      { id: "employmentDate", min: "1900-01-01" },
    ),
  );
  assert.ok(
    markup.includes('data-date-input=""') &&
      markup.includes('placeholder="YYYY-MM-DD"') &&
      markup.includes('inputMode="numeric"'),
  );
  assert.equal(
    (markup.match(/<input /g) ?? []).length,
    1,
    "Single native form input",
  );
  postcss.parse(read("src/components/date-input.css"));
  if (process.argv.includes("--site")) {
    const directory = path.join(root, "_site/workspace");
    const outputs = fs
      .readdirSync(directory, { recursive: true })
      .map((file) => path.join(directory, file));
    const js = outputs
      .filter((file) => file.endsWith(".js"))
      .map((file) => fs.readFileSync(file, "utf8"))
      .join("\n");
    const css = outputs
      .filter((file) => file.endsWith(".css"))
      .map((file) => fs.readFileSync(file, "utf8"))
      .join("\n");
    assert.ok(
      js.includes("data-date-year") &&
        js.includes("data-date-day") &&
        js.includes("insertFromPaste"),
    );
    assert.ok(
      css.includes(".date-input-display") &&
        css.includes("--date-selection-start"),
    );
    assert.ok(
      !read("_site/assets/js/ui/workspace-file.min.css").includes(
        ".date-input-display",
      ) &&
        read("_site/assets/js/ui/file-chunks/date-input.css").includes(
          ".date-input-display",
        ),
    );
    assert.ok(
      !read("_site/assets/js/locales/runtime/zh-CN.js").includes(
        "也可粘贴 2000-9-9",
      ),
    );
  }
  console.log(
    "DateInput: calendar rules, segmented editing, controlled values, lifecycle, paste ban and personal autosave passed (no browser).",
  );
}

async function personalIntegration() {
  const view = mount({ min: "1900-01-01", max: "9999-12-31" });
  const elements = new Map([["employmentDate", view.input]]);
  const element = (id) => {
    if (!elements.has(id))
      elements.set(
        id,
        Object.assign(new EventTarget(), { value: "", hidden: false }),
      );
    return elements.get(id);
  };
  const writes = [],
    errors = [];
  let persisted = true;
  const state = {
    personal: { employmentDate: "2026-01-01", workCity: "东莞市" },
  };
  const scope = new AbortController();
  const listen = (target, name, fn) =>
    target.addEventListener(name, fn, { signal: scope.signal });
  const document = new EventTarget();
  const app = {
    domain: {},
    data: {},
    i18n: { t: (key) => key, city: (value) => value },
    ui: {
      secondary: {},
      createEventScope: () => ({
        listen,
        handler: (target, name, fn) => listen(target, name.slice(2), fn),
        dispose: () => scope.abort(),
      }),
      workspaceViews: {
        ...view.component,
        mountCityField: () => ({ sync() {}, close() {}, dispose() {} }),
      },
      fieldErrors: {
        clear() {},
        show(_, value) {
          if (value) errors.push(value.code);
        },
      },
    },
  };
  vm.runInNewContext(read("assets/js/domain/time.js"), { WorkTimeApp: app });
  vm.runInNewContext(read("assets/js/controllers/personal-settings.js"), {
    WorkTimeApp: app,
    document,
  });
  const controller = app.ui.secondary.personal({
    core: app.domain.time,
    element,
    model: { state },
    actions: { render() {}, saveFeedback() {} },
    application: {
      async savePersonal(value) {
        writes.push(value);
        if (persisted) Object.assign(state.personal, value);
        return { persisted, changed: true };
      },
    },
  });
  controller.bind();
  // EventTarget deliberately has no DOM tree; forward the same bubbling event
  // contract to the form while retaining the component's real input listeners.
  listen(view.input, "input", () => {
    const next = new Event("input");
    Object.defineProperty(next, "target", { value: view.input });
    element("personalSettingsForm").dispatchEvent(next);
  });
  view.handle().selectAll();
  view.type("20240229");
  await new Promise(setImmediate);
  assert.equal(state.personal.employmentDate, "2024-02-29");
  view.handle().selectYear();
  view.type("2023");
  view.input.blur();
  await new Promise(setImmediate);
  assert.equal(
    state.personal.employmentDate,
    "2024-02-29",
    "Invalid draft cannot overwrite saved date",
  );
  assert.equal(controller.hasDraft(), true);
  assert.ok(errors.includes("VALIDATION"));
  const writeCount = writes.length;
  const forwardInput = (target) => {
    const next = new Event("input");
    Object.defineProperty(next, "target", { value: target });
    element("personalSettingsForm").dispatchEvent(next);
  };
  forwardInput(element("workCityTrigger"));
  await new Promise(setImmediate);
  assert.equal(writes.length, writeCount, "Only committed city values save");
  element("workCity").value = "深圳市";
  forwardInput(element("workCity"));
  await new Promise(setImmediate);
  assert.equal(writes.length, writeCount + 1);
  assert.equal(state.personal.workCity, "深圳市");
  assert.equal(
    state.personal.employmentDate,
    "2024-02-29",
    "City saves independently of invalid date",
  );
  view.handle().selectAll();
  view.type("20260101");
  await new Promise(setImmediate);
  assert.equal(state.personal.employmentDate, "2026-01-01");
  persisted = false;
  view.handle().selectAll();
  view.type("20250101");
  await new Promise(setImmediate);
  assert.ok(errors.includes("UNSAVED"));
  assert.equal(state.personal.employmentDate, "2026-01-01");
  assert.equal(view.input.value, "2025-01-01", "Save failure preserves input");
  persisted = true;
  view.handle().selectAll();
  event(view.input, "beforeinput", { inputType: "deleteContentBackward" });
  await new Promise(setImmediate);
  assert.equal(
    state.personal.employmentDate,
    "",
    "Clearing autosaves empty date",
  );
  const before = writes.length;
  event(view.input, "paste");
  event(view.input, "drop");
  await new Promise(setImmediate);
  assert.equal(
    writes.length,
    before,
    "Blocked paste/drop do not trigger autosave",
  );
  controller.dispose();
  view.dispose();
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
