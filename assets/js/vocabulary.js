"use strict";
WorkTimeApp.ui.vocabulary = (() => {
  let pending,
    loading = false,
    styleReady = false,
    disposed = false;
  const t = (key) => WorkTimeApp.i18n.t("vocabulary." + key);
  function prepare() {
    pending ||= WorkTimeApp.ui
      .loadFeature("vocabulary", {
        styleReady() {
          styleReady = true;
        },
        validate: () => WorkTimeApp.ui.vocabulary !== loader,
      })
      .catch((error) => {
        pending = null;
        throw error;
      });
    return pending;
  }
  const loader = {
    refresh() {
      const panel = WorkTimeApp.ui.sidebarApps?.forApp("vocabulary").panel;
      if (!panel || panel.hidden || !styleReady || loading) return;
      panel.replaceChildren();
      const heading = document.createElement("h2");
      heading.textContent = t("title");
      const button = WorkTimeApp.ui.native.createElement("button");
      button.className = "ui-button";
      button.textContent = t("start");
      button.onclick = () => loader.open();
      panel.append(heading, button);
    },
    async open(options) {
      if (disposed || loading) return;
      loading = true;
      const panel = WorkTimeApp.ui.sidebarApps?.forApp("vocabulary").panel;
      const entry = document.getElementById("vocabularyOpen");
      entry?.setAttribute("aria-busy", "true");
      try {
        await prepare();
        if (WorkTimeApp.ui.vocabulary === loader)
          throw Error("Vocabulary did not initialize");
        if (
          !disposed &&
          (WorkTimeApp.ui.dateInfo.isActive("tools") ||
            WorkTimeApp.ui.dateInfo.isActive("vocabulary"))
        )
          await WorkTimeApp.ui.vocabulary.open(options);
      } catch {
        if (disposed) return;
        if (entry) {
          entry.dataset.hintText = t("retry");
          const description = entry.querySelector("span");
          if (description) description.textContent = t("retry");
        }
        if (WorkTimeApp.ui.dateInfo.isActive("vocabulary")) {
          loading = false;
          loader.refresh();
          const button = panel.querySelector("button");
          if (button) button.textContent = t("retry");
        }
      } finally {
        loading = false;
        entry?.removeAttribute("aria-busy");
      }
    },
    dispose() {
      disposed = true;
    },
  };
  return loader;
})();
