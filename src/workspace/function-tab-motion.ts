type Effect = { finished: Promise<unknown>; cancel(): void };
type Animator = (
  element: HTMLElement,
  frames: Keyframe[],
  options: { duration: number; easing: string; fill: "both" },
  startTime?: CSSNumberish | null,
) => Effect;
type Request = {
  key: string;
  order: readonly string[];
  position?(key: string): string;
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
    const fromKey = current();
    const from = request.order.indexOf(request.position?.(fromKey) ?? fromKey);
    const to = request.order.indexOf(
      request.position?.(request.key) ?? request.key,
    );
    return from < 0 || to < 0 ? 0 : Math.sign(from - to);
  };
  function paintedPose() {
    const poses = new Map<HTMLElement, Keyframe>();
    for (const element of effects.keys()) {
      const { opacity, transform } = window.getComputedStyle(element);
      poses.set(element, { opacity, transform });
    }
    return poses;
  }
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
      const startTime = document.timeline?.currentTime;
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
            entering
              ? [from?.get(element) ?? shifted, rest]
              : [from?.get(element) ?? rest, shifted],
            {
              duration: entering ? 180 : 120,
              easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
              fill: "both",
            },
            startTime,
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
    if (document.hidden) continueRequest();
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
    if (document.hidden) {
      finish();
      return;
    }
    if (wanted.key === current()) {
      if (phase === "enter" && effects.size) return;
      if (phase === "leave" && effects.size) {
        const from = paintedPose();
        release();
        phase = "enter";
        area.inert = previousInert;
        play(true, 0, continueRequest, from);
      } else {
        finish();
      }
      return;
    }
    if (phase === "leave" && sign === leavingDirection) return;
    // Sample native fill before canceling the old transition.
    const from = effects.size ? paintedPose() : undefined;
    const alreadyLeaving = phase === "leave";
    release();
    phase = "leave";
    leavingDirection = sign;
    area.inert = true;
    if (!alreadyLeaving) beforeLeave();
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
      else continueRequest();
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
