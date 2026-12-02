"use strict";
WorkTimeApp.games.billiardsChallenges = (() => {
  const R = WorkTimeApp.games.billiardsRules;
  const levels = [
    {
      id: "eight-1",
      variant: "eight",
      limit: 1,
      pocket: 0,
      layout: [
        [0, 140, 164],
        [8, 62, 73],
      ],
    },
    {
      id: "eight-2",
      variant: "eight",
      limit: 1,
      pocket: 5,
      layout: [
        [0, 719, 203],
        [8, 747, 335],
        [10, 545, 180],
      ],
    },
    {
      id: "eight-3",
      variant: "eight",
      limit: 2,
      pocket: 3,
      layout: [
        [0, 292, 155],
        [1, 363, 58],
        [8, 91, 338],
        [10, 490, 249],
      ],
    },
    {
      id: "eight-4",
      variant: "eight",
      limit: 2,
      pocket: 2,
      layout: [
        [0, 392, 193],
        [2, 400, 73],
        [8, 767, 83],
        [10, 503, 252],
      ],
    },
    {
      id: "eight-5",
      variant: "eight",
      limit: 3,
      pocket: 0,
      layout: [
        [0, 317, 196],
        [3, 367, 306],
        [5, 731, 75],
        [8, 92, 52],
        [10, 551, 213],
      ],
    },
    {
      id: "eight-6",
      variant: "eight",
      limit: 4,
      pocket: 2,
      layout: [
        [0, 483, 229],
        [2, 416, 336],
        [4, 744, 305],
        [6, 76, 342],
        [8, 762, 79],
        [10, 489, 203],
      ],
    },
    {
      id: "nine-1",
      variant: "nine",
      limit: 1,
      pocket: null,
      layout: [
        [0, 674, 236],
        [9, 747, 331],
      ],
    },
    {
      id: "nine-2",
      variant: "nine",
      limit: 1,
      pocket: null,
      layout: [
        [0, 722, 200],
        [9, 766, 88],
      ],
    },
    {
      id: "nine-3",
      variant: "nine",
      limit: 1,
      pocket: null,
      layout: [
        [0, 562, 141],
        [1, 665, 80],
        [9, 712, 52],
      ],
    },
    {
      id: "nine-4",
      variant: "nine",
      limit: 3,
      pocket: null,
      layout: [
        [0, 231, 117],
        [7, 352, 60],
        [8, 692, 38],
        [9, 733, 308],
      ],
    },
    {
      id: "nine-5",
      variant: "nine",
      limit: 4,
      pocket: null,
      layout: [
        [0, 496, 150],
        [6, 432, 49],
        [7, 397, 308],
        [8, 706, 320],
        [9, 78, 336],
      ],
    },
    {
      id: "nine-6",
      variant: "nine",
      limit: 5,
      pocket: null,
      layout: [
        [0, 263, 268],
        [5, 370, 346],
        [6, 705, 353],
        [7, 84, 49],
        [8, 759, 74],
        [9, 57, 298],
      ],
    },
    {
      id: "snooker-1",
      variant: "snooker",
      limit: 1,
      pocket: null,
      layout: [
        [0, 207, 136],
        [21, 107, 70],
      ],
    },
    {
      id: "snooker-2",
      variant: "snooker",
      limit: 1,
      pocket: null,
      layout: [
        [0, 105, 180],
        [21, 41, 78],
      ],
    },
    {
      id: "snooker-3",
      variant: "snooker",
      limit: 2,
      pocket: null,
      layout: [
        [0, 330, 246],
        [20, 389, 355],
        [21, 750, 340],
      ],
    },
    {
      id: "snooker-4",
      variant: "snooker",
      limit: 3,
      pocket: null,
      layout: [
        [0, 364, 214],
        [19, 380, 335],
        [20, 705, 334],
        [21, 741, 100],
      ],
    },
    {
      id: "snooker-5",
      variant: "snooker",
      limit: 4,
      pocket: null,
      layout: [
        [0, 440, 169],
        [18, 435, 294],
        [19, 84, 355],
        [20, 707, 349],
        [21, 750, 99],
      ],
    },
    {
      id: "snooker-6",
      variant: "snooker",
      limit: 5,
      pocket: null,
      layout: [
        [0, 385, 187],
        [17, 413, 312],
        [18, 396, 102],
        [19, 742, 52],
        [20, 52, 309],
        [21, 733, 362],
      ],
    },
  ];
  const bankLayouts = [
    { cue: [291.102, 199.275], object: [300, 145], route: [0], pocket: 4 },
    { cue: [292.749, 90.48], object: [300, 145], route: [2], pocket: 1 },
    { cue: [354.659, 151.118], object: [300, 145], route: [4], pocket: 2 },
    { cue: [245.461, 197.897], object: [300, 205], route: [5], pocket: 3 },
    { cue: [313.009, 258.439], object: [300, 205], route: [0, 2], pocket: 0 },
    { cue: [493.569, 339.482], object: [540, 310], route: [5, 1], pocket: 3 },
  ];
  for (const [i, { cue, object, route, pocket }] of bankLayouts.entries()) {
    levels.push({
      id: "bank-" + (i + 1),
      category: "bank",
      variant: "nine",
      limit: 1,
      route,
      pocket,
      layout: [
        [0, ...cue],
        [9, ...object],
      ],
    });
  }
  function nextLevel(level) {
    const next = levels[levels.indexOf(level) + 1];
    return next?.category === level.category ? next : null;
  }
  function start(level) {
    const state = R.create(level.variant, "duel");
    state.balls = level.layout.map(([id, x, y]) => ({ id, x, y }));
    state.opening = false;
    state.hand = "";
    if (level.variant === "eight") state.groups = [1, 2];
    if (level.variant === "snooker") state.stage = "clear";
    return { id: level.id, used: 0, state };
  }
  function finish(attempt, sim, choice) {
    const level = levels.find((l) => l.id === attempt.id);
    if (level.route) {
      const { banks, drops, first } = sim.log;
      attempt.bankShot = {
        scratch: drops.some((d) => d.id === 0),
        hit: first === 9,
        pocket: drops.find((d) => d.id === 9)?.pocket ?? -1,
        rails: banks.filter((b) => b.id === 9).map((b) => b.rail),
      };
    }
    R.finish(attempt.state, sim, choice);
    attempt.used++;
  }
  function bankVerdict(level, shot) {
    if (shot.scratch) return { key: "scratch" };
    if (!shot.hit) return { key: "contact" };
    if (shot.pocket >= 0 && shot.pocket !== level.pocket)
      return { key: "bankWrongPocket" };
    for (const [i, rail] of shot.rails.entries()) {
      if (i >= level.route.length) return { key: "bankExtra" };
      if (rail !== level.route[i])
        return { key: "bankWrongRail", actual: rail, expected: level.route[i] };
    }
    if (shot.rails.length < level.route.length) return { key: "bankMissing" };
    return { key: shot.pocket === level.pocket ? "solved" : "bankMiss" };
  }
  function outcome(attempt) {
    const { state, used, id } = attempt;
    if (attempt.bankShot)
      return bankVerdict(
        levels.find((l) => l.id === id),
        attempt.bankShot,
      ).key;
    if (state.reason) return state.reason;
    if (state.winner === 0) return "solved";
    if (state.turn !== 0 || state.winner !== null) return "lostTurn";
    if (used >= levels.find((level) => level.id === id).limit)
      return "outOfShots";
    return "";
  }
  function restore(data) {
    if (
      !data ||
      typeof data.active !== "boolean" ||
      !data.best ||
      typeof data.best !== "object" ||
      Array.isArray(data.best)
    )
      return null;
    const best = {};
    for (const [id, n] of Object.entries(data.best)) {
      const level = levels.find((l) => l.id === id);
      if (!level || !Number.isInteger(n) || n < 1 || n > level.limit)
        return null;
      best[id] = n;
    }
    let attempt = null;
    if (data.attempt) {
      const { id, used } = data.attempt,
        level = levels.find((l) => l.id === id);
      const state = R.restore(data.attempt.state);
      if (
        !level ||
        !state ||
        state.variant !== level.variant ||
        state.mode !== "duel" ||
        state.opening ||
        !Number.isInteger(used) ||
        used < 0 ||
        used > level.limit
      )
        return null;
      attempt = { id, used, state };
      if (level.route && used) {
        const shot = data.attempt.bankShot;
        if (
          !shot ||
          typeof shot.scratch !== "boolean" ||
          typeof shot.hit !== "boolean" ||
          !Number.isInteger(shot.pocket) ||
          shot.pocket < -1 ||
          shot.pocket > 5 ||
          !Array.isArray(shot.rails) ||
          !shot.rails.every((i) => Number.isInteger(i) && i >= 0 && i < 6)
        )
          return null;
        attempt.bankShot = {
          scratch: shot.scratch,
          hit: shot.hit,
          pocket: shot.pocket,
          rails: [...shot.rails],
        };
      }
    }
    if (data.active && !attempt) return null;
    return { active: data.active, best, attempt };
  }
  return { levels, start, finish, outcome, bankVerdict, nextLevel, restore };
})();
