import Button from "antd/es/button";
import { useRef } from "react";
import { useLanguage } from "../ApplicationTheme";
import Btn from "../components/Btn";
import NumberInput from "../components/NumberInput";
import Select from "../components/Select";
import TimeInput, { type TimeInputHandle } from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { useTimeRange } from "../components/time-range";
import { AdjustmentsPlusIcon, CheckIcon, ClockEditIcon } from "../tabler-icons";
import { NumberField } from "./number-field";
import {
  scheduleRangeChoice,
  useScheduleRangeChoice,
  type ScheduleRangeChoice,
} from "./schedule-range-choice";
import BreakFields from "./views/BreakFields";
import { usePreference } from "./PreferenceFields";
import { SwitchField } from "./SwitchField";
import { SettingsCheckIcon } from "../tabler-icons";

const currentOvertimeApplication = () =>
  WorkTimeApp.services.preferences.page.state.overtimeApplicationEnabled !==
  false;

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
  const application = usePreference(
    "overtimeApplicationEnabled",
    currentOvertimeApplication,
    WorkTimeApp.services.preferences.page.saveOvertimeApplicationEnabled,
  );
  const { value: range, disabled: rangeDisabled } = useScheduleRangeChoice();
  const form = useRef<HTMLFormElement>(null);
  const startTime = useRef<TimeInputHandle>(null);
  const endTime = useRef<TimeInputHandle>(null);
  const advanceToEnd = useTimeRange(startTime, endTime);

  return (
    <div className="page-settings-body work-schedule-settings">
      <form
        id="settingsForm"
        ref={form}
        aria-labelledby="scheduleWorkHoursTitle"
        noValidate
      >
        <h3 id="scheduleWorkHoursTitle" data-sidebar-motion-group="">
          <ClockEditIcon size={20} />
          <span>{t("settings.editWorkScheduleTitle")}</span>
        </h3>
        <div className="schedule-work-header" data-sidebar-motion-group="">
          <fieldset id="scheduleWorkHoursFields" disabled>
            <span id="scheduleWorkHoursLabel" className="label">
              {t("settings.workHours")}
            </span>
            <TimeRange
              labelledBy="scheduleWorkHoursLabel"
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
          </fieldset>
          <Button
            id="scheduleEditToggle"
            htmlType="button"
            type="primary"
            size="large"
            className="hw-button ui-button"
            aria-controls="scheduleWorkHoursFields scheduleEditFields scheduleApplyFields"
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
          <div id="breaksList" data-sidebar-motion-group="">
            <BreakFields />
          </div>
        </fieldset>
        <fieldset id="scheduleApplyFields" disabled>
          <div className="schedule-apply-row" data-sidebar-motion-group="">
            <label className="label" htmlFor="scheduleWorkDuration">
              {t("settings.workDuration")}
            </label>
            <label
              id="scheduleRangeChoiceLabel"
              className="label"
              htmlFor="scheduleRangeChoice"
            >
              {t("settings.scheduleEditMode")}
            </label>
            <NumberInput
              id="scheduleWorkDuration"
              readOnly
              tabIndex={-1}
              precision={1}
              placeholder="—"
              unit="h"
            />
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
                if (value === undefined || scheduleRangeChoice.disabled) return;
                scheduleRangeChoice.value = value;
                form.current?.dispatchEvent(new Event("change"));
              }}
            />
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
        <div
          id="settingsError"
          data-sidebar-motion-group=""
          className="warnings"
          role="alert"
        />
      </form>
      <hr className="settings-content-divider" data-sidebar-motion-group="" />
      <form
        id="overtimeRequirementsForm"
        data-sidebar-motion-group=""
        aria-labelledby="overtimeRequirementsTitle"
      >
        <h3 id="overtimeRequirementsTitle">
          <AdjustmentsPlusIcon size={20} />
          <span>{t("copy.aa0a705310")}</span>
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
      <hr className="settings-content-divider" data-sidebar-motion-group="" />
      <section
        aria-labelledby="workOtherSettingsTitle"
        data-sidebar-motion-group=""
      >
        <h3 id="workOtherSettingsTitle">
          <SettingsCheckIcon size={20} />
          <span>{t("settings.other")}</span>
        </h3>
        <div className="work-other-settings-row">
          <label
            id="overtimeApplicationEnabledLabel"
            htmlFor="overtimeApplicationEnabledSwitch"
          >
            {t("settings.overtimeApplicationEnabled")}
          </label>
          <SwitchField
            id="overtimeApplicationEnabled"
            labelId="overtimeApplicationEnabledLabel"
            checked={application.value}
            disabled={application.busy}
            onChange={(value) => void application.save(value)}
          />
        </div>
        <p className="warnings" role="status">
          {application.failed && t("copy.121c73541e")}
        </p>
      </section>
    </div>
  );
}
