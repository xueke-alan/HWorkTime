"use strict";

WorkTimeApp.games.battleshipOnline = (() => {
  const R = WorkTimeApp.games.battleshipRules;
  const { digest, newId, id, error } =
    WorkTimeApp.services.sharedFolderTransport;
  const config = { size: 10, rule: "single" };
  const rules = 2;
  const game = "battleship";

  function event(slot, type, payload, parentId = null) {
    return { slot, type, payload, parentId };
  }

  function replay(settings, actors, take, _modified, previous) {
    const { size, rule } = settings;
    const charts = [R.createChart(size), R.createChart(size)];
    const sunk = [[], []];
    const history = [];
    const match = previous
      ? structuredClone(previous)
      : {
          charts,
          sunk,
          history,
          turn: 0,
          pending: null,
          winner: null,
          head: null,
          ready: [],
          revealed: [],
        };
    function accepts(record, seat, type, parentId = null) {
      return (
        !!actors[seat] &&
        record.actorId === actors[seat] &&
        record.seat === seat &&
        record.type === type &&
        record.parentId === parentId
      );
    }
    if (!previous)
      match.ready = [0, 1].map((seat) =>
        actors[seat]
          ? take(
              "ready:" + seat,
              (record) =>
                accepts(record, seat, "ready") &&
                typeof record.payload === "string" &&
                /^[a-f0-9]{64}$/.test(record.payload),
            )
          : null,
      );
    if (!match.ready.every(Boolean)) return match;
    if (!previous)
      match.revealed = [0, 1].map((seat) =>
        take(
          "fleet:" + seat,
          (record) =>
            accepts(record, seat, "fleet") &&
            id(record.payload?.salt) &&
            R.validFleet(record.payload.fleet, size),
        ),
      );
    if (!match.revealed.every(Boolean)) return match;
    for (
      let number = match.history.length + 1;
      number <= 2 * size * size;
      number++
    ) {
      const shooter = match.turn;
      const chart = match.charts[shooter];
      if (match.winner !== null) break;
      const shot = take(
        "shot:" + number,
        (record) =>
          accepts(record, shooter, "shot", match.head) &&
          record.eventId === shotId(record, number) &&
          Number.isInteger(record.payload) &&
          chart.marks[record.payload] === "water",
      );
      if (!shot) break;
      const cell = shot.payload;
      const result = R.resolveShot(
        chart,
        match.revealed[1 - shooter].payload.fleet,
        cell,
      );
      R.applyShot(chart, size, cell, result);
      if (result.result === "sunk")
        match.sunk[shooter][result.index] = result.cells;
      match.head = shot.eventId;
      match.history.push({ shooter, cell, result });
      if (chart.sunk.every(Boolean)) {
        match.winner = shooter;
        break;
      }
      if (rule === "single" || result.result === "miss")
        match.turn = 1 - shooter;
    }
    return match;
  }

  function commitment(room, seat, { fleet, salt }) {
    return digest(
      JSON.stringify([
        room.roomId,
        seat,
        room.rules,
        room.config.size,
        fleet,
        salt,
      ]),
    );
  }

  async function verify(room, { ready, revealed, history, winner }) {
    if (!revealed.every(Boolean) || revealed.length !== 2)
      return "PendingVerification";
    for (const [seat, record] of revealed.entries())
      if (
        (await commitment(room, seat, record.payload)) !== ready[seat].payload
      )
        return "VerificationFailed";
    const charts = [
      R.createChart(room.config.size),
      R.createChart(room.config.size),
    ];
    for (const { shooter, cell, result } of history) {
      const chart = charts[shooter];
      const expected = R.resolveShot(
        chart,
        revealed[1 - shooter].payload.fleet,
        cell,
      );
      if (
        result.result !== expected.result ||
        (result.result === "sunk" &&
          (result.index !== expected.index ||
            result.cells.some((q, i) => q !== expected.cells[i])))
      )
        return "VerificationFailed";
      R.applyShot(chart, room.config.size, cell, expected);
    }
    return charts[winner]?.sunk.every(Boolean)
      ? "Verified"
      : "VerificationFailed";
  }

  async function command(room, { state }, local, action) {
    const { seat } = local;
    if (
      action.type === "ready" &&
      !state.ready[seat] &&
      R.validFleet(action.fleet, room.config.size)
    ) {
      const next = { fleet: action.fleet, salt: newId() };
      return {
        event: event(
          "ready:" + seat,
          "ready",
          await commitment(room, seat, next),
        ),
        privateState: next,
      };
    }
    if (
      action.type === "shot" &&
      action.head === state.head &&
      state.revealed.length === 2 &&
      state.revealed.every(Boolean) &&
      state.turn === seat &&
      state.winner === null &&
      !state.pending &&
      Number.isInteger(action.cell) &&
      state.charts[seat].marks[action.cell] === "water"
    )
      return {
        event: event(
          "shot:" + (state.history.length + 1),
          "shot",
          action.cell,
          state.head,
        ),
      };
    if (action.type !== "ready" && action.type !== "shot")
      throw error("Conflict");
    // Another tab may already have applied the requested operation.
    if (action.type === "shot" || state.ready[seat]) return null;
    throw error("Damaged");
  }

  async function hasMatchingFleet(room, state, { seat, privateState }) {
    return (
      privateState &&
      state.ready[seat] &&
      id(privateState.salt) &&
      R.validFleet(privateState.fleet, room.config.size) &&
      (await commitment(room, seat, privateState)) === state.ready[seat].payload
    );
  }

  async function validateView(room, view) {
    for (const [seat, record] of view.state.revealed.entries()) {
      if (
        record &&
        (await commitment(room, seat, record.payload)) !==
          view.state.ready[seat]?.payload
      )
        throw error("Conflict");
    }
  }

  async function automatic(room, { state }, local) {
    const { seat, privateState } = local;
    if (state.ready[seat] && !(await hasMatchingFleet(room, state, local)))
      throw error("MissingLocal");
    if (state.ready.every(Boolean) && !state.revealed[seat])
      return { event: event("fleet:" + seat, "fleet", privateState) };
    return null;
  }
  const shotId = (room, number) =>
    room.roomId.slice(0, 28) + number.toString(16).padStart(4, "0");

  return {
    id: game,
    config,
    rules,
    obsoleteRules: [1],
    incremental: (state) =>
      state.revealed.length === 2 &&
      state.revealed.every(Boolean) &&
      state.winner === null,
    validateView,
    eventId: (room, command) =>
      command.type === "shot"
        ? shotId(room, Number(command.slot.slice(5)))
        : newId(),
    expectedEvent: (room, state) =>
      state.revealed.length === 2 &&
      state.revealed.every(Boolean) &&
      state.winner === null
        ? shotId(room, state.history.length + 1)
        : null,
    quietEvent: (event) => event.type === "shot",
    previousProgress: (state) => ({
      shots: state.history.length,
      started: state.revealed.length === 2 && state.revealed.every(Boolean),
    }),
    replay,
    command,
    automatic,
    canResume: (room, state, local) =>
      !state.ready[local.seat] || hasMatchingFleet(room, state, local),
    verify,
    waitingForPeer(view, seat) {
      if (!view?.actors[1]) return false;
      const { winner, ready, revealed, turn } = view.state;
      if (winner !== null) return false;
      if (!ready.every(Boolean)) return !!ready[seat] && !ready[1 - seat];
      if (!revealed[seat] || !revealed[1 - seat]) return true;
      return turn !== seat;
    },
    validConfig: (value) =>
      R.boards.has(value?.size) && ["single", "streak"].includes(value.rule),
    validSlot: (slot) =>
      /^(?:join|(?:ready|fleet):[01]|shot:[1-9]\d{0,2})$/.test(slot),
  };
})();
