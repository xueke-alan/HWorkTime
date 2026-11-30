"use strict";
/** navigation controller. Instantiate once, then bind after all actions are connected. */
WorkTimeApp.ui.createNavigationController = function (options) {
  const events = WorkTimeApp.ui.createEventScope();
  const { core: C, model, actions, element: $, clock, application } = options;
  const animationCompat = WorkTimeApp.ui.animationCompat;
  const calendarMotion = WorkTimeApp.ui.motion.calendar;
  const calendarFooter = document.querySelector(".calendar-footer");
  let todayAttention = null,
    todayAttentionTimer = null,
    pageTransition = null,
    attendanceTransition = null,
    attendanceRequest = null,
    attendanceQueueTask = null,
    attendanceQueueVersion = 0,
    monthAnimations = [],
    monthTransition = null,
    yearDrawFrame = null,
    yearNavigationInert = null,
    yearTarget = null,
    yearDestination = null,
    yearNavigationTask = null,
    yearNavigationVersion = 0,
    yearOrigin = null,
    yearDirection = 1,
    resettingBatch = false;
  let batchSweep = null,
    suppressBatchClick = false;

  function stopBatchSweep() {
    batchSweep = null;
    $("calendar").classList.remove("is-batch-sweeping");
  }

  function sweepBatchDate(card) {
    const date = card?.dataset.date;
    if (
      !batchSweep ||
      !date ||
      date.slice(0, 7) !== model.month ||
      !C.canBatchEditDate(stagedBatchState(), date) ||
      batchSweep.visited.has(date)
    )
      return;
    batchSweep.visited.add(date);
    const selected = model.batchDays.has(date);
    if (selected === batchSweep.select) return;
    if (batchSweep.select) model.batchDays.add(date);
    else model.batchDays.delete(date);
    refreshBatchPreview();
  }

  function stopTodayAttention() {
    if (todayAttentionTimer !== null) window.clearTimeout(todayAttentionTimer);
    todayAttentionTimer = null;
    todayAttention?.remove();
    todayAttention = null;
  }

  function commitPageTransition(transition) {
    if (transition.committed) return;
    transition.committed = true;
    const wasYearMode = model.yearMode;
    transition.update();
    actions.render();
    if (transition.sidebarTransition) actions.closeImport();
    if (wasYearMode !== model.yearMode && $("settingsPane").hidden) {
      const content = document.querySelector(".editor .editor-content");
      WorkTimeApp.ui.motion?.stop(content);
      WorkTimeApp.ui.motion?.play(
        content,
        model.yearMode ? "motion-sidebar-forward" : "motion-sidebar-back",
      );
    }
    transition.afterRender?.();
    // Page transitions own the entire content surface; suppress nested reveals.
    WorkTimeApp.ui.motion?.stopWithin($("panelContent"));
  }

  function discardAttendanceRequests() {
    attendanceQueueVersion++;
    attendanceRequest = null;
    attendanceQueueTask = null;
  }
  function stopPageTransition(settle = true, keepAttendanceQueue = false) {
    if (!keepAttendanceQueue) discardAttendanceRequests();
    stopAttendanceTransition(settle);
    stopMonthTransition();
    const transition = pageTransition;
    if (!transition) return;
    pageTransition = null;
    for (const animation of transition.animations) animation.cancel();
    try {
      if (settle) commitPageTransition(transition);
    } finally {
      for (const [element, inert] of transition.elements) element.inert = inert;
      if (settle) transition.onComplete?.();
    }
  }

  function cancelYearNavigation() {
    yearNavigationVersion++;
    if (yearDrawFrame !== null) window.cancelAnimationFrame(yearDrawFrame);
    yearDrawFrame = null;
    yearTarget = yearDestination = yearNavigationTask = null;
    WorkTimeApp.ui.motion.stop($("yearCalendar"));
    $("yearCalendar").classList.remove(
      "is-year-cells-hidden",
      "is-year-cells-entering",
      "is-year-cells-leaving",
    );
    delete $("yearCalendar").dataset.transitioning;
    delete calendarFooter?.dataset.yearTransition;
    if (yearNavigationInert !== null)
      $("yearCalendar").inert = yearNavigationInert;
    yearNavigationInert = null;
  }

  function commitAttendanceTransition(transition) {
    if (transition.committed) return;
    transition.committed = true;
    const origin = {
      month: model.month,
      selected: model.selected,
      state: model.state,
      revision: model.revision,
    };
    const wasYearMode = model.yearMode;
    transition.update();
    if (!wasYearMode && model.yearMode) yearOrigin = origin;
    actions.closeImport();
    transition.toolbar = actions.renderYearToolbar();
    if (!actions.renderAttendanceView?.()) actions.renderCalendar();
    if (
      !model.yearMode &&
      (!yearOrigin ||
        yearOrigin.month !== model.month ||
        yearOrigin.selected !== model.selected ||
        yearOrigin.state !== model.state ||
        yearOrigin.revision !== model.revision)
    ) {
      actions.renderStats();
      actions.renderEditor();
    }
    if (!model.yearMode) yearOrigin = null;
    if ($("settingsPane").hidden)
      WorkTimeApp.ui.motion.playEditorSurface(
        document.querySelector(".editor .editor-content"),
        model.yearMode ? "motion-sidebar-forward" : "motion-sidebar-back",
        transition.sidebarDelay || 0,
      );
    transition.afterRender?.();
  }

  function restoreAttendanceInteraction(transition) {
    transition.outgoing.classList.remove("is-attendance-outgoing");
    transition.incoming.classList.remove("is-attendance-incoming");
    $("panelContent").classList.remove("is-attendance-transition");
    $("panelContent").classList.remove("is-attendance-preparing");
    transition.releaseFooter?.();
    transition.releaseFooter = null;
    delete calendarFooter?.dataset.attendanceTransition;
    for (const [element, inert] of transition.elements) element.inert = inert;
    $("monthPage").inert = model.yearMode || !!model.analysisMode;
    $("yearPage").inert = !model.yearMode || !!model.analysisMode;
  }

  function stopAttendanceTransition(settle = true) {
    const transition = attendanceTransition;
    if (!transition) return;
    attendanceTransition = null;
    for (const handle of transition.animations) handle?.cancel();
    for (const element of transition.surfaces)
      WorkTimeApp.ui.motion.stop(element);
    try {
      if (settle) commitAttendanceTransition(transition);
    } finally {
      restoreAttendanceInteraction(transition);
      // Offscreen annual data may have changed while its outgoing drawing was
      // retained. Refresh it only after that drawing is no longer visible.
      if (settle) {
        actions.prepareYearEntry();
        transition.onComplete?.();
      }
    }
  }

  function visibleAttendanceFooter() {
    return [$("calendarFoot"), $("yearLegend")].filter(
      (element) =>
        !element.classList.contains("hidden") &&
        !element.classList.contains("is-inactive"),
    );
  }

  async function animateAttendanceFooter(transition, direction) {
    const motion = WorkTimeApp.ui.motion;
    const leaving = transition.footerOutgoing.map((element) =>
      motion.playCalendarPage(element, direction, {
        entering: false,
        fadeOnly: true,
      }),
    );
    await Promise.all(leaving.map((handle) => handle?.finished));
    if (attendanceTransition !== transition) return;
    // The old text, scale and grid columns stayed intact for their entire exit.
    // Only these prepared DOM writes run at the transparent handoff.
    transition.releaseFooter?.();
    transition.releaseFooter = null;
    const entering = visibleAttendanceFooter().map((element) =>
      motion.playCalendarPage(element, direction, {
        entering: true,
        fadeOnly: true,
      }),
    );
    if (calendarFooter)
      calendarFooter.dataset.attendanceTransition = "entering";
    await Promise.all(entering.map((handle) => handle?.finished));
  }

  // Both permanent pages are prepared before either becomes transparent. Their
  // exit and entry follow the analysis rhythm on one timeline; no callback mounts,
  // computes or lays out the destination between the two animations.
  async function switchAttendancePage({
    update,
    afterRender,
    onComplete,
    targetYearMode,
  }) {
    const previous = attendanceTransition;
    const incoming = targetYearMode ? $("yearPage") : $("monthPage");
    const outgoing = targetYearMode ? $("monthPage") : $("yearPage");
    // Permanent surfaces have already been laid out. Only interrupted motion
    // needs its painted pose; ordinary switches never measure calendar geometry.
    const poses = new Map();
    if (previous) {
      for (const page of [incoming, outgoing]) {
        const style = getComputedStyle(page);
        poses.set(page, { opacity: style.opacity, transform: style.transform });
      }
    }
    attendanceTransition = null;
    if (previous) {
      for (const handle of previous.animations) handle?.cancel();
      for (const element of previous.surfaces)
        WorkTimeApp.ui.motion.stop(element);
      restoreAttendanceInteraction(previous);
    }
    stopPageTransition(true, true);
    cancelYearNavigation();
    stopTodayAttention();
    const motion = WorkTimeApp.ui.motion;
    const opening = document
      .querySelector(".workspace > .work-main")
      ?.classList.contains("motion-startup");
    if (opening) WorkTimeApp.ui.numbers?.settle();
    motion.stop($("panelContent"));
    motion.stopWithin($("panelContent"));
    // User navigation supersedes the opening reveal. Multiplying the page
    // motion by an unfinished shell reveal makes the first switch look uneven.
    motion.stop(document.querySelector(".workspace > .work-main"));
    motion.stop(document.querySelector(".workspace > .editor"));
    // Lock each page once. Toggling inert on their common ancestor as well
    // invalidates both date subtrees again at the start and end of every switch.
    const elements = [$("calendarFoot"), $("yearLegend")];
    const delay = previous
      ? 0
      : calendarMotion.analysisLeaveDuration -
        calendarMotion.viewOverlapDuration;
    const transition = {
      update,
      afterRender,
      onComplete,
      targetYearMode,
      outgoing,
      incoming,
      sidebarDelay: delay,
      committed: false,
      animations: [],
      footerOutgoing: visibleAttendanceFooter(),
      surfaces: [outgoing, incoming, $("calendarFoot"), $("yearLegend")],
      elements: new Map(elements.map((element) => [element, element.inert])),
    };
    attendanceTransition = transition;
    for (const element of elements) element.inert = true;
    const animate = !document.hidden;
    if (animate) {
      // Preparation retains the visible old footer. Its content is held until
      // the native fade-out reaches zero, instead of hiding it on click.
      if (calendarFooter)
        calendarFooter.dataset.attendanceTransition = "preparing";
      $("panelContent").classList.add("is-attendance-transition");
      $("panelContent").classList.add("is-attendance-preparing");
      outgoing.classList.add("is-attendance-outgoing");
      incoming.classList.add("is-attendance-incoming");
    }
    try {
      if (animate) transition.releaseFooter = actions.holdAttendanceFooter?.();
      commitAttendanceTransition(transition);
      if (attendanceTransition !== transition || !animate) return;
      // Let the changed chrome and interaction state paint before starting the
      // clocks. The outgoing drawing stays opaque throughout this preparation.
      if (!previous && motion.afterCalendarPaint)
        await motion.afterCalendarPaint();
      if (attendanceTransition !== transition || document.hidden) return;
      $("panelContent").classList.remove("is-attendance-preparing");
      if (calendarFooter)
        calendarFooter.dataset.attendanceTransition = "leaving";
      window.performance?.mark?.("worktime:attendance-animation-start");
      const direction = targetYearMode ? 1 : -1;
      // Native animations created together start on the next rendering update.
      // A document-timeline timestamp can still describe an earlier frame after
      // layout work; assigning it here can finish the effect before it paints.
      transition.animations = [
        motion.playCalendarPage(outgoing, direction, {
          entering: false,
          from: poses.get(outgoing),
        }),
        motion.playCalendarPage(incoming, direction, {
          entering: true,
          from: poses.get(incoming),
          delay,
        }),
      ];
      await Promise.all([
        ...transition.animations.map((handle) => handle?.finished),
        animateAttendanceFooter(transition, direction),
        transition.toolbar,
      ]);
    } finally {
      if (attendanceTransition === transition) stopAttendanceTransition();
    }
  }

  function queueAttendancePage(request) {
    // Finish the complete exit/entry pair. While it runs, overwrite one pending
    // destination; a destination already on screen needs no second animation.
    attendanceRequest = request;
    const activeYear = yearDestination?.year ?? model.viewYear;
    if (yearTarget?.year !== activeYear) yearTarget = yearDestination;
    document.dispatchEvent(new Event("worktime:attendance-request"));
    if (attendanceQueueTask) return attendanceQueueTask;
    const version = attendanceQueueVersion;
    const task = (async () => {
      while (attendanceRequest && version === attendanceQueueVersion) {
        while (
          ($("yearViewToggle").dataset.transitioning === "true" ||
            $("yearCalendar").dataset.transitioning === "true") &&
          version === attendanceQueueVersion
        )
          await new Promise((resolve) => window.setTimeout(resolve, 16));
        if (version !== attendanceQueueVersion || !attendanceRequest) break;
        const next = attendanceRequest;
        attendanceRequest = null;
        if (next.targetYearMode === model.yearMode) continue;
        await switchAttendancePage(next);
      }
    })();
    attendanceQueueTask = task.finally(() => {
      if (version !== attendanceQueueVersion) return;
      attendanceQueueTask = null;
      attendanceRequest = null;
    });
    return attendanceQueueTask;
  }

  async function transitionPage({
    direction,
    update,
    afterRender,
    onComplete,
    sidebarTransition = false,
    yearTitle,
  }) {
    if (resettingBatch || model.batchMode) return;
    if (yearTitle !== undefined)
      return queueAttendancePage({
        update,
        afterRender,
        onComplete,
        targetYearMode: yearTitle,
      });
    discardAttendanceRequests();
    stopAttendanceTransition();
    if (pageTransition) return;
    cancelYearNavigation();
    if (!sidebarTransition && !model.yearMode) actions.closeImport();
    stopMonthTransition();
    stopTodayAttention();
    const transition = {
      direction,
      update,
      afterRender,
      onComplete,
      committed: false,
      animations: [],
      elements: new Map(),
      sidebarTransition: sidebarTransition || model.yearMode,
    };
    pageTransition = transition;
    const play = (entering) => {
      const distance = -24 * transition.direction,
        offset = entering ? -distance : distance,
        shifted = {
          opacity: 0,
          transform: `translateY(${offset}px)`,
        },
        resting = { opacity: 1, transform: "none" };
      const content = $("panelContent"),
        elements = [
          content,
          $("calendarFoot"),
          $("yearLegend"),
          ...(transition.sidebarTransition
            ? []
            : [
                ...document.querySelectorAll(
                  "#dayForm, #analysisSidebar > .analysis-sidebar-section, #agendaDayDetails, #agendaEditor .agenda-editor-body",
                ),
              ].filter(
                (element) =>
                  element.getClientRects().length &&
                  getComputedStyle(element).display !== "none",
              )),
        ];
      transition.animations = elements.map((element) => {
        if (!transition.elements.has(element))
          transition.elements.set(element, element.inert);
        element.inert = true;
        WorkTimeApp.ui.motion?.stop(element);
        const sidebar = element.closest(".editor");
        const frames = sidebar
          ? [{ opacity: 0, transform: `translateY(${offset / 3}px)` }, resting]
          : element === content
            ? [shifted, resting]
            : [{ opacity: 0 }, { opacity: 1 }];
        return animationCompat.animate(
          element,
          entering ? frames : frames.toReversed(),
          {
            duration: entering
              ? calendarMotion.analysisEnterDuration
              : calendarMotion.analysisLeaveDuration,
            easing: entering ? calendarMotion.easing : "ease-in",
            fill: "both",
          },
        );
      });
      return Promise.all(
        transition.animations.map((animation) => animation.finished),
      );
    };
    try {
      if (document.hidden) {
        commitPageTransition(transition);
        return;
      }
      await play(false);
      if (pageTransition !== transition) return;
      commitPageTransition(transition);
      await play(true);
    } finally {
      if (pageTransition === transition) stopPageTransition();
    }
  }
  let analysisStyleRequest = 0,
    pendingAnalysis = null;
  async function transitionAnalysis(
    target,
    beforeRender = null,
    afterRender = null,
    { focusAttendance = false } = {},
  ) {
    const request = ++analysisStyleRequest;
    pendingAnalysis = target;
    if (target) {
      try {
        await WorkTimeApp.services.assets.style("assets/css/analysis.css");
      } catch (error) {
        if (request === analysisStyleRequest && bound) {
          pendingAnalysis = null;
          window.alert(WorkTimeApp.i18n.message(error.message));
        }
        return;
      }
    }
    if (request !== analysisStyleRequest || !bound) return;
    pendingAnalysis = null;
    return transitionPage({
      direction: target ? 1 : -1,
      update() {
        if (model.yearMode) {
          model.month = model.returnMonth;
          model.yearMode = false;
        }
        model.analysisMode = target;
        if (!target) {
          if (focusAttendance)
            model.selected = model.calendarSelected =
              WorkTimeApp.domain.calendar.attendanceFocusDate(
                model.month,
                clock.today(),
                model.state.days,
              );
          else model.calendarSelected = null;
        }
        beforeRender?.();
      },
      afterRender,
    });
  }
  function toggleAnalysis() {
    const target = !(pendingAnalysis ?? model.analysisMode);
    return transitionAnalysis(target, null, null, {
      focusAttendance: !target,
    });
  }
  function highlightToday() {
    stopTodayAttention();
    const card = $("calendar").querySelector(
      ".day[data-date=" + JSON.stringify(model.today) + "]",
    );
    if (!card || document.hidden) return;
    // A fresh child restarts the CSS effect without a layout flush or tracking frame.
    const attention = document.createElement("span");
    attention.className = "calendar-today-attention";
    attention.setAttribute("aria-hidden", "true");
    todayAttention = attention;
    card.append(attention);
    const finish = () => {
      if (todayAttention === attention) stopTodayAttention();
    };
    attention.addEventListener("animationend", finish, { once: true });
    // Also clean up when animations are disabled or the node leaves the document.
    todayAttentionTimer = window.setTimeout(finish, 900);
  }

  function releaseMonthColumn(column) {
    if (column.released) return;
    column.released = true;
    for (const { card, visibility, priority, hadStyle } of column.live) {
      if (visibility)
        card.style.setProperty("visibility", visibility, priority);
      else card.style.removeProperty("visibility");
      if (!hadStyle && !card.getAttribute("style"))
        card.removeAttribute("style");
    }
    column.viewport.remove();
  }

  function stopMonthTransition() {
    const transition = monthTransition;
    monthTransition = null;
    for (const animation of monthAnimations) animation.cancel();
    monthAnimations = [];
    if (!transition) return;
    if (transition.columns) {
      transition.columns.forEach(releaseMonthColumn);
      transition.host.classList.remove("calendar-navigation-columns");
    } else if (transition.copy) transition.copy.remove();
    else {
      transition.viewport.replaceWith(transition.element);
      if (transition.style === null)
        transition.element.removeAttribute("style");
      else transition.element.setAttribute("style", transition.style);
    }
    transition.onComplete?.();
  }

  function monthPageSnapshot(element) {
    const bounds = element.getBoundingClientRect();
    const originals = [...element.querySelectorAll(":scope > .day")];
    const rects = originals.map((card) => card.getBoundingClientRect());
    const copy = element.cloneNode(true);
    const copies = [...copy.querySelectorAll(":scope > .day")];
    // Freeze only running effects (digit strips, marker cycles, hover colors).
    // Static descendants retain their normal CSS and their month's own sizing.
    const animations = element.getAnimations?.({ subtree: true }) || [];
    if (animations.length) {
      const sources = [element, ...element.querySelectorAll("*")];
      const targets = [copy, ...copy.querySelectorAll("*")];
      const nodes = new Map(
        sources.map((node, index) => [node, targets[index]]),
      );
      for (const animation of animations) {
        const effect = animation.effect;
        const target = nodes.get(effect?.target);
        if (!target || effect.pseudoElement) continue;
        const paint = getComputedStyle(effect.target);
        const properties = new Set(
          (effect.getKeyframes?.() || []).flatMap((frame) =>
            Object.keys(frame),
          ),
        );
        for (const property of properties) {
          if (
            ["offset", "computedOffset", "easing", "composite"].includes(
              property,
            )
          )
            continue;
          const css = property.replace(
            /[A-Z]/g,
            (letter) => "-" + letter.toLowerCase(),
          );
          const value = paint.getPropertyValue(css);
          if (value) target.style.setProperty(css, value);
        }
      }
    }
    for (const node of [copy, ...copy.querySelectorAll("[id]")])
      node.removeAttribute("id");
    copy.classList.add("calendar-navigation-copy");
    copy.inert = true;
    copy.setAttribute("aria-hidden", "true");
    return {
      bounds,
      copy,
      cards: originals.map((card, index) => ({
        card,
        copy: copies[index],
        rect: rects[index],
        column: index % 7,
      })),
    };
  }

  function monthColumnLayer(page, cards, left, top, width) {
    const layer = page.copy.cloneNode(false);
    layer.inert = true;
    Object.assign(layer.style, {
      position: "absolute",
      display: "block",
      top: page.bounds.top - top + "px",
      left: "0",
      width: width + "px",
      height: page.bounds.height + "px",
      margin: "0",
      padding: "0",
      minHeight: "0",
      flex: "none",
      overflow: "clip",
      opacity: "1",
      contain: "layout paint",
      willChange: "transform, opacity",
    });
    for (const { copy, rect } of cards) {
      Object.assign(copy.style, {
        position: "absolute",
        top: rect.top - page.bounds.top + "px",
        left: rect.left - left + "px",
        right: "auto",
        bottom: "auto",
        width: rect.width + "px",
        height: rect.height + "px",
        minWidth: "0",
        minHeight: "0",
        maxWidth: "none",
        maxHeight: "none",
        margin: "0",
        boxSizing: "border-box",
      });
      layer.append(copy);
    }
    return layer;
  }

  function animateMonthColumns(direction, update, onComplete) {
    actions.closeImport();
    stopMonthTransition();
    const element = $("calendar");
    if (
      !direction ||
      document.hidden ||
      typeof element.animate !== "function"
    ) {
      update();
      onComplete();
      return;
    }
    WorkTimeApp.ui.motion.stop(element);
    const before = monthPageSnapshot(element);
    const host = element.parentElement;
    host.classList.add("calendar-navigation-columns");
    element.dataset.calendarTravel = "month";
    let after;
    try {
      update();
      WorkTimeApp.ui.motion.stopWithin(element);
      after = monthPageSnapshot(element);
    } catch (error) {
      host.classList.remove("calendar-navigation-columns");
      throw error;
    } finally {
      delete element.dataset.calendarTravel;
    }
    if (!before.bounds.height || !after.bounds.height || !after.bounds.width) {
      host.classList.remove("calendar-navigation-columns");
      onComplete();
      return;
    }
    const parent = host.getBoundingClientRect();
    const top = after.bounds.top;
    const bottom = after.bounds.bottom;
    // The two page edges stay adjacent even when mobile months have different
    // total heights. The extra pixel clears fractional painted border edges.
    const distance =
      direction > 0
        ? before.bounds.bottom - after.bounds.top + 1
        : -(after.bounds.bottom - before.bounds.top + 1);
    const columns = [],
      plans = [];
    for (let column = 0; column < 7; column++) {
      const oldCards = before.cards.filter(
        (entry) =>
          entry.column === column && entry.rect.width && entry.rect.height,
      );
      const newCards = after.cards.filter(
        (entry) =>
          entry.column === column && entry.rect.width && entry.rect.height,
      );
      const cards = [...oldCards, ...newCards];
      if (!cards.length) continue;
      const left = Math.min(...cards.map(({ rect }) => rect.left));
      const right = Math.max(
        ...cards.map(({ rect }) => rect.left + rect.width),
      );
      const viewport = document.createElement("div");
      viewport.className = "calendar-month-column";
      viewport.dataset.column = String(column);
      viewport.inert = true;
      viewport.setAttribute("aria-hidden", "true");
      Object.assign(viewport.style, {
        top: top - parent.top - host.clientTop + "px",
        left: left - parent.left - host.clientLeft + "px",
        width: right - left + "px",
        height: bottom - top + "px",
      });
      const outgoing = monthColumnLayer(
        before,
        oldCards,
        left,
        top,
        right - left,
      );
      const incoming = monthColumnLayer(
        after,
        newCards,
        left,
        top,
        right - left,
      );
      outgoing.style.transform = `translateY(${-distance}px)`;
      incoming.style.transform = "translateY(0px)";
      viewport.append(outgoing, incoming);
      const live = newCards.map(({ card }) => {
        const state = {
          card,
          visibility: card.style.getPropertyValue("visibility"),
          priority: card.style.getPropertyPriority("visibility"),
          hadStyle: card.getAttribute("style") !== null,
        };
        card.style.visibility = "hidden";
        return state;
      });
      const state = { viewport, live, released: false };
      columns.push(state);
      host.append(viewport);
      const timing = {
        duration: calendarMotion.monthNavigationDuration,
        easing: calendarMotion.monthNavigationEasing,
        delay:
          calendarMotion.monthColumnDelays[direction > 0 ? column : 6 - column],
        fill: "both",
      };
      plans.push({
        element: outgoing,
        frames: [
          { transform: "translateY(0px)" },
          { transform: `translateY(${-distance}px)` },
        ],
        options: timing,
      });
      plans.push({
        element: incoming,
        frames: [
          { transform: `translateY(${distance}px)`, opacity: 0 },
          { transform: "translateY(0px)", opacity: 1 },
        ],
        options: timing,
      });
    }
    const transition = { host, columns, onComplete };
    monthTransition = transition;
    monthAnimations = WorkTimeApp.ui.motion.animateCalendar(plans);
    columns.forEach((column, index) => {
      monthAnimations[index * 2 + 1].finished.then(() => {
        if (monthTransition === transition) releaseMonthColumn(column);
      });
    });
    Promise.all(monthAnimations.map((animation) => animation.finished)).then(
      () => {
        if (monthTransition === transition) stopMonthTransition();
      },
    );
  }

  function animateMonth(
    direction,
    update = () => {},
    onComplete = () => {},
    { axis = "y" } = {},
  ) {
    const element = $("calendar");
    const attendance = !element.closest(".agenda-mode");
    if (attendance && axis !== "x" && !model.yearMode && !model.analysisMode)
      return animateMonthColumns(direction, update, onComplete);
    actions.closeImport();
    const enabled =
      direction &&
      !model.analysisMode &&
      !document.hidden &&
      typeof element.animate === "function";
    stopMonthTransition();
    if (model.yearMode) {
      update(enabled);
      return onComplete();
    }
    const horizontal = axis === "x";
    let copy, previousBounds, oldTop;
    const previousDays = new Map(),
      scrolls = [];
    const daySelector = ".day[data-agenda-week]";
    if (enabled) {
      WorkTimeApp.ui.motion.stop(element);
      previousBounds = element.getBoundingClientRect();
      if (horizontal) oldTop = element.offsetTop;
      else
        for (const card of element.querySelectorAll(daySelector)) {
          const rect = card.getBoundingClientRect();
          if (rect.height)
            previousDays.set(card.dataset.date || card.dataset.previewDate, {
              top: rect.top - previousBounds.top,
              bottom: rect.bottom - previousBounds.top,
            });
        }
      copy = element.cloneNode(true);
      if (element.scrollTop || element.scrollLeft)
        scrolls.push([copy, element.scrollTop, element.scrollLeft]);
      if (!attendance) {
        const selector =
          ".agenda-card-items, .agenda-week-lane, .timetable-scroll";
        const sources = element.querySelectorAll(selector),
          copies = copy.querySelectorAll(selector);
        sources.forEach((source, index) => {
          if (source.scrollTop || source.scrollLeft)
            scrolls.push([copies[index], source.scrollTop, source.scrollLeft]);
        });
        if (element.querySelector(".agenda-chip.is-selected")) {
          const source = element.querySelector(".day.selected"),
            node = copy.querySelector(".day.selected");
          if (source && node) {
            const style = getComputedStyle(source);
            for (const property of ["background", "border-color", "box-shadow"])
              node.style.setProperty(
                property,
                style.getPropertyValue(property),
              );
          }
        }
      }
      for (const node of [copy, ...copy.querySelectorAll("[id]")])
        node.removeAttribute("id");
      copy.classList.add("calendar-navigation-copy");
      copy.inert = true;
      copy.setAttribute("aria-hidden", "true");
    }
    if (enabled && horizontal) element.dataset.calendarTravel = "horizontal";
    try {
      update();
    } finally {
      if (enabled && horizontal) delete element.dataset.calendarTravel;
    }
    if (!enabled || !copy) {
      onComplete();
      return;
    }
    WorkTimeApp.ui.motion.stop(element);
    WorkTimeApp.ui.motion.stopWithin(element);
    let timing, plans;
    if (horizontal) {
      Object.assign(copy.style, {
        position: "absolute",
        top: oldTop + "px",
        left: "0",
        margin: "0",
        width: previousBounds.width + "px",
        height: previousBounds.height + "px",
      });
      element.after(copy);
      const short = element.classList.contains("agenda-week-view");
      timing = {
        duration: short
          ? calendarMotion.navigationDuration
          : calendarMotion.pageNavigationDuration,
        easing: short
          ? calendarMotion.easing
          : calendarMotion.pageNavigationEasing,
        fill: "both",
      };
      const offset = direction * previousBounds.width;
      plans = [
        {
          element: copy,
          frames: [
            { transform: "translateX(0px)" },
            { transform: `translateX(${-offset}px)` },
          ],
          options: timing,
        },
        {
          element,
          frames: [
            { transform: `translateX(${offset}px)` },
            { transform: "translateX(0px)" },
          ],
          options: timing,
        },
      ];
      monthTransition = { copy, onComplete };
    } else {
      const bounds = element.getBoundingClientRect();
      if (!bounds.height || !previousBounds.height) {
        onComplete();
        return;
      }
      const nextDays = [...element.querySelectorAll(daySelector)].filter(
        (card) => card.getBoundingClientRect().height > 0,
      );
      const sharedOffsets = nextDays.flatMap((card) => {
        const previous = previousDays.get(
          card.dataset.date || card.dataset.previewDate,
        );
        return previous
          ? [previous.top - (card.getBoundingClientRect().top - bounds.top)]
          : [];
      });
      const sharedOffset = sharedOffsets[0];
      const partial =
        element.classList.contains("agenda-week-view") &&
        previousDays.size === nextDays.length &&
        Math.abs(previousBounds.height - bounds.height) < 1 &&
        Math.sign(sharedOffset) === direction &&
        Math.abs(sharedOffset) <
          Math.max(bounds.height, previousBounds.height) &&
        sharedOffsets.every((value) => Math.abs(value - sharedOffset) < 1);
      const offset = partial
        ? sharedOffset
        : direction * (direction > 0 ? previousBounds.height : bounds.height);
      const viewport = document.createElement("div");
      viewport.className = "calendar-navigation-viewport";
      viewport.style.height = bounds.height + "px";
      const style = element.getAttribute("style");
      element.before(viewport);
      viewport.append(element, copy);
      Object.assign(element.style, {
        height: bounds.height + "px",
        width: bounds.width + "px",
        flex: "none",
        willChange: "transform",
      });
      Object.assign(copy.style, {
        position: "absolute",
        top: "0",
        left: "0",
        margin: "0",
        width: previousBounds.width + "px",
        height: previousBounds.height + "px",
        flex: "none",
        pointerEvents: "none",
        transform: "none",
        opacity: "1",
      });
      if (partial) {
        const nextDates = new Set(
          nextDays.map((card) => card.dataset.date || card.dataset.previewDate),
        );
        const leaving = [...previousDays]
          .filter(([date]) => !nextDates.has(date))
          .map(([, rect]) => rect);
        copy.style.clipPath =
          direction > 0
            ? `inset(0 0 ${previousBounds.height - offset}px 0)`
            : `inset(${Math.min(...leaving.map((rect) => rect.top))}px 0 0 0)`;
      }
      const pageTravel =
        !element.classList.contains("agenda-week-view") ||
        (!partial &&
          (nextDays.length > 7 ||
            element.classList.contains("agenda-dual-card-view")));
      timing = {
        duration: pageTravel
          ? calendarMotion.pageNavigationDuration
          : calendarMotion.navigationDuration,
        easing: pageTravel
          ? calendarMotion.pageNavigationEasing
          : calendarMotion.easing,
        fill: "both",
      };
      plans = [
        {
          element: copy,
          frames: [
            { transform: "translateY(0px)" },
            { transform: `translateY(${-offset}px)` },
          ],
          options: timing,
        },
        {
          element,
          frames: [
            { transform: `translateY(${offset}px)` },
            { transform: "translateY(0px)" },
          ],
          options: timing,
        },
      ];
      monthTransition = { element, viewport, style, onComplete };
    }
    for (const [node, top, left] of scrolls) {
      node.scrollTop = top;
      node.scrollLeft = left;
    }
    const transition = monthTransition;
    monthAnimations = WorkTimeApp.ui.motion.animateCalendar(plans);
    Promise.all(monthAnimations.map((animation) => animation.finished)).then(
      () => {
        if (monthTransition === transition) stopMonthTransition();
      },
    );
  }

  function retainCalendarSelection(dates = null, fallback = model.selected) {
    const selected =
      model.calendarSelected === undefined
        ? model.selected
        : model.calendarSelected;
    let visible = false;
    if (selected) {
      if (dates) visible = dates.includes(selected);
      else if (model.yearMode)
        visible = selected.slice(0, 4) === String(model.viewYear);
      else {
        // Include the adjacent dates actually drawn in the month grid.
        const first = C.localDate(model.month + "-01");
        const last = C.localDate(model.month + "-01");
        last.setMonth(last.getMonth() + 1, 0);
        first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
        last.setDate(last.getDate() + 6 - ((last.getDay() + 6) % 7));
        visible = selected >= C.dateKey(first) && selected <= C.dateKey(last);
      }
    }
    model.calendarSelected = visible ? selected : null;
    // Editors still need a valid working date after the highlighted card exits.
    model.selected = visible ? selected : fallback;
  }

  function hasPendingYearNavigation() {
    return (
      yearTarget &&
      (yearTarget.year !== model.viewYear ||
        (yearTarget.month && yearTarget.month !== model.month))
    );
  }

  async function drawYearStep() {
    yearDrawFrame = null;
    if (yearNavigationTask) return yearNavigationTask;
    const version = yearNavigationVersion;
    const grid = $("yearCalendar");
    const inert = grid.inert;
    yearNavigationInert = inert;
    const valid = () =>
      version === yearNavigationVersion &&
      model.yearMode &&
      !model.analysisMode;
    const task = (async () => {
      while (valid() && hasPendingYearNavigation()) {
        // A mode change or month/year page owns the surface until it finishes.
        while (
          valid() &&
          ($("yearViewToggle").dataset.transitioning === "true" ||
            $("panelContent").classList.contains("is-attendance-transition"))
        )
          await new Promise((resolve) => window.setTimeout(resolve, 16));
        if (!valid() || !hasPendingYearNavigation()) break;
        yearDestination = yearTarget;
        const { year, month } = yearDestination;
        if (year === model.viewYear) {
          model.month = model.returnMonth = month;
          actions.renderStats();
          actions.renderYearNavigation();
          break;
        }
        yearDirection = Math.sign(year - model.viewYear);
        grid.dataset.transitioning = "true";
        grid.inert = true;
        const animated = !document.hidden;
        if (animated) {
          if (calendarFooter) calendarFooter.dataset.yearTransition = "leaving";
          await WorkTimeApp.ui.motion.playYearCells(grid, false).finished;
        }
        if (!valid()) return;
        model.viewYear = year;
        const targetMonth =
          yearTarget?.year === year ? yearTarget.month : month;
        model.month = model.returnMonth =
          targetMonth ?? year + "-" + model.month.slice(5);
        retainCalendarSelection();
        const updateReport = actions.renderYearNavigation({
          deferDetails: animated,
        });
        if (animated) {
          if (calendarFooter)
            calendarFooter.dataset.yearTransition = "entering";
          await WorkTimeApp.ui.motion.playYearCells(grid, true).finished;
        }
        if (!valid()) return;
        if (
          yearTarget?.year === model.viewYear &&
          !hasPendingYearNavigation()
        ) {
          updateReport?.();
          actions.renderStats();
          actions.prepareNeighboringYears(yearDirection);
        }
      }
    })();
    yearNavigationTask = task;
    try {
      await task;
    } finally {
      if (version === yearNavigationVersion) {
        yearTarget = yearDestination = yearNavigationTask = null;
        delete grid.dataset.transitioning;
        delete calendarFooter?.dataset.yearTransition;
        grid.inert = inert;
        yearNavigationInert = null;
      }
    }
  }

  function startYearNavigation(year, month) {
    yearTarget = { year, month };
    if (yearNavigationTask || yearDrawFrame !== null) return;
    const draw = () => {
      void drawYearStep().catch(() => {
        cancelYearNavigation();
        $("yearCalendar").inert = false;
        actions.renderYearNavigation();
        actions.renderStats();
      });
    };
    if (!document.hidden && window.requestAnimationFrame)
      yearDrawFrame = window.requestAnimationFrame(draw);
    else draw();
  }

  function stepCalendar(direction) {
    if (model.batchMode) return;
    stopTodayAttention();
    if (!model.yearMode) {
      const month = C.localDate(model.month + "-01");
      month.setMonth(month.getMonth() + direction);
      navigateMonth(C.dateKey(month).slice(0, 7));
      return;
    }
    const target = (yearTarget?.year ?? model.viewYear) + direction;
    if (target >= 1900 && target <= 9999) startYearNavigation(target);
  }

  function navigateMonth(v, selectToday = false) {
    stopPageTransition();
    if (resettingBatch || model.batchMode) return;
    stopTodayAttention();
    model.yearMode = false;
    if (!/^\d{4}-\d{2}$/.test(v) || !C.validDate(v + "-01")) return;
    const direction = v === model.month ? 0 : v > model.month ? 1 : -1;
    animateMonth(direction, () => {
      model.month = v;
      retainCalendarSelection(
        null,
        model.month === model.today.slice(0, 7)
          ? model.today
          : model.month + "-01",
      );
      if (direction && !selectToday) model.calendarSelected = null;
      model.batchDays.clear();
      model.batchAnchor = null;
      actions.render();
    });
    if (!$("settingsPane").hidden) actions.refreshSettings();
  }
  const batchText = (key, values = {}) =>
    WorkTimeApp.i18n.t("batch." + key, values);
  let stagedPreview = null;
  function stagedBatchState() {
    if (
      stagedPreview?.base !== model.state ||
      stagedPreview.operations !== model.batchStaged
    )
      stagedPreview = {
        base: model.state,
        operations: model.batchStaged,
        state: WorkTimeApp.domain.batch.applyBatchOperations(
          model.state,
          model.batchStaged,
        ),
      };
    return stagedPreview.state;
  }
  function prepareBatchEditor() {
    model.batchInput = {
      mode: "direct",
      direct: { start: "", end: "", nextDay: false },
      overtime: { start: "", hours: "" },
    };
    model.batchDraft = null;
    model.batchPreview = null;
    WorkTimeApp.ui.workspaceViews.setTimeValue($("batchStart"), "");
    WorkTimeApp.ui.workspaceViews.setTimeValue($("batchEnd"), "");
    WorkTimeApp.ui.workspaceViews.setNumberValue($("batchCalcOvertime"), "");
    $("batchNext").checked = false;
    $("batchError").textContent = "";
    updateBatchMode();
    actions.renderBatchTimeTemplates();
    refreshBatchPreview();
  }
  function updateBatchMode() {
    const overtime = model.batchInput.mode === "overtime";
    $("batchInputSection").dataset.inputMode = overtime ? "overtime" : "direct";
    $("batchModeToggle").querySelector(".button-label").textContent = batchText(
      overtime ? "direct" : "overtime",
    );
    $("batchModeToggle").dataset.hintText = batchText(
      overtime ? "switchDirect" : "switchOvertime",
    );
    $("batchModeToggle").setAttribute(
      "aria-label",
      $("batchModeToggle").dataset.hintText,
    );
    $("batchEndField").hidden = overtime;
    $("batchNextField").inert = overtime;
    document.querySelector(".batch-template-area").inert = overtime;
    $("batchOvertimeFields").hidden = !overtime;
    $("batchEnd").disabled = overtime;
    $("batchCalcOvertime").disabled = !overtime;
    $("batchCalcOvertime").required = overtime;
    updateBatchNextToggle();
  }
  function rememberBatchInput() {
    const input = model.batchInput;
    if (input.mode === "direct")
      input.direct = {
        start: $("batchStart").value,
        end: $("batchEnd").value,
        nextDay: $("batchNext").checked,
      };
    else
      input.overtime = {
        start: $("batchStart").value,
        hours: $("batchCalcOvertime").value,
      };
  }
  function switchBatchMode(mode) {
    if (model.batchSaving || model.batchInput.mode === mode) return;
    rememberBatchInput();
    const input = model.batchInput;
    input.mode = mode;
    if (mode === "overtime") {
      if (!input.overtime.start)
        input.overtime.start =
          input.direct.start ||
          C.scheduleForDate(model.state, model.selected).workStart;
      WorkTimeApp.ui.workspaceViews.setTimeValue(
        $("batchStart"),
        input.overtime.start,
      );
      WorkTimeApp.ui.workspaceViews.setNumberValue(
        $("batchCalcOvertime"),
        input.overtime.hours,
      );
    } else {
      WorkTimeApp.ui.workspaceViews.setTimeValue(
        $("batchStart"),
        input.direct.start,
      );
      WorkTimeApp.ui.workspaceViews.setTimeValue(
        $("batchEnd"),
        input.direct.end,
      );
      $("batchNext").checked = input.direct.nextDay;
    }
    $("batchError").textContent = "";
    updateBatchMode();
    actions.renderBatchTimeTemplates();
    refreshBatchPreview();
  }
  function refreshBatchPreview() {
    if (!model.batchMode || model.batchSaving) return;
    updateBatchMode();
    rememberBatchInput();
    const staged = stagedBatchState();
    const dates = [...model.batchDays].filter(
      (date) =>
        date.slice(0, 7) === model.month && C.canBatchEditDate(staged, date),
    );
    let record = {
      start: $("batchStart").value,
      end: $("batchEnd").value,
      nextDay: $("batchNext").checked,
      effectiveMinutes: null,
    };
    let issue = "";
    const overtime = model.batchInput.mode === "overtime";
    $("batchSchedule").textContent = WorkTimeApp.ui.scheduleDescription(
      C.scheduleForDate(model.state, model.selected),
    );
    $("batchCalcResult").textContent = "";
    if (overtime) {
      record = null;
      const schedules = dates.map((date) =>
        C.scheduleForDate(model.state, date),
      );
      const hours = $("batchCalcOvertime").value;
      if (!model.state.settings.configured)
        issue = WorkTimeApp.i18n.t("copy.99d09d1bd5");
      else if (C.timeMin($("batchStart").value) === null)
        issue = batchText("needStart");
      else if (
        hours === "" ||
        !$("batchCalcOvertime").validity.valid ||
        !Number.isFinite(Number(hours)) ||
        Number(hours) < 0
      )
        issue = batchText("needHours");
      else if (
        schedules.some(
          (item) =>
            C.scheduleSignature(item) !== C.scheduleSignature(schedules[0]),
        )
      )
        issue = batchText("mixedSchedules");
      else if (schedules.length) {
        const minutes =
          schedules[0].standardMinutes + Math.round(Number(hours) * 60);
        const match =
          minutes < 1440
            ? C.endForDuration($("batchStart").value, minutes, schedules[0])
            : null;
        if (!match) issue = WorkTimeApp.i18n.t("copy.0e1112168e");
        else {
          record = {
            start: $("batchStart").value,
            end: match.end,
            nextDay: match.nextDay,
            effectiveMinutes: null,
          };
          $("batchCalcResult").textContent = batchText("calculated", {
            time:
              match.end + (match.nextDay ? " · " + batchText("nextDay") : ""),
          });
        }
      }
    } else if (C.timeMin(record.start) === null) issue = batchText("needStart");
    else if (C.timeMin(record.end) === null) issue = batchText("needEnd");
    else if (!C.complete(record)) issue = batchText("invalidRange");
    const valid = !!record && !issue && C.complete(record);
    model.batchDraft = {
      reset: "none",
      month: model.month,
      dates,
      record: valid ? record : null,
      valid,
      canStage: valid && dates.length > 0,
      canConfirm: dates.length > 0 ? valid : model.batchStaged.length > 0,
    };
    model.batchPreview = {
      base: model.state,
      state: WorkTimeApp.domain.batch.applyBatchChanges(
        staged,
        model.batchDraft,
      ),
    };
    const status = $("batchPreviewStatus");
    const line = (tag, text, className = "") => {
      const element = WorkTimeApp.ui.native.createElement(tag);
      element.className = className;
      element.textContent = text;
      return element;
    };
    status.replaceChildren();
    status.removeAttribute("data-hint-text");
    const previewTime = $("batchPreviewTime");
    previewTime.textContent = "";
    if (!dates.length) status.append(line("p", batchText("chooseDates")));
    else if (!valid) status.append(line("p", issue));
    else {
      const counts = { added: 0, completed: 0, replaced: 0 };
      for (const date of dates) {
        const day = staged.days[date];
        const previous = C.effectiveRecord(day, true);
        if (C.complete(previous)) counts.replaced++;
        else if (
          (previous && (previous.start || previous.end)) ||
          day?.draft?.start ||
          day?.draft?.end
        )
          counts.completed++;
        else counts.added++;
      }
      previewTime.textContent =
        record.start +
        " – " +
        record.end +
        (record.nextDay ? " · " + batchText("nextDay") : "");
      const summary = line("p", "", "batch-preview-counts");
      for (const key of ["added", "completed", "replaced"]) {
        const item = line("span", "");
        item.append(line("span", batchText("count" + key)));
        item.append(line("b", String(counts[key])));
        summary.append(item);
      }
      status.append(summary);
      status.dataset.hintText = batchText("previewNote");
    }
    actions.renderStats();
    actions.renderCalendar();
  }
  function updateBatchNextToggle() {
    $("batchNextToggle").disabled =
      model.batchSaving || model.batchInput?.mode === "overtime";
    $("batchNextToggle").setAttribute(
      "aria-pressed",
      String($("batchNext").checked),
    );
  }
  function stageBatchOperation(operation, state) {
    stopBatchSweep();
    model.batchStaged = [...model.batchStaged, operation];
    // Promote the candidate already computed by preview/clear instead of
    // replaying every previous batch during the following form reset.
    stagedPreview = { base: model.state, operations: model.batchStaged, state };
    model.batchDays.clear();
    model.batchAnchor = null;
    prepareBatchEditor();
    $("batchAutoSelect").focus();
  }
  function handleBatchStage() {
    if (!model.batchMode || model.batchSaving) return;
    refreshBatchPreview();
    const draft = model.batchDraft;
    if (!draft.canStage) return;
    stageBatchOperation(
      {
        reset: draft.reset,
        month: draft.month,
        dates: [...draft.dates],
        record: { ...draft.record },
      },
      model.batchPreview.state,
    );
    actions.toast(batchText("staged"));
  }
  async function persistBatch(operations, message) {
    stopBatchSweep();
    model.batchSaving = resettingBatch = true;
    $("batchForm").setAttribute("aria-busy", "true");
    $("batchForm").inert = true;
    $("batchError").textContent = "";
    actions.renderCalendar();
    try {
      const result = await application.confirmBatch(operations);
      if (!result.persisted) throw result.error || Error("Save failed");
      model.batchSaving = resettingBatch = false;
      actions.leaveBatch();
      actions.render();
      actions.saveFeedback(true, message);
      WorkTimeApp.ui.workspaceViews.focusMenu();
    } catch (error) {
      $("batchError").textContent = batchText("saveFailed");
      actions.saveFeedback(false, undefined, error);
    } finally {
      model.batchSaving = resettingBatch = false;
      $("batchForm").removeAttribute("aria-busy");
      $("batchForm").inert = false;
      if (model.batchMode) refreshBatchPreview();
    }
  }
  function handleBatchClear() {
    if (!model.batchMode || model.batchSaving || !model.batchDays.size) return;
    const draft = {
      reset: "selected",
      month: model.month,
      dates: [...model.batchDays],
      record: null,
    };
    const staged = stagedBatchState();
    const candidate = WorkTimeApp.domain.batch.applyBatchChanges(staged, draft);
    if (
      !draft.dates.some((date) => candidate.days[date] !== staged.days[date])
    ) {
      actions.toast(batchText("nothingToClear"));
      return;
    }
    stageBatchOperation(draft, candidate);
    actions.toast(batchText("deletionStaged"));
  }
  let bound = false;
  async function switchSourcePriority(date, fromSidebar = false) {
    const operation = application.toggleSourcePriority(date);
    actions.renderStats();
    actions.renderCalendar(true);
    if (fromSidebar) actions.previewDay();
    else actions.renderEditor();
    if (!$("settingsPane").hidden) actions.refreshSettings();
    const result = await operation;
    if (!bound) return;
    // Refresh the save status without repainting a new selection or draft.
    actions.renderStats();
    actions.renderCalendar(true);
    if (!result.persisted) actions.saveFeedback(false, undefined, result.error);
  }
  function bind() {
    if (bound) return;
    bound = true;
    events.listen(
      document.querySelector(".panel-head"),
      "click",
      (event) => {
        if (!pageTransition || event.target.closest(".toolbar-segmented"))
          return;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      true,
    );
    for (const type of ["click", "keydown"])
      events.listen(
        document,
        type,
        (event) => {
          if (!model.batchSaving) return;
          event.preventDefault();
          event.stopImmediatePropagation();
        },
        true,
      );
    for (const id of ["batchStart", "batchEnd", "batchCalcOvertime"])
      for (const type of ["input", "change"])
        events.listen($(id), type, () => {
          $("batchError").textContent = "";
          refreshBatchPreview();
        });
    events.listen(
      $("batchCalcOvertime"),
      "wheel",
      (event) => {
        const input = $("batchCalcOvertime");
        if (
          model.batchSaving ||
          model.batchInput?.mode !== "overtime" ||
          document.activeElement !== input ||
          !event.deltaY
        )
          return;
        event.preventDefault();
        if (event.deltaY < 0) input.stepUp();
        else input.stepDown();
        input.dispatchEvent(new Event("input", { bubbles: true }));
      },
      { passive: false },
    );
    events.listen(document, "visibilitychange", () => {
      if (document.hidden) {
        stopBatchSweep();
        stopTodayAttention();
        stopPageTransition();
      }
    });
    events.listen(window, "resize", () => {
      // Attendance uses responsive permanent surfaces, not frozen snapshots.
      // Layout/scrollbar resize notifications must not erase a fresh reveal.
      if (!attendanceTransition) stopPageTransition();
    });
    events.listen(
      document,
      "pointerdown",
      () => {
        stopBatchSweep();
        suppressBatchClick = false;
      },
      true,
    );
    events.listen($("calendar"), "pointerdown", (event) => {
      if (
        event.pointerType !== "mouse" ||
        event.button !== 0 ||
        event.shiftKey ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        !model.batchMode ||
        model.batchSaving ||
        resettingBatch
      )
        return;
      const card = event.target.closest(".day[data-date]");
      const date = card?.dataset.date;
      if (
        !date ||
        date.slice(0, 7) !== model.month ||
        !C.canBatchEditDate(stagedBatchState(), date)
      )
        return;
      event.preventDefault();
      const button = card.querySelector(":scope > .day-select");
      if (button) WorkTimeApp.ui.native.playInsetWave(button, event);
      stopTodayAttention();
      batchSweep = {
        pointerId: event.pointerId,
        select: !model.batchDays.has(date),
        visited: new Set(),
      };
      suppressBatchClick = true;
      model.batchAnchor = date;
      $("calendar").classList.add("is-batch-sweeping");
      sweepBatchDate(card);
    });
    events.listen(document, "pointermove", (event) => {
      if (!batchSweep || batchSweep.pointerId !== event.pointerId) return;
      if (
        !(event.buttons & 1) ||
        !model.batchMode ||
        model.batchSaving ||
        resettingBatch
      ) {
        stopBatchSweep();
        return;
      }
      const card = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest(".day[data-date]");
      if (card?.parentElement === $("calendar")) sweepBatchDate(card);
    });
    for (const type of ["pointerup", "pointercancel"])
      events.listen(
        document,
        type,
        (event) => {
          if (batchSweep?.pointerId === event.pointerId) stopBatchSweep();
        },
        true,
      );
    events.listen(window, "blur", stopBatchSweep);
    events.listen(
      document,
      "click",
      (event) => {
        const suppress = suppressBatchClick;
        suppressBatchClick = false;
        if (
          suppress &&
          event.detail > 0 &&
          $("calendar").contains(event.target)
        ) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      true,
    );
    events.listen($("calendar"), "dragstart", (event) => {
      if (batchSweep) event.preventDefault();
    });
    events.listen($("calendar"), "click", stopTodayAttention, true);
    const sourceSwitch = $("daySourceSwitch");
    events.listen(sourceSwitch, "click", () => {
      const date = model.selected;
      const target = sourceSwitch.getAttribute("data-target");
      if (
        resettingBatch ||
        model.batchMode ||
        sourceSwitch.hidden ||
        sourceSwitch.getAttribute("aria-disabled") === "true" ||
        sourceSwitch.getAttribute("data-date") !== date ||
        !target ||
        target !== C.alternateSource(model.state.days[date] || {})
      )
        return;
      WorkTimeApp.ui.overtimeApplication?.close();
      return switchSourcePriority(date, true);
    });
    events.handler($("calendar"), "onclick", async (e) => {
      if (resettingBatch) return;
      const applicationButton = e.target.closest("[data-overtime-application]");
      if (applicationButton) {
        if (model.batchMode) return;
        const date = applicationButton.dataset.overtimeApplication;
        const day = model.state.days[date] || {};
        if (
          date < model.today ||
          !day.plannedOvertime ||
          C.calendarInfo(date, day).work
        )
          return;
        e.preventDefault();
        const average = applicationButton.dataset.averageMinutes;
        actions.requestSettingsExit(() => {
          if (!model.state.days[date]?.plannedOvertime || date < model.today)
            return;
          const schedule = C.scheduleForDate(model.state, date);
          model.selected = model.calendarSelected = date;
          actions.renderCalendar();
          actions.renderEditor();
          WorkTimeApp.ui.overtimeApplication.open({
            date,
            workStart: schedule.workStart,
            workEnd: schedule.workEnd,
            averageMinutes:
              average === "" || average === undefined ? null : Number(average),
          });
        });
        return;
      }
      const source = e.target.closest("[data-source-date]");
      if (source) {
        if (model.batchMode) return;
        const date = source.dataset.sourceDate;
        WorkTimeApp.ui.overtimeApplication?.close();
        model.selected = model.calendarSelected = date;
        return switchSourcePriority(date);
      }
      const b = e.target.closest(".day[data-date]");
      if (!b) return;
      WorkTimeApp.ui.overtimeApplication?.close();
      const k = b.dataset.date;
      if (model.batchMode) {
        if (
          k.slice(0, 7) !== model.month ||
          !C.canBatchEditDate(stagedBatchState(), k)
        )
          return;
        if (e.shiftKey && model.batchAnchor) {
          const [first, last] = [model.batchAnchor, k].sort();
          for (const card of $("calendar").querySelectorAll(
            ".day[data-date]",
          )) {
            const date = card.dataset.date;
            if (
              date >= first &&
              date <= last &&
              date.slice(0, 7) === model.month &&
              C.canBatchEditDate(stagedBatchState(), date)
            )
              model.batchDays.add(date);
          }
        } else {
          model.batchDays.has(k)
            ? model.batchDays.delete(k)
            : model.batchDays.add(k);
          model.batchAnchor = k;
        }
        refreshBatchPreview();
      } else {
        model.selected = model.calendarSelected = k;
        actions.renderCalendar();
        actions.renderEditor();
        if (!$("settingsPane").hidden) actions.refreshSettings();
      }
    });
    events.handler($("monthTitle"), "onclick", () => {
      if (resettingBatch || model.batchMode) return;
      const target = !(
        attendanceRequest?.targetYearMode ??
        attendanceTransition?.targetYearMode ??
        model.yearMode
      );
      return transitionPage({
        direction: target ? 1 : -1,
        sidebarTransition: true,
        yearTitle: model.analysisMode ? undefined : target,
        update() {
          model.analysisMode = false;
          if (!target) {
            model.yearMode = false;
            model.month = model.returnMonth;
          } else {
            model.yearMode = true;
            model.viewYear = Number(model.month.slice(0, 4));
            model.yearViewMode = "heatmap";
            model.returnMonth = model.month;
            model.batchMode = false;
            model.batchDays.clear();
            model.batchAnchor = null;
          }
          // Reveal only the destination sidebar when the page commits.
          actions.closeSettings({ animate: false });
        },
        onComplete: () => actions.prepareNeighboringYears(),
      });
    });
    events.listen($("yearCalendar"), "keydown", (e) => {
      const button = e.target.closest("[data-year-date]");
      if (button && ["Enter", " "].includes(e.key)) {
        e.preventDefault();
        openYearDate(button);
        return;
      }
      if (!e.target.matches(".year-month") || !["Enter", " "].includes(e.key))
        return;
      e.preventDefault();
      e.target.click();
    });
    function openYearDate(button) {
      if (resettingBatch || model.batchMode || !model.yearMode) return;
      const date = button.dataset.yearDate;
      const month = date.slice(0, 7);
      return transitionPage({
        direction: -1,
        yearTitle: false,
        update() {
          model.yearMode = false;
          model.month = month;
          model.selected = model.calendarSelected = date;
        },
        afterRender() {
          if (!$("settingsPane").hidden) actions.refreshSettings();
        },
        onComplete() {
          $("calendar")
            .querySelector(
              "[data-date=" + JSON.stringify(model.selected) + "] .day-select",
            )
            ?.focus({ preventScroll: true });
        },
      });
    }
    events.listen($("yearCalendar"), "dblclick", (e) => {
      const button = e.target.closest("[data-year-date]");
      if (button) return openYearDate(button);
    });
    events.listen($("yearCalendar"), "click", (e) => {
      const monthSection = e.target.closest(".year-month");
      if (!monthSection || resettingBatch || model.batchMode || !model.yearMode)
        return;
      const month = monthSection.dataset.yearMonth;
      if (
        !/^\d{4}-\d{2}$/.test(month || "") ||
        Number(month.slice(0, 4)) !== model.viewYear ||
        !C.validDate(month + "-01") ||
        month === model.month
      )
        return;
      model.month = month;
      model.returnMonth = month;
      actions.renderStats();
      actions.renderYearNavigation();
    });
    events.handler($("prevMonth"), "onclick", () => stepCalendar(-1));
    events.handler($("nextMonth"), "onclick", () => stepCalendar(1));
    events.handler($("todayButton"), "onclick", () => {
      if (model.batchMode) return;
      if (model.yearMode) {
        model.today = clock.today();
        const month = model.today.slice(0, 7);
        startYearNavigation(Number(month.slice(0, 4)), month);
        return;
      }
      model.today = clock.today();
      model.selected = model.calendarSelected = model.today;
      navigateMonth(model.today.slice(0, 7), true);
      if (!model.analysisMode) highlightToday();
    });
    events.handler($("analysisToggle"), "onclick", toggleAnalysis);
    events.handler($("batchToggle"), "onclick", () => {
      stopBatchSweep();
      stopPageTransition();
      if (resettingBatch || model.analysisMode) return;
      stopTodayAttention();
      if (!$("settingsPane").hidden) actions.closeSettings();
      if (model.batchMode) {
        actions.leaveBatch();
        return;
      }
      model.batchMode = true;
      model.batchStaged = [];
      model.batchDays.clear();
      model.batchAnchor = null;
      if (model.batchMode) prepareBatchEditor();
    });
    events.handler($("batchAutoSelect"), "onclick", () => {
      if (resettingBatch || model.batchSaving || !model.batchMode) return;
      model.batchDays.clear();
      model.batchAnchor = null;
      const staged = stagedBatchState();
      const end = new Date(
        Number(model.month.slice(0, 4)),
        Number(model.month.slice(5)),
        0,
      ).getDate();
      for (let day = 1; day <= end; day++) {
        const date = model.month + "-" + String(day).padStart(2, "0");
        if (
          C.canBatchEditDate(staged, date) &&
          !C.complete(C.effectiveRecord(staged.days[date], true))
        )
          model.batchDays.add(date);
      }
      refreshBatchPreview();
    });
    events.handler($("batchCancel"), "onclick", () => {
      stopBatchSweep();
      if (resettingBatch) return;
      stopTodayAttention();
      actions.leaveBatch();
      WorkTimeApp.ui.workspaceViews.focusMenu();
    });
    events.handler($("batchClearSelection"), "onclick", () => {
      if (model.batchSaving) return;
      model.batchDays.clear();
      model.batchAnchor = null;
      refreshBatchPreview();
    });
    events.handler($("batchModeToggle"), "onclick", () =>
      switchBatchMode(
        model.batchInput.mode === "direct" ? "overtime" : "direct",
      ),
    );
    events.handler($("batchReset"), "onclick", handleBatchClear);
    events.handler($("batchStage"), "onclick", handleBatchStage);
    events.handler($("batchNextToggle"), "onclick", () => {
      updateBatchNextToggle();
      if ($("batchNextToggle").disabled) return;
      $("batchNext").checked = !$("batchNext").checked;
      updateBatchNextToggle();
      actions.renderBatchTimeTemplates();
      refreshBatchPreview();
    });
    events.handler($("batchForm"), "onsubmit", async (e) => {
      e.preventDefault();
      if (model.batchSaving || !model.batchMode) return;
      refreshBatchPreview();
      const draft = model.batchDraft;
      if (!draft.canConfirm) {
        $("batchError").textContent = WorkTimeApp.i18n.t(
          draft.valid ? "copy.03ee2fc8fc" : "copy.f950d3ddc0",
        );
        return;
      }
      const operations = draft.canStage
        ? [...model.batchStaged, draft]
        : model.batchStaged;
      const count = new Set(operations.flatMap((operation) => operation.dates))
        .size;
      await persistBatch(
        operations,
        WorkTimeApp.i18n.t("copy.f54a93c893") +
          count +
          WorkTimeApp.i18n.t("copy.a68e14c5a6"),
      );
    });
  }

  function dispose() {
    stopBatchSweep();
    analysisStyleRequest++;
    cancelYearNavigation();
    stopPageTransition(false);
    stopTodayAttention();
    events.dispose();
    bound = false;
  }
  const hasDraft = () => model.batchMode;
  return {
    bind,
    dispose,
    updateBatchNextToggle,
    refreshBatchPreview,
    transitionAnalysis,
    transitionPage,
    animateCalendarNavigation: animateMonth,
    retainCalendarSelection,
    highlightToday,
    finishCalendarNavigation() {
      cancelYearNavigation();
      analysisStyleRequest++;
      pendingAnalysis = null;
      stopPageTransition();
      stopMonthTransition();
      stopTodayAttention();
    },
    hasDraft,
  };
};
