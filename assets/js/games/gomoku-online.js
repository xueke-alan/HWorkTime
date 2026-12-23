"use strict";

WorkTimeApp.games.gomokuOnline = (() => {
  const R = WorkTimeApp.games.gomokuRules;
  const slot = (position) => "move:" + (position.path.length + 1);

  function replay(config, actors, take, _modified, previous) {
    const position = previous
      ? structuredClone(previous.position)
      : R.createDuel();
    let head = previous?.head ?? null;
    while (actors[1] && position.status === "playing") {
      const turn = position.path.length % 2;
      const move = take(
        slot(position),
        (record) =>
          record.type === "move" &&
          record.actorId === actors[turn] &&
          record.seat === turn &&
          record.parentId === head &&
          R.placeDuelStone(position, record.payload, config.forbidden),
      );
      if (!move) break;
      head = move.eventId;
    }
    return {
      position,
      head,
      turn: position.path.length % 2,
      winner: { won: 0, lost: 1, draw: "draw", playing: null }[position.status],
    };
  }

  function command(room, { state, actors }, { seat }, action) {
    const { position, head, turn, winner } = state;
    if (
      action.type !== "move" ||
      !actors[1] ||
      winner !== null ||
      head !== action.head ||
      seat !== turn ||
      !R.legalMove(position.board, action.cell, seat + 1, room.config.forbidden)
    )
      return null;
    return {
      event: {
        slot: slot(position),
        type: "move",
        parentId: head,
        payload: action.cell,
      },
    };
  }

  return {
    id: "gomoku",
    rules: 1,
    incremental: true,
    replay,
    command,
    automatic: () => null,
    previousProgress: (state, actors) => ({
      moves: state.position.path.length,
      started: !!actors[1],
    }),
    waitingForPeer: (view, seat) =>
      !!view?.actors[1] &&
      view.state.winner === null &&
      view.state.turn !== seat,
    validConfig: (config) => typeof config?.forbidden === "boolean",
    validSlot: (name) =>
      name === "join" ||
      (/^move:[1-9]\d{0,2}$/.test(name) &&
        Number(name.slice(5)) <= R.size ** 2),
  };
})();
