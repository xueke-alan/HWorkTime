import behavior from "./pet-behavior.json";
import sprites from "./sprite-catalog.json";

type SpriteKind = keyof typeof sprites.pets;
export type PetKind = Exclude<SpriteKind, "cat-extra">;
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
  kitten: "cat",
  puppy: "dog",
  "baby-fox": "fox",
};

const atRest: PetSpecial = { actions: [{ trigger: "rest" }] };
const afterPatrol: PetSpecial = { actions: [{ trigger: "patrol" }] };
const afterLanding: PetSpecial = { actions: [{ trigger: "land" }] };
const specials: Partial<Record<PetKind, PetSpecial>> = {
  bat: { ...atRest, maxLift: 10 },
  cat: {
    actions: [
      { trigger: "rest", pose: "groom" },
      { trigger: "patrol" },
      { trigger: "rest", pose: "yawn" },
    ],
  },
  kitten: afterPatrol,
  chicken: atRest,
  crane: { ...atRest, needsSpace: true },
  crow: afterLanding,
  deer: atRest,
  dog: { actions: [{ trigger: "catch" }] },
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
for (const kind of Object.keys(sprites.pets) as SpriteKind[]) {
  if (kind === "cat-extra") continue;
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

function translatedLabel(labels: Record<string, string>, language: string) {
  return labels[language.toLowerCase()] ?? labels.en;
}

export function petLabel(type: PetKind, language: string) {
  return translatedLabel(catalog[type].labels, language);
}

export function colorLabel(color: string, language: string) {
  const labels = colors[color];
  return labels ? translatedLabel(labels, language) : color;
}
