"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const root = path.resolve(__dirname, "../../..");

function functions(file, names) {
  const source = fs.readFileSync(
    path.join(root, "assets/js", file + ".js"),
    "utf8",
  );
  const parts = new Map();
  function visit(node) {
    if (!node || typeof node !== "object") return;
    const method = node.type === "Property" && node.method;
    const name = method ? node.key.name : node.id?.name;
    if (names.includes(name)) {
      const code = source.slice(node.start, node.end);
      const prefix = node.type === "VariableDeclarator" ? "const " : "";
      parts.set(
        name,
        method ? `const ${name} = ({${code}}).${name};` : prefix + code + ";",
      );
    }
    for (const child of Object.values(node))
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
  }
  visit(acorn.parse(source, { ecmaVersion: "latest" }));
  return names
    .map((name) => {
      assert(parts.has(name), name);
      return parts.get(name);
    })
    .join("\n");
}

const switchFunctions =
  functions("ui/agenda", [
    "setActive",
    "syncWorkspaceMode",
    "syncAgendaEditor",
    "syncSidebarMode",
    "selectView",
    "startAgendaSidebars",
    "prepareDateItems",
    "visibleMonthItems",
    "layoutItems",
  ]) +
  functions("controllers/navigation", [
    "commitPageTransition",
    "stopPageTransition",
    "transitionPage",
    "animateWorkspacePage",
    "interruptWorkspaceView",
    "transitionAnalysis",
  ]);
const entryFunctions = functions("ui/agenda-entry", [
  "restoreToolbarStyle",
  "prepareToolbarStyle",
  "paintToolbarControl",
  "finishContextToolbar",
  "renderContextToolbar",
  "loadAgendaScript",
  "loadAgendaStyle",
  "loadAgendaView",
  "prepareAgenda",
  "savedView",
  "load",
  "warmView",
  "warmEditor",
  "selectWorkspaceView",
  "bind",
]);
const flush = async () => {
  for (let i = 0; i < 36; i++) await Promise.resolve();
};

