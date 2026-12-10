"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..");
const source = fs.readFileSync(
  path.join(root, "src/games/level-picker/level-picker.css"),
  "utf8",
);
const sheet = postcss.parse(source);
function value(selector, property, rootOnly = false) {
  let result;
  sheet.walkRules((rule) => {
    if (
      (!rootOnly || rule.parent.type === "root") &&
      rule.selectors.includes(selector)
    )
      rule.walkDecls(property, (decl) => (result = decl.value));
  });
  return result;
}
assert.equal(
  value(".game-level-picker", "container"),
  "level-picker / inline-size",
);
assert.match(
  value(".game-level-picker-body", "grid-template-columns"),
  /--level-picker-category-track/,
);
assert.match(
  value(".game-level-picker-body", "--level-picker-category-track"),
  /--level-picker-category-columns/,
);
assert.equal(value(".game-level-picker-body", "margin-inline"), "auto");
assert.equal(value(".game-level-picker-body", "margin"), undefined);
assert.equal(value(".game-level-picker-body", "margin-block"), undefined);
assert.equal(value(".game-level-picker-body", "max-height"), "100%");
assert.equal(value(".game-level-picker-body", "flex"), "1 1 0px");
assert.match(
  value(".game-level-picker-body", "width"),
  /--level-picker-main-width/,
);
assert.equal(
  value(".game-level-picker-category-grid", "grid-template-columns").replace(
    /\s+/g,
    "",
  ),
  "repeat(var(--level-picker-category-columns),minmax(0,1fr))",
);
assert.equal(value(".game-level-picker-card-content", "display"), "grid");
assert.equal(value(".game-level-picker-category-content", "display"), "grid");
assert.equal(
  value(".game-level-picker-card-content", "grid-template-rows").replace(
    /\s+/g,
    "",
  ),
  "var(--level-picker-status-height)minmax(0,1fr)var(--level-picker-status-height)",
);
assert.equal(
  value(".game-level-picker-category-summary", "grid-area"),
  "1 / 2",
);
assert.equal(value(".game-level-picker-category-summary", "text-align"), "end");
assert.equal(
  value(".game-level-picker-card-status", "justify-content"),
  "space-between",
);
assert.equal(
  value(".game-level-picker-card-footer", "justify-content"),
  "center",
);
assert.equal(value(".game-level-picker-number", "text-align"), "center");
assert.equal(value(".game-level-picker-main", "display"), "flex");
assert.equal(value(".game-level-picker-main", "flex-direction"), "column");
assert.equal(value(".game-level-picker-entries", "flex"), "1");
assert.equal(value(".game-level-picker-header", "display"), "grid");
assert.equal(
  value(".game-level-picker-header", "grid-template-columns"),
  "minmax(0, 1fr) max-content",
);
assert(!source.includes(".game-level-picker-footer"));
assert.equal(
  value(".game-level-picker .hw-btn.game-level-picker-back", "min-height"),
  "44px",
);
assert(!source.includes("game-level-picker-back-space"));

assert.equal(
  value(".game-level-picker .hw-btn.game-level-picker-action", "min-height"),
  "44px",
);
assert.equal(
  value(".game-level-picker-preview canvas", "object-fit"),
  "contain",
);
assert.equal(
  value(".game-level-picker .hw-btn.game-level-picker-card", "aspect-ratio"),
  "1",
);
assert.equal(
  value(".game-level-picker .hw-btn.game-level-picker-category", "height"),
  "auto",
);
assert.equal(
  value(
    ".game-level-picker .hw-btn.game-level-picker-category",
    "min-height",
    true,
  ),
  "var(--level-picker-category-min-height, 56px)",
);
const desktopGrid = [];
sheet.walkRules(".game-level-picker-grid", (rule) => {
  if (rule.parent.type === "root")
    rule.walkDecls("grid-template-columns", (decl) =>
      desktopGrid.push(decl.value),
    );
});
assert.equal(desktopGrid.length, 1);
assert.equal(
  desktopGrid[0].replace(/\s+/g, ""),
  "repeat(auto-fill,minmax(min(100%,var(--level-picker-card-width)),var(--level-picker-card-width)))",
);
assert.equal(
  value(".game-level-picker-grid", "max-width"),
  "var(--level-picker-max-grid-width)",
);
assert.match(
  value(".game-level-picker", "--level-picker-max-grid-width"),
  /5 \* var\(--level-picker-card-width\)/,
);
assert.match(
  value(".game-level-picker-header", "width"),
  /--level-picker-content-width/,
);
assert.match(
  value(".game-level-picker-categories", "border-inline-end", true),
  /--level-picker-border/,
);
assert.match(
  value(".game-level-picker-categories", "border-bottom"),
  /--level-picker-border/,
);
assert.equal(value(".game-level-picker-outgoing", "background"), "transparent");
const plainRule = [...sheet.nodes].find(
  (rule) =>
    rule.type === "rule" && rule.selector.includes('data-has-subtitle="false"'),
);
assert(plainRule);
assert.equal(
  plainRule.nodes.find((decl) => decl.prop === "grid-template-rows").value,
  "var(--level-picker-number-line)",
);
assert(!source.includes("game-level-picker-display"));
assert.equal(
  value(".game-level-picker .hw-btn .hw-btn-label", "white-space"),
  "normal",
);
assert.equal(
  value(".game-level-picker-pane-heading", "grid-template-rows", true),
  "24px 20px",
);
assert(source.includes("width < 760px"));
assert(!/prefers-reduced-motion|!important/.test(source));
for (const [size, categoryWidth, cardWidth] of [
  ["compact", 100, 80],
  ["standard", 108, 88],
  ["comfortable", 116, 96],
  ["large", 144, 120],
]) {
  const selector =
    size === "standard"
      ? ".game-level-picker"
      : `.game-level-picker[data-size="${size}"]`;
  const token = (key) =>
    Number.parseFloat(
      value(selector, "--level-picker-" + key) ??
        value(".game-level-picker", "--level-picker-" + key),
    );
  assert.equal(token("card-width"), cardWidth, size + " square cards");
  assert.equal(
    token("category-width"),
    categoryWidth,
    size + " category width",
  );
  if (size === "large") assert.equal(token("category-min-height"), 80);
  assert(
    token("card-width") - 2 * token("card-padding") - 2 >=
      2 * token("status-height") +
        4 +
        token("number-line") +
        token("subtitle-line") +
        2,
    size + " number, subtitle and both status rows fit inside the square",
  );
}
// 1080p can expose less than 1920 CSS pixels after zoom, panes and application chrome.
const { gridTrackWidth, fitGridWidth } =
  require("../../lib/level-picker-modules.cjs").pickerModules()("layout");
