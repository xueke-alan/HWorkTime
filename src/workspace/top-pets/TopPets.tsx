import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import useDevelopmentEnabled from "../../useDevelopmentEnabled";
import { isOverPet, isPetBackground } from "../pet-pointer";
import { paintPetSprite, petSpriteFrame } from "./pet-art";
import { colorLabel, petLabel, type PetKind } from "./pet-catalog";
import { usePetCopy } from "./pet-copy";
import { watchTopPetMedia } from "./pet-media";
import {
  canCross,
  PetScene,
  railHeight,
  type Rail,
  type Rails,
} from "./pet-scene";
import {
  getPetCheckpoint,
  moveTopPet,
  readRanchCheckpoints,
  savePetCheckpoints,
  saveRanchCheckpoints,
  useTopPets,
  type PetSide,
  type TopPet,
} from "./pet-store";
import { RanchActivity, type PlayPoint } from "./ranch-activity";
import type { RanchCoin } from "./ranch-rules";
import { getRanch, runRanch, useRanch } from "./ranch-store";
import "./top-pets.css";

const noOutsidePets: TopPet[] = [];

interface PetMenu {
  pet: TopPet;
  anchor: HTMLButtonElement;
  x: number;
  y: number;
  canJump: boolean;
}

interface Press {
  pointer: number;
  x: number;
  y: number;
  timer: number;
}

function placeCoin(
  coin: RanchCoin,
  rails: Rails,
  occupied: { x: number; y: number }[],
) {
  for (const side of [
    coin.side,
    coin.side === "left" ? "right" : "left",
  ] as const) {
    const rail = rails[side];
    if (!rail) continue;
    const left = Math.max(14, rail.left + 14);
    const right = Math.min(window.innerWidth - 14, rail.right - 14);
    if (right < left) continue;
    const preferred = left + coin.position * (right - left);
    const candidates = [preferred];
    for (let offset = 28; offset < right - left + 28; offset += 28) {
      candidates.push(
        Math.max(left, preferred - offset),
        Math.min(right, preferred + offset),
      );
    }
    for (const y of [
      Math.max(14, rail.top - 15),
      (rail.ceiling ?? 0) - 14,
      rail.top + 15,
    ]) {
      if (y < 14 || y > window.innerHeight - 14) continue;
      const x = candidates.find(
        (x) =>
          !occupied.some(
            (point) => Math.abs(point.x - x) < 28 && Math.abs(point.y - y) < 28,
          ) &&
          !rail.buttons?.some(
            (button) =>
              button.left < x + 14 &&
              button.right > x - 14 &&
              button.top < y + 14 &&
              (button.bottom ?? Infinity) > y - 14,
          ),
      );
      if (x !== undefined) return { x, y };
    }
  }
}

function railFor(
  header: Element | null | undefined,
  divider?: Element | null,
  panel?: Element | null,
): Rail | undefined {
  if (!header?.getClientRects().length || header.closest("[hidden], [inert]"))
    return;
  const rect = header.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const top = divider?.getClientRects().length
    ? divider.getBoundingClientRect().bottom
    : rect.bottom;
  const panelBounds = panel?.getBoundingClientRect();
  const rail = {
    left: rect.left + 3,
    right: rect.right - 3,
    top,
    ceiling: Math.max(0, rect.top),
    upper:
      panelBounds && panelBounds.width > 0 && panelBounds.top < top - 12
        ? {
            left: panelBounds.left + 3,
            right: panelBounds.right - 3,
            top: panelBounds.top,
          }
        : undefined,
    buttons: Array.from(
      header.querySelectorAll("button:not(#monthTitle), .toolbar-segmented"),
    )
      .filter(
        (button) =>
          !button.closest(
            '[hidden], [inert], [aria-hidden="true"], [data-sidebar-heading], [data-sidebar-heading-outgoing]',
          ),
      )
      .flatMap((button) => {
        const { left, right, top, bottom, width, height } =
          button.getBoundingClientRect();
        if (
          width <= 0 ||
          height <= 0 ||
          right <= rect.left ||
          left >= rect.right
        )
          return [];
        const visibility = window.getComputedStyle(button).visibility;
        return visibility === "hidden" || visibility === "collapse"
          ? []
          : [{ key: button, left, right, top, bottom }];
      }),
  };
  return railHeight(rail) >= 10 ? rail : undefined;
}

