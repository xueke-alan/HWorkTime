"use strict";
WorkTimeApp.games.billiardsPhysics = (() => {
  // Millimetres between cushion noses. WPA recommended equipment §§5, 9, 16;
  // WPBSA rulebook §1. Snooker pocket cuts are a gameplay approximation of a template.
  function table(lengthMM, widthMM, ballMM, cornerMM, sideMM, rounded = false) {
    const width = 800,
      unit = width / lengthMM,
      height = widthMM * unit,
      radius = (ballMM * unit) / 2,
      step = 1 / 240;
    const cornerMouth = cornerMM * unit,
      sideMouth = sideMM * unit,
      cornerCut = cornerMouth / Math.SQRT2,
      sideCut = sideMouth / 2;
    const mouths = [
      cornerMouth,
      sideMouth,
      cornerMouth,
      cornerMouth,
      sideMouth,
      cornerMouth,
    ];
    const baulk = 737 * unit,
      dRadius = 292 * unit;
    const cornersAndSides = [
      [0, 0],
      [width / 2, 0],
      [width, 0],
      [0, height],
      [width / 2, height],
      [width, height],
    ];
    const rails = [
      [cornerCut, 0, width / 2 - sideCut, 0],
      [width / 2 + sideCut, 0, width - cornerCut, 0],
      [cornerCut, height, width / 2 - sideCut, height],
      [width / 2 + sideCut, height, width - cornerCut, height],
      [0, cornerCut, 0, height - cornerCut],
      [width, cornerCut, width, height - cornerCut],
    ];
    // Depth is measured outwards from the line between the two cushion noses.
    const slopeDepth = radius,
      slopeAcceleration = 1200 * unit;
    function segment([ax, ay], [bx, by]) {
      const length = Math.hypot(bx - ax, by - ay);
      return {
        ax,
        ay,
        bx,
        by,
        length,
        tx: (bx - ax) / length,
        ty: (by - ay) / length,
      };
    }
    const cushions = rails.map(([ax, ay, bx, by]) =>
      segment([ax, ay], [bx, by]),
    );
    const profiles = cornersAndSides.map(([x, y], id) => {
      const side = id % 3 === 1,
        half = mouths[id] / 2;
      const nx = side ? 0 : Math.sign(x - width / 2) * Math.SQRT1_2;
      const ny = Math.sign(y - height / 2) * (side ? 1 : Math.SQRT1_2);
      const cx = x - nx * (side ? 0 : half),
        cy = y - ny * (side ? 0 : half);
      const point = (across, depth) => [
        cx + ny * across + nx * depth,
        cy - nx * across + ny * depth,
      ];
      const jaws = [-1, 1].map((sign) => {
        const lip = point(sign * half, 0),
          end = point(sign * (half - 0.4 * radius), slopeDepth);
        if (!rounded) return [lip, end];
        // A quadratic facing starts tangent to the adjoining straight cushion.
        const horizontal =
          Math.min(Math.abs(lip[1]), Math.abs(lip[1] - height)) < 1e-8;
        const bend = [
          lip[0] + (horizontal ? Math.sign(cx - lip[0]) * 0.55 * radius : 0),
          lip[1] + (horizontal ? 0 : Math.sign(cy - lip[1]) * 0.55 * radius),
        ];
        return Array.from({ length: 7 }, (_, i) => {
          const t = i / 6;
          return lip.map(
            (v, k) =>
              (1 - t) ** 2 * v + 2 * (1 - t) * t * bend[k] + t * t * end[k],
          );
        });
      });
      const faces = jaws.flatMap((jaw) =>
        jaw.slice(1).map((p, i) => segment(jaw[i], p)),
      );
      return {
        id,
        cx,
        cy,
        nx,
        ny,
        half,
        jaws,
        faces,
        well: point(0, 1.65 * radius),
      };
    });
    const pockets = profiles.map((p) => p.well);
    const boundaries = cushions.concat(profiles.flatMap((p) => p.faces));
    function nearbyPocket(x, y) {
      const bottom = y > height / 2;
      if ((bottom ? height - y : y) > cornerCut + 2 * radius) return null;
      const column = x < width / 4 ? 0 : x > (3 * width) / 4 ? 2 : 1;
      const p = profiles[(bottom ? 3 : 0) + column];
      return Math.abs(x - p.cx) <= p.half + 2 * radius ? p : null;
    }
    function depthAt(p, x, y) {
      return (x - p.cx) * p.nx + (y - p.cy) * p.ny;
    }
    function onSlope(p, x, y) {
      return (
        p &&
        depthAt(p, x, y) >= 0 &&
        Math.abs((x - p.cx) * p.ny - (y - p.cy) * p.nx) <= p.half
      );
    }
    function nearRails(x, y) {
      return (
        x < radius || x > width - radius || y < radius || y > height - radius
      );
    }
    // Loading an existing checkpoint preserves every formerly legal flat-table lie.
    // New placements additionally need clearance from the pocket facings.
    function playable(x, y, tolerance = 0) {
      return (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        x >= 0 &&
        x <= width &&
        y >= 0 &&
        y <= height &&
        !onSlope(nearbyPocket(x, y), x, y) &&
        (!nearRails(x, y) ||
          cushions.every(
            (wall) =>
              Math.hypot(...wallOffset(x, y, wall)) >= radius - tolerance,
          ))
      );
    }
    const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    function wallOffset(x, y, wall) {
      const along = Math.max(
        0,
        Math.min(
          wall.length,
          (x - wall.ax) * wall.tx + (y - wall.ay) * wall.ty,
        ),
      );
      return [x - wall.ax - along * wall.tx, y - wall.ay - along * wall.ty];
    }
    function fits(balls, id, x, y) {
      const profile = nearbyPocket(x, y);
      return (
        playable(x, y) &&
        (!profile ||
          profile.faces.every(
            (w) => Math.hypot(...wallOffset(x, y, w)) >= radius,
          )) &&
        balls.every(
          (b) => b.id === id || Math.hypot(b.x - x, b.y - y) >= 2 * radius,
        )
      );
    }
    function start(balls, angle, power, onImpact, poses) {
      const speed = Math.max(0, Math.min(100, power)) * 11;
      return {
        balls: balls.map((b) => ({
          ...b,
          ...(poses ? { pose: (poses.get(b.id) || [1, 0, 0, 0]).slice() } : {}),
          vx: b.id === 0 ? Math.cos(angle) * speed : 0,
          vy: b.id === 0 ? Math.sin(angle) * speed : 0,
        })),
        log: { first: null, rails: [], drops: [], banks: [] },
        ticks: 0,
        remainder: 0,
        done: false,
        onImpact,
      };
    }
    function rebound(b, walls, sim) {
      let impact = 0;
      let contacts = 0;
      for (const [i, wall] of walls.entries()) {
        const [dx, dy] = wallOffset(b.x, b.y, wall),
          d = Math.hypot(dx, dy);
        const bit = 1 << i;
        if (sim && d <= radius + 1e-7) contacts |= (b.railContacts || 0) & bit;
        if (d >= radius || !d) continue;
        const nx = dx / d,
          ny = dy / d,
          closing = -(b.vx * nx + b.vy * ny);
        b.x += nx * (radius - d);
        b.y += ny * (radius - d);
        if (closing <= 0) continue;
        if (sim && !(contacts & bit)) {
          const along = (b.x - wall.ax) * wall.tx + (b.y - wall.ay) * wall.ty;
          if (along > 1e-7 && along < wall.length - 1e-7) {
            sim.log.banks.push({ id: b.id, rail: i, tick: sim.ticks });
            contacts |= bit;
          }
        }
        b.vx += 1.83 * closing * nx;
        b.vy += 1.83 * closing * ny;
        impact = Math.max(impact, closing);
      }
      if (sim) b.railContacts = contacts;
      return impact;
    }
    function tick(sim) {
      const { balls, log } = sim;
      sim.ticks++;
      for (const b of balls) {
        const startPocket = nearbyPocket(b.x, b.y);
        if (onSlope(startPocket, b.x, b.y)) {
          b.vx += startPocket.nx * slopeAcceleration * step;
          b.vy += startPocket.ny * slopeAcceleration * step;
        }
        b.x += b.vx * step;
        b.y += b.vy * step;
        if (b.pose && (b.vx || b.vy)) {
          const speed = Math.hypot(b.vx, b.vy),
            half = (speed * step) / (2 * radius);
          const k = Math.sin(half) / speed,
            a = Math.cos(half),
            u = -b.vy * k,
            v = b.vx * k;
          const [w, x, y, z] = b.pose;
          b.pose = [
            a * w - u * x - v * y,
            a * x + u * w + v * z,
            a * y + v * w - u * z,
            a * z + u * y - v * x,
          ];
        }
        let normalSpeed = 0;
        if (nearRails(b.x, b.y) || b.railContacts)
          normalSpeed = rebound(b, cushions, sim);
        const profile = nearbyPocket(b.x, b.y);
        if (profile)
          normalSpeed = Math.max(normalSpeed, rebound(b, profile.faces));
        if (normalSpeed && log.first !== null && !log.rails.includes(b.id))
          log.rails.push(b.id);
        if (normalSpeed > 8) sim.onImpact?.("rail", normalSpeed, b);
        if (
          onSlope(profile, b.x, b.y) &&
          depthAt(profile, b.x, b.y) >= slopeDepth
        ) {
          const pocket = profile.id;
          sim.onImpact?.("pocket", Math.hypot(b.vx, b.vy), b, pocket);
          log.drops.push({
            id: b.id,
            pocket,
            afterContact: log.first !== null,
          });
          b.down = true;
        }
      }
      if (balls.some((b) => b.down)) sim.balls = balls.filter((b) => !b.down);
      for (let i = 0; i < sim.balls.length; i++) {
        const a = sim.balls[i];
        for (let j = i + 1; j < sim.balls.length; j++) {
          const b = sim.balls[j],
            dx = b.x - a.x,
            dy = b.y - a.y,
            d = Math.hypot(dx, dy);
          if (d >= 2 * radius) continue;
          const nx = d ? dx / d : 1,
            ny = d ? dy / d : 0,
            shift = (2 * radius - d) / 2;
          a.x -= nx * shift;
          a.y -= ny * shift;
          b.x += nx * shift;
          b.y += ny * shift;
          const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (approach <= 0) continue;
          if (approach > 8) sim.onImpact?.("ball", approach, b);
          if (log.first === null && (a.id === 0 || b.id === 0))
            log.first = a.id || b.id;
          const impulse = approach * 0.985;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
        }
      }
      sim.done = true;
      for (const b of sim.balls) {
        const speed = Math.hypot(b.vx, b.vy);
        if (speed < 1.5 && !onSlope(nearbyPocket(b.x, b.y), b.x, b.y)) {
          b.vx = 0;
          b.vy = 0;
          continue;
        }
        const factor = speed
          ? Math.max(0, 1 - ((92 + 0.24 * speed) * step) / speed)
          : 0;
        b.vx *= factor;
        b.vy *= factor;
        sim.done = false;
      }
    }
    function advance(sim, seconds) {
      sim.remainder += seconds;
      while (!sim.done && sim.remainder + 1e-12 >= step) {
        sim.remainder -= step;
        tick(sim);
      }
    }
    function rayCircle(x, y, dx, dy, r) {
      const along = x * dx + y * dy,
        across = x * dy - y * dx;
      return along > 0 && Math.abs(across) <= r
        ? Math.max(0, along - Math.sqrt(Math.max(0, r * r - across * across)))
        : Infinity;
    }
    // Trace the centre of a finite-radius ball against the same cushion faces and fall lines as play.
    function traceBoundary(x, y, dx, dy) {
      let length = Infinity,
        pocket = null;
      for (const wall of boundaries) {
        const normalSpeed = -wall.ty * dx + wall.tx * dy;
        if (Math.abs(normalSpeed) > 1e-10) {
          const offset = -(x - wall.ax) * wall.ty + (y - wall.ay) * wall.tx;
          const t = (-Math.sign(normalSpeed) * radius - offset) / normalSpeed;
          const along =
            (x + t * dx - wall.ax) * wall.tx + (y + t * dy - wall.ay) * wall.ty;
          if (t >= 0 && along >= 0 && along <= wall.length)
            length = Math.min(length, t);
        }
        length = Math.min(
          length,
          rayCircle(wall.ax - x, wall.ay - y, dx, dy, radius),
          rayCircle(wall.bx - x, wall.by - y, dx, dy, radius),
        );
      }
      for (const p of profiles) {
        const outward = dx * p.nx + dy * p.ny;
        if (outward <= 0) continue;
        const t = (slopeDepth - depthAt(p, x, y)) / outward;
        if (
          t >= 0 &&
          t < length &&
          Math.abs((x + t * dx - p.cx) * p.ny - (y + t * dy - p.cy) * p.nx) <=
            p.half
        ) {
          length = t;
          pocket = p.id;
        }
      }
      return { length, pocket };
    }
    function traceBall(balls, origin, dx, dy) {
      let { length } = traceBoundary(origin.x, origin.y, dx, dy);
      let ball = null;
      for (const b of balls) {
        if (b.id === origin.id) continue;
        const near = rayCircle(
          b.x - origin.x,
          b.y - origin.y,
          dx,
          dy,
          2 * radius,
        );
        if (near < length) {
          length = near;
          ball = b;
        }
      }
      return { length, ball };
    }
    function aim(balls, angle) {
      const cue = balls.find((b) => b.id === 0),
        dx = Math.cos(angle),
        dy = Math.sin(angle);
      const { length, ball } = traceBall(balls, cue, dx, dy);
      let objectPath = null;
      if (ball) {
        // A stationary ball leaves the collision along the line between the centres.
        const x = ball.x - (cue.x + length * dx),
          y = ball.y - (cue.y + length * dy),
          separation = Math.hypot(x, y);
        if (x * dx + y * dy > 1e-7) {
          const nx = x / separation,
            ny = y / separation;
          objectPath = {
            x: ball.x,
            y: ball.y,
            dx: nx,
            dy: ny,
            length: traceBall(balls, ball, nx, ny).length,
          };
        }
      }
      return { length, id: ball?.id ?? null, objectPath };
    }
    return {
      width,
      height,
      radius,
      mouths,
      profiles,
      slopeDepth,
      rails,
      cornerCut,
      sideCut,
      unit,
      baulk,
      dRadius,
      playable,
      pockets,
      step,
      distance,
      fits,
      traceBoundary,
      start,
      advance,
      aim,
    };
  }
  const pool = table(2540, 1270, 57.15, 114.3, 127);
  const snooker = table(3569, 1778, 52.5, 89, 105, true);
  return {
    ...pool,
    forVariant: (variant) => (variant === "snooker" ? snooker : pool),
  };
})();
