import Button from "antd/es/button";
import Input from "antd/es/input";
import Tooltip from "antd/es/tooltip";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { mountView } from "../mount-view";
import { useLanguage } from "../ApplicationTheme";
import { MagnifyingGlassIcon, SpinnerIcon } from "../tabler-icons";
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
    ref.current!.replaceChildren(WorkTimeApp.games.createIcon(icon));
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
function AchievementTrophy() {
  const gradient = useId();
  return (
    <svg
      className="game-menu-trophy-art"
      viewBox="0 0 64 72"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradient}
          x1="15"
          y1="12"
          x2="48"
          y2="55"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--trophy-light)" />
          <stop offset="0.38" stopColor="var(--trophy-main)" />
          <stop offset="0.65" stopColor="var(--trophy-light)" />
          <stop offset="1" stopColor="var(--trophy-dark)" />
        </linearGradient>
        <linearGradient id={`${gradient}-shine`}>
          <stop stopColor="white" stopOpacity="0" />
          <stop offset="0.5" stopColor="white" stopOpacity="0.85" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${gradient}-clip`}>
          <use href={`#${gradient}-body`} />
        </clipPath>
      </defs>
      <g
        id={`${gradient}-body`}
        fill={`url(#${gradient})`}
        stroke="var(--trophy-dark)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <path d="M18 17H8v9c0 9 6 15 15 16l2-6c-7 0-11-4-11-10v-3h5m27-6h10v9c0 9-6 15-15 16l-2-6c7 0 11-4 11-10v-3h-5" />
        <path d="M27 43h10v10l7 5H20l7-5Z" />
        <path d="M17 14h30l-2 17c-1 10-7 16-13 16s-12-6-13-16Z" />
        <rect x="15" y="11" width="34" height="6" rx="3" />
        <path d="M20 57h24l3 8H17Z" />
        <rect x="14" y="64" width="36" height="5" rx="2" />
      </g>
      <path
        d="m32 23 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"
        fill="var(--trophy-dark)"
        opacity=".65"
      />
      <path
        d="m22 21 1 9c.4 3.4 1.4 6 3 8"
        stroke="var(--trophy-light)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <g clipPath={`url(#${gradient}-clip)`}>
        <path
          className="game-menu-trophy-shine"
          d="M-32 4h15l30 68H-2Z"
          fill={`url(#${gradient}-shine)`}
        />
      </g>
      <g className="game-menu-trophy-dust" fill="var(--trophy-light)">
        <circle cx="8" cy="62" r="0.8" />
        <circle cx="54" cy="55" r="1" />
        <circle cx="16" cy="45" r="0.7" />
        <circle cx="47" cy="66" r="0.65" />
        <circle cx="57" cy="32" r="0.7" />
      </g>
      <g className="game-menu-trophy-sparkles" fill="var(--trophy-light)">
        <path d="m9 8 1.5 4.5L15 14l-4.5 1.5L9 20l-1.5-4.5L3 14l4.5-1.5Z" />
        <path d="m54 34 1.5 4.5L60 40l-4.5 1.5L54 46l-1.5-4.5L48 40l4.5-1.5Z" />
        <g className="game-menu-trophy-gold-sparkles">
          <path d="m51 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />
          <path d="m11 45 1.5 4.5L17 51l-4.5 1.5L11 57l-1.5-4.5L5 51l4.5-1.5Z" />
          <circle cx="33" cy="5" r="1.5" />
          <circle cx="58" cy="57" r="1.5" />
        </g>
      </g>
    </svg>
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
        const requirement = t(requirementKey, {
          tile: String(target),
          score: String(target),
        });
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
              <AchievementTrophy />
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
              <hr className="game-menu-detail-divider" />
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
