"use strict";
const { readWorkspaceCss } = require("../../lib/vite-entry-css.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { runInNewContext, runInThisContext } = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "../../..");
const directory = path.join(root, "src/workspace/top-pets");
const storage = new Map();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const bunnyOffer = {
  type: "bunny",
  color: "snow-white",
  sex: "female",
};

function withoutTraits(save) {
  for (const pet of save.animals) {
    pet.traits = [];
    pet.traitSource = { legacy: [] };
  }
  return save;
}

function loader(overrides = {}) {
  const modules = new Map();
  return function load(id) {
    id = path.normalize(id);
    if (id.endsWith(".css")) return {};
    if (id.endsWith(".json"))
      return JSON.parse(fs.readFileSync(path.join(directory, id), "utf8"));
    if (modules.has(id)) return modules.get(id).exports;
    const model = path.join(directory, id + ".ts");
    const file = fs.existsSync(model)
      ? model
      : path.join(directory, id + ".tsx");
    const mod = { exports: {} };
    modules.set(id, mod);
    const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });
    runInThisContext(
      `(function(require, module, exports, localStorage) { ${outputText}\n})`,
      { filename: file },
    )(
      (request) =>
        Object.hasOwn(overrides, request)
          ? overrides[request]
          : request.startsWith(".")
            ? load(path.join(path.dirname(id), request))
            : require(request),
      mod,
      mod.exports,
      {
        getItem: (key) => storage.get(key),
        setItem: (key, value) => storage.set(key, value),
      },
    );
    return mod.exports;
  };
}

function verifyRules() {
  const load = loader();
  const { initialRanch, applyRanchAction, shopRound, slotPrices } =
    load("ranch-rules");
  assert.deepEqual(slotPrices, [10, 16, 24, 32, 42, 54, 68, 84, 102, 122]);
  const { getTopPets } = load("pet-store");
  const state = initialRanch(getTopPets());
  state.shop.offers = [{ ...bunnyOffer }];
  const buyBunny = {
    kind: "buyAnimal",
    ...bunnyOffer,
    round: shopRound(state.shop),
  };
  assert.deepEqual(
    state.animals.map(({ type, outside }) => [type, outside]),
    [
      ["cat", false],
      ["fox", false],
    ],
  );
  const empty = initialRanch({ enabled: true, pointerThrow: false, pets: [] });
  assert.equal(empty.animals.length, 2);
  assert(empty.animals.every(({ outside }) => !outside));
  const legacyPets = Array.from({ length: 7 }, (_, index) => ({
    id: `old-${index}`,
    type: "panda",
    color: "brown-white",
    size: "large",
    side: "right",
  }));
  const migrated = initialRanch({
    enabled: false,
    pointerThrow: true,
    pets: legacyPets,
  });
  assert.equal(migrated.enabled, false);
  assert.equal(migrated.pointerThrow, true);
  assert.equal(migrated.slots, 7);
  assert.deepEqual(
    migrated.animals
      .slice(0, 7)
      .map(({ id, type, color, size, side, outside }) => {
        assert.equal(outside, true);
        return { id, type, color, size, side };
      }),
    legacyPets.map((pet) => ({ ...pet, size: "small" })),
  );

  const attempt = (action, random = () => 0) =>
    applyRanchAction(state, action, random);
  const id = state.animals[0].id;
  const play = (from, until, random) =>
    attempt(
      {
        kind: "play",
        samples: [{ id, side: "left", position: 0.6, from, until }],
      },
      random,
    );

  assert.equal(attempt(buyBunny), "balance");
  assert.equal(play(1000, 16000), "unchanged");
  assert.equal(attempt({ kind: "send", id }), "ok");
  assert.equal(play(1000, 16000), "ok");
  assert.equal(play(1000, 16000), "unchanged");
  assert.equal(play(12000, 30000), "ok");
  assert.equal(state.animals[0].playTime, 29000);
  assert.equal(state.coins.length, 0);
  play(30000, 31000, () => 0.25);
  assert.equal(
    state.coins.length,
    0,
    "exactly 25 percent is outside the drop chance",
  );
  play(31000, 61000);
  assert.deepEqual(state.coins, [
    { id: 1, animal: id, side: "left", position: 0.6 },
  ]);
  play(61000, 91000);
  assert.equal(state.coins.length, 2);
  play(91000, 121000);
  assert.equal(state.coins.length, 2);
  assert.equal(state.balance, 0);
  assert.equal(attempt({ kind: "recall", id }), "ok");
  assert.equal(play(121000, 151000), "unchanged");
  const restored = structuredClone(state);
  assert.equal(applyRanchAction(restored, { kind: "pickup", id: 1 }), "ok");
  assert.equal(
    applyRanchAction(restored, { kind: "pickup", id: 1 }),
    "unchanged",
  );
  assert.equal(restored.balance, 1);
  assert.equal(attempt({ kind: "send", id }), "ok");
  assert.equal(attempt({ kind: "moveSide", id, side: "right" }), "ok");
  assert.equal(attempt({ kind: "moveSide", id, side: "right" }), "unchanged");
  assert.equal(
    attempt({ kind: "appearance", id, appearance: { size: "large" } }),
    "unchanged",
  );
  assert.equal(attempt({ kind: "recall", id }), "ok");
  assert.equal(attempt({ kind: "send", id }), "ok");
  assert.equal(state.animals[0].size, "small");

  state.balance = 6 + slotPrices.reduce((sum, price) => sum + price, 0);
  assert.equal(attempt({ kind: "send", id: state.animals[1].id }), "ok");
  assert.equal(attempt(buyBunny), "ok");
  assert.equal(state.starterOffer, undefined);
  assert.equal(attempt(buyBunny), "unchanged");
  const bunny = state.animals.at(-1);
  assert.equal(bunny.outside, false);
  assert.equal(attempt({ kind: "send", id: bunny.id }), "slots");
  for (let slots = 2; slots < 12; slots++) {
    const before = state.balance;
    assert.equal(attempt({ kind: "buySlot", slots }), "ok");
    assert.equal(attempt({ kind: "buySlot", slots }), "unchanged");
    assert.equal(before - state.balance, slotPrices[slots - 2]);
  }
  assert.equal(state.slots, 12);
  assert.equal(attempt({ kind: "buySlot", slots: 12 }), "unchanged");
  assert.equal(state.balance, 0);
  assert.equal(attempt({ kind: "send", id: bunny.id }), "ok");
  const busy = initialRanch({
    enabled: true,
    pointerThrow: false,
    pets: legacyPets,
  });
  applyRanchAction(
    busy,
    {
      kind: "play",
      samples: legacyPets.map(({ id, side }) => ({
        id,
        side,
        from: 1000,
        until: 31000,
        position: 0.5,
      })),
    },
    () => 0,
  );
  assert.equal(busy.coins.length, 7);
  busy.enabled = false;
  assert.equal(
    applyRanchAction(busy, {
      kind: "play",
      samples: [{ id, side: "left", position: 0.5, from: 31000, until: 61000 }],
    }),
    "unchanged",
  );

  const { RanchActivity } = load("ranch-activity");
  const samples = [];
  const activity = new RanchActivity((batch) => samples.push(...batch));
  const point = { id, side: "left", position: 0.5 };
  for (let at = 1000; at <= 3000; at += 50) activity.observe(at, [point]);
  activity.pause();
  activity.observe(9000, [point]);
  activity.observe(9050, [point]);
  activity.observe(9500, [point]);
  activity.pause();
  assert.deepEqual(
    samples.map(({ from, until }) => [from, until]),
    [
      [1000, 3000],
      [9000, 9050],
    ],
  );

  const moving = initialRanch({ enabled: true, pointerThrow: false, pets: [] });
  const [animal] = moving.animals;
  animal.outside = true;
  animal.playTime = 29_900;
  const perch = { ...point, id: animal.id, railOffsetY: -53 };
  const playback = new RanchActivity((batch) =>
    applyRanchAction(moving, { kind: "play", samples: batch }, () => 0),
  );
  playback.observe(1000, [perch]);
  playback.observe(1100, [perch]);
  for (let at = 1200; at <= 3000; at += 100)
    playback.observe(at, [{ ...perch, position: 0.8, railOffsetY: 0 }]);
  assert.equal(moving.coins.length, 1);
  assert.equal(moving.coins[0].position, perch.position);
  assert.equal(moving.coins[0].railOffsetY, perch.railOffsetY);
}

const hour = 3_600_000;

function breedingFixture(initialRanch, now = 0) {
  const save = initialRanch(
    { enabled: true, pointerThrow: false, pets: [] },
    now,
    () => 0,
  );
  const [cat] = save.animals;
  Object.assign(cat, {
    sex: "female",
    traits: ["colorful", "goldThread", "frugal"],
    size: "large",
    growthMs: 6 * hour,
  });
  const mate = {
    ...cat,
    id: "second-cat",
    color: "warm-brown",
    sex: "male",
    traits: ["swiftBreeder", "scholar"],
  };
  save.animals.push(mate);
  save.collectedCoats.cat.push(mate.color);
  save.balance = 30;
  return {
    save,
    cat,
    mate,
    start: { kind: "startBreeding", parents: [cat.id, mate.id] },
  };
}

function verifyStudyBatch() {
  const { applyRanchAction, initialRanch } = loader()("ranch-rules");
  const { save, cat, mate } = breedingFixture(initialRanch);
  const bookings = [cat, mate].map(({ id }) => ({
    id,
    destination: "europe",
    completed: 0,
  }));
  const start = (bookingsToStart = bookings) =>
    applyRanchAction(
      save,
      { kind: "startStudyBatch", bookings: bookingsToStart },
      () => 0,
      0,
    );
  const before = structuredClone(save);
  assert.equal(start(), "balance");
  assert.deepEqual(save, before);
  assert.equal(start([bookings[0], bookings[0]]), "unchanged");
  assert.deepEqual(save, before);
  assert.equal(
    start([bookings[0], { ...bookings[1], completed: 1 }]),
    "unchanged",
  );
  assert.deepEqual(save, before);
  save.balance = 40;
  assert.equal(start(), "ok");
  assert.equal(save.balance, 0);
  for (const pet of [cat, mate]) {
    assert.equal(pet.studyTrip.destination, "europe");
    assert.equal(pet.history.at(-1).kind, "study");
  }
  const after = structuredClone(save);
  assert.equal(start(), "unchanged");
  assert.deepEqual(save, after);
}

function verifyStarterOffer() {
  const {
    affordableOffer,
    applyRanchAction,
    initialRanch,
    migrateRanch,
    ranchSalePrice,
    ranchVersion,
    settleRanchShop,
    shopRound,
  } = loader()("ranch-rules");
  const topPets = { enabled: true, pointerThrow: false, pets: [] };
  const fresh = () => initialRanch(topPets, 0, () => 0);
  const buy = { kind: "buyStarterAnimal" };
  const stock = { ...bunnyOffer, sex: "female" };
  const state = fresh();
  assert.deepEqual(state.starterOffer, stock);
  assert.equal(state.shop.offers.length, 3);
  assert.equal(applyRanchAction(state, buy), "balance");
  assert.deepEqual(state.starterOffer, stock);
  state.balance = 8;
  assert.equal(
    applyRanchAction(
      state,
      { kind: "refreshShop", round: shopRound(state.shop) },
      () => 0.999,
    ),
    "ok",
  );
  assert.equal(state.shop.paid, true);
  assert.deepEqual(state.starterOffer, stock);
  assert.equal(
    settleRanchShop(state, hour, () => 0.999),
    true,
  );
  assert.equal(state.shop.paid, false);
  assert.deepEqual(state.starterOffer, stock);
  state.shop.offers[0] = { ...bunnyOffer, sex: "male" };
  const normalStock = structuredClone(state.shop);
  assert.equal(applyRanchAction(state, buy), "ok");
  assert.equal(state.balance, 0);
  assert.equal(state.starterOffer, undefined);
  assert.deepEqual(state.shop, normalStock);
  assert.equal(state.animals.at(-1).sex, stock.sex);
  assert(state.collectedCoats.bunny.includes(stock.color));
  assert.equal(applyRanchAction(state, buy), "unchanged");

  const busy = fresh();
  busy.animals = Array.from({ length: 7 }, (_, index) => ({
    ...busy.animals[0],
    id: String(index),
  }));
  busy.balance = 6;
  assert.equal(applyRanchAction(busy, buy), "ok");
  assert.equal(busy.animals.length, 8);
  assert.equal(busy.starterOffer, undefined);
  assert.equal(busy.balance, 0);

  const rescue = fresh();
  rescue.animals = [rescue.animals[0]];
  rescue.shop.offers = [{ type: "turtle", color: "test", sex: "female" }];
  const salePrice = ranchSalePrice(rescue.animals[0]);
  rescue.balance = 6 - salePrice;
  assert.equal(
    applyRanchAction(rescue, {
      kind: "sellAnimal",
      id: rescue.animals[0].id,
      price: salePrice,
    }),
    "ok",
  );
  assert.equal(
    applyRanchAction(rescue, {
      kind: "refreshShop",
      round: shopRound(rescue.shop),
    }),
    "keepAnimal",
  );
  settleRanchShop(rescue, hour, () => 0.999);
  assert.equal(rescue.shop.offers.length, 3);
  assert(rescue.shop.offers.every(({ type }) => type !== "bunny"));
  assert.equal(affordableOffer(rescue, rescue.balance), rescue.starterOffer);
  assert.equal(applyRanchAction(rescue, buy), "ok");

  const { starterOffer: _starterOffer, ...before } = fresh();
  const legacy = { ...before, version: 6, balance: 19, slots: 4 };
  assert.deepEqual(migrateRanch(legacy, 0), {
    ...legacy,
    version: ranchVersion,
  });
  assert.equal(
    initialRanch(
      { ...topPets, pets: [{ ...before.animals[0], id: "existing-cat" }] },
      0,
    ).starterOffer,
    undefined,
  );
}

function verifyKittenMigration() {
  const { initialRanch, migrateRanch, ranchVersion } = loader()("ranch-rules");
  const save = initialRanch(
    { enabled: true, pointerThrow: false, pets: [] },
    0,
  );
  const kitten = {
    ...save.animals[0],
    id: "saved-kitten",
    type: "kitten",
    color: "creative-dawn-and-dusk-kittens",
    outside: true,
    growthMs: hour,
  };
  save.animals.push(kitten);
  save.collectedCoats.kitten = ["orange-tabby", kitten.color];
  save.shop.offers = [
    { type: "cat", color: "orange-tabby", sex: "female", sold: true },
    { type: "kitten", color: "orange-tabby", sex: "male" },
  ];
  save.breeding = [
    {
      parents: [kitten, { ...kitten, id: "mate", color: "warm-brown" }],
      child: { ...kitten, id: "child", color: "creative-sea-salt-kittens" },
      readyAt: 2 * hour,
    },
  ];
  const migrated = migrateRanch({ ...save, version: 7 }, 0);
  assert.equal(migrated.version, ranchVersion);
  assert.deepEqual(migrated.animals.at(-1), {
    ...kitten,
    type: "cat",
    color: "creative-snowy-night-cat",
  });
  assert.deepEqual(migrated.collectedCoats.cat, [
    "orange-tabby",
    "creative-snowy-night-cat",
  ]);
  assert(!Object.hasOwn(migrated.collectedCoats, "kitten"));
  assert.deepEqual(migrated.shop.offers, [
    save.shop.offers[0],
    { type: "cat", color: "warm-brown", sex: "male" },
  ]);
  const [pairing] = migrated.breeding;
  assert.equal(pairing.readyAt, 2 * hour);
  assert.deepEqual(
    pairing.parents.map(({ type, color }) => [type, color]),
    [
      ["cat", "creative-snowy-night-cat"],
      ["cat", "warm-brown"],
    ],
  );
  assert.deepEqual(pairing.child, {
    ...save.breeding[0].child,
    type: "cat",
    color: "creative-mirror-lake-cat",
  });
}

