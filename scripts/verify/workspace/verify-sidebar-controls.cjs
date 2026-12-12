"use strict";
// Exercise real Ant components and controller contracts without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ConfigProvider, Button, Input, Select, theme } = require("antd");
const postcss = require("postcss");
const { createCache, extractStyle, StyleProvider } = require(
  require.resolve("@ant-design/cssinjs", {
    paths: [path.dirname(require.resolve("antd"))],
  }),
);
const root = path.resolve(__dirname, "../../..");
const modules = new Map();
class FakeInput {
  text = "";
  get value() {
    return this.text;
  }
  set value(value) {
    this.text = String(value);
  }
}
function load(relative) {
  const file = path.resolve(root, relative);
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} };
  modules.set(file, module);
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  vm.runInNewContext(
    source,
    {
      module,
      exports: module.exports,
      WorkTimeApp: { i18n: { language: "zh-CN", t: (key) => key } },
      URL,
      HTMLInputElement: FakeInput,
      queueMicrotask,
      require(name) {
        if (name.endsWith(".css")) return {};
        if (!name.startsWith("."))
          return require(name.replace("antd/es/", "antd/lib/"));
        const base = path.resolve(path.dirname(file), name);
        const target = [base, base + ".ts", base + ".tsx"].find((candidate) =>
          fs.existsSync(candidate),
        );
        return load(target);
      },
    },
    { filename: file },
  );
  return module.exports;
}
function components() {
  const { SidebarTheme } = load("src/sidebar-theme.tsx");
  const {
    default: NumberInput,
    setNumericValue,
    validateNumericValue,
  } = load("src/components/NumberInput.tsx");
  for (const dark of [false, true]) {
    for (const locale of [
      "zh_CN",
      "zh_TW",
      "zh_HK",
      "en_US",
      "ja_JP",
      "ko_KR",
    ]) {
      let outer, inner;
      function Probe({ inside }) {
        const value = theme.useToken().token;
        if (inside) inner = value;
        else outer = value;
        return null;
      }
      const markup = renderToStaticMarkup(
        React.createElement(
          ConfigProvider,
          {
            locale: require("antd/lib/locale/" + locale).default,
            theme: {
              algorithm: [
                dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
                theme.compactAlgorithm,
              ],
              token: { borderRadius: 8, colorPrimary: "#1677ff" },
            },
          },
          React.createElement(Probe),
          React.createElement(
            SidebarTheme,
            null,
            React.createElement(Probe, { inside: true }),
            React.createElement(Button, null, "Action"),
            React.createElement(Input, { defaultValue: "08:00" }),
            React.createElement(NumberInput, {
              id: "requirement",
              min: 0,
              max: 24,
              step: 0.1,
              precision: 1,
              defaultValue: 1.5,
              required: true,
            }),
            React.createElement(Select, {
              value: 5,
              options: [{ value: 5, label: "5 天" }],
            }),
          ),
        ),
      );
      assert.equal(
        outer.borderRadius,
        8,
        "Sidebar must not alter the parent theme",
      );
      for (const key of [
        "borderRadius",
        "borderRadiusSM",
        "borderRadiusLG",
        "borderRadiusXS",
      ])
        assert.equal(inner[key], 4);
      assert.equal(inner.colorPrimary, outer.colorPrimary);
      assert.equal(inner.colorBgBase, dark ? "#000" : "#fff");
      assert.equal(inner.fontSizeLG, 14);
      assert.equal(
        inner.fontHeightLG,
        Math.round(inner.fontSizeLG * inner.lineHeightLG),
      );
      assert.equal(inner.controlHeightLG, 36);
      assert.equal(inner.colorBorder, inner.colorBorderSecondary);
      assert.equal(inner.fontFamily, "var(--font-ui-medium)");
      assert.ok(markup.includes("ant-btn-lg"));
      assert.ok(markup.includes("ant-input-lg"));
      assert.ok(markup.includes("ant-select-lg"));
      assert.ok(markup.includes('role="spinbutton"'));
      assert.ok(markup.includes('inputMode="decimal"'));
      assert.ok(markup.includes('aria-valuemin="0"'));
      assert.ok(markup.includes('aria-valuemax="24"'));
      assert.ok(markup.includes('step="0.1"'));
      assert.ok(markup.includes('value="1.5"'));
    }
  }
  for (const tracked of [false, true]) {
    const input = new FakeInput();
    let writes = 0;
    if (tracked)
      Object.defineProperty(input, "value", {
        configurable: true,
        get() {
          return this.text;
        },
        set(value) {
          writes++;
          this.text = String(value);
        },
      });
    const values = [];
    for (const text of ["0", "1.5", "24", "", "-1", "invalid"]) {
      setNumericValue(input, text);
      assert.equal(input.value, text);
      values.push(validateNumericValue(input).value);
    }
    assert.deepEqual(
      values,
      [0, 1.5, 24, null, -1, null],
      "Preserve blank and invalid drafts for validation, without silently clamping",
    );
    if (tracked)
      assert.equal(writes, 6, "React's existing value tracker must be called");
    input.value = "2";
    assert.equal(validateNumericValue(input).value, 2);
    if (tracked)
      assert.equal(
        writes,
        7,
        "Validation must never feed back into the setter",
      );
  }
}
async function personal() {
  const elements = new Map();
  const listeners = new Map();
  function element(id) {
    if (!elements.has(id))
      elements.set(id, {
        id,
        value: "",
        hidden: false,
        selectionStart: 0,
        selectionEnd: 0,
        setSelectionRange(start, end) {
          this.selectionStart = start;
          this.selectionEnd = end;
        },
        select() {
          this.setSelectionRange(0, this.value.length);
        },
      });
    return elements.get(id);
  }
  function listen(target, type, callback) {
    listeners.set(target.id + ":" + type, callback);
  }
  function fire(id, type, extra = {}) {
    return listeners.get(id + ":" + type)?.({
      target: element(id),
      preventDefault() {},
      ...extra,
    });
  }
  let cityOptions,
    disposed = false,
    persisted = true;
  const writes = [],
    errors = [];
  const model = {
    state: { personal: { employmentDate: "2026-01-01", workCity: "东莞市" } },
  };
  const app = {
    data: {
      weatherCities: {
        cities: [
          {
            id: "dongguan",
            name: "东莞",
            label: "东莞",
            office: "Weather office",
          },
        ],
      },
    },
    i18n: {
      city: (value) => value,
      message: (value) => value,
      t: (key) => key,
    },
    ui: {
      secondary: {},
      createEventScope: () => ({
        listen,
        handler: (target, name, fn) => listen(target, name.slice(2), fn),
        dispose() {},
      }),
      workspaceViews: {
        setDateValue(input, value) {
          input.value = value;
        },
        validateDateValue(input) {
          return load("src/components/date-input-model.ts").validateDateDraft(
            input.value,
            {},
            true,
          );
        },
        mountCityField: () => ({
          sync(next) {
            cityOptions = next;
          },
          close() {},
          dispose() {
            disposed = true;
          },
        }),
      },
      fieldErrors: {
        clear() {},
        show(_, value) {
          if (value) errors.push(value.code);
        },
      },
    },
  };
  vm.runInNewContext(
    fs.readFileSync(
      path.join(root, "assets/js/controllers/personal-settings.js"),
      "utf8",
    ),
    { WorkTimeApp: app, document: { id: "document" } },
  );
  const controller = app.ui.secondary.personal({
    core: {
      validDate: (value) =>
        /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)),
    },
    element,
    model,
    actions: { render() {}, saveFeedback() {} },
    application: {
      async savePersonal(value) {
        writes.push(value);
        if (persisted) Object.assign(model.state.personal, value);
        return { persisted, changed: true };
      },
    },
  });
  controller.bind();
  assert.equal(cityOptions[0].detail, "Weather office");
  assert.equal(element("workCity").value, "东莞");
  assert.equal(
    element("employmentDate").value,
    "2026-01-01",
    "Refresh uses the date component setter",
  );
  assert.equal(
    listeners.has("employmentDate:paste"),
    false,
    "Controller must not override the component's paste ban",
  );
  assert.equal(
    listeners.has("employmentDate:beforeinput"),
    false,
    "Component owns segmented editing",
  );
  element("employmentDate").value = "2000-09-09";
  fire("personalSettingsForm", "input", { target: element("employmentDate") });
  await new Promise(setImmediate);
  assert.equal(writes.at(-1).employmentDate, "2000-09-09");
  element("employmentDate").value = "not a date";
  const count = writes.length;
  fire("personalSettingsForm", "input", { target: element("employmentDate") });
  await new Promise(setImmediate);
  assert.equal(writes.length, count, "Incomplete dates must not be saved");
  assert.equal(controller.hasDraft(), true);
  persisted = false;
  fire("personalSettingsForm", "input", { target: element("workCity") });
  await new Promise(setImmediate);
  assert.equal(writes.at(-1).workCity, "东莞市", "Preserve stored city format");
  assert.ok(errors.includes("UNSAVED"));
  controller.dispose();
  assert.equal(disposed, true);
}
function borderlessButtons() {
  const shared = postcss.parse(
    fs.readFileSync(path.join(root, "src/styles/sidebar-controls.css"), "utf8"),
  );
  let variables;
  shared.walkRules((rule) => {
    if (
      rule.selector ===
      "body .editor .ant-btn:is(.ant-btn-variant-text, .ant-btn-variant-link)"
    )
      variables = Object.fromEntries(
        rule.nodes
          .filter((node) => node.type === "decl")
          .map((node) => [node.prop, node.value]),
      );
  });
  assert(
    variables,
    "Borderless behavior must be shared across text/link buttons",
  );
  const cache = createCache();
  for (const type of ["text", "link", "default"]) {
    const markup = renderToStaticMarkup(
      React.createElement(
        StyleProvider,
        { cache },
        React.createElement(Button, { type }, type),
      ),
    );
    assert.equal(
      /ant-btn-variant-(text|link)\b/.test(markup),
      type !== "default",
      "Outlined buttons retain their intentional borders",
    );
  }
  const ant = postcss.parse(extractStyle(cache, { plain: true }));
  for (const [state, colorVariable] of [
    [null, "--ant-btn-border-color"],
    [":hover", "--ant-btn-border-color-hover"],
    [":active", "--ant-btn-border-color-active"],
  ]) {
    let border;
    ant.walkRules((rule) => {
      if (
        state
          ? rule.selector.endsWith(state) &&
            rule.selector.includes(".ant-btn:not(:disabled)")
          : rule.selector.endsWith(".ant-btn")
      )
        rule.walkDecls("border", (declaration) => {
          border = declaration.value;
        });
    });
    assert(
      border?.includes("var(--ant-btn-border-width)"),
      "Ant's actual border declaration must consume the shared width variable",
    );
    assert(border.includes(`var(${colorVariable})`));
    assert.equal(variables["--ant-btn-border-width"], "0px");
    assert.equal(variables[colorVariable], "transparent");
  }
}
function leaveControl() {
  const { SidebarTheme } = load("src/sidebar-theme.tsx");
  const DayEditor = load("src/workspace/DayEditor.tsx").default;
  const markup = renderToStaticMarkup(
    React.createElement(SidebarTheme, null, React.createElement(DayEditor)),
  );
  assert.match(markup, /id="dayDefaultActions"/);
  assert.match(markup, /id="dayLeavePanel"[^>]*hidden=""[^>]*inert=""/);
  assert.match(markup, /class="number-input"/);
  assert.match(markup, /id="dayLeave"[^>]*type="text"/);
  assert.match(markup, /class="number-input-unit"[^>]*>h<\/span>/);
  assert.match(markup, /value="0.0"/);
  for (const id of [
    "dayLeaveToggle",
    "plannedOvertimeToggle",
    "clearMonthManual",
    "dayLeaveFull",
    "dayLeaveDone",
  ]) {
    const button = markup.match(
      new RegExp('<button[^>]*id="' + id + '"[^>]*>'),
    )?.[0];
    assert.match(button, /\bant-btn-block\b/, id);
  }
  assert.match(
    markup.match(/<button[^>]*id="dayLeaveDone"[^>]*>/)[0],
    /ant-btn-primary/,
  );
  assert(!markup.includes("leave-inline"));
  const actions = load("src/workspace/day-actions-state.ts").dayActions;
  for (const label of ["补充请假", "请假 1.5 h", "补充请假"]) {
    actions.leaveLabel = label;
    const refreshed = renderToStaticMarkup(
      React.createElement(SidebarTheme, null, React.createElement(DayEditor)),
    );
    assert(refreshed.includes('id="dayLeaveLabel">' + label + "</span>"));
    assert.equal([...refreshed.matchAll(/id="dayLeaveLabel"/g)].length, 1);
  }
  actions.leaveLabel = "请假";
  const css = postcss.parse(
    fs.readFileSync(path.join(root, "src/styles/day-editor.css"), "utf8"),
  );
  const rules = new Map();
  css.walkRules((rule) =>
    rules.set(
      rule.selector.replace(/\s+/g, " ").trim(),
      Object.fromEntries(
        rule.nodes
          .filter((n) => n.type === "decl")
          .map((n) => [n.prop, n.value]),
      ),
    ),
  );
  assert.equal(
    rules.get("body .editor #dayLeavePanel .number-input")["font-size"],
    "16px",
  );
  assert.equal(
    rules.get(
      "body .editor :is(#dayForm, #batchForm) .day-action-group[hidden]",
    ).display,
    "none",
  );
  const buttons = rules.get(
    "body .editor :is(#dayForm, #batchForm) .day-action-group .ant-btn",
  );
  assert.equal(buttons["justify-content"], "center");
  assert.deepEqual(Object.keys(buttons), ["justify-content"]);
  const icons = rules.get(
    "body .editor :is(#dayForm, #batchForm) .day-action-group .ant-btn-icon > svg",
  );
  assert.equal(icons.width, "16px");
  assert.equal(icons.height, "16px");
  assert.equal(icons.transform, "translateX(-8px)");
  assert.equal(
    rules.get("body .editor :is(#dayForm, #batchForm) .day-editor-footer")[
      "margin-top"
    ],
    "auto",
  );
  const row = rules.get(
    "body .editor :is(#dayForm, #batchForm) .day-editor-footer .day-action-row",
  );
  assert.equal(row.width, "100%");
  assert.equal(row["align-self"], "stretch");
  assert.equal(
    rules.get("body .editor :is(#dayForm, #batchForm) .day-action-group").width,
    "100%",
  );
}
async function main() {
  borderlessButtons();
  components();
  leaveControl();
  await personal();
  console.log(
    "Sidebar themes in six locales/light/dark, real Ant controls, number synchronization, date component integration, city persistence and failed saves verified without a browser.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
