import {
  catalog,
  type PetKind,
  type SpecialPose,
  type SpecialTrigger,
} from "./pet-catalog";
import { petPoseDuration } from "./pet-art";
import type { PetCheckpoint, PetSide, TopPet } from "./pet-store";

interface ButtonPlatform {
  key: object;
  left: number;
  right: number;
  top: number;
  bottom?: number;
}

export interface Rail {
  left: number;
  right: number;
  top: number;
  ceiling?: number;
  buttons?: ButtonPlatform[];
  upper?: Rail;
}

export type Rails = Partial<Record<PetSide, Rail>>;
export const opposite = (side: PetSide): PetSide =>
  side === "left" ? "right" : "left";
const innerEdge = (side: PetSide) => (side === "left" ? 1 : 0);
export const spriteSizes = { nano: 22, small: 36, medium: 48, large: 60 };
const groundSpeed = 0.5 / 24;
export const petWalkSpeed = (type: PetKind) =>
  catalog[type].speed * groundSpeed;

interface Flight {
  to: PetSide;
  upper: boolean;
  balanceLanding?: number;
  elapsed: number;
  duration: number;
  launch: Point;
}

interface Point {
  x: number;
  y: number;
}

interface EdgeJump {
  upper: boolean;
  launch: Point;
  landing: Point;
  position: number;
  elapsed: number;
  duration: number;
}

interface ButtonHop {
  key: object;
  elapsed: number;
  perch: Point;
  launch?: Point;
  interrupted?: Point;
}

const jumpUpMs = 520;
const perchMs = 850;
const jumpDownMs = 520;
const perchEndMs = jumpUpMs + perchMs;
const buttonHopMs = perchEndMs + jumpDownMs;
const specialRestMs = 1100;
const specialCooldownMs = 12000;
const specialFallbackMs = 15000;
const crossCooldownMs = 4500;
const maxRoamGap = 96;
const patrolGap = 8;
const balanceIntervalMs = 1800;
const minBalanceGain = 0.015;

type SpecialEvent = Exclude<SpecialTrigger, "rest">;

interface SpecialPlayback {
  pose: SpecialPose;
  startedAt: number;
  duration: number;
}

interface MovingPet extends PetCheckpoint {
  spec: TopPet;
  savedSide: PetSide;
  elapsed: number;
  restDuration: number;
  special?: SpecialPlayback;
  specialEvent?: SpecialEvent;
  nextSpecialAt: number;
  nextSpecialIndex: number;
  patrolGoal?: number;
  nextPatrolCheck: number;
  lastFetchAt: number;
  flight?: Flight;
  crossing?: boolean;
  balanceLanding?: number;
  bubbleUntil: number;
  bubble: string;
  crossedAt: number;
  nextCrossAttempt: number;
  buttonHop?: ButtonHop;
  edgeJump?: EdgeJump;
  returningToHeader?: boolean;
  approachedButton?: object;
  nextButtonHop: number;
}

interface Ball {
  from: PetSide;
  to: PetSide;
  start: number;
  end: number;
  elapsed: number;
  duration: number;
  chaserId?: string;
}

interface RailLoad {
  count: number;
  width: number;
}

const petWidth = (pet: MovingPet) => spriteSizes[pet.spec.size] + patrolGap;
const railWidth = (rail: Rail) =>
  Math.max(
    1,
    rail.right -
      rail.left +
      (rail.upper ? rail.upper.right - rail.upper.left : 0),
  );

const clamp = (number: number, low = 0, high = 1) =>
  Math.max(low, Math.min(high, number));

export function railHeight(rail: Rail) {
  return Math.max(0, rail.top - (rail.ceiling ?? 0));
}

export function canCross(rails: Rails) {
  const { left, right } = rails;
  return (
    !!left &&
    !!right &&
    left.right <= right.left &&
    Math.abs(left.top - right.top) <= 24
  );
}

function horizontal(rail: Rail, position: number, inset: number) {
  return (
    rail.left +
    inset +
    position * Math.max(0, rail.right - rail.left - inset * 2)
  );
}

function railPosition(rail: Rail, x: number, inset: number) {
  return clamp(
    (x - rail.left - inset) / Math.max(1, rail.right - rail.left - inset * 2),
  );
}

function railX(rail: Rail, x: number, inset: number) {
  return horizontal(rail, railPosition(rail, x, inset), inset);
}

function arc(start: Point, end: Point, fraction: number, rise: number) {
  return {
    x: start.x + fraction * (end.x - start.x),
    y:
      start.y +
      fraction * (end.y - start.y) -
      4 * fraction * (1 - fraction) * rise,
  };
}

function groundPoint(pet: MovingPet, rail: Rail): Point {
  return {
    x: horizontal(rail, pet.position, spriteSizes[pet.spec.size] / 2),
    y: rail.top,
  };
}

function edgeFrame(jump: EdgeJump, size: number) {
  const rise = jump.upper
    ? clamp(Math.min(jump.launch.y, jump.landing.y) - size / 2 - 1, 0, 16)
    : Math.max(0, jump.landing.y - jump.launch.y) / 4 + 12;
  return arc(
    jump.launch,
    jump.landing,
    clamp(jump.elapsed / jump.duration),
    rise,
  );
}

function buttonPerch(
  button: ButtonPlatform,
  rail: Rail,
  size: number,
  fromX?: number,
): Point {
  const inset = size / 2;
  const edgeInset = Math.min(inset, (button.right - button.left) / 2);
  const x =
    fromX === undefined
      ? (button.left + button.right) / 2
      : clamp(fromX, button.left + edgeInset, button.right - edgeInset);
  return {
    x: railX(rail, x, inset),
    // In a short viewport, land on the upper part of the button so the sprite stays visible.
    y: Math.max(button.top, Math.min(size - 6, rail.top - 12)),
  };
}

function buttonExit(pet: MovingPet, rail: Rail, hop: ButtonHop) {
  const start = hop.interrupted ?? hop.perch;
  const inset = spriteSizes[pet.spec.size] / 2;
  return railPosition(rail, start.x + pet.facing * inset, inset);
}

