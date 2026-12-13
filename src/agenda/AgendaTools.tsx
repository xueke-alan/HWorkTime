import { useLanguage } from "../ApplicationTheme";
import Button from "antd/es/button";
import Input from "antd/es/input";
import {
  AgendaChoice,
  choices,
  statuses,
  CategoryFields,
  priorities,
} from "./AgendaProperties";

interface Filters {
  text: string;
  from: string;
  to: string;
  status: string;
  category: string;
  priority: string;
}
interface Action {
  kind: string;
  date: string;
  category: string;
  color: string;
  priority: string;
}
interface Props {
  search: Filters | null;
  action: Action | null;
  categories: [string, string][];
  matches: number;
  selected: number;
  disabled: boolean;
  update: (values: Partial<Filters>) => void;
  choose: (values: Partial<Action>) => void;
  apply: () => void;
  selectAll: () => void;
}
export function AgendaTools({
  search,
  action,
  categories,
  matches,
  selected,
  disabled,
  update,
  choose,
  apply,
  selectAll,
}: Props) {
  useLanguage();
  const t = (key: string, count?: number) =>
    WorkTimeApp.i18n.t("agenda." + key, count === undefined ? {} : { count });
  const all = { value: "", label: t("filterAll") };
  const invalid = !!(search?.from && search.to && search.from > search.to);
  const filterCount = search
    ? [
        search.from,
        search.to,
        search.status,
        search.priority,
        search.category,
      ].filter(Boolean).length
    : 0;
  return (
    <>
      {search && (
        <div className="agenda-control-grid agenda-search">
          <Input
            className="agenda-wide"
            id="agendaQuery"
            type="search"
            aria-label={t("searchHint")}
            placeholder={t("searchHint")}
            value={search.text}
            onChange={(event) => update({ text: event.target.value })}
          />
          <details className="agenda-wide">
            <summary>
              {t("filters")}
              {filterCount > 0 && (
                <span className="agenda-filter-count">{filterCount}</span>
              )}
            </summary>
            <div className="agenda-control-grid">
              {(["from", "to"] as const).map((key) => (
                <div className="field agenda-wide" key={key}>
                  <label htmlFor={"agenda-" + key}>{t(key)}</label>
                  <Input
                    type="date"
                    id={"agenda-" + key}
                    value={search[key]}
                    onChange={(event) => update({ [key]: event.target.value })}
                  />
                </div>
              ))}
              <AgendaChoice
                label="status"
                value={search.status}
                options={[
                  all,
                  ...statuses.map(([value, key]) => ({ value, label: t(key) })),
                ]}
                onChange={(status) => update({ status })}
              />
              <AgendaChoice
                label="priority"
                value={search.priority}
                options={[all, ...choices(priorities)]}
                onChange={(priority) => update({ priority })}
              />
              <AgendaChoice
                label="category"
                wide
                value={search.category}
                options={[
                  all,
                  { value: " ", label: t("noCategory") },
                  ...categories.map(([name]) => ({ value: name, label: name })),
                ]}
                onChange={(category) => update({ category })}
              />
            </div>
          </details>
          {invalid && (
            <small role="alert" className="agenda-wide">
              {t("invalidRange")}
            </small>
          )}
          <span role="status">{t("eventCount", matches)}</span>
          <Button
            type="link"
            htmlType="button"
            disabled={!filterCount && !search.text}
            onClick={() =>
              update({
                text: "",
                from: "",
                to: "",
                status: "",
                priority: "",
                category: "",
              })
            }
          >
            {t("resetFilters")}
          </Button>
        </div>
      )}
      {action && (
        <fieldset className="agenda-control-grid" disabled={disabled}>
          <Button htmlType="button" disabled={!matches} onClick={selectAll}>
            {t(selected && selected === matches ? "deselect" : "selectAll")}
          </Button>
          <span role="status">{t("selectedCount", selected)}</span>
          <AgendaChoice
            label="moreActions"
            wide
            value={action.kind}
            options={choices([
              "statusCompleted",
              "move",
              "setCategory",
              "setPriority",
              "delete",
            ])}
            onChange={(kind) => choose({ kind })}
          />
          {action.kind === "move" && (
            <Input
              className="agenda-wide"
              type="date"
              aria-label={t("move")}
              value={action.date}
              onChange={(event) => choose({ date: event.target.value })}
            />
          )}
          {action.kind === "setPriority" && (
            <AgendaChoice
              label="priority"
              wide
              value={action.priority}
              options={choices(priorities)}
              onChange={(priority) => choose({ priority })}
            />
          )}
          {action.kind === "setCategory" && (
            <div className="agenda-wide">
              <CategoryFields
                categories={categories}
                category={action.category}
                color={action.color}
                change={(category, color) => choose({ category, color })}
              />
            </div>
          )}
          <Button
            className="agenda-apply agenda-wide"
            type="primary"
            danger={action.kind === "delete"}
            htmlType="button"
            disabled={!selected || (action.kind === "move" && !action.date)}
            onClick={apply}
          >
            {t("apply")}
          </Button>
        </fieldset>
      )}
    </>
  );
}
