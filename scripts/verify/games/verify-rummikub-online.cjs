"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const app = {
  games: {},
  services: {
    sharedFolderTransport: {
      newId: () => webcrypto.randomUUID().replaceAll("-", ""),
    },
  },
};
const context = vm.createContext({
  WorkTimeApp: app,
  crypto: webcrypto,
  structuredClone,
});
for (const file of [
  "rummikub-rules",
  "rummikub-grid",
  "rummikub-ai",
  "table-rules",
  "table-online",
  "rummikub-online",
])
  vm.runInContext(
    fs.readFileSync(path.join(root, "assets/js/games", file + ".js"), "utf8"),
    context,
  );
const G = app.games;
const rules = G.tableRules("rummikub");
const protocol = G.createRummikubProtocol({
  ...rules,
  create: () => G.rummikubRules.create(4, "normal", 123, false),
});
const room = { roomId: "f".repeat(32), config: { players: 4, seats: 4 } };
const actors = ["1", "2", "3", "4"].map((digit) => digit.repeat(32));
let state = protocol.replay(room.config, actors, () => null);
const records = [];
function append(command, seat) {
  assert(command);
  const record = {
    ...command.event,
    roomId: room.roomId,
    actorId: actors[seat],
    seat,
  };
  record.eventId = protocol.eventId(room, record);
  if (state.deal)
    assert.equal(record.eventId, protocol.expectedEvent(room, state));
  assert(protocol.quietEvent(record));
  state = protocol.replay(
    room.config,
    actors,
    (slot, check) => {
      if (slot !== record.slot) return null;
      assert(check(record));
      return record;
    },
    () => 0,
    state.deal ? state : undefined,
  );
  records.push(record);
  assert.equal(state.head, record.eventId);
}
const local = { seat: 0, actorId: actors[0] };
append(
  protocol.command(room, { state, locked: true }, local, { type: "start" }),
  0,
);
const seat = state.turn;
const tile = state.deal.hands[seat][0];
const active = { seat, actorId: actors[seat] };
const send = (move) =>
  append(
    protocol.command(room, { state, locked: true }, active, {
      type: "move",
      head: state.head,
      move,
    }),
    seat,
  );
const target = G.rummikubGrid.slotForCell(2, -1);
const start = performance.now();
for (let i = 0; i < 10000; i++) {
  send(i % 2 ? { type: "reset" } : { type: "edit", layout: [[target, tile]] });
  assert.equal(state.draft.length, i % 2 ? 0 : 1);
  assert.equal(state.turn, seat);
}
assert.equal(
  new Set(records.map((record) => record.eventId)).size,
  records.length,
);
const restored = protocol.replay(room.config, actors, (slot, check) => {
  const record = records[Number(slot.slice(10))];
  if (!record) return null;
  assert(check(record));
  return record;
});
assert.equal(JSON.stringify(restored), JSON.stringify(state));
for (let i = 0; i < actors.length; i++) {
  const view = { state: structuredClone(state) };
  protocol.project(room, view, { seat: i });
  assert.equal(
    JSON.stringify(view.state.position.hand),
    JSON.stringify(state.deal.hands[i]),
  );
  assert.equal(
    JSON.stringify(view.state.position.draft),
    JSON.stringify(state.draft),
  );
  assert(!Object.hasOwn(view.state.position, "deck"));
  assert(!Object.hasOwn(view.state.position, "hands"));
}
const compatible = G.createPrivateRummikubProtocol(rules);
const oldRoom = { ...room, rules: 2 };
assert(compatible.compatibleRules.includes(oldRoom.rules));
const legacyReplay = compatible.replay(
  room.config,
  actors,
  (slot, check) => {
    const record = records[Number(slot.slice(10))];
    if (!record) return null;
    assert(check(record));
    return record;
  },
  () => 0,
  undefined,
  oldRoom,
);
assert.equal(JSON.stringify(legacyReplay), JSON.stringify(state));
console.log(
  `Rummikub: 10,000 ordered edits and resets, unique IDs, full recovery and seat projections passed in ${Math.round(performance.now() - start)}ms.`,
);
