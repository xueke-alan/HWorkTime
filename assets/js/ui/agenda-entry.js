"use strict";
// Restore the selected view and prepare optional agenda resources after paint.
WorkTimeApp.ui.createAgendaEntry = function (options) {
  const { model, document, window, element: $, actions } = options;
  const { isDevelopmentEnabled } = WorkTimeApp;
  const scope = new AbortController();
  const triggerHost = document.createElement("span");
  triggerHost.className = "hw-btn-mount";
  $("analysisToggle").after(triggerHost);
  const trigger = WorkTimeApp.ui.native.createButton(
    triggerHost,
    {
      id: "agendaMode",
      hidden: !isDevelopmentEnabled(),
      "aria-pressed": "false",
    },
    scope.signal,
  );
  const yearViewToggle = document.createElement("div");
  yearViewToggle.id = "yearViewToggle";
  yearViewToggle.setAttribute("data-workspace-function", "year");
  yearViewToggle.hidden = true;
  $("batchToggle").closest("[data-workspace-function]").after(yearViewToggle);
  let yearControlDisabled = false;
  let yearDisplayMounted = false;
  let yearDisplayValue = model.yearViewMode;
  const toolbarSlot = $("batchToggle").closest(".agenda-toolbar-slot");
  const toolbarRegion = toolbarSlot.closest(".workspace-context-actions");
  const toolbarDivider = toolbarRegion.querySelector(
    ".workspace-action-divider",
  );
  const toolbarStyles = new WeakMap();
  let toolbarShown = null,
    toolbarWanted = null,
    toolbarHandoff = null,
    toolbarTask = null,
    toolbarAnimation = null,
    toolbarDividerAnimation = null,
    toolbarSequence = 0,
    toolbarStarted = false;
  function restoreToolbarStyle(control) {
    const previous = toolbarStyles.get(control);
    if (!previous) return;
    for (const property of ["opacity", "transform", "transition"]) {
      if (previous[property])
        control.style.setProperty(property, previous[property]);
      else control.style.removeProperty(property);
    }
    toolbarStyles.delete(control);
  }
  function prepareToolbarStyle(control) {
    if (!toolbarStyles.has(control))
      toolbarStyles.set(control, {
        opacity: control.style.opacity,
        transform: control.style.transform,
        transition: control.style.transition,
      });
    control.style.transition = "none";
    control.style.opacity = "0";
    control.style.transform = "translateX(12px)";
    control.inert = true;
  }
  function animateToolbarDivider(entering, duration, easing) {
    prepareToolbarStyle(toolbarDivider);
    toolbarDivider.style.opacity = entering ? "1" : "0";
    toolbarDivider.style.transform = entering ? "scaleY(1)" : "scaleY(0)";
    toolbarDividerAnimation = WorkTimeApp.ui.animationCompat.animate(
      toolbarDivider,
      [
        {
          opacity: entering ? 0 : 1,
          transform: entering ? "scaleY(0)" : "scaleY(1)",
        },
        {
          opacity: entering ? 1 : 0,
          transform: toolbarDivider.style.transform,
        },
      ],
      { duration, easing, fill: "both" },
    );
    return toolbarDividerAnimation.finished;
  }
  function paintToolbarControl(control, entering = false) {
    for (const child of toolbarSlot.children)
      if (child !== control && child.contains(document.activeElement)) {
        WorkTimeApp.ui.workspaceViews.focusMenu();
        break;
      }
    if (control && entering) prepareToolbarStyle(control);
    // One parent value gates the complete subtree. A React refresh of a button
    // cannot expose an inactive icon by resetting its own hidden/style props.
    toolbarSlot.dataset.activeFunction =
      control?.getAttribute("data-workspace-function") || "none";
    for (const child of toolbarSlot.children) {
      const inactive = child !== control;
      if (child.hidden !== inactive) child.hidden = inactive;
      if (child.inert !== (inactive || entering))
        child.inert = inactive || entering;
      if (child.getAttribute("aria-hidden") !== String(inactive))
        child.setAttribute("aria-hidden", String(inactive));
      if (inactive || !entering) restoreToolbarStyle(child);
    }
    if (toolbarRegion.hidden !== !control) toolbarRegion.hidden = !control;
    restoreToolbarStyle(toolbarDivider);
  }
  function finishContextToolbar(control) {
    toolbarSequence++;
    toolbarAnimation?.cancel();
    toolbarDividerAnimation?.cancel();
    toolbarAnimation = toolbarDividerAnimation = null;
    toolbarTask = toolbarHandoff = null;
    delete toolbarSlot.dataset.transitioning;
    toolbarWanted = toolbarShown =
      control?.closest("[data-workspace-function]") || null;
    paintToolbarControl(toolbarShown);
  }
  function renderContextToolbar(control, handoff) {
    if (scope.signal.aborted) return Promise.resolve();
    control = control?.closest("[data-workspace-function]") || null;
    const mode =
      control !== yearViewToggle &&
      toolbarShown !== yearViewToggle &&
      WorkTimeApp.ui.motion.calendar.workspace;
    let departure;
    if (mode && toolbarTask && control !== toolbarWanted) {
      if (toolbarShown) {
        const { opacity, transform } = window.getComputedStyle(toolbarShown);
        departure = { opacity, transform };
      }
      finishContextToolbar(toolbarShown);
    }
    if (control !== toolbarWanted || handoff) toolbarHandoff = handoff;
    toolbarWanted = control;
    if (!toolbarStarted) {
      toolbarStarted = true;
      toolbarShown = control;
      paintToolbarControl(control);
      return Promise.resolve();
    }
    if (toolbarTask) return toolbarTask;
    if (toolbarShown === control) {
      paintToolbarControl(control);
      if (departure && control && !document.hidden) {
        toolbarAnimation = WorkTimeApp.ui.animationCompat.animate(
          control,
          [departure, { opacity: 1, transform: "none" }],
          { duration: mode.enter, easing: mode.enterEase, fill: "both" },
        );
        return toolbarAnimation.finished;
      }
      return Promise.resolve();
    }
    if (document.hidden) {
      toolbarShown = control;
      paintToolbarControl(control);
      return Promise.resolve();
    }
    const sequence = toolbarSequence;
    const valid = () => sequence === toolbarSequence && !scope.signal.aborted;
    const work = (async () => {
      toolbarSlot.dataset.transitioning = "true";
      const timing = WorkTimeApp.ui.motion.calendar;
      while (valid() && toolbarShown !== toolbarWanted) {
        const outgoing = toolbarShown,
          incoming = toolbarWanted,
          arrival = toolbarHandoff;
        const animated = !document.hidden;
        if (outgoing) {
          if (outgoing.contains(document.activeElement))
            WorkTimeApp.ui.workspaceViews.focusMenu();
          outgoing.inert = true;
        }
        const direction =
          incoming?.getAttribute("data-workspace-function") === "agenda" ||
          (!incoming &&
            outgoing?.getAttribute("data-workspace-function") === "month")
            ? 1
            : -1;
        const leave = mode ? mode.leave : timing.analysisLeaveDuration;
        const enter = mode ? mode.enter : timing.analysisEnterDuration;
        const exitEase = mode ? mode.exitEase : "cubic-bezier(0.4, 0, 1, 1)";
        const enterEase = mode ? mode.enterEase : timing.easing;
        if (
          !mode &&
          animated &&
          !arrival &&
          WorkTimeApp.ui.motion.afterCalendarPaint
        )
          await WorkTimeApp.ui.motion.afterCalendarPaint();
        if (!valid()) return;
        if (animated && outgoing) {
          prepareToolbarStyle(outgoing);
          toolbarAnimation = WorkTimeApp.ui.animationCompat.animate(
            outgoing,
            [
              departure ?? { opacity: 1, transform: "translateX(0px)" },
              {
                opacity: 0,
                transform: mode
                  ? `translateX(${-12 * direction}px)`
                  : "translateX(12px)",
              },
            ],
            {
              duration: leave,
              easing: exitEase,
              fill: "both",
            },
          );
          // Keep the separator when another function takes this slot. When
          // leaving it empty, finish its fade before hiding the whole region.
          await Promise.all([
            toolbarAnimation.finished,
            !incoming
              ? animateToolbarDivider(false, leave, exitEase)
              : Promise.resolve(),
          ]);
        }
        if (arrival) {
          const committed = await arrival;
          if (!valid()) return;
          if (toolbarHandoff === arrival) toolbarHandoff = null;
          if (!committed || toolbarWanted !== incoming) {
            if (toolbarWanted === incoming) toolbarWanted = outgoing;
            paintToolbarControl(outgoing);
            continue;
          }
        }
        if (!valid()) return;
        // The exiting fill may now be released, but its base opacity is zero.
        // Hide it before exposing the prepared incoming control. No clones.
        paintToolbarControl(incoming, animated && !!incoming);
        toolbarShown = incoming;
        if (animated && incoming) {
          toolbarAnimation = WorkTimeApp.ui.animationCompat.animate(
            incoming,
            [
              {
                opacity: 0,
                transform: mode
                  ? `translateX(${12 * direction}px)`
                  : "translateX(12px)",
              },
              { opacity: 1, transform: "translateX(0px)" },
            ],
            {
              duration: enter,
              easing: enterEase,
              fill: "both",
            },
          );
          // Match the resting pose before native fill is released. The active
          // effect still owns both opacity and transform throughout its entry.
          incoming.style.opacity = "1";
          incoming.style.transform = "translateX(0px)";
          await Promise.all([
            toolbarAnimation.finished,
            !outgoing
              ? animateToolbarDivider(true, enter, enterEase)
              : Promise.resolve(),
          ]);
        }
        if (!valid()) return;
        toolbarAnimation = null;
        toolbarDividerAnimation = null;
        paintToolbarControl(incoming);
      }
    })();
    toolbarTask = work
      .catch(() => {
        if (!valid()) return;
        toolbarShown = toolbarWanted;
        paintToolbarControl(toolbarShown);
      })
      .finally(() => {
        if (!valid()) return;
        toolbarTask = null;
        delete toolbarSlot.dataset.transitioning;
        if (toolbarShown !== toolbarWanted)
          return renderContextToolbar(toolbarWanted);
      });
    return toolbarTask;
  }
  let yearModeTimer = null,
    yearModeWaitComplete = null,
    yearModeSequence = 0,
    yearModeRunning = false,
    yearModeTask = null,
    yearModeWanted = model.yearViewMode,
    yearModeDelayResolve = null;
  function waitYearMode(milliseconds) {
    return new Promise((resolve) => {
      yearModeDelayResolve = resolve;
      yearModeTimer = window.setTimeout(() => {
        yearModeTimer = null;
        yearModeDelayResolve = null;
        resolve();
      }, milliseconds);
    });
  }
  function stopYearModeMotion() {
    yearModeSequence++;
    window.clearTimeout(yearModeTimer);
    yearModeTimer = null;
    yearModeDelayResolve?.();
    yearModeDelayResolve = null;
    yearModeRunning = false;
    yearModeTask = null;
    yearModeWanted = model.yearViewMode;
    delete yearViewToggle.dataset.transitioning;
    yearModeWaitComplete?.();
    clearYearModePaint();
  }
  function clearYearModePaint() {
    $("yearCalendar").classList.remove("is-mode-transition");
    $("yearPage").classList.remove("is-year-mode-transition");
  }
  function waitYearModePaint(duration) {
    const effects =
      [
        ...($("yearCalendar").getAnimations?.({ subtree: true }) || []),
        ...($("yearWatermark").getAnimations?.() || []),
        ...($("yearPage").getAnimations?.() || []),
      ].filter((effect) =>
        effect.transitionProperty === "transform"
          ? effect.effect?.target?.classList.contains("year-day-number")
          : ["color", "background-color", "opacity", "visibility"].includes(
              effect.transitionProperty,
            ),
      ) || [];
    return new Promise((resolve) => {
      let timer,
        settled = false;
      const complete = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (yearModeWaitComplete === complete) yearModeWaitComplete = null;
        resolve();
      };
      yearModeWaitComplete = complete;
      timer = window.setTimeout(
        complete,
        duration + (effects.length ? 100 : 0),
      );
      if (effects.length)
        Promise.all(
          effects.map((effect) => effect.finished.catch(() => {})),
        ).then(complete);
    });
  }
  function paintYearMode(mode) {
    const detail = mode === "calendar";
    $("yearCalendar").classList.toggle("year-calendar-detail", detail);
    $("calendarFoot").classList.toggle("is-inactive", detail);
    $("calendarFoot").setAttribute("aria-hidden", String(detail));
    $("yearLegend").classList.toggle("is-inactive", detail);
    $("yearLegend").setAttribute("aria-hidden", String(detail));
    $("yearWatermark").classList.remove("is-mode-transition");
    $("yearWatermark").classList.toggle("is-visible", detail);
    document.dispatchEvent(new Event("worktime:yearviewchange"));
  }
  function runYearModes() {
    if (yearModeTask) return yearModeTask;
    const task = runYearModeTransition();
    yearModeTask = task;
    void task
      .finally(() => {
        if (yearModeTask === task) yearModeTask = null;
      })
      .catch(() => {});
    return task;
  }
  async function runYearModeTransition() {
    if (yearModeRunning) return;
    yearModeRunning = true;
    const sequence = yearModeSequence;
    const valid = () =>
      !scope.signal.aborted && model.yearMode && sequence === yearModeSequence;
    try {
      while (valid() && yearModeWanted !== model.yearViewMode) {
        while (
          valid() &&
          ($("panelContent").classList.contains("is-attendance-transition") ||
            $("yearCalendar").dataset.transitioning === "true")
        )
          await waitYearMode(16);
        if (!valid() || yearModeWanted === model.yearViewMode) return;
        yearViewToggle.dataset.transitioning = "true";
        const mode = yearModeWanted;
        model.yearViewMode = mode;
        yearDisplayValue = mode;
        document.dispatchEvent(new Event("worktime:yearviewselect"));
        const animated = !document.hidden;
        if (!valid()) return;
        const grid = $("yearCalendar");
        const motion = WorkTimeApp.ui.motion.calendar;
        // Commit the source pose before changing endpoint variables. Only the
        // retained card interiors animate; no snapshots or layout reads.
        if (animated) {
          grid.classList.add("is-mode-transition");
          $("yearPage").classList.add("is-year-mode-transition");
          if (WorkTimeApp.ui.motion.afterCalendarPaint)
            await WorkTimeApp.ui.motion.afterCalendarPaint();
          if (!valid()) return;
        } else clearYearModePaint();
        paintYearMode(mode);
        if (animated) {
          await waitYearModePaint(
            mode === "calendar"
              ? motion.yearDisplayEnterDuration
              : motion.yearDisplayLeaveDuration,
          );
        }
        if (!valid()) return;
        // Keep the transition rules armed until this page is left. Removing
        // them here invalidates every retained date again at the final frame.
        // Completion only releases the page queue. ToolbarSegmented owns its
        // thumb lifecycle and waits for this returned task before reversing.
      }
    } finally {
      if (sequence === yearModeSequence) {
        yearModeRunning = false;
        delete yearViewToggle.dataset.transitioning;
      }
    }
  }
  function selectYearMode(mode) {
    let transition = Promise.resolve();
    actions.requestSettingsExit(() => {
      if (scope.signal.aborted || yearControlDisabled || !model.yearMode)
        return;
      // Replace only the queued destination. Never cancel a running thumb or
      // annual-surface animation, including when the current radio is clicked.
      yearModeWanted = mode;
      transition = runYearModes().catch(() => {
        clearYearModePaint();
        if (!scope.signal.aborted && model.yearMode)
          paintYearMode(model.yearViewMode);
      });
    });
    return transition;
  }
  function renderYearDisplay(disabled = false) {
    if (yearDisplayMounted && yearControlDisabled === disabled) {
      if (yearDisplayValue !== model.yearViewMode) {
        yearDisplayValue = model.yearViewMode;
        document.dispatchEvent(new Event("worktime:yearviewselect"));
      }
      return;
    }
    yearDisplayMounted = true;
    yearDisplayValue = model.yearViewMode;
    yearControlDisabled = disabled;
    WorkTimeApp.ui.workspaceViews.YearDisplay(yearViewToggle, {
      getValue: () => model.yearViewMode,
      disabled,
      onChange: selectYearMode,
    });
  }
  let controller, loading, requested, renderers;
  let attendanceAnalysis;
  const loadAgendaScript = (fetchPriority = "high") =>
    WorkTimeApp.services.assets.script("assets/js/ui/agenda-feature.min.js", {
      fetchPriority,
      validate: () => typeof WorkTimeApp.ui.createAgenda === "function",
    });
  const loadAgendaStyle = (fetchPriority = "high") =>
    WorkTimeApp.services.assets.style("assets/css/agenda-view.css", {
      fetchPriority,
    });
  function savedView() {
    try {
      const view = JSON.parse(
        window.localStorage.getItem("worktime.calendarView"),
      );
      if (
        ["attendance", "agenda"].includes(view?.mode) &&
        [0, 1, 2, 3].includes(view.weeks)
      )
        return view;
    } catch {
      // Attendance remains usable without local storage.
    }
  }
  function rememberAttendanceView() {
    if (attendanceAnalysis === model.analysisMode) return;
    attendanceAnalysis = model.analysisMode;
    const saved = savedView();
    try {
      window.localStorage.setItem(
        "worktime.calendarView",
        JSON.stringify({
          mode: "attendance",
          weeks: saved?.weeks ?? 0,
          analysis: attendanceAnalysis,
          workdaysOnly: saved?.workdaysOnly === true,
        }),
      );
    } catch {
      // The view still works if storage is unavailable.
    }
  }
  const loadAgendaView = (priority) =>
    Promise.all([
      loadAgendaScript(priority),
      (renderers ??= WorkTimeApp.ui.loadAgendaView().catch((error) => {
        renderers = null;
        throw error;
      })),
    ]);
  const prepareAgenda = (priority) =>
    Promise.all([loadAgendaView(priority), loadAgendaStyle(priority)]);
  function selectWorkspaceView(view) {
    if (view === "agenda" && !isDevelopmentEnabled()) return Promise.resolve();
    if (model.schedulePreview) {
      if (view === "calendar") return Promise.resolve();
      let transition;
      actions.requestSettingsExit(() => {
        transition = selectWorkspaceView(view);
      });
      return transition ?? Promise.resolve();
    }
    const request = (requested = {});
    const recovery = actions.interruptWorkspaceView?.(view);
    const isCurrent = () =>
      requested === request &&
      !scope.signal.aborted &&
      (view !== "agenda" || isDevelopmentEnabled());
    return Promise.resolve()
      .then(async () => {
        if (!isCurrent()) return;
        if (view === "calendar" && model.yearMode)
          return actions.transitionYearView(false);
        if (view === "agenda" && !controller) await prepareAgenda();
        if (!isCurrent()) return;
        if (!controller && view !== "agenda") {
          if (model.batchMode) return;
          if ((view === "analysis") === Boolean(model.analysisMode))
            return recovery;
          return actions.transitionAnalysis(view === "analysis", null, null, {
            focusAttendance: view === "calendar",
          });
        }
        if (!controller) await load();
        if (isCurrent())
          await Promise.all([controller.selectView(view), recovery]);
      })
      .catch((error) => {
        if (isCurrent()) window.alert(error.message);
      });
  }
  const load = () => {
    if (!loading)
      loading = loadAgendaView()
        .then(async () => {
          const saved = savedView();
          if (
            isDevelopmentEnabled() &&
            saved?.mode === "agenda" &&
            !saved.analysis
          )
            await loadAgendaStyle();
          if (scope.signal.aborted) return;
          const focusedTrigger = document.activeElement === trigger;
          WorkTimeApp.ui.native.destroyButton(trigger);
          triggerHost.remove();
          controller = WorkTimeApp.ui.createAgenda({
            ...options,
            yearViewToggle,
            renderYearDisplay,
            renderContextToolbar,
            finishContextToolbar,
            loadAgendaStyle,
          });
          controller.bind();
          if (
            focusedTrigger &&
            (!document.activeElement ||
              document.activeElement === document.body ||
              document.activeElement === trigger)
          )
            $("agendaMode")?.focus({ preventScroll: true });
        })
        .catch((error) => {
          loading = null;
          throw error;
        });
    return loading;
  };
  function renderToolbar() {
    if (!model.yearMode) stopYearModeMotion();
    let transition;
    if (controller) transition = controller.renderToolbar();
    else {
      rememberAttendanceView();
      if (model.yearMode) renderYearDisplay();
      trigger.disabled = model.batchMode;
      transition = renderContextToolbar(
        model.analysisMode
          ? null
          : model.yearMode
            ? yearViewToggle
            : $("batchToggle"),
      );
    }
    const todayHint = model.yearMode
      ? "calendarHint.thisYear"
      : model.month === model.today.slice(0, 7)
        ? "calendarHint.today"
        : "calendarHint.thisMonth";
    $("todayButton").setAttribute("data-i18n-aria-label", todayHint);
    $("todayButton").setAttribute("aria-label", WorkTimeApp.i18n.t(todayHint));
    return transition;
  }
  function render(options) {
    if (controller) controller.render(options);
    else renderToolbar();
  }
  async function bind() {
    // Mount the hidden segmented control during startup too. First year entry
    // updates an existing root instead of constructing Ant Design controls.
    renderYearDisplay();
    document.addEventListener(
      "worktime:attendance-request",
      () => {
        // Leaving the year clears later mode requests but lets the current
        // surface finish; attendance waits for that surface before it starts.
        yearModeWanted = model.yearViewMode;
      },
      { signal: scope.signal },
    );
    WorkTimeApp.ui.selectWorkspaceView = selectWorkspaceView;
    window.addEventListener(
      "hashchange",
      () => {
        trigger.hidden = !isDevelopmentEnabled();
      },
      { signal: scope.signal },
    );
    const saved = savedView();
    if (saved) model.analysisMode = saved.analysis === true;
    attendanceAnalysis = model.analysisMode;
    render();
    document.addEventListener(
      "click",
      (event) => {
        const command = event.target.closest?.("#agendaMode,#analysisToggle");
        if (controller || !command || command.disabled) return;
        if (command.id === "analysisToggle") {
          requested = null;
          return;
        }
        if (!isDevelopmentEnabled()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        void selectWorkspaceView("agenda");
      },
      { capture: true, signal: scope.signal },
    );
    if (isDevelopmentEnabled() && saved?.mode === "agenda" && !saved.analysis)
      await load().catch(() => {});
  }
  return {
    bind,
    warmView(signal) {
      if (!signal.aborted && !scope.signal.aborted && isDevelopmentEnabled())
        return prepareAgenda("low");
    },
    async warmEditor(signal) {
      const valid = () =>
        !signal.aborted && !scope.signal.aborted && isDevelopmentEnabled();
      if (!valid() || !WorkTimeApp.ui.agendaEditorAssets) return;
      await WorkTimeApp.services.backgroundActivity.whenIdle({ signal });
      if (valid())
        await WorkTimeApp.ui.agendaEditorAssets.warm(document, valid);
    },
    render,
    renderToolbar,
    hideWorkspaceTools: () => renderContextToolbar(null),
    leaveForSchedule() {
      requested = null;
      return controller?.leaveForSchedule() ?? true;
    },
    hasDraft: () => controller?.hasDraft() ?? false,
    prepareAgendaArchive: () => controller?.prepareAgendaArchive(),
    dispose() {
      scope.abort();
      toolbarSequence++;
      stopYearModeMotion();
      toolbarAnimation?.cancel();
      toolbarDividerAnimation?.cancel();
      for (const control of toolbarSlot.children) restoreToolbarStyle(control);
      delete toolbarSlot.dataset.transitioning;
      if (WorkTimeApp.ui.selectWorkspaceView === selectWorkspaceView)
        delete WorkTimeApp.ui.selectWorkspaceView;
      WorkTimeApp.ui.native.destroyButton(trigger);
      triggerHost.remove();
      controller?.dispose();
      WorkTimeApp.ui.workspaceViews.dispose(yearViewToggle);
      yearViewToggle.remove();
      $("batchToggle").hidden = false;
      $("batchToggle").inert = false;
      $("batchToggle").setAttribute("aria-hidden", "false");
      paintToolbarControl(
        $("batchToggle").closest("[data-workspace-function]"),
      );
    },
  };
};
