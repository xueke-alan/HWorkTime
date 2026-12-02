import Button from "antd/es/button";
import { createPortal } from "react-dom";
import { mountReaderShelf } from "./ReaderShelf";
import {
  BooksIcon,
  HorizontalRuleIcon,
  SidebarSimpleIcon,
} from "../tabler-icons";
import { mountView } from "../mount-view";
import { useLanguage } from "../ApplicationTheme";
import { WorkspaceReturnButton } from "../workspace/WorkspaceReturnButton";
import { WorkspaceToolbarIconButton } from "../workspace/WorkspaceToolbarIconButton";
import { SidebarHeader } from "../workspace/SidebarLayout";
import { createMediaSelectGroup } from "./selects";

export function registerReaderViews() {
  Object.assign(WorkTimeApp.ui, { mountReaderToolbar, createMediaSelectGroup });
}

type Props = {
  reading: boolean;
  narrow: boolean;
  visible: boolean;
  controls: string;
  book: string;
  minimizeHost: HTMLElement;
  minimizeDisabled: boolean;
  activate: (id: string) => void;
};
function ReaderToolbar({
  reading,
  narrow,
  visible,
  controls,
  book,
  minimizeHost,
  minimizeDisabled,
  activate,
}: Props) {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const exitLabel = t("copy.11d0241540");
  const minimizeLabel = t("media.reader.minimize");
  const sidebarLabel = t(
    reading ? "media.reader.sidebar" : "media.reader.libraryFilters",
  );
  const classes = "hw-button reader-button reader-icon-button";
  return (
    <>
      <WorkspaceReturnButton
        id="readerExit"
        hint={exitLabel}
        label={exitLabel}
        onClick={() => activate("exit")}
      />
      <Button
        id="readerSidebarToggle"
        hidden={!reading && !narrow}
        aria-expanded={visible}
        aria-controls={controls}
        data-hint-text={sidebarLabel}
        aria-label={sidebarLabel}
        onClick={() => activate("sidebar")}
        className={classes}
      >
        <span className="reader-glyph">
          <SidebarSimpleIcon aria-hidden="true" />
        </span>
        <span className="reader-button-label">{sidebarLabel}</span>
      </Button>
      <div className="reader-toolbar-title">
        <h2 id="readerTitle" className="reader-title" title={book || undefined}>
          {book || t("media.reader.title")}
        </h2>
      </div>
      <Button
        id="readerShelf"
        hidden={!reading}
        data-hint-text={t("media.reader.shelf")}
        aria-label={t("media.reader.shelf")}
        onClick={() => activate("shelf")}
        className={classes}
      >
        <span className="reader-glyph">
          <BooksIcon aria-hidden="true" />
        </span>
        <span className="reader-button-label">{t("media.reader.shelf")}</span>
      </Button>
      {createPortal(
        <WorkspaceToolbarIconButton
          id="readerMinimize"
          label={minimizeLabel}
          hint={minimizeLabel}
          icon={<HorizontalRuleIcon />}
          disabled={minimizeDisabled}
          onClick={() => activate("minimize")}
        />,
        minimizeHost,
      )}
    </>
  );
}

export function mountReaderToolbar(
  host: HTMLElement,
  activate: Props["activate"],
  minimizeHost: HTMLElement,
) {
  const view = mountView(host);
  function update(
    reading: boolean,
    narrow: boolean,
    visible: boolean,
    controls: string,
    book: string,
    minimizeDisabled: boolean,
  ) {
    view.render(
      <ReaderToolbar
        {...{
          reading,
          narrow,
          visible,
          controls,
          book,
          minimizeHost,
          minimizeDisabled,
          activate,
        }}
      />,
    );
  }
  update(false, false, false, "", "", false);
  return {
    update,
    mountShelf: mountReaderShelf,
    mountSidebarHeading(host: HTMLElement) {
      mountView(host).render(<ReaderSidebarHeading />);
    },
    dispose: view.dispose,
  };
}

function ReaderSidebarHeading() {
  useLanguage();
  return (
    <SidebarHeader className="reader-sidebar-heading sidebar-app-heading">
      <h2>{WorkTimeApp.i18n.t("media.reader.title")}</h2>
    </SidebarHeader>
  );
}
