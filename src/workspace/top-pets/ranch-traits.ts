const benefits = {
  hardy: { rarity: "common", growth: 15 },
  playful: { rarity: "common", coinChance: 5 },
  frugal: { rarity: "common", breedingFee: 15 },
  diligentBreeder: { rarity: "common", breedingTime: 10 },
  colorful: { rarity: "rare", mutation: 5 },
  swiftBreeder: { rarity: "rare", breedingTime: 15 },
  scholar: { rarity: "rare", studyTime: 20 },
  photogenic: { rarity: "rare", sale: 15 },
  vigorous: { rarity: "rare", growth: 20 },
  economical: { rarity: "rare", breedingFee: 20 },
  lucky: { rarity: "rare", coinChance: 8 },
  goldThread: { rarity: "prized", goldMutation: 5 },
  heirloom: { rarity: "prized", inheritance: 10 },
  fortunate: { rarity: "prized", coinChance: 12 },
  erudite: { rarity: "prized", studyTime: 25 },
} as const;

const drawbacks = {
  frail: { growth: -15 },
  sluggish: { coinChance: -5 },
  wasteful: { breedingFee: -15 },
  trueCoat: { mutation: -5 },
  slowBreeder: { breedingTime: -15 },
  distracted: { studyTime: -20 },
  cameraShy: { sale: -15 },
  dimThread: { goldMutation: -5 },
  weakInheritance: { inheritance: -10 },
  unfortunate: { coinChance: -12 },
} as const;

const studyBenefits = {
  patterned: { rarity: "common", mutation: 3 },
  studious: { rarity: "common", studyTime: 15 },
  poised: { rarity: "common", sale: 10 },
  brightThread: { rarity: "common", goldMutation: 2 },
  familyResemblance: { rarity: "common", inheritance: 4 },
  gleamingThread: { rarity: "rare", goldMutation: 3 },
  strongLineage: { rarity: "rare", inheritance: 7 },
  robust: { rarity: "prized", growth: 25 },
  thrifty: { rarity: "prized", breedingFee: 25 },
  prismatic: { rarity: "prized", mutation: 8 },
  prolificBreeder: { rarity: "prized", breedingTime: 20 },
  starQuality: { rarity: "prized", sale: 20 },
} as const;

export const ranchTraits = {
  ...benefits,
  ...drawbacks,
  ...studyBenefits,
  lateBloomer: { growth: -10, sale: 5 },
} as const;

export type RanchTrait = keyof typeof ranchTraits;
export type RanchSex = "female" | "male";
export type RanchAnimalOrigin = "founder" | "shop" | "bred" | "study";

type RanchBenefit = keyof typeof benefits | keyof typeof studyBenefits;
const studyInheritanceTiers: readonly [
  common: RanchBenefit,
  rare: RanchBenefit,
  prized: RanchBenefit,
][] = [
  ["hardy", "vigorous", "robust"],
  ["playful", "lucky", "fortunate"],
  ["frugal", "economical", "thrifty"],
  ["patterned", "colorful", "prismatic"],
  ["diligentBreeder", "swiftBreeder", "prolificBreeder"],
  ["studious", "scholar", "erudite"],
  ["poised", "photogenic", "starQuality"],
  ["brightThread", "gleamingThread", "goldThread"],
  ["familyResemblance", "strongLineage", "heirloom"],
];
const studyProgression = {
  drawback: { rarity: "common", chance: 1 },
  common: { rarity: "rare", chance: 0.3 },
  rare: { rarity: "prized", chance: 0.15 },
} as const;
const studyBenefitTraits = Object.keys({
  ...benefits,
  ...studyBenefits,
}) as RanchBenefit[];

function traitStudyCandidates(traits: readonly RanchTrait[]) {
  const available = studyBenefitTraits.filter(
    (trait) => !traits.includes(trait),
  );
  const candidates = traits.flatMap((from) => {
    const current = isDrawbackTrait(from) ? "drawback" : traitRarity(from);
    if (!current || current === "prized") return [];
    const { rarity, chance } = studyProgression[current];
    const choices = available.filter(
      (trait) => ranchTraits[trait].rarity === rarity,
    );
    return choices.length ? [{ from, rarity, chance, choices }] : [];
  });
  const corrections = candidates.filter(({ rarity }) => rarity === "common");
  return corrections.length ? corrections : candidates;
}

export function rollTraitStudyEdit(
  traits: readonly RanchTrait[],
  random: () => number,
) {
  const candidates = traitStudyCandidates(traits);
  if (!candidates.length) return undefined;
  const { from, chance, choices } =
    candidates[Math.floor(random() * candidates.length)];
  return { from, chance, to: choices[Math.floor(random() * choices.length)] };
}

export function traitStudyOdds(traits: readonly RanchTrait[]) {
  const candidates = traitStudyCandidates(traits);
  if (!candidates.length) return undefined;

  const odds = { common: 0, rare: 0, prized: 0, unchanged: 0 };
  const weight = 1 / candidates.length;
  for (const { rarity, chance } of candidates) {
    odds[rarity] += weight * chance;
    odds.unchanged += weight * (1 - chance);
  }
  return odds;
}

