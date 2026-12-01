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
    overtimeApplication: ".overtime-form > *",
    pageSettingsPane: ".page-settings-body > *",
    settingsDialog:
      ".work-schedule-settings > section, .work-schedule-settings > hr, .schedule-work-header, #settingsError, #scheduleEditFields > *, #overtimeRequirementsForm",
    personalSettingsPane: "#personalSettingsForm > *",
    agendaDayDetails: "#agendaList > *, .agenda-list-actions",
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
  function current() {
    for (const id of Object.keys(pageRows)) {
      const page = content.querySelector("#" + id);
      if (shown(page)) return page;
    }
  }
  const vocabularyVisible = () =>
    editor.classList.contains("is-vocabulary-open") &&
    !editor.classList.contains("is-page-settings-open") &&
    !editor.classList.contains("is-overtime-application-open");
  const canAnimate = () =>
    !document.hidden &&
    !document.documentElement.classList.contains("app-loading") &&
    !vocabularyVisible() &&
    WorkTimeApp.ui.animationCompat?.animateHeld;

  function rows(page, nestedBatch) {
    const root =
      page.id === "agendaForm" ? page.closest("#agendaEditor") : page;
    const selector = nestedBatch
      ? batchModeRows + ", #batchSubmitContinue"
      : pageRows[page.id];
    const elements = root.querySelectorAll(selector);
    const viewport = content.getBoundingClientRect();
    const clips = new Map();
    const visible = [];
    for (const element of elements) {
      if (!shown(element)) continue;
      const style = getStyle(element);
      if (style.opacity === "0") continue;
      const box = element.getBoundingClientRect();
      let top = Math.max(0, viewport.top, box.top);
      let bottom = Math.min(window.innerHeight, viewport.bottom, box.bottom);
      for (
        let parent = element.parentElement;
        parent && parent !== content;
        parent = parent.parentElement
      ) {
        const [clipTop, clipBottom] = verticalClip(parent, clips, getStyle);
        top = Math.max(top, clipTop);
        bottom = Math.min(bottom, clipBottom);
      }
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

  function play(task, page, entering, heading) {
    const visible = rows(page, task.nestedBatch && page.id === "batchBar");
    const headingOpacity =
      heading && visible.length && !WorkTimeApp.i18n?.changing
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
    const options = { entering, direction: -1 };
    const headerOptions = { ...options, distance: 6 };
    task.effects = visible.map((row, index) =>
      motion.play(row, { ...options, delay: delay(index, visible.length) }),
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
    unlock(task);
    if (!task.title && task.switchesHeading && !vocabularyVisible())
      task.title = WorkTimeApp.ui.motion?.holdEditorTitle?.();
    try {
      committing = true;
      request.commit({ instant: interrupted || request.instant });
      request.resolve(true);
    } catch (error) {
      request.reject(error);
      instant = true;
    } finally {
      committing = false;
      clear(task);
    }
    const heading = !vocabularyVisible() && task.title?.sync();
    const to = !instant && canAnimate() && current();
    if (!to || pageKey(to, nestedBatch) === fromKey) return complete(task);
    const enteringHeading =
      task.switchesHeading && heading !== task.fromHeading ? heading : null;
    void play(task, to, true, enteringHeading).finished.then(() =>
      complete(task),
    );
  }

  function start(request) {
    if (request.valid && !request.valid()) return request.resolve(false);
    const animate = !request.instant && canAnimate();
    const from = animate ? current() : null;
    const nestedBatch =
      from?.id === "batchBar" && request.page?.startsWith("batch:");
    const fromKey = pageKey(from, nestedBatch);
    const task = (active = {
      request,
      fromKey,
      nestedBatch,
      effects: [],
      locks: [],
      switchesHeading: headingKey(fromKey) !== headingKey(request.page),
    });
    const leave = from && fromKey !== request.page;
    if (leave) {
      if (task.switchesHeading) {
        task.title = WorkTimeApp.ui.motion?.holdEditorTitle?.();
        task.fromHeading = task.title?.sync();
        lock(task, task.fromHeading);
      }
      lock(
        task,
        (nestedBatch && from.querySelector("#batchInputSection")) || from,
      );
    }
    const leaving = leave ? play(task, from, false, task.fromHeading) : null;
    let ready = request.ready;
    try {
      // Start a linked exit only when this request owns the sidebar queue.
      if (typeof ready === "function")
        ready = request.instant ? undefined : ready(leaving?.duration ?? 0);
    } catch (error) {
      request.reject(error);
      return complete(task);
    }
    if (!leave && !ready) return handoff(task, true);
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
  const vocabularyObserver = new window.MutationObserver(() => {
    if (vocabularyVisible()) finish();
  });
  vocabularyObserver.observe(editor, {
    attributes: true,
    attributeFilter: ["class"],
  });
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", finish);
  window.addEventListener("blur", finish);

  return {
    get target() {
      return queued?.page ?? active?.request.page;
    },
    run(page, commit, { instant = false, ready, valid } = {}) {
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
          valid,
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
      vocabularyObserver.disconnect();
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