function verifyBreedingEconomy() {
  const load = loader();
  const {
    initialRanch,
    applyRanchAction,
    migrateRanch,
    ranchSalePrice,
    ranchVersion,
  } = load("ranch-rules");
  const { breedingAvailability } = load("ranch-breeding");
  const { catalog } = load("pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  const { save, cat, start } = breedingFixture(initialRanch);
  const coat = (grade) =>
    catalog.wolf.colors.find(
      (color) => appearanceGrade("wolf", color) === grade,
    );
  const wolf = {
    ...cat,
    id: "existing-wolf",
    type: "wolf",
    color: coat("standard"),
    size: "small",
    traits: [],
    origin: "bred",
  };
  const gold = { ...wolf, color: coat("gold") };
  assert.equal(ranchSalePrice(wolf), 27);
  assert.equal(ranchSalePrice({ ...wolf, size: "medium" }), 35);
  assert.equal(ranchSalePrice({ ...wolf, size: "large" }), 47);
  assert.equal(
    ranchSalePrice({ ...wolf, size: "large", color: coat("creative") }),
    53,
  );
  assert.equal(ranchSalePrice(gold), 33);
  assert.equal(
    ranchSalePrice({ ...gold, size: "large", traits: ["photogenic"] }),
    67,
  );
  assert.equal(ranchSalePrice({ ...gold, origin: "shop" }), 63);
  assert.equal(ranchSalePrice({ ...gold, origin: "study" }), 63);

  const queued = {
    parents: [cat, save.animals.at(-1)],
    child: { ...gold, id: "queued-wolf" },
    readyAt: hour,
  };
  const old = {
    ...save,
    version: 8,
    animals: [...save.animals, wolf],
    breeding: [queued],
  };
  const migrated = migrateRanch(old, 0);
  assert.equal(migrated.version, ranchVersion);
  assert.equal(migrated.balance, old.balance);
  assert.equal(migrated.starterOffer, old.starterOffer);
  assert.equal(migrated.breeding[0].readyAt, queued.readyAt);
  assert.equal(ranchSalePrice(migrated.animals.at(-1)), 56);
  assert.deepEqual(breedingAvailability(migrated, 0), {
    remaining: 2,
    nextAt: undefined,
  });
  assert.equal(
    applyRanchAction(
      migrated,
      { kind: "claimBreeding", id: queued.child.id },
      () => 0,
      hour,
    ),
    "ok",
  );
  assert.equal(migrated.animals.at(-1).legacyBredSale, true);
  assert.equal(ranchSalePrice(migrated.animals.at(-1)), 86);
  assert.equal(
    applyRanchAction(migrated, {
      kind: "sellAnimal",
      id: queued.child.id,
      price: 86,
    }),
    "ok",
  );
  assert.equal(migrated.balance, old.balance + 86);
  assert(!migrated.animals.some(({ id }) => id === queued.child.id));

  const apply = (command, now) => applyRanchAction(save, command, () => 0, now);
  save.balance = 0;
  assert.equal(apply(start, 0), "balance");
  assert.deepEqual(save.breedingStarts, []);
  save.balance = 30;
  assert.equal(apply(start, 0), "ok");
  assert.equal(apply(start, 6 * hour), "ok");
  assert.deepEqual(save.breedingStarts, [0, 6 * hour]);
  assert(
    save.breeding.every(({ child, fee }) => !child.legacyBredSale && fee === 1),
  );
  assert.equal(
    apply({ kind: "claimBreeding", id: save.breeding[0].child.id }, 6 * hour),
    "ok",
  );
  const before = save.balance;
  assert.equal(apply(start, 24 * hour - 1), "breedingLimit");
  assert.equal(save.balance, before);
  assert.deepEqual(breedingAvailability(save, 24 * hour - 1), {
    remaining: 0,
    nextAt: 24 * hour,
  });
  assert.equal(apply(start, 24 * hour), "ok");
  assert.deepEqual(save.breedingStarts, [6 * hour, 24 * hour]);
  assert.deepEqual(breedingAvailability(save, 30 * hour - 1), {
    remaining: 0,
    nextAt: 30 * hour,
  });
  assert.deepEqual(breedingAvailability(save, 30 * hour), {
    remaining: 1,
    nextAt: 48 * hour,
  });
  assert.equal(breedingAvailability(save, 0).remaining, 0);
}

function verifyBreedingRules() {
  const load = loader();
  const {
    initialRanch,
    migrateRanch,
    applyRanchAction,
    ranchSalePrice,
    shopRound,
    settleRanchShop,
    settleOfflineCoins,
    petCoinChance,
  } = load("ranch-rules");
  const { breedingColors, breedingTerms } = load("ranch-breeding");
  const { appearanceGrade } = load("ranch-appearance");
  const { catalog } = load("pet-catalog");
  const {
    inheritTraits,
    isDrawbackTrait,
    ranchTraits,
    rollTrait,
    traitRarity,
  } = load("ranch-traits");
  const { settleGrowth, nextGrowthStage } = load("ranch-growth");
  const { ranchStudyTerms } = load("ranch-rules");
  const { save, cat, mate, start } = breedingFixture(initialRanch);
  const gold = catalog.cat.colors.find(
    (color) => appearanceGrade("cat", color) === "gold",
  );
  const closeTo = (actual, expected) =>
    assert(Math.abs(actual - expected) < 1e-7, `${actual} ≈ ${expected}`);
  const draw =
    (...rolls) =>
    () =>
      rolls.shift() ?? 0.99;
  const perform = (action, now = 0, random = () => 0) =>
    applyRanchAction(save, action, random, now);

  const benefitDraws = Array.from({ length: 1000 }, (_, index) =>
    rollTrait(draw(0.499, (index + 0.5) / 1000)),
  );
  const benefits = [...new Set(benefitDraws)];
  const benefitTiers = benefitDraws.map(traitRarity);
  assert.equal(benefits.length, 15);
  assert.equal(
    benefitTiers.filter((rarity) => rarity === "common").length,
    750,
  );
  assert.equal(benefitTiers.filter((rarity) => rarity === "rare").length, 220);
  assert.equal(benefitTiers.filter((rarity) => rarity === "prized").length, 30);
  const drawbacks = Array.from({ length: 10 }, (_, index) =>
    rollTrait(draw(0.5, (index + 0.5) / 10)),
  );
  assert.equal(benefits[0], "hardy");
  assert.equal(drawbacks[0], "frail");
  assert(drawbacks.every(isDrawbackTrait));
  assert(!benefits.some(isDrawbackTrait));
  assert(!isDrawbackTrait("lateBloomer"));
  assert(drawbacks.every((trait) => traitRarity(trait) === undefined));
  assert.equal(ranchTraits.vigorous.growth, 20);
  assert.equal(ranchTraits.economical.breedingFee, 20);
  assert.equal(ranchTraits.diligentBreeder.breedingTime, 10);
  assert.equal(ranchTraits.lucky.coinChance, 8);
  assert.equal(ranchTraits.erudite.studyTime, 25);
  assert(
    [...benefits, ...drawbacks, "lateBloomer"].every((trait) =>
      Object.hasOwn(ranchTraits, trait),
    ),
  );
  assert.equal(rollTrait(draw(0.499, 0), ["hardy"]), "playful");
  assert.equal(rollTrait(draw(0.5, 0), ["hardy"]), "frail");
  assert.equal(
    rollTrait(
      draw(0.499, 0),
      benefits.filter((trait) => traitRarity(trait) === "common"),
    ),
    "colorful",
  );
  assert.equal(rollTrait(draw(0, 0), benefits), "frail");
  assert.equal(rollTrait(draw(0, 0), [...benefits, ...drawbacks]), undefined);
  const beforeTraitPools = structuredClone(save);
  beforeTraitPools.version = 16;
  beforeTraitPools.animals[0].traits = ["lateBloomer", "goldThread"];
  assert.deepEqual(
    migrateRanch(beforeTraitPools, 0).animals,
    beforeTraitPools.animals,
  );
  assert.deepEqual(inheritTraits(["hardy"], ["hardy"], draw(0, 0.74)), [
    "hardy",
  ]);
  const novel = inheritTraits(["hardy"], ["hardy"], draw(0, 0.75, 0, 0));
  assert.equal(novel.length, 1);
  assert.notEqual(novel[0], "hardy");
  assert.deepEqual(
    inheritTraits(["hardy", "heirloom"], [], draw(0, 0.59, 0, 0.99)),
    ["hardy"],
  );
  assert.deepEqual(
    inheritTraits(["hardy", "weakInheritance"], [], draw(0, 0.39, 0, 0.99)),
    ["hardy"],
  );
  assert.deepEqual(
    inheritTraits(
      ["hardy", "weakInheritance"],
      [],
      draw(0, 0.4, 0, 0.99, 0, 0),
    ),
    ["playful"],
  );
  assert.equal(
    inheritTraits(
      ["hardy", "heirloom", "scholar"],
      ["frugal", "playful", "goldThread"],
      () => 0,
    ).length,
    3,
  );
  const terms = breedingTerms(6, cat, mate);
  assert.deepEqual(terms, { price: 1, duration: 5.1 * hour });
  assert.deepEqual(
    breedingTerms(
      80,
      { ...cat, traits: ["wasteful", "slowBreeder"] },
      { ...mate, traits: [] },
    ),
    { price: 23, duration: 6.9 * hour },
  );
  const odds = breedingColors(cat, mate);
  closeTo(
    odds.reduce((sum, { weight }) => sum + weight, 0),
    100,
  );
  assert.equal(odds.find(({ value }) => value === cat.color).weight, 35);
  assert.equal(odds.find(({ value }) => value === gold).weight, 3);
  const dimOdds = breedingColors(
    { ...cat, traits: ["dimThread"] },
    { ...mate, traits: ["dimThread"] },
  );
  assert(dimOdds.every(({ value, weight }) => value !== gold && weight > 0));
  closeTo(
    dimOdds.reduce((sum, { weight }) => sum + weight, 0),
    100,
  );
  for (const [type, { colors }] of Object.entries(catalog)) {
    const first = { ...cat, type, color: colors[0], traits: [] };
    const second = {
      ...mate,
      type,
      color: colors.find((color) => appearanceGrade(type, color) === "gold"),
      traits: [],
    };
    const coatOdds = breedingColors(first, second);
    closeTo(
      coatOdds.reduce((sum, { weight }) => sum + weight, 0),
      100,
    );
    assert.equal(
      coatOdds.find(({ value }) => value === second.color).weight,
      37.5,
    );
    assert.equal(breedingColors(first, first)[0].weight, 90);
    assert.equal(
      breedingColors(
        { ...first, traits: ["trueCoat"] },
        { ...first, traits: ["trueCoat"] },
      ).length,
      1,
    );
  }

  const legacy = structuredClone(save);
  legacy.version = 4;
  legacy.animals[0].collectedColors = [gold];
  legacy.animals[0].studyCompleted = { europe: 1 };
  legacy.shop.offers[0].sold = true;
  const migrated = migrateRanch(legacy, 0);
  assert.deepEqual(migrateRanch(legacy, hour), migrated);
  assert.equal(migrated.version, save.version);
  assert.equal(migrated.shop.offers[0].sold, true);
  assert.deepEqual(migrated.animals[0].studyCompleted, { europe: 1 });
  assert(migrated.collectedCoats.cat.includes(gold));
  assert.notEqual(migrated.animals[0].sex, migrated.animals[2].sex);

  const parallel = breedingFixture(initialRanch);
  const fox = parallel.save.animals[1];
  Object.assign(fox, { size: "large", sex: "female", traits: [] });
  const otherFox = { ...fox, id: "second-fox", sex: "male" };
  parallel.save.animals.push(otherFox);
  for (const pairing of [
    parallel.start,
    { ...parallel.start, parents: [fox.id, otherFox.id] },
  ])
    assert.equal(
      applyRanchAction(parallel.save, pairing, () => 0, 0),
      "ok",
    );
  assert.equal(parallel.save.breeding.length, 2);

  assert.equal(perform({ ...start, parents: [cat.id, cat.id] }), "unavailable");
  assert.equal(
    perform({ ...start, parents: [cat.id, save.animals[1].id] }),
    "unavailable",
  );
  mate.size = "small";
  assert.equal(perform(start), "unavailable");
  mate.size = "large";
  mate.studyTrip = { destination: "europe", returnAt: hour };
  assert.equal(perform(start), "unavailable");
  delete mate.studyTrip;
  save.balance = 0;
  assert.equal(perform(start), "balance");
  save.balance = 30;
  assert.equal(perform(start, 0, draw(0.99, 0.51)), "ok");
  const job = save.breeding[0];
  assert.equal(save.balance, 29);
  assert.equal(job.readyAt, terms.duration);
  assert.equal(job.child.color, gold);
  assert.equal(job.child.sex, "male");
  assert.deepEqual(job.child.traits, []);
  assert.deepEqual(job.child.traitSource.parents, [cat.traits, mate.traits]);
  const previous = structuredClone(save);
  previous.version = 5;
  previous.animals[1].traits = ["scholar"];
  previous.breeding[0].child.traits = ["goldThread"];
  previous.shop.offers[0].trait = "playful";
  const updated = migrateRanch(previous, 0);
  assert.equal(updated.version, save.version);
  assert.deepEqual(updated.animals[0].traits, cat.traits);
  assert.deepEqual(updated.animals[1].traits, []);
  assert.deepEqual(updated.animals[1].traitSource, { legacy: ["scholar"] });
  assert.deepEqual(updated.breeding[0].child.traits, []);
  assert.deepEqual(updated.breeding[0].child.traitSource, {
    legacy: ["goldThread"],
  });
  assert.equal(updated.shop.offers[0].trait, undefined);
  const buy = {
    kind: "buyAnimal",
    ...save.shop.offers[0],
    round: shopRound(save.shop),
  };
  const withPendingBirth = structuredClone(save);
  assert.equal(applyRanchAction(withPendingBirth, buy), "ok");
  assert.equal(withPendingBirth.animals.length, 4);
  assert.equal(withPendingBirth.breeding.length, 1);
  assert.equal(perform(start), "unavailable");
  const sell = { kind: "sellAnimal", id: cat.id, price: ranchSalePrice(cat) };
  assert.equal(perform(sell), "unavailable");
  assert.equal(
    perform({
      kind: "startStudy",
      id: mate.id,
      destination: "europe",
      completed: 0,
    }),
    "unavailable",
  );
  assert.equal(perform({ kind: "send", id: cat.id }), "ok");
  const claim = { kind: "claimBreeding", id: job.child.id };
  assert.equal(perform(claim, job.readyAt - 1), "notReady");
  assert.equal(
    perform({ ...sell, price: sell.price - 1 }, job.readyAt),
    "priceChanged",
  );
  assert.equal(perform(sell, job.readyAt), "ok");
  assert.equal(perform(claim, job.readyAt), "ok");
  assert.equal(perform(claim, job.readyAt), "unchanged");
  const child = save.animals.at(-1);
  assert.equal(child.growthMs, 0);
  assert.equal(child.origin, "bred");
  assert.deepEqual(child.traits, []);
  assert(save.collectedCoats.cat.includes(child.color));
  save.growthClock.visibleUntil.ranch = 30 * hour;
  settleGrowth(save, 30 * hour - 1);
  assert.deepEqual(child.traits, []);
  settleGrowth(save, 30 * hour);
  assert.equal(child.size, "large");
  assert(child.traits.length >= 1 && child.traits.length <= 3);
  assert.equal(child.traitSource, undefined);
  const childPrice = ranchSalePrice(child);
  const balanceBeforeSale = save.balance;
  assert.equal(
    perform(
      { kind: "sellAnimal", id: child.id, price: childPrice },
      job.readyAt,
    ),
    "ok",
  );
  assert.equal(save.balance, balanceBeforeSale + childPrice);
  assert(!save.animals.some(({ id }) => id === child.id));
  assert(save.collectedCoats.cat.includes(gold));
  assert.equal(perform(buy, job.readyAt), "ok");
  assert.notEqual(save.animals.at(-1).id, child.id);
  assert.equal(save.animals.at(-1).sex, buy.sex);
  assert.deepEqual(save.animals.at(-1).traits, []);

  const last = initialRanch(
    { enabled: true, pointerThrow: false, pets: [] },
    0,
    () => 0,
  );
  last.animals = [last.animals[0]];
  delete last.starterOffer;
  last.shop.offers = [{ ...bunnyOffer }];
  const signSale = {
    kind: "sellAnimal",
    id: last.animals[0].id,
    price: ranchSalePrice(last.animals[0]),
  };
  assert.equal(applyRanchAction(last, signSale), "keepAnimal");
  last.balance = 6 - signSale.price;
  assert.equal(applyRanchAction(last, signSale), "ok");
  assert.equal(last.animals.length, 0);
  assert.equal(
    applyRanchAction(last, {
      kind: "refreshShop",
      round: shopRound(last.shop),
    }),
    "keepAnimal",
  );
  settleRanchShop(last, hour, () => 0.999);
  assert(last.shop.offers.some((offer) => offer.type === "bunny"));

  const daily = initialRanch(
    { enabled: true, pointerThrow: false, pets: [] },
    0,
    () => 0,
  );
  const pet = daily.animals[1];
  pet.traitSource = { legacy: ["hardy", "lateBloomer", "scholar"] };
  assert.equal(nextGrowthStage(pet).remainingMs, 15 * hour);
  assert.equal(ranchStudyTerms(pet, "europe").duration, 6 * hour);
  daily.growthClock.visibleUntil.tab = 13 * hour;
  settleGrowth(daily, 14 * hour);
  closeTo(pet.growthMs, 2.7 * hour);
  assert.deepEqual(pet.traits, []);
  const offline = structuredClone(daily);
  daily.growthClock.visibleUntil.tab = 16.5 * hour;
  settleGrowth(daily, 16.5 * hour);
  settleGrowth(offline, 19 * hour);
  closeTo(pet.growthMs, 3.21 * hour);
  closeTo(offline.animals[1].growthMs, pet.growthMs);
  assert.equal(pet.size, "medium");
  assert.deepEqual(pet.traits, ["hardy", "lateBloomer", "scholar"]);
  assert.equal(ranchStudyTerms(pet, "europe").duration, (6 * hour * 80) / 100);
  pet.traits = ["playful", "fortunate"];
  pet.outside = true;
  closeTo(petCoinChance(pet, "small"), 0.25);
  closeTo(petCoinChance(pet, "medium"), 0.52);
  const online = structuredClone(daily);
  assert.equal(
    settleOfflineCoins(daily, 120_000, { random: () => 0.51 }),
    true,
  );
  applyRanchAction(
    online,
    { kind: "play", samples: [{ id: pet.id, from: 0, until: 30_000 }] },
    () => 0.51,
  );
  assert.equal(online.coins.length, 1);
}

function verifyRanchHistory() {
  const load = loader();
  const { applyRanchAction, initialRanch, migrateRanch, settleStudyTrips } =
    load("ranch-rules");
  const { settleGrowth } = load("ranch-growth");
  const save = withoutTraits(
    initialRanch({ enabled: true, pets: [] }, 0, () => 0),
  );
  const [cat, fox] = save.animals;
  assert.equal(fox.origin, "founder");
  assert.deepEqual(fox.history, []);
  save.balance = 26;
  assert.equal(
    applyRanchAction(save, { kind: "buyStarterAnimal" }, () => 0, 0),
    "ok",
  );
  const bunny = save.animals.at(-1);
  assert.equal(bunny.origin, "shop");
  assert.deepEqual(bunny.history, []);

  const trip = {
    kind: "startStudy",
    id: fox.id,
    destination: "europe",
    completed: 0,
  };
  save.growthClock.visibleUntil.ranch = 40 * hour;
  const departure = 15 * hour;
  assert.equal(settleGrowth(save, departure).stageChanged, true);
  assert.equal(
    applyRanchAction(save, trip, () => 0, departure),
    "ok",
  );
  assert.equal(
    applyRanchAction(save, trip, () => 0, departure),
    "unchanged",
  );
  const now = 50 * hour;
  assert.equal(settleGrowth(save, now).stageChanged, true);
  const historyBeforeReturn = structuredClone(fox.history);
  assert.equal(settleStudyTrips(save, now), true);
  assert.deepEqual(fox.history, historyBeforeReturn);
  assert.deepEqual(fox.studyCompleted, { europe: 1 });
  assert.equal(settleGrowth(save, now).stageChanged, false);
  assert.equal(settleStudyTrips(save, now), false);
  assert.deepEqual(cat.history, [{ kind: "adult", at: 30 * hour }]);
  assert.deepEqual(bunny.history, cat.history);
  assert.deepEqual(fox.history, [
    { kind: "subadult", at: departure },
    { kind: "study", destination: "europe", term: 1, at: departure },
    { kind: "adult", at: now },
  ]);

  const legacy = structuredClone(save);
  legacy.version = 15;
  const legacyFox = legacy.animals[1];
  legacyFox.studyCompleted = { europe: 1, northAmerica: 1 };
  legacyFox.studyTrip = { destination: "europe", returnAt: 85 * hour };
  legacyFox.history = [
    { kind: "subadult", at: departure },
    { kind: "departed", destination: "europe", term: 1, at: departure },
    {
      kind: "returned",
      destination: "europe",
      term: 1,
      at: departure + 12 * hour,
    },
    { kind: "adult", at: now },
    { kind: "returned", destination: "northAmerica", term: 1, at: 60 * hour },
    { kind: "departed", destination: "europe", term: 2, at: 61 * hour },
  ];
  const migratedFox = migrateRanch(legacy, 61 * hour).animals[1];
  assert.deepEqual(migratedFox.history, [
    ...fox.history,
    { kind: "study", destination: "northAmerica", term: 1, at: 60 * hour },
    { kind: "study", destination: "europe", term: 2, at: 61 * hour },
  ]);
  assert.deepEqual(migratedFox.studyCompleted, legacyFox.studyCompleted);
  assert.deepEqual(migratedFox.studyTrip, legacyFox.studyTrip);
}

function verifyStudyRules() {
  const load = loader();
  const {
    applyRanchAction,
    initialRanch,
    migrateRanch,
    outsideCount,
    ranchStudyTerms,
    settleOfflineCrowns,
    settleRanchShop,
    settleStudyTrips,
    shopOddsWithCrowns,
    shopRound,
  } = load("ranch-rules");
  const { studyDestinations, crownDropInterval, offlineCrownRate } =
    load("ranch-study");
  const { appearanceGrade } = load("ranch-appearance");
  const { getTopPets } = load("pet-store");
  const fresh = () => initialRanch(getTopPets(), 0, () => 0);
  const state = fresh();
  const [, pet] = state.animals;
  const [firstTerm, secondTerm] = studyDestinations.europe;
  assert.deepEqual(ranchStudyTerms(pet, "europe"), firstTerm);
  assert.deepEqual(
    [firstTerm, secondTerm],
    [
      {
        price: 20,
        duration: 6 * hour,
        crownChance: 0.1,
        crownLimit: 2,
      },
      {
        price: 35,
        duration: 12 * hour,
        crownChance: 0.25,
        crownLimit: 3,
      },
    ],
  );
  assert.equal(crownDropInterval, 120_000);
  const offlineInterval = crownDropInterval / offlineCrownRate;
  assert.equal(offlineInterval, 480_000);
  const study = {
    kind: "startStudy",
    id: pet.id,
    destination: "europe",
    completed: 0,
  };
  const start = (now = 0, changes = {}) =>
    applyRanchAction(state, { ...study, ...changes }, () => 0, now);
  assert.equal(start(0, { destination: "southAmerica" }), "unchanged");
  pet.outside = true;
  assert.equal(
    settleOfflineCrowns(state, offlineInterval, () => 0),
    false,
  );
  assert.equal(pet.size, "small");
  state.balance = 55;
  assert.equal(start(), "unavailable");
  assert.equal(state.balance, 55);
  assert.equal(pet.studyTrip, undefined);
  Object.assign(pet, { size: "medium", growthMs: 3 * hour });
  state.balance = 19;
  assert.equal(start(), "balance");
  assert.equal(pet.outside, true);
  state.balance = 55;
  assert.equal(start(), "ok");
  assert.equal(start(), "unchanged");
  assert.equal(state.balance, 35);
  assert.equal(outsideCount(state), 0);
  assert.equal(
    applyRanchAction(state, { kind: "send", id: pet.id }),
    "unchanged",
  );
  assert.equal(pet.studyTrip.returnAt, firstTerm.duration);
  const olderSave = structuredClone(state);
  Object.assign(olderSave.animals[1], { size: "small", growthMs: 0 });
  const resumed = migrateRanch(olderSave, 0);
  assert.equal(settleStudyTrips(resumed, firstTerm.duration), true);
  assert.deepEqual(resumed.animals[1].studyCompleted, { europe: 1 });
  assert.equal(settleStudyTrips(state, firstTerm.duration - 1), false);
  assert.equal(settleStudyTrips(state, firstTerm.duration), true);
  assert.equal(settleStudyTrips(state, firstTerm.duration), false);
  assert.deepEqual(pet.studyCompleted, { europe: 1 });
  assert.equal(pet.outside, false);
  assert.equal(
    start(firstTerm.duration),
    "unchanged",
    "a stale confirmation cannot start the second trip",
  );

  pet.crownPlayTime = 9_000;
  assert.equal(applyRanchAction(state, { kind: "send", id: pet.id }), "ok");
  assert.equal(pet.crownPlayTime, 9_000);
  state.balance = 34;
  assert.equal(start(firstTerm.duration, { completed: 1 }), "balance");
  state.balance = 35;
  assert.equal(start(firstTerm.duration, { completed: 1 }), "ok");
  assert.equal(state.balance, 0);
  const returnAt = firstTerm.duration + secondTerm.duration;
  assert.equal(pet.studyTrip.returnAt, returnAt);
  assert.equal(
    settleOfflineCrowns(state, secondTerm.duration, () => 0),
    false,
  );
  assert.equal(settleStudyTrips(state, returnAt - 1), false);
  assert.equal(settleStudyTrips(state, returnAt), true);
  assert.deepEqual(pet.studyCompleted, { europe: 2 });
  assert.equal(pet.outside, false);
  assert.equal(start(returnAt, { completed: 2 }), "unchanged");

  assert.deepEqual(shopOddsWithCrowns(0), {
    standard: 90,
    creative: 9.5,
    gold: 0.5,
  });
  assert.deepEqual(shopOddsWithCrowns(50), {
    standard: 78.5,
    creative: 19.5,
    gold: 2,
  });
  assert.deepEqual(shopOddsWithCrowns(100), {
    standard: 74.5,
    creative: 22,
    gold: 3.5,
  });
  const at101 = shopOddsWithCrowns(101);
  assert(at101.creative > 22 && at101.creative < 22.2);
  assert.equal(at101.gold, 3.53);
  assert.equal(shopOddsWithCrowns(316).gold, 9.98);
  assert.equal(shopOddsWithCrowns(317).gold, 10);
  assert.equal(shopOddsWithCrowns(318).gold, 10 + 1 / 51);
  assert.equal(shopOddsWithCrowns(367).gold, 10.5);
  assert(shopOddsWithCrowns(10_000).gold < 11);
  const initial = initialRanch(getTopPets(), 0, () => 0);
  const { crowns, nextCrown, collectedCrowns, ...legacy } = initial;
  const shop = { ...legacy.shop, paid: true };
  const upgraded = migrateRanch(
    { ...legacy, version: 3, shop, balance: 42 },
    400,
  );
  assert.equal(upgraded.shop.paid, true);
  assert.equal(upgraded.shop.nextRefresh, shop.nextRefresh);
  assert.deepEqual(
    upgraded.shop.offers.map(({ type, color }) => [type, color]),
    shop.offers.map(({ type, color }) => [type, color]),
  );
  assert.equal(upgraded.balance, 42);
  assert.deepEqual(upgraded.crowns, crowns);
  assert.equal(upgraded.nextCrown, nextCrown);
  assert.equal(upgraded.collectedCrowns, collectedCrowns);
  for (const paid of [false, true]) {
    const ranch = initialRanch(getTopPets(), 0, () => 0);
    ranch.collectedCrowns = 317;
    ranch.balance = 5;
    const draws = [0.82, 0, 0.94, 0, 0.1, 0];
    const random = () => draws.shift() ?? 0;
    if (paid)
      assert.equal(
        applyRanchAction(
          ranch,
          { kind: "refreshShop", round: shopRound(ranch.shop) },
          random,
        ),
        "ok",
      );
    else assert(settleRanchShop(ranch, ranch.shop.nextRefresh, random));
    assert.deepEqual(
      ranch.shop.offers.map(({ type, color }) => appearanceGrade(type, color)),
      ["creative", "gold", "standard"],
    );
  }
}

function verifyAfricaStudy() {
  const load = loader();
  const {
    applyRanchAction,
    initialRanch,
    ranchSalePrice,
    ranchStudyTerms,
    settleStudyTrips,
    shopRound,
  } = load("ranch-rules");
  const { appearanceGrade } = load("ranch-appearance");
  const { catalog } = load("pet-catalog");
  const fresh = () => initialRanch({ enabled: true, pets: [] }, 0, () => 0);
  const state = fresh();
  const [cat, fox] = state.animals;
  const start = (pet, completed = 0, now = 0) =>
    applyRanchAction(
      state,
      {
        kind: "startStudy",
        id: pet.id,
        destination: "africa",
        completed,
      },
      () => 0,
      now,
    );

  assert.equal(start(cat), "unavailable");
  Object.assign(cat, { size: "large", growthMs: 6 * hour, traits: [] });
  Object.assign(fox, {
    size: "large",
    growthMs: 9 * hour,
    traits: ["scholar"],
  });
  assert.equal(ranchStudyTerms(cat, "africa").duration, 6 * hour);
  assert.equal(ranchStudyTerms(cat, "africa").price, 6);
  assert.equal(ranchStudyTerms(fox, "africa").duration, 4.8 * hour);
  assert.equal(ranchStudyTerms({ ...fox, type: "lion" }, "africa").price, 62);
  assert.equal(start(cat), "balance");
  state.balance = 26;
  state.shop.offers = [{ ...bunnyOffer }];
  assert.equal(start(cat), "ok");
  assert.equal(state.balance, 20);
  assert.equal(state.animals.length, 2);
  assert.equal(
    applyRanchAction(state, {
      kind: "buyAnimal",
      ...bunnyOffer,
      round: shopRound(state.shop),
    }),
    "ok",
  );
  assert.equal(state.animals.length, 3);
  assert.equal(state.balance, 14);
  assert.equal(settleStudyTrips(state, 6 * hour - 1), false);
  const rolls = [0.88, 0, 0.75, 0, 0];
  assert.equal(
    settleStudyTrips(state, 6 * hour, () => rolls.shift()),
    true,
  );
  assert.equal(settleStudyTrips(state, 6 * hour), false);
  const first = state.animals.at(-1);
  assert.equal(first.type, cat.type);
  assert.equal(first.size, "large");
  assert.equal(first.growthMs, 6 * hour);
  assert.equal(first.sex, "male");
  assert.equal(first.traits.length, 1);
  assert.equal(first.outside, false);
  assert.equal(appearanceGrade(first.type, first.color), "creative");
  assert.deepEqual(state.studyReturns, [
    {
      id: first.id,
      type: first.type,
      color: first.color,
      size: first.size,
      sex: first.sex,
      traits: first.traits,
    },
  ]);
  assert.notStrictEqual(state.studyReturns[0].traits, first.traits);
  assert(state.collectedCoats.cat.includes(first.color));
  assert.equal(
    ranchSalePrice(first),
    ranchSalePrice({ ...first, origin: "shop" }),
  );
  assert.deepEqual(cat.studyCompleted, { africa: 1 });
  assert.equal(ranchStudyTerms(cat, "africa").price, 7);
  assert.equal(ranchStudyTerms(cat, "africa").duration, 12 * hour);
  assert.equal(start(cat, 0, 6 * hour), "unchanged");

  assert.equal(start(cat, 1, 6 * hour), "ok");
  assert.equal(state.balance, 7);
  assert(settleStudyTrips(state, 18 * hour, () => 0.96));
  assert.equal(appearanceGrade("cat", state.animals.at(-1).color), "gold");
  assert.equal(start(cat, 2, 18 * hour), "unchanged");
  assert.deepEqual(
    state.studyReturns.map(({ id }) => id),
    [first.id, state.animals.at(-1).id],
  );
  const dismiss = { kind: "dismissStudyReturn", id: first.id };
  assert.equal(applyRanchAction(state, dismiss), "ok");
  assert.equal(applyRanchAction(state, dismiss), "unchanged");
  assert.deepEqual(
    state.studyReturns.map(({ id }) => id),
    [state.animals.at(-1).id],
  );

  for (const [completed, roll, grade] of [
    [0, 0.8799, "standard"],
    [0, 0.9799, "creative"],
    [0, 0.98, "gold"],
    [1, 0.7999, "standard"],
    [1, 0.8, "creative"],
    [1, 0.9599, "creative"],
  ]) {
    const fixture = fresh();
    const traveler = fixture.animals[1];
    traveler.studyCompleted = { africa: completed, europe: 1 };
    traveler.studyTrip = { destination: "africa", returnAt: 10_000 };
    assert(settleStudyTrips(fixture, 10_000, () => roll));
    const companion = fixture.animals.at(-1);
    assert.equal(companion.type, "fox");
    assert.equal(companion.size, "medium");
    assert.equal(companion.growthMs, 3 * hour);
    assert.equal(appearanceGrade(companion.type, companion.color), grade);
    assert.deepEqual(traveler.studyCompleted, {
      africa: completed + 1,
      europe: 1,
    });
  }
  for (const [type, { colors }] of Object.entries(catalog))
    for (const grade of ["standard", "creative", "gold"])
      assert(
        colors.some((color) => appearanceGrade(type, color) === grade),
        `${type} ${grade}`,
      );
}

function verifyAsiaStudy() {
  const load = loader();
  const { applyRanchAction, initialRanch, ranchStudyTerms, settleStudyTrips } =
    load("ranch-rules");
  const {
    inheritTraits,
    ranchTraits,
    traitRarity,
    rollTraitStudyEdit,
    traitStudyOdds,
  } = load("ranch-traits");
  const hour = 3_600_000;
  const { getTopPets } = load("pet-store");
  const save = initialRanch(getTopPets(), 0);
  const [cat] = save.animals;
  save.balance = 100;
  cat.traits = ["frail", "scholar"];
  cat.outside = true;
  assert.deepEqual(ranchStudyTerms(cat, "asia"), {
    price: 10,
    duration: 3 * hour,
  });
  assert.equal(ranchStudyTerms({ ...cat, type: "panda" }, "asia").price, 38);
  assert.equal(
    ranchStudyTerms(
      { ...cat, type: "panda", studyCompleted: { asia: 4 } },
      "asia",
    ).price,
    54,
  );
  assert.equal(
    ranchStudyTerms({ ...cat, studyCompleted: { asia: 50, europe: 2 } }, "asia")
      .price,
    110,
  );

  for (const trait of Object.keys(ranchTraits)) {
    const rarity = traitRarity(trait);
    const edit = rollTraitStudyEdit([trait], () => 0);
    if (rarity === "prized" || trait === "lateBloomer") {
      assert.equal(edit, undefined);
    } else {
      assert.equal(
        traitRarity(edit.to),
        { common: "rare", rare: "prized" }[rarity] ?? "common",
      );
      assert.equal(edit.chance, { common: 0.3, rare: 0.15 }[rarity] ?? 1);
    }
  }
  for (const [traits, rarity] of [
    [["wasteful", "frugal"], "common"],
    [["hardy", "vigorous"], "rare"],
    [["scholar", "erudite"], "prized"],
  ]) {
    const pool = Object.keys(ranchTraits).filter(
      (trait) => traitRarity(trait) === rarity && !traits.includes(trait),
    );
    const draws = pool.map((_, index) => {
      const rolls = [0, (index + 0.5) / pool.length];
      const edit = rollTraitStudyEdit(traits, () => rolls.shift());
      assert.equal(edit.from, traits[0]);
      return edit.to;
    });
    assert.deepEqual(draws, pool);
  }
  assert.deepEqual(traitStudyOdds(["frail", "scholar"]), {
    common: 1,
    rare: 0,
    prized: 0,
    unchanged: 0,
  });
  assert.deepEqual(traitStudyOdds(["hardy"]), {
    common: 0,
    rare: 0.3,
    prized: 0,
    unchanged: 0.7,
  });
  assert.deepEqual(traitStudyOdds(["scholar"]), {
    common: 0,
    rare: 0,
    prized: 0.15,
    unchanged: 0.85,
  });
  assert.equal(traitStudyOdds(["fortunate", "lateBloomer"]), undefined);

  let now = 0;
  const asiaBooking = { kind: "startStudy", id: cat.id, destination: "asia" };
  const book = (completed, random = () => 0) =>
    applyRanchAction(save, { ...asiaBooking, completed }, random, now);
  const unexpectedDraw = () =>
    assert.fail("Rejected bookings must not draw a trait");
  cat.size = "small";
  assert.equal(book(0, unexpectedDraw), "unavailable");
  cat.size = "medium";
  cat.traits = ["fortunate", "lateBloomer"];
  assert.equal(book(0, unexpectedDraw), "unchanged");
  assert.equal(save.balance, 100);
  cat.traits = ["frail", "scholar"];
  save.balance = 9;
  assert.equal(book(0, unexpectedDraw), "balance");
  assert.equal(save.balance, 9);
  save.balance = 100;
  for (const [traits, roll, chosen] of [
    [["scholar", "frail", "wasteful"], 0.499, "frail"],
    [["scholar", "frail", "wasteful"], 0.5, "wasteful"],
    [["hardy", "scholar", "fortunate"], 0.999, "scholar"],
  ]) {
    const state = structuredClone(save);
    const traveler = state.animals[0];
    traveler.traits = traits;
    assert.equal(
      applyRanchAction(
        state,
        { ...asiaBooking, completed: 0 },
        () => roll,
        now,
      ),
      "ok",
    );
    assert.equal(traveler.studyTrip.traitEdit.from, chosen);
  }
  const journeys = [
    ["frail", "hardy", 0.999, 0],
    ["hardy", "hardy", 0.3, 0.4],
    ["hardy", "vigorous", 0.299, 0.4],
    ["vigorous", "vigorous", 0.15, 0.5],
    ["vigorous", "robust", 0.149, 0.5],
  ];
  for (const [completed, [from, to, roll, targetRoll]] of journeys.entries()) {
    const bookingRolls = [0, targetRoll];
    assert.equal(
      book(completed, () => bookingRolls.shift()),
      "ok",
    );
    assert.equal(cat.studyTrip.traitEdit.from, from);
    assert.equal(book(completed, unexpectedDraw), "unchanged");
    assert.equal(cat.outside, false);
    assert.equal(cat.studyTrip.returnAt, now + 3 * hour);
    assert.equal(
      settleStudyTrips(save, cat.studyTrip.returnAt - 1, () => roll),
      false,
    );
    assert.deepEqual(cat.traits, [from, "scholar"]);
    now = cat.studyTrip.returnAt;
    assert.equal(
      settleStudyTrips(save, now, () => roll),
      true,
    );
    assert.equal(
      settleStudyTrips(save, now, () => roll),
      false,
    );
    assert.deepEqual(cat.traits, [to, "scholar"]);
    assert.deepEqual(cat.studyCompleted, { asia: completed + 1 });
    assert.equal(save.studyReturns.length, completed + 1);
    assert.equal(save.studyReturns.at(-1).previousTrait, from);
    assert.equal(save.studyReturns.at(-1).trait, to);
  }
  assert.deepEqual(cat.studiedTraits, ["robust"]);
  assert.equal(save.balance, 30);
  const rolls = [0, 0];
  assert.deepEqual(
    inheritTraits(cat.traits.slice(0, 1), [], () => rolls.shift() ?? 0.99, [
      cat.studiedTraits,
      undefined,
    ]),
    ["hardy"],
  );

  const existingTripSave = structuredClone(save);
  const traveler = existingTripSave.animals[0];
  traveler.traits = ["frail", "scholar"];
  traveler.studyTrip = {
    destination: "asia",
    returnAt: now,
    traitEdit: { from: "scholar", to: "erudite", chance: 0.15 },
  };
  assert.equal(
    settleStudyTrips(existingTripSave, now, () => 0.1),
    true,
  );
  assert.deepEqual(traveler.traits, ["frail", "erudite"]);
}

function verifyNorthAmericaStudy() {
  const load = loader();
  const { applyRanchAction, initialRanch, ranchStudyTerms, settleStudyTrips } =
    load("ranch-rules");
  const { coatEditOdds, rollCoatEdit } = load("ranch-study");
  const { appearanceGrade } = load("ranch-appearance");
  const { petColors } = load("pet-roster");
  const state = initialRanch({ enabled: true, pets: [] }, 0, () => 0);
  const [cat, fox] = state.animals;
  const original = cat.color;
  const colors = (grade) =>
    petColors.cat.filter((color) => appearanceGrade("cat", color) === grade);
  const [collectedColor] = colors("standard").filter(
    (color) => color !== original,
  );
  const [rareColor] = colors("creative");
  const [topColor] = colors("gold");
  const rareCat = { ...cat, color: rareColor };
  const booking = {
    kind: "startStudy",
    id: cat.id,
    destination: "northAmerica",
    completed: 0,
    expectedSamples: 0,
  };
  const start = (changes = {}, now = 0) =>
    applyRanchAction(state, { ...booking, ...changes }, () => 0, now);

  assert.equal(start(), "unavailable");
  Object.assign(cat, { size: "large", traits: ["scholar"], outside: true });
  assert.equal(ranchStudyTerms(cat, "northAmerica").price, 4);
  assert.equal(ranchStudyTerms(cat, "northAmerica").duration, 4.8 * hour);
  assert.equal(start(), "balance");
  state.balance = 4;
  cat.color = topColor;
  assert.equal(start(), "unavailable");
  cat.color = original;
  state.collectedCoats.cat = [original, collectedColor];
  state.coatSamples = { fox: 6 };
  assert.equal(start({ expectedSamples: 6 }), "unchanged");
  assert.equal(state.balance, 4);
  assert.equal(start(), "ok");
  assert.equal(state.balance, 0);
  assert.equal(cat.outside, false);
  assert.equal(start(), "unchanged");
  const { returnAt, coatEdit } = cat.studyTrip;
  assert.deepEqual(coatEdit.odds, {
    unchanged: 60,
    standard: 34,
    creative: 5,
    gold: 1,
  });
  assert.equal(coatEdit.contribution, 1);
  assert.equal(settleStudyTrips(state, returnAt - 1), false);
  state.coatSamples.cat = 4;
  const rolls = [0.8, 0];
  assert(settleStudyTrips(state, returnAt, () => rolls.shift()));
  assert.equal(cat.color, collectedColor);
  assert.equal(cat.northAmericaFirstCoatChanged, true);
  assert.deepEqual(cat.traits, ["scholar"]);
  assert.equal(state.animals[1], fox);
  assert.deepEqual(state.coatSamples, { cat: 5, fox: 6 });
  assert.deepEqual(state.collectedCoats.cat, [original, collectedColor]);
  assert.deepEqual(state.studyReturns, [
    {
      id: `northAmerica:${cat.id}:1`,
      type: cat.type,
      previousColor: original,
      color: collectedColor,
      contribution: 1,
      newCoat: false,
    },
  ]);
  assert.equal(settleStudyTrips(state, returnAt), false);
  assert.deepEqual(cat.studyCompleted, { northAmerica: 1 });
  const secondBooking = { completed: 1, expectedSamples: 5 };
  assert.equal(start(secondBooking, returnAt), "balance");
  state.balance = 4;
  cat.color = topColor;
  assert.equal(start(secondBooking, returnAt), "unavailable");
  cat.color = collectedColor;
  assert.equal(start(secondBooking, returnAt), "ok");
  assert.equal(state.balance, 0);
  const secondTrip = cat.studyTrip;
  assert.equal(secondTrip.returnAt, returnAt + 4.8 * hour);
  const baseline = coatEditOdds({ type: cat.type, color: collectedColor }, 5);
  assert.deepEqual(secondTrip.coatEdit.odds, {
    ...baseline,
    gold: baseline.gold / 2,
    unchanged: baseline.unchanged + baseline.gold / 2,
  });
  assert(settleStudyTrips(state, secondTrip.returnAt, () => 0));
  assert.equal(cat.color, collectedColor);
  assert.deepEqual(cat.studyCompleted, { northAmerica: 2 });
  assert.deepEqual(state.coatSamples, { cat: 6, fox: 6 });
  assert.deepEqual(
    state.studyReturns.map(({ id }) => id),
    [`northAmerica:${cat.id}:1`, `northAmerica:${cat.id}:2`],
  );
  state.balance = 4;
  assert.equal(
    start({ completed: 2, expectedSamples: 6 }, secondTrip.returnAt),
    "unchanged",
  );
  assert.equal(state.balance, 4);

  for (const [samples, standardTop, rareTop] of [
    [0, 1, 3],
    [4, 4.5, 9],
    [6, 5.2, 10.2],
  ]) {
    assert.equal(coatEditOdds(cat, samples).gold, standardTop);
    assert.equal(coatEditOdds(rareCat, samples).gold, rareTop);
    assert.equal(coatEditOdds(rareCat, samples).standard, 0);
  }
  for (const pet of [cat, rareCat]) {
    const odds = coatEditOdds(pet, 0);
    const rareRoll = [0.95, 0];
    const edited = rollCoatEdit(pet, odds, () => rareRoll.shift());
    assert.equal(appearanceGrade("cat", edited), "creative");
    assert.notEqual(edited, pet.color);
    assert.equal(
      rollCoatEdit(pet, odds, () => 0.999),
      topColor,
    );
  }
  petColors.cat = [original];
  assert.deepEqual(coatEditOdds({ ...cat, color: original }, 0), {
    unchanged: 100,
    standard: 0,
    creative: 0,
    gold: 0,
  });
}

function verifyNorthAmericaCoatGuarantee() {
  const load = loader();
  const { applyRanchAction, initialRanch, settleStudyTrips } =
    load("ranch-rules");
  const { coatEditOdds, northAmericaCoatGuaranteeGrade, rollCoatEdit } =
    load("ranch-study");
  const { appearanceGrade } = load("ranch-appearance");
  const { petColors } = load("pet-roster");

  for (const grade of ["standard", "creative"]) {
    const save = initialRanch({ enabled: true, pets: [] }, 0, () => 0);
    const [pet] = save.animals;
    const original = petColors.cat.find(
      (color) => appearanceGrade("cat", color) === grade,
    );
    Object.assign(pet, { size: "large", color: original, traits: [] });
    save.balance = 20;
    save.collectedCoats.cat = [original];
    const booking = {
      kind: "startStudy",
      id: pet.id,
      destination: "northAmerica",
    };
    assert.equal(
      applyRanchAction(
        save,
        { ...booking, completed: 0, expectedSamples: 0 },
        () => 0,
        0,
      ),
      "ok",
    );
    assert.equal(pet.studyTrip.coatEdit.odds.unchanged, 60);
    const firstReturn = pet.studyTrip.returnAt;
    assert(settleStudyTrips(save, firstReturn, () => 0));
    assert.equal(pet.color, original);
    assert.equal(pet.northAmericaFirstCoatChanged, false);
    assert.equal(northAmericaCoatGuaranteeGrade(pet), grade);

    const samples = save.coatSamples.cat;
    const baseline = coatEditOdds({ type: pet.type, color: original }, samples);
    assert.equal(
      applyRanchAction(
        save,
        { ...booking, completed: 1, expectedSamples: samples },
        () => 0,
        firstReturn,
      ),
      "ok",
    );
    const secondTrip = pet.studyTrip;
    assert.deepEqual(secondTrip.coatEdit.odds, {
      ...baseline,
      gold: baseline.gold / 2,
      [grade]: baseline[grade] + (baseline.unchanged + baseline.gold / 2),
      unchanged: 0,
    });
    const secondOdds = secondTrip.coatEdit.odds;
    assert.equal(
      appearanceGrade(
        "cat",
        rollCoatEdit(pet, secondOdds, () => 0.999),
      ),
      "gold",
    );
    if (grade === "standard") {
      const rareRoll = [1 - (secondOdds.gold + baseline.creative / 2) / 100, 0];
      assert.equal(
        appearanceGrade(
          "cat",
          rollCoatEdit(pet, secondOdds, () => rareRoll.shift()),
        ),
        "creative",
      );
    }
    assert(settleStudyTrips(save, secondTrip.returnAt, () => 0));
    assert.notEqual(pet.color, original);
    assert.equal(appearanceGrade("cat", pet.color), grade);
    assert.deepEqual(save.collectedCoats.cat, [original, pet.color]);
    const secondResult = save.studyReturns.at(-1);
    assert.equal(secondResult.previousColor, original);
    assert.equal(secondResult.color, pet.color);
    assert.equal(secondResult.newCoat, true);
  }

  const color = petColors.cat.find(
    (coat) => appearanceGrade("cat", coat) === "standard",
  );
  petColors.cat = petColors.cat.filter(
    (coat) => coat === color || appearanceGrade("cat", coat) !== "standard",
  );
  const pet = {
    type: "cat",
    color,
    studyCompleted: { northAmerica: 1 },
    northAmericaFirstCoatChanged: false,
  };
  assert.equal(northAmericaCoatGuaranteeGrade(pet), undefined);
  const baseline = coatEditOdds({ type: pet.type, color }, 4);
  assert.deepEqual(coatEditOdds(pet, 4), {
    ...baseline,
    gold: baseline.gold / 2,
    unchanged: baseline.unchanged + baseline.gold / 2,
  });
}

function verifyCrownDrops() {
  const load = loader();
  const {
    applyRanchAction,
    initialRanch,
    settleOfflineCrowns,
    shopOddsWithCrowns,
  } = load("ranch-rules");
  const { crownDropInterval, offlineCrownRate } = load("ranch-study");
  const offlineInterval = crownDropInterval / offlineCrownRate;
  const fresh = () =>
    initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0, () => 0);
  const hit = () => 0;

  function online(save, pet, offset, duration, random) {
    for (let from = offset; from < offset + duration; from += 30_000) {
      applyRanchAction(
        save,
        {
          kind: "play",
          samples: [
            {
              id: pet.id,
              side: "left",
              position: 0.25,
              railOffsetY: -42,
              from,
              until: Math.min(offset + duration, from + 30_000),
            },
          ],
        },
        random,
      );
    }
  }

  for (const [term, chance, limit] of [
    [1, 0.1, 2],
    [2, 0.25, 3],
  ]) {
    for (const mode of ["online", "offline"]) {
      const save = fresh();
      const [pet] = save.animals;
      pet.outside = true;
      pet.studyCompleted = { europe: term };
      save.coins = Array.from({ length: 5 }, (_, id) => ({
        id,
        animal: pet.id,
        side: "left",
        position: 0.5,
      }));
      const period = mode === "online" ? crownDropInterval : offlineInterval;
      let now = 0;
      const advance = (elapsed, roll = 0) => {
        if (mode === "online") online(save, pet, now, elapsed, () => roll);
        else settleOfflineCrowns(save, elapsed, () => roll);
        now += elapsed;
      };
      advance(period - 1);
      assert.equal(save.crowns.length, 0);
      advance(1, chance);
      assert.equal(
        save.crowns.length,
        0,
        `${mode} misses exactly at chance ${chance}`,
      );
      advance(period, chance - 0.001);
      assert.equal(save.crowns.length, 1);
      assert.equal(
        save.crowns[0].railOffsetY,
        mode === "online" ? -42 : undefined,
      );
      advance(limit * period);
      assert.equal(save.crowns.length, limit);
      if (mode === "online") settleOfflineCrowns(save, offlineInterval, hit);
      else online(save, pet, now, crownDropInterval, hit);
      assert.equal(
        save.crowns.length,
        limit,
        "both modes share the same slots",
      );
      const priorOdds = shopOddsWithCrowns(save.collectedCrowns);
      for (const { id } of save.crowns.slice()) {
        const pickup = { kind: "pickupCrown", id };
        assert.equal(applyRanchAction(save, pickup), "ok");
        assert.equal(applyRanchAction(save, pickup), "unchanged");
      }
      assert.equal(save.balance, 0);
      assert.equal(save.coins.length, 5);
      assert.equal(save.collectedCrowns, limit);
      const boostedOdds = shopOddsWithCrowns(save.collectedCrowns);
      assert(
        boostedOdds.creative > priorOdds.creative &&
          boostedOdds.gold > priorOdds.gold,
      );
    }
  }

  for (const mode of ["online", "offline"]) {
    const crowded = fresh();
    const [first, second] = crowded.animals;
    first.outside = second.outside = true;
    first.studyCompleted = { europe: 1 };
    second.studyCompleted = { europe: 2 };
    const duration = 4 * crownDropInterval;
    if (mode === "online") {
      online(crowded, first, 0, duration, hit);
      online(crowded, second, 0, duration, hit);
    } else {
      assert.equal(
        settleOfflineCrowns(crowded, 4 * offlineInterval, hit),
        true,
      );
    }
    const pending = (pet) =>
      crowded.crowns.filter(({ animal }) => animal === pet.id);
    assert.equal(pending(first).length, 2, mode);
    assert.equal(pending(second).length, 3, mode);
    const [{ id }] = pending(second);
    assert.equal(applyRanchAction(crowded, { kind: "pickupCrown", id }), "ok");
    if (mode === "online")
      online(crowded, second, duration, crownDropInterval, hit);
    else assert.equal(settleOfflineCrowns(crowded, offlineInterval, hit), true);
    assert.equal(pending(first).length, 2, mode);
    assert.equal(pending(second).length, 3, mode);
  }
}

