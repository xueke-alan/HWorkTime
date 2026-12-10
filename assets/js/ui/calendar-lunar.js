"use strict";
WorkTimeApp.ui.calendarLunarLabel = (() => {
  const lunarCache = new WeakMap();
  function lunarLabel(date, lunarFor) {
    if (!lunarFor) return "";
    let years = lunarCache.get(lunarFor);
    if (!years) lunarCache.set(lunarFor, (years = new Map()));
    const year = date.slice(0, 4);
    let dates = years.get(year);
    if (!dates) {
      dates = new Map();
      years.set(year, dates);
      if (years.size > 5) years.delete(years.keys().next().value);
    }
    let parts = dates.get(date);
    if (parts === undefined) {
      try {
        const lunar = lunarFor(date);
        parts = {
          month: lunar.getMonth(),
          day: lunar.getDay(),
          monthName: lunar.getMonthInChinese().replace(/^[闰閏]/, ""),
          dayName: lunar.getDayInChinese(),
        };
      } catch {
        parts = null;
      }
      dates.set(date, parts);
    }
    if (!parts) return "";
    if (!WorkTimeApp.i18n.config.cjk)
      return "L" + Math.abs(parts.month) + "/" + parts.day;
    return parts.day === 1
      ? (parts.month < 0 ? WorkTimeApp.i18n.t("yearView.leapMonth") : "") +
          parts.monthName +
          "月"
      : parts.dayName;
  }
  return lunarLabel;
})();
