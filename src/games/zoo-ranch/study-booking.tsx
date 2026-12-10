import { useState } from "react";
import { colorLabel, petLabel } from "../../workspace/top-pets/pet-catalog";
import { growthStageBySize } from "../../workspace/top-pets/ranch-growth";
import type {
  RanchAnimal,
  RanchSave,
} from "../../workspace/top-pets/ranch-rules";
import type { StudyDestination } from "../../workspace/top-pets/ranch-study";
import {
  animalLabel,
  CatalogCover,
  CoinIcon,
  t,
  type RanchDispatch,
} from "./ranch-controls";
import {
  StudyDialog,
  studyBooking,
  studyRequirements,
  StudyTripDetails,
} from "./study-map";

export function StudyBatchConfirmation({
  destination,
  dialogId,
  eligible,
  save,
  language,
  action,
  onClose,
}: {
  destination: StudyDestination;
  dialogId: string;
  eligible: { pet: RanchAnimal; price: number }[];
  save: RanchSave;
  language: string;
  action: RanchDispatch;
  onClose(): void;
}) {
  const [selected, setSelected] = useState(new Map<string, RanchAnimal>());
  const eligibleIds = new Set(eligible.map(({ pet }) => pet.id));
  const unavailable = [...selected.values()].filter(
    ({ id }) => !eligibleIds.has(id),
  );
  const included = eligible.filter(({ pet }) => selected.has(pet.id));
  const total = included.reduce((sum, { price }) => sum + price, 0);
  const options = [
    ...eligible,
    ...unavailable.map((pet) => ({ pet, price: undefined })),
  ];
  const { number } = WorkTimeApp.i18n;

  async function confirm() {
    const result = await action({
      kind: "startStudyBatch",
      bookings: included.map(({ pet }) => ({
        id: pet.id,
        ...studyBooking(pet, destination, save.coatSamples?.[pet.type] ?? 0),
      })),
    });
    if (result === "ok") onClose();
    return result;
  }

  return (
    <StudyDialog
      {...{ destination, dialogId, onClose }}
      className="zoo-ranch-study-batch"
      disabled={
        !included.length || unavailable.length > 0 || total > save.balance
      }
      onConfirm={confirm}
    >
      {(pending) => (
        <>
          <fieldset className="zoo-ranch-study-picker" disabled={pending}>
            <legend>{t("study.selectAnimals")}</legend>
            <ul className="zoo-ranch-study-options zoo-ranch-scroll">
              {options.map(({ pet, price }) => {
                const checked = selected.has(pet.id);
                return (
                  <li key={pet.id}>
                    <label className="zoo-ranch-study-option">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={
                          !checked &&
                          (price === undefined || price > save.balance)
                        }
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setSelected((previous) => {
                            const next = new Map(previous);
                            if (checked) next.set(pet.id, pet);
                            else next.delete(pet.id);
                            return next;
                          });
                        }}
                      />
                      <span
                        className="zoo-ranch-study-check"
                        aria-hidden="true"
                      />
                      <span
                        className="zoo-ranch-roster-avatar"
                        aria-hidden="true"
                      >
                        <CatalogCover type={pet.type} color={pet.color} />
                      </span>
                      <span className="zoo-ranch-study-option-info">
                        <span className="zoo-ranch-study-option-name">
                          <strong>{petLabel(pet.type, language)}</strong>{" "}
                          <span>{colorLabel(pet.color, language)}</span>
                        </span>
                        <span className="zoo-ranch-study-option-meta">
                          <span>{t(`sex.${pet.sex}`)}</span>{" "}
                          <span>{t(growthStageBySize[pet.size])}</span>
                        </span>
                        {price === undefined && (
                          <span className="zoo-ranch-study-option-meta">
                            {t("animalUnavailable")}
                          </span>
                        )}
                      </span>
                      {price !== undefined && (
                        <span className="zoo-ranch-study-option-price">
                          {price > 0 ? (
                            <>
                              <CoinIcon />
                              <span aria-hidden="true">{number(price)}</span>
                              <span className="summary-number-accessible">
                                {t("balance", { count: number(price) })}
                              </span>
                            </>
                          ) : (
                            t("study.free")
                          )}
                        </span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          {included.map(({ pet }) => {
            const details = (
              <StudyTripDetails
                {...{ pet, language, destination }}
                balance={save.balance}
                samples={save.coatSamples?.[pet.type] ?? 0}
                requirements={studyRequirements(pet, destination)}
              />
            );
            return included.length === 1 ? (
              <div key={pet.id}>{details}</div>
            ) : (
              <details key={pet.id} className="zoo-ranch-study-quote">
                <summary>{animalLabel(pet, language)}</summary>
                {details}
              </details>
            );
          })}
          <p className="zoo-ranch-study-total" aria-live="polite">
            {t("study.bookingTotal", {
              count: number(selected.size),
              price: number(total),
            })}
          </p>
          {total > save.balance && <p role="status">{t("insufficient")}</p>}
        </>
      )}
    </StudyDialog>
  );
}
