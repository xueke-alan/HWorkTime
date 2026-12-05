import profiles from "./ranch-growth-profiles.json";
import type { PetKind } from "./pet-catalog";
import type { RanchAnimal, RanchSave } from "./ranch-rules";

const hour = 60 * 60 * 1000;
const offlineLimit = 12 * hour;
export const growthHeartbeat = 30_000;
export const freeRangeGrowthRate = 1.5;

const twoStages = { adultAt: 6 * hour, subadultAt: undefined };
const threeStages = { adultAt: 9 * hour, subadultAt: 3 * hour };

function growthThresholds(type: PetKind) {
  return profiles[type] === 3 ? threeStages : twoStages;
}

function growthRate(outside: boolean) {
  return outside ? freeRangeGrowthRate : 1;
}

export function nextGrowthStage({
  type,
  growthMs,
  outside,
}: Pick<RanchAnimal, "type" | "growthMs" | "outside">) {
  const { adultAt, subadultAt } = growthThresholds(type);
  const rate = growthRate(outside);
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
  if (now < clock.at) {
    // A rollback must neither rewind the checkpoint nor renew a stale lease.
    if (!presence || presence.visible || !(presence.id in clock.visibleUntil))
      return { changed: false, stageChanged: false };
    delete clock.visibleUntil[presence.id];
    return { changed: true, stageChanged: false };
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
  const offlineUsed = online > 0 ? 0 : clock.offlineUsed;
  const offline = Math.min(now - onlineUntil, offlineLimit - offlineUsed);
  const earned = online + offline / 2;
  let stageChanged = false;
  if (earned > 0) {
    for (const pet of save.animals) {
      const { adultAt, subadultAt } = growthThresholds(pet.type);
      pet.growthMs = Math.min(
        adultAt,
        pet.growthMs + earned * growthRate(pet.outside),
      );
      const size =
        pet.growthMs >= adultAt
          ? "large"
          : subadultAt !== undefined && pet.growthMs >= subadultAt
            ? "medium"
            : "small";
      if (pet.size !== size) {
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
  return { changed, stageChanged };
}
