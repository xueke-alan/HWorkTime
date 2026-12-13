"use strict";

/** The layout owns clipping and scrollports; page effects run on the real surfaces. */
WorkTimeApp.ui.createRightSidebarMotion = function (content) {
  const document = content.ownerDocument;
  const window = document.defaultView;
  const getStyle = window.getComputedStyle.bind(window);
  const editor = content.parentElement;
  const motion = WorkTimeApp.ui.sidebarRowMotion;
  const { timing, clock, direction, paintedPose, verticalClip } = motion;
  const regionOf = (page) => page?.closest("[data-sidebar-region]") || content;
  const headingKey = (page, key) =>
    page?.hasAttribute("data-sidebar-app")
      ? page.id
      : regionOf(page) !== content
        ? regionOf(page).id
        : (page?.id ?? key);
  const pages = (scope) =>
    [...(scope || content).querySelectorAll("[data-sidebar-page]")].filter(
      (page) => scope || !page.closest("[data-sidebar-direct]"),
    );
  const pageFor = (key, scope) => pages(scope).find((page) => page.id === key);
  const direct = (page) => page?.hasAttribute("data-sidebar-direct");
  let active = null;
  let queued = null;
  let committing = false;
  let disposed = false;

  const shown = (element) =>
    element?.getClientRects().length &&
    getStyle(element).visibility === "visible";
  const expandedPanel = () => WorkTimeApp.ui.sidebarApps?.visiblePanel;
  function current(scope) {
    return pages(scope).find(shown);
  }
  const canAnimate = () =>
    !document.hidden &&
    !document.documentElement.classList.contains("app-loading") &&
    WorkTimeApp.ui.animationCompat?.animateHeld;

  function rows(page, nestedBatch, scope) {
    const region = regionOf(page);
    const group = "[data-sidebar-motion-group]";
    const elements = [...page.querySelectorAll(group)].filter((element) => {
      const kind = element.getAttribute("data-sidebar-motion-group");
      if (direct(page)) return kind !== "batch-only";
      return nestedBatch
        ? kind === "batch" || kind === "batch-only"
        : kind !== "batch-only" &&
            element.closest("[data-sidebar-page]") === page;
    });
    if (region !== content)
      for (const element of region.querySelectorAll(group))
        if (element.getAttribute("data-sidebar-motion-group") === page.id)
          elements.push(element);
    const viewport = (scope || content).getBoundingClientRect();
    const clips = new Map();
    const bounds = new Map();
    function rect(element) {
      if (!bounds.has(element))
        bounds.set(element, element.getBoundingClientRect());
      return bounds.get(element);
    }
    function verticalBounds(parent) {
      let top = Math.max(0, viewport.top);
      let bottom = Math.min(window.innerHeight, viewport.bottom);
      for (; parent && parent !== content; parent = parent.parentElement) {
        const [clipTop, clipBottom] = verticalClip(parent, clips, getStyle);
        top = Math.max(top, clipTop);
        bottom = Math.min(bottom, clipBottom);
      }
      return [top, bottom];
    }
    for (const list of page.querySelectorAll("[data-sidebar-motion-list]")) {
      if (!list.children.length) continue;
      // AgendaList owns a single ordered column of in-flow rows. Only probe
      // its two viewport boundaries, then inspect the intersecting rows.
      const [top, bottom] = verticalBounds(list);
      const rows = list.children;
      if (bottom > top) {
        const lower = (before, first = 0) => {
          let last = rows.length;
          while (first < last) {
            const middle = (first + last) >>> 1;
            if (before(rect(rows[middle]))) first = middle + 1;
            else last = middle;
          }
          return first;
        };
        const first = lower((box) => box.bottom <= top);
        const last = lower((box) => box.top < bottom, first);
        for (let index = first; index < last; index++)
          elements.push(rows[index]);
      }
    }
    const visible = [];
    for (const element of elements) {
      if (!element.getClientRects().length) continue;
      const style = getStyle(element);
      if (style.visibility !== "visible" || style.opacity === "0") continue;
      const box = rect(element);
      const [clipTop, clipBottom] = verticalBounds(element.parentElement);
      const top = Math.max(clipTop, box.top);
      const bottom = Math.min(clipBottom, box.bottom);
      if (
        bottom > top &&
        box.right > viewport.left &&
        box.left < viewport.right
      )
        visible.push({ element, top, opacity: style.opacity });
    }
    const owners = new Set(visible.map(({ element }) => element));
    return visible
      .filter(({ element }) => {
        for (
          let parent = element.parentElement;
          parent && parent !== content;
          parent = parent.parentElement
        )
          if (owners.has(parent)) return false;
        return true;
      })
      .sort((a, b) => a.top - b.top);
  }

  function planTracks(task, page, entering, heading, recovering = false) {
    // Sidebar apps own their surfaces and background. This executor can join
    // that handoff for the heading alone.
    const headingOnly = page.hasAttribute("data-sidebar-app") && !direct(page);
    const visible = headingOnly
      ? []
      : rows(page, task.nestedBatch, task.request.scope);
    const region = regionOf(page);
    const other = entering ? task.from : task.targetPage;
    const chrome =
      region !== content && region !== regionOf(other)
        ? region.querySelector("[data-sidebar-region-chrome]")
        : null;
    // Sibling pages share the switcher. A reversed group exit can still
    // restore its interrupted pose through track() below.
    const pageChrome =
      recovering || page.parentElement !== other?.parentElement
        ? Array.from(page.parentElement?.children ?? []).find((element) =>
            element.hasAttribute("data-sidebar-page-chrome"),
          )
        : null;
    const tracks = [];
    const track = (row, { delay = 0, distance } = {}) => {
      const departure = task.poses.get(row.element);
      if (recovering && !departure) return;
      tracks.push({ row, delay, distance, departure });
    };
    const staggerCount = recovering ? 0 : visible.length;
    visible.forEach((row, index) =>
      track(row, { delay: motion.staggerDelay(index, staggerCount) }),
    );
    if (heading && !WorkTimeApp.i18n?.changing)
      track(
        { element: heading, opacity: getStyle(heading).opacity },
        { distance: timing.headingDistance },
      );
    for (const element of [chrome, pageChrome]) {
      if (!shown(element)) continue;
      if (!entering && element === chrome) lock(task, element);
      track(
        { element, opacity: getStyle(element).opacity },
        { distance: timing.headingDistance },
      );
    }
    const duration = tracks.length
      ? (entering ? timing.enter : timing.leave) +
        motion.staggerSpan(staggerCount)
      : 0;
    return { tracks, duration };
  }

  function play(task, { tracks }, entering, startTime) {
    const options = { entering, direction: task.direction, startTime };
    for (const { row, delay, distance, departure } of tracks) {
      task.effects.set(
        row.element,
        motion.play(row, {
          ...options,
          delay,
          distance,
          departure,
        }),
      );
    }
    return Promise.allSettled(
      [...task.effects.values()].map((effect) => effect.finished),
    );
  }

  function clear(task) {
    for (const effect of task.effects.values()) effect.cancel();
    task.effects.clear();
    unlock(task);
  }

  function unlock(task) {
    for (const { element, inert } of task.locks) element.inert = inert;
    task.locks.length = 0;
  }

  function lock(task, element) {
    if (!element) return;
    task.locks.push({ element, inert: element.inert });
    element.inert = true;
  }

  function pageKey(page, nestedBatch) {
    return nestedBatch && page?.id === "batchBar"
      ? "batch:" + page.querySelector("#batchForm")?.dataset.inputMode
      : page?.id;
  }

  function complete(task, succeeded = task.succeeded) {
    if (active !== task) return;
    clear(task);
    if (!succeeded || task.instant) task.title?.cancel?.();
    task.title?.release();
    task.request.resolve(succeeded);
    active = null;
  }

  function enter(task, page, heading, startTime, recovering = false) {
    if (!page) return complete(task);
    let entering;
    let duration;
    try {
      const plan = planTracks(task, page, true, heading, recovering);
      duration = plan.duration;
      entering = play(task, plan, true, startTime);
    } catch {
      return complete(task);
    }
    try {
      const linked = !recovering && task.request.onEnter?.(duration, startTime);
      const finished = linked
        ? Promise.allSettled([entering, linked])
        : entering;
      void finished.then(() => complete(task));
    } catch (error) {
      task.request.reject(error);
      complete(task);
    }
  }

  function handoff(task) {
    if (
      active !== task ||
      task.committed ||
      !task.ready ||
      (!task.exitDone && !task.instant)
    )
      return;
    if (queued) return startQueued();
    const { request, fromKey, nestedBatch } = task;
    if (request.valid && !request.valid()) return complete(task, false);
    task.committed = true;
    // Batch commits repaint the calendar before starting the sidebar and its
    // checkbox tracks. Start them on the next rendering update so a slow
    // repaint cannot advance the incoming effects before their first paint.
    const startTime = task.batchPageSwitch ? undefined : clock(document);
    unlock(task);
    if (
      !task.title &&
      (task.switchesHeading || task.poses.size) &&
      (!expandedPanel() || direct(expandedPanel()))
    )
      task.title = WorkTimeApp.ui.motion?.holdEditorTitle?.();
    try {
      committing = true;
      request.commit({ instant: task.instant, startTime });
      task.succeeded = true;
    } catch (error) {
      request.reject(error);
      return complete(task, false);
    } finally {
      committing = false;
      clear(task);
    }
    const tool = expandedPanel();
    const expandedTool =
      request.page === "settings-closed" || direct(tool) ? tool : undefined;
    const heading = (!tool || expandedTool) && task.title?.sync();
    if (!request.waitForEnter) request.resolve(true);
    if (task.instant || !canAnimate()) return complete(task);
    if (
      request.page === "settings-closed" &&
      !tool &&
      WorkTimeApp.ui.sidebarApps?.opening
    )
      return complete(task);
    const to = request.scope
      ? current(request.scope)
      : expandedTool || (!tool && current());
    if (!to) return complete(task);
    const samePage = pageKey(to, nestedBatch) === fromKey;
    if (samePage && !task.poses.size) return complete(task);
    task.enteringTool = !!tool;
    const enteringHeading =
      (task.switchesHeading && heading !== task.fromHeading) ||
      (heading && task.poses.has(heading))
        ? heading
        : null;
    enter(task, to, enteringHeading, startTime, samePage);
  }

  function start(request, poses = new Map()) {
    if (request.valid && !request.valid()) return request.resolve(false);
    const tool = !request.scope && expandedPanel();
    const targetPage = request.element || pageFor(request.page, request.scope);
    const from = tool || current(request.scope);
    const nestedBatch =
      from?.id === "batchBar" && request.page?.startsWith("batch:");
    const fromKey = pageKey(from, nestedBatch);
    const batchPageSwitch =
      (fromKey === "dayEditor" && targetPage?.id === "batchBar") ||
      (fromKey === "batchBar" && targetPage?.id === "dayEditor");
    const task = (active = {
      request,
      from,
      fromKey,
      targetPage,
      nestedBatch,
      batchPageSwitch,
      poses,
      effects: new Map(),
      locks: [],
      direction: direction(
        from,
        regionOf(from) === regionOf(targetPage) ? targetPage : undefined,
      ),
      instant: request.instant || !from || !canAnimate(),
      switchesHeading:
        headingKey(from) !==
        headingKey(nestedBatch ? from : targetPage, request.page),
      succeeded: false,
    });
    const leave = !task.instant && from && fromKey !== request.page;
    const startTime =
      request.startTime ?? (batchPageSwitch ? undefined : clock(document));
    const collapsingTool = leave && from.hasAttribute("data-sidebar-app");
    const sharedCollapse = collapsingTool && !direct(from);
    task.collapsingTool = collapsingTool;
    let plan;
    const prepare = (duration) =>
      typeof request.ready === "function"
        ? request.instant
          ? undefined
          : request.ready(duration)
        : request.ready;
    const fail = () => {
      if (active !== task) return;
      complete(task, false);
    };
    try {
      if (from && fromKey !== request.page)
        WorkTimeApp.ui.workspaceViews.cancelTimeInputFades?.(from);
      if (from?.id === "dayEditor" && fromKey !== request.page) {
        const actions = from.querySelector("#dayDefaultActions");
        if (actions)
          WorkTimeApp.ui.workspaceViews.cancelDayActionsTransition?.(
            actions,
            true,
          );
      }
      if (leave && task.switchesHeading) {
        task.title = WorkTimeApp.ui.motion?.holdEditorTitle?.();
        task.fromHeading = task.title?.sync();
        if (sharedCollapse && targetPage && regionOf(targetPage) !== content)
          task.title?.leave(task.fromHeading, startTime);
        else lock(task, task.fromHeading);
      }
      if (leave && !sharedCollapse) {
        lock(
          task,
          (nestedBatch && from.querySelector("#batchInputSection")) || from,
        );
        plan = planTracks(task, from, false, task.fromHeading);
      }
    } catch {
      clear(task);
      task.instant = true;
    }
    try {
      // A batch-mode calendar redraw can force layout while creating its own
      // effects. Register the sidebar exit only after that synchronous work.
      const batchReady = batchPageSwitch
        ? prepare(plan?.duration ?? 0)
        : undefined;
      if (batchReady === false) return fail();
      let leaving;
      if (plan) {
        try {
          leaving = play(task, plan, false, startTime);
        } catch {
          clear(task);
          task.instant = true;
        }
        // The incoming page has its own starting pose after the handoff.
        task.poses.clear();
      }
      const ready = batchPageSwitch
        ? batchReady
        : prepare(leaving ? plan.duration : 0);
      if (ready === false) return fail();
      task.ready = !ready?.then;
      task.exitDone = !leaving;
      if (!task.ready)
        Promise.resolve(ready).then((value) => {
          if (value === false) return fail();
          task.ready = true;
          handoff(task);
        }, fail);
      if (leaving)
        void leaving.then(() => {
          task.exitDone = true;
          handoff(task);
        });
      handoff(task);
    } catch {
      fail();
    }
  }

  function startQueued() {
    const next = queued;
    if (!next || disposed || committing) return;
    queued = null;
    const poses = new Map();
    if (active) {
      for (const element of active.effects.keys())
        poses.set(element, paintedPose(getStyle(element)));
      complete(active);
    }
    start(next, poses);
  }

  function finish() {
    if (committing) return;
    if (queued) {
      queued.instant = true;
      startQueued();
    }
    const task = active;
    if (!task) return;
    task.instant = true;
    if (task.committed) return complete(task);
    clear(task);
    handoff(task);
  }

  function onVisibility() {
    if (document.hidden) finish();
  }
  const appObserver = new window.MutationObserver(() => {
    if (
      expandedPanel() &&
      !active?.enteringTool &&
      !active?.request.scope &&
      !(active?.collapsingTool && !active.committed)
    ) {
      if (active && !active.ready) complete(active, false);
      else finish();
    }
  });
  appObserver.observe(editor, {
    attributes: true,
    attributeFilter: ["data-expanded-app"],
  });
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", finish);
  window.addEventListener("blur", finish);
  window.addEventListener("resize", finish);

  return {
    get target() {
      return queued?.page ?? active?.request.page;
    },
    run(
      page,
      commit,
      {
        instant = false,
        ready,
        onEnter,
        valid,
        waitForEnter = false,
        startTime,
        refresh = false,
        element,
        scope,
      } = {},
    ) {
      if (disposed) return Promise.resolve(false);
      if (committing) {
        if (valid && !valid()) return Promise.resolve(false);
        commit({ instant: true });
        return Promise.resolve(true);
      }
      if (!instant && !refresh) {
        if (queued?.page === page) return queued.result;
        if (!queued && active?.request.page === page)
          return active.request.result;
      }
      const { promise, resolve, reject } = Promise.withResolvers();
      const request = {
        page,
        commit,
        instant,
        ready,
        onEnter,
        valid,
        waitForEnter,
        startTime,
        element,
        scope,
        result: promise,
        resolve,
        reject,
      };
      if (!active && !queued) start(request);
      else {
        queued?.resolve(false);
        queued = request;
        if (instant) finish();
        else void Promise.resolve().then(startQueued);
      }
      return promise;
    },
    finish,
    dispose() {
      disposed = true;
      appObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", finish);
      window.removeEventListener("blur", finish);
      window.removeEventListener("resize", finish);
      queued?.resolve(false);
      queued = null;
      if (active) {
        active.request.resolve(false);
        complete(active);
      }
    },
  };
};
