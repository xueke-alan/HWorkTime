import { useLayoutEffect } from "react";
import { useAnalysisView } from "../analysis/load";
import CalendarGrid from "./CalendarGrid";
import CalendarSourceHint from "./CalendarSourceHint";
import YearCalendar from "./YearCalendarSlot";

export default function CalendarPanel() {
  const { view } = useAnalysisView();
  useLayoutEffect(() => {
    const observer = new ResizeObserver((entries) => {
      // Desktop tracks size themselves; the cached height is only needed when
      // a naturally sized mobile page leaves the shared grid.
      if (window.matchMedia("(min-width: 1151px)").matches) return;
      for (const entry of entries) {
        const page = entry.target as HTMLElement;
        const height =
          entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height;
        const value = height + "px";
        if (page.style.getPropertyValue("--attendance-page-height") !== value)
          page.style.setProperty("--attendance-page-height", value);
      }
    });
    for (const id of ["monthPage", "yearPage"])
      observer.observe(document.getElementById(id)!);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <section className="panel workspace-content" data-ui="panel">
        <div className="panel-content-viewport">
          <div id="panelContent" className="panel-content">
            <section
              id="analysisPage"
              className="analysis-page"
              data-i18n-aria-label="analysis.title"
              aria-label="本月作息"
              hidden
            >
              {view && <view.AnalysisMetrics />}
              <div id="analysisDetails">
                <div
                  id="analysisChart"
                  className="analysis-chart"
                  tabIndex={0}
                  role="region"
                  data-i18n-aria-label="analysis.chart"
                  aria-label="每日上下班时间"
                >
                  <div
                    id="analysisPlot"
                    className="analysis-plot-viewport"
                  ></div>
                  {view && <view.AnalysisHover />}
                </div>
                <div className="analysis-legends">
                  <span
                    id="analysisChartLegend"
                    className="analysis-chart-legend"
                  ></span>
                  <div
                    id="analysisTimelineLegend"
                    className="analysis-timeline-legend"
                  ></div>
                </div>
              </div>
            </section>
            <section id="monthPage" className="month-page" data-active="true">
              <div className="weekdays">
                <span
                  data-weekday=""
                  data-i18n-text='{"0":"calendar.weekday.mon"}'
                >
                  一
                </span>
                <span
                  data-weekday=""
                  data-i18n-text='{"0":"calendar.weekday.tue"}'
                >
                  二
                </span>
                <span
                  data-weekday=""
                  data-i18n-text='{"0":"calendar.weekday.wed"}'
                >
                  三
                </span>
                <span
                  data-weekday=""
                  data-i18n-text='{"0":"calendar.weekday.thu"}'
                >
                  四
                </span>
                <span
                  data-weekday=""
                  data-i18n-text='{"0":"calendar.weekday.fri"}'
                >
                  五
                </span>
                <span
                  data-weekday=""
                  data-i18n-text='{"0":"calendar.weekday.sat"}'
                >
                  六
                </span>
                <span
                  data-weekday=""
                  data-i18n-text='{"0":"calendar.weekday.sun"}'
                >
                  日
                </span>
              </div>
              <CalendarGrid />
            </section>
            <YearCalendar />
          </div>
          <div id="gameShell" hidden>
            <div className="game-content" />
          </div>
        </div>
      </section>
      <CalendarSourceHint />
    </>
  );
}
