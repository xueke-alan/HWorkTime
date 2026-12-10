import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import {
  firstMatureStage,
  growthStageBySize,
} from "../../workspace/top-pets/ranch-growth";
import {
  canStudyInAfrica,
  ranchStudyTerms,
  type RanchAnimal,
  type RanchResult,
} from "../../workspace/top-pets/ranch-rules";
import {
  asiaStudyRestriction,
  coatEditOdds,
  coatSampleContribution,
  northAmericaCoatGuaranteeGrade,
  northAmericaStudyRestriction,
  studyCount,
  studyDestinations,
  type StudyBooking,
  type StudyDestination,
} from "../../workspace/top-pets/ranch-study";
import { traitStudyOdds } from "../../workspace/top-pets/ranch-traits";
import { t } from "./ranch-controls";

const continents = [
  ["europe", 49, 28],
  ["northAmerica", 20, 28],
  ["southAmerica", 28, 64],
  ["asia", 76, 28],
  ["africa", 53, 55],
  ["oceania", 83, 71],
  ["antarctica", 53, 89],
] as const;

export type StudyRegion = (typeof continents)[number][0];

export function isStudyDestination(
  region: StudyRegion,
): region is StudyDestination {
  return Object.hasOwn(studyDestinations, region);
}

export function studyRequirements(
  pet: RanchAnimal,
  destination: StudyDestination,
) {
  const restriction =
    destination === "northAmerica"
      ? northAmericaStudyRestriction(pet)
      : destination === "asia"
        ? asiaStudyRestriction(pet)
        : undefined;
  const trainingOdds =
    destination === "asia" ? traitStudyOdds(pet.traits) : undefined;
  return {
    restriction,
    term: restriction ? undefined : ranchStudyTerms(pet, destination),
    trainingOdds,
    noTrainableTraits: destination === "asia" && !trainingOdds,
    needsAdult: destination === "africa" && !canStudyInAfrica(pet),
  };
}

export function StudyWorldMap({
  destination,
  dialogId,
  firstButtonRef,
  onSelect,
}: {
  destination?: StudyRegion;
  dialogId?: string;
  firstButtonRef?: Ref<HTMLButtonElement>;
  onSelect(region: StudyRegion, trigger: HTMLButtonElement): void;
}) {
  return (
    <div
      className="zoo-ranch-study-map"
      role="group"
      aria-label={t("study.map")}
    >
      <svg viewBox="0 0 320 154" aria-hidden="true">
        <path
          d="M0 39H320M0 77H320M0 115H320M80 0V154M160 0V154M240 0V154"
          className="zoo-ranch-study-grid"
        />
        <g className="zoo-ranch-study-land">
          <path
            className="zoo-ranch-study-open-land"
            d="M9 35l23-13 25 1 13-11 16 3 18 10-9 9 3 11-15 8-4 12-10 1-7 15-13-6-5-12-11-7-6-12-18-2zM102 11l25-5 16 7-8 17-14 8-9-7z"
          />
          <path d="M72 79l13-7 16 7 7 10 15 7-8 15-11 7-4 13-13 3-1-14-6-10-1-12z" />
          <path
            className="zoo-ranch-study-open-land"
            d="M137 64l18-9 21 6 15 13-7 16-8 5-8 23-11-3-7-17-12-6-6-17zM186 101l6-8 2 12-6 8z"
          />
          <path
            className="zoo-ranch-study-open-land"
            d="M173 29l22-10 25 1 11-10 25 6 27-3 26 13-9 10-16 3-9 15-11 4-7 17-11-7-11-1-11 13-10-4-6-13-17 1-7-13-15-6zM249 78l14 4 13 10-10 4-9-7-10-5zM278 51l5-8 4 7-6 11z"
          />
          <path d="M253 109l14-10 13-1 7 11 13 1-2 15-17 7-13-10-15 2zM307 130l7-10 3 6-8 12z" />
          <path d="M14 145l20-7 31 3 29-3 28 4 35-5 42 3 37-2 24 4 34-4 16 7v5H14z" />
        </g>
        <path
          className="zoo-ranch-study-open-land"
          d="M135 46l8-7 7 1 3-14 7-6 9 5 6-1 5 9-6 10 7 7-8 8-13-4-6 6-9-6-10 2z"
        />
      </svg>
      {continents.map(([id, x, y]) => {
        const open = isStudyDestination(id);
        return (
          <button
            key={id}
            className="zoo-ranch-button zoo-ranch-study-destination"
            type="button"
            style={{ left: `${x}%`, top: `${y}%` }}
            disabled={!!dialogId && !open}
            data-closed={!open || undefined}
            ref={id === "europe" ? firstButtonRef : undefined}
            aria-haspopup={dialogId && open ? "dialog" : undefined}
            aria-controls={id === destination ? dialogId : undefined}
            aria-pressed={dialogId ? undefined : id === destination}
            onClick={(event) => onSelect(id, event.currentTarget)}
          >
            {t(`study.${id}`)}
          </button>
        );
      })}
    </div>
  );
}

