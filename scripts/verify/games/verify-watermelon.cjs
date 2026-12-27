"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const app = { services: {}, data: {}, ui: {} };
const env = vm.createContext({ WorkTimeApp: app });
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const load = (file) => vm.runInContext(read(file), env, { filename: file });
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const id = "game-watermelon",
  entry = app.games.get(id);
assert.equal(entry.lazy, true);
for (const file of entry.rules) load(file);
load(entry.source);
load("assets/js/services/game-archive.js");
assert.ok(read(entry.style).includes(".watermelon-board"));
assert.ok(read("index.html").includes('id="icon-game-watermelon"'));
const worker = { self: {} };
vm.runInNewContext(read("offline-shell.js"), worker);
const manifest = worker.self.WORKTIME_SHELL;
const files = manifest.apps.find((game) => game.id === id).files;
for (const asset of [...entry.rules, entry.source, entry.style]) {
  const url = files.find((file) => file.split("?")[0] === asset);
  assert.ok(url, asset);
  const bytes =
    url === asset
      ? read(asset).replace(/\r\n?/g, "\n")
      : fs.readFileSync(path.join(root, asset));
  const hash = require("node:crypto")
    .createHash("sha256")
    .update(bytes)
    .digest("hex");
  assert.equal(hash, manifest.resources[url].hash, asset);
}
const r = app.games.watermelonRules;
const advance = (s, n) => {
  for (let i = 0; i < n; i++) r.step(s);
};
function place(s, tier, x) {
  s.tier = tier;
  s.previewAt = s.tick - 30;
  r.aim(s, x);
  assert.ok(r.drop(s));
  return s.fruits.at(-1);
}
const rolls = [0.999, 0.21, 0.6, 0];
const first = r.create(() => rolls.shift());
assert.equal(r.drop(first), false);
const sequence = [];
for (let i = 0; i < 9; i++) {
  advance(first, i === 0 ? 30 : 60);
  sequence.push(first.tier);
  const expected = first.nextTier;
  r.aim(first, -10);
  assert.equal(first.aim, r.diameters[first.tier] / 2);
  assert.ok(r.drop(first));
  assert.equal(first.tier, expected);
  const queued = first.nextTier;
  assert.ok(!r.drop(first));
  assert.equal(first.nextTier, queued);
}
assert.deepEqual(sequence, [0, 0, 0, 1, 2, 2, 3, 4, 1]);
assert.equal(first.nextTier, 0);

