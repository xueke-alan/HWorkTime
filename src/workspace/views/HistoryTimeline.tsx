import Timeline from "antd/es/timeline";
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
    <Timeline
      className="history-timeline"
      aria-label={t("copy.be78b20585")}
      items={events.map((event, index) => ({
        key: `${event.year}-${index}`,
        color: "var(--accent)",
        content: (
          <article className="history-event">
            <div className="history-event-content">
              <strong>
                {event.year < 0
                  ? t("history.bce", { year: String(Math.abs(event.year)) })
                  : String(event.year)}
              </strong>
              <p>{event.text}</p>
            </div>
          </article>
        ),
      }))}
    />
  );
}
