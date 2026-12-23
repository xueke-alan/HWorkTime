"use strict";

WorkTimeApp.games.billiardsOnline = (() => {
  const R = WorkTimeApp.games.billiardsRules;
  const P = WorkTimeApp.games.billiardsPhysics;
  // The shared directory allows 512 records, including the guest's join.
  const maxShots = 511;
  const slot = (shots) => "shot:" + (shots + 1);

  function validShot(position, shot) {
    if (
      !shot ||
      !Number.isFinite(shot.angle) ||
      Math.abs(shot.angle) > Math.PI ||
      !Number.isFinite(shot.power) ||
      shot.power <= 1e-8 ||
      shot.power > 100
    )
      return false;
    const callPocket =
      position.variant === "eight" &&
      !position.opening &&
      R.targets(position)[0] === 8;
    const nominate =
      position.variant === "snooker" && position.stage === "color";
    const place = shot.place;
    return (
      (position.hand
        ? place &&
          Number.isFinite(place.x) &&
          Number.isFinite(place.y) &&
          R.canPlace(position, place.x, place.y)
        : place === null) &&
      (callPocket
        ? Number.isInteger(shot.pocket) &&
          shot.pocket >= 0 &&
          shot.pocket < P.pockets.length
        : shot.pocket === null) &&
      (nominate
        ? R.targets(position).includes(shot.color)
        : shot.color === null)
    );
  }

  function withPlacement(position, place) {
    if (!place) return position;
    return {
      ...position,
      balls: position.balls.map((ball) =>
        ball.id === 0 ? { id: 0, x: place.x, y: place.y } : ball,
      ),
    };
  }

  function validResult(position, result) {
    const table = P.forVariant(position.variant);
    const remaining = new Set(position.balls.map(({ id }) => id));
    const log = result?.log;
    if (
      !Array.isArray(result?.balls) ||
      !Array.isArray(log?.rails) ||
      !Array.isArray(log.drops) ||
      result.balls.length + log.drops.length !== remaining.size ||
      log.rails.length > remaining.size ||
      (log.first !== null && (!log.first || !remaining.has(log.first))) ||
      (log.first === null && log.rails.length > 0) ||
      new Set(log.rails).size !== log.rails.length ||
      !log.rails.every((id) => remaining.has(id))
    )
      return false;
    return (
      result.balls.every(
        (ball) =>
          ball &&
          Number.isFinite(ball.x) &&
          Number.isFinite(ball.y) &&
          table.playable(ball.x, ball.y, 0.15) &&
          remaining.delete(ball.id),
      ) &&
      log.drops.every(
        (drop) =>
          drop &&
          Number.isInteger(drop.pocket) &&
          drop.pocket >= 0 &&
          drop.pocket < table.pockets.length &&
          typeof drop.afterContact === "boolean" &&
          (!drop.afterContact || log.first !== null) &&
          remaining.delete(drop.id),
      )
    );
  }

  function settle(position, result, shot) {
    return R.finish(
      {
        ...position,
        groups: position.groups.slice(),
        scores: position.scores.slice(),
        seats: position.seats.slice(),
      },
      result,
      shot,
    );
  }

  function simulate(position, shot) {
    const table = P.forVariant(position.variant);
    const { balls } = withPlacement(position, shot.place);
    const sim = table.start(balls, shot.angle, shot.power);
    // Resolve at most 30 seconds of table time without advancing the UI clock.
    table.advance(sim, 30);
    const { first, rails, drops } = sim.log;
    const result = {
      balls: sim.balls.map(({ id, x, y }) => ({ id, x, y })),
      log: { first, rails, drops },
    };
    return sim.done && validResult(position, result) ? result : null;
  }

  function replay(config, actors, take, _modified, previous) {
    let position = previous?.position ?? R.create(config.variant, "duel");
    let head = previous?.head ?? null;
    let shots = previous?.shots ?? 0;
    let latest = previous?.latest ?? null;
    while (actors[1] && position.winner === null && shots < maxShots) {
      let next;
      const event = take(slot(shots), (record) => {
        const { shot, result } = record.payload ?? {};
        if (
          record.type !== "shot" ||
          record.parentId !== head ||
          record.seat !== position.turn ||
          record.actorId !== actors[position.turn] ||
          !validShot(position, shot) ||
          !validResult(position, result)
        )
          return false;
        try {
          next = settle(position, result, shot);
          return true;
        } catch {
          return false;
        }
      });
      if (!event) break;
      const { shot } = event.payload;
      latest = { before: withPlacement(position, shot.place), shot };
      position = next;
      head = event.eventId;
      shots++;
    }
    return {
      position,
      head,
      shots,
      latest,
      turn: position.turn,
      winner: position.winner ?? (shots === maxShots ? "draw" : null),
    };
  }

  function command(_room, { state, actors }, { seat }, action) {
    const { position, head, shots, turn, winner } = state;
    if (
      action.type !== "shot" ||
      !actors[1] ||
      winner !== null ||
      head !== action.head ||
      seat !== turn ||
      !validShot(position, action.shot)
    )
      return null;
    const result = simulate(position, action.shot);
    if (!result)
      throw WorkTimeApp.services.sharedFolderTransport.error("InvalidShot");
    return {
      event: {
        slot: slot(shots),
        type: "shot",
        parentId: head,
        payload: { shot: action.shot, result },
      },
    };
  }

  return {
    id: "billiards",
    incremental: true,
    rules: 1,
    replay,
    command,
    automatic: () => null,
    previousProgress: (state, actors) => ({
      shots: state.shots,
      started: !!actors[1],
    }),
    waitingForPeer: (view, seat) =>
      !!view?.actors[1] &&
      view.state.winner === null &&
      view.state.turn !== seat,
    validConfig: (config) => R.variants.includes(config?.variant),
    validSlot: (name) =>
      name === "join" ||
      (/^shot:[1-9]\d{0,2}$/.test(name) && Number(name.slice(5)) <= maxShots),
  };
})();
