/** Keep the painted scrollbar in the gutter; the list owns native wheel/keyboard scrolling. */
export function mountNotificationScrollbar(
  list: HTMLElement,
  track: HTMLElement,
  thumb: HTMLElement,
) {
  let frame = 0,
    disposed = false,
    drag: { id: number; grab: number } | null = null;
  const observed = new Set<Element>();
  const clamp = (value: number, max: number) =>
    Math.max(0, Math.min(max, value));
  function geometry() {
    const height = track.clientHeight;
    const max = Math.max(0, list.scrollHeight - list.clientHeight);
    const size = Math.min(
      height * 0.75,
      Math.max(
        24,
        (height * list.clientHeight) / Math.max(1, list.scrollHeight),
      ),
    );
    return { height, max, size, travel: Math.max(0, height - size) };
  }
  function end(event?: PointerEvent) {
    if (event && event.pointerId !== drag?.id) return;
    const id = drag?.id;
    drag = null;
    track.removeAttribute("data-dragging");
    if (id !== undefined && track.hasPointerCapture(id))
      track.releasePointerCapture(id);
  }
  function sync() {
    frame = 0;
    if (disposed) return;
    // Reveal before reading its size: display:none has no track geometry.
    const overflow =
      list.clientHeight > 0 &&
      list.scrollHeight - list.clientHeight > 1 &&
      list.getClientRects().length > 0;
    track.hidden = !overflow;
    if (!overflow) {
      end();
      return;
    }
    const { max, size, travel } = geometry();
    thumb.style.height = size + "px";
    thumb.style.transform =
      "translateY(" +
      (max ? (clamp(list.scrollTop, max) / max) * travel : 0) +
      "px)";
  }
  function refresh() {
    if (!disposed && !frame) frame = window.requestAnimationFrame(sync);
  }
  function setScroll(top: number) {
    list.scrollTo({ top: clamp(top, geometry().max), behavior: "instant" });
    refresh();
  }
  function pointerPosition(event: PointerEvent, height: number) {
    const bounds = track.getBoundingClientRect();
    // Pointer coordinates include transforms; scroll geometry uses layout pixels.
    return (
      (event.clientY - bounds.top) *
      (bounds.height > 0 ? height / bounds.height : 1)
    );
  }
  function down(event: PointerEvent) {
    if (event.button !== 0 || track.hidden) return;
    const { height, max, travel, size } = geometry();
    if (!max || !travel) return;
    event.preventDefault();
    list.focus({ preventScroll: true });
    const pointer = pointerPosition(event, height);
    const top = (clamp(list.scrollTop, max) / max) * travel;
    const grab =
      event.target === thumb ? clamp((pointer - top) / size, 1) : 0.5;
    // Stop any automatic smooth follow before direct manipulation starts.
    setScroll(
      event.target === thumb
        ? list.scrollTop
        : ((pointer - size / 2) / travel) * max,
    );
    drag = { id: event.pointerId, grab };
    track.setPointerCapture(event.pointerId);
    track.setAttribute("data-dragging", "");
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== drag?.id) return;
    event.preventDefault();
    const { height, max, size, travel } = geometry();
    if (travel) {
      const top = pointerPosition(event, height) - drag.grab * size;
      setScroll((clamp(top, travel) / travel) * max);
    }
  }
  function wheel(event: WheelEvent) {
    if (track.hidden || event.ctrlKey) return;
    event.preventDefault();
    const scale =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? list.clientHeight
          : 1;
    setScroll(list.scrollTop + event.deltaY * scale);
  }
  const resize = new ResizeObserver(refresh);
  function observeRows() {
    const targets = new Set<Element>([
      list,
      track,
      ...Array.from(list.children),
    ]);
    for (const node of observed)
      if (!targets.has(node)) {
        resize.unobserve(node);
        observed.delete(node);
      }
    for (const node of targets)
      if (!observed.has(node)) {
        resize.observe(node);
        observed.add(node);
      }
    refresh();
  }
  const mutations = new MutationObserver(observeRows);
  mutations.observe(list, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "hidden"],
  });
  list.addEventListener("scroll", refresh, { passive: true });
  track.addEventListener("pointerdown", down);
  track.addEventListener("pointermove", move);
  track.addEventListener("pointerup", end);
  track.addEventListener("pointercancel", end);
  track.addEventListener("lostpointercapture", end);
  track.addEventListener("wheel", wheel, { passive: false });
  window.addEventListener("resize", refresh);
  document.fonts?.addEventListener("loadingdone", refresh);
  observeRows();
  return {
    refresh,
    dispose() {
      disposed = true;
      end();
      window.cancelAnimationFrame(frame);
      frame = 0;
      resize.disconnect();
      mutations.disconnect();
      list.removeEventListener("scroll", refresh);
      track.removeEventListener("pointerdown", down);
      track.removeEventListener("pointermove", move);
      track.removeEventListener("pointerup", end);
      track.removeEventListener("pointercancel", end);
      track.removeEventListener("lostpointercapture", end);
      track.removeEventListener("wheel", wheel);
      window.removeEventListener("resize", refresh);
      document.fonts?.removeEventListener("loadingdone", refresh);
      track.hidden = true;
    },
  };
}
