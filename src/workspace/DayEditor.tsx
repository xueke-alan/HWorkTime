import { useRef } from "react";
import TimeInput, { type TimeInputHandle } from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { useTimeRange } from "../components/time-range";
import DayActions, { DayResetButton } from "./DayActions";
import Button from "antd/es/button";
import { SidebarHeader } from "./SidebarLayout";
import Card from "antd/es/card";
import { CirclesRelationIcon } from "../tabler-icons";
import "../styles/day-editor.css";

export default function DayEditor() {
  const startTime = useRef<TimeInputHandle>(null);
  const endTime = useRef<TimeInputHandle>(null);
  const advanceToEnd = useTimeRange(startTime, endTime);
  return (
    <div id="dayEditor" data-sidebar-page="" className="day-editor">
      <SidebarHeader className="editor-day-header editor-mode-header">
        <div
          id="editorDate"
          className="editor-date attendance-heading-date"
        ></div>
      </SidebarHeader>
      <form id="dayForm" className="day-editor-form">
        <div className="day-data-sections">
          <section
            id="dayImportedData"
            className="day-data-section day-imported-data"
            data-sidebar-motion-group=""
            aria-labelledby="dayImportedTitle"
          >
            <h3 id="dayImportedTitle" className="day-data-title">
              <svg
                className="record-source-dot day-data-icon oa"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <use href="#icon-database-down" />
              </svg>
              <span data-i18n-text='{"0":"editor.importedData"}'>导入数据</span>
            </h3>
            <div className="day-imported-stage" aria-live="polite">
              <p className="day-imported-clocks">
                <span className="day-imported-range">
                  <span
                    id="dayImportedStart"
                    className="day-imported-clock is-placeholder"
                    data-number-motion=""
                  >
                    H:M
                  </span>
                  <span className="day-imported-separator" aria-hidden="true">
                    –
                  </span>
                  <span
                    id="dayImportedEnd"
                    className="day-imported-clock is-placeholder"
                    data-number-motion=""
                  >
                    H:M
                  </span>
                </span>
                <sup
                  id="dayImportedNext"
                  aria-hidden="true"
                  aria-label="次日下班（跨午夜）"
                  data-i18n-aria-label="copy.905f84b1cb"
                >
                  +1
                </sup>
                <span className="day-imported-status">
                  <Button
                    id="sourceOpen"
                    type="text"
                    size="small"
                    htmlType="button"
                    inert
                    aria-hidden="true"
                    aria-label="查看记录来源"
                    data-hint-text="查看记录来源"
                    data-i18n-aria-label="copy.ebb94ef899"
                    data-i18n-hint-text="copy.ebb94ef899"
                    className="day-imported-status-item day-imported-source-button"
                    icon={<CirclesRelationIcon size={18} />}
                  />
                  <span
                    id="dayImportedNoData"
                    className="day-imported-status-item day-imported-no-data"
                    data-i18n-text='{"0":"editor.noData"}'
                  >
                    无数据
                  </span>
                </span>
              </p>
            </div>
            <p
              id="daySchedule"
              className="day-schedule"
              aria-label="当前工时排班"
              data-i18n-aria-label="copy.139ee0e57d"
            ></p>
          </section>
          <section
            className="day-data-section day-manual-data"
            data-sidebar-motion-group=""
            aria-labelledby="dayManualTitle"
          >
            <h3 id="dayManualTitle" className="day-data-title">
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
                prefix="day"
                labelledBy="dayManualTitle"
                start={
                  <TimeInput
                    id="dayStart"
                    ref={startTime}
                    onChange={advanceToEnd}
                    aria-label="上班打卡时间"
                    data-i18n-aria-label="copy.111190d5c0"
                    data-hint-text="例如 08:00"
                    data-i18n-hint-text="copy.3cdcf38b5f"
                  />
                }
                end={
                  <TimeInput
                    id="dayEnd"
                    ref={endTime}
                    aria-label="下班打卡时间"
                    data-i18n-aria-label="copy.c3a416d554"
                    data-hint-text="例如 17:30"
                    data-i18n-hint-text="copy.b1da808151"
                  />
                }
              />
              <div className="day-reset-area">
                <DayResetButton />
              </div>
            </div>
          </section>
          <div
            id="daySourceBadge"
            data-sidebar-motion-group=""
            className="day-source-badge-track"
            data-source=""
            role="img"
            aria-hidden="true"
          >
            {[1, 2, 3, 4].map((trail) => (
              <div
                key={trail}
                className="day-source-badge-pose day-source-badge-trail"
                data-trail={trail}
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" focusable="false">
                  <use href="#icon-rosette-discount-check" />
                </svg>
              </div>
            ))}
            <div className="day-source-badge-pose">
              <svg
                className="day-source-badge"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <use href="#icon-rosette-discount-check" />
              </svg>
            </div>
          </div>
          <div className="day-source-switch-track" data-sidebar-motion-group="">
            <div className="day-source-badge-pose day-source-switch-pose">
              <button
                id="daySourceSwitch"
                className="day-source-switch"
                type="button"
                hidden
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <use href="#icon-refresh" />
                </svg>
              </button>
            </div>
          </div>
        </div>
        <div className="day-editor-bottom">
          <section
            className="time-template-area"
            data-sidebar-motion-group=""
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
                  id="addTimeTemplate"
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
              <div id="timeTemplateList" className="time-template-list"></div>
            </div>
          </section>

          <div className="day-editor-footer">
            <DayActions />
            <Card
              id="dayPreview"
              data-sidebar-motion-group=""
              size="small"
              className="calc-preview editor-preview"
              aria-live="polite"
            >
              <div id="dayPreviewBody" />
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