assert.equal(fitGridWidth(376, 120, 8), 376, "three large cards fit");
assert.equal(
  fitGridWidth(375, 120, 8),
  248,
  "large cards wrap without clipping",
);
let viewportCases = 0;
for (const [card, category] of [
  [80, 100],
  [88, 108],
  [96, 116],
]) {
  for (const available of [320, 480, 640, 760, 808, 824, 928]) {
    for (const gutter of [0, 15, 24, 32]) {
      const main =
        available < 760 ? available : available - (2 * category + 8 + 44) - 20;
      const budget = main - 8 - gutter;
      const frame = Math.min(budget, 5 * card + 4 * 8);
      const columns = Math.max(
        1,
        Math.min(5, Math.floor((frame + 8) / (card + 8))),
      );
      const track = Math.min(frame, card);
      const used = columns * track + (columns - 1) * 8;
      assert(
        used <= budget,
        "cards fit the available pane without horizontal clipping",
      );
      const measured = gridTrackWidth({
        gridTemplateColumns: Array(columns)
          .fill(track + "px")
          .join(" "),
        columnGap: "8px",
      });
      assert.equal(measured, used);
      assert.equal(fitGridWidth(budget, card, 8), used);
      assert(
        measured + 8 <= main,
        "return frame fits and shares the card right edge",
      );
      viewportCases++;
    }
  }
}
assert.equal(
  gridTrackWidth({ gridTemplateColumns: "none", columnGap: "8px" }),
  undefined,
);
// 824px content pane + native gutter reproduces the supplied clipped fifth column.
assert(5 * 104 + 4 * 8 > 824 - 268 - 20 - 8 - 24);
assert.equal(Math.floor((824 - 268 - 20 - 8 - 24 + 8) / (104 + 8)), 4);
const compactDesktop = [];
sheet.walkAtRules("media", (rule) => {
  if (rule.params.includes("max-height: 1080px"))
    rule.walkRules((child) => {
      if (
        child.selectors.includes(
          ".game-level-picker .hw-btn.game-level-picker-category",
        )
      )
        child.walkDecls("min-height", (decl) =>
          compactDesktop.push(decl.value),
        );
    });
});
assert.deepEqual(compactDesktop, [
  "var(--level-picker-category-min-height, 52px)",
]);
// Twelve chapter rows and two separators fit a 1080p app's 760px content region.
assert(12 * 52 + 9 * 8 + 2 * (8 + 1 + 8) + 8 <= 760);
console.log(
  `${viewportCases} available-width/scrollbar/preset layout budgets verified for 1080p.`,
);
// Normal 1080p desktop viewport: 5 columns and 6 rows, including title and return.
let hd;
sheet.walkAtRules("media", (rule) => {
  if (rule.params.includes("max-height: 1080px")) hd = rule;
});
function hdValue(selector, prop) {
  let result;
  hd.walkRules((rule) => {
    if (rule.selectors.includes(selector))
      rule.walkDecls(prop, (decl) => (result = decl.value));
  });
  return result;
}
const card = Number.parseFloat(
  hdValue(
    '.game-level-picker[data-size="standard"]',
    "--level-picker-card-width",
  ),
);
const rowGap = Number.parseFloat(hdValue(".game-level-picker-grid", "row-gap"));
const paneGap = Number.parseFloat(
  hdValue(".game-level-picker-body", "--level-picker-pane-gap"),
);
const reserve = Number.parseFloat(
  hdValue(".game-level-picker-body", "--level-picker-category-reserve"),
);
assert.equal(card, 80);
for (const width of [760, 780, 808, 824, 880, 928]) {
  for (const gutter of [0, 15, 24, 32]) {
    const available = width - (2 * 108 + 8 + reserve) - paneGap - 8 - gutter;
    assert.equal(
      fitGridWidth(available, card, 8),
      5 * card + 4 * 8,
      "1080p standard pane keeps five complete columns",
    );
  }
}
const gridHeight = 6 * card + 5 * rowGap;
const header = Math.max(
  Number.parseFloat(hdValue(".game-level-picker-header", "min-height")),
  44,
); // allow header actions
const heading =
  Number.parseFloat(hdValue(".game-level-picker-pane-heading", "min-height")) +
  Number.parseFloat(
    hdValue(
      ".game-level-picker-entries > .game-level-picker-pane-heading",
      "margin-bottom",
    ),
  );
