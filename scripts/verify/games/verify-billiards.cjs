"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const app = { games: {}, services: {}, ui: {}, data: {} };
const context = vm.createContext({ WorkTimeApp: app });
function load(file) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
    filename: file,
  });
}
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const entry = app.games.get("game-billiards");
assert(entry.lazy);
const languages = ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"];
for (const language of languages) {
  load("assets/js/locales/runtime/" + language + ".js");
  load("assets/js/locales/runtime/games/" + language + ".js");
  const messages = app.data.locales[language];
  for (const key of [
    "name",
    "description",
    "ruleseight",
    "rulesnine",
    "rulessnooker",
    "aimHint",
    "shoot",
    "doubles",
    "blackDecider",
    "challenge",
    "bank",
    "rulesbank",
    "bankWrongRail",
    "back",
    "settings",
    "finishCombo",
    "soundOff",
    "shotsLeft",
  ])
    assert(messages["games.billiards." + key], language + " / " + key);
}
context.self = {};
load("offline-shell.js");
const offline = context.self.WORKTIME_SHELL.apps.find((a) => a.id === entry.id);
const files = new Set(offline.files.map((url) => url.split("?")[0]));
for (const file of [entry.source, entry.style, ...entry.rules]) {
  assert(files.has(file), file + " available offline");
  assert(fs.statSync(path.join(root, file)).isFile());
}
assert(
  fs
    .readFileSync(path.join(root, "index.html"), "utf8")
    .includes('id="icon-game-billiards"'),
);
entry.rules.forEach(load);
load(entry.source);
load("assets/js/services/game-archive.js");
const P = app.games.billiardsPhysics,
  R = app.games.billiardsRules,
  A = app.games.billiardsAi;
const copy = (x) => JSON.parse(JSON.stringify(x));
function run(balls, angle, power, dt = 1 / 60, variant = "eight") {
  const P = app.games.billiardsPhysics.forVariant(variant);
  const sim = P.start(balls, angle, power);
  for (let i = 0; !sim.done && i * dt < 20; i++) P.advance(sim, dt);
  assert(sim.done, "balls settle");
  return sim;
}
function shot(s, first, ids = [], opts = {}) {
  const drops = ids.map((id) => ({
    id,
    pocket: opts.actual ?? 1,
    afterContact: first !== null,
  }));
  R.finish(
    s,
    {
      balls: s.balls.filter((b) => !ids.includes(b.id)),
      log: { first, drops, rails: opts.rails ?? [] },
    },
    { color: opts.color ?? 16, pocket: opts.called ?? 1 },
  );
  assert(R.restore(copy(s)), "result is a valid checkpoint");
}

// Identical fixed steps regardless of rendering cadence; thin cuts, cushion and near-miss.
const opening = R.create().balls;
function outcome(dt) {
  const q = run(opening, 0, 100, dt);
  return copy([q.balls, q.log]);
}
assert.deepEqual(outcome(1 / 24), outcome(1 / 144));
// Continuous contact generates one bank; a return after separation generates another.
const touching = P.start([{ id: 9, x: 150, y: P.radius }], 0, 0);
const atRail = touching.balls[0];
for (const y of [P.radius, P.radius, P.radius + 1, P.radius]) {
  Object.assign(atRail, { y, vy: -10 });
  P.advance(touching, P.step);
}
assert.deepEqual(copy(touching.log.banks.map((e) => [e.id, e.rail, e.tick])), [
  [9, 0, 1],
  [9, 0, 4],
]);
// A real rebound against the inside of a pocket facing remains a cushion sound only.
const face = P.profiles[1].faces[0],
  fx = (face.ax + face.bx) / 2,
  fy = (face.ay + face.by) / 2;
const inward = Math.sign((P.profiles[1].cx - fx) * -face.ty);
const nx = -face.ty * inward,
  ny = face.tx * inward;
const impacts = [];
const jawOnly = P.start(
  [{ id: 9, x: fx + nx * (P.radius + 0.1), y: fy + ny * (P.radius + 0.1) }],
  0,
  0,
  (k) => impacts.push(k),
);
Object.assign(jawOnly.balls[0], { vx: -100 * nx, vy: -100 * ny });
P.advance(jawOnly, P.step);
assert.deepEqual(impacts, ["rail"]);
assert.equal(jawOnly.log.banks.length, 0);
const thin = [
  { id: 0, x: 150, y: 200 },
  { id: 1, x: 320, y: 217 },
];
const thinAim = P.aim(thin, 0);
assert.equal(thinAim.id, 1);
assert(thinAim.objectPath.dx > 0 && thinAim.objectPath.dy > 0);
assert(Math.abs(thinAim.objectPath.dy - 17 / (2 * P.radius)) < 1e-7);
const cut = run(thin, 0, 100);
assert.equal(cut.log.first, 1);
assert(cut.balls.find((b) => b.id === 1)?.y !== 217);
const miss = P.aim([thin[0], { ...thin[1], y: 219 }], 0);
assert.equal(miss.id, null);
assert.equal(miss.objectPath, null);
const rebound = P.start([{ id: 0, x: 360, y: 12 }], -Math.PI / 2, 50);
P.advance(rebound, 0.02);
assert(rebound.balls[0].vy > 0);
assert.equal(
  run([{ id: 0, x: 400, y: 80 }], -Math.PI / 2, 35).log.drops[0].pocket,
  1,
);
assert.equal(
  run([{ id: 0, x: 426, y: 38 }], -Math.PI / 2, 15).log.drops.length,
  0,
);

