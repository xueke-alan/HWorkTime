import { validateNumberDraft } from "../components/number-input-model";

export interface ApplicationContext {
  date: string;
  defaults: {
    workStart: string;
    workEnd: string;
    overtimeDays: number;
    averageMinutes: number | null;
    averageSourceDate: string | null;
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

export const detailTabs = [
  { key: "employee", label: "employeeTab", fields: ["name", "employeeId"] },
  {
    key: "project",
    label: "projectTab",
    fields: ["projectGroup", "projectName"],
  },
  { key: "location", label: "officeLocationShort", fields: ["officeLocation"] },
] as const;

const requiredFields = [
  "averageHours",
  "start",
  "end",
  "requirementScreenshot",
  "overtimeContent",
  ...detailTabs.flatMap(({ fields }) => [...fields]),
  "overtimeDate",
  "overtimeDays",
] as const;

export type MissingField = { field: (typeof requiredFields)[number] };

export const cachedKeys = [
  "projectGroup",
  "projectName",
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

export function cacheFields(
  fields: Pick<ApplicationFields, (typeof cachedKeys)[number]>,
) {
  return Object.fromEntries(cachedKeys.map((key) => [key, fields[key]]));
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
  );
}

function dateFields(context: ApplicationContext, overtimeDate: string) {
  if (!validDate(overtimeDate))
    return {
      overtimeDate,
      start: "",
      end: "",
      overtimeDays: "",
      averageHours: "",
    };
  const { workStart, workEnd, overtimeDays, averageMinutes } = context.defaults;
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

export function expectedMinutes(
  context: ApplicationContext,
  fields: ApplicationFields,
) {
  if (!validPeriod(fields)) return null;
  const { overtimeDate, start, end } = fields;
  return context.duration(overtimeDate, start, end, endsNextDay(fields));
}

export function expectedHours(
  context: ApplicationContext,
  fields: ApplicationFields,
) {
  const minutes = expectedMinutes(context, fields);
  return minutes === null ? "" : (minutes / 60).toFixed(2);
}

export function validAverageHours(value: string) {
  return validateNumberDraft(value, { precision: 2 }).status === "valid";
}

export function validateFields(fields: ApplicationFields, screenshot: boolean) {
  const field = requiredFields.find((key) =>
    key === "requirementScreenshot" ? !screenshot : !fields[key].trim(),
  );
  if (field) return { field } satisfies MissingField;
  if (!validPeriod(fields)) return "invalidPeriod";
  if (!validAverageHours(fields.averageHours)) return "invalidHours";
  return null;
}

function hoursWithUnit(value: string) {
  return value === "" ? "" : `${Number(value)}h`;
}

export function templateValues(
  fields: ApplicationFields,
  expectedHours: string,
) {
  const projectGroup = fields.projectGroup.trim();
  return {
    projectGroup,
    department: projectGroup,
    name: fields.name.trim(),
    employeeId: fields.employeeId.trim(),
    overtimeDate: fields.overtimeDate.replaceAll("-", "/"),
    officeLocation: fields.officeLocation.trim(),
    overtimePeriod: `${fields.start}-${fields.end}`,
    expectedHours: hoursWithUnit(expectedHours),
    overtimeContent: fields.overtimeContent.trim(),
    projectName: fields.projectName.trim(),
    overtimeDays: fields.overtimeDays,
    averageHours:
      fields.averageHours === "" ? "" : String(Number(fields.averageHours)),
  };
}

export function downloadName(templateName: string, fields: ApplicationFields) {
  const sanitize = (value: string) =>
    value.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  const template = sanitize(templateName.replace(/\.xlsx$/i, ""));
  const date = fields.overtimeDate.replaceAll("-", "");
  return `${template}-${sanitize(fields.name)}-${date}.xlsx`;
}
