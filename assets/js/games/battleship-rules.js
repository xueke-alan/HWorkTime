"use strict";

WorkTimeApp.games.battleshipRules = (() => {
  const lengths = [5, 4, 3, 3, 2];
  const square = (p, size) => Number.isInteger(p) && p >= 0 && p < size * size;
  const near = (p, q, size) =>
    Math.abs(Math.floor(p / size) - Math.floor(q / size)) <= 1 &&
    Math.abs((p % size) - (q % size)) <= 1;
  function line(start, vertical, length, size) {
    if (
      !square(start, size) ||
      (vertical ? Math.floor(start / size) : start % size) + length > size
    )
      return null;
    return Array.from({ length }, (_, i) => start + i * (vertical ? size : 1));
  }
  function fits(fleet, index, cells, size) {
    return (
      cells &&
      fleet.every(
        (other, i) =>
          i === index ||
          other.every((q) => cells.every((p) => !near(p, q, size))),
      )
    );
  }
  function board(size, types) {
    const ships = types.map((type, i) => ({
      type,
      length: lengths[type],
      number:
        types.indexOf(type) === types.lastIndexOf(type)
          ? null
          : types.slice(0, i + 1).filter((t) => t === type).length,
    }));
    const positions = ships.map(({ length }) =>
      Array.from({ length: size * size }, (_, p) =>
        [line(p, false, length, size), line(p, true, length, size)].filter(
          Boolean,
        ),
      ).flat(),
    );
    return { size, ships, positions };
  }
  const boards = new Map([
    [10, board(10, [0, 1, 2, 3, 4])],
    [12, board(12, [0, 1, 1, 2, 2, 3, 4])],
  ]);
  function randomFleet(random = Math.random, size = 10) {
    const { ships, positions } = boards.get(size);
    function place(fleet) {
      const i = fleet.length;
      if (i === ships.length) return fleet;
      const candidates = positions[i].filter((cells) =>
        fits(fleet, i, cells, size),
      );
      while (candidates.length) {
        const [cells] = candidates.splice(
          Math.floor(random() * candidates.length),
          1,
        );
        const next = place([...fleet, cells.slice()]);
        if (next) return next;
      }
      return null;
    }
    return place([]);
  }
  function validFleet(fleet, size = 10) {
    const config = boards.get(size);
    return (
      !!config &&
      Array.isArray(fleet) &&
      fleet.length === config.ships.length &&
      config.ships.every(({ length }, i) => {
        const cells = fleet[i];
        if (!Array.isArray(cells) || cells.length !== length) return false;
        const expected = line(
          cells[0],
          cells[1] - cells[0] === size,
          length,
          size,
        );
        return expected?.every((p, j) => p === cells[j]);
      }) &&
      fleet.every((cells, i) => fits(fleet, i, cells, size))
    );
  }
  function initialize(mode, rule, difficulty, boardSize, fleets) {
    return {
      mode,
      rule,
      difficulty,
      boardSize,
      fleets,
      phase: "placement",
      turn: 0,
      path: [],
      winner: null,
      lastShooter: null,
      // Indexed by shooter. These charts contain only information revealed by play.
      charts: [0, 1].map(() => ({
        marks: Array(boardSize * boardSize).fill("water"),
        sunk: Array(boards.get(boardSize).ships.length).fill(false),
        hits: 0,
        shots: 0,
        last: null,
      })),
    };
  }
  function create(mode, rule, difficulty, random = Math.random, size = 10) {
    return initialize(mode, rule, difficulty, size, [
      randomFleet(random, size),
      randomFleet(random, size),
    ]);
  }
  function placementCells(state, index, start, vertical) {
    const { ships } = boards.get(state.boardSize);
    if (
      state.phase !== "placement" ||
      !Number.isInteger(index) ||
      !ships[index]
    )
      return null;
    const fleet = state.fleets[state.turn],
      next = line(start, vertical, ships[index].length, state.boardSize);
    return fits(fleet, index, next, state.boardSize) ? next : null;
  }
  function reposition(state, index, start, vertical) {
    const next = placementCells(state, index, start, vertical);
    if (!next) return false;
    state.fleets[state.turn][index] = next;
    return true;
  }
  function ready(state) {
    if (state.phase !== "placement") return false;
    if (state.mode === "local" && state.turn === 0) state.turn = 1;
    else {
      state.phase = "battle";
      state.turn = 0;
    }
    return true;
  }
  function fire(state, p) {
    const shooter = state.turn,
      chart = state.charts[shooter];
    if (
      state.phase !== "battle" ||
      !square(p, state.boardSize) ||
      chart.marks[p] !== "water"
    )
      return null;
    const fleet = state.fleets[1 - shooter],
      index = fleet.findIndex((ship) => ship.includes(p));
    let result = index < 0 ? "miss" : "hit";
    chart.marks[p] = result;
    chart.last = p;
    chart.shots++;
    state.path.push(p);
    state.lastShooter = shooter;
    if (index >= 0) {
      chart.hits++;
      const ship = fleet[index];
      if (ship.every((q) => chart.marks[q] === "hit")) {
        result = "sunk";
        chart.sunk[index] = true;
        for (const q of ship) chart.marks[q] = "sunk";
        for (let q = 0; q < chart.marks.length; q++)
          if (
            chart.marks[q] === "water" &&
            ship.some((s) => near(s, q, state.boardSize))
          )
            chart.marks[q] = "clear";
      }
      if (chart.sunk.every(Boolean)) {
        state.phase = "finished";
        state.winner = shooter;
      }
    }
    if (
      state.phase === "battle" &&
      (state.rule === "single" || result === "miss")
    )
      state.turn = 1 - shooter;
    return result;
  }
  function encode(state) {
    const { mode, rule, difficulty, boardSize, fleets, phase, turn, path } =
      state;
    return { mode, rule, difficulty, boardSize, fleets, phase, turn, path };
  }
  function restore(input) {
    const { boardSize = 10 } = input ?? {};
    if (
      !input ||
      !boards.has(boardSize) ||
      !["ai", "local"].includes(input.mode) ||
      !["single", "streak"].includes(input.rule) ||
      !["easy", "normal", "hard"].includes(input.difficulty) ||
      ![0, 1].includes(input.turn) ||
      !Array.isArray(input.fleets) ||
      input.fleets.length !== 2 ||
      ![0, 1].every((i) => validFleet(input.fleets[i], boardSize)) ||
      !Array.isArray(input.path) ||
      input.path.length > 2 * boardSize * boardSize
    )
      return null;
    const state = initialize(
      input.mode,
      input.rule,
      input.difficulty,
      boardSize,
      input.fleets.map((fleet) => fleet.map((cells) => cells.slice())),
    );
    if (input.phase === "placement") {
      if (input.path.length || (input.mode === "ai" && input.turn !== 0))
        return null;
      state.turn = input.turn;
    } else {
      state.phase = "battle";
      for (const p of input.path) if (!fire(state, p)) return null;
      if (state.phase !== input.phase || state.turn !== input.turn) return null;
    }
    return state;
  }
  // The strategy receives the attacker's public chart, never the target's fleet.
  function choose(chart, difficulty, random = Math.random) {
    const { marks, sunk } = chart;
    const size = Math.sqrt(marks.length);
    const { positions } = boards.get(size);
    const scores = Array(marks.length).fill(0);
    const hits = marks.flatMap((mark, p) => (mark === "hit" ? [p] : []));
    if (difficulty !== "easy") {
      for (const [i, candidates] of positions.entries()) {
        if (sunk[i]) continue;
        for (const cells of candidates) {
          if (cells.some((p) => !["water", "hit"].includes(marks[p]))) continue;
          // A different ship cannot touch a hit alongside this candidate.
          if (
            hits.some(
              (q) => !cells.includes(q) && cells.some((p) => near(p, q, size)),
            )
          )
            continue;
          const known = cells.filter((p) => marks[p] === "hit");
          for (const p of cells) {
            if (marks[p] !== "water") continue;
            const adjacent = known.some((q) => near(p, q, size));
            if (difficulty === "hard")
              scores[p] += 1 + (adjacent ? 1000 * known.length : 0);
            else if (adjacent) scores[p] = Math.max(scores[p], known.length);
          }
        }
      }
    }
    const available = marks.flatMap((m, p) => (m === "water" ? [p] : []));
    const best = Math.max(...available.map((p) => scores[p]));
    const choices = available.filter((p) => scores[p] === best);
    return choices[Math.floor(random() * choices.length)];
  }
  return {
    boards,
    lengths,
    create,
    randomFleet,
    validFleet,
    placementCells,
    reposition,
    ready,
    fire,
    choose,
    encode,
    restore,
  };
})();