function setup({
  narrow = false,
  rows = 6,
  chips = 3,
  cold = false,
  weeks = 0,
  lanes = false,
  saved = null,
} = {}) {
  const f = fixture();
  if (process.argv.includes("--published")) {
    f.run("assets/js/ui/agenda-feature.min.js");
  } else {
    f.run("assets/js/ui/agenda-view-rules.js");
  }
  let time = 0,
    development = true;
  let drawerExit;
  let mayLeave = true;
  let discarded = 0;
  f.app.isDevelopmentEnabled = () => development;
  const events = [];
  const log = (event) => events.push({ event, at: time });
  const add = (parent, attrs = {}, y = 75, h = 420) => {
    const node = new f.Node("div", attrs, y, h);
    parent.append(node);
    return node;
  };
  f.document.documentElement = new f.Node("html");
  f.document.defaultView = f.window;
  const computedStyle = vm.runInContext("getComputedStyle", f.context);
  f.window.getComputedStyle = (node) => ({
    ...computedStyle(node),
    display: node.hidden ? "none" : node.style.display || "block",
  });
  f.window.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  f.window.matchMedia = () => ({ matches: narrow });
  f.window.performance = { now: () => time };
  let savedView = saved && JSON.stringify(saved);
  f.window.localStorage = {
    getItem: () => savedView,
    setItem: (_, value) => {
      savedView = value;
    },
  };
  f.window.alert = (message) => log(message);
  const editor = add(f.workspace, { class: "editor" });
  const sidebar = add(editor);
  const day = add(sidebar, { id: "dayEditor", "data-sidebar-page": "" });
  const dayRows = Array.from({ length: rows }, (_, i) =>
    add(day, { "data-sidebar-motion-group": "" }, 90 + 35 * i, 24),
  );
  const list = add(sidebar, {
    id: "agendaDayDetails",
    "data-sidebar-page": "",
  });
  const listRow = add(list, { "data-sidebar-motion-group": "" }, 90, 24);
  list.hidden = true;
  Object.defineProperty(day, "hidden", {
    get: () => editor.classList.contains("agenda-sidebar"),
  });
  f.run("assets/js/ui/right-sidebar-motion.js");
  f.app.ui.rightSidebarMotion = f.app.ui.createRightSidebarMotion(sidebar);
  const panel = add(f.workspace, { id: "panelContent" });
  const monthPage = add(panel, { id: "monthPage" });
  add(panel, { id: "analysisPage" });
  add(panel, { id: "yearPage" });
  const calendarFoot = add(f.workspace, { id: "calendarFoot" });
  const calendar = add(monthPage, { id: "calendar" });
  f.app.ui.motion.stopWithin = (node) => assert.equal(node, panel);
  const card = add(calendar, { class: "day" });
  const attendanceRect = card.rect;
  const agendaRect = { ...attendanceRect, top: 55, width: 224, height: 360 };
  card.style.opacity = "0.4";
  const hours = add(card, { class: "dayhours" });
  hours.textContent = "8 h";
  const times = add(card, { class: "daytime" });
  times.textContent = "09:00 – 18:00";
  const footer = add(card, { class: "day-footer" });
  footer.textContent = "Average 8 h";
  const attendanceContent = [times, hours, footer];
  const agenda = Array.from({ length: chips }, () =>
    add(lanes ? calendar : card, {
      class: lanes ? "agenda-week-layers" : "agenda-card-items",
    }),
  );
  for (const host of agenda) {
    host.hidden = true;
    host.textContent = "Event";
    host.style.display = "flex";
    host.scrollTop = 17;
  }
  calendar.classList.toggle("agenda-lane-view", lanes);
  const toolbarRegion = add(f.workspace);
  const toolbarSlot = add(toolbarRegion);
  const toolbarDivider = add(toolbarRegion);
  const attendance = add(toolbarSlot, { "data-workspace-function": "month" });
  const agendaTool = add(toolbarSlot, { "data-workspace-function": "agenda" });
  const menu = add(f.workspace);
  f.app.ui.workspaceViews.focusMenu = () => menu.focus();
  const delay = (milliseconds) =>
    new Promise((resolve) => f.window.setTimeout(resolve, milliseconds));
  const animate = f.app.ui.animationCompat.animate;
  const tracks = [];
  f.app.ui.animationCompat.animate = f.app.ui.animationCompat.animateHeld = (
    node,
    frames,
    options,
    startTime,
  ) => {
    const effect = animate(node, frames, options, startTime);
    tracks.push({ node, at: time, frames, options });
    f.window.setTimeout(
      () => {
        if (!effect.done) effect.finish();
      },
      (options.delay || 0) + options.duration,
    );
    return effect;
  };
  f.app.ui.motion.calendar = vm.runInContext(
    "{ " + functions("motion", ["calendar"]) + " calendar; }",
    f.context,
  );
  f.app.domain = {
    calendar: { attendanceFocusDate: (month) => month + "-02" },
  };
  let styles;
  let script = cold ? null : Promise.resolve();
  const loadScript = () => {
    if (!script) {
      log("script");
      script = delay(80);
    }
    return script;
  };
  f.app.services = {
    assets: {
      script: loadScript,
      style(file) {
        assert.equal(file, "assets/css/agenda-view.css");
        log("style");
        return styles ? styles() : Promise.resolve();
      },
    },
    backgroundActivity: { whenIdle: async () => {} },
  };
  f.app.ui.agendaEditorAssets = {
    async warm() {
      log("editor resources");
    },
  };
  let viewLoads = 0;
  f.app.ui.loadAgendaView = async () => {
    viewLoads++;
  };
  const model = {
    analysisMode: false,
    month: "2026-12",
    selected: "2026-12-01",
    state: { days: {}, agenda: chips ? [{}] : [] },
  };
  const toggle = f.workspace.classList.toggle;
  f.workspace.classList.toggle = (name, active) => {
    if (name === "agenda-mode") {
      for (const field of attendanceContent) field.hidden = active;
      card.rect = active ? agendaRect : attendanceRect;
      card.style.opacity = active ? "1" : "0.4";
      for (const host of agenda) host.hidden = !active;
    }
    return toggle(name, active);
  };
  let renderCalendar;
  const readMode = () => vm.runInContext("active", f.context);
  const triggerHost = add(f.workspace);
  const trigger = add(triggerHost, { id: "agendaMode" });
  let agendaTrigger = trigger;
  f.app.ui.native = {
    destroyButton() {
      if (f.document.activeElement === trigger) f.document.activeElement = null;
      trigger.remove();
    },
  };
  f.app.ui.createAgenda = () => vm.runInContext("agendaController", f.context);
  Object.assign(f.context, {
    AbortController,
    trigger,
    triggerHost,
    options: {},
    yearViewToggle: null,
    $: (id) =>
      id === "agendaMode" ? agendaTrigger : f.document.getElementById(id),
    renderYearDisplay() {},
    render() {},
    calendar,
    dayCards: () => [card],
    cardDate: () => "2026-12-01",
    editor,
    pane: list,
    model,
    toolbarRegion,
    toolbarSlot,
    toolbarDivider,
    toolbarControls: { attendance, agenda: agendaTool },
    workspace: f.workspace,
    summaryPage: {},
    agendaDrag: null,
    animationCompat: f.app.ui.animationCompat,
    motion: f.app.ui.motion,
    calendarMotion: f.app.ui.motion.calendar,
    isDevelopmentEnabled: () => development,
    form: {
      isOpen: false,
      canLeave: () => mayLeave,
      discard() {
        this.isOpen = false;
        discarded++;
      },
    },
    finishTransitions() {},
    stopAttendanceTransition() {},
    stopMonthTransition() {},
    discardAttendanceRequests() {},
    cancelYearNavigation() {},
    stopTodayAttention() {},
    canAnimate: () => !f.document.hidden,
    weekDates: () => ["2026-12-01"],
    rules: {
      forDates: () => {
        log("date index");
        return new Map();
      },
      overlaps: () => true,
    },
    noItems: [],
    clock: { today: () => "2026-12-01" },
    actions: {
      finishCalendarNavigation() {},
      finishSidebarNavigation() {
        log("finish left");
      },
      closeImport() {},
      prepareAnalysis() {},
      showAgendaSidebar(destination, { handoff } = {}) {
        log("left starts");
        return Promise.resolve(handoff).then((committed) =>
          log(committed ? "left enters" : "left cancelled"),
        );
      },
      render(options) {
        assert.equal(options.workspaceSwitch, true);
        assert.equal(options.animateCalendarContent, false);
        assert.equal(options.reuseCalendarSurface, weeks <= 1);
        const active = readMode();
        log(active ? "agenda committed" : "attendance committed");
        vm.runInContext("syncWorkspaceMode()", f.context);
        renderCalendar(options);
      },
      renderEditor() {},
    },
    drawer: {
      syncEditor() {
        editor.classList.toggle("agenda-sidebar", readMode());
        list.hidden = !readMode();
      },
      refresh() {},
      animateExit: () => drawerExit?.promise,
      cancelExit() {
        assert.equal(
          readMode(),
          true,
          "Drawer reversal sees the restored agenda mode",
        );
        drawerExit?.resolve();
        drawerExit = null;
      },
      finishExit() {
        drawerExit?.resolve();
        drawerExit = null;
      },
    },
    mountAgenda() {
      log("mounted");
      agendaTrigger = add(f.workspace, { id: "agendaMode" });
    },
  });
  vm.runInContext(
    `let weekView = ${weeks}, active = false, disposed = false, busy = false;
    let requestedView = null, sidebarMode = false, weekLayout, monthItems = [];
    let dateItemsKey = "", dateItemsSource, dateItems;
    let pageTransition = null, workspaceRecovery = null, resettingBatch = false;
    let analysisRequest = 0, pendingAnalysis, pendingYearStyle, pendingBatchStyle, bound = true;
    let toolbarShown, toolbarWanted, toolbarHandoff, toolbarTask, toolbarAnimation;
    let toolbarDividerAnimation, toolbarStarted, toolbarSequence = 0;
    const toolbarStyles = new WeakMap(), scope = new AbortController();
    let controller, loading, requested, renderers, attendanceAnalysis, yearModeWanted;` +
      entryFunctions +
      switchFunctions +
      "Object.assign(actions,{transitionPage,transitionAnalysis,interruptWorkspaceView});const agendaController={bind:mountAgenda,selectView};renderContextToolbar(toolbarControls.attendance);",
    f.context,
  );
  renderCalendar = ({ renderSidebar = (fn) => fn() }) => {
    vm.runInContext(
      "renderContextToolbar(toolbarControls[active ? 'agenda' : 'attendance'])",
      f.context,
    );
    renderSidebar(() => {
      if (!readMode() && f.context.form.isOpen) f.context.form.discard();
      vm.runInContext("syncAgendaEditor()", f.context);
    });
  };
  if (!cold) vm.runInContext("controller = agendaController", f.context);
  async function advance(target) {
    await flush();
    while (f.timers.size) {
      const at = Math.min(
        ...Array.from(f.timers.values(), (timer) => timer.at),
      );
      if (at > target) break;
      f.advance(at - time);
      time = at;
      await flush();
    }
    f.advance(target - time);
    time = target;
    await flush();
  }
  return {
    viewLoads: () => viewLoads,
    analysisMode: () => model.analysisMode,
    ...f,
    events,
    tracks,
    advance,
    dayRows,
    agenda,
    monthPage,
    panel,
    calendarFoot,
    calendar,
    card,
    attendanceContent,
    menu,
    trigger,
    currentTrigger: () => agendaTrigger,
    listRow,
    list,
    visible: readMode,
    bind: () => vm.runInContext("bind()", f.context),
    warm: () =>
      vm.runInContext(
        "Promise.resolve(warmView(scope.signal)).then(() => warmEditor(scope.signal))",
        f.context,
      ),
    request: (view) =>
      vm.runInContext(
        `selectWorkspaceView(${JSON.stringify(view)})`,
        f.context,
      ),
    toggle: (target) =>
      vm.runInContext(
        `selectWorkspaceView("${target ? "agenda" : "calendar"}")`,
        f.context,
      ),
    finish: (cancel) =>
      vm.runInContext(`stopPageTransition(${!cancel})`, f.context),
    holdDrawerExit: () => {
      drawerExit = Promise.withResolvers();
    },
    allowLeaving: (value) => {
      mayLeave = value;
    },
    draftsDiscarded: () => discarded,
    styles: (factory) => {
      styles = factory;
    },
    disable: () => {
      development = false;
    },
    delay,
  };
}

