// Language changes restore every checkbox even if no Switch has mounted.
const bindings = new WeakMap<HTMLInputElement, (value: boolean) => void>();
export function bindSwitch(
  input: HTMLInputElement,
  change: (value: boolean) => void,
) {
  bindings.set(input, change);
  return () => {
    bindings.delete(input);
  };
}
export function setCheckedValue(input: HTMLInputElement, checked: boolean) {
  if (input.checked !== checked) input.checked = checked;
  bindings.get(input)?.(checked);
}
