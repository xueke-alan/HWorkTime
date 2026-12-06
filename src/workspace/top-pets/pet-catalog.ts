import behavior from "./pet-behavior.json";
import sprites from "./sprite-catalog.json";

export type PetKind = keyof typeof sprites.pets;
export type SpecialTrigger = "rest" | "patrol" | "land" | "catch";
export type SpecialPose = "gesture" | "groom" | "yawn";

interface PetSpecial {
  actions: readonly { trigger: SpecialTrigger; pose?: SpecialPose }[];
  maxLift?: number;
  needsSpace?: boolean;
}

interface PetBehavior {
  speed: number;
  start: string;
  next: Record<string, string[]>;
}

interface PetDefinition extends PetBehavior {
  labels: Record<string, string>;
  colors: string[];
  special?: PetSpecial;
}

const idle = "sit-idle";
const generic: PetBehavior = {
  speed: 3,
  start: idle,
  next: {
    [idle]: ["walk-right", "walk-left", "lie", "run-right"],
    lie: ["walk-right", "walk-left"],
    "walk-right": [idle, "walk-left", "run-left"],
    "walk-left": [idle, "walk-right", "run-right"],
    "run-right": [idle, "walk-left"],
    "run-left": [idle, "walk-right"],
    chase: ["idle-with-ball"],
    "idle-with-ball": [idle, "walk-right", "walk-left"],
  },
};

// These behavior profiles adapt VS Code Pets under licenses/vscode-pets.txt.
const existing: Partial<Record<PetKind, PetBehavior>> = behavior;
const related: Partial<Record<PetKind, PetKind>> = {
  puppy: "dog",
  "baby-fox": "fox",
};

const atRest: PetSpecial = { actions: [{ trigger: "rest" }] };
const afterLanding: PetSpecial = { actions: [{ trigger: "land" }] };
const specials: Partial<Record<PetKind, PetSpecial>> = {
  bat: { ...atRest, maxLift: 10 },
  bear: atRest,
  cat: {
    actions: [
      { trigger: "rest", pose: "groom" },
      { trigger: "patrol" },
      { trigger: "rest", pose: "yawn" },
    ],
  },
  chicken: atRest,
  crane: { ...atRest, needsSpace: true },
  crow: afterLanding,
  deer: atRest,
  dog: { actions: [{ trigger: "catch" }] },
  dragonfly: { ...atRest, maxLift: 10 },
  falcon: afterLanding,
  fox: atRest,
  frog: atRest,
  lion: atRest,
  mouse: atRest,
  owl: afterLanding,
  panda: atRest,
  parrot: afterLanding,
  tiger: atRest,
  wolf: atRest,
};

export const catalog = {} as Record<PetKind, PetDefinition>;
for (const kind of Object.keys(sprites.pets) as PetKind[]) {
  const { variants, labels } = sprites.pets[kind];
  catalog[kind] = {
    ...(existing[related[kind] ?? kind] ?? generic),
    labels,
    colors: Object.keys(variants),
    special: specials[kind],
  };
}

export const defaultCatColor = sprites.defaults.cat;
export const defaultFoxColor = sprites.defaults.fox;
const colors: Record<string, Record<string, string>> = sprites.colorLabels;
const kittenCoats = new Map([
  ["creative-dawn-and-dusk-kittens", "creative-snowy-night-cat"],
  ["creative-sea-salt-kittens", "creative-mirror-lake-cat"],
  ["creative-candy-wrapper-kittens", "creative-crimson-siamese"],
  ["creative-amber-mint-twins", "creative-bay-leaf-silver-dapple"],
]);

export function migrateKittenColor(color: string) {
  if (catalog.cat.colors.includes(color)) return color;
  return kittenCoats.get(color) ?? defaultCatColor;
}

function translatedLabel(labels: Record<string, string>, language: string) {
  return labels[language.toLowerCase()] ?? labels.en;
}

export function petLabel(type: PetKind, language: string) {
  return translatedLabel(catalog[type].labels, language);
}

export function colorLabel(color: string, language: string, fallback = color) {
  const labels = colors[color];
  return (labels && translatedLabel(labels, language)) ?? fallback;
}
