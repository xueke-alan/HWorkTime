import { useId } from "react";
import Select, { type SelectOption } from "../components/Select";
import NumberInput from "../components/NumberInput";
import Input from "antd/es/input";
import Radio from "antd/es/radio";
import Button from "antd/es/button";
import type { Draft, RepeatRule } from "./mount";
const t = (key: string) => WorkTimeApp.i18n.t("agenda." + key);
export const priorities = ["urgent", "high", "normal", "low"];
export const statuses = [
  ["pending", "statusPending"],
  ["in-progress", "statusInProgress"],
  ["completed", "statusCompleted"],
  ["cancelled", "statusCancelled"],
] as const;
export const choices = (keys: string[]) =>
  keys.map((value) => ({ value, label: t(value) }));
export function AgendaChoice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
  wide,
}: {
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  wide?: boolean;
}) {
  const control = useId();
  return (
    <div className={wide ? "field agenda-wide" : "field"}>
      <label htmlFor={control}>{t(label)}</label>
      <Select<T>
        id={control}
        aria-label={t(label)}
        value={value}
        options={options}
        disabled={disabled}
        onChange={(next) => {
          if (next !== undefined) onChange(next);
        }}
      />
    </div>
  );
}
export function CategoryFields({
  categories,
  category,
  color,
  change,
}: {
  categories: [string, string][];
  category: string;
  color: string;
  change: (name: string, color: string) => void;
}) {
  const id = useId();
  return (
    <div className="agenda-category-fields agenda-wide">
      <div className="field">
        <label htmlFor={id + "-name"}>{t("category")}</label>
        <Input
          id={id + "-name"}
          type="text"
          list={id}
          maxLength={32}
          placeholder={t("noCategory")}
          value={category}
          onChange={(event) => {
            const name = event.target.value;
            change(
              name,
              categories.find(([label]) => label === name)?.[1] ?? color,
            );
          }}
        />
      </div>
      <datalist id={id}>
        {categories.map(([name]) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <input
        type="color"
        aria-label={t("color")}
        title={t("color")}
        value={color}
        disabled={!category.trim()}
        onChange={(event) => change(category, event.target.value)}
      />
    </div>
  );
}
export function AgendaProperties({
  draft,
  change,
  categories,
  series,
  date,
}: {
  draft: Draft;
  change: (patch: Partial<Draft>) => void;
  categories: [string, string][];
  series: boolean;
  date: string;
}) {
  const rule = draft.repeat;
  const weekday = new Date(date + "T12:00:00").getDay();
  const days = [1, 2, 3, 4, 5, 6, 0];
  const dayName = (day: number) =>
    new Intl.DateTimeFormat(WorkTimeApp.i18n.locale, {
      weekday: "short",
    }).format(new Date(2024, 0, 7 + day));
  const patch = (values: Partial<RepeatRule>) =>
    change({ repeat: { ...rule!, ...values } });
  const locked = series && draft.scope === "one";
  const existing = categories.find(([name]) => name === draft.category.trim());
  return (
    <div className="agenda-control-grid">
      <fieldset className="agenda-wide agenda-status-field">
        <legend>{t("status")}</legend>
        <Radio.Group
          id="agendaItemStatus"
          name="agendaStatus"
          className="agenda-status-input"
          data-status={draft.status}
          value={draft.status}
          onChange={(event) => change({ status: event.target.value })}
        >
          {statuses.map(([value, key]) => (
            <Radio.Button key={value} value={value}>
              {t(key)}
            </Radio.Button>
          ))}
        </Radio.Group>
      </fieldset>
      <CategoryFields
        categories={categories}
        category={draft.category}
        color={draft.color}
        change={(category, color) =>
          change({ category, color, recolor: false })
        }
      />
      {existing && existing[1] !== draft.color && (
        <label className="agenda-wide agenda-inline-check">
          <input
            type="checkbox"
            checked={draft.recolor}
            onChange={(event) => change({ recolor: event.target.checked })}
          />
          {t("recolor")}
        </label>
      )}
      {series && (
        <AgendaChoice
          label="scope"
          wide
          value={draft.scope}
          options={[
            { value: "one", label: t("one") },
            { value: "future", label: t("future") },
            { value: "all", label: t("seriesAll") },
          ]}
          onChange={(scope) => change({ scope })}
        />
      )}
      <AgendaChoice
        label="priority"
        value={draft.priority}
        options={choices(priorities)}
        onChange={(priority) => change({ priority })}
      />
      <AgendaChoice<RepeatRule["mode"] | "">
        label="repeat"
        disabled={locked}
        value={rule?.mode ?? ""}
        options={[
          ...(!series ? [{ value: "" as const, label: t("once") }] : []),
          ...(
            [
              "daily",
              "workday",
              "weekly",
              "monthly",
              "ordinal",
              "yearly",
            ] as const
          ).map((value) => ({ value, label: t(value) })),
        ]}
        onChange={(mode) => {
          change({
            repeat: mode
              ? {
                  interval: 1,
                  days: [weekday],
                  weekday,
                  nth: Math.ceil(Number(date.slice(-2)) / 7),
                  count: 12,
                  until: "",
                  ...rule,
                  mode,
                }
              : null,
          });
        }}
      />
      {rule && !locked && (
        <>
          {rule.mode === "weekly" && (
            <div
              className="agenda-wide agenda-repeat-days"
              role="group"
              aria-label={t("weekdayChoice")}
            >
              {days.map((day) => (
                <Button
                  htmlType="button"
                  key={day}
                  aria-pressed={rule.days.includes(day)}
                  onClick={() =>
                    patch({
                      days: rule.days.includes(day)
                        ? rule.days.filter((value) => value !== day)
                        : [...rule.days, day],
                    })
                  }
                >
                  {dayName(day)}
                </Button>
              ))}
            </div>
          )}
          {rule.mode === "ordinal" && (
            <>
              <AgendaChoice
                label="nth"
                value={rule.nth}
                options={[1, 2, 3, 4, 5].map((value) => ({
                  value,
                  label: String(value),
                }))}
                onChange={(nth) => patch({ nth })}
              />
              <AgendaChoice
                label="weekdayChoice"
                value={rule.weekday}
                options={days.map((value) => ({
                  value,
                  label: dayName(value),
                }))}
                onChange={(weekday) => patch({ weekday })}
              />
            </>
          )}
          <div className="field">
            <label htmlFor="agendaInterval">{t("interval")}</label>
            <NumberInput
              id="agendaInterval"
              min={1}
              max={365}
              precision={0}
              required
              value={rule.interval || ""}
              onChange={(text) => patch({ interval: Number(text) })}
            />
          </div>
          <AgendaChoice
            label="ending"
            value={rule.until ? "until" : "times"}
            options={choices(["times", "until"])}
            onChange={(value) =>
              patch({ until: value === "until" ? date : "" })
            }
          />
          <div className="field agenda-wide">
            <label htmlFor="agendaRepeatEnd">
              {t(rule.until ? "until" : "times")}
            </label>
            {rule.until ? (
              <Input
                id="agendaRepeatEnd"
                type="date"
                required
                value={rule.until}
                onChange={(event) =>
                  patch({ until: event.target.value || date })
                }
              />
            ) : (
              <NumberInput
                id="agendaRepeatEnd"
                min={1}
                max={2000}
                precision={0}
                required
                value={rule.count || ""}
                onChange={(text) => patch({ count: Number(text) })}
              />
            )}
          </div>
          <small className="agenda-wide">{t("repeatHint")}</small>
        </>
      )}
    </div>
  );
}
