import { useCallback, useLayoutEffect, useRef } from "react";
import Btn from "../../components/Btn";
import { useLanguage } from "../../ApplicationTheme";
import { keyOf, statusOf, visibleLevels } from "./model";
import { fitGridWidth, gridTrackWidth } from "./layout";
import type {
  LevelEntry,
  LevelCategoryGroup,
  PickerAction,
  PickerData,
  PickerField,
  GameSetupOptions,
} from "./types";

const t = (key: string) => WorkTimeApp.i18n.t("games.levelStatus." + key);
const copy = (key: string) => WorkTimeApp.i18n.t("games.levelPicker." + key);
function Icon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="game-level-picker-icon"
    >
      <use href={"#icon-" + name} />
    </svg>
  );
}
function Preview({
  entry,
  mount,
  active,
}: {
  entry: LevelEntry;
  mount: PickerData["mountPreview"];
  active: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!active || !mount || !entry.previewKey) return;
    let valid = true;
    let cleanup: void | (() => void);
    const canvas = ref.current!;
    const key = entry.previewKey;
    Promise.resolve()
      .then(() => (valid ? mount(canvas, key, () => valid) : undefined))
      .then((release) => {
        if (!valid) release?.();
        else cleanup = release;
      })
      .catch(() => {
        /* A failed decoration never blocks selecting a level. */
      });
    return () => {
      valid = false;
      cleanup?.();
    };
  }, [entry.previewKey, mount, active]);
  return (
    <span className="game-level-picker-preview">
      <canvas ref={ref} width={640} height={360} aria-hidden="true" />
    </span>
  );
}
export interface PickerViewProps {
  data: PickerData;
  id: string;
  pending: ReadonlySet<string>;
  error: string;
  active?: boolean;
  setup?: Pick<GameSetupOptions, "actionAttribute" | "returnControlId">;
  historyHost?: HTMLElement;
  run(
    key: string,
    action: (valid: () => boolean) => void | Promise<void>,
  ): void;
}
export function LevelPicker({
  data,
  id,
  pending,
  error,
  run,
  active = true,
  setup,
  historyHost,
}: PickerViewProps) {
  useLanguage();
  const mainRef = useRef<HTMLDivElement>(null);
  const attachHistory = useCallback(
    (slot: HTMLDivElement | null) => {
      if (slot && historyHost) slot.append(historyHost);
    },
    [historyHost],
  );
  useLayoutEffect(() => {
    if (setup) return;
    const main = mainRef.current;
    const entries = main?.querySelector<HTMLElement>(
      ".game-level-picker-entries",
    );
    if (!main || !entries) return;
    const grid = entries.querySelector<HTMLElement>(".game-level-picker-grid");
    const sync = () => {
      const page = main.closest<HTMLElement>(".game-level-picker");
      // Leave one CSS pixel for rounded native-gutter widths at browser zoom.
      const scrollbar =
        Math.max(0, entries.offsetWidth - entries.clientWidth) + 1 + "px";
      if (
        page &&
        page.style.getPropertyValue("--level-picker-scrollbar-width") !==
          scrollbar
      )
        page.style.setProperty("--level-picker-scrollbar-width", scrollbar);
      const style = getComputedStyle(entries);
      const width =
        (grid ? gridTrackWidth(getComputedStyle(grid)) : undefined) ??
        fitGridWidth(
          entries.clientWidth -
            Number.parseFloat(style.paddingLeft) -
            Number.parseFloat(style.paddingRight),
          Number.parseFloat(
            style.getPropertyValue("--level-picker-card-width"),
          ),
          Number.parseFloat(style.getPropertyValue("--level-picker-grid-gap")),
        );
      const value = width ? width + "px" : "";
      const property = "--level-picker-content-width";
      if (entries.style.getPropertyValue(property) === value) return;
      // The outgoing pane keeps the measured width when it is cloned.
      for (const node of [main, entries]) {
        if (value) node.style.setProperty(property, value);
        else node.style.removeProperty(property);
      }
    };
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(entries);
    if (grid) observer.observe(grid);
    return () => observer.disconnect();
  }, [data, active, setup]);
  const selectedCategory = data.categories?.find(
    (category) => keyOf(category.id) === keyOf(data.selectedCategoryId),
  );
  const sections = data.sections ?? [{ id: "levels", kind: "levels" as const }];
  const contentTitle =
    sections.length === 1 && sections[0].title
      ? sections[0].title
      : selectedCategory?.description ||
        selectedCategory?.label ||
        copy("levels");
  const levelCount = (data.levels ?? []).filter(
    (level) =>
      level.categoryId == null ||
      keyOf(level.categoryId) === keyOf(data.selectedCategoryId),
  ).length;
  const control = (
    value: string | undefined,
    attribute = setup?.actionAttribute,
  ) => (value && attribute ? { [attribute]: value } : {});
  const actions = (items: PickerAction[] = [], label?: string) => (
    <div
      className="game-level-picker-actions"
      role={label ? "group" : undefined}
      aria-label={label}
    >
      {label && <span className="game-level-picker-group-label">{label}</span>}
      {items.map((action) => (
        <Btn
          key={action.id}
          {...control(action.id)}
          data-picker-action={action.id}
          autoInsertSpace={false}
          layout={setup ? "content" : undefined}
          className="game-level-picker-action"
          disabled={action.disabled || pending.has(action.id)}
          loading={pending.has(action.id)}
          pressed={action.pressed}
          onClick={(event) =>
            run(action.id, (valid) => action.run(event.currentTarget, valid))
          }
        >
          {setup ? (
            <span className="game-level-picker-action-content">
              {(action.mark || action.decorate) && (
                <span
                  className="game-level-picker-mark"
                  aria-hidden="true"
                  ref={(host) => {
                    if (host && action.decorate && !host.firstChild)
                      action.decorate(host);
                  }}
                >
                  {action.mark}
                </span>
              )}
              <span>{action.label}</span>
              {action.description && (
                <span className="game-level-picker-action-description">
                  {action.description}
                </span>
              )}
              {action.detail && (
                <span className="game-level-picker-action-detail">
                  {action.detail}
                </span>
              )}
            </span>
          ) : (
            action.label
          )}
        </Btn>
      ))}
    </div>
  );
  const fields = (items: PickerField[] = [], sectionId: string) =>
    items.map((field) => {
      const fieldId = id + "-" + sectionId + "-" + field.id;
      if (field.kind === "checkbox")
        return (
          <div key={field.id} className="game-level-picker-checkbox">
            <label>
              <input
                {...control(field.id, field.controlAttribute)}
                type="checkbox"
                checked={field.value}
                aria-describedby={field.description ? fieldId : undefined}
                onChange={(event) => {
                  const value = event.currentTarget.checked;
                  run(fieldId, () => field.onChange(value));
                }}
              />
              {field.label}
            </label>
            {field.description && <p id={fieldId}>{field.description}</p>}
          </div>
        );
      return (
        <fieldset
          key={field.id}
          className="game-level-picker-field"
          data-picker-field={field.id}
        >
          <legend>{field.label}</legend>
          {field.kind === "select" ? (
            <select
              aria-label={field.label}
              value={keyOf(field.value)}
              onChange={(event) => {
                const value = field.options.find(
                  (option) => keyOf(option.value) === event.target.value,
                )?.value;
                if (value != null) run(fieldId, () => field.onChange(value));
              }}
            >
              {field.options.map((option) => (
                <option key={keyOf(option.value)} value={keyOf(option.value)}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : (
            <div className="game-level-picker-choices">
              {field.options.map((option) => (
                <Btn
                  key={keyOf(option.value)}
                  {...control(
                    option.id ?? keyOf(option.value),
                    field.controlAttribute,
                  )}
                  autoInsertSpace={false}
                  className="game-level-picker-action"
                  pressed={keyOf(option.value) === keyOf(field.value)}
                  onClick={() =>
                    run(fieldId, () => field.onChange(option.value))
                  }
                >
                  {option.label}
                  {option.description && (
                    <span className="game-level-picker-description">
                      {option.description}
                    </span>
                  )}
                </Btn>
              ))}
            </div>
          )}
        </fieldset>
      );
    });
  const cards = (sectionId?: string, kind = data.cardKind ?? "standard") => {
    const entries = visibleLevels(data, sectionId);
    return entries.length ? (
      <div className="game-level-picker-grid" data-card-kind={kind}>
        {entries.map((entry) => {
          const status = statusOf(entry);
          const subtitle = entry.title?.trim() || entry.description?.trim();
          const current =
            !entry.locked && keyOf(data.currentLevelId) === keyOf(entry.id);
          const label = [
            entry.label ||
              [
                String(entry.number).padStart(2, "0"),
                entry.title,
                entry.description,
              ]
                .filter(Boolean)
                .join(" · "),
            t(status),
            entry.bestTime?.label,
            current ? WorkTimeApp.i18n.t("games.levelPicker.current") : "",
            entry.hasDraft && status === "complete" ? t("draft") : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Btn
              key={keyOf(entry.id)}
              layout="content"
              autoInsertSpace={false}
              className="game-level-picker-card"
              data-level-id={keyOf(entry.id)}
              data-level-status={status}
              data-has-subtitle={!!subtitle}
              aria-current={current ? "step" : undefined}
              aria-label={label}
              title={label}
              disabled={entry.locked || pending.has("level:" + keyOf(entry.id))}
              onClick={(event) =>
                run("level:" + keyOf(entry.id), (valid) =>
                  data.onSelectLevel?.(entry.id, event.currentTarget, valid),
                )
              }
            >
              <span className="game-level-picker-card-content">
                <span
                  className="game-level-picker-card-status"
                  aria-hidden="true"
                >
                  <span
                    className="game-level-picker-draft"
                    data-visible={!!entry.hasDraft && status === "complete"}
                  >
                    {entry.hasDraft && status === "complete" && (
                      <Icon name="play-arrow" />
                    )}
                  </span>
                  <span className="game-level-picker-badge" data-state={status}>
                    {entry.locked ? (
                      <Icon name="lock" />
                    ) : entry.stars ? (
                      "★".repeat(entry.stars)
                    ) : status === "complete" ? (
                      <Icon name="check" />
                    ) : status === "draft" ? (
                      <Icon name="play-arrow" />
                    ) : null}
                  </span>
                  {entry.bestTime && (
                    <span className="game-level-picker-best-time">
                      {entry.bestTime.text}
                    </span>
                  )}
                </span>
                <span className="game-level-picker-card-main">
                  {kind === "preview" && (
                    <Preview
                      entry={entry}
                      mount={data.mountPreview}
                      active={active}
                    />
                  )}
                  <span className="game-level-picker-number">
                    {String(entry.number).padStart(2, "0")}
                  </span>
                  {subtitle && (
                    <span className="game-level-picker-name">{subtitle}</span>
                  )}
                </span>
                <span
                  className="game-level-picker-card-footer"
                  aria-hidden="true"
                >
                  {current && (
                    <span className="game-level-picker-current">
                      <Icon name="play-arrow" />
                      <span>{copy("playing")}</span>
                    </span>
                  )}
                </span>
              </span>
            </Btn>
          );
        })}
      </div>
    ) : (
      <p className="game-level-picker-empty">
        {data.emptyText || WorkTimeApp.i18n.t("games.levelPicker.empty")}
      </p>
    );
  };
  const groups: LevelCategoryGroup[] = data.categoryGroups?.length
    ? data.categoryGroups
    : [{ id: "" }];
  const header = (
    <header className="game-level-picker-header">
      <div className="game-level-picker-heading">
        <h3 id={id + "-title"}>{data.title || t("choose")}</h3>
      </div>
      {data.onReturn && (
        <Btn
          {...control(setup?.returnControlId)}
          className="game-level-picker-back"
          icon={<Icon name="chevron-left" />}
          autoInsertSpace={false}
          onClick={() => run("return", () => data.onReturn?.())}
        >
          {data.returnLabel ?? t("returnGame")}
        </Btn>
      )}
      {!!data.actions?.length && (
        <div className="game-level-picker-header-tools">
          {actions(data.actions)}
        </div>
      )}
    </header>
  );
  return (
    <>
      <div
        className="game-level-picker-body"
        data-has-categories={!!data.categories?.length}
      >
        {setup && header}
        {!!data.categories?.length && (
          <nav
            className="game-level-picker-categories"
            aria-labelledby={id + "-title"}
          >
            {groups.map((group) => (
              <section
                key={group.id}
                className="game-level-picker-category-group"
                data-category-group={group.id || undefined}
              >
                {"label" in group && group.label && <h4>{group.label}</h4>}
                <div className="game-level-picker-category-grid">
                  {data.categories
                    ?.filter(
                      (category) => (category.groupId ?? "") === group.id,
                    )
                    .map((category) => (
                      <Btn
                        key={keyOf(category.id)}
                        {...control(category.controlId ?? keyOf(category.id))}
                        layout="content"
                        autoInsertSpace={false}
                        className="game-level-picker-category"
                        title={[category.label, category.description]
                          .filter(Boolean)
                          .join(" · ")}
                        data-category-id={keyOf(category.id)}
                        aria-controls={id + "-entries"}
                        pressed={
                          keyOf(category.id) === keyOf(data.selectedCategoryId)
                        }
                        onClick={(event) => {
                          const source = event.currentTarget;
                          if (category.run)
                            run("category", (valid) =>
                              category.run?.(source, valid),
                            );
                          else if (
                            keyOf(category.id) !==
                            keyOf(data.selectedCategoryId)
                          )
                            run("category", () =>
                              data.onCategoryChange?.(category.id),
                            );
                        }}
                      >
                        <span className="game-level-picker-category-content">
                          <span className="game-level-picker-name">
                            {category.label}
                          </span>
                          {category.description && (
                            <span className="game-level-picker-description">
                              {category.description}
                            </span>
                          )}
                          {category.progress && (
                            <span className="game-level-picker-category-progress">
                              {category.progress.completed} /{" "}
                              {category.progress.total}
                            </span>
                          )}
                        </span>
                      </Btn>
                    ))}
                </div>
                {group.separatorAfter && (
                  <hr className="game-level-picker-category-separator" />
                )}
              </section>
            ))}
            {historyHost && (
              <div
                ref={attachHistory}
                className="game-level-picker-history-slot"
              />
            )}
          </nav>
        )}
        <div ref={mainRef} className="game-level-picker-main">
          {!setup && header}
          <div id={id + "-entries"} className="game-level-picker-entries">
            {setup ? (
              (selectedCategory || data.introduction) && (
                <div className="game-level-picker-pane-heading">
                  {selectedCategory && <h4>{selectedCategory.label}</h4>}
                  {data.introduction && <p>{data.introduction}</p>}
                </div>
              )
            ) : (
              <div className="game-level-picker-pane-heading">
                <h4>{contentTitle}</h4>
                <p>
                  {selectedCategory?.description
                    ? selectedCategory.label + " · "
                    : ""}
                  {levelCount
                    ? WorkTimeApp.i18n.t("games.levelPicker.levelCount", {
                        count: levelCount,
                      })
                    : copy("settingsHint")}
                </p>
                {selectedCategory?.summary && (
                  <p className="game-level-picker-category-summary">
                    {selectedCategory.summary}
                  </p>
                )}
              </div>
            )}
            {sections.map((section) => (
              <section
                key={section.id}
                className="game-level-picker-section"
                data-level-section={section.id}
              >
                {section.title && (setup || section.title !== contentTitle) && (
                  <h4>{section.title}</h4>
                )}
                {section.description && <p>{section.description}</p>}
                {fields(section.fields, section.id)}
                {actions(section.actions, section.actionLabel)}
                {section.content && (
                  <div
                    ref={(host) => {
                      if (
                        host &&
                        section.content &&
                        section.content.parentNode !== host
                      )
                        host.append(section.content);
                    }}
                  />
                )}
                {section.details?.map((detail) => (
                  <details
                    key={detail.id}
                    className="game-level-picker-disclosure"
                  >
                    <summary>{detail.title}</summary>
                    {detail.paragraphs.map((paragraph, i) => (
                      <p key={i}>{paragraph}</p>
                    ))}
                  </details>
                ))}
                {section.link && (
                  <a href={section.link.href} target="_blank" rel="noopener">
                    {section.link.label}
                  </a>
                )}
                {section.kind !== "settings" &&
                  cards(
                    section.id === "levels" ? undefined : section.id,
                    section.cardKind,
                  )}
              </section>
            ))}
            {(data.notice || error) && (
              <p className="game-level-picker-notice" role="status">
                {error || data.notice}
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
