"use strict";

// Keep Tab and activation native. Arrow keys move focus without changing the
// selected day, submitting drafts or entering a different calendar view.
WorkTimeApp.ui.calendarKeys = (() => {
  const keys = new Set([
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "Home",
    "End",
  ]);
  const monthStops = new WeakMap();
  const dateOf = (button) =>
    button.dataset.yearDate ||
    button.parentElement.dataset.date ||
    button.parentElement.dataset.previewDate;

  function monthButtons(calendar) {
    const week = calendar.classList.contains("agenda-week-view");
    const agenda = calendar.closest(".agenda-mode");
    const buttons = calendar.querySelectorAll(":scope > .day > .day-select");
    const available = [];
    for (const button of buttons) {
      const day = button.parentElement;
      if (
        button.disabled ||
        button.getAttribute("aria-disabled") === "true" ||
        day.hidden ||
        button.hidden ||
        (week && !day.hasAttribute("data-agenda-week")) ||
        (day.dataset.previewDate && !agenda)
      )
        continue;
      available.push(button);
    }
    return { buttons, available };
  }

  function setStop(calendar, buttons, stop) {
    for (const button of buttons) {
      const index = button === stop ? 0 : -1;
      if (button.tabIndex !== index) button.tabIndex = index;
    }
    monthStops.set(calendar, stop);
  }

  function syncMonth(calendar, selected) {
    const focused = calendar.ownerDocument.activeElement;
    const previous = monthStops.get(calendar);
    // Retained attendance cards have the same visibility and enabled state.
    // Change only the two tab stops, without enumerating a month a second time.
    if (
      selected &&
      previous &&
      calendar.contains(previous) &&
      !calendar.classList.contains("agenda-week-view") &&
      !selected.disabled &&
      selected.getAttribute("aria-disabled") !== "true"
    ) {
      const stop =
        focused?.matches(".day-select") && calendar.contains(focused)
          ? focused
          : selected;
      setStop(calendar, [previous, stop], stop);
      return;
    }
    const { buttons, available } = monthButtons(calendar);
    const stop = available.includes(focused)
      ? focused
      : available.find((button) =>
          button.parentElement.classList.contains("selected"),
        ) ||
        available.find((button) =>
          button.parentElement.classList.contains("today"),
        ) ||
        available.find((button) => button.parentElement.dataset.date) ||
        available[0];
    setStop(calendar, buttons, stop);
  }

  function moveYear(calendar, from, key) {
    // Address one ISO date directly, including leap days and month boundaries.
    const date = new Date(from.dataset.yearDate + "T00:00:00Z");
    const weekday = (date.getUTCDay() + 6) % 7;
    const days = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    };
    const year = date.getUTCFullYear();
    date.setUTCDate(date.getUTCDate() + days[key]);
    if (date.getUTCFullYear() !== year) {
      if (key === "Home") date.setUTCFullYear(year, 0, 1);
      else if (key === "End") date.setUTCFullYear(year, 11, 31);
      else return;
    }
    const next = date.toISOString().slice(0, 10);
    calendar.querySelector(`button[data-year-date="${next}"]:enabled`)?.focus();
  }

  function move(event) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      !keys.has(event.key)
    )
      return;
    const from = event.target.closest(".day-select, [data-year-date]");
    if (!from || from.closest("[hidden], [inert]")) return;
    const calendar = event.currentTarget;
    if (from.dataset.yearDate) {
      event.preventDefault();
      moveYear(calendar, from, event.key);
      return;
    }
    const { available } = monthButtons(calendar);
    const index = available.indexOf(from);
    if (index === -1) return;
    event.preventDefault();
    const direction = ["ArrowLeft", "ArrowUp", "Home"].includes(event.key)
      ? -1
      : 1;
    const date = Date.parse(dateOf(from) + "T00:00:00Z");
    const weekday = (new Date(date).getUTCDay() + 6) % 7;
    let target;
    for (let i = index + direction; available[i]; i += direction) {
      const next = available[i];
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        target = next;
        break;
      }
      const days = (Date.parse(dateOf(next) + "T00:00:00Z") - date) / 86400000;
      if (event.key === "Home" || event.key === "End") {
        if (weekday + days < 0 || weekday + days > 6) break;
        target = next;
      } else if (days % 7 === 0) {
        target = next;
        break;
      }
    }
    if (!target) return;
    setStop(calendar, available, target);
    target.focus();
  }

  return { syncMonth, move };
})();
