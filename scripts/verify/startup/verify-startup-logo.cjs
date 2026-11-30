"use strict";

// Exercise the real first-paint markup and startup lifetime without a browser.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
if (published) {
  const site = path.join(root, "_site");
  const scopedMotionAssets = new Set([
    "assets/js/ui/application-runtime.min.js",
    "assets/js/ui/calendar.js",
    "assets/js/ui/view-runtime.min.js",
    "assets/js/ui/startup-runtime.min.js",
  ]);
  const manifest = { self: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(site, "offline-shell.js"), "utf8"),
    manifest,
  );
  const core = new Set(
    manifest.self.WORKTIME_SHELL.assets.map((url) => url.split("?")[0]),
  );
  for (const asset of core) {
    if (!/\.(?:css|html|m?js|svg)$/.test(asset)) continue;
    const file = path.join(site, asset);
    const contents = fs.readFileSync(file, "utf8");
    // Local interaction fallbacks must stay scoped away from the startup animation.
    let startupMotion = contents;
    if (scopedMotionAssets.has(asset))
      startupMotion = contents.replaceAll(
        "(prefers-reduced-motion: reduce)",
        "",
      );
    if (asset.endsWith(".css") && contents.includes("prefers-reduced-motion")) {
      const css = postcss.parse(contents);
      css.walkAtRules("media", (rule) => {
        if (
          rule.params.includes("prefers-reduced-motion") &&
          rule.nodes.every(
            (node) =>
              (node.type === "rule" &&
                /^(?:\.theme-selection$|body\s+\.calendar\s+\.batch-date-checkbox(?:\s|>|$))/.test(
                  node.selector,
                )) ||
              (node.type === "atrule" &&
                node.name === "keyframes" &&
                node.params === "batch-checkbox-enter"),
          )
        )
          rule.remove();
      });
      startupMotion = css.toString();
    }
    assert.doesNotMatch(
      startupMotion,
      /prefers-reduced-motion|data-reduced-motion|worktime:motionchange/i,
      `System motion preference rule in ${asset}`,
    );
  }
  assert.doesNotMatch(
    fs.readFileSync(path.join(site, "assets/js/startup.js"), "utf8"),
    /prefers-reduced-motion|data-reduced-motion|worktime:motionchange/i,
  );
}
const html = fs.readFileSync(
  path.join(root, published ? "_site/index.html" : "index.html"),
  "utf8",
);
const logo = fs
  .readFileSync(path.join(root, "assets/icons/hworktime-wordmark.svg"), "utf8")
  .trim();
assert.equal(
  html.match(/<svg id="startupLogo" [\s\S]*?<\/svg>/)?.[0],
  logo.replace("<svg ", '<svg id="startupLogo" '),
);
assert.ok(
  html.indexOf('id="startupSplash"') < html.indexOf('id="worktime-app"'),
);
assert.ok(html.includes('class="startup-ticks"'));
assert.ok(
  !html.includes("startupDate"),
  "No date text or date listeners remain",
);
assert.ok(
  !html.includes("html.app-revealing .sidebar-brand-logo"),
  "The real header logo follows the homepage reveal",
);
const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
postcss.parse(css);
assert.ok(css.includes("width:min(480px,calc(100vw - 48px))"));
assert.doesNotMatch(css, /prefers-reduced-motion/);
assert.match(css, /\.startup-tick-light\{animation:startup-time[^}]*infinite/);
const homeFade = postcss
  .parse(css)
  .nodes.find(
    (node) => node.name === "keyframes" && node.params === "startup-home-in",
  );
homeFade.walkDecls((declaration) =>
  assert.equal(
    declaration.prop,
    "opacity",
    "Homepage enters without position changes",
  ),
);

const homeRule = postcss
  .parse(css)
  .nodes.find((node) => node.selector === "html.app-revealing #worktime-app>*");
assert.ok(
  homeRule,
  "Fade real homepage boxes, not their display:contents host",
);
assert.ok(
  fs
    .readFileSync(path.join(root, "assets/css/layout.css"), "utf8")
    .includes("#worktime-app { display: contents; }"),
);
const hiddenRule = postcss
  .parse(css)
  .nodes.find((node) => node.selector === "html.app-loading #worktime-app>*");
