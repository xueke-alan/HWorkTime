"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..", process.argv[2] || ".");
const games = {};
for (const file of ["zuma-courses", "zuma-rules"])
  vm.runInNewContext(
    fs.readFileSync(path.join(root, "assets/js/games/" + file + ".js"), "utf8"),
    { WorkTimeApp: { games } },
  );
const r = games.zumaRules;
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
function fixture(colors, shotColor) {
  const s = r.create(1, 0, random(42));
  r.advance(s, s.openingRemaining);
  s.pads = [{ x: 250, y: 155 }];
  s.lanes[0].speed = 0;
  s.lanes[0].path = {
    length: 500,
    points: [
      { x: 0, y: 80, d: 0 },
      { x: 500, y: 80, d: 500 },
    ],
  };
  s.lanes[0].balls = colors.map((color, i) => ({
    color,
    d: 200 + i * r.spacing,
  }));
  s.current = shotColor;
  return s;
}
function aim(s, d) {
  const p = r.position(s.lanes[0].path, d);
  return Math.atan2(p.y - r.origin(s).y, p.x - r.origin(s).x);
}
// Insertion on both sides of a marble and at the ends of the train.
for (const [target, index] of [
  [181, 0],
  [204, 1],
  [215, 2],
  [247, 3],
]) {
  const s = fixture([0, 1, 2], 3);
  assert.ok(r.fire(s, aim(s, target)));
  assert.equal(r.fire(s, 0), false);
  r.advance(s, 0.5);
  assert.equal(s.lanes[0].balls[index].color, 3);
  assert.equal(s.lanes[0].balls.length, 4);
  assert.equal(s.score, 0);
  for (let i = 1; i < s.lanes[0].balls.length; i++)
    assert.ok(
      Math.abs(s.lanes[0].balls[i].d - s.lanes[0].balls[i - 1].d - r.spacing) <
        0.00001,
    );
}
for (const frame of [1 / 20, 1 / 60]) {
  const s = fixture([2, 2, 0, 0, 2], 0);
  s.pads = [s.pads[0], { x: 410, y: 160 }];
  assert.ok(r.fire(s, aim(s, 250)));
  assert.ok(r.jump(s, 1));
  const remaining = [];
  const combos = [],
    phases = [];
  let previousRecoil = null;
  for (let i = 0; i < 120 && s.phase === "playing"; i++) {
    r.advance(s, frame, (_, combo) => {
      combos.push(combo);
      remaining.push(s.clearsUntilJump);
    });
    const m = s.lanes[0].motion;
    if (m) {
      assert.equal(r.fire(s, 0), false);
      if (phases.at(-1) !== m.kind) phases.push(m.kind);
      if (m.kind === "insert" && m.age > 0) {
        const b = s.lanes[0].balls[m.index],
          p = r.beadPosition(s.lanes[0], m.index);
        const dest = r.position(s.lanes[0].path, b.d);
        assert.ok(
          Math.hypot(p.x - dest.x, p.y - dest.y) <
            Math.hypot(m.x - dest.x, m.y - dest.y),
        );
        assert.ok(s.lanes[0].balls[m.from].d < b.d + r.spacing);
      }
      if (m.kind === "recoil") {
        const front = s.lanes[0].balls[m.from].d;
        if (previousRecoil !== null) assert.ok(front < previousRecoil);
        previousRecoil = front;
      }
      if (m.kind === "pop")
        assert.ok(s.lanes[0].balls.length >= 3 && s.phase === "playing");
    }
  }
  assert.deepEqual(combos, [1, 2]);
  assert.deepEqual(remaining, [3, 0]);
  assert.deepEqual(phases, ["insert", "pop", "recoil", "pop"]);
  assert.equal(s.score, 90);
  assert.equal(s.phase, "cleared");
  assert.equal(r.fire(s, 0), false);
}
const miss = fixture([1, 2], 3);
r.fire(miss, Math.PI / 2);
r.advance(miss, 1);
assert.equal(miss.shot, null);
assert.equal(miss.lanes[0].balls.length, 2);
// A shot crosses the buried chain to reach an exposed one farther away.
{
  const s = fixture([0], 3),
    buried = s.lanes[0];
  buried.balls[0].d = 250;
  buried.path.tunnels = [{ start: 219, end: 281 }];
  const surface = {
    ...buried,
    balls: [{ d: 250, color: 1 }],
    path: {
      length: 500,
      points: [
        { x: 0, y: 40, d: 0 },
        { x: 500, y: 40, d: 500 },
      ],
      tunnels: [],
    },
  };
  s.lanes.push(surface);
  buried.speed = 15;
  assert.ok(r.fire(s, -Math.PI / 2));
  r.advance(s, 0.6);
  assert.equal(buried.balls.length, 1);
  assert.ok(buried.balls[0].d > 250);
  assert.equal(surface.balls.length, 2);
  assert.equal(r.exposure(buried.path, 250), 0);
  assert.equal(r.exposure(buried.path, 286), 0.5);
  r.advance(s, 3);
  assert.equal(r.exposure(buried.path, buried.balls[0].d), 1);
}
// Two heads reach their exits in one simulation step while the third lane
// is clearing a match. The surviving chains retreat at the same rate.
for (const hz of [30, 120]) {
  const s = r.create(119);
  r.advance(s, s.openingRemaining);
  assert.equal(s.lives, 3);
  for (const l of s.lanes) {
    l.speed = 0;
    l.balls = [3, 2, 1, 0].map((n) => ({
      d: l.path.length - n * r.spacing,
      color: n ? 1 : 2,
    }));
  }
  const [first, second, third] = s.lanes;
  third.motion = {
    kind: "pop",
    first: 0,
    end: 3,
    age: 0,
    duration: 0.26,
    combo: 1,
  };
  s.clearsUntilJump = 4;
  r.advance(s, 1 / 120);
  assert.equal(s.lives, 2);
  assert.equal(s.phase, "playing");
  assert.equal(s.score, 0);
  assert.equal(first.balls.length, 3);
  assert.equal(second.balls.length, 4);
  assert.ok(r.jump(s, 1));
  const heads = s.lanes.map((l) => l.balls.at(-1).d);
  r.advance(s, 1 / hz);
  for (const [i, l] of s.lanes.entries())
    assert.ok(
      l.balls.at(-1).d < heads[i] && l.balls.at(-1).d > heads[i] - r.spacing,
    );
  for (let i = 1; i < hz; i++) r.advance(s, 1 / hz);
  for (const [i, l] of s.lanes.entries())
    assert.ok(Math.abs(l.balls.at(-1).d - (heads[i] - 6 * r.spacing)) < 1e-6);
  assert.equal(third.balls.length, 1);
  assert.equal(s.score, 30);
  assert.equal(s.lives, 2);
  for (const remainingLives of [1, 0]) {
    first.balls.at(-1).d = first.path.length;
    r.advance(s, 1);
    assert.equal(s.lives, remainingLives);
    assert.equal(s.phase, remainingLives ? "playing" : "lost");
  }
}
for (const lives of [1, 2]) {
  const s = fixture([0], 0);
  s.lives = lives;
  s.lanes[0].balls[0].d = s.lanes[0].path.length;
  r.advance(s, 1 / 60);
  assert.equal(s.phase, lives === 1 ? "lost" : "cleared");
}
function checkCrossing(a, b) {
  let crosses = false;
  for (let i = 1; i < a.points.length; i++)
    for (let j = 1; j < b.points.length; j++) {
      if (a === b && j <= i + 1) continue;
      const p = a.points[i - 1],
        q = b.points[j - 1],
        v = a.points[i],
        w = b.points[j];
      const dx = v.x - p.x,
        dy = v.y - p.y,
        ex = w.x - q.x,
        ey = w.y - q.y;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 0.001) continue;
      const t = ((q.x - p.x) * ey - (q.y - p.y) * ex) / det;
      const u = ((q.x - p.x) * dy - (q.y - p.y) * dx) / det;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      crosses = true;
      assert.ok(
        !r.exposure(a, p.d + t * (v.d - p.d)) ||
          !r.exposure(b, q.d + u * (w.d - q.d)),
        "Both decks exposed at crossing",
      );
    }
  return crosses;
}
// Play through the actual tracks using only aim, fire and elapsed time.
// Aim for the longest visible group matching the loaded color.
let carry = 0;
const layouts = new Set();
let crossingStages = 0,
  tunnelStages = 0;
