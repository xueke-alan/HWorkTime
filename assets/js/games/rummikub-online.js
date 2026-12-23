"use strict";

// The ordered log is shared by every seat. A seat view is only a UI projection.
WorkTimeApp.games.createRummikubProtocol = function (rules) {
  const { rummikubRules: R, rummikubGrid: grid } = WorkTimeApp.games;
  const eventId = (room, n) => {
    const hex = n.toString(16).padStart(8, "0");
    return hex.at(-1) + room.roomId.slice(0, 23) + hex;
  };
  const slot = (n) => "operation:" + n;
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const writer = (turn, players) => (turn < players ? turn : 0);
  const actualFaces = (deal, layout, faces) => {
    const options = R.playOptions(R.view(deal), grid.groups(new Map(layout)));
    if (options.length === 1) return options[0].faces;
    return options.find((option) => equal(option.faces, faces))?.faces ?? null;
  };
  function apply(state, record, players) {
    const { type, payload } = record;
    if (!state.deal) {
      const deal = type === "start" && R.restore(payload?.deal);
      if (
        !deal ||
        deal.moves ||
        deal.board.length ||
        payload.layoutVersion !== grid.layoutVersion
      )
        return null;
      return { deal, layout: [], draft: [], draftFaces: null };
    }
    const { deal, layout, draft } = state;
    if (R.finished(deal)) return null;
    if (["edit", "joker", "reset"].includes(type)) {
      if (deal.turn >= players) return null;
      let cells = new Map(draft);
      if (type === "reset") cells = new Map(layout);
      if (type === "edit") {
        if (
          !Array.isArray(payload?.changes) ||
          payload.changes.length > R.tiles.length
        )
          return null;
        const ids = new Set();
        for (const pair of payload.changes) {
          if (
            !Array.isArray(pair) ||
            pair.length !== 2 ||
            ids.has(pair[0]) ||
            !R.tiles[pair[0]]
          )
            return null;
          ids.add(pair[0]);
        }
        for (const [position, id] of cells)
          if (ids.has(id)) cells.delete(position);
        for (const [id, position] of payload.changes) {
          if (position === null) continue;
          if (cells.has(position)) return null;
          cells.set(position, id);
        }
      }
      const next = grid.ordered(cells);
      if (
        !grid.restoreDraft(
          next,
          new Map(layout),
          deal.hands[deal.turn],
          deal.opened[deal.turn],
        )
      )
        return null;
      const draftFaces = actualFaces(deal, next, payload?.faces);
      return { deal, layout, draft: next, draftFaces };
    }
    const bot = type === "bot" && deal.turn >= players;
    const action = bot
      ? payload?.action
      : type === "play"
        ? { type, board: grid.groups(new Map(draft)), faces: payload?.faces }
        : { type };
    if (!action || (!bot && deal.turn >= players)) return null;
    const next = rules.play(deal, action, deal.turn);
    if (!next) return null;
    const committed =
      action.type === "play" ? (bot ? payload.layout : draft) : layout;
    if (!grid.restore(committed, next.board)) return null;
    return {
      deal: next,
      layout: committed,
      draft: committed,
      draftFaces: null,
    };
  }
  function replay(config, actors, take, _modified, previous) {
    let state = previous
      ? { ...previous, path: previous.path.slice() }
      : { path: [], head: null, turn: -1, winner: null };
    if (actors.length !== config.players) return state;
    while (state.winner === null) {
      const number = state.path.length;
      const seat = number ? writer(state.deal.turn, config.players) : 0;
      let next;
      const record = take(
        slot(number),
        (event) =>
          event.actorId === actors[seat] &&
          event.seat === seat &&
          event.parentId === state.head &&
          event.eventId === eventId(event, number) &&
          (number || event.payload?.deal?.hands?.length === config.seats) &&
          (next = apply(state, event, config.players)),
      );
      if (!record) break;
      Object.assign(state, next, {
        frame: record,
        head: record.eventId,
        position: undefined,
      });
      state.path.push(record.eventId);
      state.turn = state.deal.turn < config.players ? state.deal.turn : -1;
      if (R.finished(state.deal)) state.winner = "finished";
    }
    return state;
  }
  const commandEvent = (state, type, payload) => ({
    event: {
      slot: slot(state.path.length),
      parentId: state.head,
      type,
      payload,
    },
  });
  function command(room, view, local, action) {
    const state = view.state;
    if (
      action.type === "start" &&
      !state.deal &&
      view.locked &&
      local.seat === 0
    )
      return commandEvent(state, "start", {
        deal: rules.create(room.config),
        layoutVersion: grid.layoutVersion,
      });
    if (
      !state.deal ||
      state.winner !== null ||
      state.turn !== local.seat ||
      action.type !== "move" ||
      action.head !== state.head
    )
      return null;
    const move = action.move;
    let payload = { faces: move.faces ?? null };
    if (move.type === "edit") {
      const before = new Map(state.draft.map(([s, id]) => [id, s]));
      const after = new Map(move.layout.map(([s, id]) => [id, s]));
      payload.changes = [...new Set([...before.keys(), ...after.keys()])]
        .filter((id) => before.get(id) !== after.get(id))
        .map((id) => [id, after.get(id) ?? null]);
    }
    const result = apply(
      state,
      { type: move.type, payload },
      room.config.players,
    );
    if (
      !result ||
      (equal(result.draft, state.draft) &&
        equal(result.draftFaces, state.draftFaces) &&
        result.deal === state.deal)
    )
      return null;
    return commandEvent(state, move.type, payload);
  }
  return {
    apply,
    id: "rummikub",
    rules: 2,
    sides: [0, 1, 2, 3],
    capacity: (c) => c.players,
    validConfig: (c) =>
      Number.isInteger(c?.players) &&
      Number.isInteger(c?.seats) &&
      c.players >= 2 &&
      c.players <= c.seats &&
      c.seats <= 4,
    validSlot: (s) => /^operation:(?:0|[1-9]\d{0,7})$/.test(s),
    hostStart: (v) => v.locked && !v.state.deal,
    eventId: (room, event) =>
      event.slot.startsWith("operation:")
        ? eventId(room, Number(event.slot.slice(10)))
        : WorkTimeApp.services.sharedFolderTransport.newId(),
    expectedEvent: (room, state) =>
      state.deal && state.winner === null
        ? eventId(room, state.path.length)
        : null,
    quietEvent: (event) => event.slot.startsWith("operation:"),
    continuous: true,
    incremental: (state) => !!state.deal && state.winner === null,
    replay,
    project(room, view, local) {
      const { state } = view;
      if (!state.deal) return;
      const { deal, layout, draft, draftFaces } = state;
      state.position = {
        ...rules.view(deal, local.seat),
        layout,
        draft,
        draftFaces,
        staged: draft
          .filter(([, id]) => deal.hands[deal.turn].includes(id))
          .map(([, id]) => id),
        operation: state.frame.type,
      };
    },
    command,
    automaticReady(room, view, local) {
      const { state } = view;
      return (
        !!state.deal &&
        state.winner === null &&
        state.deal.turn >= room.config.players &&
        writer(state.deal.turn, room.config.players) === local.seat
      );
    },
    automatic(room, view, local) {
      const { state } = view;
      if (
        !state.deal ||
        state.winner !== null ||
        state.deal.turn < room.config.players ||
        writer(state.deal.turn, room.config.players) !== local.seat
      )
        return null;
      const action = rules.bot(state.deal);
      const layout =
        action.type === "play"
          ? grid.ordered(grid.arrange(action.board, new Map(state.layout)))
          : state.layout;
      return commandEvent(state, "bot", { action, layout });
    },
    canResume: () => true,
    previousProgress: (s) => ({ started: !!s.deal, moves: s.deal?.moves ?? 0 }),
    waitingForPeer: (v, seat) =>
      v?.state.winner === null && v.state.turn !== seat,
  };
};

