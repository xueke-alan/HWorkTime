/** DOM entry for imperative renderers. The caller owns events and lifetime. */
export { playInsetWave } from "./inset-wave";
import { mountBtn, type MountedBtn } from "./components/mount-btn";
import type { BtnProps, BtnElement } from "./components/Btn";
import {
  createElement as reactElement,
  type ReactNode,
  type CSSProperties,
} from "react";
const buttonMounts = new WeakMap<
  HTMLElement,
  {
    control: MountedBtn<BtnProps, BtnElement>;
    host: HTMLElement;
    unlisten?: () => void;
  }
>();
const actionRoots = new WeakMap<HTMLElement, Set<HTMLElement>>();
/** Scoped action buttons for classic renderers; date/content surfaces stay native. */
export function createButton(
  parent: HTMLElement,
  props: BtnProps,
  signal?: AbortSignal,
): HTMLButtonElement {
  const host = document.createElement("span");
  host.className = "hw-btn-mount";
  parent.append(host);
  const control = mountBtn(host, props);
  const button = control.getElement() as HTMLButtonElement;
  const entry: NonNullable<ReturnType<typeof buttonMounts.get>> = {
    control,
    host,
  };
  buttonMounts.set(button, entry);
  if (signal?.aborted) destroyButton(button);
  else if (signal) {
    const abort = () => destroyButton(button);
    signal.addEventListener("abort", abort, { once: true });
    entry.unlisten = () => signal.removeEventListener("abort", abort);
  }
  return button;
}
export function updateButton(button: HTMLElement, props: Partial<BtnProps>) {
  buttonMounts.get(button)?.control.update(props);
}
export function destroyButton(button: HTMLElement) {
  const mounted = buttonMounts.get(button);
  if (!mounted) return;
  buttonMounts.delete(button);
  mounted.unlisten?.();
  mounted.control.destroy();
  mounted.host.remove();
}
function elementStyle(element: HTMLElement | SVGElement): CSSProperties {
  return Object.fromEntries(
    Array.from(element.style, (key) => [
      key.startsWith("--")
        ? key
        : key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      element.style.getPropertyValue(key),
    ]),
  );
}
const attributeNames: Record<string, string> = {
  class: "className",
  tabindex: "tabIndex",
  autofocus: "autoFocus",
  viewbox: "viewBox",
  "stroke-width": "strokeWidth",
  "stroke-linecap": "strokeLinecap",
  "stroke-linejoin": "strokeLinejoin",
  "fill-rule": "fillRule",
  "clip-rule": "clipRule",
  for: "htmlFor",
};
function elementProps(element: Element): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const attr of Array.from(element.attributes)) {
    if (/^on/i.test(attr.name)) continue;
    const name = attributeNames[attr.name] ?? attr.name;
    props[name] = ["hidden", "disabled", "inert", "autoFocus"].includes(name)
      ? true
      : name === "style"
        ? elementStyle(element as HTMLElement)
        : attr.value;
  }
  return props;
}
function buttonContent(node: Node, key: number): ReactNode {
  if (node.nodeType === 3) return node.textContent;
  if (node.nodeType !== 1) return null;
  const element = node as Element;
  return reactElement(
    element.localName,
    { ...elementProps(element), key },
    ...Array.from(element.childNodes, buttonContent),
  );
}
/** Upgrade only explicitly selected command surfaces before their event bindings.
 * Repeated calls reuse existing mounts and dispose controls removed by a renderer.
 * This intentionally does not scan or replace date cells or content cards. */
export function upgradeButtons(
  root: HTMLElement,
  selector: string,
  defaults: Partial<BtnProps> = {},
  signal?: AbortSignal,
) {
  let owned = actionRoots.get(root);
  if (!owned) actionRoots.set(root, (owned = new Set()));
  for (const button of owned) {
    if (!root.contains(button)) {
      destroyButton(button);
      owned.delete(button);
    }
  }
  for (const old of Array.from(
    root.querySelectorAll<HTMLButtonElement>(selector),
  )) {
    if (buttonMounts.has(old) || old.classList.contains("hw-btn")) continue;
    const attrs = elementProps(old);
    delete attrs.type;
    const props = {
      layout: "content",
      autoInsertSpace: false,
      ...attrs,
      htmlType: old.type,
      children: Array.from(old.childNodes, buttonContent),
      ...defaults,
    } as BtnProps;
    const button = createButton(old.parentElement!, props, signal);
    const host = buttonMounts.get(button)!.host;
    old.replaceWith(host);
    owned.add(button);
  }
}
export function destroyButtons(root: HTMLElement) {
  for (const button of actionRoots.get(root) ?? []) destroyButton(button);
  actionRoots.delete(root);
}

const controls: ReadonlySet<string> = new Set([
  "button",
  "input",
  "select",
  "textarea",
  "dialog",
  "progress",
  "meter",
  "summary",
  "fieldset",
  "nav",
]);
export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
): HTMLElementTagNameMap[K];
export function createElement(tag: string): HTMLElement;
export function createElement(tag: string) {
  const element = document.createElement(tag);
  if (tag === "details") element.dataset.ui = "disclosure";
  else if (controls.has(tag)) element.dataset.ui = tag;
  return element;
}
export function createMetricCard(label: string, hasFooter = false) {
  const card = document.createElement("article");
  card.dataset.ui = "card";
  card.className = "card";
  const heading = document.createElement("div"),
    value = document.createElement("div");
  heading.className = "card-label";
  heading.textContent = label;
  value.className = "metric";
  card.append(heading, value);
  if (hasFooter) {
    const footer = document.createElement("div");
    footer.className = "card-foot";
    card.append(footer);
  }
  return card;
}

export function updateSlider(input: HTMLInputElement) {
  const minimum = Number(input.min || 0),
    maximum = Number(input.max || 100);
  const progress =
    maximum > minimum
      ? ((input.valueAsNumber - minimum) / (maximum - minimum)) * 100
      : 0;
  const percent = Math.max(0, Math.min(100, progress));
  input.style.setProperty("--range-fill", percent + "%");
  return percent;
}

export function setGroup(element: Element, { inline = false } = {}) {
  element.setAttribute("role", "group");
  if (inline) element.setAttribute("data-ui", "group");
}
export function createBadge(
  options: {
    text?: string;
    className?: string;
    title?: string;
    hiddenLabel?: boolean;
    textClass?: string;
  } = {},
) {
  const badge = document.createElement("span");
  badge.dataset.ui = "badge";
  if (options.className) badge.className = options.className;
  if (options.title) badge.dataset.hintText = options.title;
  if (options.hiddenLabel) badge.setAttribute("aria-hidden", "true");
  if (options.textClass) {
    const label = document.createElement("span");
    label.className = options.textClass;
    label.textContent = options.text ?? "";
    badge.append(label);
  } else if (options.text != null) badge.textContent = options.text;
  return badge;
}