function buttonFrame(pet: MovingPet, rail: Rail, hop: ButtonHop) {
  const size = spriteSizes[pet.spec.size];
  if (hop.interrupted || hop.elapsed >= perchEndMs) {
    const start = hop.interrupted ?? hop.perch;
    const end = {
      x: horizontal(rail, buttonExit(pet, rail, hop), size / 2),
      y: rail.top,
    };
    const elapsed = hop.interrupted ? hop.elapsed : hop.elapsed - perchEndMs;
    return {
      ...arc(start, end, clamp(elapsed / jumpDownMs), 0),
      pose: "fall",
      animationPose: "fall",
      animationElapsed: elapsed,
    };
  }
  if (hop.elapsed >= jumpUpMs)
    return {
      ...hop.perch,
      pose: "idle",
      animationPose: "idle",
      animationElapsed: hop.elapsed - jumpUpMs,
    };
  const start = hop.launch ?? {
    x: horizontal(rail, pet.position, size / 2),
    y: rail.top,
  };
  const rise = hop.launch
    ? clamp(Math.min(start.y, hop.perch.y) - size / 2 - 1, 0, 14)
    : clamp(hop.perch.y - size + 5, 0, 14);
  return {
    ...arc(start, hop.perch, clamp(hop.elapsed / jumpUpMs), rise),
    pose: "run",
    animationPose: "jump",
    animationElapsed: hop.elapsed,
  };
}

const poses: Record<string, string> = {
  "walk-left": "walk",
  "walk-right": "walk",
  "run-left": "run",
  "run-right": "run",
  "climb-wall-left": "climb",
  "wall-hang-left": "wallgrab",
  "wall-dig-left": "walldig",
  "wall-nap": "wallnap",
  "jump-down-left": "fall",
  land: "land",
  lie: "lie",
  "idle-with-ball": "with_ball",
  "stand-right": "idle",
  "stand-left": "idle",
  "chase-friend": "walk_fast",
  chase: "run",
};
const wallHeights: Record<string, number> = {
  "climb-wall-left": 1,
  "wall-hang-left": 1,
  "wall-dig-left": 1,
  "wall-nap": 1,
  "jump-down-left": 1,
};

function poseDuration(action: string, restDuration = 2400) {
  if (action === "climb-wall-left" || action === "jump-down-left") return 650;
  if (
    action === "wall-hang-left" ||
    action === "wall-dig-left" ||
    action === "land"
  )
    return 500;
  if (action === "idle-with-ball") return 1200;
  return restDuration;
}

function isRest(action: string) {
  return (
    action === "sit-idle" || action === "lie" || action.startsWith("stand-")
  );
}

export class PetScene {
  private pets = new Map<string, MovingPet>();
  private paused = new Set<string>();
  private now = 0;
  private nextBalanceAt = balanceIntervalMs;
  private ball?: Ball;

  constructor(
    private moved: (id: string, side: PetSide, state: PetCheckpoint) => void,
    private random = Math.random,
  ) {}

  get hasBall() {
    return this.ball !== undefined;
  }

  setRoster(
    roster: readonly TopPet[],
    getResume: (id: string) => PetCheckpoint | undefined,
  ) {
    const previous = this.pets;
    const leftCount = roster.filter(({ side }) => side === "left").length;
    const rightCount = roster.length - leftCount;
    const sideIndex = { left: 0, right: 0 };
    this.pets = new Map(
      roster.map((spec, index) => {
        const slot = ++sideIndex[spec.side];
        const slots = spec.side === "left" ? leftCount : rightCount;
        const existing = previous.get(spec.id);
        if (existing) {
          // A save for one pet can arrive while another pet's move is still pending.
          const side =
            spec.side === existing.savedSide ? existing.spec.side : spec.side;
          if (
            existing.spec.side !== side ||
            existing.spec.color !== spec.color ||
            existing.spec.size !== spec.size
          ) {
            existing.special = undefined;
            existing.specialEvent = undefined;
          }
          if (existing.spec.side !== side) {
            existing.flight = undefined;
            existing.crossing = false;
            existing.balanceLanding = undefined;
            existing.buttonHop = undefined;
            existing.edgeJump = undefined;
            existing.returningToHeader = false;
            existing.upper = false;
            existing.approachedButton = undefined;
            existing.patrolGoal = undefined;
            existing.position = 0.5;
          }
          if (existing.spec.type !== spec.type) {
            existing.nextSpecialIndex = 0;
            this.setAction(existing, catalog[spec.type].start);
          }
          existing.savedSide = spec.side;
          existing.spec = { ...spec, side };
          return [spec.id, existing];
        }
        const resume = getResume(spec.id);
        const definition = catalog[spec.type];
        const action =
          resume && Object.hasOwn(definition.next, resume.action)
            ? resume.action
            : definition.start;
        return [
          spec.id,
          {
            spec,
            savedSide: spec.side,
            action,
            elapsed: 0,
            restDuration:
              roster.length === 1 ? 2400 : 1700 + ((index * 641) % 1650),
            nextSpecialAt: this.now,
            nextSpecialIndex: 0,
            nextPatrolCheck: 0,
            lastFetchAt: -Infinity,
            position: resume?.position ?? slot / (slots + 1),
            facing: resume?.facing ?? (spec.side === "left" ? 1 : -1),
            upper: resume?.upper,
            friendId: resume?.friendId,
            bubbleUntil: 0,
            bubble: "",
            crossedAt: -Infinity,
            nextCrossAttempt: 0,
            nextButtonHop: 0,
          },
        ];
      }),
    );
    if (!this.pets.size) this.forgetBall();
    for (const id of this.paused) {
      if (!this.pets.has(id)) this.paused.delete(id);
    }
    for (const pet of this.pets.values()) {
      if (pet.friendId && !this.pets.has(pet.friendId))
        pet.friendId = undefined;
    }
  }

  setPaused(id: string, paused: boolean) {
    if (paused) this.paused.add(id);
    else this.paused.delete(id);
  }

  sideOf(id: string) {
    return this.pets.get(id)?.spec.side;
  }

  sizeOf(id: string) {
    const pet = this.pets.get(id);
    return pet && spriteSizes[pet.spec.size];
  }

  surfaceOf(id: string, rails: Rails) {
    const pet = this.pets.get(id);
    if (!pet) return;
    const side = pet.spec.side;
    const rail = rails[side];
    const upper = !!(pet.upper && rail?.upper);
    const surface = upper ? rail?.upper : rail;
    return (
      surface && {
        side,
        upper,
        left: surface.left,
        right: surface.right,
        top: surface.top,
      }
    );
  }

  joinPatrol(
    id: string,
    side: PetSide,
    x: number,
    upper: boolean,
    facing: -1 | 1,
    rails: Rails,
  ) {
    const pet = this.pets.get(id);
    const rail = rails[side];
    const surface = upper ? rail?.upper : rail;
    if (!pet || !surface) return;
    const changedSide = pet.spec.side !== side;
    pet.spec = { ...pet.spec, side };
    pet.position = railPosition(surface, x, spriteSizes[pet.spec.size] / 2);
    pet.upper = upper;
    pet.flight = undefined;
    pet.crossing = false;
    pet.balanceLanding = undefined;
    pet.buttonHop = undefined;
    pet.edgeJump = undefined;
    pet.returningToHeader = false;
    pet.approachedButton = undefined;
    pet.crossedAt = this.now;
    this.setAction(pet, facing === 1 ? "walk-right" : "walk-left");
    if (changedSide) this.moved(id, side, this.checkpoint(pet));
  }

