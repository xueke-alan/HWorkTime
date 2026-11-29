"use strict";
/** Native scrolling with painted thumbs owned by the sidebar's real pages. */
WorkTimeApp.ui.createSidebarScrollbars = function ({ root, document, window }) {
  const selector =
    ".sidebar-history-scroll, #sourceBody > .import-parsed-list, .import-detail-raw-text";
  const entries = new Map();
  let frame = 0,
    holds = 0,
    dirty = false,
    disposed = false;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const write = (element, name, value) => {
    if (element.style.getPropertyValue(name) !== value)
      element.style.setProperty(name, value);
  };
  const resize = new window.ResizeObserver(schedule);
  function schedule() {
    if (disposed) return;
    dirty = true;
    if (!holds && !frame) frame = window.requestAnimationFrame(refresh);
  }
  function attach(port) {
    const page = port.closest("[data-left-page]");
    if (!page) return;
    // The raw field is already a motion row; its thumb inherits that motion.
    const host = port.matches("textarea") ? port.parentElement : page;
    const track = document.createElement("div");
    const thumb = document.createElement("div");
    track.setAttribute("data-left-scrollbar", "");
    track.setAttribute("aria-hidden", "true");
    track.hidden = true;
    thumb.className = "left-scrollbar-thumb";
    track.append(thumb);
    host.append(track);
    const entry = {
      port,
      page,
      host,
      track,
      thumb,
      observed: new Set(),
      previousCustom: port.getAttribute("data-left-custom-scroll"),
      addedTab: !port.matches("textarea") && !port.hasAttribute("tabindex"),
      height: 0,
      thumbHeight: 0,
      max: 0,
      drag: null,
    };
    port.setAttribute("data-left-custom-scroll", "");
    if (entry.addedTab) port.setAttribute("tabindex", "0");
    const setScroll = (top) => {
      port.scrollTop = clamp(top, 0, entry.max);
      paintThumb(entry);
    };
    const down = (event) => {
      if (
        event.button !== 0 ||
        track.hidden ||
        !entry.max ||
        entry.height <= entry.thumbHeight
      )
        return;
      event.preventDefault();
      port.focus({ preventScroll: true });
      const travel = entry.height - entry.thumbHeight;
      if (event.target !== thumb) {
        const y = event.clientY - track.getBoundingClientRect().top;
        setScroll(((y - entry.thumbHeight / 2) / travel) * entry.max);
      }
      entry.drag = {
        id: event.pointerId,
        y: event.clientY,
        top: port.scrollTop,
      };
      track.setPointerCapture(event.pointerId);
      track.setAttribute("data-dragging", "");
    };
    const move = (event) => {
      if (entry.drag?.id !== event.pointerId) return;
      event.preventDefault();
      setScroll(
        entry.drag.top +
          ((event.clientY - entry.drag.y) /
            (entry.height - entry.thumbHeight)) *
            entry.max,
      );
    };
    const end = (event) => {
      if (event?.pointerId !== undefined && entry.drag?.id !== event.pointerId)
        return;
      const id = entry.drag?.id;
      entry.drag = null;
      track.removeAttribute("data-dragging");
      if (id !== undefined && track.hasPointerCapture(id))
        track.releasePointerCapture(id);
    };
    const wheel = (event) => {
      if (track.hidden || !entry.max || event.ctrlKey) return;
      const scale =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? port.clientHeight
            : 1;
      event.preventDefault();
      setScroll(port.scrollTop + event.deltaY * scale);
    };
    const scroll = () => paintThumb(entry);
    port.addEventListener("scroll", scroll, { passive: true });
    port.addEventListener("input", schedule);
    track.addEventListener("pointerdown", down);
    track.addEventListener("pointermove", move);
    track.addEventListener("pointerup", end);
    track.addEventListener("pointercancel", end);
    track.addEventListener("lostpointercapture", end);
    track.addEventListener("wheel", wheel, { passive: false });
    entry.stopDrag = end;
    entry.dispose = () => {
      end();
      for (const element of entry.observed) resize.unobserve(element);
      port.removeEventListener("scroll", scroll);
      port.removeEventListener("input", schedule);
      track.removeEventListener("pointerdown", down);
      track.removeEventListener("pointermove", move);
      track.removeEventListener("pointerup", end);
      track.removeEventListener("pointercancel", end);
      track.removeEventListener("lostpointercapture", end);
      track.removeEventListener("wheel", wheel);
      if (entry.previousCustom === null)
        port.removeAttribute("data-left-custom-scroll");
      else port.setAttribute("data-left-custom-scroll", entry.previousCustom);
      if (entry.addedTab) port.removeAttribute("tabindex");
      track.remove();
    };
    entries.set(port, entry);
  }
  function paintThumb(entry, top = entry.port.scrollTop) {
    const travel = Math.max(0, entry.height - entry.thumbHeight);
    const y = entry.max ? (clamp(top, 0, entry.max) / entry.max) * travel : 0;
    write(entry.thumb, "transform", `translate3d(0, ${y}px, 0)`);
  }
  function refresh() {
    if (disposed || holds) return;
    window.cancelAnimationFrame(frame);
    frame = 0;
    const ports = new Set(root.querySelectorAll(selector));
    for (const [port, entry] of entries)
      if (!ports.has(port)) {
        entry.dispose();
        entries.delete(port);
      }
    for (const port of ports) if (!entries.has(port)) attach(port);
    const hosts = new Map();
    // Read all geometry before changing any track's layout.
    const layouts = [...entries.values()].map((entry) => {
      const { port, host } = entry;
      const targets = new Set(
        [port, port.firstElementChild, port.lastElementChild].filter(Boolean),
      );
      for (const element of entry.observed)
        if (!targets.has(element)) resize.unobserve(element);
      for (const element of targets)
        if (!entry.observed.has(element)) resize.observe(element);
      entry.observed = targets;
      if (!hosts.has(host)) hosts.set(host, host.getBoundingClientRect());
      const box = port.getBoundingClientRect();
      const origin = hosts.get(host);
      const height = Math.max(0, port.clientHeight - 6);
      const max = Math.max(0, port.scrollHeight - port.clientHeight);
      return {
        entry,
        top: box.top - origin.top - host.clientTop + port.clientTop + 3,
        left:
          box.left -
          origin.left -
          host.clientLeft +
          port.clientLeft +
          port.clientWidth -
          12,
        height,
        max,
        thumbHeight: Math.min(
          height,
          Math.max(
            20,
            (port.clientHeight / Math.max(1, port.scrollHeight)) * height,
          ),
        ),
        visible: !!port.getClientRects().length && height > 0 && max > 1,
        scrollTop: port.scrollTop,
      };
    });
    for (const layout of layouts) {
      const { entry, height, max, thumbHeight, visible } = layout;
      Object.assign(entry, { height, max, thumbHeight });
      entry.track.hidden = !visible;
      write(entry.track, "top", layout.top + "px");
      write(entry.track, "left", layout.left + "px");
      write(entry.track, "height", height + "px");
      write(entry.thumb, "height", thumbHeight + "px");
      if (!visible) entry.stopDrag();
      paintThumb(entry, layout.scrollTop);
    }
    dirty = false;
  }
  const mutations = new window.MutationObserver((records) => {
    // Summary number animations also change text in this sidebar. They must not
    // trigger list measurements on every frame.
    if (
      records.some((record) => {
        const target =
          record.target.nodeType === 3
            ? record.target.parentElement
            : record.target;
        if (target?.closest?.("[data-left-custom-scroll]")) return true;
        return [
          ...(record.addedNodes || []),
          ...(record.removedNodes || []),
        ].some(
          (node) =>
            node.hasAttribute?.("data-left-custom-scroll") ||
            node.matches?.(selector) ||
            node.querySelector?.(selector),
        );
      })
    )
      schedule();
  });
  mutations.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  window.addEventListener("resize", schedule);
  document.fonts?.addEventListener("loadingdone", schedule);
  refresh();
  return {
    hold() {
      // One read/write batch for both pages; observers wait while rows move.
      if (!holds) refresh();
      holds++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (!--holds && dirty) schedule();
      };
    },
    stopDrag() {
      for (const entry of entries.values()) entry.stopDrag();
    },
    collect(page) {
      refresh();
      const tracks = [];
      for (const entry of entries.values()) {
        entry.stopDrag();
        if (
          !entry.track.hidden &&
          page.contains(entry.port) &&
          !entry.track.closest("[data-left-motion-row]")
        )
          tracks.push({ element: entry.track, port: entry.port });
      }
      return tracks;
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(frame);
      frame = 0;
      mutations.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", schedule);
      document.fonts?.removeEventListener("loadingdone", schedule);
      for (const entry of entries.values()) entry.dispose();
      entries.clear();
    },
  };
};
