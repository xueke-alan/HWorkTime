"use strict";
/** Own storage failure text; never reads or modifies business state. */
WorkTimeApp.ui.createStorageStatus = function ({ element: $, window }) {
  let mounted = false;
  let noticeRenderer = null;
  function setNotice(render) {
    noticeRenderer = render;
    $("storageNoticeText").textContent = render();
  }
  function languageChanged() {
    if (noticeRenderer) $("storageNoticeText").textContent = noticeRenderer();
  }
  function explain(error, fallback) {
    const key =
      {
        LOCK_BUSY: "multipleWindows",
        QUOTA_EXCEEDED: "full",
        STORAGE_UNAVAILABLE: "unavailable",
        STORAGE_TIMEOUT: "slow",
        UNSUPPORTED_VERSION: "unsupported",
        LEGACY_CONFLICT: "externalUpdate",
      }[error?.code] || fallback;
    return WorkTimeApp.i18n.t("storageNotice." + key);
  }
  function mount({
    readError = null,
    accessError = null,
    loadIssue = null,
  } = {}) {
    if (mounted) return;
    mounted = true;
    if (readError)
      setNotice(() =>
        explain(
          readError,
          loadIssue === "unavailable"
            ? "unavailable"
            : loadIssue === "unsupported"
              ? "unsupported"
              : loadIssue === "corrupt"
                ? "corrupt"
                : "readFailed",
        ),
      );
    else if (accessError) setNotice(() => explain(accessError, "saveFailed"));
    window.document.addEventListener(
      "worktime:languagechange",
      languageChanged,
    );
  }
  return {
    externalUpdate() {
      $("storageNotice").classList.remove("hidden");
      setNotice(() => WorkTimeApp.i18n.t("storageNotice.externalUpdate"));
    },
    mount,
    warningMessage(error) {
      // Capture this failure so later storage events do not rewrite its history.
      return error
        ? () => explain(error, "saveFailed")
        : noticeRenderer ||
            (() => WorkTimeApp.i18n.t("storageNotice.saveFailed"));
    },
    commit(result, failed) {
      $("storageNotice").classList.toggle("hidden", !failed);
      if (!result.persisted)
        setNotice(() => explain(result.error, "saveFailed"));
    },
    recoveryFailed(error) {
      setNotice(() => explain(error, "recoveryFailed"));
    },
    accessFailed(error) {
      setNotice(() => explain(error, "saveFailed"));
    },
    dispose() {
      if (!mounted) return;
      mounted = false;
      window.document.removeEventListener(
        "worktime:languagechange",
        languageChanged,
      );
    },
  };
};
