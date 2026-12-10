import {
  petColors,
  defaultCatColor,
  defaultFoxColor,
  migrateKittenColor,
  type PetKind,
} from "./pet-roster";
import {
  isStarterTopPet,
  maxTopPets,
  type TopPet,
  type PetSide,
} from "./pet-store";
import {
  firstMatureStage,
  growthStageBySize,
  initialGrowthClock,
  type GrowthClock,
  type OfflineGrowth,
  type OfflineGrowthStage,
} from "./ranch-growth";
import {
  migrateRanchHistory,
  recordRanchEvent,
  type LegacyRanchHistoryEvent,
  type RanchHistoryEvent,
} from "./ranch-history";
import { appearanceGrade } from "./ranch-appearance";
import {
  baseBreedingFee,
  breedingBusy,
  breedingColors,
  breedingStartLimit,
  breedingTerms,
  canBreed,
  parentSnapshot,
  recentBreedingStarts,
  type RanchBreeding,
} from "./ranch-breeding";
import {
  animalSeed,
  chooseWeighted,
  generateMatureTraits,
  rollSex,
  rollTrait,
  seededRanchRandom,
  traitEffect,
  rollTraitStudyEdit,
  type RanchAnimalOrigin,
  type RanchSex,
  type RanchTrait,
  type RanchTraitSource,
} from "./ranch-traits";
import {
  coatEditOdds,
  coatSampleContribution,
  completedStudyTerm,
  crownDropInterval,
  meetsMinimumStudyAge,
  nextStudy,
  northAmericaStudyRestriction,
  offlineCrownRate,
  rollCoatEdit,
  studyCount,
  studyDestinations,
  type StudyBooking,
  type StudyDestination,
  type StudyTrip,
} from "./ranch-study";

const ranchPrices = {
  cat: 6,
  fox: 12,
  bunny: 6,
  dog: 12,
  chicken: 6,
  turtle: 16,
  bat: 35,
  crane: 38,
  crow: 24,
  deer: 32,
  falcon: 55,
  dragonfly: 40,
  frog: 16,
  goat: 18,
  "baby-axolotl": 45,
  puppy: 12,
  "baby-fox": 24,
  "baby-hedgehog": 28,
  "baby-otter": 45,
  piglet: 24,
  lion: 65,
  mouse: 12,
  owl: 65,
  panda: 75,
  parrot: 65,
  pig: 20,
  raccoon: 55,
  sheep: 20,
  squirrel: 18,
  tiger: 75,
  wolf: 75,
  bear: 75,
} satisfies Record<PetKind, number>;

const starterColors: Partial<Record<PetKind, string>> = {
  cat: defaultCatColor,
  fox: defaultFoxColor,
};
export const ranchSpecies = (Object.keys(ranchPrices) as PetKind[]).map(
  (type) => ({
    type,
    color: starterColors[type] ?? petColors[type][0],
  }),
);
export const slotPrices = [10, 16, 24, 32, 42, 54, 68, 84, 102, 122];
export const maxRanchSlots = 2 + slotPrices.length;
export const ranchShopTiers: readonly {
  id: "small" | "medium" | "large" | "professional";
  minSpecies: number;
  offerCount: number;
  species: readonly PetKind[];
}[] = [
  {
    id: "small",
    minSpecies: 0,
    offerCount: 3,
    species: [
      "cat",
      "bunny",
      "chicken",
      "fox",
      "dog",
      "puppy",
      "mouse",
      "turtle",
      "frog",
      "goat",
      "squirrel",
      "pig",
      "sheep",
    ],
  },
  {
    id: "medium",
    minSpecies: 10,
    offerCount: 6,
    species: ["crow", "baby-fox", "piglet", "baby-hedgehog", "deer"],
  },
  {
    id: "large",
    minSpecies: 15,
    offerCount: 6,
    species: ["bat", "crane", "dragonfly", "baby-axolotl", "baby-otter"],
  },
  {
    id: "professional",
    minSpecies: 20,
    offerCount: 9,
    species: [
      "falcon",
      "raccoon",
      "lion",
      "owl",
      "parrot",
      "panda",
      "tiger",
      "wolf",
      "bear",
    ],
  },
];

export function ranchShopTier(speciesCount: number) {
  return ranchShopTiers.reduce((current, tier) =>
    tier.minSpecies <= speciesCount ? tier : current,
  );
}

export const ranchShopOdds = {
  standard: 90,
  creative: 9.5,
  gold: 0.5,
} as const;

export function shopOddsWithCrowns(crowns: number) {
  const early = Math.min(crowns, 50);
  const excess = crowns - early;
  const diminishing = excess / (excess + 50);
  const rareBonus = early * 0.2 + 5 * diminishing;
  const goldRate = 0.03;
  const goldBonusAtThreshold = 10 - ranchShopOdds.gold;
  const goldThreshold = Math.ceil(goldBonusAtThreshold / goldRate);
  const goldExcess = Math.max(0, crowns - goldThreshold);
  const goldBonus =
    Math.min(crowns * goldRate, goldBonusAtThreshold) +
    goldExcess / (goldExcess + 50);
  return {
    standard: ranchShopOdds.standard - rareBonus - goldBonus,
    creative: ranchShopOdds.creative + rareBonus,
    gold: ranchShopOdds.gold + goldBonus,
  };
}
export const maxExtraShopSlots = 3;
export const shopSlotPrice = 100;

export function shopOfferCount(speciesCount: number, extraSlots = 0) {
  const tier = ranchShopTier(speciesCount);
  return tier.offerCount + (tier.id === "professional" ? extraSlots : 0);
}

const shopPool = ranchShopTiers.flatMap(({ minSpecies, species }) =>
  species.flatMap((type) =>
    petColors[type].map((color) => ({
      type,
      color,
      minSpecies,
      grade: appearanceGrade(type, color),
    })),
  ),
);
export const shopRefreshPrice = 2;
export const shopRefreshInterval = 3_600_000;
export const dropInterval = 30_000;
export const offlineCoinRate = 0.25;
export const coinDropChances = { juvenile: 0.25, subadult: 0.35, adult: 0.5 };
export const diamondCoinValue = 10;
const diamondDropPercent = { standard: 0, creative: 3, gold: 6 };

export function diamondDropChance(grade: ReturnType<typeof appearanceGrade>) {
  return diamondDropPercent[grade] / 100;
}

export const maxUncollectedCoins = 14;
export const maxUncollectedCoinsPerAnimal = 2;
const intervalHistory = 60_000;

