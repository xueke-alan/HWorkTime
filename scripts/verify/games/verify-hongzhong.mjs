import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

export async function verifyHongzhong(root) {
  const games = {};
  vm.runInNewContext(
    await fs.readFile(
      path.join(root, "assets/js/games/mahjong-hongzhong.js"),
      "utf8",
    ),
    { WorkTimeApp: { games } },
  );
  const { Table, missing, choose } = games.hongzhongEngine();
  const hand = (...tiles) => {
    const h = Array(28).fill(0);
    for (const i of tiles) h[i]++;
    return h;
  };
  const base = [0, 1, 2, 9, 10, 11, 18, 19, 20];
  for (const tail of [
    [4, 4, 27, 8, 8],
    [4, 4, 4, 8, 27],
    [3, 5, 27, 8, 8],
    [27, 7, 8, 3, 3],
    [7, 7, 27, 27, 27],
  ])
    assert.equal(missing(hand(...base, ...tail), 0), 0);
  assert.equal(
    missing(hand(0, 0, 2, 2, 4, 4, 9, 9, 12, 12, 19, 19, 23, 27), 0),
    0,
  );
  assert.equal(missing(hand(...base, 4, 4, 7, 13, 26), 0), 2);
  assert.equal(
    missing(hand(7, 7, 8, 8, 9, 9, 12, 12, 19, 19, 23), 1) > 0,
    true,
  );
  const pick = (table, s, type, tile) => {
    const a = table.options[s].find(
      (v) => v.type === type && (tile === undefined || v.tile === tile),
    );
    assert(a, type);
    return a.code;
  };
  const play = (table, s, type, tile) =>
    table.step(
      Array.from({ length: 4 }, (_, i) =>
        i === s
          ? pick(table, s, type, tile)
          : table.options[i].length
            ? pick(table, i, "none")
            : -1,
      ),
    );
  function fixture() {
    const t = new Table(1, 2);
    for (const p of t.players) {
      p.hand = hand();
      p.melds = [];
      p.river = [];
    }
    t.actor = 0;
    t.drawn = 8;
    t.wall = [0, 4, 8, 27, 3];
    t.scores.fill(0);
    return t;
  }
  // A complete set of physical tiles on a fresh deal.
  const t = new Table(3, 18);
  for (let i = 0; i < 28; i++)
    assert.equal(
      t.wall.filter((x) => x === i).length +
        t.players.reduce((n, p) => n + p.hand[i], 0),
      4,
    );
  const wait = [...base, 5, 5, 5, 8];
  const rob = fixture();
  rob.players[0].hand = hand(8);
  rob.players[0].melds.push({ type: "pon", tile: 8 });
  for (const s of [1, 3]) rob.players[s].hand = hand(...wait);
  rob.turn();
  play(rob, 0, "kakan", 8);
  rob.step([-1, pick(rob, 1, "hora"), -1, pick(rob, 3, "hora")]);
  assert.equal(rob.result.seat, 1);
  assert.deepEqual([...rob.scores], [-27, 27, 0, 0]);
  assert.deepEqual([...rob.result.kongDelta], [0, 0, 0, 0]);
  assert.equal(rob.players[0].melds[0].type, "pon");
  assert.equal(rob.result.hits, 4);
  const ordinary = fixture();
  ordinary.players[0].hand = hand(8, 27);
  ordinary.players[1].hand = hand(...wait);
  ordinary.players[2].hand = hand(8, 8, 8);
  ordinary.turn();
  play(ordinary, 0, "dahai", 8);
  assert.equal(ordinary.options[1].length, 0);
  assert.deepEqual(
    Array.from(ordinary.options[2], (a) => a.type),
    ["pon", "daiminkan", "none"],
  );
  play(ordinary, 2, "daiminkan", 8);
  assert.deepEqual([...ordinary.kongDelta], [-3, 0, 3, 0]);
  assert.equal(ordinary.drawn, 3);
  assert.equal(ordinary.players[0].river.length, 0);
  const empty = fixture();
  empty.players[0].hand = hand(4, 4, 4, 4, 27, 27, 27, 27);
  empty.turn();
  assert(!empty.options[0].some((a) => a.type === "ankan" && a.tile === 27));
  play(empty, 0, "ankan", 4);
  assert.deepEqual([...empty.scores], [6, -2, -2, -2]);
  assert(empty.view().players[0].melds[0].every((tile) => tile === "5m"));
  empty.wall = [];
  empty.draw(1);
  assert.equal(empty.result.type, "draw");
  assert.deepEqual([...empty.result.kongDelta], [6, -2, -2, -2]);
  const added = fixture();
  added.players[0].hand = hand(8);
  added.players[0].melds.push({ type: "pon", tile: 8 });
  added.turn();
  play(added, 0, "kakan", 8);
  assert.deepEqual([...added.scores], [3, -1, -1, -1]);
  assert.equal(added.drawn, 3);
  const last = fixture();
  last.players[0].hand = hand(...wait, 8);
  last.wall = [0, 1];
  last.turn();
  play(last, 0, "hora");
  assert.equal(last.result.birds.length, 2);
  assert.deepEqual([...last.result.baseDelta], [3, -1, -1, -1]);
  assert.deepEqual([...last.result.birdDelta], [6, -2, -2, -2]);
  const noWall = fixture();
  noWall.wall = [];
  noWall.players[0].hand = hand(1, 1, 1, 1, 3);
  noWall.turn();
  assert(!noWall.options[0].some((a) => a.type === "ankan"));
  const lucky = new Table(4339, 32);
  assert.equal(lucky.phase, "opening");
  play(
    lucky,
    lucky.options.findIndex((list) => list.length),
    "hora",
  );
  assert.equal(lucky.result.kind, "fourRed");
  const before = t.decision(0),
    choice = choose(before);
  [t.players[1].hand, t.players[2].hand] = [
    t.players[2].hand,
    t.players[1].hand,
  ];
  t.wall.reverse();
  assert.deepEqual(t.decision(0), before);
  assert.equal(choose(t.decision(0)), choice);

  // Start the exact embedded worker in isolation, including the published build.
  const seed = 318,
    salt = 32;
  function worker() {
    let reply;
    const self = {
      postMessage(value) {
        reply = JSON.parse(JSON.stringify(value));
      },
    };
    vm.runInNewContext(
      "(" + games.hongzhongEngine.toString() + ")().listen()",
      { self },
    );
    return (data) => {
      self.onmessage({ data });
      assert(!reply.error, reply.error);
      return reply;
    };
  }
  const send = worker(),
    mirror = new Table(seed, salt);
  const moves = [],
    results = [];
  let state = send({ type: "init", seed, salt, moves });
  let resumed = false;
  while (!state.view.ended) {
    assert(moves.length < 1200);
    assert(state.view.players.slice(1).every((p) => !p.hand.length));
    assert.deepEqual(
      state.view.players.map((p) => p.count),
      Array.from(mirror.players, (p) => p.hand.reduce((n, c) => n + c, 0)),
    );
    assert.equal(
      state.view.players.reduce((n, p) => n + p.score, 0),
      0,
    );
    if (state.view.result) {
      results.push(state.view.round);
      state = send({ type: "next" });
      mirror.begin();
    } else {
      state = send({ type: "step", code: choose(mirror.decision(0)) });
      mirror.step(state.move);
    }
    moves.push(state.move);
    assert.deepEqual(JSON.parse(JSON.stringify(mirror.view())), state.view);
    if (!resumed && state.view.round === 1 && state.move !== "next") {
      const replay = worker()({ type: "init", seed, salt, moves });
      assert.deepEqual(replay.view, state.view);
      assert.deepEqual(replay.actions, state.actions);
      resumed = true;
    }
  }
  results.push(state.view.round);
  assert.deepEqual(results, [0, 1, 2, 3]);
  assert.deepEqual(
    worker()({ type: "init", seed, salt, moves }).view,
    state.view,
  );
  console.log(
    "hongzhong",
    JSON.stringify({
      hands: results.length,
      steps: moves.length,
      scores: state.view.players.map((p) => p.score),
    }),
  );
}
