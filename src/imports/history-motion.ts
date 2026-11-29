import type { History } from "./records";

/** Give each visit's visible skeleton a full 300 ms, including fast reads. */
export function afterHistorySkeleton(
  element: HTMLElement,
  onReady: () => void,
) {
  const document = element.ownerDocument;
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    if (
      document.hidden ||
      !element.getClientRects().length ||
      getComputedStyle(element).visibility === "hidden"
    ) {
      clearTimeout(timer);
      timer = undefined;
    } else if (active && timer === undefined) {
      timer = setTimeout(() => {
        active = false;
        onReady();
      }, 300);
    }
  };
  document.addEventListener("visibilitychange", update);
  update();
  return () => {
    active = false;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", update);
  };
}

/** Reveal cards top-to-bottom, then their matching skeleton/content lines. */
export function revealHistoryGroup(
  elements: HTMLElement[],
  skeletons: HTMLElement[] = [],
  onFinish?: () => void,
  onStart?: () => void,
) {
  const document = elements[0]?.ownerDocument;
  if (!document || document.hidden) return null;
  const cards = elements.filter(
    (element) => element.id !== "importHistoryDates",
  );
  const port = cards[0]?.closest?.(".sidebar-history-scroll");
  let first = 0,
    last = cards.length;
  if (port) {
    const bounds = port.getBoundingClientRect();
    const top = Math.max(0, bounds.top + port.clientTop);
    const bottom = Math.min(
      document.defaultView?.innerHeight ?? Infinity,
      bounds.top + port.clientTop + port.clientHeight,
    );
    const boxes = new Map<number, DOMRect>();
    const lower = (predicate: (box: DOMRect) => boolean) => {
      let lo = 0,
        hi = cards.length;
      while (lo < hi) {
        const middle = (lo + hi) >>> 1;
        if (!boxes.has(middle))
          boxes.set(middle, cards[middle].getBoundingClientRect());
        if (predicate(boxes.get(middle)!)) hi = middle;
        else lo = middle + 1;
      }
      return lo;
    };
    first = lower((box) => box.bottom > top);
    last = lower((box) => box.top >= bottom);
  }
  const visible = new Set(cards.slice(first, last));
  const pairs = elements
    .filter(
      (element) => element.id === "importHistoryDates" || visible.has(element),
    )
    .map((element) => ({ element, card: cards.indexOf(element) }));
  const visibleSkeletons = skeletons.filter(
    (_, index) => index >= first && index < last,
  );
  if (
    [...pairs.map((pair) => pair.element), ...visibleSkeletons].some(
      (element) =>
        !element.getClientRects().length ||
        getComputedStyle(element).visibility === "hidden",
    )
  )
    return null;

  const lines = (element: HTMLElement) => {
    const rows = Array.from(
      element.querySelectorAll?.<HTMLElement>("[data-history-reveal-row]") ||
        [],
    );
    return rows.length ? rows : [element];
  };
  const tracks: {
    element: HTMLElement;
    from: number;
    to: number;
    delay: number;
  }[] = [];
  const parents = new Set<HTMLElement>();
  const start = (index: number) =>
    80 + Math.min(270, Math.max(0, index - first) * 90);
  for (const { element, card } of pairs) {
    const rows = lines(element);
    if (rows[0] !== element) parents.add(element);
    rows.forEach((row, index) =>
      tracks.push({
        element: row,
        from: 0,
        to: 1,
        delay: start(card < 0 ? first : card) + Math.min(120, index * 60),
      }),
    );
  }
  skeletons.forEach((element, card) => {
    if (card < first || card >= last) return;
    lines(element).forEach((row, index) =>
      tracks.push({
        element: row,
        from: 1,
        to: 0,
        delay: start(card) + Math.min(120, index * 60),
      }),
    );
  });
  const effects: Animation[] = [];
  const styles = [
    ...new Set([
      ...pairs.map((pair) => pair.element),
      ...visibleSkeletons,
      ...tracks.map((track) => track.element),
    ]),
  ].map((element) => ({
    element,
    opacity: element.style.opacity,
  }));
  let active = true;
  let timer: ReturnType<typeof setTimeout>;
  let startTimer: ReturnType<typeof setTimeout> | undefined;
  const restore = () => {
    for (const { element, opacity } of styles) {
      if (opacity) element.style.opacity = opacity;
      else element.style.removeProperty("opacity");
    }
  };
  const cancel = () => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    clearTimeout(startTimer);
    // Settle the resting pose before removing native fill effects.
    restore();
    visibleSkeletons.forEach((element) => {
      element.style.opacity = "0";
    });
    effects.forEach((effect) => effect.cancel());
    onFinish?.();
  };
  try {
    // All delayed targets own a concealed first frame before their face becomes
    // visible. Only opacity moves; card frames and text geometry stay intact.
    for (const track of tracks)
      track.element.style.opacity = String(track.from);
    tracks.forEach(({ element, from, to, delay }) => {
      const effect = element.animate([{ opacity: from }, { opacity: to }], {
        duration: 300,
        delay,
        easing: "ease-out",
        fill: "both",
      });
      effects.push(effect);
    });
    restore();
    parents.forEach((element) => {
      element.style.opacity = "1";
    });
    // Offscreen cards settle immediately instead of creating an unbounded wave
    // of native animations for a long archive.
    skeletons.forEach((element, index) => {
      if (index < first || index >= last) element.style.opacity = "0";
    });
    void Promise.allSettled(effects.map((effect) => effect.finished)).then(
      cancel,
    );
    const end = tracks.reduce(
      (latest, track) => Math.max(latest, track.delay + 300),
      0,
    );
    if (onStart) {
      const firstDelay = tracks.reduce(
        (earliest, track) => Math.min(earliest, track.delay),
        end,
      );
      startTimer = setTimeout(onStart, firstDelay);
    }
    timer = setTimeout(cancel, end + 100);
  } catch {
    cancel();
  }
  return cancel;
}

export interface HistoryEntry {
  log: History;
  leaving: boolean;
}

/** Keep removed cards in their old slots until their height has collapsed. */
export function reconcileHistoryEntries(
  previous: HistoryEntry[],
  history: History[],
): HistoryEntry[] {
  const incoming = new Set(history.map((log) => log.id));
  const entries = history.map((log) => ({ log, leaving: false }));
  previous.forEach((entry, index) => {
    if (!incoming.has(entry.log.id))
      entries.splice(index, 0, { log: entry.log, leaving: true });
  });
  return entries;
}

/** Transition events may be skipped when the list is hidden or interrupted. */
export function afterHistoryExit(element: HTMLElement, onExit: () => void) {
  const document = element.ownerDocument;
  if (document.hidden || !element.getClientRects().length) {
    onExit();
    return () => {};
  }
  let active = true;
  let timer: ReturnType<typeof setTimeout>;
  const cancel = () => {
    active = false;
    clearTimeout(timer);
    element.removeEventListener("transitionend", onTransitionEnd);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
  const finish = () => {
    if (!active) return;
    cancel();
    onExit();
  };
  const onTransitionEnd = (event: TransitionEvent) => {
    if (event.target === element && event.propertyName === "grid-template-rows")
      finish();
  };
  const onVisibilityChange = () => {
    if (document.hidden) finish();
  };
  element.addEventListener("transitionend", onTransitionEnd);
  document.addEventListener("visibilitychange", onVisibilityChange);
  timer = setTimeout(finish, 400);
  return cancel;
}
