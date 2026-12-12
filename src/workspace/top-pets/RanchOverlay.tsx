import type { RefObject } from "react";
import { usePetView } from "../use-pet-view";
import { useRanch } from "./ranch-store";
export { ranchBackup } from "./ranch-store";

export default function RanchOverlay({
  workspace,
  load,
}: {
  workspace: RefObject<HTMLDivElement | null>;
  load: () => Promise<typeof import("./TopPets")>;
}) {
  const { save, outside } = useRanch();
  const hasOverlay = Boolean(
    save?.enabled &&
    (outside?.length || save.coins.length || save.crowns.length),
  );
  const TopPets = usePetView(hasOverlay, load);
  // After the first display, let the overlay finish its exit and save positions.
  return TopPets ? <TopPets workspace={workspace} /> : null;
}
