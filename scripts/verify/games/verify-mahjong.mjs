import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { verifySession } from "./verify-mahjong-session.mjs";
import { verifySichuan } from "./verify-sichuan.mjs";
import { verifyHongzhong } from "./verify-hongzhong.mjs";
import { verifyHangzhou } from "./verify-hangzhou.mjs";
import fs from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = path.join(
  root,
  process.argv.includes("--published") ? "_site" : "",
  "assets/vendor/mahjong",
);
const url = (name) => pathToFileURL(path.join(directory, name)).href;
const read = (name) => fs.readFile(path.join(directory, name));
await verifySession(path.resolve(directory, "../../.."));
await verifyHongzhong(path.resolve(directory, "../../.."));
await verifySichuan(path.resolve(directory, "../../.."));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const app = { games: {} };
vm.runInNewContext(
  await fs.readFile(path.join(directory, "manifest.js"), "utf8"),
  { WorkTimeApp: app },
);
for (const [name, spec] of Object.entries(app.games.mahjongAssets.resources)) {
  const file = await read(name);
  assert.equal(file.length, spec.size, name);
  assert.equal(digest(file), spec.sha256, name);
}
const { RiichiTable, instantiate } = await import(url("riichi.mjs"));
const { McrTable } = await import(url("mcr.mjs"));
const { modelChoice } = await import("../../mahjong/policy.mjs");
const { observation, tanyaoChoice } = await import(url("tanyao.mjs"));
const ort = await import(url("ort.wasm.min.mjs"));
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmBinary = await read("ort-wasm-simd-threaded.wasm");
ort.env.wasm.wasmPaths = { mjs: url("ort-wasm-simd-threaded.mjs") };

for (const variant of ["mcr", "riichi"]) {
  let wasm;
  if (variant === "mcr")
    wasm = (await WebAssembly.instantiate(await read("fan.wasm"))).instance
      .exports;
  else wasm = await instantiate(await read("riichi.wasm"));
  const table = () =>
    variant === "mcr"
      ? new McrTable(wasm, 318, 32)
      : new RiichiTable(wasm, 318, 32);
  const models =
    variant === "mcr" ? ["kdens0", "kdens1", "kdens2"] : ["mortal"];
  const sessions = [];
  for (const model of models)
    sessions.push(
      await ort.InferenceSession.create(await read(model + ".onnx"), {
        executionProviders: ["wasm"],
      }),
    );
  const t = table(),
    log = [];
  // Opening fixtures from upstream feature.py / NumPy and native Mortal / ORT.
  const opening = variant === "mcr" ? t.embedding[0] : t.features(0).obs;
  assert.equal(
    digest(Buffer.from(opening.buffer)),
    variant === "mcr"
      ? "4fbc7129e1283a132c9d9371f6ac9b3512b6c36458f4ebb108cb623792f2031c"
      : "f5f6540514474f2e0f2fba63287e37df13d8dbb3f55b903cd926b7f5258ab288",
  );
  assert.equal(
    await modelChoice(ort, sessions, t, 0, variant),
    variant === "mcr" ? 30 : 29,
  );
  if (variant === "mcr") {
    const other = table();
    [other.players[1].hand, other.players[2].hand] = [
      other.players[2].hand,
      other.players[1].hand,
    ];
    other.players[3].wall.reverse();
    other.updateEmbedding(0);
    assert.deepEqual(other.embedding[0], opening);
    for (const [target, tiles] of [
      [7, [20, 26, 2, 4, 21, 25, 0, 0, 21, 20, 3, 20, 21, 24]],
      [8, [2, 2, 14, 12, 4, 10, 6, 5, 13, 2, 5, 10, 10, 5]],
    ]) {
      other.players[0].hand = tiles.slice(0, -1);
      const result = other.score(0, tiles.at(-1), false, false);
      assert.equal(result?.total ?? null, target === 7 ? null : 8);
    }
    other.actor = 3;
    other.players[0].hand = [0, 1, 3, 4, 9, 10, 11, 12, 13, 14, 22, 23, 29];
    other.players[1].hand = [2, 2, 8, 9, 11, 14, 17, 24, 25, 27, 28, 32, 33];
    other.reactions(2, false);
    assert.equal(
      other.options[0].filter((a) => a.event.type === "chi").length,
      3,
    );
    other.players[3].river.push(2);
    other.players[3].claimed.push(false);
    other.step([
      other.options[0].find((a) => a.event.type === "chi").code,
      101,
      other.options[2].length ? 0 : -1,
      -1,
    ]);
    assert.equal(other.actor, 1);
    assert.equal(other.players[1].melds[0].kind, 2);
  }
  let dojo;
  if (variant === "riichi") {
    dojo = await ort.InferenceSession.create(await read("tanyao.onnx"), {
      executionProviders: ["wasm"],
    });
    const obs = observation(t, 0);
    // Upstream KyokuTracker.build_obs_v2 and LeanACNet for this exact opening.
    assert.equal(
      digest(Buffer.from(obs.planes.buffer)),
      "ab9f4c5712cc16330515e13367a6089ead56e9c4c933f5469d004ac1b5372be6",
    );
    assert.equal(
      digest(Buffer.from(obs.scalars.buffer)),
      "ce0bc2868e3a669fd8862c7717104a4980e65aab134cc814d2ccffc71fc9fd4f",
    );
    assert.equal(await tanyaoChoice(ort, dojo, t, 0), 29);
    const other = t.players[2].hand;
    t.players[2].hand = [];
    assert.deepEqual(observation(t, 0), obs);
    t.players[2].hand = other;
  }
  let decisions = 0,
    wins = 0;
  for (let n = 0; n < 5000; n++) {
    const view = t.view();
    assert(view.players.slice(1).every((p) => !p.hand.length));
    if (view.result) {
      if (view.result.type === "hora") {
        wins++;
        const winners = view.result.winners || [view.result];
        for (const winner of winners)
          assert(winner.labels.length > 0, "Missing scoring detail");
      }
      if (view.ended) break;
      log.push("next");
      t.begin();
      continue;
    }
    const codes = [];
    for (let seat = 0; seat < 4; seat++) {
      codes.push(
        dojo && seat % 2
          ? await tanyaoChoice(ort, dojo, t, seat)
          : await modelChoice(ort, sessions, t, seat, variant),
      );
      if (t.options[seat].length > 1) decisions++;
      if (t.options[seat].length)
        assert(t.options[seat].some((a) => a.code === codes[seat]));
    }
    log.push(codes);
    const riverLengths = view.players.map((p) => p.river.length);
    t.step(codes);
    const newDiscards = t
      .view()
      .players.reduce(
        (total, p, i) => total + Math.max(0, p.river.length - riverLengths[i]),
        0,
      );
    assert(
      newDiscards <= 1,
      "Each worker step presents at most one new discard",
    );
  }
  assert(t.view().ended);
  assert(decisions > 0);
  const final = t.view();
  assert.equal(
    final.players.reduce((sum, p) => sum + p.score, 0),
    variant === "mcr" ? 0 : 100000,
  );
  const replay = table();
  for (const move of log) move === "next" ? replay.begin() : replay.step(move);
  assert.deepEqual(replay.view(), final);
  console.log(
    variant,
    JSON.stringify({
      decisions,
      wins,
      steps: log.length,
      scores: final.players.map((p) => p.score),
    }),
  );
  if (dojo) await dojo.release();
  for (const s of sessions) await s.release();
}
await verifyHangzhou(directory, ort);