assert.equal(
  hiddenRule.nodes.find((node) => node.prop === "opacity").value,
  "0",
  "Keep actual homepage boxes transparent during splash and pause",
);
assert.ok(css.includes("html.app-splash-hidden #startupSplash{display:none}"));
assert.ok(css.includes("html.app-revealing #startupSplash{display:none}"));

let source = fs.readFileSync(path.join(root, "assets/js/startup.js"), "utf8");
if (published) {
  const bundle = fs.readFileSync(
    path.join(root, "_site/assets/js/ui/startup-runtime.min.js"),
    "utf8",
  );
  const candidates = [];
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "CallExpression" &&
      ["ArrowFunctionExpression", "FunctionExpression"].includes(
        node.callee.type,
      )
    ) {
      const content = bundle.slice(node.start, node.end);
      if (
        content.includes('"startupSplash"') &&
        content.includes("appRevealFallback")
      )
        candidates.push(node);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(acorn.parse(bundle, { ecmaVersion: "latest" }));
  const startup = candidates.sort(
    (a, b) => a.end - a.start - (b.end - b.start),
  )[0];
  assert.ok(startup, "Published runtime includes the sequential splash reveal");
  source = bundle.slice(startup.start, startup.end);
}
const tick = () => new Promise(setImmediate);
async function fixture({
  reduced = false,
  loading = true,
  splashExists = true,
  fails = false,
  appState = "ready",
} = {}) {
  const document = new EventTarget();
  const window = new EventTarget();
  const classes = new Set(loading ? ["app-loading"] : []);
  document.documentElement = {
    dataset: { appState },
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
  };
  const frames = new Map();
  const timers = new Map();
  let sequence = 0,
    animation,
    backgroundRequests = 0,
    warmed = 0;
  const splash = {
    animate(keyframes, options) {
      if (fails) throw Error("Animation unavailable");
      let finish;
      animation = {
        keyframes,
        options,
        finished: new Promise((resolve) => {
          finish = resolve;
        }),
        cancel() {
          animation.cancelled = true;
          finish();
        },
        finish: () => finish(),
      };
      return animation;
    },
  };
  Object.assign(document, {
    readyState: "complete",
    fonts: { ready: Promise.resolve() },
    getElementById: () => (splashExists ? splash : null),
  });
  window.matchMedia = () => ({ matches: reduced });
  vm.runInNewContext(source, {
    document,
    window,
    AbortController,
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    requestAnimationFrame: (callback) => {
      frames.set(++sequence, callback);
      return sequence;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout: (callback, delay) => {
      timers.set(++sequence, { callback, delay });
      return sequence;
    },
    clearTimeout: (id) => timers.delete(id),
    WorkTimeApp: {
      ui: {
        background: {
          reveal() {
            assert.ok(
              !classes.has("app-loading") && !classes.has("app-revealing"),
            );
            backgroundRequests++;
          },
        },
        secondaryControllers: {
          afterIntro() {
            warmed++;
          },
        },
      },
      services: {
        backgroundActivity: { whenIdle: () => new Promise(() => {}) },
      },
    },
  });
  async function flush() {
    await tick();
    while (frames.size) {
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback());
      await tick();
    }
  }
  await flush();
  return {
    classes,
    document,
    window,
    timers,
    animation: () => animation,
    warmed: () => warmed,
    backgroundRequests: () => backgroundRequests,
    flush,
  };
}
(async () => {
  const normal = await fixture({ reduced: true });
  assert.ok(
    normal.classes.has("app-loading"),
    "Homepage stays hidden while the splash fades",
  );
  assert.ok(!normal.classes.has("app-revealing"));
  assert.equal(normal.backgroundRequests(), 0);
  const { keyframes, options } = normal.animation();
  assert.equal(keyframes[0].opacity, 1);
  assert.equal(keyframes[1].opacity, 0);
  assert.ok(
    keyframes.every((keyframe) => !keyframe.transform),
    "The logo stays stationary",
  );
  assert.equal(options.duration, 300);
  assert.equal(
    normal.warmed(),
    0,
    "Defer background initialization until the fade finishes",
  );
  normal.animation().finish();
  await tick();
  assert.ok(
    normal.classes.has("app-loading"),
    "Homepage is still hidden after the splash finishes",
  );
  assert.ok(
    normal.classes.has("app-splash-hidden"),
    "Remove the splash from painting before starting the pause",
  );
  assert.ok(!normal.classes.has("app-revealing"));
  function runTimer(fixture, delay) {
    const timer = [...fixture.timers.entries()].find(
      ([, timer]) => timer.delay === delay,
    );
    assert.ok(timer, `Expected ${delay}ms timer`);
    fixture.timers.delete(timer[0]);
    timer[1].callback();
  }
  runTimer(normal, 100);
  await tick();
  assert.ok(!normal.classes.has("app-loading"));
  assert.ok(
    normal.classes.has("app-revealing"),
    "Start homepage animation only after the 100ms pause",
  );
  assert.equal(normal.warmed(), 0);
  assert.equal(
    normal.backgroundRequests(),
    0,
    "Background stays idle during content entry",
  );
  runTimer(normal, 350);
  assert.ok(!normal.classes.has("app-revealing"));
  assert.equal(normal.warmed(), 1);
  assert.equal(
    normal.backgroundRequests(),
    1,
    "Request background fade after content entry",
  );
  for (const options of [{ loading: false }, { splashExists: false }]) {
    const skipped = await fixture(options);
    assert.ok(!skipped.classes.has("app-loading"));
    assert.ok(!skipped.classes.has("app-revealing"));
    assert.equal(skipped.animation(), undefined);
    assert.equal(skipped.warmed(), 1);
    assert.equal(skipped.backgroundRequests(), 1);
  }
  const timedOut = await fixture();
  runTimer(timedOut, 530);
  await tick();
  assert.ok(!timedOut.classes.has("app-revealing"));
  assert.ok(timedOut.animation().cancelled);
  runTimer(timedOut, 100);
  await tick();
  assert.ok(!timedOut.classes.has("app-loading"));
  const unavailable = await fixture({ fails: true });
  assert.equal(unavailable.animation(), undefined);
  runTimer(unavailable, 100);
  await tick();
  assert.ok(!unavailable.classes.has("app-loading"));
  const interrupted = await fixture();
  interrupted.window.dispatchEvent(new Event("pagehide"));
  await tick();
  assert.ok(!interrupted.classes.has("app-revealing"));
  assert.equal(interrupted.timers.size, 0);
  assert.equal(interrupted.warmed(), 0);
  assert.equal(interrupted.backgroundRequests(), 0);
  const paused = await fixture();
  paused.animation().finish();
  await tick();
  paused.window.dispatchEvent(new Event("pagehide"));
  await tick();
  assert.equal(
    paused.timers.size,
    0,
    "Navigation cancels the interstitial pause",
  );
  assert.ok(!paused.classes.has("app-revealing"));
  assert.equal(paused.warmed(), 0);
  assert.equal(paused.backgroundRequests(), 0);
  const waiting = await fixture({ appState: "initializing" });
  assert.ok(waiting.classes.has("app-loading"));
  assert.equal(waiting.animation(), undefined);
  waiting.document.documentElement.dataset.appState = "ready";
  waiting.document.dispatchEvent(new Event("worktime:ready"));
  await waiting.flush();
  assert.ok(waiting.animation());
  const failed = await fixture({ appState: "initializing" });
  failed.document.documentElement.dataset.appState = "failed";
  failed.classes.delete("app-loading");
  failed.document.dispatchEvent(new Event("worktime:failed"));
  await failed.flush();
  assert.equal(failed.animation(), undefined);
  assert.ok(!failed.classes.has("app-revealing"));
  console.log(
    `Startup brand, sequential fades, date removal and cleanup verified${published ? " in _site" : ""}.`,
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
