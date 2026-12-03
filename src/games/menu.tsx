import Button from "antd/es/button";
import Input from "antd/es/input";
import Tooltip from "antd/es/tooltip";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { mountView } from "../mount-view";
import { useLanguage } from "../ApplicationTheme";
import { MagnifyingGlassIcon, SpinnerIcon, TrophyIcon } from "../tabler-icons";
import { WorkspaceReturnButton } from "../workspace/WorkspaceReturnButton";
import { bindScroll } from "./menu-scroll";
import { searchGames } from "./menu-search";
export interface MenuEntry {
  id: string;
  nameKey: string;
  descriptionKey: string;
  icon: string;
}
export interface GameMenuOptions {
  selectedId: string;
  loadingId?: string | null;
  onSelect: (id: string) => void;
  onLaunch: (id: string) => void;
  storageNotice?: () => string | null;
}
function Artwork({ icon }: { icon: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const first = WorkTimeApp.games.createIcon(icon);
    ref.current!.replaceChildren(first);
    if (icon === "game-ball-sort") ref.current!.append(first.cloneNode(true));
  }, [icon]);
  return (
    <span
      ref={ref}
      className="game-menu-artwork"
      data-icon={icon}
      aria-hidden="true"
    />
  );
}
function GameTrophies({ id }: { id: string }) {
  const trophies = WorkTimeApp.services.gameArchive.achievements(id);
  const { t } = WorkTimeApp.i18n;
  if (!trophies.length)
    return (
      <div className="game-menu-trophies">
        <p className="game-menu-trophy-note">
          {t("games.achievements.notAvailable")}
        </p>
      </div>
    );
  return (
    <div
      className="game-menu-trophies"
      role="group"
      aria-label={t("games.achievements.label")}
    >
      {trophies.map(({ tier, target, requirementKey, unlocked }) => {
        const name = t("games.achievements." + tier);
        const state = t(
          unlocked
            ? "games.achievements.unlocked"
            : "games.achievements.locked",
        );
        const requirement = t(requirementKey, { tile: String(target) });
        const hint = [name, state, requirement].join(" · ");
        return (
          <Tooltip key={tier} title={hint} trigger={["hover", "focus"]}>
            <button
              type="button"
              className="game-menu-trophy"
              data-tier={tier}
              data-unlocked={unlocked}
              aria-label={hint}
              onClick={(event) => event.currentTarget.focus()}
            >
              <TrophyIcon size="1.35rem" />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
function GameMenu({
  entries,
  selected,
  loadingId,
  options,
  choose,
}: {
  entries: MenuEntry[];
  selected: string;
  loadingId: string | null;
  options: GameMenuOptions;
  choose: (id: string) => void;
}) {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const [query, setQuery] = useState("");
  const matches = searchGames(entries, query, t);
  const active = matches.find((entry) => entry.id === selected) ?? matches[0];
  const list = useRef<HTMLDivElement>(null),
    area = useRef<HTMLDivElement>(null),
    track = useRef<HTMLDivElement>(null),
    thumb = useRef<HTMLDivElement>(null),
    detail = useRef<HTMLElement>(null),
    description = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (list.current)
      return bindScroll(
        list.current,
        area.current!,
        track.current!,
        thumb.current!,
      );
  }, [query, matches.length]);
  useLayoutEffect(() => {
    if (description.current) description.current.scrollTop = 0;
    if (detail.current) detail.current.scrollTop = 0;
  }, [active?.id]);
  function selectEntry(id: string) {
    choose(id);
    options.onSelect(id);
  }
  function launchEntry(id: string) {
    if (active && active.id !== selected) selectEntry(active.id);
    setQuery("");
    options.onLaunch(id);
  }
  function keydown(event: KeyboardEvent, entryIndex?: number) {
    if (
      !active ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const index = entryIndex ?? matches.indexOf(active);
    let next: number;
    switch (event.key) {
      case "Enter":
        event.preventDefault();
        if (!event.repeat) launchEntry(matches[index].id);
        return;
      case "ArrowDown":
        next = Math.min(index + 1, matches.length - 1);
        break;
      case "ArrowUp":
        next = Math.max(index - 1, 0);
        break;
      case "Home":
      case "End":
        if (entryIndex === undefined) return;
        next = event.key === "Home" ? 0 : matches.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const button = list.current!.children[next] as HTMLButtonElement;
    if (entryIndex === undefined) {
      button.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else {
      button.focus();
    }
    if (matches[next].id !== active.id) selectEntry(matches[next].id);
  }
  const notice = options.storageNotice?.();
  return (
    <>
      <header className="game-menu-header">
        <h2>{t("games.menu")}</h2>
        <Input
          type="search"
          size="small"
          className="game-menu-search"
          prefix={
            <MagnifyingGlassIcon className="ui-icon" aria-hidden="true" />
          }
          aria-label={t("games.search")}
          placeholder={`${t("games.search")}(${WorkTimeApp.i18n.number(entries.length)})`}
          value={query}
          onKeyDown={(event) => keydown(event)}
          onChange={(event) => {
            setQuery(event.target.value);
            if (list.current) list.current.scrollTop = 0;
          }}
        />
        <p className="game-menu-storage-notice" role="status">
          {notice && t(notice)}
        </p>
      </header>
      <div className="game-library">
        {active ? (
          <>
            <div ref={area} className="game-menu-scroll">
              <div
                ref={list}
                className="game-menu-list"
                role="group"
                data-ui="group"
                aria-label={t("games.menu")}
              >
                {matches.map((entry, index) => (
                  <Button
                    key={entry.id}
                    type="text"
                    data-game={entry.id}
                    aria-pressed={active.id === entry.id}
                    aria-busy={loadingId === entry.id || undefined}
                    tabIndex={active.id === entry.id ? 0 : -1}
                    onKeyDown={(event) => keydown(event, index)}
                    onClick={() => selectEntry(entry.id)}
                    onDoubleClick={() => launchEntry(entry.id)}
                    className="hw-button ui-button game-menu-entry"
                  >
                    <Artwork icon={entry.icon} />
                    <span className="game-menu-name">{t(entry.nameKey)}</span>
                    {loadingId === entry.id && (
                      <SpinnerIcon
                        size="1rem"
                        className="game-menu-spinner tabler-spinner"
                      />
                    )}
                  </Button>
                ))}
              </div>
              <div
                ref={track}
                className="game-menu-scroll-track"
                aria-hidden="true"
              >
                <div ref={thumb} className="game-menu-scroll-thumb" />
              </div>
            </div>
            <section
              ref={detail}
              className="game-menu-detail"
              aria-label={t(active.nameKey)}
            >
              <header className="game-menu-detail-header">
                <Artwork icon={active.icon} />
                <h3>{t(active.nameKey)}</h3>
              </header>
              <p
                ref={description}
                className="game-menu-description"
                tabIndex={-1}
              >
                {t(active.descriptionKey)}
              </p>
              <Button
                aria-label={t("games.play") + " · " + t(active.nameKey)}
                onClick={() => launchEntry(active.id)}
                className="hw-button ui-button primary game-menu-play"
              >
                {t("games.play")}
              </Button>
              <GameTrophies key={active.id} id={active.id} />
            </section>
          </>
        ) : (
          <p className="game-menu-empty" role="status">
            {t(entries.length ? "games.noMatches" : "games.empty")}
          </p>
        )}
      </div>
    </>
  );
}
export function renderGameMenu(
  container: HTMLElement,
  options: GameMenuOptions,
) {
  const view = mountView(container);
  const entries = WorkTimeApp.games.list();
  let selected =
    entries.find((entry) => entry.id === options.selectedId)?.id ??
    entries[0]?.id ??
    "";
  let loadingId = options.loadingId ?? null;
  function render() {
    view.render(
      <GameMenu
        {...{ options, entries, selected, loadingId }}
        choose={select}
      />,
    );
  }
  function select(id: string) {
    if (selected === id || !entries.some((entry) => entry.id === id)) return;
    selected = id;
    render();
  }
  render();
  return {
    setLoading(id: string | null) {
      if (loadingId === id) return;
      loadingId = id;
      render();
    },
    refresh: render,
    dispose: view.dispose,
  };
}
function SessionToolbar({ title, exit }: { title?: string; exit: () => void }) {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  return (
    <>
      <WorkspaceReturnButton
        id="gameExitButton"
        label={t("workspace.returnCalendar")}
        onClick={exit}
      />
      <h2 id="gameTitle">{title && t(title)}</h2>
    </>
  );
}
export function mountGameToolbar(host: HTMLElement, exit: () => void) {
  const view = mountView(host);
  function show(title?: string) {
    view.render(<SessionToolbar title={title} exit={exit} />);
  }
  show();
  return { show, dispose: view.dispose };
}
