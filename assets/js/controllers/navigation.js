"use strict";
/** navigation controller. Instantiate once, then bind after all actions are connected. */
WorkTimeApp.ui.createNavigationController = function (options) {
  const events = WorkTimeApp.ui.createEventScope();
  const { core: C, model, actions, element: $, clock, application } = options;
  const animationCompat = WorkTimeApp.ui.animationCompat;
  const calendarMotion = WorkTimeApp.ui.motion.calendar;
  const calendarFooter = document.querySelector(".calendar-footer");
  const changeSidebar = (page, commit, options) =>
    WorkTimeApp.ui.rightSidebarMotion?.run(page, commit, options) ?? commit();
  let todayAttention = null,
    todayAttentionTimer = null,
    pageTransition = null,
    workspaceRecovery = null,
    attendanceTransition = null,
    attendanceRequest = null,
    attendanceQueueTask = null,
    attendanceQueueVersion = 0,
    pendingYearStyle = null,
    yearPrepared = false,
    pendingBatchStyle = null,
    batchStyled = false,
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

  async function changeBatchSidebar(leaving, commit) {
    let motion;
    try {
      return await changeSidebar(
        leaving ? "dayEditor" : "batchBar",
        () => {
          motion?.handoff();
          commit();
        },
        {
          ready(duration) {
            motion = actions.startBatchCalendarMotion?.(!leaving, duration);
          },
          onEnter: (duration, startTime) => motion?.enter(duration, startTime),
          waitForEnter: true,
        },
      );
    } finally {
      motion?.finish();
    }
  }

  function canSelectBatchDate(date) {
    return (
      !!date &&
      date.slice(0, 7) === model.month &&
      C.canBatchEditDate(model.state, date)
    );
  }

  function stopBatchSweep() {
    batchSweep = null;
    $("calendar").classList.remove("is-batch-sweeping");
  }

  function sweepBatchDate(card) {
    const date = card?.dataset.date;
    if (
      !batchSweep ||
      !canSelectBatchDate(date) ||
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

  function commitPageTransition(transition, renderSidebar) {
    if (transition.committed) return;
    transition.committed = true;
    transition.update();
    actions.render(
      transition.workspaceMode
        ? {
            renderSidebar,
            workspaceSwitch: true,
            animateCalendarContent: false,
            reuseCalendarSurface: transition.reuseCalendarSurface,
          }
        : renderSidebar
          ? { renderSidebar }
          : undefined,
    );
    if (transition.sidebarTransition) actions.closeImport();
    transition.afterRender?.();
    // Page transitions own the entire content surface; suppress nested reveals.
    WorkTimeApp.ui.motion?.stopWithin($("panelContent"));
  }

  function discardAttendanceRequests() {
    attendanceQueueVersion++;
    attendanceRequest = null;
    attendanceQueueTask = null;
    pendingYearStyle = null;
    pendingBatchStyle = null;
  }
  function stopPageTransition(settle = true, keepAttendanceQueue = false) {
    if (!keepAttendanceQueue) discardAttendanceRequests();
    stopAttendanceTransition(settle);
    stopMonthTransition();
    const transition = pageTransition;
    if (!transition) return;
    pageTransition = null;
    for (const animation of transition.animations) animation.cancel();
    transition.arrive?.(settle || transition.committed);
    try {
      if (settle) {
        commitPageTransition(transition);
        transition.paintSidebar?.();
      }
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

  function playAttendanceFooter(transition, direction, entering, timing) {
    const motion = WorkTimeApp.ui.motion;
    if (entering) {
      // The old text, scale and grid columns remain intact during their exit.
      transition.releaseFooter?.();
      transition.releaseFooter = null;
    }
    const elements = entering
      ? visibleAttendanceFooter()
      : transition.footerOutgoing;
    const effects = elements.map((element) =>
      motion.playCalendarPage(element, direction, {
        entering,
        fadeOnly: true,
        ...timing,
      }),
    );
    if (entering && calendarFooter)
      calendarFooter.dataset.attendanceTransition = "entering";
    return effects;
  }

  async function animateAttendanceFooter(transition, direction) {
    const leaving = playAttendanceFooter(transition, direction, false);
    await Promise.all(leaving.map((handle) => handle?.finished));
    if (attendanceTransition !== transition) return;
    const entering = playAttendanceFooter(transition, direction, true);
    await Promise.all(entering.map((handle) => handle?.finished));
  }

  function startAttendanceExit() {
    $("panelContent").classList.remove("is-attendance-preparing");
    if (calendarFooter) calendarFooter.dataset.attendanceTransition = "leaving";
    window.performance?.mark?.("worktime:attendance-animation-start");
  }

  async function switchAttendanceWithSidebar(
    sidebar,
    transition,
    poses,
    animate,
  ) {
    const motion = WorkTimeApp.ui.motion;
    const { incoming, outgoing, targetYearMode, footerOutgoing } = transition;
    const direction = targetYearMode ? 1 : -1;
    const valid = () => attendanceTransition === transition;
    const startTime = document.timeline?.currentTime;
    const committed = await sidebar.run(
      targetYearMode ? "yearAnalysisSidebar" : "dayEditor",
      ({ instant, startTime: enterTime }) => {
        if (!valid()) return;
        commitAttendanceTransition(transition);
        // Release the held exit only after the new page has become active.
        for (const element of [outgoing, ...footerOutgoing])
          motion.stop(element);
        if (instant || document.hidden || !transition.animations.length) {
          transition.animations = [];
          return;
        }
        transition.animations = [
          motion.playCalendarPage(incoming, direction, {
            entering: true,
            startTime: enterTime,
          }),
          ...playAttendanceFooter(transition, direction, true, {
            startTime: enterTime,
          }),
        ];
      },
      {
        instant: !animate,
        valid,
        startTime,
        ready(sidebarDuration) {
          if (!valid() || document.hidden) return;
          const duration = Math.max(
            calendarMotion.analysisLeaveDuration,
            sidebarDuration,
          );
          startAttendanceExit();
          transition.animations = [
            motion.playCalendarPage(outgoing, direction, {
              entering: false,
              from: poses.get(outgoing),
              duration,
              hold: true,
              startTime,
            }),
            ...playAttendanceFooter(transition, direction, false, {
              duration,
              hold: true,
              startTime,
            }),
          ];
          return Promise.all(
            transition.animations.map((handle) => handle?.finished),
          );
        },
      },
    );
    if (committed && valid() && transition.animations.length)
      await Promise.all([
        ...transition.animations.map((handle) => handle?.finished),
        transition.toolbar,
      ]);
  }

  // Retain both drawings while the outgoing page and sidebar leave together.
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
      outgoing.inert = incoming.inert = true;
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
      const sidebar = WorkTimeApp.ui.rightSidebarMotion;
      if (sidebar) {
        await switchAttendanceWithSidebar(sidebar, transition, poses, animate);
        return;
      }
      commitAttendanceTransition(transition);
      if (attendanceTransition !== transition || !animate) return;
      // Let the changed chrome and interaction state paint before starting the
      // clocks. The outgoing drawing stays opaque throughout this preparation.
      if (!previous && motion.afterCalendarPaint)
        await motion.afterCalendarPaint();
      if (attendanceTransition !== transition || document.hidden) return;
      startAttendanceExit();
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
      if (attendanceTransition === transition)
        stopAttendanceTransition(transition.committed);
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
    workspaceMode,
    reuseCalendarSurface = false,
    startSidebars,
    update,
    afterRender,
    onComplete,
    sidebarTransition = false,
    yearTitle,
    rightPage,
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
    const painted = new Map();
    if (workspaceRecovery) {
      for (const [element, effect] of workspaceRecovery) {
        const { opacity, transform } = window.getComputedStyle(element);
        painted.set(element, { opacity, transform });
        effect.cancel();
      }
      workspaceRecovery = null;
    }
    const destination =
      workspaceMode &&
      (rightPage === "agendaDayDetails"
        ? "agenda"
        : rightPage === "dayEditor"
          ? "calendar"
          : "analysis");
    if (pageTransition) {
      for (const element of pageTransition.surfaces ??
        pageTransition.elements.keys()) {
        const { opacity, transform } = window.getComputedStyle(element);
        painted.set(element, { opacity, transform });
      }
      stopPageTransition(false);
    }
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
      workspaceMode,
      reuseCalendarSurface,
      startSidebars,
      destination,
      sidebarTransition: sidebarTransition || model.yearMode,
    };
    pageTransition = transition;
    if (workspaceMode && !document.hidden)
      return animateWorkspacePage(transition, painted, rightPage);
    const play = (entering, startTime = document.timeline?.currentTime) => {
      if (entering)
        for (const animation of transition.animations) animation.cancel();
      const distance = -24 * transition.direction,
        offset = entering ? -distance : distance,
        shifted = {
          opacity: 0,
          transform: `translateY(${offset}px)`,
        },
        resting = { opacity: 1, transform: "none" };
      const content = $("panelContent"),
        elements = [content, $("calendarFoot"), $("yearLegend")];
      transition.animations = elements.map((element) => {
        if (!transition.elements.has(element))
          transition.elements.set(element, element.inert);
        element.inert = true;
        WorkTimeApp.ui.motion?.stop(element);
        const frames =
          element === content
            ? [shifted, resting]
            : [{ opacity: 0 }, { opacity: 1 }];
        const animate = entering
          ? animationCompat.animate
          : (animationCompat.animateHeld ?? animationCompat.animate);
        if (!entering && painted.has(element)) frames[1] = painted.get(element);
        return animate(
          element,
          entering ? frames : frames.toReversed(),
          {
            duration: entering
              ? calendarMotion.analysisEnterDuration
              : calendarMotion.analysisLeaveDuration,
            easing: entering ? calendarMotion.easing : "ease-in",
            fill: "both",
          },
          startTime,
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
      const startTime = document.timeline?.currentTime;
      const leaving = play(false, startTime);
      let entering;
      const handoff = WorkTimeApp.ui.rightSidebarMotion?.run(
        rightPage,
        () => {
          if (pageTransition === transition) commitPageTransition(transition);
        },
        {
          ready: leaving,
          startTime,
          valid: () => pageTransition === transition,
          onEnter(_duration, enterTime) {
            if (pageTransition === transition) entering = play(true, enterTime);
          },
        },
      );
      if (handoff) {
        if (!(await handoff)) return;
      } else {
        await leaving;
        if (pageTransition === transition) commitPageTransition(transition);
      }
      if (pageTransition !== transition) return;
      await (entering ?? play(true));
    } finally {
      if (pageTransition === transition)
        stopPageTransition(transition.committed);
    }
  }
  async function animateWorkspacePage(transition, painted, rightPage) {
    const timing = calendarMotion.workspace;
    const { direction, workspaceMode } = transition;
    const toAnalysis = rightPage === "analysisSidebar";
    const month = $("monthPage"),
      analysis = $("analysisPage");
    const from =
      workspaceMode === "analysis"
        ? analysis
        : workspaceMode === "year"
          ? $("yearPage")
          : month;
    const to = toAnalysis ? analysis : month;
    const footer = $("calendarFoot");
    const rest = { opacity: 1, transform: "none" };
    const hidden = (sign) => ({
      opacity: 0,
      transform: `translateX(${sign * direction * timing.distance}px)`,
    });
    const outgoingFooter =
      workspaceMode === "year" ? [footer, $("yearLegend")] : [footer];
    transition.surfaces = [from, ...outgoingFooter];
    if ($("panelContent").contains?.(document.activeElement))
      WorkTimeApp.ui.workspaceViews.focusMenu();
    for (const node of [$("panelContent"), footer]) {
      transition.elements.set(node, node.inert);
      node.inert = true;
    }
    const startTime = document.timeline?.currentTime;
    const play = (node, frames, duration, easing, at) => {
      const effect = animationCompat.animateHeld(
        node,
        frames,
        { duration, easing, fill: "both" },
        at,
      );
      transition.animations.push(effect);
      return effect;
    };
    const valid = () => pageTransition === transition;
    try {
      const leaving = play(
        from,
        [painted.get(from) ?? rest, hidden(-1)],
        timing.leave,
        timing.exitEase,
        startTime,
      );
      const fading = outgoingFooter.map((node) =>
        play(
          node,
          [{ opacity: painted.get(node)?.opacity ?? 1 }, { opacity: 0 }],
          timing.leave,
          timing.exitEase,
          startTime,
        ),
      );
      let drawerReady;
      if (transition.startSidebars) {
        const handoff = new Promise((resolve) => {
          transition.arrive = resolve;
        });
        drawerReady = transition.startSidebars(startTime, handoff);
      }
      if (toAnalysis) actions.hideWorkspaceTools?.();
      let entering;
      // Sidebar rows finish their own exit before replacing the editor.
      const sidebar = WorkTimeApp.ui.rightSidebarMotion;
      const pending = [];
      transition.paintSidebar = () => {
        for (const paint of pending.splice(0)) paint();
      };
      // All routes swap only after the page and footer have faded out,
      // including routes that reuse monthPage for both views.
      const exits = [leaving, ...fading];
      const mainReady = Promise.all(
        exits.map((effect) => effect.finished),
      ).then(() => {
        if (!valid()) return;
        transition.surfaces = [to, footer];
        commitPageTransition(
          transition,
          sidebar ? (paint) => pending.push(paint) : undefined,
        );
        transition.arrive?.(true);
        if (!valid()) return;
        for (const effect of exits) effect.cancel();
        // Let both effects start on the next paint. Reusing the previous
        // frame's timestamp would count synchronous rendering as entry time.
        entering = Promise.all([
          play(to, [hidden(1), rest], timing.enter, timing.enterEase).finished,
          play(
            footer,
            [{ opacity: 0 }, { opacity: 1 }],
            timing.enter,
            timing.enterEase,
          ).finished,
        ]);
      });
      const handoff = sidebar?.run(rightPage, transition.paintSidebar, {
        startTime,
        ready: Promise.all([mainReady, drawerReady]),
        valid,
        refresh: true,
      });
      await Promise.all([mainReady, handoff]);
      await entering;
    } finally {
      if (valid()) {
        if (!transition.committed) actions.renderYearToolbar?.();
        stopPageTransition(transition.committed);
      }
    }
  }

  function interruptWorkspaceView(view) {
    analysisRequest++;
    pendingAnalysis = null;
    const task = pageTransition;
    if (!task?.surfaces || task.destination === view) return;
    // An immediate switch through analysis samples the visible page in
    // transitionPage. A calendar layout change may need to load first.
    if (task.committed && (model.analysisMode || view === "analysis")) return;
    const sampled = task.surfaces.map((element) => {
      const { opacity, transform } = window.getComputedStyle(element);
      return { opacity, transform };
    });
    stopPageTransition(false);
    actions.renderYearToolbar?.();
    WorkTimeApp.ui.rightSidebarMotion?.run(
      (task.committed ? task.destination : task.workspaceMode) === "agenda"
        ? "agendaDayDetails"
        : model.analysisMode
          ? "analysisSidebar"
          : "dayEditor",
      () => {},
      { refresh: true },
    );
    const timing = calendarMotion.workspace;
    const recovery = task.surfaces.map((element, i) =>
      animationCompat.animate(
        element,
        [sampled[i], { opacity: 1, transform: "none" }],
        { duration: timing.enter, easing: timing.enterEase, fill: "both" },
      ),
    );
    const tracked = new Map(
      task.surfaces.map((node, i) => [node, recovery[i]]),
    );
    workspaceRecovery = tracked;
    return Promise.all(recovery.map((effect) => effect.finished)).finally(
      () => {
        if (workspaceRecovery === tracked) workspaceRecovery = null;
      },
    );
  }
  let analysisRequest = 0,
    pendingAnalysis = null;
  async function transitionAnalysis(
    target,
    beforeRender = null,
    afterRender = null,
    {
      focusAttendance = false,
      rightPage,
      fromAgenda = false,
      startSidebars,
    } = {},
  ) {
    pendingYearStyle = null;
    pendingBatchStyle = null;
    const request = ++analysisRequest;
    pendingAnalysis = target;
    if (target) {
      try {
        await actions.prepareAnalysis();
      } catch (error) {
        if (request === analysisRequest && bound) {
          pendingAnalysis = null;
          window.alert(WorkTimeApp.i18n.message(error.message));
        }
        return;
      }
    }
    if (request !== analysisRequest || !bound) return;
    if (
      target === Boolean(model.analysisMode) &&
      !pageTransition &&
      !beforeRender &&
      !afterRender
    ) {
      pendingAnalysis = null;
      return;
    }
    try {
      return await transitionPage({
        direction:
          (target ? 1 : -1) *
          (fromAgenda || rightPage === "agendaDayDetails" ? -1 : 1),
        startSidebars,
        workspaceMode: model.yearMode
          ? "year"
          : fromAgenda
            ? "agenda"
            : target
              ? "calendar"
              : "analysis",
        rightPage: rightPage ?? (target ? "analysisSidebar" : "dayEditor"),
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
          actions.closeSettings?.({ animate: false });
        },
        afterRender,
      });
    } finally {
      if (request === analysisRequest) pendingAnalysis = null;
    }
  }
  function toggleAnalysis() {
    const target = !(pendingAnalysis ?? model.analysisMode);
    return transitionAnalysis(target, null, null, {
      focusAttendance: !target,
    });
  }
  function showAttendanceMonth() {
    if (model.yearMode) model.month = model.returnMonth;
    model.yearMode = false;
    model.analysisMode = false;
  }
  async function transitionYearView(target) {
    if (resettingBatch || model.batchMode || model.schedulePreview) return;
    if (pendingAnalysis !== null) {
      analysisRequest++;
      pendingAnalysis = null;
    }
    if (!target && pendingYearStyle && !model.yearMode) {
      pendingYearStyle = null;
      return;
    }
    if (target && !yearPrepared) {
      const request = (pendingYearStyle = {});
      try {
        await actions.prepareYearView();
        yearPrepared = true;
      } catch (error) {
        if (pendingYearStyle === request) {
          pendingYearStyle = null;
          window.alert(WorkTimeApp.i18n.message(error.message));
        }
        return;
      }
      if (pendingYearStyle !== request) return;
      pendingYearStyle = null;
      if (resettingBatch || model.batchMode || model.schedulePreview) return;
    }
    return transitionPage({
      direction: target ? 1 : -1,
      sidebarTransition: true,
      rightPage: target ? "yearAnalysisSidebar" : "dayEditor",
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

  function stopMonthTransition() {
    const transition = monthTransition;
    monthTransition = null;
    if (transition?.columns) {
      for (const viewport of transition.columns) viewport.remove();
      transition.element.classList.remove("calendar-month-covered");
      transition.element.inert = transition.inert;
      transition.host.classList.remove("calendar-navigation-columns");
    }
    // Release held frames after the snapshot DOM is detached.
    for (const animation of monthAnimations) animation.cancel();
    monthAnimations = [];
    if (!transition) return;
    if (transition.copy) transition.copy.remove();
    else if (transition.viewport) {
      transition.viewport.replaceWith(transition.element);
      if (transition.style === null)
        transition.element.removeAttribute("style");
      else transition.element.setAttribute("style", transition.style);
    }
    transition.onComplete?.();
  }

  function monthSnapshotNode(node, copies) {
    if (!node || copies.has(node)) return copies.get(node);
    const parent = node.parentElement;
    const parentCopy = monthSnapshotNode(parent, copies);
    const copy =
      parentCopy?.children[Array.prototype.indexOf.call(parent.children, node)];
    copies.set(node, copy);
    return copy;
  }

  // Keep sibling order (grid selectors and snapshot paths depend on it), but
  // leave display:none cells and overflow ribbons as empty shells. Use native
  // deep cloning everywhere except the branches leading to those shells.
  function calendarSnapshot(element, hidden) {
    if (!hidden.size) return element.cloneNode(true);
    const branches = new Set();
    for (const node of hidden) {
      for (
        let parent = node.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        if (branches.has(parent)) break;
        branches.add(parent);
        if (parent === element) break;
      }
    }
    function clone(node) {
      if (hidden.has(node)) return node.cloneNode(false);
      if (!branches.has(node)) return node.cloneNode(true);
      const copy = node.cloneNode(false);
      for (const child of node.childNodes || node.children)
        copy.append(clone(child));
      return copy;
    }
    return clone(element);
  }

  const monthHeadingSelectors = [".daynum", ".daykind", ".day-lunar"];
  function monthPageSnapshot(element, fromBottom, previous) {
    const bounds = element.getBoundingClientRect();
    const originals = [...element.querySelectorAll(":scope > .day")];
    const rects = originals.map((card) => card.getBoundingClientRect());
    const hidden = new Set(
      originals.filter(
        (_, index) => !rects[index].width || !rects[index].height,
      ),
    );
    const copy = calendarSnapshot(element, hidden);
    const copies = [...copy.querySelectorAll(":scope > .day")];
    // Freeze only running effects (digit strips, marker cycles, hover colors).
    // Static descendants retain their normal CSS and their month's own sizing.
    const animations = element.getAnimations?.({ subtree: true }) || [];
    if (animations.length) {
      // Resolve only animated paths through the clone. Most card descendants
      // do not need a computed style or a source-to-copy lookup.
      const nodes = new Map([[element, copy]]);
      for (const animation of animations) {
        const effect = animation.effect;
        if (!effect?.target || effect.pseudoElement) continue;
        const target = monthSnapshotNode(effect.target, nodes);
        if (!target) continue;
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
    const columns = Array.from({ length: 7 }, () => []);
    originals.forEach((card, index) => {
      if (hidden.has(card)) return;
      columns[index % 7].push({
        card,
        date: card.dataset.date || card.dataset.previewDate,
        copy: copies[index],
        rect: rects[index],
      });
    });
    // Only the visible boundary card of each weekday can be shared. Read its
    // live label positions before the renderer reuses the date's DOM.
    const boundary = columns.map((column) =>
      fromBottom ? column.at(-1) : column[0],
    );
    for (const [index, entry] of boundary.entries()) {
      if (!entry || (previous && previous.boundary[index]?.date !== entry.date))
        continue;
      entry.heading = monthHeadingSelectors.map((selector) =>
        entry.card.querySelector(selector)?.getBoundingClientRect(),
      );
    }
    return { bounds, copy, columns, boundary };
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
        top: rect.top - page.bounds.top + "px",
        left: rect.left - left + "px",
        width: rect.width + "px",
        height: rect.height + "px",
      });
      layer.append(copy);
    }
    return layer;
  }

  // Express the other label's bounds in this face's native coordinate system.
  // Both faces then interpolate between the same two rectangles inside the mover.
  function monthHeadingTransform(label, card, otherLabel, otherCard) {
    const x = card.width / otherCard.width;
    const y = card.height / otherCard.height;
    const dx =
      (otherLabel.left - otherCard.left) * x - (label.left - card.left);
    const dy = (otherLabel.top - otherCard.top) * y - (label.top - card.top);
    const width = otherLabel.width * x;
    const height = otherLabel.height * y;
    if (
      Math.max(
        Math.abs(dx),
        Math.abs(dy),
        Math.abs(width - label.width),
        Math.abs(height - label.height),
      ) < 0.01
    )
      return null;
    return `translate(${dx}px, ${dy}px) scale(${width / label.width}, ${height / label.height})`;
  }

  function monthSharedCard(viewport, before, after, pair, left, top, timing) {
    const mover = document.createElement("div");
    mover.className = "calendar-month-shared";
    const oldRect = pair.old.rect;
    const newRect = pair.next.rect;
    Object.assign(mover.style, {
      left: newRect.left - left + "px",
      top: newRect.top - top + "px",
      width: newRect.width + "px",
      height: newRect.height + "px",
    });
    const start = {
      transform: `translate(${oldRect.left - newRect.left}px, ${oldRect.top - newRect.top}px)`,
    };
    const finish = { transform: "translate(0px, 0px)" };
    const oldFace = before.copy.cloneNode(false);
    const newFace = after.copy.cloneNode(false);
    if (oldRect.width !== newRect.width || oldRect.height !== newRect.height) {
      // Lay out each snapshot at its native size once. Map the old face into
      // the destination box; the mover's initial scale reverses that mapping.
      oldFace.style.width = oldRect.width + "px";
      oldFace.style.height = oldRect.height + "px";
      oldFace.style.transform = `scale(${newRect.width / oldRect.width}, ${newRect.height / oldRect.height})`;
      start.transform += ` scale(${oldRect.width / newRect.width}, ${oldRect.height / newRect.height})`;
      finish.transform += " scale(1, 1)";
    }
    oldFace.classList.add("calendar-month-shared-face");
    newFace.classList.add("calendar-month-shared-face");
    oldFace.style.opacity = "0";
    newFace.style.opacity = "1";
    oldFace.append(pair.old.copy);
    newFace.append(pair.next.copy);
    mover.append(oldFace, newFace);
    viewport.append(mover);
    const plans = [
      {
        element: mover,
        frames: [start, finish],
        options: timing,
      },
      {
        element: oldFace,
        frames: [{ opacity: 1 }, { opacity: 0 }],
        options: timing,
      },
      {
        element: newFace,
        frames: [{ opacity: 0 }, { opacity: 1 }],
        options: timing,
      },
    ];
    for (const [index, selector] of monthHeadingSelectors.entries()) {
      const old = pair.old.heading[index];
      const next = pair.next.heading[index];
      if (!old?.width || !old.height || !next?.width || !next.height) continue;
      const outgoing = monthHeadingTransform(old, oldRect, next, newRect);
      const incoming = monthHeadingTransform(next, newRect, old, oldRect);
      if (!outgoing && !incoming) continue;
      const rest = "translate(0px, 0px) scale(1, 1)";
      plans.push(
        {
          element: pair.old.copy.querySelector(selector),
          frames: [{ transform: rest }, { transform: outgoing || rest }],
          options: timing,
        },
        {
          element: pair.next.copy.querySelector(selector),
          frames: [{ transform: incoming || rest }, { transform: rest }],
          options: timing,
        },
      );
    }
    return plans;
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
    const before = monthPageSnapshot(element, direction > 0);
    const host = element.parentElement;
    host.classList.add("calendar-navigation-columns");
    element.dataset.calendarTravel = "month";
    let after;
    try {
      update();
      WorkTimeApp.ui.motion.stopWithin(element);
      after = monthPageSnapshot(element, direction < 0, before);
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
    const hostTop = parent.top + host.clientTop;
    const hostLeft = parent.left + host.clientLeft;
    const top = after.bounds.top;
    const bottom = after.bounds.bottom;
    // The two page edges stay adjacent even when mobile months have different
    // total heights. The extra pixel clears fractional painted border edges.
    const distance =
      direction > 0
        ? before.bounds.bottom - after.bounds.top + 1
        : -(after.bounds.bottom - before.bounds.top + 1);
    const columnDelays = [...calendarMotion.monthColumnDelays];
    for (let index = columnDelays.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [columnDelays[index], columnDelays[other]] = [
        columnDelays[other],
        columnDelays[index],
      ];
    }
    const columns = [],
      plans = [];
    for (let column = 0; column < 7; column++) {
      const oldCards = before.columns[column];
      const newCards = after.columns[column];
      const old = before.boundary[column];
      const next = after.boundary[column];
      const shared =
        old?.date && old.date === next?.date ? { old, next } : null;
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
        top: top - hostTop + "px",
        left: left - hostLeft + "px",
        width: right - left + "px",
        height: bottom - top + "px",
      });
      const outgoing = monthColumnLayer(
        before,
        oldCards.filter((entry) => entry !== shared?.old),
        left,
        top,
        right - left,
      );
      const incoming = monthColumnLayer(
        after,
        newCards.filter((entry) => entry !== shared?.next),
        left,
        top,
        right - left,
      );
      let exit = -distance;
      let enter = distance;
      if (shared) {
        // Keep each set of exclusive rows attached to its edge of the shared
        // card as its measured height changes between months.
        const topShift = shared.next.rect.top - shared.old.rect.top;
        const bottomShift = shared.next.rect.bottom - shared.old.rect.bottom;
        exit = direction > 0 ? topShift : bottomShift;
        enter = direction > 0 ? -bottomShift : -topShift;
      }
      outgoing.style.transform = `translateY(${exit}px)`;
      if (shared) outgoing.style.opacity = "0";
      incoming.style.transform = "translateY(0px)";
      viewport.append(outgoing, incoming);
      columns.push(viewport);
      const delay = columnDelays[column];
      const timing = {
        // Keep the stagger at departure while all columns land together.
        duration: calendarMotion.monthNavigationDuration - delay,
        easing: calendarMotion.monthNavigationEasing,
        delay,
        fill: "both",
      };
      const fadeBoundary = 0.75;
      plans.push({
        element: outgoing,
        frames: shared
          ? [
              { transform: "translateY(0px)", opacity: 1 },
              { offset: fadeBoundary, opacity: 1 },
              { transform: `translateY(${exit}px)`, opacity: 0 },
            ]
          : [
              { transform: "translateY(0px)" },
              { transform: `translateY(${exit}px)` },
            ],
        options: timing,
      });
      plans.push({
        element: incoming,
        frames: [
          { transform: `translateY(${enter}px)`, opacity: 0 },
          // The trailing row enters through the crop late in the scroll.
          // Finish fading the new rows during travel so the crop is their
          // only reveal toward the end.
          { offset: fadeBoundary, opacity: 1 },
          { transform: "translateY(0px)", opacity: 1 },
        ],
        options: timing,
      });
      if (shared)
        plans.push(
          ...monthSharedCard(
            viewport,
            before,
            after,
            shared,
            left,
            top,
            timing,
          ),
        );
    }
    // Insert the detached columns together after measuring the host and cards.
    host.append(...columns);
    element.classList.add("calendar-month-covered");
    const transition = {
      host,
      columns,
      element,
      inert: element.inert,
      onComplete,
    };
    element.inert = true;
    monthTransition = transition;
    monthAnimations = WorkTimeApp.ui.motion.animateCalendar(plans, {
      hold: true,
    });
    Promise.all(monthAnimations.map((animation) => animation.finished)).then(
      () => {
        if (monthTransition !== transition) return;
        for (const viewport of columns) viewport.style.opacity = "0";
        element.classList.remove("calendar-month-covered");
        element.inert = transition.inert;
        if (document.hidden) return stopMonthTransition();
        WorkTimeApp.ui.motion.afterCalendarPaint().then(() => {
          if (monthTransition === transition) stopMonthTransition();
        });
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
      else if (element.classList.contains("agenda-week-view"))
        for (const card of element.querySelectorAll(daySelector)) {
          const rect = card.getBoundingClientRect();
          if (rect.height)
            previousDays.set(card.dataset.date || card.dataset.previewDate, {
              top: rect.top - previousBounds.top,
              bottom: rect.bottom - previousBounds.top,
            });
        }
      const hidden = new Set();
      if (!attendance) {
        if (element.classList.contains("agenda-week-view"))
          for (const card of element.querySelectorAll(":scope > .day"))
            if (card.dataset.agendaWeek === undefined) hidden.add(card);
        for (const chip of element.querySelectorAll(
          ".agenda-week-lane .agenda-chip[hidden]",
        ))
          hidden.add(chip);
      }
      copy = calendarSnapshot(element, hidden);
      if (element.scrollTop || element.scrollLeft)
        scrolls.push([copy, element.scrollTop, element.scrollLeft]);
      if (!attendance) {
        const selector =
          ".agenda-card-items, .agenda-week-lane, .timetable-scroll";
        const nodes = new Map([[element, copy]]);
        for (const source of element.querySelectorAll(selector)) {
          const { scrollTop, scrollLeft } = source;
          if (!scrollTop && !scrollLeft) continue;
          const target = monthSnapshotNode(source, nodes);
          if (target) scrolls.push([target, scrollTop, scrollLeft]);
        }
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
    if (enabled)
      element.dataset.calendarTravel = horizontal ? "horizontal" : "vertical";
    try {
      update();
    } finally {
      if (enabled) delete element.dataset.calendarTravel;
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
      const week = element.classList.contains("agenda-week-view");
      const nextDates = new Set();
      const sharedOffsets = [];
      if (week) {
        for (const card of element.querySelectorAll(daySelector)) {
          const rect = card.getBoundingClientRect();
          if (!rect.height) continue;
          const date = card.dataset.date || card.dataset.previewDate;
          nextDates.add(date);
          const previous = previousDays.get(date);
          if (previous)
            sharedOffsets.push(previous.top - (rect.top - bounds.top));
        }
      }
      const sharedOffset = sharedOffsets[0];
      const partial =
        week &&
        previousDays.size === nextDates.size &&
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
        const leaving = [...previousDays]
          .filter(([date]) => !nextDates.has(date))
          .map(([, rect]) => rect);
        copy.style.clipPath =
          direction > 0
            ? `inset(0 0 ${previousBounds.height - offset}px 0)`
            : `inset(${Math.min(...leaving.map((rect) => rect.top))}px 0 0 0)`;
      }
      const pageTravel =
        !week ||
        (!partial &&
          (nextDates.size > 7 ||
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
    if (model.batchMode || model.schedulePreview) return;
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
      model.selected = selectToday ? model.today : v + "-01";
      model.calendarSelected = selectToday ? model.selected : null;
      model.batchDays.clear();
      model.batchAnchor = null;
      if (!$("settingsPane").hidden) actions.refreshSettings(false);
      actions.render();
    });
  }
  const batchText = (key, values = {}) =>
    WorkTimeApp.i18n.t("batch." + key, values);
  const averageBatchMode = () => model.batchInput?.mode === "overtime";
  function clearBatchTimeInputs() {
    WorkTimeApp.ui.workspaceViews.setTimeValue($("batchStart"), "");
    WorkTimeApp.ui.workspaceViews.setTimeValue($("batchEnd"), "");
  }
  function prepareBatchEditor() {
    model.batchInput = { mode: "direct" };
    model.batchCutoff = null;
    model.batchDraft = null;
    model.batchPreview = null;
    clearBatchTimeInputs();
    WorkTimeApp.ui.workspaceViews.setTimeValue($("batchFillStart"), "");
    WorkTimeApp.ui.workspaceViews.setNumericValue($("batchCalcOvertime"), null);
    $("batchNext").checked = false;
    $("batchError").textContent = "";
    updateBatchMode();
    actions.renderBatchTimeTemplates();
    refreshBatchPreview();
  }
  function updateBatchMode() {
    const overtime = averageBatchMode();
    $("batchForm").dataset.inputMode = model.batchInput.mode;
    WorkTimeApp.ui.workspaceViews.batchInputMode.value = model.batchInput.mode;
    $("batchDirectFields").hidden = overtime;
    $("batchDirectTemplates").hidden = overtime;
    $("batchOvertimeFields").hidden = !overtime;
    $("batchResetTime").disabled =
      !$("batchStart").value && !$("batchEnd").value;
    updateBatchNextToggle();
  }
  function switchBatchMode(mode) {
    if (!model.batchMode || model.batchSaving) return;
    const revision = WorkTimeApp.ui.workspaceViews.batchInputMode.revision;
    stopBatchSweep();
    return changeSidebar("batch:" + mode, () => {
      if (
        !model.batchMode ||
        model.batchSaving ||
        model.batchInput.mode === mode ||
        revision !== WorkTimeApp.ui.workspaceViews.batchInputMode.revision
      )
        return;
      model.batchInput.mode = mode;
      model.batchCutoff = model.batchAnchor = null;
      model.batchDays.clear();
      $("batchError").textContent = "";
      actions.renderBatchTimeTemplates();
      refreshBatchPreview();
    });
  }
  function refreshBatchPreview() {
    if (!model.batchMode || model.batchSaving) return;
    updateBatchMode();
    const batch = WorkTimeApp.domain.batch;
    const state = model.state;
    const overtime = averageBatchMode();
    if (overtime)
      model.batchCutoff = batch.resolveAverageCutoff(
        state,
        model.month,
        model.today,
        model.batchCutoff,
      );
    const cutoff = model.batchCutoff;
    const dates = overtime
      ? batch.averageBatchDays(state, model.month, cutoff)
      : [...model.batchDays].filter(canSelectBatchDate);
    let operations = [];
    let candidate = state;
    let issue = "";
    if (overtime) {
      model.batchDays = new Set(dates);
      const fillStart = $("batchFillStart").value;
      const input = $("batchCalcOvertime");
      const hours = Number(input.value);
      if (!state.settings.configured)
        issue = WorkTimeApp.i18n.t("copy.99d09d1bd5");
      else if (!dates.length || (!fillStart && !input.value.trim()))
        issue = batchText("chooseCutoff");
      else if (C.timeMin(fillStart) === null) issue = batchText("needStart");
      else if (
        !input.value.trim() ||
        !input.validity.valid ||
        !Number.isFinite(hours) ||
        Math.abs(hours) > 24
      )
        issue = batchText("needAverage");
      else {
        const planned = batch.planAverageBatch(
          state,
          model.month,
          cutoff,
          dates,
          hours,
          fillStart,
        );
        if (planned) {
          const preview = batch.applyBatchOperations(state, planned);
          const expectedAverage = C.cumulativeAverageOvertime(
            preview,
            model.month + "-01",
            cutoff,
          )[cutoff]?.averageMinutes;
          if (Number.isFinite(expectedAverage)) {
            operations = planned;
            candidate = preview;
          }
        }
        if (!operations.length) issue = batchText("averageUnreachable");
      }
    } else {
      $("batchSchedule").textContent = WorkTimeApp.ui.scheduleDescription(
        C.scheduleForDate(state, model.selected),
      );
      const record = {
        start: $("batchStart").value,
        end: $("batchEnd").value,
        nextDay: $("batchNext").checked,
        effectiveMinutes: null,
      };
      if (C.timeMin(record.start) === null) issue = batchText("needStart");
      else if (C.timeMin(record.end) === null) issue = batchText("needEnd");
      else if (!C.complete(record)) issue = batchText("invalidRange");
      if (!issue && dates.length) {
        operations = [{ reset: "none", month: model.month, dates, record }];
        candidate = batch.applyBatchChanges(state, operations[0]);
      }
    }
    model.batchDraft = {
      dates,
      operations,
      issue,
      canSubmit: operations.length > 0,
    };
    model.batchPreview = {
      base: state,
      state: candidate,
    };
    $("batchPreviewStatus").textContent =
      !overtime && !dates.length ? batchText("chooseDates") : issue;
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
  async function submitBatch(continueEditing) {
    if (
      !model.batchMode ||
      model.batchSaving ||
      (continueEditing && averageBatchMode())
    )
      return;
    refreshBatchPreview();
    const { canSubmit, operations, dates } = model.batchDraft;
    if (!canSubmit) return;
    stopBatchSweep();
    model.batchSaving = resettingBatch = true;
    // Queued segmented clicks belong to the draft being submitted.
    WorkTimeApp.ui.workspaceViews.batchInputMode.revision++;
    const form = $("batchForm");
    form.setAttribute("aria-busy", "true");
    form.inert = true;
    $("batchError").textContent = "";
    actions.renderCalendar();
    let saved = false;
    try {
      const result = await application.confirmBatch(operations);
      if (!result.persisted) throw result.error || Error("Save failed");
      saved = true;
    } catch (error) {
      $("batchError").textContent = batchText("saveFailed");
      actions.saveFeedback(false, undefined, error);
    } finally {
      model.batchSaving = resettingBatch = false;
      form.removeAttribute("aria-busy");
      form.inert = false;
    }
    if (!saved) {
      refreshBatchPreview();
      $(continueEditing ? "batchSubmitContinue" : "batchSave").focus({
        preventScroll: true,
      });
      return;
    }
    if (continueEditing) {
      model.batchDays.clear();
      model.batchAnchor = null;
      prepareBatchEditor();
      $("batchStart").focus({ preventScroll: true });
    } else {
      await changeBatchSidebar(true, () => {
        actions.leaveBatch();
        actions.render();
        WorkTimeApp.ui.workspaceViews.focusMenu();
      });
    }
    actions.saveFeedback(
      true,
      WorkTimeApp.i18n.t("copy.f54a93c893") +
        dates.length +
        WorkTimeApp.i18n.t("copy.a68e14c5a6"),
    );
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
    const refreshBatchInput = () => {
      $("batchError").textContent = "";
      refreshBatchPreview();
    };
    for (const id of ["batchStart", "batchEnd", "batchFillStart"])
      for (const type of ["input", "change"])
        events.listen($(id), type, refreshBatchInput);
    for (const type of ["input", "change"])
      events.listen($("batchCalcOvertime"), type, () => {
        // Let the field finish validating the draft before flushing the calendar.
        queueMicrotask(() => {
          if (bound) refreshBatchInput();
        });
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
          event.ctrlKey ||
          event.metaKey ||
          input.disabled ||
          input.readOnly ||
          !event.deltaY
        )
          return;
        event.preventDefault();
        WorkTimeApp.ui.workspaceViews.stepNumericValue(
          input,
          event.deltaY < 0 ? 1 : -1,
        );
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
        averageBatchMode() ||
        model.batchSaving ||
        resettingBatch
      )
        return;
      const card = event.target.closest(".day[data-date]");
      const date = card?.dataset.date;
      if (!canSelectBatchDate(date)) return;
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
        averageBatchMode() ||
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
    if (WorkTimeApp.ui.calendarKeys) {
      for (const id of ["calendar", "yearCalendar"])
        events.listen($(id), "keydown", WorkTimeApp.ui.calendarKeys.move);
    }
    events.handler($("calendar"), "onclick", async (e) => {
      if (resettingBatch || e.currentTarget?.inert) return;
      const applicationButton = e.target.closest("[data-overtime-application]");
      if (applicationButton) {
        const date = applicationButton.dataset.overtimeApplication;
        const valid = () => {
          const day = model.state.days[date];
          return (
            WorkTimeApp.services.preferences.page.state
              .overtimeApplicationEnabled !== false &&
            !model.batchMode &&
            !model.yearMode &&
            !model.analysisMode &&
            date >= model.today &&
            !!day?.plannedOvertime &&
            !C.calendarInfo(date, day).work
          );
        };
        if (!valid()) return;
        e.preventDefault();
        actions.requestSettingsExit(async () => {
          let calendarUpdated = false;
          const opened = await WorkTimeApp.ui.overtimeApplication.open(
            {
              date,
              defaults: C.overtimeApplicationDefaults(model.state, date),
              duration: (date, start, end, nextDay) =>
                C.duration(
                  { start, end, nextDay },
                  C.scheduleForDate(model.state, date),
                ),
            },
            {
              selectCalendar() {
                calendarUpdated = true;
                model.selected = model.calendarSelected = date;
                actions.renderCalendar(false, {
                  surfaceOnly: true,
                  retainMonthSelection: true,
                });
              },
              renderEditor: () => actions.renderEditor(),
              valid,
            },
          );
          if (opened === false && calendarUpdated && model.selected === date)
            actions.renderEditor();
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
        if (averageBatchMode()) {
          if (
            k === model.batchCutoff ||
            !WorkTimeApp.domain.batch.canSelectAverageCutoff(
              model.state,
              model.month,
              k,
            )
          )
            return;
          model.batchCutoff = k;
          $("batchError").textContent = "";
          refreshBatchPreview();
          return;
        }
        if (!canSelectBatchDate(k)) return;
        if (e.shiftKey && model.batchAnchor) {
          const [first, last] = [model.batchAnchor, k].sort();
          for (const card of $("calendar").querySelectorAll(
            ".day[data-date]",
          )) {
            const date = card.dataset.date;
            if (date >= first && date <= last && canSelectBatchDate(date))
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
        if (!$("settingsPane").hidden) actions.refreshSettings(false);
        actions.renderCalendar(false, {
          surfaceOnly: true,
          retainMonthSelection: true,
        });
        actions.renderEditor();
      }
    });
    events.handler($("monthTitle"), "onclick", () => {
      const target = !(
        pendingYearStyle ||
        (attendanceRequest?.targetYearMode ??
          attendanceTransition?.targetYearMode ??
          model.yearMode)
      );
      return transitionYearView(target);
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
      if (model.batchMode || model.schedulePreview) return;
      if (model.yearMode) {
        model.today = clock.today();
        const month = model.today.slice(0, 7);
        startYearNavigation(Number(month.slice(0, 4)), month);
        return;
      }
      model.today = clock.today();
      navigateMonth(model.today.slice(0, 7), true);
      if (!model.analysisMode) highlightToday();
    });
    events.handler($("analysisToggle"), "onclick", toggleAnalysis);
    events.handler($("batchToggle"), "onclick", async () => {
      const cancelledOpening = Boolean(pendingBatchStyle);
      stopBatchSweep();
      stopPageTransition();
      if (cancelledOpening || resettingBatch || model.analysisMode) return;
      WorkTimeApp.ui.secondaryControllers?.cancelSettings();
      if (pendingAnalysis !== null) {
        analysisRequest++;
        pendingAnalysis = null;
      }
      stopTodayAttention();
      const target = WorkTimeApp.ui.rightSidebarMotion?.target;
      const leaving =
        target === "batchBar" || (target !== "dayEditor" && model.batchMode);
      if (!leaving && !batchStyled) {
        const request = (pendingBatchStyle = {});
        try {
          await WorkTimeApp.services.assets.style("assets/css/batch-view.css");
          batchStyled = true;
        } catch (error) {
          if (pendingBatchStyle === request) {
            pendingBatchStyle = null;
            window.alert(WorkTimeApp.i18n.message(error.message));
          }
          return;
        }
        if (pendingBatchStyle !== request) return;
        pendingBatchStyle = null;
      }
      return changeBatchSidebar(leaving, () => {
        if (resettingBatch || model.analysisMode) return;
        if (!$("settingsPane").hidden)
          actions.closeSettings({ animate: false });
        if (leaving) {
          actions.leaveBatch();
          return;
        }
        if (model.batchMode) return;
        model.batchMode = true;
        WorkTimeApp.ui.workspaceViews.batchInputMode.revision++;
        model.batchDays.clear();
        model.batchAnchor = null;
        prepareBatchEditor();
      });
    });
    events.listen($("batchForm"), "worktime:batch-mode-change", (event) => {
      const { detail } = event;
      if (detail === "direct" || detail === "overtime")
        event.transition = switchBatchMode(detail);
    });
    events.handler($("batchSubmitContinue"), "onclick", () =>
      submitBatch(true),
    );
    events.handler($("batchResetTime"), "onclick", () => {
      if (!model.batchMode || model.batchSaving || averageBatchMode()) return;
      clearBatchTimeInputs();
      $("batchError").textContent = "";
      refreshBatchPreview();
    });
    events.handler($("batchNextToggle"), "onclick", () => {
      updateBatchNextToggle();
      if ($("batchNextToggle").disabled) return;
      $("batchNext").checked = !$("batchNext").checked;
      updateBatchNextToggle();
      actions.renderBatchTimeTemplates();
      refreshBatchPreview();
    });
    events.handler($("batchForm"), "onsubmit", (e) => {
      e.preventDefault();
      return submitBatch(false);
    });
  }

  function dispose() {
    stopBatchSweep();
    for (const effect of workspaceRecovery?.values() ?? []) effect.cancel();
    workspaceRecovery = null;
    analysisRequest++;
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
    cancelPendingBatch() {
      pendingBatchStyle = null;
    },
    updateBatchNextToggle,
    refreshBatchPreview,
    transitionAnalysis,
    interruptWorkspaceView,
    transitionYearView,
    showAttendanceMonth,
    transitionPage,
    animateCalendarNavigation: animateMonth,
    retainCalendarSelection,
    highlightToday,
    finishCalendarNavigation({ settle = true } = {}) {
      cancelYearNavigation();
      analysisRequest++;
      pendingAnalysis = null;
      stopPageTransition(settle);
      stopMonthTransition();
      stopTodayAttention();
    },
    hasDraft,
  };
};
