import { RuntimeLoader } from "@rive-app/canvas";
import type { LinearAnimationInstance } from "@rive-app/canvas/rive_advanced.mjs";
import { drawTrophyTitle } from "./trophy-title";
import { createGoldTrophyRibbons } from "./gold-trophy-ribbons";

function drawMetalSweep(
  context: CanvasRenderingContext2D,
  tier: string,
  width: number,
  height: number,
  phase: number,
) {
  const progress = (phase - 0.55) / 0.9;
  if (progress <= 0 || progress >= 1) return;

  // Project the canvas corners onto the diagonal gradient axis.
  const slope = 0.42;
  const reach = width + height * slope;
  const halfWidth = width * 0.16;
  const center = progress * (reach + 2 * halfWidth) - halfWidth;
  const start = (center - halfWidth) / (1 + slope * slope);
  const end = (center + halfWidth) / (1 + slope * slope);
  const tint = tier === "gold" ? "#fff2bf" : "#edf7ff";
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  // The Rive pixels mask the band. The lettering is painted afterwards.
  context.globalCompositeOperation = "source-atop";
  const band = context.createLinearGradient(
    start,
    start * slope,
    end,
    end * slope,
  );
  band.addColorStop(0, tint + "00");
  band.addColorStop(0.3, tint + "28");
  band.addColorStop(0.49, tint + "ad");
  band.addColorStop(0.59, tint + "68");
  band.addColorStop(1, tint + "00");
  context.fillStyle = band;
  context.fillRect(0, 0, width, height);
  context.restore();
}

const base = () => new URL("assets/vendor/rive-trophy/", document.baseURI);
let fileData: Promise<void> | undefined;
const resources = new Map<string, Promise<Uint8Array>>();
async function bytes(name: string) {
  let task = resources.get(name);
  if (!task) {
    task = (async () => {
      if (location.protocol === "file:") {
        fileData ??= WorkTimeApp.services.assets
          .script("assets/vendor/rive-trophy/file-data.js")
          .catch((error) => {
            fileData = undefined;
            throw error;
          });
        await fileData;
        return Uint8Array.from(
          atob(WorkTimeApp.data.trophyRive![name]),
          (char) => char.charCodeAt(0),
        );
      }
      const response = await fetch(new URL(name, base()));
      if (!response.ok) throw Error("Cannot load trophy resource: " + name);
      return new Uint8Array(await response.arrayBuffer());
    })();
    resources.set(name, task);
    void task.catch(() => resources.delete(name));
  }
  return task;
}
let runtimeTask: ReturnType<typeof RuntimeLoader.awaitInstance> | undefined;
async function runtime() {
  runtimeTask ??= (async () => {
    RuntimeLoader.setWasmBinary(
      (await bytes("rive.wasm")).buffer as ArrayBuffer,
    );
    return RuntimeLoader.awaitInstance();
  })().catch((error) => {
    runtimeTask = undefined;
    throw error;
  });
  return runtimeTask;
}