type Interval = [from: number, until: number];
export interface RanchAnimal extends TopPet {
  sex: RanchSex;
  traits: RanchTrait[];
  studiedTraits?: RanchTrait[];
  traitSource?: RanchTraitSource;
  origin: RanchAnimalOrigin;
  purchasePrice?: number;
  history: RanchHistoryEvent[];
  legacyBredSale?: true;
  outside: boolean;
  affinity: number;
  growthMs: number;
  playTime: number;
  recentPlay: Interval[];
  collectedCoinValue?: number;
  studyTrip?: StudyTrip;
  studyCompleted?: Partial<Record<StudyDestination, number>>;
  northAmericaFirstCoatChanged?: boolean;
  crownPlayTime?: number;
}
interface DropPosition {
  side: PetSide;
  position: number;
  railOffsetY?: number;
}
export interface RanchCoin extends DropPosition {
  id: number;
  animal: string;
  diamond?: true;
}
type LegacyShopOffer = { type: PetKind; color: string; sold?: boolean };
type ShopOffer = LegacyShopOffer & { sex: RanchSex };
type RanchShop = {
  nextRefresh: number;
  paid: boolean;
  offers: ShopOffer[];
  extraSlots?: number;
};
const starterShopOffer: ShopOffer = {
  type: "bunny",
  color: "snow-white",
  sex: "female",
};

type StudyReturn =
  | Pick<RanchAnimal, "id" | "type" | "color" | "size" | "sex" | "traits">
  | (Pick<RanchAnimal, "id" | "type" | "color"> & {
      previousTrait: RanchTrait;
      trait: RanchTrait;
    })
  | (Pick<RanchAnimal, "id" | "type" | "color"> & {
      previousColor: string;
      contribution: number;
      newCoat: boolean;
    });

export const ranchVersion = 19;
export interface RanchSave {
  version: typeof ranchVersion;
  growthClock: GrowthClock;
  offlineCoinsSince?: number;
  revision: number;
  balance: number;
  slots: number;
  shop: RanchShop;
  starterOffer?: ShopOffer;
  studyReturns?: StudyReturn[];
  coatSamples?: Partial<Record<PetKind, number>>;
  nextCoin: number;
  enabled: boolean;
  pointerThrow: boolean;
  animals: RanchAnimal[];
  coins: RanchCoin[];
  nextCrown: number;
  collectedCrowns: number;
  crowns: RanchCoin[];
  collectedCoats: Partial<Record<PetKind, string[]>>;
  breeding: RanchBreeding[];
  breedingStarts: number[];
  nextAnimal: number;
}
type UnrecordedAnimal = Omit<RanchAnimal, "history"> & {
  history?: LegacyRanchHistoryEvent[];
};
type UnrecordedRanchSave = Omit<RanchSave, "animals" | "breeding"> & {
  capacity?: number;
  animals: UnrecordedAnimal[];
  breeding: (Omit<RanchBreeding, "child"> & { child: UnrecordedAnimal })[];
};
type P0RanchSave = Omit<UnrecordedRanchSave, "version" | "breedingStarts">;
type SavedPetKind = PetKind | "kitten";
type SavedAppearance<T> = Omit<T, "type"> & { type: SavedPetKind };
type SavedParent = SavedAppearance<RanchBreeding["parents"][number]>;
type PreviousRanchSave = Omit<
  P0RanchSave,
  "animals" | "shop" | "collectedCoats" | "breeding"
> & {
  animals: SavedAppearance<UnrecordedAnimal>[];
  shop: Omit<RanchShop, "offers"> & { offers: SavedAppearance<ShopOffer>[] };
  collectedCoats: Partial<Record<SavedPetKind, string[]>>;
  breeding: {
    parents: [SavedParent, SavedParent];
    readyAt: number;
    child: SavedAppearance<UnrecordedAnimal>;
  }[];
};
type TraitRanchSave = Omit<PreviousRanchSave, "shop"> & {
  version: 5;
  shop: Omit<RanchShop, "offers"> & {
    offers: SavedAppearance<ShopOffer & { trait: RanchTrait }>[];
  };
};
type LegacyAnimal = Omit<
  UnrecordedAnimal,
  "sex" | "traits" | "traitSource" | "origin"
> & {
  collectedColors?: string[];
};
type StudyRanchSave = Omit<
  PreviousRanchSave,
  "collectedCoats" | "breeding" | "nextAnimal" | "animals" | "shop"
> & {
  version: 4;
  animals: SavedAppearance<LegacyAnimal>[];
  shop: Omit<RanchShop, "offers"> & {
    offers: SavedAppearance<LegacyShopOffer>[];
  };
};
type ShopRanchSave = Omit<
  StudyRanchSave,
  "version" | "nextCrown" | "collectedCrowns" | "crowns"
> & { version: 3 };
type GrowthRanchSave = Omit<ShopRanchSave, "version" | "capacity" | "shop"> & {
  version: 2;
};
export type LegacyRanchSave =
  | (Omit<RanchSave, "version"> & { version: 18; capacity: number })
  | (Omit<UnrecordedRanchSave, "version"> & {
      version: 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17;
      reservation?: unknown;
      nextReservation?: number;
    })
  | (P0RanchSave & { version: 8 })
  | (PreviousRanchSave & { version: 6 | 7 })
  | TraitRanchSave
  | StudyRanchSave
  | ShopRanchSave
  | GrowthRanchSave
  | (Omit<GrowthRanchSave, "version" | "growthClock" | "animals"> & {
      version: 1;
      animals: SavedAppearance<Omit<LegacyAnimal, "growthMs">>[];
    });

function founders(animals: LegacyAnimal[]): UnrecordedAnimal[] {
  const lastSex = new Map<PetKind, RanchSex>();
  return animals.map(({ collectedColors: _collectedColors, ...pet }) => {
    const seed = animalSeed(pet.id);
    const previous = lastSex.get(pet.type);
    const sex = previous
      ? previous === "female"
        ? "male"
        : "female"
      : seed % 2
        ? "female"
        : "male";
    lastSex.set(pet.type, sex);
    return {
      ...pet,
      sex,
      traits:
        growthStageBySize[pet.size] === "juvenile"
          ? []
          : generateMatureTraits(pet.id),
      origin: "founder",
    };
  });
}

