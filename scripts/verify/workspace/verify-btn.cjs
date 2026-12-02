"use strict";
// Real Ant SSR, component event/lifecycle execution and deterministic timers. No browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function loader(overrides = {}, globals = {}) {
  const cache = new Map();
  function load(file) {
    const full = path.resolve(root, file);
    if (cache.has(full)) return cache.get(full).exports;
    const entry = { exports: {} };
    cache.set(full, entry);
    const compiled = ts.transpileModule(fs.readFileSync(full, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    vm.runInNewContext(
      compiled,
      {
        module: entry,
        exports: entry.exports,
        console,
        setTimeout,
        clearTimeout,
        ...globals,
        require(name) {
          if (name in overrides) return overrides[name];
          if (name.endsWith(".css")) return {};
          if (name.startsWith(".")) {
            const base = path.resolve(path.dirname(full), name);
            return load(
              [base, base + ".ts", base + ".tsx"].find((candidate) =>
                fs.existsSync(candidate),
              ),
            );
          }
          return require(name.replace(/^antd\/es\//, "antd/lib/"));
        },
      },
      { filename: full },
    );
    return entry.exports;
  }
  return load;
}
function clock() {
  let time = 0,
    next = 0;
  const timers = new Map();
  return {
    set(run, delay) {
      const id = ++next;
      timers.set(id, { run, at: time + delay });
      return id;
    },
    clear(id) {
      timers.delete(id);
    },
    advance(ms) {
      const target = time + ms;
      while (true) {
        const due = [...timers]
          .filter(([, item]) => item.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        time = due[1].at;
        due[1].run();
      }
      time = target;
    },
    get count() {
      return timers.size;
    },
  };
}
function event(extra = {}) {
  return {
    defaultPrevented: false,
    button: 0,
    clientX: 10,
    clientY: 10,
    pointerId: 1,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.stopped = true;
    },
    ...extra,
  };
}
function walk(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node))
    return node.map((child) => walk(child, predicate)).find(Boolean) ?? null;
  if (predicate(node)) return node;
  return walk(node.props?.children, predicate);
}
function harness(initial, component = "button", initiallyHidden = false) {
  let props = initial,
    cursor = 0,
    dirty = false,
    layoutHidden = initiallyHidden,
    tree;
  const slots = [],
    effects = [],
    nodes = new Map(),
    resizeObservers = new Set();
  const timers = clock();
  const window = new EventTarget();
  const document = new EventTarget();
  document.hidden = false;
  const config = { wave: {}, button: {}, direction: "ltr" };
  const token = {
    motion: true,
    borderRadius: 8,
    controlHeightSM: 24,
    controlHeight: 32,
    controlHeightLG: 40,
    fontWeightStrong: 600,
  };
  const FakeButton = () => null;
  const FakeConfirm = () => null;
  const FakeDropdown = () => null;
  const FakeTooltip = () => null;
  const FakeProvider = Object.assign(() => null, {
    useConfig: () => ({ componentDisabled: false, componentSize: "middle" }),
  });
  const ConfigContext = React.createContext(config);
  const hooks = {
    ...React,
    useContext(context) {
      return context === ConfigContext ? config : context._currentValue;
    },
    useRef(value) {
      return (slots[cursor++] ??= { current: value });
    },
    useState(value) {
      const index = cursor++;
      slots[index] ??= { value: typeof value === "function" ? value() : value };
      return [
        slots[index].value,
        (next) => {
          const result =
            typeof next === "function" ? next(slots[index].value) : next;
          if (!Object.is(result, slots[index].value)) {
            slots[index].value = result;
            dirty = true;
          }
        },
      ];
    },
    useLayoutEffect(run, deps) {
      const index = cursor++;
      const before = slots[index];
      if (
        !before ||
        deps.some((value, i) => !Object.is(value, before.deps[i]))
      ) {
        effects.push(() => {
          before?.cleanup?.();
          slots[index] = { deps, cleanup: run(), run };
        });
      }
    },
    useSyncExternalStore(subscribe, snapshot) {
      cursor++;
      return snapshot();
    },
  };
  const module = loader(
    {
      react: hooks,
      "antd/es/button": { default: FakeButton },
      "antd/es/config-provider": { default: FakeProvider, ConfigContext },
      "antd/es/theme": { default: { useToken: () => ({ token }) } },
      "antd/es/popconfirm": { default: FakeConfirm },
      "antd/es/dropdown": { default: FakeDropdown },
      "antd/es/tooltip": { default: FakeTooltip },
      ...(component === "button"
        ? { "./BtnGroup": { BtnGroup: () => null, BtnSplit: () => null } }
        : { "./Btn": { default: FakeButton } }),
    },
    {
      window,
      document,
      setTimeout: timers.set,
      clearTimeout: timers.clear,
      requestAnimationFrame: (run) => timers.set(run, 16),
      cancelAnimationFrame: timers.clear,
      ResizeObserver: class {
        constructor(callback) {
          this.callback = callback;
        }
        observe() {
          resizeObservers.add(this.callback);
        }
        disconnect() {
          resizeObservers.delete(this.callback);
        }
      },
    },
  )(
    component === "button"
      ? "src/components/Btn.tsx"
      : "src/components/BtnGroup.tsx",
  );
  const Component = component === "button" ? module.default : module.BtnSplit;
  function bind(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(bind);
    const p = node.props;
    if (!p) return;
    if (p.ref) {
      const key =
        p["data-btn-side"] ??
        (node.type === FakeButton
          ? "button"
          : node.type === "input"
            ? "input"
            : p.className);
      if (!nodes.has(key)) {
        const host = new EventTarget();
        const attributes = new Map();
        const width = { left: 30, right: 50 }[key] ?? 100;
        Object.assign(host, {
          value: "",
          files: [],
          focused: false,
          focus() {
            this.focused = true;
          },
          getClientRects: () => (layoutHidden ? [] : [{}]),
          getBoundingClientRect: () => ({
            left: 0,
            top: 0,
            right: 100,
            bottom: 40,
            width: layoutHidden ? 0 : width,
          }),
          setPointerCapture() {},
          setAttribute: (name, value) => attributes.set(name, value),
          getAttribute: (name) => attributes.get(name) ?? null,
          contains(target) {
            return target === this;
          },
          querySelector() {
            return nodes.get("button");
          },
          click() {
            if (key === "button")
              api.button().props.onClick(event({ currentTarget: host }));
            else host.clicked = true;
          },
        });
        nodes.set(key, host);
      }
      if (typeof p.ref === "function") p.ref(nodes.get(key));
      else p.ref.current = nodes.get(key);
    }
    bind(p.children);
  }
  const api = {
    config,
    token,
    nodes,
    timers,
    window,
    document,
    render(next = props) {
      props = next;
      for (let i = 0; i < 12; i++) {
        cursor = 0;
        dirty = false;
        tree = Component(props);
        bind(tree);
        effects.splice(0).forEach((run) => run());
        if (!dirty) return tree;
      }
      throw Error("Component did not settle");
    },
    button: () => walk(tree, (node) => node.type === FakeButton),
    confirm: () => walk(tree, (node) => node.type === FakeConfirm),
    dropdown: () => walk(tree, (node) => node.type === FakeDropdown),
    input: () => walk(tree, (node) => node.type === "input"),
    tree: () => tree,
    resizeLayout(hidden) {
      layoutHidden = hidden;
      resizeObservers.forEach((measure) => measure());
      api.render();
    },
    async settle() {
      for (let i = 0; i < 8; i++) await Promise.resolve();
      api.render();
    },
    cleanup() {
      slots.forEach((slot) => slot?.cleanup?.());
    },
    replayEffects() {
      slots.forEach((slot) => {
        if (slot?.run) {
          slot.cleanup?.();
          slot.cleanup = slot.run();
        }
      });
    },
  };
  if (component !== "button")
    nodes.set("button", {
      focus() {
        this.focused = true;
      },
    });
  api.render();
  return api;
}

async function verify() {
  const load = loader();
  const Btn = load("src/components/Btn.tsx").default;
  const ConfigProvider = require("antd/lib/config-provider").default;
  const theme = require("antd/lib/theme").default;
  const render = (props, config = {}) =>
    renderToStaticMarkup(
      React.createElement(
        ConfigProvider,
        config,
        React.createElement(Btn, props),
      ),
    );
  const { WorkspaceReturnButton } = load(
    "src/workspace/WorkspaceReturnButton.tsx",
  );
  const { WorkspaceToolbarIconButton } = load(
    "src/workspace/WorkspaceToolbarIconButton.tsx",
  );
  const { HorizontalRuleIcon } = load("src/tabler-icons.tsx");
  const returnButton = renderToStaticMarkup(
    React.createElement(WorkspaceReturnButton, {
      id: "readerExit",
      label: "Return",
      onClick() {},
    }),
  );
  const minimizeButton = renderToStaticMarkup(
    React.createElement(WorkspaceToolbarIconButton, {
      id: "readerMinimize",
      label: "Minimize",
      icon: React.createElement(HorizontalRuleIcon),
      disabled: true,
      onClick() {},
    }),
  );
  for (const markup of [returnButton, minimizeButton]) {
    assert.match(markup, /data-btn-component=""/);
    assert.match(markup, /workspace-toolbar-icon-button/);
    assert.match(markup, /--btn-icon-size:1\.75rem/);
  }
  assert.match(returnButton, /href="#icon-calendar-repeat"/);
  assert.match(minimizeButton, /aria-label="Minimize"/);
  assert.match(minimizeButton, /disabled=""/);
  assert.match(minimizeButton, /href="#icon-horizontal-rule"/);
  for (const variant of [
    "bold",
    "solid",
    "filled",
    "outlined",
    "dashed",
    "text",
    "link",
  ]) {
    assert.match(
      render({ variant, children: "保存" }),
      new RegExp(`ant-btn-variant-${variant === "bold" ? "solid" : variant}`),
    );
  }
  for (const [size, cls] of [
    ["small", "sm"],
    ["middle", ""],
    ["large", "lg"],
  ]) {
    const html = render(
      { children: "运行" },
      { componentSize: size, componentDisabled: true },
    );
    assert.match(html, /disabled=""/);
    if (cls) assert.ok(html.includes(`ant-btn-${cls}`));
  }
  const markup = render(
    {
      icon: React.createElement("i", null, "icon"),
      suffix: "suffix",
      description: "description",
      badge: 7,
      children: "label",
      radius: 12,
      width: 180,
      pressed: true,
      loading: false,
    },
    {
      prefixCls: "custom",
      direction: "rtl",
      theme: { algorithm: theme.darkAlgorithm },
      button: {
        loadingIcon: React.createElement("b", null, "custom-spinner"),
        classNames: { icon: "custom-icon" },
      },
    },
  );
  assert.match(markup, /custom-btn/);
  assert.match(markup, /custom-icon/);
  assert.match(markup, /aria-pressed="true"/);
  assert.match(markup, /border-radius:12px/);
  for (const slot of ["leading", "label", "description", "trailing", "badge"])
    assert.ok(markup.includes(`hw-btn-${slot}`));
  assert.match(render({ children: "保存" }), /保 存/);
  assert.doesNotMatch(
    render({ children: "保存" }, { button: { autoInsertSpace: false } }),
    /保 存/,
  );
  assert.match(
    render({ loading: true }, { button: { loadingIcon: "custom-spinner" } }),
    /custom-spinner/,
  );
  assert.match(
    render({ href: "/target", children: "跳转", disabled: true }),
    /aria-disabled="true"/,
  );
  assert.doesNotMatch(
    render({ href: "/target", disabled: true }),
    /href="\/target"/,
  );
  assert.match(
    render({ htmlType: "submit", children: "提交" }),
    /type="submit"/,
  );
  const group = renderToStaticMarkup(
    React.createElement(
      Btn.Group,
      { radius: 9, equal: true, disabled: true },
      React.createElement(Btn, { children: "A" }),
      React.createElement(Btn, { children: "B", disabled: false }),
    ),
  );
  assert.match(group, /--btn-group-radius:9px/);
  assert.equal((group.match(/disabled=""/g) ?? []).length, 1);
  const split = renderToStaticMarkup(
    React.createElement(Btn.Split, {
      main: { children: "导入" },
      left: { children: "左" },
      right: { children: "右" },
      rightVisible: false,
    }),
  );
  assert.match(
    split,
    /data-btn-side="right" data-btn-visible="false" inert="" aria-hidden="true"/,
  );

  let actions = 0,
    resolveAction;
  const h = harness({
    children: "save",
    autoLoading: true,
    onAction: () => {
      actions++;
      return new Promise((resolve) => {
        resolveAction = resolve;
      });
    },
  });
  h.button().props.onClick(event());
  h.button().props.onClick(event());
  assert.equal(
    actions,
    1,
    "Immediate repeated clicks are locked before a React render",
  );
  h.render();
  assert.equal(h.button().props["aria-busy"], true);
  resolveAction();
  await h.settle();
  assert.equal(h.button().props["aria-busy"], undefined);
  h.render({ disabled: true, onAction: () => actions++ });
  h.button().props.onClick(event());
  assert.equal(actions, 1);
  h.render({ onClick: (e) => e.preventDefault(), onAction: () => actions++ });
  h.button().props.onClick(event());
  assert.equal(actions, 1);
  h.render({ onAction: () => actions++ });
  h.replayEffects();
  h.button().props.onClick(event());
  await h.settle();
  assert.equal(actions, 2, "Effect replay recreates usable action controllers");
  h.cleanup();

  const errors = [];
  const c = harness({
    confirm: { title: "Confirm" },
    onAction: async () => {
      throw Error("retry");
    },
    onActionError: (error) => errors.push(error.message),
  });
  c.button().props.onClick(event());
  c.render();
  assert.equal(c.confirm().props.open, true);
  c.confirm().props.onConfirm();
  c.confirm().props.onOpenChange(false);
  await c.settle();
  assert.deepEqual(errors, ["retry"]);
  assert.equal(
    c.confirm().props.open,
    true,
    "Rejected confirmations remain retryable",
  );
  c.render({ confirm: { title: "Confirm" }, onAction: () => actions++ });
  c.confirm().props.onConfirm();
  await c.settle();
  assert.equal(c.confirm().props.open, false);
  c.cleanup();

  const changes = [];
  const t = harness({
    defaultPressed: false,
    onPressedChange: (next) => changes.push(next),
  });
  t.button().props.onClick(event());
  await t.settle();
  assert.equal(t.button().props["aria-pressed"], true);
  t.render({ pressed: false, onPressedChange: (next) => changes.push(next) });
  t.button().props.onClick(event());
  await t.settle();
  assert.equal(t.button().props["aria-pressed"], false);
  assert.deepEqual(changes, [true, true]);
  t.cleanup();

  let held = 0,
    short = 0;
  const holdProps = {
    onAction: () => short++,
    longPress: { onAction: () => held++, cancelShortAfterFeedback: true },
  };
  const p = harness(holdProps);
  const pointer = () => event({ currentTarget: p.nodes.get("button") });
  p.button().props.onPointerDown(pointer());
  p.timers.advance(199);
  p.button().props.onPointerUp(pointer());
  p.button().props.onClick(pointer());
  await p.settle();
  assert.equal(short, 1);
  p.button().props.onPointerDown(pointer());
  p.timers.advance(210);
  p.button().props.onPointerUp(pointer());
  p.button().props.onClick(pointer());
  await p.settle();
  assert.equal(short, 1, "Feedback cancellation suppresses short action");
  p.button().props.onPointerDown(pointer());
  p.timers.advance(2000);
  p.button().props.onPointerUp(pointer());
  p.button().props.onClick(pointer());
  await p.settle();
  assert.equal(held, 1);
  assert.equal(short, 1);
  p.button().props.onKeyDown(
    event({ key: " ", currentTarget: p.nodes.get("button") }),
  );
  p.timers.advance(2000);
  p.button().props.onKeyUp(
    event({ key: " ", currentTarget: p.nodes.get("button") }),
  );
  await p.settle();
  assert.equal(held, 2);
  p.button().props.onPointerDown(pointer());
  p.window.dispatchEvent(new Event("blur"));
  p.timers.advance(2100);
  assert.equal(held, 2);
  p.button().props.onPointerDown(pointer());
  p.cleanup();
  assert.equal(p.timers.count, 0);

  const files = [];
  const f = harness({
    autoLoading: true,
    file: {
      accept: ".csv",
      onFiles: async (selected) => files.push(selected[0].name),
    },
  });
  for (let i = 0; i < 2; i++) {
    f.button().props.onClick(event());
    assert.equal(f.nodes.get("input").clicked, true);
    f.input().props.onChange({
      currentTarget: { files: [{ name: "same.csv" }], value: "same.csv" },
    });
    await f.settle();
  }
  assert.deepEqual(files, ["same.csv", "same.csv"]);
  f.button().props.onClick(event());
  f.nodes.get("input").dispatchEvent(new Event("cancel"));
  await f.settle();
  assert.equal(f.button().props["aria-busy"], undefined);
  f.cleanup();

  const d = harness({ menu: { menu: { items: [] } } });
  d.dropdown().props.onOpenChange(true, { source: "trigger" });
  d.render();
  assert.equal(d.dropdown().props.open, true);
  d.render({ disabled: true, menu: { menu: { items: [] } } });
  assert.equal(d.dropdown().props.open, false);
  d.cleanup();

  const l = harness({ loading: { delay: 250 }, onAction: () => actions++ });
  assert.equal(l.button().props.loading, false);
  l.timers.advance(250);
  l.render();
  assert.ok(l.button().props.loading);
  l.cleanup();
  const wave = harness({ wave: "ant", press: true });
  wave.config.wave = { disabled: true, showEffect: () => {} };
  wave.render();
  assert.equal(wave.tree().props.wave.disabled, true);
  assert.equal(wave.tree().props.wave.showEffect, undefined);
  wave.token.motion = false;
  wave.render();
  assert.equal(wave.button().props["data-btn-press"], undefined);
  wave.cleanup();
  const reduced = harness({ press: true });
  reduced.window.matchMedia = () => ({ matches: true });
  reduced.render();
  assert.equal(reduced.tree().props.wave.disabled, undefined);
  assert.equal(reduced.button().props["data-btn-press"], true);
  reduced.cleanup();

  const splitProps = {
    main: { children: "main" },
    left: { children: "left" },
    right: { children: "right" },
  };
  const splitRoot = (instance) =>
    walk(instance.tree(), (node) => node.props?.className === "hw-btn-split");
  const s = harness(splitProps, "split");
  assert.equal(
    splitRoot(s).props.style["--btn-available"],
    "calc(100% - 80px)",
  );
  assert.equal(splitRoot(s).props.style["--btn-offset"], "-10px");
  s.resizeLayout(true);
  assert.equal(splitRoot(s).props.style["--btn-offset"], "-10px");
  s.resizeLayout(false);
  assert.equal(splitRoot(s).props.style["--btn-offset"], "-10px");
  walk(
    s.tree(),
    (node) => node.props?.["data-btn-side"] === "right",
  ).props.onFocusCapture();
  // Inert may blur the button before layout effects run.
  s.document.activeElement = null;
  s.render({
    main: { children: "main" },
    left: { children: "left" },
    right: { children: "right" },
    rightVisible: false,
  });
  assert.equal(
    splitRoot(s).props.style["--btn-available"],
    "calc(100% - 30px)",
  );
  assert.equal(s.nodes.get("button").focused, true);
  s.config.direction = "rtl";
  s.render();
  assert.equal(splitRoot(s).props.style["--btn-offset"], "-15px");
  s.cleanup();
  assert.equal(s.timers.count, 0);

  const hidden = harness(splitProps, "split", true);
  const hiddenRoot = hidden.nodes.get("hw-btn-split");
  hidden.timers.advance(16);
  assert.equal(hiddenRoot.getAttribute("data-btn-ready"), null);
  hidden.resizeLayout(false);
  assert.equal(splitRoot(hidden).props.style["--btn-offset"], "-10px");
  assert.equal(hiddenRoot.getAttribute("data-btn-ready"), null);
  hidden.timers.advance(16);
  assert.equal(hiddenRoot.getAttribute("data-btn-ready"), "true");
  hidden.cleanup();

  let unmounts = 0;
  const rendered = [];
  const hostElement = {};
  const native = loader({
    "../mount-view": {
      mountView: () => ({
        render: (node) => rendered.push(node),
        dispose: () => unmounts++,
      }),
    },
  })("src/components/mount-btn.tsx");
  const control = native.mountBtn(
    { querySelector: () => hostElement },
    { children: "one", disabled: true },
  );
  control.update({ children: "two" });
  assert.equal(rendered.at(-1).props.children, "two");
  assert.equal(rendered.at(-1).props.disabled, true);
  assert.equal(control.getElement(), hostElement);
  control.destroy();
  control.destroy();
  control.update({ children: "ignored" });
  assert.equal(unmounts, 1);
  assert.equal(control.getElement(), null);
  assert.equal(rendered.length, 2);

  const configPath = path.join(root, "tsconfig.json");
  const parsed = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, ts.sys.readFile).config,
    ts.sys,
    root,
  );
  const program = ts.createProgram(
    [
      ...parsed.fileNames,
      path.join(root, "scripts/verify/fixtures/btn-types.tsx"),
    ],
    parsed.options,
  );
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(
    diagnostics.length,
    0,
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: () => root,
      getCanonicalFileName: (file) => file,
      getNewLine: () => "\n",
    }),
  );

  const css = require("postcss").parse(read("src/components/btn.css"));
  let reducedRule = false;
  css.walkAtRules("media", (rule) => {
    if (rule.params.includes("prefers-reduced-motion")) reducedRule = true;
  });
  assert.equal(reducedRule, false);
  css.walkDecls("transition", (decl) =>
    assert.doesNotMatch(
      decl.value,
      /\b(width|height|padding|margin|all)\b/,
      "Motion must not animate layout dimensions",
    ),
  );
  const bundle = require("esbuild").buildSync({
    entryPoints: [path.join(root, "src/components/Btn.examples.tsx")],
    bundle: true,
    write: false,
    platform: "browser",
    format: "esm",
    loader: { ".css": "empty" },
    metafile: true,
    logLevel: "silent",
  });
  assert.ok(bundle.outputFiles[0].contents.length > 0);
  assert.ok(
    Object.keys(bundle.metafile.inputs).some((file) =>
      file.endsWith("BtnGroup.tsx"),
    ),
  );
  const migrated = new Set([
    "dom.ts",
    "workspace/WorkspaceMenubar.tsx",
    "workspace/SummarySidebar.tsx",
    "workspace/WorkspaceDialogs.tsx",
    "imports/ImportRecords.tsx",
    "imports/ImportConfirmations.tsx",
    "agenda/AgendaLists.tsx",
  ]);
  for (const file of migrated)
    assert.match(
      read("src/" + file),
      /from ["'][^"']*(?:\/Btn|\/mount-btn)["']/,
    );
  for (const file of [
    "workspace/DayActions.tsx",
    "workspace/DayEditor.tsx",
    "workspace/SettingsPane.tsx",
    "workspace/BatchEditor.tsx",
    "overtime/Application.tsx",
  ]) {
    assert.match(
      read("src/" + file),
      /from "antd\/es\/button"/,
      "Existing right-hand views retain their original button implementation",
    );
  }
  for (const file of [
    "src/workspace/WorkspaceMenubar.tsx",
    "src/workspace/SummarySidebar.tsx",
    "src/imports/ImportRecords.tsx",
  ]) {
    assert.doesNotMatch(read(file), /import Button from "antd\/es\/button"/);
    assert.match(read(file), /<Btn\b/);
  }
  for (const file of [
    "src/workspace/YearCalendar.tsx",
    "src/agenda/Timetable.tsx",
  ]) {
    assert.match(read(file), /<button\b/);
    assert.doesNotMatch(read(file), /components\/Btn/);
  }
  assert.match(read("src/workspace/SummarySidebar.tsx"), /<Btn\.Split/);
  assert.doesNotMatch(
    read("src/workspace/SummarySidebar.tsx"),
    /oa-hold-icon|SpaceCompactRef/,
  );
  assert.doesNotMatch(
    read("src/styles/summary-sidebar.css"),
    /oa-action-label|is-return > #importOASite/,
  );
  assert.doesNotMatch(
    read("assets/js/controllers/secondary.js"),
    /createHoldAction/,
  );
  const ordinary = render({ children: "Ordinary" });
  assert.doesNotMatch(
    ordinary,
    /hw-btn-host/,
    "Ordinary controls keep the actual button as their layout node",
  );
  let keyboardActions = 0;
  const keyboard = harness({ onAction: () => keyboardActions++ });
  for (const key of ["Enter", " "]) {
    const down = event({ key });
    keyboard.button().props.onKeyDown(down);
    assert.equal(
      down.defaultPrevented,
      false,
      "Ordinary buttons retain native keyboard activation",
    );
    keyboard.button().props.onClick(event({ detail: 0 }));
    await keyboard.settle();
  }
  assert.equal(keyboardActions, 2);
  keyboard.cleanup();
  const overlay = render({
    children: "Keep label",
    loading: true,
    loadingPlacement: "overlay",
  });
  assert.match(overlay, /data-btn-loading-overlay="true"/);
  assert.match(overlay, /Keep label/);
  assert.doesNotMatch(
    overlay,
    /class="hw-btn-leading/,
    "Overlay loading does not allocate a new icon column",
  );
  const Menubar = loader(
    {
      "../ApplicationTheme": { useLanguage() {} },
      "./ToolbarSegmented": { default: () => null },
    },
    {
      document: { getElementById: () => null },
      WorkTimeApp: {
        i18n: { t: (key) => key },
        isDevelopmentEnabled: () => false,
        ui: {},
      },
    },
  )("src/workspace/WorkspaceMenubar.tsx").default;
  const toolbar = renderToStaticMarkup(React.createElement(Menubar));
  const title = toolbar.match(
    /<button\b[^>]*id="monthTitle"[\s\S]*?<\/button>/,
  )?.[0];
  assert.ok(title);
  assert.match(title, />\s*<span id="monthTitleYear"/);
  assert.match(title, /month-title-divider/);
  assert.match(title, /id="monthTitleMonth"/);
  assert.doesNotMatch(
    title,
    /hw-btn-content|hw-btn-copy|hw-btn-label/,
    "Date slots must remain direct children for numeric rendering and year/month travel",
  );
  assert.match(
    toolbar,
    /--btn-icon-size:20px/,
    "Toolbar icons retain one explicit 20px size",
  );
  verifyNativeBridge();
  verifyControllerClicks();
  await require("./verify-weekday-controls.cjs")();
  if (process.argv.includes("--published")) {
    const manifest = JSON.parse(read("_site/workspace/.vite/manifest.json"));
    const assets = Object.values(manifest);
    const js = assets
      .filter((asset) => asset.file.endsWith(".js"))
      .map((asset) => read("_site/workspace/" + asset.file))
      .join("\n");
    const css =
      read("_site/assets/css/site.css") +
      assets
        .filter((asset) => asset.file.endsWith(".css"))
        .map((asset) => read("_site/workspace/" + asset.file))
        .join("\n");
    assert.match(js, /data-btn-component/);
    assert.match(js, /site-inset-wave-dot/);
    assert.match(js, /btn-cancel-hold/);
    assert.match(css, /\.site-inset-wave[^{]*\{[^}]*pointer-events\s*:\s*none/);
  }
  console.log(
    "Btn: display/date slots, icon sizes, clicks after React rerenders, keyboard activation, disabled/loading recovery, confirmations, toggle, files, holds, split focus, mounts and isolated bundle passed (no browser).",
  );
}
function verifyNativeBridge() {
  let mounts = 0,
    destroys = 0;
  class Element {
    constructor(tag = "div") {
      this.localName = tag;
      this.nodeType = 1;
      this.childNodes = [];
      this.attrs = new Map();
      this.style = { length: 0 };
      this.classList = {
        contains: (name) => (this.className || "").split(" ").includes(name),
      };
    }
    get attributes() {
      return [...this.attrs].map(([name, value]) => ({ name, value }));
    }
    get type() {
      return this.attrs.get("type") || "button";
    }
    setAttribute(name, value) {
      this.attrs.set(name, String(value));
      if (name === "class") this.className = value;
    }
    append(node) {
      node.remove?.();
      this.childNodes.push(node);
      node.parentElement = this;
    }
    remove() {
      if (!this.parentElement) return;
      const parent = this.parentElement;
      parent.childNodes.splice(parent.childNodes.indexOf(this), 1);
      this.parentElement = null;
    }
    replaceWith(node) {
      const parent = this.parentElement;
      node.remove();
      const index = parent.childNodes.indexOf(this);
      parent.childNodes[index] = node;
      node.parentElement = parent;
      this.parentElement = null;
    }
    contains(node) {
      return (
        node === this || this.childNodes.some((child) => child.contains?.(node))
      );
    }
    querySelectorAll() {
      return this.childNodes.flatMap((child) => [
        ...(child.localName === "button" && child.classList.contains("command")
          ? [child]
          : []),
        ...(child.querySelectorAll?.() ?? []),
      ]);
    }
  }
  const controls = [];
  const bridge = loader(
    {
      "./components/mount-btn": {
        mountBtn(host, initial) {
          mounts++;
          const button = new Element("button");
          button.className = "hw-btn command";
          host.append(button);
          let props = initial;
          controls.push({
            get props() {
              return props;
            },
          });
          return {
            getElement: () => button,
            update: (next) => {
              props = { ...props, ...next };
            },
            destroy: () => {
              destroys++;
              button.remove();
            },
          };
        },
      },
    },
    { document: { createElement: (tag) => new Element(tag) } },
  )("src/dom.ts");
  const root = new Element();
  const old = new Element("button");
  old.setAttribute("class", "command");
  old.setAttribute("id", "same-id");
  old.setAttribute("data-action", "save");
  old.setAttribute("aria-label", "Save");
  old.childNodes.push({ nodeType: 3, textContent: "Save" });
  root.append(old);
  const lifetime = new AbortController();
  bridge.upgradeButtons(root, ".command", { wave: "ant" }, lifetime.signal);
  assert.equal(mounts, 1);
  assert.equal(controls[0].props.id, "same-id");
  assert.equal(controls[0].props["data-action"], "save");
  assert.equal(controls[0].props["aria-label"], "Save");
  assert.equal(controls[0].props.wave, "ant");
  assert.equal(controls[0].props.children[0], "Save");
  bridge.upgradeButtons(root, ".command", {}, lifetime.signal);
  assert.equal(mounts, 1, "Stable commands keep their mount");
  const button = root.querySelectorAll()[0];
  bridge.updateButton(button, { children: "Updated" });
  assert.equal(controls[0].props.children, "Updated");
  button.parentElement.remove();
  bridge.upgradeButtons(root, ".command", {}, lifetime.signal);
  assert.equal(destroys, 1, "Removed commands are unmounted on reconciliation");
  const direct = bridge.createButton(
    root,
    { children: "Direct" },
    lifetime.signal,
  );
  assert.ok(direct);
  lifetime.abort();
  assert.equal(destroys, 2);
  bridge.destroyButton(direct);
  assert.equal(destroys, 2, "Destruction is idempotent");
}
function verifyControllerClicks() {
  const app = { ui: {} };
  vm.runInNewContext(read("assets/js/ui/elements.js"), { WorkTimeApp: app });
  class Button extends EventTarget {
    constructor() {
      super();
      this.attrs = { "data-btn-component": "" };
      this.disabled = false;
      this.covered = false;
    }
    hasAttribute(key) {
      return key in this.attrs;
    }
    getAttribute(key) {
      return this.attrs[key] ?? null;
    }
    closest() {
      return this.covered ? this : null;
    }
    click() {
      this.dispatchEvent(new Event("click", { cancelable: true }));
    }
  }
  for (const id of [
    "prevMonth",
    "nextMonth",
    "todayButton",
    "monthTitle",
    "importOpen",
    "importOASite",
    "restore",
    "batchToggle",
    "pageSettingsOpen",
    "commitImport",
  ]) {
    const button = new Button();
    const scope = app.ui.createEventScope();
    let clicks = 0;
    scope.handler(button, "onclick", function () {
      assert.equal(this, button);
      clicks++;
    });
    button.click();
    assert.equal(clicks, 1, id + " initial click");
    for (let render = 0; render < 5; render++) {
      // This is the exact property React DOM resets when onClick/Ant state changes.
      button.onclick = () => {};
      button.click();
    }
    assert.equal(clicks, 6, id + " remains clickable after rerenders");
    button.disabled = true;
    button.click();
    assert.equal(clicks, 6, id + " disabled");
    button.disabled = false;
    button.click();
    assert.equal(clicks, 7, id + " re-enabled");
    button.attrs["aria-busy"] = "true";
    button.click();
    assert.equal(clicks, 7, id + " loading");
    delete button.attrs["aria-busy"];
    button.click();
    assert.equal(clicks, 8, id + " loading finished");
    button.covered = true;
    button.click();
    assert.equal(clicks, 8, id + " hidden/inert ancestor");
    button.covered = false;
    button.attrs["aria-disabled"] = "true";
    button.click();
    assert.equal(clicks, 8);
    delete button.attrs["aria-disabled"];
    scope.dispose();
    button.click();
    assert.equal(clicks, 8, id + " listener cleanup");
  }
  const legacy = {};
  const previous = () => {};
  const action = () => {};
  legacy.onclick = previous;
  const scope = app.ui.createEventScope();
  scope.handler(legacy, "onclick", action);
  assert.equal(legacy.onclick, action);
  scope.dispose();
  assert.equal(legacy.onclick, previous);
  const managedClose = {
    hasAttribute: () => true,
    classList: { add() {} },
    set innerHTML(value) {
      assert.fail("Initializer must not replace Btn-owned icon/content nodes");
    },
  };
  const nativeClose = { hasAttribute: () => false, classList: { add() {} } };
  const fields = {
    getElementById: () => ({ classList: { add() {} } }),
    querySelectorAll: () => [managedClose, nativeClose],
  };
  app.ui.createElements(fields).initialize();
  assert.match(nativeClose.innerHTML, /icon-close/);
}
module.exports.loadBtn = () => loader()("src/components/Btn.tsx").default;
if (require.main === module)
  verify().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
