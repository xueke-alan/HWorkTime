"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { gameFixture } = require("../../lib/level-picker-fixture.cjs");
const { pickerModules } = require("../../lib/level-picker-modules.cjs");
const { loadBtn } = require("../workspace/verify-btn.cjs");

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const names = [
  "battleship",
  "chess",
  "chinese-checkers",
  "connect-four",
  "dots-and-boxes",
  "go",
  "jungle",
  "junqi",
  "mahjong",
  "quoridor",
  "reversi",
  "ultimate-ttt",
];
const Btn = loadBtn();
for (const name of names) {
  const fixture = gameFixture();
  const { app, context } = fixture;
  app.isDevelopmentEnabled = () => false;
  const load = (file) =>
    vm.runInContext(read(file), context, { filename: file });
  load("assets/js/games/registry.js");
  load("assets/js/games/catalog.js");
  const id = "game-" + name;
  const definition = app.games.resources().find((entry) => entry.id === id);
  assert(definition, name);
  definition.rules.forEach(load);
  load("assets/js/services/game-archive.js");
  const archive = app.services.gameArchive;
  Object.assign(
    archive,
    archive.create(() => ({
      getItem: (key) => fixture.saves.get(key) ?? null,
      setItem: (key, value) => fixture.saves.set(key, value),
      removeItem: (key) => fixture.saves.delete(key),
    })),
  );
  load("assets/js/games/ui.js");
  fixture.stubViews();
  app.games.createUltimateTttEngine = () => ({
    load: () => Promise.resolve(),
    dispose() {},
  });
  load(definition.source);
  const lifetime = fixture.signal();
  const game = app.games.get(id).create({
    container: fixture.root,
    signal: lifetime.signal,
  });
  assert.equal(fixture.pickers.length, 1, name);
  const [picker] = fixture.pickers;
  assert(picker.visible, name + " settings initially visible");
  const { LevelPicker } = pickerModules(
    { WorkTimeApp: app },
    {
      "../../ApplicationTheme": { useLanguage() {} },
      "../../components/Btn": { default: Btn },
    },
  )("LevelPicker");
  function markup() {
    return renderToStaticMarkup(
      React.createElement(LevelPicker, {
        data: picker.data,
        id: "setup-" + name,
        setup: { actionAttribute: picker.data.actionAttribute },
        pending: new Set(),
        error: "",
        run() {},
      }),
    );
  }
  const ai = markup();
  assert.match(ai, /class="game-level-picker-header"/, name);
  assert.match(ai, /data-picker-action=/, name + " has an action");
  assert.doesNotMatch(
    ai,
    /game-level-picker-card|games.levelStatus.choose/,
    name,
  );
  if (name === "mahjong") {
    assert.doesNotMatch(ai, /<nav/, name + " one column");
    assert.equal(picker.data.sections[0].actions.length, 5, name);
    assert.equal(picker.data.sections[1].details.length, 3, name);
    assert.match(ai, /<details/, name);
  } else {
    assert.match(ai, /<nav/, name + " mode navigation");
    assert.match(ai, /data-picker-field="difficulty"/, name);
    const [section] = picker.data.sections;
    const difficulty = section.fields.find(
      (field) => field.id === "difficulty",
    );
    const next = difficulty.options.find(
      (option) => option.value !== difficulty.value,
    );
    difficulty.onChange(next.value);
    assert.equal(
      picker.data.sections[0].fields.find((field) => field.id === "difficulty")
        .value,
      next.value,
      name + " updates difficulty",
    );
    if (picker.data.onCategoryChange) {
      picker.data.onCategoryChange("local");
      assert.equal(picker.data.selectedCategoryId, "local", name);
      assert.doesNotMatch(markup(), /data-picker-field="difficulty"/, name);
      picker.data.onCategoryChange("ai");
      assert.equal(
        picker.data.sections[0].fields.find(
          (field) => field.id === "difficulty",
        ).value,
        next.value,
        name + " preserves difficulty across modes",
      );
    }
    if (name === "ultimate-ttt") {
      const chain = picker.data.sections[0].fields.find(
        (field) => field.id === "chain",
      );
      assert.match(ai, /type="checkbox"/);
      chain.onChange(!chain.value);
      assert.equal(
        picker.data.sections[0].fields.find((field) => field.id === "chain")
          .value,
        !chain.value,
      );
    }
  }
  lifetime.abort();
  game.dispose();
}
console.log(
  `${names.length} game setup adapters and shared JSX verified without a browser.`,
);