  private showBubble(pet: MovingPet, text: string) {
    pet.bubble = text;
    pet.bubbleUntil = this.now + 1900;
  }

  jump(id: string, rails: Rails) {
    const pet = this.pets.get(id);
    if (!pet || this.paused.has(id) || pet.flight || !canCross(rails))
      return false;
    pet.crossing = true;
    pet.balanceLanding = undefined;
    pet.special = undefined;
    pet.specialEvent = undefined;
    pet.patrolGoal = undefined;
    return true;
  }

  private advanceCrossing(
    pet: MovingPet,
    rail: Rail,
    surface: Rail,
    target: Rail,
    step: number,
  ) {
    if (pet.upper && (!target.upper || this.isChasingBall(pet))) {
      this.returnToHeader(pet, rail, surface, step);
      return;
    }
    if (!this.walkTo(pet, innerEdge(pet.spec.side), step)) return;

    const to = opposite(pet.spec.side);
    const inset = spriteSizes[pet.spec.size] / 2;
    const launch = groundPoint(pet, surface);
    const landing = pet.upper ? (target.upper ?? target) : target;
    const end = horizontal(landing, pet.balanceLanding ?? innerEdge(to), inset);
    pet.flight = {
      to,
      upper: !!pet.upper,
      balanceLanding: pet.balanceLanding,
      elapsed: 0,
      duration: clamp(Math.abs(launch.x - end) / 0.9, 650, 1750),
      launch,
    };
    pet.crossing = false;
    pet.balanceLanding = undefined;
    pet.returningToHeader = false;
    pet.facing = to === "right" ? 1 : -1;
  }

  throwBall(
    rails: Rails,
    from: PetSide,
    aim?: { startX: number; endX: number },
  ) {
    const origin = rails[from];
    if (this.ball || !origin) return false;
    const other = opposite(from);
    const target = rails[other];
    const crossing = canCross(rails);
    const midpoint =
      target && (origin.left + origin.right + target.left + target.right) / 4;
    const directedAcross =
      aim &&
      midpoint !== undefined &&
      (from === "left" ? aim.endX >= midpoint : aim.endX <= midpoint);
    const pets = [...this.pets.values()];
    const hasPet = (side: PetSide) =>
      pets.some(
        (pet) =>
          pet.spec.side === side &&
          !this.paused.has(pet.spec.id) &&
          catalog[pet.spec.type].speed,
      );
    const launchFrom =
      !crossing && target && !hasPet(from) && hasPet(other) ? other : from;
    const to =
      crossing && (aim ? directedAcross : hasPet(other)) ? other : launchFrom;
    const landing = rails[to]!;
    const ratio = (rail: Rail, x: number) =>
      clamp((x - rail.left - 6) / Math.max(1, rail.right - rail.left - 12));
    const ball: Ball = {
      from: launchFrom,
      to,
      elapsed: 0,
      start: aim ? ratio(origin, aim.startX) : from === "left" ? 0.2 : 0.8,
      end: aim
        ? ratio(launchFrom === from ? landing : origin, aim.endX)
        : to === "left"
          ? 0.25
          : 0.75,
      duration: launchFrom === to ? 630 : 970,
    };
    this.assignBallChaser(rails, ball);
    if (!ball.chaserId) return false;
    this.ball = ball;
    return true;
  }

  private isChasingBall(pet: MovingPet) {
    return this.ball?.chaserId === pet.spec.id;
  }

  private canFetch(pet: MovingPet | undefined, rails: Rails, ball: Ball) {
    return (
      !!pet &&
      !this.paused.has(pet.spec.id) &&
      !!catalog[pet.spec.type].speed &&
      !!rails[pet.spec.side] &&
      (pet.spec.side === ball.to || canCross(rails))
    );
  }

  private assignBallChaser(rails: Rails, ball: Ball) {
    const target = rails[ball.to]!;
    const landingX = horizontal(target, ball.end, 6);
    ball.chaserId = undefined;
    let bestTime = Infinity;
    for (const pet of this.pets.values()) {
      if (!this.canFetch(pet, rails, ball)) continue;
      const rail = rails[pet.spec.side]!;
      const surface = pet.upper ? (rail.upper ?? rail) : rail;
      const x = groundPoint(pet, surface).x;
      const speed = petWalkSpeed(pet.spec.type);
      const across = pet.spec.side !== ball.to;
      const crossingX = across
        ? horizontal(
            rail,
            innerEdge(pet.spec.side),
            spriteSizes[pet.spec.size] / 2,
          )
        : x;
      const entryX = across ? horizontal(target, innerEdge(ball.to), 6) : x;
      const travelTime =
        Math.abs(x - crossingX) / speed +
        (across ? clamp(Math.abs(entryX - crossingX) / 0.9, 650, 1750) : 0) +
        Math.abs(entryX - landingX) / (2 * speed);
      const waitingTime = pet.upper || pet.buttonHop || pet.edgeJump ? 700 : 0;
      const recentFetch = Math.max(0, 2200 - (this.now - pet.lastFetchAt) / 4);
      const time = travelTime + waitingTime + recentFetch;
      if (time >= bestTime) continue;
      ball.chaserId = pet.spec.id;
      bestTime = time;
    }
  }

  private setAction(pet: MovingPet, action: string, event?: SpecialEvent) {
    pet.action = action;
    pet.elapsed = 0;
    pet.patrolGoal = undefined;
    pet.special = undefined;
    pet.specialEvent = event;
    if (action.endsWith("left")) pet.facing = -1;
    if (action.endsWith("right")) pet.facing = 1;
  }

  private nextAction(pet: MovingPet, event?: SpecialEvent) {
    const definition = catalog[pet.spec.type];
    const options = definition.next[pet.action];
    const action =
      options?.[Math.floor(this.random() * options.length)] ?? definition.start;
    this.setAction(pet, action, event);
  }

  private forgetBall() {
    this.ball = undefined;
    for (const pet of this.pets.values()) {
      if (pet.action === "chase")
        this.setAction(pet, catalog[pet.spec.type].start);
    }
  }

