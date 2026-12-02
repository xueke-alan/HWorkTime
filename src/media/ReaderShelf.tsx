import Popover from "antd/es/popover";
import { useId, useRef, useState, type CSSProperties } from "react";
import { HeartIcon } from "../tabler-icons";
import { mountView } from "../mount-view";
import { useLanguage } from "../ApplicationTheme";

interface ShelfBook {
  id: string;
  title: string;
  author: string;
  format: string;
  favorite: boolean;
  group: string;
  status: string;
  progress: number;
  cover?: string;
  available: boolean;
}

interface Props {
  books: ShelfBook[];
  groups: string[];
  text: (key: string) => string;
  open: (id: string, trigger: HTMLButtonElement) => void;
  update: (
    id: string,
    change: Partial<Pick<ShelfBook, "favorite" | "group" | "status">>,
  ) => void;
}

type BookProps = Pick<Props, "groups" | "text" | "open" | "update"> & {
  book: ShelfBook;
  editing: boolean;
  setEditing: (open: boolean) => void;
};

function BookCard({
  book,
  groups,
  text,
  open,
  update,
  editing,
  setEditing,
}: BookProps) {
  const statusId = useId();
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const firstField = useRef<HTMLSelectElement>(null);
  const [failedCover, setFailedCover] = useState("");
  const format = book.format.toUpperCase();
  const progress = book.progress || 0;
  const hue = (parseInt(book.id.slice(0, 4), 16) || 0) % 360;
  const closeOnEscape = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || !editing || event.defaultPrevented) return;
    event.stopPropagation();
    setEditing(false);
    trigger.current?.focus({ preventScroll: true });
  };

  return (
    <article
      className="reader-book"
      data-book-id={book.id}
      data-available={book.available}
    >
      <button
        type="button"
        className="reader-book-open"
        disabled={!book.available}
        aria-label={book.title}
        aria-describedby={statusId}
        onClick={(event) => open(book.id, event.currentTarget)}
      >
        <span
          className="reader-cover"
          style={{ "--book-hue": hue } as CSSProperties}
        >
          {book.cover && failedCover !== book.cover ? (
            <img
              src={book.cover}
              alt=""
              loading="lazy"
              onError={() => setFailedCover(book.cover!)}
            />
          ) : (
            <>
              <span className="reader-cover-format">{format}</span>
              <strong>{book.title}</strong>
            </>
          )}
        </span>
        <span className="reader-book-info">
          <strong className="reader-book-name" title={book.title}>
            {book.title}
          </strong>
          <span className="reader-book-author">{book.author || format}</span>
          <span id={statusId} className="reader-book-state">
            <span>{text(book.available ? book.status : "unavailable")}</span>
            <span>{Math.round(progress * 100)}%</span>
          </span>
          <progress max={1} value={progress} aria-label={text("progress")} />
        </span>
      </button>
      <div className="reader-book-tools">
        <button
          type="button"
          className="reader-button reader-icon-button reader-heart"
          aria-label={text("favorite") + " · " + book.title}
          data-hint-text={text("favorite")}
          aria-pressed={book.favorite}
          onClick={() => update(book.id, { favorite: !book.favorite })}
        >
          <HeartIcon className="reader-action-icon" aria-hidden="true" />
        </button>
        <Popover
          trigger="click"
          placement="bottomRight"
          open={editing}
          onOpenChange={setEditing}
          afterOpenChange={(open) => {
            if (open && editing && document.activeElement === trigger.current)
              firstField.current?.focus({ preventScroll: true });
          }}
          getPopupContainer={(button) =>
            button.closest<HTMLElement>(".reader-main")!
          }
          content={
            <div
              className="reader-card-editor"
              id={menuId}
              data-book-id={book.id}
              onKeyDown={closeOnEscape}
            >
              <label className="reader-field">
                <span>{text("groups")}</span>
                <select
                  ref={firstField}
                  value={book.group || ""}
                  onChange={(event) =>
                    update(book.id, { group: event.target.value })
                  }
                >
                  <option value="">{text("ungrouped")}</option>
                  {groups.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </select>
              </label>
              <label className="reader-field">
                <span>{text("readingStatus")}</span>
                <select
                  value={book.status}
                  onChange={(event) =>
                    update(book.id, { status: event.target.value })
                  }
                >
                  {["unread", "reading", "finished"].map((status) => (
                    <option key={status} value={status}>
                      {text(status)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          }
        >
          <button
            ref={trigger}
            type="button"
            className="reader-button reader-icon-button reader-book-options"
            aria-label={text("more") + " · " + book.title}
            data-hint-text={text("more")}
            aria-expanded={editing}
            aria-controls={editing ? menuId : undefined}
            onKeyDown={closeOnEscape}
          >
            <svg className="reader-action-icon" aria-hidden="true">
              <use href="#icon-more-horiz" />
            </svg>
          </button>
        </Popover>
      </div>
    </article>
  );
}

function Shelf({ books, ...props }: Props) {
  useLanguage();
  const [editing, setEditing] = useState<string | null>(null);
  return books.map((book) => (
    <BookCard
      key={book.id}
      {...props}
      book={book}
      editing={editing === book.id}
      setEditing={(open) =>
        setEditing((current) =>
          open ? book.id : current === book.id ? null : current,
        )
      }
    />
  ));
}

export function mountReaderShelf(host: HTMLElement) {
  const view = mountView(host);
  return {
    render(props: Props) {
      view.render(<Shelf {...props} />);
    },
    dispose: view.dispose,
  };
}
