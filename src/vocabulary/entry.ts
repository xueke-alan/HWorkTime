import { mountVocabularyPage } from "./Pages";
import { mountVocabularyNavigation } from "./mount";

export function registerVocabularyViews() {
  Object.assign(WorkTimeApp.ui, {
    mountVocabularyPage,
    mountVocabularyNavigation,
  });
}
