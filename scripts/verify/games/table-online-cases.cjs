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
  } else if (id === "uno") {
    click(byTitle("draw") ?? p.select(".table-board button:enabled"));
  } else if (id === "rummikub") click(p.select('[data-tm="draw"]'));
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

async function openRoom(peers, until, seats = peers.length) {
  const host = peers[0];
  await Promise.all(peers.map((p) => p.lobby()));
  const fields = () => host.picker.data.sections[0].fields;
  fields()[0].onChange(peers.length);
  if (seats > peers.length) fields()[1].onChange(seats);
  host.control("create").click();
  await until(
    () =>
      host.snapshot()?.status === "Connected" &&
      (host.room.managedLobby || host.status()?.startsWith("waitingPlayers")),
    "create room",
  );
  if (host.protocol.hostStart) {
    assert(
      ["waitingHostAction", "waitingPlayers 1 " + peers.length].includes(
        host.status(),
      ),
    );
    assert(host.control("start").disabled);
  }
  await Promise.all(
    peers.slice(1).map(async (p) => {
      p.select(".sea-room-join input").value = host.room.code;
      p.control("join").click();
      await until(
        () => p.control("join").textContent === "onlineConfirmJoin",
        "preview",
      );
      p.control("join").click();
      await until(() => p.snapshot()?.status === "Connected", "joined");
    }),
  );
  if (host.room.managedLobby && !host.protocol.hostStart) {
    await until(() => !host.control("start").disabled, "host can lock roster");
    host.control("start").click();
    await until(
      () => peers.every((p) => p.snapshot()?.view?.locked),
      "locked roster",
    );
  }
}

// The second seat opens with two runs and splits one to go out on the next turn.
function fixedDeal(G, { seats }) {
  const R = G.rummikubRules;
  const s = R.create(seats, "normal", 123, false);
  const run = (color, from) =>
    Array.from({ length: 14 - from }, (_, i) => R.tileId(color, from + i));
  const hand = [...run(0, 6), ...run(1, 8)];
  s.deck = R.tiles.map((t) => t.id).filter((id) => !hand.includes(id));
  s.hands = s.hands.map((_, i) => (i === 1 ? hand : s.deck.splice(-14)));
  s.turn = 1;
  return s;
}

