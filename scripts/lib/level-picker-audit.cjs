"use strict";
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { pickerModules } = require("./level-picker-modules.cjs");
const { gameFixture } = require("./level-picker-fixture.cjs");
const Btn = require("../verify/workspace/verify-btn.cjs").loadBtn();
const model = pickerModules()("model");
const tick = () => new Promise((resolve) => setImmediate(resolve));
function createLayoutAudit(f, name) {
  const { LevelPicker } = pickerModules(
    { WorkTimeApp: f.app },
    {
      "../../ApplicationTheme": { useLanguage() {} },
      "../../components/Btn": { default: Btn },
    },
  )("LevelPicker");
  let count = 0;
  const snapshots = new Map();
  return {
    snapshots,
    get count() {
      return count;
    },
    check(data) {
      model.validate(data);
      const tree = new f.Node();
      tree.innerHTML = renderToStaticMarkup(
        React.createElement(LevelPicker, {
          id: "audit-" + name,
          data,
          pending: new Set(),
          error: "",
          run() {},
        }),
      );
      const main = tree.querySelector(".game-level-picker-main");
      const header = main.querySelector(".game-level-picker-header");
      const entries = main.querySelector(".game-level-picker-entries");
      assert.equal(
        header.querySelectorAll("h3").length,
        1,
        name + " one title in right header",
      );
      const back = header.querySelector("button.game-level-picker-back");
      assert.equal(!!back, !!data.onReturn, name + " return in title row");
      if (back) {
        assert(back.querySelector(".hw-btn-label"));
        assert(!back.hasAttribute("data-btn-icon-only"));
      }
      assert(!main.querySelector(".game-level-picker-footer"));
      assert.equal(
        entries.querySelectorAll(".game-level-picker-pane-heading").length,
        1,
      );
      const categories = data.categories ?? [];
      const nav = tree.querySelector(".game-level-picker-categories");
      assert.equal(!!nav, !!categories.length);
      if (nav) {
        assert(!nav.querySelector(".game-level-picker-pane-heading"));
        const groups = data.categoryGroups?.length
          ? data.categoryGroups
          : [{ id: "" }];
        const sections = nav.querySelectorAll(
          ".game-level-picker-category-group",
        );
        assert.equal(sections.length, groups.length);
        groups.forEach((group, index) => {
          const separators = sections[index].querySelectorAll(
            ".game-level-picker-category-separator",
          );
          assert.equal(
            separators.length,
            Number(!!group.separatorAfter),
            name + " configurable group separator",
          );
          if (group.separatorAfter)
            assert.equal(sections[index].lastElementChild.tagName, "HR");
        });
        if (name === "sudoku") {
          assert.deepEqual(
            Array.from(groups)
              .filter((group) => group.separatorAfter)
              .map((group) => group.id),
            ["classic", "variants"],
          );
          for (const [groupId, lastRow] of [
            ["classic", ["hard", "expert"]],
            ["variants", ["palindrome", "quadSum"]],
          ]) {
            const section = sections.find(
              (section) =>
                section.getAttribute("data-category-group") === groupId,
            );
            assert.deepEqual(
              section
                .querySelectorAll("[data-category-id]")
                .slice(-2)
                .map((button) => button.getAttribute("data-category-id")),
              lastRow,
            );
          }
        }
        assert.equal(
          nav.querySelectorAll(".game-level-picker-category").length,
          categories.length,
        );
        for (const category of categories) {
          const button = nav
            .querySelectorAll("button")
            .find(
              (node) =>
                node.getAttribute("data-category-id") ===
                model.keyOf(category.id),
            );
          assert(
            button.firstElementChild.classList.contains(
              "game-level-picker-category-content",
            ),
          );
          assert.equal(
            button.getAttribute("aria-pressed"),
            String(
              model.keyOf(category.id) === model.keyOf(data.selectedCategoryId),
            ),
          );
          assert.equal(
            !!button.querySelector(".game-level-picker-description"),
            !!category.description,
          );
          assert.equal(
            !!button.querySelector(".game-level-picker-category-progress"),
            !!category.progress,
          );
        }
      }
      const expected = (data.sections ?? [{ id: "levels" }])
        .filter((section) => section.kind !== "settings")
        .flatMap((section) =>
          model.visibleLevels(
            data,
            section.id === "levels" ? undefined : section.id,
          ),
        );
      const cards = entries.querySelectorAll(".game-level-picker-card");
      assert.deepEqual(
        cards.map((card) => card.getAttribute("data-level-id")),
        Array.from(expected, (entry) => model.keyOf(entry.id)),
      );
      cards.forEach((card, index) => {
        const entry = expected[index];
        const subtitle = entry.title?.trim() || entry.description?.trim();
        assert(
          card.firstElementChild.classList.contains(
            "game-level-picker-card-content",
          ),
        );
        assert.equal(
          card.querySelector(".game-level-picker-number").textContent.trim(),
          String(entry.number).padStart(2, "0"),
        );
        assert.equal(
          card.getAttribute("data-has-subtitle"),
          String(!!subtitle),
        );
        assert.equal(
          !!card.querySelector(".game-level-picker-name"),
          !!subtitle,
        );
        assert.equal(
          card.getAttribute("data-level-status"),
          model.statusOf(entry),
        );
        assert(
          card.querySelector(
            ".game-level-picker-card-status .game-level-picker-badge",
          ),
        );
        const bestTime = card.querySelector(
          ".game-level-picker-card-status .game-level-picker-best-time",
        );
        assert.equal(bestTime?.textContent, entry.bestTime?.text);
        if (entry.bestTime)
          assert(
            card.getAttribute("aria-label").includes(entry.bestTime.label),
          );
        assert(card.querySelector(".game-level-picker-card-footer"));
        assert.equal(
          !!card.querySelector(".game-level-picker-current"),
          !entry.locked &&
            model.keyOf(data.currentLevelId) === model.keyOf(entry.id),
        );
      });
      snapshots.set(model.keyOf(data.selectedCategoryId) || "single", {
        selectedCategoryId: data.selectedCategoryId,
        categories: data.categories,
        levels: data.levels,
        sections: data.sections,
      });
      count++;
    },
  };
}
async function verifyRapidSwitches(snapshots, name) {
  const states = [...snapshots.values()];
  if (states.length < 2) return 0;
  const f = gameFixture();
  f.run("assets/js/animation-compat.js");
  const tracks = [];
  const clock = () => f.document.timeline.currentTime;
  f.Node.prototype.animate = function (frames, options) {
    let complete;
    const track = {
      element: this,
      frames,
      options,
      startTime: clock(),
      cancelled: false,
      ended: false,
      playState: "running",
      finished: new Promise((resolve) => {
        complete = resolve;
      }),
      get currentTime() {
        return this.ended
          ? options.duration + (options.delay || 0)
          : clock() - this.startTime;
      },
      cancel() {
        if (frames.at(-1).opacity === 0)
          assert(
            !f.root.contains(this.element),
            name + " remove old layer before releasing exit fill",
          );
        this.cancelled = true;
        this.playState = "idle";
        complete();
      },
      finish() {
        this.ended = true;
        this.playState = "finished";
        complete();
      },
    };
    tracks.push(track);
    return track;
  };
  function pose(node) {
    const track = tracks.findLast(
      (track) => track.element === node && !track.cancelled,
    );
    if (!track)
      return {
        opacity: node.style.opacity || "1",
        translate: node.style.translate || "0px 0px",
      };
    const progress = Math.min(
      1,
      Math.max(
        0,
        (track.currentTime - (track.options.delay || 0)) /
          track.options.duration,
      ),
    );
    const [first, last] = track.frames;
    const start = parseFloat(first.translate) || 0;
    const end = parseFloat(last.translate) || 0;
    return {
      opacity: String(
        Number(first.opacity) +
          (Number(last.opacity) - Number(first.opacity)) * progress,
      ),
      translate: `${start + (end - start) * progress}px 0px`,
    };
  }
  async function advance(ms) {
    f.document.timeline.currentTime += ms;
    for (const track of tracks)
      if (
        !track.cancelled &&
        !track.ended &&
        track.currentTime >= track.options.duration + (track.options.delay || 0)
      )
        track.finish();
    await tick();
  }
  const main = new f.Node();
  const header = new f.Node("header");
  const title = new f.Node("h3", { id: "audit-title" });
  const back = new f.Node("button");
  header.append(title, back);
  const entries = new f.Node(
    "div",
    { class: "game-level-picker-entries", id: "audit-entries" },
    60,
    480,
  );
  main.append(header, entries);
  f.root.append(main);
  const heading = new f.Node(
    "div",
    { class: "game-level-picker-pane-heading" },
    60,
    48,
  );
  function render(data) {
    const existing = new Map(
      entries
        .querySelectorAll(".game-level-picker-section")
        .map((node) => [node.getAttribute("data-level-section"), node]),
    );
    let y = 120;
    const groups = (data.sections ?? [{ id: "levels" }]).map((section) => {
      const group =
        existing.get(section.id) ??
        new f.Node("section", {
          class: "game-level-picker-section",
          "data-level-section": section.id,
        });
      const count = model.visibleLevels(
        data,
        section.id === "levels" ? undefined : section.id,
      ).length;
      const height =
        section.kind === "settings"
          ? 120
          : Math.max(100, Math.ceil(count / 5) * 112);
      Object.assign(group.rect, { top: y, bottom: y + height, height });
      y += height + 12;
      return group;
    });
    entries.replaceChildren(heading, ...groups);
    entries.setAttribute(
      "data-audit-category",
      model.keyOf(data.selectedCategoryId),
    );
  }
  let current = states[0];
  render(current);
  const motion = pickerModules({ ...f.context, getComputedStyle: pose })(
    "motion",
  ).createPickerMotion(f.root);
  let switches = 0;
  const all = Array.from(states.keys());
  const route = [
    ...all,
    ...all.slice().reverse(),
    ...[0, 1, 0, 2, 1, 3, 0, 2, 4].map((index) => index % states.length),
  ];
  for (let index = 0; index < 180; index++) {
    const target = states[route[index % route.length]];
    const from = model.keyOf(current.selectedCategoryId),
      to = model.keyOf(target.selectedCategoryId);
    if (from === to) {
      render(target);
      continue;
    }
    const older = f.root
      .querySelectorAll(".game-level-picker-outgoing")
      .filter((layer) => layer.getAttribute("data-audit-category") !== to);
    const returning = f.root
      .querySelectorAll(".game-level-picker-outgoing")
      .find((layer) => layer.getAttribute("data-audit-category") === to);
    const returnPoses = new Map(
      returning
        ? returning
            .querySelectorAll(".game-level-picker-section")
            .map((node) => [
              node.getAttribute("data-level-section"),
              pose(node),
            ])
        : [],
    );
    const start = tracks.length;
    motion.change(from, to, model.categoryDirection(current, target), () =>
      render(target),
    );
    assert(
      older.every((layer) => layer.isConnected),
      name + " A/B/C must retain earlier departures",
    );
    const entering = tracks
      .slice(start)
      .filter((track) => entries.contains(track.element));
    for (const track of entering) {
      assert.equal(track.options.fill, "both");
      assert.equal(track.startTime, clock());
      if (returning)
        assert.equal(track.options.delay, 0, name + " immediate reversal");
      const expected = returnPoses.get(
        track.element.getAttribute("data-level-section"),
      );
      if (expected)
        assert.deepEqual(JSON.parse(JSON.stringify(track.frames[0])), expected);
    }
    assert(
      !tracks.some((track) =>
        [header, title, back, entries].includes(track.element),
      ),
    );
    const ids = f.root.querySelectorAll("[id]").map((node) => node.id);
    assert.equal(
      new Set(ids).size,
      ids.length,
      name + " cloned layers have no duplicate IDs",
    );
    current = target;
    switches++;
    await advance(
      index % 19 === 0
        ? 450
        : index % 11 === 0
          ? 250
          : [0, 8, 16, 32, 64][index % 5],
    );
  }
  await advance(1000);
  assert.equal(
    f.root.querySelectorAll(".game-level-picker-outgoing").length,
    0,
    name + " no retained clones",
  );
  assert(
    tracks.every((track) => track.cancelled),
    name + " no retained effects",
  );
  motion.change("before-hide", "after-hide", -1, () => {});
  motion.stop();
  await tick();
  assert.equal(
    f.root.querySelectorAll(".game-level-picker-outgoing").length,
    0,
  );
  assert(tracks.every((track) => track.cancelled));
  return switches;
}
module.exports = { createLayoutAudit, verifyRapidSwitches };
