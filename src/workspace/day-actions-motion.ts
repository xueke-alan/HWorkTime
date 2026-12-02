const transitions = new WeakMap<HTMLElement, (settle?: boolean) => void>();

export function cancelDayActionsTransition(
  normal: HTMLElement,
  settle = false,
) {
  transitions.get(normal)?.(settle);
}

/** Fade only glyphs, never the button/input surfaces or the anchored leave icon. */
export function transitionDayActions(
  normal: HTMLElement,
  panel: HTMLElement,
  open: boolean,
  reveal: (allowFocus?: boolean) => void,
  instant = false,
) {
  cancelDayActionsTransition(normal);
  const document = normal.ownerDocument;
  const outgoing = normal.hidden ? panel : normal;
  const incoming = open ? panel : normal;
  if (open && !normal.hidden) {
    const icon = normal.querySelector<SVGElement>(
      "#dayLeaveToggle .ant-btn-icon svg",
    );
    const row = normal.parentElement;
    if (icon && row) {
      const box = icon.getBoundingClientRect();
      const origin = normal.getBoundingClientRect();
      if (box.width && box.height) {
        for (const [name, value] of Object.entries({
          left: box.left - origin.left,
          top: box.top - origin.top,
          width: box.width,
          height: box.height,
        }))
          row.style.setProperty(`--day-leave-icon-${name}`, `${value}px`);
      }
    }
  }
  const content = (group: HTMLElement) =>
    Array.from(
      group.querySelectorAll<HTMLElement>(
        ".ant-btn-icon, .button-label, .number-input-native, .number-input-unit",
      ),
    ).filter(
      (element) =>
        !(
          element.classList.contains("ant-btn-icon") &&
          element.closest("#dayLeaveToggle")
        ),
    );
  const oldContent = content(outgoing);
  if (
    instant ||
    document.hidden ||
    outgoing === incoming ||
    oldContent.some((element) => typeof element.animate !== "function") ||
    !oldContent.length
  ) {
    reveal();
    return;
  }
  let live = true;
  let animations: Animation[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  function release() {
    clearTimeout(timer);
    timer = undefined;
    animations.forEach((animation) => animation.cancel());
    animations = [];
  }
  let committed = false;
  const revealOnce = (allowFocus = true) => {
    if (committed) return;
    committed = true;
    reveal(allowFocus);
  };
  const cancel = (settle = false) => {
    live = false;
    release();
    if (transitions.get(normal) === cancel) transitions.delete(normal);
    if (settle && normal.isConnected) revealOnce(false);
  };
  transitions.set(normal, cancel);
  function play(elements: HTMLElement[], entering: boolean, done: () => void) {
    const duration = entering ? 180 : 120;
    let finished = false;
    const complete = () => {
      if (!live || finished) return;
      finished = true;
      release();
      done();
    };
    try {
      animations = [];
      const startTime = document.timeline?.currentTime;
      for (const element of elements) {
        const animation = element.animate(
          entering
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [{ opacity: 1 }, { opacity: 0 }],
          { duration, easing: "ease-out", fill: "both" },
        );
        animations.push(animation);
        if (typeof startTime === "number") animation.startTime = startTime;
      }
      timer = setTimeout(complete, duration + 100);
      void Promise.allSettled(
        animations.map((animation) => animation.finished),
      ).then(complete);
    } catch {
      cancel();
      revealOnce();
    }
  }
  play(oldContent, false, () => {
    if (!normal.isConnected) {
      cancel();
      return;
    }
    revealOnce();
    play(content(incoming), true, cancel);
  });
}
