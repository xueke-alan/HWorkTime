"use strict";
WorkTimeApp.games.twentyFourRules = (() => {
  const ops = ["+", "−", "×", "÷"];
  const rank = (card) => (card % 13) + 1;
  const limit = (level) => Math.max(180, 360 - 15 * (level - 1)) * 1000;
  const whole = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
  function fraction(n, d) {
    if (!d) return null;
    let a = Math.abs(n),
      b = Math.abs(d);
    while (b) [a, b] = [b, a % b];
    const divisor = a * Math.sign(d);
    return [n / divisor || 0, d / divisor];
  }
  function calculate([a, b], op, [c, d]) {
    switch (op) {
      case "+":
        return fraction(a * d + c * b, b * d);
      case "−":
        return fraction(a * d - c * b, b * d);
      case "×":
        return fraction(a * c, b * d);
      case "÷":
        return fraction(a * d, b * c);
      default:
        return null;
    }
  }
  const target = (value) => value[0] === 24 && value[1] === 1;
  function search(values) {
    if (values.length === 1) return target(values[0]);
    for (let a = 0; a < values.length; a++)
      for (let b = 0; b < values.length; b++) {
        if (a === b) continue;
        const rest = values.filter((_, i) => i !== a && i !== b);
        for (const op of ops) {
          if (a > b && (op === "+" || op === "×")) continue;
          const result = calculate(values[a], op, values[b]);
          if (result && search([...rest, result])) return true;
        }
      }
    return false;
  }
  const solvability = new Map();
  function solvable(cards) {
    const values = cards.map(rank).sort((a, b) => a - b);
    const key = values.join(",");
    if (!solvability.has(key))
      solvability.set(key, search(values.map((n) => [n, 1])));
    return solvability.get(key);
  }
  function hand(deck, index) {
    return deck.slice(index * 4, index * 4 + 4);
  }
  function fair(deck) {
    let misses = 0;
    for (let i = 0; i < 13; i++)
      if (!solvable(hand(deck, i)) && ++misses > 2) return false;
    return true;
  }
  function deal(random) {
    const ordered = Array.from({ length: 52 }, (_, i) => i);
    for (let attempt = 0; attempt < 32; attempt++) {
      const deck = ordered.slice();
      for (let i = 51; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      if (fair(deck)) return deck;
    }
    // Four consecutive A–K suits split into 13 hands have 12 solvable hands.
    return ordered;
  }
  const solved = (s) => s.outcomes.filter(Boolean).length;
  const finished = (s) => s.outcomes.length === 13 || s.remaining === 0;
  const points = (s) => (solved(s) === 13 ? 15 : solved(s));
  const lives = (s) =>
    !finished(s)
      ? s.openingLives
      : Math.min(
          2,
          s.openingLives + (solved(s) === 13 ? 1 : solved(s) < 11 ? -1 : 0),
        );
  const total = (s) => s.bank + (finished(s) ? points(s) : 0);
  function create(previous = null, random = Math.random) {
    if (previous && (!finished(previous) || !lives(previous))) return null;
    const level = previous ? previous.level + 1 : 1;
    return {
      level,
      deck: deal(random),
      bank: previous ? total(previous) : 0,
      openingLives: previous ? lives(previous) : 2,
      remaining: limit(level),
      outcomes: [],
      moves: [],
    };
  }
  function applyMove(slots, move) {
    if (!Array.isArray(move) || move.length !== 3) return false;
    const [a, op, b] = move;
    if (!whole(a, 0, 3) || !whole(b, 0, 3) || a === b || !slots[a] || !slots[b])
      return false;
    const value = calculate(slots[a].value, op, slots[b].value);
    if (!value) return false;
    slots[a] = {
      value,
      card: null,
      sources: [...slots[a].sources, ...slots[b].sources],
      expression:
        "(" + slots[a].expression + " " + op + " " + slots[b].expression + ")",
    };
    slots[b] = null;
    return true;
  }
  function board(s) {
    const slots = hand(s.deck, s.outcomes.length).map((card) => ({
      card,
      sources: [card],
      value: [rank(card), 1],
      expression: String(rank(card)),
    }));
    return s.moves.every((move) => applyMove(slots, move)) ? slots : null;
  }
  function finishHand(s, correct) {
    s.outcomes.push(correct);
    s.moves = [];
  }
  function move(s, a, op, b) {
    if (finished(s)) return false;
    const slots = board(s);
    const action = [a, op, b];
    if (!applyMove(slots, action)) return false;
    s.moves.push(action);
    if (s.moves.length === 3 && target(slots[a].value)) finishHand(s, true);
    return true;
  }
  function skip(s) {
    if (!finished(s)) finishHand(s, false);
  }
  function undo(s) {
    if (!finished(s)) s.moves.pop();
  }
  function elapse(s, ms) {
    if (!finished(s)) {
      s.remaining = Math.max(0, s.remaining - ms);
      if (!s.remaining) s.moves = [];
    }
  }
  function restore(save) {
    const s = save?.state;
    if (
      save?.version !== 1 ||
      !s ||
      !whole(s.level, 1, Number.MAX_SAFE_INTEGER) ||
      !whole(
        s.bank,
        0,
        Math.min(Number.MAX_SAFE_INTEGER, (s.level - 1) * 15),
      ) ||
      !whole(s.openingLives, 1, 2) ||
      (s.level === 1 && s.openingLives !== 2) ||
      !whole(s.remaining, 0, limit(s.level)) ||
      !Array.isArray(s.deck) ||
      s.deck.length !== 52 ||
      new Set(s.deck).size !== 52 ||
      !s.deck.every((n) => whole(n, 0, 51)) ||
      !fair(s.deck) ||
      !Array.isArray(s.outcomes) ||
      s.outcomes.length > 13 ||
      !s.outcomes.every(
        (v, i) => typeof v === "boolean" && (!v || solvable(hand(s.deck, i))),
      ) ||
      !Array.isArray(s.moves) ||
      s.moves.length > 3 ||
      (finished(s) && s.moves.length) ||
      (save.dealStage !== undefined &&
        (!whole(save.dealStage, 0, 5) ||
          (s.moves.length && save.dealStage !== 5))) ||
      !whole(save.best, total(s), Number.MAX_SAFE_INTEGER) ||
      !whole(save.highestLevel, s.level, Number.MAX_SAFE_INTEGER)
    )
      return null;
    const slots = board(s);
    if (
      !slots ||
      (s.moves.length === 3 && slots.some((slot) => slot && target(slot.value)))
    )
      return null;
    return {
      version: 1,
      state: {
        level: s.level,
        deck: s.deck.slice(),
        bank: s.bank,
        openingLives: s.openingLives,
        remaining: s.remaining,
        outcomes: s.outcomes.slice(),
        moves: s.moves.map((m) => m.slice()),
      },
      best: save.best,
      dealStage: save.dealStage ?? 5,
      highestLevel: save.highestLevel,
    };
  }
  return {
    ops,
    rank,
    limit,
    solvable,
    solved,
    finished,
    points,
    lives,
    total,
    create,
    board,
    move,
    skip,
    undo,
    elapse,
    restore,
  };
})();
