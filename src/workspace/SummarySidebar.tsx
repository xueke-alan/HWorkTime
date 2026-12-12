import Alert from "antd/es/alert";
import Btn from "../components/Btn";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DeviceDesktopDownIcon } from "../tabler-icons";
import { oaActions, useOAActions } from "./views";
import { useLanguage } from "../ApplicationTheme";
import SummaryPet from "./pixelpets/SummaryPetSlot";
import {
  ImportRows,
  ImportHistory,
  ImportHistoryCount,
  ImportHistoryMergeButton,
  ImportHistoryAction,
  ImportSourceDeleteButton,
} from "../imports/ImportRecords";
import "../styles/summary-sidebar.css";
export default function SummarySidebar() {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const { back, yearMode, clipboardNotice, shortcut } = useOAActions();
  const [headerBack, setHeaderBack] = useState(back);
  const header = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = cards.current;
    if (!element) return;
    const sidebar = element.closest<HTMLElement>(".summary-sidebar")!;
    // Place the native scrollbar in the outer gutter without narrowing cards.
    const updateGutter = () => {
      const width = Math.max(0, element.offsetWidth - element.clientWidth);
      const value = width + "px";
      if (sidebar.style.getPropertyValue("--summary-scrollbar-width") !== value)
        sidebar.style.setProperty("--summary-scrollbar-width", value);
    };
    updateGutter();
    const observer = new ResizeObserver(updateGutter);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // Keep the outgoing button intact while it fades into the year/month label.
  if (!yearMode && headerBack !== back) setHeaderBack(back);
  useEffect(() => {
    if (!yearMode || headerBack === back) return;
    let cancelled = false;
    // Read after the calendar controller has applied the header's CSS transition.
    const frame = requestAnimationFrame(() => {
      const animations = header.current?.getAnimations() || [];
      void Promise.allSettled(
        animations.map((animation) => animation.finished),
      ).then(() => {
        if (!cancelled) setHeaderBack(back);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [back, yearMode, headerBack]);
  const pasteInput = useRef<HTMLTextAreaElement>(null);
  const pasteHint = t("copy.4c7c6082dd");
  return (
    <>
      <aside
        className="panel summary-sidebar"
        aria-label="工时概览"
        data-i18n-aria-label="copy.6bcc55abab"
        data-ui="panel"
      >
        <div className="oa-entry sidebar-actions">
          <Btn.Split
            ref={header}
            id="oaRecordActions"
            className={headerBack ? "is-return" : undefined}
            role="group"
            aria-label={t("copy.8e91ca9989")}
            size="large"
            radius={8}
            height={38}
            rightWidth="var(--oa-site-width)"
            rightVisible={!headerBack}
            motion={!yearMode}
            main={{
              id: "importOpen",
              color: "primary",
              variant: "outlined",
              wrap: true,
              children: headerBack || t("copy.ed282645c7"),
            }}
            right={{
              id: "importOASite",
              color: "primary",
              variant: "filled",
              wave: "none",
              "aria-label": t("copy.bba6f511e6"),
              icon: <DeviceDesktopDownIcon aria-hidden="true" />,
            }}
          />
          <span className="sidebar-year-month" aria-hidden="true">
            <span
              id="sidebarYearMonthText"
              className="sidebar-year-month-text year-month-label"
              role="img"
            >
              <span
                className="sidebar-year-number year-month-year"
                aria-hidden="true"
              />
              <span className="calendar-date-divider" aria-hidden="true">
                /
              </span>
              <span
                className="sidebar-month-number year-month-month"
                aria-hidden="true"
              />
            </span>
          </span>
        </div>
        <div className="left-page-viewport" data-left-stage="">
          <section
            ref={cards}
            id="cards"
            className="cards"
            data-left-page="overview"
            data-sidebar-order="10"
            data-left-place="center"
            aria-label="工时汇总"
            tabIndex={0}
            data-i18n-aria-label="copy.370463779d"
          />
          <SummaryPet summary={cards} />
          <div className="sidebar-oa-workspace">
            <dialog
              id="importDialog"
              aria-label="导入 OA 记录"
              className="sidebar-oa-pane"
              data-left-page="import"
              data-sidebar-order="20"
              data-left-place="right"
              aria-hidden="true"
              inert
              aria-modal="false"
              data-i18n-aria-label="copy.8e91ca9989"
              data-ui="dialog"
            >
              <div className="dialog-body">
                <div
                  className="import-input-grid hw-field"
                  data-left-motion-row=""
                >
                  <textarea
                    ref={pasteInput}
                    id="pasteText"
                    rows={6}
                    aria-label={pasteHint}
                    placeholder={pasteHint}
                    data-i18n-aria-label="copy.4c7c6082dd"
                    data-i18n-placeholder="copy.4c7c6082dd"
                    className="hw-field"
                  ></textarea>
                  {clipboardNotice && (
                    <Alert
                      id="importClipboardNotice"
                      className="import-clipboard-notice"
                      type="info"
                      title={t("import.clipboardAutofilled")}
                      closable={{
                        "aria-label": t("copy.6c14bd7f6f"),
                        onClose: () => {
                          oaActions.clipboardNotice = false;
                          pasteInput.current?.focus({ preventScroll: true });
                        },
                      }}
                    />
                  )}
                </div>
                <div
                  className="row dialog-section-spacing"
                  data-left-motion-row=""
                >
                  <span
                    id="importSummary"
                    className="muted import-caption"
                    role="status"
                  >
                    暂无解析
                  </span>
                </div>
              </div>
              <div
                data-ui="toolbar"
                className="dialog-foot import-dialog-foot"
                data-left-motion-row=""
              >
                <div className="import-footer-links">
                  <Btn
                    id="oaShortcut"
                    htmlType="button"
                    data-hint-text="考勤系统"
                    aria-label="考勤系统，点击打开，按住两秒编辑链接"
                    data-i18n-hint-text="copy.17ee70762b"
                    data-i18n-aria-label="copy.a6ba7e0e2c"
                    className="hw-button ui-button"
                    icon={
                      <svg className="ui-icon">
                        <use href="#icon-open-in-new" />
                      </svg>
                    }
                    onAction={() => shortcut?.open()}
                    longPress={
                      shortcut
                        ? {
                            onAction: shortcut.edit,
                            enabled: shortcut.enabled,
                            cancelShortAfterFeedback: true,
                          }
                        : undefined
                    }
                  >
                    <span
                      className="button-label"
                      data-i18n-text='{"0":"copy.17ee70762b"}'
                    >
                      考勤系统
                    </span>
                  </Btn>
                </div>
                <div data-ui="toolbar" className="import-footer-actions">
                  <Btn
                    id="commitImport"
                    disabled
                    className="hw-button ui-button primary"
                    htmlType="button"
                    icon={
                      <svg className="ui-icon" aria-hidden="true">
                        <use href="#icon-check" />
                      </svg>
                    }
                  >
                    <span
                      className="button-label"
                      data-i18n-text='{"0":"copy.de6433b70d"}'
                    >
                      确认导入
                    </span>
                  </Btn>
                </div>
              </div>
              <section
                className="sidebar-import-history"
                aria-label="导入历史"
                data-i18n-aria-label="copy.dc71cd204d"
              >
                <div
                  className="left-page-viewport import-history-region"
                  data-left-stage=""
                >
                  <section
                    id="importHistoryPage"
                    data-left-page="history"
                    data-sidebar-order="10"
                    data-left-place="center"
                  >
                    <div
                      className="sidebar-history-heading"
                      data-left-motion-row=""
                    >
                      <h3 id="importHistoryTitle">{t("copy.dc71cd204d")}</h3>
                      <ImportHistoryMergeButton />
                      <ImportHistoryCount mode="history" />
                    </div>
                    <div className="sidebar-history-scroll">
                      <ImportHistory />
                    </div>
                  </section>
                  <section
                    id="importResultsPage"
                    data-left-page="results"
                    data-sidebar-order="20"
                    data-left-place="right"
                    aria-hidden="true"
                    inert
                  >
                    <div
                      className="sidebar-history-heading"
                      data-left-motion-row=""
                    >
                      <h3 id="importResultsTitle">{t("copy.2dc2565cb9")}</h3>
                      <ImportHistoryCount mode="results" />
                    </div>
                    <div
                      id="importResultsContent"
                      className="sidebar-history-scroll"
                    >
                      <div id="importDetails">
                        <div
                          id="importWarnings"
                          className="warnings"
                          role="alert"
                        ></div>
                        <div id="importTable">
                          <ImportRows />
                        </div>
                      </div>
                    </div>
                  </section>
                  <ImportHistoryAction />
                </div>
              </section>
            </dialog>

            <dialog
              id="sourceDialog"
              aria-labelledby="sourceDialogTitle"
              className="sidebar-oa-pane"
              data-left-page="source"
              data-sidebar-order="30"
              data-left-place="right"
              aria-hidden="true"
              inert
              aria-modal="false"
              data-ui="dialog"
            >
              <div className="dialog-head" data-left-motion-row="">
                <h2
                  id="sourceDialogTitle"
                  tabIndex={-1}
                  data-i18n-text='{"0":"copy.d82c9100ca"}'
                >
                  记录来源
                </h2>
                <ImportSourceDeleteButton />
                <Btn
                  data-close="sourceDialog"
                  aria-label="关闭"
                  data-i18n-aria-label="copy.6c14bd7f6f"
                  className="hw-button ui-button"
                  htmlType="button"
                  icon={
                    <svg className="ui-icon" aria-hidden="true">
                      <use href="#icon-close" />
                    </svg>
                  }
                ></Btn>
              </div>
              <div id="sourceBody" className="dialog-body"></div>
              <ImportHistoryAction fromDetail />
            </dialog>
          </div>
        </div>
      </aside>
    </>
  );
}
