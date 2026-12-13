"use strict";
// Minimal layout/event surface for the real sidebar controllers, entirely in Node.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const rootPath = path.resolve(__dirname, "../..");
function fixture() {
  const frames = new Map(),
    timers = new Map(),
    effects = [],
    closeEvents = [];
  let next = 0,
    now = 0,
    cloned = 0,
    styleReads = 0,
    geometryReads = 0,
    styleWrites = 0;
  const eventSurface = () => ({
    listeners: new Map(),
    addEventListener(name, listener) {
      if (!this.listeners.has(name)) this.listeners.set(name, new Set());
      this.listeners.get(name).add(listener);
    },
    removeEventListener(name, listener) {
      this.listeners.get(name)?.delete(listener);
    },
    dispatchEvent(event) {
      const delivered = {
        target: this,
        preventDefault() {},
        stopImmediatePropagation() {},
        ...event,
        type: event.type,
      };
      for (const listener of this.listeners.get(event.type) || [])
        listener(delivered);
      return true;
    },
  });
  class Style {
    getPropertyValue(name) {
      return this[name] || "";
    }
    getPropertyPriority() {
      return "";
    }
    setProperty(name, value) {
      styleWrites++;
      this[name] = value;
    }
    removeProperty(name) {
      styleWrites++;
      delete this[name];
    }
  }
  class Node {
    constructor(tag = "div", attributes = {}, top = 0, height = 40) {
      Object.assign(this, eventSurface());
      this.tagName = tag.toUpperCase();
      this.attrs = new Map(Object.entries(attributes));
      this.children = [];
      this.style = new Style();
      this.parentElement = null;
      this.ownerDocument = document;
      this.rect = {
        top,
        left: 10,
        width: 280,
        height,
        right: 290,
        bottom: top + height,
      };
      this.clientWidth = 280;
      this.clientHeight = height;
      this.clientLeft = this.clientTop = this.scrollTop = this.scrollLeft = 0;
      this.open = false;
      this.hidden = false;
      this.inert = false;
      this.value = "";
      this.dataset = {};
      this.classList = {
        contains: (name) => this.className.split(" ").includes(name),
        add: (...names) => {
          this.className = [
            ...new Set([...this.className.split(" "), ...names]),
          ].join(" ");
        },
        remove: (...names) => {
          this.className = this.className
            .split(" ")
            .filter((name) => !names.includes(name))
            .join(" ");
        },
        toggle: (name, force) => {
          const present = force ?? !this.classList.contains(name);
          this.classList[present ? "add" : "remove"](name);
          return present;
        },
      };
    }
    get id() {
      return this.getAttribute("id") || "";
    }
    get attributes() {
      return [...this.attrs].map(([name, value]) => ({ name, value }));
    }
    get className() {
      return this.getAttribute("class") || "";
    }
    set className(value) {
      this.setAttribute("class", value);
    }
    get isConnected() {
      return !!this.parentElement;
    }
    get offsetWidth() {
      return this.rect.width;
    }
    get firstElementChild() {
      return this.children[0] || null;
    }
    get lastElementChild() {
      return this.children.at(-1) || null;
    }
    setAttribute(name, value) {
      this.attrs.set(name, String(value));
    }
    getAttribute(name) {
      return this.attrs.get(name) ?? null;
    }
    removeAttribute(name) {
      this.attrs.delete(name);
    }
    hasAttribute(name) {
      return this.attrs.has(name);
    }
    contains(node) {
      for (; node; node = node.parentElement) if (node === this) return true;
      return false;
    }
    matches(selector) {
      return selector.split(",").some((part) => {
        part = part.trim();
        if (part === "*") return true;
        const tag = part.match(/^[a-z][a-z\d-]*/i)?.[0];
        if (tag && tag.toUpperCase() !== this.tagName) return false;
        const id = part.match(/#([\w-]+)/)?.[1];
        if (id && this.id !== id) return false;
        for (const [, name] of part.matchAll(/\.([\w-]+)/g))
          if (!this.classList.contains(name)) return false;
        for (const [, name, value] of part.matchAll(
          /\[([\w-]+)(?:="([^"]*)")?\]/g,
        ))
          if (
            !this.attrs.has(name) ||
            (value !== undefined && this.getAttribute(name) !== value)
          )
            return false;
        return true;
      });
    }
    closest(selector) {
      return this.matches(selector)
        ? this
        : this.parentElement?.closest(selector) || null;
    }
    querySelectorAll(selector) {
      if (selector.includes(","))
        return [
          ...new Set(
            selector
              .split(",")
              .flatMap((part) => this.querySelectorAll(part.trim())),
          ),
        ];
      const parts = selector.split(" ");
      return this.children.flatMap((child) => {
        let matches = child.matches(parts.at(-1));
        let parent = child.parentElement;
        for (let i = parts.length - 2; i >= 0 && matches; i--) {
          if (parts[i] === ">") {
            matches = !!parent?.matches(parts[--i]);
            parent = parent?.parentElement;
            continue;
          }
          while (parent && !parent.matches(parts[i]))
            parent = parent.parentElement;
          if (!parent) matches = false;
          parent = parent?.parentElement;
        }
        return [
          ...(matches ? [child] : []),
          ...child.querySelectorAll(selector),
        ];
      });
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    append(...nodes) {
      for (const node of nodes) {
        node.remove();
        node.parentElement = this;
        this.children.push(node);
      }
    }
    remove() {
      if (this.parentElement)
        this.parentElement.children = this.parentElement.children.filter(
          (node) => node !== this,
        );
      this.parentElement = null;
    }
    getClientRects() {
      geometryReads++;
      for (let node = this; node; node = node.parentElement)
        if (
          node.hidden ||
          node.classList.contains("hidden") ||
          node.classList.contains("sidebar-pane-inactive") ||
          node.classList.contains("sidebar-overview-hidden") ||
          (node.tagName === "DIALOG" &&
            !node.open &&
            !node.hasAttribute("data-left-page"))
        )
          return [];
      return [this.rect];
    }
    getBoundingClientRect() {
      geometryReads++;
      return this.rect;
    }
    cloneNode(deep) {
      cloned++;
      const clone = new Node(
        this.tagName,
        Object.fromEntries(this.attrs),
        this.rect.top,
        this.rect.height,
      );
      if (deep)
        clone.append(...this.children.map((child) => child.cloneNode(true)));
      return clone;
    }
    show() {
      this.open = true;
    }
    close() {
      this.open = false;
      closeEvents.push(() => this.dispatchEvent({ type: "close" }));
    }
    focus() {
      document.activeElement = this;
    }
    scrollIntoView() {}
    getAnimations() {
      return [];
    }
  }
  const document = {
    ...eventSurface(),
    hidden: false,
    timeline: { currentTime: 100 },
    activeElement: null,
  };
  document.createElement = (tag) => new Node(tag);
  const workspace = new Node("main", { class: "workspace" }, 0, 800);
  const root = new Node("aside", { class: "summary-sidebar" }, 0, 600);
  workspace.append(root);
  document.getElementById = (id) => workspace.querySelector("#" + id);
  document.querySelector = (selector) =>
    selector === ".workspace > .editor"
      ? workspace.querySelector(".editor")
      : selector === "dialog:modal"
        ? null
        : workspace.querySelector(selector);
  const window = {
    ...eventSurface(),
    innerWidth: 1440,
    innerHeight: 900,
    requestAnimationFrame(callback) {
      const id = ++next;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    setTimeout(callback, delay) {
      const id = ++next;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    matchMedia: () => ({ matches: false }),
  };
  const app = {
    ui: {
      workspaceViews: { oaActions: {} },
      importRecords: {},
      motion: { stop() {}, play() {}, setToggleIcon() {} },
    },
    i18n: { t: (key) => key },
  };
  app.ui.animationCompat = {
    preference: () => ({ matches: false }),
    animate(element, keyframes, options, startTime) {
      let resolve;
      const effect = {
        element,
        keyframes,
        options,
        startTime,
        cancelled: false,
        finished: new Promise((done) => {
          resolve = done;
        }),
        finish() {
          this.done = true;
          resolve();
        },
        cancel() {
          this.cancelled = true;
          this.done = true;
          this.cancelPose = {
            opacity: element.style.opacity,
            translate: element.style.translate,
            place: element
              .closest("[data-left-page]")
              ?.getAttribute("data-left-place"),
          };
          resolve();
        },
      };
      effects.push(effect);
      return effect;
    },
  };
  app.ui.animationCompat.animateHeld = app.ui.animationCompat.animate;
  const context = vm.createContext({
    WorkTimeApp: app,
    document,
    window,
    Event,
    CustomEvent,
    getComputedStyle(node) {
      styleReads++;
      return {
        visibility: "visible",
        opacity: node.style.opacity || "1",
        overflowX: node.style.overflowX || "visible",
        overflowY: node.style.overflowY || "visible",
        getPropertyValue(name) {
          return (
            node.style[name] ||
            (name === "color"
              ? "rgb(0, 0, 0)"
              : name === "visibility"
                ? "visible"
                : "")
          );
        },
      };
    },
  });
  const run = (file) => {
    let source = fs.readFileSync(path.join(rootPath, file), "utf8");
    if (process.argv.includes("--published")) {
      const property = {
        "sidebar-row-motion.js": "sidebarRowMotion",
        "sidebar-transition.js": "createSidebarTransition",
        "sidebar-scrollbars.js": "createSidebarScrollbars",
        "right-sidebar-motion.js": "createRightSidebarMotion",
        "secondary.js": "secondaryControllers",
        "sidebar-panels.js": "createSidebarPanels",
        "reader.js": "reader",
        "vocabulary.js": "vocabulary",
        "sidebar-apps.js": "createSidebarApps",
        "agenda-layout.js": "createAgendaLayout",
      }[path.basename(file)];
      if (!property)
        return vm.runInContext(
          fs.readFileSync(path.join(rootPath, "_site", file), "utf8"),
          context,
          { filename: file },
        );
      const bundle = ["reader", "vocabulary", "createSidebarApps"].includes(
        property,
      )
        ? "view-runtime"
        : property === "createAgendaLayout"
          ? "agenda-feature"
          : "application-runtime";
      source = fs.readFileSync(
        path.join(rootPath, `_site/assets/js/ui/${bundle}.min.js`),
        "utf8",
      );
      const tree = acorn.parse(source, { ecmaVersion: "latest" });
      let assignment;
      function visit(node) {
        if (!node || typeof node !== "object") return;
        if (
          node.type === "AssignmentExpression" &&
          node.left?.property?.name === property
        )
          assignment = node;
        for (const child of Object.values(node)) {
          if (Array.isArray(child)) child.forEach(visit);
          else if (child && typeof child === "object") visit(child);
        }
      }
      visit(tree);
      if (!assignment) throw Error("Missing published controller: " + property);
      source = source.slice(assignment.start, assignment.end) + ";";
    }
    return vm.runInContext(source, context, { filename: file });
  };
  run("assets/js/ui/sidebar-row-motion.js");
  run("assets/js/ui/sidebar-transition.js");
  return {
    Node,
    app,
    document,
    window,
    root,
    workspace,
    frames,
    timers,
    effects,
    run,
    context,
    stats: () => ({ cloned, styleReads, geometryReads, styleWrites }),
    frame() {
      const work = [...frames.values()];
      frames.clear();
      work.forEach((callback) => callback());
    },
    closeEvents() {
      while (closeEvents.length) closeEvents.shift()();
    },
    advance(ms) {
      now += ms;
      for (const [id, timer] of [...timers])
        if (timer.at <= now) {
          timers.delete(id);
          timer.callback();
        }
    },
    row(parent, top, height = 40, attributes = {}) {
      const node = new Node(
        "article",
        { "data-left-motion-row": "", ...attributes },
        top,
        height,
      );
      parent.append(node);
      return node;
    },
  };
}
module.exports = { fixture };
