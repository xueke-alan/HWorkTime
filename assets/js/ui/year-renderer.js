"use strict";

WorkTimeApp.ui.createYearRenderer = function ({
  core: C,
  element: $,
  getState,
  getRevision,
  getView,
  year: WorkYear,
  document,
  numbers,
  updateText,
  updateMonthTitle,
  updateFooter,
  updateFooterText,
  updateNotificationEmptyState,
  onRender,
}) {
  const yearSnapshots = new Map();
  let yearDrawing = null,
    yearDrawingMonth = null;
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
    onRender();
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
    hasSurface(view) {
      return (
        yearDrawing &&
        yearDrawing === cachedYear(view.viewYear, view.today) &&
        preparedEntry === yearDrawing &&
        renderedLegendMonths === yearDrawing.months &&
        yearDrawingMonth === view.month
      );
    },
    prepareYearEntry,
    scheduleYearEntry,
    prepareYears,
    renderYear,
    syncNoteTicker,
    cancelYearPreparation,
    leave() {
      stopNoteTicker();
      detailDrawing = null;
    },
    dispose() {
      cancelYearEntry();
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
