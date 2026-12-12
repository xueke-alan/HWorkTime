import { flushSync } from "react-dom";
import { controllerState } from "../controller-state";
import { fileViewStyles } from "../features/load";

const { state, useSnapshot } = controllerState({
  Pane: null as typeof import("./SettingsPane").default | null,
});

export async function loadSettingsView(valid: () => boolean) {
  if (state.Pane || !valid()) return;
  const [{ default: Pane, settingsViews }] = await Promise.all([
    import("./SettingsPane"),
    ...fileViewStyles("settings").map((file) =>
      WorkTimeApp.services.assets.style(file),
    ),
  ]);
  if (state.Pane || !valid()) return;
  Object.assign(WorkTimeApp.ui.workspaceViews, settingsViews);
  flushSync(() => {
    state.Pane = Pane;
  });
  WorkTimeApp.i18n.apply(document.getElementById("settingsPane")!);
  document.dispatchEvent(new Event("worktime:settings-mounted"));
}

export default function SettingsPaneSlot() {
  const { Pane } = useSnapshot();
  return (
    <section
      id="settingsPane"
      data-sidebar-region=""
      className="page-settings-pane"
      hidden
      aria-labelledby="pageSettingsTitle"
    >
      {Pane && <Pane />}
    </section>
  );
}
