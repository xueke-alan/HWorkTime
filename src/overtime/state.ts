import { flushSync } from "react-dom";
import { controllerState } from "../controller-state";
import type { ApplicationContext } from "./model";

const view = controllerState({
  context: null as (ApplicationContext & { session: number }) | null,
});
let session = 0;
let opening: ApplicationContext | null = null;
let averageSourceCard: Element | null = null;
const toolbarLocks = new Map<HTMLElement, boolean>();

function syncCalendar(context: ApplicationContext | null) {
  if (context) {
    document
      .querySelectorAll<HTMLElement>(
        ".workspace-header :is(.month-controls, .workspace-views, .workspace-context-actions)",
      )
      .forEach((element) => {
        if (!toolbarLocks.has(element))
          toolbarLocks.set(element, element.inert);
        element.inert = true;
      });
  } else {
    for (const [element, inert] of toolbarLocks) element.inert = inert;
    toolbarLocks.clear();
  }
  const calendar = document.getElementById("calendar");
  if (calendar)
    calendar.inert =
      !!context || calendar.dataset?.agendaMonthSwitch === "true";
  calendar?.classList.toggle("is-overtime-applying", !!context);
  const sourceDate = context?.defaults.averageSourceDate;
  const sourceCard = sourceDate
    ? (calendar?.querySelector(`.day[data-date="${sourceDate}"]`) ?? null)
    : null;
  if (
    sourceCard === averageSourceCard &&
    sourceCard?.hasAttribute("data-overtime-average-source")
  )
    return;
  averageSourceCard?.removeAttribute("data-overtime-average-source");
  sourceCard?.setAttribute("data-overtime-average-source", "");
  averageSourceCard = sourceCard;
}

function switchPage(
  page: string,
  commit: () => void,
  options: { valid?: () => boolean; ready?: () => void },
) {
  if (WorkTimeApp.ui.rightSidebarMotion)
    return WorkTimeApp.ui.rightSidebarMotion.run(page, commit, options);
  if (!options.valid || options.valid()) commit();
}
export const useApplication = view.useSnapshot;
export const overtimeApplication = {
  open(
    context: ApplicationContext,
    {
      selectCalendar,
      renderEditor,
      valid,
    }: {
      selectCalendar?: () => void;
      renderEditor?: () => void;
      valid?: () => boolean;
    } = {},
  ) {
    let started = false;
    const prepareCalendar = () => {
      // The sidebar queue calls ready as the outgoing rows start to animate.
      started = true;
      opening = context;
      selectCalendar?.();
      if (opening === context) syncCalendar(context);
    };
    const canOpen = () =>
      (!started || opening === context) && (!valid || valid());
    const transition = switchPage(
      "overtimeApplication",
      () => {
        if (!started) prepareCalendar();
        if (!canOpen()) return;
        renderEditor?.();
        flushSync(() => {
          view.state.context = { ...context, session: ++session };
          opening = null;
          document
            .querySelector(".workspace > .editor")
            ?.classList.add("is-overtime-application-open");
        });
      },
      { valid: canOpen, ready: prepareCalendar },
    );
    return transition?.finally(() => {
      if (opening !== context) return;
      opening = null;
      syncCalendar(view.state.context);
    });
  },
  close(after?: () => void) {
    const current = view.state.context;
    if (opening) {
      opening = null;
      syncCalendar(current);
    }
    if (!current) return after?.();
    return switchPage(
      "overtime-closed",
      () => {
        flushSync(() => {
          view.state.context = null;
          syncCalendar(null);
          document
            .querySelector(".workspace > .editor")
            ?.classList.remove("is-overtime-application-open");
        });
        after?.();
      },
      { valid: () => view.state.context === current },
    );
  },
  reconcile(date: string | null) {
    const context = opening ?? view.state.context;
    if (context && context.date !== date) this.close();
  },
  refreshCalendar() {
    const context = opening ?? view.state.context;
    if (context) syncCalendar(context);
  },
};
