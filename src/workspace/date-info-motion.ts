import "../styles/date-info-motion.css";

/** Loading and entry effects belong to the content pane, never its header. */
export function createDateInfoMotion(panel: HTMLElement) {
  const document = panel.ownerDocument;
  const window = document.defaultView!;
  let generation = 0;
  let shownKey: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let animation: Animation | null = null;
  let disposed = false;

  function cancel() {
    generation++;
    clearTimeout(timer);
    timer = undefined;
    animation?.cancel();
    animation = null;
    panel.removeAttribute("aria-busy");
  }

  function skeleton(mode: string) {
    const root = document.createElement("div");
    root.className = `date-info-skeleton date-info-skeleton--${mode}`;
    root.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 3; index++) {
      const row = document.createElement("div");
      row.className = "date-info-skeleton-row";
      for (const kind of ["heading", "line", "short"]) {
        const bar = document.createElement("span");
        bar.className = `date-info-skeleton-bar date-info-skeleton-${kind}`;
        row.append(bar);
      }
      root.append(row);
    }
    return root;
  }

  return {
    stopEntry() {
      animation?.cancel();
      animation = null;
    },
    begin(key: string | null, { animateEntry = true } = {}) {
      cancel();
      if (!key) shownKey = null;
      const batch = generation;
      const current = () => !disposed && batch === generation;
      return {
        current,
        loading(mode: string, label: string) {
          if (!current()) return;
          shownKey = null;
          panel.setAttribute("aria-busy", "true");
          const status = document.createElement("p");
          status.className = "date-info-loading-status";
          status.setAttribute("role", "status");
          status.textContent = label;
          panel.replaceChildren(status);
          panel.scrollTop = 0;
          timer = setTimeout(() => {
            timer = undefined;
            if (current()) panel.append(skeleton(mode));
          }, 150);
        },
        ready() {
          if (!current()) return;
          clearTimeout(timer);
          timer = undefined;
          panel.removeAttribute("aria-busy");
          const reveal = !!key && key !== shownKey;
          shownKey = key;
          if (
            !reveal ||
            !animateEntry ||
            document.hidden ||
            panel.hidden ||
            window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
            typeof panel.animate !== "function"
          )
            return;
          try {
            animation = panel.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 360,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            });
            const effect = animation;
            void effect.finished
              .catch(() => {})
              .then(() => {
                if (animation === effect) animation = null;
              });
          } catch {
            // Optional effects must never prevent the content from appearing.
            animation = null;
          }
        },
      };
    },
    dispose() {
      disposed = true;
      cancel();
    },
  };
}
