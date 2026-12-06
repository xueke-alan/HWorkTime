export type SelectValue = string | number;

export interface SelectOption<T extends SelectValue> {
  value: T;
  label: string;
  disabled?: boolean;
}

export function filterSelectOption<T extends SelectValue>(
  query: string,
  option: SelectOption<T>,
) {
  return option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase());
}

export function moveSelectOption<T extends SelectValue>(
  options: readonly SelectOption<T>[],
  active: T | undefined,
  direction: 1 | -1,
) {
  const enabled = options.filter((option) => !option.disabled);
  if (!enabled.length) return undefined;
  const current = enabled.findIndex((option) => option.value === active);
  const start = current === -1 && direction === -1 ? enabled.length : current;
  return enabled[(start + direction + enabled.length) % enabled.length].value;
}

export function toggleSelectValue<T extends SelectValue>(
  values: readonly T[],
  value: T,
) {
  return values.includes(value)
    ? values.filter((selected) => selected !== value)
    : [...values, value];
}

export function placeSelectPopup(
  anchor: Pick<DOMRect, "left" | "top" | "bottom" | "width">,
  viewport: { left: number; top: number; width: number; height: number },
  contentHeight: number,
  minWidth = 0,
) {
  const edge = 8;
  const gap = 4;
  const right = viewport.left + viewport.width;
  const bottom = viewport.top + viewport.height;
  const width = Math.max(
    0,
    Math.min(Math.max(anchor.width, minWidth), viewport.width - 2 * edge),
  );
  const left = anchor.left - Math.max(0, width - anchor.width);
  const below = bottom - anchor.bottom - gap - edge;
  const above = anchor.top - viewport.top - gap - edge;
  const desiredHeight = Math.min(256, contentHeight);
  const opensAbove = below < desiredHeight && above > below;
  return {
    left: Math.max(viewport.left + edge, Math.min(left, right - edge - width)),
    width,
    top: opensAbove ? anchor.top - gap : anchor.bottom + gap,
    maxHeight: Math.max(0, Math.min(256, opensAbove ? above : below)),
    opensAbove,
  };
}
