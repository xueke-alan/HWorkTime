"use strict";
WorkTimeApp.games.mahjongRules = (() => {
  const modes = ["mcr", "riichi", "hongzhong", "sichuan", "hangzhou"];
  const uint32 = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  function restore(save) {
    if (
      save?.version !== 1 ||
      !modes.includes(save.mode) ||
      !uint32(save.seed) ||
      !uint32(save.salt) ||
      !Array.isArray(save.moves) ||
      save.moves.length > 20000
    )
      return null;
    if (
      !save.moves.every((turn) =>
        turn === "next"
          ? save.mode !== "mcr"
          : Array.isArray(turn) &&
            turn.length === 4 &&
            turn.every((n) => Number.isInteger(n) && n >= -1 && n < 2500),
      )
    )
      return null;
    const lineup =
      save.mode === "riichi" ? (save.lineup ?? Array(3).fill("mortal")) : null;
    if (
      save.mode === "riichi" &&
      (!Array.isArray(lineup) ||
        lineup.length !== 3 ||
        !lineup.every((id) => ["mortal", "tanyao"].includes(id)))
    )
      return null;
    const exchange = save.exchange;
    if (
      exchange !== undefined &&
      (!Array.isArray(exchange) ||
        exchange.length > 3 ||
        new Set(exchange).size !== exchange.length ||
        !exchange.every((n) => Number.isInteger(n) && n >= 0 && n < 14))
    )
      return null;
    return {
      ...(lineup ? { lineup } : {}),
      ...(save.mode === "sichuan" && exchange ? { exchange } : {}),
      version: 1,
      mode: save.mode,
      seed: save.seed,
      salt: save.salt,
      moves: save.moves,
    };
  }
  function filesFor(mode, lineup) {
    const files = WorkTimeApp.games.mahjongAssets.files[mode];
    return mode === "riichi" && lineup
      ? files.filter(
          (f) => !f.endsWith(".onnx") || lineup.includes(f.slice(0, -5)),
        )
      : files;
  }
  async function resources(mode, signal, progress, localFiles, lineup) {
    const { resources: specs } = WorkTimeApp.games.mahjongAssets;
    const managedResources = WorkTimeApp.services.resources?.managed();
    const cache = managedResources
      ? null
      : await globalThis.caches
          ?.open("worktime-mahjong-resources-v1")
          .catch(() => null);
    const filesToLoad = filesFor(mode, lineup);
    const total = filesToLoad.reduce((n, key) => n + specs[key].size, 0);
    let received = 0;
    const output = {};
    for (const key of filesToLoad) {
      signal.throwIfAborted();
      const { sha256, size } = specs[key];
      const entry = new URL("assets/vendor/mahjong/" + key, document.baseURI);
      const url = managedResources
        ? WorkTimeApp.services.resources.modelUrl(entry)
        : entry;
      const cacheKey =
        url.protocol === "file:"
          ? new URL(key, "https://mahjong.invalid/")
          : new URL(url);
      cacheKey.searchParams.set("sha256", sha256);
      const valid = async (bytes) =>
        bytes?.byteLength === size &&
        Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          (n) => n.toString(16).padStart(2, "0"),
        ).join("") === sha256;
      const local =
        localFiles?.get(key) ?? localFiles?.get(key.split("/").at(-1));
      // A controlled HTTP page can reuse the run-folder copy through the worker.
      const model =
        !local &&
        /^https?:$/.test(url.protocol) &&
        /\.onnx(?:\.\d+)?$/.test(key) &&
        globalThis.navigator?.serviceWorker?.controller
          ? await fetch(url, { signal }).catch(() => null)
          : null;
      signal.throwIfAborted();
      const managed =
        model?.ok && model.headers.has("X-WorkTime-Model-Resource");
      let data = managed
        ? null
        : await (await cache?.match(cacheKey).catch(() => null))?.arrayBuffer();
      if (!(await valid(data))) {
        const response = model?.ok
          ? model
          : local
            ? new Response(local)
            : (model ?? (await fetch(url, { signal })));
        if (!response.ok) throw Error(key + " · HTTP " + response.status);
        const buffer = new Uint8Array(size),
          reader = response.body.getReader();
        let count = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer.set(value, count);
          count += value.byteLength;
          progress(received + count, total);
        }
        data = buffer.buffer;
        if (count !== size || !(await valid(data)))
          throw Error(key + " · SHA-256");
        if (cache && !response.headers.has("X-WorkTime-Model-Resource"))
          await cache.put(cacheKey, new Response(data)).catch(() => {});
      }
      output[key] = data;
      received += size;
      progress(received, total);
    }
    return output;
  }
  function restoreArchive(input) {
    if (input?.version !== 1 || !modes.includes(input.mode)) return null;
    const tables = {};
    for (const mode of modes)
      if (input.tables?.[mode]) {
        const table = restore(input.tables[mode]);
        if (table?.mode !== mode) return null;
        tables[mode] = table;
      }
    return tables[input.mode] ? { version: 1, mode: input.mode, tables } : null;
  }
  return { modes, filesFor, resources, restoreArchive };
})();
