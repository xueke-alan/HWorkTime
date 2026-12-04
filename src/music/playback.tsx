import Button from "antd/es/button";
import {
  SkipBackIcon,
  SkipForwardIcon,
  PauseIcon,
  PlayIcon,
} from "../tabler-icons";
import { useLayoutEffect, useRef } from "react";
import { useLanguage } from "../ApplicationTheme";
import type { PlaybackFooterStatus } from "../workspace/app-bridge";
type PlaybackAction = "previous" | "toggle" | "next";

function observeScrollingName(
  container: HTMLElement,
  track: HTMLElement,
  original: HTMLElement,
) {
  const document = container.ownerDocument;
  const window = document.defaultView!;
  let animation: Animation | undefined;
  let frame: number | undefined;
  let last = "";
  let active = true;
  function measure() {
    frame = undefined;
    if (!active) return;
    const width = original.getBoundingClientRect().width;
    const scrolling =
      !document.hidden &&
      container.isConnected &&
      container.clientWidth > 0 &&
      width > container.clientWidth + 1;
    const signature = [width, container.clientWidth, scrolling].join("/");
    if (signature === last) return;
    last = signature;
    animation?.cancel();
    animation = undefined;
    container.classList.toggle("is-scrolling", scrolling);
    if (!scrolling) return;
    const distance = width + 24;
    const duration = 1 + distance / 24;
    try {
      animation = track.animate(
        [
          { transform: "translateX(0)", offset: 0 },
          { transform: "translateX(0)", offset: 1 / duration },
          { transform: "translateX(-" + distance + "px)", offset: 1 },
        ],
        { duration: duration * 1000, iterations: Infinity, easing: "linear" },
      );
    } catch {
      container.classList.remove("is-scrolling");
    }
  }
  function schedule() {
    if (!active) return;
    if (document.hidden) {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      measure();
    } else frame ??= window.requestAnimationFrame(measure);
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(container);
  observer.observe(original);
  document.addEventListener("visibilitychange", schedule);
  schedule();
  return () => {
    active = false;
    observer.disconnect();
    document.removeEventListener("visibilitychange", schedule);
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    animation?.cancel();
    container.classList.remove("is-scrolling");
  };
}

function ScrollingName({ title }: { title: string }) {
  const name = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const original = useRef<HTMLSpanElement>(null);
  useLayoutEffect(
    () =>
      observeScrollingName(name.current!, track.current!, original.current!),
    [title],
  );
  return (
    <span ref={name} className="site-music-name" data-hint-text={title}>
      <span ref={track} className="site-music-name-track">
        <span ref={original}>{title}</span>
        <span aria-hidden="true">{title}</span>
      </span>
    </span>
  );
}
export function FooterPlayback({
  appId,
  state,
  closing,
  onClosed,
  action,
}: {
  appId: string;
  state: Readonly<PlaybackFooterStatus>;
  closing: boolean;
  onClosed: (appId: string) => void;
  action: (value: PlaybackAction) => void;
}) {
  useLanguage();
  const slot = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const motion = useRef<Animation>(undefined);
  useLayoutEffect(() => {
    return () => {
      motion.current?.cancel();
      motion.current = undefined;
    };
  }, []);
  useLayoutEffect(() => {
    const shell = slot.current!;
    const row = content.current!;
    const from =
      motion.current || closing ? shell.getBoundingClientRect().width : 0;
    function reset() {
      motion.current?.cancel();
      motion.current = undefined;
      shell.classList.remove("is-moving");
      row.style.removeProperty("inline-size");
    }
    reset();
    const width = shell.getBoundingClientRect().width;
    const to = closing ? 0 : width;
    if (from === to || typeof shell.animate !== "function") {
      if (closing)
        queueMicrotask(() => {
          if (slot.current === shell && shell.hasAttribute("inert"))
            onClosed(appId);
        });
      return;
    }

    // Keep the controls full size as their right-aligned slot opens or closes.
    row.style.inlineSize = `${width}px`;
    shell.classList.add("is-moving");
    const animation = shell.animate(
      [{ inlineSize: `${from}px` }, { inlineSize: `${to}px` }],
      {
        duration: 240 * (Math.abs(to - from) / Math.max(width, from)),
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "both",
      },
    );
    motion.current = animation;
    animation.onfinish = () => {
      if (motion.current !== animation) return;
      reset();
      if (closing) onClosed(appId);
    };
  }, [appId, closing, onClosed]);
  const { t } = WorkTimeApp.i18n;
  const buttons = [
    { action: "previous", glyph: "previous", icon: SkipBackIcon },
    {
      action: "toggle",
      glyph: state.paused ? "play" : "pause",
      icon: state.paused ? PlayIcon : PauseIcon,
    },
    { action: "next", glyph: "next", icon: SkipForwardIcon },
  ] as const;
  return (
    <span ref={slot} className="site-music-slot" inert={closing}>
      <span ref={content} className="site-music-slot-content">
        <span
          className="site-music-controls"
          role="group"
          data-ui="group"
          aria-label={t("media.music.title")}
        >
          <ScrollingName title={state.title} />
          {buttons.map(({ action: id, glyph, icon: Icon }) => (
            <Button
              key={id}
              data-music-action={id}
              data-glyph={glyph}
              disabled={!state.canControl}
              data-hint-text={t("media.music." + glyph)}
              aria-label={t("media.music." + glyph)}
              onClick={() => action(id)}
              className="hw-button site-music-button"
            >
              <Icon size={14} className="ui-icon" aria-hidden="true" />
            </Button>
          ))}
        </span>
        <span className="site-footer-divider" aria-hidden="true" />
      </span>
    </span>
  );
}
