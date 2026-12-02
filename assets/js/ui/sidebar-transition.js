"use strict";
/** Real, permanently mounted pages share left/center/right preparation slots. */
WorkTimeApp.ui.createSidebarTransition = function ({
  root,
  document,
  window,
  scrollbars,
  onBusy = () => {},
}) {
  const motion = WorkTimeApp.ui.sidebarRowMotion;
  const { timing, span, delay, hiddenPose, verticalClip } = motion;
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
          const [clipTop, clipBottom] = verticalClip(
            parent,
            cache,
            getComputedStyle,
          );
          top = Math.max(top, clipTop);
          bottom = Math.min(bottom, clipBottom);
        }
        const rect = element.getBoundingClientRect();
        top = Math.max(top, rect.top);
        bottom = Math.min(bottom, rect.bottom);
        if (bottom <= top) return [];
        return [
          {
            ...snapshot(element),
            top,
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
    element.style.setProperty("opacity", String(opacity));
    element.style.setProperty("translate", translate);
  }
  function pose(row, entering, direction) {
    for (const part of parts(row)) {
      applyPose(
        part.element,
        entering
          ? { opacity: part.opacity, translate: "0px 0px" }
          : hiddenPose(-direction),
      );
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
      if (active.entering) stageLateRows(active, elements);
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
          applyPose(part.element, hiddenPose(direction));
          effects.push(
            motion.play(part, {
              entering: true,
              direction,
              delay: delay(index, arriving.length),
            }),
          );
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
  function clearEffects(task, finish = false) {
    window.clearTimeout(task.timer);
    if (finish)
      for (const row of task.rows) pose(row, task.entering, task.direction);
    task.effects.forEach((effect) => effect.cancel());
    task.rows.forEach(restore);
    task.effects = [];
    task.rows = [];
    for (const { part } of task.exitPoses.values()) restorePart(part);
    task.exitPoses.clear();
  }
  function settle(task, failed = false) {
    if (active !== task || task.settling) return;
    task.settling = true;
    window.cancelAnimationFrame(task.frame);
    // Hide the departing page BEFORE releasing any of its zero-opacity tracks.
    parkOthers(task.scope, [task.to], task.direction);
    place(task.to, "center");
    clearEffects(task, true);
    current.set(task.scope, task.to);
    arrivalDirections.set(task.to, task.direction);
    task.scope.removeAttribute("data-left-running");
    task.locked = false;
    // New React rows published below must measure their updated scrollport,
    // rather than joining the departing animation's frozen scrollbar geometry.
    task.releaseScrollbars?.();
    try {
      try {
        if (!task.entering) task.beforeEnter?.();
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
  function playRows(task, page, entering, onFinished) {
    const moving = (task.rows = rows(page));
    // A shared header can join a page's stagger without changing its layout.
    if (task.leadingRow?.getClientRects().length)
      moving.unshift(snapshot(task.leadingRow));
    const effects = task.effects;
    const incomingPose = entering ? hiddenPose(task.direction) : null;
    for (const row of moving) {
      if (entering) enteredRows.add(row.element);
      for (const part of parts(row)) {
        part.element.style.setProperty("transition", "none");
        part.element.style.setProperty("will-change", "translate, opacity");
        if (incomingPose) applyPose(part.element, incomingPose);
      }
    }
    if (entering) {
      // Conceal the incoming rows before moving their page to its final origin.
      place(page, "center");
      page.inert = true;
      page.setAttribute("aria-hidden", "true");
    }
    moving.forEach((row, index) => {
      const rowDelay = delay(index, moving.length);
      for (const part of parts(row))
        effects.push(
          motion.play(part, {
            entering,
            direction: task.direction,
            delay: rowDelay,
            departure: task.exitPoses.get(part.element)?.keyframe,
          }),
        );
    });
    if (!effects.length) return onFinished();
    task.timer = window.setTimeout(
      () => skipMotion(task),
      (entering ? timing.enter : timing.leave) + span(moving.length) + 150,
    );
    void Promise.allSettled(effects.map((effect) => effect.finished)).then(
      () => {
        if (active !== task || task.effects !== effects) return;
        window.clearTimeout(task.timer);
        onFinished();
      },
    );
  }
  function handoff(task) {
    if (active !== task || task.settling || !task.ready) return;
    if (task.instant) return settle(task, task.failed);
    if (!task.exitDone || task.entering) return;
    try {
      // Keep the held exit invisible until its page is parked.
      parkOthers(task.scope, [task.to], task.direction);
      clearEffects(task, true);
      task.entering = true;
      task.beforeEnter?.();
      playRows(task, task.to, true, () => settle(task));
    } catch {
      skipMotion(task, true);
    }
  }
  function skipMotion(task, failed = false) {
    if (active !== task || task.settling) return;
    task.instant = true;
    task.failed ||= failed;
    if (task.ready) return settle(task, task.failed);
    window.cancelAnimationFrame(task.frame);
    clearEffects(task);
  }
  function startExit(task) {
    if (active !== task) return;
    if (
      task.instant ||
      document.hidden ||
      !WorkTimeApp.ui.animationCompat?.animateHeld
    )
      return skipMotion(task);
    try {
      WorkTimeApp.ui.numbers?.settle(root);
      task.releaseScrollbars = scrollbars?.hold();
      task.releaseDisplay = WorkTimeApp.ui.holdImportRecords?.();
      task.locked = true;
      playRows(task, task.from, false, () => {
        task.exitDone = true;
        handoff(task);
      });
    } catch {
      skipMotion(task, true);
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
      rows: [],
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
    task.instant ||= document.hidden || task.from === task.to;
    if (!task.instant)
      task.frame = window.requestAnimationFrame(() => startExit(task));
    const ready = () => {
      if (active !== task) return;
      task.ready = true;
      handoff(task);
    };
    const fail = () => {
      if (active !== task) return;
      window.cancelAnimationFrame(task.frame);
      parkOthers(scope, [task.from]);
      if (task.from) place(task.from, "center");
      clearEffects(task);
      task.releaseScrollbars?.();
      active = null;
      scope.removeAttribute("data-left-running");
      onBusy(false);
      task.releaseDisplay?.();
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
    if (queued) queued.instant = true;
    skipMotion(active);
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
