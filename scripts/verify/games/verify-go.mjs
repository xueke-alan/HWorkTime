import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { gunzipSync } from "node:zlib";
import { verifySession } from "./go-session.mjs";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
const published = process.argv.includes("--published");
const root = new URL(
  published ? "../../../_site/" : "../../../",
  import.meta.url,
);
const url = (file) => new URL(file, root);
const read = (file) => fs.readFileSync(url(file));
globalThis.WorkTimeApp = { games: {}, services: {}, data: {} };
const app = WorkTimeApp,
  context = { WorkTimeApp: app, window: { crypto }, Float32Array, Uint8Array };
function load(file) {
  vm.runInNewContext(read(file).toString(), context, { filename: file });
}
load("assets/js/games/go-rules.js");
load("assets/js/games/go-ai.js");
load("assets/js/services/game-archive.js");
const r = app.games.goRules,
  ai = app.games.createGoAI(r);
const archive = app.services.gameArchive,
  id = "game-go";
function position(size, black, white, turn = 1) {
  const s = r.create(size);
  for (const p of black) s.board[p] = 1;
  for (const p of white) s.board[p] = 2;
  s.turn = turn;
  s.seen = new Set([r.key(s.board)]);
  return s;
}
function play(s, move, mode) {
  const next = r.play(s, move, mode);
  assert(next, JSON.stringify(move));
  return next;
}
for (const n of r.sizes) {
  // Capture along two edges at once, while the corner initially has no liberties.
  const both = play(position(n, [2, n + 1, 2 * n], [1, n]), 0);
  assert.equal(both.board[1] + both.board[n], 0);
  assert.equal(r.play(position(n, [], [1, n]), 0), null);
  const ko = position(n, [1, n, 2 * n + 1], [n + 1, 2, n + 3, 2 * n + 2]);
  // White at (1,1) is captured by (2,1); its other neighbours are black.
  const next = play(ko, n + 2);
  assert.equal(next.board[n + 1], 0);
  assert.equal(r.play(next, n + 1), null);
  const fight = play(play(next, n * n - 1), n * n - 2);
  assert(play(fight, n + 1));
  const stale = r.play(next, "pass");
  const resumed = play(play(stale, "pass"), "resume");
  assert.equal(
    r.play(resumed, n + 1),
    null,
    "passes and scoring retain positional superko",
  );
  const snap = position(n, [1, n + 1, 2 * n], [2, n, n + 2, 2 * n + 1]);
  const recapture = play(play(snap, 0), n);
  assert.equal(
    recapture.board[0] + recapture.board[1] + recapture.board[n + 1],
    0,
  );
  const seki = r.create(n);
  for (let p = 0; p < n * n; p++)
    seki.board[p] = p < Math.floor(n / 2) * n ? 1 : 2;
  const shared = Math.floor(n / 2) * n;
  seki.board[shared] = seki.board[shared + 2] = 0;
  const counted = r.score(seki);
  assert.equal(counted.owner[shared] + counted.owner[shared + 2], 0);
  assert.equal(counted.black + counted.white, n * n - 2);
  assert.equal(counted.margin, counted.black - counted.white - 7.5);
}
const config = { size: 9, mode: "local", human: 1, difficulty: "normal" };
const path = [0, 9, 1, 10, "pass", "pass", "confirm", 0];
const restored = r.restoreMatch({ ...config, path });
assert.equal(restored.status, "scoring");
assert.equal(restored.accepted, 0);
assert.deepEqual([...restored.dead].sort(), [0, 1]);
const finished = { ...config, path: [...path, "confirm", "confirm"] };
const final = r.restoreMatch(finished);
assert.equal(final.status, "won");
assert.equal(final.winner, 2);
const save = { version: 1, state: finished };
archive.recordMatch(save, id, finished, finished.path);
archive.recordMatch(save, id, finished, finished.path);
const archived = archive.normalize(id, JSON.parse(JSON.stringify(save)));
assert.equal(archived.matchHistory.length, 1);
assert.equal(archived.matchHistory[0].config.size, 9);
assert.equal(
  r.restoreMatch({
    ...archived.matchHistory[0].config,
    path: archived.matchHistory[0].path,
  }).winner,
  2,
);
assert.equal(
  archive.normalize(id, { version: 1, state: { ...config, path } }).status,
  "scoring",
);
assert.throws(() =>
  archive.normalize(id, { version: 1, state: { ...config, path: [0, 0] } }),
);
assert.equal(r.restoreMatch({ ...config, path: ["resign"] }).winner, 2);
assert.equal(r.undoLength({ ...config, mode: "ai", path: [40, 41] }), 0);
assert.equal(r.undoLength({ ...config, mode: "ai", human: 2, path: [40] }), -1);
load("assets/vendor/katago/manifest.js");
const resources = app.games.goAssets;
const fileEngine = "assets/vendor/katago/file-engine.js";
if (!published || fs.existsSync(url(fileEngine))) {
  load(fileEngine);
  for (const [key, file] of Object.entries(resources)) {
    const bytes = read(file);
    assert(
      gunzipSync(Buffer.from(app.games.goFileResources[key], "base64")).equals(
        /\.m?js$/.test(file)
          ? Buffer.from(bytes.toString().replace(/\r\n/g, "\n"))
          : bytes,
      ),
      file,
    );
  }
}
assert.equal(
  createHash("sha256").update(read(resources.model)).digest("hex"),
  "dda0811c6a1a54c1b44040e37a4bc0e3402bd44faf03322d77068ffce3a76b62",
);
function verifyPack() {
  let catalog;
  app.games.define = (entries) => {
    catalog = entries.find((e) => e.id === id);
  };
  load("assets/js/games/catalog.js");
  assert(catalog && catalog.style === "assets/css/go.css");
  const shell = {};
  vm.runInNewContext(read("offline-shell.js").toString(), { self: shell });
  const pack = shell.WORKTIME_SHELL.apps.find((x) => x.id === id);
  const packFiles = new Set(pack.files.map((file) => file.split("?")[0]));
  for (const file of [
    ...Object.values(resources),
    ...catalog.rules,
    catalog.source,
    catalog.style,
  ]) {
    assert(packFiles.has(file), file);
    assert(fs.existsSync(url(file)), file);
  }
  assert(!packFiles.has("assets/vendor/katago/file-engine.js"));
}
const started = performance.now();
const ort = await import(url(resources.runtime));
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { mjs: url(resources.glue).href };
ort.env.wasm.wasmBinary = read(resources.wasm);
const session = await ort.InferenceSession.create(read(resources.model), {
  executionProviders: ["wasm"],
});
console.log(
  "Cold WASM/model initialization",
  Math.round(performance.now() - started),
  "ms",
);
// KataGo v1.18.1 kata-raw-nn symmetry 0, 9x9 positional superko, area scoring, 7.5 komi.
for (const [state, point, policy, value] of [
  [r.create(9), 40, 0.253454, -0.026704],
  [play(r.create(9), 40), 38, 0.185476, 0.17881],
]) {
  const result = await ai.evaluate(ort, session, state);
  assert(
    Math.abs(result.priors[result.legal.indexOf(point)] - policy) < 0.0001,
    "native policy parity",
  );
  assert(Math.abs(result.value - value) < 0.0001, "native value parity");
}
for (const size of r.sizes) {
  const state = r.create(size),
    encoded = ai.encode(state);
  assert.equal(
    encoded.spatial.subarray(0, 361).reduce((a, b) => a + b),
    size * size,
  );
  for (const level of ["easy", "normal", "hard"]) {
    const start = performance.now(),
      action = await ai.choose(ort, session, state, level);
    assert(Number.isInteger(action));
    assert(r.play(state, action));
    console.log(
      size + "x" + size,
      level,
      Math.round(performance.now() - start),
      "ms",
    );
  }
}
const onlyPass = r.create(9);
onlyPass.board.fill(1);
onlyPass.board[10] = onlyPass.board[70] = 0;
onlyPass.turn = 2;
assert.equal(await ai.choose(ort, session, onlyPass, "easy"), "pass");
await session.release();
// Run the production worker entry in its own JS realm. Only local-file fetch
// and the two Worker messaging primitives need adapting for Node.
const urls = Object.fromEntries(
  Object.entries(resources).map(([key, file]) => [key, url(file).href]),
);
const runner = new Worker(
  `
  const {parentPort,workerData}=require("node:worker_threads");
  const {readFile}=require("node:fs/promises");
  globalThis.self={postMessage:message=>parentPort.postMessage(message)};
  globalThis.fetch=async path=>new Response(await readFile(new URL(path)));
  import(workerData).then(()=>parentPort.on("message", data=>self.onmessage({data})));
`,
  { eval: true, workerData: urls.worker },
);
try {
  async function request(state) {
    const reply = once(runner, "message");
    runner.postMessage({ urls, state, difficulty: "easy" });
    const [data] = await reply;
    assert.equal(data.error, undefined);
    return data.action;
  }
  assert.equal(await request(onlyPass), "pass");
  const scoring = play(play(onlyPass, "pass"), "pass");
  assert(Array.isArray((await request(scoring)).suggest));
  if (process.argv.includes("--selfplay")) {
    let state = r.create(9),
      moves = 0;
    while (state.status === "playing" && moves < 324) {
      state = play(state, await request(state));
      moves++;
    }
    assert.equal(state.status, "scoring");
    state = play(state, await request(state), "ai");
    state = play(state, "confirm", "ai");
    assert.equal(state.status, "won");
    console.log("9x9 worker self-play finished in", moves, "moves.");
  }
} finally {
  await runner.terminate();
}
await verifySession(app, context, load);
verifyPack();
console.log(
  "Verified Go rules, archive replay, offline resources and KataGo inference.",
);