// Check the measured distance between opposite cushion tips, not the drawn well diameter.
for (const [variant, length, short, diameter, corner, side] of [
  ["eight", 2540, 1270, 57.15, 114.3, 127],
  ["nine", 2540, 1270, 57.15, 114.3, 127],
  ["snooker", 3569, 1778, 52.5, 89, 105],
]) {
  const table = P.forVariant(variant),
    mm = length / table.width;
  const near = (a, b) => assert(Math.abs(a - b) < 1e-7);
  const renderer = app.games.billiardsTable;
  for (const width of [360, 1320]) {
    const height = (width * renderer.height) / renderer.width;
    const canvas = {
      getBoundingClientRect: () => ({ left: 18, top: 75, width, height }),
    };
    const point = renderer.point(
      canvas,
      { clientX: 18 + width * 0.75, clientY: 75 + height * 0.25 },
      variant,
    );
    near(point.x, table.width / 2 + renderer.width / 4);
    near(point.y, table.height / 2 - renderer.height / 4);
  }
  near(table.height * mm, short);
  near(2 * table.radius * mm, diameter);
  near(Math.hypot(table.rails[0][0], table.rails[4][1]) * mm, corner);
  near((table.rails[1][0] - table.rails[0][2]) * mm, side);
  for (const p of table.profiles) {
    const point = (across, depth) => ({
      id: 0,
      x: p.cx + p.ny * across + p.nx * depth,
      y: p.cy - p.nx * across + p.ny * depth,
    });
    const angle = Math.atan2(p.ny, p.nx),
      r = table.radius;
    const resting = point(0, -0.3 * r);
    assert(table.fits([], 0, resting.x, resting.y));
    const checkpoint = R.create(variant, "duel");
    Object.assign(checkpoint.balls[0], resting);
    checkpoint.hand = "";
    assert.deepEqual(copy(R.restore(copy(checkpoint)).balls[0]), resting);
    const stop = run([resting], angle, 0.15, 1 / 60, variant);
    assert.equal(stop.log.drops.length, 0, "weak shot stops before the lip");
    assert(stop.balls[0].vx === 0 && stop.balls[0].vy === 0);
    const start = point(0, -0.05 * r);
    assert.equal(
      table.traceBoundary(start.x, start.y, p.nx, p.ny).pocket,
      p.id,
    );
    near(table.aim([start], angle).length, 1.05 * r);
    const settle = run([start], angle, 1.3, 1 / 24, variant);
    assert.deepEqual(
      copy(settle.log),
      copy(run([start], angle, 1.3, 1 / 144, variant).log),
    );
    assert.deepEqual(copy(settle.log.drops), [
      { id: 0, pocket: p.id, afterContact: false },
    ]);
    const slope = point(0, 0.15 * r),
      events = [];
    assert(!table.fits([], 0, slope.x, slope.y));
    const creep = table.start([slope], angle, 0, (type, speed) =>
      events.push([type, speed]),
    );
    table.advance(creep, table.step);
    assert(!creep.done && creep.balls.length === 1 && !events.length);
    assert(creep.balls[0].vx * p.nx + creep.balls[0].vy * p.ny > 0);
    table.advance(creep, 1);
    assert(creep.done && events.length === 1 && events[0][0] === "pocket");
    const follow = run(
      [point(0, -2 * r), { ...slope, id: 1 }],
      angle,
      10,
      1 / 60,
      variant,
    );
    assert.equal(follow.log.first, 1, "ball on the slope can still be struck");
    assert.deepEqual(copy(follow.log.drops.filter((d) => d.id === 1)), [
      { id: 1, pocket: p.id, afterContact: true },
    ]);
    // A fast cut meets the actual facing and comes back out through the mouth.
    const sidePocket = p.id % 3 === 1;
    const cutDegrees =
      variant === "snooker" ? (sidePocket ? -30 : -20) : sidePocket ? -50 : -60;
    const grazing = point(-2 * r, -2 * r);
    let faceHit = false,
      returned = false;
    const cutSim = table.start(
      [grazing],
      angle + (cutDegrees * Math.PI) / 180,
      100,
      (kind, speed, b) => {
        if (kind !== "rail") return;
        faceHit ||= p.faces.some((w) => {
          const x = b.x - w.ax,
            y = b.y - w.ay,
            along = x * w.tx + y * w.ty;
          return (
            along > 0 &&
            along < w.length &&
            Math.abs(Math.abs(x * w.ty - y * w.tx) - r) < 1e-6
          );
        });
      },
    );
    for (
      let frame = 0;
      frame < 100 && cutSim.balls.length && !returned;
      frame++
    ) {
      table.advance(cutSim, table.step);
      const b = cutSim.balls[0];
      returned =
        faceHit && b && (b.x - p.cx) * p.nx + (b.y - p.cy) * p.ny < -0.25 * r;
    }
    assert(returned, variant + " facing rebound " + p.id);
  }
  const rolling = table.start(
    [{ id: 0, x: 180, y: 180 }],
    0,
    45,
    null,
    new Map(),
  );
  table.advance(rolling, 1 / 30);
  const b = rolling.balls[0],
    half = (b.x - 180) / (2 * table.radius);
  near(b.pose[0], Math.cos(half));
  near(b.pose[2], Math.sin(half));
  for (const [x, y] of table.pockets) {
    const dx = x - table.width / 2,
      dy = y - table.height / 2,
      d = Math.hypot(dx, dy);
    const sim = table.start(
      [{ id: 0, x: x - (70 * dx) / d, y: y - (70 * dy) / d }],
      Math.atan2(dy, dx),
      55,
    );
    table.advance(sim, 1);
    assert.equal(sim.log.drops.length, 1);
  }
}

