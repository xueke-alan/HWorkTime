"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const postcss = require("postcss");
const { JSDOM } = require("jsdom");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const agendaSource = read("assets/js/ui/agenda.js");
const agendaFunctions = acorn
  .parse(agendaSource, { ecmaVersion: "latest" })
  .body.find((node) => node.expression?.left?.property?.name === "createAgenda")
  .expression.right.body.body;
const flush = () => new Promise(setImmediate);

function setup(markup, feature) {
  const { window } = new JSDOM(markup, { url: "https://worktime.test/" });
  const { document } = window;
  const $ = (id) => document.getElementById(id);
  const app = {
    ui: {},
    domain: {},
    services: {},
    i18n: { message: (key) => key },
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    document,
    window,
    $,
    CSS: { escape: (value) => value },
    queueMicrotask,
  });
  const run = (file) =>
    vm.runInContext(read(file), context, { filename: file });
  run(
    published
      ? "_site/assets/js/ui/agenda-feature.min.js"
      : "assets/js/ui/" + feature + ".js",
  );
  const listen = (node, event, callback) =>
    node.addEventListener(event, callback);
  return { window, document, $, app, context, run, listen };
}

function verifyDayList() {
  const { window, document, $, app } = setup("", "agenda");
  const day = "2026-12-12";
  Object.assign(app.i18n, {
    language: "en",
    t: (key) => key,
    date: String,
    number: String,
    plural: (count) => count + " events",
  });
  // Use the actual frame, list and editor markup with only the outer UI adapters stubbed.
  function component(path) {
    const compiled = ts.transpileModule(read("src/" + path), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });
    const exports = {};
    vm.runInNewContext(compiled.outputText, {
      exports,
      WorkTimeApp: app,
      require(name) {
        if (name === "react" || name === "react/jsx-runtime")
          return require(name);
        if (name === "react-dom") return { createPortal: () => null };
        if (name.startsWith("antd/es/"))
          return require(name.replace("antd/es/", "antd/lib/"));
        if (name === "../components/Select")
          return component("components/Select.tsx");
        if (name === "../components/NumberInput")
          return component("components/NumberInput.tsx");
        if (name === "../tabler-icons") return component("tabler-icons.tsx");
        if (name === "../workspace/ToolbarSegmented")
          return component("workspace/ToolbarSegmented.tsx");
        if (
          name === "./select-model" ||
          name === "./number-input-model" ||
          name === "./field-paint"
        )
          return component("components/" + name.slice(2) + ".ts");
        if (name === "./AgendaProperties")
          return component("agenda/AgendaProperties.tsx");
        if (name === "../SidebarLayout") return { SidebarHeader: "header" };
        if (name === "../ApplicationTheme") return { useLanguage() {} };
        return {};
      },
    });
    return exports;
  }
  const frame = component("workspace/views/AgendaDayFrame.tsx").default;
  const { AgendaList, AgendaToolbar } = component("agenda/AgendaLists.tsx");
  const { AgendaEditor } = component("agenda/AgendaEditor.tsx");
  document.body.innerHTML = renderToStaticMarkup(React.createElement(frame));
  // The 20px heading and the 36px back button must share a center line,
  // including when the draft notice appears. Check the shipped CSS too.
  document.body.className = "agenda-editor";
  const bar = $("agendaBack").parentElement;
  assert.equal($("agendaFormTitle").parentElement, bar);
  assert.equal($("agendaDraft").parentElement, bar);
  const styles = postcss.parse(
    read((published ? "_site/" : "") + "assets/css/agenda-view.css"),
  );
  const layout = {};
  styles.walkRules((rule) => {
    if (
      rule.selector.includes(".agenda-day-toolbar") &&
      bar.matches(rule.selector)
    )
      rule.walkDecls((decl) => {
        layout[decl.prop] = decl.value;
      });
  });
  assert.equal(layout.display, "flex");
  assert.equal(layout["align-items"], "center");
  let paints = 0;
  app.ui.workspaceViews = {
    AgendaToolbar(host, props) {
      host.innerHTML = renderToStaticMarkup(
        React.createElement(AgendaToolbar, props),
      );
    },
    AgendaList(host, props) {
      paints++;
      host.innerHTML = renderToStaticMarkup(
        React.createElement(AgendaList, props),
      );
    },
  };
  const list = app.ui.createAgendaDayList({
    element: $,
    labelTime: (item) => item.time,
    statusLabel: (status) => status,
  });
  const entries = ["pending", "in-progress", "completed", "cancelled"].map(
    (status, i) => ({
      id: String(i),
      title: "Task " + i,
      status,
      note: "<note>",
      time: i ? "09:00–10:00" : "All day",
    }),
  );
  const ids = () =>
    Array.from(
      $("agendaList").querySelectorAll("[data-agenda-edit]"),
      (node) => node.dataset.agendaEdit,
    );
  list.render(day, entries, false);
  assert.deepEqual(ids(), ["0", "1", "2", "3"]);
  assert.equal(
    $("agendaList").querySelector("small span").textContent,
    "All day",
  );
  assert.equal(
    $("agendaList").querySelector(".agenda-note").textContent,
    "<note>",
  );
  assert.deepEqual(
    Array.from(
      document.querySelectorAll(".agenda-filter-count"),
      (node) => node.textContent,
    ),
    ["4", "2"],
  );
  for (let i = 0; i < 100; i++) list.render(day, entries, false);
  assert.equal(paints, 1, "Unchanged views skip all 100 repeated list renders");
  $("agendaList").scrollTop = 80;
  list.filter(true);
  assert.equal($("agendaList").scrollTop, 0);
  assert.deepEqual(ids(), ["0", "1"]);
  assert.equal($("agendaListCount").textContent, "2 events");
  list.render(day, entries, true);
  assert(!$("agendaList").querySelector("button:enabled"));
  list.render(day, entries, false);
  assert($("agendaList").querySelector("button:enabled"));
  app.i18n.language = "ja";
  const beforeLocale = paints;
  list.render(day, entries, false);
  assert.equal(paints, beforeLocale + 1);
  const closed = entries.slice(2);
  list.render(day, closed, false);
  assert.match($("agendaList").textContent, /pendingEmpty/);
  assert($("agendaList").querySelector('[data-agenda-filter="all"]'));
  assert(!$("agendaList").querySelector("[data-agenda-start]"));
  list.reveal("2");
  assert.deepEqual(
    ids(),
    ["2", "3"],
    "A restored closed task is reachable for focus",
  );
  list.filter(true);
  list.render("2026-12-13", entries, false);
  const modes = $("agendaListActions").querySelectorAll(
    '.toolbar-segmented input[type="radio"]',
  );
  assert.equal(modes.length, 2);
  assert(modes[0].checked);
  assert.equal(ids().length, 4);
  const multi = document.querySelector('[data-agenda-tool="multi"]');
  assert(!multi.disabled);
  assert.equal(multi.getAttribute("aria-label"), "agenda.multi");
  list.render("2026-12-03", [], false);
  assert(!document.querySelector('[data-agenda-tool="multi"]'));
  assert($("agendaList").querySelector(".notification-empty-icon"));
  assert($("agendaCreate").contains($("agendaNew")));
  assert(!$("agendaCreate").hidden);
  const noMatches = renderToStaticMarkup(
    React.createElement(AgendaList, { items: [], searching: true }),
  );
  assert.match(noMatches, /agenda.noMatches/);
  assert.doesNotMatch(noMatches, /data-agenda-start/);
  $("agendaFields").innerHTML = renderToStaticMarkup(
    React.createElement(AgendaEditor, {
      draft: {
        ...entries[1],
        category: "Team",
        color: "#4080aa",
        priority: "high",
        scope: "all",
        repeat: {
          mode: "weekly",
          days: [1, 3],
          interval: 2,
          count: 8,
          until: "",
        },
      },
      categories: () => [["Team", "#4080aa"]],
      series: () => true,
      startDate: () => day,
      view: {},
      change() {},
    }),
  );
  assert.equal(
    $("agendaFields").querySelector('input[type="color"]').value,
    "#4080aa",
  );
  assert.equal(
    $("agendaFields").querySelectorAll(
      '.agenda-repeat-days [aria-pressed="true"]',
    ).length,
    2,
  );
  assert.equal($("agendaFields").querySelectorAll(".hw-combobox").length, 4);
  assert(
    $("agendaFields")
      .querySelector('[aria-label="agenda.scope"]')
      .textContent.includes("agenda.seriesAll"),
  );
  assert(!$("agendaFields").querySelector("select"));
  const { AgendaTools } = component("agenda/AgendaTools.tsx");
  $("agendaTools").innerHTML = renderToStaticMarkup(
    React.createElement(AgendaTools, {
      search: {
        text: "review",
        from: "",
        to: "",
        category: "Team",
        priority: "high",
        status: "pending",
      },
      action: { kind: "move", date: day },
      categories: [["Team", "#4080aa"]],
      matches: 20,
      selected: 2,
    }),
  );
  assert.equal($("agendaQuery").value, "review");
  const filters = $("agendaTools").querySelector("details");
  assert(!filters.open);
  assert.equal(
    filters.querySelector("summary .agenda-filter-count").textContent,
    "3",
  );
  assert.equal(filters.querySelectorAll('[role="combobox"], input').length, 5);
  assert.equal($("agendaTools").querySelector("fieldset input").value, day);
  assert.equal($("agendaTools").querySelector(".agenda-apply").disabled, false);
  const status = $("agendaItemStatus");
  assert.equal(status.querySelectorAll('input[type="radio"]').length, 4);
  assert.equal(status.querySelector(":checked").value, "in-progress");
  assert(status.closest("fieldset").querySelector("legend"));
  window.close();
}

