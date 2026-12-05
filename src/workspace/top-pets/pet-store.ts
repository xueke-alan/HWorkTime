import { useSyncExternalStore } from "react";
import {
  catalog,
  defaultCatColor,
  defaultFoxColor,
  type PetKind,
} from "./pet-catalog";

export const petSizes = ["nano", "small", "medium", "large"] as const;
export const maxTopPets = 7;
export type PetSize = (typeof petSizes)[number];
export type PetSide = "left" | "right";

export interface TopPet {
  id: string;
  type: PetKind;
  color: string;
  size: PetSize;
  side: PetSide;
}

export type TopPetDraft = Pick<TopPet, "type" | "color" | "size">;

export interface PetCheckpoint {
  position: number;
  action: string;
  facing: -1 | 1;
  upper?: boolean;
  friendId?: string;
}

interface PetState {
  enabled: boolean;
  pointerThrow: boolean;
  pets: TopPet[];
}

const storageKey = "worktime.top-pets.v1";
const checkpointKey = "worktime.top-pets.positions.v1";
const ranchCheckpointKey = "worktime.zoo-ranch.positions.v1";
const legacyStarters = new Map<string, Pick<TopPet, "type" | "color">>([
  ["first-cat", { type: "cat", color: defaultCatColor }],
  ["first-fox", { type: "fox", color: defaultFoxColor }],
]);
const defaults: PetState = {
  enabled: true,
  pointerThrow: false,
  pets: [],
};

export const isStarterTopPet = (id: string) => legacyStarters.has(id);

const checkpoints = new Map<string, PetCheckpoint>();
const listeners = new Set<() => void>();
let current: PetState | undefined;

const legacyColors: Partial<Record<PetKind, Record<string, string>>> = {
  bunny: { white: "snow-white", purple: "taupe", gray: "taupe" },
  cat: {
    black: "gold-eyed-black",
    brown: "warm-brown",
    gray: "light-blue-gray",
    lightbrown: "warm-brown",
    orange: "orange-tabby",
    white: "gray-light-face",
    blue: "light-blue-gray",
    solid_white: "gray-light-face",
    chocolate: "warm-brown",
    cream: "gray-light-face",
    brown_tabby: "warm-brown",
    silver_tabby: "light-blue-gray",
    ginger_tabby: "orange-tabby",
    cream_tabby: "orange-tabby",
    gray_white: "gray-light-face",
    ginger_white: "orange-tabby",
    tabby_white: "gray-light-face",
    tortoiseshell: "gold-eyed-black",
    dilute_tortie: "light-blue-gray",
    calico: "orange-tabby",
    dilute_calico: "gray-light-face",
    seal_point: "warm-brown",
    blue_point: "light-blue-gray",
  },
  chicken: { white: "white-feathers", brown: "red-brown", gray: "barred" },
  dog: {
    black: "black-tan",
    brown: "chocolate",
    white: "cream",
    red: "golden",
    akita: "golden",
  },
  fox: { red: "red-fox", white: "snow-white" },
  frog: { red: "mud-brown", green: "moss", blue: "dark-green-spots" },
  panda: { black: "cool-gray-white", brown: "brown-white" },
  raccoon: { gray: "silver-gray", gray_jimothy: "silver-gray" },
  squirrel: {
    gray: "silver-gray",
    black: "ink-black",
    brown: "redwood",
    purple: "silver-gray",
    white: "silver-gray",
  },
  turtle: { green: "olive", orange: "dark-yellow-shell" },
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function storedPetKind(type: unknown) {
  return type === "cat-extra" ? "cat" : type;
}

function parsePet(value: unknown, index: number): Omit<TopPet, "id"> {
  if (!object(value) || typeof value.type !== "string")
    throw Error("Invalid pet");
  const type = storedPetKind(value.type) as PetKind;
  if (!Object.hasOwn(catalog, type)) throw Error("Unknown pet");
  const colors = catalog[type].colors;
  const color = value.color === "null" ? "" : value.color;
  if (color != null && typeof color !== "string") throw Error("Invalid color");
  const aliases = legacyColors[type];
  const migratedColor =
    color && aliases && Object.hasOwn(aliases, color) ? aliases[color] : color;
  if (value.size != null && !petSizes.includes(value.size as PetSize))
    throw Error("Invalid size");
  if (value.side != null && value.side !== "left" && value.side !== "right")
    throw Error("Invalid side");
  return {
    type,
    color:
      migratedColor && colors.includes(migratedColor)
        ? migratedColor
        : colors[0],
    size: (value.size as PetSize | undefined) ?? "small",
    side: value.side ?? (index % 2 ? "right" : "left"),
  };
}

function readState(): PetState {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(storageKey) ?? "null",
    );
    if (!object(saved) || !Array.isArray(saved.pets)) return defaults;
    const ids = new Set<string>();
    const pets: TopPet[] = [];
    let updated = false;
    for (const [index, value] of saved.pets.entries()) {
      if (pets.length === maxTopPets) break;
      if (!object(value) || typeof value.id !== "string" || ids.has(value.id))
        continue;
      try {
        const pet = { ...parsePet(value, index), id: value.id };
        ids.add(pet.id);
        const starter = legacyStarters.get(pet.id);
        // Movement could save the old starters even without a settings edit.
        if (
          starter?.type === pet.type &&
          starter.color === pet.color &&
          pet.size === "small"
        )
          continue;
        pets.push(pet);
        updated ||=
          value.type !== pet.type ||
          value.color !== pet.color ||
          Object.hasOwn(value, "name");
      } catch {
        // Ignore invalid entries before counting towards the roster limit.
      }
    }
    const state = {
      enabled: saved.enabled !== false,
      pointerThrow: saved.pointerThrow === true,
      pets,
    };
    if (updated || saved.pets.length !== pets.length) persist(state);
    return state;
  } catch {
    return defaults;
  }
}

