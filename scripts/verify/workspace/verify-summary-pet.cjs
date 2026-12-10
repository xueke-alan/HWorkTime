"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { JSDOM } = require("jsdom");
const { act, createElement, Fragment } = require("react");

const root = path.resolve(__dirname, "../../..");
const source = path.join(root, "src/workspace/pixelpets");
const key = "worktime.pixelpets.v1";
const pageSettingsOnly = process.argv.includes("--page-settings");
const read = (directory, file) =>
  fs.readFileSync(path.join(directory, file), "utf8");

function audioFixture(window, now) {
  const contexts = [];
  const oscillators = [];
  const bufferSources = [];
  const gains = [];
  const param = () => ({
    value: 0,
    first: null,
    setValueAtTime(value) {
      this.first ??= value;
    },
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
  });
  const node = () => ({
    connect(next) {
      return next;
    },
    disconnect() {
      this.disconnected = true;
    },
  });
  window.AudioContext = class {
    constructor() {
      this.state = "suspended";
      this.sampleRate = 48000;
      this.destination = node();
      contexts.push(this);
    }
    get currentTime() {
      return now();
    }
    async resume() {
      this.state = "running";
    }
    async close() {
      this.state = "closed";
    }
    createOscillator() {
      const oscillator = {
        ...node(),
        frequency: param(),
        start() {
          this.started = true;
        },
        stop(time) {
          this.stopAt = time;
        },
      };
      oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      const gain = { ...node(), gain: param() };
      gains.push(gain);
      return gain;
    }
    createBiquadFilter() {
      return { ...node(), frequency: param(), Q: param(), gain: param() };
    }
    createDynamicsCompressor() {
      return {
        ...node(),
        threshold: param(),
        ratio: param(),
        attack: param(),
        release: param(),
      };
    }
    createWaveShaper() {
      return node();
    }
    createBuffer(_, length) {
      return { getChannelData: () => new Float32Array(length) };
    }
    createBufferSource() {
      const source = {
        ...node(),
        start() {
          this.started = true;
        },
        stop(time) {
          this.stopAt = time;
        },
      };
      bufferSources.push(source);
      return source;
    }
  };
  return {
    contexts,
    oscillators,
    bufferSources,
    gains,
    finishNotes() {
      for (const note of [...oscillators, ...bufferSources]) {
        if (note.stopAt > now() || !note.onended) continue;
        const end = note.onended;
        note.onended = null;
        end();
      }
    },
  };
}

