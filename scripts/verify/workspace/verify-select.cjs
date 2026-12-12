"use strict";
const {
  readWorkspaceCss,
  viteEntryAssets,
} = require("../../lib/vite-entry-css.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

const root = path.resolve(__dirname, "../../..");
function load(file, imports = {}, globals = {}) {
  const module = { exports: {} };
  const source = ts.transpileModule(
    fs.readFileSync(path.join(root, file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  vm.runInNewContext(source, {
    module,
    exports: module.exports,
    Event,
    ...globals,
    require: (name) =>
      imports[name] ?? (name.endsWith(".css") ? {} : require(name)),
  });
  return module.exports;
}
const model = load("src/components/select-model.ts");
const icons = load("src/tabler-icons.tsx");
const selectImports = { "./select-model": model, "../tabler-icons": icons };
const realSelect = load("src/components/Select.tsx", selectImports).default;

function nodes(tree, matcher) {
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, matcher));
  if (!React.isValidElement(tree)) return [];
  return [
    ...(matcher(tree.props) ? [tree.props] : []),
    ...nodes(tree.props.children, matcher),
  ];
}

// Invoke the rendered handlers through rerenders without a browser DOM.
function mount(initial) {
  const slots = [];
  let cursor = 0;
  let props = initial;
  let tree;
  const hooks = {
    useState(initialValue) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initialValue;
      return [slots[index], (value) => (slots[index] = value)];
    },
    useRef(initialValue) {
      const index = cursor++;
      return (slots[index] ??= { current: initialValue });
    },
    useId: () => "select",
    useCallback: (callback) => callback,
    useImperativeHandle(ref, create) {
      if (ref) ref.current = create();
    },
    useLayoutEffect() {},
  };
  const Select = load("src/components/Select.tsx", {
    ...selectImports,
    react: hooks,
    "react-dom": { createPortal: (content) => content },
  }).default;
  function render(changes) {
    props = { ...props, ...changes };
    cursor = 0;
    tree = Select(props);
    tree.props.ref.current = {
      closest: () => null,
      ownerDocument: { body: {} },
    };
  }
  const find = (predicate) => nodes(tree, predicate);
  const trigger = () => find((node) => node.role === "combobox")[0];
  render();
  return {
    render,
    trigger,
    options: () => find((node) => node.role === "option"),
    find,
    key(key, nativeEvent = {}) {
      const event = {
        key,
        nativeEvent,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.propagationStopped = true;
        },
      };
      trigger().onKeyDown(event);
      render();
      return event;
    },
  };
}

const options = [
  { value: 0, label: "Off" },
  { value: 3, label: "3 days", disabled: true },
  { value: 7, label: "7 days" },
];

function verifySingleSelect() {
  const changes = [];
  const settings = mount({
    id: "weather",
    "aria-labelledby": "weatherLabel",
    options,
    defaultValue: 0,
    allowClear: true,
    onChange: (value) => changes.push(value),
  });
  assert.equal(settings.trigger().id, "weather");
  assert.equal(settings.trigger()["aria-labelledby"], "weatherLabel");
  settings.key("ArrowDown");
  let rows = settings.options();
  assert.equal(settings.trigger()["aria-controls"], "weather-listbox");
  assert.equal(rows[0]["aria-selected"], true);
  assert.equal(rows[1]["aria-disabled"], true);
  assert.equal(settings.trigger()["aria-activedescendant"], rows[0].id);
  rows[1].onClick();
  settings.render();
  assert.equal(changes.length, 0);
  settings.key("ArrowDown");
  assert.equal(settings.trigger()["aria-activedescendant"], rows[2].id);
  settings.key("Enter");
  assert.deepEqual(changes, [7]);
  assert.equal(settings.trigger()["aria-expanded"], false);
  settings
    .find((node) => node["aria-label"] === "Clear selection")[0]
    .onClick();
  settings.render();
  assert.deepEqual(changes, [7, undefined]);
  settings.key("ArrowUp");
  rows = settings.options();
  assert.equal(settings.trigger()["aria-activedescendant"], rows[2].id);
  settings.key("Home");
  assert.equal(settings.trigger()["aria-activedescendant"], rows[0].id);
  const escape = settings.key("Escape");
  assert.equal(escape.defaultPrevented, true);
  assert.equal(escape.propagationStopped, true);
  assert.equal(settings.trigger()["aria-expanded"], false);
  settings.key("Enter");
  const tab = settings.key("Tab");
  assert.equal(tab.defaultPrevented, undefined);
  assert.equal(settings.trigger()["aria-expanded"], false);
}

