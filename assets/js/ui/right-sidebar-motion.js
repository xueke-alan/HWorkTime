"use strict";

/** The layout owns clipping and scrollports; only the real, visible content rows move. */
WorkTimeApp.ui.createRightSidebarMotion = function (content) {
  const document = content.ownerDocument;
  const window = document.defaultView;
  const editor = content.parentElement;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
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
    !reduced?.matches &&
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

  function play(task, page, entering) {
    const visible = rows(page, task.nestedBatch && page.id === "batchBar");
    const span = Math.min(128, (visible.length - 1) * 32);
    task.effects = visible.map(({ element, opacity }, index) => {
      const rest = { opacity, translate: "0px 0px" };
      const shifted = {
        opacity: 0,
        translate: entering ? "-24px 0px" : "24px 0px",
      };
      return WorkTimeApp.ui.animationCompat.animateHeld(
        element,
        entering ? [shifted, rest] : [rest, shifted],
        {
          duration: entering ? 360 : 280,
          delay: visible.length > 1 ? (index * span) / (visible.length - 1) : 0,
          easing: "cubic-bezier(0.25, 0.65, 0.3, 1)",
          fill: "both",
        },
      );
    });
    return Promise.allSettled(task.effects.map(({ finished }) => finished));
  }

  function clear(task) {
    for (const effect of task.effects) effect.cancel();
    task.effects = [];
    unlock(task);
  }

  function unlock(task) {
    if (!task.lock) return;
    task.lock.inert = task.inert;
    task.lock = null;
  }

  function pageKey(page, nestedBatch) {
    return nestedBatch && page?.id === "batchBar"
      ? "batch:" + page.querySelector("#batchForm")?.dataset.inputMode
      : page?.id;
  }

  function complete(task) {
    if (active !== task) return;
    clear(task);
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
    const to = !instant && canAnimate() && current();
    if (!to || pageKey(to, nestedBatch) === fromKey) return complete(task);
    void play(task, to, true).then(() => complete(task));
  }

  function start(request) {
    if (request.valid && !request.valid()) return request.resolve(false);
    const animate = !request.instant && canAnimate();
    const from = animate ? current() : null;
    const nestedBatch =
      from?.id === "batchBar" && request.page?.startsWith("batch:");
    const fromKey = pageKey(from, nestedBatch);
    const task = (active = { request, fromKey, nestedBatch, effects: [] });
    const leave = from && fromKey !== request.page;
    if (!leave && !request.ready) return handoff(task, true);
    if (leave) {
      task.lock =
        (nestedBatch && from.querySelector("#batchInputSection")) || from;
      task.inert = task.lock.inert;
      task.lock.inert = true;
    }
    void Promise.allSettled([
      leave ? play(task, from, false) : undefined,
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
  function onReducedMotion() {
    if (reduced.matches) finish();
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
  reduced?.addEventListener?.("change", onReducedMotion);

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
      reduced?.removeEventListener?.("change", onReducedMotion);
      queued?.resolve(false);
      queued = null;
      if (active) {
        active.request.resolve(false);
        complete(active);
      }
    },
  };
};
