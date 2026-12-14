"use strict";
/** Personal agenda rules. Independent of attendance and working schedules. */
const WorkTimeDomainAgenda = (() => {
  /** @param {string} anchor @param {number} weeks */
  function weekStart(anchor, weeks) {
    const start = WorkTimeApp.domain.time.localDate(anchor);
    const weekday = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - weekday - (weeks === 3 ? 7 : 0));
    return start;
  }
  const validTime = (value) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  /** @param {*} item @returns {WorkAgendaItem} */
  function validate(item) {
    const fail = () => {
      throw Object.assign(Error("Invalid agenda item"), {
        code: "AGENDA_INVALID",
      });
    };
    if (!item || typeof item !== "object" || Array.isArray(item)) fail();
    const status =
      item.status === undefined && typeof item.completed === "boolean"
        ? item.completed
          ? "completed"
          : "pending"
        : item.status;
    if (!["pending", "completed", "in-progress", "cancelled"].includes(status))
      fail();
    if (
      (item.category !== undefined &&
        (typeof item.category !== "string" || item.category.length > 32)) ||
      (item.color !== undefined &&
        (typeof item.color !== "string" ||
          !/^#[0-9a-f]{6}$/i.test(item.color))) ||
      (item.priority !== undefined &&
        !["low", "normal", "high", "urgent"].includes(item.priority)) ||
      (item.series !== undefined &&
        (!item.series ||
          typeof item.series.id !== "string" ||
          !item.series.id ||
          item.series.id.length > 128 ||
          !Number.isInteger(item.series.index) ||
          !integer(item.series.index + 1, maxOccurrences) ||
          !validRule(item.series.rule)))
    )
      fail();
    const endDate = item.endDate ?? item.date;
    if (
      typeof item.id !== "string" ||
      !item.id ||
      item.id.length > 128 ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      item.title.length > 120 ||
      !WorkTimeApp.domain.time.validDate(item.date) ||
      !WorkTimeApp.domain.time.validDate(endDate) ||
      endDate < item.date ||
      typeof item.allDay !== "boolean" ||
      typeof item.note !== "string" ||
      item.note.length > 5000 ||
      typeof item.start !== "string" ||
      typeof item.end !== "string" ||
      (item.allDay
        ? item.start !== "" || item.end !== ""
        : !validTime(item.start) ||
          (endDate > item.date && !validTime(item.end)) ||
          (item.end !== "" &&
            (!validTime(item.end) ||
              (endDate === item.date && item.end <= item.start)))) ||
      ![item.createdAt, item.updatedAt].every(
        (v) =>
          typeof v === "string" &&
          /^\d{4}-\d\d-\d\dT/.test(v) &&
          Number.isFinite(Date.parse(v)),
      )
    )
      fail();
    return {
      ...item,
      endDate,
      status,
      completed: status === "completed",
      title: item.title.trim(),
    };
  }
  /** @param {*} items @returns {WorkAgendaItem[]} */
  function validateItems(items) {
    if (items === undefined) return [];
    if (!Array.isArray(items)) throw Error("Invalid agenda collection");
    const seen = new Set();
    return items.map((item) => {
      const clean = validate(item);
      if (seen.has(clean.id)) throw Error("Duplicate agenda identity");
      seen.add(clean.id);
      return clean;
    });
  }
  /** @param {WorkAgendaItem[]} items @param {string} date */
  function forDate(items, date) {
    return items
      .filter((item) => overlaps(item, date, date))
      .sort(compareDayItems);
  }
  function compareDayItems(a, b) {
    return (
      Number(b.allDay) - Number(a.allDay) ||
      a.start.localeCompare(b.start) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id)
    );
  }
  /** Query only requested dates, without expanding potentially years-long spans.
   * @param {WorkAgendaItem[]} items @param {string[]} dates
   * @returns {Map<string, WorkAgendaItem[]>}
   */
  function forDates(items, dates) {
    const keys = [...new Set(dates)].sort();
    const result = new Map(keys.map((date) => [date, []]));
    if (!keys.length) return result;
    const visible = items
      .filter((item) => overlaps(item, keys[0], keys[keys.length - 1]))
      .sort(compareDayItems);
    for (const item of visible) {
      const end = lastDate(item);
      let left = 0,
        right = keys.length;
      while (left < right) {
        const middle = (left + right) >>> 1;
        if (keys[middle] < item.date) left = middle + 1;
        else right = middle;
      }
      for (let index = left; index < keys.length && keys[index] <= end; index++)
        result.get(keys[index]).push(item);
    }
    return result;
  }
  function lastDate(item) {
    const end = item.endDate ?? item.date;
    if (!item.allDay && end > item.date && item.end === "00:00") {
      const date = WorkTimeApp.domain.time.localDate(end);
      date.setDate(date.getDate() - 1);
      return WorkTimeApp.domain.time.dateKey(date);
    }
    return end;
  }
  function overlaps(item, first, last) {
    return item.date <= last && lastDate(item) >= first;
  }
  function segments(items, dates, stableOrder = false) {
    const lanes = [];
    return items
      .filter((item) => overlaps(item, dates[0], dates[dates.length - 1]))
      .sort((a, b) =>
        stableOrder
          ? Number(b.allDay) - Number(a.allDay) ||
            a.start.localeCompare(b.start) ||
            a.createdAt.localeCompare(b.createdAt)
          : a.date.localeCompare(b.date) ||
            lastDate(b).localeCompare(lastDate(a)) ||
            a.start.localeCompare(b.start) ||
            a.id.localeCompare(b.id),
      )
      .map((item) => {
        const start = Math.max(
          0,
          dates.findIndex((date) => date >= item.date),
        );
        let end = dates.findLastIndex((date) => date <= lastDate(item));
        end = Math.max(start, end);
        let lane = lanes.findIndex((occupied) =>
          occupied.every(([left, right]) => end < left || start > right),
        );
        if (lane < 0) {
          lane = lanes.length;
          lanes.push([]);
        }
        lanes[lane].push([start, end]);
        return {
          item,
          start,
          end,
          lane,
          continuesBefore: item.date < dates[0],
          continuesAfter: lastDate(item) > dates[dates.length - 1],
        };
      });
  }
  function move(item, days) {
    if (!Number.isInteger(days)) throw Error("Invalid calendar-day offset");
    const shift = (value) => {
      const date = WorkTimeApp.domain.time.localDate(value);
      date.setDate(date.getDate() + days);
      return WorkTimeApp.domain.time.dateKey(date);
    };
    return validate({
      ...item,
      date: shift(item.date),
      endDate: shift(item.endDate ?? item.date),
    });
  }
  function resizeEnd(item, visibleEndDate) {
    if (
      !WorkTimeApp.domain.time.validDate(visibleEndDate) ||
      visibleEndDate < item.date ||
      (!item.allDay && !validTime(item.end))
    )
      throw Error("Invalid agenda end date");
    let endDate = visibleEndDate;
    if (!item.allDay && item.end === "00:00") {
      const next = WorkTimeApp.domain.time.localDate(visibleEndDate);
      next.setDate(next.getDate() + 1);
      endDate = WorkTimeApp.domain.time.dateKey(next);
    }
    return validate({ ...item, endDate });
  }
  // Expand finite series once. Instances keep stable identities and individual
  // statuses, even after dragging them to another day or restoring a backup.
  const maxOccurrences = 2000;
  const modes = ["daily", "workday", "weekly", "monthly", "ordinal", "yearly"];
  const integer = (n, limit) => Number.isInteger(n) && n >= 1 && n <= limit;
  function validRule(rule) {
    return (
      rule &&
      modes.includes(rule.mode) &&
      integer(rule.interval, 365) &&
      (rule.until
        ? typeof rule.until === "string" &&
          WorkTimeApp.domain.time.validDate(rule.until)
        : integer(rule.count, maxOccurrences)) &&
      (rule.mode !== "weekly" ||
        (Array.isArray(rule.days) &&
          rule.days.length > 0 &&
          rule.days.length <= 7 &&
          rule.days.every((n) => Number.isInteger(n) && n >= 0 && n <= 6))) &&
      (rule.mode !== "ordinal" ||
        (integer(rule.nth, 5) &&
          Number.isInteger(rule.weekday) &&
          rule.weekday >= 0 &&
          rule.weekday <= 6))
    );
  }
  function distance(a, b) {
    return (Date.parse(b) - Date.parse(a)) / 86400000;
  }
  function moveTo(item, date) {
    return move(item, distance(item.date, date));
  }
  function datesFor(first, rule, isWorkday) {
    if (!validRule(rule) || !WorkTimeApp.domain.time.validDate(first))
      throw Error("Invalid recurrence");
    const { localDate, dateKey, validDate } = WorkTimeApp.domain.time;
    const start = localDate(first);
    const dates = [];
    const { mode, interval, until } = rule;
    const limit = until ? maxOccurrences + 1 : rule.count;
    let workIndex = 0;
    for (let step = 0; dates.length < limit; step++) {
      const day = localDate(first);
      if (mode === "monthly" || mode === "ordinal" || mode === "yearly") {
        day.setDate(1);
        day.setMonth(
          start.getMonth() + step * interval * (mode === "yearly" ? 12 : 1),
        );
        if (day.getFullYear() > 9999 || (until && dateKey(day) > until)) break;
        const month = day.getMonth();
        if (mode === "ordinal") {
          day.setDate(
            1 + ((rule.weekday - day.getDay() + 7) % 7) + 7 * (rule.nth - 1),
          );
        } else day.setDate(start.getDate());
        // Skip months without this date (including Feb 29 in ordinary years).
        if (day.getMonth() !== month) continue;
      } else if (mode === "weekly") {
        const weekday = step % 7;
        day.setDate(
          start.getDate() -
            ((start.getDay() + 6) % 7) +
            Math.floor(step / 7) * interval * 7 +
            weekday,
        );
        if (day.getFullYear() > 9999) break;
        if (!rule.days.includes(day.getDay())) continue;
      } else
        day.setDate(start.getDate() + step * (mode === "daily" ? interval : 1));
      const date = dateKey(day);
      if (day.getFullYear() > 9999 || (until && date > until)) break;
      if (date < first) continue;
      if (mode === "workday" && (!isWorkday(date) || workIndex++ % interval))
        continue;
      if (!validDate(date)) throw Error("Invalid occurrence");
      dates.push(date);
    }
    if (
      !dates.length ||
      dates.length > maxOccurrences ||
      (!until && dates.length !== limit)
    )
      throw Error("Invalid recurrence range");
    return dates;
  }
  function members(items, item, scope) {
    if (!item.series || scope === "one") return [item];
    return items
      .filter(
        (other) =>
          other.series?.id === item.series.id &&
          (scope === "all" || other.series.index >= item.series.index),
      )
      .sort((a, b) => a.series.index - b.series.index);
  }
  // Only changes to the effective schedule should rebuild moved or deleted
  // occurrences. The editor retains inactive fields and weekday click order.
  function sameRule(a, b) {
    if (a === b) return true;
    if (
      !a ||
      a.mode !== b.mode ||
      a.interval !== b.interval ||
      (a.until || a.count) !== (b.until || b.count)
    )
      return false;
    if (a.mode === "weekly")
      return (
        a.days.every((day) => b.days.includes(day)) &&
        b.days.every((day) => a.days.includes(day))
      );
    return a.mode !== "ordinal" || (a.nth === b.nth && a.weekday === b.weekday);
  }
  function plan(items, old, candidate, scope, rule, isWorkday, uuid) {
    const original = old?.series;
    if (original && scope === "one")
      return { upsert: [candidate], focus: candidate, remove: [] };
    const targets = old ? members(items, old, scope) : [];
    const delta = old ? distance(old.date, candidate.date) : 0;
    const duration = distance(candidate.date, candidate.endDate);
    function update(entry) {
      if (!entry || entry.id === old?.id) return candidate;
      const next = move(entry, delta);
      for (const key of ["title", "note", "category", "color", "priority"])
        if (candidate[key] !== old[key]) next[key] = candidate[key];
      if (
        ["start", "end", "allDay"].some((key) => old[key] !== candidate[key]) ||
        duration !== distance(old.date, old.endDate ?? old.date)
      ) {
        next.allDay = candidate.allDay;
        next.start = candidate.start;
        next.end = candidate.end;
        next.endDate = moveTo(candidate, next.date).endDate;
      }
      return validate({ ...next, updatedAt: candidate.updatedAt });
    }
    if (original && sameRule(rule, original.rule)) {
      return { upsert: targets.map(update), focus: candidate, remove: [] };
    }
    if (!rule) return { upsert: [candidate], focus: candidate, remove: [] };
    const first = targets.length ? update(targets[0]) : candidate;
    const dates = datesFor(first.date, rule, isWorkday);
    const seriesId = uuid();
    const upsert = dates.map((date, index) => {
      const entry = targets[index];
      const base = entry
        ? update(entry)
        : index === 0
          ? candidate
          : {
              ...candidate,
              id: uuid(),
              createdAt: candidate.updatedAt,
              status: "pending",
              completed: false,
            };
      return validate({
        ...moveTo(base, date),
        series: { id: seriesId, index, rule },
      });
    });
    return {
      upsert,
      focus: upsert.find((item) => item.id === candidate.id) ?? upsert[0],
      remove: targets.slice(dates.length).map((entry) => entry.id),
    };
  }
  function search(
    items,
    {
      text = "",
      from = "",
      to = "",
      status = "",
      category = "",
      priority = "",
    },
  ) {
    if (from && to && from > to) return [];
    const query = text.trim().toLocaleLowerCase();
    return items
      .filter(
        (item) =>
          (!from || lastDate(item) >= from) &&
          (!to || item.date <= to) &&
          (!status || item.status === status) &&
          (!category ||
            (category === " " ? !item.category : item.category === category)) &&
          (!priority || (item.priority ?? "normal") === priority) &&
          (!query ||
            item.title.toLocaleLowerCase().includes(query) ||
            item.note.toLocaleLowerCase().includes(query)),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || compareDayItems(a, b));
  }
  return {
    weekStart,
    datesFor,
    moveTo,
    members,
    plan,
    search,
    validate,
    validateItems,
    forDate,
    forDates,
    lastDate,
    overlaps,
    segments,
    move,
    resizeEnd,
  };
})();
WorkTimeApp.domain.agenda = WorkTimeDomainAgenda;
