"use strict";

/** Create an isolated editor view; state/view getters remain live after restore and navigation. */
WorkTimeApp.ui.createEditor = function (options) {
  const {
    core: C,
    element: $,
    escape: esc,
    getState,
    getView,
    renderTimeTemplates,
    timeAnomaly,
    numbers,
  } = options;

  let previewMarkup = null,
    editorDateParts = null,
    paintedDate = null,
    paintedSignature = null,
    paintedHasData = false,
    sourceBadgePulse = null,
    sourceSwitchMotion = null,
    pendingUpdate = null,
    disposed = false;

  function editorSignature() {
    const state = getState(),
      { selected, today } = getView(),
      day = state.days[selected] || {},
      record = C.effectiveRecord(day, true) || day.oa || {},
      start = selected.slice(0, 7) + "-01";
    return JSON.stringify([
      selected,
      today,
      record.start || "",
      record.end || "",
      !!record.nextDay,
      record.effectiveMinutes,
      C.manualSource(day, true),
      day.oa && [day.oa.start, day.oa.end, !!day.oa.nextDay],
      day.leaveMinutes || 0,
      !!day.oa,
      !!(
        day.actual ||
        day.estimate ||
        day.draft ||
        day.note ||
        day.kind ||
        day.sourcePriority
      ),
      !!day.plannedOvertime,
      C.calendarInfo(selected, day).work,
      C.scheduleForDate(state, selected),
      state.personal.employmentDate,
      C.attendanceHoursThrough(state, start, selected),
      C.cumulativeAverageOvertime(state, start, selected)[selected]
        .averageMinutes,
    ]);
  }
  function stopEditorUpdate() {
    const pending = pendingUpdate;
    pendingUpdate = null;
    if (!pending) return;
    if (pending.opacity) pending.form.style.opacity = pending.opacity;
    else pending.form.style.removeProperty("opacity");
    pending.animation?.cancel();
    pending.form.inert = pending.inert;
  }
  function editorHasData() {
    const day = getState().days[getView().selected] || {},
      record = C.effectiveRecord(day, true) || day.oa || {},
      manual = C.manualSource(day, true);
    return !!(
      record.start ||
      record.end ||
      record.effectiveMinutes != null ||
      manual?.start ||
      manual?.end ||
      day.leaveMinutes ||
      day.plannedOvertime
    );
  }
  function renderEditor({ animateUpdate = false } = {}) {
    if (disposed) return;
    const signature = editorSignature(),
      hasData = editorHasData(),
      appearing = !paintedHasData && hasData,
      form = $("dayForm"),
      changed =
        paintedSignature !== signature &&
        (paintedSignature !== null || hasData),
      compat = WorkTimeApp.ui.animationCompat,
      animate =
        animateUpdate &&
        changed &&
        !document.hidden &&
        !document.documentElement.classList.contains("app-loading") &&
        form.getClientRects().length > 0 &&
        getComputedStyle(form).visibility === "visible" &&
        compat;
    // An ordinary refresh after importing must not cancel the in-flight reveal.
    if (pendingUpdate?.signature === signature) return;
    const opacity = animate ? getComputedStyle(form).opacity : "1";
    stopEditorUpdate();
    if (!animate) {
      paintEditor();
      paintedSignature = signature;
      paintedHasData = hasData;
      return;
    }
    const pending = {
      form,
      signature,
      opacity: form.style.opacity,
      inert: form.inert,
      animation: null,
    };
    pendingUpdate = pending;
    form.inert = true;
    const reveal = () => {
      if (pendingUpdate !== pending) return;
      // Only this live update may paint; navigation/disposal cancels stale work.
      form.style.opacity = "0";
      paintEditor();
      paintedSignature = signature;
      paintedHasData = hasData;
      pending.animation = compat.animate(
        form,
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 300, easing: "ease-out", fill: "both" },
      );
      if (pending.opacity) form.style.opacity = pending.opacity;
      else form.style.removeProperty("opacity");
      form.inert = pending.inert;
      void pending.animation.finished.then(() => {
        if (pendingUpdate === pending) stopEditorUpdate();
      });
    };
    if (appearing) {
      reveal();
      return;
    }
    // Keep the outgoing terminal pose underneath the native effect as well.
    form.style.opacity = "0";
    pending.animation = compat.animate(form, [{ opacity }, { opacity: 0 }], {
      duration: 120,
      easing: "ease-out",
      fill: "forwards",
    });
    void pending.animation.finished.then(reveal);
  }
  function updatePreview(html) {
    const next = document.createElement("template");
    next.innerHTML = html;
    const previous = document.createElement("template");
    previous.innerHTML = previewMarkup || "";
    function sync(current, before, after) {
      if (before?.isEqualNode(after)) return;
      if (
        !before ||
        before.nodeType !== after.nodeType ||
        before.nodeName !== after.nodeName
      ) {
        current.replaceWith(after.cloneNode(true));
        return;
      }
      if (after.nodeType === 3) {
        current.nodeValue = after.nodeValue;
        return;
      }
      if (after.hasAttribute?.("data-number-motion")) {
        return;
      }
      if (after.nodeType === Node.ELEMENT_NODE) {
        for (const attribute of before.attributes)
          if (!after.hasAttribute(attribute.name))
            current.removeAttribute(attribute.name);
        for (const attribute of after.attributes)
          if (before.getAttribute(attribute.name) !== attribute.value)
            current.setAttribute(attribute.name, attribute.value);
      }
      const oldChildren = [...before.childNodes],
        newChildren = [...after.childNodes];
      for (let index = 0; index < newChildren.length; index++) {
        if (current.childNodes[index])
          sync(
            current.childNodes[index],
            oldChildren[index],
            newChildren[index],
          );
        else current.append(newChildren[index].cloneNode(true));
      }
      while (current.childNodes.length > newChildren.length)
        current.lastChild.remove();
    }
    sync($("dayPreviewBody"), previous.content, next.content);
  }
  function updateText(id, text) {
    const element = $(id);
    if (element.textContent !== text) element.textContent = text;
  }
  function updateResetDayButton(day) {
    const monthClear = WorkTimeApp.ui.workspaceViews.monthManualClear;
    monthClear.month = getView().month;
    monthClear.disabled = !Object.entries(getState().days).some(
      ([date, record]) =>
        date.slice(0, 7) === monthClear.month &&
        (record.actual || record.estimate || record.draft),
    );
    const button = $("clearManual");
    button.disabled =
      !day.actual &&
      !day.estimate &&
      !day.draft &&
      !day.note &&
      !day.kind &&
      !day.sourcePriority;
  }
  function updatePlannedOvertime(day, info) {
    const { selected, today } = getView(),
      past = selected < today,
      area = $("plannedOvertimeArea");
    const recorded =
        !info.work &&
        C.complete(day.oa) &&
        C.duration(day.oa, C.scheduleForDate(getState(), getView().selected)) >
          0,
      planned = !info.work && !!day.plannedOvertime,
      label = recorded
        ? WorkTimeApp.i18n.t("short.preview.ot")
        : planned
          ? WorkTimeApp.i18n.t("copy.cd4a0376cd")
          : WorkTimeApp.i18n.t("copy.3cf2307526"),
      button = $("plannedOvertimeToggle");
    area.classList.remove("hidden");
    area.classList.toggle("is-unavailable", info.work);
    area.classList.toggle("is-past-date", past);
    if ((past || info.work) && area.contains(document.activeElement))
      button.blur();
    area.inert = past || info.work;
    area.setAttribute("aria-hidden", String(past || info.work));
    $("clearManual").classList.toggle("is-planned-reset", planned);
    button.disabled = past || recorded;
    button.setAttribute("aria-pressed", String(planned && !recorded));
    button.setAttribute("aria-label", label);
    WorkTimeApp.ui.workspaceViews.dayActions.overtimeLabel = label;
    WorkTimeApp.ui.workspaceViews.dayActions.overtimeActive =
      planned && !recorded;
    WorkTimeApp.ui.workspaceViews.dayActions.overtimeIcon = recorded
      ? "#icon-check"
      : planned
        ? "#icon-close"
        : "#icon-today";
  }
  function stopSourceBadgePulse() {
    const animation = sourceBadgePulse;
    if (!animation) return;
    sourceBadgePulse = null;
    animation.cancel();
  }
  function pulseSourceBadge(badge) {
    const icon = badge.querySelector(".day-source-badge");
    const document = badge.ownerDocument;
    const window = document.defaultView;
    const compat = WorkTimeApp.ui.animationCompat;
    if (
      !icon ||
      !window ||
      !compat ||
      document.hidden ||
      document.documentElement.classList.contains("app-loading") ||
      !icon.getClientRects().length ||
      window.getComputedStyle(icon).visibility !== "visible"
    )
      return;
    const beatEasing = "cubic-bezier(0.16, 1, 0.3, 1)";
    const animation = compat.animate(
      icon,
      [
        { scale: "1", rotate: "0deg", offset: 0, easing: "ease-out" },
        { scale: "0.97", rotate: "-3deg", offset: 0.0625, easing: beatEasing },
        { scale: "1.14", rotate: "6deg", offset: 0.175, easing: "ease-in-out" },
        { scale: "0.99", rotate: "2deg", offset: 0.35, easing: beatEasing },
        { scale: "1.09", rotate: "-4deg", offset: 0.45, easing: "ease-in-out" },
        { scale: "0.99", rotate: "-1deg", offset: 0.65, easing: beatEasing },
        { scale: "1.025", rotate: "1deg", offset: 0.75, easing: "ease-out" },
        { scale: "1", rotate: "0deg", offset: 0.875 },
        { scale: "1", rotate: "0deg", offset: 1 },
      ],
      { duration: 640 },
    );
    sourceBadgePulse = animation;
    void animation.finished.then(() => {
      if (sourceBadgePulse === animation) stopSourceBadgePulse();
    });
  }
  function stopSourceSwitchMotion() {
    if (sourceSwitchMotion) clearTimeout(sourceSwitchMotion.timer);
    sourceSwitchMotion = null;
  }
  function sourceSwitchMilliseconds(style, property) {
    const value = style.getPropertyValue(property).trim();
    return parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
  }
  function settleSourceSwitch(button, target, date) {
    const label = target
      ? WorkTimeApp.i18n.t(
          target === "oa" ? "source.switchOA" : "source.switchManual",
        )
      : "";
    button.hidden = !target;
    button.tabIndex = target ? 0 : -1;
    button.setAttribute("data-target", target);
    button.setAttribute("data-date", target ? date : "");
    button.setAttribute("aria-label", label);
    button.setAttribute("data-hint-text", label);
    button.removeAttribute("aria-disabled");
    button.removeAttribute("aria-hidden");
  }
  function updateSourceSwitch(day, badge, sourceChanged, traveling) {
    const button = $("daySourceSwitch");
    const target = C.alternateSource(day);
    const date = getView().selected;
    if (
      !sourceChanged &&
      sourceSwitchMotion &&
      (sourceSwitchMotion.traveling || !target)
    ) {
      sourceSwitchMotion.target = target;
      sourceSwitchMotion.date = date;
      return;
    }
    stopSourceSwitchMotion();
    const fadingOut = !target && !button.hidden;
    if (
      !(traveling || fadingOut) ||
      document.hidden ||
      !badge.getClientRects().length
    ) {
      settleSourceSwitch(button, target, date);
      return;
    }
    if (button.hidden) button.setAttribute("aria-hidden", "true");
    button.setAttribute("aria-disabled", "true");
    button.tabIndex = -1;
    button.hidden = false;
    const style = getComputedStyle(traveling ? badge : button);
    const duration = traveling
      ? sourceSwitchMilliseconds(style, "--day-source-travel-duration") +
        sourceSwitchMilliseconds(style, "--day-source-last-trail-delay")
      : sourceSwitchMilliseconds(style, "--day-source-switch-fade-out");
    const fallback = traveling ? 560 : 120;
    const delay = Number.isFinite(duration) ? duration : fallback;
    const motion = { target, date, traveling, timer: 0 };
    sourceSwitchMotion = motion;
    motion.timer = setTimeout(() => {
      if (sourceSwitchMotion !== motion) return;
      sourceSwitchMotion = null;
      settleSourceSwitch(button, motion.target, motion.date);
    }, delay);
  }
  function updateSourceBadge(day) {
    const record = C.effectiveRecord(day, true),
      source =
        record &&
        (record.start || record.end || record.effectiveMinutes != null)
          ? record.manual
            ? "manual"
            : "oa"
          : "",
      badge = $("daySourceBadge");
    const previous = badge.getAttribute("data-source") || "";
    const sourceChanged = source !== previous;
    const traveling = sourceChanged && !!previous && !!source;
    if (sourceChanged) {
      stopSourceBadgePulse();
      badge.setAttribute("data-motion", traveling ? "travel" : "fade");
      // Keep the last position and color while fading out. Newly appearing
      // badges settle at their destination before opacity starts changing.
      if (source) badge.setAttribute("data-position", source);
    }
    badge.setAttribute("data-source", source);
    badge.setAttribute("aria-hidden", String(!source));
    badge.setAttribute(
      "aria-label",
      source ? WorkTimeApp.i18n.t("source." + source + "Title") : "",
    );
    updateSourceSwitch(day, badge, sourceChanged, traveling);
  }
  function paintEditor() {
    const state = getState();
    const { selected } = getView();
    const dateChanged = paintedDate !== null && paintedDate !== selected;
    paintedDate = selected;
    const badge = $("daySourceBadge");
    const previousSource = dateChanged && badge.getAttribute("data-source");
    if (dateChanged) stopSourceBadgePulse();
    closeLeavePanel(false, true);
    const day = state.days[selected] || {},
      r = C.manualSource(day, true) || {},
      info = C.calendarInfo(selected, day);
    updateSourceBadge(day);
    for (const [id, value] of [
      ["dayImportedStart", day.oa?.start],
      ["dayImportedEnd", day.oa?.end],
    ]) {
      const clock = $(id);
      clock.classList.toggle("is-placeholder", !value);
      numbers.set(clock, value || "H:M", {
        animateInitial: false,
        preserveText: true,
        clockParts: true,
        retainCompleted: true,
      });
    }
    $("dayImportedNext").setAttribute(
      "aria-hidden",
      String(!(day.oa?.end && day.oa.nextDay)),
    );
    const hasImportedClocks = !!(day.oa?.start || day.oa?.end);
    const sourceButton = $("sourceOpen");
    sourceButton.inert = !hasImportedClocks;
    sourceButton.setAttribute("aria-hidden", String(!hasImportedClocks));
    $("dayImportedNoData").setAttribute(
      "aria-hidden",
      String(hasImportedClocks),
    );
    const editorDate = $("editorDate");
    if (!editorDateParts) {
      editorDate.innerHTML = WorkTimeApp.ui.headerDateMarkup(selected, esc, {
        weekday: false,
      });
      editorDate.dataset.numberTitle = "";
      editorDateParts = [
        ...editorDate.querySelectorAll(".calendar-today-number"),
      ];
    }
    const [year, month, date] = selected.split("-");
    const dateLabel = editorDate.querySelector(".year-month-label");
    const motion = editorDate.getClientRects().length > 0;
    WorkTimeApp.ui.renderYearMonth(dateLabel, year, month, {
      animateInitial: false,
      motion,
      numbers,
    });
    numbers.set(editorDateParts[2], date, {
      animateInitial: false,
      animateWholeOnLengthChange: true,
      motion,
    });
    const schedule = C.scheduleForDate(state, selected);
    const description = WorkTimeApp.ui.scheduleDescription(schedule);
    if ($("daySchedule").textContent !== description)
      $("daySchedule").textContent = description;
    WorkTimeApp.ui.workspaceViews.setTimeValue($("dayStart"), r.start || "");
    WorkTimeApp.ui.workspaceViews.setTimeValue($("dayEnd"), r.end || "");
    $("dayNext").checked = !!r.nextDay;
    WorkTimeApp.ui.workspaceViews.setNumericValue(
      $("dayLeave"),
      C.hours(day.leaveMinutes || 0),
    );
    $("dayLeave").max = C.hours(
      C.scheduleForDate(state, selected).standardMinutes,
    );
    updateResetDayButton(day);
    updatePlannedOvertime(day, info);
    renderTimeTemplates();
    previewDay();
    if (
      previousSource &&
      previousSource === badge.getAttribute("data-source") &&
      !sourceSwitchMotion?.traveling
    )
      pulseSourceBadge(badge);
    WorkTimeApp.services.countdown.setState(state);
    WorkTimeApp.services.weather?.setCity(state.personal.workCity);
    WorkTimeApp.ui.dateInfo.setDate(selected);
  }
  /** @returns {WorkDay} A candidate day; does not mutate persisted state. */
  function formDay() {
    const state = getState();
    const { selected } = getView();

    const start = $("dayStart").value,
      end = $("dayEnd").value,
      nextDay = $("dayNext").checked,
      leaveHours =
        WorkTimeApp.ui.workspaceViews.getNumericValue($("dayLeave")) ?? 0;
    if (
      [start, end].some(
        (time) => time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time),
      )
    )
      throw Error(WorkTimeApp.i18n.t("copy.f311d6abc7"));
    if (
      ["invalid", "incomplete"].includes(
        WorkTimeApp.ui.workspaceViews.validateNumericValue($("dayLeave"))
          .status,
      ) ||
      !Number.isFinite(leaveHours) ||
      leaveHours < 0 ||
      Math.round(leaveHours * 60) >
        C.scheduleForDate(state, selected).standardMinutes
    )
      throw Error(WorkTimeApp.i18n.t("copy.dfb8e4501a"));
    return C.editedDay(
      state.days[selected] || {},
      {
        start,
        end,
        nextDay,
        leaveMinutes: Math.round(leaveHours * 60),
      },
      { manualOnly: true },
    );
  }
  function previewDay() {
    const state = getState();
    const { selected } = getView();
    updateLeaveButton();
    $("dayNextToggle").setAttribute(
      "aria-pressed",
      String($("dayNext").checked),
    );
    try {
      const day = formDay(),
        anomaly = timeAnomaly(day),
        totals = C.attendanceHoursThrough(
          state,
          selected.slice(0, 7) + "-01",
          selected,
          day,
        ),
        average = C.cumulativeAverageOvertime(
          state,
          selected.slice(0, 7) + "-01",
          selected,
          day,
        )[selected].averageMinutes;
      updateSourceBadge(day);
      WorkTimeApp.ui.workspaceViews.setTimeError($("dayEnd"), !!anomaly);
      let employment = "",
        employmentDays = null;
      const progress = C.employmentDay(state.personal.employmentDate, selected);
      if (progress) {
        employmentDays = progress.days;
        employment =
          '<span class="preview-employment" data-hint-text="' +
          esc(
            WorkTimeApp.i18n.t(
              progress.started ? "editor.anniversary" : "editor.startsIn",
              { count: WorkTimeApp.i18n.number(employmentDays) },
            ),
          ) +
          '">' +
          WorkTimeApp.i18n.t(
            progress.started
              ? "short.preview.employment"
              : "short.preview.starts",
            {
              count: '<strong id="employmentDays" data-number-motion></strong>',
            },
          ) +
          "</span>";
      }
      const html =
        '<div class="preview-period"><span class="preview-range" data-hint-text="' +
        esc(
          WorkTimeApp.i18n.t("editor.through", {
            date: WorkTimeApp.i18n.date(selected),
          }),
        ) +
        '"><span id="previewYear" data-number-motion></span> ' +
        '<span id="previewStartMonth" data-number-motion></span>/1 - ' +
        '<span id="previewEndMonth" data-number-motion></span>/' +
        '<span id="previewEndDay" data-number-motion></span></span>' +
        employment +
        WorkTimeApp.i18n.t("copy.6b11e50b8e");
      if (previewMarkup !== html) {
        updatePreview(html);
        previewMarkup = html;
      }
      const [year, month, date] = selected.split("-");
      for (const [id, value] of [
        ["previewYear", Number(year)],
        ["previewStartMonth", Number(month)],
        ["previewEndMonth", Number(month)],
        ["previewEndDay", Number(date)],
      ])
        numbers.set($(id), value, {
          animateInitial: false,
          animateWholeOnLengthChange: true,
        });
      for (const [id, value, format] of [
        [
          "expectedHours",
          totals.expectedMinutes / 60,
          { decimals: 2, suffix: " h" },
        ],
        [
          "workedHours",
          totals.workedMinutes / 60,
          { decimals: 2, suffix: " h" },
        ],
        [
          "previewAverage",
          average === null ? 0 : average / 60,
          { decimals: 2, suffix: " h" },
        ],
      ])
        numbers.set($(id), value, { ...format, key: id });
      if (employment) {
        numbers.set($("employmentDays"), employmentDays, {
          key: "employmentDays",
        });
      }
    } catch (e) {
      updateSourceBadge(state.days[selected] || {});
      previewMarkup = null;
      updateText("dayPreviewBody", WorkTimeApp.i18n.message(e.message));
    }
  }
  function setLeavePanel(open, focus = false, instant = false) {
    const panel = $("dayLeavePanel"),
      toggle = $("dayLeaveToggle"),
      normal = $("dayDefaultActions");
    // Update the logical state before hiding a focused input can fire blur.
    const previousFocus = document.activeElement;
    toggle.setAttribute("aria-expanded", String(open));
    panel.inert = !open;
    normal.inert = open;
    toggle.inert = open;
    for (const child of normal.children)
      child.inert = open || child.matches(".is-unavailable, .is-past-date");
    WorkTimeApp.ui.workspaceViews.transitionDayActions(
      normal,
      panel,
      open,
      (allowFocus = true) => {
        const focused = document.activeElement;
        const mayFocus =
          allowFocus &&
          (focused === previousFocus ||
            focused === document.body ||
            normal.contains(focused) ||
            panel.contains(focused));
        panel.hidden = !open;
        normal.hidden = open;
        if (!mayFocus) return;
        if (open) {
          $("dayLeave").focus({ preventScroll: true });
          $("dayLeave").select();
        } else if (focus) toggle.focus({ preventScroll: true });
      },
      instant,
    );
  }
  function openLeavePanel() {
    if ($("dayLeaveToggle").disabled) return;
    setLeavePanel(true);
  }
  function closeLeavePanel(focus = false, instant = false) {
    if ($("dayLeaveToggle").getAttribute("aria-expanded") === "true") {
      setLeavePanel(false, focus, instant);
      const { selected } = getView();
      WorkTimeApp.ui.workspaceViews.setNumericValue(
        $("dayLeave"),
        C.hours(getState().days[selected]?.leaveMinutes || 0),
      );
      previewDay();
    } else if (instant) setLeavePanel(false, focus, true);
    $("dayLeaveToggle").setAttribute("aria-expanded", "false");
  }
  function updateLeaveButton() {
    const state = getState();
    const { selected, today } = getView();
    const emptyLabel = WorkTimeApp.i18n.t(
      selected < today ? "editor.supplementLeave" : "copy.7697b2ac1b",
    );
    const hours =
        WorkTimeApp.ui.workspaceViews.getNumericValue($("dayLeave")) ?? 0,
      hasLeave = Number.isFinite(hours) && hours > 0,
      canLeave = C.calendarInfo(selected, state.days[selected] || {}).work;
    const area = $("dayLeaveArea");
    area.classList.remove("hidden");
    area.classList.toggle("is-unavailable", !canLeave);
    area.inert = !canLeave;
    area.setAttribute("aria-hidden", String(!canLeave));
    const fullDay =
      hasLeave &&
      Math.round(hours * 60) ===
        C.scheduleForDate(state, selected).standardMinutes;
    WorkTimeApp.ui.workspaceViews.dayActions.leaveLabel = hasLeave
      ? fullDay
        ? WorkTimeApp.i18n.t("copy.8912376175")
        : WorkTimeApp.i18n.t("copy.326f400f75") + hours + " h"
      : emptyLabel;
    WorkTimeApp.ui.workspaceViews.dayActions.leaveActive = canLeave && hasLeave;
    $("dayLeaveToggle").disabled = !canLeave;
    $("dayLeave").disabled = !canLeave;
    $("dayLeaveFull").disabled = !canLeave;
    $("dayLeaveDone").disabled = !canLeave;
    if (!canLeave) closeLeavePanel(false, true);
    $("dayLeaveToggle").setAttribute(
      "aria-pressed",
      String(canLeave && hasLeave),
    );
    $("dayLeaveToggle").setAttribute(
      "aria-label",
      canLeave
        ? hasLeave
          ? WorkTimeApp.i18n.t("copy.326f400f75") +
            hours +
            WorkTimeApp.i18n.t("copy.8ba84f76ec")
          : emptyLabel
        : WorkTimeApp.i18n.t("copy.54d81347ae"),
    );
  }
  return {
    dispose() {
      disposed = true;
      stopEditorUpdate();
      stopSourceBadgePulse();
      stopSourceSwitchMotion();
      WorkTimeApp.ui.workspaceViews.cancelDayActionsTransition(
        $("dayDefaultActions"),
      );
    },
    updateResetDayButton,
    updatePlannedOvertime,
    renderEditor,
    formDay,
    previewDay,
    openLeavePanel,
    closeLeavePanel,
    updateLeaveButton,
  };
};
