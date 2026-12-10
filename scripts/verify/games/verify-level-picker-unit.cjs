"use strict";
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { gameFixture } = require("../../lib/level-picker-fixture.cjs");
const { pickerModules } = require("../../lib/level-picker-modules.cjs");
const plain = (value) => JSON.parse(JSON.stringify(value));
const model = pickerModules()("model");
assert.deepEqual(
  plain(model.makeRanges(21)).map((c) => c.label),
  ["01–10", "11–20", "21–21"],
);
assert.throws(() => model.makeRanges(10, 0));
const data = {
  categories: [
    { id: 0, label: "First", order: 0 },
    { id: 1, label: "Next", order: 1 },
  ],
  selectedCategoryId: 0,
  levels: [
    { id: "stable-a", categoryId: 0, number: 1 },
    { id: "stable-b", categoryId: 1, number: 2, stars: 3, hasDraft: true },
  ],
};
model.validate(data);
assert.throws(() =>
  model.validate({
    levels: [
      { id: "a", number: 1 },
      { id: "a", number: 2 },
    ],
  }),
);
assert.throws(() =>
  model.validate({ levels: [{ id: "a", number: 1, stars: 4 }] }),
);
assert.equal(
  model.categoryDirection(data, { ...data, selectedCategoryId: 1 }),
  -1,
);
assert.equal(
  model.categoryDirection({ ...data, selectedCategoryId: 1 }, data),
  1,
);
assert.equal(model.categoryDirection({}, {}), -1);
assert.deepEqual(
  plain(model.visibleLevels(data)).map((l) => l.id),
  ["stable-a"],
);
assert.equal(model.statusOf({ locked: true, stars: 3 }), "locked");
assert.equal(model.statusOf({ stars: 3, hasDraft: true }), "complete");
assert.equal(model.statusOf({ hasDraft: true }), "draft");

// Use the production compat wrapper: its ordinary animate() releases fill on finish.
async function verifyHeldExit() {
  const f = gameFixture();
  f.run("assets/js/animation-compat.js");
  const nativeTracks = [];
  f.Node.prototype.animate = function (frames, options) {
    let finish;
    const track = {
      element: this,
      frames,
      options,
      cancelled: false,
      currentTime: 0,
      playState: "running",
      finished: new Promise((resolve) => {
        finish = resolve;
      }),
      cancel() {
        this.connectedAtCancel = f.root.contains(this.element);
        this.cancelled = true;
        this.playState = "idle";
      },
      finish() {
        this.currentTime = (options.delay || 0) + options.duration;
        this.playState = "finished";
        finish();
      },
    };
    nativeTracks.push(track);
    return track;
  };
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const probe = new f.Node();
  f.app.ui.animationCompat.animate(probe, [{ opacity: 1 }, { opacity: 0 }], {
    duration: 240,
    fill: "both",
  });
  nativeTracks[0].finish();
  await tick();
  assert(
    nativeTracks[0].cancelled,
    "the real ordinary API releases fill even with fill:both",
  );
  nativeTracks.length = 0;
  const entries = new f.Node(
    "div",
    { class: "game-level-picker-entries" },
    0,
    500,
  );
  entries.append(
    new f.Node("div", { class: "game-level-picker-pane-heading" }, 0, 48),
    new f.Node(
      "section",
      { class: "game-level-picker-section", "data-level-section": "first" },
      60,
      100,
    ),
    new f.Node(
      "section",
      { class: "game-level-picker-section", "data-level-section": "second" },
      180,
      100,
    ),
  );
  f.root.append(entries);
  const motion = pickerModules({
    ...f.context,
    getComputedStyle(node) {
      const track = nativeTracks.findLast(
        (track) => track.element === node && !track.cancelled,
      );
      const frame = track
        ? track.playState === "finished"
          ? track.frames.at(-1)
          : track.frames[0]
        : node.style;
      return {
        opacity: String(frame.opacity ?? "1"),
        translate: frame.translate ?? "none",
      };
    },
  })("motion").createPickerMotion(f.root);
  motion.change("A", "B", -1, () => {});
  const outgoing = f.root.querySelector(".game-level-picker-outgoing");
  const departing = nativeTracks.filter((track) =>
    outgoing.contains(track.element),
  );
  const entering = nativeTracks.filter((track) =>
    entries.contains(track.element),
  );
  assert.equal(departing.length, 3);
  assert.equal(entering.length, 3);
  departing.forEach((track) => track.finish());
  await tick();
  assert(
    !outgoing.isConnected,
    "a fully invisible old layer is removed at its own exit deadline",
  );
  assert(
    departing.every(
      (track) =>
        track.cancelled &&
        !track.connectedAtCancel &&
        track.frames.at(-1).opacity === 0,
    ),
    "completed exit stays invisible during the 240–390ms interval",
  );
  entering
    .filter((track) => !track.options.delay)
    .forEach((track) => track.finish());
  await tick();
  assert(
    entering.every((track) => !track.cancelled),
    "one finished entrance cannot release other incoming groups",
  );
  entering.forEach((track) => track.finish());
  await tick();
  assert(!outgoing.isConnected);
  assert(
    nativeTracks.every((track) => track.cancelled),
    "all native fills are released after handoff",
  );
  motion.stop();

  // A third destination must not remove a still-visible earlier departure.
  motion.change("A", "B", -1, () => {});
  const firstDeparture = f.root.querySelector(".game-level-picker-outgoing");
  motion.change("B", "C", -1, () => {});
  assert(
    firstDeparture.isConnected,
    "A remains visible while B immediately switches to C",
  );
  motion.stop();
}

