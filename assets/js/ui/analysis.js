"use strict";
/** A shared date axis links two independent clock-time scales. */
WorkTimeApp.ui.createAnalysis = function ({
  element: $,
  escape: esc,
  getState,
  getView,
  window,
}) {
  const t = (key, values) => WorkTimeApp.i18n.t("analysis." + key, values),
    events = WorkTimeApp.ui.createEventScope(),
    plot = $("analysisPlot");
  let currentData = null,
    lastSize = "",
    selectedDate = null,
    selectedSegment = null,
    pinnedDate = null,
    linkedDate = null,
    hoverTimer = 0,
    hoveredDate = null,
    hoveredSegment = null,
    sidebarSignature = "";
  const hoverDelay = 160;
  const number = (value) => WorkTimeApp.i18n.number(value);
  const date = (value) =>
    WorkTimeApp.i18n.date(value, {
      year: undefined,
      month: "numeric",
      day: "numeric",
    });
  const { clock, chart, chartLayout, chartLegend, timelineLegend } =
    WorkTimeApp.ui.createAnalysisGraphics({
      escape: esc,
      t,
      number,
      date,
    });
  let wasVisible = false,
    lastLanguage = "",
    lastSignature = "";
  const renderer = WorkTimeApp.ui.createAnalysisRenderer({
    element: $,
    window,
    onFrame: positionTooltip,
  });
  const {
    feedback,
    stopFeedback,
    stopMotion,
    runMotion,
    syncMarkup,
    canAnimate,
    preference: motionPreference,
  } = renderer;
  function metric(label, value, context, dates = [], display = null) {
    if (value === "—") value = "-";
    const nextDay = t("nextDay") + " ",
      extended = value.startsWith(nextDay);
    const ratio = value.split(" / "),
      empty = value === "-";
    const valueMarkup =
      label === "overtimeDays"
        ? '<span class="analysis-metric-ratio" data-key="ratio" role="img" aria-label="' +
          esc(value) +
          '">' +
          '<span class="analysis-metric-value" data-key="numerator" aria-hidden="true">' +
          esc(ratio[0]) +
          "</span>" +
          '<svg class="analysis-ratio-divider" viewBox="0 0 12 24" aria-hidden="true" focusable="false"' +
          (empty ? " hidden" : "") +
          '><path d="M9 4 3 20" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>' +
          '<span class="analysis-metric-value" data-key="denominator" aria-hidden="true"' +
          (empty ? " hidden" : "") +
          ">" +
          esc(ratio[1] || "-") +
          "</span></span>"
        : '<span class="analysis-metric-value" data-key="value">' +
          esc(extended ? value.slice(nextDay.length) : value) +
          "</span>";
    return {
      key: label,
      label: display?.label ?? t("compact." + label),
      title: display?.title ?? t(label),
      context,
      numeric:
        valueMarkup +
        '<sup class="analysis-metric-next analysis-next-day" data-key="day-offset"' +
        (extended ? ' aria-label="' + esc(t("nextDay")) + '"' : "") +
        ">" +
        (extended ? "+1" : "") +
        "</sup>",
      dates: dates.map(date),
      remainingDateCount: number(Math.max(0, dates.length - 2)),
    };
  }
  function cancelHover() {
    if (hoverTimer) window.clearTimeout(hoverTimer);
    hoverTimer = 0;
    hoveredDate = null;
    hoveredSegment = null;
  }
  function positionTooltip() {
    const point = plot.querySelector(
      ".analysis-range.is-selected" +
        (selectedSegment
          ? '[data-segment-date="' + selectedSegment + '"]'
          : "") +
        ' [data-lane="start"]',
    );
    if (!selectedDate || !point) return;
    const chartBox = $("analysisChart").getBoundingClientRect(),
      pointBox = point.getBoundingClientRect();
    WorkTimeApp.ui.positionAnalysisHover(
      pointBox.left + pointBox.width / 2 - chartBox.left,
      pointBox.top - chartBox.top - 4,
    );
  }
  function selectDate(value, segmentDate = null) {
    const day =
      currentData &&
      [...currentData.chartDays, ...(currentData.carryIn || [])].find(
        (item) => item.date === (value || linkedDate),
      );
    const next = day?.date || null;
    const segment = next ? segmentDate : null;
    if (next === selectedDate && segment === selectedSegment) return;
    selectedDate = next;
    selectedSegment = segment;
    renderSidebar(next);
    for (const group of plot.querySelectorAll(".analysis-range"))
      group.classList.toggle("is-selected", group.dataset.date === next);
    positionTooltip();
    WorkTimeApp.ui.renderAnalysisHover(
      day
        ? {
            date: date(day.date),
            weekday: WorkTimeApp.i18n.weekday(day.date),
            rows: [
              {
                key: "start",
                label: t("start"),
                value: clock(day.start),
                tags: day.manualStart
                  ? [{ key: "manual", label: t("manualTag") }]
                  : [],
              },
              {
                key: "end",
                label: t("end"),
                value: clock(day.end % 1440),
                next: day.end >= 1440,
                tags: day.manualEnd
                  ? [{ key: "manual", label: t("manualTag") }]
                  : [],
              },
              {
                key: "overtime",
                label: t("overtime"),
                value: WorkTimeApp.i18n.duration(day.overtime),
                tags: !day.work
                  ? [
                      {
                        key: "overtimeKind",
                        label: t(
                          day.holiday ? "holidayOvertime" : "restOvertime",
                        ),
                      },
                    ]
                  : [],
              },
            ],
          }
        : null,
    );
  }
  function suggestedDays() {
    return currentData
      ? WorkTimeApp.domain.statistics.selectAnalysisFocusDays(currentData.days)
      : [];
  }
  function focusReason(day) {
    if (day.date > currentData.asOf) return t("focusReasonPlanned");
    if (!day.work)
      return day.consecutiveDays > 0
        ? t("focusReasonConsecutive", { days: number(day.consecutiveDays) })
        : t("focusReasonRest");
    const overtime = WorkTimeApp.i18n.duration(Math.max(0, day.overtime));
    if (day.end >= 1440) return t("focusReasonOvernight", { value: overtime });
    if (currentData.days.length === 1) return t("focusReasonOnly");
    const suggestion = suggestedDays().find((item) => item.date === day.date);
    if (suggestion?.reason === "overtime")
      return t("focusReasonOvertime", { value: overtime });
    if (suggestion?.reason === "routine")
      return t(
        suggestion.routineClock === "start"
          ? "focusReasonRoutineStart"
          : suggestion.routineClock === "end"
            ? "focusReasonRoutineEnd"
            : "focusReasonRoutine",
      );
    return t("focusReasonWorkload", {
      overtime,
      hours: WorkTimeApp.i18n.duration(day.minutes),
    });
  }
  function pinDate(value) {
    if (!currentData?.chartDays.some((day) => day.date === value)) return;
    pinnedDate = value;
    renderSidebar(value);
  }
  const minuteLabel = (value) => number(Math.round(value)) + " min";
  function renderSidebar(previewDate = null) {
    if (!currentData) return;
    const metrics = currentData.workdayMetrics,
      days = currentData.days,
      focus =
        currentData.chartDays.find((day) => day.date === previewDate) ||
        currentData.chartDays.find((day) => day.date === pinnedDate),
      signature = JSON.stringify([
        lastSignature,
        WorkTimeApp.i18n.language,
        focus?.date,
        pinnedDate,
      ]);
    if (signature === sidebarSignature) return;
    sidebarSignature = signature;
    const month = WorkTimeApp.i18n.date(currentData.first, {
      year: "numeric",
      month: WorkTimeApp.i18n.language === "en" ? "short" : "long",
      day: undefined,
    });
    const span = (value) =>
      value < 60 ? minuteLabel(value) : WorkTimeApp.i18n.duration(value);
    const observation =
      metrics.count > 1
        ? t("sidebarSpread", {
            start: span(metrics.latestStart.minutes - metrics.earliest.minutes),
            end: span(metrics.latest.minutes - metrics.earliestEnd.minutes),
          })
        : t(metrics.count ? "sidebarOneRecord" : "sidebarNoWorkdays");
    const late = metrics.days.filter((day) => day.end > 1200);
    const buckets = [0, 0, 0];
    for (const day of late)
      buckets[Math.min(2, Math.floor((Number(day.date.slice(8)) - 1) / 10))]++;
    const concentrated =
      late.length >= 2 && Math.max(...buckets) / late.length >= 0.6;
    const context = metrics.count
      ? concentrated
        ? t("sidebarLateCluster", {
            period: t("sidebarPeriod" + buckets.indexOf(Math.max(...buckets))),
          })
        : ""
      : t("sidebarRecordsHint");
    let detail = null;
    if (focus) {
      const future = focus.date > currentData.asOf;
      const difference =
        metrics.averageEnd === null || future
          ? null
          : Math.round(focus.end - metrics.averageEnd);
      const delta =
        difference === null
          ? "—"
          : difference === 0
            ? t("unchanged")
            : (difference > 0 ? "+" : "−") +
              (Math.abs(difference) > 999
                ? WorkTimeApp.i18n.duration(Math.abs(difference))
                : minuteLabel(Math.abs(difference)));
      detail = {
        title: date(focus.date) + " · " + WorkTimeApp.i18n.weekday(focus.date),
        kind: t(
          focus.work
            ? "sidebarWorkday"
            : focus.holiday
              ? "holidayOvertime"
              : "restOvertime",
        ),
        reason: focusReason(focus),
        times: [focus.start, focus.end].map((minutes) => ({
          next: minutes >= 1440,
          clock: clock(minutes >= 1440 ? minutes % 1440 : minutes),
        })),
        rows: [
          {
            label: t("sidebarEffective"),
            value: WorkTimeApp.i18n.duration(focus.minutes),
          },
          { label: t("sidebarDepartureDelta"), value: delta },
        ],
        source: future
          ? t("sidebarPlanned") + " · " + t("sidebarExcluded")
          : "",
      };
    }
    WorkTimeApp.ui.renderAnalysisSidebar({
      month,
      observation,
      observationMetrics:
        metrics.count > 1
          ? [
              {
                label: t("sidebarArrivalSpread"),
                value: span(
                  metrics.latestStart.minutes - metrics.earliest.minutes,
                ),
              },
              {
                label: t("sidebarDepartureSpread"),
                value: span(
                  metrics.latest.minutes - metrics.earliestEnd.minutes,
                ),
              },
            ]
          : [],
      context,
      live: previewDate && previewDate !== pinnedDate ? "off" : "polite",
      choices: suggestedDays().map((day) => ({
        date: day.date,
        label: date(day.date),
      })),
      pinned: pinnedDate,
      focus: detail,
      scope: [
        {
          label: t("sidebarValidDays"),
          value: number(days.length) + " d",
        },
        {
          label: t("sidebarWorkday") + " / " + t("sidebarRestDays"),
          value:
            number(metrics.count) +
            " / " +
            number(days.filter((day) => !day.work).length) +
            " d",
        },
      ],
    });
  }
  events.listen($("analysisFocusDates"), "click", (event) => {
    const button = event.target.closest("[data-analysis-focus]");
    if (button) {
      cancelHover();
      linkedDate = button.dataset.analysisFocus;
      pinDate(linkedDate);
      selectDate(linkedDate);
    }
  });
  events.listen($("analysisFocusDates"), "keydown", (event) => {
    if (event.key === "Escape") {
      cancelHover();
      linkedDate = null;
      selectDate(null);
    }
  });
  // Event delegation survives resizing and language changes without new listeners.
  const groupFrom = (target) => {
    const group = target?.closest?.(".analysis-range, .analysis-day");
    return group?.hasAttribute("data-exiting") ? null : group;
  };
  const hoverGroupFrom = (target) => {
    const hit = target?.closest?.(".analysis-hit");
    return hit ? groupFrom(hit) : null;
  };
  function leaveHover() {
    cancelHover();
    const group = groupFrom(window.document.activeElement);
    selectDate(group?.dataset.date, group?.dataset.segmentDate);
  }
  events.listen(
    $("analysisMetrics"),
    "toggle",
    (event) => {
      if (event.target.matches("details")) {
        const popup = event.target.querySelector("p");
        if (popup) feedback(popup, event.target.open);
      }
    },
    true,
  );
  events.listen(plot, "scroll", () => {
    leaveHover();
    positionTooltip();
  });
  events.listen(plot, "pointerover", (event) => {
    if (event.pointerType === "touch") return;
    const group = hoverGroupFrom(event.target);
    if (!group) return;
    // Pointer inspection takes over any popup opened by the sidebar selector.
    linkedDate = null;
    groupFrom(window.document.activeElement)?.blur();
    const date = group.dataset.date,
      segment = group.dataset.segmentDate;
    if (hoveredDate === date && hoveredSegment === segment) return;
    cancelHover();
    hoveredDate = date;
    hoveredSegment = segment;
    if (selectedDate === date) {
      selectDate(date, segment);
      return;
    }
    selectDate(null);
    hoverTimer = window.setTimeout(() => {
      hoverTimer = 0;
      if (
        hoveredDate === date &&
        hoveredSegment === segment &&
        getView().analysisMode &&
        !window.document.hidden
      )
        selectDate(date, segment);
    }, hoverDelay);
  });
  events.listen(plot, "pointerout", (event) => {
    const group = hoverGroupFrom(event.target),
      next = hoverGroupFrom(event.relatedTarget);
    if (
      group &&
      (next?.dataset.date !== group.dataset.date ||
        next?.dataset.segmentDate !== group.dataset.segmentDate)
    )
      leaveHover();
  });
  events.listen(plot, "pointerleave", leaveHover);
  events.listen(plot, "focusin", (event) => {
    cancelHover();
    linkedDate = null;
    const group = groupFrom(event.target);
    selectDate(group?.dataset.date, group?.dataset.segmentDate);
  });
  events.listen(plot, "focusout", (event) => {
    cancelHover();
    if (!plot.contains(event.relatedTarget)) selectDate(null);
  });
  events.listen(plot, "pointerdown", (event) => {
    const group = groupFrom(event.target);
    if (!group) return;
    cancelHover();
    // Pointer clicks must not create a focus selection that survives hover.
    event.preventDefault();
    linkedDate = null;
    groupFrom(window.document.activeElement)?.blur();
    pinDate(group.dataset.date);
    selectDate(
      event.pointerType === "touch" ? null : group.dataset.date,
      group.dataset.segmentDate,
    );
  });
  events.listen(plot, "keydown", (event) => {
    const group = groupFrom(event.target);
    if (!group) return;
    cancelHover();
    const groups = [
        ...plot.querySelectorAll(
          group.matches(".analysis-day")
            ? ".analysis-day:not([data-exiting])"
            : ".analysis-range:not([data-exiting])",
        ),
      ],
      index = groups.indexOf(group);
    const next = {
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(groups.length - 1, index + 1),
      Home: 0,
      End: groups.length - 1,
    }[event.key];
    if (event.key === "Enter") {
      event.preventDefault();
      pinDate(group.dataset.date);
    }
    if (next !== undefined) {
      event.preventDefault();
      groups[next].focus();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      linkedDate = null;
      selectDate(null);
      $("analysisChart").focus({ preventScroll: true });
    }
  });

  function drawChart() {
    if (!currentData || !getView().analysisMode) return;
    const desktop = window.matchMedia("(min-width: 1151px)").matches,
      bounds = plot.getBoundingClientRect(),
      width = desktop
        ? Math.round(bounds.width)
        : Math.max(760, Math.round(bounds.width)),
      height = desktop ? Math.round(bounds.height) : 420,
      size = width + ":" + height;
    if (width < 1 || height < 1 || size === lastSize) return;
    cancelHover();
    const focusedGroup = groupFrom(window.document.activeElement),
      focused = focusedGroup?.dataset.date,
      focusedSegment = focusedGroup?.dataset.segmentDate,
      focusKind = focusedGroup?.matches(".analysis-day")
        ? ".analysis-day"
        : ".analysis-range";
    lastSize = size;
    $("analysisDetails").style.setProperty(
      "--analysis-legend-inset",
      chartLayout(currentData, width).center(0) + "px",
    );
    syncMarkup(plot, chart(currentData, width, height));
    const previous = selectedDate,
      previousSegment = selectedSegment;
    selectedDate = null;
    selectDate(previous, previousSegment);
    if (focused) {
      const nextFocus = plot.querySelector(
        focusKind +
          '[data-date="' +
          focused +
          '"]' +
          (focusedSegment
            ? '[data-segment-date="' + focusedSegment + '"]'
            : "") +
          ":not([data-exiting])",
      );
      (nextFocus || $("analysisChart")).focus({ preventScroll: true });
    }
  }
  const resize = new window.ResizeObserver(() => {
    const bounds = plot.getBoundingClientRect();
    const size = window.matchMedia("(min-width: 1151px)").matches
      ? Math.round(bounds.width) + ":" + Math.round(bounds.height)
      : Math.max(760, Math.round(bounds.width)) + ":420";
    if (size === lastSize) return;
    stopMotion();
    renderer.animated = false;
    drawChart();
  });
  resize.observe(plot);

  function render() {
    const view = getView(),
      state = getState(),
      schedule = WorkTimeApp.domain.schedule.scheduleForDate(
        state,
        view.selected,
      ),
      data = {
        ...WorkTimeApp.domain.statistics.monthlyAnalysis(
          state,
          view.month,
          view.today,
          true,
        ),
        referenceStart: WorkTimeApp.domain.time.timeMin(schedule.workStart),
        referenceEnd: WorkTimeApp.domain.time.timeMin(schedule.workEnd),
        workdayMetrics: WorkTimeApp.domain.statistics.monthlyAnalysis(
          state,
          view.month,
          view.today,
          true,
          { workdaysOnly: true },
        ),
        comparison: WorkTimeApp.domain.statistics.monthlyAnalysisComparison(
          state,
          view.month,
          view.today,
          true,
        ),
      };
    const language = WorkTimeApp.i18n.language,
      signature = JSON.stringify(data),
      changed = signature !== lastSignature,
      entering = view.analysisMode && !wasVisible,
      sameMonth = currentData?.first === data.first,
      focusedGroup = window.document.activeElement?.closest?.(
        ".analysis-range, .analysis-day",
      ),
      focused = focusedGroup?.dataset.date,
      focusedSegment = focusedGroup?.dataset.segmentDate,
      focusKind = window.document.activeElement?.closest?.(".analysis-range")
        ? ".analysis-range"
        : ".analysis-day",
      previousSelection = selectedDate,
      previousSegment = selectedSegment;
    if (
      !changed &&
      lastLanguage === language &&
      wasVisible &&
      view.analysisMode
    )
      return;
    cancelHover();
    stopMotion(false);
    renderer.animated = Boolean(
      wasVisible &&
      lastLanguage === language &&
      changed &&
      canAnimate() &&
      !WorkTimeApp.i18n.changing,
    );
    wasVisible = view.analysisMode;
    lastLanguage = language;
    lastSignature = signature;
    const metrics = data.workdayMetrics,
      earliest = metrics.earliest,
      latest = metrics.latest,
      range = metrics.longest.count
        ? date(metrics.longest.start) + " – " + date(metrics.longest.end)
        : "—";
    const extremeMetric = (label, extreme) =>
      metric(
        label,
        extreme ? clock(extreme.minutes) : "—",
        extreme ? date(extreme.dates[0]) : "—",
        extreme?.dates,
      );
    const duration = (minutes) => WorkTimeApp.i18n.duration(minutes);
    const percent = (count) =>
      metrics.count
        ? WorkTimeApp.i18n.number(count / metrics.count, {
            style: "percent",
            maximumFractionDigits: 0,
          })
        : "—";
    const group = (key, items, description = "") => ({
      key,
      items,
      title: t("group" + key),
      description,
    });
    const change = (value, unit, positive, negative) => {
      if (value === null) return "—";
      const rounded =
        unit === "minutes" ? Math.round(value) : Math.round(value * 100) / 100;
      if (!rounded) return t("unchanged");
      return t(rounded > 0 ? positive : negative, {
        value:
          unit === "hours"
            ? duration(Math.abs(rounded))
            : WorkTimeApp.i18n.number(Math.abs(rounded), {
                maximumFractionDigits: 2,
              }),
      });
    };
    const comparison = data.comparison;
    const period = (start, end, count) =>
      t("comparisonPeriod", {
        start: WorkTimeApp.i18n.date(start, {
          year: "numeric",
          month: "numeric",
          day: "numeric",
        }),
        end: WorkTimeApp.i18n.date(end, {
          year: "numeric",
          month: "numeric",
          day: "numeric",
        }),
        count: number(count),
      });
    const restDays = data.days.filter((day) => !day.work);
    const maximum = metrics.maximumOvertime;
    const scheduledEnds = [
      ...new Set(
        metrics.calendarDays
          .filter((day) => day.work)
          .map((day) => day.workEnd),
      ),
    ];
    const scheduledEnd = scheduledEnds.length === 1 ? scheduledEnds[0] : null;
    const scheduledLabel =
      scheduledEnd !== null && scheduledEnd < 1230
        ? clock(scheduledEnd)
        : t("scheduledDeparture");
    const groups = [
      group("Arrival", [
        extremeMetric("earliest", earliest),
        extremeMetric("latestStart", metrics.latestStart),
        metric("averageStart", clock(metrics.averageStart), ""),
      ]),
      group("Departure", [
        extremeMetric("earliestEnd", metrics.earliestEnd),
        extremeMetric("latest", latest),
        metric("averageEnd", clock(metrics.averageEnd), ""),
      ]),
      group(
        "Late",
        metrics.departureDistribution.map(({ key, start, end, count }) => {
          const values = {
            start: start === null ? scheduledLabel : clock(start),
            end: end === null ? "" : clock(end),
          };
          return metric(
            key,
            metrics.count ? number(count) : "—",
            percent(count),
            [],
            {
              label: t(
                end === null ? "departureAfter" : "departureRange",
                values,
              ),
              title: t(
                end === null ? "departureAfterHint" : "departureRangeHint",
                values,
              ),
            },
          );
        }),
      ),
      group("Overtime", [
        metric(
          "overtimeDays",
          metrics.count
            ? number(metrics.overtimeDays) + " / " + number(metrics.count)
            : "—",
          percent(metrics.overtimeDays),
        ),
        metric(
          "longest",
          metrics.count ? number(metrics.longest.count) : "—",
          range,
        ),
        metric(
          "totalOvertime",
          duration(metrics.count ? metrics.overtimeMinutes : null),
          "",
        ),
        metric("averageOvertime", duration(metrics.averageOvertime), ""),
        metric(
          "maximumOvertime",
          duration(maximum?.minutes),
          maximum?.minutes > 0 ? date(maximum.dates[0]) : "",
          maximum?.minutes > 0 ? maximum.dates : [],
        ),
        metric(
          "restOvertimeTotal",
          duration(
            restDays.length
              ? restDays.reduce((sum, day) => sum + day.overtime, 0)
              : null,
          ),
          "",
        ),
      ]),
      group(
        "Comparison",
        [
          metric(
            "endChange",
            change(comparison.averageEndChange, "minutes", "later", "earlier"),
            "",
          ),
          metric(
            "dailyOvertimeChange",
            change(
              comparison.dailyOvertimeChange,
              "hours",
              "moreHours",
              "fewerHours",
            ),
            "",
          ),
          metric(
            "ratioChange",
            change(
              comparison.overtimeRatioChange,
              "points",
              "morePoints",
              "fewerPoints",
            ),
            "",
          ),
          metric(
            "lateRatioChange",
            change(
              comparison.lateRatioChange,
              "points",
              "morePoints",
              "fewerPoints",
            ),
            "",
          ),
          metric(
            "totalChange",
            change(
              comparison.overtimeMinutesChange,
              "hours",
              "moreHours",
              "fewerHours",
            ),
            "",
          ),
        ],
        period(
          comparison.currentStart,
          comparison.currentEnd,
          comparison.currentCount,
        ) +
          "\n" +
          period(
            comparison.previousStart,
            comparison.previousEnd,
            comparison.previousCount,
          ),
      ),
    ];
    WorkTimeApp.ui.renderAnalysisMetrics(groups, syncMarkup);
    $("analysisDetails").hidden = false;
    currentData = data;
    if (
      entering ||
      !sameMonth ||
      !data.chartDays.some((day) => day.date === linkedDate)
    )
      linkedDate = null;
    if (
      entering ||
      !sameMonth ||
      !data.chartDays.some((day) => day.date === pinnedDate)
    )
      pinnedDate = suggestedDays()[0]?.date || null;
    sidebarSignature = "";
    renderSidebar();
    lastSize = "";
    selectedDate = null;
    WorkTimeApp.ui.renderAnalysisHover(null);
    syncMarkup($("analysisChartLegend"), chartLegend(data), 220);
    syncMarkup($("analysisTimelineLegend"), timelineLegend(data), 220);
    // Entry selects a sidebar date without restoring a chart focus or popup.
    if (entering) groupFrom(window.document.activeElement)?.blur();
    drawChart();
    if (!entering && sameMonth && view.analysisMode) {
      selectedDate = null;
      selectDate(previousSelection, previousSegment);
    }
    if (focused && !entering) {
      const retained = $("analysisPage").querySelector(
        focusKind +
          '[data-date="' +
          focused +
          '"]' +
          (focusedSegment
            ? '[data-segment-date="' + focusedSegment + '"]'
            : "") +
          ":not([data-exiting])",
      );
      (retained || $("analysisChart")).focus({ preventScroll: true });
    }
    WorkTimeApp.ui.afterAnalysisRender(() => {
      if (currentData === data && wasVisible) runMotion();
    });
  }
  const unlistenMotion = WorkTimeApp.ui.animationCompat.listen(
    motionPreference,
    () => {
      if (motionPreference.matches) {
        stopMotion();
        stopFeedback();
      }
    },
  );
  events.listen(window.document, "visibilitychange", () => {
    if (window.document.hidden) {
      cancelHover();
      stopMotion();
      stopFeedback();
    }
  });
  const visibility = new window.MutationObserver(() => {
    if ($("analysisPage").hidden) {
      cancelHover();
      selectedDate = null;
      selectedSegment = null;
      WorkTimeApp.ui.renderAnalysisHover(null);
      stopMotion();
      stopFeedback();
      wasVisible = false;
    }
  });
  visibility.observe($("analysisPage"), {
    attributes: true,
    attributeFilter: ["hidden"],
  });
  return {
    render,
    dispose() {
      cancelHover();
      WorkTimeApp.ui.renderAnalysisHover(null);
      stopMotion();
      stopFeedback();
      visibility.disconnect();
      unlistenMotion();
      resize.disconnect();
      events.dispose();
      currentData = null;
    },
  };
};
