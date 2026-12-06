import { useLayoutEffect, useState, type RefObject } from "react";
import { stageWidth, stageHeight } from "./cat-live.js";

const horizontalInset = 15;
const gap = 8;
const preferredWidth = 168;
const minimumWidth = 112;

interface PetPosition {
  left: number;
  top: number;
  width: number;
  height: number;
  footer: boolean;
  summaryLeft: number;
  summaryWidth: number;
}

export function useSummaryPetSpace(summary: RefObject<HTMLElement | null>) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<PetPosition | null>(null);
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const overview = summary.current;
    const stage = overview?.parentElement;
    const body = stage?.closest<HTMLElement>(".work-body");
    const panel = body?.parentElement;
    const root = panel?.closest(".workspace");
    const footer = panel?.querySelector(":scope > .calendar-footer");
    if (!overview || !stage || !body || !panel || !root || !footer) return;
    const cards = overview;
    const viewport = stage;
    const workBody = body;
    const mainPanel = panel;
    const workspace = root;
    const calendarFooter = footer;
    setHost(workBody);

    // This is the same breakpoint that places the overview beside the calendar.
    const splitLayout = window.matchMedia("(min-width: 1151px)");
    let frame = 0;
    let active = true;
    let hadFullLayout = false;
    let metrics: Element[] = [];
    const isExpanded = () => workspace.classList.contains("is-game-expanded");
    function requestMeasure() {
      if (active && !frame) frame = requestAnimationFrame(measure);
    }
    const sizes = new ResizeObserver(requestMeasure);

    function measure() {
      frame = 0;
      if (workspace.classList.contains("is-game-panel")) {
        hadFullLayout = true;
        setPosition(null);
        return;
      }
      // Keep the last track while the normal layout is animating away.
      if (!isExpanded()) hadFullLayout = false;
      else if (!hadFullLayout) return;

      const desktop = splitLayout.matches;
      const currentMetrics = desktop
        ? []
        : Array.from(cards.children).filter((element) =>
            element.hasAttribute("data-summary-card"),
          );
      for (const old of metrics)
        if (!currentMetrics.includes(old)) sizes.unobserve(old);
      for (const metric of currentMetrics)
        if (!metrics.includes(metric)) sizes.observe(metric);
      metrics = currentMetrics;

      // The desktop footer track stays in place as sidebar pages slide past.
      if (
        mainPanel.hidden ||
        mainPanel.inert ||
        (!desktop &&
          (cards.dataset.leftPlace !== "center" ||
            cards.hidden ||
            cards.inert ||
            viewport.hasAttribute("data-left-running") ||
            !metrics.length))
      ) {
        setPosition(null);
        return;
      }

      const bounds = viewport.getBoundingClientRect();
      const footerBounds = calendarFooter.getBoundingClientRect();
      const floor = desktop ? footerBounds.top : bounds.bottom - gap;
      const ceiling = desktop
        ? bounds.top
        : Math.max(
            ...metrics.map((metric) => metric.getBoundingClientRect().bottom),
          ) + gap;
      const fittedWidth = Math.floor(
        Math.min(
          preferredWidth,
          bounds.width - 2 * horizontalInset,
          ((floor - ceiling) * stageWidth) / stageHeight,
        ),
      );
      if (
        fittedWidth < minimumWidth ||
        (!desktop && cards.scrollHeight > cards.clientHeight + 1)
      ) {
        setPosition(null);
        return;
      }
      const bodyBounds = workBody.getBoundingClientRect();
      const stripLeft = bounds.left + horizontalInset;
      const summaryWidth = bounds.width - 2 * horizontalInset;
      const trackLeft = desktop ? footerBounds.left : stripLeft;
      const width = desktop ? footerBounds.width : summaryWidth;
      const height = (fittedWidth * stageHeight) / stageWidth;
      const left = trackLeft - bodyBounds.left;
      const top = floor - height - bodyBounds.top;
      const summaryLeft = stripLeft - trackLeft;
      setPosition((previous) =>
        previous?.left === left &&
        previous.top === top &&
        previous.width === width &&
        previous.height === height &&
        previous.footer === desktop &&
        previous.summaryLeft === summaryLeft &&
        previous.summaryWidth === summaryWidth
          ? previous
          : {
              left,
              top,
              width,
              height,
              footer: desktop,
              summaryLeft,
              summaryWidth,
            },
      );
    }

    sizes.observe(viewport);
    sizes.observe(cards);
    sizes.observe(workBody);
    sizes.observe(calendarFooter);
    const layout = new MutationObserver((records) => {
      if (records.some(({ target }) => target === workspace))
        setExpanded(isExpanded());
      requestMeasure();
    });
    layout.observe(mainPanel, {
      attributes: true,
      attributeFilter: ["hidden", "inert"],
    });
    layout.observe(workspace, { attributes: true, attributeFilter: ["class"] });
    layout.observe(viewport, {
      attributes: true,
      attributeFilter: ["data-left-running"],
    });
    layout.observe(cards, {
      childList: true,
      attributes: true,
      attributeFilter: ["data-left-place", "hidden", "inert"],
    });
    splitLayout.addEventListener("change", requestMeasure);
    setExpanded(isExpanded());
    requestMeasure();

    return () => {
      active = false;
      cancelAnimationFrame(frame);
      layout.disconnect();
      sizes.disconnect();
      splitLayout.removeEventListener("change", requestMeasure);
    };
  }, [summary]);

  return { host, position, expanded };
}
