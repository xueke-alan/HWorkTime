"use strict";
WorkTimeApp.games.billiardsAi = (() => {
  const R = WorkTimeApp.games.billiardsRules;
  const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  function clearPath(P, balls, a, b, ignore) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = dx * dx + dy * dy;
    return balls.every((ball) => {
      if (!ball.id || ball.id === ignore) return true;
      const t = Math.min(
        1,
        Math.max(0, ((ball.x - a.x) * dx + (ball.y - a.y) * dy) / (len || 1)),
      );
      return (
        Math.hypot(a.x + t * dx - ball.x, a.y + t * dy - ball.y) > 2 * P.radius
      );
    });
  }
  function choose(s) {
    const P = WorkTimeApp.games.billiardsPhysics.forVariant(s.variant);
    const legal = R.targets(s),
      cue = s.balls.find((b) => !b.id),
      targets = s.balls.filter((b) => legal.includes(b.id));
    const base = {
      angle: angleTo(cue, targets[0]),
      power: 90,
      color: targets[0].id,
      pocket: 0,
      place: null,
    };
    if (s.opening && s.variant !== "snooker") return { ...base, power: 100 };
    let best = null,
      bestScore = -Infinity;
    for (const target of targets) {
      for (const { id: pocket, cx, cy, nx, ny } of P.profiles) {
        const x = cx + nx * P.slopeDepth,
          y = cy + ny * P.slopeDepth;
        const hole = { x, y },
          toPocket = P.distance(target, hole);
        const dx = (x - target.x) / toPocket,
          dy = (y - target.y) / toPocket;
        const ghost = {
          x: target.x - 2 * P.radius * dx,
          y: target.y - 2 * P.radius * dy,
        };
        if (
          ghost.x < P.radius ||
          ghost.x > P.width - P.radius ||
          ghost.y < P.radius ||
          ghost.y > P.height - P.radius ||
          P.traceBoundary(target.x, target.y, dx, dy).pocket !== pocket ||
          !clearPath(P, s.balls, target, hole, target.id)
        )
          continue;
        const origins = [cue];
        if (s.hand) {
          for (const gap of [48, 86, 140]) {
            const place = { x: ghost.x - gap * dx, y: ghost.y - gap * dy };
            if (R.canPlace(s, place.x, place.y)) origins.push(place);
          }
        }
        for (const origin of origins) {
          const length = P.distance(origin, ghost);
          const alignment =
            ((ghost.x - origin.x) * dx + (ghost.y - origin.y) * dy) /
            (length || 1);
          if (
            alignment < 0.34 ||
            !clearPath(P, s.balls, origin, ghost, target.id)
          )
            continue;
          const score =
            alignment * 250 -
            toPocket * 0.25 -
            length * 0.16 +
            (s.stage === "color" ? target.id - 14 : 0);
          if (score <= bestScore) continue;
          const arrival = Math.sqrt(2 * 130 * (toPocket + 45)) / alignment;
          const power = Math.min(
            100,
            Math.max(18, Math.sqrt(arrival * arrival + 2 * 160 * length) / 10),
          );
          bestScore = score;
          best = {
            angle: angleTo(origin, ghost),
            power,
            pocket,
            color: target.id,
            place: origin === cue ? null : origin,
          };
        }
      }
    }
    if (best) return best;
    // Test direct and one-cushion escapes with the same collision engine as play.
    let safety = -Infinity;
    for (const b of targets) {
      // A fine cut breaks the centre-line symmetry when neither player has an open pocket.
      const cut = angleTo(cue, b) + Math.PI / 2;
      const thin = {
        x: b.x + P.radius * Math.cos(cut),
        y: b.y + P.radius * Math.sin(cut),
      };
      for (const point of [
        thin,
        b,
        { x: 2 * P.radius - b.x, y: b.y },
        { x: 2 * (P.width - P.radius) - b.x, y: b.y },
        { x: b.x, y: 2 * P.radius - b.y },
        { x: b.x, y: 2 * (P.height - P.radius) - b.y },
      ]) {
        const angle = angleTo(cue, point),
          power = Math.min(92, Math.max(42, P.distance(cue, point) / 13 + 34));
        const sim = P.start(s.balls, angle, power);
        // Once first contact is known we can rank escapes without simulating the remaining roll.
        for (let i = 0; i < 95 && !sim.done && sim.log.first === null; i++)
          P.advance(sim, 1 / 60);
        const score =
          (legal.includes(sim.log.first) ? 2000 : 0) - P.distance(cue, point);
        if (score > safety) {
          safety = score;
          best = {
            ...base,
            angle,
            power,
            color: legal.includes(sim.log.first) ? sim.log.first : b.id,
          };
        }
        if (legal.includes(sim.log.first) && (point === thin || point === b))
          return best;
      }
    }
    return best || base;
  }
  return { choose };
})();