async function main() {
  await verifyHeldExit();
  const f = gameFixture(),
    { app, context, Node } = f;
  f.run("assets/js/ui/sidebar-row-motion.js");
  // Retired display preferences must not alter the compact shared layout.
  const appearanceStorage = new Map([
    [
      "worktime.level-picker.appearance.v1",
      JSON.stringify({ version: 1, size: "comfortable", categoryColumns: 1 }),
    ],
  ]);
  let latest,
    renders = 0,
    unmounted = 0;
  const load = pickerModules(
    {
      ...context,
      WorkTimeApp: app,
      localStorage: {
        getItem: (key) => appearanceStorage.get(key) ?? null,
        setItem: (key, value) => appearanceStorage.set(key, value),
      },
      document: f.document,
      getComputedStyle: (node) => ({
        opacity: node.style.opacity ?? "1",
        translate: node.style.translate ?? "none",
      }),
    },
    {
      "../../mount-view": {
        mountView(host) {
          return {
            render(element) {
              latest = element.props;
              renders++;
              if (!host.querySelector(".game-level-picker-entries")) {
                const entries = new Node(
                  "div",
                  { class: "game-level-picker-entries" },
                  0,
                  500,
                );
                const section = new Node(
                  "section",
                  { class: "game-level-picker-section" },
                  0,
                  100,
                );
                section.setAttribute("data-level-section", "levels");
                const heading = new Node(
                  "div",
                  { class: "game-level-picker-pane-heading" },
                  0,
                  48,
                );
                const second = new Node(
                  "section",
                  {
                    class: "game-level-picker-section",
                    "data-level-section": "second",
                  },
                  160,
                  100,
                );
                entries.append(heading, section, second);
                host.append(entries);
              }
            },
            dispose() {
              unmounted++;
            },
          };
        },
      },
      "./LevelPicker": { LevelPicker() {} },
    },
  );
  const abort = f.signal();
  const picker = load("mount").createLevelPicker({
    ...data,
    id: "test",
    container: f.root,
    signal: abort.signal,
    visible: false,
  });
  const page = f.root.querySelector(".game-level-picker");
  assert(page.hidden);
  picker.show();
  assert(!page.hidden);
  const entries = page.querySelector(".game-level-picker-entries");
  entries.scrollTop = 70;
  picker.update({ selectedCategoryId: 0 });
  assert.equal(entries.scrollTop, 70);
  assert.equal(f.effects.length, 0);
  picker.update({ selectedCategoryId: 1 });
  assert.equal(entries.scrollTop, 0);
  assert.equal(f.effects[0].keyframes[1].translate, "40px 0px");
  const lastClone = page.querySelector(".game-level-picker-outgoing");
  const effectsBeforeRefresh = f.effects.length;
  picker.update({ notice: "updated during entrance" });
  assert.equal(
    f.effects.length,
    effectsBeforeRefresh,
    "same-category refresh must not restart the entrance",
  );
  assert(lastClone.isConnected, "refresh must not drop the painted exit frame");
  assert.equal(
    lastClone.scrollTop,
    70,
    "outgoing frame preserves the previous scroll offset",
  );
  assert(lastClone.inert);
  assert.equal(lastClone.getAttribute("aria-hidden"), "true");
  assert(f.effects.every((effect) => effect.options.fill === "both"));
  assert(f.effects.every((effect) => effect.startTime === 100));
  const incoming = f.effects.filter((effect) =>
    entries.contains(effect.element),
  );
  assert.equal(incoming.length, 3, "heading and both body groups are animated");
  assert.equal(
    incoming[0].options.delay,
    incoming[2].options.delay,
    "title starts with first body group",
  );
  assert(incoming[1].options.delay > 0, "later body groups stagger");
  assert.equal(
    incoming[1].keyframes[0].opacity,
    0,
    "delayed group cannot flash before entrance",
  );
  const lastGroup = lastClone.querySelector(".game-level-picker-section");
  lastGroup.style.opacity = "0.6";
  lastGroup.style.translate = "12px 0px";
  lastClone.querySelector(".game-level-picker-pane-heading").style.translate =
    "3px 0px";
  const currentGroup = entries.querySelector(".game-level-picker-section");
  currentGroup.style.opacity = "0.4";
  currentGroup.style.translate = "-18px 0px";
  const previousEffects = f.effects.length;
  picker.update({ selectedCategoryId: 0 });
  assert(f.effects[0].cancelled);
  const reversed = f.effects.slice(previousEffects);
  const enteringAgain = reversed.find(
    (effect) => effect.element === currentGroup,
  );
  assert.equal(enteringAgain.keyframes[0].translate, "12px 0px");
  assert.equal(enteringAgain.keyframes[0].opacity, "0.6");
  assert.equal(
    reversed[0].keyframes[0].translate,
    "-18px 0px",
    "departing group keeps its interrupted pose",
  );
  assert(
    reversed.every((effect) => effect.options.delay === 0),
    "reversal is immediate for all layers",
  );
  assert.equal(reversed.at(-1).keyframes[0].translate, "3px 0px");
  assert(
    !reversed.some(
      (effect) =>
        effect.element === entries ||
        effect.element.classList.contains("game-level-picker-outgoing"),
    ),
    "the pane and its scrollbar stay stationary",
  );
  picker.update({ selectedCategoryId: 1 });
  picker.update({ selectedCategoryId: 0 });
  assert.equal(page.querySelectorAll(".game-level-picker-outgoing").length, 1);
  for (const effect of f.effects) effect.finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.querySelectorAll(".game-level-picker-outgoing").length, 0);

  entries.scrollTop = 52;
  const categoryBeforeAppearance = latest.data.selectedCategoryId;
  const effectCount = f.effects.length;
  assert.equal(page.dataset.size, "standard");
  assert.equal(page.dataset.categoryColumns, "2");
  picker.update({ appearance: { categoryColumns: 1, size: "compact" } });
  assert.equal(page.dataset.categoryColumns, "1");
  assert.equal(page.dataset.size, "compact");
  picker.update({ appearance: { size: "large", levelColumns: 3 } });
  assert.equal(page.dataset.size, "large");
  assert.equal(page.dataset.levelColumns, "3");
  assert.equal(page.dataset.categoryColumns, "1");
  assert.equal(latest.data.selectedCategoryId, categoryBeforeAppearance);
  assert.equal(entries.scrollTop, 52);
  assert.equal(
    f.effects.length,
    effectCount,
    "display preferences do not trigger category navigation",
  );
  assert.equal(
    JSON.parse([...appearanceStorage.values()][0]).size,
    "comfortable",
  );

  let reject,
    validRequest,
    calls = 0;
  const request = new Promise((_, fail) => {
    reject = fail;
  });
  latest.run("level:stable-a", (valid) => {
    validRequest = valid;
    calls++;
    return request;
  });
  latest.run("level:stable-a", () => {
    calls++;
  });
  assert.equal(calls, 1);
  assert(latest.pending.has("level:stable-a"));
  assert(validRequest());
  picker.hide();
  assert(!validRequest());
  const beforeLate = renders;
  reject(Error("late"));
  await request.catch(() => {});
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(renders, beforeLate);
  assert.equal(latest.error, "");
  picker.show();
  latest.run("sync-error", () => {
    throw Error("failed");
  });
  assert(latest.error);
  const marker = new Node("button", { "data-level-id": "stable-a" });
  entries.append(marker);
  picker.focus("stable-a");
  assert.equal(f.document.activeElement, marker);
  const beforeDispose = renders;
  abort.abort();
  picker.dispose();
  picker.update({ title: "late" });
  assert.equal(renders, beforeDispose);
  assert.equal(unmounted, 1);
  assert(!page.isConnected);
  assert(f.effects.every((effect) => effect.cancelled));

  const restored = load("mount").createLevelPicker({
    ...data,
    container: f.root,
    id: "restored",
    signal: f.signal().signal,
  });
  const restoredPage = f.root.querySelector(".game-level-picker");
  assert.equal(restoredPage.dataset.size, "standard");
  assert.equal(restoredPage.dataset.categoryColumns, "2");
  restored.update({ appearance: { size: "comfortable", categoryColumns: 2 } });
  assert.equal(restoredPage.dataset.size, "comfortable");
  restored.dispose();

  // Exercise the real Btn content mode and Ant markup, entirely through Node SSR.
  const viewLoad = pickerModules(
    { WorkTimeApp: app },
    {
      "../../ApplicationTheme": { useLanguage() {} },
      "../../components/Btn": {
        default: require("../workspace/verify-btn.cjs").loadBtn(),
      },
    },
  );
  const { LevelPicker } = viewLoad("LevelPicker");
  const markup = renderToStaticMarkup(
    React.createElement(LevelPicker, {
      id: "ssr",
      data: {
        ...data,
        categories: [
          { ...data.categories[0], summary: "Average time 1:02" },
          { ...data.categories[1], summary: "Average time 0:05" },
        ],
        levels: [
          data.levels[0],
          {
            ...data.levels[1],
            bestTime: { text: "0:03", label: "Best time 0:03" },
          },
        ],
        selectedCategoryId: 1,
        currentLevelId: "stable-b",
        onReturn() {},
        sections: [{ id: "levels" }],
      },
      pending: new Set(),
      error: "",
      run() {},
    }),
  );
  assert(markup.includes('data-level-id="stable-b"'));
  assert(!markup.includes('data-level-id="stable-a"'));
  assert(markup.includes('aria-current="step"'));
  assert(markup.includes('data-has-subtitle="false"'));
  assert(markup.includes("★★★"));
  assert(markup.includes("game-level-picker-draft"));
  assert.match(markup, /aria-label="[^"]*Best time 0:03/);
  assert(!markup.includes("game-button"));
  const cardMarkup = markup.match(
    /<button\b[^>]*data-level-id="stable-b"[^>]*>([\s\S]*?)<\/button>/,
  )[1];
  assert.match(cardMarkup, /^<span class="game-level-picker-card-content">/);
  assert(
    !cardMarkup.includes("hw-btn-label"),
    "content-mode layout must not rely on a nonexistent Btn label wrapper",
  );
  assert(
    !cardMarkup.includes("game-level-picker-name"),
    "plain-number cards have no empty subtitle slot",
  );
  assert(cardMarkup.indexOf("card-status") < cardMarkup.indexOf("card-main"));
  assert.match(
    cardMarkup.slice(0, cardMarkup.indexOf("card-main")),
    /game-level-picker-best-time">0:03<\/span>/,
  );
  assert(!cardMarkup.includes("Average time"));
  assert(cardMarkup.indexOf("card-main") < cardMarkup.indexOf("card-footer"));
  assert(markup.includes("game-level-picker-category-content"));
  assert(markup.includes("game-level-picker-back"));
  assert(!markup.includes("game-level-picker-display"));
  assert(
    !markup.includes("game-level-picker-category-progress"),
    "no empty progress slot",
  );
  const categoryMarkup = markup.match(
    /<button\b[^>]*data-category-id="1"[^>]*>([\s\S]*?)<\/button>/,
  )[1];
  assert(
    !categoryMarkup.includes("game-level-picker-description"),
    "plain categories contain only their label",
  );
  assert.equal(
    (markup.match(/game-level-picker-pane-heading/g) ?? []).length,
    1,
  );
  const paneHeading = markup.match(
    /<div class="game-level-picker-pane-heading">([\s\S]*?)<\/div>/,
  )[1];
  assert.match(
    paneHeading,
    /class="game-level-picker-category-summary">Average time 0:05<\/p>/,
  );
  assert(!markup.includes("Average time 1:02"));
  const navMarkup = markup.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert(!navMarkup.includes("game-level-picker-pane-heading"));
  assert(!navMarkup.includes("games.levelPicker.categories"));
  assert(!navMarkup.includes("games.levelPicker.categoryHint"));
  const mainStart = markup.indexOf('class="game-level-picker-main"');
  const headerStart = markup.indexOf('class="game-level-picker-header"');
  assert(mainStart < headerStart, "page title belongs to the right column");
  const headerMarkup = markup.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)[1];
  assert(headerMarkup.includes('<h3 id="ssr-title">'));
  assert(headerMarkup.includes("game-level-picker-back"));
  assert(headerMarkup.includes("hw-btn-label"));
  assert(headerMarkup.includes("games.levelStatus.returnGame"));
  assert(!markup.includes('class="game-level-picker-footer"'));
  assert(!markup.includes("game-level-picker-back-space"));

  console.log(
    "Level picker model, production JSX, interrupted motion, async invalidation, focus and idempotent cleanup verified in Node.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