  private railOccupants(
    pet: MovingPet,
    rail: Rail,
    side: PetSide,
    upper: boolean,
  ) {
    const occupants: { x: number; radius: number }[] = [];
    for (const other of this.pets.values()) {
      if (other === pet || other.buttonHop || this.paused.has(other.spec.id))
        continue;
      const radius = spriteSizes[other.spec.size] / 2;
      if (other.flight) {
        if (other.flight.to === side && other.flight.upper === upper)
          occupants.push({
            x: horizontal(
              rail,
              other.flight.balanceLanding ?? innerEdge(side),
              radius,
            ),
            radius,
          });
      } else if (
        other.spec.side === side &&
        Boolean(other.edgeJump?.upper ?? other.upper) === upper
      ) {
        const position = other.edgeJump?.position ?? other.position;
        occupants.push({ x: horizontal(rail, position, radius), radius });
        if (other.patrolGoal !== undefined)
          occupants.push({
            x: horizontal(rail, other.patrolGoal, radius),
            radius,
          });
      }
    }
    return occupants;
  }

  private hasLandingSpace(
    pet: MovingPet,
    rail: Rail,
    side: PetSide,
    upper: boolean,
    x: number,
  ) {
    const radius = spriteSizes[pet.spec.size] / 2;
    return this.railOccupants(pet, rail, side, upper).every(
      (other) => Math.abs(other.x - x) >= other.radius + radius + 8,
    );
  }

  private advanceSpecial(pet: MovingPet, surface: Rail) {
    const { type, color, size, side } = pet.spec;
    const special = catalog[type].special;
    if (!special) return false;
    if (pet.special) {
      if (this.now - pet.special.startedAt < pet.special.duration) return true;
      pet.special = undefined;
    }
    if (this.now < pet.nextSpecialAt) return false;

    const resting = isRest(pet.action) && pet.elapsed >= specialRestMs;
    const { trigger, pose = "gesture" } = special.actions[pet.nextSpecialIndex];
    if (trigger === "rest" || trigger === "patrol") {
      if (!resting || (trigger === "patrol" && pet.specialEvent !== trigger))
        return false;
    } else {
      const eventFinished =
        pet.specialEvent === trigger && pet.elapsed >= poseDuration(pet.action);
      const fallbackReady =
        resting && this.now >= pet.nextSpecialAt + specialFallbackMs;
      if (!eventFinished && !fallbackReady) return false;
    }
    if (special.needsSpace) {
      const width = spriteSizes[size];
      if (
        surface.right - surface.left < width * 2 + 16 ||
        !this.hasLandingSpace(
          pet,
          surface,
          side,
          !!pet.upper,
          groundPoint(pet, surface).x,
        )
      )
        return false;
    }

    const duration = petPoseDuration(type, color, pose);
    pet.nextSpecialIndex = (pet.nextSpecialIndex + 1) % special.actions.length;
    if (!duration) return false;
    pet.special = { pose, startedAt: this.now, duration };
    pet.specialEvent = undefined;
    pet.nextSpecialAt = this.now + specialCooldownMs;
    return true;
  }

  private planPatrol(pet: MovingPet, rail: Rail) {
    if (this.now < pet.nextPatrolCheck) return;
    pet.nextPatrolCheck = this.now + 650;
    const radius = spriteSizes[pet.spec.size] / 2;
    const x = horizontal(rail, pet.position, radius);
    const occupants = this.railOccupants(pet, rail, pet.spec.side, !!pet.upper);
    const clearanceAt = (point: number) =>
      occupants.reduce(
        (clearance, other) =>
          Math.min(
            clearance,
            Math.abs(point - other.x) - radius - other.radius,
          ),
        Infinity,
      );
    // Keep the current route until another pet or its reserved stop is nearby.
    if (
      pet.patrolGoal !== undefined &&
      clearanceAt(horizontal(rail, pet.patrolGoal, radius)) >= 8
    )
      return;
    pet.patrolGoal = undefined;
    const clearance = clearanceAt(x);
    if (clearance > 82) return;
    let bestScore = clearance;
    let goal: number | undefined;
    for (const direction of [pet.facing, -pet.facing]) {
      for (const distance of [40, 80, 135, 200]) {
        const candidate = railX(rail, x + distance * direction, radius);
        const travel = Math.abs(candidate - x);
        if (travel < 18) continue;
        const room = clearanceAt(candidate);
        if (room < Math.min(8, clearance + 8)) continue;
        const score =
          Math.min(room, 72) +
          (direction === pet.facing ? 14 : 0) -
          travel * 0.11;
        if (score <= bestScore) continue;
        bestScore = score;
        goal = candidate;
      }
    }
    if (goal === undefined) return;
    const moving = pet.action.startsWith("run") ? "run" : "walk";
    const action = `${moving}-${goal < x ? "left" : "right"}`;
    if (pet.action !== action) this.setAction(pet, action);
    pet.patrolGoal = railPosition(rail, goal, radius);
  }

  private canSteerPatrol(pet: MovingPet) {
    return (
      !this.paused.has(pet.spec.id) &&
      !!catalog[pet.spec.type].speed &&
      !pet.flight &&
      !pet.crossing &&
      !pet.buttonHop &&
      !pet.edgeJump &&
      !pet.returningToHeader &&
      !pet.special &&
      !wallHeights[pet.action] &&
      pet.action !== "land" &&
      pet.action !== "idle-with-ball" &&
      !this.isChasingBall(pet)
    );
  }

  private spacingGoals(rails: Rails) {
    const goals = new Map<MovingPet, number>();
    for (const side of ["left", "right"] as const) {
      const rail = rails[side];
      if (!rail) continue;
      for (const surface of [rail, rail.upper]) {
        if (!surface) continue;
        const occupants = [...this.pets.values()]
          .filter(
            (pet) =>
              pet.spec.side === side &&
              (pet.upper ? (rail.upper ?? rail) : rail) === surface &&
              this.canSteerPatrol(pet),
          )
          .map((pet) => ({
            pet,
            x: groundPoint(pet, surface).x,
            radius: spriteSizes[pet.spec.size] / 2,
          }))
          .sort(
            (a, b) => a.x - b.x || a.pet.spec.id.localeCompare(b.pet.spec.id),
          );
        for (let start = 0; start < occupants.length;) {
          let end = start + 1;
          let span = 0;
          while (end < occupants.length) {
            const before = occupants[end - 1];
            const after = occupants[end];
            const clearance = before.radius + after.radius;
            if (after.x - before.x >= clearance + patrolGap / 2) break;
            span += clearance + patrolGap;
            end++;
          }
          if (span) {
            const first = occupants[start];
            const last = occupants[end - 1];
            const min = surface.left + first.radius;
            const max = Math.max(min, surface.right - last.radius);
            const spread = Math.min(span, max - min);
            const settled = occupants
              .slice(start, end)
              .find(
                ({ pet }) => isRest(pet.action) && pet.elapsed >= specialRestMs,
              );
            let x = clamp((first.x + last.x - spread) / 2, min, max - spread);
            let othersCanYield = false;
            for (let i = start; i < end; i++) {
              const { pet, radius, x: current } = occupants[i];
              const goal = railPosition(surface, x, radius);
              if (Math.abs(goal - pet.position) > 0.0001) goals.set(pet, goal);
              if (
                settled &&
                pet !== settled.pet &&
                Math.abs(horizontal(surface, goal, radius) - settled.x) >
                  Math.abs(current - settled.x) + 1
              )
                othersCanYield = true;
              if (i + 1 < end)
                x +=
                  ((radius + occupants[i + 1].radius + patrolGap) * spread) /
                  span;
            }
            if (settled && othersCanYield) goals.delete(settled.pet);
          }
          start = end;
        }
      }
    }
    return goals;
  }

