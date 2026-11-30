type Effect = { finished: Promise<unknown>; cancel(): void };
type Animator = (
  element: HTMLElement,
  frames: Keyframe[],
  options: { duration: number; easing: string; fill: "both" },
) => Effect;
type Request = {
  key: string;
  order: readonly string[];
  commit(): void;
  instant?: boolean;
};

/** Leave before replacing shared panel contents, then reveal the real new pane. */
export function createFunctionTabMotion(
  area: HTMLElement,
  {
    current,
    animate,
    beforeLeave,
    surfaces: getSurfaces,
  }: {
    current(): string;
    animate?: Animator;
    beforeLeave(): void;
    surfaces?(): HTMLElement[];
  },
) {
  const document = area.ownerDocument;
  const window = document.defaultView!;
  let phase: "leave" | "enter" | null = null;
  let wanted: Request | null = null;
  const effects = new Map<HTMLElement, Effect>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let disposed = false;
  let previousInert = false;
  let leavingDirection = 0;
  const idleWaiters = new Set<() => void>();
  const surfaces = () =>
    (getSurfaces?.() ?? Array.from(area.children)).filter(
      (element): element is HTMLElement =>
        !(element as HTMLElement).hidden &&
        window.getComputedStyle(element).display !== "none",
    );
  const direction = (request: Request) => {
    const from = request.order.indexOf(current());
    const to = request.order.indexOf(request.key);
    return from < 0 || to < 0 ? 0 : Math.sign(to - from);
  };
  function release() {
    generation++;
    clearTimeout(timer);
    timer = undefined;
    for (const effect of effects.values()) effect.cancel();
    effects.clear();
  }
  function unlock() {
    phase = null;
    area.inert = previousInert;
    idleWaiters.forEach((resolve) => resolve());
    idleWaiters.clear();
  }
  function play(
    entering: boolean,
    sign: number,
    complete: () => void,
    from?: Map<HTMLElement, Keyframe>,
  ) {
    const batch = ++generation;
    const done = () => {
      if (generation !== batch || disposed) return;
      release();
      complete();
    };
    try {
      for (const element of from?.keys() ?? surfaces()) {
        const rest = { opacity: 1, transform: "translateX(0px)" };
        const shifted = {
          opacity: 0,
          transform: `translateX(${(entering ? 1 : -1) * sign * 16}px)`,
        };
        effects.set(
          element,
          animate!(
            element,
            entering ? [shifted, rest] : [from?.get(element) ?? rest, shifted],
            {
              duration: entering ? 180 : 120,
              easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
              fill: "both",
            },
          ),
        );
      }
      timer = setTimeout(done, (entering ? 180 : 120) + 100);
      void Promise.allSettled(
        Array.from(effects.values(), (effect) => effect.finished),
      ).then(done);
    } catch {
      finish();
    }
  }
  function arrive() {
    const request = wanted;
    wanted = null;
    if (!request) {
      unlock();
      return;
    }
    const sign = direction(request);
    const batch = generation;
    phase = "enter";
    area.inert = previousInert;
    try {
      request.commit();
    } catch (error) {
      unlock();
      throw error;
    }
    if (generation !== batch || phase !== "enter") return;
    if (!sign || document.hidden) continueRequest();
    else play(true, sign, continueRequest);
  }
  function finish() {
    if (!phase && !wanted) return;
    release();
    const request = wanted;
    wanted = null;
    // Keep nested entry effects suppressed during the final render, too.
    phase = "enter";
    area.inert = previousInert;
    try {
      request?.commit();
    } finally {
      unlock();
    }
  }
  function continueRequest() {
    if (!wanted) {
      unlock();
      return;
    }
    const sign = direction(wanted);
    if (!sign || document.hidden) {
      finish();
      return;
    }
    let from: Map<HTMLElement, Keyframe> | undefined;
    if (phase === "leave") {
      if (sign === leavingDirection) return;
      // Capture the outgoing pose before releasing the native fill.
      from = new Map();
      for (const element of effects.keys()) {
        const { opacity, transform } = window.getComputedStyle(element);
        from.set(element, { opacity, transform });
      }
    }
    release();
    phase = "leave";
    leavingDirection = sign;
    area.inert = true;
    if (!from) beforeLeave();
    play(false, sign, arrive, from);
  }
  const onVisibility = () => {
    if (document.hidden) finish();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("resize", finish);
  window.addEventListener("blur", finish);
  return {
    get running() {
      return phase !== null;
    },
    get target() {
      return wanted?.key ?? current();
    },
    request(request: Request) {
      if (disposed) return;
      const instant = request.instant || document.hidden || !animate;
      if (!phase) previousInert = area.inert;
      wanted = request;
      if (instant) finish();
      // Hand queued clicks off at the resting pose so entry cannot snap.
      else if (phase !== "enter" || !effects.size) continueRequest();
    },
    finish,
    whenIdle(): Promise<void> {
      if (!phase || disposed) return Promise.resolve();
      return new Promise((resolve) => idleWaiters.add(resolve));
    },
    dispose() {
      release();
      wanted = null;
      if (phase) unlock();
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", finish);
      window.removeEventListener("blur", finish);
    },
  };
}
