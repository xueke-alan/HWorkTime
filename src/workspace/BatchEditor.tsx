import { useRef } from "react";
import { useLanguage } from "../ApplicationTheme";
import TimeInput, { type TimeInputHandle } from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { useTimeRange } from "../components/time-range";
import { DayResetButton } from "./DayActions";
import { NumberField } from "./number-field";
import Button from "antd/es/button";
import Card from "antd/es/card";
import { SidebarHeader } from "./SidebarLayout";
import ToolbarSegmented from "./ToolbarSegmented";
import { batchInputMode, useBatchInputMode } from "./batch-input-mode";
import { TimeTemplateEditToggle } from "./views/TimeTemplates";
import "../styles/batch-editor.css";

const actionIcon = (href: string) => (
  <svg
    viewBox="0 0 24 24"
    width={16}
    height={16}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    aria-hidden="true"
  >
    <use href={href} />
  </svg>
);

export default function BatchEditor() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const startTime = useRef<TimeInputHandle>(null);
  const endTime = useRef<TimeInputHandle>(null);
  const modeControl = useRef<HTMLDivElement>(null);
  const { value: mode, revision } = useBatchInputMode();
  const advanceToEnd = useTimeRange(startTime, endTime);
  return (
    <section
      id="batchBar"
      data-sidebar-page=""
      className="batch-editor hidden"
      aria-label="批量填写"
      data-i18n-aria-label="copy.3f712eac83"
    >
      <SidebarHeader className="batch-editor-header editor-mode-header">
        <h2 data-i18n-text='{"0":"copy.3f712eac83"}'>批量填写</h2>
      </SidebarHeader>
      <form
        id="batchForm"
        className="batch-inline-form"
        data-input-mode="direct"
        noValidate
      >
        <Card
          id="batchPreview"
          data-sidebar-motion-group=""
          size="small"
          className="calc-preview editor-preview batch-preview-card"
        >
          <div className="batch-preview-heading">
            <span id="batchModeLabel">{t("batch.method")}</span>
            <ToolbarSegmented
              key={revision}
              controlRef={modeControl}
              id="batchMode"
              name="batchMode"
              size="small"
              aria-labelledby="batchModeLabel"
              aria-controls="batchInputSection"
              value={mode}
              getValue={() => batchInputMode.value}
              options={[
                { value: "direct", label: t("batch.direct") },
                { value: "overtime", label: t("batch.averageOvertime") },
              ]}
              onChange={(value) => {
                if (revision !== batchInputMode.revision) return;
                const event: CustomEvent & { transition?: Promise<unknown> } =
                  new CustomEvent("worktime:batch-mode-change", {
                    bubbles: true,
                    detail: value,
                  });
                modeControl.current?.dispatchEvent(event);
                return event.transition;
              }}
            />
          </div>
          <div className="batch-preview-details">
            <div role="status" aria-live="polite" aria-atomic="true">
              <span id="batchSelectionCount">已选 0 天</span>
            </div>
            <strong id="batchPreviewTime" className="batch-preview-time" />
            <div
              id="batchPreviewStatus"
              className="batch-preview-status"
              aria-live="polite"
              data-ui="status"
              role="status"
            />
          </div>
        </Card>
        <div id="batchInputSection" className="batch-input-section">
          <section
            id="batchDirectFields"
            data-sidebar-motion-group="batch"
            className="day-data-section day-manual-data"
            aria-labelledby="batchManualTitle"
          >
            <h3 id="batchManualTitle" className="day-data-title">
              <svg
                className="record-source-dot day-data-icon manual"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <use href="#icon-pencil-plus" />
              </svg>
              <span data-i18n-text='{"0":"editor.manualData"}'>手动录入</span>
            </h3>
            <div className="two time-fields editor-time-fields day-manual-time-fields">
              <TimeRange
                prefix="batch"
                labelledBy="batchManualTitle"
                endFieldId="batchEndField"
                nextFieldId="batchNextField"
                start={
                  <TimeInput
                    enterUsesPlaceholder
                    id="batchStart"
                    ref={startTime}
                    onChange={advanceToEnd}
                    required
                    aria-label="上班打卡时间"
                    data-i18n-aria-label="copy.111190d5c0"
                    data-hint-text="例如 08:00"
                    data-i18n-hint-text="copy.3cdcf38b5f"
                  />
                }
                end={
                  <TimeInput
                    enterUsesPlaceholder
                    id="batchEnd"
                    ref={endTime}
                    required
                    aria-label="下班打卡时间"
                    data-i18n-aria-label="copy.c3a416d554"
                    data-hint-text="例如 17:30"
                    data-i18n-hint-text="copy.b1da808151"
                  />
                }
              />
              <div className="day-reset-area">
                <DayResetButton batch />
              </div>
            </div>
            <div className="batch-schedule-line">
              <p id="batchSchedule" className="day-schedule"></p>
            </div>
          </section>
          <div
            id="batchOvertimeFields"
            data-sidebar-motion-group="batch"
            hidden
          >
            <div className="field">
              <label
                htmlFor="batchFillStart"
                data-i18n-text='{"0":"batch.fillStart"}'
              >
                补全上班时间
              </label>
              <TimeInput
                id="batchFillStart"
                placeholder="00:00"
                required
                aria-describedby="batchPreviewStatus"
              />
            </div>
            <div className="field">
              <label
                htmlFor="batchCalcOvertime"
                data-i18n-text='{"0":"batch.averageOvertime"}'
              >
                累计平均加班
              </label>
              <NumberField
                id="batchCalcOvertime"
                placeholder="1.50"
                suffix="h"
                min={-24}
                max={24}
                step={0.01}
                aria-describedby="batchPreviewStatus"
              />
            </div>
          </div>
          <div className="day-editor-bottom">
            <section
              id="batchDirectTemplates"
              data-sidebar-motion-group="batch"
              className="time-template-area batch-template-area"
              aria-label="模板填写"
              data-i18n-aria-label="copy.a3aafbc510"
            >
              <div className="time-template-header">
                <h3 className="time-template-title">
                  <svg
                    className="ui-icon time-template-icon"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <use href="#icon-keyframes" />
                  </svg>
                  <span
                    id="batchTimeTemplateSectionTitle"
                    data-i18n-text='{"0":"copy.a4de4da184"}'
                  >
                    打卡模板
                  </span>
                </h3>
                <div className="template-header-actions" data-ui="toolbar">
                  <TimeTemplateEditToggle batch />
                  <Button
                    id="batchAddTimeTemplate"
                    type="text"
                    htmlType="button"
                    aria-label="添加上下班时间模板"
                    data-hint-text="添加模板"
                    data-i18n-aria-label="copy.5dee818996"
                    data-i18n-hint-text="copy.026d50c271"
                    className="hw-button ui-button icon-only"
                  >
                    <svg className="ui-icon" aria-hidden="true">
                      <use href="#icon-add" />
                    </svg>
                  </Button>
                </div>
              </div>
              <div className="template-toolbar" data-ui="toolbar">
                <div
                  id="batchTimeTemplateList"
                  className="time-template-list"
                ></div>
              </div>
            </section>
            <div
              className="batch-footer day-editor-footer"
              data-sidebar-motion-group=""
            >
              <div id="batchError" className="warnings" role="alert"></div>
              <div className="editor-actions day-action-row" data-ui="toolbar">
                <div className="day-action-group batch-editor-actions">
                  <Button
                    id="batchSubmitContinue"
                    data-sidebar-motion-group="batch-only"
                    autoInsertSpace={false}
                    icon={actionIcon("#icon-arrow-forward")}
                    htmlType="button"
                  >
                    <span className="button-label">
                      {t("batch.submitContinue")}
                    </span>
                  </Button>
                  <Button
                    id="batchSave"
                    type="primary"
                    autoInsertSpace={false}
                    icon={actionIcon("#icon-check")}
                    htmlType="submit"
                  >
                    <span className="button-label">
                      {t("batch.submitExit")}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
