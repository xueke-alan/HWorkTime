import { mountMusicLibrary } from "./MusicLibrary";
import { mountMusicToolbar, mountMusicTransport } from "./mount";
import { createMediaSelectGroup } from "./selects";

export function registerMusicViews() {
  Object.assign(WorkTimeApp.ui, {
    mountMusicLibrary,
    mountMusicToolbar,
    mountMusicTransport,
    createMediaSelectGroup,
  });
}