async function verify() {
  verifyBootWarmup();
  verifyMonthLayout();
  verifyAgendaGridReuse();
  verifyRetainedMonthCards();
  await verifySharedPage();
  await verifyFilteredWeekTransitions();
  await verifyDraftAndDrawerReversal();
  const startup = setup({ cold: true, narrow: true, chips: 0 });
  const initialStyle = startup.delay(180);
  startup.styles(() => initialStyle);
  const binding = startup.bind();
  await startup.advance(0);
  assert.deepEqual(startup.events, []);
  startup.menu.focus();
  const warming = startup.warm();
  await startup.advance(0);
  assert.deepEqual(startup.events, [
    { event: "script", at: 0 },
    { event: "style", at: 0 },
  ]);
  await startup.advance(179);
  assert(!startup.events.some(({ event }) => event === "editor resources"));
  await startup.advance(180);
  await binding;
  await warming;
  assert.deepEqual(startup.events.at(-1), {
    event: "editor resources",
    at: 180,
  });
  assert.equal(startup.document.activeElement, startup.menu);
  assert(!startup.events.some(({ event }) => event === "mounted"));
  assert.equal(
    startup.viewLoads(),
    1,
    "Idle warming loads the React renderers before mounting the agenda",
  );
  startup.trigger.focus();
  const firstReadyClick = startup.request("agenda");
  await startup.advance(180);
  assert(
    startup.document.activeElement === startup.currentTrigger(),
    "Focus transfers from the loading button to the mounted button",
  );
  assert(
    startup.events.some(({ event, at }) => event === "style" && at === 180),
  );
  assert(
    startup.tracks.some(
      ({ node, at }) => node === startup.monthPage && at === 180,
    ),
  );
  await startup.advance(1200);
  await firstReadyClick;
  assert(
    startup.viewLoads() === 1,
    "Opening agenda reuses the preloaded React renderers",
  );

  const retryView = setup({ cold: true });
  const loadView = retryView.app.ui.loadAgendaView;
  retryView.app.ui.loadAgendaView = async () => {
    throw Error("idle import failed");
  };
  await assert.rejects(retryView.warm(), /idle import failed/);
  retryView.app.ui.loadAgendaView = loadView;
  const retryOpening = retryView.request("agenda");
  await retryView.advance(1200);
  await retryOpening;
  assert.equal(retryView.viewLoads(), 1);
  assert.equal(retryView.visible(), true);

  const publicStartup = setup({ cold: true });
  publicStartup.disable();
  await publicStartup.bind();
  await publicStartup.warm();
  assert.deepEqual(publicStartup.events, []);

  const savedAnalysis = setup({
    cold: true,
    saved: { mode: "attendance", weeks: 1, analysis: true },
  });
  await savedAnalysis.bind();
  assert(savedAnalysis.analysisMode());
  assert.equal(savedAnalysis.viewLoads(), 0);
  assert.deepEqual(savedAnalysis.events, []);

  const savedAgenda = setup({
    cold: true,
    saved: { mode: "agenda", weeks: 1, analysis: false },
  });
  const restore = savedAgenda.bind();
  await savedAgenda.advance(80);
  await restore;
  assert.equal(savedAgenda.viewLoads(), 1);
  assert(savedAgenda.events.some(({ event }) => event === "mounted"));

  const cold = setup({ cold: true, narrow: true, chips: 0 });
  const loadStyle = cold.delay(180);
  cold.styles(() => loadStyle);
  cold.trigger.focus();
  const first = cold.request("agenda");
  await cold.advance(0);
  assert.deepEqual(cold.events, [
    { event: "script", at: 0 },
    { event: "style", at: 0 },
  ]);
  await cold.advance(179);
  assert.equal(cold.tracks.length, 0);
  cold.menu.focus();
  await cold.advance(1000);
  await first;
  assert(
    cold.document.activeElement === cold.menu,
    "Loading preserves focus moved by the user",
  );
  assert(
    cold.events.some(
      ({ event, at }) => event === "agenda committed" && at === 360,
    ),
  );
  assert(!cold.events.some(({ event }) => event.startsWith("left")));

  const interrupted = setup();
  const opening = interrupted.request("agenda");
  await interrupted.advance(25);
  interrupted.finish(false);
  await interrupted.advance(1000);
  await opening;
  assert.equal(interrupted.visible(), true);
  assert.equal(interrupted.calendar.inert, false);
  assert(interrupted.effects.every(({ done }) => done));

  const cancelled = setup();
  const pendingStyle = cancelled.delay(80);
  cancelled.styles(() => pendingStyle);
  const pending = cancelled.request("agenda");
  await cancelled.advance(25);
  cancelled.disable();
  cancelled.finish(true);
  await cancelled.advance(80);
  await pending;
  assert.equal(cancelled.visible(), false);
  assert.equal(cancelled.calendar.inert, false);
  assert(!cancelled.events.some(({ event }) => event === "left starts"));
  assert(cancelled.effects.every(({ done }) => done));

  const retry = setup();
  retry.styles(() => Promise.reject(Error("stylesheet failed")));
  await retry.request("agenda");
  assert.equal(retry.visible(), false);
  assert.equal(retry.tracks.length, 0);
  assert(retry.events.some(({ event }) => event === "stylesheet failed"));
  retry.styles(() => Promise.resolve());
  const retried = retry.request("agenda");
  await retry.advance(1000);
  await retried;
  assert.equal(retry.visible(), true);
  console.log(
    "Shared calendar transitions, single-stage filtered weeks, startup preloading, reversals and sidebar handoff verified in Node.",
  );
}

