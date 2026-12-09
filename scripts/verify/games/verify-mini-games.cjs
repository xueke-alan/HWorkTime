"use strict";
/** Execute the real registry, controller, pet UI and archive with a small native
 * DOM/timer double. No browser, network, screenshots or production test hooks.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createCanvas } = require("@napi-rs/canvas");
const root = path.resolve(__dirname, "../../..");
const site = process.argv.includes("--published")
  ? path.join(root, "_site")
  : root;
const flush = () => new Promise(setImmediate);

function verifyPetMenuActions() {
  const ts = require("typescript");
  const react = require("react");
  const compile = (file) =>
    ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
  const icons = {};
  vm.runInNewContext(compile("src/tabler-icons.tsx"), {
    exports: icons,
    require,
  });
  const entries = [
    {
      id: "game-pocket-pet",
      nameKey: "pet",
      descriptionKey: "pet.info",
      icon: "game-pocket-pet",
    },
    {
      id: "game-test",
      nameKey: "other",
      descriptionKey: "other.info",
      icon: "game-test",
    },
  ];
  let frame;
  const api = {};
  const imports = {
    "antd/es/button": { default: "button" },
    "antd/es/input": { default: "input" },
    react: {
      ...react,
      useLayoutEffect() {},
      useRef: () => ({ current: null }),
      useState: (value) => [value, () => {}],
    },
    "../mount-view": {
      mountView: () => ({
        render: (value) => {
          frame = value;
        },
        dispose() {},
      }),
    },
    "../ApplicationTheme": { useLanguage() {} },
    "../tabler-icons": icons,
    "../workspace/WorkspaceReturnButton": {},
    "./menu-scroll": {},
    "./menu-search": { searchGames: (value) => value },
    "../useDevelopmentEnabled": { default: () => false },
    "./RiveTrophy": {},
  };
  vm.runInNewContext(compile("src/games/menu.tsx"), {
    exports: api,
    require: (name) => imports[name] ?? require(name),
    WorkTimeApp: {
      games: { list: () => entries },
      i18n: { t: (key) => key, number: String },
    },
  });
  function find(node, className) {
    if (!node || typeof node !== "object") return null;
    if (node.props?.className?.split(" ").includes(className)) return node;
    for (const child of [].concat(node.props?.children ?? [])) {
      if (Array.isArray(child)) {
        for (const nested of child) {
          const match = find(nested, className);
          if (match) return match;
        }
      } else {
        const match = find(child, className);
        if (match) return match;
      }
    }
    return null;
  }
  const options = {
    selectedId: "game-pocket-pet",
    onSelect() {},
    onLaunch() {},
  };
  api.renderGameMenu({}, options);
  const tree = frame.type(frame.props);
  const row = find(tree, "game-menu-actions");
  const actions = react.Children.toArray(row.props.children);
  assert.equal(actions.length, 1, "Pocket pet has only a play action");
  assert.ok(actions[0].props.className.includes("game-menu-play"));
  assert.equal(find(tree, "game-menu-pin"), null);
  const menuStyle = require("postcss").parse(
    fs.readFileSync(path.join(site, "assets/css/game-menu.css"), "utf8"),
  );
  const rowStyle = menuStyle.nodes.find(
    (rule) => rule.selector === ".game-menu-actions",
  );
  assert.ok(
    rowStyle?.nodes.some(
      ({ prop, value }) => prop === "align-items" && value === "stretch",
    ),
  );
  const buttonStyle = menuStyle.nodes.find(
    (rule) =>
      rule.selector ===
      "body .game-menu-actions > button.ui-button.game-menu-play",
  );
  for (const [property, expected] of [
    ["height", "auto"],
    ["min-height", "30px"],
    ["max-height", "none"],
  ]) {
    assert.ok(
      buttonStyle?.nodes.some(
        ({ prop, value, important }) =>
          prop === property && value === expected && important,
      ),
      `Play button ${property} overrides sidebar sizing`,
    );
  }
}

function environment({
  corrupt = false,
  unavailable = false,
  settingsMotion = false,
  development = true,
} = {}) {
  let now = 1000000,
    launch,
    instanceCount = 0,
    workspaceLaunches = 0,
    menuDisposed = 0;
  let activeTab = "games";
  const timers = new Map(),
    observers = new Set(),
    values = new Map(),
    loaded = new Set(),
    loads = [],
    errors = [];
  const pending = new Map();
  let writesFail = false,
    readFails = unavailable,
    failSource = false;
  const storage = {
    getItem(key) {
      if (readFails) throw Error("Storage blocked");
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      if (writesFail) throw Error("Quota exceeded");
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
  if (corrupt) values.set("worktime.games.pocket-pet.v1", "broken save");
  class Observer {
    targets = new Map();
    queued = false;
    constructor(callback) {
      this.callback = callback;
      observers.add(this);
    }
    observe(target, options) {
      this.targets.set(target, options);
    }
    disconnect() {
      this.targets.clear();
      observers.delete(this);
    }
  }
  function mutate(target, attr) {
    for (const observer of observers) {
      const options = observer.targets.get(target);
      if (
        !options ||
        (options.attributeFilter && !options.attributeFilter.includes(attr)) ||
        observer.queued
      )
        continue;
      observer.queued = true;
      queueMicrotask(() => {
        observer.queued = false;
        if (observers.has(observer)) observer.callback();
      });
    }
  }
  class Node extends EventTarget {
    children = [];
    parentElement = null;
    attrs = new Map();
    dataset = {};
    style = {};
    textContent = "";
    classes = new Set();
    _hidden = false;
    _inert = false;
    clientWidth = 320;
    clientHeight = 210;
    value = "";
    constructor(tag = "div") {
      super();
      this.tagName = tag.toUpperCase();
      this.classList = {
        add: (...names) => {
          for (const name of names) this.classes.add(name);
          mutate(this, "class");
        },
        remove: (...names) => {
          for (const name of names) this.classes.delete(name);
          mutate(this, "class");
        },
        contains: (name) => this.classes.has(name),
        toggle: (name, present = !this.classes.has(name)) => {
          if (present) this.classes.add(name);
          else this.classes.delete(name);
          mutate(this, "class");
          return present;
        },
      };
    }
    set className(value) {
      this.classes = new Set(value.split(/\s+/).filter(Boolean));
      mutate(this, "class");
    }
    get className() {
      return [...this.classes].join(" ");
    }
    set hidden(value) {
      if (this._hidden !== value) {
        this._hidden = value;
        mutate(this, "hidden");
      }
    }
    get hidden() {
      return this._hidden;
    }
    set inert(value) {
      if (this._inert !== value) {
        this._inert = value;
        mutate(this, "inert");
      }
    }
    get inert() {
      return this._inert;
    }
    append(...nodes) {
      for (const node of nodes) {
        node.remove();
        node.parentElement = this;
        this.children.push(node);
      }
    }
    replaceChildren(...nodes) {
      for (const node of this.children) node.parentElement = null;
      this.children = [];
      this.append(...nodes);
    }
    remove() {
      if (this.parentElement)
        this.parentElement.children = this.parentElement.children.filter(
          (n) => n !== this,
        );
      this.parentElement = null;
    }
    setAttribute(key, value) {
      const changed = this.attrs.get(key) !== String(value);
      this.attrs.set(key, String(value));
      if (key === "id") this.id = value;
      if (changed) mutate(this, key);
    }
    getAttribute(key) {
      return this.attrs.get(key) ?? null;
    }
    hasAttribute(key) {
      return this.attrs.has(key);
    }
    contains(node) {
      for (; node; node = node.parentElement) if (node === this) return true;
      return false;
    }
    removeAttribute(key) {
      this.attrs.delete(key);
    }
    focus() {
      document.activeElement = this;
    }
    click() {
      if (!this.disabled) this.dispatchEvent(new Event("click"));
    }
    matches(selector) {
      if (selector === ":hover" || selector === ":focus-visible") return false;
      if (selector.startsWith(".")) return this.classes.has(selector.slice(1));
      if (selector.startsWith("#")) return this.id === selector.slice(1);
      const data = /^\[data-([a-z-]+)="([^"]+)"\]$/.exec(selector);
      if (data)
        return (
          this.dataset[
            data[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase())
          ] === data[2]
        );
      return this.tagName.toLowerCase() === selector;
    }
    closest(selector) {
      for (let node = this; node; node = node.parentElement)
        if (selector.split(",").some((s) => node.matches(s.trim())))
          return node;
      return null;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null;
    }
    querySelectorAll(selector) {
      return this.children.flatMap((node) => [
        ...(selector.split(",").some((s) => node.matches(s.trim()))
          ? [node]
          : []),
        ...node.querySelectorAll(selector),
      ]);
    }
    getBoundingClientRect() {
      return {
        left: 0,
        top: 0,
        right: 320,
        bottom: 210,
        width: 320,
        height: 210,
      };
    }
    getClientRects() {
      return this.hidden ? [] : [this.getBoundingClientRect()];
    }
    getContext() {
      this.canvas ||= createCanvas(192, 192);
      return this.canvas.getContext("2d");
    }
  }
  const document = new Node("document");
  document.hidden = false;
  document.activeElement = null;
  document.createElement = (tag) => new Node(tag);
  document.createElementNS = (_ns, tag) => new Node(tag);
  const workspace = new Node();
  workspace.className = "workspace";
  const editor = new Node();
  editor.className = "panel editor";
  editor.ownerDocument = document;
  const sidebarContent = new Node();
  sidebarContent.id = "sidebarContent";
  const footer = new Node();
  footer.id = "sidebarFunctions";
  const area = new Node();
  area.className = "date-info-area";
  const sidebar = new Node("section");
  sidebar.id = "gamesPanel";
  const work = new Node();
  work.className = "work-main";
  const viewport = new Node();
  viewport.id = "gameShell";
  const content = new Node();
  content.className = "game-content";
  const toolbar = new Node();
  toolbar.id = "gameToolbar";
  const exit = new Node("button");
  exit.id = "gameExitButton";
  const trigger = new Node("button");
  trigger.id = "date-tab-games";
  document.append(workspace);
  workspace.append(work, editor);
  editor.append(sidebarContent, footer);
  footer.append(area, trigger);
  area.append(sidebar);
  work.append(viewport, toolbar);
  viewport.append(content);
  toolbar.append(exit);
  workspace.querySelector = (selector) =>
    selector === ":scope > .work-main"
      ? work
      : Node.prototype.querySelector.call(workspace, selector);
  document.getElementById = (id) => document.querySelector("#" + id);
  const schedule = (callback, delay) => {
    const id = {};
    timers.set(id, { callback, delay });
    return id;
  };
  const window = new EventTarget();
  document.defaultView = window;
  Object.assign(window, {
    localStorage: storage,
    navigator: {},
    AbortController,
    MutationObserver: Observer,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout: schedule,
    setInterval: schedule,
    clearTimeout: (id) => timers.delete(id),
    clearInterval: (id) => timers.delete(id),
    queueMicrotask,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({
      paddingLeft: "0",
      paddingRight: "0",
      paddingTop: "0",
      paddingBottom: "0",
    }),
  });
  const ui = {
    native: { createElement: document.createElement },
    animationCompat: { listen: () => () => {} },
    numbers: { set() {}, settle() {} },
    dateInfo: {
      selectTab() {},
      isActive: (id) => activeTab === id,
    },
    createEventScope() {
      const cleanup = [];
      return {
        listen(target, type, callback, options) {
          target.addEventListener(type, callback, options);
          cleanup.push(() =>
            target.removeEventListener(type, callback, options),
          );
        },
        dispose() {
          cleanup.forEach((f) => f());
        },
      };
    },
    mountGameToolbar: () => ({ show() {}, dispose() {} }),
    renderGameMenu(host, options) {
      launch = options.onLaunch;
      host.replaceChildren(
        ...["game-pocket-pet", "game-test", "game-zoo-ranch"].map((id) => {
          const node = new Node("button");
          node.dataset.game = id;
          return node;
        }),
      );
      return {
        setLoading() {},
        refresh() {},
        dispose() {
          menuDisposed++;
        },
      };
    },
    createWorkspacePageTransition(options) {
      return {
        async open(prepare) {
          workspaceLaunches++;
          options.onChange("opening");
          const commit = await prepare();
          commit();
          options.onChange("open");
        },
        reset() {
          options.onChange("closed");
        },
        dispose() {},
      };
    },
    loadFeature: async (name) => {
      loads.push(name);
    },
  };
  const app = {
    isDevelopmentEnabled: () => development,
    ui,
    data: {
      locales: Object.fromEntries(
        ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].map((id) => [id, {}]),
      ),
    },
    services: {},
  };
  app.i18n = {
    locale: "zh-CN",
    t: (key) => app.data.locales[app.i18n.locale]?.[key] ?? key,
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    window,
    document,
    Event,
    CustomEvent,
    AbortController,
    console: { error: (...args) => errors.push(args), info() {} },
    Date: class extends Date {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
      static now() {
        return now;
      }
    },
    setInterval: schedule,
    clearInterval: (id) => timers.delete(id),
    setTimeout: schedule,
    clearTimeout: (id) => timers.delete(id),
  });
  const evaluate = (file) =>
    vm.runInContext(fs.readFileSync(path.join(site, file), "utf8"), context, {
      filename: file,
    });
  app.services.assets = {
    async scripts(files) {
      for (const file of files) await this.script(file);
    },
    async style(file) {
      loads.push(file);
    },
    async script(file) {
      if (loaded.has(file)) return;
      if (pending.has(file)) await pending.get(file).promise;
      if (loaded.has(file)) return;
      if (file === failSource) {
        failSource = undefined;
        throw Error("Asset missing");
      }
      evaluate(file);
      loaded.add(file);
    },
  };
  for (const file of [
    "assets/js/games/registry.js",
    "assets/js/games/catalog.js",
    "assets/js/locales/pocket-pet.js",
    "assets/js/services/game-archive.js",
    "assets/js/services/pocket-pet-status.js",
  ])
    evaluate(file);
  evaluate("assets/js/ui/sidebar-apps.js");
  ui.sidebarApps = ui.createSidebarApps({
    editor,
    area,
    current: () => activeTab,
    slots: { "game-zoo-ranch": { panel: "zooRanchPanel", tab: "games" } },
    show(id, _sidebar, _instant, direct) {
      if (!direct.valid()) return false;
      selectView(id);
      direct.mount();
      return true;
    },
    hide(_id, options, direct) {
      selectView(direct.tab);
      if (options.focus) direct.focusReturn();
      return true;
    },
  });
  app.games.register({
    id: "game-test",
    nameKey: "test",
    descriptionKey: "test.description",
    create() {
      instanceCount++;
      return {
        dispose() {
          instanceCount--;
        },
        resume() {},
        pause() {},
      };
    },
  });
  evaluate(
    process.argv.includes("--published")
      ? "assets/js/ui/games-panel-runtime.min.js"
      : "assets/js/controllers/games.js",
  );
  const controller = ui.createGamesController({
    document,
    window,
    closeSettings: async ({ ready, valid }) => {
      if (settingsMotion && editor.classList.contains("is-settings-open")) {
        editor.inert = true;
        await flush();
      }
      await ready();
      if (!valid()) return false;
      editor.classList.remove("is-settings-open");
      editor.inert = false;
      return true;
    },
  });
  function selectView(id) {
    ui.sidebarApps.leaveFor(id);
    activeTab = id;
    sidebar.hidden = id !== "games";
    ui.sidebarApps.render();
  }
  return {
    app,
    controller,
    document,
    window,
    sidebar,
    editor,
    workspace,
    timers,
    values,
    loads,
    errors,
    storage,
    launch: (id = "game-pocket-pet") => launch(id),
    setDevelopment(value) {
      development = value;
      window.dispatchEvent(new Event("hashchange"));
    },
    selectView,
    get activeTab() {
      return activeTab;
    },
    get workspaceLaunches() {
      return workspaceLaunches;
    },
    get instanceCount() {
      return instanceCount;
    },
    get menuDisposed() {
      return menuDisposed;
    },
    get now() {
      return now;
    },
    el: (selector) => sidebar.querySelector(selector),
    failWrites(value) {
      writesFail = value;
    },
    allowReads() {
      readFails = false;
    },
    failLoad(id = "pocket-pet") {
      failSource = `assets/js/games/${id}.js`;
    },
    deferSource(id = "pocket-pet") {
      const deferred = Promise.withResolvers();
      pending.set(`assets/js/games/${id}.js`, deferred);
      return deferred;
    },
  };
}

async function run() {
  const ranch = environment({ development: false });
  const ranchId = "game-zoo-ranch";
  let ranchOpened = 0;
  let ranchDisposed = 0;
  let returnToGames;
  const ranchApp = ranch.app.ui.sidebarApps.forApp(ranchId);
  const sidebarApps = ranch.app.ui.sidebarApps;
  ranch.app.ui.mountZooRanch = (container, onReturn) => {
    ranchOpened++;
    assert.equal(container, ranchApp.panel);
    returnToGames = onReturn;
    return {
      focusTarget: () => container,
      dispose() {
        ranchDisposed++;
      },
    };
  };
  await flush();
  assert(ranch.app.games.list().some(({ id }) => id === ranchId));
  assert.equal(ranch.app.games.get(ranchId).presentation, "sidebar");
  ranch.failLoad("zoo-ranch");
  await ranch.launch(ranchId);
  assert.equal(ranch.activeTab, "games");
  assert.equal(ranchApp.panel.hidden, true);
  assert.equal(ranchOpened, 0);
  const retry = ranch.el(".game-sidebar-failure").querySelector("button");
  retry.click();
  await flush();
  assert.equal(ranchOpened, 1);
  assert.equal(ranch.workspaceLaunches, 0);
  assert.equal(ranch.el(".game-mini-host").hidden, true);
  assert.equal(ranchApp.panel.hidden, false);
  assert.equal(ranch.sidebar.hidden, true);
  assert.equal(ranchApp.panel.parentElement.id, "sidebarContent");
  assert.equal(ranch.document.activeElement, ranchApp.panel);
  assert(ranch.loads.includes("zoo-ranch"));
  assert(!ranch.loads.includes("game-session"));
  for (const hashEnabled of [true, false]) {
    ranch.setDevelopment(hashEnabled);
    assert.equal(ranchApp.panel.hidden, false);
    assert.equal(ranchDisposed, 0);
  }
  await returnToGames();
  await flush();
  assert.equal(ranch.activeTab, "games");
  assert.equal(ranch.document.activeElement.dataset.game, ranchId);
  assert.equal(ranchDisposed, 1);
  await ranch.controller.open(ranchId, () => true);
  assert.equal(ranchOpened, 2);
  assert.equal(ranchApp.panel.hidden, false);
  ranch.editor.classList.add("agenda-sidebar", "agenda-auxiliary-open");
  sidebarApps.syncLayout();
  assert.equal(ranchApp.panel.parentElement.className, "date-info-area");
  assert.equal(ranchApp.available("sidebar"), true);
  ranch.editor.classList.remove("agenda-sidebar", "agenda-auxiliary-open");
  sidebarApps.syncLayout();
  assert.equal(sidebarApps.collapseForSettings(), true);
  await flush();
  assert.equal(ranchApp.panel.hidden, true);
  assert.equal(ranch.activeTab, "games");
  assert.equal(ranchDisposed, 2);
  await ranch.controller.open(ranchId, () => true);
  const select = sidebarApps.selectTab("weather", ranch.selectView);
  await sidebarApps.selectTab("tools", ranch.selectView);
  await select;
  assert.equal(ranch.activeTab, "tools");
  assert.equal(ranchApp.panel.hidden, true);
  ranch.controller.dispose();
  assert.equal(ranchDisposed, 3);

  const delayedRanch = environment({ development: false });
  const ranchSource = delayedRanch.deferSource("zoo-ranch");
  await flush();
  const loadingRanch = delayedRanch.launch(ranchId);
  await flush();
  delayedRanch.selectView("weather");
  await flush();
  delayedRanch.selectView("games");
  ranchSource.resolve();
  await loadingRanch;
  assert.equal(delayedRanch.activeTab, "games");
  assert.equal(delayedRanch.errors.length, 0);
  delayedRanch.controller.dispose();
  verifyPetMenuActions();
  const id = "game-pocket-pet";
  const dev = environment();
  await flush();
  const pending = dev.deferSource();
  const opening = dev.launch();
  await flush();
  dev.setDevelopment(false);
  pending.resolve();
  await opening;
  await flush();
  assert.ifError(dev.errors[0]?.[1]);
  assert.ok(dev.el("iframe"));
  dev.controller.dispose();

  const f = environment({ development: false });
  await flush();
  assert.ok(f.app.games.get(id));
  assert.ok(f.app.games.list().some((entry) => entry.id === id));
  assert.ok(f.app.games.resources().some((entry) => entry.id === id));
  await f.app.games.prepareArchive(["game-tamaweb"]);
  assert.ok(f.app.games.pocketPetRules);
  await f.launch();
  await flush();
  assert.equal(f.activeTab, "games");
  assert.equal(f.workspaceLaunches, 0);
  assert.equal(f.el(".game-mini-toolbar").hidden, true);
  const frame = f.el("iframe");
  assert.ok(frame && f.document.activeElement === frame);
  const shell = f.el(".pocket-pet-case");
  assert.ok(shell && frame.parentElement === shell);
  assert.equal(frame.pocketGame, undefined);
  for (const [target, canceled] of [
    [f.el(".game-mini-content"), true],
    [f.el(".game-menu-host"), false],
  ]) {
    const event = new Event("contextmenu", { cancelable: true });
    Object.assign(event, { button: 2, pointerType: "mouse" });
    target.dispatchEvent(event);
    assert.equal(event.defaultPrevented, canceled);
  }
  const pet = {
    name: "小安",
    sprite: "resources/img/character/chara_01.png",
    stats: { current_hunger: 56 },
  };
  const progress = { pet, last_time: 1000, mods: [] };
  const host = frame.pocketHost;
  assert.deepEqual(Object.keys(await host.read()), []);
  let saves = 0;
  frame.pocketGame = {
    save() {
      saves++;
      host.write(progress);
    },
  };
  for (const flag of [
    "is-settings-open",
    "is-page-settings-open",
    "is-overtime-application-open",
  ]) {
    f.editor.classList.add(flag);
    await flush();
    assert.equal(f.el("iframe"), frame, `${flag} must keep the live game`);
    f.editor.classList.remove(flag);
    await flush();
    assert.equal(f.el("iframe"), frame);
  }
  f.sidebar.parentElement.inert = true;
  await flush();
  assert.equal(f.el("iframe"), frame, "Input locks must keep the live game");
  f.sidebar.parentElement.inert = false;
  await flush();
  assert.equal(f.el("iframe"), frame);
  assert.equal(saves, 0);

  f.selectView("weather");
  await flush();
  assert.equal(f.el("iframe"), frame);
  assert.equal(host.isPaused(), true);
  assert.equal(saves, 1);
  f.selectView("games");
  await flush();
  assert.equal(f.el("iframe"), frame);
  assert.equal(host.isPaused(), false);

  f.editor.classList.add("agenda-sidebar", "agenda-auxiliary-open");
  await flush();
  assert.equal(host.isPaused(), false);
  f.editor.classList.add("agenda-auxiliary-closing");
  await flush();
  assert.equal(host.isPaused(), true);
  assert.equal(f.el("iframe"), frame);
  assert.equal(f.el(".pocket-pet-case"), shell);
  assert.equal(saves, 2);
  f.editor.classList.remove(
    "agenda-auxiliary-open",
    "agenda-auxiliary-closing",
  );
  await flush();
  assert.equal(f.el("iframe"), frame);
  assert.equal(saves, 2);
  f.editor.classList.add("agenda-auxiliary-open");
  await flush();
  assert.equal(host.isPaused(), false);
  assert.equal(f.el("iframe"), frame);
  assert.deepEqual(JSON.parse(JSON.stringify(await host.read())), progress);
  f.editor.classList.remove("agenda-sidebar", "agenda-auxiliary-open");
  await flush();
  const beforeLanguageChange = f.el("iframe");
  beforeLanguageChange.focus();
  f.app.i18n.locale = "ja";
  f.document.dispatchEvent(new Event("worktime:languagechange"));
  const localized = f.el("iframe");
  assert.notEqual(localized, beforeLanguageChange);
  assert.equal(localized.pocketHost.language, "ja");
  assert.equal(f.document.activeElement, localized);
  assert.deepEqual(
    JSON.parse(JSON.stringify(await localized.pocketHost.read())),
    progress,
  );
  const currentHost = localized.pocketHost;
  f.failWrites(true);
  assert.throws(
    () => currentHost.write({ ...progress, last_time: 2000 }),
    /Quota/,
  );
  f.failWrites(false);
  assert.equal((await currentHost.read()).last_time, 1000);
  const archive = f.app.services.gameArchive;
  const snapshot = archive.snapshot();
  assert.deepEqual(
    JSON.parse(JSON.stringify(snapshot.games["game-tamaweb"].data)),
    progress,
  );
  const old = {
    version: 2,
    name: "小芽",
    sleeping: false,
    ageMs: 100,
    lastAt: 1000,
    stats: { hunger: 80, happiness: 70, energy: 90, cleanliness: 95 },
  };
  await archive.replace(
    { ...snapshot, games: { [id]: old, "game-jump": 12 } },
    async () => ({ persisted: true }),
  );
  await flush();
  assert.equal(archive.snapshot().games["game-tamaweb"].data.pet.name, "小安");
  assert.equal(archive.snapshot().games[id].version, 2);
  assert.equal(archive.snapshot().games["game-jump"], 12);
  const staleFrame = f.el("iframe");
  const staleBridge = staleFrame.pocketHost;
  await staleBridge.read();
  const key = "worktime.games.tamaweb.v1";
  const current = JSON.parse(f.values.get(key));
  current.data.last_time = 5000;
  f.values.set(key, JSON.stringify(current));
  assert.throws(() => staleBridge.write(progress), /別のウィンドウ/);
  assert.equal(JSON.parse(f.values.get(key)).data.last_time, 5000);
  f.controller.dispose();

  const portable = environment();
  await portable.app.games.prepareArchive(["game-tamaweb"]);
  let disk = JSON.stringify({ format: "tamaweb-1.15.3", data: progress });
  let released = 0;
  portable.app.games.pocketPetMedia.openSave = async () => ({
    readSave: async () => disk,
    async writeSave(previous, next) {
      assert.equal(previous, disk);
      disk = next;
    },
  });
  portable.app.games.pocketPetMedia.open = async (details) => {
    details.urlCreateMs = 7;
    return {
      release() {
        released++;
      },
    };
  };
  await portable.launch();
  await flush();
  const importedFrame = portable.el("iframe");
  const bridge = importedFrame.pocketHost;
  bridge.startup.frameReady();
  const mediaRead = bridge.startup.phase("media");
  await bridge.prefetchSave();
  assert.equal(
    portable.values.has(key),
    false,
    "prefetch does not apply the portable save",
  );
  await bridge.openMedia();
  mediaRead();
  assert.equal((await bridge.read()).pet.name, "小安");
  bridge.startup.milestone("firstFrameMs");
  bridge.startup.milestone("loadingHiddenMs");
  const timing = portable.app.games.pocketPetStartupTiming;
  assert.equal(timing.firstInPage, true);
  assert(timing.loadingHiddenMs >= timing.firstFrameMs);
  assert(timing.stages.media.durationMs >= 0);
  assert.equal(timing.mediaDetails.urlCreateMs, 7);
  assert.equal(JSON.parse(portable.values.get(key)).data.last_time, 1000);
  importedFrame.pocketGame = {
    save: () => bridge.write({ ...progress, last_time: 6000 }),
  };
  portable.editor.classList.add("agenda-sidebar");
  await flush();
  assert.equal(JSON.parse(disk).data.last_time, 6000);
  assert.equal(released, 0);
  assert.equal(portable.el("iframe"), importedFrame);
  portable.editor.classList.add("agenda-auxiliary-open");
  await flush();
  assert.equal(portable.el("iframe"), importedFrame);
  portable.document.hidden = true;
  portable.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(bridge.isPaused(), true);
  assert.equal(portable.el("iframe"), importedFrame);
  portable.window.dispatchEvent(new Event("pagehide"));
  await flush();
  assert.equal(released, 1);
  assert.equal(portable.el("iframe"), null);
  portable.values.delete(key);
  portable.document.hidden = false;
  portable.window.dispatchEvent(new Event("pageshow"));
  await flush();
  const restoredBridge = portable.el("iframe").pocketHost;
  await restoredBridge.openMedia();
  assert.equal((await restoredBridge.read()).last_time, 6000);
  portable.controller.dispose();

  const footerLaunch = environment({ development: false });
  await footerLaunch.controller.open(id, () => false);
  assert.equal(footerLaunch.el("iframe"), null);
  await footerLaunch.controller.open(id, () => true);
  const footerFrame = footerLaunch.el("iframe");
  assert.ok(footerFrame);
  await footerLaunch.controller.open(id, () => true);
  assert.equal(footerLaunch.el("iframe"), footerFrame);
  assert.equal(footerLaunch.document.activeElement, footerFrame);
  await footerLaunch.launch("game-test");
  await flush();
  assert.equal(footerLaunch.workspaceLaunches, 1);
  assert.equal(footerLaunch.el("iframe"), null);
  assert.equal(footerFrame.pocketHost, null);
  footerLaunch.controller.dispose();

  const quick = environment({ development: false });
  await quick.controller.open(id, () => true);
  await flush();
  const quickFrame = quick.el("iframe");
  assert.ok(quickFrame);
  const reselectGames = () =>
    quick.sidebar.dispatchEvent(
      new Event("worktime:games-tab-reselect", { cancelable: true }),
    );
  assert.equal(reselectGames(), true, "The iframe is still loading");
  const lifecycle = [];
  let cancelLeave;
  quickFrame.pocketGame = {
    pause: () => lifecycle.push("pause"),
    save: () => lifecycle.push("save"),
    resume: () => lifecycle.push("resume"),
    requestLeave(restoreFocus) {
      cancelLeave = restoreFocus;
      return true;
    },
  };
  assert.equal(reselectGames(), false, "The open game handles the reselect");
  cancelLeave();
  assert.equal(quick.document.activeElement.id, "date-tab-games");
  assert.equal(quick.el("iframe"), quickFrame);
  assert.deepEqual(lifecycle, []);
  quick.selectView("weather");
  await flush();
  assert.equal(quick.sidebar.hidden, true);
  assert.equal(quick.el("iframe"), quickFrame);
  assert.equal(quickFrame.pocketHost.isPaused(), true);
  assert.deepEqual(lifecycle, ["pause", "save"]);
  assert.equal(reselectGames(), true, "The hidden game ignores reselects");
  quick.selectView("games");
  await flush();
  await flush();
  assert.equal(quick.el("iframe"), quickFrame);
  assert.equal(quickFrame.pocketHost.isPaused(), false);
  assert.deepEqual(lifecycle, ["pause", "save", "resume"]);
  quick.editor.classList.add("agenda-sidebar", "agenda-auxiliary-open");
  await flush();
  quick.editor.classList.remove("agenda-auxiliary-open");
  await flush();
  assert.equal(quick.el("iframe"), quickFrame);
  assert.equal(quickFrame.pocketHost.isPaused(), true);
  quick.editor.classList.add("agenda-auxiliary-open");
  await flush();
  assert.equal(quick.el("iframe"), quickFrame);
  assert.deepEqual(lifecycle, [
    "pause",
    "save",
    "resume",
    "pause",
    "save",
    "resume",
  ]);
  quickFrame.pocketHost.exit();
  await flush();
  assert.equal(quick.activeTab, "games");
  assert.equal(quick.el("iframe"), null);
  assert.equal(quickFrame.pocketHost, null);
  assert.equal(lifecycle.at(-1), "save");
  assert.equal(reselectGames(), true, "The game list has no exit confirmation");
  quick.controller.dispose();
  const interrupted = environment();
  const source = interrupted.deferSource();
  let valid = true;
  const launchPending = interrupted.controller.open(id, () => valid);
  await flush();
  valid = false;
  source.resolve();
  await launchPending;
  assert.equal(interrupted.el("iframe"), null);
  await interrupted.controller.open(id, () => true);
  assert.ok(interrupted.el("iframe"), "A canceled launch can be retried");
  interrupted.controller.dispose();
  console.log(
    "Pocket pet standard mode visibility, focus, pause, archive, footer launch and return passed.",
  );
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
