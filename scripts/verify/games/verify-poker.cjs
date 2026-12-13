"use strict";
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const { createHash } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : "",
);
const read = (file) => fs.readFileSync(path.join(root, file));
const app = { games: {}, data: {}, services: {} };
const context = vm.createContext({ WorkTimeApp: app, performance });
function load(file) {
  vm.runInContext(read(file).toString(), context, { filename: file });
}
load("assets/js/games/poker-rules.js");
load("assets/js/games/poker-ai.js");
load("assets/js/games/uno-ranking.js");
load("assets/js/services/game-archive.js");
const R = app.games.pokerRules,
  A = app.games.pokerAi;
const copy = (x) => JSON.parse(JSON.stringify(x));
const hash = (data) => createHash("sha256").update(data).digest("hex");
function fixtures() {
  const s = R.create("doudizhu", 218);
  R.apply(s, 3);
  const rows = [];
  // Include history and passes rather than three empty opening observations.
  for (let i = 0; rows.length < 3 && s.phase === "play"; i++) {
    const o = R.observe(s),
      moves = R.generate(o);
    if (i >= 6 && moves.length > 1 && !rows.some((p) => p.o.seat === o.seat))
      rows.push(copy({ o, moves }));
    const move = o.top && i % 3 === 2 ? moves.at(-1) : A.ordered(o, moves)[0];
    R.play(s, move);
  }
  assert.equal(rows.length, 3);
  return rows;
}
function ruleCases() {
  const fast = R.create("paodekuai", 66);
  assert.equal(R.deck("paodekuai").length, 48);
  assert(R.generate(R.observe(fast)).every((m) => m.cards.includes(0)));
  assert(!R.apply(fast, []));
  assert(!R.apply(fast, [0, 0]));
  function moves(hand, mode = "doudizhu", top = null, nextCount = 7) {
    return R.generate({
      mode,
      seat: 0,
      hand,
      counts: [hand.length, nextCount, 7],
      plays: [{ seat: 1, cards: [42] }],
      top,
    });
  }
  const hand = [0, 1, 2, 4, 5, 6, 12, 13, 16, 17];
  for (const type of [
    "single",
    "pair",
    "triple",
    "tripleSingles",
    "triplePairs",
    "plane",
  ])
    assert(
      moves(hand).some((m) => m.type === type),
      type,
    );
  const straight = moves([0, 4, 8, 12, 16]).find((m) => m.type === "straight");
  assert(straight);
  assert(!moves([36, 40, 44, 48, 52]).some((m) => m.type === "straight"));
  assert(moves([0, 1, 2, 3, 4, 5, 8, 9]).some((m) => m.type === "fourPairs"));
  const reply = moves([24, 25, 26, 27, 52, 53], "doudizhu", straight);
  assert.deepEqual(
    Array.from(reply, (m) => m.type),
    ["bomb", "rocket", "pass"],
  );
  const single = moves([8])[0];
  assert.deepEqual(
    Array.from(moves([4, 12, 16], "paodekuai", single, 1), (m) => m.cards[0]),
    [16],
  );
  assert.deepEqual(
    Array.from(moves([4], "paodekuai", single), (m) => m.type),
    ["pass"],
  );
  const lead = moves([0, 1, 2, 12, 16], "paodekuai").find(
    (m) => m.type === "tripleFast",
  );
  assert(
    moves([4, 5, 6, 20], "paodekuai", lead).some(
      (m) => m.short && m.cards.length === 4,
    ),
  );
  assert(
    moves([4, 5, 6, 20, 24, 28], "paodekuai", lead).every(
      (m) => m.cards.length === 5,
    ),
  );
  const ddz = R.create("doudizhu", 5);
  for (let i = 0; i < 3; i++) assert(R.apply(ddz, 0));
  assert.notEqual(ddz.seed, 5);
  assert.equal(ddz.bids.length, 0);
  assert(R.apply(ddz, 1));
  assert.equal(R.observe(ddz).bottom.length, 0);
  assert(!R.apply(ddz, 1));
  assert(R.apply(ddz, 2));
  assert(R.apply(ddz, 0));
  assert.equal(ddz.turn, ddz.landlord);
  assert.equal(ddz.hands[ddz.turn].length, 20);
  for (const [last, cards, expected] of [
    [0, [52, 53], [24, -12, -12]],
    [1, [16], [-12, 6, 6]],
  ]) {
    const s = {
      mode: "doudizhu",
      landlord: 0,
      bid: 3,
      bombs: 0,
      turn: last,
      hands: [[0], [16], [4]],
      plays: last === 1 ? [{ seat: 0, cards: [20] }] : [],
      phase: "play",
      top: null,
    };
    s.hands[last] = cards;
    R.play(s, { type: cards.length === 2 ? "rocket" : "single", cards });
    assert(s.spring);
    assert.deepEqual(copy(s.scores), expected);
  }
}
function matches() {
  for (const mode of ["paodekuai", "doudizhu"]) {
    for (let seed = 1; seed <= 64; seed++) {
      const s = R.create(mode, seed),
        save = { version: 1, seed, actions: [], history: [] };
      const rng = R.random(seed + 29);
      while (s.phase !== "end") {
        const o = R.observe(s);
        const seats = [R.next(s.turn), R.next(R.next(s.turn))];
        const [a, b] = seats;
        [s.hands[a][0], s.hands[b][0]] = [s.hands[b][0], s.hands[a][0]];
        assert.deepEqual(copy(o), copy(R.observe(s)));
        [s.hands[a][0], s.hands[b][0]] = [s.hands[b][0], s.hands[a][0]];
        let action;
        if (s.phase === "bid") action = 3;
        else {
          const moves = R.generate(o);
          assert(moves.length);
          action =
            seed % 2 === 0
              ? A.ordered(o, moves)[0].cards
              : moves[Math.floor(rng() * moves.length)].cards;
        }
        assert(R.apply(s, action));
        save.actions.push(action);
        assert(save.actions.length <= 170);
        const all = s.hands.flat().concat(s.plays.flatMap((p) => p.cards));
        assert.equal(new Set(all).size, mode === "doudizhu" ? 54 : 48);
        assert.equal(all.length, new Set(all).size);
      }
      assert.equal(
        s.scores.reduce((a, b) => a + b, 0),
        0,
      );
      assert.deepEqual(copy(R.restore(mode, save)), copy(s));
      const openingRating = [0, 99, 300, 890, 1499, 1500][seed % 6];
      const match = {
        ...save,
        status: "playing",
        matchMode: "ranked",
        openingRating,
        rating: openingRating,
      };
      const end = R.recordResult(s, match, false, 1234);
      const score = s.scores[0];
      const bonus = Math.min(
        12,
        2 * (s.bid - 1) + 3 * s.bombs + (s.spring ? 3 : 0),
      );
      const earned =
        mode === "paodekuai"
          ? score > 0
            ? 20 + Math.min(16, score)
            : score - 8
          : score > 0
            ? 20 + bonus
            : -16 - bonus;
      assert.equal(
        end.rating,
        Math.max(0, Math.min(1500, openingRating + earned)),
      );
      assert.deepEqual(copy(R.restore(mode, end)), copy(s));
      assert.equal(R.recordResult(s, end, false, 1235), end);
      const backup = app.services.gameArchive.normalize("game-" + mode, end);
      assert.deepEqual(copy(backup), copy(end));
      assert.equal(R.restore(mode, { ...end, rating: 1501 }), null);
      assert.equal(R.restore(mode, { ...end, status: "playing" }), null);
      const casual = R.recordResult(
        s,
        { ...match, matchMode: "normal" },
        false,
        1236,
      );
      assert.equal(casual.rating, openingRating);
      assert.equal(
        R.restore(mode, { ...save, actions: [...save.actions, []] }),
        null,
      );
    }
  }
}
async function model() {
  const ortDir = "assets/vendor/onnxruntime/";
  const url = (file) => pathToFileURL(path.join(root, file)).href;
  const ort = await import(url(ortDir + "ort.wasm.min.mjs"));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: url(ortDir + "ort-wasm-simd-threaded.mjs") };
  ort.env.wasm.wasmBinary = read(ortDir + "ort-wasm-simd-threaded.wasm");
  const reference = require("../../poker/reference.json");
  for (const { o, moves } of fixtures()) {
    const { role, width, x, z } = A.features(o, moves);
    const expected = reference[role],
      count = moves.length;
    assert.equal(hash(Buffer.from(x.buffer)), expected.x);
    assert.equal(hash(Buffer.from(z.buffer)), expected.z);
    const bytes = read("assets/vendor/douzero/" + role + ".onnx");
    assert.equal(hash(bytes), expected.model);
    const session = await ort.InferenceSession.create(bytes, {
      executionProviders: ["wasm"],
    });
    const { values } = await session.run({
      x: new ort.Tensor("float32", new Float32Array(x), [count, width]),
      z: new ort.Tensor("float32", new Float32Array(z), [count, 5, 162]),
    });
    assert.equal(values.data.length, expected.scores.length);
    for (const [i, v] of values.data.entries())
      assert(Math.abs(v - expected.scores[i]) < 0.00002, role + " score " + i);
    assert.equal(values.data.indexOf(Math.max(...values.data)), expected.best);
    await session.release();
  }
}
function catalog() {
  const menu = {
    self: {},
    WorkTimeApp: {
      games: {
        define(entries) {
          this.entries = entries;
        },
      },
    },
  };
  for (const file of ["offline-shell.js", "assets/js/games/catalog.js"])
    vm.runInNewContext(read(file).toString(), menu);
  for (const mode of ["paodekuai", "doudizhu"]) {
    const id = "game-" + mode;
    const entry = menu.WorkTimeApp.games.entries.find((e) => e.id === id);
    const pack = menu.self.WORKTIME_SHELL.apps.find((p) => p.id === id);
    assert(entry && pack);
    const files = Array.from(pack.files, (f) => f.split("?")[0]);
    for (const f of [
      entry.source,
      entry.style,
      ...entry.rules,
      ...entry.offline,
    ]) {
      assert(files.includes(f), f);
      assert(read(f).length);
    }
    assert.equal(
      files.filter((f) => f.endsWith(".onnx")).length,
      mode === "paodekuai" ? 0 : 3,
    );
  }
}
async function main() {
  if (process.argv.includes("--reference-input")) {
    process.stdout.write(JSON.stringify(fixtures()));
    return;
  }
  for (const [rating, bestChance, budget] of [
    [0, 0.6, 70],
    [299, 0.6, 70],
    [300, 0.85, 140],
    [899, 0.85, 140],
    [900, 1, 220],
    [1500, 1, 220],
  ])
    assert.deepEqual(copy(A.strength(rating)), { bestChance, budget });
  ruleCases();
  matches();
  catalog();
  await workerGames();
  await model();
  if (
    !process.argv.includes("--published") ||
    fs.existsSync(path.join(root, "assets/vendor/douzero/file-worker.js"))
  )
    await fileWorker();
  await require("./verify-poker-session.cjs")(app, context, load);
  console.log(
    "Verified 128 seeded games, ranked scoring and archives, mode selection, resume and forfeits, adaptive layout, seat animations, offline packs and DouZero opponents.",
  );
}
async function workerGames() {
  const reference = require("../../poker/reference.json"),
    originalFetch = global.fetch;
  let reply,
    unavailable = true;
  global.self = {
    postMessage(message) {
      reply = message;
    },
  };
  global.fetch = async (url) =>
    unavailable
      ? new Response(null, { status: 503 })
      : new Response(fs.readFileSync(new URL(url)));
  try {
    await import(
      pathToFileURL(path.join(root, "assets/vendor/douzero/worker.mjs")).href
    );
    async function ask(observation, openingRating, seed = 42) {
      reply = null;
      await global.self.onmessage({
        data: { observation, seed, versions: {}, openingRating },
      });
      assert(reply);
      return reply;
    }
    const rows = fixtures();
    assert.equal((await ask(rows[0].o)).reason, "modelLoad");
    unavailable = false;
    for (const { o, moves } of rows) {
      const reply = await ask(o),
        role = A.features(o, moves).role;
      assert(!reply.fallback, role);
      assert.deepEqual(copy(reply.cards), moves[reference[role].best].cards);
      for (const rating of [0, 300, 900]) {
        const ranked = await ask(o, rating, 4);
        assert(!ranked.fallback);
        assert(
          moves.some((m) => R.ranksKey(m.cards) === R.ranksKey(ranked.cards)),
        );
        const rng = R.random(4);
        const ordered = reference[role].scores
          .map((score, i) => ({ score, i }))
          .sort((a, b) => b.score - a.score);
        const offset =
          rng() < A.strength(rating).bestChance
            ? 0
            : 1 + Math.floor(rng() * Math.min(2, ordered.length - 1));
        assert.deepEqual(copy(ranked.cards), moves[ordered[offset].i].cards);
      }
    }
    for (const mode of ["paodekuai", "doudizhu"]) {
      const s = R.create(mode, 201);
      if (mode === "doudizhu") R.apply(s, 3);
      while (s.phase === "play") {
        const reply = await ask(R.observe(s));
        assert(!reply.fallback);
        assert(R.apply(s, reply.cards));
        assert(s.plays.length < 170);
      }
      assert.equal(
        s.scores.reduce((a, b) => a + b),
        0,
      );
    }
  } finally {
    global.fetch = originalFetch;
    delete global.self;
    delete global.WorkTimeApp;
  }
}
async function fileWorker() {
  // Node imports file: modules instead of blob: modules. Check the exact blob
  // bytes against those modules and forbid all external fetches in this path.
  load("assets/vendor/douzero/file-worker.js");
  load("assets/vendor/douzero/file-models.js");
  const { pokerFileWorker, pokerFileModels } = app.games;
  const originalUrl = URL.createObjectURL,
    originalFetch = global.fetch;
  const checks = [];
  const modules = ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs"];
  URL.createObjectURL = (blob) => {
    const file = "assets/vendor/onnxruntime/" + modules.shift();
    checks.push(
      blob
        .text()
        .then((source) =>
          assert.equal(source, read(file).toString().replace(/\r\n/g, "\n")),
        ),
    );
    return pathToFileURL(path.join(root, file)).href;
  };
  global.fetch = () => {
    throw Error("Direct file load attempted an external fetch");
  };
  const replies = [];
  global.self = { postMessage: (m) => replies.push(m) };
  try {
    await import(
      "data:text/javascript;base64," +
        Buffer.from(pokerFileWorker).toString("base64")
    );
    await self.onmessage({ data: { localModels: pokerFileModels } });
    const reference = require("../../poker/reference.json");
    for (const { o, moves } of fixtures()) {
      const role = A.features(o, moves).role;
      replies.length = 0;
      await self.onmessage({
        data: { observation: o, seed: 42, reportReady: true },
      });
      assert.deepEqual(
        replies,
        [{ ready: true }, { cards: moves[reference[role].best].cards }].map(
          copy,
        ),
      );
    }
    await Promise.all(checks);
    assert.equal(modules.length, 0);
  } finally {
    URL.createObjectURL = originalUrl;
    global.fetch = originalFetch;
    delete global.self;
    delete global.WorkTimeApp;
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
