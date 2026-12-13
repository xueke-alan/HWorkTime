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
import lootRows from "../../games/zoo-ranch/loot-atlas.json";
import { isOverPet, isPetBackground } from "../pet-pointer";
import { pausePetSprite, presentPetSprite } from "./pet-art";
import { colorLabel, petLabel, type PetKind } from "./pet-catalog";
import { usePetCopy } from "./pet-copy";
import { watchTopPetMedia } from "./pet-media";
import {
  closestPetGate,
  PetPassage,
  randomPetGate,
  samePetGate,
  type PassageFrame,
  type PassageSurface,
  type PetGate,
} from "./pet-passage";
import {
  canCross,
  PetScene,
  petWalkSpeed,
  railHeight,
  type Rail,
  type Rails,
} from "./pet-scene";
import {
  readRanchCheckpoints,
  saveRanchCheckpoints,
  type PetSide,
  type TopPet,
} from "./pet-store";
import { RanchActivity, type PlayPoint } from "./ranch-activity";
import {
  diamondCoinValue,
  type RanchCoin,
  type RanchSave,
} from "./ranch-rules";
import { getRanch, runRanch, useRanch } from "./ranch-store";

const noOutsidePets: TopPet[] = [];
const tapSlop = 8;
const pickupSize = 36;
const lootSize = 16;
const fadeDuration = 240;
const fadeEase = "cubic-bezier(0.3, 0.1, 0.35, 1)";

type PetView = NonNullable<ReturnType<PetScene["petFrame"]>> & PassageFrame;
type RanchDropKind = "coin" | "diamond" | "amethyst";
type OverlayPhase = "home" | "leaving" | "away" | "returning";
type DropItem = { key: string; kind: RanchDropKind; drop: RanchCoin };
type Fade = { start(): void; finished: Promise<void>; cancel(): void };
const pickupLabels = {
  coin: "games.zooRanch.pickup",
  diamond: "games.zooRanch.pickupDiamond",
  amethyst: "games.zooRanch.pickupAmethyst",
};

function ranchDrops(save: RanchSave | null | undefined): DropItem[] {
  if (!save?.enabled) return [];
  return [
    ...(save.crowns ?? []).map((drop) => ({
      key: `amethyst-${drop.id}`,
      kind: "amethyst" as const,
      drop,
    })),
    ...(save.coins ?? []).map((drop): DropItem => {
      const kind = drop.diamond ? "diamond" : "coin";
      return { key: `${kind}-${drop.id}`, kind, drop };
    }),
  ];
}

function opacityFade(element: HTMLElement, from: number, to: number): Fade {
  const duration = Math.round(fadeDuration * Math.abs(to - from));
  let timer: ReturnType<typeof setTimeout>;
  let resolve = () => {};
  const finished = new Promise<void>((finish) => {
    resolve = finish;
  });
  const finish = () => {
    clearTimeout(timer);
    element.removeEventListener("transitionend", onEnd);
    resolve();
  };
  const onEnd = (event: TransitionEvent) => {
    if (event.target === element && event.propertyName === "opacity") finish();
  };
  // Keep the initial opacity in the DOM even before a transition has started.
  element.style.transition = "none";
  element.style.opacity = String(from);
  return {
    start() {
      if (duration) {
        element.addEventListener("transitionend", onEnd);
        element.style.transition = `opacity ${duration}ms ${fadeEase}`;
        timer = setTimeout(finish, duration + 100);
      }
      element.style.opacity = String(to);
      if (!duration) finish();
    },
    finished,
    cancel() {
      finish();
      element.style.transition = "";
    },
  };
}

interface PetPresentation {
  side: PetSide;
  arrived: boolean;
  elapsed: number;
  view?: PetView;
  passage?: PetPassage;
}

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

