import {
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { CaretDownIcon, CheckIcon, CloseIcon } from "../tabler-icons";
import {
  filterSelectOption,
  moveSelectOption,
  placeSelectPopup,
  toggleSelectValue,
  type SelectOption,
  type SelectValue,
} from "./select-model";
import "./select.css";

export type { SelectOption, SelectValue } from "./select-model";

export interface SelectHandle {
  close(): void;
  focus(): void;
}

type SelectSelection<T> =
  | {
      mode?: "single";
      value?: T;
      defaultValue?: T;
      onChange?: (value: T | undefined) => void;
    }
  | {
      mode: "multiple";
      value?: readonly T[];
      defaultValue?: readonly T[];
      onChange?: (value: T[]) => void;
    };

export type SelectProps<
  T extends SelectValue,
  O extends SelectOption<T> = SelectOption<T>,
> = SelectSelection<T> & {
  id?: string;
  className?: string;
  popupMinWidth?: number;
  options: readonly O[];
  disabled?: boolean;
  showSearch?: boolean;
  allowClear?: boolean;
  placeholder?: string;
  emptyContent?: ReactNode;
  clearLabel?: string;
  removeLabel?: (label: string) => string;
  filterOption?: (query: string, option: O) => boolean;
  renderOption?: (option: O) => ReactNode;
  renderOptions?: (rows: readonly ReactNode[]) => ReactNode;
  ref?: Ref<SelectHandle>;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
};

export default function Select<
  T extends SelectValue,
  O extends SelectOption<T> = SelectOption<T>,
>(props: SelectProps<T, O>) {
  const {
    className,
    popupMinWidth,
    options,
    disabled = false,
    showSearch = false,
    allowClear = false,
    placeholder,
    emptyContent = "No options",
    clearLabel = "Clear selection",
    removeLabel = (label) => `Remove ${label}`,
    filterOption = filterSelectOption,
    renderOption,
    renderOptions,
  } = props;
  const hasCustomOptions = Boolean(renderOptions);
  const baseId = useId();
  const id = props.id ?? baseId;
  const listId = `${id}-listbox`;
  const selectedId = `${id}-selection`;
  const multiple = props.mode === "multiple";
  const controlled = Object.hasOwn(props, "value");
  const [localValue, setLocalValue] = useState(props.defaultValue);
  const value = controlled ? props.value : localValue;
  const selected = (
    Array.isArray(value) ? value : value === undefined ? [] : [value]
  ) as readonly T[];
  const [requestedOpen, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<T>();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLInputElement | HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const open = requestedOpen && !disabled;
  const visible = query
    ? options.filter((option) => filterOption(query, option))
    : options;
  const activeIndex = visible.findIndex(
    (option) => option.value === active && !option.disabled,
  );
  const activeOption = visible[activeIndex];
  const optionId = (index: number) => `${listId}-${index}`;
  const labelFor = (item: T) =>
    options.find((option) => option.value === item)?.label ?? String(item);
  const selectionLabel = selected.map(labelFor).join(", ");
  const popupHost = open
    ? (root.current?.closest<HTMLElement>(
        "dialog[open], [popover], .popover-compat",
      ) ?? root.current?.ownerDocument.body)
    : undefined;

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(undefined);
  }, []);
  const focus = () => trigger.current?.focus({ preventScroll: true });
  useImperativeHandle(props.ref, () => ({ close, focus }));

  useLayoutEffect(() => {
    if (disabled) close();
  }, [close, disabled]);

  useLayoutEffect(() => {
    if (!open || !root.current || !popup.current) return;
    const control = root.current;
    const panel = popup.current;
    const content = panel.firstElementChild!;
    const doc = control.ownerDocument;
    const win = doc.defaultView!;
    const viewport = win.visualViewport;
    const style = win.getComputedStyle(control);
    for (const token of [
      "surface",
      "text",
      "border",
      "accent",
      "highlight",
      "muted",
      "radius",
      "font",
    ]) {
      const variable = `--select-${token}`;
      panel.style.setProperty(variable, style.getPropertyValue(variable));
    }

    function position() {
      if (control.closest("[hidden]") || !control.getClientRects().length) {
        close();
        return;
      }
      const scrollRegion = content.querySelector<HTMLElement>(
        "[data-select-scroll]",
      );
      const hiddenContentHeight = scrollRegion
        ? scrollRegion.scrollHeight - scrollRegion.clientHeight
        : 0;
      const placement = placeSelectPopup(
        control.getBoundingClientRect(),
        {
          left: viewport?.offsetLeft ?? 0,
          top: viewport?.offsetTop ?? 0,
          width: viewport?.width ?? doc.documentElement.clientWidth,
          height: viewport?.height ?? doc.documentElement.clientHeight,
        },
        panel.scrollHeight + hiddenContentHeight + 2,
        popupMinWidth,
      );
      panel.style.left = `${placement.left}px`;
      panel.style.top = `${placement.top}px`;
      panel.style.width = `${placement.width}px`;
      panel.style.maxHeight = `${placement.maxHeight}px`;
      panel.style.visibility = placement.maxHeight > 0 ? "visible" : "hidden";
      panel.dataset.placement = placement.opensAbove ? "above" : "below";
    }
    function dismissOutside(event: PointerEvent) {
      const target = event.target as Node;
      if (!control.contains(target) && !panel.contains(target)) close();
    }
    function checkVisibility() {
      if (control.closest("[hidden]")) close();
    }

    position();
    // Listen on scroll ancestors as well as the window.
    win.addEventListener("scroll", position, true);
    win.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    doc.addEventListener("pointerdown", dismissOutside, true);
    const resize = new ResizeObserver(position);
    resize.observe(control);
    resize.observe(content);
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) close();
    });
    visibility.observe(control);
    const hidden = new MutationObserver(checkVisibility);
    for (
      let node: HTMLElement | null = control;
      node;
      node = node.parentElement
    )
      hidden.observe(node, { attributes: true, attributeFilter: ["hidden"] });
    return () => {
      win.removeEventListener("scroll", position, true);
      win.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
      doc.removeEventListener("pointerdown", dismissOutside, true);
      resize.disconnect();
      visibility.disconnect();
      hidden.disconnect();
    };
  }, [open, close, popupHost, popupMinWidth]);

  useLayoutEffect(() => {
    if (!open || !popup.current || activeIndex === -1) return;
    const panel = popup.current;
    const row = panel.ownerDocument.getElementById(`${listId}-${activeIndex}`);
    if (!row) return;
    const scrollRegion = hasCustomOptions
      ? row.closest<HTMLElement>("[data-select-scroll]")
      : panel;
    if (!scrollRegion) return;
    const item = row.getBoundingClientRect();
    const list = scrollRegion.getBoundingClientRect();
    if (item.top < list.top) scrollRegion.scrollTop -= list.top - item.top;
    else if (item.bottom > list.bottom)
      scrollRegion.scrollTop += item.bottom - list.bottom;
  }, [activeIndex, hasCustomOptions, listId, open, visible]);

  function openMenu(direction: 1 | -1 = 1) {
    if (disabled) return;
    const current = options.find(
      (option) => !option.disabled && selected.includes(option.value),
    );
    setActive(
      current ? current.value : moveSelectOption(options, undefined, direction),
    );
    setOpen(true);
  }

  function selectOption(option: O) {
    if (disabled || option.disabled) return;
    if (props.mode === "multiple") {
      const next = toggleSelectValue(selected, option.value);
      if (!controlled) setLocalValue(next);
      props.onChange?.(next);
      setQuery("");
      setActive(option.value);
    } else {
      if (!controlled) setLocalValue(option.value);
      close();
      if (value !== option.value) props.onChange?.(option.value);
    }
  }

  function remove(item?: T) {
    if (disabled) return;
    focus();
    if (props.mode === "multiple") {
      const next =
        item === undefined ? [] : selected.filter((option) => option !== item);
      if (!controlled) setLocalValue(next);
      props.onChange?.(next);
    } else {
      if (!controlled) setLocalValue(undefined);
      props.onChange?.(undefined);
    }
    setQuery("");
  }

  function onKeyDown(
    event: KeyboardEvent<HTMLInputElement | HTMLButtonElement>,
  ) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const { key } = event;
    if (key === "Tab") {
      close();
      return;
    }
    if (key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const direction = key === "ArrowDown" ? 1 : -1;
      if (open) setActive(moveSelectOption(visible, active, direction));
      else openMenu(direction);
      return;
    }
    if ((key === "Home" || key === "End") && open && !showSearch) {
      event.preventDefault();
      setActive(moveSelectOption(visible, undefined, key === "Home" ? 1 : -1));
      return;
    }
    if (key === "Enter" || (key === " " && !showSearch)) {
      event.preventDefault();
      if (open && activeOption) selectOption(activeOption);
      else if (!open) openMenu();
      return;
    }
    if (key === "Backspace" && multiple && !query && selected.length)
      remove(selected[selected.length - 1]);
  }

  const accessible = {
    id,
    role: "combobox",
    "aria-expanded": open,
    "aria-controls": open ? listId : undefined,
    "aria-activedescendant":
      open && activeOption ? optionId(activeIndex) : undefined,
    "aria-label": props["aria-label"],
    "aria-labelledby": props["aria-labelledby"],
    "aria-describedby":
      [props["aria-describedby"], selectionLabel && selectedId]
        .filter(Boolean)
        .join(" ") || undefined,
    disabled,
    onKeyDown,
  } as const;

  function renderOptionRows() {
    const rows = visible.map((option, index) => {
      const chosen = selected.includes(option.value);
      return (
        <div
          key={`${typeof option.value}:${option.value}`}
          id={optionId(index)}
          role="option"
          className="hw-combobox-option"
          aria-selected={chosen}
          aria-disabled={option.disabled || undefined}
          data-active={index === activeIndex}
          onMouseDown={(event) => event.preventDefault()}
          onMouseMove={() => {
            if (!option.disabled) setActive(option.value);
          }}
          onClick={() => selectOption(option)}
        >
          <div className="hw-combobox-option-text">
            {renderOption?.(option) ?? option.label}
          </div>
          {chosen && <CheckIcon size={16} />}
        </div>
      );
    });
    return renderOptions ? renderOptions(rows) : rows;
  }

  return (
    <div
      ref={root}
      className={["hw-combobox", className].filter(Boolean).join(" ")}
      data-open={open}
      data-disabled={disabled}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (
          !event.currentTarget.contains(next) &&
          !popup.current?.contains(next)
        )
          close();
      }}
    >
      <div className="hw-combobox-values">
        {multiple &&
          selected.map((item) => (
            <span key={`${typeof item}:${item}`} className="hw-combobox-tag">
              <span>{labelFor(item)}</span>
              <button
                type="button"
                aria-label={removeLabel(labelFor(item))}
                disabled={disabled}
                onClick={() => remove(item)}
              >
                <CloseIcon size={12} />
              </button>
            </span>
          ))}
        {selectionLabel && (
          <span id={selectedId} hidden>
            {selectionLabel}
          </span>
        )}
        {showSearch ? (
          <div className="hw-combobox-search">
            <input
              {...accessible}
              ref={(node) => {
                trigger.current = node;
              }}
              className="hw-combobox-trigger"
              type="text"
              autoComplete="off"
              aria-autocomplete="list"
              value={query}
              placeholder={
                multiple || !selected.length ? placeholder : undefined
              }
              onClick={() => {
                if (!open) openMenu();
              }}
              onChange={(event) => {
                const next = event.target.value;
                setQuery(next);
                setOpen(true);
                setActive(
                  options.find(
                    (option) =>
                      !option.disabled && (!next || filterOption(next, option)),
                  )?.value,
                );
              }}
            />
            {!open && !multiple && selected.length > 0 && (
              <span className="hw-combobox-display" aria-hidden="true">
                {selectionLabel}
              </span>
            )}
          </div>
        ) : (
          <button
            {...accessible}
            type="button"
            ref={(node) => {
              trigger.current = node;
            }}
            className="hw-combobox-trigger"
            onClick={() => (open ? close() : openMenu())}
          >
            {multiple || !selected.length ? (
              <span className="hw-combobox-placeholder">
                {!selected.length && placeholder}
              </span>
            ) : (
              <span>{selectionLabel}</span>
            )}
          </button>
        )}
      </div>
      {allowClear && selected.length > 0 && (
        <button
          type="button"
          className="hw-combobox-clear"
          aria-label={clearLabel}
          disabled={disabled}
          onClick={() => remove()}
        >
          <CloseIcon size={14} />
        </button>
      )}
      <span
        className="hw-combobox-chevron"
        aria-hidden="true"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (disabled) return;
          focus();
          if (open) close();
          else openMenu();
        }}
      >
        <CaretDownIcon size={16} />
      </span>
      {popupHost &&
        createPortal(
          <div className="hw-combobox-popup" ref={popup}>
            <div
              id={listId}
              role="listbox"
              aria-label={props["aria-label"]}
              aria-labelledby={props["aria-labelledby"]}
              aria-multiselectable={multiple || undefined}
            >
              {renderOptionRows()}
            </div>
            {visible.length === 0 && (
              <div className="hw-combobox-empty" role="status">
                {emptyContent}
              </div>
            )}
          </div>,
          popupHost,
        )}
    </div>
  );
}
