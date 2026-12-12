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

const monthFunctions = functions("ui/agenda", [
  "setActive",
  "isMonthModeSwitch",
  "revealModeContent",
  "monthCardStyleProperties",
  "captureMonthModeCards",
  "animateMonthModeCards",
  "stopOutgoing",
  "captureContent",
  "revealContent",
  "visibleContent",
  "stopIncoming",
  "revealIncoming",
  "syncAgendaEditor",
  "monthPaintKey",
  "stageAgendaMonth",
  "paintMonthCalendar",
  "monthMode",
  "switchAgendaMode",
]);
const entryFunctions = functions("ui/agenda-entry", [
  "restoreToolbarStyle",
  "prepareToolbarStyle",
  "paintToolbarControl",
  "finishContextToolbar",
  "renderContextToolbar",
  "viewSelectionDelay",
  "loadAgendaScript",
  "loadAgendaStyle",
  "loadAgendaView",
  "prepareAgenda",
  "savedView",
  "load",
  "warm",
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
  unprepared = false,
  weeks = 0,
  lanes = false,
  saved = null,
} = {}) {
  const f = fixture();
  if (process.argv.includes("--published")) {
    f.run("assets/js/ui/agenda-feature.min.js");
  } else {
    f.run("assets/js/ui/agenda-view-rules.js");
    f.run("assets/js/ui/agenda-month-mode.js");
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
  const calendar = add(f.workspace, { id: "calendar" });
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
  const cardQuery = card.querySelectorAll.bind(card);
  card.querySelectorAll = (selector) =>
    selector === ":scope > .agenda-card-items:not(.agenda-content-outgoing)"
      ? lanes
        ? []
        : agenda
      : cardQuery(selector);
  calendar.querySelectorAll = (selector) => {
    if (selector.includes(":has(")) return agenda;
    if (selector.includes(".agenda-week-layers")) return lanes ? agenda : [];
    return [card];
  };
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
  f.app.ui.motion.animateCalendar = vm.runInContext(
    functions("motion", ["animateCalendar"]) + "animateCalendar;",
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
    summaryPage: {},
    agendaDrag: null,
    animationCompat: f.app.ui.animationCompat,
    motion: f.app.ui.motion,
    calendarMotion: f.app.ui.motion.calendar,
    changeSidebar: (page, commit) =>
      f.app.ui.rightSidebarMotion.run(page, commit),
    captureWeekLayout: () => ({}),
    finishWeekNavigation() {},
    finishWeekTransition() {},
    contentSelector: ".daytime, .dayhours, .day-footer",
    animateWeekLayout(_layout, { revealTimetable }) {
      assert.equal(revealTimetable, false);
      assert.equal(calendar.dataset.agendaContentPending, "true");
      log("week cards start");
      return delay(520).then(() => true);
    },
    isDevelopmentEnabled: () => development,
    canAnimate: () => !f.document.hidden,
    form: {
      canLeave: () => mayLeave,
      discard() {
        discarded++;
      },
    },
    hasPreparedAgendaMonth: () => !unprepared,
    *renderAgendaContent(_narrow, staged, cardRects) {
      if (staged) assert.equal(cardRects.get(card), agendaRect);
      log("first week prepared");
      if (staged) yield;
      log("second week prepared");
    },
    clock: { today: () => "2026-12-01" },
    actions: {
      finishCalendarNavigation() {},
      finishSidebarNavigation() {
        log("finish left");
      },
      showAgendaSidebar(destination, { handoff }) {
        log("left starts");
        return handoff.then((committed) =>
          log(committed ? "left enters" : "left cancelled"),
        );
      },
      render(options) {
        if (weeks) assert.equal(options.deferEditor, true);
        else {
          assert.equal(options.reuseCalendarSurface, true);
          assert.equal(options.animateCalendarContent, false);
        }
        const active = readMode();
        log(active ? "agenda committed" : "attendance committed");
        for (const field of attendanceContent) field.hidden = active;
        card.rect = active ? agendaRect : attendanceRect;
        card.style.opacity = active ? "1" : "0.4";
        for (const host of agenda) host.hidden = !active;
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
      cancelExit() {},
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
    `let weekView = ${weeks};` +
      "let active = false, disposed = false, busy = false, switchingMode = false, auxiliaryOpen = false;" +
      "let workdaysOnly = false, showAllForMode = false, preparingWeekLayout = false;" +
      "let deferredAgendaSidebar = null, pendingWeekModeContent = null;" +
      "let toolbarShown, toolbarWanted, toolbarHandoff, toolbarTask, toolbarAnimation, toolbarDividerAnimation, toolbarStarted, toolbarSequence = 0;" +
      "const toolbarStyles = new WeakMap(), incoming = new Map(), outgoing = new Map(), snapshotScroll = new WeakMap(), scope = new AbortController();" +
      "let controller, loading, requested, attendanceAnalysis, yearModeWanted, selection = Promise.resolve();",
    f.context,
  );
  vm.runInContext(
    entryFunctions +
      monthFunctions +
      'const agendaController = { bind: mountAgenda, isMonthModeSwitch, selectView(view) { return weekView ? switchAgendaMode() : monthMode.request(view === "agenda"); } };' +
      "renderContextToolbar(toolbarControls.attendance);",
    f.context,
  );
  renderCalendar = () =>
    vm.runInContext(
      "syncAgendaEditor(); renderContextToolbar(toolbarControls[active ? 'agenda' : 'attendance'])",
      f.context,
    );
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
    agendaTool,
    calendar,
    card,
    hours,
    attendanceContent,
    menu,
    trigger,
    currentTrigger: () => agendaTrigger,
    listRow,
    day,
    list,
    visible: readMode,
    bind: () => vm.runInContext("bind()", f.context),
    warm: () =>
      vm.runInContext("warm(new AbortController().signal)", f.context),
    request: (view) =>
      vm.runInContext(
        `selectWorkspaceView(${JSON.stringify(view)})`,
        f.context,
      ),
    toggle: (target) =>
      vm.runInContext(`monthMode.request(${target})`, f.context),
    finish: (cancel) =>
      vm.runInContext(`monthMode.finish(${cancel})`, f.context),
    holdDrawerExit: () => {
      drawerExit = Promise.withResolvers();
    },
    allowLeaving: (value) => {
      mayLeave = value;
    },
    draftsDiscarded: () => discarded,
    holdSidebar: (milliseconds) =>
      f.app.ui.rightSidebarMotion.run("dayEditor", () => {}, {
        ready: delay(milliseconds),
      }),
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
  verifyRetainedMonthCards();
  await verifyMonthExit();
  await verifyRequestCancellation();
  await verifyDraftAndDrawerReversal();
  const warm = setup();
  warm.hours.focus();
  const task = warm.request("agenda");
  await warm.advance(0);
  assert(
    warm.document.activeElement === warm.menu,
    "Focus returns to the menu",
  );
  assert.equal(warm.calendar.inert, true);
  assert.deepEqual(
    warm.events.map(({ event }) => event),
    ["style", "left starts", "agenda committed", "left enters"],
  );
  assert.equal(warm.visible(), true);
  assert.equal(warm.day.hidden, false);
  assert.equal(warm.list.hidden, true);
  const monthTrack = warm.tracks.find(({ node }) => node === warm.card);
  assert.equal(monthTrack.at, 0);
  assert.equal(monthTrack.frames[0].opacity, "0.4");
  assert.equal(monthTrack.frames[1].opacity, "1");
  assert.match(
    monthTrack.frames[0].transform,
    /^translate\(0px, 20px\) scale\(1.25, /,
  );
  assert.equal(monthTrack.frames[1].transform, "none");
  assert.equal(warm.calendar.dataset.agendaContentPending, "true");
  assert(!warm.tracks.some(({ node }) => warm.agenda.includes(node)));
  assert.deepEqual(
    warm.tracks
      .filter(({ node }) => warm.dayRows.includes(node))
      .map(({ at, options }) => [at, options.duration, options.delay]),
    warm.dayRows.map((_, index) => [0, 180, index * 20]),
  );
  const morphEnd = monthTrack.options.duration;
  const sidebarHandoff = 180 + (warm.dayRows.length - 1) * 20;
  await warm.advance(sidebarHandoff - 1);
  assert.equal(warm.day.hidden, false);
  assert.equal(warm.list.hidden, true);
  await warm.advance(sidebarHandoff);
  assert.equal(warm.day.hidden, true);
  assert.equal(warm.list.hidden, false);
  await warm.advance(morphEnd - 1);
  assert(!warm.tracks.some(({ node }) => warm.agenda.includes(node)));
  await warm.advance(morphEnd);
  assert.equal(warm.calendar.dataset.agendaContentPending, undefined);
  assert.deepEqual(
    warm.tracks
      .filter(({ node }) => warm.agenda.includes(node))
      .map(({ at, frames }) => [
        at,
        ...Array.from(frames, (frame) => frame.opacity),
      ]),
    warm.agenda.map(() => [morphEnd, 0, 1]),
  );
  assert.equal(warm.calendar.inert, true);
  const switchBackAt = Math.max(
    morphEnd + warm.app.ui.motion.calendar.contentDuration,
    sidebarHandoff + 260,
  );
  await warm.advance(switchBackAt);
  assert.equal(warm.calendar.inert, false);

  const queued = setup();
  const earlierSidebar = queued.holdSidebar(850);
  const queuedSwitch = queued.request("agenda");
  await queued.advance(0);
  assert(
    queued.tracks.some(({ node, at }) => node === queued.card && at === 0),
  );
  await queued.advance(morphEnd);
  assert(
    queued.tracks.some(
      ({ node, at }) => node === queued.agenda[0] && at === morphEnd,
    ),
  );
  assert.equal(await earlierSidebar, false);
  await queued.advance(1800);
  await Promise.all([earlierSidebar, queuedSwitch]);
  assert.equal(queued.list.hidden, false);

  const weekly = setup({ weeks: 1 });
  const earlierWeekSidebar = weekly.holdSidebar(850);
  const weekEntry = weekly.request("agenda");
  await weekly.advance(0);
  assert(
    weekly.events.some(
      ({ event, at }) => event === "week cards start" && at === 0,
    ),
  );
  assert.equal(weekly.calendar.dataset.agendaContentPending, "true");
  await weekly.advance(519);
  assert(!weekly.tracks.some(({ node }) => weekly.agenda.includes(node)));
  await weekly.advance(520);
  assert(
    weekly.tracks.some(
      ({ node, at }) => node === weekly.agenda[0] && at === 520,
    ),
  );
  await weekly.advance(1700);
  await Promise.all([earlierWeekSidebar, weekEntry]);
  assert.equal(weekly.list.hidden, false);

  const gridFirst = setup({ unprepared: true });
  const staged = gridFirst.request("agenda");
  await gridFirst.advance(0);
  assert.equal(gridFirst.visible(), true);
  assert.equal(gridFirst.calendar.getAttribute("aria-busy"), "true");
  assert(
    gridFirst.tracks.some(
      ({ node, at }) => node === gridFirst.card && at === 0,
    ),
  );
  assert(
    gridFirst.tracks.some(
      ({ node, at }) => node === gridFirst.dayRows[0] && at === 0,
    ),
  );
  assert(!gridFirst.events.some(({ event }) => event.endsWith("prepared")));
  await gridFirst.advance(16);
  gridFirst.frame();
  assert(!gridFirst.events.some(({ event }) => event.endsWith("prepared")));
  await gridFirst.advance(32);
  gridFirst.frame();
  assert(
    gridFirst.events.some(
      ({ event, at }) => event === "first week prepared" && at === 32,
    ),
  );
  assert(
    !gridFirst.events.some(({ event }) => event === "second week prepared"),
  );
  await gridFirst.advance(48);
  gridFirst.frame();
  await flush();
  assert.equal(gridFirst.calendar.getAttribute("aria-busy"), null);
  assert.equal(gridFirst.calendar.dataset.agendaContentPending, "true");
  assert(!gridFirst.tracks.some(({ node }) => gridFirst.agenda.includes(node)));
  await gridFirst.advance(morphEnd);
  assert(
    gridFirst.tracks.some(
      ({ node, at }) => node === gridFirst.agenda[0] && at === morphEnd,
    ),
  );
  assert.equal(gridFirst.calendar.getAttribute("aria-busy"), null);
  await gridFirst.advance(800);
  await staged;
  assert.equal(gridFirst.calendar.inert, false);

  const stopped = setup({ unprepared: true });
  const stopping = stopped.request("agenda");
  await stopped.advance(0);
  stopped.finish(false);
  await stopping;
  assert.equal(stopped.frames.size, 0);
  assert.equal(stopped.calendar.getAttribute("aria-busy"), null);
  assert.equal(stopped.calendar.dataset.agendaContentPending, undefined);
  assert.equal(stopped.calendar.inert, false);
  assert.equal(
    warm.tracks.find(({ node }) => node === warm.listRow).at,
    sidebarHandoff,
  );
  assert.equal(warm.stats().cloned, 0);
  warm.toggle(false);
  warm.toggle(true);
  warm.toggle(false);
  await warm.advance(1500);
  await task;
  assert.deepEqual(
    warm.events.filter(({ event }) => event.endsWith("committed")),
    [
      { event: "agenda committed", at: 0 },
      { event: "attendance committed", at: switchBackAt },
    ],
  );
  assert.deepEqual(
    warm.tracks
      .filter(({ node }) => node === warm.calendar || node === warm.card)
      .map(({ at }) => at),
    [0],
  );
  assert(
    warm.tracks.some(
      ({ node, at }) => node === warm.hours && at === switchBackAt,
    ),
  );
  assert.equal(warm.visible(), false);
  assert.equal(warm.calendar.inert, false);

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
    startup.tracks.some(({ node, at }) => node === startup.card && at === 180),
  );
  await startup.advance(1200);
  await firstReadyClick;
  assert(
    startup.viewLoads() > 0,
    "Opening agenda waits for its React renderers",
  );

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
      ({ event, at }) => event === "agenda committed" && at === 180,
    ),
  );
  assert(!cold.events.some(({ event }) => event.startsWith("left")));

  const interrupted = setup();
  const opening = interrupted.request("agenda");
  await interrupted.advance(25);
  interrupted.finish(false);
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
    "Startup preloading, immediate first-click morph, preparation during morph and sidebar-independent fade verified in Node.",
  );
}

