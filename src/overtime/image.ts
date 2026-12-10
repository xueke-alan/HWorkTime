import type { Screenshot } from "./template";

export interface ScreenshotSource {
  file: File;
  width: number;
  height: number;
  preparePng(): Promise<Screenshot>;
}

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const screenshotType = /^image\/(png|jpeg|webp)$/;

async function encodePng(
  image: HTMLImageElement,
  width: number,
  height: number,
) {
  // Leave a rendering opportunity for the original preview before drawing.
  await new Promise<void>((resolve) => {
    if (document.hidden) setTimeout(resolve);
    else requestAnimationFrame(() => setTimeout(resolve));
  });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw Error("invalidImage");
  context.drawImage(image, 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("invalidImage"))),
      "image/png",
    ),
  );
}

export async function readScreenshot(file: File): Promise<ScreenshotSource> {
  if (!screenshotType.test(file.type) || file.size > 20 * 1024 * 1024)
    throw Error("invalidImage");
  const isPng = file.type === "image/png";
  if (isPng) {
    const header = new Uint8Array(
      await file.slice(0, pngSignature.length).arrayBuffer(),
    );
    if (!pngSignature.every((byte, index) => header[index] === byte))
      throw Error("invalidImage");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth,
      height = image.naturalHeight;
    if (!width || !height || width * height > 40000000)
      throw Error("invalidImage");
    let decoded = isPng ? null : image;
    let prepared: Promise<Screenshot> | undefined;
    return {
      file,
      width,
      height,
      preparePng() {
        // OCR and export share the same conversion, even across form reopens.
        return (prepared ??= (
          decoded ? encodePng(decoded, width, height) : Promise.resolve(file)
        )
          .then(async (blob) => {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            decoded = null;
            return { bytes, width, height };
          })
          .catch((error) => {
            prepared = undefined;
            throw error;
          }));
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readClipboardScreenshot(valid: () => boolean) {
  const clipboard = navigator.clipboard;
  if (
    !clipboard?.read ||
    (await WorkTimeApp.services.clipboard.readPermission(navigator)) !==
      "granted" ||
    !valid()
  )
    return;
  const items = await clipboard.read();
  if (!valid()) return;
  for (const item of items) {
    const type = item.types.find((value) => screenshotType.test(value));
    if (!type) continue;
    const blob = await item.getType(type);
    if (valid()) return readScreenshot(new File([blob], "clipboard", { type }));
    return;
  }
}

export async function screenshotDigest(file: Blob) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function sameScreenshotPixels(
  first: ScreenshotSource,
  second: ScreenshotSource,
  signal: AbortSignal,
) {
  const { width, height } = first;
  if (width !== second.width || height !== second.height) return false;
  const a = await createImageBitmap(first.file);
  let b: ImageBitmap | undefined;
  try {
    signal.throwIfAborted();
    b = await createImageBitmap(second.file);
    signal.throwIfAborted();
    // Compare tiles to bound the size of the canvas and the pixel buffers.
    const tileSize = 512;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(width, tileSize);
    canvas.height = Math.min(height, tileSize);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return false;
    context.globalCompositeOperation = "copy";
    for (let y = 0; y < height; y += tileSize) {
      for (let x = 0; x < width; x += tileSize) {
        const w = Math.min(tileSize, width - x);
        const h = Math.min(tileSize, height - y);
        context.drawImage(a, x, y, w, h, 0, 0, w, h);
        const firstPixels = context.getImageData(0, 0, w, h).data;
        context.drawImage(b, x, y, w, h, 0, 0, w, h);
        const secondPixels = context.getImageData(0, 0, w, h).data;
        const firstWords = new Uint32Array(firstPixels.buffer);
        const secondWords = new Uint32Array(secondPixels.buffer);
        for (let i = 0; i < firstWords.length; i++) {
          if (firstWords[i] !== secondWords[i]) return false;
        }
      }
      if (y + tileSize < height) {
        await new Promise<void>((resolve) => setTimeout(resolve));
        signal.throwIfAborted();
      }
    }
    return true;
  } finally {
    a.close();
    b?.close();
  }
}

export function pastedImage(data: DataTransfer) {
  for (const item of Array.from(data.items))
    if (item.kind === "file" && item.type.startsWith("image/"))
      return item.getAsFile();
  return null;
}
