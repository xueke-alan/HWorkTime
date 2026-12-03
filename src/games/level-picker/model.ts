import type { LevelEntry, LevelKey, PickerData } from "./types";

export const keyOf = (key: LevelKey | null | undefined) =>
  key == null ? "" : String(key);
export function validate(data: PickerData) {
  for (const items of [
    data.categories ?? [],
    data.levels ?? [],
    data.sections ?? [],
  ]) {
    const keys = items.map((item) => keyOf(item.id));
    if (keys.some((key) => !key) || new Set(keys).size !== keys.length)
      throw Error("Level picker IDs must be nonempty and unique");
  }
  const max = data.maxStars ?? 3;
  if (!Number.isInteger(max) || max < 0 || max > 5)
    throw Error("Invalid maximum stars");
  for (const level of data.levels ?? []) {
    if (
      !Number.isInteger(level.number) ||
      level.number < 1 ||
      !Number.isInteger(level.stars ?? 0) ||
      (level.stars ?? 0) < 0 ||
      (level.stars ?? 0) > max
    )
      throw Error("Invalid level number or stars: " + level.id);
  }
  const categories = new Set((data.categories ?? []).map((c) => keyOf(c.id)));
  const groups = new Set((data.categoryGroups ?? []).map((g) => g.id));
  for (const category of data.categories ?? []) {
    if (category.groupId != null && !groups.has(category.groupId))
      throw Error("Unknown category group: " + category.groupId);
    if (category.order != null && !Number.isFinite(category.order))
      throw Error("Invalid category order");
  }
  for (const level of data.levels ?? [])
    if (level.categoryId != null && !categories.has(keyOf(level.categoryId)))
      throw Error("Unknown level category: " + level.categoryId);
}
export function statusOf(level: LevelEntry) {
  return level.locked
    ? "locked"
    : level.completed || level.stars
      ? "complete"
      : level.hasDraft
        ? "draft"
        : "available";
}
export function visibleLevels(data: PickerData, sectionId?: string) {
  return (data.levels ?? []).filter(
    (level) =>
      (level.categoryId == null ||
        keyOf(level.categoryId) === keyOf(data.selectedCategoryId)) &&
      level.sectionId === sectionId,
  );
}
export function makeRanges(count: number, size = 10) {
  if (
    !Number.isInteger(count) ||
    count < 0 ||
    !Number.isInteger(size) ||
    size < 1
  )
    throw Error("Invalid level range size");
  return Array.from({ length: Math.ceil(count / size) }, (_, id) => ({
    id,
    order: id,
    label:
      String(id * size + 1).padStart(2, "0") +
      "–" +
      String(Math.min((id + 1) * size, count)).padStart(2, "0"),
  }));
}
export function categoryDirection(before: PickerData, after: PickerData) {
  const from = before.categories?.find(
    (c) => keyOf(c.id) === keyOf(before.selectedCategoryId),
  )?.order;
  const to = after.categories?.find(
    (c) => keyOf(c.id) === keyOf(after.selectedCategoryId),
  )?.order;
  return from != null && to != null && from !== to ? Math.sign(from - to) : -1;
}
