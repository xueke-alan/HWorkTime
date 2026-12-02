"use strict";
WorkTimeApp.games.createDraughtsEngine = function () {
  const base = "assets/vendor/scan/",
    assets = WorkTimeApp.services.assets;
  const urls = [];
  let worker,
    rejectPending,
    closed = false;
  const budgets = { normal: [3, 0.18], hard: [7, 0.65], master: [12, 1.6] };
  function blob(parts, type) {
    const url = URL.createObjectURL(new Blob(parts, { type }));
    urls.push(url);
    return url;
  }
  function dispose() {
    closed = true;
    rejectPending?.(Error("Scan stopped"));
    worker?.terminate();
    urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  }
  function command(commands, predicate) {
    return new Promise((resolve, reject) => {
      rejectPending = reject;
      worker.onerror = (event) => reject(Error(event.message || "Scan failed"));
      worker.onmessageerror = () => reject(Error("Invalid Scan response"));
      worker.onmessage = ({ data }) => {
        if (typeof data === "string" && predicate(data)) resolve(data);
      };
      commands.forEach((line) => worker.postMessage(line));
    }).finally(() => {
      rejectPending = null;
    });
  }
  async function open() {
    const file = base + "scan_normal.wasm.js";
    let script = assets.url(file);
    const version = WorkTimeApp.data.assetVersions?.[file];
    if (version) script += "?v=" + version;
    if (new URL(script).protocol === "file:") {
      await assets.script(base + "file-engine.js");
      if (closed) throw Error("Scan stopped");
      const data = WorkTimeApp.games.scanFileEngine;
      const params = new URLSearchParams();
      for (const name of ["wasm", "data"]) {
        const bytes = Uint8Array.from(atob(data[name]), (c) => c.charCodeAt(0));
        params.set(
          "scan_normal." + name,
          blob(
            [bytes],
            name === "wasm" ? "application/wasm" : "application/octet-stream",
          ),
        );
      }
      script = blob([data.script], "text/javascript") + "#" + params;
    }
    worker = new Worker(script);
    await command(
      [
        "hub",
        "set-param name=variant value=normal",
        "set-param name=eval value=pattern",
        "set-param name=tt-size value=18",
        "set-param name=bb-size value=0",
        "init",
      ],
      (line) => line === "ready",
    );
  }
  return {
    dispose,
    async move(state, difficulty) {
      if (closed) throw Error("Scan stopped");
      const timeout = setTimeout(dispose, 30000);
      try {
        if (!worker) await open();
        if (closed) throw Error("Scan stopped");
        const [depth, seconds] = budgets[difficulty];
        const position = WorkTimeApp.games.draughtsRules.position(
          state.board,
          state.turn,
        );
        const reply = await command(
          [
            "pos pos=" + position,
            "level depth=" + depth + " move-time=" + seconds,
            // The web port completes analysis even when the root has just one move.
            "go analyze",
          ],
          (line) => line.startsWith("done"),
        );
        const token = /\bmove=([\dXx-]+)/.exec(reply)?.[1];
        const path =
          token && WorkTimeApp.games.draughtsRules.fromHub(state, token);
        if (!path) throw Error("Scan returned no legal move");
        return path;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
};
