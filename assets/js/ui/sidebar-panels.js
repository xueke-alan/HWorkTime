"use strict";
/** Navigate static sidebar views, retaining drafts on nested navigation. */
WorkTimeApp.ui.createSidebarPanels = function ({
  document,
  window,
  leaveBatch,
}) {
  const sidebar = document.querySelector(".summary-sidebar"),
    workMain = sidebar.closest(".work-main"),
    ids = ["importDialog", "sourceDialog"],
    panes = new Map(ids.map((id) => [id, document.getElementById(id)])),
    overview = document.getElementById("cards"),
    host = sidebar.querySelector("[data-left-stage]"),
    oaEntry = sidebar.querySelector(".sidebar-actions"),
    stack = [];
  let desiredStack = [],
    headerStack = [],
    agendaRequested = false,
    windowFocusTime = -Infinity,
    activatingPointer = null;
  const scrollbars = WorkTimeApp.ui.createSidebarScrollbars?.({
    root: sidebar,
    document,
    window,
  });
  const transition = WorkTimeApp.ui.createSidebarTransition({
    root: sidebar,
    document,
    window,
    scrollbars,
    onBusy(busy) {
      const records = WorkTimeApp.ui.importRecords;
      if (records) records.historyTransitioning = busy;
    },
  });
  WorkTimeApp.ui.sidebarTransition = transition;
  WorkTimeApp.ui.revealSidebarRows = transition.revealRows;
  const nativeCloses = new Map();
  const closeDescriptors = new Map();
  const closeValues = new Map();
  let disposed = false;
  function finishNavigationMotion() {
    if (disposed) return;
    transition.finish();
    WorkTimeApp.ui.motion?.stop(host);
    WorkTimeApp.ui.motion?.stop(document.getElementById("cards"));
    for (const animation of sidebar.getAnimations?.({ subtree: true }) || []) {
      const target = animation.effect?.target;
      if (
        !target?.closest?.(".sidebar-header") ||
        !["transform", "opacity", "visibility"].includes(
          animation.transitionProperty,
        )
      )
        continue;
      try {
        animation.finish();
      } catch {
        /* Navigation remains usable without optional animation APIs. */
      }
    }
  }
  function onVisibility() {
    if (document.hidden) finishNavigationMotion();
  }
  function onWindowFocus(event) {
    windowFocusTime = event.timeStamp;
  }
  function onWindowBlur() {
    windowFocusTime = -Infinity;
    activatingPointer = null;
    finishNavigationMotion();
  }
  function pointerDown(event) {
    if (!event.isPrimary || event.button !== 0) return;
    // A queued press can reach the page after focus even if it started earlier.
    activatingPointer =
      !document.hasFocus() || event.timeStamp < windowFocusTime
        ? event.pointerId
        : null;
    windowFocusTime = -Infinity;
  }
  function pointerCancel(event) {
    if (event.pointerId === activatingPointer) activatingPointer = null;
  }
  const editor = document.querySelector(".workspace > .editor"),
    settings = document.getElementById("settingsPane"),
    settingsButton = document.getElementById("pageSettingsOpen"),
    tablist = settings.querySelector(".settings-tabs"),
    tabs = [...tablist.querySelectorAll("[data-settings-command]")],
    moreTab = tabs.find((tab) => tab.id === "settingsPageTab"),
    moreTablist = settings.querySelector("[data-more-settings-tabs]"),
    moreTabs = [
      ...(moreTablist?.querySelectorAll("[data-more-settings-tab]") || []),
    ];
  let activeTab = tabs[0];
  let activeMoreTab = moreTabs[0];
  const controls = (tab) => tab?.getAttribute("aria-controls");
  const settingsPage = (tab, subtab = activeMoreTab) =>
    (tab === moreTab && controls(subtab)) || controls(tab);
  const changeSidebar = (page, commit, options) =>
    WorkTimeApp.ui.rightSidebarMotion?.run(page, commit, options) ?? commit();
  const isOvertimeApplicationOpen = () =>
    editor.classList.contains("is-overtime-application-open");
  function updateSettingsButton(animate = false) {
    const overtime = isOvertimeApplicationOpen();
    const open = overtime || !settings.hidden;
    settingsButton.setAttribute(
      "aria-controls",
      overtime ? "overtimeApplication" : "settingsPane",
    );
    settingsButton.setAttribute("aria-pressed", String(open));
    settingsButton.setAttribute("aria-expanded", String(open));
    settingsButton.dataset.hintText = WorkTimeApp.i18n.t(
      overtime
        ? "overtime.close"
        : open
          ? "copy.e2ae92e1ec"
          : "copy.165118b1d4",
    );
    settingsButton.setAttribute("aria-label", settingsButton.dataset.hintText);
    settingsButton.dataset.actionHint = overtime
      ? "overtime.close"
      : open
        ? "calendarHint.closeSettings"
        : "calendarHint.settings";
    WorkTimeApp.ui.motion.setToggleIcon(
      settingsButton,
      open,
      "#icon-settings",
      animate,
    );
  }
  function hidePopovers() {
    settings.dispatchEvent(new Event("settings-tab-leave", { bubbles: true }));
    document
      .getElementById("personalSettingsPane")
      .dispatchEvent(new Event("personal-settings-close"));
  }
  function selectTab(
    tab,
    focus = false,
    animate = true,
    subtab = activeMoreTab,
  ) {
    if (tab.disabled) return;
    const commit = () => {
      if (tab !== activeTab || subtab !== activeMoreTab) hidePopovers();
      activeTab = tab;
      for (const item of tabs) {
        const selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
        document.getElementById(controls(item)).hidden = !selected;
      }
      if (tab === moreTab) {
        activeMoreTab = subtab;
        for (const item of moreTabs) {
          const selected = item === subtab;
          item.setAttribute("aria-selected", String(selected));
          item.tabIndex = selected ? 0 : -1;
          document.getElementById(controls(item)).hidden = !selected;
        }
      }
      if (focus) tab.focus({ preventScroll: true });
    };
    if (animate && !settings.hidden)
      return changeSidebar(settingsPage(tab, subtab), commit);
    commit();
  }
  function closeSettingsPanel(options = {}) {
    const { animate = true, focus = animate, after, ready, valid } = options;
    if (settings.hidden) {
      if (!isOpeningSettings()) return after?.();
    }
    if (
      !settings.dispatchEvent(
        new CustomEvent("settings-close-request", {
          cancelable: true,
          detail: { resume: () => closeSettingsPanel(options) },
        }),
      )
    )
      return false;
    const commit = () => {
      if (disposed || settings.hidden) return;
      hidePopovers();
      settings.hidden = true;
      editor.classList.remove("is-page-settings-open", "is-settings-open");
      settings.dispatchEvent(new Event("settings-closed"));
      updateSettingsButton(true);
      if (focus) settingsButton.focus({ preventScroll: true });
      after?.();
    };
    if (!animate) return commit();
    return changeSidebar("settings-closed", commit, {
      instant: !!WorkTimeApp.ui.sidebarApps?.visiblePanel,
      ready,
      valid,
    });
  }
  function openSettings(tab = activeTab, subtab = activeMoreTab, onOpen) {
    if (disposed || tab.disabled) return false;
    if (
      WorkTimeApp.ui.secondaryControllers?.deferSettings(() =>
        openSettings(tab, subtab, onOpen),
      )
    )
      return;
    const commit = ({ startTime } = {}) => {
      if (disposed) return;
      if (settings.hidden) {
        WorkTimeApp.ui.overtimeApplication?.close();
        leaveBatch();
        settings.dispatchEvent(new Event("settings-open"));
        document
          .getElementById("personalSettingsPane")
          .dispatchEvent(new Event("personal-settings-open"));
        const source =
          WorkTimeApp.ui.sidebarApps?.collapseForSettings(startTime);
        settings.hidden = false;
        editor.classList.add("is-page-settings-open", "is-settings-open");
        if (source) WorkTimeApp.ui.motion.syncEditorTitle();
        settings.dispatchEvent(new Event("settings-opened"));
        updateSettingsButton(true);
        if (window.matchMedia("(max-width: 1150px)").matches)
          editor.scrollIntoView({ block: "start" });
      }
      selectTab(tab, false, false, subtab);
    };
    const opening = changeSidebar(settingsPage(tab, subtab), commit);
    if (onOpen)
      return Promise.resolve(opening).then((opened) => {
        if (
          opened !== false &&
          !settings.hidden &&
          activeTab === tab &&
          activeMoreTab === subtab
        )
          onOpen();
        return opened;
      });
    return opening;
  }
  function isOpeningSettings() {
    const target = WorkTimeApp.ui.rightSidebarMotion?.target;
    return [...tabs, ...moreTabs].some((tab) => controls(tab) === target);
  }
  function toggleSettings() {
    if (isOvertimeApplicationOpen())
      return WorkTimeApp.ui.overtimeApplication?.close();
    if (
      WorkTimeApp.ui.rightSidebarMotion?.target === "settings-closed" ||
      (settings.hidden && !isOpeningSettings())
    )
      openSettings();
    else closeSettingsPanel();
  }
  function tabClick(event) {
    const tab = event.target.closest("[data-settings-command]");
    if (tabs.includes(tab)) selectTab(tab);
  }
  function moreTabClick(event) {
    const tab = event.target.closest("[data-more-settings-tab]");
    if (activeTab === moreTab && moreTabs.includes(tab))
      selectTab(moreTab, false, true, tab);
  }
  function moreTabKeydown(event) {
    const index = moreTabs.indexOf(event.target);
    if (index < 0) return;
    const offsets = { ArrowLeft: -1, ArrowRight: 1 };
    const next =
      event.key === "Home"
        ? moreTabs[0]
        : event.key === "End"
          ? moreTabs.at(-1)
          : moreTabs[
              (index + (offsets[event.key] ?? 0) + moreTabs.length) %
                moreTabs.length
            ];
    if (next === event.target && !["Home", "End"].includes(event.key)) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    selectTab(moreTab, false, true, next);
  }
  function selectSettingsTab(id) {
    const tab = tabs.find((item) => item.id === id);
    if (tab) return selectTab(tab);
  }
  WorkTimeApp.ui.selectSettingsTab = selectSettingsTab;
  function openPageSettingsTab(key, onOpen) {
    const subtab = moreTabs.find(
      (tab) => tab.getAttribute("data-more-settings-tab") === key,
    );
    if (moreTab) return openSettings(moreTab, subtab, onOpen);
  }
  WorkTimeApp.ui.openPageSettingsTab = openPageSettingsTab;
  const settingsButtonObserver = new window.MutationObserver(() => {
    if (
      isOvertimeApplicationOpen() !==
      (settingsButton.getAttribute("aria-controls") === "overtimeApplication")
    )
      updateSettingsButton(true);
  });
  settingsButtonObserver.observe(editor, { attributeFilter: ["class"] });
  settingsButton.addEventListener("click", toggleSettings);
  tablist.addEventListener("click", tabClick);
  moreTablist?.addEventListener("click", moreTabClick);
  moreTablist?.addEventListener("keydown", moreTabKeydown);

  selectTab(activeTab);
  function render(entries = headerStack) {
    headerStack = entries;
    const active = entries.at(-1);
    sidebar.classList.toggle("is-oa-open", !!active);
    WorkTimeApp.ui.workspaceViews.oaActions.back = active
      ? WorkTimeApp.i18n.t(
          entries.length > 1 ? "copy.e1fa5c7224" : "copy.13e491d46e",
        )
      : "";
    if (active) {
      const pane = panes.get(active.id),
        back =
          entries.length > 1
            ? WorkTimeApp.i18n.t("copy.b14f0fab76")
            : WorkTimeApp.i18n.t("copy.07fcc4d5f6");
      const close = pane.querySelector(".dialog-head [data-close]");
      if (close) {
        close.setAttribute("aria-label", back);
        close.dataset.hintText = back;
      }
      pane.querySelectorAll(".dialog-foot [data-close]").forEach((button) => {
        button.querySelector(".button-label").textContent =
          active.id === "importDialog"
            ? WorkTimeApp.i18n.t("copy.4d0b4688c7")
            : WorkTimeApp.i18n.t("copy.11d0241540");
      });
    }
  }
  function navigate(
    next,
    {
      instant = false,
      focus = null,
      restoreFocus = true,
      beforeOpen,
      destination = overview,
      startTime,
      leadingRow,
      beforeEnter,
      afterEnter,
      beforeArrival,
      onFailed,
      onCancelled,
    } = {},
  ) {
    desiredStack = next;
    const id = next.at(-1)?.id;
    const pane = panes.get(id);
    const focusOrigin = document.activeElement;
    let wasOpen = true;
    const rollback = () => {
      if (pane?.open && !wasOpen) nativeCloses.get(id).call(pane);
      render(stack);
    };
    return transition.transition({
      scope: host,
      to: pane || destination,
      startTime,
      instant,
      leadingRow,
      beforeEnter,
      onExit() {
        if (!leadingRow) render(next);
      },
      prepare() {
        if (!pane) return beforeArrival?.();
        wasOpen = pane.open;
        beforeOpen?.();
        if (!pane.open) pane.show();
        if (id === "importDialog")
          pane.dispatchEvent(new Event("sidebar-open"));
      },
      commit() {
        if (disposed) return;
        const previous = stack.at(-1)?.id;
        const removed = stack.filter(
          (entry) => !next.some((item) => item.id === entry.id),
        );
        stack.splice(0, stack.length, ...next);
        for (const entry of next) closeValues.delete(entry.id);
        // The departing real rows have finished and their page is now parked.
        // Owners may release view data without changing the exit animation.
        if (previous && previous !== id)
          panes.get(previous).dispatchEvent(new Event("sidebar-hide"));
        for (const entry of removed) {
          const removedPane = panes.get(entry.id);
          if (removedPane.open)
            nativeCloses
              .get(entry.id)
              .apply(removedPane, closeValues.get(entry.id) || []);
          closeValues.delete(entry.id);
        }
        render(next);
      },
      onEntered() {
        if (disposed) return;
        afterEnter?.();
        const focused = document.activeElement;
        if (
          !restoreFocus ||
          desiredStack !== next ||
          (focused &&
            focused !== focusOrigin &&
            focused !== document.body &&
            !sidebar.contains(focused))
        )
          return;
        const target =
          focus?.isConnected && focus.getClientRects().length
            ? focus
            : id === "importDialog"
              ? document.getElementById("pasteText")
              : pane
                ? pane.querySelector(".dialog-head h2") ||
                  pane.querySelector(".dialog-head [data-close]")
                : document.getElementById("importOpen");
        target?.focus({ preventScroll: true });
        if (window.matchMedia("(max-width: 1150px)").matches)
          sidebar.scrollIntoView({ block: "nearest" });
        pane?.dispatchEvent(new Event("sidebar-entered"));
      },
      onFailed() {
        if (desiredStack === next) desiredStack = [...stack];
        rollback();
        onFailed?.();
      },
      onCancelled({ committed }) {
        if (!committed) rollback();
        onCancelled?.();
      },
    });
  }
  function open(id, { motionDuration, beforeOpen } = {}) {
    if (id === "settingsDialog" && !disposed) {
      openSettings(document.getElementById("settingsWorkTab"));
      return true;
    }
    WorkTimeApp.ui.overtimeApplication?.close();
    if (!panes.has(id) || disposed || agendaRequested || oaEntry.hidden)
      return false;
    const index = desiredStack.findIndex((entry) => entry.id === id);
    if (index >= 0 && index === desiredStack.length - 1) {
      const alreadyEntered =
        headerStack === desiredStack && stack.at(-1) === desiredStack[index];
      if (motionDuration === 0) finishNavigationMotion();
      if (alreadyEntered) beforeOpen?.();
      return true;
    }
    const next =
      index >= 0
        ? desiredStack.slice(0, index + 1)
        : [...desiredStack, { id, trigger: document.activeElement }];
    const instant = motionDuration === 0;
    if (instant) {
      sidebar.classList.add("sidebar-navigation-instant");
      void sidebar.offsetWidth;
    }
    try {
      navigate(next, { instant, beforeOpen });
      if (instant) {
        void sidebar.offsetWidth;
        finishNavigationMotion();
      }
      return true;
    } finally {
      if (instant) {
        sidebar.classList.remove("sidebar-navigation-instant");
        void sidebar.offsetWidth;
      }
    }
  }
  function closeImport({ animate = true, restoreFocus = true } = {}) {
    if (disposed || !desiredStack.length) return;
    navigate([], { instant: !animate, restoreFocus });
  }
  function showAgendaSidebar(
    page,
    { instant = false, handoff, startTime } = {},
  ) {
    if (disposed) return;
    const agenda = Boolean(page);
    agendaRequested = agenda;
    const previousFocus = document.activeElement;
    if (
      host.contains(document.activeElement) ||
      (agenda && oaEntry.contains(document.activeElement))
    )
      WorkTimeApp.ui.workspaceViews.focusMenu();
    const focusAfterHandoff = document.activeElement;
    if (agenda) oaEntry.inert = true;
    return navigate([], {
      destination: page || overview,
      startTime,
      leadingRow: oaEntry,
      instant,
      restoreFocus: false,
      beforeArrival:
        handoff &&
        (() =>
          handoff.then((committed) => {
            if (!committed) throw Error("Agenda switch cancelled");
          })),
      onFailed() {
        if (agendaRequested !== agenda) return;
        agendaRequested = oaEntry.hidden;
        oaEntry.inert = agendaRequested;
        if (
          !agendaRequested &&
          previousFocus?.isConnected &&
          !sidebar.contains(document.activeElement) &&
          document.activeElement === focusAfterHandoff
        )
          previousFocus.focus({ preventScroll: true });
      },
      beforeEnter() {
        // Keep the outgoing rows at their measured height until they leave.
        oaEntry.hidden = agenda;
        oaEntry.setAttribute("aria-hidden", String(agenda));
      },
      afterEnter() {
        oaEntry.inert = agenda || agendaRequested;
      },
      onCancelled() {
        oaEntry.inert = oaEntry.hidden || agendaRequested;
      },
    });
  }
  function clickOutside(event) {
    if (event.detail > 0) {
      const activating =
        activatingPointer !== null &&
        (event.pointerId == null || event.pointerId === activatingPointer);
      if (activating) activatingPointer = null;
      if (activating || !document.hasFocus()) return;
    }
    const active = desiredStack.at(-1);
    const { target } = event;
    if (!active || !(workMain?.contains(target) || editor.contains(target)))
      return;
    const records = WorkTimeApp.ui.importRecords;
    if (
      records?.historyAction &&
      (records.historyAction.fromDetail
        ? active.id === "sourceDialog"
        : active.id === "importDialog" && records.historyMode)
    ) {
      if (target.closest?.("#deleteImportDialog, #importHistoryAction")) return;
      // Consume the dismissal click before it reaches the page behind the modal.
      event.preventDefault();
      event.stopImmediatePropagation();
      records.cancelHistoryAction?.();
      return;
    }
    if (sidebar.contains(target) || target.closest?.("#sourceOpen")) return;
    closeImport({ restoreFocus: false });
  }
  function closed(event) {
    if (disposed || event.target.open) return;
    const index = desiredStack.findIndex(
      (entry) => entry.id === event.target.id,
    );
    if (index >= 0)
      navigate(desiredStack.slice(0, index), {
        focus: desiredStack[index].trigger,
      });
  }
  function keydown(event) {
    if (event.defaultPrevented) return;
    const records = WorkTimeApp.ui.importRecords;
    if (
      event.key === "Escape" &&
      desiredStack.at(-1)?.id === "sourceDialog" &&
      records?.historyAction?.fromDetail
    ) {
      event.preventDefault();
      records.cancelHistoryAction?.();
      return;
    }
    if (
      event.key === "Escape" &&
      (WorkTimeApp.ui.workspaceViews.timeTemplateDialog?.open ||
        document.querySelector("#topPetDialog:not([inert])"))
    )
      return;
    if (
      event.key === "Escape" &&
      !settings.hidden &&
      !document.querySelector("dialog:modal")
    ) {
      event.preventDefault();
      closeSettingsPanel();
      return;
    }
    if (
      event.key === "Escape" &&
      desiredStack.length &&
      !document.querySelector("dialog:modal")
    ) {
      event.preventDefault();
      const entry = desiredStack.at(-1);
      navigate(desiredStack.slice(0, -1), { focus: entry.trigger });
    }
  }
  function dispose() {
    document.removeEventListener("worktime:languagechange", refreshLanguage);
    if (disposed) return;
    disposed = true;
    transition.dispose();
    scrollbars?.dispose();
    settingsButtonObserver.disconnect();
    if (WorkTimeApp.ui.sidebarTransition === transition)
      delete WorkTimeApp.ui.sidebarTransition;
    if (WorkTimeApp.ui.revealSidebarRows === transition.revealRows)
      delete WorkTimeApp.ui.revealSidebarRows;
    settingsButton.removeEventListener("click", toggleSettings);
    tablist.removeEventListener("click", tabClick);
    moreTablist?.removeEventListener("click", moreTabClick);
    moreTablist?.removeEventListener("keydown", moreTabKeydown);
    if (WorkTimeApp.ui.selectSettingsTab === selectSettingsTab)
      delete WorkTimeApp.ui.selectSettingsTab;
    if (WorkTimeApp.ui.openPageSettingsTab === openPageSettingsTab)
      delete WorkTimeApp.ui.openPageSettingsTab;

    WorkTimeApp.ui.motion?.stop(editor);
    hidePopovers();
    settings.hidden = true;
    editor.classList.remove("is-page-settings-open", "is-settings-open");
    updateSettingsButton();
    document.removeEventListener("pointerdown", pointerDown, true);
    document.removeEventListener("pointercancel", pointerCancel, true);
    document.removeEventListener("click", clickOutside, true);
    document.removeEventListener("keydown", keydown);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("focus", onWindowFocus);
    window.removeEventListener("blur", onWindowBlur);
    document
      .getElementById("importOpen")
      .removeEventListener("click", returnFromHeader, true);
    for (const [id, pane] of panes) {
      pane.removeEventListener("close", closed);
      const descriptor = closeDescriptors.get(id);
      if (descriptor) Object.defineProperty(pane, "close", descriptor);
      else delete pane.close;
    }
    stack.length = 0;
  }
  for (const [id, pane] of panes) {
    nativeCloses.set(id, pane.close);
    closeDescriptors.set(id, Object.getOwnPropertyDescriptor(pane, "close"));
    // Keep the live page intact until its real rows finish leaving.
    pane.close = function (...args) {
      const index = desiredStack.findIndex((entry) => entry.id === id);
      if (this !== pane || disposed || index < 0)
        return nativeCloses.get(id).apply(this, args);
      closeValues.set(id, args);
      navigate(desiredStack.slice(0, index), {
        focus: desiredStack[index].trigger,
      });
    };
    pane.addEventListener("close", closed);
  }
  function returnFromHeader(event) {
    if (!desiredStack.length) return;
    event.stopImmediatePropagation();
    const entry = desiredStack.at(-1);
    navigate(desiredStack.slice(0, -1), { focus: entry.trigger });
  }
  document
    .getElementById("importOpen")
    .addEventListener("click", returnFromHeader, true);
  document.addEventListener("pointerdown", pointerDown, true);
  document.addEventListener("pointercancel", pointerCancel, true);
  document.addEventListener("click", clickOutside, true);
  document.addEventListener("keydown", keydown);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", onWindowFocus);
  window.addEventListener("blur", onWindowBlur);
  function refreshLanguage() {
    render();
    updateSettingsButton();
  }
  document.addEventListener("worktime:languagechange", refreshLanguage);
  return {
    open,
    closeImport,
    showAgendaSidebar,
    dispose,
    closeSettings: closeSettingsPanel,
    finishNavigationMotion,
  };
};