async function verifyPet() {
  const dom = new JSDOM(
    '<main class="workspace"><section class="work-main"><div class="work-body"><div data-left-stage><section id="cards" data-left-place="center"><div data-summary-card><button id="metric-action">Metric</button></div></section><div id="pet-host"></div></div><section><div id="monthPage" data-active="true"></div><div id="yearPage" data-active="false"></div><div id="analysisPage" hidden></div></section><span class="workspace-column-divider" aria-hidden="true"></span></div><footer class="calendar-footer"></footer></section></main>',
    { pretendToBeVisual: true, url: "https://worktime.test" },
  );
  const { window } = dom;
  const { document } = window;
  const cards = document.querySelector("#cards");
  const viewport = cards.parentElement;
  const workBody = document.querySelector(".work-body");
  const footer = document.querySelector(".calendar-footer");
  const metric = cards.firstElementChild;
  const month = document.querySelector("#monthPage");
  const year = document.querySelector("#yearPage");
  const analysis = document.querySelector("#analysisPage");
  const workspace = document.querySelector(".workspace");
  function showView(view) {
    month.dataset.active = String(view === "month" || view === "agenda");
    year.dataset.active = String(view === "year");
    analysis.hidden = view !== "analysis";
    workspace.classList.toggle("agenda-mode", view === "agenda");
  }
  const layouts = new Set();
  const frames = new Map();
  const timers = new Map();
  let clock = 0;
  const audio = audioFixture(window, () => clock / 1000);
  let serial = 0;
  let draws = 0;
  let ellipses = 0;
  let fishDraws = 0;
  let fishX;
  let fishSize;
  let cursorFishSize;
  const ballFrames = [];
  let dogDraws = 0;
  let breedPixels;
  let coatBlits = 0;
  let stageCoatCells = 0;
  let currentBehavior;
  let stretchTop = Infinity;
  let lastCoatBitmap;
  const coatPixels = new WeakMap();
  const lostCoatContexts = new WeakSet();
  let snowDraws = 0;
  let mochiMiddle;
  const capturedPointers = new WeakMap();
  window.HTMLElement.prototype.setPointerCapture = function (id) {
    capturedPointers.set(this, id);
  };
  window.HTMLElement.prototype.hasPointerCapture = function (id) {
    return capturedPointers.get(this) === id;
  };
  window.HTMLElement.prototype.releasePointerCapture = function (id) {
    if (capturedPointers.get(this) === id) capturedPointers.delete(this);
  };
  let hidden = false;
  let cardsBottom = 100;
  let scrollHeight = 260;
  let footerTop = 264;
  let shadowBottom;
  const splitListeners = new Set();
  const splitLayout = {
    matches: true,
    addEventListener: (_, listener) => splitListeners.add(listener),
    removeEventListener: (_, listener) => splitListeners.delete(listener),
  };
  window.innerWidth = 1920;
  window.innerHeight = 1080;
  window.matchMedia = (query) => {
    assert.equal(query, "(min-width: 1151px)");
    return splitLayout;
  };
  const style = document.createElement("style");
  style.textContent =
    read(root, "src/styles/workspace.css") +
    "\n" +
    read(source, "summary-pet.css");
  document.head.append(style);
  const rect = (left, top, width, height) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  viewport.getBoundingClientRect = () => rect(0, 0, 300, 260);
  workBody.getBoundingClientRect = () => rect(0, -20, 1500, 284);
  footer.getBoundingClientRect = () => rect(0, footerTop, 1500, 28);
  metric.getBoundingClientRect = () => rect(15, 0, 270, cardsBottom);
  Object.defineProperty(cards, "clientHeight", { value: 260 });
  Object.defineProperty(cards, "scrollHeight", { get: () => scrollHeight });
  Object.defineProperty(document, "hidden", { get: () => hidden });
  window.HTMLCanvasElement.prototype.getBoundingClientRect = function () {
    const owner = this.closest(".summary-pet");
    const width = parseFloat(owner.style.width);
    const height = parseFloat(owner.style.height);
    return rect(
      parseFloat(owner.style.left),
      parseFloat(owner.style.top) - 20,
      width,
      height,
    );
  };
  const noop = () => {};
  window.HTMLCanvasElement.prototype.toDataURL = () =>
    "data:image/png;base64,AA==";
  window.HTMLCanvasElement.prototype.getContext = function () {
    const canvas = this;
    const onStage = canvas.parentElement?.classList.contains("summary-pet");
    const identity = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    let matrix = identity;
    const stack = [];
    function multiply(aa, bb, cc, dd, ee, ff) {
      const { a, b, c, d, e, f } = matrix;
      matrix = {
        a: a * aa + c * bb,
        b: b * aa + d * bb,
        c: a * cc + c * dd,
        d: b * cc + d * dd,
        e: a * ee + c * ff + e,
        f: b * ee + d * ff + f,
      };
    }
    return new Proxy(
      {
        isContextLost: () => lostCoatContexts.has(canvas),
        setTransform(a, b, c, d, e, f) {
          matrix = { a, b, c, d, e, f };
        },
        getTransform: () => matrix,
        translate: (x, y) => multiply(1, 0, 0, 1, x, y),
        scale: (x, y) => multiply(x, 0, 0, y, 0, 0),
        rotate(angle) {
          const cosine = Math.cos(angle),
            sine = Math.sin(angle);
          multiply(cosine, sine, -sine, cosine, 0, 0);
        },
        save: () => stack.push(matrix),
        restore: () => {
          matrix = stack.pop();
        },
      },
      {
        get(target, name) {
          if (name === "clearRect")
            return () => {
              draws++;
              coatPixels.delete(canvas);
            };
          if (name === "drawImage")
            return (source, ...args) => {
              if (onStage && args.length === 2) {
                const pixels = coatPixels.get(source);
                assert(
                  pixels?.length,
                  "The coat bitmap contains rasterized cells",
                );
                assert.equal(target.imageSmoothingEnabled, false);
                lastCoatBitmap = source;
                coatBlits++;
                if (currentBehavior === "big stretch~") {
                  const [x, y] = args;
                  const top =
                    matrix.f +
                    matrix.b * x +
                    matrix.d * y +
                    Math.min(0, matrix.b * source.width);
                  assert(
                    top >= 0,
                    "The canvas contains the stretching cat's head",
                  );
                  stretchTop = Math.min(stretchTop, top / canvas.height);
                }
                if (pixels.some((pixel) => pixel.endsWith(":rgb(22,24,28)")))
                  dogDraws++;
                if (breedPixels) breedPixels.push(...pixels);
              }
              const [, y, , height, , , destWidth, destHeight] = args;
              if (y === 44 && height === 48)
                mochiMiddle = { width: destWidth, height: destHeight };
            };
          if (name === "fillRect")
            return (x, y, width, height) => {
              if (lostCoatContexts.has(canvas)) return;
              if (target.fillStyle === "#7d97ad") snowDraws++;
              if (width === 4 && height === 4) {
                const isCoatCell =
                  x % 4 === 0 &&
                  (onStage || y % 4 === 0) &&
                  target.fillStyle?.startsWith("rgb(");
                if (!isCoatCell) return;
                if (onStage) {
                  stageCoatCells++;
                } else {
                  assert.deepEqual(matrix, identity);
                  const pixels = coatPixels.get(canvas) ?? [];
                  pixels.push(`${x},${y}:${target.fillStyle}`);
                  coatPixels.set(canvas, pixels);
                }
              }
            };
          if (name === "arc")
            return (x, y, radius) => {
              if (onStage && radius === 7 && target.fillStyle === "#d8e84a")
                ballFrames.push({ x, y });
            };
          if (name === "ellipse")
            return (x, y, rx, ry) => {
              ellipses++;
              if (target.fillStyle === "#e8943c" && rx === 18 && ry === 10) {
                if (onStage) {
                  fishDraws++;
                  fishX = x;
                  const { width, height } = canvas.getBoundingClientRect();
                  fishSize = [
                    (rx * matrix.a * width) / canvas.width,
                    (ry * matrix.d * height) / canvas.height,
                  ];
                } else {
                  cursorFishSize = [rx * matrix.a, ry * matrix.d];
                }
              }
              if (y === -5 && ry === 5)
                shadowBottom = matrix.f + y * matrix.d + ry * matrix.d;
            };
          return target[name] ?? noop;
        },
      },
    );
  };
  window.setTimeout = (callback, delay) => {
    timers.set(++serial, { callback, at: clock + delay });
    return serial;
  };
  window.clearTimeout = (id) => timers.delete(id);
  let seed = 162;
  const math = Object.create(Math);
  math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const preferences = {
    state: {},
    subscribe: () => noop,
    async saveOvertimeApplicationEnabled(value) {
      preferences.state.overtimeApplicationEnabled = value;
      return { persisted: true };
    },
  };
  const globals = {
    window,
    document,
    Node: window.Node,
    Element: window.Element,
    localStorage: window.localStorage,
    MutationObserver: window.MutationObserver,
    ResizeObserver: class {
      constructor(callback) {
        this.callback = callback;
      }
      observe() {
        layouts.add(this.callback);
      }
      unobserve() {}
      disconnect() {
        layouts.delete(this.callback);
      }
    },
    IntersectionObserver: undefined,
    performance: { now: () => clock },
    Date: class extends Date {
      constructor() {
        super(2026, 11, 4, 12);
      }
    },
    Math: math,
    requestAnimationFrame(callback) {
      frames.set(++serial, callback);
      return serial;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    WorkTimeApp: {
      i18n: { t: (label) => label },
      services: { preferences: { page: preferences } },
    },
  };
  const modules = new Map();
  const behaviors = new Set();
  const coatChanges = [];
  let feeding = false;
  const imports = {
    "../../ApplicationTheme": { useLanguage: () => "en" },
    "../ApplicationTheme": { useLanguage: noop },
    "antd/es/button": ({ children }) => createElement("button", null, children),
    "antd/es/modal": () => null,
    "antd/es/radio": {},
    "antd/es/steps": () => null,
    "./ToolbarSegmented": ({ options }) =>
      options.map(({ value, label }) =>
        createElement("span", { key: value }, label),
      ),
    "../components/Select": ({ options, onChange, ...props }) =>
      createElement(
        "select",
        { ...props, onChange: (event) => onChange(event.target.value) },
        options.map(({ value, label }) =>
          createElement("option", { key: value, value }, label),
        ),
      ),
    "./SwitchField": {
      SwitchField: ({ id, labelId, checked, disabled, onChange }) =>
        createElement("button", {
          id: id + "Switch",
          role: "switch",
          "aria-labelledby": labelId,
          "aria-checked": checked,
          disabled,
          onClick: () => onChange(!checked),
        }),
    },
  };
  function load(file) {
    file = path
      .relative(source, path.resolve(source, file))
      .split(path.sep)
      .join("/");
    if (modules.has(file)) return modules.get(file);
    if (file.endsWith(".json")) return JSON.parse(read(source, file));
    const module = { exports: {} };
    const resolve = (name) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      if (name.endsWith(".css")) return {};
      if (name.startsWith(".")) {
        const relative = path.posix.join(path.posix.dirname(file), name);
        if (path.extname(relative)) return load(relative);
        return load(
          relative +
            (fs.existsSync(path.join(source, relative + ".tsx"))
              ? ".tsx"
              : ".ts"),
        );
      }
      return require(name);
    };
    const { outputText } = ts.transpileModule(read(source, file), {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    });
    vm.compileFunction(
      outputText,
      ["module", "exports", "require", ...Object.keys(globals)],
      { filename: file },
    )(module, module.exports, resolve, ...Object.values(globals));
    if (file === "cat-live.js") {
      const renderCat = module.exports.createCat;
      module.exports.createCat = (element, options) => {
        const renderer = renderCat(element, {
          ...options,
          onBehavior(behavior) {
            currentBehavior = behavior;
            behaviors.add(behavior);
          },
          onFeeding(active) {
            feeding = active;
            options.onFeeding(active);
          },
        });
        return {
          ...renderer,
          setCoat(index) {
            const patterns =
              options.species === "dog"
                ? module.exports.DOG_PATTERNS
                : module.exports.PATTERNS;
            coatChanges.push(patterns[index].name);
            renderer.setCoat(index);
          },
        };
      };
    }
    modules.set(file, module.exports);
    return module.exports;
  }
  const { seasonalWeather } = load("seasonal-weather.js");
  Object.assign(globalThis, {
    window,
    document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot } = require("react-dom/client");
  const parent = document.querySelector("#pet-host");
  let react = createRoot(parent);
  const mount = (reload = false) => {
    if (reload) {
      modules.delete("summary-pet-state.ts");
      modules.delete("SummaryPet.tsx");
      modules.delete("../PageDisplaySettings.tsx");
    }
    const { default: SummaryPet } = load("SummaryPet.tsx");
    const { default: PageDisplaySettings } = load("../PageDisplaySettings.tsx");
    act(() =>
      react.render(
        createElement(
          Fragment,
          null,
          createElement(SummaryPet, { summary: { current: cards } }),
          createElement(PageDisplaySettings),
        ),
      ),
    );
  };
  const coatPicker = () => parent.querySelector("#summaryCatCoat");
  const overtimeSwitch = () =>
    parent.querySelector("#overtimeApplicationEnabledSwitch");
  async function flush(milliseconds = 20) {
    await act(async () => {
      await Promise.resolve();
      clock += milliseconds;
      audio.finishNotes();
      for (const [id, timer] of timers) {
        if (timer.at > clock) continue;
        timers.delete(id);
        timer.callback();
      }
      const nextFrame = [...frames.values()];
      frames.clear();
      for (const callback of nextFrame) callback(clock);
    });
  }
  const stage = () => workBody.querySelector(".summary-pet");
  const button = () => stage().querySelector(".summary-pet-trigger");
  const hearts = () => stage().querySelector(".summary-pet-hearts");
  const placement = () => stage().querySelector(".summary-pet-placement");
  const play = () => keyboard(button(), "Enter", { shiftKey: true });
  const settingsControl = (id) => parent.querySelector("#" + id);
  const speciesPicker = () => settingsControl("summaryPetSpecies");
  const chooseSetting = (id, value) => {
    const select = settingsControl(id);
    select.value = value;
    event(select, "change");
  };
  const canvasBounds = () =>
    stage().querySelector("canvas").getBoundingClientRect();
  const originalBounds =
    window.HTMLButtonElement.prototype.getBoundingClientRect;
  window.HTMLButtonElement.prototype.getBoundingClientRect = function () {
    if (!this.classList.contains("summary-pet-trigger"))
      return originalBounds.call(this);
    const track = canvasBounds();
    return rect(
      track.left + (track.width * parseFloat(this.style.left)) / 100,
      track.top + (track.height * parseFloat(this.style.top)) / 100,
      (track.width * parseFloat(this.style.width)) / 100,
      (track.height * parseFloat(this.style.height)) / 100,
    );
  };
  const centerY = () => {
    const { top, height } = button().getBoundingClientRect();
    return top + height / 2;
  };
  const center = () => {
    const track = canvasBounds();
    return (
      track.left +
      (track.width *
        (parseFloat(button().style.left) +
          parseFloat(button().style.width) / 2)) /
        100
    );
  };
  const save = () => JSON.parse(window.localStorage.getItem(key));
  const event = (target, name, options = {}) =>
    act(() =>
      target.dispatchEvent(
        new window.MouseEvent(name, {
          bubbles: true,
          cancelable: true,
          ...options,
        }),
      ),
    );
  const keyboard = (target, keyName, options = {}) =>
    act(() =>
      target.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          bubbles: true,
          key: keyName,
          ...options,
        }),
      ),
    );
  function pointer(
    type,
    {
      target = button().dataset.species === "cat" ? button() : workBody,
      x = center(),
      y = centerY(),
      kind = "touch",
    } = {},
  ) {
    const message = new window.MouseEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
    });
    Object.defineProperties(message, {
      pointerType: { value: kind },
      pointerId: { value: 1 },
      isPrimary: { value: true },
    });
    act(() => target.dispatchEvent(message));
  }

  try {
    mount();
    assert.equal(speciesPicker().value, "off");
    assert.equal(coatPicker().disabled, true);
    assert.equal(stage(), null);
    assert.equal(draws, 0);
    assert.equal(window.localStorage.getItem(key), null);
    chooseSetting("summaryPetSpecies", "cat");
    const initialCatSave = window.localStorage.getItem(key);
    await flush();
    assert.equal(save().enabled, true);
    assert.equal(coatPicker().disabled, false);
    assert.equal(stage().hidden, false);
    assert.equal(
      stage().style.width,
      "1500px",
      "The drag layer spans the whole work footer",
    );
    assert.equal(
      stage().style.height,
      "108px",
      "A wider drag track preserves the original cat size",
    );
    assert(draws > 0, "The original Canvas renderer painted the initial cat");
    assert(coatBlits > 0, "The stage draws the cat coat as one bitmap");
    assert.equal(stageCoatCells, 0, "Coat cells bypass the scaled stage");
    const coatBitmap = lastCoatBitmap;
    const originalCoatPixels = coatPixels.get(coatBitmap);
    const beforeCoatLoss = coatBlits;
    lostCoatContexts.add(coatBitmap);
    coatPixels.delete(coatBitmap);
    event(coatBitmap, "contextlost");
    await flush(55);
    assert.equal(coatBlits, beforeCoatLoss, "The lost bitmap is skipped");
    assert.equal(
      stageCoatCells,
      originalCoatPixels.length,
      "The stage draws every coat cell while the bitmap is unavailable",
    );
    lostCoatContexts.delete(coatBitmap);
    event(coatBitmap, "contextrestored");
    await flush(55);
    assert(coatBlits > beforeCoatLoss, "Bitmap drawing resumes after recovery");
    assert.deepEqual(coatPixels.get(lastCoatBitmap), originalCoatPixels);

    // The browser can restore the backing store while no frame is drawn.
    const beforeRestore = coatBlits;
    coatPixels.delete(lastCoatBitmap);
    event(lastCoatBitmap, "contextrestored");
    await flush(55);
    assert(coatBlits > beforeRestore);
    assert.deepEqual(coatPixels.get(lastCoatBitmap), originalCoatPixels);
    assert(
      center() > 135 && center() < 165,
      "A new cat still starts below the summary cards",
    );
    assert.equal(stage().parentElement, workBody);
    const divider = workBody.querySelector(
      ":scope > .workspace-column-divider",
    );
    assert(
      Number(window.getComputedStyle(stage()).zIndex) >
        Number(window.getComputedStyle(divider).zIndex),
      "The divider stays behind the cat when it crosses columns",
    );
    assert.equal(
      stage().querySelector("canvas").getBoundingClientRect().bottom,
      footerTop,
    );
    assert.equal(shadowBottom, 216, "The shadow ends on the ground line");
    assert.equal(
      parseFloat(button().style.top) + parseFloat(button().style.height),
      100,
    );
    assert(
      parseFloat(button().style.width) > 0 &&
        parseFloat(button().style.width) < 50,
    );
    assert.equal(window.getComputedStyle(stage()).pointerEvents, "none");
    assert.equal(window.getComputedStyle(button()).pointerEvents, "auto");
    assert.equal(window.getComputedStyle(button()).outline, "none");

    const originalStage = stage();
    const beforeViewChanges = draws;
    for (const view of ["year", "analysis", "agenda", "month"]) {
      showView(view);
      await flush(55);
      assert.equal(stage(), originalStage, `${view} keeps the existing pet`);
      assert.equal(stage().hidden, false, `The pet remains visible in ${view}`);
      assert.equal(canvasBounds().bottom, footerTop);
    }
    assert(draws > beforeViewChanges, "The pet keeps animating across views");
    const footerTrack = canvasBounds();
    const beforeSidebarChanges = draws;
    for (const [page, place, running] of [
      ["opening import", "left", true],
      ["import", "left", false],
      ["record details", "right", false],
      ["returning to overview", "center", true],
      ["overview", "center", false],
    ]) {
      cards.dataset.leftPlace = place;
      cards.toggleAttribute("inert", place !== "center");
      viewport.toggleAttribute("data-left-running", running);
      await flush(55);
      assert.equal(stage(), originalStage, `${page} keeps the existing pet`);
      assert.equal(
        stage().hidden,
        false,
        `The pet stays visible during ${page}`,
      );
      assert.deepEqual(canvasBounds(), footerTrack);
    }
    assert(
      draws > beforeSidebarChanges,
      "Sidebar navigation keeps painting the pet",
    );
    metric.remove();
    await flush();
    assert.equal(
      stage().hidden,
      false,
      "The desktop footer can host the pet while cards are rebuilt",
    );
    cards.append(metric);
    const petTrack = canvasBounds();
    workspace.classList.add("is-game-expanded");
    await flush();
    assert.equal(stage().hidden, false, "the outgoing canvas can still fade");
    assert(stage().hasAttribute("inert"));
    assert.deepEqual(canvasBounds(), petTrack);
    assert.equal(window.getComputedStyle(stage()).opacity, "0");
    workspace.classList.remove("is-game-expanded");
    await flush();
    assert.equal(stage(), originalStage, "a reversal keeps the same canvas");
    assert(!stage().hasAttribute("inert"));
    assert.equal(window.getComputedStyle(stage()).opacity, "1");

    workspace.classList.add("is-game-expanded", "is-game-panel");
    await flush();
    assert.equal(
      stage().hidden,
      true,
      "A full-panel game takes over the footer",
    );
    workspace.classList.remove("is-game-panel");
    await flush();
    assert.equal(stage().hidden, false, "the track is ready for the fade-in");
    assert.equal(window.getComputedStyle(stage()).opacity, "0");
    workspace.classList.remove("is-game-expanded");
    await flush();
    assert.equal(stage().hidden, false);
    assert(!stage().hasAttribute("inert"));
    assert.equal(window.getComputedStyle(stage()).opacity, "1");

    cardsBottom = footerTop - 30;
    scrollHeight = 280;
    layouts.forEach((request) => request());
    await flush();
    assert.equal(
      stage().style.height,
      "108px",
      "The desktop cat stays full-size with 30 pixels of clearance",
    );
    const metricButton = document.querySelector("#metric-action");
    let metricClicks = 0;
    metricButton.addEventListener("click", () => metricClicks++);
    event(metricButton, "click", { detail: 1 });
    assert.equal(metricClicks, 1);
    assert.equal(window.localStorage.getItem(key), initialCatSave);
    const coveredAction = document.createElement("button");
    const coveredLabel = coveredAction.appendChild(
      document.createElement("span"),
    );
    workBody.append(coveredAction);
    let coveredClicks = 0;
    coveredAction.addEventListener("click", () => coveredClicks++);
    const heartCount = hearts().childElementCount;
    pointer("pointerdown", { target: workBody, kind: "mouse" });
    pointer("pointerup", { target: workBody, kind: "mouse" });
    assert.equal(hearts().childElementCount, heartCount);
    pointer("pointerdown", { target: coveredLabel, kind: "mouse" });
    await flush(500);
    pointer("pointerup", { target: coveredLabel, kind: "mouse" });
    event(coveredLabel, "click", { detail: 1 });
    assert.equal(coveredClicks, 1);
    assert.equal(hearts().childElementCount, heartCount);
    assert.equal(placement(), null);
    assert(!button().hasPointerCapture(1));
    coveredAction.remove();
    footerTop += 12;
    layouts.forEach((request) => request());
    await flush();
    assert.equal(
      stage().querySelector("canvas").getBoundingClientRect().bottom,
      footerTop,
    );
    scrollHeight = 260;

    assert.equal(
      audio.contexts.length,
      0,
      "Enabled audio waits for a pet interaction",
    );
    event(button(), "click", { detail: 0 });
    assert.equal(hearts().textContent, "♥");
    assert.equal(
      window.localStorage.getItem(key),
      initialCatSave,
      "Petting writes no progress",
    );

    for (const kind of ["mouse", "touch"]) {
      const count = hearts().childElementCount;
      pointer("pointerdown", { kind });
      pointer("pointerup", { kind });
      event(button(), "click", { detail: 1 });
      assert.equal(hearts().childElementCount, count + 1, `${kind} pets once`);
    }
    pointer("pointerdown");
    const contextMenu = new window.MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2,
    });
    act(() => button().dispatchEvent(contextMenu));
    assert(contextMenu.defaultPrevented);
    await flush(500);
    pointer("pointerup");
    assert(placement(), "Holding the cat starts fish placement");
    assert.equal(
      hearts().childElementCount,
      3,
      "Holding does not count as a click",
    );
    keyboard(placement(), "Escape");
    assert.equal(document.activeElement, button());
    assert.equal(overtimeSwitch().getAttribute("aria-checked"), "true");
    await act(async () => overtimeSwitch().click());
    assert.equal(overtimeSwitch().getAttribute("aria-checked"), "false");
    assert.equal(preferences.state.overtimeApplicationEnabled, false);
    const picker = coatPicker();
    assert.equal(picker.options.length, 14);
    picker.value = "Calico";
    act(() =>
      picker.dispatchEvent(new window.Event("change", { bubbles: true })),
    );
    assert.equal(save().coat, "Calico");
    assert.equal(coatChanges.at(-1), "Calico");
    keyboard(button(), "F10", { shiftKey: true });
    event(button(), "contextmenu", { button: 2 });
    assert.equal(button().hasAttribute("aria-haspopup"), false);
    assert.equal(stage().querySelector("form, [role=dialog], progress"), null);
    assert.equal(placement(), null);

    cardsBottom = 160;
    splitLayout.matches = false;
    splitListeners.forEach((request) => request());
    await flush();
    assert.equal(parseFloat(stage().style.height), (130 * 216) / 336);
    cardsBottom = 180;
    layouts.forEach((request) => request());
    await flush();
    assert.equal(stage().hidden, true);
    assert.equal(
      frames.size,
      0,
      "The collapsed pet has no animation frame pending",
    );
    scrollHeight = 280;
    cardsBottom = 100;
    layouts.forEach((request) => request());
    await flush();
    assert.equal(stage().hidden, true, "Overflowing cards take precedence");
    scrollHeight = 260;
    for (const view of ["year", "analysis", "month"]) {
      showView(view);
      layouts.forEach((request) => request());
      await flush();
      assert.equal(
        stage().hidden,
        false,
        `A narrow ${view} stays visible when the pet fits`,
      );
    }
    viewport.setAttribute("data-left-running", "");
    cards.dataset.leftPlace = "left";
    await flush();
    assert.equal(stage().hidden, true);
    cards.dataset.leftPlace = "center";
    viewport.removeAttribute("data-left-running");
    await flush();
    assert.equal(stage().hidden, false);
    assert.equal(button().getAttribute("aria-label"), "pixelpets.cat");
    hidden = true;
    act(() => document.dispatchEvent(new window.Event("visibilitychange")));
    assert.equal(frames.size, 0);
    hidden = false;
    act(() => document.dispatchEvent(new window.Event("visibilitychange")));
    assert(frames.size > 0);

    const catCanvas = stage().querySelector("canvas").getBoundingClientRect();
    pointer("pointermove", {
      target: window,
      kind: "mouse",
      x: catCanvas.left + catCanvas.width * 0.5,
      y: catCanvas.top + catCanvas.height * 0.3,
    });
    await flush();
    await flush(320);
    await flush(500);
    assert.equal(save().coat, "Calico");
    pointer("pointermove", { target: window, kind: "mouse", x: 0, y: 0 });
    let butterfly = false;
    const pounced = () =>
      ["got it! ♥", "almost!", "annoyed!", "✨ rare! ✨"].some((behavior) =>
        behaviors.has(behavior),
      );
    const stretched = () =>
      stretchTop < 0.1 && currentBehavior !== "big stretch~";
    for (let i = 0; i < 5000 && !(butterfly && pounced() && stretched()); i++) {
      const before = ellipses;
      await flush(40);
      butterfly ||= ellipses - before >= 5;
    }
    assert(butterfly, "A timed butterfly visit paints the original wings");
    assert(pounced(), "The cat attempts to catch a visiting butterfly");
    assert(stretched(), "The cat completes a visible upward stretch");
    assert.equal(save().coat, "Calico");

    act(() => react.unmount());
    assert.equal(frames.size, 0);
    assert.equal(layouts.size, 0);
    const { enabled: _enabled, home: _home, ...oldSave } = save();
    window.localStorage.setItem(
      key,
      JSON.stringify({
        ...oldSave,
        name: "Old cat name",
        affection: 100,
        sound: false,
        weather: false,
        dog: {
          ...oldSave.dog,
          name: "Old dog name",
          affection: 80,
          sound: false,
        },
      }),
    );
    react = createRoot(parent);
    mount(true);
    assert.equal(speciesPicker().value, "off");
    assert.equal(coatPicker().disabled, true);
    assert.equal(coatPicker().value, "Calico");
    assert.equal(stage(), null);
    chooseSetting("summaryPetSpecies", "cat");
    await flush();
    assert.equal(button().getAttribute("aria-label"), "pixelpets.cat");
    assert.equal(coatPicker().value, "Calico");
    assert.equal(overtimeSwitch().getAttribute("aria-checked"), "false");
    const petPreferences = parent.querySelector(".summary-pet-preferences");
    assert.equal(
      petPreferences.querySelector("h3").id,
      "summaryPetSettingsTitle",
    );
    assert.deepEqual(
      [
        ...petPreferences
          .closest("#morePetSettings")
          .querySelectorAll("h3, hr"),
      ].map(({ id }) => id),
      ["summaryPetSettingsTitle"],
    );
    assert.equal(petPreferences.querySelectorAll("select").length, 2);
    assert.equal(petPreferences.querySelectorAll("label, button").length, 0);
    if (pageSettingsOnly) return;
    assert.equal(stage().querySelector("progress, [role=status]"), null);
    assert.equal(hearts().childElementCount, 0);
    assert.equal(seasonalWeather(new Date(2026, 2, 1, 12)), "petals");
    assert.equal(seasonalWeather(new Date(2026, 6, 1, 12)), null);
    assert.equal(seasonalWeather(new Date(2026, 6, 1, 20)), "fireflies");
    assert.equal(seasonalWeather(new Date(2026, 8, 1, 12)), "leaves");
    assert.equal(seasonalWeather(new Date(2026, 11, 1, 12)), "snow");
    const initialSnow = snowDraws;
    for (let i = 0; i < 12 && snowDraws === initialSnow; i++) await flush(50);
    assert(
      snowDraws > initialSnow,
      "December draws snow even if a legacy save disabled weather",
    );
    assert.equal(stage().querySelector('input[type="checkbox"]'), null);

    splitLayout.matches = true;
    splitListeners.forEach((request) => request());
    await flush();
    event(button(), "click", { detail: 0 });
    play();
    await flush(50);
    assert.equal(document.activeElement, placement());
    assert.match(placement().style.cursor, /url\(.+\) 10 7, crosshair/);
    const desktopFishSize = cursorFishSize;
    assert.deepEqual(desktopFishSize, [9, 5]);
    assert.equal(fishDraws, 0, "Picking up a fish does not drop it");
    cardsBottom = 160;
    splitLayout.matches = false;
    splitListeners.forEach((request) => request());
    await flush();
    assert.equal(document.activeElement, placement());
    assert.match(placement().style.cursor, /url\(.+\) 8 6, crosshair/);
    const compactScale = canvasBounds().height / 216;
    assert.deepEqual(cursorFishSize, [18 * compactScale, 10 * compactScale]);
    cardsBottom = 100;
    splitLayout.matches = true;
    splitListeners.forEach((request) => request());
    await flush();
    assert.deepEqual(cursorFishSize, desktopFishSize);
    pointer("pointermove", {
      target: placement(),
      x: 380,
      y: 90,
      kind: "mouse",
    });
    keyboard(placement(), "Escape");
    assert.equal(placement(), null);
    assert.equal(document.activeElement, button());
    assert.equal(fishDraws, 0, "Canceling drops no fish");
    play();
    pointer("pointerdown", { target: footer, kind: "mouse" });
    assert.equal(placement(), null, "Clicking outside cancels placement");
    play();
    event(placement(), "click", { detail: 1, clientX: 410, clientY: 90 });
    assert.equal(placement(), null);
    await flush(50);
    assert.equal(fishX, 820, "The fish lands below the clicked position");
    assert.deepEqual(
      fishSize,
      cursorFishSize,
      "The fish keeps its cursor size",
    );
    play();
    assert.equal(placement(), null, "Only one fish is served at a time");
    assert(fishDraws > 0, "The desktop fish is drawn on the canvas");
    for (let i = 0; i < 180 && feeding; i++) await flush(50);
    assert(!feeding, "The cat finishes its fish");
    assert(behaviors.has("fish!") && behaviors.has("nom!"));
    assert(behaviors.has("zoomies!"), "The cat still plays when excited");

    const track = canvasBounds();
    const grabX = center();
    const grabY = centerY();
    pointer("pointerdown", { x: grabX, y: grabY, kind: "mouse" });
    assert(
      !button().hasPointerCapture(1),
      "A press captures the pointer only after dragging starts",
    );
    await flush(80);
    assert(
      mochiMiddle.height > 48 && mochiMiddle.width < 96,
      "Pressing stretches only the body strip",
    );
    pointer("pointermove", {
      x: track.right + 40,
      y: grabY - 16,
      kind: "mouse",
    });
    assert(
      button().hasPointerCapture(1),
      "A drag keeps the pointer past the pet",
    );
    for (let i = 0; i < 8; i++) await flush(30);
    assert(
      center() > viewport.getBoundingClientRect().right,
      "The cat follows the drag past the summary column and into the calendar",
    );
    const heartsBeforeRelease = hearts().childElementCount;
    pointer("pointerup", { x: track.right + 40, y: grabY - 16, kind: "mouse" });
    assert.equal(
      save().home,
      1,
      "Release clamps the saved home to the right edge",
    );
    assert.equal(save().homeScope, "footer");
    for (const profile of [save(), save().dog]) {
      assert(!Object.hasOwn(profile, "name"));
      assert(!Object.hasOwn(profile, "affection"));
    }
    assert.equal(
      hearts().childElementCount,
      heartsBeforeRelease,
      "Dragging does not count as a petting click",
    );
    assert(!button().hasPointerCapture(1));
    await flush(160);
    assert(
      mochiMiddle.height < 48 && mochiMiddle.width > 96,
      "Release overshoots into a squash",
    );
    pointer("pointermove", { target: window, kind: "mouse", x: 0, y: 0 });
    await flush(500);
    const placedAt = center();
    assert(
      placedAt > track.right - 66 && placedAt < track.right,
      "The right landing stays inside the work panel",
    );
    assert.equal(
      parseFloat(button().style.top) + parseFloat(button().style.height),
      100,
    );

    pointer("pointerdown", { x: placedAt });
    pointer("pointermove", { x: track.left, y: grabY });
    await flush(520);
    assert.equal(placement(), null, "Touch dragging cancels the hold gesture");
    pointer("pointercancel");
    await flush(550);
    assert.equal(save().home, 1, "An interrupted drag keeps the previous home");

    splitLayout.matches = false;
    splitListeners.forEach((request) => request());
    await flush();
    assert.equal(stage().style.width, "270px");
    assert(center() < viewport.getBoundingClientRect().right);
    assert.equal(
      save().homeScope,
      "footer",
      "A narrow view does not overwrite a saved desktop position",
    );
    splitLayout.matches = true;
    splitListeners.forEach((request) => request());
    await flush();
    assert(
      Math.abs(center() - placedAt) < 2,
      "Returning to desktop restores the footer position within pose rounding",
    );

    const catContextsBeforeRemount = audio.contexts.length;
    act(() => react.unmount());
    react = createRoot(parent);
    mount();
    await flush();
    assert(
      Math.abs(center() - placedAt) < 2,
      "The saved home is restored on remount within pose rounding",
    );
    assert.equal(button().getAttribute("aria-label"), "pixelpets.cat");

    assert.equal(
      audio.contexts.length,
      catContextsBeforeRemount,
      "Remounting does not start audio",
    );
    const catNotesBeforeClick = audio.oscillators.length;
    event(button(), "click", { detail: 0 });
    const catContext = audio.contexts.at(-1);
    assert.equal(audio.contexts.length, catContextsBeforeRemount + 1);
    assert(
      !("sound" in save()) &&
        !("weather" in save()) &&
        !("sound" in save().dog),
    );
    assert(
      audio.oscillators
        .slice(catNotesBeforeClick)
        .some(
          (osc) =>
            osc.started && osc.type === "sawtooth" && osc.frequency.first > 300,
        ),
      "Petting plays the original meow voice",
    );

    const audioStage = stage().querySelector("canvas").getBoundingClientRect();
    pointer("pointermove", {
      target: window,
      kind: "mouse",
      x: center(),
      y: audioStage.top + audioStage.height * 0.3,
    });
    await flush();
    await flush(320);
    const purr = audio.oscillators.findLast(
      (osc) => osc.frequency.value === 25,
    );
    assert(purr?.started, "A head stroke starts the original purr flutter");
    pointer("pointermove", { target: window, kind: "mouse", x: 0, y: 0 });
    await flush(400);
    assert(Number.isFinite(purr.stopAt), "Leaving the head releases the purr");
    await flush(450);
    assert(purr.disconnected);

    play();
    const beforeTrill = audio.oscillators.length;
    act(() => placement().click());
    const hasChirp = () =>
      audio.oscillators
        .slice(beforeTrill)
        .some(
          (osc) =>
            osc.started && osc.type === "triangle" && osc.frequency.first > 700,
        );
    for (let i = 0; i < 120 && !hasChirp(); i++) await flush(50);
    assert(
      hasChirp(),
      "The original trill plays when the cat reaches the fish",
    );
    const {
      homeScope: _homeScope,
      species: _species,
      dog: _dog,
      ...legacyPosition
    } = save();
    window.localStorage.setItem(key, JSON.stringify(legacyPosition));
    act(() => react.unmount());
    assert.equal(catContext.state, "closed");
    react = createRoot(parent);
    mount(true);
    await flush();
    assert(
      center() > 200 && center() < 300,
      "A pre-expansion right edge still restores below the summary cards",
    );
    const leftTrack = canvasBounds();
    pointer("pointerdown", {
      x: center(),
      kind: "mouse",
    });
    pointer("pointermove", {
      x: leftTrack.left - 40,
      y: leftTrack.top + 30,
      kind: "mouse",
    });
    await flush(70);
    pointer("pointerup", {
      x: leftTrack.left - 40,
      y: leftTrack.top + 30,
      kind: "mouse",
    });
    assert.equal(save().home, 0);
    assert.equal(save().homeScope, "footer");
    await flush(550);
    assert(
      center() > leftTrack.left && center() < leftTrack.left + 66,
      "The left landing stays inside the work panel",
    );

    const chooseSpecies = (value) => chooseSetting("summaryPetSpecies", value);
    const chooseBreed = (value) => chooseSetting("summaryDogBreed", value);
    const breedPicker = () => settingsControl("summaryDogBreed");
    const catSave = save();
    chooseSpecies("dog");
    await flush();
    assert.equal(save().species, "dog");
    assert.equal(button().getAttribute("aria-label"), "pixelpets.dog");
    assert.equal(window.getComputedStyle(button()).pointerEvents, "none");
    assert(dogDraws > 0, "The official Black Lab sprite is rendered");
    const contextsBeforeDogSound = audio.contexts.length;
    const officialBreeds = [
      "Golden Retriever",
      "Shiba Inu",
      "Corgi",
      "Beagle",
      "Siberian Husky",
      "Dalmatian",
      "German Shepherd",
      "Border Collie",
      "Dachshund",
      "Pug",
      "Black Lab",
      "Poodle",
      "Australian Shepherd",
      "Chihuahua",
    ];
    assert.equal(
      breedPicker().value,
      "Black Lab",
      "Legacy saves open with the Black Lab",
    );
    assert.deepEqual(
      Array.from(breedPicker().options, (choice) => choice.value),
      officialBreeds,
    );
    const profileBeforePetting = save();
    event(button(), "click", { detail: 0 });
    assert.equal(hearts().textContent, "♥");
    assert.deepEqual(save(), profileBeforePetting);
    assert.equal(audio.contexts.length, contextsBeforeDogSound + 1);
    const dogChannel = audio.gains.at(-1);

    const dogHome = canvasBounds();
    pointer("pointerdown", { kind: "mouse" });
    pointer("pointermove", { x: 700, y: dogHome.top + 26, kind: "mouse" });
    await flush(90);
    pointer("pointerup", { x: 700, y: dogHome.top + 26, kind: "mouse" });
    await flush(600);
    assert(
      Math.abs(center() - 700) < 7,
      "The dog can be dragged below the calendar",
    );
    assert.equal(save().dog.homeScope, "footer");
    assert.equal(
      save().home,
      catSave.home,
      "Dragging the dog preserves the cat's position",
    );

    const silhouettes = new Set();
    const dogBeforeBreedChanges = save().dog;
    for (const breed of officialBreeds) {
      breedPixels = [];
      chooseBreed(breed);
      assert(breedPixels.length > 0, `Selecting ${breed} redraws the dog`);
      silhouettes.add(breedPixels.join(";"));
      assert.deepEqual(save().dog, { ...dogBeforeBreedChanges, breed });
    }
    breedPixels = undefined;
    assert.equal(
      silhouettes.size,
      officialBreeds.length,
      "All 14 breeds render distinctly",
    );
    chooseBreed("Corgi");
    await flush(750);
    assert.equal(audio.contexts.length, contextsBeforeDogSound + 1);
    const beforeDogGreeting = audio.oscillators.length;
    event(button(), "click", { detail: 0 });
    await flush();
    const dogGreeting = audio.oscillators.slice(beforeDogGreeting);
    assert(
      dogGreeting.some(
        (note) =>
          note.type === "sawtooth" &&
          note.frequency.first > 370 &&
          note.frequency.first < 440,
      ),
      "Clicking the dog plays the Corgi's original bark",
    );
    await flush(850);
    await flush(420);
    const fishBeforeBall = fishDraws;
    pointer("pointerdown", { kind: "mouse" });
    await flush(500);
    pointer("pointerup", { kind: "mouse" });
    await flush();
    assert.equal(placement(), null);
    const launch = ballFrames[0];
    assert(launch?.y < 140, "Holding the dog throws the ball into the air");
    showView("year");
    await flush();
    showView("analysis");
    await flush();
    assert.equal(stage().hidden, false);
    assert(
      ballFrames.length > 1,
      "The ball stays in motion across workspace views",
    );
    assert(feeding);
    chooseBreed("Siberian Husky");
    assert(feeding, "A breed change preserves the fetch in progress");
    for (let i = 0; i < 260 && feeding; i++) await flush(20);
    assert(!feeding, "The dog brings the ball back and can play again");
    const landing = ballFrames.findIndex(({ y }) => y === 208);
    assert(landing > 0, "The ball lands on the footer");
    assert(
      ballFrames
        .slice(landing + 1)
        .some(({ x, y }) => x > launch.x + 35 && y < 195),
      "The ball bounces and is lifted again by the dog",
    );
    const delivered = ballFrames.at(-1);
    assert.equal(delivered.y, 208);
    assert(
      Math.abs(delivered.x / 2 - 700) < 18,
      "The dog drops the ball near its home",
    );
    assert.equal(fishDraws, fishBeforeBall);
    showView("month");
    const fetchPant = audio.bufferSources.findLast(
      (voice) => voice.loop && !Number.isFinite(voice.stopAt),
    );
    assert(fetchPant?.started, "Returning the ball starts the panting sound");
    assert(
      audio.oscillators.some(
        (note) =>
          note.frequency.value === 3.1 / 1.08 && !Number.isFinite(note.stopAt),
      ),
      "The active pant loop uses the new breed's voice after a switch",
    );
    chooseSpecies("cat");
    await flush();
    assert(
      dogChannel.disconnected,
      "Switching pets detaches the dog's audio output",
    );
    assert(
      Number.isFinite(fetchPant.stopAt),
      "Switching pets stops the dog's pant loop",
    );
    assert.equal(
      audio.contexts.at(-1).state,
      "closed",
      "Switching to the cat closes dog audio",
    );
    assert.equal(button().getAttribute("aria-label"), "pixelpets.cat");
    assert.equal(coatPicker().value, "Calico");
    assert.equal(breedPicker(), null);
    chooseSpecies("dog");
    assert.equal(breedPicker().value, "Siberian Husky");
    const dogSave = save().dog;
    const contextsBeforeReload = audio.contexts.length;
    act(() => react.unmount());
    react = createRoot(parent);
    mount(true);
    await flush();
    assert.equal(button().getAttribute("aria-label"), "pixelpets.dog");
    assert.deepEqual(save().dog, dogSave);
    assert.equal(stage().querySelector('input[type="checkbox"]'), null);
    assert.equal(
      audio.contexts.length,
      contextsBeforeReload,
      "Saved sound does not autoplay on reload",
    );
    assert.equal(
      breedPicker().value,
      "Siberian Husky",
      "The selected breed survives a reload",
    );
    assert(
      Math.abs(center() - 700) < 7,
      "The selected dog returns to its saved footer position",
    );

    ballFrames.length = 0;
    await flush(5000);
    keyboard(document.body, "a");
    await flush(5000);
    assert.equal(ballFrames.length, 0, "Typing resets the dog's idle wait");
    hidden = true;
    act(() => document.dispatchEvent(new window.Event("visibilitychange")));
    await flush(60000);
    assert.equal(
      ballFrames.length,
      0,
      "Self-play does not start in a hidden tab",
    );
    hidden = false;
    act(() => document.dispatchEvent(new window.Event("visibilitychange")));

    await flush(7600);
    const nudge = ballFrames[0];
    assert(
      nudge?.y > 150 && nudge.y < 208,
      "The ball appears low beside the dog's nose",
    );
    await flush(150);
    assert.deepEqual(
      ballFrames.at(-1),
      nudge,
      "The dog bows before pushing the ball",
    );
    await flush(240);
    assert(
      ballFrames.at(-1).x > nudge.x,
      "The dog pushes the ball away on its own",
    );
    assert(feeding, "Self-play uses the same fetch in-progress state");
    for (let i = 0; i < 260 && feeding; i++) await flush(20);
    assert(!feeding, "The dog delivers the ball without a manual throw");
    const autoLanding = ballFrames.findIndex(({ y }) => y === 208);
    assert(autoLanding > 0);
    assert(
      ballFrames.slice(autoLanding + 1).some(({ y }) => y < 180),
      "The dog carries the ball back",
    );
    const autoReturn = ballFrames.at(-1);
    assert.equal(autoReturn.y, 208);
    assert(
      Math.abs(autoReturn.x / 2 - 700) < 18,
      "Self-play brings the ball to the saved footer spot",
    );
    assert.equal(
      audio.contexts.length,
      contextsBeforeReload,
      "Self-play does not unlock audio",
    );
    assert.deepEqual(
      save().dog,
      dogSave,
      "Self-play preserves the saved dog profile",
    );

    await flush(12000);
    assert.deepEqual(
      ballFrames.at(-1),
      autoReturn,
      "The returned ball rests before another game",
    );
    await flush(44000);
    assert(
      ballFrames.at(-1).y < 208,
      "The dog can start another game after a quiet interval",
    );
    assert.equal(settingsControl("summaryDogBreed").value, "Siberian Husky");
    chooseSetting("summaryDogBreed", "Corgi");
    assert.equal(save().dog.breed, "Corgi");
    assert.equal(coatChanges.at(-1), "Corgi");
    chooseSetting("summaryPetSpecies", "cat");
    await flush();
    assert.equal(button().getAttribute("aria-label"), "pixelpets.cat");
    assert.equal(coatPicker().value, "Calico");
    chooseSetting("summaryPetSpecies", "dog");
    await flush();
    assert.equal(button().getAttribute("aria-label"), "pixelpets.dog");
    assert.equal(settingsControl("summaryDogBreed").value, "Corgi");

    chooseSpecies("off");
    assert.equal(save().enabled, false);
    assert.equal(speciesPicker().value, "off");
    assert.equal(breedPicker().disabled, true);
    assert.equal(stage(), null);
    assert.equal(frames.size, 0);
    assert.equal(layouts.size, 0);

    act(() => react.unmount());
    react = createRoot(parent);
    mount(true);
    assert.equal(speciesPicker().value, "off");
    assert.equal(breedPicker().disabled, true);
    assert.equal(stage(), null);
    chooseSpecies("dog");
    await flush();
    assert.equal(button().getAttribute("aria-label"), "pixelpets.dog");
    assert.equal(breedPicker().disabled, false);
    assert.equal(breedPicker().value, "Corgi");
  } finally {
    act(() => react.unmount());
    dom.window.close();
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    delete globalThis.document;
    delete globalThis.window;
  }
}

