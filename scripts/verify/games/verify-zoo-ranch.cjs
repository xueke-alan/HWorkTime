"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { runInNewContext, runInThisContext } = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "../../..");
const directory = path.join(root, "src/workspace/top-pets");
const storage = new Map();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const bunnyOffer = { type: "bunny", color: "snow-white" };

function loader(overrides = {}) {
  const modules = new Map();
  return function load(id) {
    id = path.normalize(id);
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
  assert.equal(state.coins.length, 1);
  assert.equal(state.balance, 0);
  assert.equal(attempt({ kind: "recall", id }), "ok");
  assert.equal(play(91000, 121000), "unchanged");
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
  assert.equal(attempt(buyBunny), "unchanged");
  const bunny = state.animals.at(-1);
  assert.equal(bunny.outside, false);
  assert.equal(attempt({ kind: "send", id: bunny.id }), "slots");
  for (let slots = 2; slots < 7; slots++) {
    assert.equal(attempt({ kind: "buySlot", slots }), "ok");
    assert.equal(attempt({ kind: "buySlot", slots }), "unchanged");
  }
  assert.equal(attempt({ kind: "buySlot", slots: 7 }), "unchanged");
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
  assert.equal(busy.coins.length, 5);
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
}

const hour = 3_600_000;

function verifyAppearanceGrades() {
  const load = loader();
  const { catalog } = load("pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  for (const [type, { colors }] of Object.entries(catalog)) {
    const specials = colors.filter((color) => color.startsWith("creative-"));
    assert.deepEqual(
      specials.map((color) => appearanceGrade(type, color)).sort(),
      ["creative", "creative", "gold"],
      type,
    );
    for (const color of colors.filter((color) => !specials.includes(color)))
      assert.equal(
        appearanceGrade(type, color),
        "standard",
        `${type}/${color}`,
      );
  }
}

function verifyShopRotation() {
  const load = loader();
  const { catalog } = load("pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  const {
    initialRanch,
    migrateRanch,
    applyRanchAction,
    ranchShopOdds,
    ranchShopTiers,
    shopOfferCount,
    settleRanchShop,
    shopRound,
    shopRefreshPrice,
  } = load("ranch-rules");
  const fresh = (random = () => 0) =>
    initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0, random);
  const key = ({ type, color }) => `${type}/${color}`;
  assert.deepEqual(
    ranchShopTiers.map(({ minCapacity }) => minCapacity),
    [7, 9, 12, 15],
  );
  assert.deepEqual(
    ranchShopTiers.flatMap(({ species }) => species).sort(),
    Object.keys(catalog).sort(),
  );
  const capacities = [
    [7, 1],
    [8, 1],
    [9, 2],
    [11, 2],
    [12, 3],
    [14, 3],
    [15, 4],
    [16, 4],
  ];
  const grades = [
    ["standard", 0.1],
    ["creative", 0.95],
    ["gold", 0.9975],
  ];
  for (const [capacity, tierCount] of capacities) {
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
        eligible.length >= 2 * shopOfferCount,
        `enough ${grade} appearances to replace a round`,
      );
      for (let index = 0; index < eligible.length; index++) {
        const ranch = fresh();
        ranch.capacity = capacity;
        ranch.shop.offers = [];
        let calls = 0;
        settleRanchShop(ranch, hour, () =>
          calls++ % 2 === 0 ? roll : (index + 0.5) / eligible.length,
        );
        const { offers } = ranch.shop;
        const keys = new Set(eligible.map(key));
        assert.equal(new Set(offers.map(key)).size, shopOfferCount);
        assert(offers.every((offer) => keys.has(key(offer))));
        drawn.add(key(offers[0]));
      }
      assert.deepEqual(drawn, new Set(eligible.map(key)));
    }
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
  assert.equal(goldOnly.shop.offers.length, shopOfferCount);
  assert(goldOnly.shop.offers.every((offer) => !previous.has(key(offer))));

  const state = fresh();
  const apply = (action) => applyRanchAction(state, action, () => 0);
  const paid = { kind: "refreshShop", round: shopRound(state.shop) };
  const oldPurchase = {
    kind: "buyAnimal",
    ...state.shop.offers[0],
    round: paid.round,
  };
  assert.equal(apply(paid), "balance");
  state.balance = 500;
  assert.equal(apply(paid), "ok");
  assert.equal(state.balance, 500 - shopRefreshPrice);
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
  const buy = {
    kind: "buyAnimal",
    ...state.shop.offers[0],
    round: shopRound(state.shop),
  };
  assert.equal(apply({ ...buy, color: "invalid" }), "unchanged");
  while (state.animals.length < state.capacity)
    state.animals.push({ ...state.animals[0] });
  assert.equal(apply(buy), "capacity");
  const beforeExpansion = state.shop.offers.map(key);
  for (let capacity = 7; capacity < 12; capacity++) {
    assert.equal(apply({ kind: "expandRanch", capacity }), "ok");
    assert.equal(apply({ kind: "expandRanch", capacity }), "unchanged");
  }
  assert.equal(state.capacity, 12);
  assert.equal(state.slots, 2);
  assert.deepEqual(state.shop.offers.map(key), beforeExpansion);
  assert.equal(apply(buy), "ok");
  assert.equal(apply(buy), "unchanged");
  assert.equal(
    applyRanchAction(
      state,
      { ...paid, round: shopRound(state.shop) },
      () => 0.9975,
    ),
    "ok",
  );
  assert.equal(state.shop.offers[0].type, "mouse");

  const { capacity: _capacity, shop: _shop, ...data } = state;
  const legacy = { ...data, version: 2, balance: 42 };
  const migrated = migrateRanch(legacy, hour, () => 0);
  assert.equal(migrated.capacity, legacy.animals.length);
  assert.deepEqual(migrated.animals, legacy.animals);
  assert.deepEqual(migrated.growthClock, legacy.growthClock);
  assert.equal(migrated.balance, 42);
}

