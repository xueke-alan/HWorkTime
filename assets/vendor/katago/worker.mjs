globalThis.WorkTimeApp = { games: {} };
let session, ai, runtime;
async function bytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error("KataGo resource unavailable");
  return new Uint8Array(await response.arrayBuffer());
}
self.onmessage = async ({ data: { urls, state, difficulty } }) => {
  try {
    if (!session) {
      await import(urls.rules);
      await import(urls.ai);
      ai = WorkTimeApp.games.createGoAI(WorkTimeApp.games.goRules);
      runtime = await import(urls.runtime);
      runtime.env.wasm.numThreads = 1;
      runtime.env.wasm.proxy = false;
      runtime.env.wasm.wasmPaths = { mjs: urls.glue };
      const [wasm, model] = await Promise.all([bytes(urls.wasm), bytes(urls.model)]);
      runtime.env.wasm.wasmBinary = wasm;
      session = await runtime.InferenceSession.create(model, { executionProviders: ["wasm"] });
    }
    const action = state.status === "scoring"
      ? { suggest: (await ai.evaluate(runtime, session, state)).dead }
      : await ai.choose(runtime, session, state, difficulty);
    self.postMessage({ action });
  } catch (error) {
    self.postMessage({ error: String(error.message || error) });
  }
};
