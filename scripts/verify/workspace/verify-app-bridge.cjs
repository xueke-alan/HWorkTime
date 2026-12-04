"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { JSDOM } = require("jsdom");
const { createElement } = require("react");
const { flushSync } = require("react-dom");
const { createRoot } = require("react-dom/client");

const root = path.resolve(__dirname, "../../..");
const read = (file, directory = root) =>
  fs.readFileSync(path.join(directory, file), "utf8");

function loadSource(file, imports = {}, globals = {}) {
  const module = { exports: {} };
  const resolve = (name) =>
    Object.hasOwn(imports, name) ? imports[name] : require(name);
  const { outputText } = ts.transpileModule(read(file), {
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
  return module.exports;
}

const { createAppBridge } = loadSource("src/workspace/app-bridge.ts");
const playback = (title, paused = false, canControl = true) => ({
  kind: "playback",
  title,
  paused,
  canControl,
});

function verifyBridge() {
  const bridge = createAppBridge();
  const updates = [];
  const unsubscribe = bridge.subscribeFooter((items) => updates.push(items));
  const current = () => updates.at(-1);
  assert.deepEqual(current(), []);

  const calls = [];
  const music = bridge.register("music", { toggle: () => calls.push("music") });
  const pet = bridge.register("pet", { toggle: () => calls.push("pet") });
  assert.throws(() => bridge.register("music"));
  assert.deepEqual(current(), []);
  const status = { kind: "text", label: "Pet", text: "Sleeping" };
  pet.publishFooter(status);
  const sleeping = current();
  status.text = "Hungry";
  assert.equal(sleeping[0].status.text, "Sleeping");
  music.publishFooter(playback("First track"));
  assert.deepEqual(
    current().map(({ appId }) => appId),
    ["music", "pet"],
  );
  let late;
  const unsubscribeLate = bridge.subscribeFooter((items) => (late = items));
  assert.deepEqual(late, current());
  const before = updates.length;
  music.publishFooter(playback("First track"));
  assert.equal(updates.length, before, "Equivalent states need no repaint");
  assert.equal(bridge.dispatch("music", "toggle"), true);
  assert.equal(bridge.dispatch("pet", "toggle"), true);
  assert.equal(bridge.dispatch("music", "toString"), false);
  assert.equal(bridge.dispatch("absent", "toggle"), false);
  assert.deepEqual(calls, ["music", "pet"]);

  unsubscribeLate();
  const lastLate = late;
  music.publishFooter(null);
  assert.deepEqual(
    current().map(({ appId }) => appId),
    ["pet"],
  );
  assert.equal(late, lastLate);
  assert.equal(bridge.dispatch("music", "toggle"), true);
  music.dispose();
  assert.equal(bridge.dispatch("music", "toggle"), false);
  const replacement = bridge.register("music");
  replacement.publishFooter(playback("New session"));
  music.publishFooter(playback("Stale session"));
  music.dispose();
  assert.equal(current().at(-1).status.title, "New session");
  pet.dispose();
  assert.deepEqual(
    current().map(({ appId }) => appId),
    ["music"],
  );
  unsubscribe();
  const last = current();
  replacement.dispose();
  assert.equal(current(), last);

  const active = bridge.register("navigation");
  bridge.subscribeFooter(([item]) => {
    if (item?.status.text === "Opening")
      active.publishFooter({ kind: "text", label: "Navigation", text: "Open" });
  });
  const observed = [];
  bridge.subscribeFooter(([item]) => observed.push(item?.status.text));
  active.publishFooter({ kind: "text", label: "Navigation", text: "Opening" });
  assert.deepEqual(observed, [undefined, "Open"]);
}

async function verifyFooters() {
  const dom = new JSDOM(
    `<footer class="calendar-footer"><span class="site-meta">
      <button class="site-update-button" type="button">
        <span class="site-update-sizer">HWorkTime <span id="siteVersion">4.1.0</span></span>
        <span class="site-update-label"></span>
      </button>
      <span class="site-update-status" role="status"></span>
    </span></footer><section></section>`,
    { pretendToBeVisual: true },
  );
  const { window } = dom;
  const { document } = window;
  const bridge = createAppBridge();
  const WorkTimeApp = {
    i18n: { t: (key) => key },
    services: {
      appBridge: bridge,
      pwaInstall: { subscribeUpdate: () => () => {} },
    },
    ui: { numbers: { set() {}, settle() {} } },
  };
  const playbackView = loadSource(
    "src/music/playback.tsx",
    {
      "antd/es/button": (props) => createElement("button", props),
      "../ApplicationTheme": { useLanguage() {} },
      "../tabler-icons": loadSource("src/tabler-icons.tsx"),
    },
    {
      WorkTimeApp,
      ResizeObserver: class {
        observe() {}
        disconnect() {}
      },
    },
  );
  const { mountFooterApps } = loadSource(
    "src/workspace/footer-apps.tsx",
    {
      "../music/playback": playbackView,
      "../tabler-icons": loadSource("src/tabler-icons.tsx"),
      "../mount-view": {
        mountView(host) {
          const view = createRoot(host);
          return {
            render: (content) => flushSync(() => view.render(content)),
            dispose: () => view.unmount(),
          };
        },
      },
    },
    { document, WorkTimeApp },
  );
  WorkTimeApp.ui.mountFooterApps = mountFooterApps;
  vm.runInNewContext(read("assets/js/ui/workspace.js"), {
    document,
    WorkTimeApp,
    clearTimeout,
  });

  const calendar = document.querySelector("footer");
  const expanded = document.querySelector("section");
  const dividers = (host) => host.querySelectorAll(".site-footer-divider");
  const slot = (host) => host.querySelector(".site-music-slot");
  const animations = [];
  const widths = ({ keyframes }) =>
    Array.from(keyframes, ({ inlineSize }) => inlineSize);
  const { getBoundingClientRect } = window.HTMLElement.prototype;
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.classList.contains("site-music-slot"))
      return {
        width: this.classList.contains("is-moving") ? this.paintedWidth : 150,
      };
    return getBoundingClientRect.call(this);
  };
  window.HTMLElement.prototype.animate = function (keyframes, options) {
    assert.ok(this.classList.contains("site-music-slot"));
    const animation = {
      keyframes,
      duration: options.duration,
      cancel() {
        this.cancelled = true;
      },
    };
    animations.push(animation);
    return animation;
  };
  globalThis.window = window;
  let disposeCalendar, disposeExpanded;
  try {
    disposeCalendar = WorkTimeApp.ui.createSiteFooter(calendar);
    assert.equal(calendar.querySelector(".site-music-controls"), null);
    assert.equal(calendar.querySelector(".site-app-status"), null);
    assert.equal(dividers(calendar).length, 0);
    let opened = 0;
    const pet = bridge.register("pet", { open: () => opened++ });
    pet.publishFooter({ kind: "text", label: "Pet", text: "<b>Sleeping</b>" });
    assert.equal(dividers(calendar).length, 1);
    let paused = false;
    let title = "First track";
    const music = bridge.register("music", {
      toggle() {
        paused = !paused;
        music.publishFooter(playback(title, paused));
      },
      next() {
        title = "Next track";
        music.publishFooter(playback(title, paused));
      },
      previous() {
        title = "First track";
        music.publishFooter(playback(title, paused));
      },
    });
    music.publishFooter(playback(title));
    disposeExpanded = WorkTimeApp.ui.createSiteFooter(expanded, true);
    assert.equal(document.querySelectorAll("#siteVersion").length, 1);
    assert.deepEqual(animations.map(widths), [
      ["0px", "150px"],
      ["0px", "150px"],
    ]);
    assert.deepEqual(
      animations.map(({ duration }) => duration),
      [240, 240],
    );

    const button = (host, action) =>
      host.querySelector(`[data-music-action="${action}"]`);
    const song = (host) =>
      host.querySelector(".site-music-name").getAttribute("data-hint-text");
    for (const host of [calendar, expanded]) {
      assert.equal(song(host), "First track");
      const text = host.querySelector(".site-app-status");
      assert.equal(text.textContent, "Pet · <b>Sleeping</b>");
      assert.equal(text.querySelector("b"), null);
      const [betweenApps, beforeMeta] = dividers(host);
      assert.equal(dividers(host).length, 2);
      assert.equal(text.nextElementSibling, betweenApps);
      assert.equal(betweenApps.nextElementSibling, slot(host));
      assert.equal(
        beforeMeta.previousElementSibling,
        host.querySelector(".site-music-controls"),
      );
      assert.ok(
        slot(host).parentElement.nextElementSibling.matches(".site-meta"),
      );
      assert.equal(beforeMeta.getAttribute("aria-hidden"), "true");
      assert.equal(beforeMeta.parentElement.style.inlineSize, "150px");
    }
    const petState = {
      kind: "pet",
      name: "Mochi",
      growthText: "Child",
      sprite: "resources/img/character/chara_95b.png",
      frameSize: 24,
      pose: "awake",
      hunger: 62,
      moodLevel: "bored",
      actionLabel: "View companion details",
      openLabel: "Open Pocket Companion",
      hintText: "Mood\t28%\nFullness\t62%\nSleep status\tAwake",
    };
    pet.publishFooter(petState);
    const petButton = calendar.querySelector("button.site-pet-status");
    assert.equal(
      petButton.getAttribute("aria-label"),
      "View companion details",
    );
    assert.equal(petButton.getAttribute("aria-expanded"), "false");
    assert.equal(petButton.getAttribute("aria-controls"), "siteHint");
    assert.equal(petButton.dataset.hintTrigger, "click");
    assert.equal(petButton.getAttribute("title"), null);
    assert.equal(petButton.dataset.hint, "detail");
    assert.equal(petButton.dataset.hintText, petState.hintText);
    assert.equal(petButton.dataset.hintPetName, petState.name);
    assert.equal(petButton.dataset.hintPetOpenLabel, petState.openLabel);
    assert.equal(petButton.dataset.hintPetGrowth, petState.growthText);
    pet.publishFooter({ ...petState, growthText: "Teen" });
    assert.equal(petButton.dataset.hintPetGrowth, "Teen");
    assert.equal(petButton.dataset.hintPetSprite, petState.sprite);
    assert.equal(petButton.dataset.hintPetFrameSize, "24");
    assert.equal(petButton.dataset.hintPetPose, "awake");
    assert.deepEqual(
      Array.from(petButton.querySelectorAll("svg"), (icon) => [
        icon.getAttribute("width"),
        icon.getAttribute("height"),
      ]),
      [
        ["19", "19"],
        ["18", "18"],
      ],
    );
    const icons = (element) =>
      Array.from(element.querySelectorAll("use"), (icon) =>
        icon.getAttribute("href"),
      );
    assert.equal(petButton.textContent, "62");
    assert.deepEqual(icons(petButton), ["#icon-mood-annoyed", "#icon-salad"]);
    const asleep = "Mood\t28%\nFullness\t62%\nSleep status\tAsleep";
    pet.publishFooter({ ...petState, hintText: asleep, pose: "asleep" });
    assert.equal(petButton.dataset.hintText, asleep);
    assert.equal(petButton.dataset.hintPetPose, "asleep");
    pet.publishFooter({
      ...petState,
      hintText: asleep,
      name: "Bun",
      pose: "asleep",
    });
    assert.equal(petButton.dataset.hintPetName, "Bun");
    for (const [moodLevel, icon] of [
      ["neutral", "#icon-mood-empty"],
      ["amused", "#icon-mood-happy"],
    ]) {
      pet.publishFooter({ ...petState, moodLevel });
      assert.deepEqual(icons(petButton), [icon, "#icon-salad"]);
      assert.deepEqual(
        icons(expanded.querySelector("button.site-pet-status")),
        [icon, "#icon-salad"],
      );
    }
    petButton.click();
    expanded.querySelector("button.site-pet-status").click();
    assert.equal(opened, 0);
    pet.publishFooter({
      ...petState,
      sprite: "resources/img/misc/egg_normal_01.png",
      growthText: "",
      frameSize: 16,
      pose: "egg",
      hunger: null,
      moodLevel: null,
      hintText: "Hatching",
    });
    const egg = expanded.querySelector("button.site-pet-status");
    assert.equal(egg.dataset.hintPetName, "Mochi");
    assert.equal(egg.dataset.hintPetGrowth, "");
    assert.equal(egg.dataset.hintPetFrameSize, "16");
    assert.equal(egg.dataset.hintPetPose, "egg");
    assert.equal(egg.dataset.hintText, "Hatching");
    assert.equal(egg.textContent, "Hatching");
    assert.deepEqual(icons(egg), []);
    button(expanded, "toggle").click();
    assert.equal(paused, true);
    assert.equal(button(calendar, "toggle").dataset.glyph, "play");
    assert.equal(button(expanded, "toggle").dataset.glyph, "play");
    button(calendar, "next").click();
    assert.equal(song(expanded), "Next track");
    button(expanded, "previous").click();
    assert.equal(song(calendar), "First track");
    music.publishFooter(playback(title, paused, false));
    assert.equal(button(calendar, "toggle").disabled, true);
    button(calendar, "toggle").click();
    assert.equal(paused, true);
    assert.equal(
      animations.length,
      2,
      "Playback updates don't restart the reveal",
    );
    slot(calendar).paintedWidth = 90;
    slot(expanded).paintedWidth = 60;
    music.publishFooter(null);
    assert.ok(slot(calendar).hasAttribute("inert"));
    assert.ok(animations[0].cancelled && animations[1].cancelled);
    assert.deepEqual(animations.slice(2).map(widths), [
      ["90px", "0px"],
      ["60px", "0px"],
    ]);
    slot(calendar).paintedWidth = 30;
    slot(expanded).paintedWidth = 25;
    music.publishFooter(playback(title, paused));
    assert.ok(!slot(calendar).hasAttribute("inert"));
    assert.deepEqual(animations.slice(4).map(widths), [
      ["30px", "150px"],
      ["25px", "150px"],
    ]);
    animations[2].onfinish();
    animations[3].onfinish();
    assert.ok(slot(calendar));
    animations[4].onfinish();
    animations[5].onfinish();
    assert.ok(!slot(calendar).classList.contains("is-moving"));
    music.dispose();
    animations[6].onfinish();
    animations[7].onfinish();
    assert.equal(calendar.querySelector(".site-music-controls"), null);
    assert.equal(expanded.querySelector(".site-music-controls"), null);
    assert.ok(calendar.querySelector(".site-pet-status"));
    assert.equal(dividers(calendar).length, 1);
    assert.equal(dividers(expanded).length, 1);
    disposeExpanded();
    disposeExpanded = undefined;
    pet.dispose();
    assert.equal(calendar.querySelector(".site-pet-status"), null);
    assert.equal(dividers(calendar).length, 0);
    assert.equal(expanded.querySelector("footer"), null);
  } finally {
    disposeExpanded?.();
    disposeCalendar?.();
    await new Promise(setImmediate);
    delete globalThis.window;
    window.close();
  }
  assert.equal(calendar.querySelector(".site-footer-status"), null);
  assert.ok(calendar.querySelector(".site-meta"));
}

