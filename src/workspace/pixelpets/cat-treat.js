/*! pixelpets — Copyright (c) 2026 JOhnsonKC201 (MIT). See licenses/pixelpets.txt.
 * Adapted from the pinned desktop overlay's fish treat.
 */
// Bounds measured from the fish's center, including the outline.
const bounds = { left: 20, right: 31, halfHeight: 13 };
export const treatInset = bounds.right;

export function drawTreat(ctx, x, floor) {
  const y = floor - bounds.halfHeight;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#5a3514";
  ctx.lineWidth = 3;
  ctx.fillStyle = "#e8943c";
  ctx.beginPath();
  ctx.ellipse(x, y, 18, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke(); // body
  ctx.beginPath();
  ctx.moveTo(x + 14, y);
  ctx.lineTo(x + 29, y - 11);
  ctx.lineTo(x + 29, y + 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke(); // tail
  ctx.fillStyle = "#f7f1e6";
  ctx.beginPath();
  ctx.arc(x - 7, y - 2.5, 2.8, 0, Math.PI * 2);
  ctx.fill(); // eye white
  ctx.fillStyle = "#3a2f26";
  ctx.beginPath();
  ctx.arc(x - 7, y - 2.5, 1.4, 0, Math.PI * 2);
  ctx.fill(); // pupil
  ctx.restore();
}

export function createTreatCursor(document, scale) {
  const x = Math.ceil(bounds.left * scale);
  const y = Math.ceil(bounds.halfHeight * scale);
  const icon = document.createElement("canvas");
  icon.width = x + Math.ceil(bounds.right * scale);
  icon.height = 2 * y;
  const ctx = icon.getContext("2d");
  if (!ctx) return "crosshair";
  ctx.setTransform(scale, 0, 0, scale, x, y);
  drawTreat(ctx, 0, bounds.halfHeight);
  return `url("${icon.toDataURL()}") ${x} ${y}, crosshair`;
}
