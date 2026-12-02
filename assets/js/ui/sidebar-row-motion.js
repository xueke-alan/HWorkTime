"use strict";

/** Shared timing, geometry and effects for the two sidebar row transitions. */
WorkTimeApp.ui.sidebarRowMotion = (() => {
  const timing = Object.freeze({
    distance: 40,
    headingDistance: 6,
    leave: 240,
    enter: 360,
    stagger: 30,
    maxStagger: 240,
    easing: "cubic-bezier(0.25, 0.65, 0.3, 1)",
  });
  const clock = (document) => document.timeline?.currentTime;
  const staggerSpan = (count) =>
    Math.min(timing.maxStagger, Math.max(0, count - 1) * timing.stagger);
  const staggerDelay = (index, count) =>
    count > 1 ? (index * staggerSpan(count)) / (count - 1) : 0;
  function direction(from, to) {
    const order = (page) => {
      const value = page?.getAttribute("data-sidebar-order");
      return value?.trim() ? Number(value) : NaN;
    };
    const before = order(from);
    const after = order(to);
    return Number.isFinite(before) && Number.isFinite(after) && before !== after
      ? Math.sign(before - after)
      : -1;
  }
  const hiddenPose = (direction, distance = timing.distance) => ({
    opacity: 0,
    translate: `${direction * distance}px 0px`,
  });

  function play(
    { element, opacity },
    { entering, direction, delay = 0, distance, departure, startTime },
  ) {
    const rest = { opacity, translate: "0px 0px" };
    const hidden = hiddenPose(entering ? direction : -direction, distance);
    return WorkTimeApp.ui.animationCompat.animateHeld(
      element,
      entering ? [departure ?? hidden, rest] : [departure ?? rest, hidden],
      {
        duration: entering ? timing.enter : timing.leave,
        delay,
        easing: timing.easing,
        fill: "both",
      },
      startTime,
    );
  }

  function verticalClip(element, cache, readStyle) {
    if (!cache.has(element)) {
      let clip = [-Infinity, Infinity];
      if (/auto|scroll|hidden|clip/.test(readStyle(element).overflowY)) {
        const top = element.getBoundingClientRect().top + element.clientTop;
        clip = [top, top + element.clientHeight];
      }
      cache.set(element, clip);
    }
    return cache.get(element);
  }

  function paintedPose(style) {
    return {
      opacity: style.opacity || "1",
      translate:
        style.translate === "none" ? "0px 0px" : style.translate || "0px 0px",
    };
  }
  return {
    timing,
    clock,
    staggerSpan,
    staggerDelay,
    direction,
    hiddenPose,
    paintedPose,
    play,
    verticalClip,
  };
})();
