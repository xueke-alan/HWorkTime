"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const { performance } = require("node:perf_hooks");
const {
  diskDirectory,
  memoryStore,
  memoryDirectory,
} = require("../../lib/game-online-test-fixtures.cjs");

const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const baseline = process.argv.includes("--baseline");
const latency = process.argv.includes("--latency") ? 5 : 0;
const idFor = (n) => n.toString(16).padStart(32, "0");

function journalDatabase(reads) {
  const data = new Map();
  const database = {
    close() {},
    transaction() {
      let pending = 0;
      const tx = {
        objectStore: () => ({
          get(key) {
            reads.push(key);
            return request(() => structuredClone(data.get(key)));
          },
          put(value, key) {
            return request(() => {
              data.set(key, structuredClone(value));
              return key;
            });
          },
        }),
      };
      function request(action) {
        const result = {};
        pending++;
        queueMicrotask(() => {
          result.result = action();
          result.onsuccess?.();
          if (!--pending) tx.oncomplete();
        });
        return result;
      }
      return tx;
    },
  };
  return {
    open() {
      const request = { result: database };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
}

async function verifySoak(app, advance, currentTime) {
  const { sharedFolderTransport: transfer, gameOnlineSession: sessions } =
    app.services;
  const controls = { permission: true };
  const directory = memoryDirectory(controls, () => Date.now() + currentTime());
  const hostTransport = transfer.open(directory),
    guestTransport = transfer.open(directory);
  const roomId = transfer.newId(),
    creator = idFor(1),
    guest = idFor(2);
  const code = await hostTransport.reserveRoomCode(roomId);
  const game = app.games.createBoardProtocol({
    id: "soak-test",
    create: () => ({ turn: 1, status: "playing", count: 0 }),
    play(position, move) {
      return move === position.count + 1
        ? { ...position, turn: 3 - position.turn, count: move }
        : null;
    },
  });
  await hostTransport.createRoom(roomId, {
    roomId,
    creator,
    protocol: 4,
    hostName: "Host",
    code,
    game: game.id,
    config: {},
    rules: 1,
  });
  const store = transfer.store();
  await store.save("room:" + roomId, {
    actorId: creator,
    seat: 0,
    pending: null,
    privateState: null,
  });
  let lastGuest = transfer.newId();
  await guestTransport.writeRecord(roomId, {
    roomId,
    eventId: lastGuest,
    actorId: guest,
    seat: 1,
    slot: "join",
    type: "join",
    payload: "Guest",
    parentId: null,
  });
  await guestTransport.writePresence(roomId, guest, [lastGuest]);
  let snapshot;
  const session = sessions.open({
    transport: hostTransport,
    store,
    game,
    roomId,
    mode: "resume",
    onChange(value) {
      snapshot = value;
    },
  });
  await session.start();
  globalThis.gc?.();
  const heapBefore = process.memoryUsage().heapUsed;
  const start = performance.now();
  let moves = 0;
  for (let second = 1; second <= 7200; second++) {
    const poll = advance(1000);
    if (second === 3600) {
      controls.permission = false;
      await poll();
      assert.equal(snapshot.status, "Permission");
      controls.permission = true;
      await session.start(true);
    } else {
      if (second % 60 === 0) {
        moves++;
        if (snapshot.view.state.turn === 0) {
          await session.submit({
            type: "move",
            head: snapshot.view.state.head,
            move: moves,
          });
          assert.equal(snapshot.status, "Connected");
          continue;
        }
        lastGuest = transfer.newId();
        await guestTransport.writeRecord(roomId, {
          roomId,
          eventId: lastGuest,
          actorId: guest,
          seat: 1,
          slot: "move:" + moves,
          type: "move",
          parentId: snapshot.view.state.head,
          payload: moves,
        });
      }
      if (second % 2 === 0)
        await guestTransport.writePresence(roomId, guest, [lastGuest]);
      await poll();
    }
    assert.equal(snapshot.status, "Connected");
    assert.equal(snapshot.view.state.position.count, moves);
  }
  const diagnostics = session.diagnostics();
  assert.equal(
    diagnostics.fullReplays,
    1,
    "Audits and reconnecting retain the confirmed state",
  );
  assert.equal(diagnostics.incrementalReplays, moves);
  assert.equal(diagnostics.eventCount, moves + 1);
  session.dispose();
  const elapsedMs = Math.round(performance.now() - start);
  globalThis.gc?.();
  const heapAfter = process.memoryUsage().heapUsed;
  if (typeof globalThis.gc === "function")
    assert.ok(
      heapAfter - heapBefore < 16 * 1024 * 1024,
      "Retained heap grew unexpectedly during the two-hour simulation",
    );
  return {
    simulatedHours: 2,
    moves,
    elapsedMs,
    heapGcSampled: typeof globalThis.gc === "function",
    heapBeforeBytes: heapBefore,
    heapAfterBytes: heapAfter,
    diagnostics,
  };
}

async function main() {
  const app = { games: {}, services: {} };
  let poll;
  let clock = 0;
  const context = vm.createContext({
    WorkTimeApp: app,
    crypto,
    TextEncoder,
    structuredClone,
    performance: { now: () => clock },
    setTimeout(callback) {
      poll = callback;
    },
    clearTimeout() {},
  });
  for (const file of [
    "services/shared-folder-transport.js",
    "services/game-online-session.js",
    "games/board-online.js",
  ])
    vm.runInContext(
      await fs.readFile(path.join(root, "assets/js", file), "utf8"),
      context,
    );
  const { sharedFolderTransport: transfer, gameOnlineSession: sessions } =
    app.services;
  if (!baseline) {
    const reads = [];
    context.indexedDB = journalDatabase(reads);
    const journal = transfer.store();
    const key = "room:journal-test";
    const revision = await journal.save(key, {
      baseline: [[idFor(1), "checksum"]],
    });
    const unchanged = await journal.readCurrent(key, revision);
    assert.equal(unchanged.revision, revision);
    assert.ok(!Object.hasOwn(unchanged, "record"));
    assert.deepEqual(reads, ["revision:" + key]);
    const nextRevision = await transfer.store().save(key, { baseline: [] });
    const updated = await journal.readCurrent(key, revision);
    assert.equal(updated.revision, nextRevision);
    assert.equal(updated.record.baseline.length, 0);
  }
  const folder = await fs.mkdtemp(
    path.join(os.tmpdir(), "hworktime-online-load-"),
  );
  const controls = { permission: true };
  const transport = transfer.open(diskDirectory(folder, controls));
  const results = [];
  try {
    for (const count of [100, 500, 1000, 2000]) {
      let plays = 0;
      const game = app.games.createBoardProtocol({
        id: "load-test",
        create: () => ({ turn: 1, status: "playing", count: 0 }),
        play(position, move) {
          plays++;
          return move === position.count + 1
            ? { ...position, turn: 3 - position.turn, count: move }
            : null;
        },
      });
      const roomId = transfer.newId(),
        creator = idFor(1),
        guest = idFor(2);
      const room = {
        roomId,
        creator,
        protocol: 1,
        game: game.id,
        rules: 1,
        config: {},
      };
      await transport.createRoom(roomId, room);
      const memory = memoryStore();
      let journalReads = 0,
        journalWrites = 0;
      const store = {
        read(key) {
          journalReads++;
          return memory.read(key);
        },
        save(key, value) {
          journalWrites++;
          return memory.save(key, value);
        },
      };
      await store.save("room:" + roomId, {
        actorId: creator,
        seat: 0,
        pending: null,
        privateState: null,
      });
      const events = [
        {
          roomId,
          eventId: idFor(3),
          actorId: guest,
          seat: 1,
          slot: "join",
          type: "join",
          parentId: null,
          payload: null,
        },
      ];
      for (let i = 1; i <= count; i++)
        events.push({
          roomId,
          eventId: idFor(i + 3),
          actorId: i % 2 ? creator : guest,
          seat: (i + 1) % 2,
          slot: "move:" + i,
          type: "move",
          parentId: i === 1 ? null : idFor(i + 2),
          payload: i,
        });
      for (let i = 0; i < events.length; i += 32)
        await Promise.all(
          events.slice(i, i + 32).map(async (value) => {
            const checksum = await transfer.digest(JSON.stringify(value));
            await fs.writeFile(
              path.join(
                folder,
                "rooms",
                roomId,
                "events",
                value.eventId + ".json",
              ),
              JSON.stringify({ value, checksum }),
            );
          }),
        );
      let snapshot;
      const session = sessions.open({
        transport,
        store,
        game,
        roomId,
        mode: "resume",
        onChange(value) {
          snapshot = value;
        },
      });
      await session.start();
      assert.equal(snapshot.status, "Connected");
      assert.equal(snapshot.view.state.position.count, count);
      const reset = () => {
        controls.eventScans =
          controls.eventStats =
          controls.eventReads =
          plays =
            0;
        journalReads = journalWrites = 0;
      };
      reset();
      clock += 175;
      await poll();
      const idle = {
        scans: controls.eventScans,
        reads: controls.eventReads,
        plays,
        journalReads,
        journalWrites,
      };
      reset();
      const start = performance.now();
      controls.eventDelayMs = latency;
      await session.submit({
        type: "move",
        head: snapshot.view.state.head,
        move: count + 1,
      });
      controls.eventDelayMs = 0;
      const submit = {
        milliseconds: Math.round(performance.now() - start),
        stats: controls.eventStats,
        reads: controls.eventReads,
        plays,
        journalReads,
        journalWrites,
      };
      assert.equal(snapshot.status, "Connected");
      assert.equal(snapshot.view.state.position.count, count + 1);
      if (!baseline) {
        assert.equal(idle.reads, 0);
        assert.equal(idle.plays, 0);
        assert.ok(submit.stats <= 3, JSON.stringify(submit));
        assert.ok(submit.plays <= 2, JSON.stringify(submit));
        assert.equal(
          submit.journalWrites,
          2,
          "Journal pending and confirmation are two durable writes",
        );
        assert.equal(session.diagnostics().fullReplays, 1);
      }
      results.push({ events: count, idle, submit });
      session.dispose();
    }
    if (!baseline) {
      const game = app.games.createBoardProtocol({
        id: "long-game",
        create: () => ({ turn: 1, status: "playing", count: 0 }),
        play(position, move) {
          return move === position.count + 1
            ? { ...position, turn: 3 - position.turn, count: move }
            : null;
        },
      });
      const roomId = transfer.newId();
      const creator = idFor(1),
        guest = idFor(2);
      const code = await transport.reserveRoomCode(roomId);
      const room = {
        roomId,
        creator,
        protocol: 4,
        hostName: "Host",
        code,
        game: game.id,
        rules: 1,
        config: {},
      };
      const second = transfer.open(diskDirectory(folder, controls));
      await transport.createRoom(roomId, room);
      const store = transfer.store();
      await store.save("room:" + roomId, {
        actorId: creator,
        seat: 0,
        pending: null,
        privateState: null,
      });
      const shards = path.join(folder, "rooms", roomId, "events");
      for (let i = 0; i < 16; i++)
        await fs.mkdir(path.join(shards, i.toString(16)), { recursive: true });
      // Deliberately spread the history over every shard and exceed the old limit.
      const moveId = (n) => (n % 16).toString(16) + idFor(n + 3).slice(1);
      const count = 2300;
      const records = [
        {
          roomId,
          eventId: moveId(0),
          actorId: guest,
          seat: 1,
          slot: "join",
          type: "join",
          parentId: null,
          payload: "Guest",
        },
      ];
      for (let i = 1; i <= count; i++)
        records.push({
          roomId,
          eventId: moveId(i),
          actorId: i % 2 ? creator : guest,
          seat: (i + 1) % 2,
          slot: "move:" + i,
          type: "move",
          parentId: i === 1 ? null : moveId(i - 1),
          payload: i,
        });
      for (let i = 0; i < records.length; i += 32)
        await Promise.all(
          records.slice(i, i + 32).map(async (value) => {
            const checksum = await transfer.digest(JSON.stringify(value));
            await fs.writeFile(
              path.join(shards, value.eventId[0], value.eventId + ".json"),
              JSON.stringify({ value, checksum }),
            );
          }),
        );
      await second.writePresence(roomId, guest, [moveId(count)]);
      let snapshot;
      const open = () =>
        sessions.open({
          transport,
          store,
          game,
          roomId,
          mode: "resume",
          onChange(value) {
            snapshot = value;
          },
        });
      let session = open();
      await session.start();
      assert.equal(snapshot.status, "Connected");
      assert.equal(snapshot.view.state.position.count, count);
      assert.equal(await transport.resolveRoomCode(code), roomId);
      assert.equal(
        (await transport.listRecords(roomId)).records.length,
        count + 1,
      );
      controls.eventScans = controls.eventReads = 0;
      clock += 175;
      await poll();
      assert.equal(
        controls.eventScans,
        0,
        "An upgraded peer can poll by hint without enumerating history",
      );
      assert.equal(controls.eventReads, 0);
      await session.submit({
        type: "move",
        head: snapshot.view.state.head,
        move: count + 1,
      });
      const remoteMove = async (number, hint = true) => {
        const record = {
          roomId,
          eventId: transfer.newId(),
          actorId: guest,
          seat: 1,
          slot: "move:" + number,
          type: "move",
          parentId: snapshot.view.state.head,
          payload: number,
        };
        await second.writeRecord(roomId, record, true);
        if (hint) await second.writePresence(roomId, guest, [record.eventId]);
        return record;
      };
      await remoteMove(count + 2);
      controls.eventScans = controls.eventReads = 0;
      clock += 175;
      await poll();
      assert.equal(snapshot.view.state.position.count, count + 2);
      assert.equal(controls.eventScans, 0);
      assert.equal(controls.eventReads, 1);
      await session.submit({
        type: "move",
        head: snapshot.view.state.head,
        move: count + 3,
      });
      await remoteMove(count + 4, false);
      clock += 1100;
      await poll();
      assert.equal(
        snapshot.view.state.position.count,
        count + 4,
        "Periodic enumeration discovers events after missed hints",
      );
      controls.eventReads = 0;
      clock += 30000;
      await poll();
      assert.ok(controls.eventReads > 0 && controls.eventReads <= 64);
      assert.ok(session.diagnostics().auditRemaining > 0);
      const audit = session.diagnostics();
      assert.equal(snapshot.status, "Connected");
      assert.equal(snapshot.view.state.position.count, count + 4);
      session.dispose();
      let observer;
      context.FileSystemObserver = class {
        constructor(notify) {
          this.notify = notify;
        }
        async observe(_handle, options) {
          assert.equal(options.recursive, true);
          observer = this;
        }
        disconnect() {
          this.disconnected = true;
        }
      };
      session = open();
      await session.start();
      assert.equal(snapshot.status, "Connected");
      assert.equal(snapshot.view.state.position.count, count + 4);
      assert.equal(
        await sessions.checkResume({ transport, store, game, roomId }),
        "Ready",
      );
      await session.submit({
        type: "move",
        head: snapshot.view.state.head,
        move: count + 5,
      });
      const unannounced = await remoteMove(count + 6, false);
      assert.ok(observer);
      controls.eventScans = controls.eventReads = 0;
      observer.notify([
        {
          type: "appeared",
          relativePathComponents: [
            unannounced.eventId[0],
            unannounced.eventId + ".json",
          ],
        },
      ]);
      const deadline = performance.now() + 5000;
      while (snapshot.view.state.position.count !== count + 6) {
        assert.ok(
          performance.now() < deadline,
          "An observer notification reads the specific event",
        );
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      assert.equal(controls.eventScans, 0);
      assert.equal(controls.eventReads, 1);
      const deliveries = [];
      for (let number = count + 7; number <= count + 25; number += 2) {
        await session.submit({
          type: "move",
          head: snapshot.view.state.head,
          move: number,
        });
        const started = performance.now();
        controls.eventDelayMs = latency;
        await remoteMove(number + 1);
        clock += 175;
        await poll();
        controls.eventDelayMs = 0;
        assert.equal(snapshot.view.state.position.count, number + 1);
        deliveries.push(performance.now() - started);
      }
      deliveries.sort((a, b) => a - b);
      const finalCount = count + 26;
      const damagedPath = path.join(
        shards,
        moveId(10)[0],
        moveId(10) + ".json",
      );
      const original = await fs.readFile(damagedPath);
      await fs.unlink(damagedPath);
      await session.syncNow();
      assert.equal(snapshot.status, "Sync");
      assert.equal(snapshot.view.state.position.count, finalCount);
      await fs.writeFile(damagedPath, original);
      await session.syncNow();
      assert.equal(snapshot.status, "Connected");
      const longResult = {
        protocol: room.protocol,
        moves: snapshot.view.state.position.count,
        deliveryP95Ms: Math.round(
          deliveries[Math.ceil(deliveries.length * 0.95) - 1],
        ),
        simulatedEventDelayMs: latency,
        audit,
        diagnostics: session.diagnostics(),
      };
      session.dispose();
      assert.equal(observer.disconnected, true);
      delete context.FileSystemObserver;
      // The old protocol is still readable and old presence files have no hint.
      const legacyId = transfer.newId();
      const legacyCode = await transport.reserveRoomCode(legacyId);
      await transport.createRoom(legacyId, {
        ...room,
        roomId: legacyId,
        protocol: 3,
        code: legacyCode,
      });
      const join = { ...records[0], roomId: legacyId };
      await transport.writeRecord(legacyId, join);
      await store.save("room:" + legacyId, {
        actorId: creator,
        seat: 0,
        pending: null,
        privateState: null,
      });
      await transport.writePresence(legacyId, guest);
      const oldPulse = { pulse: transfer.newId() };
      await fs.writeFile(
        path.join(folder, "rooms", legacyId, "presence", guest + ".json"),
        JSON.stringify({
          value: oldPulse,
          checksum: await transfer.digest(JSON.stringify(oldPulse)),
        }),
      );
      const legacy = sessions.open({
        transport,
        store,
        game,
        roomId: legacyId,
        mode: "resume",
        onChange(value) {
          snapshot = value;
        },
      });
      await legacy.start();
      assert.equal(snapshot.status, "Connected");
      controls.eventScans = 0;
      clock += 175;
      await poll();
      assert.equal(
        controls.eventScans,
        1,
        "An older peer retains regular directory discovery",
      );
      legacy.dispose();
      const day = 86400000;
      const cleanup = async (when) => {
        while (await sessions.cleanupRooms(transport, game, when)) {}
      };
      const elapsed = Date.now();
      await cleanup(elapsed + 8 * day);
      await cleanup(elapsed + 9 * day);
      await assert.rejects(transport.readRoom(roomId), { code: "RoomRetired" });
      await assert.rejects(transport.resolveRoomCode(code), {
        code: "RoomMissing",
      });
      await cleanup(elapsed + 40 * day);
      await assert.rejects(fs.access(path.dirname(shards)), { code: "ENOENT" });
      results.push(longResult);
      if (process.argv.includes("--soak"))
        results.push(
          await verifySoak(
            app,
            (ms) => {
              clock += ms;
              return poll;
            },
            () => clock,
          ),
        );
    }
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
  console.log(JSON.stringify(results, null, 2));
}

main().catch((failure) => {
  console.error(failure);
  process.exitCode = 1;
});
