import { renderAnalysisSidebar } from "./sidebar";
import { renderAnalysisHover, positionAnalysisHover } from "./hover";
import { renderAnalysisMetrics, afterAnalysisRender } from "./metrics";

export { default as AnalysisSidebar } from "./AnalysisSidebar";
export { default as AnalysisMetrics } from "./AnalysisMetrics";
export { default as AnalysisHover } from "./AnalysisHover";

export const analysisBridge = {
  renderAnalysisSidebar,
  renderAnalysisHover,
  positionAnalysisHover,
  renderAnalysisMetrics,
  afterAnalysisRender,
};