function verifyAgendaGridReuse() {
  const f = fixture();
  f.app.domain = {};
  for (const file of ["time", "agenda"])
    vm.runInContext(
      fs.readFileSync(
        path.join(root, "assets/js/domain", file + ".js"),
        "utf8",
      ),
      f.context,
    );
  const { time, agenda } = f.app.domain;
  f.context.rules = agenda;
  const { weekDates, weekLabelRange } = vm.runInContext(
    functions("ui/agenda", ["weekDates", "weekNumber", "weekLabelRange"]) +
      "({ weekDates, weekLabelRange });",
    f.context,
  );
  for (const [weeks, anchor, first, last, label] of [
    [1, "2026-12-14", "2026-12-14", "2026-12-20", "w3"],
    [2, "2026-12-14", "2026-12-14", "2026-12-27", "w3-4"],
    [3, "2026-12-14", "2026-12-07", "2026-12-27", "w2-4"],
    [3, "2026-12-20", "2026-12-07", "2026-12-27", "w2-4"],
    [3, "2026-12-01", "2026-11-23", "2026-12-13", "w5-2"],
    [3, "2026-12-31", "2026-12-21", "2027-01-10", "w4-6"],
    [3, "2027-01-01", "2026-12-21", "2027-01-10", "w4-2"],
  ]) {
    const dates = weekDates(weeks, anchor);
    assert.equal(dates.length, weeks * 7);
    assert.equal(dates[0], first);
    assert.equal(dates.at(-1), last);
    if (weeks === 3) assert(dates.slice(7, 14).includes(anchor));
    const range = weekLabelRange(anchor, weeks);
    assert.equal(range.value, label);
    assert.equal(
      range.previousMonth,
      dates[6].slice(0, 7) < anchor.slice(0, 7),
    );
    assert.equal(
      range.nextMonth,
      dates.at(-7).slice(0, 7) > anchor.slice(0, 7),
    );
  }
  const C = time.localDate;
  const state = {};
  const view = {
    month: "2026-12",
    today: "2026-12-01",
    selected: "2026-12-14",
    agendaViewWeeks: 0,
  };
  const renderedMonth = {
    ...view,
    state,
    revision: 1,
    language: f.app.i18n.language,
    last: "2026-12-31",
    gridStart: C("2026-11-30").getTime(),
    gridEnd: C("2027-01-03").getTime(),
    refreshAt: null,
  };
  Object.assign(f.context, {
    C: { localDate: C, agendaWeekStart: agenda.weekStart },
    getState: () => state,
    getView: () => view,
    getRevision: () => 1,
    now: () => new Date(1000),
    renderedMonth,
    batchCalendarStage: null,
  });
  const reuse = vm.runInContext(
    functions("ui/calendar", [
      "monthGridBounds",
      "monthReady",
      "canReuseAgendaGrid",
    ]) + "canReuseAgendaGrid;",
    f.context,
  );
  for (const weeks of [0, 1, 2, 3]) {
    view.agendaViewWeeks = weeks;
    assert(reuse(), "Mode changes inside the month reuse the grid");
  }
  view.agendaViewAnchor = "2026-12-01";
  assert(!reuse(), "The first week needs a preceding row");
  renderedMonth.gridStart = C("2026-11-23").getTime();
  assert(reuse());
  view.agendaViewWeeks = 2;
  assert(!reuse(), "Remove the preceding row when leaving three-week mode");
  renderedMonth.gridStart = C("2026-11-30").getTime();
  assert(reuse());
  view.agendaViewAnchor = "2026-12-31";
  view.agendaViewWeeks = 3;
  assert(!reuse(), "The last week needs a following row");
  renderedMonth.gridEnd = C("2027-01-10").getTime();
  assert(reuse());
  view.agendaViewWeeks = 2;
  assert(reuse(), "Both ranges end on the same Sunday");
  view.agendaViewWeeks = 0;
  assert(!reuse(), "Never expose multiweek overflow in month mode");
  renderedMonth.gridEnd = C("2027-01-03").getTime();
  assert(reuse());
  for (const [key, value] of Object.entries({
    month: "2027-01",
    selected: "2026-12-30",
    revision: 2,
    refreshAt: 999,
    state: {},
    language: "other",
  })) {
    const original = renderedMonth[key];
    renderedMonth[key] = value;
    assert(!reuse(), "Stale grid: " + key);
    renderedMonth[key] = original;
  }
}

