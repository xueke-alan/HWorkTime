import Button from "antd/es/button";
import type { ReactNode } from "react";
import "./time-range.css";

type TimeRangeProps = {
  prefix?: "day" | "batch" | "timeTemplate";
  labelledBy: string;
  start: ReactNode;
  end: ReactNode;
  endFieldId?: string;
  alternateEnd?: ReactNode;
  nextFieldId?: string;
  nextDisabled?: boolean;
  nextChecked?: boolean;
  onNextChange?: (checked: boolean) => void;
};

export default function TimeRange({
  prefix,
  labelledBy,
  start,
  end,
  endFieldId,
  alternateEnd,
  nextFieldId,
  nextDisabled,
  nextChecked,
  onNextChange,
}: TimeRangeProps) {
  return (
    <div
      className={
        prefix ? "day-time-range" : "day-time-range time-range-same-day"
      }
      role="group"
      aria-labelledby={labelledBy}
    >
      <div className="time-entry is-blank">{start}</div>
      <svg
        className="ui-icon day-time-separator"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <use href="#icon-minus" />
      </svg>
      <div id={endFieldId} className="time-entry is-blank day-end-entry">
        {end}
        {prefix && (
          <span className="day-end-nextday" aria-hidden="true">
            00:00
          </span>
        )}
      </div>
      {alternateEnd}
      {prefix && (
        <div className="nextday-control" id={nextFieldId}>
          <input
            type="checkbox"
            id={`${prefix}Next`}
            className="hw-check hidden"
            checked={nextChecked}
            readOnly={nextChecked !== undefined ? true : undefined}
          />
          <Button
            id={`${prefix}NextToggle`}
            disabled={nextDisabled}
            htmlType="button"
            aria-label="次日下班（跨午夜）"
            aria-pressed={nextChecked ?? false}
            onClick={onNextChange && (() => onNextChange(!nextChecked))}
            data-hint="detail"
            data-hint-text="次日下班：跨午夜时开启"
            data-i18n-hint-text="copy.edc4600260"
            data-i18n-aria-label="copy.905f84b1cb"
            className="hw-button ui-button nextday-toggle"
          >
            <svg className="ui-icon" aria-hidden="true">
              <use href="#icon-sun-moon" />
            </svg>
          </Button>
        </div>
      )}
    </div>
  );
}
