"use strict";

WorkTimeApp.ui.createAgendaDrawer = function ({
  editor,
  pane,
  document,
  window,
  make,
  t,
  isActive,
  canAnimate,
  onExit,
}) {
  const { animationCompat, agendaViewRules } = WorkTimeApp.ui;
  const area = editor.querySelector(".date-info-area");
  const originalTabIndex = area.getAttribute("tabindex");
  area.tabIndex = -1;
  const grip = make("button", "agendaDrawerGrip", "agenda-drawer-grip", area);
  grip.type = "button";
  grip.innerHTML =
    '<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-separator"/></svg>';
  const border = make(
    "span",
    "agendaDrawerContentBorder",
    "agenda-drawer-content-border",
    area,
  );
  border.setAttribute("aria-hidden", "true");
  area.prepend(grip, border);

  let open = false;
  let tab = null;
  let target = "closed";
  let motion = null;
  let headerEntry = null;
  let exit = null;
  const tabs = editor.querySelector(".notification-tabs");
  const geometry = new window.ResizeObserver(() => {
    editor.style.setProperty(
      "--agenda-tabs-height",
      tabs.getBoundingClientRect().height + "px",
    );
  });
  geometry.observe(tabs);

  function applyLayout(mode) {
    editor.classList.toggle("agenda-auxiliary-open", mode !== "closed");
    editor.classList.toggle("agenda-auxiliary-full-height", mode === "sidebar");
  }
  function settle() {
    const previous = motion;
    const header = headerEntry;
    motion = headerEntry = null;
    applyLayout(isActive() || exit ? target : "closed");
    editor.classList.remove("agenda-auxiliary-closing");
    previous?.cancel();
    header?.cancel();
  }
  function setOpen(value, drawerMode = isActive(), startTime) {
    if (exit) return;
    open = drawerMode && value;
    const next = !open
      ? "closed"
      : area.classList.contains("has-sidebar-view")
        ? "sidebar"
        : "mini";
    grip.setAttribute("aria-expanded", String(open));
    grip.setAttribute(
      "aria-label",
      t(open ? "collapseDrawer" : "expandDrawer"),
    );
    for (const button of editor.querySelectorAll(".notification-tab")) {
      if (drawerMode)
        button.setAttribute(
          "aria-expanded",
          String(open && button.dataset.tab === tab),
        );
      else button.removeAttribute("aria-expanded");
    }
    if (next === target) {
      if (!drawerMode || !canAnimate()) settle();
      return;
    }
    const sidebar = next === "sidebar";
    const changedSidebar = sidebar !== (target === "sidebar");
    target = next;
    editor.classList.toggle("agenda-auxiliary-sidebar", sidebar);
    let duration;
    if (drawerMode && canAnimate())
      duration = animateLayout(next, area.getBoundingClientRect().top, {
        startTime,
      });
    else settle();
    if (changedSidebar) WorkTimeApp.ui.motion?.syncEditorTitle();
    return duration;
  }
  function refresh() {
    setOpen(open);
  }
  function animateHeader(from, to, duration, startTime) {
    const options = { duration, easing: "ease-out", fill: "both" };
    const handle = animationCompat.animateHeld(
      grip,
      [{ opacity: from }, { opacity: to }],
      options,
      startTime,
    );
    const edge = animationCompat.animateHeld(
      border,
      [{ opacity: 1 - from }, { opacity: 1 - to }],
      options,
      startTime,
    );
    return {
      finished: Promise.all([handle.finished, edge.finished]),
      cancel() {
        handle.cancel();
        edge.cancel();
      },
    };
  }
  function animateLayout(next, from, { revealGrip = false, startTime }) {
    const travelMode = agendaViewRules.drawerTravelMode(next, {
      fullHeight: editor.classList.contains("agenda-auxiliary-full-height"),
      revealGrip,
      hasSidebarView: area.classList.contains("has-sidebar-view"),
    });
    const previous = motion;
    motion = null;
    previous?.cancel();
    applyLayout(next);
    const to = area.getBoundingClientRect().top;
    // Keep enough surface for both endpoints and clip it at the footer during travel.
    applyLayout(travelMode);
    const surfaceTop = area.getBoundingClientRect().top;
    const { keyframes, duration, easing } = agendaViewRules.drawerMotion(next, {
      from,
      to,
      surfaceTop,
    });
    editor.classList.toggle("agenda-auxiliary-closing", next === "closed");
    const animation = animationCompat.animateHeld(
      area,
      keyframes,
      { duration, easing, fill: "both" },
      startTime,
    );
    motion = animation;
    const header = revealGrip
      ? (headerEntry = animateHeader(0, 1, duration, startTime))
      : null;
    const finished = header
      ? Promise.all([animation.finished, header.finished])
      : animation.finished;
    finished.then(() => {
      if (motion === animation) settle();
    });
    return duration;
  }
  function animateExit(startTime = document.timeline?.currentTime) {
    if (exit) return exit.finished;
    if (!canAnimate() || !editor.classList.contains("agenda-sidebar")) return;
    const opacity = headerEntry
      ? Number(window.getComputedStyle(grip).opacity)
      : 1;
    const restoreClosed = target === "closed";
    const duration = restoreClosed ? setOpen(true, true, startTime) : undefined;
    headerEntry?.cancel();
    headerEntry = null;
    const animation = animateHeader(opacity, 0, duration ?? 200, startTime);
    const leaving = (exit = {
      done: false,
      animation,
      restoreClosed,
      finished: null,
    });
    grip.inert = true;
    leaving.finished = Promise.all([motion?.finished, animation.finished]).then(
      () => {
        if (exit !== leaving) return;
        leaving.done = true;
        if (leaving.syncRequested && !isActive()) onExit();
      },
    );
    return leaving.finished;
  }
  function cancelExit() {
    if (!exit) return;
    const { animation, restoreClosed } = exit;
    exit = null;
    grip.inert = false;
    animation.cancel();
    if (restoreClosed && isActive()) setOpen(false);
  }
  function finishExit() {
    if (!exit) return;
    settle();
    exit.animation.cancel();
  }
  function entryTop() {
    const bounds = area.getBoundingClientRect();
    if (bounds.height) return bounds.top;
    const panel = WorkTimeApp.ui.sidebarApps?.panel?.getBoundingClientRect();
    if (panel?.height) return panel.top;
  }
  function syncEditor(instant) {
    const active = isActive();
    const wasDrawer = editor.classList.contains("agenda-sidebar");
    const leaving = !active && wasDrawer;
    if (leaving && !instant && !exit?.done && canAnimate() && animateExit()) {
      // An explicit exit belongs to its caller until the editor requests a swap.
      exit.syncRequested = true;
      return;
    }
    const entering = active && !wasDrawer && !instant && canAnimate();
    const from = entering ? entryTop() : undefined;
    editor.classList.toggle("agenda-sidebar", active);
    pane.hidden = !active;
    WorkTimeApp.ui.dateInfo?.syncAgendaDrawerLayout?.();
    if (entering)
      animateLayout("closed", from, {
        revealGrip: true,
        startTime: document.timeline?.currentTime,
      });
    if (leaving) {
      cancelExit();
      setOpen(false);
    }
  }
  function closeAndFocus() {
    setOpen(false);
    editor
      .querySelector(`.notification-tab[data-tab="${tab}"]`)
      ?.focus({ preventScroll: true });
  }
  function toggle() {
    if (!isActive() || exit) return;
    if (open) return closeAndFocus();
    tab =
      editor.querySelector('.notification-tab[aria-selected="true"]')?.dataset
        .tab ?? tab;
    if (!WorkTimeApp.ui.dateInfo?.openDrawerMini?.()) setOpen(true);
  }
  function request(event) {
    if (
      !isActive() ||
      exit ||
      !event.detail?.id ||
      !editor.classList.contains("agenda-sidebar")
    )
      return;
    const { id, open: value } = event.detail;
    // Closed drawers and the music player open after the target is ready.
    if (value === undefined && (!open || id === "music")) return;
    tab = id;
    setOpen(value ?? true);
  }
  function bind(listen) {
    listen(grip, "click", toggle);
    listen(editor, "worktime:auxiliaryrequest", request);
    listen(editor, "worktime:auxiliarylayout", refresh);
    listen(
      document,
      "click",
      (event) => {
        if (!isActive() || !open || editor.inert) return;
        const node = event.target;
        if (
          !node.closest(
            "dialog[open], .workspace-views, #agendaMode, #analysisToggle",
          ) &&
          !area.contains(node) &&
          !tabs.contains(node)
        )
          setOpen(false);
      },
      { capture: true },
    );
    listen(area, "keydown", (event) => {
      if (
        !isActive() ||
        !open ||
        exit ||
        event.key !== "Escape" ||
        event.defaultPrevented
      )
        return;
      event.preventDefault();
      closeAndFocus();
    });
  }
  function dispose() {
    cancelExit();
    settle();
    open = false;
    target = "closed";
    tab = null;
    geometry.disconnect();
    if (originalTabIndex === null) area.removeAttribute("tabindex");
    else area.setAttribute("tabindex", originalTabIndex);
    editor.style.removeProperty("--agenda-tabs-height");
    editor.classList.remove(
      "agenda-auxiliary-open",
      "agenda-auxiliary-closing",
      "agenda-auxiliary-sidebar",
      "agenda-auxiliary-full-height",
    );
    for (const button of editor.querySelectorAll(".notification-tab"))
      button.removeAttribute("aria-expanded");
    grip.remove();
    border.remove();
  }
  return {
    bind,
    setOpen,
    refresh,
    settle,
    syncEditor,
    animateExit,
    cancelExit,
    finishExit,
    dispose,
  };
};