function verifyStageCoinChances() {
  const { initialRanch, settleOfflineCoins, applyRanchAction } =
    loader()("ranch-rules");
  for (const [size, chance] of [
    ["small", 0.25],
    ["medium", 0.35],
    ["large", 0.5],
  ]) {
    const seed = initialRanch(
      { enabled: true, pointerThrow: false, pets: [] },
      0,
    );
    const fox = seed.animals[1];
    fox.traits = [];
    fox.outside = true;
    fox.size = size;
    const play = {
      kind: "play",
      samples: [
        { id: fox.id, side: "right", position: 0.5, from: 0, until: 30_000 },
      ],
    };
    for (const [roll, drops] of [
      [chance - 0.001, 1],
      [chance, 0],
    ]) {
      const online = structuredClone(seed);
      const offline = structuredClone(seed);
      applyRanchAction(online, play, () => roll);
      settleOfflineCoins(offline, 120_000, { random: () => roll });
      assert.equal(online.coins.length, drops, `${size} foreground roll`);
      assert.equal(offline.coins.length, drops, `${size} offline roll`);
    }
  }
}

function verifyDiamondDrops() {
  const {
    initialRanch,
    settleOfflineCoins,
    applyRanchAction,
    ranchCoinProduction,
  } = loader()("ranch-rules");
  for (const [color, chance] of [
    ["creative-mirror-lake-cat", 0.03],
    ["creative-snowy-night-cat", 0.06],
    ["orange-tabby", 0],
  ]) {
    const seed = withoutTraits(
      initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0),
    );
    const [cat] = seed.animals;
    Object.assign(cat, { color, outside: true });
    const play = {
      kind: "play",
      samples: [
        { id: cat.id, side: "left", position: 0.5, from: 0, until: 30_000 },
      ],
    };
    for (const [roll, expected] of chance
      ? [
          [chance - 0.001, true],
          [chance, undefined],
        ]
      : [[0, undefined]]) {
      for (const offline of [false, true]) {
        const state = structuredClone(seed);
        const rolls = chance ? [0, roll] : [0];
        const random = () => {
          assert(rolls.length, "only eligible drops roll for a diamond");
          return rolls.shift();
        };
        if (offline) assert(settleOfflineCoins(state, 120_000, { random }));
        else applyRanchAction(state, play, random, 30_000);
        assert.equal(rolls.length, 0);
        assert.equal(state.coins.length, 1, "a diamond replaces the coin");
        assert.equal(state.coins[0].diamond, expected);
        assert.equal(state.balance, 0);
        const value = expected ? 10 : 1;
        const [producer, other] = state.animals;
        assert.equal(ranchCoinProduction(producer, state.coins), value);
        assert.equal(ranchCoinProduction(other, state.coins), 0);
        const pickup = { kind: "pickup", id: state.coins[0].id };
        assert.equal(applyRanchAction(state, pickup), "ok");
        assert.equal(applyRanchAction(state, pickup), "unchanged");
        assert.equal(state.balance, value);
        assert.equal(ranchCoinProduction(producer, state.coins), value);
      }
    }
  }
}

function verifyOfflineCoinStageTransitions() {
  const load = loader();
  const { initialRanch, settleOfflineCoins } = load("ranch-rules");
  const { settleGrowth } = load("ranch-growth");
  const fresh = () =>
    withoutTraits(
      initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0),
    );

  for (const offlineUntilAdult of [120_000, 120_001]) {
    const save = fresh();
    const [cat] = save.animals;
    cat.outside = true;
    const online = 30_000;
    save.growthClock.visibleUntil.tab = online;
    cat.growthMs = 6 * hour - online * 1.5 - offlineUntilAdult * 0.75;
    const elapsed = 122_000;
    const growth = settleGrowth(save, online + elapsed);
    assert.equal(cat.size, "large");
    assert.equal(
      settleOfflineCoins(save, elapsed, { growth, random: () => 0.4 }),
      offlineUntilAdult === 120_000,
      "the roll changes to the adult probability at the growth boundary",
    );
  }

  for (const [draws, drops] of [
    [[0.26, 0.34, 1, 1], 1],
    [[0.26, 1, 0.4], 1],
    [[0.26, 1, 0.5], 0],
    [[0, 1, 0.4], 2],
  ]) {
    const save = fresh();
    const fox = save.animals[1];
    fox.outside = true;
    const untilSubadult = 180_000;
    fox.growthMs = 3 * hour - untilSubadult * 0.75;
    const elapsed = untilSubadult + 8 * hour + 60_000;
    const growth = settleGrowth(save, elapsed);
    assert.equal(fox.size, "large");
    // A draw of 1 forces every roll in one stage to miss.
    const random = () => {
      assert(draws.length, "unexpected draw after the final roll");
      return draws.shift();
    };
    assert.equal(
      settleOfflineCoins(save, elapsed, { growth, random }),
      drops > 0,
    );
    assert.equal(save.coins.length, drops);
    assert.equal(draws.length, 0, "sample the stages in chronological order");
  }

  const save = fresh();
  const fox = save.animals[1];
  fox.outside = true;
  fox.growthMs = 3 * hour - 180_000 * 0.75;
  const growth = settleGrowth(save, 240_000);
  assert.equal(fox.size, "medium");
  assert.equal(
    settleOfflineCoins(save, 120_000, { growth, random: () => 0.3 }),
    true,
    "a late coin checkpoint skips the ineligible start of the growth interval",
  );
}

function verifyOfflineCoinRules() {
  const { initialRanch, settleOfflineCoins, applyRanchAction } =
    loader()("ranch-rules");
  const fresh = () =>
    withoutTraits(
      initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0),
    );
  const state = fresh();
  const [cat, fox] = state.animals;
  const standardCoat = fox.color;
  fox.outside = true;
  const hit = { random: () => 0 };
  assert.equal(settleOfflineCoins(state, 119_999, hit), false);
  assert.equal(settleOfflineCoins(state, 1, hit), true);
  assert.deepEqual(state.coins, [
    { id: 1, animal: fox.id, side: "right", position: 0.5 },
  ]);
  assert.equal(cat.playTime, 0);
  assert.equal(state.balance, 0);
  fox.color = "creative-ghostfire-fox";
  assert.equal(settleOfflineCoins(state, 120_000, hit), true);
  assert.equal(state.coins[1].diamond, true);
  assert.equal(settleOfflineCoins(state, 120_000, hit), false);
  assert.equal(applyRanchAction(state, { kind: "pickup", id: 1 }), "ok");
  assert.equal(state.balance, 1);
  const play = (save, id, from, duration = 30_000) =>
    applyRanchAction(
      save,
      {
        kind: "play",
        samples: [
          { id, side: "left", position: 0.3, from, until: from + duration },
        ],
      },
      hit.random,
    );
  play(state, fox.id, 0);
  assert.deepEqual(
    state.coins.map(({ id }) => id),
    [2, 3],
  );
  assert.equal(state.coins[1].diamond, true);
  assert.equal(applyRanchAction(state, { kind: "pickup", id: 2 }), "ok");
  assert.equal(state.balance, 11);
  assert.equal(applyRanchAction(state, { kind: "pickup", id: 3 }), "ok");
  fox.color = standardCoat;
  assert.equal(
    settleOfflineCoins(state, 120_000, { random: () => 0.25 }),
    false,
  );
  assert.equal(
    settleOfflineCoins(state, 240_000, { random: () => 0.25 }),
    true,
  );
  assert.equal(applyRanchAction(state, { kind: "pickup", id: 4 }), "ok");
  state.enabled = false;
  assert.equal(settleOfflineCoins(state, 120_000, hit), false);
  assert.equal(fox.playTime, 0);
  state.enabled = true;
  settleOfflineCoins(state, 80_000, hit);
  play(state, fox.id, 30_000, 10_000);
  assert.deepEqual(state.coins, [
    { id: 5, animal: fox.id, side: "left", position: 0.3 },
  ]);

  const crowded = fresh();
  crowded.animals = Array.from({ length: 8 }, (_, i) => ({
    ...fox,
    id: `pet-${i}`,
    color: i % 2 === 0 ? "creative-ghostfire-fox" : fox.color,
    outside: i < 7,
    playTime: i * 1000,
    recentPlay: [],
  }));
  const withPending = structuredClone(crowded);
  const firstRound = Array.from({ length: 7 }, (_, i) => `pet-${6 - i}`);
  assert.equal(settleOfflineCoins(crowded, 30 * hour, hit), true);
  assert.deepEqual(
    crowded.coins.map(({ animal }) => animal),
    [...firstRound, ...firstRound],
  );
  assert.equal(crowded.coins.filter(({ diamond }) => diamond).length, 8);
  assert.equal(settleOfflineCoins(crowded, 30 * hour, hit), false);

  withPending.coins.push({
    id: 1,
    animal: "pet-7",
    side: "left",
    position: 0.5,
  });
  withPending.nextCoin = 2;
  assert.equal(settleOfflineCoins(withPending, 30 * hour, hit), true);
  assert.deepEqual(
    withPending.coins.map(({ animal }) => animal),
    ["pet-7", ...firstRound, ...firstRound.slice(0, -1)],
  );

  const eighth = crowded.animals[7];
  eighth.outside = true;
  play(crowded, eighth.id, 0);
  assert.equal(crowded.coins.length, 14);
  assert(!crowded.coins.some(({ animal }) => animal === eighth.id));

  assert.equal(applyRanchAction(crowded, { kind: "pickup", id: 1 }), "ok");
  play(crowded, eighth.id, 30_000);
  assert.equal(crowded.coins.length, 14);
  assert.equal(applyRanchAction(crowded, { kind: "pickup", id: 2 }), "ok");
  eighth.color = "creative-ghostfire-fox";
  play(crowded, eighth.id, 60_000);
  assert.equal(crowded.coins.length, 14);
  assert.deepEqual(
    crowded.coins
      .filter(({ animal }) => animal === eighth.id)
      .map(({ diamond }) => diamond),
    [undefined, true],
  );

  assert.equal(applyRanchAction(crowded, { kind: "pickup", id: 3 }), "ok");
  play(crowded, eighth.id, 90_000);
  assert.equal(
    crowded.coins.length,
    13,
    "an animal with two drops cannot fill a free slot",
  );
}

function verifyAppearanceGrades() {
  const load = loader();
  const { catalog } = load("pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  for (const [type, { colors }] of Object.entries(catalog)) {
    const specials = colors.filter((color) => color.startsWith("creative-"));
    assert.deepEqual(
      specials.map((color) => appearanceGrade(type, color)).sort(),
      ["creative", "creative", "creative", "gold"],
      type,
    );
    for (const color of colors.filter((color) => !specials.includes(color)))
      assert.equal(
        appearanceGrade(type, color),
        "standard",
        `${type}/${color}`,
      );
  }
  assert.equal(appearanceGrade("bear", "creative-lava-rock-bear"), "gold");
  assert.equal(appearanceGrade("dragonfly", "creative-aurora-wings"), "gold");
}

function verifySquirrelPricing() {
  const load = loader();
  const { catalog } = load("pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  const {
    applyRanchAction,
    initialRanch,
    ranchSalePrice,
    ranchShopPrice,
    ranchStudyTerms,
    shopRound,
  } = load("ranch-rules");
  const state = initialRanch({ enabled: true, pets: [] }, 0, () => 0);
  const [standard, creative, gold] = ["standard", "creative", "gold"].map(
    (grade) =>
      catalog.squirrel.colors.find(
        (color) => appearanceGrade("squirrel", color) === grade,
      ),
  );
  const offers = [standard, creative, gold].map((color, index) => ({
    type: "squirrel",
    color,
    sex: index === 0 ? "female" : "male",
  }));
  assert.deepEqual(offers.map(ranchShopPrice), [18, 24, 29]);
  state.shop.offers = offers;
  state.balance = 100;
  const round = shopRound(state.shop);
  const apply = (save, action) => applyRanchAction(save, action, () => 0, 0);
  for (const offer of offers.slice(0, 2))
    assert.equal(apply(state, { kind: "buyAnimal", ...offer, round }), "ok");
  assert.equal(state.balance, 58);

  const [first, second] = state.animals.slice(-2);
  assert.deepEqual([first.purchasePrice, second.purchasePrice], [18, 24]);
  const sale = structuredClone(state);
  assert.equal(ranchSalePrice(first), 8);
  assert.equal(
    apply(sale, { kind: "sellAnimal", id: first.id, price: 8 }),
    "ok",
  );
  assert.equal(sale.balance, 66);
  assert.equal(ranchSalePrice({ ...first, size: "medium" }), 10);

  first.size = second.size = "large";
  assert.equal(ranchSalePrice(first), 20);
  assert.equal(ranchSalePrice(second), 27);
  assert.equal(ranchSalePrice({ ...second, color: standard }), 27);
  assert.equal(ranchSalePrice({ ...first, color: gold }), 20);
  const { purchasePrice: _purchasePrice, ...oldPurchase } = first;
  assert.equal(ranchSalePrice(oldPurchase), 13);

  const study = structuredClone(state);
  assert.equal(ranchStudyTerms(first, "northAmerica").price, 11);
  assert.equal(
    apply(study, {
      kind: "startStudy",
      id: first.id,
      destination: "northAmerica",
      expectedSamples: 0,
      completed: 0,
    }),
    "ok",
  );
  assert.equal(study.balance, 47);

  assert.equal(
    apply(state, { kind: "startBreeding", parents: [first.id, second.id] }),
    "ok",
  );
  assert.equal(state.breeding[0].fee, 5);
  assert.equal(state.balance, 53);
}

function verifyShopRotation() {
  const load = loader();
  const { catalog } = load("pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  const {
    affordableOffer,
    collectedSpeciesCount,
    initialRanch,
    migrateRanch,
    applyRanchAction,
    ranchAnimalPrice,
    ranchSalePrice,
    ranchShopOdds,
    ranchShopPrice,
    ranchShopTier,
    ranchShopTiers,
    shopOfferCount,
    settleRanchShop,
    shopRound,
  } = load("ranch-rules");
  const fresh = (random = () => 0) =>
    initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0, random);
  const key = ({ type, color }) => `${type}/${color}`;
  const allSpecies = ranchShopTiers.flatMap(({ species }) => species);
  const collection = (species) =>
    Object.fromEntries(
      species.map((type) => [type, [catalog[type].colors[0]]]),
    );
  assert.deepEqual(
    ranchShopTiers.map(({ minSpecies }) => minSpecies),
    [0, 10, 15, 20],
  );
  assert.deepEqual(allSpecies.toSorted(), Object.keys(catalog).sort());
  assert.deepEqual(
    ranchShopTiers.map(({ species }) =>
      Object.fromEntries(species.map((type) => [type, ranchAnimalPrice(type)])),
    ),
    [
      {
        cat: 6,
        bunny: 6,
        chicken: 6,
        fox: 12,
        dog: 12,
        puppy: 12,
        mouse: 12,
        turtle: 16,
        frog: 16,
        goat: 18,
        squirrel: 18,
        pig: 20,
        sheep: 20,
      },
      { crow: 24, "baby-fox": 24, piglet: 24, "baby-hedgehog": 28, deer: 32 },
      {
        bat: 35,
        crane: 38,
        dragonfly: 40,
        "baby-axolotl": 45,
        "baby-otter": 45,
      },
      {
        falcon: 55,
        raccoon: 55,
        lion: 65,
        owl: 65,
        parrot: 65,
        panda: 75,
        tiger: 75,
        wolf: 75,
        bear: 75,
      },
    ],
  );

  const earlyShop = fresh();
  earlyShop.balance = 19;
  const chicken = { type: "chicken", color: "red-brown", sex: "male" };
  const purpleFox = {
    type: "fox",
    color: "creative-maple-smoke-fox",
    sex: "female",
  };
  const chickenCoat = (grade) =>
    catalog.chicken.colors.find(
      (color) => appearanceGrade("chicken", color) === grade,
    );
  const goldChicken = { ...chicken, color: chickenCoat("gold") };
  earlyShop.shop.offers = [chicken, purpleFox, goldChicken];
  assert.deepEqual(earlyShop.shop.offers.map(ranchShopPrice), [6, 16, 10]);
  const buyEarly = (offer) =>
    applyRanchAction(earlyShop, {
      kind: "buyAnimal",
      ...offer,
      round: shopRound(earlyShop.shop),
    });
  assert.equal(buyEarly(chicken), "ok");
  assert.equal(earlyShop.balance, 13);
  assert.equal(buyEarly(purpleFox), "balance");
  assert.equal(earlyShop.balance, 13);
  assert.equal(purpleFox.sold, undefined);
  earlyShop.balance = 26;
  assert.equal(buyEarly(purpleFox), "ok");
  assert.equal(earlyShop.balance, 10);
  assert.equal(buyEarly(goldChicken), "ok");
  assert.equal(earlyShop.balance, 0);
  const purchasedGold = earlyShop.animals.at(-1);
  assert.equal(ranchSalePrice({ ...purchasedGold, size: "large" }), 11);
  assert.equal(
    applyRanchAction(earlyShop, {
      kind: "sellAnimal",
      id: purchasedGold.id,
      price: 5,
    }),
    "ok",
  );
  assert.equal(earlyShop.balance, 5);
  assert(!earlyShop.animals.includes(purchasedGold));
  assert(earlyShop.collectedCoats.chicken.includes(goldChicken.color));

  const emptyRanch = fresh();
  const purpleChicken = {
    ...chicken,
    color: chickenCoat("creative"),
    sold: false,
  };
  delete emptyRanch.starterOffer;
  emptyRanch.animals = [];
  emptyRanch.shop.offers = [purpleChicken];
  assert.equal(affordableOffer(emptyRanch, 7), undefined);
  assert.equal(affordableOffer(emptyRanch, 8), purpleChicken);
  emptyRanch.balance = 8;
  assert.equal(
    settleRanchShop(emptyRanch, hour, () => 0.999),
    true,
  );
  assert.equal(affordableOffer(emptyRanch, 8), purpleChicken);

  const milestones = [
    [0, 1, 3],
    [9, 1, 3],
    [10, 2, 6],
    [14, 2, 6],
    [15, 3, 6],
    [19, 3, 6],
    [20, 4, 9],
    [21, 4, 9],
  ];
  const grades = [
    ["standard", 0.1],
    ["creative", 0.95],
    ["gold", 0.9975],
  ];
  for (const [speciesCount, tierCount, offerCount] of milestones) {
    assert.equal(ranchShopTier(speciesCount), ranchShopTiers[tierCount - 1]);
    assert.equal(shopOfferCount(speciesCount), offerCount);
    const species = ranchShopTiers
      .slice(0, tierCount)
      .flatMap((tier) => tier.species);
    const appearances = species.flatMap((type) =>
      catalog[type].colors.map((color) => ({ type, color })),
    );
    for (const [grade, roll] of grades) {
      const eligible = appearances.filter(
        ({ type, color }) => appearanceGrade(type, color) === grade,
      );
      const drawn = new Set();
      assert(
        eligible.length >= 2 * shopOfferCount(speciesCount, 3),
        `enough ${grade} appearances to replace a round`,
      );
      for (let index = 0; index < eligible.length; index++) {
        const ranch = fresh();
        ranch.collectedCoats = collection(allSpecies.slice(0, speciesCount));
        ranch.shop.offers = [];
        let calls = 0;
        settleRanchShop(ranch, hour, () =>
          calls++ % 2 === 0 ? roll : (index + 0.5) / eligible.length,
        );
        const { offers } = ranch.shop;
        const keys = new Set(eligible.map(key));
        assert.equal(new Set(offers.map(key)).size, offerCount);
        assert(offers.every((offer) => keys.has(key(offer))));
        drawn.add(key(offers[0]));
      }
      assert.deepEqual(drawn, new Set(eligible.map(key)));
    }
  }

  const legacyStock = fresh();
  const crow = { type: "crow", color: catalog.crow.colors[0], sex: "male" };
  delete legacyStock.starterOffer;
  legacyStock.animals = [];
  legacyStock.shop.offers = [crow];
  legacyStock.balance = ranchShopPrice(crow);
  assert.equal(affordableOffer(legacyStock, legacyStock.balance), crow);
  const currentRound = structuredClone(legacyStock);
  assert.equal(
    applyRanchAction(currentRound, {
      kind: "buyAnimal",
      ...crow,
      round: shopRound(currentRound.shop),
    }),
    "ok",
  );
  const goldOffers = ranchShopTiers[0].species.flatMap((type) =>
    catalog[type].colors
      .filter((color) => appearanceGrade(type, color) === "gold")
      .map((color) => ({ type, color })),
  );
  const expensiveDraw = Array.from({ length: shopOfferCount(0) }, () => {
    const index = goldOffers.findIndex(
      (offer) => ranchShopPrice(offer) > legacyStock.balance,
    );
    assert(index >= 0);
    const roll = (index + 0.5) / goldOffers.length;
    goldOffers.splice(index, 1);
    return [0.999, roll];
  }).flat();
  assert.equal(
    settleRanchShop(legacyStock, hour, () => expensiveDraw.shift() ?? 0),
    true,
  );
  assert(legacyStock.shop.offers.every(({ type }) => type !== "crow"));
  assert.equal(
    affordableOffer(legacyStock, legacyStock.balance)?.type,
    "bunny",
  );

  for (const [index, tier] of ranchShopTiers.entries()) {
    if (!index) continue;
    const accessible = ranchShopTiers
      .slice(0, index)
      .flatMap(({ species }) => species);
    assert.equal(accessible.length - tier.minSpecies, 3);
    const ranch = fresh();
    const seen = accessible.slice(0, tier.minSpecies - 1);
    ranch.collectedCoats = collection(seen);
    ranch.collectedCoats.cat = catalog.cat.colors.slice();
    ranch.animals = Array.from({ length: 20 }, (_, index) => ({
      ...ranch.animals[0],
      id: String(index),
    }));
    assert.equal(
      collectedSpeciesCount(ranch.collectedCoats),
      tier.minSpecies - 1,
    );
    const type = accessible[tier.minSpecies - 1];
    ranch.shop.offers[0] = {
      type,
      color: catalog[type].colors[0],
      sex: "female",
    };
    ranch.balance = 100;
    const initialOffers = structuredClone(ranch.shop.offers);
    const round = shopRound(ranch.shop);
    assert.equal(
      applyRanchAction(ranch, {
        kind: "buyAnimal",
        ...initialOffers[0],
        round,
      }),
      "ok",
    );
    assert.equal(collectedSpeciesCount(ranch.collectedCoats), tier.minSpecies);
    assert.equal(shopRound(ranch.shop), round);
    initialOffers[0].sold = true;
    assert.deepEqual(ranch.shop.offers, initialOffers);
    assert.equal(
      applyRanchAction(ranch, { kind: "refreshShop", round }, () => 0.9975),
      "ok",
    );
    assert(tier.species.includes(ranch.shop.offers[0].type));

    const purchased = ranch.animals.at(-1);
    const paidRound = structuredClone(ranch.shop);
    assert.equal(
      applyRanchAction(ranch, {
        kind: "sellAnimal",
        id: purchased.id,
        price: ranchSalePrice(purchased),
      }),
      "ok",
    );
    assert.equal(ranch.animals.length, 20);
    assert.equal(collectedSpeciesCount(ranch.collectedCoats), tier.minSpecies);
    assert.deepEqual(ranch.shop, paidRound);
    let calls = 0;
    assert.equal(
      settleRanchShop(ranch, hour, () => (calls++ % 2 === 0 ? 0 : 0.999)),
      true,
    );
    assert(tier.species.includes(ranch.shop.offers[0].type));
  }

  const counts = { standard: 0, creative: 0, gold: 0 };
  for (let roll = 0; roll < 200; roll++) {
    const { offers } = fresh(() => (roll + 0.5) / 200).shop;
    for (const { type, color } of offers)
      counts[appearanceGrade(type, color)]++;
  }
  assert.deepEqual(ranchShopOdds, { standard: 90, creative: 9.5, gold: 0.5 });
  assert.deepEqual(counts, { standard: 540, creative: 57, gold: 3 });
  const goldOnly = fresh(() => 0.9975);
  const previous = new Set(goldOnly.shop.offers.map(key));
  settleRanchShop(goldOnly, hour, () => 0.9975);
  assert.equal(goldOnly.shop.offers.length, 3);
  assert(goldOnly.shop.offers.every((offer) => !previous.has(key(offer))));

  const expanded = fresh();
  const buyShopSlot = (extraSlots) =>
    applyRanchAction(
      expanded,
      { kind: "buyShopSlot", extraSlots },
      () => 0.9975,
    );
  expanded.balance = 300;
  expanded.collectedCoats = collection(allSpecies.slice(0, 19));
  assert.equal(buyShopSlot(0), "unchanged");
  assert.equal(expanded.balance, 300);
  expanded.collectedCoats = collection(allSpecies.slice(0, 20));
  settleRanchShop(expanded, hour, () => 0.9975);
  const expandedRound = shopRound(expanded.shop);
  expanded.shop.offers[0].sold = true;
  const initialStock = structuredClone(expanded.shop.offers);
  assert.equal(initialStock.length, 9);
  expanded.balance = 99;
  assert.equal(buyShopSlot(0), "balance");
  assert.equal(expanded.balance, 99);
  expanded.balance = 300;
  for (let extraSlots = 0; extraSlots < 3; extraSlots++) {
    assert.equal(buyShopSlot(extraSlots), "ok");
    assert.equal(buyShopSlot(extraSlots), "unchanged");
    assert.equal(expanded.shop.extraSlots, extraSlots + 1);
    assert.equal(expanded.shop.offers.length, 10 + extraSlots);
    assert.equal(expanded.balance, 200 - extraSlots * 100);
  }
  assert.equal(buyShopSlot(3), "unchanged");
  assert.equal(expanded.slots, 2);
  assert.equal(shopRound(expanded.shop), expandedRound);
  assert.deepEqual(expanded.shop.offers.slice(0, 9), initialStock);
  const expandedStock = new Set(expanded.shop.offers.map(key));
  assert.equal(expandedStock.size, 12);
  settleRanchShop(expanded, 2 * hour, () => 0.9975);
  assert.equal(expanded.shop.offers.length, 12);
  assert.equal(new Set(expanded.shop.offers.map(key)).size, 12);
  assert(expanded.shop.offers.every((offer) => !expandedStock.has(key(offer))));

  const state = fresh();
  const apply = (action) => applyRanchAction(state, action, () => 0);
  const paid = { kind: "refreshShop", round: shopRound(state.shop) };
  const oldPurchase = {
    kind: "buyAnimal",
    ...state.shop.offers[0],
    round: paid.round,
  };
  state.balance = 1;
  assert.equal(apply(paid), "balance");
  assert.equal(state.balance, 1);
  state.balance = 2;
  assert.equal(apply(paid), "ok");
  assert.equal(state.balance, 0);
  assert.equal(state.shop.nextRefresh, hour);
  assert.equal(apply({ ...paid, round: shopRound(state.shop) }), "unchanged");
  assert.equal(apply(oldPurchase), "unchanged");
  assert.equal(settleRanchShop(state, hour - 1), false);
  assert.equal(
    settleRanchShop(state, 4 * hour + 123, () => 0),
    true,
  );
  assert.equal(state.shop.nextRefresh, 5 * hour);
  assert.equal(state.shop.paid, false);
  assert.equal(settleRanchShop(state, hour), false);
  state.balance = 500;
  const buy = {
    kind: "buyAnimal",
    ...state.shop.offers[0],
    round: shopRound(state.shop),
  };
  assert.equal(apply({ ...buy, color: "invalid" }), "unchanged");
  assert.equal(apply(buy), "ok");
  assert.equal(apply(buy), "unchanged");

  const { shop: _shop, ...data } = state;
  const legacy = { ...data, version: 2, balance: 42 };
  const migrated = migrateRanch(legacy, hour, () => 0);
  assert.equal(migrated.animals.length, legacy.animals.length);
  assert.equal(Object.hasOwn(migrated, "capacity"), false);
  const legacyFields = ({
    sex: _sex,
    traits: _traits,
    origin: _origin,
    ...pet
  }) => pet;
  assert.deepEqual(
    migrated.animals.map(legacyFields),
    legacy.animals.map(legacyFields),
  );
  assert.deepEqual(migrated.growthClock, legacy.growthClock);
  assert.equal(migrated.balance, 42);
}

