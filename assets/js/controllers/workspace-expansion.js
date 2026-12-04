"use strict";
/** Own the transition, focus and scroll lock for a full-width workspace. */
WorkTimeApp.ui.createWorkspaceExpansion = function ({
  shell,
  header,
  content,
  returnFocus,
  onChange = () => {},
  onFadeOut = () => {},
}) {
  const disposeFooter = WorkTimeApp.ui.createSiteFooter(shell, true);
  const workspace = document.querySelector(".workspace");
  const left = workspace.querySelector(":scope > .work-main");
  const right = workspace.querySelector(":scope > .editor");
  const body = left.querySelector(":scope > .work-body");
  const calendarFooter = left.querySelector(":scope > .calendar-footer");
  const surface = shell.querySelector(":scope > .game-surface");
  const footer = shell.querySelector(":scope > .workspace-footer");
  const background = [left, right];
  const compat = WorkTimeApp.ui.animationCompat;
  const timing = compat.workspaceMotion;
  let state = "closed",
    revision = 0,
    disposed = false,
    ready,
    initial,
    sidebar,
    app,
    geometry;

  function setState(value) {
    state = value;
    shell.dataset.state = value;
    onChange(value);
    workspace.dispatchEvent(new Event("worktime:workspaceexpansionchange"));
  }
  function measureShell(bounds) {
    const compact = innerWidth <= 1150;
    const edgeToEdge = innerWidth <= 850;
    const viewport = window.visualViewport;
    shell.classList.toggle("game-shell-compact", compact);
    Object.assign(
      shell.style,
      compact
        ? {
            left: (edgeToEdge ? viewport?.offsetLeft || 0 : bounds.left) + "px",
            top: (viewport?.offsetTop || 0) + "px",
            width:
              (edgeToEdge ? viewport?.width || innerWidth : bounds.width) +
              "px",
            height: (viewport?.height || innerHeight) + "px",
          }
        : { left: "0px", top: "0px", width: "100%", height: "100%" },
    );
  }
  function transformWith(base, transform) {
    return base === "none" ? transform : transform + " " + base;
  }
  function createTrack(element, closed, open) {
    const saved = Object.fromEntries(
      [...Object.keys(closed), "willChange"].map((key) => [
        key,
        element.style[key],
      ]),
    );
    Object.assign(element.style, closed);
    return { element, closed, open, saved, position: 0, running: null };
  }
  function fadeTrack(element, entering = false) {
    const visible = { opacity: getComputedStyle(element).opacity };
    const hidden = { opacity: "0" };
    return createTrack(
      element,
      entering ? hidden : visible,
      entering ? visible : hidden,
    );
  }
  function sidebarRows() {
    const overview = body.querySelector(
      '.summary-sidebar #cards[data-left-place="center"]',
    );
    const rows = overview
      ? [...overview.querySelectorAll("[data-summary-card]")]
      : [body.querySelector(".summary-sidebar [data-left-stage]")];
    return [
      body.querySelector(":scope > .sidebar-brand"),
      body.querySelector(".summary-sidebar > .sidebar-actions"),
      ...rows,
    ].filter((element) => element?.getClientRects().length);
  }
  function measureGeometry() {
    const bounds = workspace.getBoundingClientRect();
    const panel = left.getBoundingClientRect();
    const fullWidth = bounds.right - panel.left;
    const growth = fullWidth - panel.width;
    if (innerWidth <= 850 || panel.width < 1 || growth < 1) {
      measureShell(bounds);
      return;
    }

    const scale = 0.88;
    const viewport = window.visualViewport;
    const visibleRight = viewport
      ? viewport.offsetLeft + viewport.width
      : document.documentElement.clientWidth || innerWidth;
    // Center scaling pulls the right edge inwards. Leave space for the shadow.
    const shrinkInset = (right.offsetWidth * (1 - scale)) / 2;
    const room = visibleRight - bounds.right + shrinkInset - 8;
    const slide = Math.min(88, Math.max(0, room));
    sidebar.open.transform = transformWith(
      sidebar.closed.transform,
      `translateX(${slide}px) scale(${scale})`,
    );

    const look = getComputedStyle(left);
    const calendarHeader = body.querySelector(":scope > .workspace-header");
    const calendarContent = body.querySelector(":scope > section.panel");
    const headerBox = calendarHeader?.getBoundingClientRect();
    const rows = sidebarRows();
    const footerHeight = footer.style.minHeight;
    if (innerWidth > 1150)
      footer.style.minHeight = calendarFooter.offsetHeight + "px";
    const offsetX = panel.left - bounds.left - workspace.clientLeft;
    const backdrop = document.createElement("div");
    backdrop.className = "workspace-expansion-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    Object.assign(backdrop.style, {
      left: offsetX + "px",
      top: panel.top - bounds.top - workspace.clientTop + "px",
      width: fullWidth + "px",
      height: panel.height + "px",
      background: look.background,
      border: look.border,
      borderRadius: look.borderRadius,
      boxShadow: look.boxShadow,
    });
    const fill = document.createElement("div");
    fill.className = "workspace-expansion-fill";
    fill.style.background = getComputedStyle(surface).background;
    backdrop.append(fill);
    const backgroundTrack = createTrack(
      backdrop,
      { transform: "scaleX(" + panel.width / fullWidth + ")" },
      { transform: "scaleX(1)" },
    );
    const rowTracks = rows.map((element) => fadeTrack(element));
    // Extend the divider independently so the live header never rescales.
    const divider = document.createElement("div");
    divider.className = "workspace-expansion-divider";
    let dividerTrack;
    if (headerBox?.width) {
      const style = getComputedStyle(calendarHeader);
      const position = headerBox.bottom - bounds.top - workspace.clientTop;
      Object.assign(divider.style, {
        left: offsetX + "px",
        top: position - parseFloat(style.borderBottomWidth) + "px",
        backgroundColor: "var(--line)",
        height: style.borderBottomWidth,
        width: fullWidth + "px",
      });
      dividerTrack = createTrack(
        divider,
        {
          transform:
            `translateX(${headerBox.left - panel.left}px) ` +
            `scaleX(${headerBox.width / fullWidth})`,
        },
        { transform: "translateX(0px) scaleX(1)" },
      );
    }
    const exchange = [
      ...[
        calendarHeader,
        calendarContent,
        body.querySelector(":scope > .workspace-column-divider"),
        dividerTrack && divider,
      ]
        .filter(Boolean)
        .map((element) => fadeTrack(element)),
      ...[fill, header, content].map((element) => fadeTrack(element, true)),
    ];
    measureShell(bounds);
    left.before(backdrop);
    if (dividerTrack) left.before(divider);
    workspace.classList.add("has-expansion-backdrop");
    return {
      backdrop,
      backgroundTrack,
      dividerTrack,
      rowTracks,
      footerHeight,
      exchange,
      tracks: [backgroundTrack, dividerTrack, ...rowTracks, ...exchange].filter(
        Boolean,
      ),
    };
  }
  function stopMotion() {
    const samples = [sidebar, app, ...(geometry?.tracks || [])]
      .filter((track) => track.running)
      .map((track) => {
        const style = getComputedStyle(track.element);
        const painted = Object.fromEntries(
          Object.keys(track.closed).map((key) => [key, style[key]]),
        );
        return { track, painted, progress: track.running.animation.progress() };
      });
    for (const { track, painted, progress } of samples) {
      const { animation, from, to } = track.running;
      track.position = from + (to - from) * progress;
      track.running = null;
      animation.cancel();
      Object.assign(track.element.style, painted, {
        willChange: track.saved.willChange,
      });
    }
  }
  function clearGeometry() {
    if (!geometry) return;
    for (const track of geometry.tracks)
      Object.assign(track.element.style, track.saved);
    const transitionProperty = left.style.transitionProperty;
    left.style.transitionProperty = "color";
    workspace.classList.remove("has-expansion-backdrop");
    // Commit the restored panel paint with its theme fade suppressed while the
    // matching backdrop is still present.
    getComputedStyle(left).getPropertyValue("background-color");
    geometry.dividerTrack?.element.remove();
    geometry.backdrop.remove();
    footer.style.minHeight = geometry.footerHeight;
    left.style.transitionProperty = transitionProperty;
    geometry = null;
  }
  function restore(focus) {
    if (state === "closed") return;
    ++revision;
    stopMotion();
    shell.hidden = true;
    Object.assign(shell.style, app.saved);
    Object.assign(right.style, sidebar.saved);
    clearGeometry();
    workspace.classList.remove("is-game-expanded", "is-game-transitioning");
    background.forEach((panel, index) => (panel.inert = initial.inert[index]));
    document.documentElement.style.overflow = initial.overflow;
    window.scrollTo(initial.x, initial.y);
    initial = ready = sidebar = app = null;
    setState("closed");
    if (focus) returnFocus()?.focus({ preventScroll: true });
  }
  function duration(track, opening, base) {
    return Math.round(base * Math.abs(Number(opening) - track.position));
  }
  function play(track, opening, time, delay, easing, startTime) {
    const { element, closed, open, saved } = track;
    const target = opening ? open : closed;
    const to = Number(opening);
    if (!time) {
      track.position = to;
      Object.assign(element.style, target);
      return Promise.resolve();
    }
    const keys = Object.keys(closed);
    const from = Object.fromEntries(
      keys.map((key) => [key, element.style[key]]),
    );
    element.style.willChange = keys.join(", ");
    const animation = compat.animateHeld(
      element,
      [from, target],
      { duration: time, delay, easing, fill: "both" },
      startTime,
    );
    const running = { animation, from: track.position, to };
    track.running = running;
    Object.assign(element.style, target);
    return animation.finished.then(() => {
      if (track.running !== running) return;
      track.running = null;
      track.position = to;
      animation.cancel();
      element.style.willChange = saved.willChange;
    });
  }
  async function transition(opening, animate = true) {
    const token = ++revision;
    stopMotion();
    const current = () => token === revision && !disposed;
    const motion = animate && !document.hidden;
    const timings = opening ? timing.open : timing.close;
    const fadeTracks = geometry ? geometry.exchange : [app];
    const sideTime =
      motion && geometry ? duration(sidebar, opening, timings.sidebar) : 0;
    const expandTime =
      motion && geometry
        ? duration(geometry.backgroundTrack, opening, timings.expand)
        : 0;
    const expandAt =
      opening && expandTime
        ? Math.round(timings.expandAt * (1 - sidebar.position))
        : 0;
    const sideAt =
      !opening && sideTime && expandTime
        ? Math.round(timings.sidebarAt * geometry.backgroundTrack.position)
        : 0;
    workspace.classList.add("is-game-transitioning");
    const playLayout = () => {
      const startTime = document.timeline?.currentTime;
      const animations = [
        play(
          sidebar,
          opening && !!geometry,
          sideTime,
          sideAt,
          timing.sideEase,
          startTime,
        ),
      ];
      const animateTrack = (track, base, delay, easing) => {
        const time = motion ? duration(track, opening, base) : 0;
        animations.push(play(track, opening, time, delay, easing, startTime));
      };
      if (geometry) {
        const { backgroundTrack, dividerTrack, rowTracks } = geometry;
        for (const track of [backgroundTrack, dividerTrack])
          if (track)
            animateTrack(track, timings.expand, expandAt, timing.expandEase);
        const rows = opening ? rowTracks : [...rowTracks].reverse();
        const { duration: rowDuration, stagger, maxStagger } = timing.summary;
        const span = Math.min(
          Math.max(0, rows.length - 1) * stagger,
          maxStagger,
        );
        rows.forEach((track, index) => {
          const delay = Math.round(
            (index * span) / Math.max(1, rows.length - 1),
          );
          animateTrack(track, rowDuration, delay, timing.sideEase);
        });
      }
      return Promise.all(animations);
    };
    const fade = () => {
      const startTime = document.timeline?.currentTime;
      const base = geometry ? timings.fade : timing.compact;
      return Promise.all(
        fadeTracks.map((track) =>
          play(
            track,
            opening,
            motion ? duration(track, opening, base) : 0,
            0,
            "ease-in-out",
            startTime,
          ),
        ),
      );
    };
    if (geometry) void play(app, true, 0);
    if (opening) {
      await Promise.all([playLayout(), ready]);
      if (!current()) return;
      await fade();
      if (!current()) return;
      workspace.classList.remove("is-game-transitioning");
      setState("open");
    } else {
      await fade();
      if (!current()) return;
      onFadeOut();
      if (!current()) return;
      await playLayout();
      if (current()) restore(true);
    }
  }
  function settle() {
    if (state === "closed") return;
    stopMotion();
    clearGeometry();
    if (state === "closing") {
      restore(true);
      return;
    }
    geometry = measureGeometry();
    if (state === "opening") {
      if (!geometry) void play(app, false, 0);
      void transition(true, false);
      return;
    }
    void play(sidebar, !!geometry, 0);
    void play(app, true, 0);
    for (const track of geometry?.tracks || []) void play(track, true, 0);
  }
  function focusable() {
    if (state !== "open") return [];
    return [
      ...shell.querySelectorAll(
        "button, a[href], input, select, textarea, summary, [tabindex]",
      ),
    ].filter(
      (element) =>
        !element.disabled &&
        element.tabIndex >= 0 &&
        element.getClientRects().length &&
        !element.closest("[inert]"),
    );
  }
  function keydown(event) {
    if (event.key !== "Tab") return;
    const elements = focusable();
    const index = elements.indexOf(document.activeElement);
    if (
      !elements.length ||
      (event.shiftKey ? index <= 0 : index < 0 || index === elements.length - 1)
    ) {
      event.preventDefault();
      (event.shiftKey ? elements.at(-1) : elements[0])?.focus();
    }
  }
  function focusin(event) {
    if (
      state !== "closed" &&
      !shell.contains(event.target) &&
      !document.querySelector("dialog:modal")
    )
      (focusable()[0] || shell).focus({ preventScroll: true });
  }
  function visibility() {
    if (document.hidden) settle();
  }
  shell.addEventListener("keydown", keydown);
  document.addEventListener("focusin", focusin);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("resize", settle);
  window.visualViewport?.addEventListener("resize", settle);
  shell.dataset.state = state;
  return {
    get isOpen() {
      return state !== "closed";
    },
    open(contentReady) {
      if (disposed || state === "open" || state === "opening") return;
      if (state === "closed") {
        if (workspace.classList.contains("is-game-expanded")) return;

        for (const panel of [left, right]) WorkTimeApp.ui.motion?.stop(panel);
        const style = getComputedStyle(right);
        initial = {
          inert: background.map((panel) => panel.inert),
          overflow: document.documentElement.style.overflow,
          x: scrollX,
          y: scrollY,
        };
        sidebar = createTrack(
          right,
          { opacity: style.opacity, transform: style.transform },
          { opacity: "0", transform: style.transform },
        );
        app = createTrack(shell, { opacity: "0" }, { opacity: "1" });
        document.documentElement.style.overflow = "hidden";
        shell.hidden = false;
        geometry = measureGeometry();
        shell.focus({ preventScroll: true });
        background.forEach((panel) => (panel.inert = true));
        workspace.classList.add("is-game-expanded");
      }
      ready = contentReady;
      setState("opening");
      void transition(true);
    },
    close() {
      if (disposed || state === "closed" || state === "closing") return;
      setState("closing");
      void transition(false);
    },
    reset() {
      restore(false);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      restore(false);
      disposeFooter();
      shell.removeEventListener("keydown", keydown);
      document.removeEventListener("focusin", focusin);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", settle);
      window.visualViewport?.removeEventListener("resize", settle);
    },
  };
};