function verifySearchAndMultiple() {
  const changes = [];
  const options = [
    { value: "sz", label: "Shenzhen", detail: "Office" },
    { value: "dg", label: "Dongguan", detail: "East" },
  ];
  const field = mount({
    mode: "multiple",
    showSearch: true,
    defaultValue: ["dg"],
    options,
    allowClear: true,
    emptyContent: "No matches",
    renderOption: ({ detail }) => detail,
    onChange: (value) => changes.push(Array.from(value)),
  });
  function search(value) {
    field.trigger().onChange({ target: { value } });
    field.render();
  }
  search("SHEN");
  const [option] = field.options();
  assert.equal(field.trigger()["aria-autocomplete"], "list");
  assert.equal(field.options().length, 1);
  assert.equal(
    field.find((node) => node.role === "listbox")[0]["aria-multiselectable"],
    true,
  );
  assert.equal(option.children[0].props.children, "Office");
  assert.equal(changes.length, 0);
  field.key("Enter", { isComposing: true });
  assert.equal(changes.length, 0);
  field.key("Enter");
  assert.deepEqual(changes, [["dg", "sz"]]);
  assert.equal(field.trigger().value, "");
  assert.equal(field.trigger()["aria-expanded"], true);
  field.find((node) => node["aria-label"] === "Remove Shenzhen")[0].onClick();
  field.render();
  assert.deepEqual(changes.at(-1), ["dg"]);
  search("Nanjing");
  assert.equal(field.options().length, 0);
  assert.equal(
    field.find((node) => node.role === "status")[0].children,
    "No matches",
  );
  field.key("Enter");
  assert.equal(changes.length, 2);
  field.key("Escape");
  field.key("Backspace");
  assert.deepEqual(changes.at(-1), []);
  field.render({ disabled: true });
  field.trigger().onClick();
  field.render();
  assert.equal(field.trigger().disabled, true);
  assert.equal(field.trigger()["aria-expanded"], false);
}

function verifyControlledSelect() {
  const changes = [];
  const field = mount({
    options,
    value: 0,
    onChange: (value) => changes.push(value),
  });
  field.key("ArrowDown");
  field.options()[2].onClick();
  field.render();
  assert.deepEqual(changes, [7]);
  field.key("Enter");
  assert.equal(field.options()[0]["aria-selected"], true);
  field.render({ value: 7 });
  assert.equal(field.options()[2]["aria-selected"], true);
}

function verifyCityAdapter() {
  let city;
  let writes = 0;
  let closes = 0;
  const input = new EventTarget();
  input.value = "旧城市";
  input.addEventListener("input", (event) => {
    assert.equal(event.bubbles, true);
    writes++;
  });
  const { mountCityField } = load(
    "src/workspace/CityField.tsx",
    {
      "../components/Select": { default: realSelect },
      "../mount-view": {
        mountView: () => ({ render: (element) => (city = element.props) }),
      },
    },
    { WorkTimeApp: { i18n: { t: (key) => key } } },
  );
  const controller = mountCityField({}, input);
  controller.sync([{ value: "深圳", label: "深圳", detail: "气象站" }]);
  assert.equal(city.value, "旧城市");
  const markup = renderToStaticMarkup(React.createElement(realSelect, city));
  assert.match(markup, /<button[^>]*id="workCityTrigger"[^>]*role="combobox"/);
  assert.doesNotMatch(markup, /<input\b/);
  assert.equal(
    city.renderOption(city.options[0]).props.children[1].props.children,
    "气象站",
  );
  city.ref.current = { close: () => closes++ };
  controller.close();
  assert.equal(closes, 1);
  assert.equal(writes, 0);
  city.onChange("深圳");
  assert.equal(input.value, "深圳");
  assert.equal(writes, 1);
  assert.equal(city.value, "深圳");
}

