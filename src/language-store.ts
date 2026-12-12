import { useSyncExternalStore } from "react";

let catalogRevision = 0;
const languageListeners = new Set<() => void>();
function catalogChanged() {
  catalogRevision++;
  for (const listener of languageListeners) listener();
}
export function observeLanguage(listener: () => void) {
  if (!languageListeners.size) {
    document.addEventListener("worktime:languagechange", catalogChanged);
    document.addEventListener("worktime:localemodule", catalogChanged);
  }
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
    if (!languageListeners.size) {
      document.removeEventListener("worktime:languagechange", catalogChanged);
      document.removeEventListener("worktime:localemodule", catalogChanged);
    }
  };
}
function snapshot() {
  return catalogRevision + ":" + WorkTimeApp.i18n.language;
}

export function useLanguage() {
  useSyncExternalStore(observeLanguage, snapshot, snapshot);
  return WorkTimeApp.i18n.language;
}
