import { PaddleOCR } from "@paddleocr/paddleocr-js";
import { filterChatScreenshot } from "./chat-screenshot";
import type { Screenshot } from "./template";

const modelDirectory = new URL("assets/vendor/overtime-ocr/", document.baseURI);
const detectionModel = "PP-OCRv6_tiny_det";
const recognitionModel = "PP-OCRv6_tiny_rec";

function initialize() {
  return PaddleOCR.create({
    worker: true,
    textDetectionModelName: detectionModel,
    textRecognitionModelName: recognitionModel,
    textDetectionModelAsset: {
      url: new URL(`${detectionModel}.tar`, modelDirectory).href,
    },
    textRecognitionModelAsset: {
      url: new URL(`${recognitionModel}.tar`, modelDirectory).href,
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
  onProgress?: (phase: "loading" | "recognizing") => void,
) {
  const task = queue.then(async () => {
    signal.throwIfAborted();
    if (!engine) onProgress?.("loading");
    engine ??= await initialize();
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
