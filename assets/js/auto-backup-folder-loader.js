"use strict";
/** Keep the folder settings UI out of the initial calendar payload. */
WorkTimeApp.ui.loadAutoBackupFolderSettings = (options) =>
  WorkTimeApp.services.assets.script(
    "assets/js/auto-backup-folder.js",
    options,
  );
document.addEventListener(
  "settings-open",
  () => void WorkTimeApp.ui.loadAutoBackupFolderSettings().catch(() => {}),
  true,
);
