import Button from "antd/es/button";
import Dropdown from "antd/es/dropdown";
import { HeartIcon, MoreIcon, PauseIcon, PlayIcon } from "../tabler-icons";
import { mountView } from "../mount-view";
import { useLanguage } from "../ApplicationTheme";

interface Track {
  path: string;
  title: string;
  artist?: string;
  album?: string;
  error?: string;
  missing?: boolean;
}
interface TrackListProps {
  tracks: Track[];
  current?: string;
  paused: boolean;
  canPlay: boolean;
  emptyState?: "noResults" | "emptyFavorites" | "playlistEmpty";
  memberKey: (track: Track) => string;
  inLater: (track: Track) => boolean;
  toggleLater?: (track: Track) => void;
  addToPlaylist?: (track: Track) => void;
  removeFromPlaylist?: (track: Track) => void;
  favorite: (track: Track) => boolean;
  play: (track: Track) => void;
  toggle: (track: Track, icon: Element | null) => void;
  clear: () => void;
  text: (key: string) => string;
}
function TrackList({
  tracks,
  current,
  paused,
  canPlay,
  emptyState,
  memberKey,
  inLater,
  toggleLater,
  addToPlaylist,
  removeFromPlaylist,
  favorite,
  play,
  toggle,
  clear,
  text,
}: TrackListProps) {
  useLanguage();
  return (
    <>
      {tracks.map((track) => {
        const selected = !track.missing && track.path === current;
        const starred = !track.missing && favorite(track);
        const favoriteLabel = text(starred ? "unfavorite" : "favorite");
        const playing = selected && !paused && !track.error;
        const status =
          track.error || (selected ? (playing ? "nowPlaying" : "paused") : "");
        const later = inLater(track);
        const laterLabel = text(later ? "listenLaterRemove" : "listenLaterAdd");
        const items = [];
        if (addToPlaylist && !track.missing)
          items.push({ key: "add", label: text("playlistAdd") });
        if (removeFromPlaylist)
          items.push({ key: "remove", label: text("playlistRemoveTrack") });
        return (
          <li
            key={memberKey(track)}
            data-music-row-key={memberKey(track)}
            className={
              "music-track" +
              (selected ? " is-current" : "") +
              (playing ? " is-playing" : "")
            }
          >
            <Button
              className="music-track-select"
              data-music-path={track.path}
              aria-current={selected || undefined}
              disabled={!canPlay || track.missing}
              data-hint-text={track.path}
              onClick={() => play(track)}
            >
              <span className="music-track-icon" aria-hidden="true">
                {playing ? (
                  <span className="music-track-meter">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : selected && !track.error ? (
                  <PauseIcon />
                ) : (
                  <PlayIcon />
                )}
              </span>
              <span className="music-track-identity">
                <strong>{track.title}</strong>
                <span className="music-track-subtitle">
                  {[track.artist, track.album].filter(Boolean).join(" · ") ||
                    track.path}
                </span>
                {status && (
                  <span
                    className={
                      track.error ? "music-track-error" : "music-track-state"
                    }
                  >
                    {text(status)}
                  </span>
                )}
              </span>
            </Button>
            {!track.missing && (
              <Button
                className="music-button music-favorite music-track-favorite"
                data-music-glyph="heart"
                data-music-favorite={track.path}
                aria-pressed={starred}
                aria-label={`${favoriteLabel} · ${track.title}`}
                data-hint-text={favoriteLabel}
                onClick={(event) =>
                  toggle(
                    track,
                    event.currentTarget.querySelector(".music-glyph"),
                  )
                }
              >
                <span className="music-glyph" aria-hidden="true">
                  <HeartIcon />
                </span>
              </Button>
            )}
            {(!track.missing || later) && (
              <Button
                className="music-button music-track-later"
                disabled={!toggleLater}
                aria-pressed={later}
                aria-label={`${laterLabel} · ${track.title}`}
                data-hint-text={laterLabel}
                onClick={() => toggleLater?.(track)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <use href="#icon-clock" />
                </svg>
              </Button>
            )}
            {items.length > 0 && (
              <Dropdown
                trigger={["click"]}
                menu={{
                  items,
                  onClick: ({ key }) =>
                    key === "add"
                      ? addToPlaylist?.(track)
                      : removeFromPlaylist?.(track),
                }}
                getPopupContainer={(trigger) =>
                  trigger.closest<HTMLElement>(".music-dialog") || document.body
                }
              >
                <Button
                  className="music-button music-track-more"
                  aria-label={`${text("playlistTrackActions")} · ${track.title}`}
                  data-hint-text={text("playlistTrackActions")}
                >
                  <MoreIcon aria-hidden="true" />
                </Button>
              </Dropdown>
            )}
          </li>
        );
      })}
      {emptyState && (
        <li className="music-empty">
          <p>{text(emptyState)}</p>
          <Button
            className="music-button"
            data-music-empty-action
            onClick={clear}
          >
            {text(emptyState === "noResults" ? "clearSearch" : "allSongs")}
          </Button>
        </li>
      )}
    </>
  );
}
interface LyricsProps {
  lines?: { time: number; text: string }[];
  plain?: string;
  active: number;
  waiting: boolean;
  canSeek: boolean;
  seek: (time: number) => void;
  text: (key: string) => string;
}
function Lyrics({
  lines,
  plain,
  active,
  waiting,
  canSeek,
  seek,
  text,
}: LyricsProps) {
  useLanguage();
  if (waiting) return <p className="music-plain-lyrics">{text("loading")}</p>;
  if (!lines?.length)
    return (
      <>
        <p className={"music-plain-lyrics" + (plain ? " has-text" : "")}>
          {plain || text("noLyrics")}
        </p>
        {!plain && <p className="music-lyric-hint">{text("lyricHint")}</p>}
      </>
    );
  return lines.map((line, index) => (
    <Button
      key={index}
      className={"music-lyric-line" + (active === index ? " is-current" : "")}
      aria-current={active === index ? true : undefined}
      disabled={!canSeek}
      onClick={() => seek(line.time)}
    >
      {line.text || "♪"}
    </Button>
  ));
}
export function mountMusicLibrary(list: HTMLElement, lyrics: HTMLElement) {
  const songs = mountView(list),
    verses = mountView(lyrics);
  return {
    tracks(props: TrackListProps) {
      songs.render(<TrackList {...props} />);
    },
    lyrics(props: LyricsProps) {
      verses.render(<Lyrics {...props} />);
    },
    dispose() {
      songs.dispose();
      verses.dispose();
    },
  };
}
