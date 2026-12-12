"use strict";
const assert = require("node:assert/strict");

// Use the same real directory transport and separate device journals as the
// board tests. The test driver alone has access to every seat.
function solve24(R, cards, moves = []) {
  const slots = R.board({ deck: cards, outcomes: [], moves });
  if (!slots) return;
  if (moves.length === 3) {
    const [n, d] = slots.find(Boolean).value;
    return n === 24 && d === 1 ? moves : null;
  }
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      if (i !== j && slots[i] && slots[j])
        for (const op of R.ops) {
          const solved = solve24(R, cards, [...moves, [i, op, j]]);
          if (solved) return solved;
        }
}

function playFromTable(id, p, move) {
  const byTitle = (key) =>
    p
      .all(".table-board button:enabled")
      .find((b) => b.textContent.trim().split(" ")[0] === key);
  const click = (button) => {
    assert(button && !button.disabled, id + " expected enabled table control");
    button.click();
  };
  if (id === "twenty-four") {
    if (move === "impossible") return click(byTitle("impossible"));
    for (const [a, op, b] of move) {
      click(p.select('[data-slot="' + a + '"]'));
      click(byTitle(op));
      click(p.select('[data-slot="' + b + '"]'));
    }
  } else if (id === "mahjong") {
    click(
      p.select(".table-rack button:enabled") ??
        byTitle("hora") ??
        byTitle("none"),
    );
  } else if (id === "uno") {
    click(byTitle("draw") ?? p.select(".table-board button:enabled"));
  } else if (id === "rummikub") click(byTitle("draw"));
  else if (id === "doudizhu")
    click(p.all(".table-board button:enabled").at(-1));
  else {
    if (byTitle("hint")) {
      click(byTitle("hint"));
      click(byTitle("play"));
    } else click(byTitle("pass"));
  }
}

async function exerciseRules(id, G) {
  const rules = G.tableRules(id);
  const seats = rules.max;
  let deal = rules.create({ players: seats, seats });
  if (id === "memory") {
    assert(rules.view(deal, 0).faces.every((v) => v === null));
    while (!rules.view(deal, 0).winners) {
      const a = deal.board.deck.findIndex(
        (face) => !deal.board.matched.includes(face),
      );
      const b = deal.board.deck.lastIndexOf(deal.board.deck[a]);
      rules.play(deal, a);
      rules.play(deal, b);
    }
    assert.equal(deal.scores[0], 8);
  } else if (id === "twenty-four") {
    for (let i = 0; i < seats; i++) {
      assert.equal(rules.view(deal, i).cards, undefined);
      assert(rules.play(deal, "ready", i));
    }
    for (let n = 0; n < 13; n++) {
      const view = rules.view(deal, 0);
      const answer = solve24(G.twentyFourRules, view.cards) || "impossible";
      assert.equal(rules.play(deal, [], 0), null);
      assert(rules.play(deal, answer, n % seats));
    }
    assert.equal(
      deal.scores.reduce((a, b) => a + b),
      13,
    );
  } else {
    for (let n = 0; n < 600 && !rules.view(deal, 0).winners; n++) {
      const turn = rules.view(deal, 0).turn;
      const action = rules.bot(deal);
      const next = await rules.play(deal, action, turn);
      assert(next, id + " illegal AI move " + JSON.stringify(action));
      deal = structuredClone(next);
    }
  }
  assert(rules.view(deal, 0).winners, id + " did not settle");
}

