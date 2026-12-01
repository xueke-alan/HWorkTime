"use strict";
/** statistics domain. No DOM or storage access. Loaded as an ordered classic script for file://. */
const WorkTimeDomainStatistics = (() => {
  const {
    dateKey,
    localDate,
    validDate,
    timeMin,
    businessDate,
    businessMinutes,
  } = WorkTimeApp.domain.time;
  const { DEFAULT_START } = WorkTimeApp.domain.state;
  const { calendarInfo, holidays } = WorkTimeApp.domain.calendar;
  const { effectiveRecord, complete, duration, calculate } =
    WorkTimeApp.domain.records;
  /** @param {WorkStateData} state */
  function oaStaleness(state, today) {
    const latest = Object.keys(state.days)
      .filter((k) => validDate(k) && k <= today && state.days[k].oa)
      .sort()
      .pop();
    if (!latest) return null;
    const dayNumber = (k) => {
      const [y, m, d] = k.split("-").map(Number);
      return Date.UTC(y, m - 1, d) / 86400000;
    };
    const days = dayNumber(today) - dayNumber(latest);
    return { date: latest, days, stale: days >= 3 };
  }
  const { scheduleForDate } = WorkTimeApp.domain.schedule;
  /** Monthly clock-time analysis. No storage access; asOf is a business date. */
  /** @param {WorkStateData} state @param {string} month @param {string} asOf @param {boolean} [includeManual] @param {{workdaysOnly?:boolean}} [options] */
  function monthlyAnalysis(
    state,
    month,
    asOf,
    includeManual = false,
    { workdaysOnly = false } = {},
  ) {
    const [first, last] = WorkTimeApp.domain.time.monthBounds(month);
    const days = [],
      chartDays = [],
      carryIn = [],
      calendarDays = [];
    const previousDate = localDate(first);
    previousDate.setDate(0);
    // Seed actual attendance across month boundaries. Scheduled workdays and
    // overnight carry-over alone cannot extend an observed attendance streak.
    let consecutiveDays = 0;
    const prior = localDate(first);
    for (;;) {
      prior.setDate(prior.getDate() - 1);
      const date = dateKey(prior),
        day = state.days[date],
        record = day && effectiveRecord(day, includeManual);
      if (
        date > asOf ||
        !complete(record) ||
        (!includeManual &&
          (record.manual || record.filledStart || record.filledEnd))
      )
        break;
      const start = timeMin(record.start),
        end = timeMin(record.end);
      if (
        start === null ||
        end === null ||
        end + (record.nextDay ? 1440 : 0) <= start ||
        !(
          calculate(date, day, scheduleForDate(state, date), includeManual)
            .minutes > 0
        )
      )
        break;
      consecutiveDays++;
    }
    let run = [],
      longest = [];
    // Inspect the previous month's final record only for its visible carry-over.
    // It must never contribute to this month's statistics or overtime streak.
    for (let n = 0; n <= Number(last.slice(8)); n++) {
      const date = n
          ? month + "-" + String(n).padStart(2, "0")
          : dateKey(previousDate),
        day = state.days[date] || {},
        schedule = scheduleForDate(state, date),
        work = calendarInfo(date, day).work;
      if (n)
        calendarDays.push({
          date,
          work,
          holiday: !work && !!holidays[date],
          workStart: timeMin(schedule.workStart),
          workEnd: timeMin(schedule.workEnd),
        });
      const record = effectiveRecord(day, includeManual),
        manual = !!(record?.manual || record?.filledStart || record?.filledEnd),
        future = date > asOf;
      if (
        (future && !(includeManual && manual)) ||
        !complete(record) ||
        (!includeManual &&
          (record.manual || record.filledStart || record.filledEnd))
      ) {
        run = [];
        if (n) consecutiveDays = 0;
        continue;
      }
      const start = timeMin(record.start),
        clockEnd = timeMin(record.end),
        end = clockEnd === null ? null : clockEnd + (record.nextDay ? 1440 : 0),
        result = calculate(date, day, schedule, includeManual);
      if (
        start === null ||
        end === null ||
        end <= start ||
        !(result.minutes > 0)
      ) {
        run = [];
        if (n) consecutiveDays = 0;
        continue;
      }
      if (n) consecutiveDays = future ? 0 : consecutiveDays + 1;
      if (workdaysOnly && !work) {
        run = [];
        continue;
      }
      const item = {
        date,
        start,
        end,
        minutes: result.minutes,
        overtime: result.overtime,
        consecutiveDays,
        work,
        manual,
        manualStart: !!(record.manual || record.filledStart),
        manualEnd: !!(record.manual || record.filledEnd),
        // Only published holiday schedules qualify, never festival fallbacks.
        holiday: !work && !!holidays[date],
      };
      if (!n) {
        if (end > 1440) carryIn.push(item);
        continue;
      }
      chartDays.push(item);
      // Future manual plans are visible without changing observed statistics.
      if (future) {
        run = [];
        continue;
      }
      days.push(item);
      if (result.overtime > 0) {
        run.push(date);
        if (run.length > longest.length) longest = [...run];
      } else run = [];
    }
    const extreme = (key, pick) => {
      if (!days.length) return null;
      const minutes = pick(...days.map((day) => day[key]));
      return {
        minutes,
        dates: days
          .filter((day) => day[key] === minutes)
          .map((day) => day.date),
      };
    };
    const median = (key) => {
      if (!days.length) return null;
      const values = days.map((day) => day[key]).sort((a, b) => a - b),
        middle = Math.floor(values.length / 2);
      return values.length % 2
        ? values[middle]
        : (values[middle - 1] + values[middle]) / 2;
    };
    const overtimeDays = days.filter((day) => day.overtime > 0),
      overtimeMinutes = overtimeDays.reduce(
        (sum, day) => sum + day.overtime,
        0,
      ),
      maximumOvertime = overtimeDays.length
        ? extreme("overtime", Math.max)
        : days.length
          ? { minutes: 0, dates: [] }
          : null;
    return {
      first,
      last,
      asOf,
      includeManual,
      calendarDays,
      chartDays,
      carryIn,
      days,
      count: days.length,
      manualDays: days.filter((day) => day.manual).length,
      earliest: extreme("start", Math.min),
      latest: extreme("end", Math.max),
      latestStart: extreme("start", Math.max),
      earliestEnd: extreme("end", Math.min),
      averageStart: days.length
        ? days.reduce((sum, day) => sum + day.start, 0) / days.length
        : null,
      averageEnd: days.length
        ? days.reduce((sum, day) => sum + day.end, 0) / days.length
        : null,
      overtimeDays: overtimeDays.length,
      overtimeMinutes,
      averageOvertime: days.length
        ? overtimeMinutes / (overtimeDays.length || 1)
        : null,
      maximumOvertime,
      departureDistribution: [
        { key: "departureScheduled", start: null, end: 1230 },
        { key: "departure2030", start: 1230, end: 1260 },
        { key: "departure2100", start: 1260, end: 1320 },
        { key: "departure2200", start: 1320, end: null },
      ].map((interval) => ({
        ...interval,
        count: days.filter((day) => {
          const start =
            interval.start ?? timeMin(scheduleForDate(state, day.date).workEnd);
          return (
            start !== null &&
            day.end >= start &&
            (interval.end === null || day.end < interval.end)
          );
        }).length,
      })),
      medianStart: median("start"),
      medianEnd: median("end"),
      lateDays: days.filter((day) => day.end > 1260).length,
      longest: {
        count: longest.length,
        dates: longest,
        start: longest[0] || null,
        end: longest.at(-1) || null,
      },
    };
  }
  /** Pick diverse representatives from this month's observed complete records.
   * @typedef {{date:string,reason:"overnight"|"overtime"|"routine"|"streak"|"fallback",deviationMinutes?:number,routineClock?:"start"|"end"|"both"}} AnalysisFocusDay
   * @param {ReturnType<typeof monthlyAnalysis>["days"]} days
   * @returns {AnalysisFocusDay[]}
   */
  function selectAnalysisFocusDays(days) {
    const compare = (a, b) =>
      Math.max(0, b.overtime) - Math.max(0, a.overtime) ||
      b.minutes - a.minutes ||
      b.end - a.end ||
      b.date.localeCompare(a.date);
    const unique = [...new Map(days.map((day) => [day.date, day])).values()];
    const ranked = unique.filter((day) => day.work).sort(compare);
    const streaks = new Set();
    // A rest day's ordinary hours are not evidence of unusual overtime.
    const restDays = unique
      .filter((day) => !day.work && day.consecutiveDays >= 7)
      .sort(
        (a, b) =>
          b.consecutiveDays - a.consecutiveDays || b.date.localeCompare(a.date),
      )
      .filter((day) => {
        const start = localDate(day.date);
        start.setDate(start.getDate() - day.consecutiveDays + 1);
        const key = dateKey(start);
        if (streaks.has(key)) return false;
        streaks.add(key);
        return true;
      });
    /** @type {AnalysisFocusDay[]} */
    const selected = [];
    const chosen = new Set();
    const add = (
      day,
      reason,
      deviationMinutes = undefined,
      routineClock = undefined,
    ) => {
      if (!day || chosen.has(day.date) || selected.length === 3) return;
      chosen.add(day.date);
      selected.push({
        date: day.date,
        reason,
        ...(deviationMinutes === undefined ? {} : { deviationMinutes }),
        ...(routineClock === undefined ? {} : { routineClock }),
      });
    };
    add(
      ranked.find((day) => day.end >= 1440),
      "overnight",
    );
    add(
      ranked.find((day) => day.end < 1440 && day.overtime > 0),
      "overtime",
    );
    add(restDays[0], "streak");
    const workdays = ranked.filter((day) => day.work);
    const minimumRoutineSamples = 3,
      minimumRoutineDeviation = 30;
    if (workdays.length >= minimumRoutineSamples) {
      const median = (key) => {
        const values = workdays.map((day) => day[key]).sort((a, b) => a - b);
        const middle = Math.floor(values.length / 2);
        return values.length % 2
          ? values[middle]
          : (values[middle - 1] + values[middle]) / 2;
      };
      const start = median("start"),
        end = median("end");
      const unusual = workdays
        .filter((day) => day.end < 1440 && !chosen.has(day.date))
        .map((day) => ({
          day,
          deviation: Math.abs(day.start - start) + Math.abs(day.end - end),
        }))
        .filter((item) => item.deviation >= minimumRoutineDeviation)
        .sort((a, b) => b.deviation - a.deviation || compare(a.day, b.day))[0];
      if (unusual) {
        const startDeviation = Math.abs(unusual.day.start - start),
          endDeviation = Math.abs(unusual.day.end - end);
        // Explain the clock with the larger difference; equal differences
        // describe both clocks instead of using an ambiguous "or".
        add(
          unusual.day,
          "routine",
          unusual.deviation,
          startDeviation > endDeviation
            ? "start"
            : endDeviation > startDeviation
              ? "end"
              : "both",
        );
      }
    }
    for (const day of ranked) add(day, "fallback");
    for (const day of restDays) add(day, "streak");
    return selected;
  }
  /** Compare observed workdays at the same calendar-date progress. */
  /** @param {WorkStateData} state @param {string} month @param {string} asOf @param {boolean} [includeManual] */
  function monthlyAnalysisComparison(
    state,
    month,
    asOf,
    includeManual = false,
  ) {
    const [year, monthNumber] = month.split("-").map(Number),
      previousMonth = dateKey(new Date(year, monthNumber - 2, 1)).slice(0, 7),
      [, previousLast] = WorkTimeApp.domain.time.monthBounds(previousMonth),
      current = monthlyAnalysis(state, month, asOf, includeManual, {
        workdaysOnly: true,
      }),
      previousEnd =
        month === asOf.slice(0, 7)
          ? previousMonth +
            "-" +
            String(
              Math.min(Number(asOf.slice(8)), Number(previousLast.slice(8))),
            ).padStart(2, "0")
          : previousLast,
      previous = monthlyAnalysis(
        state,
        previousMonth,
        previousEnd < asOf ? previousEnd : asOf,
        includeManual,
        {
          workdaysOnly: true,
        },
      ),
      comparable = current.count > 0 && previous.count > 0;
    return {
      currentStart: current.first,
      currentEnd:
        current.last < asOf || current.first > asOf ? current.last : asOf,
      previousStart: previous.first,
      previousEnd,
      currentCount: current.count,
      previousCount: previous.count,
      averageEndChange: comparable
        ? current.averageEnd - previous.averageEnd
        : null,
      dailyOvertimeChange: comparable
        ? current.overtimeMinutes / current.count -
          previous.overtimeMinutes / previous.count
        : null,
      overtimeRatioChange: comparable
        ? 100 *
          (current.overtimeDays / current.count -
            previous.overtimeDays / previous.count)
        : null,
      overtimeMinutesChange: comparable
        ? current.overtimeMinutes - previous.overtimeMinutes
        : null,
      lateRatioChange: comparable
        ? 100 *
          (current.lateDays / current.count -
            previous.lateDays / previous.count)
        : null,
    };
  }
  /** @param {WorkStateData} state */
  function attendanceHoursThrough(state, start, end, endDay) {
    if (!validDate(start) || !validDate(end) || start > end) return null;
    let expectedMinutes = 0,
      workedMinutes = 0,
      expectedDays = 0,
      workedDays = 0;
    const cursor = localDate(start);
    while (dateKey(cursor) <= end) {
      const k = dateKey(cursor),
        day = k === end && endDay ? endDay : state.days[k] || {},
        schedule = scheduleForDate(state, k);
      if (calendarInfo(k, day).work) {
        const minutes = Math.max(
          0,
          schedule.standardMinutes - (day.leaveMinutes || 0),
        );
        expectedMinutes += minutes;
        expectedDays += minutes / schedule.standardMinutes;
      }
      const actual = calculate(k, day, schedule, true);
      if (actual.minutes !== null) {
        workedMinutes += actual.minutes;
        workedDays += actual.minutes / schedule.standardMinutes;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return { expectedMinutes, workedMinutes, expectedDays, workedDays };
  }
  /** @param {WorkStateData} state */
  function cumulativeAverageOvertime(state, start, end, endDay) {
    const values = {};
    if (!validDate(start) || !validDate(end) || start > end) return values;
    // Denominator includes scheduled attendance only for complete workday records.
    let scheduledMinutes = 0,
      workOvertimeMinutes = 0,
      attendance = 0;
    const cursor = localDate(start);
    while (dateKey(cursor) <= end) {
      const k = dateKey(cursor),
        day = k === end && endDay ? endDay : state.days[k] || {},
        schedule = scheduleForDate(state, k),
        info = calendarInfo(k, day),
        result = calculate(k, day, schedule, true),
        pending =
          info.work &&
          (day.leaveMinutes || 0) < schedule.standardMinutes &&
          result.minutes === null;
      if (state.settings.configured && info.work) {
        if (result.minutes !== null) {
          scheduledMinutes += Math.max(
            0,
            schedule.standardMinutes - (day.leaveMinutes || 0),
          );
          workOvertimeMinutes += result.overtime;
          attendance += result.attendance;
        }
      }
      values[k] = {
        scheduledMinutes,
        attendance,
        workOvertimeMinutes,
        pending,
        averageMinutes:
          attendance && !pending ? workOvertimeMinutes / attendance : null,
      };
      cursor.setDate(cursor.getDate() + 1);
    }
    return values;
  }
  /** @param {WorkStateData} state */
  function pendingWorkdays(state, start, end, asOf, now) {
    if (!validDate(start) || !validDate(end) || !validDate(asOf)) return 0;
    const last = end < asOf ? end : asOf;
    if (start > last) return 0;
    const currentDate = businessDate(now),
      beforeWorkStart =
        asOf === currentDate &&
        businessMinutes(now) <
          timeMin(
            scheduleForDate(state, currentDate).workStart || DEFAULT_START,
          );
    let count = 0;
    const cursor = localDate(start);
    while (dateKey(cursor) <= last) {
      const k = dateKey(cursor),
        day = state.days[k] || {};
      if (
        !(k === asOf && beforeWorkStart) &&
        calendarInfo(k, day).work &&
        (day.leaveMinutes || 0) < scheduleForDate(state, k).standardMinutes &&
        !complete(effectiveRecord(day, true))
      )
        count++;
      cursor.setDate(cursor.getDate() + 1);
    }
    return count;
  }
  /** @param {WorkStateData} state */
  function summary(state, start, end, includeEstimate = true) {
    const out = {
      total: 0,
      workOvertime: 0,
      restOvertime: 0,
      attendance: 0,
      leaveMinutes: 0,
      completeDays: 0,
      pending: 0,
      estimatedDays: 0,
      average: null,
    };
    for (const [k, day] of Object.entries(state.days)) {
      if (k < start || k > end) continue;
      const schedule = scheduleForDate(state, k),
        c = calculate(k, day, schedule, includeEstimate);
      if (c.work)
        out.leaveMinutes += Math.min(
          schedule.standardMinutes,
          Math.max(0, day.leaveMinutes || 0),
        );
      if (
        day.oa &&
        day.oa.status === "pending" &&
        !complete(effectiveRecord(day, true))
      )
        out.pending++;
      if (c.minutes === null) continue;
      out.total += c.minutes;
      out.completeDays++;
      out.estimatedDays += c.record.type === "estimate" ? 1 : 0;
      if (c.work) {
        out.workOvertime += c.overtime;
        out.attendance += c.attendance;
      } else out.restOvertime += c.overtime;
    }
    if (out.attendance > 0) out.average = out.workOvertime / out.attendance;
    return out;
  }
  /** @param {WorkStateData} state */
  function countRestOvertimeDays(state, start, end) {
    let actualDays = 0,
      plannedDays = 0;
    for (const [date, day] of Object.entries(state.days)) {
      if (date < start || date > end || calendarInfo(date, day).work) continue;
      const record = effectiveRecord(day, true),
        worked =
          complete(record) &&
          duration(record, scheduleForDate(state, date)) > 0;
      if (worked) actualDays++;
      else if (day.plannedOvertime) plannedDays++;
    }
    return { actualDays, plannedDays, totalDays: actualDays + plannedDays };
  }
  /** @param {WorkStateData} state @param {string} date */
  function overtimeApplicationDefaults(state, date) {
    const { workStart, workEnd } = scheduleForDate(state, date);
    const previous = localDate(date);
    previous.setDate(previous.getDate() - 1);
    const overtimeDays =
      countRestOvertimeDays(state, date.slice(0, 7) + "-01", dateKey(previous))
        .totalDays + 1;

    const thursday = localDate(date);
    thursday.setDate(thursday.getDate() - ((thursday.getDay() + 3) % 7));
    const reference = dateKey(thursday);
    const averageMinutes = cumulativeAverageOvertime(
      state,
      reference.slice(0, 7) + "-01",
      reference,
    )[reference]?.averageMinutes;
    return {
      workStart,
      workEnd,
      overtimeDays,
      averageMinutes: averageMinutes ?? null,
    };
  }
  /** @param {WorkStateData} state */
  function selectOvertimeRequirement(state, start, end) {
    const counts = countRestOvertimeDays(state, start, end),
      tier = Math.min(4, counts.totalDays),
      requirements = state.overtimeRequirements;
    return { ...counts, tier, targetMinutes: requirements[tier] };
  }
  /** @param {WorkStateData} state */
  function targetPace(state, start, end, asOf, targetMinutes, derivedSummary) {
    if (
      !validDate(start) ||
      !validDate(end) ||
      !validDate(asOf) ||
      start > end ||
      !Number.isFinite(targetMinutes) ||
      targetMinutes < 0
    )
      return null;
    const earned = (derivedSummary || summary(state, start, end)).workOvertime;
    const today = state.days[asOf] || {},
      startsTomorrow =
        start <= asOf && asOf <= end && complete(effectiveRecord(today, true));
    let plannedDays = 0,
      remainingDays = 0;
    const cursor = localDate(start);
    while (dateKey(cursor) <= end) {
      const k = dateKey(cursor),
        day = state.days[k] || {};
      if (calendarInfo(k, day).work) {
        const standard = scheduleForDate(state, k).standardMinutes;
        const portion =
          Math.max(
            0,
            standard - Math.min(standard, Math.max(0, day.leaveMinutes || 0)),
          ) / standard;
        plannedDays += portion;
        if (
          (k > asOf || (k === asOf && !startsTomorrow)) &&
          !complete(effectiveRecord(day, true))
        )
          remainingDays += portion;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    const difference = targetMinutes * plannedDays - earned,
      shortfall = Math.max(0, difference),
      rawRequiredPerDay = remainingDays ? difference / remainingDays : null;
    return {
      startsTomorrow,
      plannedDays,
      remainingDays,
      earned,
      shortfall,
      difference,
      rawRequiredPerDay,
      requiredPerDay: rawRequiredPerDay,
    };
  }
  return {
    monthlyAnalysis,
    monthlyAnalysisComparison,
    selectAnalysisFocusDays,
    oaStaleness,
    attendanceHoursThrough,
    cumulativeAverageOvertime,
    pendingWorkdays,
    summary,
    countRestOvertimeDays,
    overtimeApplicationDefaults,
    selectOvertimeRequirement,
    targetPace,
  };
})();

WorkTimeApp.domain.statistics = WorkTimeDomainStatistics;
