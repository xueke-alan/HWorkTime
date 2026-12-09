"use strict";

/** Create an isolated calendar view; state/view getters remain live after restore and navigation. */
WorkTimeApp.ui.createCalendar = function (options) {
  const {
    core: C,
    element: $,
    escape: esc,
    getState,
    getOriginalState = getState,
    getRevision = () => 0,
    getView,
    getRange: monthBounds,
    closeLeavePanel,
    renderTimeAnomalyNotice,
    updateNotificationEmptyState,
    stateLabel,
    isFullLeave,
    visibleStatus,
    statusTag,
    tag,
    year: WorkYear,
    document,
    numbers,
    weatherLayer,
    now = () => new Date(),
  } = options;
  const preferences = WorkTimeApp.services?.preferences?.page;
  const overtimeApplicationEnabled = () =>
    (preferences?.state ?? getState().preferences)
      ?.overtimeApplicationEnabled !== false;
  let applicationEnabled = overtimeApplicationEnabled();
  const unsubscribePreferences = preferences?.subscribe(() => {
    const enabled = overtimeApplicationEnabled();
    if (enabled === applicationEnabled) return;
    applicationEnabled = enabled;
    if (!enabled) WorkTimeApp.ui.overtimeApplication?.close();
    if (renderedMode !== null) renderCalendar(true);
  });
  let workEndTimer = null;
  let batchCalendarStage = null,
    batchCalendarMotion = null;
  let renderedMode = null,
    renderedYearMode = null;
  const yearSnapshots = new Map();
  let renderedMonth = null,
    normalMonth = null,
    yearDrawing = null,
    yearDrawingMonth = null;
  const oaRecordActions = $("oaRecordActions"),
    sidebarMonthText = $("sidebarYearMonthText"),
    sidebarMonthSlot = sidebarMonthText.parentElement;
  function renderYearMonth(label, year, month, options = {}) {
    WorkTimeApp.ui.renderYearMonth(label, year, month, { ...options, numbers });
  }
  function updateSidebarYearMonth(showMonth, month) {
    if (showMonth && sidebarMonthText.dataset.month !== month) {
      const year = month.slice(0, 4),
        monthNumber = String(Number(month.slice(5)));
      sidebarMonthText.dataset.month = month;
      sidebarMonthText.setAttribute("aria-label", `${year} / ${monthNumber}`);
      renderYearMonth(sidebarMonthText, year, monthNumber, {
        animateInitial: false,
        motion: renderedYearMode === true,
      });
    }
    if (showMonth && oaRecordActions.contains(document.activeElement))
      $("monthTitle").focus({ preventScroll: true });
    WorkTimeApp.ui.workspaceViews.oaActions.yearMode = showMonth;
    oaRecordActions.parentElement.classList.toggle("is-year-mode", showMonth);
    oaRecordActions.inert = showMonth;
    oaRecordActions.setAttribute("aria-hidden", String(showMonth));
    sidebarMonthSlot.setAttribute("aria-hidden", String(!showMonth));
  }
  let noteTicker = null;
  const noteIndexes = new Map();
  function tickNotes() {
    if (!detailDrawing) return;
    if (
      $("yearViewToggle").dataset.transitioning === "true" ||
      $("yearCalendar").dataset.transitioning === "true" ||
      $("panelContent").classList.contains("is-attendance-transition")
    )
      return;
    if (!detailDrawing.tracks) {
      detailDrawing.tracks = [
        ...$("yearCalendar").querySelectorAll("[data-year-note-date]"),
      ].map((track) => ({
        track,
        date: track.dataset.yearNoteDate,
        count: track.children.length,
      }));
    }
    for (const item of detailDrawing.tracks) {
      const index = ((noteIndexes.get(item.date) || 0) + 1) % item.count;
      noteIndexes.set(item.date, index);
      item.track.style.setProperty("--year-note-index", String(index));
    }
    if (noteIndexes.size > 1000) noteIndexes.clear();
  }
  function syncNoteTicker(active) {
    if (active && getView().yearViewMode === "calendar" && !document.hidden) {
      if (!noteTicker) noteTicker = window.setInterval(tickNotes, 2600);
    } else {
      if (noteTicker) window.clearInterval(noteTicker);
      noteTicker = null;
    }
  }
  function refreshNoteTicker() {
    const view = getView();
    syncNoteTicker(view.yearMode && !view.analysisMode);
  }
  const stopNoteTicker = () => {
    cancelYearPreparation();
    syncNoteTicker(false);
  };
  document.addEventListener("visibilitychange", refreshNoteTicker);
  document.addEventListener("worktime:yearviewchange", refreshNoteTicker);
  window.addEventListener("pagehide", stopNoteTicker);
  function yearLegendParts() {
    const legend = $("yearLegend");
    if (!legend.querySelector(".year-scale > .year-gradient"))
      legend.innerHTML =
        '<span class="year-scale"><span class="year-min"></span><span class="year-gradient" aria-hidden="true"></span><span class="year-max"></span></span>';
    return {
      scale: legend.querySelector(".year-scale"),
      min: legend.querySelector(".year-min"),
      gradient: legend.querySelector(".year-gradient"),
      max: legend.querySelector(".year-max"),
    };
  }
  function setYearLegendLabels(entries) {
    for (const [label, text] of entries) {
      if (label.textContent !== text) label.textContent = text;
      label.setAttribute("aria-hidden", String(!text));
    }
  }

  const {
    updateText,
    updateCalendar,
    updateMonthSelection,
    updateSchedulePreview,
    finishBatchFades,
    dispose: disposeRenderer,
  } = WorkTimeApp.ui.createCalendarRenderer({
    element: $,
    document,
    weatherLayer,
    numbers,
  });
  // The pages can be prepared immediately while their shared footer retains
  // the outgoing drawing. Flush these small DOM writes only after its fade.
  let footerUpdates = null;
  let footerText = $("calendarFoot").textContent;
  function updateFooter(paint) {
    if (footerUpdates) footerUpdates.push(paint);
    else paint();
  }
  function updateFooterText(text) {
    footerText = text;
    updateFooter(() => updateText($("calendarFoot"), text));
  }
  function holdAttendanceFooter() {
    const pending = [];
    footerUpdates = pending;
    return () => {
      if (footerUpdates !== pending) return;
      footerUpdates = null;
      for (const paint of pending) paint();
    };
  }
  function timePart(value, manual, nextDay) {
    const time =
      '<span class="day-time-value' +
      (manual ? " manual-time" : "") +
      (value === "H:M" ? " day-time-placeholder" : "") +
      '">' +
      esc(value) +
      "</span>";
    if (nextDay === undefined) return time;
    // Keep the next-day slot outside the rolling clock so its width is stable.
    return (
      '<span class="day-time-end">' +
      time +
      '<span class="day-next-day' +
      (manual ? " manual-time" : "") +
      '" aria-hidden="' +
      !nextDay +
      '">⁺¹</span></span>'
    );
  }
  function sourceIndicator(day, record, batchMode) {
    const dot = (source, attributes = ' aria-hidden="true"') =>
      '<svg class="record-source-dot ' +
      source +
      '" viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" focusable="false"' +
      attributes +
      '><use href="#icon-' +
      (source === "manual" ? "pencil-plus" : "database-down") +
      '"/></svg>';
    const manual = WorkTimeApp.domain.records.manualSource(day),
      oa = day.oa && (day.oa.start || day.oa.end) ? day.oa : null,
      both = !!(oa && manual),
      priority =
        !oa || (both && day.sourcePriority === "manual") ? "manual" : "oa";
    if (!both && !record) return "";
    let hint = WorkTimeApp.i18n.t("source." + priority);
    if (record?.filledStart)
      hint += " · " + WorkTimeApp.i18n.t("source.filledStart");
    if (record?.filledEnd)
      hint += " · " + WorkTimeApp.i18n.t("source.filledEnd");
    if (both)
      hint +=
        " · " +
        WorkTimeApp.i18n.t(
          priority === "oa" ? "source.switchManual" : "source.switchOA",
        );
    const hintDetails =
      ' data-source-hint="' +
      esc(
        JSON.stringify({
          priority,
          filledStart: !!record?.filledStart,
          filledEnd: !!record?.filledEnd,
          switchable: both,
        }),
      ) +
      '"';
    return both
      ? '<button data-ui="button" type="button" class="record-source-pair source-toggle ' +
          priority +
          '" data-source-date="' +
          oa.date +
          '" data-hint-text="' +
          esc(hint) +
          '" aria-label="' +
          esc(hint) +
          '" aria-pressed="' +
          (priority === "manual") +
          '"' +
          hintDetails +
          (batchMode ? " disabled" : "") +
          ">" +
          dot("oa") +
          dot("manual") +
          "</button>"
      : dot(
          priority,
          ' role="img" data-hint-text="' +
            esc(hint) +
            '" aria-label="' +
            esc(hint) +
            '"' +
            hintDetails,
        );
  }
  const dateDivider =
    '<span class="calendar-date-divider month-title-divider" aria-hidden="true">/</span>';

  function dateMarkers(
    date,
    state,
    payday,
    paydayHint,
    batchWorkday,
    averageBatch,
    batchMode = getView().batchMode,
  ) {
    // Keep the icon layers mounted while the card changes the active layer.
    if (batchWorkday && averageBatch)
      return {
        label: "",
        html: '<span class="date-markers batch-date-cutoff" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><use href="#icon-label-important"/><use href="#icon-label-important-filled"/><use href="#icon-flag-3-filled"/></svg></span>',
      };
    if (batchWorkday)
      return {
        label: "",
        html: '<span class="date-markers batch-date-checkbox" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><use class="batch-checkbox-outline" href="#icon-square-rounded-check"/><use class="batch-checkbox-filled" href="#icon-square-rounded-check-filled"/></svg></span>',
      };
    const start = state.personal.employmentDate,
      markers = [];
    const monthDay = start.slice(5),
      anniversary =
        monthDay === "02-29" && !C.validDate(date.slice(0, 4) + "-02-29")
          ? "03-01"
          : monthDay;
    if (C.validDate(start) && date >= start && date.slice(5) === anniversary) {
      const years = Number(date.slice(0, 4)) - Number(start.slice(0, 4)),
        label = years
          ? WorkTimeApp.i18n.t("copy.c4c111ae99") +
            years +
            WorkTimeApp.i18n.t("copy.f863e74bcf")
          : WorkTimeApp.i18n.t("copy.847b185d92");
      markers.push({
        kind: "employment",
        date,
        employmentDate: start,
        label,
        hint: label + WorkTimeApp.i18n.t("copy.3a2fd0b35a") + start,
        className: " employment-icon",
        icon: '<use href="#icon-user" x="11" y="11" width="78" height="78" fill="currentColor"/>',
      });
    }
    if (date === payday.date)
      markers.push({
        kind: "payday",
        date,
        scheduled: payday.scheduled,
        shiftedDays: payday.shiftedDays,
        calendarKnown: payday.calendarKnown,
        label: WorkTimeApp.i18n.t("copy.85b0268523"),
        hint: paydayHint,
        className: "",
        icon: '<use href="#icon-currency-yen" x="11" y="11" width="78" height="78" fill="currentColor"/>',
      });
    const season = WorkTimeApp.services.dateInfo.calendarSeason(date);
    const addEvent = (kind, icon, values = {}, details = {}) => {
      const label =
          details.label || WorkTimeApp.i18n.t("calendarMarker." + kind, values),
        note =
          details.note ||
          WorkTimeApp.i18n.t("calendarMarker." + kind + "Note", values);
      markers.push({
        kind,
        date,
        label,
        note,
        ...details,
        hint: label + " · " + note,
        className: " event-icon",
        icon:
          '<use href="#icon-' +
          icon +
          '" x="11" y="11" width="78" height="78"/>',
      });
    };
    if (season === "winter-solstice") addEvent(season, "dumpling");
    if (season === "autumn-tea") addEvent(season, "bubble-tea-2");
    const holidayBreak = C.longHolidayBreak(date, state.days, isFullLeave);
    if (holidayBreak) {
      const values = {
        days: WorkTimeApp.i18n.number(holidayBreak.days),
        leaveDays: WorkTimeApp.i18n.number(holidayBreak.leaveDays),
      };
      const note =
        WorkTimeApp.i18n.t(
          holidayBreak.complete
            ? "calendarMarker.holiday-eveNote"
            : "calendarMarker.holiday-eveAtLeastNote",
          values,
        ) +
        (holidayBreak.leaveDays
          ? "\n" + WorkTimeApp.i18n.t("calendarMarker.holiday-eveLeave", values)
          : "");
      const label = WorkTimeApp.i18n.t(
        holidayBreak.days <= 4
          ? "calendarMarker.holiday-eveShort"
          : holidayBreak.days <= 7
            ? "calendarMarker.holiday-eve"
            : "calendarMarker.holiday-eveVacation",
      );
      addEvent("holiday-eve", "beach", values, { label, note });
    }
    const progress = C.employmentDay(start, date);
    if (progress?.started && progress.days % 100 === 0)
      addEvent(
        "milestone",
        "trophy",
        { count: WorkTimeApp.i18n.number(progress.days) },
        { employmentDate: start },
      );
    if (batchMode)
      return {
        label: "",
        html: markers.length
          ? '<span class="date-markers date-marker-spacer" aria-hidden="true"></span>'
          : "",
      };
    const drawMarker = (marker) =>
      '<svg class="payday-icon' +
      marker.className +
      '\" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle cx="50" cy="50" r="50" fill="var(--date-marker-background)"/>' +
      marker.icon +
      "</svg>";
    return {
      label: markers.map((marker) => " " + marker.label).join(""),
      html: markers.length
        ? '<span class="date-markers" role="img" tabindex="0" aria-label="' +
          esc(markers.map((marker) => marker.label).join("、")) +
          '" data-date-marker-hint="' +
          esc(markers.map((marker) => marker.hint).join("\n")) +
          '" data-date-marker-info="' +
          esc(
            JSON.stringify(
              markers.map(
                ({
                  kind,
                  label,
                  date,
                  employmentDate,
                  scheduled,
                  shiftedDays,
                  calendarKnown,
                  note,
                }) => ({
                  kind,
                  label,
                  date,
                  employmentDate,
                  scheduled,
                  shiftedDays,
                  calendarKnown,
                  note,
                }),
              ),
            ),
          ) +
          '">' +
          '<span class="date-marker-track" aria-hidden="true" data-count="' +
          markers.length +
          '">' +
          markers.map(drawMarker).join("") +
          (markers.length > 1 ? drawMarker(markers[0]) : "") +
          "</span></span>"
        : "",
    };
  }

  function updateMonthTitle(year, month, yearMode) {
    const title = $("monthTitle");
    const wordMonth = !WorkTimeApp.i18n.config.cjk;
    if (!title.querySelector(".month-title-divider")) {
      title.innerHTML =
        '<span id="monthTitleYear" class="month-title-year year-month-year" data-number-motion></span>' +
        dateDivider +
        '<span id="monthTitleMonth" class="month-title-month year-month-month" data-number-motion></span>';
    }
    const monthLabel = wordMonth
      ? WorkTimeApp.i18n.monthName(
          year + "-" + String(month).padStart(2, "0") + "-01",
        )
      : String(month);
    renderYearMonth(title, year, monthLabel, { wordMonth });
    title.classList.toggle("is-year-title", yearMode);
    title
      .querySelector(".month-title-month")
      .setAttribute("aria-hidden", String(yearMode));
  }

  function monthWorkdayNumber(k) {
    const state = getState();
    let count = 0;
    for (let day = 1; day <= Number(k.slice(8)); day++) {
      const date = k.slice(0, 7) + "-" + C.pad(day);
      if (C.calendarInfo(date, state.days[date] || {}).work) count++;
    }
    return count;
  }
  function hasScheduleChange(
    state,
    date,
    schedule = C.scheduleForDate(state, date),
  ) {
    const previous = C.localDate(date);
    previous.setDate(previous.getDate() - 1);
    const previousDate = C.dateKey(previous);
    return (
      C.validDate(previousDate) &&
      C.scheduleSignature(schedule) !==
        C.scheduleSignature(C.scheduleForDate(state, previousDate))
    );
  }
  function scheduleChangeTag() {
    return (
      WorkTimeApp.i18n.t("copy.b3d0a0f476") +
      tag(WorkTimeApp.i18n.t("copy.7b74743705"), "blue") +
      "</div>"
    );
  }
  function calendarKind(info) {
    const label = info.label.replace(" · 手动", "");
    const key = {
      工作日: "work",
      休息日: "off",
      调休日: "makeup",
      奋斗日: "extra",
      周末: "off",
    }[label];
    return key
      ? WorkTimeApp.i18n.t("calendar.kind." + key)
      : WorkTimeApp.i18n.message(label);
  }
  function dayLunar(date) {
    const lunar = WorkYear.lunarLabel(
      date,
      WorkTimeApp.services.dateInfo.calendarLunar,
    );
    return '<span class="day-lunar">' + esc(lunar) + "</span>";
  }
  function worktimeCorner(calc, standardMinutes) {
    if (!calc.work || calc.minutes === null || calc.minutes >= standardMinutes)
      return "";
    return '<span class="worktime-corner is-short" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><use href="#icon-person-simple-run"/></svg></span>';
  }
  function belowOvertimeTarget(minutes, targetMinutes, displayedHours) {
    if (
      !Number.isFinite(minutes) ||
      !Number.isFinite(targetMinutes) ||
      minutes >= targetMinutes
    )
      return false;
    const { duration } = WorkTimeApp.i18n,
      targetHours = duration(targetMinutes);
    return (
      displayedHours !== targetHours &&
      !(targetHours === duration(0) && displayedHours === duration(-0))
    );
  }
  function plannedOvertimeAverage(state, date, cache) {
    const cursor = C.localDate(date);
    let remaining = 2;
    while (remaining) {
      cursor.setDate(cursor.getDate() - 1);
      const reference = C.dateKey(cursor);
      if (!C.validDate(reference)) return { date: null, minutes: null };
      if (!C.calendarInfo(reference, state.days[reference] || {}).work)
        continue;
      if (--remaining) continue;
      if (!cache.has(reference)) {
        const average = C.cumulativeAverageOvertime(
          state,
          reference.slice(0, 7) + "-01",
          reference,
        )[reference]?.averageMinutes;
        cache.set(reference, average ?? null);
      }
      return { date: reference, minutes: cache.get(reference) };
    }
  }
  function dayHeading(number, kind, detail) {
    return (
      '<div class="daytop"><span class="day-date"><span class="daynum"><span class="daynum-text">' +
      number +
      "</span></span>" +
      detail +
      '</span><span class="daykind">' +
      esc(kind) +
      "</span></div>"
    );
  }
  function syncMonthControls(locked) {
    for (const id of ["prevMonth", "nextMonth", "todayButton"])
      $(id).disabled = locked;
    $("monthTitle").setAttribute("aria-disabled", String(locked));
    $("monthTitle").tabIndex = locked ? -1 : 0;
  }
  function schedulePreviewTimes(schedule) {
    const clock = (minutes) =>
      C.pad(Math.floor(minutes / 60)) + ":" + C.pad(minutes % 60);
    const times = [schedule.workStart + "–" + schedule.workEnd];
    for (let index = 0; index < 2; index++) {
      const rest = schedule.breaks[index];
      times.push(rest ? clock(rest.start) + "–" + clock(rest.end) : "—");
    }
    return times;
  }
  function renderSchedulePreview(animateContent = true) {
    const { schedulePreview, yearMode, analysisMode, batchMode } = getView();
    syncMonthControls(Boolean(batchMode || schedulePreview));
    if (!schedulePreview || yearMode || analysisMode || batchMode) {
      updateSchedulePreview(null, animateContent);
      return;
    }
    const state = getState();
    updateSchedulePreview((date) => {
      const schedule = C.scheduleForDate(state, date, schedulePreview);
      return {
        times: schedulePreviewTimes(schedule),
        signature: C.scheduleSignature(schedule),
      };
    }, animateContent);
  }
  function adjacentDayCard(k, state = getState(), view = getView()) {
    const highlighted =
      view.calendarSelected === undefined
        ? view.selected
        : view.calendarSelected;
    const info = C.calendarInfo(k, state.days[k] || {}),
      date = C.localDate(k),
      scheduleChanged = hasScheduleChange(state, k),
      kind =
        calendarKind(info) + (info.work ? " " + monthWorkdayNumber(k) : "");
    const classes = [
      "day",
      "adjacent",
      !view.batchMode && highlighted === k ? "selected" : "",
      !info.work ? "restday" : "",
      info.weekend ? "weekend" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      '<div class="' +
      classes +
      '" data-preview-date="' +
      k +
      '"' +
      (info.holiday ? ' data-holiday="' + esc(info.holiday) + '"' : "") +
      (info.festival ? ' data-festival="' + esc(info.festival) + '"' : "") +
      ' aria-label="' +
      k +
      " " +
      esc(kind) +
      (scheduleChanged ? WorkTimeApp.i18n.t("copy.591a8a36f9") : "") +
      '">' +
      dayHeading(
        date.getDate(),
        kind,
        "<small>" + esc(WorkTimeApp.i18n.monthName(k)) + "</small>",
      ) +
      '<div class="daytime">' +
      dayLunar(k) +
      "</div>" +
      (scheduleChanged
        ? '<div class="day-footer"><div class="daystatus"><div class="day-status-tags">' +
          scheduleChangeTag() +
          "</div></div></div>"
        : "") +
      "</div>"
    );
  }
  const importContentGroups =
    ".daytime-content, .dayhours, .day-footer, .overtime-application-trigger";
  let importContentMotion = null;
  function stopImportContentMotion() {
    const motion = importContentMotion;
    if (!motion) return null;
    importContentMotion = null;
    document.removeEventListener("visibilitychange", stopHiddenImportMotion);
    window.removeEventListener("pagehide", stopImportContentMotion);
    if (motion.frame !== null) window.cancelAnimationFrame(motion.frame);
    motion.restoreStart?.();
    for (const effect of motion.effects) effect.cancel();
    return motion;
  }
  function stopHiddenImportMotion() {
    if (document.hidden) stopImportContentMotion();
  }
  function startImportContentMotion(cards, outgoing, importedView) {
    const fields = cards.flatMap(({ card, groups }) =>
      [...card.querySelectorAll(groups)].filter(
        (field) =>
          (!field.matches(".overtime-application-trigger") ||
            card.matches(":hover, :has(:focus-visible)")) &&
          (field.textContent.trim() || field.querySelector("svg")),
      ),
    );
    if (!fields.length && !outgoing) return;
    // Keep the outgoing card list even when only the new contents can fade.
    const motion = {
      cards,
      effects: [],
      outgoing,
      importedView,
      frame: null,
      restoreStart: null,
    };
    importContentMotion = motion;
    document.addEventListener("visibilitychange", stopHiddenImportMotion);
    window.addEventListener("pagehide", stopImportContentMotion);
    function playFields() {
      const frames = outgoing
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 1 }];
      const { animate, animateHeld } = WorkTimeApp.ui.animationCompat;
      const play = outgoing ? animateHeld : animate;
      const targets = importedView
        ? fields.filter((field) => $("calendar").contains(field))
        : fields;
      motion.effects = targets.map((field) =>
        play(field, frames, {
          duration: importedView ? 260 : 120,
          easing: "ease-out",
          fill: outgoing ? "both" : "backwards",
        }),
      );
      const finished = Promise.all(
        motion.effects.map(({ finished }) => finished),
      );
      if (!outgoing)
        void finished.then(() => {
          if (importContentMotion === motion) stopImportContentMotion();
        });
      if (motion.effects.length) return finished;
    }
    if (!importedView || !window.requestAnimationFrame) return playFields();
    // Hold the first pose before paint, then start once the import's other views have rendered.
    const opacity = fields.map((field) => field.style.opacity);
    for (const field of fields) field.style.opacity = "0";
    motion.restoreStart = () => {
      fields.forEach((field, index) => {
        if (field.style.opacity === "0") field.style.opacity = opacity[index];
      });
    };
    motion.frame = window.requestAnimationFrame(() => {
      motion.frame = null;
      motion.restoreStart();
      motion.restoreStart = null;
      if (!document.hidden) playFields();
      else stopImportContentMotion();
    });
  }
  function importContentCards(dates, statusChanged) {
    const affected = new Set(dates);
    const earliestByMonth = new Map();
    for (const date of [...affected].sort()) {
      const key = date.slice(0, 7);
      if (!earliestByMonth.has(key)) earliestByMonth.set(key, date);
    }
    const averageMayChange = (date) => {
      const earliest = earliestByMonth.get(date.slice(0, 7));
      return earliest !== undefined && date >= earliest;
    };
    const candidates = [];
    for (const card of $("calendar").children) {
      const { date, attendanceStatus } = card.dataset;
      if (!date || typeof card.animate !== "function") continue;
      if (affected.has(date)) {
        candidates.push({ card, groups: importContentGroups });
        continue;
      }
      const groups = [];
      if (averageMayChange(date)) groups.push(".day-average");
      if (attendanceStatus && statusChanged(date, attendanceStatus))
        groups.push(".daystatus");
      const reference =
        card.querySelector(".day-planned-hours")?.dataset.referenceDate;
      if (reference && averageMayChange(reference))
        groups.push(".day-planned-summary", ".overtime-application-trigger");
      if (groups.length) candidates.push({ card, groups: groups.join(", ") });
    }
    return candidates;
  }
  function fadeAttendanceDeletion(dates) {
    const { batchMode, yearMode, analysisMode, month } = getView();
    const state = getState();
    if (
      !dates.length ||
      document.hidden ||
      batchMode ||
      yearMode ||
      analysisMode ||
      $("monthPage").dataset.active !== "true" ||
      $("panelContent").classList.contains("is-attendance-transition") ||
      $("calendar").dataset.calendarTravel ||
      renderedMonth?.month !== month ||
      renderedMonth.state === state
    )
      return;
    const cards = importContentCards(dates, (date, status) => {
      const day = state.days[date];
      return status !== stateLabel(day, C.effectiveRecord(day, true), date);
    });
    if (!cards.length) return;
    const viewport = $("monthPage").getBoundingClientRect();
    const visible = cards.filter(({ card }) => {
      const bounds = card.getBoundingClientRect();
      return (
        bounds.width > 0 &&
        bounds.height > 0 &&
        bounds.right > Math.max(0, viewport.left) &&
        bounds.bottom > Math.max(0, viewport.top) &&
        bounds.left < Math.min(window.innerWidth, viewport.right) &&
        bounds.top < Math.min(window.innerHeight, viewport.bottom)
      );
    });
    if (!visible.length) return;
    stopImportContentMotion();
    return startImportContentMotion(visible, true);
  }
  function buildMonthCards(state, view) {
    const {
      today,
      month,
      selected,
      calendarSelected = selected,
      batchMode,
      batchDays,
      batchInput,
      batchCutoff,
      agendaViewWeeks,
      agendaViewAnchor,
    } = view;
    const averageBatch = batchMode && batchInput?.mode === "overtime";
    const originalState = batchMode ? getOriginalState() : state;
    const cutoff = averageBatch
      ? C.resolveAverageCutoff(originalState, month, today, batchCutoff)
      : null;
    const [first, last] = monthBounds(),
      d = C.localDate(first),
      offset = (d.getDay() + 6) % 7,
      total = Number(last.slice(8)),
      weeks = Math.ceil((offset + total) / 7),
      targetMinutes = C.selectOvertimeRequirement(
        state,
        first,
        last,
      ).targetMinutes;
    let refreshAt = null;
    let html = "",
      selectedMarkup,
      workdayNumber = 0,
      counts = { actual: 0, estimate: 0, pending: 0 },
      dailyAverages = C.cumulativeAverageOvertime(state, first, last);
    const originalAverages = batchMode
      ? C.cumulativeAverageOvertime(originalState, first, last)
      : dailyAverages;
    const payday = C.payday(first),
      paydayHint =
        WorkTimeApp.i18n.t("copy.15c1a8dfb5") +
        payday.date +
        (payday.shiftedDays
          ? WorkTimeApp.i18n.t("copy.b1480c35fe") +
            payday.scheduled +
            WorkTimeApp.i18n.t("copy.842a40aa88") +
            payday.shiftedDays +
            WorkTimeApp.i18n.t("copy.f8bb0516cc")
          : WorkTimeApp.i18n.t("copy.f0fe1c4624")) +
        (!payday.calendarKnown ? WorkTimeApp.i18n.t("copy.2c2643b936") : "");
    function appendAdjacent(date) {
      if (!batchMode && date === calendarSelected) {
        const unselected = adjacentDayCard(date, state, {
          ...view,
          calendarSelected: null,
        });
        selectedMarkup = {
          offset: html.length,
          length: unselected.length,
          html: adjacentDayCard(date, state, view),
        };
        html += unselected;
      } else {
        html += adjacentDayCard(date, state, view);
      }
    }
    for (let i = offset; i > 0; i--) {
      const preview = C.localDate(first);
      preview.setDate(preview.getDate() - i);
      appendAdjacent(C.dateKey(preview));
    }
    const plannedAverages = new Map();
    for (let i = 1; i <= total; i++) {
      const k = month + "-" + C.pad(i),
        day = state.days[k] || {},
        batchWorkday = C.canBatchEditDate(
          averageBatch ? originalState : state,
          k,
        ),
        batchEligible = averageBatch
          ? C.canSelectAverageCutoff(originalState, month, k)
          : batchWorkday,
        originalRecord =
          averageBatch && batchWorkday
            ? C.effectiveRecord(originalState.days[k], true)
            : null,
        batchHasTime =
          originalRecord &&
          (originalRecord.start ||
            originalRecord.end ||
            C.complete(originalRecord)),
        cutoffSelected = k === cutoff,
        cutoffIcon =
          !averageBatch || !batchWorkday
            ? null
            : cutoffSelected
              ? "flag-3-filled"
              : cutoff && k < cutoff
                ? "label-important-filled"
                : "label-important",
        fillPending = averageBatch && batchDays.has(k),
        batchSelected = averageBatch
          ? cutoffSelected
          : batchMode && batchDays.has(k),
        info = C.calendarInfo(k, day),
        r = C.effectiveRecord(day, true),
        schedule = C.scheduleForDate(state, k),
        scheduleChanged = hasScheduleChange(state, k, schedule),
        calc = C.calculate(k, day, schedule, true),
        planned = !!day.plannedOvertime && k >= today,
        showPlannedHours =
          planned &&
          !info.work &&
          !r?.start &&
          !r?.end &&
          calc.minutes === null,
        showOvertimeApplication =
          showPlannedHours && !batchMode && overtimeApplicationEnabled(),
        plannedAverage = showPlannedHours
          ? plannedOvertimeAverage(state, k, plannedAverages)
          : null,
        plannedHours = plannedAverage
          ? WorkTimeApp.i18n.duration(plannedAverage.minutes)
          : "",
        plannedTarget = showPlannedHours
          ? C.selectOvertimeRequirement(state, first, k).targetMinutes
          : null,
        plannedBelowTarget = belowOvertimeTarget(
          plannedAverage?.minutes,
          plannedTarget,
          plannedHours,
        ),
        plannedReference = plannedAverage?.date
          ? WorkTimeApp.i18n.t("calendar.plannedHoursReference", {
              date: plannedAverage.date,
            })
          : "",
        restOvertime = !info.work && calc.minutes > 0,
        label = stateLabel(day, r, k),
        markers = dateMarkers(
          k,
          state,
          payday,
          paydayHint,
          batchMode && batchWorkday,
          averageBatch,
          batchMode,
        ),
        kindLabel =
          calendarKind(info) + (info.work ? " " + ++workdayNumber : "");
      if (label === "waiting") {
        const deadline = Date.parse(k + "T" + schedule.workEnd + ":00+08:00");
        refreshAt =
          refreshAt === null ? deadline : Math.min(refreshAt, deadline);
      }
      if (r && C.complete(r)) {
        counts[r.type === "estimate" ? "estimate" : "actual"]++;
      } else if (day.oa && day.oa.status === "pending") counts.pending++;
      const classes = [
        "day",
        batchEligible ? "batch-eligible" : "",
        batchHasTime ? "batch-has-time" : "",
        !info.work ? "restday" : "",
        info.weekend ? "weekend" : "",
        restOvertime || (!info.work && planned) ? "rest-overtime" : "",
        !info.work && planned && !restOvertime ? "planned-overtime-day" : "",
        showOvertimeApplication ? "has-overtime-application" : "",
        isFullLeave(day, k)
          ? "full-leave"
          : day.leaveMinutes
            ? "partial-leave"
            : "",
        batchSelected ? "batchselected" : "",
        cutoffSelected ? "batch-cutoff-selected" : "",
        fillPending ? "batch-fill-pending" : "",
        k === today ? "today" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const cardAttributes =
        '" data-date="' +
        k +
        '"' +
        (cutoffIcon ? ' data-batch-cutoff-icon="' + cutoffIcon + '"' : "") +
        (batchMode && !batchEligible ? ' aria-disabled="true"' : "") +
        (info.holiday ? ' data-holiday="' + esc(info.holiday) + '"' : "") +
        (info.festival ? ' data-festival="' + esc(info.festival) + '"' : "");
      const cardStart =
        '<div class="' +
        classes +
        cardAttributes +
        ` aria-pressed="${Boolean(batchSelected)}"`;
      if (!batchMode && calendarSelected === k) {
        selectedMarkup = {
          offset: html.length,
          length: cardStart.length,
          html:
            '<div class="' +
            classes +
            " selected" +
            cardAttributes +
            ' aria-pressed="true"',
        };
      }
      const average = dailyAverages[k]?.averageMinutes,
        showAverage =
          calc.minutes !== null &&
          info.work &&
          (k <= today || (r && r.manual && C.complete(r))),
        averageAffected =
          batchMode && average !== originalAverages[k]?.averageMinutes,
        averageText = !showAverage
          ? ""
          : average === null
            ? "—"
            : WorkTimeApp.i18n.duration(average);
      const previous = C.localDate(k);
      previous.setDate(previous.getDate() - 1);
      const previousAverage =
        C.dateKey(previous) >= first
          ? dailyAverages[C.dateKey(previous)]?.averageMinutes
          : null;
      const trend =
          !averageText || average === null
            ? ""
            : !Number.isFinite(previousAverage)
              ? "flat"
              : Number((average / 60).toFixed(2)) >
                  Number((previousAverage / 60).toFixed(2))
                ? "up"
                : Number((average / 60).toFixed(2)) <
                    Number((previousAverage / 60).toFixed(2))
                  ? "down"
                  : "flat",
        trendLabel =
          trend === "up"
            ? WorkTimeApp.i18n.t("copy.d37c9f22e9")
            : trend === "down"
              ? WorkTimeApp.i18n.t("copy.7723588f37")
              : trend === "flat"
                ? !Number.isFinite(previousAverage)
                  ? WorkTimeApp.i18n.t("copy.c12b114307")
                  : WorkTimeApp.i18n.t("copy.c00f2c4258")
                : "";
      const time = showPlannedHours
          ? ""
          : r && C.complete(r)
            ? timePart(
                r.start || WorkTimeApp.i18n.t("copy.e7909cfbfe"),
                r.manual || r.filledStart,
              ) +
              (r.end
                ? " – " + timePart(r.end, r.manual || r.filledEnd, !!r.nextDay)
                : "")
            : r
              ? timePart(
                  r.start || "H:M",
                  !!r.start && (r.manual || r.filledStart),
                ) +
                " – " +
                timePart(
                  r.end || "H:M",
                  !!r.end && (r.manual || r.filledEnd),
                  false,
                )
              : "",
        sourceDot = showPlannedHours ? "" : sourceIndicator(day, r, batchMode);
      html +=
        cardStart +
        ' aria-label="' +
        k +
        " " +
        esc(kindLabel) +
        " " +
        esc(visibleStatus(label, info)) +
        (cutoffSelected
          ? " · " + esc(WorkTimeApp.i18n.t("batch.cutoffMarker"))
          : "") +
        (fillPending
          ? " · " + esc(WorkTimeApp.i18n.t("batch.pendingMarker"))
          : "") +
        (scheduleChanged ? WorkTimeApp.i18n.t("copy.591a8a36f9") : "") +
        (calc.minutes !== null
          ? info.work
            ? WorkTimeApp.i18n.t("copy.5322471ae6") +
              WorkTimeApp.i18n.duration(calc.overtime)
            : WorkTimeApp.i18n.t("copy.6d645904e4") +
              WorkTimeApp.i18n.duration(calc.minutes)
          : "") +
        (showPlannedHours
          ? " " +
            esc(WorkTimeApp.i18n.t("calendar.plannedHours")) +
            " " +
            esc(plannedHours) +
            " " +
            esc(plannedReference)
          : "") +
        (averageText
          ? WorkTimeApp.i18n.t("copy.dc516fa88c") +
            averageText +
            (trendLabel ? "，" + trendLabel : "")
          : "") +
        (isFullLeave(day, k)
          ? WorkTimeApp.i18n.t("copy.732f79dc36")
          : day.leaveMinutes
            ? WorkTimeApp.i18n.t("copy.1ee7ecb783") +
              C.hours(day.leaveMinutes) +
              "h"
            : "") +
        markers.label +
        '" data-attendance-status="' +
        esc(label) +
        '">' +
        dayHeading(i, kindLabel, markers.html) +
        '<div class="daytime"><span class="daytime-content">' +
        (showPlannedHours
          ? '<span class="day-planned-label">' +
            esc(WorkTimeApp.i18n.t("calendar.plannedHours")) +
            "</span>"
          : time + sourceDot) +
        "</span>" +
        dayLunar(k) +
        '</div><div class="dayhours">' +
        (showPlannedHours
          ? '<div class="day-planned-summary"><span class="day-total-hours day-planned-hours' +
            (plannedBelowTarget ? " below-target" : "") +
            '" data-reference-date="' +
            (plannedAverage.date || "") +
            '">' +
            esc(plannedHours) +
            "</span></div>"
          : calc.minutes !== null
            ? '<span class="day-total-hours">' +
              WorkTimeApp.i18n.duration(calc.minutes) +
              "</span>" +
              (info.work
                ? '<span data-minutes="' +
                  calc.overtime +
                  '" class="day-overtime' +
                  (calc.overtime < 0 ? " negative" : "") +
                  WorkTimeApp.i18n.t("copy.886690f618") +
                  WorkTimeApp.ui.hourMinuteParts(calc.overtime).text +
                  "</span>"
                : "")
            : "") +
        '</div><div class="day-footer"><div class="day-average' +
        (averageAffected && averageText ? " batch-average-affected" : "") +
        '" data-hint-text="' +
        esc(
          WorkTimeApp.i18n.t("copy.1e6a453ebc") +
            (dailyAverages[k].pending
              ? WorkTimeApp.i18n.t("copy.809f2ba84f")
              : "") +
            (trendLabel ? "；" + trendLabel : ""),
        ) +
        '">' +
        (averageText
          ? '<span class="day-average-value' +
            (belowOvertimeTarget(average, targetMinutes, averageText)
              ? " below-target"
              : "") +
            '">' +
            averageText +
            "</span>" +
            (trend
              ? '<svg class="day-average-trend" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#icon-' +
                (trend === "flat" ? "horizontal-rule" : "chevrons-" + trend) +
                '"/></svg>'
              : "")
          : "") +
        '</div><div class="daystatus"><div class="day-status-tags">' +
        (["empty", "manual", "oa"].includes(label)
          ? ""
          : statusTag(
              label,
              info,
              ["anomaly", "missingPunch", "suspectedLeave"].includes(label)
                ? "red"
                : label === "pending"
                  ? "amber"
                  : label === "waiting" || (r && r.manual)
                    ? "blue"
                    : label === "absent"
                      ? ""
                      : "green",
            )) +
        (restOvertime
          ? "<div>" +
            tag(WorkTimeApp.i18n.t("short.preview.ot"), "green overtime") +
            "</div>"
          : !info.work && planned
            ? "<div>" +
              tag(WorkTimeApp.i18n.t("copy.3cf2307526"), "overtime-plan") +
              "</div>"
            : "") +
        (scheduleChanged ? scheduleChangeTag() : "") +
        (day.leaveMinutes
          ? isFullLeave(day, k)
            ? "<div>" +
              tag(WorkTimeApp.i18n.t("copy.0c09c38655"), "leave") +
              "</div>"
            : "<div>" +
              tag(
                WorkTimeApp.i18n.t("copy.326f400f75") +
                  C.hours(day.leaveMinutes) +
                  "h",
                "leave",
              ) +
              "</div>"
          : "") +
        "</div>" +
        worktimeCorner(calc, schedule.standardMinutes) +
        "</div></div>" +
        (showOvertimeApplication
          ? '<button type="button" class="overtime-application-trigger" data-overtime-application="' +
            k +
            '" aria-label="' +
            esc(WorkTimeApp.i18n.t("overtime.title")) +
            '" data-hint-text="' +
            esc(WorkTimeApp.i18n.t("overtime.title")) +
            '"><svg class="ui-icon" aria-hidden="true"><use href="#icon-table-down"/></svg><span>' +
            esc(WorkTimeApp.i18n.t("overtime.form")) +
            "</span></button>"
          : "") +
        "</div>";
    }
    for (let i = 1; i <= weeks * 7 - offset - total; i++) {
      const preview = C.localDate(last);
      preview.setDate(preview.getDate() + i);
      appendAdjacent(C.dateKey(preview));
    }
    // Multiweek views may extend beyond the month's final calendar row.
    // Generate those dates with the same adjacent-day component and keyed renderer.
    if (agendaViewWeeks > 1) {
      const end = C.localDate(agendaViewAnchor || selected);
      end.setDate(
        end.getDate() - ((end.getDay() + 6) % 7) + agendaViewWeeks * 7 - 1,
      );
      const next = C.localDate(last);
      next.setDate(next.getDate() + weeks * 7 - offset - total + 1);
      while (next <= end) {
        appendAdjacent(C.dateKey(next));
        next.setDate(next.getDate() + 1);
      }
    }
    const unselectedHtml = html;
    if (selectedMarkup) {
      const { offset, length, html: selected } = selectedMarkup;
      html = html.slice(0, offset) + selected + html.slice(offset + length);
    }
    return { html, unselectedHtml, weeks, counts, refreshAt, first, last };
  }

  function monthDataKey(state, view) {
    return [
      state,
      getRevision(),
      view.month,
      view.today,
      view.agendaViewWeeks,
      view.agendaViewWeeks > 1 ? view.agendaViewAnchor || view.selected : null,
      WorkTimeApp.i18n.language,
      WorkTimeApp.services.dateInfo.calendarLunar,
      overtimeApplicationEnabled(),
    ];
  }

  function cachedNormalMonth(key) {
    if (
      normalMonth &&
      normalMonth.key.every((value, index) => value === key[index]) &&
      (normalMonth.cards.refreshAt === null ||
        now().getTime() < normalMonth.cards.refreshAt)
    ) {
      const cards = normalMonth.cards;
      return { ...cards, html: cards.unselectedHtml };
    }
  }

  function batchCalendarView(view) {
    const { entering } = batchCalendarStage;
    return {
      ...view,
      batchMode: entering,
      batchDays: new Set(),
      batchInput: null,
      batchCutoff: null,
      calendarSelected: null,
    };
  }

  function startBatchCalendarMotion(entering, duration) {
    const view = getView();
    if (
      !duration ||
      view.yearMode ||
      view.analysisMode ||
      view.batchMode === entering
    )
      return;
    batchCalendarMotion?.finish();
    const calendar = $("calendar");
    const wasInert = calendar.inert;
    const originalState = getOriginalState();
    const key = monthDataKey(originalState, view);
    const sidebarTiming = WorkTimeApp.ui.sidebarRowMotion.timing;
    const batchEntryEasing = "cubic-bezier(0.3, 0.15, 0.7, 0.85)";
    let preparedMonth;
    let effects = [];
    const motion = {
      entering,
      handoff() {
        if (batchCalendarStage !== motion) return;
        batchCalendarStage = null;
        calendar.inert = wasInert;
      },
      takePreparedMonth(state, current) {
        const monthCards = preparedMonth;
        preparedMonth = null;
        if (
          monthCards &&
          current.batchMode === entering &&
          (entering
            ? current.batchInput?.mode === "direct" &&
              current.batchDays.size === 0
            : current.calendarSelected === null) &&
          monthDataKey(state, current).every(
            (value, index) => value === key[index],
          ) &&
          (monthCards.refreshAt === null ||
            now().getTime() < monthCards.refreshAt)
        )
          return monthCards;
      },
      enter(sidebarDuration, startTime) {
        if (!entering || batchCalendarMotion !== motion) return;
        const duration = (sidebarDuration || sidebarTiming.enter) * 0.7;
        const markers = [...calendar.querySelectorAll(".batch-date-checkbox")];
        const fade = Math.min(150, duration);
        const step = (duration - fade) / Math.max(1, markers.length - 1);
        effects = markers.map((marker, index) =>
          WorkTimeApp.ui.animationCompat.animate(
            marker,
            [{ opacity: 0 }, { opacity: 1 }],
            {
              duration: fade,
              delay: index * step,
              easing: "linear",
              fill: "backwards",
            },
            startTime,
          ),
        );
        delete calendar.dataset.batchCheckboxPending;
        return Promise.all(effects.map(({ finished }) => finished));
      },
      finish(restore = true) {
        if (batchCalendarMotion !== motion) return;
        motion.handoff();
        batchCalendarMotion = null;
        for (const effect of effects) effect.cancel();
        finishBatchFades();
        delete calendar.dataset.batchCheckboxPending;
        delete calendar.dataset.batchCalendarMotion;
        calendar.style.removeProperty("--calendar-batch-duration");
        calendar.style.removeProperty("--calendar-batch-ease");
        if (
          restore &&
          calendar.classList.contains("is-batch-editing") !==
            getView().batchMode
        )
          renderCalendar();
      },
    };
    batchCalendarMotion = batchCalendarStage = motion;
    if (entering) {
      calendar.dataset.batchCheckboxPending = "";
      calendar.style.setProperty("--calendar-batch-ease", batchEntryEasing);
    }
    calendar.dataset.batchCalendarMotion = "";
    calendar.style.setProperty("--calendar-batch-duration", `${duration}ms`);
    try {
      preparedMonth =
        (!entering && cachedNormalMonth(key)) ||
        buildMonthCards(originalState, batchCalendarView(view));
      updateCalendar(preparedMonth.html, {
        animateContent: false,
        batchMotion: {
          entering,
          previewChanged: !entering && getState() !== originalState,
          duration,
          easing: entering ? batchEntryEasing : sidebarTiming.easing,
        },
      });
      calendar.inert = true;
    } catch (error) {
      motion.finish();
      throw error;
    }
    return motion;
  }
  function renderCalendar(
    keepLeavePanel = false,
    {
      surfaceOnly = false,
      retainMonthSelection = false,
      animateContent = true,
      revealAttendanceDeletion = false,
      deferYearPreparation = false,
      revealImportedDates,
      startTiming,
    } = {},
  ) {
    window.clearTimeout(workEndTimer);
    workEndTimer = null;
    const state = getState();
    const view = getView();
    const {
      today,
      month,
      selected,
      calendarSelected = selected,
      schedulePreview,
      batchMode,
      batchDays,
      batchInput,
      batchDraft,
      batchSaving,
      yearMode,
      analysisMode,
    } = view;
    const importedView = importContentMotion?.importedView;
    const keepImportReveal =
      importedView &&
      importedView.state === state &&
      importedView.month === month &&
      !yearMode &&
      !analysisMode &&
      !batchMode &&
      !schedulePreview &&
      !revealImportedDates?.length &&
      !document.hidden;
    const previousImportMotion = keepImportReveal
      ? null
      : stopImportContentMotion();
    const averageBatch = batchMode && batchInput?.mode === "overtime";
    WorkTimeApp.ui.overtimeApplication?.reconcile(
      overtimeApplicationEnabled() &&
        !batchMode &&
        !yearMode &&
        !analysisMode &&
        selected.slice(0, 7) === month &&
        selected >= today &&
        state.days[selected]?.plannedOvertime
        ? selected
        : null,
    );
    updateSidebarYearMonth(yearMode && !analysisMode, month);
    const yearWatermark = $("yearWatermark");
    const retainingYear = $("yearPage").classList.contains(
      "is-attendance-outgoing",
    );
    if (!yearMode && !retainingYear) {
      // Leaving the year page belongs to the page transition. Do not leave a
      // separately fading watermark over the destination calendar.
      yearWatermark.classList.remove("is-mode-transition", "is-visible");
    }
    if (!retainingYear)
      yearWatermark.classList.toggle(
        "is-visible",
        yearMode && !analysisMode && getView().yearViewMode === "calendar",
      );
    syncMonthControls(Boolean(batchMode || schedulePreview));
    for (const date of batchDays)
      if (date.slice(0, 7) !== month || !C.canBatchEditDate(state, date))
        batchDays.delete(date);
    if (!keepLeavePanel) closeLeavePanel();
    const returningToMonth = renderedYearMode === true && !yearMode;
    renderedYearMode = yearMode;
    const showYear = yearMode && !analysisMode;
    for (const [id, active] of [
      ["monthPage", !yearMode && !analysisMode],
      ["yearPage", showYear],
    ]) {
      const page = $(id);
      page.hidden = false;
      page.inert =
        !active ||
        $("panelContent").classList.contains("is-attendance-transition");
      page.dataset.active = String(active);
      page.setAttribute("aria-hidden", String(!active));
    }
    if (!retainingYear)
      $("yearCalendar").classList.toggle(
        "year-calendar-detail",
        yearMode && getView().yearViewMode === "calendar",
      );
    const calendar = $("calendar");
    calendar.classList.toggle(
      "is-batch-editing",
      !yearMode && (batchCalendarStage?.entering ?? batchMode),
    );
    document
      .querySelector("#monthPage>.weekdays")
      .classList.toggle("hidden", !!analysisMode);
    updateFooter(() => {
      $("yearLegend").classList.toggle("hidden", !yearMode);
      if (!yearMode) {
        $("calendarFoot").classList.remove("is-inactive");
        $("calendarFoot").removeAttribute("aria-hidden");
        $("yearLegend").classList.remove("is-inactive");
        $("yearLegend").removeAttribute("aria-hidden");
      }
    });
    if (!yearMode || analysisMode) {
      stopNoteTicker();
      detailDrawing = null;
    }
    $("batchToggle").disabled = analysisMode;
    $("analysisToggle").disabled = batchMode;
    const agendaMode = $("agendaMode");
    if (agendaMode) agendaMode.disabled = batchMode;
    $("analysisToggle").setAttribute("aria-pressed", String(!!analysisMode));
    $("analysisToggle").classList.toggle("is-active", !!analysisMode);
    const analysisLabel = analysisMode
      ? "analysis.calendar"
      : "analysis.toggle";
    for (const attribute of ["data-hint-text", "aria-label"])
      $("analysisToggle").setAttribute(
        attribute,
        WorkTimeApp.i18n.t(analysisLabel),
      );
    $("analysisToggle").setAttribute("data-i18n-hint-text", analysisLabel);
    $("analysisToggle").setAttribute("data-i18n-aria-label", analysisLabel);
    $("analysisToggle").dataset.actionHint = analysisMode
      ? "agenda.monthView"
      : "";
    $("calendar").classList.toggle("hidden", !!analysisMode);
    calendar.inert =
      !!batchCalendarStage ||
      yearMode ||
      !!analysisMode ||
      calendar.dataset.agendaMonthSwitch === "true";
    $("monthTitle").setAttribute(
      "aria-controls",
      showYear ? "yearCalendar" : "calendar",
    );
    $("analysisPage").hidden = !analysisMode;
    $("analysisSidebar").hidden = !analysisMode;
    $("yearAnalysisSidebar").hidden = !yearMode || !!analysisMode;
    document
      .querySelector(".workspace > .editor")
      .classList.toggle("is-analysis-mode", !!analysisMode);
    document
      .querySelector(".workspace > .editor")
      .classList.toggle("is-year-view", !!yearMode && !analysisMode);
    if (analysisMode) {
      document.querySelector("#monthPage>.weekdays").classList.add("hidden");
      updateFooter(() => $("yearLegend").classList.add("hidden"));
      $("monthTitle").setAttribute("aria-pressed", "false");
      $("monthTitle").dataset.actionHint = "calendarHint.yearView";
      updateMonthTitle(
        Number(month.slice(0, 4)),
        Number(month.slice(5)),
        false,
      );
      $("monthTitle").setAttribute(
        "aria-label",
        WorkTimeApp.i18n.t("copy.d298e51191"),
      );
      for (const [id, key] of [
        ["prevMonth", "copy.69bb1687b5"],
        ["nextMonth", "copy.8c9b38e26d"],
      ])
        $(id).setAttribute("aria-label", WorkTimeApp.i18n.t(key));
      updateFooterText(WorkTimeApp.i18n.t("analysis.footer"));
      const finishAnalysis = startTiming?.("analysisRender");
      options.renderAnalysis();
      finishAnalysis?.();
      return;
    }
    $("monthTitle").setAttribute("aria-pressed", String(yearMode));
    $("monthTitle").dataset.actionHint = yearMode
      ? "agenda.monthView"
      : "calendarHint.yearView";
    $("monthTitle").setAttribute(
      "aria-label",
      yearMode
        ? WorkTimeApp.i18n.t("copy.ae8e82c4fe")
        : WorkTimeApp.i18n.t("copy.d298e51191"),
    );
    $("prevMonth").setAttribute(
      "aria-label",
      yearMode
        ? WorkTimeApp.i18n.t("copy.cbd823c1d8")
        : WorkTimeApp.i18n.t("copy.69bb1687b5"),
    );
    $("nextMonth").setAttribute(
      "aria-label",
      yearMode
        ? WorkTimeApp.i18n.t("copy.743fc07e03")
        : WorkTimeApp.i18n.t("copy.8c9b38e26d"),
    );
    if (yearMode) {
      const finishYear = startTiming?.("yearRender");
      renderYear({ surfaceOnly });
      syncNoteTicker(true);
      finishYear?.();
      // The page transition already animates the incoming year.
      return;
    }
    const modeChanged = renderedMode !== null && renderedMode !== batchMode;
    const monthViewYear = month.slice(0, 4),
      yearNotice = $("yearNotice");
    updateMonthTitle(Number(monthViewYear), Number(month.slice(5)), false);
    updateText(
      yearNotice.querySelector(".notification-body"),
      monthViewYear + WorkTimeApp.i18n.t("copy.29c9747e36"),
    );
    yearNotice.classList.toggle("hidden", C.calendarKnown(month + "-01"));
    const reuseMonth =
      (surfaceOnly || returningToMonth) && !batchMode && !batchCalendarStage;
    if (
      reuseMonth &&
      (monthReady(getView()) ||
        (retainMonthSelection &&
          monthReady(getView(), true) &&
          updateMonthSelection?.(renderedMonth.selected, calendarSelected)))
    ) {
      renderedMonth.selected = calendarSelected;
      updateFooterText(renderedMonth.footer);
      if (renderedMonth.refreshAt !== null)
        scheduleMonthRefresh(renderedMonth.refreshAt);
      if (!surfaceOnly) prepareYearEntry(startTiming);
      return true;
    }
    const finishMonthData = startTiming?.("monthData");
    const preparedBatchMonth =
      modeChanged && !batchCalendarStage
        ? batchCalendarMotion?.takePreparedMonth(state, view)
        : null;
    const monthCards =
      preparedBatchMonth ??
      (batchCalendarStage
        ? buildMonthCards(getOriginalState(), batchCalendarView(view))
        : buildMonthCards(state, view));
    const { html, weeks, counts, refreshAt, first, last } = monthCards;
    finishMonthData?.();
    const finishDateCells = startTiming?.("dateCellsAndMotion");
    const container = $("calendar");
    container.dataset.weeks = weeks;
    const previousStatuses =
      revealImportedDates?.length &&
      !batchMode &&
      !schedulePreview &&
      !document.hidden &&
      !container.dataset.calendarTravel &&
      !$("panelContent").classList.contains("is-attendance-transition")
        ? new Map(
            [...container.children].map(({ dataset }) => [
              dataset.date,
              dataset.attendanceStatus,
            ]),
          )
        : null;
    // Batch mode only changes controls and selection, not attendance content.
    // Bulk preview must not synchronously snapshot and clone every disappearing
    // field's computed styles. Commit its content directly; ordinary day edits
    // retain their fades and number animations.
    updateCalendar(html, {
      animateContent:
        animateContent &&
        !previousImportMotion?.outgoing &&
        !modeChanged &&
        !batchMode,
    });
    WorkTimeApp.ui.overtimeApplication?.refreshCalendar();
    renderSchedulePreview(animateContent);
    let deletionReveal;
    if (
      revealAttendanceDeletion &&
      previousImportMotion?.outgoing &&
      !document.hidden
    ) {
      const cards = previousImportMotion.cards.filter(({ card }) =>
        container.contains(card),
      );
      deletionReveal = startImportContentMotion(cards, false);
    } else if (previousStatuses) {
      const cards = importContentCards(
        revealImportedDates,
        (date, status) =>
          previousStatuses.has(date) && previousStatuses.get(date) !== status,
      );
      startImportContentMotion(cards, false, { month, state });
    }
    finishDateCells?.();
    updateFooterText(
      WorkTimeApp.i18n.t("copy.222e6cef7c") +
        (counts.actual + counts.estimate) +
        WorkTimeApp.i18n.t("copy.8d46bff7bf") +
        C.pendingWorkdays(state, first, last, today) +
        WorkTimeApp.i18n.t("copy.85bd9f454a"),
    );
    renderTimeAnomalyNotice();
    $("batchBar").classList.toggle("hidden", !batchMode);
    $("dayEditor").classList.toggle("hidden", batchMode);
    if (modeChanged) {
      WorkTimeApp.ui.motion?.refreshEditorTitle();
    }
    const batchToggle = $("batchToggle"),
      pressed = String(batchMode);
    if (batchToggle.getAttribute("aria-pressed") !== pressed)
      batchToggle.setAttribute("aria-pressed", pressed);
    batchToggle.dataset.hintText = batchMode
      ? WorkTimeApp.i18n.t("copy.03b15bbfb8")
      : WorkTimeApp.i18n.t("copy.3f712eac83");
    WorkTimeApp.ui.motion.setToggleIcon(
      batchToggle,
      batchMode,
      "#icon-stacks",
      modeChanged,
    );
    batchToggle.setAttribute(
      "aria-label",
      batchMode
        ? WorkTimeApp.i18n.t("copy.03b15bbfb8")
        : WorkTimeApp.i18n.t("copy.3f712eac83"),
    );
    const submitDisabled = !batchDraft?.canSubmit || !!batchSaving;
    $("batchSave").disabled = submitDisabled;
    $("batchSubmitContinue").disabled = submitDisabled || averageBatch;
    batchToggle.disabled = !!batchSaving;
    updateText(
      $("batchSelectionCount"),
      WorkTimeApp.i18n.t(
        averageBatch ? "batch.averagePendingCount" : "batch.selected",
        {
          count: batchDays.size,
        },
      ),
    );
    $("cards").classList.toggle("is-batch-preview", batchMode);
    // Bulk clearing paints the visible month before rebuilding the hidden year.
    if (deferYearPreparation) scheduleYearEntry(deletionReveal);
    else prepareYearEntry(startTiming);
    if (refreshAt !== null) scheduleMonthRefresh(refreshAt);
    if (!batchMode && !batchCalendarStage)
      normalMonth = { key: monthDataKey(state, view), cards: monthCards };
    renderedMonth =
      batchMode || batchCalendarStage
        ? null
        : {
            state,
            revision: getRevision(),
            month,
            today,
            selected: calendarSelected,
            language: WorkTimeApp.i18n.language,
            footer: footerText,
            refreshAt,
          };
    renderedMode = batchMode;
  }
  function monthReady(view, ignoreSelection = false) {
    return (
      renderedMonth &&
      renderedMonth.state === getState() &&
      renderedMonth.revision === getRevision() &&
      renderedMonth.month === view.month &&
      renderedMonth.today === view.today &&
      (ignoreSelection ||
        renderedMonth.selected ===
          (view.calendarSelected === undefined
            ? view.selected
            : view.calendarSelected)) &&
      renderedMonth.language === WorkTimeApp.i18n.language &&
      (renderedMonth.refreshAt === null ||
        now().getTime() < renderedMonth.refreshAt)
    );
  }
  function renderAttendanceView() {
    const view = getView();
    if (view.batchMode || view.analysisMode) return false;
    if (view.yearMode) {
      if (
        !yearDrawing ||
        yearDrawing !== cachedYear(view.viewYear, view.today) ||
        preparedEntry !== yearDrawing ||
        renderedLegendMonths !== yearDrawing.months ||
        yearDrawingMonth !== view.month
      )
        return false;
    } else if (!monthReady(view)) return false;
    renderCalendar(true, { surfaceOnly: true });
    return true;
  }

  function scheduleMonthRefresh(at) {
    workEndTimer = window.setTimeout(
      () => renderCalendar(true),
      Math.max(1, at - now().getTime()),
    );
  }
  let detailDrawing = null;
  function lunarCalendarForYear(year) {
    return year >= 1900 && year <= 2100
      ? WorkTimeApp.services.dateInfo.calendarLunar
      : null;
  }
  function cachedYear(year, today) {
    const cached = yearSnapshots.get(year);
    return cached &&
      cached.state === getState() &&
      cached.revision === getRevision() &&
      cached.today === today &&
      cached.language === WorkTimeApp.i18n.language &&
      cached.lunarFor === lunarCalendarForYear(year)
      ? cached
      : null;
  }
  function getYearSnapshot(viewYear, today) {
    let yearSnapshot = cachedYear(viewYear, today);
    if (!yearSnapshot) {
      const state = getState(),
        revision = getRevision(),
        language = WorkTimeApp.i18n.language,
        lunarFor = lunarCalendarForYear(viewYear);
      yearSnapshot = {
        state,
        revision,
        today,
        language,
        lunarFor,
        year: viewYear,
        months: WorkYear.calendarMonths(state, viewYear, today, lunarFor),
        restLabel: WorkTimeApp.i18n.t("yearView.restBadge"),
        workLabel: WorkTimeApp.i18n.t("yearView.workBadge"),
        totalHint: WorkTimeApp.i18n.t("yearView.netHint"),
        averageHint: WorkTimeApp.i18n.t("yearView.averageHint"),
      };
      yearSnapshot.footer =
        viewYear +
        WorkTimeApp.i18n.t("copy.6d332ee4da") +
        yearSnapshot.months.reduce(
          (sum, m) => sum + m.days.filter((d) => d.complete).length,
          0,
        ) +
        WorkTimeApp.i18n.t("copy.06ce537cae");
      const chineseMonths =
        "一月 二月 三月 四月 五月 六月 七月 八月 九月 十月 十一月 十二月".split(
          " ",
        );
      for (const m of yearSnapshot.months) {
        m.key = `${viewYear}-${C.pad(m.month)}`;
        m.label = WorkTimeApp.i18n.language.startsWith("zh-")
          ? chineseMonths[m.month - 1]
          : WorkTimeApp.i18n.monthName(m.key + "-01");
        m.description = WorkTimeApp.i18n.month(m.key);
        m.overtime = WorkTimeApp.i18n.number(
          (m.summary.workOvertime + m.summary.restOvertime) / 60,
          { useGrouping: false, maximumFractionDigits: 2 },
        );
        m.average =
          m.summary.average === null
            ? "—"
            : WorkTimeApp.i18n.number(m.summary.average / 60, {
                useGrouping: false,
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              });
      }
    }
    // Keep the current and neighboring years for back-and-forth navigation.
    yearSnapshots.delete(viewYear);
    yearSnapshots.set(viewYear, yearSnapshot);
    if (yearSnapshots.size > 5)
      yearSnapshots.delete(yearSnapshots.keys().next().value);
    return yearSnapshot;
  }

  let pendingYearEntry = null,
    preparedEntry = null,
    renderedLegendMonths = null;
  function cancelYearEntry() {
    if (!pendingYearEntry) return;
    if (pendingYearEntry.frame !== null)
      window.cancelAnimationFrame(pendingYearEntry.frame);
    if (pendingYearEntry.timer !== null)
      window.clearTimeout(pendingYearEntry.timer);
    pendingYearEntry = null;
  }
  function scheduleYearEntry(reveal) {
    cancelYearEntry();
    const pending = { frame: null, timer: null };
    pendingYearEntry = pending;
    void Promise.resolve(reveal).then(() => {
      if (pendingYearEntry !== pending) return;
      const schedule = () => {
        pending.frame = null;
        pending.timer = window.setTimeout(() => prepareYearEntry(), 0);
      };
      if (document.hidden) schedule();
      else pending.frame = window.requestAnimationFrame(schedule);
    });
  }
  function prepareYearEntry(startTiming) {
    cancelYearEntry();
    const view = getView();
    if (
      view.yearMode ||
      view.analysisMode ||
      view.batchMode ||
      $("yearPage").classList.contains("is-attendance-outgoing")
    )
      return;
    const finishYearPreparation = startTiming?.("yearPreparation");
    const snapshot = getYearSnapshot(
      Number(view.month.slice(0, 4)),
      view.today,
    );
    $("yearCalendar").classList.remove(
      "is-mode-transition",
      "year-calendar-detail",
    );
    numbers.set($("yearWatermark"), String(snapshot.year), {
      animateInitial: false,
      preserveText: true,
      motion: false,
    });
    $("yearWatermark").classList.remove("is-visible", "is-mode-transition");
    WorkTimeApp.ui.renderYearCalendar(snapshot, view.month);
    yearDrawing = snapshot;
    yearDrawingMonth = view.month;
    if (snapshot !== preparedEntry) {
      preparedEntry = snapshot;
      renderYearAnalysis(snapshot.months, false);
    }
    if (renderedLegendMonths !== snapshot.months)
      renderYearLegend(snapshot.months);
    finishYearPreparation?.();
  }

  let yearPreparation = null;
  function cancelYearPreparation() {
    if (yearPreparation !== null) window.cancelIdleCallback(yearPreparation);
    yearPreparation = null;
  }

  function prepareYears({ direction = 1 } = {}) {
    const { yearMode, analysisMode, viewYear } = getView();
    if (
      !yearMode ||
      analysisMode ||
      document.hidden ||
      !window.requestIdleCallback
    )
      return;
    cancelYearPreparation();
    const targets = [direction, -direction, 2 * direction, -2 * direction]
      .map((offset) => viewYear + offset)
      .filter((year) => year >= 1900 && year <= 9999);
    function prepare(deadline) {
      yearPreparation = null;
      const view = getView();
      if (
        document.hidden ||
        !view.yearMode ||
        view.analysisMode ||
        view.viewYear !== viewYear
      )
        return;
      if (targets.length && deadline.timeRemaining() >= 8)
        getYearSnapshot(targets.shift(), view.today);
      if (targets.length) yearPreparation = window.requestIdleCallback(prepare);
    }
    yearPreparation = window.requestIdleCallback(prepare);
  }

  function renderYear({ deferDetails = false, surfaceOnly = false } = {}) {
    cancelYearEntry();
    const { today, month, viewYear, yearViewMode } = getView();
    const detail = yearViewMode === "calendar";
    const watermark = $("yearWatermark");
    numbers.set(watermark, String(viewYear), {
      animateInitial: false,
      preserveText: true,
      motion: detail,
    });
    watermark.classList.toggle("is-visible", detail);

    updateMonthTitle(viewYear, Number(getView().month.slice(5)), true);
    const notice = $("yearNotice");
    updateText(
      notice.querySelector(".notification-body"),
      viewYear + WorkTimeApp.i18n.t("copy.29c9747e36"),
    );
    notice.classList.toggle("hidden", C.calendarKnown(viewYear + "-01-01"));
    const yearSnapshot = surfaceOnly
      ? yearDrawing
      : getYearSnapshot(viewYear, today);
    const { months } = yearSnapshot;
    // Footer text and its legend belong to the same masked data handoff.
    // Track its drawing independently of the deferred sidebar report so a
    // queued return to the previous year also restores that year's scale.
    if (!surfaceOnly && renderedLegendMonths !== months)
      renderYearLegend(months);
    if (!surfaceOnly && !deferDetails && preparedEntry !== yearSnapshot) {
      renderYearAnalysis(months);
      preparedEntry = yearSnapshot;
    }
    $("yearCalendar").classList.toggle("year-calendar-detail", detail);
    updateFooter(() => {
      $("calendarFoot").classList.toggle("is-inactive", detail);
      $("calendarFoot").setAttribute("aria-hidden", String(detail));
      $("yearLegend").classList.toggle("hidden", false);
      $("yearLegend").classList.toggle("is-inactive", detail);
      $("yearLegend").setAttribute("aria-hidden", String(detail));
    });
    updateFooterText(yearSnapshot.footer);
    if (!surfaceOnly) {
      WorkTimeApp.ui.renderYearCalendar(yearSnapshot, month);
      yearDrawing = yearSnapshot;
      yearDrawingMonth = month;
    }
    const firstMonth = $("yearCalendar").firstElementChild;
    if (
      detailDrawing?.months !== months ||
      detailDrawing.firstMonth !== firstMonth
    ) {
      detailDrawing = { months, firstMonth, tracks: null };
    }
    $("batchBar").classList.add("hidden");
    $("dayEditor").classList.remove("hidden");
    const batchToggle = $("batchToggle");
    batchToggle.setAttribute("aria-pressed", "false");
    batchToggle.dataset.hintText = WorkTimeApp.i18n.t("copy.3f712eac83");
    batchToggle.setAttribute(
      "aria-label",
      WorkTimeApp.i18n.t("copy.3f712eac83"),
    );
    WorkTimeApp.ui.motion.setToggleIcon(batchToggle, false, "#icon-stacks");
    renderedMode = false;
    if (!surfaceOnly) updateNotificationEmptyState();
    if (deferDetails)
      return () => {
        if (detailDrawing?.months !== months) return;
        renderYearAnalysis(months);
        preparedEntry = yearSnapshot;
      };
  }
  function renderYearLegend(months) {
    const maximum = WorkYear.scaleMaximum(months),
      minimum = WorkYear.scaleMinimum(months);
    const zeroPosition =
      maximum > minimum ? (-minimum / (maximum - minimum)) * 100 : 0;
    const minColor = WorkYear.heatColor(minimum, maximum, minimum).background,
      zeroColor = WorkYear.heatColor(0, maximum, minimum).background,
      maxColor = WorkYear.heatColor(maximum, maximum, minimum).background;
    const minText = minimum < 0 ? C.hours(minimum) + " h" : "",
      maxText = maximum > 0 ? C.hours(maximum) + " h" : "";
    updateFooter(() => {
      const legend = yearLegendParts();
      setYearLegendLabels([
        [legend.min, minText],
        [legend.max, maxText],
      ]);
      legend.scale.classList.toggle("is-empty", !minText && !maxText);
      legend.gradient.style.removeProperty("background");
      legend.gradient.style.setProperty("--year-legend-min", minColor);
      legend.gradient.style.setProperty("--year-legend-zero", zeroColor);
      legend.gradient.style.setProperty("--year-legend-max", maxColor);
      legend.gradient.style.setProperty(
        "--year-legend-zero-position",
        zeroPosition + "%",
      );
      renderedLegendMonths = months;
    });
  }
  function renderYearAnalysis(months, motion = true) {
    const report = WorkYear.annualReport(months);
    const dayMetrics = new Set([
      "attendance",
      "leaveDays",
      "restOvertimeDays",
      "holidayOvertimeDays",
    ]);
    for (const row of $("yearAnalysisCards").querySelectorAll(
      "[data-year-metric]",
    )) {
      const key = row.dataset.yearMetric,
        value = report[key] ?? 0,
        day = dayMetrics.has(key),
        signed = ["average", "totalOvertime", "workOvertime"].includes(key);
      const element = row.querySelector(".year-report-value");
      element.classList.toggle("is-negative", signed && value < 0);
      numbers.set(element, value, {
        decimals: day && !["attendance", "leaveDays"].includes(key) ? 0 : 2,
        reserveSign: signed,
        retainIntegerWidth: true,
        motion,
        unit: day ? "d" : "h",
      });
    }
  }
  return {
    monthWorkdayNumber,
    adjacentDayCard: (date) => adjacentDayCard(date),
    renderCalendar,
    startBatchCalendarMotion,
    renderSchedulePreview,
    fadeAttendanceDeletion,
    renderAttendanceView,
    holdAttendanceFooter,
    renderYear,
    prepareNeighboringYears: (direction = 1) => prepareYears({ direction }),
    prepareYearEntry,
    renderYearNavigation(options) {
      cancelYearPreparation();
      updateSidebarYearMonth(true, getView().month);
      const updateDetails = renderYear(options);
      syncNoteTicker(true);
      return updateDetails;
    },
    dispose: () => {
      cancelYearEntry();
      unsubscribePreferences?.();
      batchCalendarMotion?.finish(false);
      stopImportContentMotion();
      disposeRenderer?.();
      window.clearTimeout(workEndTimer);
      stopNoteTicker();
      window.removeEventListener("pagehide", stopNoteTicker);
      document.removeEventListener("visibilitychange", refreshNoteTicker);
      document.removeEventListener(
        "worktime:yearviewchange",
        refreshNoteTicker,
      );
      yearSnapshots.clear();
      detailDrawing = null;
    },
  };
};
