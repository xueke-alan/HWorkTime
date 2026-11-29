/** Shared action and hold controllers. No DOM or application globals. */
export function createBtnActionRunner(options: {
  pending: (value: boolean) => void;
  error: (error: unknown) => void;
}) {
  let pending = false;
  let destroyed = false;
  return {
    get pending() {
      return pending;
    },
    async run(action: () => unknown, autoLoading: boolean) {
      if (destroyed || pending) return false;
      if (autoLoading) {
        pending = true;
        options.pending(true);
      }
      try {
        const result = await action();
        return !destroyed && result !== false;
      } catch (error) {
        if (!destroyed) {
          try {
            options.error(error);
          } catch (handlerError) {
            console.error("Btn error handler failed", handlerError);
          }
        }
        return false;
      } finally {
        if (autoLoading) {
          pending = false;
          if (!destroyed) options.pending(false);
        }
      }
    },
    destroy() {
      destroyed = true;
    },
  };
}

export interface BtnClock {
  set: (run: () => void, delay: number) => ReturnType<typeof setTimeout>;
  clear: (id: ReturnType<typeof setTimeout>) => void;
}
export function createBtnHold(
  options: {
    duration: number;
    feedbackDelay: number;
    cancelShortAfterFeedback: boolean;
    feedback: (active: boolean) => void;
    complete: () => void;
  },
  clock: BtnClock = { set: setTimeout, clear: clearTimeout },
) {
  let holding = false;
  let feedback = false;
  let suppress = false;
  let destroyed = false;
  let progressTimer: ReturnType<typeof setTimeout> | undefined;
  let completeTimer: ReturnType<typeof setTimeout> | undefined;
  function end() {
    if (progressTimer !== undefined) clock.clear(progressTimer);
    if (completeTimer !== undefined) clock.clear(completeTimer);
    progressTimer = completeTimer = undefined;
    holding = false;
    feedback = false;
    options.feedback(false);
  }
  return {
    start() {
      if (destroyed || holding) return;
      suppress = false;
      holding = true;
      progressTimer = clock.set(
        () => {
          feedback = true;
          options.feedback(true);
        },
        Math.min(options.feedbackDelay, options.duration),
      );
      completeTimer = clock.set(() => {
        suppress = true;
        end();
        options.complete();
      }, options.duration);
    },
    release() {
      if (feedback && options.cancelShortAfterFeedback) suppress = true;
      end();
    },
    cancel() {
      if (holding) suppress = true;
      end();
    },
    consumeClick() {
      const blocked = suppress;
      suppress = false;
      end();
      return blocked;
    },
    destroy() {
      destroyed = true;
      end();
    },
  };
}

export function splitGeometry(left: number, right: number, rtl = false) {
  return {
    available: `calc(100% - ${left + right}px)`,
    offset: `${((left - right) / 2) * (rtl ? -1 : 1)}px`,
  };
}