function verifyGrowthRules() {
  const load = loader();
  const { initialRanch, applyRanchAction } = load("ranch-rules");
  const { growthHeartbeat, nextGrowthStage, settleGrowth } =
    load("ranch-growth");
  const profiles = load("ranch-growth-profiles.json");
  assert.equal(Object.keys(profiles).length, 32);
  assert.equal(
    Object.values(profiles).filter((value) => value === 3).length,
    15,
  );
  assert.equal(
    Object.values(profiles).filter((value) => value === 2).length,
    17,
  );
  assert.equal(profiles.deer, 3);
  assert.equal(profiles.cat, 2);
  assert.equal(profiles.bear, 3);
  assert.equal(profiles.dragonfly, 2);
  const fresh = () =>
    withoutTraits(
      initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0),
    );
  const visible = (id, visibleSince) => ({ id, visible: true, visibleSince });
  const online = fresh();
  const [cat, fox] = online.animals;
  assert.deepEqual(nextGrowthStage(cat), {
    size: "large",
    remainingMs: 30 * hour,
  });
  assert.deepEqual(nextGrowthStage(fox), {
    size: "medium",
    remainingMs: 15 * hour,
  });
  applyRanchAction(online, { kind: "send", id: fox.id });
  assert.deepEqual(nextGrowthStage(fox), {
    size: "medium",
    remainingMs: 2 * hour,
  });
  for (let now = 0; now <= 30 * hour; now += growthHeartbeat) {
    settleGrowth(online, now, visible("a", 0));
    settleGrowth(online, now, visible("b", 0));
    if (now === 2 * hour - growthHeartbeat)
      assert.deepEqual([cat.size, fox.size], ["small", "small"]);
    if (now === 2 * hour)
      assert.deepEqual([cat.size, fox.size], ["small", "medium"]);
    if (now === 6 * hour - growthHeartbeat)
      assert.deepEqual([cat.size, fox.size], ["small", "medium"]);
    if (now === 6 * hour)
      assert.deepEqual([cat.size, fox.size], ["small", "large"]);
    if (now === 30 * hour - growthHeartbeat)
      assert.deepEqual([cat.size, fox.size], ["small", "large"]);
    if (now === 30 * hour)
      assert.deepEqual([cat.size, fox.size], ["large", "large"]);
  }
  assert.deepEqual([cat.growthMs, fox.growthMs], [6 * hour, 9 * hour]);
  assert.equal(nextGrowthStage(cat), undefined);
  assert.equal(nextGrowthStage(fox), undefined);
  assert.equal(online.coins.length, 0);

  const offline = fresh();
  const sleepingFox = offline.animals[1];
  settleGrowth(offline, 6 * hour);
  assert.equal(sleepingFox.growthMs, 0.6 * hour);
  settleGrowth(offline, 30 * hour);
  settleGrowth(offline, 31 * hour);
  settleGrowth(offline, 29 * hour, visible("back-in-time", 29 * hour));
  assert.equal(offline.growthClock.at, 31 * hour);
  assert.equal(sleepingFox.growthMs, 1.2 * hour);
  assert.equal(sleepingFox.size, "small");
  settleGrowth(offline, 31 * hour, visible("a", 31 * hour));
  settleGrowth(offline, 31 * hour, {
    id: "a",
    visible: false,
    visibleSince: 31 * hour,
  });
  settleGrowth(offline, 37 * hour);
  assert.equal(sleepingFox.growthMs, 1.8 * hour);
  assert.equal(sleepingFox.size, "small");

  const roamingOffline = fresh();
  const [offlineCat, offlineFox] = roamingOffline.animals;
  applyRanchAction(roamingOffline, { kind: "send", id: offlineFox.id });
  settleGrowth(roamingOffline, 6 * hour);
  assert.equal(offlineCat.growthMs, 0.6 * hour);
  assert.equal(offlineFox.growthMs, 4.5 * hour);
  settleGrowth(roamingOffline, 30 * hour);
  assert.equal(roamingOffline.growthClock.offlineUsed, 12 * hour);
  assert.equal(offlineCat.growthMs, 1.2 * hour);
  assert.equal(offlineFox.growthMs, 9 * hour);

  const crashed = fresh();
  settleGrowth(crashed, 0, visible("a", 0));
  settleGrowth(crashed, hour, visible("new-page", hour));
  assert.equal(crashed.animals[0].growthMs, (hour + growthHeartbeat) / 10);
}

function indexedFixture(initialSave) {
  let saved = initialSave;
  let failWrite = false;
  let tail = Promise.resolve();
  const db = {
    transaction() {
      const entry = {};
      let rejected = false;
      let write;
      const requests = [];
      function enqueue(run, keepAlive = false) {
        const request = {};
        requests.push({
          keepAlive,
          run() {
            request.result = run();
            if (!rejected) request.onsuccess?.();
          },
        });
        return request;
      }
      entry.objectStore = () => ({
        get: () => enqueue(() => structuredClone(saved)),
        put: (value) =>
          enqueue(() => {
            write = structuredClone(value);
            if (failWrite) {
              failWrite = false;
              entry.abort();
            }
          }),
        count: () => enqueue(() => (saved ? 1 : 0), true),
      });
      entry.abort = () => {
        rejected = true;
      };
      tail = tail.then(async () => {
        await new Promise(setImmediate);
        while (requests.length && !rejected) {
          const request = requests.shift();
          if (request.keepAlive) await new Promise(setImmediate);
          request.run();
        }
        if (rejected) entry.onabort();
        else {
          if (write) saved = write;
          entry.oncomplete();
        }
      });
      return entry;
    },
  };
  const tabs = new Set();
  global.window = {
    indexedDB: {
      open() {
        const request = { result: db };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    },
    BroadcastChannel: class {
      constructor() {
        tabs.add(this);
      }
      postMessage(data) {
        for (const tab of tabs)
          if (tab !== this) queueMicrotask(() => tab.onmessage({ data }));
      }
      close() {
        tabs.delete(this);
      }
    },
  };
  return {
    read: () => saved,
    fail: () => {
      failWrite = true;
    },
    flush: () => tail,
  };
}

async function verifyFullBackup() {
  const load = loader();
  const { initialRanch } = load("ranch-rules");
  const { getTopPets } = load("pet-store");
  const { ranchBackup, getRanch, startRanch, runRanch } = load("ranch-store");
  const input = {};
  const dialog = {};
  const notices = [];
  const savedFiles = [];
  let loads = 0;
  const services = {
    async loadRanchBackup() {
      if (++loads === 1) throw Error("Ranch store unavailable");
      services.ranchBackup = ranchBackup;
      return ranchBackup;
    },
    gameArchive: {
      keys: {},
      storageKeys: [],
      create: () => ({ snapshot: () => ({ games: {} }) }),
      validate: (games) => games,
      replace: (_games, apply) => apply(),
    },
    archive: { migrate: (work) => work },
    preferences: { page: { subscribe: () => () => {}, synchronize() {} } },
    autoBackupFolder: {
      async write(_name, text) {
        savedFiles.push(text);
      },
    },
  };
  const WorkTimeApp = {
    services,
    games: { async prepareArchive() {} },
    i18n: { t: (key) => key, message: (text) => text },
    ui: {
      confirmations: { restore: dialog, close: (value) => value.onClose() },
      createEventScope: () => ({
        listen() {},
        handler: (element, key, value) => (element[key] = value),
      }),
      async loadAutoBackupFolderSettings() {},
    },
  };
  const context = {
    WorkTimeApp,
    TextEncoder,
    clearTimeout,
    document: {},
    window: {
      localStorage: { getItem: () => null },
    },
  };
  for (const script of [
    "backup.js",
    "services/backup-cache.js",
    "controllers/backup.js",
  ])
    runInNewContext(read(`assets/js/${script}`), context);

  const work = {
    days: {},
    imports: [],
    timeTemplates: [],
    scheduleRanges: [],
    settings: {},
    preferences: {},
    modules: [],
  };
  let status = { persisted: true };
  let restoreWork;
  WorkTimeApp.ui
    .createBackupController({
      core: { hours: () => 0 },
      element: (id) => (id === "backupFile" ? input : {}),
      model: {},
      application: {
        restore: () => restoreWork?.() ?? Promise.resolve(status),
      },
      persistence: {},
      backupSource: {
        subscribe: () => () => {},
        snapshot: () => work,
        export: () => work,
      },
      actions: {
        async prepareAgendaArchive() {},
        toast: (message) => notices.push(message),
        open() {},
        render() {},
      },
    })
    .bind();
  const importBackup = async (value) => {
    const text = JSON.stringify(value);
    await input.onchange({
      target: {
        files: [
          {
            size: text.length,
            async text() {
              return text;
            },
          },
        ],
      },
    });
  };

  const local = indexedFixture();
  assert.equal(loads, 0, "Registering backup controls does not open the ranch");
  await dialog.backup();
  assert.equal(
    savedFiles.length,
    0,
    "Never write an incomplete backup when the ranch failed to load",
  );
  assert(await dialog.backup(), notices.at(-1));
  assert.equal(loads, 2, "Foreground backups retry a failed store load");
  assert(!Object.hasOwn(JSON.parse(savedFiles.at(-1)), "ranch"));
  assert.equal(
    local.read(),
    undefined,
    "A backup does not create a starter ranch",
  );
  const initial = initialRanch(getTopPets());
  initial.balance = 42;
  initial.collectedCrowns = 3;
  initial.animals[0].affinity = 9;
  initial.animals[0].outside = true;
  initial.animals[1].studyTrip = {
    destination: "europe",
    returnAt: Date.now() + hour,
  };
  await ranchBackup.replace(initial, async () => status);
  const other = loader()("ranch-store");
  await startRanch();
  await other.startRanch();
  assert(await dialog.backup(), notices.at(-1));
  const full = JSON.parse(savedFiles.at(-1));
  assert.deepEqual(full.ranch, local.read());

  await runRanch({ kind: "preferences", changes: { enabled: false } });
  const changed = local.read();
  assert.equal(changed.enabled, false);
  const { ranch: _omitted, ...old } = full;
  delete services.ranchBackup;
  await importBackup(old);
  assert.equal(loads, 2, "Older backups do not require the ranch");
  assert.match(dialog.summary, /backup\.ranchPreserved/);
  await dialog.confirm();
  assert.deepEqual(local.read(), changed);

  await importBackup({ ...full, ranch: { version: full.ranch.version } });
  assert.equal(
    loads,
    3,
    "A full import initializes validation before showing confirmation",
  );
  assert.match(notices.at(-1), /backup\.ranchInvalid/);
  await dialog.confirm();
  assert.deepEqual(local.read(), changed);

  await importBackup(full);
  assert.match(dialog.summary, /backup\.ranchIncluded/);
  status = { persisted: false, error: Error("work restore failed") };
  await dialog.confirm();
  assert.match(dialog.error, /work restore failed/);
  assert.deepEqual(local.read(), changed);
  status = { persisted: true };
  local.fail();
  let workCalled = false;
  restoreWork = async () => {
    workCalled = true;
    return status;
  };
  await dialog.confirm();
  assert.equal(workCalled, false);
  assert.deepEqual(local.read(), changed);

  await dialog.confirm();
  await local.flush();
  assert.equal(workCalled, true);
  const restored = local.read();
  assert(restored.revision > changed.revision);
  assert.deepEqual({ ...restored, revision: full.ranch.revision }, full.ranch);
  assert.equal(getRanch().save?.enabled, true);
  assert.equal(other.getRanch().save?.enabled, true);
}

async function verifyGrowthMigration() {
  const { initialRanch } = loader()("ranch-rules");
  const { traitEffect } = loader()("ranch-traits");
  const seed = initialRanch({ enabled: true, pointerThrow: true, pets: [] }, 0);
  const legacy = {
    ...seed,
    version: 1,
    balance: 17,
    animals: seed.animals.map(({ growthMs: _growth, ...pet }) => ({
      ...pet,
      size: "large",
      affinity: 4,
      collectedColors: [pet.color],
    })),
  };
  delete legacy.growthClock;
  legacy.animals[1].outside = true;
  legacy.coins = [
    { id: 1, animal: legacy.animals[1].id, side: "right", position: 0.5 },
  ];
  legacy.nextCoin = 2;
  const local = indexedFixture(legacy);
  const page = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible",
  });
  const intervals = [];
  Object.assign(window, {
    document,
    addEventListener: page.addEventListener.bind(page),
    removeEventListener: page.removeEventListener.bind(page),
    setInterval: (tick, delay) => {
      assert.equal(delay, 30_000);
      return intervals.push(tick);
    },
  });
  const a = loader()("ranch-store");
  const b = loader()("ranch-store");
  const realNow = Date.now;
  let now = 9 * hour;
  Date.now = () => now;
  const flush = async () => {
    await new Promise(setImmediate);
    await local.flush();
    await new Promise(setImmediate);
    await local.flush();
  };
  try {
    await Promise.all([a.startRanch(), b.startRanch()]);
    assert.equal(local.read().version, seed.version);
    assert.equal(local.read().growthClock.at, now);
    assert(
      local
        .read()
        .animals.every(
          (pet) =>
            pet.growthMs === 0 && pet.size === "small" && pet.affinity === 4,
        ),
    );
    assert.equal(local.read().balance, 17);
    assert.deepEqual(local.read().coins, legacy.coins);
    assert.equal(a.getRanch().outside[0].size, "small");
    const foxRate =
      1 + traitEffect(local.read().animals[1].traits, "growth") / 100;
    const checkGrowth = (expected) =>
      assert(
        Math.abs(local.read().animals[1].growthMs - expected * foxRate) < 0.001,
      );
    now += 30_000;
    intervals.forEach((tick) => tick());
    await flush();
    checkGrowth(45_000);
    document.visibilityState = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    assert.deepEqual(local.read().growthClock.visibleUntil, {});
    now += 6 * hour;
    document.visibilityState = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    const foxGrowth = 4.5 * hour + 45_000;
    checkGrowth(foxGrowth);
    assert.equal(a.getRanch().outside[0].size, "medium");
    assert.equal(b.getRanch().outside[0].size, "medium");
    assert.equal(local.read().animals[1].color, legacy.animals[1].color);
    assert.deepEqual(
      local.read().collectedCoats.fox,
      legacy.animals[1].collectedColors,
    );
    assert.deepEqual(local.read().coins[0], legacy.coins[0]);

    const id = local.read().animals[1].id;
    now += 10_000;
    assert.equal(await a.runRanch({ kind: "recall", id }), "ok");
    checkGrowth(foxGrowth + 15_000);
    now += 10_000;
    assert.equal(await b.runRanch({ kind: "send", id }), "ok");
    checkGrowth(foxGrowth + 17_000);
    now += 10_000;
    assert.equal(await a.runRanch({ kind: "recall", id }), "ok");
    checkGrowth(foxGrowth + 32_000);
    await flush();
  } finally {
    Date.now = realNow;
  }
}

async function verifyOfflineCoinLifecycle() {
  const rules = loader()("ranch-rules");
  let roll = 0;
  const startStore = () =>
    loader({
      "./ranch-rules": {
        ...rules,
        settleOfflineCoins: (save, elapsed, options) =>
          rules.settleOfflineCoins(save, elapsed, {
            ...options,
            random: () => roll,
          }),
      },
    })("ranch-store");
  const seed = rules.initialRanch(
    { enabled: true, pointerThrow: false, pets: [] },
    0,
  );
  withoutTraits(seed);
  delete seed.offlineCoinsSince;
  seed.animals[0].outside = true;
  const local = indexedFixture(seed);
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible",
  });
  const page = new EventTarget();
  const heartbeats = [];
  Object.assign(window, {
    document,
    addEventListener: page.addEventListener.bind(page),
    setInterval: (tick) => heartbeats.push(tick),
  });
  const flush = async () => {
    await new Promise(setImmediate);
    await local.flush();
  };
  const setVisibility = async (visibilityState) => {
    document.visibilityState = visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
  };
  const realNow = Date.now;
  let now = hour;
  Date.now = () => now;
  const priorApp = globalThis.WorkTimeApp;
  try {
    const tab = startStore();
    await tab.startRanch();
    assert.equal(local.read().offlineCoinsSince, now);
    assert.equal(local.read().coins.length, 0);
    for (let i = 0; i < 4; i++) {
      now += 30_000;
      heartbeats[0]();
      await flush();
    }
    assert.equal(local.read().animals[0].playTime, 0);

    await setVisibility("hidden");
    now += 240_000;
    await setVisibility("visible");
    assert.deepEqual(
      tab.getRanch().save.coins.map(({ id }) => id),
      [1, 2],
    );
    assert.equal(local.read().balance, 0);
    assert.equal(await tab.runRanch({ kind: "pickup", id: 1 }), "ok");

    page.dispatchEvent(new Event("pagehide"));
    await flush();
    now += 125_000;
    const reopened = startStore();
    const secondTab = startStore();
    await Promise.all([reopened.startRanch(), secondTab.startRanch()]);
    assert.deepEqual(
      local.read().coins.map(({ id }) => id),
      [2, 3],
    );
    assert.equal(local.read().nextCoin, 4);
    assert.equal(local.read().animals[0].playTime, 1_250);
    assert.equal(local.read().balance, 1);
    assert.equal(await reopened.runRanch({ kind: "pickup", id: 2 }), "ok");
    assert.equal(await reopened.runRanch({ kind: "pickup", id: 3 }), "ok");

    now += 150_000;
    const afterUnexpectedClose = startStore();
    await afterUnexpectedClose.startRanch();
    assert.deepEqual(
      afterUnexpectedClose.getRanch().save.coins.map(({ id }) => id),
      [4],
    );
    assert.equal(local.read().balance, 3);

    assert.equal(
      await afterUnexpectedClose.runRanch({ kind: "pickup", id: 4 }),
      "ok",
    );
    const cat = local.read().animals[0];
    cat.growthMs = 6 * hour - 95_000;
    cat.playTime = 0;
    roll = 0.4;
    await setVisibility("hidden");
    now += 130_000;
    await setVisibility("visible");
    assert.equal(local.read().animals[0].size, "large");
    assert.equal(local.read().coins.length, 0);
    assert.equal(local.read().animals[0].playTime, 2_500);

    local.read().animals[0].color = "creative-snowy-night-cat";
    let development = false;
    globalThis.WorkTimeApp = { isDevelopmentEnabled: () => development };
    await setVisibility("hidden");
    development = true;
    now += 120_000;
    await setVisibility("visible");
    assert.equal(local.read().coins[0].diamond, undefined);
    assert.equal(
      await tab.runRanch({ kind: "pickup", id: local.read().coins[0].id }),
      "ok",
    );
    roll = 0;
    await setVisibility("hidden");
    now += 120_000;
    await setVisibility("visible");
    const [diamond] = local.read().coins;
    assert.equal(diamond.diamond, true);
    assert.equal(local.read().balance, 5);

    const reloaded = startStore();
    await reloaded.startRanch();
    assert.deepEqual(reloaded.getRanch().save.coins, [diamond]);
    const pickups = await Promise.all(
      [tab, reloaded].map((store) =>
        store.runRanch({ kind: "pickup", id: diamond.id }),
      ),
    );
    assert.deepEqual(pickups.sort(), ["ok", "unchanged"]);
    assert.equal(local.read().balance, 15);
    assert.equal(local.read().animals[0].collectedCoinValue, 15);
  } finally {
    Date.now = realNow;
    if (priorApp === undefined) delete globalThis.WorkTimeApp;
    else globalThis.WorkTimeApp = priorApp;
  }
}

async function verifyTransactions() {
  const local = indexedFixture();
  const load = loader();
  const { shopRound, ranchShopTiers } = load("ranch-rules");
  const { catalog } = load("pet-catalog");
  const a = loader()("ranch-store");
  const b = loader()("ranch-store");
  await Promise.all([a.startRanch(), b.startRanch()]);
  assert.equal(local.read().revision, 1);
  assert.deepEqual(a.getRanch().outside, []);
  assert.deepEqual(b.getRanch().outside, []);
  local.read().balance = 16;
  local.read().shop.offers = [{ ...bunnyOffer }];
  local.read().coins.push({
    id: 34,
    animal: local.read().animals[0].id,
    side: "left",
    position: 0.5,
  });
  const race = (action) =>
    Promise.all([a.runRanch(action), b.runRanch(action)]);
  assert.deepEqual((await race({ kind: "pickup", id: 34 })).sort(), [
    "ok",
    "unchanged",
  ]);
  assert.equal(local.read().balance, 17);
  assert.deepEqual(
    (
      await race({
        kind: "buyAnimal",
        ...bunnyOffer,
        round: shopRound(local.read().shop),
      })
    ).sort(),
    ["ok", "unchanged"],
  );
  assert.deepEqual((await race({ kind: "buySlot", slots: 2 })).sort(), [
    "ok",
    "unchanged",
  ]);
  assert.equal(local.read().balance, 1);
  assert.equal(local.read().slots, 3);
  const animal = local.read().animals.find(({ type }) => type === "bunny");
  assert.deepEqual(
    (await race({ kind: "moveSide", id: animal.id, side: "right" })).sort(),
    ["ok", "unchanged"],
  );
  await Promise.all([a.startRanch(), b.startRanch()]);
  assert.equal(a.getRanch().save.revision, b.getRanch().save.revision);
  local.fail();
  assert.equal(await a.runRanch({ kind: "send", id: animal.id }), "failed");
  assert.equal(a.getRanch().failed, true);
  assert.equal(a.getRanch().save.animals.at(-1).outside, false);
  await a.retryRanch();
  assert.equal(a.getRanch().failed, false);
  assert.equal(await a.runRanch({ kind: "send", id: animal.id }), "ok");
  const c = loader()("ranch-store");
  await c.startRanch();
  assert.equal(c.getRanch().save.animals.at(-1).outside, true);
  assert.equal(c.getRanch().save.balance, 1);
  local.read().balance = 25;
  const refresh = { kind: "refreshShop", round: shopRound(local.read().shop) };
  assert.deepEqual((await race(refresh)).sort(), ["ok", "unchanged"]);
  assert.equal(local.read().balance, 23);
  const reloaded = loader()("ranch-store");
  await reloaded.startRanch();
  assert.equal(reloaded.getRanch().save.animals.length, 3);
  assert.equal(reloaded.getRanch().save.shop.paid, true);
  assert.deepEqual(
    reloaded.getRanch().save.shop.offers,
    local.read().shop.offers,
  );
  const adult = local.read().animals[0];
  adult.size = "large";
  adult.growthMs = 100 * hour;
  adult.outside = true;
  local.read().balance = 30;
  assert.deepEqual(
    (
      await race({
        kind: "startStudy",
        id: adult.id,
        destination: "europe",
        completed: 0,
      })
    ).sort(),
    ["ok", "unchanged"],
  );
  assert.equal(local.read().balance, 10);
  const traveling = local.read().animals.find(({ id }) => id === adult.id);
  assert.equal(traveling.outside, false);
  traveling.studyTrip.returnAt = Date.now() - 1;
  local
    .read()
    .crowns.push({ id: 1, animal: adult.id, side: "left", position: 0.5 });
  assert.deepEqual((await race({ kind: "pickupCrown", id: 1 })).sort(), [
    "ok",
    "unchanged",
  ]);
  const reopened = loader()("ranch-store");
  await reopened.startRanch();
  const saved = reopened.getRanch().save;
  const returned = saved.animals.find(({ id }) => id === adult.id);
  assert.deepEqual(returned.studyCompleted, { europe: 1 });
  assert.equal(returned.studyTrip, undefined);
  assert.equal(returned.outside, false);
  assert.equal(saved.collectedCrowns, 1);
  assert.equal(saved.balance, 10);
  local.read().collectedCoats = Object.fromEntries(
    ranchShopTiers
      .flatMap(({ species }) => species)
      .slice(0, 20)
      .map((type) => [type, [catalog[type].colors[0]]]),
  );
  local.read().balance = 200;
  const offerCount = local.read().shop.offers.length;
  assert.deepEqual(
    (await race({ kind: "buyShopSlot", extraSlots: 0 })).sort(),
    ["ok", "unchanged"],
  );
  const expanded = loader()("ranch-store");
  await expanded.startRanch();
  assert.equal(expanded.getRanch().save.balance, 100);
  assert.equal(expanded.getRanch().save.shop.extraSlots, 1);
  assert.equal(expanded.getRanch().save.shop.offers.length, offerCount + 1);
}

async function verifyCapacityMigration() {
  const { applyRanchAction, initialRanch, ranchVersion } =
    loader()("ranch-rules");
  const { save, start } = breedingFixture(initialRanch);
  assert.equal(
    applyRanchAction(save, start, () => 0, 0),
    "ok",
  );
  save.animals[1].studyTrip = { destination: "europe", returnAt: 3 * hour };
  save.balance = 31;
  save.slots = 4;
  save.shop.offers[0].sold = true;
  save.shop.paid = true;
  const local = indexedFixture({ ...save, version: 18, capacity: 16 });
  const realNow = Date.now;
  Date.now = () => 0;
  try {
    const a = loader()("ranch-store");
    const b = loader()("ranch-store");
    await Promise.all([a.startRanch(), b.startRanch()]);
    assert.deepEqual(local.read(), {
      ...save,
      revision: save.revision + 1,
      version: ranchVersion,
    });
    assert.deepEqual(a.getRanch().save, b.getRanch().save);
  } finally {
    Date.now = realNow;
  }
}