export function StudyMap({
  pet,
  balance,
  samples,
  language,
  destination,
  onDestinationChange,
  onBook,
}: {
  pet: RanchAnimal;
  balance: number;
  samples: number;
  language: string;
  destination?: StudyDestination;
  onDestinationChange(destination?: StudyDestination): void;
  onBook(booking: StudyBooking): Promise<RanchResult | "failed">;
}) {
  const dialogId = useId();
  const europe = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!destination)
      (trigger.current ?? europe.current)?.focus({ preventScroll: true });
  }, [destination]);

  return (
    <>
      <div
        className="zoo-ranch-study-content zoo-ranch-scroll"
        inert={!!destination}
      >
        <StudyWorldMap
          destination={destination}
          dialogId={dialogId}
          firstButtonRef={europe}
          onSelect={(region, button) => {
            if (!isStudyDestination(region)) return;
            trigger.current = button;
            onDestinationChange(region);
          }}
        />
        <p className="zoo-ranch-study-availability">
          {t("study.availability")}
        </p>
      </div>
      {destination && (
        <StudyConfirmation
          {...{
            pet,
            balance,
            samples,
            language,
            destination,
            dialogId,
            onBook,
          }}
          onClose={() => onDestinationChange()}
        />
      )}
    </>
  );
}

export function studyBooking(
  pet: RanchAnimal,
  destination: StudyDestination,
  samples: number,
): StudyBooking {
  const completed = studyCount(pet, destination);
  return destination === "northAmerica"
    ? { destination, completed, expectedSamples: samples }
    : { destination, completed };
}

function StudyConfirmation({
  pet,
  balance,
  samples,
  language,
  destination,
  dialogId,
  onClose,
  onBook,
}: {
  pet: RanchAnimal;
  balance: number;
  samples: number;
  language: string;
  destination: StudyDestination;
  dialogId: string;
  onClose(): void;
  onBook(booking: StudyBooking): Promise<RanchResult | "failed">;
}) {
  const requirements = studyRequirements(pet, destination);
  const { term, needsAdult, noTrainableTraits } = requirements;
  return (
    <StudyDialog
      {...{ destination, dialogId, onClose }}
      disabled={
        needsAdult ||
        noTrainableTraits ||
        (term !== undefined && balance < term.price)
      }
      onConfirm={
        term ? () => onBook(studyBooking(pet, destination, samples)) : undefined
      }
    >
      {() => (
        <StudyTripDetails
          {...{ pet, balance, samples, language, destination, requirements }}
        />
      )}
    </StudyDialog>
  );
}

export function StudyDialog({
  destination,
  dialogId,
  className,
  children,
  disabled = false,
  onClose,
  onConfirm,
}: {
  destination: StudyDestination;
  dialogId: string;
  className?: string;
  children(pending: boolean): ReactNode;
  disabled?: boolean;
  onClose(): void;
  onConfirm?(): Promise<RanchResult | "failed">;
}) {
  const [pending, setPending] = useState(false);
  const [rejected, setRejected] = useState(false);
  const titleId = useId();
  const cancel = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    cancel.current?.focus({ preventScroll: true });
  }, []);

  function dismiss() {
    if (!pending) onClose();
  }

  async function confirm() {
    if (pending || disabled || !onConfirm) return;
    setPending(true);
    setRejected(false);
    const result = await onConfirm();
    if (result !== "ok") {
      setPending(false);
      setRejected(result !== "failed");
    }
  }

  return (
    <div className="zoo-ranch-study-overlay">
      <dialog
        open
        id={dialogId}
        className={
          className
            ? `zoo-ranch-study-confirmation ${className}`
            : "zoo-ranch-study-confirmation"
        }
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        }}
      >
        <h4 id={titleId}>
          {t("study.confirmTitle", {
            destination: t(`study.${destination}`),
          })}
        </h4>
        {children(pending)}
        {rejected && <p role="status">{t("study.changed")}</p>}
        <div className="zoo-ranch-study-actions">
          <button
            ref={cancel}
            className="zoo-ranch-button"
            type="button"
            disabled={pending}
            onClick={dismiss}
          >
            {t(onConfirm ? "cancel" : "close")}
          </button>
          {onConfirm && (
            <button
              className="zoo-ranch-button"
              type="button"
              disabled={pending || disabled}
              onClick={() => void confirm()}
            >
              {t("study.confirm")}
            </button>
          )}
        </div>
      </dialog>
    </div>
  );
}