function verifyPublished() {
  const site = path.join(root, "_site");
  const manifest = JSON.parse(read(site, "workspace/.vite/manifest.json"));
  const shell = { self: {} };
  vm.runInNewContext(read(site, "offline-shell.js"), shell);
  const offline = shell.self.WORKTIME_SHELL.assets;
  const workspace = manifest["src/workspace-entry.ts"].file;
  assert(offline.includes("workspace/" + workspace));
  const published = [
    workspace,
    ...offline
      .filter((file) => /^workspace\/.+\.js$/.test(file))
      .map((file) => file.slice(10)),
  ]
    .map((file) => read(site, "workspace/" + file))
    .join("\n");
  assert(published.includes("worktime.pixelpets.v1"));
  assert(!published.includes("pixelpets.settings"));
  assert(!published.includes("pixelpets.affection"));
  assert(!published.includes("pixelpets.mood"));
  assert(published.includes("settingsPageTab"));
  assert(published.includes("pageDisplaySettingsPane"));
  assert(published.includes("overtimeApplicationEnabledLabel"));
  assert(published.includes("summaryCatCoat"));
  assert(published.includes("morePetSettingsTab"));
  assert.doesNotMatch(published, /topPetSettingsTitle|toggleTopPets/);
  assert(published.includes("summaryDogBreed"));
  assert(published.includes("summary-pet-pickers"));
  assert(published.includes("pixelpets.off"));
  assert(!published.includes("summaryPetWeather"));
  assert(!published.includes("summaryPetSound"));
  const locales = vm.createContext({ WorkTimeApp: { data: {} } });
  for (const language of ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"]) {
    vm.runInContext(
      read(site, "assets/js/locales/runtime/" + language + ".js"),
      locales,
    );
    const catalog = locales.WorkTimeApp.data.locales[language];
    assert(catalog["settings.page"], language + " page settings label");
    assert(catalog["pixelpets.coat"], language + " cat coat label");
    assert(catalog["pixelpets.off"], language + " off option label");
    assert.match(catalog["pixelpets.catGestures"], /Shift\+Enter/);
    assert.match(catalog["pixelpets.dogGestures"], /Shift\+Enter/);
    for (const removed of ["settings", "name", "save", "affection", "mood"])
      assert(
        !Object.hasOwn(catalog, "pixelpets." + removed),
        language + " " + removed,
      );
    if (!pageSettingsOnly) {
      assert(catalog["pixelpets.breed"], language + " dog breed label");
      for (let index = 0; index < 14; index++)
        assert(
          catalog["pixelpets.breed." + index],
          `${language} dog breed ${index}`,
        );
    }
  }
  assert.equal(
    locales.WorkTimeApp.data.locales["zh-CN"]["pixelpets.off"],
    "关闭",
  );
  if (pageSettingsOnly) return;
  assert(published.includes("pixelpets.catGestures"));
  assert(published.includes("pixelpets.drop"));
  assert(published.includes("pixelpets.species"));
  assert(published.includes("pixelpets.dogGestures"));
  assert(published.includes("nudgeBall"));
  assert(published.includes("pixelpets.breed"));
  assert(published.includes("#2f3138") && published.includes("#d8e84a"));
  assert(published.includes("beginDrag") && published.includes("endDrag"));
  assert(published.includes("homeScope"));
  const css = readWorkspaceCss(path.join(site, "workspace"));
  assert.match(
    css,
    /\.hw-combobox\[data-disabled=(?:"true"|true)\]\{[^}]*opacity:\s*(?:0?\.5)/,
    "Disabled dropdowns are dimmed in the published stylesheet",
  );
  assert(css.includes("summary-pet-heart"));
  const triggerStyle =
    css.match(/\.summary-pet-trigger\s*\{([^}]+)/)?.[1] ?? "";
  assert.match(triggerStyle, /outline:\s*(?:none|0)/);
  assert.match(triggerStyle, /pointer-events:\s*none/);
  assert.match(
    css,
    /\.summary-pet-trigger\[data-species=(?:"cat"|cat)\]\s*\{[^}]*pointer-events:\s*auto/,
  );
  assert(!css.includes("summary-pet-settings"));
  assert(css.includes("summary-pet-placement"));
  assert.match(
    css,
    /\.summary-pet\s*\{[^}]*--workspace-pet-fade:\s*(?:240ms|\.24s)[^}]*transition:[^}]*opacity/,
    "the summary pet has a published opacity transition",
  );
  assert.match(
    css,
    /\.workspace\.is-game-expanded\s+\.summary-pet\s*\{[^}]*opacity:\s*0/,
    "workspace expansion fades the summary pet",
  );
  const petLayer = css.match(/\.summary-pet\{[^}]*?z-index:\s*(\d+)/);
  assert.match(css, /\.summary-pet\s*\{[^}]*pointer-events:\s*none/);
  const dividerLayer = css.match(
    /\.workspace-column-divider\{[^}]*?z-index:\s*(\d+)/,
  );
  assert(
    Number(petLayer?.[1]) > Number(dividerLayer?.[1]),
    "The published stylesheet paints the cat above the divider",
  );
  assert(
    read(site, "licenses/pixelpets.txt").includes(
      "Copyright (c) 2026 JOhnsonKC201",
    ),
  );
}

verifyPet()
  .then(() => {
    if (process.argv.includes("--published")) {
      verifyPublished();
      console.log(
        pageSettingsOnly
          ? "Published page settings and translations verified."
          : "Published summary pet resources and offline assets verified.",
      );
    }
    console.log(
      pageSettingsOnly
        ? "Page settings switch, live cat coat updates and storage verified."
        : "Summary pet layout, gestures, Canvas animation and storage verified.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
