import Switch from "antd/es/switch";
import { useLayoutEffect, useRef, useState } from "react";
import { bindSwitch, setCheckedValue } from "./switch-binding";

/** A hidden checkbox keeps the scheduling controller's existing checked API. */
export function SwitchField({
  id,
  labelId,
  defaultChecked = false,
  checked: controlledChecked,
  onChange,
  disabled,
}: {
  id: string;
  labelId: string;
  defaultChecked?: boolean;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [checked, setChecked] = useState(defaultChecked);
  useLayoutEffect(() => bindSwitch(ref.current!, setChecked), []);
  useLayoutEffect(() => {
    if (controlledChecked !== undefined)
      setCheckedValue(ref.current!, controlledChecked);
  }, [controlledChecked]);
  return (
    <>
      <input
        ref={ref}
        id={id}
        type="checkbox"
        hidden
        defaultChecked={defaultChecked}
      />
      <Switch
        id={id + "Switch"}
        aria-labelledby={labelId}
        checked={controlledChecked ?? checked}
        disabled={disabled}
        onChange={(value) => {
          setCheckedValue(ref.current!, value);
          onChange?.(value);
          ref.current!.dispatchEvent(new Event("change", { bubbles: true }));
        }}
      />
    </>
  );
}
