"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { gameFixture } = require("../../lib/level-picker-fixture.cjs");
const root = path.resolve(__dirname, "../../..");
const {
  createLayoutAudit,
  verifyRapidSwitches,
} = require("../../lib/level-picker-audit.cjs");
const names = fs
  .readdirSync(path.join(root, "assets/js/games"))
  .filter(
    (file) =>
      file.endsWith(".js") &&
      /\.createLevelPicker\(/.test(
        fs.readFileSync(path.join(root, "assets/js/games", file), "utf8"),
      ),
  )
  .map((file) => path.basename(file, ".js"));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
async function main() {
  let layoutStates = 0,
    rapidSwitches = 0;
  for (const name of names) {
    const f = gameFixture(),
      { app, context } = f;
    app.isDevelopmentEnabled = () => false;
    const load = (file) =>
      vm.runInContext(read(file), context, { filename: file });
    load("assets/js/games/registry.js");
    load("assets/js/games/catalog.js");
    const definition = app.games
      .resources()
      .find((entry) => entry.id === "game-" + name);
    for (const file of definition.rules) load(file);
    load("assets/js/services/game-archive.js");
    const archive = app.services.gameArchive;
    Object.assign(
      archive,
      archive.create(() => ({
        getItem: (key) => f.saves.get(key) ?? null,
        setItem: (key, value) => {
          f.saves.set(key, value);
        },
        removeItem: (key) => f.saves.delete(key),
      })),
    );
    if (name === "hanzi-search") {
      const [firstLevel] = app.games.hanziSearchRules.levels;
      archive
        .session()
        .setItem(
          archive.keys[definition.id],
          JSON.stringify({ version: 1, bestTimes: { [firstLevel.id]: 1237 } }),
        );
    }
    load("assets/js/games/ui.js");
    f.stubViews();
    app.games.createGomokuEngine = () => ({ cancel() {}, dispose() {} });
    load(definition.source);
    const abort = f.signal();
    const game = app.games
      .get(definition.id)
      .create({ container: f.root, signal: abort.signal });
    assert.equal(f.pickers.length, 1, name + " owns one picker");
    const picker = f.pickers[0];
    const audit = createLayoutAudit(f, name);
    function chooser() {
      const trigger = f.root.querySelectorAll("button").find((button) => {
        if (name === "hanzi-search")
          return (
            button.dataset.hanziSearchAction === "levels" &&
            button.getClientRects().length > 0
          );
        return (
          Object.values(button.dataset).some((value) =>
            ["choose", "choose-stage", "levels", "setup"].includes(value),
          ) ||
          /games\.(?:sudoku|lights|klotski)\.choose$/.test(
            button.textContent,
          ) ||
          button.textContent === "games.billiards.back" ||
          button.dataset.hintText === "games.levelStatus.choose" ||
          button.classList.contains("zuma-stage")
        );
      });
      assert(trigger, name + " chooser trigger");
      trigger.dispatchEvent({ type: "click" });
      assert(picker.visible, name + " chooser opens");
    }
    if (!picker.visible) {
      const actions = f.root.querySelectorAll("button");
      const trigger = actions.find(
        (button) =>
          button.dataset.tankAction === "choose-stage" ||
          button.dataset.gardenAction === "levels" ||
          button.textContent === "games.billiards.back",
      );
      assert(trigger, name + " chooser trigger");
      trigger.dispatchEvent({ type: "click" });
    }
    assert(picker.visible, name + " picker visible");
    assert(picker.data.levels?.length, name + " levels");
    audit.check(picker.data);
    const ids = picker.data.levels.map((level) => level.id);
    assert.equal(new Set(ids).size, ids.length, name + " stable unique IDs");
    for (const level of picker.data.levels)
      assert(Number.isFinite(level.number));
    const categories = picker.data.categories ?? [];
    for (const category of [...categories].reverse()) {
      picker.data.onCategoryChange(category.id);
      assert.equal(
        picker.data.selectedCategoryId,
        category.id,
        name + " controlled category",
      );
      audit.check(picker.data);
    }
    if (name === "draughts") picker.data.onCategoryChange("beginner");
    if (name === "tank") {
      const field = picker.data.sections[0].fields[0];
      field.onChange(2);
      assert.equal(
        picker.data.sections[0].fields[0].value,
        2,
        "tank player choice is controlled",
      );
    }
    if (name === "klotski") {
      const before = picker.data.levels.length;
      picker.data.actions
        .find((action) => action.id === "classics")
        .run(f.root);
      assert(picker.data.levels.length <= before, "classics filter");
      picker.data.actions
        .find((action) => action.id === "classics")
        .run(f.root);
      assert.equal(picker.data.levels.length, before);
    }
    if (
      !picker.data.levels.some(
        (level) =>
          !level.locked &&
          (level.categoryId == null ||
            level.categoryId === picker.data.selectedCategoryId),
      )
    ) {
      const playable = picker.data.levels.find(
        (level) => !level.locked && level.categoryId != null,
      );
      if (playable) picker.data.onCategoryChange(playable.categoryId);
    }
    const chosen = picker.data.levels.find(
      (level) =>
        !level.locked &&
        (level.categoryId == null ||
          level.categoryId === picker.data.selectedCategoryId),
    );
    if (chosen) {
      picker.data.onSelectLevel(chosen.id, f.root);
      assert.equal(picker.visible, false, name + " enters game");
      if (
        archive.keys[definition.id] &&
        name !== "hanzi-search" &&
        name !== "tank" &&
        name !== "garden" &&
        name !== "billiards" &&
        name !== "zuma"
      ) {
        const saved = f.readSave(archive.keys[definition.id]);
        assert(saved, name + " saved state");
      }
      chooser();
      const resumeCategory = picker.data.selectedCategoryId;
      for (const category of picker.data.categories ?? []) {
        picker.data.onCategoryChange(category.id);
        assert(picker.visible, name + " category switch stays in picker");
        audit.check(picker.data);
      }
      if (resumeCategory != null) picker.data.onCategoryChange(resumeCategory);
      assert.equal(
        typeof picker.data.onReturn,
        "function",
        name + " return available after a game opens",
      );
      audit.check(picker.data);
      const savedBefore = f.readSave(archive.keys[definition.id]);
      picker.data.onReturn();
      assert.equal(picker.visible, false, name + " returns to game");
      const savedAfter = f.readSave(archive.keys[definition.id]);
      if (savedBefore?.completed)
        assert.deepEqual(
          savedAfter.completed,
          savedBefore.completed,
          name + " return preserves achievements",
        );
      if (savedBefore?.drafts)
        assert.deepEqual(
          savedAfter.drafts,
          savedBefore.drafts,
          name + " return preserves drafts",
        );
      chooser();
    }
    if (name === "gomoku" || name === "xiangqi" || name === "draughts") {
      picker.data.onCategoryChange("ai");
      const field = picker.data.sections[0].fields[0];
      field.onChange("hard");
      assert.equal(
        picker.data.sections[0].fields[0].value,
        "hard",
        name + " AI setting",
      );
      if (name === "gomoku") {
        picker.data.sections[0].fields[1].onChange("on");
        assert.equal(
          picker.data.sections[0].fields[1].value,
          "on",
          "forbidden moves setting",
        );
      }
      if (name === "xiangqi") {
        picker.data.sections[0].actions[0].run(f.root);
        assert.equal(
          picker.data.sections[0].actions[0].pressed,
          true,
          "handicap toggle",
        );
      }
    }
    audit.check(picker.data);
    const rapid = await verifyRapidSwitches(audit.snapshots, name);
    layoutStates += audit.count;
    rapidSwitches += rapid;
    abort.abort();
    game.dispose();
    console.log(
      name +
        ": " +
        audit.count +
        " real JSX layouts, " +
        rapid +
        " rapid switches, selection/return and cleanup",
    );
  }
  console.log(
    `${names.length} discovered picker games: ${layoutStates} real JSX layouts and ${rapidSwitches} rapid category changes verified without a browser.`,
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
