"use strict";
/** observations domain. No DOM or storage access. Loaded as an ordered classic script for file://. */
const WorkTimeDomainObservations = (() => {
  const { pad, localDate, validDate, timeMin } = WorkTimeApp.domain.time;
  const dateHeader = /^(\d{1,2})[\/-](\d{1,2})$/,
    weekdayLine = /^(周|星期)[一二三四五六日天]$/,
    offLine = /^[-—–]{2,}$/,
    timeLikeLine = /^\d{1,3}\s*[:：]\s*\d{1,3}(?:\s*[:：]\s*\d{1,3})?$/;
  function textLines(raw) {
    return raw
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
  /** Preserve recognizable evidence, including rejected date blocks, without page noise. */
  function compactOAText(raw) {
    const lines = [];
    let inBlock = false;
    for (const line of textLines(raw)) {
      if (dateHeader.test(line)) {
        inBlock = true;
        lines.push(line);
      } else if (
        inBlock &&
        (weekdayLine.test(line) ||
          timeMin(line) !== null ||
          offLine.test(line) ||
          timeLikeLine.test(line))
      )
        lines.push(line);
    }
    return lines.join("\n");
  }
  const compactRecord = (record) => ({
    ...record,
    raw: compactOAText(record.raw),
  });
  function compactImport(log) {
    return {
      ...log,
      sources: log.sources.map(compactRecord),
      records: log.records.map(compactRecord),
    };
  }
  /** Only raw text changes; accepted observations remain authoritative. Input is untouched. */
  function compactOAState(state) {
    return {
      ...state,
      days: Object.fromEntries(
        Object.entries(state.days).map(([date, day]) => [
          date,
          day.oa ? { ...day, oa: compactRecord(day.oa) } : day,
        ]),
      ),
      imports: state.imports.map(compactImport),
    };
  }
  /** Match accepted rows and preserved evidence in order, apart from batch identity. */
  function importKey(log) {
    const { id, at, ...details } = compactImport(log);
    return JSON.stringify(details, (_, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, value[key]]),
          )
        : value,
    );
  }
  function recentImports(imports) {
    return imports
      .slice()
      .reverse()
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }
  /** Build monthly logs from accepted records only. Never replay raw evidence.
   * @param {WorkImportLog[]} imports
   */
  function mergeImportsByMonth(imports) {
    const ordered = imports
      .map((log, position) => ({ log, position }))
      .sort(
        (a, b) =>
          Date.parse(a.log.at) - Date.parse(b.log.at) ||
          a.position - b.position,
      );
    /** @type {Map<string, {header:WorkImportLog,winners:Map<string,{log:WorkImportLog,index:number,sourceIndex:number}>}>} */
    const months = new Map();
    for (const { log } of ordered)
      log.records.forEach((record, index) => {
        const month = record.date.slice(0, 7);
        if (!months.has(month))
          months.set(month, { header: log, winners: new Map() });
        const group = months.get(month);
        group.header = log;
        const sourceIndex = log.sources.findIndex(
          (source) =>
            source.name === record.source && source.raw.includes(record.raw),
        );
        group.winners.set(record.date, { log, index, sourceIndex });
      });
    const occupied = new Set(imports.map((log) => log.id));
    return [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, { header, winners }]) => {
        const origins = [...winners.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, origin]) => origin);
        const singleMonth = header.records.every((record) =>
          record.date.startsWith(month + "-"),
        );
        let id = header.id;
        if (!singleMonth) {
          id += ":month:" + month;
          while (occupied.has(id)) id += ":merged";
        }
        occupied.add(id);
        const records = origins.map(({ log, index }) => {
          const record = { ...log.records[index] };
          delete record.importId;
          return record;
        });
        const sources = origins.map(({ log, index, sourceIndex }) => ({
          ...log.sources[sourceIndex],
          name: log.records[index].source,
          raw: log.records[index].raw,
        }));
        const log = {
          ...header,
          id,
          year: Number(month.slice(0, 4)),
          records,
          sources,
          count: records.length,
        };
        delete log._lazy;
        return { log, origins, headerId: header.id };
      })
      .sort(
        (a, b) =>
          Date.parse(a.log.at) - Date.parse(b.log.at) ||
          a.log.records[0].date.localeCompare(b.log.records[0].date),
      );
  }
  function redundantImports(imports, canRemove) {
    const byTime = recentImports(imports);
    const position = new Map(imports.map((log, index) => [log.id, index]));
    const previous = new Map();
    const redundant = new Map();
    for (const [index, log] of byTime.entries()) {
      const key = importKey(log);
      const newer = previous.get(key);
      if (newer && canRemove(log)) {
        const records = new Map(log.records.map((row) => [row.date, row]));
        const interrupts = (entry) =>
          entry.records.some(
            (row) =>
              records.has(row.date) &&
              mergeObservation(records.get(row.date), row).code !== "DUPLICATE",
          );
        const a = position.get(newer.log.id),
          b = position.get(log.id);
        // Protect both chronological corrections and the existing delete/replay order.
        if (
          !byTime.slice(newer.index + 1, index).some(interrupts) &&
          !imports.slice(Math.min(a, b) + 1, Math.max(a, b)).some(interrupts)
        ) {
          redundant.set(log.id, newer.log.id);
          continue;
        }
      }
      previous.set(key, { log, index });
    }
    return redundant;
  }
  function parseText(raw, year, source = "粘贴文本", referenceDate = null) {
    const warnings = [],
      records = [];
    if (!Number.isInteger(year) || year < 1900 || year > 9999)
      return { records, warnings: ["年份必须为 1900–9999 的整数。"] };
    const lines = textLines(raw);
    let block = null;
    function finish() {
      if (!block) return;
      const suffix = "-" + pad(block.month) + "-" + pad(block.day);
      let k = year + suffix;
      // Only infer recent past dates; historical parsing without an anchor stays stable.
      if (
        validDate(referenceDate) &&
        referenceDate.startsWith(year + "-") &&
        validDate(k) &&
        k > referenceDate
      ) {
        const previous = year - 1 + suffix;
        const age =
          (Date.parse(referenceDate + "T12:00:00Z") -
            Date.parse(previous + "T12:00:00Z")) /
          86400000;
        if (validDate(previous) && age >= 0 && age <= 31) {
          k = previous;
          warnings.push(
            source + "：" + k + " 已按近期跨年记录推断，请确认年份。",
          );
        } else {
          warnings.push(
            source + "：" + k + " 晚于导入当天，年份无法可靠推断，请核查。",
          );
        }
      }
      if (!validDate(k)) {
        warnings.push(source + "：无效日期 " + block.month + "/" + block.day);
        return;
      }
      const weekday = block.lines.find((x) => weekdayLine.test(x));
      if (weekday) {
        const w = "日一二三四五六"[localDate(k).getDay()];
        if (!weekday.endsWith(w) && !(w === "日" && weekday.endsWith("天")))
          warnings.push(
            source + "：" + k + " 的星期与文本不一致，请检查年份。",
          );
      }
      const times = block.lines.filter((x) => timeMin(x) !== null),
        off = block.lines.some((x) => offLine.test(x));
      if (times.length > 2) {
        warnings.push(
          source + "：" + k + " 有超过两次打卡，需手动核查；该日未导入。",
        );
        return;
      }
      if (!times.length && !off) {
        warnings.push(source + "：" + k + " 未识别到打卡或 --，该日未导入。");
        return;
      }
      const record = {
        date: k,
        start: times[0] || "",
        end: times[1] || "",
        nextDay: false,
        status:
          times.length === 2 ? "complete" : times.length ? "pending" : "off",
        source,
        raw: [block.header, ...block.lines].join("\n"),
      };
      if (times.length === 2 && timeMin(times[1]) < timeMin(times[0])) {
        record.status = "pending";
        warnings.push(
          source + "：" + k + " 下班早于上班，请在当天勾选“次日下班”后补录。",
        );
      }
      if (off && times.length)
        warnings.push(source + "：" + k + " 同时含 -- 与打卡，以打卡为准。");
      records.push(record);
    }
    for (const line of lines) {
      const m = dateHeader.exec(line);
      if (m) {
        finish();
        block = {
          month: Number(m[1]),
          day: Number(m[2]),
          header: line,
          lines: [],
        };
      } else if (block) block.lines.push(line);
    }
    finish();
    if (!records.length && !warnings.length)
      warnings.push(source + "：未识别到 MM/DD 日期记录。");
    return { records, warnings };
  }
  /** @returns {WorkObservationMerge} Stable semantics; presentation owns labels. */
  function mergeObservation(old, incoming) {
    if (!old) return { record: incoming, code: "ADDED" };
    if (
      ["start", "end", "nextDay", "status"].every((k) => old[k] === incoming[k])
    )
      return { record: old, code: "DUPLICATE" };
    if (old.status === "complete" && incoming.status !== "complete")
      return { record: old, code: "KEEP_COMPLETE" };
    if (old.status === "complete" && incoming.status === "complete")
      return { record: incoming, code: "COMPLETE_CONFLICT", conflict: true };
    if (incoming.status === "complete")
      return { record: incoming, code: "COMPLETED" };
    if (old.start && !incoming.start)
      return { record: old, code: "KEEP_START" };
    return { record: incoming, code: "UPDATED" };
  }
  function applyObservation(state, record, importId) {
    const day = state.days[record.date] || (state.days[record.date] = {});
    const result = mergeObservation(day.oa, record);
    if (result.record !== day.oa) day.oa = { ...result.record, importId };
    return result;
  }
  function importRecords(log) {
    return log.records;
  }
  function datesForImport(state, id) {
    return Object.keys(state.days).filter(
      (date) => state.days[date].oa?.importId === id,
    );
  }
  function deleteImport(state, id, dates = datesForImport(state, id)) {
    if (!state.imports.some((log) => log.id === id))
      return { removed: false, affected: 0, restored: 0, cleared: 0 };
    const remaining = state.imports.filter((log) => log.id !== id);
    const affected = new Set(dates);
    const rebuilt = {};
    if (affected.size)
      for (const log of remaining)
        for (const record of importRecords(log)) {
          if (!affected.has(record.date)) continue;
          const result = mergeObservation(rebuilt[record.date], record);
          if (result.record !== rebuilt[record.date])
            rebuilt[record.date] = { ...result.record, importId: log.id };
        }
    const result = { removed: true, affected: 0, restored: 0, cleared: 0 };
    for (const date of affected) {
      const day = state.days[date];
      result.affected++;
      if (rebuilt[date]) {
        day.oa = rebuilt[date];
        result.restored++;
      } else {
        delete day.oa;
        result.cleared++;
      }
      if (
        !day.oa &&
        !day.actual &&
        !day.estimate &&
        !day.draft &&
        !day.kind &&
        !day.leaveMinutes &&
        !day.note &&
        !day.plannedOvertime
      )
        delete state.days[date];
    }
    state.imports = remaining;
    return result;
  }
  return {
    compactOAText,
    compactOAState,
    importKey,
    recentImports,
    mergeImportsByMonth,
    redundantImports,
    parseText,
    mergeObservation,
    applyObservation,
    importRecords,
    datesForImport,
    deleteImport,
  };
})();

WorkTimeApp.domain.observations = WorkTimeDomainObservations;
