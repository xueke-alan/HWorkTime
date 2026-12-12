import Button, { type ButtonProps } from "antd/es/button";
import type { DropdownProps } from "antd/es/dropdown";
import type { PopconfirmProps } from "antd/es/popconfirm";
import { cloneElement, type ReactElement } from "react";
import { createDeferredModule } from "./deferred-module";

const usePopups = createDeferredModule(() => import("./button-popups"));

// A pending or failed confirmation must never invoke the unconfirmed action.
type Trigger = { children: ReactElement<ButtonProps> };
function pending({ children }: Trigger, retry?: () => void) {
  if (!retry)
    return cloneElement(children, { disabled: true, "aria-busy": true });
  const { t } = WorkTimeApp.i18n;
  return (
    <Button htmlType="button" onClick={retry} title={t("secondary.failed")}>
      {t("copy.e2d53a6d3a")}
    </Button>
  );
}
export function Dropdown(props: DropdownProps & Trigger) {
  const { module, retry } = usePopups();
  return module ? <module.Dropdown {...props} /> : pending(props, retry);
}
export function Popconfirm(props: PopconfirmProps & Trigger) {
  const { module, retry } = usePopups();
  return module ? <module.Popconfirm {...props} /> : pending(props, retry);
}
