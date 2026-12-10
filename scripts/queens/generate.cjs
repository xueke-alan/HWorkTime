"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "../..");
const asset = "assets/data/queens.js";
const distribution = {
  easy: { 5: 6, 6: 10 },
  medium: { 6: 6, 7: 10, 8: 8 },
  hard: { 7: 5, 8: 8, 9: 7 },
  expert: { 8: 4, 9: 7, 10: 5 },
};

function loadSolver(base) {
  const app = { data: {}, games: {} };
  const context = vm.createContext({ WorkTimeApp: app });
  function load(file) {
    vm.runInContext(fs.readFileSync(path.join(base, file), "utf8"), context, {
      filename: file,
    });
  }
  load("assets/js/games/queens-solver.js");
  return { solver: app.games.queensSolver, app, context, load };
}

function orientations(rows) {
  const n = rows.length;
  return Array.from({ length: 8 }, (_, symmetry) =>
    Array.from({ length: n * n }, (_, index) => {
      let row = Math.floor(index / n);
      let column = index % n;
      if (symmetry & 1) [row, column] = [column, row];
      if (symmetry & 2) row = n - 1 - row;
      if (symmetry & 4) column = n - 1 - column;
      return rows[row][column];
    }),
  );
}

// Independent of the board orientation and the assigned region labels.
function canonical(rows) {
  return orientations(rows)
    .map((cells) => {
      const labels = new Map();
      return cells
        .map((region) => {
          if (!labels.has(region)) labels.set(region, labels.size);
          return labels.get(region);
        })
        .join("");
    })
    .sort()[0];
}

function edges(cells, n) {
  return cells.flatMap((value, index) => [
    ...(index % n === n - 1 ? [] : [Number(value !== cells[index + 1])]),
    ...(index >= n * (n - 1) ? [] : [Number(value !== cells[index + n])]),
  ]);
}

function diverse(rows, accepted) {
  const n = rows.length;
  const boards = accepted
    .filter((level) => level.rows.length === n)
    .map((level) => edges([...level.rows.join("")], n));
  return orientations(rows).every((cells) => {
    const signature = edges(cells, n);
    return boards.every(
      (board) =>
        signature.reduce(
          (distance, value, index) => distance + Number(value !== board[index]),
          0,
        ) > n,
    );
  });
}

function neighbors(index, n) {
  const row = Math.floor(index / n);
  const column = index % n;
  return [
    ...(row > 0 ? [index - n] : []),
    ...(row < n - 1 ? [index + n] : []),
    ...(column > 0 ? [index - 1] : []),
    ...(column < n - 1 ? [index + 1] : []),
  ];
}

function compare(a, b) {
  return (
    a.rating.keyCount - b.rating.keyCount ||
    a.rating.priorQueens - b.rating.priorQueens ||
    a.rating.steps.length - b.rating.steps.length ||
    a.level.rows.length - b.level.rows.length
  );
}

