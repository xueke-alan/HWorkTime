import { controllerState } from "../controller-state";

export type ScheduleRangeChoice = "day" | "week" | "future";

export const {
  state: scheduleRangeChoice,
  useSnapshot: useScheduleRangeChoice,
} = controllerState({ value: "day" as ScheduleRangeChoice, disabled: true });
