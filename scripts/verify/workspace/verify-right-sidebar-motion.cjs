"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");

async function verifySettingsNotice() {
  const f = fixture();
  const button = new f.Node("button", { id: "pageSettingsOpen" });
  f.workspace.append(button);
  f.document.body = f.workspace;
  Object.assign(f.context, {
    HTMLElement: f.Node,
    innerWidth: f.window.innerWidth,
    innerHeight: f.window.innerHeight,
  });
  f.run("assets/js/controllers/secondary.js");
  const manager = f.app.ui.secondaryControllers;
  const load = Promise.withResolvers();
  f.app.services = { assets: { script: () => load.promise } };
  f.app.ui.native = { createElement: f.document.createElement };
  f.app.ui.secondary = {};
  for (const name of ["settings", "personal"]) {
    manager.register(name, {});
    f.app.ui.secondary[name] = () => ({ bind() {} });
  }
  const status = () =>
    f.workspace.querySelector(".notice")?.dataset.secondaryStatus;
  let opened = 0;
  const open = () => manager.deferSettings(() => opened++);
  open();
  assert.equal(button.getAttribute("aria-busy"), "true");
  f.advance(299);
  assert.equal(status(), undefined);
  assert.equal(manager.cancelSettings(), true);
  f.advance(300);
  assert.equal(status(), undefined);
  assert.equal(button.hasAttribute("aria-busy"), false);
  open();
  f.advance(300);
  assert.equal(status(), "loading");
  manager.cancelSettings();
  assert.equal(status(), undefined);
  open();
  load.reject(Error("Offline"));
  await new Promise(setImmediate);
  assert.equal(status(), "failed");
  f.advance(300);
  assert.equal(status(), "failed");
  f.app.services.assets.script = () => Promise.resolve();
  f.workspace.querySelector(".notice button").onclick();
  assert.equal(status(), undefined);
  await new Promise(setImmediate);
  assert.equal(opened, 1);
  f.advance(300);
  assert.equal(status(), undefined);
  assert.equal(button.hasAttribute("aria-busy"), false);
}