// Eight-ball assignment, Scotch doubles and a called finish.
{
  const s = R.create("eight", "doubles");
  shot(s, 1, [1]);
  assert.deepEqual(copy(s.groups), [0, 0]);
  assert.equal(s.turn, 0);
  shot(s, 10, [10]);
  assert.deepEqual(copy(s.groups), [2, 1]);
  assert.equal(s.seats[0], 0);
  shot(s, 9, [], { rails: [0] });
  assert.equal(s.turn, 1);
  shot(s, 2, [2]);
  assert.equal(s.turn, 1);
  assert.equal(s.seats[1], 1);
  shot(s, 3, [], { rails: [0] });
  assert.equal(s.turn, 0);
  assert.equal(s.seats[0], 1);
  shot(s, 9, []);
  assert.equal(s.reason, "noRail");
  assert.equal(s.hand, "any");
  assert(!R.canPlace(s, 0, 0));
  assert(!R.canPlace(s, s.balls[1].x, s.balls[1].y));
  assert(R.canPlace(s, 90, 80));
}
for (const [called, winner] of [
  [1, 0],
  [3, 1],
]) {
  const s = R.create();
  s.opening = false;
  s.groups = [1, 2];
  s.balls = s.balls.filter((b) => b.id === 0 || b.id >= 8);
  shot(s, 8, [8], { called });
  assert.equal(s.winner, winner);
}
{
  const s = R.create();
  shot(s, 1, [8]);
  assert(s.balls.some((b) => b.id === 8));
  assert.equal(s.winner, null);
  shot(s, 2, [8]);
  assert.equal(s.winner, 0);
  assert.equal(s.reason, "illegalEight");
}
{
  const s = R.create("nine");
  shot(s, 1, [], { rails: [0, 1, 2, 3] });
  assert.equal(s.reason, "weakBreak");
  shot(s, 2, [9]);
  assert.equal(s.reason, "contact");
  assert(s.balls.some((b) => b.id === 9));
  shot(s, 1, [9]);
  assert.equal(s.winner, 0);
  const openingWin = R.create("nine");
  shot(openingWin, 1, [9]);
  assert.equal(openingWin.winner, 0);
}
{
  const s = R.create("snooker");
  assert(R.canPlace(s, 130, 200));
  assert(!R.canPlace(s, 172, 220));
  s.balls = s.balls.filter((b) => b.id <= 1 || b.id >= 16);
  shot(s, 1, [1]);
  assert.equal(s.stage, "color");
  shot(s, 21, [21], { color: 21 });
  assert.equal(s.scores[0], 8);
  assert.equal(s.stroke, 8);
  assert.equal(s.stage, "clear");
  assert.deepEqual(copy(R.targets(s)), [16]);
  shot(s, 16, [16, 21]);
  assert.equal(s.scores[1], 7);
  assert.equal(s.reason, "wrongPot");
  assert.deepEqual(copy(R.targets(s)), [16]);
  shot(s, 16, [0]);
  assert.equal(s.hand, "d");
  assert(R.canPlace(s, 130, 200));
  for (const id of [16, 17, 18, 19, 20]) shot(s, id, [id]);
  s.scores = [0, 7];
  s.turn = 0;
  shot(s, 21, [21]);
  assert(s.tiebreak);
  assert.equal(s.winner, null);
  assert.equal(s.hand, "d");
  shot(s, 21, [0]);
  assert.equal(s.winner, 0);
}
// Complete actual racks using identical inputs available to a local or computer player.
for (const variant of R.variants)
  for (const mode of R.modes) {
    const s = R.create(variant, mode);
    let strokes = 0;
    while (s.winner === null && strokes++ < 180) {
      const move = A.choose(s);
      if (move.place) {
        assert(R.canPlace(s, move.place.x, move.place.y));
        Object.assign(
          s.balls.find((b) => !b.id),
          move.place,
        );
      }
      const sim = run(s.balls, move.angle, move.power, 1 / 24, variant);
      R.finish(s, sim, move);
      const save = { version: 1, state: copy(s) };
      assert.deepEqual(
        copy(app.services.gameArchive.normalize(entry.id, save)),
        save,
      );
    }
    assert.notEqual(s.winner, null, variant + " / " + mode);
  }
const invalid = R.create();
invalid.balls[1].x = NaN;
assert.equal(R.restore(invalid), null);
const overlap = R.create();
Object.assign(overlap.balls[1], { x: 190, y: 200 });
assert.equal(R.restore(overlap), null);

