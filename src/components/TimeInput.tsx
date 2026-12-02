import {
  useLayoutEffect,
  useRef,
  useImperativeHandle,
  type CSSProperties,
  type InputHTMLAttributes,
  type Ref,
} from "react";
import {
  normalizeTimeDraft,
  padTimeDraft,
  validateTimeDraft,
  editTimeDraft,
  deleteTimeDraft,
  type TimeRules,
  type TimeValidation,
} from "./time-input-model";
import "./time-input.css";
export type { TimeRules, TimeValidation } from "./time-input-model";

export interface TimeInputHandle {
  focus(): void;
  selectHour(): void;
  selectMinute(): void;
  selectAll(): void;
  getInput(): HTMLInputElement | null;
}
export interface TimeInputTheme {
  color?: string;
  background?: string;
  border?: string;
  accent?: string;
  danger?: string;
  radius?: string;
  height?: string;
}
export interface TimeInputProps
  extends
    Omit<
      InputHTMLAttributes<HTMLInputElement>,
      "value" | "defaultValue" | "onChange" | "size" | "min" | "max" | "type"
    >,
    TimeRules {
  value?: string;
  defaultValue?: string;
  onChange?: (text: string, meta: TimeValidation) => void;
  onCommit?: (value: string) => void;
  onValidationChange?: (meta: TimeValidation) => void;
  size?: "small" | "middle" | "large";
  width?: CSSProperties["width"];
  align?: "left" | "center" | "right";
  variant?: "outlined" | "filled" | "borderless";
  status?: "error" | "warning";
  autoAdvance?: boolean;
  padOnBlur?: boolean;
  enterUsesPlaceholder?: boolean;
  theme?: TimeInputTheme;
  ref?: Ref<TimeInputHandle>;
}

interface TimeWriteOptions {
  fadeFromPlaceholder?: boolean;
}

interface Binding {
  set(value: string, options?: TimeWriteOptions): void;
  validate(): TimeValidation;
  externalError(value: boolean): void;
  select(segment: number): void;
  rangeSelection(selection: [number, number] | null): void;
  cancelFade(): void;
}
const bindings = new WeakMap<HTMLInputElement, Binding>();

export function cancelTimeInputFades(root: HTMLElement) {
  root
    .querySelectorAll<HTMLInputElement>(".time-input-native")
    .forEach((input) => {
      bindings.get(input)?.cancelFade();
    });
}

/** Paint a coordinated selection even in the unfocused half of a time range. */
export function setTimeRangeSelection(
  input: HTMLInputElement,
  selection: [number, number] | null,
) {
  bindings.get(input)?.rangeSelection(selection);
}

/** Programmatic writes refresh presentation without emitting a user edit. */
export function setTimeValue(
  input: HTMLInputElement,
  value: string,
  options?: TimeWriteOptions,
) {
  const binding = bindings.get(input);
  if (binding) binding.set(value, options);
  else input.value = value;
}
export function validateTimeValue(input: HTMLInputElement) {
  return (
    bindings.get(input)?.validate() ??
    validateTimeDraft(input.value, { required: input.required }, true)
  );
}
export function setTimeError(input: HTMLInputElement, value: boolean) {
  const binding = bindings.get(input);
  if (binding) binding.externalError(value);
  else input.setAttribute("aria-invalid", String(value));
}

