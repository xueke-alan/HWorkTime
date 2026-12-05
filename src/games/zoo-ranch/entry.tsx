import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from "react";
import { mountView } from "../../mount-view";
import coverAtlas from "./catalog-covers.json";
import {
  catalog,
  colorLabel,
  petLabel,
} from "../../workspace/top-pets/pet-catalog";
import { usePetCopy } from "../../workspace/top-pets/pet-copy";
import { maxTopPets, type TopPet } from "../../workspace/top-pets/pet-store";
import { appearanceGrade } from "../../workspace/top-pets/ranch-appearance";
import {
  freeRangeGrowthRate,
  nextGrowthStage,
} from "../../workspace/top-pets/ranch-growth";
import {
  outsideCount,
  ranchAnimalPrice,
  ranchExpansionPrice,
  ranchShopOdds,
  ranchShopTiers,
  ranchSpecies,
  shopOfferCount,
  shopRefreshInterval,
  shopRefreshPrice,
  shopRound,
  slotPrices,
  type RanchAction,
  type RanchAnimal,
  type RanchSave,
} from "../../workspace/top-pets/ranch-rules";
import {
  retryRanch,
  runRanch,
  useRanch,
} from "../../workspace/top-pets/ranch-store";

type Page = "pasture" | "catalog" | "shop";

const t = (key: string, values?: Record<string, string | number>) =>
  WorkTimeApp.i18n.t(`games.zooRanch.${key}`, values);
const pages: Page[] = ["pasture", "catalog", "shop"];
const gradeOrder = { standard: 0, creative: 1, gold: 2 };

function gradeLabel(grade: ReturnType<typeof appearanceGrade>) {
  if (grade === "gold") return [t("goldAppearance")];
  return grade === "creative" ? [t("creativeAppearance")] : [];
}
const sizeLabels = {
  nano: "juvenile",
  small: "juvenile",
  medium: "subadult",
  large: "adult",
} satisfies Record<TopPet["size"], string>;

function Button({ className, ...props }: ComponentPropsWithoutRef<"button">) {
  return (
    <button
      {...props}
      type="button"
      className={
        className ? `zoo-ranch-button ${className}` : "zoo-ranch-button"
      }
    />
  );
}

function CoinIcon() {
  return <span className="zoo-ranch-coin-icon" aria-hidden="true" />;
}