function activeRailAt(rails: Rails, x: number, y: number): PetSide | undefined {
  const nearby = (["left", "right"] as const).filter((side) => {
    const rail = rails[side];
    return (
      rail && y < rail.top && y >= rail.top - Math.min(56, railHeight(rail))
    );
  });
  return (
    nearby.find((side) => x >= rails[side]!.left && x <= rails[side]!.right) ??
    (nearby.length === 2 &&
    canCross(rails) &&
    x >= rails.left!.left &&
    x <= rails.right!.right
      ? x < (rails.left!.right + rails.right!.left) / 2
        ? "left"
        : "right"
      : undefined)
  );
}

export default function TopPets({
  workspace,
}: {
  workspace: RefObject<HTMLDivElement | null>;
}) {
  const { text, language } = usePetCopy();
  const legacy = useTopPets();
  const development = useDevelopmentEnabled();
  const ranch = useRanch(development);
  const enabled = ranch.save?.enabled ?? legacy.enabled;
  const pets = development ? (ranch.outside ?? noOutsidePets) : legacy.pets;
  const pointerThrow = ranch.save?.pointerThrow ?? legacy.pointerThrow;
  const coins = ranch.save?.coins;
  const [menu, setMenu] = useState<PetMenu | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [sparks, setSparks] = useState<{ id: number; x: number; y: number }[]>(
    [],
  );
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const coinNodes = useRef(new Map<number, HTMLButtonElement>());
  const rails = useRef<Rails>({});
  const ball = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | undefined>(undefined);
  const scene = useMemo(
    () =>
      new PetScene((id, side, checkpoint) => {
        if (!development || !getRanch().save)
          return moveTopPet(id, side, checkpoint);
        void runRanch({ kind: "moveSide", id, side }).then((result) => {
          const current = getRanch();
          if (!checkpoint || result === "failed" || !current.save) return;
          saveRanchCheckpoints(
            current.save.animals,
            new Map([[id, checkpoint]]),
          );
        });
      }),
    [development],
  );
  const active = enabled && (pets.length > 0 || !!coins?.length);
  const selected =
    active && !expanded && menu && pets.find((pet) => pet.id === menu.pet.id);

  useEffect(watchTopPetMedia, []);

  const finishPress = useCallback(() => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = undefined;
  }, []);

  const openMenu = useCallback(
    (pet: TopPet, anchor: HTMLButtonElement) => {
      if (expanded) return;
      const rect = anchor.getBoundingClientRect();
      setMenu({
        pet,
        anchor,
        x: rect.left,
        y: rect.bottom + 5,
        canJump: canCross(rails.current),
      });
    },
    [expanded],
  );

  useLayoutEffect(() => {
    const checkpoints = ranch.outside ? readRanchCheckpoints(pets) : undefined;
    scene.setRoster(
      pets,
      checkpoints ? (id) => checkpoints.get(id) : getPetCheckpoint,
    );
  }, [pets, ranch.outside, scene]);

  useLayoutEffect(() => {
    const root = workspace.current;
    if (!active || !root) return;
    const leftHeader = root.querySelector(".workspace-header");
    const leftDivider = leftHeader?.querySelector(".workspace-header-divider");
    const leftPanel = root.querySelector(".work-main");
    const rightHeader = root.querySelector("#sidebarHeader");
    const rightPanel = rightHeader?.closest(".editor");
    let frame: number | undefined;
    let lastTime = performance.now();
    let savedAt = lastTime;
    const save = () => {
      const current = development ? getRanch().save : undefined;
      if (current) saveRanchCheckpoints(current.animals, scene.checkpoints());
      else savePetCheckpoints(scene.checkpoints());
    };
    const activity = new RanchActivity((samples) => {
      const ranch = getRanch();
      if (development && ranch.save && !ranch.failed)
        void runRanch({ kind: "play", samples });
    });

    function paint(now: number) {
      // Read the two anchors before updating sprite positions.
      rails.current = {
        left: railFor(leftHeader, leftDivider, leftPanel),
        right: railFor(rightHeader, undefined, rightPanel),
      };
      scene.advance(Math.max(0, Math.min(now - lastTime, 60)), rails.current);
      lastTime = now;
      const current = development ? getRanch() : undefined;
      const canPlay = !document.hidden && !!current?.save && !current.failed;
      const points: PlayPoint[] = [];
      for (const [id, element] of nodes.current) {
        const view = scene.petFrame(id, rails.current);
        const hidden =
          !view || view.y <= 0 || view.y > window.innerHeight + view.size;
        if (element.hidden !== hidden) element.hidden = hidden;
        if (!view || hidden) continue;
        element.style.left = `${Math.round(view.x - view.size / 2)}px`;
        element.style.top = `${Math.round(view.y - view.size)}px`;
        element.style.setProperty("--top-pet-size", `${view.size}px`);
        const canvas = element.firstElementChild as HTMLCanvasElement;
        const type = element.dataset.petType as PetKind;
        const color = element.dataset.color!;
        const drawn = paintPetSprite(
          canvas,
          petSpriteFrame(
            type,
            color,
            view.animationPose,
            view.animationElapsed,
          ),
        );
        canvas.style.transform = `scaleX(${view.facing}) rotate(${view.tilt}deg)`;
        element.toggleAttribute("data-holding-ball", view.pose === "with_ball");
        element.toggleAttribute("data-facing-left", view.facing === -1);
        const bubble = element.lastElementChild!;
        if (bubble.textContent !== view.bubble)
          bubble.textContent = view.bubble;
        if (
          !canPlay ||
          !drawn ||
          view.x <= 0 ||
          view.x >= window.innerWidth ||
          view.y - view.size >= window.innerHeight
        )
          continue;
        const side =
          activeRailAt(rails.current, view.x, view.y - 1) ??
          (rails.current.left && view.x <= rails.current.left.right
            ? "left"
            : "right");
        const rail = rails.current[side];
        if (rail)
          points.push({
            id,
            side,
            position: Math.max(
              0,
              Math.min(1, (view.x - rail.left) / (rail.right - rail.left)),
            ),
          });
      }
      if (canPlay) activity.observe(performance.timeOrigin + now, points);
      else activity.pause();
      const occupied: { x: number; y: number }[] = [];
      for (const coin of current?.save?.coins ?? []) {
        const element = coinNodes.current.get(coin.id);
        if (!element) continue;
        const position = placeCoin(coin, rails.current, occupied);
        if (element.hidden === !!position) element.hidden = !position;
        if (!position) continue;
        occupied.push(position);
        element.style.left = `${Math.round(position.x)}px`;
        element.style.top = `${Math.round(position.y)}px`;
      }
      const shot = scene.ballFrame(rails.current);
      if (ball.current) {
        ball.current.hidden = !shot;
        if (shot) {
          ball.current.style.left = `${shot.x - 4}px`;
          ball.current.style.top = `${shot.y - 4}px`;
        }
      }
      if (now - savedAt > 1500) {
        save();
        savedAt = now;
      }
      frame = requestAnimationFrame(paint);
    }
    const syncWorkspace = () => {
      const isExpanded = root.classList.contains("is-game-expanded");
      setExpanded(isExpanded);
      if (isExpanded) {
        activity.pause();
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        finishPress();
        setMenu(null);
      } else if (frame === undefined) {
        lastTime = performance.now();
        frame = requestAnimationFrame(paint);
      }
    };
    const layout = new MutationObserver(syncWorkspace);
    layout.observe(root, { attributes: true, attributeFilter: ["class"] });
    syncWorkspace();
    const pauseActivity = () => {
      activity.pause();
      save();
    };
    window.addEventListener("pagehide", pauseActivity);
    document.addEventListener("visibilitychange", pauseActivity);
    return () => {
      layout.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      finishPress();
      window.removeEventListener("pagehide", pauseActivity);
      document.removeEventListener("visibilitychange", pauseActivity);
      pauseActivity();
    };
  }, [active, development, finishPress, scene, workspace]);

  useEffect(() => {
    if (!active || expanded) return;
    let start: { id: number; x: number; side: PetSide } | undefined;
    function down(event: PointerEvent) {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        !isPetBackground(event.target)
      )
        return;
      const { clientX: x, clientY: y, pointerId } = event;
      if (event.pointerType !== "mouse") {
        for (let index = pets.length - 1; index >= 0; index--) {
          const pet = pets[index];
          const anchor = nodes.current.get(pet.id);
          if (!anchor || !isOverPet(anchor, x, y)) continue;
          finishPress();
          press.current = {
            pointer: pointerId,
            x,
            y,
            timer: window.setTimeout(() => {
              finishPress();
              if (!anchor.hidden) openMenu(pet, anchor);
            }, 480),
          };
          return;
        }
      }
      if (pointerThrow) {
        const side = activeRailAt(rails.current, x, y);
        if (side) start = { id: pointerId, x, side };
      }
    }
    function move(event: PointerEvent) {
      const holding = press.current;
      if (
        holding?.pointer === event.pointerId &&
        Math.hypot(event.clientX - holding.x, event.clientY - holding.y) > 8
      )
        finishPress();
    }
    function up(event: PointerEvent) {
      if (press.current?.pointer === event.pointerId) finishPress();
      if (!start || start.id !== event.pointerId) return;
      const vx = event.clientX - start.x;
      const rail = rails.current[start.side];
      if (rail)
        scene.throwBall(rails.current, start.side, {
          startX: start.x,
          endX:
            Math.abs(vx) >= 8
              ? event.clientX + 3 * vx
              : start.x +
                (rail.right - start.x > start.x - rail.left ? 90 : -90),
        });
      start = undefined;
    }
    const cancel = () => {
      start = undefined;
      finishPress();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, [active, expanded, finishPress, openMenu, pets, pointerThrow, scene]);

  useEffect(() => {
    if (!menu) return;
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target) &&
        !menu?.anchor.contains(event.target)
      )
        setMenu(null);
    }
    const close = () => setMenu(null);
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);

  useEffect(() => {
    if (!selected && menu) setMenu(null);
  }, [menu, selected]);

  useLayoutEffect(() => {
    if (menu)
      menuRef.current
        ?.querySelector<HTMLButtonElement>("button")
        ?.focus({ preventScroll: true });
  }, [menu]);

  function menuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      menu?.anchor.focus({ preventScroll: true });
      setMenu(null);
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const items = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>(
          "button:not([disabled])",
        ),
      );
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
              items.length;
      items[next]?.focus({ preventScroll: true });
    }
  }

  function openManagement() {
    setMenu(null);
    if (development) void WorkTimeApp.ui.openZooRanch?.();
    else
      void WorkTimeApp.ui.openPageSettingsTab?.("pets", () => {
        const heading = document.getElementById("topPetSettingsTitle");
        heading?.focus({ preventScroll: true });
        if (heading?.getClientRects().length)
          heading.scrollIntoView({ block: "nearest" });
      });
  }

  async function pickUp(
    coin: RanchCoin,
    element: HTMLButtonElement,
    keyboard: boolean,
  ) {
    const { left, top, width, height } = element.getBoundingClientRect();
    const result = await runRanch({ kind: "pickup", id: coin.id });
    if (result !== "ok") return;
    setSparks((current) => [
      ...current,
      { id: coin.id, x: left + width / 2, y: top + height / 2 },
    ]);
    if (
      keyboard &&
      (document.activeElement === element ||
        document.activeElement === document.body)
    ) {
      const remaining = [...coinNodes.current.values()].find(
        (button) => button !== element && !button.hidden,
      );
      (
        remaining ??
        nodes.current.get(coin.animal) ??
        document.getElementById("date-tab-games")
      )?.focus({ preventScroll: true });
    }
  }

  const spriteStyle = (name: string) =>
    ({
      "--ranch-sprite": `url("${WorkTimeApp.services.assets.url(`assets/images/zoo-ranch/${name}.png`)}")`,
    }) as CSSProperties;
  const petDescription = (pet: TopPet) =>
    `${petLabel(pet.type, language)} · ${colorLabel(pet.color, language)}`;

  if (!active && !sparks.length) return null;
  return createPortal(
    <div className="top-pets-layer" inert={expanded}>
      <span className="top-pet-ball" aria-hidden="true" ref={ball} hidden />
      {enabled &&
        pets.map((pet) => (
          <button
            key={pet.id}
            className="top-pet-sprite"
            type="button"
            hidden
            ref={(element) => {
              if (element) nodes.current.set(pet.id, element);
              else nodes.current.delete(pet.id);
            }}
            data-pet-type={pet.type}
            data-color={pet.color}
            aria-label={petDescription(pet)}
            aria-haspopup="menu"
            aria-expanded={menu?.pet.id === pet.id}
            onClick={(event) => {
              if (event.detail === 0) openMenu(pet, event.currentTarget);
            }}
            onKeyDown={(event) => {
              if (
                (event.shiftKey && event.key === "F10") ||
                event.key === "ContextMenu"
              ) {
                event.preventDefault();
                openMenu(pet, event.currentTarget);
              }
            }}
          >
            <canvas key={`${pet.type}/${pet.color}`} aria-hidden="true" />
            <span className="top-pet-bubble" aria-hidden="true" />
          </button>
        ))}
      {enabled &&
        coins?.map((coin) => (
          <button
            key={coin.id}
            type="button"
            className="zoo-ranch-coin"
            style={spriteStyle("coin")}
            hidden
            ref={(element) => {
              if (element) coinNodes.current.set(coin.id, element);
              else coinNodes.current.delete(coin.id);
            }}
            aria-label={WorkTimeApp.i18n.t("games.zooRanch.pickup")}
            onClick={(event) =>
              void pickUp(coin, event.currentTarget, event.detail === 0)
            }
          >
            <span aria-hidden="true" />
          </button>
        ))}
      {development &&
        sparks.map(({ id, x, y }) => (
          <span
            key={id}
            className="zoo-ranch-spark"
            aria-hidden="true"
            style={{ ...spriteStyle("spark"), left: x, top: y }}
            onAnimationEnd={() =>
              setSparks((current) => current.filter((spark) => spark.id !== id))
            }
          />
        ))}
      {menu && selected && (
        <div
          ref={menuRef}
          className="top-pet-menu"
          role="menu"
          aria-label={petDescription(selected)}
          style={{
            left: `clamp(6px, ${menu.x}px, calc(100vw - min(13rem, 92vw) - 6px))`,
            top: `clamp(6px, ${menu.y}px, calc(100dvh - 8.5rem))`,
          }}
          onKeyDown={menuKey}
        >
          <button
            className="ui-button"
            role="menuitem"
            type="button"
            onClick={() => {
              scene.throwBall(rails.current, selected.side);
              menu.anchor.focus({ preventScroll: true });
              setMenu(null);
            }}
          >
            {text.throw}
          </button>
          <button
            className="ui-button"
            role="menuitem"
            type="button"
            disabled={!menu.canJump}
            onClick={() => {
              scene.jump(menu.pet.id, rails.current);
              menu.anchor.focus({ preventScroll: true });
              setMenu(null);
            }}
          >
            {text.move}
          </button>
          <button
            className="ui-button"
            role="menuitem"
            type="button"
            onClick={openManagement}
          >
            {text.manage}
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