export default function TimeInput(props: TimeInputProps) {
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
    enterUsesPlaceholder = false,
    allow24HourEnd = false,
    min,
    max,
    theme,
    ref,
    className,
    style,
    placeholder = "00:00",
    ...native
  } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const options = useRef(props);
  options.current = {
    ...props,
    autoAdvance,
    padOnBlur,
    enterUsesPlaceholder,
    allow24HourEnd,
  };
  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    selectHour: () => select(0),
    selectMinute: () => select(1),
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
    const display = root.querySelector<HTMLElement>(".time-input-display")!;
    const placeholderDisplay = root.querySelector<HTMLElement>(
      "[data-time-placeholder]",
    )!;
    const hour = root.querySelector<HTMLElement>("[data-time-hour]")!;
    const separator = root.querySelector<HTMLElement>("[data-time-separator]")!;
    const minute = root.querySelector<HTMLElement>("[data-time-minute]")!;
    let touched = false,
      externalError = false,
      lastValidation = "",
      accepted = input.value;
    let revision = 0;
    let composing = false,
      notifying = false;
    let rangeSelection: [number, number] | null = null;
    let fade: { value: string; cancel(): void } | undefined;
    const rules = () => ({
      ...options.current,
      required: input.required && !input.disabled,
    });
    function cancelFade() {
      fade?.cancel();
      fade = undefined;
    }
    function fadeIn(value: string) {
      const document = input.ownerDocument;
      if (
        document.hidden ||
        document.defaultView?.matchMedia?.("(forced-colors: active)").matches ||
        typeof WorkTimeApp === "undefined"
      )
        return;
      const animation = WorkTimeApp.ui.animationCompat?.animate(
        display,
        [{ color: "var(--time-placeholder)" }, { color: "var(--time-color)" }],
        { duration: 180, easing: "ease-out", fill: "backwards" },
      );
      if (!animation) return;
      const current = { value, cancel: animation.cancel };
      fade = current;
      void animation.finished.then(() => {
        if (fade === current) fade = undefined;
      });
    }
    // Keep glyphs and selection in the same inline boxes. Native input selection
    // can use a different baseline than a span, even with identical font rules.
    function paintSelection() {
      const focused =
        rangeSelection !== null ||
        (input.ownerDocument.activeElement === input && !input.disabled);
      const start = rangeSelection?.[0] ?? input.selectionStart ?? 0,
        end = rangeSelection?.[1] ?? input.selectionEnd ?? start;
      let offset = 0;
      for (const part of [hour, separator, minute]) {
        const length = part.textContent?.length ?? 0;
        const from = Math.max(0, Math.min(length, start - offset));
        const to = Math.max(0, Math.min(length, end - offset));
        part.dataset.selected = String(focused && to > from);
        part.style.setProperty(
          "--time-selection-start",
          `${length ? (from * 100) / length : 0}%`,
        );
        part.style.setProperty(
          "--time-selection-end",
          `${length ? (to * 100) / length : 0}%`,
        );
        offset += length;
      }
    }
    function paint() {
      const meta = validateTimeDraft(input.value, rules(), touched);
      const parts = input.value.split(":");
      hour.textContent = parts[0];
      separator.textContent = parts.length > 1 ? ":" : "";
      minute.textContent = parts[1] ?? "";
      placeholderDisplay.textContent = input.value
        ? ""
        : input.placeholder.replace(/[\r\n]/g, "");
      paintSelection();
      hour.dataset.error = String(meta.hourError || meta.rangeError);
      minute.dataset.error = String(meta.minuteError || meta.rangeError);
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
      if (
        fade &&
        (fade.value !== input.value ||
          input.disabled ||
          root.dataset.error === "true")
      )
        cancelFade();
      input.setAttribute("aria-invalid", root.dataset.error);
      // A nonempty partial draft is never a valid form value, even before it is red.
      input.setCustomValidity(
        !input.disabled &&
          (meta.status === "invalid" || meta.status === "incomplete")
          ? "HH:mm"
          : "",
      );
      const key = JSON.stringify(meta);
      if (key !== lastValidation) {
        lastValidation = key;
        options.current.onValidationChange?.(meta);
      }
      return meta;
    }
    function set(text: string, { fadeFromPlaceholder = false } = {}) {
      const next = normalizeTimeDraft(text);
      if (next === null)
        throw new TypeError(
          "TimeInput expects digits and a single time separator",
        );
      const changed = input.value !== next;
      if (changed) cancelFade();
      if (changed) input.value = next;
      revision++;
      rangeSelection = null;
      accepted = next;
      touched = false;
      externalError = false;
      const { status } = paint();
      if (
        fadeFromPlaceholder &&
        changed &&
        input.value === next &&
        status === "valid" &&
        !input.disabled &&
        root.dataset.error === "false"
      )
        fadeIn(next);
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
    function apply(edit: { text: string; start: number; end: number }) {
      input.value = edit.text;
      input.setSelectionRange(edit.start, edit.end);
      externalError = false;
      touched = false;
      emit();
    }
    function selectSegment(segment: number) {
      if (
        !input.readOnly &&
        !input.disabled &&
        options.current.padOnBlur &&
        input.value
      ) {
        const [h, m = ""] = input.value.split(":");
        const next =
          segment === 1
            ? (h ? h.padStart(2, "0") : "") + ":" + m
            : h +
              (input.value.includes(":")
                ? ":" + (m ? m.padStart(2, "0") : "")
                : "");
        if (next !== input.value) {
          input.value = next;
          emit();
        }
      }
      input.focus();
      const colon = input.value.indexOf(":");
      input.setSelectionRange(
        segment === 1 && colon >= 0 ? colon + 1 : 0,
        segment === 0 && colon >= 0 ? colon : input.value.length,
      );
      paintSelection();
    }
    function finish(event?: FocusEvent) {
      if (input.disabled || input.readOnly) return;
      const group = input.closest(".day-time-range");
      const next = event?.relatedTarget as HTMLElement | null;
      if (
        group &&
        next?.matches?.("[data-time-input]") &&
        next.closest(".day-time-range") === group
      )
        return;
      if (options.current.padOnBlur) {
        const next = padTimeDraft(input.value);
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
        event.defaultPrevented ||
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
        const edit = editTimeDraft(
          input.value,
          start,
          end,
          event.data,
          options.current.autoAdvance,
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
          deleteTimeDraft(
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
      const next = normalizeTimeDraft(input.value);
      if (next === null) {
        input.value = accepted;
        paint();
        return;
      }
      input.value = next;
      accepted = next;
      revision++;
      options.current.onChange?.(next, paint());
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
      input.value = normalizeTimeDraft(input.value) ?? accepted;
      emit();
    });
    listen("paste", (event) => event.preventDefault());
    listen("drop", (event) => event.preventDefault());
    listen("click", () => {
      if (input.selectionStart !== input.selectionEnd || !input.value) return;
      selectSegment(
        input.value.includes(":") &&
          (input.selectionStart ?? 0) > input.value.indexOf(":")
          ? 1
          : 0,
      );
    });
    listen("keydown", (event) => {
      if (
        event.defaultPrevented ||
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
        selectSegment(event.key === "ArrowLeft" ? 0 : 1);
      } else if (event.key === "Enter" || event.key === "Escape") {
        if (
          event.key === "Escape" &&
          input.closest('dialog[open], [role="dialog"]')
        )
          return;
        event.preventDefault();
        if (
          event.key === "Enter" &&
          !input.value &&
          options.current.enterUsesPlaceholder
        ) {
          const next = normalizeTimeDraft(input.placeholder);
          if (next && validateTimeDraft(next, rules()).status === "valid") {
            input.value = next;
            emit();
          }
        }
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
      cancelFade,
      rangeSelection: (selection) => {
        rangeSelection = selection;
        paintSelection();
      },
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
      cancelFade();
      abort.abort();
      observer.disconnect();
      bindings.delete(input);
    };
  }, []);
  useLayoutEffect(() => {
    const input = inputRef.current!;
    if (value !== undefined) setTimeValue(input, value);
    // Revalidate changed rules and external status without making drafts touched.
    else bindings.get(input)?.externalError(false);
  }, [value, min, max, allow24HourEnd, status, props["aria-invalid"]]);
  const variables = Object.fromEntries(
    Object.entries(theme ?? {}).map(([key, entry]) => [`--time-${key}`, entry]),
  );
  return (
    <span
      ref={rootRef}
      className="time-input"
      data-size={size}
      data-variant={variant}
      data-status={status}
      style={
        { ...variables, width, textAlign: align, ...style } as CSSProperties
      }
    >
      <span className="time-input-display" aria-hidden="true">
        <span data-time-placeholder="" />
        <span data-time-hour="" />
        <span data-time-separator="" />
        <span data-time-minute="" />
      </span>
      <input
        {...native}
        placeholder={placeholder}
        ref={inputRef}
        className={["time-input-native", className].filter(Boolean).join(" ")}
        data-time-input=""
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
