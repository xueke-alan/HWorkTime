import Btn from "../components/Btn";
import Modal from "antd/es/modal";
import { useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "../ApplicationTheme";
import { useMonthManualClear } from "./month-manual-clear";
import { useOutsideDismiss } from "../components/useOutsideDismiss";
import {
  useSidebarModalPanel,
  type SidebarModalOrigin,
} from "./sidebar-modal-motion";

export default function MonthManualClear() {
  useLanguage();
  const state = useMonthManualClear();
  const trigger = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  const [request, setRequest] = useState<{
    month: string;
    origin?: SidebarModalOrigin;
  } | null>(null);
  const requestedMonth = request?.month ?? null;
  const open = requestedMonth !== null && requestedMonth === state.month;
  const { panel, attachPanel } = useSidebarModalPanel(open, request?.origin);
  const month = requestedMonth || state.month;
  const cancel = () => {
    if (!state.busy) setRequest(null);
  };
  useOutsideDismiss(panel, open, state.busy, cancel);
  useLayoutEffect(() => {
    if (requestedMonth !== null && requestedMonth !== state.month)
      setRequest(null);
  }, [requestedMonth, state.month]);
  const { t } = WorkTimeApp.i18n;
  return (
    <>
      <Btn
        ref={trigger}
        key={state.month}
        id="clearMonthManual"
        type="default"
        size="small"
        htmlType="button"
        className="month-manual-clear"
        gap={4}
        icon={
          <svg
            className="ui-icon"
            width={16}
            height={16}
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <use href="#icon-delete-outline" />
          </svg>
        }
        disabled={state.disabled || !state.clear}
        loading={state.busy}
        loadingPlacement="overlay"
        autoInsertSpace={false}
        onAction={(event) =>
          setRequest({
            month: state.month,
            origin:
              event.detail > 0
                ? { x: event.clientX, y: event.clientY }
                : undefined,
          })
        }
      >
        {t("editor.clearMonth")}
      </Btn>
      <Modal
        open={open}
        getContainer={() =>
          trigger.current!.closest<HTMLElement>("#sidebarContent")!
        }
        scrollLock={false}
        destroyOnHidden
        rootClassName="sidebar-modal-root"
        className="sidebar-modal"
        transitionName=""
        maskTransitionName=""
        mousePosition={{ x: 0, y: 0 }}
        modalRender={(content) => (
          <div
            id="clearMonthManualDialog"
            className="sidebar-modal-panel"
            ref={attachPanel}
            aria-busy={state.busy}
          >
            {content}
          </div>
        )}
        title={
          <>
            <span>{t("editor.clearMonthTitle")}</span>
            <time className="month-manual-clear-month" dateTime={month}>
              {month}
            </time>
          </>
        }
        width="100%"
        closable={false}
        keyboard={!state.busy}
        mask={{ closable: !state.busy, blur: false }}
        onCancel={cancel}
        afterOpenChange={(visible) => {
          if (!visible) return;
          const content = panel.current;
          if (content && !content.contains(content.ownerDocument.activeElement))
            content
              .querySelector<HTMLButtonElement>("#cancelClearMonthManual")
              ?.focus({ preventScroll: true });
        }}
        footer={
          <div className="sidebar-modal-actions">
            <Btn
              id="cancelClearMonthManual"
              htmlType="button"
              type="default"
              size="middle"
              disabled={state.busy}
              wrap
              onClick={cancel}
            >
              {t("copy.4d0b4688c7")}
            </Btn>
            <Btn
              id="confirmClearMonthManual"
              htmlType="button"
              type="primary"
              size="middle"
              danger
              disabled={state.busy || state.disabled || !state.clear}
              loading={state.busy}
              loadingPlacement="overlay"
              autoInsertSpace={false}
              wrap
              onAction={async () => {
                if (!requestedMonth || state.busy) return;
                if (await state.clear?.(requestedMonth)) setRequest(null);
              }}
            >
              {t("editor.clearMonthConfirm")}
            </Btn>
          </div>
        }
      >
        <p className="month-manual-clear-description">
          {t("editor.clearMonthDescription")}
        </p>
      </Modal>
    </>
  );
}