async function verifyStudyMigration(version = 9) {
  const { initialRanch, ranchVersion } = loader()("ranch-rules");
  const save = {
    ...initialRanch(
      { enabled: true, pointerThrow: false, pets: [] },
      0,
      () => 0,
    ),
    version,
  };
  const [traveler, graduate] = save.animals;
  delete traveler.history;
  delete graduate.history;
  const trip = { destination: "europe", returnAt: 8 * hour + 4567 };
  traveler.studyTrip = trip;
  traveler.studyCompleted = { europe: 1 };
  Object.assign(graduate, {
    size: "large",
    growthMs: 9 * hour,
    origin: "study",
  });
  graduate.studyCompleted = {
    europe: 2,
    ...(version === 12 && { northAmerica: 1 }),
  };
  graduate.crownPlayTime = 1234;
  save.balance = 31;
  save.crowns = [{ id: 4, animal: graduate.id, side: "right", position: 0.5 }];
  save.nextCrown = 5;
  save.collectedCrowns = 50;
  const local = indexedFixture(save);
  const realNow = Date.now;
  let now = 4 * hour;
  Date.now = () => now;
  try {
    const a = loader()("ranch-store");
    const b = loader()("ranch-store");
    await Promise.all([a.startRanch(), b.startRanch()]);
    assert.equal(local.read().version, ranchVersion);
    assert.deepEqual(local.read().animals[0].studyTrip, trip);
    assert.deepEqual(
      local.read().animals.map(({ studyCompleted }) => studyCompleted),
      [{ europe: 1 }, graduate.studyCompleted],
    );
    const travelerHistory = [
      { kind: "previousStudy", destination: "europe", term: 1 },
      { kind: "study", destination: "europe", term: 2 },
    ];
    assert.deepEqual(local.read().animals[0].history, travelerHistory);
    assert.deepEqual(local.read().animals[1].history, [
      { kind: "adult" },
      { kind: "previousStudy", destination: "europe", term: 2 },
      ...(version === 12
        ? [{ kind: "previousStudy", destination: "northAmerica", term: 1 }]
        : []),
    ]);
    assert.equal(local.read().animals[1].crownPlayTime, 1234);
    assert.deepEqual(local.read().crowns, save.crowns);
    assert.equal(local.read().collectedCrowns, 50);
    assert.equal(local.read().balance, 31);

    const send = { kind: "send", id: traveler.id };
    now = trip.returnAt - 1;
    assert.equal(await a.runRanch(send), "unchanged");
    assert.deepEqual(local.read().animals[0].studyTrip, trip);
    now++;
    assert.deepEqual(
      (await Promise.all([a.runRanch(send), b.runRanch(send)])).sort(),
      ["ok", "unchanged"],
    );
    assert.equal(local.read().animals[0].studyTrip, undefined);
    assert.deepEqual(local.read().animals[0].studyCompleted, { europe: 2 });
    assert.equal(local.read().balance, 31);
    const reopened = loader()("ranch-store");
    await reopened.startRanch();
    assert.deepEqual(
      reopened.getRanch().save.animals[0].history,
      travelerHistory,
    );
  } finally {
    Date.now = realNow;
  }
}

async function verifyAfricaStudyTransactions() {
  const { collectedSpeciesCount, initialRanch, ranchShopTiers, ranchVersion } =
    loader()("ranch-rules");
  const save = initialRanch({ enabled: true, pets: [] }, 0, () => 0);
  save.version = 11;
  save.capacity = 8;
  save.balance = 30;
  const [cat, traveler] = save.animals;
  Object.assign(cat, { size: "large", growthMs: 6 * hour, traits: [] });
  Object.assign(traveler, { size: "large", growthMs: 9 * hour, traits: [] });
  traveler.studyCompleted = { europe: 1 };
  save.animals.push(
    ...Array.from({ length: 6 }, (_, index) => ({
      ...traveler,
      id: `resident-${index}`,
    })),
  );
  const local = indexedFixture(save);
  const realNow = Date.now;
  const realRandom = Math.random;
  let now = hour;
  Date.now = () => now;
  try {
    const a = loader()("ranch-store");
    const b = loader()("ranch-store");
    await Promise.all([a.startRanch(), b.startRanch()]);
    assert.equal(local.read().version, ranchVersion);
    const booking = {
      kind: "startStudy",
      id: traveler.id,
      destination: "africa",
      completed: 0,
    };
    const results = await Promise.all([
      a.runRanch(booking),
      b.runRanch({ ...booking, id: cat.id }),
    ]);
    assert.deepEqual(results, ["ok", "ok"]);
    assert.equal(local.read().balance, 12);
    const expectedReturn = local.read().animals[1].studyTrip.returnAt;
    now = expectedReturn - 1;
    await b.retryRanch();
    assert.equal(local.read().animals.length, 8);
    now = expectedReturn;
    Math.random = () => 0.999;
    await Promise.all([a.retryRanch(), b.retryRanch()]);
    const settled = local.read();
    assert.equal(settled.animals.length, 10);
    assert.equal(collectedSpeciesCount(settled.collectedCoats), 2);
    assert(ranchShopTiers[0].species.includes(settled.shop.offers[0].type));
    assert.equal(settled.animals[1].studyTrip, undefined);
    assert.deepEqual(settled.animals[1].studyCompleted, {
      europe: 1,
      africa: 1,
    });
    const foxCompanion = settled.animals.find(
      ({ type, origin }) => type === "fox" && origin === "study",
    );
    assert.equal(foxCompanion.size, "medium");
    assert.equal(foxCompanion.growthMs, 3 * hour);
    assert.equal(settled.growthClock.at, now);
    const reloaded = loader()("ranch-store");
    await reloaded.startRanch();
    assert.deepEqual(reloaded.getRanch().save.animals, settled.animals);
    assert.equal(settled.studyReturns.length, 2);
    assert.deepEqual(
      reloaded.getRanch().save.studyReturns,
      settled.studyReturns,
    );
    const dismiss = { kind: "dismissStudyReturn", id: foxCompanion.id };
    assert.deepEqual(
      (await Promise.all([a.runRanch(dismiss), b.runRanch(dismiss)])).sort(),
      ["ok", "unchanged"],
    );
    assert.deepEqual(
      local.read().studyReturns.map(({ type }) => type),
      ["cat"],
    );

    const juvenile = local.read();
    juvenile.balance = 0;
    Object.assign(juvenile.animals[1], {
      size: "small",
      growthMs: 0,
      traits: [],
    });
    const previousApp = globalThis.WorkTimeApp;
    globalThis.WorkTimeApp = { isDevelopmentEnabled: () => true };
    try {
      assert.equal(
        await reloaded.runRanch({ ...booking, completed: 1 }),
        "unavailable",
      );
    } finally {
      if (previousApp === undefined) delete globalThis.WorkTimeApp;
      else globalThis.WorkTimeApp = previousApp;
    }
    assert.equal(local.read().balance, 0);
    assert.equal(local.read().animals[1].size, "small");
    assert.equal(local.read().animals[1].studyTrip, undefined);
  } finally {
    Date.now = realNow;
    Math.random = realRandom;
  }
}

async function verifyNorthAmericaStudyTransactions() {
  const load = loader();
  const { initialRanch } = load("ranch-rules");
  const { appearanceGrade } = load("ranch-appearance");
  const { catalog } = load("pet-catalog");
  const save = initialRanch({ enabled: true, pets: [] }, 0, () => 0);
  save.balance = 20;
  const [cat, fox] = save.animals;
  const rareColor = catalog.cat.colors.find(
    (color) => appearanceGrade("cat", color) === "creative",
  );
  Object.assign(cat, {
    color: rareColor,
    size: "large",
    growthMs: 6 * hour,
    traits: [],
  });
  Object.assign(fox, { size: "large", growthMs: 9 * hour, traits: [] });
  save.collectedCoats.cat.push(rareColor);
  const local = indexedFixture(save);
  const realNow = Date.now;
  const realRandom = Math.random;
  let now = hour;
  Date.now = () => now;
  try {
    const a = loader()("ranch-store");
    const b = loader()("ranch-store");
    await Promise.all([a.startRanch(), b.startRanch()]);
    assert.equal(local.read().coatSamples, undefined);
    const booking = {
      kind: "startStudy",
      id: cat.id,
      destination: "northAmerica",
      completed: 0,
      expectedSamples: 0,
    };
    assert.deepEqual(
      (await Promise.all([a.runRanch(booking), b.runRanch(booking)])).sort(),
      ["ok", "unchanged"],
    );
    assert.equal(await b.runRanch({ ...booking, id: fox.id }), "ok");
    const traveling = local.read();
    assert.equal(traveling.balance, 8);
    assert.equal(traveling.animals[0].studyTrip.coatEdit.odds.gold, 3);
    assert.equal(traveling.animals[1].studyTrip.coatEdit.odds.gold, 1);
    now = traveling.animals[0].studyTrip.returnAt + hour;
    Math.random = () => 0.999;
    await Promise.all([a.retryRanch(), b.retryRanch()]);
    const settled = local.read();
    assert.equal(settled.animals.length, 2);
    assert.deepEqual(settled.coatSamples, { cat: 1.5, fox: 1 });
    for (const pet of settled.animals) {
      assert.equal(pet.studyTrip, undefined);
      assert.equal(pet.studyCompleted.northAmerica, 1);
      assert.equal(appearanceGrade(pet.type, pet.color), "gold");
      assert(settled.collectedCoats[pet.type].includes(pet.color));
    }
    assert(settled.collectedCoats.cat.includes(rareColor));
    assert.deepEqual(
      settled.studyReturns.map(({ contribution, newCoat }) => [
        contribution,
        newCoat,
      ]),
      [
        [1.5, true],
        [1, true],
      ],
    );
    const reloaded = loader()("ranch-store");
    await reloaded.startRanch();
    assert.deepEqual(reloaded.getRanch().save, settled);
    const dismiss = {
      kind: "dismissStudyReturn",
      id: settled.studyReturns[0].id,
    };
    assert.deepEqual(
      (await Promise.all([a.runRanch(dismiss), b.runRanch(dismiss)])).sort(),
      ["ok", "unchanged"],
    );
    assert.deepEqual(local.read().studyReturns, settled.studyReturns.slice(1));
  } finally {
    Date.now = realNow;
    Math.random = realRandom;
  }
}

async function verifyNorthAmericaLegacyCoatResults() {
  const load = loader();
  const { initialRanch } = load("ranch-rules");
  const { coatEditOdds } = load("ranch-study");
  const save = initialRanch({ enabled: true, pets: [] }, 0, () => 0);
  const [cat, fox] = save.animals;
  for (const pet of save.animals) {
    Object.assign(pet, {
      size: "large",
      growthMs: 9 * hour,
      studyCompleted: { northAmerica: 1 },
      traits: [],
    });
  }
  const lockedOdds = coatEditOdds({ type: cat.type, color: cat.color }, 2);
  const traveling = {
    ...cat,
    id: "old-north-america-traveler",
    studyTrip: {
      destination: "northAmerica",
      returnAt: 2 * hour,
      coatEdit: { odds: lockedOdds, contribution: 1 },
    },
  };
  save.animals.push(traveling);
  save.balance = 20;
  save.coatSamples = { cat: 2, fox: 1 };
  save.studyReturns = [cat, traveling].map((pet) => ({
    id: `northAmerica:${pet.id}${pet === cat ? "" : ":1"}`,
    type: pet.type,
    previousColor: pet.color,
    color: pet.color,
    contribution: 1,
    newCoat: false,
  }));
  const local = indexedFixture(save);
  const realNow = Date.now;
  const realRandom = Math.random;
  let now = hour;
  Date.now = () => now;
  try {
    const a = loader()("ranch-store");
    const b = loader()("ranch-store");
    await a.runRanch({
      kind: "dismissStudyReturn",
      id: save.studyReturns[0].id,
    });
    await b.startRanch();
    const recovered = b.getRanch().save;
    assert.equal(recovered.animals[0].northAmericaFirstCoatChanged, false);
    assert.equal(recovered.animals[1].northAmericaFirstCoatChanged, undefined);
    assert.equal(recovered.animals[2].northAmericaFirstCoatChanged, false);
    assert.equal(recovered.studyReturns.length, 1);
    assert.deepEqual(recovered.animals[2].studyTrip.coatEdit.odds, lockedOdds);

    const booking = {
      kind: "startStudy",
      destination: "northAmerica",
      completed: 1,
    };
    assert.equal(
      await a.runRanch({ ...booking, id: cat.id, expectedSamples: 2 }),
      "ok",
    );
    assert.equal(
      await b.runRanch({ ...booking, id: fox.id, expectedSamples: 1 }),
      "ok",
    );
    assert.equal(local.read().animals[0].studyTrip.coatEdit.odds.unchanged, 0);
    const baselineFox = coatEditOdds({ type: fox.type, color: fox.color }, 1);
    assert.deepEqual(local.read().animals[1].studyTrip.coatEdit.odds, {
      ...baselineFox,
      gold: baselineFox.gold / 2,
      unchanged: baselineFox.unchanged + baselineFox.gold / 2,
    });

    now = 2 * hour;
    Math.random = () => 0;
    await Promise.all([a.retryRanch(), b.retryRanch()]);
    const settled = local.read();
    assert.equal(settled.animals[2].color, traveling.color);
    assert.equal(settled.animals[2].studyCompleted.northAmerica, 2);
    assert.equal(settled.coatSamples.cat, 3);
  } finally {
    Date.now = realNow;
    Math.random = realRandom;
  }
}

async function verifyOfflineCrownLifecycle() {
  const rules = loader()("ranch-rules");
  const save = rules.initialRanch(
    { enabled: true, pointerThrow: false, pets: [] },
    0,
    () => 0,
  );
  const [advanced, beginner] = save.animals;
  advanced.studyCompleted = { europe: 2 };
  beginner.studyCompleted = { europe: 1 };
  advanced.outside = beginner.outside = true;
  const local = indexedFixture(save);
  const page = new EventTarget();
  Object.assign(window, {
    document: Object.assign(new EventTarget(), { visibilityState: "visible" }),
    addEventListener: page.addEventListener.bind(page),
    setInterval: () => 1,
  });
  const makeStore = () =>
    loader({
      "./ranch-rules": {
        ...rules,
        settleOfflineCrowns: (state, elapsed) =>
          rules.settleOfflineCrowns(state, elapsed, () => 0),
      },
    })("ranch-store");
  const realNow = Date.now;
  Date.now = () => 24 * 60_000;
  try {
    const a = makeStore();
    const b = makeStore();
    await Promise.all([a.startRanch(), b.startRanch()]);
    assert.deepEqual(
      local.read().crowns.map(({ id, animal }) => [id, animal]),
      [
        [1, advanced.id],
        [2, beginner.id],
        [3, advanced.id],
        [4, beginner.id],
        [5, advanced.id],
      ],
    );
    assert.equal(local.read().nextCrown, 6);
    assert.equal(local.read().collectedCrowns, 0);
    const pickup = { kind: "pickupCrown", id: 1 };
    assert.deepEqual(
      (await Promise.all([a.runRanch(pickup), b.runRanch(pickup)])).sort(),
      ["ok", "unchanged"],
    );
    const reopened = makeStore();
    await reopened.startRanch();
    assert.deepEqual(
      reopened.getRanch().save.crowns.map(({ id }) => id),
      [2, 3, 4, 5],
    );
    assert.equal(reopened.getRanch().save.collectedCrowns, 1);
    assert.equal(reopened.getRanch().save.balance, 0);
  } finally {
    Date.now = realNow;
  }
}

async function verifyStarterTransactions() {
  const local = indexedFixture();
  const { firstMatureStage } = loader()("ranch-growth");
  const first = loader()("ranch-store");
  const second = loader()("ranch-store");
  await Promise.all([first.startRanch(), second.startRanch()]);
  local.read().balance = 12;
  const initialShop = structuredClone(local.read().shop);
  const results = await Promise.all([
    first.runRanch({ kind: "buyStarterAnimal" }),
    second.runRanch({ kind: "buyStarterAnimal" }),
  ]);
  assert.deepEqual(results.sort(), ["ok", "unchanged"]);
  assert.equal(local.read().balance, 6);
  assert.equal(
    local.read().animals.filter(({ type }) => type === "bunny").length,
    1,
  );
  assert.deepEqual(local.read().shop, initialShop);
  const reopened = loader()("ranch-store");
  await reopened.startRanch();
  assert.equal(reopened.getRanch().save.starterOffer, undefined);
  const bunny = reopened
    .getRanch()
    .save.animals.find(({ type }) => type === "bunny");
  assert.equal(bunny.purchasePrice, 6);
  const persisted = local.read().animals.find(({ id }) => id === bunny.id);
  Object.assign(persisted, firstMatureStage("bunny"));
  const sale = { kind: "sellAnimal", id: bunny.id, price: 7 };
  assert.equal(await reopened.runRanch({ ...sale, price: 4 }), "priceChanged");
  assert.deepEqual(
    (await Promise.all([first.runRanch(sale), reopened.runRanch(sale)])).sort(),
    ["ok", "unchanged"],
  );
  assert.equal(local.read().balance, 13);
}

async function verifyBreedingTransactions() {
  const { initialRanch, ranchSalePrice } = loader()("ranch-rules");
  const { save, start } = breedingFixture(initialRanch, hour);
  save.animals.push(
    ...Array.from({ length: 5 }, (_, index) => ({
      ...save.animals[1],
      id: `resident-${index}`,
    })),
  );
  const local = indexedFixture(save);
  const realNow = Date.now;
  const realRandom = Math.random;
  let now = hour;
  Date.now = () => now;
  Math.random = () => 0;
  try {
    const a = loader()("ranch-store");
    const b = loader()("ranch-store");
    await Promise.all([a.startRanch(), b.startRanch()]);
    const race = async (first, second = first) =>
      (await Promise.all([a.runRanch(first), b.runRanch(second)])).sort();
    assert.deepEqual(
      await race(start, { ...start, parents: [...start.parents].reverse() }),
      ["ok", "unavailable"],
    );
    assert.equal(local.read().balance, 29);
    assert.equal(local.read().breeding.length, 1);
    assert.equal(local.read().animals.length, 8);
    const job = structuredClone(local.read().breeding[0]);
    const claim = { kind: "claimBreeding", id: job.child.id };
    const reopened = loader()("ranch-store");
    now = job.readyAt - 1;
    await reopened.startRanch();
    assert.deepEqual(reopened.getRanch().save.breeding[0], job);
    assert.equal(await reopened.runRanch(claim), "notReady");
    now++;
    assert.deepEqual(await race(claim), ["ok", "unchanged"]);
    assert.equal(local.read().animals.length, 9);
    assert.deepEqual(local.read().animals.at(-1), job.child);
    const price = ranchSalePrice(job.child);
    assert.deepEqual(
      await race({ kind: "sellAnimal", id: job.child.id, price }),
      ["ok", "unchanged"],
    );
    assert.equal(local.read().balance, 29 + price);
    assert(
      local.read().collectedCoats[job.child.type].includes(job.child.color),
    );
  } finally {
    Date.now = realNow;
    Math.random = realRandom;
  }
}

async function verifyBreedingLimitTransactions() {
  const { initialRanch } = loader()("ranch-rules");
  const { save, cat, mate, start } = breedingFixture(initialRanch, 2 * hour);
  save.animals.push(
    { ...cat, id: "pair-two-female" },
    { ...mate, id: "pair-two-male" },
  );
  save.balance = 200;
  save.breedingStarts = [hour];
  const local = indexedFixture(save);
  const realNow = Date.now;
  const now = 2 * hour;
  Date.now = () => now;
  try {
    const a = loader()("ranch-store");
    const b = loader()("ranch-store");
    await Promise.all([a.startRanch(), b.startRanch()]);
    const race = async (first, second = first) =>
      (await Promise.all([a.runRanch(first), b.runRanch(second)])).sort();
    assert.deepEqual(
      await race(start, {
        ...start,
        parents: ["pair-two-female", "pair-two-male"],
      }),
      ["breedingLimit", "ok"],
    );
    assert.equal(local.read().breeding.length, 1);
    assert.deepEqual(local.read().breedingStarts, [hour, now]);
  } finally {
    Date.now = realNow;
  }
}

async function verifyReservationMigration() {
  const { initialRanch, ranchVersion } = loader()("ranch-rules");
  const realNow = Date.now;
  Date.now = () => 0;
  try {
    for (const empty of [false, true]) {
      const save = initialRanch(
        { enabled: true, pointerThrow: false, pets: [] },
        0,
        () => 0,
      );
      delete save.starterOffer;
      save.balance = 9;
      save.shop.offers = [{ type: "fox", color: "red", sex: "male" }];
      if (empty) save.animals = [];
      const local = indexedFixture({
        ...save,
        version: 13,
        reservation: {
          id: 1,
          type: "bunny",
          color: "gray",
          readyAt: 0,
          price: 9,
          ...(empty && { sex: "female" }),
        },
        nextReservation: 2,
      });

      const ranch = loader()("ranch-store");
      await ranch.startRanch();
      assert.deepEqual(local.read(), {
        ...save,
        version: ranchVersion,
        revision: save.revision + 1,
        ...(empty && { starterOffer: { ...bunnyOffer, sex: "female" } }),
      });
      if (empty) {
        assert.equal(await ranch.runRanch({ kind: "buyStarterAnimal" }), "ok");
        assert.equal(local.read().balance, 3);
        assert.equal(local.read().animals[0].type, "bunny");
      }
    }
  } finally {
    Date.now = realNow;
  }
}

