/*! pixelpets — Copyright (c) 2026 JOhnsonKC201 (MIT). See licenses/pixelpets.txt.
 * Tennis-ball physics and art from src/overlay/play.js at commit
 * ae049807fd362efb7f633f7e26fd6acbea5dfb52, adapted to the workspace footer.
 * Self-play cadence from v0.3.0 src/renderer.js (88245a86c182ee79ef0cf999230d9d8c7d4660d5).
 */
const ballRadius = 7;
const ballOutline = 1;
const pickupDistance = 22;
const deliveryDistance = 14;

export function createDogFetch() {
  let ball = null;
  let nextVisit = 35000;
  let nextIdleVisit = 0;

  function launch(x, y, side, nudgeUntil = 0) {
    ball = {
      x,
      y,
      vx: side * (5.2 + Math.random() * 2.2),
      vy: nudgeUntil ? -1.2 : -6.4 - Math.random() * 1.6,
      phase: nudgeUntil ? "nudge" : "fly",
      nudgeUntil,
      spin: 0,
      restAt: 0,
    };
  }

  return {
    get bowing() {
      return ball?.phase === "nudge" || ball?.phase === "fly";
    },
    get carrying() {
      return ball?.phase === "carry";
    },
    get facingRight() {
      return ball?.vx > 0;
    },
    throwBall(x, y, side) {
      launch(x, y, side);
    },
    canNudge(t, lastInput) {
      const idle = t - lastInput;
      return (
        !ball &&
        idle >= 6000 &&
        (t >= nextVisit || (idle >= 7500 && t >= nextIdleVisit))
      );
    },
    nudgeBall(t, muzzleX, muzzleY, side) {
      launch(muzzleX + side * ballRadius, muzzleY, side, t + 330);
      nextVisit = t + 50000 + Math.random() * 50000;
      nextIdleVisit = t + 14000 + Math.random() * 10000;
    },
    step(t, dt, { x, floor, left, right, home }, onDelivery) {
      if (!ball) return null;
      const ground = floor - ballRadius - ballOutline;
      if (ball.phase === "nudge") {
        if (t < ball.nudgeUntil) return null;
        ball.phase = "fly";
      }
      if (ball.phase === "fly") {
        const step = Math.min(dt, 32) / 16;
        ball.spin += 0.4 * step;
        ball.vy += 0.62 * step;
        ball.x += ball.vx * step;
        ball.y += ball.vy * step;
        if (ball.y >= ground) {
          ball.y = ground;
          if (Math.abs(ball.vy) > 1.6) {
            ball.vy = -ball.vy * 0.46;
            ball.vx *= 0.72;
          } else {
            ball.phase = "rest";
            ball.restAt = t;
          }
        }
        const bounded = Math.min(right, Math.max(left, ball.x));
        if (bounded !== ball.x) ball.vx *= -0.5;
        ball.x = bounded;
        return null;
      }
      if (ball.phase === "carry") {
        if (Math.abs(x - home) > deliveryDistance) return home;
        ball.phase = "delivered";
        ball.restAt = t;
        ball.x = x + ballRadius * 2;
        ball.y = ground;
        onDelivery();
        return home;
      }
      if (ball.phase === "delivered") {
        if (t - ball.restAt > 45000) ball = null;
        return null;
      }
      ball.x = Math.min(right, Math.max(left, ball.x));
      if (Math.abs(x - ball.x) > pickupDistance) return ball.x;
      ball.phase = "carry";
      return home;
    },
    draw(ctx, muzzleX, muzzleY) {
      if (!ball) return;
      const carried = ball.phase === "carry";
      const x = Math.round(carried ? muzzleX : ball.x);
      const y = Math.round(carried ? muzzleY : ball.y);
      ctx.save();
      ctx.fillStyle = "#3f4a1e";
      ctx.beginPath();
      ctx.arc(x, y, ballRadius + ballOutline, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d8e84a";
      ctx.beginPath();
      ctx.arc(x, y, ballRadius, 0, Math.PI * 2);
      ctx.fill();
      const seam = Math.cos(ball.spin) * 3;
      ctx.strokeStyle = "#f4f7dd";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x - seam, y, ballRadius - 0.6, -1.1, 1.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + seam, y, ballRadius - 0.6, Math.PI - 1.1, Math.PI + 1.1);
      ctx.stroke();
      ctx.restore();
    },
  };
}
