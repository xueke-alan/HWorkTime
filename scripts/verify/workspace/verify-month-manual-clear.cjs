"use strict";
// Real state owner/controller tests with deferred storage, without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const published = process.argv.includes("--published");
const record = {
  start: "22:00",
  end: "06:00",
  nextDay: true,
  effectiveMinutes: null,
};
function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function factory(file, name, declaration = false) {
  const source = read(file);
  let found;
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (
      declaration
        ? node.type === "VariableDeclarator" && node.id?.name === name
        : node.type === "AssignmentExpression" &&
          node.left.property?.name === name
    )
      found = node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") walk(value);
    }
  }
  walk(acorn.parse(source, { ecmaVersion: "latest" }));
  assert.ok(found, name + " is published");
  return (
    (declaration ? "const " : "") + source.slice(found.start, found.end) + ";"
  );
}
const applicationSetup = factory("assets/js/app.js", "application", true);
const startup = read(
  published ? "_site/assets/js/ui/startup-runtime.min.js" : "assets/js/app.js",
);
const dayRoute = startup.match(/\.createDayController\s*,\s*(\[[^\]]+\])/);
assert.ok(dayRoute, "Startup routes application operations to the day editor");
const dayOperations = vm.runInNewContext(dayRoute[1]);

function setup() {
  const context = vm.createContext({ structuredClone, document: {}, Event });
  const run = (source) => vm.runInContext(source, context);
  for (const file of [
    "assets/js/namespace.js",
    "assets/js/language-config.js",
    ...["calendars", "major-festivals", "struggle-days"].map(
      (name) => `assets/data/${name}.js`,
    ),
    ...[
      "preferences",
      "time",
      "state",
      "calendar",
      "records",
      "schedule",
      "statistics",
      "observations",
    ].map((name) => `assets/js/domain/${name}.js`),
  ])
    run(read(file));
  const W = run("WorkTimeApp"),
    D = W.domain;
  W.services.archive = {
    merge: (old, next) => ({ ...old, ...next }),
    error: (message, code) => Object.assign(Error(message), { code }),
  };
  run(
    published
      ? factory(
          "_site/assets/js/ui/core-runtime.min.js",
          "WorkTimeServiceApplication",
          true,
        ) + "WorkTimeApp.services.application = WorkTimeServiceApplication;"
      : read("assets/js/services/application.js"),
  );
  const initial = D.state.defaultState();
  initial.settings.configured = true;
  const oa = {
    date: "2026-11-01",
    start: "08:00",
    end: "17:30",
    nextDay: false,
    status: "complete",
    source: "OA",
    raw: "unchanged",
  };
  initial.days = {
    "2026-11-01": {
      oa,
      actual: { ...record },
      draft: { start: "09:00", end: "", nextDay: false },
      sourcePriority: "manual",
      leaveMinutes: 60,
      note: "keep",
      kind: "rest",
      plannedOvertime: true,
      extension: { keep: true },
    },
    "2026-11-02": { estimate: { ...record } },
    "2026-11-03": { draft: { start: "", end: "", nextDay: true } },
    "2026-11-04": {
      actual: { start: "", end: "", nextDay: false, effectiveMinutes: 0 },
      sourcePriority: "oa",
    },
    "2026-11-05": {
      oa: { ...oa, date: "2026-11-05" },
      leaveMinutes: 480,
      note: "OA only",
    },
    "2026-10-31": { actual: { ...record } },
    "2026-12-01": { estimate: { ...record } },
  };
  const writes = [],
    feedback = [],
    notices = [],
    fades = [],
    renderOptions = [];
  let write = async () => ({ persisted: true }),
    fade = () => undefined;
  const core = Object.assign({}, ...Object.values(D));
  const owner = W.services.application.createState({
    state: initial,
    core,
    persistence: {
      commit(candidate, changes) {
        writes.push({ candidate, changes });
        return write();
      },
    },
  });
  const model = {
    month: "2026-11",
    selected: "2026-11-01",
    today: "2026-11-01",
    batchMode: false,
  };
  Object.defineProperty(model, "state", { get: () => owner.state });
  const nodes = new Map();
  const $ = (id) => {
    if (!nodes.has(id))
      nodes.set(id, {
        value: "",
        checked: false,
        setAttribute() {},
        getAttribute() {
          return "false";
        },
      });
    return nodes.get(id);
  };
  W.i18n = { t: (key, values) => key + (values?.month || "") };
  W.ui.workspaceViews = {
    monthManualClear: { month: model.month, disabled: false, busy: false },
  };
  W.ui.createEventScope = () => ({ listen() {}, handler() {}, dispose() {} });
  run(
    published
      ? factory(
          "_site/assets/js/ui/application-runtime.min.js",
          "createDayController",
        )
      : read("assets/js/controllers/day-editor.js"),
  );
  const application = vm.runInNewContext(applicationSetup + "application;", {
    stateOwner: owner,
    saveSession: { commit: (operation) => operation },
  });
  let renders = 0;
  const controller = W.ui.createDayController({
    core,
    model,
    element: $,
    application: Object.fromEntries(
      dayOperations.map((name) => [name, application[name]]),
    ),
    actions: {
      previewDay() {},
      formDay: () => ({
        ...model.state.days[model.selected],
        actual: { ...record, end: $("dayEnd").value || record.end },
      }),
      renderStats() {},
      renderCalendar() {},
      updateResetDayButton() {},
      updatePlannedOvertime() {},
      fadeAttendanceDeletion(dates) {
        fades.push(plain(dates));
        return fade();
      },
      render(options) {
        renders++;
        renderOptions.push(plain(options));
      },
      saveFeedback: (...args) => feedback.push(args),
      toast: (...args) => notices.push(args),
    },
  });
  controller.bind();
  return {
    W,
    D,
    owner,
    model,
    controller,
    $,
    writes,
    feedback,
    notices,
    fades,
    renderOptions,
    view: W.ui.workspaceViews.monthManualClear,
    saveWith(fn) {
      write = fn;
    },
    fadeWith(fn) {
      fade = fn;
    },
    get renders() {
      return renders;
    },
  };
}

