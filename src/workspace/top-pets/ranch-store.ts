import { useSyncExternalStore } from "react";
import { getTopPets, type TopPet } from "./pet-store";
import {
  growthHeartbeat,
  settleGrowth,
  type GrowthPresence,
} from "./ranch-growth";
import {
  applyRanchAction,
  initialRanch,
  migrateRanch,
  ranchVersion,
  recoverNorthAmericaCoatResults,
  settleOfflineCoins,
  settleOfflineCrowns,
  settleRanchShop,
  settleStudyTrips,
  type LegacyRanchSave,
  type RanchAction,
  type RanchResult,
  type RanchSave,
} from "./ranch-rules";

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
          if (
            existing &&
            existing.version !== 1 &&
            existing.version !== 2 &&
            existing.version !== 3 &&
            existing.version !== 4 &&
            existing.version !== 5 &&
            existing.version !== 6 &&
            existing.version !== 7 &&
            existing.version !== 8 &&
            existing.version !== 9 &&
            existing.version !== 10 &&
            existing.version !== 11 &&
            existing.version !== 12 &&
            existing.version !== 13 &&
            existing.version !== 14 &&
            existing.version !== 15 &&
            existing.version !== 16 &&
            existing.version !== 17 &&
            existing.version !== 18 &&
            existing.version !== ranchVersion
          )
            throw Error("Unsupported ranch save");
          const now = Date.now();
          save =
            existing?.version === ranchVersion
              ? existing
              : existing
                ? migrateRanch(existing, now)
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
    else localStorage.setItem(changeKey, String(revision));
  } catch {
    // The next action still reads the committed save in its transaction.
  }
}
