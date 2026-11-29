import { controllerState } from "../controller-state";
import type { ApplicationContext } from "./model";

const view = controllerState({
  context: null as (ApplicationContext & { session: number }) | null,
});
let session = 0;
export const useApplication = view.useSnapshot;
export const overtimeApplication = {
  open(context: ApplicationContext) {
    view.state.context = { ...context, session: ++session };
    document
      .querySelector(".workspace > .editor")
      ?.classList.add("is-overtime-application-open");
  },
  close() {
    view.state.context = null;
    document
      .querySelector(".workspace > .editor")
      ?.classList.remove("is-overtime-application-open");
  },
  reconcile(date: string | null) {
    if (view.state.context && view.state.context.date !== date) this.close();
  },
};
