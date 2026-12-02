"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(process.argv[2] || ".");
const app = { games: {}, data: {}, services: {} };
const context = vm.createContext({ WorkTimeApp: app });
function load(asset) {
  vm.runInContext(fs.readFileSync(path.join(root, asset), "utf8"), context, {
    filename: asset,
  });
}
load("assets/js/games/registry.js");
load("assets/js/games/catalog.js");
const entry = app.games.get("game-bubble-shooter");
assert.ok(entry?.lazy);
entry.rules.forEach(load);
load(entry.source);
assert.equal(typeof app.games.get(entry.id).create, "function");
assert.ok(
  fs
    .readFileSync(path.join(root, entry.style), "utf8")
    .includes(".bubble-stage"),
);
const rules = app.games.bubbleShooterRules;
let seed = 137;
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const cell = (row, col, color = 0) => ({ row, col, color });
const state = (cells) => ({
  ...rules.create(1, 0, random),
  cells,
  current: 0,
  next: 1,
});
const plain = (value) => JSON.parse(JSON.stringify(value));
const empty = state([]);
assert.equal(rules.trace(empty, 0).points.length, 2);
for (const direction of [-1, 1]) {
  const route = rules.trace(empty, direction * rules.maxAngle);
  assert.ok(route.points.length > 3);
  assert.equal(
    route.points[1].x,
    direction < 0 ? rules.radius : rules.width - rules.radius,
  );
  for (let i = 1; i < route.points.length - 1; i++) {
    const [a, b, c] = route.points.slice(i - 1, i + 2);
    assert.ok(
      Math.abs((b.x - a.x) / (b.y - a.y) + (c.x - b.x) / (c.y - b.y)) < 1e-8,
    );
  }
  assert.equal(route.slot.row, 0);
}
const finalPair = state([cell(0, 4), cell(0, 5)]);
const route = rules.trace(finalPair, 0);
assert.deepEqual(plain(route.slot), cell(1, 4));
rules.settle(finalPair, route.slot, random);
assert.equal(finalPair.status, "won");
assert.equal(finalPair.score, 30);
const levelTwo = rules.create(2, finalPair.score, random);
assert.equal(levelTwo.level, 2);
assert.equal(levelTwo.score, 30);
assert.equal(levelTwo.nextPrism, true);
assert.equal(finalPair.nextPrism, false);
assert.equal(rules.swap(finalPair), false);
const chamber = state([cell(0, 0), cell(0, 9, 1)]);
Object.assign(chamber, { level: 2, nextPrism: true });
const remaining = chamber.remaining;
assert.ok(rules.swap(chamber));
assert.deepEqual(
  [chamber.current, chamber.currentPrism, chamber.next, chamber.nextPrism],
  [1, true, 0, false],
);
for (let i = 0; i < 20; i++) {
  assert.ok(rules.swap(chamber));
  const original = i % 2 === 0;
  assert.deepEqual(
    [chamber.current, chamber.currentPrism, chamber.next, chamber.nextPrism],
    original ? [0, false, 1, true] : [1, true, 0, false],
  );
}
assert.equal(chamber.remaining, remaining);
rules.settle(chamber, rules.trace(chamber, 0).slot, () => 0);
assert.equal(chamber.currentPrism, false);
assert.equal(chamber.nextPrism, true);
assert.ok(rules.swap(chamber));
assert.ok(chamber.currentPrism);
rules.settle(chamber, rules.trace(chamber, 0).slot, () => 0.9);
assert.equal(chamber.nextPrism, false);

