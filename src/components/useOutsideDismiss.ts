import { useLayoutEffect, type RefObject } from "react";

/** Local dialogs also dismiss when clicking outside their sidebar's mask. */
export function useOutsideDismiss(
  panel: RefObject<HTMLElement | null>,
  open: boolean,
  busy: boolean,
  dismiss: (() => void) | undefined,
) {
  useLayoutEffect(() => {
    if (!open || busy) return;
    const outside = (event: PointerEvent) => {
      const dialog = panel.current;
      const target = event.target as Element | null;
      if (!dialog || dialog.contains(target)) return;
      // Select menus can be rendered outside the dialog to avoid clipping.
      const listbox = target
        ?.closest?.(".hw-combobox-popup")
        ?.querySelector('[role="listbox"]');
      if (
        listbox?.id &&
        Array.from(
          dialog.querySelectorAll('[role="combobox"][aria-expanded="true"]'),
        ).some(
          (control) => control.getAttribute("aria-controls") === listbox.id,
        )
      )
        return;
      dismiss?.();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [panel, open, busy, dismiss]);
}
