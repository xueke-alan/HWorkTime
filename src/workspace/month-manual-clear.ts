import { controllerState } from "../controller-state";

export const { state: monthManualClear, useSnapshot: useMonthManualClear } =
  controllerState({
    month: "",
    disabled: true,
    busy: false,
    clear: null as
      | null
      | ((
          month: string,
          beforeRefresh?: () => void | Promise<void>,
        ) => Promise<boolean | void>),
  });
