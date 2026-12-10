import { useSyncExternalStore } from "react";
import { petColors } from "./pet-roster";
import { getTopPets, petSizes, type TopPet } from "./pet-store";
import {
  growthHeartbeat,
  settleGrowth,
  type GrowthPresence,
} from "./ranch-growth";
import {
  applyRanchAction,
  initialRanch,
  maxExtraShopSlots,
  migrateRanch,
  ranchVersion,
  recoverNorthAmericaCoatResults,
  settleOfflineCoins,
  settleOfflineCrowns,
  settleRanchShop,
  settleStudyTrips,
  type LegacyRanchSave,
  type RanchAction,
  type RanchAnimal,
  type RanchResult,
  type RanchSave,
} from "./ranch-rules";
import { studyDestinations } from "./ranch-study";

const database = "worktime-zoo-ranch";
const store = "ranch";
const changeKey = "worktime.zoo-ranch.changed";
let connection: Promise<IDBDatabase> | undefined;
let starting: Promise<void> | undefined;
let channel: BroadcastChannel | undefined;
let listening = false;
let heartbeat: number | undefined;
let visibleSince: number | undefined;
const presenceId =
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
type Snapshot = { save?: RanchSave; outside?: TopPet[]; failed: boolean };
let snapshot: Snapshot = { failed: false };
const listeners = new Set<() => void>();

function openDatabase() {
  if (connection) return connection;
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(database, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(Error("Ranch database upgrade blocked"));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      resolve(db);
    };
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

function readSave(save: LegacyRanchSave | RanchSave, now: number) {
  if (
    !Number.isInteger(save.version) ||
    save.version < 1 ||
    save.version > ranchVersion
  )
    throw Error("Unsupported ranch save");
  return save.version === ranchVersion ? save : migrateRanch(save, now);
}

const isRecord = (value: unknown) =>
  !!value && typeof value === "object" && !Array.isArray(value);
const isRecordList = (value: unknown) =>
  Array.isArray(value) && value.every(isRecord);
const isAppearance = (value: Pick<TopPet, "type" | "color">) =>
  !!value &&
  Object.hasOwn(petColors, value.type) &&
  typeof value.color === "string";
const isAnimal = (pet: RanchAnimal) =>
  isAppearance(pet) &&
  typeof pet.id === "string" &&
  petSizes.includes(pet.size) &&
  (pet.side === "left" || pet.side === "right") &&
  Array.isArray(pet.traits) &&
  isRecordList(pet.history) &&
  Array.isArray(pet.recentPlay) &&
  pet.recentPlay.every(
    (interval) =>
      Array.isArray(interval) &&
      interval.length === 2 &&
      interval.every(Number.isFinite),
  ) &&
  Number.isFinite(pet.growthMs) &&
  Number.isFinite(pet.affinity) &&
  Number.isFinite(pet.playTime) &&
  (!pet.studyTrip ||
    (Object.hasOwn(studyDestinations, pet.studyTrip.destination) &&
      Number.isFinite(pet.studyTrip.returnAt) &&
      (pet.studyTrip.destination !== "asia" ||
        isRecord(pet.studyTrip.traitEdit)) &&
      (pet.studyTrip.destination !== "northAmerica" ||
        (isRecord(pet.studyTrip.coatEdit?.odds) &&
          Number.isFinite(pet.studyTrip.coatEdit.contribution)))));

function validateBackup(value: unknown): RanchSave {
  if (!isRecord(value)) throw Error("Invalid ranch save");
  const save = readSave(value as RanchSave | LegacyRanchSave, Date.now());
  const extraSlots = save.shop?.extraSlots ?? 0;
  if (
    ![
      save.revision,
      save.balance,
      save.slots,
      save.nextAnimal,
      save.nextCoin,
      save.nextCrown,
      save.collectedCrowns,
    ].every((number) => Number.isSafeInteger(number) && number >= 0) ||
    typeof save.enabled !== "boolean" ||
    typeof save.pointerThrow !== "boolean" ||
    !Array.isArray(save.animals) ||
    !save.animals.every(isAnimal) ||
    !Array.isArray(save.shop?.offers) ||
    !save.shop.offers.every(isAppearance) ||
    !Number.isSafeInteger(extraSlots) ||
    extraSlots < 0 ||
    extraSlots > maxExtraShopSlots ||
    !Number.isFinite(save.shop.nextRefresh) ||
    !Number.isFinite(save.growthClock?.at) ||
    !Number.isFinite(save.growthClock.offlineUsed) ||
    !isRecord(save.growthClock.visibleUntil) ||
    !isRecord(save.collectedCoats) ||
    !Object.values(save.collectedCoats).every(Array.isArray) ||
    !isRecordList(save.coins) ||
    !isRecordList(save.crowns) ||
    (save.studyReturns !== undefined &&
      (!Array.isArray(save.studyReturns) ||
        !save.studyReturns.every(isAppearance))) ||
    !Array.isArray(save.breedingStarts) ||
    !Array.isArray(save.breeding) ||
    !save.breeding.every(
      (job) =>
        job &&
        Number.isFinite(job.readyAt) &&
        Array.isArray(job.parents) &&
        job.parents.length === 2 &&
        job.parents.every(isAppearance) &&
        isAnimal(job.child),
    )
  )
    throw Error("Invalid ranch save");
  return save;
}

async function captureBackup() {
  const db = await openDatabase();
  return new Promise<RanchSave | undefined>((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).get("current");
    tx.onabort = () => reject(tx.error ?? Error("Ranch backup failed"));
    tx.oncomplete = () => {
      try {
        resolve(
          request.result === undefined
            ? undefined
            : validateBackup(request.result),
        );
      } catch (error) {
        reject(error);
      }
    };
  });
}

