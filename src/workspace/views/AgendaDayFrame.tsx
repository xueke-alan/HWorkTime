import { SidebarHeader } from "../SidebarLayout";
import Button from "antd/es/button";
export default function AgendaDayFrame() {
  return (
    <>
      <SidebarHeader className="agenda-heading">
        <h2 id="agendaDate">
          <time id="agendaDateValue" /> <span id="agendaWeekday" />
        </h2>
      </SidebarHeader>
      <div className="agenda-day-toolbar" hidden data-ui="toolbar">
        <Button
          data-ui="button"
          id="agendaBack"
          htmlType="button"
          hidden
          className="hw-button ui-button icon-only"
        >
          <svg className="ui-icon" aria-hidden="true">
            <use href="#icon-chevron-left" />
          </svg>
        </Button>
        <h2 id="agendaFormTitle"></h2>
      </div>
      <div
        id="agendaCritical"
        className="agenda-critical"
        role="alert"
        hidden
      ></div>
      <section id="agendaDayDetails" className="agenda-day-details">
        <div className="agenda-list-actions">
          <p id="agendaListCount" />
          <Button
            data-ui="button"
            id="agendaNew"
            htmlType="button"
            type="primary"
            icon={
              <svg className="ui-icon" aria-hidden="true">
                <use href="#icon-add" />
              </svg>
            }
          >
            <span data-agenda-text="new" />
          </Button>
        </div>
        <div id="agendaList" className="agenda-list" tabIndex={0}></div>
        <div
          id="agendaDeleteFeedback"
          className="agenda-delete-feedback"
          hidden
        >
          <span id="agendaDeleteStatus" role="status" />
          <Button
            id="agendaUndoDelete"
            htmlType="button"
            type="text"
            aria-describedby="agendaDeleteStatus"
          >
            <span data-agenda-text="undoDelete" />
          </Button>
        </div>
      </section>
      <div className="agenda-editor-body">
        <form
          id="agendaForm"
          className="agenda-form"
          aria-labelledby="agendaFormTitle"
        >
          <fieldset data-ui="fieldset" id="agendaFields"></fieldset>
        </form>
      </div>
      <div className="agenda-feedback">
        <p id="agendaError" className="warnings" role="alert"></p>
        <p id="agendaStatus" role="status" aria-live="polite"></p>
      </div>
      <div className="agenda-editor-footer" hidden>
        <p
          id="agendaDraft"
          className="muted"
          role="status"
          hidden
          data-agenda-text="unsavedChanges"
        ></p>
        <div className="agenda-actions" data-ui="toolbar"></div>
      </div>
    </>
  );
}
