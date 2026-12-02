"use strict";
/** Tiny entry point: the tutor and curriculum stay out of the startup path. */
WorkTimeApp.ui.typing = (() => {
  let pending = null,
    revision = 0,
    disposed = false;
  const t = (key) => WorkTimeApp.i18n.t("typing." + key);
  function clearLoading(entry) {
    if (!entry?.hasAttribute("aria-busy")) return;
    entry.removeAttribute("aria-busy");
    const status = entry.querySelector('[role="status"]');
    if (status) status.textContent = "";
    entry.dataset.hintText = WorkTimeApp.i18n.t("tools.typingDescription");
  }
  const loader = {
    refresh() {},
    async open() {
      if (disposed || !WorkTimeApp.ui.dateInfo.isDevelopmentEnabled()) return;
      const request = ++revision;
      const current = () => !disposed && revision === request;
      if (document.documentElement.dataset.appState !== "ready") {
        await new Promise((resolve) =>
          document.addEventListener("worktime:ready", resolve, { once: true }),
        );
        if (!current() || !WorkTimeApp.ui.dateInfo.isDevelopmentEnabled())
          return;
      }
      if (!WorkTimeApp.ui.dateInfo.isActive("tools"))
        WorkTimeApp.ui.dateInfo.showToolsPanel();
      const entry = document.getElementById("typingOpen");
      const status = entry?.querySelector('[role="status"]');
      try {
        if (!pending)
          pending = WorkTimeApp.ui
            .loadFeature("typing", {
              validate: () => WorkTimeApp.ui.typing !== loader,
            })
            .catch((error) => {
              pending = null;
              throw error;
            });
        if (entry) {
          entry.setAttribute("aria-busy", "true");
          entry.dataset.hintText = t("loading");
        }
        if (status) status.textContent = t("loading");
        await pending;
        if (!current()) return;
        clearLoading(entry);
        if (
          !WorkTimeApp.ui.dateInfo.isDevelopmentEnabled() ||
          !WorkTimeApp.ui.dateInfo.isActive("tools")
        )
          return;
        if (WorkTimeApp.ui.typing === loader)
          throw Error("Typing did not initialize");
        await WorkTimeApp.ui.typing.open();
      } catch {
        if (!current()) return;
        clearLoading(entry);
        if (entry) entry.dataset.hintText = t("loadFailed");
        if (status) status.textContent = t("loadFailed");
      }
    },
    close() {
      ++revision;
      clearLoading(document.getElementById("typingOpen"));
    },
    dispose() {
      disposed = true;
    },
  };
  return loader;
})();
