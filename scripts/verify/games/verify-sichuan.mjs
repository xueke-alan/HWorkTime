import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

export async function verifySichuan(root) {
  const games = {};
  for (const filename of [
    "mahjong-rules",
    "mahjong-hongzhong",
    "mahjong-sichuan",
  ]) {
    vm.runInNewContext(
      await fs.readFile(
        path.join(root, "assets/js/games", filename + ".js"),
        "utf8",
      ),
      { WorkTimeApp: { games } },
    );
  }
  const plain = (value) => JSON.parse(JSON.stringify(value));
  const shared = games.hongzhongEngine(),
    { Table, choose, scoreHand } = games.sichuanEngine(shared);
  const play = (t) => t.step(t.options.map((_, s) => choose(t.decision(s))));
  const h = (...ids) => {
    const hand = Array(28).fill(0);
    for (const i of ids) hand[i]++;
    return hand;
  };
  const wait = h(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13);
  const ready = () => ({
    hand: wait.slice(),
    melds: [],
    river: [],
    voidSuit: 2,
    wonOrder: 0,
  });
  const table = new Table(318, 32);
  assert.equal(table.wall.length, 55);
  assert.equal(table.phase, "exchange");
  const before = table.players.map((p) => p.hand.slice());
  const choices = table.options.map((o, s) =>
    o.find((a) => a.code === choose(table.decision(s))),
  );
  assert(
    choices.every((a) => new Set(a.event.tiles.map((v) => v[1])).size === 1),
  );
  table.step(choices.map((a) => a.code));
  for (const [s, p] of table.players.entries()) {
    const expected = before[s].slice();
    choices[s].group.forEach((t) => expected[t]--);
    choices[(s + 4 - table.direction) % 4].group.forEach((t) => expected[t]++);
    assert.deepEqual(plain(p.hand), plain(expected));
  }
  play(table);
  const actor = table.players[table.actor];
  assert(
    table.options[table.actor]
      .filter((a) => a.type === "dahai")
      .every((a) => Math.floor(a.tile / 9) === actor.voidSuit) ||
      !actor.hand
        .slice(9 * actor.voidSuit, 9 * actor.voidSuit + 9)
        .some(Boolean),
  );
  const setup = () => {
    const t = new Table(4, 5);
    t.players = Array.from({ length: 4 }, ready);
    t.players[3].hand = h(18, 19, 20);
    t.actor = 0;
    t.drawn = null;
    t.wall = [0, 1, 2, 3, 4, 5];
    return t;
  };
  for (const rob of [false, true]) {
    const t = setup();
    if (rob) {
      t.players[0].hand = h(13);
      t.players[0].melds = [{ type: "pon", tile: 13 }];
    } else t.players[0].river = [13];
    t.reactions(13, rob);
    t.step([
      -1,
      ...[1, 2].map((s) => t.options[s].find((a) => a.type === "hora").code),
      -1,
    ]);
    assert.deepEqual(plain(t.wins.map((w) => w.seat)), [1, 2]);
    assert.equal(t.result, null);
    assert(
      t.view().players[1].hand.length === 14 &&
        t.view().players[2].wonOrder === 2,
    );
    assert(!t.options[1].length && !t.options[2].length);
    assert.equal(t.actor, 3);
    assert(t.scores[0] < 0 && t.scores[3] === 0);
    if (rob) {
      assert.equal(t.players[0].melds[0].type, "pon");
      assert(t.wins.every((w) => w.patterns.includes("robKong")));
    }
  }
  const t = setup();
  t.players[2].hand = h(13, 13, 13, 13, 17, 17, 17, 17, 0, 0, 0, 0, 9);
  t.players[2].melds = [];
  t.players[1].hand = h(0, 1, 3, 4, 6, 7, 9, 10, 12, 13, 15, 16, 17); // not ready
  t.transfer(0, 1, 2, "ankan");
  t.finish({ type: "draw" });
  for (const kind of ["flowerPig", "readyPayment", "taxRefund"])
    assert(
      t.ledger.some((e) => e.kind === kind),
      kind,
    );
  assert.equal(
    t.scores.reduce((a, b) => a + b),
    0,
  );
  const pattern = scoreHand(
    ready(),
    h(0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6),
  );
  assert(
    pattern.patterns.includes("sevenPairs") &&
      pattern.patterns.includes("pure") &&
      pattern.amount === 8,
  );

  const sim = new Table(318, 32),
    replay = new Table(318, 32);
  let steps = 0,
    won = 0;
  while (!sim.ended) {
    if (sim.result) {
      sim.begin();
      replay.begin();
      continue;
    }
    const codes = sim.options.map((_, s) => choose(sim.decision(s)));
    sim.step(codes);
    replay.step(codes);
    steps++;
    assert(steps < 1200 && sim.scores.reduce((a, b) => a + b) === 0);
    const v = sim.view();
    assert.deepEqual(plain(replay.view()), plain(v));
    for (const [s, p] of v.players.entries()) {
      if (s && !p.wonOrder) assert.equal(p.hand.length, 0);
      if (p.wonOrder) assert.equal(sim.options[s].length, 0);
    }
    if (sim.result) won += sim.wins.length;
  }
  const saved = { version: 1, mode: "riichi", seed: 1, salt: 2, moves: [] };
  const restore = (save) =>
    games.mahjongRules.restoreArchive({
      version: 1,
      mode: "riichi",
      tables: { riichi: save },
    })?.tables.riichi;
  assert.deepEqual(plain(restore(saved).lineup), Array(3).fill("mortal"));
  for (const lineup of [
    ["tanyao", "mortal", "tanyao"],
    Array(3).fill("tanyao"),
    Array(3).fill("mortal"),
  ]) {
    assert.deepEqual(plain(restore({ ...saved, lineup }).lineup), lineup);
    games.mahjongAssets = {
      files: { riichi: ["worker.mjs", "mortal.onnx", "tanyao.onnx"] },
    };
    const files = games.mahjongRules.filesFor("riichi", lineup);
    assert.equal(files.includes("mortal.onnx"), lineup.includes("mortal"));
    assert.equal(files.includes("tanyao.onnx"), lineup.includes("tanyao"));
  }
  assert(!restore({ ...saved, lineup: ["other", "mortal", "mortal"] }));
  console.log(
    "sichuan",
    JSON.stringify({
      hands: sim.round + 1,
      winners: won,
      steps,
      scores: sim.scores,
    }),
  );
}
