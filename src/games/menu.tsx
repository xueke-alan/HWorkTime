import Button from "antd/es/button";
import Input from "antd/es/input";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { mountView } from "../mount-view";
import { useLanguage } from "../ApplicationTheme";
import { MagnifyingGlassIcon, SpinnerIcon } from "../tabler-icons";
import { WorkspaceReturnButton } from "../workspace/WorkspaceReturnButton";
import { bindScroll } from "./menu-scroll";
import { searchGames, type MenuSearchTerms } from "./menu-search";
import useDevelopmentEnabled from "../useDevelopmentEnabled";
import type { TrophyAchievement } from "./trophy-development";
import { RiveTrophy } from "./RiveTrophy";
import type { createGoldTrophyRibbons } from "./gold-trophy-ribbons";
export interface MenuEntry {
  id: string;
  presentation?: "mini" | "workspace";
  nameKey: string;
  descriptionKey: string;
  icon: string;
  search?: MenuSearchTerms;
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
function GameTrophies({
  id,
  selectedTier,
  onSelect,
  preview,
}: {
  id: string;
  selectedTier?: string;
  onSelect: (tier?: string) => void;
  preview?: TrophyAchievement[];
}) {
  const group = useRef<HTMLDivElement>(null);
  const previous = useRef<{ tier: string; bounds: DOMRect } | null>(null);
  const transition = useRef<Animation | null>(null);
  const [interaction, setInteraction] = useState(0);
  const restoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function cancelRestore() {
    if (restoreTimer.current !== null) clearTimeout(restoreTimer.current);
    restoreTimer.current = null;
  }
  useLayoutEffect(() => {
    cancelRestore();
    const origin = previous.current;
    previous.current = null;
    if (!origin) return;
    const button = group.current?.querySelector<HTMLButtonElement>(
      `[data-tier="${origin.tier}"]`,
    );
    if (!button) return;
    const target = button.getBoundingClientRect();
    if (!target.width || !target.height) return;
    transition.current = button.animate(
      [
        {
          transform: `translate(${origin.bounds.left - target.left}px, ${origin.bounds.top - target.top}px) scale(${origin.bounds.width / target.width}, ${origin.bounds.height / target.height})`,
        },
        { transform: "none" },
      ],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [selectedTier]);
  useLayoutEffect(
    () => () => {
      cancelRestore();
      transition.current?.cancel();
    },
    [],
  );
  function selectTrophy(button: HTMLButtonElement, tier?: string) {
    cancelRestore();
    setInteraction(0);
    previous.current = {
      tier: button.dataset.tier!,
      bounds: button.getBoundingClientRect(),
    };
    transition.current?.cancel();
    onSelect(tier);
  }
  function idleCover() {
    return group.current
      ?.closest("#gamesPanel")
      ?.querySelector(".game-idle-cover");
  }
  function scheduleRestore(delay: number) {
    cancelRestore();
    restoreTimer.current = setTimeout(() => {
      restoreTimer.current = null;
      const button = group.current?.querySelector<HTMLButtonElement>(
        `[data-tier="${selectedTier}"]`,
      );
      if (button) selectTrophy(button);
    }, delay);
  }
  useLayoutEffect(() => {
    const cover = idleCover();
    if (!selectedTier || !cover) return;
    const observer = new MutationObserver(() => {
      if (cover.classList.contains("is-visible")) scheduleRestore(100);
      else cancelRestore();
    });
    observer.observe(cover, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [selectedTier]);
  const trophyOrder = ["bronze", "gold", "silver"];
  const trophies = [
    ...(preview ?? WorkTimeApp.services.gameArchive.achievements(id)),
  ].sort(
    (left, right) =>
      trophyOrder.indexOf(left.tier) - trophyOrder.indexOf(right.tier),
  );
  const goldCelebration =
    !selectedTier &&
    trophies.some(({ tier, unlocked }) => tier === "gold" && unlocked);
  const [goldReady, setGoldReady] = useState(false);
  const miniRibbons = useRef<ReturnType<typeof createGoldTrophyRibbons> | null>(
    null,
  );
  useLayoutEffect(() => {
    setGoldReady(false);
    if (!goldCelebration || !group.current) return;
    let valid = true;
    void import("./gold-trophy-ribbons")
      .then(({ createGoldTrophyRibbons }) => {
        if (!valid || !group.current) return;
        miniRibbons.current = createGoldTrophyRibbons(group.current, {
          compact: true,
        });
        setGoldReady(true);
      })
      .catch((error) => console.warn("Cannot load trophy ribbons", error));
    return () => {
      valid = false;
      miniRibbons.current?.dispose();
      miniRibbons.current = null;
    };
  }, [id, goldCelebration]);
  useLayoutEffect(() => {
    if (goldCelebration && goldReady) miniRibbons.current?.start();
  }, [goldCelebration, goldReady]);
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
      ref={group}
      className="game-menu-trophies"
      data-gold-celebration={goldCelebration && goldReady}
      role="group"
      aria-label={t("games.achievements.label")}
      onPointerEnter={cancelRestore}
      onPointerLeave={(event) => {
        if (!selectedTier || event.pointerType !== "mouse") return;
        // Follow the actual cover appearance, including a delayed sidebar exit.
        // Hosts without an idle cover use its usual 300ms delay plus 100ms.
        if (!idleCover()) scheduleRestore(400);
      }}
    >
      {trophies.map(({ tier, target, requirementKey, unlocked, earnedAt }) => {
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
        const shortKey = requirementKey + ".short";
        const summary = t(shortKey, {
          tile: String(target),
          score: String(target),
        });
        const hint = [name, state, requirement].join(" · ");
        const date = earnedAt ? new Date(earnedAt) : null;
        const earnedDate = date
          ? `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`
          : "";
        const status = t(
          !unlocked
            ? "games.achievements.notEarned"
            : earnedDate
              ? "games.achievements.earnedOn"
              : "games.achievements.earnedUnknown",
          { date: earnedDate },
        );
        return (
          <div
            key={tier}
            className="game-menu-trophy-slot"
            data-trophy-tier={tier}
            data-expanded={selectedTier === tier}
            aria-hidden={!!selectedTier && selectedTier !== tier}
            inert={!!selectedTier && selectedTier !== tier}
          >
            <div
              className="game-menu-trophy-item"
              data-expanded={selectedTier === tier}
            >
              <div className="game-menu-trophy-stage">
                <button
                  type="button"
                  className="game-menu-trophy"
                  data-tier={tier}
                  data-unlocked={unlocked}
                  aria-label={hint}
                  aria-pressed={selectedTier === tier}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (selectedTier === tier) {
                      cancelRestore();
                      setInteraction((value) => value + 1);
                      return;
                    }
                    // Read the current animated position before cancelling, so
                    // quick reversals continue from the visible trophy.
                    selectTrophy(
                      event.currentTarget,
                      selectedTier ? undefined : tier,
                    );
                  }}
                >
                  <RiveTrophy
                    tier={tier}
                    unlocked={unlocked}
                    expanded={selectedTier === tier}
                    interaction={interaction}
                  />
                </button>
              </div>
              {selectedTier === tier && (
                <div className="game-menu-trophy-caption" role="status">
                  <p className="game-menu-trophy-condition">{status}</p>
                  <p className="game-menu-trophy-condition">
                    {summary === shortKey ? requirement : summary}
                  </p>
                </div>
              )}
              {selectedTier === tier && (
                <button
                  type="button"
                  className="game-menu-trophy-minimize"
                  aria-label={t("games.achievements.minimize")}
                  onClick={(event) => {
                    event.stopPropagation();
                    const button =
                      group.current?.querySelector<HTMLButtonElement>(
                        `[data-tier="${tier}"]`,
                      );
                    if (button) selectTrophy(button);
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14" />
                  </svg>
                </button>
              )}
            </div>
          </div>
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
  const development = useDevelopmentEnabled();
  const [developmentAwards, setDevelopmentAwards] = useState<
    Record<string, TrophyAchievement[]>
  >({});
  const { t } = WorkTimeApp.i18n;
  const [query, setQuery] = useState("");
  const [trophy, setTrophy] = useState<{ id: string; tier: string } | null>(
    null,
  );
  const matches = searchGames(entries, query, t);
  const active = matches.find((entry) => entry.id === selected) ?? matches[0];
  const introKey = `games.menu.intro.${active?.id}`;
  const intro = active
    ? t(introKey) === introKey
      ? t(active.descriptionKey)
      : t(introKey)
    : "";
  const selectedTier = trophy?.id === active?.id ? trophy?.tier : undefined;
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
  useLayoutEffect(() => {
    if (!development) {
      setDevelopmentAwards({});
      return;
    }
    const id = active?.id;
    const host = detail.current;
    if (
      !id ||
      !host ||
      !WorkTimeApp.services.gameArchive.achievements(id).length
    )
      return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void import("./trophy-development").then(
      ({ bindDevelopmentTrophies, cycleDevelopmentTrophies }) => {
        if (cancelled) return;
        dispose = bindDevelopmentTrophies(document, host, () => {
          setDevelopmentAwards((current) => ({
            ...current,
            [id]: cycleDevelopmentTrophies(
              current[id] ?? WorkTimeApp.services.gameArchive.achievements(id),
            ),
          }));
        });
      },
    );
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [development, active?.id]);
  function selectEntry(id: string) {
    setTrophy(null);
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
                    {loadingId === entry.id ? (
                      <span className="game-menu-artwork" aria-hidden="true">
                        <SpinnerIcon className="ui-icon tabler-spinner" />
                      </span>
                    ) : (
                      <Artwork icon={entry.icon} />
                    )}
                    <span className="game-menu-name">{t(entry.nameKey)}</span>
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
              data-trophy-view={!!selectedTier}
              onClick={() => {
                if (selectedTier)
                  detail.current
                    ?.querySelector<HTMLButtonElement>(
                      '.game-menu-trophy[aria-pressed="true"]',
                    )
                    ?.click();
              }}
              aria-label={t(active.nameKey)}
            >
              <div
                className="game-menu-intro"
                aria-hidden={!!selectedTier}
                inert={!!selectedTier}
              >
                <header className="game-menu-detail-header">
                  <Artwork icon={active.icon} />
                  <h3>{t(active.nameKey)}</h3>
                </header>
                <p
                  ref={description}
                  className="game-menu-description"
                  title={intro}
                  tabIndex={-1}
                >
                  {intro}
                </p>
                <div className="game-menu-actions">
                  <Button
                    aria-label={t("games.play") + " · " + t(active.nameKey)}
                    onClick={() => launchEntry(active.id)}
                    className="hw-button ui-button primary game-menu-play"
                  >
                    {t("games.play")}
                  </Button>
                </div>
                <hr className="game-menu-detail-divider" />
              </div>
              <GameTrophies
                key={active.id}
                id={active.id}
                selectedTier={selectedTier}
                preview={development ? developmentAwards[active.id] : undefined}
                onSelect={(tier) =>
                  setTrophy(tier ? { id: active.id, tier } : null)
                }
              />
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
  let selected = options.selectedId ?? "";
  let loadingId = options.loadingId ?? null;
  function render() {
    const entries = WorkTimeApp.games.list();
    if (!entries.some((entry) => entry.id === selected))
      selected = entries[0]?.id ?? "";
    view.render(
      <GameMenu
        {...{ options, entries, selected, loadingId }}
        choose={select}
      />,
    );
  }
  function select(id: string) {
    if (selected === id) return;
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
type TableSwitch = { table: boolean; toggle: () => void };
function SessionToolbar({
  title,
  exit,
  mode,
}: {
  title?: string;
  exit: () => void;
  mode?: TableSwitch;
}) {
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
      {mode && (
        <Button
          data-game-table={mode.table ? "local" : "online"}
          onClick={mode.toggle}
        >
          {t(mode.table ? "games.table.local" : "games.gomoku.online")}
        </Button>
      )}
    </>
  );
}
export function mountGameToolbar(host: HTMLElement, exit: () => void) {
  const view = mountView(host);
  function show(title?: string, mode?: TableSwitch) {
    view.render(<SessionToolbar title={title} exit={exit} mode={mode} />);
  }
  show();
  return { show, dispose: view.dispose };
}
