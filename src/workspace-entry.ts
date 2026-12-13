import * as native from "./dom";
import { createElement } from "react";
import Workspace from "./WorkWorkspace";
import { calendarCells } from "./workspace/CalendarGrid";
import { loadYearView } from "./workspace/YearCalendarSlot";
import { loadSettingsView } from "./workspace/SettingsPaneSlot";
import { loadImportConfirmations } from "./workspace/WorkspaceDialogs";
import { loadSummaryPet } from "./workspace/pixelpets/SummaryPetSlot";
import { loadTopPets, loadRanchBackup } from "./workspace/top-pets/TopPetsSlot";
import { mountView } from "./mount-view";
import { createAppBridge } from "./workspace/app-bridge";
import { mountFooterApps } from "./workspace/footer-apps";
import { mountToolDirectory } from "./tools/mount";
import { loadAnalysisView } from "./analysis/load";
import { confirmations } from "./imports/confirmations";
import { records, holdImportRecords } from "./imports/records";
import { renderWorkspaceTabs } from "./workspace/tabs";
import { workspaceViews } from "./workspace/views";
import { overtimeApplication } from "./overtime/state";
import { fileViewStyles, loadFeature } from "./features/load";
export async function mountWorkspace(signal?: AbortSignal) {
  WorkTimeApp.services.appBridge = createAppBridge();
  WorkTimeApp.services.loadRanchBackup = loadRanchBackup;
  WorkTimeApp.ui.overtimeApplication = overtimeApplication;
  WorkTimeApp.ui.loadFeature = loadFeature;
  WorkTimeApp.ui.calendarCells = calendarCells;
  WorkTimeApp.ui.loadYearView = loadYearView;
  WorkTimeApp.ui.loadSettingsView = loadSettingsView;
  WorkTimeApp.ui.loadImportConfirmations = loadImportConfirmations;
  WorkTimeApp.ui.loadSummaryPet = loadSummaryPet;
  WorkTimeApp.ui.loadTopPets = loadTopPets;
  WorkTimeApp.ui.loadAgendaView = async () => {
    const [{ agendaViews, mountTimetable }] = await Promise.all([
      import("./agenda/workspace-view"),
      ...fileViewStyles("agenda").map((file) =>
        WorkTimeApp.services.assets.style(file),
      ),
    ]);
    Object.assign(workspaceViews, agendaViews);
    WorkTimeApp.ui.mountTimetable = mountTimetable;
  };
  WorkTimeApp.ui.native = native;
  WorkTimeApp.ui.workspaceViews = workspaceViews;
  WorkTimeApp.ui.renderWorkspaceTabs = renderWorkspaceTabs;
  WorkTimeApp.ui.loadAnalysisView = loadAnalysisView;
  WorkTimeApp.ui.confirmations = confirmations;
  WorkTimeApp.ui.importRecords = records;
  WorkTimeApp.ui.holdImportRecords = holdImportRecords;
  WorkTimeApp.ui.mountFooterApps = mountFooterApps;
  WorkTimeApp.ui.mountToolDirectory = mountToolDirectory;
  const host = document.getElementById("worktime-app");
  if (!host) throw new Error("Missing workspace container");
  const view = mountView(host);
  try {
    for (let stage = 0; stage <= 4; stage++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      view.render(createElement(Workspace, { stage }));
    }
    WorkTimeApp.i18n.apply();
  } catch (error) {
    view.dispose();
    throw error;
  }
  return view.dispose;
}
