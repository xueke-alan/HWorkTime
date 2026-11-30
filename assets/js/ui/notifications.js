"use strict";
/** Persistent notifications. Owns display only; save decisions remain in the app. */
WorkTimeApp.ui.createNotifications = function (options) {
  const {
    core: C,
    element: $,
    escape: esc,
    getState,
    getView,
    getRange: monthBounds,
    timeAnomaly,
    document,
    window,
  } = options;
  const panel = $("editorInfo"),
    list = $("notificationList");
  const feedback = new Map(),
    noticeViews = new Map();
  const staticNotices = [
    ["storageNotice", "error", "storageTitle"],
    ["timeAnomalyNotice", "error", "timeTitle"],
    ["oaStaleNotice", "warning", "oaTitle"],
    ["setupNotice", "warning", "setupTitle"],
    ["yearNotice", "warning", "yearTitle"],
  ];
  const filters = [
    ["all", "notificationAllCount", "all"],
    ["error", "notificationErrorCount", "errors"],
    ["warning", "notificationWarningCount", "warnings"],
    ["info", "notificationInfoCount", "notices"],
  ];
  const filterListeners = new Map();
  let mounted = true,
    observer = null,
    pointerInside = false,
    pendingScroll = false,
    scrollFrame = 0,
    scrollbar = null,
    following = false,
    activeFilter = "all",
    clearBatch = null;
  function scheduleBottom() {
    if (
      !mounted ||
      !pendingScroll ||
      pointerInside ||
      scrollFrame ||
      clearBatch
    )
      return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      if (
        !mounted ||
        clearBatch ||
        pointerInside ||
        panel.matches(":hover") ||
        $("notificationScrollTrack").hasAttribute("data-dragging") ||
        panel.hidden ||
        panel.classList.contains("hidden") ||
        !list.clientHeight
      )
        return;
      following = true;
      list.scrollTo({
        top: list.scrollHeight,
        behavior: "smooth",
      });
      scrollbar?.refresh();
      pendingScroll = false;
    });
  }
  function addedNotice(tone) {
    if (activeFilter !== "all" && activeFilter !== tone) return;
    pendingScroll = true;
    scheduleBottom();
  }
  function pointerEntered(event) {
    if (event.pointerType === "touch") return;
    pointerInside = true;
    if (following) {
      stopFollowing();
      pendingScroll = true;
    }
  }
  function pointerLeft(event) {
    if (event.pointerType === "touch") return;
    pointerInside = false;
    scheduleBottom();
  }
  function mount() {
    mounted = true;
  }
  function stopFollowing() {
    if (following) list.scrollTo({ top: list.scrollTop, behavior: "instant" });
    following = false;
  }
  function scrollFinished() {
    following = false;
  }
  function resetScroll() {
    stopFollowing();
    pendingScroll = false;
    window.cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    list.scrollTop = 0;
  }
  function dispose() {
    mounted = false;
    const batch = clearBatch;
    clearBatch = null;
    if (batch)
      for (const animation of batch.animations.values()) animation.cancel();
    stopFollowing();
    observer?.disconnect();
    observer = null;
    scrollbar?.dispose();
    scrollbar = null;
    panel.removeEventListener("pointerenter", pointerEntered);
    panel.removeEventListener("pointerleave", pointerLeft);
    list.removeEventListener("scrollend", scrollFinished);
    $("notificationClear").removeEventListener("click", clearNonErrors);
    for (const [button, listener] of filterListeners)
      button.removeEventListener("click", listener);
    filterListeners.clear();
    window.cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    pendingScroll = pointerInside = false;
    for (const item of feedback.keys()) {
      noticeViews.get(item)?.view.dispose();
      noticeViews.delete(item);
      item.remove();
    }
    feedback.clear();
    for (const entry of noticeViews.values()) entry.view.dispose();
    noticeViews.clear();
    updateNotificationEmptyState();
  }
  function updateMetadata(entry) {
    entry.view.update({
      title: WorkTimeApp.i18n.t("notifications." + entry.titleKey),
      createdAt: entry.createdAt,
    });
    const body = entry.item.querySelector(".notification-body");
    const description = (body.textContent || "").trim();
    if (body.title !== description) body.title = description;
  }
  function decorateStaticNotices() {
    scrollbar ||= WorkTimeApp.ui.workspaceViews.mountNotificationScrollbar(
      list,
      $("notificationScrollTrack"),
      $("notificationScrollThumb"),
    );
    for (const [id, type, titleKey] of staticNotices) {
      const item = $(id);
      if (noticeViews.has(item)) continue;
      const existing = item.querySelector(".notification-body");
      const body = existing || document.createElement("div");
      body.className = "notification-body";
      if (item.dataset.i18nText) {
        body.dataset.i18nText = item.dataset.i18nText;
        delete item.dataset.i18nText;
      }
      if (!existing) while (item.firstChild) body.append(item.firstChild);
      item.classList.add("info-notification", "tone-" + type);
      noticeViews.set(item, {
        item,
        view: WorkTimeApp.ui.workspaceViews.mountNotice(item, body, type),
        titleKey,
        tone: type,
        createdAt: null,
        visible: false,
        dismissed: false,
      });
    }
    // Storage failures can arrive independently of a workspace render.
    if (!observer) {
      observer = new MutationObserver(updateNotificationEmptyState);
      observer.observe(panel, {
        attributes: true,
        attributeFilter: ["class", "hidden"],
      });
      for (const [id] of staticNotices)
        observer.observe($(id), {
          attributes: true,
          attributeFilter: ["class"],
        });
      panel.addEventListener("pointerenter", pointerEntered);
      panel.addEventListener("pointerleave", pointerLeft);
      list.addEventListener("scrollend", scrollFinished);
      $("notificationClear").addEventListener("click", clearNonErrors);
      for (const [tone] of filters) {
        const button = $("notificationFilter-" + tone);
        const listener = () => {
          if (button.disabled) return;
          activeFilter = tone;
          if (clearBatch) {
            pendingScroll = false;
            finishClear(clearBatch);
            return;
          }
          resetScroll();
          updateNotificationEmptyState();
        };
        button.addEventListener("click", listener);
        filterListeners.set(button, listener);
      }
    }
    updateNotificationEmptyState();
  }
  function clearNonErrors() {
    if (!mounted || clearBatch) return;
    updateNotificationEmptyState();
    const targets = new Map(
      [...noticeViews].filter(([, entry]) => entry.tone !== "error"),
    );
    const batch = { targets, animations: new Map() };
    clearBatch = batch;
    stopFollowing();
    pendingScroll = false;

    const compat = WorkTimeApp.ui.animationCompat;
    if (
      compat?.animateHeld &&
      !document.hidden &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches &&
      list.getClientRects().length
    ) {
      const viewport = list.getBoundingClientRect();
      for (const [item, entry] of targets) {
        if (
          entry.dismissed ||
          (activeFilter !== "all" && activeFilter !== entry.tone) ||
          item.classList.contains("hidden") ||
          typeof item.animate !== "function"
        )
          continue;
        const { top, bottom } = item.getBoundingClientRect();
        if (bottom <= viewport.top || top >= viewport.bottom || bottom <= top)
          continue;
        batch.animations.set(
          item,
          compat.animateHeld(
            item,
            [
              { opacity: 1, transform: "translateY(0)" },
              { opacity: 0, transform: "translateY(-3px)" },
            ],
            { duration: 180, easing: "ease-in", fill: "forwards" },
          ),
        );
      }
    }
    if (!batch.animations.size) {
      finishClear(batch);
      return;
    }
    $("notificationClear").disabled = true;
    Promise.all(
      [...batch.animations.values()].map((animation) => animation.finished),
    ).then(() => finishClear(batch));
  }
  function finishClear(batch) {
    if (clearBatch !== batch) return;
    clearBatch = null;
    const followNewNotice = pendingScroll;
    resetScroll();
    pendingScroll = followNewNotice;
    for (const [item, entry] of batch.targets) {
      if (feedback.has(item)) {
        entry.view.dispose();
        item.remove();
        feedback.delete(item);
        noticeViews.delete(item);
      } else {
        // Controllers retain their status nodes; dismiss only the current occurrence.
        entry.dismissed = true;
      }
    }
    updateNotificationEmptyState();
    // Release the fill after the cleared rows have left the layout.
    for (const animation of batch.animations.values()) animation.cancel();
  }
  function updateNotificationEmptyState() {
    if (clearBatch && (panel.hidden || panel.classList.contains("hidden"))) {
      finishClear(clearBatch);
      return;
    }
    if (panel.hidden && following) {
      stopFollowing();
      pendingScroll = true;
    }
    for (const [id] of staticNotices) {
      const item = $(id),
        shown = !item.classList.contains("hidden"),
        entry = noticeViews.get(item);
      if (!entry) continue;
      if (shown && !entry.visible) {
        if (clearBatch?.targets.delete(item)) {
          clearBatch.animations.get(item)?.cancel();
          clearBatch.animations.delete(item);
        }
        entry.dismissed = false;
        entry.createdAt = new Date().toISOString();
        list.append(item);
        addedNotice(entry.tone);
      }
      entry.visible = shown;
      updateMetadata(entry);
    }
    const counts = { error: 0, warning: 0, info: 0 };
    for (const [item, entry] of noticeViews)
      if (!item.classList.contains("hidden") && !entry.dismissed)
        counts[entry.tone]++;
    for (const [item, entry] of noticeViews) {
      if (
        item.classList.contains("notification-dismissed") !== !!entry.dismissed
      )
        item.classList.toggle("notification-dismissed", !!entry.dismissed);
      const filtered = activeFilter !== "all" && activeFilter !== entry.tone;
      if (item.classList.contains("notification-filtered") !== filtered)
        item.classList.toggle("notification-filtered", filtered);
    }
    const total = counts.error + counts.warning + counts.info;
    const shownCount = activeFilter === "all" ? total : counts[activeFilter];
    $("notificationClear").disabled =
      !!clearBatch || counts.warning + counts.info === 0;
    if (WorkTimeApp.ui.notificationMotion)
      WorkTimeApp.ui.notificationMotion.setEmpty(total === 0);
    else $("notificationEmpty").classList.toggle("hidden", total > 0);
    $("notificationFilterEmpty").classList.toggle(
      "hidden",
      total === 0 || shownCount > 0,
    );
    for (const [tone, id, key] of filters) {
      const label = String(tone === "all" ? total : counts[tone]);
      if ($(id).textContent !== label) $(id).textContent = label;
      const button = $("notificationFilter-" + tone);
      button.setAttribute("aria-pressed", String(tone === activeFilter));
      button.setAttribute(
        "aria-label",
        WorkTimeApp.i18n.t("notifications." + key) + " " + label,
      );
    }
    scheduleBottom();
    scrollbar?.refresh();
  }
  function toast(message, tone = "info", titleKey) {
    if (!mounted) return;
    const item = document.createElement("div");
    const type = ["error", "warning"].includes(tone) ? tone : "info";
    item.className = "info-notification feedback-notice tone-" + type;
    const body = document.createElement("div");
    body.className = "notification-body";
    item.append(body);
    const source =
      typeof message === "function"
        ? message
        : WorkTimeApp.i18n.canonical(message);
    item.querySelector(".notification-body").textContent =
      typeof source === "function"
        ? source()
        : WorkTimeApp.i18n.message(source);
    // Flush static notices first, then append feedback in arrival order.
    updateNotificationEmptyState();
    list.append(item);
    const entry = {
      item,
      view: WorkTimeApp.ui.workspaceViews.mountNotice(item, body, type),
      titleKey:
        titleKey ??
        (type === "error"
          ? "errorTitle"
          : type === "warning"
            ? "warningTitle"
            : "feedbackTitle"),
      tone: type,
      createdAt: new Date().toISOString(),
    };
    noticeViews.set(item, entry);
    updateMetadata(entry);
    feedback.set(item, source);
    addedNotice(type);
    updateNotificationEmptyState();
  }
  function renderTimeAnomalyNotice() {
    const state = getState();
    const { selected } = getView();

    const [first, last] = monthBounds();
    const issues = [];
    const prefix = first.slice(0, 8);
    for (
      let day = Number(first.slice(8));
      day <= Number(last.slice(8));
      day++
    ) {
      const date = prefix + String(day).padStart(2, "0");
      if (!state.days[date]) continue;
      const detail = timeAnomaly(state.days[date]);
      if (detail) issues.push({ date, detail });
    }
    const notice = $("timeAnomalyNotice"),
      body = notice.querySelector(".notification-body");
    notice.classList.toggle("hidden", !issues.length);
    body.innerHTML = issues.length
      ? WorkTimeApp.i18n.t("copy.026a4db6a7") +
        issues.length +
        WorkTimeApp.i18n.t("copy.234cec8ef6") +
        issues
          .map(
            ({ date, detail }) =>
              '<li><span class="anomaly-date">' +
              esc(date) +
              "</span> · " +
              esc(detail.start) +
              " → " +
              esc(detail.end) +
              "</li>",
          )
          .join("") +
        WorkTimeApp.i18n.t("copy.ca379f9b92")
      : "";
    $("dayEnd").setAttribute(
      "aria-invalid",
      String(!!timeAnomaly(state.days[selected] || {})),
    );
    updateNotificationEmptyState();
  }
  function renderOAStaleNotice() {
    const state = getState();

    const status = C.oaStaleness(state),
      notice = $("oaStaleNotice");
    notice.classList.toggle("hidden", !status || !status.stale);
    notice.dataset.hintText =
      status && status.stale
        ? WorkTimeApp.i18n.t("copy.5910db2783") + status.date
        : "";
    notice.querySelector(".notification-body").textContent =
      status && status.stale
        ? WorkTimeApp.i18n.t("copy.a591f889fc") +
          status.days +
          WorkTimeApp.i18n.t("copy.078898f2ff")
        : "";
    updateNotificationEmptyState();
  }
  function refreshLanguage() {
    if (!mounted) return;
    renderOAStaleNotice();
    renderTimeAnomalyNotice();
    for (const [item, source] of feedback)
      item.querySelector(".notification-body").textContent =
        typeof source === "function"
          ? source()
          : WorkTimeApp.i18n.message(source);
    for (const entry of noticeViews.values()) updateMetadata(entry);
    updateNotificationEmptyState();
  }
  return {
    mount,
    dispose,
    decorateStaticNotices,
    updateNotificationEmptyState,
    toast,
    renderTimeAnomalyNotice,
    renderOAStaleNotice,
    refreshLanguage,
  };
};
