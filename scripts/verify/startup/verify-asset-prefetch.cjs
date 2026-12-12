"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { deferredSiteStyles } = require("../../lib/site-css.cjs");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const source = fs.readFileSync(
  path.join(
    root,
    published
      ? "_site/assets/js/services/assets.js"
      : "assets/js/services/assets.js",
  ),
  "utf8",
);
function fixture(
  protocol,
  {
    idle = () => Promise.resolve(),
    navigator = {},
    styles = deferredSiteStyles.slice(0, 3),
  } = {},
) {
  const appended = [],
    timers = new Map();
  let timerId = 0;
  const app = {
    data: {
      assetVersions: { "assets/js/optional.js": "test-version" },
      deferredSiteStyles: styles,
    },
    services: { backgroundActivity: { whenIdle: idle } },
  };
  const document = {
    currentScript: {
      src: protocol + "/HWorkTime/assets/js/services/assets.js",
    },
    head: { append: (element) => appended.push(element) },
    createElement: (tag) => ({
      tag,
      remove() {
        this.removed = true;
      },
    }),
  };
  vm.runInNewContext(source, {
    URL,
    DOMException,
    document,
    navigator,
    WorkTimeApp: app,
    setTimeout: (callback) => {
      timers.set(++timerId, callback);
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  return { assets: app.services.assets, appended, timers };
}

const tick = () => new Promise(setImmediate);
const hints = (elements) =>
  elements.filter((element) => element.rel === "prefetch");

async function verifyWorkspaceQueue() {
  const { assets, timers } = fixture("https://example.com");
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const leaving = new AbortController();
  const calls = [];
  const warming = assets.warmSequentially(
    [
      () => {
        calls.push("first");
        return first.promise;
      },
      () => {
        calls.push("second");
        return second.promise;
      },
      () => calls.push("third"),
    ],
    leaving.signal,
  );
  async function flushIdle() {
    await tick();
    const [id, callback] = timers.entries().next().value;
    timers.delete(id);
    callback();
    await tick();
  }
  await tick();
  assert.deepEqual(calls, []);
  await flushIdle();
  assert.deepEqual(calls, ["first"]);
  assert.equal(timers.size, 0, "A pending stage holds up the queue");
  first.reject(Error("Optional module unavailable"));
  await flushIdle();
  assert.deepEqual(calls, ["first", "second"], "Continue after a failure");
  leaving.abort();
  second.resolve();
  await warming;
  assert.deepEqual(
    calls,
    ["first", "second"],
    "Abort skips the remaining stages",
  );
  const gate = Promise.withResolvers();
  const controller = new AbortController();
  const common = assets.warmSequentially(
    [
      () => {
        calls.push("a");
        return gate.promise;
      },
      () => calls.push("c"),
    ],
    controller.signal,
  );
  const extra = assets.warmSequentially(
    [() => calls.push("b")],
    controller.signal,
  );
  await flushIdle();
  assert.deepEqual(calls.slice(2), ["a"]);
  assert.equal(timers.size, 0, "Background queues share one idle slot");
  gate.resolve();
  await flushIdle();
  await flushIdle();
  await Promise.all([common, extra]);
  assert.deepEqual(
    calls.slice(2),
    ["a", "b", "c"],
    "Optional queues take turns",
  );

  const constrained = fixture("https://example.com", {
    navigator: { connection: { effectiveType: "2g" } },
  });
  await constrained.assets.warmSequentially(
    [() => assert.fail("Skip optional work on a slow connection")],
    new AbortController().signal,
  );
}

async function verifyStyleQueue() {
  const [first, second, clicked] = deferredSiteStyles;
  const idle = Promise.withResolvers();
  const { assets, appended, timers } = fixture("https://example.com", {
    idle: () => idle.promise,
  });
  const warmup = assets.warmDeferredStyles(new AbortController().signal);
  await tick();
  assert.equal(appended.length, 0, "wait for the workspace to become idle");
  idle.resolve();
  await tick();
  [...timers.values()][0]();
  await tick();
  const firstHint = hints(appended)[0];
  assert.equal(firstHint.href, assets.url(first));
  assert.equal(firstHint.fetchPriority, "low");
  assert.equal(appended.length, 1, "only the first CSS hint starts");

  const opening = assets.style(clicked);
  const clickedStyle = appended.at(-1);
  assert.equal(clickedStyle.rel, "stylesheet");
  assert.equal(clickedStyle.href, assets.url(clicked));
  assert.equal(clickedStyle.fetchPriority, "high");
  firstHint.onload();
  await tick();
  assert.equal(
    hints(appended).length,
    1,
    "the next hint waits for foreground CSS",
  );
  clickedStyle.onload();
  await opening;
  [...timers.values()][0]();
  await tick();
  const secondHint = hints(appended)[1];
  assert.equal(secondHint.href, assets.url(second));
  const applying = assets.style(second);
  const secondStyle = appended.at(-1);
  assert.equal(
    secondHint.fetchPriority,
    "high",
    "promote an in-flight hint for the same URL",
  );
  assert.equal(secondHint.rel, "prefetch");
  assert.equal(secondStyle.rel, "stylesheet");
  assert.equal(secondStyle.href, secondHint.href);
  assert.equal(secondStyle.fetchPriority, "high");
  secondStyle.onload();
  secondHint.onload();
  await Promise.all([warmup, applying]);
  assert.equal(hints(appended).length, 2, "skip already loaded foreground CSS");
  assert.equal(timers.size, 0);

  const local = fixture("file://", { navigator: { onLine: false } });
  const leaving = new AbortController();
  const fileWarmup = local.assets.warmDeferredStyles(leaving.signal);
  await tick();
  [...local.timers.values()][0]();
  await tick();
  const localHint = local.appended.at(-1);
  assert.equal(localHint.rel, "prefetch");
  assert.equal(new URL(localHint.href).protocol, "file:");
  leaving.abort();
  await fileWarmup;
  assert.equal(localHint.removed, true);
  assert.equal(local.timers.size, 0);

  const constrained = fixture("https://example.com", {
    navigator: { connection: { saveData: true } },
  });
  await constrained.assets.warmDeferredStyles(new AbortController().signal);
  assert.equal(
    constrained.appended.length,
    0,
    "respect data saver for optional network hints",
  );

  const agenda = fixture("https://example.com", {
    styles: ["assets/css/agenda-view.css", "assets/css/agenda-editor.css"],
  });
  await agenda.assets.warmDeferredStyles(new AbortController().signal);
  assert.equal(
    agenda.appended.length,
    0,
    "The agenda owns the order of its styles",
  );
}

async function verify() {
  if (published) {
    const startup = fs.readFileSync(
      path.join(root, "_site/assets/js/ui/startup-runtime.min.js"),
      "utf8",
    );
    const styles = startup.match(
      /WorkTimeApp\.data\.deferredSiteStyles=(\[[^\n]+\]);/,
    )?.[1];
    assert(styles, "published startup includes the deferred CSS order");
    assert.deepEqual(JSON.parse(styles), deferredSiteStyles);
  }
  for (const protocol of ["https://example.com", "file://"]) {
    const { assets, appended, timers } = fixture(protocol);
    const script = "assets/js/optional.js";
    const warming = assets.prefetch(script);
    assert.equal(assets.prefetch(script), warming, "deduplicate pending hints");
    const hint = appended[0];
    assert.equal(hint.tag, "link");
    assert.equal(
      hint.rel,
      "prefetch",
      "optional assets do not promise fast use",
    );
    assert.equal(hint.as, "script");
    assert.equal(hint.fetchPriority, "low");
    assert.equal(new URL(hint.href).searchParams.get("v"), "test-version");
    hint.onload();
    await warming;
    assert.equal(
      assets.prefetch(script),
      warming,
      "deduplicate completed hints",
    );
    assert.equal(appended.length, 1, "prefetch never executes scripts");

    const opening = assets.script(script, { fetchPriority: "high" });
    const element = appended.at(-1);
    assert.equal(element.tag, "script");
    assert.equal(element.src, hint.href, "foreground uses the same cache URL");
    assert.equal(element.fetchPriority, "high");
    assert.equal(
      assets.prefetch(script),
      opening,
      "join an actual script load",
    );
    element.onload();
    await opening;

    let initialized = false;
    const validatedPath = "assets/js/game-helpers.js";
    const options = { validate: () => initialized };
    const incomplete = assets.script(validatedPath, options);
    const invalid = assert.rejects(incomplete, /Asset did not initialize/);
    const incompleteElement = appended.at(-1);
    incompleteElement.onload();
    await invalid;
    assert.equal(incompleteElement.removed, true);
    const recovering = assets.script(validatedPath, options);
    const recoveredElement = appended.at(-1);
    assert.notEqual(recoveredElement, incompleteElement);
    initialized = true;
    recoveredElement.onload();
    await recovering;
    const recoveredCount = appended.length;
    await assets.script(validatedPath, options);
    assert.equal(
      appended.length,
      recoveredCount,
      "Initialized helpers stay cached",
    );

    const stylesheet = "assets/css/optional.css";
    const warmingStyle = assets.prefetch(stylesheet, true);
    const styleHint = appended.at(-1);
    assert.equal(styleHint.rel, "prefetch");
    assert.equal(styleHint.as, "style");
    styleHint.onload();
    await warmingStyle;
    const applying = assets.style(stylesheet);
    const style = appended.at(-1);
    assert.equal(style.rel, "stylesheet");
    assert.equal(style.href, styleHint.href);
    style.onload();
    await applying;

    const failed = assets.prefetch("retry.js");
    const failure = assert.rejects(failed, /Prefetch failed/);
    const failedHint = appended.at(-1);
    failedHint.onerror();
    await failure;
    assert.equal(failedHint.removed, true);
    const retry = assets.prefetch("retry.js");
    assert.notEqual(retry, failed);
    appended.at(-1).onload();
    await retry;

    const timedOut = assets.prefetch("timeout.js");
    const timeout = assert.rejects(timedOut, /Prefetch timed out/);
    const timedHint = appended.at(-1);
    assert.equal(timers.size, 1);
    [...timers.values()][0]();
    await timeout;
    assert.equal(timedHint.removed, true);
    assert.equal(timers.size, 0, "all completion paths clean up timers");
    assert.ok(appended.every((element) => element.rel !== "preload"));
  }
  await verifyWorkspaceQueue();
  await verifyStyleQueue();
  console.log(
    "Optional assets use idle sequential CSS hints over HTTP/file, preserve cache URLs, prioritize foreground styles, and clean up failures, aborts and timeouts.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