async function verifyFilteredWeekTransitions() {
  const code = functions("ui/agenda", [
    "cloneTimetableColumn",
    "weekdayShift",
    "switchWeek",
    "captureWeekLayout",
    "captureWeekdayHeaders",
    "captureWeekChips",
    "animateWeekLayout",
    "planWeekdayHeaders",
    "playWeekTransition",
    "finishWeekTransition",
  ]);
  const timing = functions("motion", ["calendar"]);
  for (const visible of [
    [0, 1, 2, 3, 4],
    [1, 3, 6],
    [],
    [0, 1, 2, 3, 4, 5, 6],
  ]) {
    const f = fixture();
    const weekdays = new f.Node(),
      calendar = new f.Node("div", {}, 50, 600);
    const weekdayLabels = Array.from({ length: 7 }, () => new f.Node("span"));
    weekdays.append(...weekdayLabels);
    const cards = Array.from({ length: 28 }, (_, i) => {
      const node = new f.Node("div", { class: "day" });
      node.dataset.date = String(i);
      return node;
    });
    calendar.append(...cards);
    const batches = [],
      renders = [];
    const model = {
      selected: "2026-12-01",
      agendaViewWeeks: 1,
      state: { agenda: [] },
    };
    const fullRenders = [];
    const settledLayouts = [];
    f.window.getComputedStyle = (node) => {
      assert(!node.hidden, "Do not measure dates outside the displayed week");
      return { display: "flex", opacity: "1" };
    };
    function paint() {
      const weeks = model.agendaViewWeeks;
      const filtered = weeks === 1;
      const width = filtered ? 700 / Math.max(1, visible.length) : 100;
      for (const node of calendar.querySelectorAll(".timetable-bottom-card"))
        node.remove();
      weekdayLabels.forEach((label, i) => {
        label.hidden = filtered && !visible.includes(i);
        label.rect = {
          left: (filtered ? visible.indexOf(i) : i) * width,
          top: 0,
          width: label.hidden ? 0 : width,
        };
      });
      cards.forEach((card, i) => {
        const index = filtered ? visible.indexOf(i) : i % 7;
        card.hidden = index < 0 || (!!weeks && i >= 7 * weeks);
        if (weeks && !card.hidden) card.setAttribute("data-agenda-week", "");
        else card.removeAttribute("data-agenda-week");
        card.rect = {
          left: index * width,
          top: 50 + Math.floor(i / 7) * 150,
          width,
          height: 600 / (weeks || 4),
        };
        if (filtered && !card.hidden) {
          const lower = new f.Node(
            "div",
            { class: "timetable-bottom-card" },
            210,
            440,
          );
          lower.dataset.timetableDate = card.dataset.date;
          lower.rect.left = card.rect.left;
          lower.rect.width = width;
          const scroll = new f.Node("div", { class: "timetable-scroll" });
          scroll.scrollTop = 32;
          const grid = new f.Node("div", { class: "timetable-grid" });
          const event = new f.Node("button", { class: "timetable-event" });
          if (model.agendaViewWeeks === 1) {
            const clone = event.cloneNode.bind(event);
            event.cloneNode = (deep) => {
              assert.notEqual(
                f.context.nextWeeks,
                2,
                "The fortnight has its own event trajectories",
              );
              return clone(deep);
            };
          }
          grid.append(new f.Node("div", { class: "timetable-rule" }), event);
          scroll.append(grid);
          lower.append(scroll);
          calendar.append(lower);
        }
      });
    }
    paint();
    Object.assign(f.context, {
      model,
      weekdays,
      weekdayLabels,
      calendar,
      active: true,
      busy: false,
      workdaysOnly: true,
      weekView: 1,
      weekTransition: null,
      switchingMode: false,
      preparingWeekLayout: false,
      calendarMotion: vm.runInContext("{" + timing + "calendar;}", f.context),
      dayCards: () => cards,
      cardDate: (node) => node.dataset.date,
      weekDates: () =>
        cards
          .slice(0, (model.agendaViewWeeks || 1) * 7)
          .map((n) => n.dataset.date),
      canAnimate: () => true,
      renderedAgendaSource: model.state.agenda,
      rememberView() {},
      renderToolbar() {},
      renderAgendaGrid() {
        renders.push(model.agendaViewWeeks);
        paint();
      },
      syncAgendaCommands() {},
      updateAgendaCount() {},
      renderAgendaContent(options) {
        assert(options.gridOnly);
      },
      actions: {
        canReuseAgendaGrid: () => true,
        finishCalendarNavigation() {},
        render() {
          fullRenders.push(model.agendaViewWeeks);
          renders.push(model.agendaViewWeeks);
          paint();
        },
      },
      changeWeekdayColumns() {
        assert.fail("Do not expand the old week before moving");
      },
      finishTransitions(event, replacing) {
        f.context.finishWeekTransition(replacing);
      },
      agendaLayout: {
        render() {},
        settleText() {},
        capture: () => [],
        planAnimation: () => [],
      },
      weekToFortnightChipPlans: () => [],
      fitMonthCards() {},
      timetable: {
        setContentHidden() {},
        render() {
          settledLayouts.push(model.agendaViewWeeks);
        },
      },
      motion: {
        stop() {},
        animateCalendar(plans) {
          batches.push(plans);
          return plans.map((p) =>
            f.app.ui.animationCompat.animate(p.element, p.frames, p.options),
          );
        },
      },
    });
    vm.runInContext(code, f.context);
    for (const target of [0, 1, 2, 1, 3, 1]) {
      f.context.nextWeeks = target;
      const switching = vm.runInContext(`switchWeek(${target})`, f.context);
      assert.deepEqual(
        renders.splice(0),
        [target],
        "Render the final layout once",
      );
      assert.equal(batches.length, 1, "All surfaces start together");
      const plans = batches.pop();
      const duration = f.context.calendarMotion.duration;
      assert(
        plans.every((p) => !p.options.delay && p.options.duration <= duration),
      );
      assert.equal(plans.filter((p) => weekdays.contains(p.element)).length, 7);
      const days = plans.filter((p) => cards.includes(p.element));
      assert.equal(
        new Set(days.map((p) => p.element)).size,
        days.length,
        "One effect per date",
      );
      for (const { frames, options } of days) {
        const fade = frames.find((frame) => frame.opacity !== undefined);
        if (!fade) continue;
        const move = frames.find((frame) => frame.transform !== undefined);
        assert.equal(options.easing, "linear");
        assert.equal(move.offset, 0);
        assert.equal(fade.offset, 0);
        assert.equal(
          move.easing,
          options.duration === duration
            ? f.context.calendarMotion.easing
            : "ease-in",
        );
        assert.equal(fade.easing, "ease-out");
        assert.equal(frames.at(-1).offset, 1);
      }
      if (target !== 1) {
        const fades = plans.filter((p) => p.retireColumn);
        assert.equal(fades.length, visible.length);
        for (const { element, retireColumn, options } of fades) {
          assert.equal(element.scrollTop, 32);
          assert(retireColumn.querySelector(".timetable-rule"));
          assert.equal(
            !!retireColumn.querySelector(".timetable-event"),
            target !== 2,
          );
          assert.equal(options.duration, duration * 0.3);
          f.effects
            .find((effect) => !effect.done && effect.element === element)
            .finish();
        }
        await flush();
        assert(fades.every((p) => !p.retireColumn.parentElement));
        assert(
          f.context.weekTransition,
          "Date motion continues after the time grid has faded",
        );
      }
      for (const i of visible) {
        const position = plans.find(
          (p) => p.element === cards[i] && p.frames[0].transform,
        );
        assert.equal(
          position.frames.filter((frame) => frame.transform !== undefined)
            .length,
          2,
          "No intermediate seven-column pose",
        );
        assert.equal(position.options.duration, duration);
        assert.equal(
          position.frames.at(-1).height,
          cards[i].rect.height + "px",
        );
      }
      for (const effect of f.effects) if (!effect.done) effect.finish();
      assert.equal(await switching, true);
      assert.equal(weekdays.children.length, 7);
      assert.equal(calendar.querySelector(".agenda-week-return-exits"), null);
      assert.equal(f.context.workdaysOnly, true);
      assert.equal(
        weekdayLabels.filter((n) => !n.hidden).length,
        target === 1 ? visible.length : 7,
      );
    }
    settledLayouts.length = 0;
    const interrupted = vm.runInContext("switchWeek(3)", f.context);
    const reversed = vm.runInContext("switchWeek(1)", f.context);
    assert.deepEqual(renders, [3, 1]);
    assert.equal(batches.length, 2);
    assert.deepEqual(
      settledLayouts,
      [],
      "Skip layout of the interrupted destination",
    );
    for (const effect of f.effects) if (!effect.done) effect.finish();
    assert.equal(await interrupted, false);
    assert.equal(await reversed, true);
    assert.deepEqual(settledLayouts, [1]);
    assert.deepEqual(
      fullRenders,
      [],
      "No workspace render for a warm mode change",
    );
    assert.equal(weekdays.children.length, 7);
    assert.equal(f.context.weekTransition, null);
    assert(cards.every((card) => !card.inert));
    if (visible.length === 7) {
      f.context.workdaysOnly = false;
      f.context.actions.canReuseAgendaGrid = () => false;
      for (const target of [0, 1]) {
        const switching = f.context.switchWeek(target);
        assert(batches.at(-1).every((p) => !p.options.delay));
        for (const effect of f.effects) if (!effect.done) effect.finish();
        assert.equal(await switching, true);
      }
      assert.deepEqual(fullRenders, [0, 1]);
    }
  }
}

