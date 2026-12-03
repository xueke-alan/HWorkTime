"use strict";
/** Fixed-step winch, expedition economy and original chamber layouts. */
WorkTimeApp.games.mineSurveyRules = (() => {
  const width = 640;
  const height = 400;
  const ticksPerSecond = 120;
  const stepTime = 1 / ticksPerSecond;
  const rest = 24;
  const castBufferTicks = 12;
  const swingLimit = 1.12;
  const clawStroke = 2.4;
  const jawPath = (gap, side) => [
    [0, -5],
    [side * gap, 2],
    [side * (gap + 1), 7],
    [side * 4, 13],
  ];
  const heavyLoad = (material) =>
    material === "stone" || material === "cluster";
  const stoneShape = [
    [-1, 0],
    [-0.65, -0.71],
    [0.39, -0.89],
    [0.99, -0.24],
    [0.72, 0.67],
    [-0.48, 0.88],
  ];
  const amberShape = [
    [-1, 0],
    [-0.48, -0.77],
    [0.53, -0.86],
    [1, -0.15],
    [0.49, 0.72],
    [-0.45, 0.82],
  ];
  const materials = {
    amber: { radius: 13, reelSpeed: 369, value: 95, shape: amberShape },
    cluster: { radius: 26, reelSpeed: 85, value: 440, shape: amberShape },
    jade: {
      radius: 18,
      reelSpeed: 274,
      value: 155,
      shape: [
        [-1, -0.36],
        [0.26, -0.86],
        [1, 0.04],
        [0.47, 0.8],
        [-0.65, 0.76],
      ],
    },
    violet: {
      radius: 13,
      reelSpeed: 381,
      value: 245,
      shape: [
        [0, -1],
        [0.87, -0.07],
        [0.08, 1],
        [-0.87, 0.17],
      ],
    },
    stone: { radius: 26, reelSpeed: 55, value: 22, shape: stoneShape },
    geode: { radius: 20, reelSpeed: 236, value: 0, shape: stoneShape },
    cart: {
      radius: 21,
      reelSpeed: 224,
      value: 235,
      shape: [
        [-1, -0.54],
        [1, -0.54],
        [0.79, 0.63],
        [-0.79, 0.63],
      ],
    },
    sampleBox: {
      radius: 20,
      reelSpeed: 190,
      value: 130,
      shape: [
        [-0.94, -0.58],
        [-0.68, -0.75],
        [0.73, -0.75],
        [0.94, -0.48],
        [0.94, 0.67],
        [-0.94, 0.67],
      ],
    },
  };
  const supplies = {
    release: { price: 85, max: 3 },
    oil: { price: 155, max: 1 },
    assay: { price: 130, max: 1 },
    reserve: { price: 175, max: 1 },
    core: { price: 145, max: 1 },
    brake: { price: 125, max: 1 },
  };
  const chambers = [
    {
      name: "terrace",
      origin: 320,
      seconds: 55,
      goal: 550,
      deposits: [
        ["amber", 208, 156],
        ["amber", 405, 146],
        ["jade", 147, 224],
        ["amber", 495, 244],
        ["cluster", 337, 281],
        ["violet", 253, 330],
        ["stone", 431, 310],
      ],
    },
    {
      name: "fault",
      origin: 312,
      seconds: 55,
      goal: 1330,
      deposits: [
        ["stone", 284, 158],
        ["violet", 251, 275],
        ["stone", 386, 169],
        ["cluster", 453, 281],
        ["amber", 413, 124],
        ["jade", 128, 236],
        ["amber", 528, 236],
        ["jade", 363, 328],
        ["amber", 208, 340],
      ],
    },
    {
      name: "gallery",
      origin: 350,
      seconds: 43,
      goal: 2490,
      deposits: [
        ["amber", 243, 160],
        ["jade", 535, 245],
        ["stone", 379, 140],
        ["amber", 171, 210],
        ["cluster", 167, 322],
        ["violet", 452, 340],
        ["geode", 323, 264],
        ["stone", 268, 177],
        ["jade", 491, 168],
      ],
    },
    {
      name: "rail",
      origin: 306,
      seconds: 41,
      goal: 3820,
      deposits: [
        ["amber", 193, 150],
        ["amber", 423, 249],
        ["cart", 309, 203, 99],
        ["stone", 220, 223],
        ["violet", 299, 338],
        ["cluster", 465, 321],
        ["amber", 115, 252],
        ["geode", 377, 282],
        ["jade", 528, 259],
      ],
    },
    {
      name: "terraces",
      origin: 270,
      seconds: 40,
      goal: 5230,
      deposits: [
        ["stone", 340, 133],
        ["amber", 186, 125],
        ["cart", 367, 234, 118],
        ["violet", 486, 302],
        ["jade", 109, 209],
        ["violet", 139, 333],
        ["geode", 226, 296],
        ["stone", 563, 342],
        ["jade", 330, 347],
        ["cluster", 455, 362],
      ],
    },
    {
      name: "geodes",
      origin: 376,
      seconds: 40,
      goal: 6760,
      deposits: [
        ["geode", 342, 156],
        ["stone", 462, 188],
        ["jade", 271, 166],
        ["geode", 174, 249],
        ["jade", 552, 251],
        ["amber", 212, 312],
        ["geode", 416, 304],
        ["cluster", 487, 345],
        ["stone", 272, 345],
        ["jade", 335, 347],
        ["violet", 563, 339],
      ],
    },
    {
      name: "crossing",
      origin: 322,
      seconds: 36,
      goal: 8540,
      deposits: [
        ["jade", 203, 166],
        ["amber", 448, 160],
        ["cart", 219, 227, 79],
        ["cart", 428, 253, 77],
        ["stone", 308, 206],
        ["cluster", 143, 323],
        ["stone", 245, 299],
        ["violet", 380, 336],
        ["geode", 476, 337],
        ["cluster", 532, 302],
        ["jade", 86, 259],
      ],
    },
    {
      name: "deep",
      origin: 336,
      seconds: 38,
      goal: 10440,
      deposits: [
        ["amber", 241, 135],
        ["stone", 391, 143],
        ["violet", 488, 203],
        ["cart", 273, 230, 104],
        ["stone", 179, 255],
        ["cluster", 134, 330],
        ["jade", 281, 291],
        ["violet", 363, 267],
        ["cluster", 481, 330],
        ["violet", 525, 316],
        ["violet", 530, 179],
        ["violet", 219, 344],
      ],
    },
    {
      name: "vault",
      origin: 302,
      seconds: 42,
      goal: 13120,
      deposits: [
        ["violet", 128, 244],
        ["amber", 193, 145],
        ["stone", 273, 159],
        ["cluster", 477, 230],
        ["cart", 349, 222, 124, 1.3, 0.5],
        ["sampleBox", 163, 285],
        ["stone", 269, 287],
        ["violet", 343, 356],
        ["cluster", 85, 348],
        ["jade", 413, 264],
        ["violet", 325, 305],
        ["violet", 463, 328],
        ["cluster", 531, 333],
        ["violet", 570, 280],
        ["jade", 206, 345],
      ],
    },
  ];

  const crossingCartRecovery = ["cluster", 467, 340];
  const alternateLayouts = {
    gallery: [
      // One shallow rock blocks the left violet. The other rock is off the deep right route.
      {
        origin: 316,
        seconds: 41,
        deposits: [
          ["amber", 219, 142],
          ["amber", 448, 150],
          ["stone", 269, 181],
          ["violet", 212, 322],
          ["violet", 474, 340],
          ["geode", 338, 256],
          ["jade", 118, 239],
          ["geode", 544, 317],
          ["amber", 364, 347],
          ["stone", 589, 353],
          ["amber", 297, 274],
        ],
      },
      // The far-edge rocks sit off the direct routes to the valuable seams.
      {
        origin: 367,
        seconds: 41,
        deposits: [
          ["stone", 589, 328],
          ["geode", 444, 326],
          ["amber", 309, 181],
          ["cluster", 564, 358],
          ["amber", 207, 260],
          ["violet", 171, 302],
          ["violet", 352, 353],
          ["stone", 132, 290],
          ["stone", 258, 352],
        ],
      },
    ],
    rail: [
      // The high track crosses the entrance to two deep deposits on the left.
      {
        origin: 288,
        deposits: [
          ["amber", 220, 139],
          ["cart", 247, 186, 79, 0.69],
          ["stone", 323, 207],
          ["amber", 148, 314],
          ["violet", 213, 350],
          ["jade", 411, 202],
          ["geode", 398, 337],
          ["violet", 470, 300],
          ["jade", 546, 293],
          ["geode", 291, 335],
        ],
      },
      // The low track sweeps underneath two exposed upper seams.
      {
        origin: 357,
        deposits: [
          ["jade", 281, 151],
          ["amber", 453, 170],
          ["stone", 394, 237],
          ["violet", 178, 267],
          ["cart", 499, 218, 81, 1.31],
          ["geode", 261, 283],
          ["cart", 430, 328, 108, 0.69],
          ["jade", 541, 363],
          ["jade", 149, 347],
        ],
      },
    ],
    terraces: [
      // One rock opens the left violet seam; the right cluster lies underneath the track.
      {
        origin: 300,
        deposits: [
          ["amber", 214, 141],
          ["jade", 384, 263],
          ["stone", 238, 193],
          ["cart", 360, 235, 87, 1.11],
          ["amber", 141, 237],
          ["violet", 166, 347],
          ["amber", 326, 335],
          ["jade", 410, 297],
          ["cluster", 522, 350],
          ["stone", 575, 342],
        ],
      },
      // The shallow right rock opens a cluster; the other rock has no nearby reward.
      {
        origin: 363,
        deposits: [
          ["amber", 486, 153],
          ["stone", 432, 181],
          ["cluster", 516, 331],
          ["cart", 236, 236, 90, 0.75],
          ["jade", 148, 209],
          ["violet", 151, 347],
          ["geode", 318, 270],
          ["stone", 596, 356],
          ["geode", 568, 262],
          ["geode", 433, 340],
        ],
      },
    ],
    geodes: [
      // The shallow box can supply a pin for clearing the left violet vein.
      {
        origin: 320,
        deposits: [
          ["sampleBox", 291, 148],
          ["stone", 252, 181],
          ["geode", 105, 286],
          ["jade", 122, 239],
          ["violet", 453, 235],
          ["amber", 484, 283],
          ["geode", 309, 316],
          ["violet", 477, 333],
          ["jade", 379, 352],
          ["violet", 169, 329],
          ["amber", 449, 358],
        ],
      },
      // Take two exposed geodes or bypass the right-hand barrier for a violet.
      {
        origin: 288,
        deposits: [
          ["jade", 223, 154],
          ["geode", 390, 151],
          ["geode", 143, 227],
          ["stone", 366, 206],
          ["violet", 450, 348],
          ["amber", 472, 228],
          ["cluster", 502, 313],
          ["geode", 327, 296],
          ["stone", 260, 347],
          ["amber", 181, 352],
          ["violet", 94, 300],
        ],
      },
    ],
    crossing: [
      // Dropping the right rock can leave time to catch the violet below the lower rail.
      {
        origin: 340,
        deposits: [
          ["jade", 257, 255],
          ["amber", 458, 161],
          ["cart", 330, 194, 87, 0.71],
          ["stone", 443, 225],
          ["violet", 483, 308],
          ["cart", 376, 264, 111, 1.17],
          ["jade", 163, 309],
          ["violet", 273, 324],
          ["jade", 111, 248],
          ["geode", 379, 354],
          ["cluster", 478, 355],
        ],
      },
      // Both carts can cross the right amber lane at different times.
      {
        origin: 301,
        releaseCartTarget: crossingCartRecovery,
        deposits: [
          ["amber", 208, 153],
          ["amber", 399, 147],
          ["cart", 292, 211, 112, 1.08],
          ["stone", 309, 221],
          ["cart", 445, 263, 90, 0.66],
          ["cluster", 169, 321],
          ["violet", 321, 351],
          ["jade", 90, 281],
          ["violet", 510, 337],
          crossingCartRecovery,
          ["stone", 232, 288],
        ],
      },
    ],
    deep: [
      // The shallow right violet can finish the quota; the outer heavy seams take longer.
      {
        origin: 332,
        seconds: 41,
        deposits: [
          ["amber", 267, 150],
          ["stone", 382, 164],
          ["geode", 446, 265],
          ["cart", 327, 225, 100, 1.2],
          ["violet", 518, 180],
          ["amber", 195, 241],
          ["violet", 127, 309],
          ["jade", 257, 297],
          ["geode", 192, 356],
          ["violet", 348, 334],
          ["cluster", 92, 343],
          ["cluster", 526, 310],
        ],
      },
      // The deep geodes sit on either side of a stone screen.
      {
        origin: 342,
        deposits: [
          ["amber", 415, 144],
          ["jade", 277, 155],
          ["cart", 445, 227, 83, 0.72],
          ["jade", 157, 221],
          ["stone", 319, 209],
          ["geode", 302, 327],
          ["stone", 464, 284],
          ["violet", 546, 354],
          ["cluster", 167, 334],
          ["jade", 226, 273],
          ["violet", 480, 178],
          ["cluster", 466, 348],
        ],
      },
    ],
    vault: [
      // The high rail crosses the quick seams. The outer-left heavy seam bypasses it.
      {
        origin: 328,
        deposits: [
          ["amber", 121, 179],
          ["jade", 414, 147],
          ["cart", 355, 195, 94, 1, 1],
          ["stone", 355, 249],
          ["sampleBox", 226, 250],
          ["violet", 174, 304],
          ["jade", 519, 227],
          ["violet", 516, 303],
          ["cluster", 99, 345],
          ["cluster", 430, 331],
          ["violet", 287, 293],
          ["violet", 568, 360],
          ["violet", 190, 367],
          ["jade", 548, 260],
          ["violet", 78, 236],
          ["violet", 271, 244],
        ],
      },
      // Time a shot through the right rail, or haul the exposed heavy ore from the left.
      {
        origin: 354,
        deposits: [
          ["jade", 279, 140],
          ["amber", 187, 153],
          ["stone", 343, 166],
          ["cart", 432, 229, 102, 1, 0.5],
          ["sampleBox", 213, 278],
          ["stone", 298, 266],
          ["cluster", 40, 330],
          ["cluster", 257, 337],
          ["cluster", 371, 340],
          ["jade", 410, 307],
          ["violet", 471, 315],
          ["violet", 488, 283],
          ["cluster", 505, 360],
          ["violet", 580, 360],
        ],
      },
    ],
  };

  const shopUpgrades = ["oil", "assay", "reserve", "brake", "core"];
  const priceTiers = [0.85, 1, 1.2];
  const coreReward = 150;
  const coreLoads = 2;
  const brakeSeconds = 3;
  const sampleRewards = [
    { value: materials.sampleBox.value, pin: false },
    { value: 305, pin: false },
    { value: materials.sampleBox.value, pin: true },
  ];
  const pick = (items, random) => items[Math.floor(random() * items.length)];
  const cartX = (deposit, time) =>
    deposit.center +
    deposit.travel * Math.sin(time * deposit.pace + deposit.offset);

  function seededRandom(seed) {
    const random = () => {
      random.seed = (Math.imul(random.seed, 1664525) + 1013904223) >>> 0;
      return random.seed / 0x100000000;
    };
    random.seed = seed;
    return random;
  }

  function create(seed = Math.floor(Math.random() * 0x100000000)) {
    const random = typeof seed === "function" ? seed : seededRandom(seed);
    const state = {
      chamber: 0,
      balance: 0,
      reached: 0,
      stock: { release: 0, oil: 0, assay: 0, reserve: 0, core: 0, brake: 0 },
      effects: {},
      random,
      layouts: chambers.map(({ name }) => {
        const alternates = alternateLayouts[name];
        return alternates ? Math.floor(random() * (alternates.length + 1)) : 0;
      }),
      event: null,
    };
    loadChamber(state);
    return state;
  }

  function layoutFor(state, chamber) {
    const config = chambers[chamber];
    const layout = state.layouts[chamber];
    return layout === 0 ? config : alternateLayouts[config.name][layout - 1];
  }

  function loadChamber(state) {
    const config = chambers[state.chamber];
    const {
      origin,
      deposits,
      seconds = config.seconds,
    } = layoutFor(state, state.chamber);
    const { oil, assay, reserve, core } = state.stock;
    state.chamberSeed = state.random.seed;
    Object.assign(state, {
      name: config.name,
      goal: config.goal,
      nextGoal: chambers[state.chamber + 1]?.goal,
      offers: [],
      intel: null,
      opening: state.balance,
      gained: 0,
      spent: 0,
      result: null,
      ticks: 0,
      cartTicks: 0,
      brakeTicks: 0,
      remaining: (seconds + reserve * 9) * ticksPerSecond,
      origin: { x: origin, y: 61 },
      phase: "ready",
      angle: -0.72,
      direction: 1,
      length: rest,
      queuedCast: false,
      emptyReturnTick: null,
      held: null,
      effects: { oil, assay, reserve, core: core * coreLoads },
      event: null,
      deposits: deposits.map(
        ([material, x, y, travel, pace = 0.91, offset], index) => {
          const phase = offset ?? index * 1.7;
          const reward =
            material === "sampleBox" ? pick(sampleRewards, state.random) : null;
          return {
            ...materials[material],
            material,
            x: x + (travel ?? 0) * Math.sin(phase),
            y,
            center: x,
            travel,
            pace,
            offset: phase,
            value:
              reward?.value ??
              (material === "geode"
                ? pick([110, 195, 320], state.random)
                : materials[material].value),
            pin: reward?.pin ?? false,
          };
        },
      ),
    });
    state.stock.oil =
      state.stock.assay =
      state.stock.reserve =
      state.stock.core =
        0;
  }

  function checkpoint(state) {
    const {
      phase,
      chamber,
      balance,
      opening,
      gained,
      spent,
      ticks,
      remaining,
    } = state;
    if (!["ready", "cleared", "shop"].includes(phase)) return null;
    const seed = {
      ready: state.chamberSeed,
      cleared: state.random.seed,
      shop: state.marketSeed,
    }[phase];
    if (seed === undefined) return null;
    const stock = { ...state.stock };
    if (phase === "ready") {
      const { oil, assay, reserve, core } = state.effects;
      Object.assign(stock, { oil, assay, reserve, core: core / coreLoads });
    }
    return {
      phase,
      chamber,
      balance,
      opening,
      gained,
      spent,
      ticks,
      remaining,
      seed,
      stock,
      layouts: [...state.layouts],
      reason: state.result?.reason ?? null,
    };
  }

  const nonnegative = (value) => Number.isSafeInteger(value) && value >= 0;

  function normalizeProfile(profile) {
    if (profile?.version !== 1 || !nonnegative(profile.best)) return null;
    const save = profile.checkpoint;
    if (save === null)
      return { version: 1, best: profile.best, checkpoint: null };
    if (!save || !["ready", "cleared", "shop"].includes(save.phase))
      return null;
    const {
      phase,
      chamber,
      balance,
      opening,
      gained,
      spent,
      ticks,
      remaining,
      seed,
      stock,
      layouts,
      reason,
    } = save;
    if (
      ![chamber, balance, opening, gained, spent, ticks, remaining, seed].every(
        nonnegative,
      ) ||
      chamber >= chambers.length ||
      seed > 0xffffffff ||
      !Number.isSafeInteger(opening + gained) ||
      opening + gained - spent !== balance ||
      !Array.isArray(layouts) ||
      layouts.length !== chambers.length ||
      !chambers.every(
        ({ name }, index) =>
          nonnegative(layouts[index]) &&
          layouts[index] <= (alternateLayouts[name]?.length ?? 0),
      ) ||
      !stock ||
      !Object.entries(supplies).every(
        ([id, { max }]) => nonnegative(stock[id]) && stock[id] <= max,
      )
    )
      return null;
    const config = chambers[chamber];
    const layout = layoutFor({ layouts }, chamber);
    const duration =
      ((layout.seconds ?? config.seconds) + stock.reserve * 9) * ticksPerSecond;
    if (phase === "ready") {
      if (reason !== null || gained || spent || ticks || remaining !== duration)
        return null;
    } else if (
      chamber === chambers.length - 1 ||
      opening + gained < config.goal ||
      (phase === "cleared" && spent !== 0) ||
      !["expired", "empty", "left"].includes(reason) ||
      ticks + remaining >
        ((layout.seconds ?? config.seconds) + 9) * ticksPerSecond ||
      (reason === "expired") !== (remaining === 0)
    )
      return null;
    return {
      version: 1,
      best: profile.best,
      checkpoint: {
        phase,
        chamber,
        balance,
        opening,
        gained,
        spent,
        ticks,
        remaining,
        seed,
        stock: Object.fromEntries(
          Object.keys(supplies).map((id) => [id, stock[id]]),
        ),
        layouts: [...layouts],
        reason,
      },
    };
  }

  function restoreCheckpoint(save) {
    const state = {
      chamber: save.chamber,
      balance: save.balance,
      stock: { ...save.stock },
      layouts: [...save.layouts],
      reached: save.chamber,
      random: seededRandom(save.seed),
    };
    loadChamber(state);
    if (save.phase === "ready") return state;
    Object.assign(state, {
      phase: "cleared",
      stock: { ...save.stock },
      reached: state.chamber + 1,
      deposits: [],
      ticks: save.ticks,
      remaining: save.remaining,
      opening: save.opening,
      gained: save.gained,
      spent: save.spent,
      result: Object.freeze({
        reason: save.reason,
        success: true,
        opening: save.opening,
        gained: save.gained,
        balance: save.opening + save.gained,
        goal: state.goal,
      }),
    });
    state.random.seed = save.seed;
    if (save.phase === "shop") advance(state);
    return state;
  }

  function tip({ origin, angle, length }, distance = length) {
    return {
      x: origin.x + Math.sin(angle) * distance,
      y: origin.y + Math.cos(angle) * distance,
    };
  }

  function contact(from, to, deposit, previousX, jaws) {
    if (
      Math.min(from.x - previousX, to.x - deposit.x) > deposit.radius + 15 ||
      Math.max(from.x - previousX, to.x - deposit.x) < -deposit.radius - 15 ||
      Math.min(from.y, to.y) > deposit.y + deposit.radius + 15 ||
      Math.max(from.y, to.y) < deposit.y - deposit.radius - 15
    )
      return null;
    const x = from.x - previousX;
    const y = from.y - deposit.y;
    const dx = to.x - deposit.x - x;
    const dy = to.y - from.y;
    let first = null;
    for (let jaw = 0; jaw < jaws.length; jaw++) {
      const path = jaws[jaw];
      for (let segment = 1; segment < path.length; segment++) {
        const a = path[segment - 1];
        const b = path[segment];
        const fraction = sweepProng(x, y, dx, dy, a, b, deposit);
        if (fraction === Infinity || (first && fraction >= first.fraction))
          continue;
        const sx = b[0] - a[0];
        const sy = b[1] - a[1];
        const along = Math.max(
          0,
          Math.min(
            1,
            -(
              (x + dx * fraction + a[0]) * sx +
              (y + dy * fraction + a[1]) * sy
            ) /
              (sx * sx + sy * sy),
          ),
        );
        first = {
          fraction,
          gripX: a[0] + sx * along,
          gripY: a[1] + sy * along,
          jawSide: jaw === 0 ? -1 : 1,
        };
      }
    }
    return first;
  }

  // Sweep each drawn prong against the convex mineral silhouette, in the mineral's frame.
  function sweepProng(x, y, dx, dy, a, b, { shape, radius }) {
    let near = 0;
    let far = 1;
    for (let axis = 0; axis <= shape.length; axis++) {
      const [ax, ay] = axis === shape.length ? a : shape[axis];
      const [bx, by] =
        axis === shape.length ? b : shape[(axis + 1) % shape.length];
      const nx = ay - by;
      const ny = bx - ax;
      let low = Infinity;
      let high = -Infinity;
      for (const [sx, sy] of shape) {
        const projection = (sx * nx + sy * ny) * radius;
        low = Math.min(low, projection);
        high = Math.max(high, projection);
      }
      const padding = (clawStroke / 2) * Math.hypot(nx, ny);
      const start = (x + a[0]) * nx + (y + a[1]) * ny;
      const end = (x + b[0]) * nx + (y + b[1]) * ny;
      const gapLow = low - padding - Math.max(start, end);
      const gapHigh = high + padding - Math.min(start, end);
      const speed = dx * nx + dy * ny;
      if (Math.abs(speed) < 1e-9) {
        if (gapLow > 0 || gapHigh < 0) return Infinity;
        continue;
      }
      const enter = gapLow / speed;
      const exit = gapHigh / speed;
      near = Math.max(near, Math.min(enter, exit));
      far = Math.min(far, Math.max(enter, exit));
      if (near > far) return Infinity;
    }
    return near;
  }

  function reach({ origin, angle }) {
    const side = angle < 0 ? origin.x - 12 : width - 12 - origin.x;
    return Math.min(
      side / Math.abs(Math.sin(angle)),
      (height - 12 - origin.y) / Math.cos(angle),
    );
  }

  function castJaws(angle) {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    return [-1, 1].map((side) =>
      jawPath(8, side).map(([x, y]) => [x * cos + y * sin, y * cos - x * sin]),
    );
  }

  const laneSide = (angle) =>
    Math.abs(angle) <= 0.25 ? "center" : angle < 0 ? "left" : "right";

  function shallowRockRoutes(layout, prioritizeQuick = false) {
    const origin = { x: layout.origin, y: 61 };
    // Report static approach lanes; a cart can interrupt an otherwise clear shot.
    const deposits = layout.deposits
      .filter(([material]) => material !== "cart")
      .map(([material, x, y]) => ({ ...materials[material], material, x, y }));
    const targets = deposits
      .filter(({ material }) => material === "cluster" || material === "violet")
      .sort((a, b) =>
        prioritizeQuick ? b.reelSpeed - a.reelSpeed : b.value - a.value,
      );
    const routes = [];
    const counted = new Set();
    for (const target of targets) {
      const angle = Math.atan2(target.x - origin.x, target.y - origin.y);
      if (Math.abs(angle) > swingLimit) continue;
      const pose = { origin, angle };
      const from = tip(pose, rest);
      const to = tip(pose, reach(pose));
      const jaws = castJaws(angle);
      const hits = [];
      for (const deposit of deposits) {
        const hit = contact(from, to, deposit, deposit.x, jaws);
        if (hit) hits.push({ deposit, fraction: hit.fraction });
      }
      hits.sort((a, b) => a.fraction - b.fraction);
      const rock = hits[0]?.deposit;
      if (
        rock?.material !== "stone" ||
        rock.y > 230 ||
        hits[1]?.deposit !== target ||
        counted.has(rock)
      )
        continue;
      routes.push({ material: target.material, sector: laneSide(angle) });
      counted.add(rock);
    }
    return routes;
  }

  function brakeRoutes(layout) {
    const origin = { x: layout.origin, y: 61 };
    const fixed = [];
    const carts = [];
    for (const [material, x, y, travel] of layout.deposits) {
      const deposit = { ...materials[material], material, x, y, travel };
      (travel ? carts : fixed).push(deposit);
    }
    const targets = fixed
      .filter(({ material }) => material === "cluster" || material === "violet")
      .sort((a, b) => b.value - a.value);
    const routes = [];
    for (const target of targets) {
      const angle = Math.atan2(target.x - origin.x, target.y - origin.y);
      if (Math.abs(angle) > swingLimit) continue;
      const pose = { origin, angle };
      const from = tip(pose, rest);
      const to = tip(pose, reach(pose));
      const jaws = castJaws(angle);
      const targetHit = contact(from, to, target, target.x, jaws);
      if (!targetHit) continue;
      const blocks = (deposit) => {
        const hit = contact(from, to, deposit, deposit.x, jaws);
        return hit !== null && hit.fraction < targetHit.fraction;
      };
      if (fixed.some((deposit) => deposit !== target && blocks(deposit)))
        continue;
      const intercepted = carts.some((cart) => {
        const left = cart.x - cart.travel;
        const right = cart.x + cart.travel;
        const crossing = origin.x + Math.tan(angle) * (cart.y - origin.y);
        return (
          blocks({ ...cart, x: Math.min(right, Math.max(left, crossing)) }) &&
          (!blocks({ ...cart, x: left }) || !blocks({ ...cart, x: right }))
        );
      });
      if (!intercepted) continue;
      const sector = laneSide(angle);
      if (
        !routes.some(
          (route) =>
            route.material === target.material && route.sector === sector,
        )
      )
        routes.push({ material: target.material, sector });
    }
    return routes.slice(0, 2);
  }

  function signal(state, kind, detail = {}) {
    state.event = { kind, tick: state.ticks, ...detail };
  }

  function swingPose({ angle, direction }, elapsed) {
    const next = angle + direction * 1.65 * elapsed;
    return Math.abs(next) > swingLimit
      ? {
          angle: Math.sign(next) * (2 * swingLimit - Math.abs(next)),
          direction: -direction,
        }
      : { angle: next, direction };
  }

  function aimPose(state, elapsed) {
    if (state.phase !== "swing" || state.queuedCast || elapsed <= 0)
      return state;
    return swingPose(state, Math.min(elapsed, stepTime));
  }

  function launchCast(state, elapsed = 0) {
    const buffered = state.queuedCast;
    if (elapsed > 0) Object.assign(state, aimPose(state, elapsed));
    cancelCast(state);
    state.emptyReturnTick = null;
    state.castJaws = castJaws(state.angle);
    state.phase = "out";
    signal(state, "cast", { buffered });
    return true;
  }

  function advance(state, elapsed = 0) {
    switch (state.phase) {
      case "ready":
        state.phase = "swing";
        return true;
      case "swing":
        if (!state.deposits.length || state.queuedCast) return false;
        return launchCast(state, elapsed);
      case "back":
        if (!canQueueCast(state)) return false;
        state.queuedCast = true;
        return true;
      case "cleared": {
        state.marketSeed = state.random.seed;
        const next = state.chamber + 1;
        const layout = layoutFor(state, next);
        const { deposits } = layout;
        const carts = deposits.filter(
          ([material]) => material === "cart",
        ).length;
        const upgrades = carts
          ? shopUpgrades
          : shopUpgrades.filter((id) => id !== "brake");
        const first = pick(upgrades, state.random);
        const second = pick(
          upgrades.filter((id) => id !== first),
          state.random,
        );
        const markup = Math.floor(state.chamber / 2) * 10;
        state.offers = ["release", first, second].map((id) => ({
          id,
          price: Math.round(
            (supplies[id].price + markup) * pick(priceTiers, state.random),
          ),
        }));
        const rocks = deposits.filter(([material]) => material === "stone");
        const sample = deposits.find(([material]) => material === "sampleBox");
        const coreRoutes = shallowRockRoutes(layout);
        const cartReleaseTarget = layout.releaseCartTarget;
        state.intel = {
          name: chambers[next].name,
          rocks: rocks.length,
          shallow: rocks.filter(([, , y]) => y <= 230).length,
          carts,
          deep: deposits.filter(
            ([material, , y]) =>
              y >= 280 && (material === "cluster" || material === "violet"),
          ).length,
          coreRoutes,
          brakeRoutes: carts ? brakeRoutes(layout) : [],
          releaseRoute:
            chambers[next].name === "crossing"
              ? (shallowRockRoutes(layout, true)[0] ?? null)
              : null,
          cartReleaseLane: cartReleaseTarget
            ? laneSide(
                Math.atan2(
                  cartReleaseTarget[1] - layout.origin,
                  cartReleaseTarget[2] - 61,
                ),
              )
            : null,
          sample: sample
            ? {
                sector: laneSide(
                  Math.atan2(sample[1] - layout.origin, sample[2] - 61),
                ),
                shallow: sample[2] <= 230,
              }
            : null,
        };
        state.phase = "shop";
        return true;
      }
      case "shop":
        state.chamber++;
        loadChamber(state);
        return true;
      default:
        return false;
    }
  }

  function release(state) {
    if (state.phase !== "back" || !state.held || !state.stock.release)
      return false;
    state.stock.release--;
    const head = tip(state);
    signal(state, "released", {
      ...head,
      angle: state.angle,
      mineral: state.held,
    });
    state.held = null;
    return true;
  }

  function purchaseQuote(state, id) {
    if (state.phase !== "shop") return null;
    const offer = state.offers.find((item) => item.id === id);
    if (!offer) return null;
    const { price } = offer;
    const stocked = state.stock[id] >= supplies[id].max;
    return {
      price,
      stocked,
      canBuy: !stocked && state.balance >= price,
      nextShortfall: Math.max(0, state.nextGoal - (state.balance - price)),
    };
  }

  function buy(state, id) {
    const quote = purchaseQuote(state, id);
    if (!quote?.canBuy) return false;
    state.stock[id]++;
    state.balance -= quote.price;
    state.spent += quote.price;
    signal(state, "purchase");
    return true;
  }

  const playing = ({ phase }) =>
    phase === "swing" || phase === "out" || phase === "back";

  const canBrake = (state) =>
    playing(state) &&
    state.stock.brake > 0 &&
    state.brakeTicks === 0 &&
    state.deposits.some(({ travel }) => travel);

  function brake(state) {
    if (!canBrake(state)) return false;
    state.stock.brake--;
    state.brakeTicks = brakeSeconds * ticksPerSecond;
    signal(state, "brake");
    return true;
  }

  function settle(state, reason) {
    const success = state.balance >= state.goal;
    if (success) state.reached = state.chamber + 1;
    state.result = Object.freeze({
      reason,
      success,
      opening: state.opening,
      gained: state.gained,
      balance: state.balance,
      goal: state.goal,
    });
    state.held = null;
    state.length = rest;
    state.brakeTicks = 0;
    cancelCast(state);
    state.phase = success
      ? state.reached === chambers.length
        ? "won"
        : "cleared"
      : "lost";
    signal(state, state.phase);
  }

  const canLeave = (state) =>
    (state.phase === "ready" || state.phase === "swing") &&
    !state.queuedCast &&
    state.remaining > 0 &&
    state.balance >= state.goal;

  function leave(state) {
    if (!canLeave(state)) return false;
    settle(state, "left");
    return true;
  }

  function finishReel(state) {
    if (state.held) {
      const { material, value } = state.held;
      const appraised =
        state.effects.assay &&
        (material === "jade" || material === "violet" || material === "geode");
      const bonus =
        material === "stone" && state.effects.core > 0 ? coreReward : 0;
      if (bonus) state.effects.core--;
      const amount = (appraised ? Math.round(value * 1.5) : value) + bonus;
      const pin = state.held.pin && state.stock.release < supplies.release.max;
      if (pin) state.stock.release++;
      state.balance += amount;
      state.gained += amount;
      signal(state, "bank", { amount, material, bonus, pin });
    } else if (state.deposits.length) state.emptyReturnTick = state.ticks;
    state.held = null;
    state.phase = "swing";
  }

  function extend(state, elapsed) {
    const limit = reach(state);
    const next = Math.min(limit, state.length + 422 * stepTime);
    const from = tip(state);
    const to = tip(state, next);
    let first = null;
    state.deposits.forEach((deposit, index) => {
      const previousX = deposit.x;
      if (deposit.travel) deposit.x = cartX(deposit, elapsed);
      const hit = contact(from, to, deposit, previousX, state.castJaws);
      if (hit && (!first || hit.fraction < first.fraction)) {
        first = { ...hit, index, previousX };
      }
    });
    if (first) {
      const { fraction, index, gripX, gripY, jawSide, previousX } = first;
      state.length += (next - state.length) * fraction;
      const item = state.deposits.splice(index, 1)[0];
      const head = tip(state);
      const hitX = previousX + (item.x - previousX) * fraction;
      state.held = {
        ...item,
        dx: hitX - head.x,
        dy: item.y - head.y,
        gripX,
        gripY,
        jawSide,
        caughtAt: state.ticks,
      };
      state.phase = "back";
      signal(state, "catch", {
        material: item.material,
        x: head.x + gripX,
        y: head.y + gripY,
        jawSide,
      });
    } else {
      state.length = next;
      if (next === limit) {
        state.phase = "back";
        signal(state, "miss", { x: to.x, y: to.y });
      }
    }
  }

  function loadTension(state, tick = state.ticks) {
    if (!heavyLoad(state.held?.material)) return 1;
    const ramp = Math.max(
      0,
      Math.min(1, (tick - state.held.caughtAt - 6) / 24),
    );
    return ramp * (2 - ramp);
  }

  function reelSpeed(state, tick = state.ticks) {
    return state.held
      ? state.held.reelSpeed *
          loadTension(state, tick) *
          (state.effects.oil ? 1.55 : 1)
      : 540;
  }

  function canQueueCast(state) {
    if (state.phase !== "back" || state.queuedCast || !state.deposits.length)
      return false;
    // Banking and the queued cast each need a tick before the clock expires.
    const window = Math.min(castBufferTicks, state.remaining - 2);
    let length = state.length;
    for (let i = 1; i <= window; i++) {
      length -= reelSpeed(state, state.ticks + i) * stepTime;
      if (length <= rest) return true;
    }
    return false;
  }

  function cancelCast(state) {
    state.queuedCast = false;
  }

  function queuedGuide(state) {
    return state.queuedCast
      ? { start: tip(state, rest + 10), end: tip(state, rest + 58) }
      : null;
  }

  function tick(state) {
    if (!playing(state)) return;
    state.ticks++;
    state.remaining--;
    if (state.remaining === 0) {
      settle(state, "expired");
      return;
    }
    if (!state.deposits.length && state.phase === "swing") {
      settle(state, "empty");
      return;
    }
    if (state.brakeTicks > 0) state.brakeTicks--;
    else state.cartTicks++;
    const elapsed = state.cartTicks * stepTime;
    if (state.phase === "out") {
      extend(state, elapsed);
      return;
    }
    for (const deposit of state.deposits) {
      if (deposit.travel) deposit.x = cartX(deposit, elapsed);
    }
    if (state.phase === "swing") {
      // A separate tick lets the view publish the previous delivery before the new cast.
      if (state.queuedCast) {
        launchCast(state);
        return;
      }
      Object.assign(state, swingPose(state, stepTime));
    } else {
      const speed = reelSpeed(state);
      state.length = Math.max(rest, state.length - speed * stepTime);
      if (state.length === rest) finishReel(state);
    }
  }

  return {
    width,
    height,
    stepTime,
    ticksPerSecond,
    restLength: rest,
    clawStroke,
    coreReward,
    coreLoads,
    brakeSeconds,
    minSampleReward: materials.sampleBox.value,
    chamberCount: chambers.length,
    create,
    checkpoint,
    normalizeProfile,
    restoreCheckpoint,
    advance,
    aimPose,
    canQueueCast,
    cancelCast,
    queuedGuide,
    release,
    brake,
    canBrake,
    buy,
    purchaseQuote,
    canLeave,
    leave,
    tick,
    tip,
    reach,
    playing,
    jawPath,
    heavyLoad,
    loadTension,
    supplyLimit: (id) => supplies[id].max,
  };
})();
