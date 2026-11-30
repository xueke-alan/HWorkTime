"use strict";

WorkTimeApp.games.rummikubRules = (() => {
  const colors = ["red", "blue", "black", "orange"];
  const ranks = 13;
  const handSize = 14;
  const openingPoints = 30;
  const turnLimit = 60_000;
  const faceCount = colors.length * ranks;
  const jokerIds = [faceCount * 2, faceCount * 2 + 1];
  const scoreScale = 12;
  const faceOf = (color, rank) => color * ranks + rank - 1;
  const rankOf = (face) => (face % ranks) + 1;
  const colorOf = (face) => Math.floor(face / ranks);
  const tileId = (color, rank, copy = 0) => 2 * faceOf(color, rank) + copy;
  const isFace = (face) =>
    Number.isInteger(face) && face >= 0 && face < faceCount;
  const tiles = Object.freeze(
    Array.from({ length: 106 }, (_, id) => {
      const face = Math.floor(id / 2);
      return Object.freeze(
        id < jokerIds[0]
          ? { id, face, rank: rankOf(face), color: colorOf(face), joker: false }
          : { id, face: faceCount, rank: 30, color: -1, joker: true },
      );
    }),
  );
  const order = (a, b) => a - b;
  const points = (hand) => hand.reduce((sum, id) => sum + tiles[id].rank, 0);
  const isTile = (id) => Number.isInteger(id) && id >= 0 && id < tiles.length;
  const isPile = (pile) =>
    Array.isArray(pile) && Array.from(pile).every(isTile);
  const isDifficulty = (value) => value === "normal" || value === "hard";
  const inRange = (value, min, max) =>
    Number.isSafeInteger(value) && value >= min && value <= max;
  const groupKey = (group) => [...group].sort(order).join(",");

  function random(seed) {
    let value = seed >>> 0 || 1;
    return () => {
      value ^= value << 13;
      value ^= value >>> 17;
      value ^= value << 5;
      return (value >>> 0) / 4294967296;
    };
  }

  function shuffle(ids, next) {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  }

  function deal(count, seed) {
    const next = random(seed);
    const cards = tiles.map(({ id }) => id);
    const drawn = shuffle(
      cards.filter((id) => !tiles[id].joker),
      next,
    );
    let contenders = Array.from({ length: count }, (_, seat) => seat);
    while (contenders.length > 1) {
      const values = contenders.map(() => tiles[drawn.pop()].rank);
      const highest = Math.max(...values);
      contenders = contenders.filter((_, index) => values[index] === highest);
    }
    const deck = shuffle(cards, next);
    return {
      hands: Array.from({ length: count }, () =>
        deck.splice(-handSize).sort(order),
      ),
      deck,
      board: [],
      faces: {},
      opened: Array(count).fill(false),
      turn: contenders[0],
      passes: 0,
      moves: 0,
      stalled: false,
    };
  }

  function create(
    count = 4,
    difficulty = "normal",
    seed = 1,
    timed = true,
    rounds = 1,
  ) {
    if (
      !inRange(count, 2, 4) ||
      !isDifficulty(difficulty) ||
      typeof timed !== "boolean" ||
      !inRange(rounds, 1, 5)
    )
      throw Error("Invalid Rummikub setup");
    return { ...deal(count, seed), difficulty, timed, rounds, results: [] };
  }

  function meldOptions(group) {
    if (
      !isPile(group) ||
      !inRange(group.length, 3, ranks) ||
      new Set(group).size !== group.length
    )
      return [];
    const naturals = group
      .map((id, position) => ({ ...tiles[id], position }))
      .filter(({ joker }) => !joker);
    const first = naturals[0];
    const options = [];
    const start = first.rank - first.position;
    if (
      start >= 1 &&
      start + group.length - 1 <= ranks &&
      naturals.every(
        ({ color, rank, position }) =>
          color === first.color && rank === start + position,
      )
    ) {
      const faces = Object.fromEntries(
        group.flatMap((id, position) =>
          tiles[id].joker ? [[id, faceOf(first.color, start + position)]] : [],
        ),
      );
      options.push({ kind: "run", faces });
    }

    const used = new Set(naturals.map(({ color }) => color));
    if (
      group.length <= colors.length &&
      used.size === naturals.length &&
      naturals.every(({ rank }) => rank === first.rank)
    ) {
      const jokers = group.filter((id) => tiles[id].joker);
      const missing = colors.flatMap((_, color) =>
        used.has(color) ? [] : [color],
      );
      function assign(index, available, faces) {
        if (index === jokers.length) {
          options.push({ kind: "set", faces });
          return;
        }
        for (const color of available)
          assign(
            index + 1,
            available.filter((other) => other !== color),
            { ...faces, [jokers[index]]: faceOf(color, first.rank) },
          );
      }
      assign(0, missing, {});
    }
    return options;
  }

  const groupKind = (group) => meldOptions(group)[0]?.kind ?? null;
  const matchingOption = (group, faces) =>
    meldOptions(group).find((option) =>
      Object.entries(option.faces).every(([id, face]) => faces[id] === face),
    );

  function keepsJokers(board, oldFaces, after, faces) {
    for (const id of jokerIds) {
      if (!after.includes(id) || !Object.hasOwn(oldFaces, id)) continue;
      const before = board.find((group) => group.includes(id));
      if (faces[id] === oldFaces[id]) continue;
      const remaining = before.filter((tile) => !tiles[tile].joker);
      if (!remaining.every((tile) => after.includes(tile))) continue;
      // Reinterpreting a joker alongside its old companions requires a real
      // replacement. In a three-tile group either missing color can replace it.
      const oldGroup = matchingOption(before, oldFaces);
      const replacements =
        oldGroup.kind === "set" && before.length === 3
          ? meldOptions(before).map((option) => option.faces[id])
          : [oldFaces[id]];
      if (
        !after.some(
          (tile) =>
            !tiles[tile].joker &&
            !before.includes(tile) &&
            replacements.includes(tiles[tile].face),
        )
      )
        return false;
    }
    return true;
  }

  const tableOptions = (view, group) =>
    meldOptions(group).filter(({ faces }) =>
      keepsJokers(view.board, view.faces, group, faces),
    );

  function preparePlay({ board, faces: oldFaces, hand, opened }, proposed) {
    if (!Array.isArray(proposed) || proposed.length > tiles.length / 3)
      return null;
    const existing = new Set(board.flat());
    const own = new Set(hand);
    const original = new Map(board.map((group) => [groupKey(group), group]));
    const added = [];
    const choices = [];
    for (const group of proposed) {
      let options = tableOptions({ board, faces: oldFaces }, group);
      if (!options.length) return null;
      if (!opened && group.some((id) => existing.has(id))) {
        const unchanged = original.get(groupKey(group));
        if (!unchanged || group.some((id, index) => id !== unchanged[index]))
          return null;
        const option = matchingOption(group, oldFaces);
        if (!option) return null;
        options = [option];
      }
      for (const id of group) {
        if (existing.delete(id)) continue;
        if (!own.delete(id)) return null;
        added.push(id);
      }
      if (group.some((id) => tiles[id].joker)) choices.push(options);
    }
    return !existing.size && added.length ? { added, choices } : null;
  }

  function playOptions(view, proposed) {
    const prepared = preparePlay(view, proposed);
    if (!prepared) return [];
    const { added, choices } = prepared;
    let assignments = [{}];
    for (const options of choices)
      assignments = assignments.flatMap((faces) =>
        options.map((option) => ({ ...faces, ...option.faces })),
      );
    return assignments.flatMap((faces) => {
      const total = added.reduce(
        (sum, id) =>
          sum + (tiles[id].joker ? rankOf(faces[id]) : tiles[id].rank),
        0,
      );
      if (!view.opened && total < openingPoints) return [];
      return [{ faces, added, total }];
    });
  }

  function openingProgress(board, hand) {
    const own = new Set(hand);
    return board.reduce((total, group) => {
      if (!group.every((id) => own.has(id))) return total;
      const values = meldOptions(group).map(({ faces }) =>
        group.reduce(
          (sum, id) =>
            sum + (tiles[id].joker ? rankOf(faces[id]) : tiles[id].rank),
          0,
        ),
      );
      return total + Math.max(0, ...values);
    }, 0);
  }

  const finished = (state) =>
    state.stalled || state.hands.some((hand) => !hand.length);
  const checking = (state) =>
    !finished(state) && state.passes === state.hands.length;
  const drawAction = (view) => ({ type: view.deckCount ? "draw" : "pass" });
  const view = (state, seat = state.turn) => ({
    hand: state.hands[seat],
    counts: state.hands.map((hand) => hand.length),
    board: state.board,
    faces: state.faces,
    opened: state.opened[seat],
    deckCount: state.deck.length,
  });

  function apply(state, action) {
    if (!action || finished(state) || checking(state)) return null;
    const hand = state.hands[state.turn];
    let { deck, board, faces, opened } = state;
    let nextHand = hand;
    let passes = 0;
    if (action.type === "play") {
      if (!action.faces || typeof action.faces !== "object") return null;
      const play = playOptions(view(state), action.board).find(
        ({ faces }) =>
          Object.keys(action.faces).length === Object.keys(faces).length &&
          Object.entries(faces).every(
            ([id, face]) => action.faces[id] === face,
          ),
      );
      if (!play) return null;
      const played = new Set(play.added);
      nextHand = hand.filter((id) => !played.has(id));
      board = action.board.map((group) => [...group]);
      faces = play.faces;
      opened = [...opened];
      opened[state.turn] = true;
    } else if (
      (action.type === "draw" && deck.length) ||
      (action.type === "pass" && !deck.length) ||
      (action.type === "timeout" &&
        state.timed &&
        typeof action.incomplete === "boolean")
    ) {
      const amount = Math.min(
        deck.length,
        action.type === "timeout" && action.incomplete ? 3 : 1,
      );
      if (amount) {
        nextHand = [...hand, ...deck.slice(-amount)].sort(order);
        deck = deck.slice(0, -amount);
      } else {
        passes = state.passes + 1;
      }
    } else {
      return null;
    }
    const hands = [...state.hands];
    hands[state.turn] = nextHand;
    return {
      ...state,
      hands,
      deck,
      board,
      faces,
      opened,
      passes,
      turn: (state.turn + 1) % hands.length,
      moves: state.moves + 1,
    };
  }

  function resolveBlocked(state, hasPlay) {
    if (!checking(state) || typeof hasPlay !== "boolean") return null;
    return hasPlay ? { ...state, passes: 0 } : { ...state, stalled: true };
  }

  function score(handPoints) {
    const lowest = Math.min(...handPoints);
    const winners = handPoints.flatMap((value, seat) =>
      value === lowest ? [seat] : [],
    );
    const deductions = handPoints.map((value) => (lowest - value) * scoreScale);
    const share =
      -deductions.reduce((total, value) => total + value, 0) / winners.length;
    const units = deductions.map((value) => value || share || 0);
    return {
      winners,
      handPoints,
      units,
      scores: units.map((value) => value / scoreScale),
    };
  }

  const result = (state) =>
    finished(state) ? score(state.hands.map(points)) : null;
  const totalGames = (state) => state.hands.length * state.rounds;
  const matchFinished = (state) =>
    finished(state) && state.results.length + 1 === totalGames(state);

  function nextGame(state, seed) {
    const ended = result(state);
    if (!ended || matchFinished(state)) return null;
    return {
      ...state,
      ...deal(state.hands.length, seed),
      results: [...state.results, ended.handPoints],
    };
  }

  function standings(state) {
    const wins = state.hands.map(() => 0);
    const totals = [...wins];
    const games = [...state.results];
    if (finished(state)) games.push(state.hands.map(points));
    for (const handPoints of games) {
      const { winners, units } = score(handPoints);
      winners.forEach((seat) => wins[seat]++);
      units.forEach((value, seat) => {
        totals[seat] += value;
      });
    }
    const most = Math.max(...wins);
    const best = Math.max(...totals.filter((_, seat) => wins[seat] === most));
    return {
      wins,
      scores: totals.map((value) => value / scoreScale),
      winners: wins.flatMap((value, seat) =>
        value === most && totals[seat] === best ? [seat] : [],
      ),
    };
  }

  function restore(input) {
    if (
      !input ||
      !Array.isArray(input.hands) ||
      !inRange(input.hands.length, 2, 4) ||
      !Array.from(input.hands).every(isPile) ||
      !isPile(input.deck) ||
      !Array.isArray(input.board) ||
      !input.faces ||
      typeof input.faces !== "object" ||
      Array.isArray(input.faces) ||
      !Array.from(input.board).every((group) =>
        matchingOption(group, input.faces),
      ) ||
      !isDifficulty(input.difficulty)
    )
      return null;
    const {
      hands,
      deck,
      board,
      faces,
      opened,
      turn,
      passes,
      moves,
      stalled,
      difficulty,
      timed,
      rounds,
      results,
    } = input;
    const count = hands.length;
    const ids = [...hands.flat(), ...deck, ...board.flat()];
    const tableJokers = board.flat().filter((id) => tiles[id].joker);
    const empty = hands.filter((hand) => !hand.length).length;
    if (
      ids.length !== tiles.length ||
      new Set(ids).size !== tiles.length ||
      Object.keys(faces).length !== tableJokers.length ||
      !tableJokers.every((id) => isFace(faces[id])) ||
      !Array.isArray(opened) ||
      opened.length !== count ||
      !Array.from(opened).every((value) => typeof value === "boolean") ||
      opened.some(Boolean) !== Boolean(board.length) ||
      hands.some((hand, seat) => !hand.length && !opened[seat]) ||
      !inRange(turn, 0, count - 1) ||
      !inRange(passes, 0, count) ||
      !inRange(moves, passes, Number.MAX_SAFE_INTEGER) ||
      empty > 1 ||
      (passes && (deck.length || empty)) ||
      typeof stalled !== "boolean" ||
      (stalled && passes !== count) ||
      typeof timed !== "boolean" ||
      !inRange(rounds, 1, 5) ||
      !Array.isArray(results) ||
      results.length >= count * rounds ||
      !Array.from(results).every(
        (game) =>
          Array.isArray(game) &&
          game.length === count &&
          Array.from(game).every((value) => inRange(value, 0, points(ids))) &&
          game.filter((value) => value === 0).length <= 1 &&
          game.reduce((total, value) => total + value, 0) <= points(ids),
      )
    )
      return null;
    return {
      hands: hands.map((hand) => [...hand].sort(order)),
      deck: [...deck],
      board: board.map((group) => [...group]),
      faces: { ...faces },
      opened: [...opened],
      turn,
      passes,
      moves,
      stalled,
      difficulty,
      timed,
      rounds,
      results: results.map((game) => [...game]),
    };
  }

  return Object.freeze({
    colors,
    ranks,
    handSize,
    openingPoints,
    turnLimit,
    faceCount,
    jokerIds,
    tiles,
    faceOf,
    rankOf,
    colorOf,
    tileId,
    order,
    points,
    groupKind,
    meldOptions,
    tableOptions,
    playOptions,
    openingProgress,
    view,
    drawAction,
    create,
    apply,
    finished,
    checking,
    resolveBlocked,
    result,
    totalGames,
    matchFinished,
    nextGame,
    standings,
    restore,
  });
})();
