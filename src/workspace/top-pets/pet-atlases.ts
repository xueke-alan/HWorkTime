import { atlases } from "./pet-display.json";
import { petColors, type PetKind } from "./pet-roster";

export const atlasBase = "assets/images/top-pets/";

type Atlas = { url: string; layout: number };
export const petAtlases = {} as Record<PetKind, Record<string, Atlas>>;
for (const kind of Object.keys(petColors) as PetKind[]) {
  const { hashes, layouts } = atlases[kind];
  petAtlases[kind] = Object.fromEntries(
    petColors[kind].map((color, index) => [
      color,
      {
        url: `${atlasBase}${kind}/${color}.png?v=${hashes[index]}`,
        layout: layouts[index],
      },
    ]),
  );
}
