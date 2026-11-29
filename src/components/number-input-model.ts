export interface NumberRules {
  precision?: number;
  min?: number;
  max?: number;
  required?: boolean;
}

export interface NumberValidation {
  status: "empty" | "incomplete" | "valid" | "invalid";
  value: number | null;
  normalized: string | null;
  rangeError: boolean;
  precisionError: boolean;
}

export function formatNumberValue(value: number, precision = 1): string {
  return (Object.is(value, -0) ? 0 : value).toFixed(precision);
}

export function normalizeNumberDraft(
  text: string,
  precision = 1,
): string | null {
  return new RegExp(
    `^-?\\d*${precision ? `(?:\\.\\d{0,${precision}})?` : ""}$`,
  ).test(text)
    ? text
    : null;
}

export function validateNumberDraft(
  text: string,
  rules: NumberRules = {},
  exact?: number | null,
): NumberValidation {
  const precision = rules.precision ?? 1;
  const empty = text === "";
  const incomplete = ["-", ".", "-."].includes(text);
  const precisionError = normalizeNumberDraft(text, precision) === null;
  const value = empty || incomplete ? null : (exact ?? Number(text));
  const invalid = precisionError || (value !== null && !Number.isFinite(value));
  const rangeError =
    value !== null &&
    ((rules.min !== undefined && value < rules.min) ||
      (rules.max !== undefined && value > rules.max));
  const status =
    invalid || rangeError || (empty && rules.required)
      ? "invalid"
      : empty
        ? "empty"
        : incomplete
          ? "incomplete"
          : "valid";
  return {
    status,
    value: status === "valid" ? value : null,
    normalized:
      status === "valid" ? formatNumberValue(value!, precision) : null,
    rangeError,
    precisionError,
  };
}

export function stepNumberValue(
  value: number,
  delta: number,
  rules: NumberRules,
): number {
  const scale = 10 ** (rules.precision ?? 1);
  const next = Math.round((value + delta) * scale) / scale;
  return Math.min(
    rules.max === undefined ? Infinity : Math.floor(rules.max * scale) / scale,
    Math.max(
      rules.min === undefined
        ? -Infinity
        : Math.ceil(rules.min * scale) / scale,
      next,
    ),
  );
}
