export interface TimeRules {
  required?: boolean;
  min?: string;
  max?: string;
  allow24HourEnd?: boolean;
}

export interface TimeValidation {
  status: "empty" | "incomplete" | "valid" | "invalid";
  hourError: boolean;
  minuteError: boolean;
  rangeError: boolean;
  normalized: string | null;
}

/** Compact text always reserves two digits for hours. Never guess HMM. */
export function normalizeTimeDraft(text: string): string | null {
  if (!/^[0-9:]*$/.test(text)) return null;
  const value = text;
  if (value === ":") return "";
  if (value.includes(":"))
    return /^\d{0,2}:\d{0,2}$/.test(value) ? value : null;
  if (value.length > 4) return null;
  return value.length >= 2 ? value.slice(0, 2) + ":" + value.slice(2) : value;
}

export function padTimeDraft(text: string): string {
  if (!text) return "";
  const [hour, minute = ""] = text.split(":");
  return (
    (hour ? hour.padStart(2, "0") : "") +
    ":" +
    (minute ? minute.padStart(2, "0") : "")
  );
}

export function validateTimeDraft(
  text: string,
  rules: TimeRules = {},
  touched = false,
): TimeValidation {
  const [hour, minute = ""] = text.split(":");
  const shape = /^\d{0,2}(?::\d{0,2})?$/.test(text);
  const hourNumber = Number(hour),
    minuteNumber = Number(minute);
  const hourError =
    !shape ||
    (!!hour && hourNumber > (rules.allow24HourEnd ? 24 : 23)) ||
    (touched && (text !== "" || !!rules.required) && hour.length !== 2);
  const minuteError =
    (!!minute &&
      (minuteNumber > 59 || (hourNumber === 24 && minuteNumber !== 0))) ||
    (touched && (text !== "" || !!rules.required) && minute.length !== 2);
  const complete = shape && hour.length === 2 && minute.length === 2;
  const minutes = hourNumber * 60 + minuteNumber;
  const asMinutes = (value: string) =>
    Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const rangeError =
    complete &&
    !hourError &&
    !minuteError &&
    ((!!rules.min && minutes < asMinutes(rules.min)) ||
      (!!rules.max && minutes > asMinutes(rules.max)));
  const status =
    hourError || minuteError || rangeError
      ? "invalid"
      : !text
        ? "empty"
        : complete
          ? "valid"
          : "incomplete";
  return {
    status,
    hourError,
    minuteError,
    rangeError,
    normalized: status === "valid" ? text : null,
  };
}

export interface TimeEdit {
  text: string;
  start: number;
  end: number;
}

/** Selection positions belong to the same native input used by the form. */
export function editTimeDraft(
  text: string,
  start: number,
  end: number,
  data: string,
  autoAdvance = true,
): TimeEdit | null {
  if (!/^\d+$/.test(data)) return null;
  // Whole-value replacement (including select-all) also accepts compact text.
  const next = normalizeTimeDraft(
    text.slice(0, start) + data + text.slice(end),
  );
  if (next === null) return null;
  const hourCompleted =
    start + data.length === 2 &&
    (text.indexOf(":") < 0 || start <= text.indexOf(":"));
  const position =
    start +
    data.length +
    (next.length > text.length + data.length - (end - start) ? 1 : 0);
  return {
    text: next,
    start: hourCompleted ? (autoAdvance ? 3 : 2) : position,
    end: hourCompleted ? (autoAdvance ? next.length : 2) : position,
  };
}

export function deleteTimeDraft(
  text: string,
  start: number,
  end: number,
  backwards: boolean,
): TimeEdit {
  if (start === 0 && end === text.length) return { text: "", start: 0, end: 0 };
  if (start === end) {
    if (backwards && start > 0) start--;
    else if (!backwards && end < text.length) end++;
    if (text.slice(start, end) === ":") {
      if (backwards && start > 0) start--;
      else if (!backwards && end < text.length) end++;
    }
  }
  // Keep the separator so deleting hours cannot shift minutes into hours.
  const selected = text.slice(start, end);
  const next =
    text.slice(0, start) +
    (selected.includes(":") ? ":" : "") +
    text.slice(end);
  return { text: next === ":" ? "" : next, start, end: start };
}
