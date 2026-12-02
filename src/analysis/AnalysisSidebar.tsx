import { SidebarHeader } from "../workspace/SidebarLayout";
import Button from "antd/es/button";
import Card from "antd/es/card";
import { useState } from "react";
import { useLanguage } from "../ApplicationTheme";
import { sidebar, type SidebarView } from "./sidebar";
import SidebarValue from "./SidebarValue";
import FadingText from "./FadingText";
import NextDayMarker from "./NextDayMarker";
import "../styles/analysis-sidebar.css";

function FocusDates({
  choices = [],
  pinned,
}: {
  choices?: SidebarView["choices"];
  pinned?: SidebarView["pinned"];
}) {
  const { t } = WorkTimeApp.i18n;
  const [last, setLast] = useState({ choices, pinned });
  const visible = choices.length > 0;
  if (visible && (last.choices !== choices || last.pinned !== pinned))
    setLast({ choices, pinned });
  const displayed = visible ? { choices, pinned } : last;
  return (
    <div
      id="analysisFocusDates"
      className={"analysis-focus-dates" + (visible ? "" : " is-empty")}
      aria-label={t("analysis.sidebarFocus")}
      aria-hidden={!visible}
      inert={!visible}
      data-ui="group"
      role="group"
    >
      {displayed.choices.map((choice) => (
        <Button
          key={choice.date}
          size="small"
          type="text"
          data-analysis-focus={choice.date}
          aria-pressed={choice.date === displayed.pinned}
        >
          {choice.label}
        </Button>
      ))}
    </div>
  );
}

function Rows({
  rows,
  className = "",
}: {
  rows: SidebarView["scope"];
  className?: string;
}) {
  return (
    <dl className={"analysis-sidebar-values " + className}>
      {rows.map((row, index) => (
        <div key={index}>
          <dt>{row.label}</dt>
          <dd>
            <SidebarValue value={row.value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
export default function AnalysisSidebar() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const { value: view } = sidebar.useSnapshot();
  const focus = view?.focus;
  const observationRows = view?.observationMetrics.length
    ? view.observationMetrics
    : [
        { label: t("analysis.sidebarArrivalSpread"), value: "—" },
        { label: t("analysis.sidebarDepartureSpread"), value: "—" },
      ];
  const focusRows = focus?.rows ?? [
    { label: t("analysis.sidebarEffective"), value: "—" },
    { label: t("analysis.sidebarDepartureDelta"), value: "—" },
  ];
  return (
    <section
      id="analysisSidebar"
      data-sidebar-page=""
      className="analysis-sidebar"
      hidden
      aria-labelledby="analysisSidebarTitle"
    >
      <SidebarHeader className="analysis-sidebar-header">
        <p id="analysisSidebarMonth" className="calendar-today-number">
          {view?.month}
        </p>
        <h2 id="analysisSidebarTitle" className="calendar-today-weekday">
          {t("analysis.sidebarShortTitle")}
        </h2>
      </SidebarHeader>
      <Card
        className="analysis-sidebar-section"
        data-sidebar-motion-group=""
        size="small"
        role="region"
        aria-labelledby="analysisObservationTitle"
      >
        <h3 id="analysisObservationTitle">
          {t("analysis.sidebarObservation")}
        </h3>
        <div id="analysisObservation" className="analysis-observation">
          <Rows rows={observationRows} className="analysis-sidebar-stats" />
        </div>
      </Card>
      <Card
        className="analysis-sidebar-section"
        data-sidebar-motion-group=""
        size="small"
        role="region"
        aria-labelledby="analysisFocusTitle"
      >
        <div className="analysis-sidebar-card-heading">
          <h3 id="analysisFocusTitle">{t("analysis.sidebarFocus")}</h3>
          <FocusDates choices={view?.choices} pinned={view?.pinned} />
        </div>
        <div
          id="analysisFocusDetail"
          className="analysis-focus-detail"
          aria-live={view?.live ?? "polite"}
          aria-atomic="true"
        >
          <div className="analysis-focus-heading">
            <strong>
              <SidebarValue value={focus?.title ?? "—"} />
            </strong>
            <span>
              <SidebarValue value={focus?.kind ?? "—"} />
            </span>
          </div>
          <p
            id="analysisFocusReason"
            className="analysis-sidebar-muted analysis-focus-reason"
          >
            <FadingText value={focus?.reason ?? t("analysis.sidebarNoFocus")} />
          </p>
          <div className="analysis-focus-times">
            {(
              focus?.times ?? [
                { next: false, clock: "—" },
                { next: false, clock: "—" },
              ]
            ).map((time, index) => (
              <div key={index} className="analysis-focus-clock">
                <span>
                  {t(index === 0 ? "analysis.start" : "analysis.end")}
                </span>
                <strong>
                  <SidebarValue value={time.clock} />
                  {time.next && <NextDayMarker />}
                </strong>
              </div>
            ))}
          </div>
          <Rows
            rows={focusRows}
            className="analysis-sidebar-stats analysis-focus-stats"
          />
          {focus?.source && (
            <p className="analysis-sidebar-muted analysis-focus-source">
              {focus.source}
            </p>
          )}
        </div>
      </Card>
      <Card
        className="analysis-sidebar-section"
        data-sidebar-motion-group=""
        size="small"
        role="region"
        aria-labelledby="analysisScopeTitle"
      >
        <h3 id="analysisScopeTitle">{t("analysis.sidebarScope")}</h3>
        <div id="analysisSidebarScope" className="analysis-sidebar-scope">
          {view && <Rows rows={view.scope} />}
        </div>
      </Card>
    </section>
  );
}
