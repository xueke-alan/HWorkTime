/* Animate newly visible notices and opening the notification panel, not routine text updates. */
(() => {
  const panel = document.getElementById("editorInfo"),
    empty = document.getElementById("notificationEmpty");
  let visible = new WeakMap(),
    observer = null,
    panelShown = null,
    emptyShown = null,
    emptyGeneration = 0;
  const animations = new Set();
  const emptyAnimations = new Set();
  function cancelEmptyAnimations() {
    for (const animation of emptyAnimations) animation.cancel();
    emptyAnimations.clear();
  }
  function settleEmpty() {
    emptyGeneration++;
    // Apply display before releasing the exit animation's transparent fill.
    empty.classList.toggle("hidden", !emptyShown);
    cancelEmptyAnimations();
  }
  function animateEmpty(element, frames, options, startTime, hold = false) {
    const compat = WorkTimeApp.ui.animationCompat;
    const animation = (hold ? compat.animateHeld : compat.animate)(
      element,
      frames,
      options,
      startTime,
    );
    emptyAnimations.add(animation);
    if (!hold) animation.finished.then(() => emptyAnimations.delete(animation));
    return animation;
  }
  function setEmpty(
    shown,
    replay = false,
    startTime = document.timeline?.currentTime,
  ) {
    if (shown === emptyShown && !replay) return;
    const wasHidden = empty.classList.contains("hidden");
    emptyShown = shown;
    const generation = ++emptyGeneration;
    if (
      !observer ||
      document.hidden ||
      panel.hidden ||
      panel.classList.contains("hidden") ||
      document.documentElement.classList.contains("app-loading") ||
      (!shown && wasHidden)
    ) {
      settleEmpty();
      return;
    }
    if (shown) {
      cancelEmptyAnimations();
      empty.classList.remove("hidden");
      const parts = [
        ".notification-empty-icon",
        ".notification-empty-title",
        ".notification-empty-description",
      ]
        .map((selector) => empty.querySelector(selector))
        .filter(Boolean);
      const opacities = parts.map(
        (element) => getComputedStyle(element).opacity,
      );
      parts.forEach((element, index) => {
        animateEmpty(
          element,
          [{ opacity: 0 }, { opacity: opacities[index] }],
          {
            duration: 300,
            delay: 0,
            easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
            fill: "both",
          },
          startTime,
        );
      });
    } else {
      cancelEmptyAnimations();
      animateEmpty(
        empty,
        [{ opacity: 1 }, { opacity: 0 }],
        {
          duration: 180,
          easing: "ease-out",
          fill: "both",
        },
        startTime,
        true,
      ).finished.then(() => {
        if (generation === emptyGeneration) settleEmpty();
      });
    }
  }
  function enter(element, startTime) {
    if (
      !observer ||
      document.hidden ||
      WorkTimeApp.ui.motion?.isAnimating(element) ||
      document.documentElement.classList.contains("app-loading")
    )
      return;
    const animation = WorkTimeApp.ui.animationCompat.animate(
      element,
      [
        { opacity: 0.4, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 240, easing: "cubic-bezier(0.2, 0.65, 0.3, 1)" },
      startTime,
    );
    animations.add(animation);
    animation.finished.then(() => animations.delete(animation));
  }
  function sync() {
    const shown = !panel.hidden && !panel.classList.contains("hidden");
    if (!shown) {
      if (panelShown !== false) {
        cancelAnimations();
        settleEmpty();
        visible = new WeakMap();
      }
      panelShown = false;
      return;
    }
    const startTime = document.timeline?.currentTime;
    if (panelShown === false && emptyShown) setEmpty(true, true, startTime);
    panelShown = true;
    panel
      .querySelectorAll(".info-notification:not(.feedback-notice)")
      .forEach((element) => {
        const shown =
          !element.classList.contains("hidden") &&
          !element.classList.contains("notification-dismissed");
        if (
          shown &&
          !visible.get(element) &&
          !element.classList.contains("notification-filtered")
        )
          enter(element, startTime);
        visible.set(element, shown);
      });
  }
  function cancelAnimations() {
    for (const animation of animations) animation.cancel();
    animations.clear();
  }
  function visibilityChanged() {
    if (document.hidden) {
      cancelAnimations();
      settleEmpty();
    }
  }
  function mount() {
    if (document.documentElement.dataset.appState === "failed") return;
    if (observer) return;
    visible = new WeakMap();
    panelShown = null;
    observer = new MutationObserver(sync);
    observer.observe(panel, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "hidden"],
    });
    document.addEventListener("visibilitychange", visibilityChanged);
    sync();
  }
  function dispose() {
    observer?.disconnect();
    observer = null;
    document.removeEventListener("visibilitychange", visibilityChanged);
    cancelAnimations();
    settleEmpty();
  }
  WorkTimeApp.ui.notificationMotion = {
    mount,
    dispose,
    setEmpty,
    reveal: () => {
      if (panel.hidden || panel.classList.contains("hidden")) return;
      const startTime = document.timeline?.currentTime;
      if (emptyShown) setEmpty(true, true, startTime);
      panel
        .querySelectorAll(
          ".info-notification:not(.hidden):not(.notification-dismissed):not(.feedback-notice)",
        )
        .forEach((element) => enter(element, startTime));
    },
  };
  mount();
})();
