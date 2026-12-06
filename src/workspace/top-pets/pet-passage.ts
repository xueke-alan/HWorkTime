import type { PetSide } from "./pet-store";

interface Point {
  x: number;
  y: number;
}

export interface PassageSurface {
  side: PetSide;
  upper: boolean;
  left: number;
  right: number;
  top: number;
}

interface SurfacePoint extends Point {
  surface?: PassageSurface;
}

export interface PetGate extends SurfacePoint {
  header: PetSide;
  edge: PetSide;
}

export interface PassageFrame extends SurfacePoint {
  facing: -1 | 1;
  clip?: PetGate;
  motion?: "jump" | "fall";
  motionElapsed?: number;
}

export function samePetGate(first: PetGate, second: PetGate) {
  return first.header === second.header && first.edge === second.edge;
}

export function randomPetGate(
  gates: readonly PetGate[],
  random = Math.random,
): PetGate | undefined {
  if (gates.length) return gates[Math.floor(random() * gates.length)];
}

export function closestPetGate(
  gates: readonly PetGate[],
  header: PetSide,
  point: Point,
) {
  const own = gates.filter((gate) => gate.header === header);
  let closest: PetGate | undefined;
  let distance = Infinity;
  for (const gate of own.length ? own : gates) {
    const next = Math.hypot(point.x - gate.x, point.y - gate.y);
    if (next >= distance) continue;
    closest = gate;
    distance = next;
  }
  return closest;
}

const inward = (gate: PetGate) => (gate.edge === "left" ? 1 : -1);

function crossingPoint(gate: PetGate, size: number, progress: number) {
  return {
    x: gate.x + inward(gate) * size * (progress - 0.5),
    y: gate.y,
    surface: gate.surface,
  };
}

function trackPoint(x: number, surface: PassageSurface): SurfacePoint {
  return {
    x: Math.max(surface.left, Math.min(surface.right, x)),
    y: surface.top,
    surface,
  };
}

function patrolPoint(point: SurfacePoint, size: number): SurfacePoint {
  const { surface } = point;
  if (!surface) return point;
  const left = surface.left + size / 2;
  const right = Math.max(left, surface.right - size / 2);
  return {
    x: Math.max(left, Math.min(right, point.x)),
    y: surface.top,
    surface,
  };
}

function gapEdge(surface: PassageSurface, size: number) {
  const inset = Math.min(size / 2, (surface.right - surface.left) / 2);
  return trackPoint(
    surface.side === "left" ? surface.right - inset : surface.left + inset,
    surface,
  );
}

interface Leg {
  end: SurfacePoint;
  motion: "walk" | "jump" | "fall";
}

function planRoute(
  start: SurfacePoint,
  end: SurfacePoint,
  size: number,
  exitFloor?: PassageSurface,
): Leg[] {
  const route: Leg[] = [];
  let point = start;
  function add(target: SurfacePoint, acrossGap = false) {
    if (Math.hypot(target.x - point.x, target.y - point.y) < 0.001) return;
    const motion =
      acrossGap || target.y < point.y
        ? "jump"
        : target.y > point.y
          ? "fall"
          : "walk";
    route.push({ end: target, motion });
    point = target;
  }

  let from = start.surface;
  const to = end.surface;
  if (from?.upper && exitFloor?.side === from.side) {
    const landing = patrolPoint({ ...start, surface: exitFloor }, size);
    // Walk above the lower rail first when the upper rim extends over the logo.
    if (start.y <= from.top) {
      add(trackPoint(start.x, from));
      add(trackPoint(landing.x, from));
    }
    add(landing);
    from = exitFloor;
  } else if (from) {
    const landing = trackPoint(start.x, from);
    add(landing, start.y === landing.y && start.x !== landing.x);
  }
  if (from && to && (from.right < to.left || to.right < from.left)) {
    add(gapEdge(from, size));
    add(gapEdge(to, size), true);
  } else if (from && to && from.top !== to.top) {
    add(trackPoint(point.x, to));
  }
  const ground = to ? trackPoint(end.x, to) : end;
  add(ground);
  add(end, end.y === ground.y && end.x !== ground.x);
  return route;
}

export class PetPassage {
  private crossing: boolean;
  private progress = 0;
  private point: SurfacePoint;
  private route: Leg[] = [];
  private destination?: SurfacePoint;
  private launch?: SurfacePoint;
  private flightElapsed = 0;
  private arrival?: PassageFrame;

