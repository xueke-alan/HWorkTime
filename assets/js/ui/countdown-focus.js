"use strict";
/** Keep the live countdown outside the two moving workspace panels. */
WorkTimeApp.ui.createCountdownFocus = function ({ panel, button, onChange }) {
  const compat = WorkTimeApp.ui.animationCompat;
  let session = null,
    state = "closed",
    animations = [],
    revision = 0;
  function stopMotion() {
    animations.forEach((animation) => animation.cancel());
    animations = [];
  }
  function frame(element) {
    const style = getComputedStyle(element);
    return { opacity: style.opacity, translate: style.translate || "none" };
  }
  function dockContent() {
    if (session.docked) return;
    if (session.lifted) session.placeholder.replaceWith(panel);
    else session.placeholder.remove();
    session.docked = true;
    document.body.classList.remove("is-countdown-focused");
    for (const { element } of session.panels)
      element.classList.remove("countdown-focus-panel");
    window.scrollTo(session.x, session.y);
    onChange();
  }
  function liftContent() {
    if (session.lifted) return;
    const focused = document.activeElement;
    session.lifted = true;
    document.body.append(panel);
    document.body.classList.add("is-countdown-focused");
    session.panels.forEach(({ element }) =>
      element.classList.add("countdown-focus-panel"),
    );
    session.content = [
      ...panel.querySelectorAll(
        ".countdown-rest-icon, .countdown-done-icon, .countdown-message, .countdown-time, .countdown-end",
      ),
    ]
      .filter(
        (element) =>
          !element.hidden && getComputedStyle(element).display !== "none",
      )
      .map((element) => ({ element, resting: frame(element) }));
    onChange();
    if (
      !focused ||
      focused === document.body ||
      focused === session.focusOrigin ||
      panel.contains(focused)
    )
      button.focus({ preventScroll: true });
  }
  function restore(restoreFocus) {
    const saved = session;
    dockContent();
    session = null;
    state = "closed";
    document.body.classList.remove("is-countdown-transitioning");
    for (const [element, inert, hidden] of saved.branches) {
      element.inert = inert;
      if (hidden) element.classList.remove("countdown-focus-hidden");
    }
    stopMotion();
    const focused = document.activeElement;
    if (
      restoreFocus &&
      button.isConnected &&
      (!focused ||
        focused === document.body ||
        focused === saved.focusOrigin ||
        focused === button ||
        panel.contains(focused))
    )
      button.focus({ preventScroll: true });
  }
  async function transition(opening, initial = false, sampledPanels) {
    const token = ++revision;
    const poses = session.panels.map(
      ({ element, resting }, index) =>
        sampledPanels?.[index] ?? (initial ? resting : frame(element)),
    );
    const contentPoses = session.content?.map(({ element }) => frame(element));
    const buttonOpacity = getComputedStyle(button).opacity;
    document.body.classList.add("is-countdown-transitioning");
    stopMotion();
    const animated = compat && !document.hidden;
    let startTime = document.timeline?.currentTime;
    const track = (
      element,
      frames,
      duration,
      delay = 0,
      easing = "cubic-bezier(0.22, 1, 0.36, 1)",
    ) => {
      animations.push(
        compat.animateHeld(
          element,
          frames,
          {
            duration,
            delay,
            easing,
            fill: "both",
          },
          startTime,
        ),
      );
    };
    if (opening && session.lifted && !session.docked) {
      if (animated) {
        session.panels.forEach(({ element, shift }, i) => {
          track(
            element,
            [poses[i], { opacity: "0", translate: shift + "px 0px" }],
            160,
          );
        });
        track(button, [{ opacity: buttonOpacity }, { opacity: "1" }], 160);
        session.content.forEach(({ element, resting }, i) => {
          track(element, [contentPoses[i], resting], 160);
        });
        await Promise.all(animations.map((animation) => animation.finished));
      }
    } else if (opening) {
      // Keep live compact content inside its sidebar for the entire exit.
      if (animated) {
        session.panels.forEach(({ element, shift }, i) => {
          track(
            element,
            [poses[i], { opacity: "0", translate: shift + "px 0px" }],
            260,
          );
        });
        await Promise.all(animations.map((animation) => animation.finished));
        if (token !== revision || !session) return;
      }
      liftContent();
      if (animated) {
        startTime = document.timeline?.currentTime;
        track(button, [{ opacity: "0" }, { opacity: "1" }], 240);
        session.content.forEach(({ element, resting }) => {
          track(
            element,
            [{ opacity: "0", translate: "0px 12px" }, resting],
            640,
            0,
            "cubic-bezier(0.2, 0.65, 0.3, 1)",
          );
        });
        await Promise.all(animations.map((animation) => animation.finished));
      }
    } else {
      if (animated && session.lifted) {
        session.panels.forEach(({ element }, i) => {
          track(element, [poses[i], poses[i]], 160);
        });
        track(button, [{ opacity: buttonOpacity }, { opacity: "0" }], 120);
        session.content.forEach(({ element }, i) => {
          track(
            element,
            [contentPoses[i], { opacity: "0", translate: "0px -6px" }],
            160,
          );
        });
        await Promise.all(animations.map((animation) => animation.finished));
        if (token !== revision || !session) return;
      }
      // Dock and release fullscreen fades before the complete sidebar returns.
      dockContent();
      stopMotion();
      if (animated) {
        startTime = document.timeline?.currentTime;
        session.panels.forEach(({ element, resting }, i) => {
          track(element, [poses[i], resting], 260);
        });
        await Promise.all(animations.map((animation) => animation.finished));
      }
    }
    if (token !== revision || !session) return;
    if (opening) {
      state = "open";
      document.body.classList.remove("is-countdown-transitioning");
      stopMotion();
    } else restore(session.restoreFocus);
  }
  function open(sampledPanels) {
    if (session) return;
    const workspace = panel.closest(".workspace");
    if (!workspace) return;
    const panels = [
      workspace.querySelector(".work-main"),
      workspace.querySelector(".editor"),
    ]
      .filter(Boolean)
      .map((element, i) => ({
        element,
        resting: frame(element),
        shift: i === 0 ? -32 : 32,
      }));
    const branches = [];
    const remember = (element, hidden) => {
      branches.push([element, element.inert, hidden]);
      element.inert = true;
      if (hidden) element.classList.add("countdown-focus-hidden");
    };
    for (const child of workspace.children)
      remember(child, !panels.some(({ element }) => element === child));
    // Leave the decorative canvas and its animation lifecycle untouched.
    for (let current = workspace; current.parentElement;) {
      const parent = current.parentElement;
      for (const sibling of parent.children)
        if (sibling !== current && sibling.id !== "particleBg")
          remember(sibling, true);
      if (parent === document.body) break;
      current = parent;
    }
    const placeholder = document.createComment("countdown position");
    panel.before(placeholder);
    session = {
      panels,
      branches,
      placeholder,
      focusOrigin: document.activeElement,
      x: window.scrollX,
      y: window.scrollY,
    };
    state = "opening";
    WorkTimeApp.ui.motion?.stop(panel);
    void transition(true, true, sampledPanels);
  }
  function close({ animate = true, restoreFocus = true } = {}) {
    if (!session) return;
    if (!animate) {
      ++revision;
      restore(restoreFocus);
    } else if (state !== "closing") {
      session.restoreFocus = restoreFocus;
      state = "closing";
      void transition(false);
    }
  }
  function settle() {
    if (!session) return;
    ++revision;
    if (state === "closing") restore(session.restoreFocus);
    else {
      liftContent();
      state = "open";
      document.body.classList.remove("is-countdown-transitioning");
      stopMotion();
    }
  }
  function toggle() {
    if (!session) return open();
    if (state !== "closing") return close();
    if (session.docked) {
      const poses = session.panels.map(({ element }) => frame(element));
      restore(false);
      open(poses);
    } else {
      state = "opening";
      void transition(true);
    }
  }
  return {
    get isOpen() {
      return !!session && !session.docked;
    },
    toggle,
    close,
    settle,
  };
};
