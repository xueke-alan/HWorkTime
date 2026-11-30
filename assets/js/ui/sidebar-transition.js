"use strict";
/** Real, permanently mounted pages share left/center/right preparation slots. */
WorkTimeApp.ui.createSidebarTransition = function ({
  root,
  document,
  window,
  scrollbars,
  onBusy = () => {},
}) {
  const timing = Object.freeze({
    distance: 24,
    leave: 280,
    enter: 360,
    stagger: 32,
    maxStagger: 128,
    overlap: 48,
    clearance: 16,
    easing: "cubic-bezier(0.25, 0.65, 0.3, 1)",
  });
  const current = new WeakMap();
  const deferred = new Map();
  const enteredRows = new WeakSet();
  const arrivalDirections = new WeakMap();
  const reveals = new Set();
  const idleWaiters = new Set();
  let active = null,
    queued = null,
    stoppingReveals = false,
    disposed = false;
  const scopeOf = (scope) =>
    scope ||
    (root.hasAttribute("data-left-stage")
      ? root
      : root.querySelector("[data-left-stage]")) ||
    root;
  const span = (count) =>
    Math.min(timing.maxStagger, Math.max(0, count - 1) * timing.stagger);
  const delay = (index, count) =>
    count > 1 ? (index * span(count)) / (count - 1) : 0;
  function place(page, position) {
    page.setAttribute("data-left-place", position);
    page.setAttribute("aria-hidden", String(position !== "center"));
    page.inert = position !== "center";
  }
  function pageAt(scope) {
    return (
      current.get(scope) ||
      [...scope.querySelectorAll("[data-left-page]")].find(
        (page) =>
          page.getAttribute("data-left-place") === "center" &&
          page.parentElement.closest("[data-left-stage]") === scope,
      )
    );
  }
  function peers(scope) {
    return [...scope.querySelectorAll("[data-left-page]")].filter(
      (page) => page.parentElement.closest("[data-left-stage]") === scope,
    );
  }
  function parkOthers(scope, keep, direction = 1) {
    for (const page of peers(scope))
      if (!keep.includes(page)) place(page, direction > 0 ? "left" : "right");
  }
  function rows(page) {
    if (!page) return [];
    const tracks = scrollbars?.collect(page) || [];
    const bounds = page.getBoundingClientRect();
    const cache = new Map();
    const candidates = [...page.querySelectorAll("[data-left-motion-row]")];
    // These import lists have a single vertical flow. Locate the viewport by
    // binary search instead of forcing a box read for every archived record.
    const lists = new Map();
    for (const element of candidates) {
      const port = element.closest(
        ".sidebar-history-scroll, .import-parsed-list",
      );
      if (!port || !page.contains(port)) continue;
      if (!lists.has(port)) lists.set(port, []);
      lists.get(port).push(element);
    }
    const excluded = new Set();
    for (const [port, elements] of lists) {
      const owner = port.closest("[data-left-page]");
      if (
        owner !== page &&
        owner.getAttribute("data-left-place") !== "center"
      ) {
        elements.forEach((element) => excluded.add(element));
        continue;
      }
      if (elements.length < 24) continue;
      const box = port.getBoundingClientRect();
      const top = Math.max(0, bounds.top, box.top + port.clientTop);
      const bottom = Math.min(
        window.innerHeight,
        bounds.bottom,
        box.top + port.clientTop + port.clientHeight,
      );
      const lower = (predicate) => {
        let first = 0,
          last = elements.length;
        while (first < last) {
          const middle = (first + last) >>> 1;
          if (predicate(elements[middle].getBoundingClientRect()))
            last = middle;
          else first = middle + 1;
        }
        return first;
      };
      const first = Math.max(0, lower((rect) => rect.bottom > top) - 1);
      const last = Math.min(
        elements.length,
        lower((rect) => rect.top >= bottom) + 1,
      );
      elements.forEach((element, index) => {
        if (index < first || index >= last) excluded.add(element);
      });
    }
    const visible = candidates
      .filter((element) => !excluded.has(element))
      .flatMap((element) => {
        if (
          element.parentElement.closest("[data-left-motion-row]") ||
          element.getAttribute("aria-hidden") === "true" ||
          !element.getClientRects().length
        )
          return [];
        let top = Math.max(bounds.top, 0),
          bottom = Math.min(bounds.bottom, window.innerHeight);
        for (
          let parent = element.parentElement;
          parent && parent !== page;
          parent = parent.parentElement
        ) {
          if (
            parent.hasAttribute("data-left-page") &&
            parent.getAttribute("data-left-place") !== "center"
          )
            return [];
          if (!cache.has(parent)) {
            const style = getComputedStyle(parent);
            const box = parent.getBoundingClientRect();
            cache.set(
              parent,
              /auto|scroll|hidden|clip/.test(style.overflowY)
                ? [
                    box.top + parent.clientTop,
                    box.top + parent.clientTop + parent.clientHeight,
                  ]
                : [-Infinity, Infinity],
            );
          }
          const clip = cache.get(parent);
          top = Math.max(top, clip[0]);
          bottom = Math.min(bottom, clip[1]);
        }
        const rect = element.getBoundingClientRect();
        top = Math.max(top, rect.top);
        bottom = Math.min(bottom, rect.bottom);
        if (bottom <= top) return [];
        return [
          {
            ...snapshot(element),
            top,
            bottom,
          },
        ];
      })
      .sort((a, b) => a.top - b.top);
    for (const { element, port } of tracks) {
      const leader = visible.find(
        (row) => port.contains(row.element) || row.element.contains(port),
      );
      if (leader) (leader.followers ||= []).push(snapshot(element));
    }
    return visible;
  }
  function snapshot(element) {
    const style = getComputedStyle(element);
    return {
      element,
      opacity: style.opacity || "1",
      saved: ["opacity", "translate", "will-change", "transition"].map(
        (name) => [
          name,
          element.style.getPropertyValue(name),
          element.style.getPropertyPriority(name),
        ],
      ),
    };
  }
  const parts = (row) => [row, ...(row.followers || [])];
  function applyPose(element, { opacity, translate }) {
    element.style.setProperty("opacity", opacity);
    element.style.setProperty("translate", translate);
  }
  function pose(row, entering, direction) {
    for (const part of parts(row)) {
      applyPose(part.element, {
        opacity: entering ? part.opacity : "0",
        translate: entering
          ? "0px 0px"
          : `${-direction * timing.distance}px 0px`,
      });
    }
  }
  function restorePart(part) {
    for (const [name, value, priority] of part.saved) {
      if (value) part.element.style.setProperty(name, value, priority);
      else part.element.style.removeProperty(name);
    }
  }
  const restore = (row) => parts(row).forEach(restorePart);
  function flushDeferred() {
    const work = [...deferred.values()];
    deferred.clear();
    for (const callback of work) callback();
  }
  function notifyIdle() {
    if (!disposed && (active || queued || reveals.size || stoppingReveals))
      return;
    const waiters = [...idleWaiters];
    idleWaiters.clear();
    waiters.forEach((resolve) => resolve());
  }
  function finishReveals(from) {
    const exitPoses = new Map();
    const previous = stoppingReveals;
    stoppingReveals = true;
    try {
      for (const reveal of [...reveals]) reveal.cancel(from, exitPoses);
    } finally {
      stoppingReveals = previous;
    }
    return exitPoses;
  }
  function stageLateRows(task, elements) {
    const wanted = new Set(
      elements.filter(
        (element) =>
          task.to.contains(element) &&
          !enteredRows.has(element) &&
          !task.pendingRows.has(element),
      ),
    );
    if (!wanted.size) return;
    for (const { element } of rows(task.to)) {
      if (!wanted.has(element)) continue;
      const style = element.style;
      task.pendingRows.set(element, [
        style.getPropertyValue("visibility"),
        style.getPropertyPriority("visibility"),
      ]);
      // The parent is visible already; late DOM commits need their own gate.
      style.setProperty("visibility", "hidden");
    }
  }
  function revealRows(elements) {
    const compat = WorkTimeApp.ui.animationCompat;
    if (disposed || stoppingReveals || document.hidden || !compat?.animateHeld)
      return null;
    if (active && !active.settling) {
      if (active.locked) stageLateRows(active, elements);
      return null;
    }
    const wanted = new Set(
      elements.filter(
        (element) => !enteredRows.has(element) && root.contains(element),
      ),
    );
    const pages = new Set();
    for (const element of wanted) {
      let visible = true;
      for (
        let parent = element;
        parent && parent !== root;
        parent = parent.parentElement
      )
        if (
          parent.hasAttribute("data-left-page") &&
          parent.getAttribute("data-left-place") !== "center"
        )
          visible = false;
      if (visible) pages.add(element.closest("[data-left-page]"));
    }
    if (!pages.size) return null;
    const releaseScrollbars = scrollbars?.hold();
    let arriving;
    try {
      arriving = [...pages]
        .filter(Boolean)
        .flatMap((page) => rows(page).filter((row) => wanted.has(row.element)))
        .sort((a, b) => a.top - b.top);
    } catch {
      releaseScrollbars?.();
      return null;
    }
    if (!arriving.length) {
      releaseScrollbars?.();
      return null;
    }
    const effects = [];
    const releaseDisplay = WorkTimeApp.ui.holdImportRecords?.();
    let done = false,
      timer,
      resolve;
    const finished = new Promise((complete) => {
      resolve = complete;
    });
    const cancel = (from, exitPoses) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      const tracks = arriving.flatMap(parts);
      for (const part of tracks) {
        const { element } = part;
        const style = from?.contains(element)
          ? getComputedStyle(element)
          : null;
        const keyframe = {
          opacity: style?.opacity || part.opacity,
          translate: style?.translate || "0px 0px",
        };
        if (style)
          exitPoses.set(element, {
            part: exitPoses.get(element)?.part ?? part,
            keyframe,
          });
        applyPose(element, keyframe);
      }
      effects.forEach((effect) => effect.cancel());
      for (const part of tracks)
        if (!exitPoses?.has(part.element)) restorePart(part);
      reveals.delete(handle);
      releaseScrollbars?.();
      releaseDisplay?.();
      resolve();
      notifyIdle();
    };
    const handle = { finished, cancel };
    reveals.add(handle);
    try {
      arriving.forEach((row, index) => {
        let direction = 1;
        for (
          let parent = row.element.parentElement;
          parent && parent !== root;
          parent = parent.parentElement
        )
          if (arrivalDirections.has(parent)) {
            direction = arrivalDirections.get(parent);
            break;
          }
        enteredRows.add(row.element);
        for (const part of parts(row)) {
          part.element.style.setProperty("transition", "none");
          part.element.style.setProperty("will-change", "translate, opacity");
          part.element.style.setProperty("opacity", "0");
          part.element.style.setProperty(
            "translate",
            `${direction * timing.distance}px 0px`,
          );
          const effect = compat.animateHeld(
            part.element,
            [
              { opacity: 0, translate: `${direction * timing.distance}px 0px` },
              { opacity: part.opacity, translate: "0px 0px" },
            ],
            {
              duration: timing.enter,
              delay: delay(index, arriving.length),
              easing: timing.easing,
              fill: "both",
            },
          );
          effects.push(effect);
        }
      });
      void Promise.allSettled(effects.map((effect) => effect.finished)).then(
        () => cancel(),
      );
      timer = window.setTimeout(
        cancel,
        timing.enter + span(arriving.length) + 150,
      );
    } catch {
      cancel();
    }
    return handle;
  }
  function settle(task, failed = false) {
    if (active !== task || task.settling) return;
    task.settling = true;
    window.cancelAnimationFrame(task.frame);
    window.clearTimeout(task.timer);
    // Hide the departing page BEFORE releasing any of its zero-opacity tracks.
    parkOthers(task.scope, [task.to], task.direction);
    place(task.to, "center");
    for (const row of task.leaving) pose(row, false, task.direction);
    for (const row of task.arriving) pose(row, true, task.direction);
    task.effects.forEach((effect) => effect.cancel());
    [...task.leaving, ...task.arriving].forEach(restore);
    for (const { part } of task.exitPoses.values()) restorePart(part);
    current.set(task.scope, task.to);
    arrivalDirections.set(task.to, task.direction);
    task.scope.removeAttribute("data-left-running");
    task.locked = false;
    // New React rows published below must measure their updated scrollport,
    // rather than joining the departing animation's frozen scrollbar geometry.
    task.releaseScrollbars?.();
    try {
      try {
        // Transfer late rows to their first animation frame in the same turn.
        for (const [element, [visibility, priority]] of task.pendingRows) {
          if (visibility)
            element.style.setProperty("visibility", visibility, priority);
          else element.style.removeProperty("visibility");
        }
        if (!failed && !task.instant && task.pendingRows.size)
          revealRows([...task.pendingRows.keys()]);
        task.commit?.();
      } finally {
        onBusy(false);
        task.releaseDisplay?.();
        flushDeferred();
      }
      task.onEntered?.();
    } finally {
      task.releaseScrollbars?.();
      active = null;
      task.resolve({ completed: !failed });
      const next = queued;
      queued = null;
      if (next && !disposed) start(next);
      else {
        next?.resolve({ completed: false });
        notifyIdle();
      }
    }
  }
  function animate(task) {
    if (active !== task) return;
    const compat = WorkTimeApp.ui.animationCompat;
    if (task.instant || document.hidden || !compat?.animateHeld)
      return settle(task);
    try {
      WorkTimeApp.ui.numbers?.settle(root);
      // All geometry is measured in matching page layouts before any row moves.
      task.releaseScrollbars = scrollbars?.hold();
      task.leaving = task.from === task.to ? [] : rows(task.from);
      task.arriving = task.from === task.to ? [] : rows(task.to);
      task.arriving.forEach((row) => enteredRows.add(row.element));
      task.releaseDisplay = WorkTimeApp.ui.holdImportRecords?.();
      [...task.leaving, ...task.arriving].forEach((row) => {
        for (const part of parts(row)) {
          part.element.style.setProperty("transition", "none");
          part.element.style.setProperty("will-change", "translate, opacity");
        }
      });
      const leaveEnd = task.leaving.length
        ? timing.leave + span(task.leaving.length)
        : 0;
      const entryBase = Math.max(0, leaveEnd - timing.overlap);
      let previous = -Infinity;
      task.entryDelays = task.arriving.map((row, index) => {
        let start = entryBase + delay(index, task.arriving.length);
        task.leaving.forEach((old, oldIndex) => {
          if (row.top < old.bottom && old.top < row.bottom)
            start = Math.max(
              start,
              delay(oldIndex, task.leaving.length) +
                timing.leave +
                timing.clearance,
            );
        });
        start = Math.max(
          start,
          previous +
            (task.arriving.length > 1
              ? span(task.arriving.length) / (task.arriving.length - 1)
              : 0),
        );
        previous = start;
        return start;
      });
      task.arriving.forEach((row) => {
        for (const part of parts(row)) {
          part.element.style.setProperty("opacity", "0");
          part.element.style.setProperty(
            "translate",
            `${task.direction * timing.distance}px 0px`,
          );
        }
      });
      // Its parent is already at the final origin. Only real rows move.
      place(task.to, "center");
      task.to.inert = true;
      task.to.setAttribute("aria-hidden", "true");
      task.locked = true;
      const play = (row, entering, index) => {
        for (const part of parts(row)) {
          const rest = { opacity: part.opacity, translate: "0px 0px" };
          const shifted = {
            opacity: 0,
            translate: `${(entering ? 1 : -1) * task.direction * timing.distance}px 0px`,
          };
          const departure = task.exitPoses.get(part.element)?.keyframe ?? rest;
          const effect = compat.animateHeld(
            part.element,
            entering ? [shifted, rest] : [departure, shifted],
            {
              duration: entering ? timing.enter : timing.leave,
              delay: entering
                ? task.entryDelays[index]
                : delay(index, task.leaving.length),
              easing: timing.easing,
              fill: "both",
            },
          );
          task.effects.push(effect);
          // Retain each native fill until the whole transition is settled.
          // Per-row cancellation changes layers while neighboring rows move.
        }
      };
      task.leaving.forEach((row, index) => play(row, false, index));
      task.arriving.forEach((row, index) => play(row, true, index));
      void Promise.allSettled(
        task.effects.map((effect) => effect.finished),
      ).then(() => settle(task));
      task.timer = window.setTimeout(
        () => settle(task),
        Math.max(leaveEnd, (task.entryDelays.at(-1) || 0) + timing.enter) + 150,
      );
    } catch {
      settle(task, true);
    }
  }
  function start(request) {
    scrollbars?.stopDrag();
    const scope = scopeOf(request.scope);
    const from = pageAt(scope);
    // Keep partially revealed rows at their painted pose until the exit starts.
    const exitPoses = finishReveals(
      request.instant || document.hidden || from === request.to
        ? undefined
        : from,
    );
    const task = {
      ...request,
      scope,
      from,
      exitPoses,
      direction: request.getDirection?.() ?? request.direction ?? 1,
      leaving: [],
      arriving: [],
      pendingRows: new Map(),
      effects: [],
      frame: 0,
      timer: 0,
      locked: false,
    };
    active = task;
    // Reconcile the entire sibling set, including pages left by an interrupted
    // native close/reset, instead of trusting just the last two participants.
    parkOthers(scope, [task.from, task.to], task.direction);
    onBusy(true);
    scope.setAttribute("data-left-running", "");
    if (task.from) task.from.inert = true;
    if (task.from !== task.to)
      place(task.to, task.direction > 0 ? "right" : "left");
    const ready = () => {
      if (active !== task) return;
      task.ready = true;
      if (task.instant || document.hidden || task.from === task.to)
        settle(task);
      else task.frame = window.requestAnimationFrame(() => animate(task));
    };
    const fail = () => {
      if (active !== task) return;
      parkOthers(scope, [task.from]);
      if (task.from) place(task.from, "center");
      for (const { part } of task.exitPoses.values()) restorePart(part);
      active = null;
      scope.removeAttribute("data-left-running");
      onBusy(false);
      task.onFailed?.();
      flushDeferred();
      request.resolve({ completed: false });
      const next = queued;
      queued = null;
      if (next && !disposed) start(next);
      else notifyIdle();
    };
    try {
      const preparation = task.prepare?.();
      if (preparation?.then) preparation.then(ready, fail);
      else ready();
    } catch {
      fail();
    }
  }
  function transition(request) {
    return new Promise((resolve) => {
      if (disposed) {
        resolve({ completed: false });
        return;
      }
      const next = {
        ...request,
        scope: scopeOf(request.scope),
        resolve,
      };
      if (active) {
        // A deferred inner refresh cannot supersede a queued exit of its parent.
        if (
          queued?.scope &&
          next.scope &&
          queued.scope !== next.scope &&
          queued.scope.contains(next.scope)
        ) {
          resolve({ completed: false });
          return;
        }
        queued?.resolve({ completed: false });
        queued = next;
        if (next.instant || document.hidden) finish();
      } else start(next);
    });
  }
  function finish() {
    scrollbars?.stopDrag();
    finishReveals();
    if (!active) {
      notifyIdle();
      return;
    }
    active.instant = true;
    if (queued) queued.instant = true;
    if (active.ready) settle(active);
  }
  const onVisibility = () => {
    if (document.hidden) finish();
  };
  const preventScroll = (event) => {
    if (active && active.scope.contains(event.target)) event.preventDefault();
  };
  document.addEventListener("visibilitychange", onVisibility);
  root.addEventListener("wheel", preventScroll, { passive: false });
  root.addEventListener("touchmove", preventScroll, { passive: false });
  window.addEventListener("resize", finish);
  window.addEventListener("blur", finish);
  return {
    transition,
    finish,
    timing,
    revealRows,
    whenIdle() {
      if (disposed || (!active && !queued && !reveals.size && !stoppingReveals))
        return Promise.resolve();
      return new Promise((resolve) => idleWaiters.add(resolve));
    },
    get locked() {
      return !!active?.locked;
    },
    reset(scope, to) {
      parkOthers(scope, [to]);
      place(to, "center");
      current.set(scope, to);
    },
    defer(key, callback) {
      if (active?.locked) deferred.set(key, callback);
      else callback();
    },
    dispose() {
      disposed = true;
      queued?.resolve({ completed: false });
      queued = null;
      if (active && !active.ready) active.ready = true;
      finish();
      notifyIdle();
      deferred.clear();
      document.removeEventListener("visibilitychange", onVisibility);
      root.removeEventListener("wheel", preventScroll);
      root.removeEventListener("touchmove", preventScroll);
      window.removeEventListener("resize", finish);
      window.removeEventListener("blur", finish);
    },
  };
};
