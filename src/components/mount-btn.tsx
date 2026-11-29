import { mountView } from "../mount-view";
import type { ReactNode } from "react";
import Btn, {
  type BtnElement,
  type BtnProps,
  type BtnGroupProps,
  type BtnSplitProps,
} from "./Btn";

export interface MountBtnOptions {
  scope?: "sidebar";
}
export type MountBtnGroupProps =
  BtnGroupProps | (Omit<BtnGroupProps, "children"> & { items: BtnProps[] });
export interface MountedBtn<P, E extends HTMLElement> {
  update(props: Partial<P>): void;
  getElement(): E | null;
  destroy(): void;
}
function mount<P, E extends HTMLElement>(
  host: HTMLElement,
  initial: P,
  options: MountBtnOptions,
  render: (props: P) => ReactNode,
  find: () => E | null,
): MountedBtn<P, E> {
  const view = mountView(host, options.scope);
  let props = initial;
  let destroyed = false;
  view.render(render(props));
  return {
    update(next) {
      if (destroyed) return;
      props = { ...props, ...next };
      view.render(render(props));
    },
    getElement: () => (destroyed ? null : find()),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      view.dispose();
    },
  };
}
export function mountBtn(
  host: HTMLElement,
  props: BtnProps,
  options: MountBtnOptions = {},
) {
  return mount<BtnProps, BtnElement>(
    host,
    props,
    options,
    (next) => <Btn {...next} />,
    () => host.querySelector<BtnElement>(".hw-btn"),
  );
}
export function mountBtnGroup(
  host: HTMLElement,
  props: MountBtnGroupProps,
  options: MountBtnOptions = {},
) {
  return mount<MountBtnGroupProps, HTMLDivElement>(
    host,
    props,
    options,
    (next) => {
      if (!("items" in next)) return <Btn.Group {...next} />;
      const { items, ...group } = next;
      return (
        <Btn.Group {...group}>
          {items.map((item, index) => (
            <Btn key={item.id ?? index} {...item} />
          ))}
        </Btn.Group>
      );
    },
    () => host.querySelector<HTMLDivElement>(".hw-btn-group"),
  );
}
export function mountBtnSplit(
  host: HTMLElement,
  props: BtnSplitProps,
  options: MountBtnOptions = {},
) {
  return mount<BtnSplitProps, HTMLDivElement>(
    host,
    props,
    options,
    (next) => <Btn.Split {...next} />,
    () => host.querySelector<HTMLDivElement>(".hw-btn-split"),
  );
}
