import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type FormEvent,
} from "react";
import Button from "antd/es/button";
import Input from "antd/es/input";
import Modal from "antd/es/modal";
import Tabs from "antd/es/tabs";
import NumberInput from "../components/NumberInput";
import TimeInput from "../components/TimeInput";
import TimeRange from "../components/TimeRange";
import { SidebarHeader } from "../workspace/SidebarLayout";
import { useLanguage } from "../ApplicationTheme";
import { TrashIcon } from "../tabler-icons";
import {
  cacheFields,
  cacheKey,
  cachedKeys,
  detailTabs,
  downloadName,
  endsNextDay,
  expectedHours,
  expectedMinutes,
  initialFields,
  templateValues,
  validAverageHours,
  validateFields,
  type ApplicationContext,
  type ApplicationFields,
  type MissingField,
} from "./model";
import { templateStorage, type StoredTemplate } from "./storage";
import { pastedImage, readScreenshot, type ScreenshotSource } from "./image";
import type { watchClipboardOcr } from "./clipboard-ocr";
import type { OcrPhase } from "./ocr";
import type { TemplateError } from "./template";

declare const __WORKTIME_FILE_BUNDLE__: boolean;
const loadOcr =
  typeof __WORKTIME_FILE_BUNDLE__ !== "undefined" && __WORKTIME_FILE_BUNDLE__
    ? undefined
    : () => import("./ocr");
const loadClipboardOcr =
  typeof __WORKTIME_FILE_BUNDLE__ !== "undefined" && __WORKTIME_FILE_BUNDLE__
    ? undefined
    : () => import("./clipboard-ocr");

function recognizeImage(
  load: NonNullable<typeof loadOcr>,
  image: ScreenshotSource,
  signal: AbortSignal,
  onProgress: (phase: OcrPhase) => void,
) {
  return Promise.all([load(), image.preparePng()]).then(
    ([{ recognizeScreenshot }, prepared]) =>
      recognizeScreenshot(prepared, signal, onProgress),
  );
}

const t = (key: string, values?: Record<string, string>) =>
  WorkTimeApp.i18n.t("overtime." + key, values);
const ocrPhaseStatus: Record<OcrPhase, string> = {
  downloading: "ocrDownloading",
  loading: "ocrLoading",
  recognizing: "ocrWorking",
};
type TemplateFeedback = Pick<TemplateError, "code"> &
  Partial<Pick<TemplateError, "detail" | "location">> & {
    parse?: boolean;
  };
type ApplicationFeedback = string | TemplateFeedback | MissingField;

const missingFieldMessages: Partial<Record<MissingField["field"], string>> = {
  start: "requiredStart",
  end: "requiredEnd",
  requirementScreenshot: "requiredScreenshot",
};
const missingFieldLabels: Partial<Record<MissingField["field"], string>> = {
  averageHours: "averageHoursLabel",
  overtimeContent: "overtimeContentShort",
  projectName: "projectNameShort",
};

function templateFailure(cause: unknown, fallback: string): TemplateFeedback {
  if (!cause || typeof cause !== "object") return { code: fallback };
  const { code, detail, location } = cause as Partial<TemplateError>;
  const known = [
    "invalidTemplate",
    "templateArchive",
    "templateEncryptedOrLegacy",
    "unknownPlaceholder",
    "screenshotCell",
    "missingScreenshot",
    "invalidImage",
  ];
  if (typeof code !== "string" || !known.includes(code))
    return { code: fallback };
  return { code, detail, location };
}

function errorMessage(error: ApplicationFeedback) {
  if (typeof error === "string") return t(error);
  if ("field" in error) {
    const { field } = error;
    const message = missingFieldMessages[field];
    if (message) return t(message);
    return t("requiredField", { field: t(missingFieldLabels[field] ?? field) });
  }
  const reason = t(
    error.code,
    error.detail ? { placeholder: `{{${error.detail}}}` } : undefined,
  );
  const message = error.location ? `${reason} · ${error.location}` : reason;
  return error.parse ? t("templateParseError", { reason: message }) : message;
}

type EditableField = Exclude<
  keyof ApplicationFields,
  "overtimeDays" | "overtimeDate" | "averageHours"
