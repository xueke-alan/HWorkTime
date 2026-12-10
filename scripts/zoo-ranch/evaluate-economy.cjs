"use strict";

// Read-only model comparing baseline rules and the implemented economy parameters.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const directory = path.resolve(__dirname, "../../src/workspace/top-pets");
const modules = new Map();
function load(id) {
  if (id.endsWith(".json")) return require(path.join(directory, id));
  if (modules.has(id)) return modules.get(id).exports;
  const mod = { exports: {} };
  modules.set(id, mod);
  const source = fs.readFileSync(path.join(directory, `${id}.ts`), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  new Function("require", "module", "exports", outputText)(
    (request) =>
      request.startsWith("./") ? load(request.slice(2)) : require(request),
    mod,
    mod.exports,
  );
  return mod.exports;
}

const rules = load("ranch-rules");
const growth = load("ranch-growth");
const { catalog } = load("pet-catalog");
const appearance = load("ranch-appearance");
const breeding = load("ranch-breeding");
const { studyDestinations, crownDropInterval, offlineCrownRate } =
  load("ranch-study");
const { seededRanchRandom } = load("ranch-traits");
const hour = 3_600_000;
const day = 24 * hour;
const trials = Number(process.argv[2] ?? 1500);
assert(Number.isInteger(trials) && trials > 0);
const baselinePermits = [10, 18, 28, 42, 60];

const proposed = {
  permits: [10, 16, 24, 32, 42],
  breedingStartsPerDay: 2,
  baseMargin: { juvenile: 8, subadult: 16, adult: 28 },
  gradeMargin: {
    juvenile: { standard: 0, creative: 3 },
    subadult: { standard: 0, creative: 4 },
    adult: { standard: 0, creative: 6 },
  },
  study: [
    { price: 20, hours: 6, chance: 0.1, perAnimal: 2 },
    { price: 35, hours: 12, chance: 0.25, perAnimal: 3 },
  ],
};

const coinRandom = seededRanchRandom(7);
function fresh(shopRandom = () => 0) {
  return rules.initialRanch(
    { enabled: true, pointerThrow: false, pets: [] },
    0,
    shopRandom,
  );
}

function checkIncome() {
  const cases = [
    [2, "small", 30],
    [2, "large", 30],
    [2, "small", 480],
    [5, "large", 480],
    [7, "large", 480],
  ];
  return cases.map(([animals, size, minutes]) => {
    let total = 0;
    for (let trial = 0; trial < trials; trial++) {
      const state = fresh();
      const template = state.animals[0];
      state.animals = Array.from({ length: animals }, (_, index) => ({
        ...template,
        id: String(index),
        outside: true,
        size,
      }));
      rules.settleOfflineCoins(state, minutes * 60_000, { random: coinRandom });
      total += state.coins.length;
    }
    return { animals, size, minutes, meanCoins: total / trials };
  });
}

function salePrice(pet, candidate) {
  return rules.ranchSalePrice(
    candidate ? pet : { ...pet, legacyBredSale: true },
  );
}

function checkSales() {
  const grades = ["standard", "creative"];
  const sizes = ["small", "medium", "large"];
  const founder = fresh().animals[0];
  const result = { examples: [], bounds: {} };
  for (const { type } of rules.ranchSpecies) {
    const price = rules.ranchAnimalPrice(type);
    const fee = breeding.breedingTerms(price, founder, founder).price;
    for (const color of catalog[type].colors) {
      const grade = appearance.appearanceGrade(type, color);
      for (const size of sizes) {
        const pet = {
          ...founder,
          type,
          color,
          size,
          origin: "bred",
          traits: [],
        };
        const standard = salePrice(pet, false);
        const candidate = salePrice(pet, true);
        const purchasePrice = rules.ranchShopPrice(pet);
        const bought = { ...pet, origin: "shop", purchasePrice };
        if (grade === "gold") {
          assert.equal(standard, undefined);
          assert.equal(candidate, undefined);
          assert.equal(salePrice(bought, true), undefined);
          continue;
        }
        assert(candidate >= fee && candidate <= standard);
        assert(salePrice({ ...pet, origin: "shop" }, true) < price);
        const stage = growth.growthStageBySize[size];
        assert.equal(
          salePrice(bought, true),
          stage === "adult"
            ? purchasePrice + Math.ceil(purchasePrice / 10)
            : salePrice({ ...pet, origin: "shop" }, true),
        );
        const margin =
          proposed.baseMargin[stage] + proposed.gradeMargin[stage][grade];
        assert.equal(candidate, Math.min(standard, fee + margin));
      }
    }
  }
  for (const type of ["cat", "bat", "wolf"]) {
    const price = rules.ranchAnimalPrice(type);
    const fee = breeding.breedingTerms(price, founder, founder).price;
    for (const grade of grades) {
      const color = catalog[type].colors.find(
        (coat) => appearance.appearanceGrade(type, coat) === grade,
      );
      const rows = sizes.map((size) => {
        const pet = {
          ...founder,
          type,
          color,
          size,
          origin: "bred",
          traits: [],
        };
        return [salePrice(pet, false) - fee, salePrice(pet, true) - fee];
      });
      result.examples.push({
        type,
        grade,
        fee,
        juvenile: rows[0],
        subadult: rows[1],
        adult: rows[2],
      });
    }
  }
  const price = rules.ranchAnimalPrice("wolf");
  const ordinaryAdult = {
    ...founder,
    type: "wolf",
    color: catalog.wolf.colors.find(
      (coat) => appearance.appearanceGrade("wolf", coat) === "standard",
    ),
    origin: "bred",
    size: "large",
    traits: [],
  };
  const ordinaryJuvenile = { ...ordinaryAdult, size: "small" };
  const regular = breeding.breedingTerms(price, founder, founder);
  const currentNet = salePrice(ordinaryJuvenile, false) - regular.price;
  const candidateNet = salePrice(ordinaryJuvenile, true) - regular.price;
  result.bounds = {
    basePair: {
      current: Math.floor(day / regular.duration) * currentNet,
      candidate: proposed.breedingStartsPerDay * candidateNet,
    },
    dailyLimitSensitivity: [1, 2, 3].map((limit) => [
      limit,
      limit * candidateNet,
    ]),
    adultRetention: {
      standard:
        salePrice(ordinaryAdult, true) - salePrice(ordinaryJuvenile, true),
    },
  };
  return result;
}

function checkRollingBreedingLimit() {
  assert.equal(proposed.breedingStartsPerDay, breeding.breedingStartLimit);
  const save = { breedingStarts: [0, 6 * hour] };
  const allowed = (time) =>
    breeding.breedingAvailability(save, time).remaining > 0;
  assert.equal(allowed(day - 1), false);
  assert.equal(allowed(day), true);
  save.breedingStarts = [6 * hour, day];
  assert.equal(allowed(day + 6 * hour - 1), false);
  assert.equal(allowed(day + 6 * hour), true);
  return true;
}

function checkShop() {
  const varieties = rules.ranchSpecies.reduce(
    (total, { type }) => total + catalog[type].colors.length,
    0,
  );
  const goldCoats = rules.ranchSpecies.flatMap(({ type }) =>
    catalog[type].colors.filter(
      (color) => appearance.appearanceGrade(type, color) === "gold",
    ),
  ).length;
  const professional = rules.ranchShopTiers.at(-1);
  const offerCount = rules.shopOfferCount(professional.minSpecies);
  const odds = [0, 10, 50, 100].map((crowns) => {
    const { gold } = rules.shopOddsWithCrowns(crowns);
    const expectedGoldSlots = (offerCount * gold) / 100;
    return {
      crowns,
      goldPerSlotPercent: gold,
      anyGoldPerRound: 1 - (1 - gold / 100) ** offerCount,
      namedGoldRounds: [
        (goldCoats - offerCount) / expectedGoldSlots,
        goldCoats / expectedGoldSlots,
      ],
    };
  });
  const study = proposed.study.map(
    ({ price, hours, chance, perAnimal }, index) => {
      assert.deepEqual(studyDestinations.europe[index], {
        price,
        duration: hours * hour,
        crownChance: chance,
        crownLimit: perAnimal,
      });
      const rolls = Math.floor(
        (8 * hour * offlineCrownRate) / crownDropInterval,
      );
      const zero = (1 - chance) ** rolls;
      let probability = zero;
      let offlineExpectedGemsAfter8Hours = perAnimal;
      for (let gems = 0; gems < perAnimal; gems++) {
        offlineExpectedGemsAfter8Hours -= (perAnimal - gems) * probability;
        probability *= ((rolls - gems) * chance) / ((gems + 1) * (1 - chance));
      }
      return {
        price,
        hours,
        frontExpectedMinutesPerGem: crownDropInterval / 60_000 / chance,
        offlineExpectedMinutesPerGem:
          crownDropInterval / offlineCrownRate / 60_000 / chance,
        offlineGemProbabilityAfter8Hours: 1 - zero,
        offlineExpectedGemsAfter8Hours,
      };
    },
  );
  return { varieties, goldCoats, odds, study };
}

const professionalTier = rules.ranchShopTiers.find(
  ({ id }) => id === "professional",
);
function simulate(seed, profile, config) {
  const shopRandom = seededRanchRandom(seed * 7 + 11);
  const dropRandom = seededRanchRandom(seed * 7 + 23);
  const attendanceRandom = seededRanchRandom(seed * 7 + 37);
  const state = fresh(shopRandom);
  if (!config.starter) delete state.starterOffer;
  const milestones = {};
  const price = rules.ranchShopPrice;
  const presence = { id: "simulation", visible: true, visibleSince: 0 };

  function apply(action, time) {
    assert.equal(
      rules.applyRanchAction(state, action, dropRandom, time),
      "ok",
      action.kind,
    );
  }

  function buy(offer, time) {
    apply(
      { kind: "buyAnimal", ...offer, round: rules.shopRound(state.shop) },
      time,
    );
    milestones.firstBuy ??= time;
  }

  function buyAffordable(offer, useStarter, time) {
    if (useStarter) {
      apply({ kind: "buyStarterAnimal" }, time);
      milestones.firstBuy ??= time;
    } else buy(offer, time);
  }

  function collect(time) {
    for (const { id } of state.coins.slice())
      apply({ kind: "pickup", id }, time);
  }

  function release(time) {
    while (rules.outsideCount(state) < state.slots) {
      const pet = state.animals.find(({ outside }) => !outside);
      if (!pet) return;
      apply({ kind: "send", id: pet.id }, time);
    }
  }

  function progress(time) {
    const goal = milestones.professional75 === undefined ? 5 : 7;
    while (state.slots < goal) {
      const fee = config.permits[state.slots - 2];
      const available = state.shop.offers
        .filter((offer) => !offer.sold && price(offer) <= 12)
        .sort((left, right) => price(left) - price(right));
      const existing = state.animals.length > state.slots;
      const offer = available[0];
      const useStarter = state.starterOffer && (!offer || price(offer) > 6);
      const cost = existing
        ? 0
        : useStarter
          ? price(state.starterOffer)
          : offer
            ? price(offer)
            : Infinity;
      if (state.balance < cost) break;
      if (
        !existing &&
        milestones.firstBuy === undefined &&
        state.balance < cost + fee
      ) {
        buyAffordable(offer, useStarter, time);
        break;
      }
      if (state.balance < cost + fee) break;
      if (!existing) buyAffordable(offer, useStarter, time);
      if (config.permits === rules.slotPrices)
        apply({ kind: "buySlot", slots: state.slots }, time);
      else {
        state.balance -= fee;
        state.slots++;
      }
      milestones["slot" + state.slots] = time;
    }
    release(time);
    if (state.slots === goal && milestones.professional75 === undefined) {
      const recruits = state.shop.offers
        .filter(
          ({ sold, type }) => !sold && !state.collectedCoats[type]?.length,
        )
        .sort((left, right) => price(left) - price(right));
      let speciesCount = rules.collectedSpeciesCount(state.collectedCoats);
      for (const recruit of recruits) {
        if (
          speciesCount >= professionalTier.minSpecies ||
          state.balance < price(recruit)
        )
          break;
        if (state.collectedCoats[recruit.type]?.length) continue;
        buy(recruit, time);
        speciesCount++;
      }
      if (speciesCount >= professionalTier.minSpecies) {
        milestones.professionalOpen ??= time;
        const offer = state.shop.offers.find(
          (item) =>
            !item.sold &&
            professionalTier.species.includes(item.type) &&
            rules.ranchAnimalPrice(item.type) === 75 &&
            price(item) <= state.balance,
        );
        if (offer) {
          buy(offer, time);
          milestones.professional75 = time;
        }
      }
    }
  }

  release(0);
  for (let start = 0; start <= 90 * day; start += profile.interval) {
    if (start && attendanceRandom() < profile.skip) continue;
    presence.visibleSince = start;
    const elapsed = growth.settleGrowth(state, start, presence);
    rules.settleOfflineCoins(state, elapsed.offlineTime, {
      growth: elapsed,
      random: dropRandom,
    });
    rules.settleRanchShop(state, start, shopRandom);
    collect(start);
    progress(start);
    for (let delta = 30_000; delta <= profile.front; delta += 30_000) {
      const now = start + delta;
      growth.settleGrowth(state, now, presence);
      const samples = state.animals
        .filter(({ outside }) => outside)
        .map(({ id, side }) => ({
          id,
          side,
          position: 0.5,
          from: now - 30_000,
          until: now,
        }));
      apply({ kind: "play", samples }, now);
      if (delta % profile.pickup === 0) {
        collect(now);
        progress(now);
      }
    }
    const end = start + profile.front;
    growth.settleGrowth(state, end, { ...presence, visible: false });
    if (milestones.slot7 !== undefined) break;
  }
  return milestones;
}

function summarize(targets) {
  const keys = [
    "firstBuy",
    "slot3",
    "slot5",
    "professionalOpen",
    "professional75",
    "slot7",
  ];
  return Object.fromEntries(
    keys.map((key) => {
      const values = targets
        .map((row) => row[key] ?? Infinity)
        .sort((left, right) => left - right);
      const percentile = (rank) => values[Math.ceil(rank * values.length) - 1];
      const days = (value) =>
        Number.isFinite(value) ? Number((value / day).toFixed(3)) : ">90";
      return [key, [days(percentile(0.5)), days(percentile(0.9))]];
    }),
  );
}

function checkProgression() {
  const profiles = [
    { name: "daily", interval: day, skip: 0, front: 0 },
    { name: "twiceDaily", interval: day / 2, skip: 0, front: 0 },
    { name: "dailyMissOneInFour", interval: day, skip: 0.25, front: 0 },
    {
      name: "dailyPlusWorkSession",
      interval: day,
      skip: 0,
      front: 30 * 60_000,
      pickup: 5 * 60_000,
    },
  ];
  assert.deepEqual(
    rules.slotPrices.slice(0, proposed.permits.length),
    proposed.permits,
  );
  const baseline = { permits: baselinePermits, starter: false };
  const candidate = { permits: rules.slotPrices, starter: true };
  function run(profile, config) {
    return summarize(
      Array.from({ length: trials }, (_, index) =>
        simulate(index + 1, profile, config),
      ),
    );
  }
  return {
    profiles: profiles.map((profile) => ({
      profile: profile.name,
      baseline: run(profile, baseline),
      candidate: run(profile, candidate),
    })),
    dailyIsolated: {
      starterOnly: run(profiles[0], { ...baseline, starter: true }),
      permitsOnly: run(profiles[0], { ...baseline, permits: rules.slotPrices }),
    },
  };
}

console.log(
  JSON.stringify(
    {
      trials,
      proposed,
      income: checkIncome(),
      twoJuvenilesInForeground30Minutes: [0.5, 5, 10].map(
        (minutesBetweenPickups) => ({
          minutesBetweenPickups,
          expectedCoins:
            (60 / minutesBetweenPickups) *
            (1 -
              (1 - rules.coinDropChances.juvenile) **
                (2 * minutesBetweenPickups)),
        }),
      ),
      sales: checkSales(),
      rollingBreedingBoundary: checkRollingBreedingLimit(),
      shop: checkShop(),
      milestonesP50P90Days: checkProgression(),
    },
    null,
    2,
  ),
);
