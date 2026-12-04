"use strict";
/** Shared identity and live activity for the calendar and expanded workspaces. */
WorkTimeApp.ui.createSiteFooter = function (host, expanded = false) {
  const source = document.querySelector(".calendar-footer .site-meta");
  const meta = expanded ? source.cloneNode(true) : source;
  if (expanded) {
    meta.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  }
  const footer = expanded ? document.createElement("footer") : host;
  const status = document.createElement("div");
  status.className = "site-footer-status";
  if (expanded) {
    footer.className = "workspace-footer";
    status.append(meta);
    footer.append(status);
    host.append(footer);
  } else {
    meta.before(status);
    status.append(meta);
  }
  const disposeApps = WorkTimeApp.ui.mountFooterApps(status);
  const update = meta.querySelector(".site-update-button");
  const display = update.querySelector(".site-update-label");
  const version = update.querySelector(".site-update-sizer").textContent.trim();
  const feedback = meta.querySelector(".site-update-status");
  const numbers = WorkTimeApp.ui.numbers;
  let updateState = "",
    timer,
    disposed = false;
  function renderUpdate() {
    const { t } = WorkTimeApp.i18n;
    const label = t("siteUpdate.check");
    const description = updateState ? t("siteUpdate." + updateState) : "";
    update.dataset.hintText = description || label;
    update.setAttribute("aria-label", version + " · " + label);
    numbers.set(
      display,
      updateState ? t("siteUpdate.short." + updateState) : version,
      { animateWhole: true, animateInitial: false },
    );
    update.setAttribute(
      "aria-disabled",
      String(updateState === "checking" || updateState === "reloading"),
    );
    if (feedback.textContent !== description)
      feedback.textContent = description;
  }
  async function checkForUpdate() {
    if (update.getAttribute("aria-disabled") === "true") return;
    clearTimeout(timer);
    const started = performance.now();
    updateState = "checking";
    renderUpdate();
    const result = await WorkTimeApp.services.pwaInstall.checkForUpdate();
    if (disposed) return;
    function showResult() {
      updateState = result;
      renderUpdate();
      if (result !== "reloading")
        timer = setTimeout(() => {
          updateState = "";
          renderUpdate();
        }, 2000);
    }
    // A fast response still leaves time for the 400 ms roll and its label.
    const remaining = 600 - (performance.now() - started);
    if (remaining > 0 && result !== "reloading")
      timer = setTimeout(showResult, remaining);
    else showResult();
  }
  update.addEventListener("click", checkForUpdate);
  document.addEventListener("worktime:languagechange", renderUpdate);
  renderUpdate();
  return () => {
    disposed = true;
    clearTimeout(timer);
    numbers.settle(display);
    update.removeEventListener("click", checkForUpdate);
    document.removeEventListener("worktime:languagechange", renderUpdate);
    disposeApps();
    if (expanded) footer.remove();
    else status.replaceWith(meta);
  };
};
/** Coordinate owned views and the shared footer boundary; no persistence access. */
WorkTimeApp.ui.createWorkspace = function ({
  model,
  element: $,
  document,
  window,
  sidebarPanels,
  notifications,
  getSaveFailureMessage = () => () =>
    WorkTimeApp.i18n.t("storageNotice.saveFailed"),
  renderStats,
  renderCalendar,
  renderEditor,
  refreshSettings,
  renderAgenda = () => {},
  onDateChanged = () => {},
}) {
  let disposed = false,
    observer = null,
    disposeFooter = null;
  const footer = document.querySelector(".calendar-footer"),
    tabs = document.querySelector(".editor .notification-tabs");
  function syncFooter(entries) {
    if (disposed) return;
    const entry = entries?.find((item) => item.target === footer);
    const height =
      entry?.borderBoxSize?.[0]?.blockSize ??
      footer.getBoundingClientRect().height;
    const value = height + "px";
    if (tabs.style.height !== value) {
      tabs.style.height = value;
      tabs.parentElement.style.setProperty("--sidebar-tabs-height", value);
    }
  }
  let renderedStats;
  function render({
    animateEditorUpdate = false,
    animateCalendarContent = true,
    reuseCalendarSurface = false,
    deferEditor = false,
    revealImportDeletion = false,
    revealImportedDates,
    startPhase,
    startCalendarTiming,
  } = {}) {
    if (disposed) return;
    notifications.renderOAStaleNotice();
    const stats = [
      model.state,
      model.revision,
      model.month,
      model.today,
      model.storageFailed,
      WorkTimeApp.i18n?.language,
      Math.floor(Date.now() / 60000),
    ];
    if (
      !reuseCalendarSurface ||
      !renderedStats ||
      stats.some((value, index) => value !== renderedStats[index])
    ) {
      renderStats();
      renderedStats = stats;
    }
    startPhase?.("calendarRefresh");
    const retainedMonth = renderCalendar(false, {
      surfaceOnly: reuseCalendarSurface,
      retainMonthSelection: reuseCalendarSurface,
      animateContent: animateCalendarContent,
      revealImportDeletion,
      revealImportedDates,
      startTiming: startCalendarTiming,
    });
    startPhase?.("workspaceRefresh");
    if (!deferEditor) renderEditor({ animateUpdate: animateEditorUpdate });
    renderAgenda({
      retainedMonth: reuseCalendarSurface && retainedMonth === true,
    });
    notifications.updateNotificationEmptyState();
  }
  function leaveBatch() {
    if (disposed || !model.batchMode || model.batchSaving) return;
    const motion = WorkTimeApp.ui.rightSidebarMotion;
    if (motion) return motion.run("dayEditor", leaveBatchNow);
    leaveBatchNow();
  }
  function leaveBatchNow() {
    if (disposed || !model.batchMode || model.batchSaving) return;
    model.batchMode = false;
    model.calendarSelected = null;
    model.batchDays.clear();
    model.batchAnchor = null;
    model.batchCutoff = null;
    model.batchInput = null;
    model.batchDraft = null;
    model.batchPreview = null;
    renderStats();
    renderCalendar();
    renderEditor();
  }
  return {
    render,
    mount(yieldTask) {
      if (observer) return;
      disposed = false;
      disposeFooter = WorkTimeApp.ui.createSiteFooter(footer);
      observer = new window.ResizeObserver(syncFooter);
      observer.observe(footer);
      if (!yieldTask) return render();
      return (async () => {
        for (const paint of [
          notifications.renderOAStaleNotice,
          renderStats,
          renderCalendar,
          renderEditor,
          renderAgenda,
          notifications.updateNotificationEmptyState,
        ]) {
          await yieldTask();
          if (disposed) return;
          paint();
        }
      })();
    },
    dispose() {
      disposed = true;
      WorkTimeApp.ui.overtimeApplication?.close();
      observer?.disconnect();
      observer = null;
      disposeFooter?.();
      disposeFooter = null;
    },
    leaveBatch,
    open(id, options) {
      if (
        [
          "importDialog",
          "sourceDialog",
          "restoreDialog",
          "initializeDialog",
        ].includes(id)
      )
        leaveBatch();
      if (disposed || sidebarPanels.open(id, options)) return;
      if (WorkTimeApp.ui.confirmations.open(id)) return;
      const dialog = $(id);
      dialog.showModal();
    },
    saveFeedback(saved, message, error) {
      if (disposed) return;
      notifications.toast(
        saved ? message : getSaveFailureMessage(error),
        saved ? "countdown" : "warning",
        saved ? "feedbackTitle" : "errorTitle",
      );
    },
    reload() {
      if (disposed) return;
      leaveBatch();
      if (!$("settingsPane").hidden) refreshSettings();
      render();
      $("importDialog").dispatchEvent(new window.Event("sidebar-open"));
    },
    recoveryDone() {
      if (disposed) return;
      renderStats();
      notifications.updateNotificationEmptyState();
    },
    dateChanged(today) {
      if (disposed) return;
      model.today = today;
      if (!$("settingsPane").hidden) refreshSettings();
      onDateChanged();
      notifications.renderOAStaleNotice();
      renderStats();
      renderCalendar(true);
      renderAgenda();
      notifications.updateNotificationEmptyState();
    },
  };
};
