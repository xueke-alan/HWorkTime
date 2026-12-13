/** Complete each selection before considering the latest queued destination. */
export function createSelectionQueue<T extends string | number>({
  current,
  run,
  onError,
}: {
  current: () => T;
  run: (value: T) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  let wanted: T | undefined;
  let running = false;
  let disposed = false;
  async function drain() {
    running = true;
    try {
      while (!disposed && wanted !== undefined) {
        const target = wanted;
        wanted = undefined;
        if (target === current()) continue;
        try {
          await run(target);
        } catch (error) {
          if (!disposed) onError(error);
        }
      }
    } finally {
      running = false;
    }
  }
  return {
    request(value: T) {
      if (disposed) return;
      wanted = value;
      if (!running) void drain();
    },
    dispose() {
      disposed = true;
      wanted = undefined;
    },
  };
}

/** The public Segmented owns both its optimistic value and request lifetime.
 * Business callbacks may finish before or after the native thumb; neither may
 * release the next request until the complete handoff has painted. */
export function createSegmentedSelection<T extends string | number>({
  read,
  interruptible = false,
  getHost,
  paint,
  onError,
}: {
  read: () => {
    value: T;
    getValue?: () => T;
    options: readonly (T | { value: T; disabled?: boolean })[];
    disabled?: boolean;
    onChange?: (value: T) => void | Promise<unknown>;
  };
  interruptible?: boolean;
  getHost: () => HTMLElement | null;
  paint: (pending: { value: T } | null) => void;
  onError: (error: unknown) => void;
}) {
  const scope = new AbortController();
  const allowed = (value: T) => {
    const props = read();
    return (
      !props.disabled &&
      !!props.onChange &&
      props.options.some((option) =>
        typeof option === "object"
          ? option.value === value && !option.disabled
          : option === value,
      )
    );
  };
  const queue = createSelectionQueue<T>({
    current() {
      const props = read();
      return props.getValue?.() ?? props.value;
    },
    async run(value) {
      if (!allowed(value)) return;
      // A programmatic value change can already have started a native motion.
      if (getHost()?.querySelector(".ant-segmented-thumb"))
        await waitForSegmentedMotion(getHost(), scope.signal);
      if (scope.signal.aborted || !allowed(value)) return;
      paint({ value });
      try {
        await read().onChange?.(value);
      } finally {
        await waitForSegmentedMotion(getHost(), scope.signal);
        if (!scope.signal.aborted) {
          paint(null);
          // A blocked/failed callback can restore the actual business value.
          await waitForSegmentedMotion(getHost(), scope.signal);
        }
      }
    },
    onError,
  });
  // Workspace pages can take over a live transition. Only the most recent
  // request may release the optimistic selection, even after a failed load.
  let pending: { value: T } | undefined;
  async function replace(value: T) {
    if (value === (pending?.value ?? read().getValue?.() ?? read().value))
      return;
    const host = getHost();
    const thumb = host?.querySelector<HTMLElement>(".ant-segmented-thumb");
    const travel = thumb
      ?.getAnimations?.()
      .find(
        (effect) =>
          "animationName" in effect &&
          effect.animationName === "workspace-view-slide",
      );
    if (host && thumb && travel) {
      // RC keeps the same thumb while its destination changes. Restart this
      // one CSS clock at the visible position, including unequal option widths.
      const { transform, width } = getComputedStyle(thumb);
      host.style.setProperty("--view-from-transform", transform);
      host.style.setProperty("--view-from-width", width);
      travel.currentTime = 0;
    } else {
      host?.style?.removeProperty("--view-from-transform");
      host?.style?.removeProperty("--view-from-width");
    }
    const request = (pending = { value });
    paint(request);
    try {
      await read().onChange?.(value);
    } catch (error) {
      if (!scope.signal.aborted && pending === request) onError(error);
    } finally {
      if (!scope.signal.aborted && pending === request) {
        pending = undefined;
        paint(null);
      }
    }
  }
  return {
    request(value: T) {
      if (!allowed(value) || scope.signal.aborted) return;
      if (interruptible) void replace(value);
      else queue.request(value);
    },
    dispose() {
      queue.dispose();
      scope.abort();
    },
  };
}

/** RC Segmented removes its thumb after the transform/width motion and resting
 * highlight handoff. Wait for that lifecycle rather than a guessed duration. */
export function waitForSegmentedMotion(
  host: HTMLElement | null,
  signal: AbortSignal,
): Promise<void> {
  if (!host || signal.aborted) return Promise.resolve();
  const document = host.ownerDocument;
  const window = document.defaultView;
  if (!window || document.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    let frame = 0;
    let quietFrames = 0;
    const finish = () => {
      window.cancelAnimationFrame(frame);
      signal.removeEventListener("abort", finish);
      document.removeEventListener("visibilitychange", visibility);
      resolve();
    };
    const visibility = () => {
      if (document.hidden) finish();
    };
    const check = () => {
      if (signal.aborted || !host.isConnected || document.hidden) {
        finish();
        return;
      }
      if (host.querySelector(".ant-segmented-thumb")) quietFrames = 0;
      else quietFrames++;
      // Allow the resting highlight to paint before changing value again.
      if (quietFrames >= 2) finish();
      else frame = window.requestAnimationFrame(check);
    };
    signal.addEventListener("abort", finish, { once: true });
    document.addEventListener("visibilitychange", visibility);
    frame = window.requestAnimationFrame(check);
  });
}
