"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const past = "2026-11-30";
const today = "2026-12-01";
const tomorrow = "2026-12-02";

class Field extends EventTarget {
  value = "";
  validity = { valid: true };
  textContent = "";
  attributes = new Map();
  dataset = {};
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  close() {
    this.open = false;
  }
  focus() {
    this.focused = true;
  }
}

async function verify() {
  const document = Object.assign(new EventTarget(), {
    querySelector: () => null,
  });
  const window = new EventTarget();
  const fields = new Map();
  const element = (id) => {
    if (!fields.has(id)) fields.set(id, new Field());
    return fields.get(id);
  };
  const breaks = ["breakStart1", "breakEnd1", "breakStart2", "breakEnd2"].map(
    element,
  );
  element("breaksList").querySelectorAll = () => breaks;
  element("scheduleEditToggle").querySelector = () => element("editIcon");
  const app = {
    data: {},
    domain: {},
    i18n: {
      t: (key, values) =>
        key === "settings.currentSchedule"
          ? `今日 ${values.date} 排班时间`
          : key,
      message: String,
      canonical: String,
    },
    ui: {
      secondary: {},
      workspaceViews: {
        scheduleRangeChoice: { value: "day", disabled: true },
        setTimeValue: (input, value) => {
          input.value = value;
        },
        setNumberValue: (input, value) => {
          input.value = value;
        },
        setDateValue: (input, value) => {
          input.value = value;
        },
      },
    },
  };
  const context = vm.createContext({ WorkTimeApp: app, document, window });
  for (const file of [
    "assets/data/calendars.js",
    "assets/data/major-festivals.js",
    "assets/data/struggle-days.js",
    ...["time", "calendar", "records", "state", "schedule", "validation"].map(
      (name) => "assets/js/domain/" + name + ".js",
    ),
    "assets/js/ui/elements.js",
    "assets/js/ui/workspace.js",
    "assets/js/controllers/settings.js",
  ])
    vm.runInContext(read(file), context, { filename: file });
  const { state, schedule, time, validation } = app.domain;
  const calendarSource = read("assets/js/ui/calendar.js");
  const previewTimes = vm.runInNewContext(
    "(" +
      calendarSource.slice(
        calendarSource.indexOf("  function schedulePreviewTimes("),
        calendarSource.indexOf("  function renderSchedulePreview("),
      ) +
      ")",
    { C: time },
  );
  const makeSchedule = (start, end, breaks) =>
    schedule.validateSchedule({ workStart: start, workEnd: end, breaks });
  const old = makeSchedule("07:00", "16:30", [
    { start: 720, end: 780 },
    { start: 930, end: 945 },
  ]);
  const current = makeSchedule("08:30", "18:30", [
    { start: 720, end: 780 },
    { start: 930, end: 945 },
    { start: 1050, end: 1080 },
  ]);
  const next = makeSchedule("09:00", "18:00", []);
  assert.deepEqual(Array.from(previewTimes(current)), [
    "08:30–18:30",
    "12:00–13:00",
    "15:30–15:45",
  ]);
  assert.deepEqual(Array.from(previewTimes(next)), ["09:00–18:00", "—", "—"]);
  const model = {
    today,
    selected: past,
    calendarSelected: past,
    schedulePreview: null,
    state: {
      ...state.defaultState(),
      scheduleRanges: [
        { start: past, end: past, schedule: old },
        { start: today, end: today, schedule: current },
        { start: tomorrow, end: null, schedule: next },
      ],
    },
  };
  let date = today,
    attempts = 0,
    requirementSaves = 0,
    canEnterMonth = false,
    requestMonthCount = 0,
    finishSave,
    exited = false;
  const controller = app.ui.secondary.settings({
    core: { ...time, ...schedule, ...validation },
    element,
    model,
    clock: { today: () => date },
    actions: {
      open: (id) => {
        element(id).open = true;
      },
      closeSettings: () => {
        exited = true;
      },
      showScheduleMonth() {
        requestMonthCount++;
        return canEnterMonth;
      },
      renderSchedulePreview() {},
      render() {},
      toast() {},
      saveFeedback() {},
    },
    application: {
      applySchedule(candidate) {
        attempts++;
        return new Promise((resolve) => {
          finishSave = (persisted) => {
            if (persisted) model.state = candidate;
            resolve({ persisted, error: { message: "storage failure" } });
          };
        });
      },
      async saveSettings(settings, requirements) {
        requirementSaves++;
        model.state = {
          ...model.state,
          settings,
          overtimeRequirements: requirements,
        };
        return { changed: true, persisted: true };
      },
    },
  });
  const workspace = app.ui.createWorkspace({
    model,
    element,
    document,
    window,
    notifications: {
      renderOAStaleNotice() {},
      updateNotificationEmptyState() {},
    },
    refreshSettings: controller.refreshSettings,
    renderStats() {},
    renderCalendar() {},
  });
  const fire = (id, type) =>
    element(id).dispatchEvent(new Event(type, { cancelable: true }));
  const rangeChoice = app.ui.workspaceViews.scheduleRangeChoice;
  const setRange = (range) => {
    rangeChoice.value = range;
    fire("settingsForm", "change");
  };
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  const submit = () => fire("settingsForm", "submit");
  const toggleEdit = () => element("scheduleEditToggle").onclick();
  const selectDate = (selected) => {
    model.calendarSelected = selected;
    if (selected) model.selected = selected;
    controller.refreshSettings(false);
  };
  const previewFor = (day) =>
    schedule.scheduleForDate(model.state, day, model.schedulePreview);

  controller.bind();
  fire("settingsPane", "settings-open");
  assert.equal(
    element("currentScheduleTitle").textContent,
    "今日 2026/12/01 排班时间",
  );
  assert.equal(element("currentScheduleWork").textContent, "08:30–18:30");
  assert.equal(
    element("currentScheduleBreaks").textContent,
    "12:00–13:00 · 15:30–15:45 · 17:30–18:00",
  );
  assert.equal(element("scheduleRangeDate").value, past);
  assert.equal(element("standardStart").value, "07:00");
  selectDate(today);
  assert.equal(element("scheduleRangeDate").value, today);
  assert.deepEqual(
    breaks.map(({ value }) => value),
    ["12:00", "13:00", "15:30", "15:45"],
  );
  assert.equal(rangeChoice.value, "day");
  assert.equal(rangeChoice.disabled, true);
  assert.equal(element("scheduleEditFields").disabled, true);
  assert.equal(element("scheduleConfirm").disabled, true);
  assert.equal(element("overtimeRequirementsFields").disabled, false);
  assert.equal(element("editIcon").attributes.get("href"), "#icon-edit");
  assert.equal(element("scheduleEditToggleLabel").textContent, "settings.edit");
  assert.equal(element("scheduleEditToggle").dataset.editing, "false");
  submit();
  assert.equal(attempts, 0);
  await toggleEdit();
  assert.equal(requestMonthCount, 1);
  assert.equal(element("scheduleEditFields").disabled, true);
  assert.equal(model.schedulePreview, null);
  canEnterMonth = true;
  await toggleEdit();
  assert.equal(element("scheduleEditFields").disabled, false);
  assert.equal(rangeChoice.disabled, false);
  assert.equal(element("scheduleConfirm").disabled, false);
  assert.equal(element("overtimeRequirementsFields").disabled, true);
  assert.equal(element("settingsGeneralTab").disabled, true);
  assert.equal(element("settingsPersonalTab").disabled, true);
  assert.equal(element("editIcon").attributes.get("href"), "#icon-close");
  assert.equal(element("scheduleEditToggle").dataset.editing, "true");
  assert.equal(
    element("scheduleEditToggleLabel").textContent,
    "copy.4d0b4688c7",
  );
  assert.equal(model.schedulePreview.start, today);
  assert.equal(model.schedulePreview.end, today);
  assert.equal(previewFor(past).workStart, "07:00");
  assert.equal(previewFor(tomorrow).workStart, "09:00");
  element("standardStart").value = "08:40";
  fire("settingsForm", "input");
  assert.equal(previewFor(today).workStart, "08:40");
  await toggleEdit();
  assert.equal(model.schedulePreview, null);
  assert.equal(element("scheduleEditToggleLabel").textContent, "settings.edit");
  assert.equal(element("scheduleEditToggle").dataset.editing, "false");
  assert.equal(element("scheduleEditFields").disabled, true);
  assert.equal(element("scheduleConfirm").disabled, true);
  assert.equal(element("overtimeRequirementsFields").disabled, false);
  assert.equal(element("settingsGeneralTab").disabled, false);
  assert.equal(element("settingsPersonalTab").disabled, false);
  assert.equal(element("standardStart").value, "08:30");
  assert.equal(element("scheduleEditToggle").focused, true);

  const requirement = element("overtimeRequirement0");
  requirement.value = "1.5";
  fire("overtimeRequirementsForm", "input");
  await settled();
  assert.equal(requirementSaves, 1);
  assert.equal(model.state.overtimeRequirements[0], 90);

  await toggleEdit();

  element("standardStart").value = "08:45";
  fire("settingsForm", "input");
  selectDate(tomorrow);
  const browse = new Event("click", { cancelable: true });
  Object.defineProperty(browse, "target", {
    value: {
      closest: (selector) =>
        selector.includes("#nextMonth") ? element("nextMonth") : null,
    },
  });
  assert.equal(document.dispatchEvent(browse), true);
  controller.refreshSettings();
  assert.equal(
    element("currentScheduleTitle").textContent,
    "今日 2026/12/01 排班时间",
  );
  assert.equal(element("currentScheduleWork").textContent, "08:30–18:30");
  assert.equal(element("scheduleRangeDate").value, tomorrow);
  assert.equal(element("standardStart").value, "08:45");
  assert.ok(controller.hasScheduleDraft());
  assert.equal(previewFor(today).workStart, "08:30");
  assert.equal(previewFor(tomorrow).workStart, "08:45");

  requirement.value = "2.5";
  fire("overtimeRequirementsForm", "input");
  fire("overtimeRequirementsForm", "change");
  await settled();
  assert.equal(requirementSaves, 1);
  assert.equal(model.state.overtimeRequirements[0], 90);
  requirement.value = "1.5";
  assert.equal(schedule.scheduleForDate(model.state, today).workStart, "08:30");

  selectDate(null);
  assert.equal(element("scheduleRangeDate").value, "");
  assert.equal(element("scheduleConfirm").disabled, true);
  assert.equal(element("scheduleDraftApply").disabled, true);
  assert.equal(model.schedulePreview.schedule, null);
  submit();
  assert.equal(attempts, 0);

  selectDate(past);
  setRange("week");
  assert.equal(element("scheduleConfirm").disabled, false);
  assert.equal(model.schedulePreview.start, past);
  assert.equal(model.schedulePreview.end, "2026-12-06");
  assert.equal(previewFor("2026-12-06").workStart, "08:45");
  assert.equal(previewFor("2026-12-07").workStart, "09:00");

  selectDate(today);
  setRange("day");
  breaks[1].value = "";
  fire("settingsForm", "input");
  assert.equal(model.schedulePreview.schedule, null);
  submit();
  assert.ok(element("settingsError").textContent);
  assert.equal(attempts, 0);
  breaks[1].value = "13:00";
  fire("settingsForm", "input");
  assert.equal(previewFor(today).workStart, "08:45");
  assert.equal(previewFor(tomorrow).workStart, "09:00");

  submit();
  assert.equal(element("scheduleEditFields").disabled, true);
  assert.equal(element("overtimeRequirementsFields").disabled, true);
  assert.equal(rangeChoice.disabled, true);
  assert.equal(element("currentScheduleWork").textContent, "08:30–18:30");
  submit();
  assert.equal(attempts, 1);
  finishSave(false);
  await settled();
  assert.match(element("settingsError").textContent, /storage failure/);
  assert.equal(element("scheduleEditFields").disabled, false);
  assert.equal(element("overtimeRequirementsFields").disabled, true);
  assert.equal(rangeChoice.value, "day");
  assert.equal(rangeChoice.disabled, false);
  assert.equal(previewFor(today).workStart, "08:45");
  assert.equal(element("standardStart").value, "08:45");
  assert.equal(element("currentScheduleWork").textContent, "08:30–18:30");
  submit();
  finishSave(true);
  await settled();
  assert.equal(element("overtimeRequirementsFields").disabled, false);
  assert.equal(element("currentScheduleWork").textContent, "08:45–18:30");
  assert.equal(
    element("currentScheduleBreaks").textContent,
    "12:00–13:00 · 15:30–15:45",
  );
  assert.equal(schedule.scheduleForDate(model.state, past).workStart, "07:00");
  assert.equal(
    schedule.scheduleForDate(model.state, tomorrow).workStart,
    "09:00",
  );
  assert.equal(rangeChoice.value, "day");
  assert.equal(rangeChoice.disabled, true);
  assert.equal(controller.hasScheduleDraft(), false);
  assert.equal(model.schedulePreview, null);
  assert.equal(element("scheduleEditFields").disabled, true);

  selectDate(past);
  await toggleEdit();
  breaks[2].value = breaks[3].value = "";
  submit();
  finishSave(true);
  await settled();
  assert.equal(schedule.scheduleForDate(model.state, past).breaks.length, 1);
  assert.equal(element("currentScheduleWork").textContent, "08:45–18:30");
  assert.equal(
    element("currentScheduleBreaks").textContent,
    "12:00–13:00 · 15:30–15:45",
  );
  assert.equal(breaks[2].value, "");

  selectDate(tomorrow);
  await toggleEdit();
  setRange("future");
  element("standardStart").value = "08:55";
  date = tomorrow;
  workspace.dateChanged(date);
  assert.equal(
    element("currentScheduleTitle").textContent,
    "今日 2026/12/02 排班时间",
  );
  assert.equal(element("currentScheduleWork").textContent, "09:00–18:00");
  assert.equal(
    element("currentScheduleBreaks").textContent,
    "settings.noBreakHours",
  );
  assert.equal(element("standardStart").value, "08:55");
  assert.equal(rangeChoice.value, "future");
  assert.equal(model.schedulePreview.start, tomorrow);
  assert.equal(model.schedulePreview.end, null);
  assert.equal(fire("settingsPane", "settings-close-request"), false);
  assert.equal(element("scheduleDraftDialog").open, true);
  const leaving = element("scheduleDraftApply").onclick();
  finishSave(true);
  await leaving;
  assert.equal(exited, true);
  assert.equal(schedule.scheduleForDate(model.state, today).workStart, "08:45");
  assert.equal(
    schedule.scheduleForDate(model.state, "2027-01-01").workStart,
    "08:55",
  );
  assert.equal(element("currentScheduleWork").textContent, "08:55–18:00");
  assert.equal(rangeChoice.value, "day");
  controller.dispose();
  console.log("Work schedule settings passed without a browser.");
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
