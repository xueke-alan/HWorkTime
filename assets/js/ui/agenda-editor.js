"use strict";

WorkTimeApp.ui.agendaEditorAssets = (() => {
  let moduleTask;
  function loadModule(document) {
    return (moduleTask ??= Promise.resolve()
      .then(() => {
        const file = WorkTimeApp.ui.fileWorkspace;
        if (file) return file.loadAgenda();
        const url = document.querySelector(
          'meta[name="agenda-editor-module"]',
        )?.content;
        return import(new URL(url, document.baseURI).href);
      })
      .catch((error) => {
        moduleTask = null;
        throw error;
      }));
  }
  function loadStyle(options) {
    return WorkTimeApp.services.assets.style(
      "assets/css/agenda-editor.css",
      options,
    );
  }
  return {
    load(document) {
      return Promise.all([loadModule(document), loadStyle()]).then(
        ([module]) => module,
      );
    },
    async warm(document, valid) {
      await loadStyle({ fetchPriority: "low" });
      if (valid()) await loadModule(document);
    },
  };
})();

WorkTimeApp.ui.createAgendaEditor = function ({
  pane,
  model,
  element: $,
  document,
  window,
  t,
  isActive,
  isBusy,
  canAnimate,
  changeSidebar,
  render,
  closeRowMenus,
  categories,
  onOpen,
  onDraftChange,
  revealEntry,
}) {
  const scheduleRoot = document.createElement("div");
  scheduleRoot.id = "agendaSchedule";
  scheduleRoot.className = "agenda-schedule-fields";
  const schedule = WorkTimeApp.ui.createAgendaSchedule({ root: scheduleRoot });
  const fields = { title: "", note: "", status: "pending" };
  let editorReady, controller;
  let disposed = false;
  let isOpen = false;
  let id = null;
  let series = false;
  let baseline = "";
  let listScroll = 0;
  let opener = null;
  let session = 0;

  function load() {
    if (disposed) return Promise.resolve(false);
    return (editorReady ??= WorkTimeApp.ui.agendaEditorAssets
      .load(document)
      .then(({ mount }) => {
        if (disposed) return false;
        controller = mount($("agendaFields"), {
          draft: fields,
          categories,
          series: () => series,
          startDate: () => schedule.values().date,
          schedule: scheduleRoot,
          footer: pane.querySelector(".agenda-actions"),
          cancel: returnToList,
          changed,
        });
        update();
        return true;
      })
      .catch(() => {
        editorReady = null;
        controller?.dispose();
        controller = null;
        if (!disposed)
          $("agendaError").textContent =
            WorkTimeApp.i18n.message("页面初始化失败：") + t("edit");
        return false;
      }));
  }
  function show(commit) {
    const trigger = document.activeElement;
    const revision = ++session;
    return changeSidebar(
      "agendaForm",
      () => commit(trigger),
      isOpen ? undefined : load(),
      () => !disposed && isActive() && revision === session,
    );
  }
  function open(trigger = document.activeElement) {
    if (!isOpen) listScroll = $("agendaList").scrollTop;
    if (!isOpen || !pane.contains(trigger)) opener = trigger;
    isOpen = true;
    session++;
    void load();
    $("agendaStatus").textContent = "";
    onOpen();
  }
  function focusTitle(options) {
    const revision = session;
    void load().then((loaded) => {
      if (loaded && !disposed && isActive() && isOpen && revision === session)
        $("agendaTitle")?.focus(options);
    });
  }
  function focusEditing() {
    const behavior = canAnimate() ? "smooth" : "instant";
    pane
      .querySelector(".agenda-editor-body")
      .scrollTo({ top: 0, left: 0, behavior });
    if (window.innerWidth <= 1150)
      pane.scrollIntoView({ block: "start", behavior });
    focusTitle({ preventScroll: true });
  }
  function restoreListScroll() {
    $("agendaList").scrollTop = listScroll;
  }
  function listFocusTarget() {
    return $("agendaCreate")?.hidden
      ? ($("agendaQuery") ??
          $("agendaListActions").querySelector("button") ??
          $("agendaList"))
      : $("agendaNew");
  }
  function focusEntry(itemId) {
    revealEntry?.(itemId);
    const entry = $("agendaList").querySelector(
      `[data-agenda-edit="${CSS.escape(itemId)}"]`,
    );
    (entry || listFocusTarget()).focus({ preventScroll: true });
    entry?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
  }
  function values() {
    return { ...fields, ...schedule.values() };
  }
  const hasDraft = () => JSON.stringify(values()) !== baseline;
  const nativeSizing = window.CSS?.supports?.("field-sizing", "content");
  let resizeQueued = false;
  function update() {
    $("agendaDraft").hidden = !hasDraft();
    if (!isOpen || !controller) return;
    const busy = isBusy();
    controller.update({
      editing: Boolean(id),
      busy,
      locked: busy || model.loadIssue === "unsupported",
    });
    if (!nativeSizing && !resizeQueued) {
      resizeQueued = true;
      queueMicrotask(resizeFields);
    }
  }
  function resizeFields() {
    resizeQueued = false;
    if (disposed || !isOpen) return;
    const title = $("agendaTitle");
    const note = $("agendaNote");
    if (!title.getClientRects().length) return;
    title.style.height = note.style.height = "auto";
    const titleHeight = title.scrollHeight;
    const noteHeight = note.scrollHeight;
    title.style.height = titleHeight + 1 + "px";
    note.style.height = Math.min(240, Math.max(104, noteHeight + 2)) + "px";
  }
  function changed() {
    $("agendaError").textContent = "";
    $("agendaStatus").textContent = "";
    update();
    onDraftChange();
  }
  function reset(item = null, { initialSchedule, retainedDraft } = {}) {
    closeRowMenus();
    schedule.close();
    id = item?.id || null;
    fields.title = item?.title || "";
    fields.note = item?.note || "";
    fields.status = item?.status || "pending";
    series = !!item?.series;
    fields.category = item?.category ?? "";
    fields.color = item?.color ?? "#157e68";
    fields.priority = item?.priority ?? "normal";
    fields.scope = "one";
    fields.repeat = item?.series?.rule ?? null;
    fields.recolor = false;
    schedule.setValue(
      initialSchedule ?? { ...item, date: item?.date || model.selected },
    );
    baseline = JSON.stringify(values());
    if (retainedDraft) {
      fields.title = retainedDraft.title;
      fields.note = retainedDraft.note;
      fields.status = retainedDraft.status;
      for (const key of [
        "category",
        "color",
        "priority",
        "scope",
        "repeat",
        "recolor",
      ])
        if (key in retainedDraft) fields[key] = retainedDraft[key];
    }
    $("agendaError").textContent = "";
    $("agendaFormTitle").textContent = t(item ? "edit" : "new");
    update();
  }
  function canLeave() {
    return !isOpen || !hasDraft() || window.confirm(t("discard"));
  }
  function discard() {
    isOpen = false;
    reset();
    opener = null;
    session++;
  }
  function leave() {
    if (!isOpen) {
      // Invalidate a pending module load without resetting the hidden fields.
      session++;
      return true;
    }
    if (!canLeave()) return false;
    discard();
    return true;
  }
  function returnToList() {
    if (!canLeave()) return;
    const revision = session;
    return changeSidebar(
      "agendaDayDetails",
      () => {
        const target = opener;
        discard();
        render();
        restoreListScroll();
        const focus =
          target?.isConnected && target.getClientRects().length
            ? target
            : listFocusTarget();
        focus.focus({ preventScroll: true });
      },
      undefined,
      () => !disposed && isOpen && session === revision,
    );
  }
  function bind(listen, submit) {
    listen($("agendaBack"), "click", returnToList);
    listen(pane, "keydown", (event) => {
      if (!isOpen || isBusy() || event.isComposing || event.defaultPrevented)
        return;
      if (
        event.key === "Enter" &&
        (event.ctrlKey || event.metaKey || event.target.id === "agendaTitle")
      ) {
        event.preventDefault();
        if ($("agendaSave") && !$("agendaSave").disabled)
          $("agendaForm").requestSubmit($("agendaSave"));
      } else if (
        event.key === "Escape" &&
        !WorkTimeApp.ui.popover.anyOpen() &&
        event.target.tagName !== "SELECT"
      ) {
        event.preventDefault();
        returnToList();
      }
    });
    listen(scheduleRoot, "input", changed);
    listen($("agendaForm"), "submit", submit);
  }
  return {
    get isOpen() {
      return isOpen;
    },
    get id() {
      return id;
    },
    get session() {
      return session;
    },
    acceptSave(itemId, submitted, revision) {
      if (disposed || !isOpen || session !== revision) return false;
      const savedValues = JSON.stringify(submitted);
      if (JSON.stringify(values()) === savedValues) return true;
      id = itemId;
      baseline = savedValues;
      $("agendaFormTitle").textContent = t("edit");
      update();
      return false;
    },
    show,
    open,
    focusTitle,
    focusEditing,
    focusEntry,
    restoreListScroll,
    resetListScroll() {
      listScroll = 0;
    },
    values,
    hasDraft,
    reset,
    canLeave,
    discard,
    leave,
    update,
    bind,
    renderSchedule(close) {
      if (close) schedule.close();
      if (isOpen) schedule.render();
    },
    dispose() {
      disposed = true;
      isOpen = false;
      opener = null;
      schedule.dispose();
      controller?.dispose();
    },
  };
};
