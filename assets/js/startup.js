/* Reveal a complete first layout; subsequent user actions retain their animations. */
(() => {
  "use strict";
  let disposed = false;
  let frame = 0;
  let numberTimer = null;
  let finishWaiting = null;
  let splashAnimation = null;
  let splashTimer = null;
  let finishSplashWait = null;
  let delayTimer = null;
  let finishDelay = null;
  let homeTimer = null;
  const prefetchAbort = new AbortController();
  let prefetchRetried = false;
  function prefetch() {
    if (disposed) return;
    if (document.readyState !== "complete") {
      window.addEventListener("load", prefetch, {
        once: true,
        signal: prefetchAbort.signal,
      });
      return;
    }
    void WorkTimeApp.services.vocabularyIdle
      .whenIdle({ signal: prefetchAbort.signal })
      .then(() =>
        WorkTimeApp.services.assets.whenIdle({ signal: prefetchAbort.signal }),
      )
      .then(() => {
        if (disposed) return;
        return WorkTimeApp.services.assets
          .script("assets/js/services/game-prefetch.js", {
            fetchPriority: "low",
          })
          .then(() => {
            if (!disposed) WorkTimeApp.services.gamePrefetch.start();
          });
      })
      .catch(() => {
        if (!disposed && !prefetchRetried) {
          prefetchRetried = true;
          window.addEventListener("online", prefetch, {
            once: true,
            signal: prefetchAbort.signal,
          });
        }
      });
  }
  function schedule(callback) {
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!disposed) callback();
    });
  }
  function finishSplash() {
    clearTimeout(splashTimer);
    splashTimer = null;
    const animation = splashAnimation;
    splashAnimation = null;
    animation?.cancel();
    const resolve = finishSplashWait;
    finishSplashWait = null;
    resolve?.();
  }
  function fadeSplash(splash) {
    return new Promise((resolve) => {
      finishSplashWait = resolve;
      try {
        splashAnimation = splash.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 300,
          easing: "ease-out",
          fill: "forwards",
        });
        void splashAnimation.finished.then(finishSplash, finishSplash);
        splashTimer = setTimeout(finishSplash, 530);
      } catch {
        finishSplash();
      }
    });
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    prefetchAbort.abort();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(numberTimer);
    numberTimer = null;
    clearTimeout(window.appRevealFallback);
    clearTimeout(delayTimer);
    clearTimeout(homeTimer);
    delayTimer = homeTimer = null;
    finishDelay?.();
    finishDelay = null;
    finishSplash();
    document.documentElement.classList.remove(
      "app-revealing",
      "app-splash-hidden",
    );
    document.removeEventListener("DOMContentLoaded", ready);
    document.removeEventListener("worktime:failed", dispose);
    removeEventListener("pagehide", dispose);
    finishWaiting?.();
  }
  const reveal = () => {
    schedule(async () => {
      clearTimeout(window.appRevealFallback);
      const root = document.documentElement;
      const splash = document.getElementById("startupSplash");
      const animate =
        root.classList.contains("app-loading") &&
        !!splash?.animate &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (animate) {
        // Keep the actual homepage hidden until the splash is gone and the
        // requested pause has elapsed; its display:contents host cannot fade.
        await fadeSplash(splash);
        if (disposed) return;
        root.classList.add("app-splash-hidden");
        await new Promise((resolve) => {
          finishDelay = resolve;
          delayTimer = setTimeout(() => {
            delayTimer = null;
            finishDelay = null;
            resolve();
          }, 100);
        });
        if (disposed) return;
        root.classList.add("app-revealing");
      }
      root.classList.remove("app-loading", "app-splash-hidden");
      const afterIntro = () => {
        if (disposed) return;
        homeTimer = null;
        root.classList.remove("app-revealing");
        WorkTimeApp.ui.background?.reveal();
        WorkTimeApp.ui.secondaryControllers?.afterIntro();
        prefetch();
      };
      if (animate) homeTimer = setTimeout(afterIntro, 350);
      else afterIntro();
      numberTimer = setTimeout(() => {
        numberTimer = null;
        if (!disposed) WorkTimeApp.ui.numbers?.reveal();
      }, 200);
      WorkTimeApp.ui.notificationMotion?.reveal();
    });
  };
  async function ready() {
    await document.fonts.ready;
    if (disposed) return;
    if (document.documentElement.dataset.appState === "initializing") {
      await new Promise((resolve) => {
        const done = () => {
          document.removeEventListener("worktime:ready", done);
          document.removeEventListener("worktime:failed", done);
          finishWaiting = null;
          resolve();
        };
        finishWaiting = done;
        document.addEventListener("worktime:ready", done);
        document.addEventListener("worktime:failed", done);
      });
    }
    if (disposed || document.documentElement.dataset.appState === "failed")
      return;
    schedule(reveal);
  }
  addEventListener("pagehide", dispose);
  document.addEventListener("worktime:failed", dispose);
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", ready, { once: true });
  else ready();
})();
