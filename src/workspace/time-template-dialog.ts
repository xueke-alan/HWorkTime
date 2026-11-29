import { controllerState } from "../controller-state";
import type { SidebarModalOrigin } from "./sidebar-modal-motion";
import type { TemplateItem } from "./views/TimeTemplates";

type TemplateFields = Omit<TemplateItem, "id">;

interface TemplateRequest {
  version: number;
  template: TemplateItem | null;
  origin?: SidebarModalOrigin;
  save: (fields: TemplateFields) => Promise<void>;
  remove: () => Promise<void>;
}

export const { state: timeTemplateDialog, useSnapshot: useTimeTemplateDialog } =
  controllerState({
    open: false,
    busy: false,
    error: "",
    request: null as TemplateRequest | null,
  });
