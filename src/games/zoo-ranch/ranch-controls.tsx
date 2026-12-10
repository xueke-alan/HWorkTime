import { useEffect, useId, useState, type ComponentPropsWithRef } from "react";
import {
  catalog,
  colorLabel,
  petLabel,
} from "../../workspace/top-pets/pet-catalog";
import type {
  RanchAction,
  RanchAnimal,
  RanchResult,
} from "../../workspace/top-pets/ranch-rules";
import {
  isDrawbackTrait,
  traitRarity,
  type RanchSex,
  type RanchTrait,
} from "../../workspace/top-pets/ranch-traits";
import coverAtlas from "./catalog-covers.json";

export const t = (key: string, values?: Record<string, string | number>) =>
  WorkTimeApp.i18n.t(`games.zooRanch.${key}`, values);

export type RanchDispatch = (
  command: RanchAction,
) => Promise<RanchResult | "failed">;

export function Button({
  className,
  ...props
}: ComponentPropsWithRef<"button">) {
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

export function CoinIcon() {
  return <span className="zoo-ranch-coin-icon" aria-hidden="true" />;
}

export function CatalogCover({
  type,
  color,
}: Pick<RanchAnimal, "type" | "color">) {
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

export function UpgradePrice({ price }: { price: number }) {
  return (
    <span className="zoo-ranch-shop-price" aria-hidden="true">
      <CoinIcon />×{WorkTimeApp.i18n.number(price)}
    </span>
  );
}

function traitDetails(trait: RanchTrait, rarity = traitRarity(trait)) {
  const effect = t(`traitEffect.${trait}`);
  return rarity ? `${t(`benefitRarity.${rarity}`)} · ${effect}` : effect;
}

export function StudyTraitButton({ trait }: { trait: RanchTrait }) {
  const detailId = useId();
  return (
    <span className="zoo-ranch-study-return-trait">
      <Button
        aria-describedby={detailId}
        onClick={(event) => event.currentTarget.focus()}
      >
        {t(`trait.${trait}`)}
      </Button>
      <span
        id={detailId}
        role="tooltip"
        className="zoo-ranch-study-trait-tooltip"
      >
        {traitDetails(trait)}
      </span>
    </span>
  );
}

export function TraitList({
  traits,
  studyTrait,
}: {
  traits: readonly RanchTrait[];
  studyTrait?: { label: string; effect: string };
}) {
  if (!traits.length && !studyTrait) return null;
  return (
    <ul className="zoo-ranch-traits" aria-label={t("traits")}>
      {traits.map((trait) => {
        const rarity = traitRarity(trait);
        return (
          <li
            key={trait}
            data-benefit-rarity={rarity}
            className={
              isDrawbackTrait(trait) ? "zoo-ranch-trait-drawback" : undefined
            }
          >
            <strong title={traitDetails(trait, rarity)}>
              {t(`trait.${trait}`)}
            </strong>
          </li>
        );
      })}
      {studyTrait && (
        <li className="zoo-ranch-study-trait">
          <strong title={studyTrait.effect}>{studyTrait.label}</strong>
        </li>
      )}
    </ul>
  );
}

export const sexSymbol = { female: "♀", male: "♂" };

export function SexBadge({ sex }: { sex: RanchSex }) {
  return (
    <span
      className="zoo-ranch-sex"
      data-sex={sex}
      role="img"
      aria-label={t(`sex.${sex}`)}
    >
      {sexSymbol[sex]}
    </span>
  );
}

export function animalLabel(
  pet: Pick<RanchAnimal, "type" | "color">,
  language: string,
) {
  return [petLabel(pet.type, language), colorLabel(pet.color, language)].join(
    " · ",
  );
}

export function ranchCountdown(remaining: number) {
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function useRanchClock(active: boolean) {
  const [, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [active]);
  return Date.now();
}