const C = app.games.billiardsChallenges;
const answers = {
  "bank-1": [[-1.40829688, 65, 4]],
  "bank-2": [[1.43857356, 65, 1]],
  "bank-3": [[-3.03013054, 85, 2]],
  "bank-4": [[0.12950638, 85, 3]],
  "bank-5": [[-1.8095826, 85, 0]],
  "bank-6": [[-0.56572928, 85, 3]],
  "eight-1": [[-2.280223, 30, 0]],
  "eight-2": [[1.430885, 30, 5]],
  "eight-3": [
    [-0.927681, 30, 1],
    [2.348184, 38, 3],
  ],
  "eight-4": [
    [-1.492525, 30, 1],
    [0.026911, 72, 2],
  ],
  "eight-5": [
    [1.128621, 30, 4],
    [-0.514985, 38, 2],
    [-3.079388, 49, 0],
  ],
  "eight-6": [
    [2.181209, 30, 4],
    [-0.056465, 49, 5],
    [2.706347, 49, 3],
    [-0.31101, 60, 2],
  ],
  "nine-1": [[0.915576, 30, 5]],
  "nine-2": [[-1.195471, 30, 2]],
  "nine-3": [[-0.534642, 30, 2]],
  "nine-4": [
    [-0.372961, 30, 1],
    [-0.291892, 30, 2],
    [1.383886, 30, 5],
  ],
  "nine-5": [
    [-2.13317, 30, 1],
    [1.768643, 30, 4],
    [0.05619, 38, 5],
    [2.996325, 49, 3],
  ],
  "nine-6": [
    [0.564822, 30, 4],
    [0.183979, 30, 5],
    [-2.704288, 49, 0],
    [0.046094, 60, 2],
    [3.085179, 49, 3],
  ],
  "snooker-1": [[-2.557504, 30, 0]],
  "snooker-2": [[-2.144565, 30, 0]],
  "snooker-3": [
    [1.048938, 30, 4],
    [-0.023526, 38, 5],
  ],
  "snooker-4": [
    [1.455149, 30, 4],
    [-0.001786, 38, 5],
    [-1.677556, 30, 2],
  ],
  "snooker-5": [
    [1.581899, 30, 4],
    [3.000669, 38, 3],
    [0.025199, 49, 5],
    [-1.464974, 30, 2],
  ],
  "snooker-6": [
    [1.314167, 30, 4],
    [-1.92505, 30, 1],
    [-0.139106, 38, 2],
    [2.889879, 60, 3],
    [0.260573, 49, 5],
  ],
};
assert.equal(C.levels.length, 24);
for (const level of C.levels) {
  const attempt = C.start(level);
  assert(R.restore(copy(attempt.state)));
  for (const [angle, power, pocket] of answers[level.id]) {
    assert.equal(C.outcome(attempt), "");
    const sim = run(attempt.state.balls, angle, power, 1 / 60, level.variant);
    if (level.route) {
      for (const dt of [1 / 24, 1 / 144])
        assert.deepEqual(
          copy(run(attempt.state.balls, angle, power, dt, level.variant).log),
          copy(sim.log),
        );
      assert.deepEqual(
        copy(sim.log.banks.filter((e) => e.id === 9).map((e) => e.rail)),
        copy(level.route),
      );
    }
    C.finish(attempt, sim, { pocket: level.pocket ?? pocket, color: 21 });
    const data = {
      version: 1,
      state: null,
      challenges: { active: true, best: {}, attempt },
    };
    assert.deepEqual(
      copy(app.services.gameArchive.normalize(entry.id, copy(data))),
      copy(data),
    );
  }
  assert.equal(C.outcome(attempt), "solved", level.id);
  assert(attempt.used <= level.limit);
}
const fail = C.start(C.levels[0]);
const doubleBank = C.levels.find((l) => l.id === "bank-5");
for (const [rails, pocket, scratch, why] of [
  [[], 0, false, "bankMissing"],
  [[0], 0, false, "bankMissing"],
  [[2, 0], 0, false, "bankWrongRail"],
  [[0, 2, 0], 0, false, "bankExtra"],
  [[0, 2], 1, false, "bankWrongPocket"],
  [[0, 2], -1, false, "bankMiss"],
  [[0, 2], 0, true, "scratch"],
]) {
  const a = C.start(doubleBank);
  const drops = pocket < 0 ? [] : [{ id: 9, pocket, afterContact: true }];
  if (scratch) drops.push({ id: 0, pocket: 5, afterContact: true });
  const log = {
    first: 9,
    rails: [0, 9],
    banks: [{ id: 0, rail: 0 }, ...rails.map((rail) => ({ id: 9, rail }))],
    drops,
  };
  C.finish(
    a,
    {
      log,
      balls: a.state.balls.filter((b) => !drops.some((d) => d.id === b.id)),
    },
    { pocket: 0 },
  );
  assert.equal(C.outcome(a), why);
  assert.equal(
    C.outcome(C.restore({ active: true, best: {}, attempt: copy(a) }).attempt),
    why,
  );
}
fail.state.turn = 1;
assert.equal(C.outcome(fail), "lostTurn");
fail.state.turn = 0;
fail.used = 1;
assert.equal(C.outcome(fail), "outOfShots");
fail.state.reason = "scratch";
assert.equal(C.outcome(fail), "scratch");

