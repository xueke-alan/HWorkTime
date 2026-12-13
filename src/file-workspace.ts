import { mountWorkspace } from "./workspace-entry";
import { fileViewStyles } from "./features/load";
WorkTimeApp.ui.fileWorkspace = {
  mountWorkspace,
  async loadAgenda() {
    const [editor] = await Promise.all([
      import("./agenda/mount"),
      ...fileViewStyles("agenda-editor").map((file) =>
        WorkTimeApp.services.assets.style(file),
      ),
    ]);
    return editor;
  },
};
