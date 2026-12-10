import { version } from "../package.json";
import { useRef } from "react";
import WorkspaceMenubar from "./workspace/WorkspaceMenubar";
import CalendarPanel from "./workspace/CalendarPanel";
import SummarySidebar from "./workspace/SummarySidebar";
import WorkEditor from "./workspace/WorkEditor";
import WorkspaceDialogs from "./workspace/WorkspaceDialogs";
import TopPets from "./workspace/top-pets/TopPetsSlot";
import "./styles/workspace.css";
import "./styles/sidebar-layout.css";
const menubar = <WorkspaceMenubar />;
const sidebar = <SummarySidebar />;
const calendar = <CalendarPanel />;
const editor = <WorkEditor />;
const dialogs = <WorkspaceDialogs />;

export default function WorkWorkspace({ stage }: { stage: number }) {
  const workspace = useRef<HTMLDivElement>(null);
  return (
    <>
      <main className="wrap work-layout">
        <div ref={workspace} className="workspace" data-ui="workspace">
          <section className="work-main panel">
            <div className="work-body">
              {menubar}
              {stage >= 1 && sidebar}
              {stage >= 2 && calendar}
              <span className="workspace-column-divider" aria-hidden="true">
                <span className="workspace-column-divider-heading" />
              </span>
            </div>
            <footer className="calendar-footer">
              <div id="calendarFoot" className="calendar-foot"></div>
              <span className="site-meta">
                <button
                  className="site-update-button"
                  type="button"
                  aria-label={`HWorkTime ${version}`}
                >
                  <span className="site-update-sizer" aria-hidden="true">
                    HWorkTime <span id="siteVersion">{version}</span>
                  </span>
                  <span className="site-update-label" aria-hidden="true">
                    HWorkTime {version}
                  </span>
                </button>
                <span
                  className="site-update-status summary-number-accessible"
                  role="status"
                />
                <span className="site-copyright">
                  ©
                  <a
                    href="https://github.com/xueke-alan/HWorkTime"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    2026 xueke-alan
                  </a>
                </span>
              </span>
              <div
                id="yearLegend"
                className="legend year-legend hidden"
                aria-label="热力图图例"
                data-i18n-aria-label="copy.16d4ac0d6d"
              ></div>
            </footer>
          </section>
          {stage >= 3 && editor}
        </div>
        {stage >= 3 && <TopPets workspace={workspace} />}
      </main>
      {stage >= 4 && dialogs}
    </>
  );
}
