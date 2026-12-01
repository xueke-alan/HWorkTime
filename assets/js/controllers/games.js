"use strict";
/** Owns the game controls and one game instance; never touches work records. */
WorkTimeApp.ui.createGamesController = function ({
  document,
  window,
  requestSettingsLeave = (proceed) => proceed(),
  closeSettings,
}) {
  const events = WorkTimeApp.ui.createEventScope();
  const compat = WorkTimeApp.ui.animationCompat;
  const workspace = document.querySelector(".workspace");
  const sidebar = document.getElementById("gamesPanel");
  const idleCover = document.createElement("div");
  idleCover.className = "game-idle-cover";
  idleCover.setAttribute("aria-hidden", "true");
  const idleIcon = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "svg",
  );
  idleIcon.classList.add("game-idle-icon");
  idleIcon.setAttribute("viewBox", "0 0 24 24");
  idleIcon.setAttribute("aria-hidden", "true");
  idleIcon.setAttribute("focusable", "false");
  idleIcon.innerHTML =
    '<g fill="none" stroke="currentColor" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.07 20l-4.84 -4.617a.79 .79 0 0 1 -.065 -1.041l2.835 -3.342"/><path d="M9 20h-5"/><path d="M6.398 8.063l-1.302 -.896a.95 .95 0 0 0 -1.318 .245l-.611 .889a.95 .95 0 0 0 .245 1.318l1.302 .896c1.041 .716 .635 3.505 2.735 4.949l4.551 -6.62c-2.067 -1.42 -4.559 -.065 -5.602 -.781"/><path d="M9 4h10a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-7"/><path d="M13 20h4"/><path d="M15 16v4"/></g>';
  const idleTime = document.createElement("time");
  idleTime.className = "game-idle-time";
  const idleMotto = document.createElement("div");
  idleMotto.className = "game-idle-motto";
  const idleMottos = Array.from({ length: 4 }, (_, index) => {
    const item = document.createElement("div");
    item.className = "game-idle-motto-item";
    item.textContent = WorkTimeApp.i18n.t(
      index === 0 ? "games.idleMotto" : "games.idleMotto" + (index + 1),
    );
    item.classList.toggle("is-active", index === 0);
    return item;
  });
  idleMotto.append(...idleMottos);
  idleCover.append(idleIcon, idleTime, idleMotto);
  const hoverDevice = window.matchMedia(
    "(any-hover: hover) and (any-pointer: fine)",
  );
  let idleDelay = null,
    idleTick = null,
    idleMottoTick = null,
    idleMottoIndex = 0,
    idleVisible = false,
    idleWasCovered = true,
    coverOnReturn = false;
  let clockLocale, clockFormatter;
  let idlePointer = null;
  function updateIdleClock(animate = idleVisible) {
    const now = new Date();
    const locale = WorkTimeApp.i18n.locale;
    if (clockLocale !== locale) {
      clockLocale = locale;
      clockFormatter = new Intl.DateTimeFormat(locale, {
        timeZone: "Asia/Shanghai",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });
    }
    idleTime.dateTime = now.toISOString();
    WorkTimeApp.ui.numbers.set(idleTime, clockFormatter.format(now), {
      animateInitial: false,
      motion: animate,
    });
  }
  function pauseIdleClock() {
    window.clearTimeout(idleDelay);
    window.clearInterval(idleTick);
    window.clearInterval(idleMottoTick);
    idleDelay = idleTick = idleMottoTick = null;
    WorkTimeApp.ui.numbers.settle(idleTime);
  }
  function hideIdleCover() {
    pauseIdleClock();
    idleVisible = false;
    idleCover.classList.remove("is-visible", "is-initial");
  }
  function interactingWithSidebar() {
    if (sidebar.matches(":hover") || sidebar.querySelector(":focus-visible"))
      return true;
    if (!idlePointer) return false;
    // A newly revealed panel can receive :hover/pointerenter only after its
    // mutation observer runs. Use the last pointer position before painting.
    const bounds = sidebar.getBoundingClientRect();
    return (
      idlePointer.x >= bounds.left &&
      idlePointer.x < bounds.right &&
      idlePointer.y >= bounds.top &&
      idlePointer.y < bounds.bottom
    );
  }
  function refreshIdleCover() {
    const returning =
      state === "closing" ||
      workspace.querySelector(
        '.game-shell[data-state="closing"]:not([hidden])',
      );
    const covered =
      sidebar.hidden ||
      (workspace.classList.contains("is-game-expanded") && !returning) ||
      !["closed", "closing"].includes(state);
    const enteringTab = idleWasCovered && !covered;
    idleWasCovered = covered;
    if (covered || disposed || !hoverDevice.matches) {
      coverOnReturn = false;
      hideIdleCover();
      return;
    }
    if (returning) coverOnReturn = true;
    if (document.hidden) {
      pauseIdleClock();
      return;
    }
    if (idleVisible) {
      if (idleTick === null) startIdleClock();
      return;
    }
    if (coverOnReturn) {
      showIdleCover(true);
      return;
    }
    if (interactingWithSidebar() || idleDelay !== null) return;
    if (enteringTab) {
      showIdleCover(true);
      return;
    }
    idleDelay = window.setTimeout(() => {
      idleDelay = null;
      if (!document.hidden && !interactingWithSidebar()) showIdleCover();
    }, 300);
  }
  function startIdleClock() {
    updateIdleClock(false);
    idleTick = window.setInterval(updateIdleClock, 1000);
    idleMottoTick = window.setInterval(() => {
      idleMottos[idleMottoIndex].classList.remove("is-active");
      idleMottoIndex = (idleMottoIndex + 1) % idleMottos.length;
      idleMottos[idleMottoIndex].classList.add("is-active");
    }, 5000);
  }
  function showIdleCover(immediate = false) {
    window.clearTimeout(idleDelay);
    idleDelay = null;
    startIdleClock();
    idleVisible = true;
    idleCover.classList.toggle("is-initial", immediate);
    idleCover.classList.add("is-visible");
  }
  const gameArchive = WorkTimeApp.services.gameArchive;
  let archiveReady = false,
    archiveFailure = null,
    storageNotice = null,
    handlingArchiveChange = false;
  function reportStorageIssue(code) {
    storageNotice = "gameArchive." + code;
    sidebarMenu?.refreshProgress();
    shellMenu?.refreshProgress();
  }
  gameArchive
    .initialize()
    .then(() => {
      archiveReady = true;
    })
    .catch((error) => {
      // Restricted storage must not stop games from running without persistence.
      archiveFailure = error?.code === "recovery" ? error : null;
      archiveReady = true;
      reportStorageIssue(archiveFailure?.code ?? "storageError");
    });
  const panel = workspace.querySelector(":scope > .work-main");
  const toolbar = document.getElementById("gameToolbar");
  const viewport = document.getElementById("gameShell");
  const content = viewport.querySelector(".game-content");
  const toolbarView = WorkTimeApp.ui.mountGameToolbar(toolbar, () => exit());
  const exitButton = toolbar.querySelector("#gameExitButton");

  let state = "closed",
    disposed = false,
    instance = null,
    abort = null,
    currentId = null,
    lastSize = null,
    exitSize = null;
  let loadGeneration = 0;
  const recentGameKey = "worktime.games.recent.v1";
  let recentGame;
  try {
    recentGame = window.localStorage.getItem(recentGameKey);
  } catch {
    // The menu can still warm an explicit selection without storage.
  }
  let selectedId = WorkTimeApp.games.get(recentGame)
    ? recentGame
    : WorkTimeApp.games.list()[0]?.id;
  let sidebarMenu, shellMenu;
  const t = (key) => WorkTimeApp.i18n.t(key);
  const expansion = WorkTimeApp.ui.createWorkspacePageTransition({
    document,
    window,
    workspace,
    panel,
    toolbar,
    viewport,
    titleId: "gameTitle",
    closeSettings,
    returnFocus() {
      WorkTimeApp.ui.dateInfo.selectTab("games");
      return document.getElementById("date-tab-games");
    },
    onChange(value) {
      state = value;
      if (state === "closed" && !disposed) {
        if (instance) finishExit();
        else releaseGame();
        sidebarMenu?.refreshProgress();
      }
      if (state === "open") {
        notifySize();
        exitButton.focus({ preventScroll: true });
      }
    },
    onFadeOut: finishExit,
  });
  function call(name, value) {
    try {
      instance?.[name]?.(value);
    } catch (error) {
      console.error("Game lifecycle: " + name, error);
    }
  }
  function releaseGame() {
    loadGeneration++;
    content.removeAttribute("aria-busy");
    abort?.abort();
    abort = null;
    call("dispose");
    instance = null;
    currentId = null;
    lastSize = null;
    shellMenu?.dispose();
    shellMenu = null;
    content.replaceChildren();
    if (exitSize) {
      Object.assign(content.style, exitSize);
      exitSize = null;
    }
  }
  function translateToolbar() {
    toolbarView.show(WorkTimeApp.games.get(currentId)?.nameKey || "games.menu");
  }
  function notifySize() {
    if (!instance || (state !== "opening" && state !== "open")) return;
    const style = window.getComputedStyle(content);
    const size = {
      width: Math.max(
        0,
        content.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight),
      ),
      height: Math.max(
        0,
        content.clientHeight -
          parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom),
      ),
    };
    // ResizeObserver, transition completion and viewport events can report the
    // same box. Do not rebuild a board or cancel its motion for duplicate sizes.
    if (lastSize?.width === size.width && lastSize?.height === size.height)
      return;
    lastSize = size;
    call("resize", size);
  }
  function warmSelection(id) {
    if (!/^https?:$/.test(window.location.protocol)) return;
    const isCurrent = () =>
      !disposed &&
      selectedId === id &&
      !currentId &&
      ((state === "closed" && !sidebar.hidden) || state === "open");
    if (!isCurrent()) return;
    void WorkTimeApp.services.assets
      .script("assets/js/services/game-prefetch.js", { fetchPriority: "low" })
      .then(() => {
        if (isCurrent())
          WorkTimeApp.services.gamePrefetch.select(id, isCurrent);
      })
      .catch(() => {});
  }
  function renderMenu(container) {
    if (container === sidebar) sidebarMenu?.dispose();
    else shellMenu?.dispose();
    const menu = WorkTimeApp.ui.renderGameMenu(container, {
      selectedId,
      onSelect(id) {
        selectedId = id;
        if (container === content) sidebarMenu.select(id);
        warmSelection(id);
      },
      onLaunch: launch,
      storageNotice: () => storageNotice,
    });
    if (container === sidebar) {
      sidebar.append(idleCover);
      if (idleVisible) updateIdleClock();
    }
    return menu;
  }
  function showMenu() {
    if (state !== "open") return;
    releaseGame();
    shellMenu = renderMenu(content);
    translateToolbar();
    content.querySelector('.game-menu-entry[aria-pressed="true"]')?.focus();
  }
  async function prepareGame(id) {
    releaseGame();
    const token = loadGeneration;
    currentId = id;
    translateToolbar();
    content.setAttribute("aria-busy", "true");
    let entry, failure;
    try {
      entry = await WorkTimeApp.games.load(id);
    } catch (error) {
      failure = error;
    }
    return () => {
      if (disposed || token !== loadGeneration || state === "closing") return;
      content.removeAttribute("aria-busy");
      try {
        if (!entry) throw failure || Error("Game unavailable");
        abort = new window.AbortController();
        instance = entry.create({ container: content, signal: abort.signal });
        if (!instance || typeof instance.dispose !== "function")
          throw Error("Game must return a disposable instance");
        try {
          window.localStorage.setItem(recentGameKey, id);
        } catch {
          // Playing remains available when preference storage is blocked.
        }
        notifySize();
        call(document.hidden ? "pause" : "resume");
      } catch (error) {
        console.error("Game startup failed", error);
        releaseGame();
        const message = document.createElement("p");
        message.dataset.gameError = "";
        message.setAttribute("role", "alert");
        message.textContent = t("games.failed");
        content.append(message);
      }
    };
  }
  async function launch(id) {
    if (!archiveReady) return;
    if (archiveFailure) {
      reportStorageIssue(archiveFailure.code);
      return;
    }
    try {
      if (gameArchive.pendingRecovery()) {
        reportStorageIssue("recovery");
        return;
      }
    } catch {
      // Games remain playable when the browser blocks persistent storage.
    }
    if (disposed || !["closed", "open"].includes(state)) return;
    if (!WorkTimeApp.games.get(id)) return;
    if (state === "closed") {
      await requestSettingsLeave(() => expansion.open(() => prepareGame(id)));
    } else {
      const mount = await prepareGame(id);
      mount();
      if (state === "open") exitButton.focus({ preventScroll: true });
    }
  }
  function finishExit() {
    call("pause");
    releaseGame();
  }
  function exit() {
    if (disposed || state === "closed" || state === "closing") return;
    loadGeneration++;
    // Pausing or aborting the game can redraw the board. Keep the painted
    // game size and in-flight effects until the frame is transparent.
    if (!viewport.hidden) {
      const { width, height } = content.getBoundingClientRect();
      exitSize = {
        width: content.style.width,
        height: content.style.height,
        flex: content.style.flex,
      };
      Object.assign(content.style, {
        width: width + "px",
        height: height + "px",
        flex: "none",
      });
    }
    try {
      for (const motion of content.getAnimations?.({ subtree: true }) || []) {
        if (motion.playState === "running") motion.pause();
      }
    } catch {
      // An unavailable animation effect must not block the exit.
    }
    void expansion.close();
  }
  function refreshLanguage() {
    idleMottos.forEach((item, index) => {
      item.textContent = t(
        index === 0 ? "games.idleMotto" : "games.idleMotto" + (index + 1),
      );
    });
    const focused = document.activeElement;
    const gameId = focused?.dataset.game;
    const menu = focused?.closest(
      ".game-menu-header, .game-library",
    )?.parentElement;
    const play = focused?.classList.contains("game-menu-play");
    sidebarMenu = renderMenu(sidebar);
    if (state === "opening" || state === "open") {
      translateToolbar();
      if (content.querySelector("[data-game-error]"))
        content.querySelector("[data-game-error]").textContent =
          t("games.failed");
      else if (!currentId) shellMenu = renderMenu(content);
    }
    const selector = gameId
      ? `[data-game="${gameId}"]`
      : play
        ? ".game-menu-play"
        : null;
    if (selector) menu?.querySelector(selector)?.focus();
  }
  function rememberIdlePointer(event) {
    if (event.pointerType === "touch") return;
    const moved =
      idlePointer?.x !== event.clientX || idlePointer?.y !== event.clientY;
    idlePointer = { x: event.clientX, y: event.clientY };
    // Keep the cover as the sidebar reappears beneath a stationary pointer.
    if (
      !coverOnReturn ||
      workspace.classList.contains("is-game-expanded") ||
      !(event.type === "pointerdown" || (event.type === "pointermove" && moved))
    )
      return;
    coverOnReturn = false;
    if (interactingWithSidebar()) hideIdleCover();
  }
  events.listen(document, "pointermove", rememberIdlePointer);
  events.listen(document, "pointerdown", rememberIdlePointer);
  events.listen(document, "pointerleave", () => {
    idlePointer = null;
    refreshIdleCover();
  });
  events.listen(sidebar, "pointerenter", (event) => {
    if (!coverOnReturn && !document.hidden && event.pointerType !== "touch")
      hideIdleCover();
  });
  events.listen(sidebar, "pointerleave", (event) => {
    rememberIdlePointer(event);
    refreshIdleCover();
  });
  events.listen(sidebar, "focusin", () => {
    if (!document.hidden && !workspace.classList.contains("is-game-expanded")) {
      coverOnReturn = false;
      hideIdleCover();
    }
  });
  events.listen(sidebar, "focusout", () => {
    window.queueMicrotask(refreshIdleCover);
  });
  events.listen(document, "visibilitychange", refreshIdleCover);
  const idleObserver = new window.MutationObserver(refreshIdleCover);
  idleObserver.observe(sidebar, {
    attributes: true,
    attributeFilter: ["hidden"],
  });
  events.listen(
    workspace,
    "worktime:workspaceexpansionchange",
    refreshIdleCover,
  );
  const unlistenHover = compat.listen(hoverDevice, refreshIdleCover);
  events.listen(exitButton, "mousedown", (event) => {
    if (currentId && event.button === 0) event.preventDefault();
  });
  events.listen(
    document,
    "keydown",
    (event) => {
      if (state !== "closing") return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  events.listen(panel, "keydown", (event) => {
    if (state === "closed") return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (state === "open" && currentId) showMenu();
      else exit();
    }
  });
  events.listen(document, "visibilitychange", () => {
    if (state !== "opening" && state !== "open") return;
    call(document.hidden ? "pause" : "resume");
  });
  events.listen(document, "worktime:languagechange", refreshLanguage);
  function archiveChanged() {
    if (handlingArchiveChange || disposed) return;
    if (!currentId) {
      sidebarMenu.refreshProgress();
      shellMenu?.refreshProgress();
      return;
    }
    handlingArchiveChange = true;
    try {
      expansion.reset();
      refreshLanguage();
    } finally {
      handlingArchiveChange = false;
    }
  }
  events.listen(window, "worktime:gamearchive", archiveChanged);
  events.listen(window, "storage", (event) => {
    if (event.key === gameArchive.REVISION || event.key === gameArchive.JOURNAL)
      archiveChanged();
    else if (
      !currentId &&
      (event.key === gameArchive.keys[selectedId] || event.key === null)
    )
      archiveChanged();
  });
  // Content dimensions also change when translated toolbar labels wrap.
  const contentObserver = new window.ResizeObserver(notifySize);
  contentObserver.observe(content);
  refreshLanguage();
  if (selectedId && selectedId === recentGame) warmSelection(selectedId);
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      toolbarView.dispose();
      expansion.dispose();
      hideIdleCover();
      idleObserver.disconnect();
      unlistenHover();
      releaseGame();
      events.dispose();
      contentObserver.disconnect();
      sidebarMenu?.dispose();
      sidebar.replaceChildren();
    },
  };
};
