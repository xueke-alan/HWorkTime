import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLanguage } from "../../ApplicationTheme";
import Select, { type SelectHandle } from "../../components/Select";
import { mountView } from "../../mount-view";
import { SidebarHeader } from "../../workspace/SidebarLayout";
import {
  isStudyDestination,
  StudyMap,
  studyRequirements,
  StudyWorldMap,
  type StudyRegion,
} from "./study-map";
import { Breeding } from "./breeding";
import { StudyBatchConfirmation } from "./study-booking";
import {
  animalLabel,
  Button,
  CatalogCover,
  CoinIcon,
  SexBadge,
  StudyTraitButton,
  t,
  TraitList,
  UpgradePrice,
  useRanchClock,
  type RanchDispatch,
} from "./ranch-controls";
import {
  catalog,
  colorLabel,
  petLabel,
  type PetKind,
} from "../../workspace/top-pets/pet-catalog";
import type { TopPet } from "../../workspace/top-pets/pet-store";
import { appearanceGrade } from "../../workspace/top-pets/ranch-appearance";
import { breedingBusy } from "../../workspace/top-pets/ranch-breeding";
import {
  freeRangeGrowthRate,
  growthStageBySize,
  nextGrowthStage,
  offlineGrowthLimitHours,
  offlineGrowthRate,
  pennedGrowthRate,
} from "../../workspace/top-pets/ranch-growth";
import {
  affordableOffer,
  coinDropChances,
  collectedSpeciesCount,
  diamondCoinValue,
  diamondDropChance,
  dropInterval,
  maxExtraShopSlots,
  maxRanchSlots,
  maxUncollectedCoins,
  maxUncollectedCoinsPerAnimal,
  offlineCoinRate,
  outsideCount,
  preservesPurchase,
  ranchCoinProduction,
  ranchSalePrice,
  ranchShopPrice,
  ranchShopTier,
  ranchShopTiers,
  ranchSpecies,
  shopOfferCount,
  shopRefreshInterval,
  shopRefreshPrice,
  shopRound,
  shopOddsWithCrowns,
  shopSlotPrice,
  slotPrices,
  type RanchAction,
  type RanchAnimal,
  type RanchResult,
  type RanchSave,
} from "../../workspace/top-pets/ranch-rules";
import {
  crownDropChance,
  crownDropInterval,
  meetsMinimumStudyAge,
  offlineCrownRate,
  studyCount,
  studyDestinations,
  type StudyBooking,
  type StudyDestination,
} from "../../workspace/top-pets/ranch-study";
import {
  retryRanch,
  runRanch,
  useRanch,
} from "../../workspace/top-pets/ranch-store";

type Page = "pasture" | "catalog" | "breeding" | "study" | "shop";
type RosterFilter = "all" | "roaming" | "creative" | "gold" | PetKind;

const pages: Page[] = ["pasture", "catalog", "breeding", "study", "shop"];
const gradeOrder = { standard: 0, creative: 1, gold: 2 };

function gradeLabel(grade: ReturnType<typeof appearanceGrade>) {
  if (grade === "gold") return [t("goldAppearance")];
  return grade === "creative" ? [t("creativeAppearance")] : [];
}
function Wallet({ balance }: { balance: number }) {
  return (
    <output
      className="zoo-ranch-balance"
      aria-label={t("balance", { count: balance })}
      data-width-sample={WorkTimeApp.i18n.number(9999)}
    >
      <CoinIcon />
      <span className="zoo-ranch-balance-value">
        {WorkTimeApp.i18n.number(balance)}
      </span>
    </output>
  );
}

function hasCollectedAppearance(save: RanchSave, type: PetKind, color: string) {
  return save.collectedCoats[type]?.includes(color) ?? false;
}

function CatalogProgress({
  label,
  value,
  total,
}: {
  label: string;
  value: number;
  total: number;
}) {
  const { number } = WorkTimeApp.i18n;
  const count = `${number(value)}/${number(total)}`;
  return (
    <div className="zoo-ranch-catalog-progress-card">
      <div className="zoo-ranch-catalog-progress-label" aria-hidden="true">
        <span>{label}</span>
        <span>{count}</span>
      </div>
      <progress
        aria-label={label}
        aria-valuetext={count}
        value={value}
        max={total}
      />
    </div>
  );
}