// Both banks return to the middle pair with a different color from launch.
for (const side of [-1, 1]) {
  const bank = state([cell(0, 4), cell(0, 5)]);
  Object.assign(bank, { current: 4, currentPrism: true });
  assert.deepEqual(plain(rules.trace(bank, 0).colors), [4]);
  const target = rules.center(cell(1, 4), 0);
  const bankAngle =
    side *
    Math.atan2(rules.width - 2 * rules.radius, rules.launcher.y - target.y);
  const route = rules.trace(bank, bankAngle);
  assert.deepEqual(plain(route.colors), [4, 0]);
  assert.deepEqual(plain(route.slot), cell(1, 4, 0));
  assert.equal(rules.settle(bank, route.slot, random).popped.length, 3);
  assert.equal(bank.status, "won");
}
for (const prism of [false, true]) {
  const banks = rules.trace(
    { ...empty, current: 4, currentPrism: prism },
    rules.maxAngle,
  );
  assert.ok(banks.colors.length >= 3);
  assert.deepEqual(
    plain(banks.colors),
    Array.from({ length: banks.points.length - 1 }, (_, i) =>
      prism ? (4 + i) % 5 : 4,
    ),
  );
  assert.equal(banks.slot.color, banks.colors.at(-1));
}
const bridge = state([
  cell(0, 4),
  cell(1, 4),
  cell(2, 4, 1),
  cell(3, 4, 2),
  cell(0, 9, 3),
]);
const removal = rules.settle(bridge, cell(1, 3), random);
assert.equal(removal.popped.length, 3);
assert.equal(removal.fallen.length, 2);
assert.equal(removal.bonus, false);
assert.deepEqual(plain(bridge.cells), [cell(0, 9, 3)]);
assert.equal(bridge.score, 70);
assert.equal(bridge.current, 3);
assert.equal(bridge.next, 3);
for (const count of [4, 5, 6]) {
  const hanging = state([
    cell(0, 4),
    cell(1, 4),
    cell(0, 9, 2),
    ...Array.from({ length: count }, (_, i) => cell(i + 2, 4, 1)),
  ]);
  hanging.remaining = 1;
  const result = rules.settle(hanging, cell(1, 3), random);
  assert.equal(result.fallen.length, count);
  assert.equal(result.bonus, count >= 5);
  assert.equal(hanging.remaining, count >= 5 ? 1 : hanging.interval);
  assert.equal(hanging.offset === 0, count >= 5);
  if (count >= 5) {
    rules.settle(hanging, rules.trace(hanging, 0).slot, random);
    assert.ok(hanging.offset > 0);
  }
}
const separated = state([cell(0, 4), cell(1, 4, 1), cell(2, 4)]);
rules.settle(separated, cell(2, 5), random);
assert.equal(separated.score, 0);
assert.equal(separated.cells.length, 4);
const nearLine = state(Array.from({ length: 9 }, (_, row) => cell(row, 4, 2)));
nearLine.remaining = 1;
rules.settle(nearLine, cell(9, 4), random);
assert.ok(nearLine.offset > 0);
assert.equal(nearLine.remaining, nearLine.interval);
assert.equal(nearLine.status, "lost");
for (let game = 0; game < 80; game++) {
  const s = rules.create(1 + (game % 9), 0, random);
  for (let shot = 0; s.status === "playing"; shot++) {
    assert.ok(shot < 150);
    if (shot % 3 === 0) assert.ok(rules.swap(s));
    const shotPath = rules.trace(s, (2 * random() - 1) * rules.maxAngle);
    const slot = shotPath.slot;
    assert.ok(
      slot && !s.cells.some((c) => c.row === slot.row && c.col === slot.col),
    );
    const landing = rules.center(slot, s.offset),
      contact = shotPath.points.at(-1);
    assert.ok(
      Math.hypot(landing.x - contact.x, landing.y - contact.y) <=
        rules.radius * 2 + 1e-6,
    );
    rules.settle(s, slot, random);
  }
}
load("assets/js/services/game-archive.js");
const saves = app.services.gameArchive;
assert.deepEqual(plain(saves.normalize(entry.id, { version: 1, best: 70 })), {
  version: 1,
  best: 70,
});
assert.throws(() => saves.normalize(entry.id, { version: 1, best: -1 }));
const solutions = require("./bubble-shooter-solutions.json");
const courses = app.data.bubbleCourses;
const noRandom = () => {
  throw Error("Campaign used unseeded ammunition");
};
assert.equal(courses.length, 20);
assert.equal(solutions.length, courses.length);
assert.equal(
  new Set(courses.map((d) => d.board.join("/"))).size,
  courses.length,
);
for (const [i, d] of courses.entries()) {
  assert.equal(d.number, i + 1);
  assert.ok(d.board.length >= 4 && d.board.length <= 6);
  const initial = rules.createLevel(d);
  if (i < 5) {
    assert.equal(new Set(initial.cells.map((cell) => cell.color)).size, 4);
    assert.equal(d.board.length, 5);
    assert.equal(d.interval, 9);
  }
  assert.ok(initial.cells.filter((c) => !c.stone).length >= 30);
  assert.ok(new Set(initial.cells.map((c) => c.col)).size >= 8);
  const phases = [
    [3, 4],
    [4, 5],
    [5, 6],
    [6, 8],
  ];
  const [min, max] = phases[Math.floor(i / 5)];
  assert.ok(d.waves.length >= min && d.waves.length <= max);
  for (const [rows, parity] of [
    [d.board, 0],
    [d.waves, 1],
  ])
    rows.forEach((row, j) =>
      assert.ok(
        /^[.0-4A-E#]+$/.test(row) && row.length <= 10 - ((j + parity) % 2),
      ),
    );
  const reachable = new Set(
    initial.cells.filter((c) => c.row === initial.roof),
  );
  for (const c of reachable) {
    const a = rules.center(c, 0);
    for (const n of initial.cells) {
      const b = rules.center(n, 0);
      if (Math.hypot(a.x - b.x, a.y - b.y) <= rules.radius * 2 + 1e-6)
        reachable.add(n);
    }
  }
  assert.equal(
    reachable.size,
    initial.cells.length,
    "Floating opening in level " + d.number,
  );
  const path = solutions[i];
  for (let run = 0; run < 2; run++) {
    const s = rules.createLevel(d);
    for (const [degrees, swap] of path) {
      assert.equal(s.status, "playing");
      assert.ok(degrees % 2 === 0 && Math.abs(degrees) <= 72);
      assert.ok(s.currentPrism || s.cells.some((c) => c.color === s.current));
      assert.ok(s.nextPrism || s.cells.some((c) => c.color === s.next));
      if (swap) rules.swap(s);
      const trace = rules.trace(s, (degrees * Math.PI) / 180);
      rules.settle(s, trace.slot, noRandom);
    }
    assert.equal(s.status, "won", "Level " + d.number);
    assert.equal(s.shots, path.length);
    assert.equal(s.wave, d.waves.length);
    assert.ok(s.cells.every((c) => c.stone));
  }
}
assert.equal(courses.at(-1).waves.length, 8);
const custom = (board, waves = [], interval = 8) =>
  rules.createLevel({ number: 1, board, waves, interval, seed: 17 });
const early = custom(["00.......#"], ["11", "22"]);
for (const [i, color] of [0, 1, 2].entries()) {
  const roof = early.roof;
  const rock = early.cells.find((c) => c.stone);
  const before = rules.center(rock, early.offset);
  if (i === 2) early.remaining = 1;
  rules.settle(early, cell(roof + 1, 0, color), noRandom);
  assert.equal(early.status, i === 2 ? "won" : "playing");
  if (i !== 2) {
    assert.equal(early.remaining, early.interval);
    assert.equal(early.wave, i + 1);
    assert.equal(early.roof, roof - 1);
    const after = rules.center(rock, early.offset);
    assert.equal(before.x, after.x);
    assert.ok(Math.abs(after.y - before.y - rules.rowHeight) < 1e-6);
    const arrival = early.cells.find((c) => !c.stone);
    assert.equal(arrival.row, early.roof);
    assert.equal(
      rules.center(arrival, early.offset).x,
      rules.radius * (1 + (early.roof % 2)),
    );
  }
}
const ice = custom(["AA11"]);
assert.equal(rules.settle(ice, cell(1, 2, 1), noRandom).popped.length, 3);
assert.equal(ice.cells.filter((c) => c.ice).length, 1);
const danger = custom(Array(10).fill("0"), ["111111111"], 1);
rules.settle(danger, cell(danger.roof, 1, 2), noRandom);
assert.equal(danger.status, "lost");
const legacy = {
  route: "challenge",
  number: 40,
  completed: { classic: 40, mechanism: 40, challenge: 40 },
};
assert.deepEqual(
  plain(saves.normalize(entry.id, { version: 1, best: 890, campaign: legacy })),
  { version: 1, best: 890, campaign: { number: 1, completed: 0 } },
);
for (const completed of [0, 19, 20]) {
  const progress = {
    version: 1,
    best: 890,
    campaign: { number: Math.min(20, completed + 1), completed },
  };
  assert.deepEqual(plain(saves.normalize(entry.id, progress)), progress);
}
for (const bad of [
  { number: 20, completed: 0 },
  { number: 1, completed: 21 },
])
  assert.throws(() =>
    saves.normalize(entry.id, { version: 1, best: 0, campaign: bad }),
  );
for (const locale of ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"]) {
  load("assets/js/locales/runtime/" + locale + ".js");
  load("assets/js/locales/runtime/games/" + locale + ".js");
  const dict = app.data.locales[locale];
  assert.equal(new Set(dict["games.bubble.names"].split("|")).size, 20);
  assert.ok(dict["games.bubble.endlessLocked"].includes("20"));
}
require("./bubble-course-session.cjs")(app, context, solutions);
console.log(
  "Replayed 20 multi-wave levels, verified endless unlock, migration and 80 endless games.",
);
