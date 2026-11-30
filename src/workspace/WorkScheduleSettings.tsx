import Button from "antd/es/button";
import { useRef } from "react";
import { useLanguage } from "../ApplicationTheme";
import Btn from "../components/Btn";
import DateInput from "../components/DateInput";
import Select from "../components/Select";
import TimeInput, { type TimeInputHandle } from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { useTimeRange } from "../components/time-range";
import { CheckIcon } from "../tabler-icons";
import { NumberField } from "./number-field";
import {
  scheduleRangeChoice,
  useScheduleRangeChoice,
  type ScheduleRangeChoice,
} from "./schedule-range-choice";
import BreakFields from "./views/BreakFields";

const requirements = [
  ["0天", "copy.2c342e954b"],
  ["1天", "copy.5afaef2c3f"],
  ["2天", "copy.f9683b03e7"],
  ["3天", "copy.b30a92c957"],
  ["≥4天", "copy.6c966a6bf6"],
];

export default function WorkScheduleSettings() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const { value: range, disabled: rangeDisabled } = useScheduleRangeChoice();
  const form = useRef<HTMLFormElement>(null);
  const startTime = useRef<TimeInputHandle>(null);
  const endTime = useRef<TimeInputHandle>(null);
  const advanceToEnd = useTimeRange(startTime, endTime);

  return (
    <div className="page-settings-body work-schedule-settings">
      <section aria-labelledby="currentScheduleTitle">
        <h3 id="currentScheduleTitle">今日排班时间</h3>
        <dl className="current-schedule-times">
          <dt data-i18n-text='{"0":"settings.workHours"}'>上下班时间</dt>
          <dd id="currentScheduleWork" />
          <dt data-i18n-text='{"0":"settings.breakHours"}'>休息时段</dt>
          <dd id="currentScheduleBreaks" />
        </dl>
      </section>
      <hr className="settings-content-divider" />
      <form
        id="settingsForm"
        ref={form}
        aria-labelledby="editScheduleTitle"
        noValidate
      >
        <div className="schedule-work-header">
          <h3
            id="editScheduleTitle"
            data-i18n-text='{"0":"settings.editSchedule"}'
          >
            修改排班时间
          </h3>
          <span
            id="scheduleWorkHoursTitle"
            className="label"
            data-i18n-text='{"0":"settings.workHours"}'
          >
            上下班时间
          </span>
          <Button
            id="scheduleEditToggle"
            htmlType="button"
            type="primary"
            size="large"
            className="hw-button ui-button"
            aria-controls="scheduleEditFields"
          >
            <svg className="ui-icon" aria-hidden="true">
              <use href="#icon-edit" />
            </svg>
            <span id="scheduleEditToggleLabel" className="button-label">
              编辑
            </span>
          </Button>
        </div>
        <fieldset id="scheduleEditFields" disabled>
          <TimeRange
            labelledBy="scheduleWorkHoursTitle"
            start={
              <TimeInput
                id="standardStart"
                ref={startTime}
                onChange={advanceToEnd}
                aria-label="标准上班时间"
                data-i18n-aria-label="copy.ab9e21f1dc"
                enterUsesPlaceholder
                required
              />
            }
            end={
              <TimeInput
                id="standardEnd"
                ref={endTime}
                aria-label="标准下班时间"
                data-i18n-aria-label="copy.7af358a422"
                enterUsesPlaceholder
                required
              />
            }
          />
          <div id="breaksList">
            <BreakFields />
          </div>
          <div className="schedule-apply-row">
            <div className="schedule-time-field">
              <label className="label" htmlFor="scheduleRangeDate">
                {t("settings.scheduleTargetDate")}
              </label>
              <DateInput
                id="scheduleRangeDate"
                placeholder="YYYY-MM-DD"
                readOnly
              />
            </div>
            <div className="schedule-time-field">
              <label
                id="scheduleRangeChoiceLabel"
                className="label"
                htmlFor="scheduleRangeChoice"
              >
                {t("settings.scheduleEditMode")}
              </label>
              <Select<ScheduleRangeChoice>
                id="scheduleRangeChoice"
                value={range}
                disabled={rangeDisabled}
                aria-labelledby="scheduleRangeChoiceLabel"
                options={[
                  { value: "day", label: t("settings.scheduleDay") },
                  { value: "week", label: t("settings.scheduleWeek") },
                  { value: "future", label: t("settings.scheduleFuture") },
                ]}
                onChange={(value) => {
                  if (value === undefined || scheduleRangeChoice.disabled)
                    return;
                  scheduleRangeChoice.value = value;
                  form.current?.dispatchEvent(new Event("change"));
                }}
              />
            </div>
            <Btn
              id="scheduleConfirm"
              htmlType="submit"
              type="primary"
              size="large"
              autoInsertSpace={false}
              icon={<CheckIcon />}
            >
              {t("settings.confirmSchedule")}
            </Btn>
          </div>
        </fieldset>
        <div id="settingsError" className="warnings" role="alert" />
      </form>
      <hr className="settings-content-divider" />
      <form
        id="overtimeRequirementsForm"
        aria-labelledby="overtimeRequirementsTitle"
      >
        <h3
          id="overtimeRequirementsTitle"
          data-i18n-text='{"0":"copy.aa0a705310"}'
        >
          动态加班要求
        </h3>
        <fieldset id="overtimeRequirementsFields">
          <div className="settings-requirement-labels">
            {requirements.map(([label, key], day) => (
              <label
                key={key}
                htmlFor={`overtimeRequirement${day}`}
                data-i18n-text={JSON.stringify({ 0: key })}
              >
                {label}
              </label>
            ))}
          </div>
          <div className="settings-requirement-inputs">
            {requirements.map(([, key], day) => (
              <NumberField
                key={key}
                id={`overtimeRequirement${day}`}
                variant="borderless"
                min={0}
                max={24}
                step={0.1}
                precision={1}
                required
              />
            ))}
          </div>
        </fieldset>
        <div id="overtimeRequirementsError" className="warnings" role="alert" />
      </form>
    </div>
  );
}