>;
const shortLabel = (key: string) => t(key + "Short");
function actionIcon(href: string) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <use href={href} />
    </svg>
  );
}
function completionMark(complete: boolean) {
  return (
    <svg
      className="overtime-completion-mark"
      data-complete={complete}
      viewBox="0 0 24 24"
      role="img"
      aria-label={t(complete ? "fieldComplete" : "fieldIncomplete")}
      focusable="false"
    >
      <use href={complete ? "#icon-circle-check" : "#icon-circle-asterisk"} />
    </svg>
  );
}
type ApplicationDraft = {
  fields: Omit<ApplicationFields, "averageHours">;
  screenshot: ScreenshotSource | null;
};
type ScreenshotText = {
  image: ScreenshotSource;
  status: "ready" | "empty" | "filtered" | "failed";
  text: string;
};
const drafts = new Map<string, ApplicationDraft>();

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

export default function ApplicationForm({
  context,
}: {
  context: ApplicationContext;
}) {
  useLanguage();
  const [cache] = useState(readCache);
  const [initial] = useState(() => {
    const { averageHours, ...fields } = initialFields(context, cache.value);
    return {
      averageHours,
      draft: drafts.get(context.date) ?? { fields, screenshot: null },
    };
  });
  const [averageHours, setAverageHours] = useState(initial.averageHours);
  const [draft, setDraft] = useState(initial.draft);
  const currentDraft = useRef(initial.draft);
  const { screenshot } = draft;
  const fields = { ...draft.fields, averageHours };
  const [detailTab, setDetailTab] = useState<string>(detailTabs[0].key);
  const detailTabIndex = detailTabs.findIndex(({ key }) => key === detailTab);
  const estimatedMinutes = expectedMinutes(context, fields);
  const [template, setTemplate] = useState<StoredTemplate | null>(null);
  const [previewState, setPreview] = useState<{
    image: ScreenshotSource;
    url: string;
    loaded: boolean;
  } | null>(null);
  const preview = previewState?.image === screenshot ? previewState.url : "";
  const previewLoaded = !!preview && previewState?.loaded;
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState<ApplicationFeedback>("");
  const [showValidation, setShowValidation] = useState(false);
  const [warning, setWarning] = useState(cache.failed);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [screenshotText, setScreenshotText] = useState<ScreenshotText | null>(
    null,
  );
  const [ocrAttempt, setOcrAttempt] = useState(0);
  const [ocrProgress, setOcrProgress] = useState<{
    image: ScreenshotSource;
    phase: OcrPhase;
  } | null>(null);
  const ocrAvailable = !!loadOcr && globalThis.location?.protocol !== "file:";
  const ocrResult =
    screenshotText?.image === screenshot ? screenshotText : null;
  const ocrPending = ocrAvailable && !!screenshot && !ocrResult;
  const ocrStatus = !ocrAvailable
    ? "ocrNeedsSite"
    : ocrPending
      ? ocrProgress?.image === screenshot
        ? ocrPhaseStatus[ocrProgress.phase]
        : "ocrPreparing"
      : ocrResult?.status === "ready"
        ? "ocrReady"
        : ocrResult?.status === "failed"
          ? "ocrFailed"
          : ocrResult?.status === "filtered"
            ? "ocrFiltered"
            : "ocrEmpty";
  const ocrLabel = t(
    ocrPending
      ? ocrStatus
      : ocrResult?.status === "failed"
        ? "ocrRetry"
        : "ocrFill",
  );
  const templateInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageArea = useRef<HTMLDivElement>(null);
  const reasonInput = useRef<ComponentRef<typeof Input.TextArea>>(null);
  const alive = useRef(true);
  const templateGeneration = useRef(0);
  const imageRequest = useRef<object | null>(null);
  const clipboardOcr = useRef<ReturnType<typeof watchClipboardOcr>>(undefined);
  useEffect(() => {
    alive.current = true;
    let active = true;
    async function restoreTemplate() {
      try {
        const stored = await templateStorage();
        if (!active) return;
        if (stored) {
          const { inspectTemplate } = await import("./template");
          await inspectTemplate(stored.bytes);
          if (active) setTemplate((current) => current ?? stored);
          return;
        }
      } catch {
        if (active) setWarning(true);
      }
      if (!active) return;
      try {
        const { defaultTemplate } = await import("./default-template");
        if (active) setTemplate((current) => current ?? defaultTemplate);
      } catch (cause) {
        if (active && templateGeneration.current === 0)
          setError({
            parse: true,
            ...templateFailure(cause, "templateParserUnavailable"),
          });
      }
    }
    void restoreTemplate();
    return () => {
      active = false;
      alive.current = false;
      imageRequest.current = null;
    };
  }, []);
  useEffect(() => {
    const load = loadOcr;
    if (!ocrAvailable || !load || !loadClipboardOcr) return;
    let active = true;
    void load()
      .then(({ warmOcr }) => warmOcr())
      .catch(() => {}); // Recognition can retry a failed warm-up when a screenshot is added.
    void loadClipboardOcr()
      .then(({ watchClipboardOcr }) => {
        if (!active) return;
        clipboardOcr.current = watchClipboardOcr(
          () => !imageRequest.current && !currentDraft.current.screenshot,
          (image, signal, onProgress) =>
            recognizeImage(load, image, signal, onProgress),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
      clipboardOcr.current?.dispose();
      clipboardOcr.current = undefined;
    };
  }, [ocrAvailable]);
  useEffect(() => {
    if (!screenshot) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(screenshot.file);
    setPreview({ image: screenshot, url, loaded: false });
    return () => URL.revokeObjectURL(url);
  }, [screenshot]);
  useEffect(() => {
    if (!screenshot || !previewLoaded) return;
    const load = loadOcr;
    if (!ocrAvailable || !load) {
      // Export can retry the preparation and report a failure if it persists.
      void screenshot.preparePng().catch(() => {});
      return;
    }
    const request = new AbortController();
    const { signal } = request;
    const candidate = clipboardOcr.current?.take();
    setOcrProgress(null);
    const onProgress = (phase: OcrPhase) => {
      if (!signal.aborted) setOcrProgress({ image: screenshot, phase });
    };
    async function recognize(
      image: ScreenshotSource,
      load: NonNullable<typeof loadOcr>,
    ) {
      if (candidate) {
        const result = await candidate.reuse(image, signal, onProgress);
        if (result) return result;
      }
      signal.throwIfAborted();
      return recognizeImage(load, image, signal, onProgress);
    }
    void recognize(screenshot, load)
      .then(({ text, filtered }) => {
        if (signal.aborted) return;
        setScreenshotText({
          image: screenshot,
          status: text ? "ready" : filtered ? "filtered" : "empty",
          text,
        });
      })
      .catch(() => {
        if (signal.aborted) return;
        setScreenshotText({ image: screenshot, status: "failed", text: "" });
      });
    return () => {
      request.abort();
      candidate?.cancel();
    };
  }, [screenshot, previewLoaded, ocrAttempt, ocrAvailable]);
  function updateDraft(changes: Partial<ApplicationDraft>) {
    const next = { ...currentDraft.current, ...changes };
    currentDraft.current = next;
    drafts.set(context.date, next);
    setDraft(next);
  }
  function change(key: EditableField, value: string) {
    const next = { ...currentDraft.current.fields, [key]: value };
    updateDraft({ fields: next });
    setError("");
    if (!cachedKeys.some((cachedKey) => cachedKey === key)) return;
    try {
      localStorage.setItem(cacheKey, JSON.stringify(cacheFields(next)));
    } catch {
      setWarning(true);
    }
  }
  function fillScreenshotText() {
    if (
      imageLoading ||
      !ocrResult ||
      currentDraft.current.screenshot !== ocrResult.image
    )
      return;
    if (ocrResult.status === "failed") {
      setOcrProgress(null);
      setScreenshotText(null);
      setOcrAttempt((attempt) => attempt + 1);
    } else {
      change("overtimeContent", ocrResult.text);
      reasonInput.current?.focus({ preventScroll: true });
    }
  }
  async function loadTemplate(file: File) {
    const generation = ++templateGeneration.current;
    const fileIssue = !/\.xlsx$/i.test(file.name)
      ? "templateExtension"
      : file.size > 20 * 1024 * 1024
        ? "templateTooLarge"
        : null;
    if (fileIssue) {
      setLoading(false);
      setError({ parse: true, code: fileIssue });
      return;
    }
    setLoading(true);
    setError("");
    let fallback = "templateReadFailed";
    try {
      const bytes = await file.arrayBuffer();
      fallback = "templateParserUnavailable";
      const { inspectTemplate } = await import("./template");
      fallback = "invalidTemplate";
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
        setError({ parse: true, ...templateFailure(cause, fallback) });
    } finally {
      if (alive.current && generation === templateGeneration.current)
        setLoading(false);
    }
  }
  async function loadImage(file: File) {
    const request = (imageRequest.current = {});
    clipboardOcr.current?.invalidateRead();
    setImageLoading(true);
    setError("");
    try {
      const image = await readScreenshot(file);
      if (imageRequest.current === request) updateDraft({ screenshot: image });
    } catch {
      if (imageRequest.current === request) setError("invalidImage");
    } finally {
      if (imageRequest.current === request) {
        imageRequest.current = null;
        setImageLoading(false);
      }
    }
  }
  async function download(event: FormEvent) {
    event.preventDefault();
    if (
      busy ||
      loading ||
      imageLoading ||
      (screenshot && !previewLoaded) ||
      !template
    )
      return;
    const invalid = validateFields(fields, !!screenshot);
    setShowValidation(!!invalid);
    if (invalid) {
      if (typeof invalid !== "string") {
        const incompleteTab = detailTabs.find(({ fields: keys }) =>
          keys.some((key) => key === invalid.field),
        );
        if (incompleteTab) setDetailTab(incompleteTab.key);
      }
      setError(invalid);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const [{ fillTemplate }, image] = await Promise.all([
        import("./template"),
        screenshot!.preparePng().catch(() => {
          throw { code: "invalidImage" };
        }),
      ]);
      if (!alive.current || currentDraft.current.screenshot !== screenshot)
        return;
      const bytes = await fillTemplate(
        template.bytes,
        templateValues(fields, expectedHours(context, fields)),
        image,
      );
      if (!alive.current || currentDraft.current.screenshot !== screenshot)
        return;
      const blob = new Blob([new Uint8Array(bytes)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = downloadName(template.name, fields);
      document.body.append(link);
      try {
        link.click();
        if (drafts.get(context.date) === draft) drafts.delete(context.date);
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (cause) {
      if (alive.current && currentDraft.current.screenshot === screenshot)
        setError(templateFailure(cause, "exportFailed"));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const nextDay = endsNextDay(fields);
  const averageComplete = validAverageHours(fields.averageHours);
  const periodComplete = estimatedMinutes !== null;
  const reasonComplete = !!fields.overtimeContent.trim();
  const footerError = error && errorMessage(error);
  const parseError =
    typeof error !== "string" && "parse" in error && error.parse;
  const fieldValidation = (complete: boolean) => {
    const invalid = showValidation && !complete;
    return {
      status: invalid ? ("error" as const) : undefined,
      "aria-invalid": invalid || undefined,
    };
  };
  return (
    <section
      id="overtimeApplication"
      data-sidebar-page=""
      className="overtime-application"
      aria-labelledby="overtimeApplicationTitle"
    >
      <SidebarHeader className="overtime-application-header">
        <h2 id="overtimeApplicationTitle">{t("title")}</h2>
      </SidebarHeader>
      <form
        className="overtime-form"
        onSubmit={download}
        autoComplete="off"
        noValidate
      >
        <div className="overtime-form-content">
          <div
            className="overtime-form-row overtime-summary-row"
            data-sidebar-motion-group=""
          >
            <div className="field overtime-average-hours">
              <label
                className="overtime-caption"
                htmlFor="overtime-averageHours"
                title={t("averageHours")}
              >
                {completionMark(averageComplete)}
                {t("averageHoursLabel")}
              </label>
              <NumberInput
                id="overtime-averageHours"
                defaultValue={initial.averageHours}
                precision={2}
                unit="h"
                align="center"
                aria-required="true"
                {...fieldValidation(averageComplete)}
                onChange={(value) => {
                  setAverageHours(value);
                  setError("");
                }}
              />
            </div>
            <div className="field overtime-period">
              <div className="label">
                <span
                  id="overtime-period-label"
                  className="overtime-caption"
                  title={t("overtimeDateLabel", {
                    date: fields.overtimeDate.replaceAll("-", "/"),
                  })}
                >
                  {completionMark(periodComplete)}
                  <span>
                    {shortLabel("overtimePeriod")}
                    <output className="overtime-estimated-hours">
                      {estimatedMinutes !== null &&
                        t("expectedHoursLabel", {
                          hours: (estimatedMinutes / 60).toFixed(1),
                        })}
                    </output>
                    {nextDay && (
                      <span className="overtime-next-day" aria-hidden="true">
                        +1
                      </span>
                    )}
                  </span>
                </span>
              </div>
              <TimeRange
                labelledBy="overtime-period-label"
                start={
                  <TimeInput
                    id="overtime-start"
                    aria-label={t("start")}
                    value={fields.start}
                    aria-required="true"
                    {...fieldValidation(periodComplete)}
                    onChange={(value) => change("start", value)}
                  />
                }
                end={
                  <TimeInput
                    id="overtime-end"
                    aria-label={t(nextDay ? "endNextDay" : "end")}
                    value={fields.end}
                    aria-required="true"
                    {...fieldValidation(periodComplete)}
                    onChange={(value) => change("end", value)}
                  />
                }
              />
            </div>
          </div>
          <div className="field" data-sidebar-motion-group="">
            <label id="overtime-screenshot-label" className="overtime-caption">
              {completionMark(!!screenshot)}
              {t("requirementScreenshot")}
            </label>
            <div
              id="overtime-screenshot"
              ref={imageArea}
              className="overtime-screenshot"
              data-has-image={!!screenshot}
              role="group"
              tabIndex={0}
              aria-labelledby="overtime-screenshot-label"
              aria-describedby={
                screenshot ? undefined : "overtime-paste-shortcut"
              }
              aria-invalid={showValidation && !screenshot ? true : undefined}
              aria-busy={imageLoading}
              onClick={(event) => {
                if (
                  !(event.target as Element).closest("button, [role='button']")
                )
                  event.currentTarget.focus({ preventScroll: true });
              }}
              onPaste={(event) => {
                const file = pastedImage(event.clipboardData);
                if (file) {
                  event.preventDefault();
                  void loadImage(file);
                }
              }}
            >
              {screenshot ? (
                preview && (
                  <>
                    <img
                      className="overtime-image-thumbnail"
                      src={preview}
                      alt={t("requirementScreenshot")}
                      onLoad={() =>
                        setPreview((current) =>
                          current?.url === preview && !current.loaded
                            ? { ...current, loaded: true }
                            : current,
                        )
                      }
                      role="button"
                      aria-label={t("previewImage")}
                      tabIndex={0}
                      draggable={false}
                      onClick={() => setPreviewOpen(true)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setPreviewOpen(true);
                        }
                      }}
                    />
                    <Button
                      className="overtime-image-remove"
                      htmlType="button"
                      size="small"
                      color="danger"
                      variant="outlined"
                      aria-label={t("removeImage")}
                      title={t("removeImage")}
                      icon={<TrashIcon size={18} />}
                      onClick={() => {
                        imageRequest.current = null;
                        setImageLoading(false);
                        updateDraft({ screenshot: null });
                        setPreviewOpen(false);
                        imageArea.current?.focus({ preventScroll: true });
                      }}
                    />
                  </>
                )
              ) : (
                <>
                  <Button
                    htmlType="button"
                    className="overtime-image-picker"
                    aria-label={t("chooseImage")}
                    title={t("chooseImage")}
                    icon={
                      <svg
                        className="ui-icon"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        focusable="false"
                      >
                        <use href="#icon-photo-plus" />
                      </svg>
                    }
                    onClick={() => imageInput.current?.click()}
                    loading={imageLoading}
                  />
                  <span className="overtime-image-or">{t("imageOr")}</span>
                  <kbd
                    id="overtime-paste-shortcut"
                    className="overtime-image-paste"
                    title={t("pasteImage")}
                  >
                    Ctrl + V
                  </kbd>
                </>
              )}
              {screenshot && (
                <Button
                  className="overtime-ocr-fill"
                  htmlType="button"
                  aria-controls="overtime-overtimeContent"
                  aria-label={ocrLabel}
                  title={ocrLabel}
                  icon={actionIcon("#icon-text-scan-ai")}
                  disabled={imageLoading || !ocrAvailable || !ocrResult}
                  loading={ocrPending}
                  onClick={fillScreenshotText}
                />
              )}
              {screenshot && (
                <p
                  className="overtime-ocr-status"
                  data-status={ocrStatus}
                  role="status"
                  hidden={imageLoading}
                >
                  {t(ocrStatus)}
                </p>
              )}
            </div>
          </div>
          <div className="field" data-sidebar-motion-group="">
            <label
              className="overtime-caption"
              htmlFor="overtime-overtimeContent"
              title={t("overtimeContent")}
            >
              {completionMark(reasonComplete)}
              {shortLabel("overtimeContent")}
            </label>
            <div className="overtime-reason-row">
              <Input.TextArea
                id="overtime-overtimeContent"
                aria-label={t("overtimeContent")}
                className="hw-field overtime-reason"
                required
                {...fieldValidation(reasonComplete)}
                autoComplete="off"
                ref={reasonInput}
                rows={3}
                value={fields.overtimeContent}
                onChange={(event) =>
                  change("overtimeContent", event.target.value)
                }
              />
            </div>
          </div>
          <Tabs
            id="overtime-details"
            data-sidebar-motion-group=""
            className="overtime-detail-tabs"
            classNames={{ body: "overtime-detail-track" }}
            size="small"
            tabBarGutter={10}
            activeKey={detailTab}
            onChange={setDetailTab}
            styles={{
              body: { transform: `translateX(${-100 * detailTabIndex}%)` },
            }}
            items={detailTabs.map(({ key, label, fields: keys }) => ({
              key,
              forceRender: true,
              label: (
                <span className="overtime-caption">
                  {completionMark(
                    keys.every((field) => !!fields[field].trim()),
                  )}
                  {t(label)}
                </span>
              ),
              children: (
                <div
                  className="overtime-form-row overtime-detail-row"
                  inert={detailTab !== key}
                >
                  {keys.map((field) => (
                    <Input
                      key={field}
                      id={"overtime-" + field}
                      className="hw-field"
                      aria-label={t(field)}
                      placeholder={
                        field === "projectGroup" ? t(field) : shortLabel(field)
                      }
                      value={fields[field]}
                      required={detailTab === key}
                      {...fieldValidation(!!fields[field].trim())}
                      onChange={(event) => change(field, event.target.value)}
                    />
                  ))}
                </div>
              ),
            }))}
          />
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
        <div className="overtime-form-footer">
          {warning && (
            <p className="notice" data-sidebar-motion-group="" role="status">
              {t("storageWarning")}
            </p>
          )}
          {footerError && (
            <p
              className="warnings"
              role="alert"
              data-sidebar-motion-group=""
              data-template-error={parseError || undefined}
              title={parseError ? footerError : undefined}
            >
              {footerError}
            </p>
          )}
          <div className="overtime-form-actions" data-sidebar-motion-group="">
            <Button
              htmlType="button"
              icon={actionIcon("#icon-file-type-xls")}
              loading={loading}
              disabled={busy}
              onClick={() => templateInput.current?.click()}
            >
              {t("replaceTemplate")}
            </Button>
            <Button
              htmlType="submit"
              type="primary"
              icon={actionIcon("#icon-download")}
              loading={busy}
              disabled={
                loading ||
                imageLoading ||
                (!!screenshot && !previewLoaded) ||
                !template
              }
            >
              {t("download")}
            </Button>
          </div>
        </div>
      </form>
      {screenshot && preview && (
        <Modal
          rootClassName="overtime-preview-modal"
          open={previewOpen}
          onCancel={() => setPreviewOpen(false)}
          title={t("previewImage")}
          centered
          destroyOnHidden
          footer={null}
          width="fit-content"
        >
          <img
            className="overtime-preview-image"
            src={preview}
            alt={t("requirementScreenshot")}
            width={screenshot.width}
            height={screenshot.height}
            style={{
              inlineSize: `min(${screenshot.width}px, var(--overtime-preview-image-height) * ${screenshot.width / screenshot.height})`,
            }}
          />
        </Modal>
      )}
    </section>
  );
}
