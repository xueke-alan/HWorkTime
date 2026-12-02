import { useLanguage } from "../ApplicationTheme";
import { createPortal } from "react-dom";
import { mountView } from "../mount-view";
import ToolbarSegmented from "../workspace/ToolbarSegmented";
import { WorkspaceReturnButton } from "../workspace/WorkspaceReturnButton";
import { practiceViews } from "./PracticeViews";

const pages = ["courses", "statistics"];
function TypingWorkspace({
  current,
  navigate,
  close,
  toolbar,
}: {
  current: string;
  navigate: (page: string) => void;
  close: () => void;
  toolbar: HTMLElement;
}) {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const exitLabel = t("workspace.returnCalendar");
  const title = t("typing.title");
  return (
    <>
      {createPortal(
        <>
          <div className="typing-toolbar-start">
            <WorkspaceReturnButton
              id="typingExitButton"
              hint={exitLabel}
              label={exitLabel}
              onClick={close}
            />
            <h2 id="typingTitle" title={title}>
              {title}
            </h2>
          </div>
          <nav className="typing-navigation" aria-label={title} data-ui="nav">
            <ToolbarSegmented
              className="typing-page-switcher"
              compactOnNarrow
              aria-label={title}
              aria-controls="typingWorkspaceContent"
              value={current}
              options={pages.map((page) => ({
                value: page,
                label: t("typing." + page),
              }))}
              onChange={navigate}
            />
          </nav>
        </>,
        toolbar,
      )}
      <div className="typing-main">
        <div id="typingWorkspaceContent" className="typing-content" />
        <div className="typing-notice" hidden data-ui="status" role="status" />
      </div>
    </>
  );
}
export function mountTyping(
  shell: HTMLElement,
  toolbar: HTMLElement,
  navigate: (page: string) => void,
  close: () => void,
) {
  const view = mountView(shell);
  function setPage(page: string) {
    view.render(
      <TypingWorkspace
        current={page}
        navigate={navigate}
        close={close}
        toolbar={toolbar}
      />,
    );
  }
  setPage("courses");
  const practice = practiceViews();
  return {
    setPage,
    practice,
    dispose() {
      practice.reset();
      view.dispose();
    },
  };
}
