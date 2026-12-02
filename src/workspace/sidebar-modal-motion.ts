export type SidebarModalOrigin = { x: number; y: number };

export const sidebarModalMotion = {
  transitionName: "sidebar-modal-zoom",
  maskTransitionName: "sidebar-modal-mask",
};

// Ant Design uses page coordinates and treats (0, 0) as the panel center.
// Supplying a fallback avoids using Ant Design's last global click position.
const sidebarModalCenter: SidebarModalOrigin = { x: 0, y: 0 };

export function resolveSidebarModalOrigin(origin?: SidebarModalOrigin) {
  return origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)
    ? origin
    : sidebarModalCenter;
}
