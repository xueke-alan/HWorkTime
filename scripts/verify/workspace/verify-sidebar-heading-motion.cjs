"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");

function readMotion(published) {
  const root = path.resolve(__dirname, "../../..");
  if (!published)
    return fs.readFileSync(path.join(root, "assets/js/motion.js"), "utf8");
  const bundle = fs.readFileSync(
    path.join(root, "_site/assets/js/ui/date-runtime.min.js"),
    "utf8",
  );
  const expressions = acorn
    .parse(bundle, { ecmaVersion: "latest" })
    .body.flatMap(
      ({ expression }) => expression?.expressions ?? expression ?? [],
    );
  const motion = expressions
    .map(({ start, end }) => bundle.slice(start, end))
    .find((expression) => expression.includes("WorkTimeApp.ui.motion="));
  assert.ok(motion, "Published date runtime includes the motion initializer");
  return motion;
}

async function verify() {
  const f = fixture();
  const editor = new f.Node("aside", { class: "editor" });
  const header = new f.Node("header", { id: "sidebarHeader" });
  f.workspace.append(editor);
  editor.append(header);
  const addHeading = (className, tag, text, attributes = {}) => {
    const group = new f.Node("div", {
      class: className,
      "data-sidebar-heading": "",
    });
    const title = new f.Node(tag, attributes);
    title.textContent = text;
    group.hidden = true;
    group.append(title);
    header.append(group);
    return { group, title };
  };
  const day = addHeading("editor-day-header", "div", "2026/12/01", {
    id: "editorDate",
    class: "editor-date attendance-heading-date",
    "data-number-title": "",
  });
  const agenda = addHeading("agenda-heading", "div", "2026/12/01", {
    class: "editor-date",
  });
  const overtime = addHeading("overtime-application-header", "h2", "Overtime");
  const settings = addHeading("settings-header", "h2", "Settings");
  const vocabulary = addHeading(
    "vocabulary-header sidebar-app-heading",
    "h2",
    "Vocabulary",
  );
  day.group.hidden = false;
  f.document.documentElement = new f.Node("html", { class: "app-loading" });
  f.window.matchMedia = () => ({ matches: true });
  let refresh;
  const computeStyle = f.context.getComputedStyle;
  Object.assign(f.context, {
    setTimeout: f.window.setTimeout,
    clearTimeout: f.window.clearTimeout,
    matchMedia: f.window.matchMedia,
    getComputedStyle: (node) => ({
      ...computeStyle(node),
      translate: node.style.translate,
    }),
    MutationObserver: class {
      constructor(callback) {
        refresh = callback;
      }
      observe(target, options) {
        assert.equal(target, header);
        assert.ok(
          options.subtree && options.childList && options.characterData,
        );
        assert.ok(options.attributeFilter.includes("hidden"));
      }
      disconnect() {
        refresh = null;
      }
    },
  });
  vm.runInContext(readMotion(process.argv.includes("--published")), f.context);

  const outgoing = () =>
    header.querySelectorAll("[data-sidebar-heading-outgoing]");
  assert.equal(f.effects.length, 0, "The first title appears immediately");
  const switchHeading = (from, to) => {
    from.group.hidden = true;
    to.group.hidden = false;
    refresh();
  };
  switchHeading(day, agenda);
  switchHeading(agenda, day);
  assert.equal(f.effects.length, 0, "Startup does not animate title changes");
  f.document.documentElement.classList.remove("app-loading");
  day.title.textContent = "2026/12/02";
  refresh();
  assert.equal(f.effects.length, 0, "Day changes use the digit animation");

  agenda.group.hidden = false;
  refresh();
  assert.equal(f.effects.length, 0, "Wait for the portal switch to settle");
  switchHeading(day, agenda);
  const [firstExit, firstEntry] = f.effects;
  assert.deepEqual(outgoing(), [firstExit.element]);
  assert.equal(firstExit.element.inert, true);
  assert.equal(firstExit.element.hidden, false);
  assert.equal(firstExit.element.getAttribute("aria-hidden"), "true");
  assert.equal(firstExit.element.hasAttribute("data-sidebar-heading"), false);
  assert.equal(firstExit.element.querySelector("[id]"), null);
  assert.equal(day.title.id, "editorDate");
  assert.ok(firstExit.element.querySelector(".attendance-heading-date"));
  assert.equal(firstExit.keyframes[0].translate, "0px 0px");
  assert.equal(firstExit.keyframes[0].opacity, 1);
  assert.equal(firstExit.keyframes[1].translate, "6px 0px");
  assert.equal(firstExit.keyframes[1].opacity, 0);
  assert.equal(firstExit.options.duration, 120);
  assert.equal(firstEntry.element, agenda.group);
  assert.equal(firstEntry.keyframes[0].translate, "-6px 0px");
  assert.equal(firstEntry.keyframes[0].opacity, 0);
  assert.equal(firstEntry.keyframes[1].translate, "0px 0px");
  assert.equal(firstEntry.keyframes[1].opacity, 1);
  assert.equal(firstEntry.options.duration, 180);
  assert.equal(firstEntry.options.delay, 0);
  agenda.title.textContent = "2026/12/03";
  refresh();
  assert.equal(
    f.effects.length,
    2,
    "A title update during entry does not replay it",
  );

  agenda.group.hidden = true;
  refresh();
  const gapExit = f.effects.at(-1);
  assert.equal(firstEntry.cancelled, true, "A hidden title releases its entry");
  assert.equal(firstExit.cancelled, true, "Only the latest title can exit");
  assert.deepEqual(outgoing(), [gapExit.element]);
  switchHeading(agenda, overtime);
  const overtimeEntry = f.effects.at(-1);
  assert.equal(f.effects.length, 4, "A gap does not restart the old exit");
  assert.equal(overtimeEntry.element, overtime.group);
  overtime.group.style.opacity = "0.65";
  overtime.group.style.translate = "-2px";
  overtime.group.remove();
  day.group.hidden = false;
  refresh();
  const [latestExit, latestEntry] = f.effects.slice(-2);
  assert.equal(overtimeEntry.cancelled, true);
  assert.equal(gapExit.cancelled, true);
  assert.deepEqual(outgoing(), [latestExit.element]);
  assert.ok(
    latestExit.element.classList.contains("overtime-application-header"),
  );
  assert.equal(latestExit.keyframes[0].opacity, "0.65");
  assert.equal(latestExit.keyframes[0].translate, "-2px");
  assert.equal(latestEntry.element, day.group);
  await Promise.resolve();
  assert.equal(latestExit.cancelled, false);
  assert.equal(latestEntry.cancelled, false);
  latestExit.finish();
  latestEntry.finish();
  await Promise.resolve();
  assert.deepEqual(outgoing(), [], "Finished exit removes the title copy");
  assert.equal(
    latestEntry.cancelled,
    true,
    "Finished entry releases its effect",
  );

  switchHeading(day, agenda);
  f.effects.slice(-2).forEach((effect) => effect.finish());
  await Promise.resolve();
  agenda.title.textContent = "2026/12/04";
  refresh();
  assert.equal(f.effects.at(-1).element, agenda.title);
  assert.equal(
    f.effects.at(-1).options.duration,
    f.app.ui.motion.title.duration,
  );
  const count = f.effects.length;
  refresh();
  assert.equal(f.effects.length, count, "Unchanged headings do not animate");
  switchHeading(agenda, day);
  f.document.hidden = true;
  f.document.dispatchEvent({ type: "visibilitychange" });
  assert.deepEqual(outgoing(), [], "A hidden document removes the title copy");
  assert.ok(f.effects.every(({ cancelled }) => cancelled));
  f.document.hidden = false;
  const syncVocabulary = () => {
    day.group.hidden = true;
    vocabulary.group.hidden = false;
  };
  header.addEventListener("worktime:sync-sidebar-headings", syncVocabulary);
  assert.equal(f.app.ui.motion.syncEditorTitle(), vocabulary.group);
  header.removeEventListener("worktime:sync-sidebar-headings", syncVocabulary);
  const [vocabularyExit, vocabularyEntry] = f.effects.slice(-2);
  const rowTiming = f.app.ui.sidebarRowMotion.timing;
  assert.deepEqual(vocabularyExit.keyframes, firstExit.keyframes);
  assert.deepEqual(
    { ...vocabularyExit.options },
    {
      duration: rowTiming.leave,
      delay: 0,
      easing: rowTiming.easing,
      fill: "both",
    },
  );
  assert.equal(vocabularyEntry.element, vocabulary.group);
  assert.deepEqual(vocabularyEntry.keyframes[0], firstEntry.keyframes[0]);
  assert.equal(vocabularyEntry.keyframes[1].translate, "0px 0px");
  assert.equal(Number(vocabularyEntry.keyframes[1].opacity), 1);
  assert.deepEqual(
    { ...vocabularyEntry.options },
    {
      ...vocabularyExit.options,
      duration: rowTiming.enter,
      delay: 0,
    },
  );
  switchHeading(vocabulary, day);
  const [returnExit, returnEntry] = f.effects.slice(-2);
  assert.deepEqual(returnExit.options, vocabularyExit.options);
  assert.equal(returnEntry.element, day.group);
  assert.deepEqual(returnEntry.keyframes, vocabularyEntry.keyframes);
  assert.deepEqual(returnEntry.options, vocabularyEntry.options);
  switchHeading(day, settings);
  switchHeading(settings, vocabulary);
  const [settingsExit, fromSettings] = f.effects.slice(-2);
  assert.ok(settingsExit.element.classList.contains("settings-header"));
  assert.deepEqual(settingsExit.options, vocabularyExit.options);
  assert.equal(fromSettings.element, vocabulary.group);
  assert.deepEqual(fromSettings.options, vocabularyEntry.options);
  f.app.ui.motion.dispose();
  assert.equal(refresh, null);
  assert.deepEqual(outgoing(), []);
  assert.ok(f.effects.every(({ cancelled }) => cancelled));
  console.log(
    "Sidebar title exit, entry and cleanup verified without a browser.",
  );
}

