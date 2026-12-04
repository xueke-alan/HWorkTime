export function isPetBackground(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !target.closest(
      'button, a, input, select, textarea, label, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="combobox"], [role="option"], [role^="menuitem"], [popover], dialog',
    )
  );
}

export function isOverPet(element: HTMLElement, x: number, y: number) {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return !element.hidden && x >= left && x < right && y >= top && y < bottom;
}
