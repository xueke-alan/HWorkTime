import confetti from "../../assets/vendor/canvas-confetti/confetti.module.mjs";

const ribbon = confetti.shapeFromPath({
  path: "M-1.5-12H1.5V12H-1.5Z",
  matrix: [1, 0, 0, 1, 0, 0],
});
const colors = ["#d6a32e", "#f2c75c", "#ffe7a6", "#b98520"];

export function createGoldTrophyRibbons(
  host: HTMLElement,
  { compact = false }: { compact?: boolean } = {},
) {
  const canvas = document.createElement("canvas");
  canvas.className = "game-menu-trophy-ribbons";
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const cannon = confetti.create(canvas, { resize: false, useWorker: false });
  let active = false,
    disposed = false,
    frame: number | null = null,
    lastBurst: number | null = null,
    ratio = 1;

  function resize() {
    if (disposed) return;
    ratio = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(host.clientWidth * ratio));
    const height = Math.max(1, Math.round(host.clientHeight * ratio));
    if (canvas.width === width && canvas.height === height) return;
    cannon.reset();
    canvas.width = width;
    canvas.height = height;
    lastBurst = null;
  }
  function tick(time: number) {
    frame = null;
    if (!active || disposed || document.hidden) return;
    if (lastBurst === null || time - lastBurst >= (compact ? 140 : 100)) {
      lastBurst = time;
      const options = {
        particleCount: compact ? 2 : 3,
        spread: 30,
        startVelocity:
          (compact
            ? Math.max(5, Math.min(11, host.clientHeight / 13))
            : Math.max(14, Math.min(24, host.clientHeight / 14))) * ratio,
        decay: 0.95,
        gravity: 0.4 * ratio,
        ticks: compact ? 105 : 150,
        colors,
        shapes: [ribbon],
        scalar: (compact ? 0.4 : 0.6) * ratio,
      };
      // Two narrow streams rise inwards from the bottom corners.
      cannon({ ...options, angle: 78, origin: { x: 0.1, y: 1.025 } });
      cannon({ ...options, angle: 102, origin: { x: 0.9, y: 1.025 } });
    }
    frame = window.requestAnimationFrame(tick);
  }
  function sync() {
    if (disposed) return;
    if (
      active &&
      !document.hidden &&
      host.clientWidth > 0 &&
      host.clientHeight > 0
    ) {
      resize();
      if (frame === null) frame = window.requestAnimationFrame(tick);
    } else {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      lastBurst = null;
      cannon.reset();
    }
  }
  const observer = new ResizeObserver(sync);
  observer.observe(host);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("resize", sync);
  return {
    start() {
      if (disposed || active) return;
      active = true;
      sync();
    },
    stop() {
      active = false;
      sync();
    },
    dispose() {
      if (disposed) return;
      active = false;
      sync();
      disposed = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("resize", sync);
      canvas.remove();
    },
  };
}
