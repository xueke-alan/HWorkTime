type Effect = { finished: Promise<void>; cancel(): void };
type Departure = { key: string; pane: HTMLElement; effects: Effect[] };
const groupSelector = ".game-level-picker-section, .game-level-picker-notice";
const headingSelector = ".game-level-picker-pane-heading";
/** Read every interrupted layer before cancelling effects or committing React. */
export function createPickerMotion(host: HTMLElement) {
  let entrance: { effects: Effect[] } | null = null;
  const departures: Departure[] = [];
  const groups = (pane: HTMLElement) =>
    Array.from(pane.querySelectorAll<HTMLElement>(groupSelector));
  const groupKey = (element: HTMLElement, index: number) =>
    element.getAttribute("data-level-section") ?? "extra:" + index;
  function cancelEntrance() {
    const current = entrance;
    entrance = null;
    current?.effects.forEach((effect) => effect.cancel());
  }
  function removeDeparture(layer: Departure) {
    const index = departures.indexOf(layer);
    if (index < 0) return;
    departures.splice(index, 1);
    // Detach before releasing native fills, so hidden old content cannot reappear.
    layer.pane.remove();
    layer.effects.forEach((effect) => effect.cancel());
  }
  function stop() {
    cancelEntrance();
    [...departures].forEach(removeDeparture);
  }
  function change(
    from: string,
    key: string,
    direction: number,
    commit: () => void,
  ) {
    const entries = host.querySelector<HTMLElement>(
      ".game-level-picker-entries",
    );
    const compat = WorkTimeApp.ui.animationCompat;
    if (!entries || host.hidden || document.hidden || !compat?.animateHeld) {
      stop();
      commit();
      return;
    }
    const shared = WorkTimeApp.ui.sidebarRowMotion;
    const timing = shared.timing;
    const pose = (element: HTMLElement) =>
      shared.paintedPose(getComputedStyle(element));
    const returningLayer = [...departures]
      .reverse()
      .find((layer) => layer.key === key);
    const reversing = !!returningLayer;
    const returning = new Map(
      reversing
        ? groups(returningLayer!.pane).map((group, i) => [
            groupKey(group, i),
            pose(group),
          ])
        : [],
    );
    const returningHeading = reversing
      ? returningLayer!.pane.querySelector<HTMLElement>(headingSelector)
      : null;
    const headingDeparture = returningHeading
      ? pose(returningHeading)
      : undefined;
    const bounds = entries.getBoundingClientRect();
    const parent = host.getBoundingClientRect();
    const clone = entries.cloneNode(true) as HTMLElement;
    // Cloning DOM alone loses in-flight WAAPI styles.
    const oldGroups = groups(entries);
    const clonedGroups = groups(clone);
    oldGroups.forEach((group, index) =>
      Object.assign(clonedGroups[index].style, pose(group)),
    );
    const oldHeading = entries.querySelector<HTMLElement>(headingSelector);
    const clonedHeading = clone.querySelector<HTMLElement>(headingSelector);
    if (oldHeading && clonedHeading)
      Object.assign(clonedHeading.style, pose(oldHeading));
    const canvases = entries.querySelectorAll("canvas");
    clone.querySelectorAll("canvas").forEach((canvas, index) => {
      try {
        canvas.getContext("2d")?.drawImage(canvases[index], 0, 0);
      } catch {
        /* Preview decoration is optional. */
      }
    });
    clone
      .querySelectorAll("[id]")
      .forEach((node) => node.removeAttribute("id"));
    clone.removeAttribute("id");
    clone.inert = true;
    clone.setAttribute("aria-hidden", "true");
    clone.classList.add("game-level-picker-outgoing");
    Object.assign(clone.style, {
      left: bounds.left - parent.left + "px",
      top: bounds.top - parent.top + "px",
      width: bounds.width + "px",
      height: bounds.height + "px",
    });
    const scrollTop = entries.scrollTop;
    cancelEntrance();
    if (returningLayer) removeDeparture(returningLayer);
    // Keep unrelated exits at their painted positions until their own fade ends.
    // Dropping A during A → B → C can otherwise leave only an invisible B frame.
    const layer: Departure = { key: from, pane: clone, effects: [] };
    departures.push(layer);
    host.append(clone);
    // Detached scroll containers can clamp scrollTop to zero.
    clone.scrollTop = scrollTop;
    commit();
    const time = document.timeline?.currentTime;
    const startTime = typeof time === "number" ? time : undefined;
    const visible = (pane: HTMLElement, element: HTMLElement) => {
      const viewport = pane.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      return rect.bottom > viewport.top && rect.top < viewport.bottom;
    };
    const play = (
      element: HTMLElement,
      entering: boolean,
      distance: number,
      delay: number,
      departure?: { opacity: string; translate: string },
    ) => {
      const rest = { opacity: 1, translate: "0px 0px" };
      const hidden = {
        opacity: 0,
        translate: `${(entering ? direction : -direction) * distance}px 0px`,
      };
      return compat.animateHeld(
        element,
        entering ? [departure ?? hidden, rest] : [pose(element), hidden],
        {
          duration: entering ? timing.enter : timing.leave,
          delay,
          easing: timing.easing,
          fill: "both",
        },
        startTime,
      );
    };
    const leavingGroups = clonedGroups.filter((group) => visible(clone, group));
    leavingGroups.forEach((group, index) =>
      layer.effects.push(
        play(
          group,
          false,
          timing.distance,
          reversing ? 0 : shared.staggerDelay(index, leavingGroups.length),
        ),
      ),
    );
    if (clonedHeading && visible(clone, clonedHeading))
      layer.effects.push(play(clonedHeading, false, timing.headingDistance, 0));
    const current = { effects: [] as Effect[] };
    entrance = current;
    const enteringGroups = groups(entries);
    const visibleGroups = enteringGroups.filter((group) =>
      visible(entries, group),
    );
    visibleGroups.forEach((group, index) =>
      current.effects.push(
        play(
          group,
          true,
          timing.distance,
          reversing ? 0 : shared.staggerDelay(index, visibleGroups.length),
          returning.get(groupKey(group, enteringGroups.indexOf(group))),
        ),
      ),
    );
    const heading = entries.querySelector<HTMLElement>(headingSelector);
    if (heading && visible(entries, heading))
      current.effects.push(
        play(heading, true, timing.headingDistance, 0, headingDeparture),
      );
    void Promise.allSettled(
      layer.effects.map((effect) => effect.finished),
    ).then(() => removeDeparture(layer));
    void Promise.allSettled(
      current.effects.map((effect) => effect.finished),
    ).then(() => {
      if (entrance === current) cancelEntrance();
    });
  }

  return {
    change(from: string, to: string, direction: number, commit: () => void) {
      change(from, to, direction, commit);
    },
    stop,
  };
}