function withRanchHistory(pet: UnrecordedAnimal): RanchAnimal {
  if (pet.history) return { ...pet, history: migrateRanchHistory(pet.history) };

  const history: RanchHistoryEvent[] = [];
  const firstMatureSize = firstMatureStage(pet.type).size;
  if (
    pet.origin !== "study" &&
    firstMatureSize === "medium" &&
    (pet.size === "medium" || pet.size === "large")
  )
    history.push({ kind: "subadult" });
  if (
    pet.size === "large" &&
    (pet.origin !== "study" || firstMatureSize === "medium")
  )
    history.push({ kind: "adult" });

  for (const destination of Object.keys(
    studyDestinations,
  ) as StudyDestination[]) {
    const term = pet.studyCompleted?.[destination];
    if (term) history.push({ kind: "previousStudy", destination, term });
  }
  if (pet.studyTrip) {
    const { destination } = pet.studyTrip;
    history.push({
      kind: "study",
      destination,
      term: (pet.studyCompleted?.[destination] ?? 0) + 1,
    });
  }
  return { ...pet, history };
}

function coatCollection(
  animals: readonly {
    type: PetKind;
    color: string;
    collectedColors?: string[];
  }[],
) {
  const collected: RanchSave["collectedCoats"] = {};
  for (const { type, color, collectedColors = [] } of animals) {
    collected[type] = [
      ...new Set([...(collected[type] ?? []), color, ...collectedColors]),
    ];
  }
  return collected;
}

export function collectedSpeciesCount(
  collectedCoats: RanchSave["collectedCoats"],
) {
  return ranchSpecies.filter(({ type }) => collectedCoats[type]?.length).length;
}

function collectCoat(state: RanchSave, { type, color }: RanchAnimal) {
  const colors = (state.collectedCoats[type] ??= []);
  if (!colors.includes(color)) colors.push(color);
}

function migrateAppearance<T extends { type: SavedPetKind; color: string }>({
  type,
  color,
  ...pet
}: T): Omit<T, "type" | "color"> & Pick<TopPet, "type" | "color"> {
  return type === "kitten"
    ? { ...pet, type: "cat", color: migrateKittenColor(color) }
    : { ...pet, type, color };
}

function migrateKittenOffers(offers: PreviousRanchSave["shop"]["offers"]) {
  const available = new Set(petColors.cat);
  for (const { type, color } of offers)
    if (type === "cat") available.delete(color);

  return offers.flatMap((offer) => {
    const migrated = migrateAppearance(offer);
    if (offer.type !== "kitten") return [migrated];
    const color = available.has(migrated.color)
      ? migrated.color
      : available.values().next().value;
    if (color === undefined) return [];
    available.delete(color);
    return [{ ...migrated, color }];
  });
}

function migrateEconomy({
  capacity: _capacity,
  ...save
}: P0RanchSave): RanchSave {
  const retainSalePrice = (pet: UnrecordedAnimal) =>
    withRanchHistory(
      pet.origin === "bred" ? { ...pet, legacyBredSale: true } : pet,
    );
  return {
    ...save,
    version: ranchVersion,
    animals: save.animals.map(retainSalePrice),
    breeding: save.breeding.map((job) => ({
      ...job,
      child: retainSalePrice(job.child),
    })),
    breedingStarts: [],
  };
}

function currentRanch(save: PreviousRanchSave): RanchSave {
  const { kitten, ...collectedCoats } = save.collectedCoats;
  if (kitten)
    collectedCoats.cat = [
      ...new Set([
        ...(collectedCoats.cat ?? []),
        ...kitten.map(migrateKittenColor),
      ]),
    ];
  return migrateEconomy({
    ...save,
    animals: save.animals.map(migrateAppearance),
    collectedCoats,
    breeding: save.breeding.map(
      ({ parents: [first, second], child, readyAt }) => ({
        parents: [migrateAppearance(first), migrateAppearance(second)],
        child: migrateAppearance(child),
        readyAt,
      }),
    ),
    shop: { ...save.shop, offers: migrateKittenOffers(save.shop.offers) },
  });
}

export function migrateRanch(
  save: LegacyRanchSave,
  now: number,
  random = Math.random,
): RanchSave {
  if (save.version === 18) {
    const { capacity: _capacity, ...previous } = save;
    return { ...previous, version: ranchVersion };
  }
  if (
    save.version === 9 ||
    save.version === 10 ||
    save.version === 11 ||
    save.version === 12 ||
    save.version === 13 ||
    save.version === 14 ||
    save.version === 15 ||
    save.version === 16 ||
    save.version === 17
  ) {
    const {
      capacity: _capacity,
      reservation,
      nextReservation: _nextReservation,
      ...previous
    } = save;
    const migrated: RanchSave = {
      ...previous,
      version: ranchVersion,
      animals: save.animals.map(withRanchHistory),
      breeding: save.breeding.map((job) => ({
        ...job,
        child: withRanchHistory(job.child),
      })),
    };
    // The old rules let players sell their last animal if they could buy a reserved one.
    if (
      reservation &&
      !migrated.animals.length &&
      !migrated.breeding.length &&
      migrated.balance >= ranchShopPrice(starterShopOffer) &&
      !affordableOffer(migrated, migrated.balance)
    )
      migrated.starterOffer = { ...starterShopOffer };
    return migrated;
  }
  if (save.version === 8) return migrateEconomy(save);
  if (save.version === 6 || save.version === 7) return currentRanch(save);
  if (save.version === 5) {
    function deferJuvenileTraits(pet: SavedAppearance<UnrecordedAnimal>) {
      return growthStageBySize[pet.size] === "juvenile" && pet.traits.length
        ? { ...pet, traits: [], traitSource: { legacy: pet.traits } }
        : pet;
    }
    return currentRanch({
      ...save,
      animals: save.animals.map(deferJuvenileTraits),
      breeding: save.breeding.map((job) => ({
        ...job,
        child: deferJuvenileTraits(job.child),
      })),
      shop: {
        ...save.shop,
        offers: save.shop.offers.map(({ trait: _trait, ...offer }) => offer),
      },
    });
  }
  if (save.version === 4) {
    const animals = save.animals.map((pet) => ({
      ...migrateAppearance(pet),
      collectedColors:
        pet.type === "kitten"
          ? pet.collectedColors?.map(migrateKittenColor)
          : pet.collectedColors,
    }));
    return currentRanch({
      ...save,
      animals: founders(animals),
      collectedCoats: coatCollection(animals),
      breeding: [],
      nextAnimal: 1,
      shop: {
        ...save.shop,
        offers: save.shop.offers.map((offer) => {
          const seed = animalSeed(
            `${shopRound(save.shop)}:${offer.type}/${offer.color}`,
          );
          return { ...offer, sex: rollSex(seededRanchRandom(seed)) };
        }),
      },
    });
  }
  if (save.version === 3)
    return migrateRanch(
      {
        ...save,
        version: 4,
        collectedCrowns: 0,
        nextCrown: 1,
        crowns: [],
      },
      now,
      random,
    );
  const grown =
    save.version === 2
      ? save
      : {
          ...save,
          growthClock: initialGrowthClock(now),
          animals: save.animals.map((pet) => ({
            ...pet,
            size: "small" as const,
            growthMs: 0,
          })),
        };
  return migrateRanch(
    {
      ...grown,
      version: 3,
      offlineCoinsSince: now,
      shop: initialShop(
        collectedSpeciesCount(
          coatCollection(grown.animals.map(migrateAppearance)),
        ),
        now,
        random,
      ),
    },
    now,
  );
}
export interface PlaySample extends DropPosition {
  id: string;
  from: number;
  until: number;
}
type AnimalStudyBooking = StudyBooking & { id: string };

