import Button from "antd/es/button";
import Input from "antd/es/input";
import Select from "antd/es/select";
import ToolbarSegmented from "../workspace/ToolbarSegmented";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, MagnifyingGlassIcon } from "../tabler-icons";

const t = (key: string) => WorkTimeApp.i18n.t("vocabulary." + key);
interface Entry {
  id: string;
  word: string;
  books: string[];
}
type Play = (entry: Entry) => void;
export interface BooksProps {
  book: string | null;
  current: string;
  entries: Entry[];
  disabled: boolean;
  initialQuery: string;
  initialScroll: number;
  summaries: Record<string, string>;
  distribution: Record<string, number>;
  counts: Record<string, string>;
  estimate: string;
  dailyTotal: number;
  mode: string;
  random: boolean;
  update: (key: string, value: number | string) => void | Promise<unknown>;
  remember: (query: string) => void;
  hasAudio: (entry: Entry) => boolean;
  play: Play;
  openWord: (entry: Entry, scroll: number) => void;
  openBook: (book: string) => void;
  back: () => void;
  useBook: (id: string) => void;
}
const titles = ["daily", "cet6", "kaoyan", "toefl", "ielts"];
function Cover({ book }: { book: string }) {
  const index = titles.indexOf(book);
  return (
    <span
      className="vocabulary-book-cover"
      data-color={index}
      aria-hidden="true"
    >
      <small>ENGLISH</small>
      <strong>{book === "daily" ? "Aa" : book.toUpperCase()}</strong>
      <span>{String(index + 1).padStart(2, "0")}</span>
    </span>
  );
}
function Overview({ p }: { p: BooksProps }) {
  const total = Object.values(p.distribution).reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="vocabulary-controls is-compact">
        <label
          data-setting-field="dailyTotal"
          className="vocabulary-field vocabulary-plan-control"
        >
          <span>{t("dailyTotal")}</span>
          <Input
            aria-label={t("dailyTotal")}
            type="number"
            min={1}
            defaultValue={p.dailyTotal}
            disabled={p.disabled}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            onBlur={(event) => {
              const n = Number(event.target.value);
              if (Number.isSafeInteger(n) && n >= 1) {
                if (n !== p.dailyTotal) p.update("dailyTotal", n);
              } else event.target.value = String(p.dailyTotal);
            }}
          />
        </label>
        <div className="vocabulary-field" data-setting-field="mode">
          <Select
            virtual={false}
            aria-label={t("mode")}
            className="vocabulary-plan-control"
            classNames={{
              content: "vocabulary-mode-label",
              suffix: "vocabulary-mode-arrow",
            }}
            value={p.mode}
            options={["recall", "spelling", "dictation"].map((value) => ({
              value,
              label: t(value),
              title: "",
            }))}
            disabled={p.disabled}
            onChange={(v) => p.update("mode", v)}
          />
        </div>
      </div>
      <div className="vocabulary-plan-counts">
        {Object.entries(p.counts).map(([key, value]) => (
          <div
            key={key}
            data-hint-text={
              key === "pendingReviewShort" ? t("pendingReview") : undefined
            }
          >
            <span>{t(key)}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <section
        className="vocabulary-current-book"
        data-hint-text={t("familiarityHint")}
      >
        <span className="vocabulary-book-tools">
          <ToolbarSegmented
            className="vocabulary-order-switch"
            size="small"
            aria-label={t("wordOrder")}
            data-hint-text={t("wordOrderHint")}
            value={p.random ? "random" : "ordered"}
            options={[
              { value: "ordered", label: t("ordered") },
              { value: "random", label: t("randomOrder") },
            ]}
            disabled={p.disabled}
            onChange={(value) => p.update("wordOrder", value)}
          />
          <Cover book={p.current} />
        </span>
        <span className="vocabulary-current-book-info">
          <small>{t("currentBook")}</small>
          <strong className="vocabulary-current-book-title">
            {t(p.current)}
          </strong>
          <span className="vocabulary-distribution-bar" aria-hidden="true">
            {Object.entries(p.distribution).map(([key, n]) => (
              <span
                key={key}
                data-state={key}
                style={{ width: (total ? (n / total) * 100 : 0) + "%" }}
              />
            ))}
          </span>
          <span className="vocabulary-distribution-legend">
            {Object.entries(p.distribution).map(([key, n]) => (
              <span key={key} data-state={key}>
                {t(key)} {n}
              </span>
            ))}
          </span>
          <small className="vocabulary-book-progress-line">
            <span>
              {total - p.distribution.unlearned}/{total}
            </span>
            <small
              className="vocabulary-learning-estimate"
              data-hint-text={t("estimateHint")}
            >
              {p.estimate}
            </small>
          </small>
        </span>
      </section>
      <h3>{t("allBooks")}</h3>
      <div className="vocabulary-books">
        {titles.map((id) => (
          <Button
            key={id}
            type="text"
            className={
              "vocabulary-book" + (id === p.current ? " is-current" : "")
            }
            data-book={id}
            disabled={p.disabled}
            onClick={() => p.openBook(id)}
          >
            <Cover book={id} />
            <span className="vocabulary-book-info">
              <strong>{t(id)}</strong>
              <small>{p.summaries[id]}</small>
              {id === p.current && <span>{t("currentBook")}</span>}
            </span>
          </Button>
        ))}
      </div>
    </>
  );
}
const rowHeight = 44;
const overscan = 6;

function visibleRows(scrollTop: number, height: number) {
  return {
    start: Math.max(0, Math.floor(scrollTop / rowHeight) - overscan),
    end: Math.ceil((scrollTop + height) / rowHeight) + overscan,
  };
}

function WordRow({
  entry,
  p,
  open,
  position,
  total,
}: {
  entry: Entry;
  p: BooksProps;
  open: () => void;
  position: number;
  total: number;
}) {
  return (
    <div
      className="vocabulary-row"
      role="listitem"
      aria-posinset={position}
      aria-setsize={total}
      style={{ height: rowHeight }}
      onClick={(e) => {
        if (
          !p.disabled &&
          !(e.target as Element).closest("button") &&
          !window.getSelection()?.toString()
        )
          open();
      }}
    >
      <Button
        type="text"
        className="vocabulary-word-open"
        data-word={entry.id}
        title={entry.word}
        disabled={p.disabled}
        onClick={open}
      >
        <strong>{entry.word}</strong>
      </Button>
      <Button
        type="text"
        className="vocabulary-list-play"
        aria-label={t("play") + ": " + entry.word}
        disabled={p.disabled || !p.hasAudio(entry)}
        onClick={() => p.play(entry)}
      >
        <svg className="ui-icon" aria-hidden="true">
          <use href="#icon-text-to-speech" />
        </svg>
      </Button>
    </div>
  );
}
export function Books(p: BooksProps) {
  const [query, setQuery] = useState(p.initialQuery);
  const [range, setRange] = useState(() => visibleRows(p.initialScroll, 0));
  const results = useRef<HTMLDivElement>(null);
  const measure = useCallback((list: HTMLDivElement) => {
    const next = visibleRows(list.scrollTop, list.clientHeight);
    setRange((previous) =>
      previous.start === next.start && previous.end === next.end
        ? previous
        : next,
    );
  }, []);
  useLayoutEffect(() => {
    const list = results.current!;
    list.scrollTop = p.initialScroll;
    measure(list);
    const observer = new ResizeObserver(() => measure(list));
    observer.observe(list);
    return () => observer.disconnect();
  }, [p.initialScroll, measure]);
  const book = p.book;
  const global = book === null;
  const needle = query.trim().toLowerCase();
  const hidden = global && !needle;
  const matching = useMemo(
    () =>
      hidden
        ? []
        : p.entries.filter(
            (e) =>
              (book === null || e.books.includes(book)) &&
              (!needle || e.word.toLowerCase().includes(needle)),
          ),
    [hidden, needle, p.entries, book],
  );
  const start = Math.min(range.start, matching.length);
  const end = Math.min(range.end, matching.length);
  return (
    <>
      <section className="vocabulary-library">
        <Input
          className="vocabulary-search-field"
          prefix={
            <MagnifyingGlassIcon className="ui-icon" aria-hidden="true" />
          }
          type="search"
          value={query}
          aria-label={t("search")}
          placeholder={t("search")}
          onChange={(e) => {
            setQuery(e.target.value);
            p.remember(e.target.value);
            const list = results.current!;
            list.scrollTop = 0;
            measure(list);
          }}
        />
        {book && (
          <div className="vocabulary-book-heading">
            <Button
              type="text"
              className="vocabulary-book-back"
              aria-label={t("backToSelection")}
              disabled={p.disabled}
              onClick={p.back}
              icon={<ArrowLeftIcon />}
            />
            <div className="vocabulary-book-title">
              <h3>{t(book)}</h3>
              <p className="vocabulary-muted">{p.summaries[book]}</p>
            </div>
            {book === p.current ? (
              <span className="vocabulary-book-status">{t("currentBook")}</span>
            ) : (
              <Button
                className="vocabulary-use-book"
                disabled={p.disabled}
                data-action="use-book"
                onClick={() => p.useBook(book)}
              >
                {t("useBook")}
              </Button>
            )}
          </div>
        )}
        <div
          className="vocabulary-list"
          hidden={hidden}
          ref={results}
          onScroll={(event) => measure(event.currentTarget)}
          tabIndex={matching.length ? 0 : undefined}
          role="region"
          aria-label={t("navWords")}
        >
          {matching.length ? (
            <div
              role="list"
              style={{
                paddingTop: start * rowHeight,
                paddingBottom: (matching.length - end) * rowHeight,
              }}
            >
              {matching.slice(start, end).map((entry, index) => (
                <WordRow
                  key={entry.id}
                  {...{ entry, p }}
                  position={start + index + 1}
                  total={matching.length}
                  open={() => p.openWord(entry, results.current!.scrollTop)}
                />
              ))}
            </div>
          ) : (
            !hidden && <p>{t("empty")}</p>
          )}
        </div>
      </section>
      {global && (
        <div className="vocabulary-books-overview" hidden={!!needle}>
          <Overview p={p} />
        </div>
      )}
    </>
  );
}
