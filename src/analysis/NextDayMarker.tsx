import "../styles/analysis-clock.css";

export default function NextDayMarker() {
  return (
    <sup
      className="analysis-next-day"
      aria-label={WorkTimeApp.i18n.t("analysis.nextDay")}
    >
      +1
    </sup>
  );
}