export type RanchAction =
  | { kind: "send" | "recall"; id: string }
  | { kind: "moveSide"; id: string; side: PetSide }
  | { kind: "buyAnimal"; type: PetKind; color: string; round: string }
  | { kind: "buyStarterAnimal" }
  | { kind: "startBreeding"; parents: [string, string] }
  | { kind: "claimBreeding"; id: string }
  | { kind: "sellAnimal"; id: string; price: number }
  | { kind: "buySlot"; slots: number }
  | { kind: "buyShopSlot"; extraSlots: number }
  | { kind: "refreshShop"; round: string }
  | { kind: "pickup"; id: number }
  | { kind: "pickupCrown"; id: number }
  | { kind: "dismissStudyReturn"; id: string }
  | ({ kind: "startStudy" } & AnimalStudyBooking)
  | { kind: "startStudyBatch"; bookings: AnimalStudyBooking[] }
  | {
      kind: "preferences";
      changes: Partial<Pick<RanchSave, "enabled" | "pointerThrow">>;
    }
  | { kind: "play"; samples: PlaySample[] };
export type RanchResult =
  | "ok"
  | "unchanged"
  | "balance"
  | "slots"
  | "unavailable"
  | "notReady"
  | "priceChanged"
  | "goldSaleBlocked"
  | "breedingLimit"
  | "keepAnimal";

function animal(
  pet: TopPet,
  outside: boolean,
): LegacyAnimal & Pick<RanchAnimal, "history"> {
  return {
    ...pet,
    size: "small",
    outside,
    history: [],
    affinity: 0,
    growthMs: 0,
    playTime: 0,
    recentPlay: [],
  };
}

export function initialRanch(
  legacy: {
    enabled: boolean;
    pointerThrow: boolean;
    pets: TopPet[];
  },
  now = Date.now(),
  random = Math.random,
): RanchSave {
  const animals = legacy.pets.map((pet) =>
    animal(pet, !isStarterTopPet(pet.id)),
  );
  for (const [type, color] of [
    ["cat", defaultCatColor],
    ["fox", defaultFoxColor],
  ] as const) {
    if (animals.some((pet) => pet.type === type)) continue;
    let id = `ranch-${type}`;
    while (animals.some((pet) => pet.id === id)) id += "-new";
    animals.push(
      animal(
        {
          id,
          type,
          color,
          size: "small",
          side: type === "cat" ? "left" : "right",
        },
        false,
      ),
    );
  }
  const collectedCoats = coatCollection(animals);
  return {
    version: ranchVersion,
    growthClock: initialGrowthClock(now),
    offlineCoinsSince: now,
    revision: 0,
    balance: 0,
    slots: Math.min(maxTopPets, Math.max(2, legacy.pets.length)),
    shop: initialShop(collectedSpeciesCount(collectedCoats), now, random),
    ...(legacy.pets.every(({ id }) => isStarterTopPet(id)) && {
      starterOffer: { ...starterShopOffer },
    }),
    nextCoin: 1,
    enabled: legacy.enabled,
    pointerThrow: legacy.pointerThrow,
    animals: founders(animals).map(withRanchHistory),
    coins: [],
    collectedCrowns: 0,
    nextCrown: 1,
    crowns: [],
    collectedCoats,
    breeding: [],
    breedingStarts: [],
    nextAnimal: 1,
  };
}

export const outsideCount = (state: RanchSave) =>
  state.animals.filter(({ outside }) => outside).length;

export const ranchAnimalPrice = (type: PetKind) => ranchPrices[type];

export const ranchShopPremiumPercent = {
  standard: 0,
  creative: 30,
  gold: 60,
} as const;

export function ranchShopPrice({
  type,
  color,
}: Pick<ShopOffer, "type" | "color">) {
  const basePrice = ranchAnimalPrice(type);
  const premium = ranchShopPremiumPercent[appearanceGrade(type, color)];
  return basePrice + Math.ceil((basePrice * premium) / 100);
}

export function ranchStudyTerms(
  pet: RanchAnimal,
  destination: StudyDestination,
) {
  return nextStudy(pet, destination, ranchAnimalPrice(pet.type));
}

export function canStudyInAfrica(pet: RanchAnimal) {
  return growthStageBySize[pet.size] === "adult";
}

const saleRates = {
  ordinary: { juvenile: 45, subadult: 60, adult: 75 },
  bred: { juvenile: 75, subadult: 100, adult: 125 },
};
const coatPremium = { standard: 0, creative: 20 };
const bredSaleMargins = {
  juvenile: { base: 8, standard: 0, creative: 3 },
  subadult: { base: 16, standard: 0, creative: 4 },
  adult: { base: 28, standard: 0, creative: 6 },
};

export function ranchSalePrice(pet: RanchAnimal) {
  const grade = appearanceGrade(pet.type, pet.color);
  if (grade === "gold") return undefined;

  const stage = growthStageBySize[pet.size];
  if (
    pet.origin === "shop" &&
    stage === "adult" &&
    pet.purchasePrice !== undefined
  )
    return pet.purchasePrice + Math.ceil(pet.purchasePrice / 10);

  const bred = pet.origin === "bred";
  const basePrice = ranchAnimalPrice(pet.type);
  const saleBonus = traitEffect(pet.traits, "sale");
  const fullRate =
    saleRates[bred ? "bred" : "ordinary"][stage] +
    coatPremium[grade] +
    saleBonus;
  const quote = Math.max(
    1,
    Math.floor((basePrice * (bred ? fullRate : Math.min(90, fullRate))) / 100),
  );
  if (!bred || pet.legacyBredSale) return quote;

  const margin = bredSaleMargins[stage];
  const traitMargin =
    stage === "juvenile"
      ? 0
      : Math.min(8, Math.floor((basePrice * saleBonus) / 100));
  return Math.min(
    quote,
    baseBreedingFee(basePrice) + margin.base + margin[grade] + traitMargin,
  );
}