// New rooms use the dealer's authenticated private seat views. The earlier
// ordered-operation protocol remains available to existing rooms.
WorkTimeApp.games.createPrivateRummikubProtocol = function (rules) {
  const G = WorkTimeApp.games;
  const R = G.rummikubRules;
  const grid = G.rummikubGrid;
  const legacy = G.createRummikubProtocol(rules);
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function create(config) {
    const deal = rules.create(config);
    return {
      deal,
      layout: [],
      draft: [],
      draftFaces: null,
      turn: deal.turn,
      operation: "start",
      players: config.players,
    };
  }
  function play(state, move, seat) {
    if (
      state.deal.turn !== seat ||
      !move ||
      !!move.bot !== seat >= state.players
    )
      return null;
    const { type } = move;
    let payload = { faces: move.faces ?? null };
    let operation = type;
    if (type === "edit") {
      if (!Array.isArray(move.layout)) return null;
      const before = new Map(state.draft.map(([s, id]) => [id, s]));
      const after = new Map(move.layout.map(([s, id]) => [id, s]));
      payload.changes = [...new Set([...before.keys(), ...after.keys()])]
        .filter((id) => before.get(id) !== after.get(id))
        .map((id) => [id, after.get(id) ?? null]);
    }
    if (move.bot) {
      operation = "bot";
      payload = {
        action: move,
        layout:
          type === "play"
            ? grid.ordered(grid.arrange(move.board, new Map(state.layout)))
            : state.layout,
      };
    }
    const next = legacy.apply(
      state,
      { type: operation, payload },
      state.players,
    );
    if (!next) return null;
    return { ...next, turn: next.deal.turn, operation, players: state.players };
  }
  function project(state, seat) {
    return {
      ...rules.view(state.deal, seat),
      layout: state.layout,
      draft: state.draft,
      draftFaces: state.draftFaces,
      staged: state.draft
        .filter(([, id]) => state.deal.hands[state.deal.turn].includes(id))
        .map(([, id]) => id),
      operation: state.operation,
    };
  }
  const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
  const pack = (bytes) => btoa(String.fromCharCode(...bytes));
  const unpack = (value) =>
    Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  async function cipher(room, slot, parent, secret, value, read) {
    const key = await crypto.subtle.importKey(
      "raw",
      unpack(secret),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
    const bytes = read ? unpack(value) : null;
    const iv = read
      ? bytes.slice(0, 12)
      : crypto.getRandomValues(new Uint8Array(12));
    const params = {
      name: "AES-GCM",
      iv,
      additionalData: encode([room.roomId, slot, parent]),
    };
    if (read)
      return JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(params, key, bytes.slice(12)),
        ),
      );
    return pack([
      ...iv,
      ...new Uint8Array(
        await crypto.subtle.encrypt(params, key, encode(value)),
      ),
    ]);
  }
  const history = {
    async seal(room, view, local, deal, move) {
      const index = view.state.path.length;
      const key =
        local.privateState.replayKey ??
        pack(crypto.getRandomValues(new Uint8Array(32)));
      const at = Math.max(Date.now(), local.privateState.replayAt ?? 0);
      const value = index
        ? { move: move ?? null, at }
        : { initial: deal.deal, at };
      return {
        key,
        at,
        box: await cipher(
          room,
          "frame:" + index,
          view.state.head,
          key,
          value,
          false,
        ),
      };
    },
    async complete(room, view, key, pos, seat) {
      if (!key || !WorkTimeApp.services.rummikubHistory) return "waiting";
      try {
        const frames = view.accepted.filter((event) => event.type === "frame");
        if (frames.length !== view.state.path.length) return "waiting";
        let state, startedAt, completedAt;
        const steps = [];
        for (const [index, frame] of frames.entries()) {
          if (
            frame.eventId !== view.state.path[index] ||
            !frame.payload.history
          )
            return "waiting";
          const value = await cipher(
            room,
            frame.slot,
            frame.parentId,
            key,
            frame.payload.history,
            true,
          );
          if (
            !Number.isFinite(value.at) ||
            (completedAt !== undefined && value.at < completedAt)
          )
            throw Error("Invalid replay timestamp");
          completedAt = value.at;
          if (!index) {
            const deal = R.restore(value.initial);
            if (
              !deal ||
              deal.moves ||
              deal.board.length ||
              deal.hands.length !== room.config.seats
            )
              throw Error("Invalid replay start");
            state = {
              deal,
              layout: [],
              draft: [],
              draftFaces: null,
              turn: deal.turn,
              operation: "start",
              players: room.config.players,
            };
            startedAt = value.at;
            steps.push({ deal, layout: [], operation: "start" });
          } else if (value.move) {
            const before = state.deal.moves;
            state = play(state, value.move, state.deal.turn);
            if (!state) throw Error("Invalid replay move");
            if (state.deal.moves !== before)
              steps.push({
                deal: state.deal,
                layout: state.layout,
                operation: value.move.type,
              });
          }
          if (R.finished(state.deal) !== frame.payload.ended)
            throw Error("Invalid replay result");
        }
        const result = R.result(state.deal);
        if (
          !result ||
          !equal(result.winners, pos.winners) ||
          !equal(result.scores, pos.scores) ||
          !equal(project(state, seat).hand, pos.hand) ||
          !equal(state.deal.board, pos.board) ||
          !equal(state.layout, pos.layout)
        )
          throw Error("Invalid replay result");
        await WorkTimeApp.services.rummikubHistory.save({
          id: room.roomId,
          names: view.names,
          startedAt,
          completedAt,
          result,
          steps,
        });
        return "saved";
      } catch (error) {
        return error.name === "QuotaExceededError" ? "capacity" : "waiting";
      }
    },
  };
  const secured = G.createTableProtocol("rummikub", {
    ...rules,
    hostStart: false,
    create,
    view: project,
    play,
    history,
    bot: (state) => ({ ...rules.bot(state.deal), bot: true }),
  });
  const select = (room) => (room.rules === 2 ? legacy : secured);
  const byState = (state) => (state.keys ? secured : legacy);
  return {
    ...secured,
    continuous: true,
    rules: 3,
    compatibleRules: [2],
    recoverFinished: true,
    validSlot: (slot) => secured.validSlot(slot) || legacy.validSlot(slot),
    replay(config, actors, take, modified, previous, room) {
      return select(room).replay(config, actors, take, modified, previous);
    },
    project(room, view, local) {
      if (room.rules !== 2) return secured.project(room, view, local);
      legacy.project(room, view, local);
      if (view.state.winner !== null && view.state.position)
        view.state.position.historyStatus = "legacy";
    },
    command: (room, view, local, action) =>
      select(room).command(room, view, local, action),
    automatic: (room, view, local) => select(room).automatic(room, view, local),
    canResume: (room, state, local) =>
      select(room).canResume(room, state, local),
    hostStart: (view) => byState(view.state).hostStart?.(view) ?? false,
    previousProgress: (state) => byState(state).previousProgress(state),
    waitingForPeer: (view, seat) =>
      view && byState(view.state).waitingForPeer(view, seat),
    incremental: (state, events) => byState(state).incremental(state, events),
    expectedEvent: (room, state) => select(room).expectedEvent?.(room, state),
    eventId: (room, event) =>
      select(room).eventId?.(room, event) ??
      WorkTimeApp.services.sharedFolderTransport.newId(),
    quietEvent: (event) => legacy.quietEvent(event),
    deferredOperation: (event) => event.type === "request",
  };
};
