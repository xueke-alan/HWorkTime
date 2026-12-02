"use strict";
WorkTimeApp.games.pokerRules = (() => {
  const fast = "paodekuai";
  const rank = (card) => (card < 52 ? Math.floor(card / 4) : card - 39);
  const sorted = (cards) => [...cards].sort((a, b) => a - b);
  const ranksKey = (cards) => sorted(cards.map(rank)).join(",");
  const next = (seat) => (seat + 1) % 3;
  const deck = (mode) =>
    Array.from({ length: 54 }, (_, i) => i).filter(
      (i) => mode !== fast || (i < 49 && i !== 47),
    );
  function random(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let n = Math.imul(seed ^ (seed >>> 15), seed | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(cards, rng) {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }
  function create(mode, seed) {
    const rng = random(seed),
      cards = shuffle(deck(mode), rng),
      size = mode === fast ? 16 : 17;
    const hands = [0, 1, 2].map((i) =>
      sorted(cards.slice(i * size, (i + 1) * size)),
    );
    return {
      mode,
      seed,
      hands,
      bottom: cards.slice(3 * size),
      turn:
        mode === fast
          ? hands.findIndex((h) => h.includes(0))
          : Math.floor(rng() * 3),
      phase: mode === fast ? "play" : "bid",
      bids: [],
      landlord: -1,
      bid: 0,
      top: null,
      leader: -1,
      plays: [],
      bombs: 0,
      spring: false,
      scores: null,
    };
  }
  // Every consumer sees exactly the acting seat's information.
  function observe(s) {
    return {
      mode: s.mode,
      seat: s.turn,
      hand: s.hands[s.turn],
      counts: s.hands.map((h) => h.length),
      phase: s.phase,
      bid: s.bid,
      landlord: s.landlord,
      bottom: s.phase === "bid" || s.landlord < 0 ? [] : s.bottom,
      leader: s.leader,
      top: s.top,
      plays: s.plays,
      bombs: s.bombs,
    };
  }
  function beats(move, top) {
    if (!top) return true;
    if (move.type === "rocket") return top.type !== "rocket";
    if (move.type === "bomb" && top.type !== "bomb")
      return top.type !== "rocket";
    return (
      move.type === top.type &&
      move.span === top.span &&
      move.high > top.high &&
      (move.cards.length === top.cards.length || move.short === true)
    );
  }
  // Choose rank multisets directly, avoiding suit permutations of identical moves.
  function generate(o) {
    const groups = Array.from({ length: 15 }, () => []);
    for (const card of sorted(o.hand)) groups[rank(card)].push(card);
    const moves = new Map(),
      pdk = o.mode === fast;
    const first = pdk && !o.plays.length;
    const highSingle =
      pdk && o.counts[next(o.seat)] === 1 ? Math.max(...o.hand.map(rank)) : -1;
    function add(type, high, span, cards, short = false) {
      const move = { type, high, span, cards, short };
      if (
        !beats(move, o.top) ||
        (first && !cards.includes(0)) ||
        (type === "single" && high < highSingle)
      )
        return;
      const key = ranksKey(cards);
      // Four consecutive triples can also be enumerated as three triples
      // with wings. An unaccompanied triple run is the canonical lead.
      if (!moves.has(key) || type === "plane") moves.set(key, move);
    }
    function attach(type, body, start, end, needed, unit, short = false) {
      const rest = groups.filter(
        (g, i) => g.length >= unit && (i < start || i > end),
      );
      function choose(index, left, chosen) {
        if (!left) {
          add(type, end, end - start + 1, body.concat(chosen), short);
          return;
        }
        for (let i = index; i < rest.length; i++) {
          const max = unit === 2 ? 1 : Math.min(left, rest[i].length);
          for (let n = 1; n <= max; n++)
            choose(i + 1, left - n, chosen.concat(rest[i].slice(0, n * unit)));
        }
      }
      choose(0, needed, []);
    }
    function triples(start, end, body) {
      const span = end - start + 1;
      if (pdk) {
        const needed = Math.min(span * 2, o.hand.length - body.length);
        attach("tripleFast", body, start, end, needed, 1, needed < span * 2);
      } else {
        add(span === 1 ? "triple" : "plane", end, span, body);
        attach("tripleSingles", body, start, end, span, 1);
        attach("triplePairs", body, start, end, span, 2);
      }
    }
    groups.forEach((g, i) => {
      if (!g.length) return;
      add("single", i, 1, g.slice(0, 1));
      if (g.length >= 2) add("pair", i, 1, g.slice(0, 2));
      if (g.length >= 3) triples(i, i, g.slice(0, 3));
      if (g.length === 4) {
        add("bomb", i, 1, g);
        if (!pdk) {
          attach("fourSingles", g, i, i, 2, 1);
          attach("fourPairs", g, i, i, 2, 2);
        }
      }
    });
    if (groups[13].length && groups[14].length) add("rocket", 14, 1, [52, 53]);
    for (let start = 0; start < 12; start++) {
      for (let unit = 1; unit <= 3; unit++) {
        const cards = [],
          min = unit === 1 ? 5 : unit === 2 && !pdk ? 3 : 2;
        for (let end = start; end < 12 && groups[end].length >= unit; end++) {
          cards.push(...groups[end].slice(0, unit));
          const span = end - start + 1;
          if (span < min) continue;
          if (unit === 3) triples(start, end, [...cards]);
          else add(unit === 1 ? "straight" : "pairs", end, span, [...cards]);
        }
      }
    }
    if (o.top && (!pdk || !moves.size))
      moves.set("", { type: "pass", cards: [] });
    return Array.from(moves.values());
  }
  const legalBids = (o) => [0, 1, 2, 3].filter((b) => b === 0 || b > o.bid);
  function settle(s) {
    const winner = s.turn;
    s.phase = "end";
    if (s.mode === fast) {
      s.scores = s.hands.map((h) => -h.length);
      s.scores[winner] = -s.scores.reduce((a, b) => a + b, 0);
      return;
    }
    const landlordWins = winner === s.landlord;
    const played = s.plays.filter((p) => p.cards.length);
    s.spring = landlordWins
      ? played.every((p) => p.seat === s.landlord)
      : played.filter((p) => p.seat === s.landlord).length === 1;
    const unit =
      s.bid * 2 ** (s.bombs + Number(s.spring)) * (landlordWins ? 1 : -1);
    s.scores = s.hands.map((_, i) => (i === s.landlord ? 2 * unit : -unit));
  }
  function play(s, move) {
    const { cards } = move;
    s.plays.push({ seat: s.turn, cards });
    if (cards.length) {
      const used = new Set(cards);
      s.hands[s.turn] = s.hands[s.turn].filter((c) => !used.has(c));
      s.top = move;
      s.leader = s.turn;
      if (["rocket", "bomb"].includes(move.type)) s.bombs++;
      if (!s.hands[s.turn].length) {
        settle(s);
        return;
      }
    }
    s.turn = next(s.turn);
    if (s.turn === s.leader) s.top = null;
  }
  // Validate a human move, worker reply or saved event before altering the table.
  function apply(s, action) {
    if (s.phase === "bid") {
      if (!legalBids(s).includes(action)) return false;
      s.bids.push({ seat: s.turn, value: action });
      if (action) {
        s.bid = action;
        s.landlord = s.turn;
      }
      s.turn = next(s.turn);
      if (action === 3 || s.bids.length === 3) {
        if (!s.bid) {
          Object.assign(
            s,
            create(s.mode, (Math.imul(s.seed, 1664525) + 1013904223) >>> 0),
          );
          return true;
        }
        s.turn = s.landlord;
        s.phase = "play";
        s.hands[s.turn] = sorted(s.hands[s.turn].concat(s.bottom));
      }
      return true;
    }
    if (
      s.phase !== "play" ||
      !Array.isArray(action) ||
      new Set(action).size !== action.length ||
      !action.every((c) => s.hands[s.turn].includes(c))
    )
      return false;
    if (s.mode === fast && !s.plays.length && !action.includes(0)) return false;
    const key = ranksKey(action),
      move = generate(observe(s)).find((m) => ranksKey(m.cards) === key);
    if (!move) return false;
    play(s, { ...move, cards: sorted(action) });
    return true;
  }
  const validRating = (n) => Number.isInteger(n) && n >= 0 && n <= 1500;
  const validMode = (m) => m === "normal" || m === "ranked";
  const clampRating = (n) => Math.max(0, Math.min(1500, n));
  function ratingChange(s) {
    const score = s.scores[0];
    if (s.mode === fast)
      return score > 0 ? 20 + Math.min(16, score) : score - 8;
    const extra = Math.min(
      12,
      2 * (s.bid - 1) + 3 * (s.bombs + Number(s.spring)),
    );
    return score > 0 ? 20 + extra : -16 - extra;
  }
  function recordResult(s, save, abandoned, date) {
    if (save.status !== "playing") return save;
    if (abandoned ? s.phase === "end" : s.phase !== "end") return save;
    const before = save.openingRating;
    const delta =
      save.matchMode === "normal" ? 0 : abandoned ? -15 : ratingChange(s);
    const rating = clampRating(before + delta);
    const row = [
      date,
      abandoned ? null : s.scores[0],
      save.matchMode,
      before,
      rating,
    ];
    return {
      ...save,
      status: abandoned ? "abandoned" : "finished",
      rating,
      history: [row, ...save.history].slice(0, 20),
    };
  }
  function validRecord(row) {
    if (!Array.isArray(row) || !Number.isSafeInteger(row[0]) || row[0] < 0)
      return false;
    const [, score, matchMode, before, after] = row;
    const hasScore = Number.isSafeInteger(score) && Math.abs(score) <= 196608;
    if (row.length === 2) return hasScore;
    if (
      row.length !== 5 ||
      !validMode(matchMode) ||
      !validRating(before) ||
      !validRating(after)
    )
      return false;
    if (score === null)
      return after === clampRating(before - (matchMode === "ranked" ? 15 : 0));
    if (!hasScore || !score) return false;
    if (matchMode === "normal") return before === after;
    return score > 0
      ? after >= before && after - before <= 36
      : after <= before && before - after <= 28;
  }
  function restore(mode, save) {
    if (
      save?.version !== 1 ||
      !Number.isInteger(save.seed) ||
      save.seed < 0 ||
      save.seed > 0xffffffff ||
      !Array.isArray(save.actions) ||
      save.actions.length > 170 ||
      !Array.isArray(save.history) ||
      save.history.length > 20 ||
      !save.history.every(validRecord)
    )
      return null;
    const s = create(mode, save.seed);
    for (const action of save.actions) if (!apply(s, action)) return null;
    const { matchMode, rating, openingRating, status } = save;
    if (
      [matchMode, rating, openingRating, status].every((v) => v === undefined)
    )
      return save.history.every((row) => row.length === 2) ? s : null;
    if (
      !validMode(matchMode) ||
      !validRating(rating) ||
      !validRating(openingRating)
    )
      return null;
    if (status === "playing")
      return s.phase !== "end" && rating === openingRating ? s : null;
    if (status !== "finished" && status !== "abandoned") return null;
    if ((status === "finished") !== (s.phase === "end")) return null;
    const row = save.history[0];
    if (!row || row.length !== 5) return null;
    const expected = recordResult(
      s,
      { ...save, status: "playing", history: [] },
      status === "abandoned",
      row[0],
    );
    return rating === expected.rating &&
      expected.history[0].every((v, i) => row[i] === v)
      ? s
      : null;
  }
  return {
    rank,
    ranksKey,
    next,
    deck,
    shuffle,
    random,
    create,
    observe,
    generate,
    legalBids,
    apply,
    play,
    restore,
    recordResult,
  };
})();
