"use strict";
/** calendar domain. No DOM or storage access. Loaded as an ordered classic script for file://. */
const WorkTimeDomainCalendar = (() => {
  const { dateKey, localDate, monthBounds, validDate } =
    WorkTimeApp.domain.time;
  const holidays = {},
    makeups = new Set();
  const calendarSchedules = WorkTimeApp.data.calendars.schedules;
  const struggleDays = new Set(WorkTimeApp.data.struggleDays);
  const festivalData = WorkTimeApp.data.majorFestivals,
    movableFestivals = new Map();
  for (const [year, dates] of Object.entries(festivalData.years))
    dates.forEach((date, index) => {
      const key = year + "-" + date;
      const names = movableFestivals.get(key) || [];
      names.push(festivalData.movableNames[index]);
      movableFestivals.set(key, names);
    });
  function festivalNames(date) {
    const fixed = festivalData.fixed[date.slice(5)];
    const movable = movableFestivals.get(date);
    return fixed ? [fixed, ...(movable || [])] : movable;
  }
  function formatFestivals(names) {
    if (!names) return "";
    return names
      .map((name) => (name.endsWith("节") ? name : name + "节"))
      .join("、");
  }
  for (const [year, schedule] of Object.entries(calendarSchedules)) {
    for (const [start, end, name] of schedule.off) {
      const date = localDate(year + "-" + start);
      while (dateKey(date) <= year + "-" + end) {
        holidays[dateKey(date)] = name;
        date.setDate(date.getDate() + 1);
      }
    }
    schedule.work.forEach((date) => makeups.add(year + "-" + date));
  }
  const calendarKnown = (date) =>
    Object.hasOwn(calendarSchedules, Number(date.slice(0, 4)));
  function calendarInfo(k, day = {}) {
    const weekend = [0, 6].includes(localDate(k).getDay()),
      names = festivalNames(k),
      festival = formatFestivals(names),
      holiday = holidays[k] || (names && !calendarKnown(k) ? names[0] : "");
    let work = !weekend,
      label = festival || (weekend ? "周末" : "工作日");
    if (holiday) {
      work = false;
      label = festival || "休息日";
    }
    if (makeups.has(k)) {
      work = true;
      label = "调休日";
    }
    if (struggleDays.has(k)) label = "奋斗日";
    if (day.kind === "work") {
      work = true;
      label = "工作日 · 手动";
    }
    if (day.kind === "rest") {
      work = false;
      label = "休息日 · 手动";
    }
    return {
      work,
      festival,
      makeup: makeups.has(k),
      label,
      holiday: work ? "" : holiday || "",
      weekend: weekend && !work,
    };
  }
  function overtimeCacheUntil(today, days = {}) {
    const cursor = localDate(today);
    cursor.setDate(cursor.getDate() + 1);
    let previous = dateKey(cursor);
    let previousWork = calendarInfo(previous, days[previous]).work;
    for (let offset = 2; offset <= 3; offset++) {
      cursor.setDate(cursor.getDate() + 1);
      const date = dateKey(cursor);
      const work = calendarInfo(date, days[date]).work;
      // Only the first day of a break counts. Leave minutes never change work.
      if (previousWork && !work)
        return Date.parse(previous + "T00:00:00+08:00");
      previous = date;
      previousWork = work;
    }
    return 0;
  }
  function breakDay(date, days, isFullLeave) {
    const day = days[date] || {};
    if (!calendarInfo(date, day).work)
      return day.plannedOvertime ? "work" : "rest";
    return isFullLeave(day, date) ? "leave" : "work";
  }
  /** Consecutive days off after a workday, including full-day leave.
   * @param {string} date @param {Object<string, WorkDay>} [days]
   * @param {(day:WorkDay,date:string)=>boolean} [isFullLeave]
   */
  function longHolidayBreak(date, days = {}, isFullLeave = () => false) {
    if (
      !validDate(date) ||
      !calendarKnown(date) ||
      breakDay(date, days, isFullLeave) !== "work"
    )
      return null;
    return breakAfter(date, days, isFullLeave);
  }
  function breakAfter(date, days, isFullLeave) {
    const cursor = localDate(date);
    let count = 0,
      leaveDays = 0,
      complete = true;
    for (;;) {
      cursor.setDate(cursor.getDate() + 1);
      const next = dateKey(cursor);
      if (!calendarKnown(next)) {
        complete = false;
        break;
      }
      const kind = breakDay(next, days, isFullLeave);
      if (kind === "work") break;
      if (kind === "leave") leaveDays++;
      count++;
    }
    return count >= 3 ? { days: count, leaveDays, complete } : null;
  }
  /** Search from today even when viewing a later month. Only the first
   * upcoming break qualifies, and its full length can extend past the grid.
   * @param {string} today @param {string} through
   * @param {Object<string, WorkDay>} days
   * @param {(day:WorkDay,date:string)=>boolean} isFullLeave
   */
  function nextHolidayCountdown(today, through, days, isFullLeave) {
    if (!validDate(today) || !validDate(through) || today >= through)
      return null;
    const cursor = localDate(today);
    let workdays = 0;
    for (let date = today; date < through; date = dateKey(cursor)) {
      if (!calendarKnown(date)) return null;
      cursor.setDate(cursor.getDate() + 1);
      if (breakDay(date, days, isFullLeave) !== "work") continue;
      if (date !== today) workdays++;
      if (breakAfter(date, days, isFullLeave))
        return { date: dateKey(cursor), workdays };
    }
    return null;
  }
  /** @param {string} date @param {Object<string, WorkDay>} [days] */
  function isLongHolidayEve(date, days = {}) {
    return !!longHolidayBreak(date, days);
  }
  /**
   * Pick the date the work-time editor focuses for a month: today in the
   * current month, the last working day for a past month, and the first
   * working day for a future month.
   * @param {string} month
   * @param {string} today
   * @param {Object<string, WorkDay>} [days]
   */
  function attendanceFocusDate(month, today, days = {}) {
    const [first, last] = monthBounds(month);
    if (!validDate(first) || !validDate(today)) return first;
    const todayMonth = today.slice(0, 7),
      current = month === todayMonth;
    if (current) return today;
    const past = month < todayMonth,
      candidate = localDate(past ? last : first),
      limit = past ? first : last,
      step = past ? -1 : 1;
    for (;;) {
      const date = dateKey(candidate);
      if (calendarInfo(date, days[date] || {}).work) return date;
      if (date === limit) break;
      candidate.setDate(candidate.getDate() + step);
    }
    return past ? last : first;
  }
  return {
    holidays,
    makeups,
    calendarSchedules,
    calendarKnown,
    calendarInfo,
    overtimeCacheUntil,
    isLongHolidayEve,
    longHolidayBreak,
    nextHolidayCountdown,
    attendanceFocusDate,
    festivalName: (date) => formatFestivals(festivalNames(date)),
  };
})();

WorkTimeApp.domain.calendar = WorkTimeDomainCalendar;
