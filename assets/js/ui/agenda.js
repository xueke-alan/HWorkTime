"use strict";

const isOpenAgendaItem = (item) =>
  item.status === "pending" || item.status === "in-progress";

WorkTimeApp.ui.createAgendaDayList = function ({
  element: $,
  labelTime,
  statusLabel,
  categories,
  apply,
}) {
  const list = $("agendaList");
  const toolbar = $("agendaListActions");
  let date, entries, language, disabled;
  let openOnly = false;
  let search = null,
    action = null,
    source,
    shown = [],
    limit = 80;
  const selected = new Set();
  const tools = $("agendaTools");
  const create = $("agendaCreate");
  function restoreToolFocus(name) {
    (
      toolbar.querySelector(`[data-agenda-tool="${name}"]`) ??
      toolbar.querySelector("input:checked, button")
    )?.focus({ preventScroll: true });
  }
  function resetSelection() {
    selected.clear();
    list.scrollTop = 0;
    limit = 80;
  }
  function toggle(id) {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    paint();
  }
  function begin(kind = "statusCompleted", item = null) {
    // Keep expanded search results in view when acting on a later row.
    selected.clear();
    action = {
      kind,
      date,
      priority: item?.priority ?? "normal",
      color: item?.color ?? "#157e68",
      category: item?.category ?? "",
    };
    if (item) selected.add(item.id);
    paint();
    tools
      .querySelector(
        kind === "setCategory"
          ? 'fieldset input[type="text"]'
          : 'fieldset [role="combobox"]',
      )
      ?.focus();
  }
  function tool(name) {
    if (name === "multi" && !action) return begin();
    action = null;
    resetSelection();
    if (name === "search") {
      search = search
        ? null
        : {
            text: "",
            from: "",
            to: "",
            category: "",
            priority: "",
            status: "",
          };
    }
    paint();
    if (name === "search" && search) $("agendaQuery")?.focus();
    else restoreToolFocus(name);
  }
  function paintTools() {
    tools.hidden = !search && !action;
    if (tools.hidden) {
      if (tools.hasChildNodes()) WorkTimeApp.ui.workspaceViews.dispose(tools);
      return;
    }
    WorkTimeApp.ui.workspaceViews.AgendaTools(tools, {
      search: action ? null : search,
      action,
      categories: categories(),
      matches: shown.length,
      selected: selected.size,
      disabled,
      update(values) {
        Object.assign(search, values);
        resetSelection();
        paint();
      },
      choose(values) {
        Object.assign(action, values);
        paint();
      },
      selectAll() {
        if (selected.size === shown.length) selected.clear();
        else for (const item of shown) selected.add(item.id);
        paint();
      },
      async apply() {
        const request = action;
        const items = shown.filter((item) => selected.has(item.id));
        if (
          items.length &&
          (await apply(items, request)) &&
          request === action
        ) {
          action = null;
          resetSelection();
          paint();
          if (request.kind !== "delete") restoreToolFocus("multi");
        }
      },
    });
  }
  function paint() {
    const { i18n } = WorkTimeApp;
    const open = entries.filter(isOpenAgendaItem);
    shown = search
      ? WorkTimeApp.domain.agenda.search(source, search)
      : openOnly
        ? open
        : entries;
    if (selected.size) {
      const matching = new Set(shown.map((item) => item.id));
      for (const id of selected) if (!matching.has(id)) selected.delete(id);
    }
    paintTools();
    create.hidden = !!(action || search);
    WorkTimeApp.ui.workspaceViews.AgendaToolbar(toolbar, {
      all: i18n.number(entries.length),
      pending: i18n.number(open.length),
      openOnly,
      searching: !!search,
      selecting: !!action,
      showMulti: search ? shown.length > 0 : entries.length > 0,
      canSelect: !disabled && shown.length > 0,
      filter,
    });
    $("agendaListCount").textContent = i18n.plural(
      shown.length,
      "agenda.oneEvent",
      "agenda.eventCount",
    );
    WorkTimeApp.ui.workspaceViews.AgendaList(list, {
      hasEntries: entries.length > 0,
      searching: !!search,
      selection: action ? new Set(selected) : null,
      toggle,
      more:
        search && shown.length > limit
          ? () => {
              limit += 80;
              paint();
            }
          : null,
      items: (search ? shown.slice(0, limit) : shown).map((item) => ({
        ...item,
        time:
          search && !(item.endDate > item.date)
            ? item.date + " · " + labelTime(item)
            : labelTime(item),
        statusLabel: statusLabel(item.status),
      })),
      disabled,
      openOnly,
    });
  }
  function filter(value) {
    if ((!search && !action && openOnly === value) || !entries) return;
    search = action = null;
    resetSelection();
    openOnly = value;
    list.scrollTop = 0;
    paint();
  }
  return {
    filter,
    tool,
    begin,
    escape(event) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        (!action && !search)
      )
        return;
      event.preventDefault();
      tool(action ? "multi" : "search");
    },
    reveal(id) {
      if (search || action) return;
      if (
        openOnly &&
        entries.some((item) => item.id === id && !isOpenAgendaItem(item))
      )
        filter(false);
    },
    render(day, items, locked, all = items) {
      const { i18n } = WorkTimeApp;
      if (date !== day || language !== i18n.language) {
        if (date !== day) {
          if (!search) {
            action = null;
            resetSelection();
          }
          openOnly = false;
          list.scrollTop = 0;
        }
        $("agendaDayDetails").setAttribute(
          "aria-label",
          i18n.date(day) + " · " + i18n.t("agenda.agenda"),
        );
      } else if (entries === items && disabled === locked && source === all)
        return;
      source = all;
      date = day;
      entries = items;
      disabled = locked;
      language = i18n.language;
      paint();
    },
  };
};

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
  function changeSidebar(page, commit, ready, valid = () => true) {
    const motion = WorkTimeApp.ui.rightSidebarMotion;
    const current = () => !disposed && valid();
    if (!motion) {
      if (!current()) return false;
      const waiting = typeof ready === "function" ? ready() : ready;
      return waiting?.then
        ? waiting.then((result) => result !== false && current() && commit())
        : waiting !== false && current() && commit();
    }
    return motion.run(page, commit, {
      // Each agenda request carries its own selection, draft or focus handoff.
      refresh: true,
      ready,
      valid: current,
    });
  }
  const t = (key, values) => WorkTimeApp.i18n.t("agenda." + key, values);
  let active = false,
    disposed = false,
    busy = false,
    pendingCreateId = null,
    deletedAgenda = null,
    renderedDateHeader = "",
    weekView = 0,
    weekTransition = null,
    weekNavigation = null,
    weekLabelNode = null,
    weekLabelText = "",
    weekLabelExit = null,
    weekLabelReveal = null;
  let agendaWrite = null;
  const viewStorageKey = "worktime.calendarView";
  const dayKindLabels = new WeakMap();
  let workdaysOnly = false;
  let requestedView = null;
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
    const value = weekView;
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
        if (!active || weekView !== 1 || busy || requestedView) return;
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
  const renderedContents = new Map();
  const noItems = [];
  let renderedAgendaIds = new Set(),
    renderedAgendaSource;
  let dateItemsSource = null,
    dateItemsKey = "",
    dateItems = new Map(),
    monthItems = [];
  let preparedMonth = null;
  let preparedMonthUsesLanes = false;
  let pendingGroupsSource,
    pendingGroupsDate,
    pendingGroups,
    pendingGroupsLanguage;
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
      fitMonthCards(hosts);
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
  const canAnimate = () =>
    !disposed && !document.hidden && !WorkTimeApp.i18n.changing;
  function stopOutgoing(card) {
    for (const entry of outgoing.get(card) || []) {
      entry.animation.cancel();
      entry.node.remove();
    }
    outgoing.delete(card);
  }
  function finishTransitions(event, replacingWeek = false) {
    if (event?.type === "resize") {
      invalidateMonthFit();
      agendaLayout?.invalidateMonth();
    }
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
    finishWeekTransition(replacingWeek);
    drawer.settle();
    motion?.stop(weekLabelNode?.querySelector(".summary-number"));
    if (weekLabelNode) WorkTimeApp.ui.numbers.settle(weekLabelNode);
  }
  function finishWeekNavigation() {
    if (!weekNavigation) return;
    weekNavigation = null;
    actions.finishCalendarNavigation();
  }
  function navigateAgenda(date, retainSelection = true) {
    if (form.isOpen) {
      if (!form.canLeave()) return;
      return changeSidebar("agendaDayDetails", () => {
        form.discard();
        navigateAgenda(date, retainSelection);
        actions.render();
      });
    }
    if (!form.leave()) return;
    const previous = weekView ? weekDates()[0] : model.month;
    const start = weekView
      ? WorkTimeApp.domain.time.dateKey(rules.weekStart(date, weekView))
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
  function captureContent(card, removedIds) {
    let bounds;
    stopOutgoing(card);
    if (!canAnimate()) return [];
    return [...card.querySelectorAll(".agenda-chip[data-agenda-edit]")].flatMap(
      (element) => {
        if (!removedIds.has(element.dataset.agendaEdit)) return [];
        if (!element.textContent.trim()) return [];
        const style = window.getComputedStyle(element);
        if (style.display === "none") return [];
        bounds ??= card.getBoundingClientRect();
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
        if (style.display === "grid") {
          node.style.gridTemplateColumns = style.gridTemplateColumns;
          node.style.gridTemplateRows = style.gridTemplateRows;
        }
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
        return [node];
      },
    );
  }
  function stopIncoming() {
    for (const animation of incoming.values()) animation.cancel();
    incoming.clear();
  }
  function revealIncoming(element) {
    if (!element || !canAnimate()) return;
    incoming.get(element)?.cancel();
    motion?.stop(element);
    const animation = animationCompat.animate(
      element,
      [
        { opacity: 0, transform: "translateX(-6px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: calendarMotion.contentDuration,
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
  function revealContent(card, snapshots) {
    if (!canAnimate()) return;
    stopOutgoing(card);
    const entries = snapshots.map((node) => {
      card.append(node);
      const opacity = Number(node.style.opacity);
      node.style.opacity = "0";
      return {
        node,
        animation: animationCompat.animate(
          node,
          [
            { opacity, transform: "none" },
            { opacity: 0, transform: "translateX(6px)" },
          ],
          {
            duration: calendarMotion.contentLeaveDuration,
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
  function weekDates(weeks = weekView || 1, anchor = model.agendaViewAnchor) {
    const start = rules.weekStart(anchor, weeks);
    return Array.from({ length: weeks * 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(date.getDate() + index);
      return WorkTimeApp.domain.time.dateKey(date);
    });
  }
  function isWorkday(date) {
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
      WorkTimeApp.domain.records.calculate(date, day, schedule, true).minutes >
      0
    );
  }
  function visibleWeekDates(weeks = 1, dates = weekDates(weeks)) {
    return weeks === 1 && workdaysOnly ? dates.filter(isWorkday) : dates;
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
  function weekNumber(date) {
    const first = WorkTimeApp.domain.time.localDate(date.slice(0, 7) + "-01");
    const offset = (first.getDay() + 6) % 7;
    return Math.floor((offset + Number(date.slice(8)) - 1) / 7) + 1;
  }
  function weekLabelRange(anchor, weeks) {
    const number = weekNumber(anchor);
    if (weeks === 1)
      return { value: "w" + number, previousMonth: false, nextMonth: false };
    const dates = weekDates(weeks, anchor);
    const previousMonth = weeks === 3 && number === 1;
    const start = previousMonth
      ? weekNumber(dates[0])
      : number - (weeks === 3 ? 1 : 0);
    return {
      value: "w" + start + "-" + (number + 1),
      previousMonth,
      nextMonth: dates.at(-7).slice(0, 7) > anchor.slice(0, 7),
    };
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
    const { value, previousMonth, nextMonth } = weekLabelRange(
      model.agendaViewAnchor,
      weekView,
    );
    const appearing = !weekLabelText;
    const extending = !!weekLabelText && value.startsWith(weekLabelText + "-");
    const label = weekLabelNode.lastElementChild;
    label.dataset.previousMonth = String(previousMonth);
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
      previousMonth ? "5.2ch" : weekView > 1 ? "4.5ch" : "2.8ch",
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
  function showWorkdaySwitch(visible, instant) {
    if (workdaySwitchVisible === visible) return;
    const hidden = workdaySwitch.hidden;
    const style = workdaySwitchMotion && getComputedStyle(workdaySwitch);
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
    if (instant || !canAnimate() || (!visible && hidden)) {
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
    if (
      layout.active !== active ||
      (layout.selected !== selected &&
        (layout.previews.has(layout.selected) || layout.previews.has(selected)))
    )
      WorkTimeApp.ui.calendarKeys?.syncMonth(calendar);
    layout.selected = selected;
    layout.active = active;
    return true;
  }
  function applyWeekLayout(instant = false) {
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
    const allViewDates = weekDates(weekView || 1);
    const dates = new Set(
      enabled ? visibleWeekDates(weekView, allViewDates) : [],
    );
    const single = !!enabled;
    const weekdayIndices = new Set(
      allViewDates.flatMap((date, index) =>
        dates.has(date) ? [index % 7] : [],
      ),
    );
    const columns = single ? weekdayIndices.size : 7;
    calendar.style.setProperty(
      "--agenda-columns",
      String(Math.max(1, columns)),
    );
    weekdays.style.setProperty(
      "--agenda-columns",
      String(Math.max(1, columns)),
    );
    weekdays.classList.toggle("agenda-single-weekdays", single);
    weekdayLabels.forEach((label, index) => {
      label.hidden = single && !weekdayIndices.has(index);
      label.classList.toggle(
        "is-last-visible-weekday",
        enabled === 1 && index === Math.max(...weekdayIndices),
      );
    });
    showWorkdaySwitch(enabled === 1, instant);
    workdaySwitch.setAttribute("aria-label", t("workdaysOnly"));
    workdaySwitch.dataset.hintText = t("workdaysOnly");
    workdaySwitch.setAttribute(
      "aria-checked",
      String(enabled === 1 && workdaysOnly),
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
      if (enabled && position >= 0)
        card.dataset.agendaRow = String(Math.floor(position / 7) + 1);
      else delete card.dataset.agendaRow;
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
    WorkTimeApp.ui.calendarKeys?.syncMonth(calendar);
  }
  function finishWeekTransition(replacingWeek = false) {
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
    // A replacement already captured the live pose and will lay out its own grid.
    if (replacingWeek) return;
    timetable.render();
    fitMonthCards();
    agendaLayout.render();
  }
  const weekdayShift = 30;
  function captureWeekendColumns() {
    const lanes = [
      ...calendar.querySelectorAll(
        ":scope > .agenda-week-layers > .agenda-week-lane",
      ),
    ];
    return {
      headers: captureWeekdayHeaders(),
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
  function changeWeekdayColumns(update) {
    const layout = canAnimate() ? captureWeekendColumns() : null;
    finishTransitions();
    actions.finishCalendarNavigation();
    timetable.cancel();
    update();
    actions.render({
      reuseCalendarSurface: weekView === 1,
      animateCalendarContent: weekView !== 1,
    });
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
                transform: `translateX(${Math.max(weekdayShift, rowDates.indexOf(date) * (oldWidth + gap) + startLeft - rect.left)}px)`,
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
        motions.set(fullDates.indexOf(date), {
          dx: previous
            ? previous.left - rect.left
            : Math.max(
                weekdayShift,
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
        weekdayShift,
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
      motions.set(fullDates.indexOf(old.date), {
        dx,
        width: old.upper.width,
        finalWidth: targetWidth,
        leaving: true,
      });
    }
    planWeekdayHeaders(layout.headers, timing, transition, plans, motions);
    plans.push(...weekendChipPlans(layout.chips, timing, transition));
    return playWeekTransition(transition, plans);
  }

  function captureWeekdayHeaders() {
    return weekdayLabels.map((node) => {
      if (node.hidden) return null;
      const rect = node.getBoundingClientRect();
      return rect.width ? { rect } : null;
    });
  }
  function planWeekdayHeaders(headers, timing, transition, plans, motions) {
    const headerBounds = weekdayLabels.some(
      (node, index) => node.hidden && headers[index],
    )
      ? weekdays.getBoundingClientRect()
      : null;
    for (const [index, node] of weekdayLabels.entries()) {
      const old = headers[index];
      const movement = motions?.get(index);
      const dx = movement?.dx ?? weekdayShift;
      if (!node.hidden) {
        const rect = node.getBoundingClientRect();
        plans.push({
          element: node,
          frames: [
            {
              translate: `${old ? old.rect.left - rect.left : dx}px ${old ? old.rect.top - rect.top : 0}px`,
              opacity: old ? 1 : 0,
              width: (old?.rect.width ?? movement?.width ?? rect.width) + "px",
            },
            { translate: "0px 0px", opacity: 1, width: rect.width + "px" },
          ],
          options: timing,
        });
      } else if (old) {
        const ghost = node.cloneNode(true);
        ghost.hidden = false;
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
              translate: `${dx}px 0px`,
              width:
                (movement
                  ? (old.rect.width * movement.finalWidth) / movement.width
                  : old.rect.width) + "px",
            },
          ],
          options: timing,
        });
      }
    }
  }
  function playWeekTransition(transition, plans) {
    weekTransition = transition;
    transition.animations = motion.animateCalendar(plans);
    return Promise.all(
      transition.animations.map((animation, index) => {
        const column = plans[index].retireColumn;
        if (!column) return animation.finished;
        // The transparent time column only paints its scroll area. Stop
        // resizing this detached copy once its last visible pixel has faded.
        return animation.finished.then(() => column.remove());
      }),
    ).then(() => {
      if (weekTransition !== transition) return false;
      finishWeekTransition();
      return true;
    });
  }

  function cloneTimetableColumn(node, gridOnly) {
    if (!gridOnly) return node.cloneNode(true);
    // Week -> fortnight moves events separately. Copy only the axis and
    // its scroll containers, without constructing another copy of each event.
    const copy = node.cloneNode(false);
    for (const child of node.children) {
      if (child.classList.contains("timetable-event")) continue;
      const container =
        child.classList.contains("timetable-scroll") ||
        child.classList.contains("timetable-grid");
      copy.append(
        container ? cloneTimetableColumn(child, true) : child.cloneNode(true),
      );
    }
    return copy;
  }
  function captureWeekLayout({ nextWeeks = 0 } = {}) {
    const toFortnight = weekView === 1 && nextWeeks === 2;
    const laneBefore = toFortnight ? [] : agendaLayout.capture();
    const expandNotes = !weekView;
    const chipHeights = new Map(
      (expandNotes
        ? [...calendar.querySelectorAll(".agenda-chip[data-agenda-edit]")]
        : []
      ).map((chip) => [
        chip.dataset.agendaEdit,
        chip.getBoundingClientRect().height,
      ]),
    );
    const previousDates = new Set(weekDates());
    const before = new Map();
    for (const card of dayCards()) {
      if (
        weekView &&
        !card.hasAttribute("data-agenda-week") &&
        !card.classList.contains("agenda-week-leaving")
      )
        continue;
      const style = window.getComputedStyle(card);
      if (style.display === "none") continue;
      before.set(cardDate(card), {
        rect: card.getBoundingClientRect(),
        opacity: style.opacity,
      });
    }
    const headers =
      workdaysOnly && (weekView === 1 || nextWeeks === 1)
        ? captureWeekdayHeaders()
        : null;
    const lowerBefore =
      weekView === 1
        ? [...calendar.querySelectorAll(".timetable-bottom-card")].map(
            (node) => ({
              date: node.dataset.timetableDate,
              rect: node.getBoundingClientRect(),
              clone: cloneTimetableColumn(node, toFortnight),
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
    const chipBefore = toFortnight
      ? captureWeekChips("fortnight")
      : weekView === 2 && nextWeeks === 3
        ? captureWeekChips("overflow")
        : [];
    return {
      laneBefore,
      expandNotes,
      chipHeights,
      before,
      previousDates,
      headers,
      lowerBefore,
      chipBefore,
      fromWeeks: active ? weekView : 0,
    };
  }
  function captureWeekChips(target = "columns") {
    const includeParts = target !== "overflow";
    const columns = target === "columns";
    return [...calendar.querySelectorAll(".agenda-chip[data-agenda-edit]")]
      .filter((node) => !node.hidden && node.getClientRects().length)
      .map((node) => {
        const style = target === "fortnight" ? getComputedStyle(node) : null;
        return {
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
          exit: columns ? null : node.cloneNode(true),
          ...(includeParts && {
            edge: captureAgendaEdge(node),
            paint:
              style &&
              Object.fromEntries(
                [
                  "paddingTop",
                  "paddingBottom",
                  "paddingLeft",
                  "paddingRight",
                  "borderLeftWidth",
                ].map((key) => [key, style[key]]),
              ),
            parentRect:
              columns && node.classList.contains("timetable-event")
                ? node.parentElement.getBoundingClientRect()
                : null,
            parts: [
              ...node.querySelectorAll(
                columns
                  ? ".agenda-chip-title-text, .agenda-chip-time, .agenda-chip-note, .agenda-chip-continuation"
                  : ".agenda-chip-title-text, .agenda-chip-time, .agenda-chip-note",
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
                clone:
                  columns && part.classList.contains("agenda-chip-continuation")
                    ? part.cloneNode(true)
                    : null,
              })),
          }),
        };
      });
  }
  function switchWeek(enabled) {
    if (busy || enabled === weekView || !active) return;
    const previousWeeks = weekView;
    // Capture the painted state before cancellation restores the resting grid.
    const layout = canAnimate()
      ? captureWeekLayout({ nextWeeks: enabled })
      : null;
    finishTransitions(null, true);
    actions.finishCalendarNavigation();
    weekView = enabled;
    if (enabled === 1) timetable.setContentHidden(true);
    model.agendaViewWeeks = enabled;
    model.agendaViewAnchor = model.selected;
    model.month = model.selected.slice(0, 7);
    switchingMode = true;
    preparingWeekLayout = true;
    try {
      if (
        actions.canReuseAgendaGrid() &&
        renderedAgendaSource === (model.state.agenda || noItems)
      ) {
        rememberView();
        renderToolbar();
        renderAgendaGrid();
        syncAgendaCommands();
        // Week layouts share the same date cells. Their events are drawn by
        // the timetable and lane renderer after the final grid is locked.
        if (previousWeeks && weekView) updateAgendaCount(renderedAgendaSource);
        else renderAgendaContent({ gridOnly: true });
      } else actions.render();
    } finally {
      switchingMode = false;
      preparingWeekLayout = false;
    }
    return animateWeekLayout(layout);
  }

  function animateWeekLayout(layout) {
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
      headers,
      lowerBefore,
    } = layout;
    const enabled = weekView;
    const { duration, easing } = calendarMotion;
    const transition = {
      animations: [],
      styles: new Map(),
      inert: new Map(),
      exits: [],
    };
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
    // Read every resting surface before changing any card or starting effects.
    const cards = [];
    for (const card of dayCards()) {
      const date = cardDate(card);
      // The week grid hides every cell without data-agenda-week. Keep
      // former cells only if we need to animate them out of the viewport.
      const inGrid = !enabled || card.hasAttribute("data-agenda-week");
      if (!inGrid && !before.has(date)) continue;
      const style = inGrid ? window.getComputedStyle(card) : null;
      const visible = style && style.display !== "none";
      if (!visible && !before.has(date)) continue;
      cards.push({
        card,
        date,
        visible,
        opacity: visible ? Number(style.opacity) : 0,
        rect: visible ? card.getBoundingClientRect() : null,
      });
    }
    const bounds = calendar.getBoundingClientRect();
    const borderLeft = calendar.clientLeft;
    const borderTop = calendar.clientTop;
    const scrollTop = calendar.scrollTop;
    const distance = bounds.height;
    const dates = weekDates();
    const previousStart = previousDates.values().next().value;
    const plans = [];
    if (fromWeeks === 1 && enabled !== 1 && lowerBefore.length) {
      const exits = document.createElement("div");
      exits.className = "agenda-timetable agenda-week-return-exits";
      exits.inert = true;
      exits.setAttribute("aria-hidden", "true");
      const restoreScroll = [];
      transition.exits.push(exits);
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
          contain: "layout",
          left: old.rect.left - bounds.left - borderLeft + "px",
          top: old.rect.top - bounds.top - borderTop + scrollTop + "px",
          width: old.rect.width + "px",
          height: old.rect.height + "px",
          opacity: "0",
          pointerEvents: "none",
          margin: "0",
        });
        exits.append(ghost);
        [...ghost.querySelectorAll(".timetable-scroll")].forEach(
          (scroll, index) => {
            const { top, left, height } = old.scrolls[index];
            scroll.style.height = height;
            if (top || left) restoreScroll.push({ scroll, top, left });
            plans.push({
              element: scroll,
              retireColumn: old.scrolls.length === 1 ? ghost : null,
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
        const resize = destination.width !== old.rect.width;
        plans.push({
          element: ghost,
          frames: [
            {
              offset: 0,
              easing,
              transform: "none",
              ...(resize && { width: old.rect.width + "px" }),
              height: old.rect.height + "px",
            },
            { offset: 0, opacity: 1 },
            { offset: 0.6, opacity: 1 },
            {
              offset: 1,
              opacity: 0,
              transform: `translate(${destination.left - old.rect.left}px, ${destination.top - old.rect.top}px)`,
              ...(resize && { width: destination.width + "px" }),
              height: destination.height + "px",
            },
          ],
          options: { duration, easing: "linear", fill: "both" },
        });
      }
      // Mount all columns together. Scroll setters can flush layout, so run
      // them only after the last size write, without interleaving inserts.
      calendar.append(exits);
      for (const { scroll, top, left } of restoreScroll) {
        if (top) scroll.scrollTop = top;
        if (left) scroll.scrollLeft = left;
      }
    }
    if (enabled === 1) {
      timetable.setContentHidden(false);
      for (const content of calendar.querySelectorAll(".timetable-scroll"))
        plans.push({
          element: content,
          frames: [{ opacity: 0 }, { opacity: 1 }],
          options: {
            duration,
            easing: easing,
            fill: "both",
          },
        });
    }
    const dayMotions = new Map();
    const animateDay = (entry, frames, options) => {
      const { card, date, rect } = entry;
      // Lanes and time columns consume the original two geometry poses.
      dayMotions.set(date, { frames, options, rect, card });
      if (frames[0].opacity === undefined) {
        plans.push({ element: card, frames, options });
        return;
      }
      // At offset zero each property starts its own interpolation. Keeping
      // the effect linear preserves the separate motion and fade curves.
      const [{ opacity, ...start }, end] = frames;
      plans.push({
        element: card,
        frames: [
          { ...start, offset: 0, easing: options.easing },
          { opacity, offset: 0, easing: "ease-out" },
          { ...end, offset: 1 },
        ],
        options: { ...options, easing: "linear" },
      });
    };
    // A filtered week goes straight to the new grid. Missing dates join
    // the moving row without laying out a seven-column week in between.
    const filteredRow =
      fromWeeks === 1 && headers && before.values().next().value?.rect;
    for (const entry of cards) {
      const { card, date, visible, opacity, rect: next } = entry;
      let previous = before.get(date);
      if (!previous && visible && filteredRow && previousDates.has(date))
        previous = {
          opacity: 0,
          rect: {
            left: next.left + weekdayShift,
            top: filteredRow.top,
            width: next.width,
            height: filteredRow.height,
          },
        };
      saveStyle(card);
      motion?.stop(card);
      if (previous && visible) {
        card.style.zIndex = "2";
        const widthChanged = previous.rect.width !== next.width;
        // Bound layout invalidation without scaling text or clipping shadows.
        if (widthChanged || previous.rect.height !== next.height)
          card.style.contain = "layout";
        animateDay(
          entry,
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
        const folding = headers && enabled === 1 && dates.includes(date);
        const offset = (date < dates[0] ? -1 : 1) * distance;
        animateDay(
          entry,
          [
            { opacity: Number(previous.opacity), transform: "none" },
            {
              opacity: 0,
              transform: folding
                ? `translateX(${weekdayShift}px)`
                : `translateY(${offset}px)`,
            },
          ],
          {
            duration: folding ? duration : calendarMotion.leaveDuration,
            easing: folding ? easing : "ease-in",
            fill: "both",
          },
        );
      } else if (visible) {
        const offset = (date < previousStart ? -1 : 1) * distance * 0.6;
        animateDay(
          entry,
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
            easing,
            fill: "both",
          },
        );
      }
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
          bounds,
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
        transition.exits.push(exits);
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
    if (headers)
      planWeekdayHeaders(
        headers,
        { duration, easing, fill: "both" },
        transition,
        plans,
      );
    return playWeekTransition(transition, plans);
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
    const item = model.state.agenda.find(
      (entry) => entry.id === button.dataset.agendaMore,
    );
    const commands = [
      "duplicate",
      "moveToday",
      "tomorrow",
      "nextWorkday",
      "setCategory",
      "setPriority",
    ];
    const scopes = item?.series ? ["one", "future", "all"] : ["one"];
    itemMenu.open(
      button,
      t("moreActions"),
      `<button data-ui="button" type="button" role="menuitem" data-agenda-edit="${id}">${esc(t("edit"))}</button>` +
        commands
          .map(
            (command) =>
              `<button data-ui="button" type="button" role="menuitem" data-quick="${command}" data-item="${id}">${esc(t(command))}</button>`,
          )
          .join("") +
        scopes
          .map(
            (value) =>
              `<button data-ui="button" type="button" role="menuitem" data-agenda-delete="${id}" data-scope="${value}">${esc(t("delete") + (item?.series ? " · " + t(value === "all" ? "seriesAll" : value) : ""))}</button>`,
          )
          .join(""),
    );
  }
  window.addEventListener("resize", closeRowMenus, {
    signal: scope.signal,
  });
  pane.addEventListener(
    "scroll",
    (event) => {
      if (
        event.target !== itemMenu.element &&
        event.target !== statusMenu.element
      )
        closeRowMenus();
    },
    {
      capture: true,
      signal: scope.signal,
    },
  );
  let cachedCategories;
  function categories() {
    const { agenda } = model.state;
    const { language } = WorkTimeApp.i18n;
    if (
      cachedCategories &&
      cachedCategories.agenda === agenda &&
      cachedCategories.language === language
    )
      return cachedCategories.palette;
    const palette = new Map(
      [
        ["catWork", "#3977c8"],
        ["catMeeting", "#8552b4"],
        ["catStudy", "#288260"],
        ["catLife", "#d17526"],
        ["catImportant", "#c64444"],
        ["catOther", "#748194"],
      ].map(([key, color]) => [t(key), color]),
    );
    for (const item of model.state.agenda || [])
      if (item.category) palette.set(item.category, item.color ?? "#157e68");
    cachedCategories = { agenda, language, palette: [...palette] };
    return cachedCategories.palette;
  }
  async function removeItems(items) {
    if (
      items.length > 1 &&
      !window.confirm(t("deleteMany", { count: items.length }))
    )
      return false;
    const removed = await perform(
      () => application.changeAgenda({ remove: items.map((item) => item.id) }),
      { success: null },
    );
    if (!removed || disposed) return false;
    deletedAgenda = items;
    renderDeleteFeedback();
    if (canFocusDayDetails())
      $("agendaUndoDelete").focus({ preventScroll: true });
    return true;
  }
  async function applyAction(items, action) {
    if (busy || model.loadIssue === "unsupported" || !items.length)
      return false;
    if (action.kind === "delete") return removeItems(items);
    const now = new Date().toISOString();
    const saved = await perform(() => {
      const upsert = items.map((item) => {
        const next = { ...item, updatedAt: now };
        switch (action.kind) {
          case "duplicate":
            delete next.series;
            return {
              ...next,
              id: WorkTimeApp.services.archive.uuid(),
              createdAt: now,
              status: "pending",
              completed: false,
            };
          case "statusCompleted":
            return { ...next, status: "completed", completed: true };
          case "setCategory":
            return {
              ...next,
              category: action.category.trim(),
              color: action.color,
            };
          case "setPriority":
            return { ...next, priority: action.priority };
          case "move":
            return rules.moveTo(next, action.date);
          default:
            throw Error("Unknown agenda command");
        }
      });
      return application.changeAgenda({ upsert });
    });
    if (saved && action.kind === "move") select(action.date);
    return saved;
  }
  async function quickAction(id, kind) {
    const item = model.state.agenda.find((entry) => entry.id === id);
    itemMenu.close(true);
    if (!item) return;
    if (kind === "setCategory" || kind === "setPriority")
      return dayList.begin(kind, item);
    if (kind === "duplicate") return applyAction([item], { kind });
    const { dateKey, localDate } = WorkTimeApp.domain.time;
    let date = model.today;
    if (kind === "tomorrow" || kind === "nextWorkday") {
      const cursor = localDate(
        kind === "nextWorkday" && item.date > date ? item.date : date,
      );
      do {
        cursor.setDate(cursor.getDate() + 1);
        date = dateKey(cursor);
        if (!WorkTimeApp.domain.time.validDate(date)) {
          $("agendaError").textContent = t("invalid");
          return;
        }
      } while (kind === "nextWorkday" && !isWorkday(date));
    }
    return applyAction([item], { kind: "move", date });
  }
  const dayList = WorkTimeApp.ui.createAgendaDayList({
    categories,
    apply: applyAction,
    element: $,
    labelTime,
    statusLabel,
  });
  const form = WorkTimeApp.ui.createAgendaEditor({
    categories,
    pane,
    model,
    element: $,
    document,
    window,
    t,
    isActive: () => active,
    isBusy: () => busy,
    canAnimate,
    changeSidebar,
    render: () => actions.render({ reuseCalendarSurface: !weekView }),
    closeRowMenus,
    onOpen() {
      drawer.setOpen(false);
      overviewDialog.close();
    },
    revealEntry: dayList.reveal,
    onDraftChange() {
      if (active && weekView === 1 && !form.id) timetable.requestRender();
    },
  });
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
  const drawer = WorkTimeApp.ui.createAgendaDrawer({
    editor,
    pane,
    document,
    window,
    make,
    t,
    isActive: () => active,
    canAnimate,
    onExit: syncAgendaEditor,
  });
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
    actions.showAgendaSidebar(active ? summaryPage : null, {
      instant: initial || narrow || !canAnimate(),
      startTime: document.timeline?.currentTime,
    });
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
  const memo = WorkTimeApp.ui.createAgendaMemo({
    summary,
    model,
    t,
    async save(text) {
      await waitForAgendaWrite();
      if (disposed) return { persisted: false };
      return application.saveMemo(text);
    },
    onSaveSettled: () => actions.render(),
  });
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
  function itemDetails(item) {
    return [
      statusLabel(item.status),
      item.category,
      item.priority && item.priority !== "normal" ? t(item.priority) : "",
      item.series ? t("repeat") : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function chipMarkup(item) {
    const selected = form.isOpen && form.id === item.id;
    return `<button data-ui="button" type="button" class="agenda-chip${item.status === "completed" ? " is-complete" : ""}${selected ? " is-selected" : ""}" aria-current="${selected}" ${item.category && item.color ? `style="--agenda-chip-tone:${esc(item.color)}"` : ""} data-agenda-edit="${esc(item.id)}" data-status="${item.status}" data-hint-text="${esc((item.allDay ? item.title : labelTime(item) + " · " + item.title) + " · " + itemDetails(item))}"><span class="agenda-chip-title"><span class="agenda-chip-title-text">${esc(item.title)}</span><span class="agenda-chip-status" data-status="${item.status}" role="img" aria-label="${esc(statusLabel(item.status))}"></span></span>${weekView && !item.allDay ? `<span class="agenda-chip-time">${esc(labelTime(item, true))}</span>` : ""}${weekView && item.note.trim() ? `<span class="agenda-chip-note">${esc(item.note)}</span>` : ""}${item.allDay || (item.end && rules.lastDate(item) > item.date) ? `<span class="agenda-resize-handle" data-agenda-resize="end" aria-hidden="true" data-hint-text="${esc(t("resizeEnd"))}"></span>` : ""}</button>`;
  }
  let weekLayout;
  function layoutItems(anchor = model.agendaViewAnchor) {
    if (!weekView) {
      weekLayout = undefined;
      return monthItems;
    }
    const source = model.state.agenda || noItems;
    if (
      weekLayout?.source !== source ||
      weekLayout.anchor !== anchor ||
      weekLayout.weeks !== weekView
    ) {
      const dates = weekDates(weekView, anchor);
      const first = dates[0],
        last = dates.at(-1);
      weekLayout = {
        source,
        anchor,
        weeks: weekView,
        items: source.filter(
          (item) =>
            (weekView !== 1 || item.allDay) &&
            rules.overlaps(item, first, last),
        ),
      };
    }
    return weekLayout.items;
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
      items: layoutItems(),
      transitioning: !!weekTransition,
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
      draft: form.hasDraft(),
      items: model.state.agenda || noItems,
      dateItems: dateItemsSource === model.state.agenda ? dateItems : null,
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
        await form.show((opener) => {
          model.selected = model.calendarSelected = target;
          form.open(opener);
          form.reset(candidate);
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
          labelTime(item) + " · " + item.title + " · " + itemDetails(item),
      };
    },
    getState: () => ({
      active,
      weeks: weekView,
      items: model.state.agenda || noItems,
      // Pointer, scroll and gesture guards only need the mode flags.
      get schedules() {
        return (
          active &&
          weekView === 1 &&
          visibleWeekDates().map((date) =>
            WorkTimeApp.domain.schedule.scheduleForDate(model.state, date),
          )
        );
      },
      selectedId: form.isOpen ? form.id : null,
      // null explicitly clears the highlight after navigation; the working
      // date remains valid for the editor without selecting its time card.
      selectedDate:
        model.calendarSelected === undefined
          ? model.selected
          : model.calendarSelected,
      busy,
      readOnly: model.loadIssue === "unsupported",
      transitioning: !!weekTransition || !!weekNavigation,
      get draft() {
        return form.isOpen && form.hasDraft();
      },
      get newItem() {
        return form.isOpen &&
          !form.id &&
          !(
            pendingCreateId &&
            (model.state.agenda || []).some(
              (item) => item.id === pendingCreateId,
            )
          )
          ? form.values()
          : null;
      },
    }),
    chip: chipMarkup,
    edit,
    select,
    focusDraft() {
      actions.requestSettingsExit(() => {
        form.show((opener) => {
          form.open(opener);
          actions.render();
          form.focusTitle({ preventScroll: true });
        });
      });
    },
    create(fields) {
      if (busy || model.loadIssue === "unsupported") return;
      actions.requestSettingsExit(() => {
        if (form.hasDraft() && !window.confirm(t("discard"))) return;
        form.show((opener) => {
          model.selected = model.calendarSelected = fields.date;
          form.open(opener);
          form.reset(null, { initialSchedule: fields });
          actions.render();
          form.focusTitle({ preventScroll: true });
        });
      });
    },
    async save(item, date) {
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
      if (form.id === candidate.id)
        form.reset(candidate, {
          retainedDraft: form.isOpen && form.hasDraft() ? form.values() : null,
        });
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
  function syncWorkspaceMode() {
    workspace.classList.toggle("agenda-mode", active && !disposed);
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
    syncWorkspaceMode();
    if (incoming) incoming.dataset.toolbarSource = key;
    viewToggle.dataset.view = ["month", "week", "fortnight", "threeweek"][
      weekView
    ];
    viewToggle.dataset.agendaView = String(weekView);
    if (key === "agenda") renderAgendaDisplay();
    if (key === "year") renderYearDisplay(busy);
    return renderContextToolbar(incoming);
  }
  function syncAgendaEditor(instant) {
    drawer.syncEditor(instant);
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
  function renderAgendaGrid(workspaceSwitch = false, retainedMonth = false) {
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
    if (model.analysisMode) {
      updateWeekLabel();
      return;
    }
    if (!(
      retainedMonth &&
      (active || workspaceSwitch) &&
      applyRetainedMonthCards()
    ))
      applyWeekLayout(workspaceSwitch);
    // Establish single-week card geometry before measuring all-day lanes.
    timetable.render({ animate: !workspaceSwitch });
    updateWeekLabel();
  }
  function render({
    retainedMonth = false,
    workspaceSwitch = false,
    renderSidebar = (paint) => paint(),
  } = {}) {
    if (disposed) return;
    rememberView();
    renderToolbar();
    if (!active || busy) closeRowMenus();
    form.renderSchedule(!active || busy);
    memo.render();
    modes.setAttribute(
      "aria-label",
      t("agenda") + " / " + WorkTimeApp.i18n.t("analysis.toggle"),
    );
    finishWeekTransition();
    renderSidebar(() => {
      if (workspaceSwitch && !active && form.isOpen) form.discard();
      syncAgendaEditor();
    });
    renderAgendaGrid(workspaceSwitch, retainedMonth);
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
    renderSidebar(() => {
      drawer.refresh();
      pane.querySelector(".agenda-editor-body").hidden = !form.isOpen;
      $("agendaDayDetails").hidden = form.isOpen;
      pane.querySelector(".agenda-day-toolbar").hidden = !form.isOpen;
      pane.querySelector(".agenda-editor-footer").hidden = !form.isOpen;
      $("agendaBack").hidden = !form.isOpen;
    });
    $("agendaBack").dataset.hintText = t("backToList");
    $("agendaBack").setAttribute("aria-label", t("backToList"));
    $("agendaFormTitle").textContent = t(form.id ? "edit" : "new");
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
      if (!model.analysisMode) agendaLayout.render();
      syncSidebarMode(narrowOverview);
      return;
    }
    for (const node of pane.querySelectorAll("[data-agenda-text]")) {
      const label = t(node.dataset.agendaText);
      if (node.textContent !== label) node.textContent = label;
    }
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
    if (
      workspaceSwitch &&
      !weekView &&
      retainedMonth &&
      hasPreparedAgendaMonth()
    ) {
      agendaLayout.restoreMonth();
      syncSidebarMode(narrowOverview);
      updateAgendaCount(model.state.agenda || noItems);
      return;
    }
    renderAgendaContent({ narrowOverview, workspaceSwitch });
  }
  function prepareDateItems(items, visibleDates) {
    const inView = visibleDates.includes(model.selected);
    const datesKey =
      visibleDates.join(",") + "|" + (inView ? "" : model.selected);
    if (items !== dateItemsSource || datesKey !== dateItemsKey) {
      monthItems = visibleMonthItems(items, visibleDates);
      dateItems = rules.forDates(inView ? monthItems : items, [
        model.selected,
        ...visibleDates,
      ]);
      dateItemsSource = items;
      dateItemsKey = datesKey;
    }
  }
  function renderAgendaContent({
    narrowOverview,
    workspaceSwitch,
    gridOnly = false,
  }) {
    const items = model.state.agenda || noItems;
    const addedIds = new Set();
    const removedIds = new Set();
    if (items !== renderedAgendaSource) {
      const nextAgendaIds = new Set();
      for (const { id } of items) {
        if (!renderedAgendaIds.has(id)) addedIds.add(id);
        nextAgendaIds.add(id);
      }
      for (const id of renderedAgendaIds)
        if (!nextAgendaIds.has(id)) removedIds.add(id);
      renderedAgendaIds = nextAgendaIds;
      renderedAgendaSource = items;
    }
    const cards = [
      ...calendar.querySelectorAll(".day[data-date], .day[data-preview-date]"),
    ];
    const visibleDates = cards.map(cardDate);
    prepareDateItems(items, visibleDates);
    if (!gridOnly) {
      renderDeleteFeedback();
      dayList.render(
        model.selected,
        dateItems.get(model.selected),
        model.loadIssue === "unsupported" || (busy && !completingAgenda),
        items,
      );
      renderOverview(items);
      syncSidebarMode(narrowOverview);
    }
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
        !workspaceSwitch &&
        !switchingMode &&
        !movingAgenda &&
        !completingAgenda;
      const removed =
        removedIds.size && !workspaceSwitch && !switchingMode && !movingAgenda
          ? captureContent(card, removedIds)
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
      if (removed.length) revealContent(card, removed);
    }
    for (const host of observedHosts) {
      if (!calendar.contains(host)) {
        WorkTimeApp.ui.native.destroyButtons(host);
        contentObserver.unobserve(host);
        observedHosts.delete(host);
      }
    }
    if (!preparingWeekLayout) {
      agendaLayout.render({ animate: !workspaceSwitch });
      if (!useLanes) fitMonthCards();
    }
    // Lane geometry is cached, so selection must also update retained segments.
    for (const chip of calendar.querySelectorAll(".agenda-chip")) {
      const selected = form.isOpen && chip.dataset.agendaEdit === form.id;
      chip.classList.toggle("is-selected", selected);
      if (chip.getAttribute("aria-current") !== String(selected))
        chip.setAttribute("aria-current", String(selected));
    }
    transferChips.clear();
    updateAgendaCount(items);
    if (!gridOnly) form.update();
    agendaDrag?.refresh();
    preparedMonth = weekView || preparingWeekLayout ? null : monthPaintKey();
    preparedMonthUsesLanes = useLanes;
  }
  function updateAgendaCount(items) {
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
  }
  // Global pending groups are independent of the currently selected day.
  function renderOverview(items, expandedChanged = false) {
    if (pendingGroupsSource !== items || pendingGroupsDate !== model.today) {
      const otherPending = items
        .filter(isOpenAgendaItem)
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
    } else if (
      !expandedChanged &&
      pendingGroupsLanguage === WorkTimeApp.i18n.language
    )
      return;
    pendingGroupsLanguage = WorkTimeApp.i18n.language;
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
  }
  function select(
    date,
    keepEditor = false,
    navigate = false,
    retainSelection = false,
  ) {
    if (!keepEditor && form.isOpen) {
      if (!form.canLeave()) return;
      return changeSidebar("agendaDayDetails", () => {
        form.discard();
        select(date, keepEditor, navigate, retainSelection);
      });
    }
    if (!keepEditor && !form.leave()) return;
    if (!keepEditor) agendaLayout.selectTextDate(date);
    if (!keepEditor && date !== model.selected) form.resetListScroll();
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
    if (!form.hasDraft() && !keepEditor) form.reset();
    actions.render({ reuseCalendarSurface: inRange && !weekView });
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
    const retainDraft = !focusEditor && form.isOpen && form.id === id;
    if (!retainDraft && form.hasDraft() && !window.confirm(t("discard")))
      return false;
    if ($("settingsPane").hidden) form.show(paintEdit);
    else paintEdit();
    return true;

    function paintEdit(opener) {
      if (disposed) return;
      const current = (model.state.agenda || []).find(
        (entry) => entry.id === id,
      );
      if (!current) return;
      form.open(opener);
      if (!retainDraft) form.reset(current);
      if (
        !keepView &&
        weekView === 1 &&
        workdaysOnly &&
        !isWorkday(current.date) &&
        !rules.overlaps(current, model.selected, model.selected)
      )
        workdaysOnly = false;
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
        actions.render({ reuseCalendarSurface: !weekView });
      } else select(current.date, true);
      // Keep pointer gestures on their original surface while opening the form.
      if (!focusEditor) return;
      form.focusEditing();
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
      agendaWrite = Promise.resolve().then(operation);
      const result = await agendaWrite;
      if (disposed) return false;
      if (!result.persisted) throw Error(t("saveFailed"));
      if (success) $("agendaStatus").textContent = t(success);
      return true;
    } catch {
      if (!disposed) $("agendaError").textContent = t("saveFailed");
      return false;
    } finally {
      agendaWrite = null;
      busy = false;
      if (!disposed && !deferRender) actions.render();
    }
  }
  async function waitForAgendaWrite() {
    while (agendaWrite) await Promise.allSettled([agendaWrite]);
  }
  async function prepareAgendaArchive() {
    do {
      await waitForAgendaWrite();
      await memo.prepareArchive();
    } while (agendaWrite || memo.hasDraft());
  }
  function renderDeleteFeedback() {
    $("agendaDeleteFeedback").hidden = !deletedAgenda;
    $("agendaUndoDelete").disabled = busy || model.loadIssue === "unsupported";
    const status = $("agendaDeleteStatus");
    const message = deletedAgenda
      ? deletedAgenda.length > 1
        ? t("deletedMany", { count: deletedAgenda.length })
        : t("deletedEvent", { title: deletedAgenda[0].title })
      : "";
    if (status.textContent !== message) status.textContent = message;
  }
  function canFocusDayDetails() {
    const { activeElement } = document;
    return (
      active &&
      !form.isOpen &&
      (activeElement === document.body ||
        $("agendaDayDetails").contains(activeElement))
    );
  }
  async function click(event) {
    const button = event.target.closest("button");
    if (!button || button.disabled || busy) return;
    if (button.id === "agendaNew") {
      if (
        model.loadIssue === "unsupported" ||
        (form.hasDraft() && !window.confirm(t("discard")))
      )
        return;
      return form.show((opener) => {
        form.open(opener);
        form.reset();
        actions.render({ reuseCalendarSurface: !weekView });
        form.focusTitle();
      });
    }
    if (button.dataset.agendaTool) {
      closeRowMenus();
      dayList.tool(button.dataset.agendaTool);
      return;
    }
    if (button.dataset.agendaFilter) {
      closeRowMenus();
      dayList.filter(button.dataset.agendaFilter === "open");
      if (!button.isConnected)
        $("agendaListActions").querySelector("input:checked")?.focus();
      return;
    }
    if (button.id === "agendaUndoDelete" && deletedAgenda) {
      const items = deletedAgenda;
      const restored = await perform(() =>
        application.changeAgenda({ upsert: items, restore: true }),
      );
      if (disposed) return;
      if (restored) {
        const returnFocus = canFocusDayDetails();
        deletedAgenda = null;
        renderDeleteFeedback();
        if (returnFocus) form.focusEntry(items[0].id);
      } else if (canFocusDayDetails()) {
        $("agendaUndoDelete").focus({ preventScroll: true });
      }
      return;
    }
    if (button.dataset.agendaExpand) {
      const key = button.dataset.agendaExpand;
      if (expandedGroups.has(key)) expandedGroups.delete(key);
      else expandedGroups.add(key);
      renderOverview(model.state.agenda || noItems, true);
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
    if (button.dataset.quick)
      return quickAction(button.dataset.item, button.dataset.quick);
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
        if (canFocusDayDetails())
          (
            pane.querySelector(
              `[data-agenda-status="${CSS.escape(item.id)}"]`,
            ) ||
            $("agendaQuery") ||
            $("agendaListActions").querySelector("input:checked")
          )?.focus({ preventScroll: true });
      }
      return;
    }
    const id = button.dataset.agendaDelete;
    if (!id) return;
    itemMenu.close(true);
    const item = (model.state.agenda || []).find((entry) => entry.id === id);
    if (!item) return;
    const targets = rules.members(
      model.state.agenda,
      item,
      button.dataset.scope || "one",
    );
    if (!(await removeItems(targets)) && canFocusDayDetails())
      form.focusEntry(id);
  }
  function setActive(value) {
    agendaDrag?.cancel();
    const wasActive = active;
    active = value && isDevelopmentEnabled();
    if (active && !wasActive) drawer.cancelExit();
    if (active) {
      model.agendaViewAnchor = model.selected;
      model.month = model.selected.slice(0, 7);
    }
    model.agendaViewWeeks = active ? weekView : 0;
  }
  function startAgendaSidebars(startTime, handoff) {
    const entering = !active;
    if (
      !model.analysisMode &&
      !model.yearMode &&
      requestedView?.view !== "analysis"
    )
      renderContextToolbar(
        entering ? toolbarControls.agenda : toolbarControls.attendance,
        handoff,
      );
    if (entering) {
      // Build the date index while the outgoing page is still visible. The
      // render rechecks both the data reference and the final set of dates.
      if (weekView) layoutItems(model.selected);
      if (weekView <= 1 && model.selected.startsWith(model.month))
        prepareDateItems(
          model.state.agenda || noItems,
          dayCards().map(cardDate),
        );
    }
    if (!window.matchMedia("(max-width: 1150px)").matches) {
      sidebarMode = entering;
      actions.showAgendaSidebar(entering ? summaryPage : null, {
        startTime,
        handoff,
      });
    }
    const ready = entering ? undefined : drawer.animateExit(startTime);
    handoff.then((committed) => {
      if (committed || disposed) return;
      if (!entering) drawer.cancelExit();
      syncSidebarMode(window.matchMedia("(max-width: 1150px)").matches);
    });
    return ready;
  }
  async function selectView(view) {
    if (
      disposed ||
      model.batchMode ||
      busy ||
      (view === "agenda" && !isDevelopmentEnabled())
    )
      return;
    const request = (requestedView = { view });
    try {
      const current = active
        ? "agenda"
        : model.analysisMode
          ? "analysis"
          : model.yearMode
            ? "year"
            : "calendar";
      if (view === current) return;
      if (active && !form.canLeave()) return;
      if (view === "agenda") {
        try {
          await loadAgendaStyle();
        } catch (error) {
          if (!disposed && requestedView === request)
            window.alert(error.message);
          return;
        }
        if (
          disposed ||
          requestedView !== request ||
          busy ||
          model.batchMode ||
          !isDevelopmentEnabled()
        )
          return;
      }
      if (active || view === "agenda") finishTransitions();
      if (view === "analysis" || current === "analysis") {
        const update = active
          ? () => {
              form.discard();
              setActive(false);
            }
          : view === "agenda"
            ? () => setActive(true)
            : null;
        return await actions.transitionAnalysis(
          view === "analysis",
          update,
          null,
          {
            focusAttendance: view === "calendar",
            fromAgenda: active,
            rightPage: view === "agenda" ? "agendaDayDetails" : undefined,
            startSidebars: update ? startAgendaSidebars : undefined,
          },
        );
      }
      const entering = view === "agenda";
      return await actions.transitionPage({
        workspaceMode: current,
        direction: entering ? 1 : -1,
        rightPage: entering ? "agendaDayDetails" : "dayEditor",
        startSidebars: startAgendaSidebars,
        // Multi-week grids can extend beyond either edge of the month.
        reuseCalendarSurface: !model.yearMode && weekView <= 1,
        update() {
          actions.closeSettings?.({ animate: false });
          WorkTimeApp.ui.overtimeApplication?.close();
          model.yearMode = model.analysisMode = false;
          model.month = model.selected.slice(0, 7);
          setActive(entering);
          if (!entering)
            model.selected = model.calendarSelected =
              WorkTimeApp.domain.calendar.attendanceFocusDate(
                model.month,
                clock.today(),
                model.state.days,
              );
        },
      });
    } finally {
      if (requestedView === request) requestedView = null;
    }
  }
  async function submitAgendaForm(event) {
    event.preventDefault();
    if (busy || !form.isOpen) return;
    const revision = form.session;
    const old = (model.state.agenda || []).find((item) => item.id === form.id);
    const now = new Date().toISOString();
    const fields = form.values();
    const { repeat, scope: editScope, recolor, ...values } = fields;
    let candidate = {
      ...old,
      ...values,
      category: values.category.trim(),
      id: form.id || WorkTimeApp.services.archive.uuid(),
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
      Object.entries(values).every(
        ([key, value]) => key === "status" || old[key] === value,
      );
    let changes;
    if (repeat || recolor) {
      try {
        changes = rules.plan(
          model.state.agenda,
          old,
          candidate,
          editScope,
          repeat,
          isWorkday,
          WorkTimeApp.services.archive.uuid,
        );
      } catch {
        $("agendaError").textContent = t("invalidRepeat");
        return;
      }
      if (
        changes.remove.length &&
        !window.confirm(t("replaceRepeat", { count: changes.remove.length }))
      )
        return;
      candidate = changes.focus;
      if (recolor && candidate.category) {
        const skip = new Set([
          ...changes.remove,
          ...changes.upsert.map((item) => item.id),
        ]);
        for (const entry of model.state.agenda) {
          if (!skip.has(entry.id) && entry.category === candidate.category)
            changes.upsert.push({
              ...entry,
              color: candidate.color,
              updatedAt: now,
            });
        }
      }
    }
    pendingCreateId = old ? null : candidate.id;
    const saved = await perform(() =>
      changes
        ? application.changeAgenda(changes)
        : application.saveAgenda(candidate),
    );
    pendingCreateId = null;
    if (!saved) return;
    const canClose = () => form.acceptSave(candidate.id, fields, revision);
    if (!canClose()) {
      if (!disposed && form.session === revision) actions.render();
      return;
    }
    await changeSidebar(
      "agendaDayDetails",
      () => {
        if (!canClose()) return;
        form.discard();
        if (rules.overlaps(candidate, model.selected, model.selected)) {
          model.calendarSelected = model.selected;
          actions.render();
        } else select(candidate.date);
        if (statusOnly)
          for (const chip of calendar.querySelectorAll(".agenda-chip"))
            if (chip.dataset.agendaEdit === candidate.id)
              for (const animation of chip.getAnimations())
                if ("transitionProperty" in animation) animation.finish();
        form.restoreListScroll();
        form.focusEntry(candidate.id);
      },
      undefined,
      () => form.isOpen && form.session === revision,
    );
  }
  function bind() {
    form.reset();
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
    memo.bind(listen);
    listen(window, "hashchange", () => {
      agendaMode.hidden = !isDevelopmentEnabled();
      if (!agendaMode.hidden || (!active && requestedView?.view !== "agenda"))
        return;
      requestedView = null;
      actions.finishCalendarNavigation({ settle: false });
      finishTransitions();
      if (active) {
        setActive(false);
        model.selected = model.calendarSelected =
          WorkTimeApp.domain.calendar.attendanceFocusDate(
            model.month,
            clock.today(),
            model.state.days,
          );
      }
      finishContextToolbar(
        toolbarControls[model.analysisMode ? "analysis" : "attendance"],
      );
      actions.render();
    });
    listen(agendaMode, "click", () => {
      const agenda = requestedView ? requestedView.view === "agenda" : active;
      void WorkTimeApp.ui.selectWorkspaceView(agenda ? "calendar" : "agenda");
    });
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
        if (requestedView && id !== "analysisToggle")
          actions.finishCalendarNavigation();
        if (!active) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (id === "analysisToggle") {
          void WorkTimeApp.ui.selectWorkspaceView("analysis");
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
          if (!form.leave()) return;
          model.today = clock.today();
          finishTransitions();
          actions.finishCalendarNavigation();
          if (weekView === 3 && !weekDates(1).includes(model.today))
            navigateAgenda(model.today, false);
          else select(model.today);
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
    listen($("agendaDayDetails"), "keydown", (event) => {
      if (!busy && !WorkTimeApp.ui.popover.anyOpen()) dayList.escape(event);
    });
    // Keep direct command activation available to existing scripted callers.
    listen(viewToggle, "click", (event) => {
      if (event.target === viewToggle && !event.isTrusted)
        switchWeek((weekView + 1) % 4);
    });
    listen(window, "resize", () => {
      syncOverviewHost();
      drawer.settle();
      if (active && form.isOpen) form.update();
    });
    listen(document, "visibilitychange", () => {
      if (document.hidden) drawer.settle();
    });
    listen($("agendaOverviewOpen"), "click", () => {
      syncOverviewHost();
      overviewDialog.showModal();
      memo.focus();
    });
    listen($("agendaOverviewClose"), "click", () => overviewDialog.close());
    listen($("settingsPane"), "settings-opened", () => drawer.setOpen(false));
    drawer.bind(listen);
    listen(overviewDialog, "close", () => {
      if (active && window.innerWidth <= 1150 && !form.isOpen)
        $("agendaOverviewOpen").focus({ preventScroll: true });
    });
    form.bind(listen, submitAgendaForm);
    if (isDevelopmentEnabled()) renderAgendaDisplay();
    render();
  }
  return {
    bind,
    render,
    renderToolbar,
    selectView,
    leaveForSchedule() {
      if (!active) return true;
      if (busy || !form.leave()) return false;
      finishTransitions();
      setActive(false);
      model.month = model.selected.slice(0, 7);
      return true;
    },
    hasDraft: () => form.hasDraft() || memo.hasDraft() || agendaDrag?.active,
    prepareAgendaArchive,
    dispose() {
      disposed = true;
      requestedView = null;
      if (sidebarMode) actions.showAgendaSidebar(null, { instant: true });
      actions.finishSidebarNavigation();
      WorkTimeApp.ui.workspaceViews.dispose(viewToggle);
      agendaDrag.dispose();
      agendaLayout.dispose();
      timetable.dispose();
      form.dispose();
      memo.dispose();
      WorkTimeApp.ui.workspaceViews.dispose($("agendaOverview"));
      WorkTimeApp.ui.workspaceViews.dispose($("agendaList"));
      WorkTimeApp.ui.workspaceViews.dispose($("agendaTools"));
      WorkTimeApp.ui.workspaceViews.dispose($("agendaListActions"));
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
      drawer.dispose();
      overviewDialog.close();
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
