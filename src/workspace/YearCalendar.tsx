import { memo, useLayoutEffect, useRef, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { controllerState } from "../controller-state";
import { InnerShadowLeftIcon } from "../tabler-icons";

export interface YearDay {
  date: string;
  number: number;
  description: string;
  today: boolean;
  weekend: boolean;
  holiday: boolean;
  makeup: boolean;
  color: { background: string; text: string };
  lunar: string;
  festivals: string[];
  badge: string;
}
export interface YearMonth {
  month: number;
  offset: number;
  days: YearDay[];
  key: string;
  label: string;
  description: string;
  overtime: string;
  average: string;
}
export interface YearSnapshot {
  year: number;
  months: YearMonth[];
  restLabel: string;
  workLabel: string;
  totalHint: string;
  averageHint: string;
}

const layout = controllerState({
  value: { snapshot: null as YearSnapshot | null, month: "" },
});

/** Updating data is independent of showing the page. An unchanged entry does
 * not notify React, parse HTML, move nodes or rebuild date controls. */
export function renderYearCalendar(snapshot: YearSnapshot, month: string) {
  const old = layout.state.value;
  if (old.snapshot === snapshot && old.month === month) return;
  flushSync(() => {
    layout.state.value = { snapshot, month };
  });
}

const slots = Array.from({ length: 42 }, (_, index) => index);
const YearDays = memo(function YearDays({
  days,
  offset,
  restLabel,
  workLabel,
}: Pick<YearMonth, "days" | "offset"> &
  Pick<YearSnapshot, "restLabel" | "workLabel">) {
  return (
    <div className="year-days">
      {slots.map((index) => {
        const day = days[index - offset];
        const notes = day ? [day.lunar, ...day.festivals].filter(Boolean) : [];
        const kind = day?.makeup
          ? "is-makeup"
          : day?.holiday
            ? "is-holiday"
            : day?.weekend
              ? "is-weekend"
              : "is-workday";
        return (
          <button
            key={index}
            type="button"
            className={`year-day ${kind}${day?.today ? " is-today" : ""}`}
            disabled={!day}
            aria-hidden={day ? undefined : true}
            aria-label={day?.description}
            aria-current={day?.today ? "date" : undefined}
            data-ui={day ? "button" : undefined}
            data-year-date={day?.date}
            style={
              day
                ? ({
                    "--year-heat-bg": day.color.background,
                    "--year-heat-ink": day.color.text,
                  } as CSSProperties)
                : undefined
            }
          >
            <span className="year-day-number" aria-hidden="true">
              {day?.number}
            </span>
            <span
              className="year-detail-cell"
              data-note={notes.length === 1 ? notes[0] : undefined}
              aria-hidden="true"
            >
              {notes.length > 1 && (
                <span className="year-day-note">
                  <span
                    className="year-day-note-track"
                    data-year-note-date={day?.date}
                  >
                    {notes.map((note, i) => (
                      <span key={i}>{note}</span>
                    ))}
                  </span>
                </span>
              )}
            </span>
            {day?.badge && (
              <span
                className={`year-day-badge is-${day.badge}`}
                aria-hidden="true"
              >
                {day.badge === "rest" ? restLabel : workLabel}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
});

const Month = memo(function Month({
  value,
  selected,
  snapshot,
}: {
  value: YearMonth;
  selected: boolean;
  snapshot: YearSnapshot;
}) {
  const section = useRef<HTMLElement>(null);
  // A formerly valid date can become padding when changing years. Restore
  // focus to its month, rather than leaving it on a disabled control.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (
      focused instanceof HTMLButtonElement &&
      focused.disabled &&
      section.current?.contains(focused)
    )
      section.current.focus({ preventScroll: true });
  }, [value]);
  return (
    <section
      ref={section}
      className="year-month"
      data-year-month={value.key}
      tabIndex={0}
      aria-label={value.description}
      aria-current={selected ? "true" : undefined}
    >
      <h3>
        <span className="year-month-number">
          {value.label}
          <InnerShadowLeftIcon className="year-month-marker" size={20} />
        </span>
        <span className="year-month-stats">
          <span data-hint-text={snapshot.totalHint}>{value.overtime}h</span>
          <span data-hint-text={snapshot.averageHint}>{value.average}h/d</span>
        </span>
      </h3>
      <YearDays
        days={value.days}
        offset={value.offset}
        restLabel={snapshot.restLabel}
        workLabel={snapshot.workLabel}
      />
    </section>
  );
});

export default function YearCalendar() {
  const {
    value: { snapshot, month },
  } = layout.useSnapshot();
  return (
    <section
      id="yearPage"
      className="year-page"
      data-active="false"
      aria-hidden="true"
      inert
    >
      <div id="yearCalendar" className="year-calendar">
        {snapshot?.months.map((value) => (
          <Month
            key={value.month}
            value={value}
            selected={value.key === month}
            snapshot={snapshot}
          />
        ))}
      </div>
      <div id="yearWatermark" className="year-watermark" aria-hidden="true" />
    </section>
  );
}
