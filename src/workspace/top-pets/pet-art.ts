import type { PetKind } from "./pet-catalog";
import { petAtlases } from "./pet-atlases";
import { withTopPetAtlas } from "./pet-media";
import { columns, layouts as spriteLayouts } from "./sprite-catalog.json";

interface SpriteLayout {
  size: number;
  poses: Record<string, string | undefined> & { idle: string };
  clips: Record<string, { first: number; durations: number[] } | undefined>;
}

const layouts: SpriteLayout[] = spriteLayouts;
const atlases = new Map<string, HTMLImageElement>();
const painted = new WeakMap<
  HTMLCanvasElement,
  { url: string; index: number }
>();
const oneShot = new Set(["jump", "fall", "land", "gesture", "groom", "yawn"]);
const sheets = new WeakMap<HTMLCanvasElement, string>();
const playing = new WeakMap<
  HTMLCanvasElement,
  {
    type: PetKind;
    color: string;
    pose: string;
    displaySize: number;
    elapsed: number;
    running: boolean;
    animation: Animation;
  }
>();
const frameFallback = new WeakSet<HTMLCanvasElement>();
const contexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

function clearSpritePlayback(canvas: HTMLCanvasElement) {
  playing.get(canvas)?.animation.cancel();
  playing.delete(canvas);
  if (sheets.delete(canvas)) {
    canvas.style.width = "";
    canvas.style.height = "";
  }
}

function spriteContext(canvas: HTMLCanvasElement) {
  const cached = contexts.get(canvas);
  if (cached) return cached;
  const context = canvas.getContext("2d");
  if (!context) return;
  contexts.set(canvas, context);
  canvas.addEventListener("contextrestored", () => {
    // The canvas bitmap was cleared, even if the pose and frame stayed the same.
    painted.delete(canvas);
    clearSpritePlayback(canvas);
  });
  return context;
}

function spriteForPose(type: PetKind, color: string, pose: string) {
  const action = pose === "walk_fast" ? "walk" : pose;
  const { url, layout } = petAtlases[type][color];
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
    x: (index % columns) * size,
    y: Math.floor(index / columns) * size,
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
  const context = spriteContext(canvas);
  if (!context) return;
  context.clearRect(0, 0, size, size);
  context.drawImage(image, x, y, size, size, 0, 0, size, size);
  painted.set(canvas, { url, index });
  return true;
}

export function pausePetSprite(canvas: HTMLCanvasElement) {
  const track = playing.get(canvas);
  if (track?.running) {
    track.animation.pause();
    track.running = false;
  }
}

/** Pan a clipped atlas on the compositor so a busy UI frame doesn't hold the sprite pose. */
export function presentPetSprite(
  canvas: HTMLCanvasElement,
  type: PetKind,
  color: string,
  pose: string,
  elapsed: number,
  displaySize: number,
  running: boolean,
) {
  const track = playing.get(canvas);
  if (
    track?.type === type &&
    track.color === color &&
    track.pose === pose &&
    track.displaySize === displaySize &&
    elapsed >= track.elapsed
  ) {
    track.elapsed = elapsed;
    if (running && !track.running) {
      track.animation.currentTime = elapsed;
      track.animation.play();
      track.running = true;
    } else if (!running) pausePetSprite(canvas);
    return true;
  }

  if (typeof canvas.animate === "function" && !frameFallback.has(canvas)) {
    const { url, size, clip, idle } = spriteForPose(type, color, pose);
    const { first, durations } = clip ?? idle;
    if (durations.length > 1) {
      const image = loadPetAtlas(canvas, url);
      if (!image?.complete || !image.naturalWidth) return;
      const context = spriteContext(canvas);
      if (context && image.naturalHeight) {
        if (sheets.get(canvas) !== url) {
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          context.drawImage(image, 0, 0);
          sheets.set(canvas, url);
          painted.delete(canvas);
        }
        // Use the same pixel unit for each square frame, the viewport and the
        // translation. Percent sizes would depend on the button's grid tracks.
        canvas.style.width = `${(canvas.width * displaySize) / size}px`;
        canvas.style.height = `${(canvas.height * displaySize) / size}px`;
        const duration = clipDuration(durations);
        let time = 0;
        const poses = durations.map((ms, frame) => {
          const index = first + frame;
          const x = -(index % columns) * displaySize;
          const y = -Math.floor(index / columns) * displaySize;
          const keyframe = {
            offset: time / duration,
            transform: `translate(${x}px, ${y}px)`,
            easing: "steps(1, end)",
          };
          time += ms;
          return keyframe;
        });
        poses.push({ ...poses.at(-1)!, offset: 1 });
        try {
          const animation = canvas.animate(poses, {
            duration,
            iterations: oneShot.has(pose) ? 1 : Infinity,
            fill: "both",
          });
          track?.animation.cancel();
          animation.currentTime = elapsed;
          if (!running) animation.pause();
          playing.set(canvas, {
            type,
            color,
            pose,
            displaySize,
            elapsed,
            running,
            animation,
          });
          return true;
        } catch {
          frameFallback.add(canvas);
        }
      }
    }
  }

  clearSpritePlayback(canvas);
  return paintPetSprite(canvas, petSpriteFrame(type, color, pose, elapsed));
}
