import type { RefObject } from "react";
import { usePetView } from "../use-pet-view";
import { useRanch } from "./ranch-store";
import "./top-pets.css";

export const loadTopPets = () => import("./TopPets");

export default function TopPetsSlot({
  workspace,
}: {
  workspace: RefObject<HTMLDivElement | null>;
}) {
  const { save, outside } = useRanch();
  const hasOverlay = Boolean(
    save?.enabled &&
    (outside?.length || save.coins.length || save.crowns.length),
  );
  const TopPets = usePetView(hasOverlay, loadTopPets);
  // After the first display, let the overlay finish its exit and save positions.
  return TopPets ? <TopPets workspace={workspace} /> : null;
}