async function verifyEditorPreload() {
  const { app, document, window } = setup("", "agenda-editor");
  const css = Promise.withResolvers();
  const module = Promise.withResolvers();
  const requests = [];
  let valid = true;
  app.services.assets = {
    style(_file, options) {
      requests.push(options?.fetchPriority ?? "foreground CSS");
      return css.promise;
    },
  };
  app.ui.fileWorkspace = {
    loadAgenda() {
      requests.push("module");
      return module.promise;
    },
  };
  const { warm, load } = app.ui.agendaEditorAssets;
  const cancelled = warm(document, () => valid);
  await flush();
  assert.deepEqual(requests, ["low"]);
  valid = false;
  css.resolve();
  await cancelled;
  assert.deepEqual(requests, ["low"]);
  valid = true;
  const warming = warm(document, () => valid);
  await flush();
  assert.deepEqual(requests, ["low", "low", "module"]);
  const opening = load(document);
  const editorModule = { mount() {} };
  module.resolve(editorModule);
  await warming;
  assert.equal(await opening, editorModule);
  assert.deepEqual(requests, ["low", "low", "module", "foreground CSS"]);
  window.close();
}

async function verifyEditor() {
  const f = setup(
    `
    <button id="menu">Menu</button>
    <section id="pane">
      <button id="agendaNew">New</button><button id="agendaBack">Back</button>
      <div id="agendaList"><button id="opener" data-agenda-edit="item">Edit</button>
      </div>
      <h2 id="agendaFormTitle"></h2><p id="agendaDraft"></p>
      <div class="agenda-editor-body"><form id="agendaForm"><fieldset id="agendaFields"></fieldset></form></div>
      <div class="agenda-actions"></div><p id="agendaError"></p><p id="agendaStatus"></p>
    </section><div id="calendar"></div><section id="summary"></section>
  `,
    "agenda-editor",
  );
  const { $, window, document, app, context, listen } = f;
  if (!published) f.run("assets/js/ui/agenda-memo.js");
  const model = { selected: "2026-12-10", state: { agenda: [] } };
  const pane = $("pane");
  let stored;
  let approval = true;
  let submission;
  let active = true;
  let mountOptions;
  let view;
  let mountCount = 0;
  let moduleCalls = 0;
  let styleCalls = 0;
  const module = Promise.withResolvers();
  let css = Promise.withResolvers();
  const writes = [];
  const memoWrites = [];
  const updateDraft = (patch) => {
    Object.assign(mountOptions.draft, patch);
    mountOptions.changed();
  };
  window.confirm = () => approval;
  $("opener").getClientRects = () => [{}];
  window.HTMLElement.prototype.scrollIntoView = () => {};
  app.ui.popover = { anyOpen: () => false };
  app.ui.fileWorkspace = {
    loadAgenda() {
      moduleCalls++;
      return module.promise;
    },
  };
  app.services.assets = {
    style(file) {
      assert.equal(file, "assets/css/agenda-editor.css");
      styleCalls++;
      return css.promise;
    },
  };
  app.services.archive = { uuid: () => "created" };
  let schedulePaints = 0;
  app.ui.createAgendaSchedule = () => ({
    values: () => stored,
    setValue({ date, endDate = date, allDay = true, start = "", end = "" }) {
      stored = { date, endDate, allDay, start, end };
    },
    render() {
      schedulePaints++;
    },
    close() {},
    dispose() {},
  });
  app.ui.rightSidebarMotion = {
    async run(_page, commit, { ready, valid, refresh }) {
      assert(
        refresh,
        "A new agenda handoff must supersede an earlier request to the same page",
      );
      $("menu").focus();
      if ((await ready) !== false && valid()) commit();
    },
  };
  f.run("assets/js/domain/time.js");
  f.run("assets/js/domain/agenda.js");
  const render = () => form.update();
  Object.assign(context, {
    model,
    t: (key) => key,
    rules: app.domain.agenda,
    calendar: $("calendar"),
    render,
    actions: { render },
    weekView: 0,
    application: {
      saveAgenda(item) {
        const write = Promise.withResolvers();
        writes.push({ ...write, item });
        return write.promise;
      },
      saveMemo(text) {
        assert.equal(
          controller.isBusy(),
          false,
          "Memo waits for the agenda's atomic write",
        );
        const deferred = Promise.withResolvers();
        memoWrites.push({ ...deferred, text });
        return deferred.promise;
      },
    },
    summary: $("summary"),
  });
  const controller = vm.runInContext(
    [
      "let busy = false, disposed = false, pendingCreateId = null, agendaWrite = null;",
      ...agendaFunctions
        .filter(({ id }) =>
          [
            "changeSidebar",
            "click",
            "perform",
            "submitAgendaForm",
            "waitForAgendaWrite",
            "prepareAgendaArchive",
          ].includes(id?.name),
        )
        .map(({ start, end }) => agendaSource.slice(start, end)),
      ...agendaFunctions
        .filter((node) =>
          node.declarations?.some(({ id }) => id.name === "memo"),
        )
        .map(({ start, end }) => agendaSource.slice(start, end)),
      "({ changeSidebar, click, submitAgendaForm, prepareAgendaArchive, memo, isBusy: () => busy });",
    ].join("\n"),
    context,
  );
  const form = app.ui.createAgendaEditor({
    pane,
    model,
    document,
    window,
    element: $,
    render,
    t: context.t,
    canAnimate: () => false,
    closeRowMenus() {},
    onOpen() {},
    onDraftChange() {},
    changeSidebar: controller.changeSidebar,
    isActive: () => active,
    isBusy: controller.isBusy,
  });
  context.form = form;
  controller.memo.bind(listen);
  form.bind(listen, (event) => {
    submission = controller.submitAgendaForm(event);
  });
  form.reset();
  assert.equal(
    moduleCalls + styleCalls,
    0,
    "The editor loads only when opened",
  );
  const open = () =>
    form.show((opener) => {
      form.open(opener);
      form.reset();
      form.focusTitle({ preventScroll: true });
    });
  $("opener").focus();
  const blocked = open();
  module.resolve({
    mount(host, options) {
      mountOptions = options;
      mountCount++;
      host.innerHTML =
        '<textarea id="agendaTitle"></textarea><textarea id="agendaNote"></textarea>';
      host.append(options.schedule);
      return {
        update(state) {
          view = state;
        },
        dispose() {
          host.replaceChildren();
        },
      };
    },
  });
  css.reject(Error("style unavailable"));
  await blocked;
  assert.equal(mountCount, 0);
  assert.match($("agendaError").textContent, /edit/);
  assert.equal(form.isOpen, false);
  css = Promise.withResolvers();
  $("opener").focus();
  const superseded = open();
  await flush();
  active = false;
  form.discard();
  css.resolve();
  await superseded;
  assert(!form.isOpen, "A late editor load must not reopen a departed view");
  assert.equal(document.activeElement, $("menu"));

  active = true;
  $("opener").focus();
  $("agendaList").scrollTop = 74;
  const opened = open();
  await opened;
  await flush();
  assert.equal(mountCount, 1);
  assert.equal(moduleCalls, 1);
  assert.equal(styleCalls, 2);
  assert.equal(document.activeElement, $("agendaTitle"));

  const beforeTyping = schedulePaints;
  for (let i = 1; i <= 20; i++) updateDraft({ title: "x".repeat(i) });
  updateDraft({ title: "Keep this draft", note: "notes" });
  assert.equal(
    schedulePaints,
    beforeTyping,
    "Typing must not redraw date/time controls",
  );
  $("agendaForm").dispatchEvent(
    new window.Event("submit", { cancelable: true }),
  );
  await flush();
  assert(view.busy && view.locked);
  assert.equal(writes[0].item.title, "Keep this draft");
  writes[0].resolve({ persisted: false });
  await submission;
  assert.equal($("agendaError").textContent, "saveFailed");
  assert.equal(form.values().note, "notes");
  assert(form.isOpen && form.hasDraft() && !view.busy);
  assert.equal(document.activeElement, $("agendaTitle"));

  const escape = () =>
    $("agendaTitle").dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
  approval = false;
  escape();
  await flush();
  assert(form.isOpen && form.hasDraft());
  approval = true;
  $("agendaList").scrollTop = 0;
  escape();
  await flush();
  assert.equal(document.activeElement, $("opener"));
  assert.equal($("agendaList").scrollTop, 74);
  assert(!form.isOpen && !form.hasDraft());

  $("opener").focus();
  await open();
  $("opener").remove();
  mountOptions.cancel();
  await flush();
  assert.equal(document.activeElement, $("agendaNew"));

  await controller.click({ target: $("agendaNew") });
  assert(form.values().allDay);
  assert.equal(form.values().start, "");
  updateDraft({ title: "Saved draft" });
  $("agendaForm").dispatchEvent(
    new window.Event("submit", { cancelable: true }),
  );
  await flush();
  model.state.agenda.push(writes[1].item);
  $("agendaList").innerHTML =
    '<button data-agenda-edit="created">Saved</button>';
  writes[1].resolve({ persisted: true });
  await submission;
  assert.equal(document.activeElement.dataset.agendaEdit, "created");
  assert(!form.isOpen && !form.hasDraft());
  assert.equal(mountCount, 1, "Reopening reuses the mounted editor");
  const savedEntry = document.activeElement;
  form.open();
  form.focusTitle();
  form.discard();
  form.open();
  await flush();
  assert.equal(
    document.activeElement,
    savedEntry,
    "A closed form cannot focus a later session",
  );
  form.reset(null, {
    initialSchedule: { date: model.selected, allDay: false, start: "09:00" },
  });
  assert.equal(form.values().start, "09:00");
  assert(!form.hasDraft(), "A newly selected time range is the draft baseline");
  form.reset(writes[1].item, {
    retainedDraft: {
      title: "Unsaved title after moving",
      note: "unsaved",
      status: "completed",
    },
  });
  assert.equal(form.values().title, "Unsaved title after moving");
  assert.equal(form.values().date, writes[1].item.date);
  assert(form.hasDraft());

  form.reset();
  updateDraft({ title: "Submitted" });
  const submit = () =>
    $("agendaForm").dispatchEvent(
      new window.Event("submit", { cancelable: true }),
    );
  submit();
  await flush();
  const pendingSave = writes[2];
  updateDraft({ title: "Typed during save" });
  const memoInput = $("agendaMemo");
  const typeMemo = (text) => {
    memoInput.value = text;
    memoInput.dispatchEvent(new window.Event("input"));
  };
  typeMemo("in progress");
  let captured = false;
  const archive = controller.prepareAgendaArchive().then(() => {
    captured = true;
  });
  await flush();
  assert(!captured && memoWrites.length === 0);
  model.state.agenda = [pendingSave.item];
  pendingSave.resolve({ persisted: true });
  await submission;
  await flush();
  assert(form.isOpen && form.hasDraft());
  assert.equal(form.values().title, "Typed during save");
  assert.equal(
    form.id,
    pendingSave.item.id,
    "Retry updates the item already saved",
  );
  assert.equal(memoWrites[0].text, "in progress");
  typeMemo("latest before archive");
  model.state.memo = memoWrites[0].text;
  memoWrites[0].resolve({ persisted: true });
  await flush();
  assert(!captured);
  assert.equal(memoWrites[1].text, "latest before archive");
  model.state.memo = memoWrites[1].text;
  memoWrites[1].resolve({ persisted: true });
  await archive;
  assert(captured && form.hasDraft());
  form.dispose();
  window.close();
}

