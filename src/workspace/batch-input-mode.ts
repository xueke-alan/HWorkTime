import { controllerState } from "../controller-state";

export type BatchInputMode = "direct" | "overtime";

export const { state: batchInputMode, useSnapshot: useBatchInputMode } =
  controllerState({ value: "direct" as BatchInputMode, revision: 0 });
