"use strict";
/** Device and media controllers share the active translation catalog. */
WorkTimeApp.ui.runtimeFolderText = (key, values) => {
  const id = "runtimeFolder." + key;
  const label = WorkTimeApp.i18n.t(id, values);
  return label === id ? key : label;
};
