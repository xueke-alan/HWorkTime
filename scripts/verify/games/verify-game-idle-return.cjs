"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function verify({
  hover = true,
  reducedMotion = false,
  narrow = false,
  background = false,
} = {}) {
  const listeners = new Map();
  const timers = new Set();
  let otherState;
  let launch;
  let loadingId;
  let exit;
  let observeSize;
  let session;
  let load;
  let settingsOpen = true;
  let allowSettingsLeave = false;
  let finishSettingsExit;
  const animations = [];
  const scroll = [];
  const lifecycle = [];
  function node() {
    const classes = new Set(),
      attributes = new Map();
    return {
      children: [],
      style: {},
      dataset: {},
      hidden: false,
      inert: false,
      hovered: false,
      classList: {
        add: (...ids) => ids.forEach((id) => classes.add(id)),
        remove: (...ids) => ids.forEach((id) => classes.delete(id)),
        contains: (id) => classes.has(id),
        toggle(id, present) {
          if (present) classes.add(id);
          else classes.delete(id);
        },
      },
      append(...children) {
        for (const child of children) child.parentElement = this;
        this.children.push(...children);
      },
      before(...children) {
        const parent = this.parentElement;
        for (const child of children) child.parentElement = parent;
        parent.children.splice(parent.children.indexOf(this), 0, ...children);
      },
      getClientRects() {
        return [{}];
      },
      addEventListener(type, handler) {
        listen(this, type, handler);
      },
      removeEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => [],
      matches(selector) {
        return selector === ":hover" && this.hovered;
      },
      getBoundingClientRect: () => ({
        left: 10,
        right: 100,
        top: 10,
        bottom: 100,
      }),
      setAttribute(key, value) {
        attributes.set(key, value);
      },
      getAttribute(key) {
        return attributes.get(key) ?? null;
      },
      removeAttribute(key) {
        attributes.delete(key);
      },
      focus() {
        document.activeElement = this;
      },
      scrollIntoView() {
        scroll.push("panel");
      },
      replaceChildren() {
        this.children = [];
      },
      remove() {
        const parent = this.parentElement;
        if (parent) parent.children.splice(parent.children.indexOf(this), 1);
      },
    };
  }
  const workspace = node();
  const sidebar = node();
  const exitButton = node();
  const trigger = node();
  const panel = node(),
    body = node(),
    header = node(),
    editor = node(),
    summary = node();
  const calendarHeading = node(),
    headerRule = node(),
    leadingRule = node(),
    mainRule = node(),
    columnDivider = node(),
    dividerHeading = node(),
    contentHost = node(),
    calendarBody = node(),
    footer = node();
  const brand = node();
  const summaryActions = node();
  const overview = node();
  const cards = [node(), node(), node(), node()];
  summary.append(summaryActions, overview);
  overview.append(...cards);
  summary.querySelector = (selector) =>
    selector.includes("#cards")
      ? overview
      : selector === ".sidebar-actions"
        ? summaryActions
        : null;
  overview.querySelectorAll = () => cards;
  const stats = node(),
    gameShell = node(),
    toolbar = node(),
    gameContent = node();
  const calendarScroll = node();
  Object.assign(calendarScroll, { scrollLeft: 12, scrollTop: 84 });
  workspace.append(panel, editor);
  panel.append(body, footer);
  body.append(brand, header, summary, contentHost, columnDivider);
  columnDivider.append(dividerHeading);
  columnDivider.querySelector = () => dividerHeading;
  header.append(headerRule, calendarHeading, toolbar);
  headerRule.append(leadingRule, mainRule);
  header.querySelector = () => headerRule;
  headerRule.querySelector = () => leadingRule;
  contentHost.append(calendarBody, gameShell);
  footer.append(stats);
  gameShell.append(gameContent);
  toolbar.hidden = gameShell.hidden = true;
  panel.querySelector = (selector) =>
    selector.includes("footer") ? footer : body;
  body.querySelector = (selector) =>
    selector.includes(".workspace-column-divider")
      ? columnDivider
      : selector.includes(".sidebar-brand")
        ? brand
        : selector.includes(".summary-sidebar")
          ? summary
          : selector.includes(".workspace-header")
            ? header
            : null;
  panel.querySelectorAll = (selector) =>
    selector.includes("calendar-footer")
      ? [stats]
      : selector.includes("#yearCalendar")
        ? [calendarScroll]
        : [];
  contentHost.querySelector = () => calendarBody;
  gameShell.closest = () => contentHost;
  gameShell.querySelector = () => gameContent;
  workspace.querySelectorAll = () => [editor];
  workspace.querySelector = (selector) =>
    selector.includes(".work-main")
      ? panel
      : selector.includes(".editor")
        ? editor
        : otherState === "closing"
          ? editor
          : null;
  workspace.getBoundingClientRect = () => ({
    left: 15,
    right: 1215,
    top: 27,
    width: 1200,
  });
  workspace.clientLeft = workspace.clientTop = 0;
  panel.getBoundingClientRect = () => ({
    left: 15,
    top: 32,
    width: 880,
    height: 700,
  });
  panel.clientLeft = panel.clientTop = 1;
  body.getBoundingClientRect = () => ({ top: 33 });
  header.getBoundingClientRect = () => ({
    left: 251,
    right: 894,
    top: 33,
    bottom: 101,
    width: 643,
    height: 68,
  });
  footer.getBoundingClientRect = () => ({ width: 878 });
  toolbar.getBoundingClientRect = () => ({
    left: 16,
    top: 33,
    width: 1198,
    height: 68,
  });
  gameShell.getBoundingClientRect = () => ({
    left: 16,
    top: 101,
    width: 1198,
    height: 600,
  });
  editor.offsetWidth = 300;
  const document = {
    ...node(),
    createElement: node,
    createElementNS: node,
    documentElement: {
      clientWidth: narrow ? 480 : 1425,
      style: { overflow: "auto" },
    },
    timeline: { currentTime: 100 },
    querySelector: (selector) => (selector === ".workspace" ? workspace : null),
    getElementById(id) {
      return {
        gamesPanel: sidebar,
        gameToolbar: toolbar,
        gameShell,
        "date-tab-games": trigger,
      }[id];
    },
    hidden: background,
  };
  function schedule(callback, delay) {
    const timer = { callback, delay };
    timers.add(timer);
    return timer;
  }
  const window = {
    AbortController,
    innerWidth: narrow ? 480 : 1440,
    addEventListener(type, handler) {
      listen(this, type, handler);
    },
    removeEventListener() {},
    getComputedStyle: (element) => ({
      opacity: element.painted?.opacity ?? element.style.opacity ?? "1",
      background:
        element === header
          ? "linear-gradient(110deg, white, #fafcfb)"
          : "white",
      transform:
        element.painted?.transform ?? element.style.transform ?? "none",
      left: element.painted?.left ?? element.style.left ?? "0px",
      width: element.painted?.width ?? element.style.width,
      height: element.painted?.height ?? element.style.height,
      scrollbarGutter: element.style.scrollbarGutter ?? "auto",
      getPropertyValue: () => "white",
      paddingTop: "0px",
      paddingRight: "0px",
      paddingBottom: "0px",
      paddingLeft: "0px",
    }),
    matchMedia: (query) => ({
      matches: query.includes("reduced-motion")
        ? reducedMotion
        : query.includes("max-width")
          ? narrow
          : hover,
    }),
    scrollX: 4,
    scrollY: 55,
    scrollTo: (x, y) => scroll.push([x, y]),
    localStorage: { getItem: () => null },
    setTimeout: schedule,
    setInterval: schedule,
    clearTimeout: (timer) => timers.delete(timer),
    clearInterval: (timer) => timers.delete(timer),
    queueMicrotask,
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      constructor(callback) {
        observeSize = callback;
      }
      observe() {}
      disconnect() {}
    },
  };
  function listen(target, type, handler) {
    if (!listeners.has(target)) listeners.set(target, new Map());
    const events = listeners.get(target);
    if (!events.has(type)) events.set(type, []);
    events.get(type).push(handler);
  }
  const ui = {
    createEventScope: () => ({
      listen,
      dispose: () => listeners.clear(),
    }),
    animationCompat: {
      listen: () => () => {},
      animateHeld(layer, frames, options, epoch) {
        const { promise: finished, resolve } = Promise.withResolvers();
        layer.painted = frames[0];
        const track = {
          layer,
          frames,
          options,
          epoch,
          finished,
          finish() {
            layer.painted = frames.at(-1);
            resolve();
          },
          cancel() {
            delete layer.painted;
            resolve();
          },
        };
        animations.push(track);
        return track;
      },
    },
    dateInfo: { selectTab: (value) => assert.equal(value, "games") },
    numbers: { set() {}, settle() {} },
    mountGameToolbar(toolbar, action) {
      toolbar.querySelector = () => exitButton;
      exit = action;
      return { show() {}, dispose() {} };
    },
    renderGameMenu(_container, options) {
      launch = options.onLaunch;
      loadingId = options.loadingId;
      return {
        setLoading(id) {
          loadingId = id;
        },
        refresh() {},
        dispose() {},
      };
    },
  };
  const game = {
    create({ container, signal }) {
      assert.equal(container, gameContent);
      assert.equal(workspace.classList.contains("is-game-panel"), true);
      assert.equal(settingsOpen, false);
      const frame = node();
      frame.style.transform = "translateX(38px)";
      container.clientWidth = 980;
      container.clientHeight = 600;
      container.getBoundingClientRect = () => ({ width: 980, height: 600 });
      container.append(frame);
      container.getAnimations = () => [
        { playState: "running", pause: () => lifecycle.push("freeze") },
        {
          playState: "paused",
          pause: () => assert.fail("Leave already paused effects alone"),
        },
      ];
      signal.addEventListener("abort", () => {
        lifecycle.push("abort");
        frame.style.transform = "none";
      });
      session = { container, signal, frame };
      return {
        pause() {
          lifecycle.push("pause");
          frame.style.transform = "none";
        },
        resize() {
          lifecycle.push("resize");
        },
        dispose() {
          lifecycle.push("dispose");
        },
      };
    },
  };
  load = async () => game;
  const root = path.resolve(__dirname, "../../..");
  const entry = process.argv.includes("--published")
    ? "_site/assets/js/ui/games-panel-runtime.min.js"
    : "assets/js/controllers/games.js";
  const context = vm.createContext({
    Event,
    console: {
      error(message) {
        assert.equal(message, "Game startup failed");
      },
    },
    WorkTimeApp: {
      ui,
      i18n: { t: (key) => key, locale: "zh-CN" },
      services: { gameArchive: { initialize: () => Promise.resolve() } },
      games: {
        get: (id) =>
          ["game-2048", "game-doudizhu", "game-paodekuai"].includes(id)
            ? game
            : null,
        list: () => [{ id: "game-2048" }],
        load: (...args) => load(...args),
      },
    },
  });
  const animationMocks = ui.animationCompat;
  vm.runInContext(
    fs.readFileSync(path.join(root, "assets/js/animation-compat.js"), "utf8"),
    context,
  );
  Object.assign(ui.animationCompat, animationMocks);
  vm.runInContext(
    fs.readFileSync(
      path.join(
        root,
        process.argv.includes("--published")
          ? "_site/assets/js/controllers/workspace-expansion.js"
          : "assets/js/controllers/workspace-expansion.js",
      ),
      "utf8",
    ),
    context,
  );
  vm.runInContext(fs.readFileSync(path.join(root, entry), "utf8"), context);
  const controller = ui.createGamesController({
    document,
    window,
    requestSettingsLeave(proceed) {
      if (!settingsOpen || allowSettingsLeave) return proceed();
    },
    async closeSettings({ ready, valid, focus }) {
      if (!settingsOpen) return;
      assert.equal(focus, false);
      const pageExit = Promise.withResolvers();
      finishSettingsExit = pageExit.resolve;
      await Promise.all([pageExit.promise, ready()]);
      if (!valid()) return false;
      settingsOpen = false;
      return true;
    },
  });
  const cover = sidebar.children.find(
    ({ className }) => className === "game-idle-cover",
  );
  const visible = () => cover.classList.contains("is-visible");

  function emit(target, type, event = {}) {
    listeners
      .get(target)
      ?.get(type)
      ?.forEach((handler) => handler({ type, ...event }));
  }
  function rightClickMenuCanceled(target) {
    let canceled = false;
    const event = {
      target,
      button: 2,
      pointerType: "mouse",
      preventDefault: () => (canceled = true),
      stopPropagation: () => assert.fail("Preserve right-click propagation"),
      stopImmediatePropagation: () =>
        assert.fail("Preserve game right-click listeners"),
    };
    for (let current = target; current; current = current.parentElement)
      emit(current, "contextmenu", event);
    emit(document, "contextmenu", event);
    return canceled;
  }
  assert.equal(visible(), hover && !background, "Initialize the restored tab");
  if (background) {
    assert.equal(timers.size, 0);
    document.hidden = false;
    emit(document, "visibilitychange");
  }
  assert.equal(
    visible(),
    hover,
    "Show the cover when the restored tab is visible",
  );
  assert.equal(cover.classList.contains("is-initial"), hover);
  assert.equal(timers.size, hover ? 2 : 0);
  workspace.dispatchEvent = (event) => emit(workspace, event.type);
  function changeOther(state) {
    otherState = state;
    workspace.classList.toggle("is-game-expanded", state !== "closed");
    emit(workspace, "worktime:workspaceexpansionchange");
  }
  async function finishTracks(select = () => true) {
    await new Promise(setImmediate);
    const tracks = animations.splice(0).filter((track) => {
      if (select(track)) return true;
      animations.push(track);
      return false;
    });
    for (const track of tracks) {
      assert.ok(
        Object.keys(track.frames[0]).every((key) =>
          [
            "opacity",
            "transform",
            "left",
            "width",
            "height",
            "easing",
            "offset",
          ].includes(key),
        ),
      );
      assert.equal(track.epoch, 100);
      track.finish();
    }
    await new Promise(setImmediate);
    return tracks;
  }
  const wide = !narrow;
  const layoutEase = "cubic-bezier(0.36, 0, 0.4, 1)";
  const moveEase = "cubic-bezier(0.28, 0.12, 0.36, 1)";
  const fadeEase = "cubic-bezier(0.3, 0.1, 0.35, 1)";
  const sideEase = "cubic-bezier(0.32, 0.12, 0.32, 1)";
  const calendarLayers = [
    calendarHeading,
    brand,
    summary,
    columnDivider,
    editor,
    contentHost,
    stats,
  ];
  function assertPageFade(
    tracks,
    opening = false,
    layers = [toolbar, gameShell],
  ) {
    const fadeDuration = opening ? (wide ? 660 : 780) : wide ? 440 : 360;
    assert.deepEqual(
      tracks.map(({ layer }) => layer),
      layers,
    );
    for (const [index, { options, frames }] of tracks.entries()) {
      assert.deepEqual(Object.keys(frames[0]), ["opacity"]);
      const lead = wide && opening ? 24 : 0;
      assert.equal(options.duration, fadeDuration - lead);
      assert.equal(options.delay, index === 0 ? 0 : lead);
      assert.equal(options.easing, fadeEase);
    }
  }
  function assertHomeReveal(tracks, settledAt, sidebarAt) {
    assert.ok(!tracks.some(({ layer }) => layer === dividerHeading));
    assert.equal(columnDivider.parentElement, body);
    assert.equal(
      tracks.filter(({ layer }) => layer === columnDivider).length,
      1,
    );
    assert.ok(
      !tracks.some(({ layer }) => [summaryActions, ...cards].includes(layer)),
    );
    for (const layer of [
      brand,
      summary,
      columnDivider,
      calendarHeading,
      wide ? calendarBody : contentHost,
    ]) {
      const track = tracks.find((item) => item.layer === layer);
      assert.equal(track.options.delay, wide ? sidebarAt : settledAt);
      assert.equal(track.options.duration, wide ? settledAt - sidebarAt : 240);
      assert.equal(track.options.easing, fadeEase);
      assert.equal(track.options.fill, "both");
      assert.deepEqual(
        Array.from(track.frames, (frame) => ({ ...frame })),
        [{ opacity: "0" }, { opacity: "1" }],
      );
    }
    const side = tracks.find(({ layer }) => layer === editor);
    assert.equal(side.frames[0].opacity, "0");
    assert.equal(side.options.delay, sidebarAt);
    assert.equal(side.options.duration, wide ? 500 : 310);
  }
  function animationEnd(tracks) {
    return Math.max(
      0,
      ...tracks.map(({ options }) => options.delay + options.duration),
    );
  }
  function assertCalendarMotion(tracks, opening) {
    if (!wide) {
      if (!opening) {
        const footerStats = tracks.find(({ layer }) => layer === stats);
        assert.equal(footerStats.options.delay, 0);
        assert.equal(footerStats.options.duration, 360);
        assertHomeReveal(tracks, 360, 500);
        return;
      }
      assert.deepEqual(
        tracks.map(({ layer }) => layer),
        calendarLayers,
      );
      assert.ok(tracks.every(({ options }) => options.duration === 360));
      return;
    }
    const [backdrop, motion, centered, width, divider, leftRule] = tracks;
    const byLayer = (layer) => tracks.find((track) => track.layer === layer);
    assert.equal(backdrop.layer.className, "workspace-expansion-backdrop");
    const headerPaint = backdrop.layer.children[0];
    assert.equal(headerPaint.className, "workspace-expansion-header");
    assert.equal(headerPaint.style.top, "0px");
    assert.equal(headerPaint.style.height, "68px");
    assert.equal(
      headerPaint.style.background,
      window.getComputedStyle(header).background,
    );
    const [normal, expanded] = opening ? [0, 1] : [1, 0];
    const [folded, full] = opening ? [0, 3] : [3, 0];
    const firstPhase = opening ? 400 : 520;
    const layoutDuration = opening ? 812 : 1060;
    assert.equal(backdrop.options.duration, layoutDuration);
    assert.equal(backdrop.options.delay, opening ? 32 : 0);
    assert.equal(backdrop.options.easing, "linear");
    assert.equal(motion.layer, panel);
    assert.deepEqual(motion.options, backdrop.options);
    assert.equal(centered.layer, body);
    assert.deepEqual(centered.options, backdrop.options);
    assert.equal(centered.frames[folded].left, "0px");
    assert.equal(centered.frames[full].left, "160px");
    for (const track of [backdrop, motion, centered, width, divider]) {
      assert.equal(track.frames.length, 4);
      assert.equal(track.frames[1].offset, firstPhase / layoutDuration);
      assert.equal(track.frames[2].offset, (firstPhase + 12) / layoutDuration);
      assert.equal(track.frames[0].easing, opening ? moveEase : layoutEase);
      assert.equal(track.frames[2].easing, opening ? layoutEase : moveEase);
    }
    const bounds = [...backdrop.frames].map((pose, index) => {
      const width = parseFloat(pose.width);
      const left = parseFloat(pose.left);
      const center = left + width / 2;
      assert.ok(Math.abs(left - parseFloat(motion.frames[index].left)) < 1e-6);
      const contentShift = parseFloat(centered.frames[index].left);
      const contentCenter = left + 440 + contentShift;
      assert.ok(
        Math.abs(contentCenter - center) < 1e-6,
        "Fixed-width content follows the center at every pose",
      );
      const ruleLeft =
        251 + left + contentShift + parseFloat(divider.frames[index].left);
      assert.ok(Math.abs(ruleLeft - (16 + left)) < 1e-6);
      assert.ok(
        Math.abs(parseFloat(divider.frames[index].width) - (width - 2)) < 1e-6,
      );
      return { left, right: center + width / 2, center };
    });
    if (!opening) bounds.reverse();
    assert.deepEqual(
      bounds,
      [
        { left: 0, right: 880, center: 440 },
        { left: 160, right: 1040, center: 600 },
        { left: 160, right: 1040, center: 600 },
        { left: 0, right: 1200, center: 600 },
      ],
      "Move at the original width, then expand around a fixed center",
    );
    assert.equal(width.layer, footer);
    assert.equal(width.frames[folded].width, "878px");
    assert.equal(width.frames[1].width, "878px");
    assert.equal(width.frames[full].width, "1198px");
    assert.deepEqual(width.options, backdrop.options);
    assert.equal(
      headerPaint.children.length,
      0,
      "The temporary backdrop paints no rules",
    );
    assert.equal(divider.layer, headerRule);
    assert.equal(headerRule.parentElement, header);
    assert.equal(leftRule.layer, leadingRule);
    assert.equal(leftRule.options.delay, opening ? 388 : 216);
    assert.deepEqual(divider.options, backdrop.options);
    assert.equal(divider.frames[folded].width, "878px");
    assert.equal(divider.frames[1].width, "878px");
    assert.equal(divider.frames[full].width, "1198px");
    assert.equal(divider.frames[folded].left, "-235px");
    assert.equal(divider.frames[full].left, "-395px");
    assert.equal(leftRule.frames[normal].opacity, "0");
    assert.equal(leftRule.frames[expanded].opacity, "1");
    assert.equal(leftRule.frames[expanded].width, "235px");
    assert.equal(
      byLayer(mainRule),
      undefined,
      "The main stroke keeps its opacity through the handoff",
    );
    assert.equal(
      byLayer(header),
      undefined,
      "Do not fade the header that owns the live rule",
    );
    assert.equal(
      byLayer(opening ? calendarBody : contentHost),
      undefined,
      "Fade the calendar as a group",
    );
    assert.equal(contentHost.style.borderInlineStartColor, undefined);
    const side = byLayer(editor);
    assert.equal(
      side.frames[expanded].transform,
      "translateX(88px) scale(0.88)",
    );
    assert.equal(side.frames[expanded].opacity, "0");
    if (opening) assert.equal(side.options.delay, 0);
    assert.equal(side.options.duration, opening ? 630 : 500);
    assert.equal(side.options.easing, sideEase);
    if (opening) {
      for (const layer of [
        brand,
        columnDivider,
        calendarHeading,
        summary,
        contentHost,
      ]) {
        const track = byLayer(layer);
        const heading = layer === brand || layer.parentElement === header;
        assert.deepEqual(Object.keys(track.frames[expanded]), ["opacity"]);
        assert.equal(track.frames[expanded].opacity, "0");
        assert.equal(track.options.delay, heading ? 388 : 604);
        assert.equal(track.options.duration, 240);
        assert.equal(track.options.easing, fadeEase);
      }
      const headingDivider = byLayer(dividerHeading);
      assert.equal(dividerHeading.parentElement, columnDivider);
      assert.deepEqual(
        headingDivider.options,
        byLayer(calendarHeading).options,
      );
      assert.equal(headingDivider.frames[0].height, "68px");
      assert.equal(headingDivider.frames[0].opacity, "1");
      assert.equal(headingDivider.frames[1].opacity, "0");
      assert.equal(byLayer(columnDivider).options.delay, 604);
    } else {
      const slideAt =
        motion.options.delay +
        Math.round(motion.frames[2].offset * motion.options.duration);
      assertHomeReveal(tracks, layoutDuration, slideAt);
    }
    assert.equal(animationEnd(tracks), opening ? 844 : layoutDuration);
  }
  const stationary = { pointerType: "mouse", clientX: 40, clientY: 55 };
  emit(document, "pointermove", stationary);
  sidebar.hovered = true;
  emit(sidebar, "pointerenter", stationary);
  assert.equal(visible(), false, "Entering the restored tab uncovers the menu");
  await Promise.resolve();
  await launch("game-2048");
  assert.equal(gameShell.dataset.state, "closed", "Honor the settings guard");
  assert.equal(loadingId, null);
  assert.equal(settingsOpen, true);
  assert.equal(animations.length, 0);
  allowSettingsLeave = true;
  const pending = Promise.withResolvers();
  load = () => pending.promise;
  const opening = launch("game-2048");
  assert.equal(visible(), false);
  assert.equal(gameShell.dataset.state, "opening");
  assert.equal(gameShell.hidden, true);
  assert.equal(loadingId, "game-2048");
  assert.equal(finishSettingsExit, undefined);
  assert.equal(
    animations.length,
    0,
    "Keep the calendar painted during lazy loading",
  );
  assert.equal(workspace.classList.contains("is-game-panel"), false);
  pending.resolve(game);
  await new Promise(setImmediate);
  assert.equal(loadingId, null, "Hide the row spinner as the game is ready");
  assert.equal(typeof finishSettingsExit, "function");
  assert.equal(settingsOpen, true);
  assert.ok(animations.some(({ layer }) => layer === editor));
  if (wide) {
    assert.equal(
      gameShell.hidden,
      true,
      "Wait for the full-width frame before mounting the game",
    );
    assert.equal(workspace.classList.contains("is-game-panel-revealing"), true);
  }
  const out = await finishTracks();
  assertCalendarMotion(out, true);
  assert.equal(workspace.classList.contains("is-game-panel"), false);
  assert.equal(gameShell.hidden, true, "Wait for the settings exit to finish");
  finishSettingsExit();
  await new Promise(setImmediate);
  assert.equal(dividerHeading.style.height, undefined);
  assert.equal(workspace.classList.contains("is-game-panel"), true);
  assert.equal(gameShell.hidden, false);
  assert.equal(header.inert, false);
  assert.equal(header.style.opacity, undefined);
  assert.equal(headerRule.parentElement, header);
  assert.equal(headerRule.inert, false);
  assert.equal(headerRule.style.width, undefined);
  assert.equal(headerRule.style.left, undefined);
  assert.equal(calendarHeading.inert, true);
  assert.equal(contentHost.inert, false);
  assert.equal(contentHost.style.opacity, undefined);
  assert.equal(calendarBody.inert, true);
  assert.equal(
    document.documentElement.style.scrollbarGutter,
    wide ? "stable" : undefined,
  );
  assert.equal(toolbar.hidden, false);
  assert.equal(panel.getAttribute("aria-labelledby"), "gameTitle");
  assertPageFade(await finishTracks(), true);
  await opening;
  assert.equal(document.activeElement, exitButton);
  assert.equal(footer.parentElement, panel);
  assert.equal(footer.style.opacity, undefined);
  assert.equal(footer.style.width, undefined);
  assert.equal(panel.style.left, undefined);
  assert.equal(body.style.left, undefined);
  assert.equal(header.style.minHeight, wide ? "68px" : undefined);
  assert.equal(panel.style.width, undefined);
  if (narrow) assert.deepEqual(scroll, ["panel"]);

  const { frame, container, signal } = session;
  assert.equal(rightClickMenuCanceled(frame), true);
  function pressEscape() {
    const unexpected = () => assert.fail("Game navigation intercepted Escape");
    const event = {
      key: "Escape",
      preventDefault: unexpected,
      stopPropagation: unexpected,
      stopImmediatePropagation: unexpected,
    };
    emit(document, "keydown", event);
    emit(panel, "keydown", event);
  }
  pressEscape();
  assert.equal(gameShell.dataset.state, "open");
  assert.deepEqual(container.children, [frame]);
  assert.equal(signal.aborted, false);
  await launch("game-2048");
  assert.equal(session.signal, signal, "A session can only launch from home");
  lifecycle.length = 0;
  let focusPrevented = false;
  emit(exitButton, "mousedown", {
    button: 0,
    preventDefault() {
      focusPrevented = true;
    },
  });
  assert(focusPrevented, "Exit click preserves the painted game");
  exit();
  assert.equal(gameShell.dataset.state, "closing");
  assert.equal(visible(), hover, "Show cover before the games sidebar returns");
  if (hover) assert(cover.classList.contains("is-initial"));
  assert.equal(container.style.width, "980px");
  assert.equal(container.style.height, "600px");
  assert.equal(container.style.flex, "none");
  calendarScroll.scrollLeft = calendarScroll.scrollTop = 0;
  assert.equal(frame.style.transform, "translateX(38px)");
  assert.equal(signal.aborted, false);
  container.clientWidth = 700;
  observeSize();
  let blocked = false;
  emit(document, "keydown", {
    preventDefault() {},
    stopImmediatePropagation() {
      blocked = true;
    },
  });
  assert.equal(blocked, true);
  assert.deepEqual(
    lifecycle,
    ["freeze"],
    "Late resize cannot redraw the fading board",
  );
  const resizeAt = 280;
  if (wide) {
    const resizeTimer = [...timers].find(({ delay }) => delay === resizeAt);
    assert.ok(resizeTimer);
    assert.equal(workspace.classList.contains("is-game-panel"), true);
    assert.equal(animations.length, 2);
    timers.delete(resizeTimer);
    resizeTimer.callback();
    await new Promise(setImmediate);
    assert.equal(workspace.classList.contains("is-game-panel"), false);
    assert.equal(gameShell.hidden, false);
    assert.equal(gameShell.style.position, "fixed");
    assert.equal(toolbar.style.position, "fixed");
    assert.equal(gameShell.style.left, "16px");
    assert.equal(gameShell.style.top, "101px");
    assert.equal(gameShell.style.width, "1198px");
    assert.equal(gameShell.style.height, "600px");
    assert.equal(toolbar.style.height, "68px");
    assert.equal(frame.style.transform, "translateX(38px)");
    assert.ok(animations.some(({ layer }) => layer === panel));
    assert.deepEqual(lifecycle, ["freeze"]);
  }
  const gameExit = await finishTracks(
    ({ layer }) => layer === toolbar || layer === gameShell,
  );
  assertPageFade(gameExit);
  assert.deepEqual(lifecycle, ["freeze", "pause", "abort", "dispose"]);
  assert.equal(signal.aborted, true);
  assert.equal(container.children.length, 0);
  assert.equal(container.style.width, undefined);
  assert.equal(container.style.height, undefined);
  assert.equal(gameShell.style.position, undefined);
  assert.equal(toolbar.style.position, undefined);
  assert.equal(workspace.classList.contains("is-game-panel"), false);
  for (const layer of [columnDivider, brand, summary, editor])
    assert.equal(window.getComputedStyle(layer).opacity, "0");
  assert.deepEqual(scroll.at(-1), [4, 55]);
  assert.deepEqual(
    [calendarScroll.scrollLeft, calendarScroll.scrollTop],
    [12, 84],
  );
  const homeReturn = await finishTracks();
  assertCalendarMotion(homeReturn, false);
  assert.equal(
    Math.max(
      animationEnd(gameExit),
      (wide ? resizeAt : animationEnd(gameExit)) + animationEnd(homeReturn),
    ),
    wide ? 1340 : 1170,
  );
  assert.equal(gameShell.hidden, true);
  assert.equal(calendarBody.inert, false);
  assert.equal(rightClickMenuCanceled(calendarBody), false);
  assert.equal(document.documentElement.style.scrollbarGutter, undefined);
  assert.equal(workspace.classList.contains("is-game-panel-revealing"), false);
  assert.deepEqual(workspace.children, [panel, editor]);
  assert.equal(footer.style.width, undefined);
  assert.equal(panel.style.left, undefined);
  assert.equal(body.style.left, undefined);
  assert.equal(header.style.minHeight, undefined);
  assert.equal(headerRule.parentElement, header);
  assert.equal(columnDivider.style.opacity, undefined);
  assert.equal(window.getComputedStyle(columnDivider).opacity, "1");
  assert.equal(dividerHeading.style.height, undefined);
  assert.equal(dividerHeading.style.opacity, undefined);
  assert.equal(leadingRule.style.opacity, undefined);
  assert.equal(leadingRule.style.width, undefined);
  assert.equal(toolbar.hidden, true);
  assert.equal(panel.getAttribute("aria-labelledby"), null);
  assert.equal(editor.inert, false);
  assert.equal(document.documentElement.style.overflow, "auto");
  assert.equal(document.activeElement, trigger);
  assert.equal(lifecycle.filter((event) => event === "dispose").length, 1);
  emit(sidebar, "pointerenter", stationary);
  emit(document, "pointermove", stationary);
  assert.equal(
    visible(),
    hover,
    "The sidebar can reappear beneath a stationary pointer",
  );
  assert.equal(
    timers.size,
    hover ? 2 : 0,
    "Return starts one clock and one motto timer",
  );
  emit(document, "pointermove", { ...stationary, clientX: 41 });
  assert.equal(visible(), false, "Real pointer movement uncovers the menu");

  changeOther("open");
  assert.equal(visible(), false);
  await launch("game-2048");
  assert.equal(
    gameShell.dataset.state,
    "closed",
    "The workspace lock excludes a second app",
  );
  changeOther("closing");
  assert.equal(
    visible(),
    hover,
    "Other full-screen apps prepare the same cover",
  );
  changeOther("closed");
  emit(document, "pointerdown", stationary);
  assert.equal(
    visible(),
    false,
    "Clicking without moving can uncover the menu",
  );
  changeOther("open");
  changeOther("closing");
  changeOther("closed");
  emit(sidebar, "focusin");
  assert.equal(visible(), false, "Keyboard navigation can uncover the menu");

  const abandoned = Promise.withResolvers();
  load = () => abandoned.promise;
  const canceled = launch("game-2048");
  assert.equal(loadingId, "game-2048");
  pressEscape();
  assert.equal(gameShell.dataset.state, "opening");
  exit();
  assert.equal(gameShell.dataset.state, "closed");
  assert.equal(
    loadingId,
    null,
    "Clear the spinner on exit before loading ends",
  );
  abandoned.resolve(game);
  await canceled;
  assert.equal(session.signal, signal, "A canceled load cannot install a game");

  const abandonedFailure = Promise.withResolvers();
  let attempts = 0;
  load = () => {
    attempts++;
    return abandonedFailure.promise;
  };
  const canceledFailure = launch("game-2048");
  exit();
  abandonedFailure.reject(Error("Resource unavailable"));
  await canceledFailure;
  assert.equal(attempts, 1, "A canceled launch cannot retry a failed load");

  if (wide) {
    load = async () => game;
    const interrupted = launch("game-2048");
    await new Promise(setImmediate);
    const painted = {
      opacity: "0.5",
      transform: "translateX(44px) scale(0.94)",
    };
    editor.painted = painted;
    const decoration = animations[0].layer;
    const framePose = { width: "1020px", left: "90px" };
    decoration.painted = framePose;
    panel.painted = { left: "90px" };
    body.painted = { left: "70px" };
    dividerHeading.painted = { height: "68px", opacity: "0.4" };
    animations.length = 0;
    exit();
    const reversing = await finishTracks();
    assert.equal(
      reversing.find(({ layer }) => layer === editor).frames[0].transform,
      painted.transform,
    );
    assert.equal(reversing[0].frames[0].width, framePose.width);
    assert.equal(reversing[0].frames[0].left, framePose.left);
    assert.equal(reversing[0].frames[1].width, "880px");
    assert.equal(reversing[0].frames[1].left, "160px");
    assert.equal(reversing[0].frames[2].width, "880px");
    const reversingDivider = reversing.find(
      ({ layer }) => layer === dividerHeading,
    );
    assert.equal(reversingDivider.frames[0].opacity, "0.4");
    assert.equal(reversingDivider.frames.at(-1).opacity, "1");
    assert.equal(
      reversing.find(({ layer }) => layer === panel).frames[0].left,
      "90px",
    );
    assert.equal(
      reversing.find(({ layer }) => layer === body).frames[0].left,
      "70px",
    );
    await interrupted;
    assert.equal(gameShell.dataset.state, "closed");
    assert.deepEqual(workspace.children, [panel, editor]);
    assert.equal(
      session.signal,
      signal,
      "An interrupted expansion never mounts a game",
    );
  }

  attempts = 0;
  load = async () => {
    if (++attempts === 1) throw Error("Resource temporarily unavailable");
    return game;
  };
  for (const id of ["game-doudizhu", "game-paodekuai"]) {
    const opening = launch(id);
    assert.equal(loadingId, id);
    await finishTracks();
    await finishTracks();
    await opening;
    assert.equal(gameShell.dataset.state, "open");
    assert.equal(session.container, gameContent);
    assert.equal(workspace.classList.contains("is-game-panel"), true);
    assert.equal(document.activeElement, exitButton);
    exit();
    await finishTracks();
    await finishTracks();
    assert.equal(session.signal.aborted, true);
    assert.equal(gameShell.dataset.state, "closed");
    assert.equal(document.activeElement, trigger);
  }
  assert.equal(attempts, 3, "A transient failure retries before opening");
  attempts = 0;
  load = async () => {
    attempts++;
    throw Error("offline");
  };
  const failed = launch("game-2048");
  await finishTracks();
  await finishTracks();
  await failed;
  assert.equal(attempts, 2, "A persistent failure stops after one retry");
  assert.equal(loadingId, null, "Give up the row spinner after a failed retry");
  assert.equal(gameContent.children[0].getAttribute("role"), "alert");
  assert.equal(gameContent.children[0].textContent, "games.failed");
  assert.equal(document.activeElement, exitButton);
  controller.dispose();
  assert.equal(gameShell.hidden, true);
  assert.equal(workspace.classList.contains("is-game-expanded"), false);
  assert.equal(timers.size, 0);

  const musicShell = node(),
    musicToolbar = node(),
    musicMain = node();
  const musicLayers = [musicToolbar, musicMain];
  musicShell.append(musicMain);
  musicShell.closest = () => contentHost;
  musicShell.hidden = true;
  contentHost.append(musicShell);
  const musicStates = [];
  let settingsExitAllowed = false;
  let fadeOuts = 0;
  const music = ui.createWorkspacePageTransition({
    document,
    window,
    workspace,
    panel,
    shell: musicShell,
    toolbar: musicToolbar,
    viewport: musicMain,
    titleId: "musicTitle",
    closeSettings: () => (settingsExitAllowed ? undefined : false),
    returnFocus: () => trigger,
    onFadeOut() {
      fadeOuts++;
    },
    onChange: (state) => musicStates.push(state),
  });
  await music.open();
  assert.deepEqual(musicStates, ["opening", "closed"]);
  assert.equal(musicShell.hidden, true);
  assert.equal(musicToolbar.hidden, true);
  assert.equal(musicToolbar.parentElement, header);
  assert.equal(animations.length, 0);
  assert.equal(footer.inert, false);
  assert.equal(editor.inert, false);

  settingsExitAllowed = true;
  function assertSharedFooter(tracks = []) {
    assert.equal(footer.parentElement, panel);
    assert.equal(footer.hidden, false);
    assert.equal(footer.inert, false);
    assert.equal(window.getComputedStyle(footer).opacity, "1");
    assert.ok(
      tracks
        .filter(({ layer }) => layer === footer)
        .every(({ frames }) =>
          Object.keys(frames[0]).every((key) =>
            ["width", "offset", "easing"].includes(key),
          ),
        ),
      "The shared footer can resize with the workspace without fading",
    );
  }
  const musicOpening = music.open();
  assert.equal(musicShell.hidden, true);
  assertSharedFooter();
  const musicCalendarExit = await finishTracks();
  assertCalendarMotion(musicCalendarExit, true);
  assertSharedFooter(musicCalendarExit);
  assert.equal(musicShell.hidden, false);
  assert.equal(musicToolbar.hidden, false);
  assert.equal(gameShell.hidden, true);
  assert.equal(panel.getAttribute("aria-labelledby"), "musicTitle");
  assert.equal(musicShell.parentElement, contentHost);
  assert.equal(document.activeElement, musicShell);
  if (narrow) assert.equal(scroll.at(-1), "panel");
  assertPageFade(await finishTracks(), true, musicLayers);
  await musicOpening;
  assertSharedFooter();

  const musicClosing = music.close();
  const reopen = music.open();
  assert.equal(musicShell.dataset.state, "closing");
  if (wide) {
    const resizeTimer = [...timers].find(({ delay }) => delay === resizeAt);
    assert.ok(resizeTimer);
    timers.delete(resizeTimer);
    resizeTimer.callback();
    await new Promise(setImmediate);
    assert.equal(musicShell.hidden, false);
    assert.equal(musicShell.style.position, "fixed");
    assert.equal(musicToolbar.style.position, "fixed");
    assert.equal(musicToolbar.inert, true);
    assert.equal(workspace.classList.contains("is-game-panel"), false);
    assertSharedFooter(animations);
  }
  assert.equal(fadeOuts, 0);
  const musicExit = await finishTracks(({ layer }) =>
    musicLayers.includes(layer),
  );
  assertPageFade(musicExit, false, musicLayers);
  assert.equal(fadeOuts, 1, "Prepare the mini player before home finishes");
  const musicReturn = await finishTracks();
  assertCalendarMotion(musicReturn, false);
  assertSharedFooter(musicReturn);
  await musicClosing;
  assert.deepEqual(musicStates.slice(-4), [
    "open",
    "closing",
    "closed",
    "opening",
  ]);
  assertCalendarMotion(await finishTracks(), true);
  assertPageFade(await finishTracks(), true, musicLayers);
  await reopen;
  assert.equal(musicShell.dataset.state, "open");
  assert.equal(musicShell.style.position, undefined);
  assert.equal(
    musicShell.children[0],
    musicMain,
    "Keep the live music views mounted",
  );

  music.reset();
  const interruptedMusic = music.open();
  await new Promise(setImmediate);
  if (wide) footer.painted.width = "1055px";
  animations.length = 0;
  const interruptedReturn = music.close();
  const reversingFooter = await finishTracks(({ layer }) => layer === footer);
  if (wide) {
    assert.equal(reversingFooter[0].frames[0].width, "1055px");
  }
  assertSharedFooter(reversingFooter);
  await finishTracks();
  await Promise.all([interruptedMusic, interruptedReturn]);
  assert.equal(footer.style.width, undefined);

  music.dispose();
  assert.equal(musicShell.hidden, true);
  assert.equal(header.children.includes(musicToolbar), false);
  assertSharedFooter();
  assert.equal(document.documentElement.style.overflow, "auto");
  assert.equal(timers.size, 0);

  const readerShell = node(),
    readerToolbar = node(),
    readerMain = node();
  readerShell.hidden = true;
  readerShell.closest = () => contentHost;
  readerShell.append(readerMain);
  contentHost.append(readerShell);

  const escapeReady = Promise.withResolvers();
  let escapeClose;
  const reader = ui.createWorkspacePageTransition({
    document,
    window,
    workspace,
    panel,
    shell: readerShell,
    toolbar: readerToolbar,
    viewport: readerMain,
    titleId: "readerTitle",
    closeSettings: () => (settingsExitAllowed ? undefined : false),
    returnFocus: () => trigger,
    onEscape() {
      escapeClose = escapeReady.promise.then(() => reader.close());
    },
    onChange() {},
  });
  let mountedBook;
  const openReader = (book) =>
    reader.open(() => () => {
      assert.equal(readerShell.hidden, false);
      assert.equal(readerToolbar.hidden, false);
      assert.equal(readerToolbar.parentElement, header);
      assert.equal(workspace.classList.contains("is-game-panel"), true);
      mountedBook = book;
    });

  settingsExitAllowed = false;
  await openReader("Canceled");
  assert.equal(mountedBook, undefined);
  assert.equal(readerShell.hidden, true);
  settingsExitAllowed = true;
  const emptyReader = openReader(null);
  assert.equal(readerShell.hidden, true);
  await finishTracks();
  await finishTracks();
  await emptyReader;
  assert.equal(mountedBook, null);
  assertSharedFooter();

  const escape = { key: "Escape", preventDefault() {} };
  emit(panel, "keydown", { ...escape, target: { closest: () => ({}) } });
  emit(panel, "keydown", { ...escape, defaultPrevented: true });
  assert.equal(escapeClose, undefined);
  emit(panel, "keydown", escape);
  assert.ok(escapeClose);
  assert.equal(readerShell.dataset.state, "open");
  escapeReady.resolve();
  await new Promise(setImmediate);
  assert.equal(readerShell.dataset.state, "closing");
  const reopening = openReader("Current book");
  await finishTracks();
  await finishTracks();
  await escapeClose;
  await finishTracks();
  await finishTracks();
  await reopening;
  assert.equal(readerShell.dataset.state, "open");
  assert.equal(mountedBook, "Current book");
  assertSharedFooter();
  reader.dispose();
}

verify()
  .then(() => verify({ reducedMotion: true, background: true }))
  .then(() => verify({ hover: false, narrow: true }))
  .then(() => verify({ hover: false, reducedMotion: true, narrow: true }))
  .then(() => {
    console.log(
      "Game and media workspace transitions: staged geometry, shared timing, interruption, fixed-size exit and game idle cover passed.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
