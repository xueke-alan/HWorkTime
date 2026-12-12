"use strict";

WorkTimeApp.ui.createAgendaMemo = function ({
  summary,
  model,
  t,
  save,
  onSaveSettled,
}) {
  summary.insertAdjacentHTML(
    "afterbegin",
    `<section class="agenda-memo" data-left-motion-row aria-labelledby="agendaMemoLabel">
      <label id="agendaMemoLabel" for="agendaMemo"></label>
      <textarea data-ui="textarea" id="agendaMemo" rows="6" maxlength="10000" aria-describedby="agendaMemoStatus"></textarea>
      <span id="agendaMemoStatus" role="status" aria-live="polite" hidden></span>
      <button data-ui="button" id="agendaMemoRetry" type="button" class="ui-button" hidden></button>
    </section>`,
  );
  const input = summary.querySelector("#agendaMemo");
  const label = summary.querySelector("#agendaMemoLabel");
  const statusNode = summary.querySelector("#agendaMemoStatus");
  const retry = summary.querySelector("#agendaMemoRetry");
  let dirty = false;
  let status = "";
  let task = null;
  let disposed = false;

  function render() {
    const saved = model.state.memo ?? "";
    if (!dirty && !task && input.value !== saved) input.value = saved;
    label.textContent = t("memo");
    input.placeholder = t("memoHint");
    input.disabled = model.loadIssue === "unsupported";
    statusNode.textContent = t(status || "memoAutoSave");
    statusNode.hidden = retry.hidden = status !== "saveFailed";
    retry.textContent = t("memoRetry");
  }

  async function drain() {
    try {
      while (dirty && !disposed) {
        const text = input.value;
        status = "memoSaving";
        render();
        const failedBefore = model.storageFailed;
        let persisted = false;
        try {
          persisted = (await save(text)).persisted;
        } catch {
          // Keep the input and let the user retry this or a newer value.
        }
        if (disposed) return;
        dirty = !persisted || input.value !== text;
        status = persisted ? "saved" : "saveFailed";
        render();
        if (!persisted || failedBefore !== model.storageFailed) onSaveSettled();
        if (!persisted) return;
      }
    } finally {
      task = null;
    }
  }
  function savePending() {
    if (task) return task;
    if (!dirty || disposed) return Promise.resolve();
    return (task = Promise.resolve().then(drain));
  }
  return {
    render,
    focus: () => input.focus(),
    hasDraft: () => dirty || Boolean(task),
    bind(listen) {
      listen(input, "input", () => {
        dirty = true;
        void savePending();
      });
      listen(retry, "click", () => void savePending());
    },
    async prepareArchive() {
      let pending = savePending();
      await pending;
      while (task && task !== pending) {
        pending = task;
        await pending;
      }
      if (dirty) throw Error(t("saveFailed"));
    },
    dispose() {
      disposed = true;
    },
  };
};
