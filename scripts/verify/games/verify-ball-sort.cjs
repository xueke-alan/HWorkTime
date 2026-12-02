"use strict";
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const app = { games: { register() {} }, data: {}, services: {} };
const context = vm.createContext({ WorkTimeApp: app });
for (const file of [
  "assets/data/ball-sort.js",
  "assets/js/games/ball-sort-rules.js",
  "assets/js/games/ball-sort.js",
  "assets/js/services/game-archive.js",
]) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
}
const rules = app.games.ballSortRules;
const bank = app.data.ballSort;
const first = bank[0],
  sorting = rules.create(first);
assert.equal(rules.sorted(first, sorting.tubes[0]), false);
assert.equal(rules.sorted(first, sorting.tubes[3]), false);
assert.ok(rules.move(first, sorting, 0, 3));
assert.equal(rules.sorted(first, sorting.tubes[0]), false);
assert.ok(rules.move(first, sorting, 2, 0));
assert.equal(rules.sorted(first, sorting.tubes[0]), true);
assert.ok(rules.undo(sorting));
assert.equal(rules.sorted(first, sorting.tubes[0]), false);
// Exercise the same flight frames used for moves and rapid reversals.
function flight(start, end, interrupted = false) {
  const board = { left: 0, right: 800, top: 0 };
  const { frames, duration } = app.games.ballSortFlight(
    start,
    { ...end, width: 36 },
    { left: 42, top: 100, width: 52 },
    { top: end.top - 90 },
    board,
    interrupted,
  );
  const positions = frames.map(({ transform, offset }, i) => {
    assert.ok(i === 0 || offset > frames[i - 1].offset);
    const [, x, y] = /^translate\(([^,]+)px, (.+)px\)$/.exec(transform);
    assert.ok(Number.isFinite(+x) && Number.isFinite(+y));
    return { x: +x + end.left, y: +y + end.top };
  });
  assert.deepEqual(positions[0], { x: start.left, y: start.top });
  assert.deepEqual(positions.at(-1), { x: end.left, y: end.top });
  assert.equal(frames[0].offset, 0);
  assert.equal(frames.at(-1).offset, 1);
  assert.ok(positions.at(-2).y < end.top && positions.at(-2).y >= end.top - 3);
  return { positions, duration };
}
const launch = { left: 50, top: 172 };
const short = flight(launch, { left: 118, top: 204 });
const far = flight(launch, { left: 670, top: 204 });
assert.ok(short.duration < far.duration && far.duration < 600);
assert.equal(short.positions[1].x, launch.left);
assert.ok(short.positions[1].y + 36 < 100);
assert.ok(
  short.positions.some((p) => p.y < short.positions[1].y && p.x > launch.left),
);
const stacked = flight(launch, { left: 51, top: 404 });
assert.ok(stacked.positions.some((p) => p.x > 87));
const reversal = flight({ left: 51, top: 145 }, { left: 50, top: 172 }, true);
assert.ok(reversal.positions.every((p) => p.y >= 145));
flight({ left: 370, top: 77 }, launch, true);
// SVG intrinsic dimensions must never determine the ball's flex height.
const styles = require("postcss").parse(
  fs.readFileSync(path.join(root, "assets/css/ball-sort.css"), "utf8"),
);
function declarations(selector) {
  const result = {};
  styles.walkRules(selector, (rule) =>
    rule.walkDecls((d) => {
      result[d.prop] = d.value;
    }),
  );
  return result;
}
const ballStyle = declarations(".ball-sort-ball");
assert.equal(ballStyle.width, "var(--ball-diameter)");
assert.equal(ballStyle.height, ballStyle.width);
assert.equal(ballStyle.flex, "none");
assert.equal(declarations(".ball-sort-ball .ui-icon").position, "absolute");
assert.match(
  declarations(".ball-sort-play")["grid-template-columns"],
  /^minmax\(0, 1fr\)/,
);
assert.equal(
  declarations(".ball-sort-play")["grid-template-rows"],
  "minmax(0, 1fr)",
);
assert.ok(declarations(".ball-sort-court").background);
// Include the raised ball, tube lip, focus outline and number below each tube.
for (const [i, level] of bank.entries()) {
  const n = level.tubes.length;
  for (const [w, h] of [
    [176, 600],
    [430, 330],
    [850, 720],
    [1130, 850],
  ]) {
    const layout = app.games.ballSortLayout(n, w, h, i + 1);
    assert.deepEqual(layout, app.games.ballSortLayout(n, w, h, i + 1));
    assert.ok(layout.width === w && layout.height >= h && layout.size >= 44);
    assert.equal(layout.points.length, n);
    const boxes = layout.points.map(({ x, y }) => [
      x - 5,
      y - 10,
      x + layout.size + 5,
      y + layout.size * 3.7 + 18,
    ]);
    for (const [j, [left, top, right, bottom]] of boxes.entries()) {
      assert.ok(
        left >= 0 &&
          top >= 0 &&
          right <= layout.width &&
          bottom <= layout.height,
      );
      for (const [l, t, r, b] of boxes.slice(j + 1))
        assert.ok(right <= l || r <= left || bottom <= t || b <= top);
    }
    const left = Math.min(...boxes.map((b) => b[0]));
    const right = Math.max(...boxes.map((b) => b[2]));
    const top = Math.min(...boxes.map((b) => b[1])) + 10;
    const bottom = Math.max(...boxes.map((b) => b[3]));
    assert.ok(Math.abs(left - (w - right)) < 0.01);
    if (top > layout.size + 8.01)
      assert.ok(Math.abs(top - (layout.height - bottom)) < 0.01);
    if (n <= 6 && w >= 850) {
      assert.equal(layout.height, h);
      assert.ok(right - left < 420 && bottom - top < 350);
      const tops = layout.points.map((p) => p.y);
      assert.ok(Math.max(...tops) - Math.min(...tops) > layout.size * 0.75);
    }
    if (n === 30 && w >= 850) {
      const stacks = Object.values(
        Object.groupBy(layout.points, (p) =>
          Math.round((p.x - left) / (layout.size + 16)),
        ),
      );
      assert.deepEqual(
        [...new Set(stacks.map((stack) => stack.length))].sort(),
        [2, 3],
      );
      const mouths = stacks.map((stack) => Math.min(...stack.map((p) => p.y)));
      assert.ok(Math.max(...mouths) - Math.min(...mouths) > layout.size * 1.5);
      assert.ok(bottom - top < 800 && right - left < 900);
    }
  }
}
const solutions = require("./ball-sort-solutions.json");
// Exhaust every legal continuation. Tube positions and ball identities of
// the same color do not affect reachability. Hitting the budget is inconclusive.
function provedDead(tubes) {
  const queue = [tubes],
    seen = new Set();
  while (queue.length) {
    const board = queue.pop();
    const key = [...board].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 250 || board.every((t) => !t || /^(.)\1{3}$/.test(t)))
      return false;
    for (const [a, tube] of board.entries()) {
      if (!tube) continue;
      const ball = tube.at(-1);
      for (const [b, target] of board.entries()) {
        if (
          a === b ||
          target.length === 4 ||
          (target && target.at(-1) !== ball)
        )
          continue;
        const next = [...board];
        next[a] = tube.slice(0, -1);
        next[b] += ball;
        queue.push(next);
      }
    }
  }
  return true;
}
function deadAlternative(level, state, correct) {
  const tubes = state.tubes.map((t) =>
    t.map((id) => rules.color(level, id)).join(""),
  );
  for (let a = 0; a < tubes.length; a++)
    for (let b = 0; b < tubes.length; b++) {
      if (
        (a === correct[0] && b === correct[1]) ||
        !rules.canMove(level, state, a, b)
      )
        continue;
      const next = [...tubes];
      next[b] += next[a].at(-1);
      next[a] = next[a].slice(0, -1);
      if (provedDead(next)) return true;
    }
  return false;
}
assert.equal(bank.length, 42);
assert.equal(new Set(bank.map((l) => l.id)).size, bank.length);
// Existing v1 moves and hidden IDs still refer to the same original slots.
const original = bank
  .filter((l) => l.id <= "bs-24")
  .sort((a, b) => a.id.localeCompare(b.id));