function verifyArtifacts(site) {
  const fromSite = (file) => read(file, site);
  const manifest = JSON.parse(fromSite("workspace/.vite/manifest.json"));
  const entry = "src/workspace-entry.ts";
  const visited = new Set();
  function collectModules(id) {
    if (visited.has(id)) return "";
    visited.add(id);
    const { file, imports = [] } = manifest[id];
    return [fromSite("workspace/" + file), ...imports.map(collectModules)].join(
      "\n",
    );
  }
  const online = collectModules(entry);
  assert.ok(
    fromSite("index.html").includes(
      `content="workspace/${manifest[entry].file}"`,
    ),
  );
  assert.match(online, /subscribeFooter/);
  assert.match(online, /site-app-status/);
  assert.match(online, /site-footer-divider/);
  assert.match(fromSite("assets/css/site.css"), /\.site-footer-divider\{/);
  assert.match(
    fromSite("assets/js/ui/core-runtime.min.js"),
    /\.mountFooterApps\(/,
  );

  const loader = fromSite("assets/js/ui/workspace-file.min.js");
  const localEntry = loader.match(
    /loadFileWorkspace\s*=.*?\.load\("([a-f0-9]+)"\)/,
  )?.[1];
  assert.ok(localEntry, "Local workspace entry must be available");
  visited.clear();
  function collectFileChunks(id) {
    if (visited.has(id)) return "";
    visited.add(id);
    const source = fromSite(`assets/js/ui/file-chunks/${id}.js`);
    const imports = source.match(
      /fileChunks\.define\("[a-f0-9]+",(\{[^}]*\}),/,
    );
    assert.ok(imports, `Local workspace chunk ${id} must declare dependencies`);
    const dependencies = Object.values(JSON.parse(imports[1]));
    return [source, ...dependencies.map(collectFileChunks)].join("\n");
  }
  const local = collectFileChunks(localEntry);
  assert.match(local, /subscribeFooter/);
  assert.match(local, /site-app-status/);
  assert.match(local, /site-footer-divider/);
  for (const glyph of ["salad", "mood-annoyed", "mood-empty", "mood-happy"]) {
    const id = `icon-${glyph}`;
    assert.ok(fromSite("index.html").includes(`<symbol id="${id}"`));
    assert.ok(online.includes(`#${id}`));
    assert.ok(local.includes(`#${id}`));
  }

  const self = {};
  vm.runInNewContext(fromSite("offline-shell.js"), { self });
  const { version } = require("../../../package.json");
  assert.equal(self.WORKTIME_SHELL.version, version);
  assert.equal(
    JSON.parse(fromSite(".worktime-installed-version")).version,
    version,
  );
  const music = self.WORKTIME_SHELL.apps.find(({ id }) => id === "music");
  const runtime = "assets/js/ui/music-runtime.min.js";
  assert.ok(music.files.some((file) => file.split("?")[0] === runtime));
  assert.match(fromSite(runtime), /\.appBridge\b/);
  assert.match(fromSite(runtime), /\.publishFooter\(/);
  console.log(
    "App bridge assets verified for published and local workspace entry points.",
  );
}

async function main() {
  verifyBridge();
  await verifyFooters();
  console.log(
    "App bridge subscriptions, app isolation, dispatch and shared footers passed.",
  );
  if (process.argv[2]) verifyArtifacts(path.resolve(process.argv[2]));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
