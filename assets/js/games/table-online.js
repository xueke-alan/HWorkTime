"use strict";
// Each device keeps a non-exportable room key in the same IndexedDB journal as
// its pending event. Only the dealer keeps the deck. A frame contains one
// authenticated, encrypted seat view per guest, never a seed or a deck.
WorkTimeApp.games.createTableProtocol = function (id, rules) {
  const { error } = WorkTimeApp.services.sharedFolderTransport;
  const algorithm = { name: "ECDH", namedCurve: "P-256" };
  const encode = (v) => new TextEncoder().encode(JSON.stringify(v));
  const pack = (bytes) => btoa(String.fromCharCode(...bytes));
  const unpack = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
  const fail = () => {
    throw error("Conflict");
  };
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const keys = new Map();
  async function exchange(room, local, peer) {
    if (!local.privateState?.key || !peer) fail();
    const cacheId = room.roomId + ":" + local.actorId + ":" + peer;
    if (!keys.has(cacheId)) {
      const publicKey = await crypto.subtle.importKey(
        "raw",
        unpack(peer),
        algorithm,
        false,
        [],
      );
      const key = await crypto.subtle.deriveKey(
        { name: "ECDH", public: publicKey },
        local.privateState.key,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
      keys.set(cacheId, key);
    }
    return keys.get(cacheId);
  }
  async function crypt(
    room,
    view,
    local,
    seat,
    slot,
    parentId,
    data,
    read = false,
  ) {
    const key = await exchange(
      room,
      local,
      view.state.keys[local.seat === 0 ? seat : 0],
    );
    const bytes = read ? unpack(data) : null;
    const iv = read
      ? bytes.slice(0, 12)
      : crypto.getRandomValues(new Uint8Array(12));
    const params = {
      name: "AES-GCM",
      iv,
      additionalData: encode([room.roomId, view.actors, seat, slot, parentId]),
    };
    if (read) {
      const plain = await crypto.subtle.decrypt(params, key, bytes.slice(12));
      return JSON.parse(new TextDecoder().decode(plain));
    }
    const sealed = await crypto.subtle.encrypt(params, key, encode(data));
    return pack([...iv, ...new Uint8Array(sealed)]);
  }
  const validBox = (b) =>
    typeof b === "string" && b.length >= 40 && b.length < 16000;
  const keySlot = (i) => "key:" + i;
  const requestSlot = (n, i) => "request:" + n + ":" + i;
  const frameSlot = (n) => "frame:" + n;
  function replay(config, actors, take, modified, previous) {
    const state = previous
      ? {
          ...previous,
          path: previous.path.slice(),
          requests: previous.requests.slice(),
          turn: -1,
        }
      : {
          head: null,
          turn: -1,
          winner: null,
          path: [],
          keys: [],
          requests: [],
        };
    if (actors.length !== config.players) return state;
    const seats = range(actors.length);
    if (!previous)
      state.keys = seats.map(
        (i) =>
          take(
            keySlot(i),
            (e) =>
              e.type === "key" &&
              e.seat === i &&
              e.actorId === actors[i] &&
              e.parentId === null &&
              typeof e.payload === "string" &&
              e.payload.length === 88,
          )?.payload,
      );
    if (!state.keys.every(Boolean)) return state;
    function requests(n, existing = []) {
      const taken = seats
        .slice(1)
        .map((i) =>
          take(
            requestSlot(n, i),
            (e) =>
              e.type === "request" &&
              e.seat === i &&
              e.actorId === actors[i] &&
              e.parentId === state.head &&
              validBox(e.payload),
          ),
        )
        .filter(Boolean);
      return [...existing, ...taken].sort(
        (a, b) =>
          modified(a) - modified(b) || a.eventId.localeCompare(b.eventId),
      );
    }
    if (previous)
      state.requests = requests(state.path.length - 1, state.requests);
    while (true) {
      const n = state.path.length;
      const frame = take(
        frameSlot(n),
        (e) =>
          e.type === "frame" &&
          e.seat === 0 &&
          e.actorId === actors[0] &&
          e.parentId === state.head &&
          typeof e.payload?.ended === "boolean" &&
          Array.isArray(e.payload.boxes) &&
          e.payload.boxes.length === actors.length - 1 &&
          e.payload.boxes.every(validBox),
      );
      if (!frame) break;
      state.path.push(frame.eventId);
      state.frame = frame;
      state.position = undefined;
      state.head = frame.eventId;
      if (frame.payload.ended) {
        state.winner = "finished";
        break;
      }
      // Late answers to an already-settled question are consumed here and
      // cannot become answers to the next question.
      state.requests = requests(n);
    }
    return state;
  }
  async function project(room, view, local) {
    const { state } = view,
      { seat, privateState } = local;
    if (state.keys[seat] && privateState?.publicKey !== state.keys[seat])
      fail();
    if (!state.frame) return;
    const frame = state.frame;
    if (seat === 0 && privateState?.index !== state.path.length - 1) fail();
    const pos =
      state.position ??
      (seat === 0
        ? rules.view(privateState.deal, 0)
        : await crypt(
            room,
            view,
            local,
            seat,
            frame.slot,
            frame.parentId,
            frame.payload.boxes[seat - 1],
            true,
          ));
    if (!!pos.winners !== frame.payload.ended) fail();
    if (
      frame.payload.ended &&
      rules.history &&
      !view.conflict &&
      !view.waiting &&
      state.historyStatus !== "saved"
    ) {
      const replayKey = seat === 0 ? privateState.replayKey : pos.replayKey;
      state.historyStatus = await rules.history.complete(
        room,
        view,
        replayKey,
        pos,
        seat,
      );
    }
    if (rules.history && frame.payload.ended)
      pos.historyStatus = state.historyStatus ?? "waiting";
    state.position = pos;
    const requested = state.requests.some((r) => r.seat === seat);
    state.turn =
      !requested && (pos.turn === seat || pos.turn === -1) ? seat : -1;
  }
  async function publish(room, view, local, deal, move) {
    const index = view.state.path.length;
    const slot = frameSlot(index),
      parentId = view.state.head;
    const ended = !!rules.view(deal, 0).winners;
    const history =
      rules.history &&
      (await rules.history.seal(room, view, local, deal, move));
    const boxes = await Promise.all(
      view.actors.slice(1).map((_, i) =>
        crypt(room, view, local, i + 1, slot, parentId, {
          ...rules.view(deal, i + 1),
          ...(ended && history && { replayKey: history.key }),
        }),
      ),
    );
    return {
      privateState: {
        ...local.privateState,
        deal,
        index,
        ...(history && { replayKey: history.key, replayAt: history.at }),
      },
      event: {
        slot,
        parentId,
        type: "frame",
        payload: { ended, boxes, ...(history && { history: history.box }) },
      },
    };
  }
  async function dealer(room, view, local, action) {
    const { state } = view;
    const { turn } = state.position;
    const deal = local.privateState.deal;
    let next, acceptedMove;
    for (const request of state.requests) {
      if (turn !== -1 && request.seat !== turn) continue;
      const move = await crypt(
        room,
        view,
        local,
        request.seat,
        request.slot,
        state.head,
        request.payload,
        true,
      );
      next = await rules.play(structuredClone(deal), move, request.seat);
      if (next) {
        acceptedMove = move;
        break;
      }
    }
    if (!next && action && (turn === 0 || turn === -1)) {
      next = await rules.play(structuredClone(deal), action.move, 0);
      if (next) acceptedMove = action.move;
    }
    if (!next && turn >= room.config.players) {
      const copy = structuredClone(deal);
      acceptedMove = rules.bot(copy);
      next = await rules.play(copy, acceptedMove, turn);
      if (!next) fail();
    }
    // A rejected guest action must also release its one-use request slot.
    if (!next && !state.requests.length) return null;
    return publish(room, view, local, next || deal, acceptedMove);
  }
  function readyToDeal(view) {
    return (
      view?.locked &&
      !view.state.frame &&
      view.state.keys.length === view.actors.length &&
      view.state.keys.every(Boolean)
    );
  }
  return {
    id,
    hostStart: rules.hostStart ? readyToDeal : undefined,
    rules: 1,
    sides: range(rules.max),
    capacity: (c) => c.players,
    validConfig: (c) =>
      !!c &&
      Object.keys(c).length === 2 &&
      Number.isInteger(c.players) &&
      Number.isInteger(c.seats) &&
      c.players >= 2 &&
      c.players <= c.seats &&
      c.seats <= rules.max &&
      (!rules.fixed || c.seats === rules.max) &&
      (rules.bots || c.players === c.seats),
    validSlot: (slot) =>
      /^(?:key:[0-7]|frame:\d{1,8}|request:\d{1,8}:[1-7])$/.test(slot),
    replay,
    incremental(state, events) {
      if (!state.frame || state.winner !== null) return false;
      const current = state.path.length - 1;
      // A late answer to an older frame needs replay at its original position.
      const lastSeat = Math.max(0, ...state.requests.map(({ seat }) => seat));
      return events.every(
        ({ slot, type, seat }) =>
          (type === "frame" && Number(slot.split(":")[1]) > current) ||
          (type === "request" &&
            (Number(slot.split(":")[1]) > current ||
              (Number(slot.split(":")[1]) === current && seat > lastSeat))),
      );
    },
    project,
    canResume(_, state, local) {
      const published = state.keys[local.seat];
      if (!published) return true;
      const saved = local.privateState;
      if (!saved?.key || saved.publicKey !== published) return false;
      if (local.seat !== 0 || !state.frame) return true;
      // The dealer may have journaled the next frame before its file arrived.
      const pending = local.pending;
      const ahead =
        pending?.type === "frame" && pending.parentId === state.head;
      return (
        !!saved.deal && saved.index === state.path.length - (ahead ? 0 : 1)
      );
    },
    previousProgress: (state) => ({
      started: !!state.frame,
      moves: Math.max(0, state.path.length - 1),
    }),
    waitingForPeer: (view) =>
      view?.state.winner === null &&
      (id === "twenty-four" || view.state.turn === -1),
    async automatic(room, view, local) {
      const { state } = view;
      if (!view.locked || state.winner !== null) return null;
      if (!state.keys[local.seat]) {
        const pair = await crypto.subtle.generateKey(algorithm, false, [
          "deriveKey",
        ]);
        const publicKey = pack(
          new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
        );
        return {
          privateState: { key: pair.privateKey, publicKey },
          event: {
            type: "key",
            slot: keySlot(local.seat),
            parentId: null,
            payload: publicKey,
          },
        };
      }
      if (local.seat !== 0 || !state.keys.every(Boolean)) return null;
      if (!state.frame)
        return rules.hostStart
          ? null
          : publish(room, view, local, rules.create(room.config));
      return dealer(room, view, local);
    },
    async command(room, view, local, action) {
      const { state } = view;
      if (rules.hostStart && action.type === "start") {
        if (
          local.seat !== 0 ||
          view.actors[0] !== local.actorId ||
          !readyToDeal(view)
        )
          return null;
        return publish(room, view, local, rules.create(room.config));
      }
      if (
        !view.locked ||
        !state.frame ||
        state.winner !== null ||
        state.turn !== local.seat ||
        action.type !== "move" ||
        action.head !== state.head
      )
        return null;
      if (local.seat === 0) return dealer(room, view, local, action);
      const slot = requestSlot(state.path.length - 1, local.seat);
      const payload = await crypt(
        room,
        view,
        local,
        local.seat,
        slot,
        state.head,
        action.move,
      );
      return {
        event: { slot, parentId: state.head, type: "request", payload },
      };
    },
  };
};
("use strict");