const legacyBoards = original.map((l) =>
  l.id >= "bs-13" && l.id <= "bs-15"
    ? { ...l, tubes: l.tubes.slice(0, -1) }
    : l,
);
assert.equal(
  require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(legacyBoards))
    .digest("hex"),
  "5585e93c6dd15d3d8d040828920ebe46da1c139b2e03d5f218eb7a3c2082ec02",
);
const largeSizes = [14, 15, 16, 17, 18, 20, 21, 23, 25, 27, 29, 30];
const clone = (value) => JSON.parse(JSON.stringify(value));
let traps = 0,
  reveals = 0;
const data = rules.fresh();
for (const [i, level] of bank.entries()) {
  const tier = rules.chapterFor(i),
    colors = [...new Set(level.tubes.join(""))];
  const min = [3, 5, 8, 10, 13, 20][tier],
    max = [5, 8, 10, 12, 19, 29][tier];
  if (i >= 30) assert.equal(level.tubes.length, largeSizes[i - 30]);
  assert.ok(colors.length >= min && colors.length <= max);
  assert.ok(
    colors.every((c) => level.tubes.join("").split(c).length - 1 === 4),
  );
  assert.ok(level.tubes.every((t) => t.length === 0 || t.length === 4));
  assert.equal(level.tubes.filter((t) => !t).length, i < 21 ? 2 : 1);
  assert.equal(level.hidden.length > 0, i >= 12);
  assert.ok(
    level.hidden.every(
      (id) => id % 4 < 3 && level.tubes[Math.floor(id / 4)]?.length === 4,
    ),
  );
  if (tier >= 3)
    assert.ok(
      level.tubes.some(
        (_, t) =>
          level.hidden.filter((id) => Math.floor(id / 4) === t).length >= 2,
      ),
    );
  const state = rules.create(level);
  assert.equal(rules.won(level, state), false);
  const before = JSON.stringify(state);
  const full = level.tubes.findIndex((t) => t.length),
    empty = level.tubes.indexOf("");
  for (const [a, b] of [
    [full, full],
    [empty, full],
    [-1, full],
    [full, -1],
  ])
    assert.equal(rules.move(level, state, a, b), false);
  assert.equal(JSON.stringify(state), before);
  let trap = false;
  for (const step of solutions[level.id]) {
    if (tier >= 3 && !trap) trap = deadAlternative(level, state, step);
    const n = state.revealed.length;
    const tubes = clone(state.tubes);
    assert.ok(rules.move(level, state, ...step), level.id + " " + step);
    if (state.revealed.length > n) {
      const exposed = state.tubes[step[0]].at(-1);
      assert.ok(state.revealed.includes(exposed));
      assert.ok(rules.undo(state));
      assert.deepEqual(clone(state.tubes), tubes);
      assert.ok(state.revealed.includes(exposed));
      const snapshot = rules.fresh();
      snapshot.chapter = tier;
      snapshot.current = level.id;
      snapshot.drafts[level.id] = {
        path: state.path,
        revealed: state.revealed,
      };
      const restored = app.services.gameArchive.normalize(
        "game-ball-sort",
        clone(snapshot),
      );
      assert.deepEqual(
        clone(restored.drafts[level.id]),
        clone(snapshot.drafts[level.id]),
      );
      assert.ok(rules.move(level, state, ...step));
      reveals++;
    }
  }
  if (tier >= 3) {
    assert.ok(trap, level.id + " needs a proven losing branch");
    traps++;
  }
  assert.ok(rules.won(level, state), level.id);
  assert.equal(state.revealed.length, level.hidden.length);
  assert.equal(state.path.length, solutions[level.id].length);
  data.completed[level.id] = state.path;
  assert.equal(rules.create(level).revealed.length, 0);
}
assert.ok(rules.restore(clone(data)));
const last = bank.at(-1),
  state = rules.create(last),
  empty = last.tubes.indexOf("");
assert.ok(rules.move(last, state, 29, empty));
const exposed = state.tubes[29].at(-1);
assert.ok(state.revealed.includes(exposed));
const save = rules.fresh();
save.chapter = 5;
save.current = last.id;
save.drafts[last.id] = { path: state.path, revealed: state.revealed };
const draft = rules.restore(clone(save)).drafts[last.id];
const resumed = rules.replay(last, draft.path);
assert.deepEqual(clone(resumed.tubes), clone(state.tubes));
assert.ok(rules.undo(resumed));
assert.ok(resumed.revealed.includes(exposed));
assert.deepEqual(clone(resumed.tubes), clone(rules.create(last).tubes));
assert.ok(solutions[last.id].some(([, to]) => to === 29));
assert.equal(rules.restore({ ...save, chapter: 6 }), null);
const invalid = clone(data);
invalid.completed[bank[0].id] = [];
assert.equal(rules.restore(invalid), null);
assert.equal(rules.replay(bank[0], [[0, 0]]), null);
console.log(
  `Verified ${bank.length} solutions, ${traps} levels with proven dead ends and ${reveals} persistent reveals.`,
);
