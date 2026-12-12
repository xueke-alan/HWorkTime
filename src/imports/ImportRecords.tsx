import Btn from "../components/Btn";
import Modal from "../components/DeferredModal";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  ChecksIcon,
  InfoIcon,
  ListDetailsIcon,
  TrashIcon,
  WarningIcon,
} from "../tabler-icons";
import { useLanguage } from "../ApplicationTheme";
import { records, useImportRecords } from "./records";
import {
  afterHistoryExit,
  afterHistorySkeleton,
  reconcileHistoryEntries,
  revealHistoryGroup,
  type HistoryEntry,
} from "./history-motion";
export function ImportHistoryMergeButton() {
  const {
    historyMode,
    historyVisible,
    historyTransitioning,
    historyLoadStatus,
    historyCardCount,
    historyPresented,
    mergeBusy,
    actionBusy,
    canMerge,
    merge,
  } = useImportRecords();
  useLanguage();
  const dataShown =
    historyLoadStatus === "ready" &&
    (historyCardCount === 0 || historyPresented);
  // This button belongs to the permanently mounted history page. Its heading
  // owns entry/exit; another fade or mount would change the moving grid.
  return (
    <Btn
      id="mergeImports"
      htmlType="button"
      color="primary"
      variant="text"
      size="small"
      loading={mergeBusy}
      loadingPlacement="overlay"
      iconSize={14}
      gap={4}
      icon={
        <ListDetailsIcon size={14} className="ui-icon" aria-hidden="true" />
      }
      aria-busy={mergeBusy}
      autoInsertSpace={false}
      disabled={
        !historyMode ||
        !historyVisible ||
        historyTransitioning ||
        !dataShown ||
        !canMerge ||
        mergeBusy ||
        actionBusy
      }
      aria-hidden={!historyMode}
      inert={!historyMode}
      onClick={merge}
      className="import-history-merge import-history-busy-button"
    >
      <span className="import-history-button-label">
        {WorkTimeApp.i18n.t("import.mergeByMonth")}
      </span>
    </Btn>
  );
}
export function ImportHistoryAction({
  fromDetail = false,
}: { fromDetail?: boolean } = {}) {
  const {
    historyMode,
    historyAction,
    actionBusy,
    mergeBusy,
    confirmHistoryAction,
    cancelHistoryAction,
  } = useImportRecords();
  useLanguage();
  const currentAction =
    historyAction && !!historyAction.fromDetail === fromDetail
      ? historyAction
      : null;
  // Preserve the confirmation's content while the modal finishes closing.
  const [lastAction, setLastAction] = useState(currentAction);
  if (currentAction && currentAction !== lastAction)
    setLastAction(currentAction);
  const action = currentAction || lastAction;
  const { t } = WorkTimeApp.i18n;
  const busy = actionBusy || mergeBusy;
  const deleting = action?.kind === "delete";
  const classified = action?.kind === "classified";
  const [summary, ...details] = (action?.message || "").split("\n");
  return (
    <Modal
      modalRender={(content) => (
        <div
          id={deleting ? "deleteImportDialog" : "importHistoryAction"}
          aria-busy={busy}
        >
          {content}
        </div>
      )}
      rootClassName="import-history-modal-root"
      className="import-history-modal"
      open={!!currentAction && (fromDetail || historyMode)}
      getContainer={false}
      scrollLock={false}
      destroyOnHidden
      title={t(
        deleting
          ? "copy.3c06abe116"
          : classified
            ? "import.merge"
            : "import.confirmMerge",
      )}
      width="100%"
      closable={false}
      keyboard={!busy}
      mask={{ closable: !busy, blur: false }}
      onCancel={cancelHistoryAction}
      footer={
        classified ? (
          <div className="import-history-action-buttons">
            <Btn
              id="cancelHistoryAction"
              htmlType="button"
              type="primary"
              onClick={cancelHistoryAction}
              autoFocus
            >
              {t("import.acknowledge")}
            </Btn>
          </div>
        ) : (
          <div className="import-history-action-buttons">
            <Btn
              id="cancelHistoryAction"
              htmlType="button"
              disabled={busy}
              onClick={cancelHistoryAction}
              autoFocus
            >
              {t("copy.4d0b4688c7")}
            </Btn>
            <Btn
              id={deleting ? "confirmDeleteImport" : "confirmMergeImports"}
              htmlType="button"
              danger={deleting}
              type="primary"
              loading={busy}
              loadingPlacement="overlay"
              wrap
              aria-busy={busy}
              autoInsertSpace={false}
              className="import-history-busy-button"
              disabled={busy}
              onClick={confirmHistoryAction}
            >
              <span className="import-history-button-label">
                {t(deleting ? "copy.3c06abe116" : "import.confirmMerge")}
              </span>
            </Btn>
          </div>
        )
      }
    >
      <div
        id="importHistoryActionSummary"
        className={`import-history-action-copy${action?.error ? " warnings" : ""}`}
        role={action?.error ? "alert" : "status"}
      >
        <p>{summary}</p>
        {deleting && action?.dateRange && (
          <div className="import-history-action-range">
            <time dateTime={action.dateRange.start}>
              {action.dateRange.start.replaceAll("-", "/")}
            </time>
            {action.dateRange.end !== action.dateRange.start && (
              <>
                <span>–</span>
                <time dateTime={action.dateRange.end}>
                  {action.dateRange.end.replaceAll("-", "/")}
                </time>
              </>
            )}
          </div>
        )}
        {details.map((detail, index) => (
          <p className="import-history-action-detail" key={index}>
            {detail}
          </p>
        ))}
      </div>
    </Modal>
  );
}
function DeleteImportButton({
  id,
  disabled,
}: {
  id: string;
  disabled: boolean;
}) {
  return (
    <Btn
      type="text"
      danger
      data-delete-import={id}
      disabled={disabled}
      aria-label={WorkTimeApp.i18n.t("oa.remove")}
      icon={<TrashIcon className="ui-icon" aria-hidden="true" />}
    />
  );
}

