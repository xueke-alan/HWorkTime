import { flushSync } from "react-dom";
import { controllerState } from "../controller-state";

const { state, useSnapshot } = controllerState({
  view: null as typeof import("./view") | null,
});

export const useAnalysisView = useSnapshot;

export async function loadAnalysisView(valid = () => true) {
  if (state.view || !valid()) return;
  const view = await import("./view");
  if (state.view || !valid()) return;
  Object.assign(WorkTimeApp.ui, view.analysisBridge);
  // The classic controller binds to the rendered view before navigation.
  flushSync(() => {
    state.view = view;
  });
}
