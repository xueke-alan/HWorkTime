"use strict";
WorkTimeApp.games.tetrisAI = (() => {
  const rules = WorkTimeApp.games.tetrisRules;
  const beamWidth = 16;
  const actions = ["left", "right", "cw", "ccw"];

  function evaluate(board) {
    const heights = Array(rules.width).fill(0);
    let key = "",
      holes = 0,
      cover = 0,
      total = 0,
      roughness = 0;
    for (let y = 0; y < board.length; y++) {
      let mask = 0;
      for (let x = 0; x < heights.length; x++) {
        if (board[y][x]) {
          mask |= 1 << x;
          if (!heights[x]) heights[x] = rules.height - y;
        } else if (heights[x]) {
          holes++;
          cover += heights[x] - (rules.height - y);
        }
      }
      key += String.fromCharCode(mask);
    }
    for (let x = 0; x < heights.length; x++) {
      total += heights[x];
      if (x) roughness += Math.abs(heights[x] - heights[x - 1]);
    }
    const peak = Math.max(...heights);
    const danger = Math.max(0, peak - 11);
    return {
      key,
      value:
        -11 * holes -
        1.4 * cover -
        0.55 * total -
        0.9 * roughness -
        1.5 * peak -
        2 * danger * danger,
    };
  }

  function retain(beam, candidate) {
    if (beam.length === beamWidth && candidate.value <= beam.at(-1).value)
      return;
    const same = beam.findIndex((node) => node.key === candidate.key);
    if (same >= 0) {
      if (beam[same].value >= candidate.value) return;
      beam.splice(same, 1);
    }
    const index = beam.findIndex((node) => node.value < candidate.value);
    beam.splice(index < 0 ? beam.length : index, 0, candidate);
    if (beam.length > beamWidth) beam.pop();
  }

  // Breadth-first traversal gives each reachable pose its shortest input path.
  function* poses(board, start) {
    const encode = (p) => ((p.y + 4) * 16 + p.x + 4) * 4 + p.turn;
    const queue = [{ piece: start, path: [] }];
    const visited = new Set([encode(start)]);
    for (let i = 0; i < queue.length; i++) {
      const { piece, path } = queue[i];
      yield queue[i];
      for (const action of actions) {
        const moved = rules.shifted(board, piece, action);
        if (!moved) continue;
        const key = encode(moved);
        if (visited.has(key)) continue;
        visited.add(key);
        queue.push({ piece: moved, path: [...path, action] });
      }
    }
  }

  // The caller can suspend this iterator between small batches. No live bag or RNG is used.
  function* search(state, depth = 4) {
    const pieces = [state.piece.type, ...state.queue.slice(0, 3)].slice(
      0,
      depth,
    );
    let beam = [{ board: state.board, reward: 0, first: null }];
    let best = ["hard"],
      work = 0;
    for (let ply = 0; ply < pieces.length; ply++) {
      const next = [];
      const start = ply ? rules.spawnPiece(pieces[ply]) : state.piece;
      const following = pieces[ply + 1] && rules.spawnPiece(pieces[ply + 1]);
      for (const parent of beam) {
        if (!rules.fits(parent.board, start)) continue;
        const landings = new Set();
        for (const { piece, path } of poses(parent.board, start)) {
          if (++work % 8 === 0) yield;
          const landed = rules.landing({ board: parent.board, piece });
          const occupied = rules
            .cells(landed)
            .map(([x, y]) => y * rules.width + x);
          const placement = occupied.sort((a, b) => a - b).join(",");
          if (landings.has(placement)) continue;
          landings.add(placement);
          const placed = rules.place(parent.board, landed);
          if (following && !rules.fits(placed.board, following)) continue;
          const { key, value } = evaluate(placed.board);
          const reward =
            parent.reward + [0, 2, 6, 10, 16][placed.rows.length] * 0.9 ** ply;
          retain(next, {
            key,
            board: placed.board,
            reward,
            value: value + reward,
            first: parent.first || [...path, "hard"],
          });
        }
      }
      if (!next.length) break;
      beam = next;
      best = next[0].first;
    }
    return best;
  }
  return { search };
})();
