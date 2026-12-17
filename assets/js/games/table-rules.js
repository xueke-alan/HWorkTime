"use strict";
// The dealer keeps the complete position locally. Explicit seat views are the
// only data that may be sent to another player, even at the end of a hand.
WorkTimeApp.games.tableRules = function (id) {
  const G = WorkTimeApp.games;
  const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const random = () => seed() / 4294967296;
  const counts = (s) => s.hands.map((h) => h.length);
  const best = (scores) =>
    scores.flatMap((n, i) => (n === Math.max(...scores) ? [i] : []));
  if (id === "uno") {
    const R = G.unoRules;
    return {
      max: 8,
      bots: true,
      create: ({ seats }) => R.create(seats, "normal", seed()),
      view(s, i) {
        return {
          turn: s.turn,
          hand: s.hands[i],
          counts: counts(s),
          top: s.discard.at(-1),
          color: s.color,
          direction: s.direction,
          deckCount: s.deck.length,
          actions: i === s.turn ? R.legal(s) : [],
          last: s.log.at(-1),
          scores: s.scores,
          winners:
            s.status === "playing" ? null : s.winner === null ? [] : [s.winner],
        };
      },
      play: (s, a) => R.apply(s, a),
      bot: (s) => G.unoAi.choose(R.observe(s), "normal", seed()),
    };
  }
  if (id === "doudizhu" || id === "paodekuai") {
    const R = G.pokerRules;
    return {
      max: 3,
      fixed: true,
      bots: true,
      create: () => R.create(id, seed()),
      view(s, i) {
        const o = R.observe(s);
        return {
          turn: s.turn,
          hand: s.hands[i],
          counts: o.counts,
          phase: o.phase,
          landlord: o.landlord,
          bid: o.bid,
          bids: s.bids,
          bottom: o.bottom,
          top: o.top,
          leader: o.leader,
          plays: o.plays.slice(-3),
          first: !s.plays.length,
          scores: s.scores,
          winners: s.scores
            ? s.scores.flatMap((score, seat) => (score > 0 ? [seat] : []))
            : null,
        };
      },
      play: (s, a) => (R.apply(s, a) ? s : null),
      bot(s) {
        const o = R.observe(s);
        return s.phase === "bid"
          ? G.pokerAi.bid(o)
          : G.pokerAi.ordered(o, R.generate(o))[0].cards;
      },
    };
  }
  if (id === "rummikub") {
    const R = G.rummikubRules;
    return {
      max: 4,
      bots: true,
      hostStart: true,
      create: ({ seats }) => R.create(seats, "normal", seed(), false),
      view(s, i) {
        const result = R.result(s);
        return {
          ...R.view(s, i),
          openedSeats: s.opened,
          turn: s.turn,
          winners: result?.winners ?? null,
          scores: result?.scores,
        };
      },
      play(s, a) {
        const next = R.apply(s, a);
        if (!next || !R.checking(next)) return next;
        // An empty stock and one full round of voluntary passes end
        // the online hand. Never block the shared-folder poll on a full search.
        return R.resolveBlocked(next, false);
      },
      bot: (s) => G.rummikubAi.fallback(R.view(s)),
    };
  }
  if (id === "memory") {
    const R = G.memoryRules;
    return {
      max: 4,
      create: ({ players }) => ({
        board: R.create("casual", "standard", null, random, true),
        turn: 0,
        scores: Array(players).fill(0),
      }),
      view({ board, turn, scores }) {
        const matched = board.deck.map((face) => board.matched.includes(face));
        return {
          turn,
          scores,
          matched,
          faces: board.deck.map((face, i) =>
            matched[i] || board.open.includes(i) ? face : null,
          ),
          reveal: !!board.reveal,
          winners: board.phase === "won" ? best(scores) : null,
        };
      },
      play(s, index) {
        const { board, scores } = s;
        if (board.reveal) R.advance(board, board.reveal);
        const before = board.matched.length;
        if (!R.flip(board, index)) return null;
        if (before !== board.matched.length) scores[s.turn]++;
        else if (board.reveal) s.turn = (s.turn + 1) % scores.length;
        return s;
      },
    };
  }
  if (id === "twenty-four") {
    const R = G.twentyFourRules;
    return {
      max: 4,
      create: ({ players }) => ({
        ready: 0,
        scores: Array(players).fill(0),
      }),
      view({ board, scores, last, ready }) {
        // No question is dealt while a player is still in the lobby.
        if (!board)
          return { turn: ready, scores, waiting: true, winners: null };
        const n = board.outcomes.length;
        return {
          turn: -1,
          scores,
          last,
          round: n,
          cards: board.deck.slice(n * 4, n * 4 + 4),
          winners: R.finished(board) ? best(scores) : null,
        };
      },
      play(s, answer, seat) {
        const { board, scores } = s;
        if (!board) {
          if (answer !== "ready" || seat !== s.ready) return null;
          if (++s.ready === scores.length) s.board = R.create(null, random);
          return s;
        }
        const n = board.outcomes.length;
        if (R.finished(board)) return null;
        let expression = null;
        if (answer === "impossible") {
          if (R.solvable(board.deck.slice(n * 4, n * 4 + 4))) return null;
          R.skip(board);
        } else {
          if (!Array.isArray(answer) || answer.length !== 3) return null;
          const slots = R.board({ ...board, moves: answer });
          if (!slots) return null;
          const result = slots.find(Boolean);
          if (result.value[0] !== 24 || result.value[1] !== 1) return null;
          expression = result.expression;
          board.outcomes.push(true);
        }
        scores[seat]++;
        s.last = { seat, expression };
        return s;
      },
    };
  }
  throw Error("Unknown table");
};
