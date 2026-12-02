import Button from "antd/es/button";
import { createPortal } from "react-dom";
import {
  FolderIcon,
  HorizontalRuleIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
  RepeatIcon,
  PauseIcon,
  PlayIcon,
} from "../tabler-icons";
import { mountView } from "../mount-view";
import { useLanguage } from "../ApplicationTheme";
import { WorkspaceReturnButton } from "../workspace/WorkspaceReturnButton";
import { WorkspaceToolbarIconButton } from "../workspace/WorkspaceToolbarIconButton";

interface ToolbarState {
  busy: boolean;
  reading: boolean;
  needsAccess: boolean;
  statusHost?: HTMLElement;
}
type ToolbarActions = {
  activate: (key: string) => void;
  text: (key: string) => string;
};
function MusicToolbar({
  activate,
  text,
  busy,
  reading,
  needsAccess,
  statusHost,
}: ToolbarActions & ToolbarState) {
  useLanguage();
  return (
    <>
      <WorkspaceReturnButton
        id="musicExitButton"
        label={text("returnMain")}
        onClick={() => activate("exit")}
      />
      <h2 id="musicTitle">{text("title")}</h2>
      <Button
        id="musicLibraryToggle"
        aria-controls="musicLibraryRail"
        aria-label={text("libraryMenu")}
        data-hint-text={text("libraryMenu")}
        onClick={() => activate("library")}
        className="hw-button music-button workspace-toolbar-action music-rail-toggle"
      >
        <FolderIcon aria-hidden="true" />
        <span>{text("libraryMenu")}</span>
      </Button>
      <WorkspaceToolbarIconButton
        id="musicMinimize"
        label={text("minimize")}
        hint={text("minimize")}
        icon={<HorizontalRuleIcon />}
        onClick={() => activate("minimize")}
      />
      {statusHost &&
        createPortal(
          <>
            <Button
              id="musicReconnect"
              hidden={!needsAccess}
              onClick={() => activate("access")}
              className="hw-button music-button"
            >
              {text("access")}
            </Button>
            <Button
              hidden={!busy && !reading}
              onClick={() => activate("cancel")}
              className="hw-button music-button"
            >
              {text(reading && !busy ? "cancelTags" : "cancel")}
            </Button>
          </>,
          statusHost,
        )}
    </>
  );
}
export function mountMusicToolbar(
  host: HTMLElement,
  activate: ToolbarActions["activate"],
  text: ToolbarActions["text"],
) {
  const view = mountView(host);
  const state: ToolbarState = {
    busy: false,
    reading: false,
    needsAccess: false,
  };
  function render() {
    view.render(<MusicToolbar {...state} activate={activate} text={text} />);
  }
  render();
  return {
    setStatusHost(host: HTMLElement) {
      state.statusHost = host;
      render();
    },
    update(busy: boolean, reading: boolean, needsAccess: boolean) {
      if (
        state.busy === busy &&
        state.reading === reading &&
        state.needsAccess === needsAccess
      )
        return;
      Object.assign(state, { busy, reading, needsAccess });
      render();
    },
    dispose: view.dispose,
  };
}
type TransportAction = (action: string, source: HTMLElement) => void;
function MusicTransport({
  activate,
  mode,
  paused,
  empty,
  access,
}: {
  activate: TransportAction;
  mode: string;
  paused: boolean;
  empty: boolean;
  access: boolean;
}) {
  useLanguage();
  const repeat = mode === "one" || mode === "list";
  const buttons = [
    {
      action: "shuffle",
      id: "musicShuffle",
      icon: ShuffleIcon,
      label: "shuffle",
      pressed: mode === "shuffle",
    },
    { action: "previous", icon: SkipBackIcon, label: "previous" },
    {
      action: "toggle",
      id: "musicPlay",
      icon: paused ? PlayIcon : PauseIcon,
      label: paused ? "play" : "pause",
    },
    { action: "next", icon: SkipForwardIcon, label: "next" },
    {
      action: "repeat",
      id: "musicRepeat",
      icon: RepeatIcon,
      label: repeat ? mode : "order",
      pressed: repeat,
    },
  ];
  return buttons.map(({ action, id, icon: Icon, label, pressed }) => {
    const caption = WorkTimeApp.i18n.t("media.music." + label);
    const style =
      action === "toggle"
        ? "music-play"
        : action === "repeat" && mode === "one"
          ? "is-repeat-one"
          : "";
    return (
      <Button
        key={action}
        id={id}
        className={"hw-button music-button " + style}
        aria-label={caption}
        data-hint-text={caption}
        aria-pressed={pressed}
        data-music-glyph={action === "toggle" ? label : action}
        disabled={empty || (pressed === undefined && access)}
        onClick={(event) => activate(action, event.currentTarget)}
      >
        <span className="music-glyph" aria-hidden="true">
          <Icon />
        </span>
      </Button>
    );
  });
}
export function mountMusicTransport(
  host: HTMLElement,
  activate: TransportAction,
) {
  const view = mountView(host);
  let previous = "";
  function update(
    mode: string,
    paused: boolean,
    empty: boolean,
    access: boolean,
  ) {
    const signature = [mode, paused, empty, access].join("/");
    if (signature === previous) return;
    previous = signature;
    view.render(
      <MusicTransport {...{ activate, mode, paused, empty, access }} />,
    );
  }
  update("order", true, true, false);
  return { update, dispose: view.dispose };
}
