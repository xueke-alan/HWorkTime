import type { PetKind } from "./pet-catalog";
import { withTopPetAtlas } from "./pet-media";
import sprites from "./sprite-catalog.json";

interface Atlas {
  url: string;
  layout: number;
}

interface SpriteLayout {
  size: number;
  poses: Record<string, string | undefined> & { idle: string };
  clips: Record<string, { first: number; durations: number[] } | undefined>;
}

const pets: Record<string, { variants: Record<string, Atlas> }> = sprites.pets;
const layouts: SpriteLayout[] = sprites.layouts;
const atlases = new Map<string, HTMLImageElement>();
const painted = new WeakMap<
  HTMLCanvasElement,
  { url: string; index: number }
>();
const extraCatPoses = new Map([
  ["idle", "idle"],
  ["groom", "gesture"],
  ["yawn", "lie"],
]);
const oneShot = new Set(["jump", "fall", "land", "gesture", "groom", "yawn"]);

function spriteForPose(type: PetKind, color: string, pose: string) {
  const extraPose = type === "cat" ? extraCatPoses.get(pose) : undefined;
  const extra = extraPose ? pets["cat-extra"].variants[color] : undefined;
  const action = (extra && extraPose) ?? (pose === "walk_fast" ? "walk" : pose);
  const { url, layout } = extra ?? pets[type].variants[color];
  const { size, poses, clips } = layouts[layout];
  const clip = clips[poses[action] ?? ""];
  return { url, size, clip, idle: clips[poses.idle]! };
}

function clipDuration(durations: number[]) {
  return durations.reduce((sum, ms) => sum + ms, 0);
}

export function petSpriteFrame(
  type: PetKind,
  color: string,
  pose: string,
  elapsed = 0,
) {
  const { url, size, clip, idle } = spriteForPose(type, color, pose);
  const { first, durations } = clip ?? idle;
  let time = oneShot.has(pose) ? elapsed : elapsed % clipDuration(durations);
  let frame = 0;
  while (frame < durations.length - 1 && time >= durations[frame]) {
    time -= durations[frame];
    frame++;
  }
  const index = first + frame;
  return {
    url,
    size,
    index,
    x: (index % sprites.columns) * size,
    y: Math.floor(index / sprites.columns) * size,
  };
}

export function petPoseDuration(type: PetKind, color: string, pose: string) {
  const { clip } = spriteForPose(type, color, pose);
  return clip ? clipDuration(clip.durations) : 0;
}

export function loadPetAtlas(canvas: HTMLCanvasElement, url: string) {
  const cached = atlases.get(url);
  if (cached) return cached;
  const ViewImage = canvas.ownerDocument.defaultView?.Image;
  if (!ViewImage) return;
  const image = new ViewImage();
  atlases.set(url, image);
  const view = canvas.ownerDocument.defaultView;
  if (/^https?:$/.test(view?.location?.protocol ?? "")) {
    withTopPetAtlas(url, (blob) => {
      const source = URL.createObjectURL(blob);
      const release = () => {
        image.removeEventListener("load", release);
        image.removeEventListener("error", release);
        URL.revokeObjectURL(source);
      };
      image.addEventListener("load", release);
      image.addEventListener("error", release);
      image.src = source;
    });
  } else image.src = url;
  return image;
}

export function paintPetSprite(
  canvas: HTMLCanvasElement,
  frame: ReturnType<typeof petSpriteFrame>,
) {
  const { url, index, x, y, size } = frame;
  const last = painted.get(canvas);
  if (last?.url === url && last.index === index) return true;
  const image = loadPetAtlas(canvas, url);
  if (!image?.complete || !image.naturalWidth) return;
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, size, size);
  context.drawImage(image, x, y, size, size, 0, 0, size, size);
  painted.set(canvas, { url, index });
  return true;
}
