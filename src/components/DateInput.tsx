import {
  useLayoutEffect,
  useRef,
  useImperativeHandle,
  type CSSProperties,
  type InputHTMLAttributes,
  type Ref,
} from "react";
import {
  normalizeDateDraft,
  padDateDraft,
  validateDateDraft,
  editDateDraft,
  deleteDateDraft,
  dateParts,
  joinDateParts,
  dateSegmentAt,
  dateSegmentRange,
  type DateRules,
  type DateValidation,
} from "./date-input-model";
import "./date-input.css";
export type { DateRules, DateValidation } from "./date-input-model";

export interface DateInputHandle {
  focus(): void;
  selectYear(): void;
  selectMonth(): void;
  selectDay(): void;
  selectAll(): void;
  getInput(): HTMLInputElement | null;
}
export interface DateInputTheme {
  color?: string;
  background?: string;
  border?: string;
  accent?: string;
  danger?: string;
  radius?: string;
  height?: string;
}
export interface DateInputProps
  extends
    Omit<
      InputHTMLAttributes<HTMLInputElement>,
      "value" | "defaultValue" | "onChange" | "size" | "min" | "max" | "type"
    >,
    DateRules {
  value?: string;
  defaultValue?: string;
  onChange?: (text: string, meta: DateValidation) => void;
  onCommit?: (value: string) => void;
  onValidationChange?: (meta: DateValidation) => void;
  size?: "small" | "middle" | "large";
  width?: CSSProperties["width"];
  align?: "left" | "center" | "right";
  variant?: "outlined" | "filled" | "borderless";
  status?: "error" | "warning";
  autoAdvance?: boolean;
  padOnBlur?: boolean;
  theme?: DateInputTheme;
  ref?: Ref<DateInputHandle>;
}

interface Binding {
  set(value: string): void;
  validate(): DateValidation;
  externalError(value: boolean): void;
  select(segment: number): void;
}
const bindings = new WeakMap<HTMLInputElement, Binding>();

/** Programmatic writes refresh presentation without emitting a user edit. */
export function setDateValue(input: HTMLInputElement, value: string) {
  const binding = bindings.get(input);
  if (binding) binding.set(value);
  else input.value = value;
}
export function validateDateValue(input: HTMLInputElement) {
  return (
    bindings.get(input)?.validate() ??
    validateDateDraft(input.value, { required: input.required }, true)
  );
}
export function setDateError(input: HTMLInputElement, value: boolean) {
  const binding = bindings.get(input);
  if (binding) binding.externalError(value);
  else input.setAttribute("aria-invalid", String(value));
}

