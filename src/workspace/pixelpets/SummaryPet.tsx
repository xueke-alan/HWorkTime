import { createPortal } from "react-dom";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useLanguage } from "../../ApplicationTheme";
import { isOverPet, isPetBackground } from "../pet-pointer";
import {
  createCat,
  DOG_PATTERNS,
  PATTERNS,
  stageHeight,
  type CatRenderer,
} from "./cat-live.js";
import {
  getSummaryPet,
  updateSummaryPet,
  useSummaryPet,
  type SummaryPetState,
} from "./summary-pet-state";
import { useSummaryPetSpace } from "./use-summary-pet-space";
import "./summary-pet.css";

interface PetPress {
  id: number;
  x: number;
  y: number;
  startedAt: number;
  moved: boolean;
  touch: boolean;
}

const holdDuration = 500;
const moveTolerance = 10;

type SummaryPetProps = {
  summary: RefObject<HTMLElement | null>;
};

export default function SummaryPet({ summary }: SummaryPetProps) {
  const pet = useSummaryPet();
  return pet.enabled ? <ActiveSummaryPet summary={summary} pet={pet} /> : null;
}

function ActiveSummaryPet({
  summary,
  pet,
}: SummaryPetProps & { pet: SummaryPetState }) {
  useLanguage();
  const { t } = WorkTimeApp.i18n;
  const { host, position, expanded } = useSummaryPetSpace(summary);
  const shown = position !== null;
  const interactive = shown && !expanded;
  const latestTrack = useRef(position);
  const { species } = pet;
  const isDog = species === "dog";
  const gestures = t(isDog ? "pixelpets.dogGestures" : "pixelpets.catGestures");
  const appearance = isDog ? pet.dog.breed : pet.coat;
  const feeding = useRef(false);
  const [placingTreat, setPlacingTreat] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hearts = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const placement = useRef<HTMLButtonElement>(null);
  const renderer = useRef<CatRenderer | null>(null);
  const press = useRef<PetPress | null>(null);

  const finishPress = useCallback(
    (commit = false) => {
      const active = press.current;
      if (!active) return;
      press.current = null;
      const home = renderer.current?.endDrag(commit);
      if (home)
        updateSummaryPet((state) =>
          isDog
            ? { ...state, dog: { ...state.dog, ...home } }
            : { ...state, ...home },
        );
      const button = trigger.current;
      if (button?.hasPointerCapture?.(active.id))
        button.releasePointerCapture(active.id);
    },
    [isDog],
  );

  useLayoutEffect(() => {
    latestTrack.current = position;
    if (position) renderer.current?.setTrack(position);
  }, [position]);

  useLayoutEffect(() => {
    if (!interactive) {
      const focused = document.activeElement;
      if (
        !expanded &&
        (focused === trigger.current || focused === placement.current) &&
        summary.current?.dataset.leftPlace === "center" &&
        !summary.current.inert
      )
        summary.current.focus({ preventScroll: true });
      setPlacingTreat(false);
      finishPress();
      return;
    }
    const element = canvas.current!;
    const layer = hearts.current!;
    const initial = getSummaryPet();
    const savedProfile = species === "dog" ? initial.dog : initial;
    const track = latestTrack.current;
    if (!track) return;
    renderer.current ??= createCat(element, {
      species,
      coat:
        species === "dog"
          ? DOG_PATTERNS.findIndex(({ name }) => name === initial.dog.breed)
          : PATTERNS.findIndex(({ name }) => name === initial.coat),
      sound: true,
      home: savedProfile.home,
      homeScope: savedProfile.homeScope,
      track,
      onFeeding(active) {
        feeding.current = active;
      },
      onHitBounds({ left, top, width, height, canvasWidth }) {
        const style = trigger.current?.style;
        if (!style) return;
        style.left = (100 * left) / canvasWidth + "%";
        style.top = (100 * top) / stageHeight + "%";
        style.width = (100 * width) / canvasWidth + "%";
        style.height = (100 * height) / stageHeight + "%";
      },
      onHearts(x, y, canvasWidth) {
        const heart = document.createElement("span");
        heart.textContent = "♥";
        heart.style.left = (100 * x) / canvasWidth + "%";
        heart.style.top = (100 * y) / stageHeight + "%";
        heart.addEventListener("animationend", () => heart.remove(), {
          once: true,
        });
        layer.append(heart);
      },
    });
    const cat = renderer.current;
    if (!cat) return;
    let onScreen = true;
    let active = true;
    const cancelPress = () => finishPress();
    const syncAnimation = () => {
      if (!active) return;
      if (onScreen && !document.hidden) cat.start();
      else {
        cancelPress();
        setPlacingTreat(false);
        cat.stop();
        layer.replaceChildren();
      }
    };
    const intersection =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            onScreen = entry.isIntersecting;
            syncAnimation();
          });
    intersection?.observe(element);
    document.addEventListener("visibilitychange", syncAnimation);
    window.addEventListener("blur", cancelPress);
    syncAnimation();
    return () => {
      active = false;
      intersection?.disconnect();
      document.removeEventListener("visibilitychange", syncAnimation);
      window.removeEventListener("blur", cancelPress);
      cancelPress();
      cat.stop();
      layer.replaceChildren();
    };
  }, [expanded, finishPress, interactive, species, summary]);

  useLayoutEffect(
    () => () => {
      renderer.current?.dispose();
      renderer.current = null;
    },
    [species],
  );

  useLayoutEffect(() => {
    const patterns = isDog ? DOG_PATTERNS : PATTERNS;
    renderer.current?.setCoat(
      patterns.findIndex(({ name }) => name === appearance),
    );
  }, [isDog, appearance]);

  useLayoutEffect(() => {
    setPlacingTreat(false);
    feeding.current = false;
  }, [species]);

  const placementHeight = position?.height;
  useLayoutEffect(() => {
    const target = placement.current;
    if (placingTreat && placementHeight && target)
      target.style.cursor = renderer.current?.getTreatCursor() ?? "crosshair";
  }, [placingTreat, placementHeight]);

  useLayoutEffect(() => {
    const target = placement.current;
    if (!placingTreat || !target) return;
    target.focus({ preventScroll: true });
    function cancelOutside(event: globalThis.PointerEvent) {
      if (event.target !== target) setPlacingTreat(false);
    }
    function cancelPlacement() {
      setPlacingTreat(false);
    }
    document.addEventListener("pointerdown", cancelOutside, true);
    window.addEventListener("blur", cancelPlacement);
    return () => {
      document.removeEventListener("pointerdown", cancelOutside, true);
      window.removeEventListener("blur", cancelPlacement);
    };
  }, [placingTreat]);

  const play = useCallback(() => {
    const petRenderer = renderer.current;
    if (!petRenderer || feeding.current) return;
    if (isDog) petRenderer.throwBall();
    else setPlacingTreat(true);
  }, [isDog]);

  useLayoutEffect(() => {
    const button = trigger.current;
    if (!interactive || !host || !button) return;
    const pressTarget = isDog ? host : button;
    const isPetTarget = (target: EventTarget | null) =>
      isDog ? isPetBackground(target) : target === button;

    const startPress = (event: PointerEvent) => {
      if (
        event.button !== 0 ||
        !event.isPrimary ||
        press.current ||
        !isPetTarget(event.target) ||
        !isOverPet(button, event.clientX, event.clientY)
      )
        return;
      const { pointerId: id, clientX: x, clientY: y } = event;
      if (!renderer.current?.beginDrag(x, y)) return;
      press.current = {
        id,
        x,
        y,
        startedAt: performance.now(),
        moved: false,
        touch: event.pointerType === "touch",
      };
    };
    const movePress = (event: PointerEvent) => {
      const active = press.current;
      if (!active || event.pointerId !== active.id) return;
      if (!active.moved) {
        if (
          Math.hypot(event.clientX - active.x, event.clientY - active.y) <
          moveTolerance
        )
          return;
        active.moved = true;
        button.setPointerCapture?.(active.id);
      }
      renderer.current?.moveDrag(event.clientX, event.clientY);
    };
    const releasePress = (event: PointerEvent) => {
      const active = press.current;
      if (!active || event.pointerId !== active.id) return;
      if (active.moved)
        renderer.current?.moveDrag(event.clientX, event.clientY);
      finishPress(active.moved);
      if (active.moved || !isPetTarget(event.target)) return;
      if (performance.now() - active.startedAt >= holdDuration) play();
      else renderer.current?.pet();
    };
    const cancelPointer = (event: PointerEvent) => {
      if (event.pointerId === press.current?.id) finishPress();
    };
    const keepTouchDrag = (event: TouchEvent) => {
      if (
        press.current?.touch &&
        event.touches.length === 1 &&
        event.cancelable
      )
        event.preventDefault();
    };
    const cancelTouchMenu = (event: MouseEvent) => {
      if (press.current?.touch) event.preventDefault();
    };

    pressTarget.addEventListener("pointerdown", startPress);
    pressTarget.addEventListener("touchmove", keepTouchDrag, {
      passive: false,
    });
    pressTarget.addEventListener("contextmenu", cancelTouchMenu);
    window.addEventListener("pointermove", movePress);
    window.addEventListener("pointerup", releasePress);
    window.addEventListener("pointercancel", cancelPointer);
    button.addEventListener("lostpointercapture", cancelPointer);
    return () => {
      pressTarget.removeEventListener("pointerdown", startPress);
      pressTarget.removeEventListener("touchmove", keepTouchDrag);
      pressTarget.removeEventListener("contextmenu", cancelTouchMenu);
      window.removeEventListener("pointermove", movePress);
      window.removeEventListener("pointerup", releasePress);
      window.removeEventListener("pointercancel", cancelPointer);
      button.removeEventListener("lostpointercapture", cancelPointer);
    };
  }, [finishPress, host, interactive, isDog, play]);

  function finishPlacement() {
    setPlacingTreat(false);
    trigger.current?.focus({ preventScroll: true });
  }

  if (!host) return null;
  return createPortal(
    <div
      className="summary-pet"
      hidden={!shown}
      inert={expanded}
      style={
        position
          ? {
              left: position.left,
              top: position.top,
              width: position.width,
              height: position.height,
            }
          : undefined
      }
    >
      <canvas ref={canvas} aria-hidden="true" />
      <span ref={hearts} className="summary-pet-hearts" aria-hidden="true" />
      <button
        ref={trigger}
        type="button"
        className="summary-pet-trigger"
        data-species={species}
        aria-label={t(isDog ? "pixelpets.dog" : "pixelpets.cat")}
        aria-description={gestures}
        aria-keyshortcuts="Shift+Enter"
        onClick={(event) => {
          if (event.detail === 0) renderer.current?.pet();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && press.current) {
            event.preventDefault();
            event.stopPropagation();
            finishPress();
          }
          if (event.shiftKey && event.key === "Enter") {
            event.preventDefault();
            if (!event.repeat) play();
          }
        }}
      />
      {placingTreat && position && (
        <button
          ref={placement}
          type="button"
          className="summary-pet-placement"
          aria-label={t("pixelpets.drop")}
          style={{ top: position.footer ? -position.top : 0 }}
          onBlur={() => setPlacingTreat(false)}
          onClick={(event) => {
            event.stopPropagation();
            renderer.current?.feed(event.detail ? event.clientX : undefined);
            finishPlacement();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            finishPlacement();
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            finishPlacement();
          }}
        />
      )}
    </div>,
    host,
  );
}
