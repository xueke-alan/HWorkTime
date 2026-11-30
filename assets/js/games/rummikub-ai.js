"use strict";

WorkTimeApp.games.rummikubAi = (() => {
  const rules = WorkTimeApp.games.rummikubRules;
  const { colors, ranks, faceCount, tiles, jokerIds, faceOf } = rules;
  const bit = tiles.map(({ id }) => 1n << BigInt(id));
  const mask = (ids) => ids.reduce((bits, id) => bits | bit[id], 0n);
  const patterns = [];
  const byFace = Array.from({ length: faceCount }, () => []);
  function add(faces, run) {
    const pattern = { faces, run };
    patterns.push(pattern);
    faces.forEach((face) => byFace[face].push(pattern));
  }
  for (let length = ranks; length >= 3; length--)
    for (let color = 0; color < colors.length; color++)
      for (let start = 1; start + length - 1 <= ranks; start++)
        add(
          Array.from({ length }, (_, offset) => faceOf(color, start + offset)),
          true,
        );
  for (let rank = 1; rank <= ranks; rank++) {
    const faces = colors.map((_, color) => faceOf(color, rank));
    add(faces, false);
    faces.forEach((_, skip) =>
      add(
        faces.filter((_, index) => index !== skip),
        false,
      ),
    );
  }

  const actionFor = (view, groups) => {
    const candidates = rules.playOptions(view, groups);
    if (!candidates.length) return null;
    // Keep an existing assignment when equivalent choices are available.
    const chosen =
      candidates.find(({ faces }) =>
        Object.entries(view.faces).every(([id, face]) => faces[id] === face),
      ) ?? candidates[0];
    return { type: "play", board: groups, faces: chosen.faces };
  };

  function basicExtensions(view) {
    if (!view.opened || !view.board.length) return null;
    const board = [...view.board];
    const spent = new Set();
    let best = null;
    for (const id of view.hand) {
      for (let index = 0; index < board.length; index++) {
        const group = board[index];
        if (group.length === ranks) continue;
        const targets = [0, group.length];
        if (tiles[id].joker) {
          for (let slot = 1; slot < group.length; slot++) targets.push(slot);
        }
        const prior = board[index];
        for (const position of targets) {
          const added = [
            ...group.slice(0, position),
            id,
            ...group.slice(position),
          ];
          if (!rules.groupKind(added)) continue;
          board[index] = added;
          const action = actionFor(view, [...board]);
          if (action) {
            best = action;
            spent.add(id);
            break;
          }
          board[index] = prior;
        }
        if (spent.has(id)) break;
      }
    }
    return best;
  }

  function fallback(view) {
    const extension = basicExtensions(view);
    if (extension) return extension;
    const iterator = search(view, { handOnly: true });
    for (let step = 0; step < 1600; step++) {
      const next = iterator.next();
      if (next.value) return next.value;
      if (next.done) break;
    }
    return rules.drawAction(view);
  }

  function* search(
    view,
    { opening = !view.opened, handOnly = !view.opened } = {},
  ) {
    const table = handOnly ? [] : view.board;
    const available = mask([...table.flat(), ...view.hand]);
    const required = mask(table.flat());
    const hand = mask(view.hand);
    const original = new Map(
      table.flatMap((group) => group.map((id) => [id, group])),
    );
    const tableMasks = table.map(mask);
    const tableHasJokers = jokerIds.some((id) => original.has(id));
    const distinguished = new Set(
      table.filter((group) => group.some((id) => tiles[id].joker)).flat(),
    );
    const patternsFor = (id) =>
      tiles[id].joker ? patterns : byFace[tiles[id].face];
    const activePatterns = patterns.filter(({ faces, run }) => {
      // Long runs can be divided into runs of 3–5 without losing any tile.
      // Retain their full span when an original joker's group matters.
      if (run && faces.length > 5 && !tableHasJokers) return false;
      const missing = faces.filter(
        (face) => !(available & (bit[face * 2] | bit[face * 2 + 1])),
      ).length;
      return missing <= jokerIds.filter((id) => available & bit[id]).length;
    });
    const active = new Set(activePatterns);
    const inventory = new Map(
      [...view.hand, ...table.flat()].map((id) => [
        id,
        patternsFor(id).filter((pattern) => active.has(pattern)),
      ]),
    );
    const picked = [];
    const dead = new Set();
    const groupLegal = new Map();
    const preferTable = (id) => required & bit[id];

    function* groupsFor(pivot, left, preferOriginal) {
      const former = original.get(pivot);
      if (preferOriginal && former && (mask(former) & left) === mask(former))
        yield former;
      const tile = tiles[pivot];
      const jokers = jokerIds.filter((id) => left & bit[id]);
      for (const { faces } of inventory.get(pivot)) {
        yield null;
        const position = faces.indexOf(tile.face);
        const layout = [];
        function* materialize(index, usedJokers, usedPivot) {
          if (index === faces.length) {
            if (usedPivot) yield [...layout];
            return;
          }
          if (index === position && !tile.joker) {
            layout[index] = pivot;
            yield* materialize(index + 1, usedJokers, true);
            return;
          }
          const face = faces[index];
          const copies = [face * 2, face * 2 + 1].filter(
            (id) => left & bit[id],
          );
          if (
            copies.length === 2 &&
            !copies.some((id) => distinguished.has(id)) &&
            Boolean(preferTable(copies[0])) === Boolean(preferTable(copies[1]))
          )
            copies.pop();
          for (const id of copies) {
            layout[index] = id;
            yield* materialize(index + 1, usedJokers, usedPivot);
          }
          for (const id of jokers) {
            if (usedJokers & bit[id]) continue;
            layout[index] = id;
            yield* materialize(
              index + 1,
              usedJokers | bit[id],
              usedPivot || id === pivot,
            );
          }
        }
        for (const group of materialize(0, 0n, false)) {
          if (
            preferOriginal &&
            former &&
            group.length === former.length &&
            group.every((id, index) => id === former[index])
          )
            continue;
          if (tableHasJokers && group.some((id) => tiles[id].joker)) {
            const key = group.join(",");
            if (!groupLegal.has(key))
              groupLegal.set(
                key,
                Boolean(rules.tableOptions(view, group).length),
              );
            if (!groupLegal.get(key)) continue;
          }
          yield group;
        }
      }
    }

    function pivotFor(left) {
      let pivot;
      let fewest = Infinity;
      for (const [id, candidates] of inventory) {
        if (!(left & bit[id]) || candidates.length >= fewest) continue;
        pivot = id;
        fewest = candidates.length;
      }
      return pivot;
    }

    function* cover(left, uncovered) {
      yield null;
      if (dead.has(left)) return false;
      // Intact groups can stay on the table. Focus on the original groups
      // touched by the move and expand that area only as needed.
      let broken = 0n;
      tableMasks.forEach((group) => {
        const remaining = group & uncovered;
        if (remaining !== group) broken |= remaining;
      });
      if (!broken) {
        const rest = table.filter(
          (_, index) => (tableMasks[index] & uncovered) !== 0n,
        );
        const action = actionFor(view, [...rest, ...picked]);
        if (action) yield action;
        return Boolean(action);
      }
      const pivot = pivotFor(broken);
      let reachable = false;
      for (const group of groupsFor(pivot, left, true)) {
        if (!group) {
          yield null;
          continue;
        }
        const used = mask(group);
        picked.push(group);
        if (yield* cover(left & ~used, uncovered & ~used)) reachable = true;
        picked.pop();
      }
      if (!reachable) dead.add(left);
      return reachable;
    }

    function* onRack(left) {
      if (picked.length) {
        const action = actionFor(view, [...view.board, ...picked]);
        if (action) yield action;
        if (
          opening &&
          rules.openingProgress(picked, view.hand) +
            view.hand.reduce(
              (total, id) =>
                total + (left & bit[id] ? Math.min(ranks, tiles[id].rank) : 0),
              0,
            ) <
            rules.openingPoints
        )
          return;
      }
      const pivot = pivotFor(left);
      if (pivot === undefined) return;
      for (const group of groupsFor(pivot, left, false)) {
        yield null;
        if (!group) continue;
        picked.push(group);
        yield* onRack(left & ~mask(group));
        picked.pop();
      }
      yield* onRack(left & ~bit[pivot]);
    }

    if (handOnly) {
      yield* onRack(hand);
      return;
    }
    let starters = hand;
    while (starters) {
      const pivot = pivotFor(starters);
      for (const group of groupsFor(pivot, available, false)) {
        yield null;
        if (!group) continue;
        const used = mask(group);
        picked.push(group);
        yield* cover(available & ~used, required & ~used);
        picked.pop();
      }
      starters &= ~bit[pivot];
    }
  }

  function quality(view, action) {
    if (action.type !== "play") return -1;
    const hand = new Set(view.hand);
    const played = action.board.flat().filter((id) => hand.has(id));
    return 1000 * played.length + rules.points(played);
  }

  const modelPatterns = patterns
    .filter(({ faces }) => faces.length <= 5)
    .flatMap(({ faces }) => {
      const variants = [[...faces]];
      for (let i = 0; i < faces.length; i++) {
        variants.push(
          faces.map((face, index) => (i === index ? faceCount : face)),
        );
        for (let j = i + 1; j < faces.length; j++)
          variants.push(
            faces.map((face, index) =>
              i === index || j === index ? faceCount : face,
            ),
          );
      }
      const points = faces.reduce((sum, face) => sum + rules.rankOf(face), 0);
      return variants.map((slots) => {
        const counts = new Map();
        slots.forEach((face) => counts.set(face, (counts.get(face) ?? 0) + 1));
        return { slots, counts: [...counts], points };
      });
    });

  function optimize(engine, view, seconds, anyPlay = false) {
    const table = view.opened ? view.board.flat() : [];
    const required = Array(faceCount + 1).fill(0);
    table.forEach((id) => required[tiles[id].face]++);
    const supply = [...required];
    view.hand.forEach((id) => supply[tiles[id].face]++);
    const minimum = view.opened ? table.length + 1 : rules.openingPoints;
    const maximum = view.opened
      ? table.length + view.hand.length
      : view.hand.reduce((sum, id) => sum + Math.min(ranks, tiles[id].rank), 0);
    if (maximum < minimum) return { impossible: true };
    const eligible = modelPatterns.filter(({ counts }) =>
      counts.every(([face, count]) => supply[face] >= count),
    );
    if (!eligible.length) return { impossible: true };
    const indices = [];
    const values = [];
    const starts = [0];
    for (const { slots, counts, points } of eligible) {
      for (const [face, count] of [...counts].sort(([a], [b]) => a - b)) {
        indices.push(face);
        values.push(count);
      }
      indices.push(faceCount + 1);
      values.push(view.opened ? slots.length : points);
      starts.push(indices.length);
    }
    const {
      objectiveSense,
      variableType,
      solutionStatus,
      modelStatus,
      status,
    } = engine.constants;
    const solved = engine.withModel(
      {
        numRows: faceCount + 2,
        numCols: eligible.length,
        sense: objectiveSense.maximize,
        colCost: eligible.map(({ slots, points }) =>
          anyPlay ? 0 : slots.length * 2048 + points,
        ),
        colLower: eligible.map(() => 0),
        colUpper: eligible.map(({ counts }) =>
          Math.min(
            ...counts.map(([face, count]) => Math.floor(supply[face] / count)),
          ),
        ),
        rowLower: [...required, minimum],
        rowUpper: [...supply, maximum],
        integrality: eligible.map(() => variableType.integer),
        matrix: {
          format: "csc",
          numRows: faceCount + 2,
          numCols: eligible.length,
          starts,
          indices,
          values,
        },
      },
      (model) => {
        model.options.set({ time_limit: seconds, output_flag: false });
        if (model.run().status === status.error) return {};
        if (model.getModelStatus() === modelStatus.infeasible)
          return { impossible: true };
        if (
          model.info.get("primal_solution_status") !== solutionStatus.feasible
        )
          return {};
        return { picked: model.getSolution().colValue };
      },
    );
    if (!solved.picked) return solved;
    const pool = Array.from({ length: faceCount + 1 }, () => []);
    for (const id of [...view.hand, ...table]) pool[tiles[id].face].push(id);
    const board = view.opened ? [] : [...view.board];
    for (const [index, { slots }] of eligible.entries()) {
      const value = solved.picked[index];
      const count = Math.round(value);
      if (
        !Number.isFinite(value) ||
        Math.abs(value - count) > 1e-5 ||
        count < 0 ||
        count > 2
      )
        return {};
      for (let i = 0; i < count; i++) {
        const group = slots.map((face) => pool[face].pop());
        if (group.includes(undefined)) return {};
        board.push(group);
      }
    }
    // An infeasible relaxed model proves no move exists. Its feasible results
    // still need to preserve each table joker and its legal reassignment.
    return { action: actionFor(view, board) };
  }

  function run(
    views,
    mode,
    done,
    host = globalThis,
    optimizer = null,
    progress = null,
  ) {
    let seat = 0;
    let iterator = search(views[seat]);
    let best = null;
    let value = -1;
    let started = false;
    let timer = null;
    const found = [];
    const exact = mode === "exact";
    const limit = exact
      ? Infinity
      : host.performance.now() + (mode === "hard" ? 550 : 150);
    if (!exact) best = fallback(views[0]);
    function slice() {
      progress?.();
      const until = Math.min(limit, host.performance.now() + 8);
      do {
        if (!started) {
          started = true;
          const direct = exact ? fallback(views[seat]) : best;
          if (exact && direct.type === "play") {
            if (advance(direct)) return;
            continue;
          }
          const optimized = optimizer
            ? optimize(
                optimizer,
                views[seat],
                exact ? 1.1 : mode === "hard" ? 0.35 : 0.08,
                exact,
              )
            : {};
          if (exact && (optimized.action || optimized.impossible)) {
            if (advance(optimized.action ?? null)) return;
            continue;
          }
          if (
            !exact &&
            optimized.action &&
            quality(views[0], optimized.action) > quality(views[0], best)
          )
            best = optimized.action;
          if (!exact && optimized.impossible) return done([best]);
        }
        const next = iterator.next();
        if (exact && (next.value || next.done)) {
          if (advance(next.value || null)) return;
        } else if (!exact) {
          if (next.done) return done([best]);
          if (next.value) {
            const rating = quality(views[0], next.value);
            if (rating > value) {
              const current = quality(views[0], best);
              if (rating > current) best = next.value;
              value = Math.max(rating, current);
            }
            if (value >= views[0].hand.length * 1000 || mode === "normal")
              return done([best]);
          }
        }
      } while (host.performance.now() < until);
      if (!exact && host.performance.now() >= limit) return done([best]);
      timer = host.setTimeout(slice, 0);
    }
    function advance(action) {
      found.push(action);
      seat++;
      if (seat === views.length) {
        done(found);
        return true;
      }
      iterator = search(views[seat]);
      started = false;
      return false;
    }
    timer = host.setTimeout(slice, 0);
    return () => host.clearTimeout(timer);
  }

  return Object.freeze({ fallback, search, quality, optimize, run });
})();
