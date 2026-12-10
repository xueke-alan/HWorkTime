"use strict";

WorkTimeApp.ui.createAgendaMonthMode = function ({
  model,
  actions,
  calendar,
  document,
  window,
  summaryPage,
  toolbarControls,
  canAnimate,
  canLeaveForm,
  isActive,
  isBusy,
  isDisposed,
  isMonthModeSwitch,
  loadAgendaStyle,
  discardForm,
  drawer,
  syncEditor,
  renderContextToolbar,
  finishContextToolbar,
  stopIncoming,
  stopOutgoing,
  paintCalendar,
}) {
  const { isDevelopmentEnabled } = WorkTimeApp;
  let current = null;
  let wanted = null;
  let task = null;
  function releaseMonthLock(transition) {
    if (transition.unlock) {
      transition.unlock();
      transition.unlock = null;
    }
  }
  function settle(cancel) {
    const transition = current;
    if (!transition) return;
    transition.instant = true;
    for (const effect of transition.cardEffects ?? []) effect.cancel();
    for (const card of transition.outgoingCards ?? []) stopOutgoing(card);
    delete calendar.dataset.agendaContentPending;
    transition.cancelled ||= cancel && !transition.committed;
    if (transition.cancelled) transition.arrive(false);
    transition.finishContent?.(
      !isDisposed() && isActive() && isDevelopmentEnabled(),
    );
    releaseMonthLock(transition);
    if (!transition.target) drawer.finishExit();
    transition.sidebar?.finish();
    actions.finishSidebarNavigation();
    if (transition.toolbar) {
      const key = model.analysisMode
        ? "analysis"
        : model.yearMode
          ? "year"
          : isActive()
            ? "agenda"
            : "attendance";
      finishContextToolbar(toolbarControls[key]);
    }
    stopIncoming();
    transition.stopWaiting();
  }
  async function switchMode(target) {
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
    const transition = (current = {
      target,
      sidebar,
      arrive,
      arriveContent,
      contentHandoff,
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
      current === transition &&
      !isDisposed() &&
      !transition.cancelled &&
      (transition.committed ||
        (!isBusy() &&
          (!target || isDevelopmentEnabled()) &&
          model.month === month &&
          isMonthModeSwitch(target ? "agenda" : "calendar")));
    stopIncoming();
    transition.valid = valid;
    transition.releaseLock = () => releaseMonthLock(transition);
    const commitCalendar = () => {
      transition.committed = true;
      paintCalendar(transition, month);
      transition.arrive(true);
      if (!transition.staging) transition.arriveContent(true);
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
      syncEditor();
      drawer.refresh();
    };
    const startExit = () => {
      if (!valid() || transition.instant) return;
      const finished = drawer.animateExit(startTime);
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
            refresh: true,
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
      if (transition.sidebarPending && !isDisposed()) {
        transition.sidebarPending = false;
        if (!target) actions.renderEditor();
        syncEditor();
        drawer.refresh();
      }
      await Promise.race([
        interrupted,
        Promise.allSettled([
          transition.left,
          transition.toolbar,
          transition.enter,
        ]),
      ]);
      if (current === transition) current = null;
    }
  }
  async function drain() {
    try {
      while (!isDisposed() && wanted) {
        const request = wanted;
        const { target } = request;
        try {
          if (target && !isActive()) {
            const interrupted = new Promise((resolve) => {
              request.interrupt = resolve;
            });
            await Promise.race([loadAgendaStyle(), interrupted]);
          }
        } catch (error) {
          if (wanted === request) {
            wanted = null;
            if (!isDisposed() && isDevelopmentEnabled())
              window.alert(error.message);
          }
          continue;
        }
        if (request !== wanted) continue;
        wanted = null;
        if (
          !isDisposed() &&
          target !== isActive() &&
          !isBusy() &&
          (!target || isDevelopmentEnabled()) &&
          isMonthModeSwitch(target ? "agenda" : "calendar") &&
          (!isActive() || canLeaveForm())
        )
          await switchMode(target);
      }
    } finally {
      task = null;
    }
  }
  function request(target) {
    if (wanted?.target !== target) {
      wanted?.interrupt?.();
      wanted = { target };
    }
    if (current && current.target !== target) settle(!current.committed);
    return (task ??= Promise.resolve().then(drain));
  }
  function finish(cancel) {
    if (cancel) {
      wanted?.interrupt?.();
      wanted = null;
    }
    settle(cancel);
  }
  return {
    get transition() {
      return current;
    },
    get target() {
      return wanted?.target ?? current?.target;
    },
    get task() {
      return task;
    },
    request,
    finish,
  };
};
