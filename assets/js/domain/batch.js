"use strict";
/** Pure batch candidates shared by preview and atomic confirmation. */
const WorkTimeDomainBatch = (() => {
  const owned = new Set([
    "oa",
    "actual",
    "estimate",
    "draft",
    "kind",
    "note",
    "sourcePriority",
  ]);
  function resetBatchDay(old) {
    // Keep untouched OA/extension records shared with the authoritative state.
    if (
      Object.keys(old).length &&
      Object.keys(old).every(
        (key) => !owned.has(key) || (key === "oa" && old.oa),
      )
    )
      return old;
    const day = Object.fromEntries(
      Object.entries(old).filter(([key]) => !owned.has(key)),
    );
    if (old.oa) day.oa = old.oa;
    return Object.keys(day).length ? day : null;
  }
  /** @param {WorkDay} old @param {WorkManualRecord} record */
  function fillBatchDay(old, record) {
    const day = { ...old };
    const field = day.oa || day.actual ? "actual" : "estimate";
    const extensions = Object.fromEntries(
      Object.entries(day[field] || {}).filter(
        ([key]) =>
          !["start", "end", "nextDay", "effectiveMinutes"].includes(key),
      ),
    );
    day[field] = { ...extensions, ...record };
    if (field === "actual") delete day.estimate;
    delete day.draft;
    return day;
  }

  /** @param {WorkStateData} state @param {string} month @param {string|null} date */
  function canSelectAverageCutoff(state, month, date) {
    const { time, schedule, records } = WorkTimeApp.domain;
    if (date?.slice(0, 7) !== month || !schedule.canBatchEditDate(state, date))
      return false;
    const record = records.effectiveRecord(state.days[date], true);
    return (
      !records.complete(record) &&
      (time.timeMin(record?.start) === null ||
        time.timeMin(record?.end) === null)
    );
  }

  /** @param {WorkStateData} state @param {string} month @param {string} today
   * @param {string|null} [selected]
   */
  function resolveAverageCutoff(state, month, today, selected = null) {
    if (canSelectAverageCutoff(state, month, selected)) return selected;
    const { time } = WorkTimeApp.domain;
    const boundary =
      today.slice(0, 7) === month ? today : time.monthBounds(month)[1];
    for (let day = Number(boundary.slice(8)); day > 0; day--) {
      const date = month + "-" + time.pad(day);
      if (canSelectAverageCutoff(state, month, date)) return date;
    }
    return null;
  }

  /** @param {WorkStateData} state @param {string} month @param {string|null} cutoff */
  function averageBatchDays(state, month, cutoff) {
    const { time } = WorkTimeApp.domain;
    if (!time.validDate(cutoff) || cutoff.slice(0, 7) !== month) return [];
    const dates = [];
    for (let day = 1; day <= Number(cutoff.slice(8)); day++) {
      const date = month + "-" + time.pad(day);
      if (canSelectAverageCutoff(state, month, date)) dates.push(date);
    }
    return dates;
  }

  /** @param {string} date @param {WorkDay} day @param {WorkSettings} schedule
   * @param {number} fillStart
   */
  function availableOvertime(date, day, schedule, fillStart) {
    const { time, records } = WorkTimeApp.domain;
    const existing = records.effectiveRecord(day, true) || day.draft;
    const start = time.timeMin(existing?.start);
    const end = time.timeMin(existing?.end);
    // Both clocks already exist. An invalid pair needs a manual correction.
    if (start !== null && end !== null) return null;
    const fixedStart = start ?? fillStart;
    const clock = (minutes) =>
      time.pad(Math.floor(minutes / 60)) + ":" + time.pad(minutes % 60);
    const fixedEnd = end === null ? null : end + (existing.nextDay ? 1440 : 0);
    const maxSpan = 1439;
    if (
      fixedEnd !== null &&
      (fixedEnd < fixedStart || fixedEnd > fixedStart + maxSpan)
    )
      return null;
    // A recorded end gives this date a fixed contribution to the average.
    const limit = fixedEnd === null ? maxSpan : 0;
    const recordAt = (step) => {
      const absoluteEnd = fixedEnd ?? fixedStart + step;
      return {
        start: clock(fixedStart),
        end: clock(absoluteEnd % 1440),
        nextDay: absoluteEnd >= 1440,
        effectiveMinutes: null,
      };
    };
    const resultAt = (step) =>
      records.calculate(
        date,
        fillBatchDay(day, recordAt(step)),
        schedule,
        true,
      );
    const first = resultAt(0);
    const last = resultAt(limit);
    if (first.overtime === null || last.overtime === null || !first.attendance)
      return null;
    return {
      date,
      attendance: first.attendance,
      min: first.overtime,
      max: last.overtime,
      recordFor(minutes) {
        let left = 0;
        let right = limit;
        while (left < right) {
          const middle = Math.floor((left + right) / 2);
          if (resultAt(middle).overtime < minutes) left = middle + 1;
          else right = middle;
        }
        return resultAt(left).overtime === minutes ? recordAt(left) : null;
      },
    };
  }

  /** @param {WorkStateData} state @param {string} month @param {string} cutoff
   * @param {string[]} dates @param {number} hours @param {string} fillStart
   * @returns {WorkBatchOperation[]|null}
   */
  function planAverageBatch(state, month, cutoff, dates, hours, fillStart) {
    const { schedule, statistics, time } = WorkTimeApp.domain;
    const fillStartMinutes = time.timeMin(fillStart);
    if (fillStartMinutes === null) return null;
    const known = statistics.cumulativeAverageOvertime(
      state,
      month + "-01",
      cutoff,
    )[cutoff];
    if (!known || !dates.length || !Number.isFinite(hours)) return null;
    const entries = dates.map((date) =>
      availableOvertime(
        date,
        state.days[date] || {},
        schedule.scheduleForDate(state, date),
        fillStartMinutes,
      ),
    );
    if (entries.some((entry) => !entry)) return null;
    const attendance = entries.reduce(
      (total, entry) => total + entry.attendance,
      known.attendance,
    );
    const target =
      Math.round(hours * 60 * attendance) - known.workOvertimeMinutes;
    const min = entries.reduce((total, entry) => total + entry.min, 0);
    const max = entries.reduce((total, entry) => total + entry.max, 0);
    if (target < min || target > max) return null;

    // Find a common overtime rate across equivalent workdays, capping each
    // date at the limits imposed by its schedule and existing punches.
    const share = (rate, entry) =>
      Math.max(entry.min, Math.min(entry.max, rate * entry.attendance));
    let low = Math.min(...entries.map((entry) => entry.min / entry.attendance));
    let high = Math.max(
      ...entries.map((entry) => entry.max / entry.attendance),
    );
    for (let step = 0; step < 48; step++) {
      const middle = (low + high) / 2;
      if (
        entries.reduce((total, entry) => total + share(middle, entry), 0) <
        target
      )
        low = middle;
      else high = middle;
    }
    const allocations = entries.map((entry) => {
      const exact = share(high, entry);
      const minutes = Math.floor(exact + 1e-8);
      return { entry, minutes, fraction: exact - minutes };
    });
    let remainder =
      target - allocations.reduce((total, item) => total + item.minutes, 0);
    for (const item of [...allocations].sort(
      (a, b) => b.fraction - a.fraction,
    )) {
      if (!remainder) break;
      if (item.minutes < item.entry.max) {
        item.minutes++;
        remainder--;
      }
    }
    if (remainder) return null;
    /** @type {WorkBatchOperation[]} */
    const operations = [];
    for (const { entry, minutes } of allocations) {
      const record = entry.recordFor(minutes);
      if (!record) return null;
      operations.push({ reset: "none", month, dates: [entry.date], record });
    }
    return operations;
  }

  function applyBatchChanges(
    state,
    { dates = [], reset = "none", record = null, month = null },
  ) {
    if (
      (month !== null || reset === "all") &&
      !WorkTimeApp.domain.time.validDate(month + "-01")
    )
      throw Error("Invalid batch month");
    const inMonth = (date) => month === null || date.slice(0, 7) === month;
    const selected = [...new Set(dates)].filter(
      (date) =>
        WorkTimeApp.domain.schedule.canBatchEditDate(state, date) &&
        inMonth(date),
    );
    if (!["none", "selected", "all"].includes(reset))
      throw Error("Invalid batch reset scope");
    if (record && !WorkTimeApp.domain.records.complete(record))
      throw Error("Invalid batch time");
    const resetDates =
      reset === "all"
        ? Object.keys(state.days).filter(inMonth)
        : reset === "selected"
          ? selected
          : [];
    const changed = new Set([...resetDates, ...(record ? selected : [])]);
    if (!changed.size) return state;
    let days = state.days;
    function replace(date, day) {
      if (day === days[date]) return;
      if (days === state.days) days = { ...state.days };
      if (day) days[date] = day;
      else delete days[date];
    }
    for (const date of resetDates) {
      if (!days[date]) continue;
      const day = resetBatchDay(days[date]);
      replace(date, day);
    }
    if (record)
      for (const date of selected)
        replace(date, fillBatchDay(days[date], record));
    return days === state.days ? state : { ...state, days };
  }
  /** Replay the session against the latest state before preview or atomic save. */
  function applyBatchOperations(state, operations) {
    return operations.reduce(applyBatchChanges, state);
  }
  return {
    resetBatchDay,
    applyBatchChanges,
    applyBatchOperations,
    canSelectAverageCutoff,
    resolveAverageCutoff,
    averageBatchDays,
    planAverageBatch,
  };
})();

WorkTimeApp.domain.batch = WorkTimeDomainBatch;