  constructor(
    readonly entering: boolean,
    readonly gate: PetGate,
    private size: number,
    private walkSpeed: number,
    previous?: PassageFrame,
  ) {
    this.point = previous ?? crossingPoint(gate, size, 0);
    if (previous?.clip && samePetGate(previous.clip, gate)) {
      this.crossing = true;
      this.progress = Math.max(
        0,
        Math.min(
          1,
          0.5 + ((previous.x - previous.clip.x) * inward(gate)) / size,
        ),
      );
    } else {
      this.crossing = entering && !previous;
      if (entering && previous) {
        this.arrival = {
          ...patrolPoint(previous, size),
          facing: previous.facing === 1 ? -1 : 1,
        };
      }
    }
  }

  advance(
    delta: number,
    gate: PetGate,
    exitFloor?: PassageSurface,
  ): { done: true; arrival?: PassageFrame } | { frame: PassageFrame } {
    const direction = inward(gate);
    if (this.crossing) {
      const duration = this.size / this.walkSpeed;
      this.progress += (this.entering ? delta : -delta) / duration;
      if (!this.entering && this.progress <= 0) return { done: true };
      if (this.entering && this.progress >= 1) {
        delta = (this.progress - 1) * duration;
        this.crossing = false;
        this.point = crossingPoint(gate, this.size, 1);
        this.arrival = {
          ...patrolPoint(this.point, this.size),
          facing: direction,
        };
      } else {
        return {
          frame: {
            ...crossingPoint(gate, this.size, this.progress),
            facing: this.entering ? direction : direction === 1 ? -1 : 1,
            clip: gate,
          },
        };
      }
    }

    const end = this.arrival ?? crossingPoint(gate, this.size, 1);
    if (
      this.destination?.x !== end.x ||
      this.destination?.y !== end.y ||
      this.destination?.surface?.left !== end.surface?.left ||
      this.destination?.surface?.right !== end.surface?.right ||
      this.destination?.surface?.top !== end.surface?.top
    ) {
      // Scrolling shifts the whole rail, including an animal already on it.
      if (
        this.point.surface &&
        this.point.surface.side === end.surface?.side &&
        this.point.surface.upper === end.surface.upper
      ) {
        this.point = {
          ...this.point,
          y: this.point.y + end.surface.top - this.point.surface.top,
          surface: end.surface,
        };
      }
      this.route = planRoute(this.point, end, this.size, exitFloor);
      this.destination = end;
      this.launch = undefined;
      this.flightElapsed = 0;
    }

    while (this.route.length) {
      const { end: next, motion } = this.route[0];
      const start = this.launch ?? this.point;
      const dx = next.x - start.x;
      const dy = next.y - start.y;
      const distance = Math.hypot(dx, dy);
      const facing =
        dx < 0
          ? -1
          : dx > 0
            ? 1
            : this.entering
              ? direction
              : direction === 1
                ? -1
                : 1;
      if (motion === "walk") {
        const duration = distance / this.walkSpeed;
        if (delta < duration) {
          this.point = {
            x: start.x + dx * (delta / duration),
            y: start.y,
            surface: next.surface ?? start.surface,
          };
          return { frame: { ...this.point, facing } };
        }
        delta -= duration;
      } else {
        const duration = Math.max(200, Math.min(1200, 180 + distance * 1.2));
        const elapsed = this.flightElapsed + delta;
        if (elapsed < duration) {
          this.launch ??= start;
          this.flightElapsed = elapsed;
          const t = elapsed / duration;
          const lift =
            motion === "jump"
              ? Math.min(28, 8 + Math.abs(dx) / 8) * 4 * t * (1 - t)
              : 0;
          this.point = {
            x: start.x + dx * t,
            y: start.y + dy * (motion === "fall" ? t * t : t) - lift,
            surface:
              motion === "fall"
                ? (next.surface ?? start.surface)
                : start.surface,
          };
          return {
            frame: { ...this.point, facing, motion, motionElapsed: elapsed },
          };
        }
        delta = elapsed - duration;
        this.launch = undefined;
        this.flightElapsed = 0;
      }
      this.point = next;
      this.route.shift();
    }

    if (this.entering) return { done: true, arrival: this.arrival };
    this.crossing = true;
    this.progress = 1;
    return this.advance(delta, gate);
  }
}