WorkTimeApp.ui.closeWorkspacePage = function (workspace) {
  const expanded = () => workspace.classList.contains("is-game-expanded");
  if (!expanded()) return;
  const request = new Event("worktime:workspacepageclose", {
    cancelable: true,
  });
  if (workspace.dispatchEvent(request) || !expanded()) return;
  return new Promise((resolve) => {
    const onChange = () => {
      if (expanded()) return;
      workspace.removeEventListener(
        "worktime:workspaceexpansionchange",
        onChange,
      );
      resolve();
    };
    workspace.addEventListener("worktime:workspaceexpansionchange", onChange);
  });
};

/** Animate the panel's paint while its live views keep their layout. */
WorkTimeApp.ui.createWorkspacePageTransition = function ({
  document,
  window,
  workspace,
  panel,
  toolbar,
  viewport,
  shell,
  titleId,
  closeSettings,
  returnFocus,
  onEscape,
  onChange,
  onFadeOut = () => {},
}) {
  const compat = WorkTimeApp.ui.animationCompat;
  const timing = compat.workspaceMotion;
  const compact = window.matchMedia("(max-width: 1150px)");
  const body = panel.querySelector(":scope > .work-body");
  const header = shell
    ? body.querySelector(":scope > .workspace-header")
    : toolbar.parentElement;
  const columnDivider = body.querySelector(".workspace-column-divider");
  const dividerHeading = columnDivider.querySelector(
    ".workspace-column-divider-heading",
  );
  const headerRule = header.querySelector(".workspace-header-divider");
  const leadingRule = headerRule.querySelector(
    ".workspace-header-divider-leading",
  );
  const brand = body.querySelector(":scope > .sidebar-brand");
  const footer = panel.querySelector(":scope > .calendar-footer");
  const content = (shell ?? viewport).closest(".workspace-content");
  const calendarContent = content.querySelector("#panelContent");
  const sidebar = workspace.querySelector(":scope > .editor");
  const pageLayers = [toolbar, viewport];
  const paintLayers = shell ? [toolbar, shell] : pageLayers;
  if (shell) {
    toolbar.classList.add("workspace-page-toolbar");
    toolbar.hidden = true;
    header.append(toolbar);
  }
  const stateHost = shell ?? viewport;
  const attributes = ["tabindex", "role", "aria-modal", "aria-labelledby"];
  let state = "closed";
  let revision = 0;
  let displayed = false;
  let disposed = false;
  let original;
  let calendar = [];
  let effects = [];
  let frame;
  let pinnedPage;
  let queuedOpen;

  function setState(value) {
    state = value;
    stateHost.dataset.state = value;
    onChange(value);
    workspace.dispatchEvent(new Event("worktime:workspaceexpansionchange"));
  }

  function setLayout(show) {
    if (show === displayed) return;
    displayed = show;
    const root = document.documentElement;
    if (show && frame) {
      header.style.minHeight = frame.headerHeight + "px";
      if (
        root.clientWidth < window.innerWidth &&
        window.getComputedStyle(root).scrollbarGutter === "auto"
      )
        root.style.scrollbarGutter = "stable";
    }
    workspace.classList.toggle("is-game-panel", show);
    for (const layer of paintLayers) layer.hidden = !show && !pinnedPage;
    if (show) {
      if (shell) for (const layer of paintLayers) layer.inert = false;
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      panel.setAttribute("aria-labelledby", titleId);
      root.style.overflow = "hidden";
      alignCompactPanel();
      shell?.focus({ preventScroll: true });
    } else {
      header.style.minHeight = original.headerMinHeight;
      root.style.overflow = original.overflow;
      root.style.scrollbarGutter = original.scrollbarGutter;
      for (const [element, x, y] of original.scrolls) {
        element.scrollLeft = x;
        element.scrollTop = y;
      }
      window.scrollTo(original.x, original.y);
      for (const name of attributes.slice(1)) restoreAttribute(name);
    }
  }

  function restoreAttribute(name) {
    const value = original.attributes[name];
    if (value === null) panel.removeAttribute(name);
    else panel.setAttribute(name, value);
  }

  function clearEffects() {
    for (const { layer, saved, animation } of effects) {
      animation?.cancel();
      Object.assign(layer.style, saved);
    }
    effects = [];
  }

  function canAnimate() {
    return !document.hidden;
  }

  function pinPagePaint() {
    pinnedPage = paintLayers.map((layer) => {
      const box = layer.getBoundingClientRect();
      const style = window.getComputedStyle(layer);
      const fixed = {
        position: "fixed",
        left: box.left + "px",
        top: box.top + "px",
        width: box.width + "px",
        height: box.height + "px",
        boxSizing: "border-box",
        paddingTop: style.paddingTop,
        paddingBottom: style.paddingBottom,
        pointerEvents: "none",
        zIndex: "10",
      };
      const saved = Object.fromEntries(
        Object.keys(fixed).map((key) => [key, layer.style[key]]),
      );
      return { layer, fixed, saved };
    });
    for (const { layer, fixed } of pinnedPage)
      Object.assign(layer.style, fixed);
  }

  function releasePagePaint() {
    if (!pinnedPage) return;
    for (const { layer, saved } of pinnedPage) {
      layer.hidden = true;
      Object.assign(layer.style, saved);
    }
    pinnedPage = undefined;
  }

  function play(tracks) {
    const startTime = document.timeline?.currentTime;
    const motion = canAnimate();
    effects.push(...tracks);
    for (const effect of tracks) {
      const {
        layer,
        frames,
        duration,
        delay = 0,
        easing = timing.game.fadeEase,
        segmentEasings,
        offsets,
      } = effect;
      const from = frames[0];
      const to = frames.at(-1);
      const keys = Object.keys(to);
      effect.saved = Object.fromEntries(
        keys.map((key) => [key, layer.style[key]]),
      );
      if (
        motion &&
        (frames.length > 2 || keys.some((key) => from[key] !== to[key]))
      )
        effect.animation = compat.animateHeld(
          layer,
          offsets
            ? frames.map((pose, index) => ({
                ...pose,
                offset: offsets[index],
                easing: segmentEasings?.[index] ?? easing,
              }))
            : frames,
          {
            duration,
            delay,
            easing: offsets ? "linear" : easing,
            fill: "both",
          },
          startTime,
        );
      Object.assign(layer.style, to);
    }
    return Promise.all(tracks.map(({ animation }) => animation?.finished));
  }

  function fadeTrack(layer, entering, duration, sampled, options = {}) {
    const style = window.getComputedStyle(layer);
    const visible = { opacity: style.opacity };
    const hidden = { opacity: "0" };
    if (options.transform) {
      visible.transform = style.transform;
      hidden.transform =
        options.transform +
        (style.transform === "none" ? "" : " " + style.transform);
    }
    const from = entering ? hidden : visible;
    return {
      layer,
      frames: [
        Object.fromEntries(
          Object.keys(from).map((key) => [
            key,
            sampled?.get(layer)?.[key] ?? from[key],
          ]),
        ),
        entering ? visible : hidden,
      ],
      duration,
      delay: options.delay,
      easing: options.easing,
    };
  }

  function fadePage(entering, sampled) {
    const wide = motionWidth();
    const wideDuration = entering ? timing.game.fade : timing.game.close.fade;
    const duration =
      (wide ? wideDuration : timing.game.compactFade) +
      (entering ? timing.game.fadeInExtra : 0);
    if (entering && wide) {
      const lead = timing.game.titleLead;
      return play([
        fadeTrack(toolbar, true, duration - lead, sampled),
        fadeTrack(viewport, true, duration - lead, sampled, { delay: lead }),
      ]);
    }
    return play(
      pageLayers.map((layer) => fadeTrack(layer, entering, duration, sampled)),
    );
  }

  function motionWidth() {
    return window.innerWidth > 850 && sidebar;
  }

  function measureFrame() {
    if (!canAnimate() || !motionWidth()) return;
    const bounds = workspace.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const width = bounds.right - box.left;
    const growth = width - box.width;
    if (box.width < 1 || growth < 1) return;

    const visual = window.visualViewport;
    const viewportRight = visual
      ? visual.offsetLeft + visual.width
      : document.documentElement.clientWidth || window.innerWidth;
    const scale = 0.88;
    const slide = Math.min(
      88,
      Math.max(
        0,
        viewportRight -
          bounds.right +
          (sidebar.offsetWidth * (1 - scale)) / 2 -
          8,
      ),
    );
    const frameLeft = box.left - bounds.left - workspace.clientLeft;
    const style = window.getComputedStyle(panel);
    const backdrop = document.createElement("div");
    backdrop.className = "workspace-expansion-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    Object.assign(backdrop.style, {
      left: frameLeft + "px",
      top: box.top - bounds.top - workspace.clientTop + "px",
      width: width + "px",
      height: box.height + "px",
      background: style.background,
      border: style.border,
      borderRadius: style.borderRadius,
      boxShadow: style.boxShadow,
    });
    const headerBox = header.getBoundingClientRect();
    const dividerHeadingHeight = Math.max(
      0,
      headerBox.bottom - body.getBoundingClientRect().top,
    );
    const headerStyle = window.getComputedStyle(header);
    const headerPaint = document.createElement("div");
    headerPaint.className = "workspace-expansion-header";
    Object.assign(headerPaint.style, {
      top: headerBox.top - box.top - panel.clientTop + "px",
      height: headerBox.height + "px",
      background: headerStyle.background,
    });
    backdrop.append(headerPaint);
    const split = Math.max(0, headerBox.left - box.left - panel.clientLeft);
    const ruleWidth = split + headerBox.width;
    const centerShift = growth / 2;
    const footerWidth = footer.getBoundingClientRect().width;
    const geometry = [];
    function track(layer, frames, stage = "layout") {
      geometry.push({ layer, frames, stage });
    }
    // Keep a brief stationary pose between the slide and the resize.
    const centered = { leftShift: centerShift, widthAdded: 0 };
    const poses = [
      { leftShift: 0, widthAdded: 0 },
      centered,
      centered,
      { leftShift: 0, widthAdded: growth },
    ];
    // Position and size use the same layout path so the live panel, its rule
    // and the backdrop land on the same painted frame.
    track(
      backdrop,
      poses.map(({ widthAdded, leftShift }) => ({
        width: box.width + widthAdded + "px",
        left: frameLeft + leftShift + "px",
      })),
    );
    track(
      panel,
      poses.map(({ leftShift }) => ({ left: leftShift + "px" })),
    );
    // Keep the calendar grid at its current width and center it within each pose.
    track(
      body,
      poses.map(({ widthAdded }) => ({ left: widthAdded / 2 + "px" })),
    );
    track(
      footer,
      poses.map(({ widthAdded }) => ({
        width: footerWidth + widthAdded + "px",
      })),
    );
    // Keep the live rule in the header and offset the calendar's centering.
    // Its final bounds already match the next grid layout when effects clear.
    track(
      headerRule,
      poses.map(({ widthAdded }) => ({
        width: ruleWidth + widthAdded + "px",
        left: -split - widthAdded / 2 + "px",
      })),
    );
    track(
      leadingRule,
      [
        { width: split + "px", opacity: "0" },
        { width: split + "px", opacity: "1" },
      ],
      "heading",
    );
    panel.before(backdrop);
    workspace.classList.add(
      "has-expansion-backdrop",
      "is-game-panel-revealing",
    );
    return {
      headerHeight: headerBox.height,
      dividerHeadingHeight,
      foldedWidth: box.width,
      slide: `translateX(${slide}px) scale(${scale})`,
      geometry,
      backdrop,
    };
  }

  function clearFrame() {
    if (!frame) return;
    const property = panel.style.transitionProperty;
    panel.style.transitionProperty = "color";
    workspace.classList.remove(
      "has-expansion-backdrop",
      "is-game-panel-revealing",
    );
    window.getComputedStyle(panel).getPropertyValue("background-color");
    frame.backdrop.remove();
    panel.style.transitionProperty = property;
    frame = null;
  }

  function playCalendar(entering, sampled, returningHome = false) {
    frame ??= measureFrame();
    const {
      open,
      close,
      settle,
      fadeOverlap,
      layoutEase,
      moveEase,
      fadeEase,
      sideEase,
    } = timing.game;
    const stage = entering ? timing.close : open;
    const { move, resize } = entering ? close : open;
    const moveDelay = entering ? 0 : timing.game.moveDelay;
    const duration = move + settle + resize;
    const firstPhase = entering ? resize : move;
    const secondPhaseAt = firstPhase + settle;
    const offsets = [0, firstPhase / duration, secondPhaseAt / duration, 1];
    const exchange = frame ? timing.game.fade : timing.game.compactFade;
    const contentAt = frame && !entering ? moveDelay + duration - exchange : 0;
    const headingAt = frame
      ? entering
        ? exchange - fadeOverlap
        : Math.max(0, contentAt - exchange + fadeOverlap)
      : 0;
    const phases = {
      layout: {
        duration,
        delay: moveDelay,
        easing: layoutEase,
        segmentEasings: entering
          ? [layoutEase, layoutEase, moveEase]
          : [moveEase, layoutEase, layoutEase],
      },
      heading: {
        duration: exchange,
        delay: headingAt,
        easing: fadeEase,
      },
    };
    const reversingExpansion =
      frame &&
      entering &&
      parseFloat(sampled?.get(frame.backdrop)?.width) >
        frame.foldedWidth + 0.01;
    const tracks = (frame?.geometry || []).map(({ layer, frames, stage }) => {
      const path = entering ? frames.slice().reverse() : frames;
      const pose = sampled?.get(layer);
      const keyframes = pose
        ? stage === "layout" && reversingExpansion
          ? [pose, ...path.slice(1)]
          : [pose, path.at(-1)]
        : path;
      return {
        layer,
        frames: keyframes,
        offsets:
          stage === "layout" && keyframes.length === offsets.length
            ? offsets
            : undefined,
        ...phases[stage],
      };
    });
    const dividerPose = sampled?.get(dividerHeading);
    if (frame && (!entering || dividerPose)) {
      const height = frame.dividerHeadingHeight + "px";
      tracks.push({
        layer: dividerHeading,
        frames: [
          dividerPose ?? { height, opacity: "1" },
          { height, opacity: entering ? "1" : "0" },
        ],
        duration: exchange,
        delay: headingAt,
      });
    }
    const summary =
      returningHome && body.querySelector(":scope > .summary-sidebar");
    const settledAt = Math.max(frame ? duration : 0, headingAt + exchange);
    const reveal = {
      delay: frame ? moveDelay + secondPhaseAt : settledAt,
      duration: frame ? move : timing.summary.duration,
    };
    for (const layer of calendar) {
      if (
        returningHome &&
        (layer === brand ||
          layer === summary ||
          layer === sidebar ||
          layer === columnDivider)
      )
        continue;
      if (layer === sidebar && frame) {
        tracks.push(
          fadeTrack(layer, entering, stage.sidebar, sampled, {
            delay: entering ? stage.sidebarAt : 0,
            transform: frame.slide,
            easing: sideEase,
          }),
        );
      } else {
        const heading = layer === brand || layer.parentElement === header;
        const revealTogether = returningHome && (heading || layer === content);
        const delay = heading ? headingAt : contentAt;
        tracks.push(
          fadeTrack(
            pinnedPage && layer === content ? calendarContent : layer,
            entering,
            revealTogether ? reveal.duration : exchange,
            sampled,
            { delay: revealTogether ? reveal.delay : delay },
          ),
        );
      }
    }
    if (returningHome) {
      tracks.push(...sidebarReturnTracks(summary, reveal));
    }
    return play(tracks);
  }

  function sidebarReturnTracks(summary, reveal) {
    const left = [brand, summary].filter(
      (layer) => layer?.getClientRects().length,
    );
    const { sidebarOverlap, sideEase } = timing.game;
    // Fade the existing divider as a whole, keeping its color and geometry.
    const tracks = [...left, columnDivider].map((layer) =>
      fadeTrack(layer, true, reveal.duration, undefined, {
        delay: reveal.delay,
      }),
    );
    const rightAt =
      reveal.delay +
      (!frame && left.length
        ? Math.max(0, reveal.duration - sidebarOverlap)
        : 0);
    if (sidebar) {
      const duration = frame ? timing.game.close.sidebar : timing.close.sidebar;
      tracks.push(
        fadeTrack(sidebar, true, duration, undefined, {
          delay: rightAt,
          transform: frame?.slide,
          easing: sideEase,
        }),
      );
    }
    return tracks;
  }

  function restore(focus) {
    if (state === "closed") return;
    revision++;
    releasePagePaint();
    setLayout(false);
    clearEffects();
    clearFrame();
    restoreAttribute("tabindex");
    for (const [layer, inert] of original.inert) layer.inert = inert;
    workspace.classList.remove("is-game-expanded", "is-game-transitioning");
    original = null;
    calendar = [];
    setState("closed");
    if (focus) returnFocus()?.focus({ preventScroll: true });
    const queued = queuedOpen;
    if (focus && queued) {
      window.queueMicrotask(() => {
        if (queuedOpen !== queued) return;
        queuedOpen = undefined;
        void transition
          .open(queued.prepare)
          .then(queued.resolve, queued.reject);
      });
    } else cancelQueuedOpen();
  }

  function cancelQueuedOpen() {
    queuedOpen?.resolve();
    queuedOpen = undefined;
  }

  function focusin(event) {
    if (
      state !== "closed" &&
      !panel.contains(event.target) &&
      !document.querySelector("dialog:modal")
    )
      panel.focus({ preventScroll: true });
  }

  function restrictTab(event) {
    if (event.key !== "Tab" || state === "closed") return;
    const items =
      state === "open"
        ? [
            ...panel.querySelectorAll(
              "button, a[href], input, select, textarea, summary, [tabindex]",
            ),
          ].filter(
            (element) =>
              !element.disabled &&
              element.tabIndex >= 0 &&
              element.getClientRects().length &&
              !element.closest("[inert]"),
          )
        : [];
    const index = items.indexOf(document.activeElement);
    if (
      !items.length ||
      (event.shiftKey ? index <= 0 : index < 0 || index === items.length - 1)
    ) {
      event.preventDefault();
      (event.shiftKey ? items.at(-1) : items[0])?.focus();
    }
  }

  function finishMotion() {
    for (const { animation } of effects) animation?.cancel();
  }
  function visibility() {
    if (document.hidden) finishMotion();
  }
  function resize() {
    if (frame) finishMotion();
    if (shell && displayed) alignCompactPanel();
  }
  function alignCompactPanel() {
    if (displayed && state !== "closing" && compact.matches)
      panel.scrollIntoView({ block: "start", behavior: "instant" });
  }
  const unlistenCompact = compat.listen(compact, alignCompactPanel);
  function keydown(event) {
    if (event.defaultPrevented || (shell && event.target?.closest?.("dialog")))
      return;
    restrictTab(event);
    if (shell && state !== "closed" && event.key === "Escape") {
      event.preventDefault();
      void (onEscape ?? transition.close)();
    }
  }
  function onCloseRequested(event) {
    if (state === "closed") return;
    event.preventDefault();
    if (state !== "closing") void (onEscape ?? transition.close)();
  }
  workspace.addEventListener("worktime:workspacepageclose", onCloseRequested);
  panel.addEventListener("keydown", keydown);
  document.addEventListener("focusin", focusin);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("resize", resize);
  stateHost.dataset.state = state;

  const transition = {
    get isOpen() {
      return state !== "closed";
    },
    async open(prepare) {
      if (shell && state === "closing") {
        cancelQueuedOpen();
        return new Promise((resolve, reject) => {
          queuedOpen = { prepare, resolve, reject };
        });
      }
      if (
        disposed ||
        state !== "closed" ||
        workspace.classList.contains("is-game-expanded")
      )
        return;
      const token = ++revision;
      const current = () => token === revision;
      const headerChildren = [...header.children].filter(
        (element) =>
          element !== toolbar && element !== headerRule && !element.hidden,
      );
      calendar = [
        ...headerChildren,
        ...[...body.children].filter(
          (element) => element !== header && element !== content,
        ),
        ...workspace.querySelectorAll(":scope > .editor"),
        content,
        ...panel.querySelectorAll(
          ".calendar-footer > :is(.calendar-foot, #yearLegend)",
        ),
      ];
      const scrolls = [
        ...panel.querySelectorAll(
          "#calendar, #yearCalendar, #cards, [data-left-custom-scroll]",
        ),
      ].map((element) => [element, element.scrollLeft, element.scrollTop]);
      // Disable only the calendar view in the content host, which also owns
      // the game slot.
      const inactive = calendar.map((layer) =>
        layer === content ? calendarContent : layer,
      );
      original = {
        attributes: Object.fromEntries(
          attributes.map((name) => [name, panel.getAttribute(name)]),
        ),
        inert: inactive.map((layer) => [layer, layer.inert]),
        scrolls,
        headerMinHeight: header.style.minHeight,
        overflow: document.documentElement.style.overflow,
        scrollbarGutter: document.documentElement.style.scrollbarGutter,
        x: window.scrollX,
        y: window.scrollY,
      };
      workspace.classList.add("is-game-expanded", "is-game-transitioning");
      panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
      for (const [layer] of original.inert) layer.inert = true;
      try {
        setState("opening");
        const mount = await prepare?.();
        if (!current()) return;
        let leaving;
        const startExit = () => {
          if (current()) return (leaving ??= playCalendar(false));
        };
        const settingsClosed = await closeSettings?.({
          ready: startExit,
          valid: current,
          focus: false,
        });
        if (!current()) return;
        if (settingsClosed === false) {
          restore(Boolean(shell));
          return;
        }
        // With no visible settings page, the sidebar has no separate exit.
        await startExit();
        if (!current()) return;
        setLayout(true);
        clearEffects();
        clearFrame();
        mount?.();
        if (!current()) return;
        await fadePage(true);
        if (!current()) return;
        clearEffects();
        workspace.classList.remove("is-game-transitioning");
        setState("open");
      } catch (error) {
        if (current()) restore(Boolean(shell));
        throw error;
      }
    },
    async close() {
      cancelQueuedOpen();
      if (state === "closed" || state === "closing") return;
      const token = ++revision;
      const sampled = new Map(
        effects.map(({ layer, frames }) => {
          const style = window.getComputedStyle(layer);
          return [
            layer,
            Object.fromEntries(
              Object.keys(frames.at(-1)).map((key) => [key, style[key]]),
            ),
          ];
        }),
      );
      clearEffects();
      workspace.classList.add("is-game-transitioning");
      setState("closing");
      if (displayed) {
        if (shell) {
          panel.focus({ preventScroll: true });
          for (const layer of paintLayers) layer.inert = true;
        }
        const fading = fadePage(false, sampled);
        let home;
        if (motionWidth() && canAnimate()) {
          let resizeTimer;
          const startResize = await Promise.race([
            fading.then(() => false),
            new Promise((resolve) => {
              resizeTimer = window.setTimeout(
                () => resolve(true),
                timing.game.close.resizeAt,
              );
            }),
          ]);
          window.clearTimeout(resizeTimer);
          if (token !== revision) return;
          if (startResize && motionWidth() && canAnimate()) {
            // Keep the fading page in its last full-width position.
            pinPagePaint();
            setLayout(false);
            home = playCalendar(true, undefined, true);
          }
        }
        await fading;
        if (token !== revision) return;
        releasePagePaint();
        onFadeOut();
        if (token !== revision) return;
        if (!home) {
          setLayout(false);
          clearEffects();
          home = playCalendar(true, undefined, true);
        }
        await home;
      } else if (sampled.size) {
        await playCalendar(true, sampled);
      }
      if (token === revision) restore(true);
    },
    reset() {
      cancelQueuedOpen();
      restore(false);
    },
    dispose() {
      disposed = true;
      cancelQueuedOpen();
      restore(false);
      unlistenCompact();
      workspace.removeEventListener(
        "worktime:workspacepageclose",
        onCloseRequested,
      );
      panel.removeEventListener("keydown", keydown);
      if (shell) toolbar.remove();
      document.removeEventListener("focusin", focusin);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", resize);
    },
  };
  return transition;
};
