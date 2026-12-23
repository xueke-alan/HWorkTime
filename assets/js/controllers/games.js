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
  const idleMottos = Array.from({ length: 5 }, (_, index) => {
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
      !!miniId ||
      !!sidebarGame ||
      sidebar.hidden ||
      (workspace.classList.contains("is-game-expanded") && !returning) ||
      !["closed", "closing"].includes(state);
    if (covered || disposed || !hoverDevice.matches) {
      idleWasCovered = covered;
      coverOnReturn = false;
      hideIdleCover();
      return;
    }
    if (returning) coverOnReturn = true;
    if (document.hidden) {
      pauseIdleClock();
      return;
    }
    const enteringTab = idleWasCovered;
    idleWasCovered = false;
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
    sidebarMenu?.refresh();
  }
  const archiveInitialization = gameArchive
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
    loadingId = null,
    lastSize = null,
    exitSize = null;
  const menuHost = document.createElement("div");
  menuHost.className = "game-menu-host";
  const sidebarFailure = document.createElement("div");
  sidebarFailure.className = "game-sidebar-failure";
  sidebarFailure.hidden = true;
  const failureMessage = document.createElement("p");
  failureMessage.setAttribute("role", "alert");
  const retrySidebar = document.createElement("button");
  retrySidebar.type = "button";
  retrySidebar.dataset.ui = "button";
  sidebarFailure.append(failureMessage, retrySidebar);
  let retrySidebarId;
  const miniHost = document.createElement("section");
  miniHost.className = "game-mini-host";
  miniHost.hidden = true;
  const miniToolbar = document.createElement("header");
  miniToolbar.className = "game-mini-toolbar";
  const miniBack = document.createElement("button");
  miniBack.type = "button";
  miniBack.dataset.ui = "button";
  miniBack.className = "game-mini-back";
  const miniTitle = document.createElement("strong");
  const miniContent = document.createElement("div");
  miniContent.className = "game-mini-content";
  miniToolbar.append(miniBack, miniTitle);
  miniHost.append(miniToolbar, miniContent);
  sidebar.append(menuHost, sidebarFailure, miniHost);
  let miniId = null,
    miniPaused = true;
  let sidebarGame;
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
  let sidebarMenu;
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
    onEscape: exit,
    returnFocus() {
      WorkTimeApp.ui.dateInfo.selectTab("games");
      return document.getElementById("date-tab-games");
    },
    onChange(value) {
      state = value;
      syncUsage();
      if (state === "closing") setLoading(null);
      if (state === "closed" && !disposed) {
        if (instance) finishExit();
        else releaseGame();
        sidebarMenu?.refresh();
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
  function syncUsage() {
    const active =
      !disposed &&
      instance &&
      (sidebarGame
        ? !document.hidden && sidebarGame.app.available("sidebar")
        : miniId
          ? !miniHost.hidden && canLaunchMini()
          : state === "open" && !viewport.hidden);
    WorkTimeApp.services.usageStats?.setGame(active ? currentId : null);
  }
  function setLoading(id) {
    if (id === loadingId) return;
    loadingId = id;
    if (!disposed) sidebarMenu?.setLoading(id);
  }
  function releaseGame() {
    loadGeneration++;
    setLoading(null);
    content.removeAttribute("aria-busy");
    abort?.abort();
    abort = null;
    call("dispose");
    instance = null;
    const side = sidebarGame;
    sidebarGame = undefined;
    side?.detach?.();
    if (side?.app.activeMode === "sidebar")
      void side.app.close({ instant: true, focus: false });
    sidebarFailure.hidden = true;
    retrySidebarId = undefined;
    syncUsage();
    currentId = null;
    miniId = null;
    miniPaused = true;
    miniHost.hidden = true;
    miniToolbar.hidden = false;
    miniContent.replaceChildren();
    menuHost.hidden = false;
    lastSize = null;
    content.replaceChildren();
    if (exitSize) {
      Object.assign(content.style, exitSize);
      exitSize = null;
    }
  }
  function notifySize() {
    if (miniId) {
      if (instance && !miniPaused)
        call("resize", {
          width: miniContent.clientWidth,
          height: miniContent.clientHeight,
        });
      return;
    }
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
      !!WorkTimeApp.games.get(id) &&
      !currentId &&
      state === "closed" &&
      !sidebar.hidden;
    if (!isCurrent()) return;
    if (WorkTimeApp.services.resources?.prioritize(id)) return;
    void WorkTimeApp.services.assets
      .script("assets/js/services/game-prefetch.js", { fetchPriority: "low" })
      .then(() => {
        if (isCurrent())
          WorkTimeApp.services.gamePrefetch.select(id, isCurrent);
      })
      .catch(() => {});
  }
  function renderSidebarMenu() {
    sidebarMenu?.dispose();
    sidebarMenu = WorkTimeApp.ui.renderGameMenu(menuHost, {
      selectedId,
      loadingId,
      onSelect(id) {
        selectedId = id;
        warmSelection(id);
      },
      onLaunch: launch,
      storageNotice: () => storageNotice,
    });
    sidebar.append(idleCover);
    if (idleVisible) updateIdleClock();
  }
  function miniIsVisible() {
    if (document.hidden || state !== "closed") return false;
    for (
      let element = sidebar;
      element && element !== workspace;
      element = element.parentElement
    ) {
      if (element.hidden) return false;
      if (
        element.classList.contains("agenda-sidebar") &&
        (!element.classList.contains("agenda-auxiliary-open") ||
          element.classList.contains("agenda-auxiliary-closing"))
      )
        return false;
    }
    return true;
  }
  // Upper sidebar pages and transition input locks can leave a mini game visible.
  function canLaunchMini() {
    if (!miniIsVisible()) return false;
    for (
      let element = sidebar;
      element && element !== workspace;
      element = element.parentElement
    ) {
      if (element.inert) return false;
      if (
        element.classList.contains("editor") &&
        (element.classList.contains("is-settings-open") ||
          element.classList.contains("is-page-settings-open") ||
          element.classList.contains("is-overtime-application-open"))
      )
        return false;
    }
    return true;
  }
  function focusGame(id) {
    menuHost
      .querySelector(`[data-game="${id}"]`)
      ?.focus({ preventScroll: true });
  }
  function syncMiniVisibility() {
    if (!miniId || disposed) return;
    const visible = miniIsVisible();
    syncUsage();
    if (loadingId && !canLaunchMini()) {
      releaseGame();
      refreshIdleCover();
      return;
    }
    if (!instance || miniPaused === !visible) return;
    miniPaused = !visible;
    if (visible) {
      call("resume");
      notifySize();
    } else {
      call("pause", { retainFrame: true });
    }
  }
  function returnFromMini() {
    const id = miniId;
    call("pause");
    releaseGame();
    selectedId = id || selectedId;
    renderSidebarMenu();
    focusGame(selectedId);
    refreshIdleCover();
  }
  async function launchSidebar(id, validRequest) {
    const app = WorkTimeApp.ui.sidebarApps?.forApp(id);
    if (!app) return;
    releaseGame();
    const token = loadGeneration;
    const ownsLoad = () => !disposed && token === loadGeneration;
    const validMenu = () =>
      validRequest() &&
      !sidebar.hidden &&
      WorkTimeApp.ui.dateInfo.isActive("games");
    const valid = () =>
      ownsLoad() && (app.activeMode === "sidebar" || validMenu());
    const closed = await closeSettings?.({
      ready: () => Promise.resolve(),
      valid,
      focus: false,
    });
    if (closed === false || !valid() || !canLaunchMini()) return;
    const side = (sidebarGame = { app, paused: true, detach: undefined });
    currentId = selectedId = id;
    setLoading(id);
    refreshIdleCover();
    try {
      const entry = await WorkTimeApp.games.load(id);
      if (!valid() || !canLaunchMini()) return;
      side.detach = app.attach({
        valid,
        mount(_mode, allowed) {
          if (!allowed() || instance) return;
          abort = new window.AbortController();
          instance = entry.create({
            container: app.panel,
            signal: abort.signal,
            onReturn: () => app.close({ focus: true }),
          });
          if (!instance || typeof instance.dispose !== "function")
            throw Error("Game must return a disposable instance");
          try {
            window.localStorage.setItem(recentGameKey, id);
          } catch {
            // Playing remains available when preference storage is blocked.
          }
        },
        focusTarget: () => instance?.focusTarget?.(),
        focusReturn() {
          if (!menuHost.querySelector(`[data-game="${id}"]`))
            renderSidebarMenu();
          focusGame(id);
        },
        onVisibility: syncSidebarGame,
      });
      await app.open("sidebar");
    } catch (error) {
      if (!valid()) return;
      const origin = document.activeElement;
      releaseGame();
      retrySidebarId = id;
      sidebarFailure.hidden = false;
      if (
        origin === document.body ||
        (origin === document.activeElement && sidebar.contains(origin))
      )
        retrySidebar.focus({ preventScroll: true });
      console.error("Sidebar game startup failed", error);
    } finally {
      if (ownsLoad()) {
        if (!instance) releaseGame();
        else setLoading(null);
      }
      refreshIdleCover();
    }
  }
  function syncSidebarGame() {
    const side = sidebarGame;
    if (!side || disposed) return;
    if (!side.app.activeMode && (instance || sidebar.hidden)) {
      releaseGame();
      refreshIdleCover();
      return;
    }
    if (!instance) return;
    const paused = document.hidden || !side.app.available("sidebar");
    if (side.paused !== paused) {
      side.paused = paused;
      call(paused ? "pause" : "resume");
    }
    syncUsage();
  }
  events.listen(retrySidebar, "click", () => {
    if (retrySidebarId) void launch(retrySidebarId);
  });
  async function launchMini(id, validRequest = () => true) {
    const startedAt =
      id === "game-pocket-pet"
        ? (window.performance?.now() ?? Date.now())
        : undefined;
    releaseGame();
    const token = loadGeneration;
    const ownsLoad = () => !disposed && token === loadGeneration;
    const valid = () =>
      ownsLoad() &&
      validRequest() &&
      !!WorkTimeApp.games.get(id) &&
      !sidebar.hidden &&
      state === "closed";
    const closed = await closeSettings?.({
      ready: () => Promise.resolve(),
      valid,
      focus: false,
    });
    if (closed === false || !valid()) return;
    miniId = currentId = selectedId = id;
    setLoading(id);
    refreshIdleCover();
    try {
      const entry = await WorkTimeApp.games.load(id);
      if (!valid() || !canLaunchMini()) return;
      abort = new window.AbortController();
      instance = entry.create({
        container: miniContent,
        signal: abort.signal,
        onReturn: returnFromMini,
        startedAt,
      });
      if (!instance || typeof instance.dispose !== "function")
        throw Error("Game must return a disposable instance");
      menuHost.hidden = true;
      miniHost.hidden = false;
      miniBack.textContent = t("games.pocketPet.back");
      miniTitle.textContent = t(entry.nameKey);
      miniToolbar.hidden = instance.toolbar === false;
      try {
        window.localStorage.setItem(recentGameKey, id);
      } catch {
        /* Optional preference. */
      }
      setLoading(null);
      syncMiniVisibility();
      (instance.focusTarget?.() ?? miniBack).focus({ preventScroll: true });
    } catch (error) {
      if (!valid() || miniId !== id) return;
      abort?.abort();
      call("dispose");
      instance = null;
      syncUsage();
      miniContent.replaceChildren();
      miniToolbar.hidden = false;
      const message = document.createElement("p");
      message.setAttribute("role", "alert");
      message.dataset.gameError = "";
      message.textContent = t("games.failed");
      const retry = document.createElement("button");
      retry.type = "button";
      retry.dataset.ui = "button";
      retry.className = "game-mini-back";
      retry.dataset.miniRetry = "";
      retry.textContent = t("games.pocketPet.retry");
      events.listen(retry, "click", () => void launch(id));
      miniContent.append(message, retry);
      menuHost.hidden = true;
      miniHost.hidden = false;
      miniBack.textContent = t("games.pocketPet.back");
      miniTitle.textContent = t(WorkTimeApp.games.get(id).nameKey);
      miniBack.focus({ preventScroll: true });
      console.error("Mini game startup failed", error);
    } finally {
      if (ownsLoad() && loadingId === id) {
        if (valid() && !miniHost.hidden) setLoading(null);
        else releaseGame();
      }
    }
  }
  events.listen(miniBack, "click", returnFromMini);
  events.listen(sidebar, "worktime:games-tab-reselect", (event) => {
    if (miniPaused || !canLaunchMini()) return;
    if (
      instance?.requestLeave?.(() => {
        document
          .getElementById("date-tab-games")
          ?.focus({ preventScroll: true });
      })
    )
      event.preventDefault();
  });
  const preventRightClickMenu = (event) => {
    if (
      event.button === 2 &&
      (event.pointerType === "mouse" || event.pointerType === undefined)
    )
      event.preventDefault();
  };
  events.listen(content, "contextmenu", preventRightClickMenu, true);
  events.listen(miniContent, "contextmenu", preventRightClickMenu, true);
  async function prepareGame(id, nameKey, table = false) {
    releaseGame();
    const token = loadGeneration;
    const current = () =>
      !disposed && token === loadGeneration && state !== "closing";
    currentId = id;
    toolbarView.show(nameKey);
    content.setAttribute("aria-busy", "true");
    setLoading(id);
    let entry, failure;
    try {
      entry = await WorkTimeApp.games.load(id);
    } catch {
      if (!current()) return;
      // Failed assets can be requested again, while successful ones stay cached.
      try {
        entry = await WorkTimeApp.games.load(id);
      } catch (error) {
        failure = error;
      }
    } finally {
      if (current()) setLoading(null);
    }
    return () => {
      if (!current()) return;
      content.removeAttribute("aria-busy");
      try {
        if (!entry) throw failure || Error("Game unavailable");
        abort = new window.AbortController();
        const options = { container: content, signal: abort.signal };
        if (entry.rules?.includes("assets/js/games/table-room.js")) {
          const toggle = async () => {
            if (!current() || state !== "open") return;
            const mount = await prepareGame(id, nameKey, !table);
            mount?.();
          };
          if (id !== "game-rummikub")
            toolbarView.show(nameKey, { table, toggle });
          if (!table) options.openOnline = toggle;
          else if (id === "game-rummikub") options.openLocal = toggle;
        }
        instance = table
          ? WorkTimeApp.games.createTableRoom(id.slice(5), options)
          : entry.create(options);
        if (!instance || typeof instance.dispose !== "function")
          throw Error("Game must return a disposable instance");
        try {
          window.localStorage.setItem(recentGameKey, id);
        } catch {
          // Playing remains available when preference storage is blocked.
        }
        notifySize();
        call(document.hidden ? "pause" : "resume");
        syncUsage();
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
  async function launch(id, { valid = () => true } = {}) {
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
    if (disposed || state !== "closed" || !valid()) return;
    const game = WorkTimeApp.games.get(id);
    if (!game) return;
    if (game.presentation === "mini") {
      await requestSettingsLeave(() => {
        if (valid() && WorkTimeApp.games.get(id)) return launchMini(id, valid);
      });
      return;
    }
    if (game.presentation === "sidebar") {
      await requestSettingsLeave(() => {
        if (valid() && WorkTimeApp.games.get(id))
          return launchSidebar(id, valid);
      });
      return;
    }
    await requestSettingsLeave(() => {
      if (
        !disposed &&
        state === "closed" &&
        valid() &&
        WorkTimeApp.games.get(id)
      )
        return expansion.open(() => prepareGame(id, game.nameKey));
    });
  }
  function finishExit() {
    call("pause");
    releaseGame();
  }
  function exit() {
    if (disposed || state === "closed" || state === "closing") return;
    WorkTimeApp.services.usageStats?.setGame(null);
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
    failureMessage.textContent = t("games.failed");
    retrySidebar.textContent = t("games.pocketPet.retry");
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
    renderSidebarMenu();
    const mini = miniId && WorkTimeApp.games.get(miniId);
    if (mini) {
      miniBack.textContent = t("games.pocketPet.back");
      miniTitle.textContent = t(mini.nameKey);
      call("refresh");
      const miniError = miniContent.querySelector("[data-game-error]");
      if (miniError) miniError.textContent = t("games.failed");
      const retry = miniContent.querySelector("[data-mini-retry]");
      if (retry) retry.textContent = t("games.pocketPet.retry");
    }
    const error = content.querySelector("[data-game-error]");
    if (error) error.textContent = t("games.failed");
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
  const refreshSurfaces = () => {
    syncMiniVisibility();
    syncSidebarGame();
    refreshIdleCover();
  };
  events.listen(document, "visibilitychange", refreshSurfaces);
  const idleObserver = new window.MutationObserver(refreshSurfaces);
  idleObserver.observe(sidebar, {
    attributes: true,
    attributeFilter: ["hidden", "inert"],
  });
  for (
    let element = sidebar.parentElement;
    element && element !== workspace;
    element = element.parentElement
  ) {
    idleObserver.observe(element, {
      attributes: true,
      attributeFilter: ["hidden", "class", "inert"],
    });
  }
  events.listen(window, "pagehide", () => {
    if (miniId) {
      miniPaused = true;
      call("pause");
    }
    if (sidebarGame && instance) {
      sidebarGame.paused = true;
      call("pause");
      WorkTimeApp.services.usageStats?.setGame(null);
    }
  });
  events.listen(window, "pageshow", refreshSurfaces);
  events.listen(
    workspace,
    "worktime:workspaceexpansionchange",
    refreshSurfaces,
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
  events.listen(document, "visibilitychange", () => {
    if (state !== "opening" && state !== "open") return;
    call(document.hidden ? "pause" : "resume");
  });
  events.listen(document, "worktime:languagechange", refreshLanguage);
  events.listen(window, "hashchange", () => {
    if (currentId && !WorkTimeApp.games.get(currentId)) {
      if (miniId || sidebarGame) finishExit();
      else exit();
    }
    if (!WorkTimeApp.games.get(selectedId))
      selectedId = WorkTimeApp.games.list()[0]?.id;
    sidebarMenu?.refresh();
    refreshSurfaces();
  });
  function archiveChanged() {
    if (handlingArchiveChange || disposed) return;
    if (sidebarGame) {
      sidebarMenu?.refresh();
      return;
    }
    if (miniId) {
      const id = miniId;
      releaseGame();
      renderSidebarMenu();
      if (canLaunchMini()) void launch(id);
      return;
    }
    if (!currentId) {
      sidebarMenu?.refresh();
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
      (!currentId || miniId) &&
      (gameArchive.storageKeys.includes(event.key) || event.key === null)
    )
      archiveChanged();
  });
  // Content dimensions also change when translated toolbar labels wrap.
  const contentObserver = new window.ResizeObserver(notifySize);
  contentObserver.observe(content);
  contentObserver.observe(miniContent);
  refreshLanguage();
  refreshIdleCover();
  if (selectedId && selectedId === recentGame) warmSelection(selectedId);
  return {
    async open(id, valid) {
      await archiveInitialization;
      if (disposed || !valid()) return;
      if (miniId === id && instance) {
        syncMiniVisibility();
        if (canLaunchMini())
          instance?.focusTarget?.()?.focus({ preventScroll: true });
        return;
      }
      if (currentId === id && sidebarGame?.app.activeMode === "sidebar") {
        await sidebarGame.app.open("sidebar");
        return;
      }
      await launch(id, { valid });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (miniId) call("pause");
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
