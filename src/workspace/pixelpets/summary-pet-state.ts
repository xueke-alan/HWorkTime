import { useSyncExternalStore } from "react";
import {
  DEFAULT_DOG_BREED,
  DOG_PATTERNS,
  PATTERNS,
  type CatHome,
  type PetSpecies,
} from "./cat-live.js";

const key = "worktime.pixelpets.v1";
const initialHome: CatHome = {
  home: 0.5,
  homeScope: "summary",
};
const initial = {
  ...initialHome,
  enabled: false,
  species: "cat" as PetSpecies,
  dog: { ...initialHome, breed: DEFAULT_DOG_BREED },
  coat: "Tuxedo",
};

export type SummaryPetState = typeof initial;

function readHome(saved: Partial<CatHome> | null): CatHome {
  if (!saved || typeof saved !== "object") return initialHome;
  return {
    home:
      typeof saved.home === "number" && Number.isFinite(saved.home)
        ? Math.max(0, Math.min(1, saved.home))
        : initialHome.home,
    homeScope: saved.homeScope === "footer" ? "footer" : "summary",
  };
}

function readSummaryPet(): SummaryPetState {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved || typeof saved !== "object") return initial;
    return {
      ...readHome(saved),
      enabled: saved.enabled === true,
      species: saved.species === "dog" ? "dog" : "cat",
      dog: {
        ...readHome(saved.dog),
        breed: DOG_PATTERNS.some(({ name }) => name === saved.dog?.breed)
          ? saved.dog.breed
          : DEFAULT_DOG_BREED,
      },
      coat: PATTERNS.some(({ name }) => name === saved.coat)
        ? saved.coat
        : initial.coat,
    };
  } catch {
    return initial;
  }
}

let current: SummaryPetState | undefined;
const listeners = new Set<() => void>();

export function getSummaryPet() {
  return (current ??= readSummaryPet());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSummaryPet() {
  return useSyncExternalStore(subscribe, getSummaryPet);
}

export function updateSummaryPet(
  update: (state: SummaryPetState) => SummaryPetState,
) {
  const previous = getSummaryPet();
  const state = update(previous);
  if (state === previous) return;
  current = state;
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // The in-memory pet stays usable when browser storage is unavailable.
  }
  for (const listener of listeners) listener();
}
