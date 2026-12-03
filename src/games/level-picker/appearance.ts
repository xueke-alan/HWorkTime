import type { PickerAppearance } from "./types";

export const defaultAppearance: PickerAppearance = {
  categoryColumns: 2,
  levelColumns: 5,
  size: "standard",
};
export function normalizeAppearance(
  value?: Partial<PickerAppearance> | null,
): PickerAppearance {
  return {
    categoryColumns: value?.categoryColumns === 1 ? 1 : 2,
    levelColumns: value?.levelColumns === 3 ? 3 : 5,
    size:
      value?.size === "compact" ||
      value?.size === "comfortable" ||
      value?.size === "large"
        ? value.size
        : "standard",
  };
}
