"use strict";

/** The layout owns clipping and scrollports; page effects run on the real surfaces. */
WorkTimeApp.ui.createRightSidebarMotion = function (content) {
  const document = content.ownerDocument;
  const window = document.defaultView;
  const getStyle = window.getComputedStyle.bind(window);
  const editor = content.parentElement;
  const motion = WorkTimeApp.ui.sidebarRowMotion;
  const { timing, span, delay, verticalClip } = motion;
  const batchModeRows =
    "#batchDirectFields, #batchOvertimeFields, #batchDirectTemplates";
  const pageRows = {
    overtimeApplication:
      ".overtime-form-content > *, .overtime-form-footer > *",
    pageSettingsPane: ".page-settings-body > *",
    settingsDialog:
      ".work-schedule-settings > hr, #scheduleWorkHoursTitle, .schedule-work-header, #settingsError, #scheduleEditFields > *, .schedule-apply-row, #overtimeRequirementsForm",
    personalSettingsPane: "#personalSettingsForm > *",
    agendaDayDetails: ".agenda-list-actions",
    agendaForm:
      ".agenda-day-toolbar, #agendaCritical, #agendaFields > *, .agenda-feedback > *, .agenda-editor-footer",
    analysisSidebar: ".analysis-sidebar-section",
    yearAnalysisSidebar: ".year-report-card",
    batchBar: "#batchPreview, .batch-footer, " + batchModeRows,
    dayEditor:
      ".day-data-section, #daySourceBadge, .day-source-switch-track, .time-template-area, .day-action-row, #dayLeavePanel, #dayPreview",
  };
  const headingOwners = {
    pageSettingsPane: "settingsPane",
    settingsDialog: "settingsPane",
    personalSettingsPane: "settingsPane",
    agendaDayDetails: "agendaEditor",
    agendaForm: "agendaEditor",
  };
  const headingKey = (page) =>
    page?.startsWith("batch:") ? "batchBar" : (headingOwners[page] ?? page);
  let active = null;
  let queued = null;
  let committing = false;
  let disposed = false;

  const shown = (element) =>
    element?.getClientRects().length &&
    getStyle(element).visibility === "visible";
  const expandedPanel = () => WorkTimeApp.ui.sidebarApps?.visiblePanel;
  function current() {
    for (const id of Object.keys(pageRows)) {
      const page = content.querySelector("#" + id);
      if (shown(page)) return page;
    }
  }
  const canAnimate = () =>
    !document.hidden &&
    !document.documentElement.classList.contains("app-loading") &&
    WorkTimeApp.ui.animationCompat?.animateHeld;

  function rows(page, nestedBatch) {
    const root =
      page.id === "agendaForm" ? page.closest("#agendaEditor") : page;
    const selector = nestedBatch
      ? batchModeRows + ", #batchSubmitContinue"
      : pageRows[page.id];
    const viewport = content.getBoundingClientRect();
    const clips = new Map();
    const bounds = new Map();
    function rect(element) {
      if (!bounds.has(element))
        bounds.set(element, element.getBoundingClientRect());
      return bounds.get(element);
    }
    function verticalBounds(parent) {
      let top = Math.max(0, viewport.top);
      let bottom = Math.min(window.innerHeight, viewport.bottom);
      for (; parent && parent !== content; parent = parent.parentElement) {
        const [clipTop, clipBottom] = verticalClip(parent, clips, getStyle);
        top = Math.max(top, clipTop);
        bottom = Math.min(bottom, clipBottom);
      }
      return [top, bottom];
    }
    const elements = [...root.querySelectorAll(selector)];
    const list =
      page.id === "agendaDayDetails" && page.querySelector("#agendaList");
    if (list && list.children.length) {
      // AgendaList owns a single ordered column of in-flow rows. Only probe
      // its two viewport boundaries, then inspect the intersecting rows.
      const [top, bottom] = verticalBounds(list);
      const rows = list.children;
      if (bottom > top) {
        const lower = (before, first = 0) => {
          let last = rows.length;
          while (first < last) {
            const middle = (first + last) >>> 1;
            if (before(rect(rows[middle]))) first = middle + 1;
            else last = middle;
          }
          return first;
        };
        const first = lower((box) => box.bottom <= top);
        const last = lower((box) => box.top < bottom, first);
        for (let index = first; index < last; index++)
          elements.push(rows[index]);
      }
    }
    const visible = [];
    for (const element of elements) {
      if (!element.getClientRects().length) continue;
      const style = getStyle(element);
      if (style.visibility !== "visible" || style.opacity === "0") continue;
      const box = rect(element);
      const [clipTop, clipBottom] = verticalBounds(element.parentElement);
      const top = Math.max(clipTop, box.top);
      const bottom = Math.min(clipBottom, box.bottom);
      if (
        bottom > top &&
        box.right > viewport.left &&
        box.left < viewport.right
      )
        visible.push({ element, top, opacity: style.opacity });
    }
    const owners = new Set(visible.map(({ element }) => element));
    return visible
      .filter(({ element }) => {
        for (
          let parent = element.parentElement;
          parent && parent !== content;
          parent = parent.parentElement
        )
          if (owners.has(parent)) return false;
        return true;
      })
      .sort((a, b) => a.top - b.top);
  }

  function play(task, page, entering, heading, startTime) {
    // The tools with a mini panel animate their own bodies.
    const headingOnly = page.hasAttribute("data-sidebar-app");
    const visible = headingOnly
      ? []
      : rows(page, task.nestedBatch && page.id === "batchBar");
    const headingOpacity =
      heading && (visible.length || headingOnly) && !WorkTimeApp.i18n?.changing
        ? getStyle(heading).opacity
        : null;
    const otherPage = entering ? task.fromKey : task.request.page;
    const settingsTabs =
      headingKey(page.id) === "settingsPane" &&
      headingKey(otherPage) !== "settingsPane"
        ? page.closest("#settingsPane")?.querySelector(".settings-option-bar")
        : null;
    const tabsOpacity = shown(settingsTabs)
      ? getStyle(settingsTabs).opacity
      : null;
    const options = { entering, direction: -1, startTime };
    const headerOptions = { ...options, distance: 6 };
    task.effects = visible.map((row, index) =>
      motion.play(row, {
        ...options,
        delay: delay(index, visible.length),
      }),
    );
    if (headingOpacity !== null)
      task.effects.push(
        motion.play(
          { element: heading, opacity: headingOpacity },
          headerOptions,
        ),
      );
    if (tabsOpacity !== null) {
      if (!entering) lock(task, settingsTabs);
      task.effects.push(
        motion.play(
          { element: settingsTabs, opacity: tabsOpacity },
          headerOptions,
        ),
      );
    }
    return {
      duration: task.effects.length
        ? (entering ? timing.enter : timing.leave) + span(visible.length)
        : 0,
      finished: Promise.allSettled(
        task.effects.map(({ finished }) => finished),
      ),
    };
  }

  function clear(task) {
    for (const effect of task.effects) effect.cancel();
    task.effects = [];
    unlock(task);
  }

  function unlock(task) {
    for (const { element, inert } of task.locks) element.inert = inert;
    task.locks.length = 0;
  }

  function lock(task, element) {
    if (!element) return;
    task.locks.push({ element, inert: element.inert });
    element.inert = true;
  }

  function pageKey(page, nestedBatch) {
    return nestedBatch && page?.id === "batchBar"
      ? "batch:" + page.querySelector("#batchForm")?.dataset.inputMode
      : page?.id;
  }

  function complete(task) {
    if (active !== task) return;
    clear(task);
    task.title?.release();
    if (task.request.waitForEnter) task.request.resolve(task.succeeded);
    active = null;
    const next = queued;
    queued = null;
    if (next) start(next);
  }

  function handoff(task, instant, interrupted = false) {
    if (active !== task || task.committed) return;
    task.committed = true;
    const { request, fromKey, nestedBatch } = task;
    if (request.valid && !request.valid()) {
      request.resolve(false);
      return complete(task);
    }
    // Use the frame delivering the outgoing finish for both incoming tracks.
    const startTime =
      !instant && request.page === "batchBar"
        ? document.timeline?.currentTime
        : undefined;
    unlock(task);
    if (!task.title && task.switchesHeading && !expandedPanel())
      task.title = WorkTimeApp.ui.motion?.holdEditorTitle?.();
    try {
      committing = true;
      request.commit({ instant: interrupted || request.instant });
      task.succeeded = true;
      if (!request.waitForEnter) request.resolve(true);
    } catch (error) {
      request.reject(error);
      instant = true;
    } finally {
      committing = false;
      clear(task);
    }
    const tool = expandedPanel();
    const expandedTool = request.page === "settings-closed" && tool;
    const heading = (!tool || expandedTool) && task.title?.sync();
    const to =
      !instant && canAnimate() && (expandedTool || (!tool && current()));
    if (!to || pageKey(to, nestedBatch) === fromKey) return complete(task);
    task.enteringTool = !!tool;
    const enteringHeading =
      task.switchesHeading && heading !== task.fromHeading ? heading : null;
    const entering = play(task, to, true, enteringHeading, startTime);
    try {
      const linked = request.onEnter?.(entering.duration, startTime);
      const finished = linked
        ? Promise.allSettled([entering.finished, linked])
        : entering.finished;
      void finished.then(() => complete(task));
    } catch (error) {
      request.reject(error);
      complete(task);
    }
  }

  function start(request) {
    if (request.valid && !request.valid()) return request.resolve(false);
    let from;
    if (!request.instant && canAnimate()) {
      const tool = expandedPanel();
      from = tool
        ? headingKey(request.page) === "settingsPane" && tool
        : current();
    }
    const nestedBatch =
      from?.id === "batchBar" && request.page?.startsWith("batch:");
    const fromKey = pageKey(from, nestedBatch);
    const task = (active = {
      request,
      fromKey,
      nestedBatch,
      effects: [],
      locks: [],
      succeeded: false,
      switchesHeading: headingKey(fromKey) !== headingKey(request.page),
    });
    const leave = from && fromKey !== request.page;
    const collapsingTool = from?.hasAttribute?.("data-sidebar-app");
    task.collapsingTool = collapsingTool;
    if (leave) {
      if (task.switchesHeading) {
        task.title = WorkTimeApp.ui.motion?.holdEditorTitle?.();
        task.fromHeading = task.title?.sync();
        if (collapsingTool) task.title?.leave(task.fromHeading);
        else lock(task, task.fromHeading);
      }
      if (!collapsingTool)
        lock(
          task,
          (nestedBatch && from.querySelector("#batchInputSection")) || from,
        );
    }
    // The tool can shrink as soon as its heading has an exit copy.
    const leaving =
      leave && !collapsingTool
        ? play(task, from, false, task.fromHeading)
        : null;
    let ready = request.ready;
    try {
      // Start a linked exit only when this request owns the sidebar queue.
      if (typeof ready === "function")
        ready = request.instant ? undefined : ready(leaving?.duration ?? 0);
    } catch (error) {
      request.reject(error);
      return complete(task);
    }
    if (!leaving && !ready) return handoff(task, !leave);
    void Promise.allSettled([leaving?.finished, ready]).then(() =>
      handoff(task, !leave),
    );
  }

  function finish() {
    if (committing) return;
    while (active) {
      const task = active;
      if (queued) queued.instant = true;
      handoff(task, true, true);
      complete(task);
    }
  }

  function onVisibility() {
    if (document.hidden) finish();
  }
  const appObserver = new window.MutationObserver(() => {
    if (
      expandedPanel() &&
      !active?.enteringTool &&
      !(active?.collapsingTool && !active.committed)
    )
      finish();
  });
  appObserver.observe(editor, {
    attributes: true,
    attributeFilter: ["data-expanded-app"],
  });
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", finish);
  window.addEventListener("blur", finish);

  return {
    get target() {
      return queued?.page ?? active?.request.page;
    },
    run(
      page,
      commit,
      { instant = false, ready, onEnter, valid, waitForEnter = false } = {},
    ) {
      if (disposed) return Promise.resolve(false);
      if (committing) {
        if (valid && !valid()) return Promise.resolve(false);
        commit({ instant: true });
        return Promise.resolve(true);
      }
      return new Promise((resolve, reject) => {
        const request = {
          page,
          commit,
          instant,
          ready,
          onEnter,
          valid,
          waitForEnter,
          resolve,
          reject,
        };
        if (!active) start(request);
        else {
          queued?.resolve(false);
          queued = request;
          if (instant) finish();
        }
      });
    },
    finish,
    dispose() {
      disposed = true;
      appObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", finish);
      window.removeEventListener("blur", finish);
      queued?.resolve(false);
      queued = null;
      if (active) {
        active.request.resolve(false);
        complete(active);
      }
    },
  };
};
