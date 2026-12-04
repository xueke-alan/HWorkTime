"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { renderToStaticMarkup } = require("react-dom/server");
const { createCanvas, GlobalFonts, loadImage } = require("@napi-rs/canvas");
const { fixture } = require("../../lib/sidebar-motion-test-helpers.cjs");
const { pickerDouble } = require("../../lib/level-picker-view-double.cjs");

const published = process.argv.includes("--published");
const root = path.resolve(__dirname, "../../..");
const site = path.join(root, published ? "_site" : ".");
const read = (file) => fs.readFileSync(path.join(site, file), "utf8");
const id = "game-hanzi-search";
const creativeQuestions = [
  ["creative-number", "找数字", 20],
  ["creative-letter", "找字母", 20],
  ["creative-emoji", "找 emoji", 10],
];
const remarkTiers = ["awe", "impressed", "normal", "teasing", "mocking"];
const remarkKey = (tier, index) =>
  `games.hanziSearch.resultRemark.${tier}.${index}`;

function loadRatingMount() {
  const file = path.join(root, "src/games/Results.tsx");
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  const imports = {
    "../tabler-icons": {},
    "../ApplicationTheme": {},
    "../mount-view": {
      mountView: (host) => ({
        render(content) {
          host.innerHTML = renderToStaticMarkup(content);
        },
        dispose() {
          host.innerHTML = "";
        },
      }),
    },
    "antd/es/button": require("antd/lib/button"),
    "antd/es/rate": require("antd/lib/rate"),
  };
  vm.runInNewContext(
    outputText,
    { exports, require: (id) => imports[id] ?? require(id) },
    { filename: file },
  );
  return exports.mountHanziSearchRating;
}

function verifyCharacterBank(createAttempt, level) {
  const groups = new Set();
  for (let sample = 0; sample < 256; sample++) {
    const [board] = createAttempt(level, {
      random: () => (sample + 0.5) / 256,
    });
    const group = [...board.group].sort();
    const counts = group.map(
      (glyph) => board.cells.filter((cell) => cell === glyph).length,
    );
    assert.equal(counts[group.indexOf(board.target)], 1);
    assert.deepEqual(
      counts.sort((a, b) => a - b),
      [1, 199, 200],
    );
    groups.add(group.join(""));
  }
  assert.ok(groups.size >= 50);
  for (const pattern of [
    /[A-Za-z]/,
    /[À-ž]/,
    /\p{Script=Cyrillic}/u,
    /\p{Script=Greek}/u,
    /[0-9]/,
    /[§∂∪]/,
  ])
    assert.ok([...groups].some((group) => pattern.test(group)));
  for (const example of [/B.*β|β.*B/u, /E.*Σ|Σ.*E/u])
    assert.ok([...groups].some((group) => example.test(group)));

  const font = path.join(site, "assets/fonts/HarmonyOS_Sans_Medium.ttf");
  assert.ok(GlobalFonts.registerFromPath(font, "Hanzi glyph verification"));
  const ctx = createCanvas(44, 44).getContext("2d");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Check the same face at narrow-screen and desktop tile sizes.
  for (const [size, minOverlap, minDistinctPixels] of [
    [11, 0.24, 2],
    [28, 0.25, 5],
  ]) {
    ctx.font = `500 ${size}px "Hanzi glyph verification"`;
    const glyphs = new Map();
    for (const glyph of new Set([...groups].join(""))) {
      ctx.clearRect(0, 0, 44, 44);
      ctx.fillText(glyph, 22, 22);
      glyphs.set(glyph, ctx.getImageData(0, 0, 44, 44).data);
    }
    for (const group of groups) {
      const characters = [...group];
      for (const [left, right] of [
        [0, 1],
        [0, 2],
        [1, 2],
      ]) {
        const [first, second] = [characters[left], characters[right]];
        const [a, b] = [glyphs.get(first), glyphs.get(second)];
        let union = 0,
          intersection = 0,
          distinct = 0;
        for (let i = 3; i < a.length; i += 4) {
          union += Math.max(a[i], b[i]);
          intersection += Math.min(a[i], b[i]);
          if (Math.abs(a[i] - b[i]) >= 55) distinct++;
        }
        const pair = first + " / " + second + " at " + size + "px";
        assert.ok(intersection / union >= minOverlap, pair + " similar shapes");
        assert.ok(
          distinct >= minDistinctPixels,
          pair + " distinguishable glyphs",
        );
      }
    }
  }
}