// Exercise the real session entry with a manual clock and lightweight control elements.
class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tag = tag;
    this.style = {};
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.classList = {
      toggle() {},
      add: (name) => {
        this.className += " " + name;
      },
    };
  }
  get options() {
    return this.children;
  }
  append(el) {
    this.children.push(el);
  }
  replaceChildren(...children) {
    this.children = children;
  }
  get firstChild() {
    return this.children[0];
  }
  querySelector(selector) {
    return this.children.find((el) => el.className === selector.slice(1));
  }
  setAttribute(key, value) {
    this.attributes[key] = value;
  }
  removeAttribute(key) {
    delete this.attributes[key];
  }
  setPointerCapture(id) {
    this.capture = id;
  }
  hasPointerCapture(id) {
    return this.capture === id;
  }
  releasePointerCapture() {
    this.capture = null;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 872, height: 472 };
  }
  getContext() {
    return painter;
  }
  focus() {}
  remove() {}
}
const frames = new Map(),
  timers = new Map(),
  storage = new Map();
let next = 0,
  now = 0,
  writes = 0;
function schedule(map, cb) {
  map.set(++next, cb);
  return next;
}
function fireNext(map) {
  const [id, fn] = map.entries().next().value;
  map.delete(id);
  fn((now += 1000 / 30));
}
context.performance = { now: () => now };
context.window = Object.assign(new EventTarget(), {
  requestAnimationFrame: (cb) => schedule(frames, cb),
  cancelAnimationFrame: (id) => frames.delete(id),
});
context.document = new Element("document");
context.document.createElement = (tag) => new Element(tag);
context.document.createTextNode = (text) =>
  Object.assign(new Element("#text"), { nodeValue: text });
context.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
context.setTimeout = (cb) => schedule(timers, cb);
context.clearTimeout = (id) => timers.delete(id);
app.ui.native = {
  createElement: (tag) => new Element(tag),
  setGroup() {},
  createBadge: () => new Element("span"),
};
app.ui.animationCompat = { animate: () => ({ cancel() {} }) };
load("assets/js/games/ui.js");
app.games.createIcon = () => new Element("svg");
app.games.createLevelPicker = (options) =>
  require("../../lib/level-picker-view-double.cjs").pickerDouble(
    options,
    (tag) => new Element(tag),
    (text) => Object.assign(new Element("#text"), { nodeValue: text }),
  );

app.i18n = {
  t: (key, args = {}) => {
    const label = app.data.locales.en[key];
    assert.equal(typeof label, "string", key);
    return label.replace(/\{(\w+)\}/g, (_, name) => String(args[name]));
  },
};
let toggleHelp;
app.games.createHelp = ({ onChange }) => {
  toggleHelp = onChange;
  return { refresh() {} };
};
app.games.createPauseCover = () => () => {};
app.games.createRestartPrompt = () => ({ open() {} });
const painter = new Proxy(
  {},
  {
    get(_, key) {
      if (key === "createLinearGradient" || key === "createRadialGradient")
        return () => ({ addColorStop() {} });
      return (...args) =>
        args
          .filter((arg) => typeof arg === "number")
          .forEach((n) => assert(Number.isFinite(n)));
    },
  },
);
function renderGuides(variant, balls, aim = true) {
  const table = app.games.billiardsTable;
  const canvas = new Element("canvas");
  Object.assign(canvas, { width: table.width, height: table.height });
  const guides = [];
  let dashed, from, to;
  const drawing = {
    setLineDash(pattern) {
      dashed = pattern.length > 0;
    },
    moveTo(...point) {
      from = point;
    },
    lineTo(...point) {
      to = point;
    },
    stroke() {
      if (dashed && this.lineWidth === 2) guides.push([from, to]);
    },
  };
  const ctx = new Proxy(drawing, {
    get: (target, key) => target[key] ?? painter[key],
  });
  canvas.getContext = () => ctx;
  table.draw(canvas, { variant, balls }, null, { aim, angle: 0, power: 0 });
  return guides;
}
for (const variant of ["eight", "nine", "snooker", "bank"]) {
  const { radius: r, width } = P.forVariant(variant);
  const cue = { id: 0, x: 150, y: 200 };
  const target = { id: 1, x: 460, y: 200 };
  const blocker = { id: 2, x: 500, y: 200 };
  const edge = { ...target, x: width - 40 };
  const [cueGuide, objectGuide] = renderGuides(variant, [cue, target]);
  assert.deepEqual(cueGuide, [
    [150, 200],
    [460 - 2 * r, 200],
  ]);
  assert.deepEqual(objectGuide, [
    [460 + r, 200],
    [460 + r + 56, 200],
  ]);
  assert.deepEqual(renderGuides(variant, [cue]), [
    [
      [150, 200],
      [width - r, 200],
    ],
  ]);
  assert.deepEqual(renderGuides(variant, [cue, target, blocker]), [
    cueGuide,
    [
      [460 + r, 200],
      [500 - 2 * r, 200],
    ],
  ]);
  assert.deepEqual(renderGuides(variant, [cue, edge])[1], [
    [edge.x + r, 200],
    [width - r, 200],
  ]);
  assert.deepEqual(renderGuides(variant, [cue, target], false), []);
}
const archive = app.services.gameArchive;
app.services.gameArchive = {
  ...archive,
  session: () => ({
    getItem: (key) => storage.get(key) ?? null,
    setItem(key, value) {
      storage.set(key, value);
      writes++;
    },
  }),
};
function mount() {
  const container = new Element("div"),
    abort = new AbortController();
  const session = app.games
    .get(entry.id)
    .create({ container, signal: abort.signal });
  const all = (el) => [el, ...el.children.flatMap(all)];
  assert.deepEqual(
    container.children[0].children.slice(0, 2).map((n) => n.className),
    ["billiards-stage", "billiards-panel"],
  );
  return {
    ...session,
    find: (predicate) => all(container).find(predicate),
    close() {
      abort.abort();
      session.dispose();
    },
  };
}
const savedKey = archive.keys[entry.id],
  fixture = R.create("nine", "cpu");
