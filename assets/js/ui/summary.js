"use strict";

/** Create an isolated summary view; state/view getters remain live after restore and navigation. */
WorkTimeApp.ui.createSummary = function (options) {
  const {
    core: C,
    element: $,
    getState,
    getView,
    getRange: monthBounds,
    isStorageFailed,
    numbers,
  } = options;
  const bounds = monthBounds;
  const view = WorkTimeApp.ui.workspaceViews.mountSummary($("cards"));
  let painted;
  function attendanceParts(value, standardMinutes) {
    let days = Math.floor(value),
      hours = Math.round(((value - days) * standardMinutes) / 6) / 10;
    if (hours * 60 >= standardMinutes - 0.000001) {
      days++;
      hours = 0;
    }
    const { number } = WorkTimeApp.i18n;
    return {
      days: number(days, { useGrouping: false, minimumIntegerDigits: 2 }),
      hours: number(hours, {
        useGrouping: false,
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    };
  }
  function renderStats() {
    const state = getState();
    const { today } = getView();
    const [a, b] = bounds();
    $("setupNotice").classList.toggle("hidden", state.settings.configured);
    $("storageNotice").classList.toggle("hidden", !isStorageFailed());
    // The last callback wins during a sidebar handoff, including a quick return.
    const paint = () => {
      const inputs = [
        state,
        today,
        a,
        b,
        WorkTimeApp.i18n.language,
        Math.floor(Date.now() / 60000),
      ];
      if (painted && inputs.every((value, i) => value === painted[i])) return;
      paintStats(state, today, a, b);
      painted = Object.isFrozen(state) ? inputs : null;
    };
    if (WorkTimeApp.ui.sidebarTransition)
      WorkTimeApp.ui.sidebarTransition.defer("summary", paint);
    else paint();
  }
  function paintStats(state, today, a, b) {
    const valid = C.validDate(a) && C.validDate(b) && a <= b,
      ready = state.settings.configured,
      actual = valid ? C.summary(state, a, b) : C.summary(state, "", ""),
      requirement =
        ready && valid
          ? C.selectOvertimeRequirement(state, a, b).targetMinutes
          : null,
      requiredMinutes =
        requirement === null ? null : requirement * actual.attendance,
      surplus =
        requiredMinutes === null ? null : actual.workOvertime - requiredMinutes,
      surplusMinutes = surplus === null ? null : Math.round(Math.abs(surplus)),
      surplusNegative = surplus < 0 && surplusMinutes > 0,
      surplusLabel = "summary.hoursBalance";
    const data = [
      [
        WorkTimeApp.i18n.t("copy.cc954e610b"),
        ready && valid && actual.average !== null ? actual.average / 60 : 0,
        WorkTimeApp.i18n.t("short.averageFormula"),
        { decimals: 2, unit: "h" },
      ],
      [
        WorkTimeApp.i18n.t("short.hoursBalance"),
        surplusMinutes,
        WorkTimeApp.i18n.t("short.balanceFormula"),
        { unit: "" },
      ],
      [
        WorkTimeApp.i18n.t("copy.7a26926ed7"),
        ready && valid ? Number(actual.attendance.toFixed(4)) : null,
        "",
        { unit: "d" },
      ],
      [
        WorkTimeApp.i18n.t("short.workOT"),
        ready && valid ? actual.workOvertime / 60 : null,
        "",
        { decimals: 2, unit: " h" },
      ],
      [
        WorkTimeApp.i18n.t("short.restOT"),
        ready && valid ? actual.restOvertime / 60 : null,
        "",
        { decimals: 2, unit: " h" },
      ],
      [
        WorkTimeApp.i18n.t("short.totalHours"),
        ready && valid ? actual.total / 60 : null,
        "",
        { decimals: 2, unit: " h" },
      ],
      [
        WorkTimeApp.i18n.t("copy.eb87bec8ca"),
        valid ? C.pendingWorkdays(state, a, b, today) : null,
        "",
        { unit: "d" },
      ],
      [
        WorkTimeApp.i18n.t("summary.leaveHours"),
        ready && valid ? actual.leaveMinutes / 60 : null,
        "",
        { decimals: 2, unit: "h", reserveSign: false },
      ],
      [
        WorkTimeApp.i18n.t("summary.workOvertimeRequirement"),
        requiredMinutes === null ? null : requiredMinutes / 60,
        "",
        { decimals: 2, unit: "h", reserveSign: false, placeholder: "—" },
      ],
    ];
    const titles = [
      "copy.cc954e610b",
      surplusLabel,
      "copy.7a26926ed7",
      "copy.04fd5a186c",
      "copy.2db287963f",
      "copy.016315b388",
      "copy.eb87bec8ca",
      "summary.leaveHours",
      "summary.workOvertimeRequirement",
    ];
    const metrics = data.map(([label, value, description, options], i) => ({
      label,
      value,
      description,
      title: WorkTimeApp.i18n.t(titles[i]),
      hint:
        i < 2
          ? WorkTimeApp.i18n.t(i === 0 ? "copy.ae47f5dfb5" : "copy.2e0e43d0d6")
          : "",
      options,
      parts:
        i === 2
          ? attendanceParts(
              ready && valid ? actual.attendance : 0,
              state.settings.standardMinutes,
            )
          : undefined,
    }));
    const props = {
      metrics,
      negative: surplusNegative,
      target: targetDisplay(state, today, a, b),
      paint: numbers.set,
    };
    view.render(props);
  }
  function targetDisplay(state, today, start, end) {
    const { t, number, plural } = WorkTimeApp.i18n;
    const display = {
      message: "",
      totalLabelKey: "copy.f84810dcd6",
      dailyLabel: t("copy.2deb6d7455"),
      total: null,
      daily: null,
      target: null,
      restDays: null,
      remaining: null,
    };
    buildTarget(display, state, today, start, end);
    const { totalLabelKey, remaining } = display;
    const totalLabel = t(totalLabelKey);
    const totalTitle =
      remaining === null
        ? totalLabel
        : t("summary.remaining", {
            label: totalLabel,
            days: plural(remaining, "unit.day.one", "unit.day.other"),
          });
    const marker = "\uFFFC";
    return {
      ...display,
      totalLabel,
      totalTitle,
      remainingText:
        remaining === null || totalLabelKey === "summary.totalOvertimeNeeded"
          ? null
          : t("short.target.remaining", {
              label:
                totalLabelKey === "copy.d58b3b54dd"
                  ? t("short.available")
                  : totalLabel,
              count: marker,
            }).split(marker),
      remainingCount: remaining === null ? "" : number(remaining),
    };
  }
  function buildTarget(display, state, today, start, end) {
    if (!state.settings.configured) {
      display.message = WorkTimeApp.i18n.t("copy.4561283ba2");
      return;
    }
    const condition = C.selectOvertimeRequirement(state, start, end),
      tierLabel =
        condition.tier === 0
          ? WorkTimeApp.i18n.t("copy.e69fe8710f")
          : condition.tier === 4
            ? WorkTimeApp.i18n.t("copy.fea703e117")
            : condition.tier + WorkTimeApp.i18n.t("copy.77e1d94d23");
    display.restDays = condition.totalDays;
    display.target =
      condition.targetMinutes === null ? null : condition.targetMinutes / 60;
    if (condition.targetMinutes === null) {
      display.message = WorkTimeApp.i18n.t("copy.5300e06359") + tierLabel;
      return;
    }
    const pace = C.targetPace(
      state,
      start,
      end,
      today,
      condition.targetMinutes,
    );
    if (!pace || !pace.plannedDays) {
      display.message = WorkTimeApp.i18n.t("copy.04a4021608");
      return;
    }
    const remaining = Number(pace.remainingDays.toFixed(2)),
      formatHours = (minutes) => Number((Math.abs(minutes) / 60).toFixed(2));
    if (!pace.remainingDays) {
      const missing = C.pendingWorkdays(state, start, end, today);
      display.totalLabelKey =
        Math.abs(pace.difference) < 0.005
          ? "copy.573a35fdda"
          : pace.difference > 0
            ? missing
              ? "copy.a4216d720e"
              : "copy.ca615d13ae"
            : "copy.8d327bd444";
      display.total =
        Math.abs(pace.difference) < 0.005 ? 0 : formatHours(pace.difference);
      return;
    }
    if (Math.abs(pace.difference) < 0.005) {
      display.totalLabelKey = "copy.67692532ab";
      display.dailyLabel = WorkTimeApp.i18n.t("copy.ff1b93c871");
      display.total = display.daily = 0;
    } else if (pace.difference < 0) {
      display.totalLabelKey = "copy.d58b3b54dd";
      display.dailyLabel = WorkTimeApp.i18n.t("copy.24ac6da480");
      display.total = formatHours(pace.difference);
      display.daily = formatHours(pace.requiredPerDay);
    } else {
      display.totalLabelKey = "summary.totalOvertimeNeeded";
      display.total = formatHours(pace.difference);
      display.daily = formatHours(pace.requiredPerDay);
    }
    display.remaining = remaining;
  }
  return { renderStats, renderTarget: renderStats, dispose: view.dispose };
};
