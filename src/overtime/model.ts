export interface ApplicationContext {
  date: string;
  defaultsForDate(date: string): {
    workStart: string;
    workEnd: string;
    overtimeDays: number;
    averageMinutes: number | null;
  };
  duration(date: string, start: string, end: string, nextDay: boolean): number;
}

export interface ApplicationFields {
  projectGroup: string;
  name: string;
  employeeId: string;
  overtimeDate: string;
  officeLocation: string;
  start: string;
  end: string;
  overtimeContent: string;
  projectName: string;
  overtimeDays: string;
  averageHours: string;
}

export const cachedKeys = [
  "projectGroup",
  "name",
  "employeeId",
  "officeLocation",
] as const;
export const cacheKey = "worktime.overtimeApplication.v1";

export const templateFields = [
  "projectGroup",
  "name",
  "employeeId",
  "overtimeDate",
  "officeLocation",
  "overtimePeriod",
  "expectedHours",
  "overtimeContent",
  "projectName",
  "overtimeDays",
  "averageHours",
  "requirementScreenshot",
] as const;

export function cacheFields(fields: ApplicationFields) {
  return Object.fromEntries(cachedKeys.map((key) => [key, fields[key]]));
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
  );
}

export function dateFields(context: ApplicationContext, overtimeDate: string) {
  if (!validDate(overtimeDate))
    return {
      overtimeDate,
      start: "",
      end: "",
      overtimeDays: "",
      averageHours: "",
    };
  const { workStart, workEnd, overtimeDays, averageMinutes } =
    context.defaultsForDate(overtimeDate);
  return {
    overtimeDate,
    start: workStart,
    end: workEnd,
    overtimeDays: String(overtimeDays),
    averageHours:
      averageMinutes === null ? "" : (averageMinutes / 60).toFixed(2),
  };
}

export function initialFields(
  context: ApplicationContext,
  cached: unknown,
): ApplicationFields {
  const fields: ApplicationFields = {
    projectGroup: "",
    name: "",
    employeeId: "",
    officeLocation: "",
    overtimeContent: "",
    projectName: "",
    ...dateFields(context, context.date),
  };
  if (cached && typeof cached === "object") {
    const values = cached as Record<string, unknown>;
    for (const key of cachedKeys) {
      const value =
        key === "projectGroup"
          ? (values[key] ?? values.department)
          : values[key];
      if (typeof value === "string") fields[key] = value;
    }
  }
  return fields;
}

const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function endsNextDay({ start, end }: ApplicationFields) {
  return validTime(start) && validTime(end) && end < start;
}

function validPeriod(fields: ApplicationFields) {
  return (
    validDate(fields.overtimeDate) &&
    validTime(fields.start) &&
    validTime(fields.end) &&
    fields.start !== fields.end &&
    !(fields.overtimeDate === "9999-12-31" && endsNextDay(fields))
  );
}

export function expectedHours(
  context: ApplicationContext,
  fields: ApplicationFields,
) {
  if (!validPeriod(fields)) return "";
  const { overtimeDate, start, end } = fields;
  return (
    context.duration(overtimeDate, start, end, endsNextDay(fields)) / 60
  ).toFixed(2);
}

export function validateFields(fields: ApplicationFields, screenshot: boolean) {
  if (Object.values(fields).some((value) => !value.trim()) || !screenshot)
    return "required";
  if (!validPeriod(fields)) return "invalidPeriod";
  if (!Number.isFinite(Number(fields.averageHours))) return "invalidHours";
  return null;
}

export function templateValues(
  fields: ApplicationFields,
  expectedHours: string,
) {
  const { overtimeDate } = fields;
  const end = new Date(overtimeDate + "T00:00:00Z");
  if (endsNextDay(fields)) end.setUTCDate(end.getUTCDate() + 1);
  const projectGroup = fields.projectGroup.trim();
  return {
    projectGroup,
    department: projectGroup,
    name: fields.name.trim(),
    employeeId: fields.employeeId.trim(),
    overtimeDate,
    officeLocation: fields.officeLocation.trim(),
    overtimePeriod: `${overtimeDate} ${fields.start} – ${end.toISOString().slice(0, 10)} ${fields.end}`,
    expectedHours,
    overtimeContent: fields.overtimeContent.trim(),
    projectName: fields.projectName.trim(),
    overtimeDays: fields.overtimeDays,
    averageHours: Number(fields.averageHours).toFixed(2),
  };
}

export function downloadName(fields: ApplicationFields) {
  const name = fields.name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  return `加班申请表_${name}_${fields.overtimeDate}.xlsx`;
}
