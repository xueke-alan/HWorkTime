export interface TextFooterStatus {
  kind: "text";
  label: string;
  text: string;
  actionId?: string;
  actionLabel?: string;
}

export interface PlaybackFooterStatus {
  kind: "playback";
  title: string;
  paused: boolean;
  canControl: boolean;
}

export interface PetFooterStatus {
  kind: "pet";
  name: string;
  growthText: string;
  sprite: string;
  frameSize: number;
  pose: "awake" | "asleep" | "egg" | "empty";
  hunger: number | null;
  moodLevel: "bored" | "neutral" | "amused" | null;
  actionLabel: string;
  openLabel: string;
  hintText: string;
}

export type FooterStatus = Readonly<
  TextFooterStatus | PlaybackFooterStatus | PetFooterStatus
>;
export type FooterSnapshot = readonly Readonly<{
  appId: string;
  status: FooterStatus;
}>[];
type FooterListener = (snapshot: FooterSnapshot) => void;

function sameStatus(current: FooterStatus | null, next: FooterStatus | null) {
  if (current === next) return true;
  if (current?.kind === "text" && next?.kind === "text")
    return (
      current.label === next.label &&
      current.text === next.text &&
      current.actionId === next.actionId &&
      current.actionLabel === next.actionLabel
    );
  if (current?.kind === "playback" && next?.kind === "playback")
    return (
      current.title === next.title &&
      current.paused === next.paused &&
      current.canControl === next.canControl
    );
  if (current?.kind === "pet" && next?.kind === "pet")
    return (
      current.name === next.name &&
      current.growthText === next.growthText &&
      current.sprite === next.sprite &&
      current.frameSize === next.frameSize &&
      current.pose === next.pose &&
      current.hunger === next.hunger &&
      current.moodLevel === next.moodLevel &&
      current.actionLabel === next.actionLabel &&
      current.openLabel === next.openLabel &&
      current.hintText === next.hintText
    );
  return false;
}

/**
 * Applications publish display data and own their command handlers.
 * const app = WorkTimeApp.services.appBridge.register("example");
 * app.publishFooter({ kind: "text", label: "Example", text: "Ready" });
 * app.dispose(); // Call when the application is unloaded.
 */
export function createAppBridge() {
  const apps = new Map<
    string,
    { actions: Map<string, () => void>; status: FooterStatus | null }
  >();
  const listeners = new Set<FooterListener>();
  let snapshot: FooterSnapshot = Object.freeze([]);

  function notify() {
    const entries = [];
    for (const [appId, { status }] of apps)
      if (status) entries.push(Object.freeze({ appId, status }));
    const next = (snapshot = Object.freeze(entries));
    for (const listener of listeners) {
      // A listener can publish a newer snapshot while handling this one.
      if (snapshot !== next) break;
      listener(next);
    }
  }

  return {
    register(appId: string, actions: Record<string, () => void> = {}) {
      if (apps.has(appId)) throw new Error(`App already registered: ${appId}`);
      const app = {
        actions: new Map(Object.entries(actions)),
        status: null as FooterStatus | null,
      };
      apps.set(appId, app);
      return {
        publishFooter(status: FooterStatus | null) {
          if (apps.get(appId) !== app || sameStatus(app.status, status)) return;
          app.status = status && Object.freeze({ ...status });
          notify();
        },
        dispose() {
          if (apps.get(appId) !== app) return;
          apps.delete(appId);
          if (app.status) notify();
        },
      };
    },
    subscribeFooter(listener: FooterListener) {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch(appId: string, actionId: string) {
      const action = apps.get(appId)?.actions.get(actionId);
      if (!action) return false;
      action();
      return true;
    },
  };
}