function verifyArtifacts() {
  const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
  const manifest = JSON.parse(read("_site/workspace/.vite/manifest.json"));
  const workspace = viteEntryAssets(manifest, "src/workspace-entry.ts");
  const settings = viteEntryAssets(manifest, "src/workspace/SettingsPane.tsx");
  const site = (file) => read("_site/workspace/" + file);
  const hasSettings = (source) =>
    [
      "languageTrigger",
      "weatherDays",
      "workCityTrigger",
      "appInstallButton",
      "autoBackupFolderChoose",
    ].every((marker) => source.includes(marker));
  const siteSettings = settings.modules.map(site).join("\n");
  assert.ok(hasSettings(siteSettings));
  assert.ok(siteSettings.includes("hw-combobox-popup"));
  assert.ok(!hasSettings(workspace.modules.map(site).join("\n")));
  assert.ok(!siteSettings.includes("settings-offline-applications"));
  const chunks = "assets/js/ui/file-chunks";
  const localChunk = fs
    .readdirSync(path.join(root, chunks))
    .find(
      (file) => file.endsWith(".js") && hasSettings(read(chunks + "/" + file)),
    );
  assert.ok(localChunk, "Settings should be bundled for direct local use");
  assert.ok(
    !read(chunks + "/" + localChunk).includes("settings-offline-applications"),
  );
  assert.equal(
    read(chunks + "/" + localChunk),
    read("_site/" + chunks + "/" + localChunk),
  );
  const localStyle = "assets/js/ui/workspace-file.min.css";
  assert.equal(read(localStyle), read("_site/" + localStyle));
  assert.ok(
    !readWorkspaceCss(path.join(root, "_site/workspace")).includes(
      ".hw-combobox-popup",
    ),
  );
  assert(!read(localStyle).includes(".hw-combobox-popup"));
  const selectStyle = chunks + "/select.css";
  assert.equal(read(selectStyle), read("_site/" + selectStyle));
  for (const css of [read(selectStyle), settings.styles.map(site).join("\n")])
    assert(css.includes(".hw-combobox-popup"));
  const settingsStyle = "assets/css/settings-pane.css";
  const settingsCss = read(settingsStyle);
  assert.equal(settingsCss, read("_site/" + settingsStyle));
  for (const selector of [".settings-field-row", ".auto-backup-settings"])
    assert(
      settingsCss.includes(selector),
      settingsStyle + " missing " + selector,
    );
  assert.match(
    settingsCss,
    /@container settings-content\s*\(max-width:\s*267px\)/,
  );
  console.log("Published and local settings bundles verified.");
}

const viewport = { left: 0, top: 0, width: 320, height: 480 };
const lower = model.placeSelectPopup(
  { left: 100, top: 40, bottom: 76, width: 136 },
  viewport,
  128,
);
assert.equal(lower.opensAbove, false);
assert.equal(lower.top, 80);
assert.equal(lower.width, 136);
const wider = model.placeSelectPopup(
  { left: 190, top: 40, bottom: 66, width: 96 },
  viewport,
  128,
  184,
);
assert.equal(wider.width, 184);
assert.equal(wider.left + wider.width, 286);
const widerLimited = model.placeSelectPopup(
  { left: 95, top: 40, bottom: 66, width: 72 },
  { ...viewport, width: 176 },
  128,
  184,
);
assert.equal(widerLimited.width, 160);
assert.equal(widerLimited.left, 8);
const upper = model.placeSelectPopup(
  { left: 200, top: 340, bottom: 376, width: 140 },
  viewport,
  260,
);
assert.equal(upper.opensAbove, true);
assert.equal(upper.top, 336);
assert.equal(upper.left, 172);
assert.equal(upper.maxHeight, 256);
const limited = model.placeSelectPopup(
  { left: 18, top: 60, bottom: 96, width: 360 },
  { left: 10, top: 20, width: 190, height: 140 },
  256,
);
assert.equal(limited.width, 174);
assert.equal(limited.maxHeight, 52);
assert.match(
  renderToStaticMarkup(
    React.createElement(realSelect, {
      "aria-label": "Weather",
      options,
      value: 0,
    }),
  ),
  /role="combobox".*aria-label="Weather".*>Off</,
);
verifySingleSelect();
verifySearchAndMultiple();
verifyControlledSelect();
verifyCityAdapter();
console.log("Select interactions, popup geometry, and city adapter verified.");
if (process.argv.includes("--site")) verifyArtifacts();