function nextAnimalId(state: RanchSave) {
  let id: string;
  do id = `ranch-animal-${state.nextAnimal++}`;
  while (
    state.animals.some((pet) => pet.id === id) ||
    state.breeding.some(({ child }) => child.id === id)
  );
  return id;
}

function addStudyCompanion(
  state: RanchSave,
  traveler: RanchAnimal,
  completed: number,
  random: () => number,
) {
  const { companionOdds } = studyDestinations.africa[completed];
  const { type, side } = traveler;
  const roll = random();
  const grade =
    roll < companionOdds.standard / 100
      ? "standard"
      : roll < (companionOdds.standard + companionOdds.creative) / 100
        ? "creative"
        : "gold";
  const colors = petColors[type].filter(
    (color) => appearanceGrade(type, color) === grade,
  );
  const color = colors[Math.floor(random() * colors.length)];
  const sex = rollSex(random);
  const trait = rollTrait(random);
  const companion: RanchAnimal = {
    ...animal(
      { id: nextAnimalId(state), type, color, size: "small", side },
      false,
    ),
    ...firstMatureStage(type),
    sex,
    traits: trait ? [trait] : [],
    origin: "study",
  };
  state.animals.push(companion);
  collectCoat(state, companion);
  const { id, size, traits } = companion;
  (state.studyReturns ??= []).push({
    id,
    type,
    color,
    size,
    sex,
    traits: [...traits],
  });
}

export function recoverNorthAmericaCoatResults(state: RanchSave) {
  const returns = state.studyReturns;
  if (!returns?.length) return false;
  let changed = false;
  for (const pet of state.animals) {
    if (
      pet.northAmericaFirstCoatChanged !== undefined ||
      studyCount(pet, "northAmerica") !== 1
    )
      continue;
    const firstReturnId = `northAmerica:${pet.id}`;
    const result = returns.find(
      ({ id }) => id === `${firstReturnId}:1` || id === firstReturnId,
    );
    if (!result || !("previousColor" in result)) continue;
    pet.northAmericaFirstCoatChanged = result.color !== result.previousColor;
    changed = true;
  }
  return changed;
}

function settleCoatEdit(
  state: RanchSave,
  pet: RanchAnimal,
  { coatEdit }: Extract<StudyTrip, { destination: "northAmerica" }>,
  term: number,
  random: () => number,
) {
  const { id, type, color: previousColor } = pet;
  const { odds, contribution } = coatEdit;
  const color = rollCoatEdit(pet, odds, random);
  const changedCoat = color !== previousColor;
  if (term === 1) pet.northAmericaFirstCoatChanged = changedCoat;
  const newCoat = changedCoat && !state.collectedCoats[type]?.includes(color);
  if (changedCoat) {
    if (!state.collectedCoats[type]?.includes(previousColor))
      collectCoat(state, pet);
    pet.color = color;
    collectCoat(state, pet);
  }
  const samples = (state.coatSamples ??= {});
  samples[type] = (samples[type] ?? 0) + contribution;
  (state.studyReturns ??= []).push({
    id: `northAmerica:${id}:${term}`,
    type,
    previousColor,
    color,
    contribution,
    newCoat,
  });
}

function settleTraitEdit(
  state: RanchSave,
  pet: RanchAnimal,
  { traitEdit }: Extract<StudyTrip, { destination: "asia" }>,
  term: number,
  random: () => number,
) {
  const { id, type, color } = pet;
  const { from, to, chance } = traitEdit;
  const index = pet.traits.indexOf(from);
  const success = index >= 0 && (chance === 1 || random() < chance);
  if (success) {
    pet.traits[index] = to;
    pet.studiedTraits = [
      ...(pet.studiedTraits ?? []).filter((trait) => trait !== from),
      to,
    ];
  }
  (state.studyReturns ??= []).push({
    id: `asia:${id}:${term}`,
    type,
    color,
    previousTrait: from,
    trait: success ? to : from,
  });
}

export function settleStudyTrips(
  state: RanchSave,
  now: number,
  random = Math.random,
) {
  let changed = false;
  for (const pet of state.animals) {
    const trip = pet.studyTrip;
    if (!trip || now < trip.returnAt) continue;
    const completed = studyCount(pet, trip.destination);
    const term = completed + 1;
    if (trip.destination === "africa")
      addStudyCompanion(state, pet, completed, random);
    if (trip.destination === "northAmerica")
      settleCoatEdit(state, pet, trip, term, random);
    if (trip.destination === "asia")
      settleTraitEdit(state, pet, trip, term, random);
    pet.studyCompleted ??= {};
    pet.studyCompleted[trip.destination] = term;
    delete pet.studyTrip;
    changed = true;
  }
  return changed;
}

function purchaseAnimal(state: RanchSave, item: ShopOffer): RanchResult {
  const price = ranchShopPrice(item);
  if (state.balance < price) return "balance";

  const pet: RanchAnimal = {
    ...animal(
      {
        id: nextAnimalId(state),
        type: item.type,
        color: item.color,
        size: "small",
        side: "left",
      },
      false,
    ),
    sex: item.sex,
    traits: [],
    origin: "shop",
    purchasePrice: price,
  };
  state.balance -= price;
  delete state.starterOffer;
  state.animals.push(pet);
  collectCoat(state, pet);
  return "ok";
}

function stockAnimal(offer: LegacyShopOffer, random: () => number): ShopOffer {
  return { ...offer, sex: rollSex(random) };
}

function initialShop(
  speciesCount: number,
  now: number,
  random: () => number,
): RanchShop {
  return {
    nextRefresh: now + shopRefreshInterval,
    paid: false,
    offers: drawOffers(speciesCount, shopOfferCount(speciesCount), random, 0),
  };
}

function drawOffers(
  speciesCount: number,
  count: number,
  random: () => number,
  crowns: number,
  previous: ShopOffer[] = [],
) {
  const odds = shopOddsWithCrowns(crowns);
  const available: Record<
    ReturnType<typeof appearanceGrade>,
    LegacyShopOffer[]
  > = {
    standard: [],
    creative: [],
    gold: [],
  };
  for (const { type, color, minSpecies, grade } of shopPool) {
    if (
      minSpecies <= speciesCount &&
      !previous.some((offer) => offer.type === type && offer.color === color)
    )
      available[grade].push({ type, color });
  }
  // Each tier has enough of each grade to replace a whole round.
  const offers = Array.from({ length: count }, () => {
    const roll = random();
    const grade =
      roll < odds.standard / 100
        ? "standard"
        : roll < 1 - odds.gold / 100
          ? "creative"
          : "gold";
    const pool = available[grade];
    return pool.splice(Math.floor(random() * pool.length), 1)[0];
  });
  // Draw the visible coats first so adding stock attributes doesn't affect their odds.
  return offers.map((offer) => stockAnimal(offer, random));
}

