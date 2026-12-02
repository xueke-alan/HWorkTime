import { MirroredCalendarRepeatIcon } from "../tabler-icons";
import { WorkspaceToolbarIconButton } from "./WorkspaceToolbarIconButton";

export function WorkspaceReturnButton({
  id,
  label,
  hint,
  onClick,
}: {
  id: string;
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <WorkspaceToolbarIconButton
      id={id}
      label={label}
      hint={hint}
      icon={<MirroredCalendarRepeatIcon />}
      onClick={onClick}
    />
  );
}
