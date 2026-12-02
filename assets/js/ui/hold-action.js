"use strict";
/** Shared two-second confirmation for backup download and OA-link editing. */
WorkTimeApp.ui.createHoldAction = function ({
  button,
  enabled = () => true,
  onShort,
  onLong,
  cancelShortAfterFeedback = false,
}) {
  const events = WorkTimeApp.ui.createEventScope();
  const compat = WorkTimeApp.ui.animationCompat;
  let holding = false,
    completing = false,
    held = false,
    disposed = false,
    revision = 0;
  let holdTimer, ringTimer, finishTimer, resetAnimation;
  function end() {
    clearTimeout(holdTimer);
    clearTimeout(ringTimer);
    const wasHolding = holding;
    holding = false;
    if (completing || !wasHolding || !button.classList.contains("is-holding"))
      return;
    const ring = button.querySelector(".hold-progress");
    const offset = getComputedStyle(ring).strokeDashoffset;
    button.classList.remove("is-holding");
    button.classList.add("is-resetting");
    resetAnimation = compat.animate(
      ring,
      [{ strokeDashoffset: offset }, { strokeDashoffset: "100" }],
      {
        duration: 300,
        easing: "ease-out",
        fill: "forwards",
      },
    );
    const animation = resetAnimation;
    animation.finished
      .then(() => {
        if (disposed || resetAnimation !== animation) return;
        button.classList.remove("is-resetting");
        animation.cancel();
        resetAnimation = null;
      })
      .catch(() => {});
  }
  function start() {
    if (disposed || holding || completing || button.disabled || !enabled())
      return;
    held = false;
    resetAnimation?.cancel();
    resetAnimation = null;
    button.classList.remove("is-resetting");
    holding = true;
    const press = ++revision;
    ringTimer = setTimeout(() => {
      if (holding && press === revision) button.classList.add("is-holding");
    }, 200);
    holdTimer = setTimeout(() => {
      if (!holding || press !== revision) return;
      held = true;
      completing = true;
      end();
      button.classList.add("is-completing");
      finishTimer = setTimeout(() => {
        if (press !== revision || disposed) return;
        button.classList.remove("is-holding", "is-completing");
        completing = false;
        if (button.isConnected && !button.disabled && enabled()) onLong();
      }, 450);
    }, 2000);
    return true;
  }
  function release() {
    if (cancelShortAfterFeedback && button.classList.contains("is-holding"))
      held = true;
    end();
  }
  function cancel() {
    revision++;
    held = holding || completing || held;
    if (completing) {
      clearTimeout(finishTimer);
      completing = false;
      button.classList.remove("is-holding", "is-completing");
    }
    end();
  }
  events.listen(button, "pointerdown", (event) => {
    if (event.button !== 0) return;
    if (start()) button.setPointerCapture?.(event.pointerId);
  });
  events.listen(button, "pointermove", (event) => {
    if (!holding) return;
    const rect = button.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      cancel();
  });
  events.listen(button, "pointerup", release);
  events.listen(button, "pointercancel", cancel);
  events.listen(button, "lostpointercapture", () => {
    if (holding) cancel();
  });
  events.listen(button, "blur", cancel);
  events.listen(window, "blur", cancel);
  events.listen(document, "visibilitychange", () => {
    if (document.hidden) cancel();
  });
  events.listen(button, "contextmenu", (event) => event.preventDefault());
  events.listen(button, "keydown", (event) => {
    if (event.key === "Escape") cancel();
  });
  events.handler(button, "onclick", (event) => {
    event.preventDefault();
    if (completing || (held && event.detail !== 0)) {
      held = false;
      return;
    }
    held = false;
    end();
    if (!disposed && !button.disabled && enabled()) onShort();
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    revision++;
    events.dispose();
    clearTimeout(holdTimer);
    clearTimeout(ringTimer);
    clearTimeout(finishTimer);
    resetAnimation?.cancel();
    button.classList.remove("is-holding", "is-completing", "is-resetting");
  }
  return { cancel, dispose };
};
