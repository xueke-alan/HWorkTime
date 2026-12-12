import Button from "antd/es/button";
import Btn from "../components/Btn";
import { useLanguage } from "../ApplicationTheme";
import { CaretRightIcon } from "../tabler-icons";
interface Item {
  id: string;
  title: string;
  status: string;
  note: string;
  time: string;
  statusLabel: string;
}
export function AgendaList({
  items,
  disabled,
  openOnly,
}: {
  items: Item[];
  disabled: boolean;
  openOnly: boolean;
}) {
  useLanguage();
  const t = (key: string) => WorkTimeApp.i18n.t("agenda." + key);
  if (!items.length)
    return (
      <div className="agenda-empty" role="listitem">
        <svg className="ui-icon" aria-hidden="true">
          <use href="#icon-event-note" />
        </svg>
        <p>{t(openOnly ? "pendingEmpty" : "empty")}</p>
      </div>
    );
  return items.map((item) => (
    <div
      key={item.id}
      role="listitem"
      data-status={item.status}
      className={
        "agenda-item" + (item.status === "completed" ? " is-complete" : "")
      }
    >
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
              href={item.status === "completed" ? "#icon-check" : "#icon-close"}
            />
          </svg>
        ) : null}
      </button>
      <button
        data-ui="button"
        className="agenda-item-copy"
        type="button"
        data-agenda-edit={item.id}
        disabled={disabled}
      >
        <small>
          <span>{item.time}</span>
          <span>{item.statusLabel}</span>
        </small>
        <strong>{item.title}</strong>
        {item.note && <span className="agenda-note">{item.note}</span>}
      </button>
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
    </div>
  ));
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