fixture.turn = 1;
storage.set(savedKey, JSON.stringify({ version: 1, state: fixture }));
const first = mount();
assert.equal(timers.size, 1);
first.pause();
assert.equal(timers.size, 0);
first.resume();
first.resume();
assert.equal(timers.size, 1);
fireNext(timers);
assert.equal(writes, 1);
assert.equal(frames.size, 1);
fireNext(frames);
fireNext(frames);
first.pause();
assert.equal(frames.size, 0);
first.resume();
first.resume();
assert.equal(frames.size, 1);
first.close();
assert.equal(frames.size, 0);
assert.equal(timers.size, 0);
assert.deepEqual(JSON.parse(storage.get(savedKey)).state, copy(fixture));
const second = mount();
assert.equal(timers.size, 1);
fireNext(timers);
while (frames.size) fireNext(frames);
assert.equal(writes, 3);
assert.equal(JSON.parse(storage.get(savedKey)).state.opening, false);
second.close();
assert.equal(timers.size, 0);
storage.clear();
let local = mount();
function event(el, type, props = {}) {
  el.dispatchEvent(Object.assign(new Event(type), props));
}
function namedCard(key, args) {
  const name = app.i18n.t("games.billiards." + key, args);
  return local.find(
    (n) =>
      n.tag === "button" &&
      !n.hidden &&
      (n.firstChild?.nodeValue === name ||
        n.firstChild?.nodeValue?.startsWith(name + " · ")),
  );
}
const settings = local.find((n) => n.id === "billiards-level-page");
const stage = local.find((n) => n.className === "billiards-stage");
const panel = local.find((n) => n.className === "billiards-panel");
assert.deepEqual(
  panel.children.map((n) => n.className),
  ["billiards-match", "game-button billiards-back", "billiards-actions"],
);
const ruleTitle = local.find((n) => n.className === "billiards-rule-title");
assert.equal(ruleTitle.textContent, app.i18n.t("games.billiards.eight"));
assert(settings.hidden && !stage.hidden);
click("games.billiards.back");
assert(!settings.hidden && stage.hidden);
const categories = local.find(
  (n) => n.className === "game-level-picker-categories",
);
const grid = local.find((n) => n.className === "game-level-picker-grid");
assert.equal(categories.children.length, 4);
for (const variant of ["bank", "eight", "nine", "snooker"]) {
  click("games.billiards." + variant);
  assert.equal(
    categories.children.filter((b) => b.attributes["aria-pressed"] === "true")
      .length,
    1,
  );
  const visible = grid.children.filter((b) => !b.hidden);
  assert.equal(visible.length, 6);
  assert(visible.every((b) => b.children.some((c) => c.tag === "canvas")));
}
event(namedCard("doubles"), "click");
assert.equal(ruleTitle.textContent, app.i18n.t("games.billiards.snooker"));
let canvas = local.find((n) => n.tag === "canvas");
assert(settings.hidden && !stage.hidden);
assert(!local.find((el) => el.tag === "progress"));
const realDraw = app.games.billiardsTable.draw;
let view, movingCue;
app.games.billiardsTable.draw = (canvas, state, sim, props) => {
  view = props;
  movingCue = sim?.balls.find((b) => !b.id)?.x;
  realDraw(canvas, state, sim, props);
};
function pointer(type, x, y, props = {}) {
  event(canvas, type, {
    button: 0,
    isPrimary: true,
    pointerId: 1,
    pointerType: "mouse",
    clientX: x,
    clientY: y,
    ...props,
  });
}
pointer("pointermove", 36 + 124, 236);
assert(view.placement.valid);
assert.equal(view.placement.x, 124);
pointer("pointermove", 436, 236);
assert.equal(view.placement.valid, false);
pointer("pointerdown", 436, 236);
assert(!view.aim && !view.charging);
event(canvas, "pointerleave");
assert.equal(view.placement, null);
event(canvas, "keydown", { key: "ArrowLeft" });
event(canvas, "keydown", { key: " " });
assert(view.aim);
const before = writes;
pointer("pointermove", 400, 160);
const hovered = view.angle;
pointer("pointerdown", 400, 160);
pointer("pointermove", 285, 350);
assert.equal(view.angle, hovered, "aim locks on press");
const began = now;
for (const [elapsed, power] of [
  [200, 20],
  [1000, 100],
  [1700, 30],
  [2000, 0],
  [2300, 30],
]) {
  const [id, fn] = frames.entries().next().value;
  frames.delete(id);
  now = began + elapsed;
  fn(now);
  assert(view.charging && Math.abs(view.power - power) < 1e-7);
}
pointer("pointerup", -2, 180);
assert.equal(writes, before);
pointer("pointerdown", 400, 160);
pointer("pointerup", 400, 160);
assert.equal(writes, before, "zero charge");
for (const interrupt of [
  "pointercancel",
  "blur",
  "pause",
  "help",
  "visibilitychange",
]) {
  pointer("pointerdown", 400, 160);
  now += 300;
  if (interrupt === "pause") {
    local.pause();
    local.resume();
  } else if (interrupt === "help") {
    toggleHelp(true);
    toggleHelp(false);
  } else if (interrupt === "visibilitychange") {
    context.document.hidden = true;
    event(context.document, interrupt);
    context.document.hidden = false;
    event(context.document, interrupt);
  } else if (interrupt === "blur") event(context.window, "blur");
  else pointer(interrupt, 400, 160);
  pointer("pointerup", 400, 160);
  assert.equal(writes, before, interrupt);
}
event(canvas, "keydown", { key: " " });
now += 490;
event(canvas, "keydown", { key: " ", repeat: true });
event(canvas, "keyup", { key: " " });
assert.equal(writes, before + 1);
assert.equal(frames.size, 1);
const placed = JSON.parse(storage.get(savedKey)).state;
assert.equal(placed.balls[0].x, 124);
assert.equal(placed.mode, "doubles");
for (let i = 0; i < 8 && !view.cueFade; i++) fireNext(frames);
assert(view.cueFade && view.cueFade.age > 0);
const contactX = view.cueFade.x,
  fadeAge = view.cueFade.age;
