import roster from "./pet-roster.json";

export const petColors = roster.colors;
export type PetKind = keyof typeof petColors;
export const defaultCatColor = roster.defaults.cat;
export const defaultFoxColor = roster.defaults.fox;

const kittenCoats = new Map([
  ["creative-dawn-and-dusk-kittens", "creative-snowy-night-cat"],
  ["creative-sea-salt-kittens", "creative-mirror-lake-cat"],
  ["creative-candy-wrapper-kittens", "creative-crimson-siamese"],
  ["creative-amber-mint-twins", "creative-bay-leaf-silver-dapple"],
]);

export function migrateKittenColor(color: string) {
  if (petColors.cat.includes(color)) return color;
  return kittenCoats.get(color) ?? defaultCatColor;
}
