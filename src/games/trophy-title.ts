import { trophyLettering } from "./trophy-lettering";

const palettes = {
  bronze: ["#efc8a1", "#c58a62", "#86553c"],
  silver: ["#e3edf5", "#a7b8c7", "#64788c"],
  gold: ["#ffe6a0", "#e4b94c", "#a97b26"],
} as const;
const outlines = new Map<string, Path2D>();

export function drawTrophyTitle(
  context: CanvasRenderingContext2D,
  tier: string,
  matrix: {
    xx: number;
    xy: number;
    yx: number;
    yy: number;
    tx: number;
    ty: number;
  },
  frame: { width: number; height: number; minY: number },
) {
  const key = tier as keyof typeof trophyLettering;
  const title = trophyLettering[key];
  if (!title) return;
  let outline = outlines.get(key);
  if (!outline) {
    outline = new Path2D(title.path);
    outlines.set(key, outline);
  }
  const scale = Math.min(frame.width / 590, frame.height / (817 - frame.minY));
  context.save();
  context.setTransform(
    scale,
    0,
    0,
    scale,
    (frame.width - 590 * scale) / 2,
    (frame.height - (817 - frame.minY) * scale) / 2 - frame.minY * scale,
  );
  context.transform(
    matrix.xx,
    matrix.xy,
    matrix.yx,
    matrix.yy,
    matrix.tx,
    matrix.ty,
  );
  context.translate(0, -14);
  context.scale(1.15, 1.15);
  context.transform(1, 0, -0.13, 1, 0, 0);
  context.translate(0, 7);
  context.fillStyle = palettes[key][2];
  context.fill(outline);
  context.translate(0, -7);
  const gradient = context.createLinearGradient(0, -85, 0, 0);
  gradient.addColorStop(0, palettes[key][0]);
  gradient.addColorStop(1, palettes[key][1]);
  context.fillStyle = gradient;
  context.fill(outline);
  context.restore();
}
