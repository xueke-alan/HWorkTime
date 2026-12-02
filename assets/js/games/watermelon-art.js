"use strict";
// Paint each cut surface once. The cached discs rotate with their rigid bodies.
WorkTimeApp.games.watermelonArt = (() => {
  const juice = [
    "#863672",
    "#ff345c",
    "#ff9923",
    "#ffe52f",
    "#9cda43",
    "#fa555b",
    "#ffc17f",
    "#ffdb5c",
    "#fff5df",
    "#ff6680",
    "#55bd42",
  ];
  const tau = Math.PI * 2;
  function paint(ctx, tier) {
    function oval(x, y, rx, ry, color, angle = 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, angle, 0, tau);
      ctx.fill();
    }
    const disc = (r, color) => oval(0, 0, r, r, color);
    function radial(stops) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [at, color] of stops) g.addColorStop(at, color);
      return g;
    }
    function ring(count, radius, fn, phase = 0) {
      for (let i = 0; i < count; i++) {
        ctx.save();
        ctx.rotate((tau * i) / count + phase);
        ctx.translate(0, -radius);
        fn(i);
        ctx.restore();
      }
    }
    if (tier === 0) {
      disc(1, "#49113e");
      disc(0.82, "#65145a");
      oval(0, 0.01, 0.67, 0.72, "#85266b");
      oval(0, -0.02, 0.065, 0.69, "#70205c");
      oval(-0.23, -0.1, 0.12, 0.19, "#a64a88", 0.43);
      oval(0.25, -0.1, 0.12, 0.19, "#a64a88", -0.43);
    } else if (tier === 1) {
      disc(1, "#97132d");
      disc(0.89, "#f8072e");
      ring(16, 0.5, (i) =>
        oval(
          0,
          0,
          0.072,
          0.14 + 0.02 * Math.cos(i * 2),
          "#ff5670",
          0.14 * Math.sin(i),
        ),
      );
      oval(0, 0, 0.19, 0.27, "#fff391");
    } else if (tier === 2 || tier === 3) {
      const lemon = tier === 3,
        n = lemon ? 5 : 8;
      disc(1, lemon ? "#977322" : "#a94c08");
      disc(0.935, lemon ? "#fffab9" : "#ff7907");
      ring(
        n,
        0,
        (i) => {
          const a = Math.PI / n - (lemon ? 0.041 : 0.062),
            s = Math.sin(a),
            c = Math.cos(a);
          ctx.beginPath();
          ctx.moveTo(-0.019, -0.095);
          ctx.lineTo(-s * 0.74, -c * 0.74);
          ctx.quadraticCurveTo(-s * 0.9, -c * 0.9, -s * 0.72, -c * 0.91);
          ctx.quadraticCurveTo(0, -0.99, s * 0.72, -c * 0.91);
          ctx.quadraticCurveTo(s * 0.9, -c * 0.9, s * 0.74, -c * 0.74);
          ctx.lineTo(0.019, -0.095);
          ctx.quadraticCurveTo(0, -0.058, -0.019, -0.095);
          ctx.fillStyle = lemon ? "#ffe219" : "#ff9d1b";
          ctx.fill();
          if (!lemon && i % 3 !== 1)
            oval(0.025, -0.34, 0.033, 0.062, "#ffca34", 0.3);
        },
        lemon ? 0.04 : 0.38,
      );
      if (lemon) disc(0.065, "#fffbd4");
    } else if (tier === 4) {
      disc(1, "#704a2a");
      disc(
        0.91,
        radial([
          [0, "#eaff8a"],
          [0.45, "#bcf74c"],
          [0.76, "#68df26"],
        ]),
      );
      ring(28, 0.49, (i) =>
        oval(
          0,
          0,
          0.034,
          0.24 + 0.09 * Math.sin(i * 3.4),
          "#bcf455",
          0.09 * Math.sin(i),
        ),
      );
      ring(18, 0.46, (i) =>
        oval(
          0,
          0.05 * Math.sin(i * 2),
          0.046,
          0.069,
          "#395825",
          0.25 * Math.sin(i),
        ),
      );
      oval(0, 0, 0.27, 0.34, "#deff80", 0.4);
    } else if (tier === 5) {
      disc(1, "#a8392b");
      disc(0.96, "#f25554");
      disc(0.81, "#fc8990");
      for (const sign of [-1, 1]) {
        ctx.save();
        ctx.scale(sign, 1);
        ctx.beginPath();
        ctx.moveTo(0.09, -0.44);
        ctx.bezierCurveTo(0.26, -1.11, 0.78, -0.68, 0.86, -0.16);
        ctx.bezierCurveTo(1.02, 0.45, 0.48, 1.02, 0.25, 0.76);
        ctx.bezierCurveTo(-0.02, 0.39, 0.3, 0.53, 0.42, 0.48);
        for (let i = 0; i < 3; i++) {
          const y = 0.36 - i * 0.23;
          ctx.bezierCurveTo(0.68, y, 0.58, y - 0.04, 0.49, y - 0.025);
          ctx.bezierCurveTo(0.32, y - 0.06, 0.39, y - 0.19, 0.52, y - 0.13);
        }
        ctx.quadraticCurveTo(0.57, -0.66, 0.27, -0.46);
        ctx.quadraticCurveTo(0.13, -0.33, 0.09, -0.44);
        ctx.fillStyle = "#df1834";
        ctx.fill();
        for (let i = 0; i < 5; i++)
          oval(
            0.63 - 0.07 * (i - 2) ** 2,
            0.25 * (i - 2),
            0.085,
            0.1,
            "#ffab55",
            0.3 * i,
          );
        ctx.restore();
      }
    } else if (tier === 6) {
      disc(1, "#d96a14");
      disc(
        0.945,
        radial([
          [0, "#f29c61"],
          [0.53, "#f49c5d"],
          [0.88, "#ffd183"],
          [1, "#ffe09b"],
        ]),
      );
      ctx.fillStyle = "#924d2c";
      ctx.beginPath();
      ctx.moveTo(0, -0.3);
      ctx.bezierCurveTo(0.36, -0.36, 0.33, 0.03, 0.14, 0.28);
      ctx.quadraticCurveTo(0, 0.48, -0.16, 0.26);
      ctx.bezierCurveTo(-0.33, 0.04, -0.31, -0.32, 0, -0.3);
      ctx.fill();
      for (let i = -2; i <= 2; i++)
        oval(
          i * 0.067,
          -0.01,
          0.018,
          0.17 - 0.037 * Math.abs(i),
          "#b16b45",
          i * 0.07,
        );
    } else if (tier === 7) {
      disc(1, "#c58825");
      disc(
        0.936,
        radial([
          [0, "#fff791"],
          [0.69, "#ffed7a"],
          [0.95, "#ffce34"],
        ]),
      );
      ring(21, 0.57, (i) =>
        oval(0, 0, 0.111, 0.18, "#fff48b", 0.15 * Math.sin(i)),
      );
      ring(14, 0.57, (i) =>
        oval(0.04 * Math.sin(i), 0, 0.029, 0.061, "#e9bd56", Math.sin(i) * 0.8),
      );
      ring(5, 0.84, (i) => oval(0, 0, 0.068, 0.057, "#cd882c", 0.35 * i), 0.08);
    } else if (tier === 8) {
      disc(1, "#673a16");
      disc(0.947, "#fff9e9");
      ring(42, 0.78, (i) =>
        oval(
          0,
          0,
          0.018,
          0.105 + 0.04 * Math.sin(i * 1.7),
          i % 3 ? "#f5efde" : "#ece6d8",
          0.07 * Math.cos(i),
        ),
      );
      oval(0, 0.015, 0.64, 0.63, "#cfcabd", 0.29);
    } else if (tier === 9) {
      disc(
        1,
        radial([
          [0, "#fb8099"],
          [0.64, "#ff819c"],
          [0.77, "#fb5177"],
          [0.84, "#ef164b"],
          [0.89, "#ff4865"],
          [0.935, "#ffc1a5"],
          [0.963, "#f3f4bd"],
          [0.975, "#3e8b22"],
          [1, "#12621c"],
        ]),
      );
      ring(28, 0.49, (i) =>
        oval(0, 0, 0.05, 0.067, i % 2 ? "#ff92a9" : "#fd8da6", 0.25),
      );
      ring(
        20,
        0.595,
        () => {
          oval(0, 0, 0.038, 0.047, "#5d2a23", 0.36);
          oval(-0.008, -0.017, 0.012, 0.015, "#b27768");
        },
        0.12,
      );
    } else {
      const g = ctx.createLinearGradient(-0.65, -0.65, 0.82, 0.74);
      g.addColorStop(0, "#54cc30");
      g.addColorStop(0.5, "#4fc32d");
      g.addColorStop(0.85, "#388b39");
      g.addColorStop(1, "#639676");
      disc(1, "#165a12");
      disc(0.971, g);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 0.969, 0, tau);
      ctx.clip();
      const pole = { x: -0.5, y: -0.03 };
      for (let i = 0; i < 8; i++) {
        const a = (i * tau) / 8 + 0.14;
        const end = { x: 1.48 * Math.cos(a), y: 1.48 * Math.sin(a) };
        ctx.beginPath();
        for (const side of [-1, 1]) {
          for (let j = 0; j <= 44; j++) {
            const t = (side === -1 ? j : 44 - j) / 44;
            const bend =
              Math.sin(t * 11 + i) * 0.12 * Math.sin(t * Math.PI) +
              side * 0.11 * Math.sin(t * Math.PI * 0.6);
            const x = pole.x + (end.x - pole.x) * t - Math.sin(a) * bend;
            const y = pole.y + (end.y - pole.y) * t + Math.cos(a) * bend;
            if (side === -1 && j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        }
        ctx.fillStyle = "#286827ce";
        ctx.fill();
      }
      ctx.restore();
    }
  }
  function sprites(createCanvas, diameters) {
    return diameters.map((d, tier) => {
      const canvas = createCanvas();
      canvas.width = canvas.height = d * 2 + 4;
      const ctx = canvas.getContext("2d");
      ctx.translate(d + 2, d + 2);
      ctx.scale(d, d);
      paint(ctx, tier);
      return canvas;
    });
  }
  return { juice, sprites };
})();
