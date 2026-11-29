import { controllerState } from "../controller-state";

export const { state: dayActions, useSnapshot: useDayActions } =
  controllerState({
    leaveLabel: "请假",
    leaveActive: false,
    overtimeLabel: "计划加班",
    overtimeIcon: "#icon-today",
    overtimeActive: false,
  });
