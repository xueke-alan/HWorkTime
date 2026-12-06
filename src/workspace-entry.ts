import * as native from "./dom";
import { createElement } from "react";
import Workspace from "./WorkWorkspace";
import { calendarCells } from "./workspace/CalendarGrid";
import { renderYearCalendar } from "./workspace/YearCalendar";
import { mountTimetable } from "./agenda/Timetable";
import { mountView } from "./mount-view";
import { createAppBridge } from "./workspace/app-bridge";
import { mountFooterApps } from "./workspace/footer-apps";
import { mountToolDirectory } from "./tools/mount";
import { renderAnalysisSidebar } from "./analysis/sidebar";
import { renderAnalysisHover, positionAnalysisHover } from "./analysis/hover";
import { renderAnalysisMetrics, afterAnalysisRender } from "./analysis/metrics";
import { confirmations } from "./imports/confirmations";
import { records, holdImportRecords } from "./imports/records";
import { renderWorkspaceTabs } from "./workspace/tabs";
import { workspaceViews } from "./workspace/views";
import { overtimeApplication } from "./overtime/state";
import { loadFeature } from "./features/load";
import { ranchBackup } from "./workspace/top-pets/ranch-store";
export async function mountWorkspace(signal?: AbortSignal) {
  WorkTimeApp.services.appBridge = createAppBridge();
  WorkTimeApp.services.ranchBackup = ranchBackup;
  WorkTimeApp.ui.overtimeApplication = overtimeApplication;
  WorkTimeApp.ui.loadFeature = loadFeature;
  WorkTimeApp.ui.calendarCells = calendarCells;
  WorkTimeApp.ui.renderYearCalendar = renderYearCalendar;
  WorkTimeApp.ui.mountTimetable = mountTimetable;
  WorkTimeApp.ui.native = native;
  WorkTimeApp.ui.workspaceViews = workspaceViews;
  WorkTimeApp.ui.renderWorkspaceTabs = renderWorkspaceTabs;
  WorkTimeApp.ui.renderAnalysisSidebar = renderAnalysisSidebar;
  WorkTimeApp.ui.renderAnalysisHover = renderAnalysisHover;
  WorkTimeApp.ui.positionAnalysisHover = positionAnalysisHover;
  WorkTimeApp.ui.renderAnalysisMetrics = renderAnalysisMetrics;
  WorkTimeApp.ui.afterAnalysisRender = afterAnalysisRender;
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