async function verifyDraftAndDrawerReversal() {
  const f = setup();
  const first = f.toggle(true);
  await f.advance(1000);
  await first;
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
  await f.advance(1000);
  assert.equal(f.visible(), false);
  assert.equal(
    f.draftsDiscarded(),
    0,
    "The form waits for the sidebar handoff",
  );
  const reopening = f.toggle(true);
  await f.advance(1000);
  assert(
    f.visible(),
    "Reversal must release the drawer's pending exit promptly",
  );
  await f.advance(2000);
  await Promise.all([closing, reopening]);
  assert.equal(f.calendar.inert, false);
  assert.equal(f.calendar.getAttribute("aria-busy"), null);
}

async function verifyRequestCancellation() {
  const f = setup({ unprepared: true });
  const staleStyle = Promise.withResolvers();
  const latestStyle = Promise.withResolvers();
  f.styles(() => staleStyle.promise);
  const first = f.toggle(true);
  assert.equal(
    f.toggle(true),
    first,
    "Identical requests share the running task",
  );
  await f.advance(0);
  assert.equal(f.events.filter(({ event }) => event === "style").length, 1);

  f.finish(true);
  await f.advance(0);
  assert.equal(vm.runInContext("monthMode.task", f.context), null);
  await first;
  assert.equal(f.visible(), false);

  f.styles(() => latestStyle.promise);
  f.hours.focus();
  const reopened = f.toggle(true);
  await f.advance(16);
  staleStyle.reject(Error("stale style request"));
  await f.advance(32);
  assert(!f.events.some(({ event }) => event === "stale style request"));
  assert.equal(f.visible(), false);
  latestStyle.resolve();
  await f.advance(48);
  assert.equal(f.document.activeElement, f.menu);
  assert.equal(f.calendar.getAttribute("aria-busy"), "true");
  assert.equal(f.calendar.dataset.agendaMonthSwitch, "true");

  const closing = f.toggle(false);
  await f.advance(48);
  await f.advance(1000);
  await Promise.all([reopened, closing]);
  assert.equal(f.visible(), false);
  assert.equal(f.document.activeElement, f.menu);
  assert.equal(f.frames.size, 0);
  assert.equal(f.calendar.getAttribute("aria-busy"), null);
  assert.equal(f.calendar.dataset.agendaContentPending, undefined);
  assert.equal(f.calendar.dataset.agendaMonthSwitch, undefined);
  assert.equal(f.calendar.inert, false);
  assert(f.effects.every(({ done }) => done));
  assert.equal(vm.runInContext("monthMode.transition", f.context), null);
  assert.equal(vm.runInContext("monthMode.task", f.context), null);
}