module.exports = async function ({ player, directory, until, copy }) {
  for (const [id, count] of Object.entries({
    memory: 2,
    "twenty-four": 3,
    uno: 8,
    paodekuai: 2,
    doudizhu: 3,
    mahjong: 4,
    rummikub: 2,
  })) {
    const peers = Array.from({ length: count }, (_, i) =>
      player(id, "Seat" + i, directory),
    );
    const host = peers[0];
    const sync = async () => {
      await Promise.all(peers.map((p) => p.sync()));
      await until(
        () => peers.every((p) => p.snapshot()?.status !== "Busy"),
        id + " pending action",
      );
      for (const p of peers)
        assert.equal(
          p.snapshot().status,
          "Connected",
          id + " " + p.snapshot().status,
        );
    };
    try {
      await exerciseRules(id, host.G);
      await Promise.all(peers.map((p) => p.lobby()));
      host.picker.data.sections[0].fields[0].onChange(count);
      host.control("create").click();
      await until(() => host.status() === "waitingPlayers", id + " create");
      await Promise.all(
        peers.slice(1).map(async (p) => {
          p.select(".sea-room-join input").value = host.room.code;
          p.control("join").click();
          await until(
            () => p.control("join").textContent === "onlineConfirmJoin",
            id + " preview",
          );
          p.control("join").click();
          await until(
            () => p.snapshot()?.status === "Connected",
            id + " joined",
          );
        }),
      );
      for (let n = 0; n < 8 && !peers.every((p) => p.state()?.position); n++)
        await sync();
      peers.sort((a, b) => a.snapshot().local.seat - b.snapshot().local.seat);
      const rules = host.G.tableRules(id);
      const { local, view } = host.snapshot();
      const resumable = (privateState, pending = null) =>
        host.protocol.canResume(host.room, view.state, {
          ...local,
          privateState,
          pending,
        });
      assert.equal(resumable(local.privateState), true);
      assert.equal(resumable({ ...local.privateState, publicKey: "" }), false);
      assert.equal(resumable({ ...local.privateState, deal: null }), false);
      const ahead = { ...local.privateState, index: view.state.path.length };
      assert.equal(resumable(ahead), false);
      assert.equal(
        resumable(ahead, { type: "frame", parentId: view.state.head }),
        true,
      );
      assert.equal(host.replay([{ value: null }]).conflict, true);
      for (const [seat, p] of peers.entries()) {
        assert.equal(p.snapshot().local.seat, seat);
        assert(p.state().position, id + " keys exchanged");
        assert.equal(p.snapshot().local.privateState.key.extractable, false);
        if (seat > 0) assert(!p.snapshot().local.privateState.deal);
        p.control("enter").click();
        assert(p.picker.page.hidden);
        assert(!p.select(".table-game").hidden);
        assert.equal(p.all(".table-seat").length, host.room.config.seats);
      }

      if (id === "twenty-four") {
        for (
          let n = 0;
          n < 16 && peers.some((p) => p.state().position.waiting);
          n++
        )
          await sync();
        assert(peers.every((p) => p.state().position.round === 0));
      }
      const deal = () => host.snapshot().local.privateState.deal;
      const inspect = () => {
        for (const [seat, p] of peers.entries()) {
          assert.equal(p.state().head, host.state().head);
          assert.deepEqual(
            copy(p.state().position),
            copy(rules.view(deal(), seat)),
          );
          assert.deepEqual(p.saves, []);
        }
        for (const event of host.snapshot().view.accepted) {
          if (event.type === "frame") {
            assert.deepEqual(Object.keys(event.payload).sort(), [
              "boxes",
              "ended",
            ]);
            assert.equal(event.payload.boxes.length, count - 1);
            for (const value of event.payload.boxes)
              assert.match(value, /^[A-Za-z0-9+/]+=*$/);
          }
          if (event.type === "request")
            assert.equal(typeof event.payload, "string");
        }
      };
      for (let n = 0; n < (id === "twenty-four" ? 13 : 6); n++) {
        const head = host.state().head;
        const pos = host.state().position;
        if (pos.winners) break;
        const turn = id === "twenty-four" ? (n + 1) % count : pos.turn;
        const actor = peers[turn];
        if (id === "memory") {
          const index = pos.faces.findIndex(
            (face, i) => !pos.matched[i] && (face === null || pos.reveal),
          );
          if (n === 0) actor.all(".table-flip")[index].click();
          else await actor.submit(index);
        } else if (id === "twenty-four") {
          const answer =
            solve24(host.G.twentyFourRules, pos.cards) || "impossible";
          if (n === 0) {
            await Promise.all(peers.slice(1).map((p) => p.submit(answer)));
          } else if (n === 1) playFromTable(id, actor, answer);
          else await actor.submit(answer);
        } else if (actor) {
          const move = rules.bot(structuredClone(deal()));
          if (n === 0) playFromTable(id, actor, move);
          else await actor.submit(move);
        }
        for (let spin = 0; spin < 5 && host.state().head === head; spin++)
          await sync();
        assert.notEqual(host.state().head, head, id + " failed to advance");
        await Promise.all(peers.slice(1).map((p) => p.sync()));
        if (id === "twenty-four")
          assert.equal(
            host.state().position.scores.reduce((a, b) => a + b),
            n + 1,
          );
        inspect();
      }

      if (id === "twenty-four") assert.equal(host.state().winner, "finished");
      // Even a valid box for a different seat is unusable with this device's key.
      if (count >= 3) {
        const peer = peers[1],
          snap = peer.snapshot();
        const view = structuredClone(snap.view);
        delete view.state.position;
        view.state.frame.payload.boxes[0] = view.state.frame.payload.boxes[1];
        await assert.rejects(
          peer.protocol.project(peer.room, view, snap.local),
        );
      }
      const last = peers.at(-1);
      last.instance.pause();
      last.instance.resume();
      await last.sync();
      assert.equal(last.snapshot().local.seat, count - 1);
      last.select(".table-head > button").click();
      assert(!last.picker.page.hidden);
      last.control("leave").click();
      await until(() => !last.control("resume").hidden, id + " previous");
      if (id === "uno") {
        last.control("resume").click();
        await until(
          () => last.snapshot()?.peerActive && last.status() === "allPresent",
          id + " rejoin",
        );
        last.control("enter").click();
        await until(() => last.picker.page.hidden, id + " re-enter");
        inspect();
      }
      console.log(id + " private table verified (" + count + " players)");
    } finally {
      peers.forEach((p) => p.dispose());
    }
  }
};
