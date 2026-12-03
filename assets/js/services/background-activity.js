"use strict";
WorkTimeApp.services.backgroundActivity = (() => {
  let stopped = true;
  let resumeAt = 0;
  let composing = false;
  let nativeDragging = false;
  let layoutDragging = false;
  let interactionObserver;
  const pointers = new Map();
  const modelTasks = new Set();
  const defer = () => {
    resumeAt = Date.now() + 2000;
  };
  function interactionAllowed() {
    return (
      Date.now() >= resumeAt &&
      !composing &&
      !nativeDragging &&
      !layoutDragging &&
      !document.querySelector(
        '.is-attendance-transition,#yearViewToggle[data-transitioning="true"],#yearCalendar[data-transitioning="true"]',
      ) &&
      !modelTasks.size &&
      ![...pointers.values()].some((pointer) => pointer.dragging)
    );
  }
  function editing(target) {
    return (
      target instanceof Element &&
      !!target.closest(
        'textarea, [contenteditable]:not([contenteditable="false"]), input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"])',
      )
    );
  }
  function activity(event) {
    if (["click", "keydown"].includes(event.type)) {
      defer();
    } else if (["beforeinput", "input"].includes(event.type)) {
      if (editing(event.target)) defer();
    } else if (event.type === "compositionstart") {
      if (editing(event.target)) {
        composing = true;
        defer();
      }
    } else if (event.type === "compositionend") {
      composing = false;
      defer();
    } else if (event.type === "pointerdown") {
      defer();
      pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        dragging: false,
      });
    } else if (event.type === "pointermove") {
      const pointer = pointers.get(event.pointerId);
      if (
        pointer &&
        (pointer.dragging ||
          Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 6)
      ) {
        pointer.dragging = true;
        defer();
      }
    } else if (["pointerup", "pointercancel"].includes(event.type)) {
      if (pointers.get(event.pointerId)?.dragging) defer();
      pointers.delete(event.pointerId);
    } else if (event.type === "dragstart") {
      nativeDragging = true;
      defer();
    } else if (["dragend", "drop"].includes(event.type)) {
      nativeDragging = false;
      defer();
    } else if (event.type === "blur" && event.target === window) {
      if (composing || nativeDragging || pointers.size) defer();
      composing = nativeDragging = false;
      pointers.clear();
    }
  }
  function observeInteraction(records) {
    // Ignore unrelated animation and status mutations elsewhere in the page.
    if (
      records &&
      !records.some((record) =>
        record.type === "childList"
          ? [...record.addedNodes, ...record.removedNodes].some(
              (node) =>
                node instanceof Element &&
                (node.matches("#gameShell,.workspace,.agenda-timetable") ||
                  node.querySelector("#gameShell,.agenda-timetable")),
            )
          : record.target === document.body ||
            record.target.matches(".workspace,#gameShell,.agenda-timetable"),
      )
    )
      return;
    const nextDrag =
      document.body.classList.contains("agenda-is-dragging") ||
      document.body.classList.contains("agenda-is-resizing") ||
      document.body.classList.contains("agenda-timetable-resizing") ||
      !!document.querySelector(".agenda-timetable.is-dragging");
    if (layoutDragging !== nextDrag) {
      layoutDragging = nextDrag;
      defer();
    }
  }
  const events = [
    "click",
    "keydown",
    "beforeinput",
    "input",
    "compositionstart",
    "compositionend",
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
    "dragstart",
    "dragend",
    "drop",
    "blur",
  ];
  return {
    beginModelTask() {
      const token = {};
      modelTasks.add(token);
      defer();
      return () => {
        if (modelTasks.delete(token)) defer();
      };
    },
    trackModel(controller) {
      for (const name of ["load", "search"]) {
        const original = controller[name];
        if (!original) continue;
        controller[name] = (...args) => {
          const finish = this.beginModelTask();
          try {
            return Promise.resolve(original.apply(controller, args)).finally(
              finish,
            );
          } catch (error) {
            finish();
            throw error;
          }
        };
      }
      return controller;
    },
    // Resource warming shares interaction rules, independently of audio settings.
    whenIdle({ signal } = {}) {
      return new Promise((resolve, reject) => {
        let timeout;
        const finish = (error) => {
          clearTimeout(timeout);
          signal?.removeEventListener("abort", abort);
          if (error) reject(error);
          else resolve();
        };
        const abort = () => finish(new DOMException("Cancelled", "AbortError"));
        const check = () => {
          if (
            !stopped &&
            !document.hidden &&
            document.readyState === "complete" &&
            !document.documentElement.classList.contains("app-loading") &&
            !document.documentElement.classList.contains("app-revealing") &&
            interactionAllowed()
          )
            finish();
          else timeout = setTimeout(check, 100);
        };
        if (signal?.aborted) return abort();
        signal?.addEventListener("abort", abort, { once: true });
        check();
      });
    },
    start() {
      if (!stopped) return;
      stopped = false;
      defer();
      composing = nativeDragging = false;
      pointers.clear();
      observeInteraction();
      interactionObserver = new MutationObserver(observeInteraction);
      interactionObserver.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class", "hidden"],
      });
      for (const event of events)
        window.addEventListener(event, activity, {
          passive: true,
          capture: true,
        });
    },
    dispose() {
      stopped = true;
      interactionObserver?.disconnect();
      pointers.clear();
      modelTasks.clear();
      for (const event of events)
        window.removeEventListener(event, activity, true);
    },
  };
})();