assert.equal(contactX, placed.balls[0].x);
assert.notEqual(movingCue, contactX);
click("games.billiards.back");
assert.equal(frames.size, 0);
click("games.billiards.eight");
event(
  local.find((n) => n.className?.includes("game-level-picker-back")),
  "click",
);
fireNext(frames);
fireNext(frames);
assert.equal(view.cueFade.x, contactX);
assert(view.cueFade.age > fadeAge);
for (let i = 0; i < 10 && view.cueFade; i++) fireNext(frames);
assert.equal(view.cueFade, null);
while (frames.size) fireNext(frames);
const normal = JSON.parse(storage.get(savedKey)).state;
assert.equal(normal.seats[0], 1);

function click(label) {
  event(
    local.find(
      (n) => n.tag === "button" && n.textContent === app.i18n.t(label),
    ),
    "click",
  );
}
click("games.billiards.back");
click("games.billiards.nine");
event(namedCard("levelN", { n: 3 }), "click");
assert.equal(ruleTitle.textContent, app.i18n.t("games.billiards.nine"));
let data = JSON.parse(storage.get(savedKey));
assert.deepEqual(data.state, normal);
assert.equal(data.challenges.attempt.id, "nine-3");
const [angle, power] = answers["nine-3"][0],
  cue = data.challenges.attempt.state.balls[0];
const x = 36 + cue.x + 90 * Math.cos(angle),
  y = 36 + cue.y + 90 * Math.sin(angle);