// Normal drops against the floor, including a merge at each distinct radius.
for (let tier = 0; tier <= 10; tier++) {
  const s = r.create();
  const bottom = place(s, tier, -100);
  advance(s, 105);
  const at = r.pose(bottom);
  assert.ok(Math.abs(at.y - (r.floor - r.diameters[tier] / 2)) < 1);
  place(s, tier, at.x);
  for (let i = 0; i < 120 && !s.merges.length; i++) r.step(s);
  if (tier === 10) {
    assert.equal(s.score, 0);
    assert.equal(s.fruits.length, 2);
    continue;
  }
  assert.equal(s.score, tier + 1);
  assert.ok(Math.abs(s.merges[0].to.y - at.y) < 2);
  advance(s, 6);
  assert.equal(s.fruits.length, 1);
  assert.equal(s.fruits[0].tier, tier + 1);
  assert.ok(r.pose(s.fruits[0]).x >= r.diameters[tier + 1] / 2 - 0.5);
  if (tier === 9) {
    advance(s, 179);
    assert.equal(s.score, 10);
    assert.ok(!r.ready(s));
    r.step(s);
    assert.equal(s.score, 110);
    assert.ok(r.ready(s));
    assert.equal(s.phase, "play");
  }
}
function cluster(tiers) {
  const s = r.create();
  tiers.forEach((tier, i) => {
    const f = place(s, tier, 340 + (i - 1) * 45);
    f.body.setPosition(
      env.planck.Vec2(
        (340 + (i - 1) * 45) / 32,
        (r.floor - r.diameters[tier] / 2) / 32,
      ),
    );
    f.body.setLinearVelocity(env.planck.Vec2(0, 0));
  });
  advance(s, 150);
  return s;
}
const triple = cluster([0, 0, 0]);
assert.deepEqual(Array.from(triple.fruits, (f) => f.tier).sort(), [0, 1]);
assert.equal(triple.score, 1);
const chain = cluster([0, 0, 1]);
assert.equal(chain.score, 3);
assert.equal(chain.fruits[0].tier, 2);
// A grazing impact should roll off a bigger fruit and come to rest on the ground.
const roll = r.create();
place(roll, 8, 350);
advance(roll, 150);
const grape = place(roll, 0, 430);
advance(roll, 300);
assert.ok(r.pose(grape).x > 500 && Math.abs(r.pose(grape).angle) > 0.5);
assert.ok(Math.abs(r.pose(grape).y - r.floor + 26) < 1);
// End-to-end loss with normal input. Dropping at one x builds a vertical stack.
const loss = r.create();
let seenWarning = false;
for (let i = 0; i < 48 && loss.phase === "play"; i++) {
  place(loss, i % 2 ? 4 : 3, 360);
  for (let j = 0; j < 90 && loss.phase === "play"; j++) {
    r.step(loss);
    seenWarning ||= loss.warning;
  }
}
assert.ok(seenWarning);
assert.equal(loss.phase, "ending");
assert.ok(!r.drop(loss));
const finalScore = loss.score + loss.fruits.reduce((n, f) => n + f.tier + 1, 0);
advance(loss, 600);
assert.equal(loss.phase, "over");
assert.equal(loss.score, finalScore);
advance(loss, 200);
assert.equal(loss.score, finalScore);

// Run the catalog factory with a native raster canvas and a manually driven frame clock.
const { createCanvas } = require(
  require.resolve("@napi-rs/canvas", {
    paths: [require.resolve("pdfjs-dist/package.json")],
  }),
);
const elements = [];
const noop = () => {};
function element(tag) {
  const el = tag === "canvas" ? createCanvas(2, 2) : {};
  Object.assign(el, {
    tag,
    children: [],
    events: {},
    attrs: {},
    append(...children) {
      this.children.push(...children);
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    addEventListener(k, v) {
      this.events[k] = v;
    },
    focus: noop,
    setPointerCapture: noop,
    remove() {
      this.removed = true;
    },
    getBoundingClientRect: () => ({ left: 24, width: 360 }),
  });
  elements.push(el);
  return el;
}
let frame = null,
  time = 0,
  dialog = false,
  options;
env.window = Object.assign(element(), {
  requestAnimationFrame(fn) {
    assert.equal(frame, null);
    frame = fn;
    return 1;
  },
  cancelAnimationFrame() {
    frame = null;
  },
});
env.document = element();
let language = "zh-CN";
for (const lang of ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + lang + ".js");
  for (const key of ["games.watermelon.score", "games.watermelon.best"]) {
    const label = app.data.locales[lang][key];
    assert.ok(
      label && label !== key,
      lang + " has the score label before loading game messages",
    );
  }
  load("assets/js/locales/runtime/games/" + lang + ".js");
}
app.i18n = {
  t: (k, params = {}) =>
    app.data.locales[language][k]?.replace(
      /\{(\w+)\}/g,
      (_, key) => params[key] ?? "{" + key + "}",
    ),
};
app.ui.native = { createElement: element, setGroup: noop };
app.games.createPauseCover = () => noop;
app.games.createRestartPrompt = (opts) => {
  options = opts;
  return {
    isOpen: () => dialog,
    open() {
      dialog = true;
      opts.onOpen();
    },
  };
};
const saved = new Map();
let rejectWrite = false;
const timers = new Map();
let timerId = 0;
env.setTimeout = (fn) => {
  timers.set(++timerId, fn);
  return timerId;
};
env.clearTimeout = (id) => timers.delete(id);
const archive = app.services.gameArchive;
const owner = archive.create(() => ({
  getItem: (k) => saved.get(k) ?? null,
  setItem: (k, v) => {
    if (rejectWrite) throw Error("Storage is full");
    saved.set(k, String(v));
  },
  removeItem: (k) => saved.delete(k),
}));
app.services.gameArchive = { ...archive, ...owner };
const session = app.games
  .get(id)
  .create({ container: element(), signal: new AbortController().signal });
