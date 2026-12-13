/* Shared motion keeps ordinary renders still; editor titles follow visible headings. */
(() => {
  "use strict";
  const running = new Map();
  const yearCellOrders = new WeakMap();
  const title = Object.freeze({
    duration: 240,
    easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
    enterFrom: Object.freeze({ opacity: 0.4, translate: "6px 0" }),
    enterTo: Object.freeze({ opacity: 1, translate: "0px 0px" }),
    leaveTo: Object.freeze({ opacity: 0, translate: "-6px 0" }),
  });
  const sidebarTitle = Object.freeze({
    duration: 180,
    easing: title.easing,
    enterFrom: Object.freeze({ opacity: 0, translate: "-6px 0px" }),
    enterTo: title.enterTo,
    leaveDuration: 120,
    leaveTo: Object.freeze({ opacity: 0, translate: "6px 0px" }),
  });
  // Date surfaces share one rhythm across navigation, layout and content changes.
  const calendar = Object.freeze({
    workspace: Object.freeze({
      leave: 180,
      enter: 260,
      distance: 24,
      exitEase: "cubic-bezier(0.4, 0, 0.8, 1)",
      enterEase: "cubic-bezier(0.2, 0.65, 0.3, 1)",
    }),
    duration: 520,
    leaveDuration: 400,
    navigationDuration: 320,
    pageNavigationDuration: 520,
    pageNavigationEasing: "cubic-bezier(0.4, 0, 0.2, 1)",
    // Total time from the first month's column start to the shared landing.
    monthNavigationDuration: 540,
    monthNavigationEasing: "cubic-bezier(0.28, 0, 0.36, 1)",
    yearCellLeaveDuration: 140,
    yearCellEnterDuration: 200,
    yearCellStagger: 4,
    yearDisplayLeaveDuration: 360,
    yearDisplayEnterDuration: 280,
    monthColumnDelays: Object.freeze([0, 12, 26, 42, 58, 72, 84]),
    contentDuration: 300,
    contentLeaveDuration: 200,
    analysisEnterDuration: 280,
    analysisLeaveDuration: 180,
    viewOverlapDuration: 0,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
  function animateCalendar(plans, { hold = false } = {}) {
    // All geometry must be read before this write-only phase. Pending native
    // animations resolve together on the next frame, without backdating their
    // clocks to the document-timeline timestamp from before a costly render.
    const { animate, animateHeld } = WorkTimeApp.ui.animationCompat;
    const play = hold ? animateHeld : animate;
    return plans.map(({ element, frames, options }) =>
      play(element, frames, options),
    );
  }
  function playYearCells(grid, entering) {
    stop(grid);
    const leaving = "is-year-cells-leaving";
    const arriving = "is-year-cells-entering";
    const hidden = "is-year-cells-hidden";
    const fade = entering
      ? calendar.yearCellEnterDuration
      : calendar.yearCellLeaveDuration;
    const duration = fade + 41 * calendar.yearCellStagger;
    grid.style.setProperty("--year-cell-duration", duration + "ms");
    const months = [...grid.querySelectorAll(".year-days")];
    for (const month of months) {
      let ranks = yearCellOrders.get(month);
      if (!entering || !ranks) {
        const order = Array.from({ length: 42 }, (_, index) => index);
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
        ranks = [];
        order.forEach((index, rank) => {
          ranks[index] = rank;
        });
        yearCellOrders.set(month, ranks);
      }
      // One animated mask per month, rather than 504 animated date layers.
      // Each tile has its own shuffled threshold on the same elapsed clock.
      const masks = ranks.map((rank) => {
        const delay = ((rank * calendar.yearCellStagger) / fade).toFixed(6);
        const travel = `var(--year-cell-progress) * ${(duration / fade).toFixed(6)}`;
        const alpha = entering
          ? `clamp(0, calc(${travel} - ${delay}), 1)`
          : `clamp(0, calc(1 - ${travel} + ${delay}), 1)`;
        const ink = `rgb(0 0 0 / ${alpha})`;
        return `linear-gradient(${ink}, ${ink})`;
      });
      // Keep dynamic mask paint on the month itself. An inherited custom
      // property here would invalidate all 42 descendants on every frame.
      month.style.setProperty("mask-image", masks.join(","));
      month.style.setProperty(
        "mask-position",
        ranks
          .map(
            (_, index) =>
              `${((index % 7) * 100) / 6}% ${Math.floor(index / 7) * 20}%`,
          )
          .join(","),
      );
    }
    grid.classList.remove(leaving, arriving, hidden);
    const name = entering ? arriving : leaving;
    grid.classList.add(name);
    let resolve,
      timer,
      settled = false;
    const finished = new Promise((done) => {
      resolve = done;
    });
    const complete = (cancelled = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      grid.classList.remove(leaving, arriving);
      grid.classList.toggle(hidden, !entering && !cancelled);
      for (const month of months) {
        month.style.removeProperty("mask-image");
        month.style.removeProperty("mask-position");
      }
      if (running.get(grid) === entry) running.delete(grid);
      resolve();
    };
    const entry = { animation: { finished, cancel: () => complete(true) } };
    running.set(grid, entry);
    const effects =
      grid
        .getAnimations?.({ subtree: true })
        .filter(
          (effect) =>
            effect.animationName ===
            (entering ? "year-cell-enter" : "year-cell-leave"),
        ) || [];
    if (effects.length)
      Promise.all(
        effects.map((effect) => effect.finished.catch(() => {})),
      ).then(() => complete());
    timer = setTimeout(() => complete(), duration + 100);
    return entry.animation;
  }
  const contentMotions = new Set([
    "motion-content",
    "motion-card-content",
    "motion-sidebar-forward",
    "motion-sidebar-back",
    "motion-calendar-view",
    "motion-calendar-year",
  ]);
  let disposed = true,
    titleObserver,
    hasShownEditorHeading = false,
    editorHeadingGroup = null,
    editorHeading = null,
    editorHeadingText = "",
    outgoingEditorTitle = null,
    editorTitleHeld = false;
  const editorHeaders =
    "[data-sidebar-heading], .editor-mode-header, .year-analysis-header, .analysis-sidebar-header";
  function editorContent(element) {
    if (!element || element.matches(editorHeaders)) return [];
    if (!element.querySelector(editorHeaders)) return [element];
    return [...element.children].flatMap(editorContent);
  }
  function clearOutgoingEditorTitle() {
    if (!outgoingEditorTitle) return;
    const { copy, animation } = outgoingEditorTitle;
    outgoingEditorTitle = null;
    copy.remove();
    animation.cancel();
  }
  function leaveEditorTitle(header, group, rowMotion, startTime) {
    clearOutgoingEditorTitle();
    const painted = running.get(group)?.animation && getComputedStyle(group);
    // A portal can hide or unmount before the title change is observed.
    const copy = group.cloneNode(true);
    for (const element of [
      copy,
      ...copy.querySelectorAll("[id], [autofocus]"),
    ]) {
      element.removeAttribute("id");
      element.removeAttribute("autofocus");
    }
    copy.hidden = false;
    copy.inert = true;
    copy.setAttribute("aria-hidden", "true");
    copy.removeAttribute("data-sidebar-heading");
    copy.setAttribute("data-sidebar-heading-outgoing", "");
    header.append(copy);
    const departure = {
      opacity: painted?.opacity || sidebarTitle.enterTo.opacity,
      translate: painted?.translate || sidebarTitle.enterTo.translate,
    };
    const animation = rowMotion
      ? rowMotion.play(
          { element: copy, opacity: departure.opacity },
          {
            entering: false,
            direction: -1,
            distance: rowMotion.timing.headingDistance,
            departure,
            startTime,
          },
        )
      : WorkTimeApp.ui.animationCompat.animate(
          copy,
          [departure, sidebarTitle.leaveTo],
          {
            duration: sidebarTitle.leaveDuration,
            easing: sidebarTitle.easing,
            fill: "both",
          },
        );
    outgoingEditorTitle = {
      copy,
      animation,
      rowMotion,
    };
    void animation.finished.then(() => {
      if (outgoingEditorTitle?.copy === copy) clearOutgoingEditorTitle();
    });
  }
  function refreshEditorTitle(startTime) {
    const header = document.querySelector("#sidebarHeader");
    if (!header || disposed) return null;
    const visible = [...header.children].filter(
      (element) =>
        element.hasAttribute("data-sidebar-heading") &&
        !element.hidden &&
        element.getClientRects().length &&
        getComputedStyle(element).visibility === "visible",
    );
    // Portals can update separately while switching pages. Let any overlap settle.
    if (visible.length > 1) return null;
    const group = visible[0] ?? null;
    const previousGroup = editorHeadingGroup;
    const previous = editorHeading;
    const previousText = editorHeadingText;
    const switchedPage = group !== previousGroup;
    const rowMotion =
      switchedPage &&
      (group?.matches(".sidebar-app-heading") ||
        previousGroup?.matches(".sidebar-app-heading") ||
        (!previousGroup && outgoingEditorTitle?.rowMotion)) &&
      WorkTimeApp.ui.sidebarRowMotion;
    const animate =
      hasShownEditorHeading &&
      !editorTitleHeld &&
      !document.hidden &&
      !document.documentElement.classList.contains("app-loading") &&
      !WorkTimeApp.i18n.changing;
    if (switchedPage) {
      if (previousGroup && animate && header.getClientRects().length)
        leaveEditorTitle(header, previousGroup, rowMotion, startTime);
      stop(previousGroup);
      stop(previous);
      editorHeadingGroup = group;
    }
    if (!group) {
      editorHeading = null;
      editorHeadingText = "";
      return null;
    }

    const heading = group.matches(".analysis-sidebar-header")
      ? group
      : (group.querySelector(".editor-date, h2") ?? group);
    const text = heading.textContent;
    hasShownEditorHeading = true;
    editorHeading = heading;
    editorHeadingText = text;
    if (
      !animate ||
      (!switchedPage &&
        (previous !== heading ||
          text === previousText ||
          heading.hasAttribute("data-number-title") ||
          running.get(group)?.name === "motion-sidebar-title"))
    )
      return group;

    // Optional panels can begin their reveal before exposing the new heading.
    // Keep that reveal on the body so it cannot multiply the title's motion.
    const target = switchedPage ? group : heading;
    const editor = header.parentElement;
    for (
      let parent = target.parentElement;
      parent && parent !== editor;
      parent = parent.parentElement
    ) {
      const entry = running.get(parent);
      if (!entry?.animation) continue;
      const name = entry.name;
      stop(parent);
      for (const content of editorContent(parent)) play(content, name);
    }
    play(target, switchedPage ? "motion-sidebar-title" : "motion-title", 0, {
      rowMotion,
      startTime,
    });
    return group;
  }
  function syncEditorTitle(startTime) {
    document
      .querySelector("#sidebarHeader")
      ?.dispatchEvent(new Event("worktime:sync-sidebar-headings"));
    return refreshEditorTitle(startTime);
  }
  function holdEditorTitle() {
    editorTitleHeld = true;
    clearOutgoingEditorTitle();
    stop(editorHeadingGroup);
    stop(editorHeading);
    return {
      sync: syncEditorTitle,
      leave(group, startTime) {
        if (group && !WorkTimeApp.i18n.changing)
          leaveEditorTitle(
            group.parentElement,
            group,
            WorkTimeApp.ui.sidebarRowMotion,
            startTime,
          );
      },
      release() {
        editorTitleHeld = false;
      },
      cancel: clearOutgoingEditorTitle,
    };
  }
  function playEditorSurface(element, name, delay = 0) {
    stop(element);
    for (const content of editorContent(element)) play(content, name, delay);
    refreshEditorTitle();
  }
  function stop(element) {
    const entry = running.get(element);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.animation?.cancel();
    if (entry.name) {
      element.classList.remove(entry.name);
      element.style.removeProperty("--motion-delay");
    }
    running.delete(element);
  }
  function stopWithin(root) {
    // Only tracked effects need cleanup, regardless of how many year cells exist.
    for (const element of running.keys())
      if (element !== root && root.contains(element)) stop(element);
  }
  function playCalendarPage(
    element,
    direction,
    {
      fadeOnly = false,
      entering = true,
      fromCurrent = false,
      from = null,
      delay = 0,
      axis = "y",
      distance = 24,
      duration,
      easing,
      hold = false,
      startTime,
    } = {},
  ) {
    if (!element) return;
    const current =
      fromCurrent && running.get(element)?.animation
        ? getComputedStyle(element)
        : null;
    const start =
      from ||
      (current && {
        opacity: current.opacity,
        ...(fadeOnly ? {} : { transform: current.transform }),
      });
    stop(element);
    if (disposed || document.hidden) return;
    const rest = fadeOnly ? { opacity: 1 } : { opacity: 1, transform: "none" };
    const shifted = fadeOnly
      ? { opacity: 0 }
      : {
          opacity: 0,
          transform: `${axis === "x" ? "translateX" : "translateY"}(${distance * direction * (entering ? 1 : -1)}px)`,
        };
    const frames = entering
      ? [start || shifted, rest]
      : [start || rest, shifted];
    const { animate, animateHeld } = WorkTimeApp.ui.animationCompat;
    const animation = (hold ? (animateHeld ?? animate) : animate)(
      element,
      frames,
      {
        duration:
          duration ??
          (entering
            ? calendar.analysisEnterDuration
            : calendar.analysisLeaveDuration),
        easing: easing ?? (entering ? calendar.easing : "ease-in"),
        fill: "both",
        delay,
      },
      startTime,
    );
    const entry = { animation };
    running.set(element, entry);
    if (!hold)
      animation.finished.then(() => {
        if (running.get(element) === entry) stop(element);
      });
    return animation;
  }
  function setToggleIcon(button, active, inactiveHref, animate = false) {
    const use = button.querySelector("use");
    const href = active ? "#icon-close" : inactiveHref;
    if (use.getAttribute("href") === href) return;
    const icon = use.ownerSVGElement;
    stop(icon);
    use.setAttribute("href", href);
    if (!animate || disposed || document.hidden) return;
    const angle = active ? 65 : -65;
    const animation = WorkTimeApp.ui.animationCompat.animate(
      icon,
      [
        { opacity: 0.2, transform: `scale(0.55) rotate(${angle}deg)` },
        { opacity: 1, transform: "scale(1) rotate(0deg)" },
      ],
      { duration: 280, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "both" },
    );
    const entry = { animation };
    running.set(icon, entry);
    animation.finished.then(() => {
      if (running.get(icon) === entry) stop(icon);
    });
  }
  function play(
    element,
    name = "motion-content",
    delay = 0,
    { rowMotion, startTime } = {},
  ) {
    if (!element || disposed || document.hidden) return;
    const titleMotion =
      name === "motion-title"
        ? title
        : name === "motion-sidebar-title"
          ? sidebarTitle
          : null;
    const restarting = running.has(element);
    // Continue from the painted state when a user changes tabs mid-transition.
    const current = running.get(element)?.animation
      ? getComputedStyle(element)
      : null;
    const start = current && {
      opacity: current.opacity,
      ...(titleMotion
        ? { translate: current.translate }
        : { transform: current.transform }),
    };
    stop(element);
    if (WorkTimeApp.i18n.changing) return;
    if (titleMotion || contentMotions.has(name)) {
      // A single surface owns the reveal; nested panes should not fade twice.
      for (
        let parent = element.parentElement;
        parent;
        parent = parent.parentElement
      )
        if (running.get(parent)?.animation) return;
      for (const child of running.keys())
        if (element.contains(child)) stop(child);
      const distance =
        name === "motion-calendar-year" &&
        getComputedStyle(element)
          .getPropertyValue("--motion-direction")
          .trim()
          .startsWith("-")
          ? "-6px"
          : "6px";
      const transform =
        name === "motion-card-content"
          ? "translateX(-6px)"
          : name === "motion-sidebar-forward"
            ? "translateX(6px)"
            : name === "motion-sidebar-back"
              ? "translateX(-6px)"
              : name === "motion-calendar-year"
                ? `translateX(${distance})`
                : "translateY(4px)";
      // Keep title movement independent of the fixed CSS baseline.
      const frames = titleMotion
        ? [start || titleMotion.enterFrom, titleMotion.enterTo]
        : [
            start || { opacity: 0.4, transform },
            { opacity: 1, transform: "none" },
          ];
      const animation = rowMotion
        ? rowMotion.play(
            { element, opacity: getComputedStyle(element).opacity },
            {
              entering: true,
              direction: -1,
              distance: rowMotion.timing.headingDistance,
              startTime,
            },
          )
        : WorkTimeApp.ui.animationCompat.animate(
            element,
            frames,
            {
              duration: name.startsWith("motion-calendar")
                ? calendar.navigationDuration
                : name === "motion-card-content"
                  ? calendar.contentDuration
                  : (titleMotion?.duration ?? 240),
              easing:
                name.startsWith("motion-calendar") ||
                name === "motion-card-content"
                  ? calendar.easing
                  : (titleMotion?.easing ?? "cubic-bezier(0.2, 0.65, 0.3, 1)"),
              delay,
              fill: "backwards",
            },
            startTime,
          );
      const entry = { name, animation };
      running.set(element, entry);
      animation.finished.then(() => {
        if (running.get(element) === entry) stop(element);
      });
      return;
    }
    // CSS effects restart only when explicitly triggered.
    if (restarting) void element.offsetWidth;
    element.style.setProperty("--motion-delay", delay + "ms");
    element.classList.add(name);
    running.set(element, { name, timer: setTimeout(() => stop(element), 700) });
  }
  function isAnimating(element) {
    for (let node = element; node; node = node.parentElement)
      if (running.has(node)) return true;
    return false;
  }
  function initial() {
    document
      .querySelectorAll(".workspace>.panel")
      .forEach((element, i) => play(element, "motion-enter", i * 60));
    document
      .querySelectorAll("#cards>.card")
      .forEach((element, i) => play(element, "motion-enter", 80 + i * 35));
    play(document.querySelector(".target-panel"), "motion-enter", 180);
    play(document.querySelector("footer"), "motion-enter", 220);
  }
  function onVisibility() {
    if (!document.hidden) return;
    clearOutgoingEditorTitle();
    [...running.keys()].forEach(stop);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearOutgoingEditorTitle();
    [...running.keys()].forEach(stop);
    titleObserver?.disconnect();
    titleObserver = null;
    hasShownEditorHeading = false;
    editorTitleHeld = false;
    editorHeadingGroup = null;
    editorHeading = null;
    editorHeadingText = "";
    document.removeEventListener("visibilitychange", onVisibility);
  }
  function mount() {
    if (!disposed) return;
    disposed = false;
    document.addEventListener("visibilitychange", onVisibility);
    const header = document.querySelector("#sidebarHeader");
    if (header) {
      refreshEditorTitle();
      titleObserver = new MutationObserver(refreshEditorTitle);
      titleObserver.observe(header, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["hidden", "class"],
      });
    }
  }
  WorkTimeApp.ui.motion = {
    title,
    editorContent,
    refreshEditorTitle,
    syncEditorTitle,
    holdEditorTitle,
    playEditorSurface,
    playCalendarPage,
    playYearCells,
    afterCalendarPaint: () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
    calendar,
    animateCalendar,
    setToggleIcon,
    play,
    stop,
    stopWithin,
    isAnimating,
    initial,
    mount,
    dispose,
  };
  mount();
})();
