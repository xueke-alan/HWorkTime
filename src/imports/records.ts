import { controllerState } from "../controller-state";
interface ImportRow {
  date: string;
  time: string;
  restDay: string;
  anomaly: string;
  conflict: string;
  manual: boolean;
}
export interface History {
  id: string;
  when: string;
  title: string;
  range: string;
  count: number;
  workdays: number;
  recordedWorkdays: number;
}
interface HistoryAction {
  kind: "delete" | "merge" | "classified";
  message: string;
  dateRange?: { start: string; end: string };
  error?: boolean;
  fromDetail?: boolean;
}
export const {
  state: records,
  useSnapshot: useImportRecords,
  hold: holdImportRecords,
} = controllerState({
  rows: [] as ImportRow[],
  history: [] as History[],
  historySession: 0,
  historyLoadStatus: "idle" as "idle" | "loading" | "ready" | "error",
  historyCardCount: 0,
  historyValidDates: null as number | null,
  historyCountMode: true,
  resultsCountText: "",
  historyLoadError: "",
  historyVisible: false,
  historyTransitioning: false,
  historySkeletonElapsed: false,
  historyRevealed: false,
  historyPresented: false,
  retryHistory: undefined as (() => void) | undefined,
  historyMode: true,
  mergeBusy: false,
  canMerge: false,
  merge: undefined as (() => void) | undefined,
  sourceImportId: null as string | null,
  historyAction: null as HistoryAction | null,
  actionBusy: false,
  confirmHistoryAction: undefined as (() => void | Promise<void>) | undefined,
  cancelHistoryAction: undefined as (() => void) | undefined,
});
