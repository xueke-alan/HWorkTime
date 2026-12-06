import { catalog } from "./pet-catalog";
import { appearanceGrade } from "./ranch-appearance";
import { growthStageBySize } from "./ranch-growth";
import type { RanchAnimal } from "./ranch-rules";
import {
  chooseWeighted,
  traitEffect,
  type rollTraitStudyEdit,
} from "./ranch-traits";

const hour = 3_600_000;
const northAmericaTerm = { pricePercent: 60, duration: 12 * hour } as const;
export const studyDestinations = {
  europe: [
    {
      price: 20,
      duration: 12 * hour,
      crownChance: 0.1,
      crownLimit: 2,
    },
    {
      price: 35,
      duration: 24 * hour,
      crownChance: 0.25,
      crownLimit: 3,
    },
  ],
  africa: [
    {
      pricePercent: 95,
      duration: 12 * hour,
      companionOdds: { standard: 88, creative: 10, gold: 2 },
    },
    {
      pricePercent: 115,
      duration: 24 * hour,
      companionOdds: { standard: 80, creative: 16, gold: 4 },
    },
  ],
  northAmerica: [northAmericaTerm, northAmericaTerm],
  asia: { duration: 6 * hour },
} as const;
export type StudyDestination = keyof typeof studyDestinations;
type RegularDestination = Exclude<StudyDestination, "northAmerica" | "asia">;
export type StudyBooking = { completed: number } & (
  | { destination: RegularDestination | "asia" }
  | { destination: "northAmerica"; expectedSamples: number }
);
type EditableCoat = Pick<RanchAnimal, "type" | "color">;
type CoatStudyAnimal = EditableCoat &
  Pick<RanchAnimal, "studyCompleted" | "northAmericaFirstCoatChanged">;
const coatGrades = ["standard", "creative", "gold"] as const;
type CoatGrade = (typeof coatGrades)[number];
type CoatEditOdds = Record<CoatGrade | "unchanged", number>;
export type StudyTrip = { returnAt: number } & (
  | { destination: RegularDestination }
  | {
      destination: "northAmerica";
      coatEdit: { odds: CoatEditOdds; contribution: number };
    }
  | {
      destination: "asia";
      traitEdit: NonNullable<ReturnType<typeof rollTraitStudyEdit>>;
    }
);
export const crownDropInterval = 120_000;
export const offlineCrownRate = 0.25;

export function studyCount(
  pet: Pick<RanchAnimal, "studyCompleted">,
  destination: StudyDestination,
) {
  return pet.studyCompleted?.[destination] ?? 0;
}

export function meetsMinimumStudyAge(pet: Pick<RanchAnimal, "size">) {
  return growthStageBySize[pet.size] !== "juvenile";
}

export function northAmericaStudyRestriction(pet: RanchAnimal) {
  if (studyCount(pet, "northAmerica") >= studyDestinations.northAmerica.length)
    return "northAmericaComplete";
  if (appearanceGrade(pet.type, pet.color) === "gold")
    return "northAmericaGold";
  if (growthStageBySize[pet.size] !== "adult") return "northAmericaAdultsOnly";
}

export function asiaStudyRestriction(pet: RanchAnimal) {
  if (!meetsMinimumStudyAge(pet)) return "asiaSubadultOnly";
}

export function coatSampleContribution(pet: EditableCoat) {
  return appearanceGrade(pet.type, pet.color) === "creative" ? 1.5 : 1;
}

function coatEditColors(pet: EditableCoat, grade: CoatGrade) {
  return catalog[pet.type].colors.filter(
    (color) =>
      color !== pet.color && appearanceGrade(pet.type, color) === grade,
  );
}

export function northAmericaCoatGuaranteeGrade(pet: CoatStudyAnimal) {
  if (
    studyCount(pet, "northAmerica") !== 1 ||
    pet.northAmericaFirstCoatChanged !== false
  )
    return;
  const grade = appearanceGrade(pet.type, pet.color);
  if (grade !== "gold" && coatEditColors(pet, grade).length) return grade;
}

export function coatEditOdds(
  pet: CoatStudyAnimal,
  samples: number,
): CoatEditOdds {
  const rare = appearanceGrade(pet.type, pet.color) === "creative";
  const bonus = samples / (samples + 4);
  const gold = rare ? 3 + 12 * bonus : 1 + 7 * bonus;
  const creative = rare ? 40 - gold : 5 + 12 * bonus;
  const odds = {
    unchanged: 60,
    standard: 40 - gold - creative,
    creative,
    gold,
  };
  for (const grade of coatGrades) {
    if (coatEditColors(pet, grade).length) continue;
    odds.unchanged += odds[grade];
    odds[grade] = 0;
  }
  if (studyCount(pet, "northAmerica") === 1) {
    const goldReduction = odds.gold / 2;
    odds.gold -= goldReduction;
    odds.unchanged += goldReduction;
  }
  const guaranteedGrade = northAmericaCoatGuaranteeGrade(pet);
  if (guaranteedGrade) {
    odds[guaranteedGrade] += odds.unchanged;
    odds.unchanged = 0;
  }
  return odds;
}

export function rollCoatEdit(
  pet: EditableCoat,
  odds: CoatEditOdds,
  random: () => number,
) {
  const grade = chooseWeighted(
    (["unchanged", ...coatGrades] as const).map((value) => ({
      value,
      weight: odds[value],
    })),
    random,
  );
  if (!grade || grade === "unchanged") return pet.color;
  const choices = coatEditColors(pet, grade);
  return choices[Math.floor(random() * choices.length)] ?? pet.color;
}

export function nextStudy(
  pet: RanchAnimal,
  destination: StudyDestination,
  basePrice: number,
):
  | {
      price: number;
      duration: number;
      companionOdds?: (typeof studyDestinations.africa)[number]["companionOdds"];
    }
  | undefined {
  const completed = studyCount(pet, destination);
  if (destination === "asia") {
    return {
      ...studyDestinations.asia,
      price:
        Math.max(10, Math.ceil(basePrice / 2)) +
        completed * Math.max(2, Math.ceil(basePrice / 20)),
    };
  }
  const term = studyDestinations[destination]?.[completed];
  if (!term) return undefined;
  const price =
    "price" in term
      ? term.price
      : Math.ceil((basePrice * term.pricePercent) / 100);
  return {
    ...term,
    price,
    duration:
      (term.duration * (100 - traitEffect(pet.traits, "studyTime"))) / 100,
  };
}

export function completedStudyTerm(pet: RanchAnimal) {
  return studyDestinations.europe[studyCount(pet, "europe") - 1];
}

export function crownDropChance(pet: RanchAnimal) {
  return completedStudyTerm(pet)?.crownChance;
}
