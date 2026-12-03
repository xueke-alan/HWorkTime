"use strict";
WorkTimeApp.ui.vocabulary = (() => {
  const { ui, i18n } = WorkTimeApp;
  let workspace, pending, finishWaiting;
  let revision = 0;
  let disposed = false;
  let styleReady = false;
  let failed = false;
  const selected = () =>
    ui.dateInfo.isActive("tools") || ui.dateInfo.isActive("vocabulary");
  const retryText = () => i18n.t("copy.e2d53a6d3a");

  async function prepare() {
    const state = document.documentElement.dataset;
    if (state.appState !== "ready" && state.appState !== "failed") {
      // The tools can become visible before startup binds the learning archive.
      await new Promise((resolve) => {
        const listeners = new AbortController();
        finishWaiting = () => {
          listeners.abort();
          finishWaiting = undefined;
          resolve();
        };
        const options = { signal: listeners.signal };
        document.addEventListener("worktime:ready", finishWaiting, options);
        document.addEventListener("worktime:failed", finishWaiting, options);
        window.addEventListener("pagehide", finishWaiting, options);
      });
    }
    if (state.appState !== "ready" || disposed || !selected()) return;
    const load = () =>
      ui.loadFeature("vocabulary", {
        styleReady() {
          styleReady = true;
        },
        validate: () => typeof ui.createVocabularyWorkspace === "function",
      });
    try {
      await load();
    } catch {
      if (disposed || !selected()) return;
      await load();
    }
    if (!disposed && selected()) workspace = ui.createVocabularyWorkspace();
  }
  function setEntryStatus(error) {
    failed = error;
    const entry = document.getElementById("vocabularyOpen");
    if (!entry) return;
    entry.dataset.hintText = error
      ? retryText()
      : i18n.t("tools.vocabularyDescription");
    const status = entry.querySelector('[role="status"]');
    if (status) status.textContent = error ? retryText() : "";
  }
  function refresh() {
    if (workspace) return workspace.refresh();
    const panel = ui.sidebarApps?.forApp("vocabulary").panel;
    if (!panel || panel.hidden || !styleReady || pending) return;
    const heading = document.createElement("h2");
    heading.textContent = i18n.t("vocabulary.title");
    const button = ui.native.createElement("button");
    button.className = "ui-button";
    button.textContent = failed ? retryText() : i18n.t("vocabulary.start");
    button.onclick = () => open();
    panel.replaceChildren(heading, button);
  }
  async function open(options) {
    if (disposed) return;
    const request = ++revision;
    const entry = document.getElementById("vocabularyOpen");
    entry?.setAttribute("aria-busy", "true");
    setEntryStatus(false);
    try {
      if (!workspace) {
        pending ??= prepare().finally(() => {
          pending = undefined;
        });
        await pending;
        if (request !== revision || !workspace || !selected()) return;
      }
      return await workspace.open(options);
    } catch (error) {
      if (request !== revision || disposed) return;
      console.error("Could not open vocabulary", error);
      setEntryStatus(true);
      if (!workspace && ui.dateInfo.isActive("vocabulary")) refresh();
    } finally {
      if (request === revision) entry?.removeAttribute("aria-busy");
    }
  }
  return {
    open,
    refresh,
    get isMini() {
      return workspace?.isMini ?? false;
    },
    hasDraft() {
      return workspace?.hasDraft() ?? false;
    },
    dispose() {
      disposed = true;
      finishWaiting?.();
      workspace?.dispose();
    },
  };
})();
