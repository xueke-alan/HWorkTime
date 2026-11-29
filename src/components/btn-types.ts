import type { CSSProperties, MouseEvent, ReactNode, Ref } from "react";
import type { ButtonProps } from "antd/es/button";
import type { DropdownProps } from "antd/es/dropdown";
import type { PopconfirmProps } from "antd/es/popconfirm";
import type { TooltipProps } from "antd/es/tooltip";

export type BtnElement = HTMLButtonElement | HTMLAnchorElement;
export type BtnWave = "inherit" | "ant" | "inset" | "none";
export type BtnVariant = ButtonProps["variant"] | "bold";
export type BtnActionEvent = MouseEvent<HTMLElement>;
export type BtnAction = (event: BtnActionEvent) => void | Promise<unknown>;
export interface BtnFile {
  accept?: string;
  multiple?: boolean;
  directory?: boolean;
  onFiles: (files: File[], event: BtnActionEvent) => void | Promise<unknown>;
}
export interface BtnLongPress {
  enabled?: () => boolean;
  onAction: () => void | Promise<unknown>;
  duration?: number;
  feedbackDelay?: number;
  progress?: boolean;
  cancelShortAfterFeedback?: boolean;
}
export type BtnConfirm = Omit<
  PopconfirmProps,
  "children" | "onConfirm" | "onCancel" | "open" | "defaultOpen" | "disabled"
> & { onCancel?: () => void };
export type BtnMenu = Omit<DropdownProps, "children" | "disabled"> & {
  menu: NonNullable<DropdownProps["menu"]>;
};
export interface BtnAppearance {
  variant?: BtnVariant;
  bold?: boolean;
  radius?: CSSProperties["borderRadius"];
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  iconSize?: CSSProperties["fontSize"];
  gap?: CSSProperties["gap"];
  align?: "remaining" | "start" | "center";
  layout?: "standard" | "content";
  wrap?: boolean;
  suffix?: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  wave?: BtnWave;
  press?: boolean;
}
type BtnBase = Omit<ButtonProps, "variant" | "href" | "htmlType"> &
  BtnAppearance & {
    ref?: Ref<BtnElement>;
    tooltip?: ReactNode | TooltipProps;
    pressed?: boolean;
    defaultPressed?: boolean;
    onPressedChange?: (pressed: boolean) => void;
    pressedProps?: Pick<
      ButtonProps,
      "icon" | "children" | "color" | "variant" | "danger"
    >;
    longPress?: BtnLongPress;
    autoLoading?: boolean;
    loadingPlacement?: "icon" | "overlay";
    onActionError?: (error: unknown) => void;
  };
type BtnCommand = {
  href?: never;
  htmlType?: "button";
  menu?: never;
  file?: never;
  confirm?: BtnConfirm;
  onAction?: BtnAction;
};
type BtnFileCommand = Omit<BtnCommand, "file" | "onAction"> & {
  file: BtnFile;
  onAction?: never;
};
type BtnMenuCommand = {
  href?: never;
  htmlType?: "button";
  menu: BtnMenu;
  file?: never;
  confirm?: never;
  onAction?: never;
};
type BtnLink = {
  href: string;
  htmlType?: never;
  menu?: never;
  file?: never;
  confirm?: never;
  onAction?: never;
  longPress?: never;
  autoLoading?: never;
};
type BtnSubmit = {
  href?: never;
  htmlType: "submit" | "reset";
  menu?: never;
  file?: never;
  confirm?: never;
  onAction?: never;
  longPress?: never;
  autoLoading?: never;
};
export type BtnProps = BtnBase &
  (BtnCommand | BtnFileCommand | BtnMenuCommand | BtnLink | BtnSubmit);

export interface BtnDefaults extends BtnAppearance {
  size?: ButtonProps["size"];
  color?: ButtonProps["color"];
  disabled?: boolean;
}