  private railLoads(): Record<PetSide, RailLoad> {
    const loads = {
      left: { count: 0, width: 0 },
      right: { count: 0, width: 0 },
    };
    for (const pet of this.pets.values()) {
      if (this.paused.has(pet.spec.id)) continue;
      const side =
        pet.flight?.to ??
        (pet.crossing ? opposite(pet.spec.side) : pet.spec.side);
      loads[side].count++;
      loads[side].width += petWidth(pet);
    }
    return loads;
  }

  private roomGained(
    pet: MovingPet,
    rails: Rails,
    loads: Record<PetSide, RailLoad>,
  ) {
    const side = pet.spec.side;
    const other = opposite(side);
    const here = railWidth(rails[side]!);
    const there = railWidth(rails[other]!);
    const before = loads[side].width / here - loads[other].width / there;
    const after = before - petWidth(pet) * (1 / here + 1 / there);
    return Math.abs(before) - Math.abs(after);
  }

  private canLandAcross(pet: MovingPet, rails: Rails) {
    const side = opposite(pet.spec.side);
    const rail = rails[side]!;
    const upper = !!(pet.upper && rail.upper);
    const surface = upper ? rail.upper! : rail;
    const landing = horizontal(
      surface,
      innerEdge(side),
      spriteSizes[pet.spec.size] / 2,
    );
    return this.hasLandingSpace(pet, surface, side, upper, landing);
  }

  private findBalanceLanding(pet: MovingPet, rails: Rails) {
    const side = opposite(pet.spec.side);
    const rail = rails[side]!;
    const upper = !!(pet.upper && rail.upper);
    const surface = upper ? rail.upper! : rail;
    const inset = spriteSizes[pet.spec.size] / 2;
    const start = horizontal(surface, innerEdge(side), inset);
    for (const distance of [0, 48, 96, 144]) {
      const position = railPosition(
        surface,
        start + (side === "left" ? -distance : distance),
        inset,
      );
      if (
        this.hasLandingSpace(
          pet,
          surface,
          side,
          upper,
          horizontal(surface, position, inset),
        )
      )
        return position;
    }
  }

  private balancePatrol(rails: Rails) {
    if (
      this.now < this.nextBalanceAt ||
      !canCross(rails) ||
      rails.right!.left - rails.left!.right > maxRoamGap
    )
      return;
    this.nextBalanceAt = this.now + balanceIntervalMs;
    if (
      this.ball ||
      [...this.pets.values()].some((pet) => pet.crossing || pet.flight)
    )
      return;
    const loads = this.railLoads();
    let candidate: { pet: MovingPet; landing: number } | undefined;
    let best = 0;
    for (const pet of this.pets.values()) {
      if (
        loads[pet.spec.side].count < 2 ||
        !this.canSteerPatrol(pet) ||
        this.now - pet.crossedAt < crossCooldownMs ||
        this.now < pet.nextCrossAttempt
      )
        continue;
      const gain = this.roomGained(pet, rails, loads);
      if (gain <= minBalanceGain) continue;
      const landing = this.findBalanceLanding(pet, rails);
      if (landing === undefined) continue;
      const side = pet.spec.side;
      const rail = rails[side]!;
      const distance =
        Math.abs(pet.position - innerEdge(side)) * (rail.right - rail.left);
      const score = gain / (1 + distance / 300);
      if (score <= best) continue;
      candidate = { pet, landing };
      best = score;
    }
    if (candidate && this.jump(candidate.pet.spec.id, rails))
      candidate.pet.balanceLanding = candidate.landing;
  }

  private restAfterPatrol(pet: MovingPet) {
    const definition = catalog[pet.spec.type];
    const idle = Object.hasOwn(definition.next, "sit-idle")
      ? "sit-idle"
      : definition.start;
    const stand = pet.facing < 0 ? "stand-left" : "stand-right";
    const rests =
      definition.next[idle]?.filter(
        (action) => action === "lie" || action === stand,
      ) ?? [];
    this.setAction(
      pet,
      rests[Math.floor(this.random() * (rests.length + 2))] ?? idle,
      "patrol",
    );
  }

  private buttonOccupied(key: object) {
    return [...this.pets.values()].some(
      ({ buttonHop }) =>
        buttonHop?.key === key &&
        !buttonHop.interrupted &&
        buttonHop.elapsed < perchEndMs,
    );
  }

  private maybeHopOnButton(pet: MovingPet, rail: Rail) {
    const size = spriteSizes[pet.spec.size];
    const x = horizontal(rail, pet.position, size / 2);
    const button = rail.buttons?.find(({ left, right, top }) => {
      if (rail.top - top < 12 || rail.top < size / 2 + 12) return false;
      return pet.facing === 1
        ? x >= left - 24 && x <= right
        : x <= right + 24 && x >= left;
    });
    if (!button || button.key === pet.approachedButton) {
      pet.approachedButton = button?.key;
      return false;
    }
    pet.approachedButton = button.key;
    if (
      this.now < pet.nextButtonHop ||
      this.buttonOccupied(button.key) ||
      this.random() >= 0.25
    )
      return false;
    pet.patrolGoal = undefined;
    pet.buttonHop = {
      key: button.key,
      elapsed: 0,
      perch: buttonPerch(button, rail, size),
    };
    pet.nextButtonHop = this.now + 5500;
    return true;
  }

  private nearestButton(
    rail: Rail,
    size: number,
    start: Point,
    previous?: object,
  ) {
    let nearest: ButtonHop | undefined;
    let nearestDistance = Infinity;
    for (const button of rail.buttons ?? []) {
      if (
        button.key === previous ||
        rail.top - button.top < 12 ||
        this.buttonOccupied(button.key)
      )
        continue;
      const perch = buttonPerch(button, rail, size, start.x);
      const dx = Math.abs(perch.x - start.x);
      const dy = Math.abs(perch.y - start.y);
      if (dx < 12 || dx > 96 || dy > 24) continue;
      const distance = Math.hypot(dx, dy);
      if (distance >= nearestDistance) continue;
      nearestDistance = distance;
      nearest = { key: button.key, elapsed: 0, perch, launch: start };
    }
    return nearest;
  }

