import { flushSync } from "react-dom";
import { controllerState } from "../controller-state";

const { state, useSnapshot } = controllerState({
  view: null as typeof import("./YearCalendar") | null,
});

export const useYearView = useSnapshot;

export async function loadYearView(valid = () => true) {
  if (state.view || !valid()) return;
  const view = await import("./YearCalendar");
  if (state.view || !valid()) return;
  WorkTimeApp.ui.renderYearCalendar = view.renderYearCalendar;
  flushSync(() => {
    state.view = view;
  });
}

export default function YearCalendarSlot() {
  const { view } = useYearView();
  return (
    <section
      id="yearPage"
      className="year-page"
      data-active="false"
      aria-hidden="true"
      inert
    >
      <div id="yearCalendar" className="year-calendar">
        {view && <view.default />}
      </div>
      <div id="yearWatermark" className="year-watermark" aria-hidden="true" />
    </section>
  );
}
