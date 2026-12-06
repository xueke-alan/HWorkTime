import type { RanchAnimal } from "./ranch-rules";
import type { StudyDestination } from "./ranch-study";

type StudyHistory = {
  destination: StudyDestination;
  term: number;
  at?: number;
};

export type RanchHistoryEvent =
  | { kind: "subadult" | "adult"; at?: number }
  | (StudyHistory & { kind: "study" | "previousStudy" });

export type LegacyRanchHistoryEvent =
  | RanchHistoryEvent
  | (StudyHistory & { kind: "departed" })
  | (StudyHistory & { kind: "returned" });

export function migrateRanchHistory(
  history: readonly LegacyRanchHistoryEvent[],
): RanchHistoryEvent[] {
  const key = ({ destination, term }: StudyHistory) => `${destination}:${term}`;
  const departures = new Set(
    history.flatMap((event) => (event.kind === "departed" ? [key(event)] : [])),
  );
  return history.flatMap((event): RanchHistoryEvent[] => {
    if (event.kind === "returned" && departures.has(key(event))) return [];
    if (event.kind === "departed" || event.kind === "returned")
      return [{ ...event, kind: "study" }];
    return [event];
  });
}

export function recordRanchEvent(
  pet: RanchAnimal,
  event: RanchHistoryEvent & { at: number },
) {
  const later = pet.history.findIndex(
    ({ at }) => at !== undefined && at > event.at,
  );
  if (later === -1) pet.history.push(event);
  else pet.history.splice(later, 0, event);
}