  private startEdgeJump(
    pet: MovingPet,
    rail: Rail,
    upper: boolean,
    launch: Point,
  ) {
    const size = spriteSizes[pet.spec.size];
    const destination = upper ? rail.upper : rail;
    if (!destination) return false;
    const position = railPosition(destination, launch.x, size / 2);
    const landing = {
      x: horizontal(destination, position, size / 2),
      y: destination.top,
    };
    pet.buttonHop = undefined;
    pet.patrolGoal = undefined;
    pet.returningToHeader = false;
    pet.edgeJump = {
      upper,
      launch,
      landing,
      position,
      elapsed: 0,
      duration: clamp(560 + Math.abs(landing.x - launch.x) * 2, 560, 1600),
    };
    pet.nextButtonHop = this.now + 5000;
    return true;
  }

  private returnToHeader(
    pet: MovingPet,
    rail: Rail,
    surface: Rail,
    step: number,
  ) {
    const inset = spriteSizes[pet.spec.size] / 2;
    const x = groundPoint(pet, surface).x;
    const launch = railPosition(surface, railX(rail, x, inset), inset);
    if (this.walkTo(pet, launch, step))
      this.startEdgeJump(pet, rail, false, groundPoint(pet, surface));
    else pet.returningToHeader = true;
  }

  private walkTo(pet: MovingPet, goal: number, step: number) {
    const distance = goal - pet.position;
    if (Math.abs(distance) <= step) {
      pet.position = goal;
      return true;
    }
    pet.facing = distance < 0 ? -1 : 1;
    const action = pet.facing === -1 ? "walk-left" : "walk-right";
    if (pet.action !== action) this.setAction(pet, action);
    pet.position += pet.facing * step;
    return false;
  }

  private canRoamAcross(pet: MovingPet, rails: Rails, x: number) {
    if (
      !canCross(rails) ||
      this.isChasingBall(pet) ||
      this.now < pet.nextCrossAttempt ||
      this.now - pet.crossedAt < crossCooldownMs
    )
      return false;
    const left = rails.left!;
    const right = rails.right!;
    const side = opposite(pet.spec.side);
    const loads = this.railLoads();
    return (
      right.left - left.right <= maxRoamGap &&
      (pet.spec.side === "left"
        ? left.right - x <= 64
        : x - right.left <= 64) &&
      (!loads[side].count || this.roomGained(pet, rails, loads) >= 0) &&
      this.canLandAcross(pet, rails)
    );
  }

  private maybeCrossAtEdge(pet: MovingPet, rails: Rails, surface: Rail) {
    const inward = pet.spec.side === "left" ? 1 : -1;
    if (
      pet.facing !== inward ||
      !this.canRoamAcross(pet, rails, groundPoint(pet, surface).x)
    )
      return false;
    pet.nextCrossAttempt = this.now + 4500;
    return this.random() < 0.25 && this.jump(pet.spec.id, rails);
  }

  private maybeLeaveButton(
    pet: MovingPet,
    rail: Rail,
    hop: ButtonHop,
    start: Point,
    rails: Rails,
  ) {
    if (hop.launch || this.isChasingBall(pet) || pet.crossing) return false;
    const nearest = this.nearestButton(
      rail,
      spriteSizes[pet.spec.size],
      start,
      hop.key,
    );
    const crossChance = this.canRoamAcross(pet, rails, start.x) ? 0.2 : 0;
    if (!nearest && !rail.upper && !crossChance) return false;
    const choice = this.random() - crossChance;
    if (choice < 0) return this.jump(pet.spec.id, rails);
    if (
      rail.upper &&
      choice < 0.2 &&
      this.hasLandingSpace(
        pet,
        rail.upper,
        pet.spec.side,
        true,
        railX(rail.upper, start.x, spriteSizes[pet.spec.size] / 2),
      )
    )
      return this.startEdgeJump(pet, rail, true, start);
    if (!nearest || choice >= (rail.upper ? 0.45 : 0.25)) return false;
    pet.facing = nearest.perch.x < start.x ? -1 : 1;
    pet.buttonHop = nearest;
    return true;
  }

  private maybeChangeEdge(pet: MovingPet, rail: Rail, surface: Rail) {
    const size = spriteSizes[pet.spec.size];
    if (
      !rail.upper ||
      this.isChasingBall(pet) ||
      this.now < pet.nextButtonHop ||
      !catalog[pet.spec.type].speed ||
      this.random() >= 0.3
    )
      return false;
    const start = groundPoint(pet, surface);
    if (pet.upper) {
      if (Math.abs(railX(rail, start.x, size / 2) - start.x) > 1) {
        pet.returningToHeader = true;
        return true;
      }
      const nearby = this.nearestButton(rail, size, start);
      if (nearby && this.random() < 0.5) {
        pet.position = railPosition(rail, start.x, size / 2);
        pet.upper = false;
        pet.facing = nearby.perch.x < start.x ? -1 : 1;
        pet.buttonHop = nearby;
        pet.nextButtonHop = this.now + 5000;
        return true;
      }
    }
    const destination = pet.upper ? rail : rail.upper;
    return (
      this.hasLandingSpace(
        pet,
        destination,
        pet.spec.side,
        !pet.upper,
        railX(destination, start.x, size / 2),
      ) && this.startEdgeJump(pet, rail, !pet.upper, start)
    );
  }

  private advanceEdgeJump(
    pet: MovingPet,
    rail: Rail,
    jump: EdgeJump,
    delta: number,
  ) {
    const size = spriteSizes[pet.spec.size];
    const destination = jump.upper ? rail.upper : rail;
    if (!destination) {
      this.startEdgeJump(pet, rail, false, edgeFrame(jump, size));
      return;
    }
    jump.landing = {
      x: horizontal(destination, jump.position, size / 2),
      y: destination.top,
    };
    jump.elapsed += delta;
    if (jump.elapsed < jump.duration) return;
    pet.position = jump.position;
    pet.upper = jump.upper;
    pet.edgeJump = undefined;
    this.setAction(pet, "land", "land");
  }

