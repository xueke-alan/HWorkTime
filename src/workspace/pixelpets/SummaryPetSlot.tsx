import type { RefObject } from "react";
import { usePetView } from "../use-pet-view";
import { useSummaryPet } from "./summary-pet-state";
import "./summary-pet.css";

export const loadSummaryPet = () => import("./SummaryPet");

export default function SummaryPetSlot({
  summary,
}: {
  summary: RefObject<HTMLElement | null>;
}) {
  const { enabled } = useSummaryPet();
  const SummaryPet = usePetView(enabled, loadSummaryPet);
  return enabled && SummaryPet ? <SummaryPet summary={summary} /> : null;
}
