import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import {
  formatNumberValue,
  normalizeNumberDraft,
  stepNumberValue,
  validateNumberDraft,
  type NumberRules,
  type NumberValidation,
} from "./number-input-model";
import { fieldState, fieldAttribute, validationChanges } from "./field-paint";
import "./number-input.css";
export type { NumberRules, NumberValidation } from "./number-input-model";

export interface NumberInputHandle {
  focus(): void;
  selectAll(): void;
  getInput(): HTMLInputElement | null;
}
export interface NumberInputTheme {
  color?: string;
  background?: string;
  border?: string;
  accent?: string;
  danger?: string;
  radius?: string;
  height?: string;
}
export interface NumberInputProps
  extends
    Omit<
      InputHTMLAttributes<HTMLInputElement>,
      | "value"
      | "defaultValue"
      | "onChange"
      | "size"
      | "type"
      | "min"
      | "max"
      | "step"
    >,
    NumberRules {
  value?: number | string | null;
  defaultValue?: number | string | null;
  emptyValue?: number | null;
  step?: number;
  icon?: ReactNode;
  unit?: string;
  onChange?: (text: string, meta: NumberValidation) => void;
  onCommit?: (value: number | null) => void;
  onValidationChange?: (meta: NumberValidation) => void;
  size?: "small" | "middle" | "large";
  width?: CSSProperties["width"];
  align?: "left" | "center" | "right";
  variant?: "outlined" | "filled" | "borderless";
  status?: "error" | "warning";
  theme?: NumberInputTheme;
  ref?: Ref<NumberInputHandle>;
}
interface Binding {
  set(value: number | string | null): void;
  validate(): NumberValidation;
  step(direction: 1 | -1): void;
}
const bindings = new WeakMap<HTMLInputElement, Binding>();
export function stepNumericValue(input: HTMLInputElement, direction: 1 | -1) {
  bindings.get(input)?.step(direction);
}
export function setNumericValue(
  input: HTMLInputElement,
  value: number | string | null,
) {
  const binding = bindings.get(input);
  if (binding) binding.set(value);
  else input.value = value === null || value === "" ? "" : String(value);
}
export function validateNumericValue(
  input: HTMLInputElement,
): NumberValidation {
  return (
    bindings.get(input)?.validate() ??
    validateNumberDraft(input.value, {
      precision: 1,
      required: input.required && !input.disabled,
      min: input.min === "" ? undefined : Number(input.min),
      max: input.max === "" ? undefined : Number(input.max),
    })
  );
}
export function getNumericValue(input: HTMLInputElement): number | null {
  return validateNumericValue(input).value;
}

