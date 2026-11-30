import { flushSync } from "react-dom";
import { controllerState } from "../controller-state";
import type { ApplicationContext } from "./model";

const view = controllerState({
  context: null as (ApplicationContext & { session: number }) | null,
});
let session = 0;
function switchPage(
  page: string,
  commit: () => void,
  { valid, after }: { valid?: () => boolean; after?: () => void } = {},
) {
  const render = () => {
    flushSync(commit);
    after?.();
  };
  if (WorkTimeApp.ui.rightSidebarMotion)
    return WorkTimeApp.ui.rightSidebarMotion.run(page, render, { valid });
  render();
}
export const useApplication = view.useSnapshot;
export const overtimeApplication = {
  open(context: ApplicationContext) {
    return switchPage("overtimeApplication", () => {
      view.state.context = { ...context, session: ++session };
      document
        .querySelector(".workspace > .editor")
        ?.classList.add("is-overtime-application-open");
    });
  },
  close(after?: () => void) {
    const current = view.state.context;
    if (!current) return after?.();
    return switchPage(
      "overtime-closed",
      () => {
        view.state.context = null;
        document
          .querySelector(".workspace > .editor")
          ?.classList.remove("is-overtime-application-open");
      },
      { valid: () => view.state.context === current, after },
    );
  },
  reconcile(date: string | null) {
    if (view.state.context && view.state.context.date !== date) this.close();
  },
};
