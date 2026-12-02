import type { ReactNode } from "react";
import Btn from "../components/Btn";

export function WorkspaceToolbarIconButton({
  id,
  label,
  hint,
  icon,
  disabled,
  onClick,
}: {
  id: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Btn.Icon
      id={id}
      variant="text"
      layout="content"
      wave="none"
      icon={icon}
      iconSize="1.75rem"
      aria-label={label}
      data-hint-text={hint}
      disabled={disabled}
      onClick={onClick}
      className="hw-button ui-button icon-only workspace-toolbar-action workspace-toolbar-icon-button"
    />
  );
}
