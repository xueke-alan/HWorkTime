import {
  readClipboardScreenshot,
  sameScreenshotPixels,
  screenshotDigest,
  type ScreenshotSource,
} from "./image";
import type { OcrPhase, recognizeScreenshot } from "./ocr";

type OcrResult = Awaited<ReturnType<typeof recognizeScreenshot>>;
type Progress = (phase: OcrPhase) => void;

interface ClipboardCandidate {
  image: ScreenshotSource;
  digest: string;
  request: AbortController;
  result: Promise<OcrResult | undefined>;
  phase?: OcrPhase;
  onProgress?: Progress;
}

export function watchClipboardOcr(
  canRead: () => boolean,
  recognize: (
    image: ScreenshotSource,
    signal: AbortSignal,
    onProgress: Progress,
  ) => Promise<OcrResult>,
) {
  if (
    !globalThis.isSecureContext ||
    !navigator.clipboard?.read ||
    !crypto.subtle
  )
    return;

  let candidate: ClipboardCandidate | undefined;
  let readGeneration = 0;
  let wasFocused = false;
  const focused = () => !document.hidden && document.hasFocus();

  function discard() {
    candidate?.request.abort();
    candidate = undefined;
  }

  async function read(generation: number) {
    const valid = () => generation === readGeneration && focused() && canRead();
    try {
      const image = await readClipboardScreenshot(valid);
      if (image && valid()) {
        const digest = await screenshotDigest(image.file);
        if (!valid() || candidate?.digest === digest) return;
        discard();
        const request = new AbortController();
        const next: ClipboardCandidate = {
          image,
          digest,
          request,
          result: Promise.resolve()
            .then(() => {
              request.signal.throwIfAborted();
              return recognize(image, request.signal, (phase) => {
                if (request.signal.aborted) return;
                next.phase = phase;
                next.onProgress?.(phase);
              });
            })
            .catch(() => undefined),
        };
        candidate = next;
        void next.result.then((result) => {
          if (!result && candidate === next) discard();
        });
        return;
      }
    } catch {
      // The normal paste and file inputs handle unreadable clipboard images.
    }
    if (valid()) discard();
  }

  function syncFocus() {
    const active = focused();
    if (active === wasFocused) return;
    wasFocused = active;
    const generation = ++readGeneration;
    if (active && canRead()) void read(generation);
  }

  function onBlur() {
    wasFocused = false;
    readGeneration++;
  }

  window.addEventListener("focus", syncFocus);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", syncFocus);
  syncFocus();

  return {
    invalidateRead() {
      readGeneration++;
    },
    take() {
      const selected = candidate;
      candidate = undefined;
      if (!selected) return;
      return {
        reuse(
          image: ScreenshotSource,
          signal: AbortSignal,
          onProgress: Progress,
        ) {
          return reuseClipboardOcr(selected, image, signal, onProgress);
        },
        cancel() {
          selected.onProgress = undefined;
          selected.request.abort();
        },
      };
    },
    dispose() {
      readGeneration++;
      discard();
      window.removeEventListener("focus", syncFocus);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", syncFocus);
    },
  };
}

async function reuseClipboardOcr(
  candidate: ClipboardCandidate,
  image: ScreenshotSource,
  signal: AbortSignal,
  onProgress: Progress,
) {
  try {
    const digest = await screenshotDigest(image.file);
    signal.throwIfAborted();
    if (
      digest !== candidate.digest &&
      !(await sameScreenshotPixels(candidate.image, image, signal))
    )
      return;
    signal.throwIfAborted();
    candidate.onProgress = onProgress;
    if (candidate.phase) onProgress(candidate.phase);
    return await candidate.result;
  } catch {
    // A comparison failure is a cache miss.
  } finally {
    candidate.onProgress = undefined;
    candidate.request.abort();
  }
}
