import { useCallback, useRef } from "react";

export type SidebarModalOrigin = { x: number; y: number };

export function useSidebarModalPanel(
  open: boolean,
  origin?: SidebarModalOrigin,
) {
  const panel = useRef<HTMLDivElement>(null);
  const attachPanel = useCallback(
    (element: HTMLDivElement | null) => {
      panel.current = element;
      if (
        !open ||
        !element?.animate ||
        element.ownerDocument.defaultView?.matchMedia?.(
          "(prefers-reduced-motion: reduce)",
        ).matches
      )
        return;

      // The ref runs before paint, while the panel still has its final layout.
      let transformOrigin = "center";
      if (origin) {
        const { left, top } = element.getBoundingClientRect();
        transformOrigin = `${origin.x - left}px ${origin.y - top}px`;
      }
      const animation = element.animate(
        [
          { transform: "scale(0.2)", transformOrigin },
          { transform: "none", transformOrigin },
        ],
        {
          duration: 180,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
          fill: "backwards",
        },
      );
      return () => {
        animation.cancel();
        panel.current = null;
      };
    },
    [open, origin],
  );
  return { panel, attachPanel };
}
