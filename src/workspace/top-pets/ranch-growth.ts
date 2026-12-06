import profiles from "./ranch-growth-profiles.json";
import type { PetKind } from "./pet-catalog";
import { recordRanchEvent } from "./ranch-history";
import type { RanchAnimal, RanchSave } from "./ranch-rules";
import {
  generateMatureTraits,
  traitEffect,
  type RanchTrait,
} from "./ranch-traits";

const hour = 60 * 60 * 1000;
export const offlineGrowthLimitHours = 12;
export const offlineGrowthRate = 0.5;
export const growthHeartbeat = 30_000;
export const pennedGrowthRate = 0.2;
export const freeRangeGrowthRate = 1.5;

export const growthStageBySize = {
  nano: "juvenile",
  small: "juvenile",
  medium: "subadult",
  large: "adult",
} as const satisfies Record<RanchAnimal["size"], string>;

const twoStages = { adultAt: 6 * hour, subadultAt: undefined };
const threeStages = { adultAt: 9 * hour, subadultAt: 3 * hour };

function growthThresholds(type: PetKind) {
  return profiles[type] === 3 ? threeStages : twoStages;
}

export function firstMatureStage(type: PetKind) {
  const { adultAt, subadultAt } = growthThresholds(type);
  return subadultAt === undefined
    ? { size: "large" as const, growthMs: adultAt }
    : { size: "medium" as const, growthMs: subadultAt };
}

function growthRate(outside: boolean, traits: readonly RanchTrait[]) {
  const baseRate = outside ? freeRangeGrowthRate : pennedGrowthRate;
  return (baseRate * (100 + traitEffect(traits, "growth"))) / 100;
}

export function nextGrowthStage({
  type,
  growthMs,
  outside,
  traits,
}: Pick<RanchAnimal, "type" | "growthMs" | "outside" | "traits">) {
  const { adultAt, subadultAt } = growthThresholds(type);
  const rate = growthRate(
    outside,
    growthMs < (subadultAt ?? adultAt) ? [] : traits,
  );
  if (subadultAt !== undefined && growthMs < subadultAt)
    return {
      size: "medium" as const,
      remainingMs: (subadultAt - growthMs) / rate,
    };
  if (growthMs < adultAt)
    return { size: "large" as const, remainingMs: (adultAt - growthMs) / rate };
}

export interface GrowthClock {
  at: number;
  offlineUsed: number;
  visibleUntil: Record<string, number>;
}

export interface GrowthPresence {
  id: string;
  visible: boolean;
  visibleSince?: number;
}

export interface OfflineGrowthStage {
  size: RanchAnimal["size"];
  from: number;
}

export interface OfflineGrowth {
  offlineTime: number;
  offlineStages: ReadonlyMap<string, readonly OfflineGrowthStage[]>;
}

export const initialGrowthClock = (now: number): GrowthClock => ({
  at: now,
  offlineUsed: 0,
  visibleUntil: {},
});

export function settleGrowth(
  save: RanchSave,
  now: number,
  presence?: GrowthPresence,
) {
  const clock = save.growthClock;
  const offlineStages = new Map<string, OfflineGrowthStage[]>();
  if (now < clock.at) {
    // A rollback must neither rewind the checkpoint nor renew a stale lease.
    if (!presence || presence.visible || !(presence.id in clock.visibleUntil))
      return {
        changed: false,
        stageChanged: false,
        offlineTime: 0,
        offlineStages,
      };
    delete clock.visibleUntil[presence.id];
    return {
      changed: true,
      stageChanged: false,
      offlineTime: 0,
      offlineStages,
    };
  }

  let onlineUntil = clock.at;
  for (const expiry of Object.values(clock.visibleUntil))
    onlineUntil = Math.max(onlineUntil, Math.min(now, expiry));
  if (
    presence?.visibleSince !== undefined &&
    presence.visibleSince <= clock.at &&
    now <= (clock.visibleUntil[presence.id] ?? -Infinity) + 1000
  )
    onlineUntil = now;

  const online = onlineUntil - clock.at;
  const offlineTime = now - onlineUntil;
  const offlineUsed = online > 0 ? 0 : clock.offlineUsed;
  const offline = Math.min(
    offlineTime,
    offlineGrowthLimitHours * hour - offlineUsed,
  );
  const earned = online + offline * offlineGrowthRate;
  const stageTime = (after: number) =>
    clock.at +
    (after <= online ? after : online + (after - online) / offlineGrowthRate);
  let stageChanged = false;
  if (earned > 0) {
    for (const pet of save.animals) {
      const { adultAt, subadultAt } = growthThresholds(pet.type);
      const start = pet.growthMs;
      const maturityAt = subadultAt ?? adultAt;
      const juvenile = start < maturityAt;
      const rate = growthRate(pet.outside, juvenile ? [] : pet.traits);
      const subadultAfter =
        subadultAt === undefined ? Infinity : (subadultAt - start) / rate;
      let adultAfter = (adultAt - start) / rate;
      let growth = start + earned * rate;
      const maturityAfter = (maturityAt - start) / rate;
      if (juvenile && earned >= maturityAfter) {
        pet.traits = generateMatureTraits(pet.id, pet.traitSource);
        delete pet.traitSource;
        if (subadultAt !== undefined) {
          // Apply the new rate only to the part of the interval after maturation.
          const matureRate = growthRate(pet.outside, pet.traits);
          adultAfter = maturityAfter + (adultAt - maturityAt) / matureRate;
          growth = maturityAt + (earned - maturityAfter) * matureRate;
        }
      }
      const size =
        earned >= adultAfter
          ? "large"
          : earned >= subadultAfter
            ? "medium"
            : "small";
      pet.growthMs = size === "large" ? adultAt : growth;
      if (offline > 0 && pet.outside) {
        const startSize =
          online >= adultAfter
            ? "large"
            : online >= subadultAfter
              ? "medium"
              : "small";
        if (startSize !== size) {
          const stages: OfflineGrowthStage[] = [{ size: startSize, from: 0 }];
          if (startSize === "small" && earned >= subadultAfter)
            stages.push({
              size: "medium",
              from: (subadultAfter - online) / offlineGrowthRate,
            });
          if (size === "large")
            stages.push({
              size: "large",
              from: (adultAfter - online) / offlineGrowthRate,
            });
          offlineStages.set(pet.id, stages);
        }
      }
      if (pet.size !== size) {
        if (
          growthStageBySize[pet.size] === "juvenile" &&
          subadultAt !== undefined &&
          earned >= subadultAfter
        )
          recordRanchEvent(pet, {
            kind: "subadult",
            at: stageTime(subadultAfter),
          });
        if (size === "large")
          recordRanchEvent(pet, { kind: "adult", at: stageTime(adultAfter) });
        pet.size = size;
        stageChanged = true;
      }
    }
  }

  const nextOfflineUsed = presence?.visible ? 0 : offlineUsed + offline;
  let changed = clock.at !== now || clock.offlineUsed !== nextOfflineUsed;
  clock.at = now;
  clock.offlineUsed = nextOfflineUsed;
  for (const [id, expiry] of Object.entries(clock.visibleUntil)) {
    if (expiry > now && !(presence?.id === id && !presence.visible)) continue;
    delete clock.visibleUntil[id];
    changed = true;
  }
  if (
    presence?.visible &&
    clock.visibleUntil[presence.id] !== now + growthHeartbeat
  ) {
    clock.visibleUntil[presence.id] = now + growthHeartbeat;
    changed = true;
  }
  return { changed, stageChanged, offlineTime, offlineStages };
}