  private advanceButtonHop(
    pet: MovingPet,
    rail: Rail,
    hop: ButtonHop,
    delta: number,
    rails: Rails,
  ) {
    if (!hop.interrupted) {
      const button = rail.buttons?.find(({ key }) => key === hop.key);
      const perch =
        button && rail.top - button.top >= 12
          ? buttonPerch(button, rail, spriteSizes[pet.spec.size], hop.launch?.x)
          : undefined;
      if (
        !perch ||
        this.isChasingBall(pet) ||
        Math.abs(perch.x - hop.perch.x) > 24 ||
        Math.abs(perch.y - hop.perch.y) > 12
      ) {
        const frame = buttonFrame(pet, rail, hop);
        if (
          frame.pose === "idle" &&
          this.maybeLeaveButton(
            pet,
            rail,
            hop,
            { x: frame.x, y: frame.y },
            rails,
          )
        )
          return;
        hop.interrupted = frame;
        hop.elapsed = 0;
      } else {
        hop.perch = perch;
        if (
          hop.elapsed < perchEndMs &&
          hop.elapsed + delta >= perchEndMs &&
          this.maybeLeaveButton(pet, rail, hop, perch, rails)
        )
          return;
      }
    }
    hop.elapsed += delta;
    if (hop.elapsed < (hop.interrupted ? jumpDownMs : buttonHopMs)) return;
    pet.position = buttonExit(pet, rail, hop);
    pet.buttonHop = undefined;
    if (
      catalog[pet.spec.type].special?.actions.some(
        ({ trigger }) => trigger === "land",
      )
    )
      this.setAction(pet, "land", "land");
  }

  advance(delta: number, rails: Rails) {
    this.now += delta;
    if (this.ball && !this.paused.has(this.ball.chaserId ?? "")) {
      this.ball.elapsed += delta;
      if (
        !rails[this.ball.from] ||
        !rails[this.ball.to] ||
        (this.ball.from !== this.ball.to && !canCross(rails))
      )
        this.forgetBall();
      else if (
        !this.canFetch(
          this.pets.get(this.ball.chaserId ?? ""),
          rails,
          this.ball,
        )
      ) {
        this.assignBallChaser(rails, this.ball);
        if (!this.ball.chaserId) this.forgetBall();
      }
    }

    const canTransfer = canCross(rails);
    this.balancePatrol(rails);
    const spacing = this.spacingGoals(rails);
    for (const pet of this.pets.values()) {
      if (this.paused.has(pet.spec.id)) continue;
      const rail = rails[pet.spec.side];
      if (!canTransfer) {
        pet.crossing = false;
        pet.balanceLanding = undefined;
      }
      if (pet.flight) {
        pet.flight.elapsed += delta;
        if (!canTransfer) pet.flight = undefined;
        else if (pet.flight.elapsed >= pet.flight.duration) {
          const { to, upper, balanceLanding } = pet.flight;
          pet.flight = undefined;
          pet.approachedButton = undefined;
          pet.spec = { ...pet.spec, side: to };
          pet.upper = upper && !!rails[to]?.upper;
          pet.position = balanceLanding ?? innerEdge(to);
          pet.crossedAt = this.now;
          this.setAction(pet, "land", "land");
          this.moved(pet.spec.id, to, this.checkpoint(pet));
        }
        continue;
      }
      if (!rail) {
        pet.buttonHop = undefined;
        pet.edgeJump = undefined;
        pet.approachedButton = undefined;
        pet.patrolGoal = undefined;
        pet.special = undefined;
        pet.specialEvent = undefined;
        continue;
      }
      if (pet.buttonHop) {
        this.advanceButtonHop(pet, rail, pet.buttonHop, delta, rails);
        continue;
      }
      if (pet.edgeJump) {
        this.advanceEdgeJump(pet, rail, pet.edgeJump, delta);
        continue;
      }
      pet.elapsed += delta;
      const definition = catalog[pet.spec.type];
      const size = spriteSizes[pet.spec.size];
      const inset = size / 2;
      if (!rail.upper) {
        if (pet.upper) {
          pet.patrolGoal = undefined;
          pet.special = undefined;
          pet.specialEvent = undefined;
        }
        pet.upper = false;
        pet.returningToHeader = false;
      }
      const surface = pet.upper ? (rail.upper ?? rail) : rail;
      const stride =
        (groundSpeed * delta) /
        Math.max(1, surface.right - surface.left - inset * 2);
      const step = definition.speed * stride;
      if (pet.crossing) {
        const target = rails[opposite(pet.spec.side)]!;
        this.advanceCrossing(pet, rail, surface, target, step || 3 * stride);
        continue;
      }
      const nearbyGoal = spacing.get(pet);
      if (nearbyGoal !== undefined && step) {
        pet.patrolGoal = undefined;
        pet.nextPatrolCheck = this.now + 300;
        this.walkTo(pet, nearbyGoal, step);
        continue;
      }
      const friend =
        pet.friendId && !this.paused.has(pet.friendId)
          ? this.pets.get(pet.friendId)
          : undefined;
      const ball = this.isChasingBall(pet) ? this.ball : undefined;
      if (step && pet.upper && pet.returningToHeader) {
        this.returnToHeader(pet, rail, surface, step);
        continue;
      }
      if (
        step &&
        !wallHeights[pet.action] &&
        (pet.special ||
          (pet.action !== "land" && pet.action !== "idle-with-ball"))
      ) {
        if (ball && pet.upper) {
          this.returnToHeader(pet, rail, surface, step);
          continue;
        }
        const following =
          friend &&
          ((friend.flight && friend.flight.balanceLanding === undefined) ||
            (!friend.edgeJump &&
              !friend.buttonHop &&
              friend.spec.side === pet.spec.side &&
              !!friend.upper === !!pet.upper &&
              friend.action.startsWith("run") &&
              Math.abs(
                groundPoint(friend, surface).x - groundPoint(pet, surface).x,
              ) < 170));
        const target =
          ball?.to ??
          (following ? (friend.flight?.to ?? friend.spec.side) : undefined);
        if (
          target &&
          target !== pet.spec.side &&
          this.now - pet.crossedAt > 1600 &&
          this.jump(pet.spec.id, rails)
        )
          continue;
        if (target === pet.spec.side) {
          const followX =
            friend &&
            groundPoint(friend, surface).x -
              friend.facing * (inset + spriteSizes[friend.spec.size] / 2 + 10);
          const goal = ball
            ? railPosition(surface, horizontal(surface, ball.end, 6), inset)
            : railPosition(
                surface,
                followX ?? groundPoint(pet, surface).x,
                inset,
              );
          const distance = goal - pet.position;
          if (
            ball &&
            ball.elapsed >= ball.duration &&
            Math.abs(distance) <= Math.max(0.025, step * 2)
          ) {
            this.forgetBall();
            pet.lastFetchAt = this.now;
            this.setAction(pet, "idle-with-ball", "catch");
            continue;
          }
          const action = ball ? "chase" : "chase-friend";
          if (pet.action !== action) this.setAction(pet, action);
          pet.facing = distance < 0 ? -1 : 1;
          pet.position = clamp(
            pet.position + clamp(distance, -step * 2, step * 2),
          );
          continue;
        }
      }
      if (pet.action === "chase-friend" || pet.action === "chase")
        this.setAction(pet, definition.start);
      if (ball) pet.special = undefined;
      else if (this.advanceSpecial(pet, surface)) continue;
      const walking = pet.action.startsWith("walk");
      const running = pet.action.startsWith("run");
      if ((walking || running) && step) {
        this.planPatrol(pet, surface);
        const direction = pet.action.endsWith("left") ? -1 : 1;
        pet.facing = direction;
        if (!ball && !pet.upper && this.maybeHopOnButton(pet, rail)) continue;
        const destination = pet.patrolGoal ?? (direction === 1 ? 1 : 0);
        const distance = Math.abs(destination - pet.position);
        const travel = step * (running ? 2 : 1);
        pet.position =
          distance <= travel ? destination : pet.position + direction * travel;
        if (
          pet.position === destination &&
          !this.maybeCrossAtEdge(pet, rails, surface) &&
          !this.maybeChangeEdge(pet, rail, surface)
        ) {
          if (pet.patrolGoal !== undefined) this.restAfterPatrol(pet);
          else this.nextAction(pet, "patrol");
        }
      } else if (
        pet.elapsed >= poseDuration(pet.action, pet.restDuration) &&
        !this.maybeChangeEdge(pet, rail, surface)
      )
        this.nextAction(pet);
    }
    this.meet(rails);
  }

