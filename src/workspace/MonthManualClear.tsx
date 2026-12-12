import Btn from "../components/Btn";
import Modal from "../components/DeferredModal";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "../ApplicationTheme";
import { useMonthManualClear } from "./month-manual-clear";
import { useOutsideDismiss } from "../components/useOutsideDismiss";
import {
  resolveSidebarModalOrigin,
  sidebarModalMotion,
  type SidebarModalOrigin,
} from "./sidebar-modal-motion";

export default function MonthManualClear() {
  useLanguage();
  const state = useMonthManualClear();
  const trigger = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  const [request, setRequest] = useState<{
    month: string;
    open: boolean;
    origin?: SidebarModalOrigin;
  } | null>(null);
  const open = !!request?.open && request.month === state.month;
  const panel = useRef<HTMLDivElement>(null);
  const finishLeave = useRef<(() => void) | null>(null);
  const month = request?.month ?? state.month;
  const close = useCallback(() => {
    setRequest((current) =>
      current === request && current?.open
        ? { ...current, open: false }
        : current,
    );
  }, [request]);
  useLayoutEffect(() => () => finishLeave.current?.(), []);
  function closeBeforeRefresh() {
    if (!panel.current) return close();
    return new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(deadline);
        finishLeave.current = null;
        // Let the modal finish its own cleanup before refreshing the workspace.
        setTimeout(resolve, 0);
      };
      // A sidebar hidden during the leave may never dispatch animationend.
      const deadline = setTimeout(finish, 500);
      finishLeave.current = finish;
      close();
    });
  }
  const cancel = () => {
    if (!state.busy) close();
  };
  useOutsideDismiss(panel, open, state.busy, cancel);
  useLayoutEffect(() => {
    if (request?.open && request.month !== state.month) close();
  }, [close, request, state.month]);
  const { t } = WorkTimeApp.i18n;
  return (
    <>
      <Btn
        ref={trigger}
        key={state.month}
        id="clearMonthManual"
        type="default"
        htmlType="button"
        danger
        block
        align="center"
        wrap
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
            open: true,
            origin:
              event.detail > 0 ? { x: event.pageX, y: event.pageY } : undefined,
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
        {...sidebarModalMotion}
        mousePosition={resolveSidebarModalOrigin(request?.origin)}
        modalRender={(content) => (
          <div
            id="clearMonthManualDialog"
            className="sidebar-modal-panel"
            ref={panel}
            inert={!open}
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
          if (!visible) {
            if (!open) {
              setRequest((current) => (current === request ? null : current));
              finishLeave.current?.();
            }
            return;
          }
          if (!open) return;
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
                if (!open || state.busy) return;
                await state.clear?.(request.month, closeBeforeRefresh);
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
