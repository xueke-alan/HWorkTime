import { useEffect, type RefObject } from "react";
import { controllerState } from "../../controller-state";
import "./top-pets.css";

export const loadTopPets = () => import("./TopPets");

const { state, useSnapshot } = controllerState({
  Overlay: null as typeof import("./RanchOverlay").default | null,
});

/** The store also serves backups. A foreground backup may request it before
 * the homepage has been revealed, without waiting for any sprite assets. */
export async function loadRanchBackup() {
  const { default: Overlay, ranchBackup } = await import("./RanchOverlay");
  WorkTimeApp.services.ranchBackup = ranchBackup;
  state.Overlay = Overlay;
  return ranchBackup;
}

export default function TopPetsSlot({
  workspace,
}: {
  workspace: RefObject<HTMLDivElement | null>;
}) {
  const { Overlay } = useSnapshot();
  useEffect(() => {
    if (Overlay) return;
    const start = () => {
      void loadRanchBackup().catch((error) =>
        console.warn("Could not load ranch store", error),
      );
    };
    const root = document.documentElement;
    if (
      root.dataset.appState === "ready" &&
      !root.classList.contains("app-loading")
    )
      start();
    else
      document.addEventListener("worktime:resources-ready", start, {
        once: true,
      });
    window.addEventListener("online", start);
    return () => {
      document.removeEventListener("worktime:resources-ready", start);
      window.removeEventListener("online", start);
    };
  }, [Overlay]);
  return Overlay ? <Overlay workspace={workspace} load={loadTopPets} /> : null;
}