async function verifyRummikub(
  { player, directory, until, controls },
  count,
  seats,
) {
  const peers = Array.from({ length: count }, (_, i) =>
    player("rummikub", "Player" + i, directory, fixedDeal),
  );
  const host = peers[0];
  try {
    for (const p of peers)
      assert(
        p.picker.historyHost.querySelector('[data-action="rummikub-history"]'),
      );
    host.picker.historyHost
      .querySelector('[data-action="rummikub-history"]')
      .click();
    await until(
      () => host.select(".tm-history"),
      "open match history from left column",
    );
    assert(host.picker.page.hidden);
    host.select(".tm-history-header button").click();
    assert(!host.picker.page.hidden);
    await openRoom(peers, until, seats);
    await until(() => !host.control("start").disabled, "room ready");
    host.control("start").click();
    await until(
      () => peers.every((p) => p.select(".tm-table")),
      "all seats entered",
    );
    for (const p of peers) {
      assert.equal(p.all(".tm-seat").length, seats);
      assert.equal(p.all(".tm-seat[data-mine=true]").length, 1);
      assert.equal(p.all(".tm-seat-opening").length, seats);
      assert.equal((await p.history.list()).length, 0);
      assert(!p.state().position.replayKey);
      if (p.snapshot().local.seat > 0) {
        assert(!p.snapshot().local.privateState.replayKey);
        assert(!p.snapshot().local.privateState.deal);
      }
      assert(!p.state().deal);
    }
    const guest = peers.find((p) => p.snapshot().local.seat === 1);
    if (count >= 3) {
      const snapshot = guest.snapshot();
      const foreign = structuredClone(snapshot.view);
      delete foreign.state.position;
      foreign.state.frame.payload.boxes[0] =
        foreign.state.frame.payload.boxes[1];
      await assert.rejects(
        guest.protocol.project(guest.room, foreign, snapshot.local),
      );
      const premature = structuredClone(snapshot.view);
      delete premature.state.position;
      premature.state.frame.payload.ended = true;
      await assert.rejects(
        guest.protocol.project(guest.room, premature, snapshot.local),
      );
    }
    if (count !== 3) {
      const tile = guest.state().position.hand[0];
      const position = guest.G.rummikubGrid.slotForCell(0, 1);
      controls.eventReads = controls.eventWrites = controls.eventScans = 0;
      await guest.submit({ type: "edit", layout: [[position, tile]] });
      await until(
        () => peers.every((p) => p.state().position.draft.length === 1),
        "shared placement",
      );
      assert.equal(controls.eventWrites, 2);
      for (const peer of peers) {
        assert.equal(
          JSON.stringify(peer.state().position.draft),
          JSON.stringify([[position, tile]]),
        );
        assert(peer.select("[data-staged=true]"));
      }
      guest.select('[data-tm="draw"]').click();
      const nextHuman = 2 % count;
      await until(
        () => peers.every((p) => p.state().position.turn === nextHuman),
        "draw and computer turns",
      );
      return;
    }
    const { hand } = guest.state().position;
    const click = (action) => {
      const el = guest.select('[data-tm="' + action + '"]');
      assert(el && !el.disabled, action);
      el.click();
    };
    function place(ids, row, col) {
      for (const id of ids)
        guest.select('[data-tm="select"][data-tile-id="' + id + '"]').click();
      const slot = guest.G.rummikubGrid.slotForCell(row, col);
      guest.select('[data-tm="cell"][data-slot="' + slot + '"]').click();
    }
    place(hand.slice(1, 8), 0, 1);
    assert(guest.select("[data-staged=true]"));
    await until(
      () => peers.every((p) => p.select("[data-staged=true]")),
      "shared hint",
    );
    click("reset");
    await until(
      () => peers.every((p) => !p.select("[data-staged=true]")),
      "shared reset",
    );
    controls.eventReads = controls.eventWrites = controls.eventScans = 0;
    place(hand.slice(1, 8), 0, 1);
    await until(
      () => peers.every((p) => p.all("[data-staged=true]").length === 7),
      "shared placement",
    );
    assert.equal(
      controls.eventWrites,
      2,
      "encrypted request and confirmed frame",
    );
    for (const p of peers)
      assert.equal(
        JSON.stringify(p.state().position.draft),
        JSON.stringify(guest.state().position.draft),
      );
    const beforeRetry = guest.state().path.length;
    controls.failNext = true;
    click("reset");
    place(hand.slice(1, 8), 0, 1);
    await until(
      () =>
        peers.every(
          (p) =>
            p.state().path.length === beforeRetry + 2 &&
            p.all("[data-staged=true]").length === 7,
        ),
      "ordered queued operations recover after an interrupted write",
    );
    controls.permission = false;
    try {
      await guest.sync();
      assert.equal(guest.snapshot().status, "Permission");
      assert(guest.select('[data-tm="draw"]').disabled);
    } finally {
      controls.permission = true;
    }
    guest.instance.pause();
    guest.instance.resume();
    await guest.sync();
    assert.equal(guest.all("[data-staged=true]").length, 7);
    assert.equal(host.all("[data-staged=true]").length, 7);
    place(hand.slice(8), 1, 0);
    click("play");
    await until(
      () => peers.every((p) => p.state().position.turn === 2),
      "open",
    );
    for (const seat of [2, 0]) {
      const current = peers.find((p) => p.snapshot().local.seat === seat);
      current.select('[data-tm="draw"]').click();
      await until(
        () => peers.every((p) => p.state().position.turn === (seat + 1) % 3),
        "advance turn",
      );
    }
    place(hand.slice(5, 8), 2, 0);
    place([hand[0]], 0, 0);
    const disconnected = peers.find((p) => p.snapshot().local.seat === 2);
    disconnected.instance.pause();
    click("play");
    await until(
      () =>
        host.state().winner === "finished" &&
        guest.state().winner === "finished",
      "connected players settled",
    );
    assert.equal((await disconnected.history.list()).length, 0);
    disconnected.instance.resume();
    await disconnected.sync();
    await until(
      () => peers.every((p) => p.state().winner === "finished"),
      "settle",
    );
    for (const p of peers) {
      assert.equal(p.state().position.board.length, 3);
      assert.equal(p.state().position.winners[0], 1);
      assert.equal(p.all(".tm-seat-score").length, 3);
      assert(!p.select(".tm-seat-tiles, [data-tm=next-game]"));
      assert.deepEqual(p.saves, []);
      const match = await p.history.get(p.room.roomId);
      assert(match, "every player archives the completed match");
      assert.equal(match.steps.length, 5);
      assert.equal(match.steps[0].deal.hands.length, 3);
      assert.equal(match.result.winners[0], 1);
      if (p === guest) {
        const snapshot = p.snapshot();
        const damaged = structuredClone(snapshot.view);
        delete damaged.state.historyStatus;
        delete damaged.state.position;
        const frame = damaged.accepted.find((event) => event.type === "frame");
        const sealed = frame.payload.history;
        frame.payload.history =
          (sealed[0] === "A" ? "B" : "A") + sealed.slice(1);
        await p.protocol.project(p.room, damaged, snapshot.local);
        assert.equal(damaged.state.historyStatus, "waiting");
      }
      await p.sync();
      assert.equal((await p.history.list()).length, 1);
      await p.history.remove(p.room.roomId);
      await p.sync();
      assert.equal((await p.history.list()).length, 0);
    }
  } finally {
    peers.forEach((p) => p.dispose());
  }
}

