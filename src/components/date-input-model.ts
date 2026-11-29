export interface DateRules {
  required?: boolean;
  min?: string;
  max?: string;
}

export interface DateValidation {
  status: "empty" | "incomplete" | "valid" | "invalid";
  yearError: boolean;
  monthError: boolean;
  dayError: boolean;
  rangeError: boolean;
  normalized: string | null;
}

export function dateParts(text: string): string[] {
  const parts = text.split("-");
  while (parts.length < 3) parts.push("");
  return parts;
}

export function joinDateParts(parts: string[], separators = 0): string {
  if (!parts.some(Boolean)) return "";
  // Reveal each separator when its preceding segment is complete. Keep slots
  // already reached by navigation or editing so later values cannot shift left.
  const count = Math.max(
    separators,
    parts[2] || parts[1].length === 2
      ? 2
      : parts[1] || parts[0].length === 4
        ? 1
        : 0,
  );
  return parts.slice(0, count + 1).join("-");
}

/** Compact input reserves four year digits, then two month and two day digits. */
export function normalizeDateDraft(text: string): string | null {
  if (!/^[0-9-]*$/.test(text)) return null;
  if (text.includes("-"))
    return /^\d{0,4}-\d{0,2}(?:-\d{0,2})?$/.test(text)
      ? joinDateParts(dateParts(text), text.split("-").length - 1)
      : null;
  if (text.length > 8) return null;
  if (text.length < 4) return text;
  return joinDateParts([text.slice(0, 4), text.slice(4, 6), text.slice(6)]);
}

export function padDateDraft(text: string): string {
  return joinDateParts(
    dateParts(text).map((part, i) =>
      i && part ? part.padStart(2, "0") : part,
    ),
    text.split("-").length - 1,
  );
}

export function validateDateDraft(
  text: string,
  rules: DateRules = {},
  touched = false,
): DateValidation {
  const [year, month, day] = dateParts(text);
  const y = Number(year),
    m = Number(month),
    d = Number(day);
  const shape = /^\d{0,4}(?:-\d{0,2})?(?:-\d{0,2})?$/.test(text);
  const needsParts = touched && (!!text || !!rules.required);
  const yearError =
    !shape ||
    (!!year && year.length === 4 && (y < 1 || y > 9999)) ||
    (needsParts && year.length !== 4);
  const monthError =
    (!!month && ((month.length === 2 && m < 1) || m > 12)) ||
    (needsParts && month.length !== 2);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const dayError =
    (!!day &&
      ((day.length === 2 && d < 1) ||
        d > 31 ||
        (!monthError && m >= 1 && d > days[m - 1]))) ||
    (needsParts && day.length !== 2);
  const complete =
    shape && year.length === 4 && month.length === 2 && day.length === 2;
  const rangeError =
    complete &&
    !yearError &&
    !monthError &&
    !dayError &&
    ((!!rules.min && text < rules.min) || (!!rules.max && text > rules.max));
  const status =
    yearError || monthError || dayError || rangeError
      ? "invalid"
      : !text
        ? "empty"
        : complete
          ? "valid"
          : "incomplete";
  return {
    status,
    yearError,
    monthError,
    dayError,
    rangeError,
    normalized: status === "valid" ? text : null,
  };
}

export interface DateEdit {
  text: string;
  start: number;
  end: number;
  segment: number;
}

export function dateSegmentAt(text: string, position: number): number {
  return Math.min(2, (text.slice(0, position).match(/-/g) ?? []).length);
}

export function dateSegmentRange(
  text: string,
  segment: number,
): [number, number] {
  const parts = dateParts(text);
  const start = parts
    .slice(0, segment)
    .reduce((n, part) => n + part.length + 1, 0);
  return [start, start + parts[segment].length];
}

export function editDateDraft(
  text: string,
  start: number,
  end: number,
  data: string,
  autoAdvance = true,
  emptySegment = 0,
): DateEdit | null {
  if (!/^\d+$/.test(data)) return null;
  const all = start === 0 && end === text.length;
  const parts = all && text ? ["", "", ""] : dateParts(text);
  const segment =
    all && text ? 0 : text ? dateSegmentAt(text, start) : emptySegment;
  const [offset] = dateSegmentRange(text, segment);
  // A full selection accepts a compact numeric replacement. Never redistribute
  // digits across date segments during a partial replacement.
  if (all && segment === 0 && data.length > 1) {
    const next = normalizeDateDraft(data);
    if (next === null) return null;
    const target = autoAdvance
      ? data.length >= 6
        ? 2
        : data.length >= 4
          ? 1
          : 0
      : 0;
    const [from, to] = dateSegmentRange(next, target);
    return {
      text: next,
      start: target ? from : data.length,
      end: target ? to : data.length,
      segment: target,
    };
  }
  const from = all ? 0 : Math.max(0, start - offset);
  const to = all
    ? parts[segment].length
    : Math.max(from, Math.min(parts[segment].length, end - offset));
  // Crossing a separator clears selected digits, preserving their segment slots.
  if (!all && end > offset + parts[segment].length) {
    for (let i = segment + 1; i < 3; i++) {
      const [partStart] = dateSegmentRange(text, i);
      parts[i] = parts[i].slice(Math.max(0, end - partStart));
    }
  }
  const nextPart =
    parts[segment].slice(0, from) + data + parts[segment].slice(to);
  const width = segment === 0 ? 4 : 2;
  if (nextPart.length > width) return null;
  parts[segment] = nextPart;
  const next = joinDateParts(parts, all ? 0 : text.split("-").length - 1);
  const target =
    autoAdvance && nextPart.length === width
      ? Math.min(2, segment + 1)
      : segment;
  const [targetStart, targetEnd] = dateSegmentRange(next, target);
  const caret = dateSegmentRange(next, segment)[0] + from + data.length;
  return {
    text: next,
    start: target !== segment ? targetStart : caret,
    end: target !== segment ? targetEnd : caret,
    segment: target,
  };
}

export function deleteDateDraft(
  text: string,
  start: number,
  end: number,
  backwards: boolean,
): DateEdit {
  if (start === 0 && end === text.length)
    return { text: "", start: 0, end: 0, segment: 0 };
  if (start === end) {
    if (backwards && start > 0) start--;
    else if (!backwards && end < text.length) end++;
    if (text.slice(start, end) === "-") {
      if (backwards && start > 0) start--;
      else if (!backwards && end < text.length) end++;
    }
  }
  const parts = dateParts(text).map((part, i) => {
    const [offset] = dateSegmentRange(text, i);
    return (
      part.slice(0, Math.max(0, start - offset)) +
      part.slice(Math.max(0, end - offset))
    );
  });
  // Recalculate trailing separators from the remaining digits. Nonempty later
  // segments still retain their slots, so deleting a year/month cannot shift them.
  const next = joinDateParts(parts);
  const caret = Math.min(start, next.length);
  return {
    text: next,
    start: caret,
    end: caret,
    segment: dateSegmentAt(next, caret),
  };
}
