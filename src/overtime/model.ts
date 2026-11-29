export interface ApplicationContext {
  date: string;
  workStart: string;
  workEnd: string;
  averageMinutes: number | null;
}

export interface ApplicationFields {
  name: string;
  department: string;
  officeLocation: string;
  start: string;
  end: string;
  overtimeContent: string;
  averageHours: string;
}

export const cachedKeys = [
  "name",
  "department",
  "officeLocation",
  "start",
  "end",
  "averageHours",
] as const;
export const cacheKey = "worktime.overtimeApplication.v1";

export function cacheFields(fields: ApplicationFields) {
  return Object.fromEntries(cachedKeys.map((key) => [key, fields[key]]));
}

export function initialFields(
  context: ApplicationContext,
  cached: unknown,
): ApplicationFields {
  const next = new Date(context.date + "T12:00:00Z");
  if (context.workEnd <= context.workStart)
    next.setUTCDate(next.getUTCDate() + 1);
  const fields: ApplicationFields = {
    name: "",
    department: "",
    officeLocation: "",
    start: context.date + "T" + context.workStart,
    end: next.toISOString().slice(0, 10) + "T" + context.workEnd,
    overtimeContent: "",
    averageHours: Number.isFinite(context.averageMinutes)
      ? (context.averageMinutes! / 60).toFixed(2)
      : "",
  };
  if (cached && typeof cached === "object") {
    for (const key of cachedKeys) {
      const value = (cached as Record<string, unknown>)[key];
      if (typeof value === "string") fields[key] = value;
    }
  }
  return fields;
}

export function validDateTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const date = new Date(value + ":00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value
  );
}

export function validateFields(fields: ApplicationFields, screenshot: boolean) {
  if (Object.values(fields).some((value) => !value.trim()) || !screenshot)
    return "required";
  if (
    !validDateTime(fields.start) ||
    !validDateTime(fields.end) ||
    fields.end <= fields.start
  )
    return "invalidPeriod";
  if (!Number.isFinite(Number(fields.averageHours))) return "invalidHours";
  return null;
}

export function templateValues(fields: ApplicationFields) {
  return {
    name: fields.name.trim(),
    department: fields.department.trim(),
    officeLocation: fields.officeLocation.trim(),
    overtimePeriod:
      fields.start.replace("T", " ") + " – " + fields.end.replace("T", " "),
    overtimeContent: fields.overtimeContent.trim(),
    averageHours: Number(fields.averageHours).toFixed(2),
  };
}

export function downloadName(fields: ApplicationFields) {
  const name = fields.name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  return `加班申请表_${name}_${fields.start.slice(0, 10)}.xlsx`;
}
