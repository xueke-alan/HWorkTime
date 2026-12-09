"use strict";

/** Owns application views in the footer and the right sidebar. */
WorkTimeApp.ui.createSidebarApps = function ({
  editor,
  area,
  current,
  show,
  hide,
  slots,
}) {
  const document = editor.ownerDocument;
  const window = document.defaultView;
  const content = editor.querySelector("#sidebarContent");
  const apps = new Map();
  const covered = () =>
    inDrawer()
      ? !editor.classList.contains("agenda-auxiliary-open")
      : [
          "is-settings-open",
          "is-page-settings-open",
          "is-overtime-application-open",
        ].some((name) => editor.classList.contains(name));
  let pending;
  let movement;
  let tabAfterCollapse;
  const inDrawer = () => editor.classList.contains("agenda-sidebar");
  const expanded = () => {
    const app = apps.get(current());
    return app?.mode === "sidebar" ? app : undefined;
  };
  function placePanel(app) {
    const parent = inDrawer() ? area : content;
    if (app.panel.parentElement === parent) return;
    if (parent.moveBefore && app.panel.isConnected)
      parent.moveBefore(app.panel, null);
    else if (app.view?.reparent && app.panel.querySelector("iframe")) {
      const ready = app.view?.ready?.();
      if (ready)
        void ready.then(() => {
          if (app.view) placePanel(app);
        });
      else app.view.reparent(parent);
    } else parent.append(app.panel);
  }
  function stopMotion() {
    movement?.cancel();
  }
  function cancel() {
    const task = pending;
    pending = undefined;
    task?.abandon();
    stopMotion();
    if (task?.app.tab && task.mode === "sidebar" && current() !== task.app.id)
      WorkTimeApp.ui.rightSidebarMotion?.finish();
  }
  function capture(app, root) {
    const anchors = [];
    for (const selector of app.view.anchors || []) {
      const element = root.querySelector(selector);
      if (element?.getClientRects().length)
        anchors.push({
          selector,
          element,
          rect: element.getBoundingClientRect(),
        });
    }
    return { rect: root.getBoundingClientRect(), anchors };
  }
  // Keep the compact face, including its typography and controls, as it was
  // painted before show() refreshes either application slot.
  function captureMini(app) {
    const compact = capture(app, app.mini);
    if (app.view.anchors?.length) {
      const face = app.mini.cloneNode(true);
      for (const node of [
        face,
        ...face.querySelectorAll("[id], [autofocus]"),
      ]) {
        node.removeAttribute("id");
        node.removeAttribute("autofocus");
      }
      face.hidden = false;
      compact.face = face;
    }
    return compact;
  }
  function compactLayout(app) {
    const hidden = app.mini.hidden;
    app.panel.classList.add("sidebar-app-measuring");
    app.mini.hidden = false;
    try {
      app.view.prepareMini?.();
      return captureMini(app);
    } finally {
      app.mini.hidden = hidden;
      app.panel.classList.remove("sidebar-app-measuring");
    }
  }
  function animate(
    app,
    expanding,
    compact,
    start,
    { fadeBackground = true, settings = false, startTime },
  ) {
    const play = WorkTimeApp.ui.animationCompat?.animateHeld;
    if (!play || !compact?.rect.height || inDrawer() || document.hidden) return;
    const panel = app.panel;
    const full = capture(app, panel);
    const distance = compact.rect.top - full.rect.top;
    if (distance <= 0) return;
    const surfaces = compact.face
      ? [...panel.children]
          .filter((child) => child.getClientRects().length)
          .map((child) => ({
            child,
            height: child.getBoundingClientRect().height,
          }))
      : [];
    const from = start ?? (expanding ? compact : full);
    const to = expanding ? full : compact;
    const fraction = Math.min(
      1,
      Math.abs(to.rect.top - from.rect.top) / distance,
    );
    const { enter, leave, easing } = WorkTimeApp.ui.sidebarRowMotion.timing;
    const duration = Math.max(100, (expanding ? enter : leave) * fraction);
    const effects = [];
    const cleanup = [];
    let preview;
    function track(node, frames, options) {
      effects.push(
        play(
          node,
          frames,
          { fill: "both", duration, easing, ...options },
          startTime,
        ),
      );
    }
    const motion = (movement = {
      app,
      capture() {
        const pose = capture(app, preview ?? panel);
        pose.background = new Map(
          [...content.children].map((node) => [
            node,
            window.getComputedStyle(node).opacity,
          ]),
        );
        if (preview) pose.blend = window.getComputedStyle(preview).opacity;
        return pose;
      },
      cancel() {
        if (movement !== motion) return;
        movement = undefined;
        for (const effect of effects) effect.cancel();
        for (const release of cleanup.reverse()) release();
        panel.classList.remove(
          "sidebar-app-moving",
          "sidebar-app-background",
          "sidebar-app-collapsing",
          "sidebar-app-settings",
        );
      },
    });
    try {
      panel.classList.add("sidebar-app-moving");
      panel.classList.toggle("sidebar-app-background", fadeBackground);
      panel.classList.toggle("sidebar-app-collapsing", !expanding);
      panel.classList.toggle("sidebar-app-settings", settings);
      const inert = panel.inert;
      if (!expanding) panel.inert = true;
      cleanup.push(() => {
        panel.inert = inert;
      });
      const pose = (rect) => ({
        top: rect.top - full.rect.top + "px",
        height: rect.height + "px",
      });
      track(panel, [pose(from.rect), pose(to.rect)]);
      if (fadeBackground) {
        for (const node of content.children) {
          if (node === panel || !node.getClientRects().length) continue;
          const wasInert = node.inert;
          node.inert = true;
          cleanup.push(() => {
            node.inert = wasInert;
          });
          const visible = { opacity: window.getComputedStyle(node).opacity };
          const hidden = { opacity: 0 };
          const initial = start?.background?.has(node)
            ? { opacity: start.background.get(node) }
            : expanding
              ? visible
              : hidden;
          track(node, [initial, expanding ? hidden : visible]);
        }
      }
      if (compact.face) {
        // The opaque compact surface blends over the live panel. Both keep
        // their own layout even if the application refreshes mid-transition.
        preview = document.createElement("div");
        preview.setAttribute("data-sidebar-app-preview", "");
        preview.inert = true;
        preview.setAttribute("aria-hidden", "true");
        compact.face.style.height = compact.rect.height + "px";
        preview.append(compact.face);
        content.append(preview);
        cleanup.push(() => preview.remove());
        track(preview, [
          { ...pose(from.rect), opacity: start?.blend ?? (expanding ? 1 : 0) },
          { ...pose(to.rect), opacity: expanding ? 0 : 1 },
        ]);

        // Move the compact face with its principal landmark. Any additional
        // shared landmarks travel the remaining distance inside that face.
        const offsets = (layout, anchor) => {
          const match = layout.anchors.find(
            (item) => item.selector === anchor.selector,
          );
          return match
            ? [
                match.rect.left -
                  layout.rect.left -
                  (anchor.rect.left - compact.rect.left),
                match.rect.top -
                  layout.rect.top -
                  (anchor.rect.top - compact.rect.top),
              ]
            : [0, 0];
        };
        const shared = compact.anchors.filter((anchor) =>
          full.anchors.some((item) => item.selector === anchor.selector),
        );
        const translate = ([x, y]) => ({
          transform: `translate(${x}px,${y}px)`,
        });
        // Keep the expanded view at its measured height under the moving clip.
        // Its word and the copy then occupy the same position during the blend.
        for (const { child, height } of surfaces) {
          const anchor = shared.find(({ selector }) =>
            child.contains(
              full.anchors.find((item) => item.selector === selector).element,
            ),
          );
          const shift = (layout) => {
            if (!anchor) return [0, 0];
            const base = offsets(full, anchor);
            return offsets(layout, anchor).map((v, i) => v - base[i]);
          };
          const frame = (layout) => ({
            minHeight: height + "px",
            translate: shift(layout)
              .map((v) => v + "px")
              .join(" "),
          });
          track(child, [frame(from), frame(to)]);
        }
        if (shared.length) {
          const origin = offsets(from, shared[0]);
          const destination = offsets(to, shared[0]);
          track(compact.face, [translate(origin), translate(destination)]);
          for (const anchor of shared.slice(1)) {
            const relative = (layout, base) =>
              offsets(layout, anchor).map((v, i) => v - base[i]);
            track(compact.face.querySelector(anchor.selector), [
              translate(relative(from, origin)),
              translate(relative(to, destination)),
            ]);
          }
        }
      }
      motion.finished = Promise.allSettled(
        effects.map(({ finished }) => finished),
      );
      return motion;
    } catch (error) {
      motion.cancel();
      throw error;
    }
  }

  function focusView(task, root) {
    const focused = document.activeElement;
    if (
      !task.focus ||
      (focused &&
        focused !== document.body &&
        focused !== task.focusOrigin &&
        !task.app.mini?.contains(focused) &&
        !task.app.panel.contains(focused))
    )
      return;
    const target =
      task.app.view.focusTarget?.(task.mode) ??
      root.querySelector("button[data-sidebar-app-expand]") ??
      root;
    if (target.tabIndex < 0 && !target.hasAttribute("tabindex"))
      target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
  async function transitionDirect(task, options, valid) {
    const { app } = task;
    const result = await show(app.id, true, options.instant, {
      tab: app.tab,
      panel: app.panel,
      valid,
      mount() {
        if (valid() && current() === app.id) app.view.mount("sidebar", valid);
      },
    });
    if (result === false || !valid() || current() !== app.id) return false;
    focusView(task, app.panel);
    return true;
  }
  async function transition(task, options, start) {
    const { app, mode } = task;
    const view = app.view;
    const valid = () => pending === task && (view.valid?.() ?? true);
    if (app.tab) return transitionDirect(task, options, valid);
    const wasActive = current() === app.id;
    const changed = (mode !== app.mode || !!start) && wasActive;
    const expanding = mode === "sidebar";
    const moving = changed && !inDrawer() && !document.hidden;
    const compact =
      moving &&
      (expanding && !app.mini.hidden ? captureMini(app) : compactLayout(app));
    const resumePanel = moving && expanding && start && app.mode === mode;
    const startMotion = () => {
      const startTime =
        options.startTime ?? WorkTimeApp.ui.sidebarRowMotion.clock(document);
      task.motion = animate(app, expanding, compact, start, {
        ...options,
        startTime,
      });
      if (options.syncHeading !== false)
        WorkTimeApp.ui.motion?.syncEditorTitle(startTime);
    };
    if (moving && (!expanding || resumePanel)) startMotion();
    const ready = view.ready?.();
    if (task.motion || ready) await Promise.all([task.motion?.finished, ready]);
    if (!valid() || (wasActive && current() !== app.id)) return false;

    // A reversed collapse still owns its mounted sidebar. Rendering it again
    // here would discard the very surface that just returned into place.
    if (!resumePanel) {
      const modeChanged = app.mode !== mode;
      if (modeChanged && view.pageSurface)
        WorkTimeApp.ui.motion?.stop(view.pageSurface);
      view.before?.(mode, modeChanged);
      app.mode = mode;
      placePanel(app);
      const shown = show(
        app.id,
        expanding,
        options.instant ?? (changed || wasActive),
      );
      // Initial navigation can wait for an outgoing function tab.
      if ((expanding ? app.panel : app.mini).hidden && shown) await shown;
      if (!valid() || current() !== app.id) return false;
      const mounted = view.mount(mode, valid);
      if (expanding && moving) startMotion();
      else if (options.syncHeading !== false)
        WorkTimeApp.ui.motion?.syncEditorTitle();
      await Promise.all([mounted, task.motion?.finished, shown]);
    }
    task.motion?.cancel();
    if (!valid() || current() !== app.id) return false;
    focusView(task, expanding ? app.panel : app.mini);
    return true;
  }
  function request(id, mode, options = {}) {
    const app = apps.get(id);
    if (
      !app?.view ||
      (app.tab && mode !== "sidebar") ||
      !(app.view.valid?.() ?? true)
    )
      return Promise.resolve(false);
    if (pending?.app === app && pending.mode === mode && !options.settings) {
      if (options.focus === false) pending.focus = false;
      return pending.promise;
    }
    const start = movement?.app === app ? movement.capture() : undefined;
    cancel();
    if (
      !options.settings &&
      options.syncHeading !== false &&
      current() === id &&
      mode !== app.mode
    )
      WorkTimeApp.ui.rightSidebarMotion?.finish();
    let abandon;
    const cancelled = new Promise((resolve) => {
      abandon = () => resolve(false);
    });
    const task = (pending = {
      app,
      mode,
      focus: options.focus !== false,
      focusOrigin: document.activeElement,
      abandon,
    });
    task.promise = Promise.race([
      transition(task, options, start),
      cancelled,
    ]).finally(() => {
      task.motion?.cancel();
      if (pending === task) pending = undefined;
    });
    return task.promise;
  }
  function createSlot(parent, id, className, attribute, tool, tab = "tools") {
    const slot = document.createElement("section");
    slot.setAttribute("id", id);
    slot.className = className ?? "";
    slot.hidden = true;
    slot.tabIndex = -1;
    slot.dataset[attribute] = tool;
    slot.setAttribute("role", "tabpanel");
    slot.setAttribute("aria-labelledby", "date-tab-" + tab);
    parent.append(slot);
    return slot;
  }
  // Slots exist at startup. Only the owning feature installs its content hooks.
  for (const [id, config] of Object.entries(slots)) {
    const mini =
      config.mini &&
      createSlot(area, config.mini, config.miniClass, "sidebarAppMini", id);
    const panel = createSlot(
      content,
      config.panel,
      config.panelClass,
      "sidebarApp",
      id,
      config.tab,
    );
    if (!mini) panel.setAttribute("data-sidebar-direct", "");
    const app = {
      id,
      mini,
      panel,
      tab: config.tab,
      mode: mini ? "mini" : "sidebar",
    };
    apps.set(id, app);
    app.handle = {
      mini,
      panel,
      get mode() {
        return app.mode;
      },
      get activeMode() {
        return current() === id ? app.mode : undefined;
      },
      get inDrawer() {
        return inDrawer();
      },
      available(mode) {
        return (
          current() === id &&
          app.mode === mode &&
          !(mode === "mini" ? mini : panel).hidden &&
          !covered()
        );
      },
      open(mode, options) {
        if (area.inert && !options?.instant) return Promise.resolve(false);
        return request(id, mode, options);
      },
      cancel() {
        if (pending?.app === app) cancel();
      },
      close(options = {}) {
        this.cancel();
        const root = app.mode === "sidebar" ? panel : mini;
        return hide(
          id,
          {
            focus:
              root.contains(document.activeElement) ||
              (app.tab &&
                editor
                  .querySelector("#sidebarHeader")
                  ?.contains(document.activeElement)),
            ...options,
          },
          app.tab && {
            tab: app.tab,
            panel,
            focusReturn: app.view?.focusReturn,
          },
        );
      },
      attach(view) {
        app.detach?.();
        app.view = view;
        placePanel(app);
        let observer;
        if (view.onVisibility) {
          observer = new window.MutationObserver(view.onVisibility);
          observer.observe(editor, {
            attributes: true,
            attributeFilter: ["class"],
          });
          for (const slot of [mini, panel])
            if (slot)
              observer.observe(slot, {
                attributes: true,
                attributeFilter: ["hidden"],
              });
        }
        app.detach = () => {
          if (app.view !== view) return;
          observer?.disconnect();
          if (pending?.app === app) cancel();
          delete app.view;
          delete app.detach;
        };
        return app.detach;
      },
    };
  }
  return {
    forApp: (id) => apps.get(id)?.handle,
    ids: [...apps.keys()],
    controls: [
      "toolsPanel",
      ...[...apps.values()]
        .filter((app) => !app.tab)
        .flatMap((app) => [app.mini.id, app.panel.id]),
    ].join(" "),
    cancel() {
      tabAfterCollapse = undefined;
      cancel();
    },
    listen(events) {
      events.listen(editor, "click", this.onExpandClick);
      events.listen(
        document,
        "click",
        (event) => this.onLeftClick(event),
        true,
      );
      events.listen(document, "visibilitychange", () => {
        if (document.hidden) stopMotion();
      });
      events.listen(window, "resize", stopMotion);
      events.listen(window, "blur", stopMotion);
      events.listen(window, "pagehide", stopMotion);
    },
    stopMotion,
    async selectTab(id, select) {
      if (tabAfterCollapse) {
        Object.assign(tabAfterCollapse, { id, select });
        return;
      }
      if (this.expanded || this.opening) {
        const target = (tabAfterCollapse = { id, select });
        try {
          if (
            !(await this.collapse({ focus: false })) ||
            target !== tabAfterCollapse ||
            this.expanded
          )
            return;
          id = target.id;
          select = target.select;
        } catch (error) {
          console.error(error);
          return;
        } finally {
          if (tabAfterCollapse === target) tabAfterCollapse = undefined;
        }
      }
      return select(id);
    },
    onExpandClick(event) {
      const trigger = event.target.closest?.("[data-sidebar-app-expand]");
      if (!trigger || event.defaultPrevented || trigger.disabled || area.inert)
        return;
      const app = apps.get(trigger.dataset.sidebarAppExpand);
      if (app?.handle.activeMode === "mini" && app.mini?.contains(trigger))
        return request(app.id, "sidebar");
    },
    expandFromSettings(id) {
      return request(id, "sidebar", {
        fadeBackground: false,
      });
    },
    collapseForSettings(startTime) {
      if (inDrawer()) return false;
      const source = this.visiblePanel;
      if (source || this.opening)
        void this.collapse({
          settings: true,
          syncHeading: false,
          fadeBackground: false,
          focus: false,
          startTime,
        });
      return !!source;
    },
    leaveFor(id) {
      if (pending && pending.app.id !== id) cancel();
    },
    mode: (id) => apps.get(id)?.mode,
    get expanded() {
      return expanded()?.id;
    },
    get panel() {
      return expanded()?.panel;
    },
    get opening() {
      return (
        pending?.mode === "sidebar" &&
        (pending.app.mode !== "sidebar" ||
          (pending.app.tab && current() !== pending.app.id))
      );
    },
    get visiblePanel() {
      if (inDrawer() || covered()) return undefined;
      return expanded()?.panel;
    },
    collapse(options) {
      if (this.opening) {
        cancel();
        return Promise.resolve(true);
      }
      const app = expanded();
      if (!app) return Promise.resolve(false);
      return app.tab
        ? app.handle.close(options)
        : request(app.id, "mini", options);
    },
    onLeftClick(event) {
      if (
        !inDrawer() &&
        !event.target.closest?.("#pageSettingsOpen") &&
        event.target.closest?.(".workspace > .work-main") &&
        (this.visiblePanel || this.opening)
      )
        void this.collapse({ focus: false });
    },
    syncLayout() {
      stopMotion();
      for (const app of apps.values()) placePanel(app);
    },
    render() {
      const id = expanded()?.id;
      if (id && editor.dataset.expandedApp !== id)
        editor.dataset.expandedApp = id;
      else if (!id && editor.dataset.expandedApp)
        delete editor.dataset.expandedApp;
      for (const app of apps.values()) {
        const active = current() === app.id;
        const sidebar = active && app.mode === "sidebar";
        const mini = active && app.mode === "mini";
        if (app.panel.hidden === sidebar) app.panel.hidden = !sidebar;
        if (app.mini && app.mini.hidden === mini) app.mini.hidden = !mini;
      }
    },
  };
};
