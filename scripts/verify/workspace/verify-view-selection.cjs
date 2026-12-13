"use strict";
// Exercise the real selection owner and pointer handlers without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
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
      ...globals,
      require: (name) =>
        imports[name] || (name.endsWith(".css") ? {} : require(name)),
    },
  );
  return entry.exports;
}
function selectionModule() {
  if (!process.argv.includes("--published"))
    return load("src/workspace/selection-queue.ts");
  const functions = {},
    sources = {};
  const directory = path.join(root, "_site/workspace/assets");
  for (const name of fs
    .readdirSync(directory)
    .filter((name) => name.endsWith(".js"))) {
    const source = fs.readFileSync(path.join(directory, name), "utf8");
    const ast = acorn.parse(source, {
      ecmaVersion: "latest",
      sourceType: "module",
    });
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (
        [
          "FunctionDeclaration",
          "FunctionExpression",
          "ArrowFunctionExpression",
        ].includes(node.type)
      ) {
        const code = source.slice(node.start, node.end);
        const keys =
          node.params[0]?.properties?.map((property) => property.key?.name) ||
          [];
        let exported;
        if (["current", "run", "onError"].every((key) => keys.includes(key)))
          exported = "createSelectionQueue";
        if (["read", "getHost", "paint"].every((key) => keys.includes(key)))
          exported = "createSegmentedSelection";
        if (
          code.includes('".ant-segmented-thumb"') &&
          code.includes("ownerDocument") &&
          code.includes("requestAnimationFrame")
        )
          exported = "waitForSegmentedMotion";
        if (exported) {
          assert.ok(
            !sources[exported],
            "Published selection owner must be unique",
          );
          sources[exported] = { code, name: node.id?.name };
        }
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
      }
    }
    visit(ast);
  }
  const runtime = { AbortController };
  for (const name of [
    "createSelectionQueue",
    "waitForSegmentedMotion",
    "createSegmentedSelection",
  ]) {
    assert.ok(sources[name], name + " exists in the published bundle");
    const module = { exports: {} };
    vm.runInNewContext("module.exports = (" + sources[name].code + ");", {
      ...runtime,
      module,
    });
    functions[name] = module.exports;
    runtime[sources[name].name] = module.exports;
  }
  return functions;
}
const {
  createSelectionQueue,
  waitForSegmentedMotion,
  createSegmentedSelection,
} = selectionModule();
const flush = () => new Promise(setImmediate);
function deferred() {
  let resolve, reject;
  const promise = new Promise((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
function surface() {
  const frames = new Map(),
    listeners = new Map();
  let sequence = 0;
  const window = {
    requestAnimationFrame(fn) {
      frames.set(++sequence, fn);
      return sequence;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  };
  const document = {
    defaultView: window,
    hidden: false,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name),
  };
  const host = {
    ownerDocument: document,
    isConnected: true,
    thumb: null,
    querySelector(selector) {
      assert.equal(selector, ".ant-segmented-thumb");
      return this.thumb;
    },
    getBoundingClientRect() {
      assert.fail("Selection motion must not measure layout");
    },
  };
  return {
    host,
    document,
    frames,
    listeners,
    async paint() {
      const pending = [...frames.values()];
      frames.clear();
      for (const frame of pending) frame();
      await flush();
    },
  };
}
async function verifyQueue() {
  const ui = surface(),
    scope = new AbortController();
  let current = "calendar";
  const starts = [],
    pages = [],
    errors = [];
  const queue = createSelectionQueue({
    current: () => current,
    async run(value) {
      starts.push(value);
      ui.host.thumb = { destination: value };
      const page = deferred();
      pages.push(page);
      await page.promise;
      current = value;
      await waitForSegmentedMotion(ui.host, scope.signal);
    },
    onError: (error) => errors.push(error),
  });
  queue.request("analysis");
  const firstThumb = ui.host.thumb;
  for (let i = 0; i < 100; i++) queue.request(i % 2 ? "analysis" : "calendar");
  assert.deepEqual(starts, ["analysis"]);
  assert.equal(
    ui.host.thumb,
    firstThumb,
    "Repeated clicks retain the active thumb",
  );
  pages[0].resolve();
  await flush();
  // Many frames may pass: elapsed time alone cannot release a live motion.
  for (let i = 0; i < 80; i++) await ui.paint();
  assert.deepEqual(starts, ["analysis"]);
  ui.host.thumb = null;
  await ui.paint();
  await ui.paint();
  assert.deepEqual(
    starts,
    ["analysis"],
    "Matching final selection does not replay",
  );

  queue.request("calendar");
  queue.request("analysis");
  pages[1].resolve();
  await flush();
  await ui.paint();
  assert.deepEqual(starts, ["analysis", "calendar"]);
  ui.host.thumb = null;
  await ui.paint();
  assert.equal(
    starts.length,
    2,
    "Resting highlight gets a complete paint before reversal",
  );
  await ui.paint();
  assert.deepEqual(starts, ["analysis", "calendar", "analysis"]);
  queue.request("calendar");
  queue.request("analysis");
  pages[2].resolve();
  await flush();
  ui.host.thumb = null;
  await ui.paint();
  await ui.paint();
  assert.equal(starts.length, 3);

  queue.request("calendar");
  const failure = Error("page rejected");
  pages[3].reject(failure);
  await flush();
  assert.deepEqual(errors, [failure]);
  queue.request("calendar");
  assert.equal(starts.length, 5, "Failure cannot leave the queue locked");
  queue.request("analysis");
  queue.dispose();
  scope.abort();
  pages[4].resolve();
  await flush();
  queue.request("calendar");
  assert.equal(starts.length, 5, "Unmount discards queued and future requests");
  assert.equal(ui.frames.size, 0);
}
async function verifyMotionLifecycle() {
  const ui = surface(),
    scope = new AbortController();
  let done = false;
  const motion = waitForSegmentedMotion(ui.host, scope.signal).then(() => {
    done = true;
  });
  await ui.paint();
  ui.host.thumb = {};
  await ui.paint();
  await ui.paint();
  assert.equal(
    done,
    false,
    "A thumb mounted after the first frame is still awaited",
  );
  ui.host.thumb = null;
  await ui.paint();
  assert.equal(done, false);
  await ui.paint();
  await motion;
  assert.equal(ui.listeners.size + ui.frames.size, 0);

  for (const cancel of ["abort", "hidden", "detach"]) {
    const ui = surface(),
      scope = new AbortController();
    ui.host.thumb = {};
    const pending = waitForSegmentedMotion(ui.host, scope.signal);
    if (cancel === "abort") scope.abort();
    if (cancel === "hidden") {
      ui.document.hidden = true;
      ui.listeners.get("visibilitychange")();
    }
    if (cancel === "detach") {
      ui.host.isConnected = false;
      await ui.paint();
    }
    await pending;
    assert.equal(
      ui.listeners.size + ui.frames.size,
      0,
      cancel + " releases waiters",
    );
  }
}
function verifyPointerRequests() {
  const requests = [];
  let focused = 0,
    pending = null;
  const items = [0, 1].map(() => ({
    querySelector: () => ({
      focus: () => {
        focused++;
      },
    }),
  }));
  let ref = 0;
  class Target {
    constructor(index) {
      this.index = index;
    }
    closest() {
      return items[this.index] || null;
    }
  }
  const Toolbar = load(
    "src/workspace/ToolbarSegmented.tsx",
    {
      react: {
        ...require("react"),
        useRef: (initial) => ({
          current:
            ++ref === 3
              ? { request: (value) => requests.push(value) }
              : initial,
        }),
        useState: () => [pending, () => {}],
        useCallback: (fn) => fn,
        useLayoutEffect() {},
      },
      "antd/es/config-provider": { default: "config-provider" },
      "antd/es/segmented": { default: "segmented" },
      "./selection-queue": { createSegmentedSelection },
    },
    {
      Element: Target,
    },
  ).default;
  const props = {
    value: "calendar",
    options: ["calendar", "analysis"],
    onChange() {},
  };
  const group = Toolbar(props);
  assert.ok(group);
  assert.match(
    Toolbar({ ...props, interruptible: true }).props.className,
    /toolbar-segmented--interruptible/,
  );
  const click = (index) => {
    let prevented = false;
    group.props.onClickCapture({
      target: new Target(index),
      currentTarget: { querySelectorAll: () => items },
      preventDefault() {
        prevented = true;
      },
    });
    return prevented;
  };
  assert.equal(click(1), true);
  assert.equal(
    click(0),
    true,
    "Checked-radio clicks also replace the queued destination",
  );
  assert.equal(click(1), true);
  assert.deepEqual(requests, ["analysis", "calendar", "analysis"]);
  assert.equal(focused, 3, "Queued pointer requests retain native radio focus");
  assert.equal(
    group.props.value,
    "calendar",
    "Clicks do not directly rewrite the controlled selection",
  );
  group.props.onChange("analysis");
  assert.equal(
    requests.at(-1),
    "analysis",
    "Keyboard changes share the same queue",
  );
  assert.equal(click(-1), false);
  ref = 0;
  const disabledGroup = Toolbar({ ...props, disabled: true });
  const before = requests.length;
  disabledGroup.props.onClickCapture({
    target: new Target(1),
    currentTarget: { querySelectorAll: () => items },
    preventDefault() {
      assert.fail("Disabled choices cannot start a request");
    },
  });
  assert.equal(requests.length, before);
  ref = 0;
  const numeric = Toolbar({ value: 1, options: [1, 0], onChange() {} });
  numeric.props.onClickCapture({
    target: new Target(1),
    currentTarget: { querySelectorAll: () => items },
    preventDefault() {},
  });
  assert.equal(requests.at(-1), 0, "Numeric zero is a valid pointer request");
  ref = 0;
  const bounded = Toolbar({
    ...props,
    options: ["calendar", { value: "disabled", disabled: true }, "analysis"],
    selectBoundaryOnHomeEnd: true,
  });
  const boundaryItems = [items[0], null, items[1]];
  for (const [key, value] of [
    ["End", "analysis"],
    ["Home", "calendar"],
  ]) {
    const before = focused;
    let prevented = false;
    bounded.props.onKeyDownCapture({
      key,
      currentTarget: { querySelectorAll: () => boundaryItems },
      preventDefault() {
        prevented = true;
      },
    });
    assert.ok(prevented);
    assert.equal(requests.at(-1), value);
    assert.equal(focused, before + 1);
  }
  pending = { value: "agenda" };
  assert.equal(
    Toolbar({ ...props, options: [...props.options, "agenda"] }).props.value,
    "agenda",
  );
  assert.equal(
    Toolbar(props).props.value,
    "calendar",
    "Disabling development mode clears an in-flight Agenda highlight",
  );
}
async function verifySharedSelection() {
  for (const [from, to] of [
    ["calendar", "analysis"],
    ["heatmap", "calendar"],
    ["ordered", "random"],
  ]) {
    const ui = surface(),
      starts = [],
      pages = [],
      errors = [],
      paints = [];
    let visible = from;
    const props = {
      value: from,
      options: [from, to],
      onChange(value) {
        starts.push(value);
        const page = deferred();
        pages.push(page);
        return page.promise.then(() => {
          props.value = value;
        });
      },
    };
    const selection = createSegmentedSelection({
      read: () => props,
      getHost: () => ui.host,
      paint(pending) {
        const next = pending?.value ?? props.value;
        if (next !== visible) {
          assert.equal(
            ui.host.thumb,
            null,
            "A running native thumb cannot be replaced",
          );
          ui.host.thumb = { from: visible, to: next };
          visible = next;
          paints.push(next);
        }
      },
      onError: (error) => errors.push(error),
    });
    selection.request(to);
    const firstThumb = ui.host.thumb;
    for (let i = 0; i < 100; i++) selection.request(i % 2 ? from : to);
    assert.deepEqual(starts, [to]);
    assert.equal(ui.host.thumb, firstThumb);
    pages[0].resolve();
    await flush();
    for (let i = 0; i < 5; i++) await ui.paint();
    assert.deepEqual(
      paints,
      [to],
      "Business state commits cannot restore the old selection mid-motion",
    );
    ui.host.thumb = null;
    for (let i = 0; i < 3; i++) await ui.paint();
    assert.deepEqual(
      starts,
      [to],
      "The resting handoff must paint before reversal",
    );
    await ui.paint();
    assert.deepEqual(starts, [to, from]);
    assert.deepEqual(
      paints,
      [to, from],
      "Reverse requests animate from the completed destination",
    );
    assert.equal(ui.host.thumb.from, to);
    assert.equal(ui.host.thumb.to, from);
    // A fast thumb cannot release the queue while its page is still moving.
    ui.host.thumb = null;
    selection.request(from);
    for (let i = 0; i < 6; i++) await ui.paint();
    assert.equal(starts.length, 2);
    pages[1].resolve();
    await flush();
    for (let i = 0; i < 4; i++) await ui.paint();
    assert.equal(starts.length, 2, "A repeated final target does not replay");
    assert.equal(props.value, from);
    assert.deepEqual(errors, []);
    selection.dispose();
    assert.equal(ui.frames.size + ui.listeners.size, 0);
  }

  const ui = surface(),
    errors = [],
    paints = [];
  let business = "heatmap";
  const request = deferred();
  const props = {
    value: "heatmap",
    getValue: () => business,
    options: ["heatmap", "calendar", { value: "blocked", disabled: true }],
    disabled: true,
    onChange: () => request.promise,
  };
  const selection = createSegmentedSelection({
    read: () => props,
    getHost: () => ui.host,
    paint(pending) {
      paints.push(pending?.value ?? business);
    },
    onError: (error) => errors.push(error),
  });
  selection.request("calendar");
  assert.deepEqual(paints, []);
  props.disabled = false;
  selection.request("blocked");
  selection.request("missing");
  assert.deepEqual(paints, []);
  selection.request("calendar");
  assert.deepEqual(paints, ["calendar"]);
  const failure = Error("Rejected business selection");
  request.reject(failure);
  await flush();
  for (let i = 0; i < 4; i++) await ui.paint();
  assert.deepEqual(
    paints,
    ["calendar", "heatmap"],
    "Failure restores the actual business selection",
  );
  assert.deepEqual(errors, [failure]);
  // The synchronous getter is authoritative even before a React prop refresh.
  business = "calendar";
  selection.request("calendar");
  assert.equal(paints.length, 2);
  selection.dispose();
  assert.equal(ui.frames.size + ui.listeners.size, 0);

  // An external controlled-value change may already be moving when clicked.
  const external = surface(),
    requested = [],
    pending = [],
    page = deferred();
  external.host.thumb = { from: "heatmap", to: "calendar" };
  const externalProps = {
    value: "calendar",
    options: ["heatmap", "calendar"],
    onChange(value) {
      requested.push(value);
      return page.promise;
    },
  };
  const externalSelection = createSegmentedSelection({
    read: () => externalProps,
    getHost: () => external.host,
    paint: (value) => pending.push(value),
    onError: (error) => {
      throw error;
    },
  });
  externalSelection.request("heatmap");
  assert.deepEqual(requested, []);
  external.host.thumb = null;
  await external.paint();
  await external.paint();
  assert.deepEqual(
    requested,
    ["heatmap"],
    "External motions also finish before a user request",
  );
  externalSelection.request("calendar");
  externalSelection.dispose();
  page.resolve();
  await flush();
  assert.equal(
    pending.length,
    1,
    "Unmount cannot clear state or run queued requests",
  );
  assert.deepEqual(requested, ["heatmap"]);
  assert.equal(external.frames.size + external.listeners.size, 0);
}
async function verifyAgendaSelection() {
  const AgendaDisplay = load(
    "src/workspace/views/AgendaDisplay.tsx",
    {
      "../../ApplicationTheme": { useLanguage() {} },
      "../../tabler-icons": {
        CalendarDotsIcon: "svg",
        CalendarGridIcon: "svg",
        ColumnsIcon: "svg",
      },
      "../ToolbarSegmented": { default: "segmented" },
    },
    { WorkTimeApp: { i18n: { t: String } } },
  ).default;
  const starts = [],
    changes = [],
    tasks = [];
  const { props } = AgendaDisplay({
    value: 0,
    disabled: false,
    onChange(value) {
      starts.push(value);
      const task = deferred();
      tasks.push(task);
      return task.promise;
    },
  });
  const ui = surface();
  const selection = createSegmentedSelection({
    interruptible: props.interruptible,
    getHost: () => ui.host,
    read: () => props,
    paint: (next) => changes.push(next?.value),
    onError: assert.fail,
  });
  ui.host.thumb = {};
  for (const value of [1, 2, 3, 3, 0]) selection.request(value);
  assert.deepEqual(
    starts,
    [1, 2, 3, 0],
    "Switch immediately while the thumb is moving",
  );
  for (const task of tasks.slice(0, -1)) task.resolve();
  await flush();
  assert.deepEqual(
    changes,
    starts,
    "Stale completions cannot clear the current selection",
  );
  tasks.at(-1).resolve();
  await flush();
  assert.equal(changes.at(-1), undefined);
  selection.dispose();
}
function verifySharedCallSites() {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  for (const file of [
    "WorkspaceMenubar.tsx",
    "PageDisplaySettings.tsx",
    "views/YearDisplay.tsx",
    "views/AgendaDisplay.tsx",
  ]) {
    const source = read("src/workspace/" + file);
    assert.ok(source.includes("<ToolbarSegmented"));
    assert.ok(
      !/onClickCapture|createSelectionQueue|waitForSegmentedMotion|ant-segmented-item/.test(
        source,
      ),
      file + " only passes business props",
    );
  }
  assert.ok(read("src/vocabulary/Books.tsx").includes("<ToolbarSegmented"));
  const directImports = [];
  function visit(directory) {
    for (const entry of fs.readdirSync(path.join(root, directory), {
      withFileTypes: true,
    })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (
        /\.tsx?$/.test(entry.name) &&
        /from ["']antd\/(?:es|lib)\/segmented["']/.test(read(file))
      )
        directImports.push(file.replace(/\\/g, "/"));
    }
  }
  visit("src");
  assert.deepEqual(
    directImports,
    ["src/workspace/ToolbarSegmented.tsx"],
    "All native Segmented imports go through the shared component",
  );
}
let completed = false;
process.on("beforeExit", () => {
  if (!process.exitCode)
    assert.ok(
      completed,
      "Selection verification left an unresolved animation waiter",
    );
});
(async () => {
  await verifyQueue();
  await verifyMotionLifecycle();
  await verifySharedSelection();
  await verifyAgendaSelection();
  const runs = [],
    changes = [];
  const live = createSegmentedSelection({
    interruptible: true,
    getHost: () => null,
    read: () => ({
      value: "calendar",
      options: ["calendar", "analysis", "agenda"],
      onChange(value) {
        const task = deferred();
        runs.push({ value, task });
        return task.promise;
      },
    }),
    paint: (next) => changes.push(next?.value),
    onError: assert.fail,
  });
  for (const value of ["analysis", "agenda", "calendar"]) live.request(value);
  assert.deepEqual(
    runs.map(({ value }) => value),
    ["analysis", "agenda", "calendar"],
  );
  runs[1].task.resolve();
  runs[0].task.resolve();
  await flush();
  assert.deepEqual(changes, ["analysis", "agenda", "calendar"]);
  runs[2].task.resolve();
  await flush();
  assert.equal(changes.at(-1), undefined);
  live.dispose();
  verifyPointerRequests();
  verifySharedCallSites();
  completed = true;
  console.log(
    "Shared Segmented: interruptible workspace and agenda views, queued heatmap/calendar and vocabulary, 100 rapid clicks, reversal, pointer/keyboard routing and failure recovery verified without a browser.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