assert.equal(r.levels, 120);
assert.deepEqual(
  Array.from(r.chapters, (c) => c.count),
  [15, 15, 20, 20, 25, 25],
);
assert.equal(r.width, 625);
assert.equal(r.height, 387.5);
for (let level = 1; level <= r.levels; level++) {
  const s = r.create(level, carry, random(13 + level));
  const opening = s.openingRemaining;
  assert.ok(opening > 0 && opening <= 1);
  assert.ok(
    s.lanes.every((l) => l.balls.every((b) => !r.exposure(l.path, b.d))),
  );
  assert.equal(r.fire(s, 0), false);
  r.advance(s, opening / 4);
  for (const [i, lane] of s.lanes.entries()) {
    const head = lane.balls.at(-1).d;
    assert.ok(head > 0 && head < s.design.rails[i].lead);
    for (let j = 1; j < lane.balls.length; j++)
      assert.ok(
        Math.abs(lane.balls[j].d - lane.balls[j - 1].d - r.spacing) < 1e-8,
      );
  }
  r.advance(s, s.openingRemaining);
  assert.equal(s.time, 0);
  assert.equal(s.lives, r.maxLives);
  assert.ok(
    s.lanes.every((l, i) => l.balls.at(-1).d === s.design.rails[i].lead),
  );
  layouts.add(
    JSON.stringify(
      s.lanes.map((l) => l.path.points.filter((_, i) => i % 32 === 0)),
    ),
  );
  assert.equal(s.lanes.length, level < 31 ? 1 : level < 96 ? 2 : 3);
  assert.equal(s.pads.length, level < 16 ? 1 : level < 71 ? 2 : 3);
  const gates = [];
  const pairs = new Set();
  for (const { path, speed } of s.lanes) {
    const approach = path.length - (path.tunnels.at(-1)?.end || 0);
    assert.ok(approach >= 4 * r.spacing);
    assert.ok(
      (approach - r.radius) / (speed * (s.design.tidal ? 1.36 : 1)) >= 4,
      "Too little exposed time after the last tunnel in stage " + level,
    );
    checkCrossing(path, path);
    gates.push(
      { p: path.points[0], terminal: true },
      { p: path.points.at(-1), terminal: true },
    );
    let previousEnd = 0;
    for (const { start, end, pair } of path.tunnels) {
      assert.ok(start > previousEnd && end > start && end < path.length);
      previousEnd = end;
      assert.ok(
        !pairs.has(pair) && Number.isInteger(pair) && pair >= 0 && pair < 6,
      );
      pairs.add(pair);
      for (const d of [start, end])
        gates.push({ p: r.position(path, d), terminal: false });
    }
  }
  for (const [i, a] of gates.entries())
    for (const b of gates.slice(i + 1))
      assert.ok(
        Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) >=
          (a.terminal && b.terminal ? 78 : 53) - 1e-6,
        "Crowded gates in stage " + level,
      );
  if (s.lanes.some((l) => l.path.tunnels.length)) tunnelStages++;
  let crosses = false;
  for (const [i, lane] of s.lanes.entries())
    for (const other of s.lanes.slice(i + 1)) {
      if (checkCrossing(lane.path, other.path)) crosses = true;
    }
  if (crosses) crossingStages++;
  for (const lane of s.lanes)
    for (const p of lane.path.points) {
      assert.ok(
        p.x >= 17 && p.x <= r.width - 17 && p.y >= 17 && p.y <= r.height - 17,
      );
      for (const pad of s.pads)
        assert.ok(Math.hypot(pad.x - p.x, pad.y - p.y) > 22);
    }
  const entryScore = carry;
  for (const seed of [13, 71, 173]) {
    const s = r.create(level, entryScore, random(seed + level));
    const { featured, fromHead, motif } = s.design;
    const featuredBalls = s.lanes[featured].balls;
    const first = featuredBalls.length - fromHead - motif.length;
    const groups = new Map();
    for (const [i, letter] of Array.from(motif).entries()) {
      const color = featuredBalls[first + i].color;
      if (!groups.has(letter)) {
        assert.ok(![...groups.values()].includes(color));
        groups.set(letter, color);
      }
      assert.equal(color, groups.get(letter));
    }
    for (let tick = 0; tick < 15000 && s.phase === "playing"; tick++) {
      if (!s.shot && !s.hop && !s.lanes.some((l) => l.motion)) {
        let best = null;
        const visible = s.lanes.flatMap((l) =>
          l.balls
            .filter((b) => r.exposure(l.path, b.d) > 0)
            .map((b) => ({ ...r.position(l.path, b.d), b })),
        );
        for (const lane of s.lanes) {
          for (const [i, b] of lane.balls.entries()) {
            if (!r.exposure(lane.path, b.d)) continue;
            const p = r.position(lane.path, b.d);
            for (const [j, pad] of s.pads.entries()) {
              if (j !== s.pad && s.clearsUntilJump) continue;
              const dx = p.x - pad.x,
                dy = p.y - pad.y,
                len = Math.hypot(dx, dy);
              const blocked = visible.some((v) => {
                if (v.b === b) return false;
                const x = v.x - pad.x,
                  y = v.y - pad.y,
                  along = (x * dx + y * dy) / len;
                return (
                  along > 0 &&
                  along < len - 13 &&
                  Math.abs(x * dy - y * dx) / len < 17
                );
              });
              if (blocked) continue;
              const match = b.color === s.current || b.color === s.next;
              const pair =
                lane.balls[i - 1]?.color === b.color ||
                lane.balls[i + 1]?.color === b.color;
              const weight =
                (match ? 4 : 0) +
                (match && pair ? 2 : 0) +
                lane.balls.at(-1).d / lane.path.length +
                (j === s.pad ? 0.22 : 0);
              if (!best || weight > best.weight)
                best = {
                  weight,
                  pad: j,
                  color: b.color,
                  angle: Math.atan2(dy, dx),
                };
            }
          }
        }
        // Wait for a buried group to emerge rather than repeatedly extending
        // the first sliver of a bead at its exit.
        const emerging =
          visible.length < 3 &&
          s.lanes.some((l) => l.balls.some((b) => r.exposure(l.path, b.d) < 1));
        if (best && !emerging) {
          if (best.pad !== s.pad) r.jump(s, best.pad);
          else {
            if (best.color !== s.current && best.color === s.next) r.swap(s);
            r.fire(s, best.angle);
          }
        }
      }
      r.advance(s, 1 / 30);
    }
    assert.equal(
      s.phase,
      level === r.levels ? "won" : "cleared",
      "stage " + level + " seed " + seed,
    );
    assert.ok(s.score > entryScore);
    carry = s.score;
  }
  const idle = r.create(level);
  r.advance(idle, 300);
  assert.equal(idle.phase, "lost");
  assert.equal(idle.lives, 0);
}
// Exercise the actual selection, launcher and input handlers without a browser.
assert.equal(layouts.size, 120);
assert.ok(crossingStages >= 30 && tunnelStages >= 50);
const f = require("../../lib/sidebar-motion-test-helpers.cjs").fixture();
let finishAction, entry, mounted, restartOptions;
const beads = [];
const feederRims = [];
const labels = [];
const bellyDots = [];
const notices = [];
let discRadius;
let discFill;
const textures = [];
const opacityStack = [];
const painter = new Proxy(
  { globalAlpha: 1 },
  {
    get(target, key) {
      if (key === "globalAlpha") return target.globalAlpha;
      if (key === "ellipse")
        return (x, y, rx, ry, rotation, start, end) => {
          if (
            x === 8 &&
            y === 0 &&
            start === Math.PI / 2 &&
            end === 1.5 * Math.PI
          )
            feederRims.push(ry);
        };
      if (key === "beginPath")
        return () => {
          discRadius = 0;
          discFill = null;
        };
      if (key === "arc")
        return (_x, _y, radius) => {
          discRadius = radius;
        };
      if (key === "fill")
        return () => {
          discFill = target.fillStyle;
        };
      if (key === "stroke")
        return () => {
          if (discRadius === 2.5) bellyDots.push(discFill);
        };
      if (key === "save") return () => opacityStack.push(target.globalAlpha);
      if (key === "restore")
        return () => {
          target.globalAlpha = opacityStack.pop();
        };
      if (key === "putImageData") return (image) => textures.push(image.data);
      if (key === "fillText")
        return (label, x, y) => {
          labels.push(label);
          if (label === "games.zuma.lifeLost" || label === "games.zuma.combo")
            notices.push({ label, x, y, alpha: target.globalAlpha });
        };
      if (key === "createImageData")
        return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (key === "createRadialGradient") return () => ({ addColorStop() {} });
      if (key === "clearRect")
        return () => {
          beads.length = 0;
          feederRims.length = 0;
          bellyDots.length = 0;
          notices.length = 0;
        };
      if (key === "drawImage")
        return (...args) => beads.push([...args, target.globalAlpha]);
      return () => {};
    },
  },
);
const sceneryFills = [];
const sceneryStrokes = [];
const sceneryLabels = [];
const sceneryPainter = new Proxy(
  {},
  {
    get(target, key) {
      if (key === "fill") return () => sceneryFills.push(target.fillStyle);
      if (key === "stroke")
        return () => sceneryStrokes.push(target.strokeStyle);
      if (key === "fillText") return (label) => sceneryLabels.push(label);
      return painter[key];
    },
  },
);
f.Node.prototype.getContext = function () {
  return this.classList.contains("zuma-scenery") ? sceneryPainter : painter;
};
Object.assign(f.context, {
  requestAnimationFrame: f.window.requestAnimationFrame,
  cancelAnimationFrame: f.window.cancelAnimationFrame,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  Path2D: class {
    addPath() {}
    moveTo() {}
    lineTo() {}
  },
});
Object.defineProperty(f.Node.prototype, "id", {
  get() {
    return this.getAttribute("id") || "";
  },
  set(value) {
    this.setAttribute("id", value);
  },
});
Object.defineProperty(f.Node.prototype, "firstChild", {
  get() {
    return this.children[0];
  },
});
f.Node.prototype.replaceChildren = function (...nodes) {
  for (const child of [...this.children]) child.remove();
  this.append(...nodes);
};
f.document.createTextNode = (value) =>
  Object.assign(new f.Node("text"), { nodeValue: value });
