/** Display layers sit beside native inputs. Leave their text nodes, attributes
 * and ARIA state in place while a draft or validation result is unchanged. */
export function partText(part: HTMLElement, next: string) {
  if (part.textContent !== next) part.textContent = next;
}

export function fieldFlag(element: HTMLElement, name: string, value: boolean) {
  const next = String(value);
  if (element.dataset[name] !== next) element.dataset[name] = next;
}

export function fieldAttribute(
  input: HTMLInputElement,
  name: string,
  value: number | boolean | null | undefined,
) {
  const next = value == null ? null : String(value);
  if (input.getAttribute(name) === next) return;
  if (next === null) input.removeAttribute(name);
  else input.setAttribute(name, next);
}

export function fieldState(
  root: HTMLElement,
  input: HTMLInputElement,
  error: boolean,
) {
  fieldFlag(root, "disabled", input.disabled);
  fieldFlag(root, "readonly", input.readOnly);
  fieldFlag(root, "error", error);
  fieldAttribute(input, "aria-invalid", error);
}

export function validationChanges<T>() {
  let previous: string | undefined;
  return (result: T, notify?: (value: T) => void) => {
    if (!notify) {
      previous = undefined;
      return;
    }
    const key = JSON.stringify(result);
    if (key === previous) return;
    previous = key;
    notify(result);
  };
}