export async function createTrophyPlayer(
  canvas: HTMLCanvasElement,
  tier: string,
  valid: () => boolean,
) {
  const [rive, data] = await Promise.all([runtime(), bytes(tier + ".riv")]);
  if (!valid()) return null;
  const file = await rive.load(data, undefined, false);
  if (!valid()) {
    file.unref();
    return null;
  }
  let artboard = file.defaultArtboard();
  const renderer = rive.makeRenderer(canvas);
  let idle = new rive.LinearAnimationInstance(
    artboard.animationByName("Idle"),
    artboard,
  );
  // Sample the completed pose once. The rays stay at this target while the
  // cup bounces and the canvas framing changes during the celebration.
  const targetTimeline = artboard.animationByName("Click") as ReturnType<
    typeof artboard.animationByName
  > & { duration: number; fps: number };
  const targetPose = new rive.LinearAnimationInstance(targetTimeline, artboard);
  targetPose.time = targetTimeline.duration / targetTimeline.fps;
  targetPose.apply(1);
  artboard.advance(0);
  const targetCup = artboard.node("Trophy").worldTransform();
  const targetBody = {
    x: targetCup.tx - 365 * targetCup.yx,
    y: targetCup.ty - 365 * targetCup.yy,
  };
  targetCup.delete();
  targetPose.delete();
  const artwork = canvas.parentElement;
  const item =
    tier === "gold"
      ? canvas.closest<HTMLElement>(".game-menu-trophy-item")
      : null;
  const ribbons = item ? createGoldTrophyRibbons(item) : null;
  let raysVisible = false;
  function showRays(visible: boolean) {
    if (raysVisible === visible) return;
    raysVisible = visible;
    if (visible) {
      artwork?.setAttribute("data-rays-visible", "true");
      ribbons?.start();
    } else {
      artwork?.removeAttribute("data-rays-visible");
      ribbons?.stop();
    }
  }
  let animation: LinearAnimationInstance | null = null;
  let shine: LinearAnimationInstance | null = null;
  let shineDuration = 0;
  let shineElapsed = 0;
  const shineInterval = tier === "silver" ? 4 : 2;
  let frame: number | null = null,
    lastTime = 0,
    elapsed = 0,
    duration = 0,
    disposed = false,
    celebrating = false;
  function reset(preserveRays = false) {
    if (frame !== null) rive.cancelAnimationFrame(frame);
    frame = null;
    animation?.delete();
    animation = null;
    shine?.delete();
    shine = null;
    celebrating = false;
    if (!preserveRays) {
      showRays(false);
      shineElapsed = 0;
    }
    // Some original click keys are not keyed in Idle. A fresh instance keeps
    // particle visibility and transforms from leaking into the resting pose.
    idle.delete();
    artboard.delete();
    artboard = file.defaultArtboard();
    idle = new rive.LinearAnimationInstance(
      artboard.animationByName("Idle"),
      artboard,
    );
    idle.time = 0;
    idle.apply(1);
    artboard.advance(0);
  }
  function applyShine() {
    if (!shine) return;
    // Shine also keys the cup scale. Keep Click's squash and stretch while
    // reusing the original glint keys, which Click would otherwise hide.
    const cup = artboard.node("Trophy");
    const scaleX = cup.scaleX,
      scaleY = cup.scaleY;
    // Silver rests for two seconds between the original two-second flashes.
    shine.time =
      (Math.min(shineElapsed % shineInterval, 2) / 2) * shineDuration;
    shine.apply(1);
    cup.scaleX = scaleX;
    cup.scaleY = scaleY;
  }
  function draw() {
    if (disposed) return;
    // FLIP scales the parent during expansion. Its visual bounds can still
    // be thumbnail-sized when ResizeObserver fires, and transform changes
    // do not fire another resize. Rasterize at the untransformed layout size.
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    renderer.clear();
    renderer.save();
    // Reveal the lettering while trimming unused headroom so the trophy
    // occupies more of its canvas without clipping the title or the base.
    const progress = celebrating ? Math.max(0, Math.min(1, elapsed / 0.2)) : 0;
    const framing = progress * progress * (3 - 2 * progress);
    const minY = 230 - 140 * framing;
    const panel = canvas.closest<HTMLElement>(".game-menu-detail");
    if (
      panel &&
      canvas.closest('.game-menu-trophy-item[data-expanded="true"]')
    ) {
      // Retain the palette and rotation speed while the background fades out.
      if (panel.dataset.trophyRayTier !== tier)
        panel.dataset.trophyRayTier = tier;
      // Use the completed framing and layout coordinates, independent of
      // the button's temporary FLIP scale and the moving animation pose.
      let left = 0,
        top = 0,
        element: HTMLElement | null = canvas;
      while (element && element !== panel) {
        left += element.offsetLeft;
        top += element.offsetTop;
        element = element.offsetParent as HTMLElement | null;
      }
      const scale = Math.min(
        canvas.clientWidth / 590,
        canvas.clientHeight / (817 - 90),
      );
      const x =
        left + (canvas.clientWidth - 590 * scale) / 2 + targetBody.x * scale;
      const y =
        top +
        (canvas.clientHeight - (817 - 90) * scale) / 2 +
        (targetBody.y - 90) * scale;
      panel.style.setProperty("--trophy-ray-x", `${x}px`);
      panel.style.setProperty("--trophy-ray-y", `${y}px`);
    }
    const title = artboard.node("Winner!");
    const titleScaleX = title.scaleX;
    showRays(celebrating && (raysVisible || Math.abs(titleScaleX) > 0.001));
    const world = title.worldTransform();
    const titleMatrix = {
      xx: world.xx,
      xy: world.xy,
      yx: world.yx,
      yy: world.yy,
      tx: world.tx,
      ty: world.ty,
    };
    world.delete();
    title.scaleX = 0;
    artboard.advance(0);
    renderer.align(
      rive.Fit.contain,
      rive.Alignment.center,
      { minX: 0, minY: 0, maxX: width, maxY: height },
      { minX: 0, minY, maxX: 590, maxY: 817 },
    );
    artboard.draw(renderer);
    renderer.restore();
    rive.resolveAnimationFrame();
    title.scaleX = titleScaleX;
    artboard.advance(0);
    if (celebrating) {
      const context = canvas.getContext("2d");
      if (context) {
        if (shine)
          drawMetalSweep(
            context,
            tier,
            width,
            height,
            shineElapsed % shineInterval,
          );
        drawTrophyTitle(context, tier, titleMatrix, { width, height, minY });
      }
    }
  }
  function tick(time: number) {
    frame = null;
    if (disposed || !animation) return;
    const step = lastTime ? Math.max(0, (time - lastTime) / 1000) : 0;
    const delta = Math.min(step, 0.05);
    lastTime = time;
    elapsed += delta;
    shineElapsed += step;
    // The celebration holds its last pose while the independent Shine loops.
    animation.time = Math.min(elapsed, duration);
    animation.apply(1);
    applyShine();
    artboard.advance(delta);
    draw();
    if (elapsed < duration || (celebrating && shine))
      frame = rive.requestAnimationFrame(tick);
    else if (!celebrating) {
      reset();
      draw();
    }
  }
  function play(name: "UpScale + Shine" | "Click") {
    if (disposed) return;
    // Replaying the title keeps the background, ribbons and Shine phase.
    reset(name === "Click" && celebrating);
    celebrating = name === "Click";
    // The runtime exposes these timeline fields; its current declaration
    // incorrectly places them on LinearAnimationInstance instead.
    const timeline = artboard.animationByName(name) as ReturnType<
      typeof artboard.animationByName
    > & { duration: number; fps: number };
    animation = new rive.LinearAnimationInstance(timeline, artboard);
    if (celebrating && tier !== "bronze") {
      const shineTimeline = artboard.animationByName(
        "Shine",
      ) as typeof timeline;
      shineDuration = shineTimeline.duration / shineTimeline.fps;
      shine = new rive.LinearAnimationInstance(shineTimeline, artboard);
    }
    elapsed = lastTime = 0;
    duration = Math.min(4, timeline.duration / timeline.fps);
    animation.apply(1);
    applyShine();
    artboard.advance(0);
    draw();
    if (!document.hidden) frame = rive.requestAnimationFrame(tick);
  }
  reset();
  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  window.addEventListener("resize", draw);
  function visibility() {
    if (document.hidden) {
      if (celebrating && animation) {
        if (frame !== null) rive.cancelAnimationFrame(frame);
        frame = null;
        elapsed = Math.max(elapsed, duration);
        animation.time = duration;
        animation.apply(1);
        applyShine();
        artboard.advance(0);
      } else reset();
      draw();
    } else if (
      celebrating &&
      animation &&
      (elapsed < duration || shine) &&
      frame === null
    ) {
      lastTime = 0;
      frame = rive.requestAnimationFrame(tick);
    }
  }
  document.addEventListener("visibilitychange", visibility);
  return {
    play,
    stop() {
      reset();
      draw();
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("resize", draw);
      document.removeEventListener("visibilitychange", visibility);
      reset();
      ribbons?.dispose();
      idle.delete();
      renderer.delete();
      artboard.delete();
      file.unref();
    },
  };
}