async function verifyMemo() {
  const { window, $, app, listen } = setup(
    '<section id="summary"></section>',
    "agenda-memo",
  );
  const model = { state: { memo: "stored" } };
  const writes = [];
  let renders = 0;
  const memo = app.ui.createAgendaMemo({
    summary: $("summary"),
    model,
    t: (key) => key,
    save(text) {
      const deferred = Promise.withResolvers();
      writes.push({ text, ...deferred });
      return deferred.promise;
    },
    onSaveSettled() {
      renders++;
      memo.render();
    },
  });
  const input = $("agendaMemo");
  const retry = $("agendaMemoRetry");
  const status = $("agendaMemoStatus");
  const type = (text) => {
    input.value = text;
    input.dispatchEvent(new window.Event("input"));
  };
  const finish = (index) => {
    model.state.memo = writes[index].text;
    writes[index].resolve({ persisted: true });
  };
  memo.bind(listen);
  memo.render();
  assert.equal(input.value, "stored");
  type("first");
  await flush();
  type("second");
  type("latest");
  let captured = false;
  const archive = memo.prepareArchive().then(() => {
    captured = true;
  });
  assert.deepEqual(
    writes.map(({ text }) => text),
    ["first"],
  );
  finish(0);
  await flush();
  assert(!captured && memo.hasDraft());
  assert.deepEqual(
    writes.map(({ text }) => text),
    ["first", "latest"],
  );
  assert.equal(input.value, "latest");
  finish(1);
  await archive;
  assert.equal(model.state.memo, "latest");
  assert(!memo.hasDraft());
  assert.equal(renders, 0, "Saving memo text does not refresh the workspace");

  type("failed");
  await flush();
  type("retain newer input");
  const blocked = assert.rejects(memo.prepareArchive(), /saveFailed/);
  writes[2].reject(Error("unavailable"));
  await blocked;
  assert.equal(renders, 1, "A failed write still refreshes storage notices");
  assert.equal(writes.length, 3, "A failed attempt stops the automatic queue");
  assert.equal(status.textContent, "saveFailed");
  assert(!retry.hidden && memo.hasDraft());
  memo.render();
  assert.equal(input.value, "retain newer input");
  retry.click();
  await flush();
  assert.equal(writes[3].text, "retain newer input");
  writes[3].resolve({ persisted: false });
  await flush();
  assert(!retry.hidden);
  const retriedArchive = memo.prepareArchive();
  await flush();
  assert.equal(writes[4].text, "retain newer input");
  finish(4);
  await retriedArchive;
  assert(retry.hidden && !memo.hasDraft());
  assert.equal(status.textContent, "saved");
  assert.equal(model.state.memo, "retain newer input");
  type("outgoing");
  await flush();
  const beforeDisposal = renders;
  memo.dispose();
  finish(5);
  await flush();
  assert.equal(renders, beforeDisposal);
  window.close();
}

verifyEditorPreload()
  .then(verifyDayList)
  .then(verifyEditor)
  .then(verifyMemo)
  .then(() => {
    console.log(
      "Agenda filters, status controls, render reuse, draft and focus recovery, and serial memo saves verified in Node.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