function placeDrop(
  drop: RanchCoin,
  rails: Rails,
  occupied: { x: number; y: number }[],
) {
  const radius = pickupSize / 2;
  const spriteRadius = lootSize / 2;
  for (const side of [
    drop.side,
    drop.side === "left" ? "right" : "left",
  ] as const) {
    const rail = rails[side];
    if (!rail) continue;
    const left = Math.max(spriteRadius, rail.left + spriteRadius);
    const right = Math.min(
      window.innerWidth - spriteRadius,
      rail.right - spriteRadius,
    );
    if (right < left) continue;
    const preferred = Math.max(
      left,
      Math.min(right, rail.left + drop.position * (rail.right - rail.left)),
    );
    const candidates = [preferred];
    for (
      let offset = pickupSize;
      offset < right - left + pickupSize;
      offset += pickupSize
    ) {
      candidates.push(
        Math.max(left, preferred - offset),
        Math.min(right, preferred + offset),
      );
    }
    const offset =
      side === drop.side && Number.isFinite(drop.railOffsetY)
        ? (drop.railOffsetY ?? 0)
        : 0;
    for (const feet of [
      rail.top + offset,
      rail.top,
      rail.upper?.top ?? rail.ceiling ?? 0,
      rail.top + radius + spriteRadius + 1,
    ]) {
      const y = Math.round(
        Math.max(
          spriteRadius,
          Math.min(window.innerHeight - spriteRadius, feet - spriteRadius),
        ),
      );
      for (const candidate of candidates) {
        const x = Math.round(candidate);
        if (
          occupied.some(
            (point) =>
              Math.abs(point.x - x) < pickupSize &&
              Math.abs(point.y - y) < pickupSize,
          )
        )
          continue;
        let clipTop = 0;
        let clipBottom = 0;
        for (const button of rail.buttons ?? []) {
          if (button.left >= x + radius || button.right <= x - radius) continue;
          const bottom = button.bottom ?? Infinity;
          if (bottom <= y - spriteRadius)
            clipTop = Math.max(clipTop, bottom - (y - radius));
          else clipBottom = Math.max(clipBottom, y + radius - button.top);
        }
        // Trim the hit area where it touches a control, leaving the icon visible.
        if (clipBottom <= radius - spriteRadius) {
          const clipPath =
            clipTop || clipBottom
              ? `inset(${clipTop}px 0 ${clipBottom}px 0)`
              : "";
          return { x, y, clipPath };
        }
      }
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
  if (
    rect.width <= 0 ||
    rect.height <= 0 ||
    rect.right <= 0 ||
    rect.left >= window.innerWidth ||
    rect.top >= window.innerHeight
  )
    return;
  const top = divider?.getClientRects().length
    ? divider.getBoundingClientRect().bottom
    : rect.bottom;
  if (top <= 0) return;
  const panelBounds = panel?.getBoundingClientRect();
  const rail = {
    left: rect.left + 3,
    right: rect.right - 3,
    top,
    ceiling: Math.max(0, rect.top),
    upper:
      panelBounds &&
      panelBounds.width > 0 &&
      panelBounds.top > 0 &&
      panelBounds.top < top - 12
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

function headerFloor(side: PetSide, rail: Rail): PassageSurface {
  return {
    side,
    upper: false,
    left: rail.left,
    right: rail.right,
    top: rail.top,
  };
}

function measureGates(
  header: PetSide,
  rail: Rail | undefined,
  panel: Element | null | undefined,
  divider?: Element | null,
): PetGate[] {
  if (
    !rail ||
    !panel?.getClientRects().length ||
    rail.top <= 0 ||
    rail.top > window.innerHeight
  )
    return [];
  const panelBounds = panel.getBoundingClientRect();
  const dividerBounds = divider?.getBoundingClientRect();
  const left = dividerBounds?.width
    ? dividerBounds.left + dividerBounds.width / 2
    : panelBounds.left;
  const surface = headerFloor(header, rail);
  return (["left", "right"] as const)
    .map((edge) => ({
      header,
      edge,
      x: edge === "left" ? left : panelBounds.right,
      y: rail.top,
      surface,
    }))
    .filter(({ x }) => x >= 0 && x <= window.innerWidth);
}

function inViewport(view: PetView) {
  return (
    view.x + view.size / 2 > 0 &&
    view.x - view.size / 2 < window.innerWidth &&
    view.y > 0 &&
    view.y - view.size < window.innerHeight
  );
}

function freePassageGates(
  gates: readonly PetGate[],
  pets: Iterable<PetPresentation>,
  pet: PetPresentation,
  entrySize?: number,
) {
  const occupants = Array.from(pets).filter((other) => other !== pet);
  return gates.filter((gate) =>
    occupants.every(({ passage, view }) => {
      if (passage && samePetGate(passage.gate, gate)) return false;
      return (
        entrySize === undefined ||
        view?.surface?.side !== gate.header ||
        view.y <= gate.y - entrySize ||
        gate.y <= view.y - view.size ||
        Math.abs(view.x - gate.x) >= entrySize + view.size / 2 + 4
      );
    }),
  );
}

function departurePriority(
  pet: PetPresentation | undefined,
  entering: boolean,
  gates: readonly PetGate[],
) {
  const view = pet?.view;
  if (entering || !view || !pet) return Infinity;
  if (pet.passage && !pet.passage.entering) return -1;
  const gate = closestPetGate(gates, view.surface?.side ?? pet.side, view);
  return gate ? Math.abs(gate.x - view.x) : Infinity;
}

function presentPet(
  pet: PetPresentation,
  entering: boolean,
  target: PetView | undefined,
  sceneSize: number | undefined,
  gates: readonly PetGate[],
  rails: Rails,
  delta: number,
  type: PetKind,
): PetView | undefined {
  if (entering && pet.arrived) return target;
  const previous = pet.view;
  const size = entering ? sceneSize : previous?.size;
  if (!size) return;

  const current = pet.passage;
  const clip = previous?.clip;
  const chosen = clip ?? current?.gate;
  const gate =
    (chosen && gates.find((gate) => samePetGate(chosen, gate))) ??
    clip ??
    (entering
      ? randomPetGate(gates)
      : previous &&
        closestPetGate(gates, previous.surface?.side ?? pet.side, previous));
  pet.arrived = false;
  if (!gate) return previous;

  const passage =
    current?.entering === entering && samePetGate(current.gate, gate)
      ? current
      : new PetPassage(entering, gate, size, petWalkSpeed(type), previous);
  if (passage !== current) {
    pet.passage = passage;
    pet.elapsed = 0;
    if (entering && !previous) delta = 0;
  }
  delta = Math.min(delta, 32);
  pet.elapsed += delta;
  const side = previous?.surface?.side;
  const origin = !entering && side ? rails[side] : undefined;
  const next = passage.advance(
    delta,
    gate,
    side && origin ? headerFloor(side, origin) : undefined,
  );
  if ("done" in next) {
    pet.passage = undefined;
    pet.arrived = !!next.arrival;
  }
  const frame = "done" in next ? next.arrival : next.frame;
  if (!frame) return;
  return {
    ...frame,
    size,
    pose: frame.motion ?? "walk",
    animationPose: frame.motion ?? "walk",
    animationElapsed: frame.motionElapsed ?? pet.elapsed,
    tilt: 0,
    bubble: "",
  };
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
  const ranch = useRanch();
  const enabled = ranch.save?.enabled ?? false;
  const pets = ranch.outside ?? noOutsidePets;
  const wanted = enabled ? pets : noOutsidePets;
  const [renderedPets, setRenderedPets] = useState<TopPet[]>(noOutsidePets);
  const [menu, setMenu] = useState<PetMenu | null>(null);
  const [phase, setPhase] = useState<OverlayPhase>("home");
  const phaseRef = useRef<OverlayPhase>("home");
  const phaseVersion = useRef(0);
  const [pickupEffects, setPickupEffects] = useState<
    { id: string; kind: RanchDropKind; x: number; y: number }[]
  >([]);
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const presentations = useRef(new Map<string, PetPresentation>());
  const paintedCanvases = useRef(new WeakSet<HTMLCanvasElement>());
  const wantedIds = useRef(new Set<string>());
  const restoringIds = useRef(new Set<string>());
  const gates = useRef<PetGate[]>([]);
  const dropNodes = useRef(
    new Map<string, DropItem & { element: HTMLButtonElement }>(),
  );
  const frozenDrops = useRef<DropItem[]>([]);
  const wakeOverlay = useRef<(() => void) | undefined>(undefined);
  const restoredDrops = useRef(new Set<string>());
  const pendingDropFades = useRef(new Set<string>());
  const fades = useRef(new Map<HTMLElement, Fade>());
  const startFadeFrame = useRef<number | undefined>(undefined);
  const pendingPickups = useRef(new Set<string>());
  const rails = useRef<Rails>({});
  const layer = useRef<HTMLDivElement>(null);
  const ball = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | undefined>(undefined);
  const scene = useMemo(
    () =>
      new PetScene((id, side, checkpoint) => {
        void runRanch({ kind: "moveSide", id, side }).then((result) => {
          const current = getRanch();
          if (!checkpoint || result === "failed" || !current.save) return;
          saveRanchCheckpoints(
            current.save.animals,
            new Map([[id, checkpoint]]),
          );
        });
      }),
    [],
  );
  const shownPets = phase === "returning" ? wanted : renderedPets;
  const drops =
    phase === "leaving" ? frozenDrops.current : ranchDrops(ranch.save);
  const active = shownPets.length > 0 || drops.length > 0;
  const interactive = phase === "home";
  const selected =
    enabled &&
    interactive &&
    menu &&
    pets.find((pet) => pet.id === menu.pet.id);

  useEffect(watchTopPetMedia, []);

  const finishPress = useCallback(() => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = undefined;
  }, []);

  const openMenu = useCallback((pet: TopPet, anchor: HTMLButtonElement) => {
    if (
      phaseRef.current !== "home" ||
      anchor.hidden ||
      anchor.hasAttribute("inert")
    )
      return;
    const rect = anchor.getBoundingClientRect();
    setMenu({
      pet,
      anchor,
      x: rect.left,
      y: rect.bottom + 5,
      canJump: canCross(rails.current),
    });
  }, []);

  const changePhase = useCallback((next: OverlayPhase) => {
    phaseRef.current = next;
    phaseVersion.current++;
    setPhase(next);
  }, []);

  useLayoutEffect(() => {
    const root = workspace.current;
    if (!root) return;
    const syncWorkspace = () => {
      const expanded = root.classList.contains("is-game-expanded");
      const current = phaseRef.current;
      if (expanded === (current === "leaving" || current === "away")) return;
      if (expanded) {
        frozenDrops.current = Array.from(
          dropNodes.current.values(),
          ({ key, drop, kind }) => ({ key, drop, kind }),
        );
        finishPress();
        setMenu(null);
        changePhase("leaving");
      } else {
        restoringIds.current = new Set(wantedIds.current);
        restoredDrops.current = new Set(
          ranchDrops(getRanch().save).map(({ key }) => key),
        );
        pendingDropFades.current = new Set(restoredDrops.current);
        setPickupEffects([]);
        changePhase("returning");
      }
    };
    const observer = new MutationObserver(syncWorkspace);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    root.addEventListener("worktime:workspaceexpansionchange", syncWorkspace);
    syncWorkspace();
    return () => {
      observer.disconnect();
      root.removeEventListener(
        "worktime:workspaceexpansionchange",
        syncWorkspace,
      );
    };
  }, [changePhase, finishPress, workspace]);

  useLayoutEffect(() => {
    const save = getRanch().save;
    if (save) saveRanchCheckpoints(save.animals, scene.checkpoints());
    const checkpoints = readRanchCheckpoints(pets);
    scene.setRoster(pets, (id) => checkpoints.get(id));
  }, [pets, scene]);

  useLayoutEffect(() => {
    const ids = new Set(wanted.map(({ id }) => id));
    wantedIds.current = ids;
    if (!enabled) restoredDrops.current.clear();
    if (phase === "leaving" || phase === "away") return;
    if (phase === "returning") {
      setRenderedPets(wanted);
      for (const id of presentations.current.keys()) {
        if (!ids.has(id)) presentations.current.delete(id);
      }
      return;
    }
    for (const pet of pets) {
      scene.setPaused(
        pet.id,
        !ids.has(pet.id) || !presentations.current.get(pet.id)?.arrived,
      );
    }
    for (const [id, node] of nodes.current) {
      if (!ids.has(id)) node.setAttribute("inert", "");
    }
    setRenderedPets((previous) => [
      ...wanted,
      ...previous.filter(({ id }) => !ids.has(id)),
    ]);
  }, [enabled, pets, phase, scene, wanted]);

  // Ref callbacks have finished synchronizing the drop and pet nodes.
  // Wake a drops-only overlay when React adds a pet or changes the rewards.
  useLayoutEffect(() => {
    wakeOverlay.current?.();
  });

  useLayoutEffect(() => {
    const root = workspace.current;
    if (!active || !root || (phase !== "home" && phase !== "returning")) return;
    const leftHeader = root.querySelector(".workspace-header");
    const leftDivider = leftHeader?.querySelector(".workspace-header-divider");
    const columnDivider = root.querySelector(".workspace-column-divider");
    const leftPanel = root.querySelector(".work-main");
    const rightHeader = root.querySelector("#sidebarHeader");
    const rightPanel = rightHeader?.closest(".editor");
    const renderLayer = layer.current;
    let geometryDirty = true;
    let dropsDirty = true;
    let frame: number | undefined;
    const invalidateDrops = () => {
      dropsDirty = true;
      if (phase === "home" && frame === undefined)
        frame = requestAnimationFrame(paint);
    };
    let panelLeft = 0;
    const invalidateGeometry = () => {
      geometryDirty = true;
      invalidateDrops();
    };
    const measureGeometry = () => {
      geometryDirty = false;
      panelLeft = leftPanel?.getBoundingClientRect().left ?? 0;
      rails.current = {
        left: railFor(leftHeader, leftDivider, leftPanel),
        right: railFor(rightHeader, undefined, rightPanel),
      };
      gates.current = [
        ...measureGates("left", rails.current.left, leftPanel, columnDivider),
        ...measureGates("right", rails.current.right, rightPanel),
      ];
    };
    const resize = new ResizeObserver(invalidateGeometry);
    const mutations = new MutationObserver((records) => {
      if (
        records.some(({ target }) => {
          const element =
            target instanceof Element ? target : target.parentElement;
          return (
            element &&
            !element.closest(
              "[data-sidebar-heading], [data-sidebar-heading-outgoing]",
            )
          );
        })
      )
        invalidateGeometry();
    });
    const viewportElements = [
      root,
      leftPanel,
      rightPanel,
      columnDivider,
      leftDivider,
    ];
    const headings = [leftHeader, rightHeader];
    for (const element of [
      ...viewportElements,
      ...headings,
      leftHeader?.querySelector(".workspace-header-controls"),
    ]) {
      if (element) resize.observe(element);
    }
    const attributes = ["class", "style", "hidden", "inert", "aria-hidden"];
    for (const element of viewportElements) {
      if (element)
        mutations.observe(element, {
          attributes: true,
          attributeFilter: attributes,
        });
    }
    for (const header of headings) {
      if (header)
        mutations.observe(header, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: attributes,
        });
    }
    const trackScroll = (event: Event) => {
      const target = event.target;
      if (
        target === document ||
        target === window ||
        (target instanceof Element &&
          headings.some((header) => header && target.contains(header)))
      )
        invalidateGeometry();
    };
    window.addEventListener("resize", invalidateGeometry);
    window.addEventListener("scroll", trackScroll, true);
    window.visualViewport?.addEventListener("resize", invalidateGeometry);
    window.visualViewport?.addEventListener("scroll", invalidateGeometry);
    document.fonts?.addEventListener("loadingdone", invalidateGeometry);
    let lastTime = performance.now();
    let savedAt = lastTime;
    const save = () => {
      const current = getRanch().save;
      if (current) saveRanchCheckpoints(current.animals, scene.checkpoints());
    };
    const activity = new RanchActivity((samples) => {
      const ranch = getRanch();
      if (ranch.save && !ranch.failed) void runRanch({ kind: "play", samples });
    });

    function prepareLateFade(element: HTMLElement) {
      const fade = opacityFade(element, 0, 1);
      fades.current.set(element, fade);
      void fade.finished.then(() => {
        if (fades.current.get(element) !== fade) return;
        fades.current.delete(element);
        fade.cancel();
        element.style.opacity = "";
        if (element.classList.contains("zoo-ranch-coin"))
          element.removeAttribute("inert");
      });
      return { element, fade };
    }

    function paint(now: number, restoring = false) {
      frame = undefined;
      if (phaseRef.current !== (restoring ? "returning" : "home")) return;
      const delta = Math.max(0, Math.min(now - lastTime, 60));
      lastTime = now;
      if (geometryDirty) measureGeometry();
      if (!restoring) scene.advance(delta, rails.current);
      const current = getRanch();
      const canPlay =
        !restoring && !document.hidden && !!current.save && !current.failed;
      const points: PlayPoint[] = [];
      const departed = new Set<string>();
      const lateFades: ReturnType<typeof prepareLateFade>[] = [];
      const sprites = Array.from(nodes.current, ([id, element]) => {
        const side = scene.sideOf(id);
        let pet = presentations.current.get(id);
        if (!pet && side) {
          pet = { side, arrived: false, elapsed: 0 };
          presentations.current.set(id, pet);
        }
        if (pet && side) pet.side = side;
        const image = element.firstElementChild as HTMLElement;
        const canvas = image.firstElementChild as HTMLCanvasElement;
        const type = element.dataset.petType as PetKind;
        const color = element.dataset.color!;
        const requested = wantedIds.current.has(id);
        const entering = requested;
        const size = entering ? scene.sizeOf(id) : undefined;
        const frame = entering ? scene.petFrame(id, rails.current) : undefined;
        const target = frame && {
          ...frame,
          surface: scene.surfaceOf(id, rails.current),
        };
        if (pet && entering) {
          const resumePatrol =
            (restoring || (restoringIds.current.has(id) && !pet.passage)) &&
            target &&
            inViewport(target);
          const entry = pet.passage?.entering ? pet.passage.gate : undefined;
          const lostEntrance =
            entry && !gates.current.some((gate) => samePetGate(entry, gate));
          if (resumePatrol) {
            pet.arrived = true;
            pet.passage = undefined;
          } else if (
            restoring ||
            lostEntrance ||
            (pet.arrived && !target && gates.current.length)
          ) {
            // A vanished header cannot finish an entry or host a patrol.
            pet.arrived = false;
            pet.view = undefined;
            pet.passage = undefined;
          }
        }
        const waiting =
          !!pet && entering && !pet.arrived && !pet.view && !pet.passage;
        return {
          id,
          element,
          image,
          canvas,
          type,
          color,
          requested,
          entering,
          target,
          size,
          pet,
          side,
          waiting,
          exitPriority: departurePriority(pet, entering, gates.current),
        };
      });
      // The pet nearest the exit leads so it doesn't have to pass another departing pet.
      sprites.sort((a, b) =>
        a.exitPriority === b.exitPriority ? 0 : a.exitPriority - b.exitPriority,
      );
      // Start the visible members of a new group on the same animation frame.
      let waitingForAtlases = false;
      for (const { waiting, size, canvas, type, color } of sprites) {
        if (
          !restoring &&
          waiting &&
          size &&
          gates.current.length &&
          !presentPetSprite(canvas, type, color, "walk", 0, size, false)
        )
          waitingForAtlases = true;
      }
      for (const {
        id,
        element,
        image,
        canvas,
        type,
        color,
        requested,
        entering,
        target,
        size,
        pet,
        side,
        waiting,
      } of sprites) {
        const wasArrived = pet?.arrived;
        // A passage reserves its border until the whole sprite clears it.
        const availableGates =
          pet && (!entering || !wasArrived)
            ? freePassageGates(
                gates.current,
                presentations.current.values(),
                pet,
                waiting ? size : undefined,
              )
            : gates.current;
        const view =
          pet && (!restoring || wasArrived) && !(waiting && waitingForAtlases)
            ? presentPet(
                pet,
                entering,
                target,
                size,
                availableGates,
                rails.current,
                delta,
                type,
              )
            : undefined;
        const arrived = entering && !!pet?.arrived;
        if (arrived && !wasArrived && view?.surface) {
          scene.joinPatrol(
            id,
            view.surface.side,
            view.x,
            view.surface.upper,
            view.facing,
            rails.current,
          );
        }
        if (side) scene.setPaused(id, !arrived);
        element.toggleAttribute(
          "inert",
          !arrived || fades.current.has(element),
        );
        if (!view) {
          pausePetSprite(canvas);
          element.hidden = true;
          if (pet) pet.view = undefined;
          if (!requested) departed.add(id);
          continue;
        }
        const left = view.x - view.size / 2;
        const x = view.clip ? left : Math.round(left);
        const clip =
          view.clip &&
          (view.clip.edge === "left"
            ? view.clip.x - x
            : x + view.size - view.clip.x);
        const inset = Math.max(0, Math.min(view.size, clip ?? 0));
        const leftGateInset = view.clip?.edge === "left" ? inset : 0;
        const rightGateInset = view.clip?.edge === "right" ? inset : 0;
        const panelInset = panelLeft - x;
        const angle = (view.tilt * Math.PI) / 180;
        const rotatedOverhang =
          (view.size / 2) *
          (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)) - 1);
        // Keep the live panel edge even when a passage still uses an older position.
        if (inset) {
          const leftInset = Math.max(leftGateInset, panelInset);
          const rightClip = rightGateInset ? `${rightGateInset}px` : 0;
          const leftClip = leftInset ? `${leftInset}px` : 0;
          element.style.clipPath = `inset(0 ${rightClip} 0 ${leftClip})`;
        } else {
          element.style.clipPath =
            panelInset + rotatedOverhang > 0
              ? `inset(-100% -100% -100% ${panelInset}px)`
              : "";
        }
        const leftText = `${x}px`;
        const topText = `${Math.round(view.y - view.size)}px`;
        if (element.style.left !== leftText) element.style.left = leftText;
        if (element.style.top !== topText) element.style.top = topText;
        const sizeText = `${view.size}px`;
        if (element.style.getPropertyValue("--top-pet-size") !== sizeText)
          element.style.setProperty("--top-pet-size", sizeText);
        const visible = inViewport(view) && inset < view.size;
        const drawn = presentPetSprite(
          canvas,
          type,
          color,
          view.animationPose,
          view.animationElapsed,
          view.size,
          visible && !restoring && !document.hidden,
        );
        const orientation = `scaleX(${view.facing}) rotate(${view.tilt}deg)`;
        if (image.style.transform !== orientation)
          image.style.transform = orientation;
        element.toggleAttribute("data-holding-ball", view.pose === "with_ball");
        element.toggleAttribute("data-facing-left", view.facing === -1);
        const bubble = element.lastElementChild!;
        if (bubble.textContent !== view.bubble)
          bubble.textContent = view.bubble;
        if (drawn) paintedCanvases.current.add(canvas);
        const hidden = !paintedCanvases.current.has(canvas) || !visible;
        if (element.hidden !== hidden) element.hidden = hidden;
        if (pet) pet.view = element.hidden && !pet.passage ? undefined : view;
        if (
          entering &&
          !element.hidden &&
          restoringIds.current.delete(id) &&
          !restoring
        ) {
          element.setAttribute("inert", "");
          lateFades.push(prepareLateFade(element));
        }
        if (
          !canPlay ||
          !arrived ||
          element.hidden ||
          view.x <= 0 ||
          view.x >= window.innerWidth ||
          view.y - view.size >= window.innerHeight
        )
          continue;
        const playSide =
          activeRailAt(rails.current, view.x, view.y - 1) ??
          view.surface?.side ??
          (rails.current.left && view.x <= rails.current.left.right
            ? "left"
            : "right");
        const rail = rails.current[playSide];
        if (rail)
          points.push({
            id,
            side: playSide,
            position: Math.max(
              0,
              Math.min(
                1,
                (Math.round(view.x) - rail.left) / (rail.right - rail.left),
              ),
            ),
            railOffsetY: Math.round(view.y) - rail.top,
          });
      }
      if (departed.size) {
        for (const id of departed) presentations.current.delete(id);
        setRenderedPets((previous) =>
          previous.filter(
            ({ id }) => !departed.has(id) || wantedIds.current.has(id),
          ),
        );
      }
      if (canPlay) activity.observe(performance.timeOrigin + now, points);
      else activity.pause();
      if (dropsDirty) {
        dropsDirty = false;
        const occupied: { x: number; y: number }[] = [];
        for (const { key, drop, element } of dropNodes.current.values()) {
          const position = placeDrop(drop, rails.current, occupied);
          if (element.hidden === !!position) element.hidden = !position;
          if (!position) continue;
          occupied.push(position);
          const left = `${position.x}px`;
          const top = `${position.y}px`;
          if (element.style.left !== left) element.style.left = left;
          if (element.style.top !== top) element.style.top = top;
          if (element.style.clipPath !== position.clipPath)
            element.style.clipPath = position.clipPath;
          if (pendingDropFades.current.delete(key) && !restoring) {
            lateFades.push(prepareLateFade(element));
          }
          element.toggleAttribute("inert", fades.current.has(element));
        }
      }
      const shot = scene.ballFrame(rails.current);
      if (ball.current) {
        ball.current.hidden = !shot;
        if (shot) {
          ball.current.style.left = `${shot.x - 4}px`;
          ball.current.style.top = `${shot.y - 4}px`;
        }
      }
      if (restoring) return;
      if (lateFades.length) {
        // Commit the initial styles for every newly positioned item together.
        void window.getComputedStyle(lateFades[0].element).opacity;
        for (const { fade } of lateFades) fade.start();
      }
      if (now - savedAt > 1500) {
        save();
        savedAt = now;
      }
      if (nodes.current.size || shot) frame = requestAnimationFrame(paint);
    }
    wakeOverlay.current = invalidateDrops;
    if (phase === "returning") {
      paint(lastTime, true);
    } else frame = requestAnimationFrame(paint);
    const pauseActivity = () => {
      renderLayer?.querySelectorAll("canvas").forEach(pausePetSprite);
      activity.pause();
      save();
    };
    window.addEventListener("pagehide", pauseActivity);
    document.addEventListener("visibilitychange", pauseActivity);
    return () => {
      wakeOverlay.current = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", invalidateGeometry);
      window.removeEventListener("scroll", trackScroll, true);
      window.visualViewport?.removeEventListener("resize", invalidateGeometry);
      window.visualViewport?.removeEventListener("scroll", invalidateGeometry);
      document.fonts?.removeEventListener("loadingdone", invalidateGeometry);
      finishPress();
      window.removeEventListener("pagehide", pauseActivity);
      document.removeEventListener("visibilitychange", pauseActivity);
      if (phase === "home") pauseActivity();
    };
  }, [active, finishPress, phase, scene, workspace]);

  const cancelFades = useCallback(() => {
    if (startFadeFrame.current !== undefined) {
      cancelAnimationFrame(startFadeFrame.current);
      startFadeFrame.current = undefined;
    }
    for (const fade of fades.current.values()) fade.cancel();
    fades.current.clear();
  }, []);
  useLayoutEffect(
    () => () => {
      phaseVersion.current++;
      cancelFades();
    },
    [cancelFades],
  );

  useLayoutEffect(() => {
    if (phase !== "leaving" && phase !== "returning") return;
    const version = phaseVersion.current;
    const entering = phase === "returning";
    const to = entering ? 1 : 0;
    const elements = layer.current?.querySelectorAll<HTMLElement>(
      ":scope > :is(.top-pet-sprite, .top-pet-ball, .zoo-ranch-coin, .zoo-ranch-pickup)",
    );
    const items = Array.from(elements ?? []).flatMap((node) => {
      if (node.hidden) return [];
      const defaultOpacity = entering ? 0 : 1;
      const from = fades.current.has(node)
        ? Number.parseFloat(window.getComputedStyle(node).opacity)
        : defaultOpacity;
      return [{ node, from: Number.isFinite(from) ? from : defaultOpacity }];
    });
    // Sample every interrupted effect before cancelling their fills.
    const freshReturn = entering && !fades.current.size;
    cancelFades();
    for (const { node, from } of items) {
      fades.current.set(node, opacityFade(node, from, to));
    }
    const group = Array.from(fades.current.values());
    const start = () => {
      startFadeFrame.current = undefined;
      if (version !== phaseVersion.current) return;
      const first = items[0]?.node;
      if (first) void window.getComputedStyle(first).opacity;
      for (const fade of group) fade.start();
    };
    if (freshReturn && group.length) {
      // The remounted items need a transparent paint before setting their target.
      startFadeFrame.current = requestAnimationFrame(() => {
        startFadeFrame.current = requestAnimationFrame(start);
      });
    } else start();
    void Promise.all(group.map(({ finished }) => finished)).then(() => {
      if (version !== phaseVersion.current) return;
      if (!entering) {
        setPickupEffects([]);
        frozenDrops.current = [];
      }
      cancelFades();
      if (entering) for (const { node } of items) node.style.opacity = "";
      changePhase(entering ? "home" : "away");
    });
  }, [cancelFades, changePhase, phase]);

  useEffect(() => {
    const root = workspace.current;
    if (!enabled || !pets.length || !interactive || !root) return;
    const leftHeader = root.querySelector(".workspace-header");
    const rightHeader = root.querySelector("#sidebarHeader");
    let start: { id: number; x: number; y: number; side: PetSide } | undefined;

    function petAt(x: number, y: number) {
      for (let index = pets.length - 1; index >= 0; index--) {
        const pet = pets[index];
        const anchor = nodes.current.get(pet.id);
        if (anchor && !anchor.hasAttribute("inert") && isOverPet(anchor, x, y))
          return { pet, anchor };
      }
    }

    function backgroundSide(target: EventTarget | null, x: number, y: number) {
      if (
        !(target instanceof Element) ||
        !isPetBackground(target) ||
        target.closest(
          "h1, h2, h3, h4, h5, h6, [role=heading], .toolbar-segmented",
        )
      )
        return;
      const header = target.closest(".workspace-header, #sidebarHeader");
      if (!header || root?.classList.contains("is-game-expanded")) return;
      const side =
        header === leftHeader
          ? "left"
          : header === rightHeader
            ? "right"
            : undefined;
      if (!side || !rails.current[side]) return;
      const { left, right, top, bottom } = header.getBoundingClientRect();
      if (x >= left && x < right && y >= top && y < bottom) return side;
    }

    function down(event: PointerEvent) {
      if (phaseRef.current !== "home" || !event.isPrimary || event.button !== 0)
        return;
      start = undefined;
      if (!isPetBackground(event.target)) return;
      const { clientX: x, clientY: y, pointerId } = event;
      const hit = petAt(x, y);
      if (hit) {
        if (event.pointerType !== "mouse") {
          const { pet, anchor } = hit;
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
        }
        return;
      }
      if (scene.hasBall) return;
      const side = backgroundSide(event.target, x, y);
      if (side) start = { id: pointerId, x, y, side };
    }
    function move(event: PointerEvent) {
      const { clientX: x, clientY: y, pointerId } = event;
      const holding = press.current;
      if (
        holding?.pointer === pointerId &&
        Math.hypot(x - holding.x, y - holding.y) > tapSlop
      )
        finishPress();
      if (
        start?.id === pointerId &&
        Math.hypot(x - start.x, y - start.y) > tapSlop
      )
        start = undefined;
    }
    function up(event: PointerEvent) {
      if (phaseRef.current !== "home") return;
      const { clientX: x, clientY: y, pointerId } = event;
      if (press.current?.pointer === pointerId) finishPress();
      if (start?.id !== pointerId) return;
      const tap = start;
      start = undefined;
      if (event.button !== 0 || !isPetBackground(event.target)) return;
      const rail = rails.current[tap.side];
      if (!rail || Math.hypot(x - tap.x, y - tap.y) > tapSlop || petAt(x, y))
        return;
      // Touch can keep targeting the pressed element even when released over a control.
      const target = document.elementFromPoint?.(x, y) ?? event.target;
      if (backgroundSide(target, x, y) !== tap.side) return;
      scene.throwBall(rails.current, tap.side, {
        startX: tap.x,
        endX: tap.x + (rail.right - tap.x > tap.x - rail.left ? 90 : -90),
      });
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
  }, [enabled, finishPress, interactive, openMenu, pets, scene, workspace]);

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
        ?.querySelector<HTMLButtonElement>("button:not([disabled])")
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
    void WorkTimeApp.ui.openZooRanch?.();
  }

  async function pickUp(
    drop: RanchCoin,
    kind: RanchDropKind,
    element: HTMLButtonElement,
    keyboard: boolean,
  ) {
    if (phaseRef.current !== "home" || element.hasAttribute("inert")) return;
    const id = `${kind}-${drop.id}`;
    if (pendingPickups.current.has(id)) return;
    const version = phaseVersion.current;
    const { left, top, width, height } = element.getBoundingClientRect();
    pendingPickups.current.add(id);
    const result = await runRanch({
      kind: kind === "amethyst" ? "pickupCrown" : "pickup",
      id: drop.id,
    }).finally(() => {
      pendingPickups.current.delete(id);
    });
    if (result !== "ok" || phaseVersion.current !== version) return;
    setPickupEffects((current) => [
      ...current,
      {
        id,
        kind,
        x: left + width / 2,
        y: top + height / 2,
      },
    ]);
    if (
      keyboard &&
      (document.activeElement === element ||
        document.activeElement === document.body)
    ) {
      const remaining = Array.from(
        dropNodes.current.values(),
        ({ element }) => element,
      ).find((button) => button !== element && !button.hidden);
      (
        remaining ??
        nodes.current.get(drop.animal) ??
        document.getElementById("date-tab-games")
      )?.focus({ preventScroll: true });
    }
  }

  const spriteStyle = (name: string) =>
    ({
      "--ranch-sprite": `url("${WorkTimeApp.services.assets.url("assets/images/zoo-ranch/loot-atlas.png")}")`,
      "--ranch-sprite-row": `${-16 * lootRows.indexOf(name)}px`,
    }) as CSSProperties;
  const petDescription = (pet: TopPet) =>
    `${petLabel(pet.type, language)} · ${colorLabel(pet.color, language)}`;

  if (
    phase === "away" ||
    (!active && !pickupEffects.length && phase !== "leaving")
  )
    return null;
  return createPortal(
    <div className="top-pets-layer" inert={!interactive} ref={layer}>
      <span className="top-pet-ball" aria-hidden="true" ref={ball} hidden />
      {shownPets.map((pet) => (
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
          <span className="top-pet-image" aria-hidden="true">
            <canvas />
          </span>
          <span className="top-pet-bubble" aria-hidden="true" />
        </button>
      ))}
      {drops.map(({ key, kind, drop }) => (
        <button
          key={key}
          type="button"
          className="zoo-ranch-coin"
          style={{
            ...spriteStyle(kind),
            width: pickupSize,
            height: pickupSize,
          }}
          data-restored={restoredDrops.current.has(key) || undefined}
          hidden
          ref={(element) => {
            if (element)
              dropNodes.current.set(key, { key, kind, drop, element });
            else dropNodes.current.delete(key);
          }}
          aria-label={WorkTimeApp.i18n.t(pickupLabels[kind])}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse")
              void pickUp(drop, kind, event.currentTarget, false);
          }}
          onClick={(event) =>
            void pickUp(drop, kind, event.currentTarget, event.detail === 0)
          }
        >
          <span aria-hidden="true" />
        </button>
      ))}
      {pickupEffects.map(({ id, kind, x, y }) => (
        <span
          key={id}
          className="zoo-ranch-pickup"
          data-kind={kind}
          aria-hidden="true"
          style={
            {
              "--ranch-pickup-x": `${x}px`,
              "--ranch-pickup-y": `${y}px`,
            } as CSSProperties
          }
        >
          <span
            className="zoo-ranch-spark"
            style={spriteStyle(kind === "coin" ? "spark" : `${kind}-spark`)}
          />
          <span
            className="zoo-ranch-pickup-count"
            onAnimationEnd={() => {
              if (phaseRef.current === "leaving") return;
              setPickupEffects((current) =>
                current.filter((pickup) => pickup.id !== id),
              );
            }}
          >
            {kind === "diamond" ? `+${diamondCoinValue}` : "+1"}
          </span>
        </span>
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