export function ImportSourceDeleteButton() {
  const { sourceImportId, actionBusy, mergeBusy, historyTransitioning } =
    useImportRecords();
  useLanguage();
  return sourceImportId ? (
    <DeleteImportButton
      id={sourceImportId}
      disabled={actionBusy || mergeBusy || historyTransitioning}
    />
  ) : null;
}

export function ImportRows() {
  const { rows } = useImportRecords();
  useLanguage();
  return (
    <div id="importRows" className="import-parsed-list">
      {rows.map((row, index) => {
        const information = [row.anomaly, row.conflict]
          .filter(Boolean)
          .join("\n");
        const StatusIcon = row.anomaly ? WarningIcon : InfoIcon;
        return (
          <article key={row.date + "-" + index} data-left-motion-row="">
            <strong className="import-record-date">
              {row.date.replaceAll("-", "/")}
              {information && (
                <span
                  className={
                    row.anomaly
                      ? "import-record-anomaly"
                      : "import-record-conflict"
                  }
                  role="img"
                  tabIndex={0}
                  aria-label={information}
                  data-hint="detail"
                  data-hint-text={information}
                >
                  <StatusIcon className="ui-icon" aria-hidden="true" />
                </span>
              )}
            </strong>
            <span
              className={
                row.restDay ? "import-record-rest-day" : "import-record-time"
              }
            >
              {row.restDay || row.time}
            </span>
          </article>
        );
      })}
    </div>
  );
}
export function ImportHistory() {
  const { historySession = 0 } = useImportRecords();
  // Every visit owns new skeleton/content effects. Only the count survives
  // navigation; old hook state and card data must not bypass the next skeleton.
  return <ImportHistorySession key={historySession} />;
}
function ImportHistorySession() {
  const {
    historySession,
    history,
    actionBusy,
    mergeBusy,
    historyMode,
    historyLoadStatus = "ready",
    historyCardCount = 0,
    historyLoadError,
    historyVisible,
    historyTransitioning,
    historySkeletonElapsed = true,
    historyRevealed,
    retryHistory,
  } = useImportRecords();
  useLanguage();
  const container = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const revealed = useRef(historyRevealed);
  const rowReveals = useRef(
    new Set<{ finished: Promise<void>; cancel(): void }>(),
  );
  const [skeletonExited, setSkeletonExited] = useState(!!historyRevealed);
  const firstKeys = useRef<Map<string, string> | null>(null);
  if (!firstKeys.current && history.length)
    firstKeys.current = new Map(
      history.map((log, index) => [log.id, `history-slot-${index}`]),
    );
  const hasCards = historyCardCount > 0;
  const loadFailed = historyLoadStatus === "error";
  // Wait for entry before starting, but let an active crossfade leave with its
  // page. Cleaning it up when exit begins would reveal every card at once.
  const revealBlocked = historyTransitioning && !historyRevealed;
  useLayoutEffect(() => {
    if (
      !historyVisible ||
      !historyMode ||
      historyTransitioning ||
      historySkeletonElapsed ||
      historyRevealed ||
      !hasCards ||
      loadFailed ||
      !container.current
    )
      return;
    return afterHistorySkeleton(container.current, () => {
      if (records.historySession === historySession)
        records.historySkeletonElapsed = true;
    });
  }, [
    historySession,
    historyVisible,
    historyMode,
    historyTransitioning,
    historySkeletonElapsed,
    historyRevealed,
    hasCards,
    loadFailed,
  ]);
  useLayoutEffect(() => {
    if (
      revealed.current ||
      !historyVisible ||
      !historyMode ||
      revealBlocked ||
      historyLoadStatus !== "ready" ||
      !historySkeletonElapsed ||
      !history.length ||
      !cards.current
    )
      return;
    const element = cards.current;
    const document = element.ownerDocument;
    let cancel: (() => void) | null = null;
    const markPresented = () => {
      if (records.historySession === historySession)
        records.historyPresented = true;
    };
    const reveal = () => {
      if (revealed.current || records.historySession !== historySession) return;
      const count = document.getElementById("importHistoryDates");
      if (!count) return;
      cancel = revealHistoryGroup(
        [
          ...Array.from(
            element.querySelectorAll<HTMLElement>(".import-history-content"),
          ),
          count,
        ],
        Array.from(
          element.querySelectorAll<HTMLElement>(".import-history-skeleton"),
        ),
        () => {
          setSkeletonExited(true);
          markPresented();
        },
        markPresented,
      );
      if (!cancel) return;
      revealed.current = true;
      records.historyRevealed = true;
    };
    document.addEventListener("visibilitychange", reveal);
    reveal();
    return () => {
      document.removeEventListener("visibilitychange", reveal);
      cancel?.();
    };
  }, [
    historyVisible,
    historyMode,
    revealBlocked,
    historyLoadStatus,
    historySkeletonElapsed,
    history.length,
    historySession,
  ]);
  // Hydration can add rows after the page's measured entry has finished. Give
  // the coordinator those rows before paint so it can stage them during entry.
  useLayoutEffect(() => {
    if (!historyVisible || !historyMode) {
      rowReveals.current.forEach((reveal) => reveal.cancel());
      rowReveals.current.clear();
      return;
    }
    const element = container.current;
    const revealRows = WorkTimeApp.ui?.revealSidebarRows;
    if (!element || !revealRows) return;
    const document = element.ownerDocument;
    const reveal = () => {
      const rows = Array.from(
        element.querySelectorAll<HTMLElement>("[data-left-motion-row]"),
      );
      if (!rows.length) return;
      const handle = revealRows(rows);
      if (!handle) return;
      rowReveals.current.add(handle);
      void handle.finished.then(() => rowReveals.current.delete(handle));
    };
    document.addEventListener("visibilitychange", reveal);
    reveal();
    return () => document.removeEventListener("visibilitychange", reveal);
  }, [
    historyVisible,
    historyMode,
    historyTransitioning,
    historyLoadStatus,
    historyCardCount,
    historyRevealed,
    historySkeletonElapsed,
    history,
  ]);
  useLayoutEffect(() => {
    const running = rowReveals.current;
    return () => running.forEach((reveal) => reveal.cancel());
  }, []);
  const [list, setList] = useState(() => ({
    source: history,
    entries: reconcileHistoryEntries([], history),
  }));
  if (history !== list.source)
    setList({
      source: history,
      entries: reconcileHistoryEntries(list.entries, history),
    });
  const finishExit = useCallback((id: string) => {
    setList((current) => ({
      ...current,
      entries: current.entries.filter(
        (entry) => entry.log.id !== id || !entry.leaving,
      ),
    }));
  }, []);
  const loading =
    historyLoadStatus === "idle" ||
    historyLoadStatus === "loading" ||
    (historyLoadStatus === "ready" &&
      hasCards &&
      !historyRevealed &&
      !historySkeletonElapsed);
  const { t } = WorkTimeApp.i18n;
  const skeleton = !skeletonExited && hasCards;
  return (
    <div
      id="importHistoryList"
      ref={container}
      aria-busy={!loadFailed && (loading || skeleton)}
    >
      {historyLoadStatus === "error" ? (
        <div
          className="import-history-load-error"
          role="alert"
          data-left-motion-row=""
        >
          <p>{historyLoadError}</p>
          <Btn size="small" htmlType="button" onClick={retryHistory}>
            {t("copy.e2d53a6d3a")}
          </Btn>
        </div>
      ) : (
        <div ref={cards} className="import-history-cards">
          {loading
            ? Array.from({ length: historyCardCount }, (_, index) => (
                <ImportHistoryEntry
                  key={`history-slot-${index}`}
                  skeleton
                  preparing
                  busy
                  onExit={finishExit}
                />
              ))
            : list.entries.map((entry) => (
                <ImportHistoryEntry
                  key={firstKeys.current?.get(entry.log.id) ?? entry.log.id}
                  entry={entry}
                  skeleton={skeleton}
                  preparing={!historyRevealed}
                  busy={actionBusy || mergeBusy}
                  onExit={finishExit}
                />
              ))}
          {!loading && !list.entries.length && (
            <p className="import-history-empty" data-left-motion-row="">
              {t("import.historyEmpty")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function ImportHistoryCount({
  mode,
}: { mode?: "history" | "results" } = {}) {
  const {
    historyCountMode = true,
    historyLoadStatus = "ready",
    historyRevealed,
    historyCardCount = 0,
    historyValidDates,
    resultsCountText,
  } = useImportRecords();
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const showingHistory = mode ? mode === "history" : historyCountMode;
  const preparing =
    !historyRevealed && historyLoadStatus !== "error" && historyCardCount > 0;
  return (
    <span className="import-history-count-slot">
      <span
        id={mode === "results" ? "importResultsCount" : "importHistoryCount"}
        className="muted"
        aria-live="polite"
      >
        {showingHistory ? (
          <>
            <span>
              {t("import.historyRecords", { count: String(historyCardCount) })}
            </span>
            <span
              id="importHistoryDates"
              className={preparing ? "is-history-preparing" : undefined}
            >
              {historyValidDates != null && (
                <>
                  {" "}
                  ·{" "}
                  {t("import.historyDates", {
                    count: String(historyValidDates),
                  })}
                </>
              )}
            </span>
          </>
        ) : (
          resultsCountText
        )}
      </span>
    </span>
  );
}

function ImportHistoryEntry({
  entry,
  skeleton,
  preparing,
  busy,
  onExit,
}: {
  entry?: HistoryEntry;
  skeleton: boolean;
  preparing: boolean;
  busy: boolean;
  onExit: (id: string) => void;
}) {
  const log = entry?.log;
  const leaving = entry?.leaving ?? false;
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!log || !leaving || !element.current) return;
    return afterHistoryExit(element.current, () => onExit(log.id));
  }, [leaving, log, onExit]);
  const { t } = WorkTimeApp.i18n;
  return (
    <div
      ref={element}
      data-left-motion-row=""
      className={`import-history-entry${leaving ? " is-leaving" : ""}`}
      inert={leaving || skeleton}
      aria-hidden={leaving || undefined}
    >
      <div className="import-history-entry-clip">
        <article className="import-history-item" data-history-id={log?.id}>
          {skeleton && <ImportHistorySkeleton />}
          {log && (
            <>
              <button
                type="button"
                className="import-history-open"
                data-view-import={log.id}
                disabled={busy || leaving}
                aria-label={`${t("oa.details")} ${log.title}`}
              />
              <div
                className={`import-history-face import-history-content${preparing ? " is-history-preparing" : ""}`}
              >
                <div className="row between" data-history-reveal-row="">
                  <h3>{log.title}</h3>
                  <div className="row">
                    <DeleteImportButton
                      id={log.id}
                      disabled={busy || leaving}
                    />
                  </div>
                </div>
                <div className="import-history-meta">
                  <div data-history-reveal-row="">
                    <ImportHistoryPlainNumbers>
                      {t("import.importedAt", { time: log.when })}
                    </ImportHistoryPlainNumbers>
                  </div>
                  <div data-history-reveal-row="">
                    {t("oa.records", { count: String(log.count) })}
                    {" · "}
                    <span className="import-history-workdays">
                      <ImportHistoryPlainNumbers>
                        {t("import.monthWorkdays", {
                          recorded: String(log.recordedWorkdays),
                          count: String(log.workdays),
                        })}
                      </ImportHistoryPlainNumbers>
                      {log.workdays > 0 &&
                        log.recordedWorkdays === log.workdays && (
                          <ChecksIcon
                            size="1em"
                            className="import-history-complete"
                          />
                        )}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </article>
      </div>
    </div>
  );
}

function ImportHistoryPlainNumbers({ children }: { children: string }) {
  return (
    <span>
      {children.split(/(\d+)/).map((part, index) =>
        index % 2 ? (
          <span key={index} className="import-history-plain-number">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}

function ImportHistorySkeleton() {
  return (
    <div
      className="import-history-face import-history-skeleton"
      aria-hidden="true"
    >
      <div className="row between" data-history-reveal-row="">
        <h3>
          <span className="history-skeleton-title" />
        </h3>
        <div className="row">
          <span className="history-skeleton-action">
            <span className="history-skeleton-icon" />
          </span>
        </div>
      </div>
      <div className="import-history-meta">
        <div data-history-reveal-row="">
          <span className="history-skeleton-range" />
        </div>
        <div data-history-reveal-row="">
          <span className="history-skeleton-meta" />
        </div>
      </div>
    </div>
  );
}
