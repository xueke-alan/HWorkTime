"use strict";
WorkTimeApp.games.spiderRules = (() => {
  const levels = [1, 2, 4];
  const rank = (card) => (card % 13) + 1;
  const suit = (card, level) => Math.floor(card / 13) % level;
  function layout(level, deck) {
    const columns = Array.from({ length: 10 }, () => []);
    for (let i = 0; i < 54; i++) columns[i % 10].push(deck[i]);
    return {
      level,
      deck,
      columns,
      hidden: columns.map((c) => c.length - 1),
      stock: deck.slice(54),
      runs: [],
      path: [],
      elapsed: 0,
    };
  }
  function create(level = 1) {
    const deck = Array.from({ length: 104 }, (_, i) => i);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return layout(level, deck);
  }
  function movable(s, from, index) {
    const column = s.columns[from];
    if (
      !column ||
      !Number.isInteger(index) ||
      index < s.hidden[from] ||
      index >= column.length
    )
      return false;
    for (let i = index + 1; i < column.length; i++) {
      if (
        rank(column[i - 1]) !== rank(column[i]) + 1 ||
        suit(column[i - 1], s.level) !== suit(column[i], s.level)
      )
        return false;
    }
    return true;
  }
  function canMove(s, from, index, to) {
    const target = s.columns[to];
    return (
      !!target &&
      from !== to &&
      movable(s, from, index) &&
      (!target.length ||
        rank(target.at(-1)) === rank(s.columns[from][index]) + 1)
    );
  }
  function collect(s, i, collected) {
    const col = s.columns[i];
    s.hidden[i] = Math.min(s.hidden[i], Math.max(0, col.length - 1));
    while (col.length >= 13 && movable(s, i, col.length - 13)) {
      s.runs.push(suit(col.at(-1), s.level));
      const cards = col.splice(-13);
      collected?.push({
        column: i,
        hidden: s.hidden[i],
        cards,
      });
      s.hidden[i] = Math.min(s.hidden[i], Math.max(0, col.length - 1));
    }
  }
  const canDeal = (s) =>
    s.stock.length >= 10 && s.columns.every((c) => c.length);
  // An empty action deals a row. Other actions identify the source card and destination.
  function play(s, action, collected) {
    if (!Array.isArray(action)) return false;
    if (action.length === 0) {
      if (!canDeal(s)) return false;
      s.stock.splice(0, 10).forEach((card, i) => {
        s.columns[i].push(card);
        collect(s, i, collected);
      });
    } else {
      if (action.length !== 3 || !action.every(Number.isInteger)) return false;
      const [from, index, to] = action;
      if (!canMove(s, from, index, to)) return false;
      s.columns[to].push(...s.columns[from].splice(index));
      collect(s, from, collected);
      collect(s, to, collected);
    }
    s.path.push([...action]);
    return true;
  }
  function encode({ level, deck, path, elapsed }) {
    return { version: 1, level, deck, path, elapsed };
  }
  function restore(saved) {
    if (
      saved?.version !== 1 ||
      !levels.includes(saved.level) ||
      !Number.isSafeInteger(saved.elapsed) ||
      saved.elapsed < 0 ||
      !Array.isArray(saved.deck) ||
      saved.deck.length !== 104 ||
      !saved.deck.every((id) => Number.isInteger(id) && id >= 0 && id < 104) ||
      new Set(saved.deck).size !== 104 ||
      !Array.isArray(saved.path)
    )
      return null;
    const state = layout(saved.level, [...saved.deck]);
    if (!saved.path.every((action) => play(state, action))) return null;
    state.elapsed = saved.elapsed;
    return state;
  }
  function undo(s) {
    if (!s.path.length) return false;
    const previous = layout(s.level, s.deck);
    for (const action of s.path.slice(0, -1)) play(previous, action);
    Object.assign(s, previous, { elapsed: s.elapsed });
    return true;
  }
  return {
    levels,
    rank,
    suit,
    create,
    movable,
    canMove,
    canDeal,
    play,
    undo,
    encode,
    restore,
  };
})();
