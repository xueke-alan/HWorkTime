import Button from "antd/es/button";
import Btn from "../components/Btn";
import { useLanguage } from "../ApplicationTheme";
import { CaretRightIcon } from "../tabler-icons";
import ToolbarSegmented from "../workspace/ToolbarSegmented";

export function AgendaToolbar({
  all,
  pending,
  openOnly,
  searching,
  selecting,
  showMulti,
  canSelect,
  filter,
}: {
  all: string;
  pending: string;
  openOnly: boolean;
  searching: boolean;
  selecting: boolean;
  showMulti: boolean;
  canSelect: boolean;
  filter: (open: boolean) => void;
}) {
  useLanguage();
  const t = (key: string) => WorkTimeApp.i18n.t("agenda." + key);
  return (
    <>
      {selecting || searching ? (
        <Button
          type="text"
          data-agenda-tool={selecting ? "multi" : "search"}
          icon={
            <svg className="ui-icon" aria-hidden="true">
              <use href="#icon-chevron-left" />
            </svg>
          }
        >
          {t(selecting && searching ? "backToSearch" : "backToDay")}
        </Button>
      ) : (
        <ToolbarSegmented
          name="agendaFilter"
          aria-label={t("filters")}
          aria-controls="agendaList"
          value={openOnly ? "open" : "all"}
          options={["all", "open"].map((value) => ({
            value,
            label: (
              <span className="agenda-filter-label">
                {t(value === "all" ? "filterAll" : "filterOpen")}
                <span className="agenda-filter-count">
                  {value === "all" ? all : pending}
                </span>
              </span>
            ),
          }))}
          onChange={(value) => filter(value === "open")}
        />
      )}
      {!selecting && (
        <>
          {!searching && (
            <Button
              className="icon-only"
              data-agenda-tool="search"
              aria-controls="agendaTools"
              aria-label={t("search")}
              data-hint-text={t("search")}
              icon={
                <svg className="ui-icon" aria-hidden="true">
                  <use href="#icon-search" />
                </svg>
              }
            />
          )}
          {showMulti && (
            <Button
              disabled={!canSelect}
              className="icon-only"
              data-agenda-tool="multi"
              aria-controls="agendaTools"
              aria-label={t("multi")}
              data-hint-text={t("multi")}
              icon={
                <svg className="ui-icon" aria-hidden="true">
                  <use href="#icon-checks" />
                </svg>
              }
            />
          )}
        </>
      )}
    </>
  );
}

