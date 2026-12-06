import { catalog } from "./pet-catalog";
import { appearanceGrade } from "./ranch-appearance";
import { growthStageBySize } from "./ranch-growth";
import type { RanchAnimal, RanchSave } from "./ranch-rules";
import { traitEffect } from "./ranch-traits";

type Parent = Pick<RanchAnimal, "id" | "type" | "color" | "sex" | "traits">;
export type RanchBreeding = {
  parents: [Parent, Parent];
  readyAt: number;
  child: RanchAnimal;
  fee?: number;
};

const breedingWindow = 24 * 3_600_000;
export const breedingStartLimit = 2;

export function recentBreedingStarts(state: RanchSave, now: number) {
  return state.breedingStarts.filter((start) => start + breedingWindow > now);
}

export function breedingAvailability(state: RanchSave, now: number) {
  const starts = recentBreedingStarts(state, now);
  return {
    remaining: breedingStartLimit - starts.length,
    nextAt: starts.length ? starts[0] + breedingWindow : undefined,
  };
}

export function parentSnapshot({
  id,
  type,
  color,
  sex,
  traits,
}: Parent): Parent {
  return { id, type, color, sex, traits };
}

export function breedingBusy(state: RanchSave, id: string, now: number) {
  return state.breeding.some(
    ({ parents, readyAt }) =>
      now < readyAt && parents.some((parent) => parent.id === id),
  );
}

export function canBreed(state: RanchSave, pet: RanchAnimal, now: number) {
  return (
    growthStageBySize[pet.size] === "adult" &&
    !pet.studyTrip &&
    !breedingBusy(state, pet.id, now)
  );
}

export function breedingTerms(
  basePrice: number,
  first: Parent,
  second: Parent,
) {
  const traits = [...first.traits, ...second.traits];
  const baseFee = baseBreedingFee(basePrice);
  return {
    price: Math.max(
      1,
      Math.floor((baseFee * (100 - traitEffect(traits, "breedingFee"))) / 100),
    ),
    duration:
      (6 * 3_600_000 * (100 - traitEffect(traits, "breedingTime"))) / 100,
  };
}

export const baseBreedingFee = (basePrice: number) =>
  Math.max(2, Math.ceil(basePrice / 4));

export function breedingColors(first: Parent, second: Parent) {
  const type = first.type;
  const traits = [...first.traits, ...second.traits];
  const sameColor = first.color === second.color;
  const gold = Math.max(-5, traitEffect(traits, "goldMutation"));
  const grades = { standard: 60 - gold, creative: 35, gold: 5 + gold };
  const groups = Object.entries(grades).flatMap(([grade, weight]) => {
    const colors = catalog[type].colors.filter(
      (color) =>
        color !== first.color &&
        color !== second.color &&
        appearanceGrade(type, color) === grade,
    );
    return colors.length ? [{ colors, weight }] : [];
  });
  const total = groups.reduce((sum, group) => sum + group.weight, 0);
  const mutation = total
    ? Math.max(0, (sameColor ? 10 : 25) + traitEffect(traits, "mutation"))
    : 0;
  const parentColors = sameColor ? [first.color] : [first.color, second.color];
  return [
    ...parentColors.map((value) => ({
      value,
      weight: (100 - mutation) / parentColors.length,
    })),
    ...groups.flatMap(({ colors, weight }) =>
      colors
        .map((value) => ({
          value,
          weight: (mutation * weight) / total / colors.length,
        }))
        .filter((coat) => coat.weight > 0),
    ),
  ];
}
