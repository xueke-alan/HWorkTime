import { useLanguage } from "../../ApplicationTheme";
import "../../styles/history-timeline.css";

export default function HistoryTimeline({
  events,
}: {
  events: { year: number; text: string }[];
}) {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  return (
    <ol
      className="history-timeline"
      role="list"
      aria-label={t("copy.be78b20585")}
    >
      {events.map(({ year, text }, index) => (
        <li key={`${year}-${index}`} className="history-event">
          <div className="history-event-content">
            <strong>
              {year < 0
                ? t("history.bce", { year: String(Math.abs(year)) })
                : String(year)}
            </strong>
            <p>{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
