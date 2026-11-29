/* Animate newly visible notices and opening the notification panel, not routine text updates. */
(() => {
  const reduced = WorkTimeApp.ui.animationCompat.preference(),
    panel = document.getElementById("editorInfo"),
    empty = document.getElementById("notificationEmpty");
  let unlisten;
  let visible = new WeakMap(),
    observer = null,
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
  function animateEmpty(element, frames, options) {
    const animation = WorkTimeApp.ui.animationCompat.animate(
      element,
      frames,
      options,
    );
    emptyAnimations.add(animation);
    animation.finished.then(() => emptyAnimations.delete(animation));
    return animation;
  }
  function setEmpty(shown, replay = false) {
    if (shown === emptyShown && !replay) return;
    const wasHidden = empty.classList.contains("hidden");
    emptyShown = shown;
    const generation = ++emptyGeneration;
    if (
      !observer ||
      document.hidden ||
      reduced.matches ||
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
      ].map((selector) => empty.querySelector(selector));
      const opacities = parts.map(
        (element) => getComputedStyle(element).opacity,
      );
      parts.forEach((element, index) => {
        animateEmpty(element, [{ opacity: 0 }, { opacity: opacities[index] }], {
          duration: 300,
          delay: 300 + index * 90,
          easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
          fill: "both",
        });
      });
    } else {
      // Keep any staggered entrance running beneath the whole-state fade.
      animateEmpty(empty, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 180,
        easing: "ease-out",
        fill: "both",
      }).finished.then(() => {
        if (generation === emptyGeneration) settleEmpty();
      });
    }
  }
  function enter(element) {
    if (
      !observer ||
      document.hidden ||
      reduced.matches ||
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
    );
    animations.add(animation);
    animation.finished.then(() => animations.delete(animation));
  }
  function sync() {
    panel
      .querySelectorAll(".info-notification:not(.feedback-notice)")
      .forEach((element) => {
        const shown =
          !element.classList.contains("hidden") &&
          !element.classList.contains("notification-dismissed");
        if (shown && !visible.get(element)) enter(element);
        visible.set(element, shown);
      });
    const shown = !panel.classList.contains("hidden");
    if (shown && visible.get(panel) === false) enter(panel);
    visible.set(panel, shown);
  }
  function cancelAnimations() {
    for (const animation of animations) animation.cancel();
    animations.clear();
  }
  function motionPreference() {
    if (reduced.matches) {
      cancelAnimations();
      settleEmpty();
    }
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
    observer = new MutationObserver(sync);
    observer.observe(panel, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    unlisten = WorkTimeApp.ui.animationCompat.listen(reduced, motionPreference);
    document.addEventListener("visibilitychange", visibilityChanged);
    sync();
  }
  function dispose() {
    observer?.disconnect();
    observer = null;
    unlisten?.();
    unlisten = null;
    document.removeEventListener("visibilitychange", visibilityChanged);
    cancelAnimations();
    settleEmpty();
  }
  WorkTimeApp.ui.notificationMotion = {
    mount,
    dispose,
    setEmpty,
    reveal: () => {
      if (emptyShown) setEmpty(true, true);
      panel
        .querySelectorAll(
          ".info-notification:not(.hidden):not(.notification-dismissed):not(.feedback-notice)",
        )
        .forEach(enter);
    },
  };
  mount();
})();
