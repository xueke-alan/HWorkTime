import { useLayoutEffect, useRef } from "react";

/** Keep the same numeric host across dates, months and empty states. */
export default function SidebarValue({ value }: { value: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const previous = useRef<string | undefined>(undefined);
  const parts = useRef<{ element: HTMLSpanElement; numeric: boolean }[]>([]);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const before = previous.current;
    const signed = /^[+−-]\d/.test(value);
    // The workspace mounts before view-runtime installs the number renderer.
    // Keep the first placeholder visible until a later value update can animate.
    const numbers = WorkTimeApp.ui.numbers;
    if (!numbers) {
      element.textContent = value;
      previous.current = value;
      return;
    }
    const options = {
      animateInitial: false,
      animateWhole: false,
      animateWholeOnLengthChange: false,
    };
    const placeholder = (text?: string) => text === "—" || text === "-";
    if (placeholder(before) || placeholder(value)) {
      // Only entering/leaving an empty state moves the complete field.
      numbers.settle(element);
      if (before !== undefined && before !== value)
        numbers.set(element, before, { ...options, motion: false });
      numbers.set(element, value, { ...options, animateWhole: true });
      // Whole-field placeholder transitions need the same unit styling as
      // individual digit updates, including their decorative outgoing row.
      element.querySelectorAll(".summary-number-digit").forEach((row) => {
        const match = row.textContent?.match(/^(.*?)(\s+(?:min|h|d))$/);
        if (!match) return;
        const amount = document.createElement("span");
        amount.textContent = match[1];
        const sign = document.createElement("span");
        sign.className = "analysis-sidebar-sign";
        if (/^[+−-]\d/.test(match[1])) {
          sign.textContent = match[1][0];
          amount.textContent = match[1].slice(1);
        }
        const unit = document.createElement("span");
        unit.className = "analysis-sidebar-unit";
        unit.textContent = match[2];
        row.replaceChildren(...(sign.textContent ? [sign] : []), amount, unit);
      });
      parts.current = [];
    } else {
      // Give each numeric run its own history. Dates, clocks and descriptions
      // keep their separators, weekday, prefix and unit outside moving tracks.
      const split = (text: string) => text.split(/(\d+(?:[.,]\d+)?)/g);
      const next = split(value);
      const old = split(before ?? value);
      if (parts.current.length !== next.length) {
        numbers.settle(element);
        parts.current = next.map((_, index) => ({
          element: document.createElement("span"),
          numeric: index % 2 === 1,
        }));
        element.replaceChildren(...parts.current.map((part) => part.element));
        parts.current.forEach((part, index) => {
          if (part.numeric)
            numbers.set(part.element, old[index] ?? next[index], {
              ...options,
              retainIntegerWidth: !signed,
              motion: false,
            });
        });
      }
      parts.current.forEach((part, index) => {
        if (part.numeric)
          numbers.set(part.element, next[index], {
            ...options,
            retainIntegerWidth: !signed,
          });
        else {
          part.element.className = /^\s+(?:min|h|d)$/.test(next[index])
            ? "analysis-sidebar-unit"
            : signed && index === 0
              ? "analysis-sidebar-sign"
              : "";
          part.element.textContent = next[index];
        }
      });
    }
    previous.current = value;
  }, [value]);
  useLayoutEffect(() => {
    const element = host.current;
    return () => {
      if (element) WorkTimeApp.ui.numbers?.settle(element);
    };
  }, []);
  return <span ref={host} className="analysis-sidebar-value" />;
}
