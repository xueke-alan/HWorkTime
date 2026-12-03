"use strict";
WorkTimeApp.games.billiardsTable = (() => {
  const P = WorkTimeApp.games.billiardsPhysics,
    fadeDuration = 0.2,
    objectGuideLength = 56,
    rim = 36,
    width = P.width + 2 * rim,
    height = P.height + 2 * rim;
  const pool = [
    "#f8f5e9",
    "#eab338",
    "#3157a4",
    "#c94641",
    "#78569b",
    "#d78027",
    "#327460",
    "#92453b",
    "#202828",
  ];
  const colors = [
    "#f5c54b",
    "#308667",
    "#965735",
    "#427cc3",
    "#e88f9d",
    "#202828",
  ];
  const backgrounds = new WeakMap();
  function circle(ctx, x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  function line(ctx, x, y, x2, y2, color, stroke = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = stroke;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function drawAimLine(ctx, x, y, dx, dy, length, offset = 0) {
    if (length <= offset) return;
    const endX = x + dx * length,
      endY = y + dy * length;
    const startX = x + dx * offset,
      startY = y + dy * offset;
    line(ctx, startX, startY, endX, endY, "#37584a88", 2.4);
    line(ctx, startX, startY, endX, endY, "#fff7d9bd", 2);
  }
  function polygon(ctx, points, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  function pocketRim(ctx, profile, radius) {
    const [left, right] = profile.jaws;
    const a = left.at(-1),
      b = right.at(-1),
      reach = 1.9 * radius;
    ctx.beginPath();
    ctx.moveTo(...b);
    ctx.bezierCurveTo(
      b[0] + profile.nx * reach,
      b[1] + profile.ny * reach,
      a[0] + profile.nx * reach,
      a[1] + profile.ny * reach,
      ...a,
    );
  }
  function background(canvas, snooker) {
    const P = WorkTimeApp.games.billiardsPhysics.forVariant(
      snooker ? "snooker" : "eight",
    );
    let cached = backgrounds.get(canvas);
    if (cached?.snooker === snooker && cached.layer.width === canvas.width)
      return cached.layer;
    const layer = document.createElement("canvas");
    layer.width = canvas.width;
    layer.height = canvas.height;
    const ctx = layer.getContext("2d"),
      scale = layer.width / width;
    ctx.setTransform(
      scale,
      0,
      0,
      scale,
      rim * scale,
      ((height - P.height) / 2) * scale,
    );
    const gradient = (from, to) => {
      const g = ctx.createLinearGradient(0, 0, 260, 400);
      g.addColorStop(0, from);
      g.addColorStop(1, to);
      return g;
    };
    function rect(x, y, w, h, r, fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    }
    // Fill through the edges. The canvas element clips the frame and its shadow
    // to the same rounded silhouette at every display size.
    const frameTop = -(height - P.height) / 2;
    ctx.fillStyle = "#826b53";
    ctx.fillRect(-rim, frameTop, width, height);
    rect(
      -rim + 2,
      frameTop + 2,
      width - 4,
      height - 4,
      18,
      gradient("#efdcc0", "#cdaa82"),
    );
    rect(
      -12,
      -12,
      P.width + 24,
      P.height + 24,
      8,
      gradient("#a9c9b5", "#729781"),
    );
    rect(0, 0, P.width, P.height, 2, gradient("#c3dfc8", "#a4c9b4"));
    // A restrained weave, cached at canvas resolution.
    ctx.fillStyle = "#536a5e0c";
    for (let y = 1; y < P.height; y += 4)
      for (let x = y % 8; x < P.width; x += 8) ctx.fillRect(x, y, 1.8, 0.7);
    for (const [ax, ay, bx, by] of P.rails) {
      const horizontal = ay === by,
        ox = horizontal ? 0 : ax === 0 ? -10 : 10,
        oy = horizontal ? (ay === 0 ? -10 : 10) : 0;
      polygon(
        ctx,
        [
          [ax, ay],
          [bx, by],
          [bx + ox, by + oy],
          [ax + ox, ay + oy],
        ],
        gradient("#8bad95", "#638c78"),
      );
      line(ctx, ax, ay, bx, by, "#587d6c", 1);
    }
    function sight(x, y) {
      polygon(
        ctx,
        [
          [x, y - 2.5],
          [x + 1.7, y],
          [x, y + 2.5],
          [x - 1.7, y],
        ],
        "#785e45",
      );
    }
    for (const x of [100, 200, 300, 500, 600, 700])
      for (const y of [-29.5, P.height + 29.5]) sight(x, y);
    for (const x of [-29.5, 829.5])
      for (const y of [P.height / 4, P.height / 2, (3 * P.height) / 4])
        sight(x, y);
    if (snooker) {
      line(ctx, P.baulk, 0, P.baulk, P.height, "#56786588");
      ctx.beginPath();
      ctx.arc(P.baulk, P.height / 2, P.dRadius, Math.PI / 2, Math.PI * 1.5);
      ctx.stroke();
    }
    for (const profile of P.profiles) {
      const { cx, cy, nx, ny, jaws, faces } = profile;
      const [left, right] = jaws;
      const slope = ctx.createLinearGradient(
        cx,
        cy,
        cx + nx * P.slopeDepth,
        cy + ny * P.slopeDepth,
      );
      slope.addColorStop(0, "#9bbcaa");
      slope.addColorStop(0.6, "#668777");
      slope.addColorStop(1, "#344f42");
      polygon(ctx, [...left, ...right.slice().reverse()], slope);
      pocketRim(ctx, profile, P.radius);
      ctx.closePath();
      ctx.fillStyle = "#1b3027";
      ctx.fill();
      for (const wall of faces)
        line(ctx, wall.ax, wall.ay, wall.bx, wall.by, "#567765", 1.2);
    }
    backgrounds.set(canvas, { layer, snooker });
    return layer;
  }
  function draw(canvas, s, sim, view) {
    const P = WorkTimeApp.games.billiardsPhysics.forVariant(s.variant);
    const ctx = canvas.getContext("2d"),
      scale = canvas.width / width,
      snooker = s.variant === "snooker";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(background(canvas, snooker), 0, 0);
    ctx.setTransform(
      scale,
      0,
      0,
      scale,
      rim * scale,
      ((height - P.height) / 2) * scale,
    );
    if (view.route) {
      ctx.save();
      ctx.lineCap = "round";
      view.route.forEach((rail, index) => {
        const [x1, y1, x2, y2] = P.rails[rail];
        line(ctx, x1, y1, x2, y2, "#305844", 4);
        line(ctx, x1, y1, x2, y2, "#ffdc86", 2);
        if (view.route.length === 1) return;
        const x = (x1 + x2) / 2 + (x1 === x2 ? (x1 === 0 ? -14 : 14) : 0);
        const y = (y1 + y2) / 2 + (y1 === y2 ? (y1 === 0 ? -14 : 14) : 0);
        circle(ctx, x, y, 8, "#305844");
        ctx.fillStyle = "#ffedba";
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(index + 1), x, y);
      });
      ctx.restore();
    }
    if (view.pocketHint) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffdc86";
      pocketRim(ctx, P.profiles[view.pocket], P.radius);
      ctx.stroke();
      if (view.pocketHint === "choose") {
        ctx.font = "bold 14px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const [i, [x, y]] of P.pockets.entries()) {
          ctx.fillStyle = i === view.pocket ? "#ffdc86" : "#edf2ea";
          ctx.fillText(String(i + 1), x, y);
        }
      }
      ctx.restore();
    }
    const balls = sim ? sim.balls : s.balls;
    const cue = balls.find((b) => !b.id);
    if (view.aim && cue) {
      const { angle } = view;
      const { length, objectPath } = P.aim(balls, angle);
      ctx.setLineDash([5, 5]);
      drawAimLine(ctx, cue.x, cue.y, Math.cos(angle), Math.sin(angle), length);
      if (objectPath) {
        ctx.setLineDash([3, 4]);
        const { x, y, dx, dy, length } = objectPath;
        drawAimLine(
          ctx,
          x,
          y,
          dx,
          dy,
          Math.min(length, P.radius + objectGuideLength),
          P.radius,
        );
      }
      ctx.setLineDash([]);
    }
    if (view.charging && cue) {
      const ring = P.radius + 6,
        start = view.angle + Math.PI * 0.2,
        sweep = Math.PI * 1.6;
      ctx.save();
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(cue.x, cue.y, ring, start, start + sweep);
      ctx.strokeStyle = "#183e35a6";
      ctx.lineWidth = 3.6;
      ctx.stroke();
      if (view.power > 0) {
        ctx.beginPath();
        ctx.arc(cue.x, cue.y, ring, start, start + (sweep * view.power) / 100);
        ctx.strokeStyle = view.power > 78 ? "#ffce70" : "#e0ffbe";
        ctx.lineWidth = 2.3;
        ctx.stroke();
      }
      ctx.restore();
    }
    function ball(b, highlight) {
      const { id, x, y } = b,
        striped = !snooker && id > 8,
        r = P.radius;
      const tint = !id
        ? pool[0]
        : snooker
          ? id < 16
            ? "#ca3934"
            : colors[id - 16]
          : pool[striped ? id - 8 : id];
      const [w, i, j, k] = b.pose || view.poses?.get(id) || [1, 0, 0, 0];
      // Columns of the body's rotation matrix. Lighting stays in table space.
      const u = [
        1 - 2 * (j * j + k * k),
        2 * (i * j + w * k),
        2 * (i * k - w * j),
      ];
      const v = [
        2 * (i * j - w * k),
        1 - 2 * (i * i + k * k),
        2 * (j * k + w * i),
      ];
      const n = [
        2 * (i * k + w * j),
        2 * (j * k - w * i),
        1 - 2 * (i * i + j * j),
      ];
      if (highlight) circle(ctx, x, y, r + 2, "#e9c669");
      circle(ctx, x + 0.8, y + 1.4, r + 0.45, "#38534655");
      circle(ctx, x, y, r, "#596354");
      circle(ctx, x, y, r - 0.25, striped ? "#fff8e9" : tint);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(r, r);
      ctx.beginPath();
      ctx.arc(0, 0, 0.98, 0, Math.PI * 2);
      ctx.clip();
      if (striped) {
        // Project the visible portions of a band around the sphere.
        ctx.beginPath();
        const point = (t, latitude) => {
          const span = Math.sqrt(1 - latitude * latitude),
            a = Math.cos(t) * span,
            b = Math.sin(t) * span;
          return [
            u[0] * a + n[0] * b + v[0] * latitude,
            u[1] * a + n[1] * b + v[1] * latitude,
            u[2] * a + n[2] * b + v[2] * latitude,
          ];
        };
        for (const [lo, hi] of [
          [-0.55, 0],
          [0, 0.55],
        ]) {
          let left = point(0, lo),
            right = point(0, hi);
          for (let m = 1; m <= 32; m++) {
            const t = (m * Math.PI) / 16,
              ln = point(t, lo),
              rn = point(t, hi);
            const face = [left, ln, rn, right],
              visible = [];
            for (let q = 0; q < 4; q++) {
              const a = face[q],
                b = face[(q + 1) % 4];
              if (a[2] >= 0) visible.push(a);
              if (a[2] >= 0 !== b[2] >= 0) {
                const f = a[2] / (a[2] - b[2]);
                visible.push([
                  a[0] + f * (b[0] - a[0]),
                  a[1] + f * (b[1] - a[1]),
                ]);
              }
            }
            if (visible.length) {
              ctx.moveTo(visible[0][0], visible[0][1]);
              for (const pt of visible.slice(1)) ctx.lineTo(pt[0], pt[1]);
              ctx.closePath();
            }
            left = ln;
            right = rn;
          }
        }
        ctx.fillStyle = tint;
        ctx.fill();
      }
      const sign = n[2] >= 0 ? 1 : -1;
      ctx.save();
      ctx.transform(
        sign * u[0],
        sign * u[1],
        v[0],
        v[1],
        sign * n[0] * 0.84,
        sign * n[1] * 0.84,
      );
      if (id && !snooker) {
        circle(ctx, 0, 0, 0.59, "#fffaf0");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#1f2823";
        ctx.font = "bold 1px sans-serif";
        ctx.fillText(String(id), 0, 0.045);
      } else {
        circle(
          ctx,
          -0.28,
          0.25,
          id ? 0.12 : 0.14,
          id ? "#ffffff30" : "#bb9f81",
        );
      }
      ctx.restore();
      ctx.restore();
      const shade = ctx.createRadialGradient(
        x - r * 0.33,
        y - r * 0.44,
        0.4,
        x,
        y,
        r,
      );
      shade.addColorStop(0, "#ffffff65");
      shade.addColorStop(0.5, "#ffffff00");
      shade.addColorStop(1, "#17262455");
      circle(ctx, x, y, r, shade);
      circle(ctx, x - r * 0.39, y - r * 0.55, r * 0.14, "#ffffffbf");
    }
    for (const b of balls)
      if (b.id || !view.placement) ball(b, view.highlight === b.id);
    if (view.placement) {
      const { x, y, valid } = view.placement;
      ctx.save();
      ctx.globalAlpha = 0.62;
      ball({ id: 0, x, y }, false);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = valid ? "#264e40" : "#aa3436";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, P.radius + 1.4, 0, 2 * Math.PI);
      ctx.stroke();
      if (!valid) {
        const d = P.radius * 0.75;
        line(ctx, x - d, y + d, x + d, y - d, "#aa3436", 1.8);
      }
      ctx.restore();
    }
    for (const drop of view.drops || []) {
      const p = Math.min(1, drop.age / 0.16),
        [x, y] = P.pockets[drop.pocket];
      if (p < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.translate(drop.x + (x - drop.x) * p, drop.y + (y - drop.y) * p);
        ctx.scale(1 - 0.65 * p, 1 - 0.65 * p);
        ball({ ...drop, x: 0, y: 0 }, false);
        ctx.restore();
      }
      const t = Math.min(1, drop.age / 0.34),
        energy = Math.min(1, drop.speed / 650);
      ctx.save();
      ctx.globalAlpha = (1 - t) ** 1.5;
      ctx.strokeStyle = "#fff1bd";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(
        x,
        y,
        P.mouths[drop.pocket] * 0.28 + (9 + energy * 9) * t,
        0,
        2 * Math.PI,
      );
      ctx.stroke();
      for (let m = 0; m < 7; m++) {
        const a = m * 2.39996 + drop.pocket,
          dist = P.radius + (7 + energy * 13) * t;
        circle(
          ctx,
          x + Math.cos(a) * dist,
          y + Math.sin(a) * dist,
          1.4 * (1 - t) + 0.15,
          "#fff4c9",
        );
      }
      ctx.restore();
    }
    const stick = view.cueFade || cue;
    if (stick && (view.aim || view.strike != null || view.cueFade)) {
      const angle = view.cueFade?.angle ?? view.angle;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-rim, -rim, width, height);
      ctx.clip();
      const pull = 15 + view.power * 0.32;
      const gap =
        view.strike == null ? pull : pull + (P.radius - pull) * view.strike;
      if (view.cueFade)
        ctx.globalAlpha =
          (1 - Math.min(1, view.cueFade.age / fadeDuration)) ** 2;
      ctx.translate(stick.x, stick.y);
      ctx.rotate(angle);
      const tip = view.cueFade ? -P.radius : -gap;
      polygon(
        ctx,
        [
          [tip, -1.5],
          [tip - 115, -3.4],
          [tip - 115, 3.4],
          [tip, 1.5],
        ],
        "#725839",
      );
      polygon(
        ctx,
        [
          [tip, -1.1],
          [tip - 112, -2.6],
          [tip - 112, 1.6],
          [tip, 1],
        ],
        "#e8c68c",
      );
      polygon(
        ctx,
        [
          [tip - 79, -2.4],
          [tip - 113, -2.8],
          [tip - 113, 2.3],
          [tip - 79, 2],
        ],
        "#805641",
      );
      ctx.fillStyle = "#eddbb5";
      ctx.fillRect(tip - 87, -2.65, 1.8, 5);
      ctx.fillStyle = "#fff1ce";
      ctx.fillRect(tip - 7, -1.4, 5, 2.8);
      ctx.fillStyle = "#5e8482";
      ctx.fillRect(tip - 2, -1.6, 2.2, 3.2);
      ctx.restore();
    }
  }
  function point(canvas, event, variant) {
    const table = P.forVariant(variant);
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * width) / box.width - rim,
      y:
        ((event.clientY - box.top) * height) / box.height -
        (height - table.height) / 2,
    };
  }
  return { width, height, fadeDuration, draw, point };
})();
