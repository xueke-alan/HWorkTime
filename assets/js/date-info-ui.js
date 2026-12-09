(function (g) {
  "use strict";
  const events = WorkTimeApp.ui.createEventScope();
  const icons = {
    clock: "clock",
    notifications: "notifications",
    history: "history",
    sun: "sun",
    cloud: "cloud",
    calendar: "calendar",
  };
  const tabStorageKey = "worktime.dateInfo.activeTab";
  const { isDevelopmentEnabled } = WorkTimeApp;
  let date = "",
    active = "notifications",
    tabController = null;
  try {
    active = localStorage.getItem(tabStorageKey) || active;
  } catch {}
  if (active === "pocket-pet" || active === "game-zoo-ranch") active = "games";
  const toolIds = ["typing", "vocabulary"];
  const developmentIds = ["reader", "typing"];
  const appIds = ["reader", ...toolIds, "games", "music"];
  const restoreMusic = active === "music";
  if (restoreMusic) active = "notifications";
  let previousMusicView = "notifications";
  if (active === "reader" || toolIds.includes(active)) active = "tools";
  function rememberTab() {
    try {
      localStorage.setItem(
        tabStorageKey,
        active === "game-zoo-ranch"
          ? "games"
          : active === "reader" || toolIds.includes(active)
            ? "tools"
            : active,
      );
    } catch {}
  }
  const notices = document.getElementById("editorInfo"),
    bar = document.querySelector(".editor .notification-tabs"),
    area = document.querySelector(".date-info-area"),
    panel = document.getElementById("dateInfoPanel");
  const editor = bar.closest(".editor");

  bar.setAttribute("aria-label", WorkTimeApp.i18n.t("copy.b0f0d53b40"));
  WorkTimeApp.services.dateInfo.register({
    id: "notifications",
    label: WorkTimeApp.i18n.t("copy.7a66c0d036"),
    icon: "notifications",
    getContent: () => ({ title: WorkTimeApp.i18n.t("copy.7a66c0d036") }),
  });
  function node(tag, text, cls) {
    const e = WorkTimeApp.ui.native.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  const defaultDateView = "festivals";
  const dateViews = [defaultDateView, "history", "almanac"];
  const gamesPanel = node("section", undefined, "games-panel");
  gamesPanel.id = "gamesPanel";
  gamesPanel.hidden = true;
  gamesPanel.setAttribute("role", "tabpanel");
  gamesPanel.setAttribute("aria-labelledby", "date-tab-games");
  panel.after(gamesPanel);
  const musicPanel = node("section", undefined, "music-panel media-mini-panel");
  musicPanel.id = "musicPanel";
  musicPanel.hidden = true;
  musicPanel.setAttribute("role", "tabpanel");
  musicPanel.setAttribute("aria-labelledby", "musicOpen");
  gamesPanel.after(musicPanel);
  function showSidebarApp(id, sidebar, instant, direct) {
    const standalone = sidebar && !editor.classList.contains("agenda-sidebar");
    const closing = standalone && WorkTimeApp.ui.overtimeApplication?.close();
    if (direct) {
      const commit = () => {
        navigate(
          id,
          standalone ? undefined : () => requestAuxiliary(direct.tab, true),
          { instant: true },
        );
        direct.mount();
      };
      const show = () =>
        changeDirectSidebar(direct.panel.id, commit, {
          instant: instant || !standalone,
          element: direct.panel,
          valid: direct.valid,
        });
      return closing
        ? Promise.resolve(closing).then((closed) => closed !== false && show())
        : show();
    }
    const shown = navigate(
      id,
      standalone ? undefined : () => requestAuxiliary("tools", true),
      { instant },
    );
    return closing ? Promise.all([closing, shown]) : shown;
  }
  function changeDirectSidebar(page, commit, options) {
    if (options.instant || !WorkTimeApp.ui.rightSidebarMotion) {
      if (!options.valid()) return false;
      commit();
      if (options.syncHeading !== false)
        WorkTimeApp.ui.motion?.syncEditorTitle();
      return true;
    }
    return WorkTimeApp.ui.rightSidebarMotion.run(page, commit, {
      ...options,
      waitForEnter: true,
    });
  }
  const sidebarApps = (WorkTimeApp.ui.sidebarApps =
    WorkTimeApp.ui.createSidebarApps({
      editor,
      area,
      current: () => active,
      show: showSidebarApp,
      hide(
        id,
        { focus, instant, settings, syncHeading, reopenDrawer },
        direct,
      ) {
        if (disposed || (active !== id && functionTabMotion?.target !== id))
          return;
        if (direct) {
          const origin = document.activeElement;
          const leaving = changeDirectSidebar(
            direct.tab,
            () => {
              navigate(
                direct.tab,
                reopenDrawer
                  ? () => requestAuxiliary(direct.tab, true)
                  : undefined,
                { instant: true },
              );
            },
            {
              instant:
                instant ||
                settings ||
                editor.classList.contains("agenda-sidebar"),
              valid: () => !disposed && active === id,
              syncHeading,
            },
          );
          return Promise.resolve(leaving).then((left) => {
            if (
              left &&
              focus &&
              active === direct.tab &&
              (document.activeElement === origin ||
                document.activeElement === document.body)
            )
              direct.focusReturn?.();
            return left;
          });
        }
        return navigate(
          "tools",
          focus ? () => directory.focus(id + "Open") : undefined,
          { instant },
        );
      },
      slots: {
        reader: {
          mini: "readerPanel",
          panel: "readerSidebarPanel",
          miniClass: "media-mini-panel",
          panelClass: "sidebar-app-padded",
        },
        vocabulary: {
          mini: "vocabularyMiniPanel",
          panel: "vocabularyPanel",
          miniClass: "vocabulary-panel is-mini",
          panelClass: "vocabulary-panel",
        },
        "game-zoo-ranch": {
          panel: "zooRanchPanel",
          panelClass: "sidebar-app-padded zoo-ranch-panel",
          tab: "games",
        },
      },
    }));
  const typingPanel = node("section", undefined, "typing-panel");
  typingPanel.id = "typingPanel";
  typingPanel.hidden = true;
  typingPanel.setAttribute("role", "tabpanel");
  typingPanel.setAttribute("aria-labelledby", "typingOpen");
  const toolsPanel = node("section", undefined, "tools-panel");
  toolsPanel.id = "toolsPanel";
  toolsPanel.hidden = true;
  toolsPanel.setAttribute("role", "tabpanel");
  toolsPanel.setAttribute("aria-labelledby", "date-tab-tools");
  gamesPanel.after(toolsPanel);
  const toolEntries = appIds.map((id) => {
    const standalone = id === "reader" || toolIds.includes(id);
    const label = standalone
      ? "tools." + id
      : id === "games"
        ? "games.tab"
        : "media.music.title";
    return {
      id,
      trigger: id + (standalone ? "Open" : "ToolOpen"),
      label,
      description: standalone ? label + "Description" : label,
      development: developmentIds.includes(id),
    };
  });
  const directory = WorkTimeApp.ui.mountToolDirectory(
    toolsPanel,
    toolEntries,
    (id) => {
      if (developmentIds.includes(id) && !isDevelopmentEnabled()) return;
      if (id === "vocabulary") WorkTimeApp.ui.vocabulary.open({ mini: true });
      else if (id === "reader" || toolIds.includes(id))
        WorkTimeApp.ui[id].open();
      else WorkTimeApp.ui.dateInfo.selectTab(id);
    },
  );
  toolsPanel.append(typingPanel);
  typingPanel.removeAttribute("role");
  typingPanel.setAttribute("aria-labelledby", "date-tab-tools");
  const functionSurfaces = () =>
    [...area.children].filter(
      (element) =>
        element.id !== "agendaDrawerGrip" &&
        element.id !== "agendaDrawerContentBorder",
    );
  function showToolsPanel(focusId) {
    if (disposed) return;
    navigate("tools", () => {
      requestAuxiliary("tools", true);
      if (toolIds.includes(focusId)) directory.focus(focusId + "Open");
    });
  }
  function refreshTools() {
    directory.refresh(active, isDevelopmentEnabled());
  }
  let selectedDateView = dateViews.includes(active) ? active : defaultDateView;
  const dateHeader = node("div", undefined, "date-context-header");
  const dateHeading = node("time", "", "date-context-date");
  const dateSwitch = node("div", undefined, "date-context-switch");
  const historyTimeline = node("div", undefined, "history-timeline-host");
  let disposeAlmanacLayout = null;
  let dateInfoMotion = null;
  let almanacMotion = null;
  let renderedAlmanacKey = null;
  let dateContentKey = null;
  let functionTabMotion = null;
  let dateViewMotion = null;
  let functionTabOrder = [];
  let navigationRevision = 0;
  const functionTab = (id) =>
    id === "game-zoo-ranch"
      ? "games"
      : id === "reader" || toolIds.includes(id)
        ? "tools"
        : dateViews.includes(id)
          ? "history"
          : id;
  const motionKey = (id) => (sidebarApps.mode(id) ? id : functionTab(id));
  function drawerIsCollapsed() {
    return (
      editor.classList.contains("agenda-sidebar") &&
      (!editor.classList.contains("agenda-auxiliary-open") ||
        editor.classList.contains("agenda-auxiliary-closing"))
    );
  }
  function requestAuxiliary(id, open) {
    return editor.dispatchEvent(
      new CustomEvent("worktime:auxiliaryrequest", {
        cancelable: true,
        detail: { id, open },
      }),
    );
  }
  function navigate(id, afterRender, { instant = false } = {}) {
    if (disposed) return;
    navigationRevision++;
    sidebarApps.leaveFor(id);
    const skipTabMotion =
      instant || drawerIsCollapsed() || WorkTimeApp.i18n.changing;
    const commit = () => {
      if (disposed) return;
      if (id === "music" && active !== "music") previousMusicView = active;
      active = id;
      if (dateViews.includes(id)) selectedDateView = id;
      rememberTab();
      render();
      afterRender?.();
    };
    if (!date || !functionTabMotion) {
      commit();
      return;
    }
    if (
      dateViews.includes(active) &&
      dateViews.includes(id) &&
      dateViewMotion &&
      !functionTabMotion.running
    ) {
      dateViewMotion.request({
        key: id,
        order: dateViews,
        instant: skipTabMotion,
        commit,
      });
      return dateViewMotion.whenIdle();
    }
    dateViewMotion?.finish();
    functionTabMotion.request({
      key: motionKey(id),
      order: functionTabOrder,
      position: functionTab,
      instant: skipTabMotion,
      commit,
    });
    tabController?.select(functionTab(functionTabMotion.target));
    return functionTabMotion.whenIdle();
  }
  function syncDateDisplay() {
    WorkTimeApp.ui.workspaceViews.DateInfoDisplay(dateSwitch, {
      showAlmanac: !!WorkTimeApp.i18n.config.almanac,
      value: selectedDateView,
      getValue: () => dateViewMotion?.target ?? selectedDateView,
      onChange(value) {
        return navigate(value, () => {
          panel.scrollTop = 0;
        });
      },
    });
  }
  dateHeader.append(dateHeading, dateSwitch);
  dateHeader.hidden = true;
  panel.before(dateHeader);
  function link(text, url) {
    const e = node("a", text);
    try {
      const u = new URL(url);
      if (u.protocol !== "https:") return node("span", text);
      if (u.hostname === "zh.wikipedia.org") {
        u.pathname = u.pathname.replace("/wiki/", "/zh-cn/");
        u.searchParams.set("variant", "zh-cn");
      }
      e.href = u.href;
      e.target = "_blank";
      e.rel = "noreferrer";
      return e;
    } catch {
      return node("span", text);
    }
  }
  let visibleAlerts = new Map(),
    translatingAlerts = false;
  function updateNotificationBadge() {
    const button = document.getElementById("date-tab-notifications");
    if (!button) return;
    const items = [...notices.querySelectorAll(".info-notification")].filter(
      (item) => {
        for (let e = item; e && e !== notices; e = e.parentElement) {
          if (
            e.hidden ||
            e.classList.contains("hidden") ||
            e.classList.contains("notification-dismissed")
          )
            return false;
        }
        return true;
      },
    );
    const currentAlerts = new Map(
      items
        .filter(
          (item) =>
            item.classList.contains("tone-warning") ||
            item.classList.contains("tone-error"),
        )
        .map((item) => [
          item,
          (item.classList.contains("tone-error") ? "error:" : "warning:") +
            (
              item.querySelector(".notification-body")?.textContent || ""
            ).trim(),
        ]),
    );
    const hasNewAlert = [...currentAlerts].some(
      ([item, signature]) => visibleAlerts.get(item) !== signature,
    );
    visibleAlerts = currentAlerts;
    // Startup notices establish the baseline without replacing the saved tab.
    const firstScreenReady =
      document.documentElement.dataset.appState === "ready" &&
      !document.documentElement.classList.contains("app-loading");
    if (
      firstScreenReady &&
      hasNewAlert &&
      !translatingAlerts &&
      active !== "notifications"
    ) {
      dateViewMotion?.finish();
      active = "notifications";
      render();
      notices.scrollTop = 0;
    }
    const tone = items.some((e) => e.classList.contains("tone-error"))
      ? "error"
      : items.some((e) => e.classList.contains("tone-warning"))
        ? "warning"
        : "";
    let badge = button.querySelector(".notification-badge");
    if (tone) {
      if (!badge) {
        badge = node("span", undefined, "notification-badge");
        badge.setAttribute("aria-hidden", "true");
        button.append(badge);
      }
      badge.dataset.tone = tone;
    } else badge?.remove();
    button.setAttribute(
      "aria-label",
      tone
        ? WorkTimeApp.i18n.t("copy.c08754e8f2") +
            (tone === "error"
              ? WorkTimeApp.i18n.t("copy.b859c7be75")
              : WorkTimeApp.i18n.t("copy.81944e48a3")) +
            "）"
        : WorkTimeApp.i18n.t("copy.7a66c0d036"),
    );
  }
  const badgeObserver = new MutationObserver(updateNotificationBadge);
  let renderedView = null,
    countdownNodes = null,
    timer = null,
    disposed = true,
    unsubscribeWeather = null;
  const focusButton = node("button", undefined, "countdown-focus-toggle");
  focusButton.type = "button";
  focusButton.id = "countdownFocusToggle";
  const countdownFocus = WorkTimeApp.ui.createCountdownFocus({
    panel,
    button: focusButton,
    onChange: updateFocusButton,
  });
  function updateFocusButton() {
    const label = countdownFocus.isOpen
      ? WorkTimeApp.i18n.t("copy.f4489cd631")
      : WorkTimeApp.i18n.t("copy.a34e15168a");
    focusButton.dataset.hintText = label;
    focusButton.setAttribute("aria-label", label);
    focusButton.setAttribute("aria-pressed", String(countdownFocus.isOpen));
    focusButton.innerHTML = WorkTimeApp.ui
      .createElements(document)
      .icon(countdownFocus.isOpen ? "minus" : "window-maximize");
  }
  updateFocusButton();
  function exitCountdownFocus(restoreFocus = true) {
    countdownFocus.close({ animate: restoreFocus, restoreFocus });
  }
  function toggleCountdownFocus() {
    if (disposed || active !== "countdown") return;
    countdownFocus.toggle();
  }
  function onFocusKeydown(event) {
    if (event.target.closest?.("#musicDialog")) return;
    if (!countdownFocus.isOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      exitCountdownFocus();
    } else if (event.key === "Tab") {
      event.preventDefault();
      focusButton.focus({ preventScroll: true });
    }
  }
  function synchronizeTimer() {
    clearTimeout(timer);
    timer = null;
    panel.classList.toggle(
      "countdown-paused",
      disposed || active !== "countdown" || document.hidden,
    );
    if (!disposed && date && active === "countdown" && !document.hidden)
      timer = setTimeout(tickCountdown, 1000 - (Date.now() % 1000));
  }
  function tickCountdown() {
    if (disposed || document.hidden || active !== "countdown") {
      synchronizeTimer();
      return;
    }
    const content = WorkTimeApp.services.dateInfo.getContent(active, date);
    if (content?.ok && content.countdown) {
      renderCountdown(content.countdown);
      synchronizeTimer();
    } else render();
  }
  function renderCountdown(value) {
    if (!countdownNodes || countdownNodes.box.parentElement !== panel) {
      const box = node("div", undefined, "work-countdown"),
        message = node("p", undefined, "countdown-message"),
        time = node("strong", undefined, "countdown-time"),
        end = node("p", undefined, "countdown-end");
      const restIcon = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
      );
      restIcon.classList.add("countdown-rest-icon");
      restIcon.setAttribute("viewBox", "0 0 96 96");
      restIcon.setAttribute("aria-hidden", "true");
      restIcon.setAttribute("focusable", "false");
      restIcon.innerHTML =
        '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M70 44h7a11 11 0 0 1 0 22H67"/><path d="M22 43h48l-3 23a18 18 0 0 1-18 16h-6a18 18 0 0 1-18-16Z" fill="currentColor" fill-opacity=".2"/><ellipse cx="46" cy="43" rx="24" ry="5"/><path d="M15 86h63"/><g class="countdown-rest-steam"><path d="M34 30c-10-10 10-13 0-24M48 28c-10-10 10-13 0-24M62 30c-10-10 10-13 0-24"/></g></g>';
      const doneIcon = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
      );
      doneIcon.classList.add("countdown-done-icon");
      doneIcon.setAttribute("viewBox", "0 0 64 64");
      doneIcon.setAttribute("aria-hidden", "true");
      doneIcon.setAttribute("focusable", "false");
      doneIcon.innerHTML =
        '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 40a14 14 0 0 1 28 0M8 40h48M16 48h32M24 55h16M32 10v7M11 20l5 5M53 20l-5 5M5 32h6M53 32h6"/></g>';
      panel.replaceChildren(focusButton, box);
      box.append(restIcon, doneIcon);
      box.append(message, time, end);
      countdownNodes = { box, message, time, end };
    }
    const { box, message, time, end } = countdownNodes;
    box.classList.toggle("is-rest", value.status === "rest");
    panel.classList.toggle("countdown-done", value.status === "done");
    for (const [element, text] of [
      [message, value.message],
      [end, value.detail || ""],
    ]) {
      if (element.textContent !== text) element.textContent = text;
    }
    WorkTimeApp.ui.numbers.set(time, value.time || null, {
      placeholder: "",
      animateInitial: false,
    });
    for (const [element, visible] of [
      [time, !!value.time],
      [end, !!value.detail],
    ]) {
      element.hidden = !visible;
      element.classList.toggle("hidden", !visible);
    }
  }
  function render({ dateReady = false } = {}) {
    // Restored weather/countdown tabs can notify before the editor supplies its
    // first selected date. Wait for setDate rather than formatting an empty date.
    if (disposed || !date) return;
    const sidebarView = !!sidebarApps.expanded;
    const drawerLayoutChanged =
      area.classList.contains("has-sidebar-view") !== sidebarView;
    area.classList.toggle("has-sidebar-view", sidebarView);
    sidebarApps.render();
    if (active === "almanac" && !WorkTimeApp.i18n.config.almanac)
      active = selectedDateView = defaultDateView;
    if (active !== "countdown") exitCountdownFocus(false);
    synchronizeTimer();
    renderedView = active;
    tabController?.select(functionTab(functionTabMotion?.target ?? active));
    notices.hidden = active !== "notifications";
    panel.hidden =
      active === "notifications" ||
      active === "tools" ||
      active === "games" ||
      active === "game-zoo-ranch" ||
      active === "music" ||
      active === "reader" ||
      active === "typing" ||
      active === "vocabulary";
    toolsPanel.hidden = active !== "tools" && active !== "typing";
    refreshTools();
    gamesPanel.hidden = active !== "games";
    musicPanel.hidden = active !== "music";
    typingPanel.hidden = active !== "typing";
    const grouped = dateViews.includes(active);
    dateHeader.hidden = !grouped;
    area.classList.toggle("has-date-context", grouped);
    const headingText =
      WorkTimeApp.i18n.language !== "zh-CN"
        ? WorkTimeApp.i18n.date(date)
        : date;
    WorkTimeApp.ui.numbers.set(dateHeading, headingText, {
      animateInitial: false,
      animateWhole: false,
      preserveText: true,
    });
    dateHeading.dateTime = date;
    syncDateDisplay();
    area.classList.toggle("has-date-info", active !== "notifications");
    WorkTimeApp.services.weather?.setDemand("details", active === "weather");
    WorkTimeApp.ui.music.refresh();
    WorkTimeApp.ui.reader.refresh();
    WorkTimeApp.ui.typing.refresh();
    WorkTimeApp.ui.vocabulary.refresh();
    if (drawerLayoutChanged && editor.classList.contains("agenda-sidebar"))
      editor.dispatchEvent(new Event("worktime:auxiliarylayout"));
    const language = WorkTimeApp.i18n.language;
    const key = grouped ? `${active}:${date}:${language}` : null;
    if (key && key === dateContentKey && !dateReady) return;
    dateContentKey = key;
    const tabAnimating = functionTabMotion?.running || dateViewMotion?.running;
    const almanacKey = active === "almanac" ? `${date}:${language}` : null;
    const previousAlmanac =
      almanacKey &&
      renderedAlmanacKey?.endsWith(`:${language}`) &&
      almanacKey !== renderedAlmanacKey &&
      !tabAnimating
        ? almanacMotion?.capture()
        : null;
    if (!previousAlmanac) almanacMotion?.cancel();
    renderedAlmanacKey = null;
    const contentMotion = dateInfoMotion?.begin(key, {
      animateEntry: dateReady && !tabAnimating,
    });
    if (
      active === "notifications" ||
      active === "tools" ||
      active === "games" ||
      active === "game-zoo-ranch" ||
      active === "music" ||
      active === "reader" ||
      active === "typing" ||
      active === "vocabulary"
    )
      return;
    // Unmount the React timeline before a controller replaces panel children.
    WorkTimeApp.ui.workspaceViews.dispose(historyTimeline);
    disposeAlmanacLayout?.();
    disposeAlmanacLayout = null;
    panel.setAttribute(
      "aria-labelledby",
      grouped ? "dateContextView" : "date-tab-" + active,
    );
    panel.classList.toggle("countdown-panel", active === "countdown");
    panel.classList.toggle("almanac-panel", active === "almanac");
    panel.classList.toggle("festivals-panel", active === "festivals");
    panel.classList.toggle("weather-panel", active === "weather");
    const needsLunar =
      ["almanac", "festivals"].includes(active) &&
      (!g.Solar ||
        !WorkTimeApp.data.dateInfo.festivals.length ||
        !WorkTimeApp.data.dateInfo.internationalByDate);
    if (
      needsLunar ||
      (!dateReady &&
        active === "history" &&
        !WorkTimeApp.services.dateInfo.historyData()[date.slice(5)])
    ) {
      const requestedView = active;
      const current = () =>
        !disposed &&
        contentMotion.current() &&
        `${active}:${date}:${WorkTimeApp.i18n.language}` === key;
      async function waitForNavigation() {
        if (
          functionTabMotion?.running &&
          functionTabMotion.target !== motionKey(requestedView)
        )
          await functionTabMotion.whenIdle();
        if (dateViewMotion?.running && dateViewMotion.target !== requestedView)
          await dateViewMotion.whenIdle();
      }
      contentMotion.loading(active, WorkTimeApp.i18n.t("copy.087b32dc6e"));
      (needsLunar
        ? WorkTimeApp.services.dateInfo.loadLunar()
        : WorkTimeApp.services.dateInfo.loadHistory(date)
      ).then(
        async () => {
          await waitForNavigation();
          if (current()) render({ dateReady: true });
        },
        async (error) => {
          await waitForNavigation();
          if (!current()) return;
          const retry = node(
            "button",
            WorkTimeApp.i18n.t("copy.e2d53a6d3a"),
            "ui-button",
          );
          retry.type = "button";
          retry.addEventListener(
            "click",
            () => {
              dateContentKey = null;
              render();
            },
            { once: true },
          );
          panel.replaceChildren(
            node(
              "p",
              WorkTimeApp.i18n.message(error.message),
              "date-info-empty",
            ),
            retry,
          );
          contentMotion.ready();
        },
      );
      return;
    }
    const c = WorkTimeApp.services.dateInfo.getContent(active, date) || {
      ok: false,
      title: WorkTimeApp.i18n.t("copy.b0f0d53b40"),
      message: WorkTimeApp.i18n.t("copy.e275fbb4fd"),
    };
    if (c.ok && c.weather) {
      countdownNodes = null;
      WorkTimeApp.ui.weather?.render(panel, c.weather);
      return;
    }
    if (c.ok && c.countdown) {
      renderCountdown(c.countdown);
      return;
    }
    countdownNodes = null;
    panel.replaceChildren();
    if (!grouped && active !== "countdown")
      panel.append(node("p", c.date || date, "date-info-date"));
    if (!c.ok) {
      panel.append(node("p", c.message, "date-info-empty"));
      contentMotion.ready();
      return;
    }
    if (c.events) {
      if (!c.events.length) panel.append(node("p", c.empty, "date-info-empty"));
      else {
        panel.append(historyTimeline);
        WorkTimeApp.ui.workspaceViews.HistoryTimeline(historyTimeline, {
          events: c.events,
        });
      }
    }
    if (c.almanac) {
      const values = Object.fromEntries(c.rows),
        sheet = node("div", undefined, "almanac-sheet"),
        head = node("div", undefined, "almanac-heading"),
        header = node("div", undefined, "almanac-header");
      head.append(
        node("span", c.almanac.month, "almanac-date-text"),
        node("span", c.almanac.day, "almanac-date-text"),
      );
      const cycle = node("p", undefined, "almanac-cycle"),
        cycleParts = values[WorkTimeApp.i18n.message("干支")]
          .trim()
          .split(/\s+/);
      cycle.append(
        node("span", cycleParts.slice(0, 2).join(" ")),
        node(
          "span",
          cycleParts.slice(2).join(" ") +
            WorkTimeApp.i18n.t("copy.da73db7bf1") +
            values[WorkTimeApp.i18n.message("生肖")],
        ),
      );
      header.append(head, cycle);
      sheet.append(header);
      const grid = node("div", undefined, "almanac-guidance");
      for (const key of ["宜", "忌"]) {
        const column = node(
          "section",
          undefined,
          "almanac-column " + (key === "宜" ? "auspicious" : "avoid"),
        );
        column.setAttribute("aria-label", WorkTimeApp.i18n.message(key));
        const watermark = node("span", undefined, "almanac-watermark");
        watermark.append(
          node("span", WorkTimeApp.i18n.message(key), "almanac-watermark-text"),
        );
        watermark.setAttribute("aria-hidden", "true");
        const activities = node("p", undefined, "almanac-activities");
        for (const text of values[WorkTimeApp.i18n.message(key)].split("、"))
          activities.append(node("span", text));
        column.append(watermark, activities);
        grid.append(column);
      }
      const divider = node("span", undefined, "almanac-divider");
      divider.setAttribute("aria-hidden", "true");
      grid.append(divider);
      const footer = node("div", undefined, "almanac-footer");
      footer.append(
        node(
          "p",
          WorkTimeApp.i18n.t("copy.e429a897c5") +
            values[WorkTimeApp.i18n.message("冲煞")],
          "almanac-clash",
        ),
      );
      const details = node("div", undefined, "almanac-details");
      for (const [label, value] of c.almanac.details || [])
        details.append(node("span", label + " " + value));
      footer.append(details);
      sheet.append(grid, footer);
      panel.append(sheet);
      disposeAlmanacLayout =
        WorkTimeApp.ui.workspaceViews.mountAlmanacLayout(grid);
    } else if (c.sections) {
      // Keep the compact solar-term block above the variable-length observances.
      const sections = [...c.sections].sort(
        (a, b) => Number(b.kind === "terms") - Number(a.kind === "terms"),
      );
      for (const section of sections) {
        const block = node("section", undefined, "festival-section");
        block.setAttribute("aria-label", section.label);
        if (section.kind) block.classList.add("festival-" + section.kind);
        block.append(node("h3", section.label, "festival-label"));
        if (section.text)
          block.append(node("p", section.text, "festival-content"));
        if (section.rows) {
          const dl = node("dl", undefined, "date-info-rows");
          for (const [label, value] of section.rows) {
            const details = node("dd");
            const term =
              section.kind === "terms" &&
              value.match(/^(.*?)\s*·\s*(\d{4}-\d{2}-\d{2})$/);
            if (term) {
              const date = node("time", term[2], "festival-term-date");
              date.dateTime = term[2];
              details.append(node("span", term[1], "festival-term-name"), date);
            } else details.textContent = value;
            dl.append(node("dt", label), details);
          }
          block.append(dl);
        }
        if (section.links) {
          const list = node("p", undefined, "festival-links");
          if (!section.links.length) list.textContent = section.empty;
          for (const item of section.links) {
            list.append(link(item.text, item.url));
          }
          block.append(list);
        }
        panel.append(block);
      }
    } else if (c.rows) {
      const dl = node("dl", undefined, "date-info-rows");
      for (const [label, value] of c.rows)
        dl.append(node("dt", label), node("dd", value));
      panel.append(dl);
    }
    if (c.events) {
      if (
        WorkTimeApp.i18n.config.history === "en" &&
        WorkTimeApp.i18n.language !== "en"
      ) {
        panel.prepend(
          node(
            "p",
            WorkTimeApp.i18n.t("history.languageNote"),
            "date-info-empty history-language-note",
          ),
        );
        for (const text of panel.querySelectorAll(".history-event p"))
          text.lang = "en";
      }
      const source = node(
        "p",
        WorkTimeApp.i18n.t("copy.a3b4f3262f"),
        "date-info-source",
      );
      source.append(
        link(
          WorkTimeApp.i18n.t(
            WorkTimeApp.i18n.config.history === "en"
              ? "history.english"
              : "history.chinese",
          ),
          c.sourceUrl,
        ),
        document.createTextNode(" · CC BY-SA 4.0"),
      );
      panel.append(source);
    } else if (c.source && !c.almanac)
      panel.append(
        c.sourceUrl
          ? link(c.source, c.sourceUrl)
          : node("p", c.source, "date-info-source"),
      );
    if (active === "festivals")
      panel.append(
        node(
          "p",
          WorkTimeApp.i18n.t("copy.2fcf9be743").replace(/^[\s|｜・]+/, ""),
          "date-info-source holiday-calendar-note",
        ),
      );
    panel.scrollTop = 0;
    if (c.almanac) {
      renderedAlmanacKey = almanacKey;
      almanacMotion?.play(previousAlmanac);
    }
    contentMotion.ready();
  }
  function updateWeatherTabIcon() {
    const use = document.querySelector("#date-tab-weather use");
    if (!use) return;
    const record = WorkTimeApp.services.weather?.snapshot().record;
    const beijingDate = (time) =>
      new Date(time + 8 * 3600000).toISOString().slice(0, 10);
    const today = beijingDate(Date.now());
    let code = record?.daily.find((row) => row.date === today)?.weatherCode;
    if (
      record &&
      Number.isFinite(Date.parse(record.validAt)) &&
      beijingDate(Date.parse(record.validAt)) === today
    )
      code = record.current.weatherCode ?? code;
    const symbols = {
      "clear-day": "sun",
      "partly-cloudy-day": "cloud-sun",
      cloudy: "cloud",
      rain: "weather-rain",
      snow: "weather-snow",
      fog: "weather-fog",
      thunderstorms: "weather-thunder",
    };
    const icon = symbols[WorkTimeApp.ui.weather?.iconFor(code)] || "cloud";
    use.setAttribute("href", "#icon-" + icon);
  }
  function activateFunctionTab(id, fromTab = false) {
    if (disposed) return;
    if (
      fromTab &&
      id === "games" &&
      active === id &&
      (functionTabMotion?.target ?? active) === id &&
      !gamesPanel.dispatchEvent(
        new Event("worktime:games-tab-reselect", { cancelable: true }),
      )
    )
      return;
    return sidebarApps.selectTab(id, showFunctionTab);
  }
  function openGames(ready) {
    if (!disposed)
      return sidebarApps.selectTab("games", (tab) =>
        showFunctionTab(tab, ready),
      );
  }
  async function showFunctionTab(id, ready) {
    if (!requestAuxiliary(id)) return;
    if (id === "music") {
      const revision = ++navigationRevision;
      void WorkTimeApp.ui.music.open({
        mini: true,
        valid: () => !disposed && revision === navigationRevision,
      });
      return;
    }
    const showDrawer = drawerIsCollapsed()
      ? () => requestAuxiliary(id, true)
      : undefined;
    const navigation = navigate(
      id === "history" ? selectedDateView : id,
      showDrawer,
    );
    if (!ready) return navigation;
    const revision = navigationRevision;
    const valid = () =>
      !disposed && active === id && revision === navigationRevision;
    await navigation;
    if (valid()) return ready(valid);
  }
  function refreshTabs() {
    if (disposed) return;
    const current = active;
    const providers = WorkTimeApp.services.dateInfo.list() || [
      {
        id: "notifications",
        label: WorkTimeApp.i18n.t("copy.7a66c0d036"),
        icon: "notifications",
      },
    ];
    providers.push(
      { id: "games", label: WorkTimeApp.i18n.t("games.tab") },
      { id: "music", label: WorkTimeApp.ui.musicText("title") },
      { id: "tools", label: WorkTimeApp.i18n.t("tools.title") },
    );
    const independentTabs = [
      "notifications",
      "countdown",
      "weather",
      "games",
      "music",
      "tools",
    ];
    const tabOrder = (provider) => {
      const index = independentTabs.indexOf(provider.id);
      return index < 0 ? independentTabs.length : index;
    };
    providers.sort((a, b) => tabOrder(a) - tabOrder(b));
    let firstDateTab = true;
    const tabs = [];
    for (const p of providers) {
      if (p.id === "festivals" || p.id === "almanac") continue;
      const divider = firstDateTab && !independentTabs.includes(p.id);
      if (divider) firstDateTab = false;
      tabs.push({
        id: p.id,
        divider,
        label:
          p.id === "history"
            ? WorkTimeApp.i18n.t(
                WorkTimeApp.i18n.config.almanac
                  ? "copy.45eecb5cfb"
                  : "date.tabs",
              )
            : p.label,
        controls:
          {
            notifications: "editorInfo",
            games: "gamesPanel zooRanchPanel",
            music: "musicPanel",
            tools: sidebarApps.controls,
          }[p.id] || "dateInfoPanel",
        icon:
          {
            games: "brand-apple-arcade",
            history: "event-note",
            music: "music",
            tools: "apps",
          }[p.id] ||
          icons[p.icon] ||
          icons.calendar,
      });
    }
    functionTabOrder = tabs.map(({ id }) => id);
    active =
      providers.some((p) => p.id === current) ||
      current === "reader" ||
      current === "game-zoo-ranch" ||
      current === "typing" ||
      current === "vocabulary"
        ? current
        : "notifications";
    // Restore the selection in the first paint, even before setDate can render content.
    tabController = WorkTimeApp.ui.renderWorkspaceTabs(
      bar,
      tabs,
      (id) => activateFunctionTab(id, true),
      functionTab(functionTabMotion?.target ?? active),
    );
    WorkTimeApp.ui.music.refresh();
    WorkTimeApp.ui.reader.refresh();
    WorkTimeApp.ui.typing.refresh();
    WorkTimeApp.ui.vocabulary.refresh();
    if (date) render();
    updateNotificationBadge();
    updateWeatherTabIcon();
  }
  function onVisibility() {
    if (document.hidden) countdownFocus.settle();
    if (!document.hidden) updateWeatherTabIcon();
    if (active === "countdown" && !document.hidden) render();
    else synchronizeTimer();
  }
  function synchronizeDevelopment() {
    if (disposed) return;
    if (!isDevelopmentEnabled()) {
      WorkTimeApp.ui.reader.leaveDevelopment();
      const typingOpen = document.querySelector(
        '#typingDialog[data-state]:not([data-state="closed"])',
      );
      void WorkTimeApp.ui.typing?.close();
      if (
        typingOpen ||
        developmentIds.includes(active) ||
        functionTabMotion?.target === "reader"
      )
        showToolsPanel();
    }
    refreshTools();
  }
  function dispose() {
    if (disposed) return;
    exitCountdownFocus(false);
    disposed = true;
    sidebarApps.cancel();
    functionTabMotion?.dispose();
    functionTabMotion = null;
    dateViewMotion?.dispose();
    dateViewMotion = null;
    directory.dispose();
    WorkTimeApp.ui.workspaceViews.dispose(dateSwitch);
    WorkTimeApp.ui.workspaceViews.dispose(historyTimeline);
    disposeAlmanacLayout?.();
    disposeAlmanacLayout = null;
    almanacMotion?.dispose();
    almanacMotion = null;
    renderedAlmanacKey = null;
    dateContentKey = null;
    dateInfoMotion?.dispose();
    dateInfoMotion = null;
    WorkTimeApp.ui.numbers.settle(dateHeading);
    events.dispose();
    WorkTimeApp.ui.renderWorkspaceTabs(bar, null);
    synchronizeTimer();
    badgeObserver.disconnect();
    unsubscribeWeather?.();
    unsubscribeWeather = null;
    WorkTimeApp.services.weather.setDemand("details", false);
  }
  function onWeather() {
    if (disposed) return;
    updateWeatherTabIcon();
    if (active === "weather") {
      const scroll = panel.scrollTop;
      const focusedId = panel.contains(document.activeElement)
        ? document.activeElement.id
        : "";
      render();
      panel.scrollTop = scroll;
      const focused = focusedId && document.getElementById(focusedId);
      if (focused && panel.contains(focused))
        focused.focus({ preventScroll: true });
    }
  }
  function mount() {
    if (!disposed) return;
    disposed = false;
    dateInfoMotion = WorkTimeApp.ui.workspaceViews.createDateInfoMotion(panel);
    almanacMotion = WorkTimeApp.ui.workspaceViews.createAlmanacMotion(panel);
    dateViewMotion = WorkTimeApp.ui.workspaceViews.createFunctionTabMotion(
      panel,
      {
        current: () => selectedDateView,
        surfaces: () => [panel],
        animate: WorkTimeApp.ui.animationCompat?.animateHeld,
        beforeLeave() {
          almanacMotion?.cancel();
          dateInfoMotion?.stopEntry();
          WorkTimeApp.ui.motion?.stop(panel);
        },
      },
    );
    functionTabMotion = WorkTimeApp.ui.workspaceViews.createFunctionTabMotion(
      area,
      {
        current: () => motionKey(active),
        surfaces: functionSurfaces,
        animate: WorkTimeApp.ui.animationCompat?.animateHeld,
        beforeLeave() {
          almanacMotion?.cancel();
          dateInfoMotion?.stopEntry();
          for (const element of functionSurfaces())
            WorkTimeApp.ui.motion?.stop(element);
        },
      },
    );
    renderedView = null;
    syncDateDisplay();
    badgeObserver.observe(notices, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "hidden"],
    });
    sidebarApps.listen(events);
    events.listen(document, "visibilitychange", onVisibility);
    events.listen(document, "worktime:languagechange", refreshLanguage);
    events.listen(focusButton, "click", toggleCountdownFocus);
    events.listen(document, "keydown", onFocusKeydown, true);
    events.listen(document, "worktime:failed", dispose);
    events.listen(g, "pagehide", dispose);
    events.listen(g, "hashchange", synchronizeDevelopment);
    unsubscribeWeather = WorkTimeApp.services.weather.subscribe(onWeather);
    refreshTabs();
    synchronizeDevelopment();
  }
  function refreshLanguage() {
    dateViewMotion?.finish();
    functionTabMotion?.finish();
    // Refresh the alert baseline after every synchronous language listener has
    // translated its notices, including the following MutationObserver delivery.
    translatingAlerts = true;
    queueMicrotask(() => {
      if (disposed) return;
      updateNotificationBadge();
      translatingAlerts = false;
    });
    const hideAlmanac = !WorkTimeApp.i18n.config.almanac;
    bar.setAttribute("aria-label", WorkTimeApp.i18n.t("copy.b0f0d53b40"));
    if (hideAlmanac && active === "almanac")
      active = selectedDateView = defaultDateView;
    syncDateDisplay();
    updateFocusButton();
    refreshTabs();
    rememberTab();
  }
  WorkTimeApp.ui.dateInfo = {
    openGames,
    isDevelopmentEnabled,
    syncAgendaDrawerLayout: sidebarApps.syncLayout,
    openDrawerMini() {
      if (disposed) return false;
      const feature = sidebarApps.expanded;
      if (!feature) return false;
      void sidebarApps.collapse({ reopenDrawer: true });
      return true;
    },
    showToolsPanel,
    isActive: (id) => !disposed && active === id,
    showMusicPanel({ instant = false } = {}) {
      navigate("music", () => requestAuxiliary("music", true), { instant });
    },
    hideMusicPanel({ instant = false } = {}) {
      if (disposed || active !== "music") return;
      requestAuxiliary("music", false);
      navigate(previousMusicView, undefined, { instant });
    },
    showTypingPanel() {
      // Legacy callers use the Apps chooser; typing has only an expanded workspace.
      showToolsPanel();
    },
    selectTab(id) {
      const button = bar.querySelector('[data-tab="' + id + '"]');
      if (button) activateFunctionTab(id);
    },
    refreshLanguage,
    setDate(value) {
      date = value;
      // These panels use live application data rather than the selected date.
      if (
        renderedView === active &&
        [
          "weather",
          "countdown",
          "notifications",
          "games",
          "game-zoo-ranch",
          "music",
          "reader",
          "tools",
          "typing",
          "vocabulary",
        ].includes(active)
      )
        return;
      render();
    },
    refreshTabs,
    mount,
    dispose,
  };
  mount();
  refreshLanguage();
  events.listen(
    document,
    "worktime:ready",
    () => {
      let reopenMusic = restoreMusic;
      try {
        reopenMusic ||= localStorage.getItem("worktime.music.restore") === "1";
        localStorage.removeItem("worktime.music.restore");
      } catch {}
      if (reopenMusic)
        void WorkTimeApp.ui.music.open({ mini: true, restore: true });
    },
    { once: true },
  );
})(window);
