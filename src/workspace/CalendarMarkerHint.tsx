export interface CalendarMarkerInfo {
  kind:
    | "payday"
    | "employment"
    | "winter-solstice"
    | "autumn-tea"
    | "holiday-eve"
    | "milestone";
  label: string;
  date: string;
  employmentDate?: string;
  scheduled?: string;
  shiftedDays?: number;
  calendarKnown?: boolean;
  note?: string;
}

export function readCalendarMarkers(
  value?: string,
): CalendarMarkerInfo[] | undefined {
  if (!value) return;
  try {
    const items: unknown = JSON.parse(value);
    if (
      Array.isArray(items) &&
      items.length &&
      items.every(
        (item) =>
          item &&
          [
            "payday",
            "employment",
            "winter-solstice",
            "autumn-tea",
            "holiday-eve",
            "milestone",
          ].includes(item.kind) &&
          typeof item.label === "string" &&
          typeof item.date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
          [item.employmentDate, item.scheduled, item.note].every(
            (value) => value === undefined || typeof value === "string",
          ) &&
          (item.shiftedDays === undefined ||
            Number.isFinite(item.shiftedDays)) &&
          (item.calendarKnown === undefined ||
            typeof item.calendarKnown === "boolean"),
      )
    )
      return items;
  } catch {
    /* Older or incomplete marker drawings retain their plain text. */
  }
}

const withoutSeparator = (text: string) => text.replace(/^[\s;；]+/, "");
const markerIcons = {
  payday: "#icon-currency-yen",
  employment: "#icon-user",
  "winter-solstice": "#icon-dumpling",
  "autumn-tea": "#icon-bubble-tea-2",
  "holiday-eve": "#icon-beach",
  milestone: "#icon-trophy",
};

export default function CalendarMarkerHint({
  markers,
}: {
  markers: CalendarMarkerInfo[];
}) {
  const t = WorkTimeApp.i18n.t;
  return (
    <div className="calendar-marker-hint">
      {markers.map((marker, index) => (
        <section
          className="calendar-marker-hint-section"
          key={marker.kind + index}
        >
          <div className="calendar-marker-hint-heading">
            <span
              className={`calendar-marker-hint-icon is-${marker.kind}`}
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                focusable="false"
              >
                <use href={markerIcons[marker.kind]} />
              </svg>
            </span>
            <strong>{marker.label}</strong>
            {marker.kind === "payday" && !!marker.shiftedDays && (
              <span className="calendar-marker-hint-adjustment">
                {t("calendarMarker.advance", {
                  days: String(marker.shiftedDays),
                })}
              </span>
            )}
          </div>
          <dl className="calendar-marker-hint-dates">
            <dt>
              {t(
                marker.kind === "employment" &&
                  marker.employmentDate === marker.date
                  ? "copy.9bf4a979d8"
                  : "calendarMarker.date",
              )}
            </dt>
            <dd>
              <time dateTime={marker.date}>{marker.date}</time>
            </dd>
            {(marker.kind === "employment" || marker.kind === "milestone") &&
              marker.employmentDate &&
              marker.employmentDate !== marker.date && (
                <>
                  <dt>{t("copy.9bf4a979d8")}</dt>
                  <dd>
                    <time dateTime={marker.employmentDate}>
                      {marker.employmentDate}
                    </time>
                  </dd>
                </>
              )}
            {marker.kind === "payday" &&
              !!marker.shiftedDays &&
              marker.scheduled && (
                <>
                  <dt>{t("calendarMarker.scheduled")}</dt>
                  <dd>
                    <time dateTime={marker.scheduled}>{marker.scheduled}</time>
                  </dd>
                </>
              )}
          </dl>
          {marker.note && (
            <p className="calendar-marker-hint-note">{marker.note}</p>
          )}
          {marker.kind === "payday" && (
            <>
              {!marker.shiftedDays && (
                <p className="calendar-marker-hint-note">
                  {withoutSeparator(t("copy.f0fe1c4624"))}
                </p>
              )}
              {marker.calendarKnown === false && (
                <p className="calendar-marker-hint-caveat">
                  {withoutSeparator(t("copy.2c2643b936"))}
                </p>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}
