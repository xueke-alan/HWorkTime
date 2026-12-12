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
      <div
        className="agenda-day-toolbar"
        data-sidebar-motion-group="agendaForm"
        hidden
        data-ui="toolbar"
      >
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
        <p
          id="agendaDraft"
          role="status"
          hidden
          data-agenda-text="unsavedChanges"
        />
      </div>
      <div
        id="agendaCritical"
        data-sidebar-motion-group="agendaForm"
        className="agenda-critical"
        role="alert"
        hidden
      ></div>
      <section
        id="agendaDayDetails"
        data-sidebar-page=""
        className="agenda-day-details"
      >
        <div className="agenda-list-actions" data-sidebar-motion-group="">
          <div className="agenda-filters">
            {["all", "open"].map((filter) => (
              <button
                type="button"
                key={filter}
                data-agenda-filter={filter}
                aria-pressed={filter === "all"}
                aria-controls="agendaList"
              >
                <span
                  data-agenda-text={
                    filter === "all" ? "filterAll" : "filterOpen"
                  }
                />
                <span className="agenda-filter-count" />
              </button>
            ))}
          </div>
          <p id="agendaListCount" role="status" />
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
            <span data-agenda-text="addShort" />
          </Button>
        </div>
        <div
          id="agendaList"
          role="list"
          aria-labelledby="agendaListCount"
          data-sidebar-motion-list=""
          className="agenda-list"
          tabIndex={0}
        ></div>
        <div
          id="agendaDeleteFeedback"
          data-sidebar-motion-group=""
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
          data-sidebar-page=""
          className="agenda-form"
          aria-labelledby="agendaFormTitle"
        >
          <fieldset
            data-ui="fieldset"
            id="agendaFields"
            data-sidebar-motion-group=""
          ></fieldset>
        </form>
      </div>
      <div className="agenda-feedback">
        <p
          id="agendaError"
          data-sidebar-motion-group="agendaForm"
          className="warnings"
          role="alert"
        ></p>
        <p
          id="agendaStatus"
          data-sidebar-motion-group="agendaForm"
          role="status"
          aria-live="polite"
        ></p>
      </div>
      <div
        className="agenda-editor-footer"
        data-sidebar-motion-group="agendaForm"
        hidden
      >
        <div className="agenda-actions" data-ui="toolbar"></div>
      </div>
    </>
  );
}