export const shopRound = ({
  nextRefresh,
  paid,
}: Pick<RanchShop, "nextRefresh" | "paid">) => `${nextRefresh}:${Number(paid)}`;

export function affordableOffer(state: RanchSave, balance: number) {
  const { starterOffer } = state;
  if (starterOffer && ranchShopPrice(starterOffer) <= balance)
    return starterOffer;
  return state.shop.offers.find(
    (offer) => !offer.sold && ranchShopPrice(offer) <= balance,
  );
}

export function preservesPurchase(state: RanchSave, price: number) {
  return (
    state.animals.length > 0 ||
    state.breeding.length > 0 ||
    !!affordableOffer(state, state.balance - price)
  );
}

function restock(state: RanchSave, random: () => number) {
  const speciesCount = collectedSpeciesCount(state.collectedCoats);
  const reserve =
    state.animals.length === 0 && state.breeding.length === 0
      ? affordableOffer(state, state.balance)
      : undefined;
  const offers = drawOffers(
    speciesCount,
    shopOfferCount(speciesCount, state.shop.extraSlots),
    random,
    state.collectedCrowns,
    state.shop.offers,
  );
  if (
    reserve &&
    reserve !== state.starterOffer &&
    !offers.some((offer) => ranchShopPrice(offer) <= state.balance)
  ) {
    // A saved offer can outlast the rules that put it in stock.
    const eligible = ranchShopTiers.some(
      ({ minSpecies, species }) =>
        minSpecies <= speciesCount && species.includes(reserve.type),
    );
    offers[offers.length - 1] = eligible
      ? reserve
      : stockAnimal(starterShopOffer, random);
  }
  state.shop.offers = offers;
}

export function settleRanchShop(
  state: RanchSave,
  now: number,
  random = Math.random,
) {
  const shop = state.shop;
  if (now < shop.nextRefresh) return false;
  const elapsed = now - shop.nextRefresh;
  shop.nextRefresh =
    now + shopRefreshInterval - (elapsed % shopRefreshInterval);
  restock(state, random);
  shop.paid = false;
  return true;
}

function recordPlay(pet: RanchAnimal, { from, until }: PlaySample) {
  const latest = Math.max(until, pet.recentPlay.at(-1)?.[1] ?? until);
  const cutoff = latest - intervalHistory;
  from = Math.max(from, cutoff);
  if (until <= from) return 0;
  const previous = pet.recentPlay.filter(([, end]) => end > cutoff);
  let added = until - from;
  for (const [start, end] of previous)
    added -= Math.max(0, Math.min(end, until) - Math.max(start, from));
  if (!added) return 0;

  const ordered: Interval[] = [...previous, [from, until]];
  ordered.sort(([left], [right]) => left - right);
  const merged: Interval[] = [];
  for (const [start, end] of ordered) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  pet.recentPlay = merged;
  return added;
}

function coinSlotsForAnimal(state: RanchSave, animal: string) {
  return (
    maxUncollectedCoinsPerAnimal -
    state.coins.filter((coin) => coin.animal === animal).length
  );
}

function coinDropValue(drop: RanchCoin) {
  return drop.diamond ? diamondCoinValue : 1;
}

export function ranchCoinProduction(pet: RanchAnimal, drops: RanchCoin[]) {
  let total = pet.collectedCoinValue ?? 0;
  for (const drop of drops) {
    if (drop.animal === pet.id) total += coinDropValue(drop);
  }
  return total;
}

function dropPosition({
  side,
  position,
  railOffsetY,
}: DropPosition): DropPosition {
  return railOffsetY === undefined
    ? { side, position }
    : { side, position, railOffsetY };
}

function dropCoin(
  state: RanchSave,
  pet: RanchAnimal,
  location: DropPosition,
  random: () => number,
) {
  const drop: RanchCoin = {
    id: state.nextCoin++,
    animal: pet.id,
    ...dropPosition(location),
  };
  const chance = diamondDropChance(appearanceGrade(pet.type, pet.color));
  if (chance > 0 && random() < chance) drop.diamond = true;
  state.coins.push(drop);
}

function crownSlotsForAnimal(state: RanchSave, animal: string, limit: number) {
  return limit - state.crowns.filter((crown) => crown.animal === animal).length;
}

function dropCrown(state: RanchSave, animal: string, location: DropPosition) {
  state.crowns.push({
    id: state.nextCrown++,
    animal,
    ...dropPosition(location),
  });
}

function failuresBeforeDrop(chance: number, random: () => number) {
  return chance === 1
    ? 0
    : Math.floor(Math.log1p(-random()) / Math.log1p(-chance));
}

export function petCoinChance(
  pet: Pick<RanchAnimal, "traits">,
  size: RanchAnimal["size"],
) {
  return (
    coinDropChances[growthStageBySize[size]] +
    (growthStageBySize[size] === "juvenile"
      ? 0
      : traitEffect(pet.traits, "coinChance") / 100)
  );
}

function firstOfflineCoinAt(
  firstRollAt: number,
  earned: number,
  stages: readonly OfflineGrowthStage[],
  skippedOfflineMs: number,
  pet: RanchAnimal,
  random: () => number,
) {
  let at = firstRollAt;
  for (let i = 0; i < stages.length && at <= earned; i++) {
    const next = stages[i + 1];
    const until = next
      ? (next.from - skippedOfflineMs) * offlineCoinRate
      : Infinity;
    // A roll exactly at the growth boundary belongs to the next stage.
    const rolls = Math.min(
      1 + Math.floor((earned - at) / dropInterval),
      Math.ceil((until - at) / dropInterval),
    );
    if (rolls <= 0) continue;

    // Sample the first successful roll within this stage in constant time.
    const chance = petCoinChance(pet, stages[i].size);
    const failures = failuresBeforeDrop(chance, random);
    if (failures < rolls) return at + failures * dropInterval;
    at += rolls * dropInterval;
  }
}