async function verifySharedPage() {
  for (const weeks of [0, 1, 2, 3]) {
    for (const narrow of [false, true]) {
      const f = setup({ weeks, narrow, lanes: weeks > 0 });
      for (const entering of [true, false]) {
        const at = entering ? 0 : 1000;
        const originalRect = f.card.rect;
        const originalOpacity = f.card.style.opacity;
        const request = f.toggle(entering);
        await f.advance(at);
        assert.equal(f.panel.inert, true);
        assert.equal(f.calendarFoot.inert, true);
        const pageTracks = () =>
          f.tracks.filter((t) => t.node === f.monthPage && t.at >= at);
        const [exit] = pageTracks();
        assert.equal(exit.at, at);
        assert.equal(exit.options.duration, 180);
        assert.equal(exit.frames.at(-1).opacity, 0);
        assert.equal(
          exit.frames.at(-1).transform,
          entering ? "translateX(-24px)" : "translateX(24px)",
        );
        if (!narrow)
          assert(
            f.events.some((e) => e.event === "left starts" && e.at === at),
          );
        if (entering && weeks <= 1)
          assert(f.events.some((e) => e.event === "date index" && e.at === at));
        const firstRow = entering ? f.dayRows[0] : f.listRow;
        assert(f.tracks.some((t) => t.node === firstRow && t.at === at));
        await f.advance(at + 179);
        assert.equal(f.card.rect, originalRect);
        assert.equal(f.card.style.opacity, originalOpacity);
        assert.equal(f.visible(), !entering);
        assert(f.attendanceContent.every((n) => n.hidden === !entering));
        await f.advance(at + 180);
        assert.equal(f.visible(), entering);
        assert(f.attendanceContent.every((n) => n.hidden === entering));
        assert(!f.monthPage.classList.contains("is-workspace-leaving"));
        const [, entry] = pageTracks();
        assert.equal(entry.at, at + 180);
        assert.equal(entry.options.duration, 260);
        assert.equal(entry.frames[0].opacity, 0);
        assert.equal(
          entry.frames[0].transform,
          entering ? "translateX(24px)" : "translateX(-24px)",
        );
        assert.equal(entry.frames.at(-1).opacity, 1);
        await f.advance(at + 1000);
        await request;
        assert.equal(pageTracks().length, 2);
        assert(!f.tracks.some((t) => f.calendar.contains(t.node)));
        assert.equal(f.panel.inert, false);
        assert.equal(f.calendarFoot.inert, false);
        assert.equal(f.list.hidden, !entering);
        assert(
          f.agenda.every(
            (node) => node.hidden === !entering && node.scrollTop === 17,
          ),
        );
      }
    }
  }
  const f = setup({ weeks: 1 });
  const open = f.toggle(true);
  await f.advance(45);
  const back = f.toggle(false);
  await f.advance(1000);
  await Promise.all([open, back]);
  assert(!f.visible() && !f.panel.inert);
  assert(!f.events.some((e) => e.event === "agenda committed"));
  assert(
    f.tracks.some(
      (t) =>
        t.node === f.monthPage && t.at === 45 && t.frames.at(-1).opacity === 1,
    ),
  );
  f.document.hidden = true;
  await f.toggle(true);
  assert(f.visible() && !f.panel.inert);
}

