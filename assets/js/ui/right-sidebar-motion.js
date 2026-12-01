"use strict";

/** The layout owns clipping and scrollports; page effects run on the real surfaces. */
WorkTimeApp.ui.createRightSidebarMotion = function (content) {
  const document = content.ownerDocument;
  const window = document.defaultView;
  const editor = content.parentElement;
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
    window.getComputedStyle(element).visibility === "visible";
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
    const selector = nestedBatch ? batchModeRows : pageRows[page.id];
    const elements = root.querySelectorAll(selector);
    const viewport = content.getBoundingClientRect();
    const clips = new Map();
    const visible = [];
    for (const element of elements) {
      if (!shown(element)) continue;
      const style = window.getComputedStyle(element);
      if (style.opacity === "0") continue;
      const box = element.getBoundingClientRect();
      let top = Math.max(0, viewport.top, box.top);
      let bottom = Math.min(window.innerHeight, viewport.bottom, box.bottom);
      for (
        let parent = element.parentElement;
        parent && parent !== content;
        parent = parent.parentElement
      ) {
        if (!clips.has(parent)) {
          let clip = null;
          if (
            /auto|scroll|hidden|clip/.test(
              window.getComputedStyle(parent).overflowY,
            )
          ) {
            const bounds = parent.getBoundingClientRect();
            const start = bounds.top + parent.clientTop;
            clip = [start, start + parent.clientHeight];
          }
          clips.set(parent, clip);
        }
        const clip = clips.get(parent);
        if (clip) {
          top = Math.max(top, clip[0]);
          bottom = Math.min(bottom, clip[1]);
        }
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
    const span = Math.min(128, (visible.length - 1) * 32);
    const headingOpacity =
      heading && visible.length && !WorkTimeApp.i18n?.changing
        ? window.getComputedStyle(heading).opacity
        : null;
    const timing = {
      duration: entering ? 360 : 280,
      easing: "cubic-bezier(0.25, 0.65, 0.3, 1)",
      fill: "both",
    };
    const animate = (element, opacity, distance, delay) => {
      const rest = { opacity, translate: "0px 0px" };
      const shifted = {
        opacity: 0,
        translate: `${entering ? -distance : distance}px 0px`,
      };
      return WorkTimeApp.ui.animationCompat.animateHeld(
        element,
        entering ? [shifted, rest] : [rest, shifted],
        { ...timing, delay },
      );
    };
    task.effects = visible.map(({ element, opacity }, index) =>
      animate(
        element,
        opacity,
        24,
        visible.length > 1 ? (index * span) / (visible.length - 1) : 0,
      ),
    );
    if (headingOpacity !== null)
      task.effects.push(animate(heading, headingOpacity, 6, 0));
    return Promise.allSettled(task.effects.map(({ finished }) => finished));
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

  function handoff(task, instant) {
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
      request.commit();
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
    void play(task, to, true, enteringHeading).then(() => complete(task));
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
    if (!leave && !request.ready) return handoff(task, true);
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
    void Promise.allSettled([
      leave ? play(task, from, false, task.fromHeading) : undefined,
      request.ready,
    ]).then(() => handoff(task, !leave));
  }

  function finish() {
    if (committing) return;
    while (active) {
      const task = active;
      if (queued) queued.instant = true;
      handoff(task, true);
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
        commit();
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