export default function DateInput(props: DateInputProps) {
  const {
    value,
    defaultValue = "",
    onChange,
    onCommit,
    onValidationChange,
    size = "large",
    width,
    align = "center",
    variant = "outlined",
    status,
    autoAdvance = true,
    padOnBlur = true,
    min,
    max,
    theme,
    ref,
    className,
    style,
    placeholder = "YYYY-MM-DD",
    ...native
  } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const options = useRef(props);
  options.current = {
    ...props,
    autoAdvance,
    padOnBlur,
  };
  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    selectYear: () => select(0),
    selectMonth: () => select(1),
    selectDay: () => select(2),
    selectAll: () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    },
    getInput: () => inputRef.current,
  }));
  function select(segment: number) {
    const input = inputRef.current!;
    bindings.get(input)?.select(segment);
  }
  useLayoutEffect(() => {
    const input = inputRef.current!,
      root = rootRef.current!;
    const year = root.querySelector<HTMLElement>("[data-date-year]")!;
    const month = root.querySelector<HTMLElement>("[data-date-month]")!;
    const day = root.querySelector<HTMLElement>("[data-date-day]")!;
    const separators = [
      root.querySelector<HTMLElement>("[data-date-separator-year]")!,
      root.querySelector<HTMLElement>("[data-date-separator-month]")!,
    ];
    let activeSegment = 0;
    let touched = false,
      externalError = false,
      lastValidation = "",
      accepted = input.value;
    let revision = 0;
    let composing = false,
      notifying = false;
    const rules = () => ({
      ...options.current,
      required: input.required && !input.disabled,
    });
    // Keep glyphs and selection in the same inline boxes. Native input selection
    // can use a different baseline than a span, even with identical font rules.
    function paintSelection() {
      const focused =
        input.ownerDocument.activeElement === input && !input.disabled;
      const start = input.selectionStart ?? 0,
        end = input.selectionEnd ?? start;
      let offset = 0;
      for (const part of [year, separators[0], month, separators[1], day]) {
        const length = part.textContent?.length ?? 0;
        const from = Math.max(0, Math.min(length, start - offset));
        const to = Math.max(0, Math.min(length, end - offset));
        part.dataset.selected = String(focused && to > from);
        part.style.setProperty(
          "--date-selection-start",
          `${length ? (from * 100) / length : 0}%`,
        );
        part.style.setProperty(
          "--date-selection-end",
          `${length ? (to * 100) / length : 0}%`,
        );
        offset += length;
      }
    }
    function paint() {
      const meta = validateDateDraft(input.value, rules(), touched);
      const parts = dateParts(input.value);
      year.textContent = parts[0];
      month.textContent = parts[1];
      day.textContent = parts[2];
      const separatorCount = input.value.split("-").length - 1;
      separators.forEach((separator, i) => {
        separator.textContent = i < separatorCount ? "-" : "";
      });
      paintSelection();
      year.dataset.error = String(meta.yearError || meta.rangeError);
      month.dataset.error = String(meta.monthError || meta.rangeError);
      day.dataset.error = String(meta.dayError || meta.rangeError);
      root.dataset.empty = String(!input.value);
      root.dataset.disabled = String(input.disabled);
      root.dataset.readonly = String(input.readOnly);
      root.dataset.error = String(
        meta.status === "invalid" ||
          externalError ||
          options.current.status === "error" ||
          options.current["aria-invalid"] === true ||
          options.current["aria-invalid"] === "true",
      );
      input.setAttribute("aria-invalid", root.dataset.error);
      // A nonempty partial draft is never a valid form value, even before it is red.
      input.setCustomValidity(
        !input.disabled &&
          (meta.status === "invalid" || meta.status === "incomplete")
          ? "YYYY-MM-DD"
          : "",
      );
      const key = JSON.stringify(meta);
      if (key !== lastValidation) {
        lastValidation = key;
        options.current.onValidationChange?.(meta);
      }
      return meta;
    }
    function set(text: string) {
      const next = normalizeDateDraft(text);
      if (next === null)
        throw new TypeError(
          "DateInput expects a year, month and day separated by hyphens",
        );
      if (input.value !== next) input.value = next;
      revision++;
      accepted = next;
      activeSegment = 0;
      touched = false;
      externalError = false;
      paint();
    }
    function emit() {
      revision++;
      accepted = input.value;
      const meta = paint();
      options.current.onChange?.(input.value, meta);
      notifying = true;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      notifying = false;
      // Controlled consumers decide whether the proposed draft is accepted.
      queueMicrotask(() => {
        if (
          bindings.has(input) &&
          options.current.value !== undefined &&
          input.value !== options.current.value
        )
          set(options.current.value);
      });
    }
    function apply(edit: {
      text: string;
      start: number;
      end: number;
      segment: number;
    }) {
      activeSegment = edit.segment;
      input.value = edit.text;
      input.setSelectionRange(edit.start, edit.end);
      externalError = false;
      touched = false;
      emit();
    }
    function selectSegment(segment: number) {
      if (input.disabled) return;
      segment = Math.max(0, Math.min(2, segment));
      if (!input.readOnly && input.value) {
        const parts = dateParts(input.value);
        if (
          options.current.padOnBlur &&
          activeSegment > 0 &&
          parts[activeSegment]
        )
          parts[activeSegment] = parts[activeSegment].padStart(2, "0");
        const next = joinDateParts(
          parts,
          Math.max(segment, input.value.split("-").length - 1),
        );
        if (next !== input.value) {
          input.value = next;
          emit();
        }
      }
      activeSegment = segment;
      if (input.ownerDocument.activeElement !== input) input.focus();
      input.setSelectionRange(...dateSegmentRange(input.value, segment));
      paintSelection();
    }
    function finish() {
      if (input.disabled || input.readOnly) return;
      if (options.current.padOnBlur) {
        const next = padDateDraft(input.value);
        if (next !== input.value) {
          input.value = next;
          emit();
        }
      }
      touched = true;
      const meta = paint();
      if (
        meta.status === "valid" ||
        (meta.status === "empty" && !input.required)
      )
        options.current.onCommit?.(input.value);
    }
    const abort = new AbortController();
    const listen = <K extends keyof HTMLElementEventMap>(
      name: K,
      fn: (event: HTMLElementEventMap[K]) => void,
    ) => input.addEventListener(name, fn, { signal: abort.signal });
    for (const name of [
      "select",
      "focus",
      "blur",
      "keyup",
      "pointerup",
    ] as const)
      listen(name, paintSelection);
    input.ownerDocument.addEventListener("selectionchange", paintSelection, {
      signal: abort.signal,
    });
    listen("beforeinput", (event) => {
      if (
        input.disabled ||
        input.readOnly ||
        composing ||
        event.isComposing ||
        !event.cancelable
      )
        return;
      event.preventDefault();
      const start = input.selectionStart ?? 0,
        end = input.selectionEnd ?? start;
      if (event.inputType === "insertText" && event.data) {
        const edit = editDateDraft(
          input.value,
          start,
          end,
          event.data,
          options.current.autoAdvance,
          activeSegment,
        );
        if (edit) apply(edit);
      } else if (
        [
          "deleteContentBackward",
          "deleteContentForward",
          "deleteByCut",
        ].includes(event.inputType)
      )
        apply(
          deleteDateDraft(
            input.value,
            start,
            end,
            event.inputType === "deleteContentBackward",
          ),
        );
    });
    listen("input", (event) => {
      if (notifying || composing || (event as InputEvent).isComposing) return;
      const { data, inputType } = event as InputEvent;
      if (
        (data && !/^\d+$/.test(data)) ||
        inputType === "insertFromPaste" ||
        inputType === "insertFromDrop"
      ) {
        input.value = accepted;
        paint();
        return;
      }
      const draft = normalizeDateDraft(input.value);
      const next =
        draft !== null && inputType?.startsWith("delete")
          ? joinDateParts(dateParts(draft))
          : draft;
      if (next === null) {
        input.value = accepted;
        paint();
        return;
      }
      input.value = next;
      accepted = next;
      revision++;
      const meta = paint();
      options.current.onChange?.(next, meta);
      queueMicrotask(() => {
        if (
          bindings.has(input) &&
          options.current.value !== undefined &&
          input.value !== options.current.value
        )
          set(options.current.value);
      });
    });
    listen("compositionstart", () => {
      composing = true;
    });
    listen("compositionend", (event) => {
      composing = false;
      if (!/^\d+$/.test(event.data)) {
        input.value = accepted;
        paint();
        return;
      }
      input.value = normalizeDateDraft(input.value) ?? accepted;
      emit();
    });
    listen("paste", (event) => event.preventDefault());
    listen("drop", (event) => event.preventDefault());
    listen("click", () => {
      if (input.selectionStart !== input.selectionEnd || !input.value) return;
      selectSegment(dateSegmentAt(input.value, input.selectionStart ?? 0));
    });
    listen("keydown", (event) => {
      if (
        input.disabled ||
        input.readOnly ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        selectSegment(activeSegment + (event.key === "ArrowLeft" ? -1 : 1));
      } else if (event.key === "Enter" || event.key === "Escape") {
        if (event.key === "Escape" && input.closest("dialog[open]")) return;
        event.preventDefault();
        input.blur();
      }
    });
    listen("blur", finish);
    listen("invalid", () => {
      touched = true;
      paint();
    });
    const reset = (event: Event) => {
      const previousRevision = revision;
      queueMicrotask(() => {
        if (
          !event.defaultPrevented &&
          bindings.has(input) &&
          revision === previousRevision
        )
          set(options.current.value ?? options.current.defaultValue ?? "");
      });
    };
    input.form?.addEventListener("reset", reset, { signal: abort.signal });
    const observer = new MutationObserver(paint);
    observer.observe(input, {
      attributes: true,
      attributeFilter: ["disabled", "readonly", "required", "placeholder"],
    });
    bindings.set(input, {
      set,
      select: selectSegment,
      validate: () => {
        touched = true;
        return paint();
      },
      externalError: (error) => {
        externalError = error;
        paint();
      },
    });
    set(options.current.value ?? options.current.defaultValue ?? "");
    return () => {
      abort.abort();
      observer.disconnect();
      bindings.delete(input);
    };
  }, []);
  useLayoutEffect(() => {
    const input = inputRef.current!;
    if (value !== undefined && input.value !== value)
      setDateValue(input, value);
    // Revalidate changed rules and external status without making drafts touched.
    else bindings.get(input)?.externalError(false);
  }, [value, min, max, status, props["aria-invalid"]]);
  const variables = Object.fromEntries(
    Object.entries(theme ?? {}).map(([key, entry]) => [`--date-${key}`, entry]),
  );
  return (
    <span
      ref={rootRef}
      className="date-input"
      data-size={size}
      data-variant={variant}
      data-status={status}
      style={
        { ...variables, width, textAlign: align, ...style } as CSSProperties
      }
    >
      <span className="date-input-display" aria-hidden="true">
        <span data-date-year="" />
        <span data-date-separator-year="" />
        <span data-date-month="" />
        <span data-date-separator-month="" />
        <span data-date-day="" />
      </span>
      <input
        {...native}
        placeholder={placeholder}
        ref={inputRef}
        className={["date-input-native", className].filter(Boolean).join(" ")}
        data-date-input=""
        type="text"
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        defaultValue={value ?? defaultValue}
      />
    </span>
  );
}
