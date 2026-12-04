"use strict";
/** templates controller. Instantiate once, then bind after all actions are connected. */
WorkTimeApp.ui.createTemplateController = function (options) {
  const events = WorkTimeApp.ui.createEventScope();
  const { model, element: $, actions, core: C, application } = options;
  const templateLimit = WorkTimeApp.domain.state.TIME_TEMPLATE_LIMIT;
  const dialog = WorkTimeApp.ui.workspaceViews.timeTemplateDialog;
  const templateHeaders = {
    timeTemplateList: {
      button: "editTimeTemplates",
      title: "timeTemplateSectionTitle",
    },
    batchTimeTemplateList: {
      button: "batchEditTimeTemplates",
      title: "batchTimeTemplateSectionTitle",
    },
  };
  let disposed = false,
    formVersion = 0,
    editingList = null;
  function updateTemplateEditMode(list, editing) {
    const { button, title } = templateHeaders[list];
    if (editing) $(list).dataset.editing = "true";
    else delete $(list).dataset.editing;
    $(button).setAttribute("aria-pressed", String(editing));
    const label = $(title);
    const key = editing ? "editor.editTimeTemplates" : "copy.a4de4da184";
    label.dataset.i18nText = JSON.stringify({ 0: key });
    label.textContent = WorkTimeApp.i18n.t(key);
  }

  function setEditingList(next) {
    if (editingList) updateTemplateEditMode(editingList, false);
    editingList = next;
    if (next) updateTemplateEditMode(next, true);
  }

  function updateTemplateLimit() {
    const full = model.state.timeTemplates.length >= templateLimit;
    for (const id of ["addTimeTemplate", "batchAddTimeTemplate"]) {
      const button = $(id);
      button.disabled = full;
      button.dataset.hintText = full
        ? WorkTimeApp.i18n.t("copy.b4c64a5057")
        : WorkTimeApp.i18n.t("copy.b464e3690d");
      button.setAttribute("aria-label", button.dataset.hintText);
      const icon = button.querySelector("use"),
        href = full ? "#icon-block" : "#icon-add";
      if (icon.getAttribute("href") !== href) icon.setAttribute("href", href);
    }
  }

  let templateEditingId = null,
    renderedTemplates = null,
    renderedBatchTemplates = null,
    renderedTemplateIds = null,
    renderedBatchTemplateIds = null;
  function animateNewTemplates(list, previous) {
    const current = new Set(model.state.timeTemplates.map((t) => t.id));
    if (previous)
      list.querySelectorAll(".time-template-chip").forEach((chip) => {
        const button = chip.querySelector(
            "[data-template-fill],[data-batch-template]",
          ),
          id = button?.dataset.templateFill || button?.dataset.batchTemplate;
        if (id && !previous.has(id))
          WorkTimeApp.ui.motion?.play(chip, "motion-enter");
      });
    return current;
  }
  function renderTimeTemplates() {
    const signature =
      WorkTimeApp.i18n.language + JSON.stringify(model.state.timeTemplates);
    if (signature === renderedTemplates) return;
    renderedTemplates = signature;
    renderTemplateButtons($("timeTemplateList"), false);
    renderedTemplateIds = animateNewTemplates(
      $("timeTemplateList"),
      renderedTemplateIds,
    );
    renderBatchTimeTemplates();
  }
  function openTimeTemplate(template, event) {
    if (dialog.busy) return;
    if (!template && model.state.timeTemplates.length >= templateLimit) {
      actions.toast(WorkTimeApp.i18n.t("copy.b4c64a5057"));
      return;
    }
    templateEditingId = template ? template.id : null;
    dialog.error = "";
    dialog.request = {
      version: ++formVersion,
      template,
      origin: event.detail > 0 ? { x: event.pageX, y: event.pageY } : undefined,
      save: saveTemplate,
      remove: removeTemplate,
    };
    dialog.open = true;
  }
  function applyTimeTemplate(template, prefix) {
    const { setTimeValue } = WorkTimeApp.ui.workspaceViews;
    const options =
      prefix === "day" ? { fadeFromPlaceholder: true } : undefined;
    setTimeValue($(prefix + "Start"), template.start, options);
    setTimeValue($(prefix + "End"), template.end, options);
    $(prefix + "Next").checked = template.nextDay;
  }
  function renderTemplateButtons(host, batch) {
    WorkTimeApp.ui.workspaceViews.TimeTemplates(host, {
      items: model.state.timeTemplates,
      batch,
      nextDay: WorkTimeApp.i18n.t("copy.c751037c58"),
    });
  }
  function renderBatchTimeTemplates() {
    updateTemplateLimit();
    const signature =
      WorkTimeApp.i18n.language + JSON.stringify(model.state.timeTemplates);
    if (signature === renderedBatchTemplates) return;
    renderedBatchTemplates = signature;
    const list = $("batchTimeTemplateList");
    renderTemplateButtons(list, true);
    renderedBatchTemplateIds = animateNewTemplates(
      list,
      renderedBatchTemplateIds,
    );
  }
  let bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    disposed = false;
    for (const [list, { button }] of Object.entries(templateHeaders))
      events.listen($(button), "click", () => {
        if (!dialog.open) setEditingList(editingList === list ? null : list);
      });
    events.handler($("addTimeTemplate"), "onclick", (event) =>
      openTimeTemplate(null, event),
    );
    events.handler($("timeTemplateList"), "onclick", async (e) => {
      const id = e.target.closest("[data-template-fill]")?.dataset.templateFill;
      const template = model.state.timeTemplates.find((t) => t.id === id);
      if (!template) return;
      if (editingList === "timeTemplateList") {
        openTimeTemplate(template, e);
        return;
      }
      applyTimeTemplate(template, "day");
      if (await actions.saveDayEdit())
        actions.toast(
          model.storageFailed
            ? WorkTimeApp.i18n.t("copy.5897d1052d")
            : WorkTimeApp.i18n.t("nav.applied", { name: template.name }),
        );
    });
    events.handler($("batchAddTimeTemplate"), "onclick", (event) =>
      openTimeTemplate(null, event),
    );
    events.handler($("batchTimeTemplateList"), "onclick", (e) => {
      const id = e.target.closest("[data-batch-template]")?.dataset
        .batchTemplate;
      const template = model.state.timeTemplates.find((item) => item.id === id);
      if (!template) return;
      if (editingList === "batchTimeTemplateList") {
        openTimeTemplate(template, e);
        return;
      }
      applyTimeTemplate(template, "batch");
      actions.updateBatchNextToggle();
      renderBatchTimeTemplates();
      $("batchError").textContent = "";
      actions.refreshBatchPreview();
    });
    for (const id of ["batchStart", "batchEnd"])
      events.listen($(id), "input", renderBatchTimeTemplates);
  }
  async function saveTemplate(fields) {
    if (disposed || !dialog.open || dialog.busy) return;
    dialog.busy = true;
    dialog.error = "";
    try {
      if (
        !templateEditingId &&
        model.state.timeTemplates.length >= templateLimit
      )
        throw Error(WorkTimeApp.i18n.t("copy.875c3553f3"));
      const template = C.validateTimeTemplate({
        ...fields,
        id: templateEditingId || WorkTimeApp.services.archive.uuid(),
      });
      const saved = (
        await application.saveTemplate(template, !!templateEditingId)
      ).persisted;
      if (disposed) return;
      templateEditingId = template.id;
      renderTimeTemplates();
      if (saved) {
        if (dialog.request.template) setEditingList(null);
        dialog.open = false;
      } else dialog.error = WorkTimeApp.i18n.t("copy.61e356982e");
      actions.saveFeedback(saved, WorkTimeApp.i18n.t("copy.8d44bed273"));
    } catch (error) {
      if (!disposed)
        dialog.error = WorkTimeApp.i18n.message(
          error.userMessage || error.message,
        );
    } finally {
      if (!disposed) dialog.busy = false;
    }
  }
  async function removeTemplate() {
    if (disposed || !dialog.open || dialog.busy || !templateEditingId) return;
    dialog.busy = true;
    dialog.error = "";
    try {
      const saved = (await application.removeTemplate(templateEditingId))
        .persisted;
      if (disposed) return;
      renderTimeTemplates();
      if (saved) setEditingList(null);
      dialog.open = false;
      actions.saveFeedback(saved, WorkTimeApp.i18n.t("copy.ea6b072dea"));
    } catch (error) {
      if (!disposed)
        dialog.error = WorkTimeApp.i18n.message(
          error.userMessage || error.message,
        );
    } finally {
      if (!disposed) dialog.busy = false;
    }
  }
  function dispose() {
    disposed = true;
    setEditingList(null);
    dialog.open = false;
    dialog.busy = false;
    dialog.request = null;
    events.dispose();
    bound = false;
  }
  function hasDraft() {
    if (!dialog.open || !$("timeTemplateForm")) return false;
    const original = model.state.timeTemplates.find(
      (item) => item.id === templateEditingId,
    );
    return (
      $("timeTemplateName").value !== (original?.name || "") ||
      $("timeTemplateStart").value !== (original?.start || "") ||
      $("timeTemplateEnd").value !== (original?.end || "") ||
      $("timeTemplateNext").checked !== !!original?.nextDay
    );
  }
  return {
    bind,
    dispose,
    renderTimeTemplates,
    renderBatchTimeTemplates,
    hasDraft,
  };
};
