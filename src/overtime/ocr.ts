import { PaddleOCR } from "@paddleocr/paddleocr-js";
import { filterChatScreenshot } from "./chat-screenshot";
import type { Screenshot } from "./template";

const modelDirectory = new URL("assets/vendor/overtime-ocr/", document.baseURI);
const detectionModel = "PP-OCRv6_tiny_det";
const recognitionModel = "PP-OCRv6_tiny_rec";
const modelUrls = [detectionModel, recognitionModel].map(
  (name) => new URL(`${name}.tar`, modelDirectory),
);

export type OcrPhase = "downloading" | "loading" | "recognizing";

async function readCachedModel(url: URL, signal: AbortSignal) {
  try {
    const response = await fetch(url, {
      cache: "only-if-cached",
      mode: "same-origin",
      signal,
    });
    if (response.ok) return await response.blob();
  } catch {
    signal.throwIfAborted();
    // A canceled or unreadable cache body is handled before a network retry.
  }
  return null;
}

async function downloadModel(url: URL, signal: AbortSignal) {
  const response = await fetch(url, { cache: "reload", signal });
  if (!response.ok)
    throw Error(`OCR model download failed: ${response.status}`);
  return response.blob();
}

async function initialize(
  signal: AbortSignal,
  onProgress?: (phase: OcrPhase) => void,
) {
  const urlsForRead = modelUrls.map(
    (url) => WorkTimeApp.services.resources?.modelUrl(url) ?? url,
  );
  const cached = await Promise.all(
    urlsForRead.map((url) => readCachedModel(url, signal)),
  );
  signal.throwIfAborted();
  if (cached.includes(null)) onProgress?.("downloading");
  const models = await Promise.all(
    urlsForRead.map((url, index) => {
      if (cached[index]) return cached[index];
      if (url.searchParams.get("source") === "local")
        throw Error("Local OCR model unavailable");
      return downloadModel(url, signal);
    }),
  );
  signal.throwIfAborted();
  onProgress?.("loading");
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

let engine: Awaited<ReturnType<typeof initialize>> | undefined;
let queue = Promise.resolve();

export function recognizeScreenshot(
  screenshot: Screenshot,
  signal: AbortSignal,
  onProgress?: (phase: OcrPhase) => void,
) {
  const task = queue.then(async () => {
    signal.throwIfAborted();
    engine ??= await initialize(signal, onProgress);
    signal.throwIfAborted();
    onProgress?.("recognizing");
    const image = new Blob([new Uint8Array(screenshot.bytes)], {
      type: "image/png",
    });
    try {
      const [result] = await engine.predict(image);
      return filterChatScreenshot(result.items);
    } catch (error) {
      void engine.dispose();
      engine = undefined;
      throw error;
    }
  });
  queue = task.then(
    () => {},
    () => {},
  );
  return task;
}