function UpgradePrice({ price }: { price: number }) {
  return (
    <span className="zoo-ranch-shop-price" aria-hidden="true">
      <CoinIcon />×{WorkTimeApp.i18n.number(price)}
    </span>
  );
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

function CatalogCover({ type, color }: Pick<TopPet, "type" | "color">) {
  const { columns, rows } = coverAtlas;
  const cells: Record<string, number> = coverAtlas.cells;
  const index =
    cells[`${type}/${color}`] ?? cells[`${type}/${catalog[type].colors[0]}`];
  const x = ((index % columns) * 100) / Math.max(1, columns - 1);
  const y = (Math.floor(index / columns) * 100) / Math.max(1, rows - 1);
  return (
    <span
      className="zoo-ranch-catalog-cover"
      aria-hidden="true"
      style={{
        backgroundSize: `${columns * 100}% ${rows * 100}%`,
        backgroundPosition: `${x}% ${y}%`,
      }}
    />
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
  const owned = new Map<TopPet["type"], RanchAnimal>();
  for (const animal of save.animals) {
    if (!owned.has(animal.type)) owned.set(animal.type, animal);
  }
  const animal = detail && owned.get(detail.type);
  const coats = animal
    ? catalog[animal.type].colors
        .map((color) => ({ color, grade: appearanceGrade(animal.type, color) }))
        .sort((left, right) => gradeOrder[left.grade] - gradeOrder[right.grade])
    : [];
  const collected = new Set(
    save.animals
      .filter((pet) => pet.type === animal?.type)
      .flatMap(({ color, collectedColors }) => [
        color,
        ...(collectedColors ?? []),
      ]),
  );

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
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !expanded) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <div
        className="zoo-ranch-catalog-index zoo-ranch-scroll"
        inert={expanded}
      >
        <ul className="zoo-ranch-catalog-grid">
          {ranchSpecies.map(({ type, color }) => {
            const pet = owned.get(type);
            const name = petLabel(type, language);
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
                    aria-label={`${name} · ${t("locked")}`}
                  >
                    {sprite}
                  </div>
                )}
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
                  const unlocked = collected.has(color);
                  const label = [
                    colorLabel(color, language),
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

function GrowthCountdown({ remainingMs }: { remainingMs: number }) {
  const minutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const { number } = WorkTimeApp.i18n;
  const duration = [
    hours > 0 && `${number(hours)}h`,
    remainder > 0 && `${number(remainder)}m`,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <small className="zoo-ranch-growth-time">
      <time
        dateTime={`PT${minutes}M`}
        aria-label={t("growthRemaining", { duration })}
      >
        {duration}
      </time>
    </small>
  );
}

function AnimalGrowth({ pet }: { pet: RanchAnimal }) {
  const next = pet.size === "large" ? undefined : nextGrowthStage(pet);
  return (
    <span className="zoo-ranch-roster-growth">
      {t(sizeLabels[pet.size])}
      {next && (
        <>
          <span
            className="zoo-ranch-growth-next"
            data-stage={next.size}
          >{` - ${t(sizeLabels[next.size])}`}</span>
          <GrowthCountdown remainingMs={next.remainingMs} />
        </>
      )}
    </span>
  );
}

function AnimalRoster({
  save,
  animal,
  language,
  select,
  action,
}: {
  save: RanchSave;
  animal: RanchAnimal;
  language: string;
  select(id: string): void;
  action(command: RanchAction): void;
}) {
  const used = outsideCount(save);
  const growthBonus = new Intl.NumberFormat(language, { style: "percent" });
  const placement = animal.outside
    ? t("recall")
    : animal.size === "large"
      ? t("send")
      : t("sendWithGrowth", {
          bonus: growthBonus.format(freeRangeGrowthRate - 1),
        });
  return (
    <>
      <div className="zoo-ranch-roster-actions">
        <div className="zoo-ranch-roster-stats">
          <span>
            {t("ranchSize", {
              count: save.animals.length,
              capacity: save.capacity,
            })}
          </span>
          <span>{t("freeRangeCount", { count: used, slots: save.slots })}</span>
        </div>
        <Button
          aria-label={`${placement} · ${petLabel(animal.type, language)}`}
          disabled={!animal.outside && used >= save.slots}
          onClick={() =>
            action({ kind: animal.outside ? "recall" : "send", id: animal.id })
          }
        >
          {placement}
        </Button>
      </div>
      <ul className="zoo-ranch-list zoo-ranch-roster-list zoo-ranch-scroll">
        {save.animals.map((pet) => {
          const selected = pet.id === animal.id;
          const position = pet.outside ? "roaming" : "penned";
          return (
            <li key={pet.id}>
              <Button
                className="zoo-ranch-roster-animal"
                aria-pressed={selected}
                data-placement={position}
                onClick={() => select(pet.id)}
              >
                <span className="zoo-ranch-roster-avatar" data-size={pet.size}>
                  <CatalogCover type={pet.type} color={pet.color} />
                </span>
                <span>
                  {petLabel(pet.type, language)}
                  <small>{colorLabel(pet.color, language)}</small>
                </span>
                <AnimalGrowth pet={pet} />
                <span className="zoo-ranch-roster-position">{t(position)}</span>
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ShopRules({ language }: { language: string }) {
  const percent = new Intl.NumberFormat(language, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const number = (value: number) => WorkTimeApp.i18n.number(value);
  const milestones = new Intl.ListFormat(language).format(
    ranchShopTiers.slice(1).map(({ minCapacity }) => number(minCapacity)),
  );
  return (
    <>
      <p>
        {t("shopRulesRestock", {
          count: number(shopOfferCount),
          minutes: number(shopRefreshInterval / 60_000),
          price: number(shopRefreshPrice),
        })}
      </p>
      <p>{t("shopRulesDraw")}</p>
      <dl className="zoo-ranch-shop-odds">
        {(["standard", "creative", "gold"] as const).map((grade) => (
          <div key={grade} data-appearance-grade={grade}>
            <dt>{t(`shopGrade.${grade}`)}</dt>
            <dd>{percent.format(ranchShopOdds[grade] / 100)}</dd>
          </div>
        ))}
      </dl>
      <p>{t("shopRulesUnlocks", { milestones })}</p>
    </>
  );
}

function Shop({
  save,
  language,
  action,
}: {
  save: RanchSave;
  language: string;
  action(command: RanchAction): void;
}) {
  const { shop } = save;
  const [showRules, setShowRules] = useState(false);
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
  const atCapacity = save.animals.length >= save.capacity;
  const canUpgradePermit = save.slots < maxTopPets;
  const nextSlotPrice = slotPrices[save.slots - 2];
  const expansionPrice = ranchExpansionPrice(save.capacity);
  const number = (value: number) => WorkTimeApp.i18n.number(value);
  return (
    <>
      <div className="zoo-ranch-shop-heading">
        <div className="zoo-ranch-shop-title">
          <h3 id={titleId}>{t(showRules ? "shopRules" : "animals")}</h3>
          <Button
            className="zoo-ranch-icon zoo-ranch-shop-help"
            aria-label={t(showRules ? "closeShopRules" : "shopRules")}
            aria-expanded={showRules}
            aria-controls={rulesId}
            onClick={() => setShowRules(!showRules)}
          >
            {showRules ? "×" : "?"}
          </Button>
        </div>
        {!showRules && (
          <div className="zoo-ranch-shop-refresh">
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
              disabled={expired || shop.paid || save.balance < shopRefreshPrice}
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
          </div>
        )}
      </div>
      <section
        id={rulesId}
        className="zoo-ranch-shop-rules zoo-ranch-scroll"
        aria-labelledby={titleId}
        hidden={!showRules}
        tabIndex={0}
      >
        {showRules && <ShopRules language={language} />}
      </section>
      <div className="zoo-ranch-shop-inventory" hidden={showRules}>
        <ul className="zoo-ranch-shop-offers">
          {shop.offers.map(({ type, color, sold }) => {
            const name = petLabel(type, language);
            const appearance = colorLabel(color, language);
            const price = ranchAnimalPrice(type);
            const grade = appearanceGrade(type, color);
            return (
              <li
                key={`${type}/${color}`}
                className="zoo-ranch-shop-offer"
                data-appearance-grade={grade}
              >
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
                <Button
                  disabled={
                    expired || sold || atCapacity || save.balance < price
                  }
                  aria-label={[
                    name,
                    appearance,
                    ...gradeLabel(grade),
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
        <div className="zoo-ranch-upgrade zoo-ranch-slot-purchase">
          <h3>{t("freeRangePermit")}</h3>
          <span className="zoo-ranch-upgrade-value">
            {number(save.slots)}/{number(maxTopPets)}
          </span>
          <Button
            aria-label={
              canUpgradePermit
                ? t("expandSlots", { price: nextSlotPrice })
                : t("maxSlots")
            }
            disabled={!canUpgradePermit || save.balance < nextSlotPrice}
            onClick={() => action({ kind: "buySlot", slots: save.slots })}
          >
            {canUpgradePermit ? (
              <UpgradePrice price={nextSlotPrice} />
            ) : (
              t("maxSlots")
            )}
          </Button>
        </div>
        <div className="zoo-ranch-upgrade zoo-ranch-capacity-purchase">
          <h3>{t("capacity")}</h3>
          <span className="zoo-ranch-upgrade-value">
            {number(save.capacity)}→{number(save.capacity + 1)}
          </span>
          <Button
            aria-label={t("expandRanch", { price: expansionPrice })}
            disabled={save.balance < expansionPrice}
            onClick={() =>
              action({ kind: "expandRanch", capacity: save.capacity })
            }
          >
            <UpgradePrice price={expansionPrice} />
          </Button>
        </div>
      </div>
    </>
  );
}

function Ranch({ onReturn }: { onReturn: () => void }) {
  const { save, failed } = useRanch();
  const { language } = usePetCopy();
  const [page, setPage] = useState<Page>("pasture");
  const [notice, setNotice] = useState("");
  const [id, selectAnimal] = useState("");
  const animal = save?.animals.find((pet) => pet.id === id) ?? save?.animals[0];
  function action(command: RanchAction) {
    void runRanch(command).then((result) => {
      setNotice(
        result === "balance"
          ? "insufficient"
          : result === "slots"
            ? "full"
            : result === "capacity"
              ? "ranchFull"
              : "",
      );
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
      {notice && notice !== "failed" ? t(notice) : ""}
    </span>
  );
  return (
    <div className="zoo-ranch-pixel" role="region" aria-label={t("name")}>
      <header className="zoo-ranch-topbar">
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
              aria-controls="zoo-ranch-mini-page"
              onClick={() => {
                setPage(key);
                setNotice("");
              }}
            >
              {t(key)}
            </Button>
          ))}
        </nav>
        {save && <Wallet balance={save.balance} />}
      </header>
      <section
        className={`zoo-ranch-mini-screen is-${page}`}
        id="zoo-ranch-mini-page"
        aria-label={t(page)}
      >
        {status}
        {save && animal && (
          <fieldset
            className="zoo-ranch-content"
            disabled={failed}
            aria-label={t(page)}
          >
            {page === "pasture" && (
              <AnimalRoster
                {...{ save, animal, language, action }}
                select={selectAnimal}
              />
            )}
            {page === "catalog" && <Collection {...{ save, language }} />}
            {page === "shop" && <Shop {...{ save, language, action }} />}
          </fieldset>
        )}
      </section>
      {live}
    </div>
  );
}

export function mountZooRanch(container: HTMLElement, onReturn: () => void) {
  const view = mountView(container, "sidebar");
  view.render(<Ranch onReturn={onReturn} />);
  return {
    toolbar: false,
    focusTarget: () =>
      container.querySelector<HTMLElement>("[data-ranch-back]"),
    dispose: view.dispose,
  };
}

export function registerZooRanchViews() {
  WorkTimeApp.ui.mountZooRanch = mountZooRanch;
}
