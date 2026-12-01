import { useEffect, useRef, useState, type FormEvent } from "react";
import Button from "antd/es/button";
import Input from "antd/es/input";
import DateInput from "../components/DateInput";
import TimeInput from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { SidebarHeader } from "../workspace/SidebarLayout";
import { useLanguage } from "../ApplicationTheme";
import {
  cacheFields,
  cacheKey,
  cachedKeys,
  dateFields,
  downloadName,
  endsNextDay,
  expectedHours,
  initialFields,
  templateFields,
  templateValues,
  validateFields,
  type ApplicationContext,
  type ApplicationFields,
} from "./model";
import { useApplication } from "./state";
import { templateStorage, type StoredTemplate } from "./storage";
import { pastedImage, readScreenshot } from "./image";
import type { Screenshot } from "./template";

const t = (key: string) => WorkTimeApp.i18n.t("overtime." + key);
type EditableField = Exclude<keyof ApplicationFields, "overtimeDays">;
const shortLabel = (key: string) => t(key + "Short");
function readCache() {
  try {
    return {
      value: JSON.parse(localStorage.getItem(cacheKey) || "null"),
      failed: false,
    };
  } catch {
    return { value: null, failed: true };
  }
}

function ApplicationForm({ context }: { context: ApplicationContext }) {
  useLanguage();
  const [cache] = useState(readCache);
  const [fields, setFields] = useState(() =>
    initialFields(context, cache.value),
  );
  const estimatedHours = expectedHours(context, fields);
  const [template, setTemplate] = useState<StoredTemplate | null>(null);
  const [screenshot, setScreenshot] = useState<Screenshot | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [warning, setWarning] = useState(cache.failed);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const templateInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const alive = useRef(true);
  const templateGeneration = useRef(0);
  const imageGeneration = useRef(0);
  useEffect(() => {
    alive.current = true;
    const generation = templateGeneration.current;
    void templateStorage()
      .then(async (stored) => {
        if (!stored) return;
        const { inspectTemplate } = await import("./template");
        await inspectTemplate(stored.bytes);
        if (alive.current && templateGeneration.current === generation)
          setTemplate(stored);
      })
      .catch(() => {
        if (alive.current && templateGeneration.current === generation)
          setWarning(true);
      });
    form.current
      ?.querySelector<HTMLInputElement>("input:not([readonly])")
      ?.focus({ preventScroll: true });
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!screenshot) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(screenshot.bytes)], { type: "image/png" }),
    );
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [screenshot]);
  function change(key: EditableField, value: string) {
    const next =
      key === "overtimeDate"
        ? { ...fields, ...dateFields(context, value) }
        : { ...fields, [key]: value };
    setFields(next);
    setError("");
    if (!cachedKeys.some((cachedKey) => cachedKey === key)) return;
    try {
      localStorage.setItem(cacheKey, JSON.stringify(cacheFields(next)));
    } catch {
      setWarning(true);
    }
  }
  function failure(cause: unknown, fallback: string) {
    const code = cause instanceof Error ? cause.message : fallback;
    const known = [
      "invalidTemplate",
      "unknownPlaceholder",
      "screenshotCell",
      "missingScreenshot",
      "invalidImage",
    ];
    return known.includes(code) ? code : fallback;
  }
  async function loadTemplate(file: File) {
    const generation = ++templateGeneration.current;
    setLoading(true);
    setError("");
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 20 * 1024 * 1024)
        throw Error("invalidTemplate");
      const bytes = await file.arrayBuffer();
      const { inspectTemplate } = await import("./template");
      await inspectTemplate(bytes);
      if (!alive.current || generation !== templateGeneration.current) return;
      const next = { name: file.name, bytes };
      setTemplate(next);
      try {
        await templateStorage(next);
      } catch {
        if (alive.current) setWarning(true);
      }
    } catch (cause) {
      if (alive.current && generation === templateGeneration.current)
        setError(failure(cause, "invalidTemplate"));
    } finally {
      if (alive.current && generation === templateGeneration.current)
        setLoading(false);
    }
  }
  async function loadImage(file: File) {
    const generation = ++imageGeneration.current;
    setImageLoading(true);
    setError("");
    try {
      const image = await readScreenshot(file);
      if (alive.current && generation === imageGeneration.current)
        setScreenshot(image);
    } catch {
      if (alive.current && generation === imageGeneration.current)
        setError("invalidImage");
    } finally {
      if (alive.current && generation === imageGeneration.current)
        setImageLoading(false);
    }
  }
  async function download(event: FormEvent) {
    event.preventDefault();
    if (busy || loading || imageLoading) return;
    const invalid = validateFields(fields, !!screenshot);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (!template) {
      setError("templateRequired");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const { fillTemplate } = await import("./template");
      const bytes = await fillTemplate(
        template.bytes,
        templateValues(fields, estimatedHours),
        screenshot!,
      );
      if (!alive.current) return;
      const blob = new Blob([new Uint8Array(bytes)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = downloadName(fields);
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (cause) {
      if (alive.current) setError(failure(cause, "exportFailed"));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const field = (key: EditableField, type = "text") => (
    <div className="field">
      <label htmlFor={"overtime-" + key} title={t(key)}>
        {key === "projectGroup" ? t(key) : shortLabel(key)} *
      </label>
      <Input
        id={"overtime-" + key}
        aria-label={t(key)}
        className="hw-field"
        type={type}
        value={fields[key]}
        required
        autoComplete="off"
        step={type === "number" ? "any" : undefined}
        onChange={(event) => change(key, event.target.value)}
      />
    </div>
  );
  const computedField = (
    key: "expectedHours" | "overtimeDays",
    value: string,
  ) => (
    <div className="field">
      <label htmlFor={"overtime-" + key} title={t(key)}>
        {shortLabel(key)}
      </label>
      <Input
        id={"overtime-" + key}
        aria-label={t(key)}
        className="hw-field"
        value={value}
        readOnly
      />
    </div>
  );
  const nextDay = endsNextDay(fields);
  return (
    <section
      id="overtimeApplication"
      className="overtime-application"
      aria-labelledby="overtimeApplicationTitle"
    >
      <SidebarHeader className="overtime-application-header">
        <h2 id="overtimeApplicationTitle">{t("title")}</h2>
      </SidebarHeader>
      <form
        ref={form}
        className="overtime-form"
        onSubmit={download}
        autoComplete="off"
      >
        <div className="overtime-form-row overtime-summary-row">
          {computedField("overtimeDays", fields.overtimeDays)}
          {field("averageHours", "number")}
          {field("projectName")}
          {field("projectGroup")}
        </div>
        <div className="overtime-form-row">
          {field("name")}
          {field("employeeId")}
          {field("officeLocation")}
        </div>
        <div className="overtime-form-row overtime-time-row">
          <div className="field">
            <label htmlFor="overtime-overtimeDate" title={t("overtimeDate")}>
              {shortLabel("overtimeDate")} *
            </label>
            <DateInput
              id="overtime-overtimeDate"
              aria-label={t("overtimeDate")}
              min="1900-01-01"
              size="middle"
              value={fields.overtimeDate}
              required
              onChange={(value) => change("overtimeDate", value)}
            />
          </div>
          <div className="field overtime-period">
            <span
              id="overtime-period-label"
              className="label"
              title={t("overtimePeriod")}
            >
              {shortLabel("overtimePeriod")} *
              {nextDay && (
                <span className="overtime-next-day" aria-hidden="true">
                  +1
                </span>
              )}
            </span>
            <TimeRange
              labelledBy="overtime-period-label"
              start={
                <TimeInput
                  id="overtime-start"
                  aria-label={t("start")}
                  value={fields.start}
                  required
                  onChange={(value) => change("start", value)}
                />
              }
              end={
                <TimeInput
                  id="overtime-end"
                  aria-label={t(nextDay ? "endNextDay" : "end")}
                  value={fields.end}
                  required
                  onChange={(value) => change("end", value)}
                />
              }
            />
          </div>
          {computedField("expectedHours", estimatedHours)}
        </div>
        <div className="field">
          <label
            htmlFor="overtime-overtimeContent"
            title={t("overtimeContent")}
          >
            {shortLabel("overtimeContent")} *
          </label>
          <Input.TextArea
            id="overtime-overtimeContent"
            aria-label={t("overtimeContent")}
            className="hw-field"
            required
            autoComplete="off"
            rows={4}
            value={fields.overtimeContent}
            onChange={(event) => change("overtimeContent", event.target.value)}
          />
        </div>
        <div className="field">
          <label id="overtime-screenshot-label">
            {t("requirementScreenshot")} *
          </label>
          <div
            id="overtime-screenshot"
            className="overtime-screenshot"
            role="group"
            tabIndex={0}
            aria-labelledby="overtime-screenshot-label"
            aria-describedby="overtime-paste-hint"
            aria-busy={imageLoading}
            onPaste={(event) => {
              const file = pastedImage(event.clipboardData);
              if (file) {
                event.preventDefault();
                void loadImage(file);
              }
            }}
          >
            <p id="overtime-paste-hint">{t("pasteHint")}</p>
            {screenshot && preview && (
              <img src={preview} alt={t("requirementScreenshot")} />
            )}
            <div className="overtime-image-actions">
              <Button
                htmlType="button"
                onClick={() => imageInput.current?.click()}
                loading={imageLoading}
              >
                {t(screenshot ? "replaceImage" : "chooseImage")}
              </Button>
              {screenshot && (
                <Button
                  htmlType="button"
                  onClick={() => {
                    imageGeneration.current++;
                    setImageLoading(false);
                    setScreenshot(null);
                  }}
                >
                  {t("removeImage")}
                </Button>
              )}
            </div>
          </div>
        </div>
        <input
          ref={imageInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void loadImage(file);
          }}
        />
        <input
          ref={templateInput}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void loadTemplate(file);
          }}
        />
        <p className="overtime-template-name" role="status">
          {template ? template.name : t("noTemplate")}
        </p>
        <details className="overtime-template-help">
          <summary>{t("templateHelp")}</summary>
          <p>{t("templateHint")}</p>
          <ul>
            {templateFields.map((key) => (
              <li key={key}>
                <code>{"{{" + key + "}}"}</code> — {t(key)}
              </li>
            ))}
          </ul>
        </details>
        {warning && (
          <p className="notice" role="status">
            {t("storageWarning")}
          </p>
        )}
        {error && (
          <p className="warnings" role="alert">
            {t(error)}
          </p>
        )}
        <div className="overtime-form-actions">
          <Button
            htmlType="button"
            loading={loading}
            disabled={busy}
            onClick={() => templateInput.current?.click()}
          >
            {t("loadTemplate")}
          </Button>
          <Button
            htmlType="submit"
            type="primary"
            loading={busy}
            disabled={loading || imageLoading}
          >
            {t("download")}
          </Button>
        </div>
      </form>
    </section>
  );
}

export default function OvertimeApplication() {
  const { context } = useApplication();
  return context ? (
    <ApplicationForm key={context.session} context={context} />
  ) : null;
}
