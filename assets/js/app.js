"use strict";
WorkTimeApp.services.bootstrap.run(
  async (lifecycle) => {
    lifecycle.defer(() => WorkTimeApp.ui.disposeWorkspace?.());
    lifecycle.defer(() => WorkTimeApp.services.preferences.page.dispose());
    lifecycle.defer(() => WorkTimeApp.ui.theme.dispose());

    lifecycle.defer(() => WorkTimeApp.ui.numbers?.dispose());
    lifecycle.defer(() => WorkTimeApp.ui.dateInfo?.dispose());
    lifecycle.defer(() => WorkTimeApp.ui.motion?.dispose());
    lifecycle.defer(() => WorkTimeApp.ui.background?.dispose());
    lifecycle.defer(() => WorkTimeApp.ui.notificationMotion?.dispose());
    await WorkTimeApp.i18n.ready;
    if (lifecycle.closed) return;
    const D = WorkTimeApp.domain;
    const elements = WorkTimeApp.ui.createElements(document);
    const { element: $, escape: esc, icon, controlIcon, trendIcon } = elements;
    elements.initialize();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    if (lifecycle.closed) return;
    const rightSidebarMotion = WorkTimeApp.ui.createRightSidebarMotion(
      $("sidebarContent"),
    );
    WorkTimeApp.ui.rightSidebarMotion = rightSidebarMotion;
    lifecycle.defer(() => {
      rightSidebarMotion.dispose();
      delete WorkTimeApp.ui.rightSidebarMotion;
    });
    const actions = {};
    const sidebarPanels = WorkTimeApp.ui.createSidebarPanels({
      document,
      window,
      leaveBatch: () => workspace.leaveBatch(),
      cancelPendingBatch: () => actions.cancelPendingBatch?.(),
    });
    lifecycle.defer(() => sidebarPanels.dispose());
    const persistence = WorkTimeApp.services.indexedStorage.create({
      key: D.state.KEY,
      validate: D.validation.validateBackup,
      defaultState: D.state.defaultState,
      getStorage: () => localStorage,
    });
    lifecycle.defer(() => persistence.releaseWriteAccess());
    const access = await persistence.acquireWriteAccess(navigator.locks);
    if (lifecycle.closed) {
      persistence.releaseWriteAccess();
      return;
    }
    const loaded = await persistence.load();
    document.documentElement.dataset.firstRun = String(loaded.fresh === true);
    await WorkTimeApp.i18n.setLanguage(
      WorkTimeApp.i18n.normalize(loaded.state.preferences.language),
    );
    if (lifecycle.closed) return;
    WorkTimeApp.services.archiveCache = persistence.cache;
    const storageStatus = WorkTimeApp.ui.createStorageStatus({
      element: $,
      window,
    });
    lifecycle.defer(() => storageStatus.dispose());
    storageStatus.mount({
      readError: loaded.error,
      loadIssue: loaded.loadIssue,
      accessError: access.ok ? null : access.error,
    });
    const clock = WorkTimeApp.services.clock.create({
      dateKey: D.time.businessDate,
    });
    const model = WorkTimeApp.services.application.create({
      state: loaded.state,
      writable: access.ok,
      readError: loaded.error,
      corrupt: loaded.corrupt,
      today: clock.today(),
    });
    let agenda = null;
    const stateOwner = WorkTimeApp.services.application.createState({
      state: model.state,
      today: clock.today,
      persistence,
      core: {
        defaultState: D.state.defaultState,
        canBatchEditDate: D.schedule.canBatchEditDate,
        validateBackup: D.validation.validateBackup,
        applyObservation: D.observations.applyObservation,
        compactOAState: D.observations.compactOAState,
        calendarInfo: D.calendar.calendarInfo,
        deleteImport: D.observations.deleteImport,
        validateTimeTemplate: D.validation.validateTimeTemplate,
      },
      failed: !!loaded.error || !access.ok,
      corrupt: loaded.corrupt,
      unsaved: loaded.corrupt,
    });
    WorkTimeApp.services.typingStorage.bind(stateOwner);
    WorkTimeApp.services.vocabularyStorage.bind(stateOwner);
    lifecycle.defer(() => WorkTimeApp.ui.vocabulary?.dispose?.());
    lifecycle.defer(() => WorkTimeApp.ui.typing?.dispose?.());
    Object.defineProperties(model, {
      state: { get: () => stateOwner.state },
      revision: { get: () => stateOwner.revision },
      storageFailed: { get: () => stateOwner.failed },
      loadCorrupt: { get: () => stateOwner.loadCorrupt },
      loadIssue: { get: () => persistence.loadIssue },
    });
    const getPreviewState = () => {
      if (!model.batchMode || !model.batchDraft) return model.state;
      if (model.batchPreview?.base !== model.state)
        model.batchPreview = {
          base: model.state,
          state: D.batch.applyBatchOperations(
            model.state,
            model.batchDraft.operations,
          ),
        };
      return model.batchPreview.state;
    };
    const derived = WorkTimeApp.services.derived.create({
      core: {
        DEFAULT_START: D.state.DEFAULT_START,
        attendanceHoursThrough: D.statistics.attendanceHoursThrough,
        businessDate: D.time.businessDate,
        businessMinutes: D.time.businessMinutes,
        calculate: D.records.calculate,
        countRestOvertimeDays: D.statistics.countRestOvertimeDays,
        cumulativeAverageOvertime: D.statistics.cumulativeAverageOvertime,
        dateKey: D.time.dateKey,
        localDate: D.time.localDate,
        oaStaleness: D.statistics.oaStaleness,
        pendingWorkdays: D.statistics.pendingWorkdays,
        scheduleForDate: D.schedule.scheduleForDate,
        selectOvertimeRequirement: D.statistics.selectOvertimeRequirement,
        summary: D.statistics.summary,
        targetPace: D.statistics.targetPace,
        timeMin: D.time.timeMin,
        validDate: D.time.validDate,
      },
      getState: getPreviewState,
      getRevision: () => model.revision,
      now: clock.now,
    });
    const queries = derived.queries;
    const importIndex = WorkTimeApp.services.importIndex.create({
      core: { parseText: D.observations.parseText },
    });
    lifecycle.defer(() => derived.dispose());
    lifecycle.defer(() => importIndex.dispose());
    const getState = () => model.state;
    const resources = WorkTimeApp.services.resources;
    if (resources) {
      resources.setOcrCacheCalendar(() =>
        D.calendar.overtimeCacheUntil(clock.today(), getState().days),
      );
      lifecycle.defer(stateOwner.subscribe(() => resources.refreshOcrCache()));
    }
    const getView = () => ({
      today: model.today,
      month: model.month,
      selected: model.selected,
      calendarSelected: model.calendarSelected,
      schedulePreview: model.schedulePreview,
      batchMode: model.batchMode,
      batchDays: model.batchDays,
      batchInput: model.batchInput,
      batchCutoff: model.batchCutoff,
      batchDraft: model.batchDraft,
      batchSaving: model.batchSaving,
      yearMode: model.yearMode,
      yearViewMode: model.yearViewMode,
      analysisMode: model.analysisMode,
      agendaViewWeeks: model.agendaViewWeeks || 0,
      agendaViewAnchor: model.agendaViewAnchor,
      viewYear: model.viewYear,
    });
    const monthBounds = () => D.time.monthBounds(model.month);
    const shared = {
      element: $,
      escape: esc,
      getState,
      getView,
      getRevision: () => model.revision,
      numbers: WorkTimeApp.ui.numbers,
      document,
      window,
      now: clock.now,
    };
    const {
      isFullLeave,
      timeAnomaly,
      stateLabel,
      visibleStatus,
      tag,
      statusTag,
    } = WorkTimeApp.ui.createDayPresentation({
      ...shared,
      getState: getPreviewState,
      core: {
        calendarInfo: D.calendar.calendarInfo,
        businessMinutes: D.time.businessMinutes,
        complete: D.records.complete,
        effectiveRecord: D.records.effectiveRecord,
        scheduleForDate: D.schedule.scheduleForDate,
        timeMin: D.time.timeMin,
      },
    });
    const notifications = WorkTimeApp.ui.createNotifications({
      ...shared,
      core: { oaStaleness: queries.oaStaleness },
      getRange: monthBounds,
      icon,
      timeAnomaly,
    });
    lifecycle.defer(() => notifications.dispose());
    const {
      decorateStaticNotices,
      updateNotificationEmptyState,
      toast,
      renderTimeAnomalyNotice,
    } = notifications;
    const { renderStats, dispose: disposeSummary } =
      WorkTimeApp.ui.createSummary({
        ...shared,
        getState: getPreviewState,
        core: {
          pendingWorkdays: queries.pendingWorkdays,
          selectOvertimeRequirement: queries.selectOvertimeRequirement,
          summary: queries.summary,
          targetPace: queries.targetPace,
          validDate: D.time.validDate,
        },
        getRange: monthBounds,
        isStorageFailed: () => model.storageFailed,
      });
    lifecycle.defer(disposeSummary);
    const weatherLayer = WorkTimeApp.ui.createCalendarWeather({
      calendar: $("calendar"),
      weather: WorkTimeApp.services.weather,
      weatherUI: WorkTimeApp.ui.weather,
      now: clock.now,
      businessDate: D.time.businessDate,
    });
    lifecycle.defer(() => weatherLayer.dispose());
    WorkTimeApp.ui.calendarWeather = weatherLayer;
    let analysisUI;
    async function prepareAnalysis(fetchPriority = "high", signal) {
      if (analysisUI) return;
      const { assets } = WorkTimeApp.services;
      await Promise.all([
        assets.script("assets/js/ui/analysis-runtime.min.js", {
          fetchPriority,
          validate: () => typeof WorkTimeApp.ui.createAnalysis === "function",
        }),
        assets.style("assets/css/analysis-view.css", { fetchPriority }),
      ]);
      if (signal?.aborted || lifecycle.closed) return;
      await WorkTimeApp.ui.loadAnalysisView(() => !lifecycle.closed);
      if (!analysisUI && !lifecycle.closed) {
        analysisUI = WorkTimeApp.ui.createAnalysis(shared);
        lifecycle.defer(() => analysisUI.dispose());
      }
    }
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    if (lifecycle.closed) return;
    async function prepareYearView(fetchPriority = "high", signal) {
      const { assets } = WorkTimeApp.services;
      await Promise.all([
        assets.script("assets/js/ui/year-runtime.min.js", {
          fetchPriority,
          validate: () =>
            typeof WorkTimeApp.ui.createYearRenderer === "function",
        }),
        assets.style("assets/css/calendar-year.css", { fetchPriority }),
      ]);
      if (signal?.aborted || lifecycle.closed) return;
      await WorkTimeApp.ui.loadYearView(() => !lifecycle.closed);
      if (!lifecycle.closed) calendarUI.enableYear();
    }
    const yearViewKey = "worktime.yearView";
    let yearViewReady = false,
      savedYearView;
    function rememberYearView() {
      if (!yearViewReady) return;
      const value = model.yearMode
        ? JSON.stringify({ month: model.month, mode: model.yearViewMode })
        : null;
      if (value === savedYearView) return;
      savedYearView = value;
      try {
        if (value) window.localStorage.setItem(yearViewKey, value);
        else window.localStorage.removeItem(yearViewKey);
      } catch {
        // View selection also works without local storage.
      }
    }
    function persistYearView(draw) {
      return (...args) => {
        const result = draw(...args);
        rememberYearView();
        return result;
      };
    }
    const calendarUI = WorkTimeApp.ui.createCalendar({
      renderAnalysis: () => analysisUI?.render(),
      ...shared,
      getState: getPreviewState,
      getOriginalState: getState,
      core: {
        agendaWeekStart: D.agenda.weekStart,
        canBatchEditDate: D.schedule.canBatchEditDate,
        canSelectAverageCutoff: D.batch.canSelectAverageCutoff,
        resolveAverageCutoff: D.batch.resolveAverageCutoff,
        actualRecord: D.records.actualRecord,
        calculate: queries.calculate,
        calendarInfo: D.calendar.calendarInfo,
        calendarKnown: D.calendar.calendarKnown,
        longHolidayBreak: D.calendar.longHolidayBreak,
        nextHolidayCountdown: D.calendar.nextHolidayCountdown,
        employmentDay: D.time.employmentDay,
        complete: D.records.complete,
        cumulativeAverageOvertime: queries.cumulativeAverageOvertime,
        selectOvertimeRequirement: queries.selectOvertimeRequirement,
        dateKey: D.time.dateKey,
        effectiveRecord: D.records.effectiveRecord,
        formatMinutes: D.time.formatMinutes,
        hours: D.time.hours,
        localDate: D.time.localDate,
        pad: D.time.pad,
        payday: D.payday.calculate,
        pendingWorkdays: queries.pendingWorkdays,
        scheduleForDate: D.schedule.scheduleForDate,
        scheduleSignature: D.schedule.scheduleSignature,
        validDate: D.time.validDate,
      },
      getRange: monthBounds,
      closeLeavePanel: (...args) => closeLeavePanel(...args),
      renderTimeAnomalyNotice,
      updateNotificationEmptyState,
      stateLabel,
      isFullLeave,
      visibleStatus,
      statusTag,
      tag,
      trendIcon,
      get year() {
        return WorkTimeApp.ui.year;
      },
      weatherLayer,
    });
    const renderCalendar = persistYearView(calendarUI.renderCalendar);
    lifecycle.defer(() => calendarUI.dispose());
    const {
      updateResetDayButton,
      updatePlannedOvertime,
      renderEditor,
      formDay,
      previewDay,
      openLeavePanel,
      closeLeavePanel,
      dispose: disposeEditor,
    } = WorkTimeApp.ui.createEditor({
      ...shared,
      core: {
        alternateSource: D.records.alternateSource,
        attendanceHoursThrough: queries.attendanceHoursThrough,
        calculate: queries.calculate,
        calendarInfo: D.calendar.calendarInfo,
        complete: D.records.complete,
        duration: D.records.duration,
        editedDay: D.records.editedDay,
        manualSource: D.records.manualSource,
        employmentDay: D.time.employmentDay,
        cumulativeAverageOvertime: queries.cumulativeAverageOvertime,
        effectiveRecord: D.records.effectiveRecord,
        formatMinutes: D.time.formatMinutes,
        hours: D.time.hours,
        localDate: D.time.localDate,
        scheduleForDate: D.schedule.scheduleForDate,
      },
      renderTimeTemplates: (...args) => actions.renderTimeTemplates(...args),
      timeAnomaly,
      isFullLeave,
    });
    lifecycle.defer(disposeEditor);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    if (lifecycle.closed) return;
    const workspace = WorkTimeApp.ui.createWorkspace({
      model,
      element: $,
      document,
      window,
      sidebarPanels,
      notifications,
      getSaveFailureMessage: storageStatus.warningMessage,
      renderStats,
      renderCalendar,
      renderEditor,
      refreshSettings: () => actions.refreshSettings(),
      renderAgenda: (options) => agenda?.render(options),
      onDateChanged: () => {
        void saveSession.commit(stateOwner.retry());
        const day = model.state.days[model.selected] || {};
        updatePlannedOvertime(
          day,
          D.calendar.calendarInfo(model.selected, day),
        );
        previewDay();
      },
    });
    const { render, open, saveFeedback } = workspace;
    lifecycle.defer(() => workspace.dispose());
    decorateStaticNotices();
    const hasControllerDraft = () =>
      controllers.some((controller) => controller.hasDraft?.());
    const hasLearningDraft = () =>
      WorkTimeApp.ui.typing?.hasDraft?.() ||
      WorkTimeApp.ui.vocabulary?.hasDraft?.();
    const saveSession = WorkTimeApp.services.createSaveSession({
      owner: stateOwner,
      persistence,
      locks: navigator.locks,
      hasDraft: () => hasControllerDraft() || hasLearningDraft(),
      onCommit(result) {
        if (result.pending || result.skipped) return;
        if (result.applied)
          WorkTimeApp.services.countdown.setState(model.state);
        storageStatus.commit(result, stateOwner.failed);
        if (result.persisted) channel?.postMessage({ updated: true });
        for (const controller of controllers) controller.updateRecovery?.();
      },
      async onReload() {
        if (stateOwner.dirty) await saveSession.commit(stateOwner.retry());
        await WorkTimeApp.services.preferences.page.synchronize();
        workspace.reload();
      },
      onRecovered() {
        for (const controller of controllers) controller.onSaveRecovered?.();
      },
      onRecoveryError: storageStatus.recoveryFailed,
      onAccessError: storageStatus.accessFailed,
      onRecoveryDone: workspace.recoveryDone,
    });
    WorkTimeApp.services.typingStorage.bind(stateOwner, saveSession.commit);
    WorkTimeApp.services.vocabularyStorage.bind(stateOwner, saveSession.commit);
    lifecycle.defer(() => saveSession.dispose());
    const application = {
      canMergeImportsByMonth: () => stateOwner.canMergeImportsByMonth(),
      ...Object.fromEntries(
        [
          "saveAgenda",
          "changeAgenda",
          "saveMemo",
          "removeAgenda",
          "saveDay",
          "togglePlanned",
          "cancelPlanned",
          "toggleSourcePriority",
          "resetDay",
          "clearMonthManualTimes",
          "resetBatch",
          "saveTemplate",
          "removeTemplate",
          "saveBatch",
          "confirmBatch",
          "importRecords",
          "deduplicateImports",
          "mergeImportsByMonth",
          "removeImport",
          "saveOAUrl",
          "saveSettings",
          "savePersonal",
          "savePreferences",
          "restore",
          "initialize",
          "applySchedule",
        ].map((name) => [
          name,
          (...args) => saveSession.commit(stateOwner[name](...args)),
        ]),
      ),
    };
    WorkTimeApp.services.preferences.page.attach({
      state: model.state.preferences,
      save: (preferences) => application.savePreferences(preferences),
      getState: () => model.state.preferences,
    });
    const { reload } = WorkTimeApp.ui.confirmations;
    let reloadApproved = false;
    const hasUnsavedWork = () =>
      stateOwner.pending ||
      stateOwner.dirty ||
      stateOwner.failed ||
      WorkTimeApp.services.preferences.page.dirty ||
      hasControllerDraft();
    const beforeUnload = (event) => {
      if (reloadApproved) {
        reloadApproved = false;
        return;
      }
      if (!hasUnsavedWork()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const confirmImportReload = (event) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === "Escape" && reload.confirm) {
        // Consume Escape before the sidebar can close and reset its draft.
        event.preventDefault();
        event.stopPropagation();
        reload.confirm = null;
        return;
      }
      if (event.altKey || event.shiftKey) return;
      const modifier = event.ctrlKey || event.metaKey;
      const reloadKey = modifier
        ? event.key.toLowerCase() === "r"
        : event.key === "F5";
      if (
        !reloadKey ||
        !$("pasteText").value.trim() ||
        document.querySelector("dialog:modal")
      )
        return;
      event.preventDefault();
      reload.confirm ??= () => {
        reload.confirm = null;
        reloadApproved = true;
        window.location.reload();
      };
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("keydown", confirmImportReload, true);
    lifecycle.defer(() => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("keydown", confirmImportReload, true);
      reload.confirm = null;
    });
    Object.assign(actions, {
      prepareAgendaArchive: () => agenda?.prepareAgendaArchive(),
      prepareAnalysis,
      prepareYearView,
      controlIcon,
      clone: D.state.cloneState,
      saveFeedback,
      render,
      open,
      closeSettings: sidebarPanels.closeSettings,
      closeImport: sidebarPanels.closeImport,
      showAgendaSidebar: sidebarPanels.showAgendaSidebar,
      finishSidebarNavigation: sidebarPanels.finishNavigationMotion,
      toast,
      previewDay,
      formDay,
      renderStats,
      renderCalendar,
      canReuseAgendaGrid: calendarUI.canReuseAgendaGrid,
      startBatchCalendarMotion: calendarUI.startBatchCalendarMotion,
      fadeAttendanceDeletion: calendarUI.fadeAttendanceDeletion,
      renderSchedulePreview: calendarUI.renderSchedulePreview,
      showScheduleMonth() {
        const calendar = $("calendar");
        const agendaMode = calendar.closest(".agenda-mode");
        if (!agendaMode && !model.yearMode && !model.analysisMode) {
          if (
            calendar.classList.contains("calendar-month-covered") ||
            $("panelContent").classList.contains("is-attendance-transition")
          )
            actions.finishCalendarNavigation();
          return true;
        }
        actions.finishCalendarNavigation();
        if (agenda && !agenda.leaveForSchedule()) return false;
        actions.showAttendanceMonth();
        if (agendaMode) agenda?.renderToolbar();
        render();
        return true;
      },
      renderYearToolbar: () => agenda?.renderToolbar(),
      hideWorkspaceTools: () => agenda?.hideWorkspaceTools(),
      renderAttendanceView: persistYearView(calendarUI.renderAttendanceView),
      holdAttendanceFooter: calendarUI.holdAttendanceFooter,
      prepareYearEntry: calendarUI.prepareYearEntry,
      renderYearNavigation: persistYearView(calendarUI.renderYearNavigation),
      prepareNeighboringYears: calendarUI.prepareNeighboringYears,
      updateResetDayButton,
      updatePlannedOvertime,
      openLeavePanel,
      closeLeavePanel,
      renderEditor,
      leaveBatch: workspace.leaveBatch,
    });
    const controllerOptions = {
      element: $,
      escape: esc,
      model,
      application,
      getOriginalStorageText: () => persistence.originalText,
      actions,
      clock,
      preferences: {
        get state() {
          return WorkTimeApp.services.preferences.page.state;
        },
        saveTheme: WorkTimeApp.services.preferences.page.saveTheme,
      },
      persistence,
      exportArchive: () =>
        stateOwner.export(WorkTimeApp.services.preferences.page.state),
      backupSource: {
        snapshot: () => ({
          ...stateOwner.state,
          preferences: {
            ...stateOwner.state.preferences,
            ...WorkTimeApp.services.preferences.page.state,
          },
        }),
        subscribe: (listener) => stateOwner.subscribe(listener),
        export: (state) => persistence.export(state),
        exportChanges: (state, changes) =>
          persistence.exportChanges(state, changes),
      },
      hydrateImports: () => stateOwner.hydrateImports(),
      importIndex,
      clipboard: WorkTimeApp.services.clipboard.create(
        () => navigator.clipboard,
      ),
      downloads: WorkTimeApp.services.downloads.create({ document, URL, Blob }),
    };
    lifecycle.defer(() => controllerOptions.downloads.dispose());
    const notifyClipboardDenied = () =>
      actions.toast(
        WorkTimeApp.i18n.t("clipboard.permissionRequired"),
        "error",
      );
    document.addEventListener(
      "worktime:clipboarddenied",
      notifyClipboardDenied,
    );
    lifecycle.defer(() =>
      document.removeEventListener(
        "worktime:clipboarddenied",
        notifyClipboardDenied,
      ),
    );
    const controllers = [];
    let channel;
    if (typeof BroadcastChannel === "function") {
      channel = new BroadcastChannel("worktime-archive");
      channel.onmessage = async () => {
        try {
          if (await persistence.hasExternalUpdate())
            storageStatus.externalUpdate();
        } catch {}
      };
      lifecycle.defer(() => channel.close());
    }
    const legacyChanged = async (event) => {
      if (event.key !== D.state.KEY && event.key !== null) return;
      try {
        await persistence.checkLegacy();
      } catch (error) {
        stateOwner.markUnsaved();
        storageStatus.commit({ persisted: false, error }, true);
      }
    };
    window.addEventListener("storage", legacyChanged);
    lifecycle.defer(() => window.removeEventListener("storage", legacyChanged));
    for (const [create, operations, core] of [
      [
        WorkTimeApp.ui.createTemplateController,
        ["saveTemplate", "removeTemplate"],
        {
          scheduleForDate: D.schedule.scheduleForDate,
          validateTimeTemplate: D.validation.validateTimeTemplate,
        },
      ],
      [
        WorkTimeApp.ui.createSettingsController,
        ["saveSettings", "applySchedule"],
        {
          applyScheduleRange: D.schedule.applyScheduleRange,
          breakMin: D.time.breakMin,
          pad: D.time.pad,
          scheduleForDate: D.schedule.scheduleForDate,
          scheduleRangeForChoice: D.schedule.scheduleRangeForChoice,
          validateOvertimeRequirements:
            D.validation.validateOvertimeRequirements,
          validateSchedule: D.schedule.validateSchedule,
        },
      ],
      [
        WorkTimeApp.ui.createPersonalSettingsController,
        ["savePersonal"],
        { validDate: D.time.validDate },
      ],
      [
        WorkTimeApp.ui.createBackupController,
        ["restore", "initialize"],
        { hours: D.time.hours, validateBackup: D.validation.validateBackup },
      ],
      [
        WorkTimeApp.ui.createImportController,
        [
          "importRecords",
          "deduplicateImports",
          "canMergeImportsByMonth",
          "mergeImportsByMonth",
          "removeImport",
          "saveOAUrl",
        ],
        {
          datesForImport: D.observations.datesForImport,
          calendarInfo: D.calendar.calendarInfo,
          monthBounds: D.time.monthBounds,
          localDate: D.time.localDate,
          dateKey: D.time.dateKey,
          timeMin: D.time.timeMin,
          parseText: D.observations.parseText,
          mergeObservation: D.observations.mergeObservation,
        },
      ],
      [
        WorkTimeApp.ui.createDayController,
        [
          "saveDay",
          "togglePlanned",
          "cancelPlanned",
          "resetDay",
          "clearMonthManualTimes",
        ],
        {
          calendarInfo: D.calendar.calendarInfo,
          manualSource: D.records.manualSource,
          hours: D.time.hours,
          pad: D.time.pad,
          scheduleForDate: D.schedule.scheduleForDate,
          timeMin: D.time.timeMin,
        },
      ],
      [
        WorkTimeApp.ui.createNavigationController,
        ["confirmBatch", "toggleSourcePriority"],
        {
          alternateSource: D.records.alternateSource,
          canBatchEditDate: D.schedule.canBatchEditDate,
          calendarInfo: D.calendar.calendarInfo,
          complete: D.records.complete,
          cumulativeAverageOvertime: D.statistics.cumulativeAverageOvertime,
          dateKey: D.time.dateKey,
          duration: D.records.duration,
          effectiveRecord: D.records.effectiveRecord,
          endForDuration: D.records.endForDuration,
          localDate: D.time.localDate,
          overtimeApplicationDefaults: D.statistics.overtimeApplicationDefaults,
          scheduleForDate: D.schedule.scheduleForDate,
          scheduleSignature: D.schedule.scheduleSignature,
          timeMin: D.time.timeMin,
          validDate: D.time.validDate,
        },
      ],
      [WorkTimeApp.ui.createDialogController, [], {}],
    ]) {
      const controller = create({
        ...controllerOptions,
        core,
        application: Object.fromEntries(
          operations.map((name) => [name, application[name]]),
        ),
      });
      controllers.push(controller);
      lifecycle.defer(() => controller.dispose());
      // Keep expanded settings/game controls from monopolizing one startup task.
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      if (lifecycle.closed) return;
    }
    for (const controller of controllers) {
      const { bind, dispose, hasDraft, onSaveRecovered, ...commands } =
        controller;
      Object.assign(actions, commands);
    }
    for (const controller of controllers) controller.bind();
    const workspaceSettingsNavigation = {
      requestSettingsLeave: actions.requestSettingsLeave,
      closeSettings: actions.closeSettings,
    };
    WorkTimeApp.ui.workspaceSettingsNavigation = workspaceSettingsNavigation;
    lifecycle.defer(() => delete WorkTimeApp.ui.workspaceSettingsNavigation);
    agenda = WorkTimeApp.ui.createAgendaEntry({
      ...controllerOptions,
      document,
      window,
    });
    controllers.push(agenda);
    lifecycle.defer(() => agenda.dispose());
    await agenda.bind();
    if (lifecycle.closed) return;
    if (model.analysisMode) {
      try {
        await prepareAnalysis();
      } catch {
        // Keep attendance usable if restoring the saved view fails.
        model.analysisMode = false;
      }
    } else {
      try {
        savedYearView = window.localStorage.getItem(yearViewKey);
        const saved = JSON.parse(savedYearView);
        if (
          /^\d{4}-\d{2}$/.test(saved?.month) &&
          D.time.validDate(saved.month + "-01") &&
          ["heatmap", "calendar"].includes(saved.mode)
        ) {
          await prepareYearView();
          if (lifecycle.closed) return;
          model.yearMode = true;
          model.month = model.returnMonth = saved.month;
          model.viewYear = Number(saved.month.slice(0, 4));
          model.yearViewMode = saved.mode;
          model.selected = model.calendarSelected =
            D.calendar.attendanceFocusDate(
              saved.month,
              model.today,
              model.state.days,
            );
        }
      } catch {
        // Keep the month available if the saved year cannot be loaded.
      }
    }
    if (lifecycle.closed) return;
    yearViewReady = true;
    document.addEventListener("worktime:yearviewselect", rememberYearView);
    lifecycle.defer(() =>
      document.removeEventListener("worktime:yearviewselect", rememberYearView),
    );
    // Let the browser process the assembled controls before mounting the main
    // calendar and measuring the shared footer, keeping startup responsive.
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    if (lifecycle.closed) return;
    await workspace.mount(
      () => new Promise((resolve) => window.setTimeout(resolve, 0)),
    );
    if (lifecycle.closed) return;
    WorkTimeApp.services.backgroundActivity.start();
    lifecycle.defer(() => WorkTimeApp.services.backgroundActivity.dispose());
    WorkTimeApp.services.usageStats?.start();
    lifecycle.defer(() => WorkTimeApp.services.usageStats?.dispose());
    const gamesPanel = $("gamesPanel");
    const loadGamesMenu = (background) =>
      WorkTimeApp.ui.loadFeature("game-menu", {
        background,
        validate: () =>
          typeof WorkTimeApp.ui.createGamesController === "function",
      });
    let games, openingGames, gamesRetryButton;
    function openGamesPanel() {
      if (gamesPanel.hidden || games || lifecycle.closed) return;
      if (openingGames) return openingGames;
      openingGames = loadGamesMenu()
        .then(() => {
          if (gamesPanel.hidden || lifecycle.closed) return;
          games = WorkTimeApp.ui.createGamesController({
            document,
            window,
            ...workspaceSettingsNavigation,
          });
          gamesRetryButton?.remove();
          gamesRetryButton = null;
        })
        .catch((error) => {
          if (lifecycle.closed) return;
          gamesRetryButton = document.createElement("button");
          gamesRetryButton.textContent = WorkTimeApp.i18n.t("copy.e2d53a6d3a");
          gamesRetryButton.dataset.hintText = error.message;
          gamesRetryButton.onclick = openGamesPanel;
          gamesPanel.replaceChildren(gamesRetryButton);
        })
        .finally(() => (openingGames = null));
      return openingGames;
    }
    const gameVisibility = new MutationObserver(openGamesPanel);
    gameVisibility.observe(gamesPanel, {
      attributes: true,
      attributeFilter: ["hidden"],
    });
    lifecycle.defer(() => {
      gameVisibility.disconnect();
      games?.dispose();
    });
    await openGamesPanel();
    if (lifecycle.closed) return;
    WorkTimeApp.ui.warmWorkspace = async (signal) => {
      const { assets } = WorkTimeApp.services;
      const { ui } = WorkTimeApp;
      const low = { fetchPriority: "low" };
      const style = (name) => assets.style("assets/css/" + name + ".css", low);
      const feature = (id, validate) =>
        ui.loadFeature(id, { background: signal, validate });
      const warmController = (name) =>
        ui.secondaryControllers.warm(name, signal);
      const common = assets
        .warmSequentially(
          [
            async () => {
              await style("import-panels");
              if (!signal.aborted) await warmController("imports");
            },
            async () => {
              await style("settings-pane");
              if (!signal.aborted) await warmController("settings");
            },
            () => warmController("personal"),
            () => prepareYearView("low", signal),
            () => prepareAnalysis("low", signal),
            () => style("batch-view"),
            () => ui.overtimeApplication.warm(signal),
            () => ui.loadAutoBackupFolderSettings(low),
            () => assets.script("assets/js/ui/runtime-folder-change.js", low),
            () => style("runtime-folder"),
            () => ui.loadImportConfirmations(),
            () => ui.loadSummaryPet(),
            () => ui.loadTopPets(),
            () => loadGamesMenu(signal),
            () => feature("music"),
            () =>
              feature(
                "vocabulary",
                () => typeof ui.createVocabularyWorkspace === "function",
              ),
            () => feature("game-session"),
            () => feature("zoo-ranch"),
          ],
          signal,
        )
        .then(() => assets.warmDeferredStyles(signal).catch(() => {}));
      let development;
      function warmDevelopment() {
        if (
          development ||
          signal.aborted ||
          !WorkTimeApp.isDevelopmentEnabled()
        )
          return;
        const whenEnabled = (task) => () =>
          WorkTimeApp.isDevelopmentEnabled() ? task() : undefined;
        // Queue the view alongside the first idle tasks. The agenda editor
        // and other optional features can wait for the common warmup.
        development = Promise.all([
          common,
          assets.warmSequentially(
            [whenEnabled(() => agenda.warmView(signal))],
            signal,
          ),
        ])
          .then(() =>
            assets.warmSequentially(
              [
                whenEnabled(() => agenda.warmEditor(signal)),
                whenEnabled(() =>
                  feature(
                    "reader",
                    () => typeof ui.createReaderWorkspace === "function",
                  ),
                ),
                whenEnabled(() => feature("typing")),
              ],
              signal,
            ),
          )
          .finally(() => {
            development = undefined;
          });
      }
      window.addEventListener("hashchange", warmDevelopment, { signal });
      warmDevelopment();
      await common;
      await development;
    };
    lifecycle.defer(() => delete WorkTimeApp.ui.warmWorkspace);
    const openSidebarGame = async (id) => {
      await WorkTimeApp.ui.closeWorkspacePage?.(
        gamesPanel.closest(".workspace"),
      );
      if (lifecycle.closed) return;
      return WorkTimeApp.ui.dateInfo.openGames(async (valid) => {
        await openGamesPanel();
        await games?.open(id, valid);
      });
    };
    WorkTimeApp.ui.openZooRanch = async () => {
      if (WorkTimeApp.ui.dateInfo.isActive("game-zoo-ranch")) {
        await games?.open("game-zoo-ranch", () => true);
        return;
      }
      await openSidebarGame("game-zoo-ranch");
    };
    lifecycle.defer(() => {
      delete WorkTimeApp.ui.openZooRanch;
    });
    lifecycle.defer(
      WorkTimeApp.services.pocketPetStatus.start(openSidebarGame),
    );
    function refreshLanguage() {
      const errors = WorkTimeApp.ui.fieldErrors.snapshot();
      const focusId = document.activeElement?.id;
      const leaveOpen =
        $("dayLeaveToggle").getAttribute("aria-expanded") === "true";
      const drafts = [
        ...document.querySelectorAll("input,textarea,select"),
      ].map((element) => ({
        element,
        value: element.value,
        checked: element.checked,
        start: element.selectionStart,
        end: element.selectionEnd,
      }));
      renderStats();
      renderCalendar(true);
      renderEditor();
      agenda.render();
      notifications.refreshLanguage();
      if (model.batchMode) actions.refreshBatchPreview();
      for (const { element, value, checked, start, end } of drafts) {
        if (!element.isConnected || element.id === "languageSelect") continue;
        if (element.value !== value) {
          element.value = value;
          if (element.hasAttribute("data-number-input"))
            WorkTimeApp.ui.workspaceViews.validateNumericValue(element);
        }
        if ("checked" in element && element.checked !== checked)
          WorkTimeApp.ui.workspaceViews.setCheckedValue(element, checked);
        if (
          start !== null &&
          (element.selectionStart !== start || element.selectionEnd !== end)
        )
          element.setSelectionRange?.(start, end);
      }
      if (leaveOpen) openLeavePanel();
      previewDay();
      for (const [element, error] of errors)
        if (element.isConnected)
          WorkTimeApp.ui.fieldErrors.show(element, error);
      if (focusId) $(focusId)?.focus({ preventScroll: true });
    }
    document.addEventListener("worktime:languagechange", refreshLanguage);
    lifecycle.defer(() =>
      document.removeEventListener("worktime:languagechange", refreshLanguage),
    );
    if (model.loadIssue === "unsupported") {
      const allowed = new Set(["prevMonth", "nextMonth", "todayButton"]);
      for (const element of document.querySelectorAll(
        "button,input,select,textarea",
      )) {
        if (
          allowed.has(element.id) ||
          element.dataset.close ||
          element.hasAttribute("data-date")
        )
          continue;
        element.disabled = true;
      }
    }
    if (stateOwner.dirty && !loaded.error && access.ok) {
      await saveSession.commit(stateOwner.retry());
      workspace.recoveryDone();
    }
    if (!access.ok) saveSession.wait();
    WorkTimeApp.services.pwaInstall.initialize({
      canReload: () =>
        !lifecycle.closed &&
        !hasUnsavedWork() &&
        !hasLearningDraft() &&
        !document.querySelector("dialog:modal, #gameShell:not([hidden])"),
    });
    lifecycle.defer(
      clock.watch({
        document,
        onChange(date) {
          workspace.dateChanged(date);
          resources?.refreshOcrCache();
        },
      }),
    );
  },
  { document },
);
