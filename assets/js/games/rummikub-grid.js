"use strict";

WorkTimeApp.games.rummikubGrid = (() => {
  const {
    ranks: columns,
    colors,
    tiles,
    order,
    groupKind,
    tableOptions,
  } = WorkTimeApp.games.rummikubRules;
  const maxRows = tiles.length;
  const minColumn = -12;
  const maxColumn = columns + 11;
  const minRow = -12;
  const maxRow = maxRows - 1;
  const stride = maxColumn - minColumn + 1;
  const minSlot = minRow * stride + minColumn;
  const maxSlot = maxRow * stride + maxColumn;
  const rowOf = (slot) => Math.floor((slot - minColumn) / stride);
  const columnOf = (slot) => slot - rowOf(slot) * stride;
  const slotForCell = (row, column) =>
    !Number.isInteger(row) ||
    !Number.isInteger(column) ||
    row < minRow ||
    row > maxRow ||
    column < minColumn ||
    column > maxColumn
      ? undefined
      : row * stride + column;
  const validSlot = (slot) =>
    Number.isInteger(slot) && slot >= minSlot && slot <= maxSlot;
  const ordered = (cells) => [...cells].sort(([a], [b]) => a - b);

  function groups(cells) {
    const melds = [];
    let previous;
    for (const [slot, id] of ordered(cells)) {
      if (slot !== previous + 1 || rowOf(slot) !== rowOf(previous))
        melds.push([]);
      melds.at(-1).push(id);
      previous = slot;
    }
    return melds;
  }

  const key = (group) => group.join(",");
  function matches(board, cells) {
    const expected = board.map(key).sort();
    const actual = groups(cells).map(key).sort();
    return (
      actual.length === expected.length &&
      actual.every((group, i) => group === expected[i])
    );
  }

  function migrateSlot(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= columns * maxRows)
      return undefined;
    return slotForCell(Math.floor(slot / columns), slot % columns);
  }

  function readCells(entries, legacy) {
    if (!Array.isArray(entries) || entries.length > tiles.length) return null;
    const cells = new Map();
    const ids = new Set();
    for (const pair of entries) {
      if (!Array.isArray(pair) || pair.length !== 2) return null;
      const [position, id] = pair;
      const slot = legacy ? migrateSlot(position) : position;
      if (
        !validSlot(slot) ||
        !Number.isInteger(id) ||
        !tiles[id] ||
        ids.has(id) ||
        cells.has(slot)
      )
        return null;
      cells.set(slot, id);
      ids.add(id);
    }
    return cells;
  }

  function restore(entries, board, legacy = false) {
    const cells = readCells(entries, legacy);
    return cells && matches(board, cells) ? cells : null;
  }

  function restoreDraft(entries, committed, hand, opened, legacy = false) {
    const cells = readCells(entries, legacy);
    if (!cells) return null;
    const table = new Set(committed.values());
    const allowed = new Set([...table, ...hand]);
    for (const id of cells.values()) if (!allowed.has(id)) return null;
    for (const id of cells.values()) table.delete(id);
    if (table.size) return null;
    if (!opened && [...committed].some(([slot, id]) => cells.get(slot) !== id))
      return null;
    return cells;
  }

  function arrange(board, previous = new Map()) {
    const cells = new Map();
    const previousSlots = new Map(
      [...previous].map(([slot, id]) => [id, slot]),
    );
    const priorGroups = new Set(groups(previous).map(key));
    for (const group of board) {
      if (priorGroups.has(key(group)))
        for (const id of group) cells.set(previousSlots.get(id), id);
    }
    function free(start, length) {
      const end = start + length - 1;
      if (!validSlot(start) || !validSlot(end) || rowOf(start) !== rowOf(end))
        return false;
      const first = columnOf(start) === minColumn ? start : start - 1;
      const last = columnOf(end) === maxColumn ? end : end + 1;
      for (let slot = first; slot <= last; slot++)
        if (cells.has(slot)) return false;
      return true;
    }
    function firstFree(length) {
      for (let row = 0; row <= maxRow; row++) {
        for (let column = 0; column <= columns - length; column++) {
          const start = slotForCell(row, column);
          if (free(start, length)) return start;
        }
      }
    }
    for (const group of board) {
      if (priorGroups.has(key(group))) continue;
      const anchored = group
        .map((id, index) => previousSlots.get(id) - index)
        .find((slot) => free(slot, group.length));
      const start = anchored ?? firstFree(group.length);
      group.forEach((id, index) => cells.set(start + index, id));
    }
    return cells;
  }

  function playSteps(previous, target) {
    const cells = new Map(previous);
    const sources = new Map([...cells].map(([slot, id]) => [id, slot]));
    const destinations = ordered(target);
    const pending = destinations.filter(
      ([slot, id]) => sources.has(id) && sources.get(id) !== slot,
    );
    const steps = [];

    function move(id, to) {
      const from = sources.get(id);
      cells.delete(from);
      cells.set(to, id);
      sources.set(id, to);
      steps.push({ id, from, to });
    }

    while (pending.length) {
      const index = pending.findIndex(([slot]) => !cells.has(slot));
      if (index !== -1) {
        const [[slot, id]] = pending.splice(index, 1);
        move(id, slot);
        continue;
      }

      // A cycle needs one empty cell before any tile can reach its destination.
      const [, id] = pending[0];
      const source = sources.get(id);
      for (let distance = 1; distance <= maxSlot - minSlot; distance++) {
        const spare = [source + distance, source - distance].find(
          (slot) => validSlot(slot) && !cells.has(slot) && !target.has(slot),
        );
        if (spare === undefined) continue;
        move(id, spare);
        break;
      }
    }

    for (const [slot, id] of destinations) if (!sources.has(id)) move(id, slot);
    return steps;
  }

  const slotFor = (cells, id) =>
    [...cells].find(([, tile]) => tile === id)?.[0];

  function touchesLocked(at, slot, locked) {
    const start = slotForCell(rowOf(slot), minColumn);
    const end = start + stride;
    let first = slot;
    while (first > start && at(first - 1) !== undefined) first--;
    for (let cell = first; cell < end && at(cell) !== undefined; cell++) {
      if (locked.has(at(cell))) return true;
    }
    return false;
  }

  function placement(cells, id, slot, locked) {
    if (
      !Number.isInteger(id) ||
      !tiles[id] ||
      !validSlot(slot) ||
      locked?.has(id)
    )
      return null;
    const from = slotFor(cells, id);
    const occupant = cells.get(slot);
    if (locked?.has(occupant)) return null;
    if (occupant !== undefined && from === undefined) return null;
    if (from === slot) return { from, occupant };

    // After opening, edits may temporarily break a group. Validation happens
    // on submission. Before opening, protect the boundary of existing groups.
    if (locked?.size) {
      const at = (cell) =>
        cell === slot ? id : cell === from ? occupant : cells.get(cell);
      if (
        touchesLocked(at, slot, locked) ||
        (occupant !== undefined && touchesLocked(at, from, locked))
      )
        return null;
    }
    return { from, occupant };
  }

  const canPlace = (cells, id, slot, locked) =>
    placement(cells, id, slot, locked) !== null;

  function place(cells, id, slot, locked) {
    const move = placement(cells, id, slot, locked);
    if (!move) return false;
    const { from, occupant } = move;
    if (from !== undefined) cells.delete(from);
    if (occupant !== undefined && occupant !== id) cells.set(from, occupant);
    cells.set(slot, id);
    return true;
  }

  const minZoom = 0.75;
  const maxZoom = 1;
  const boardTileGap = 6;
  const minBoardRows = 10;
  const playablePadding = 1;
  const horizontalPanPadding = 2;
  const verticalPanPadding = 1;

  function playableBounds(first, last, minimum, lowerLimit, upperLimit) {
    const start = Math.max(lowerLimit, first - playablePadding);
    const end = Math.min(upperLimit, last + playablePadding);
    const size = Math.max(minimum, end - start + 1);
    const centeredStart = Math.floor((start + end - size + 1) / 2);
    const fittedStart = Math.max(
      lowerLimit,
      Math.min(upperLimit - size + 1, centeredStart),
    );
    return [fittedStart, fittedStart + size - 1];
  }

  function geometry(
    width,
    height,
    slots,
    zoom = 1,
    rackTile,
    previous,
    viewport,
  ) {
    // Keep the cell size chosen when this board was first opened.
    const baseWidth =
      previous?.baseWidth ??
      Math.min(
        Math.max(28, width / columns),
        (rackTile?.width ?? Infinity) + boardTileGap,
      );
    const baseHeight =
      previous?.baseHeight ??
      Math.min(
        Math.ceil(baseWidth * 1.18),
        (rackTile?.height ?? Infinity) + boardTileGap,
      );
    const cellWidth = baseWidth * zoom;
    const cellHeight = baseHeight * zoom;
    let firstColumn = Infinity;
    let lastColumn = -Infinity;
    let firstRow = Infinity;
    let lastRow = -Infinity;
    for (const slot of slots) {
      const column = columnOf(slot);
      const row = rowOf(slot);
      firstColumn = Math.min(firstColumn, column);
      lastColumn = Math.max(lastColumn, column);
      firstRow = Math.min(firstRow, row);
      lastRow = Math.max(lastRow, row);
    }
    // Expand the playable area without recentering or removing previously available cells.
    if (previous) {
      firstColumn = Math.min(
        previous.firstColumn,
        Math.max(minColumn, firstColumn - playablePadding),
      );
      lastColumn = Math.max(
        previous.lastColumn,
        Math.min(maxColumn, lastColumn + playablePadding),
      );
      firstRow = Math.min(
        previous.firstRow,
        Math.max(minRow, firstRow - playablePadding),
      );
      lastRow = Math.max(
        previous.lastRow,
        Math.min(maxRow, lastRow + playablePadding),
      );
    } else if (firstColumn === Infinity) {
      const starterRows = Math.max(
        minBoardRows,
        Math.ceil(height / baseHeight),
        Math.ceil(height / (baseHeight * minZoom)) - 2 * verticalPanPadding,
      );
      firstColumn = 0;
      lastColumn = columns - 1;
      firstRow = 0;
      lastRow = Math.min(maxRow, starterRows - 1);
    } else {
      [firstColumn, lastColumn] = playableBounds(
        firstColumn,
        lastColumn,
        columns,
        minColumn,
        maxColumn,
      );
      [firstRow, lastRow] = playableBounds(
        firstRow,
        lastRow,
        minBoardRows,
        minRow,
        maxRow,
      );
    }
    const columnStart = firstColumn - horizontalPanPadding;
    // Leave enough scrollable space to restore the viewport even after a resize.
    const columnEnd = Math.max(
      lastColumn + horizontalPanPadding,
      previous?.columnEnd ?? -Infinity,
      viewport ? Math.ceil(viewport.column + width / cellWidth) - 1 : -Infinity,
    );
    const rowStart = firstRow - verticalPanPadding;
    const rowEnd = Math.max(
      lastRow + verticalPanPadding,
      previous?.rowEnd ?? -Infinity,
      viewport ? Math.ceil(viewport.row + height / cellHeight) - 1 : -Infinity,
    );
    const offsetX =
      previous?.offsetX ??
      Math.max(0, (width - (columnEnd - columnStart + 1) * cellWidth) / 2);
    const offsetY =
      previous?.offsetY ??
      Math.max(0, (height - (rowEnd - rowStart + 1) * cellHeight) / 2);
    return {
      baseWidth,
      baseHeight,
      cellWidth,
      cellHeight,
      tileWidth: cellWidth - boardTileGap,
      tileHeight: cellHeight - boardTileGap,
      offsetX,
      offsetY,
      columnStart,
      columnEnd,
      rowStart,
      rowEnd,
      firstColumn,
      lastColumn,
      firstRow,
      lastRow,
    };
  }

  const wheelZoom = (zoom, delta) =>
    Math.max(minZoom, Math.min(maxZoom, zoom * Math.exp(-delta / 440)));
  const zoomOffset = (scroll, anchor, before, after) =>
    (scroll + anchor) * (after / before) - anchor;

  function isPlayable(slot, geometry) {
    if (!geometry || !validSlot(slot)) return false;
    const { firstColumn, lastColumn, firstRow, lastRow } = geometry;
    const column = columnOf(slot);
    const row = rowOf(slot);
    return (
      column >= firstColumn &&
      column <= lastColumn &&
      row >= firstRow &&
      row <= lastRow
    );
  }

  function slotAt(x, y, geometry) {
    const { cellWidth, cellHeight, offsetX, offsetY, columnStart, rowStart } =
      geometry;
    const column = columnStart + Math.floor((x - offsetX) / cellWidth);
    const row = rowStart + Math.floor((y - offsetY) / cellHeight);
    const slot = slotForCell(row, column);
    return isPlayable(slot, geometry) ? slot : undefined;
  }

  function canPlaceSelection(cells, selected, start, geometry, locked) {
    if (!selected.size || !isPlayable(start, geometry)) return false;
    const firstId = selected.values().next().value;
    if (selected.size === 1) return canPlace(cells, firstId, start, locked);

    const end = start + selected.size - 1;
    if (rowOf(end) !== rowOf(start) || !isPlayable(end, geometry)) return false;
    for (let slot = start; slot <= end; slot++) {
      const occupant = cells.get(slot);
      if (occupant !== undefined && !selected.has(occupant)) return false;
    }
    if (locked?.size) {
      for (const id of selected) if (locked.has(id)) return false;
      // Check the resulting group after lifting the selected tiles.
      const at = (slot) => {
        if (slot >= start && slot <= end) return firstId;
        const id = cells.get(slot);
        return selected.has(id) ? undefined : id;
      };
      if (touchesLocked(at, start, locked)) return false;
    }
    return true;
  }

  function* meldOrders(naturals, jokers) {
    if (!jokers.length) {
      yield naturals;
      return;
    }
    const [joker, ...rest] = jokers;
    for (const group of meldOrders(naturals, rest)) {
      for (let i = group.length; i >= 0; i--)
        yield [...group.slice(0, i), joker, ...group.slice(i)];
    }
  }

  function selectionOrder(
    cells,
    selected,
    start,
    view = { board: [], faces: {} },
  ) {
    const ids = [...selected];
    if (ids.length < 3 || ids.length > columns) return ids;
    const sorted = [...ids].sort(order);
    const naturals = sorted.filter((id) => !tiles[id].joker);
    const jokers = sorted.filter((id) => tiles[id].joker);
    const row = rowOf(start);
    function neighbors(slot, step) {
      const result = [];
      while (rowOf(slot) === row && cells.has(slot)) {
        const id = cells.get(slot);
        if (selected.has(id)) break;
        result.push(id);
        slot += step;
      }
      return result;
    }
    const left = neighbors(start - 1, -1).reverse();
    const right = neighbors(start + ids.length, 1);
    let firstMeld;
    for (const group of meldOrders(naturals, jokers)) {
      if (!groupKind(group)) continue;
      const joined =
        left.length || right.length ? [...left, ...group, ...right] : group;
      if (tableOptions(view, joined).length) return group;
      if (!firstMeld && joined !== group && tableOptions(view, group).length)
        firstMeld = group;
    }
    return firstMeld ?? ids;
  }

  function placeSelection(cells, selected, start, geometry, locked, view) {
    if (!canPlaceSelection(cells, selected, start, geometry, locked))
      return false;
    if (selected.size === 1)
      return place(cells, selected.values().next().value, start, locked);

    const group = selectionOrder(cells, selected, start, view);
    for (const [slot, id] of cells) if (selected.has(id)) cells.delete(slot);
    let slot = start;
    for (const id of group) cells.set(slot++, id);
    return true;
  }

  const indexes = (length) => Array.from({ length }, (_, index) => index);
  const runPatterns = indexes(columns - 2).flatMap((offset) => {
    const length = columns - offset;
    return indexes(columns - length + 1).map((start) =>
      indexes(length).map((position) => start + position),
    );
  });
  const allColors = indexes(colors.length);
  const setPatterns = [
    allColors,
    ...allColors.map((skip) => allColors.filter((color) => color !== skip)),
  ];
  const indexPatterns = (count, patterns) =>
    indexes(count).map((position) =>
      patterns.filter((pattern) => pattern.includes(position)),
    );
  const runPatternsBySlot = indexPatterns(columns, runPatterns);
  const setPatternsBySlot = indexPatterns(colors.length, setPatterns);
  const noMelds = { score: 0, jokers: 0, groups: [] };

  // Only one color (runs) or one rank (sets) enters each search. Equal copies
  // share a count, and a joker can occupy any missing or deliberately freed slot.
  function packBucket(piles, patternsBySlot) {
    const counts = piles.map((pile) => pile.length);
    const total = counts.reduce((sum, count) => sum + count, 0);
    const cache = new Map();
    function best(remaining, wild) {
      if (!remaining || remaining + wild < 3) return noMelds;
      const key = counts.join("") + wild;
      if (cache.has(key)) return cache.get(key);
      const pivot = counts.findIndex(Boolean);
      const upper = remaining * 3 + wild * 2;
      const group = [];
      let answer = noMelds;
      for (const pattern of patternsBySlot[pivot]) {
        if (pattern.filter((slot) => !counts[slot]).length > wild) continue;
        function trySlots(index, used) {
          if (answer.score === upper) return;
          if (index === pattern.length) {
            const tail = best(remaining - group.length + used, wild - used);
            const score = group.length * 3 - used + tail.score;
            if (score > answer.score)
              answer = {
                score,
                jokers: used + tail.jokers,
                groups: [[...group], ...tail.groups],
              };
            return;
          }
          const slot = pattern[index];
          if (counts[slot]) {
            group[index] = piles[slot][--counts[slot]];
            trySlots(index + 1, used);
            counts[slot]++;
          }
          if (slot !== pivot && used < wild) {
            group[index] = null;
            trySlots(index + 1, used + 1);
          }
        }
        group.length = pattern.length;
        trySlots(0, 0);
        if (answer.score === upper) break;
      }
      if (answer.score < upper) {
        counts[pivot]--;
        const skip = best(remaining - 1, wild);
        counts[pivot]++;
        if (skip.score > answer.score) answer = skip;
      }
      cache.set(key, answer);
      return answer;
    }
    return (wild) => best(total, wild);
  }

  function handGroups(hand, mode) {
    const sameRank = mode === "sets";
    const bySlot = sameRank ? setPatternsBySlot : runPatternsBySlot;
    const sorted = [...hand].sort((a, b) =>
      sameRank ? tiles[a].rank - tiles[b].rank || order(a, b) : order(a, b),
    );
    const jokers = sorted.filter((id) => tiles[id].joker);
    const buckets = new Map();
    for (const id of sorted) {
      const { joker, rank, color } = tiles[id];
      if (joker) continue;
      const key = sameRank ? rank : color;
      if (!buckets.has(key))
        buckets.set(
          key,
          bySlot.map(() => []),
        );
      buckets.get(key)[sameRank ? color : rank - 1].push(id);
    }
    // Allocate the two possible jokers across independent buckets. Maximize
    // tiles in complete melds, with a preference for natural tiles on ties.
    let plans = Array(jokers.length + 1).fill(noMelds);
    for (const piles of buckets.values()) {
      const pack = packBucket(piles, bySlot);
      plans = plans.map((previous, budget) => {
        let best = previous;
        for (let wild = 0; wild <= budget; wild++) {
          const next = pack(wild);
          const prior = plans[budget - next.jokers];
          const score = prior.score + next.score;
          if (score > best.score)
            best = {
              score,
              jokers: prior.jokers + next.jokers,
              groups: [...prior.groups, ...next.groups],
            };
        }
        return best;
      });
    }
    const melds = plans
      .at(-1)
      .groups.map((group) => group.map((id) => id ?? jokers.shift()));
    const used = new Set(melds.flat());
    return { melds, loose: sorted.filter((id) => !used.has(id)) };
  }

  function handRows({ melds, loose }, width, tileWidth, tileGap, groupGap) {
    const rows = [[], []];
    const step = tileWidth + tileGap;
    let row = 0;
    let remaining = width + groupGap;
    for (const group of melds) {
      const space = group.length * step - tileGap + groupGap;
      if (rows[0].length && space > remaining) row = 1;
      rows[row].push(group);
      remaining -= space;
    }
    if (loose.length) {
      const fit = Math.max(
        rows[0].length ? 0 : 1,
        Math.floor((remaining - groupGap + tileGap) / step),
      );
      const cut = row ? 0 : Math.min(fit, loose.length);
      if (cut) rows[0].push(loose.slice(0, cut));
      if (cut < loose.length) rows[1].push(loose.slice(cut));
    }
    return rows;
  }

  function createRackLayout(
    hand,
    reserved,
    mode,
    width,
    tileWidth,
    tileGap,
    groupGap,
  ) {
    const rows = handRows(
      handGroups(hand, mode),
      width,
      tileWidth,
      tileGap,
      groupGap,
    );
    if (reserved.length) rows[1].push([...reserved]);
    return { mode, rows };
  }

  function restoreRackLayout(input, hand) {
    if (
      !input ||
      !["runs", "sets"].includes(input.mode) ||
      !Array.isArray(input.rows) ||
      input.rows.length !== 2
    )
      return null;
    const remaining = new Set(hand);
    let slots = 0;
    for (const row of input.rows) {
      if (!Array.isArray(row) || row.length > tiles.length) return null;
      for (const group of row) {
        if (!Array.isArray(group) || !group.length) return null;
        slots += group.length;
        if (slots > tiles.length) return null;
        for (const id of group)
          if (id !== null && !remaining.delete(id)) return null;
      }
    }
    if (remaining.size) return null;
    return {
      mode: input.mode,
      rows: input.rows.map((row) =>
        row
          .map((group) => group.filter((id) => id !== null))
          .filter((group) => group.length),
      ),
    };
  }

  return Object.freeze({
    layoutVersion: 2,
    columns,
    maxRows,
    rowOf,
    columnOf,
    slotForCell,
    ordered,
    groups,
    matches,
    restore,
    restoreDraft,
    arrange,
    playSteps,
    slotFor,
    canPlace,
    place,
    canPlaceSelection,
    selectionOrder,
    placeSelection,
    geometry,
    isPlayable,
    wheelZoom,
    zoomOffset,
    slotAt,
    handGroups,
    handRows,
    createRackLayout,
    restoreRackLayout,
  });
})();