type Effect =
  | "growth"
  | "coinChance"
  | "sale"
  | "breedingFee"
  | "mutation"
  | "breedingTime"
  | "studyTime"
  | "goldMutation"
  | "inheritance";
type TraitProfile = Partial<Record<Effect, number>>;
export const benefitRarityWeights = {
  common: 75,
  rare: 22,
  prized: 3,
} as const;
const benefitTraits = Object.keys(benefits) as (keyof typeof benefits)[];
const benefitPools = Object.entries(benefitRarityWeights).map(
  ([rarity, weight]) => ({
    traits: benefitTraits.filter((trait) => benefits[trait].rarity === rarity),
    weight,
  }),
);
const drawbackTraits = Object.keys(drawbacks) as (keyof typeof drawbacks)[];

export function isDrawbackTrait(trait: RanchTrait) {
  return Object.hasOwn(drawbacks, trait);
}

export function traitRarity(trait: RanchTrait) {
  const profile = ranchTraits[trait];
  return "rarity" in profile ? profile.rarity : undefined;
}

export function traitEffect(traits: readonly RanchTrait[], effect: Effect) {
  return traits.reduce((total, trait) => {
    const profile: TraitProfile = ranchTraits[trait];
    return total + (profile[effect] ?? 0);
  }, 0);
}

export function rollSex(random: () => number): RanchSex {
  return random() < 0.5 ? "female" : "male";
}

export function animalSeed(id: string) {
  let hash = 2166136261;
  for (const character of id)
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function seededRanchRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export type RanchTraitSource =
  | {
      parents: [RanchTrait[], RanchTrait[]];
      studied?: [RanchTrait[] | undefined, RanchTrait[] | undefined];
    }
  | { legacy: RanchTrait[] };

export function generateMatureTraits(
  id: string,
  source?: RanchTraitSource,
): RanchTrait[] {
  const random = seededRanchRandom(animalSeed(id));
  if (source && "legacy" in source) return source.legacy;
  if (source && "parents" in source)
    return inheritTraits(...source.parents, random, source.studied);
  return [rollTrait(random) ?? "hardy"];
}

export function chooseWeighted<T>(
  options: readonly { value: T; weight: number }[],
  random: () => number,
) {
  let roll = random() * options.reduce((sum, { weight }) => sum + weight, 0);
  for (const { value, weight } of options) {
    if (roll < weight) return value;
    roll -= weight;
  }
  return options.at(-1)?.value;
}

export function rollTrait(
  random: () => number,
  exclude: readonly RanchTrait[] = [],
) {
  const availableBenefits = benefitPools.flatMap(({ traits, weight }) => {
    const available = traits.filter((trait) => !exclude.includes(trait));
    return available.map((value) => ({
      value,
      weight: weight / available.length,
    }));
  });
  const availableDrawbacks = drawbackTraits
    .filter((trait) => !exclude.includes(trait))
    .map((value) => ({ value, weight: 1 }));
  const pools = [availableBenefits, availableDrawbacks].filter(
    (pool) => pool.length,
  );
  const pool = pools[Math.floor(random() * pools.length)];
  return pool && chooseWeighted<RanchTrait>(pool, random);
}

export function inheritTraits(
  first: readonly RanchTrait[],
  second: readonly RanchTrait[],
  random: () => number,
  studied?: [RanchTrait[] | undefined, RanchTrait[] | undefined],
) {
  const inheritedFrom = (
    traits: readonly RanchTrait[],
    trained?: RanchTrait[],
  ) =>
    trained?.length
      ? traits.map((trait) =>
          trained.includes(trait)
            ? (studyInheritanceTiers.find(
                ([, rare, prized]) => trait === rare || trait === prized,
              )?.[0] ?? trait)
            : trait,
        )
      : traits;
  const firstTraits = inheritedFrom(first, studied?.[0]);
  const secondTraits = inheritedFrom(second, studied?.[1]);
  const candidates = [...new Set([...firstTraits, ...secondTraits])];
  const inherited: RanchTrait[] = [];
  const firstBonus = traitEffect(first, "inheritance");
  const secondBonus = traitEffect(second, "inheritance");
  for (
    let remaining = [...candidates];
    remaining.length && inherited.length < 3;
  ) {
    const [trait] = remaining.splice(
      Math.floor(random() * remaining.length),
      1,
    );
    const fromFirst = firstTraits.includes(trait);
    const fromSecond = secondTraits.includes(trait);
    const bonus =
      fromFirst && fromSecond
        ? Math.max(firstBonus, secondBonus)
        : fromFirst
          ? firstBonus
          : secondBonus;
    if (random() * 100 < (fromFirst && fromSecond ? 75 : 50) + bonus)
      inherited.push(trait);
  }
  if (!inherited.length || (inherited.length < 3 && random() < 0.25)) {
    const trait = rollTrait(random, candidates);
    if (trait) inherited.push(trait);
  }
  return inherited;
}