f.app.ui.native = {
  createElement: f.document.createElement,
  createBadge: () => new f.Node("span"),
  setGroup() {},
};
f.app.games = {};
vm.runInContext(
  fs.readFileSync(path.join(root, "assets/js/games/ui.js"), "utf8"),
  f.context,
);
f.app.ui.mountSessionCover = (_el, _id, _signal, fn) => {
  finishAction = fn;
  return {
    display() {},
    focus() {},
  };
};
let savedProgress = "210";
f.app.services = {
  gameArchive: {
    keys: { "game-zuma": "best" },
    session: () => ({
      getItem: () => savedProgress,
      setItem: (_key, value) => {
        savedProgress = value;
      },
    }),
  },
};
f.app.games = {
  ...f.app.games,
  createIcon: () => new f.Node("svg"),
  register(v) {
    entry = v;
  },
  zumaRules: {
    ...r,
    create(...args) {
      mounted = r.create(...args);
      return mounted;
    },
  },
  setIcon() {},
  paintCounter() {},
  createHelp: () => ({ refresh() {} }),
  createPauseCover: () => Object.assign(() => {}, { reset() {} }),
  createRestartPrompt(opts) {
    restartOptions = opts;
    return { isOpen: () => false };
  },
};
vm.runInContext(
  fs.readFileSync(path.join(root, "assets/js/games/zuma.js"), "utf8"),
  f.context,
);
const game = entry.create({
  container: f.root,
  signal: new AbortController().signal,
});
const page = f.root.querySelector(".game-level-page");
const layout = f.root.querySelector(".zuma-layout");
const chapters = page.querySelector(".game-level-categories").children;
const cards = page.querySelector(".game-level-grid").children;
const back = page.querySelector(".game-level-return");
const click = (button) => button.dispatchEvent({ type: "click" });
function chooseLevel(level) {
  assert.ok(!page.hidden && layout.hidden);
  const index = r.stageDesign(level).chapter;
  click(chapters[index]);
  assert.equal(chapters[index].getAttribute("aria-pressed"), "true");
  const card = cards[level - r.chapters[index].first];
  assert.equal(card.firstChild.nodeValue, String(level).padStart(2, "0"));
  click(card);
  assert.equal(mounted.level, level);
  assert.ok(page.hidden && !layout.hidden);
  assert.ok(mounted.openingRemaining > 0);
  assert.equal(
    beads.length,
    2,
    "Only the two launcher marbles are drawn on the first frame",
  );
  r.advance(mounted, mounted.openingRemaining);
}
assert.equal(page.parentElement, layout.parentElement);
assert.ok(!page.hidden && layout.hidden && back.hidden);
assert.equal(chapters.length, 6);
assert.equal(cards.length, 25);
for (let i = 0; i < chapters.length; i++) {
  click(chapters[i]);
  assert.equal(
    cards.filter((card) => !card.hidden).length,
    r.chapters[i].count,
  );
  cards
    .filter((card) => !card.hidden)
    .forEach((card, j) => {
      assert.equal(
        card.firstChild.nodeValue,
        String(r.chapters[i].first + j).padStart(2, "0"),
      );
      assert.equal(card.disabled, r.chapters[i].first + j !== 1);
    });
}
click(cards[0]);
assert.ok(!page.hidden && layout.hidden);
let timestamp = 0;
const stage = f.root.querySelector(".zuma-stage");
chooseLevel(1);
mounted.lives = 1;
mounted.lanes[0].balls.at(-1).d = mounted.lanes[0].path.length;
renderFrame(60);
renderFrame(60);
assert.equal(mounted.phase, "lost");
click(stage);
assert.equal(cards[1].disabled, true);
for (let n = 1; n < r.levels; n++) {
  chooseLevel(n);
  for (const lane of mounted.lanes) lane.balls = [];
  renderFrame(60);
  renderFrame(60);
  assert.deepEqual(JSON.parse(savedProgress), {
    version: 1,
    best: 210,
    completed: n,
  });
  click(stage);
  const i = n - r.chapters[r.stageDesign(n).chapter].first;
  assert.equal(cards[i].dataset.levelStatus, "complete");
  if (n === 1) {
    chooseLevel(1);
    for (const lane of mounted.lanes) lane.balls = [];
    renderFrame(60);
    renderFrame(60);
    click(stage);
    assert.equal(JSON.parse(savedProgress).completed, 1);
  }
  const chapter = r.chapters[r.stageDesign(n + 1).chapter];
  click(chapters[r.stageDesign(n + 1).chapter]);
  assert.equal(cards[n + 1 - chapter.first].disabled, false);
  if (n + 1 < chapter.last)
    assert.equal(cards[n + 2 - chapter.first].disabled, true);
}
function checkTunnelGuides() {
  sceneryFills.length = sceneryStrokes.length = sceneryLabels.length = 0;
  game.resize();
  assert.deepEqual(sceneryLabels, []);
  const count = mounted.lanes.reduce(
    (n, lane) => n + lane.path.tunnels.length,
    0,
  );
  // Underground guide strokes are drawn first, beneath the surface rails.
  const guides = sceneryStrokes.slice(0, count);
  assert.equal(new Set(guides).size, count);
  for (const guide of guides) {
    assert.match(guide, /^#[0-9a-f]{8}$/i);
    const opacity = parseInt(guide.slice(-2), 16) / 255;
    assert.ok(opacity > 0 && opacity <= 0.3);
    const archColor = guide.slice(0, 7);
    assert.equal(sceneryFills.filter((ink) => ink === archColor).length, 2);
  }
}
chooseLevel(119);
checkTunnelGuides();
const fullBelly = bellyDots.slice();
assert.deepEqual(fullBelly, ["#fff", "#fff", "#fff"]);
mounted.lanes[0].balls.at(-1).d = mounted.lanes[0].path.length;
r.advance(mounted, 1 / 60);
game.resize();
assert.deepEqual(bellyDots, ["#fff", "#fff", null]);
f.root.querySelector(".zuma-stage").dispatchEvent({ type: "click" });
assert.equal(cards[23].getAttribute("aria-current"), "step");
chooseLevel(120);
checkTunnelGuides();
assert.deepEqual(bellyDots, fullBelly);
assert.equal(mounted.lanes.length, 3);
assert.equal(textures.length, 5);
for (const pixels of textures) {
  const centerRow = 24 * 48 * 32 * 4;
  const first = pixels.slice(centerRow, centerRow + 48 * 4);
  const turned = pixels.slice(centerRow + 5 * 48 * 4, centerRow + 6 * 48 * 4);
  assert.notDeepEqual(first, turned);
}

const canvas = f.root.querySelector(".zuma-playfield");
const bounds = canvas.getBoundingClientRect(),
  scale = Math.min(bounds.width / r.width, bounds.height / r.height);
const dest = mounted.pads[1];
function padLabels() {
  labels.length = 0;
  game.resize();
  return labels.slice();
}
assert.deepEqual(padLabels(), []);
canvas.dispatchEvent({
  type: "pointerdown",
  pointerType: "mouse",
  button: 0,
  clientX: bounds.left + bounds.width / 2 + (dest.x - r.width / 2) * scale,
  clientY: bounds.top + bounds.height / 2 + (dest.y - r.height / 2) * scale,
});
assert.equal(mounted.hop.to, 1);
assert.equal(r.fire(mounted, 0), false);
r.advance(mounted, 0.16);
assert.ok(r.origin(mounted).y < (dest.y + mounted.pads[0].y) / 2);
r.advance(mounted, 0.18);
assert.equal(mounted.pad, 1);
assert.equal(r.jump(mounted, 0), false);
assert.deepEqual(padLabels(), ["6", "6"]);
r.advance(mounted, 3);
assert.equal(r.jump(mounted, 2), false);
assert.deepEqual(padLabels(), ["6", "6"]);
assert.ok(r.fire(mounted, 0));
assert.equal(mounted.shot.x, dest.x + 14);
assert.equal(mounted.shot.y, dest.y);
// Set up removals on different lanes, including one larger than the remainder.
mounted.lanes[0].motion = {
  kind: "pop",
  first: 0,
  end: 4,
  age: 0,
  duration: 0.26,
  combo: 1,
};
r.advance(mounted, 0.27);
assert.deepEqual(padLabels(), ["2", "2"]);
assert.equal(r.jump(mounted, 2), false);
mounted.lanes[1].motion = {
  kind: "pop",
  first: 0,
  end: 3,
  age: 0,
  duration: 0.26,
  combo: 1,
};
r.advance(mounted, 0.27);
assert.deepEqual(padLabels(), []);
assert.ok(r.jump(mounted, 0));
f.root.querySelector(".zuma-stage").dispatchEvent({ type: "click" });
chooseLevel(3);
assert.equal(mounted.level, 3);
assert.equal(mounted.clearsUntilJump, 0);
const before = mounted;
stage.dispatchEvent({ type: "click" });
assert.equal(f.frames.size, 0);
assert.ok(!back.hidden);
click(back);
assert.equal(mounted, before);
assert.equal(f.frames.size, 1);
canvas.dispatchEvent({ type: "keydown", key: " " });
const shot = { type: "pointerdown", button: 0, clientX: 50, clientY: 40 };
canvas.dispatchEvent({ ...shot, pointerType: "touch" });
const reserve = mounted.next,
  mouth = mounted.current;
canvas.dispatchEvent({ ...shot, pointerType: "mouse", button: 2 });
assert.equal(mounted.current, reserve);
assert.equal(mounted.next, mouth);
assert.equal(mounted.shot, null);
const current = beads.at(-1)[0],
  next = beads.at(-2)[0];
canvas.dispatchEvent({ ...shot, pointerType: "mouse" });
assert.ok(mounted.shot);
assert.equal(beads.at(-1)[0], current);
assert.equal(beads.at(-2)[0], next);
restartOptions.onConfirm();
assert.equal(mounted.level, 3);
assert.equal(mounted.shot, null);
stage.dispatchEvent({ type: "click" });
chooseLevel(2);
assert.equal(mounted.level, 2);
assert.equal(mounted.score, 0);
// Sample the drawing commands emitted by the shipped animation loop. A slow
// train crosses only a fraction of one atlas tile per refresh.
const lane = mounted.lanes[0];
const tilesPerUnit = (32 * 3) / (2 * Math.PI * r.radius);
function renderFrame(hz) {
  const [id, callback] = f.frames.entries().next().value;
  f.frames.delete(id);
  timestamp += 1000 / hz;
  callback(timestamp);
}
function drawnPhase() {
  const [base, overlay] = beads;
  assert.equal(base[0], overlay[0]);
  const index = base[1] / 48;
  assert.equal(overlay[1] / 48, (index + 1) % 32);
  assert.ok(overlay.at(-1) > 0 && overlay.at(-1) < 1);
  return index + overlay.at(-1);
}
lane.speed = 4;
for (const hz of [60, 120]) {
  lane.balls = [{ color: 0, d: 31.8 / tilesPerUnit }];
  let previous;
  for (let i = 0; i < 24; i++) {
    renderFrame(hz);
    const phase = drawnPhase();
    if (previous !== undefined) {
      const delta = ((phase - previous + 48) % 32) - 16;
      assert.ok(Math.abs(delta - (lane.speed * tilesPerUnit) / hz) < 1e-8);
    }
    previous = phase;
  }
}
// During recoil the front group turns backwards, through the same wrap point.
lane.balls = [
  { color: 1, d: -20 },
  { color: 0, d: 32.4 / tilesPerUnit },
];
lane.motion = {
  kind: "recoil",
  from: 1,
  distance: -8,
  age: 0,
  duration: 0.4,
  combo: 1,
};
let reversePhase = 32.4 % 32;
for (let i = 0; i < 15; i++) {
  renderFrame(120);
  const phase = drawnPhase(),
    delta = ((phase - reversePhase + 48) % 32) - 16;
  assert.ok(delta < 0);
  reversePhase = phase;
}
// Observe both damage effects from the real frame loop, including the frame
// that loses the final life and the later frame that opens the results.
stage.dispatchEvent({ type: "click" });
chooseLevel(119);
const edge = f.root.querySelector(".zuma-damage-edge");
const cover = f.root.querySelector(".zuma-cover");
mounted.pads = [
  { x: 120, y: 40 },
  { x: 220, y: 42 },
];
assert.ok(r.jump(mounted, 1));
for (const l of mounted.lanes.slice(0, 2)) l.balls.at(-1).d = l.path.length;
mounted.lanes[2].motion = {
  kind: "pop",
  first: 0,
  end: 3,
  age: 0.259,
  duration: 0.26,
  combo: 2,
};
renderFrame(60);
renderFrame(60);
const hit = () => notices.filter((n) => n.label === "games.zuma.lifeLost");
assert.equal(mounted.lives, 2);
assert.deepEqual(bellyDots, ["#fff", "#fff", null]);
assert.ok(Number(edge.style.opacity) > 0 && cover.hidden);
assert.equal(hit().length, 1);
assert.equal(hit()[0].x, r.origin(mounted).x);
assert.ok(hit()[0].y > r.origin(mounted).y);
assert.ok(
  notices.find((n) => n.label === "games.zuma.combo").y < r.origin(mounted).y,
);
assert.equal(mounted.clearsUntilJump, 0);
for (let i = 0; i < 35; i++) renderFrame(60);
assert.equal(Number(edge.style.opacity), 0);
assert.equal(hit().length, 1);
const frozen = hit()[0];
stage.dispatchEvent({ type: "click" });
assert.equal(f.frames.size, 0);
timestamp += 2000;
assert.ok(!back.hidden);
click(back);
renderFrame(60);
assert.deepEqual(hit()[0], frozen);
for (let i = 0; i < 21; i++) renderFrame(60);
assert.equal(hit().length, 0);
assert.ok(r.fire(mounted, 0));
mounted.lives = 1;
mounted.lanes[0].balls.at(-1).d = mounted.lanes[0].path.length;
renderFrame(60);
assert.equal(mounted.phase, "lost");
assert.deepEqual(bellyDots, [null, null, null]);
assert.equal(hit().length, 1);
assert.ok(cover.hidden && Number(edge.style.opacity) > 0);
const stoppedTime = mounted.time;
const pauseButton = f.root.querySelector(".zuma-controls").children[0];
pauseButton.dispatchEvent({ type: "click" });
assert.equal(f.frames.size, 0);
timestamp += 3000;
pauseButton.dispatchEvent({ type: "click" });
renderFrame(60);
for (let i = 0; i < 53; i++) renderFrame(60);
assert.ok(cover.hidden);
for (let i = 0; i < 2 && f.frames.size; i++) renderFrame(60);
assert.equal(mounted.time, stoppedTime);
assert.equal(hit().length, 0);
assert.equal(cover.hidden, false);
assert.equal(f.frames.size, 0);
finishAction("start");
assert.ok(mounted.openingRemaining > 0);
r.advance(mounted, mounted.openingRemaining);
renderFrame(60);
mounted.lanes[0].balls.at(-1).d = mounted.lanes[0].path.length;
renderFrame(60);
assert.equal(hit().length, 1);
restartOptions.onConfirm();
assert.ok(mounted.openingRemaining > 0);
renderFrame(60);
const restingRims = feederRims.slice();
assert.equal(restingRims.length, mounted.lanes.length);
renderFrame(60);
assert.ok(feederRims.every((radius, i) => radius > restingRims[i]));
assert.ok(
  beads.length > 2,
  "The leading marbles emerge as animation frames advance",
);
const openingLeft = mounted.openingRemaining;
const pausedRims = feederRims.slice();
click(stage);
timestamp += 2000;
click(back);
renderFrame(60);
assert.equal(mounted.openingRemaining, openingLeft);
assert.deepEqual(feederRims, pausedRims);
assert.equal(hit().length, 0);
assert.equal(Number(edge.style.opacity), 0);
// Ordinary feed after the opening: a bead touches only its own gate.
r.advance(mounted, mounted.openingRemaining);
mounted.lanes.forEach((lane, i) => {
  lane.speed = 0;
  lane.balls = [{ d: i === 0 ? 8 : 80, color: i }];
});
for (let i = 0; i < 40; i++) renderFrame(60);
assert.ok(feederRims[0] > 11.9);
assert.ok(feederRims.slice(1).every((radius) => radius < 9.01));
mounted.lanes[0].balls[0].d = 80;
for (let i = 0; i < 40; i++) renderFrame(60);
assert.ok(feederRims.every((radius) => radius < 9.01));
for (const { last } of r.chapters) {
  click(stage);
  chooseLevel(last);
  for (const lane of mounted.lanes) lane.balls = [];
  renderFrame(60);
  renderFrame(60);
  assert.equal(mounted.phase, last === r.levels ? "won" : "cleared");
  assert.equal(cover.hidden, false);
  finishAction("start");
  assert.equal(mounted.level, Math.min(r.levels, last + 1));
  assert.ok(mounted.openingRemaining > 0);
}
game.dispose();
assert.equal(f.frames.size, 0);
assert.equal(JSON.parse(savedProgress).completed, r.levels);
const reopened = entry.create({
  container: f.root,
  signal: new AbortController().signal,
});
const reopenedGrid = f.root.querySelector(".game-level-grid");
assert.equal(
  reopenedGrid.children.at(-1).firstChild.nodeValue,
  String(r.levels),
);
assert.equal(reopenedGrid.children.at(-1).dataset.levelStatus, "complete");
reopened.dispose();
console.log(
  `All 120 Zuma stages cleared on three fixed seeds, including ${crossingStages} stages with intersecting rails and ${tunnelStages} stages with tunnels. Verified gate spacing, paired tunnel colors and subdued guides, tunnel targeting, marble-count jump recharge, pad labels and continuous rolling at simulated 60/120 Hz.`,
);
