"use strict";
WorkTimeApp.games.pokerAi = (() => {
  const R = WorkTimeApp.games.pokerRules;
  function unknown(o) {
    const known = new Set(o.hand.concat(o.plays.flatMap((p) => p.cards)));
    return R.deck(o.mode).filter((c) => !known.has(c));
  }
  function bid(o) {
    const counts = Array(15).fill(0);
    o.hand.forEach((c) => counts[R.rank(c)]++);
    const strength =
      counts[14] * 2 +
      counts[13] +
      counts[12] +
      counts.filter((n) => n === 4).length * 3 +
      (counts[13] && counts[14] ? 2 : 0);
    const choice =
      strength >= 6 ? 3 : strength >= 4 ? 2 : strength >= 3 ? 1 : 0;
    return choice > o.bid ? choice : 0;
  }
  function ordered(o, moves) {
    const counts = Array(15).fill(0);
    o.hand.forEach((c) => counts[R.rank(c)]++);
    const teammateLeading =
      o.mode === "doudizhu" &&
      o.top &&
      o.leader !== o.landlord &&
      o.seat !== o.landlord;
    function merit(m) {
      if (m.cards.length === o.hand.length) return 1000;
      if (m.type === "pass") return teammateLeading ? 90 : -100;
      let value = m.cards.length * 3 - m.high * 0.36;
      const used = Array(15).fill(0);
      m.cards.forEach((c) => used[R.rank(c)]++);
      counts.forEach((n, i) => {
        if (used[i] && used[i] < n) value -= n === 4 ? 10 : 2;
      });
      if (m.type === "bomb" || m.type === "rocket") value -= 13;
      return value;
    }
    return moves
      .map((m) => ({ m, value: merit(m) }))
      .sort((a, b) => b.value - a.value)
      .map((row) => row.m);
  }
  // A bounded sample of plausible deals. Play each shortlisted lead on the same
  // deal so a fortunate assignment does not favour one candidate over another.
  function search(o, moves, seed, budget = 140) {
    const picks = ordered(o, moves).slice(0, 5);
    if (picks.length === 1 || picks[0].cards.length === o.hand.length)
      return picks[0];
    const rng = R.random(seed),
      deadline = performance.now() + budget;
    const totals = picks.map(() => 0);
    for (let sample = 0; sample < 12; sample++) {
      const pool = R.shuffle(unknown(o), rng);
      const hands = o.counts.map((n, i) =>
        i === o.seat ? o.hand : pool.splice(0, n),
      );
      const values = [];
      for (const candidate of picks) {
        const s = {
          mode: o.mode,
          turn: o.seat,
          phase: "play",
          hands: [...hands],
          plays: [...o.plays],
          leader: o.leader,
          top: o.top,
          bombs: o.bombs,
          landlord: -1,
        };
        R.play(s, candidate);
        while (s.phase === "play") {
          if (performance.now() > deadline) break;
          const obs = R.observe(s);
          R.play(s, ordered(obs, R.generate(obs))[0]);
        }
        if (s.phase !== "end") break;
        values.push(s.scores[o.seat]);
      }
      if (values.length !== picks.length) break;
      values.forEach((v, i) => (totals[i] += v));
    }
    return picks[totals.indexOf(Math.max(...totals))];
  }
  function cardVector(cards) {
    const v = Array(54).fill(0),
      counts = Array(15).fill(0);
    for (const c of cards) {
      const r = R.rank(c);
      v[r < 13 ? r * 4 + counts[r]++ : r + 39] = 1;
    }
    return v;
  }
  function features(o, moves) {
    const landlord = o.landlord,
      down = R.next(landlord),
      up = R.next(down);
    const role =
      o.seat === landlord
        ? "landlord"
        : o.seat === down
          ? "landlord_down"
          : "landlord_up";
    const team = o.seat === down ? up : down;
    const vector = cardVector;
    const oneHot = (n, i) =>
      Array.from({ length: n }, (_, j) => Number(i === j));
    const played = (i) =>
      vector(o.plays.filter((p) => p.seat === i).flatMap((p) => p.cards));
    const last = (i) =>
      vector(o.plays.findLast((p) => p.seat === i)?.cards || []);
    const top = vector(o.top?.cards || []);
    const fields = [vector(o.hand), vector(unknown(o))];
    if (o.seat === landlord)
      fields.push(
        top,
        played(up),
        played(down),
        oneHot(17, o.counts[up] - 1),
        oneHot(17, o.counts[down] - 1),
      );
    else
      fields.push(
        played(landlord),
        played(team),
        top,
        last(landlord),
        last(team),
        oneHot(20, o.counts[landlord] - 1),
        oneHot(17, o.counts[team] - 1),
      );
    const base = fields.concat([oneHot(15, o.bombs)]).flat();
    const width = base.length + 54;
    const history = new Float32Array(810);
    const recent = o.plays.slice(-15);
    recent.forEach((p, i) =>
      history.set(vector(p.cards), (15 - recent.length + i) * 54),
    );
    const x = new Float32Array(width * moves.length),
      z = new Float32Array(810 * moves.length);
    moves.forEach((m, i) => {
      x.set(base, width * i);
      x.set(vector(m.cards), width * i + base.length);
      z.set(history, 810 * i);
    });
    return { role, x, z, width };
  }
  function strength(openingRating) {
    if (openingRating == null) return { bestChance: 1, budget: 140 };
    if (openingRating < 300) return { bestChance: 0.6, budget: 70 };
    if (openingRating < 900) return { bestChance: 0.85, budget: 140 };
    return { bestChance: 1, budget: 220 };
  }
  return { bid, ordered, search, features, strength };
})();
