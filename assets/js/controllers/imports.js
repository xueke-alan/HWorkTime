"use strict";
/** imports controller. Instantiate once, then bind after all actions are connected. */
WorkTimeApp.ui.secondary.imports = function (options) {
  const events = WorkTimeApp.ui.createEventScope();
  const {
    element: $,
    core: C,
    escape: esc,
    model,
    application,
    actions,
    clock,
    importIndex,
    hydrateImports,
    clipboard,
  } = options;
  const view = WorkTimeApp.ui.importRecords;
  const { oaActions } = WorkTimeApp.ui.workspaceViews;
  let preview = null;
  let disposed = false;
  let importParseTimer = null;
  let inputRevision = 0;
  let importSaving = false;
  let historyCleanup = null;
  let historyRead = null;
  let historyRevision = 0;
  function anomalyReason(record) {
    if (!record.start && !record.end)
      return WorkTimeApp.i18n.t("copy.afaa05cdc4");
    if (!record.start) return WorkTimeApp.i18n.t("copy.447b0f2e6f");
    if (!record.end) return WorkTimeApp.i18n.t("copy.9236f52e70");
    const start = C.timeMin(record.start),
      end = C.timeMin(record.end);
    if (start === null || end === null)
      return WorkTimeApp.i18n.t("copy.8f73c836dc");
    if (!record.nextDay && end < start)
      return WorkTimeApp.i18n.t("copy.381c22871c");
    return "";
  }
  function describeRecord(record) {
    const restDay = record.status === "off";
    const time =
      record.start || record.end
        ? ((record.start || "") + " - " + (record.end || "")).trim()
        : "-";
    return {
      date: record.date,
      time:
        time + (record.nextDay ? WorkTimeApp.i18n.t("copy.c751037c58") : ""),
      restDay:
        restDay && !record.start && !record.end
          ? WorkTimeApp.i18n.t("copy.743a4ad0dd")
          : "",
      anomaly: restDay ? "" : anomalyReason(record),
    };
  }
  function recordCells(record) {
    return (
      '<strong class="import-record-date">' +
      esc(record.date.replace(/-/g, "/")) +
      (record.anomaly
        ? '<span class="import-record-anomaly" role="img" tabindex="0" data-hint="detail" aria-label="' +
          esc(record.anomaly) +
          '" data-hint-text="' +
          esc(record.anomaly) +
          '"><svg class="ui-icon" aria-hidden="true"><use href="#icon-warning" /></svg></span>'
        : "") +
      '</strong><span class="' +
      (record.restDay ? "import-record-rest-day" : "import-record-time") +
      '">' +
      esc(record.restDay || record.time) +
      "</span>"
    );
  }
  function stopResultsTransition() {
    WorkTimeApp.ui.sidebarTransition?.finish();
    view.historyTransitioning = false;
  }
  function transitionResults(mode, paint) {
    const transition = WorkTimeApp.ui.sidebarTransition;
    const to = $(
      mode === "history" ? "importHistoryPage" : "importResultsPage",
    );
    const scope = to.parentElement;
    const commit = () => {
      if (mode === "history") paint();
      view.historyMode = mode === "history";
      if (mode === "results") discardImportHistory();
    };
    const prepareHistory = () => {
      if (mode === "history" && !view.historyMode && view.historyVisible)
        beginImportHistory();
    };
    if (!transition || !$("importDialog").open) {
      prepareHistory();
      if (mode === "results") paint();
      commit();
      transition?.reset(scope, to);
      return;
    }
    transition.transition({
      scope,
      to,
      direction: mode === "history" ? -1 : 1,
      prepare() {
        prepareHistory();
        if (mode === "results") {
          paint();
          $("importResultsContent").scrollTop = 0;
        }
      },
      commit,
    });
  }
  function resetImportInput() {
    inputRevision++;
    oaActions.clipboardNotice = false;
    $("pasteText").value = "";
    invalidatePreview();
  }
  function setImportParseStatus(status) {
    const summary = $("importSummary");
    summary.dataset.state = status;
    summary.setAttribute("aria-busy", String(status === "pending"));
  }
  function scheduleImportParse() {
    const hasInput = !!$("pasteText").value.trim();
    invalidatePreview(!hasInput);
    refreshMergeAvailability();
    if (!hasInput) return;
    setImportParseStatus("pending");
    importParseTimer = setTimeout(parseImport, 250);
  }
  function invalidatePreview(showHistory = true) {
    cancelHistoryAction();
    clearTimeout(importParseTimer);
    importParseTimer = null;
    setImportParseStatus("idle");
    preview = null;
    $("commitImport").disabled = true;
    const summary = $("importSummary");
    summary.textContent = WorkTimeApp.i18n.t("copy.8b76d80fc7");
    summary.removeAttribute("data-hint-text");
    if (showHistory) {
      transitionResults("history", () => {
        $("importWarnings").textContent = "";
        view.rows = [];
        view.historyCountMode = true;
      });
      renderImportHistory();
    }
  }
  function showImportParseError(message, detail) {
    invalidatePreview();
    const summary = $("importSummary");
    summary.textContent = message;
    summary.dataset.hintText = detail || message;
    setImportParseStatus("error");
  }
  function prepareClipboardText(text) {
    return WorkTimeApp.services.imports.prepare(
      C,
      model.state,
      [{ name: "粘贴文本", raw: text }],
      clock.year(),
      clock.today(),
    );
  }
  function parseImport(preparedPlan) {
    const motion = WorkTimeApp.ui.sidebarTransition;
    if (motion?.locked) {
      const revision = inputRevision;
      motion.defer("import-parse", () =>
        parseImport(revision === inputRevision ? preparedPlan : undefined),
      );
      return;
    }
    invalidatePreview(false);
    const year = clock.year(),
      sources = [];
    if ($("pasteText").value.trim())
      sources.push({ name: "粘贴文本", raw: $("pasteText").value });
    if (!sources.length) {
      invalidatePreview();
      return;
    }
    try {
      const plan =
          preparedPlan ||
          WorkTimeApp.services.imports.prepare(
            C,
            model.state,
            sources,
            year,
            clock.today(),
          ),
        { records, warnings, rows } = plan;
      const warningText = warnings.map(WorkTimeApp.i18n.message).join("\n");
      if (!rows.length) {
        showImportParseError(
          WorkTimeApp.i18n.t("import.noAttendanceData"),
          warningText,
        );
        return;
      }
      preview = plan;
      $("importSummary").textContent =
        WorkTimeApp.i18n.t("copy.19b361b64c") +
        records.length +
        WorkTimeApp.i18n.t("copy.c538cd1f50") +
        warnings.length +
        WorkTimeApp.i18n.t("copy.3bc4aa604d") +
        rows.filter((x) => x.result.conflict).length +
        WorkTimeApp.i18n.t("copy.2f47bca658");
      $("importSummary").dataset.hintText =
        warningText || $("importSummary").textContent;
      const describedRows = rows.map(({ record, result, old }) => ({
        ...describeRecord(record),
        conflict: result.conflict
          ? result.repeated
            ? WorkTimeApp.i18n.t("copy.36486f62eb")
            : WorkTimeApp.i18n.t("copy.c8e8abf448") +
              old.start +
              "–" +
              old.end +
              WorkTimeApp.i18n.t("copy.c6750ea6a2") +
              record.start +
              "–" +
              record.end
          : "",
        manual: !!model.state.days[record.date]?.actual,
      }));
      const abnormalDates = new Set(
        describedRows
          .filter((row) => row.conflict || row.anomaly)
          .map((row) => row.date),
      );
      const resultCountText =
        rows.length +
        WorkTimeApp.i18n.t("copy.0d19dbc09e") +
        abnormalDates.size +
        WorkTimeApp.i18n.t("copy.8fc2846555");
      transitionResults("results", () => {
        view.rows = describedRows;
        $("importWarnings").textContent = warningText;
        $("importResultsTitle").textContent =
          WorkTimeApp.i18n.t("copy.2dc2565cb9");
        view.resultsCountText = resultCountText;
        view.historyCountMode = false;
      });
      $("commitImport").disabled = importSaving;
      setImportParseStatus(
        warnings.length || rows.some((x) => x.result.conflict)
          ? "warning"
          : "success",
      );
    } catch (error) {
      showImportParseError(
        WorkTimeApp.i18n.t("copy.52574f7e25"),
        WorkTimeApp.i18n.t("copy.0542674ee0") +
          WorkTimeApp.i18n.message(error.message),
      );
    }
  }
  function createOAImportTiming() {
    const startedAt = performance.now(),
      phasesMs = {},
      calendarPhasesMs = {};
    let phase = "selectRecords",
      phaseStartedAt = startedAt;
    const round = (ms) => Number(ms.toFixed(2));
    const rounded = (times) =>
      Object.fromEntries(
        Object.entries(times).map(([name, ms]) => [name, round(ms)]),
      );
    function startPhase(next) {
      const now = performance.now();
      phasesMs[phase] = (phasesMs[phase] ?? 0) + (now - phaseStartedAt);
      phase = next;
      phaseStartedAt = now;
      return now;
    }
    return {
      startPhase,
      startCalendarTiming(name) {
        const started = performance.now();
        return () => {
          calendarPhasesMs[name] = performance.now() - started;
        };
      },
      historyRefresh: null,
      finish(status, recordCount) {
        const totalMs = round(startPhase(null) - startedAt);
        if (phasesMs.calendarRefresh !== undefined) {
          const measured = Object.values(calendarPhasesMs).reduce(
            (sum, elapsed) => sum + elapsed,
            0,
          );
          calendarPhasesMs.other = phasesMs.calendarRefresh - measured;
        }
        // Reporting can wait for background history refresh without delaying the action.
        void Promise.resolve(this.historyRefresh).then((historyRefreshMs) => {
          console.info("[HWorkTime 考勤导入]", {
            status,
            recordCount,
            totalMs,
            phasesMs: rounded(phasesMs),
            calendarPhasesMs: rounded(calendarPhasesMs),
            historyRefreshMs:
              historyRefreshMs === null ? null : round(historyRefreshMs),
          });
        });
      },
    };
  }
  async function commitOARecords(
    timing,
    records,
    year,
    sources,
    count = records.length,
    focusDate = records[0]?.date,
  ) {
    timing.startPhase("historyCleanup");
    await historyCleanup;
    timing.startPhase("prepareImport");
    const result = await application.importRecords(
      {
        id: WorkTimeApp.services.archive.uuid(),
        at: clock.now().toISOString(),
        year,
        sources,
        count,
        records,
      },
      timing.startPhase,
    );
    timing.startPhase("finishImport");
    if (result.duplicate || !result.applied || disposed) return result;
    if (focusDate) {
      model.month = focusDate.slice(0, 7);
      model.selected = model.calendarSelected = focusDate;
    }
    const importedDates = result.affectedDates;
    timing.startPhase("workspaceRefresh");
    actions.render({
      animateEditorUpdate: true,
      animateCalendarContent: importedDates.length === 0,
      revealImportedDates: result.persisted ? importedDates : undefined,
      startPhase: timing.startPhase,
      startCalendarTiming: timing.startCalendarTiming,
    });
    const historyStartedAt = timing.startPhase("historyRefreshStart");
    timing.historyRefresh = renderImportHistory().then(
      () => performance.now() - historyStartedAt,
      () => null,
    );
    timing.startPhase("finishImport");
    return result;
  }
  let importToDelete = null;
  function cancelHistoryAction() {
    if (view.actionBusy || view.mergeBusy) return;
    view.historyAction = null;
    importToDelete = null;
  }
  function canRequestHistoryAction(fromDetail = false) {
    return (
      !view.mergeBusy &&
      !view.actionBusy &&
      !importSaving &&
      !disposed &&
      (fromDetail
        ? $("sourceDialog").open && !$("sourceDialog").inert
        : !preview && view.historyMode && !$("pasteText").value.trim())
    );
  }
  function requestImportDeletion(id, fromDetail = false) {
    const log = model.state.imports.find((item) => item.id === id);
    if (!log) return;
    importToDelete = log.id;
    const previewState = actions.clone(model.state),
      impact = C.deleteImport(previewState, log.id);
    const description = importIndex.describe(log);
    const dates = description.acceptedDates.length
      ? description.acceptedDates
      : description.rawDates;
    view.historyAction = {
      kind: "delete",
      fromDetail,
      dateRange: dates.length
        ? { start: dates[0], end: dates.at(-1) }
        : undefined,
      message: WorkTimeApp.i18n.t("import.deleteSummary", {
        affected: impact.affected,
      }),
    };
  }
  function requestMergeHistory() {
    if (!canRequestHistoryAction() || !view.canMerge) return;
    importToDelete = null;
    const needsMerge = application.canMergeImportsByMonth();
    view.historyAction = {
      kind: needsMerge ? "merge" : "classified",
      message: WorkTimeApp.i18n.t(
        needsMerge ? "import.mergePrompt" : "import.mergeUnchanged",
      ),
    };
  }
  function refreshMergeAvailability() {
    if (disposed) return;
    view.canMerge =
      view.historyLoadStatus === "ready" &&
      !importSaving &&
      !preview &&
      !$("pasteText").value.trim();
  }
  function resetImportHistory(status) {
    historyRevision++;
    historyRead = null;
    const release = WorkTimeApp.ui.holdImportRecords?.();
    try {
      view.historyCardCount = model.state.imports.length;
      view.historySession = (view.historySession || 0) + 1;
      view.history = [];
      view.historyValidDates = null;
      view.historyRevealed = false;
      view.historyPresented = false;
      view.historySkeletonElapsed = false;
      view.historyLoadError = "";
      view.historyLoadStatus = status;
      view.canMerge = false;
    } finally {
      release?.();
    }
  }
  function discardImportHistory() {
    resetImportHistory("idle");
  }
  function beginImportHistory() {
    resetImportHistory("loading");
    return renderImportHistory(true);
  }
  function renderImportHistory(entering = false) {
    if (disposed) return Promise.resolve();
    view.historyCardCount = model.state.imports.length;
    if (!view.historyVisible || (!view.historyMode && !entering))
      return Promise.resolve();
    if (historyRead) return historyRead;
    if (!model.state.imports.length) {
      publishImportHistory();
      return Promise.resolve();
    }
    const needsHydration = model.state.imports.some((log) => log._lazy);
    const needsLoad = view.historyLoadStatus !== "ready" || needsHydration;
    if (needsLoad) view.historyLoadStatus = "loading";
    view.historyLoadError = "";
    const revision = historyRevision;
    const current = () =>
      !disposed && revision === historyRevision && view.historyVisible;
    const read = (async () => {
      // Join opening-time cleanup before loading this visit's data. A hidden or
      // superseded visit must not repopulate the count-only presentation state.
      await Promise.resolve();
      await historyCleanup;
      if (!current()) return;
      await WorkTimeApp.ui.sidebarTransition?.whenIdle?.();
      if (!current()) return;
      if (needsLoad) await hydrateImports();
      await WorkTimeApp.ui.sidebarTransition?.whenIdle?.();
      if (!current()) return;
      publishImportHistory();
    })()
      .catch(() => {
        if (!current()) return;
        view.historyLoadError = WorkTimeApp.i18n.t("import.historyLoadFailed");
        view.historyLoadStatus = "error";
        refreshMergeAvailability();
      })
      .finally(() => {
        if (historyRead === read) historyRead = null;
      });
    historyRead = read;
    return read;
  }
  function publishImportHistory() {
    const { complete } = WorkTimeApp.domain.records;
    const logs = WorkTimeApp.domain.observations.recentImports(
      model.state.imports,
    );
    const entries = logs
      .map((log) => {
        const description = importIndex.describe(log);
        const dates = description.acceptedDates.length
          ? description.acceptedDates
          : description.rawDates;
        return { log, description, dates };
      })
      // Stable ties retain import chronology without changing domain replay.
      .sort(
        (a, b) =>
          (b.dates.at(-1) || "").localeCompare(a.dates.at(-1) || "") ||
          (b.dates[0] || "").localeCompare(a.dates[0] || ""),
      );
    const dates = new Set(
      entries.flatMap(({ description }) => description.acceptedDates),
    );
    // This load's calculations are shared across cards, never retained as a
    // presentation cache. Repeated imports of one month used to rewalk its days.
    const working = new Map(),
      monthly = new Map();
    const isWorkday = (date) => {
      if (!working.has(date))
        working.set(
          date,
          C.calendarInfo(date, model.state.days[date] || {}).work,
        );
      return working.get(date);
    };
    const countMonthWorkdays = (dates) => {
      let count = 0;
      for (const month of new Set(dates.map((date) => date.slice(0, 7)))) {
        if (!monthly.has(month)) {
          let total = 0;
          const [first, last] = C.monthBounds(month);
          const cursor = C.localDate(first);
          while (C.dateKey(cursor) <= last) {
            if (isWorkday(C.dateKey(cursor))) total++;
            cursor.setDate(cursor.getDate() + 1);
          }
          monthly.set(month, total);
        }
        count += monthly.get(month);
      }
      return count;
    };
    const formatter = new Intl.DateTimeFormat(WorkTimeApp.i18n.locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const history = entries.map(({ log, description, dates }) => {
      const range = dates.length
        ? dates[0].replaceAll("-", "/") +
          " - " +
          dates.at(-1).replaceAll("-", "/")
        : WorkTimeApp.i18n.t("copy.0cee9f5104");
      const accepted = description.acceptedDates;
      const month = accepted[0]?.slice(0, 7);
      const bounds = month ? C.monthBounds(month) : null;
      const completeMonth =
        bounds &&
        accepted[0] === bounds[0] &&
        accepted.at(-1) === bounds[1] &&
        accepted.length === Number(bounds[1].slice(-2));
      const recordedWorkdays = new Set();
      for (const record of log.records)
        if (complete(record) && isWorkday(record.date))
          recordedWorkdays.add(record.date);
      return {
        id: log.id,
        count: log.count,
        workdays: countMonthWorkdays(dates),
        recordedWorkdays: recordedWorkdays.size,
        title: completeMonth ? month.replace("-", "/") : range,
        range,
        when: formatter.format(new Date(log.at)),
      };
    });
    const release = WorkTimeApp.ui.holdImportRecords?.();
    try {
      view.historyValidDates = dates.size;
      view.history = history;
      view.historyCardCount = model.state.imports.length;
      view.historyLoadError = "";
      view.historyLoadStatus = "ready";
      refreshMergeAvailability();
    } finally {
      release?.();
    }
  }
  function openImportHistory() {
    view.historyVisible = true;
    if ($("importDialog").open && !historyCleanup) {
      const cleanup = Promise.resolve()
        .then(() => {
          if (!disposed && view.historyVisible)
            return WorkTimeApp.ui.sidebarTransition?.whenIdle?.();
        })
        .then(() => {
          if (!disposed && view.historyVisible)
            return application.deduplicateImports();
        })
        .finally(() => {
          if (historyCleanup === cleanup) historyCleanup = null;
        });
      historyCleanup = cleanup;
    }
    if (view.historyMode) void beginImportHistory();
    else discardImportHistory();
  }
  async function mergeImportHistory() {
    if (view.historyAction?.kind !== "merge" || !canRequestHistoryAction())
      return;
    view.mergeBusy = true;
    const input = $("pasteText");
    const inputDisabled = input.disabled;
    input.disabled = true;
    try {
      await historyCleanup;
      const result = await application.mergeImportsByMonth();
      if (disposed) return;
      if (!result.persisted) {
        view.historyAction = {
          kind: "merge",
          message: WorkTimeApp.i18n.t("import.mergeFailed"),
          error: true,
        };
        return;
      }
      if (result.applied) {
        actions.render();
        if ($("sourceDialog").open)
          await showSources(detailDate ?? model.selected);
      }
      view.historyAction = null;
    } catch {
      if (!disposed)
        view.historyAction = {
          kind: "merge",
          message: WorkTimeApp.i18n.t("import.mergeFailed"),
          error: true,
        };
    } finally {
      input.disabled = inputDisabled;
      if (!disposed) {
        view.mergeBusy = false;
        await renderImportHistory();
      }
    }
  }
  async function confirmHistoryAction() {
    if (view.historyAction?.kind === "merge") return mergeImportHistory();
    const deletion = view.historyAction;
    if (
      deletion?.kind !== "delete" ||
      !importToDelete ||
      (deletion.fromDetail && detailId !== importToDelete) ||
      !canRequestHistoryAction(deletion.fromDetail)
    )
      return;
    view.actionBusy = true;
    const id = importToDelete;
    const input = $("pasteText"),
      inputDisabled = input.disabled;
    input.disabled = true;
    try {
      const commit = await application.removeImport(id);
      if (disposed) return;
      importToDelete = null;
      view.historyAction = null;
      if (!commit.impact.removed) {
        actions.toast(WorkTimeApp.i18n.t("copy.38e1e768da"), "error");
        return;
      }
      if (commit.persisted) {
        const fade = actions.fadeImportDeletion(commit.affectedDates);
        if (fade) await fade;
        if (disposed) return;
      }
      actions.render({
        animateEditorUpdate: true,
        animateCalendarContent: false,
        revealImportDeletion: commit.persisted,
      });
      if (deletion.fromDetail && detailId === id && $("sourceDialog").open)
        $("sourceDialog").close();
      await renderImportHistory();
      if (!commit.persisted)
        actions.saveFeedback(false, undefined, commit.error);
    } catch (error) {
      if (!disposed) {
        const message = WorkTimeApp.i18n.message(error.message);
        if (importToDelete)
          view.historyAction = { ...deletion, message, error: true };
        else actions.toast(message, "error");
      }
    } finally {
      input.disabled = inputDisabled;
      if (!disposed) view.actionBusy = false;
    }
  }
  let detailId = null;
  let detailDate = null;
  let detailRevision = 0;
  let renderedDetail = null;
  let pendingSourceReveal = null;
  let cancelSourceReveal = null;
  let sourcePulse = null;
  function stopSourceRecordReveal() {
    cancelSourceReveal?.();
    sourcePulse?.cancel();
    sourcePulse = null;
  }
  function revealSourceRecord() {
    const pane = $("sourceDialog");
    if (!pendingSourceReveal || !pane.open || pane.inert) return;
    const { pulse, valid } = pendingSourceReveal;
    stopSourceRecordReveal();
    const row = $("sourceBody").querySelector('article[aria-current="true"]');
    if (!valid() || !row) {
      pendingSourceReveal = null;
      return;
    }
    const list = row.parentElement;
    if (!list.clientHeight) {
      if (!window.ResizeObserver) return;
      // The pane can enter before its list has a usable scrollport.
      const observer = new window.ResizeObserver(() => {
        if (cancelSourceReveal === disconnect && list.clientHeight)
          revealSourceRecord();
      });
      const disconnect = () => {
        observer.disconnect();
        cancelSourceReveal = null;
      };
      cancelSourceReveal = disconnect;
      observer.observe(list);
      return;
    }
    pendingSourceReveal = null;
    if (pulse && window.matchMedia("(max-width: 1150px)").matches)
      pane.closest(".summary-sidebar")?.scrollIntoView({ block: "nearest" });
    const compat = WorkTimeApp.ui.animationCompat;
    const canPulse = pulse && !document.hidden && compat?.animate;
    function offsetToRecord() {
      const { top, height } = row.getBoundingClientRect();
      const listTop = list.getBoundingClientRect().top + list.clientTop;
      const listHeight = list.clientHeight;
      const visible =
        Math.min(top + height, listTop + listHeight) - Math.max(top, listTop);
      if (height > 0 && visible >= Math.min(height, listHeight) - 1)
        return null;
      return top - listTop + (height - listHeight) / 2;
    }
    function playPulse() {
      if (!canPulse || !pane.open || pane.inert || document.hidden) return;
      const rest = "var(--source-record-outline), inset 0 0 0 transparent";
      const glow =
        "inset 0 0 0 2px var(--ui-accent), inset 0 0 8px color-mix(in srgb, var(--ui-accent) 35%, transparent)";
      const animation = compat.animate(
        row,
        [rest, glow, rest, glow, rest].map((boxShadow) => ({
          boxShadow,
          easing: "ease-in-out",
        })),
        { duration: 1400 },
      );
      sourcePulse = animation;
      void animation.finished.then(() => {
        if (sourcePulse === animation) sourcePulse = null;
      });
    }
    const offset = offsetToRecord();
    if (offset === null) {
      playPulse();
      return;
    }
    let checkVisibility;
    if (canPulse) {
      checkVisibility = () => {
        // A scrollend can belong to an earlier scroll on the same list.
        if (cancelSourceReveal !== finishScroll || offsetToRecord() !== null)
          return;
        finishScroll();
        playPulse();
      };
      const finishScroll = () => {
        if (cancelSourceReveal !== finishScroll) return;
        clearTimeout(timer);
        list.removeEventListener("scroll", checkVisibility);
        list.removeEventListener("scrollend", checkVisibility);
        cancelSourceReveal = null;
      };
      const timer = setTimeout(() => {
        checkVisibility();
        finishScroll();
      }, 2000);
      cancelSourceReveal = finishScroll;
      list.addEventListener("scroll", checkVisibility, { passive: true });
      list.addEventListener("scrollend", checkVisibility);
    }
    list.scrollTo({
      top: list.scrollTop + offset,
      behavior: document.hidden ? "instant" : "smooth",
    });
    checkVisibility?.();
  }
  async function showImportDetail(
    id,
    { date = null, pulse = false, valid = () => true } = {},
  ) {
    const revision = ++detailRevision;
    try {
      await hydrateImports();
    } catch (error) {
      actions.toast(WorkTimeApp.i18n.message(error.message), "error");
      return;
    }
    if (disposed || revision !== detailRevision || !valid()) return false;
    const log = model.state.imports.find((log) => log.id === id);
    if (!log) return false;
    detailId = id;
    detailDate = date;
    const paint = () => {
      if (disposed || revision !== detailRevision || !valid()) return;
      const pane = $("sourceDialog");
      const locale = WorkTimeApp.i18n.locale;
      const oa = date ? model.state.days[date]?.oa : null;
      let target = oa
        ? log.records.findLastIndex(
            (record) =>
              record.date === date &&
              record.start === oa.start &&
              record.end === oa.end &&
              !!record.nextDay === !!oa.nextDay,
          )
        : -1;
      if (target === -1 && date)
        target = log.records.findIndex((record) => record.date === date);
      pendingSourceReveal = target < 0 ? null : { pulse, valid };
      if (
        pane.open &&
        renderedDetail?.log === log &&
        renderedDetail.target === target &&
        renderedDetail.locale === locale
      ) {
        revealSourceRecord();
        return;
      }
      stopSourceRecordReveal();
      pane.classList.add("import-detail-view");
      pane.classList.remove("import-detail-raw");
      view.sourceImportId = id;
      pane.querySelector("h2").innerHTML =
        "<span>" +
        esc(
          new Date(log.at).toLocaleString(locale, {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }),
        ) +
        "</span>";
      const records = log.records.map(describeRecord);
      const body = $("sourceBody");
      body.innerHTML =
        '<div class="import-detail-toolbar"><span class="muted">' +
        records.length +
        WorkTimeApp.i18n.t("copy.0d19dbc09e") +
        records.filter((record) => record.anomaly).length +
        WorkTimeApp.i18n.t("copy.6827141ae0") +
        '<div class="import-parsed-list">' +
        records
          .map(
            (record, index) =>
              '<article data-left-motion-row=""' +
              (index === target ? ' aria-current="true"' : "") +
              ">" +
              recordCells(record) +
              "</article>",
          )
          .join("") +
        (records.length ? "" : WorkTimeApp.i18n.t("copy.dafb4362f7")) +
        "</div>" +
        WorkTimeApp.i18n.t("copy.ae4748b462") +
        WorkTimeApp.i18n.t("copy.d7f42a424c") +
        esc(log.sources.map((source) => source.raw).join("\n\n")) +
        "</textarea></div>";
      body
        .querySelectorAll(
          ".import-detail-toolbar, .import-detail-raw-label, .import-detail-raw-field, :scope > p",
        )
        .forEach((element) => {
          element.setAttribute("data-left-motion-row", "");
        });
      body.scrollTop = 0;
      renderedDetail = { log, target, locale };
      revealSourceRecord();
    };
    if (WorkTimeApp.ui.sidebarTransition)
      WorkTimeApp.ui.sidebarTransition.defer("source-detail", paint);
    else paint();
    return true;
  }
  async function showSources(date, valid = () => true) {
    try {
      await hydrateImports();
    } catch (error) {
      actions.toast(WorkTimeApp.i18n.message(error.message), "error");
      return;
    }
    if (disposed || !valid()) return;
    const day = model.state.days[date] || {},
      logs = importIndex.logsForDate(model.state.imports, date),
      log =
        model.state.imports.find((item) => item.id === day.oa?.importId) ||
        logs
          .slice()
          .reverse()
          .find((item) =>
            importIndex.describe(item).acceptedDates.includes(date),
          ) ||
        logs.at(-1);
    if (!log) {
      actions.toast(WorkTimeApp.i18n.t("copy.184ad4d4ad"));
      return;
    }
    const ready = await showImportDetail(log.id, { date, pulse: true, valid });
    if (ready && !disposed && valid()) actions.open("sourceDialog");
  }
  function editOALink() {
    $("oaLinkInput").value = model.state.oaUrl || "";
    $("oaLinkError").textContent = "";
    actions.open("oaLinkDialog");
    $("oaLinkInput").focus();
  }
  function openImport(openOptions) {
    actions.open("importDialog", { ...openOptions, beforeOpen: parseImport });
  }
  async function readReturnedClipboard(valid) {
    const input = $("pasteText"),
      revision = inputRevision;
    const current = () =>
      !disposed &&
      valid() &&
      $("importDialog").open &&
      inputRevision === revision &&
      !input.value.trim();
    if (!current()) return;
    try {
      const text = await clipboard.readText();
      if (!current() || !text.trim()) return;
      const plan = prepareClipboardText(text);
      if (!plan.rows.length || !current()) return;
      input.value = text;
      inputRevision++;
      parseImport(plan);
      oaActions.clipboardNotice = !!preview;
    } catch {
      if (current())
        actions.toast(WorkTimeApp.i18n.t("copy.a97d627f90"), "error");
    }
  }
  let bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    disposed = false;
    view.historyCardCount = model.state.imports.length;
    view.retryHistory = () => {
      void beginImportHistory();
    };
    view.merge = requestMergeHistory;
    view.confirmHistoryAction = confirmHistoryAction;
    view.cancelHistoryAction = cancelHistoryAction;
    events.listen(document, "worktime:languagechange", () => {
      if ($("importDialog").open) {
        parseImport();
      } else if (view.historyLoadStatus === "ready") renderImportHistory();
      if ($("sourceDialog").open && detailId)
        showImportDetail(detailId, { date: detailDate });
    });
    events.listen($("importDialog"), "close", () => {
      if ($("importDialog").open) return;
      view.historyVisible = false;
      if (view.historyLoadStatus !== "idle") discardImportHistory();
      resetImportInput();
    });
    events.listen($("sourceDialog"), "close", () => {
      if ($("sourceDialog").open) return;
      view.sourceImportId = null;
      if (view.historyAction?.fromDetail) cancelHistoryAction();
      pendingSourceReveal = null;
      stopSourceRecordReveal();
      if ($("importDialog").open && !view.historyVisible) {
        view.historyVisible = true;
        if (view.historyMode) void beginImportHistory();
      }
    });
    events.listen($("importDialog"), "sidebar-open", openImportHistory);
    events.listen($("sourceDialog"), "sidebar-entered", revealSourceRecord);
    events.listen($("sourceDialog"), "sidebar-hide", stopSourceRecordReveal);
    events.handler($("sourceDialog"), "onclick", (e) => {
      const remove = e.target.closest("[data-delete-import]");
      if (
        remove &&
        !remove.disabled &&
        remove.dataset.deleteImport === detailId &&
        canRequestHistoryAction(true)
      )
        requestImportDeletion(detailId, true);
    });
    events.listen(document, "visibilitychange", () => {
      if (document.hidden) stopSourceRecordReveal();
    });
    events.listen($("importDialog"), "sidebar-hide", () => {
      view.historyVisible = false;
      discardImportHistory();
    });
    // Each history visit remounts its list. Delegate from the permanent page
    // so the new cards retain both detail and delete interactions.
    events.handler($("importHistoryPage"), "onclick", async (e) => {
      const remove = e.target.closest("[data-delete-import]"),
        detail = remove ? null : e.target.closest("[data-view-import]");
      if (!remove && !detail) return;
      if (view.mergeBusy || view.actionBusy) return;
      await hydrateImports();
      if (!canRequestHistoryAction()) return;
      if (detail) {
        view.historyVisible = false;
        cancelHistoryAction();
        const log = model.state.imports.find(
          (item) => item.id === detail.dataset.viewImport,
        );
        if (!log) return;
        const valid = () => $("importDialog").open && canRequestHistoryAction();
        const ready = await showImportDetail(log.id, { valid });
        if (ready && !disposed && valid()) actions.open("sourceDialog");
        return;
      }
      if (remove) requestImportDeletion(remove.dataset.deleteImport);
    });
    events.handler($("oaLinkForm"), "onsubmit", async (event) => {
      event.preventDefault();
      try {
        const url = new URL($("oaLinkInput").value.trim());
        if (
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password
        )
          throw Error(WorkTimeApp.i18n.t("copy.1b5b47c899"));
        if ((await application.saveOAUrl(url.href)).persisted) {
          $("oaLinkDialog").close();
          actions.toast(WorkTimeApp.i18n.t("copy.130c1e06f3"));
        }
      } catch (error) {
        $("oaLinkError").textContent = WorkTimeApp.i18n.message(error.message);
      }
    });
    events.handler($("pasteText"), "oninput", () => {
      inputRevision++;
      oaActions.clipboardNotice = false;
      scheduleImportParse();
    });
    events.handler($("commitImport"), "onclick", async () => {
      if (importSaving || !preview?.rows.length) return;
      const timing = createOAImportTiming();
      const plan = preview;
      const revision = inputRevision;
      const processed = plan.rows.length;
      const acceptedRecords =
        WorkTimeApp.services.imports.acceptedRecords(plan);
      importSaving = true;
      $("commitImport").disabled = true;
      let status = "failed";
      try {
        const result = await commitOARecords(
          timing,
          acceptedRecords,
          plan.year,
          plan.sources,
          processed,
          plan.rows[0]?.record.date,
        );
        status = result.duplicate
          ? "duplicate"
          : result.persisted
            ? "saved"
            : result.applied
              ? "unsaved"
              : "failed";
        if (disposed) return;
        const originalInput =
          $("importDialog").open && revision === inputRevision;
        if (result.duplicate) {
          if (originalInput) resetImportInput();
          actions.toast(WorkTimeApp.i18n.t("import.duplicateBatch"));
          return;
        }
        if (result.applied && originalInput) $("importDialog").close();
        actions.saveFeedback(
          result.persisted,
          WorkTimeApp.i18n.t("copy.a3fdb05924") +
            processed +
            WorkTimeApp.i18n.t("copy.bed75b3651"),
        );
      } catch (error) {
        status = "failed";
        if (!disposed)
          actions.toast(WorkTimeApp.i18n.message(error.message), "error");
      } finally {
        importSaving = false;
        if (!disposed) {
          $("commitImport").disabled = !preview?.rows.length;
          refreshMergeAvailability();
        }
        timing.finish(status, acceptedRecords.length);
      }
    });
  }
  function dispose() {
    detailRevision++;
    renderedDetail = null;
    pendingSourceReveal = null;
    stopSourceRecordReveal();
    stopResultsTransition();
    view.merge = undefined;
    view.mergeBusy = false;
    view.canMerge = false;
    view.historyVisible = false;
    discardImportHistory();
    view.retryHistory = undefined;
    view.sourceImportId = null;
    view.historyAction = null;
    view.actionBusy = false;
    view.confirmHistoryAction = view.cancelHistoryAction = undefined;
    importToDelete = null;
    events.dispose();
    bound = false;
    disposed = true;
    oaActions.clipboardNotice = false;
    clearTimeout(importParseTimer);
  }
  const hasDraft = () =>
    !!$("pasteText").value.trim() ||
    ($("oaLinkDialog").open &&
      $("oaLinkInput").value.trim() !== model.state.oaUrl);
  return {
    bind,
    dispose,
    hasDraft,
    openImport,
    readReturnedClipboard,
    showSources,
    editOALink,
  };
};
