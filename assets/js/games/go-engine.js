"use strict";
WorkTimeApp.games.createGoEngine = function () {
  const paths = WorkTimeApp.games.goAssets;
  let worker,
    urls,
    pending,
    generation = 0;
  const blobs = new Set();
  async function resources(token) {
    const result = {};
    if (location.protocol !== "file:") {
      for (const [key, path] of Object.entries(paths)) {
        const url = new URL(path, document.baseURI);
        const version = WorkTimeApp.data.assetVersions?.[path];
        if (version) url.searchParams.set("v", version);
        result[key] = url.href;
      }
    } else {
      await WorkTimeApp.services.assets.script(
        "assets/vendor/katago/file-engine.js",
      );
      for (const [key, packed] of Object.entries(
        WorkTimeApp.games.goFileResources,
      )) {
        const compressed = Uint8Array.from(atob(packed), (char) =>
          char.charCodeAt(0),
        );
        const stream = new Blob([compressed])
          .stream()
          .pipeThrough(new DecompressionStream("gzip"));
        const blob = new Blob([await new Response(stream).arrayBuffer()], {
          type:
            key === "model" || key === "wasm"
              ? "application/octet-stream"
              : "text/javascript",
        });
        if (token !== generation) throw Error("Cancelled");
        result[key] = URL.createObjectURL(blob);
        blobs.add(result[key]);
      }
    }
    return result;
  }
  function cancel() {
    generation++;
    worker?.terminate();
    worker = urls = null;
    for (const url of blobs) URL.revokeObjectURL(url);
    blobs.clear();
    pending?.reject(Error("Cancelled"));
    pending = null;
  }
  async function request(state, difficulty) {
    const token = generation;
    if (!worker) {
      const loaded = await resources(token);
      if (token !== generation) throw Error("Cancelled");
      urls = loaded;
      worker = new Worker(urls.worker, { type: "module", name: "go-katago" });
    }
    return new Promise((resolve, reject) => {
      pending = { reject };
      worker.onmessage = ({ data }) => {
        pending = null;
        if (data.error) reject(Error(data.error));
        else resolve(data.action);
      };
      worker.onerror = (event) => {
        pending = null;
        reject(Error(event.message));
      };
      worker.postMessage({ urls, state, difficulty });
    });
  }
  return { request, cancel };
};