async function verifyArtwork(
  kitchen,
  edition,
  offlineFiles,
  createAttempt,
  level,
) {
  const { groups, starterCount } = edition.hanziSearch;
  assert.ok(groups.length >= 30);
  assert.ok(starterCount > 1 && starterCount < groups.length);
  const starterGroups = groups.slice(0, starterCount);
  assert.ok(offlineFiles.includes(edition.base + "index.js"));
  const numberOf = (id) => Number(id.slice(3));
  const excludedFamilies = new Set(["猴头", "猴脸", "山羊"]);
  const size = 24;
  const ctx = createCanvas(size, size).getContext("2d");
  ctx.imageSmoothingQuality = "high";
  const thumbnails = new Map();
  async function thumbnail({ id, url }) {
    if (!thumbnails.has(id)) {
      const image = await loadImage(fs.readFileSync(path.join(site, url)));
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(image, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);
      for (let i = 0; i < data.length; i += 4)
        for (let channel = 0; channel < 3; channel++)
          data[i + channel] = Math.round(
            (data[i + channel] * data[i + 3]) / 255,
          );
      thumbnails.set(id, data);
    }
    return thumbnails.get(id);
  }
  for (const [index, group] of groups.entries()) {
    const random = () => (index + 0.5) / groups.length;
    const items = await kitchen.sampleLookalikes({ random });
    const ids = Array.from(items, ({ id }) => id);
    assert.deepEqual(ids.map(numberOf), Array.from(group));
    assert.equal(new Set(ids).size, 3);
    assert.equal(new Set(items.map(({ family }) => family)).size, 1);
    assert.ok(!excludedFamilies.has(items[0].family));
    if (index < starterCount)
      assert.ok(items.every(({ url }) => offlineFiles.includes(url)));
    const [puzzle] = createAttempt(level, { random, artworkIds: ids });
    const counts = ids.map(
      (id) => puzzle.cells.filter((cell) => cell === id).length,
    );
    assert.equal(counts[ids.indexOf(puzzle.target)], 1);
    assert.deepEqual(
      counts.sort((a, b) => a - b),
      [1, 49, 50],
    );

    // Compare all three pairs and check that changes are concentrated in
    // the center and inside the shared silhouette of the reviewed portraits.
    const pixels = [];
    for (const item of items) pixels.push(await thumbnail(item));
    for (const [left, right] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      const a = pixels[left],
        b = pixels[right];
      let union = 0,
        intersection = 0,
        delta = 0,
        visibleDelta = 0,
        centerDelta = 0,
        interiorDelta = 0;
      for (let i = 0; i < a.length; i += 4) {
        const leftAlpha = a[i + 3];
        const rightAlpha = b[i + 3];
        intersection += Math.min(leftAlpha, rightAlpha);
        union += Math.max(leftAlpha, rightAlpha);
        let pixelColorDelta = 0;
        for (let channel = 0; channel < 3; channel++)
          pixelColorDelta += Math.abs(a[i + channel] - b[i + channel]);
        delta += pixelColorDelta;
        const pixelDelta =
          pixelColorDelta + 1.5 * Math.abs(leftAlpha - rightAlpha);
        visibleDelta += pixelDelta;
        const x = ((i / 4) % size) + 0.5;
        const y = Math.floor(i / 4 / size) + 0.5;
        if (((x - 12) / 8.3) ** 2 + ((y - 13.4) / 8.6) ** 2 <= 1)
          centerDelta += pixelDelta;
        if (leftAlpha > 185 && rightAlpha > 185) interiorDelta += pixelDelta;
      }
      const pair = ids[left] + " and " + ids[right];
      assert.ok(intersection / union >= 0.95, pair + " silhouette");
      assert.ok(centerDelta / visibleDelta >= 0.57, pair + " centered changes");
      assert.ok(
        interiorDelta / visibleDelta >= 0.72,
        pair + " changes inside silhouette",
      );
      const colorDistance = delta / (3 * union);
      assert.ok(
        colorDistance >= 0.025 && colorDistance <= 0.15,
        pair + " visible detail",
      );
    }
  }
  return starterGroups;
}

