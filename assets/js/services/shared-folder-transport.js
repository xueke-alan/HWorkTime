"use strict";

WorkTimeApp.services.sharedFolderTransport = (() => {
  const id = (value) =>
    typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
  const eventFileName = /^[a-f0-9]{32}\.json$/;
  const eventShard = /^[a-f0-9]$/;
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const roomCode = (value) =>
    typeof value === "string" &&
    /^(?:[0-9]{3}|[2-9A-HJ-NP-Z]{3})$/i.test(value);
  const codeAt = (index) =>
    [10, 5, 0].map((shift) => alphabet[(index >> shift) & 31]).join("");
  const cleanupCursors = new WeakMap();
  const localHistoryLimit = 3;
  const localCleanupBatch = 10;
  const hex = (bytes) =>
    Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const newId = () => hex(crypto.getRandomValues(new Uint8Array(16)));
  const error = (code) => Object.assign(new Error(code), { code });
  function normalizeNickname(value) {
    if (typeof value !== "string") return "";
    const name = value.normalize("NFKC").trim();
    return name &&
      Array.from(name).length <= 24 &&
      !/[\p{Cc}\p{Cf}]/u.test(name)
      ? name
      : "";
  }
  async function digest(text) {
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(text),
    );
    return hex(new Uint8Array(bytes));
  }

  function supported() {
    return typeof window.showDirectoryPicker === "function";
  }

  function selectDirectory(startIn) {
    if (!supported()) throw error("Unsupported");
    return window.showDirectoryPicker({
      id: "game-online",
      mode: "readwrite",
      startIn,
    });
  }

  const serverName = "server";
  const serverDataName =
    "H7q2Km9P-w3Nz6TbR-V4h8Xs2C-p6Yj3FaQ-M9r5Du7L-k2Wg8Ze4-S6n3Bx9J-t5Pc7Av2";
  const serverGroups = ["rooms", "room-codes", "probes"];
  const serverInfoFile = "server-info.json";
  const folderAlphabet =
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const folderName = /^(?:[a-z0-9]{8}-){7}[a-z0-9]{8}$/i;

  function serverAddress(value) {
    const address = typeof value === "string" ? value.trim() : "";
    const segments = address.split(".");
    return segments.length === 4 &&
      segments.every(
        (segment) =>
          /^(0|[1-9]\d{0,2})$/.test(segment) && Number(segment) < 256,
      )
      ? { address, path: "\\\\" + address + "\\" + serverName }
      : null;
  }

  function randomFolderName() {
    let name = "";
    while (name.length < 64) {
      for (const byte of crypto.getRandomValues(new Uint8Array(64))) {
        if (byte < 248) name += folderAlphabet[byte % 62];
        if (name.length === 64) break;
      }
    }
    return name.match(/.{8}/g).join("-");
  }

  async function checkServerLayout(directory) {
    await Promise.all(
      serverGroups.map((group) => directory.getDirectoryHandle(group)),
    );
  }

  async function serverData(server) {
    try {
      const directory = await server.getDirectoryHandle(serverDataName);
      await checkServerLayout(directory);
      return directory;
    } catch (failure) {
      if (["NotFoundError", "TypeMismatchError"].includes(failure.name))
        throw error("InvalidServer");
      throw failure;
    }
  }

  async function prepareServer(root) {
    const server = await root.getDirectoryHandle(serverName, { create: true });
    const names = new Set([serverDataName.toLowerCase()]);
    let before = 0;
    let after = 0;
    const countName = (name) => {
      const first = name[0].toUpperCase();
      before += Number(first < "H");
      after += Number(first > "H");
    };
    for await (const [name, entry] of server.entries()) {
      if (!folderName.test(name) || names.has(name.toLowerCase())) continue;
      if (entry.kind !== "directory") throw error("InvalidServer");
      names.add(name.toLowerCase());
      countName(name);
    }
    if (names.size + Math.max(0, 24 - before) + Math.max(0, 24 - after) > 64)
      throw error("InvalidServer");
    while (names.size < 64) {
      const name = randomFolderName();
      const first = name[0].toUpperCase();
      if (
        names.has(name.toLowerCase()) ||
        !/[A-Z]/.test(name) ||
        !/[a-z]/.test(name) ||
        !/\d/.test(name) ||
        names.size +
          Math.max(0, 24 - before - Number(first < "H")) +
          Math.max(0, 24 - after - Number(first > "H")) >=
          64
      )
        continue;
      await server.getDirectoryHandle(name, { create: true });
      names.add(name.toLowerCase());
      countName(name);
    }
    const directory = await server.getDirectoryHandle(serverDataName, {
      create: true,
    });
    for (const group of serverGroups)
      await directory.getDirectoryHandle(group, { create: true });
    return directory;
  }

  async function isPaused(directory) {
    try {
      await directory.getDirectoryHandle("paused");
      return true;
    } catch (failure) {
      if (failure.name === "NotFoundError") return false;
      throw failure;
    }
  }

  async function serverStatus(directory) {
    try {
      if (!(await open(directory).checkPermission())) return "Permission";
      const [paused] = await Promise.all([
        isPaused(directory),
        checkServerLayout(directory),
      ]);
      return paused ? "Paused" : "Available";
    } catch (failure) {
      return ["NotAllowedError", "SecurityError"].includes(failure.name)
        ? "Permission"
        : "Unavailable";
    }
  }

  function open(directory, { guest = false } = {}) {
    const roomProtocols = new Map();
    const roomHandles = new Map();
    async function checkAvailable() {
      if (guest && (await isPaused(directory))) throw error("Paused");
    }

    async function checkPermission(request = false) {
      const options = { mode: "readwrite" };
      return (
        (await (request
          ? directory.requestPermission(options)
          : directory.queryPermission(options))) === "granted"
      );
    }

    async function watchProbe(probeId, onResult, signal) {
      if (!id(probeId)) throw error("ProbeCode");
      const Observer = globalThis.FileSystemObserver;
      if (typeof Observer !== "function") throw error("ProbeWatchUnsupported");
      const probes = await directory.getDirectoryHandle("probes", {
        create: true,
      });
      if (signal.aborted) return;
      const name = probeId + ".json";
      let timer;
      let stopped = false;
      let notified = false;
      const observer = new Observer((changes) => {
        if (stopped) return;
        if (changes.some(({ type }) => type === "errored")) {
          finish("ProbeWatchFailed");
        } else if (
          changes.some(
            ({ relativePathComponents: path, type }) =>
              ["appeared", "modified", "moved"].includes(type) &&
              path?.length === 1 &&
              path[0] === name,
          )
        ) {
          notified = true;
          void verify();
        }
      });

      function stop() {
        stopped = true;
        clearTimeout(timer);
        observer.disconnect();
        signal.removeEventListener("abort", stop);
      }

      function finish(result) {
        if (stopped) return;
        stop();
        onResult(result);
      }

      async function verify(expired = false) {
        let valid;
        try {
          valid = (await read(probes, name)).value?.probeId === probeId;
        } catch (failure) {
          if (failure.name !== "NotFoundError" && failure.code !== "Damaged") {
            finish("ProbeWatchFailed");
            return;
          }
        }
        // A creation notification can arrive before the complete file is readable.
        if (valid) finish(notified ? "ProbeNotified" : "ProbeNoNotice");
        else if (expired) finish("ProbeMissing");
      }

      signal.addEventListener("abort", stop, { once: true });
      try {
        await observer.observe(probes);
      } catch {
        stop();
        throw error("ProbeWatchFailed");
      }
      if (stopped) observer.disconnect();
      else timer = setTimeout(() => void verify(true), 90000);
    }

    const fileAt = async (parent, name) =>
      (await parent.getFileHandle(name)).getFile();

    async function decode(file) {
      if (file.size > 16384) throw error("Damaged");
      const text = await file.text();
      let record;
      try {
        record = JSON.parse(text);
      } catch {
        throw error("Damaged");
      }
      if (
        !record ||
        record.value === undefined ||
        (await digest(JSON.stringify(record.value))) !== record.checksum
      )
        throw error("Damaged");
      return { ...record, size: file.size, modified: file.lastModified };
    }

    const read = async (parent, name) => decode(await fileAt(parent, name));

    async function optionalFile(parent, name) {
      try {
        return await fileAt(parent, name);
      } catch (failure) {
        if (failure.name !== "NotFoundError") throw failure;
        return null;
      }
    }

    async function optionalRecord(parent, name) {
      const file = await optionalFile(parent, name);
      return file && decode(file);
    }

    async function write(
      parent,
      name,
      value,
      { replace = false, fresh = false, confirm = true } = {},
    ) {
      const body = JSON.stringify(value);
      const checksum = await digest(body);
      const text = JSON.stringify({ checksum, value });
      if (!replace && !fresh) {
        try {
          const existing = await read(parent, name);
          if (existing.checksum === checksum) return existing;
          throw error("Conflict");
        } catch (failure) {
          // A retry may encounter the incomplete file from its own failed write.
          if (failure.name !== "NotFoundError" && failure.code !== "Damaged")
            throw failure;
        }
      }
      if (new TextEncoder().encode(text).length > 16384) throw error("Damaged");
      await checkAvailable();
      const handle = await parent.getFileHandle(name, { create: true });
      const stream = await handle.createWritable();
      try {
        await stream.write(text);
        await stream.close();
      } catch (failure) {
        await stream.abort().catch(() => {});
        throw failure;
      }
      if (!confirm)
        return {
          value,
          checksum,
          size: new TextEncoder().encode(text).length,
          modified: Date.now(),
        };
      const written = await read(parent, name);
      if (written.checksum !== checksum) throw error("Conflict");
      return written;
    }

    async function roomDirectory(roomId, create = false) {
      if (!id(roomId)) throw error("RoomCode");
      if (create) await checkAvailable();
      else if (roomHandles.has(roomId)) return roomHandles.get(roomId);
      const rooms = await directory.getDirectoryHandle("rooms", { create });
      const parent = await rooms.getDirectoryHandle(roomId, { create });
      if (roomHandles.size >= 32) {
        const oldest = roomHandles.keys().next().value;
        roomHandles.delete(oldest);
        roomProtocols.delete(oldest);
      }
      roomHandles.set(roomId, parent);
      return parent;
    }

    async function activeClaims(claims) {
      const active = [];
      for await (const name of claims.keys()) {
        if (!name.endsWith(".json") || !id(name.slice(0, -5))) continue;
        const roomId = name.slice(0, -5);
        const release = await optionalRecord(claims, roomId + ".released");
        if (release?.value.roomId !== roomId) active.push(roomId);
      }
      return active;
    }

    async function resolveRoomCode(code) {
      if (!roomCode(code)) throw error("RoomCode");
      const codes = await directory.getDirectoryHandle("room-codes");
      const claims = await codes.getDirectoryHandle(code.toUpperCase());
      const active = await activeClaims(claims);
      if (active.length > 1) throw error("RoomCodeConflict");
      const [roomId] = active;
      if (!roomId) throw error("RoomMissing");
      const claim = await read(claims, roomId + ".json");
      if (claim.value?.roomId !== roomId) throw error("Damaged");
      return roomId;
    }

    async function reserveRoomCode(roomId) {
      if (!id(roomId)) throw error("Damaged");
      await checkAvailable();
      const codes = await directory.getDirectoryHandle("room-codes", {
        create: true,
      });
      const capacity = 32 ** 3;
      const offset = Number.parseInt(roomId.slice(0, 8), 16) % capacity;
      const step =
        (Number.parseInt(roomId.slice(8, 16), 16) | 1) & (capacity - 1);
      for (let index = 0; index < capacity; index++) {
        const code = codeAt((offset + index * step) % capacity);
        let claims;
        try {
          claims = await codes.getDirectoryHandle(code);
          if ((await activeClaims(claims)).length) continue;
        } catch (failure) {
          if (failure.name !== "NotFoundError") throw failure;
          await checkAvailable();
          claims = await codes.getDirectoryHandle(code, { create: true });
        }
        // Separate claim files preserve both attempts if two devices race.
        await write(claims, roomId + ".json", { roomId });
        try {
          if ((await resolveRoomCode(code)) === roomId) return code;
        } catch (failure) {
          if (failure.code !== "RoomCodeConflict") throw failure;
          await write(claims, roomId + ".released", { roomId });
        }
      }
      throw error("RoomCodesFull");
    }

    async function ensureRoomOpen(parent) {
      if (await optionalFile(parent, "retired.json"))
        throw error("RoomRetired");
    }

    async function eventLayout(parent, roomId) {
      if (!roomProtocols.has(roomId)) {
        const room = (await read(parent, "room.json")).value;
        if (room.roomId !== roomId) throw error("Damaged");
        roomProtocols.set(roomId, room.protocol);
      }
      return {
        events: await parent.getDirectoryHandle("events"),
        sharded: roomProtocols.get(roomId) >= 4,
      };
    }

    async function eventDirectory(layout, eventId, create = false) {
      return layout.sharded
        ? layout.events.getDirectoryHandle(eventId[0], { create })
        : layout.events;
    }

    async function* eventNames(layout) {
      for await (const name of layout.events.keys()) {
        if (!layout.sharded && eventFileName.test(name)) {
          yield [layout.events, name];
        } else if (layout.sharded && eventShard.test(name)) {
          const shard = await layout.events.getDirectoryHandle(name);
          for await (const entry of shard.keys()) {
            if (eventFileName.test(entry) && entry[0] === name)
              yield [shard, entry];
          }
        }
      }
    }

    function watchRecords(roomId, onChange) {
      const Observer = globalThis.FileSystemObserver;
      if (typeof Observer !== "function") return;
      let stopped = false;
      let observer;
      const stop = () => {
        stopped = true;
        observer?.disconnect();
      };
      async function start() {
        const parent = await roomDirectory(roomId);
        const layout = await eventLayout(parent, roomId);
        if (stopped) return;
        observer = new Observer((changes) => {
          if (stopped) return;
          if (changes.some(({ type }) => type === "errored")) stop();
          else {
            const ids = new Set();
            for (const { type, relativePathComponents: path } of changes) {
              if (
                type === "unknown" ||
                type === "moved" ||
                (layout.sharded &&
                  path?.length === 1 &&
                  eventShard.test(path[0]))
              ) {
                onChange(null);
                return;
              }
              const name = path?.at(-1);
              if (
                path?.length === (layout.sharded ? 2 : 1) &&
                eventFileName.test(name) &&
                (!layout.sharded || path[0] === name[0])
              )
                ids.add(name.slice(0, -5));
            }
            if (ids.size) onChange([...ids]);
          }
        });
        await observer.observe(layout.events, { recursive: layout.sharded });
        if (stopped) observer.disconnect();
      }
      void start().catch(stop);
      return stop;
    }

    async function listRecords(
      roomId,
      cache,
      audit = false,
      namesOnly = false,
      targets = null,
      {
        maxDuration = Infinity,
        keepGoing = () => true,
        optionalTargets = [],
      } = {},
    ) {
      const parent = await roomDirectory(roomId);
      await ensureRoomOpen(parent);
      if (targets?.length === 0 && cache)
        return {
          get records() {
            return [...cache.values()];
          },
          incomplete: [],
          changed: false,
          replaced: false,
          processed: 0,
        };
      const layout = await eventLayout(parent, roomId);
      const records = [];
      const incomplete = [];
      const seen = new Set();
      let changed = false;
      let replaced = false;
      const limit = layout.sharded ? 65536 : 2048;
      async function inspect(events, name) {
        if (!keepGoing()) throw error("Inactive");
        if (seen.size >= limit) throw error("Damaged");
        const eventId = name.slice(0, -5);
        seen.add(eventId);
        const previous = cache?.get(eventId);
        // Committed records are immutable. Full scans still check existing files.
        if (namesOnly && previous) {
          records.push(previous);
          return;
        }
        try {
          const file = await fileAt(events, name);
          const record =
            !audit &&
            Number.isFinite(file.lastModified) &&
            previous?.size === file.size &&
            previous.modified === file.lastModified
              ? previous
              : await decode(file);
          if (record.value?.eventId !== eventId) throw error("Conflict");
          const differs =
            !previous ||
            record.checksum !== previous.checksum ||
            record.modified !== previous.modified;
          if (differs) changed = true;
          if (previous && differs) replaced = true;
          cache?.set(eventId, record);
          records.push(record);
        } catch (failure) {
          if (failure.code !== "Damaged" && failure.name !== "NotFoundError")
            throw failure;
          if (previous) changed = replaced = true;
          cache?.delete(eventId);
          if (
            failure.name !== "NotFoundError" ||
            previous ||
            !optionalTargets.includes(eventId)
          )
            incomplete.push(eventId);
        }
      }
      if (targets) {
        if (!cache) throw error("Damaged");
        async function readTarget(eventId) {
          try {
            await inspect(
              await eventDirectory(layout, eventId),
              eventId + ".json",
            );
          } catch (failure) {
            if (failure.name !== "NotFoundError") throw failure;
            const removed = cache.delete(eventId);
            if (removed) changed = replaced = true;
            if (removed || !optionalTargets.includes(eventId))
              incomplete.push(eventId);
          }
        }
        const pending = [...new Set(targets)].filter(id);
        const now = () => globalThis.performance?.now() ?? Date.now();
        const started = now();
        let processed = 0;
        do {
          const batch = pending.slice(processed, processed + 4);
          const results = await Promise.allSettled(batch.map(readTarget));
          const failed = results.find(({ status }) => status === "rejected");
          if (failed) throw failed.reason;
          processed += batch.length;
        } while (processed < pending.length && now() - started < maxDuration);
        if (cache.size > limit) throw error("Damaged");
        return {
          get records() {
            return [...cache.values()];
          },
          incomplete,
          changed,
          replaced,
          processed,
        };
      } else {
        for await (const [folder, name] of eventNames(layout))
          await inspect(folder, name);
        for (const eventId of cache?.keys() ?? []) {
          if (!seen.has(eventId)) {
            cache.delete(eventId);
            changed = replaced = true;
          }
        }
      }
      return { records, incomplete, changed, replaced };
    }

    async function readPresenceRecords(roomId, actors) {
      try {
        const parent = await roomDirectory(roomId);
        const presence = await parent.getDirectoryHandle("presence");
        return await Promise.all(
          actors.map(async (actorId) => {
            if (!id(actorId)) return null;
            try {
              const value = (await read(presence, actorId + ".json")).value;
              return id(value?.pulse)
                ? {
                    pulse: value.pulse,
                    ...(Array.isArray(value.recent) &&
                    value.recent.length <= 32 &&
                    value.recent.every(id)
                      ? { recent: value.recent }
                      : {}),
                  }
                : null;
            } catch (failure) {
              if (
                failure.name === "NotFoundError" ||
                failure.code === "Damaged"
              )
                return null;
              throw failure;
            }
          }),
        );
      } catch (failure) {
        if (failure.name === "NotFoundError") return actors.map(() => null);
        throw failure;
      }
    }

    const day = 86400000;
    const retention = { waiting: 1800000, active: 7 * day, finished: day };

    async function setLifecycle(room, phase) {
      const parent = await roomDirectory(room.roomId);
      await ensureRoomOpen(parent);
      const current = (await read(parent, "lifecycle.json")).value;
      if (current.roomId !== room.roomId || current.code !== room.code)
        throw error("Damaged");
      if (
        ["waiting", "active", "finished"].indexOf(phase) >
        ["waiting", "active", "finished"].indexOf(current.phase)
      )
        await write(
          parent,
          "lifecycle.json",
          { ...current, phase },
          { replace: true },
        );
    }

    async function newestActivity(
      parent,
      group,
      current,
      roomId,
      keepGoing = () => true,
    ) {
      let folder;
      try {
        folder = await parent.getDirectoryHandle(group);
      } catch (failure) {
        if (failure.name === "NotFoundError") return current;
        throw failure;
      }
      const entries =
        group === "events"
          ? eventNames(await eventLayout(parent, roomId))
          : (async function* () {
              for await (const name of folder.keys())
                if (eventFileName.test(name)) yield [folder, name];
            })();
      for await (const [entry, name] of entries) {
        if (!keepGoing()) throw error("Inactive");
        const modified = (await fileAt(entry, name)).lastModified;
        if (!Number.isFinite(modified) || modified <= 0) throw error("Damaged");
        current = Math.max(current, modified);
      }
      return current;
    }

    async function releaseCode(roomId, code) {
      const codes = await directory.getDirectoryHandle("room-codes");
      const claims = await codes.getDirectoryHandle(code);
      await write(claims, roomId + ".released", { roomId });
      return claims;
    }

    async function cleanRoom(
      rooms,
      roomId,
      inspect,
      now,
      gameId,
      keepGoing,
      obsoleteRules,
    ) {
      const parent = await rooms.getDirectoryHandle(roomId);
      if (obsoleteRules?.length) {
        const room = (await optionalRecord(parent, "room.json"))?.value;
        if (
          room?.roomId === roomId &&
          room.game === gameId &&
          obsoleteRules.includes(room.rules)
        ) {
          if (!keepGoing()) return;
          await checkAvailable();
          if (roomCode(room.code)) {
            await write(
              parent,
              "retired.json",
              { roomId, code: room.code, activity: now },
              { replace: true },
            );
            try {
              await releaseCode(roomId, room.code);
            } catch (failure) {
              if (failure.name !== "NotFoundError") throw failure;
            }
          }
          if (!keepGoing()) return;
          await checkAvailable();
          await rooms.removeEntry(roomId, { recursive: true });
          roomHandles.delete(roomId);
          roomProtocols.delete(roomId);
          return;
        }
      }
      const lifecycle = await optionalRecord(parent, "lifecycle.json");
      if (!lifecycle) return;
      const { code, phase } = lifecycle.value;
      if (
        lifecycle.value.roomId !== roomId ||
        !roomCode(code) ||
        code !== code.toUpperCase() ||
        !Object.hasOwn(retention, phase)
      )
        return;
      const retired = await optionalRecord(parent, "retired.json");
      if (retired) {
        const room = (await read(parent, "room.json")).value;
        if (
          (gameId && room.game !== gameId) ||
          ![3, 4, 5].includes(room.protocol) ||
          room.roomId !== roomId ||
          room.code !== code
        )
          return;
        if (
          retired.value.roomId !== roomId ||
          retired.value.code !== code ||
          !Number.isFinite(retired.modified) ||
          retired.modified <= 0 ||
          retired.modified > now
        )
          return;
        if (!keepGoing()) return;
        const claims = await releaseCode(roomId, code);
        if (now - retired.modified < 30 * day) return;
        const lastEvent = await newestActivity(
          parent,
          "events",
          0,
          roomId,
          keepGoing,
        );
        const lastActivity = await newestActivity(
          parent,
          "presence",
          lastEvent,
          roomId,
          keepGoing,
        );
        // A write which was already in flight when the room retired prevents purging it.
        if (lastActivity >= retired.modified) return;
        for await (const name of parent.keys()) {
          if (
            ![
              "room.json",
              "lifecycle.json",
              "events",
              "presence",
              "retirement-candidate.json",
              "retired.json",
            ].includes(name)
          )
            return;
        }
        for (const group of ["events", "presence"]) {
          try {
            const folder = await parent.getDirectoryHandle(group);
            for await (const name of folder.keys()) {
              if (!keepGoing()) return;
              if (group === "events" && room.protocol >= 4) {
                if (!eventShard.test(name)) return;
                const shard = await folder.getDirectoryHandle(name);
                for await (const entry of shard.keys()) {
                  if (!keepGoing()) return;
                  if (!eventFileName.test(entry) || entry[0] !== name) return;
                }
              } else if (!eventFileName.test(name)) return;
            }
          } catch (failure) {
            if (failure.name !== "NotFoundError") throw failure;
          }
        }
        try {
          if (!keepGoing()) return;
          await checkAvailable();
          await claims.removeEntry(roomId + ".json");
        } catch (failure) {
          if (failure.name !== "NotFoundError") throw failure;
        }
        await checkAvailable();
        await rooms.removeEntry(roomId, { recursive: true });
        roomHandles.delete(roomId);
        roomProtocols.delete(roomId);
        return;
      }
      if (
        !Number.isFinite(lifecycle.modified) ||
        lifecycle.modified <= 0 ||
        now - lifecycle.modified < retention[phase]
      )
        return;
      const present = await newestActivity(
        parent,
        "presence",
        lifecycle.modified,
        roomId,
        keepGoing,
      );
      if (now - present < retention[phase]) return;
      const room = (await read(parent, "room.json")).value;
      if (
        (gameId && room.game !== gameId) ||
        ![3, 4, 5].includes(room.protocol) ||
        room.roomId !== roomId ||
        room.code !== code
      )
        return;
      const { records, incomplete } = await listRecords(
        roomId,
        undefined,
        false,
        false,
        null,
        { keepGoing },
      );
      if (incomplete.length) return;
      const actual = inspect(room, records);
      if (!Object.hasOwn(retention, actual)) return;
      const activity = records.reduce(
        (latest, { modified }) => Math.max(latest, modified),
        present,
      );
      if (!Number.isFinite(activity) || now - activity < retention[actual])
        return;
      const candidate = await optionalRecord(
        parent,
        "retirement-candidate.json",
      );
      if (
        !candidate ||
        candidate.value.activity !== activity ||
        candidate.value.phase !== actual
      ) {
        if (!keepGoing()) return;
        await write(
          parent,
          "retirement-candidate.json",
          { activity, phase: actual },
          { replace: true },
        );
        return;
      }
      if (
        !Number.isFinite(candidate.modified) ||
        candidate.modified <= 0 ||
        now - candidate.modified < day
      )
        return;
      const newActivity = await newestActivity(
        parent,
        "presence",
        await newestActivity(
          parent,
          "events",
          lifecycle.modified,
          roomId,
          keepGoing,
        ),
        roomId,
        keepGoing,
      );
      if (newActivity !== activity) return;
      const current = await read(parent, "lifecycle.json");
      if (
        current.checksum !== lifecycle.checksum ||
        current.modified !== lifecycle.modified
      )
        return;
      if (!keepGoing()) return;
      await write(parent, "retired.json", { roomId, code, activity });
      await releaseCode(roomId, code);
    }

    async function cleanupRooms(
      inspect,
      now = Date.now(),
      gameId,
      keepGoing = () => true,
      obsoleteRules,
    ) {
      await checkAvailable();
      let cursors = cleanupCursors.get(directory);
      if (!cursors) cleanupCursors.set(directory, (cursors = new Map()));
      let walk = cursors.get(gameId);
      if (walk?.busy) return true;
      if (!walk) {
        let rooms;
        try {
          rooms = await directory.getDirectoryHandle("rooms");
        } catch (failure) {
          if (failure.name === "NotFoundError") return false;
          throw failure;
        }
        walk = cursors.get(gameId) ?? {
          rooms,
          names: rooms.keys(),
          busy: false,
        };
        cursors.set(gameId, walk);
        if (walk.busy) return true;
      }
      walk.busy = true;
      try {
        for (let count = 0; count < 10; count++) {
          if (!keepGoing()) return true;
          const { value, done } = await walk.names.next();
          if (done) {
            cursors.delete(gameId);
            return false;
          }
          if (id(value)) {
            try {
              await cleanRoom(
                walk.rooms,
                value,
                inspect,
                now,
                gameId,
                keepGoing,
                obsoleteRules,
              );
            } catch (failure) {
              if (failure.code === "Paused") throw failure;
              // Unreadable or concurrently changing rooms are left intact.
            }
          }
        }
        return true;
      } finally {
        walk.busy = false;
      }
    }

    return {
      checkPermission,
      checkAvailable,
      invalidateRoom(roomId) {
        roomHandles.delete(roomId);
        roomProtocols.delete(roomId);
      },
      async *roomIds() {
        await checkAvailable();
        const rooms = await directory.getDirectoryHandle("rooms");
        for await (const name of rooms.keys()) if (id(name)) yield name;
      },
      reserveRoomCode,
      resolveRoomCode,
      setLifecycle,
      cleanupRooms,
      async createRoom(roomId, room) {
        const parent = await roomDirectory(roomId, true);
        await parent.getDirectoryHandle("events", { create: true });
        await write(parent, "room.json", room);
        roomProtocols.set(roomId, room.protocol);
        if (
          [3, 4, 5].includes(room.protocol) &&
          roomCode(room.code) &&
          !(await optionalFile(parent, "lifecycle.json"))
        )
          await write(parent, "lifecycle.json", {
            roomId,
            code: room.code,
            phase: "waiting",
          });
      },
      async readRoom(roomId) {
        const parent = await roomDirectory(roomId);
        await ensureRoomOpen(parent);
        const room = (await read(parent, "room.json")).value;
        roomProtocols.set(roomId, room.protocol);
        return room;
      },
      async readLifecycle(roomId) {
        const parent = await roomDirectory(roomId);
        const lifecycle = await optionalRecord(parent, "lifecycle.json");
        return lifecycle?.value.roomId === roomId
          ? lifecycle.value.phase
          : null;
      },
      listRecords,
      watchRecords,
      watchProbe,
      async writeRecord(roomId, record, fresh = false, confirm = true) {
        if (!id(record.eventId)) throw error("Damaged");
        const parent = await roomDirectory(roomId);
        await ensureRoomOpen(parent);
        const layout = await eventLayout(parent, roomId);
        let events;
        try {
          events = await eventDirectory(layout, record.eventId);
        } catch (failure) {
          if (!layout.sharded || failure.name !== "NotFoundError")
            throw failure;
          await checkAvailable();
          events = await eventDirectory(layout, record.eventId, true);
        }
        return write(events, record.eventId + ".json", record, {
          fresh,
          confirm,
        });
      },
      async writePresence(roomId, actorId, recent = []) {
        if (!id(actorId)) throw error("Damaged");
        const parent = await roomDirectory(roomId);
        await ensureRoomOpen(parent);
        let presence;
        try {
          presence = await parent.getDirectoryHandle("presence");
        } catch (failure) {
          if (failure.name !== "NotFoundError") throw failure;
          await checkAvailable();
          presence = await parent.getDirectoryHandle("presence", {
            create: true,
          });
        }
        await write(
          presence,
          actorId + ".json",
          { pulse: newId(), recent: recent.filter(id).slice(-32) },
          { replace: true },
        );
      },
      async readPresence(roomId, actorId) {
        if (!id(actorId)) return null;
        const [record] = await readPresenceRecords(roomId, [actorId]);
        return record?.pulse ?? null;
      },
      readPresenceRecords,
      async writeProbe(probeId) {
        if (!id(probeId)) throw error("ProbeCode");
        await checkAvailable();
        const probes = await directory.getDirectoryHandle("probes", {
          create: true,
        });
        await write(probes, probeId + ".json", { probeId });
      },
      async readProbe(probeId) {
        if (!id(probeId)) throw error("ProbeCode");
        await checkAvailable();
        const probes = await directory.getDirectoryHandle("probes");
        return (
          (await read(probes, probeId + ".json")).value?.probeId === probeId
        );
      },
    };
  }

  function store() {
    async function access(mode, request) {
      let db;
      try {
        db = await new Promise((resolve, reject) => {
          const opening = indexedDB.open("hworktime-online-games", 1);
          opening.onupgradeneeded = () =>
            opening.result.createObjectStore("sessions");
          opening.onsuccess = () => resolve(opening.result);
          opening.onerror = () => reject(opening.error);
          opening.onblocked = () => reject(error("Storage"));
        });
        return await new Promise((resolve, reject) => {
          const tx = db.transaction("sessions", mode);
          const result = request(tx.objectStore("sessions"));
          tx.oncomplete = () => resolve(result.result);
          tx.onabort = () => reject(tx.error);
        });
      } catch {
        throw error("Storage");
      } finally {
        db?.close();
      }
    }
    return {
      read: (key) => access("readonly", (db) => db.get(key)),
      pruneRoomHistory(activeRooms) {
        return access("readwrite", (db) => {
          const saved = db.get(lobbyKey);
          const keys = db.getAllKeys();
          const result = {};
          keys.onsuccess = () => {
            const lobby = saved.result;
            const protectedRooms = new Set(activeRooms);
            for (const entry of lobby?.directories ?? []) {
              protectedRooms.add(entry.lastRoom);
              for (const game of Object.values(entry.gameRooms ?? {}))
                protectedRooms.add(game.lastRoom);
            }
            const roomIds = new Set();
            const savedRooms = new Set();
            for (const key of keys.result) {
              const match =
                /^(?:revision:)?room:([a-f0-9]{32})(?::operations)?$/.exec(key);
              if (!match) continue;
              roomIds.add(match[1]);
              if (key === "room:" + match[1]) savedRooms.add(match[1]);
            }
            // Older installations have no visit order. Their keys break ties.
            const ordered = new Set([
              ...(lobby?.recentRooms ?? []),
              ...roomIds,
            ]);
            const history = [...ordered].filter(
              (roomId) => roomIds.has(roomId) && !protectedRooms.has(roomId),
            );
            const recent = history
              .filter((roomId) => savedRooms.has(roomId))
              .slice(0, localHistoryLimit);
            const obsolete = history.filter(
              (roomId) => !recent.includes(roomId),
            );
            const expired = obsolete.slice(0, localCleanupBatch);
            for (const roomId of expired) {
              const key = "room:" + roomId;
              for (const part of [key, key + ":operations"]) {
                db.delete(part);
                db.delete("revision:" + part);
              }
              roomIds.delete(roomId);
            }
            if (lobby?.recentRooms) {
              const recentRooms = lobby.recentRooms.filter(
                (roomId) => roomIds.has(roomId) || protectedRooms.has(roomId),
              );
              if (recentRooms.length !== lobby.recentRooms.length)
                db.put({ ...lobby, recentRooms }, lobbyKey);
            }
            result.result = obsolete.length > expired.length;
          };
          return result;
        });
      },
      readCurrent(key, previousRevision) {
        return access("readonly", (db) => {
          const result = {};
          const request = db.get("revision:" + key);
          request.onsuccess = () => {
            const revision = request.result;
            if (revision && revision === previousRevision)
              result.result = { revision };
            else {
              const record = db.get(key);
              record.onsuccess = () => {
                result.result = { revision, record: record.result };
              };
            }
          };
          return result;
        });
      },
      async save(key, value) {
        const revision = newId();
        await access("readwrite", (db) => {
          if (key.startsWith("room:")) db.put(revision, "revision:" + key);
          return db.put(value, key);
        });
        return revision;
      },
    };
  }

  const lobbyKey = "battleship:lobby:v2";
  let lobbyWrite = Promise.resolve();
  let ownEntryId = null;

  async function readSavedLobby() {
    const database = WorkTimeApp.services.sharedFolderTransport.store();
    const saved = await database.read(lobbyKey);
    if (saved) return saved;
    const legacy = await database.read("battleship:lobby");
    return { ownId: null, directories: [], nickname: legacy?.nickname };
  }

  function visibleLobby(lobby) {
    if (lobby.ownId === ownEntryId) return lobby;
    return {
      ...lobby,
      ownId: null,
      directories: lobby.directories.filter(({ address }) => address),
    };
  }

  async function readLobby(gameId) {
    const lobby = visibleLobby(await readSavedLobby());
    if (!gameId || gameId === "battleship") return lobby;
    return {
      ...lobby,
      directories: lobby.directories.map((entry) => ({
        ...entry,
        lastRoom: entry.gameRooms?.[gameId]?.lastRoom,
        lastRoomCode: entry.gameRooms?.[gameId]?.lastRoomCode,
      })),
    };
  }

  function withLobbyLock(action) {
    if (globalThis.navigator?.locks)
      return navigator.locks.request("hworktime-online-folder", action);
    const task = lobbyWrite.then(action);
    lobbyWrite = task.catch(() => {});
    return task;
  }

  function updateLobby(action, afterSave) {
    return withLobbyLock(async () => {
      const lobby = await readSavedLobby();
      await action(lobby);
      await WorkTimeApp.services.sharedFolderTransport
        .store()
        .save(lobbyKey, lobby);
      return afterSave ? afterSave(lobby) : lobby;
    });
  }

  async function readServerNickname(directory) {
    try {
      const handle = await directory.getFileHandle(serverInfoFile);
      const file = await handle.getFile();
      if (file.size <= 1024)
        return normalizeNickname(JSON.parse(await file.text())?.nickname);
    } catch {
      // Earlier servers and unavailable metadata both use the default share name.
    }
    return "";
  }

  async function writeText(directory, name, text) {
    const file = await directory.getFileHandle(name, { create: true });
    const stream = await file.createWritable();
    try {
      await stream.write(text);
      await stream.close();
    } catch (failure) {
      await stream.abort().catch(() => {});
      throw failure;
    }
  }

  async function publishServerNickname(directory, value) {
    const nickname = normalizeNickname(value);
    if (!nickname || (await readServerNickname(directory)) === nickname) return;
    await writeText(directory, serverInfoFile, JSON.stringify({ nickname }));
  }

  async function registerOwnServer(root) {
    const directory = await prepareServer(root);
    const lobby = await updateLobby(
      async (saved) => {
        const previous = saved.directories.find(({ id }) => id === saved.ownId);
        if (previous && (await directory.isSameEntry(previous.directory)))
          return;
        const entry = { id: newId(), label: serverName, directory };
        saved.directories = [
          entry,
          ...saved.directories.filter(({ address }) => address),
        ];
        saved.ownId = entry.id;
      },
      async (saved) => {
        await publishServerNickname(directory, saved.nickname).catch(() => {});
        return saved;
      },
    );
    ownEntryId = lobby.ownId;
    return lobby;
  }

  function forgetOwnServer() {
    ownEntryId = null;
  }

  async function ownPaused() {
    const saved = await readLobby();
    const entry = saved.directories.find(({ id }) => id === saved.ownId);
    return entry ? isPaused(entry.directory) : null;
  }

  async function setOwnPaused(paused) {
    const saved = await readLobby();
    const entry = saved.directories.find(({ id }) => id === saved.ownId);
    if (!entry || ownEntryId !== entry.id) throw error("InvalidServer");
    if (paused)
      await entry.directory.getDirectoryHandle("paused", { create: true });
    else {
      try {
        await entry.directory.removeEntry("paused");
      } catch (failure) {
        if (failure.name !== "NotFoundError") throw failure;
      }
    }
    return paused;
  }

  async function prepareServerPicker(value, instructions) {
    const target = serverAddress(value);
    if (!target) throw error("InvalidAddress");
    const runtime = WorkTimeApp.services.runtimeFolder;
    if (!runtime) return null;
    return runtime.withLocalFiles(async (root) => {
      const temp = await root.getDirectoryHandle("temp", { create: true });
      await writeText(
        temp,
        `HWorkTime-连接-${target.address}.txt`,
        target.path + "\r\n\r\n" + instructions + "\r\n",
      );
      return temp;
    });
  }

  async function authorizeServer(value, startIn) {
    const target = serverAddress(value);
    if (!target) throw error("InvalidAddress");
    // Keep the picker inside the original user gesture.
    const server = await selectDirectory(startIn);
    if ((await server.queryPermission({ mode: "readwrite" })) !== "granted")
      throw error("Permission");
    const directory = await serverData(server);
    const saved = await readLobby();
    const existing = saved.directories.find(
      ({ address }) => address === target.address,
    );
    const nickname = await readServerNickname(directory);
    return {
      address: target.address,
      directory,
      nickname,
      label: existing?.label || `${nickname || serverName}(${target.address})`,
    };
  }

  function requiredServerLabel(value) {
    const label = typeof value === "string" ? value.trim() : "";
    if (!label) throw error("InvalidServerName");
    return label;
  }

  async function saveServer({ address, directory, nickname }, value) {
    const label = requiredServerLabel(value);
    const lobby = await updateLobby(async (saved) => {
      const existing = saved.directories.find(
        (entry) => entry.address === address,
      );
      if (existing && (await directory.isSameEntry(existing.directory))) {
        existing.directory = directory;
        existing.label = label;
        if (nickname) existing.nickname = nickname;
        return;
      }
      const entry = {
        id: newId(),
        label,
        address,
        nickname,
        directory,
      };
      saved.directories = [
        ...saved.directories.filter((entry) => entry.address !== address),
        entry,
      ];
    });
    return visibleLobby(lobby);
  }

  async function renameDirectory(directoryId, value) {
    const label = requiredServerLabel(value);
    return visibleLobby(
      await updateLobby(({ directories }) => {
        const entry = directories.find(
          ({ id, address }) => id === directoryId && address,
        );
        if (!entry) throw error("InvalidServer");
        entry.label = label;
      }),
    );
  }

  async function removeDirectory(directoryId) {
    return visibleLobby(
      await updateLobby((lobby) => {
        lobby.directories = lobby.directories.filter(
          ({ id, address }) => id !== directoryId || !address,
        );
      }),
    );
  }

  async function saveNickname(value) {
    const nickname = normalizeNickname(value);
    if (!nickname) throw error("NicknameRequired");
    return visibleLobby(
      await updateLobby(
        (lobby) => {
          lobby.nickname = nickname;
        },
        async (lobby) => {
          const own = lobby.directories.find(
            ({ id }) => id === ownEntryId && id === lobby.ownId,
          );
          if (!own) return lobby;
          try {
            await publishServerNickname(own.directory, nickname);
            return lobby;
          } catch {
            return { ...lobby, nicknamePublishFailed: true };
          }
        },
      ),
    );
  }

  function markRoomUsed(lobby, roomId) {
    lobby.recentRooms = [
      roomId,
      ...(lobby.recentRooms ?? []).filter((previous) => previous !== roomId),
    ];
  }

  function rememberRoom(
    directoryId,
    lastRoom,
    lastRoomCode,
    gameId = "battleship",
  ) {
    return updateLobby((lobby) => {
      const entry = lobby.directories.find(({ id }) => id === directoryId);
      if (!entry) return;
      markRoomUsed(lobby, lastRoom);
      if (gameId === "battleship")
        Object.assign(entry, { lastRoom, lastRoomCode });
      else {
        entry.gameRooms ||= {};
        entry.gameRooms[gameId] = { lastRoom, lastRoomCode };
      }
    });
  }

  const roomUseLock = "hworktime-room-in-use:";

  async function enterRoom(directoryId, roomId, code, gameId) {
    // A shared lock survives a suspended tab and is released if the tab closes.
    let release;
    const lifetime = new Promise((resolve) => {
      release = resolve;
    });
    if (globalThis.navigator?.locks) {
      await new Promise((acquired, reject) => {
        navigator.locks
          .request(roomUseLock + roomId, { mode: "shared" }, () => {
            acquired();
            return lifetime;
          })
          .catch(reject);
      });
    }
    try {
      await rememberRoom(directoryId, roomId, code, gameId);
    } catch (failure) {
      release();
      throw failure;
    }
    let closing;
    return () => {
      closing ??= updateLobby((lobby) => markRoomUsed(lobby, roomId))
        .catch(() => {})
        .finally(release);
      return closing;
    };
  }

  async function cleanupLocalRooms() {
    // Without cross-tab coordination we cannot safely evict another tab's room.
    if (!globalThis.navigator?.locks?.query) return false;
    return withLobbyLock(async () => {
      const { held, pending } = await navigator.locks.query();
      const activeRooms = [...held, ...pending]
        .filter(({ name }) => name.startsWith(roomUseLock))
        .map(({ name }) => name.slice(roomUseLock.length));
      return store().pruneRoomHistory(activeRooms);
    });
  }

  return {
    digest,
    id,
    newId,
    error,
    open,
    store,
    supported,
    normalizeNickname,
    roomCode,
    saveNickname,
    readLobby,
    serverAddress,
    serverStatus,
    readServerNickname,
    registerOwnServer,
    forgetOwnServer,
    ownPaused,
    setOwnPaused,
    prepareServerPicker,
    authorizeServer,
    saveServer,
    renameDirectory,
    removeDirectory,
    rememberRoom,
    enterRoom,
    cleanupLocalRooms,
  };
})();