export function getTopPets() {
  if (current) return current;
  current = readState();
  for (const [id, checkpoint] of readCheckpoints(current.pets, checkpointKey))
    checkpoints.set(id, checkpoint);
  return current;
}

function readCheckpoints(pets: readonly TopPet[], key: string) {
  const values = new Map<string, PetCheckpoint>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!object(saved)) return values;
    for (const pet of pets) {
      const checkpoint = saved[pet.id];
      if (
        !object(checkpoint) ||
        checkpoint.side !== pet.side ||
        storedPetKind(checkpoint.type) !== pet.type ||
        typeof checkpoint.position !== "number" ||
        !Number.isFinite(checkpoint.position)
      )
        continue;
      values.set(pet.id, {
        position: Math.max(0, Math.min(1, checkpoint.position)),
        action:
          typeof checkpoint.action === "string"
            ? checkpoint.action
            : "sit-idle",
        facing: checkpoint.facing === -1 ? -1 : 1,
        upper: checkpoint.upper === true,
        friendId:
          typeof checkpoint.friendId === "string"
            ? checkpoint.friendId
            : undefined,
      });
    }
  } catch {
    // A missing checkpoint leaves the pet at its starting position.
  }
  return values;
}

export function readRanchCheckpoints(pets: readonly TopPet[]) {
  return new Map([
    ...readCheckpoints(pets, checkpointKey),
    ...readCheckpoints(pets, ranchCheckpointKey),
  ]);
}

export function saveRanchCheckpoints(
  pets: readonly TopPet[],
  values: ReadonlyMap<string, PetCheckpoint>,
) {
  const saved = readRanchCheckpoints(pets);
  try {
    localStorage.setItem(
      ranchCheckpointKey,
      JSON.stringify(
        Object.fromEntries(
          pets.flatMap(({ id, type, side }) => {
            const point = values.get(id) ?? saved.get(id);
            return point ? [[id, { ...point, type, side }]] : [];
          }),
        ),
      ),
    );
  } catch {
    // Animation positions can fall back to the starting positions.
  }
}

function persist(state: PetState) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Keep the current roster usable if browser storage is unavailable.
  }
}

function syncRoster(event: StorageEvent) {
  if (event.key !== storageKey && event.key !== null) return;
  current = readState();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", syncRoster);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", syncRoster);
  };
}

export function useTopPets() {
  return useSyncExternalStore(subscribe, getTopPets);
}

function updateTopPets(update: (state: PetState) => PetState) {
  const state = getTopPets();
  const next = update(state);
  if (next === state) return;
  current = next;
  persist(next);
  for (const listener of listeners) listener();
}

export function setTopPetPreferences(
  changes: Partial<Pick<PetState, "enabled" | "pointerThrow">>,
) {
  updateTopPets((state) => ({ ...state, ...changes }));
}

export function getPetCheckpoint(id: string) {
  return checkpoints.get(id);
}

export function savePetCheckpoints(values: ReadonlyMap<string, PetCheckpoint>) {
  for (const { id } of getTopPets().pets) {
    const checkpoint = values.get(id);
    if (checkpoint) checkpoints.set(id, checkpoint);
  }
  // Animation snapshots must never overwrite roster edits from another tab.
  try {
    localStorage.setItem(
      checkpointKey,
      JSON.stringify(
        Object.fromEntries(
          getTopPets().pets.flatMap(({ id, type, side }) => {
            const checkpoint = checkpoints.get(id);
            return checkpoint ? [[id, { ...checkpoint, type, side }]] : [];
          }),
        ),
      ),
    );
  } catch {
    // The scene continues to hold the positions in memory.
  }
}

let idSequence = 0;
function newPetId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${++idSequence}`;
}

export function addTopPet(pet: TopPetDraft) {
  const { pets } = getTopPets();
  if (pets.length >= maxTopPets) return false;
  const left = pets.filter(({ side }) => side === "left").length;
  const side = left <= pets.length - left ? "left" : "right";
  const entry = { ...parsePet({ ...pet, side }, 0), id: newPetId() };
  updateTopPets((state) => ({ ...state, pets: [...state.pets, entry] }));
  return true;
}

export function removeTopPet(id: string) {
  checkpoints.delete(id);
  updateTopPets((state) => ({
    ...state,
    pets: state.pets.filter((pet) => pet.id !== id),
  }));
  savePetCheckpoints(checkpoints);
}

export function editTopPet(id: string, draft: TopPetDraft) {
  const fields = parsePet(draft, 0);
  updateTopPets((state) => ({
    ...state,
    pets: state.pets.map((pet) =>
      pet.id === id ? { ...fields, id, side: pet.side } : pet,
    ),
  }));
}

export function moveTopPet(
  id: string,
  side: PetSide,
  checkpoint?: PetCheckpoint,
) {
  if (checkpoint) checkpoints.set(id, checkpoint);
  updateTopPets((state) => ({
    ...state,
    pets: state.pets.map((pet) => (pet.id === id ? { ...pet, side } : pet)),
  }));
  if (checkpoint) savePetCheckpoints(checkpoints);
}