function verifyGrowthRules() {
  const load = loader();
  const { initialRanch, applyRanchAction } = load("ranch-rules");
  const { growthHeartbeat, nextGrowthStage, settleGrowth } =
    load("ranch-growth");
  const profiles = load("ranch-growth-profiles.json");
  assert.equal(Object.keys(profiles).length, 31);
  assert.equal(
    Object.values(profiles).filter((value) => value === 3).length,
    14,
  );
  assert.equal(
    Object.values(profiles).filter((value) => value === 2).length,
    17,
  );
  assert.equal(profiles.deer, 3);
  assert.equal(profiles.cat, 2);
  const fresh = () =>
    initialRanch({ enabled: true, pointerThrow: false, pets: [] }, 0);
  const visible = (id, visibleSince) => ({ id, visible: true, visibleSince });
  const online = fresh();
  const [cat, fox] = online.animals;
  assert.deepEqual(nextGrowthStage(cat), {
    size: "large",
    remainingMs: 6 * hour,
  });
  assert.deepEqual(nextGrowthStage(fox), {
    size: "medium",
    remainingMs: 3 * hour,
  });
  applyRanchAction(online, { kind: "send", id: fox.id });
  assert.deepEqual(nextGrowthStage(fox), {
    size: "medium",
    remainingMs: 2 * hour,
  });
  for (let now = 0; now <= 10 * hour; now += growthHeartbeat) {
    settleGrowth(online, now, visible("a", 0));
    settleGrowth(online, now, visible("b", 0));
    if (now === 2 * hour - growthHeartbeat)
      assert.deepEqual([cat.size, fox.size], ["small", "small"]);
    if (now === 2 * hour)
      assert.deepEqual([cat.size, fox.size], ["small", "medium"]);
    if (now === 6 * hour - growthHeartbeat)
      assert.deepEqual([cat.size, fox.size], ["small", "medium"]);
    if (now === 6 * hour)
      assert.deepEqual([cat.size, fox.size], ["large", "large"]);
  }
  assert.deepEqual([cat.growthMs, fox.growthMs], [6 * hour, 9 * hour]);
  assert.equal(nextGrowthStage(cat), undefined);
  assert.equal(nextGrowthStage(fox), undefined);
  assert.equal(online.coins.length, 0);

  const offline = fresh();
  const sleepingFox = offline.animals[1];
  settleGrowth(offline, 6 * hour);
  assert.equal(sleepingFox.growthMs, 3 * hour);
  settleGrowth(offline, 30 * hour);
  settleGrowth(offline, 31 * hour);
  settleGrowth(offline, 29 * hour, visible("back-in-time", 29 * hour));
  assert.equal(offline.growthClock.at, 31 * hour);
  assert.equal(sleepingFox.growthMs, 6 * hour);
  assert.equal(sleepingFox.size, "medium");
  settleGrowth(offline, 31 * hour, visible("a", 31 * hour));
  settleGrowth(offline, 31 * hour, {
    id: "a",
    visible: false,
    visibleSince: 31 * hour,
  });
  settleGrowth(offline, 37 * hour);
  assert.equal(sleepingFox.growthMs, 9 * hour);
  assert.equal(sleepingFox.size, "large");

  const roamingOffline = fresh();
  const [offlineCat, offlineFox] = roamingOffline.animals;
  applyRanchAction(roamingOffline, { kind: "send", id: offlineFox.id });
  settleGrowth(roamingOffline, 6 * hour);
  assert.equal(offlineCat.growthMs, 3 * hour);
  assert.equal(offlineFox.growthMs, 4.5 * hour);
  settleGrowth(roamingOffline, 30 * hour);
  assert.equal(roamingOffline.growthClock.offlineUsed, 12 * hour);
  assert.equal(offlineCat.growthMs, 6 * hour);
  assert.equal(offlineFox.growthMs, 9 * hour);

  const crashed = fresh();
  settleGrowth(crashed, 0, visible("a", 0));
  settleGrowth(crashed, hour, visible("new-page", hour));
  assert.equal(crashed.animals[0].growthMs, (hour + growthHeartbeat) / 2);
}

