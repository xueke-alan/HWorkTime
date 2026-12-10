import BatchEditor from "./BatchEditor";
import DayEditor from "./DayEditor";
import { SidebarLayout, SidebarHeader } from "./SidebarLayout";
import { useAnalysisView } from "../analysis/load";
import SettingsPane from "./SettingsPaneSlot";
import TimeTemplateDialog from "./TimeTemplateDialog";
import { useYearView } from "./YearCalendarSlot";
import { useApplication } from "../overtime/state";
import "../styles/notifications.css";

function AnalysisSidebarSlot() {
  const { view } = useAnalysisView();
  return (
    <section
      id="analysisSidebar"
      data-sidebar-page=""
      className="analysis-sidebar"
      hidden
      aria-labelledby="analysisSidebarTitle"
    >
      {view && <view.AnalysisSidebar />}
    </section>
  );
}

function YearReportSlot() {
  const { view } = useYearView();
  return view ? <view.YearReport /> : null;
}

function OvertimeApplicationSlot() {
  const { Form, context } = useApplication();
  return Form && context ? (
    <Form key={context.session} context={context} />
  ) : null;
}

export default function WorkEditor() {
  return (
    <>
      <SidebarLayout
        functions={
          <>
            <div className="date-info-area">
              <section
                id="editorInfo"
                className="editor-info"
                role="tabpanel"
                aria-labelledby="date-tab-notifications"
              >
                <div
                  className="notification-summary"
                  role="group"
                  aria-label="通知统计"
                  data-i18n-aria-label="notifications.summary"
                >
                  <div className="notification-filter-list">
                    {[
                      {
                        tone: "all",
                        icon: "stacks",
                        label: "全部",
                        key: "all",
                        count: "notificationAllCount",
                      },
                      {
                        tone: "error",
                        icon: "error",
                        label: "错误",
                        key: "errors",
                        count: "notificationErrorCount",
                      },
                      {
                        tone: "warning",
                        icon: "warning",
                        label: "警告",
                        key: "warnings",
                        count: "notificationWarningCount",
                      },
                      {
                        tone: "info",
                        icon: "info",
                        label: "通知",
                        key: "notices",
                        count: "notificationInfoCount",
                      },
                    ].map(({ tone, icon, label, key, count }) => (
                      <div
                        key={tone}
                        id={"notificationFilterSlot-" + tone}
                        className="notification-filter-slot"
                      >
                        <div className="notification-filter-clip">
                          <button
                            id={"notificationFilter-" + tone}
                            type="button"
                            className={"notification-total tone-" + tone}
                            aria-label={label}
                            aria-pressed={tone === "all"}
                            aria-controls="notificationList"
                            data-hint-text={label}
                            data-i18n-hint-text={"notifications." + key}
                          >
                            <svg className="ui-icon" aria-hidden="true">
                              <use href={"#icon-" + icon} />
                            </svg>
                            <strong id={count}>0</strong>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    id="notificationClear"
                    type="button"
                    className="notification-total notification-clear"
                    aria-label="清除非错误通知"
                    data-i18n-aria-label="notifications.clearNonErrors"
                    data-hint-text="清除非错误通知"
                    data-i18n-hint-text="notifications.clearNonErrors"
                    aria-controls="notificationList"
                    disabled
                  >
                    <svg className="ui-icon" aria-hidden="true">
                      <use href="#icon-delete-outline" />
                    </svg>
                  </button>
                </div>
                <div
                  id="notificationList"
                  className="notification-list"
                  aria-live="polite"
                  aria-atomic="false"
                  data-ui="status"
                  role="status"
                  tabIndex={0}
                >
                  <div id="storageNotice" className="hidden" role="alert">
                    <span id="storageNoticeText"></span>
                  </div>
                  <div
                    id="timeAnomalyNotice"
                    className="hidden"
                    role="alert"
                  ></div>
                  <div id="oaStaleNotice" className="hidden" role="alert"></div>
                  <div
                    id="setupNotice"
                    className="notice hidden"
                    data-i18n-text='{"0":"copy.bc45d8544a"}'
                  >
                    请设置作息与休息时段。
                  </div>
                  <div
                    id="yearNotice"
                    className="notice hidden"
                    data-i18n-text='{"0":"copy.ac6fd9ce70"}'
                  >
                    本年无节假日数据，按周一至周五统计。
                  </div>
                  <p
                    id="notificationFilterEmpty"
                    className="notification-filter-empty hidden"
                    data-i18n-text='{"0":"notifications.noMatches"}'
                  >
                    暂无此类通知
                  </p>
                  <div
                    id="notificationEmpty"
                    className="notification-empty hidden"
                  >
                    <svg
                      className="notification-empty-icon"
                      viewBox="0 0 64 64"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path d="M22 16a13 13 0 0 0-3 9v11l-5 7h36l-5-7v-8M27 12a13 13 0 0 1 9 0M26 49a6 6 0 0 0 12 0M29 6h6m8 9 4 4 9-9" />
                    </svg>
                    <p
                      className="notification-empty-title"
                      data-i18n-text='{"0":"notifications.allClear"}'
                    >
                      一切正常
                    </p>
                    <p
                      className="notification-empty-description"
                      data-i18n-text='{"0":"copy.9f144d4667"}'
                    >
                      暂无通知或异常
                    </p>
                  </div>
                </div>
                <div
                  id="notificationScrollTrack"
                  className="notification-scroll-track"
                  aria-hidden="true"
                  hidden
                >
                  <span
                    id="notificationScrollThumb"
                    className="notification-scroll-thumb"
                  />
                </div>
              </section>
              <section
                id="dateInfoPanel"
                className="date-info-panel"
                hidden
                role="tabpanel"
                tabIndex={0}
              ></section>
            </div>
            <div className="notification-tabs"></div>
          </>
        }
      >
        <div className="editor-content">
          <section
            id="yearAnalysisSidebar"
            data-sidebar-page=""
            className="year-analysis-sidebar"
            hidden
            aria-labelledby="yearAnalysisTitle"
          >
            <SidebarHeader className="year-analysis-header">
              <h2
                id="yearAnalysisTitle"
                className="editor-date"
                data-i18n-text='{"0":"yearView.report"}'
              >
                年度报告
              </h2>
            </SidebarHeader>
            <YearReportSlot />
          </section>
          <AnalysisSidebarSlot />
          <BatchEditor />
          <DayEditor />
        </div>
        <OvertimeApplicationSlot />
        <SettingsPane />
        <TimeTemplateDialog />
      </SidebarLayout>
    </>
  );
}
