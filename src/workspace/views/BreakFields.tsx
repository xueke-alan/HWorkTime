import TimeInput, { setTimeValue } from "../../components/TimeInput";
import Button from "antd/es/button";
import { TrashIcon } from "../../tabler-icons";
import type { MouseEvent } from "react";
export interface BreakRow {
  start: string;
  end: string;
}
function clear(event: MouseEvent<HTMLButtonElement>) {
  const inputs = event.currentTarget
    .closest(".breakrow")
    ?.querySelectorAll("input");
  if (!inputs?.length) return;
  for (const input of Array.from(inputs)) setTimeValue(input, "");
  inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
}
export default function BreakFields({
  rows,
  startLabel,
  endLabel,
  clearLabel,
}: {
  rows: BreakRow[];
  startLabel: string;
  endLabel: string;
  clearLabel: string;
}) {
  return rows.map((row, index) => (
    <div key={index} className="breakrow">
      <TimeInput
        enterUsesPlaceholder
        key={"start-" + row.start}
        aria-label={startLabel}
        defaultValue={row.start}
        className="breakstart"
      />
      <TimeInput
        enterUsesPlaceholder
        allow24HourEnd
        key={"end-" + row.end}
        aria-label={endLabel}
        defaultValue={row.end}
        className="breakend"
      />
      <Button
        aria-label={clearLabel}
        data-hint-text={clearLabel}
        onClick={clear}
        className="hw-button ui-button icon-only"
        icon={<TrashIcon aria-hidden="true" />}
      />
    </div>
  ));
}
