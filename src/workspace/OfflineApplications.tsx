import { useState } from "react";
import Button from "antd/es/button";
import { useLanguage } from "../ApplicationTheme";
import Select from "../components/Select";

type Pack = {
  id: string;
  nameKey: string;
  size: number;
  ready: boolean;
  partial?: boolean;
  development?: boolean;
};
type Reply = { apps?: Pack[]; ready?: boolean; error?: boolean };

async function request(action: string, id?: string): Promise<Reply> {
  const worker = (await navigator.serviceWorker?.getRegistration())?.active;
  if (!worker) throw Error("offline.unavailable");
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }: MessageEvent<Reply>) => {
      channel.port1.close();
      if (data.error) reject(Error("offline.failed"));
      else resolve(data);
    };
    worker.postMessage({ action, id }, [channel.port2]);
  });
}

export default function OfflineApplications() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const [packs, setPacks] = useState<Pack[]>([]);
  const [selected, select] = useState("emoji-kitchen");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const pack = packs.find((entry) => entry.id === selected) ?? packs[0];
  async function update(action: string) {
    if (busy) return;
    setBusy(true);
    setStatus(
      action === "offline:download" ? "offline.downloading" : "offline.loading",
    );
    try {
      if (action !== "offline:list" && pack) await request(action, pack.id);
      const { apps } = await request("offline:list");
      const visiblePacks = (apps || []).filter(
        (entry) => !entry.development || WorkTimeApp.isDevelopmentEnabled(),
      );
      setPacks(visiblePacks);
      setStatus(visiblePacks.length ? "" : "offline.unavailable");
    } catch (error) {
      setStatus(
        error instanceof Error && error.message === "offline.unavailable"
          ? error.message
          : "offline.failed",
      );
      if (action === "offline:download" && pack?.id === "emoji-kitchen") {
        setPacks((entries) =>
          entries.map((entry) =>
            entry.id === pack.id ? { ...entry, partial: true } : entry,
          ),
        );
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      data-sidebar-motion-group=""
      onToggle={(event) => {
        if (event.currentTarget.open) void update("offline:list");
      }}
    >
      <summary>{t("offline.title")}</summary>
      {pack && (
        <>
          <label id="offlineApplicationLabel" htmlFor="offlineApplication">
            {t("offline.application")}
          </label>
          <Select<string>
            id="offlineApplication"
            aria-labelledby="offlineApplicationLabel"
            disabled={busy}
            value={pack.id}
            options={packs.map((entry) => ({
              value: entry.id,
              label: t(entry.nameKey),
            }))}
            onChange={(value) => {
              if (!value) return;
              select(value);
              setStatus("");
            }}
          />
          <p>{(pack.size / 1000000).toFixed(2)} MB</p>
          {!pack.ready && (
            <Button
              disabled={busy}
              onClick={() => void update("offline:download")}
            >
              {t("offline.download")}
            </Button>
          )}
          {(pack.ready || pack.partial) && (
            <Button
              disabled={busy}
              onClick={() => void update("offline:remove")}
            >
              {t("offline.remove")}
            </Button>
          )}
        </>
      )}
      {(status || pack?.ready) && (
        <p role="status">{t(status || "offline.ready")}</p>
      )}
      {!busy && !pack && status && (
        <Button onClick={() => void update("offline:list")}>
          {t("offline.retry")}
        </Button>
      )}
    </details>
  );
}