async function replaceBackup<T extends { persisted: boolean }>(
  save: RanchSave,
  apply: () => Promise<T>,
) {
  const db = await openDatabase();
  const { result, restored } = await new Promise<{
    result: T;
    restored: RanchSave;
  }>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const records = tx.objectStore(store);
    const request = records.get("current");
    let result: T | undefined;
    let restored: RanchSave;
    let failure: unknown;
    let settled = false;
    tx.onabort = () => {
      if (result && !result.persisted) resolve({ result, restored });
      else reject(failure ?? tx.error ?? Error("Ranch restore failed"));
    };
    tx.oncomplete = () => resolve({ result: result!, restored });
    request.onsuccess = () => {
      const revision = request.result?.revision;
      restored = {
        ...save,
        revision:
          Math.max(
            Number.isSafeInteger(revision) ? revision : 0,
            snapshot.save?.revision ?? 0,
          ) + 1,
        growthClock: { ...save.growthClock, visibleUntil: {} },
      };
      records.put(restored, "current").onsuccess = () => {
        void Promise.resolve()
          .then(apply)
          .then(
            (saved) => {
              result = saved;
              settled = true;
            },
            (error) => {
              failure = error;
              settled = true;
            },
          );
        // Keep the write pending while the work archive restores. Other ranch
        // actions wait, and an unsuccessful work restore aborts this write.
        function waitForWork() {
          if (!settled) records.count("current").onsuccess = waitForWork;
          else if (!result?.persisted) tx.abort();
        }
        waitForWork();
      };
    };
  });
  if (result.persisted) {
    publish(restored);
    notifyTabs(restored.revision);
  }
  return result;
}

export const ranchBackup = {
  capture: captureBackup,
  validate: validateBackup,
  replace: replaceBackup,
};

function publish(save = snapshot.save, failed = false) {
  if (save && snapshot.save && save.revision < snapshot.save.revision) return;
  if (save?.revision === snapshot.save?.revision && failed === snapshot.failed)
    return;
  let outside = snapshot.outside;
  if (save) {
    const pets = save.animals
      .filter(({ outside }) => outside)
      .map(({ id, type, size, color, side }) => ({
        id,
        type,
        size,
        color,
        side,
      }));
    if (
      outside?.length !== pets.length ||
      pets.some((pet, n) => {
        const old = outside?.[n];
        return (
          !old ||
          pet.id !== old.id ||
          pet.type !== old.type ||
          pet.color !== old.color ||
          pet.side !== old.side ||
          pet.size !== old.size
        );
      })
    )
      outside = pets;
  }
  snapshot = { save, outside, failed };
  for (const listener of listeners) listener();
}