async function verifyCoordinatedTransition() {
  const f = fixture();
  const add = (parent, tag, attributes) => {
    const node = new f.Node(tag, attributes);
    parent.append(node);
    return node;
  };
  const editor = add(f.workspace, "aside", { class: "editor" });
  const header = add(editor, "header", { id: "sidebarHeader" });
  const content = add(editor, "div", { id: "sidebarContent" });
  const reader = add(content, "section", { id: "readerSidebarPanel" });
  const functions = add(editor, "footer", { id: "sidebarFunctions" });
  const vocabulary = add(functions, "section", { id: "vocabularyPanel" });
  const day = add(content, "section", { id: "dayEditor" });
  const batch = add(content, "section", { id: "batchBar" });
  const batchRow = add(batch, "div");
  const dayRows = Array.from({ length: 3 }, () =>
    add(day, "div", { class: "day-data-section" }),
  );
  const settings = add(content, "section", { id: "settingsPane" });
  const settingsTabs = add(settings, "div", { class: "settings-option-bar" });
  const general = add(settings, "div", { id: "pageSettingsPane" });
  const generalBody = add(general, "div", { class: "page-settings-body" });
  const generalRow = add(generalBody, "div");
  const schedule = add(settings, "div", { id: "settingsDialog" });
  const scheduleBody = add(schedule, "div", {
    class: "work-schedule-settings",
  });
  const scheduleRow = add(scheduleBody, "h3", {
    id: "scheduleWorkHoursTitle",
  });
  for (const page of [day, batch, general, schedule])
    page.setAttribute("data-sidebar-page", "");
  for (const region of [content, settings])
    region.setAttribute("data-sidebar-region", "");
  general.setAttribute("data-sidebar-order", 10);
  schedule.setAttribute("data-sidebar-order", 20);
  settingsTabs.setAttribute("data-sidebar-region-chrome", "");
  for (const row of [...dayRows, batchRow, generalRow, scheduleRow])
    row.setAttribute("data-sidebar-motion-group", "");
  const dayHeading = add(header, "div", { "data-sidebar-heading": "" });
  const batchHeading = add(header, "div", { "data-sidebar-heading": "" });
  const settingsHeading = add(header, "div", { "data-sidebar-heading": "" });
  const vocabularyHeading = add(header, "div", {
    class: "vocabulary-header",
    "data-sidebar-heading": "",
  });
  const readerHeading = add(header, "div", {
    class: "reader-sidebar-heading",
    "data-sidebar-heading": "",
  });
  for (const tool of [reader, vocabulary])
    tool.setAttribute("data-sidebar-app", tool.id);
  let activePage;
  const show = (page) => {
    activePage = page;
    f.app.ui.sidebarApps = {
      visiblePanel: [reader, vocabulary].includes(page) ? page : undefined,
    };
    reader.hidden = page !== reader;
    day.hidden = page !== day;
    batch.hidden = page !== batch;
    settings.hidden = !settings.contains(page);
    general.hidden = page !== general;
    schedule.hidden = page !== schedule;
  };
  const syncPortals = () => {
    dayHeading.hidden = activePage !== day;
    batchHeading.hidden = activePage !== batch;
    settingsHeading.hidden = settings.hidden;
    vocabularyHeading.hidden = activePage !== vocabulary;
    readerHeading.hidden = activePage !== reader;
  };
  show(day);
  syncPortals();
  // The portals stay stale until the controller explicitly synchronizes them.
  header.addEventListener("worktime:sync-sidebar-headings", syncPortals);
  f.document.documentElement = new f.Node("html");
  f.document.defaultView = f.window;
  f.window.getComputedStyle = f.context.getComputedStyle;
  let editorChanged;
  f.window.MutationObserver = class {
    constructor(callback) {
      editorChanged = callback;
    }
    observe() {}
    disconnect() {}
  };
  f.window.matchMedia = () => ({ matches: true });
  let refresh;
  Object.assign(f.context, {
    setTimeout: f.window.setTimeout,
    clearTimeout: f.window.clearTimeout,
    matchMedia: f.window.matchMedia,
    MutationObserver: class extends f.window.MutationObserver {
      constructor(callback) {
        super();
        refresh = callback;
      }
    },
  });
  vm.runInContext(readMotion(process.argv.includes("--published")), f.context);
  f.run("assets/js/ui/right-sidebar-motion.js");
  const motion = f.app.ui.createRightSidebarMotion(content);
  const live = () => f.effects.filter((effect) => !effect.cancelled);
  const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };
  const finishEffects = () => {
    for (const effect of live()) effect.finish();
    return flush();
  };

  const ready = Promise.withResolvers();
  const handoff = motion.run(general.id, () => show(general), {
    ready: ready.promise,
  });
  const [firstRow, ...exitEffects] = live();
  const titleExit = exitEffects.at(-1);
  assert.equal(firstRow.element, dayRows[0]);
  assert.equal(titleExit.element, dayHeading);
  assert.deepEqual(titleExit.options, firstRow.options);
  assert.equal(
    titleExit.options.duration,
    f.app.ui.sidebarRowMotion.timing.leave,
  );
  assert.equal(titleExit.keyframes[1].translate, "6px 0px");
  assert.equal(dayHeading.inert, true);
  assert(live().every((effect) => effect.startTime === firstRow.startTime));
  assert.deepEqual(
    live().map(({ options }) => options.delay),
    [0, 30, 60, 0],
  );
  firstRow.finish();
  titleExit.finish();
  await flush();
  assert.equal(
    titleExit.cancelled,
    false,
    "Hold the faded title for the handoff",
  );
  assert.equal(activePage, day, "The remaining rows still control the handoff");
  await finishEffects();
  assert.equal(
    activePage,
    day,
    "The page still waits for its readiness signal",
  );
  assert.equal(
    titleExit.cancelled,
    false,
    "Hold the faded title while waiting",
  );
  ready.resolve();
  assert.equal(await handoff, true);
  assert.equal(dayHeading.inert, false);
  assert.equal(dayHeading.hidden, true);
  assert.equal(settingsHeading.hidden, false);
  const [rowEntry, titleEntry, tabsEntry] = live();
  assert.equal(rowEntry.element, generalRow);
  assert.equal(titleEntry.element, settingsHeading);
  assert.equal(tabsEntry.element, settingsTabs);
  assert.deepEqual(titleEntry.options, rowEntry.options);
  assert.deepEqual(tabsEntry.options, titleEntry.options);
  assert.equal(
    titleEntry.options.duration,
    f.app.ui.sidebarRowMotion.timing.enter,
  );
  assert.equal(titleEntry.keyframes[0].translate, "-6px 0px");
  refresh();
  assert.equal(live().length, 3, "The title observer does not replay entry");
  await finishEffects();

  const sharedTitle = motion.run(schedule.id, () => show(schedule));
  assert.equal(settingsTabs.inert, false);
  assert.deepEqual(
    live().map(({ element }) => element),
    [generalRow],
  );
  await finishEffects();
  assert.equal(await sharedTitle, true);
  assert.deepEqual(
    live().map(({ element }) => element),
    [scheduleRow],
  );
  await finishEffects();

  let valid = true;
  const aborted = motion.run(
    "settings-closed",
    () => assert.fail("stale switch"),
    {
      valid: () => valid,
    },
  );
  const [rowExit, settingsTitleExit, tabsExit] = live();
  assert.equal(rowExit.element, scheduleRow);
  assert.equal(settingsTitleExit.element, settingsHeading);
  assert.equal(tabsExit.element, settingsTabs);
  assert.deepEqual(tabsExit.options, rowExit.options);
  assert.deepEqual(tabsExit.options, settingsTitleExit.options);
  assert.equal(
    tabsExit.options.duration,
    f.app.ui.sidebarRowMotion.timing.leave,
  );
  assert.equal(tabsExit.keyframes[1].translate, "6px 0px");
  assert.equal(tabsExit.keyframes[1].opacity, 0);
  assert.equal(settingsHeading.inert, true);
  assert.equal(settingsTabs.inert, true);
  valid = false;
  await finishEffects();
  assert.equal(await aborted, false);
  assert.equal(settingsHeading.inert, false);
  assert.equal(settingsTabs.inert, false);
  assert.equal(activePage, schedule);
  assert.deepEqual(live(), []);

  const pending = motion.run(day.id, () => show(day));
  const superseded = motion.run(general.id, () =>
    assert.fail("superseded switch"),
  );
  const instant = motion.run(schedule.id, () => show(schedule), {
    instant: true,
  });
  assert.equal(await pending, false);
  assert.equal(await superseded, false);
  assert.equal(await instant, true);
  assert.equal(dayHeading.hidden, true);
  assert.equal(settingsHeading.hidden, false);
  refresh();
  assert.deepEqual(live(), []);
  assert.equal(f.stats().cloned, 0);

  show(vocabulary);
  syncPortals();
  refresh();
  await finishEffects();
  const clonesBeforeSettings = f.stats().cloned;
  const beforeSettings = f.effects.length;
  let drawerStarted = false;
  const fromVocabulary = motion.run(general.id, () => {
    const [exit] = live();
    assert.ok(
      exit?.element.hasAttribute("data-sidebar-heading-outgoing"),
      "The vocabulary drawer starts while its title is still leaving",
    );
    drawerStarted = true;
    show(general);
  });
  assert.equal(drawerStarted, true, "Settings starts the drawer immediately");
  const [vocabularyExit, , settingsEntry] = live();
  assert.notEqual(vocabularyExit.element, vocabularyHeading);
  assert.ok(vocabularyExit.element.classList.contains("vocabulary-header"));
  assert.equal(vocabularyExit.element.inert, true);
  assert.deepEqual(vocabularyExit.options, titleExit.options);
  const exitFrames = structuredClone(vocabularyExit.keyframes);
  exitFrames[0].opacity = String(exitFrames[0].opacity);
  assert.deepEqual(exitFrames, [
    { opacity: "1", translate: "0px 0px" },
    { opacity: 0, translate: "6px 0px" },
  ]);
  assert.equal(settings.hidden, false);
  assert.equal(await fromVocabulary, true);
  assert.equal(vocabulary.inert, false);
  assert.equal(vocabularyHeading.hidden, true);
  assert.equal(dayHeading.hidden, true);
  assert.equal(settingsHeading.hidden, false);
  assert.deepEqual(
    f.effects.slice(beforeSettings).map(({ element }) => element),
    [vocabularyExit.element, generalRow, settingsHeading, settingsTabs],
  );
  assert.deepEqual(settingsEntry.options, titleEntry.options);
  assert.deepEqual(settingsEntry.keyframes, titleEntry.keyframes);
  editorChanged();
  await finishEffects();
  assert.deepEqual(
    header.querySelectorAll("[data-sidebar-heading-outgoing]"),
    [],
  );

  const beforeReturn = f.effects.length;
  const closeVocabularySettings = motion.run("settings-closed", () =>
    show(day),
  );
  const [, titleLeave, tabsLeave] = live();
  assert.deepEqual(
    live().map(({ element }) => element),
    [generalRow, settingsHeading, settingsTabs],
  );
  assert.deepEqual(titleLeave.options, titleExit.options);
  assert.deepEqual(tabsLeave.keyframes, titleExit.keyframes);
  assert.equal(vocabularyHeading.hidden, true);
  await finishEffects();
  assert.equal(await closeVocabularySettings, true);
  assert.equal(settingsHeading.hidden, true);
  assert.equal(vocabularyHeading.hidden, true);
  assert.equal(dayHeading.hidden, false);
  const dateEntry = live().at(-1);
  assert.equal(dateEntry.element, dayHeading);
  assert.deepEqual(dateEntry.options, titleEntry.options);
  assert.deepEqual(dateEntry.keyframes, titleEntry.keyframes);
  editorChanged();
  refresh();
  assert.deepEqual(
    live().map(({ element }) => element),
    [...dayRows, dayHeading],
  );
  assert.deepEqual(
    f.effects.slice(beforeReturn).map(({ element }) => element),
    [generalRow, settingsHeading, settingsTabs, ...dayRows, dayHeading],
  );
  await finishEffects();

  assert.equal(
    f.stats().cloned,
    clonesBeforeSettings + 1,
    "Only the vocabulary collapse creates an outgoing title copy",
  );

  show(reader);
  syncPortals();
  refresh();
  await finishEffects();
  const beforeReaderSettings = f.effects.length;
  const readerSettings = motion.run(general.id, () => {
    assert.ok(live()[0]?.element.hasAttribute("data-sidebar-heading-outgoing"));
    show(general);
  });
  assert.equal(
    activePage,
    general,
    "Settings opens during the reader collapse",
  );
  const [readerExit, , readerSettingsEntry] = live();
  assert.notEqual(readerExit.element, readerHeading);
  assert.deepEqual(readerExit.options, vocabularyExit.options);
  assert.deepEqual(readerExit.keyframes, vocabularyExit.keyframes);
  assert.deepEqual(readerSettingsEntry.options, settingsEntry.options);
  assert.deepEqual(readerSettingsEntry.keyframes, settingsEntry.keyframes);
  assert.deepEqual(
    live().map(({ element }) => element),
    [readerExit.element, generalRow, settingsHeading, settingsTabs],
  );
  assert.equal(await readerSettings, true);
  await finishEffects();
  const closeReaderSettings = motion.run("settings-closed", () => show(day));
  await finishEffects();
  assert.equal(await closeReaderSettings, true);
  assert.equal(readerHeading.hidden, true);
  assert.deepEqual(
    live().map(({ element }) => element),
    [...dayRows, dayHeading],
  );
  assert.deepEqual(live().at(-1).options, titleEntry.options);
  assert.deepEqual(
    f.effects.slice(beforeReaderSettings).map(({ element }) => element),
    [
      readerExit.element,
      generalRow,
      settingsHeading,
      settingsTabs,
      generalRow,
      settingsHeading,
      settingsTabs,
      ...dayRows,
      dayHeading,
    ],
  );
  await finishEffects();
  for (const [tool, toolHeading] of [
    [vocabulary, vocabularyHeading],
    [reader, readerHeading],
  ]) {
    await motion.run(general.id, () => show(general), { instant: true });
    const expandFromSettings = motion.run("settings-closed", () => show(tool));
    assert.equal(activePage, general);
    assert.deepEqual(
      live().map(({ element }) => element),
      [generalRow, settingsHeading, settingsTabs],
    );
    await finishEffects();
    assert.equal(await expandFromSettings, true);
    assert.equal(dayHeading.hidden, true);
    editorChanged();
    refresh();
    assert.deepEqual(
      live().map(({ element }) => element),
      [toolHeading],
    );
    assert.deepEqual(live()[0].options, titleEntry.options);
    await finishEffects();
  }
  await motion.run(day.id, () => show(day), { instant: true });
  for (const [destination, outgoing, incoming] of [
    [batch, dayHeading, batchHeading],
    [day, batchHeading, dayHeading],
  ]) {
    const task = motion.run(destination.id, () => {
      f.document.timeline.currentTime += 1000;
      show(destination);
    });
    const exit = live().find(({ element }) => element === outgoing);
    assert.equal(exit.startTime, undefined);
    await finishEffects();
    assert.equal(await task, true);
    assert.equal(exit.cancelled, true);
    assert.equal(outgoing.hidden, true);
    assert.equal(incoming.hidden, false);
    const entry = live().find(({ element }) => element === incoming);
    assert.equal(entry.startTime, live()[0].startTime);
    assert.equal(entry.startTime, undefined);
    assert.equal(entry.keyframes[0].opacity, 0);
    refresh();
    assert.equal(
      live().filter(({ element }) => element === incoming).length,
      1,
    );
    await finishEffects();
  }
  motion.dispose();
  f.app.ui.motion.dispose();
  console.log("Sidebar title tracks share the first row's phases and timing.");
}

verify()
  .then(verifyCoordinatedTransition)
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
