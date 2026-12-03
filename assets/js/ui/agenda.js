"use strict";
/** Agenda presentation and interactions, using the application's shared persistence owner. */
WorkTimeApp.ui.createAgenda = function ({
  model,
  application,
  backupSource,
  actions,
  clock,
  element: $,
  escape: esc,
  document,
  window,
  yearViewToggle,
  renderYearDisplay,
  renderContextToolbar,
  finishContextToolbar,
  loadAgendaStyle,
}) {
  const { isDevelopmentEnabled } = WorkTimeApp;
  const rules = WorkTimeApp.domain.agenda;
  const statuses = ["pending", "completed", "in-progress", "cancelled"];
  const statusLabel = (status) =>
    t(
      {
        pending: "statusPending",
        completed: "statusCompleted",
        "in-progress": "statusInProgress",
        cancelled: "statusCancelled",
      }[status],
    );
  const scope = new AbortController();
  const workspace = document.querySelector(".workspace");
  const editor = document.querySelector(".workspace > .editor");
  function changeSidebar(page, commit, ready) {
    const motion = WorkTimeApp.ui.rightSidebarMotion;
    const prepare =
      ready ?? (page === "agendaForm" && !formOpen ? loadEditor() : undefined);
    if (!motion) {
      const waiting = typeof prepare === "function" ? prepare() : prepare;
      return waiting?.then
        ? waiting.then((result) => result !== false && commit())
        : waiting !== false && commit();
    }
    return motion.run(page, commit, {
      refresh: page === "agendaForm",
      ready: prepare,
      valid: () => !disposed,
    });
  }
  const t = (key, values) => WorkTimeApp.i18n.t("agenda." + key, values);
  let active = false,
    formOpen = false,
    auxiliaryOpen = false,
    listScroll = 0,
    returnFocus = null,
    disposed = false,
    busy = false,
    editingId = null,
    pendingCreateId = null,
    deletedAgenda = null,
    baseline = "",
    renderedDateHeader = "",
    weekView = 0,
    weekTransition = null,
    weekNavigation = null,
    weekLabelNode = null,
    weekLabelText = "",
    weekLabelExit = null,
    weekLabelReveal = null;
  const viewStorageKey = "worktime.calendarView";
  const dayKindLabels = new WeakMap();
  let workdaysOnly = false;
  let showAllForMode = false;
  let modeSequence = null;
  let deferredAgendaSidebar = null;
  let pendingWeekModeContent = null;
  let monthModeTransition = null;
  let monthModeWanted = null;
  let monthModeTask = null;
  let changeAgendaMode;
  let weekSequence = null;
  let lastSavedView = null;
  try {
    const raw = window.localStorage.getItem(viewStorageKey);
    const saved = JSON.parse(raw);
    if (
      saved &&
      ["attendance", "agenda"].includes(saved.mode) &&
      [0, 1, 2, 3].includes(saved.weeks)
    ) {
      active = saved.mode === "agenda" && isDevelopmentEnabled();
      weekView = saved.weeks;
      workdaysOnly = saved.workdaysOnly === true;
      model.analysisMode = saved.analysis === true;
      if (model.analysisMode) active = false;
      lastSavedView = raw;
    }
  } catch {}
  function rememberView() {
    try {
      const saved = JSON.stringify({
        mode: active ? "agenda" : "attendance",
        weeks: weekView,
        analysis: model.analysisMode,
        workdaysOnly,
      });
      if (saved === lastSavedView) return;
      window.localStorage.setItem(viewStorageKey, saved);
      lastSavedView = saved;
    } catch {}
  }
  const make = (tag, id, className, parent) => {
    const node = WorkTimeApp.ui.native.createElement(tag);
    node.id = id;
    node.className = className;
    parent.append(node);
    return node;
  };
  const modes = make(
    "div",
    "agendaModes",
    "agenda-modes calendar-view-button-group",
    document.querySelector(".month-controls"),
  );
  $("analysisToggle").after(modes);
  modes.innerHTML =
    '<button data-ui="button" type="button" id="agendaMode" class="ui-button icon-only" data-action-hint aria-pressed="false" aria-controls="calendar agendaEditor"><svg class="ui-icon" aria-hidden="true"><use href="#icon-event-note"/></svg></button>';
  WorkTimeApp.ui.native.upgradeButtons(modes, "#agendaMode", {}, scope.signal);
  WorkTimeApp.ui.native.setGroup(modes, { inline: true });
  modes.prepend($("analysisToggle"));
  const agendaMode = $("agendaMode");
  agendaMode.hidden = !isDevelopmentEnabled();
  const modesRegion = document.createElement("div");
  modesRegion.className = "agenda-toolbar-region agenda-modes-region";
  const modesDivider = document.createElement("span");
  modesDivider.className = "agenda-toolbar-divider";
  modesDivider.setAttribute("aria-hidden", "true");
  modes.before(modesRegion);
  modesRegion.append(modesDivider, modes);
  let modesHidden = null;
  let modesAnimations = [];
  const modesObserver = new MutationObserver(renderModes);
  modesObserver.observe($("batchToggle"), {
    attributes: true,
    attributeFilter: ["aria-pressed"],
  });
  const viewToggle = document.createElement("div");
  viewToggle.id = "agendaViewToggle";
  viewToggle.setAttribute("data-workspace-function", "agenda");
  viewToggle.hidden = true;
  let renderedAgendaDisplay;
  function renderAgendaDisplay() {
    const value = weekSequence?.weeks ?? weekView;
    const key = `${value}:${busy}:${WorkTimeApp.i18n.language}`;
    if (key === renderedAgendaDisplay) return;
    WorkTimeApp.ui.workspaceViews.AgendaDisplay(viewToggle, {
      value,
      disabled: busy,
      onChange: switchWeek,
    });
    renderedAgendaDisplay = key;
  }
  const toolbarSlot = $("batchToggle").closest(".agenda-toolbar-slot");
  const toolbarRegion = toolbarSlot.closest(".workspace-context-actions");
  const toolbarControls = {
    attendance: $("batchToggle"),
    year: yearViewToggle,
    agenda: viewToggle,
    analysis: null,
  };
  toolbarSlot.append(viewToggle);
  const calendar = $("calendar");
  const weekdays = calendar.previousElementSibling;
  const weekdayLabels = [
    ...weekdays.querySelectorAll(":scope > [data-weekday]"),
  ];
  // Optional controls must never become an eighth item in the weekday grid.
  const workdaySwitchHost = document.createElement("div");
  workdaySwitchHost.className = "agenda-workday-control";
  workdaySwitchHost.hidden = true;
  workdaySwitchHost.inert = true;
  weekdays.append(workdaySwitchHost);
  const workdaySwitch = (() => {
    let button = WorkTimeApp.ui.native.createElement("button");
    button.type = "button";
    button.id = "agendaWorkdaysOnly";
    button.className = "agenda-workday-switch";
    button.hidden = true;
    button.innerHTML =
      '<svg class="ui-icon" aria-hidden="true"><use href="#icon-right-panel-close"/></svg>';
    button.setAttribute("role", "switch");
    button.setAttribute("aria-controls", "calendar");
    workdaySwitchHost.append(button);
    WorkTimeApp.ui.native.upgradeButtons(
      workdaySwitchHost,
      "#agendaWorkdaysOnly",
      {},
      scope.signal,
    );
    button = $("agendaWorkdaysOnly");
    button.addEventListener(
      "click",
      () => {
        if (!active || weekView !== 1 || busy || weekSequence || modeSequence)
          return;
        void changeWeekdayColumns(() => {
          workdaysOnly = !workdaysOnly;
        });
      },
      { signal: scope.signal },
    );
    return button;
  })();
  let workdaySwitchVisible = null;
  let workdaySwitchMotion = null;
  let agendaDrag = null;
  model.agendaViewWeeks = active ? weekView : 0;
  model.agendaViewAnchor = model.selected;
  const motion = WorkTimeApp.ui.motion;
  const calendarMotion = motion.calendar;
  const animationCompat = WorkTimeApp.ui.animationCompat;
  const outgoing = new Map();
  const incoming = new Map();
  const chipSignatures = new WeakMap();
  const transferChips = new Map();
  const { updateMarkup, updateCompletion } =
    WorkTimeApp.ui.createAgendaCardRenderer({
      document,
      transferChips,
      chipSignatures,
    });
  const { captureAgendaEdge, weekendChipPlans, weekToFortnightChipPlans } =
    WorkTimeApp.ui.createAgendaChipMotion({ calendar, document });
  const snapshotScroll = new WeakMap();
  const renderedContents = new Map();
  let renderedAgendaIds = new Set();
  let dateItemsSource = null,
    dateItemsKey = "",
    dateItems = new Map(),
    monthItems = [];
  let preparedMonth = null;
  let preparedMonthUsesLanes = false;
  let pendingGroupsSource, pendingGroupsDate, pendingGroups;
  const observedHosts = new Set();
  const fitSizes = new WeakMap();
  let fittedHosts = new WeakSet();
  let fitFrame = null;
  const dirtyFitHosts = new Set();
  function scheduleMonthFit() {
    if (disposed || fitFrame !== null) return;
    fitFrame = window.requestAnimationFrame(() => {
      fitFrame = null;
      const hosts = [...dirtyFitHosts];
      dirtyFitHosts.clear();
      if (!monthModeTransition?.staging) fitMonthCards(hosts);
    });
  }
  const contentObserver = new window.ResizeObserver((entries) => {
    if (!active || weekView) return;
    for (const {
      target,
      contentRect: { width, height },
    } of entries) {
      if (!width || !height) continue;
      const size = `${width}x${height}`;
      const previous = fitSizes.get(target);
      fitSizes.set(target, size);
      if (
        previous === size ||
        (previous === undefined && fittedHosts.has(target))
      )
        continue;
      fittedHosts.delete(target);
      preparedMonth = null;
      dirtyFitHosts.add(target);
    }
    if (dirtyFitHosts.size) scheduleMonthFit();
  });
  function invalidateMonthFit() {
    preparedMonth = null;
    fittedHosts = new WeakSet();
    for (const host of observedHosts) dirtyFitHosts.add(host);
    if (active && !weekView && dirtyFitHosts.size) scheduleMonthFit();
  }
  document.fonts?.ready.then(invalidateMonthFit);
  document.fonts?.addEventListener("loadingdone", invalidateMonthFit, {
    signal: scope.signal,
  });
  let switchingMode = false;
  let preparingWeekLayout = false;
  let movingAgenda = false;
  let completingAgenda = null;
  let memoDirty = false,
    memoSaving = false,
    memoStatus = "",
    memoSavePromise = null;
  const contentSelector =
    ":scope > :is(.daytime, .dayhours, .day-footer, .agenda-card-items):not(.agenda-content-outgoing)";
  const canAnimate = () =>
    !disposed && !document.hidden && !WorkTimeApp.i18n.changing;
  function stopOutgoing(card) {
    for (const entry of outgoing.get(card) || []) {
      entry.animation.cancel();
      entry.node.remove();
    }
    outgoing.delete(card);
  }
  function finishTransitions(event, preserveModeSequence = false) {
    if (event?.type === "resize") {
      invalidateMonthFit();
      agendaLayout?.invalidateMonth();
    }
    if (!preserveModeSequence) {
      finishMonthMode(!event || disposed);
      pendingWeekModeContent = null;
      delete calendar.dataset.agendaContentPending;
    }
    const pendingMode = !preserveModeSequence && modeSequence;
    const pendingWeek = !preserveModeSequence && weekSequence;
    if (pendingWeek) weekSequence = null;
    if (pendingMode) modeSequence = null;
    if (disposed || !canAnimate() || event?.type === "resize") {
      finishWorkdaySwitchMotion();
      stopModesMotion();
    }
    agendaDrag?.cancel();
    timetable?.cancel();
    timetable?.setContentHidden(false);
    stopIncoming();
    agendaLayout?.stop();
    agendaLayout?.settleText();
    finishWeekLabelExit();
    weekLabelReveal?.cancel();
    weekLabelReveal = null;
    finishWeekNavigation();
    for (const card of outgoing.keys()) stopOutgoing(card);
    finishWeekTransition();
    settleDrawer();
    motion?.stop(weekLabelNode?.querySelector(".summary-number"));
    if (weekLabelNode) WorkTimeApp.ui.numbers.settle(weekLabelNode);
    if (pendingWeek) {
      showAllForMode = false;
      weekView = pendingWeek.weeks;
      model.agendaViewWeeks = active ? weekView : 0;
    }
    if (pendingMode || pendingWeek) {
      // Settle the current layout before changing its date set; timetable
      // cleanup still reads the schedules belonging to that layout.
      showAllForMode = false;
      setActive(pendingMode ? pendingMode.target : active);
      if (!disposed) actions.render();
    }
  }
  function finishWeekNavigation() {
    if (!weekNavigation) return;
    weekNavigation = null;
    actions.finishCalendarNavigation();
  }
  function navigateAgenda(date, retainSelection = true) {
    if (formOpen) {
      if (!canLeaveForm()) return;
      return changeSidebar("agendaDayDetails", () => {
        discardForm();
        navigateAgenda(date, retainSelection);
        actions.render();
      });
    }
    if (!leaveForm()) return;
    const previous = weekView ? weekDates()[0] : model.month;
    const next = WorkTimeApp.domain.time.localDate(date);
    next.setDate(next.getDate() - ((next.getDay() + 6) % 7));
    const start = weekView
      ? WorkTimeApp.domain.time.dateKey(next)
      : date.slice(0, 7);
    finishTransitions();
    actions.finishCalendarNavigation();
    const navigation = {};
    actions.animateCalendarNavigation(
      start === previous ? 0 : start > previous ? 1 : -1,
      () => {
        switchingMode = true;
        try {
          select(date, false, true, retainSelection);
        } finally {
          switchingMode = false;
        }
        motion?.stop(calendar.querySelector(".selected"));
        weekNavigation = navigation;
      },
      () => {
        if (weekNavigation !== navigation) return;
        weekNavigation = null;
        timetable.setContentHidden(false);
      },
      { axis: weekView === 1 ? "x" : "y" },
    );
  }
  function captureContent(card, selector = contentSelector) {
    stopOutgoing(card);
    if (!canAnimate()) return [];
    const bounds = card.getBoundingClientRect();
    return [...card.querySelectorAll(selector)].flatMap((element) => {
      const style = window.getComputedStyle(element);
      if (style.display === "none" || !element.textContent.trim()) return [];
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return [];
      const node = element.cloneNode(true);
      // Outgoing content is a short-lived visual snapshot, never an interactive copy.
      for (const child of [node, ...node.querySelectorAll("*")]) {
        child.removeAttribute("id");
        for (const attribute of [...child.attributes])
          if (attribute.name.startsWith("data-"))
            child.removeAttribute(attribute.name);
      }
      node.classList.add("agenda-content-outgoing");
      node.inert = true;
      node.setAttribute("aria-hidden", "true");
      // The outgoing layer outlives its source mode. Preserve the layout that
      // mode supplied so a flex column cannot become a row during its exit.
      for (const property of [
        "box-sizing",
        "flex-direction",
        "flex-wrap",
        "align-items",
        "align-content",
        "justify-content",
        "gap",
        "padding",
        "border",
        "font",
        "color",
        "line-height",
        "white-space",
        "overflow",
        "text-overflow",
      ])
        node.style.setProperty(property, style.getPropertyValue(property));
      Object.assign(node.style, {
        position: "absolute",
        display: style.display,
        margin: "0",
        left: rect.left - bounds.left - card.clientLeft + "px",
        top: rect.top - bounds.top - card.clientTop + "px",
        width: rect.width + "px",
        height: rect.height + "px",
        minWidth: "0",
        maxWidth: "none",
        minHeight: "0",
        maxHeight: "none",
        flex: "none",
        opacity: style.opacity,
        transform: "none",
        pointerEvents: "none",
        zIndex: "4",
      });
      snapshotScroll.set(node, {
        top: element.scrollTop,
        left: element.scrollLeft,
      });
      // Week lanes live outside day cards and have independent scroll positions.
      const lanes = element.querySelectorAll(".agenda-week-lane");
      node.querySelectorAll(".agenda-week-lane").forEach((lane, index) => {
        snapshotScroll.set(lane, {
          top: lanes[index].scrollTop,
          left: lanes[index].scrollLeft,
        });
      });
      return [node];
    });
  }
  function stopIncoming() {
    for (const animation of incoming.values()) animation.cancel();
    incoming.clear();
  }
  function revealIncoming(
    element,
    delay = 0,
    slide = true,
    duration = calendarMotion.contentDuration,
    opacity = 0,
  ) {
    if (!element || !canAnimate()) return;
    incoming.get(element)?.cancel();
    motion?.stop(element);
    const animation = animationCompat.animate(
      element,
      [
        { opacity, ...(slide ? { transform: "translateX(-6px)" } : {}) },
        { opacity: 1, ...(slide ? { transform: "none" } : {}) },
      ],
      {
        duration,
        delay,
        easing: calendarMotion.easing,
        fill: "both",
      },
    );
    incoming.set(element, animation);
    animation.finished.then(() => {
      if (incoming.get(element) !== animation) return;
      incoming.delete(element);
      animation.cancel();
    });
    return animation.finished;
  }
  function visibleContent(card) {
    return [...card.querySelectorAll(contentSelector)].filter(
      (element) =>
        element.textContent.trim() &&
        window.getComputedStyle(element).display !== "none",
    );
  }
  function revealAgendaCards(delay = 120, slide = true) {
    if (!active || !canAnimate()) return;
    for (const host of calendar.querySelectorAll(
      ".agenda-card-items, :scope > .agenda-week-layers:not(.agenda-content-outgoing)",
    ))
      if (host.querySelector(".agenda-chip"))
        revealIncoming(host, delay, slide);
  }
  function revealAgendaPage() {
    revealAgendaCards();
    revealTimeContent();
  }
  function revealTimeContent() {
    timetable.setContentHidden(false);
    for (const content of calendar.querySelectorAll(".timetable-scroll"))
      revealIncoming(content, 0, false);
  }
  function revealContent(
    card,
    snapshots,
    delay = snapshots.length ? 120 : 0,
    elements = visibleContent(card),
    timing = null,
  ) {
    if (!canAnimate()) return;
    stopOutgoing(card);
    for (const element of elements)
      // Fade date labels within their fixed CSS line boxes.
      revealIncoming(
        element,
        delay,
        !timing && !element.matches(".daykind"),
        timing?.enterDuration,
      );
    const entries = snapshots.map((node) => {
      // A full week can be taller than the destination month. Clip the visual
      // copy in a stationary viewport so neither its old size nor its horizontal
      // exit transform contributes to the calendar's scrollable overflow.
      const exitRoot = card === calendar ? document.createElement("div") : node;
      if (exitRoot !== node) {
        exitRoot.className = "agenda-mode-exit-clip";
        exitRoot.inert = true;
        exitRoot.setAttribute("aria-hidden", "true");
        exitRoot.append(node);
      }
      card.append(exitRoot);
      for (const element of [
        node,
        ...node.querySelectorAll(".agenda-week-lane"),
      ]) {
        const scroll = snapshotScroll.get(element);
        element.scrollTop = scroll.top;
        element.scrollLeft = scroll.left;
      }
      const opacity = Number(node.style.opacity);
      node.style.opacity = "0";
      return {
        node: exitRoot,
        animation: animationCompat.animate(
          node,
          [
            { opacity, transform: "none" },
            { opacity: 0, transform: timing ? "none" : "translateX(6px)" },
          ],
          {
            duration:
              timing?.leaveDuration ?? calendarMotion.contentLeaveDuration,
            easing: "ease-out",
            fill: "both",
          },
        ),
      };
    });
    if (!entries.length) return;
    outgoing.set(card, entries);
    Promise.all(entries.map((entry) => entry.animation.finished)).then(() => {
      if (outgoing.get(card) === entries) {
        for (const entry of entries) entry.node.remove();
        outgoing.delete(card);
      }
    });
  }
  document.addEventListener(
    "visibilitychange",
    (event) => {
      if (document.hidden) finishTransitions(event);
    },
    { signal: scope.signal },
  );
  const dayCards = () => [...calendar.querySelectorAll(":scope > .day")];
  const cardDate = (card) => card.dataset.date || card.dataset.previewDate;
  function fitMonthCards(targets = observedHosts) {
    if (
      disposed ||
      !active ||
      weekView ||
      weekTransition ||
      preparingWeekLayout
    )
      return;
    const hosts = [...targets]
      .filter((host) => !fittedHosts.has(host))
      .map((host) => ({
        host,
        chips: [...host.querySelectorAll(":scope > .agenda-chip")],
        more: host.querySelector(".agenda-more"),
      }))
      .filter(({ chips, more }) => chips.length && more);
    // Reveal, measure and fit the entire calendar in phases, never per card.
    for (const { chips, more } of hosts) {
      for (const chip of chips) if (chip.hidden) chip.hidden = false;
      if (!more.hidden) more.hidden = true;
    }
    // Use layout height, which is independent of the date card's transform.
    const height = (node) =>
      parseFloat(window.getComputedStyle(node).height) || node.offsetHeight;
    const measurements = hosts
      .map((entry) => ({
        ...entry,
        gap: parseFloat(window.getComputedStyle(entry.host).rowGap) || 0,
        available: entry.host.clientHeight,
        heights: entry.chips.map(height),
      }))
      .filter(({ available }) => available > 0);
    const overflowing = measurements.filter(
      ({ heights, available, gap }) =>
        heights.reduce((sum, height) => sum + height, 0) +
          gap * (heights.length - 1) >
        available + 0.5,
    );
    for (const { host } of measurements) fittedHosts.add(host);
    for (const { more, chips } of overflowing) {
      const label = WorkTimeApp.i18n.number(chips.length) + "+";
      if (more.textContent !== label) more.textContent = label;
      more.hidden = false;
    }
    const reserves = overflowing.map(({ more }) => height(more));
    overflowing.forEach(({ chips, more, heights, available, gap }, index) => {
      let used = 0,
        count = 0;
      for (const height of heights) {
        if (used + height + gap + reserves[index] > available + 0.5) break;
        used += height + gap;
        count++;
      }
      const hiddenCount = chips.length - count;
      const label = WorkTimeApp.i18n.number(hiddenCount) + "+";
      if (more.textContent !== label) more.textContent = label;
      const ariaLabel = t("more", { count: hiddenCount });
      if (more.getAttribute("aria-label") !== ariaLabel)
        more.setAttribute("aria-label", ariaLabel);
      chips.forEach((chip, index) => {
        const hidden = index >= count;
        if (chip.hidden !== hidden) chip.hidden = hidden;
      });
    });
  }
  function weekDates(weeks = weekView || 1) {
    const start = WorkTimeApp.domain.time.localDate(model.agendaViewAnchor);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return Array.from({ length: weeks * 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(date.getDate() + index);
      return WorkTimeApp.domain.time.dateKey(date);
    });
  }
  function visibleWeekDates(weeks = 1) {
    return weekDates(weeks).filter((date) => {
      if (weeks !== 1 || !workdaysOnly || showAllForMode) return true;
      const day = model.state.days[date] || {};
      if (
        WorkTimeApp.domain.calendar.calendarInfo(date, day).work ||
        (day.plannedOvertime && date >= model.today)
      )
        return true;
      const schedule = WorkTimeApp.domain.schedule.scheduleForDate(
        model.state,
        date,
      );
      return (
        WorkTimeApp.domain.records.calculate(date, day, schedule, true)
          .minutes > 0
      );
    });
  }
  function finishWeekLabelExit() {
    if (!weekLabelExit) return;
    const animation = weekLabelExit;
    weekLabelExit = null;
    animation.cancel();
    weekLabelNode.hidden = true;
    $("monthTitle").classList.remove("has-week-label");
    $("monthTitle").style.removeProperty("--week-label-width");
  }
  function updateWeekLabel() {
    const title = $("monthTitle");
    const shown = active && weekView > 0;
    if (!shown) {
      if (weekLabelExit) return;
      if (weekLabelNode) {
        weekLabelReveal?.cancel();
        weekLabelReveal = null;
        WorkTimeApp.ui.numbers.settle(weekLabelNode);
        if (active && switchingMode && !weekLabelNode.hidden && canAnimate()) {
          weekLabelText = "";
          title.classList.remove("has-week-label");
          const animation = animationCompat.animate(
            weekLabelNode.lastElementChild,
            [{ opacity: 1 }, { opacity: 0 }],
            { duration: 160, easing: "ease-in", fill: "both" },
          );
          weekLabelExit = animation;
          animation.finished.then(() => {
            if (weekLabelExit === animation) finishWeekLabelExit();
          });
          return;
        }
        weekLabelNode.hidden = true;
      }
      weekLabelText = "";
      title.classList.remove("has-week-label");
      title.style.removeProperty("--week-label-width");
      return;
    }
    finishWeekLabelExit();
    title.classList.add("has-week-label");
    if (!weekLabelNode || weekLabelNode.parentElement !== title) {
      const divider = title.querySelector(":scope > .month-title-divider");
      if (!divider) return;
      weekLabelNode = document.createElement("span");
      weekLabelNode.id = "monthTitleWeek";
      weekLabelNode.className = "month-title-week";
      weekLabelNode.setAttribute("aria-hidden", "true");
      weekLabelNode.append(divider.cloneNode(true));
      const label = document.createElement("span");
      label.className = "month-title-week-label";
      label.setAttribute("data-number-motion", "");
      weekLabelNode.append(label);
      title.append(weekLabelNode);
    }
    const first = WorkTimeApp.domain.time.localDate(model.month + "-01");
    const offset = (first.getDay() + 6) % 7;
    const anchor = model.agendaViewAnchor;
    const number = Math.floor((offset + Number(anchor.slice(8)) - 1) / 7) + 1;
    const value =
      "w" + number + (weekView > 1 ? "-" + (number + weekView - 1) : "");
    const appearing = !weekLabelText;
    const extending = !!weekLabelText && value.startsWith(weekLabelText + "-");
    const label = weekLabelNode.lastElementChild;
    const nextMonth =
      weekView > 1 && weekDates()[(weekView - 1) * 7].slice(0, 7) > model.month;
    const previousNextMonth = label.dataset.nextMonth === "true";
    if (value !== weekLabelText) {
      weekLabelReveal?.cancel();
      weekLabelReveal = null;
    }
    WorkTimeApp.ui.numbers.set(label, value, {
      animateInitial: false,
      motion:
        !appearing &&
        !extending &&
        weekLabelText.includes("-") === weekView > 1,
    });
    const visual = label.querySelector(".summary-number-visual");
    if (weekView > 1) {
      let range = visual.querySelector(".month-title-week-range");
      if (!range) {
        range = document.createElement("span");
        range.className = "month-title-week-range";
        range.append(...[...visual.children].slice(2));
        visual.append(range);
      }
      const column = range.querySelector(".summary-number-column");
      column.classList.add("month-title-week-end");
      for (const row of column.querySelectorAll(".summary-number-digit")) {
        // Outgoing rows retain their own month marker during the roll.
        const outgoing = row.classList.contains("summary-number-outgoing");
        if (outgoing && row.dataset.monthMarked !== undefined) continue;
        row.dataset.monthMarked = "";
        const marked = outgoing ? previousNextMonth : nextMonth;
        const existing = row.querySelector(".month-title-week-next-month");
        if (!marked) existing?.remove();
        else if (!existing) {
          const badge = document.createElement("span");
          badge.className = "month-title-week-next-month";
          badge.textContent = "+1";
          row.append(badge);
        }
      }
    }
    label.dataset.nextMonth = String(nextMonth);
    if (extending && canAnimate()) {
      // Keep the shared week at its resting position; only slide in the range.
      const suffix = visual.querySelector(".month-title-week-range");
      const animation = animationCompat.animate(
        suffix,
        [
          { opacity: 0, transform: "translateX(-0.35em)" },
          { opacity: 1, transform: "translateX(0)" },
        ],
        {
          duration: 360,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "backwards",
        },
      );
      weekLabelReveal = animation;
      animation.finished.then(() => {
        if (weekLabelReveal === animation) weekLabelReveal = null;
      });
    }
    weekLabelNode.hidden = false;
    title.style.setProperty(
      "--week-label-width",
      weekView > 1 ? "4.5ch" : "2.8ch",
    );
    weekLabelText = value;

    if (appearing && canAnimate()) {
      const animation = animationCompat.animate(
        label,
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 220, easing: "ease-out", fill: "backwards" },
      );
      weekLabelReveal = animation;
      animation.finished.then(() => {
        if (weekLabelReveal === animation) weekLabelReveal = null;
      });
    }
  }
  function finishWorkdaySwitchMotion() {
    workdaySwitchMotion?.cancel();
    workdaySwitchMotion = null;
    paintWorkdaySwitchHidden(!workdaySwitchVisible);
  }
  function paintWorkdaySwitchHidden(hidden) {
    workdaySwitchHost.hidden = hidden;
    // Update React props as well as the DOM visibility so a later theme/locale
    // render cannot restore stale hidden/inert values or block visible clicks.
    WorkTimeApp.ui.native.updateButton(workdaySwitch, {
      hidden,
      inert: !workdaySwitchVisible,
      "aria-hidden": String(!workdaySwitchVisible),
    });
  }
  function showWorkdaySwitch(visible) {
    if (workdaySwitchVisible === visible) return;
    const hidden = workdaySwitch.hidden;
    const style = getComputedStyle(workdaySwitch);
    const start = workdaySwitchMotion
      ? { opacity: style.opacity, transform: style.transform }
      : {
          opacity: hidden ? 0 : 1,
          transform: hidden ? "translateX(-4px)" : "none",
        };
    workdaySwitchMotion?.cancel();
    workdaySwitchMotion = null;
    workdaySwitchVisible = visible;
    if (!visible && workdaySwitch === document.activeElement)
      WorkTimeApp.ui.workspaceViews.focusMenu();
    workdaySwitchHost.inert = !visible;
    workdaySwitch.inert = !visible;
    workdaySwitch.setAttribute("aria-hidden", String(!visible));
    if (!canAnimate() || (!visible && hidden)) {
      paintWorkdaySwitchHidden(!visible);
      return;
    }
    paintWorkdaySwitchHidden(false);
    const animation = animationCompat.animate(
      workdaySwitch,
      [
        start,
        {
          opacity: visible ? 1 : 0,
          transform: visible ? "none" : "translateX(4px)",
        },
      ],
      { duration: 220, easing: "ease-out", fill: "both" },
    );
    workdaySwitchMotion = animation;
    animation.finished.then(() => {
      if (workdaySwitchMotion !== animation) return;
      workdaySwitchMotion = null;
      paintWorkdaySwitchHidden(!workdaySwitchVisible);
    });
  }
  let monthCardLayout;
  function monthCardsKey() {
    return [
      model.month,
      model.state,
      model.revision,
      model.today,
      WorkTimeApp.i18n.language,
      calendar.firstElementChild,
    ];
  }
  function agendaPreviewButton(card) {
    const button = WorkTimeApp.ui.native.createElement("button");
    button.type = "button";
    button.className = "day-select agenda-week-select";
    button.setAttribute("aria-label", WorkTimeApp.i18n.date(cardDate(card)));
    card.prepend(button);
    return button;
  }
  function setAgendaDayKind(kind, planned) {
    if (kind.classList.contains("is-planned-overtime") !== planned)
      kind.classList.toggle("is-planned-overtime", planned);
    const label = planned
      ? WorkTimeApp.i18n.t("copy.3cf2307526")
      : dayKindLabels.get(kind);
    if (kind.textContent !== label) kind.textContent = label;
  }
  function applyRetainedMonthCards() {
    const layout = monthCardLayout;
    const key = monthCardsKey();
    if (
      weekView ||
      !layout ||
      layout.key.some((value, index) => value !== key[index])
    )
      return false;
    if (layout.active !== active)
      for (const kind of layout.planned) setAgendaDayKind(kind, active);
    const selected =
      model.calendarSelected === undefined
        ? model.selected
        : model.calendarSelected;
    const syncPreview = (preview, pressed) => {
      if (!preview) return;
      if (preview.card.classList.contains("selected") !== pressed)
        preview.card.classList.toggle("selected", pressed);
      if (
        preview.button &&
        preview.button.getAttribute("aria-pressed") !== String(pressed)
      )
        preview.button.setAttribute("aria-pressed", String(pressed));
    };
    if (active && !layout.hasPreviewButtons) {
      for (const [date, preview] of layout.previews) {
        preview.button ||= agendaPreviewButton(preview.card);
        syncPreview(preview, date === selected);
      }
      layout.hasPreviewButtons = true;
    } else if (layout.selected !== selected) {
      syncPreview(layout.previews.get(layout.selected), false);
      syncPreview(layout.previews.get(selected), true);
    }
    layout.selected = selected;
    layout.active = active;
    return true;
  }
  function applyWeekLayout() {
    const enabled = active && !model.batchMode && weekView;
    const selected =
      model.calendarSelected === undefined
        ? model.selected
        : model.calendarSelected;
    const monthLayout = !weekView && {
      key: monthCardsKey(),
      active,
      selected,
      planned: [],
      previews: new Map(),
      hasPreviewButtons: true,
    };
    const dates = new Set(enabled ? visibleWeekDates(weekView) : []);
    const single = !!enabled;
    const allViewDates = weekDates(weekView || 1);
    const weekdayIndices = new Set(
      allViewDates.flatMap((date, index) =>
        dates.has(date) ? [index % 7] : [],
      ),
    );
    const columns = single ? weekdayIndices.size : 7;
    calendar.removeAttribute("data-agenda-filtered");
    calendar.style.setProperty(
      "--agenda-columns",
      String(Math.max(1, columns)),
    );
    weekdays.style.setProperty(
      "--agenda-columns",
      String(Math.max(1, columns)),
    );
    weekdays.classList.toggle("agenda-single-weekdays", single);
    // Attendance does not use the lane gap. Reading it after mounting the page
    // forces an otherwise unnecessary synchronous first layout.
    if (enabled)
      calendar.style.setProperty(
        "--agenda-column-gap",
        getComputedStyle(calendar).columnGap,
      );
    else calendar.style.removeProperty("--agenda-column-gap");
    weekdayLabels.forEach((label, index) => {
      label.hidden = single && !weekdayIndices.has(index);
      label.classList.toggle(
        "is-last-visible-weekday",
        enabled === 1 && index === Math.max(...weekdayIndices),
      );
    });
    showWorkdaySwitch(enabled === 1);
    workdaySwitch.setAttribute("aria-label", t("workdaysOnly"));
    workdaySwitch.dataset.hintText = t("workdaysOnly");
    workdaySwitch.setAttribute(
      "aria-checked",
      String(enabled === 1 && workdaysOnly && !showAllForMode),
    );
    calendar.classList.toggle("agenda-week-view", !!enabled);
    if (enabled) calendar.dataset.agendaRows = String(weekView);
    else delete calendar.dataset.agendaRows;
    for (const card of dayCards()) {
      const date = cardDate(card);
      const visible = dates.has(date);
      const kind = card.querySelector(".daykind");
      if (kind) {
        if (!dayKindLabels.has(kind)) dayKindLabels.set(kind, kind.textContent);
        const day = model.state.days[date] || {};
        const planned =
          (monthLayout || active) &&
          day.plannedOvertime &&
          date >= model.today &&
          !WorkTimeApp.domain.calendar.calendarInfo(date, day).work;
        if (planned && monthLayout) monthLayout.planned.push(kind);
        setAgendaDayKind(kind, Boolean(active && planned));
      }
      const position = allViewDates.indexOf(date);
      if (enabled && position >= 0) {
        const row = Math.floor(position / 7);
        const rowDates = allViewDates
          .slice(row * 7, row * 7 + 7)
          .filter((date) => dates.has(date));
        card.dataset.agendaRow = String(row + 1);
        card.style.setProperty("--agenda-row", String(row + 1));
        card.style.setProperty(
          "--agenda-row-count",
          String(Math.max(1, rowDates.length)),
        );
        card.style.setProperty(
          "--agenda-row-column",
          String(Math.max(0, rowDates.indexOf(cardDate(card)))),
        );
      } else {
        delete card.dataset.agendaRow;
        for (const key of [
          "--agenda-row",
          "--agenda-row-count",
          "--agenda-row-column",
        ])
          card.style.removeProperty(key);
      }
      const selectable = active && (!weekView || visible);
      card.toggleAttribute("data-agenda-week", visible);
      let button = card.querySelector(".agenda-week-select");
      if (selectable && card.dataset.previewDate && !button) {
        button = agendaPreviewButton(card);
      } else if (!selectable && !monthLayout) {
        button?.remove();
        if (card.dataset.previewDate)
          card.querySelector(".agenda-card-items")?.remove();
      } else if (button && card.dataset.previewDate) {
        const label = WorkTimeApp.i18n.date(date);
        if (button.getAttribute("aria-label") !== label)
          button.setAttribute("aria-label", label);
      }
      if (monthLayout && card.dataset.previewDate) {
        monthLayout.previews.set(date, { card, button });
        if (!button) monthLayout.hasPreviewButtons = false;
      }
      if (card.dataset.previewDate && active) {
        card.classList.toggle(
          "selected",
          selectable &&
            cardDate(card) ===
              (model.calendarSelected === undefined
                ? model.selected
                : model.calendarSelected),
        );
        button?.setAttribute(
          "aria-pressed",
          String(
            selectable &&
              cardDate(card) ===
                (model.calendarSelected === undefined
                  ? model.selected
                  : model.calendarSelected),
          ),
        );
      }
    }
    monthCardLayout = monthLayout;
  }
  function finishWeekTransition() {
    const transition = weekTransition;
    if (!transition) return;
    weekTransition = null;
    for (const animation of transition.animations) animation.cancel();
    for (const [element, original] of transition.styles) {
      if (original === null) element.removeAttribute("style");
      else element.setAttribute("style", original);
      element.classList.remove("agenda-week-leaving");
    }
    for (const [element, inert] of transition.inert) element.inert = inert;
    for (const element of transition.exits || []) element.remove();
    timetable.setContentHidden(false);
    agendaLayout.settleText();
    timetable.render();
    fitMonthCards();
    agendaLayout.render();
  }
  function captureWeekendColumns() {
    const lanes = [
      ...calendar.querySelectorAll(
        ":scope > .agenda-week-layers > .agenda-week-lane",
      ),
    ];
    return {
      headers: weekdayLabels
        .map((node, index) => ({
          node,
          date: weekDates(1)[index],
          rect: node.getBoundingClientRect(),
          clone: node.cloneNode(true),
        }))
        .filter((part) => part.rect.width > 0),
      chips: captureWeekChips(),
      columns: dayCards()
        .filter((card) => card.hasAttribute("data-agenda-week"))
        .map((card) => {
          const date = cardDate(card);
          const bottom = [
            ...calendar.querySelectorAll(".timetable-bottom-card"),
          ].find((node) => node.dataset.timetableDate === date);
          const upper = card.getBoundingClientRect(),
            lower = bottom?.getBoundingClientRect() || upper;
          const snapshot = document.createElement("div");
          snapshot.className = "agenda-weekend-exit agenda-timetable";
          const copy = (node, rect) => {
            const clone = node.cloneNode(true);
            const style = getComputedStyle(node);
            Object.assign(clone.style, {
              position: "absolute",
              left: rect.left - upper.left + "px",
              top: rect.top - upper.top + "px",
              width: rect.width + "px",
              height: rect.height + "px",
              margin: "0",
              display: style.display,
              background: style.background,
              borderColor: style.borderColor,
              boxShadow: style.boxShadow,
            });
            snapshot.append(clone);
          };
          copy(card, upper);
          if (bottom) copy(bottom, lower);
          for (const lane of lanes) copy(lane, lane.getBoundingClientRect());
          for (const node of snapshot.querySelectorAll(
            "[id], [data-agenda-edit]",
          )) {
            node.removeAttribute("id");
            node.removeAttribute("data-agenda-edit");
          }
          snapshot.inert = true;
          snapshot.setAttribute("aria-hidden", "true");
          return { date, upper, lower, snapshot };
        }),
    };
  }
  function changeWeekdayColumns(update, preserveModeSequence = false) {
    const layout = canAnimate() ? captureWeekendColumns() : null;
    finishTransitions(undefined, preserveModeSequence);
    actions.finishCalendarNavigation();
    timetable.cancel();
    update();
    actions.render();
    return layout ? animateWeekendColumns(layout) : Promise.resolve(true);
  }
  function animateWeekendColumns(layout) {
    const transition = {
      animations: [],
      styles: new Map(),
      inert: new Map(),
      exits: [],
    };
    const timing = {
      duration: calendarMotion.contentDuration + 60,
      easing: calendarMotion.easing,
      fill: "both",
    };
    const bounds = calendar.getBoundingClientRect();
    const plans = [];
    const surfaces = [
      ...calendar.querySelectorAll(
        ":scope > .day[data-agenda-week], .timetable-bottom-card",
      ),
    ];
    const dates = new Set(
      surfaces.map((node) => node.dataset.timetableDate || cardDate(node)),
    );
    const gap = parseFloat(getComputedStyle(calendar).columnGap) || 7;
    const fullDates = weekDates(weekView);
    const rowOf = (date) => Math.floor(fullDates.indexOf(date) / 7);
    const rowGeometry = (date) => {
      const row = rowOf(date);
      const targets = surfaces.filter(
        (node) =>
          node.classList.contains("day") && rowOf(cardDate(node)) === row,
      );
      const previous = layout.columns.filter(
        (column) => rowOf(column.date) === row,
      );
      const targetWidth =
        targets[0]?.getBoundingClientRect().width ||
        previous[0]?.upper.width ||
        100;
      return {
        row,
        targetWidth,
        oldWidth: previous[0]?.upper.width || targetWidth,
        startLeft: targets[0]?.getBoundingClientRect().left || bounds.left + 12,
        dates: targets.map(cardDate),
      };
    };
    const motions = new Map();
    for (const node of surfaces) {
      const date = node.dataset.timetableDate || cardDate(node);
      const { oldWidth, startLeft, dates: rowDates } = rowGeometry(date);
      const old = layout.columns.find((column) => column.date === date);
      const rect = node.getBoundingClientRect();
      const previous =
        old && (node.classList.contains("day") ? old.upper : old.lower);
      plans.push({
        element: node,
        frames: [
          previous
            ? {
                transform: `translate(${previous.left - rect.left}px, ${previous.top - rect.top}px)`,
                width: previous.width + "px",
                height: previous.height + "px",
              }
            : {
                opacity: 0,
                transform: `translateX(${Math.max(30, rowDates.indexOf(date) * (oldWidth + gap) + startLeft - rect.left)}px)`,
                width: oldWidth + "px",
                height: rect.height + "px",
              },
          {
            transform: "none",
            opacity: 1,
            width: rect.width + "px",
            height: rect.height + "px",
          },
        ],
        options: timing,
      });
      if (node.classList.contains("day"))
        motions.set(date, {
          dx: previous
            ? previous.left - rect.left
            : Math.max(
                30,
                rowDates.indexOf(date) * (oldWidth + gap) +
                  startLeft -
                  rect.left,
              ),
          width: previous?.width || oldWidth,
          finalWidth: rect.width,
        });
    }
    const departing = new Map();
    for (const old of layout.columns.filter(
      (column) => !dates.has(column.date),
    )) {
      const ghost = old.snapshot;
      const {
        row,
        targetWidth,
        startLeft,
        dates: rowDates,
      } = rowGeometry(old.date);
      const index = departing.get(row) || 0;
      departing.set(row, index + 1);
      const dx = Math.max(
        30,
        startLeft +
          (rowDates.length + index) * (targetWidth + gap) -
          old.upper.left,
      );
      const scale = targetWidth / old.upper.width;
      Object.assign(ghost.style, {
        left: old.upper.left - bounds.left + "px",
        top: old.upper.top - bounds.top + "px",
        width: old.upper.width + "px",
        height: old.lower.bottom - old.upper.top + "px",
        opacity: "0",
        transformOrigin: "left top",
      });
      calendar.append(ghost);
      transition.exits.push(ghost);
      plans.push({
        element: ghost,
        frames: [
          { opacity: 1, transform: "translateX(0)" },
          {
            opacity: 0,
            transform: `translateX(${dx}px) scaleX(${scale})`,
          },
        ],
        options: timing,
      });
      motions.set(old.date, {
        dx,
        width: old.upper.width,
        finalWidth: targetWidth,
        leaving: true,
      });
    }
    const headerBounds = weekdays.getBoundingClientRect();
    for (const [index, node] of weekdayLabels.entries()) {
      const date = weekDates(1)[index],
        old = layout.headers.find((part) => part.date === date),
        movement =
          motions.get(date) ||
          [...motions].find(
            ([day]) => fullDates.indexOf(day) % 7 === index,
          )?.[1];
      if (!movement) continue;
      if (!node.hidden) {
        const rect = node.getBoundingClientRect();
        plans.push({
          element: node,
          frames: [
            {
              translate: `${old ? old.rect.left - rect.left : movement.dx}px ${old ? old.rect.top - rect.top : 0}px`,
              opacity: old ? 1 : 0,
              width: (old?.rect.width || movement.width) + "px",
            },
            { translate: "0px 0px", opacity: 1, width: rect.width + "px" },
          ],
          options: timing,
        });
      } else if (old) {
        const ghost = old.clone;
        ghost.removeAttribute("data-i18n-text");
        ghost.className = "agenda-weekday-exit";
        ghost.setAttribute("aria-hidden", "true");
        Object.assign(ghost.style, {
          position: "absolute",
          pointerEvents: "none",
          left: old.rect.left - headerBounds.left + "px",
          top: old.rect.top - headerBounds.top + "px",
          width: old.rect.width + "px",
          opacity: "0",
        });
        weekdays.append(ghost);
        transition.exits.push(ghost);
        plans.push({
          element: ghost,
          frames: [
            { opacity: 1, translate: "0px 0px", width: old.rect.width + "px" },
            {
              opacity: 0,
              translate: `${movement.dx}px 0px`,
              width:
                (old.rect.width * movement.finalWidth) / movement.width + "px",
            },
          ],
          options: timing,
        });
      }
    }
    plans.push(...weekendChipPlans(layout.chips, timing, transition));
    weekTransition = transition;
    transition.animations = motion.animateCalendar(plans);
    return Promise.all(
      transition.animations.map((animation) => animation.finished),
    ).then(() => {
      if (weekTransition !== transition) return false;
      finishWeekTransition();
      return true;
    });
  }

  function captureWeekLayout({ captureLower = false, nextWeeks = 0 } = {}) {
    const laneBefore = agendaLayout.capture();
    const expandNotes = !active || !weekView;
    const chipHeights = new Map(
      (expandNotes
        ? [...calendar.querySelectorAll(".agenda-chip[data-agenda-edit]")]
        : []
      ).map((chip) => [
        chip.dataset.agendaEdit,
        chip.getBoundingClientRect().height,
      ]),
    );
    const before = new Map(
      dayCards()
        .filter((card) => window.getComputedStyle(card).display !== "none")
        .map((card) => [
          cardDate(card),
          {
            rect: card.getBoundingClientRect(),
            opacity: window.getComputedStyle(card).opacity,
          },
        ]),
    );
    const previousDates = new Set(weekDates());
    let expandedWeek = null;
    if (
      active &&
      weekView &&
      workdaysOnly &&
      !modeSequence &&
      before.size < weekView * 7
    ) {
      const bounds = calendar.getBoundingClientRect(),
        style = getComputedStyle(calendar);
      const padding = parseFloat(style.paddingLeft),
        gap = parseFloat(style.columnGap) || 7;
      const width =
        (calendar.clientWidth -
          padding -
          parseFloat(style.paddingRight) -
          gap * 6) /
        7;
      const fullDates = weekDates(weekView);
      const rowHeight =
        (calendar.clientHeight -
          parseFloat(style.paddingBottom) -
          (weekView - 1) * gap) /
        weekView;
      expandedWeek = new Map(
        fullDates.map((date, index) => {
          const row = Math.floor(index / 7);
          const first = fullDates
            .slice(row * 7, row * 7 + 7)
            .map((day) => before.get(day)?.rect)
            .find(Boolean);
          return [
            date,
            {
              left:
                bounds.left +
                calendar.clientLeft +
                padding +
                (index % 7) * (width + gap),
              top: first?.top ?? bounds.top + row * (rowHeight + gap),
              width,
              height: first?.height ?? (weekView === 1 ? 160 : rowHeight),
            },
          ];
        }),
      );
    }
    const lowerBefore =
      captureLower && active && weekView === 1
        ? [...calendar.querySelectorAll(".timetable-bottom-card")].map(
            (node) => ({
              date: node.dataset.timetableDate,
              rect: node.getBoundingClientRect(),
              clone: node.cloneNode(true),
              scrolls: [...node.querySelectorAll(".timetable-scroll")].map(
                (scroll) => ({
                  top: scroll.scrollTop,
                  left: scroll.scrollLeft,
                  height: getComputedStyle(scroll).height,
                }),
              ),
            }),
          )
        : [];
    const chipBefore =
      weekView === 1 && nextWeeks === 2
        ? captureWeekChips()
        : weekView === 2 && nextWeeks === 3
          ? captureWeekChips(false)
          : [];
    return {
      laneBefore,
      expandNotes,
      chipHeights,
      before,
      previousDates,
      expandedWeek,
      lowerBefore,
      chipBefore,
      fromWeeks: active ? weekView : 0,
    };
  }
  function captureWeekChips(includeParts = true) {
    return [...calendar.querySelectorAll(".agenda-chip[data-agenda-edit]")]
      .filter((node) => !node.hidden && node.getClientRects().length)
      .map((node) => ({
        id: node.dataset.agendaEdit,
        date:
          node.dataset.agendaSegmentStart ||
          node.dataset.timetableDate ||
          cardDate(node.closest(".day")),
        end:
          node.dataset.agendaSegmentEnd ||
          node.dataset.timetableDate ||
          cardDate(node.closest(".day")),
        rect: node.getBoundingClientRect(),
        exit: node.cloneNode(true),
        ...(includeParts && {
          edge: captureAgendaEdge(node),
          paint: Object.fromEntries(
            [
              "paddingTop",
              "paddingBottom",
              "paddingLeft",
              "paddingRight",
              "borderLeftWidth",
            ].map((key) => [key, getComputedStyle(node)[key]]),
          ),
          parentRect: node.parentElement.getBoundingClientRect(),
          parts: [
            ...node.querySelectorAll(
              ".agenda-chip-title-text, .agenda-chip-time, .agenda-chip-note, .agenda-chip-status, .agenda-chip-continuation",
            ),
          ]
            .filter(
              (part) =>
                part.getClientRects().length &&
                !part.classList.contains("agenda-arrow-exit"),
            )
            .map((part) => ({
              key: part.classList.contains("agenda-chip-continuation")
                ? "arrow:" + part.querySelector("use")?.getAttribute("href")
                : part.classList[0],
              rect: part.getBoundingClientRect(),
              clone: part.cloneNode(true),
            })),
        }),
      }));
  }
  async function switchWeek(enabled) {
    if (busy || (enabled === weekView && !weekSequence) || !active) return;
    const request = { weeks: enabled };
    weekSequence = request;
    if (
      weekView === 1 &&
      workdaysOnly &&
      !showAllForMode &&
      visibleWeekDates(1).length < 7 &&
      canAnimate()
    ) {
      renderAgendaDisplay();
      const restored = await changeWeekdayColumns(() => {
        showAllForMode = true;
      }, true);
      if (weekSequence !== request) return;
      if (!restored) {
        finishTransitions();
        return;
      }
    }
    // Capture the painted state before cancellation restores the resting grid.
    const layout = canAnimate()
      ? captureWeekLayout({ captureLower: true, nextWeeks: enabled })
      : null;
    finishTransitions(undefined, true);
    actions.finishCalendarNavigation();
    weekView = enabled;
    showAllForMode = false;
    if (enabled === 1) timetable.setContentHidden(true);
    model.agendaViewWeeks = enabled;
    model.agendaViewAnchor = model.selected;
    model.month = model.selected.slice(0, 7);
    switchingMode = true;
    preparingWeekLayout = true;
    try {
      actions.render();
    } finally {
      switchingMode = false;
      preparingWeekLayout = false;
    }
    if (weekSequence === request) weekSequence = null;
    return animateWeekLayout(layout);
  }

  function animateWeekLayout(layout, { revealTimetable = true } = {}) {
    if (!layout || !canAnimate()) {
      timetable.setContentHidden(false);
      agendaLayout.render();
      fitMonthCards();
      return Promise.resolve(true);
    }
    const {
      laneBefore,
      expandNotes,
      chipHeights,
      before,
      previousDates,
      chipBefore,
      fromWeeks,
      expandedWeek,
      lowerBefore,
    } = layout;
    const enabled = active ? weekView : 0;
    const pageMode = !!modeSequence;
    const returningWeek = !active && fromWeeks === 1;
    const duration = returningWeek
      ? calendarMotion.weekReturnDuration
      : pageMode
        ? calendarMotion.filteredPageDuration
        : calendarMotion.duration;
    const easing = returningWeek
      ? calendarMotion.weekReturnEasing
      : pageMode
        ? calendarMotion.filteredPageEasing
        : calendarMotion.easing;
    const transition = { animations: [], styles: new Map(), inert: new Map() };
    const saveStyle = (element) => {
      if (!transition.styles.has(element))
        transition.styles.set(element, element.getAttribute("style"));
    };
    saveStyle(calendar);
    const targetCalendarHeight = calendar.getBoundingClientRect().height;
    calendar.style.position = "relative";
    calendar.style.overflow = "hidden";
    calendar.style.height = targetCalendarHeight + "px";
    calendar.style.flex = "none";
    // Explicit tracks keep animated card heights from resizing neighboring rows.
    calendar.style.gridAutoRows = "minmax(0, 1fr)";
    calendar.style.gridTemplateRows = enabled
      ? `repeat(${enabled}, minmax(0, 1fr))`
      : `repeat(${calendar.dataset.weeks || 6}, minmax(0, 1fr))`;
    // Recalculate the overlay against the locked final grid before either
    // surface starts moving. Auto-height narrow layouts must not reflow mid-flight.
    agendaLayout.render({ animate: false });
    weekTransition = transition;
    // Read every resting surface before changing any card or starting effects.
    const cards = dayCards().map((card) => {
      const style = window.getComputedStyle(card);
      const visible = style.display !== "none";
      return {
        card,
        date: cardDate(card),
        visible,
        opacity: Number(style.opacity),
        rect: visible ? card.getBoundingClientRect() : null,
      };
    });
    const bounds = calendar.getBoundingClientRect();
    const borderLeft = calendar.clientLeft;
    const borderTop = calendar.clientTop;
    const scrollTop = calendar.scrollTop;
    const distance = bounds.height;
    const dates = weekDates();
    const plans = [];
    const returnAnchor = returningWeek
      ? cards.find(
          ({ date, visible }) =>
            visible && before.has(date) && previousDates.has(date),
        )
      : null;
    if (fromWeeks === 1 && enabled !== 1 && lowerBefore.length) {
      const exits = document.createElement("div");
      exits.className = "agenda-timetable agenda-week-return-exits";
      exits.inert = true;
      exits.setAttribute("aria-hidden", "true");
      calendar.append(exits);
      transition.exits = [exits];
      for (const old of lowerBefore) {
        const date = old.date;
        const target = cards.find(
          (entry) => entry.date === date && entry.visible,
        );
        const ghost = old.clone;
        for (const node of [
          ghost,
          ...ghost.querySelectorAll(
            "[id],[data-agenda-edit],[data-timetable-item]",
          ),
        ]) {
          node.removeAttribute("id");
          node.removeAttribute("data-agenda-edit");
          node.removeAttribute("data-timetable-item");
        }
        Object.assign(ghost.style, {
          left: old.rect.left - bounds.left - borderLeft + "px",
          top: old.rect.top - bounds.top - borderTop + scrollTop + "px",
          width: old.rect.width + "px",
          height: old.rect.height + "px",
          opacity: "0",
          pointerEvents: "none",
          margin: "0",
        });
        exits.append(ghost);
        // Events travel individually into packed rows; only the old grid fades.
        if (enabled === 2)
          ghost
            .querySelectorAll(".timetable-event")
            .forEach((node) => node.remove());
        [...ghost.querySelectorAll(".timetable-scroll")].forEach(
          (scroll, index) => {
            scroll.scrollTop = old.scrolls[index].top;
            scroll.scrollLeft = old.scrolls[index].left;
            scroll.style.height = old.scrolls[index].height;
            plans.push({
              element: scroll,
              frames: [{ opacity: 1 }, { opacity: 0 }],
              options: {
                duration: duration * 0.3,
                easing: "ease-out",
                fill: "both",
              },
            });
            scroll.style.opacity = "0";
          },
        );
        const owner = target?.rect;
        const destination = owner
          ? {
              left: owner.left,
              top: owner.top + Math.min(160, owner.height),
              width: owner.width,
              height: Math.max(0, owner.height - 160),
            }
          : { ...old.rect.toJSON(), top: bounds.bottom, height: 0 };
        const frames = [
          {
            transform: "none",
            width: old.rect.width + "px",
            height: old.rect.height + "px",
          },
          {
            transform: `translate(${destination.left - old.rect.left}px, ${destination.top - old.rect.top}px)`,
            width: destination.width + "px",
            height: destination.height + "px",
          },
        ];
        plans.push(
          {
            element: ghost,
            frames,
            options: { duration, easing, fill: "both" },
          },
          {
            element: ghost,
            frames: [
              { opacity: 1, offset: 0 },
              { opacity: 1, offset: 0.6 },
              { opacity: 0, offset: 1 },
            ],
            options: { duration, easing: "linear", fill: "both" },
          },
        );
      }
    }
    if (enabled === 1 && revealTimetable) {
      timetable.setContentHidden(false);
      for (const content of calendar.querySelectorAll(".timetable-scroll"))
        plans.push({
          element: content,
          frames: [{ opacity: 0 }, { opacity: 1 }],
          options: {
            duration: duration * 0.75,
            delay: duration * 0.25,
            easing: easing,
            fill: "both",
          },
        });
    }
    const dayMotions = new Map();
    const surroundingRows = [];
    const rowGap = parseFloat(getComputedStyle(calendar).rowGap) || 0;
    const animateDay = (card, frames, options) => {
      dayMotions.set(cardDate(card), { frames, options });
      if (frames.some((frame) => frame.opacity !== undefined)) {
        // Fade independently so outgoing cards become transparent before they
        // leave the clipped viewport, while retaining their movement timing.
        plans.push({
          element: card,
          frames: frames.map(({ opacity, offset, easing }) => ({
            opacity,
            ...(offset === undefined ? {} : { offset }),
            ...(easing === undefined ? {} : { easing }),
          })),
          options: {
            ...options,
            easing: "ease-out",
          },
        });
        frames = frames.map(({ opacity: _opacity, ...frame }) => frame);
      }
      plans.push({ element: card, frames, options });
    };
    for (const { card, date, visible, opacity, rect: next } of cards) {
      const previous = before.get(date);
      const inWeek =
        card.hasAttribute("data-agenda-week") ||
        (!enabled && previousDates.has(date));
      saveStyle(card);
      motion?.stop(card);
      if (pageMode || returningWeek) card.style.contain = "layout";
      if (!enabled && expandedWeek?.has(date) && visible) {
        const expanded = expandedWeek.get(date);
        const start = previous?.rect || {
          ...expanded,
          left: expanded.left + Math.max(30, expanded.width * 0.6),
        };
        // The restored seven-column position already advances toward the
        // attendance card, so restoration and the page morph overlap in time.
        const middle = Object.fromEntries(
          ["left", "top", "width", "height"].map((key) => [
            key,
            expanded[key] + (next[key] - expanded[key]) * 0.22,
          ]),
        );
        const paint = (rect, offset, alpha) => ({
          offset,
          opacity: alpha,
          transform: `translate(${rect.left - next.left}px, ${rect.top - next.top}px)`,
          width: rect.width + "px",
          height: rect.height + "px",
        });
        card.style.zIndex = "2";
        animateDay(
          card,
          [
            paint(start, 0, previous ? Number(previous.opacity) : 0),
            paint(
              previous ? expanded : { ...expanded, left: expanded.left + 8 },
              0.6,
              1,
            ),
            paint(middle, 0.74, 1),
            paint(next, 1, opacity),
          ],
          {
            duration: calendarMotion.duration + 160,
            easing: calendarMotion.easing,
            fill: "both",
          },
        );
      } else if (inWeek && previous && visible) {
        card.style.zIndex = "2";
        const widthChanged = previous.rect.width !== next.width;
        animateDay(
          card,
          [
            {
              ...(Number(previous.opacity) !== opacity
                ? { opacity: Number(previous.opacity) }
                : {}),
              transform: `translate(${previous.rect.left - next.left}px, ${previous.rect.top - next.top}px)`,
              height: previous.rect.height + "px",
              ...(widthChanged ? { width: previous.rect.width + "px" } : {}),
            },
            {
              ...(Number(previous.opacity) !== opacity ? { opacity } : {}),
              transform: "none",
              height: next.height + "px",
              ...(widthChanged ? { width: next.width + "px" } : {}),
            },
          ],
          {
            duration: duration,
            easing: easing,
            fill: "both",
          },
        );
      } else if (enabled && previous) {
        card.classList.add("agenda-week-leaving");
        transition.inert.set(card, card.inert);
        card.inert = true;
        Object.assign(card.style, {
          position: "absolute",
          opacity: "0",
          left: previous.rect.left - bounds.left - borderLeft + "px",
          top: previous.rect.top - bounds.top - borderTop + scrollTop + "px",
          width: previous.rect.width + "px",
          height: previous.rect.height + "px",
          margin: "0",
          zIndex: "1",
        });
        const offset = (date < dates[0] ? -1 : 1) * (pageMode ? 20 : distance);
        animateDay(
          card,
          [
            { opacity: Number(previous.opacity), transform: "none" },
            { opacity: 0, transform: `translateY(${offset}px)` },
          ],
          {
            duration: pageMode ? duration * 0.65 : calendarMotion.leaveDuration,
            easing: pageMode ? calendarMotion.filteredPageEasing : "ease-in",
            fill: "both",
          },
        );
      } else if (returnAnchor && visible && !previous && !inWeek) {
        surroundingRows.push({ card, next });
      } else if (visible && (!previous || (!enabled && !inWeek))) {
        const offset =
          (date < dates[0] ? -1 : 1) * (pageMode ? 18 : distance * 0.6);
        animateDay(
          card,
          [
            { opacity: 0, transform: `translateY(${offset}px)` },
            {
              opacity,
              transform: "none",
            },
          ],
          {
            delay: 0,
            duration: duration,
            easing: pageMode ? calendarMotion.filteredPageEasing : easing,
            fill: "both",
          },
        );
      }
    }
    // Rows above and below belong to the same shrinking grid as the returning week.
    // Build these tracks after the anchor tracks, without reading live geometry.
    for (const { card, next } of surroundingRows) {
      const index = cards.findIndex((entry) => entry.card === card);
      const anchor = cards.find(
        (entry, anchorIndex) =>
          anchorIndex % 7 === index % 7 &&
          previousDates.has(entry.date) &&
          dayMotions.has(entry.date),
      );
      if (!anchor) continue;
      const rows = (cards.indexOf(anchor) - index) / 7;
      const owner = dayMotions.get(anchor.date);
      animateDay(
        card,
        owner.frames.map(({ opacity: _opacity, ...frame }) => ({
          ...frame,
          transform:
            `translate(${anchor.rect.left - next.left}px, ${anchor.rect.top - next.top - rows * (parseFloat(frame.height) + rowGap)}px)` +
            (frame.transform === "none" ? "" : ` ${frame.transform}`),
        })),
        owner.options,
      );
    }
    if (enabled === 1) {
      for (const surface of calendar.querySelectorAll(
        ".timetable-bottom-card",
      )) {
        const owner = dayMotions.get(surface.dataset.timetableDate);
        if (!owner) continue;
        plans.push({
          element: surface,
          frames: owner.frames.map(({ height, ...frame }) => ({
            ...frame,
            ...(height === undefined
              ? {}
              : { height: Math.max(0, parseFloat(height) - 160) + "px" }),
          })),
          options: owner.options,
        });
      }
    }
    if (fromWeeks === 1 && enabled === 2) {
      plans.push(
        ...weekToFortnightChipPlans(
          chipBefore,
          dayMotions,
          { duration, easing, fill: "both" },
          transition,
        ),
      );
    } else {
      plans.push(
        ...agendaLayout.planAnimation(
          laneBefore,
          expandNotes,
          dayMotions,
          fromWeeks,
        ),
      );
    }
    if (expandNotes && !calendar.classList.contains("agenda-lane-view")) {
      for (const note of calendar.querySelectorAll(
        "[data-agenda-week] .agenda-chip-note",
      )) {
        const chip = note.closest(".agenda-chip");
        const height = chip.getBoundingClientRect().height;
        const compactHeight =
          chipHeights.get(chip.dataset.agendaEdit) ||
          height - note.getBoundingClientRect().height;
        saveStyle(chip);
        chip.style.clipPath = "inset(0 -7px 0 -2px)";
        const options = {
          duration: duration,
          easing: easing,
          fill: "both",
        };
        plans.push(
          {
            element: chip,
            frames: [
              { height: compactHeight + "px" },
              { height: height + "px" },
            ],
            options,
          },
          { element: note, frames: [{ opacity: 0 }, { opacity: 1 }], options },
        );
      }
    }
    if (fromWeeks === 2 && enabled === 3) {
      const visible = [
        ...calendar.querySelectorAll(
          ".agenda-packed-row .agenda-chip:not([hidden])",
        ),
      ];
      const hidden = chipBefore.filter(
        (old) =>
          !visible.some(
            (node) =>
              node.dataset.agendaEdit === old.id &&
              node.dataset.agendaSegmentStart <= old.end &&
              node.dataset.agendaSegmentEnd >= old.date,
          ),
      );
      if (hidden.length) {
        const exits = document.createElement("div");
        exits.className = "agenda-week-lane agenda-overflow-exits";
        exits.inert = true;
        exits.setAttribute("aria-hidden", "true");
        Object.assign(exits.style, {
          inset: "0",
          width: "100%",
          height: "100%",
          zIndex: "3",
        });
        calendar.append(exits);
        transition.exits = [exits];
        for (const old of hidden) {
          const ghost = old.exit;
          if (!ghost) continue;
          ghost.classList.add("agenda-overflow-exit");
          ghost.removeAttribute("data-agenda-edit");
          ghost.removeAttribute("aria-current");
          ghost.tabIndex = -1;
          Object.assign(ghost.style, {
            left: old.rect.left - bounds.left - borderLeft + "px",
            top: old.rect.top - bounds.top - borderTop + scrollTop + "px",
            width: old.rect.width + "px",
            height: old.rect.height + "px",
            pointerEvents: "none",
            transition: "none",
            // The compatibility wrapper releases fill effects when each track
            // ends. Keep the base invisible after the short fade, while the
            // longer row movement continues until transition cleanup.
            opacity: "0",
          });
          exits.append(ghost);
          // Follow the owning row while fading outside its shrinking clip. The
          // real hidden event remains untouched for overflow counts and input.
          const owner = cards.find(({ date }) => date === old.date);
          const previous = before.get(old.date);
          const delta =
            owner?.rect && previous ? owner.rect.top - previous.rect.top : 0;
          plans.push(
            {
              element: ghost,
              frames: [{ opacity: 1 }, { opacity: 0 }],
              options: {
                duration: calendarMotion.contentLeaveDuration,
                easing: "ease-out",
                fill: "both",
              },
            },
            {
              element: ghost,
              frames: [
                { transform: "translateY(0)" },
                { transform: `translateY(${delta}px)` },
              ],
              options: {
                duration: duration,
                easing: easing,
                fill: "both",
              },
            },
          );
        }
      }
    }
    transition.animations = motion.animateCalendar(plans);
    return Promise.all(
      transition.animations.map((animation) => animation.finished),
    ).then(() => {
      if (weekTransition !== transition) return false;
      finishWeekTransition();
      return true;
    });
  }
  window.addEventListener("resize", finishTransitions, {
    signal: scope.signal,
  });
  const pane = make("section", "agendaEditor", "agenda-editor", editor);
  pane.setAttribute("data-sidebar-region", "");
  editor.querySelector(".sidebar-content").append(pane);
  pane.hidden = true;
  pane.setAttribute("aria-labelledby", "agendaDate");
  WorkTimeApp.ui.workspaceViews.AgendaDayFrame(pane);
  function createRowMenu(id, alignEnd = false) {
    const element = make("div", id, "agenda-row-menu", pane);
    element.setAttribute("popover", "auto");
    element.setAttribute("role", "menu");
    let trigger = null;
    const popover = WorkTimeApp.ui.popover.create(element, {
      trigger: () => trigger,
    });
    function close(restoreFocus = false) {
      if (!popover.isOpen()) return;
      popover.hide();
      trigger?.setAttribute("aria-expanded", "false");
      if (restoreFocus) trigger?.focus({ preventScroll: true });
    }
    function open(button, label, markup) {
      if (popover.isOpen() && button === trigger) return close(true);
      closeRowMenus();
      trigger = button;
      element.setAttribute("aria-label", label);
      element.innerHTML = markup;
      const rect = button.getBoundingClientRect();
      popover.show();
      button.setAttribute("aria-expanded", "true");
      const { offsetWidth, offsetHeight } = element;
      const left = alignEnd ? rect.right - offsetWidth : rect.left;
      const top = rect.bottom + 6;
      element.style.left =
        Math.max(8, Math.min(left, window.innerWidth - offsetWidth - 8)) + "px";
      element.style.top =
        Math.max(
          8,
          top + offsetHeight <= window.innerHeight - 8
            ? top
            : rect.top - offsetHeight - 6,
        ) + "px";
      (
        element.querySelector('[aria-checked="true"]') ||
        element.firstElementChild
      ).focus({ preventScroll: true });
    }
    element.addEventListener(
      "toggle",
      () => {
        if (!popover.isOpen()) trigger?.setAttribute("aria-expanded", "false");
      },
      { signal: scope.signal },
    );
    element.addEventListener(
      "keydown",
      (event) => {
        const buttons = [...element.querySelectorAll("button")];
        const index = buttons.indexOf(document.activeElement);
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
          event.preventDefault();
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? buttons.length - 1
                : (index +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    buttons.length) %
                  buttons.length;
          buttons[next].focus({ preventScroll: true });
        } else if (event.key === "Escape" || event.key === "Tab") {
          if (event.key === "Escape") event.preventDefault();
          close(true);
        }
      },
      { signal: scope.signal },
    );
    element.addEventListener(
      "click",
      (event) => {
        event.stopPropagation();
        void click(event);
      },
      { signal: scope.signal },
    );
    return { element, open, close, destroy: popover.destroy };
  }
  const statusMenu = createRowMenu("agendaStatusMenu");
  const itemMenu = createRowMenu("agendaItemMenu", true);
  function closeRowMenus() {
    statusMenu.close();
    itemMenu.close();
  }
  function openStatusMenu(button) {
    statusMenu.element.dataset.agendaId = button.dataset.agendaStatus;
    statusMenu.open(
      button,
      t("changeStatus"),
      statuses
        .map(
          (status) =>
            `<button data-ui="button" type="button" role="menuitemradio" aria-checked="${status === button.dataset.status}" data-agenda-status-choice="${status}"><span class="agenda-status-dot" data-status="${status}" aria-hidden="true"></span>${esc(statusLabel(status))}</button>`,
        )
        .join(""),
    );
  }
  function openItemMenu(button) {
    const id = esc(button.dataset.agendaMore);
    itemMenu.open(
      button,
      t("moreActions"),
      `<button data-ui="button" type="button" role="menuitem" data-agenda-edit="${id}">${esc(t("edit"))}</button>` +
        `<button data-ui="button" type="button" role="menuitem" data-agenda-delete="${id}">${esc(t("delete"))}</button>`,
    );
  }
  window.addEventListener("resize", closeRowMenus, {
    signal: scope.signal,
  });
  pane.addEventListener("scroll", closeRowMenus, {
    capture: true,
    signal: scope.signal,
  });
  const scheduleRoot = document.createElement("div");
  scheduleRoot.id = "agendaSchedule";
  scheduleRoot.className = "agenda-schedule-fields";
  const schedule = WorkTimeApp.ui.createAgendaSchedule({ root: scheduleRoot });
  const fields = { title: "", note: "", status: "pending" };
  let editorReady, formController;
  function loadEditor() {
    if (!editorReady) {
      const url = document.querySelector(
        'meta[name="agenda-editor-module"]',
      )?.content;
      const editor = WorkTimeApp.ui.fileWorkspace
        ? WorkTimeApp.ui.fileWorkspace.loadAgenda()
        : import(new URL(url, document.baseURI).href);
      editorReady = editor
        .then(({ mount }) => {
          if (disposed) return false;
          formController = mount($("agendaFields"), {
            draft: fields,
            schedule: scheduleRoot,
            footer: pane.querySelector(".agenda-actions"),
            cancel: returnToList,
            changed: formChanged,
          });
          times();
          return true;
        })
        .catch(() => {
          editorReady = null;
          if (!disposed)
            $("agendaError").textContent =
              WorkTimeApp.i18n.message("页面初始化失败：") + t("edit");
          return false;
        });
    }
    return editorReady;
  }
  function focusTitle(options) {
    void loadEditor().then(() => {
      if (!disposed && formOpen) $("agendaTitle")?.focus(options);
    });
  }
  function formChanged() {
    $("agendaError").textContent = "";
    $("agendaStatus").textContent = "";
    times();
    timetable.render();
  }
  const summaryPage = document.createElement("div");
  summaryPage.className = "agenda-summary-page";
  summaryPage.setAttribute("data-left-page", "agenda");
  summaryPage.setAttribute("data-sidebar-order", "40");
  summaryPage.setAttribute("data-left-place", "right");
  summaryPage.setAttribute("aria-hidden", "true");
  summaryPage.inert = true;
  document
    .querySelector(".summary-sidebar > [data-left-stage]")
    .append(summaryPage);
  const summary = make(
    "section",
    "agendaSummary",
    "agenda-summary",
    summaryPage,
  );
  summary.innerHTML = '<div id="agendaOverview"></div>';
  const summaryResize = new window.ResizeObserver(() => {
    // The native scrollbar sits inside the existing 15px gutter.
    const width = Math.max(0, summary.offsetWidth - summary.clientWidth);
    const value = width + "px";
    if (summary.style.getPropertyValue("--agenda-summary-scrollbar") !== value)
      summary.style.setProperty("--agenda-summary-scrollbar", value);
  });
  summaryResize.observe(summary);
  let sidebarMode = null;
  const expandedGroups = new Set();
  const workspaceHeader = document.querySelector(".workspace-header");
  const controls = make(
    "div",
    "agendaControls",
    "agenda-controls",
    workspaceHeader.parentElement,
  );
  workspaceHeader.after(controls);
  controls.innerHTML =
    '<button data-ui="button" id="agendaOverviewOpen" class="ui-button" type="button" aria-haspopup="dialog" data-agenda-text="overviewMemo"></button>';
  WorkTimeApp.ui.native.upgradeButtons(
    controls,
    "#agendaOverviewOpen",
    {},
    scope.signal,
  );
  const overviewDialog = make(
    "dialog",
    "agendaOverviewDialog",
    "agenda-overview-dialog",
    document.body,
  );
  overviewDialog.innerHTML =
    '<div class="dialog-head"><h2></h2><button data-ui="button" id="agendaOverviewClose" class="ui-button" type="button"></button></div><div class="agenda-overview-host"></div>';
  WorkTimeApp.ui.native.upgradeButtons(
    overviewDialog,
    "#agendaOverviewClose",
    {},
    scope.signal,
  );
  const auxiliaryArea = editor.querySelector(".date-info-area");
  const originalAreaTabIndex = auxiliaryArea.getAttribute("tabindex");
  auxiliaryArea.tabIndex = -1;
  const drawerGrip = make(
    "button",
    "agendaDrawerGrip",
    "agenda-drawer-grip",
    auxiliaryArea,
  );
  drawerGrip.type = "button";
  drawerGrip.innerHTML =
    '<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-separator"/></svg>';
  const drawerContentBorder = make(
    "span",
    "agendaDrawerContentBorder",
    "agenda-drawer-content-border",
    auxiliaryArea,
  );
  drawerContentBorder.setAttribute("aria-hidden", "true");
  auxiliaryArea.prepend(drawerGrip, drawerContentBorder);
  let drawerTab = null,
    drawerAnimation = null,
    drawerHeaderEntry = null,
    drawerExit = null,
    drawerTarget = "closed";
  const drawerGeometry = new window.ResizeObserver(() => {
    editor.style.setProperty(
      "--agenda-tabs-height",
      editor.querySelector(".notification-tabs").getBoundingClientRect()
        .height + "px",
    );
  });
  drawerGeometry.observe(editor.querySelector(".notification-tabs"));
  function applyDrawerLayout(mode) {
    editor.classList.toggle("agenda-auxiliary-open", mode !== "closed");
    editor.classList.toggle("agenda-auxiliary-full-height", mode === "sidebar");
  }
  function settleDrawer() {
    const animation = drawerAnimation;
    drawerAnimation = null;
    applyDrawerLayout(active || drawerExit ? drawerTarget : "closed");
    editor.classList.remove("agenda-auxiliary-closing");
    animation?.cancel();
    drawerHeaderEntry?.cancel();
    drawerHeaderEntry = null;
  }
  function setAuxiliary(open, drawerMode = active, startTime) {
    if (drawerExit) return;
    auxiliaryOpen = drawerMode && open;
    const next = !auxiliaryOpen
      ? "closed"
      : auxiliaryArea.classList.contains("has-sidebar-view")
        ? "sidebar"
        : "mini";
    drawerGrip.setAttribute("aria-expanded", String(auxiliaryOpen));
    drawerGrip.setAttribute(
      "aria-label",
      t(auxiliaryOpen ? "collapseDrawer" : "expandDrawer"),
    );
    for (const tab of editor.querySelectorAll(".notification-tab")) {
      if (drawerMode)
        tab.setAttribute(
          "aria-expanded",
          String(auxiliaryOpen && tab.dataset.tab === drawerTab),
        );
      else tab.removeAttribute("aria-expanded");
    }
    if (next === drawerTarget) {
      if (!drawerMode || !canAnimate()) settleDrawer();
      return;
    }
    const sidebar = next === "sidebar";
    const changedSidebar = sidebar !== (drawerTarget === "sidebar");
    drawerTarget = next;
    editor.classList.toggle("agenda-auxiliary-sidebar", sidebar);
    if (!drawerMode || !canAnimate()) {
      settleDrawer();
      if (changedSidebar) WorkTimeApp.ui.motion?.syncEditorTitle();
      return;
    }
    const duration = animateDrawerLayout(
      next,
      auxiliaryArea.getBoundingClientRect().top,
      { startTime },
    );
    if (changedSidebar) WorkTimeApp.ui.motion?.syncEditorTitle();
    return duration;
  }
  function animateDrawerHeader(from, to, duration, startTime) {
    const options = { duration, easing: "ease-out", fill: "both" };
    const grip = animationCompat.animateHeld(
      drawerGrip,
      [{ opacity: from }, { opacity: to }],
      options,
      startTime,
    );
    const border = animationCompat.animateHeld(
      drawerContentBorder,
      [{ opacity: 1 - from }, { opacity: 1 - to }],
      options,
      startTime,
    );
    return {
      finished: Promise.all([grip.finished, border.finished]),
      cancel() {
        grip.cancel();
        border.cancel();
      },
    };
  }
  function animateDrawerLayout(next, from, { revealGrip = false, startTime }) {
    const sidebar = next === "sidebar";
    const useFullHeight =
      sidebar ||
      editor.classList.contains("agenda-auxiliary-full-height") ||
      (revealGrip && auxiliaryArea.classList.contains("has-sidebar-view"));
    const previous = drawerAnimation;
    drawerAnimation = null;
    previous?.cancel();
    applyDrawerLayout(next);
    const to = auxiliaryArea.getBoundingClientRect().top;
    // Keep enough surface for both endpoints and clip it at the footer during travel.
    applyDrawerLayout(useFullHeight ? "sidebar" : "mini");
    const top = auxiliaryArea.getBoundingClientRect().top;
    const start = from ?? top;
    const pose = (position) => {
      const offset = Math.max(0, position - top) + "px";
      return {
        transform: `translateY(${offset})`,
        clipPath: `inset(var(--agenda-drawer-clip-top) 0px ${offset} 0px)`,
      };
    };
    const duration = sidebar ? 460 : next === "closed" ? 240 : 320;
    editor.classList.toggle("agenda-auxiliary-closing", next === "closed");
    const animation = animationCompat.animateHeld(
      auxiliaryArea,
      [pose(start), pose(to)],
      {
        duration,
        easing:
          to < start
            ? "cubic-bezier(0.22, 1, 0.36, 1)"
            : "cubic-bezier(0.4, 0, 0.2, 1)",
        fill: "both",
      },
      startTime,
    );
    drawerAnimation = animation;
    const header = revealGrip
      ? (drawerHeaderEntry = animateDrawerHeader(0, 1, duration, startTime))
      : null;
    const finished = header
      ? Promise.all([animation.finished, header.finished])
      : animation.finished;
    finished.then(() => {
      if (drawerAnimation === animation) settleDrawer();
    });
    return duration;
  }
  function animateDrawerExit(startTime = document.timeline?.currentTime) {
    if (drawerExit) return drawerExit.finished;
    if (!canAnimate() || !editor.classList.contains("agenda-sidebar")) return;
    const opacity = drawerHeaderEntry
      ? Number(window.getComputedStyle(drawerGrip).opacity)
      : 1;
    const duration =
      drawerTarget === "closed"
        ? setAuxiliary(true, true, startTime)
        : undefined;
    drawerHeaderEntry?.cancel();
    drawerHeaderEntry = null;
    const exit = (drawerExit = {
      done: false,
      animation: animateDrawerHeader(opacity, 0, duration ?? 200, startTime),
      finished: null,
    });
    drawerGrip.inert = true;
    exit.finished = Promise.all([
      drawerAnimation?.finished,
      exit.animation.finished,
    ]).then(() => {
      if (drawerExit !== exit) return;
      exit.done = true;
      if (!active) syncAgendaEditor();
    });
    return exit.finished;
  }
  function clearDrawerExit() {
    if (!drawerExit) return;
    const exit = drawerExit;
    drawerExit = null;
    drawerGrip.inert = false;
    exit.animation?.cancel();
  }
  function toggleDrawer() {
    if (!active || drawerExit) return;
    if (!auxiliaryOpen) {
      drawerTab =
        editor.querySelector('.notification-tab[aria-selected="true"]')?.dataset
          .tab ?? drawerTab;
      if (!WorkTimeApp.ui.dateInfo?.openDrawerMini?.()) setAuxiliary(true);
      return;
    }
    setAuxiliary(false);
    editor
      .querySelector(`.notification-tab[data-tab="${drawerTab}"]`)
      ?.focus({ preventScroll: true });
  }
  function requestAuxiliary(event) {
    if (
      !active ||
      drawerExit ||
      !event.detail?.id ||
      !editor.classList.contains("agenda-sidebar")
    )
      return;
    const { id, open } = event.detail;
    if (open === undefined) {
      // Closed drawers and the music player open after the target is ready.
      if (!auxiliaryOpen || id === "music") return;
    }
    drawerTab = id;
    setAuxiliary(open ?? true);
  }
  function syncOverviewHost() {
    const narrow = window.matchMedia("(max-width: 1150px)").matches;
    if (!active || !narrow) overviewDialog.close();
    const host =
      active && narrow
        ? overviewDialog.querySelector(".agenda-overview-host")
        : summaryPage;
    if (summary.parentElement !== host) {
      actions.finishSidebarNavigation();
      host.append(summary);
    }
    return narrow;
  }
  function syncSidebarMode(narrow) {
    if (active === sidebarMode) return;
    const initial = sidebarMode === null;
    sidebarMode = active;
    if (initial && !active) return;
    if (
      !narrow &&
      monthModeTransition?.left &&
      monthModeTransition.target === active
    )
      return;
    actions.showAgendaSidebar(active ? summaryPage : null, {
      instant: initial || narrow || !canAnimate(),
    });
  }
  function canLeaveForm() {
    return !formOpen || !hasDraft() || window.confirm(t("discard"));
  }
  function discardForm() {
    reset();
    formOpen = false;
  }
  function leaveForm() {
    if (!canLeaveForm()) return false;
    discardForm();
    return true;
  }
  function returnToList() {
    if (!canLeaveForm()) return;
    return changeSidebar("agendaDayDetails", () => {
      discardForm();
      actions.render();
      $("agendaList").scrollTop = listScroll;
      const target =
        returnFocus?.isConnected && returnFocus.getClientRects().length
          ? returnFocus
          : $("agendaNew");
      target.focus({ preventScroll: true });
    });
  }
  function openForm() {
    if (!formOpen) listScroll = $("agendaList").scrollTop;
    returnFocus = document.activeElement;
    formOpen = true;
    void loadEditor();
    $("agendaStatus").textContent = "";
    setAuxiliary(false);
    overviewDialog.close();
  }
  function syncCritical() {
    const notices = [...$("editorInfo").querySelectorAll(".tone-error")].filter(
      (node) => !node.hidden && !node.classList.contains("hidden"),
    );
    const message = notices
      .map((node) =>
        node.querySelector(".notification-body")?.textContent.trim(),
      )
      .filter(Boolean)
      .join(" · ");
    if ($("agendaCritical").textContent !== message)
      $("agendaCritical").textContent = message;
    $("agendaCritical").hidden = !message;
  }
  const noticeObserver = new MutationObserver(syncCritical);
  noticeObserver.observe($("editorInfo"), {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "hidden"],
  });
  summary.insertAdjacentHTML(
    "afterbegin",
    `<section class="agenda-memo" data-left-motion-row aria-labelledby="agendaMemoLabel">
      <label id="agendaMemoLabel" for="agendaMemo"></label>
      <textarea data-ui="textarea" id="agendaMemo" rows="6" maxlength="10000" aria-describedby="agendaMemoStatus"></textarea>
      <span id="agendaMemoStatus" role="status" aria-live="polite" hidden></span>
      <button data-ui="button" id="agendaMemoRetry" type="button" class="ui-button" hidden></button>
    </section>`,
  );
  function renderMemo() {
    const input = $("agendaMemo");
    if (!memoDirty && !memoSaving && input.value !== (model.state.memo ?? ""))
      input.value = model.state.memo ?? "";
    $("agendaMemoLabel").textContent = t("memo");
    input.placeholder = t("memoHint");
    input.disabled = model.loadIssue === "unsupported";
    $("agendaMemoStatus").textContent = memoStatus
      ? t(memoStatus)
      : t("memoAutoSave");
    $("agendaMemoStatus").hidden = memoStatus !== "saveFailed";
    $("agendaMemoRetry").hidden = memoStatus !== "saveFailed";
    $("agendaMemoRetry").textContent = t("memoRetry");
  }
  function saveMemo() {
    if (memoSaving) return memoSavePromise;
    if (!memoDirty || disposed) return Promise.resolve();
    memoSavePromise = persistMemo();
    return memoSavePromise;
  }
  async function persistMemo() {
    const text = $("agendaMemo").value;
    memoSaving = true;
    memoStatus = "memoSaving";
    renderMemo();
    let persisted = false;
    try {
      persisted = (await application.saveMemo(text)).persisted;
    } catch {
      persisted = false;
    }
    if (disposed) return;
    memoSaving = false;
    memoDirty = !persisted || $("agendaMemo").value !== text;
    memoStatus = persisted ? "saved" : "saveFailed";
    actions.render();
    if (persisted && memoDirty) await saveMemo();
  }
  function values() {
    return {
      ...fields,
      ...schedule.values(),
    };
  }
  const hasDraft = () => JSON.stringify(values()) !== baseline;
  function times() {
    schedule.render();
    $("agendaDraft").hidden = !hasDraft();
    if (!formController) return;
    formController.update({
      editing: Boolean(editingId),
      busy,
      locked: busy || model.loadIssue === "unsupported",
    });
    queueMicrotask(resizeFields);
  }
  function resizeFields() {
    if (disposed || !formOpen) return;
    const title = $("agendaTitle");
    if (title.getClientRects().length) {
      title.style.height = "auto";
      title.style.height = title.scrollHeight + "px";
    }
    const note = $("agendaNote");
    if (note.getClientRects().length) {
      note.style.height = "auto";
      note.style.height =
        Math.min(240, Math.max(104, note.scrollHeight)) + "px";
    }
  }
  function reset(item = null) {
    closeRowMenus();
    schedule.close();
    editingId = item?.id || null;
    fields.title = item?.title || "";
    schedule.setValue({ ...item, date: item?.date || model.selected });
    fields.note = item?.note || "";
    fields.status = item?.status || "pending";
    baseline = JSON.stringify(values());
    $("agendaError").textContent = "";
    $("agendaFormTitle").textContent = t(item ? "edit" : "new");
    times();
  }
  function labelTime(item, compact = false) {
    if (!compact && (item.endDate ?? item.date) > item.date)
      return (
        WorkTimeApp.i18n.date(item.date) +
        (item.allDay ? "" : " " + item.start) +
        " — " +
        WorkTimeApp.i18n.date(item.endDate) +
        (item.allDay ? "" : " " + item.end)
      );
    return item.allDay
      ? t("allDay")
      : item.start + (item.end ? "–" + item.end : "");
  }
  function chipMarkup(item) {
    const selected = formOpen && editingId === item.id;
    return `<button data-ui="button" type="button" class="agenda-chip${item.status === "completed" ? " is-complete" : ""}${selected ? " is-selected" : ""}" aria-current="${selected}" data-agenda-edit="${esc(item.id)}" data-status="${item.status}" data-hint-text="${esc((item.allDay ? item.title : labelTime(item) + " · " + item.title) + " · " + statusLabel(item.status))}"><span class="agenda-chip-title"><span class="agenda-chip-title-text">${esc(item.title)}</span><span class="agenda-chip-status" data-status="${item.status}" role="img" aria-label="${esc(statusLabel(item.status))}"></span></span>${weekView && !item.allDay ? `<span class="agenda-chip-time">${esc(labelTime(item, true))}</span>` : ""}${weekView && item.note.trim() ? `<span class="agenda-chip-note">${esc(item.note)}</span>` : ""}${item.allDay || (item.end && rules.lastDate(item) > item.date) ? `<span class="agenda-resize-handle" data-agenda-resize="end" aria-hidden="true" data-hint-text="${esc(t("resizeEnd"))}"></span>` : ""}</button>`;
  }
  const agendaLayout = WorkTimeApp.ui.createAgendaLayout({
    calendar,
    getState: () => ({
      active,
      selectedDate:
        model.calendarSelected === undefined
          ? model.selected
          : model.calendarSelected,
      weeks: weekView,
      maxLanes: weekView === 1 ? 3 : null,
      items: weekView
        ? (model.state.agenda || []).filter(
            (item) => weekView !== 1 || item.allDay,
          )
        : monthItems,
      transitioning: !!weekTransition,
      staging: !!monthModeTransition?.staging,
      busy,
      switching: switchingMode,
      moving: movingAgenda,
      completing: !!completingAgenda,
    }),
    chip: chipMarkup,
    updateCompletion,
    takeChip: (item) => transferChips.get(item.id),
    edit,
    select,
    showDayAgenda,
    moreLabel: (count) => t("more", { count }),
  });
  agendaDrag = WorkTimeApp.ui.createAgendaDrag({
    calendar,
    getState: () => ({
      active: active && weekView !== 1,
      busy,
      readOnly: model.loadIssue === "unsupported",
      transitioning: !!weekTransition,
      draft: hasDraft(),
      items: model.state.agenda || [],
    }),
    settle() {
      stopIncoming();
      actions.finishCalendarNavigation();
      agendaLayout.stop();
      motion?.stop(calendar);
      for (const node of calendar.querySelectorAll(
        ".agenda-card-items, .agenda-lane-content",
      ))
        motion?.stop(node);
    },
    notify(text) {
      $("agendaStatus").textContent = text;
    },
    moreLabel: (count) => t("more", { count }),
    async save(item, target) {
      movingAgenda = true;
      try {
        const candidate = { ...item, updatedAt: new Date().toISOString() };
        if (
          !(await perform(() => application.saveAgenda(candidate), {
            deferRender: true,
          }))
        )
          return false;
        await changeSidebar("agendaForm", () => {
          model.selected = model.calendarSelected = target;
          openForm();
          reset(candidate);
          actions.render();
          const button = [...calendar.querySelectorAll(".agenda-chip")].find(
            (node) =>
              node.dataset.agendaEdit === item.id &&
              node.getClientRects().length,
          );
          button?.focus({ preventScroll: true });
        });
        // The drag controller owns release-to-destination motion and handoff.
        return true;
      } finally {
        movingAgenda = false;
      }
    },
  });
  const timetable = WorkTimeApp.ui.createAgendaTimetable({
    calendar,
    describe(item) {
      return {
        statusLabel: statusLabel(item.status),
        tooltip:
          labelTime(item) +
          " · " +
          item.title +
          " · " +
          statusLabel(item.status),
      };
    },
    getState: () => ({
      active,
      weeks: weekView,
      items: model.state.agenda || [],
      schedules: visibleWeekDates().map((date) =>
        WorkTimeApp.domain.schedule.scheduleForDate(model.state, date),
      ),
      selectedId: formOpen ? editingId : null,
      // null explicitly clears the highlight after navigation; the working
      // date remains valid for the editor without selecting its time card.
      selectedDate:
        model.calendarSelected === undefined
          ? model.selected
          : model.calendarSelected,
      busy,
      readOnly: model.loadIssue === "unsupported",
      transitioning: !!weekTransition || !!weekNavigation,
      draft: formOpen && hasDraft(),
      newItem:
        formOpen &&
        !editingId &&
        !(
          pendingCreateId &&
          (model.state.agenda || []).some((item) => item.id === pendingCreateId)
        )
          ? values()
          : null,
    }),
    chip: chipMarkup,
    edit,
    select,
    focusDraft() {
      actions.requestSettingsExit(() => {
        changeSidebar("agendaForm", () => {
          openForm();
          actions.render();
          focusTitle({ preventScroll: true });
        });
      });
    },
    create(fields) {
      if (busy || model.loadIssue === "unsupported") return;
      actions.requestSettingsExit(() => {
        if (hasDraft() && !window.confirm(t("discard"))) return;
        changeSidebar("agendaForm", () => {
          model.selected = model.calendarSelected = fields.date;
          openForm();
          reset();
          schedule.setValue(fields);
          baseline = JSON.stringify(values());
          actions.render();
          focusTitle({ preventScroll: true });
        });
      });
    },
    async save(item, date) {
      const draft =
        formOpen && editingId === item.id && hasDraft() ? values() : null;
      const candidate = { ...item, updatedAt: new Date().toISOString() };
      if (
        !(await perform(() => application.saveAgenda(candidate), {
          deferRender: true,
        }))
      )
        return false;
      model.selected = model.calendarSelected = date;
      // Timetable gestures select a date without going through select(). Keep
      // the all-day ribbon text anchored to that same date after either edge
      // is resized or a timed item is moved into another column.
      agendaLayout.selectTextDate(date);
      if (editingId === candidate.id) {
        reset(candidate);
        if (draft) {
          fields.title = draft.title;
          fields.note = draft.note;
          fields.status = draft.status;
        }
      }
      actions.render();
      return true;
    },
    notify(text) {
      $("agendaStatus").textContent = text;
    },
  });
  function stopModesMotion() {
    for (const animation of modesAnimations) animation.cancel();
    modesAnimations = [];
    modesRegion.hidden = !!model.batchMode;
    modesRegion.style.removeProperty("width");
    modesRegion.style.removeProperty("margin-right");
    modes.style.removeProperty("opacity");
    modes.style.removeProperty("transform");
    modesDivider.style.removeProperty("opacity");
  }
  function renderModes() {
    const hidden = !!model.batchMode;
    if (modesHidden === hidden) return;
    const animate = modesHidden !== null && canAnimate();
    const width = modesRegion.getBoundingClientRect().width;
    const margin = getComputedStyle(modesRegion).marginRight;
    const dividerOpacity = getComputedStyle(modesDivider).opacity;
    const painted = getComputedStyle(modes);
    const from = { opacity: painted.opacity, transform: painted.transform };
    for (const animation of modesAnimations) animation.cancel();
    modesAnimations = [];
    modesHidden = hidden;
    modesRegion.inert = hidden;
    modesRegion.setAttribute("aria-hidden", String(hidden));
    modesRegion.hidden = false;
    modesRegion.style.removeProperty("width");
    modesRegion.style.removeProperty("margin-right");
    modes.style.removeProperty("opacity");
    modes.style.removeProperty("transform");
    const expandedWidth = modesRegion.getBoundingClientRect().width;
    if (!animate) {
      modesRegion.hidden = hidden;
      return;
    }
    const gap =
      parseFloat(getComputedStyle(modesRegion.parentElement).columnGap) || 0;
    modesRegion.style.width = hidden ? "0px" : expandedWidth + "px";
    modesRegion.style.marginRight = hidden ? -gap + "px" : "0px";
    modes.style.opacity = hidden ? "0" : "1";
    modes.style.transform = hidden ? "translateX(-8px)" : "none";
    modesDivider.style.opacity = hidden ? "0" : "1";
    const startTime = document.timeline?.currentTime;
    const animations = [
      animationCompat.animate(
        modes,
        [
          width ? from : { opacity: 0, transform: "translateX(-8px)" },
          { opacity: modes.style.opacity, transform: modes.style.transform },
        ],
        {
          duration: hidden ? 160 : 200,
          delay: hidden ? 0 : 40,
          easing: hidden
            ? "cubic-bezier(0.4, 0, 0.8, 1)"
            : "cubic-bezier(0.2, 0.65, 0.3, 1)",
          fill: "both",
        },
        startTime,
      ),
      animationCompat.animate(
        modesRegion,
        [
          { width: width + "px", marginRight: width ? margin : -gap + "px" },
          {
            width: modesRegion.style.width,
            marginRight: modesRegion.style.marginRight,
          },
        ],
        {
          duration: 200,
          delay: hidden ? 160 : 0,
          easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
          fill: "both",
        },
        startTime,
      ),
      animationCompat.animate(
        modesDivider,
        [
          { opacity: width ? dividerOpacity : 0 },
          { opacity: modesDivider.style.opacity },
        ],
        {
          duration: 160,
          delay: hidden ? 0 : 40,
          easing: "ease-out",
          fill: "both",
        },
        startTime,
      ),
    ];
    modesAnimations = animations;
    Promise.all(animations.map((animation) => animation.finished)).then(() => {
      if (modesAnimations !== animations) return;
      stopModesMotion();
    });
  }
  function renderToolbar() {
    renderModes();
    const key = model.analysisMode
      ? "analysis"
      : model.yearMode
        ? "year"
        : active
          ? "agenda"
          : "attendance";
    const incoming = toolbarControls[key];
    workspace.classList.toggle("agenda-mode", active);
    if (incoming) incoming.dataset.toolbarSource = key;
    viewToggle.dataset.view = ["month", "week", "fortnight", "threeweek"][
      weekView
    ];
    viewToggle.dataset.agendaView = String(weekView);
    if (key === "agenda") renderAgendaDisplay();
    if (key === "year") renderYearDisplay(busy);
    if (monthModeTransition?.toolbar && !monthModeTransition.committed)
      return monthModeTransition.toolbar;
    return renderContextToolbar(incoming);
  }
  function getDrawerEntryTop() {
    const area = auxiliaryArea.getBoundingClientRect();
    if (area.height) return area.top;
    const panel = WorkTimeApp.ui.sidebarApps?.panel?.getBoundingClientRect();
    if (panel?.height) return panel.top;
  }
  function syncAgendaEditor(instant = monthModeTransition?.instant) {
    if (monthModeTransition?.sidebarPending || deferredAgendaSidebar) return;
    const wasDrawer = editor.classList.contains("agenda-sidebar");
    const leaving = !active && wasDrawer;
    if (
      leaving &&
      !instant &&
      !drawerExit?.done &&
      canAnimate() &&
      animateDrawerExit()
    )
      return;
    const entering = active && !wasDrawer && !instant && canAnimate();
    const from = entering ? getDrawerEntryTop() : undefined;
    editor.classList.toggle("agenda-sidebar", active);
    pane.hidden = !active;
    WorkTimeApp.ui.dateInfo?.syncAgendaDrawerLayout?.();
    if (entering)
      animateDrawerLayout("closed", from, {
        revealGrip: true,
        startTime: document.timeline?.currentTime,
      });
    if (leaving) {
      clearDrawerExit();
      setAuxiliary(false);
    }
  }
  function monthPaintKey() {
    return [
      model.state,
      model.revision,
      model.month,
      model.selected,
      model.today,
      WorkTimeApp.i18n.language,
      window.innerWidth,
      window.innerHeight,
    ];
  }
  function visibleMonthItems(items, dates) {
    return dates.length
      ? items.filter((item) => rules.overlaps(item, dates[0], dates.at(-1)))
      : [];
  }
  function hasPreparedAgendaMonth() {
    const key = monthPaintKey();
    return (
      preparedMonth?.every((value, index) => value === key[index]) &&
      (!preparedMonthUsesLanes || agendaLayout.canRestoreMonth())
    );
  }
  function syncAgendaCommands() {
    for (const [id, key] of [
      ["prevMonth", "prevWeek"],
      ["nextMonth", "nextWeek"],
    ]) {
      $(id).setAttribute(
        "aria-label",
        weekView
          ? t(key)
          : WorkTimeApp.i18n.t(
              id === "prevMonth" ? "copy.69bb1687b5" : "copy.8c9b38e26d",
            ),
      );
    }
    $("monthTitle").tabIndex = -1;
    $("monthTitle").setAttribute("aria-disabled", "true");
    $("monthTitle").setAttribute(
      "aria-label",
      t("agenda") + (weekLabelText ? " " + weekLabelText : ""),
    );
    $("analysisToggle").disabled = busy;
    $("batchToggle").disabled = true;
  }
  function render({ retainedMonth = false } = {}) {
    if (disposed) return;
    rememberView();
    renderToolbar();
    if (!active || busy) {
      closeRowMenus();
      schedule.close();
    }
    schedule.render();
    renderMemo();
    modes.setAttribute(
      "aria-label",
      t("agenda") + " / " + WorkTimeApp.i18n.t("analysis.toggle"),
    );
    finishWeekTransition();
    syncAgendaEditor();
    const focusesToday =
      !model.yearMode &&
      !model.analysisMode &&
      ((active && weekView > 0) || model.month === model.today.slice(0, 7));
    const todayKey = model.yearMode
      ? "calendarHint.thisYear"
      : focusesToday
        ? "calendarHint.today"
        : "calendarHint.thisMonth";
    $("todayButton").setAttribute("aria-label", WorkTimeApp.i18n.t(todayKey));
    $("todayButton").setAttribute("data-i18n-aria-label", todayKey);
    if (!(retainedMonth && monthModeTransition && applyRetainedMonthCards()))
      applyWeekLayout();
    timetable.render();
    updateWeekLabel();
    controls.hidden = !active;
    for (const node of controls.querySelectorAll("[data-agenda-text]")) {
      const label = t(node.dataset.agendaText);
      if (node.textContent !== label)
        WorkTimeApp.ui.native.updateButton(node, { children: label });
    }
    const narrowOverview = syncOverviewHost();
    overviewDialog.setAttribute("aria-label", t("overviewMemo"));
    overviewDialog.querySelector("h2").textContent = t("overviewMemo");
    const overviewClose = $("agendaOverviewClose");
    const closeLabel = t("pickerClose");
    if (overviewClose.textContent !== closeLabel)
      WorkTimeApp.ui.native.updateButton(overviewClose, {
        children: closeLabel,
      });
    if (!monthModeTransition?.sidebarPending && !deferredAgendaSidebar)
      setAuxiliary(auxiliaryOpen);
    pane.querySelector(".agenda-editor-body").hidden = !formOpen;
    $("agendaDayDetails").hidden = formOpen;
    pane.querySelector(".agenda-day-toolbar").hidden = !formOpen;
    pane.querySelector(".agenda-editor-footer").hidden = !formOpen;
    $("agendaBack").hidden = !formOpen;
    $("agendaBack").dataset.hintText = t("backToList");
    $("agendaBack").setAttribute("aria-label", t("backToList"));
    $("agendaFormTitle").textContent = t(editingId ? "edit" : "new");
    for (const node of modes.querySelectorAll("[data-agenda-text]"))
      node.textContent = t(node.dataset.agendaText);
    $("agendaMode").dataset.hintText = t(active ? "attendance" : "agenda");
    $("agendaMode").setAttribute(
      "aria-label",
      $("agendaMode").dataset.hintText,
    );
    $("agendaMode").setAttribute("aria-pressed", String(active));
    $("agendaMode").disabled = model.batchMode;
    $("agendaNew").dataset.hintText = t("new");
    $("agendaNew").setAttribute("aria-label", t("new"));
    $("agendaNew").disabled = busy || model.loadIssue === "unsupported";
    $("agendaBack").disabled = busy;
    if (!active) {
      agendaLayout.render();
      timetable.render();
      syncSidebarMode(narrowOverview);
      return;
    }
    for (const node of pane.querySelectorAll("[data-agenda-text]"))
      node.textContent = t(node.dataset.agendaText);
    $("agendaFormTitle").textContent = t(editingId ? "edit" : "new");
    const { i18n } = WorkTimeApp;
    const dateHeader = [
      i18n.language,
      model.selected,
      model.today?.slice(0, 4),
    ].join("|");
    if (dateHeader !== renderedDateHeader) {
      closeRowMenus();
      const date = $("agendaDateValue");
      const sameYear = model.selected.slice(0, 4) === model.today?.slice(0, 4);
      date.dateTime = model.selected;
      date.textContent = i18n.date(model.selected, {
        year: sameYear ? undefined : "numeric",
        month: i18n.config.cjk ? "long" : "short",
      });
      $("agendaWeekday").textContent = i18n.weekday(model.selected);
      renderedDateHeader = dateHeader;
    }
    $("agendaFields").disabled = busy || model.loadIssue === "unsupported";
    syncAgendaCommands();
    if (monthModeTransition?.staging) {
      monthModeTransition.narrowOverview = narrowOverview;
      return;
    }
    if (monthModeTransition?.reuseContent && hasPreparedAgendaMonth()) {
      agendaLayout.restoreMonth();
      syncSidebarMode(narrowOverview);
      return;
    }
    renderAgendaContent(narrowOverview).next();
  }
  function* renderAgendaContent(narrowOverview, staged = false, cardRects) {
    const { i18n } = WorkTimeApp;
    const items = model.state.agenda || [];
    const addedIds = new Set(
      items
        .filter((item) => !renderedAgendaIds.has(item.id))
        .map((item) => item.id),
    );
    const nextAgendaIds = new Set(items.map((item) => item.id));
    const removedSelector = [...renderedAgendaIds]
      .filter((id) => !nextAgendaIds.has(id))
      .map((id) => `.agenda-chip[data-agenda-edit="${CSS.escape(id)}"]`)
      .join(",");
    renderedAgendaIds = nextAgendaIds;
    const cards = [
      ...calendar.querySelectorAll(".day[data-date], .day[data-preview-date]"),
    ];
    const visibleDates = cards.map(cardDate);
    const datesKey = [model.selected, ...visibleDates].join(",");
    if (items !== dateItemsSource || datesKey !== dateItemsKey) {
      monthItems = visibleMonthItems(items, visibleDates);
      dateItems = rules.forDates(
        visibleDates.includes(model.selected) ? monthItems : items,
        [model.selected, ...visibleDates],
      );
      dateItemsSource = items;
      dateItemsKey = datesKey;
    }
    const selectedItems = dateItems.get(model.selected);
    $("agendaListCount").textContent = i18n.plural(
      selectedItems.length,
      "agenda.oneEvent",
      "agenda.eventCount",
    );
    renderDeleteFeedback();
    $("agendaDayDetails").setAttribute(
      "aria-label",
      WorkTimeApp.i18n.date(model.selected) + " · " + t("agenda"),
    );
    WorkTimeApp.ui.workspaceViews.AgendaList($("agendaList"), {
      items: selectedItems.map((item) => ({
        ...item,
        time: labelTime(item),
        statusLabel: statusLabel(item.status),
      })),
      disabled:
        model.loadIssue === "unsupported" || (busy && !completingAgenda),
    });
    // Decorate the existing keyed day cards; the calendar owns dates, headers,
    // selection, adjacent days, weather layers and responsive grid geometry.
    const useLanes =
      weekView > 0 ||
      monthItems.some((item) => rules.lastDate(item) > item.date);
    transferChips.clear();
    if (
      movingAgenda &&
      useLanes !== calendar.classList.contains("agenda-lane-view")
    ) {
      for (const node of calendar.querySelectorAll(
        ".agenda-chip:not(.continues-before):not(.continues-after)",
      )) {
        const item = items.find((item) => item.id === node.dataset.agendaEdit);
        if (!item) continue;
        transferChips.set(item.id, node);
        const template = document.createElement("template");
        template.innerHTML = chipMarkup(item);
        chipSignatures.set(node, template.content.firstElementChild.outerHTML);
      }
    }
    const visibleDateSet = new Set(visibleDates);
    for (const date of renderedContents.keys())
      if (!visibleDateSet.has(date)) renderedContents.delete(date);
    let chunk = [];
    for (const card of cards) {
      const date = cardDate(card);
      const entries = dateItems.get(date);
      let host = card.querySelector(".agenda-card-items");
      if (!host && (useLanes || !entries.length)) {
        renderedContents.set(date, "");
        continue;
      }
      if (!host) {
        host = document.createElement("div");
        host.className = "agenda-card-items";
        card.append(host);
      }
      const html = useLanes
        ? ""
        : entries.map(chipMarkup).join("") +
          (!weekView && entries.length
            ? `<button data-ui="button" type="button" class="agenda-more" data-agenda-date="${date}" hidden>${esc(WorkTimeApp.i18n.number(entries.length))}+</button>`
            : "");
      const previous = renderedContents.get(date);
      const changed =
        previous !== undefined &&
        previous !== html &&
        addedIds.size > 0 &&
        !staged &&
        !switchingMode &&
        !movingAgenda &&
        !completingAgenda;
      const removed =
        removedSelector && !staged && !switchingMode && !movingAgenda
          ? captureContent(card, removedSelector)
          : [];
      if (previous !== html || (!host.childElementCount && html)) {
        fittedHosts.delete(host);
        updateMarkup(host, html);
        WorkTimeApp.ui.native.upgradeButtons(
          host,
          ".agenda-more",
          { layout: "content" },
          scope.signal,
        );
      }
      renderedContents.set(date, html);
      if (!observedHosts.has(host)) {
        observedHosts.add(host);
        contentObserver.observe(host);
      }
      if (changed)
        for (const chip of host.querySelectorAll(".agenda-chip"))
          if (addedIds.has(chip.dataset.agendaEdit)) revealIncoming(chip);
      if (removed.length) revealContent(card, removed, 0, []);
      if (staged && !useLanes) {
        chunk.push(host);
        if (chunk.length === 7) {
          fitMonthCards(chunk);
          chunk = [];
          yield;
        }
      }
    }
    for (const host of observedHosts) {
      if (!calendar.contains(host)) {
        WorkTimeApp.ui.native.destroyButtons(host);
        contentObserver.unobserve(host);
        observedHosts.delete(host);
      }
    }
    if (!preparingWeekLayout) {
      if (staged) {
        if (!useLanes && chunk.length) fitMonthCards(chunk);
        yield* agendaLayout.renderRows({ staged: true, cardRects });
      } else {
        agendaLayout.render();
        if (!useLanes) fitMonthCards();
      }
    }
    // Lane geometry is cached, so selection must also update retained segments.
    for (const chip of calendar.querySelectorAll(".agenda-chip")) {
      const selected = formOpen && chip.dataset.agendaEdit === editingId;
      chip.classList.toggle("is-selected", selected);
      chip.setAttribute("aria-current", String(selected));
    }
    transferChips.clear();
    const dates = weekDates();
    $("calendarFoot").textContent = weekView
      ? t("weekCount", {
          start: WorkTimeApp.i18n.date(dates[0]),
          end: WorkTimeApp.i18n.date(dates[dates.length - 1]),
          count: items.filter((item) =>
            rules.overlaps(item, dates[0], dates[dates.length - 1]),
          ).length,
        })
      : t("monthCount", {
          count: monthItems.filter((item) =>
            rules.overlaps(item, model.month + "-01", model.month + "-31"),
          ).length,
        });
    // Global pending groups are independent of the currently selected day.
    if (pendingGroupsSource !== items || pendingGroupsDate !== model.today) {
      const otherPending = items
        .filter((item) => ["pending", "in-progress"].includes(item.status))
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            Number(b.allDay) - Number(a.allDay) ||
            a.start.localeCompare(b.start) ||
            a.createdAt.localeCompare(b.createdAt),
        );
      pendingGroups = [
        [
          "overdue",
          otherPending.filter((item) => rules.lastDate(item) < model.today),
        ],
        [
          "today",
          otherPending.filter((item) =>
            rules.overlaps(item, model.today, model.today),
          ),
        ],
        ["upcoming", otherPending.filter((item) => item.date > model.today)],
      ].filter(([, list]) => list.length);
      pendingGroupsSource = items;
      pendingGroupsDate = model.today;
    }
    WorkTimeApp.ui.workspaceViews.AgendaOverview($("agendaOverview"), {
      groups: pendingGroups.map(([key, list]) => ({
        key,
        count: list.length,
        expanded: expandedGroups.has(key),
        items: list
          .slice(0, expandedGroups.has(key) ? list.length : 3)
          .map((item) => ({
            id: item.id,
            title: item.title,
            time:
              (item.endDate ?? item.date) > item.date
                ? labelTime(item)
                : WorkTimeApp.i18n.date(item.date) + " · " + labelTime(item),
          })),
      })),
    });
    syncSidebarMode(narrowOverview);
    times();
    agendaDrag?.refresh();
    timetable.render();
    preparedMonth = weekView || preparingWeekLayout ? null : monthPaintKey();
    preparedMonthUsesLanes = useLanes;
  }
  function select(
    date,
    keepEditor = false,
    navigate = false,
    retainSelection = false,
  ) {
    if (!keepEditor && formOpen) {
      if (!canLeaveForm()) return;
      return changeSidebar("agendaDayDetails", () => {
        discardForm();
        select(date, keepEditor, navigate, retainSelection);
      });
    }
    if (!keepEditor && !leaveForm()) return;
    if (!keepEditor) agendaLayout.selectTextDate(date);
    if (!keepEditor && date !== model.selected) listScroll = 0;
    agendaDrag?.cancel();
    timetable.cancel();
    finishWeekNavigation();
    const inRange =
      active &&
      !navigate &&
      (weekView
        ? weekDates().includes(date)
        : dayCards().some((card) => cardDate(card) === date));
    if (!inRange && !navigate && !keepEditor) {
      navigateAgenda(date, false);
      return;
    }
    if (!inRange) {
      model.agendaViewAnchor = date;
      model.month = date.slice(0, 7);
    }
    if (navigate && retainSelection)
      actions.retainCalendarSelection(weekView ? weekDates() : null, date);
    else model.selected = model.calendarSelected = date;
    if (!hasDraft() && !keepEditor) reset();
    actions.render();
  }
  function showDayAgenda(date) {
    actions.requestSettingsExit(() => select(date));
  }
  function edit(id, keepView = false, clickedDate = null, focusEditor = true) {
    const item = (model.state.agenda || []).find((entry) => entry.id === id);
    if (!item || busy) return false;
    if (focusEditor && !$("settingsPane").hidden) {
      actions.requestSettingsExit(() => edit(id, keepView, clickedDate));
      return false;
    }
    const retainDraft = !focusEditor && formOpen && editingId === id;
    if (!retainDraft && hasDraft() && !window.confirm(t("discard")))
      return false;
    if ($("settingsPane").hidden) changeSidebar("agendaForm", paintEdit);
    else paintEdit();
    return true;

    function paintEdit() {
      if (disposed) return;
      const current = (model.state.agenda || []).find(
        (entry) => entry.id === id,
      );
      if (!current) return;
      openForm();
      if (!retainDraft) reset(current);
      if (keepView || rules.overlaps(current, model.selected, model.selected)) {
        // A list item can span several days. Keep the chosen date if it overlaps.
        if (keepView) {
          const date =
            clickedDate && rules.overlaps(current, clickedDate, clickedDate)
              ? clickedDate
              : current.date;
          model.selected = model.calendarSelected = date;
          if (clickedDate) agendaLayout.selectTextDate(date);
        }
        actions.render();
      } else select(current.date, true);
      // Keep pointer gestures on their original surface while opening the form.
      if (!focusEditor) return;
      const behavior = canAnimate() ? "smooth" : "instant";
      pane
        .querySelector(".agenda-editor-body")
        .scrollTo({ top: 0, left: 0, behavior });
      if (window.innerWidth <= 1150)
        pane.scrollIntoView({ block: "start", behavior });
      focusTitle({ preventScroll: true });
    }
  }
  async function perform(
    operation,
    { deferRender = false, success = "saved" } = {},
  ) {
    if (busy) return false;
    $("agendaError").textContent = "";
    $("agendaStatus").textContent = "";
    busy = true;
    // Drag saves keep their existing surfaces painted until the caller has
    // reconciled the selected date and editor. Busy still guards all actions.
    if (!deferRender) render();
    try {
      const result = await operation();
      if (disposed) return false;
      if (!result.persisted) throw Error(t("saveFailed"));
      if (success) $("agendaStatus").textContent = t(success);
      return true;
    } catch {
      if (!disposed) $("agendaError").textContent = t("saveFailed");
      return false;
    } finally {
      busy = false;
      if (!disposed && !deferRender) actions.render();
    }
  }
  function renderDeleteFeedback() {
    $("agendaDeleteFeedback").hidden = !deletedAgenda;
    $("agendaUndoDelete").disabled = busy || model.loadIssue === "unsupported";
    const status = $("agendaDeleteStatus");
    const message = deletedAgenda
      ? t("deletedEvent", { title: deletedAgenda.title })
      : "";
    if (status.textContent !== message) status.textContent = message;
  }
  function focusAgendaEntry(id) {
    const entry = $("agendaList").querySelector(
      `[data-agenda-edit="${CSS.escape(id)}"]`,
    );
    (entry || $("agendaNew")).focus({ preventScroll: true });
    entry?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
  }
  function canFocusDayDetails() {
    const { activeElement } = document;
    return (
      active &&
      !formOpen &&
      (activeElement === document.body ||
        $("agendaDayDetails").contains(activeElement))
    );
  }
  async function click(event) {
    const button = event.target.closest("button");
    if (!button || button.disabled || busy) return;
    if (button.id === "agendaUndoDelete" && deletedAgenda) {
      const item = deletedAgenda;
      const restored = await perform(() =>
        application.saveAgenda(item, { ifMissing: true }),
      );
      if (disposed) return;
      if (restored) {
        const returnFocus = canFocusDayDetails();
        deletedAgenda = null;
        renderDeleteFeedback();
        if (returnFocus) focusAgendaEntry(item.id);
      } else if (canFocusDayDetails()) {
        $("agendaUndoDelete").focus({ preventScroll: true });
      }
      return;
    }
    if (button.dataset.agendaExpand) {
      const key = button.dataset.agendaExpand;
      if (expandedGroups.has(key)) expandedGroups.delete(key);
      else expandedGroups.add(key);
      actions.render();
      summary
        .querySelector(`[data-agenda-expand="${key}"]`)
        ?.focus({ preventScroll: true });
    }
    if (button.dataset.agendaDate) select(button.dataset.agendaDate);
    if (button.dataset.agendaEdit) {
      itemMenu.close(true);
      edit(button.dataset.agendaEdit);
    }
    if (button.dataset.agendaJump) edit(button.dataset.agendaJump);
    if (button.dataset.agendaMore) {
      openItemMenu(button);
      return;
    }
    if (button.dataset.agendaStatus) {
      openStatusMenu(button);
      return;
    }
    if (button.dataset.agendaStatusChoice) {
      const id = statusMenu.element.dataset.agendaId;
      const item = (model.state.agenda || []).find((entry) => entry.id === id);
      const status = button.dataset.agendaStatusChoice;
      statusMenu.close(true);
      if (!item || item.status === status) return;
      completingAgenda = item.id;
      try {
        await perform(() =>
          application.saveAgenda({
            ...item,
            status,
            updatedAt: new Date().toISOString(),
          }),
        );
      } finally {
        completingAgenda = null;
        pane
          .querySelector(`[data-agenda-status="${CSS.escape(item.id)}"]`)
          ?.focus({ preventScroll: true });
      }
      return;
    }
    const id = button.dataset.agendaDelete;
    if (!id) return;
    itemMenu.close(true);
    const item = (model.state.agenda || []).find((entry) => entry.id === id);
    if (!item) return;
    const removed = await perform(() => application.removeAgenda(item.id), {
      success: null,
    });
    if (disposed) return;
    if (removed) {
      deletedAgenda = item;
      renderDeleteFeedback();
      if (canFocusDayDetails())
        $("agendaUndoDelete").focus({ preventScroll: true });
    } else if (canFocusDayDetails()) {
      $("agendaList")
        .querySelector(`[data-agenda-more="${CSS.escape(item.id)}"]`)
        ?.focus({ preventScroll: true });
    }
  }
  function setActive(value) {
    agendaDrag?.cancel();
    if (value && !active) clearDrawerExit();
    active = value && isDevelopmentEnabled();
    if (active) {
      model.agendaViewAnchor = model.selected;
      model.month = model.selected.slice(0, 7);
    }
    model.agendaViewWeeks = active ? weekView : 0;
  }
  function isMonthModeSwitch(view) {
    return (
      (view === "agenda" ||
        (view === "calendar" && (active || monthModeTask))) &&
      !weekView &&
      !model.yearMode &&
      !model.analysisMode &&
      !model.batchMode &&
      !model.schedulePreview &&
      model.selected.slice(0, 7) === model.month
    );
  }
  function revealModeContent(animate) {
    pendingWeekModeContent = null;
    delete calendar.dataset.agendaContentPending;
    if (!animate || !active || !canAnimate()) return;
    const selector = calendar.classList.contains("agenda-lane-view")
      ? ":scope > .agenda-week-layers:has(.agenda-chip), .agenda-day-more, .timetable-scroll"
      : ":scope > .day > .agenda-card-items:has(.agenda-chip)";
    return Promise.all(
      [...calendar.querySelectorAll(selector)]
        .filter((node) => node.getClientRects().length)
        .map((node) => revealIncoming(node, 0, false)),
    );
  }
  const monthCardStyleProperties = [
    "backgroundColor",
    "borderColor",
    "borderRadius",
    "boxShadow",
    "opacity",
  ];
  function captureMonthModeCards() {
    return new Map(
      dayCards().map((card) => {
        const style = window.getComputedStyle(card);
        return [
          cardDate(card),
          {
            rect: card.getBoundingClientRect(),
            paint: Object.fromEntries(
              monthCardStyleProperties.map((property) => [
                property,
                style[property],
              ]),
            ),
          },
        ];
      }),
    );
  }
  function animateMonthModeCards(before, cardRects) {
    const plans = dayCards().flatMap((element) => {
      const previous = before.get(cardDate(element));
      const rect = element.getBoundingClientRect();
      cardRects?.set(element, rect);
      if (!previous || !rect.width || !rect.height) return [];
      const old = previous.rect;
      if (!old.width || !old.height) return [];
      const start = {},
        end = {};
      const style = window.getComputedStyle(element);
      for (const property of monthCardStyleProperties) {
        if (previous.paint[property] === style[property]) continue;
        start[property] = previous.paint[property];
        end[property] = style[property];
      }
      if (
        Math.abs(old.left - rect.left) > 0.5 ||
        Math.abs(old.top - rect.top) > 0.5 ||
        Math.abs(old.width - rect.width) > 0.5 ||
        Math.abs(old.height - rect.height) > 0.5
      ) {
        start.transform = `translate(${old.left - rect.left}px, ${old.top - rect.top}px) scale(${old.width / rect.width}, ${old.height / rect.height})`;
        end.transform = "none";
        start.transformOrigin = end.transformOrigin = "0 0";
      }
      if (!Object.keys(start).length) return [];
      return [
        {
          element,
          frames: [start, end],
          options: {
            duration: calendarMotion.navigationDuration,
            easing: calendarMotion.easing,
            fill: "both",
          },
        },
      ];
    });
    return motion.animateCalendar(plans);
  }
  function releaseMonthLock(transition) {
    if (transition.unlock) {
      transition.unlock();
      transition.unlock = null;
    }
  }
  function stageAgendaMonth(transition, cardRects) {
    return new Promise((resolve, reject) => {
      let frame, content, key;
      function clear() {
        if (frame !== undefined) window.cancelAnimationFrame(frame);
        content?.return();
        transition.finishContent = null;
        transition.staging = false;
        calendar.removeAttribute("aria-busy");
      }
      function finish(ready) {
        clear();
        transition.arriveContent(ready);
        resolve();
      }
      function step() {
        if (disposed || !active || !isDevelopmentEnabled())
          return finish(false);
        const next = monthPaintKey();
        if (!key || key.some((value, index) => value !== next[index])) {
          content?.return();
          content = renderAgendaContent(
            transition.narrowOverview,
            true,
            cardRects,
          );
          key = next;
        }
        const previous = switchingMode;
        switchingMode = true;
        try {
          if (content.next().done) finish(true);
          else frame = window.requestAnimationFrame(step);
        } catch (error) {
          clear();
          transition.arriveContent(false);
          reject(error);
        } finally {
          switchingMode = previous;
        }
      }
      transition.finishContent = (ready) => {
        if (ready) {
          content?.return();
          transition.staging = false;
          renderAgendaContent(transition.narrowOverview).next();
        }
        finish(ready);
      };
      // Give the card motion a paint before building hidden agenda rows.
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(step);
      });
    });
  }
  function finishMonthMode(cancel) {
    if (cancel) monthModeWanted = null;
    const transition = monthModeTransition;
    if (!transition) return;
    transition.instant = true;
    for (const effect of transition.cardEffects ?? []) effect.cancel();
    for (const card of transition.outgoingCards ?? []) stopOutgoing(card);
    delete calendar.dataset.agendaContentPending;
    transition.cancelled ||= cancel && !transition.committed;
    if (transition.cancelled) transition.arrive(false);
    transition.finishContent?.(!disposed && active && isDevelopmentEnabled());
    releaseMonthLock(transition);
    transition.sidebar?.finish();
    actions.finishSidebarNavigation();
    if (transition.toolbar) {
      const key = model.analysisMode
        ? "analysis"
        : model.yearMode
          ? "year"
          : active
            ? "agenda"
            : "attendance";
      finishContextToolbar(toolbarControls[key]);
    }
    stopIncoming();
    transition.stopWaiting();
  }
  async function switchMonthMode(target) {
    const month = model.month;
    const sidebar = WorkTimeApp.ui.rightSidebarMotion;
    const startTime = document.timeline?.currentTime;
    let arrive, arriveContent, stopWaiting;
    const handoff = new Promise((resolve) => {
      arrive = resolve;
    });
    const contentHandoff = new Promise((resolve) => {
      arriveContent = resolve;
    });
    const interrupted = new Promise((resolve) => {
      stopWaiting = resolve;
    });
    const transition = (monthModeTransition = {
      target,
      sidebar,
      arrive,
      arriveContent,
      stopWaiting,
      instant: !canAnimate(),
      committed: false,
      sidebarPending: false,
      cancelled: false,
      unlock: null,
      left: null,
      toolbar: null,
      enter: null,
    });
    const valid = () =>
      !disposed &&
      !transition.cancelled &&
      (transition.committed ||
        (!busy &&
          (!target || isDevelopmentEnabled()) &&
          model.month === month &&
          isMonthModeSwitch(target ? "agenda" : "calendar")));
    stopIncoming();
    const commitCalendar = () => {
      const before = target && !transition.instant && captureMonthModeCards();
      const snapshots = new Map(
        !target && !transition.instant
          ? [calendar, ...dayCards()].map((card) => [
              card,
              captureContent(
                card,
                card === calendar
                  ? ":scope > .agenda-week-layers:not(.agenda-content-outgoing)"
                  : ":scope > .agenda-card-items:not(.agenda-content-outgoing)",
              ),
            ])
          : [],
      );
      setActive(target);
      if (!target)
        model.selected = model.calendarSelected =
          WorkTimeApp.domain.calendar.attendanceFocusDate(
            month,
            clock.today(),
            model.state.days,
          );
      transition.committed = true;
      transition.reuseContent = target && hasPreparedAgendaMonth();
      transition.staging =
        target &&
        !transition.instant &&
        !transition.reuseContent &&
        !!model.state.agenda?.length;
      if (before) calendar.dataset.agendaContentPending = "true";
      if (transition.staging) calendar.setAttribute("aria-busy", "true");
      switchingMode = true;
      try {
        actions.render({
          reuseCalendarSurface: true,
          animateCalendarContent: false,
          deferEditor: transition.sidebarPending,
        });
        // Keep the outgoing agenda visible after attendance hides its source.
        transition.outgoingCards = [...snapshots.keys()];
        for (const [card, content] of snapshots)
          revealContent(card, content, 0, [], {
            leaveDuration: calendarMotion.contentLeaveDuration,
          });
        if (before) {
          const cardRects = transition.staging ? new Map() : undefined;
          const effects = (transition.cardEffects = animateMonthModeCards(
            before,
            cardRects,
          ));
          const morphed = effects.length
            ? Promise.all(effects.map((effect) => effect.finished))
            : null;
          if (transition.staging)
            transition.contentWork = stageAgendaMonth(transition, cardRects);
          transition.enter = Promise.all([morphed, contentHandoff])
            .then(([, ready]) =>
              revealModeContent(ready && valid() && !transition.instant),
            )
            .finally(() => releaseMonthLock(transition));
        } else if (!transition.instant) {
          transition.enter = Promise.all(
            dayCards().flatMap((card) =>
              visibleContent(card).map((element) =>
                revealIncoming(element, 0, false),
              ),
            ),
          );
        }
        transition.arrive(true);
        if (!transition.staging) transition.arriveContent(true);
      } finally {
        switchingMode = false;
      }
    };
    const start = () => {
      if (!valid() || transition.instant || !canAnimate()) return;
      if (calendar.contains(document.activeElement))
        WorkTimeApp.ui.workspaceViews.focusMenu();
      const inert =
        calendar.inert && !calendar.classList.contains("is-overtime-applying");
      calendar.dataset.agendaMonthSwitch = "true";
      calendar.inert = true;
      transition.unlock = () => {
        delete calendar.dataset.agendaMonthSwitch;
        calendar.inert =
          inert ||
          model.yearMode ||
          !!model.analysisMode ||
          calendar.classList.contains("is-overtime-applying");
      };
      if (!window.matchMedia("(max-width: 1150px)").matches)
        transition.left = actions.showAgendaSidebar(
          target ? summaryPage : null,
          { handoff: target ? contentHandoff : handoff, startTime },
        );
      transition.toolbar = renderContextToolbar(
        toolbarControls[target ? "agenda" : "attendance"],
        handoff,
      );
      // Keep the old editor mounted while the calendar starts its own motion.
      transition.sidebarPending = true;
      commitCalendar();
      return transition.contentWork;
    };
    const commit = ({ instant = false } = {}) => {
      if (!valid()) return;
      transition.instant ||= instant || !canAnimate();
      if (!target) discardForm();
      actions.closeSettings?.({ animate: false });
      WorkTimeApp.ui.overtimeApplication?.close();
      transition.sidebarPending = false;
      if (!target) releaseMonthLock(transition);
      if (!transition.committed) return commitCalendar();
      if (!target) actions.renderEditor();
      syncAgendaEditor();
      setAuxiliary(auxiliaryOpen);
    };
    const startExit = () => {
      if (!valid() || transition.instant) return;
      const finished = animateDrawerExit(startTime);
      start();
      return finished;
    };
    try {
      if (sidebar) {
        if (target) start();
        const settled = sidebar.run(
          target ? "agendaDayDetails" : "dayEditor",
          commit,
          {
            ready: target ? transition.contentWork : startExit,
            valid,
            instant: transition.instant,
            waitForEnter: true,
            startTime,
          },
        );
        await settled;
      } else {
        await (target ? start() : startExit());
        commit();
      }
    } finally {
      transition.arrive(false);
      transition.arriveContent(false);
      transition.finishContent?.(false);
      if (!transition.enter) {
        delete calendar.dataset.agendaContentPending;
        releaseMonthLock(transition);
      }
      if (transition.sidebarPending && !disposed) {
        transition.sidebarPending = false;
        if (!target) actions.renderEditor();
        syncAgendaEditor();
        setAuxiliary(auxiliaryOpen);
      }
      await Promise.race([
        interrupted,
        Promise.allSettled([
          transition.left,
          transition.toolbar,
          transition.enter,
        ]),
      ]);
      if (monthModeTransition === transition) monthModeTransition = null;
    }
  }
  function requestMonthMode(target) {
    if (monthModeTransition && monthModeTransition.target !== target)
      finishMonthMode(!monthModeTransition.committed);
    monthModeWanted = target;
    if (monthModeTask) return monthModeTask;
    monthModeTask = Promise.resolve()
      .then(async () => {
        while (!disposed && monthModeWanted !== null) {
          const next = monthModeWanted;
          try {
            if (next && next !== active) await loadAgendaStyle();
          } catch (error) {
            if (monthModeWanted === next) {
              monthModeWanted = null;
              if (!disposed && isDevelopmentEnabled())
                window.alert(error.message);
            }
            continue;
          }
          if (next !== monthModeWanted) continue;
          monthModeWanted = null;
          if (
            next !== active &&
            !busy &&
            (!next || isDevelopmentEnabled()) &&
            isMonthModeSwitch(next ? "agenda" : "calendar") &&
            (!active || canLeaveForm())
          )
            await switchMonthMode(next);
        }
      })
      .finally(() => {
        monthModeTask = null;
      });
    return monthModeTask;
  }
  function openAnalysisFromAgenda() {
    if (busy || !canLeaveForm()) return;
    finishTransitions();
    return actions.transitionAnalysis(true, () => {
      discardForm();
      setActive(false);
    });
  }
  let viewRevision = 0;
  async function selectView(view) {
    if (view === "agenda" && !isDevelopmentEnabled()) return;
    if (model.batchMode || busy) return;
    const revision = ++viewRevision;
    if (view === "analysis" && monthModeTask) {
      await monthModeTask;
      if (revision !== viewRevision || disposed || model.batchMode || busy)
        return;
    }
    if (monthModeTask && isMonthModeSwitch(view))
      return changeAgendaMode(view === "agenda");
    actions.finishCalendarNavigation({ settle: false });
    const current = active
      ? "agenda"
      : model.analysisMode
        ? "analysis"
        : model.yearMode
          ? "year"
          : "calendar";
    if (view === current) return;
    if (active && view === "analysis") return openAnalysisFromAgenda();
    if (active || view === "agenda") return changeAgendaMode(view === "agenda");
    return actions.transitionAnalysis(view === "analysis", null, null, {
      focusAttendance: view === "calendar",
    });
  }
  function bind() {
    reset();
    const unsubscribe = backupSource.subscribe((_, replacedArchive) => {
      if (!replacedArchive || !deletedAgenda) return;
      deletedAgenda = null;
      renderDeleteFeedback();
    });
    scope.signal.addEventListener("abort", unsubscribe, { once: true });
    const listen = (node, name, callback, options = {}) =>
      node.addEventListener(name, callback, {
        ...options,
        signal: scope.signal,
      });
    listen($("agendaMemo"), "input", () => {
      memoDirty = true;
      void saveMemo();
    });
    listen($("agendaMemoRetry"), "click", () => void saveMemo());
    listen(window, "hashchange", () => {
      agendaMode.hidden = !isDevelopmentEnabled();
      const switchingMonth = Boolean(monthModeTransition);
      if (agendaMode.hidden) finishMonthMode(true);
      if (!agendaMode.hidden || (!active && !modeSequence?.target)) return;
      modeSequence = null;
      if (!active) return;
      finishTransitions();
      showAllForMode = false;
      setActive(false);
      model.selected = model.calendarSelected =
        WorkTimeApp.domain.calendar.attendanceFocusDate(
          model.month,
          clock.today(),
          model.state.days,
        );
      if (switchingMonth) {
        sidebarMode = false;
        actions.showAgendaSidebar(null, { instant: true });
        finishContextToolbar(toolbarControls.attendance);
      }
      actions.render();
    });
    const switchAgendaMode = async (atHandoff = false) => {
      if (model.batchMode || busy) return;
      // Read painted surfaces before cancelling an interrupted mode animation.
      const surfaces = new Map(
        (canAnimate() ? dayCards() : []).map((card) => {
          const style = getComputedStyle(card);
          return [
            cardDate(card),
            // CSS owns colors; avoid freezing an in-flight transition.
            { opacity: style.opacity },
          ];
        }),
      );
      const weekLayout =
        weekView && !model.yearMode && !model.analysisMode
          ? captureWeekLayout({ captureLower: canAnimate() })
          : null;
      stopIncoming();
      finishWeekNavigation();
      finishWeekTransition();
      actions.finishCalendarNavigation();
      if (model.yearMode) {
        finishTransitions();
        return actions.transitionPage({
          direction: -1,
          rightPage: "agendaDayDetails",
          update() {
            actions.closeSettings?.({ animate: false });
            setActive(true);
            model.yearMode = model.analysisMode = false;
            model.month = model.selected.slice(0, 7);
          },
          afterRender: revealAgendaCards,
        });
      }
      if (model.analysisMode) {
        finishTransitions();
        return actions.transitionAnalysis(
          false,
          () => setActive(true),
          revealAgendaPage,
          { rightPage: "agendaDayDetails" },
        );
      }
      if (!atHandoff) {
        if (!active) {
          const request = (deferredAgendaSidebar = {});
          const showSidebar = () => {
            if (deferredAgendaSidebar !== request) return;
            deferredAgendaSidebar = null;
            if (disposed) return;
            actions.closeSettings?.({ animate: false });
            WorkTimeApp.ui.overtimeApplication?.close();
            syncAgendaEditor();
            setAuxiliary(auxiliaryOpen);
          };
          const pageMotion = switchAgendaMode(true);
          void Promise.resolve(
            changeSidebar("agendaDayDetails", showSidebar),
          ).then(showSidebar, (error) => {
            showSidebar();
            if (!disposed) window.alert(error.message);
          });
          return pageMotion;
        }
        let pageMotion;
        await changeSidebar(
          "dayEditor",
          () => {
            if (!disposed) pageMotion = switchAgendaMode(true);
          },
          animateDrawerExit,
        );
        return pageMotion;
      }
      const entering = !active && canAnimate();
      const before = entering && !weekLayout && captureMonthModeCards();
      if (active) discardForm();
      if (!deferredAgendaSidebar) {
        actions.closeSettings?.({ animate: false });
        WorkTimeApp.ui.overtimeApplication?.close();
      }
      const staged = !!weekLayout && workdaysOnly;
      const movingDates = staged ? new Set(weekDates()) : null;
      const snapshots = new Map(
        dayCards()
          .filter(
            (card) =>
              !staged ||
              (movingDates.has(cardDate(card)) && card.getClientRects().length),
          )
          .map((card) => [
            cardDate(card),
            captureContent(card, contentSelector + ", .daytop .daykind"),
          ]),
      );
      const laneSnapshots = captureContent(
        calendar,
        ":scope > .agenda-week-layers:not(.agenda-content-outgoing)",
      );
      const contentRequest = entering ? (pendingWeekModeContent = {}) : null;
      if (contentRequest) calendar.dataset.agendaContentPending = "true";
      setActive(!active);
      model.yearMode = model.analysisMode = false;
      model.month = model.selected.slice(0, 7);
      if (!active)
        model.selected = model.calendarSelected =
          WorkTimeApp.domain.calendar.attendanceFocusDate(
            model.month,
            clock.today(),
            model.state.days,
          );
      switchingMode = true;
      preparingWeekLayout = !!weekLayout;
      try {
        actions.render({ deferEditor: !!deferredAgendaSidebar });
      } catch (error) {
        if (contentRequest) revealModeContent(false);
        throw error;
      } finally {
        switchingMode = false;
        preparingWeekLayout = false;
      }
      const reveals = dayCards()
        .filter(
          (card) =>
            !staged ||
            (movingDates.has(cardDate(card)) && card.getClientRects().length),
        )
        .map((card) => {
          const captured = snapshots.get(cardDate(card)) || [];
          const oldKind = captured.find((node) => node.matches(".daykind"));
          const kind = card.querySelector(".daytop .daykind");
          const changed = oldKind && oldKind.textContent !== kind?.textContent;
          if (oldKind && !changed)
            snapshots.set(
              cardDate(card),
              captured.filter((node) => node !== oldKind),
            );
          return {
            card,
            elements: [
              ...visibleContent(card).filter(
                (node) => !entering || !node.matches(".agenda-card-items"),
              ),
              ...(changed && kind ? [kind] : []),
            ],
          };
        });

      // Week layout owns card opacity while it moves the shared dates.
      const surfacePlans = (before ? [] : dayCards()).flatMap((card) => {
        const previous = surfaces.get(cardDate(card));
        if (!previous || !card.getClientRects().length) return [];
        const style = getComputedStyle(card);
        const properties = Object.keys(previous).filter(
          (property) =>
            !(weekLayout && property === "opacity") &&
            previous[property] !== style[property],
        );
        if (!properties.length) return [];
        return [
          {
            element: card,
            frames: [
              Object.fromEntries(
                properties.map((property) => [property, previous[property]]),
              ),
              Object.fromEntries(
                properties.map((property) => [property, style[property]]),
              ),
            ],
            options: {
              duration: calendarMotion.duration,
              easing: calendarMotion.easing,
              fill: "both",
            },
          },
        ];
      });
      const contentTiming = staged
        ? { enterDuration: 180, leaveDuration: 100 }
        : null;
      const contentDelay = staged
        ? calendarMotion.filteredPageDuration * 0.4
        : undefined;
      for (const { card, elements } of reveals)
        revealContent(
          card,
          snapshots.get(cardDate(card)) || [],
          contentDelay ?? (active || laneSnapshots.length ? 120 : undefined),
          elements,
          contentTiming,
        );
      revealContent(calendar, laneSnapshots, 0, [], contentTiming);
      const pageMotion = weekLayout
        ? animateWeekLayout(weekLayout, { revealTimetable: !entering })
        : before
          ? Promise.all(
              animateMonthModeCards(before).map(({ finished }) => finished),
            )
          : null;
      const surfaceAnimations = motion.animateCalendar(surfacePlans);
      surfaceAnimations.forEach((animation, index) => {
        const card = surfacePlans[index].element;
        incoming.set(card, animation);
        animation.finished.then(() => {
          if (incoming.get(card) !== animation) return;
          incoming.delete(card);
          animation.cancel();
        });
      });
      if (entering) {
        const moved = await pageMotion;
        if (!showAllForMode && pendingWeekModeContent === contentRequest)
          await revealModeContent(moved !== false);
        return moved;
      }
      return pageMotion;
    };
    changeAgendaMode = async (target) => {
      if (target && !isDevelopmentEnabled()) return;
      if (model.batchMode || busy) return;
      if (isMonthModeSwitch(target ? "agenda" : "calendar"))
        return requestMonthMode(target);
      if (active && !canLeaveForm()) return;
      if (!target && pendingWeekModeContent) revealModeContent(false);
      weekSequence = null;
      const request = { target };
      modeSequence = request;
      if (request.target) {
        try {
          await loadAgendaStyle();
        } catch (error) {
          if (!disposed && request === modeSequence) {
            modeSequence = null;
            window.alert(error.message);
          }
          return;
        }
        if (disposed || request !== modeSequence || !isDevelopmentEnabled())
          return;
      }
      if (
        !workdaysOnly ||
        weekView !== 1 ||
        model.yearMode ||
        model.analysisMode ||
        !canAnimate()
      ) {
        modeSequence = null;
        showAllForMode = false;
        if (request.target !== active) return switchAgendaMode();
        return;
      }
      if (request.target === active) {
        const filtered = await changeWeekdayColumns(() => {
          showAllForMode = false;
        }, true);
        if (modeSequence === request && pendingWeekModeContent)
          await revealModeContent(filtered);
      } else if (active) {
        // Restore the actual seven-column agenda with exactly the same path
        // used by the weekday-row switch. Only then capture the page transition.
        const restored = await changeWeekdayColumns(() => {
          showAllForMode = true;
        }, true);
        if (modeSequence !== request) return;
        if (!restored) {
          finishTransitions();
          return;
        }
        await switchAgendaMode();
      } else {
        // Enter a real seven-column agenda before applying the user's filter.
        showAllForMode = true;
        const entered = await switchAgendaMode();
        if (modeSequence !== request) return;
        if (!entered) {
          finishTransitions();
          return;
        }
        const filtered = await changeWeekdayColumns(() => {
          showAllForMode = false;
        }, true);
        if (modeSequence === request && pendingWeekModeContent)
          await revealModeContent(filtered);
      }
      if (modeSequence === request) {
        modeSequence = null;
        showAllForMode = false;
      }
    };
    listen(agendaMode, "click", () =>
      changeAgendaMode(
        !(
          monthModeWanted ??
          monthModeTransition?.target ??
          modeSequence?.target ??
          active
        ),
      ),
    );
    listen(window, "blur", () => finishMonthMode(false));
    listen(
      document.querySelector(".panel-head"),
      "click",
      (event) => {
        const id = event.target.closest("button,[role=button]")?.id;
        if (
          ![
            "prevMonth",
            "nextMonth",
            "todayButton",
            "monthTitle",
            "analysisToggle",
            "batchToggle",
            "yearViewToggle",
          ].includes(id)
        )
          return;
        if (monthModeTransition && id === "analysisToggle") {
          event.preventDefault();
          event.stopImmediatePropagation();
          void selectView("analysis");
          return;
        }
        if (
          monthModeTransition?.sidebarPending ||
          (monthModeTransition && !monthModeTransition.committed)
        )
          finishMonthMode(true);
        if (!active) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (id === "analysisToggle") {
          openAnalysisFromAgenda();
          return;
        }
        if (
          busy ||
          [
            "monthTitle",
            "analysisToggle",
            "batchToggle",
            "yearViewToggle",
          ].includes(id)
        )
          return;
        if (id === "todayButton") {
          if (!leaveForm()) return;
          model.today = clock.today();
          finishTransitions();
          actions.finishCalendarNavigation();
          select(model.today);
          motion?.stop(calendar.querySelector(".selected"));
          actions.highlightToday();
        } else if (weekView) {
          const next = WorkTimeApp.domain.time.localDate(
            model.agendaViewAnchor,
          );
          next.setDate(next.getDate() + (id === "nextMonth" ? 7 : -7));
          const date = WorkTimeApp.domain.time.dateKey(next);
          if (WorkTimeApp.domain.time.validDate(date)) navigateAgenda(date);
        } else {
          const [year, month] = model.month.split("-").map(Number);
          const next = new Date(
            year,
            month - 1 + (id === "nextMonth" ? 1 : -1),
            1,
          );
          const date = WorkTimeApp.domain.time.dateKey(next);
          if (WorkTimeApp.domain.time.validDate(date)) navigateAgenda(date);
        }
      },
      { capture: true },
    );
    listen(
      calendar,
      "click",
      (event) => {
        if (!active) return;
        const card = event.target.closest(
          ".day[data-date], .day[data-preview-date]",
        );
        const button = event.target.closest("button");
        if (!card) return;
        event.stopImmediatePropagation();
        if (busy) return;
        if (button?.dataset.agendaEdit) edit(button.dataset.agendaEdit);
        else if (button?.dataset.agendaDate)
          showDayAgenda(button.dataset.agendaDate);
        else select(cardDate(card));
      },
      { capture: true },
    );
    for (const node of [pane, summary]) listen(node, "click", click);
    // Keep direct command activation available to existing scripted callers.
    listen(viewToggle, "click", (event) => {
      if (event.target === viewToggle && !event.isTrusted)
        switchWeek(((weekSequence?.weeks ?? weekView) + 1) % 4);
    });
    listen(window, "resize", () => {
      syncOverviewHost();
      settleDrawer();
      if (active && formOpen) times();
    });
    listen(document, "visibilitychange", () => {
      if (document.hidden) settleDrawer();
    });
    listen($("agendaOverviewOpen"), "click", () => {
      syncOverviewHost();
      overviewDialog.showModal();
      $("agendaMemo").focus();
    });
    listen($("agendaOverviewClose"), "click", () => overviewDialog.close());
    listen($("settingsPane"), "settings-opened", () => setAuxiliary(false));
    listen(drawerGrip, "click", toggleDrawer);
    listen(overviewDialog, "close", () => {
      if (active && window.innerWidth <= 1150 && !formOpen)
        $("agendaOverviewOpen").focus({ preventScroll: true });
    });
    listen(editor, "worktime:auxiliaryrequest", requestAuxiliary);
    listen(editor, "worktime:auxiliarylayout", () =>
      setAuxiliary(auxiliaryOpen),
    );
    listen(
      document,
      "click",
      (event) => {
        if (!active || !auxiliaryOpen || editor.inert) return;
        const target = event.target;
        if (
          !target.closest(
            "dialog[open], .workspace-views, #agendaMode, #analysisToggle",
          ) &&
          !auxiliaryArea.contains(target) &&
          !editor.querySelector(".notification-tabs").contains(target)
        )
          setAuxiliary(false);
      },
      { capture: true },
    );
    listen(auxiliaryArea, "keydown", (event) => {
      if (
        active &&
        auxiliaryOpen &&
        event.key === "Escape" &&
        !event.defaultPrevented
      ) {
        event.preventDefault();
        setAuxiliary(false);
        editor
          .querySelector(`[data-tab="${drawerTab}"]`)
          ?.focus({ preventScroll: true });
      }
    });
    listen($("agendaNew"), "click", () => {
      if (busy) return;
      if (!hasDraft() || window.confirm(t("discard"))) {
        return changeSidebar("agendaForm", () => {
          openForm();
          reset();
          actions.render();
          focusTitle();
        });
      }
    });
    listen($("agendaBack"), "click", returnToList);
    listen(pane, "keydown", (event) => {
      if (!formOpen || busy || event.isComposing || event.defaultPrevented)
        return;
      if (
        event.key === "Enter" &&
        (event.ctrlKey || event.metaKey || event.target.id === "agendaTitle")
      ) {
        event.preventDefault();
        if ($("agendaSave") && !$("agendaSave").disabled)
          $("agendaForm").requestSubmit($("agendaSave"));
      } else if (
        event.key === "Escape" &&
        !WorkTimeApp.ui.popover.anyOpen() &&
        event.target.tagName !== "SELECT"
      ) {
        event.preventDefault();
        returnToList();
      }
    });
    listen(scheduleRoot, "input", formChanged);
    listen($("agendaForm"), "submit", async (event) => {
      event.preventDefault();
      if (busy) return;
      const old = (model.state.agenda || []).find(
        (item) => item.id === editingId,
      );
      const now = new Date().toISOString();
      const fields = values();
      const candidate = {
        ...old,
        ...fields,
        id: editingId || WorkTimeApp.services.archive.uuid(),
        start: fields.allDay ? "" : fields.start,
        end: fields.allDay ? "" : fields.end,
        completed: fields.status === "completed",
        createdAt: old?.createdAt || now,
        updatedAt: now,
      };
      try {
        rules.validate(candidate);
      } catch {
        $("agendaError").textContent = t("invalid");
        return;
      }
      const statusOnly =
        old &&
        Object.entries(fields).every(
          ([key, value]) => key === "status" || old[key] === value,
        );
      pendingCreateId = old ? null : candidate.id;
      const saved = await perform(() => application.saveAgenda(candidate));
      pendingCreateId = null;
      if (!saved) return;
      await changeSidebar("agendaDayDetails", () => {
        discardForm();
        if (rules.overlaps(candidate, model.selected, model.selected)) {
          model.calendarSelected = model.selected;
          actions.render();
        } else select(candidate.date);
        if (statusOnly)
          for (const chip of calendar.querySelectorAll(".agenda-chip"))
            if (chip.dataset.agendaEdit === candidate.id)
              for (const animation of chip.getAnimations())
                if ("transitionProperty" in animation) animation.finish();
        $("agendaList").scrollTop = listScroll;
        focusAgendaEntry(candidate.id);
      });
    });
    if (isDevelopmentEnabled()) renderAgendaDisplay();
    render();
  }
  return {
    bind,
    render,
    renderToolbar,
    selectView,
    isMonthModeSwitch,
    leaveForSchedule() {
      if (!active) return true;
      if (busy || !leaveForm()) return false;
      finishTransitions();
      setActive(false);
      model.month = model.selected.slice(0, 7);
      return true;
    },
    hasDraft: () => hasDraft() || memoDirty || memoSaving || agendaDrag?.active,
    async prepareAgendaArchive() {
      await saveMemo();
      if (memoDirty) throw Error(t("saveFailed"));
    },
    dispose() {
      disposed = true;
      finishMonthMode(true);
      if (sidebarMode) actions.showAgendaSidebar(null, { instant: true });
      actions.finishSidebarNavigation();
      WorkTimeApp.ui.workspaceViews.dispose(viewToggle);
      agendaDrag.dispose();
      agendaLayout.dispose();
      timetable.dispose();
      schedule.dispose();
      formController?.dispose();
      WorkTimeApp.ui.workspaceViews.dispose($("agendaOverview"));
      WorkTimeApp.ui.workspaceViews.dispose($("agendaList"));
      WorkTimeApp.ui.workspaceViews.dispose(pane);
      statusMenu.destroy();
      itemMenu.destroy();
      contentObserver.disconnect();
      if (fitFrame !== null) window.cancelAnimationFrame(fitFrame);
      dirtyFitHosts.clear();
      summaryResize.disconnect();
      observedHosts.clear();
      finishTransitions();
      scope.abort();
      noticeObserver.disconnect();
      modesObserver.disconnect();
      clearDrawerExit();
      drawerAnimation?.cancel();
      drawerGeometry.disconnect();
      if (originalAreaTabIndex === null)
        auxiliaryArea.removeAttribute("tabindex");
      else auxiliaryArea.setAttribute("tabindex", originalAreaTabIndex);
      editor.style.removeProperty("--agenda-tabs-height");
      overviewDialog.close();
      editor.classList.remove(
        "agenda-auxiliary-open",
        "agenda-auxiliary-closing",
        "agenda-auxiliary-sidebar",
        "agenda-auxiliary-full-height",
      );
      for (const tab of editor.querySelectorAll(".notification-tab"))
        tab.removeAttribute("aria-expanded");
      for (const animation of modesAnimations) animation.cancel();
      modesRegion.before($("analysisToggle"));
      toolbarRegion.hidden = false;
      for (const node of [
        modes,
        modesRegion,
        pane,
        summary,
        summaryPage,
        controls,
        viewToggle,
        overviewDialog,
        drawerGrip,
        drawerContentBorder,
      ])
        node.remove();
      for (const host of calendar.querySelectorAll(".agenda-card-items")) {
        WorkTimeApp.ui.native.destroyButtons(host);
        host.remove();
      }
      workspace.classList.remove("agenda-mode");
      editor.classList.remove("agenda-sidebar");
      WorkTimeApp.ui.dateInfo?.syncAgendaDrawerLayout?.();
      weekLabelNode?.remove();
      $("monthTitle").classList.remove("has-week-label");
      $("monthTitle").style.removeProperty("--week-label-width");
      calendar.classList.remove("agenda-week-view");
      calendar.style.removeProperty("--agenda-columns");
      weekdays.style.removeProperty("--agenda-columns");
      weekdays.classList.remove("agenda-single-weekdays");
      for (const label of weekdayLabels) label.hidden = false;
      WorkTimeApp.ui.native.destroyButtons(workdaySwitchHost);
      workdaySwitchHost.remove();
      delete calendar.dataset.agendaRows;
      model.agendaViewWeeks = 0;
      for (const card of dayCards()) {
        card.removeAttribute("data-agenda-week");
        card.querySelector(".agenda-week-select")?.remove();
      }
    },
  };
};
