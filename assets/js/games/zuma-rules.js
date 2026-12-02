"use strict";
WorkTimeApp.games.zumaRules = (() => {
  const { width, height, chapters, levels, stageDesign } =
    WorkTimeApp.games.zumaCourse;
  const radius = 10,
    spacing = 2 * radius;
  const launcher = { x: width / 2, y: height / 2 };
  const clearsPerJump = 6;
  const maxLives = 3;
  const openingDuration = 0.9;
  const retreatDuration = 0.65;
  const retreatDistance = 6 * spacing;
  function exposure(path, d) {
    if (d < radius) return Math.max(0, d / radius);
    for (const { start, end } of path.tunnels || []) {
      if (d < start - radius) break;
      if (d <= end + radius)
        return Math.min(1, Math.max(0, start - d, d - end) / radius);
    }
    return 1;
  }
  function position(path, d) {
    const pts = path.points;
    let lo = 0,
      hi = pts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].d < d) lo = mid;
      else hi = mid;
    }
    const a = pts[lo],
      b = pts[hi];
    const t = Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d)));
    const heading = a.heading ?? Math.atan2(b.y - a.y, b.x - a.x);
    return {
      x: a.x + t * (b.x - a.x),
      y: a.y + t * (b.y - a.y),
      heading: heading + t * ((b.heading ?? heading) - heading),
    };
  }
  function available(s) {
    const balls = s.lanes.flatMap((lane) => lane.balls);
    const visible = s.lanes.flatMap((l) =>
      l.balls.filter((b) => exposure(l.path, b.d) > 0),
    );
    return [...new Set((visible.length ? visible : balls).map((b) => b.color))];
  }
  const pick = (colors, random) => colors[Math.floor(random() * colors.length)];
  function placeMotif(balls, design, colors, random) {
    const first = balls.length - design.fromHead - design.motif.length;
    // Shuffle the palette, preserving the motif topology on every replay.
    const palette = colors.slice();
    for (let i = palette.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [palette[i], palette[j]] = [palette[j], palette[i]];
    }
    const symbols = Array.from(
      design.motif,
      (letter) => letter.charCodeAt(0) - 65,
    );
    const shift = palette.findIndex(
      (_, offset) =>
        palette[(symbols[0] + offset) % palette.length] !==
          balls[first - 1]?.color &&
        palette[(symbols.at(-1) + offset) % palette.length] !==
          balls[first + symbols.length]?.color,
    );
    symbols.forEach((symbol, i) => {
      balls[first + i].color = palette[(symbol + shift) % palette.length];
    });
  }
  function create(level = 1, score = 0, random = Math.random) {
    const design = stageDesign(level);
    const course = WorkTimeApp.games.zumaCourse(design);
    const colors = Array.from({ length: design.colors }, (_, i) => i);
    const lanes = design.rails.map(
      ({ count, lead: head, arrival, phase }, index) => {
        const path = course.paths[index];
        const balls = [];
        while (balls.length < count) {
          const color = pick(
            colors.filter((c) => c !== balls.at(-1)?.color),
            random,
          );
          const n =
            random() < 0.69 - 0.014 * design.chapter - 0.008 * (design.step % 5)
              ? 2
              : 1;
          for (let j = 0; j < n && balls.length < count; j++)
            balls.push({
              color,
              d: head + (balls.length - count + 1) * spacing,
            });
        }
        if (index === design.featured)
          placeMotif(balls, design, colors, random);
        return {
          balls,
          path,
          speed: (path.length - head) / arrival,
          tidePhase: phase,
          motion: null,
        };
      },
    );
    const s = {
      level,
      score,
      random,
      design,
      lanes,
      pads: course.pads,
      lives: maxLives,
      retreatRemaining: 0,
      clearsUntilJump: 0,
      pad: 0,
      hop: null,
      time: 0,
      phase: "playing",
      shot: null,
    };
    const choices = available(s);
    s.current = pick(choices, random);
    s.next = pick(choices, random);
    placeOpening(s, openingDuration);
    return s;
  }
  function tide(s, lane) {
    return s.design.tidal
      ? 1 + 0.36 * Math.sin(s.time * 0.52 + lane.tidePhase)
      : 1;
  }
  function placeOpening(s, remaining) {
    s.openingRemaining = remaining;
    const fraction = remaining / openingDuration;
    for (const [i, lane] of s.lanes.entries()) {
      const lead = s.design.rails[i].lead;
      const cruise = lane.speed * tide(s, lane);
      // Start at the mouth and meet the normal train at its exact position and speed.
      const head =
        lead * (1 - fraction * fraction) - cruise * remaining * (1 - fraction);
      lane.balls.forEach((ball, j) => {
        ball.d = head - (lane.balls.length - 1 - j) * spacing;
      });
    }
  }
  function swap(s) {
    if (s.phase !== "playing") return false;
    [s.current, s.next] = [s.next, s.current];
    return true;
  }
  function jump(s, to) {
    if (
      s.phase !== "playing" ||
      s.hop ||
      s.clearsUntilJump > 0 ||
      !s.pads[to] ||
      s.pad === to
    )
      return false;
    s.hop = { from: s.pad, to, age: 0, duration: 0.32 };
    s.clearsUntilJump = clearsPerJump;
    return true;
  }
  function origin(s) {
    if (!s.hop) return s.pads[s.pad];
    const h = s.hop,
      a = s.pads[h.from],
      b = s.pads[h.to],
      t = h.age / h.duration;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t - 24 * Math.sin(Math.PI * t),
    };
  }
  function fire(s, angle) {
    if (
      s.phase !== "playing" ||
      s.openingRemaining > 0 ||
      s.shot ||
      s.hop ||
      s.lanes.some((l) => l.motion)
    )
      return false;
    const launcher = origin(s);
    s.shot = {
      x: launcher.x + 14 * Math.cos(angle),
      y: launcher.y + 14 * Math.sin(angle),
      vx: Math.cos(angle) * 530,
      vy: Math.sin(angle) * 530,
      color: s.current,
      travel: 0,
    };
    s.current = s.next;
    s.next = pick(available(s), s.random);
    return true;
  }
  function match(s, index, combo) {
    const balls = s.balls,
      color = balls[index].color;
    let first = index,
      end = index + 1;
    while (first > 0 && balls[first - 1].color === color) first--;
    while (end < balls.length && balls[end].color === color) end++;
    if (end - first < 3) return;
    s.motion = { kind: "pop", first, end, combo, age: 0, duration: 0.26 };
  }
  const ease = (t) => t * t * (3 - 2 * t);
  function beadPosition(s, index) {
    const p = position(s.path, s.balls[index].d),
      motion = s.motion;
    if (motion?.kind === "insert" && motion.index === index) {
      const t = ease(motion.age / motion.duration);
      p.x = motion.x + t * (p.x - motion.x);
      p.y = motion.y + t * (p.y - motion.y);
    }
    return p;
  }
  function advanceMotion(s, dt, onPop) {
    const m = s.motion;
    const before = ease(m.age / m.duration);
    m.age = Math.min(m.duration, m.age + dt);
    const progress = ease(m.age / m.duration);
    if (m.kind === "insert" || m.kind === "recoil") {
      const delta = m.distance * (progress - before);
      for (let i = m.from; i < s.balls.length; i++) s.balls[i].d += delta;
    }
    if (m.age < m.duration) return;
    s.motion = null;
    if (m.kind === "insert") match(s, m.index, 1);
    else if (m.kind === "recoil") {
      if (s.balls[m.from].color === s.balls[m.from - 1].color)
        match(s, m.from, m.combo + 1);
    } else {
      const removed = s.balls.splice(m.first, m.end - m.first);
      onPop?.(removed, m.combo);
      if (m.first > 0 && m.first < s.balls.length) {
        const gap = s.balls[m.first].d - s.balls[m.first - 1].d - spacing;
        s.motion = {
          kind: "recoil",
          from: m.first,
          distance: -gap,
          combo: m.combo,
          age: 0,
          duration: Math.max(0.22, Math.min(0.7, gap / 290)),
        };
      }
    }
  }
  function fly(s, dt) {
    const shot = s.shot;
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.travel += dt * 530;
    let lane,
      hit = -1,
      nearest = 2 * radius;
    for (const candidate of s.lanes) {
      for (let i = 0; i < candidate.balls.length; i++) {
        const b = candidate.balls[i];
        const visible = exposure(candidate.path, b.d);
        if (!visible) continue;
        const p = position(candidate.path, b.d),
          distance = Math.hypot(shot.x - p.x, shot.y - p.y);
        if (distance < nearest && distance < radius * (1 + visible)) {
          nearest = distance;
          lane = candidate;
          hit = i;
        }
      }
    }
    if (hit >= 0) {
      const d = lane.balls[hit].d;
      const before = position(lane.path, d - radius);
      const after = position(lane.path, d + radius);
      const ahead =
        Math.hypot(shot.x - after.x, shot.y - after.y) <
        Math.hypot(shot.x - before.x, shot.y - before.y);
      const index = hit + Number(ahead);
      // Keep the tail stationary when inserting inside the train.
      const insertAt =
        index === 0
          ? Math.max(0, d - spacing)
          : lane.balls[index - 1].d + spacing;
      const push = index === 0 ? insertAt + spacing - d : spacing;
      lane.balls.splice(index, 0, { color: shot.color, d: insertAt });
      lane.motion = {
        kind: "insert",
        index,
        from: index + 1,
        distance: push,
        x: shot.x,
        y: shot.y,
        age: 0,
        duration: 0.16,
      };
      s.shot = null;
    } else if (
      shot.x < -radius ||
      shot.x > width + radius ||
      shot.y < -radius ||
      shot.y > height + radius
    )
      s.shot = null;
  }
  function advance(s, elapsed, onPop) {
    // Small steps also prevent a fast marble tunnelling through the chain.
    while (elapsed > 0 && s.phase === "playing") {
      const dt = Math.min(elapsed, 1 / 120, s.openingRemaining || Infinity);
      elapsed -= dt;
      if (s.hop) {
        s.hop.age += dt;
        if (s.hop.age >= s.hop.duration) {
          s.pad = s.hop.to;
          s.hop = null;
        }
      }
      if (s.openingRemaining > 0) {
        placeOpening(s, s.openingRemaining - dt);
        continue;
      }
      s.time += dt;
      // Apply one shared displacement so every chain rolls back together,
      // including lanes whose insertion or match animation is still running.
      const remaining = s.retreatRemaining;
      s.retreatRemaining = Math.max(0, remaining - dt);
      const retreat = remaining
        ? retreatDistance *
          (ease(remaining / retreatDuration) -
            ease(s.retreatRemaining / retreatDuration))
        : 0;
      for (const lane of s.lanes) {
        if (!lane.balls.length) continue;
        if (lane.motion)
          advanceMotion(lane, dt, (removed, combo) => {
            s.score += 10 * combo * removed.length;
            s.clearsUntilJump = Math.max(0, s.clearsUntilJump - removed.length);
            onPop?.(removed, combo);
          });
        else if (!remaining) {
          const speed =
            lane.balls.at(-1).d < 0 ? 145 : lane.speed * tide(s, lane);
          for (const b of lane.balls) b.d += speed * dt;
        }
        if (remaining) for (const b of lane.balls) b.d -= retreat;
      }
      if (s.shot) fly(s, dt);
      // A single breach pushes the other heads away from their exits.
      if (!remaining) {
        const breached = s.lanes.find(
          (l) => !l.motion && l.balls.at(-1)?.d >= l.path.length,
        );
        if (breached) {
          breached.balls.pop();
          s.clearsUntilJump = 0;
          if (--s.lives === 0) s.phase = "lost";
          else s.retreatRemaining = retreatDuration;
        }
      }
      if (s.phase === "playing" && s.lanes.every((l) => !l.balls.length))
        s.phase = s.level === levels ? "won" : "cleared";
    }
  }
  function restoreProgress(save) {
    if (Number.isSafeInteger(save) && save >= 0)
      return { version: 1, best: save, completed: 0 };
    if (
      save?.version !== 1 ||
      !Number.isSafeInteger(save.best) ||
      save.best < 0 ||
      !Number.isInteger(save.completed) ||
      save.completed < 0 ||
      save.completed > levels
    )
      return null;
    return { version: 1, best: save.best, completed: save.completed };
  }
  return {
    restoreProgress,
    width,
    height,
    radius,
    spacing,
    launcher,
    levels,
    chapters,
    stageDesign,
    exposure,
    clearsPerJump,
    maxLives,
    origin,
    jump,
    swap,
    create,
    position,
    beadPosition,
    fire,
    advance,
  };
})();
