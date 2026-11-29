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
      if (panel.current && !panel.current.contains(event.target as Node))
        dismiss?.();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [panel, open, busy, dismiss]);
}