async function verifyMonthExit() {
  for (const lanes of [false, true]) {
    for (const narrow of [false, true]) {
      const f = setup({ lanes, narrow });
      const opening = f.request("agenda");
      await f.advance(1000);
      await opening;
      const closing = f.request("calendar");
      await f.advance(1000);
      assert.equal(f.visible(), false);
      assert(f.agenda.every((node) => node.hidden));
      const entries = f.tracks.filter(
        ({ node, at }) => at === 1000 && f.attendanceContent.includes(node),
      );
      assert.equal(entries.length, f.attendanceContent.length);
      for (const { frames, options } of entries) {
        assert.deepEqual(
          Array.from(frames, ({ opacity }) => opacity),
          [0, 1],
        );
        assert(frames.every((frame) => frame.transform === undefined));
        assert.equal(options.delay, 0);
        assert.equal(options.duration, 300);
        assert.equal(options.fill, "both");
      }
      assert(!f.tracks.some(({ node }) => node === f.calendar));
      const exits = f.tracks.filter(({ node }) =>
        node.classList.contains("agenda-content-outgoing"),
      );
      assert.equal(exits.length, f.agenda.length);
      for (const { node, at, frames, options } of exits) {
        assert.equal(at, 1000, "Agenda exit starts with the mode switch");
        assert.deepEqual(
          Array.from(frames, ({ opacity, transform }) => [opacity, transform]),
          [
            [1, "none"],
            [0, "none"],
          ],
        );
        assert.equal(options.duration, 200);
        assert.equal(node.style.display, "flex");
        assert.equal(node.scrollTop, 17);
        assert.equal(node.inert, true);
        assert.equal(node.getAttribute("aria-hidden"), "true");
        assert.equal(f.calendar.contains(node), true);
      }
      await f.advance(1199);
      assert(exits.every(({ node }) => f.calendar.contains(node)));
      await f.advance(1200);
      assert(exits.every(({ node }) => !f.calendar.contains(node)));
      await f.advance(2000);
      await closing;
      assert.equal(f.calendar.inert, false);

      const reopening = f.request("agenda");
      await f.advance(3000);
      await reopening;
      const interrupted = f.request("calendar");
      await f.advance(3025);
      const interruptedExits = f.tracks.filter(
        ({ node, at }) =>
          at === 3000 && node.classList.contains("agenda-content-outgoing"),
      );
      assert.equal(interruptedExits.length, f.agenda.length);
      const reversal = f.request("agenda");
      await f.advance(3025);
      assert(interruptedExits.every(({ node }) => !f.calendar.contains(node)));
      await f.advance(4500);
      await Promise.all([interrupted, reversal]);
      assert.equal(f.visible(), true);
      assert.equal(f.calendar.inert, false);
      assert(f.effects.every(({ done }) => done));
    }
  }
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
    showAllForMode: false,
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
  const cardRects = new Map(
    cards.map((card) => [card, card.getBoundingClientRect()]),
  );
  for (const card of cards)
    card.getBoundingClientRect = () =>
      assert.fail("Use the captured target ribbon bounds");
  assert(Array.from(layout.renderRows({ cardRects, staged: true })).length > 0);
  assert(styleReads > reads, "Layout invalidation remeasures the frame");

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
