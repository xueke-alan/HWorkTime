import { controllerState } from "../controller-state";
interface Row {
  label: string;
  value: string;
}
export interface SidebarView {
  month: string;
  observation: string;
  observationMetrics: Row[];
  context: string;
  live: "polite" | "off";
  choices: { date: string; label: string }[];
  pinned: string | null;
  focus: null | {
    title: string;
    kind: string;
    reason: string;
    times: { next: boolean; clock: string }[];
    rows: Row[];
    source: string;
  };
  scope: Row[];
}
export const sidebar = controllerState<{ value?: SidebarView }>({});
export function renderAnalysisSidebar(view: SidebarView) {
  sidebar.state.value = view;
}
