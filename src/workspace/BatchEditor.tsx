import { useRef } from "react";
import TimeInput, { type TimeInputHandle } from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { useTimeRange } from "../components/time-range";
import { NumberField } from "./number-field";
import Button from "antd/es/button";
import Card from "antd/es/card";
import Compact from "antd/es/space/Compact";
import { SidebarHeader } from "./SidebarLayout";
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
  const startTime = useRef<TimeInputHandle>(null);
  const endTime = useRef<TimeInputHandle>(null);
  useTimeRange(startTime, endTime);
  return (
    <section
      id="batchBar"
      className="batch-editor hidden"
      aria-label="批量填写"
      data-i18n-aria-label="copy.3f712eac83"
    >
      <SidebarHeader className="batch-editor-header editor-mode-header">
        <h2 data-i18n-text='{"0":"copy.3f712eac83"}'>批量填写</h2>
      </SidebarHeader>
      <form id="batchForm" className="batch-inline-form" noValidate>
        <div className="batch-toolbar" data-ui="toolbar">
          <div className="batch-toolbar-group">
            <h3
              id="batchQuickSelectTitle"
              className="batch-toolbar-title"
              data-i18n-text='{"0":"batch.quickSelect"}'
            >
              快速选择
            </h3>
            <Compact
              className="batch-selection-group batch-button-group"
              aria-labelledby="batchQuickSelectTitle"
              data-ui="group"
              role="group"
            >
              <Button
                id="batchAutoSelect"
                htmlType="button"
                data-i18n-hint-text="batch.autoSelectHint"
                data-hint-text="选择本月所有可批量填写且信息不全的日期"
                className="hw-button ui-button subtle"
              >
                <span
                  className="button-label"
                  data-i18n-text='{"0":"batch.selectMissing"}'
                >
                  选本月未填
                </span>
              </Button>
              <Button
                id="batchClearSelection"
                htmlType="button"
                aria-label="清空选择"
                data-hint-text="清空选择"
                data-i18n-aria-label="batch.clearSelection"
                data-i18n-hint-text="batch.clearSelection"
                className="hw-button ui-button subtle icon-only"
              >
                <svg className="ui-icon" aria-hidden="true">
                  <use href="#icon-close" />
                </svg>
              </Button>
            </Compact>
          </div>
          <div
            className="batch-toolbar-group"
            role="group"
            aria-labelledby="batchInputModeTitle"
          >
            <h3
              id="batchInputModeTitle"
              className="batch-toolbar-title"
              data-i18n-text='{"0":"batch.inputMode"}'
            >
              切换输入模式
            </h3>
            <Button
              id="batchModeToggle"
              htmlType="button"
              aria-controls="batchInputSection"
              className="hw-button ui-button subtle batch-mode-toggle"
            >
              <svg className="ui-icon batch-mode-icon" aria-hidden="true">
                <use href="#icon-arrows-left-right" />
              </svg>
              <span className="button-label">按加班时长</span>
            </Button>
          </div>
        </div>
        <div
          id="batchInputSection"
          className="batch-input-section"
          data-input-mode="direct"
        >
          <section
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
            <div className="two time-fields batch-input-fields editor-time-fields">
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
                    onChange={(text, meta) => {
                      const input = startTime.current?.getInput();
                      const next = endTime.current?.getInput();
                      if (
                        meta.status === "valid" &&
                        input &&
                        input.ownerDocument.activeElement === input &&
                        input.selectionStart === text.length &&
                        input.selectionEnd === text.length &&
                        next &&
                        !next.disabled &&
                        !next.readOnly
                      )
                        endTime.current?.selectHour();
                    }}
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
                alternateEnd={
                  <div
                    id="batchOvertimeFields"
                    hidden
                    className="time-entry"
                    data-ui="field"
                  >
                    <NumberField
                      id="batchCalcOvertime"
                      aria-label="每天加班 / 小时"
                      data-i18n-aria-label="batch.dailyOvertime"
                      placeholder="0"
                      suffix="h"
                      min={0}
                      max={24}
                      step={0.5}
                      aria-describedby="batchCalcResult"
                      className="hw-field number-input"
                    />
                  </div>
                }
              />
            </div>
            <div className="batch-schedule-line">
              <p id="batchSchedule" className="day-schedule"></p>
              <p
                id="batchCalcResult"
                className="day-schedule"
                aria-live="polite"
              ></p>
            </div>
          </section>
          <div className="day-editor-bottom">
            <section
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
                  <span data-i18n-text='{"0":"copy.a4de4da184"}'>打卡模板</span>
                </h3>
                <div className="template-header-actions" data-ui="toolbar">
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
            <div className="batch-footer day-editor-footer">
              <div id="batchError" className="warnings" role="alert"></div>
              <div className="editor-actions day-action-row" data-ui="toolbar">
                <div className="day-action-group batch-editor-actions">
                  <Button
                    id="batchReset"
                    danger
                    block
                    autoInsertSpace={false}
                    icon={actionIcon("#icon-delete-outline")}
                    htmlType="button"
                    data-hint-text="删除所选日期的已填数据"
                    aria-label="删除所选日期的已填数据"
                    data-i18n-hint-text="batch.clearSelectedAction"
                    data-i18n-aria-label="batch.clearSelectedAction"
                  >
                    <span
                      className="button-label"
                      data-i18n-text='{"0":"batch.clearSelectedShort"}'
                    >
                      删除所选
                    </span>
                  </Button>
                  <Button
                    id="batchStage"
                    block
                    autoInsertSpace={false}
                    icon={actionIcon("#icon-stacks")}
                    htmlType="button"
                    aria-label="暂存当前填写并继续选择下一批"
                    data-hint-text="暂存当前填写并继续选择下一批"
                    data-i18n-aria-label="batch.stageAction"
                    data-i18n-hint-text="batch.stageAction"
                  >
                    <span
                      className="button-label"
                      data-i18n-text='{"0":"batch.stageShort"}'
                    >
                      暂存
                    </span>
                  </Button>
                  <Button
                    id="batchCancel"
                    block
                    autoInsertSpace={false}
                    icon={actionIcon("#icon-close")}
                    htmlType="button"
                  >
                    <span
                      className="button-label"
                      data-i18n-text='{"0":"batch.cancelShort"}'
                    >
                      取消
                    </span>
                  </Button>
                  <Button
                    id="batchSave"
                    type="primary"
                    block
                    autoInsertSpace={false}
                    icon={actionIcon("#icon-check")}
                    htmlType="submit"
                  >
                    <span
                      className="button-label"
                      data-i18n-text='{"0":"batch.saveShort"}'
                    >
                      确认
                    </span>
                  </Button>
                </div>
              </div>
              <Card
                id="batchPreview"
                size="small"
                className="calc-preview editor-preview batch-preview-card"
              >
                <div className="batch-preview-heading">
                  <strong
                    id="batchSelectionCount"
                    className="batch-selection-count"
                    aria-live="polite"
                    data-ui="status"
                    role="status"
                  >
                    已选 0 天
                  </strong>
                  <strong
                    id="batchPreviewTime"
                    className="batch-preview-time"
                  />
                </div>
                <div
                  id="batchPreviewStatus"
                  className="batch-preview-status"
                  aria-live="polite"
                  data-ui="status"
                  role="status"
                ></div>
                <p
                  id="batchStagedCount"
                  className="batch-staged-count"
                  aria-live="polite"
                  role="status"
                  hidden
                />
              </Card>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
