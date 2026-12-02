import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { HangzhouTable } from "../../mahjong/hangzhou/runtime.mjs";

export async function verifyHangzhou(directory, ort) {
  const hz = path.join(directory, "hangzhou");
  const { loadPyodide } = await import(
    pathToFileURL(path.join(hz, "pyodide.mjs"))
  );
  const py = await loadPyodide({ indexURL: hz });
  await py.loadPackage("numpy");
  const files = {};
  for (const name of await fs.readdir(hz)) {
    if (name.startsWith("r2600.onnx.") || name === "table.zip")
      files["hangzhou/" + name] = new Uint8Array(
        await fs.readFile(path.join(hz, name)),
      );
  }
  const t = await HangzhouTable.open(ort, files, 42, 3, py);
  py.runPython(`
from mj.env import Game
from mj.fan import calc_fan, settle_scores
from mj.hu import GOD
from mj.router_action_capture import request_options

g = Game([None]*4, seed=17)
g.next_decision()
assert len(g.wall) + sum(len(p.hand) for p in g.players) == 136
assert g.wall_remaining() == 63
player = g.players[0]
player.hand = ["1w","2w","3w"] * 4 + [GOD]
g._refresh_baotou(player)
assert player.god_baotou
player.hand.append(GOD)
g._do_discard(0, GOD)
assert (player.chain, player.piao_count, g.catch_play_circle) == (1, 1, 0)
assert [g.in_catch_play(i) for i in range(4)] == [False, True, True, True]
g.cur_turn, g.cur_drawn = 1, "2w"
g.players[1].hand.append("2w")
assert list(request_options("choose_discard", g._view(1), (), None)[4].nonzero()[0]) == [1]
player.god_baotou = False
g._do_discard(0, GOD)
assert (player.chain, player.piao_count, g.catch_play_circle) == (0, 0, 0)

g.catch_play_circle = -1
g.players[1].hand = ["2w","3w"] + ["2b","3b","4b"]*3 + ["4w","5w"]
for chows in (1,2):
    g.pending_decision = None
    g.players[1].chi_count = chows
    g._cursor = {"phase":"chi", "tile":"1w", "discarder":0}
    assert (g.next_decision()["method"] == "choose_chi") == (chows == 1)
luxury = ["1w"]*4 + ["2w","2w","3w","3w","4b","4b","5b","5b"] + [GOD]*2
assert calc_fan(luxury, chain_count=3,piao_count=2,baotou=True)[0] == 4 * 8 * 2 * 2
assert settle_scores(0,0,1,1) == [24,-8,-8,-8]
assert settle_scores(1,0,1,1) == [-8,10,-1,-1]
draw = Table(15,7)
draw.game.wall = draw.game.wall[:20]
assert draw.game.wall_remaining() == 0
draw.game._end_draw()
draw.game.pending_decision = None
draw.advance()
assert draw.scores == [0]*4
draw.begin()
assert draw.dealer == draw.game.dealer == 0
`);
  const reference = JSON.parse(
    await fs.readFile(
      new URL("./hangzhou-reference.json", import.meta.url),
      "utf8",
    ),
  );
  const replay = new HangzhouTable(ort, t.session, py.runPython("Table(42,3)"));
  let decisions = 0;
  let dealer = 0;
  for (let round = 0; round < 4; round++) {
    let index = 0;
    assert.equal(t.view().dealer, dealer);
    while (!t.result) {
      assert.ok(++decisions < 1800);
      const seat = t.view().turnSeat,
        opts = t.options[seat];
      assert.ok(opts.length);
      if (round === 0 && index === 1) {
        t.table.inputs();
        const keys = Object.keys(reference.opening);
        const mem = t.table.feeds(
          JSON.stringify(keys.map((k) => "current__" + k)),
          0,
        );
        const buffer = mem.getBuffer("u8");
        try {
          for (const [name, , type, offset, count] of JSON.parse(
            t.table.metadata,
          )) {
            const data = buffer.data.subarray(
              offset,
              offset + count * (type === "int64" ? 8 : 4),
            );
            assert.equal(
              createHash("sha256").update(data).digest("hex"),
              reference.opening[name.slice(9)],
              name,
            );
          }
        } finally {
          buffer.release();
          mem.destroy();
        }
      }
      for (const p of t.view().players.slice(1)) assert.deepEqual(p.hand, []);
      const code = seat
        ? await t.choice(seat)
        : (opts.find((a) => a.code === 140) ?? opts[0]).code;
      assert.deepEqual(
        [seat, code],
        reference.moves[round][index++],
        `upstream round ${round + 1}, decision ${index}`,
      );
      const codes = [-1, -1, -1, -1];
      codes[seat] = code;
      t.step(codes);
      replay.step(codes);
      assert.deepEqual(t.view(), replay.view());
    }
    assert.equal(
      t.result.delta.reduce((a, b) => a + b, 0),
      0,
    );
    assert.equal(t.view().round, round);
    assert.equal(t.ended, round === 3);
    assert.equal(index, reference.moves[round].length);
    if (t.result.type === "hora") dealer = t.result.seat;
    console.log("Hangzhou r2600 hand", round + 1, t.result.type, decisions);
    if (round < 3) {
      t.begin();
      replay.begin();
    }
  }
  await t.session.release();
  replay.table.destroy();
  t.table.destroy();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = path.resolve(
    process.argv.includes("--published") ? "_site" : "",
    "assets/vendor/mahjong",
  );
  const url = (name) => pathToFileURL(path.join(dir, name)).href;
  const ort = await import(url("ort.wasm.min.mjs"));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await fs.readFile(
    path.join(dir, "ort-wasm-simd-threaded.wasm"),
  );
  ort.env.wasm.wasmPaths = { mjs: url("ort-wasm-simd-threaded.mjs") };
  await verifyHangzhou(dir, ort);
}
