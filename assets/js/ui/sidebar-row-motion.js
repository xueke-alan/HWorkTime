"use strict";

/** Shared timing, geometry and effects for the two sidebar row transitions. */
WorkTimeApp.ui.sidebarRowMotion = (() => {
  const timing = Object.freeze({
    distance: 40,
    leave: 240,
    enter: 360,
    stagger: 30,
    maxStagger: 240,
    easing: "cubic-bezier(0.25, 0.65, 0.3, 1)",
  });
  const span = (count) =>
    Math.min(timing.maxStagger, Math.max(0, count - 1) * timing.stagger);
  const delay = (index, count) =>
    count > 1 ? (index * span(count)) / (count - 1) : 0;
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
      entering ? [hidden, rest] : [departure ?? rest, hidden],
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

  return { timing, span, delay, hiddenPose, play, verticalClip };
})();
