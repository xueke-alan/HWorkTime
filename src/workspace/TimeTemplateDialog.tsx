import Modal from "../components/DeferredModal";
import { useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "../ApplicationTheme";
import Btn from "../components/Btn";
import TimeInput, { type TimeInputHandle } from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { useTimeRange } from "../components/time-range";
import { useOutsideDismiss } from "../components/useOutsideDismiss";
import {
  resolveSidebarModalOrigin,
  sidebarModalMotion,
} from "./sidebar-modal-motion";
import {
  timeTemplateDialog,
  useTimeTemplateDialog,
} from "./time-template-dialog";
import "../styles/time-template-dialog.css";

type DialogState = ReturnType<typeof useTimeTemplateDialog>;
type FieldsProps = Pick<DialogState, "busy" | "error"> & {
  request: NonNullable<DialogState["request"]>;
};

function TimeTemplateFields({ request, busy, error }: FieldsProps) {
  const form = useRef<HTMLFormElement>(null);
  const startTime = useRef<TimeInputHandle>(null);
  const endTime = useRef<TimeInputHandle>(null);
  const [nextDay, setNextDay] = useState(request.template?.nextDay ?? false);
  const [invalidField, setInvalidField] = useState("");
  useTimeRange(startTime, endTime);
  useLayoutEffect(() => {
    if (form.current) WorkTimeApp.i18n.apply(form.current);
  }, []);
  const { t } = WorkTimeApp.i18n;
  const message = invalidField
    ? t(
        invalidField === "timeTemplateName"
          ? "copy.4879ecef90"
          : "copy.77858a28a7",
      )
    : error;
  const describeInvalidField = (id: string) =>
    invalidField === id
      ? { "aria-invalid": true, "aria-describedby": "timeTemplateError" }
      : undefined;

  return (
    <form
      id="timeTemplateForm"
      ref={form}
      noValidate
      onInput={(event) => {
        const input = event.target as HTMLInputElement;
        if (invalidField === input.id && input.validity.valid)
          setInvalidField("");
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        const invalid =
          event.currentTarget.querySelector<HTMLInputElement>("input:invalid");
        if (invalid) {
          setInvalidField(invalid.id);
          invalid.focus();
          return;
        }
        setInvalidField("");
        const fields = new FormData(event.currentTarget);
        void request.save({
          name: String(fields.get("name") ?? ""),
          start: String(fields.get("start") ?? ""),
          end: String(fields.get("end") ?? ""),
          nextDay,
        });
      }}
    >
      <div className="field" data-ui="field">
        <label htmlFor="timeTemplateName">{t("copy.bbc511d06d")}</label>
        <input
          id="timeTemplateName"
          name="name"
          type="text"
          maxLength={30}
          pattern=".*\S.*"
          required
          disabled={busy}
          defaultValue={request.template?.name}
          placeholder={t("copy.e777a0f094")}
          className="hw-field"
          {...describeInvalidField("timeTemplateName")}
        />
      </div>
      <div className="template-time-fields">
        <h3 id="timeTemplateTimeTitle">{t("editor.punchTimes")}</h3>
        <TimeRange
          prefix="timeTemplate"
          labelledBy="timeTemplateTimeTitle"
          nextDisabled={busy}
          nextChecked={nextDay}
          onNextChange={setNextDay}
          start={
            <TimeInput
              enterUsesPlaceholder
              id="timeTemplateStart"
              name="start"
              ref={startTime}
              disabled={busy}
              defaultValue={request.template?.start}
              aria-label={t("copy.e5c8b63c01")}
              {...describeInvalidField("timeTemplateStart")}
            />
          }
          end={
            <TimeInput
              enterUsesPlaceholder
              id="timeTemplateEnd"
              name="end"
              ref={endTime}
              disabled={busy}
              defaultValue={request.template?.end}
              aria-label={t("copy.1242101486")}
              {...describeInvalidField("timeTemplateEnd")}
            />
          }
        />
      </div>
      <div id="timeTemplateError" role="alert">
        {message}
      </div>
    </form>
  );
}

export default function TimeTemplateDialog() {
  useLanguage();
  const { open, busy, request, error } = useTimeTemplateDialog();
  const panel = useRef<HTMLDivElement>(null);
  const cancel = () => {
    if (!timeTemplateDialog.busy) timeTemplateDialog.open = false;
  };
  useOutsideDismiss(panel, open, busy, cancel);
  const { t } = WorkTimeApp.i18n;

  return (
    <Modal
      open={open}
      getContainer={false}
      scrollLock={false}
      destroyOnHidden
      rootClassName="sidebar-modal-root"
      className="sidebar-modal"
      {...sidebarModalMotion}
      mousePosition={resolveSidebarModalOrigin(request?.origin)}
      modalRender={(content) => (
        <div
          id="timeTemplateDialog"
          className="sidebar-modal-panel"
          ref={panel}
          inert={!open}
          aria-busy={busy}
        >
          {content}
        </div>
      )}
      title={
        <span id="timeTemplateTitle">
          {t(request?.template ? "copy.7cf04378a1" : "copy.b464e3690d")}
        </span>
      }
      width="100%"
      closable={false}
      keyboard={!busy}
      mask={{ closable: !busy, blur: false }}
      onCancel={cancel}
      afterOpenChange={(visible) => {
        if (!visible || !open) return;
        const content = panel.current;
        if (content && !content.contains(content.ownerDocument.activeElement))
          content
            .querySelector<HTMLInputElement>("#timeTemplateName")
            ?.focus({ preventScroll: true });
      }}
      footer={
        <div className="sidebar-modal-actions">
          {request?.template && (
            <Btn
              id="deleteTimeTemplate"
              htmlType="button"
              variant="text"
              color="danger"
              size="middle"
              className="sidebar-modal-secondary-action"
              disabled={busy}
              wrap
              onAction={request.remove}
            >
              {t("copy.b31745bdff")}
            </Btn>
          )}
          <div className="sidebar-modal-primary-actions">
            <Btn
              id="cancelTimeTemplate"
              htmlType="button"
              type="default"
              size="middle"
              disabled={busy}
              wrap
              onClick={cancel}
            >
              {t("copy.4d0b4688c7")}
            </Btn>
            <Btn
              htmlType="submit"
              form="timeTemplateForm"
              type="primary"
              size="middle"
              disabled={busy}
              wrap
            >
              {t("copy.fbfc58b501")}
            </Btn>
          </div>
        </div>
      }
    >
      {request && (
        <TimeTemplateFields
          key={request.version}
          request={request}
          busy={busy}
          error={error}
        />
      )}
    </Modal>
  );
}
