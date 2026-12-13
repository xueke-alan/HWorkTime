globalThis.WorkTimeApp ??= { games: {} };
let runtime, localModels;
const sessions = new Map();
async function resource(name) {
  if (localModels) {
    const compressed = Uint8Array.from(atob(localModels[name]), (c) => c.charCodeAt(0));
    return new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip")));
  }
  const folder = name.endsWith(".onnx") ? "./" : "../onnxruntime/";
  const response = await fetch(new URL(folder + name, import.meta.url));
  if (!response.ok) throw Error(name + ": HTTP " + response.status);
  return response;
}
async function moduleUrl(name) {
  if (!localModels) return new URL("../onnxruntime/" + name, import.meta.url).href;
  const script = await (await resource(name)).blob();
  return URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
}
async function modelChoice(observation, moves, bestChance, rng, onReady) {
  if (!runtime) {
    const ort = await import(await moduleUrl("ort.wasm.min.mjs"));
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = { mjs: await moduleUrl("ort-wasm-simd-threaded.mjs") };
    ort.env.wasm.wasmBinary = await (await resource("ort-wasm-simd-threaded.wasm")).arrayBuffer();
    runtime = ort;
  }
  const ranked = [];
  for (let i = 0; i < moves.length; i += 64) {
    const batch = moves.slice(i, i + 64);
    const { role, x, z, width } = WorkTimeApp.games.pokerAi.features(
      observation,
      batch,
    );
    if (!sessions.has(role)) {
      const response = await resource(role + ".onnx");
      const session = await runtime.InferenceSession.create(
        new Uint8Array(await response.arrayBuffer()),
        { executionProviders: ["wasm"] },
      );
      sessions.set(role, session);
    }
    if (i === 0) onReady();
    const tensors = {
      x: new runtime.Tensor("float32", x, [batch.length, width]),
      z: new runtime.Tensor("float32", z, [batch.length, 5, 162]),
    };
    const { values } = await sessions.get(role).run(tensors);
    values.data.forEach((score, j) => {
      if (Number.isFinite(score)) ranked.push({ score, move: batch[j] });
    });
    values.dispose();
    tensors.x.dispose();
    tensors.z.dispose();
  }
  if (!ranked.length) throw Error("Invalid model scores");
  ranked.sort((a, b) => b.score - a.score);
  const alternatives = Math.min(2, ranked.length - 1);
  if (!alternatives || rng() < bestChance) return ranked[0].move;
  return ranked[1 + Math.floor(rng() * alternatives)].move;
}
self.onmessage = async ({ data }) => {
  if (data.localModels) {
    localModels = data.localModels;
    return;
  }
  const { observation, seed, versions, openingRating } = data;
  let reason = "workerFailed";
  try {
    // Published offline packs store classic scripts under their content hashes.
    if (!WorkTimeApp.games.pokerAi) for (const part of ["rules", "ai"]) {
      const file = "poker-" + part + ".js",
        url = new URL("../../js/games/" + file, import.meta.url);
      if (versions?.[part]) url.searchParams.set("v", versions[part]);
      await import(url.href);
    }
    const { pokerRules: rules, pokerAi: ai } = WorkTimeApp.games;
    const moves = rules.generate(observation);
    const { bestChance, budget } = ai.strength(openingRating);
    reason = "modelLoad";
    const choice =
      observation.mode === "doudizhu"
        ? await modelChoice(observation, moves, bestChance, rules.random(seed), () => {
            reason = "inference";
            if (data.reportReady) self.postMessage({ ready: true });
          })
        : ai.search(observation, moves, seed, budget);
    self.postMessage({ cards: choice.cards });
  } catch (error) {
    self.postMessage({
      fallback: true,
      reason,
      detail: String(error?.message || error),
    });
  }
};