// Replay the same release under two render cadences; re-open during the first shot.
for (const fps of [24, 144]) {
  pointer("pointerdown", x, y, { pointerType: "touch" });
  pointer("pointermove", -10, 120);
  const startTime = now;
  for (let frame = 1; (frame * 1000) / fps < power * 10; frame++) {
    const [id, tick] = frames.entries().next().value;
    frames.delete(id);
    now = startTime + (frame * 1000) / fps;
    tick(now);
  }
  now = startTime + power * 10;
  pointer("pointerup", x, y);
  pointer("pointerup", x, y);
  assert(Math.abs(view.power - power) < 1e-6);
  if (fps === 24) {
    for (let frame = 0; frame < 6; frame++) fireNext(frames);
    local.close();
    local = mount();
    canvas = local.find((n) => n.tag === "canvas");
    assert.deepEqual(JSON.parse(storage.get(savedKey)), data);
  }
}
while (frames.size) fireNext(frames);
data = JSON.parse(storage.get(savedKey));
assert.equal(data.challenges.best["nine-3"], 1);
assert.equal(data.challenges.attempt.used, 1);
click("games.billiards.nextLevel");
assert.equal(JSON.parse(storage.get(savedKey)).challenges.attempt.id, "nine-4");
pointer("pointerdown", 340, 30);
now += 400;
pointer("pointerup", 340, 30);
while (frames.size) fireNext(frames);
click("games.billiards.retryLevel");
const retry = JSON.parse(storage.get(savedKey));
assert.deepEqual(
  retry.challenges.attempt,
  copy(C.start(C.levels.find((l) => l.id === "nine-4"))),
);
assert.deepEqual(retry.state, normal);
assert.equal(retry.challenges.best["nine-3"], 1);
click("games.billiards.back");
assert.equal(namedCard("levelN", { n: 3 }).dataset.levelStatus, "complete");
assert.equal(namedCard("levelN", { n: 4 }).dataset.levelStatus, "draft");
click("games.billiards.snooker");
assert(
  namedCard("doubles").textContent.includes(
    app.i18n.t("games.billiards.resumeMatch"),
  ),
);
event(namedCard("doubles"), "click");
assert.deepEqual(JSON.parse(storage.get(savedKey)).state, normal);
local.close();
// Only an eligible human can see or change the six called pockets.
for (const mode of ["duel", "cpu"]) {
  const fixture = R.create("eight", mode);
  fixture.opening = false;
  fixture.groups = [1, 2];
  fixture.turn = Number(mode === "cpu");
  fixture.balls = [
    { id: 0, x: 400, y: 140 },
    { id: 8, x: 400, y: 70 },
  ];
  storage.set(savedKey, JSON.stringify({ version: 1, state: fixture }));
  local = mount();
  canvas = local.find((n) => n.tag === "canvas");
  const select = local.find(
    (n) => n.tag === "select" && n.options[0]?.value === "0",
  );
  if (mode === "cpu") {
    assert.equal(view.pocketHint, null, "computer has yet to call a pocket");
    assert(select.disabled);
    fireNext(timers);
  } else {
    assert.equal(view.pocketHint, "choose");
    assert(!select.disabled);
    select.value = "4";
    event(select, "change");
    assert.equal(view.pocket, 4);
    const [px, py] = P.pockets[1];
    pointer("pointerdown", 36 + px, 36 + py);
    assert.equal(view.pocket, 1);
    pointer("pointerdown", 436, 60);
    assert.equal(view.pocketHint, "target");
    pointer("pointerup", -10, 60);
    assert.equal(view.pocketHint, "choose", "cancelling restores choice");
    pointer("pointerdown", 436, 60);
    now += 700;
    pointer("pointerup", 436, 60);
  }
  assert(select.disabled);
  assert.equal(view.pocket, 1);
  assert.equal(view.pocketHint, "target");
  while (frames.size) fireNext(frames);
  assert.equal(JSON.parse(storage.get(savedKey)).state.winner, fixture.turn);
  assert.equal(view.pocketHint, null);
  local.close();
}
const fixed = C.start(C.levels.find((l) => l.id === "eight-2"));
// Only the eight remains; this challenge specifies its own pocket.
fixed.state.balls = fixed.state.balls.filter((b) => b.id === 0 || b.id === 8);
storage.set(
  savedKey,
  JSON.stringify({
    version: 1,
    state: null,
    challenges: { active: true, best: {}, attempt: fixed },
  }),
);
local = mount();
assert.equal(view.pocketHint, "target");
assert.equal(view.pocket, 5);
local.close();
// Entry speed drives table shake. Both shots use the same layout and rules.
for (const [power, shouldShake] of [
  [30, false],
  [95, true],
]) {
  const fixture = R.create("nine", "duel");
  fixture.opening = false;
  fixture.balls = [
    { id: 0, x: 400, y: 140 },
    { id: 9, x: 400, y: 70 },
  ];
  storage.set(savedKey, JSON.stringify({ version: 1, state: fixture }));
  local = mount();
  canvas = local.find((n) => n.tag === "canvas");
  assert.equal(view.pocketHint, null, "nine-ball never calls a pocket");
  pointer("pointerdown", 436, 60);
  now += power * 10;
  pointer("pointerup", 436, 60);
  let pot = false,
    shaken = false;
  while (frames.size) {
    fireNext(frames);
    pot ||= view.drops.some((d) => d.id === 9);
    shaken ||= !!canvas.style.transform;
  }
  assert(pot);
  assert.equal(shaken, shouldShake);
  assert.equal(canvas.style.transform, "");
  assert.equal(JSON.parse(storage.get(savedKey)).state.winner, 0);
  local.close();
}
storage.clear();
local = mount();
canvas = local.find((n) => n.tag === "canvas");
click("games.billiards.back");
click("games.billiards.bank");
assert(!namedCard("duel"), "bank challenges have no normal match action");
event(namedCard("levelN", { n: 1 }), "click");
const bankLevels = C.levels.filter((l) => l.route);
function playBank(l, angle, power) {
  const [, cx, cy] = l.layout[0];
  const x = 36 + cx + 90 * Math.cos(angle),
    y = 36 + cy + 90 * Math.sin(angle);
  pointer("pointerdown", x, y);
  now += power * 10;
  pointer("pointerup", x, y);
  while (frames.size) fireNext(frames);
  return JSON.parse(storage.get(savedKey)).challenges;
}
assert.equal(
  C.outcome(playBank(bankLevels[0], Math.PI, 15).attempt),
  "contact",
);
local.close();
local = mount();
canvas = local.find((n) => n.tag === "canvas");
click("games.billiards.retryLevel");
for (const l of bankLevels) {
  assert.deepEqual(copy(view.route), copy(l.route));
  assert.equal(view.pocketHint, "target");
  assert.equal(view.pocket, l.pocket);
  const [[angle, power]] = answers[l.id];
  const record = playBank(l, angle, power);
  assert.equal(C.outcome(record.attempt), "solved", l.id);
  assert.equal(record.best[l.id], 1);
  if (C.nextLevel(l)) click("games.billiards.nextLevel");
}
assert(
  local.find((n) => n.textContent === app.i18n.t("games.billiards.nextLevel"))
    .hidden,
);
click("games.billiards.back");
for (let n = 1; n <= 6; n++)
  assert.equal(namedCard("levelN", { n }).dataset.levelStatus, "complete");
local.close();
console.log(
  "Billiards verified: physics, nine matches, 18 endgames, six ordered bank challenges, controls, retry, records and match recovery.",
);
