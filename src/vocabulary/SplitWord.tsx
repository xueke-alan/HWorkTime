import { type CSSProperties, useLayoutEffect, useRef } from "react";

export function fitSplitWord(
  available: number,
  naturalWidth: number,
  defaultSize: number,
  minimumSize: number,
) {
  return Math.min(
    defaultSize,
    Math.max(minimumSize, (available * defaultSize) / naturalWidth),
  );
}

export function SplitWord({
  word,
  breaks,
  primaryStress,
  split,
}: {
  word: string;
  breaks: readonly number[];
  primaryStress?: number;
  split: boolean;
}) {
  const label = useRef<HTMLSpanElement>(null);
  const visible = useRef<HTMLSpanElement>(null);
  const closed = useRef<HTMLSpanElement>(null);
  const expanded = useRef<HTMLSpanElement>(null);
  const gap = useRef<HTMLSpanElement>(null);
  const segments = [...breaks, word.length].map((end, index) =>
    word.slice(breaks[index - 1] ?? 0, end),
  );

  useLayoutEffect(() => {
    const row = label.current;
    const display = visible.current;
    const closedWidth = closed.current;
    const splitWidth = expanded.current;
    const gapWidth = gap.current;
    const header = row?.closest(".vocabulary-word-header");
    if (!row || !display || !closedWidth || !splitWidth || !gapWidth || !header)
      return;

    const updateFit = () => {
      const defaultSize = parseFloat(getComputedStyle(row).fontSize);
      const minimumSize = parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const available = header.getBoundingClientRect().width;
      const naturalClosed = closedWidth.getBoundingClientRect().width;
      const naturalSplit = splitWidth.getBoundingClientRect().width;
      if (available <= 0 || !naturalClosed || !naturalSplit) return;
      const naturalGap = gapWidth.getBoundingClientRect().width;
      const size = (natural: number) =>
        fitSplitWord(available, natural, defaultSize, minimumSize);
      const closedSize = size(naturalClosed);
      const splitSize = size(naturalSplit);
      // With room for both states, slide each segment around the word's center.
      display.toggleAttribute("data-slide-segments", naturalSplit <= available);
      display.toggleAttribute(
        "data-single-line",
        Math.max(naturalClosed, naturalSplit) * minimumSize <=
          available * defaultSize,
      );
      const setLength = (name: string, value: number) =>
        display.style.setProperty(name, value + "px");
      setLength("--vocabulary-closed-size", closedSize);
      setLength("--vocabulary-split-size", splitSize);
      setLength("--vocabulary-word-inset", (naturalSplit - naturalClosed) / 2);
      setLength(
        "--vocabulary-open-gap",
        (naturalGap * splitSize) / defaultSize,
      );
      if (!display.hasAttribute("data-fitted")) {
        // Apply the starting measurements before enabling transitions.
        void display.offsetWidth;
        display.setAttribute("data-fitted", "");
      }
    };
    updateFit();
    const observer = new ResizeObserver(updateFit);
    for (const element of [header, closedWidth, splitWidth, gapWidth])
      observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <span className="vocabulary-split-label" lang="en" ref={label}>
      <span className="vocabulary-split-parts" data-split={split} ref={visible}>
        {segments.map((text, index) => (
          <span
            className="vocabulary-split-segment"
            style={
              {
                "--vocabulary-segment-offset": index - breaks.length / 2,
              } as CSSProperties
            }
            data-primary-stress={
              split && index === primaryStress ? "" : undefined
            }
            key={index}
          >
            {index > 0 && (
              <span className="vocabulary-split-separator" aria-hidden="true" />
            )}
            {text}
          </span>
        ))}
      </span>
      <span className="vocabulary-split-measure" aria-hidden="true">
        <span ref={closed}>
          {segments.map((text, index) => (
            <span className="vocabulary-split-segment" key={index}>
              {text}
            </span>
          ))}
        </span>
        <span ref={expanded}>
          {segments.map((text, index) => (
            <span className="vocabulary-split-segment" key={index}>
              {index > 0 && <span className="vocabulary-split-gap-measure" />}
              {text}
            </span>
          ))}
        </span>
        <span>
          <span className="vocabulary-split-gap-measure" ref={gap} />
        </span>
      </span>
    </span>
  );
}