async function transact(action?: RanchAction, presence?: GrowthPresence) {
  const db = await openDatabase();
  return new Promise<{ save: RanchSave; result: RanchResult; notify: boolean }>(
    (resolve, reject) => {
      const transaction = db.transaction(store, "readwrite");
      const records = transaction.objectStore(store);
      const request = records.get("current");
      let save: RanchSave;
      let result: RanchResult = "unchanged";
      let notify = false;
      let error: unknown;
      request.onsuccess = () => {
        try {
          const existing = request.result as
            LegacyRanchSave | RanchSave | undefined;
          const now = Date.now();
          save = existing
            ? readSave(existing, now)
            : initialRanch(getTopPets(), now);
          const coatResultsRecovered = recoverNorthAmericaCoatResults(save);
          const studyAffectsGrowth = save.animals.some(
            ({ studyTrip }) =>
              (studyTrip?.destination === "africa" ||
                studyTrip?.destination === "asia") &&
              studyTrip.returnAt <= now,
          );
          const growth =
            action || presence || studyAffectsGrowth
              ? settleGrowth(save, now, presence)
              : undefined;
          const startsOfflineCoins = save.offlineCoinsSince === undefined;
          save.offlineCoinsSince ??= now;
          const elapsedOffline = growth
            ? Math.min(growth.offlineTime, now - save.offlineCoinsSince)
            : 0;
          const coinsDropped = settleOfflineCoins(save, elapsedOffline, {
            growth,
          });
          const crownsDropped = settleOfflineCrowns(save, elapsedOffline);
          const studyChanged = settleStudyTrips(save, now);
          const shopChanged = settleRanchShop(save, now);
          if (action) result = applyRanchAction(save, action, Math.random, now);
          notify =
            existing?.version !== ranchVersion ||
            coatResultsRecovered ||
            shopChanged ||
            coinsDropped ||
            crownsDropped ||
            studyChanged ||
            result === "ok" ||
            !!growth?.stageChanged;
          if (notify || growth?.changed || startsOfflineCoins) {
            save.revision++;
            records.put(save, "current");
          }
        } catch (failure) {
          error = failure;
          transaction.abort();
        }
      };
      transaction.onabort = () => reject(error ?? transaction.error);
      transaction.oncomplete = () => resolve({ save, result, notify });
    },
  );
}

function refresh(presence?: GrowthPresence) {
  return transact(undefined, presence)
    .then(({ save, notify }) => {
      publish(save);
      if (notify) notifyTabs(save.revision);
    })
    .catch(() => publish(undefined, true));
}

function storageChanged(event: StorageEvent) {
  if (event.key === changeKey) void refresh();
}

function setVisible(visible: boolean) {
  if (visible) visibleSince ??= Date.now();
  const presence = { id: presenceId, visible, visibleSince };
  if (!visible) visibleSince = undefined;
  return refresh(presence);
}

function visibilityChanged() {
  void setVisible(window.document.visibilityState === "visible");
}

function pageHidden() {
  if (visibleSince !== undefined) void setVisible(false);
}

export function startRanch() {
  if (!listening) {
    listening = true;
    try {
      if (typeof window.BroadcastChannel === "function")
        channel = new window.BroadcastChannel(database);
    } catch {
      // Some local file contexts do not provide a broadcast origin.
    }
    if (channel) channel.onmessage = () => void refresh();
    else window.addEventListener("storage", storageChanged);
    if (window.document) {
      window.document.addEventListener("visibilitychange", visibilityChanged);
      window.addEventListener("pageshow", visibilityChanged);
      window.addEventListener("pagehide", pageHidden);
      heartbeat = window.setInterval(() => {
        if (
          visibleSince !== undefined &&
          window.document.visibilityState === "visible"
        )
          void setVisible(true);
      }, growthHeartbeat);
    }
  }
  starting ??= (
    window.document
      ? setVisible(window.document.visibilityState === "visible")
      : refresh()
  ).finally(() => {
    starting = undefined;
  });
  return starting;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!listening) void startRanch();
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    channel?.close();
    channel = undefined;
    window.removeEventListener("storage", storageChanged);
    if (window.document) {
      window.document.removeEventListener(
        "visibilitychange",
        visibilityChanged,
      );
      window.removeEventListener("pageshow", visibilityChanged);
      window.removeEventListener("pagehide", pageHidden);
      window.clearInterval(heartbeat);
      heartbeat = undefined;
      pageHidden();
    }
    listening = false;
  };
}

export const getRanch = () => snapshot;
export const useRanch = () => useSyncExternalStore(subscribe, getRanch);
export const retryRanch = startRanch;

export async function runRanch(
  action: RanchAction,
): Promise<RanchResult | "failed"> {
  try {
    const { save, result, notify } = await transact(action);
    publish(save);
    if (notify) notifyTabs(save.revision);
    return result;
  } catch {
    publish(undefined, true);
    return "failed";
  }
}

function notifyTabs(revision: number) {
  try {
    if (channel) channel.postMessage(revision);
    else if (!listening && typeof window.BroadcastChannel === "function") {
      const sender = new window.BroadcastChannel(database);
      try {
        sender.postMessage(revision);
      } finally {
        sender.close();
      }
    } else localStorage.setItem(changeKey, String(revision));
  } catch {
    // The next action still reads the committed save in its transaction.
  }
}