module.exports = async function ({ player, directory, until, copy, controls }) {
  for (const [count, seats] of [
    [3, 3],
    [4, 4],
    [2, 4],
  ]) {
    await verifyRummikub({ player, directory, until, controls }, count, seats);
    console.log(
      "rummikub host start verified",
      count,
      "players",
      seats,
      "seats",
    );
  }
  for (const [id, count] of Object.entries({
    memory: 2,
    "twenty-four": 3,
    uno: 8,
    paodekuai: 2,
    doudizhu: 3,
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
      await openRoom(peers, until);
      if (id === "rummikub") {
        const guest = peers[1];
        await until(
          () =>
            !host.control("start").disabled &&
            guest.status()?.startsWith("waitingHost"),
          "host ready",
        );
        assert(!host.control("start").hidden);
        assert(guest.control("start").hidden);
        assert(!host.state().frame && !guest.state().frame);
        assert.equal(
          await guest.protocol.command(
            guest.room,
            guest.snapshot().view,
            guest.snapshot().local,
            { type: "start" },
          ),
          null,
        );
        host.control("start").click();
        host.control("start").click();
        await until(
          () => peers.every((p) => p.select(".tm-table")),
          "automatic entry after deal",
        );
        assert.equal(host.state().path.length, 1);
        assert.equal(
          await host.protocol.command(
            host.room,
            host.snapshot().view,
            host.snapshot().local,
            { type: "start" },
          ),
          null,
        );
      }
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
      {
        assert.equal(
          resumable({ ...local.privateState, publicKey: "" }),
          false,
        );
        assert.equal(resumable({ ...local.privateState, deal: null }), false);
        const ahead = { ...local.privateState, index: view.state.path.length };
        assert.equal(resumable(ahead), false);
        assert.equal(
          resumable(ahead, { type: "frame", parentId: view.state.head }),
          true,
        );
      }
      assert.equal(host.replay([{ value: null }]).conflict, true);
      for (const [seat, p] of peers.entries()) {
        assert.equal(p.snapshot().local.seat, seat);
        assert(p.state().position, id + " keys exchanged");
        assert.equal(p.snapshot().local.privateState.key.extractable, false);
        if (seat > 0) assert(!p.snapshot().local.privateState.deal);
        if (id === "rummikub") {
          assert(p.picker.page.hidden);
          assert.equal(p.all(".tm-seat").length, host.room.config.seats);
          assert.equal(p.all(".tm-rack [data-tile-id]").length, 14);
          assert(p.select(".tm-board-grid"));
          assert(!p.select('[data-tm="restart"], [data-tm="pause"]'));
          assert.equal(
            p.select('[data-tm="draw"]').disabled,
            seat !== p.state().position.turn,
          );
          p.select('[data-tm="sort"][data-value="sets"]').click();
          assert.equal(
            p.select('[data-tm="sort"][aria-pressed="true"]').dataset.value,
            "sets",
          );
          continue;
        }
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
      const deal = () =>
        id === "rummikub"
          ? host.snapshot().local.privateState.deal.deal
          : host.snapshot().local.privateState.deal;
      const inspect = () => {
        for (const [seat, p] of peers.entries()) {
          assert.equal(p.state().head, host.state().head);
          assert.deepEqual(
            copy(
              id === "rummikub"
                ? Object.fromEntries(
                    Object.keys(rules.view(deal(), seat)).map((key) => [
                      key,
                      p.state().position[key],
                    ]),
                  )
                : p.state().position,
            ),
            copy(rules.view(deal(), seat)),
          );
          assert.deepEqual(p.saves, []);
        }
        for (const event of host.snapshot().view.accepted) {
          if (event.type === "frame") {
            assert.deepEqual(Object.keys(event.payload).sort(), [
              "boxes",
              "ended",
              ...(id === "rummikub" ? ["history"] : []),
            ]);
            if (id === "rummikub")
              assert.match(event.payload.history, /^[A-Za-z0-9+/]+=*$/);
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
          const move =
            id === "rummikub"
              ? actor.G.rummikubRules.drawAction(pos)
              : rules.bot(structuredClone(deal()));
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
      const back =
        id === "rummikub" ? '[data-tm="room"]' : ".table-head > button";
      last.select(back).click();
      assert(!last.picker.page.hidden);
      if (id === "rummikub") {
        await last.sync();
        assert(!last.picker.page.hidden && !last.select(".tm-table"));
        last.control("enter").click();
        assert(last.select(".tm-table"));
        last.select(back).click();
      }
      last.control("leave").click();
      await until(() => !last.control("resume").hidden, id + " previous");
      if (id === "rummikub") {
        last.control("resume").click();
        await until(() => last.select(".tm-table"), "resume dealt hand");
        inspect();
      }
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
