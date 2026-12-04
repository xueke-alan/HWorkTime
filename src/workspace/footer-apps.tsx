import { Fragment } from "react";
import { mountView } from "../mount-view";
import { FooterPlayback } from "../music/playback";
import type { FooterSnapshot, FooterStatus } from "./app-bridge";
import {
  MoodAnnoyedIcon,
  MoodEmptyIcon,
  MoodHappyIcon,
  SaladIcon,
} from "../tabler-icons";

const moodIcons = {
  bored: MoodAnnoyedIcon,
  neutral: MoodEmptyIcon,
  amused: MoodHappyIcon,
};

function FooterApp({
  status,
  action,
}: {
  status: Exclude<FooterStatus, { kind: "playback" }>;
  action: (id: string) => void;
}) {
  if (status.kind === "pet") {
    const MoodIcon = status.moodLevel && moodIcons[status.moodLevel];
    return (
      <button
        type="button"
        className={`site-app-status-button site-pet-status${MoodIcon ? "" : " site-app-status"}`}
        aria-label={status.actionLabel}
        aria-expanded={false}
        aria-controls="siteHint"
        data-hint="detail"
        data-hint-trigger="click"
        data-hint-text={status.hintText}
        data-hint-pet-name={status.name}
        data-hint-pet-open-label={status.openLabel}
        data-hint-pet-growth={status.growthText}
        data-hint-pet-sprite={status.sprite}
        data-hint-pet-frame-size={status.frameSize}
        data-hint-pet-pose={status.pose}
      >
        {MoodIcon ? (
          <>
            <MoodIcon size={19} />
            <span className="site-pet-hunger">
              <SaladIcon size={18} />
              <span>{status.hunger}</span>
            </span>
          </>
        ) : (
          status.hintText
        )}
      </button>
    );
  }
  const text = `${status.label} · ${status.text}`;
  const { actionId, actionLabel } = status;
  if (actionId)
    return (
      <button
        type="button"
        className="site-app-status site-app-status-button"
        title={text}
        aria-label={actionLabel ? `${actionLabel} · ${text}` : text}
        onClick={() => action(actionId)}
      >
        {text}
      </button>
    );
  return (
    <span className="site-app-status" title={text}>
      {text}
    </span>
  );
}

export function mountFooterApps(
  host: HTMLElement,
  bridge = WorkTimeApp.services.appBridge,
) {
  const mount = host.ownerDocument.createElement("span");
  mount.style.display = "contents";
  host.prepend(mount);
  const view = mountView(mount);
  let entries: FooterSnapshot = [];
  let rendered: FooterSnapshot = [];
  function removePlayback(appId: string) {
    if (entries.some((entry) => entry.appId === appId)) return;
    rendered = rendered.filter((entry) => entry.appId !== appId);
    render();
  }
  function render() {
    const active = new Set(entries.map(({ appId }) => appId));
    const next = [...entries];
    rendered.forEach((entry, index) => {
      if (entry.status.kind === "playback" && !active.has(entry.appId))
        next.splice(index, 0, entry);
    });
    rendered = next;
    view.render(
      rendered.map(({ appId, status }) => {
        const action = (id: string) => bridge.dispatch(appId, id);
        return status.kind === "playback" ? (
          <FooterPlayback
            key={appId}
            appId={appId}
            state={status}
            closing={!active.has(appId)}
            onClosed={removePlayback}
            action={action}
          />
        ) : (
          <Fragment key={appId}>
            <FooterApp status={status} action={action} />
            <span className="site-footer-divider" aria-hidden="true" />
          </Fragment>
        );
      }),
    );
  }
  const unsubscribe = bridge.subscribeFooter((snapshot) => {
    entries = snapshot;
    render();
  });
  return () => {
    unsubscribe();
    view.dispose();
    mount.remove();
  };
}
