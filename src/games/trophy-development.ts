export type TrophyAchievement = ReturnType<
  typeof WorkTimeApp.services.gameArchive.achievements
>[number];

export function cycleDevelopmentTrophies(
  trophies: TrophyAchievement[],
  now = Date.now(),
): TrophyAchievement[] {
  const next = trophies.find((trophy) => !trophy.unlocked)?.tier;
  return trophies.map((trophy) => {
    if (!next) return { ...trophy, unlocked: false, earnedAt: undefined };
    return trophy.tier === next
      ? { ...trophy, unlocked: true, earnedAt: now }
      : { ...trophy };
  });
}

export function bindDevelopmentTrophies(
  document: Document,
  host: HTMLElement,
  cycle: () => void,
) {
  function keydown(event: globalThis.KeyboardEvent) {
    if (
      !WorkTimeApp.isDevelopmentEnabled() ||
      event.key !== "Escape" ||
      event.repeat ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      host.closest("[hidden], [inert]") ||
      (event.target instanceof Element &&
        event.target.closest(
          "input, textarea, [contenteditable]:not([contenteditable=false]), [role=dialog], [role=alertdialog]",
        ))
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cycle();
  }
  document.addEventListener("keydown", keydown, true);
  return () => document.removeEventListener("keydown", keydown, true);
}
