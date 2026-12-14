"use strict";
WorkTimeApp.games.queensSolver = (() => {
  const groupKinds = ["row", "column", "region"];
  const grades = { single: 1, locked: 1, overlap: 2, reserved: 3, proof: 4 };
  const models = new WeakMap();

  function model(level) {
    if (models.has(level)) return models.get(level);
    const size = level.rows.length;
    const regions = Array.from(level.rows.join(""), (value) =>
      parseInt(value, 16),
    );
    const groups = groupKinds.flatMap((kind) =>
      Array.from({ length: size }, (_, index) => ({ kind, index, cells: [] })),
    );
    const cells = regions.map((region, index) => {
      const row = Math.floor(index / size);
      const column = index % size;
      for (const group of [row, size + column, 2 * size + region])
        groups[group].cells.push(index);
      return { row, column, region };
    });
    const diagonal = (a, b) =>
      Math.abs(a.row - b.row) === 1 && Math.abs(a.column - b.column) === 1;
    const blocks = cells.map((a, index) =>
      Uint8Array.from(cells, (b, other) =>
        Number(
          index !== other &&
            (a.row === b.row ||
              a.column === b.column ||
              a.region === b.region ||
              diagonal(a, b)),
        ),
      ),
    );
    const result = { size, cells, groups, blocks, diagonal };
    models.set(level, result);
    return result;
  }

  function initial(board, givens) {
    const state = {
      available: new Uint8Array(board.cells.length).fill(1),
      queens: new Set(),
    };
    for (const index of givens) {
      if (!state.available[index] && !state.queens.has(index)) return null;
      place(board, state, index);
    }
    return state;
  }

  function place(board, state, index) {
    state.queens.add(index);
    board.blocks[index].forEach((blocked, other) => {
      if (blocked) state.available[other] = 0;
    });
  }

  // Uniqueness is checked independently of the human-style deductions.
  function solutions(level, placed = [], limit = 2) {
    const size = level.rows.length;
    const regions = Array.from(level.rows.join(""), (value) =>
      parseInt(value, 16),
    );
    const fixed = new Map();
    for (const index of [...level.givens, ...placed]) {
      const row = Math.floor(index / size);
      const column = index % size;
      if (fixed.has(row) && fixed.get(row) !== column) return [];
      fixed.set(row, column);
    }
    // Branch on the most constrained remaining region. A row-by-row
    // search can explore millions of prefixes before reaching a tiny region.
    const options = Array.from({ length: size }, () => []);
    for (const [index, region] of regions.entries()) {
      const row = Math.floor(index / size),
        column = index % size;
      if (!fixed.has(row) || fixed.get(row) === column)
        options[region].push({ row, column });
    }
    options.sort((a, b) => a.length - b.length);
    const answer = [];
    const columns = Array(size).fill(-1);
    function allowed({ row, column }, used) {
      return (
        columns[row] === -1 &&
        !(used & (1 << column)) &&
        !(columns[row - 1] >= 0 && Math.abs(column - columns[row - 1]) === 1) &&
        !(columns[row + 1] >= 0 && Math.abs(column - columns[row + 1]) === 1)
      );
    }
    function search(depth, used) {
      if (depth === size) {
        answer.push(columns.map((column, r) => r * size + column));
        return;
      }
      let best = depth,
        minimum = Infinity;
      for (let i = depth; i < size; i++) {
        let count = 0;
        for (const cell of options[i]) {
          if (allowed(cell, used) && ++count >= minimum) break;
        }
        if (!count) return;
        if (count < minimum) {
          minimum = count;
          best = i;
          if (count === 1) break;
        }
      }
      [options[depth], options[best]] = [options[best], options[depth]];
      for (const cell of options[depth]) {
        if (!allowed(cell, used)) continue;
        columns[cell.row] = cell.column;
        search(depth + 1, used | (1 << cell.column));
        columns[cell.row] = -1;
        if (answer.length >= limit) break;
      }
      [options[depth], options[best]] = [options[best], options[depth]];
    }
    search(0, 0);
    return answer;
  }

  function locked(board, state, domains) {
    for (const { group, candidates } of domains) {
      for (const kind of groupKinds) {
        if (kind === group.kind) continue;
        const index = board.cells[candidates[0]][kind];
        if (!candidates.every((cell) => board.cells[cell][kind] === index))
          continue;
        const target =
          board.groups[groupKinds.indexOf(kind) * board.size + index];
        const remove = target.cells.filter(
          (cell) => state.available[cell] && !candidates.includes(cell),
        );
        if (remove.length)
          return { technique: "locked", group, target, candidates, remove };
      }
    }
  }

  function overlap(board, state, domains) {
    for (const { group, candidates } of domains) {
      const remove = board.cells.flatMap((cell, index) =>
        state.available[index] &&
        candidates.every((other) => board.blocks[other][index]) &&
        candidates.some((other) => board.diagonal(board.cells[other], cell))
          ? [index]
          : [],
      );
      if (remove.length)
        return { technique: "overlap", group, candidates, remove };
    }
  }

  function reserved(board, state, domains) {
    const regions = domains.filter(({ group }) => group.kind === "region");
    for (const kind of ["row", "column"]) {
      const lines = regions.map(({ candidates }) =>
        candidates.reduce(
          (mask, cell) => mask | (1 << board.cells[cell][kind]),
          0,
        ),
      );
      function match(indices) {
        const mask = indices.reduce((union, index) => union | lines[index], 0);
        const targets = board.groups.filter(
          (group) => group.kind === kind && mask & (1 << group.index),
        );
        if (targets.length !== indices.length) return;
        const selected = indices.map((index) => regions[index]);
        const regionIds = selected.map(({ group }) => group.index);
        const remove = targets.flatMap(({ cells }) =>
          cells.filter(
            (cell) =>
              state.available[cell] &&
              !regionIds.includes(board.cells[cell].region),
          ),
        );
        if (remove.length)
          return {
            technique: "reserved",
            groups: selected.map(({ group }) => group),
            targets,
            candidates: selected.flatMap(({ candidates }) => candidates),
            remove,
          };
      }
      for (let a = 0; a < regions.length; a++)
        for (let b = a + 1; b < regions.length; b++) {
          const step = match([a, b]);
          if (step) return step;
        }
      for (let a = 0; a < regions.length; a++)
        for (let b = a + 1; b < regions.length; b++)
          for (let c = b + 1; c < regions.length; c++) {
            const step = match([a, b, c]);
            if (step) return step;
          }
    }
  }

  function apply(board, state, step) {
    if (step.technique === "single") place(board, state, step.candidates[0]);
    else for (const index of step.remove) state.available[index] = 0;
  }

  function proof(board, state, domains) {
    const tried = new Set();
    const ordered = [...domains].sort(
      (a, b) => a.candidates.length - b.candidates.length,
    );
    for (const { group, candidates } of ordered) {
      for (const index of candidates) {
        if (tried.has(index)) continue;
        tried.add(index);
        const trial = {
          available: state.available.slice(),
          queens: new Set(state.queens),
        };
        place(board, trial, index);
        const result = deduce(board, trial, 3);
        if (result.failed)
          return {
            technique: "proof",
            group,
            contradiction: result.failed,
            candidates: [index],
            remove: [index],
          };
      }
    }
  }

  function next(board, state, limit) {
    const domains = board.groups
      .filter((group) => !group.cells.some((cell) => state.queens.has(cell)))
      .map((group) => ({
        group,
        candidates: group.cells.filter((cell) => state.available[cell]),
      }));
    const empty = domains.find(({ candidates }) => candidates.length === 0);
    if (empty) return { failed: empty.group };
    const single = domains.find(({ candidates }) => candidates.length === 1);
    if (single) return { technique: "single", ...single };
    return (
      locked(board, state, domains) ??
      (limit >= 2 ? overlap(board, state, domains) : undefined) ??
      (limit >= 3 ? reserved(board, state, domains) : undefined) ??
      (limit >= 4 ? proof(board, state, domains) : undefined)
    );
  }

  function deduce(board, state, limit) {
    const steps = [];
    while (state.queens.size < board.size) {
      const step = next(board, state, limit);
      if (!step || step.failed) return { steps, failed: step?.failed };
      apply(board, state, step);
      steps.push(step);
    }
    return { steps, solved: true };
  }

  function rate(level, limit = 4) {
    const board = model(level);
    const state = initial(board, level.givens);
    if (!state) return null;
    const result = deduce(board, state, limit);
    if (!result.solved) return null;
    const grade = Math.max(
      1,
      ...result.steps.map(({ technique }) => grades[technique]),
    );
    const keySteps = result.steps.filter(({ technique }) =>
      grade === 1 ? technique === "locked" : grades[technique] === grade,
    );
    const firstKey = result.steps.indexOf(keySteps[0]);
    const priorQueens = result.steps
      .slice(0, Math.max(firstKey, 0))
      .filter(({ technique }) => technique === "single").length;
    return {
      grade,
      keyCount: keySteps.length,
      priorQueens,
      steps: result.steps,
    };
  }

  return { model, solutions, rate };
})();
