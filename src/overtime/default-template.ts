import data from "./延长服务工时申请表.xlsx?inline";
import type { StoredTemplate } from "./storage";

export const defaultTemplate: StoredTemplate = {
  name: "延长服务工时申请表.xlsx",
  bytes: Uint8Array.from(atob(data.split(",", 2)[1]), (character) =>
    character.charCodeAt(0),
  ).buffer,
};
