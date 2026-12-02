"use strict";

// Stockfish accepts a versioned WASM URL in the worker URL fragment.
WorkTimeApp.games.createChessEngine = function () {
  const base = "assets/vendor/stockfish/stockfish-19-lite-single";
  const assets = WorkTimeApp.services.assets;
  let worker,
    pending,
    disposed = false;
  const urls = [];
  function url(path) {
    const value = new URL(assets.url(path));
    const version = WorkTimeApp.data.assetVersions?.[path];
    if (version) value.searchParams.set("v", version);
    return value.href;
  }
  function blob(parts, type) {
    const value = URL.createObjectURL(new Blob(parts, { type }));
    urls.push(value);
    return value;
  }
  async function open() {
    let script, wasm;
    if (location.protocol === "file:") {
      await assets.script("assets/vendor/stockfish/file-engine.js");
      if (disposed) throw Error("Search cancelled");
      const data = WorkTimeApp.games.chessFileEngine;
      script = blob([data.script], "text/javascript");
      wasm = blob(
        [Uint8Array.from(atob(data.wasm), (ch) => ch.charCodeAt(0))],
        "application/wasm",
      );
    } else {
      script = url(base + ".js");
      wasm = url(base + ".wasm");
    }
    worker = new Worker(script + "#" + encodeURIComponent(wasm));
  }
  function exchange(command, matches) {
    return new Promise((resolve, reject) => {
      pending = reject;
      worker.onerror = (event) =>
        reject(Error(event.message || "Stockfish failed"));
      worker.onmessageerror = () => reject(Error("Invalid Stockfish response"));
      worker.onmessage = ({ data }) => {
        if (typeof data === "string" && matches(data)) resolve(data);
      };
      worker.postMessage(command);
    }).finally(() => {
      pending = null;
    });
  }
  function dispose() {
    disposed = true;
    pending?.(Error("Search cancelled"));
    worker?.terminate();
    worker = null;
    urls.splice(0).forEach((value) => URL.revokeObjectURL(value));
  }
  return {
    dispose,
    async move(path, difficulty) {
      if (disposed) throw Error("Search cancelled");
      const timer = setTimeout(dispose, 45000);
      try {
        if (!worker) {
          await open();
          if (disposed) throw Error("Search cancelled");
          await exchange("uci", (line) => line === "uciok");
          const { skill } = WorkTimeApp.games.chessRules.levels[difficulty];
          worker.postMessage("setoption name Skill Level value " + skill);
          await exchange("isready", (line) => line === "readyok");
        }
        worker.postMessage(
          "position startpos" + (path.length ? " moves " + path.join(" ") : ""),
        );
        const { depth } = WorkTimeApp.games.chessRules.levels[difficulty];
        const reply = await exchange("go depth " + depth, (line) =>
          line.startsWith("bestmove "),
        );
        return reply.split(/\s+/)[1];
      } finally {
        clearTimeout(timer);
      }
    },
  };
};