async function verify() {
  await verifySettingsNotice();
  const f = fixture();
  const { timing } = f.app.ui.sidebarRowMotion;
  const add = (parent, id, className, top = 100, height = 24) => {
    const node = new f.Node("div", { id, class: className }, top, height);
    parent.append(node);
    return node;
  };
  f.document.defaultView = f.window;
  f.document.documentElement = new f.Node("html");
  const getComputedStyle = vm.runInContext("getComputedStyle", f.context);
  f.window.getComputedStyle = (node) => ({
    ...getComputedStyle(node),
    visibility: node.style.visibility ?? "visible",
    translate: node.style.translate ?? "none",
  });
  let observe;
  f.window.MutationObserver = class {
    constructor(callback) {
      observe = callback;
    }
    observe() {}
    disconnect() {
      observe = null;
    }
  };
  const preference = { matches: false };
  f.window.matchMedia = () => preference;
  const editor = add(f.workspace, "", "editor", 0, 660);
  const heading = add(editor, "sidebarHeader", "sidebar-header", 0);
  const content = add(editor, "sidebarContent", "sidebar-content", 70, 450);
  const functions = add(editor, "sidebarFunctions", "sidebar-functions", 520);
  const scrollport = add(content, "", "editor-content", 75, 420);
  scrollport.style.overflowY = "auto";
  const day = add(scrollport, "dayEditor", "", 75, 420);
  const dayRows = Array.from({ length: 6 }, (_, i) =>
    add(day, "", "day-data-section", 100 + 35 * i),
  );
  add(dayRows[0], "", "day-data-section", 105);
  add(day, "", "day-data-section", 505);
  const batch = add(scrollport, "batchBar", "", 75, 420);
  const batchForm = add(batch, "batchForm", "", 75, 420);
  const batchRow = add(batchForm, "", "", 90, 36);
  const batchSwitcher = add(batchRow, "batchMode", "", 90);
  const batchBody = add(batchForm, "batchInputSection", "", 175, 300);
  const direct = add(batchBody, "batchDirectFields", "", 180);
  const templates = add(batchBody, "batchDirectTemplates", "", 230);
  const overtimeFields = add(batchBody, "batchOvertimeFields", "", 180);
  add(overtimeFields, "batchFillStart", "", 180);
  add(overtimeFields, "batchCalcOvertime", "", 180);
  const submit = add(batchBody, "", "batch-footer", 400, 56);
  const submitContinue = add(submit, "batchSubmitContinue", "", 400);
  add(submit, "batchSave", "", 432);
  function batchMode(mode) {
    batchForm.dataset.inputMode = mode;
    direct.hidden = templates.hidden = mode === "overtime";
    overtimeFields.hidden = mode !== "overtime";
    submitContinue.style.visibility =
      mode === "overtime" ? "hidden" : "visible";
  }
  batchMode("direct");
  const year = add(scrollport, "yearAnalysisSidebar", "", 75, 420);
  const yearRow = add(year, "", "year-report-card");
  const analysis = add(scrollport, "analysisSidebar", "", 75, 420);
  const analysisRow = add(analysis, "", "analysis-sidebar-section");
  const settings = add(content, "settingsPane", "", 75, 420);
  const switcher = add(settings, "", "settings-option-bar", 80);
  const general = add(settings, "pageSettingsPane", "", 105, 390);
  const generalRow = add(add(general, "", "page-settings-body"), "", "field");
  const schedule = add(settings, "settingsDialog", "", 105, 390);
  const scheduleRow = add(
    add(schedule, "", "work-schedule-settings"),
    "",
    "schedule-work-header",
  );
  const personal = add(settings, "personalSettingsPane", "", 105, 390);
  const personalRow = add(
    add(personal, "personalSettingsForm", ""),
    "",
    "field",
  );
  const more = add(settings, "pageDisplaySettingsPane", "", 105, 390);
  const moreSwitcher = add(more, "", "more-settings-bar", 110);
  moreSwitcher.setAttribute("data-sidebar-page-chrome", "");
  const moreGeneral = add(more, "moreGeneralSettings", "", 145, 350);
  const morePet = add(more, "morePetSettings", "", 145, 350);
  const moreOnline = add(more, "moreOnlineSettings", "", 145, 350);
  const morePages = [moreGeneral, morePet, moreOnline];
  const moreGeneralRow = add(moreGeneral, "", "field", 150);
  const morePetRow = add(morePet, "", "field", 150);
  const moreOnlineRows = [150, 185].map((top) =>
    add(moreOnline, "", "field", top),
  );
  const overtime = add(content, "overtimeApplication", "", 75, 420);
  const overtimeForm = add(overtime, "", "overtime-form", 75, 420);
  const overtimeContent = add(
    overtimeForm,
    "",
    "overtime-form-content",
    75,
    340,
  );
  overtimeContent.style.overflowY = "auto";
  const overtimeRow = add(overtimeContent, "", "field");
  const overtimeDetails = add(
    overtimeContent,
    "overtime-details",
    "overtime-detail-tabs",
    300,
    70,
  );
  add(overtimeContent, "", "field", 425);
  const overtimeFooter = add(overtimeForm, "", "overtime-form-footer", 415, 80);
  const overtimeError = add(overtimeFooter, "", "warnings", 420);
  const overtimeActions = add(overtimeFooter, "", "overtime-form-actions", 451);
  const agenda = add(content, "agendaEditor", "", 75, 420);
  const list = add(agenda, "agendaDayDetails", "", 75, 420);
  const listRow = add(add(list, "agendaList", ""), "", "agenda-item");
  const form = add(agenda, "agendaForm", "", 75, 420);
  const formRow = add(add(form, "agendaFields", ""), "", "field");
  const pages = [
    day,
    batch,
    year,
    analysis,
    general,
    schedule,
    personal,
    ...morePages,
    overtime,
    list,
    form,
  ];
  for (const page of pages) page.setAttribute("data-sidebar-page", "");
  for (const region of [content, settings, agenda])
    region.setAttribute("data-sidebar-region", "");
  [general, schedule, personal].forEach((page, i) =>
    page.setAttribute("data-sidebar-order", 10 * (i + 1)),
  );
  morePages.forEach((page, i) =>
    page.setAttribute("data-sidebar-order", 40 + i),
  );
  switcher.setAttribute("data-sidebar-region-chrome", "");
  const isSwitcher = (element) =>
    element === switcher || element === moreSwitcher;
  for (const row of [
    ...dayRows,
    ...day.children,
    batchRow,
    submit,
    yearRow,
    analysisRow,
    generalRow,
    scheduleRow,
    personalRow,
    moreGeneralRow,
    morePetRow,
    ...moreOnlineRows,
    ...overtimeContent.children,
    overtimeError,
    overtimeActions,
    formRow,
  ])
    row.setAttribute("data-sidebar-motion-group", "");
  dayRows[0].firstElementChild.setAttribute("data-sidebar-motion-group", "");
  for (const row of [direct, templates, overtimeFields])
    row.setAttribute("data-sidebar-motion-group", "batch");
  submitContinue.setAttribute("data-sidebar-motion-group", "batch-only");
  listRow.parentElement.setAttribute("data-sidebar-motion-list", "");
  const show = (page) => {
    for (const entry of pages) entry.hidden = entry !== page;
    settings.hidden = !settings.contains(page);
    more.hidden = !morePages.includes(page);
    editor.classList.toggle("is-settings-open", !settings.hidden);
    agenda.hidden = !agenda.contains(page);
  };
  show(day);
  f.run("assets/js/ui/sidebar-apps.js");
  f.app.ui.sidebarApps = f.app.ui.createSidebarApps({
    editor,
    area: functions,
    slots: {},
    current: () => "tools",
  });
  f.run("assets/js/ui/right-sidebar-motion.js");
  const motion = f.app.ui.createRightSidebarMotion(content);
  const live = () => f.effects.filter((effect) => !effect.cancelled);
  async function finishEffects() {
    for (const effect of live()) effect.finish();
    for (let i = 0; i < 12; i++) await Promise.resolve();
  }
  async function switchPage(
    from,
    to,
    leavingRows,
    enteringRows,
    target = to.id,
  ) {
    const phases = [];
    const openingBatch = target === "batchBar";
    const closingBatch = from === batch && to === day;
    const batchPageSwitch = (from === day && to === batch) || closingBatch;
    let linkedStart;
    const ordered = settings.contains(from) && settings.contains(to);
    const delta = ordered
      ? -Math.sign(
          Number(from.getAttribute("data-sidebar-order")) -
            Number(to.getAttribute("data-sidebar-order")),
        ) * timing.distance
      : timing.distance;
    const startTime = batchPageSwitch
      ? undefined
      : f.document.timeline.currentTime;
    const handoff = motion.run(
      target,
      () => {
        // The native timeline can still expose the last frame during a large
        // calendar redraw. A timestamp captured before commit skips the entry.
        if (batchPageSwitch) f.document.timeline.currentTime += 1000;
        show(to);
      },
      {
        ready: (duration) => {
          phases.push(duration);
          if (batchPageSwitch) {
            assert.equal(from.hidden, false);
            assert.equal(to.hidden, true);
            // The calendar redraw can advance an already registered effect
            // before its slide has ever been presented.
            for (const effect of live()) effect.finish();
            f.document.timeline.currentTime += 1000;
            assert.equal(
              live().length,
              0,
              "Finish calendar layout before scheduling the sidebar exit",
            );
          }
        },
        onEnter: (duration, startTime) => {
          phases.push(duration);
          linkedStart = startTime;
        },
      },
    );
    assert.equal(from.hidden, false);
    assert.equal(to.hidden, true);
    assert.equal(from.inert, true);
    assert.deepEqual(
      live().map(({ element }) => element),
      leavingRows,
    );
    for (const effect of live()) {
      assert.equal(
        effect.keyframes[1].translate,
        `${isSwitcher(effect.element) ? Math.sign(delta) * timing.headingDistance : delta}px 0px`,
      );
      assert.equal(effect.keyframes[1].opacity, 0);
      assert.equal(effect.options.duration, timing.leave);
      assert.equal(effect.options.easing, timing.easing);
    }
    assert.deepEqual(phases, [
      timing.leave +
        timing.stagger *
          (leavingRows.filter((row) => !isSwitcher(row)).length - 1),
    ]);
    assert(
      live().every(
        (effect, index) =>
          effect.startTime === startTime &&
          effect.options.delay ===
            (isSwitcher(effect.element) ? 0 : index * timing.stagger),
      ),
    );
    if (openingBatch || closingBatch) {
      live()
        .slice(0, -1)
        .forEach((effect) => effect.finish());
      await Promise.resolve();
      assert.equal(
        to.hidden,
        true,
        "Keep the destination hidden until the final outgoing row finishes",
      );
      assert.equal(from.hidden, false);
      assert.equal(live().at(-1).done, undefined);
      f.document.timeline.currentTime += phases[0];
    }
    await finishEffects();
    assert.equal(await handoff, true);
    assert.equal(from.hidden, true);
    assert.equal(from.inert, false);
    assert.equal(
      linkedStart,
      batchPageSwitch ? undefined : f.document.timeline.currentTime,
    );
    assert.equal(
      phases[1],
      Math.max(
        ...live().map(({ options }) => options.duration + options.delay),
      ),
    );
    assert.deepEqual(
      live().map(({ element }) => element),
      enteringRows,
    );
    for (const [index, effect] of live().entries()) {
      assert.equal(
        effect.keyframes[0].translate,
        `${isSwitcher(effect.element) ? -Math.sign(delta) * timing.headingDistance : -delta}px 0px`,
      );
      assert.equal(effect.keyframes[0].opacity, 0);
      assert.equal(effect.options.duration, timing.enter);
      assert.equal(
        effect.options.delay,
        isSwitcher(effect.element) ? 0 : index * timing.stagger,
      );
      assert.equal(effect.options.easing, timing.easing);
      assert.equal(effect.startTime, linkedStart);
    }
    for (const effect of live().filter(({ element }) => isSwitcher(element)))
      assert.deepEqual(effect.options, live()[0].options);
    await finishEffects();
    assert.equal(live().length, 0);
  }
  await switchPage(day, batch, dayRows, [batchRow, direct, templates, submit]);
  for (const [mode, leaving, entering] of [
    ["overtime", [direct, templates, submitContinue], [overtimeFields]],
    ["direct", [overtimeFields], [direct, templates, submitContinue]],
  ]) {
    const handoff = motion.run("batch:" + mode, () => batchMode(mode));
    assert.notEqual(batchForm.dataset.inputMode, mode);
    assert.equal(batchBody.inert, true);
    assert.equal(batchSwitcher.inert, false);
    assert.deepEqual(
      live().map(({ element }) => element.id),
      leaving.map(({ id }) => id),
    );
    for (const effect of live())
      assert.equal(effect.keyframes[1].translate, `${timing.distance}px 0px`);
    await finishEffects();
    assert.equal(await handoff, true);
    assert.equal(batchForm.dataset.inputMode, mode);
    assert.equal(batchBody.inert, false);
    assert.deepEqual(
      live().map(({ element }) => element.id),
      entering.map(({ id }) => id),
    );
    for (const effect of live())
      assert.equal(effect.keyframes[0].translate, `-${timing.distance}px 0px`);
    await finishEffects();
  }
  await switchPage(batch, day, [batchRow, direct, templates, submit], dayRows);
  await switchPage(day, batch, dayRows, [batchRow, direct, templates, submit]);
  await switchPage(
    batch,
    year,
    [batchRow, direct, templates, submit],
    [yearRow],
  );
  await switchPage(year, analysis, [yearRow], [analysisRow]);
  await switchPage(analysis, general, [analysisRow], [generalRow, switcher]);
  await switchPage(general, schedule, [generalRow], [scheduleRow]);
  await switchPage(schedule, general, [scheduleRow], [generalRow]);
  await switchPage(general, schedule, [generalRow], [scheduleRow]);
  await switchPage(schedule, personal, [scheduleRow], [personalRow]);
  await switchPage(personal, schedule, [personalRow], [scheduleRow]);
  await switchPage(schedule, personal, [scheduleRow], [personalRow]);
  await switchPage(
    personal,
    moreGeneral,
    [personalRow],
    [moreGeneralRow, moreSwitcher],
  );
  await switchPage(moreGeneral, morePet, [moreGeneralRow], [morePetRow]);
  await switchPage(morePet, moreOnline, [morePetRow], moreOnlineRows);
  await switchPage(moreOnline, moreGeneral, moreOnlineRows, [moreGeneralRow]);
  const leavingGeneral = motion.run(morePet.id, () =>
    assert.fail("Superseded subpage"),
  );
  assert.equal(moreSwitcher.inert, false);
  assert(!live().some(({ element }) => element === moreSwitcher));
  const returnToGeneral = motion.run(moreGeneral.id, () => show(moreGeneral));
  assert.equal(await leavingGeneral, false);
  assert.equal(await returnToGeneral, true);
  assert.deepEqual(
    live().map(({ element }) => element),
    [moreGeneralRow],
  );
  await finishEffects();
  const leavingMore = motion.run(personal.id, () =>
    assert.fail("Superseded settings tab"),
  );
  moreSwitcher.style.translate = "3px 0px";
  const returnToMore = motion.run(moreGeneral.id, () => show(moreGeneral));
  assert.equal(await leavingMore, false);
  assert.equal(await returnToMore, true);
  const returningSwitcher = live().find(
    ({ element }) => element === moreSwitcher,
  );
  assert.equal(returningSwitcher.keyframes[0].translate, "3px 0px");
  assert.equal(returningSwitcher.keyframes[1].translate, "0px 0px");
  delete moreSwitcher.style.translate;
  await finishEffects();
  await switchPage(
    moreGeneral,
    personal,
    [moreGeneralRow, moreSwitcher],
    [personalRow],
  );
  await switchPage(
    personal,
    overtime,
    [personalRow, switcher],
    [overtimeRow, overtimeDetails, overtimeError, overtimeActions],
  );
  await switchPage(
    overtime,
    schedule,
    [overtimeRow, overtimeDetails, overtimeError, overtimeActions],
    [scheduleRow, switcher],
  );
  await switchPage(
    schedule,
    list,
    [scheduleRow, switcher],
    [listRow],
    "settings-closed",
  );
  await switchPage(list, form, [listRow], [formRow]);
  await switchPage(form, day, [formRow], dayRows);
  assert(
    f.effects.every(
      ({ element }) =>
        !heading.contains(element) && !functions.contains(element),
    ),
  );
  assert.equal(f.stats().cloned, 0);

  const first = motion.run(batch.id, () => show(batch));
  const dropped = motion.run(year.id, () => assert.fail("superseded request"));
  const last = motion.run(analysis.id, () => show(analysis));
  assert.equal(await dropped, false);
  await finishEffects();
  assert.equal(await first, false);
  await finishEffects();
  await finishEffects();
  assert.equal(await last, true);
  assert.equal(analysis.hidden, false);
  await finishEffects();
  const count = f.effects.length;
  await motion.run(analysis.id, () => {});
  const stale = motion.run(day.id, () => assert.fail("stale page commit"), {
    valid: () => false,
  });
  assert.equal(await stale, false);
  preference.matches = true;
  const withSystemPreference = motion.run(day.id, () => show(day));
  assert.ok(f.effects.length > count, "The old page animates out");
  await finishEffects();
  assert.equal(await withSystemPreference, true);
  assert.ok(live().length, "The new page animates in");
  await finishEffects();
  preference.matches = false;
  const pending = motion.run(batch.id, () => show(batch));
  f.document.hidden = true;
  f.document.dispatchEvent({ type: "visibilitychange" });
  assert.equal(await pending, true);
  assert.equal(live().length, 0);
  f.document.hidden = false;
  f.app.ui.sidebarApps = { visiblePanel: new f.Node("section") };
  observe();
  await motion.run(day.id, () => show(day));
  assert.equal(live().length, 0);
  f.app.ui.sidebarApps.visiblePanel = undefined;
  const agendaList = listRow.parentElement;
  listRow.remove();
  agendaList.rect.top = 105;
  agendaList.clientHeight = 240;
  agendaList.style.overflowY = "auto";
  const scrolledRows = Array.from({ length: 120 }, (_, index) =>
    add(agendaList, "", "agenda-item", 105 + (index - 60) * 24, 24),
  );
  show(list);
  const geometryBefore = f.stats().geometryReads;
  const scrolled = motion.run(day.id, () => show(day));
  assert.deepEqual(
    live().map(({ element }) => element),
    scrolledRows.slice(60, 70),
  );
  assert.deepEqual(
    live().map(({ options }) => options.delay),
    Array.from({ length: 10 }, (_, index) => (index * timing.maxStagger) / 9),
  );
  assert(
    f.stats().geometryReads - geometryBefore < 46,
    "Long agenda lists measure just the viewport and its search boundaries",
  );
  await finishEffects();
  assert.equal(await scrolled, true);
  await finishEffects();
  const ready = Promise.withResolvers();
  const linked = motion.run(year.id, () => show(year), {
    ready: ready.promise,
  });
  await finishEffects();
  assert.equal(year.hidden, true);
  ready.resolve();
  assert.equal(await linked, true);
  await finishEffects();

  const rejecting = Promise.withResolvers();
  const rejected = motion.run(day.id, () => assert.fail("Unprepared page"), {
    ready: rejecting.promise,
  });
  await finishEffects();
  rejecting.reject(Error("Failed to mount editor"));
  assert.equal(await rejected, false);
  assert.equal(year.hidden, false);
  assert.equal(year.inert, false);
  assert.equal(live().length, 0);

  show(day);
  const deferred = Promise.withResolvers();
  const abandoned = motion.run(
    year.id,
    () => assert.fail("Stale preparation"),
    {
      ready: deferred.promise,
      waitForEnter: true,
    },
  );
  assert.equal(
    motion.run(year.id, () => assert.fail("Duplicate request")),
    abandoned,
  );
  const reversal = motion.run(day.id, () => show(day));
  assert.equal(await abandoned, false);
  assert.equal(await reversal, true);
  assert.equal(live().length, dayRows.length);
  assert(live().every(({ options }) => options.delay === 0));
  deferred.resolve(true);
  await finishEffects();
  assert.equal(day.hidden, false);
  assert.equal(day.inert, false);

  const samePageCount = f.effects.length;
  let updates = 0;
  await motion.run(day.id, () => updates++);
  assert.equal(updates, 1);
  assert.equal(f.effects.length, samePageCount);
  for (const page of pages) page.hidden = true;
  const restored = motion.run(day.id, () => show(day));
  assert.equal(await restored, true);
  assert.equal(day.hidden, false);
  assert.equal(f.effects.length, samePageCount);
  const waitingForPage = Promise.withResolvers();
  const staleAfterTool = motion.run(
    batch.id,
    () => assert.fail("Opened tool owns the sidebar"),
    {
      ready: waitingForPage.promise,
    },
  );
  f.app.ui.sidebarApps.visiblePanel = new f.Node("section");
  observe();
  assert.equal(await staleAfterTool, false);
  waitingForPage.resolve();
  await finishEffects();
  assert.equal(day.inert, false);

  const ranch = add(content, "zooRanchPanel", "sidebar-app-padded", 75, 420);
  ranch.setAttribute("data-sidebar-app", "");
  ranch.setAttribute("data-sidebar-direct", "");
  ranch.hidden = true;
  const ranchRegion = add(ranch, "zoo-ranch-pages", "", 80, 410);
  ranchRegion.setAttribute("data-sidebar-region", "");
  const pasture = add(ranchRegion, "ranch-pasture", "", 120, 360);
  const shop = add(ranchRegion, "ranch-shop", "", 120, 360);
  shop.hidden = true;
  for (const [index, page] of [pasture, shop].entries()) {
    page.setAttribute("data-sidebar-page", "");
    page.setAttribute("data-sidebar-order", index);
  }
  const filters = add(pasture, "ranch-filters", "", 130);
  const scroll = add(pasture, "ranch-scroll", "", 168, 290);
  scroll.style.overflowY = "auto";
  const inventory = add(shop, "ranch-inventory", "", 140);
  for (const row of [filters, scroll, inventory])
    row.setAttribute("data-sidebar-motion-group", "");
  f.app.ui.sidebarApps.visiblePanel = undefined;
  const openingRanch = motion.run(
    ranch.id,
    () => {
      show(undefined);
      ranch.hidden = false;
      f.app.ui.sidebarApps.visiblePanel = ranch;
      queueMicrotask(observe);
    },
    { element: ranch, waitForEnter: true },
  );
  await finishEffects();
  assert.equal(
    live().find((effect) => effect.element === filters).options.delay,
    0,
  );
  assert.equal(
    live().find((effect) => effect.element === scroll).options.delay,
    timing.stagger,
  );
  await finishEffects();
  assert.equal(await openingRanch, true);
  assert.equal(functions.hidden, false);
  const switchingRanch = motion.run(
    shop.id,
    () => {
      pasture.hidden = true;
      shop.hidden = false;
    },
    { scope: ranchRegion, waitForEnter: true },
  );
  assert.equal(
    live().find((effect) => effect.element === scroll).keyframes[1].translate,
    `${timing.distance}px 0px`,
  );
  await finishEffects();
  assert(live().some((effect) => effect.element === inventory));
  await finishEffects();
  assert.equal(await switchingRanch, true);
  const closingRanch = motion.run(
    "games",
    () => {
      ranch.hidden = true;
      f.app.ui.sidebarApps.visiblePanel = undefined;
      show(day);
    },
    { waitForEnter: true },
  );
  assert(live().some((effect) => effect.element === inventory));
  await finishEffects();
  assert(live().some((effect) => effect.element === dayRows[0]));
  await finishEffects();
  assert.equal(await closingRanch, true);
  motion.dispose();
  assert.equal(live().length, 0);
  assert.equal(observe, null);

  const root = path.resolve(__dirname, "../../..");
  const published = process.argv.includes("--published");
  const css = published
    ? readWorkspaceCss(path.join(root, "_site/workspace"))
    : fs.readFileSync(path.join(root, "src/styles/sidebar-layout.css"), "utf8");
  let clipped = false;
  let gutter = false;
  postcss.parse(css).walkRules((rule) => {
    if (rule.selector.includes(".editor .editor-content"))
      rule.walkDecls("padding", (declaration) => {
        gutter ||= declaration.value === "15px";
      });
    if (
      !rule.selector.includes(".sidebar-content") ||
      !rule.selector.includes(".editor-content")
    )
      return;
    rule.walkDecls("overflow-x", (declaration) => {
      clipped ||= declaration.value === "hidden";
    });
  });
  assert(
    clipped,
    "Right sidebar scrollports must clip animation overflow horizontally",
  );
  assert(gutter);
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const layout = read("src/workspace/SidebarLayout.tsx");
  assert.deepEqual(
    [
      ...layout.matchAll(
        /id="(sidebarHeader|sidebarContent|sidebarFunctions)"/g,
      ),
    ].map((match) => match[1]),
    ["sidebarHeader", "sidebarContent", "sidebarFunctions"],
  );
  const tabs = read("src/workspace/tabs.tsx");
  assert.match(tabs, /antd\/es\/tabs/);
  assert.match(tabs, /tabPlacement="bottom"/);
  const settingsSource = read("src/workspace/SettingsPane.tsx");
  const order = [
    ...settingsSource.matchAll(
      /id="(pageSettingsPane|settingsDialog|personalSettingsPane)"\s+data-sidebar-order="(\d+)"/g,
    ),
  ];
  assert.deepEqual(
    order.map((match) => [match[1], Number(match[2])]),
    [
      ["pageSettingsPane", 10],
      ["settingsDialog", 20],
      ["personalSettingsPane", 30],
    ],
  );
  console.log(
    "Right sidebar staggered groups, handoff, page coverage, overflow and cleanup verified without a browser.",
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
