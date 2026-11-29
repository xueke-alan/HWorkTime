"use strict";
/** Stateless SVG and timeline markup; interaction and animation belong to the analysis view. */
WorkTimeApp.ui.createAnalysisGraphics = function ({
  escape: esc,
  t,
  number,
  date,
}) {
  function clock(minutes) {
    if (minutes === null) return "—";
    const rounded = Math.round(minutes),
      value = rounded % 1440;
    return (
      (rounded >= 1440 ? t("nextDay") + " " : "") +
      String(Math.floor(value / 60)).padStart(2, "0") +
      ":" +
      String(value % 60).padStart(2, "0")
    );
  }

  function scale(values, top, bottom, minimumSpan) {
    let low = Math.min(...values),
      high = Math.max(...values);
    const center = (low + high) / 2;
    if (high - low < minimumSpan) {
      low = center - minimumSpan / 2;
      high = center + minimumSpan / 2;
    }
    const step = 15;
    low = Math.max(0, Math.floor(low / step) * step);
    high = Math.min(1440, Math.ceil(high / step) * step);
    const ticks = [];
    for (let tick = low; tick <= high; tick += 15) ticks.push(tick);
    const labelStep =
      [30, 60, 120, 180, 240, 360, 720, 1440].find(
        (interval) => ((bottom - top) * interval) / (high - low) >= 22,
      ) || 1440;
    return {
      ticks,
      labelStep,
      y: (value) => top + ((value - low) / (high - low)) * (bottom - top),
    };
  }

  // Axis labels begin at the same 15px page inset as the metric cards.
  const chartInset = () => 56;

  function chartLayout(data, width) {
    const left = chartInset(data),
      count = data.calendarDays.length,
      firstWidth = (width - left) / 30,
      step = (width - left - firstWidth) / Math.max(1, count - 1),
      boundary = (index) =>
        index === 0
          ? left
          : index === count
            ? width
            : left + firstWidth + (index - 1) * step,
      columnWidth = (index) => boundary(index + 1) - boundary(index),
      center = (index) => boundary(index) + columnWidth(index) / 2;
    return { boundary, columnWidth, center };
  }

  function segmentsFor(data) {
    const segments = [];
    for (const day of data.chartDays) {
      const calendarIndex = data.calendarDays.findIndex(
        (date) => date.date === day.date,
      );
      if (calendarIndex < 0) continue;
      segments.push({
        day,
        date: day.date,
        from: day.start,
        to: Math.min(day.end, 1440),
        continuation: false,
        key: "range-" + day.date,
      });
      if (day.end > 1440 && data.calendarDays[calendarIndex + 1])
        segments.push({
          day,
          date: data.calendarDays[calendarIndex + 1].date,
          from: 0,
          to: day.end - 1440,
          continuation: true,
          key: "carry-" + day.date,
        });
    }
    for (const day of data.carryIn || [])
      if (data.calendarDays[0] && day.end > 1440)
        segments.push({
          day,
          date: data.calendarDays[0].date,
          from: 0,
          to: day.end - 1440,
          continuation: true,
          key: "carry-" + day.date,
        });
    return segments.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        Number(b.continuation) - Number(a.continuation),
    );
  }

  function chart(data, width, height) {
    const right = width,
      top = 18,
      bottom = height - 76,
      segments = segmentsFor(data),
      continuationEnd = Math.max(
        0,
        ...segments
          .filter((segment) => segment.continuation)
          .map((segment) => segment.to),
      ),
      mainTop = top + (continuationEnd ? 76 : 0),
      startHeight = (bottom - mainTop - 64) * 0.36,
      references = [
        data.referenceStart,
        data.referenceStart + 60,
        data.referenceEnd,
        data.referenceEnd + 180,
      ].map((value) => Math.min(1440, value)),
      // The main tracks retain their identities and compact clock ranges.
      lanes = [
        {
          key: "start",
          references: references.slice(0, 2),
          top: mainTop,
          bottom: mainTop + startHeight,
        },
        {
          key: "end",
          references: references.slice(2),
          top: mainTop + startHeight + 64,
          bottom,
        },
      ];
    for (const lane of lanes) {
      lane.scale = scale(
        [
          ...lane.references,
          ...data.chartDays.map((day) => Math.min(1440, day[lane.key])),
        ],
        lane.top,
        lane.bottom,
        lane.key === "start" ? 60 : 180,
      );
      // Midnight is a full reference line whenever the departure scale reaches
      // it, matching 00:00 in the continuation band.
      if (lane.key === "end" && lane.scale.ticks.includes(1440))
        lane.references.push(1440);
      lane.scale.ticks = [
        ...new Set([...lane.scale.ticks, ...lane.references]),
      ].sort((a, b) => a - b);
      lane.labels = new Set(lane.references);
      for (const tick of lane.scale.ticks)
        if (
          tick % lane.scale.labelStep === 0 &&
          [...lane.labels].every(
            (label) => Math.abs(lane.scale.y(label) - lane.scale.y(tick)) >= 22,
          )
        )
          lane.labels.add(tick);
    }
    const carryScale = continuationEnd
      ? {
          // The morning lane supplies the next visible time label. Keep the
          // continuation's exact end in its data point and accessible details.
          ticks: [0],
          y: (value) => top + (value / continuationEnd) * 60,
        }
      : null;
    if (carryScale)
      lanes.unshift({
        key: "carry",
        references: carryScale.ticks,
        labels: new Set(carryScale.ticks),
        top,
        bottom: top + 60,
        scale: carryScale,
      });
    const left = chartInset(data),
      layout = chartLayout(data, width),
      x = (date) =>
        layout.center(data.calendarDays.findIndex((day) => day.date === date)),
      y = (minutes, key, continuation) =>
        (continuation
          ? carryScale
          : lanes.find((lane) => lane.key === key).scale
        ).y(minutes);
    let svg =
      '<svg class="analysis-plot" viewBox="0 0 ' +
      width +
      " " +
      height +
      '" role="group" aria-label="' +
      esc(t("dailyDescription")) +
      '">';
    // Rest days share one background across all time lanes and their gaps.
    svg +=
      '<g class="analysis-rest-bands" data-key="rest-bands" aria-hidden="true">';
    for (const [index, day] of data.calendarDays.entries())
      if (!day.work)
        svg +=
          '<rect class="analysis-rest-band" data-key="rest-' +
          index +
          '" data-state="' +
          (day.holiday ? "holiday" : "rest") +
          '" aria-hidden="true" x="' +
          layout.boundary(index) +
          '" y="' +
          top +
          '" width="' +
          layout.columnWidth(index) +
          '" height="' +
          (bottom - top) +
          '"/>';
    svg += "</g>";
    for (const lane of lanes) {
      const y = lane.scale.y;
      svg +=
        '<g class="analysis-lane" data-lane="' +
        lane.key +
        '" role="group" aria-label="' +
        esc(t(lane.key === "carry" ? "midnightContinuation" : lane.key)) +
        '">';
      for (const tick of lane.scale.ticks)
        svg +=
          '<g class="analysis-grid' +
          (lane.references.includes(tick)
            ? " analysis-grid-reference"
            : lane.labels.has(tick)
              ? ""
              : " analysis-grid-minor") +
          '" data-minute="' +
          tick +
          '"><line x1="' +
          left +
          '" x2="' +
          right +
          '" y1="' +
          y(tick) +
          '" y2="' +
          y(tick) +
          '"/>' +
          (lane.labels.has(tick)
            ? '<text x="0" y="' +
              (y(tick) + 4) +
              '" text-anchor="start">' +
              esc(tick === 1440 ? "24:00" : clock(tick)) +
              "</text>"
            : "") +
          "</g>";
      if (lane.key === "carry") {
        // Center the break between midnight and the morning lane, in the same
        // label column as the clock times rather than beside the plot.
        const breakY = (lane.top + mainTop) / 2;
        svg +=
          '<path class="analysis-axis-break" data-key="carry-break" aria-hidden="true" d="M11 ' +
          (breakY + 3) +
          "l4 -6 M17 " +
          (breakY + 3) +
          'l4 -6"/>';
      }
      svg += "</g>";
    }
    const midnight = (cx, cy, key, anchor, visible = true) =>
      '<path data-key="' +
      key +
      '" class="' +
      (visible ? "analysis-point" : "analysis-point-alternate") +
      ' analysis-midnight"' +
      (anchor ? ' data-lane="' + anchor + '"' : "") +
      ' opacity="' +
      (visible ? 1 : 0) +
      '" d="M' +
      (cx - 5) +
      " " +
      (cy + 3) +
      "l4 -6 M" +
      (cx + 1) +
      " " +
      (cy + 3) +
      'l4 -6"/>';
    for (const segment of segments) {
      const day = segment.day,
        cx = x(segment.date),
        startY = y(segment.from, "start", segment.continuation),
        endY = y(segment.to, "end", segment.continuation),
        cut = !segment.continuation && day.end > 1440,
        late = day.end > 1260,
        label =
          date(day.date) +
          " · " +
          t("start") +
          " " +
          clock(day.start) +
          " · " +
          t("end") +
          " " +
          clock(day.end) +
          " · " +
          t("overtime") +
          " " +
          WorkTimeApp.i18n.duration(day.overtime) +
          (!day.work
            ? " · " + t(day.holiday ? "holidayOvertime" : "restOvertime")
            : "") +
          (day.manual ? " · " + t("manualRecord") : "");
      svg +=
        '<g class="analysis-range' +
        (segment.continuation ? " is-continuation" : "") +
        (day.manual ? " is-manual" : "") +
        (day.date > data.asOf ? " is-future" : "") +
        (!day.work ? " is-rest-overtime" : "") +
        '" data-key="' +
        segment.key +
        '" tabindex="0" role="img" data-date="' +
        day.date +
        '" data-segment-date="' +
        segment.date +
        '" aria-label="' +
        esc(
          label +
            (segment.continuation ? " · " + t("midnightContinuation") : ""),
        ) +
        '">' +
        '<rect class="analysis-hit" x="' +
        (cx - 6) +
        '" y="' +
        (startY - 6) +
        '" width="12" height="' +
        (endY - startY + 12) +
        '"/>' +
        '<line class="analysis-connector" x1="' +
        cx +
        '" x2="' +
        cx +
        '" y1="' +
        startY +
        '" y2="' +
        endY +
        '"/>' +
        '<circle class="analysis-halo" cx="' +
        cx +
        '" cy="' +
        startY +
        '" r="10"/>' +
        '<circle class="analysis-halo' +
        (late ? " is-late" : "") +
        '" cx="' +
        cx +
        '" cy="' +
        endY +
        '" r="10"/>';
      if (segment.continuation)
        svg += midnight(cx, startY, "start-midnight", "start");
      else
        svg +=
          '<circle class="analysis-point" data-lane="start" cx="' +
          cx +
          '" cy="' +
          startY +
          '" r="5.5"/>';
      svg +=
        '<circle data-key="end-circle" class="' +
        (!late && !cut ? "analysis-point" : "analysis-point-alternate") +
        '" ' +
        (!late && !cut ? 'data-lane="end" ' : "") +
        'opacity="' +
        (!late && !cut ? 1 : 0) +
        '" cx="' +
        cx +
        '" cy="' +
        endY +
        '" r="5.5"/>' +
        '<path data-key="end-diamond" class="' +
        (late && !cut
          ? "analysis-point is-late"
          : "analysis-point-alternate is-late") +
        '" ' +
        (late && !cut ? 'data-lane="end" ' : "") +
        'opacity="' +
        (late && !cut ? 1 : 0) +
        '" d="M' +
        cx +
        " " +
        (endY - 6.5) +
        'l6.5 6.5 -6.5 6.5 -6.5 -6.5Z"/>' +
        midnight(cx, endY, "end-midnight", cut ? "end" : "", cut) +
        "</g>";
    }
    return svg + dateAxis(data, layout, height) + "</svg>";
  }

  function dateAxis(data, layout, height) {
    const records = new Map(data.days.map((day) => [day.date, day])),
      longest = new Set(data.longest.dates),
      axisTop = height - 64,
      longestStart = data.longest.start
        ? Number(data.longest.start.slice(8)) - 1
        : 0,
      bandStart = layout.boundary(longestStart),
      bandEnd = layout.boundary(longestStart + data.longest.count),
      trackLeft = layout.boundary(0),
      trackWidth = layout.boundary(data.calendarDays.length) - trackLeft;
    let markup =
      '<svg data-key="streak-track" class="analysis-streak-track" aria-hidden="true" x="' +
      trackLeft +
      '" y="0" width="' +
      trackWidth +
      '" height="' +
      height +
      '" viewBox="' +
      trackLeft +
      " 0 " +
      trackWidth +
      " " +
      height +
      '" overflow="hidden"><rect class="analysis-longest-band" data-key="longest-band" aria-hidden="true" x="' +
      bandStart +
      '" y="' +
      axisTop +
      '" width="' +
      (bandEnd - bandStart) +
      '" height="56"/><line class="analysis-longest-underline" data-key="longest-underline" aria-hidden="true" x1="' +
      bandStart +
      '" x2="' +
      bandEnd +
      '" y1="' +
      (height - 8) +
      '" y2="' +
      (height - 8) +
      '" opacity="' +
      (data.longest.count ? 1 : 0) +
      '"/></svg>';
    for (const [index, day] of data.calendarDays.entries()) {
      const record = records.get(day.date),
        status =
          day.date > data.asOf
            ? "future"
            : !record
              ? "missing"
              : record.overtime > 0
                ? day.work
                  ? "workedOvertime"
                  : "restOvertime"
                : "recorded",
        label =
          date(day.date) +
          " · " +
          t(
            status === "restOvertime" && record?.holiday
              ? "holidayOvertime"
              : status,
          ) +
          (longest.has(day.date) ? " · " + t("longest") : ""),
        columnWidth = layout.columnWidth(index),
        cx = columnWidth / 2,
        markerWidth = Math.max(4, columnWidth - 10);
      markup +=
        '<text data-key="date-' +
        index +
        '" class="analysis-date' +
        (day.date > data.asOf ? " is-future" : "") +
        (day.date === data.asOf ? " is-today" : "") +
        '" data-workday="' +
        day.work +
        '" x="' +
        layout.center(index) +
        '" y="' +
        (axisTop + 20) +
        '" text-anchor="middle" aria-hidden="true">' +
        esc(number(index + 1)) +
        "</text>" +
        '<svg class="analysis-day' +
        (longest.has(day.date) ? " is-longest" : "") +
        '" x="' +
        layout.boundary(index) +
        '" y="' +
        axisTop +
        '" width="' +
        columnWidth +
        '" height="56" overflow="visible" data-date="' +
        day.date +
        '" data-state="' +
        status +
        '" data-workday="' +
        day.work +
        '" tabindex="0" role="img" aria-label="' +
        esc(label) +
        '"><rect class="analysis-axis-hit" x="1" y="1" width="' +
        Math.max(0, columnWidth - 2) +
        '" height="54" rx="3"/><g class="analysis-marker" aria-hidden="true">' +
        ["workedOvertime", "restOvertime", "recorded", "missing", "future"]
          .map((shape) => {
            const attributes =
              ' class="analysis-marker-shape" data-key="' +
              shape +
              '" data-state="' +
              shape +
              '" data-active="' +
              (shape === status) +
              '"';
            if (shape === "missing")
              return (
                "<circle" + attributes + ' cx="' + cx + '" cy="38" r="3.5"/>'
              );
            if (shape === "future")
              return (
                "<line" +
                attributes +
                ' x1="' +
                (cx - markerWidth / 2) +
                '" x2="' +
                (cx + markerWidth / 2) +
                '" y1="38" y2="38"/>'
              );
            return (
              "<rect" +
              attributes +
              ' x="' +
              (cx - markerWidth / 2) +
              '" y="33.5" width="' +
              markerWidth +
              '" height="9" rx="2"/>'
            );
          })
          .join("") +
        "</g></svg>";
    }
    return markup;
  }

  function chartLegend(data) {
    const segments = segmentsFor(data);
    return [
      ["observed", "analysis-legend-dot", "observed"],
      [
        "manual",
        "analysis-legend-dot analysis-legend-manual",
        "legend.manualRecord",
        "manualRecord",
      ],
      [
        "rest",
        "analysis-legend-rest-overtime",
        "legend.restOvertime",
        "restOvertime",
      ],
      ["late", "analysis-legend-late", "lateMark"],
      ["midnight", "analysis-legend-midnight", "midnightContinuation"],
    ]
      .map(([key, className, label, hint]) => {
        const conditional = key === "late" || key === "midnight",
          active =
            key === "late"
              ? segments.some(({ day }) => day.end > 1260)
              : segments.some(
                  ({ day, continuation }) => continuation || day.end > 1440,
                );
        return (
          '<span data-key="' +
          key +
          '"' +
          (conditional
            ? ' class="analysis-legend-conditional" data-active="' +
              active +
              '"' +
              (active ? "" : ' aria-hidden="true"')
            : "") +
          (hint ? ' data-hint-text="' + esc(t(hint)) + '"' : "") +
          ">" +
          (key === "midnight"
            ? '<svg class="' +
              className +
              '" viewBox="0 0 16 12" aria-hidden="true"><path d="M3 9l4-6M9 9l4-6"/></svg>'
            : '<i class="' + className + '" aria-hidden="true"></i>') +
          '<span class="analysis-legend-label">' +
          esc(t(label)) +
          "</span></span>"
        );
      })
      .join("");
  }

  function timelineLegend(data) {
    return [
      "workedOvertime",
      "restOvertime",
      "streak",
      "recorded",
      "missing",
      "future",
    ]
      .filter(
        (status) =>
          status !== "future" ||
          data.calendarDays.some((day) => day.date > data.asOf),
      )
      .map(
        (status) =>
          '<span data-key="' +
          status +
          '" data-state="' +
          status +
          '" data-hint-text="' +
          esc(t(status)) +
          '"><i aria-hidden="true"></i>' +
          '<span class="analysis-legend-label">' +
          esc(t("legend." + status)) +
          "</span></span>",
      )
      .join("");
  }
  return { clock, chart, chartInset, chartLayout, chartLegend, timelineLegend };
};
