import { useEffect, useState } from "react";

export function usePetView<T>(
  enabled: boolean,
  load: () => Promise<{ default: T }>,
) {
  const [View, setView] = useState<T | null>(null);
  useEffect(() => {
    if (!enabled || View) return;
    let active = true;
    void load().then(
      ({ default: component }) => {
        if (active) setView(() => component);
      },
      (error) => {
        if (active) console.warn("Could not load pet view", error);
      },
    );
    return () => {
      active = false;
    };
  }, [enabled, load, View]);
  return View;
}