function generate() {
  const { solver } = loadSolver(root);
  const seen = new Set();
  let seed = 0x28d41c3b;
  function random(max) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % max;
  }

  function candidate(n) {
    // Start with one valid placement and grow connected regions from its queens.
    const queens = [];
    const cols = new Set();
    function seedQueens(row) {
      if (row === n) return true;
      const options = Array.from({ length: n }, (_, col) => col);
      while (options.length) {
        const [col] = options.splice(random(options.length), 1);
        if (cols.has(col) || Math.abs((queens[row - 1] % n) - col) === 1)
          continue;
        queens[row] = row * n + col;
        cols.add(col);
        if (seedQueens(row + 1)) return true;
        cols.delete(col);
      }
      return false;
    }
    if (!seedQueens(0)) throw Error("Invalid generator size");
    const owner = Array(n * n).fill(-1);
    const frontiers = queens.map((index, region) => {
      owner[index] = region;
      return neighbors(index, n);
    });
    const growth = random(4);
    const regionSizes = queens.map(() => 1);
    const caps = queens.map(() => {
      const choice = random(10);
      if (choice < 2) return 1;
      if (choice < 6) return 2 + random(4);
      return Infinity;
    });
    caps[random(n)] = Infinity;
    for (let filled = n; filled < n * n; filled++) {
      const active = [];
      for (const [region, frontier] of frontiers.entries()) {
        const free = frontier.filter((index) => owner[index] === -1);
        frontiers[region] = free;
        if (free.length) active.push(region);
      }
      const uncapped = active.filter(
        (region) => regionSizes[region] < caps[region],
      );
      const pool = uncapped.length ? uncapped : active;
      let region = pool[random(pool.length)];
      if (growth === 1 || growth === 2) {
        const other = pool[random(pool.length)];
        if ((growth === 1) === regionSizes[other] < regionSizes[region])
          region = other;
      }
      const options = frontiers[region];
      const index = options[random(options.length)];
      owner[index] = region;
      regionSizes[region]++;
      frontiers[region].push(
        ...neighbors(index, n).filter(
          (next) => owner[next] === -1 && !options.includes(next),
        ),
      );
    }
    const rows = Array.from({ length: n }, (_, row) =>
      owner.slice(row * n, (row + 1) * n).join(""),
    );
    return { rows, givens: [], queens };
  }

  function revise(board) {
    const n = board.rows.length;
    const owner = Array.from(board.rows.join(""), Number);
    const anchors = new Set(board.queens);
    const boundary = owner.flatMap((region, index) =>
      !anchors.has(index) &&
      neighbors(index, n).some((cell) => owner[cell] !== region)
        ? [index]
        : [],
    );
    if (!boundary.length) return board;
    const index = boundary[random(boundary.length)];
    const previous = owner[index];
    const adjacent = neighbors(index, n).filter(
      (cell) => owner[cell] !== previous,
    );
    owner[index] = owner[adjacent[random(adjacent.length)]];
    const connected = new Set([board.queens[previous]]);
    for (const cell of connected)
      for (const next of neighbors(cell, n))
        if (owner[next] === previous) connected.add(next);
    if (connected.size !== owner.filter((region) => region === previous).length)
      return board;
    const rows = Array.from({ length: n }, (_, row) =>
      owner.slice(row * n, (row + 1) * n).join(""),
    );
    return { ...board, rows };
  }

  function accept(level, predicate) {
    const key = canonical(level.rows);
    if (seen.has(key) || solver.solutions(level).length !== 1) return null;
    const rating = solver.rate(level);
    if (!rating || !predicate(rating)) return null;
    seen.add(key);
    return { level, rating };
  }

  const bank = [];
  for (let lesson = 1; lesson <= 4; lesson++) {
    const size = lesson === 1 ? 4 : 5;
    for (let attempt = 0; ; attempt++) {
      if (attempt === 20000) throw Error("Unable to generate lesson " + lesson);
      const { queens, ...board } = candidate(size);
      const level = {
        id: "lesson-" + lesson,
        group: "tutorial",
        lesson,
        ...board,
      };
      if (lesson === 3) level.givens = [queens[2]];
      const result = accept(level, ({ grade, steps }) => {
        if (lesson === 1)
          return grade === 1 && steps[0]?.technique === "single";
        if (lesson === 2)
          return grade === 1 && steps[0]?.technique === "locked";
        if (lesson === 3) {
          const { cells, diagonal } = solver.model(level);
          const given = cells[level.givens[0]];
          return (
            grade === 1 &&
            cells.some(
              (cell) => cell.region !== given.region && diagonal(given, cell),
            )
          );
        }
        return (
          grade === 2 && steps.some(({ technique }) => technique === "locked")
        );
      });
      if (result) {
        bank.push({ ...level, grade: result.rating.grade });
        break;
      }
    }
  }

  for (const [index, [group, sizes]] of Object.entries(
    distribution,
  ).entries()) {
    const grade = index + 1;
    const groupLevels = [];
    for (const [size, count] of Object.entries(sizes)) {
      let accepted = 0;
      const pool = [];
      const examined = new Set();
      for (let attempt = 0; accepted < count && attempt < 100000; attempt++) {
        const parent =
          grade >= 3 && pool.length && random(4) !== 0
            ? pool[random(pool.length)]
            : null;
        let board = parent || candidate(Number(size));
        if (parent) for (let edit = 0; edit < 3; edit++) board = revise(board);
        const { rows, givens } = board;
        const key = canonical(rows);
        if (examined.has(key)) continue;
        examined.add(key);
        const level = { rows, givens };
        if (solver.solutions(level).length !== 1) continue;
        const rating = solver.rate(level);
        if (pool.length < 128) pool.push(board);
        else pool[random(pool.length)] = board;
        if (
          seen.has(key) ||
          rating?.grade !== grade ||
          !diverse(rows, [...bank, ...groupLevels.map(({ level }) => level)])
        )
          continue;
        seen.add(key);
        const result = { level, rating };
        if (!result) continue;
        accepted++;
        groupLevels.push(result);
      }
      if (accepted !== count)
        throw Error(`Only ${accepted}/${count} for ${group} ${size}×${size}`);
      console.log(`${group} ${size}×${size}: ${accepted}`);
    }
    groupLevels.sort(compare).forEach(({ level }, i) => {
      bank.push({ id: `${group}-${i + 1}`, group, grade, ...level });
    });
  }
  const header =
    '"use strict";\n// Original boards generated by scripts/queens/generate.cjs.\n';
  const source =
    header +
    "WorkTimeApp.data.queens = [\n" +
    bank.map((level) => "  " + JSON.stringify(level) + ",\n").join("") +
    "];\n";
  fs.writeFileSync(path.join(root, asset), source);
  console.log(`${bank.length} original boards written to ${asset}`);
}

if (require.main === module) generate();
module.exports = {
  asset,
  canonical,
  compare,
  distribution,
  diverse,
  loadSolver,
  neighbors,
};