const find = (cls) => elements.find((e) => e.className === cls);
const board = find("watermelon-board"),
  canvas = board.children[0],
  score = find("watermelon-score");
const controls = find("watermelon-controls").children;
const nextFruit = find("watermelon-next");
assert.equal(nextFruit.tag, "canvas");
assert.equal(nextFruit.width, r.width / 4);
assert.equal(nextFruit.height, nextFruit.width);
const sprites = find("watermelon-sequence").children;
function checkNextFruit(tier, name) {
  assert.equal(nextFruit.attrs["aria-hidden"], "false");
  assert.equal(
    nextFruit.attrs["aria-label"],
    app.i18n.t("games.watermelon.next") + " · " + name,
  );
  const size = nextFruit.width;
  const expected = createCanvas(size, size);
  const diameter = r.diameters[tier] + 2;
  const offset = (size - diameter) / 2;
  expected
    .getContext("2d")
    .drawImage(sprites[tier], offset, offset, diameter, diameter);
  assert.deepEqual(
    nextFruit.toBuffer("image/png"),
    expected.toBuffer("image/png"),
  );
}
const clock = (n, fps = 60) => {
  for (let i = 0; i < n; i++) {
    time += 1000 / fps;
    if (frame) {
      const cb = frame;
      frame = null;
      cb(time);
    }
  }
};
const pointer = {
  pointerId: 3,
  pointerType: "mouse",
  isPrimary: true,
  button: 0,
  clientX: 204,
};
const touch = { ...pointer, pointerType: "touch" };
const pixel = (x, y) =>
  Array.from(canvas.getContext("2d").getImageData(x, y, 1, 1).data);
