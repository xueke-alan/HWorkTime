"use strict";

WorkTimeApp.services.gameOnlineSession = (() => {
  const { id, newId, error, normalizeNickname } =
    WorkTimeApp.services.sharedFolderTransport;
  const protocol = 4;
  const idlePollMs = 1000;
  const waitingPollMs = 175;
  const discoveryMs = 1000;
  const auditMs = 30000;
  const validName = (name) => !!name && normalizeNickname(name) === name;
  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

  function checkJoinNickname(room, nickname) {
    const name = normalizeNickname(nickname);
    if (!name) throw error("NicknameRequired");
    if (room.protocol >= 2) {
      if (!validName(room.hostName)) throw error("Damaged");
      if (sameName(room.hostName, name)) throw error("NicknameTaken");
    }
  }

  function validateRoom(roomId, room, game) {
    if (!room || room.roomId !== roomId || !id(room.creator))
      throw error("Damaged");
    if (
      ![1, 2, 3, protocol, 5].includes(room.protocol) ||
      room.game !== game.id ||
      (room.rules !== game.rules &&
        !game.compatibleRules?.includes(room.rules)) ||
      !game.validConfig(room.config)
    )
      throw error("Version");
    if (room.protocol >= 2 && !validName(room.hostName)) throw error("Damaged");
    if (room.protocol === 5 && room.managedLobby !== true)
      throw error("Damaged");
    if (
      room.protocol >= 3 &&
      (!WorkTimeApp.services.sharedFolderTransport.roomCode(room.code) ||
        room.code !== room.code.toUpperCase())
    )
      throw error("Damaged");
    return room;
  }

  const managed = (room) => room.protocol === 5 && room.managedLobby === true;
  const rosterMode = (room, game) => !!game.capacity || managed(room);

  function replay(room, entries, game, previous, modifiedAt) {
    const capacity = game.capacity?.(room.config) ?? 2;
    const slots = new Map();
    const times = game.project ? new Map() : null;
    const joins = [];
    let conflict = false;
    for (const { value: event, modified } of entries) {
      if (
        event?.roomId !== room.roomId ||
        !id(event.eventId) ||
        !id(event.actorId) ||
        !Number.isInteger(event.seat) ||
        event.seat < 0 ||
        event.seat >= capacity ||
        typeof event.slot !== "string" ||
        !(rosterMode(room, game)
          ? event.slot === "roster" ||
            (managed(room) &&
              event.slot === "kick:" + event.payload &&
              id(event.payload)) ||
            event.slot === "join:" + event.actorId ||
            (event.slot !== "join" && game.validSlot(event.slot))
          : game.validSlot(event.slot)) ||
        (event.parentId !== null && !id(event.parentId))
      ) {
        conflict = true;
        continue;
      }
      if (!slots.has(event.slot)) {
        slots.set(event.slot, []);
        if (rosterMode(room, game) && event.slot.startsWith("join:"))
          joins.push(event.slot);
      }
      slots.get(event.slot).push(event);
      times?.set(event, modified);
    }
    const accepted = previous ? previous.accepted.slice() : [];
    let stopped = false;
    function take(slot, valid) {
      if (stopped) return null;
      const matching = slots.get(slot) ?? [];
      if (matching.length > 1 || (matching.length && !valid(matching[0]))) {
        conflict = stopped = true;
        return null;
      }
      if (!matching.length) return null;
      slots.delete(slot);
      accepted.push(matching[0]);
      return matching[0];
    }
    const validJoin = (event) =>
      event.seat === 1 &&
      event.type === "join" &&
      event.parentId === null &&
      event.actorId !== room.creator &&
      (room.protocol === 1
        ? event.payload === null
        : validName(event.payload) && !sameName(room.hostName, event.payload));
    let actors, names, locked, rejected;
    if (previous) {
      ({ actors, names, locked, rejected } = previous);
    } else if (rosterMode(room, game)) {
      // Concurrent guests write independent claims. Only the host commits the
      // final seating order, so later arrivals cannot renumber a running game.
      const claims = new Map();
      for (const slot of joins.sort()) {
        const event = take(slot, (e) => validJoin(e) && validName(e.payload));
        if (event) claims.set(event.actorId, event.payload);
      }
      const kicked = new Set();
      if (managed(room)) {
        for (const slot of [...slots.keys()]
          .filter((slot) => slot.startsWith("kick:"))
          .sort()) {
          const actor = slot.slice(5);
          if (!claims.has(actor)) continue;
          const record = take(
            slot,
            (e) =>
              e.seat === 0 &&
              e.actorId === room.creator &&
              e.type === "kick" &&
              e.parentId === null &&
              e.payload === actor,
          );
          if (record) kicked.add(actor);
        }
      }
      const pending = slots.get("roster")?.[0]?.payload;
      // Files may be replicated in any order. Wait for missing claims.
      const missing =
        Array.isArray(pending) &&
        pending.length === capacity - 1 &&
        pending.every(id) &&
        pending.some((actor) => !claims.has(actor));
      const roster =
        !missing &&
        take(
          "roster",
          (e) =>
            e.seat === 0 &&
            e.actorId === room.creator &&
            e.type === "roster" &&
            e.parentId === null &&
            Array.isArray(e.payload) &&
            e.payload.length === capacity - 1 &&
            e.payload.every((actor) => claims.has(actor)) &&
            new Set(e.payload.map((actor) => claims.get(actor).toLowerCase()))
              .size ===
              capacity - 1,
        );
      locked = !!roster;
      const guests = roster ? roster.payload : [];
      // The committed roster wins if a removal races with the host starting.
      if (locked) for (const actor of guests) kicked.delete(actor);
      rejected = [...kicked];
      if (!locked) {
        const seen = new Set();
        for (const [actor, name] of claims) {
          if (kicked.has(actor) || seen.has(name.toLowerCase())) continue;
          seen.add(name.toLowerCase());
          guests.push(actor);
          if (guests.length === capacity - 1) break;
        }
      }
      actors = [room.creator, ...guests];
      names = [room.hostName, ...guests.map((actor) => claims.get(actor))];
    } else {
      const claim = take("join", validJoin);
      actors = [room.creator, claim?.actorId];
      names = room.protocol === 1 ? [] : [room.hostName, claim?.payload];
    }
    const state = game.replay(
      room.config,
      locked === false ? [room.creator] : actors,
      take,
      (event) => times?.get(event) ?? modifiedAt?.(event.eventId) ?? 0,
      previous?.state,
      room,
    );
    return {
      actors,
      names,
      ...(rosterMode(room, game)
        ? { locked, ...(managed(room) ? { rejected } : {}) }
        : {}),
      state,
      accepted,
      conflict,
      waiting: slots.size > 0,
    };
  }

  async function resumeStatus(
    { transport, store, game, roomId, includeFinished = false },
    onReady,
  ) {
    if (!id(roomId)) return "Unavailable";
    try {
      const local = await store.read("room:" + roomId);
      if (
        !local ||
        !Number.isInteger(local.seat) ||
        local.seat < 0 ||
        local.seat >= (game.sides?.length ?? 2) ||
        !id(local.actorId)
      )
        return "Unavailable";
      if (!(await transport.checkPermission())) return "Permission";
      await transport.checkAvailable?.();
      const room = validateRoom(roomId, await transport.readRoom(roomId), game);
      if (local.roomSource && local.roomSource !== JSON.stringify(room))
        return "Unavailable";
      const { records, incomplete } = await transport.listRecords(roomId);
      const checksums = new Map(
        records.map(({ value, checksum }) => [value.eventId, checksum]),
      );
      if (
        (local.baseline ?? []).some(
          ([eventId, checksum]) => checksums.get(eventId) !== checksum,
        )
      )
        return "Unavailable";
      const view = replay(room, records, game);
      if (
        view.conflict ||
        view.waiting ||
        (rosterMode(room, game)
          ? !view.actors.includes(local.actorId)
          : view.actors[local.seat] !== local.actorId) ||
        incomplete.some((eventId) => eventId !== local.pending?.eventId)
      )
        return "Unavailable";
      await game.validateView?.(room, view);
      const finished = view.state.winner !== null;
      if (finished && !includeFinished) {
        if (
          game.recoverFinished &&
          (await game.canResume(room, view.state, local))
        )
          await game.project(room, view, local);
        return "Finished";
      }
      if (local.pending) {
        const recorded = view.accepted.find(
          ({ eventId }) => eventId === local.pending.eventId,
        );
        if (
          recorded &&
          JSON.stringify(recorded) !== JSON.stringify(local.pending)
        )
          return "Unavailable";
        if (
          !recorded &&
          view.accepted.some(({ slot }) => slot === local.pending.slot)
        )
          return "Unavailable";
      }
      if (
        game.canResume &&
        !(finished && view.state.revealed?.[local.seat]) &&
        !(await game.canResume(room, view.state, local))
      )
        return "Unavailable";
      if (finished && game.recoverFinished)
        await game.project(room, view, local);
      return onReady(view, local);
    } catch (failure) {
      if (failure?.code === "Paused") return "Paused";
      return ["NotAllowedError", "SecurityError"].includes(failure?.name)
        ? "Permission"
        : "Unavailable";
    }
  }

  const checkResume = (options) => resumeStatus(options, () => "Ready");

  async function previousMatch(options) {
    const result = await resumeStatus(options, (view, local) => ({
      status: "Ready",
      opponent: options.game.capacity
        ? view.names
            .filter((_, i) => view.actors[i] !== local.actorId)
            .join(" · ") || undefined
        : view.names[1 - local.seat],
      hasOpponent: !!view.actors[1],
      ...(options.game.previousProgress?.(view.state, view.actors) ?? {
        shots: view.state.history.length,
        started: view.state.ready.every(Boolean),
      }),
      finished: view.state.winner !== null,
    }));
    return typeof result === "string" ? { status: result } : result;
  }

  async function listRooms(transport, game, current = () => true) {
    const rooms = [];
    for await (const roomId of transport.roomIds()) {
      if (!current()) break;
      try {
        const room = await transport.readRoom(roomId);
        if (room.game !== game.id || !room.code) continue;
        validateRoom(roomId, room, game);
        if ((await transport.resolveRoomCode(room.code)) !== roomId) continue;
        const total = game.capacity?.(room.config) ?? 2;
        const lifecycle = await transport.readLifecycle(roomId);
        if (lifecycle === "finished") continue;
        let count = total;
        let available = false;
        if (lifecycle !== "active") {
          const { records, incomplete } = await transport.listRecords(roomId);
          const view = replay(room, records, game);
          if (
            incomplete.length ||
            view.conflict ||
            view.waiting ||
            view.state.winner !== null
          )
            continue;
          count = view.actors.filter(Boolean).length;
          available = !view.locked && count < total;
        }
        rooms.push({
          roomId,
          code: room.code,
          host: room.hostName,
          config: room.config,
          count,
          total,
          available,
        });
      } catch (failure) {
        if (failure.code === "Paused") throw failure;
      }
    }
    return rooms.sort(
      (a, b) =>
        Number(b.available) - Number(a.available) ||
        a.code.localeCompare(b.code),
    );
  }

  function cleanupRooms(transport, game, now, keepGoing) {
    return transport.cleanupRooms(
      (room, records) => {
        validateRoom(room.roomId, room, game);
        const view = replay(room, records, game);
        if (view.conflict || view.waiting) return null;
        if (view.state.winner !== null) return "finished";
        return (view.locked ?? view.actors[1]) ? "active" : "waiting";
      },
      now,
      game.id,
      keepGoing,
      game.obsoleteRules,
    );
  }

  function open({
    transport,
    store,
    game,
    roomId,
    mode,
    config,
    roomCode,
    managedLobby = false,
    nickname,
    onChange,
  }) {
    const name = normalizeNickname(nickname);
    const key = "room:" + roomId;
    const queueKey = key + ":operations";
    let queueCheck = true;
    let queuedWork = false;
    let queueLock = Promise.resolve();
    function withQueueLock(callback) {
      const operation = globalThis.navigator?.locks
        ? navigator.locks.request(
            "hworktime-operation-queue:" + roomId,
            callback,
          )
        : queueLock.then(callback);
      queueLock = operation.catch(() => {});
      return operation;
    }
    async function stageOperation(move) {
      ensureOpen();
      try {
        await withQueueLock(async () => {
          const saved = await store.read(queueKey);
          const queue = saved?.items?.length
            ? saved
            : { head: view.state.head, items: [] };
          queue.items.push({ id: newId(), move });
          await store.save(queueKey, queue);
          queuedWork = true;
        });
      } catch {
        lastError = "Storage";
        publish(lastError);
        return;
      }
      return run({ action: { type: "queued" } });
    }
    async function consumeOperation(intent, head) {
      await withQueueLock(async () => {
        const queue = await store.read(queueKey);
        if (queue?.items?.[0]?.id !== intent.id) throw error("Conflict");
        const items = queue.items.slice(1);
        await store.save(queueKey, { head, items });
        queuedWork = items.length > 0;
      });
    }
    let room;
    let local;
    let view;
    let busy;
    let disposed = false;
    let running = false;
    let timer;
    let stopWatching;
    let pendingNotice = false;
    const noticedIds = new Set();
    let fullNotice = false;
    let failures = 0;
    let lastError;
    let lastPulseAt = -Infinity;
    let lastPresenceCheckAt = -Infinity;
    const peers = new Map();
    let peerSeenAt = -Infinity;
    const now = () => globalThis.performance?.now() ?? Date.now();
    const recordsCache = new Map();
    let confirmedRecords = new Map();
    let confirmedBaseline;
    let lastAudit = -Infinity;
    let lastListing = -Infinity;
    let auditQueue = [];
    let auditOffset = 0;
    let incomplete = [];
    let lifecyclePhase;
    let recentDirty = false;
    let localRevision;
    let lastPublished;
    let observedPresence;
    let lastEventAt = -Infinity;
    let lastNoticeAt = -Infinity;
    let chaseEvents = false;
    const metrics = {
      syncs: 0,
      listingScans: 0,
      directScans: 0,
      auditReads: 0,
      fullReplays: 0,
      incrementalReplays: 0,
      lastSyncMs: 0,
      longestSyncMs: 0,
    };
    const isPeerActive = () =>
      running &&
      !disposed &&
      now() - peerSeenAt <
        (game.continuous && view?.state.frame ? 30000 : 5000);

    function publish(status) {
      if (running && !disposed) {
        const snapshot = {
          status,
          room,
          local,
          view,
          peerActive: status === "Connected" && isPeerActive(),
          finishedAt:
            view?.state.winner != null
              ? Math.trunc(recordsCache.get(view.state.head)?.modified)
              : undefined,
        };
        if (
          lastPublished?.status === status &&
          lastPublished.view === view &&
          lastPublished.peerActive === snapshot.peerActive &&
          lastPublished.local?.seat === local?.seat &&
          lastPublished.local?.actorId === local?.actorId &&
          lastPublished.local?.pending?.eventId === local?.pending?.eventId &&
          Object.is(lastPublished.finishedAt, snapshot.finishedAt)
        )
          return;
        lastPublished = snapshot;
        onChange(snapshot);
      }
    }

    async function updatePresence(force = false) {
      if (
        view.actors[local.seat] !== local.actorId ||
        (view.state.winner !== null && !recentDirty)
      ) {
        peerSeenAt = -Infinity;
        return;
      }
      const timestamp = now();
      const interval = game.continuous && view.state.frame ? 10000 : idlePollMs;
      const checkPeers = force || timestamp - lastPresenceCheckAt >= interval;
      const pulseDue = recentDirty || timestamp - lastPulseAt >= interval;
      if (!checkPeers && !pulseDue) return;
      try {
        if (pulseDue) {
          const recentEvents = [];
          for (
            let index = view.accepted.length - 1;
            index >= Math.max(0, view.accepted.length - 256) &&
            recentEvents.length < 32;
            index--
          ) {
            const event = view.accepted[index];
            if (event.actorId === local.actorId)
              recentEvents.push(event.eventId);
          }
          recentEvents.reverse();
          await transport.writePresence(roomId, local.actorId, recentEvents);
          recentDirty = false;
          lastPulseAt = timestamp;
        }
        if (view.state.winner !== null) {
          peerSeenAt = -Infinity;
          return;
        }
        if (!checkPeers) return;
        lastPresenceCheckAt = timestamp;

        const others = view.actors.filter(
          (actor) => actor && actor !== local.actorId,
        );
        const samePeers =
          observedPresence &&
          others.length === observedPresence.actors.length &&
          others.every(
            (actor, index) => actor === observedPresence.actors[index],
          );
        const pulses = samePeers
          ? observedPresence.records.map((record) => record?.pulse)
          : transport.readPresenceRecords
            ? (await transport.readPresenceRecords(roomId, others)).map(
                (record) => record?.pulse,
              )
            : await Promise.all(
                others.map((actor) => transport.readPresence(roomId, actor)),
              );
        if (!running || disposed) return;
        peerSeenAt = others.length ? timestamp : -Infinity;
        for (const [index, actor] of others.entries()) {
          const pulse = pulses[index];
          const last = peers.get(actor);
          // A file left by a closed browser is not proof of presence.
          const seen = !id(pulse)
            ? -Infinity
            : id(last?.pulse) && last.pulse !== pulse
              ? timestamp
              : (last?.seen ?? -Infinity);
          peers.set(actor, { pulse, seen });
          peerSeenAt = Math.min(peerSeenAt, seen);
        }
      } catch (failure) {
        peerSeenAt = -Infinity;
        if (failure.code === "Paused") throw failure;
      }
    }

    function ensureOpen() {
      if (disposed || !running) throw error("Inactive");
    }

    async function save(record) {
      localRevision = await store.save(key, record);
      local = record;
    }

    function hasConfirmedBaseline() {
      return (
        view &&
        !view.waiting &&
        !view.conflict &&
        local.baseline?.length === confirmedRecords.size &&
        local.baseline.length === view.accepted.length &&
        (local.baseline === confirmedBaseline ||
          local.baseline.every(
            ([eventId, checksum]) =>
              confirmedRecords.get(eventId)?.checksum === checksum,
          ))
      );
    }

    async function scan({
      repairPending,
      forceAudit,
      light,
      targets,
      verifyRoom,
      foreground,
      polling,
    } = {}) {
      chaseEvents = false;
      const audit = forceAudit || !view;
      const namesOnly = light && !audit;
      const startAudit =
        !audit &&
        !foreground &&
        !auditQueue.length &&
        now() - lastAudit >= (game.continuous ? 120000 : auditMs);
      if (!namesOnly || startAudit || verifyRoom) {
        const nextRoom = validateRoom(
          roomId,
          await transport.readRoom(roomId),
          game,
        );
        if (local.roomSource && JSON.stringify(nextRoom) !== local.roomSource)
          throw error("Conflict");
        room = nextRoom;
      }
      if (startAudit) {
        auditQueue = [...recordsCache.keys()];
        auditOffset = 0;
        lastAudit = now();
      }
      const expected = view && game.expectedEvent?.(room, view.state);
      const direct =
        namesOnly &&
        Array.isArray(targets) &&
        !incomplete.length &&
        (game.continuous || now() - lastListing < discoveryMs);
      const directTargets =
        direct && game.continuous && expected && targets.length
          ? [expected]
          : targets;
      const found = await transport.listRecords(
        roomId,
        recordsCache,
        audit || direct,
        namesOnly && !direct,
        direct ? directTargets : null,
        { optionalTargets: expected ? [expected] : [] },
      );
      if (!direct) {
        lastListing = now();
        metrics.listingScans++;
      } else metrics.directScans++;
      if (audit) {
        lastAudit = now();
        auditQueue = [];
        auditOffset = 0;
      }
      incomplete = found.incomplete;
      let changed = found.changed;
      let replaced = found.replaced;
      if (
        auditQueue.length &&
        !incomplete.length &&
        !verifyRoom &&
        !foreground &&
        !found.changed
      ) {
        // A small independent audit batch keeps historical file reads out of the
        // foreground path. Explicit sync and final results still audit all files.
        const size = Math.min(
          64,
          Math.max(8, Math.ceil((auditQueue.length * idlePollMs) / auditMs)),
        );
        const batch = auditQueue.slice(auditOffset, auditOffset + size);
        const verified = await transport.listRecords(
          roomId,
          recordsCache,
          true,
          false,
          batch,
          { maxDuration: 40 },
        );
        changed ||= verified.changed;
        replaced ||= verified.replaced;
        incomplete = verified.incomplete;
        const processed = verified.processed ?? batch.length;
        metrics.auditReads += processed;
        auditOffset += processed;
        if (auditOffset >= auditQueue.length) {
          auditQueue = [];
          auditOffset = 0;
        }
      }
      if (namesOnly && !changed && !incomplete.length) return null;
      const previousWinner = view?.state.winner;
      const issue = await applyRecords(
        [...recordsCache.values()],
        JSON.stringify(room),
        repairPending,
        replaced,
      );
      if (game.continuous) {
        chaseEvents =
          !issue && direct && found.changed && !foreground && polling;
        if (found.changed) {
          lastEventAt = now();
          if (!foreground && direct && targets.length > 1) {
            for (const id of targets)
              if (!recordsCache.has(id)) noticedIds.add(id);
            pendingNotice ||= noticedIds.size > 0;
          }
        }
      }
      if (
        !issue &&
        !audit &&
        previousWinner === null &&
        view.state.winner !== null
      )
        return scan({ forceAudit: true });
      return issue;
    }

    async function applyRecords(
      records,
      source,
      repairPending = false,
      replaced = false,
      finalizePending = false,
    ) {
      const current = new Map(
        records.map((entry) => [entry.value.eventId, entry.checksum]),
      );
      const changed = new Set();
      let missing = false;
      const baseline = new Map(local.baseline);
      for (const [eventId, checksum] of baseline) {
        if (!current.has(eventId)) missing = true;
        else if (current.get(eventId) !== checksum) changed.add(eventId);
      }
      const usable = records.filter(({ value }) => !changed.has(value.eventId));
      const additions = usable.filter(
        ({ value }) => !baseline.has(value.eventId),
      );
      const priorValid =
        !replaced &&
        !missing &&
        !changed.size &&
        hasConfirmedBaseline() &&
        source === local.roomSource &&
        (!game.project ||
          view.accepted.every(
            ({ eventId }) =>
              recordsCache.get(eventId)?.modified ===
              confirmedRecords.get(eventId)?.modified,
          ));
      let next;
      if (priorValid && !additions.length) next = view;
      else if (
        priorValid &&
        view.actors[1] &&
        view.locked !== false &&
        game.incremental &&
        (typeof game.incremental !== "function" ||
          game.incremental(
            view.state,
            additions.map(({ value }) => value),
          ))
      ) {
        const acceptedSlots = new Set(view.accepted.map(({ slot }) => slot));
        if (
          additions.every(
            ({ value }) =>
              !acceptedSlots.has(value.slot) &&
              value.type !== "join" &&
              value.type !== "roster" &&
              value.type !== "kick",
          )
        ) {
          next = replay(
            room,
            additions,
            game,
            view,
            (eventId) => recordsCache.get(eventId)?.modified,
          );
          if (next.conflict || next.waiting) next = null;
          else metrics.incrementalReplays++;
        }
      }
      if (!next) {
        next = replay(room, usable, game);
        metrics.fullReplays++;
      }
      const conflict =
        next.conflict ||
        changed.size ||
        (!rosterMode(room, game) &&
          local.seat === 1 &&
          next.actors[1] &&
          next.actors[1] !== local.actorId);
      if (missing && !changed.size) return "Sync";
      if (conflict) {
        view = next;
        confirmedRecords = new Map();
        confirmedBaseline = undefined;
        return "Conflict";
      }
      const partial = incomplete.some((id) => id !== local.pending?.eventId);
      if (partial || next.waiting) {
        // Two peers can independently leave partial files during the same outage.
        // Only repair this device's journaled event, never create a new operation here.
        if (repairPending && incomplete.includes(local.pending?.eventId)) {
          ensureOpen();
          await transport.writeRecord(roomId, local.pending);
        }
        return "Sync";
      }
      await game.validateView?.(room, next);
      view = next;
      const seat = rosterMode(room, game)
        ? next.actors.indexOf(local.actorId)
        : local.seat;
      const settled =
        finalizePending &&
        next.state.winner === null &&
        local.pending &&
        next.accepted.some(
          (event) =>
            event.eventId === local.pending.eventId &&
            JSON.stringify(event) === JSON.stringify(local.pending),
        );
      if (
        settled ||
        (seat >= 0 && local.seat !== seat) ||
        source !== local.roomSource ||
        next.accepted.length !== baseline.size
      ) {
        await save({
          ...local,
          ...(settled ? { pending: null } : {}),
          seat: seat < 0 ? local.seat : seat,
          roomSource: source,
          baseline: next.accepted.map((event) => [
            event.eventId,
            current.get(event.eventId),
          ]),
        });
      }
      if (!priorValid) {
        confirmedRecords = new Map(
          next.accepted.map(({ eventId }) => [
            eventId,
            recordsCache.get(eventId),
          ]),
        );
      } else {
        for (const {
          value: { eventId },
        } of additions)
          confirmedRecords.set(eventId, recordsCache.get(eventId));
      }
      confirmedBaseline = local.baseline;
      return null;
    }

    async function write(command, privateState = local.privateState) {
      ensureOpen();
      if (
        game.continuous &&
        recordsCache.size >= (room.protocol >= 4 ? 65536 : 2048)
      )
        throw error("Damaged");
      const event = {
        ...command,
        roomId,
        eventId: game.eventId?.(room, command) ?? newId(),
        actorId: local.actorId,
        seat: local.seat,
      };
      const previous = local;
      await save({ ...local, pending: event, privateState });
      try {
        await flush(true);
      } catch (failure) {
        if (failure.code === "Paused") await save(previous);
        throw failure;
      }
    }

    async function flush(fresh = false) {
      ensureOpen();
      const pending = local.pending;
      const find = () =>
        view.accepted.find((event) => event.eventId === pending.eventId);
      if (!find()) {
        const previousWinner = view.state.winner;
        const quiet = game.quietEvent?.(pending) === true;
        const record = await transport.writeRecord(
          roomId,
          pending,
          fresh && !quiet,
          !quiet,
        );
        recordsCache.set(pending.eventId, record);
        if (!quiet) recentDirty = true;
        incomplete = incomplete.filter(
          (eventId) => eventId !== pending.eventId,
        );
        const issue = await applyRecords(
          [...recordsCache.values()],
          JSON.stringify(room),
          false,
          false,
          true,
        );
        if (issue) throw error(issue);
        if (previousWinner === null && view.state.winner !== null) {
          const auditIssue = await scan({ forceAudit: true });
          if (auditIssue) throw error(auditIssue);
        }
      }
      const confirmed = find();
      if (!confirmed) throw error("Sync");
      if (JSON.stringify(confirmed) !== JSON.stringify(pending))
        throw error("Conflict");
      if (local.pending) await save({ ...local, pending: null });
    }

    async function initialize() {
      if (room) return;
      if (local.createConfig) {
        await transport.createRoom(roomId, {
          roomId,
          creator: local.actorId,
          protocol: local.hostName
            ? local.roomCode
              ? local.managedLobby
                ? 5
                : protocol
              : 2
            : 1,
          ...(local.hostName ? { hostName: local.hostName } : {}),
          ...(local.roomCode ? { code: local.roomCode } : {}),
          ...(local.managedLobby ? { managedLobby: true } : {}),
          game: game.id,
          rules: game.rules,
          config: local.createConfig,
        });
        await save({ ...local, createConfig: null });
      }
    }

    async function peerTargets() {
      const expected = view && game.expectedEvent?.(room, view.state);
      if (expected) return [expected];
      if (
        !view ||
        room.protocol < 3 ||
        !transport.readPresenceRecords ||
        view.locked === false ||
        !view.actors[1] ||
        now() - lastListing >= discoveryMs
      )
        return null;
      const actors = view.actors.filter(
        (actor) => actor && actor !== local.actorId,
      );
      try {
        const records = await transport.readPresenceRecords(roomId, actors);
        observedPresence = { actors, records };
        if (records.some((record) => !record?.recent)) return null;
        return records
          .flatMap(({ recent }) => recent)
          .filter((eventId) => !recordsCache.has(eventId));
      } catch (failure) {
        if (failure.code === "Paused") throw failure;
        return null;
      }
    }

    async function sync(action, audit, light, notice) {
      observedPresence = undefined;
      if (!(await transport.checkPermission())) throw error("Permission");
      await transport.checkAvailable?.();
      if (room?.protocol >= 4 && local && store.readCurrent) {
        const result = await store.readCurrent(key, localRevision);
        localRevision = result.revision;
        if (Object.hasOwn(result, "record")) local = result.record;
      } else {
        local = await store.read(key);
        localRevision = undefined;
      }
      if (!local) {
        if (mode === "resume") throw error("MissingLocal");
        if (!name) throw error("NicknameRequired");
        if (mode !== "create")
          validateRoom(roomId, await transport.readRoom(roomId), game);
        ensureOpen();
        const seat = mode === "create" ? 0 : 1;
        await save({
          seat,
          actorId: newId(),
          pending: null,
          privateState: null,
          createConfig: seat === 0 ? config : null,
          ...(seat === 0 && managedLobby ? { managedLobby: true } : {}),
          hostName: seat === 0 ? name : null,
          roomCode: seat === 0 ? roomCode : null,
        });
      }
      await initialize();
      const warm =
        !local.pending &&
        hasConfirmedBaseline() &&
        local.roomSource === JSON.stringify(room);
      const targets =
        warm && (light || (action && game.expectedEvent?.(room, view.state)))
          ? notice !== undefined && !action
            ? game.continuous && Array.isArray(notice)
              ? notice.filter((id) => !recordsCache.has(id))
              : notice
            : game.continuous && !action && view.state.turn === local.seat
              ? []
              : await peerTargets()
          : null;
      const issue = await scan({
        repairPending: true,
        forceAudit: audit,
        light: (light || !!action) && warm,
        targets,
        verifyRoom: !!action && !(game.continuous && warm && view.state.frame),
        foreground: game.continuous && !!action,
        polling: notice === undefined && !action,
      });
      if (issue) throw error(issue);
      if (local.pending) {
        await flush();
      }
      let intent;
      if (
        game.continuous &&
        view.state.frame &&
        (queueCheck || queuedWork || action?.type === "queued")
      ) {
        const queue = await store.read(queueKey);
        queueCheck = false;
        queuedWork = !!queue?.items?.length;
        intent = queue?.items?.[0];
        if (intent) {
          const recorded = view.accepted.find(
            (event) =>
              event.intentId === intent.id && event.actorId === local.actorId,
          );
          if (recorded) {
            if (
              !game.deferredOperation?.(recorded) ||
              view.state.head !== recorded.parentId
            ) {
              await consumeOperation(
                intent,
                game.deferredOperation?.(recorded)
                  ? view.state.head
                  : recorded.eventId,
              );
            }
            intent = undefined;
          } else {
            if (
              queue.head !== view.state.head ||
              view.state.turn !== local.seat
            )
              throw error("Conflict");
            action = { type: "move", head: queue.head, move: intent.move };
          }
        }
        if (action?.type === "queued") action = undefined;
      }
      ensureOpen();
      let command;
      const full =
        rosterMode(room, game) &&
        view.actors.length === (game.capacity?.(room.config) ?? 2);
      if (managed(room) && view.rejected?.includes(local.actorId))
        throw error("Kicked");
      if (
        managed(room) &&
        !view.locked &&
        local.seat === 0 &&
        action?.type === "kick" &&
        view.actors.slice(1).includes(action.actorId)
      ) {
        command = {
          event: {
            slot: "kick:" + action.actorId,
            type: "kick",
            parentId: null,
            payload: action.actorId,
          },
        };
      } else if (
        full &&
        !view.locked &&
        local.seat === 0 &&
        (!managed(room) || action?.type === "lobby-start")
      ) {
        command = {
          event: {
            slot: "roster",
            type: "roster",
            parentId: null,
            payload: view.actors.slice(1),
          },
        };
      } else if (view.actors[local.seat] !== local.actorId) {
        if (full || view.locked) throw error("RoomFull");
        if (
          rosterMode(room, game) &&
          view.names.some((other) => sameName(other, name))
        )
          throw error("NicknameTaken");
        if (local.seat !== 1) throw error("Conflict");
        if (room.protocol >= 2) checkJoinNickname(room, name);
        command = {
          event: {
            slot: rosterMode(room, game) ? "join:" + local.actorId : "join",
            type: "join",
            parentId: null,
            payload: room.protocol >= 2 ? name : null,
          },
        };
      } else if (view.locked !== false) {
        await game.project?.(room, view, local);
        command = action
          ? await game.command(room, view, local, action)
          : await game.automatic(room, view, local);
      }
      if (command) {
        if (intent) command.event.intentId = intent.id;
        await write(command.event, command.privateState);
        if (view.locked) await game.project?.(room, view, local);
      }
      if (intent && !game.deferredOperation?.(command?.event ?? {}))
        await consumeOperation(intent, view.state.head);
      if (room.protocol >= 3) {
        const phase =
          view.state.winner !== null
            ? "finished"
            : (view.locked ?? view.actors[1])
              ? "active"
              : "waiting";
        if (phase !== lifecyclePhase) {
          try {
            await transport.setLifecycle(room, phase);
            lifecyclePhase = phase;
          } catch (failure) {
            if (failure.code === "Paused") throw failure;
            // Lifecycle summaries can be repaired by the next sync.
          }
        }
      }
      await updatePresence(!light && !action);
    }

    function stopNotifications() {
      stopWatching?.();
      stopWatching = undefined;
      pendingNotice = false;
      noticedIds.clear();
      fullNotice = false;
    }

    function wake(ids) {
      if (!running || disposed || (lastError && lastError !== "Sync")) return;
      if (ids === null || ids === undefined) fullNotice = true;
      else {
        for (const eventId of ids) {
          const event =
            local?.pending?.eventId === eventId
              ? local.pending
              : recordsCache.get(eventId)?.value;
          if (event?.actorId === local?.actorId && game.quietEvent?.(event))
            continue;
          noticedIds.add(eventId);
        }
        if (!fullNotice && !noticedIds.size) return;
        if (game.continuous) lastNoticeAt = now();
      }
      pendingNotice = true;
      if (!busy) void run({ light: true });
    }

    function nextPoll() {
      const waiting = game.waitingForPeer?.(view, local?.seat);
      const interval =
        game.continuous && view?.state.frame
          ? waiting
            ? now() - lastNoticeAt < 10000 || now() - lastEventAt > 5000
              ? 500
              : waitingPollMs
            : 10000
          : waiting
            ? waitingPollMs
            : idlePollMs;
      if (lastError === "Paused") return idlePollMs;
      if (!failures) return interval;
      // A creation notice can precede the writer closing the event file.
      if (lastError === "Sync" && failures < 3) return interval;
      return Math.min(idlePollMs * failures, 5000);
    }

    function run({ action, audit = false, light = false } = {}) {
      if (disposed || !running) return Promise.resolve();
      if (action && lastError === "Paused") return Promise.resolve();
      if (busy)
        return action || audit ? busy.then(() => run({ action, audit })) : busy;
      clearTimeout(timer);
      if (action) publish("Busy");
      const execute = async () => {
        ensureOpen();
        const started = now();
        const notice = pendingNotice
          ? fullNotice
            ? null
            : [...noticedIds]
          : undefined;
        pendingNotice = false;
        fullNotice = false;
        noticedIds.clear();
        try {
          await sync(action, audit, light && !lastError, notice);
        } finally {
          metrics.syncs++;
          metrics.lastSyncMs = now() - started;
          metrics.longestSyncMs = Math.max(
            metrics.longestSyncMs,
            metrics.lastSyncMs,
          );
        }
      };
      const operation = globalThis.navigator?.locks
        ? navigator.locks.request("hworktime-online:" + roomId, execute)
        : execute();
      busy = operation
        .then(
          () => {
            failures = 0;
            lastError = undefined;
            if (running && !disposed && !stopWatching)
              stopWatching = transport.watchRecords?.(roomId, wake);
            publish("Connected");
          },
          (failure) => {
            failures++;
            transport.invalidateRoom?.(roomId);
            lastError =
              failure.name === "NotAllowedError" ||
              failure.name === "SecurityError"
                ? "Permission"
                : failure.name === "NotFoundError" && !room
                  ? "RoomMissing"
                  : typeof failure.code === "string"
                    ? failure.code
                    : "IO";
            if (lastError !== "Inactive")
              publish(
                lastError === "Sync" && failures >= 3 ? "Damaged" : lastError,
              );
          },
        )
        .finally(() => {
          busy = null;
          if (
            game.continuous &&
            view?.state.winner != null &&
            !lastError &&
            !queuedWork
          ) {
            stopNotifications();
            return;
          }
          if (
            running &&
            !disposed &&
            ![
              "Permission",
              "Version",
              "RoomMissing",
              "RoomFull",
              "Kicked",
              "RoomRetired",
              "MissingLocal",
              "Storage",
              "NicknameRequired",
              "NicknameTaken",
            ].includes(lastError)
          ) {
            if (pendingNotice && (!lastError || lastError === "Sync")) {
              void run({ light: true });
            } else {
              pendingNotice = false;
              noticedIds.clear();
              fullNotice = false;
              timer = setTimeout(
                () => run({ light: true }),
                !lastError &&
                  ((queuedWork && view.state.turn === local.seat) ||
                    chaseEvents ||
                    game.automaticReady?.(room, view, local))
                  ? 0
                  : nextPoll(),
              );
            }
          } else stopNotifications();
        });
      return busy;
    }

    return {
      isPeerActive,
      diagnostics: () => ({
        ...metrics,
        eventCount: recordsCache.size,
        auditRemaining: auditQueue.length - auditOffset,
      }),
      start(audit = false) {
        if (!running) queueCheck = true;
        if (!running && view) {
          transport.invalidateRoom?.(roomId);
          audit ||= now() - lastAudit >= (game.continuous ? 120000 : auditMs);
        }
        running = true;
        return run({ audit });
      },
      stop() {
        running = false;
        peers.clear();
        peerSeenAt = -Infinity;
        lastPresenceCheckAt = -Infinity;
        lastPublished = undefined;
        clearTimeout(timer);
        stopNotifications();
      },
      syncNow: () => run({ audit: true }),
      submit: (action) => run({ action }),
      enqueue: stageOperation,
      dispose() {
        disposed = true;
        running = false;
        clearTimeout(timer);
        stopNotifications();
      },
    };
  }

  return {
    open,
    replay,
    validateRoom,
    checkJoinNickname,
    checkResume,
    previousMatch,
    cleanupRooms,
    listRooms,
  };
})();