export function StudyTripDetails({
  pet,
  balance,
  samples,
  language,
  destination,
  requirements,
}: {
  pet: RanchAnimal;
  balance: number;
  samples: number;
  language: string;
  destination: StudyDestination;
  requirements: ReturnType<typeof studyRequirements>;
}) {
  const completed = studyCount(pet, destination);
  const research = destination === "northAmerica";
  const { restriction, term, trainingOdds, noTrainableTraits, needsAdult } =
    requirements;
  const editOdds = research && term ? coatEditOdds(pet, samples) : undefined;
  const odds = term?.companionOdds;
  const { number } = WorkTimeApp.i18n;
  const seconds = term ? term.duration / 1_000 : 0;
  const minutes = seconds / 60;
  const hours = Math.floor(minutes / 60);
  const formatTime = (value: number, unit: "hour" | "minute" | "second") =>
    new Intl.NumberFormat(language, {
      style: "unit",
      unit,
      unitDisplay: "short",
    }).format(value);
  const duration =
    seconds < 60
      ? formatTime(seconds, "second")
      : minutes % 60
        ? `${formatTime(hours, "hour")} ${formatTime(minutes % 60, "minute")}`
        : formatTime(hours, "hour");
  const percent = new Intl.NumberFormat(language, { style: "percent" });
  const precisePercent = new Intl.NumberFormat(language, {
    style: "percent",
    maximumFractionDigits: 2,
  });

  return (
    <>
      {term ? (
        <>
          <p>{t("study.term", { count: number(completed + 1) })}</p>
          <p className="zoo-ranch-study-fee">
            {term.price > 0
              ? t("balance", { count: number(term.price) })
              : t("study.free")}
          </p>
          <p className="zoo-ranch-study-duration">{duration}</p>
          {odds && (
            <>
              <p>
                {t("study.companion", {
                  stage: t(growthStageBySize[firstMatureStage(pet.type).size]),
                })}
              </p>
              <p>
                {t("study.companionOdds", {
                  standard: percent.format(odds.standard / 100),
                  rare: percent.format(odds.creative / 100),
                  top: percent.format(odds.gold / 100),
                })}
              </p>
            </>
          )}
          {editOdds && (
            <>
              <p>
                {t("study.coatSamples", {
                  samples: number(samples),
                  contribution: number(coatSampleContribution(pet)),
                })}
              </p>
              <p>
                {t("study.coatEditOdds", {
                  unchanged: precisePercent.format(editOdds.unchanged / 100),
                  standard: precisePercent.format(editOdds.standard / 100),
                  rare: precisePercent.format(editOdds.creative / 100),
                  top: precisePercent.format(editOdds.gold / 100),
                })}
              </p>
              {northAmericaCoatGuaranteeGrade(pet) && (
                <p>{t("study.coatGuarantee")}</p>
              )}
              <p>{t("study.coatBookingHint")}</p>
            </>
          )}
          {trainingOdds && (
            <p>
              {new Intl.ListFormat(language, { type: "unit" }).format(
                Object.entries(trainingOdds)
                  .filter(([, chance]) => chance > 0)
                  .map(([outcome, chance]) =>
                    t(`study.traitOutcome.${outcome}`, {
                      chance: precisePercent.format(chance),
                    }),
                  ),
              )}
            </p>
          )}
          {noTrainableTraits && (
            <p role="status">{t("study.noTrainableTraits")}</p>
          )}
          {pet.outside && <p>{t("study.pausesRoaming")}</p>}
          {needsAdult && <p role="status">{t("study.adultsOnly")}</p>}
          {balance < term.price && <p role="status">{t("insufficient")}</p>}
        </>
      ) : restriction ? (
        <p role="status">{t(`study.${restriction}`)}</p>
      ) : (
        <p>
          {t("study.complete", {
            destination: t(`study.${destination}`),
          })}
        </p>
      )}
    </>
  );
}