clock(90);
assert.equal(frame, null);
checkNextFruit(0, "葡萄");
canvas.events.pointerdown(touch);
canvas.events.pointercancel(touch);
canvas.events.pointerup(touch);
assert.equal(frame, null);
const offset = { ...pointer, clientX: 124 };
canvas.events.pointermove(offset);
const bg = pixel(100, 400);
assert.deepEqual(bg, [255, 253, 246, 255]);
assert.deepEqual(
  pixel(200, 89),
  bg,
  "retargeting starts at the displayed position",
);
function previewCenter() {
  const row = canvas.getContext("2d").getImageData(0, 89, r.width, 1).data;
  const columns = [];
  for (let x = 0; x < r.width; x++) if (row[x * 4] < 220) columns.push(x);
  return (columns[0] + columns.at(-1)) / 2;
}
clock(4);
assert.ok(
  previewCenter() > 200 && previewCenter() < 360,
  "fruit traverses intermediate positions",
);
clock(20);
assert.notDeepEqual(
  pixel(200, 89),
  bg,
  "hover moves the preview without a button",
);
assert.deepEqual(pixel(360, 89), bg, "old preview disappears");
const distantLine = pixel(12, Math.round(r.line));
assert.notDeepEqual(distantLine, bg, "warning line visible on an empty board");
assert.ok(pixel(200, 119)[0] < pixel(200, 239)[0], "the dashes fade downward");
assert.deepEqual(pixel(200, 126), bg, "a gap separates the first two dashes");
assert.deepEqual(pixel(200, 300), bg, "the guide ends near the preview");
assert.ok(
  pixel(50, 1200)
    .slice(0, 3)
    .every((channel) => channel > 185),
  "light tabletop",
);
const cards = find("watermelon-stats").children;
assert.deepEqual(
  cards.map((card) => card.children[0].textContent),
  ["分数", "最高分数"],
);
assert.ok(!board.children.includes(score));
canvas.events.pointerdown(offset);
assert.ok(frame, "mouse press drops immediately");
canvas.events.pointerup(pointer);
canvas.events.pointermove({ ...pointer, clientX: 300 });
clock(36);
assert.ok(
  previewCenter() > 360 && previewCenter() < 552,
  "new fruit slides from the centre toward the mouse",
);
clock(160);
assert.notDeepEqual(
  pixel(552, 89),
  bg,
  "mouse movement during cooldown positions the next fruit",
);
assert.equal(Number(score.textContent), 0);
canvas.events.pointermove(offset);
board.events.keydown({ code: "Space", target: board, preventDefault: noop });
clock(180);
assert.equal(Number(score.textContent), 1);
checkNextFruit(1, "樱桃");
assert.equal(owner.progressSummary(id).value, 1);
session.pause();
assert.equal(frame, null);
session.resume();
assert.ok(!find("watermelon-pause").hidden);
checkNextFruit(1, "樱桃");
controls[0].events.click();
assert.ok(find("watermelon-pause").hidden);
controls[1].events.click();
assert.ok(dialog);
assert.equal(frame, null);
dialog = false;
options.onCancel();
clock(30);
controls[1].events.click();
dialog = false;
options.onConfirm();
clock(45);
assert.equal(Number(score.textContent), 0);
checkNextFruit(0, "葡萄");
assert.equal(owner.progressSummary(id).value, 1);
language = "en";
env.document.events["worktime:languagechange"]();
assert.deepEqual(
  cards.map((card) => card.children[0].textContent),
  ["Score", "Best score"],
);
assert.ok(board.attrs["aria-label"].includes("Watermelon Merge"));
checkNextFruit(0, "Grape");
assert.equal(sprites.length, 11);
for (const sprite of sprites) {
  const pen = sprite.getContext("2d");
  assert.equal(pen.getImageData(0, 0, 1, 1).data[3], 0);
  assert.equal(
    pen.getImageData(sprite.width >> 1, sprite.height >> 1, 1, 1).data[3],
    255,
  );
}
assert.equal(
  new Set(sprites.map((s) => s.toBuffer("image/png").toString("base64"))).size,
  11,
);
// Replay the same off-centre drops through pointer input at three display rates.
// Once the pile sleeps, even its rasterized rotation/position must match.
const paintings = [];
for (const fps of [20, 60, 120]) {
  options.onConfirm();
  clock(fps, fps);
  for (const x of [35, 35, 52, 190, 250, 250]) {
    const event = { ...pointer, clientX: x };
    canvas.events.pointerdown(event);
    canvas.events.pointerup(event);
    clock(fps * 6, fps);
  }
  assert.ok(Number(score.textContent) > 0);
  assert.equal(frame, null);
  paintings.push(canvas.toBuffer("image/png"));
}
assert.deepEqual(paintings[0], paintings[1]);
assert.deepEqual(paintings[1], paintings[2]);
// A high pile strengthens the line. The guide fades out above the contacted fruit.
const high = r.create();
const perched = place(high, 6, 360);
perched.body.setPosition(env.planck.Vec2(360 / 32, (r.line + 145) / 32));
perched.touched = true;
high.previewAt = -30;
const createState = r.create;
for (const [tier, name] of [
  "Grape",
  "Cherry",
  "Orange",
  "Lemon",
  "Kiwi",
].entries()) {
  r.create = () => ({ ...createState(), nextTier: tier });
  options.onConfirm();
  checkNextFruit(tier, name);
}
r.create = () => high;
options.onConfirm();
r.create = createState;
assert.ok(pixel(12, Math.round(r.line))[1] < distantLine[1] - 50);
assert.deepEqual(pixel(360, 600), bg);
canvas.events.pointerdown(touch);
canvas.events.pointermove({ ...touch, clientX: 150 });
assert.equal(high.drops, 1);
canvas.events.pointerup({ ...touch, clientX: 150 });
clock(15);
assert.equal(high.drops, 2);
assert.equal(r.pose(high.fruits.at(-1)).x, 252);
// Every boundary uses real overflow tallying, including the final fruit point.
const copy = (value) => JSON.parse(JSON.stringify(value));
const tiers = ["bronze", "silver", "gold"];
const thresholds = [800, 1200, 1700];
const key = archive.keys[id];
assert.deepEqual(
  copy(owner.achievements(id).map(({ target }) => target)),
  thresholds,
);
for (const [index, target] of thresholds.entries()) {
  saved.set(key, String(target - 1));
  assert.deepEqual(
    copy(
      owner
        .achievements(id)
        .filter(({ unlocked }) => unlocked)
        .map(({ tier }) => tier),
    ),
    tiers.slice(0, index),
  );
  const tally = r.create();
  place(tally, 0, 360);
  tally.score = target - 1;
  tally.phase = "ending";
  tally.endAt = tally.tick - 108;
  r.create = () => tally;
  options.onConfirm();
  assert.equal(nextFruit.attrs["aria-hidden"], "true");
  r.create = createState;
  assert.equal(find("watermelon-achievement").textContent, "");
  clock(20);
  assert.equal(Number(score.textContent), target);
  assert.equal(Number(saved.get(key)), target);
  assert.deepEqual(
    copy(
      owner
        .achievements(id)
        .filter(({ unlocked }) => unlocked)
        .map(({ tier }) => tier),
    ),
    tiers.slice(0, index + 1),
  );
  assert.ok(
    find("watermelon-achievement").textContent.includes(
      app.i18n.t("games.achievements." + tiers[index]),
    ),
  );
  for (const fn of [...timers.values()]) fn();
  assert.equal(find("watermelon-achievement").textContent, "");
  options.onConfirm();
  assert.equal(
    Number(saved.get(key)),
    target,
    "Restart preserves the record and trophies",
  );
  assert.equal(archive.validate(owner.snapshot()).games[id], target);
}
assert.deepEqual(copy(owner.session().setItem(key, "800")), []);
assert.equal(
  Number(saved.get(key)),
  1700,
  "A stale writer cannot erase trophies",
);
// A failed gold write retries from the retained best, even after restarting.
saved.set(key, "1699");
const retry = r.create();
place(retry, 0, 360);
retry.score = 1700;
retry.phase = "ending";
retry.endAt = retry.tick - 108;
r.create = () => retry;
rejectWrite = true;
options.onConfirm();
r.create = createState;
clock(20);
assert.equal(saved.get(key), "1699");
assert.equal(find("watermelon-achievement").textContent, "");
rejectWrite = false;
options.onConfirm();
assert.equal(Number(saved.get(key)), 1701);
assert.ok(owner.achievements(id).every(({ unlocked }) => unlocked));
session.dispose();
assert.equal(frame, null);
assert.equal(timers.size, 0);
assert.ok(find("game-session game-watermelon").removed);
async function verifyTrophyBackup() {
  const backup = owner.snapshot();
  saved.clear();
  assert.ok(owner.achievements(id).every(({ unlocked }) => !unlocked));
  await owner.replace(backup, async () => ({ persisted: true }));
  assert.equal(Number(saved.get(key)), 1701);
  assert.ok(owner.achievements(id).every(({ unlocked }) => unlocked));
  assert.deepEqual(copy(owner.session().setItem(key, "1701")), []);
  for (const lang of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    const label = app.data.locales[lang]["games.watermelon.trophy"];
    assert.ok(
      label?.includes("{score}"),
      lang + " trophy requirement is translated",
    );
  }
  console.log(
    "Watermelon trophies verified: boundaries, tally, notices, restart, failed writes, legacy best, stale writers and backup round trips.",
  );
}
verifyTrophyBackup().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
console.log(
  "Watermelon verified: opening, all 11 fruits, wall and rolling contacts, chains, bonus, overflow tally, pointer/keyboard controls, pause, restart, archive and native rendering.",
);
