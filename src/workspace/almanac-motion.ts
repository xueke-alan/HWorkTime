/** Text fades independently from the moving divider and watermark symbols. */
export function createAlmanacMotion(panel: HTMLElement) {
  const textSelector =
    ".almanac-heading,.almanac-cycle,.almanac-activities,.almanac-clash,.almanac-details";
  const positionSelector = ".almanac-divider,.almanac-watermark";
  const textDuration = 360;
  const positionDuration = 300;
  const document = panel.ownerDocument;
  const window = document.defaultView!;
  let animations: Animation[] = [];
  let layer: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let disposed = false;
  const visible = () =>
    !disposed &&
    !document.hidden &&
    !panel.hidden &&
    panel.getClientRects().length > 0;
  const elements = (selector: string) =>
    Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(
      (element) => !element.closest(".almanac-motion-layer"),
    );
  function cancel() {
    generation++;
    clearTimeout(timer);
    animations.forEach((animation) => animation.cancel());
    animations = [];
    layer?.remove();
    layer = null;
  }
  function capture() {
    const snapshot = visible()
      ? {
          text: elements(textSelector).map((element) => {
            const style = window.getComputedStyle(element);
            const copy = element.cloneNode(true) as HTMLElement;
            const box = element.getBoundingClientRect();
            const clip = element
              .closest(".almanac-guidance")
              ?.getBoundingClientRect();
            // Preserve footer/column overrides when the copy leaves its ancestors.
            Object.assign(copy.style, {
              font: style.font,
              color: style.color,
              lineHeight: style.lineHeight,
              letterSpacing: style.letterSpacing,
              textAlign: style.textAlign,
              padding: style.padding,
            });
            if (clip)
              copy.style.clipPath = `inset(${Math.max(0, clip.top - box.top)}px ${Math.max(0, box.right - clip.right)}px ${Math.max(0, box.bottom - clip.bottom)}px ${Math.max(0, clip.left - box.left)}px)`;
            return {
              text: element.textContent,
              copy,
              box,
              opacity: style.opacity,
            };
          }),
          positions: elements(positionSelector).map((element) =>
            element.getBoundingClientRect(),
          ),
        }
      : null;
    // Read in-flight positions before canceling an interrupted transition.
    cancel();
    return snapshot;
  }
  function play(previous: ReturnType<typeof capture>) {
    if (!previous || !visible()) return;
    const current = elements(textSelector);
    if (!current.length || current.length !== previous.text.length) return;
    const origin = panel.getBoundingClientRect();
    const { scrollLeft, scrollTop } = panel;
    // Measure the new layout before adding overlays or starting effects.
    const positions = elements(positionSelector).map((element) => ({
      element,
      box: element.getBoundingClientRect(),
    }));
    const batch = generation;
    const startTime = document.timeline?.currentTime;
    const run = (
      element: HTMLElement,
      frames: Keyframe[],
      duration: number,
    ) => {
      if (typeof element.animate !== "function") return;
      const effect = element.animate(frames, {
        duration,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "both",
      });
      animations.push(effect);
      if (typeof startTime === "number") effect.startTime = startTime;
    };
    try {
      current.forEach((element, index) => {
        const old = previous.text[index];
        if (element.textContent === old.text) return;
        if (!layer) {
          layer = document.createElement("div");
          layer.className = "almanac-motion-layer";
          layer.setAttribute("aria-hidden", "true");
          layer.inert = true;
          panel.append(layer);
        }
        const copy = old.copy;
        copy.classList.add("almanac-motion-outgoing");
        Object.assign(copy.style, {
          left: `${old.box.left - origin.left + scrollLeft}px`,
          top: `${old.box.top - origin.top + scrollTop}px`,
          width: `${old.box.width}px`,
          height: `${old.box.height}px`,
        });
        layer.append(copy);
        run(copy, [{ opacity: old.opacity }, { opacity: 0 }], textDuration);
        run(element, [{ opacity: 0 }, { opacity: 1 }], textDuration);
      });
      positions.forEach(({ element, box }, index) => {
        const old = previous.positions[index];
        if (!old) return;
        const x = old.left - box.left;
        const y = element.matches(".almanac-divider") ? 0 : old.top - box.top;
        if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) return;
        // Individual translate composes with the watermark's centering transform.
        run(
          element,
          [{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }],
          positionDuration,
        );
      });
      if (!animations.length) {
        cancel();
        return;
      }
      const finish = () => {
        if (generation === batch) cancel();
      };
      timer = setTimeout(
        finish,
        Math.max(textDuration, positionDuration) + 100,
      );
      void Promise.allSettled(
        animations.map((animation) => animation.finished),
      ).then(finish);
    } catch {
      cancel();
    }
  }
  const visibility = () => {
    if (document.hidden) cancel();
  };
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("resize", cancel);
  window.addEventListener("blur", cancel);
  return {
    capture,
    play,
    cancel,
    dispose() {
      disposed = true;
      cancel();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", cancel);
      window.removeEventListener("blur", cancel);
    },
  };
}
