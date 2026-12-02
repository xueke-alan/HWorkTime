"use strict";
WorkTimeApp.games.breakoutRules = (() => {
  const width = 420,
    height = 480,
    radius = 6,
    paddleY = 439;
  const brickWidth = 41,
    brickHeight = 16;
  const layouts = [
    ["########", "########", "########", "########"],
    ["#......#", "##....##", "###..###", ".######.", "..####..", "...##..."],
    [
      "..####..",
      ".######.",
      "###..###",
      "##.##.##",
      "###..###",
      ".######.",
      "..####..",
    ],
  ];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function loadLevel(state) {
    state.bricks = [];
    layouts[state.level - 1].forEach((row, y) => {
      [...row].forEach((cell, x) => {
        if (cell === "#")
          state.bricks.push({
            x: 25 + x * 47,
            y: 43 + y * 23,
            tone: (y + state.level - 1) % 5,
          });
      });
    });
    state.paddleWidth = 86 - (state.level - 1) * 6;
    serve(state);
  }
  function serve(state) {
    state.phase = "ready";
    state.paddle = state.x = width / 2;
    state.y = paddleY - radius - 1;
    state.vx = state.vy = 0;
  }
  function create() {
    const state = { level: 1, score: 0, lives: 3 };
    loadLevel(state);
    return state;
  }
  function move(state, x) {
    state.paddle = clamp(
      x,
      state.paddleWidth / 2,
      width - state.paddleWidth / 2,
    );
    if (state.phase === "ready") state.x = state.paddle;
  }
  function speed(state) {
    return 240 + (state.level - 1) * 36;
  }
  function launch(state) {
    if (state.phase !== "ready") return;
    const angle = state.paddle > width / 2 ? -0.32 : 0.32;
    state.vx = speed(state) * Math.sin(angle);
    state.vy = -speed(state) * Math.cos(angle);
    state.phase = "playing";
  }
  function nextLevel(state) {
    if (state.phase !== "cleared") return;
    state.level++;
    loadLevel(state);
  }
  // Use the closest point on the rectangle to distinguish a face from a corner.
  function hitBrick(state, brick) {
    const dx = state.x - clamp(state.x, brick.x, brick.x + brickWidth);
    const dy = state.y - clamp(state.y, brick.y, brick.y + brickHeight);
    const distance = Math.hypot(dx, dy);
    if (distance >= radius || distance === 0) return false;
    const nx = dx / distance,
      ny = dy / distance;
    const alongNormal = state.vx * nx + state.vy * ny;
    if (alongNormal >= 0) return false;
    state.x += nx * (radius - distance);
    state.y += ny * (radius - distance);
    state.vx -= 2 * alongNormal * nx;
    state.vy -= 2 * alongNormal * ny;
    // A grazing corner can otherwise produce a nearly horizontal orbit.
    const v = speed(state);
    if (Math.abs(state.vy) < v * 0.22) {
      state.vy = (Math.sign(state.vy) || -1) * v * 0.22;
      state.vx = Math.sign(state.vx) * Math.sqrt(v * v - state.vy * state.vy);
    }
    return true;
  }
  function advance(state, seconds, onHit) {
    if (state.phase !== "playing") return;
    // Bound both catch-up time and travel per step on slow displays.
    const dt = clamp(seconds, 0, 0.06);
    const steps = Math.ceil(dt * 180);
    for (let n = 0; n < steps && state.phase === "playing"; n++) {
      const oldX = state.x,
        oldY = state.y;
      state.x += (state.vx * dt) / steps;
      state.y += (state.vy * dt) / steps;
      if (state.x < radius || state.x > width - radius) {
        state.x = clamp(state.x, radius, width - radius);
        state.vx =
          state.x === radius ? Math.abs(state.vx) : -Math.abs(state.vx);
      }
      if (state.y < radius) {
        state.y = radius;
        state.vy = Math.abs(state.vy);
      }
      if (
        state.vy > 0 &&
        oldY + radius <= paddleY &&
        state.y + radius >= paddleY
      ) {
        const at =
          oldX +
          ((state.x - oldX) * (paddleY - radius - oldY)) / (state.y - oldY);
        const offset = (at - state.paddle) / (state.paddleWidth / 2);
        if (
          Math.abs(at - state.paddle) <=
          state.paddleWidth / 2 + radius * 0.6
        ) {
          const angle = (clamp(offset, -1, 1) * Math.PI) / 3;
          state.vx = speed(state) * Math.sin(angle);
          state.vy = -speed(state) * Math.cos(angle);
          state.y = paddleY - radius;
        }
      }
      const hit = state.bricks.findIndex((brick) => hitBrick(state, brick));
      if (hit !== -1) {
        const [brick] = state.bricks.splice(hit, 1);
        state.score += 10;
        onHit?.(brick);
        if (!state.bricks.length)
          state.phase = state.level === layouts.length ? "won" : "cleared";
      } else if (state.y - radius > height) {
        state.lives--;
        if (state.lives) serve(state);
        else state.phase = "lost";
      }
    }
  }
  return {
    width,
    height,
    radius,
    paddleY,
    brickWidth,
    brickHeight,
    levels: layouts.length,
    create,
    move,
    launch,
    nextLevel,
    advance,
  };
})();
