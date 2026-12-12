"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const postcss = require("postcss");
const root = path.resolve(__dirname, "../../..");
const site = path.join(root, "_site");
const read = (file) => fs.readFileSync(path.join(site, file), "utf8");
const levelNames =
  "sudoku nonogram queens shikaku sokoban ball-sort screw-sort bubble-shooter zuma garden tank klotski lights-out xiangqi gomoku draughts billiards hanzi-search".split(
    " ",
  );
const setupNames =
  "battleship chess chinese-checkers connect-four dots-and-boxes go jungle junqi mahjong quoridor reversi ultimate-ttt".split(
    " ",
  );
for (const name of [...levelNames, ...setupNames]) {
  const file = "assets/js/games/" + name + ".js";
  const text = read(file);
  assert.equal(
    text,
    fs.readFileSync(path.join(root, file), "utf8"),
    file + " stale",
  );
  acorn.parse(text, { ecmaVersion: "latest" });
  assert(
    text.includes(
      setupNames.includes(name) ? "createGameSetup(" : "createLevelPicker(",
    ),
  );
}
const app = { data: {} };
for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
  vm.runInNewContext(read("assets/js/locales/runtime/" + locale + ".js"), {
    WorkTimeApp: app,
  });
  vm.runInNewContext(
    read("assets/js/locales/runtime/games/" + locale + ".js"),
    { WorkTimeApp: app },
  );
  for (const key of ["empty", "error", "current", "playing", "levelCount"])
    assert(
      app.data.locales[locale]["games.levelPicker." + key],
      locale + " missing picker copy",
    );
}
const chunks = fs
  .readdirSync(path.join(site, "assets/js/ui/file-chunks"))
  .filter((file) => file.endsWith(".js"));
const session = chunks
  .map((file) => ({ file, text: read("assets/js/ui/file-chunks/" + file) }))
  .filter(({ text }) => text.includes("game-level-picker-card"));
assert.equal(session.length, 1, "One lazy file session view owns the picker");
acorn.parse(session[0].text, { ecmaVersion: "latest", sourceType: "module" });
const fileCss = read("assets/js/ui/file-chunks/level-picker.css");
assert(
  !read("assets/js/ui/workspace-file.min.css").includes(
    ".game-level-picker-grid",
  ),
);
const styleSheet = postcss.parse(fileCss);
const desktopColumns = [];
styleSheet.walkRules((rule) => {
  if (
    rule.parent.type === "root" &&
    rule.selectors.includes(".game-level-picker-grid")
  )
    rule.walkDecls("grid-template-columns", (decl) =>
      desktopColumns.push(decl.value.replace(/\s+/g, "")),
    );
});
assert.deepEqual(desktopColumns, [
  "repeat(auto-fill,minmax(min(100%,var(--level-picker-card-width)),var(--level-picker-card-width)))",
]);
assert(fileCss.includes("--level-picker-max-grid-width"));
assert(fileCss.includes("--level-picker-content-width"));
assert(session[0].text.includes("data-has-subtitle"));
assert(session[0].text.includes("animateHeld"));
assert(session[0].text.includes("game-level-picker-main"));
assert(!session[0].text.includes("game-level-picker-footer"));
assert(fileCss.includes("--level-picker-main-width"));
assert(fileCss.includes("--level-picker-scrollbar-width"));
assert(session[0].text.includes("game-level-picker-category-separator"));
assert(!session[0].text.includes("game-level-picker-back-space"));
assert(fileCss.includes("data-has-subtitle"));
for (const marker of [
  "game-level-picker-card-content",
  "game-level-picker-category-content",
  "game-level-picker-category-separator",
  "game-level-picker-card-footer",
  "game-setup-page",
  "game-level-picker-checkbox",
  "game-level-picker-disclosure",
  "--level-picker-card-width",
])
  assert(
    fileCss.includes(marker),
    "Published picker template missing: " + marker,
  );
// The CSS minifier removes optional attribute-value quotes.
assert.match(fileCss, /\[data-size=(?:"compact"|'compact'|compact)\]/);
assert.match(fileCss, /\[data-size=(?:"large"|'large'|large)\]/);
assert.match(fileCss, /\[data-category-columns=(?:"1"|'1'|1)\]/);
assert(!session[0].text.includes("game-level-picker-display"));
assert(!fileCss.includes("game-level-picker-display"));
assert.match(fileCss, /aspect-ratio:1(?:;|})/);
assert(
  fileCss.includes("game-level-picker-card") &&
    fileCss.includes("@container level-picker"),
);
const manifest = JSON.parse(read("workspace/.vite/manifest.json"));
const sessionEntry = manifest["src/games/session-views.ts"];
assert(sessionEntry?.isDynamicEntry, "Online session view remains lazy");
const onlineRuntime = read("workspace/" + sessionEntry.file);
assert(onlineRuntime.includes("game-level-picker-card"));
assert(onlineRuntime.includes("game-level-picker-category-separator"));
assert(onlineRuntime.includes("createGameSetup"));
assert(session[0].text.includes("createGameSetup"));
const cssEntries = fs
  .readdirSync(path.join(site, "workspace/assets"))
  .filter((file) => file.endsWith(".css"));
assert(
  cssEntries.some((file) =>
    read("workspace/assets/" + file).includes("game-level-picker-card"),
  ),
);
console.log(
  "Published picker source, six locales, lazy online and file runtimes, and CSS parsed and verified.",
);
