import { useEffect, useRef, useState } from "react";
import { colorLabel } from "../../workspace/top-pets/pet-catalog";
import {
  breedingAvailability,
  breedingColors,
  breedingStartLimit,
  breedingTerms,
  canBreed,
} from "../../workspace/top-pets/ranch-breeding";
import {
  ranchAnimalPrice,
  type RanchAnimal,
  type RanchSave,
} from "../../workspace/top-pets/ranch-rules";
import { benefitRarityWeights } from "../../workspace/top-pets/ranch-traits";
import {
  animalLabel,
  Button,
  ranchCountdown,
  SexBadge,
  sexSymbol,
  t,
  TraitList,
  type RanchDispatch,
} from "./ranch-controls";

type Props = {
  save: RanchSave;
  language: string;
  now: number;
  action: RanchDispatch;
};

function ParentSelect({
  label,
  value,
  onChange,
  candidates,
  animals,
  language,
}: {
  label: string;
  value: string;
  onChange(id: string): void;
  candidates: RanchAnimal[];
  animals: RanchAnimal[];
  language: string;
}) {
  return (
    <label className="zoo-ranch-parent-select">
      <span>{label}</span>
      <select
        disabled={!candidates.length}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t("pickParent")}</option>
        {candidates.map((pet) => (
          <option key={pet.id} value={pet.id}>
            {t("parentOption", {
              animal: `${sexSymbol[pet.sex]} ${animalLabel(pet, language)}`,
              count: WorkTimeApp.i18n.number(animals.indexOf(pet) + 1),
            })}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Breeding({ save, language, now, action }: Props) {
  const [firstId, setFirst] = useState("");
  const [secondId, setSecond] = useState("");
  const [birth, setBirth] = useState<RanchAnimal>();
  const [pending, setPending] = useState(false);
  const jobsTitle = useRef<HTMLHeadingElement>(null);
  const birthResult = useRef<HTMLDivElement>(null);
  const available = save.animals.filter((pet) => canBreed(save, pet, now));
  const mates = (pet: RanchAnimal) =>
    available.filter(
      (candidate) => candidate.type === pet.type && candidate.sex !== pet.sex,
    );
  const firstChoices = available.filter((pet) => mates(pet).length > 0);
  const first = firstChoices.find(({ id }) => id === firstId);
  const secondChoices = first ? mates(first) : [];
  const second = secondChoices.find(({ id }) => id === secondId);
  const terms =
    first && second
      ? breedingTerms(ranchAnimalPrice(first.type), first, second)
      : undefined;
  const { remaining, nextAt } = breedingAvailability(save, now);
  const percent = new Intl.NumberFormat(language, {
    style: "percent",
    maximumFractionDigits: 2,
  });

  useEffect(() => {
    if (birth) birthResult.current?.focus();
  }, [birth]);

  async function start() {
    if (!first || !second || pending || remaining <= 0) return;
    setPending(true);
    const result = await action({
      kind: "startBreeding",
      parents: [first.id, second.id],
    });
    setPending(false);
    if (result === "ok") {
      setFirst("");
      setSecond("");
      setBirth(undefined);
      jobsTitle.current?.focus();
    }
  }

  async function claim(child: RanchAnimal) {
    if (pending) return;
    setPending(true);
    const result = await action({ kind: "claimBreeding", id: child.id });
    setPending(false);
    if (result === "ok") setBirth(child);
  }

  return (
    <div className="zoo-ranch-breeding">
      <section
        className="zoo-ranch-market-card"
        aria-label={t("selectParents")}
      >
        <h3>{t("selectParents")}</h3>
        <p>{t("breedingEligibility")}</p>
        <p>
          {t("breedingQuota", { count: remaining, limit: breedingStartLimit })}
        </p>
        <p>{t("breedingQuotaHint")}</p>
        {nextAt !== undefined && (
          <p>
            {t("breedingQuotaRecovery", { time: ranchCountdown(nextAt - now) })}
          </p>
        )}
        {firstChoices.length > 0 && (
          <div className="zoo-ranch-parent-fields">
            <div>
              <ParentSelect
                label={t("firstParent")}
                value={first?.id ?? ""}
                onChange={(id) => {
                  setFirst(id);
                  setSecond("");
                }}
                candidates={firstChoices}
                animals={save.animals}
                language={language}
              />
              {first && <TraitList traits={first.traits} />}
            </div>
            <div>
              <ParentSelect
                label={t("secondParent")}
                value={second?.id ?? ""}
                onChange={setSecond}
                candidates={secondChoices}
                animals={save.animals}
                language={language}
              />
              {second && <TraitList traits={second.traits} />}
            </div>
          </div>
        )}
        {!firstChoices.length && <p>{t("noBreedPair")}</p>}
        {save.breeding.length > 0 && (
          <p>{t("pendingBirths", { count: save.breeding.length })}</p>
        )}
        {first && second && terms && (
          <>
            <p className="zoo-ranch-breeding-terms">
              {t("breedingTerms", {
                price: terms.price,
                time: ranchCountdown(terms.duration),
              })}
            </p>
            <details>
              <summary>{t("coatOdds")}</summary>
              <ul className="zoo-ranch-coat-odds">
                {breedingColors(first, second).map(({ value, weight }) => (
                  <li key={value}>
                    <span>{colorLabel(value, language)}</span>
                    <span>{percent.format(weight / 100)}</span>
                  </li>
                ))}
              </ul>
            </details>
            <p>{t("traitInheritance", benefitRarityWeights)}</p>
            {save.balance < terms.price && <p>{t("insufficient")}</p>}
            <Button
              disabled={pending || remaining <= 0 || save.balance < terms.price}
              onClick={() => void start()}
            >
              {t("startBreeding")}
            </Button>
          </>
        )}
      </section>
      <section className="zoo-ranch-market-card" aria-label={t("breedingJobs")}>
        <h3 tabIndex={-1} ref={jobsTitle}>
          {t("breedingJobs")}
        </h3>
        {!save.breeding.length && !birth && <p>{t("noBreedingJobs")}</p>}
        {birth && (
          <div
            className="zoo-ranch-birth-result"
            role="status"
            ref={birthResult}
            tabIndex={-1}
          >
            <SexBadge sex={birth.sex} />
            <strong>
              {t("birthResult", { animal: animalLabel(birth, language) })}
            </strong>
          </div>
        )}
        {save.breeding.length > 0 && (
          <ul className="zoo-ranch-market-list">
            {save.breeding.map(({ parents, readyAt, child, fee }) => (
              <li key={child.id} className="zoo-ranch-market-row">
                <div>
                  {parents.map((parent) => (
                    <div key={parent.id} className="zoo-ranch-breeding-parent">
                      <SexBadge sex={parent.sex} />
                      {animalLabel(parent, language)}
                    </div>
                  ))}
                  {fee !== undefined && (
                    <small>
                      {t("breedingPaid", {
                        price: WorkTimeApp.i18n.number(fee),
                      })}
                    </small>
                  )}
                </div>
                {now < readyAt ? (
                  <span
                    role="timer"
                    aria-label={t("birthCountdown", {
                      time: ranchCountdown(readyAt - now),
                    })}
                  >
                    {ranchCountdown(readyAt - now)}
                  </span>
                ) : (
                  <Button disabled={pending} onClick={() => void claim(child)}>
                    {t("claimBirth")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