export default function NumberInput(props: NumberInputProps) {
  const {
    value,
    defaultValue,
    emptyValue = null,
    precision = 1,
    step = 1,
    min,
    max,
    icon,
    unit,
    onChange,
    onCommit,
    onValidationChange,
    size = "large",
    width,
    align = "center",
    variant = "outlined",
    status,
    theme,
    ref,
    className,
    style,
    ...native
  } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const options = useRef(props);
  options.current = { ...props, precision, step, emptyValue };
  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    selectAll: () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    },
    getInput: () => inputRef.current,
  }));
  useLayoutEffect(() => {
    const input = inputRef.current!,
      root = rootRef.current!;
    let exact: number | null = null,
      accepted = "",
      observed = "",
      edited = false;
    const notifyValidation = validationChanges<NumberValidation>();
    let composing = false,
      touched = false,
      revision = 0;
    const rules = (): NumberRules => ({
      precision: options.current.precision,
      required: input.required && !input.disabled,
      min: input.min === "" ? undefined : Number(input.min),
      max: input.max === "" ? undefined : Number(input.max),
    });
    function paint() {
      // A controller may restore a draft after a language or view change.
      if (input.value !== observed) {
        edited = true;
        accepted = observed = input.value;
      }
      const limits = rules();
      const meta = validateNumberDraft(
        input.value,
        limits,
        edited ? undefined : exact,
      );
      fieldState(
        root,
        input,
        meta.status === "invalid" ||
          (touched && meta.status === "incomplete") ||
          options.current.status === "error" ||
          options.current["aria-invalid"] === true ||
          options.current["aria-invalid"] === "true",
      );
      fieldAttribute(input, "aria-valuenow", meta.value);
      fieldAttribute(input, "aria-valuemin", limits.min);
      fieldAttribute(input, "aria-valuemax", limits.max);
      input.setCustomValidity(
        !input.disabled &&
          (meta.status === "invalid" || meta.status === "incomplete")
          ? "Invalid number"
          : "",
      );
      notifyValidation(meta, options.current.onValidationChange);
      return meta;
    }
    function set(next: number | string | null) {
      revision++;
      touched = false;
      const text = next === null ? "" : String(next);
      const number = text === "" ? options.current.emptyValue : Number(text);
      exact =
        number !== null && number !== undefined && Number.isFinite(number)
          ? number
          : null;
      input.value =
        exact === null
          ? text
          : formatNumberValue(exact, options.current.precision);
      accepted = observed = input.value;
      edited = false;
      paint();
    }
    function changed() {
      if (composing) return;
      if (
        input.disabled ||
        input.readOnly ||
        normalizeNumberDraft(input.value, options.current.precision) === null
      ) {
        input.value = accepted;
        return;
      }
      revision++;
      edited = true;
      accepted = observed = input.value;
      const result = paint();
      options.current.onChange?.(input.value, result);
    }
    function finish() {
      touched = true;
      if (input.value === "" && options.current.emptyValue !== null) {
        input.value = String(options.current.emptyValue);
        edited = true;
      }
      const meta = paint();
      if (meta.normalized !== null) input.value = meta.normalized;
      accepted = observed = input.value;
      if (meta.status === "valid" || meta.status === "empty")
        options.current.onCommit?.(meta.value);
      paint();
    }
    function stepBy(direction: 1 | -1) {
      if (input.disabled || input.readOnly || composing) return;
      const next = stepNumberValue(
        paint().value ?? 0,
        direction * (options.current.step ?? 1),
        rules(),
      );
      input.value = formatNumberValue(next, options.current.precision);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const abort = new AbortController();
    const listen = (type: string, callback: EventListener) =>
      input.addEventListener(type, callback, { signal: abort.signal });
    listen("beforeinput", (event) => {
      const e = event as InputEvent;
      if (e.isComposing || !e.data || !e.inputType.startsWith("insert")) return;
      const text =
        input.value.slice(0, input.selectionStart ?? 0) +
        e.data +
        input.value.slice(input.selectionEnd ?? 0);
      if (normalizeNumberDraft(text, options.current.precision) === null)
        e.preventDefault();
    });
    listen("input", changed);
    listen("compositionstart", () => {
      composing = true;
    });
    listen("compositionend", () => {
      composing = false;
      changed();
    });
    listen("blur", finish);
    listen("keydown", (event) => {
      const e = event as KeyboardEvent;
      if (
        input.disabled ||
        input.readOnly ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        stepBy(e.key === "ArrowUp" ? 1 : -1);
      } else if (e.key === "Enter") finish();
    });
    const initialValue = () =>
      options.current.value !== undefined
        ? options.current.value
        : options.current.defaultValue !== undefined
          ? options.current.defaultValue
          : (options.current.emptyValue ?? null);
    const reset = (event: Event) => {
      const beforeReset = revision;
      queueMicrotask(() => {
        if (
          !event.defaultPrevented &&
          bindings.has(input) &&
          revision === beforeReset
        )
          set(initialValue());
      });
    };
    input.form?.addEventListener("reset", reset, { signal: abort.signal });
    const observer = new MutationObserver(paint);
    observer.observe(input, {
      attributes: true,
      attributeFilter: ["min", "max", "required", "disabled", "readonly"],
    });
    bindings.set(input, { set, validate: paint, step: stepBy });
    set(initialValue());
    return () => {
      abort.abort();
      observer.disconnect();
      bindings.delete(input);
    };
  }, []);
  useLayoutEffect(() => {
    if (value !== undefined) setNumericValue(inputRef.current!, value);
    else bindings.get(inputRef.current!)?.validate();
  }, [value, min, max, precision, status, props["aria-invalid"]]);
  const initialValue =
    value !== undefined
      ? value
      : defaultValue !== undefined
        ? defaultValue
        : emptyValue;
  const initial =
    initialValue === null || initialValue === "" ? emptyValue : initialValue;
  const variables = Object.fromEntries(
    Object.entries(theme ?? {}).map(([key, entry]) => [
      `--number-${key}`,
      entry,
    ]),
  );
  return (
    <span
      ref={rootRef}
      className="number-input"
      data-size={size}
      data-variant={variant}
      data-status={status}
      style={{ ...variables, width, ...style } as CSSProperties}
    >
      <span className="number-input-icon" aria-hidden="true">
        {icon}
      </span>
      <input
        {...native}
        ref={inputRef}
        type="text"
        role="spinbutton"
        aria-valuemin={min}
        aria-valuemax={max}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        min={min}
        max={max}
        step={step}
        data-number-input=""
        className={["number-input-native", className].filter(Boolean).join(" ")}
        style={{ textAlign: align }}
        defaultValue={
          initial === null || initial === ""
            ? ""
            : formatNumberValue(Number(initial), precision)
        }
      />
      <span className="number-input-unit" aria-hidden="true">
        {unit}
      </span>
    </span>
  );
}
