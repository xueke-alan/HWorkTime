import { useRef } from "react";
import { useLanguage } from "../../ApplicationTheme";
import TimeInput, { type TimeInputHandle } from "../../components/TimeInput";
import TimeRange from "../../components/TimeRange";
import { useTimeRange } from "../../components/time-range";

function BreakField({ titleId, title }: { titleId: string; title: string }) {
  const start = useRef<TimeInputHandle>(null);
  const end = useRef<TimeInputHandle>(null);
  const advanceToEnd = useTimeRange(start, end);
  const t = WorkTimeApp.i18n.t;
  return (
    <div className="schedule-time-field">
      <span id={titleId} className="label">
        {title}
      </span>
      <TimeRange
        labelledBy={titleId}
        start={
          <TimeInput
            ref={start}
            onChange={advanceToEnd}
            enterUsesPlaceholder
            aria-label={t("settings.breakStart")}
            className="breakstart"
          />
        }
        end={
          <TimeInput
            ref={end}
            enterUsesPlaceholder
            allow24HourEnd
            aria-label={t("settings.breakEnd")}
            className="breakend"
          />
        }
      />
    </div>
  );
}

export default function BreakFields() {
  useLanguage();
  const t = WorkTimeApp.i18n.t;
  return (
    <>
      <BreakField
        titleId="scheduleBreakOneTitle"
        title={t("settings.breakOne")}
      />
      <BreakField
        titleId="scheduleBreakTwoTitle"
        title={t("settings.breakTwo")}
      />
    </>
  );
}
