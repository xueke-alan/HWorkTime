"use strict";
/** day-editor controller. Instantiate once, then bind after all actions are connected. */
WorkTimeApp.ui.createDayController = function (options) {
  const events = WorkTimeApp.ui.createEventScope();
  const { core: C, element: $, model, actions, application } = options;
  let saveGeneration = 0;
  let clearingMonth = false;
  function updateDayNextToggle() {
    $("dayNextToggle").setAttribute(
      "aria-pressed",
      String($("dayNext").checked),
    );
  }

  async function saveDayEdit({ markTime = true } = {}) {
    if (clearingMonth) return false;
    updateDayNextToggle();
    const date = model.selected,
      generation = ++saveGeneration;
    actions.previewDay();
    try {
      const day = actions.formDay();
      if (
        markTime &&
        !C.calendarInfo(date, day).work &&
        ($("dayStart").value || $("dayEnd").value)
      )
        day.plannedOvertime = true;
      const changed =
        JSON.stringify(day) !== JSON.stringify(model.state.days[date] || {});
      let saved = true;
      // A failed write must remain retryable even when the fields are unchanged.
      if (changed || model.storageFailed) {
        saved = (await application.saveDay(date, day)).persisted;
        actions.renderStats();
        actions.renderCalendar(true);
      }
      if (date !== model.selected || generation !== saveGeneration)
        return saved;
      actions.updateResetDayButton(day);
      actions.updatePlannedOvertime(day, C.calendarInfo(date, day));
      // Storage failures are already explained by the persistent notification.
      return saved;
    } catch (err) {
      if (date !== model.selected || generation !== saveGeneration)
        return false;
      actions.toast(err.message, "error");
      return false;
    }
  }
  async function resetSelectedDay(cancelPlanned = false) {
    if (clearingMonth) return;
    const date = model.selected,
      day = model.state.days[date];
    if (!day) return;
    saveGeneration++;
    const result = await (cancelPlanned
      ? application.cancelPlanned(date)
      : application.resetDay(date));
    const saved = result.persisted;
    actions.render();
    actions.saveFeedback(
      saved,
      day.oa
        ? WorkTimeApp.i18n.t("copy.a4c5a3e99c")
        : WorkTimeApp.i18n.t("copy.c67abeaa23"),
      result.error,
    );
  }
  let bound = false;
  async function clearMonthManualTimes(month, beforeRefresh) {
    if (clearingMonth || !bound || month !== model.month || model.batchMode)
      return;
    clearingMonth = true;
    saveGeneration++;
    const view = WorkTimeApp.ui.workspaceViews.monthManualClear;
    view.busy = true;
    try {
      const result = await application.clearMonthManualTimes(month);
      if (!bound) return result.persisted;
      if (result.persisted) {
        const closing = beforeRefresh?.();
        const fading =
          model.month === month && result.affectedDates?.length
            ? actions.fadeAttendanceDeletion(result.affectedDates)
            : undefined;
        await Promise.all([closing, fading]);
        if (!bound) return true;
      }
      if (result.applied)
        actions.render({
          animateCalendarContent: false,
          revealAttendanceDeletion: !!result.affectedDates?.length,
          deferYearPreparation: true,
        });
      else actions.renderStats();
      actions.saveFeedback(
        result.persisted,
        WorkTimeApp.i18n.t("editor.clearMonthDone", { month }),
        result.error,
      );
      return result.persisted;
    } catch (error) {
      actions.toast(error.message, "error");
      return false;
    } finally {
      clearingMonth = false;
      view.busy = false;
    }
  }
  function bind() {
    if (bound) return;
    bound = true;
    WorkTimeApp.ui.workspaceViews.monthManualClear.clear =
      clearMonthManualTimes;
    updateDayNextToggle();
    events.handler($("plannedOvertimeToggle"), "onclick", async () => {
      if (model.selected < model.today || $("plannedOvertimeToggle").disabled)
        return;
      const day = model.state.days[model.selected] || {};
      if (C.calendarInfo(model.selected, day).work) return;
      if (day.plannedOvertime) {
        await resetSelectedDay(true);
        return;
      }
      const result = await application.togglePlanned(model.selected);
      actions.render();
      if (!result.persisted)
        actions.saveFeedback(false, undefined, result.error);
    });
    events.handler($("dayForm"), "onsubmit", async (e) => {
      e.preventDefault();
      await saveDayEdit();
    });
    events.handler($("dayLeaveToggle"), "onclick", () => {
      if ($("dayLeaveToggle").getAttribute("aria-expanded") === "true") {
        actions.closeLeavePanel();
        return;
      }
      if ($("dayLeaveToggle").disabled) return;
      actions.openLeavePanel();
    });
    for (const id of ["dayLeaveFull", "dayLeaveDone"]) {
      // Mouse/touch actions keep the input focused until the click submits.
      events.listen($(id), "pointerdown", (event) => event.preventDefault());
    }
    events.listen($("dayLeave"), "blur", (event) => {
      if (!$("dayLeavePanel").contains(event.relatedTarget))
        actions.closeLeavePanel();
    });
    events.listen($("dayLeavePanel"), "focusout", (event) => {
      if (!$("dayLeavePanel").contains(event.relatedTarget))
        actions.closeLeavePanel();
    });
    events.listen($("dayLeave"), "keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        $("dayLeaveDone").click();
      }
    });
    events.handler($("dayLeaveFull"), "onclick", async () => {
      WorkTimeApp.ui.workspaceViews.setNumericValue(
        $("dayLeave"),
        C.hours(C.scheduleForDate(model.state, model.selected).standardMinutes),
      );
      if (await saveDayEdit({ markTime: false })) {
        actions.closeLeavePanel(true);
        actions.toast(
          model.storageFailed
            ? WorkTimeApp.i18n.t("copy.b23100a3cd")
            : WorkTimeApp.i18n.t("copy.279076eeef"),
        );
      }
    });
    events.handler($("dayLeaveDone"), "onclick", async () => {
      if (await saveDayEdit({ markTime: false })) actions.closeLeavePanel(true);
      else $("dayLeave").focus();
    });
    events.listen(document, "click", (e) => {
      if (!e.target.closest(".leave-control")) actions.closeLeavePanel();
    });
    events.listen(document, "keydown", (e) => {
      if (
        e.key === "Escape" &&
        $("dayLeaveToggle").getAttribute("aria-expanded") === "true"
      ) {
        e.preventDefault();
        actions.closeLeavePanel(true);
      }
    });
    events.handler($("dayNextToggle"), "onclick", () => {
      if (clearingMonth) return;
      $("dayNext").checked = !$("dayNext").checked;
      $("dayNext").dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Date entry keeps its own formatter. TimeInput owns all clock editing.
    events.listen(
      document,
      "input",
      (event) => {
        const input = event.target;
        if (!input.matches("input.date-entry")) return;
        const digits = input.value.trim().replace(/[-/.]/g, "");
        if (/^\d{8}$/.test(digits))
          input.value =
            digits.slice(0, 4) +
            "-" +
            digits.slice(4, 6) +
            "-" +
            digits.slice(6);
      },
      true,
    );
    for (const id of ["dayStart", "dayEnd"]) {
      const input = $(id);
      // Clock edits stay local until blur (including Enter in TimeInput).
      events.listen(input, "blur", async (event) => {
        actions.previewDay();
        if (
          [$("dayStart"), $("dayEnd")].includes(event.relatedTarget) &&
          [$("dayStart").value, $("dayEnd").value].some(
            (time) => time && C.timeMin(time) === null,
          )
        )
          return;
        if (!input.value || C.timeMin(input.value) !== null)
          await saveDayEdit();
      });
    }
    events.listen($("dayNext"), "input", saveDayEdit);
    events.handler($("clearManual"), "onclick", () => resetSelectedDay());
  }
  function dispose() {
    saveGeneration++;
    events.dispose();
    bound = false;
    WorkTimeApp.ui.workspaceViews.monthManualClear.clear = null;
  }
  function hasDraft() {
    if (model.batchMode) return false;
    const day = model.state.days[model.selected] || {};
    const record = C.manualSource(day, true) || {};
    return (
      $("dayStart").value !== (record.start || "") ||
      $("dayEnd").value !== (record.end || "") ||
      $("dayNext").checked !== !!record.nextDay ||
      ["invalid", "incomplete"].includes(
        WorkTimeApp.ui.workspaceViews.validateNumericValue($("dayLeave"))
          .status,
      ) ||
      (WorkTimeApp.ui.workspaceViews.getNumericValue($("dayLeave")) ?? 0) !==
        Number(C.hours(day.leaveMinutes || 0))
    );
  }
  return {
    bind,
    dispose,
    saveDayEdit,
    hasDraft,
  };
};