async function verifyPublished() {
  const base = "_site/";
  const scope = { self: {} };
  runInNewContext(read(base + "offline-shell.js"), scope);
  const { assets, apps } = scope.self.WORKTIME_SHELL;
  const ranchAssets = apps.find(({ id }) => id === "game-zoo-ranch").files;
  assert.equal(
    apps.find(({ id }) => id === "game-zoo-ranch").development,
    undefined,
  );
  const manifest = JSON.parse(read(base + "workspace/.vite/manifest.json"));
  const ranch = manifest["src/games/zoo-ranch/entry.tsx"];
  const ranchBundle = read(base + "workspace/" + ranch.file);
  const ranchDependencies = ranch.imports.map((id) =>
    read(base + "workspace/" + manifest[id].file),
  );
  const ranchStore = [ranchBundle, ...ranchDependencies].find((source) =>
    source.includes("worktime-zoo-ranch"),
  );
  assert.match(ranchStore, /offlineCoinsSince/);
  assert.match(ranchStore, /pickupCrown/);
  assert.match(ranchStore, /collectedCoats/);
  assert.match(ranchStore, /crownChance:\.1,crownLimit:2/);
  assert.match(ranchStore, /crownChance:\.25,crownLimit:3/);
  assert.match(ranchStore, /legacyBredSale/);
  assert.match(ranchStore, /breedingStarts/);
  assert.match(ranchStore, /buyShopSlot/);
  assert.doesNotMatch(
    ranchStore,
    /reserveAppearance|buyReservation|cancelReservation/,
  );
  assert.doesNotMatch(ranchBundle, /zoo-ranch-catalog-reservation/);
  assert.match(ranchBundle, /zoo-ranch-catalog-label/);
  assert.match(ranchBundle, /catalogSpeciesProgress/);
  assert.match(ranchBundle, /catalogGoldProgress/);
  assert.match(ranchBundle, /zoo-ranch-breeding/);
  assert.match(ranchBundle, /zoo-ranch-roster-sale/);
  assert.match(ranchBundle, /zoo-ranch-roster-history/);
  assert.match(ranchBundle, /zoo-ranch-shop-tabs/);
  assert.match(ranchBundle, /zoo-ranch-shop-slot-purchase/);
  assert.match(ranchBundle, /sellAnimal/);
  assert.match(ranchBundle, /traitEffect\./);
  assert.match(ranchBundle, /data-benefit-rarity/);
  assert.match(ranchBundle, /zoo-ranch-study-trait/);
  assert.doesNotMatch(ranchBundle, /zoo-ranch-study-badge/);
  assert.match(ranchBundle, /zoo-ranch-study-map/);
  assert.match(ranchBundle, /zoo-ranch-study-travelers/);
  assert.match(ranchBundle, /zoo-ranch-study-picker/);
  assert.match(ranchBundle, /zoo-ranch-study-options/);
  assert.match(ranchBundle, /zoo-ranch-study-check/);
  assert.match(ranchBundle, /study\.shopOdds/);
  assert.match(ranchBundle, /zoo-ranch-shop-amethyst/);
  assert.match(ranchBundle, /data-ranch-back/);
  assert.match(ranchBundle, /zoo-ranch-roster-list/);
  assert.match(ranchBundle, /zoo-ranch-roster-position/);
  assert.match(ranchBundle, /viewAnimalDetails/);
  assert.match(ranchBundle, /currentRaisingMode/);
  assert.match(ranchBundle, /coinsProduced/);
  assert.match(ranchStore, /collectedCoinValue/);
  assert.match(
    read(base + "assets/js/locales/runtime/games/zh-CN.js"),
    /累计产出 \{count\} 金币/,
  );
  assert.doesNotMatch(ranchBundle, /freeRangeGrowthBonus/);
  assert.match(ranchBundle, /zoo-ranch-roster-filter/);
  assert.match(ranchBundle, /zoo-ranch-roster-rules/);
  assert.match(ranchBundle, /zoo-ranch-rule-content zoo-ranch-scroll/);
  assert.match(ranchBundle, /coinRulesPickup/);
  assert.match(ranchBundle, /coinRulesDiamond/);
  assert.match(ranchBundle, /zoo-ranch-roster-detail-header/);
  assert.doesNotMatch(ranchBundle, /zoo-ranch-roster-(confirmation|dialog)/);
  assert.match(ranchBundle, /zoo-ranch-study-confirmation/);
  assert.doesNotMatch(ranchBundle, /showModal/);
  assert.match(ranchBundle, /zoo-ranch-shop-refresh/);
  assert.match(ranchBundle, /zoo-ranch-shop-help/);
  assert.match(ranchBundle, /zoo-ranch-shop-rules zoo-ranch-scroll/);
  assert.doesNotMatch(ranchBundle, /shopRulesPrices/);
  assert.match(ranchBundle, /zoo-ranch-shop-milestones/);
  assert.match(ranchBundle, /zoo-ranch-shop-new/);
  assert.doesNotMatch(ranchBundle, /zoo-ranch-capacity-purchase|expandRanch/);
  assert.match(ranchBundle, /zoo-ranch-shop-starter/);
  assert.match(ranchStore, /buyStarterAnimal/);
  assert.match(ranchBundle, /data-appearance-grade/);
  assert.match(ranchBundle, /refreshShop/);
  assert.doesNotMatch(
    ranchBundle,
    /data-sidebar-app-expand|zoo-ranch-mini-screen/,
  );
  assert.match(ranchBundle, /zoo-ranch-heading sidebar-app-heading/);
  let games;
  runInNewContext(read(base + "assets/js/games/catalog.js"), {
    WorkTimeApp: {
      games: {
        define: (entries) => {
          games = entries;
        },
      },
    },
  });
  const ranchGame = games.find(({ id }) => id === "game-zoo-ranch");
  assert.equal(ranchGame.presentation, "sidebar");
  assert.equal(ranchGame.feature, "zoo-ranch");
  const coreCopy = read(base + "assets/js/locales/runtime/zh-CN.js");
  assert.match(coreCopy, /动物园牧场/);
  assert.match(coreCopy, /"games.zooRanch.pickupAmethyst":"拾取紫水晶"/);
  assert.match(coreCopy, /"games.zooRanch.pickupDiamond":"拾取钻石"/);
  assert.match(
    coreCopy,
    /"games.zooRanch.description":"照顾动物，拾取它们在顶栏掉落的金币，迎接新伙伴。"/,
  );
  const shopCopy = read(base + "assets/js/locales/zoo-ranch.js");
  assert.match(shopCopy, /catalogSpeciesProgress:\s*\[\s*"品种解锁"/);
  assert.match(shopCopy, /catalogGoldProgress:\s*\[\s*"金色解锁"/);
  assert.match(shopCopy, /"shopTab\.animals":\s*\[\s*"动物"/);
  assert.match(shopCopy, /"shopTab\.items":\s*\[\s*"道具"/);
  assert.match(shopCopy, /"benefitRarity\.prized":\s*\[\s*"极品增益"/);
  assert.match(shopCopy, /"trait\.vigorous":\s*\[\s*"矫健"/);
  assert.match(shopCopy, /已完成第 \{count\} 次\{destination\}留学/);
  assert.match(shopCopy, /随机抽取的新词条有一半概率为增益，一半为减益/);
  assert.match(shopCopy, /"trait\.frail":\s*\["体弱"/);
  assert.match(shopCopy, /跟随非洲留学生来到这里/);
  assert.match(shopCopy, /前往\{destination\}进行第 \{count\} 次留学/);
  assert.match(ranchBundle, /study\.companionOdds/);
  assert.match(ranchStore, /companionOdds/);
  assert.match(ranchBundle, /study\.coatEditOdds/);
  assert.match(ranchBundle, /study\.coatBookingHint/);
  assert.match(ranchBundle, /study\.coatGuarantee/);
  assert.match(
    shopCopy,
    /第一趟毛色未变。本趟保证换成另一款同品级或更高品级的毛色/,
  );
  assert.match(
    shopCopy,
    /概率在出发时锁定。等前一批同类动物返程、样本入库后再报名，才能获得新增样本的加成。/,
  );
  assert.match(ranchBundle, /study\.coatReturned/);
  assert.match(ranchBundle, /study\.coatGeneBank/);
  assert.match(ranchBundle, /zoo-ranch-study-return-coat-note/);
  assert.match(ranchBundle, /zoo-ranch-study-return-catalog/);
  assert.match(ranchStore, /coatSamples/);
  assert.match(shopCopy, /已开放：欧洲、北美洲、非洲、亚洲/);
  assert.match(shopCopy, /亚洲留学归来/);
  assert.doesNotMatch(ranchBundle, /study\.(traitOdds|selectTrait)/);
  assert.match(ranchBundle, /study\.noTrainableTraits/);
  assert.match(ranchBundle, /study\.traitOutcome\./);
  assert.match(ranchBundle, /study\.traitReturned/);
  assert.match(ranchStore, /traitEdit/);
  assert.match(shopCopy, /这只动物已完成两次北美洲留学/);
  assert.match(shopCopy, /北美洲留学归来/);
  assert.match(ranchBundle, /zoo-ranch-study-return-dialog/);
  assert.match(ranchBundle, /zoo-ranch-study-return-card/);
  assert.match(ranchBundle, /zoo-ranch-study-trait-tooltip/);
  assert.match(shopCopy, /非洲留学归来/);
  assert.match(
    shopCopy,
    /外观概率：普通 \{standard\}、稀有 \{rare\}、极品 \{top\}/,
  );
  assert.match(shopCopy, /"study\.amethyst":\s*\["紫水晶"/);
  assert.match(
    shopCopy,
    /欧皇Ⅰ的掉落概率为 \{firstChance\}，每只最多积存 \{firstLimit\} 枚。欧皇Ⅱ的掉落概率为 \{secondChance\}，每只最多积存 \{secondLimit\} 枚/,
  );
  assert.doesNotMatch(shopCopy, /全场最多 \{count\} 枚/);
  assert.doesNotMatch(shopCopy, /皇冠/);
  assert.match(shopCopy, /购买放养资质/);
  assert.match(shopCopy, /首购保底/);
  assert.doesNotMatch(shopCopy, /图鉴预约|catalogReservation/);
  assert.match(shopCopy, /剩余繁育次数 \{count\}\/\{limit\}/);
  assert.match(shopCopy, /每次发起繁育后，24 小时恢复 1 次/);
  assert.match(shopCopy, /成长速率规则/);
  assert.match(shopCopy, /金币规则/);
  assert.match(
    shopCopy,
    /幼年 \{juvenile\}、青年 \{subadult\}、成年 \{adult\}/,
  );
  assert.match(shopCopy, /在顶栏拾取金币和钻石/);
  assert.match(shopCopy, /拾取一颗钻石可获得 \{value\} 金币/);
  assert.match(
    shopCopy,
    /金币和钻石合计每只动物最多 \{perAnimal\} 件、全场最多 \{total\} 件/,
  );
  assert.match(shopCopy, /牧场 \{count\} 只/);
  assert.match(shopCopy, /放养：\{count\}\/\{slots\}/);
  assert.doesNotMatch(shopCopy, /扩建牧场规模/);
  assert.match(shopCopy, /提前刷新/);
  assert.match(shopCopy, /newAppearance:\s*\["新"/);
  assert.match(shopCopy, /金色品级/);
  assert.match(shopCopy, /距离自然刷新还有/);
  assert.match(shopCopy, /商店刷新规则/);
  assert.match(
    shopCopy,
    /自动刷新 \{count\} 只动物。\\n每轮可花 \{price\} 金币提前刷新一次。/,
  );
  assert.match(shopCopy, /图鉴已解锁 \{count\} 种动物。/);
  assert.match(shopCopy, /小型牧场：初始/);
  for (const label of ["中型牧场", "大型牧场", "专业牧场"])
    assert(shopCopy.includes(label + "：{count} 种"));
  assert.doesNotMatch(shopCopy, /shopRulesDraw/);
  const styles = read(base + "assets/css/zoo-ranch.css");
  assert.match(
    styles,
    /\.zoo-ranch-shop-milestones > li\[aria-current="true"\]\s*\{[^}]*border-image:\s*var\(--ranch-selected\) 4 fill/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-traits > \.zoo-ranch-trait-drawback > strong\s*\{[^}]*background:\s*#ffe2de;[^}]*color:\s*#7a2328;/,
  );
  assert.doesNotMatch(styles, /zoo-ranch-catalog-reservation/);
  assert.match(
    styles,
    /\.zoo-ranch-roster-detail-actions\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*nowrap;/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-sex\s*\{[^}]*inset-block-start:\s*0;[^}]*inset-inline-start:\s*0;/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-shop-odds > \[data-appearance-grade\]\s*\{[^}]*flex:\s*none;[^}]*width:\s*56px;/,
  );
  const amethystBackground = styles.match(
    /\.zoo-ranch-shop-amethyst-icon\s*\{[^}]*background-image:\s*url\("([^"]+)"\)/,
  );
  assert(amethystBackground, "the shop stylesheet sets a direct sprite URL");
  assert.equal(
    path.posix.normalize(path.posix.join("assets/css", amethystBackground[1])),
    "assets/images/zoo-ranch/loot-atlas.png",
  );
  assert.match(styles, /\.zoo-ranch-study-destination:disabled/);
  assert.match(
    styles,
    /\.zoo-ranch-study-overlay\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;/,
  );
  assert.doesNotMatch(styles, /\.zoo-ranch-study-confirmation::backdrop/);
  const workspaceStyles = readWorkspaceCss(path.join(root, base, "workspace"));
  assert.match(
    workspaceStyles,
    /\.zoo-ranch-coin>span,\.zoo-ranch-spark\{[^}]*background-image:var\(--ranch-sprite\)[^}]*background-position-y:var\(--ranch-sprite-row,\s*0px\)/,
  );
  assert.match(
    workspaceStyles,
    /\.zoo-ranch-coin>span,\.zoo-ranch-shop-amethyst-icon,\.zoo-ranch-spark\{[^}]*width:16px;height:16px/,
  );
  assert.match(
    workspaceStyles,
    /\.zoo-ranch-coin>span,\.zoo-ranch-shop-amethyst-icon\{animation:zoo-ranch-coin-shine 1\.5s steps\(4(?:,end)?\) infinite/,
  );
  assert.match(
    workspaceStyles,
    /\.zoo-ranch-spark\{[^}]*animation:zoo-ranch-coin-shine \.32s steps\(4(?:,end)?\) both/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-shop-new\s*\{[^}]+position:\s*absolute[^}]+inset-block-start:\s*0[^}]+inset-inline-end:\s*0[^}]+background-color:\s*#b83232/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-shop-rules p\s*\{[^}]+white-space:\s*pre-line/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-detail\s*\{[^}]+grid-row:\s*1\s*\/\s*-1/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-detail-header\s*\{[^}]+justify-content:\s*space-between/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-profile \.zoo-ranch-catalog-tile\s*\{[^}]+width:\s*56px/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-detail-stats,\s*\.zoo-ranch-roster-detail-housing\s*\{[^}]*flex-wrap:\s*wrap/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-profile \.zoo-ranch-growth-time\s*\{[^}]+display:\s*block/,
  );
  assert.doesNotMatch(styles, /zoo-ranch-roster-(confirmation|dialog)/);
  assert.match(
    styles,
    /\.zoo-ranch-roster-filter\.hw-combobox\s*\{[^}]+\binline-size:\s*fit-content;[^}]+min-inline-size:\s*6em;[^}]+max-inline-size:\s*8em;/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-filter-option\[data-divider\]\)\s*\{[^}]+border-block-start:/,
  );
  assert.match(
    styles,
    /\.hw-combobox-popup:has\(\.zoo-ranch-filter-option\) \[role="listbox"\]\s*\{[^}]+grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-filter-species\s*\{[^}]+overflow-y:\s*auto/,
  );
  assert.match(
    styles,
    /\.hw-combobox-popup:has\(\.zoo-ranch-filter-option\)\s*\{[^}]+overflow:\s*hidden/,
  );
  assert.match(
    styles,
    /\.sidebar-app-padded\.zoo-ranch-panel\s*\{[^}]+padding-block:\s*15px[^}]+pasture\.png[^}]+100% 100%[^}]+image-rendering:\s*pixelated/,
  );
  assert.match(styles, /\.zoo-ranch-screen\s*\{[^}]+margin:\s*0\b/);
  assert.match(styles, /\.zoo-ranch-topbar\s*\{[^}]+margin:\s*0\b/);
  assert.match(
    styles,
    /\.zoo-ranch-roster-status\s*\{[^}]+text-align:\s*end[^}]+overflow-wrap:\s*anywhere/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-select\s*\{[^}]+grid-template-columns:\s*36px minmax\(0,\s*1fr\)/,
  );
  assert.doesNotMatch(styles, /\.zoo-ranch-button\.zoo-ranch-roster-position/);
  assert.match(
    styles,
    /\.zoo-ranch-study-return-trait:hover\s*>\s*\.zoo-ranch-study-trait-tooltip/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-study-return-trait:focus-within\s*>\s*\.zoo-ranch-study-trait-tooltip/,
  );
  assert.match(styles, /\.zoo-ranch-shop-help\[aria-expanded="true"\]/);
  assert.match(
    styles,
    /\.zoo-ranch-shop-panel:not\(\[hidden\]\):has\(\.zoo-ranch-shop-rules:not\(\[hidden\]\)\)\s*\{[^}]+grid-template-rows:\s*auto minmax\(0, 1fr\)/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-shop-offer\s+\.zoo-ranch-catalog-tile\s*\{[^}]+48px/,
  );
  assert.match(styles, /zoo-ranch-roster-avatar\[data-size="large"\]/);
  assert.match(
    styles,
    /\.zoo-ranch-roster-avatar\s*\{[^}]+--ranch-avatar-size:\s*28px/,
  );
  assert.doesNotMatch(styles, /button-roaming/);
  assert.match(
    styles,
    /\.zoo-ranch-roster-animal:is\([^)]*\[data-appearance-grade="creative"\][^)]*\[data-appearance-grade="gold"\][^)]*\)\s*\{[^}]+border-image:\s*var\(--ranch-grade-card\)/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-growth\s*\{[^}]+text-align:\s*start/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-growth-next[^}]+color:\s*var\(--ranch-muted\)/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-growth-next\[data-stage="medium"\]\s*\{[^}]+color:\s*#71644e/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-growth-time\s*\{[^}]+white-space:\s*nowrap/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-screen\.is-pasture,\s*\.zoo-ranch-screen\.is-shop:has\(\s*\.zoo-ranch-shop-panel:not\(\[hidden\]\)\s+\.zoo-ranch-shop-rules:not\(\[hidden\]\)\s*\)\s*\{[^}]+overflow:\s*hidden/,
  );
  assert.match(styles, /\.zoo-ranch-scroll\s*\{[^}]+overflow:\s*auto/);
  assert.match(styles, /@font-face[^}]+fusion-pixel-12px\.woff2/);
  assert.match(styles, /\.zoo-ranch-catalog-grid[^}]+repeat\(4,/);
  assert.match(styles, /\.zoo-ranch-catalog-tile::before\s*\{[^}]+no-repeat/);
  assert.match(styles, /\.zoo-ranch-catalog-cover\s*\{[^}]+inset:\s*4%/);
  assert.match(
    styles,
    /\.zoo-ranch-catalog-tile\[data-appearance-grade="gold"\]\s*\{[^}]+catalog-gold-locked\.png/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-catalog-tile\[data-appearance-grade="gold"\]\.is-owned\s*\{[^}]+catalog-gold-owned\.png/,
  );
  for (const grade of ["creative", "gold"])
    assert.match(
      styles,
      new RegExp(
        `:is\\(\\s*\\.zoo-ranch-roster-animal,\\s*\\.zoo-ranch-shop-offer,[^)]*\\)\\[data-appearance-grade="${grade}"\\]\\s*\\{[^}]+card-${grade}\\.png`,
      ),
    );
  assert.match(
    styles,
    /\.zoo-ranch-catalog-index\s*\{[^}]+transition:\s*opacity/,
  );
  assert.match(styles, /\.zoo-ranch-catalog-progress\s*\{[^}]+repeat\(2,/);
  assert.match(
    styles,
    /\.zoo-ranch-catalog-progress-card\s*\{[^}]+border-image:[^;]+card\.png/,
  );
  assert.doesNotMatch(styles, /data-ranch-tip/);
  const font = "assets/fonts/fusion-pixel-12px.woff2";
  assert.equal(
    fs
      .readFileSync(path.join(root, base, font))
      .subarray(0, 4)
      .toString(),
    "wOF2",
  );
  assert(ranchAssets.includes(font));
  assert(ranchAssets.includes("licenses/fusion-pixel-font.txt"));
  const skins = [
    "badge",
    "bar",
    "button",
    "button-disabled",
    "button-focus",
    "button-selected",
    "card",
    "card-creative",
    "card-gold",
    "frame",
  ];
  const covers = require("../../../src/games/zoo-ranch/catalog-covers.json");
  const lootRows = require("../../../src/games/zoo-ranch/loot-atlas.json");
  for (const [id, width, height] of [
    ["icon", 32, 32],
    ["loot-atlas", 64, 16 * lootRows.length],
    ["pasture", 160, 160],
    ["controls", 112, 16],
    ["paper", 12, 12],
    ["rule", 5, 3],
    ["scroll-track", 10, 12],
    ["scroll-thumb", 10, 12],
    ["catalog-locked", 36, 36],
    ["catalog-owned", 36, 36],
    ["catalog-highlight", 36, 36],
    ["catalog-creative-locked", 36, 36],
    ["catalog-creative-owned", 36, 36],
    ["catalog-gold-locked", 36, 36],
    ["catalog-gold-owned", 36, 36],
    ["catalog-covers", covers.columns * covers.cell, covers.rows * covers.cell],
    ...skins.map((id) => [id, 18, 18]),
  ]) {
    const file = `assets/images/zoo-ranch/${id}.png`;
    const image = fs.readFileSync(path.join(root, base, file));
    assert.equal(image.readUInt32BE(16), width);
    assert.equal(image.readUInt32BE(20), height);
    if (id !== "icon") assert(styles.includes(`/${id}.png`));
    const cache = id === "loot-atlas" ? assets : ranchAssets;
    assert(cache.includes(file), `${file} is available offline`);
  }
  const { createCanvas, loadImage } = require("@napi-rs/canvas");
  const atlas = await loadImage(
    path.join(root, base, "assets/images/zoo-ranch/loot-atlas.png"),
  );
  for (const [row, name] of lootRows.entries()) {
    const strip = await loadImage(
      path.join(root, "assets/images/zoo-ranch", name + ".png"),
    );
    const frames = new Set();
    const context = createCanvas(16, 16).getContext("2d");
    const original = createCanvas(16, 16).getContext("2d");
    for (let index = 0; index < 4; index++) {
      context.clearRect(0, 0, 16, 16);
      original.clearRect(0, 0, 16, 16);
      context.drawImage(atlas, index * 16, row * 16, 16, 16, 0, 0, 16, 16);
      original.drawImage(strip, index * 16, 0, 16, 16, 0, 0, 16, 16);
      const { data } = context.getImageData(0, 0, 16, 16);
      assert.deepEqual(
        data,
        original.getImageData(0, 0, 16, 16).data,
        `${name} pixels match`,
      );
      assert(
        data.some((channel, i) => i % 4 === 3 && channel > 0),
        `${name} frame ${index} is visible`,
      );
      frames.add(Buffer.from(data).toString("base64"));
    }
    assert.equal(frames.size, 4, `${name} has four distinct frames`);
  }
  await verifyCoverCenters(base, covers);
  assert(
    ranchAssets.some(
      (file) => file.split("?")[0] === `workspace/${ranch.file}`,
    ),
    "the ranch view is available offline",
  );
  assert.equal(
    JSON.parse(read(base + ".worktime-installed-version")).version,
    JSON.parse(read("package.json")).version,
  );
}

async function verifyCoverCenters(base, { cells, columns, cell }) {
  const { createCanvas, loadImage } = require("@napi-rs/canvas");
  const {
    pets,
  } = require("../../../src/workspace/top-pets/sprite-catalog.json");
  const variants = Object.keys(pets).flatMap((type) =>
    Object.keys(pets[type].variants).map((color) => `${type}/${color}`),
  );
  assert.deepEqual(Object.keys(cells).sort(), variants.sort());
  assert.equal(new Set(Object.values(cells)).size, variants.length);
  const image = await loadImage(
    path.join(root, base, "assets/images/zoo-ranch/catalog-covers.png"),
  );
  const context = createCanvas(image.width, image.height).getContext("2d");
  context.drawImage(image, 0, 0);
  for (const [name, index] of Object.entries(cells)) {
    const { data } = context.getImageData(
      (index % columns) * cell,
      Math.floor(index / columns) * cell,
      cell,
      cell,
    );
    const x = [];
    const y = [];
    for (let i = 0; i < cell * cell; i++) {
      if (data[i * 4 + 3] <= 32) continue;
      x.push(i % cell);
      y.push(Math.floor(i / cell));
    }
    assert(x.length, `${name} has a visible cover`);
    for (const positions of [x, y]) {
      const first = Math.min(...positions);
      const last = Math.max(...positions);
      assert(Math.abs(first + last - (cell - 1)) <= 1, `${name} is centered`);
    }
  }
}