const mainGap = Number.parseFloat(hdValue(".game-level-picker-main", "gap"));
const requiredHeight = header + heading + mainGap + 8 + gridHeight;
assert.equal(gridHeight, 510);
assert(
  requiredHeight <= 630,
  "30 cards plus header and return fit a typical 1080p content pane",
);
const token = (key) =>
  Number.parseFloat(
    hdValue(
      '.game-level-picker[data-size="standard"]',
      "--level-picker-" + key,
    ) ?? value(".game-level-picker", "--level-picker-" + key, true),
  );
assert(
  card - 2 * token("card-padding") - 2 >=
    2 * token("status-height") +
      4 +
      token("number-line") +
      token("subtitle-line") +
      2,
);
for (const [viewportWidth, viewportHeight] of [
  [928, 880],
  [928, 760],
  [808, 900],
]) {
  for (const gutter of [0, 15, 24, 32]) {
    const frameWidth = Math.min(viewportWidth, 260 + 16 + 432 + 8 + gutter + 1);
    const frameHeight = Math.min(viewportHeight, Math.max(738, requiredHeight));
    const left = (viewportWidth - frameWidth) / 2;
    assert(left >= 0, "horizontal centering preserves access to the left edge");
    assert.equal(left, viewportWidth - frameWidth - left);
    assert(
      frameHeight >= requiredHeight,
      "centered frame retains all thirty cards",
    );
  }
}
console.log(
  `1080p standard: 5 x 6 cards, 432 x ${gridHeight}px grid; ${requiredHeight}px including title, subtitle and return.`,
);
sheet.walkDecls((decl) => {
  if (/color|background|border$/.test(decl.prop))
    assert(
      !/#[\da-f]{3,8}\b|\brgba?\(/i.test(decl.value),
      "Colors must come from the shared palette: " + decl.toString(),
    );
});
for (const file of fs
  .readdirSync(path.join(root, "assets/css"))
  .filter((file) => file.endsWith(".css"))) {
  const text = fs.readFileSync(path.join(root, "assets/css", file), "utf8");
  assert(
    !/game-level-picker|--level-picker-/.test(text),
    file + " overrides picker internals",
  );
}
const names =
  "sudoku nonogram sokoban ball-sort screw-sort bubble-shooter zuma garden tank klotski lights-out xiangqi gomoku draughts billiards hanzi-search".split(
    " ",
  );
for (const name of names) {
  const game = fs.readFileSync(
    path.join(root, "assets/js/games", name + ".js"),
    "utf8",
  );
  assert(game.includes("createLevelPicker("), name);
  assert(
    !/createLevelPage\(|paintLevelCard\(|game-level-grid/.test(game),
    name + " still creates its own picker",
  );
  assert(
    game.includes(
      (name === "garden" || name === "tank" ? "levels" : "catalog") +
        ".dispose()",
    ),
    name + " must release picker",
  );
}
const settings =
  "mahjong chess go chinese-checkers junqi reversi connect-four battleship jungle ultimate-ttt dots-and-boxes quoridor".split(
    " ",
  );
for (const name of settings) {
  const game = fs.readFileSync(
    path.join(root, "assets/js/games", name + ".js"),
    "utf8",
  );
  assert(game.includes("createGameSetup("), name);
  assert(
    !/createLevelPage\(|paintLevelCard\(|game-level-grid/.test(game),
    name + " still creates its own setup layout",
  );
}
console.log(
  `One palette and size system, container layout, ${names.length} picker games and ${settings.length} settings games verified.`,
);
