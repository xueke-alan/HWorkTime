import { McrTable } from "../../assets/vendor/mahjong/mcr.mjs";
import {
  RiichiTable,
  instantiate,
} from "../../assets/vendor/mahjong/riichi.mjs";
import { HangzhouTable } from "./hangzhou/runtime.mjs";
import { modelChoice } from "./policy.mjs";
import { tanyaoChoice } from "../../assets/vendor/mahjong/tanyao.mjs";
let table, variant, ort, sessions, opponents, pool;

async function init({ mode, seed, salt, moves, files, lineup }) {
  variant = mode;
  const moduleUrl = (name) =>
    URL.createObjectURL(new Blob([files[name]], { type: "text/javascript" }));
  ort = await import(moduleUrl("ort.wasm.min.mjs"));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = { mjs: moduleUrl("ort-wasm-simd-threaded.mjs") };
  ort.env.wasm.wasmBinary = files["ort-wasm-simd-threaded.wasm"];
  if (mode === "hangzhou") {
    table = await HangzhouTable.open(ort, files, seed, salt);
    for (const entry of moves) apply(entry);
    return;
  }
  opponents = lineup ?? Array(3).fill("mortal");
  pool = new Map();
  const models =
    mode === "mcr" ? ["kdens0", "kdens1", "kdens2"] : new Set(opponents);
  sessions = [];
  for (const name of models) {
    sessions.push(
      await ort.InferenceSession.create(new Uint8Array(files[name + ".onnx"]), {
        executionProviders: ["wasm"],
      }),
    );
    pool.set(name, sessions.at(-1));
  }
  if (mode === "mcr") {
    const { instance } = await WebAssembly.instantiate(files["fan.wasm"]);
    instance.exports._initialize?.();
    table = new McrTable(instance.exports, seed, salt);
  } else
    table = new RiichiTable(
      await instantiate(files["riichi.wasm"]),
      seed,
      salt,
    );
  for (const entry of moves) apply(entry);
}
function apply(codes) {
  if (codes === "next") {
    if (
      !table.result ||
      table.ended ||
      !["riichi", "hangzhou"].includes(variant)
    )
      throw Error("Invalid new hand");
    table.begin();
  } else {
    if (
      !Array.isArray(codes) ||
      codes.length !== 4 ||
      !codes.every((code, i) =>
        table.options[i].length
          ? table.options[i].some((a) => a.code === code)
          : code === -1,
      )
    )
      throw Error("Invalid saved move");
    table.step(codes);
  }
}
async function handle(message) {
  let move;
  if (message.type === "init") await init(message);
  else if (message.type === "next") {
    move = "next";
    apply(move);
  } else {
    const options = table.options[0];
    if (options.length && !options.some((a) => a.code === message.code))
      throw Error("Unavailable action");
    move = [options.length ? message.code : -1];
    for (let i = 1; i < 4; i++)
      move.push(
        variant === "hangzhou"
          ? await table.choice(i)
          : variant === "riichi" && opponents[i - 1] === "tanyao"
            ? await tanyaoChoice(ort, pool.get("tanyao"), table, i)
            : await modelChoice(
                ort,
                variant === "riichi" ? [pool.get("mortal")] : sessions,
                table,
                i,
                variant,
              ),
      );
    apply(move);
  }
  const view = table.view();
  view.turnSeat = table.options.findIndex((options) =>
    options.some((a) => a.event.type !== "none"),
  );
  self.postMessage({ view, actions: table.options[0], move });
}
self.onmessage = (e) =>
  handle(e.data).catch((error) =>
    self.postMessage({ error: String(error.message || error) }),
  );