export function settleOfflineCoins(
  state: RanchSave,
  elapsedMs: number,
  {
    growth,
    random = Math.random,
  }: {
    growth?: OfflineGrowth;
    random?: () => number;
  } = {},
) {
  if (!state.enabled || elapsedMs <= 0) return false;
  const earned = elapsedMs * offlineCoinRate;
  const skippedOfflineMs = growth ? growth.offlineTime - elapsedMs : 0;
  const available = Math.max(0, maxUncollectedCoins - state.coins.length);
  const drops: { pet: RanchAnimal; at: number }[] = [];
  for (const pet of state.animals) {
    if (!pet.outside) continue;
    let rollAt = dropInterval - pet.playTime;
    pet.playTime = (pet.playTime + earned) % dropInterval;
    if (!available || rollAt > earned) continue;

    const stages = growth?.offlineStages.get(pet.id) ?? [
      { size: pet.size, from: 0 },
    ];
    const limit = Math.min(available, coinSlotsForAnimal(state, pet.id));
    for (let count = 0; count < limit && rollAt <= earned; count++) {
      const at = firstOfflineCoinAt(
        rollAt,
        earned,
        stages,
        skippedOfflineMs,
        pet,
        random,
      );
      if (at === undefined) break;
      drops.push({ pet, at });
      rollAt = at + dropInterval;
    }
  }

  drops.sort((left, right) => left.at - right.at);
  const accepted = drops.slice(0, available);
  for (const { pet } of accepted)
    dropCoin(state, pet, { side: pet.side, position: 0.5 }, random);
  return accepted.length > 0;
}

export function settleOfflineCrowns(
  state: RanchSave,
  elapsedMs: number,
  random = Math.random,
) {
  if (!state.enabled || elapsedMs <= 0) return false;
  const earned = elapsedMs * offlineCrownRate;
  const drops: { pet: RanchAnimal; at: number }[] = [];
  for (const pet of state.animals) {
    if (!pet.outside || pet.studyTrip) continue;
    const term = completedStudyTerm(pet);
    if (!term) continue;
    const progress = (pet.crownPlayTime ?? 0) % crownDropInterval;
    let rollAt = crownDropInterval - progress;
    pet.crownPlayTime = (progress + earned) % crownDropInterval;
    if (rollAt > earned) continue;

    const limit = crownSlotsForAnimal(state, pet.id, term.crownLimit);
    for (let count = 0; count < limit && rollAt <= earned; count++) {
      const at =
        rollAt +
        failuresBeforeDrop(term.crownChance, random) * crownDropInterval;
      if (at > earned) break;
      drops.push({ pet, at });
      rollAt = at + crownDropInterval;
    }
  }
  drops.sort((left, right) => left.at - right.at);
  for (const { pet } of drops)
    dropCrown(state, pet.id, { side: pet.side, position: 0.5 });
  return drops.length > 0;
}

function planStudyTrip(
  state: RanchSave,
  booking: AnimalStudyBooking,
  balance: number,
  random: () => number,
  now: number,
) {
  const pet = state.animals.find(({ id }) => id === booking.id);
  if (pet && breedingBusy(state, pet.id, now)) return "unavailable";
  if (
    !pet ||
    pet.studyTrip ||
    studyCount(pet, booking.destination) !== booking.completed
  )
    return "unchanged";
  const term = ranchStudyTerms(pet, booking.destination);
  if (!term) return "unchanged";
  if (!meetsMinimumStudyAge(pet)) return "unavailable";
  if (booking.destination === "africa" && !canStudyInAfrica(pet))
    return "unavailable";
  const samples = state.coatSamples?.[pet.type] ?? 0;
  if (booking.destination === "northAmerica") {
    if (northAmericaStudyRestriction(pet)) return "unavailable";
    if (booking.expectedSamples !== samples) return "unchanged";
  }
  if (balance < term.price) return "balance";
  const departure = Math.max(now, state.growthClock.at);
  const returnAt = departure + term.duration;
  let trip: StudyTrip;
  if (booking.destination === "asia") {
    const traitEdit = rollTraitStudyEdit(pet.traits, random);
    if (!traitEdit) return "unchanged";
    trip = { destination: booking.destination, returnAt, traitEdit };
  } else if (booking.destination === "northAmerica") {
    trip = {
      destination: booking.destination,
      returnAt,
      coatEdit: {
        odds: coatEditOdds(pet, samples),
        contribution: coatSampleContribution(pet),
      },
    };
  } else {
    trip = { destination: booking.destination, returnAt };
  }
  return { pet, trip, departure, price: term.price };
}

function startStudyTrips(
  state: RanchSave,
  bookings: AnimalStudyBooking[],
  random: () => number,
  now: number,
): RanchResult {
  if (!bookings.length) return "unchanged";
  const planned = new Set<string>();
  const trips = [];
  let balance = state.balance;
  for (const booking of bookings) {
    if (planned.has(booking.id)) return "unchanged";
    const plan = planStudyTrip(state, booking, balance, random, now);
    if (typeof plan === "string") return plan;
    balance -= plan.price;
    planned.add(booking.id);
    trips.push({ ...plan, term: booking.completed + 1 });
  }
  for (const { pet, trip, departure, term } of trips) {
    pet.outside = false;
    pet.studyTrip = trip;
    recordRanchEvent(pet, {
      kind: "study",
      destination: trip.destination,
      term,
      at: departure,
    });
  }
  state.balance = balance;
  return "ok";
}

