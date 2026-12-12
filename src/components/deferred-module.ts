import { useEffect, useState } from "react";

/** Share in-flight work between roots. Only consumers still requesting a
 * module may mount it. A rejected request never poisons the next attempt. */
export function createDeferredModule<T extends object>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  let cached: T | undefined;
  function request() {
    pending ??= load().then(
      (module) => (cached = module),
      (error) => {
        pending = undefined;
        throw error;
      },
    );
    return pending;
  }
  return function useModule(enabled = true) {
    const [module, setModule] = useState<T | undefined>(() =>
      enabled ? cached : undefined,
    );
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (!enabled) {
        if (failed) setFailed(false);
        return;
      }
      if (module || failed) return;
      let current = true;
      request().then(
        (result) => {
          if (current) setModule(() => result);
        },
        () => {
          if (current) setFailed(true);
        },
      );
      return () => {
        current = false;
      };
    }, [enabled, module, failed]);
    return { module, retry: failed ? () => setFailed(false) : undefined };
  };
}