interface Item {
  id: string;
  title: string;
  status: string;
  note: string;
  category?: string;
  color?: string;
  priority?: string;
  series?: object;
  time: string;
  statusLabel: string;
}
export function AgendaList({
  items,
  hasEntries,
  disabled,
  openOnly,
  searching,
  selection,
  toggle,
  more,
}: {
  hasEntries: boolean;
  searching?: boolean;
  selection?: Set<string> | null;
  toggle?: (id: string) => void;
  more?: (() => void) | null;
  items: Item[];
  disabled: boolean;
  openOnly: boolean;
}) {
  useLanguage();
  const t = (key: string) => WorkTimeApp.i18n.t("agenda." + key);
  if (!items.length) {
    return (
      <div className="agenda-empty notification-empty" role="listitem">
        <svg
          className="notification-empty-icon"
          viewBox="0 0 64 64"
          aria-hidden="true"
        >
          <use
            href={
              searching
                ? "#icon-search"
                : openOnly
                  ? "#icon-checks"
                  : "#icon-event-note"
            }
            x="8"
            y="8"
            width="48"
            height="48"
          />
        </svg>
        <p className="notification-empty-title">
          {t(searching ? "noMatches" : openOnly ? "pendingEmpty" : "empty")}
        </p>
        {!searching && openOnly && hasEntries && (
          <Button type="link" data-agenda-filter="all">
            {t("backToDay")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <>
      {items.map((item) => (
        <div
          key={item.id}
          role="listitem"
          data-status={item.status}
          className={
            "agenda-item" +
            (selection ? " is-selecting" : "") +
            (item.status === "completed" ? " is-complete" : "")
          }
        >
          {selection ? (
            <input
              type="checkbox"
              aria-label={item.title}
              checked={selection.has(item.id)}
              disabled={disabled}
              onChange={() => toggle?.(item.id)}
            />
          ) : (
            <button
              data-ui="button"
              className="agenda-complete"
              type="button"
              data-agenda-status={item.id}
              data-status={item.status}
              aria-haspopup="menu"
              aria-controls="agendaStatusMenu"
              aria-expanded={false}
              data-hint-text={item.statusLabel}
              disabled={disabled}
              aria-label={
                t("changeStatus") + ": " + item.statusLabel + " · " + item.title
              }
            >
              {item.status === "completed" || item.status === "cancelled" ? (
                <svg className="ui-icon" aria-hidden="true">
                  <use
                    href={
                      item.status === "completed"
                        ? "#icon-check"
                        : "#icon-close"
                    }
                  />
                </svg>
              ) : null}
            </button>
          )}
          <button
            data-ui="button"
            className="agenda-item-copy"
            type="button"
            onClick={selection ? () => toggle?.(item.id) : undefined}
            data-agenda-edit={selection ? undefined : item.id}
            disabled={disabled}
          >
            <strong>{item.title}</strong>
            <small>
              <span>{item.time}</span>
              <span>{item.statusLabel}</span>
            </small>
            {(item.category ||
              item.series ||
              (item.priority && item.priority !== "normal")) && (
              <span className="agenda-metadata">
                {item.category && (
                  <span>
                    <i style={{ backgroundColor: item.color }} />
                    {item.category}
                  </span>
                )}
                {item.priority && item.priority !== "normal" && (
                  <span data-priority={item.priority}>{t(item.priority)}</span>
                )}
                {item.series && <span>{t("repeat")}</span>}
              </span>
            )}
            {item.note && <span className="agenda-note">{item.note}</span>}
          </button>
          {!selection && (
            <button
              data-ui="button"
              className="agenda-item-more"
              type="button"
              data-agenda-more={item.id}
              aria-haspopup="menu"
              aria-controls="agendaItemMenu"
              aria-expanded={false}
              aria-label={t("moreActions") + " · " + item.title}
              data-hint-text={t("moreActions")}
              disabled={disabled}
            >
              <svg className="ui-icon" aria-hidden="true">
                <use href="#icon-more-horiz" />
              </svg>
            </button>
          )}
        </div>
      ))}
      {more && (
        <button type="button" onClick={more}>
          {t("moreResults")}
        </button>
      )}
    </>
  );
}
interface OverviewGroup {
  key: "overdue" | "today" | "upcoming";
  count: number;
  expanded: boolean;
  items: { id: string; title: string; time: string }[];
}
export function AgendaOverview({ groups }: { groups: OverviewGroup[] }) {
  useLanguage();
  const t = (key: string, count?: number) =>
    WorkTimeApp.i18n.t(
      "agenda." + key,
      count === undefined ? {} : { count: String(count) },
    );
  return (
    <>
      <h2 data-left-motion-row="">{t("pendingOverview")}</h2>
      {!groups.length && (
        <p className="agenda-overview-empty" data-left-motion-row="">
          {t("pendingEmpty")}
        </p>
      )}
      {groups.map((group) => (
        <section
          key={group.key}
          className={"agenda-overview-section agenda-overview-" + group.key}
          aria-labelledby={"agenda-overview-heading-" + group.key}
          data-left-motion-row=""
        >
          <h3 id={"agenda-overview-heading-" + group.key}>
            <span>{t(group.key)}</span>
            <span className="agenda-count">{group.count}</span>
          </h3>
          <ul
            id={"agenda-overview-items-" + group.key}
            className="agenda-overview-items"
            role="list"
          >
            {group.items.map((item) => (
              <li key={item.id}>
                <Button
                  data-ui="button"
                  className="agenda-summary-link"
                  data-agenda-jump={item.id}
                >
                  <span>{item.title}</span>
                  <small>{item.time}</small>
                  <CaretRightIcon size={16} />
                </Button>
              </li>
            ))}
          </ul>
          {group.count > 3 && (
            <Btn
              data-ui="button"
              className="ui-button agenda-expand"
              data-agenda-expand={group.key}
              aria-controls={"agenda-overview-items-" + group.key}
              aria-expanded={group.expanded}
            >
              {t(group.expanded ? "showLess" : "showAll", group.count)}
            </Btn>
          )}
        </section>
      ))}
    </>
  );
}
