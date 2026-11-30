"use strict";
/** Optional animation APIs must never prevent a view from reaching its final state. */
(() => {
  function listen(query, callback) {
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", callback);
      return () => query.removeEventListener("change", callback);
    }
    if (typeof query.addListener === "function") {
      query.addListener(callback);
      return () => query.removeListener(callback);
    }
    return () => {};
  }
  // An optional document-timeline timestamp synchronizes independently timed
  // tracks. Existing callers keep the browser's default start behavior.
  function animate(element, frames, options, startTime, hold = false) {
    let nativeAnimation,
      timer,
      settled = false,
      released = false,
      resolve;
    const finished = new Promise((done) => {
      resolve = done;
    });
    function complete() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Release fill effects as well as animations interrupted by a fallback timeout.
      if (!hold) release();
      resolve();
    }
    function release() {
      if (released) return;
      released = true;
      try {
        nativeAnimation?.cancel();
      } catch {
        /* Optional browser API. */
      }
      complete();
    }
    try {
      if (typeof element.animate !== "function")
        throw Error("Animation unavailable");
      nativeAnimation = element.animate(frames, options);
      if (Number.isFinite(startTime)) {
        try {
          nativeAnimation.startTime = startTime;
        } catch {
          // Optional clock alignment must not cancel an otherwise valid effect.
        }
      }
      const end = (options.delay || 0) + options.duration;
      let lastTime = -1;
      function checkCompletion() {
        // The wall-clock deadline can expire before the compositor has played
        // the final frame. Keep a progressing held effect until it lands, but
        // still settle a stalled effect if its clock stops advancing.
        const time = nativeAnimation.currentTime ?? 0;
        if (
          hold &&
          nativeAnimation.playState === "running" &&
          Number.isFinite(time) &&
          time > lastTime &&
          time < end
        ) {
          lastTime = time;
          timer = setTimeout(checkCompletion, end - time + 100);
          return;
        }
        complete();
      }
      timer = setTimeout(checkCompletion, end + 100);
      const completion = nativeAnimation.finished;
      if (completion && typeof completion.then === "function")
        completion.then(complete, complete);
    } catch {
      complete();
    }
    return {
      finished,
      cancel: release,
      progress: () =>
        nativeAnimation?.effect?.getComputedTiming()?.progress ?? 0,
    };
  }
  function decode(image) {
    let timer, resolve;
    const finished = new Promise((done) => {
      resolve = done;
    });
    function complete() {
      clearTimeout(timer);
      resolve();
    }
    try {
      if (typeof image?.decode === "function") {
        timer = setTimeout(complete, 1000);
        Promise.resolve(image.decode()).then(complete, complete);
      } else complete();
    } catch {
      complete();
    }
    return { finished, cancel: complete };
  }
  const workspaceMotion = {
    expandEase: "cubic-bezier(0.25, 0.75, 0.25, 1)",
    sideEase: "cubic-bezier(0.3, 0.5, 0.3, 1)",
    open: { sidebar: 330, expandAt: 48, expand: 352, fade: 200 },
    close: {
      fade: 200,
      expand: 352,
      sidebarAt: 90,
      sidebar: 310,
    },
    summary: { duration: 240, stagger: 32, maxStagger: 128 },
    compact: 600,
    game: {
      open: {
        move: 400,
        resize: 400,
        sidebar: 630,
      },
      close: { fade: 440, resizeAt: 280, resize: 520, move: 528, sidebar: 500 },
      moveDelay: 32,
      settle: 12,
      fade: 240,
      compactFade: 360,
      fadeInExtra: 420,
      titleLead: 24,
      fadeOverlap: 24,
      sidebarOverlap: 100,
      layoutEase: "cubic-bezier(0.36, 0, 0.4, 1)",
      moveEase: "cubic-bezier(0.28, 0.12, 0.36, 1)",
      fadeEase: "cubic-bezier(0.3, 0.1, 0.35, 1)",
      sideEase: "cubic-bezier(0.32, 0.12, 0.32, 1)",
    },
  };
  WorkTimeApp.ui.animationCompat = {
    listen,
    animate,
    // The caller writes the final pose before releasing the native fill.
    animateHeld: (element, frames, options, startTime) =>
      animate(element, frames, options, startTime, true),
    decode,
    workspaceMotion,
  };
})();
