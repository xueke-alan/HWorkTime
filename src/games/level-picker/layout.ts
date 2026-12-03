export function fitGridWidth(
  available: number,
  card: number,
  gap: number,
): number | undefined {
  if (
    ![available, card, gap].every(Number.isFinite) ||
    available <= 0 ||
    card <= 0 ||
    gap < 0
  )
    return;
  const columns = Math.min(
    5,
    Math.max(1, Math.floor((available + gap) / (card + gap))),
  );
  return columns * Math.min(available, card) + (columns - 1) * gap;
}

/** Use resolved tracks, excluding the grid's unused space and scrollbar gutter. */
export function gridTrackWidth(
  style: Pick<CSSStyleDeclaration, "gridTemplateColumns" | "columnGap">,
): number | undefined {
  const tracks = style.gridTemplateColumns.trim().split(/\s+/);
  if (
    !tracks.length ||
    tracks.some((track) => !/^\d+(?:\.\d+)?px$/.test(track))
  )
    return;
  const widths = tracks.map(Number.parseFloat);
  const gap = Number.parseFloat(style.columnGap) || 0;
  const width =
    widths.reduce((sum, value) => sum + value, 0) + gap * (widths.length - 1);
  return width > 0 ? width : undefined;
}