async function verify() {
  const f = fixture();
  const { app, document, context } = f;
  const evaluate = (file) =>
    vm.runInContext(read(file), context, { filename: file });
  let now = 0;
  const tick = (delta) => {
    now += delta;
    f.advance(delta);
  };
  context.performance = { now: () => now };
  context.atob = atob;
  context.navigator = { onLine: true };
  context.location = { protocol: "https:" };
  context.caches = { async match() {} };
  f.Node.prototype.decode = async function () {
    assert.ok(read(this.src).length);
  };
  Object.defineProperty(f.Node.prototype, "id", {
    set(value) {
      this.setAttribute("id", value);
    },
  });
  f.Node.prototype.replaceChildren = function (...children) {
    for (const child of [...this.children]) child.remove();
    this.append(...children);
  };
  app.isDevelopmentEnabled = () => false;
  evaluate("assets/js/games/registry.js");
  evaluate("assets/js/games/catalog.js");
  evaluate("assets/js/games/ui.js");
  document.body = f.workspace;
  app.data = {};
  for (const language of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    evaluate(`assets/js/locales/runtime/${language}.js`);
    evaluate(`assets/js/locales/runtime/games/${language}.js`);
    for (const key of [
      "replayLevel",
      "playAgain",
      "creative",
      "numbers",
      "letters",
      "emoji",
      "creativeTarget",
      "loadingArtwork",
      "resultRating",
      "trophyBronze",
      "trophyBronze.short",
      "trophySilver",
      "trophySilver.short",
      "trophyGold",
      "trophyGold.short",
    ])
      assert.ok(
        app.data.locales[language]["games.hanziSearch." + key],
        `${language} ${key}`,
      );
    assert.match(
      app.data.locales[language]["games.hanziSearch.trophySilver.short"],
      /< \{score\}/,
      language,
    );
    for (const tier of remarkTiers) {
      const lines = Array.from(
        { length: 15 },
        (_, index) => app.data.locales[language][remarkKey(tier, index)],
      );
      assert.ok(lines.every(Boolean), `${language} ${tier}`);
      assert.equal(new Set(lines).size, 15, `${language} ${tier}`);
    }
  }
  app.i18n = {
    locale: "zh-CN",
    t: (key, args = {}) =>
      app.data.locales[app.i18n.locale][key].replace(
        /\{(\w+)\}/g,
        (_, name) => args[name],
      ),
  };
  const loads = [];
  app.services = {
    assets: {
      url: (file) => file,
      async scripts(files) {
        for (const file of files) evaluate(file);
      },
      async script(file, { validate }) {
        evaluate(file);
        assert.ok(validate());
      },
      async style(file) {
        assert.match(read(file), /\.hanzi-search-board/);
        loads.push(file);
      },
    },
  };
  evaluate("assets/js/emoji-kitchen-edition.js");
  evaluate("assets/js/services/emoji-kitchen.js");
  const saves = new Map();
  const memory = {
    getItem: (key) => saves.get(key) ?? null,
    setItem: (key, value) => saves.set(key, value),
  };
  evaluate("assets/js/services/game-archive.js");
  const archive = app.services.gameArchive;
  Object.assign(
    archive,
    archive.create(() => memory),
  );
  const trophySaves = new Map();
  const trophyArchive = archive.create(() => ({
    getItem: (key) => trophySaves.get(key) ?? null,
    setItem: (key, value) => trophySaves.set(key, value),
  }));
  const trophyKey = archive.keys[id];
  const trophyState = () => Array.from(trophyArchive.achievements(id));
  const trophyTiers = () =>
    trophyState()
      .filter((trophy) => trophy.unlocked)
      .map((trophy) => trophy.tier);
  trophySaves.set(
    trophyKey,
    JSON.stringify({
      version: 1,
      bestTimes: {
        "expert-shake": 8001,
        "expert-gradient": 200,
        "grandmaster-shake": 9000,
        "creative-number": 2999,
        "creative-letter": 2999,
        "creative-emoji": 3001,
      },
      achievementDates: { silver: 1 },
    }),
  );
  assert.deepEqual(trophyTiers(), ["gold"]);
  assert.equal(trophyState().find(({ tier }) => tier === "silver").target, 3);
  assert.equal(trophyState().at(-1).earnedAt, undefined);
  app.ui.loadFeature = async (name) => loads.push(name);
  const entry = app.games.list().find((game) => game.id === id);
  assert.equal(entry?.lazy, true);
  assert.equal(app.i18n.t(entry.nameKey), "字里找字");
  const game = await app.games.load(id);
  const saveTrophyTime = (level, time) =>
    Array.from(
      trophyArchive
        .session()
        .setItem(
          trophyKey,
          JSON.stringify({ version: 1, bestTimes: { [level]: time } }),
        ),
    );
  assert.deepEqual(saveTrophyTime("expert-shake", 8000), ["bronze"]);
  assert.deepEqual(saveTrophyTime("creative-emoji", 3000), []);
  assert.deepEqual(trophyTiers(), ["bronze", "gold"]);
  assert.deepEqual(saveTrophyTime("creative-emoji", 2999), ["silver"]);
  assert.deepEqual(trophyTiers(), ["bronze", "silver", "gold"]);
  const awardedDates = trophyState().map((trophy) => trophy.earnedAt);
  assert.ok(awardedDates.slice(0, 2).every((date) => date > 0));
  assert.deepEqual(saveTrophyTime("expert-shake", 7600), []);
  assert.deepEqual(saveTrophyTime("creative-emoji", 3000), []);
  assert.deepEqual(
    trophyState().map((trophy) => trophy.earnedAt),
    awardedDates,
  );
  const exported = archive.validate(trophyArchive.snapshot()).games[id];
  assert.equal(exported.bestTimes["creative-emoji"], 2999);
  assert.equal(exported.achievementDates.bronze, awardedDates[0]);
  assert.equal(exported.achievementDates.silver, awardedDates[1]);
  assert.deepEqual(loads, ["game-session", entry.style]);
  assert.match(
    read(entry.style),
    /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/,
  );
  const css = read(entry.style);
  assert.match(css, /\.hanzi-search-next\[hidden\][^{]*\{\s*display:\s*none/);
  assert.match(
    css,
    /:has\(> \.hanzi-search-next\[hidden\]\)\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/,
  );
  assert.match(
    css,
    /grid-template-columns:\s*repeat\(\s*3,\s*minmax\(min\(88%, calc\(0\.86 \* var\(--hanzi-panel-width\)\)\), 1fr\)/,
  );
  assert.match(
    css,
    /hanzi-search-colors 4\.2s linear infinite var\(--hanzi-color-phase/,
  );
  assert.match(css, /hanzi-search-shake 2\.4s linear infinite/);
  assert.match(
    css,
    /@keyframes hanzi-search-shake\s*\{\s*0%,\s*89%,\s*97%,\s*100%/,
  );
  assert.match(css, /font-size: clamp\(4rem, 14vw, 6rem\)/);
  assert.match(
    css,
    /grid-template-columns:\s*repeat\(var\(--hanzi-columns, 5\), minmax\(0, 1fr\)\)/,
  );
  assert.match(
    css,
    /\.hanzi-search-dense \.hanzi-search-board\s*\{\s*gap: min\(0\.35%, 3px\)/,
  );
  assert.match(
    css,
    /\.hanzi-search-dense \.hanzi-search-tile\s*\{\s*font-size: clamp\(0\.5rem, calc\(75cqw \/ var\(--hanzi-columns\)\)/,
  );
  assert.match(
    css,
    /\.hanzi-search-emoji \.hanzi-search-glyph\s*\{\s*font-family:[^}]*"Segoe UI Emoji"/,
  );
  assert.match(
    css,
    /\.hanzi-search-numbers \.hanzi-search-glyph\s*\{\s*font-family: "HWorkTime Seven Segment"/,
  );
  const digitFont = "assets/fonts/seven-segment.ttf";
  assert.match(css, /url\("\.\.\/fonts\/seven-segment\.ttf"\)/);
  assert.ok(entry.offline.includes(digitFont));
  assert.match(
    css,
    /\.hanzi-search-letters \.hanzi-search-glyph\s*\{\s*font-family: var\(--font-ui-medium\)/,
  );
  assert.match(
    css,
    /\.hanzi-search-creative:not\(\[hidden\]\)[^{]*\{[^}]*grid-template-rows: auto minmax\(0, 1fr\) auto/,
  );
  assert.match(
    css,
    /\.hanzi-search-creative \.hanzi-search-panels\s*\{[^}]*container-type: size/,
  );
  assert.match(
    css,
    /\.hanzi-search-creative \.hanzi-search-panel\s*\{\s*width: min\(100cqw, 100cqh\)/,
  );
  assert.match(
    css,
    /\.hanzi-search-art\s*\{[^}]*object-fit: contain;\s*object-position: center/,
  );
  assert.match(
    read("assets/css/game-session.css"),
    /\.game-confetti\s*\{[^}]*opacity:\s*0\s*;/,
  );
  assert.match(read("index.html"), /id="icon-game-hanzi-search"/);
  if (published) {
    const self = {};
    vm.runInNewContext(read("offline-shell.js"), { self });
    const pack = self.WORKTIME_SHELL.apps.find((app) => app.id === id);
    assert.ok(pack);
    for (const file of [
      ...entry.rules,
      entry.source,
      entry.style,
      ...entry.offline,
    ])
      assert.ok(
        pack.files.some((asset) => asset.split("?")[0] === file),
        file,
      );
  }

  const { createAttempt, levels, resultRemarkTier } =
    app.games.hanziSearchRules;
  for (const [columns, ...limits] of [
    [4, 500, 1500, 4000, 8000],
    [5, 600, 1650, 4400, 8800],
    [6, 700, 1800, 4800, 9600],
    [7, 800, 1950, 5200, 10400],
    [8, 900, 2100, 5600, 11200],
    [9, 1000, 2250, 6000, 12000],
    [10, 1100, 2400, 6400, 12800],
    [20, 2100, 3900, 10400, 20800],
  ]) {
    for (const targets of [1, 3]) {
      limits.forEach((limit, index) => {
        const total = limit * targets;
        assert.equal(
          resultRemarkTier(total, columns, targets),
          remarkTiers[index],
        );
        assert.equal(
          resultRemarkTier(total + 1, columns, targets),
          remarkTiers[index + 1],
        );
      });
    }
  }
  let seed = 239;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  assert.equal(new Set(levels.map((level) => level.id)).size, 75);
  assert.equal(
    levels.filter((level) => level.categoryId !== "creative").length,
    72,
  );
  const fixed = levels.filter((level) => !level.kind && !level.mode);
  assert.equal(fixed.length, 54);
  assert.equal(
    new Set(fixed.map(({ group }) => [...group].sort().join(""))).size,
    fixed.length,
  );
  assert.ok(
    fixed.every(
      ({ score }, index) =>
        Number.isInteger(score) &&
        score >= 74 &&
        score <= 100 &&
        (index === 0 || score >= fixed[index - 1].score),
    ),
  );
  for (const level of fixed) {
    for (const [index, glyph] of [...level.group].entries()) {
      const [board] = createAttempt(level, { random: () => (index + 0.5) / 3 });
      assert.equal(board.target, glyph);
      assert.equal(board.group, level.group);
    }
  }
  for (const level of levels) {
    const boards = createAttempt(level, { random });
    assert.equal(boards.length, level.mode ? 3 : 1);
    assert.equal(
      new Set(boards.map(({ target }) => target)).size,
      boards.length,
    );
    for (const board of boards) {
      if (!level.kind) {
        assert.equal(board.group.length, 3);
        assert.equal(new Set(board.group).size, 3);
        if (level.mode) assert.ok(board.score >= 86);
        else assert.equal(board.score, level.score);
      }
      assert.equal(board.cells.length, level.columns ** 2);
      assert.equal(
        board.cells.filter((char) => char === board.target).length,
        1,
      );
      assert.equal(new Set(board.cells).size, board.group.length);
    }
    const previousTargets = new Set(boards.map((board) => board.target));
    const previousGroups = new Set(
      boards.map(({ group }) => [...group].sort().join("")),
    );
    const redrawn = createAttempt(level, { random: () => 0, previous: boards });
    assert.equal(redrawn.length, boards.length);
    for (const board of redrawn) {
      assert.equal(board.columns, level.columns);
      assert.ok(!previousTargets.has(board.target));
      if (level.mode || (level.kind && level.kind !== "numbers"))
        assert.ok(!previousGroups.has([...board.group].sort().join("")));
      if (!level.kind && !level.mode) assert.equal(board.group, level.group);
    }
  }
  for (const [index, [id, , columns]] of creativeQuestions.entries()) {
    const level = levels.at(index - creativeQuestions.length);
    assert.equal(level.id, id);
    assert.equal(level.categoryId, "creative");
    assert.equal(level.number, index + 1);
    assert.equal(level.columns, columns);
  }
  const numberTargets = new Set();
  verifyCharacterBank(createAttempt, levels.at(-2));
  const kitchen = app.services.emojiKitchen;
  const edition = app.data.emojiKitchenEdition;
  const starterGroups = await verifyArtwork(
    kitchen,
    edition,
    entry.offline,
    createAttempt,
    levels.at(-1),
  );
  for (let attempt = 0; attempt < 250; attempt++) {
    const [digits] = createAttempt(levels.at(-3), { random });
    assert.equal([...digits.group].sort().join(""), "03689");
    assert.deepEqual(
      [...digits.group]
        .map((digit) => digits.cells.filter((cell) => cell === digit).length)
        .sort((a, b) => a - b),
      [1, 99, 100, 100, 100],
    );
    numberTargets.add(digits.target);
  }
  assert.equal([...numberTargets].sort().join(""), "03689");
  context.navigator.onLine = false;
  const numbers = (items) => Array.from(items, ({ id }) => Number(id.slice(3)));
  const lastDraw = { random: () => 0.999 };
  const starter = await kitchen.sampleLookalikes(lastDraw);
  assert.deepEqual(numbers(starter), Array.from(starterGroups.at(-1)));
  context.caches.match = async () => ({});
  const downloaded = await kitchen.sampleLookalikes(lastDraw);
  assert.deepEqual(
    numbers(downloaded),
    Array.from(edition.hanziSearch.groups.at(-1)),
  );
  context.navigator.onLine = true;
  const challenge = levels.find((level) => level.mode === "streak");
  const sampled = new Set();
  for (let attempt = 0; attempt < 1000; attempt++)
    for (const board of createAttempt(challenge, { random }))
      sampled.add([...board.group].sort().join(""));
  assert.ok(sampled.size >= 200);
  for (const level of fixed) {
    const key = [...level.group].sort().join("");
    assert.equal(sampled.has(key), level.score >= 86);
  }

  let picker;
  app.games.createLevelPicker = (options) => {
    picker = pickerDouble(options, document.createElement, (value) => {
      const text = document.createElement("#text");
      text.textContent = value;
      return text;
    });
    picker.setVisible(options.visible);
    return picker;
  };
  app.ui.mountHanziSearchRating = loadRatingMount();
  const abort = new AbortController();
  const session = game.create({ container: f.root, signal: abort.signal });
  const [play, result] = f.root.firstElementChild.children;
  const replay = result.querySelector(".hanzi-search-replay");
  const next = result.querySelector(".hanzi-search-next");
  const resultTime = result.querySelector(".hanzi-search-time-value");
  const resultRemark = result.querySelector(".hanzi-search-result-remark");
  const resultRating = result.querySelector(".hanzi-search-result-rating");
  assert.deepEqual(
    result.children.slice(result.children.indexOf(resultRemark)),
    [resultRemark, resultRating, next.parentElement],
  );
  assert.equal(resultRating.getAttribute("role"), "img");
  for (const description of [resultRemark, resultRating])
    assert.ok(
      next.getAttribute("aria-describedby").split(" ").includes(description.id),
    );
  function verifyRating(stars) {
    const html = resultRating.innerHTML;
    assert.match(
      html,
      /<ul[^>]*\bant-rate-disabled\b[^>]*tabindex="-1"[^>]*aria-hidden="true"/,
    );
    assert.match(html, /class="anticon anticon-star"/);
    assert.equal([...html.matchAll(/\brole="radio"/g)].length, 5);
    assert.equal([...html.matchAll(/\bant-rate-star-full\b/g)].length, stars);
    assert.doesNotMatch(html, /\bant-rate-star-half\b/);
    assert.equal(
      resultRating.getAttribute("aria-label"),
      app.i18n.t("games.hanziSearch.resultRating", { stars }),
    );
  }
  const stageTimes = result.querySelector(".hanzi-search-stage-times");
  const resultButtons = result.querySelectorAll("button");
  const recordBadge = result.querySelector(".hanzi-search-record");
  const trophyNotice = result.querySelector(".hanzi-search-trophy-notice");
  const justUnlocked = (tier) =>
    app.i18n.t("games.achievements.justUnlocked", {
      trophy: app.i18n.t("games.achievements." + tier),
    });
  const resultMistakes = result.querySelectorAll("dd").at(-1);
  const savedTimes = () => archive.read().games[id]?.bestTimes ?? {};
  const board = play.querySelector(".hanzi-search-board");
  const countdown = play.querySelector(".hanzi-search-countdown");
  const liveClock = play.querySelector(".hanzi-search-live-clock");
  const target = play.querySelector(".hanzi-search-target");
  const pickerButton = (view) => view.querySelector(".hanzi-search-secondary");
  assert.deepEqual(resultButtons, [pickerButton(result), next, replay]);
  assert.deepEqual(
    resultButtons.map((button) => button.textContent),
    ["选关", "下一关", "重试"],
  );
  assert.deepEqual(
    resultButtons.filter((button) =>
      button.classList.contains("hanzi-search-action"),
    ),
    [next],
  );
  const glyphValue = (host) =>
    host.querySelector("img")?.src ??
    (host.firstElementChild ?? host).textContent;
  const findTile = (correct, from = board, glyph = target) =>
    from.children.find(
      (cell) => (glyphValue(cell) === glyphValue(glyph)) === correct,
    );
  function click(cell) {
    cell.setAttribute("data-cell", cell.dataset.cell);
    if (cell.getClientRects().length) cell.focus();
    cell.parentElement.dispatchEvent({
      type: "click",
      target: cell.firstElementChild ?? cell,
    });
  }
  function completeWithRemarkRoll(value) {
    const math = vm.runInContext("Math", context);
    const originalRandom = math.random;
    math.random = () => {
      math.random = originalRandom;
      return value;
    };
    try {
      click(findTile(true));
    } finally {
      math.random = originalRandom;
    }
  }
  assert.equal(picker.page.hidden, false);
  assert.equal(play.hidden, true);
  assert.equal(result.hidden, true);
  assert.equal(picker.data.onReturn, null);
  assert.equal(
    picker.data.levels.every((level) => !level.bestTime),
    true,
  );
  assert.equal(picker.data.appearance.size, "large");
  assert.equal(picker.data.appearance.levelColumns, 3);
  assert.deepEqual(
    Array.from(picker.data.categories, ({ label, description }) =>
      [label, description].filter(Boolean).join(" "),
    ),
    [
      "汉字-简单 4 × 4",
      "汉字-中等 5 × 5",
      "汉字-困难 6 × 6",
      "汉字-高手 7 × 7",
      "汉字-大师 8 × 8",
      "汉字-宗师 9 × 9",
      "创意玩法",
    ],
  );
  picker.data.onCategoryChange("creative");
  assert.deepEqual(
    Array.from(
      picker.data.categoryGroups,
      (group) => group.separatorAfter ?? false,
    ),
    [true, false],
  );
  assert.equal(picker.data.categories.at(-1).groupId, "creative");
  assert.deepEqual(
    Array.from(picker.data.sections, ({ id }) => id),
    ["levels"],
  );
  assert.deepEqual(
    Array.from(
      picker.data.levels.filter((level) => level.categoryId === "creative"),
      ({ id, title, description, sectionId, number }) => [
        id,
        title,
        description,
        sectionId,
        number,
      ],
    ),
    creativeQuestions.map(([id, title, columns], index) => [
      id,
      title,
      `${columns} × ${columns}`,
      undefined,
      index + 1,
    ]),
  );
  const playPicker = pickerButton(play);
  const restart = play.querySelector(".hanzi-search-restart");
  assert.deepEqual(play.querySelectorAll(".hanzi-search-actions button"), [
    playPicker,
    restart,
  ]);
  assert.equal(restart.textContent, "重开");
  for (const [categoryId, cellCount] of [
    ["easy", 16],
    ["medium", 25],
    ["hard", 36],
  ]) {
    picker.data.onCategoryChange(categoryId);
    const categoryLevels = picker.data.levels.filter(
      (level) => level.categoryId === categoryId,
    );
    assert.equal(categoryLevels.filter((level) => !level.sectionId).length, 9);
    assert.deepEqual(
      Array.from(categoryLevels.slice(9), (level) => level.title),
      ["随机三连", "变色三连", "抖动三连"],
    );
    const chosen = categoryLevels[0];
    assert.equal(
      chosen.title,
      [...levels.find((level) => level.id === chosen.id).group].join(" "),
    );
    picker.data.onSelectLevel(chosen.id);
    assert.equal(
      play.style.getPropertyValue("--hanzi-board-width"),
      `${440 + (Math.sqrt(cellCount) - 4) * 40}px`,
    );
    assert.equal(picker.page.hidden, true);
    assert.equal(board.hidden, true);
    assert.equal(board.children.length, 0);
    assert.equal(countdown.hidden, false);
    assert.equal(countdown.textContent, "3");
    assert.equal(liveClock.hidden, false);
    assert.equal(liveClock.textContent, "0.000 sec");
    assert.equal(f.frames.size, 0);
    assert.ok(
      levels
        .find((level) => level.id === chosen.id)
        .group.includes(target.textContent),
    );
    tick(999);
    assert.equal(countdown.textContent, "3");
    tick(1);
    assert.equal(countdown.textContent, "2");
    if (categoryId === "easy") {
      session.pause();
      tick(5500);
      assert.equal(countdown.textContent, "2");
      assert.equal(board.hidden, true);
      session.resume();
      playPicker.dispatchEvent({ type: "click" });
      tick(4000);
      picker.data.onReturn();
      assert.equal(countdown.textContent, "2");
    }
    tick(1000);
    assert.equal(countdown.textContent, "1");
    assert.equal(board.hidden, true);
    tick(1000);
    assert.equal(countdown.hidden, true);
    assert.equal(board.hidden, false);
    assert.equal(board.children.length, cellCount);
    assert.equal(liveClock.textContent, "0.000 sec");
    tick(237);
    f.frame();
    assert.equal(liveClock.textContent, "0.237 sec");
    if (categoryId === "easy") {
      session.pause();
      tick(4500);
      assert.equal(f.frames.size, 0);
      assert.equal(liveClock.textContent, "0.237 sec");
      session.resume();
    }
    const wrong = findTile(false);
    click(wrong);
    assert.equal(wrong.dataset.feedback, "wrong");
    tick(1000);
    const beforeRibbons = f.effects.length;
    const correct = findTile(true);
    click(correct);
    click(correct);
    assert.equal(result.hidden, false);
    assert.equal(result.querySelector("h3").textContent, "用时");
    assert.equal(result.querySelector(".hanzi-search-time dt").hidden, true);
    assert.equal(resultTime.textContent, "1.237 sec");
    assert.equal(stageTimes.hidden, true);
    assert.equal(resultMistakes.textContent, "1");
    assert.equal(recordBadge.hidden, true);
    assert.equal(savedTimes()[chosen.id], 1237);
    assert.equal(liveClock.textContent, "1.237 sec");
    assert.equal(f.frames.size, 0);
    assert.equal(document.activeElement, next);
    const ribbons = document.body.querySelector(".game-celebration-ribbons");
    const bursts = f.effects.slice(beforeRibbons);
    assert.equal(ribbons.children.length, 64);
    assert.equal(bursts.length, 64);
    bursts.forEach(({ keyframes, options, startTime }, index) => {
      const launchX = index % 2 === 0 ? -12 : result.rect.width + 12;
      assert.ok(keyframes[0].transform.startsWith(`translate3d(${launchX}px,`));
      assert.equal(keyframes[0].opacity, 0);
      assert.equal(keyframes.at(-1).opacity, 0);
      assert.equal(options.delay, 0);
      assert.equal(startTime, document.timeline.currentTime);
    });
    assert.equal(next.disabled, false);
    if (categoryId === "easy") {
      bursts[0].finish();
      await Promise.resolve();
      assert.equal(ribbons.isConnected, true);
      for (const burst of bursts.slice(1)) burst.finish();
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(ribbons.isConnected, false);
    }
    pickerButton(result).dispatchEvent({ type: "click" });
    assert.equal(ribbons.isConnected, false);
    const completed = picker.data.levels.find(
      (level) => level.id === chosen.id,
    );
    assert.equal(completed.completed, true);
    assert.equal(completed.bestTime.text, "1.237 sec");
    assert.equal(completed.bestTime.label, "最佳用时 1.237 sec");
    assert.equal(
      picker.data.levels.find(
        (level) => level.categoryId === categoryId && level.number === 3,
      ).bestTime,
      undefined,
    );
  }
  picker.data.onReturn();
  const lastTarget = target.textContent;
  replay.dispatchEvent({ type: "click" });
  assert.equal(countdown.textContent, "3");
  assert.equal(board.hidden, true);
  tick(3000);
  assert.equal(board.children.length, 36);
  assert.notEqual(target.textContent, lastTarget);
  tick(412);
  completeWithRemarkRoll(0);
  assert.equal(resultRemark.textContent, "老师，收徒吗？我连题目都还没看完。");
  verifyRating(5);
  app.i18n.locale = "en";
  document.dispatchEvent({ type: "worktime:languagechange" });
  assert.equal(resultRemark.textContent, app.i18n.t(remarkKey("awe", 0)));
  verifyRating(5);
  assert.equal(
    resultRating.getAttribute("aria-label"),
    "Round rating: 5 out of 5 stars",
  );
  app.i18n.locale = "zh-CN";
  document.dispatchEvent({ type: "worktime:languagechange" });
  assert.equal(document.activeElement, next);
  assert.equal(recordBadge.hidden, false);
  assert.equal(recordBadge.textContent, "新纪录！");
  const hardFirst = levels.find(
    (level) => level.categoryId === "hard" && level.number === 1,
  );
  for (const [time, tier, stars] of [
    [412, "awe", 5],
    [700, "awe", 5],
    [701, "impressed", 4],
    [1801, "normal", 3],
    [4801, "teasing", 2],
    [9601, "mocking", 1],
  ]) {
    replay.dispatchEvent({ type: "click" });
    tick(3000);
    tick(time);
    completeWithRemarkRoll(0.99);
    assert.equal(resultRemark.textContent, app.i18n.t(remarkKey(tier, 14)));
    verifyRating(stars);
    assert.equal(recordBadge.hidden, true);
    assert.equal(savedTimes()[hardFirst.id], 412);
  }
  next.dispatchEvent({ type: "click" });
  assert.equal(countdown.textContent, "3");
  assert.equal(liveClock.textContent, "0.000 sec");
  assert.ok(
    levels
      .find((level) => level.categoryId === "hard" && level.number === 2)
      .group.includes(target.textContent),
  );
  assert.equal(document.body.querySelector(".game-celebration-ribbons"), null);
  tick(3000);
  click(findTile(false));
  tick(61);
  const oldTarget = target.textContent;
  const oldGroup = new Set(board.children.map((cell) => cell.textContent));
  restart.dispatchEvent({ type: "click" });
  assert.equal(liveClock.textContent, "0.000 sec");
  assert.notEqual(target.textContent, oldTarget);
  assert.equal(countdown.textContent, "3");
  assert.equal(board.hidden, true);
  assert.equal(f.frames.size, 0);
  assert.equal(f.timers.size, 1);
  tick(3000);
  assert.deepEqual(
    new Set(board.children.map((cell) => cell.textContent)),
    oldGroup,
  );
  tick(97);
  click(findTile(true));
  assert.equal(resultTime.textContent, "0.097 sec");
  assert.equal(resultMistakes.textContent, "0");
  assert.equal(recordBadge.hidden, true);

  function openLevel(categoryId, number) {
    pickerButton(result).dispatchEvent({ type: "click" });
    picker.data.onCategoryChange(categoryId);
    picker.data.onSelectLevel(
      picker.data.levels.find(
        (level) => level.categoryId === categoryId && level.number === number,
      ).id,
    );
  }
  for (const [categoryId, columns] of [
    ["expert", 7],
    ["master", 8],
    ["grandmaster", 9],
  ]) {
    openLevel(categoryId, 9);
    assert.equal(
      play.style.getPropertyValue("--hanzi-board-width"),
      `${440 + (columns - 4) * 40}px`,
    );
    tick(3000);
    assert.equal(board.children.length, columns ** 2);
    click(findTile(true));
  }
  for (const [index, mode] of ["streak", "gradient", "shake"].entries()) {
    openLevel("grandmaster", 10 + index);
    assert.equal(play.style.getPropertyValue("--hanzi-panel-width"), "470px");
    const panels = play.querySelectorAll(".hanzi-search-panel");
    assert.deepEqual(
      panels.map((panel) => panel.hidden),
      [false, false, false],
    );
    const glyphs = new Set();
    const challengeId = levels.find(
      (level) => level.categoryId === "grandmaster" && level.mode === mode,
    ).id;
    const previousTargets = new Set();
    if (mode === "streak") {
      previousTargets.add(
        panels[0].querySelector(".hanzi-search-target").textContent,
      );
      tick(3000);
      tick(580);
      click(
        findTile(true, board, panels[0].querySelector(".hanzi-search-target")),
      );
      tick(1000);
      assert.equal(
        panels[1].querySelector(".hanzi-search-countdown").textContent,
        "2",
      );
      previousTargets.add(
        panels[1].querySelector(".hanzi-search-target").textContent,
      );
      restart.dispatchEvent({ type: "click" });
      assert.equal(liveClock.textContent, "0.000 sec");
      assert.equal(countdown.textContent, "3");
      assert.equal(
        panels[0].querySelector(".hanzi-search-panel-timing").hidden,
        true,
      );
      assert.equal(
        panels[1].querySelector(".hanzi-search-countdown").hidden,
        true,
      );
      assert.equal(savedTimes()[challengeId], undefined);
    }
    for (let stage = 0; stage < 3; stage++) {
      assert.deepEqual(
        panels.map((panel) => panel.dataset.status),
        panels.map((_, index) =>
          index < stage ? "done" : index === stage ? "current" : "waiting",
        ),
      );
      const active = panels[stage];
      const board = active.querySelector(".hanzi-search-board");
      const countdown = active.querySelector(".hanzi-search-countdown");
      const target = active.querySelector(".hanzi-search-target");
      const timing = active.querySelector(".hanzi-search-panel-timing");
      assert.equal(timing.hidden, true);
      for (const panel of panels.slice(stage + 1)) {
        assert.equal(
          panel.querySelector(".hanzi-search-board").children.length,
          0,
        );
        assert.equal(
          panel.querySelector(".hanzi-search-target").textContent,
          "",
        );
      }
      assert.equal(countdown.textContent, "3");
      assert.equal(board.hidden, true);
      assert.equal(result.hidden, true);
      assert.equal(savedTimes()[challengeId], undefined);
      glyphs.add(target.textContent);
      assert.ok(!previousTargets.has(target.textContent));
      tick(2999);
      assert.equal(board.hidden, true);
      tick(1);
      assert.equal(board.children.length, 81);
      assert.equal(board.dataset.mode, mode);
      const correct = findTile(true, board, target);
      assert.equal(Boolean(correct.firstElementChild), index > 0);
      if (index > 0) {
        const phases = board.children.map((cell) =>
          cell.firstElementChild.style.getPropertyValue("--hanzi-color-phase"),
        );
        assert.ok(
          phases.every(
            (phase) =>
              Number.parseFloat(phase) <= 0 && Number.parseFloat(phase) > -4.2,
          ),
        );
        assert.equal(new Set(phases).size, 81);
      }
      if (mode === "shake") {
        const axes = new Set(
          board.children.map((cell) => cell.firstElementChild.dataset.axis),
        );
        assert.deepEqual(axes, new Set(["x", "y"]));
      }
      tick(200 + stage * 10);
      click(correct);
      click(correct);
      if (stage < 2) {
        assert.equal(board.inert, true);
        assert.equal(correct.dataset.feedback, "correct");
        assert.equal(timing.hidden, false);
        assert.equal(
          timing.querySelector("strong").textContent,
          stage === 0 ? "0.200 sec" : "0.210 sec",
        );
      }
    }
    assert.equal(glyphs.size, 3);
    assert.equal(resultTime.textContent, "0.630 sec");
    verifyRating(5);
    assert.ok(
      Array.from({ length: 15 }, (_, index) =>
        app.i18n.t(remarkKey("awe", index)),
      ).includes(resultRemark.textContent),
    );
    assert.equal(result.querySelector("h3").textContent, "总用时");
    assert.equal(stageTimes.hidden, false);
    assert.deepEqual(
      stageTimes.querySelectorAll("dt").map((node) => node.textContent),
      ["第 1 / 3 题", "第 2 / 3 题", "第 3 / 3 题"],
    );
    assert.deepEqual(
      stageTimes.querySelectorAll("dd").map((node) => node.textContent),
      ["0.200 sec", "0.210 sec", "0.220 sec"],
    );
    assert.equal(resultMistakes.textContent, "0");
    assert.equal(savedTimes()[challengeId], 630);
    assert.equal(trophyNotice.hidden, mode !== "shake");
    if (mode === "shake")
      assert.equal(trophyNotice.textContent, justUnlocked("gold"));
  }
  assert.equal(next.disabled, false);
  assert.equal(next.hidden, false);
  for (const [index, [id, , columns]] of creativeQuestions.entries()) {
    openLevel("creative", index + 1);
    if (id === "creative-emoji") {
      assert.equal(countdown.hidden, true);
      tick(1500);
      assert.equal(liveClock.textContent, "0.000 sec");
      await new Promise((resolve) => setImmediate(resolve));
      assert.ok(target.querySelector("img")?.alt.includes(" + "));
    }
    assert.equal(countdown.textContent, "3");
    assert.equal(board.hidden, true);
    assert.equal(play.classList.contains("hanzi-search-trio"), false);
    assert.equal(play.classList.contains("hanzi-search-creative"), true);
    assert.equal(play.classList.contains("hanzi-search-dense"), columns === 20);
    assert.equal(
      play.classList.contains("hanzi-search-numbers"),
      id === "creative-number",
    );
    assert.equal(
      play.classList.contains("hanzi-search-letters"),
      id === "creative-letter",
    );
    assert.equal(
      play.classList.contains("hanzi-search-emoji"),
      id === "creative-emoji",
    );
    tick(3000);
    assert.equal(
      board.style.getPropertyValue("--hanzi-columns"),
      String(columns),
    );
    assert.equal(board.children.length, columns ** 2);
    assert.equal(
      board.children.filter((cell) => glyphValue(cell) === glyphValue(target))
        .length,
      1,
    );
    if (id === "creative-emoji") {
      assert.equal(board.querySelectorAll("img").length, 100);
      assert.equal(new Set(board.children.map(glyphValue)).size, 3);
    }
    const wrong = findTile(false);
    click(wrong);
    assert.equal(wrong.dataset.feedback, "wrong");
    tick(250 + index);
    click(findTile(true));
    assert.equal(result.hidden, false);
    assert.ok(resultRemark.textContent);
    verifyRating(5);
    assert.equal(stageTimes.hidden, true);
    assert.equal(resultMistakes.textContent, "1");
    assert.equal(savedTimes()[id], 250 + index);
    assert.equal(trophyNotice.hidden, id !== "creative-emoji");
    if (id === "creative-emoji")
      assert.equal(trophyNotice.textContent, justUnlocked("silver"));
    assert.equal(next.disabled, true);
    assert.deepEqual(
      resultButtons
        .filter((button) => !button.hidden)
        .map((button) => button.textContent),
      ["选关", "再来一次"],
    );
    assert.equal(document.activeElement, replay);
    next.dispatchEvent({ type: "click" });
    assert.equal(result.hidden, false);
  }
  app.services.emojiKitchen = {
    async sampleLookalikes() {
      throw Error("Artwork unavailable");
    },
  };
  replay.dispatchEvent({ type: "click" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(target.querySelector("img"), null);
  assert.ok(target.textContent);
  assert.equal(countdown.hidden, false);
  tick(3000);
  assert.equal(new Set(board.children.map(glyphValue)).size, 3);
  assert.equal(f.frames.size, 1);
  abort.abort();
  assert.equal(resultRating.innerHTML, "");
  session.dispose();
  assert.equal(f.frames.size, 0);
  assert.equal(f.timers.size, 0);
  assert.equal(f.root.children.length, 0);

  const reopenedAbort = new AbortController();
  const reopened = game.create({
    container: f.root,
    signal: reopenedAbort.signal,
  });
  const [newPlay, newResult] = f.root.firstElementChild.children;
  assert.equal(picker.page.hidden, false);
  picker.data.onCategoryChange("creative");
  for (const [index, [id]] of creativeQuestions.entries()) {
    const level = picker.data.levels.find((entry) => entry.id === id);
    assert.equal(level.completed, true);
    assert.equal(level.bestTime.text, `0.${250 + index} sec`);
  }
  picker.data.onCategoryChange("hard");
  assert.equal(
    picker.data.levels.find((level) => level.id === hardFirst.id).bestTime.text,
    "0.412 sec",
  );
  picker.data.onSelectLevel(hardFirst.id);
  tick(3000);
  tick(250);
  const newBoard = newPlay.querySelector(".hanzi-search-board");
  const newTarget = newPlay.querySelector(".hanzi-search-target").textContent;
  const newCorrect = newBoard.children.find(
    (cell) => cell.textContent === newTarget,
  );
  newCorrect.setAttribute("data-cell", newCorrect.dataset.cell);
  newBoard.dispatchEvent({ type: "click", target: newCorrect });
  assert.equal(newResult.querySelector(".hanzi-search-record").hidden, false);
  assert.equal(
    newResult.querySelector(".hanzi-search-stage-times").hidden,
    true,
  );
  assert.equal(savedTimes()[hardFirst.id], 250);
  pickerButton(newResult).dispatchEvent({ type: "click" });
  assert.equal(
    picker.data.levels.find((level) => level.id === hardFirst.id).bestTime.text,
    "0.250 sec",
  );
  const otherLevel = levels[0];
  archive.session().setItem(
    archive.keys[id],
    JSON.stringify({
      version: 1,
      bestTimes: {
        [hardFirst.id]: 500,
        [otherLevel.id]: 900,
        "easy-犬太": 800,
        "hard-已己巳": 700,
      },
    }),
  );
  assert.equal(savedTimes()[hardFirst.id], 250);
  assert.equal(savedTimes()[otherLevel.id], 900);
  assert.equal(savedTimes()["easy-犬太"], 800);
  assert.equal(savedTimes()["hard-已己巳"], 700);
  assert.equal(
    archive.progressSummary(id).value,
    Object.keys(savedTimes()).length - 2,
  );
  reopenedAbort.abort();
  reopened.dispose();
  console.log(
    `Hanzi Search verified in ${published ? "_site" : "source"}: board fitting, creative banks, artwork loading and fallback, countdown, replay, result remarks and star ratings, persisted records and trophies.`,
  );
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
