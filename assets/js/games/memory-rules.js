"use strict";
WorkTimeApp.games.memoryRules = (() => {
  const levels = {
    easy: { pairs: 6, columns: 4, limit: 60000 },
    standard: { pairs: 8, columns: 4, limit: 90000 },
    hard: { pairs: 12, columns: 6, limit: 120000 },
    expert: { pairs: 15, columns: 6, limit: 150000 },
    master: { pairs: 18, columns: 6, limit: 180000 },
  };
  const setCounts = { casual: 1, challenge: 1, relay: 3, rainbow: 7 };
  const modes = Object.keys(setCounts);
  const isRelay = (mode) => setCounts[mode] > 1;
  const colors = [..."赤橙黄绿蓝靛紫"];
  const rainbowFaces = colors.flatMap((word, meaning) =>
    colors.flatMap((_, ink) => (ink === meaning ? [] : [{ word, ink }])),
  );
  const themes = ["nature", "fruit", "geometry"];
  // IDs 0–17 belong to the original themed decks and remain valid in saves.
  const fusionStart = 18;
  const fusionFaces = Array.from({ length: 36 }, (_, i) => ({
    body: Math.floor(i / 6),
    expression: i % 6,
  }));
  const fusionFace = (id) => fusionFaces[id - fusionStart];
  const revealTime = 800;
  const clearTime = 460,
    dealTime = 180;
  const goal = (mode, level) => levels[level].pairs * setCounts[mode];
  const pictureCount = (mode, level) =>
    mode === "rainbow"
      ? rainbowFaces.length
      : Math.max(12, levels[level].pairs);
  const face = (s, i) => (isRelay(s.mode) ? s.deal[s.deck[i]] : s.deck[i]);
  const reserve = (s) =>
    Math.max(0, s.deal.length - s.deck.length - 2 * s.matched.length);
  function shuffle(cards, random) {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }
  function create(
    mode = "casual",
    level = "standard",
    previousTheme,
    random = Math.random,
    kitchen = false,
  ) {
    const choices = themes.filter((theme) => theme !== previousTheme);
    const theme =
      mode === "rainbow"
        ? "rainbow"
        : choices[Math.floor(random() * choices.length)];
    const pool =
      kitchen && mode !== "rainbow"
        ? Array.from({ length: levels[level].pairs }, (_, i) => i)
        : isRelay(mode)
          ? Array.from({ length: pictureCount(mode, level) }, (_, i) => i)
          : fusionFaces.map((_, i) => fusionStart + i);
    const symbols = shuffle(pool, random).slice(0, levels[level].pairs);
    const state = {
      mode,
      level,
      theme,
      deck: shuffle(
        Array.from({ length: 2 * setCounts[mode] }, () => symbols).flat(),
        random,
      ),
      matched: [],
      open: [],
      attempts: 0,
      elapsed: 0,
      reveal: 0,
      phase: "ready",
    };
    if (isRelay(mode)) {
      // The immutable deal maps unique card IDs to pictures. A card's ID also identifies its set.
      state.deal = state.deck;
      state.deck = Array.from({ length: 2 * symbols.length }, (_, i) => i);
      state.incoming = [];
    }
    return state;
  }
  function flip(state, index) {
    if (
      !["ready", "playing"].includes(state.phase) ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= state.deck.length ||
      state.deck[index] === null ||
      state.reveal ||
      state.open.includes(index) ||
      (!isRelay(state.mode) && state.matched.includes(state.deck[index]))
    )
      return false;
    state.phase = "playing";
    state.open.push(index);
    if (state.open.length === 2) {
      state.attempts++;
      if (face(state, state.open[0]) === face(state, index)) {
        if (isRelay(state.mode)) {
          state.reveal = clearTime;
          return true;
        }
        state.open = [];
        state.matched.push(state.deck[index]);
        if (state.matched.length === levels[state.level].pairs)
          state.phase = "won";
      } else state.reveal = revealTime;
    }
    return true;
  }
  function advance(state, milliseconds) {
    if (state.phase !== "playing") return;
    if (isRelay(state.mode) && state.reveal) {
      const spent = Math.min(state.reveal, milliseconds);
      state.elapsed += spent;
      state.reveal -= spent;
      if (state.reveal > 0) return;
      if (state.incoming.length) state.incoming = [];
      else {
        const [a, b] = state.open;
        if (face(state, a) === face(state, b)) {
          const remaining = reserve(state);
          state.matched.push(face(state, a));
          if (remaining) {
            const next = state.deal.length - remaining;
            state.deck[a] = next;
            state.deck[b] = next + 1;
            state.incoming = [a, b];
            state.reveal = dealTime;
          } else {
            state.deck[a] = state.deck[b] = null;
            if (state.matched.length === goal(state.mode, state.level))
              state.phase = "won";
          }
        }
        state.open = [];
      }
      if (milliseconds > spent) advance(state, milliseconds - spent);
      return;
    }
    state.elapsed += milliseconds;
    if (
      state.mode === "challenge" &&
      state.elapsed >= levels[state.level].limit
    ) {
      state.elapsed = levels[state.level].limit;
      state.phase = "lost";
      state.open = [];
      state.reveal = 0;
    } else if (state.reveal) {
      state.reveal = Math.max(0, state.reveal - milliseconds);
      if (!state.reveal) state.open = [];
    }
  }
  const integer = (value) => Number.isSafeInteger(value) && value >= 0;
  const distinct = (array) => new Set(array).size === array.length;
  function restoreRelay(s) {
    const n = levels[s.level].pairs,
      sets = setCounts[s.mode],
      size = 2 * n;
    if (
      !Array.isArray(s.deal) ||
      s.deal.length !== sets * size ||
      !s.deal.every(
        (id) => integer(id) && id < pictureCount(s.mode, s.level),
      ) ||
      !Array.isArray(s.deck) ||
      s.deck.length !== size ||
      !Array.isArray(s.matched) ||
      s.matched.length > n * sets ||
      !Array.isArray(s.incoming) ||
      !Array.isArray(s.open) ||
      !integer(s.reveal) ||
      !integer(s.elapsed) ||
      !integer(s.attempts)
    )
      return null;
    const symbols = new Set(s.deal);
    if (symbols.size !== n || !s.matched.every((id) => symbols.has(id)))
      return null;
    const dealt = s.deal.length - reserve(s);
    const live = s.deck.filter((id) => id !== null);
    if (
      !distinct(live) ||
      !live.every((id) => integer(id) && id < dealt) ||
      s.deck.some((id, i) => id !== null && id < size && i !== id) ||
      live.length !== dealt - 2 * s.matched.length
    )
      return null;
    const issued = s.deal.slice(0, dealt);
    const onBoard = live.map((id) => s.deal[id]);
    for (const symbol of symbols) {
      const count = (items) => items.filter((v) => v === symbol).length;
      if (
        count(s.deal) !== 2 * sets ||
        count(issued) !== count(onBoard) + 2 * count(s.matched)
      )
        return null;
    }
    const validSlots = (slots) =>
      distinct(slots) &&
      slots.every((i) => integer(i) && i < size && s.deck[i] !== null);
    if (!validSlots(s.open) || !validSlots(s.incoming) || s.open.length > 2)
      return null;
    if (s.incoming.length) {
      if (
        s.incoming.length !== 2 ||
        s.open.length ||
        !s.matched.length ||
        s.matched.length > n * (sets - 1) ||
        !s.reveal ||
        s.reveal > dealTime ||
        !s.incoming.every((i, j) => s.deck[i] === dealt - 2 + j)
      )
        return null;
    } else if (s.open.length === 2) {
      const max =
        face(s, s.open[0]) === face(s, s.open[1]) ? clearTime : revealTime;
      if (!s.reveal || s.reveal > max) return null;
    } else if (s.reveal) return null;
    if (
      s.attempts < s.matched.length + Number(s.open.length === 2) ||
      s.phase === "lost" ||
      (s.phase === "won") !== (live.length === 0) ||
      (s.phase === "ready" && (s.elapsed || s.attempts || s.open.length)) ||
      (s.phase === "playing" && !s.open.length && !s.attempts)
    )
      return null;
    return {
      mode: s.mode,
      level: s.level,
      theme: s.theme,
      deck: [...s.deck],
      matched: [...s.matched],
      open: [...s.open],
      attempts: s.attempts,
      elapsed: s.elapsed,
      reveal: s.reveal,
      phase: s.phase,
      deal: [...s.deal],
      incoming: [...s.incoming],
    };
  }
  function restoreState(s) {
    if (
      !s ||
      !modes.includes(s.mode) ||
      typeof s.level !== "string" ||
      !Object.hasOwn(levels, s.level) ||
      !(s.mode === "rainbow"
        ? s.theme === "rainbow"
        : themes.includes(s.theme)) ||
      !["ready", "playing", "won", "lost"].includes(s.phase)
    )
      return null;
    const { pairs, limit } = levels[s.level];
    if (isRelay(s.mode)) return restoreRelay(s);
    if (
      !Array.isArray(s.deck) ||
      s.deck.length !== 2 * pairs ||
      !s.deck.every(
        (id) => integer(id) && s.deck.filter((v) => v === id).length === 2,
      ) ||
      !(
        s.deck.every((id) => id < pictureCount(s.mode, s.level)) ||
        s.deck.every((id) => fusionFace(id))
      ) ||
      !Array.isArray(s.matched) ||
      !distinct(s.matched) ||
      !s.matched.every((id) => s.deck.includes(id)) ||
      !Array.isArray(s.open) ||
      s.open.length > 2 ||
      !distinct(s.open) ||
      !s.open.every(
        (i) =>
          integer(i) && i < s.deck.length && !s.matched.includes(s.deck[i]),
      ) ||
      !integer(s.elapsed) ||
      !integer(s.attempts) ||
      !integer(s.reveal) ||
      s.reveal > revealTime ||
      s.attempts < s.matched.length + Number(s.open.length === 2) ||
      Boolean(s.reveal) !== (s.open.length === 2) ||
      (s.reveal && s.deck[s.open[0]] === s.deck[s.open[1]])
    )
      return null;
    if (
      (s.phase === "won") !== (s.matched.length === pairs) ||
      (s.phase === "ready" && (s.open.length || s.elapsed || s.attempts)) ||
      (s.phase === "playing" && !s.open.length && !s.attempts) ||
      (s.phase === "lost" &&
        (s.mode !== "challenge" || s.elapsed !== limit || s.open.length)) ||
      (s.mode === "challenge" && s.phase !== "lost" && s.elapsed >= limit)
    )
      return null;
    const {
      mode,
      level,
      theme,
      deck,
      matched,
      open,
      attempts,
      elapsed,
      reveal,
      phase,
    } = s;
    return {
      mode,
      level,
      theme,
      deck: [...deck],
      matched: [...matched],
      open: [...open],
      attempts,
      elapsed,
      reveal,
      phase,
    };
  }
  function restore(input) {
    const state = restoreState(input?.state);
    if (
      !state ||
      input.version !== 1 ||
      !input.best ||
      typeof input.best !== "object" ||
      Array.isArray(input.best)
    )
      return null;
    const artwork = input.state.artwork;
    if (artwork !== undefined) {
      const count = levels[state.level].pairs;
      if (
        state.mode === "rainbow" ||
        !Array.isArray(artwork) ||
        artwork.length !== count ||
        !distinct(artwork) ||
        !artwork.every(
          (id) =>
            typeof id === "string" &&
            /^EK-\d{5}$/.test(id) &&
            Number(id.slice(3)) >= 1 &&
            Number(id.slice(3)) <= 10000,
        ) ||
        !(state.deal ?? state.deck).every((picture) => picture < count)
      )
        return null;
      state.artwork = [...artwork];
    }
    const best = {};
    for (const [key, record] of Object.entries(input.best)) {
      const [mode, level] = key.split(".");
      if (
        key !== mode + "." + level ||
        !modes.includes(mode) ||
        !Object.hasOwn(levels, level) ||
        !integer(record?.attempts) ||
        record.attempts < goal(mode, level) ||
        !integer(record.elapsed) ||
        (mode === "challenge" && record.elapsed >= levels[level].limit)
      )
        return null;
      best[key] = { attempts: record.attempts, elapsed: record.elapsed };
    }
    return { version: 1, state, best };
  }
  function remember(best, key, record) {
    const old = best[key];
    const [first, second] = key.startsWith("challenge.")
      ? ["elapsed", "attempts"]
      : ["attempts", "elapsed"];
    if (
      !old ||
      record[first] < old[first] ||
      (record[first] === old[first] && record[second] < old[second])
    )
      best[key] = { attempts: record.attempts, elapsed: record.elapsed };
  }
  function recordWin(state, best) {
    if (state.phase === "won")
      remember(best, state.mode + "." + state.level, state);
  }
  return {
    levels,
    modes,
    isRelay,
    rainbowFaces,
    fusionFace,
    themes,
    create,
    flip,
    advance,
    remember,
    recordWin,
    clearTime,
    dealTime,
    face,
    goal,
    reserve,
    restore,
  };
})();
