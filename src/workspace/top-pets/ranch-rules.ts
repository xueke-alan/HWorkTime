import {
  catalog,
  defaultCatColor,
  defaultFoxColor,
  type PetKind,
} from "./pet-catalog";
import {
  isStarterTopPet,
  maxTopPets,
  type TopPet,
  type PetSide,
} from "./pet-store";
import { initialGrowthClock, type GrowthClock } from "./ranch-growth";
import { appearanceGrade } from "./ranch-appearance";

const ranchPrices = {
  cat: 6,
  fox: 6,
  bunny: 6,
  dog: 12,
  chicken: 20,
  turtle: 30,
  bat: 35,
  kitten: 35,
  crane: 35,
  crow: 35,
  deer: 35,
  falcon: 45,
  frog: 45,
  goat: 45,
  "baby-axolotl": 45,
  puppy: 45,
  "baby-fox": 55,
  "baby-hedgehog": 55,
  "baby-otter": 55,
  piglet: 55,
  lion: 55,
  mouse: 65,
  owl: 65,
  panda: 65,
  parrot: 65,
  pig: 65,
  raccoon: 75,
  sheep: 75,
  squirrel: 75,
  tiger: 75,
  wolf: 75,
} satisfies Record<PetKind, number>;

const starterColors: Partial<Record<PetKind, string>> = {
  cat: defaultCatColor,
  fox: defaultFoxColor,
};
export const ranchSpecies = (Object.keys(ranchPrices) as PetKind[]).map(
  (type) => ({
    type,
    color: starterColors[type] ?? catalog[type].colors[0],
  }),
);
export const slotPrices = [10, 18, 28, 42, 60];
const initialRanchCapacity = 7;
export const ranchShopTiers: readonly {
  minCapacity: number;
  species: readonly PetKind[];
}[] = [
  {
    minCapacity: initialRanchCapacity,
    species: ["cat", "fox", "bunny", "dog", "chicken", "turtle", "kitten"],
  },
  {
    minCapacity: 9,
    species: ["bat", "crane", "crow", "deer", "frog", "goat", "puppy"],
  },
  {
    minCapacity: 12,
    species: [
      "falcon",
      "baby-axolotl",
      "baby-fox",
      "baby-hedgehog",
      "baby-otter",
      "piglet",
      "lion",
      "mouse",
    ],
  },
  {
    minCapacity: 15,
    species: [
      "owl",
      "panda",
      "parrot",
      "pig",
      "raccoon",
      "sheep",
      "squirrel",
      "tiger",
      "wolf",
    ],
  },
];
export const ranchShopOdds = {
  standard: 90,
  creative: 9.5,
  gold: 0.5,
} as const;
export const shopOfferCount = 3;
const shopPool = ranchShopTiers.flatMap(({ minCapacity, species }) =>
  species.flatMap((type) =>
    catalog[type].colors.map((color) => ({
      type,
      color,
      minCapacity,
      grade: appearanceGrade(type, color),
    })),
  ),
);
export const ranchExpansionPrice = (capacity: number) =>
  10 + (capacity - initialRanchCapacity) * 2;
export const shopRefreshPrice = 5;
export const shopRefreshInterval = 3_600_000;
export const dropInterval = 30_000;
const intervalHistory = 60_000;

type Interval = [from: number, until: number];
export interface RanchAnimal extends TopPet {
  collectedColors?: string[];
  outside: boolean;
  affinity: number;
  growthMs: number;
  playTime: number;
  recentPlay: Interval[];
}
export interface RanchCoin {
  id: number;
  animal: string;
  side: PetSide;
  position: number;
}
type ShopOffer = { type: PetKind; color: string; sold?: boolean };
type RanchShop = { nextRefresh: number; paid: boolean; offers: ShopOffer[] };

export interface RanchSave {
  version: 3;
  growthClock: GrowthClock;
  revision: number;
  balance: number;
  slots: number;
  capacity: number;
  shop: RanchShop;
  nextCoin: number;
  enabled: boolean;
  pointerThrow: boolean;
  animals: RanchAnimal[];
  coins: RanchCoin[];
}
type GrowthRanchSave = Omit<RanchSave, "version" | "capacity" | "shop"> & {
  version: 2;
};
export type LegacyRanchSave =
  | GrowthRanchSave
  | (Omit<GrowthRanchSave, "version" | "growthClock" | "animals"> & {
      version: 1;
      animals: Omit<RanchAnimal, "growthMs">[];
    });

export function migrateRanch(
  save: LegacyRanchSave,
  now: number,
  random = Math.random,
): RanchSave {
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
  const capacity = Math.max(initialRanchCapacity, grown.animals.length);
  return {
    ...grown,
    version: 3,
    capacity,
    shop: initialShop(capacity, now, random),
  };
}
export interface PlaySample {
  id: string;
  side: PetSide;
  position: number;
  from: number;
  until: number;
}
export type RanchAction =
  | { kind: "send" | "recall"; id: string }
  | { kind: "moveSide"; id: string; side: PetSide }
  | { kind: "buyAnimal"; type: PetKind; color: string; round: string }
  | { kind: "buySlot"; slots: number }
  | { kind: "expandRanch"; capacity: number }
  | { kind: "refreshShop"; round: string }
  | { kind: "pickup"; id: number }
  | {
      kind: "preferences";
      changes: Partial<Pick<RanchSave, "enabled" | "pointerThrow">>;
    }
  | { kind: "play"; samples: PlaySample[] };
