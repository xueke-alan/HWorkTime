"use strict";
WorkTimeApp.games.billiardsRules = (() => {
  const P = WorkTimeApp.games.billiardsPhysics;
  const variants = ["eight", "nine", "snooker"],
    modes = ["cpu", "duel", "doubles"];
  const colors = [16, 17, 18, 19, 20, 21];
  const snookerTable = P.forVariant("snooker"),
    mid = snookerTable.height / 2;
  const spots = [
    [snookerTable.baulk, mid + snookerTable.dRadius],
    [snookerTable.baulk, mid - snookerTable.dRadius],
    [snookerTable.baulk, mid],
    [400, mid],
    [600, mid],
    [800 - 324 * snookerTable.unit, mid],
  ];
  const value = (id) => (id >= 16 ? id - 14 : 1);
  const group = (id) => (id === 8 ? 0 : id < 8 ? 1 : 2);
  function create(variant = "eight", mode = "cpu") {
    const snooker = variant === "snooker";
    const table = P.forVariant(variant),
      spacing = table.radius * 2 + 0.03;
    const balls = [{ id: 0, x: snooker ? 128 : 190, y: table.height / 2 }];
    const rows = variant === "nine" ? [1, 2, 3, 2, 1] : [1, 2, 3, 4, 5];
    const rack =
      variant === "eight"
        ? [1, 10, 3, 12, 8, 5, 14, 7, 9, 2, 4, 11, 6, 13, 15]
        : variant === "nine"
          ? [1, 2, 3, 4, 9, 5, 6, 7, 8]
          : Array.from({ length: 15 }, (_, i) => i + 1);
    let index = 0;
    rows.forEach((n, row) => {
      for (let col = 0; col < n; col++)
        balls.push({
          id: rack[index++],
          x:
            (snooker ? 600 + spacing + 0.3 : 600) +
            (row * spacing * Math.sqrt(3)) / 2,
          y: table.height / 2 + (col - (n - 1) / 2) * spacing,
        });
    });
    if (snooker)
      colors.forEach((id, i) =>
        balls.push({ id, x: spots[i][0], y: spots[i][1] }),
      );
    return {
      variant,
      mode,
      balls,
      turn: 0,
      seats: [0, 0],
      scores: [0, 0],
      stroke: 0,
      opening: true,
      groups: [0, 0],
      stage: "red",
      hand: snooker ? "d" : "",
      winner: null,
      reason: "",
      tiebreak: false,
    };
  }
  function targets(s) {
    const ids = s.balls.map((b) => b.id).filter(Boolean);
    if (s.variant === "snooker") {
      if (s.stage === "red") return ids.filter((id) => id < 16);
      if (s.stage === "color") return ids.filter((id) => id >= 16);
      return [Math.min(...ids)];
    }
    if (s.variant === "nine") return [Math.min(...ids)];
    const own = ids.filter(
      (id) => id !== 8 && (!s.groups[s.turn] || group(id) === s.groups[s.turn]),
    );
    return own.length ? own : [8];
  }
  function canPlace(s, x, y) {
    const P = WorkTimeApp.games.billiardsPhysics.forVariant(s.variant);
    return (
      !!s.hand &&
      P.fits(s.balls, 0, x, y) &&
      (s.hand !== "d" ||
        (x <= P.baulk &&
          Math.hypot(x - P.baulk, y - P.height / 2) <= P.dRadius))
    );
  }
  function respot(s, id) {
    const P = WorkTimeApp.games.billiardsPhysics.forVariant(s.variant);
    const home =
      id >= 16
        ? spots[id - 16]
        : id
          ? [600, 200]
          : s.hand === "d"
            ? [128, mid]
            : [190, 200];
    const candidates = [home];
    if (id >= 16) candidates.push(...spots.slice().reverse());
    const valid = (x, y) =>
      id ? P.fits(s.balls, id, x, y) : canPlace(s, x, y);
    let point = candidates.find(([x, y]) => valid(x, y));
    if (!point) {
      for (let offset = 1; offset < P.width && !point; offset++) {
        for (const x of [home[0] + offset, home[0] - offset])
          if (valid(x, home[1])) {
            point = [x, home[1]];
            break;
          }
      }
    }
    if (!point) {
      for (let y = P.radius; y < P.height && !point; y += 2)
        for (let x = P.radius; x < P.width; x += 2)
          if (valid(x, y)) {
            point = [x, y];
            break;
          }
    }
    if (!point) throw Error("No legal ball position");
    s.balls.push({ id, x: point[0], y: point[1] });
  }
  function finish(s, sim, choice) {
    const legal = targets(s),
      player = s.turn,
      other = 1 - player;
    const { first, rails, drops } = sim.log;
    const down = drops.map((d) => d.id),
      objects = down.filter(Boolean),
      scratch = down.includes(0);
    s.balls = sim.balls.map(({ id, x, y }) => ({ id, x, y }));
    s.hand = "";
    let foul = scratch ? "scratch" : !legal.includes(first) ? "contact" : "";
    let keep = false;
    if (s.variant === "snooker") {
      const on = s.stage === "color" ? choice.color : legal[0];
      const valid = (id) => (s.stage === "red" ? id > 0 && id < 16 : id === on);
      if (!foul && !valid(first)) foul = "contact";
      if (!foul && objects.some((id) => !valid(id))) foul = "wrongPot";
      if (foul)
        s.scores[other] += Math.max(
          4,
          value(on),
          ...objects.map(value),
          valid(first) ? 0 : value(first),
        );
      else {
        const points = objects.reduce((sum, id) => sum + value(id), 0);
        s.scores[player] += points;
        s.stroke += points;
        keep = points > 0;
      }
      const lastBlack = s.stage === "clear" && on === 21;
      if (lastBlack && (foul || keep)) {
        if (s.scores[0] !== s.scores[1])
          s.winner = s.scores[0] > s.scores[1] ? 0 : 1;
        else {
          s.tiebreak = true;
          s.balls = s.balls.filter((b) => b.id !== 0 && b.id !== 21);
          respot(s, 21);
          s.hand = "d";
          keep = false;
        }
      } else {
        for (const id of objects.filter((id) => id >= 16).sort((a, b) => b - a))
          if (s.stage !== "clear" || foul) respot(s, id);
        if (s.stage === "red" && keep) s.stage = "color";
        else
          s.stage = s.balls.some((b) => b.id > 0 && b.id < 16)
            ? "red"
            : "clear";
      }
      if (scratch && s.winner === null) s.hand = "d";
    } else {
      if (
        !foul &&
        s.opening &&
        !objects.length &&
        rails.filter(Boolean).length < 4
      )
        foul = "weakBreak";
      if (
        !foul &&
        !s.opening &&
        !rails.length &&
        !drops.some((d) => d.id && d.afterContact)
      )
        foul = "noRail";
      if (s.variant === "nine") {
        if (down.includes(9)) {
          if (foul) respot(s, 9);
          else s.winner = player;
        }
        keep = !!objects.length;
      } else {
        if (down.includes(8)) {
          if (s.opening) respot(s, 8);
          else {
            const called =
              drops.find((d) => d.id === 8).pocket === choice.pocket;
            if (!foul && (!legal.includes(8) || !called)) foul = "illegalEight";
            s.winner = foul ? other : player;
          }
        }
        const own = objects.find((id) => id !== 8 && legal.includes(id));
        if (!foul && !s.opening && !s.groups[player] && own) {
          s.groups[player] = group(own);
          s.groups[other] = 3 - s.groups[player];
        }
        keep = !!own;
      }
      if (foul && s.winner === null) s.hand = "any";
      if (!foul)
        s.scores[player] += objects.filter(
          (id) => !(s.variant === "eight" && s.opening && id === 8),
        ).length;
    }
    if (!s.balls.some((b) => !b.id) && s.winner === null) respot(s, 0);
    s.reason = foul;
    s.opening = false;
    if (s.mode === "doubles") s.seats[player] = 1 - s.seats[player];
    if (foul || !keep) {
      s.turn = other;
      s.stroke = 0;
    }
    return s;
  }
  function restore(raw) {
    if (!raw || !variants.includes(raw.variant) || !modes.includes(raw.mode))
      return null;
    const s = create(raw.variant, raw.mode);
    const P = WorkTimeApp.games.billiardsPhysics.forVariant(raw.variant);
    const pair = (a, check) =>
      Array.isArray(a) && a.length === 2 && a.every(check);
    const bit = (n) => n === 0 || n === 1,
      nat = (n) => Number.isSafeInteger(n) && n >= 0;
    if (
      !bit(raw.turn) ||
      !pair(raw.seats, bit) ||
      !pair(raw.scores, nat) ||
      !nat(raw.stroke) ||
      !pair(raw.groups, (n) => [0, 1, 2].includes(n)) ||
      ![0, 3].includes(raw.groups[0] + raw.groups[1]) ||
      !["red", "color", "clear"].includes(raw.stage) ||
      !["", "d", "any"].includes(raw.hand) ||
      ![
        "",
        "scratch",
        "contact",
        "noRail",
        "weakBreak",
        "illegalEight",
        "wrongPot",
      ].includes(raw.reason) ||
      typeof raw.opening !== "boolean" ||
      typeof raw.tiebreak !== "boolean" ||
      !(raw.winner === null || bit(raw.winner))
    )
      return null;
    const max = s.balls.length - 1;
    if (
      !Array.isArray(raw.balls) ||
      raw.balls.length > max + 1 ||
      raw.balls.some(
        (b) =>
          !b ||
          !nat(b.id) ||
          b.id > max ||
          !Number.isFinite(b.x) ||
          !Number.isFinite(b.y) ||
          !P.playable(b.x, b.y, 0.15),
      )
    )
      return null;
    const ids = new Set(raw.balls.map((b) => b.id));
    const cue = raw.balls.find((b) => b.id === 0);
    if (raw.mode !== "doubles" && raw.seats.some(Boolean)) return null;
    if (raw.variant === "snooker") {
      if (
        raw.groups.some(Boolean) ||
        raw.hand === "any" ||
        (raw.hand === "d" &&
          (!cue ||
            cue.x > P.baulk ||
            Math.hypot(cue.x - P.baulk, cue.y - P.height / 2) > P.dRadius))
      )
        return null;
    } else if (
      raw.hand === "d" ||
      raw.stage !== "red" ||
      raw.tiebreak ||
      raw.stroke ||
      (raw.variant === "nine" && raw.groups.some(Boolean))
    )
      return null;
    if (
      ids.size !== raw.balls.length ||
      raw.balls.some((a, i) =>
        raw.balls
          .slice(i + 1)
          .some((b) => P.distance(a, b) < 2 * P.radius - 0.15),
      )
    )
      return null;
    if (
      raw.winner === null &&
      (!ids.has(0) ||
        !ids.has(raw.variant === "nine" ? 9 : raw.variant === "eight" ? 8 : 21))
    )
      return null;
    if (
      raw.variant === "snooker" &&
      raw.winner === null &&
      ((raw.stage === "red" && !raw.balls.some((b) => b.id > 0 && b.id < 16)) ||
        (raw.stage !== "clear" && colors.some((id) => !ids.has(id))) ||
        (raw.stage === "clear" && raw.balls.some((b) => b.id > 0 && b.id < 16)))
    )
      return null;
    for (const key of Object.keys(s)) s[key] = raw[key];
    s.balls = raw.balls.map(({ id, x, y }) => ({ id, x, y }));
    for (const key of ["seats", "scores", "groups"]) s[key] = raw[key].slice();
    return s;
  }
  return {
    variants,
    modes,
    colors,
    spots,
    create,
    targets,
    canPlace,
    finish,
    restore,
  };
})();
