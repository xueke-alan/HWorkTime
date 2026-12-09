"use strict";
/** The work tab loads the calendar selection and keeps unsaved edits in the form. */
WorkTimeApp.ui.secondary.settings = function ({
  core: C,
  element: $,
  model,
  actions,
  application,
  clock,
}) {
  const events = WorkTimeApp.ui.createEventScope();
  const { fieldErrors, workspaceViews } = WorkTimeApp.ui;
  const t = WorkTimeApp.i18n.t;
  const durationInput = $("scheduleWorkDuration");
  const scheduleError = $("settingsError");
  const overtimeError = $("overtimeRequirementsError");
  let originalDraft = "",
    loadedRequirements = null,
    pendingLeave = null,
    editingSchedule = false,
    savingSchedule = false,
    bound = false;
  const toolbarLocks = new Map();

  function syncScheduleToolbar() {
    if (!editingSchedule) {
      for (const [control, inert] of toolbarLocks) {
        control.inert = inert;
        control.removeAttribute("data-schedule-toolbar-locked");
      }
      toolbarLocks.clear();
    } else if (!toolbarLocks.size) {
      for (const control of document.querySelectorAll(
        ".workspace-header :is(.month-controls, .workspace-views, .workspace-context-actions, .workspace-backup-action)",
      )) {
        toolbarLocks.set(control, control.inert);
        control.inert = true;
        control.setAttribute("data-schedule-toolbar-locked", "");
      }
    }
  }

  function scheduleInputs() {
    return [
      $("standardStart"),
      $("standardEnd"),
      ...$("breaksList").querySelectorAll("input"),
    ];
  }
  function draftValues() {
    return scheduleInputs().map((input) => input.value);
  }
  function hasScheduleDraft() {
    return editingSchedule && JSON.stringify(draftValues()) !== originalDraft;
  }
  function clockTime(minutes) {
    return C.pad(Math.floor(minutes / 60)) + ":" + C.pad(minutes % 60);
  }
  function showScheduleDuration(schedule) {
    workspaceViews.setNumericValue(
      durationInput,
      schedule ? schedule.standardMinutes / 60 : null,
    );
  }
  function loadSchedule(force = false) {
    if (savingSchedule || (!force && hasScheduleDraft())) return;
    const schedule = C.scheduleForDate(
      model.state,
      model.calendarSelected || clock.today(),
    );
    if (!editingSchedule) showScheduleDuration(schedule);
    const values = [schedule.workStart, schedule.workEnd];
    for (let i = 0; i < 2; i++) {
      const rest = schedule.breaks[i];
      values.push(
        rest ? clockTime(rest.start) : "",
        rest ? clockTime(rest.end) : "",
      );
    }
    const snapshot = JSON.stringify(values);
    if (!force && snapshot === originalDraft) return;
    scheduleInputs().forEach((input, index) =>
      workspaceViews.setTimeValue(input, values[index]),
    );
    originalDraft = snapshot;
    fieldErrors.clear(scheduleError);
  }
  function refreshSettings(renderPreview = true) {
    loadSchedule();
    syncScheduleControls();
    if (!savingSchedule) updateSchedulePreview(renderPreview);
    const requirements = model.state.overtimeRequirements;
    if (requirements === loadedRequirements) return;
    loadedRequirements = requirements;
    requirements.forEach((minutes, index) =>
      workspaceViews.setNumberValue(
        $("overtimeRequirement" + index),
        minutes === null ? "" : (minutes / 60).toFixed(1),
      ),
    );
  }
  function readSchedule() {
    const [workStart, workEnd, ...breakTimes] = draftValues();
    const breaks = [];
    for (let i = 0; i < breakTimes.length; i += 2) {
      const start = breakTimes[i].trim(),
        end = breakTimes[i + 1].trim();
      if (!start && !end) continue;
      const a = C.breakMin(start),
        b = C.breakMin(end);
      if (a === null || b === null || a >= b || a === 1440)
        throw Error(t("copy.4e08bf2cca"));
      breaks.push({ start: a, end: b });
    }
    return C.validateSchedule({ workStart, workEnd, breaks });
  }
  function resetRange() {
    workspaceViews.scheduleRangeChoice.value = "day";
  }
  function readRange() {
    return C.scheduleRangeForChoice(
      workspaceViews.scheduleRangeChoice.value,
      model.calendarSelected,
    );
  }
  function updateSchedulePreview(render, reportErrors = false) {
    if (!editingSchedule) return;
    let schedule = null;
    let preview = { schedule: null, start: null, end: null };
    try {
      schedule = readSchedule();
      if (model.calendarSelected) preview = { schedule, ...readRange() };
      if (reportErrors) fieldErrors.clear(scheduleError);
    } catch (error) {
      if (reportErrors)
        fieldErrors.show(scheduleError, {
          code: "VALIDATION",
          message: error.userMessage || error.message,
        });
    }
    showScheduleDuration(schedule);
    if (JSON.stringify(model.schedulePreview) === JSON.stringify(preview))
      return;
    model.schedulePreview = preview;
    if (render) actions.renderSchedulePreview();
  }
  function syncScheduleControls() {
    const toggle = $("scheduleEditToggle");
    const label = t(editingSchedule ? "copy.4d0b4688c7" : "settings.edit");
    toggle.disabled = savingSchedule;
    toggle.dataset.editing = String(editingSchedule);
    $("scheduleEditToggleLabel").textContent = label;
    toggle.dataset.hintText = editingSchedule
      ? label
      : t("settings.editSchedule");
    toggle
      .querySelector("use")
      .setAttribute("href", editingSchedule ? "#icon-close" : "#icon-edit");
    const locked = !editingSchedule || savingSchedule;
    $("scheduleWorkHoursFields").disabled = locked;
    $("scheduleEditFields").disabled = locked;
    $("scheduleApplyFields").disabled = locked;
    workspaceViews.scheduleRangeChoice.disabled = locked;
    const cannotApply = locked || !model.calendarSelected;
    $("scheduleConfirm").disabled = cannotApply;
    $("scheduleDraftApply").disabled = cannotApply;
    $("overtimeRequirementsFields").disabled =
      editingSchedule || savingSchedule;
    $("settingsGeneralTab").disabled = editingSchedule;
    $("settingsPersonalTab").disabled = editingSchedule;
    $("settingsPageTab").disabled = editingSchedule;
    syncScheduleToolbar();
  }
  function endScheduleEdit(render = true, focus = false) {
    editingSchedule = false;
    model.schedulePreview = null;
    loadSchedule(true);
    resetRange();
    syncScheduleControls();
    if (render) actions.renderSchedulePreview();
    if (focus) $("scheduleEditToggle").focus({ preventScroll: true });
  }
  function toggleScheduleEdit() {
    if (savingSchedule) return;
    if (editingSchedule) {
      endScheduleEdit(true, true);
      return;
    }
    let ready;
    try {
      ready = actions.showScheduleMonth();
    } catch (error) {
      if (bound)
        fieldErrors.show(scheduleError, {
          code: "VALIDATION",
          message: error.userMessage || error.message,
        });
    }
    if (
      !ready ||
      !bound ||
      $("settingsPane").hidden ||
      $("settingsDialog").hidden
    )
      return;
    loadSchedule(true);
    resetRange();
    editingSchedule = true;
    syncScheduleControls();
    updateSchedulePreview(true);
    $("standardStart").focus({ preventScroll: true });
  }
  function setSavingSchedule(saving) {
    savingSchedule = saving;
    syncScheduleControls();
    $("settingsForm").setAttribute("aria-busy", String(saving));
  }
  async function applySchedule(continuation) {
    if (!editingSchedule || savingSchedule || !model.calendarSelected) return;
    let candidate;
    try {
      const range = readRange();
      candidate = C.applyScheduleRange(
        model.state,
        readSchedule(),
        range.start,
        range.end,
      );
    } catch (error) {
      actions.open("settingsDialog");
      fieldErrors.show(scheduleError, {
        code: "VALIDATION",
        message: error.userMessage || error.message,
      });
      return;
    }
    fieldErrors.clear(scheduleError);
    setSavingSchedule(true);
    try {
      const result = await application.applySchedule(candidate);
      if (!result.persisted)
        throw Error(result.error?.message || t("copy.3b3b385082"));
    } catch (error) {
      if (!bound) return;
      setSavingSchedule(false);
      refreshSettings();
      actions.open("settingsDialog");
      fieldErrors.show(scheduleError, {
        code: "SAVE_FAILED",
        message:
          t("copy.53e34e04b0") +
          WorkTimeApp.i18n.message(error.message) +
          t("copy.2ee102ceda"),
      });
      return;
    }
    if (!bound) return;
    setSavingSchedule(false);
    endScheduleEdit(false, !continuation);
    actions.render();
    actions.toast(t("copy.68847eebb3"));
    continuation?.();
  }
  function requestSettingsLeave(continuation) {
    if (savingSchedule) return;
    if (!hasScheduleDraft()) return continuation();
    pendingLeave = continuation;
    actions.open("scheduleDraftDialog");
  }
  function requestSettingsExit(continuation) {
    if ($("settingsPane").hidden) {
      continuation();
      return;
    }
    requestSettingsLeave(() => {
      actions.closeSettings({ after: continuation });
    });
  }
  function guardSettingsClose(event) {
    if (!savingSchedule && !hasScheduleDraft()) return;
    event.preventDefault();
    requestSettingsLeave(
      event.detail?.resume ?? (() => actions.closeSettings()),
    );
  }
  let resumingNavigation = false;
  function guardNavigation(event) {
    if ($("settingsPane").hidden || resumingNavigation) return;
    if (event.target.closest("[data-schedule-toolbar-locked]")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // Agenda controls guard their own editor actions, including pointer gestures.
    if (
      event.target.closest(
        "#calendar :is([data-agenda-edit], [data-agenda-date])",
      )
    )
      return;
    const target = event.target.closest(
      "#agendaMode, #batchToggle, #restore, #analysisToggle, .notification-tab, .tool-card, [data-sidebar-app-expand]",
    );
    if (!target) return;
    if (
      event.target.closest(".agenda-sidebar .sidebar-functions") &&
      target.matches(".notification-tab, .tool-card, [data-sidebar-app-expand]")
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const shiftKey = event.shiftKey;
    const resume = () => {
      resumingNavigation = true;
      try {
        target.dispatchEvent(
          new MouseEvent("click", { bubbles: true, shiftKey }),
        );
      } finally {
        resumingNavigation = false;
      }
    };
    if (target.matches("[data-sidebar-app-expand]"))
      requestSettingsLeave(() =>
        actions.closeSettings({
          focus: false,
          after: () =>
            WorkTimeApp.ui.sidebarApps.expandFromSettings(
              target.dataset.sidebarAppExpand,
            ),
        }),
      );
    else if (target.matches(".notification-tab, #musicToolOpen"))
      requestSettingsLeave(() => {
        actions.closeSettings({ focus: false });
        resume();
      });
    else if (target.matches("#agendaMode, #batchToggle, #analysisToggle"))
      requestSettingsLeave(resume);
    else requestSettingsExit(resume);
  }
  function trapScheduleFocus(event) {
    if (event.key !== "Tab") return;
    const modal = document.querySelector("#scheduleDraftDialog:modal");
    if (!modal) return;
    const controls = [
      ...modal.querySelectorAll("button, input, select, [tabindex]"),
    ].filter(
      (e) => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length,
    );
    const first = controls[0],
      last = controls.at(-1);
    if (!first) return;
    if (
      event.shiftKey &&
      (document.activeElement === first ||
        !modal.contains(document.activeElement))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last ||
        !modal.contains(document.activeElement))
    ) {
      event.preventDefault();
      first.focus();
    }
  }
  function beforeUnload(event) {
    if (!hasScheduleDraft()) return;
    event.preventDefault();
    event.returnValue = "";
  }
  function requirementMinutes(input) {
    return input.value === ""
      ? null
      : Number((Number(input.value) * 60).toFixed(2));
  }
  async function saveRequirements() {
    if (editingSchedule || savingSchedule) return;
    try {
      const requirements = C.validateOvertimeRequirements(
        Array.from({ length: 5 }, (_, i) => {
          const input = $("overtimeRequirement" + i);
          if (input.validity.badInput || !input.validity.valid)
            throw Error(t("copy.1c37af8ae2"));
          return requirementMinutes(input);
        }),
      );
      fieldErrors.clear(overtimeError);
      const result = await application.saveSettings(
        model.state.settings,
        requirements,
      );
      if (!result.persisted)
        fieldErrors.show(overtimeError, {
          code: "UNSAVED",
          message: t("copy.3b3b385082"),
        });
      if (result.changed) actions.render();
      if (!result.persisted) actions.saveFeedback(false, t("copy.594854becd"));
    } catch (error) {
      fieldErrors.show(overtimeError, {
        code: "VALIDATION",
        message: error.userMessage || error.message,
      });
    }
  }
  function bind() {
    if (bound) return;
    bound = true;
    originalDraft = JSON.stringify(draftValues());
    syncScheduleControls();
    events.listen(document, "worktime:languagechange", syncScheduleControls);
    events.listen($("settingsPane"), "settings-open", () => {
      loadedRequirements = null;
      resetRange();
      refreshSettings();
    });
    events.listen($("settingsPane"), "settings-closed", () => {
      if (editingSchedule) endScheduleEdit();
    });
    events.handler($("scheduleEditToggle"), "onclick", toggleScheduleEdit);
    for (let i = 0; i < 5; i++)
      events.listen($("overtimeRequirement" + i), "blur", (event) => {
        const input = event.target,
          value = Number(input.value);
        if (
          input.value !== "" &&
          !input.validity.badInput &&
          Number.isFinite(value) &&
          value >= 0 &&
          value <= 24
        )
          workspaceViews.setNumberValue(input, value.toFixed(1));
      });
    const onScheduleInput = () => {
      if (!editingSchedule || savingSchedule) return;
      updateSchedulePreview(true, true);
    };
    for (const type of ["input", "change"]) {
      events.listen($("overtimeRequirementsForm"), type, saveRequirements);
      events.listen($("settingsForm"), type, onScheduleInput);
    }
    events.listen($("overtimeRequirementsForm"), "submit", (event) =>
      event.preventDefault(),
    );
    events.listen($("settingsForm"), "submit", (event) => {
      event.preventDefault();
      return applySchedule();
    });
    events.handler($("scheduleDraftContinue"), "onclick", () => {
      pendingLeave = null;
      $("scheduleDraftDialog").close();
    });
    events.handler($("scheduleDraftDiscard"), "onclick", () => {
      const continuation = pendingLeave;
      pendingLeave = null;
      endScheduleEdit();
      $("scheduleDraftDialog").close();
      continuation?.();
    });
    events.handler($("scheduleDraftApply"), "onclick", () => {
      const continuation = pendingLeave;
      pendingLeave = null;
      $("scheduleDraftDialog").close();
      return applySchedule(continuation);
    });
    events.listen($("scheduleDraftDialog"), "cancel", () => {
      pendingLeave = null;
    });
    events.listen(
      $("settingsPane"),
      "settings-close-request",
      guardSettingsClose,
    );
    events.listen(document, "click", guardNavigation, true);
    events.listen(window, "beforeunload", beforeUnload);
    events.listen(document, "keydown", trapScheduleFocus);
  }

  return {
    bind,
    dispose() {
      editingSchedule = false;
      syncScheduleToolbar();
      model.schedulePreview = null;
      events.dispose();
      bound = false;
    },
    refreshSettings,
    hasScheduleDraft,
    requestSettingsLeave,
    requestSettingsExit,
    onSaveRecovered() {
      fieldErrors.saved(overtimeError);
    },
    hasDraft() {
      if (savingSchedule || hasScheduleDraft()) return true;
      if ($("settingsPane").hidden) return false;
      return model.state.overtimeRequirements.some((minutes, i) => {
        const input = $("overtimeRequirement" + i);
        return !input.validity.valid || requirementMinutes(input) !== minutes;
      });
    },
  };
};
