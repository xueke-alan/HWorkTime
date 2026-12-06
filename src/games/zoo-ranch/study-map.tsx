import { useId, useLayoutEffect, useRef, useState } from "react";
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

const t = (key: string, values?: Record<string, string | number>) =>
  WorkTimeApp.i18n.t(`games.zooRanch.${key}`, values);

const continents = [
  ["europe", 49, 28],
  ["northAmerica", 20, 28],
  ["southAmerica", 28, 64],
  ["asia", 76, 28],
  ["africa", 53, 55],
  ["oceania", 83, 71],
  ["antarctica", 53, 89],
] as const;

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
  const [pending, setPending] = useState(false);
  const [rejected, setRejected] = useState(false);
  const dialogId = useId();
  const titleId = useId();
  const europe = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const completed = destination ? studyCount(pet, destination) : 0;
  const research = destination === "northAmerica";
  const training = destination === "asia";
  const trainingOdds = training ? traitStudyOdds(pet.traits) : undefined;
  const noTrainableTraits = training && !trainingOdds;
  const restriction = research
    ? northAmericaStudyRestriction(pet)
    : training
      ? asiaStudyRestriction(pet)
      : undefined;
  const term =
    destination && !restriction ? ranchStudyTerms(pet, destination) : undefined;
  const editOdds = research && term ? coatEditOdds(pet, samples) : undefined;
  const odds = term?.companionOdds;
  const needsAdult = destination === "africa" && !canStudyInAfrica(pet);
  const blocked =
    needsAdult ||
    noTrainableTraits ||
    (term !== undefined && balance < term.price);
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

  useLayoutEffect(() => {
    (destination ? cancel.current : (trigger.current ?? europe.current))?.focus(
      {
        preventScroll: true,
      },
    );
  }, [destination]);

  function dismiss() {
    if (pending) return;
    setRejected(false);
    onDestinationChange();
  }

  async function book() {
    if (pending || !destination || !term || blocked) return;
    const booking: StudyBooking =
      destination === "northAmerica"
        ? { destination, completed, expectedSamples: samples }
        : { destination, completed };
    setPending(true);
    setRejected(false);
    const result = await onBook(booking);
    if (result !== "ok") {
      setPending(false);
      setRejected(result === "unchanged");
    }
  }

  return (
    <>
      <div
        className="zoo-ranch-study-content zoo-ranch-scroll"
        inert={!!destination}
      >
        <div className="zoo-ranch-study-map">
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
            const open = Object.hasOwn(studyDestinations, id);
            return (
              <button
                key={id}
                className="zoo-ranch-button zoo-ranch-study-destination"
                type="button"
                style={{ left: `${x}%`, top: `${y}%` }}
                disabled={!open}
                ref={id === "europe" ? europe : undefined}
                aria-haspopup={open ? "dialog" : undefined}
                aria-controls={id === destination ? dialogId : undefined}
                onClick={
                  open
                    ? (event) => {
                        trigger.current = event.currentTarget;
                        onDestinationChange(id as StudyDestination);
                      }
                    : undefined
                }
              >
                {t(`study.${id}`)}
              </button>
            );
          })}
        </div>
        <p className="zoo-ranch-study-availability">
          {t("study.availability")}
        </p>
      </div>
      {destination && (
        <div className="zoo-ranch-study-overlay">
          <dialog
            open
            id={dialogId}
            className="zoo-ranch-study-confirmation"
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
                        stage: t(
                          growthStageBySize[firstMatureStage(pet.type).size],
                        ),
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
                        unchanged: precisePercent.format(
                          editOdds.unchanged / 100,
                        ),
                        standard: precisePercent.format(
                          editOdds.standard / 100,
                        ),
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
                {balance < term.price && (
                  <p role="status">{t("insufficient")}</p>
                )}
                {rejected && <p role="status">{t("study.changed")}</p>}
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
            <div className="zoo-ranch-study-actions">
              <button
                ref={cancel}
                className="zoo-ranch-button"
                type="button"
                disabled={pending}
                onClick={dismiss}
              >
                {t(term ? "cancel" : "close")}
              </button>
              {term && (
                <button
                  className="zoo-ranch-button"
                  type="button"
                  disabled={pending || blocked}
                  onClick={() => void book()}
                >
                  {t("study.confirm")}
                </button>
              )}
            </div>
          </dialog>
        </div>
      )}
    </>
  );
}