function indexedFixture(initialSave) {
  let saved = initialSave;
  let failWrite = false;
  let tail = Promise.resolve();
  const db = {
    transaction() {
      const entry = {};
      let rejected = false;
      let ready;
      let write;
      const request = {};
      entry.objectStore = () => ({
        get: () => request,
        put: (value) => {
          write = structuredClone(value);
        },
      });
      entry.abort = () => {
        rejected = true;
      };
      tail = tail.then(
        () =>
          new Promise((resolve) => {
            ready = resolve;
            setImmediate(run);
          }),
      );
      function run() {
        request.result = structuredClone(saved);
        request.onsuccess();
        if (rejected || (write && failWrite)) {
          failWrite = false;
          entry.onabort();
        } else {
          if (write) saved = write;
          entry.oncomplete();
        }
        ready();
      }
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

async function verifyGrowthMigration() {
  const { initialRanch } = loader()("ranch-rules");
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
    assert.equal(local.read().version, 3);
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
    now += 30_000;
    intervals.forEach((tick) => tick());
    await flush();
    assert.equal(local.read().animals[1].growthMs, 45_000);
    document.visibilityState = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    assert.deepEqual(local.read().growthClock.visibleUntil, {});
    now += 6 * hour;
    document.visibilityState = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    const foxGrowth = 4.5 * hour + 45_000;
    assert.equal(local.read().animals[1].growthMs, foxGrowth);
    assert.equal(a.getRanch().outside[0].size, "medium");
    assert.equal(b.getRanch().outside[0].size, "medium");
    assert.equal(local.read().animals[1].color, legacy.animals[1].color);
    assert.deepEqual(
      local.read().animals[1].collectedColors,
      legacy.animals[1].collectedColors,
    );
    assert.equal(local.read().coins.length, 1);

    const id = local.read().animals[1].id;
    now += 10_000;
    assert.equal(await a.runRanch({ kind: "recall", id }), "ok");
    assert.equal(local.read().animals[1].growthMs, foxGrowth + 15_000);
    now += 10_000;
    assert.equal(await b.runRanch({ kind: "send", id }), "ok");
    assert.equal(local.read().animals[1].growthMs, foxGrowth + 25_000);
    now += 10_000;
    assert.equal(await a.runRanch({ kind: "recall", id }), "ok");
    assert.equal(local.read().animals[1].growthMs, foxGrowth + 40_000);
    await flush();
  } finally {
    Date.now = realNow;
  }
}

async function verifyTransactions() {
  const local = indexedFixture();
  const { shopRound } = loader()("ranch-rules");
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
  assert.equal(local.read().balance, 20);
  assert.deepEqual((await race({ kind: "expandRanch", capacity: 7 })).sort(), [
    "ok",
    "unchanged",
  ]);
  assert.equal(local.read().balance, 10);
  const reloaded = loader()("ranch-store");
  await reloaded.startRanch();
  assert.equal(reloaded.getRanch().save.capacity, 8);
  assert.equal(reloaded.getRanch().save.shop.paid, true);
  assert.deepEqual(
    reloaded.getRanch().save.shop.offers,
    local.read().shop.offers,
  );
}

async function verifyPublished() {
  const base = "_site/";
  const scope = { self: {} };
  runInNewContext(read(base + "offline-shell.js"), scope);
  const { assets, apps } = scope.self.WORKTIME_SHELL;
  const ranchAssets = apps.find(({ id }) => id === "game-zoo-ranch").files;
  assert.equal(
    apps.find(({ id }) => id === "game-zoo-ranch").development,
    true,
  );
  const manifest = JSON.parse(read(base + "workspace/.vite/manifest.json"));
  const ranch = manifest["src/games/zoo-ranch/entry.tsx"];
  const ranchBundle = read(base + "workspace/" + ranch.file);
  assert.match(ranchBundle, /data-ranch-back/);
  assert.match(ranchBundle, /zoo-ranch-roster-list/);
  assert.match(ranchBundle, /sendWithGrowth/);
  assert.match(ranchBundle, /zoo-ranch-shop-refresh/);
  assert.match(ranchBundle, /zoo-ranch-shop-help/);
  assert.match(ranchBundle, /zoo-ranch-shop-rules zoo-ranch-scroll/);
  assert.match(ranchBundle, /zoo-ranch-capacity-purchase/);
  assert.match(ranchBundle, /data-appearance-grade/);
  assert.match(ranchBundle, /refreshShop/);
  assert.doesNotMatch(ranchBundle, /data-sidebar-app-expand|zooRanchPanel/);
  assert.match(
    read(base + "assets/js/games/catalog.js"),
    /"id":"game-zoo-ranch"[^}]+"presentation":"mini"[^}]+"feature":"zoo-ranch"/,
  );
  assert.match(read(base + "assets/js/locales/runtime/zh-CN.js"), /动物园牧场/);
  const shopCopy = read(base + "assets/js/locales/zoo-ranch.js");
  assert.match(shopCopy, /购买放养资质/);
  assert.match(shopCopy, /放养 · 成长 \+\{bonus\}/);
  assert.match(shopCopy, /扩建牧场规模/);
  assert.match(shopCopy, /提前刷新/);
  assert.match(shopCopy, /金色品级/);
  assert.match(shopCopy, /距离自然刷新还有/);
  assert.match(shopCopy, /商店刷新规则/);
  const styles = read(base + "assets/css/zoo-ranch.css");
  assert.match(styles, /\.zoo-ranch-shop-help\[aria-expanded="true"\]/);
  assert.match(
    styles,
    /\.is-shop:has\(\.zoo-ranch-shop-rules:not\(\[hidden\]\)\)\s+\.zoo-ranch-content\s*\{[^}]+grid-template-rows:\s*auto minmax\(0, 1fr\)/,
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
  assert.match(
    styles,
    /\.zoo-ranch-roster-animal\[data-placement="roaming"\]\s*\{[^}]+button-roaming\.png/,
  );
  assert.match(
    styles,
    /:hover\s*\{[^}]+--ranch-button-art:\s*var\(--ranch-button-focus-art,/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-roster-animal\[data-placement="roaming"\]\s*\{[^}]+--ranch-button-focus-art:\s*url\([^)]*button-roaming-focus\.png/,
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
    /\.zoo-ranch-mini-screen\.is-pasture,\s*\.zoo-ranch-mini-screen\.is-shop:has\(\.zoo-ranch-shop-rules:not\(\[hidden\]\)\)\s*\{[^}]+overflow:\s*hidden/,
  );
  assert.match(styles, /\.zoo-ranch-scroll\s*\{[^}]+overflow:\s*auto/);
  assert.match(
    styles,
    /\.zoo-ranch-pixel[^}]+pasture\.png[^}]+image-rendering:\s*pixelated/,
  );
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
  assert.match(
    styles,
    /\.zoo-ranch-shop-offer\[data-appearance-grade="gold"\]\s*\{[^}]+card-gold\.png/,
  );
  assert.match(
    styles,
    /\.zoo-ranch-catalog-index\s*\{[^}]+transition:\s*opacity/,
  );
  assert.doesNotMatch(styles, /catalog-progress|data-ranch-tip/);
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
    "button-roaming",
    "button-roaming-focus",
    "button-roaming-selected",
    "card",
    "card-creative",
    "card-gold",
    "frame",
  ];
  const covers = require("../../../src/games/zoo-ranch/catalog-covers.json");
  for (const [id, width, height] of [
    ["icon", 32, 32],
    ["coin", 64, 16],
    ["spark", 64, 16],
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
    if (id !== "icon" && id !== "spark") assert(styles.includes(`/${id}.png`));
    const cache = id === "coin" || id === "spark" ? assets : ranchAssets;
    assert(cache.includes(file), `${file} is available offline`);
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
  const variants = Object.keys(pets)
    .filter((type) => type !== "cat-extra")
    .flatMap((type) =>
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
  const dom = new JSDOM('<main id="mini"></main>');
  const { window } = dom;
  const { document } = window;
  Object.assign(window, global.window);
  const realNow = Date.now;
  let now = realNow();
  const setInterval = window.setInterval.bind(window);
  let updateCountdown;
  window.setInterval = (tick, delay) => {
    if (delay === 1000) updateCountdown = tick;
    return setInterval(tick, delay);
  };
  const mini = document.querySelector("#mini");
  let returned = false;
  let mounted;
  Object.assign(globalThis, {
    window,
    document,
    IS_REACT_ACT_ENVIRONMENT: true,
    WorkTimeApp: {
      ui: {},
      services: { assets: { url: (file) => file } },
      i18n: {
        number: String,
        t: (key, params) =>
          `${key.split(".").at(-1)}${params ? " " + Object.values(params).join("/") : ""}`,
      },
    },
  });
  const { createRoot } = require("react-dom/client");
  const load = loader({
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
  });
  const { registerZooRanchViews } = load("../../games/zoo-ranch/entry");
  const { startRanch } = load("../../workspace/top-pets/ranch-store");
  const { catalog } = load("../../workspace/top-pets/pet-catalog");
  const { appearanceGrade } = load("ranch-appearance");
  const catalogNames = Object.values(catalog)
    .map(({ labels }) => labels.en)
    .sort();
  const { ui } = globalThis.WorkTimeApp;
  const button = (name) =>
    [...mini.querySelectorAll("button")].find(
      (element) =>
        element.textContent === name ||
        element.getAttribute("aria-label") === name,
    );
  async function click(name) {
    await act(async () => {
      button(name).click();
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
    [...mini.querySelectorAll(".zoo-ranch-shop-offer strong")].map(
      ({ textContent }) => textContent,
    );
  const balance = () => mini.querySelector(".zoo-ranch-balance").textContent;
  const roster = () => [...mini.querySelectorAll(".zoo-ranch-roster-animal")];

  try {
    Date.now = () => now;
    registerZooRanchViews();
    await act(async () => {
      mounted = ui.mountZooRanch(mini, () => {
        returned = true;
      });
      await startRanch();
    });
    assert.equal(mounted.toolbar, false);
    assert.equal(mounted.focusTarget(), button("back"));
    assert.equal(mini.querySelector("h2, [data-sidebar-app-expand]"), null);
    const toolbar = mini.querySelector(".zoo-ranch-topbar");
    assert.deepEqual(
      [...toolbar.querySelectorAll("nav button")].map(
        (tab) => tab.dataset.ranchPage,
      ),
      ["pasture", "catalog", "shop"],
    );
    assert.equal(
      toolbar.querySelector('[aria-current="page"]'),
      button("pasture"),
    );
    assert.equal(mini.querySelector("svg, select, [title], .ant-btn"), null);
    assert.equal(toolbar.querySelectorAll("nav .zoo-ranch-button").length, 3);
    assert.equal(
      button("back").querySelector("[data-glyph]").dataset.glyph,
      "back",
    );
    assert.equal(balance(), "0");
    const stats = mini.querySelector(".zoo-ranch-roster-actions");
    const scrolling = mini.querySelector(
      ".zoo-ranch-roster-list.zoo-ranch-scroll",
    );
    assert.equal(stats.nextElementSibling, scrolling);
    assert.deepEqual(
      [...stats.children].map((element) => element.tagName),
      ["DIV", "BUTTON"],
    );
    assert.match(stats.textContent, /ranchSize 2\/7.*freeRangeCount 0\/2/);
    assert.equal(button("nextAnimal"), undefined);
    assert.equal(button("previousAnimal"), undefined);
    assert.equal(button("feed"), undefined);
    const [catRow, foxRow] = roster();
    assert.equal(catRow.children.length, 4);
    assert(catRow.children[0].querySelector(".zoo-ranch-catalog-cover"));
    assert.match(catRow.children[1].textContent, /^Cat/);
    assert(catRow.children[1].querySelector("small").textContent);
    assert.equal(catRow.children[2].firstChild.textContent, "juvenile");
    assert.equal(foxRow.children[2].firstChild.textContent, "juvenile");
    assert.equal(
      catRow.children[2].querySelector(".zoo-ranch-growth-next").textContent,
      " - adult",
    );
    assert.equal(
      foxRow.children[2].querySelector(".zoo-ranch-growth-next").textContent,
      " - subadult",
    );
    assert.equal(
      foxRow.children[2].querySelector(".zoo-ranch-growth-next").dataset.stage,
      "medium",
    );
    assert.equal(
      catRow.children[2].querySelector(".zoo-ranch-growth-next").dataset.stage,
      "large",
    );
    assert.equal(catRow.children[2].querySelector("time").dateTime, "PT360M");
    assert.equal(catRow.children[2].querySelector("time").textContent, "6h");
    assert.equal(foxRow.children[2].querySelector("time").dateTime, "PT180M");
    assert.equal(foxRow.children[3].textContent, "penned");
    assert.equal(foxRow.dataset.placement, "penned");
    await act(() => foxRow.click());
    assert.equal(foxRow.getAttribute("aria-pressed"), "true");
    assert.equal(catRow.getAttribute("aria-pressed"), "false");
    assert.equal(foxRow.getAttribute("aria-expanded"), null);
    assert(
      !scrolling.querySelector(
        "details, [type=checkbox], #zoo-ranch-roster-details",
      ),
    );
    assert.equal(
      stats.querySelector("button").getAttribute("aria-label"),
      "sendWithGrowth 50% · Fox",
    );
    scrolling.scrollTop = 18;
    await click("sendWithGrowth 50%");
    assert.match(stats.textContent, /ranchSize 2\/7.*freeRangeCount 1\/2/);
    assert.equal(foxRow.children[3].textContent, "roaming");
    assert.equal(foxRow.dataset.placement, "roaming");
    assert.equal(foxRow.children[2].querySelector("time").dateTime, "PT120M");
    await act(() => catRow.click());
    assert.equal(foxRow.getAttribute("aria-pressed"), "false");
    assert.equal(foxRow.dataset.placement, "roaming");
    await act(() => foxRow.click());
    assert.equal(roster().length, 2);
    assert.equal(scrolling.scrollTop, 18);
    await click("recall");
    assert.match(stats.textContent, /freeRangeCount 0/);
    assert.equal(foxRow.children[3].textContent, "penned");
    assert.equal(foxRow.dataset.placement, "penned");
    assert.equal(foxRow.children[2].querySelector("time").dateTime, "PT180M");
    assert.equal(button("feed"), undefined);
    await click("catalog");
    const tiles = [...mini.querySelectorAll(".zoo-ranch-catalog-tile")];
    assert.deepEqual(
      tiles
        .map((tile) => tile.getAttribute("aria-label").split(" · ")[0])
        .sort(),
      catalogNames,
    );
    assert(
      !mini.querySelector(
        ".zoo-ranch-catalog-progress, [data-ranch-tip], [title]",
      ),
    );
    assert(
      tiles.every((tile) =>
        tile.querySelector(".zoo-ranch-catalog-cover[aria-hidden=true]"),
      ),
    );
    assert(mini.querySelector('[aria-label="Bunny · locked"]:not(.is-owned)'));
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
      [
        "standard",
        "standard",
        "standard",
        "standard",
        "creative",
        "creative",
        "gold",
      ],
    );
    assert.match(
      coatTiles()[4].getAttribute("aria-label"),
      /creativeAppearance.*locked/,
    );
    const goldTile = coatTiles().at(-1);
    assert.match(goldTile.getAttribute("aria-label"), /goldAppearance.*locked/);
    assert(!goldTile.classList.contains("is-owned"));
    assert.equal(unlockedCoats().length, 1);
    await seed((save) => {
      save.animals.find(({ type }) => type === "fox").collectedColors = [
        alternate,
        goldFox,
      ];
    });
    assert.equal(unlockedCoats().length, 3);
    assert(coatTiles()[4].classList.contains("is-owned"));
    assert.match(
      coatTiles()[4].getAttribute("aria-label"),
      /creativeAppearance.*appearanceCollected/,
    );
    assert.match(
      goldTile.getAttribute("aria-label"),
      /goldAppearance.*appearanceCollected/,
    );
    assert(goldTile.classList.contains("is-owned"));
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
    await click("Fox · viewAppearances");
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
      roster()[1].children[2].querySelector("time").textContent,
      "2h 35m",
    );
    await seed((save) => {
      save.animals[1].growthMs = 3 * hour - 45_000;
    });
    assert.equal(
      roster()[1].children[2].querySelector("time").dateTime,
      "PT1M",
    );
    assert.equal(
      roster()[1].children[2].querySelector("time").textContent,
      "1m",
    );
    await seed((save) => {
      save.growthClock.at = Date.now() - 2 * 60_000;
      save.growthClock.visibleUntil = {};
      save.growthClock.offlineUsed = 0;
    });
    assert.equal(roster()[1].children[2].firstChild.textContent, "subadult");
    assert.equal(
      roster()[1].children[2].querySelector(".zoo-ranch-growth-next")
        .textContent,
      " - adult",
    );
    assert.equal(
      roster()[1].children[2].querySelector("time").dateTime,
      "PT360M",
    );
    await seed((save) => {
      save.growthClock.at = Date.now() - 12 * hour;
      save.growthClock.visibleUntil = {};
      save.growthClock.offlineUsed = 0;
      save.animals[1].growthMs = 3 * hour;
    });
    assert.equal(roster()[1].children[2].textContent, "adult");
    assert.equal(roster()[1].children[2].querySelector("time"), null);
    assert.equal(
      roster()[1].children[2].querySelector(".zoo-ranch-growth-next"),
      null,
    );
    assert.equal(roster()[1].children[0].dataset.size, "large");
    await seed((save) => {
      save.shop.offers = [
        { ...bunnyOffer },
        {
          type: "dog",
          color: catalog.dog.colors.find(
            (color) => appearanceGrade("dog", color) === "creative",
          ),
        },
        {
          type: "chicken",
          color: catalog.chicken.colors.find(
            (color) => appearanceGrade("chicken", color) === "gold",
          ),
        },
      ];
    });
    await click("shop");
    const help = button("shopRules");
    assert.equal(help.textContent, "?");
    assert(help.classList.contains("zoo-ranch-button"));
    assert.equal(help.previousElementSibling.tagName, "H3");
    const rules = document.getElementById(help.getAttribute("aria-controls"));
    const inventory = mini.querySelector(".zoo-ranch-shop-inventory");
    assert.equal(help.getAttribute("aria-expanded"), "false");
    assert.equal(rules.hidden, true);
    assert.equal(inventory.hidden, false);
    help.focus();
    await click("shopRules");
    assert.equal(help.getAttribute("aria-expanded"), "true");
    assert.equal(document.activeElement, help);
    assert.equal(rules.hidden, false);
    assert.equal(help.textContent, "×");
    assert.equal(inventory.hidden, true);
    assert.equal(mini.querySelector(".zoo-ranch-shop-refresh"), null);
    assert.deepEqual(
      [...rules.querySelectorAll("dd")].map(({ textContent }) => textContent),
      ["90%", "9.5%", "0.5%"],
    );
    assert.equal(
      rules.lastElementChild.textContent,
      "shopRulesUnlocks 9, 12, and 15",
    );
    assert.equal(rules.querySelector("table"), null);
    await click("closeShopRules");
    assert.equal(help.getAttribute("aria-expanded"), "false");
    assert.equal(rules.hidden, true);
    assert.equal(inventory.hidden, false);
    assert(mini.querySelector(".zoo-ranch-shop-refresh"));
    assert.deepEqual(shopItems(), ["Bunny", "Dog", "Chicken"]);
    const offers = [...mini.querySelectorAll(".zoo-ranch-shop-offer")];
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
      offers[2].querySelector("button").getAttribute("aria-label"),
      /goldAppearance.*unlock 20/,
    );
    assert.equal(
      mini.querySelectorAll(".zoo-ranch-shop-offer .zoo-ranch-catalog-cover")
        .length,
      3,
    );
    assert.equal(
      mini.querySelectorAll(".zoo-ranch-shop-animal-name > span").length,
      3,
    );
    const timer = mini.querySelector('[role="timer"]');
    assert.equal(timer.textContent, "60:00");
    now += 1000;
    await act(() => updateCountdown());
    assert.equal(timer.textContent, "59:59");
    assert.equal(button("x6").disabled, true);
    assert(button("x6").querySelector(".zoo-ranch-coin-icon"));
    assert.match(
      button("x6").getAttribute("aria-label"),
      /^Bunny · .+ · unlock 6$/,
    );
    assert.equal(button("expandSlots 10").disabled, true);
    const permit = mini.querySelector(".zoo-ranch-slot-purchase");
    const capacity = mini.querySelector(".zoo-ranch-capacity-purchase");
    for (const row of [permit, capacity]) {
      assert.deepEqual(
        [...row.children].map(({ tagName }) => tagName),
        ["H3", "SPAN", "BUTTON"],
      );
      assert.equal(row.lastElementChild.textContent, "×10");
      assert(row.lastElementChild.querySelector(".zoo-ranch-coin-icon"));
    }
    assert.equal(permit.children[1].textContent, "2/7");
    assert.equal(capacity.children[1].textContent, "7→8");
    assert.equal(button("refreshWithCoins 5").textContent, "refresh 5");

    await seed((save) => {
      save.balance = 60;
      save.coins.push({
        id: 90,
        animal: save.animals[0].id,
        side: "left",
        position: 0.5,
      });
    });
    assert.equal(balance(), "60");
    assert.doesNotMatch(mini.textContent, /pending/);
    await click("x6");
    assert.deepEqual(shopItems(), ["Bunny", "Dog", "Chicken"]);
    assert.equal(local.read().shop.offers[0].sold, true);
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
      "3/7",
    );
    assert(button("expandSlots 18"));
    await seed((save) => {
      save.slots = 7;
    });
    assert.equal(
      mini.querySelector(".zoo-ranch-slot-purchase .zoo-ranch-upgrade-value")
        .textContent,
      "7/7",
    );
    assert.equal(button("maxSlots").disabled, true);
    await click("expandRanch 10");
    assert.equal(local.read().capacity, 8);
    assert.equal(balance(), "34");
    assert.equal(
      mini.querySelector(
        ".zoo-ranch-capacity-purchase .zoo-ranch-upgrade-value",
      ).textContent,
      "8→9",
    );
    const oldOffers = local.read().shop.offers;
    const naturalRefresh = local.read().shop.nextRefresh;
    await click("refreshWithCoins 5");
    assert.equal(local.read().shop.paid, true);
    assert.equal(balance(), "29");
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
    now = naturalRefresh;
    await act(() => updateCountdown());
    await act(async () => {
      await new Promise(setImmediate);
      await local.flush();
    });
    assert.equal(local.read().shop.paid, false);
    assert.equal(balance(), "29");
    assert.equal(button("refreshWithCoins 5").disabled, false);
    assert.equal(mini.querySelector('[role="timer"]').textContent, "60:00");
    await click("back");
    assert.equal(returned, true);
  } finally {
    await act(() => mounted?.dispose());
    dom.window.close();
    Date.now = realNow;
  }
}

verifyRules();
verifyAppearanceGrades();
verifyShopRotation();
verifyGrowthRules();
verifyGrowthMigration()
  .then(verifyTransactions)
  .then(verifyViews)
  .then(async () => {
    if (process.argv.includes("--published")) await verifyPublished();
    console.log(
      "Zoo Ranch migration, growth, economy, activity, concurrent saves and mini shop verified.",
    );
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
