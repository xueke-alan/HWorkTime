"use strict";

WorkTimeApp.ui.agendaViewRules = {
  drawerTravelMode(next, { fullHeight, revealGrip, hasSidebarView }) {
    return next === "sidebar" || fullHeight || (revealGrip && hasSidebarView)
      ? "sidebar"
      : "mini";
  },

  drawerMotion(next, { from, to, surfaceTop }) {
    const start = from ?? surfaceTop;
    const pose = (position) => {
      const offset = Math.max(0, position - surfaceTop) + "px";
      return {
        transform: `translateY(${offset})`,
        clipPath: `inset(var(--agenda-drawer-clip-top) 0px ${offset} 0px)`,
      };
    };
    return {
      keyframes: [pose(start), pose(to)],
      duration: next === "sidebar" ? 460 : next === "closed" ? 240 : 320,
      easing:
        to < start
          ? "cubic-bezier(0.22, 1, 0.36, 1)"
          : "cubic-bezier(0.4, 0, 0.2, 1)",
    };
  },

  canUseMonthTransition(
    view,
    {
      active,
      monthModePending,
      weekView,
      yearMode,
      analysisMode,
      batchMode,
      schedulePreview,
      selected,
      month,
    },
  ) {
    return (
      (view === "agenda" ||
        (view === "calendar" && (active || monthModePending))) &&
      !weekView &&
      !yearMode &&
      !analysisMode &&
      !batchMode &&
      !schedulePreview &&
      selected.slice(0, 7) === month
    );
  },
};