async function verifyViews() {
  const { JSDOM } = require("jsdom");
  const { act } = require("react");
  const { flushSync } = require("react-dom");
  const local = indexedFixture();
  const dom = new JSDOM(
    '<button id="work-area">Work area</button><aside class="editor"><header id="sidebarHeader"></header><section id="ranch-panel"></section></aside>',
  );
  const { window } = dom;
  const { document } = window;
  Object.assign(window, global.window);
  class Observer {
    observe() {}
    disconnect() {}
  }
  const realNow = Date.now;
  let now = realNow();
  const setInterval = window.setInterval.bind(window);
  let updateCountdown;
  window.setInterval = (tick, delay) => {
    if (delay === 1000) updateCountdown = tick;
    return setInterval(tick, delay);
  };
  const mini = document.querySelector("#ranch-panel");
  const heading = document.querySelector("#sidebarHeader");
  let returned = false;
  let development = false;
  let mounted;
  Object.assign(globalThis, {
    window,
    document,
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
    WorkTimeApp: {
      ui: {},
      isDevelopmentEnabled: () => development,
      services: { assets: { url: (file) => file } },
      i18n: {
        number: String,
        t: (key, params) =>
          `${key.includes(".traitEffect.") ? "effect " : ""}${key.split(".").at(-1)}${params ? " " + Object.values(params).join("/") : ""}`,
      },
    },
  });
  const { createRoot } = require("react-dom/client");
  const load = loader({
    "./select.css": {},
    "../../mount-view": {
      mountView(host) {
        const view = createRoot(host);
        return {
          render: (content) => flushSync(() => view.render(content)),
          dispose: () => view.unmount(),
        };
      },
    },
    "../../ApplicationTheme": { useLanguage: () => "en" },
    "../sidebar-theme": { SidebarTheme: ({ children }) => children },
  });
  const { registerZooRanchViews } = load("../../games/zoo-ranch/entry");
  const { startRanch } = load("../../workspace/top-pets/ranch-store");
  const { catalog, colorLabel } = load("../../workspace/top-pets/pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  const { traitRarity } = load("ranch-traits");
  const catalogSize = Object.keys(catalog).length;
  const { ui } = globalThis.WorkTimeApp;
  const button = (name) =>
    [...mini.querySelectorAll("button")].find(
      (element) =>
        element.textContent === name ||
        element.getAttribute("aria-label") === name,
    );
  async function click(control) {
    await act(async () => {
      (typeof control === "string" ? button(control) : control).click();
      await new Promise(setImmediate);
      await local.flush();
    });
  }
  async function seed(change) {
    change(local.read());
    local.read().revision++;
    await act(() => startRanch());
  }
  const shopItems = () =>
    [
      ...mini.querySelectorAll(
        ".zoo-ranch-shop-offer .zoo-ranch-shop-animal-name > strong",
      ),
    ].map(({ textContent }) => textContent);
  const balance = () => mini.querySelector(".zoo-ranch-balance")?.textContent;
  const roster = () => [...mini.querySelectorAll(".zoo-ranch-roster-select")];
  const rowGrowth = (row) =>
    row.closest("li").querySelector(".zoo-ranch-roster-growth");
  const details = () => mini.querySelector(".zoo-ranch-roster-detail");
  const history = () =>
    [...details().querySelectorAll(".zoo-ranch-roster-history li")].map(
      ({ textContent }) => textContent,
    );

  try {
    Date.now = () => now;
    registerZooRanchViews();
    await act(async () => {
      mounted = ui.mountZooRanch(mini, () => {
        returned = true;
      });
      await startRanch();
    });
    assert.equal(heading.querySelector("h2").textContent, "name");
    assert.equal(heading.querySelector("button"), null);
    assert.equal(mounted.focusTarget(), button("back"));
    const visibility = button("showTopPets");
    assert.equal(visibility.getAttribute("aria-pressed"), "true");
    await click(visibility);
    assert.equal(visibility.getAttribute("aria-pressed"), "false");
    assert.equal(local.read().enabled, false);
    await click("catalog");
    assert.equal(button("showTopPets"), undefined);
    await click("pasture");
    assert.equal(button("showTopPets").getAttribute("aria-pressed"), "false");
    await click("showTopPets");
    assert.equal(local.read().enabled, true);
    assert.equal(button("showTopPets").getAttribute("aria-pressed"), "true");
    assert.equal(mini.querySelector("h2, [data-sidebar-app-expand]"), null);
    const toolbar = mini.querySelector(".zoo-ranch-topbar");
    assert.deepEqual(
      [...toolbar.querySelectorAll("nav button")].map(
        (tab) => tab.dataset.ranchPage,
      ),
      ["pasture", "catalog", "breeding", "study", "shop"],
    );
    assert.equal(
      toolbar.querySelector('[aria-current="page"]'),
      button("pasture"),
    );
    assert.equal(mini.querySelector("[title], .ant-btn"), null);
    assert.equal(toolbar.querySelectorAll("nav .zoo-ranch-button").length, 5);
    const back = button("back");
    assert.equal(back.parentElement, toolbar);
    assert(back.classList.contains("zoo-ranch-button"));
    assert.equal(back.querySelector(".zoo-ranch-glyph").dataset.glyph, "back");
    assert.equal(balance(), undefined);
    await seed(withoutTraits);
    const stats = mini.querySelector(".zoo-ranch-roster-actions");
    const scrolling = mini.querySelector(
      ".zoo-ranch-roster-list.zoo-ranch-scroll",
    );
    const rulesDetail = mini.querySelector(".zoo-ranch-roster-rules");
    assert.equal(stats.nextElementSibling, rulesDetail);
    assert.equal(rulesDetail.nextElementSibling, scrolling);
    assert.deepEqual(
      [...stats.children].map((element) => element.tagName),
      ["DIV", "DIV"],
    );
    assert.match(stats.textContent, /ranchSize 2\|freeRangeCount 0\/2/);
    const filterOptions = () => [
      ...document.querySelectorAll('[role="listbox"] [role="option"]'),
    ];
    async function openFilter() {
      stats.querySelector(".zoo-ranch-roster-filter").getClientRects = () => [
        new window.DOMRect(40, 30, 96, 26),
      ];
      await click("rosterFilter");
    }
    async function selectFilter(label) {
      if (filterOptions().length === 0) await openFilter();
      await act(() =>
        filterOptions()
          .find((option) => option.textContent === label)
          .click(),
      );
    }
    assert.deepEqual(
      [...stats.querySelectorAll("button")].map((control) =>
        control.getAttribute("aria-label"),
      ),
      ["rosterFilter", "showTopPets", "ranchRules"],
    );
    assert.equal(stats.querySelector("select"), null);
    await openFilter();
    assert.deepEqual(
      filterOptions().map(({ textContent }) => textContent),
      ["allAnimals", "roaming", "filterRare", "filterTopGrade", "Cat", "Fox"],
    );
    assert.deepEqual(
      filterOptions()
        .filter((option) => option.querySelector("[data-divider]"))
        .map(({ textContent }) => textContent),
      ["filterRare"],
    );
    assert.deepEqual(
      [
        ...document.querySelectorAll(
          '.zoo-ranch-filter-species [role="option"]',
        ),
      ].map(({ textContent }) => textContent),
      ["Cat", "Fox"],
    );
    const species = document.querySelector(".zoo-ranch-filter-species");
    const fixedFilters = species.previousElementSibling;
    const filterPopup = species.closest(".hw-combobox-popup");
    assert.deepEqual(
      [...fixedFilters.children].map(({ textContent }) => textContent),
      ["allAnimals", "roaming", "filterRare", "filterTopGrade"],
    );
    assert.equal(fixedFilters.hasAttribute("data-select-scroll"), false);
    assert.equal(species.hasAttribute("data-select-scroll"), true);
    species.getBoundingClientRect = () => new window.DOMRect(100, 10, 80, 90);
    species.lastElementChild.getBoundingClientRect = () =>
      new window.DOMRect(100, 130, 80, 20);
    async function pressFilterKey(key) {
      await act(() =>
        button("rosterFilter").dispatchEvent(
          new window.KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
    }
    await pressFilterKey("End");
    assert.equal(
      button("rosterFilter").getAttribute("aria-activedescendant"),
      species.lastElementChild.id,
    );
    assert.equal(species.scrollTop, 50);
    assert.equal(filterPopup.scrollTop, 0);
    await pressFilterKey("Home");
    assert.equal(
      button("rosterFilter").getAttribute("aria-activedescendant"),
      fixedFilters.firstElementChild.id,
    );
    assert.equal(species.scrollTop, 50);
    assert.equal(fixedFilters.scrollTop, 0);
    assert.equal(filterPopup.scrollTop, 0);
    await selectFilter("Cat");
    assert.equal(roster().length, 1);
    assert.match(roster()[0].textContent, /Cat/);
    await selectFilter("roaming");
    assert.equal(roster().length, 0);
    assert.match(scrolling.textContent, /noMatchingAnimals/);
    assert.match(stats.textContent, /freeRangeCount 0\/2/);
    const originalColors = local.read().animals.map(({ color }) => color);
    await seed((save) => {
      save.animals[0].color = catalog.cat.colors.find(
        (color) => appearanceGrade("cat", color) === "creative",
      );
      save.animals[1].color = catalog.fox.colors.find(
        (color) => appearanceGrade("fox", color) === "gold",
      );
    });
    await selectFilter("filterRare");
    assert.equal(roster().length, 1);
    assert.match(roster()[0].textContent, /Cat/);
    assert.equal(roster()[0].parentElement.dataset.appearanceGrade, "creative");
    await selectFilter("filterTopGrade");
    assert.equal(roster().length, 1);
    assert.match(roster()[0].textContent, /Fox/);
    assert.equal(roster()[0].parentElement.dataset.appearanceGrade, "gold");
    await click(roster()[0].parentElement.lastElementChild);
    assert.match(
      details().querySelector(".zoo-ranch-roster-profile").textContent,
      /· gold/,
    );
    assert(
      details().querySelector(
        '.zoo-ranch-roster-profile .zoo-ranch-catalog-tile.is-owned[data-appearance-grade="gold"]',
      ),
    );
    const goldSale = details().querySelector(".zoo-ranch-roster-sale");
    assert.equal(goldSale.disabled, false);
    await click(goldSale);
    assert.equal(document.activeElement, button("confirmSale"));
    await click("cancelSale");
    await click("close");
    await seed((save) => {
      save.animals.forEach((pet, index) => {
        pet.color = originalColors[index];
      });
    });
    await selectFilter("Fox");

    button("ranchRules").focus();
    await click("ranchRules");
    assert.equal(rulesDetail.hidden, false);
    assert.equal(scrolling.hidden, true);
    assert.equal(mini.querySelector("dialog"), null);
    assert.equal(
      button("closeRanchRules").getAttribute("aria-expanded"),
      "true",
    );
    const growthTab = button("growthRules");
    const coinTab = button("coinRules");
    const ruleContent = () =>
      rulesDetail.querySelector(".zoo-ranch-rule-content");
    assert.equal(growthTab.getAttribute("aria-pressed"), "true");
    assert.equal(coinTab.getAttribute("aria-pressed"), "false");
    assert.equal(coinTab.getAttribute("aria-controls"), ruleContent().id);
    assert.deepEqual(
      [...rulesDetail.querySelectorAll("tbody td")].map(
        ({ textContent }) => textContent,
      ),
      ["growthRate 0.2", "growthRate 1.5", "growthRate 0.1", "growthRate 0.75"],
    );
    assert.match(ruleContent().textContent, /growthOfflineLimit 12/);
    coinTab.focus();
    await click("coinRules");
    assert.equal(document.activeElement, coinTab);
    assert.equal(growthTab.getAttribute("aria-pressed"), "false");
    assert.equal(coinTab.getAttribute("aria-pressed"), "true");
    assert.equal(ruleContent().getAttribute("aria-label"), "coinRules");
    assert.equal(ruleContent().querySelector("table"), null);
    assert.deepEqual(
      [...ruleContent().querySelectorAll("p")].map(
        ({ textContent }) => textContent,
      ),
      [
        "coinRulesDrops 30/2/25%/25%/35%/50%",
        "coinRulesDiamond 3%/6%/10",
        "coinRulesLimits 2/14",
        "coinRulesPickup",
        "amethystRules 2 minutes/8 minutes/10%/25%/2/3",
      ],
    );
    await act(() => {
      development = true;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    assert.match(ruleContent().textContent, /coinRulesDiamond 3%\/6%\/10/);
    await act(() => {
      development = false;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    await click("growthRules");
    assert.equal(growthTab.getAttribute("aria-pressed"), "true");
    assert.match(ruleContent().textContent, /growthOfflineLimit 12/);
    await click("coinRules");
    button("closeRanchRules").focus();
    await click("closeRanchRules");
    assert.equal(rulesDetail.hidden, true);
    assert.equal(scrolling.hidden, false);
    assert.equal(document.activeElement, button("ranchRules"));
    await click("ranchRules");
    assert.equal(button("growthRules").getAttribute("aria-pressed"), "true");
    await click("closeRanchRules");
    assert.equal(button("rosterFilter").textContent, "Fox");
    assert.equal(roster().length, 1);
    await selectFilter("allAnimals");
    assert.equal(button("nextAnimal"), undefined);
    assert.equal(button("previousAnimal"), undefined);
    assert.equal(button("feed"), undefined);
    const [catRow, foxRow] = roster();
    assert.equal(catRow.children.length, 2);
    assert(catRow.children[0].querySelector(".zoo-ranch-catalog-cover"));
    assert.equal(
      catRow.querySelector(".zoo-ranch-roster-identity strong").textContent,
      "Cat",
    );
    assert(
      catRow.querySelector(".zoo-ranch-roster-identity small").textContent,
    );
    const catGrowth = rowGrowth(catRow);
    const foxGrowth = rowGrowth(foxRow);
    assert.equal(catGrowth.firstChild.textContent, "juvenile");
    assert.equal(foxGrowth.firstChild.textContent, "juvenile");
    assert.equal(
      catGrowth.querySelector(".zoo-ranch-growth-next").textContent,
      " - adult",
    );
    assert.equal(
      foxGrowth.querySelector(".zoo-ranch-growth-next").textContent,
      " - subadult",
    );
    assert.equal(
      foxGrowth.querySelector(".zoo-ranch-growth-next").dataset.stage,
      "medium",
    );
    assert.equal(
      catGrowth.querySelector(".zoo-ranch-growth-next").dataset.stage,
      "large",
    );
    assert.equal(catGrowth.querySelector("time").dateTime, "PT1800M");
    assert.equal(catGrowth.querySelector("time").textContent, "30h");
    assert.equal(foxGrowth.querySelector("time").dateTime, "PT900M");
    const foxCard = foxRow.parentElement;
    const foxStatus = foxCard.querySelector(".zoo-ranch-roster-status");
    const foxPlacement = foxStatus.querySelector(".zoo-ranch-roster-position");
    const foxDetails = foxStatus.nextElementSibling;
    assert.equal(foxGrowth.parentElement, foxStatus);
    assert.equal(foxPlacement.tagName, "SPAN");
    assert.equal(foxPlacement.className, "zoo-ranch-roster-position");
    assert.equal(foxPlacement.textContent, "penned");
    assert.equal(foxCard.dataset.placement, "penned");
    assert.equal(foxDetails.tagName, "BUTTON");
    assert.equal(foxDetails.textContent, "i");
    assert.match(
      foxDetails.getAttribute("aria-label"),
      /^viewAnimalDetails Fox\//,
    );
    await act(() => foxPlacement.click());
    assert.equal(details(), null);
    await act(() => foxRow.click());
    assert.equal(foxRow.getAttribute("aria-pressed"), "true");
    assert.equal(catRow.getAttribute("aria-pressed"), "false");
    assert.equal(foxRow.getAttribute("aria-expanded"), null);
    assert(
      !scrolling.querySelector(
        "details, [type=checkbox], #zoo-ranch-roster-details",
      ),
    );
    assert.equal(foxDetails.hasAttribute("aria-haspopup"), false);
    assert.equal(button("send"), undefined);
    await selectFilter("Fox");
    scrolling.scrollTop = 18;
    await click(foxDetails);
    assert.equal(details().parentElement, scrolling.parentElement);
    assert(details().parentElement.matches(".is-pasture > .zoo-ranch-content"));
    assert.equal(details().querySelector("h3").textContent, "Fox");
    const detailHeader = details().firstElementChild;
    assert(detailHeader.classList.contains("zoo-ranch-roster-detail-header"));
    assert.equal(detailHeader.lastElementChild, button("close"));
    assert(button("close").querySelector('svg[aria-hidden="true"]'));
    assert.equal(details().querySelectorAll('[aria-label="close"]').length, 1);
    assert(
      details().querySelector(
        ".zoo-ranch-roster-profile .zoo-ranch-catalog-cover",
      ),
    );
    assert.equal(
      details().querySelector(".zoo-ranch-roster-profile time").dateTime,
      "PT900M",
    );
    const housing = details().querySelector(".zoo-ranch-roster-detail-housing");
    assert.match(housing.textContent, /currentRaisingMode penned/);
    const production = housing.nextElementSibling;
    assert(production.matches(".zoo-ranch-roster-coin-production"));
    assert(production.querySelector(".zoo-ranch-coin-icon"));
    assert.equal(production.textContent, "coinsProduced 0");
    await seed((save) => {
      const fox = save.animals[1];
      fox.collectedCoinValue = 3;
      save.coins.push({
        id: save.nextCoin++,
        animal: fox.id,
        side: fox.side,
        position: 0.5,
        diamond: true,
      });
    });
    assert.equal(production.textContent, "coinsProduced 13");
    await seed((save) => {
      delete save.animals[1].collectedCoinValue;
      save.coins.pop();
    });
    const actions = details().querySelector(".zoo-ranch-roster-detail-actions");
    assert.deepEqual(
      [...actions.children],
      [details().querySelector("button.zoo-ranch-roster-sale"), button("send")],
    );
    assert(actions.nextElementSibling.matches(".zoo-ranch-roster-history"));
    assert.deepEqual(history(), ["founder"]);
    assert.doesNotMatch(details().textContent, /freeRangeGrowthBonus|50%/);
    assert.equal(mini.querySelector('dialog, [role="dialog"]'), null);
    assert.equal(document.activeElement, button("close"));
    assert.equal(stats.hidden, true);
    assert.equal(scrolling.hidden, true);
    scrolling.scrollTop = 0;
    const workArea = document.querySelector("#work-area");
    workArea.focus();
    assert.equal(document.activeElement, workArea);
    assert.equal(workArea.closest("[inert]"), null);
    assert.equal(local.read().animals[1].outside, false);
    await click("close");
    assert.equal(local.read().animals[1].outside, false);
    assert.equal(details(), null);
    assert.equal(document.activeElement, foxDetails);
    assert.equal(stats.hidden, false);
    assert.equal(scrolling.hidden, false);
    assert.equal(scrolling.scrollTop, 18);
    assert.equal(button("rosterFilter").textContent, "Fox");
    assert.equal(roster().length, 1);

    await click(foxDetails);
    const escape = new window.KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    await act(() => button("close").dispatchEvent(escape));
    assert.equal(escape.defaultPrevented, true);
    assert.equal(details(), null);
    assert.equal(document.activeElement, foxDetails);
    assert.equal(scrolling.scrollTop, 18);

    await click(foxDetails);
    await click("send");
    assert.equal(details(), null);
    assert.equal(document.activeElement, foxDetails);
    assert.equal(scrolling.scrollTop, 18);
    assert.equal(button("rosterFilter").textContent, "Fox");
    assert.equal(roster().length, 1);
    assert.match(stats.textContent, /ranchSize 2.*freeRangeCount 1\/2/);
    assert.equal(foxPlacement.textContent, "roaming");
    assert.equal(foxCard.dataset.placement, "roaming");
    assert.equal(foxGrowth.querySelector("time").dateTime, "PT120M");
    assert.equal(
      foxGrowth.querySelector(".zoo-ranch-growth-time").textContent,
      "2h（growthRate 1.5）",
    );
    await selectFilter("allAnimals");
    await act(() => roster()[0].click());
    assert.equal(foxRow.getAttribute("aria-pressed"), "false");
    assert.equal(foxCard.dataset.placement, "roaming");
    await act(() => foxRow.click());
    assert.equal(roster().length, 2);
    assert.equal(scrolling.scrollTop, 18);
    await selectFilter("roaming");
    assert.equal(roster().length, 1);
    assert.match(roster()[0].textContent, /Fox/);
    await click(foxDetails);
    assert.match(details().textContent, /currentRaisingMode roaming/);
    assert.equal(local.read().animals[1].outside, true);
    await click("recall");
    assert.equal(details(), null);
    assert.equal(roster().length, 0);
    assert.equal(document.activeElement, button("rosterFilter"));
    assert.equal(button("rosterFilter").textContent, "roaming");
    await selectFilter("allAnimals");
    assert.match(stats.textContent, /freeRangeCount 0/);
    const recalledFox = roster()[1];
    assert.equal(
      recalledFox.closest("li").querySelector(".zoo-ranch-roster-position")
        .textContent,
      "penned",
    );
    assert.equal(recalledFox.parentElement.dataset.placement, "penned");
    assert.equal(
      rowGrowth(recalledFox).querySelector("time").dateTime,
      "PT900M",
    );
    assert.equal(button("feed"), undefined);
    await click("catalog");
    const tiles = [...mini.querySelectorAll(".zoo-ranch-catalog-tile")];
    const catalogCaption = (tile) =>
      tile.parentElement.querySelector(".zoo-ranch-catalog-label")?.textContent;
    assert.equal(tiles.length, catalogSize);
    const ownedTiles = tiles.filter((tile) =>
      tile.classList.contains("is-owned"),
    );
    const lockedTiles = tiles.filter(
      (tile) => !tile.classList.contains("is-owned"),
    );
    assert.deepEqual(ownedTiles.map(catalogCaption).sort(), ["Cat", "Fox"]);
    for (const tile of ownedTiles)
      assert.equal(
        tile.getAttribute("aria-label").split(" · ")[0],
        catalogCaption(tile),
      );
    for (const tile of lockedTiles) {
      assert.equal(catalogCaption(tile), "**");
      assert.equal(tile.getAttribute("aria-label"), "locked");
    }
    const progressValues = () =>
      [...mini.querySelectorAll(".zoo-ranch-catalog-progress progress")].map(
        (bar) => [bar.getAttribute("aria-label"), bar.value, bar.max],
      );
    assert.deepEqual(progressValues(), [
      ["catalogSpeciesProgress", 2, catalogSize],
      ["catalogGoldProgress", 0, catalogSize],
    ]);
    assert(!mini.querySelector("[data-ranch-tip], [title]"));
    assert(
      tiles.every((tile) =>
        tile.querySelector(".zoo-ranch-catalog-cover[aria-hidden=true]"),
      ),
    );
    assert.equal(button("x6"), undefined);
    const index = mini.querySelector(".zoo-ranch-catalog-index");
    index.scrollTop = 20;
    const goldFox = catalog.fox.colors.find(
      (color) => appearanceGrade("fox", color) === "gold",
    );
    const alternate = catalog.fox.colors.pop();
    assert.match(alternate, /^creative-/);
    catalog.fox.colors.unshift(alternate);
    const source = button("Fox · viewAppearances");
    const sourceBox = new window.DOMRect(160, 140, 54, 54);
    const heroBox = new window.DOMRect(110, 20, 68, 68);
    const movingBox = new window.DOMRect(135, 75, 60, 60);
    let movement;
    window.HTMLElement.prototype.getBoundingClientRect = function () {
      if (this === source) return sourceBox;
      return movement?.active ? movingBox : heroBox;
    };
    window.HTMLElement.prototype.animate = (frames) => {
      movement = {
        frames,
        active: true,
        cancel() {
          this.active = false;
        },
      };
      return movement;
    };
    await click("Fox · viewAppearances");
    assert.equal(
      movement.frames[0].transform,
      `translate(50px, 120px) scale(${54 / 68})`,
    );
    assert.equal(movement.frames[1].transform, "translate(0px, 0px) scale(1)");
    assert.equal(
      toolbar.querySelector('[aria-current="page"]'),
      button("catalog"),
    );
    assert(index.hasAttribute("inert"));
    assert.equal(document.activeElement, button("closeAppearances"));
    const coats = mini.querySelector(".zoo-ranch-catalog-coats");
    const coatTiles = () => [
      ...coats.querySelectorAll(".zoo-ranch-catalog-tile"),
    ];
    const unlockedCoats = () =>
      coatTiles().filter((tile) => tile.classList.contains("is-owned"));
    assert.equal(coatTiles().length, catalog.fox.colors.length);
    assert.deepEqual(
      coatTiles().map((tile) => tile.dataset.appearanceGrade),
      [...Array(8).fill("standard"), ...Array(3).fill("creative"), "gold"],
    );
    const creativeTile = coatTiles()[8];
    assert.match(
      creativeTile.getAttribute("aria-label"),
      /creativeAppearance.*locked/,
    );
    const goldTile = coatTiles().at(-1);
    assert.match(goldTile.getAttribute("aria-label"), /goldAppearance.*locked/);
    assert(!goldTile.classList.contains("is-owned"));
    assert.equal(unlockedCoats().length, 1);
    const [ownedFox] = local.read().collectedCoats.fox;
    assert.equal(
      catalogCaption(unlockedCoats()[0]),
      colorLabel(ownedFox, "en"),
    );
    assert.deepEqual(
      coatTiles().map(catalogCaption).sort(),
      catalog.fox.colors.map((color) => colorLabel(color, "en")).sort(),
    );
    for (const tile of coatTiles())
      assert.equal(
        tile.getAttribute("aria-label").split(" · ")[0],
        catalogCaption(tile),
      );
    const coverPosition = (tile) =>
      tile.querySelector(".zoo-ranch-catalog-cover").style.backgroundPosition;
    const assertFoxCover = (tile) => {
      const hero = mini.querySelector(".zoo-ranch-catalog-hero");
      for (const cover of [source, hero]) {
        assert.equal(
          cover.dataset.appearanceGrade,
          tile.dataset.appearanceGrade,
        );
        assert.equal(coverPosition(cover), coverPosition(tile));
      }
    };
    assertFoxCover(unlockedCoats()[0]);
    await seed((save) => {
      save.collectedCoats.fox.push(alternate);
    });
    assertFoxCover(creativeTile);
    assert.deepEqual(progressValues()[1], [
      "catalogGoldProgress",
      0,
      catalogSize,
    ]);
    await seed((save) => {
      save.collectedCoats.fox.push(goldFox);
    });
    assertFoxCover(goldTile);
    assert.equal(unlockedCoats().length, 3);
    assert.deepEqual(progressValues(), [
      ["catalogSpeciesProgress", 2, catalogSize],
      ["catalogGoldProgress", 1, catalogSize],
    ]);
    assert(creativeTile.classList.contains("is-owned"));
    assert.match(
      creativeTile.getAttribute("aria-label"),
      /creativeAppearance.*appearanceCollected/,
    );
    assert.match(
      goldTile.getAttribute("aria-label"),
      /goldAppearance.*appearanceCollected/,
    );
    assert(goldTile.classList.contains("is-owned"));
    assert.equal(catalogCaption(creativeTile), colorLabel(alternate, "en"));
    assert.equal(catalogCaption(goldTile), colorLabel(goldFox, "en"));
    await act(() =>
      button("closeAppearances").dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      ),
    );
    assert.equal(
      movement.frames[0].transform,
      `translate(25px, 55px) scale(${60 / 68})`,
    );
    assert.equal(
      movement.frames[1].transform,
      `translate(50px, 120px) scale(${54 / 68})`,
    );
    const closing = movement;
    await click("Fox · goldAppearance · viewAppearances");
    assert(!closing.active);
    assert.equal(
      movement.frames[0].transform,
      `translate(25px, 55px) scale(${60 / 68})`,
    );
    await click("closeAppearances");
    await act(() => movement.onfinish());
    assert.equal(mini.querySelector(".zoo-ranch-catalog-hero"), null);
    assert.equal(document.activeElement, source);
    assert.equal(index.scrollTop, 20);
    assert(!index.hasAttribute("inert"));
    await click("pasture");
    assert.equal(mini.querySelectorAll(".zoo-ranch-roster-animal").length, 2);
    await act(() => roster()[1].click());
    await seed((save) => {
      save.animals[1].growthMs = 25 * 60_000;
    });
    assert.equal(
      rowGrowth(roster()[1]).querySelector("time").textContent,
      "12h55m",
    );
    assert.equal(
      rowGrowth(roster()[1]).querySelector(".zoo-ranch-growth-time")
        .textContent,
      "12h55m",
    );
    await seed((save) => {
      save.animals[1].growthMs = 3 * hour - 45_000;
    });
    assert.equal(rowGrowth(roster()[1]).querySelector("time").dateTime, "PT4M");
    assert.equal(
      rowGrowth(roster()[1]).querySelector("time").textContent,
      "4m",
    );
    await seed((save) => {
      save.growthClock.at = Date.now() - 8 * 60_000;
      save.growthClock.visibleUntil = {};
      save.growthClock.offlineUsed = 0;
    });
    assert.equal(rowGrowth(roster()[1]).firstChild.textContent, "subadult");
    assert.equal(
      rowGrowth(roster()[1]).querySelector(".zoo-ranch-growth-next")
        .textContent,
      " - adult",
    );
    assert.equal(
      rowGrowth(roster()[1]).querySelector("time").dateTime,
      "PT1800M",
    );
    await seed((save) => {
      save.growthClock.at = Date.now() - 12 * hour;
      save.growthClock.visibleUntil = {};
      save.growthClock.offlineUsed = 0;
      save.animals[1].growthMs = 8 * hour;
    });
    assert.equal(rowGrowth(roster()[1]).textContent, "adult");
    assert.equal(rowGrowth(roster()[1]).querySelector("time"), null);
    assert.equal(
      rowGrowth(roster()[1]).querySelector(".zoo-ranch-growth-next"),
      null,
    );
    assert.equal(roster()[1].children[0].dataset.size, "large");
    await seed((save) => {
      save.shop.offers = [
        { ...bunnyOffer },
        { type: "fox", color: alternate, sex: "male" },
        {
          type: "chicken",
          sex: "female",
          color: catalog.chicken.colors.find(
            (color) => appearanceGrade("chicken", color) === "gold",
          ),
        },
      ];
    });
    await click("shop");
    const shopTabs = mini.querySelector('.zoo-ranch-shop-tabs[role="tablist"]');
    const [animalsTab, itemsTab] = shopTabs.querySelectorAll('[role="tab"]');
    const animalsPanel = document.getElementById(
      animalsTab.getAttribute("aria-controls"),
    );
    const itemsPanel = document.getElementById(
      itemsTab.getAttribute("aria-controls"),
    );
    assert.equal(shopTabs.nextElementSibling, animalsPanel);
    assert.equal(animalsTab.textContent, "animals");
    assert.equal(itemsTab.textContent, "items");
    assert.equal(animalsPanel.getAttribute("aria-labelledby"), animalsTab.id);
    assert.equal(itemsPanel.getAttribute("aria-labelledby"), itemsTab.id);
    assert.equal(itemsPanel.textContent, "");
    const assertShopTab = (showAnimals) => {
      assert.equal(animalsPanel.hidden, !showAnimals);
      assert.equal(itemsPanel.hidden, showAnimals);
      assert.equal(
        animalsTab.getAttribute("aria-selected"),
        String(showAnimals),
      );
      assert.equal(
        itemsTab.getAttribute("aria-selected"),
        String(!showAnimals),
      );
      assert.equal(animalsTab.tabIndex, showAnimals ? 0 : -1);
      assert.equal(itemsTab.tabIndex, showAnimals ? -1 : 0);
    };
    assertShopTab(true);
    await click(itemsTab);
    assertShopTab(false);
    itemsTab.focus();
    await act(() => {
      itemsTab.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "ArrowLeft",
          bubbles: true,
        }),
      );
    });
    assertShopTab(true);
    assert.equal(document.activeElement, animalsTab);
    assert.equal(balance(), "0");
    assert(mini.querySelector(".zoo-ranch-shop-heading > .zoo-ranch-balance"));
    const shopHelp = button("shopRules");
    assert.equal(shopHelp.textContent, "?");
    assert(shopHelp.classList.contains("zoo-ranch-button"));
    assert.equal(shopHelp.previousElementSibling, button("refreshWithCoins 2"));
    const rules = document.getElementById(
      shopHelp.getAttribute("aria-controls"),
    );
    const inventory = mini.querySelector(".zoo-ranch-shop-inventory");
    assert.equal(shopHelp.getAttribute("aria-expanded"), "false");
    assert.equal(rules.hidden, true);
    assert.equal(inventory.hidden, false);
    shopHelp.focus();
    await click("shopRules");
    assert.equal(shopHelp.getAttribute("aria-expanded"), "true");
    assert.equal(document.activeElement, shopHelp);
    assert.equal(rules.hidden, false);
    assert.equal(shopHelp.textContent, "×");
    assert.equal(inventory.hidden, true);
    assert.equal(shopHelp.parentElement.childElementCount, 1);
    await click(itemsTab);
    assertShopTab(false);
    await click(animalsTab);
    assertShopTab(true);
    assert.equal(rules.hidden, false);
    assert.deepEqual(
      [...rules.querySelectorAll("[data-appearance-grade] dd")].map(
        ({ textContent }) => textContent,
      ),
      ["90%", "9.5%", "0.5%"],
    );
    const gradeLabels = [
      ...rules.querySelectorAll("[data-appearance-grade] dt"),
    ];
    assert.deepEqual(
      gradeLabels.map((label) =>
        label.classList.contains("summary-number-accessible"),
      ),
      [true, true, true],
    );
    const amethyst = rules.querySelector(".zoo-ranch-shop-amethyst");
    assert.equal(
      amethyst,
      rules.querySelector(".zoo-ranch-shop-odds").lastElementChild,
    );
    assert.equal(amethyst.querySelector("dt").textContent, "amethyst");
    assert(amethyst.querySelector("dt .summary-number-accessible"));
    assert(
      amethyst.querySelector(
        '.zoo-ranch-shop-amethyst-icon[aria-hidden="true"]',
      ),
    );
    assert.equal(amethyst.querySelector("dd").textContent, "(0)");
    assert.deepEqual(
      [...rules.querySelectorAll("p")].map(({ textContent }) => textContent),
      [
        "shopRulesRestock 3/60/2",
        "shopOdds",
        "shopRulesUnlocks 2",
        "shopSlotRules 3/100",
      ],
    );
    const milestones = rules.querySelector(".zoo-ranch-shop-milestones");
    assert.deepEqual(
      [...milestones.children].map(({ textContent }) => textContent),
      ["small 0/3", "medium 10/6", "large 15/6", "professional 20/9"],
    );
    const currentMilestones = () =>
      [...rules.querySelectorAll('li[aria-current="true"]')].map(
        ({ textContent }) => textContent,
      );
    assert.deepEqual(currentMilestones(), ["small 0/3"]);
    const originalCollection = local.read().collectedCoats;
    const originalStock = structuredClone(local.read().shop);
    for (const [count, active, offers] of [
      [9, "small 0/3", 3],
      [10, "medium 10/6", 6],
      [14, "medium 10/6", 6],
      [15, "large 15/6", 6],
      [19, "large 15/6", 6],
      [20, "professional 20/9", 9],
    ]) {
      await seed((save) => {
        save.collectedCoats = Object.fromEntries(
          Object.entries(catalog)
            .slice(0, count)
            .map(([type, { colors }]) => [type, [colors[0]]]),
        );
      });
      assert.deepEqual(currentMilestones(), [active]);
      assert.match(rules.textContent, new RegExp(`shopRulesUnlocks ${count}`));
      assert.equal(
        rules.querySelector("p").textContent,
        `shopRulesRestock ${offers}/60/2`,
      );
      assert.deepEqual(local.read().shop, originalStock);
    }
    await seed((save) => {
      save.collectedCoats = originalCollection;
    });
    assert.equal(rules.querySelector("table"), null);
    await click("closeShopRules");
    assert.equal(shopHelp.getAttribute("aria-expanded"), "false");
    assert.equal(rules.hidden, true);
    assert.equal(inventory.hidden, false);
    assert.equal(shopHelp.previousElementSibling, button("refreshWithCoins 2"));
    assert.deepEqual(shopItems(), ["Bunny", "Fox", "Chicken"]);
    const starter = () => mini.querySelector(".zoo-ranch-shop-starter");
    assert.match(starter().textContent, /starterOffer.*×6/);
    assert.equal(starter().querySelector("button").disabled, true);
    const offers = [...mini.querySelectorAll(".zoo-ranch-shop-offer")];
    assert.deepEqual(
      offers.map(
        (offer) => offer.querySelector(".zoo-ranch-shop-new")?.textContent,
      ),
      ["newAppearance", undefined, "newAppearance"],
    );
    assert.deepEqual(
      offers.map(({ dataset }) => dataset.appearanceGrade),
      ["standard", "creative", "gold"],
    );
    assert.equal(
      offers[2].querySelector(".zoo-ranch-catalog-tile").dataset
        .appearanceGrade,
      "gold",
    );
    assert.match(
      offers[1].querySelector("button").getAttribute("aria-label"),
      /creativeAppearance.*unlock 16/,
    );
    assert.match(
      offers[2].querySelector("button").getAttribute("aria-label"),
      /goldAppearance.*unlock 10/,
    );
    assert.equal(
      mini.querySelectorAll(".zoo-ranch-shop-offer .zoo-ranch-catalog-cover")
        .length,
      3,
    );
    assert.equal(
      mini.querySelectorAll(
        ".zoo-ranch-shop-offer .zoo-ranch-shop-animal-name > span",
      ).length,
      3,
    );
    const timer = mini.querySelector('[role="timer"]');
    assert.equal(timer.textContent, "60:00");
    now += 1000;
    await act(() => updateCountdown());
    assert.equal(timer.textContent, "59:59");
    const bunnyPurchase = offers[0].querySelector("button");
    assert.equal(bunnyPurchase.disabled, true);
    assert(bunnyPurchase.querySelector(".zoo-ranch-coin-icon"));
    assert.match(
      bunnyPurchase.getAttribute("aria-label"),
      /^Bunny · .+ · unlock 6$/,
    );
    assert.equal(button("expandSlots 10").disabled, true);
    const permit = mini.querySelector(".zoo-ranch-slot-purchase");
    assert.equal(mini.querySelectorAll(".zoo-ranch-upgrade").length, 1);
    assert.deepEqual(
      [...permit.children].map(({ tagName }) => tagName),
      ["H3", "SPAN", "BUTTON"],
    );
    assert.equal(permit.lastElementChild.textContent, "×10");
    assert(permit.lastElementChild.querySelector(".zoo-ranch-coin-icon"));
    assert.equal(permit.children[1].textContent, "2/12");
    assert.equal(button("refreshWithCoins 2").textContent, "refresh 2");

    await seed((save) => {
      save.balance = 60;
      const fox = save.animals.find(({ type }) => type === "fox");
      save.shop.offers[1].color = catalog.fox.colors.find(
        (color) =>
          color !== fox.color && !save.collectedCoats.fox.includes(color),
      );
      save.coins.push({
        id: 90,
        animal: save.animals[0].id,
        side: "left",
        position: 0.5,
      });
    });
    assert.equal(balance(), "60");
    assert.equal(starter().querySelector("button").disabled, false);
    assert.doesNotMatch(mini.textContent, /pending/);
    assert.equal(mini.querySelectorAll(".zoo-ranch-shop-new").length, 3);
    await click(bunnyPurchase);
    assert.equal(starter(), null);
    assert.deepEqual(shopItems(), ["Bunny", "Fox", "Chicken"]);
    assert.equal(local.read().shop.offers[0].sold, true);
    assert.equal(offers[0].querySelector(".zoo-ranch-shop-new"), null);
    assert.equal(mini.querySelectorAll(".zoo-ranch-shop-new").length, 2);
    assert.equal(local.read().animals.at(-1).color, bunnyOffer.color);
    assert.equal(local.read().animals.at(-1).size, "small");
    assert.equal(balance(), "54");
    await click("catalog");
    assert(button("Bunny · viewAppearances").classList.contains("is-owned"));
    await click("shop");
    await click("expandSlots 10");
    assert.equal(local.read().slots, 3);
    assert.equal(balance(), "44");
    assert.equal(
      mini.querySelector(".zoo-ranch-slot-purchase .zoo-ranch-upgrade-value")
        .textContent,
      "3/12",
    );
    assert(button("expandSlots 16"));
    await seed((save) => {
      save.slots = 7;
      save.balance = 54;
    });
    assert.equal(
      mini.querySelector(".zoo-ranch-slot-purchase .zoo-ranch-upgrade-value")
        .textContent,
      "7/12",
    );
    assert.equal(button("expandSlots 54").disabled, false);
    await seed((save) => {
      save.slots = 12;
      save.balance = 44;
    });
    assert.equal(
      mini.querySelector(".zoo-ranch-slot-purchase .zoo-ranch-upgrade-value")
        .textContent,
      "12/12",
    );
    assert.equal(button("maxSlots").disabled, true);
    const oldOffers = local.read().shop.offers;
    const naturalRefresh = local.read().shop.nextRefresh;
    await click("refreshWithCoins 2");
    assert.equal(local.read().shop.paid, true);
    assert.equal(balance(), "42");
    assert(
      local
        .read()
        .shop.offers.every(
          ({ type, color }) =>
            !oldOffers.some(
              (offer) => offer.type === type && offer.color === color,
            ),
        ),
    );
    assert.deepEqual(
      shopItems(),
      local.read().shop.offers.map(({ type }) => catalog[type].labels.en),
    );
    assert.equal(local.read().shop.nextRefresh, naturalRefresh);
    assert.equal(button("refreshUsed").disabled, true);
    assert.equal(
      button("shopRules").previousElementSibling,
      button("refreshUsed"),
    );
    now = naturalRefresh;
    await act(() => updateCountdown());
    await act(async () => {
      await new Promise(setImmediate);
      await local.flush();
    });
    assert.equal(local.read().shop.paid, false);
    assert.equal(balance(), "42");
    assert.equal(button("refreshWithCoins 2").disabled, false);
    assert.equal(mini.querySelector('[role="timer"]').textContent, "60:00");
    assert.equal(button("expandShopSlots 100"), undefined);
    const shopBeforeExpansion = structuredClone(local.read().shop);
    await seed((save) => {
      save.collectedCoats = Object.fromEntries(
        Object.entries(catalog)
          .slice(0, 20)
          .map(([type, { colors }]) => [type, [colors[0]]]),
      );
      save.balance = 302;
    });
    await click("refreshWithCoins 2");
    assert.equal(shopItems().length, 9);
    for (let count = 10; count <= 12; count++) {
      await click("expandShopSlots 100");
      assert.equal(shopItems().length, count);
    }
    assert.equal(balance(), "0");
    assert.equal(button("maxShopSlots").disabled, true);
    assert.equal(
      mini.querySelector(
        ".zoo-ranch-shop-slot-purchase .zoo-ranch-upgrade-value",
      ).textContent,
      "3/3",
    );
    await click("shopRules");
    assert.equal(
      mini.querySelector(".zoo-ranch-shop-rules p").textContent,
      "shopRulesRestock 12/60/2",
    );
    await click("closeShopRules");
    await seed((save) => {
      save.collectedCoats = originalCollection;
      save.shop = shopBeforeExpansion;
    });
    await click("pasture");
    await seed((save) => {
      save.balance = 0;
      Object.assign(save.animals[1], { size: "small", growthMs: 0 });
    });
    const openDetails =
      roster()[1].parentElement.querySelector(".zoo-ranch-icon");
    await click(openDetails);
    assert.equal(
      details().querySelector(".zoo-ranch-roster-growth").firstChild
        .textContent,
      "juvenile",
    );
    assert.equal(button("open"), undefined);
    await seed((save) => {
      Object.assign(save.animals[1], { size: "medium", growthMs: 3 * hour });
    });
    assert.equal(
      details().querySelector(".zoo-ranch-roster-growth").firstChild
        .textContent,
      "subadult",
    );
    await click("open");
    const europe = button("europe");
    assert.equal(document.activeElement, europe);
    const destinations = [
      ...details().querySelectorAll(".zoo-ranch-study-map button"),
    ];
    assert.deepEqual(
      destinations.map(({ textContent, disabled }) => [textContent, disabled]),
      [
        ["europe", false],
        ["northAmerica", false],
        ["southAmerica", true],
        ["asia", false],
        ["africa", false],
        ["oceania", true],
        ["antarctica", true],
      ],
    );
    assert.equal(
      details().querySelector(".zoo-ranch-study-availability").textContent,
      "availability",
    );
    assert.doesNotMatch(details().textContent, /crowns/);
    assert(details().querySelector('header button svg[aria-hidden="true"]'));
    await act(async () => {
      europe.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    assert.equal(document.activeElement, button("open"));
    await click("open");
    await click("northAmerica");
    assert.match(
      details().querySelector("dialog").textContent,
      /northAmericaAdultsOnly/,
    );
    assert.equal(button("confirm"), undefined);
    await click("close");
    assert.equal(document.activeElement, button("northAmerica"));
    await click("africa");
    assert.match(
      details().querySelector("dialog").textContent,
      /confirmTitle africa/,
    );
    assert.match(
      details().querySelector("dialog").textContent,
      /companion subadult/,
    );
    assert.match(details().querySelector("dialog").textContent, /88%\/10%\/2%/);
    assert.match(
      details().querySelector("dialog").textContent,
      /adultsOnly.*insufficient/,
    );
    assert.equal(button("confirm").disabled, true);
    await act(() => {
      development = true;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    assert.equal(button("confirm").disabled, true);
    assert.match(
      details().querySelector("dialog").textContent,
      /adultsOnly.*insufficient/,
    );
    await act(() => {
      development = false;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    await click("cancel");
    assert.equal(document.activeElement, button("africa"));
    await click("europe");
    const confirmation = details().querySelector("dialog");
    assert.equal(confirmation.open, true);
    assert.equal(
      confirmation.closest(".zoo-ranch-screen"),
      mini.querySelector(".zoo-ranch-screen"),
    );
    assert(
      confirmation.parentElement.classList.contains("zoo-ranch-study-overlay"),
    );
    assert(details().querySelector("header").hasAttribute("inert"));
    assert(
      details().querySelector(".zoo-ranch-study-content").hasAttribute("inert"),
    );
    assert.equal(document.getElementById("work-area").closest("[inert]"), null);
    assert.equal(
      confirmation.querySelector(".zoo-ranch-study-fee").textContent,
      "balance 20",
    );
    assert.equal(
      confirmation.querySelector(".zoo-ranch-study-duration").textContent,
      "6 hr",
    );
    assert.doesNotMatch(confirmation.textContent, /%|title1/);
    assert.equal(document.activeElement, button("cancel"));
    assert.equal(balance(), undefined);
    assert.equal(button("confirm").disabled, true);
    assert.match(confirmation.textContent, /term 1.*insufficient/);
    await act(() => {
      button("cancel").dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    assert.equal(details().querySelector("dialog"), null);
    assert.equal(button("europe").closest("[inert]"), null);
    assert.equal(document.activeElement, button("europe"));
    assert.equal(local.read().balance, 0);
    await seed((save) => {
      save.balance = 55;
    });
    await click("europe");
    await click("confirm");
    assert.match(details().textContent, /away europe/);
    assert(history().includes("departed europe/1"));
    assert.equal(
      details().querySelector('[role="timer"]').textContent,
      "06:00:00",
    );
    assert.equal(local.read().balance, 35);
    await click("close");
    const rowStatus = openDetails.parentElement.querySelector(
      ".zoo-ranch-roster-position",
    );
    assert.equal(rowStatus.textContent, "status");
    assert.equal(
      openDetails.parentElement.querySelector('[role="timer"]'),
      null,
    );
    async function waitForStudyReturn() {
      now = local.read().animals[1].studyTrip.returnAt;
      await act(() => updateCountdown());
      await act(async () => {
        await new Promise(setImmediate);
        await local.flush();
      });
    }
    await waitForStudyReturn();
    assert.equal(rowStatus.textContent, "penned");
    await click(openDetails);
    assert.deepEqual(
      history().filter((entry) => entry.endsWith("europe/1")),
      ["completed europe/1"],
    );
    const studyTrait = () =>
      details().querySelector(
        ".zoo-ranch-traits > .zoo-ranch-study-trait > strong",
      );
    assert.equal(studyTrait().textContent, "title1");
    assert.equal(studyTrait().title, "badgeChance 10%");
    assert.doesNotMatch(details().textContent, /badgeChance/);
    await click("open");
    await click("europe");
    assert.equal(
      details().querySelector(".zoo-ranch-study-fee").textContent,
      "balance 35",
    );
    assert.equal(
      details().querySelector(".zoo-ranch-study-duration").textContent,
      "12 hr",
    );
    assert.equal(button("confirm").disabled, false);
    await click("cancel");
    assert.equal(details().querySelector("dialog"), null);
    assert.equal(document.activeElement, button("europe"));
    await click("europe");
    await click("confirm");
    assert.equal(local.read().balance, 0);
    assert.equal(
      details().querySelector('[role="timer"]').textContent,
      "12:00:00",
    );
    await waitForStudyReturn();
    assert.equal(studyTrait().textContent, "title2");
    assert.equal(studyTrait().title, "badgeChance 25%");
    assert.doesNotMatch(details().textContent, /badgeChance/);
    await seed((save) => {
      save.balance = 12;
      Object.assign(save.animals[1], {
        size: "large",
        growthMs: 9 * hour,
        traits: ["frugal", "wasteful"],
      });
    });
    const badges = details().querySelectorAll(
      ".zoo-ranch-roster-profile-meta > .zoo-ranch-traits > li > strong",
    );
    assert.deepEqual(
      [...badges].map(({ textContent }) => textContent),
      ["frugal", "wasteful", "title2"],
    );
    assert.equal(badges[0].title, "common · effect frugal");
    assert.equal(badges[0].parentElement.dataset.benefitRarity, "common");
    assert.equal(badges[1].title, "effect wasteful");
    assert.equal(badges[1].parentElement.dataset.benefitRarity, undefined);
    const redBadges = details().querySelectorAll(
      ".zoo-ranch-trait-drawback > strong",
    );
    assert.deepEqual([...redBadges], [badges[1]]);
    assert.equal(badges[2], studyTrait());
    await click("open");
    await click("africa");
    assert.match(details().querySelector("dialog").textContent, /companion/);
    assert.equal(button("confirm").disabled, false);
    await click("confirm");
    assert.match(details().textContent, /away africa/);
    const africaTripRow = [
      ...details().querySelectorAll(".zoo-ranch-roster-history li"),
    ].find((entry) => entry.textContent === "departed africa/1");
    assert(africaTripRow);
    const returnFocus = button("close");
    returnFocus.focus();
    await waitForStudyReturn();
    const partner = local.read().animals.at(-1);
    assert.equal(partner.type, "fox");
    assert.equal(partner.size, "medium");
    assert.equal(partner.origin, "study");
    assert.deepEqual(partner.history, []);
    assert.equal(africaTripRow.textContent, "completed africa/1");
    assert.deepEqual(
      history().filter((entry) => entry.endsWith("africa/1")),
      ["completed africa/1"],
    );
    const returnNotice = mini.querySelector(
      "dialog.zoo-ranch-study-return-dialog",
    );
    assert.equal(returnNotice.open, true);
    assert.equal(
      returnNotice.parentElement.parentElement,
      mini.querySelector(".zoo-ranch-pixel"),
    );
    assert.equal(
      document.getElementById(returnNotice.getAttribute("aria-labelledby"))
        .textContent,
      "returned",
    );
    assert.equal(document.getElementById("work-area").closest("[inert]"), null);
    assert(mini.querySelector(".zoo-ranch-topbar").hasAttribute("inert"));
    assert(mini.querySelector(".zoo-ranch-screen").hasAttribute("inert"));
    const profile = returnNotice.querySelector(
      ".zoo-ranch-study-return-profile",
    );
    assert(
      profile.querySelector(".zoo-ranch-catalog-cover").style
        .backgroundPosition,
    );
    assert.equal(
      profile.querySelector("strong").textContent,
      colorLabel(partner.color, "en"),
    );
    assert.match(profile.textContent, new RegExp(catalog.fox.labels.en));
    const grade = {
      standard: "standard",
      creative: "filterRare",
      gold: "filterTopGrade",
    }[appearanceGrade(partner.type, partner.color)];
    assert.deepEqual(
      [...returnNotice.querySelectorAll("dt, dd")].map(
        ({ textContent }) => textContent,
      ),
      [
        "returnStage",
        "subadult",
        "returnSex",
        partner.sex,
        "returnTrait",
        partner.traits[0],
        "returnGrade",
        grade,
      ],
    );
    assert.equal(document.activeElement, button("dismissReturn"));
    await act(async () => {
      button("dismissReturn").dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await local.flush();
    });
    assert.equal(mini.querySelector(".zoo-ranch-study-return-dialog"), null);
    assert.equal(document.activeElement, returnFocus);
    await click("open");
    await click("africa");
    assert.match(
      details().querySelector("dialog").textContent,
      /term 2.*12 hr/,
    );
    assert.match(details().querySelector("dialog").textContent, /80%\/16%\/4%/);
    await click("cancel");
    await seed((save) => {
      save.collectedCrowns = 100;
      save.coatSamples = { fox: 4 };
      save.balance = 8;
    });
    await click("northAmerica");
    const northAmerica = details().querySelector("dialog");
    assert.match(northAmerica.textContent, /term 1/);
    assert.match(northAmerica.textContent, /balance 8.*6 hr/);
    assert.match(northAmerica.textContent, /coatSamples 4\/1/);
    assert.match(northAmerica.textContent, /60%\/24.5%\/11%\/4.5%/);
    assert.match(northAmerica.textContent, /coatBookingHint/);
    assert.doesNotMatch(northAmerica.textContent, /coatGuarantee/);
    await seed((save) => {
      save.balance = 0;
      Object.assign(save.animals[1], {
        size: "medium",
        growthMs: 3 * hour,
        traits: ["scholar"],
      });
    });
    assert.match(northAmerica.textContent, /northAmericaAdultsOnly/);
    await act(() => {
      development = true;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    assert.match(northAmerica.textContent, /northAmericaAdultsOnly/);
    assert.equal(button("confirm"), undefined);
    await seed((save) => {
      save.balance = 16;
      Object.assign(save.animals[1], {
        size: "large",
        growthMs: 9 * hour,
        traits: [],
      });
    });
    assert.match(northAmerica.textContent, /balance 8.*6 hr/);
    assert.match(northAmerica.textContent, /60%\/24.5%\/11%\/4.5%/);
    assert.equal(button("confirm").disabled, false);
    await click("confirm");
    assert.match(details().textContent, /away northAmerica/);
    assert.equal(local.read().balance, 8);
    assert.equal(local.read().animals[1].studyTrip.returnAt, now + 6 * hour);
    await act(() => {
      development = false;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    const coatReturnFocus = button("close");
    coatReturnFocus.focus();
    const previousRandom = Math.random;
    Math.random = () => 0;
    try {
      await waitForStudyReturn();
    } finally {
      Math.random = previousRandom;
    }
    const coatNotice = mini.querySelector(
      "dialog.zoo-ranch-study-return-dialog",
    );
    assert.equal(coatNotice.open, true);
    assert.equal(
      document.getElementById(coatNotice.getAttribute("aria-labelledby"))
        .textContent,
      "coatReturned",
    );
    const coatCard = document.getElementById(
      coatNotice.getAttribute("aria-describedby"),
    );
    const result = local.read().studyReturns[0];
    assert.equal(
      coatCard.querySelector(".zoo-ranch-study-return-profile strong")
        .textContent,
      colorLabel(result.color, "en"),
    );
    assert(
      coatCard.querySelector(".zoo-ranch-catalog-cover").style
        .backgroundPosition,
    );
    assert.equal(
      coatCard.querySelector(".zoo-ranch-study-return-coat-note").textContent,
      "coatUnchanged",
    );
    assert.match(
      coatCard.textContent,
      /returnGradestandardcoatGeneBankcoatContribution 1/,
    );
    assert.equal(
      coatCard.querySelector(".zoo-ranch-study-return-catalog"),
      null,
    );
    assert.equal(document.activeElement, button("dismissReturn"));
    assert(mini.querySelector(".zoo-ranch-screen").hasAttribute("inert"));
    assert.equal(document.getElementById("work-area").closest("[inert]"), null);
    assert.equal(local.read().coatSamples.fox, 5);
    const goldCoat = catalog.fox.colors.find(
      (color) => appearanceGrade("fox", color) === "gold",
    );
    await seed((save) => {
      save.studyReturns.push({
        ...result,
        id: "second-coat-return",
        color: goldCoat,
        contribution: 1.5,
        newCoat: true,
      });
    });
    await click("dismissReturn");
    assert.equal(coatNotice.open, true);
    assert.equal(document.activeElement, button("dismissReturn"));
    assert.equal(coatCard.dataset.appearanceGrade, "gold");
    assert.equal(
      coatCard.querySelector(".zoo-ranch-study-return-profile strong")
        .textContent,
      colorLabel(goldCoat, "en"),
    );
    assert.equal(
      coatCard.querySelector(".zoo-ranch-study-return-coat-note").textContent,
      `coatPrevious ${colorLabel(result.color, "en")}`,
    );
    assert.match(
      coatCard.textContent,
      /coatContribution 1\.5.*coatCatalogAdded/,
    );
    await click("dismissReturn");
    assert.equal(mini.querySelector(".zoo-ranch-study-return-dialog"), null);
    assert.equal(document.activeElement, coatReturnFocus);
    await act(() => {
      development = true;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    await click("open");
    await click("northAmerica");
    assert.match(
      details().querySelector("dialog").textContent,
      /term 2.*balance 8.*6 hr/,
    );
    assert.match(
      details().querySelector("dialog").textContent,
      /coatGuarantee/,
    );
    assert.match(
      details().querySelector("dialog").textContent,
      /coatEditOdds 0%\/85\.89%\/11\.67%\/2\.44%/,
    );
    await click("confirm");
    Math.random = () => 0;
    try {
      await waitForStudyReturn();
    } finally {
      Math.random = previousRandom;
    }
    assert.equal(local.read().animals[1].studyCompleted.northAmerica, 2);
    assert.equal(local.read().coatSamples.fox, 6);
    assert.match(
      mini.querySelector(".zoo-ranch-study-return-dialog").textContent,
      /coatPrevious/,
    );
    await click("dismissReturn");
    await act(() => {
      development = false;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    await click("open");
    await click("northAmerica");
    assert.match(
      details().querySelector("dialog").textContent,
      /northAmericaComplete/,
    );
    assert.equal(button("confirm"), undefined);
    await click("close");
    await seed((save) => {
      save.balance = 10;
      Object.assign(save.animals[1], {
        size: "medium",
        growthMs: 3 * hour,
        traits: ["fortunate"],
      });
    });
    await click("asia");
    const asia = details().querySelector("dialog");
    assert.match(asia.textContent, /term 1.*balance 10.*3 hr/);
    assert.match(asia.textContent, /noTrainableTraits/);
    assert.doesNotMatch(asia.textContent, /%/);
    assert.equal(button("confirm").disabled, true);
    await seed((save) => {
      save.animals[1].traits = ["hardy", "scholar", "fortunate"];
    });
    assert.match(asia.textContent, /rare 15%.*prized 7\.5%.*unchanged 77\.5%/);
    assert.doesNotMatch(asia.textContent, /hardy|scholar|fortunate/);
    await seed((save) => {
      save.animals[1].traits = ["frail", "fortunate"];
    });
    assert.match(asia.textContent, /common 100%/);
    assert.doesNotMatch(asia.textContent, /rare|prized|unchanged/);
    assert.equal(button("confirm").disabled, false);
    assert.equal(asia.querySelector("input, select"), null);
    assert.doesNotMatch(
      asia.textContent,
      /frail|hardy|fortunate|traitOdds|noTrainableTraits/,
    );
    await click("confirm");
    assert.match(details().textContent, /away asia/);
    assert.equal(local.read().balance, 0);
    assert.deepEqual(local.read().animals[1].traits, ["frail", "fortunate"]);
    const asiaReward = local.read().animals[1].studyTrip.traitEdit.to;
    assert.equal(traitRarity(asiaReward), "common");
    assert.equal(mini.querySelector(".zoo-ranch-study-return-dialog"), null);
    await waitForStudyReturn();
    assert.deepEqual(local.read().animals[1].traits, [asiaReward, "fortunate"]);
    assert.equal(local.read().animals[1].studyCompleted.asia, 1);
    const asiaReturn = mini.querySelector(".zoo-ranch-study-return-dialog");
    const returnTraitButtons = () => [
      ...asiaReturn.querySelectorAll(
        ".zoo-ranch-study-return-trait > button.zoo-ranch-button",
      ),
    ];
    const tooltipFor = (button) =>
      document.getElementById(button.getAttribute("aria-describedby"));
    assert.match(asiaReturn.textContent, /traitReturned.*traitChanged/);
    const changedTraits = returnTraitButtons();
    assert.deepEqual(
      changedTraits.map(({ textContent }) => textContent),
      ["frail", asiaReward],
    );
    assert.deepEqual(
      changedTraits.map((button) => tooltipFor(button).textContent),
      ["effect frail", `common · effect ${asiaReward}`],
    );
    assert(
      changedTraits.every(
        (button) => tooltipFor(button).getAttribute("role") === "tooltip",
      ),
    );
    assert.equal(document.activeElement, button("dismissReturn"));
    await click(changedTraits[0]);
    assert.equal(document.activeElement, changedTraits[0]);
    await seed((save) => {
      save.studyReturns.push({
        ...save.studyReturns[0],
        id: "unchanged-asia-fixture",
        previousTrait: asiaReward,
      });
    });
    await click("dismissReturn");
    assert.match(asiaReturn.textContent, /traitUnchanged/);
    const unchangedTraits = returnTraitButtons();
    assert.deepEqual(
      unchangedTraits.map(({ textContent }) => textContent),
      [asiaReward],
    );
    assert.equal(
      tooltipFor(unchangedTraits[0]).textContent,
      `common · effect ${asiaReward}`,
    );
    await click("dismissReturn");
    await click("open");
    await click("asia");
    assert(details().querySelector("dialog"));
    await seed((save) => {
      Object.assign(save.animals[1], {
        size: "small",
        growthMs: 0,
        traits: ["frail"],
      });
    });
    assert.equal(details().querySelector(".zoo-ranch-study-map"), null);
    assert.equal(details().querySelector("dialog"), null);
    assert.equal(button("open"), undefined);
    assert.equal(document.activeElement, button("close"));
    await act(() => {
      development = true;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    assert.equal(button("open"), undefined);
    await act(() => {
      development = false;
      window.dispatchEvent(new window.Event("hashchange"));
    });
    await click("shop");
    await click("shopRules");
    assert.equal(
      mini.querySelector(".zoo-ranch-shop-amethyst dd").textContent,
      "(100)",
    );
    assert.deepEqual(
      [
        ...mini.querySelectorAll(
          ".zoo-ranch-shop-odds [data-appearance-grade] dd",
        ),
      ].map(({ textContent }) => textContent),
      ["74.5%", "22%", "3.5%"],
    );
    const { initialRanch, ranchSalePrice } = load("ranch-rules");
    const fixture = breedingFixture(initialRanch, now);
    await seed((save) => {
      save.animals = fixture.save.animals;
      save.collectedCoats = fixture.save.collectedCoats;
      save.balance = fixture.save.balance;
    });
    await click("breeding");
    assert.equal(balance(), undefined);
    const [firstParent, secondParent] = mini.querySelectorAll(
      ".zoo-ranch-parent-select select",
    );
    assert.equal(secondParent.disabled, true);
    const selectParent = (select, id) =>
      act(() => {
        select.value = id;
        select.dispatchEvent(new window.Event("change", { bubbles: true }));
      });
    await selectParent(firstParent, fixture.cat.id);
    assert.equal(secondParent.disabled, false);
    await selectParent(secondParent, fixture.mate.id);
    assert.match(
      mini.querySelector(".zoo-ranch-breeding-terms").textContent,
      /1\/05:06:00/,
    );
    assert.match(mini.querySelector(".zoo-ranch-coat-odds").textContent, /35%/);
    const breedingRandom = Math.random;
    Math.random = () => 0;
    try {
      await click("startBreeding");
    } finally {
      Math.random = breedingRandom;
    }
    assert.match(
      mini.querySelector(".zoo-ranch-breeding").textContent,
      /breedingQuota 1\/2/,
    );
    assert.match(
      mini.querySelector(".zoo-ranch-breeding").textContent,
      /breedingPaid 1/,
    );
    const job = local.read().breeding[0];
    assert.equal(document.activeElement.textContent, "breedingJobs");
    assert.equal(mini.querySelector('[role="timer"]').textContent, "05:06:00");
    assert.equal(button("claimBirth"), undefined);
    now = job.readyAt;
    await act(() => updateCountdown());
    await click("claimBirth");
    assert.equal(
      document.activeElement,
      mini.querySelector(".zoo-ranch-birth-result"),
    );
    const child = local.read().animals.at(-1);
    assert.equal(child.id, job.child.id);
    assert.deepEqual(child.traits, []);
    assert(mini.querySelector(".zoo-ranch-birth-result > .zoo-ranch-sex"));
    assert.equal(
      mini.querySelector(".zoo-ranch-birth-result .zoo-ranch-traits"),
      null,
    );
    await click("shop");
    assert.equal(balance(), "29");
    assert.equal(button("buy"), undefined);
    assert.equal(button("sell"), undefined);
    assert.equal(
      mini.querySelector(".zoo-ranch-shop-offer .zoo-ranch-traits"),
      null,
    );
    assert.equal(
      mini.querySelectorAll(".zoo-ranch-shop-offer > .zoo-ranch-sex").length,
      3,
    );
    await click("pasture");
    assert(mini.querySelector(".zoo-ranch-roster-animal > .zoo-ranch-sex"));
    await click(roster()[0].parentElement.querySelector(".zoo-ranch-icon"));
    const traits = details().querySelectorAll(".zoo-ranch-traits > li");
    assert.equal(traits.length, fixture.cat.traits.length);
    for (const [index, trait] of [...traits].entries()) {
      const badge = trait.firstElementChild;
      const name = fixture.cat.traits[index];
      const rarity = traitRarity(name);
      assert.equal(trait.children.length, 1);
      assert.equal(badge.tagName, "STRONG");
      assert.equal(badge.textContent, name);
      assert.equal(trait.dataset.benefitRarity, rarity);
      assert.equal(
        badge.title,
        rarity ? `${rarity} · effect ${name}` : `effect ${name}`,
      );
    }
    await click("close");
    await click(roster().at(-1).parentElement.querySelector(".zoo-ranch-icon"));
    assert(
      details().querySelector(".zoo-ranch-roster-profile > .zoo-ranch-sex"),
    );
    assert.equal(details().querySelector(".zoo-ranch-traits"), null);
    assert.deepEqual(history(), ["bred"]);
    const offerSale = details().querySelector("button.zoo-ranch-roster-sale");
    await click(offerSale);
    assert.equal(document.activeElement, button("confirmSale"));
    await act(() =>
      button("confirmSale").dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      ),
    );
    assert.equal(document.activeElement, offerSale);
    assert.equal(local.read().animals.at(-1).id, child.id);
    await click(offerSale);
    await click("confirmSale");
    assert.equal(details(), null);
    assert.equal(local.read().balance, 29 + ranchSalePrice(child));
    assert(!local.read().animals.some(({ id }) => id === child.id));
    assert(local.read().collectedCoats[child.type].includes(child.color));
    await click(roster()[1].parentElement.querySelector(".zoo-ranch-icon"));
    await click(details().querySelector("button.zoo-ranch-roster-sale"));
    await click("confirmSale");
    assert(!local.read().animals.some(({ type }) => type === "fox"));
    await click("catalog");
    assert(button("Fox · viewAppearances"));
    await seed((save) => {
      save.collectedCoats.fox.push(goldFox, alternate);
    });
    assert(button("Fox · goldAppearance · viewAppearances"));
    const [speciesBeforePurchase, goldBeforePurchase] = progressValues();
    assert.deepEqual(goldBeforePurchase, [
      "catalogGoldProgress",
      1,
      catalogSize,
    ]);
    await seed((save) => {
      save.starterOffer = { ...bunnyOffer, sex: "female" };
      save.balance = 6;
    });
    await click("shop");
    const starterButton = starter().querySelector("button");
    starterButton.focus();
    await click(starterButton);
    assert.equal(starter(), null);
    assert.equal(balance(), "0");
    assert.equal(document.activeElement, button("shopRules"));
    await click("catalog");
    assert.equal(catalogCaption(button("Bunny · viewAppearances")), "Bunny");
    assert.deepEqual(progressValues(), [
      ["catalogSpeciesProgress", speciesBeforePurchase[1] + 1, catalogSize],
      goldBeforePurchase,
    ]);
    assert.equal(mini.querySelector(".zoo-ranch-catalog-reservation"), null);
    assert(
      mini.querySelector(".zoo-ranch-catalog-index > .zoo-ranch-catalog-grid"),
    );
    const { cat, mate } = breedingFixture(initialRanch, now);
    await seed((save) => {
      save.animals = [
        cat,
        { ...mate, studyCompleted: { europe: 1 } },
        { ...cat, id: "juvenile", size: "small", growthMs: 0 },
        { ...cat, id: "graduated", studyCompleted: { europe: 2 } },
        {
          ...cat,
          id: "already-abroad",
          studyTrip: { destination: "africa", returnAt: now + hour },
        },
      ];
      withoutTraits(save);
      save.balance = 0;
    });
    await click("study");
    const studyPage = mini.querySelector("#zoo-ranch-page-study");
    assert.equal(button("study").getAttribute("aria-current"), "page");
    assert.equal(studyPage.hidden, false);
    assert.match(studyPage.textContent, /selectRegion/);
    assert.equal(button("open").disabled, true);
    await click("southAmerica");
    assert.match(studyPage.textContent, /southAmericaclosed/);
    assert.equal(button("open").disabled, true);
    const travelers = () =>
      studyPage.querySelector(".zoo-ranch-study-travelers");
    await click("africa");
    assert.equal(travelers().querySelector("time").textContent, "01:00:00");
    await click("asia");
    assert.match(studyPage.textContent, /noEligibleAnimals/);
    await click("europe");
    const studyContent = studyPage.querySelector(".zoo-ranch-study-page");
    assert.deepEqual(
      [...studyContent.children].map((element) => element.className),
      [
        "zoo-ranch-study-map",
        "zoo-ranch-study-overview",
        "zoo-ranch-study-travelers",
        "zoo-ranch-study-booking",
      ],
    );
    assert.equal(button("europe").getAttribute("aria-pressed"), "true");
    assert.match(
      studyPage.querySelector(".zoo-ranch-study-overview p").textContent,
      /europe/,
    );
    assert.match(travelers().textContent, /noTravelers/);
    assert.match(studyPage.textContent, /insufficient/);
    assert.equal(button("open").disabled, true);
    await seed((save) => {
      save.balance = 35;
    });
    await click("open");
    assert.equal(document.activeElement, button("cancel"));
    assert.equal(studyContent.hasAttribute("inert"), true);
    await click("cancel");
    assert.equal(document.activeElement, button("open"));
    await click("open");
    assert.equal(studyPage.querySelector("dialog select"), null);
    const choices = [
      ...studyPage.querySelectorAll("dialog input[type=checkbox]"),
    ];
    assert.equal(choices.length, 2);
    assert(choices.every(({ checked }) => !checked));
    assert.equal(button("confirm").disabled, true);
    const firstChoice = choices[0].closest("label");
    assert.equal(
      choices[0].nextElementSibling.className,
      "zoo-ranch-study-check",
    );
    assert(
      firstChoice.querySelector(
        ".zoo-ranch-roster-avatar .zoo-ranch-catalog-cover",
      ),
    );
    assert.equal(
      firstChoice.querySelector(".zoo-ranch-study-option-name strong")
        .textContent,
      "Cat",
    );
    assert.match(
      firstChoice.querySelector(".zoo-ranch-study-option-meta").textContent,
      /female adult/,
    );
    assert(
      firstChoice.querySelector(
        ".zoo-ranch-study-option-price .zoo-ranch-coin-icon",
      ),
    );
    await click(firstChoice);
    assert.equal(choices[0].checked, true);
    assert.equal(button("confirm").disabled, false);
    await click(choices[1]);
    assert(choices.every(({ checked }) => checked));
    assert.equal(
      studyPage.querySelector(".zoo-ranch-study-total").textContent,
      "bookingTotal 2/55",
    );
    assert.equal(button("confirm").disabled, true);
    assert.match(studyPage.querySelector("dialog").textContent, /insufficient/);
    await click(choices[0]);
    assert.equal(button("confirm").disabled, false);
    await click(choices[0]);
    await seed((save) => {
      save.balance = 55;
    });
    assert.equal(button("confirm").disabled, false);
    await click("confirm");
    assert.equal(studyPage.querySelector("dialog"), null);
    assert.equal(local.read().balance, 0);
    assert.deepEqual(local.read().animals[0].studyTrip, {
      destination: "europe",
      returnAt: now + 6 * hour,
    });
    assert.deepEqual(local.read().animals[1].studyTrip, {
      destination: "europe",
      returnAt: now + 12 * hour,
    });
    assert.match(
      travelers().textContent,
      new RegExp(colorLabel(mate.color, "en")),
    );
    assert.deepEqual(
      [...travelers().querySelectorAll("time")].map(
        ({ textContent }) => textContent,
      ),
      ["06:00:00", "12:00:00"],
    );
    assert.equal(document.activeElement, button("europe"));
    await click("back");
    assert.equal(returned, true);
  } finally {
    await act(() => mounted?.dispose());
    dom.window.close();
    Date.now = realNow;
  }
}

verifyRules();
verifyStudyBatch();
verifyStarterOffer();
verifyKittenMigration();
verifyBreedingRules();
verifyBreedingEconomy();
verifyRanchHistory();
verifyStudyRules();
verifyAfricaStudy();
verifyAsiaStudy();
verifyNorthAmericaStudy();
verifyNorthAmericaCoatGuarantee();
verifyCrownDrops();
verifyStageCoinChances();
verifyDiamondDrops();
verifyOfflineCoinStageTransitions();
verifyOfflineCoinRules();
verifyAppearanceGrades();
verifySquirrelPricing();
verifyShopRotation();
verifyGrowthRules();
verifyGrowthMigration()
  .then(verifyFullBackup)
  .then(verifyOfflineCoinLifecycle)
  .then(verifyTransactions)
  .then(verifyCapacityMigration)
  .then(verifyStudyMigration)
  .then(() => verifyStudyMigration(12))
  .then(() => verifyStudyMigration(17))
  .then(verifyAfricaStudyTransactions)
  .then(verifyNorthAmericaStudyTransactions)
  .then(verifyNorthAmericaLegacyCoatResults)
  .then(verifyOfflineCrownLifecycle)
  .then(verifyStarterTransactions)
  .then(verifyBreedingTransactions)
  .then(verifyBreedingLimitTransactions)
  .then(verifyReservationMigration)
  .then(verifyViews)
  .then(async () => {
    if (process.argv.includes("--published")) await verifyPublished();
    console.log(
      "Zoo Ranch growth, study trips, breeding, traits, shop sales and concurrent saves verified.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
