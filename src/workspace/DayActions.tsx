import Button from "antd/es/button";
import NumberInput from "../components/NumberInput";
import { useDayActions } from "./day-actions-state";

const icon = (href: string) => (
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

export default function DayActions() {
  const state = useDayActions();
  return (
    <div
      className="editor-actions day-action-row leave-control"
      data-ui="toolbar"
    >
      <div id="dayDefaultActions" className="day-action-group">
        <div id="dayLeaveArea">
          <Button
            id="dayLeaveToggle"
            danger={state.leaveActive}
            htmlType="button"
            aria-label="填写请假时长"
            aria-expanded="false"
            aria-pressed="false"
            aria-controls="dayLeavePanel"
            block
            autoInsertSpace={false}
            icon={icon("#icon-event-busy")}
          >
            <span className="button-label" id="dayLeaveLabel">
              {state.leaveLabel}
            </span>
          </Button>
        </div>
        <div id="plannedOvertimeArea" className="planned-overtime hidden">
          <Button
            id="plannedOvertimeToggle"
            type={state.overtimeActive ? "primary" : "default"}
            htmlType="button"
            aria-pressed="false"
            block
            autoInsertSpace={false}
            icon={icon(state.overtimeIcon)}
          >
            <span className="button-label">{state.overtimeLabel}</span>
          </Button>
        </div>
        <Button
          id="clearManual"
          danger
          htmlType="button"
          data-hint-text="清除当天手动工时、请假、备注和日期类型；保留 OA 原始记录及时间模板"
          aria-label="重置当天填写"
          data-i18n-hint-text="copy.2bb2fc44a7"
          data-i18n-aria-label="copy.26490f361a"
          block
          autoInsertSpace={false}
          icon={icon("#icon-restore")}
        >
          <span
            className="button-label"
            data-i18n-text='{"0":"copy.3d81345303"}'
          >
            重置
          </span>
        </Button>
      </div>
      <div
        id="dayLeavePanel"
        className="day-action-group"
        hidden
        inert
        role="group"
        aria-label="请假时长填写"
        data-i18n-aria-label="copy.91981865eb"
      >
        <NumberInput
          id="dayLeave"
          style={{ fontSize: 16 }}
          precision={1}
          step={0.5}
          min={0}
          emptyValue={0}
          unit="h"
          icon={icon("#icon-event-busy")}
          aria-label="请假时长 / 小时"
          data-i18n-aria-label="copy.e4d7defa2e"
        />
        <Button
          id="dayLeaveFull"
          htmlType="button"
          aria-label="全天请假"
          data-i18n-aria-label="copy.0c09c38655"
          block
          autoInsertSpace={false}
          icon={icon("#icon-event-busy")}
        >
          <span
            className="button-label"
            data-i18n-text='{"0":"copy.79b62069f5"}'
          >
            全天
          </span>
        </Button>
        <Button
          id="dayLeaveDone"
          type="primary"
          htmlType="button"
          aria-label="提交请假时长"
          data-i18n-aria-label="copy.6e985fed7d"
          block
          autoInsertSpace={false}
          icon={icon("#icon-check")}
        >
          <span
            className="button-label"
            data-i18n-text='{"0":"copy.09cbc97ae2"}'
          >
            提交
          </span>
        </Button>
      </div>
    </div>
  );
}