  private meet(rails: Rails) {
    for (const [side, upper] of [
      ["left", false],
      ["left", true],
      ["right", false],
      ["right", true],
    ] as const) {
      const rail = upper ? rails[side]?.upper : rails[side];
      if (!rail) continue;
      const lonely = [...this.pets.values()]
        .filter(
          (pet) =>
            !this.paused.has(pet.spec.id) &&
            !pet.friendId &&
            !pet.flight &&
            !pet.buttonHop &&
            !pet.edgeJump &&
            !wallHeights[pet.action] &&
            pet.spec.side === side &&
            Boolean(pet.upper) === upper &&
            catalog[pet.spec.type].speed,
        )
        .sort((a, b) => a.position - b.position);
      for (let i = 1; i < lonely.length; i++) {
        const first = lonely[i - 1];
        const second = lonely[i];
        const inset = (pet: MovingPet) => spriteSizes[pet.spec.size] / 2;
        const x = (pet: MovingPet) =>
          horizontal(rail, pet.position, inset(pet));
        if (
          !first.friendId &&
          x(second) - x(first) < inset(first) + inset(second)
        ) {
          first.friendId = second.spec.id;
          second.friendId = first.spec.id;
          this.showBubble(first, "♥");
          this.showBubble(second, "♥");
        }
      }
    }
  }

  private checkpoint(pet: MovingPet): PetCheckpoint {
    return {
      position: pet.position,
      upper: pet.upper,
      facing: pet.facing,
      friendId: pet.friendId,
      action: pet.action,
    };
  }

  checkpoints() {
    return new Map(
      [...this.pets].map(([id, pet]) => [id, this.checkpoint(pet)]),
    );
  }

  petFrame(id: string, rails: Rails) {
    const pet = this.pets.get(id);
    const rail = pet && rails[pet.spec.side];
    if (!pet || !rail) return;
    const size = spriteSizes[pet.spec.size];
    const facing = pet.facing;
    const bubble = pet.bubbleUntil > this.now ? pet.bubble : "";
    if (pet.buttonHop) {
      return {
        ...buttonFrame(pet, rail, pet.buttonHop),
        size,
        facing,
        bubble,
        tilt: 0,
      };
    }
    if (pet.edgeJump) {
      return {
        ...edgeFrame(pet.edgeJump, size),
        size,
        facing,
        bubble,
        tilt: 0,
        pose: pet.edgeJump.upper ? "run" : "fall",
        animationPose: pet.edgeJump.upper ? "jump" : "fall",
        animationElapsed: pet.edgeJump.elapsed,
      };
    }
    const ground = pet.upper ? (rail.upper ?? rail) : rail;
    const start = groundPoint(pet, ground);
    const flight = pet.flight;
    const targetRail = flight && rails[flight.to];
    const target = flight?.upper
      ? (targetRail?.upper ?? targetRail)
      : targetRail;
    if (flight && target) {
      const progress = clamp(flight.elapsed / flight.duration);
      const land = {
        x: horizontal(
          target,
          flight.balanceLanding ?? innerEdge(flight.to),
          size / 2,
        ),
        y: target.top,
      };
      const height = clamp(Math.abs(land.x - flight.launch.x) / 8, 14, 32);
      return {
        ...arc(flight.launch, land, progress, height),
        size,
        facing,
        pose: "run",
        animationPose: "jump",
        animationElapsed: flight.elapsed,
        tilt: 0,
        bubble,
      };
    }
    if (pet.special) {
      const { pose, startedAt, duration } = pet.special;
      const elapsed = this.now - startedAt;
      const maxLift = catalog[pet.spec.type].special?.maxLift ?? 0;
      const lift =
        clamp(railHeight(ground) - size, 0, maxLift) *
        Math.sin(Math.PI * clamp(elapsed / duration));
      return {
        x: start.x,
        y: start.y - lift,
        size,
        facing,
        pose: "idle",
        animationPose: pose,
        animationElapsed: elapsed,
        tilt: 0,
        bubble,
      };
    }
    const height = clamp(railHeight(ground) - size - 2, 0, 24);
    const progress = clamp(pet.elapsed / poseDuration(pet.action));
    const altitude =
      pet.action === "climb-wall-left"
        ? progress
        : pet.action === "jump-down-left"
          ? 1 - progress
          : (wallHeights[pet.action] ?? 0);
    const tilt = pet.action === "climb-wall-left" ? 30 * facing : 0;
    const pose = poses[pet.action] ?? "idle";
    return {
      x: start.x,
      y: start.y - altitude * height,
      size,
      facing,
      pose,
      animationPose: pose,
      animationElapsed: pet.elapsed,
      tilt,
      bubble,
    };
  }

  ballFrame(rails: Rails) {
    const ball = this.ball;
    const from = ball && rails[ball.from];
    const to = ball && rails[ball.to];
    if (!ball || !from || !to) return;
    const launch = Math.min(15, railHeight(from) - 4);
    const start = { x: horizontal(from, ball.start, 6), y: from.top - launch };
    const end = { x: horizontal(to, ball.end, 6), y: to.top - 5 };
    const progress = clamp(ball.elapsed / ball.duration);
    return arc(
      start,
      end,
      progress,
      clamp(Math.min(railHeight(from) - launch, railHeight(to) - 5) - 4, 0, 43),
    );
  }
}