export type RanchResult = "ok" | "unchanged" | "balance" | "slots" | "capacity";

function animal(pet: TopPet, outside: boolean): RanchAnimal {
  return {
    ...pet,
    size: "small",
    outside,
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
  const capacity = Math.max(initialRanchCapacity, animals.length);
  return {
    version: 3,
    growthClock: initialGrowthClock(now),
    revision: 0,
    balance: 0,
    slots: Math.min(maxTopPets, Math.max(2, legacy.pets.length)),
    capacity,
    shop: initialShop(capacity, now, random),
    nextCoin: 1,
    enabled: legacy.enabled,
    pointerThrow: legacy.pointerThrow,
    animals,
    coins: [],
  };
}

export const outsideCount = (state: RanchSave) =>
  state.animals.filter(({ outside }) => outside).length;

export const ranchAnimalPrice = (type: PetKind) => ranchPrices[type];

function initialShop(
  capacity: number,
  now: number,
  random: () => number,
): RanchShop {
  return {
    nextRefresh: now + shopRefreshInterval,
    paid: false,
    offers: drawOffers(capacity, random),
  };
}

function drawOffers(
  capacity: number,
  random: () => number,
  previous: ShopOffer[] = [],
) {
  const available: Record<ReturnType<typeof appearanceGrade>, ShopOffer[]> = {
    standard: [],
    creative: [],
    gold: [],
  };
  for (const { type, color, minCapacity, grade } of shopPool) {
    if (
      minCapacity <= capacity &&
      !previous.some((offer) => offer.type === type && offer.color === color)
    )
      available[grade].push({ type, color });
  }
  // Even the first tier has enough of each grade to replace a whole round.
  return Array.from({ length: shopOfferCount }, () => {
    const roll = random();
    const grade =
      roll < ranchShopOdds.standard / 100
        ? "standard"
        : roll < 1 - ranchShopOdds.gold / 100
          ? "creative"
          : "gold";
    const pool = available[grade];
    return pool.splice(Math.floor(random() * pool.length), 1)[0];
  });
}

export const shopRound = ({ nextRefresh, paid }: RanchShop) =>
  `${nextRefresh}:${Number(paid)}`;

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
  shop.offers = drawOffers(state.capacity, random, shop.offers);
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

export function applyRanchAction(
  state: RanchSave,
  action: RanchAction,
  random = Math.random,
): RanchResult {
  switch (action.kind) {
    case "pickup": {
      const index = state.coins.findIndex(({ id }) => id === action.id);
      if (index < 0) return "unchanged";
      state.coins.splice(index, 1);
      state.balance++;
      return "ok";
    }
    case "buySlot": {
      if (action.slots !== state.slots || state.slots >= maxTopPets)
        return "unchanged";
      const price = slotPrices[state.slots - 2];
      if (state.balance < price) return "balance";
      state.balance -= price;
      state.slots++;
      return "ok";
    }
    case "expandRanch": {
      if (action.capacity !== state.capacity) return "unchanged";
      const price = ranchExpansionPrice(state.capacity);
      if (state.balance < price) return "balance";
      state.balance -= price;
      state.capacity++;
      return "ok";
    }
    case "refreshShop": {
      const shop = state.shop;
      if (action.round !== shopRound(shop) || shop.paid) return "unchanged";
      if (state.balance < shopRefreshPrice) return "balance";
      state.balance -= shopRefreshPrice;
      shop.offers = drawOffers(state.capacity, random, shop.offers);
      shop.paid = true;
      return "ok";
    }
    case "buyAnimal": {
      if (action.round !== shopRound(state.shop)) return "unchanged";
      const item = state.shop.offers.find(
        ({ type, color }) => type === action.type && color === action.color,
      );
      if (!item || item.sold) return "unchanged";
      if (state.animals.length >= state.capacity) return "capacity";
      const price = ranchAnimalPrice(item.type);
      if (state.balance < price) return "balance";
      let nextId = state.animals.length + 1;
      let id = `ranch-${item.type}-${nextId}`;
      while (state.animals.some((pet) => pet.id === id))
        id = `ranch-${item.type}-${++nextId}`;
      state.balance -= price;
      item.sold = true;
      state.animals.push(
        animal(
          {
            id,
            type: item.type,
            color: item.color,
            size: "small",
            side: "left",
          },
          false,
        ),
      );
      return "ok";
    }
    case "play": {
      if (!state.enabled) return "unchanged";
      let changed = false;
      for (const sample of action.samples) {
        const pet = state.animals.find(
          ({ id, outside }) => id === sample.id && outside,
        );
        if (!pet) continue;
        const added = recordPlay(pet, sample);
        if (!added) continue;
        changed = true;
        pet.playTime += added;
        while (pet.playTime >= dropInterval) {
          pet.playTime -= dropInterval;
          if (
            state.coins.length < 5 &&
            !state.coins.some(({ animal }) => animal === pet.id) &&
            random() < 0.25
          )
            state.coins.push({
              id: state.nextCoin++,
              animal: pet.id,
              side: sample.side,
              position: sample.position,
            });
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
      if (!pet) return "unchanged";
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
