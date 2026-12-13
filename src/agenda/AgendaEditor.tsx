import Button from "antd/es/button";
import Input from "antd/es/input";
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../ApplicationTheme";
import type { Draft, EditorOptions } from "./mount";
import { AgendaProperties } from "./AgendaProperties";

type Props = EditorOptions & {
  change(patch: Partial<Draft>): void;
  view: { editing: boolean; busy: boolean; locked: boolean };
};
export function AgendaEditor({
  draft,
  view,
  schedule,
  footer,
  cancel,
  change,
  categories,
  series,
  startDate,
}: Props) {
  useLanguage();
  const scheduleHost = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    scheduleHost.current?.append(schedule);
    return () => schedule.remove();
  }, [schedule]);
  const t = (key: string) => WorkTimeApp.i18n.t("agenda." + key);
  const saveLabel = t(view.editing ? "saveChanges" : "createItem");
  return (
    <>
      <div className="field agenda-title-field">
        <label htmlFor="agendaTitle">{t("title")}</label>
        <Input.TextArea
          id="agendaTitle"
          rows={1}
          maxLength={120}
          required
          autoComplete="off"
          placeholder={t("titlePlaceholder")}
          className="hw-field"
          value={draft.title}
          onChange={(event) => change({ title: event.target.value })}
        />
      </div>
      <div className="agenda-properties">
        <div ref={scheduleHost} />
        {categories && (
          <AgendaProperties
            draft={draft}
            change={change}
            categories={categories()}
            series={series()}
            date={startDate()}
          />
        )}
      </div>
      <div className="field agenda-note-field">
        <label htmlFor="agendaNote">{t("note")}</label>
        <Input.TextArea
          id="agendaNote"
          rows={3}
          maxLength={5000}
          placeholder={t("notePlaceholder")}
          className="hw-field"
          value={draft.note}
          onChange={(event) => change({ note: event.target.value })}
        />
      </div>
      {createPortal(
        <>
          <Button
            id="agendaCancel"
            disabled={view.busy}
            onClick={cancel}
            htmlType="button"
          >
            {t("cancel")}
          </Button>
          <Button
            id="agendaSave"
            form="agendaForm"
            htmlType="submit"
            type="primary"
            disabled={view.locked || !draft.title.trim()}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            data-hint-text={saveLabel + " (Ctrl/⌘ + Enter)"}
          >
            {saveLabel}
          </Button>
        </>,
        footer,
      )}
    </>
  );
}