export function applyRanchAction(
  state: RanchSave,
  action: RanchAction,
  random = Math.random,
  now = Date.now(),
): RanchResult {
  switch (action.kind) {
    case "pickup": {
      const index = state.coins.findIndex(({ id }) => id === action.id);
      if (index < 0) return "unchanged";
      const [drop] = state.coins.splice(index, 1);
      const value = coinDropValue(drop);
      state.balance += value;
      const pet = state.animals.find(({ id }) => id === drop.animal);
      if (pet) pet.collectedCoinValue = (pet.collectedCoinValue ?? 0) + value;
      return "ok";
    }
    case "pickupCrown": {
      const index = state.crowns.findIndex(({ id }) => id === action.id);
      if (index < 0) return "unchanged";
      state.crowns.splice(index, 1);
      state.collectedCrowns++;
      return "ok";
    }
    case "dismissStudyReturn": {
      const returns = state.studyReturns;
      const index = returns?.findIndex(({ id }) => id === action.id) ?? -1;
      if (!returns || index < 0) return "unchanged";
      returns.splice(index, 1);
      return "ok";
    }
    case "startStudy":
      return startStudyTrips(state, [action], random, now);
    case "startStudyBatch":
      return startStudyTrips(state, action.bookings, random, now);
    case "startBreeding": {
      const [firstId, secondId] = action.parents;
      const first = state.animals.find(({ id }) => id === firstId);
      const second = state.animals.find(({ id }) => id === secondId);
      if (
        !first ||
        !second ||
        first.type !== second.type ||
        first.sex === second.sex ||
        !canBreed(state, first, now) ||
        !canBreed(state, second, now)
      )
        return "unavailable";
      const starts = recentBreedingStarts(state, now);
      if (starts.length >= breedingStartLimit) return "breedingLimit";
      const { price, duration } = breedingTerms(
        ranchAnimalPrice(first.type),
        first,
        second,
      );
      if (state.balance < price) return "balance";
      const color =
        chooseWeighted(breedingColors(first, second), random) ?? first.color;
      const child: RanchAnimal = {
        ...animal(
          {
            id: nextAnimalId(state),
            type: first.type,
            color,
            size: "small",
            side: first.side,
          },
          false,
        ),
        sex: rollSex(random),
        traits: [],
        traitSource: {
          parents: [first.traits, second.traits],
          ...((first.studiedTraits || second.studiedTraits) && {
            studied: [first.studiedTraits, second.studiedTraits],
          }),
        },
        origin: "bred",
      };
      state.balance -= price;
      const startedAt = Math.max(
        now,
        state.growthClock.at,
        starts.at(-1) ?? now,
      );
      state.breedingStarts = [...starts, startedAt];
      state.breeding.push({
        parents: [parentSnapshot(first), parentSnapshot(second)],
        readyAt: startedAt + duration,
        fee: price,
        child,
      });
      return "ok";
    }
    case "claimBreeding": {
      const index = state.breeding.findIndex(
        ({ child }) => child.id === action.id,
      );
      if (index < 0) return "unchanged";
      const { readyAt, child } = state.breeding[index];
      if (now < readyAt) return "notReady";
      state.breeding.splice(index, 1);
      state.animals.push(child);
      collectCoat(state, child);
      return "ok";
    }
    case "sellAnimal": {
      const index = state.animals.findIndex(({ id }) => id === action.id);
      if (index < 0) return "unchanged";
      const pet = state.animals[index];
      const price = ranchSalePrice(pet);
      if (price === undefined) return "goldSaleBlocked";
      if (pet.studyTrip || breedingBusy(state, pet.id, now))
        return "unavailable";
      if (price !== action.price) return "priceChanged";
      if (
        state.animals.length === 1 &&
        !state.breeding.length &&
        !affordableOffer(state, state.balance + price)
      )
        return "keepAnimal";
      state.animals.splice(index, 1);
      state.balance += price;
      return "ok";
    }
    case "buySlot": {
      if (action.slots !== state.slots || state.slots >= maxRanchSlots)
        return "unchanged";
      const price = slotPrices[state.slots - 2];
      if (state.balance < price) return "balance";
      if (!preservesPurchase(state, price)) return "keepAnimal";
      state.balance -= price;
      state.slots++;
      return "ok";
    }
    case "buyShopSlot": {
      const { shop } = state;
      const extraSlots = shop.extraSlots ?? 0;
      const speciesCount = collectedSpeciesCount(state.collectedCoats);
      if (
        action.extraSlots !== extraSlots ||
        extraSlots >= maxExtraShopSlots ||
        ranchShopTier(speciesCount).id !== "professional"
      )
        return "unchanged";
      if (state.balance < shopSlotPrice) return "balance";
      if (!preservesPurchase(state, shopSlotPrice)) return "keepAnimal";
      const [offer] = drawOffers(
        speciesCount,
        1,
        random,
        state.collectedCrowns,
        shop.offers,
      );
      state.balance -= shopSlotPrice;
      shop.extraSlots = extraSlots + 1;
      shop.offers.push(offer);
      return "ok";
    }
    case "refreshShop": {
      const shop = state.shop;
      if (action.round !== shopRound(shop) || shop.paid) return "unchanged";
      if (state.balance < shopRefreshPrice) return "balance";
      if (!preservesPurchase(state, shopRefreshPrice)) return "keepAnimal";
      state.balance -= shopRefreshPrice;
      restock(state, random);
      shop.paid = true;
      return "ok";
    }
    case "buyAnimal":
    case "buyStarterAnimal": {
      let item = state.starterOffer;
      if (action.kind === "buyAnimal") {
        if (action.round !== shopRound(state.shop)) return "unchanged";
        item = state.shop.offers.find(
          ({ type, color }) => type === action.type && color === action.color,
        );
      }
      if (!item || item.sold) return "unchanged";
      const result = purchaseAnimal(state, item);
      if (result === "ok" && action.kind === "buyAnimal") item.sold = true;
      return result;
    }
    case "play": {
      if (!state.enabled) return "unchanged";
      let changed = false;
      for (const sample of action.samples) {
        const pet = state.animals.find(
          ({ id, outside, studyTrip }) =>
            id === sample.id && outside && !studyTrip,
        );
        if (!pet) continue;
        const added = recordPlay(pet, sample);
        if (!added) continue;
        changed = true;
        pet.playTime += added;
        while (pet.playTime >= dropInterval) {
          pet.playTime -= dropInterval;
          if (
            state.coins.length < maxUncollectedCoins &&
            coinSlotsForAnimal(state, pet.id) > 0 &&
            random() < petCoinChance(pet, pet.size)
          )
            dropCoin(state, pet, sample, random);
        }
        const term = completedStudyTerm(pet);
        if (term) {
          const progress =
            ((pet.crownPlayTime ?? 0) % crownDropInterval) + added;
          pet.crownPlayTime = progress % crownDropInterval;
          for (
            let rolls = Math.floor(progress / crownDropInterval);
            rolls > 0 &&
            crownSlotsForAnimal(state, pet.id, term.crownLimit) > 0;
            rolls--
          ) {
            if (random() < term.crownChance) dropCrown(state, pet.id, sample);
          }
        }
      }
      return changed ? "ok" : "unchanged";
    }
    case "preferences":
      if (
        Object.entries(action.changes).every(
          ([key, value]) => state[key as keyof RanchSave] === value,
        )
      )
        return "unchanged";
      Object.assign(state, action.changes);
      return "ok";
    default: {
      const pet = state.animals.find(({ id }) => id === action.id);
      if (!pet || pet.studyTrip) return "unchanged";
      if (action.kind === "send") {
        if (pet.outside) return "unchanged";
        if (outsideCount(state) >= state.slots) return "slots";
        pet.outside = true;
      } else if (action.kind === "recall") {
        if (!pet.outside) return "unchanged";
        pet.outside = false;
      } else if (action.kind === "moveSide") {
        if (pet.side === action.side) return "unchanged";
        pet.side = action.side;
      } else return "unchanged";
      return "ok";
    }
  }
}
