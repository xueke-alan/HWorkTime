/* Shared motion keeps ordinary renders still; editor titles follow visible text changes. */
(() => {
  "use strict";
  const reduced = WorkTimeApp.ui.animationCompat.preference();
  const running = new Map();
  const yearCellOrders = new WeakMap();
  const title = Object.freeze({
    duration: 240,
    easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
    enterFrom: Object.freeze({ opacity: 0.4, translate: "6px 0" }),
    enterTo: Object.freeze({ opacity: 1, translate: "0px 0px" }),
    leaveTo: Object.freeze({ opacity: 0, translate: "-6px 0" }),
  });
  // Date surfaces share one rhythm across navigation, layout and content changes.
  const calendar = Object.freeze({
    duration: 520,
    leaveDuration: 400,
    navigationDuration: 320,
    pageNavigationDuration: 520,
    pageNavigationEasing: "cubic-bezier(0.4, 0, 0.2, 1)",
    monthNavigationDuration: 420,
    monthNavigationEasing: "cubic-bezier(0.22, 0.7, 0.5, 1)",
    yearCellLeaveDuration: 140,
    yearCellEnterDuration: 200,
    yearCellStagger: 4,
    yearDisplayLeaveDuration: 360,
    yearDisplayEnterDuration: 280,
    monthColumnDelays: Object.freeze([0, 12, 28, 48, 68, 84, 96]),
    contentDuration: 300,
    contentLeaveDuration: 200,
    analysisEnterDuration: 280,
    analysisLeaveDuration: 180,
    viewOverlapDuration: 0,
    filteredPageDuration: 360,
    filteredPageEasing: "cubic-bezier(0.3, 0.12, 0.24, 1)",
    weekReturnDuration: 460,
    weekReturnEasing: "cubic-bezier(0.32, 0, 0.22, 1)",
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
  function animateCalendar(plans) {
    // All geometry must be read before this write-only phase. Pending native
    // animations resolve together on the next frame, without backdating their
    // clocks to the document-timeline timestamp from before a costly render.
    return plans.map(({ element, frames, options }) =>
      WorkTimeApp.ui.animationCompat.animate(element, frames, options),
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
    "motion-title",
    "motion-card-content",
    "motion-sidebar-forward",
    "motion-sidebar-back",
    "motion-calendar-view",
    "motion-calendar-year",
  ]);
  let disposed = true,
    unlisten,
    titleObserver,
    editorHeading = null,
    editorHeadingText = "";
  const editorHeaders =
    ".editor-mode-header, .year-analysis-header, .analysis-sidebar-header";
  function editorContent(element) {
    if (!element || element.matches(editorHeaders)) return [];
    if (!element.querySelector(editorHeaders)) return [element];
    return [...element.children].flatMap(editorContent);
  }
  function refreshEditorTitle() {
    const editor = document.querySelector(".workspace > .editor");
    if (!editor || disposed) return;
    const heading = [
      ...editor.querySelectorAll(
        ".editor-mode-header h2, .editor-mode-header .editor-date, .year-analysis-header h2, .analysis-sidebar-header",
      ),
    ].find(
      (element) =>
        !element.closest(".vocabulary-drawer-snapshot") &&
        element.getClientRects().length &&
        getComputedStyle(element).visibility === "visible",
    );
    if (!heading) return;
    const text = heading.textContent;
    if (
      heading === editorHeading &&
      (text === editorHeadingText || heading.hasAttribute("data-number-title"))
    ) {
      editorHeadingText = text;
      return;
    }
    // Optional panels can begin their reveal before exposing the new heading.
    // Keep that reveal on the body so it cannot multiply the title's motion.
    for (
      let parent = heading.parentElement;
      parent && parent !== editor;
      parent = parent.parentElement
    ) {
      const entry = running.get(parent);
      if (!entry?.animation) continue;
      const name = entry.name;
      stop(parent);
      for (const content of editorContent(parent)) play(content, name);
    }
    const previous = editorHeading;
    if (previous) stop(previous);
    editorHeading = heading;
    editorHeadingText = text;
    if (previous && !document.documentElement.classList.contains("app-loading"))
      play(heading, "motion-title");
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
    if (disposed || reduced.matches || document.hidden) return;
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
    const animation = WorkTimeApp.ui.animationCompat.animate(element, frames, {
      duration:
        duration ??
        (entering
          ? calendar.analysisEnterDuration
          : calendar.analysisLeaveDuration),
      easing: easing ?? (entering ? calendar.easing : "ease-in"),
      fill: "both",
      delay,
    });
    const entry = { animation };
    running.set(element, entry);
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
    if (!animate || disposed || reduced.matches || document.hidden) return;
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
  function play(element, name = "motion-content", delay = 0) {
    if (!element || disposed || document.hidden) return;
    const restarting = running.has(element);
    // Continue from the painted state when a user changes tabs mid-transition.
    const current = running.get(element)?.animation
      ? getComputedStyle(element)
      : null;
    const start = current && {
      opacity: current.opacity,
      ...(name === "motion-title"
        ? { translate: current.translate }
        : { transform: current.transform }),
    };
    stop(element);
    if (reduced.matches || WorkTimeApp.i18n.changing) return;
    if (contentMotions.has(name)) {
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
      const frames =
        name === "motion-title"
          ? [start || title.enterFrom, title.enterTo]
          : [
              start || { opacity: 0.4, transform },
              { opacity: 1, transform: "none" },
            ];
      const animation = WorkTimeApp.ui.animationCompat.animate(
        element,
        frames,
        {
          duration: name.startsWith("motion-calendar")
            ? calendar.navigationDuration
            : name === "motion-card-content"
              ? calendar.contentDuration
              : name === "motion-title"
                ? title.duration
                : 240,
          easing:
            name.startsWith("motion-calendar") || name === "motion-card-content"
              ? calendar.easing
              : name === "motion-title"
                ? title.easing
                : "cubic-bezier(0.2, 0.65, 0.3, 1)",
          delay,
          fill: "backwards",
        },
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
  function onPreference() {
    if (reduced.matches) [...running.keys()].forEach(stop);
  }
  function onVisibility() {
    if (document.hidden) [...running.keys()].forEach(stop);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    [...running.keys()].forEach(stop);
    unlisten?.();
    unlisten = null;
    titleObserver?.disconnect();
    titleObserver = null;
    editorHeading = null;
    editorHeadingText = "";
    document.removeEventListener("visibilitychange", onVisibility);
  }
  function mount() {
    if (!disposed) return;
    disposed = false;
    unlisten = WorkTimeApp.ui.animationCompat.listen(reduced, onPreference);
    document.addEventListener("visibilitychange", onVisibility);
    const editor = document.querySelector(".workspace > .editor");
    if (editor) {
      refreshEditorTitle();
      titleObserver = new MutationObserver((records) => {
        if (
          records.some((record) => {
            const target =
              record.target.nodeType === 1
                ? record.target
                : record.target.parentElement;
            return (
              target?.closest(editorHeaders) ||
              target?.matches(
                ".editor, .editor-content, #dayEditor, #batchBar, #yearAnalysisSidebar, #analysisSidebar, #agendaEditor, #settingsPane, #vocabularyPanel, #vocabularyContent",
              )
            );
          })
        )
          refreshEditorTitle();
      });
      titleObserver.observe(editor, {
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