async function verify() {
  if (published)
    assert.match(
      startup,
      /"resetDay","clearMonthManualTimes","resetBatch"/,
      "Published save-session wrapper exposes monthly clearing",
    );
  {
    const f = setup(),
      before = plain(f.owner.state);
    assert.equal(await f.view.clear("2026-11"), true, plain(f.notices).join());
    assert.equal(
      f.writes.length,
      1,
      "A single atomic write clears the whole month",
    );
    const after = plain(f.owner.state);
    for (const date of ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"])
      for (const key of ["actual", "estimate", "draft"])
        assert.equal(after.days[date]?.[key], undefined, date + " " + key);
    const kept = { ...before.days["2026-11-01"] };
    for (const key of ["actual", "draft", "sourcePriority"]) delete kept[key];
    assert.deepEqual(after.days["2026-11-01"], kept);
    assert.equal(
      f.D.records.effectiveRecord(f.owner.state.days["2026-11-01"]).start,
      "08:00",
      "OA becomes effective again",
    );
    assert.equal(
      after.days["2026-11-02"],
      undefined,
      "Empty day entries are removed",
    );
    assert.deepEqual(after.days["2026-11-04"], { sourcePriority: "oa" });
    for (const date of ["2026-10-31", "2026-12-01", "2026-11-05"])
      assert.deepEqual(after.days[date], before.days[date]);
    for (const key of Object.keys(before).filter((key) => key !== "days"))
      assert.deepEqual(after[key], before[key], "Preserve " + key);
    assert.equal(f.renders, 1);
    assert.deepEqual(f.fades, [
      ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"],
    ]);
    assert.deepEqual(f.renderOptions, [
      {
        animateCalendarContent: false,
        revealAttendanceDeletion: true,
        deferYearPreparation: true,
      },
    ]);
    assert.equal(f.feedback[0][0], true);
    await f.owner.clearMonthManualTimes("2026-11");
    assert.equal(f.writes.length, 1, "Empty month is a no-op");
    await assert.rejects(f.owner.clearMonthManualTimes("2026-13"), /Invalid/);
    f.controller.dispose();
    assert.equal(f.view.clear, null);
  }
  for (const reject of [false, true]) {
    const f = setup(),
      before = plain(f.owner.state),
      pending = deferred();
    f.saveWith(() =>
      reject ? Promise.reject(Error("disk full")) : pending.promise,
    );
    const clear = f.view.clear("2026-11");
    assert.equal(f.view.busy, true);
    assert.deepEqual(
      plain(f.owner.state),
      before,
      "State stays intact until storage succeeds",
    );
    await f.view.clear("2026-11");
    await f.controller.saveDayEdit();
    assert.equal(
      f.writes.length,
      1,
      "Double click and blur cannot write during clearing",
    );
    pending.resolve({ persisted: false, error: Error("disk full") });
    await clear;
    assert.deepEqual(
      plain(f.owner.state),
      before,
      "Failed clear retains all data",
    );
    assert.equal(f.feedback[0][0], false);
    assert.equal(f.renders, 0, "A failed save does not repaint the month");
    assert.equal(f.fades.length, 0);
    assert.equal(f.view.busy, false);
    f.saveWith(async () => ({ persisted: true }));
    await f.view.clear("2026-11");
    assert.equal(
      f.owner.state.days["2026-11-01"].actual,
      undefined,
      "Retry works",
    );
  }
  {
    const f = setup(),
      blurWrite = deferred();
    f.saveWith(() =>
      f.writes.length === 1
        ? blurWrite.promise
        : Promise.resolve({ persisted: true }),
    );
    f.$("dayEnd").value = "07:00";
    const save = f.controller.saveDayEdit();
    const clear = f.view.clear("2026-11");
    assert.equal(f.writes.length, 1, "Wait for the existing blur write");
    blurWrite.resolve({ persisted: true });
    await Promise.all([save, clear]);
    assert.equal(f.writes.length, 2);
    assert.equal(
      f.owner.state.days["2026-11-01"].actual,
      undefined,
      "Old blur writes cannot restore cleared times",
    );
    assert.equal(f.view.busy, false);
  }
  {
    const f = setup();
    await f.view.clear("2026-10");
    f.model.batchMode = true;
    await f.view.clear("2026-11");
    assert.equal(
      f.writes.length,
      0,
      "Ignore stale month confirmations and batch mode",
    );
    f.model.batchMode = false;
    const module = { exports: {} };
    let requested = null,
      layoutEffect,
      refIndex = 0;
    const timers = new Map();
    let timerId = 0;
    function runTimers(delay) {
      for (const [id, timer] of timers) {
        if (timer.delay !== delay) continue;
        timers.delete(id);
        timer.callback();
        break;
      }
    }
    const host = { id: "sidebarContent" };
    const focusCalls = [];
    const panel = {
      ownerDocument: { activeElement: null },
      contains: (element) => element === cancelControl,
      querySelector(selector) {
        assert.equal(selector, "#cancelClearMonthManual");
        return cancelControl;
      },
    };
    const cancelControl = {
      focus(options) {
        focusCalls.push(options.preventScroll);
        panel.ownerDocument.activeElement = this;
      },
    };
    const refs = [
      { current: { closest: () => host } },
      { current: null },
      { current: null },
    ];
    const hooks = {
      useState: () => [
        requested,
        (next) =>
          (requested = typeof next === "function" ? next(requested) : next),
      ],
      useRef: () => refs[refIndex++],
      useLayoutEffect: (effect, dependencies) => {
        if (dependencies.length) layoutEffect = effect;
      },
      useCallback: (callback) => callback,
    };
    const motion = { exports: {} };
    vm.runInNewContext(
      ts.transpileModule(read("src/workspace/sidebar-modal-motion.ts"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
      }).outputText,
      { exports: motion.exports },
    );
    assert.deepEqual(
      plain(motion.exports.resolveSidebarModalOrigin({ x: Infinity, y: 40 })),
      { x: 0, y: 0 },
    );
    vm.runInNewContext(
      ts.transpileModule(read("src/workspace/MonthManualClear.tsx"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText,
      {
        exports: module.exports,
        require(name) {
          if (name === "react") return hooks;
          if (name === "react/jsx-runtime") return require(name);
          if (name.endsWith("/Btn")) return { default: () => null };
          if (name === "../components/DeferredModal")
            return { default: () => null };
          if (name.endsWith("useOutsideDismiss"))
            return { useOutsideDismiss() {} };
          if (name.endsWith("/ApplicationTheme")) return { useLanguage() {} };
          if (name === "./month-manual-clear")
            return { useMonthManualClear: () => ({ ...f.view }) };
          if (name === "./sidebar-modal-motion") return motion.exports;
          throw Error("Unexpected module " + name);
        },
        WorkTimeApp: f.W,
        setTimeout(callback, delay) {
          timers.set(++timerId, { callback, delay });
          return timerId;
        },
        clearTimeout: (id) => timers.delete(id),
      },
    );
    const render = () => {
      refIndex = 0;
      const [button, modal] = module.exports.default().props.children;
      layoutEffect();
      return { button, modal };
    };
    let { button, modal } = render();
    assert.equal(button.props.id, "clearMonthManual");
    assert.equal(button.props.children, "editor.clearMonth");
    assert.equal(button.props.danger, true);
    assert.equal(
      button.props.icon.props.children.props.href,
      "#icon-delete-outline",
    );
    assert.equal(button.props.autoLoading, undefined);
    assert.equal(button.props.confirm, undefined, "No floating Popconfirm");
    assert.equal(modal.props.open, false);
    await button.props.onAction({ detail: 1, pageX: 155, pageY: 156 });
    ({ button, modal } = render());
    assert.equal(modal.props.open, true);
    const panelProps = modal.props.modalRender(null).props;
    panelProps.ref.current = panel;
    assert.equal(panelProps.inert, false);
    const [title, month] = modal.props.title.props.children;
    assert.equal(title.props.children, "editor.clearMonthTitle");
    assert.equal(month.type, "time");
    assert.equal(month.props.dateTime, "2026-11");
    assert.equal(month.props.children, "2026-11");
    const description = modal.props.children;
    assert.equal(description.type, "p");
    assert.equal(description.props.children, "editor.clearMonthDescription");
    const [cancelButton, confirmButton] = modal.props.footer.props.children;
    assert.equal(cancelButton.props.autoFocus, undefined);
    modal.props.afterOpenChange(false);
    assert.deepEqual(focusCalls, []);
    modal.props.afterOpenChange(true);
    modal.props.afterOpenChange(true);
    assert.deepEqual(focusCalls, [true]);
    assert.equal(cancelButton.props.type, "default");
    assert.equal(confirmButton.props.type, "primary");
    assert.equal(confirmButton.props.danger, true);
    for (const action of [cancelButton, confirmButton]) {
      assert.equal(action.props.size, "middle");
      assert.equal(action.props.wrap, true);
    }
    assert.equal(
      modal.props.getContainer(),
      host,
      "Portal stays in the right sidebar content",
    );
    assert.equal(modal.props.scrollLock, false);
    assert.equal(modal.props.destroyOnHidden, true);
    assert.equal(modal.props.transitionName, "sidebar-modal-zoom");
    assert.equal(modal.props.maskTransitionName, "sidebar-modal-mask");
    assert.deepEqual(plain(modal.props.mousePosition), { x: 155, y: 156 });
    assert.equal(modal.props.width, "100%");
    assert.equal(modal.props.mask.closable, true);
    modal.props.onCancel();
    const leaving = render().modal.props;
    assert.equal(leaving.open, false);
    assert.equal(leaving.modalRender(null).props.inert, true);
    assert.equal(leaving.mousePosition, modal.props.mousePosition);
    assert.equal(leaving.title.props.children[1].props.dateTime, "2026-11");
    await leaving.footer.props.children[1].props.onAction();
    assert.equal(
      f.writes.length,
      0,
      "Showing/cancelling confirmation never invokes the action",
    );
    await render().button.props.onAction({ detail: 0, pageX: 77, pageY: 88 });
    leaving.afterOpenChange(false);
    modal = render().modal;
    assert.equal(
      modal.props.open,
      true,
      "Old leave cannot remove a new request",
    );
    assert.deepEqual(plain(modal.props.mousePosition), { x: 0, y: 0 });
    f.view.busy = true;
    const busy = render().modal;
    assert.equal(busy.props.keyboard, false);
    assert.equal(busy.props.mask.closable, false);
    busy.props.onCancel();
    assert.equal(
      render().modal.props.open,
      true,
      "Busy dialogs cannot dismiss",
    );
    f.view.busy = false;
    f.saveWith(async () => ({ persisted: false, error: Error("disk full") }));
    await modal.props.footer.props.children[1].props.onAction();
    assert.equal(
      render().modal.props.open,
      true,
      "Failed save keeps confirmation open for retry",
    );
    const saved = deferred();
    const fade = deferred();
    f.saveWith(() => saved.promise);
    f.fadeWith(() => fade.promise);
    const rendersBeforeSuccess = f.renders;
    const noticesBeforeSuccess = f.feedback.length;
    const confirm = modal.props.footer.props.children[1].props.onAction();
    assert.equal(render().modal.props.open, true, "Wait for durable storage");
    saved.resolve({ persisted: true });
    await new Promise(setImmediate);
    assert.equal(
      f.writes.length,
      2,
      "Only confirmation and explicit retry write",
    );
    const cleared = render().modal.props;
    assert.equal(cleared.open, false, "Success closes the local dialog");
    assert.equal(cleared.modalRender(null).props.inert, true);
    assert.equal(
      f.fades.length,
      1,
      "Calendar fade starts while the dialog leaves",
    );
    assert.equal(f.renders, rendersBeforeSuccess, "No render during leave");
    assert.equal(f.feedback.length, noticesBeforeSuccess);
    assert.equal(f.view.busy, true, "Guard stale edits until the refresh");
    cleared.afterOpenChange(false);
    assert.equal(requested, null, "Clear the request after the leave finishes");
    assert.equal(f.renders, rendersBeforeSuccess, "Yield past modal cleanup");
    runTimers(0);
    await new Promise(setImmediate);
    assert.equal(
      f.renders,
      rendersBeforeSuccess,
      "The calendar fade also finishes before refresh",
    );
    fade.resolve();
    await confirm;
    assert.equal(f.renders, rendersBeforeSuccess + 1);
    assert.equal(f.feedback.length, noticesBeforeSuccess + 1);
    assert.equal(f.view.busy, false);
    assert.equal(timers.size, 0, "Clear the leave fallback after animation");

    await render().button.props.onAction({ detail: 0 });
    const interrupted =
      render().modal.props.footer.props.children[1].props.onAction();
    await new Promise(setImmediate);
    assert.equal(render().modal.props.open, false);
    assert.equal(f.view.busy, true);
    runTimers(500);
    runTimers(0);
    await interrupted;
    assert.equal(
      f.renders,
      rendersBeforeSuccess + 1,
      "No full refresh for an already empty month",
    );
    assert.equal(
      f.view.busy,
      false,
      "Refresh if the leave event is interrupted",
    );
    render().modal.props.afterOpenChange(false);

    await render().button.props.onAction({ detail: 1, pageX: 25, pageY: 50 });
    f.view.month = "2026-12";
    const changedMonth = render().modal.props;
    assert.equal(changedMonth.open, false);
    assert.equal(
      changedMonth.title.props.children[1].props.dateTime,
      "2026-11",
    );
    assert.deepEqual(plain(changedMonth.mousePosition), { x: 25, y: 50 });
    f.view.month = "2026-11";
    const returned = render().modal.props;
    assert.equal(
      returned.open,
      false,
      "Returning to the month keeps it closed",
    );
    returned.afterOpenChange(false);
    assert.equal(requested, null);
    f.view.disabled = true;
    assert.equal(render().button.props.disabled, true);
  }
  {
    let cleanup,
      dismissals = 0;
    const listeners = new Set();
    const inside = {},
      outside = {};
    const panel = { current: { contains: (target) => target === inside } };
    const hook = { exports: {} };
    vm.runInNewContext(
      ts.transpileModule(read("src/components/useOutsideDismiss.ts"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
      }).outputText,
      {
        exports: hook.exports,
        require: () => ({
          useLayoutEffect: (effect) => {
            cleanup = effect();
          },
        }),
        document: {
          addEventListener(type, handler, capture) {
            assert.equal(type, "pointerdown");
            assert.equal(capture, true);
            listeners.add(handler);
          },
          removeEventListener(type, handler) {
            listeners.delete(handler);
          },
        },
      },
    );
    const dismiss = () => {
      dismissals++;
    };
    hook.exports.useOutsideDismiss(panel, true, false, dismiss);
    for (const listener of listeners) listener({ target: inside });
    assert.equal(dismissals, 0, "Inside clicks keep the dialog open");
    for (const listener of listeners) listener({ target: outside });
    assert.equal(
      dismissals,
      1,
      "Clicks anywhere outside dismiss, including other columns",
    );
    cleanup();
    assert.equal(
      listeners.size,
      0,
      "Outside handler is removed on close/unmount",
    );
    hook.exports.useOutsideDismiss(panel, true, true, dismiss);
    assert.equal(
      listeners.size,
      0,
      "No outside dismissal while saving/deleting",
    );
    hook.exports.useOutsideDismiss(panel, false, false, dismiss);
    assert.equal(listeners.size, 0, "Closed dialogs do not listen");
  }
  const catalogs = vm.createContext({ WorkTimeApp: { data: { locales: {} } } });
  for (const language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"])
    vm.runInContext(
      read(
        published
          ? `_site/assets/js/locales/runtime/${language}.js`
          : `assets/js/locales/${language}.js`,
      ),
      catalogs,
    );
  if (!published)
    vm.runInContext(read("assets/js/locales/additions.js"), catalogs);
  for (const catalog of Object.values(catalogs.WorkTimeApp.data.locales))
    for (const key of [
      "clearMonth",
      "clearMonthTitle",
      "clearMonthDescription",
      "clearMonthConfirm",
      "clearMonthDone",
    ])
      assert.ok(catalog["editor." + key]);
  const chinese = catalogs.WorkTimeApp.data.locales["zh-CN"];
  assert.equal(chinese["editor.clearMonth"], "重置全月");
  assert.equal(chinese["editor.clearMonthTitle"], "清空全部手录数据？");
  assert.equal(
    chinese["editor.clearMonthDescription"],
    "将清空当月手录的上下班时间、次日标记和草稿。",
  );
  console.log(
    "Monthly manual clearing verified: scope, atomic failure/retry, confirmation, concurrency and translations without a browser.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
