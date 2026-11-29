import { useLayoutEffect, useRef } from "react";

/** Crossfade complete descriptions while only the incoming text owns layout. */
export default function FadingText({ value }: { value: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const previous = element.textContent;
    const text = value || "\u00a0";
    element.textContent = text;
    const animate = mounted.current && previous !== text;
    mounted.current = true;
    if (!animate || document.hidden || typeof element.animate !== "function")
      return;
    const incoming = document.createElement("span");
    incoming.textContent = text;
    const outgoing = document.createElement("span");
    outgoing.className = "analysis-sidebar-copy-outgoing";
    outgoing.textContent = previous;
    outgoing.setAttribute("aria-hidden", "true");
    element.replaceChildren(incoming, outgoing);
    const options = { duration: 180, easing: "ease-out" };
    const animations = [
      incoming.animate([{ opacity: 0 }, { opacity: 1 }], options),
      outgoing.animate([{ opacity: 1 }, { opacity: 0 }], options),
    ];
    let active = true;
    void Promise.allSettled(
      animations.map((animation) => animation.finished),
    ).then(() => {
      if (active) element.textContent = text;
    });
    return () => {
      active = false;
      animations.forEach((animation) => animation.cancel());
      element.textContent = text;
    };
  }, [value]);
  return <span ref={host} className="analysis-sidebar-copy" />;
}
