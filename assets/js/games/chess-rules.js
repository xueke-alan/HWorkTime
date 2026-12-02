"use strict";

WorkTimeApp.games.chessRules = (() => {
  const levels = {
    easy: { skill: 0, depth: 3 },
    normal: { skill: 4, depth: 8 },
    hard: { skill: 12, depth: 13 },
  };
  const files = "abcdefgh";
  function squareAt(index, human) {
    const p = human === 2 ? 63 - index : index;
    return files[p % 8] + (8 - Math.floor(p / 8));
  }
  function outcome(game, human) {
    if (game.isCheckmate()) {
      const winner = game.turn() === "w" ? 2 : 1;
      return {
        status: winner === human ? "won" : "lost",
        reason: "mate",
        winner,
      };
    }
    const reason = game.isStalemate()
      ? "stalemate"
      : game.isInsufficientMaterial()
        ? "material"
        : game.isThreefoldRepetition()
          ? "repetition"
          : game.isDrawByFiftyMoves()
            ? "fifty"
            : null;
    return { status: reason ? "draw" : "playing", reason, winner: 0 };
  }
  function create() {
    return {
      game: new WorkTimeApp.games.chessLibrary.Chess(),
      captures: [],
      status: "playing",
      winner: 0,
      reason: null,
    };
  }
  function play(state, uci, human) {
    if (
      state.status !== "playing" ||
      typeof uci !== "string" ||
      !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)
    )
      return false;
    const move = state.game
      .moves({ square: uci.slice(0, 2), verbose: true })
      .find((m) => m.lan === uci);
    if (!move) return false;
    state.game.move(move);
    if (move.captured)
      state.captures.push({
        color: move.color === "w" ? "b" : "w",
        type: move.captured,
      });
    Object.assign(state, outcome(state.game, human));
    return true;
  }
  function restoreMatch(match) {
    if (
      !match ||
      ![1, 2].includes(match.human) ||
      !Object.hasOwn(levels, match.difficulty) ||
      !Number.isInteger(match.undosRemaining) ||
      match.undosRemaining < 0 ||
      match.undosRemaining > 4 ||
      !Array.isArray(match.path) ||
      match.path.length > 20000
    )
      return null;
    const state = create();
    return match.path.every((move) => play(state, move, match.human))
      ? state
      : null;
  }
  function undoLength(match) {
    if (!match?.undosRemaining) return -1;
    const n = match.path.length;
    const firstHumanPly = match.human - 1;
    if (n <= firstHumanPly) return -1;
    const lastPlyWasHuman = (n - 1) % 2 === firstHumanPly;
    return n - (lastPlyWasHuman ? 1 : 2);
  }
  return { levels, squareAt, outcome, create, play, restoreMatch, undoLength };
})();