async function verifyDraftAndDrawerReversal() {
  const f = setup();
  const first = f.toggle(true);
  await f.advance(1000);
  await first;
  f.context.form.isOpen = true;
  f.allowLeaving(false);
  f.listRow.focus();
  await f.toggle(false);
  assert(f.visible());
  assert.equal(
    f.draftsDiscarded(),
    0,
    "Refusing to discard keeps the agenda draft",
  );
  assert.equal(f.document.activeElement, f.listRow);

  f.allowLeaving(true);
  f.holdDrawerExit();
  const closing = f.toggle(false);
  await f.advance(1180);
  assert.equal(f.visible(), false);
  assert.equal(
    f.draftsDiscarded(),
    0,
    "The form waits for the sidebar handoff",
  );
  const reopening = f.toggle(true);
  await f.advance(1360);
  assert(
    f.visible(),
    "Reversal must release the drawer's pending exit promptly",
  );
  await f.advance(2000);
  await Promise.all([closing, reopening]);
  assert.equal(f.draftsDiscarded(), 0);
  assert(f.context.form.isOpen);
  assert.equal(f.calendar.inert, false);
  assert.equal(f.calendar.getAttribute("aria-busy"), null);
}

function verifyBootWarmup() {
  const boot = fs.readFileSync(path.join(root, "assets/js/boot.js"), "utf8");
  for (const development of [false, true]) {
    const files = [];
    let connected = false;
    const pending = new Promise(() => {});
    const load = (file) => {
      assert(
        connected,
        "The deferred owner must take over the early theme before loading the workspace",
      );
      files.push(file);
      return pending;
    };
    vm.runInNewContext(boot, {
      AbortController,
      document: { querySelector: () => null },
      window: { addEventListener() {} },
      WorkTimeApp: {
        isDevelopmentEnabled: () => development,
        ui: {
          theme: {
            connect() {
              connected = true;
            },
          },
        },
        services: { assets: { script: load, style: load } },
      },
    });
    assert.deepEqual(files, [
      "assets/js/ui/workspace-file.min.css",
      "assets/js/ui/workspace-file.min.js",
    ]);
  }
}

function verifyRetainedMonthCards() {
  const f = fixture();
  const dates = ["2026-11-30", "2026-12-01"];
  const calendar = new f.Node("div");
  const adjacent = new f.Node("div", { class: "day" });
  const day = new f.Node("div", { class: "day" });
  const kind = new f.Node("span", { class: "daykind" });
  const items = new f.Node("div", { class: "agenda-card-items" });
  adjacent.dataset.previewDate = dates[0];
  day.dataset.date = dates[1];
  kind.textContent = "Rest day";
  adjacent.append(items);
  day.append(kind);
  calendar.append(adjacent, day);
  f.Node.prototype.prepend = function (node) {
    node.remove();
    node.parentElement = this;
    this.children.unshift(node);
  };
  for (const card of [adjacent, day])
    card.toggleAttribute = (name, active) =>
      active ? card.setAttribute(name, "") : card.removeAttribute(name);
  const model = {
    month: "2026-12",
    today: dates[1],
    selected: dates[1],
    state: { days: { [dates[1]]: { plannedOvertime: true } } },
  };
  f.app.domain = { calendar: { calendarInfo: () => ({ work: false }) } };
  f.app.data = {};
  f.run("assets/js/locales/runtime/zh-CN.js");
  f.app.i18n.t = (key) => f.app.data.locales["zh-CN"][key] ?? key;
  f.app.i18n.date = String;
  f.app.ui.native = { createElement: (tag) => new f.Node(tag) };
  let scans = 0;
  Object.assign(f.context, {
    active: true,
    weekView: 0,
    model,
    calendar,
    dayKindLabels: new WeakMap(),
    weekdays: new f.Node("div"),
    weekdayLabels: [],
    showWorkdaySwitch() {},
    workdaySwitch: new f.Node("button"),
    workdaysOnly: false,
    weekDates: () => dates,
    dayCards() {
      scans++;
      return [adjacent, day];
    },
    cardDate: (card) => card.dataset.date || card.dataset.previewDate,
  });
  vm.runInContext(
    "let monthCardLayout;" +
      functions("ui/agenda", [
        "t",
        "monthCardsKey",
        "agendaPreviewButton",
        "setAgendaDayKind",
        "applyRetainedMonthCards",
        "applyWeekLayout",
      ]) +
      "applyWeekLayout();",
    f.context,
  );
  const button = adjacent.querySelector(".agenda-week-select");
  assert(button);
  assert.equal(kind.textContent, "计划加班");
  f.context.active = false;
  assert(vm.runInContext("applyRetainedMonthCards()", f.context));
  assert.equal(kind.textContent, "Rest day");
  f.context.active = true;
  model.calendarSelected = dates[0];
  assert(vm.runInContext("applyRetainedMonthCards()", f.context));
  assert.equal(kind.textContent, "计划加班");
  assert(button === adjacent.querySelector(".agenda-week-select"));
  assert(items === adjacent.querySelector(".agenda-card-items"));
  assert.equal(button.getAttribute("aria-pressed"), "true");
  assert.equal(scans, 1, "Warm round trip does not rescan date cells");
}