function Collection({ save, language }: { save: RanchSave; language: string }) {
  const [detail, setDetail] = useState<{
    type: TopPet["type"];
    source: HTMLButtonElement;
    open: boolean;
  }>();
  const hero = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const flight = useRef<
    { element: HTMLDivElement; animation: Animation } | undefined
  >(undefined);
  const expanded = detail?.open ?? false;
  const owned = new Map<PetKind, { type: PetKind; color: string }>();
  function considerCover(type: PetKind, color: string) {
    const current = owned.get(type);
    if (
      !current ||
      gradeOrder[appearanceGrade(type, color)] >
        gradeOrder[appearanceGrade(type, current.color)]
    ) {
      owned.set(type, { type, color });
    }
  }

  // Keep the first currently raised animal when grades tie.
  for (const { type, color } of save.animals) considerCover(type, color);
  let totalCoats = 0;
  let collectedCoats = 0;
  for (const { type } of ranchSpecies) {
    const colors = catalog[type].colors;
    totalCoats += colors.length;
    for (const coat of colors) {
      if (!hasCollectedAppearance(save, type, coat)) continue;
      collectedCoats++;
      considerCover(type, coat);
    }
  }
  const animal = detail && owned.get(detail.type);
  const coats = animal
    ? catalog[animal.type].colors
        .map((color) => ({ color, grade: appearanceGrade(animal.type, color) }))
        .sort((left, right) => gradeOrder[left.grade] - gradeOrder[right.grade])
    : [];

  useLayoutEffect(() => {
    const element = hero.current;
    const previous = flight.current;
    const current =
      previous && previous.element === element
        ? element.getBoundingClientRect()
        : undefined;
    previous?.animation.cancel();
    flight.current = undefined;
    if (!detail || !element) return;

    const destination = element.getBoundingClientRect();
    const source = detail.source.getBoundingClientRect();
    const finish = () => {
      if (detail.open) return;
      detail.source.focus({ preventScroll: true });
      setDetail(undefined);
    };
    if (detail.open) closeButton.current?.focus({ preventScroll: true });
    if (!element.animate || !source.width || !destination.width) {
      finish();
      return;
    }

    const transform = (box: DOMRect) =>
      `translate(${box.left - destination.left}px, ${box.top - destination.top}px) scale(${box.width / destination.width})`;
    const style = window.getComputedStyle(element);
    const animation = element.animate(
      [
        {
          transform: transform(current ?? (detail.open ? source : destination)),
        },
        { transform: transform(detail.open ? destination : source) },
      ],
      {
        duration:
          parseFloat(style.getPropertyValue("--ranch-catalog-duration")) || 240,
        easing: style.getPropertyValue("--motion-ease").trim() || "ease-out",
        fill: "both",
      },
    );
    flight.current = { element, animation };
    animation.onfinish = finish;
  }, [detail]);

  useLayoutEffect(() => () => flight.current?.animation.cancel(), []);

  function close() {
    if (detail?.open) setDetail({ ...detail, open: false });
  }

  return (
    <div
      className={`zoo-ranch-collection${expanded ? " is-expanded" : ""}`}
      data-sidebar-motion-group=""
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !expanded) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <div className="zoo-ranch-catalog-progress">
        <CatalogProgress
          label={t("catalogSpeciesProgress")}
          value={owned.size}
          total={ranchSpecies.length}
        />
        <CatalogProgress
          label={t("catalogTotalProgress")}
          value={collectedCoats}
          total={totalCoats}
        />
      </div>
      <div
        className="zoo-ranch-catalog-index zoo-ranch-scroll"
        inert={expanded}
      >
        <ul className="zoo-ranch-catalog-grid">
          {ranchSpecies.map(({ type, color }) => {
            const pet = owned.get(type);
            const name = pet ? petLabel(type, language) : "**";
            const coat = pet?.color ?? color;
            const grade = appearanceGrade(type, coat);
            const sprite = <CatalogCover type={type} color={coat} />;
            return (
              <li key={type}>
                {pet ? (
                  <button
                    type="button"
                    className={`zoo-ranch-catalog-tile is-owned${detail?.type === type ? " is-moving" : ""}`}
                    data-appearance-grade={grade}
                    aria-label={[
                      name,
                      ...gradeLabel(grade),
                      t("viewAppearances"),
                    ].join(" · ")}
                    aria-controls="zoo-ranch-catalog-appearances"
                    aria-expanded={expanded && detail?.type === type}
                    onClick={(event) =>
                      setDetail({
                        type,
                        source: event.currentTarget,
                        open: true,
                      })
                    }
                  >
                    {sprite}
                  </button>
                ) : (
                  <div
                    className="zoo-ranch-catalog-tile"
                    data-appearance-grade={grade}
                    role="img"
                    aria-label={t("locked")}
                  >
                    {sprite}
                  </div>
                )}
                <span className="zoo-ranch-catalog-label" aria-hidden="true">
                  {name}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <section
        id="zoo-ranch-catalog-appearances"
        className="zoo-ranch-catalog-appearances"
        aria-label={t("viewAppearances")}
        inert={!expanded}
      >
        {animal && (
          <>
            <div
              ref={hero}
              className="zoo-ranch-catalog-tile is-owned zoo-ranch-catalog-hero"
              data-appearance-grade={appearanceGrade(animal.type, animal.color)}
              aria-hidden="true"
            >
              <CatalogCover type={animal.type} color={animal.color} />
            </div>
            <div className="zoo-ranch-catalog-heading">
              <button
                type="button"
                ref={closeButton}
                className="zoo-ranch-button zoo-ranch-icon"
                aria-label={t("closeAppearances")}
                onClick={close}
              >
                <span
                  className="zoo-ranch-glyph"
                  data-glyph="back"
                  aria-hidden="true"
                />
              </button>
              <h3>{petLabel(animal.type, language)}</h3>
            </div>
            <div className="zoo-ranch-catalog-coats zoo-ranch-scroll">
              <ul className="zoo-ranch-catalog-grid">
                {coats.map(({ color, grade }) => {
                  const unlocked = hasCollectedAppearance(
                    save,
                    animal.type,
                    color,
                  );
                  const name = colorLabel(color, language);
                  const label = [
                    name,
                    ...gradeLabel(grade),
                    t(unlocked ? "appearanceCollected" : "locked"),
                  ].join(" · ");
                  return (
                    <li key={color}>
                      <div
                        className={`zoo-ranch-catalog-tile${unlocked ? " is-owned" : ""}`}
                        data-appearance-grade={grade}
                        role="img"
                        aria-label={label}
                      >
                        <CatalogCover type={animal.type} color={color} />
                      </div>
                      <span
                        className="zoo-ranch-catalog-label"
                        aria-hidden="true"
                      >
                        {name}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function GrowthCountdown({
  remainingMs,
  outside,
}: {
  remainingMs: number;
  outside: boolean;
}) {
  const minutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const { number } = WorkTimeApp.i18n;
  const duration = [
    hours > 0 && `${number(hours)}h`,
    remainder > 0 && `${number(remainder)}m`,
  ].filter(Boolean);
  return (
    <small className="zoo-ranch-growth-time">
      <time
        dateTime={`PT${minutes}M`}
        aria-label={t("growthRemaining", { duration: duration.join(" ") })}
      >
        {duration.join("")}
      </time>
      {outside &&
        `（${t("growthRate", { rate: number(freeRangeGrowthRate) })}）`}
    </small>
  );
}

function AnimalGrowth({ pet }: { pet: RanchAnimal }) {
  const next = pet.size === "large" ? undefined : nextGrowthStage(pet);
  return (
    <span className="zoo-ranch-roster-growth">
      {t(growthStageBySize[pet.size])}
      {next && (
        <>
          <span
            className="zoo-ranch-growth-next"
            data-stage={next.size}
          >{` - ${t(growthStageBySize[next.size])}`}</span>
          <GrowthCountdown
            remainingMs={next.remainingMs}
            outside={pet.outside}
          />
        </>
      )}
    </span>
  );
}

function StudyCountdown({
  returnAt,
  showTime = true,
}: {
  returnAt: number;
  showTime?: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  const remaining = Math.max(0, Math.ceil((returnAt - now) / 1000));
  const expired = remaining === 0;
  useEffect(() => {
    if (expired) {
      void retryRanch();
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [expired]);
  if (!showTime) return null;
  const countdown = [
    Math.floor(remaining / 3600),
    Math.floor((remaining % 3600) / 60),
    remaining % 60,
  ]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return (
    <time
      role="timer"
      aria-label={t("study.remaining")}
      dateTime={`PT${remaining}S`}
    >
      {countdown}
    </time>
  );
}

function StudyPage({
  save,
  language,
  action,
  now,
}: {
  save: RanchSave;
  language: string;
  action: RanchDispatch;
  now: number;
}) {
  const [region, setRegion] = useState<StudyRegion>();
  const [bookingOpen, setBookingOpen] = useState(false);
  const arrange = useRef<HTMLButtonElement>(null);
  const regionButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const dialogId = useId();
  const destination = region && isStudyDestination(region) ? region : undefined;
  const travelers = region
    ? save.animals.flatMap((pet) =>
        pet.studyTrip?.destination === region
          ? [{ pet, returnAt: pet.studyTrip.returnAt }]
          : [],
      )
    : [];
  const eligible = destination
    ? save.animals.flatMap((pet) => {
        if (
          pet.studyTrip ||
          !meetsMinimumStudyAge(pet) ||
          breedingBusy(save, pet.id, now)
        )
          return [];
        const { term, needsAdult, noTrainableTraits } = studyRequirements(
          pet,
          destination,
        );
        return term && !needsAdult && !noTrainableTraits
          ? [{ pet, price: term.price }]
          : [];
      })
    : [];
  const candidates = eligible.filter(({ price }) => price <= save.balance);
  useLayoutEffect(() => {
    if (bookingOpen || !restoreFocus.current) return;
    const target = arrange.current?.disabled
      ? regionButton.current
      : arrange.current;
    target?.focus({ preventScroll: true });
    restoreFocus.current = false;
  }, [bookingOpen]);

  return (
    <>
      <div
        className="zoo-ranch-study-content zoo-ranch-study-page zoo-ranch-scroll"
        data-sidebar-motion-group=""
        inert={bookingOpen}
      >
        <StudyWorldMap
          destination={region}
          onSelect={(next, button) => {
            regionButton.current = button;
            setRegion(next);
          }}
        />
        {region ? (
          <>
            <div className="zoo-ranch-study-overview" aria-live="polite">
              <h3>{t(`study.${region}`)}</h3>
              <p>
                {t(destination ? `study.about.${destination}` : "study.closed")}
              </p>
            </div>
            <section
              className="zoo-ranch-study-travelers"
              aria-label={t("study.travelers")}
            >
              <h4>{t("study.travelers")}</h4>
              {travelers.length ? (
                <ul className="zoo-ranch-list">
                  {travelers.map(({ pet: traveler, returnAt }) => (
                    <li key={traveler.id} className="zoo-ranch-roster-animal">
                      <span
                        className="zoo-ranch-roster-avatar"
                        data-size={traveler.size}
                      >
                        <CatalogCover
                          type={traveler.type}
                          color={traveler.color}
                        />
                      </span>
                      <span className="zoo-ranch-roster-identity">
                        <strong>{petLabel(traveler.type, language)}</strong>
                        <small>{colorLabel(traveler.color, language)}</small>
                      </span>
                      <StudyCountdown returnAt={returnAt} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{t("study.noTravelers")}</p>
              )}
            </section>
          </>
        ) : (
          <p>{t("study.selectRegion")}</p>
        )}
        <div className="zoo-ranch-study-booking">
          {destination && !candidates.length && (
            <p role="status">
              {t(eligible.length ? "insufficient" : "study.noEligibleAnimals")}
            </p>
          )}
          <Button
            ref={arrange}
            aria-haspopup="dialog"
            aria-controls={bookingOpen ? dialogId : undefined}
            disabled={!candidates.length}
            onClick={() => {
              restoreFocus.current = true;
              setBookingOpen(true);
            }}
          >
            {t("study.open")}
          </Button>
        </div>
      </div>
      {destination && bookingOpen && (
        <StudyBatchConfirmation
          {...{ destination, dialogId, eligible, save, language, action }}
          onClose={() => setBookingOpen(false)}
        />
      )}
    </>
  );
}

function RosterHistory({ pet }: { pet: RanchAnimal }) {
  const headingId = useId();
  return (
    <section className="zoo-ranch-roster-history" aria-labelledby={headingId}>
      <h4 id={headingId}>{t("history.heading")}</h4>
      <ol>
        <li>{t(`history.origin.${pet.origin}`)}</li>
        {pet.history.map((event) => {
          if (!("destination" in event))
            return <li key={event.kind}>{t(`history.${event.kind}`)}</li>;

          const completed = studyCount(pet, event.destination) >= event.term;
          const label = completed ? "completed" : "departed";
          return (
            <li key={`${event.kind}:${event.destination}:${event.term}`}>
              {t(`history.${event.kind === "study" ? label : event.kind}`, {
                destination: t(`study.${event.destination}`),
                count: WorkTimeApp.i18n.number(event.term),
              })}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function RosterDetails({
  pet,
  language,
  canSend,
  busy,
  coinsProduced,
  balance,
  samples,
  salePrice,
  canAffordReplacement,
  onClose,
  onChangeMode,
  onStudy,
  onSell,
}: {
  pet: RanchAnimal;
  language: string;
  canSend: boolean;
  busy: boolean;
  coinsProduced: number;
  balance: number;
  samples: number;
  salePrice: number | undefined;
  canAffordReplacement: boolean;
  onClose(): void;
  onChangeMode(): void;
  onStudy(booking: StudyBooking): Promise<RanchResult | "failed">;
  onSell(price: number): Promise<RanchResult | "failed">;
}) {
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const studyButton = useRef<HTMLButtonElement>(null);
  const tripStatus = useRef<HTMLSpanElement>(null);
  const saleButton = useRef<HTMLButtonElement>(null);
  const confirmSale = useRef<HTMLButtonElement>(null);
  const [sale, setSale] = useState<{ price: number; stage: string }>();
  const [selling, setSelling] = useState(false);
  const [studyView, setStudyView] = useState<"map" | StudyDestination>();
  const visitedMap = useRef(false);
  const trip = pet.studyTrip;
  const canOpenStudy = !trip && !busy && meetsMinimumStudyAge(pet);
  const showMap = !!studyView && canOpenStudy;
  const studyDestination = studyView === "map" ? undefined : studyView;
  const grade = appearanceGrade(pet.type, pet.color);
  const canChangeMode = pet.outside || canSend;
  const crownChance = crownDropChance(pet);
  const studyTrait =
    crownChance === undefined
      ? undefined
      : {
          label: t(`study.title${studyCount(pet, "europe")}`),
          effect: t("study.badgeChance", {
            chance: new Intl.NumberFormat(language, {
              style: "percent",
            }).format(crownChance),
          }),
        };
  const canSell =
    salePrice !== undefined && !trip && !busy && canAffordReplacement;
  const name = animalLabel(pet, language);

  useLayoutEffect(() => {
    if (!sale) return;
    if (salePrice === undefined) {
      setSale(undefined);
      closeButton.current?.focus({ preventScroll: true });
      return;
    }
    confirmSale.current?.focus({ preventScroll: true });
  }, [sale, salePrice]);

  function cancelSale() {
    setSale(undefined);
    (saleButton.current && !saleButton.current.disabled
      ? saleButton.current
      : closeButton.current
    )?.focus({ preventScroll: true });
  }

  async function sell() {
    if (!sale || selling || !canSell) return;
    setSelling(true);
    const result = await onSell(sale.price);
    if (result === "ok") return;
    setSelling(false);
    if (
      result === "priceChanged" ||
      result === "unavailable" ||
      result === "goldSaleBlocked"
    )
      cancelSale();
  }

  useLayoutEffect(() => {
    if (showMap) {
      visitedMap.current = true;
      return;
    }
    const target = visitedMap.current
      ? (studyButton.current ?? tripStatus.current ?? closeButton.current)
      : closeButton.current;
    target?.focus({ preventScroll: true });
    visitedMap.current = false;
  }, [showMap]);

  useEffect(() => {
    if (!canOpenStudy) setStudyView(undefined);
  }, [canOpenStudy]);

  function back() {
    if (selling) return;
    if (sale) cancelSale();
    else if (showMap) setStudyView(undefined);
    else onClose();
  }

  return (
    <section
      className="zoo-ranch-roster-detail"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        back();
      }}
    >
      <header
        className="zoo-ranch-roster-detail-header"
        inert={showMap && !!studyDestination}
      >
        <h3 id={titleId}>
          {showMap ? t("study.map") : petLabel(pet.type, language)}
        </h3>
        <Button
          ref={closeButton}
          className="zoo-ranch-icon"
          aria-label={t(showMap ? "study.back" : "close")}
          onClick={back}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="m2 2 8 8m0-8-8 8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>
        </Button>
      </header>
      {showMap ? (
        <StudyMap
          pet={pet}
          balance={balance}
          samples={samples}
          language={language}
          destination={studyDestination}
          onDestinationChange={(destination) =>
            setStudyView(destination ?? "map")
          }
          onBook={onStudy}
        />
      ) : (
        <div className="zoo-ranch-roster-detail-content zoo-ranch-scroll">
          <div className="zoo-ranch-roster-profile">
            <SexBadge sex={pet.sex} />
            <span
              className="zoo-ranch-catalog-tile is-owned"
              data-appearance-grade={grade}
            >
              <CatalogCover type={pet.type} color={pet.color} />
            </span>
            <div className="zoo-ranch-roster-profile-meta">
              <div>
                <strong>{colorLabel(pet.color, language)}</strong>
                <span className="zoo-ranch-roster-profile-grade">
                  {" · "}
                  {t(`shopGrade.${grade}`)}
                </span>
              </div>
              <AnimalGrowth pet={pet} />
              <TraitList
                traits={
                  growthStageBySize[pet.size] === "juvenile" ? [] : pet.traits
                }
                studyTrait={studyTrait}
              />
            </div>
          </div>
          <div className="zoo-ranch-roster-detail-stats">
            <div className="zoo-ranch-roster-detail-housing">
              {trip ? (
                <>
                  <span tabIndex={-1} ref={tripStatus}>
                    {t("study.away", {
                      destination: t(`study.${trip.destination}`),
                    })}
                  </span>
                  <StudyCountdown returnAt={trip.returnAt} />
                </>
              ) : (
                <>
                  <span>
                    {t("currentRaisingMode", {
                      mode: t(pet.outside ? "roaming" : "penned"),
                    })}
                  </span>
                  {busy && (
                    <span ref={tripStatus} tabIndex={-1}>
                      {t("breedingBusy")}
                    </span>
                  )}
                </>
              )}
            </div>
            <span className="zoo-ranch-roster-coin-production">
              <CoinIcon />
              <span>
                {t("coinsProduced", {
                  count: WorkTimeApp.i18n.number(coinsProduced),
                })}
              </span>
            </span>
          </div>
          <div className="zoo-ranch-roster-detail-actions">
            {canOpenStudy && (
              <Button
                ref={studyButton}
                onClick={() => {
                  setSale(undefined);
                  setStudyView("map");
                }}
              >
                {t("study.open")}
              </Button>
            )}
            {salePrice !== undefined && (
              <Button
                ref={saleButton}
                className="zoo-ranch-roster-sale"
                aria-label={t("sellQuote", { animal: name, price: salePrice })}
                disabled={!canSell || selling}
                onClick={() =>
                  setSale({
                    price: salePrice,
                    stage: t(growthStageBySize[pet.size]),
                  })
                }
              >
                <span>{t("sell")}</span>
                <UpgradePrice price={salePrice} />
              </Button>
            )}
            {!trip && canChangeMode && (
              <Button
                onClick={() => {
                  onChangeMode();
                  onClose();
                }}
              >
                {t(pet.outside ? "recall" : "send")}
              </Button>
            )}
          </div>
          {!trip && !canChangeMode && <p>{t("full")}</p>}
          {salePrice === undefined ? (
            <p>{t("goldSaleBlocked")}</p>
          ) : (
            !canAffordReplacement && <p>{t("keepAnimal")}</p>
          )}
          {sale && salePrice !== undefined && (
            <div
              className="zoo-ranch-sale-confirm"
              role="group"
              aria-label={t("confirmSale")}
            >
              <p>
                {t("saleConfirmDescription", {
                  animal: name,
                  stage: sale.stage,
                  price: sale.price,
                })}
              </p>
              <Button
                ref={confirmSale}
                disabled={!canSell || selling}
                onClick={() => void sell()}
              >
                {t("confirmSale")}
              </Button>
              <Button disabled={selling} onClick={cancelSale}>
                {t("cancelSale")}
              </Button>
            </div>
          )}
          <RosterHistory pet={pet} />
        </div>
      )}
    </section>
  );
}

function GrowthRules() {
  const { number } = WorkTimeApp.i18n;
  const rates = [
    { label: "growthPageVisible", rate: 1 },
    { label: "growthOffline", rate: offlineGrowthRate },
  ];
  return (
    <>
      <table className="zoo-ranch-growth-rates">
        <thead>
          <tr>
            <td />
            <th scope="col">{t("penned")}</th>
            <th scope="col">{t("roaming")}</th>
          </tr>
        </thead>
        <tbody>
          {rates.map(({ label, rate }) => (
            <tr key={label}>
              <th scope="row">{t(label)}</th>
              <td>
                {t("growthRate", { rate: number(rate * pennedGrowthRate) })}
              </td>
              <td>
                {t("growthRate", { rate: number(rate * freeRangeGrowthRate) })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {t("growthOfflineLimit", { hours: number(offlineGrowthLimitHours) })}
      </p>
    </>
  );
}

function CoinRules({ language }: { language: string }) {
  const { number } = WorkTimeApp.i18n;
  const percent = new Intl.NumberFormat(language, { style: "percent" });
  const minutes = new Intl.NumberFormat(language, {
    style: "unit",
    unit: "minute",
    unitDisplay: "long",
  });
  const [first, second] = studyDestinations.europe;
  return (
    <>
      <p>
        {t("coinRulesDrops", {
          seconds: number(dropInterval / 1000),
          minutes: number(dropInterval / offlineCoinRate / 60_000),
          rate: percent.format(offlineCoinRate),
          juvenile: percent.format(coinDropChances.juvenile),
          subadult: percent.format(coinDropChances.subadult),
          adult: percent.format(coinDropChances.adult),
        })}
      </p>
      <p>
        {t("coinRulesDiamond", {
          rare: percent.format(diamondDropChance("creative")),
          top: percent.format(diamondDropChance("gold")),
          value: number(diamondCoinValue),
        })}
      </p>
      <p>
        {t("coinRulesLimits", {
          perAnimal: number(maxUncollectedCoinsPerAnimal),
          total: number(maxUncollectedCoins),
        })}
      </p>
      <p>{t("coinRulesPickup")}</p>
      <p>
        {t("study.amethystRules", {
          online: minutes.format(crownDropInterval / 60_000),
          offline: minutes.format(
            crownDropInterval / offlineCrownRate / 60_000,
          ),
          firstChance: percent.format(first.crownChance),
          secondChance: percent.format(second.crownChance),
          firstLimit: number(first.crownLimit),
          secondLimit: number(second.crownLimit),
        })}
      </p>
    </>
  );
}

const rosterRuleTopics = ["growthRules", "coinRules"] as const;

function AnimalRoster({
  save,
  selectedId,
  language,
  disabled,
  now,
  select,
  action,
}: {
  save: RanchSave;
  selectedId?: string;
  language: string;
  disabled: boolean;
  now: number;
  select(id: string): void;
  action(command: RanchAction): Promise<RanchResult | "failed">;
}) {
  const [filter, setFilter] = useState<RosterFilter>("all");
  const [ruleTopic, setRuleTopic] = useState<
    (typeof rosterRuleTopics)[number] | null
  >(null);
  const [detailId, setDetailId] = useState<string>();
  const filterControl = useRef<SelectHandle>(null);
  const rosterList = useRef<HTMLUListElement>(null);
  const restoreAfterDetails = useRef<{
    trigger: HTMLButtonElement;
    scrollTop: number;
    focusFilter?: boolean;
  } | null>(null);
  const rulesId = useId();
  const ruleContentId = `${rulesId}-content`;
  const showRules = ruleTopic !== null;
  const used = outsideCount(save);
  const ownedSpecies = [...new Set(save.animals.map(({ type }) => type))]
    .map((value) => ({ value, label: petLabel(value, language) }))
    .sort((a, b) => a.label.localeCompare(b.label, language));
  const shortcuts: {
    value: RosterFilter;
    label: string;
    divider?: boolean;
  }[] = [
    { value: "all", label: t("allAnimals") },
    { value: "roaming", label: t("roaming") },
    { value: "creative", label: t("filterRare"), divider: true },
    { value: "gold", label: t("filterTopGrade") },
  ];
  const options: typeof shortcuts = [...shortcuts, ...ownedSpecies];
  const activeFilter = options.some(({ value }) => value === filter)
    ? filter
    : "all";
  const visibleAnimals = save.animals.filter((pet) => {
    switch (activeFilter) {
      case "all":
        return true;
      case "roaming":
        return pet.outside;
      case "creative":
      case "gold":
        return appearanceGrade(pet.type, pet.color) === activeFilter;
      default:
        return pet.type === activeFilter;
    }
  });
  const target = save.animals.find(({ id }) => id === detailId);
  const salePrice = target && ranchSalePrice(target);
  const detailOpen = !disabled && !!target;
  const canSend = used < save.slots;

  useLayoutEffect(() => {
    const savedView = restoreAfterDetails.current;
    if (detailOpen || !savedView) return;
    restoreAfterDetails.current = null;
    if (rosterList.current) rosterList.current.scrollTop = savedView.scrollTop;
    if (!savedView.focusFilter && savedView.trigger.isConnected)
      savedView.trigger.focus({ preventScroll: true });
    else filterControl.current?.focus();
  }, [detailOpen]);

  return (
    <>
      <div
        className="zoo-ranch-roster-actions"
        hidden={detailOpen}
        data-sidebar-motion-group=""
      >
        <div className="zoo-ranch-roster-stats">
          <span>
            {t("ranchSize", {
              count: WorkTimeApp.i18n.number(save.animals.length),
            })}
          </span>
          <span aria-hidden="true">|</span>
          <span>{t("freeRangeCount", { count: used, slots: save.slots })}</span>
        </div>
        <div className="zoo-ranch-roster-filters">
          {!showRules && (
            <Select
              ref={filterControl}
              className="zoo-ranch-roster-filter"
              popupMinWidth={184}
              aria-label={t("rosterFilter")}
              disabled={disabled}
              options={options}
              value={activeFilter}
              onChange={(value) => setFilter(value ?? "all")}
              renderOption={({ label, divider }) => (
                <span
                  className="zoo-ranch-filter-option"
                  data-divider={divider || undefined}
                >
                  {label}
                </span>
              )}
              renderOptions={(rows) => (
                <>
                  <div role="group" aria-label={t("rosterFilter")}>
                    {rows.slice(0, shortcuts.length)}
                  </div>
                  <div
                    role="group"
                    className="zoo-ranch-filter-species"
                    aria-label={t("animals")}
                    data-select-scroll=""
                  >
                    {rows.slice(shortcuts.length)}
                  </div>
                </>
              )}
            />
          )}
          {!showRules && (
            <Button
              className="zoo-ranch-icon"
              aria-label={t("showTopPets")}
              aria-pressed={save.enabled}
              data-hint-text={t("showTopPets")}
              onClick={() =>
                void action({
                  kind: "preferences",
                  changes: { enabled: !save.enabled },
                })
              }
            >
              <svg width="16" height="16" aria-hidden="true">
                <use href={save.enabled ? "#icon-show" : "#icon-hide"} />
              </svg>
            </Button>
          )}
          <Button
            className="zoo-ranch-icon zoo-ranch-roster-rules-toggle"
            aria-label={t(showRules ? "closeRanchRules" : "ranchRules")}
            aria-expanded={showRules}
            aria-controls={rulesId}
            onClick={() => setRuleTopic(showRules ? null : "growthRules")}
          >
            {showRules ? "×" : "?"}
          </Button>
        </div>
      </div>
      <section
        id={rulesId}
        className="zoo-ranch-roster-rules"
        aria-label={t("ranchRules")}
        hidden={!showRules}
      >
        {ruleTopic && (
          <>
            <div className="zoo-ranch-rule-topics" role="group">
              {rosterRuleTopics.map((topic) => (
                <Button
                  key={topic}
                  aria-controls={ruleContentId}
                  aria-pressed={ruleTopic === topic}
                  onClick={() => setRuleTopic(topic)}
                >
                  {t(topic)}
                </Button>
              ))}
            </div>
            <div
              key={ruleTopic}
              id={ruleContentId}
              className="zoo-ranch-rule-content zoo-ranch-scroll"
              role="region"
              aria-label={t(ruleTopic)}
              tabIndex={0}
            >
              {ruleTopic === "growthRules" ? (
                <GrowthRules />
              ) : (
                <CoinRules language={language} />
              )}
            </div>
          </>
        )}
      </section>
      <ul
        ref={rosterList}
        className="zoo-ranch-list zoo-ranch-roster-list zoo-ranch-scroll"
        data-sidebar-motion-group=""
        hidden={showRules || detailOpen}
      >
        {visibleAnimals.length === 0 && (
          <li className="zoo-ranch-roster-empty">
            <span role="status">{t("noMatchingAnimals")}</span>
          </li>
        )}
        {visibleAnimals.map((pet) => {
          const busy = breedingBusy(save, pet.id, now);
          const position = pet.studyTrip
            ? "studying"
            : pet.outside
              ? "roaming"
              : "penned";
          const name = petLabel(pet.type, language);
          const color = colorLabel(pet.color, language);
          return (
            <li
              key={pet.id}
              className="zoo-ranch-roster-animal"
              data-placement={position}
              data-appearance-grade={appearanceGrade(pet.type, pet.color)}
            >
              <SexBadge sex={pet.sex} />
              <button
                type="button"
                className="zoo-ranch-roster-select"
                aria-pressed={pet.id === selectedId}
                onClick={() => select(pet.id)}
              >
                <span className="zoo-ranch-roster-avatar" data-size={pet.size}>
                  <CatalogCover type={pet.type} color={pet.color} />
                </span>
                <span className="zoo-ranch-roster-identity">
                  <strong>{name}</strong>
                  <small>{color}</small>
                </span>
              </button>
              <span className="zoo-ranch-roster-status">
                <span className="zoo-ranch-roster-position">
                  {t(
                    pet.studyTrip
                      ? "study.status"
                      : busy
                        ? "breedingBusy"
                        : position,
                  )}
                  {pet.studyTrip && !showRules && !detailOpen && (
                    <StudyCountdown
                      returnAt={pet.studyTrip.returnAt}
                      showTime={false}
                    />
                  )}
                </span>
                <AnimalGrowth pet={pet} />
              </span>
              <Button
                className="zoo-ranch-icon"
                aria-label={t("viewAnimalDetails", { name, color })}
                onClick={(event) => {
                  filterControl.current?.close();
                  restoreAfterDetails.current = {
                    trigger: event.currentTarget,
                    scrollTop: rosterList.current?.scrollTop ?? 0,
                  };
                  setDetailId(pet.id);
                }}
              >
                i
              </Button>
            </li>
          );
        })}
      </ul>
      {detailOpen && target && (
        <RosterDetails
          pet={target}
          language={language}
          canSend={canSend}
          busy={breedingBusy(save, target.id, now)}
          coinsProduced={ranchCoinProduction(target, save.coins)}
          balance={save.balance}
          samples={save.coatSamples?.[target.type] ?? 0}
          salePrice={salePrice}
          canAffordReplacement={
            salePrice === undefined ||
            save.animals.length > 1 ||
            !!save.breeding.length ||
            !!affordableOffer(save, save.balance + salePrice)
          }
          onClose={() => setDetailId(undefined)}
          onStudy={(booking) =>
            action({
              kind: "startStudy",
              id: target.id,
              ...booking,
            })
          }
          onSell={(price) =>
            action({ kind: "sellAnimal", id: target.id, price })
          }
          onChangeMode={() => {
            if (
              activeFilter === "roaming" &&
              target.outside &&
              restoreAfterDetails.current
            )
              restoreAfterDetails.current.focusFilter = true;
            action({
              id: target.id,
              kind: target.outside ? "recall" : "send",
            });
          }}
        />
      )}
    </>
  );
}

function ShopRules({
  language,
  crowns,
  speciesCount,
  extraSlots,
}: {
  language: string;
  crowns: number;
  speciesCount: number;
  extraSlots: number;
}) {
  const percent = new Intl.NumberFormat(language, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const number = (value: number) => WorkTimeApp.i18n.number(value);
  const odds = shopOddsWithCrowns(crowns);
  const currentTier = ranchShopTier(speciesCount);
  return (
    <>
      <p>
        {t("shopRulesRestock", {
          count: number(shopOfferCount(speciesCount, extraSlots)),
          minutes: number(shopRefreshInterval / 60_000),
          price: number(shopRefreshPrice),
        })}
      </p>
      <p>{t("study.shopOdds")}</p>
      <dl className="zoo-ranch-shop-odds">
        {(["standard", "creative", "gold"] as const).map((grade) => (
          <div key={grade} data-appearance-grade={grade}>
            <dt className="summary-number-accessible">
              {t(`shopGrade.${grade}`)}
            </dt>
            <dd>{percent.format(odds[grade] / 100)}</dd>
          </div>
        ))}
        <div className="zoo-ranch-shop-amethyst">
          <dt>
            <span className="summary-number-accessible">
              {t("study.amethyst")}
            </span>
            <span className="zoo-ranch-shop-amethyst-icon" aria-hidden="true" />
          </dt>
          <dd>({number(crowns)})</dd>
        </div>
      </dl>
      <p>{t("shopRulesUnlocks", { count: number(speciesCount) })}</p>
      <ul className="zoo-ranch-shop-milestones" role="list">
        {ranchShopTiers.map(({ id, minSpecies, offerCount }) => (
          <li
            key={id}
            aria-current={id === currentTier.id ? "true" : undefined}
          >
            {t(`shopSizeMilestone.${id}`, {
              count: number(minSpecies),
              slots: number(offerCount),
            })}
          </li>
        ))}
      </ul>
      <p>
        {t("shopSlotRules", {
          count: number(maxExtraShopSlots),
          price: number(shopSlotPrice),
        })}
      </p>
    </>
  );
}

const shopTabs = ["animals", "items"] as const;
type ShopTab = (typeof shopTabs)[number];

function Shop(props: {
  save: RanchSave;
  language: string;
  action: RanchDispatch;
}) {
  const [tab, setTab] = useState<ShopTab>("animals");
  const id = useId();

  return (
    <>
      <div
        className="zoo-ranch-shop-tabs"
        role="tablist"
        aria-label={t("shop")}
      >
        {shopTabs.map((key, index) => (
          <Button
            key={key}
            id={`${id}-${key}-tab`}
            role="tab"
            aria-controls={`${id}-${key}-panel`}
            aria-selected={tab === key}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            onKeyDown={(event) => {
              let nextIndex: number;
              switch (event.key) {
                case "ArrowLeft":
                case "ArrowRight":
                  nextIndex = 1 - index;
                  break;
                case "Home":
                  nextIndex = 0;
                  break;
                case "End":
                  nextIndex = shopTabs.length - 1;
                  break;
                default:
                  return;
              }
              event.preventDefault();
              const nextTab = shopTabs[nextIndex];
              setTab(nextTab);
              event.currentTarget.ownerDocument
                .getElementById(`${id}-${nextTab}-tab`)
                ?.focus();
            }}
          >
            {t(`shopTab.${key}`)}
          </Button>
        ))}
      </div>
      {shopTabs.map((key) => (
        <div
          key={key}
          className="zoo-ranch-shop-panel"
          id={`${id}-${key}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-${key}-tab`}
          hidden={tab !== key}
          tabIndex={0}
        >
          {key === "animals" && <AnimalShop {...props} />}
        </div>
      ))}
    </>
  );
}

function AnimalShop({
  save,
  language,
  action,
}: {
  save: RanchSave;
  language: string;
  action: RanchDispatch;
}) {
  const { shop, starterOffer } = save;
  const [showRules, setShowRules] = useState(false);
  const shopHelp = useRef<HTMLButtonElement>(null);
  const rulesId = useId();
  const titleId = `${rulesId}-title`;
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil((shop.nextRefresh - now) / 1000));
  const expired = seconds === 0;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (expired) void retryRanch();
  }, [expired]);
  const countdown = [Math.floor(seconds / 60), seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  const round = shopRound(shop);
  const speciesCount = collectedSpeciesCount(save.collectedCoats);
  const extraSlots = shop.extraSlots ?? 0;
  const canExpandShop = ranchShopTier(speciesCount).id === "professional";
  const shopFullyExpanded = extraSlots >= maxExtraShopSlots;
  const canUpgradePermit = save.slots < maxRanchSlots;
  const nextSlotPrice = slotPrices[save.slots - 2];
  const starterPrice = starterOffer && ranchShopPrice(starterOffer);
  const number = (value: number) => WorkTimeApp.i18n.number(value);
  return (
    <>
      <div className="zoo-ranch-shop-heading" data-sidebar-motion-group="">
        {showRules ? (
          <h3 id={titleId}>{t("shopRules")}</h3>
        ) : (
          <Wallet balance={save.balance} />
        )}
        <div className="zoo-ranch-shop-refresh">
          {!showRules && (
            <>
              <span
                role="timer"
                aria-label={t("nextRefresh", { time: countdown })}
              >
                {countdown}
              </span>
              <Button
                aria-label={
                  shop.paid
                    ? t("refreshUsed")
                    : t("refreshWithCoins", { price: shopRefreshPrice })
                }
                disabled={
                  expired ||
                  shop.paid ||
                  save.balance < shopRefreshPrice ||
                  !preservesPurchase(save, shopRefreshPrice)
                }
                onClick={() => action({ kind: "refreshShop", round })}
              >
                {shop.paid ? (
                  t("refreshed")
                ) : (
                  <span className="zoo-ranch-shop-price" aria-hidden="true">
                    {t("refresh")} <CoinIcon />
                    {WorkTimeApp.i18n.number(shopRefreshPrice)}
                  </span>
                )}
              </Button>
            </>
          )}
          <Button
            ref={shopHelp}
            className="zoo-ranch-icon zoo-ranch-shop-help"
            aria-label={t(showRules ? "closeShopRules" : "shopRules")}
            aria-expanded={showRules}
            aria-controls={rulesId}
            onClick={() => setShowRules(!showRules)}
          >
            {showRules ? "×" : "?"}
          </Button>
        </div>
      </div>
      <section
        id={rulesId}
        className="zoo-ranch-shop-rules zoo-ranch-scroll"
        aria-labelledby={showRules ? titleId : undefined}
        hidden={!showRules}
        tabIndex={0}
      >
        {showRules && (
          <ShopRules
            language={language}
            crowns={save.collectedCrowns}
            speciesCount={speciesCount}
            extraSlots={extraSlots}
          />
        )}
      </section>
      <div
        className="zoo-ranch-shop-inventory"
        hidden={showRules}
        data-sidebar-motion-group=""
      >
        {!save.animals.length && !save.breeding.length && (
          <p>{t("keepAnimal")}</p>
        )}
        {starterOffer && starterPrice !== undefined && (
          <div className="zoo-ranch-shop-starter">
            <span
              className="zoo-ranch-catalog-tile is-owned"
              aria-hidden="true"
            >
              <CatalogCover {...starterOffer} />
            </span>
            <div className="zoo-ranch-shop-animal-name">
              <strong>{t("starterOffer")}</strong>
              <span>
                {animalLabel(starterOffer, language)}{" "}
                <SexBadge sex={starterOffer.sex} />
              </span>
            </div>
            <Button
              aria-label={[
                t("starterOffer"),
                animalLabel(starterOffer, language),
                t(`sex.${starterOffer.sex}`),
                t("unlock", { price: starterPrice }),
              ].join(" · ")}
              disabled={save.balance < starterPrice}
              onClick={(event) => {
                const button = event.currentTarget;
                const hadFocus = document.activeElement === button;
                void action({ kind: "buyStarterAnimal" }).then((result) => {
                  if (
                    result === "ok" &&
                    hadFocus &&
                    (document.activeElement === button ||
                      document.activeElement === document.body)
                  )
                    shopHelp.current?.focus({ preventScroll: true });
                });
              }}
            >
              <UpgradePrice price={starterPrice} />
            </Button>
          </div>
        )}
        <ul className="zoo-ranch-shop-offers">
          {shop.offers.map((offer) => {
            const { type, color, sold, sex } = offer;
            const name = petLabel(type, language);
            const appearance = colorLabel(color, language);
            const price = ranchShopPrice(offer);
            const grade = appearanceGrade(type, color);
            return (
              <li
                key={`${type}/${color}`}
                className="zoo-ranch-shop-offer"
                data-appearance-grade={grade}
              >
                <SexBadge sex={sex} />
                <span
                  className="zoo-ranch-catalog-tile is-owned"
                  data-appearance-grade={grade}
                  aria-hidden="true"
                >
                  <CatalogCover type={type} color={color} />
                </span>
                <div className="zoo-ranch-shop-animal-name">
                  <strong>{name}</strong>
                  <span>{appearance}</span>
                </div>
                {!hasCollectedAppearance(save, type, color) && (
                  <span className="zoo-ranch-shop-new">
                    {t("newAppearance")}
                  </span>
                )}
                <Button
                  disabled={expired || sold || save.balance < price}
                  aria-label={[
                    name,
                    appearance,
                    ...gradeLabel(grade),
                    t(`sex.${sex}`),
                    t(sold ? "sold" : "unlock", { price }),
                  ].join(" · ")}
                  onClick={() =>
                    action({ kind: "buyAnimal", type, color, round })
                  }
                >
                  {sold ? (
                    t("sold")
                  ) : (
                    <span className="zoo-ranch-shop-price" aria-hidden="true">
                      <CoinIcon />x{WorkTimeApp.i18n.number(price)}
                    </span>
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
        {canExpandShop && (
          <div className="zoo-ranch-upgrade zoo-ranch-shop-slot-purchase">
            <h3>{t("shopSlotPurchase")}</h3>
            <span className="zoo-ranch-upgrade-value">
              {number(extraSlots)}/{number(maxExtraShopSlots)}
            </span>
            <Button
              aria-label={
                shopFullyExpanded
                  ? t("maxShopSlots")
                  : t("expandShopSlots", { price: shopSlotPrice })
              }
              disabled={
                shopFullyExpanded ||
                save.balance < shopSlotPrice ||
                !preservesPurchase(save, shopSlotPrice)
              }
              onClick={() => action({ kind: "buyShopSlot", extraSlots })}
            >
              {shopFullyExpanded ? (
                t("maxSlots")
              ) : (
                <UpgradePrice price={shopSlotPrice} />
              )}
            </Button>
          </div>
        )}
        <div className="zoo-ranch-upgrade zoo-ranch-slot-purchase">
          <h3>{t("freeRangePermit")}</h3>
          <span className="zoo-ranch-upgrade-value">
            {number(save.slots)}/{number(maxRanchSlots)}
          </span>
          <Button
            aria-label={
              canUpgradePermit
                ? t("expandSlots", { price: nextSlotPrice })
                : t("maxSlots")
            }
            disabled={
              !canUpgradePermit ||
              save.balance < nextSlotPrice ||
              !preservesPurchase(save, nextSlotPrice)
            }
            onClick={() => action({ kind: "buySlot", slots: save.slots })}
          >
            {canUpgradePermit ? (
              <UpgradePrice price={nextSlotPrice} />
            ) : (
              t("maxSlots")
            )}
          </Button>
        </div>
      </div>
    </>
  );
}

function Ranch({ onReturn }: { onReturn: () => void }) {
  const { save, failed } = useRanch();
  const language = useLanguage();
  const [page, setPage] = useState<Page>("pasture");
  const [notice, setNotice] = useState("");
  const [id, selectAnimal] = useState("");
  const game = useRef<HTMLDivElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const focusBeforeReturn = useRef<HTMLElement | null | undefined>(undefined);
  const returnTitleId = useId();
  const returnCardId = useId();
  const now = useRanchClock(
    (!!save?.breeding.length && page !== "catalog") ||
      (page === "breeding" && !!save?.breedingStarts.length),
  );
  const animal = save?.animals.find((pet) => pet.id === id) ?? save?.animals[0];
  const studyReturn = save?.studyReturns?.[0];
  const coatReturn =
    studyReturn && "previousColor" in studyReturn ? studyReturn : undefined;
  const traitReturn =
    studyReturn && "previousTrait" in studyReturn ? studyReturn : undefined;
  const traitChanged =
    traitReturn && traitReturn.trait !== traitReturn.previousTrait;
  const partner =
    studyReturn && "size" in studyReturn ? studyReturn : undefined;
  const returnOpen = !!studyReturn;
  const returnGrade =
    studyReturn && appearanceGrade(studyReturn.type, studyReturn.color);

  function showPage(next: Page) {
    const commit = () =>
      flushSync(() => {
        setPage(next);
        setNotice("");
      });
    const scope = game.current;
    const motion = WorkTimeApp.ui.rightSidebarMotion;
    if (!scope || !motion) commit();
    else
      void motion.run(`zoo-ranch-page-${next}`, commit, {
        scope,
        valid: () => scope.isConnected && !scope.closest("[hidden]"),
      });
  }

  useLayoutEffect(() => {
    const root = game.current;
    if (!root) return;
    const { activeElement, body } = root.ownerDocument;
    const insideGame = root.contains(activeElement);
    if (returnOpen) {
      if (insideGame || activeElement === body) {
        focusBeforeReturn.current = root.querySelector<HTMLElement>(":focus");
        returnButton.current?.focus({ preventScroll: true });
      }
      return;
    }
    const previous = focusBeforeReturn.current;
    focusBeforeReturn.current = undefined;
    if (previous === undefined || (!insideGame && activeElement !== body))
      return;
    const target =
      previous?.isConnected &&
      !previous.closest("[inert]") &&
      !previous.matches(":disabled")
        ? previous
        : root.querySelector<HTMLElement>(
            '[data-ranch-page][aria-current="page"]',
          );
    target?.focus({ preventScroll: true });
  }, [returnOpen]);

  function dismissStudyReturn() {
    if (studyReturn)
      void action({ kind: "dismissStudyReturn", id: studyReturn.id });
  }
  function action(command: RanchAction) {
    return runRanch(command).then((result) => {
      const messages: Partial<Record<RanchResult | "failed", string>> = {
        balance: "insufficient",
        slots: "full",
        unavailable: "animalUnavailable",
        notReady: "birthNotReady",
        priceChanged: "salePriceChanged",
        goldSaleBlocked: "goldSaleBlocked",
        breedingLimit: "breedingQuotaReached",
        keepAnimal: "keepAnimal",
      };
      const message = messages[result];
      setNotice(
        result === "ok" && command.kind === "sellAnimal"
          ? t("saleResult", { price: command.price })
          : message
            ? t(message)
            : "",
      );
      return result;
    });
  }

  const status = (
    <>
      {failed && (
        <p className="zoo-ranch-error" role="alert">
          {t("failed")}{" "}
          <Button onClick={() => void retryRanch()}>{t("retry")}</Button>
        </p>
      )}
      {!save && !failed && <p role="status">{t("loading")}</p>}
    </>
  );
  const live = (
    <span className="summary-number-accessible" role="status">
      {notice}
    </span>
  );
  return (
    <div
      ref={game}
      id="zoo-ranch-pages"
      data-sidebar-region=""
      className="zoo-ranch-pixel"
      role="region"
      aria-label={t("name")}
    >
      <SidebarHeader className="zoo-ranch-heading sidebar-app-heading">
        <h2>{t("name")}</h2>
      </SidebarHeader>
      <header
        className="zoo-ranch-topbar"
        inert={returnOpen}
        data-sidebar-motion-group=""
      >
        <Button
          aria-label={t("back")}
          className="zoo-ranch-icon"
          onClick={onReturn}
          data-ranch-back
        >
          <span
            className="zoo-ranch-glyph"
            data-glyph="back"
            aria-hidden="true"
          />
        </Button>
        <nav className="zoo-ranch-pixel-tabs" aria-label={t("name")}>
          {pages.map((key) => (
            <Button
              key={key}
              data-ranch-page={key}
              aria-current={page === key ? "page" : undefined}
              aria-controls={`zoo-ranch-page-${key}`}
              onClick={() => showPage(key)}
            >
              {t(key)}
            </Button>
          ))}
        </nav>
      </header>
      {pages.map((key, index) => (
        <section
          key={key}
          id={`zoo-ranch-page-${key}`}
          data-sidebar-page=""
          data-sidebar-order={index}
          className={page === key ? `zoo-ranch-screen is-${key}` : undefined}
          hidden={page !== key}
          aria-label={t(key)}
          inert={returnOpen}
        >
          {page === key && (
            <>
              {!save && <div data-sidebar-motion-group="">{status}</div>}
              {save && status}
              {save && (
                <fieldset
                  className="zoo-ranch-content"
                  disabled={failed}
                  aria-label={t(page)}
                >
                  {page === "pasture" && (
                    <AnimalRoster
                      {...{ save, language, action, now }}
                      selectedId={animal?.id}
                      disabled={failed}
                      select={selectAnimal}
                    />
                  )}
                  {page === "catalog" && <Collection {...{ save, language }} />}
                  {page === "breeding" && (
                    <div data-sidebar-motion-group="">
                      <Breeding {...{ save, language, action, now }} />
                    </div>
                  )}
                  {page === "study" && (
                    <StudyPage {...{ save, language, action, now }} />
                  )}
                  {page === "shop" && <Shop {...{ save, language, action }} />}
                </fieldset>
              )}
            </>
          )}
        </section>
      ))}
      {live}
      {studyReturn && returnGrade && (
        <div className="zoo-ranch-study-overlay zoo-ranch-study-return-overlay">
          <dialog
            open
            className="zoo-ranch-study-confirmation zoo-ranch-study-return-dialog"
            aria-labelledby={returnTitleId}
            aria-describedby={returnCardId}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              dismissStudyReturn();
            }}
          >
            <h4 id={returnTitleId}>
              {t(
                traitReturn
                  ? "study.traitReturned"
                  : coatReturn
                    ? "study.coatReturned"
                    : "study.returned",
              )}
            </h4>
            <article
              id={returnCardId}
              className="zoo-ranch-study-return-card"
              data-appearance-grade={returnGrade}
              aria-live="polite"
            >
              <div className="zoo-ranch-study-return-profile">
                <span
                  className="zoo-ranch-catalog-tile is-owned"
                  data-appearance-grade={returnGrade}
                >
                  <CatalogCover
                    type={studyReturn.type}
                    color={studyReturn.color}
                  />
                </span>
                <div>
                  <span>{petLabel(studyReturn.type, language)}</span>
                  <strong>{colorLabel(studyReturn.color, language)}</strong>
                  {coatReturn && (
                    <span className="zoo-ranch-study-return-coat-note">
                      {coatReturn.color === coatReturn.previousColor
                        ? t("study.coatUnchanged")
                        : t("study.coatPrevious", {
                            color: colorLabel(
                              coatReturn.previousColor,
                              language,
                            ),
                          })}
                    </span>
                  )}
                </div>
              </div>
              {traitReturn ? (
                <p className="zoo-ranch-study-return-catalog zoo-ranch-study-return-traits">
                  <span>
                    {t(
                      traitChanged
                        ? "study.traitChanged"
                        : "study.traitUnchanged",
                    )}
                  </span>
                  {traitChanged && (
                    <>
                      <StudyTraitButton trait={traitReturn.previousTrait} />
                      <span aria-hidden="true">→</span>
                    </>
                  )}
                  <StudyTraitButton trait={traitReturn.trait} />
                </p>
              ) : (
                <dl className="zoo-ranch-study-return-stats">
                  {partner && (
                    <>
                      <div>
                        <dt>{t("study.returnStage")}</dt>
                        <dd>{t(growthStageBySize[partner.size])}</dd>
                      </div>
                      <div>
                        <dt>{t("study.returnSex")}</dt>
                        <dd>{t(`sex.${partner.sex}`)}</dd>
                      </div>
                      <div>
                        <dt>{t("study.returnTrait")}</dt>
                        <dd>
                          {new Intl.ListFormat(language).format(
                            partner.traits.map((trait) => t(`trait.${trait}`)),
                          )}
                        </dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt>{t("study.returnGrade")}</dt>
                    <dd>
                      {t(
                        {
                          standard: "shopGrade.standard",
                          creative: "filterRare",
                          gold: "filterTopGrade",
                        }[returnGrade],
                      )}
                    </dd>
                  </div>
                  {coatReturn && (
                    <div>
                      <dt>{t("study.coatGeneBank")}</dt>
                      <dd>
                        {t("study.coatContribution", {
                          count: WorkTimeApp.i18n.number(
                            coatReturn.contribution,
                          ),
                        })}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              {coatReturn?.newCoat && (
                <p className="zoo-ranch-study-return-catalog">
                  {t("study.coatCatalogAdded")}
                </p>
              )}
            </article>
            {failed && <p role="alert">{t("failed")}</p>}
            <div className="zoo-ranch-study-actions">
              <Button ref={returnButton} onClick={dismissStudyReturn}>
                {t("study.dismissReturn")}
              </Button>
            </div>
          </dialog>
        </div>
      )}
    </div>
  );
}

export function mountZooRanch(container: HTMLElement, onReturn: () => void) {
  const view = mountView(container, "sidebar");
  view.render(<Ranch onReturn={onReturn} />);
  return {
    focusTarget: () =>
      container.querySelector<HTMLElement>(
        ".zoo-ranch-study-return-dialog button",
      ) ?? container.querySelector<HTMLElement>("[data-ranch-back]"),
    dispose: view.dispose,
  };
}

export function registerZooRanchViews() {
  WorkTimeApp.ui.mountZooRanch = mountZooRanch;
}
