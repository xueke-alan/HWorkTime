import { PaddleOCR } from "@paddleocr/paddleocr-js";
import { filterChatScreenshot } from "./chat-screenshot";
import type { Screenshot } from "./template";

const modelDirectory = new URL("assets/vendor/overtime-ocr/", document.baseURI);
const detectionModel = "PP-OCRv6_tiny_det";
const recognitionModel = "PP-OCRv6_tiny_rec";
const modelUrls = [detectionModel, recognitionModel].map(
  (name) => new URL(`${name}.tar`, modelDirectory),
);

type InitializationPhase = "downloading" | "loading";
export type OcrPhase = InitializationPhase | "recognizing";

async function readCachedModel(url: URL) {
  try {
    const response = await fetch(url, {
      cache: "only-if-cached",
      mode: "same-origin",
    });
    if (response.ok) return await response.blob();
  } catch {
    // An unreadable cache body can still be downloaded from the network.
  }
  return null;
}

async function downloadModel(url: URL) {
  const response = await fetch(url, { cache: "reload" });
  if (!response.ok)
    throw Error(`OCR model download failed: ${response.status}`);
  return response.blob();
}

async function initialize(onProgress: (phase: InitializationPhase) => void) {
  const cached = await Promise.all(modelUrls.map(readCachedModel));
  if (cached.includes(null)) onProgress("downloading");
  const models = await Promise.all(
    modelUrls.map((url, index) => cached[index] ?? downloadModel(url)),
  );
  onProgress("loading");
  // Keep using the verified model bytes while PaddleOCR initializes its worker.
  const urls = models.map((model) => URL.createObjectURL(model));
  try {
    return await createEngine(urls);
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url));
  }
}

function createEngine([detectionUrl, recognitionUrl]: string[]) {
  return PaddleOCR.create({
    worker: true,
    textDetectionModelName: detectionModel,
    textRecognitionModelName: recognitionModel,
    textDetectionModelAsset: {
      url: detectionUrl,
    },
    textRecognitionModelAsset: {
      url: recognitionUrl,
    },
    ortOptions: {
      backend: "wasm",
      numThreads: 1,
      wasmPaths: modelDirectory.href,
    },
  });
}

let enginePromise: ReturnType<typeof initialize> | undefined;
let initializationPhase: InitializationPhase | undefined;
let reportInitializationProgress:
  ((phase: InitializationPhase) => void) | undefined;
let queue = Promise.resolve();

export function warmOcr() {
  // The page owns initialization so replacing a screenshot can reuse it.
  return (enginePromise ??= initialize((phase) => {
    initializationPhase = phase;
    reportInitializationProgress?.(phase);
  })
    .finally(() => {
      initializationPhase = undefined;
    })
    .catch((error) => {
      enginePromise = undefined;
      throw error;
    }));
}

export function recognizeScreenshot(
  screenshot: Screenshot,
  signal: AbortSignal,
  onProgress?: (phase: OcrPhase) => void,
) {
  const task = queue.then(async () => {
    signal.throwIfAborted();
    let readyEngine;
    reportInitializationProgress = (phase) => {
      if (!signal.aborted) onProgress?.(phase);
    };
    try {
      if (initializationPhase)
        reportInitializationProgress(initializationPhase);
      readyEngine = await warmOcr();
    } finally {
      reportInitializationProgress = undefined;
    }
    signal.throwIfAborted();
    onProgress?.("recognizing");
    const image = new Blob([new Uint8Array(screenshot.bytes)], {
      type: "image/png",
    });
    try {
      const [result] = await readyEngine.predict(image);
      return filterChatScreenshot(result.items);
    } catch (error) {
      enginePromise = undefined;
      void readyEngine.dispose();
      throw error;
    }
  });
  queue = task.then(
    () => {},
    () => {},
  );
  return task;
}
