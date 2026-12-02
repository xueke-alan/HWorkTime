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
  const { timing, clock, direction, hiddenPose, paintedPose, verticalClip } =
    motion;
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
    const selected = current.get(scope);
    return (
      (selected && scope.contains(selected) && selected) ||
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
    const group = "[data-left-motion-row], [data-sidebar-motion-group]";
    const candidates = [...page.querySelectorAll(group)];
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
        owner &&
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
    const owners = new Set(visible.map(({ element }) => element));
    const groups = visible.filter(({ element }) => {
      for (
        let parent = element.parentElement;
        parent && parent !== page;
        parent = parent.parentElement
      )
        if (owners.has(parent)) return false;
      return true;
    });
    for (const { element, port } of tracks) {
      const leader = groups.find(
        (row) => port.contains(row.element) || row.element.contains(port),
      );
      if (leader) (leader.followers ||= []).push(snapshot(element));
    }
    return groups;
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
          : hiddenPose(-direction, row.distance),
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
        const keyframe = style
          ? paintedPose(style)
          : { opacity: part.opacity, translate: "0px 0px" };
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
      const startTime = clock(document);
      arriving.forEach((row, index) => {
        let direction = motion.direction();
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
              delay: motion.staggerDelay(index, arriving.length),
              startTime,
            }),
          );
        }
      });
      void Promise.allSettled(effects.map((effect) => effect.finished)).then(
        () => cancel(),
      );
      timer = window.setTimeout(
        cancel,
        timing.enter + motion.staggerSpan(arriving.length) + 150,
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
  function clearPending(task) {
    const elements = [...task.pendingRows.keys()];
    for (const [element, [visibility, priority]] of task.pendingRows) {
      if (visibility)
        element.style.setProperty("visibility", visibility, priority);
      else element.style.removeProperty("visibility");
    }
    task.pendingRows.clear();
    return elements;
  }
  function commit(task) {
    if (task.committed) return;
    for (const child of task.children.values())
      child.resolve({ completed: false });
    task.children.clear();
    parkOthers(task.scope, [task.to], task.direction);
    if (!task.recovering) clearEffects(task, true);
    task.beforeEnter?.();
    current.set(task.scope, task.to);
    task.committed = true;
    if (task.from !== task.to) arrivalDirections.set(task.to, task.direction);
    // Keep the incoming layout measurable without letting either page receive input.
    task.to.inert = true;
    task.to.setAttribute("aria-hidden", "true");
    task.commit?.();
  }
  function release(task) {
    window.cancelAnimationFrame(task.frame);
    task.scope.removeAttribute("data-left-running");
    task.locked = false;
    const releaseScrollbars = task.releaseScrollbars;
    task.releaseScrollbars = null;
    releaseScrollbars?.();
    task.releaseDisplay?.();
    task.releaseDisplay = null;
    onBusy(false);
  }
  function settle(task) {
    if (active !== task || task.settling) return;
    task.settling = true;
    try {
      commit(task);
      place(task.to, "center");
      clearEffects(task, true);
      const pending = clearPending(task);
      release(task);
      if (!task.instant && pending.length) revealRows(pending);
      task.onEntered?.();
      task.resolve({ completed: true });
    } catch {
      abort(task, true);
    } finally {
      if (active === task) active = null;
      startQueued();
      flushDeferred();
      notifyIdle();
    }
  }
  function abort(task, failed = false, retainPose = false) {
    const page = task.committed ? task.to : task.from;
    if (task.committed) {
      // Commit may have happened even while the incoming groups were moving.
      place(page, "center");
    } else {
      parkOthers(task.scope, [page], task.direction);
      if (page) place(page, "center");
    }
    const poses = new Map();
    if (retainPose) {
      for (const entry of task.exitPoses.values())
        poses.set(entry.part.element, entry);
      for (const part of task.rows.flatMap(parts))
        if (page?.contains(part.element) || part.element === task.leadingRow) {
          const original = task.exitPoses.get(part.element)?.part ?? part;
          poses.set(part.element, {
            part: original,
            keyframe: paintedPose(getComputedStyle(part.element)),
          });
        }
      if (task.committed)
        for (const element of task.pendingRows.keys())
          poses.set(element, {
            part: snapshot(element),
            keyframe: hiddenPose(task.direction),
          });
    }
    clearEffects(task);
    clearPending(task);
    for (const child of task.children.values())
      child.resolve({ completed: false });
    task.children.clear();
    release(task);
    try {
      if (failed) task.onFailed?.();
      else task.onCancelled?.({ committed: task.committed });
    } finally {
      active = null;
      task.resolve({ completed: false });
    }
    return poses;
  }
  function startQueued() {
    if (disposed || active?.settling || !queued) return;
    const next = queued;
    queued = null;
    const poses = active ? abort(active, false, !next.instant) : undefined;
    if (next.scope !== scopeOf() && !scopeVisible(next.scope)) {
      next.resolve({ completed: false });
    } else {
      start(next, poses);
    }
    flushDeferred();
    notifyIdle();
  }
  function scopeVisible(scope) {
    const owner = scope.closest("[data-left-page]");
    return !owner || owner.getAttribute("data-left-place") === "center";
  }
  function playRows(task, page, entering, onFinished) {
    const moving = (task.rows = rows(page));
    const staggerCount = task.recovering ? 0 : moving.length;
    // The OA entry has its own layout but can share a navigation phase.
    if (task.leadingRow?.getClientRects().length)
      moving.unshift({
        ...snapshot(task.leadingRow),
        distance: timing.headingDistance,
      });
    if (task.recovering)
      task.rows = moving.filter(({ element }) => task.exitPoses.has(element));
    const effects = task.effects;
    for (const row of task.rows) {
      if (entering) enteredRows.add(row.element);
      for (const part of parts(row)) {
        const previous = task.exitPoses.get(part.element)?.part;
        if (previous) part.opacity = previous.opacity;
        part.element.style.setProperty("transition", "none");
        part.element.style.setProperty("will-change", "translate, opacity");
        const initial = task.exitPoses.get(part.element)?.keyframe;
        if (entering)
          applyPose(
            part.element,
            initial ?? hiddenPose(task.direction, row.distance),
          );
        else if (initial) applyPose(part.element, initial);
      }
    }
    if (entering) {
      // Conceal the incoming rows before moving their page to its final origin.
      place(page, "center");
      page.inert = true;
      page.setAttribute("aria-hidden", "true");
    }
    const startTime =
      (!entering ? task.startTime : undefined) ?? clock(document);
    let index = 0;
    for (const row of task.rows) {
      const delay =
        row.element === task.leadingRow
          ? 0
          : motion.staggerDelay(index++, staggerCount);
      for (const part of parts(row))
        effects.push(
          motion.play(part, {
            entering,
            direction: task.direction,
            delay,
            distance: row.distance,
            startTime,
            departure: task.exitPoses.get(part.element)?.keyframe,
          }),
        );
    }
    if (!effects.length) return onFinished();
    task.timer = window.setTimeout(
      () => skipMotion(task),
      (entering ? timing.enter : timing.leave) +
        motion.staggerSpan(staggerCount) +
        150,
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
    if (
      queued &&
      (queued.scope === task.scope || !task.scope.contains(queued.scope))
    )
      return startQueued();
    if (task.instant) return settle(task);
    if (!task.exitDone || task.entering) return;
    try {
      commit(task);
      task.entering = true;
      playRows(task, task.to, true, () => settle(task));
    } catch {
      skipMotion(task);
    }
  }
  function skipMotion(task) {
    if (active !== task || task.settling) return;
    task.instant = true;
    if (task.ready) return settle(task);
    window.cancelAnimationFrame(task.frame);
    clearEffects(task);
    if (task.from) place(task.from, "center");
    release(task);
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
      task.onExit?.();
      WorkTimeApp.ui.numbers?.settle(root);
      task.releaseScrollbars = scrollbars?.hold();
      task.releaseDisplay = WorkTimeApp.ui.holdImportRecords?.();
      task.locked = true;
      playRows(task, task.from, false, () => {
        task.exitDone = true;
        handoff(task);
      });
    } catch {
      skipMotion(task);
    }
  }
  function start(request, poses = new Map()) {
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
      direction: direction(from, request.to),
      recovering: from === request.to && poses.size > 0,
      rows: [],
      children: new Map(),
      pendingRows: new Map(),
      effects: [],
      frame: 0,
      timer: 0,
      locked: false,
    };
    for (const [element, entry] of poses) {
      if (from?.contains(element) || element === task.leadingRow) {
        exitPoses.set(element, entry);
        element.style.setProperty("transition", "none");
        applyPose(element, entry.keyframe);
      }
    }
    active = task;
    // Reconcile the entire sibling set, including pages left by an interrupted
    // native close/reset, instead of trusting just the last two participants.
    parkOthers(scope, [task.from, task.to], task.direction);
    onBusy(true);
    scope.setAttribute("data-left-running", "");
    if (task.from) task.from.inert = true;
    if (task.from !== task.to)
      place(task.to, task.direction > 0 ? "right" : "left");
    task.instant ||=
      document.hidden || !from || (from === task.to && !task.recovering);
    task.exitDone = task.recovering;
    if (!task.instant && !task.recovering) {
      if (task.startTime != null) startExit(task);
      else task.frame = window.requestAnimationFrame(() => startExit(task));
    }
    const ready = () => {
      if (active !== task) return;
      task.ready = true;
      handoff(task);
    };
    const fail = () => {
      if (active !== task) return;
      abort(task, true);
      startQueued();
      flushDeferred();
      notifyIdle();
    };
    try {
      const preparation = task.prepare?.();
      if (preparation?.then) preparation.then(ready, fail);
      else ready();
    } catch {
      fail();
    }
  }
  function stageChild(parent, child) {
    const { scope, to, resolve } = child;
    parent.children.get(scope)?.resolve({ completed: false });
    parent.children.set(scope, child);
    const finish = (ready) => {
      if (parent.children.get(scope) !== child) return;
      parent.children.delete(scope);
      if (!ready || active !== parent || parent.committed || disposed)
        return resolve({ completed: false });
      try {
        parkOthers(scope, [to]);
        place(to, "center");
        current.set(scope, to);
        child.commit?.();
        resolve({ completed: true });
      } catch {
        resolve({ completed: false });
      }
    };
    try {
      const prepared = child.prepare?.();
      if (prepared?.then)
        Promise.resolve(prepared).then(
          () => finish(true),
          () => finish(false),
        );
      else finish(true);
    } catch {
      finish(false);
    }
  }
  function transition(request) {
    if (disposed) return Promise.resolve({ completed: false });
    const scope = scopeOf(request.scope);
    if (!request.refresh) {
      if (queued?.to === request.to && !request.instant) return queued.result;
      if (!queued && active?.to === request.to && !request.instant)
        return active.result;
    }
    const { promise, resolve } = Promise.withResolvers();
    const next = {
      ...request,
      scope,
      resolve,
      result: promise,
    };
    const encloses = (task) =>
      task && task.scope !== scope && task.scope.contains(scope);
    const parent = encloses(queued) ? queued : encloses(active) ? active : null;
    if (parent) {
      if (parent === active && parent.to.contains(scope) && !parent.committed) {
        // The incoming parent measures the final child, so it owns its motion.
        stageChild(parent, next);
      } else if (
        parent === active &&
        parent.committed &&
        parent.to.contains(scope)
      ) {
        queued?.resolve({ completed: false });
        queued = next;
      } else resolve({ completed: false });
    } else if (active || queued) {
      queued?.resolve({ completed: false });
      queued = next;
      if (next.instant || document.hidden) finish();
      else void Promise.resolve().then(startQueued);
    } else if (scope !== scopeOf() && !scopeVisible(scope)) {
      resolve({ completed: false });
    } else start(next);
    return promise;
  }
  function finish() {
    scrollbars?.stopDrag();
    finishReveals();
    if (!active) {
      notifyIdle();
      return;
    }
    if (queued) {
      queued.instant = true;
      startQueued();
    }
    if (active) skipMotion(active);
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
  window.addEventListener("pagehide", finish);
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
      if (active) abort(active);
      finishReveals();
      notifyIdle();
      deferred.clear();
      document.removeEventListener("visibilitychange", onVisibility);
      root.removeEventListener("wheel", preventScroll);
      root.removeEventListener("touchmove", preventScroll);
      window.removeEventListener("resize", finish);
      window.removeEventListener("blur", finish);
      window.removeEventListener("pagehide", finish);
    },
  };
};
