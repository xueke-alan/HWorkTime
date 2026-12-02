"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");

async function verify() {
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
  const batchRow = add(batchForm, "batchPreview", "", 90, 80);
  const batchHeading = add(batchRow, "", "batch-preview-heading", 90);
  const batchSwitcher = add(batchHeading, "batchMode", "", 90);
  add(batchRow, "", "batch-preview-details", 120);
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
  add(overtimeContent, "", "field", 425);
  const overtimeFooter = add(overtimeForm, "", "overtime-form-footer", 415, 80);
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
    overtime,
    list,
    form,
  ];
  const show = (page) => {
    for (const entry of pages) entry.hidden = entry !== page;
    settings.hidden = !settings.contains(page);
    agenda.hidden = !agenda.contains(page);
  };
  show(day);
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
    let linkedStart;
    const handoff = motion.run(target, () => show(to), {
      ready: (duration) => {
        phases.push(duration);
      },
      onEnter: (duration, startTime) => {
        phases.push(duration);
        linkedStart = startTime;
      },
    });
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
        effect.element === switcher ? "6px 0px" : `${timing.distance}px 0px`,
      );
      assert.equal(effect.keyframes[1].opacity, 0);
      assert.equal(effect.options.duration, timing.leave);
      assert.equal(effect.options.easing, timing.easing);
    }
    const rowCount = leavingRows.filter((row) => row !== switcher).length;
    assert.deepEqual(phases, [
      timing.leave + f.app.ui.sidebarRowMotion.span(rowCount),
    ]);
    assert.deepEqual(
      live().map(({ options }) => options.delay),
      leavingRows.map((row, i) =>
        row === switcher || rowCount <= 1
          ? 0
          : (i * Math.min(timing.maxStagger, (rowCount - 1) * timing.stagger)) /
            (rowCount - 1),
      ),
    );
    if (openingBatch) {
      live()
        .slice(0, -1)
        .forEach((effect) => effect.finish());
      await Promise.resolve();
      assert.equal(
        to.hidden,
        true,
        "The batch editor waits for the final outgoing row",
      );
      f.document.timeline.currentTime += phases[0];
    }
    await finishEffects();
    assert.equal(await handoff, true);
    assert.equal(from.hidden, true);
    assert.equal(from.inert, false);
    assert.equal(
      linkedStart,
      openingBatch ? f.document.timeline.currentTime : undefined,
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
    for (const effect of live()) {
      assert.equal(
        effect.keyframes[0].translate,
        effect.element === switcher ? "-6px 0px" : `${-timing.distance}px 0px`,
      );
      assert.equal(effect.keyframes[0].opacity, 0);
      assert.equal(effect.options.duration, timing.enter);
      assert.equal(effect.options.easing, timing.easing);
      assert.equal(effect.startTime, linkedStart);
    }
    const tabsEffect = live().find(({ element }) => element === switcher);
    if (tabsEffect) assert.deepEqual(tabsEffect.options, live()[0].options);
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
      assert.equal(effect.keyframes[0].translate, `${-timing.distance}px 0px`);
    await finishEffects();
  }
  await switchPage(
    batch,
    year,
    [batchRow, direct, templates, submit],
    [yearRow],
  );
  await switchPage(year, analysis, [yearRow], [analysisRow]);
  await switchPage(analysis, general, [analysisRow], [generalRow, switcher]);
  await switchPage(general, schedule, [generalRow], [scheduleRow]);
  await switchPage(schedule, personal, [scheduleRow], [personalRow]);
  await switchPage(
    personal,
    overtime,
    [personalRow, switcher],
    [overtimeRow, overtimeActions],
  );
  await switchPage(
    overtime,
    schedule,
    [overtimeRow, overtimeActions],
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
  assert.equal(await first, true);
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
  agendaList.clientHeight = 120;
  agendaList.style.overflowY = "auto";
  const scrolledRows = Array.from({ length: 120 }, (_, index) =>
    add(agendaList, "", "agenda-item", 105 + (index - 60) * 24, 24),
  );
  show(list);
  const geometryBefore = f.stats().geometryReads;
  const scrolled = motion.run(day.id, () => show(day));
  assert.deepEqual(
    live().map(({ element }) => element),
    scrolledRows.slice(60, 65),
  );
  assert(
    f.stats().geometryReads - geometryBefore < 35,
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
  motion.dispose();
  assert.equal(live().length, 0);
  assert.equal(observe, null);

  const root = path.resolve(__dirname, "../../..");
  const published = process.argv.includes("--published");
  const manifest =
    published &&
    JSON.parse(
      fs.readFileSync(
        path.join(root, "_site/workspace/.vite/manifest.json"),
        "utf8",
      ),
    );
  const css = fs.readFileSync(
    path.join(
      root,
      published
        ? "_site/workspace/" + manifest["style.css"].file
        : "src/styles/sidebar-layout.css",
    ),
    "utf8",
  );
  let clipped = false;
  postcss.parse(css).walkRules((rule) => {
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
  console.log(
    "Right sidebar stagger, handoff, page coverage, overflow and cleanup verified without a browser.",
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
