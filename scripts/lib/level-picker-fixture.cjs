"use strict";
const { fixture } = require("./sidebar-motion-test-helpers.cjs");
const { setMaxListeners } = require("node:events");
const { pickerModules } = require("./level-picker-modules.cjs");
const { validate } = pickerModules()("model");
const noop = () => {};
/** In-memory DOM and clock for game adapter tests. Never launches a browser. */
function gameFixture() {
  const f = fixture(),
    { Node, document, context, app } = f;
  Object.defineProperties(Node.prototype, {
    id: {
      get() {
        return this.getAttribute("id") || "";
      },
      set(value) {
        this.setAttribute("id", value);
      },
      configurable: true,
    },
    textContent: {
      get() {
        return this._text ?? this.children.map((n) => n.textContent).join("");
      },
      set(value) {
        this._text = String(value ?? "");
        this.children = [];
      },
      configurable: true,
    },
    innerHTML: {
      get() {
        return this._html || "";
      },
      set(value) {
        this._html = value;
        this._text = undefined;
        this.children = [];
        const stack = [this];
        for (const token of String(value).matchAll(
          /<\/?([\w-]+)([^>]*)>|([^<]+)/g,
        )) {
          if (token[3]) {
            const n = new Node("#text");
            n._text = token[3];
            stack.at(-1).append(n);
          } else if (token[0].startsWith("</")) {
            if (stack.length > 1) stack.pop();
          } else {
            const n = new Node(token[1]);
            for (const [, key, val] of token[2].matchAll(/([\w-]+)="([^"]*)"/g))
              n.setAttribute(key, val);
            stack.at(-1).append(n);
            if (
              !token[0].endsWith("/>") &&
              !["input", "img", "br"].includes(token[1])
            )
              stack.push(n);
          }
        }
      },
      configurable: true,
    },
    childNodes: {
      get() {
        return this.children;
      },
    },
    firstChild: {
      get() {
        return this.children[0];
      },
    },
    options: {
      get() {
        return this.children;
      },
    },
    parentNode: {
      get() {
        return this.parentElement;
      },
    },
    offsetHeight: {
      get() {
        return this.rect.height;
      },
    },
    offsetLeft: {
      get() {
        return 0;
      },
    },
    offsetTop: {
      get() {
        return 0;
      },
    },
  });
  Node.prototype.prepend = function (...nodes) {
    nodes.forEach((n) => n.remove());
    nodes.forEach((n) => (n.parentElement = this));
    this.children.unshift(...nodes);
  };
  Node.prototype.replaceChildren = function (...nodes) {
    this.children.forEach((n) => (n.parentElement = null));
    this.children = [];
    this._text = undefined;
    this.append(...nodes);
  };
  Node.prototype.before = function (node) {
    const parent = this.parentElement;
    const index = parent.children.indexOf(this);
    node.remove();
    parent.children.splice(index, 0, node);
    node.parentElement = parent;
  };
  Node.prototype.insertBefore = function (node, before) {
    if (before) before.before(node);
    else this.append(node);
  };
  Node.prototype.setPointerCapture = noop;
  Node.prototype.hasPointerCapture = () => false;
  Node.prototype.releasePointerCapture = noop;
  Node.prototype.toggleAttribute = function (name, value) {
    if (value ?? !this.hasAttribute(name)) this.setAttribute(name, "");
    else this.removeAttribute(name);
  };
  Node.prototype.getContext = () => painter;
  const painter = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "measureText"
          ? (text) => ({ width: String(text).length * 8 })
          : key === "createImageData"
            ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
            : key.startsWith("create")
              ? () => ({ addColorStop: noop })
              : noop,
    },
  );
  document.createElementNS = (_, tag) => new Node(tag);
  document.createTextNode = (text) => {
    const n = new Node("#text");
    n._text = text;
    return n;
  };
  document.createComment = () => new Node("#comment");
  document.createDocumentFragment = () => new Node("fragment");
  document.body = f.workspace;
  document.hasFocus = () => true;
  document.elementFromPoint = () => null;
  const clock = new Map();
  let next = 0;
  const schedule = (fn) => {
    clock.set(++next, fn);
    return next;
  };
  const clear = (id) => clock.delete(id);
  Object.assign(f.window, {
    crypto: require("node:crypto").webcrypto,
    setInterval: schedule,
    clearInterval: clear,
    setTimeout: schedule,
    clearTimeout: clear,
    requestAnimationFrame: schedule,
    cancelAnimationFrame: clear,
  });
  Object.assign(context, {
    setInterval: schedule,
    clearInterval: clear,
    setTimeout: schedule,
    clearTimeout: clear,
    requestAnimationFrame: schedule,
    cancelAnimationFrame: clear,
    performance: { now: () => 1000 },
    crypto: require("node:crypto").webcrypto,
    AbortController,
    HTMLElement: Node,
    HTMLCanvasElement: Node,
    Image: class {
      decode() {
        return Promise.resolve();
      }
    },
    Path2D: class {
      constructor() {
        return new Proxy(this, { get: () => noop });
      }
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  app.data = {};
  app.games = {};
  app.services = {};
  app.ui.native = {
    createElement: document.createElement,
    createBadge: () => new Node("span"),
    setGroup: noop,
  };
  const view = () => ({
    update: noop,
    refresh: noop,
    focus: noop,
    dispose: noop,
    paint: noop,
  });
  Object.assign(app.ui, {
    mountGameResult: view,
    mountHanziSearchRating: view,
    mountSessionCover: view,
    mountBrushResult: () => ({
      ...view(),
      frame: new Node(),
      wash: new Node(),
      splash: new Node(),
      image: new Node(),
    }),
    mountPauseContent: noop,
    mountRestartContent: () => ({ actions: new Node(), setTitle: noop }),
  });
  app.ui.createSelect = ({ select }) => {
    if (!select.value && select.children.length)
      select.value = select.children[0].value;
    return { sync: noop, close: noop, trigger: new Node("button") };
  };
  const saves = new Map(),
    pickers = [];
  const createPicker = (options) => {
    const page = new Node("section");
    page.className = "game-level-picker";
    options.container.append(page);
    const picker = {
      data: { ...options },
      page,
      historyHost: new Node(),
      overlayHost: new Node(),
      visible: options.visible !== false,
      update(next) {
        const data = { ...this.data, ...next };
        validate(data);
        this.data = data;
      },
      setVisible(value) {
        this.visible = value;
        page.hidden = !value;
      },
      focus: noop,
      focusCategory: noop,
      focusReturn: noop,
      hide() {
        this.setVisible(false);
      },
      show() {
        this.setVisible(true);
      },
      dispose: noop,
    };
    pickers.push(picker);
    return picker;
  };
  return {
    ...f,
    clock,
    saves,
    pickers,
    createPicker,
    signal() {
      const abort = new AbortController();
      setMaxListeners(0, abort.signal);
      return abort;
    },
    readSave(key) {
      const raw = saves.get(key);
      return raw ? JSON.parse(raw) : null;
    },
    stubViews() {
      Object.assign(app.games, {
        createLevelPicker: createPicker,
        createGameSetup: createPicker,
        createIcon: () => new Node("svg"),
        levelRanges: (count) =>
          Array.from({ length: Math.ceil(count / 10) }, (_, i) => ({
            id: i,
            order: i,
            label: `${i * 10 + 1}–${Math.min(i * 10 + 10, count)}`,
          })),
        createHelp: () => ({ refresh: noop, isOpen: () => false, open: noop }),
        createCelebration: () => ({ stop: noop, play: noop, dispose: noop }),
        createPauseCover: () => Object.assign(noop, { reset: noop }),
        createRestartPrompt: () => ({ open: noop, isOpen: () => false }),
        createCompletionHistory: () => ({
          render: noop,
          active: false,
          dispose: noop,
        }),
        createThinkingIndicator: () => new Node(),
        createThought: () => ({
          pause: noop,
          resume: noop,
          stop: noop,
          finish: noop,
        }),
      });
    },
  };
}
module.exports = { gameFixture };