function verifyMonthLayout() {
  const f = fixture();
  f.app.domain = {};
  f.run("assets/js/domain/time.js");
  f.run("assets/js/domain/agenda.js");
  f.app.i18n.date = String;
  f.app.i18n.number = String;
  f.Node.prototype.replaceChildren = function (...nodes) {
    for (const node of [...this.children]) node.remove();
    this.append(...nodes);
  };
  const calendar = new f.Node("div");
  f.workspace.append(calendar);
  const dates = Array.from({ length: 42 }, (_, index) =>
    new Date(Date.UTC(2026, 9, 26 + index)).toISOString().slice(0, 10),
  );
  const cards = dates.map((date, index) => {
    const card = new f.Node(
      "div",
      { class: "day" },
      Math.floor(index / 7) * 140,
      140,
    );
    card.dataset.date = date;
    const header = new f.Node("div", { class: "daytop" });
    header.offsetTop = 0;
    header.offsetHeight = 30;
    Object.assign(card, {
      offsetLeft: (index % 7) * 100,
      offsetTop: Math.floor(index / 7) * 140,
      offsetHeight: 140,
    });
    Object.defineProperty(card, "offsetWidth", { value: 100 });
    card.append(header);
    calendar.append(card);
    return card;
  });
  const query = calendar.querySelectorAll.bind(calendar);
  calendar.querySelectorAll = (selector) =>
    selector === ":scope > .day" ? cards : query(selector);
  const rules = { ...f.app.domain.agenda, segments: () => [] };
  const archive = [{ date: "2024-05-01", endDate: "2024-05-05" }];
  let styleReads = 0;
  Object.assign(f.context, {
    rules,
    archive,
    dates,
    AbortController,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
    },
    getComputedStyle() {
      styleReads++;
      return {
        display: "block",
        paddingLeft: "4",
        paddingRight: "4",
        rowGap: "4",
        getPropertyValue: () => "2",
      };
    },
  });
  f.app.domain.agenda = rules;
  f.run("assets/js/ui/agenda-layout.js");
  vm.runInContext(functions("ui/agenda", ["visibleMonthItems"]), f.context);
  const visible = () =>
    vm.runInContext("visibleMonthItems(archive, dates)", f.context);
  const state = {
    active: true,
    weeks: 0,
    items: visible(),
    selectedDate: dates[0],
  };
  const layout = f.app.ui.createAgendaLayout({
    calendar,
    getState: () => state,
  });
  layout.render();
  assert.equal(styleReads, 0, "Historical spans do not activate lanes");
  archive.push({ date: "2026-10-30", endDate: "2026-11-02" });
  state.items = visible();
  assert.equal(state.items.length, 1);
  layout.render();
  assert(calendar.classList.contains("agenda-lane-view"));
  assert(styleReads > 0);
  const reads = styleReads;
  state.active = false;
  layout.render();
  state.active = true;
  layout.restoreMonth();
  layout.render();
  assert.equal(
    styleReads,
    reads,
    "Retained weekly lanes skip geometry on return",
  );
  layout.invalidateMonth();
  layout.render();
  assert(styleReads > reads);
  state.active = false;
  state.weeks = 1;
  layout.render();
  assert.equal(calendar.querySelector(".agenda-week-layers"), null);
  let heightReads = 0;
  const more = new f.Node("button");
  more.hidden = true;
  const chips = Array.from({ length: 10 }, () => ({
    hidden: false,
  }));
  more.getBoundingClientRect = () =>
    assert.fail("Do not measure a moving card");
  const host = {
    clientHeight: 100,
    querySelectorAll: () => chips,
    querySelector: () => more,
  };
  const fittedHosts = new WeakSet();
  Object.assign(f.context, {
    disposed: false,
    active: true,
    weekView: 0,
    weekTransition: null,
    preparingWeekLayout: false,
    fittedHosts,
    observedHosts: new Set([host]),
    t: (_, { count }) => String(count),
  });
  f.window.getComputedStyle = (node) => {
    if (node === host) return { rowGap: "3" };
    heightReads++;
    return { height: "22px" };
  };
  vm.runInContext(
    functions("ui/agenda", ["fitMonthCards"]) +
      "fitMonthCards(); fitMonthCards();",
    f.context,
  );
  assert.equal(heightReads, 11, "A warm fit reuses the measured result");
  assert.equal(more.textContent, "7+");
  assert.equal(chips.filter(({ hidden }) => !hidden).length, 3);
  fittedHosts.delete(host);
  host.clientHeight = 55;
  vm.runInContext("fitMonthCards();", f.context);
  assert.equal(more.textContent, "9+");
  assert.equal(chips.filter(({ hidden }) => !hidden).length, 1);
}

function fail(error) {
  console.error(error);
  process.exitCode = 1;
}
let completed = false;
process.once("beforeExit", () => {
  if (!completed) fail(Error("Agenda verification stopped before settling"));
});
verify()
  .catch(fail)
  .finally(() => {
    completed = true;
  });
