"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const site = path.join(root, published ? "_site" : "");
const id = "game-mine-survey";

async function run() {
  const location = { hash: "" };
  const context = vm.createContext({ location });
  const read = (file, base = site) =>
    fs.readFileSync(path.join(base, file), "utf8");
  const evaluate = (file, base) =>
    vm.runInContext(read(file, base), context, { filename: file });
  evaluate("assets/js/namespace.js", root);
  const app = vm.runInContext("WorkTimeApp", context);
  evaluate("assets/js/games/registry.js");
  evaluate("assets/js/games/catalog.js");
  app.i18n = {
    locale: "en",
    t: (key, values) => key + (values ? JSON.stringify(values) : ""),
  };
  const requested = [];
  app.services.assets = {
    async scripts(files) {
      for (const file of files) evaluate(file);
    },
    async script(file, { validate }) {
      evaluate(file);
      assert.ok(validate());
    },
    async style(file) {
      const css = read(file);
      assert.match(css, /--mine-height:\s*85cqh/);
      assert.match(
        css,
        /\.mine-survey-board\s*\{[^}]*block-size:\s*var\(--mine-height\)/,
      );
      assert.match(
        css,
        /\.mine-survey-pause\.game-pause-cover\s*\{[^}]*position:\s*absolute/,
      );
      assert.match(
        css,
        /\.mine-survey\[data-phase="shop"\]\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/,
      );
      assert.match(css, /\.mine-survey-notice\s*\{[^}]*grid-area:\s*notice/);
      requested.push(file);
    },
  };
  app.ui.loadFeature = async (id) => requested.push(id);
  assert.ok(app.games.list().some((entry) => entry.id === id));
  const entry = app.games.get(id);
  assert.ok(!entry.development);
  assert.equal((await app.games.load(id)).id, id);
  assert.deepEqual(requested, ["game-session", entry.style]);
  assert.ok(app.games.resources().some((entry) => entry.id === id));
  assert.match(read("index.html"), /id="icon-game-mine-survey"/);
  if (published) {
    const offline = { self: {} };
    vm.runInNewContext(read("offline-shell.js"), offline);
    const pack = offline.self.WORKTIME_SHELL.apps.find((app) => app.id === id);
    assert.ok(pack && !pack.development);
    for (const asset of [...entry.rules, entry.source, entry.style])
      assert.ok(
        pack.files.some((file) => file.split("?")[0] === asset),
        asset,
      );
  }

  evaluate("assets/js/services/game-archive.js", root);
  await testCheckpoints(app);
  if (!published) testExpedition(app.games.mineSurveyRules);
  testSession(app, context);
}

async function testCheckpoints(app) {
  const rules = app.games.mineSurveyRules;
  const archive = app.services.gameArchive;
  const key = archive.keys[id];
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const memory = () => {
    const values = new Map();
    return {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    };
  };
  const storage = memory();
  const ledger = archive.create(() => storage);
  const state = rules.create(0);
  const save = () => ({
    version: 1,
    best: 0,
    checkpoint: rules.checkpoint(state),
  });
  const restore = () =>
    rules.restoreCheckpoint(archive.normalize(id, copy(save())).checkpoint);
  const ready = restore();
  assert.deepEqual(ready.deposits, state.deposits);
  assert.deepEqual(ready.layouts, state.layouts);
  assert.equal(rules.leave(state), false);
  rules.advance(state);
  state.balance = state.gained = state.goal;
  rules.advance(state);
  assert.equal(rules.leave(state), false, "Cannot abandon an extended hook");
  state.phase = "swing";
  state.queuedCast = true;
  assert.equal(rules.leave(state), false, "A queued cast still owns the hook");
  rules.cancelCast(state);
  const time = state.remaining;
  assert.equal(rules.leave(state), true);
  assert.equal(state.remaining, time);
  assert.equal(state.result.reason, "left");
  assert.equal(state.result.balance, state.goal);
  assert.deepEqual(restore().result, state.result);
  rules.advance(state);
  assert.deepEqual(restore().offers, state.offers);
  assert.ok(rules.buy(state, "release"));
  const upgrade = state.offers.find(({ id }) => id !== "release");
  assert.ok(rules.buy(state, upgrade.id));
  const shop = restore();
  assert.deepEqual(shop.offers, state.offers);
  assert.deepEqual(shop.intel, state.intel);
  assert.deepEqual(shop.stock, state.stock);
  assert.deepEqual(
    rules.purchaseQuote(shop, "release"),
    rules.purchaseQuote(state, "release"),
  );
  ledger.session().setItem(key, JSON.stringify(save()));
  assert.equal(ledger.progressSummary(id).kind, "saved");
  const otherStorage = memory();
  const other = archive.create(() => otherStorage);
  await other.replace(await ledger.snapshot(), async () => ({
    persisted: true,
  }));
  assert.deepEqual(JSON.parse(otherStorage.getItem(key)), copy(save()));
  const bad = copy(save());
  bad.checkpoint.layouts[0] = 99;
  assert.throws(() => archive.normalize(id, bad));
  bad.checkpoint.layouts = [...state.layouts];
  bad.checkpoint.seed = -1;
  assert.throws(() => archive.normalize(id, bad));
  bad.checkpoint.seed = 0;
  bad.checkpoint.balance++;
  assert.throws(() => archive.normalize(id, bad));
  rules.advance(shop);
  rules.advance(state);
  assert.deepEqual(shop.effects, state.effects);
  assert.deepEqual(shop.deposits, state.deposits);
  const next = restore();
  assert.deepEqual(next.effects, state.effects);
  assert.deepEqual(next.deposits, state.deposits);
  assert.equal(next.remaining, state.remaining);
  assert.equal(next.balance, state.balance);

  const samples = rules.create(42);
  while (samples.chamber < 5) {
    samples.balance = samples.opening = samples.goal;
    assert.ok(rules.leave(samples));
    rules.advance(samples);
    if (samples.chamber === 4) {
      samples.layouts[5] = 1;
      samples.stock.reserve = 1;
    }
    rules.advance(samples);
  }
  const sample = samples.deposits.find(
    ({ material }) => material === "sampleBox",
  );
  const sampleReady = rules.restoreCheckpoint(
    archive.normalize(id, { ...save(), checkpoint: rules.checkpoint(samples) })
      .checkpoint,
  );
  assert.ok(sample);
  assert.deepEqual(sampleReady.deposits, samples.deposits);
  assert.equal(sampleReady.effects.reserve, 1);
  assert.equal(sampleReady.stock.reserve, 0);
  assert.equal(sampleReady.remaining, samples.remaining);
  console.log(
    "Mine Survey completion: safe manual banking, checkpoint/reload, exact shop offers, purchases and archive round trip.",
  );
}

function testExpedition(rules) {
  function until(state, done, limit = 7500) {
    for (let tick = 0; tick < limit && !done(); tick++) rules.tick(state);
    assert.ok(done(), "Simulation did not reach the expected state");
  }
  const cloneChamber = (state) => ({
    ...state,
    deposits: state.deposits.map((item) => ({ ...item })),
  });
  // Evaluate one swing in each direction using only legal casts and the public clock.
  function findShot(state, allowed) {
    let best;
    const aim = cloneChamber(state);
    for (let wait = 0; wait < 330 && aim.phase === "swing"; wait++) {
      if (wait % 3 === 0) {
        const probe = cloneChamber(aim);
        rules.advance(probe);
        until(probe, () => probe.phase !== "out");
        if (probe.held && allowed(probe.held)) {
          const item = probe.held;
          const speed = item.reelSpeed * (state.effects.oil ? 1.55 : 1);
          const flight =
            probe.ticks -
            aim.ticks +
            Math.ceil(((probe.length - 24) * rules.ticksPerSecond) / speed) +
            (rules.heavyLoad(item.material) ? 16 : 0);
          const value =
            item.material === "geode"
              ? 195
              : item.value +
                (item.material === "stone" && state.effects.core > 0
                  ? rules.coreReward
                  : 0);
          const score = (100 + value) / (wait + flight + 120);
          if (wait + flight < state.remaining && (!best || best.score < score))
            best = { wait, score, expected: item.material };
        }
      }
      rules.tick(aim);
    }
    return best;
  }
  const observed = new Set();
  const allTargets = () => true;
  function mine(
    state,
    {
      allowed = allTargets,
      stopAtGoal = false,
      hesitation = 0,
      limit = Infinity,
    } = {},
  ) {
    const catches = [];
    while (
      state.phase === "swing" &&
      state.deposits.length &&
      catches.length < limit
    ) {
      if (stopAtGoal && state.balance >= state.goal) break;
      for (let tick = 0; tick < hesitation; tick++) rules.tick(state);
      const shot = findShot(state, allowed);
      if (!shot) break;
      for (let tick = 0; tick < shot.wait; tick++) rules.tick(state);
      assert.ok(rules.advance(state));
      assert.equal(rules.advance(state), false);
      const before = state.balance;
      until(state, () => state.phase !== "out");
      assert.equal(state.held?.material, shot.expected);
      assert.equal(state.balance, before, "A catch cannot bank its reward");
      observed.add(shot.expected);
      catches.push(shot.expected);
      until(state, () => state.phase !== "back");
      assert.ok(state.balance > before);
      assert.equal(state.event.kind, "bank");
    }
    return catches;
  }

  function finaleOpener(state, route, verifiedLane) {
    const cart = state.deposits.find(({ travel }) => travel);
    const swing = cloneChamber(state);
    const blocked = new Set(verifiedLane ? [verifiedLane] : []);
    const key = (item) => item.x + "/" + item.y;
    function contactAt(aim, removeCart = false) {
      const probe = cloneChamber(aim);
      if (removeCart)
        probe.deposits = probe.deposits.filter(({ travel }) => !travel);
      rules.advance(probe);
      until(probe, () => probe.phase !== "out");
      return probe.held;
    }
    let shot;
    for (let wait = 0; wait < 900 && !shot && swing.phase === "swing"; wait++) {
      const hit = contactAt(swing);
      if (route === "deep" && hit?.material === "cluster" && hit.y >= 300) {
        const crossingX =
          state.origin.x + (cart.y - state.origin.y) * Math.tan(swing.angle);
        if (crossingX < cart.center - cart.travel - cart.radius - 9)
          shot = { wait, hit };
      } else if (route === "window" && hit?.material === "cart") {
        const behindCart = contactAt(swing, true);
        if (behindCart?.material === "violet" && behindCart.y > cart.y)
          blocked.add(key(behindCart));
      } else if (
        route === "window" &&
        hit?.material === "violet" &&
        blocked.has(key(hit))
      ) {
        shot = { wait, hit };
      }
      rules.tick(swing);
    }
    assert.ok(shot, "Finale must offer a reachable " + route + " opener");
    for (let wait = 0; wait < shot.wait; wait++) rules.tick(state);
    const castTick = state.ticks;
    const balance = state.balance;
    assert.ok(rules.advance(state));
    until(state, () => state.phase !== "out");
    assert.equal(key(state.held), key(shot.hit));
    assert.equal(state.balance, balance);
    until(state, () => state.phase !== "back");
    const delivery = (state.ticks - castTick) * rules.stepTime;
    const amount = state.balance - balance;
    assert.equal(amount, route === "deep" ? 440 : 245);
    assert.ok(route === "deep" ? delivery >= 3 : delivery < 1.8);
    return {
      wait: shot.wait * rules.stepTime,
      delivery,
      amount,
      lane: key(shot.hit),
    };
  }

  function playExpedition(
    random,
    { stopAtGoal = false, selectPurchase, finalRoute } = {},
  ) {
    const state = rules.create(random);
    let previousGoal = 0;
    const ledger = [];
    for (let chamber = 0; chamber < rules.chamberCount; chamber++) {
      assert.equal(state.chamber, chamber);
      assert.equal(state.phase, "ready");
      const previous = ledger.at(-1);
      assert.equal(
        state.opening,
        previous ? previous.closing - previous.spent : 0,
      );
      assert.ok(state.goal > previousGoal);
      previousGoal = state.goal;
      const motion = state.deposits.find((deposit) => deposit.travel);
      const oldX = motion?.x;
      const remaining = state.remaining;
      rules.tick(state); // Reading the next goal and choosing when to start is untimed.
      assert.equal(state.remaining, remaining);
      assert.ok(rules.advance(state));
      if (motion) {
        rules.tick(state);
        assert.notEqual(motion.x, oldX);
      }
      const last = chamber === rules.chamberCount - 1;
      const opener =
        last && finalRoute ? finaleOpener(state, finalRoute) : null;
      const catches = mine(state, { stopAtGoal, hesitation: 120 });
      until(state, () => !rules.playing(state));
      assert.equal(state.phase, last ? "won" : "cleared", state.name);
      assert.equal(
        state.result.gained + state.result.opening,
        state.result.balance,
      );
      assert.ok(state.result.balance >= state.result.goal);
      assert.equal(state.reached, chamber + 1);
      const entry = {
        gap: Math.max(0, state.goal - state.opening),
        catches: catches.length + Number(Boolean(opener)),
        earned: state.result.gained,
        closing: state.result.balance,
        spent: 0,
        opener,
      };
      ledger.push(entry);
      if (!last) {
        assert.ok(rules.advance(state));
        assert.equal(state.phase, "shop");
        assert.ok(state.nextGoal > state.goal);
        const purchase = selectPurchase?.(state.offers, chamber, state.intel);
        if (purchase) {
          const offer = state.offers.find(({ id }) => id === purchase);
          assert.ok(rules.buy(state, purchase), purchase);
          entry.spent = offer.price;
        }
        const balance = state.balance;
        assert.equal(state.spent, entry.spent);
        assert.equal(balance, entry.closing - entry.spent);
        assert.ok(rules.advance(state));
        assert.equal(state.opening, balance);
        assert.equal(state.gained, 0);
        for (const power of ["oil", "assay", "reserve"])
          assert.equal(state.effects[power], Number(purchase === power));
        assert.equal(
          state.effects.core,
          purchase === "core" ? rules.coreLoads : 0,
        );
      }
    }
    assert.equal(rules.advance(state), false);
    assert.equal(rules.buy(state, "oil"), false);
    assert.equal(ledger.length, 9);
    assert.equal(
      state.balance,
      ledger.reduce((cash, entry) => cash + entry.earned - entry.spent, 0),
    );
    return ledger;
  }

  assert.equal(rules.chamberCount, 9);
  const rolls = [0, 0.4, 0.8, 0, 0.4, 0.8, 0];
  const expeditionRolls = () => {
    let index = 0;
    return () => rolls[index++] ?? 0;
  };
  const quota = playExpedition(expeditionRolls(), { stopAtGoal: true });
  const surplus = playExpedition(expeditionRolls());
  const shopping = playExpedition(expeditionRolls(), {
    selectPurchase: (offers, chamber) => offers[chamber % offers.length].id,
  });
  assert.ok(surplus.at(-1).closing > quota.at(-1).closing);
  assert.ok(shopping.some(({ spent }) => spent > 0));
  assert.ok(surplus.slice(2, 7).filter(({ gap }) => gap > 0).length >= 3);
  for (const [name, ledger] of [
    ["quota", quota],
    ["surplus", surplus],
    ["shopping", shopping],
  ]) {
    console.log(
      "Mine Survey carryover " +
        name +
        ": chambers 3–7 opening gaps " +
        ledger
          .slice(2, 7)
          .map(({ gap }) => gap)
          .join("/") +
        "; closing " +
        ledger.at(-1).closing +
        ".",
    );
  }
  for (const [variant, roll] of [0, 0.4, 0.8].entries()) {
    const random = () => {
      let selected = 0;
      return () => (selected++ < 7 ? roll : 0);
    };
    const cautious = playExpedition(random(), {
      stopAtGoal: true,
      finalRoute: "deep",
    });
    const savedUp = playExpedition(random(), { finalRoute: "window" });
    const finalGaps = savedUp.slice(7).map(({ gap }) => gap);
    assert.ok(
      finalGaps.some((gap) => gap > 0),
      "Surplus should not clear both final chambers on entry",
    );
    assert.ok(savedUp.at(-1).closing > cautious.at(-1).closing);
    const timeForOpener = ({ opener }) => opener.wait + opener.delivery;
    assert.ok(timeForOpener(savedUp.at(-1)) < timeForOpener(cautious.at(-1)));
    assert.equal(
      cautious.at(-1).closing - cautious.at(-1).earned + cautious.at(-1).gap,
      13120,
    );
    assert.equal(
      savedUp.at(-1).closing - savedUp.at(-1).earned + savedUp.at(-1).gap,
      13120,
    );
    const opening = ({ opener }) =>
      [opener.wait.toFixed(2), opener.delivery.toFixed(2), opener.amount].join(
        "/",
      );
    console.log(
      "Mine Survey finale " +
        (variant + 1) +
        ": deep wait/reel/value " +
        opening(cautious.at(-1)) +
        ", cautious closing " +
        cautious.at(-1).closing +
        "; cart window wait/reel/value " +
        opening(savedUp.at(-1)) +
        ", surplus closing " +
        savedUp.at(-1).closing +
        ", surplus opening gaps " +
        finalGaps.join("/") +
        ".",
    );
  }
  assert.deepEqual([...observed].sort(), [
    "amber",
    "cart",
    "cluster",
    "geode",
    "jade",
    "sampleBox",
    "stone",
    "violet",
  ]);

  const miss = rules.create();
  rules.advance(miss);
  miss.angle = -1.11;
  rules.advance(miss);
  until(miss, () => miss.phase !== "out");
  assert.equal(miss.held, null);
  assert.equal(miss.event.kind, "miss");
  until(miss, () => miss.phase === "swing");
  assert.equal(miss.balance, 0);

  const expired = rules.create();
  rules.advance(expired);
  expired.balance = expired.goal - 1;
  expired.remaining = 1;
  expired.phase = "back";
  expired.held = expired.deposits[0];
  expired.length = 25;
  rules.tick(expired);
  assert.equal(expired.phase, "lost");
  assert.equal(expired.result.reason, "expired");
  assert.equal(expired.result.balance, expired.goal - 1);
  assert.equal(expired.held, null);
  assert.equal(rules.create().balance, 0);

  function setupReel(state, item) {
    if (state.phase === "ready") rules.advance(state);
    state.held = { ...item, caughtAt: state.ticks - 40 };
    state.phase = "back";
    state.length = 168;
  }
  const buffered = rules.create();
  const light = buffered.deposits[0];
  setupReel(buffered, light);
  const delta = light.reelSpeed * rules.stepTime;
  buffered.length = 24 + delta * 12.5;
  assert.equal(rules.advance(buffered), false, "Outside the final 100 ms");
  rules.tick(buffered);
  assert.ok(rules.canQueueCast(buffered));
  assert.equal(rules.advance(buffered), true);
  assert.equal(
    rules.advance(buffered),
    false,
    "At most one input may be queued",
  );
  until(buffered, () => buffered.phase !== "back");
  assert.equal(buffered.event.kind, "bank");
  assert.equal(buffered.balance, light.value);
  assert.equal(buffered.queuedCast, true);
  assert.equal(
    rules.advance(buffered),
    false,
    "An armed cast waits for the next tick",
  );
  rules.tick(buffered);
  assert.equal(buffered.phase, "out");
  assert.equal(buffered.event.kind, "cast");
  assert.equal(buffered.event.buffered, true);
  assert.equal(buffered.queuedCast, false);
  until(buffered, () => buffered.phase === "swing");
  rules.tick(buffered);
  assert.equal(
    buffered.phase,
    "swing",
    "A queued cast cannot trigger a second one",
  );

  const noTarget = rules.create();
  setupReel(noTarget, noTarget.deposits.pop());
  noTarget.length = 25;
  noTarget.deposits = [];
  assert.equal(rules.advance(noTarget), false);
  noTarget.stock.release = 1;
  assert.ok(rules.release(noTarget));
  rules.tick(noTarget);
  assert.equal(noTarget.phase, "swing");
  assert.equal(noTarget.emptyReturnTick, null);
  rules.tick(noTarget);
  assert.equal(noTarget.result.reason, "empty");
  const deadline = rules.create();
  setupReel(deadline, deadline.deposits[0]);
  deadline.length = 25;
  deadline.remaining = 2;
  assert.equal(
    rules.advance(deadline),
    false,
    "The clock must allow a tick after banking",
  );
  deadline.remaining = 3;
  assert.equal(rules.advance(deadline), true);
  deadline.remaining = 1;
  rules.tick(deadline);
  assert.equal(deadline.queuedCast, false);
  assert.equal(rules.queuedGuide(deadline), null);
  assert.equal(deadline.phase, "lost");

  for (const side of [-1, 1]) {
    const state = rules.create();
    const angle = side * 1.04;
    const near = state.deposits.find(({ material }) => material === "amber");
    const far = state.deposits.find(({ material }) => material === "jade");
    const point = (distance, sideways) => ({
      x:
        state.origin.x +
        distance * Math.sin(angle) +
        sideways * Math.cos(angle),
      y:
        state.origin.y +
        distance * Math.cos(angle) -
        sideways * Math.sin(angle),
    });
    state.deposits = [
      { ...near, radius: 2.5, ...point(92, 8 * side) },
      { ...far, radius: 2.5, ...point(340, -8 * side) },
    ];
    rules.advance(state);
    state.angle = angle;
    rules.advance(state);
    until(state, () => state.phase === "back");
    assert.equal(state.held.material, "amber");
    until(state, () => rules.canQueueCast(state));
    assert.ok(rules.advance(state));
    const guide = rules.queuedGuide(state);
    const aim = Math.atan2(
      guide.end.x - guide.start.x,
      guide.end.y - guide.start.y,
    );
    assert.ok(Math.abs(aim - angle) < 1e-9);
    until(state, () => state.phase === "swing");
    assert.equal(state.event.kind, "bank");
    assert.equal(state.balance, near.value);
    rules.tick(state);
    assert.equal(state.phase, "out");
    assert.equal(state.angle, angle);
    assert.equal(rules.queuedGuide(state), null);
    until(state, () => state.phase === "back");
    assert.equal(state.held.material, "jade");
    until(state, () => state.phase !== "back");
    assert.equal(state.balance, near.value + far.value);
  }

  function reachShop(state, open = rules.advance) {
    rules.advance(state);
    state.balance = state.goal;
    state.remaining = 1;
    rules.tick(state);
    assert.equal(state.phase, "cleared", "The exact target must win");
    open(state);
  }
  function openCoreShop(state, priceRoll = 0.5) {
    const random = state.random;
    const rolls = [0.9, 0, priceRoll, priceRoll, priceRoll];
    state.random = () => rolls.shift() ?? random();
    assert.ok(rules.advance(state));
    state.random = random;
  }
  function reachFinale(roll = 0, reward = 0, carry) {
    let calls = 0;
    const state = rules.create(() => (calls++ < 7 ? roll : reward));
    for (let chamber = 1; chamber < rules.chamberCount; chamber++) {
      reachShop(state);
      if (carry !== undefined && chamber === rules.chamberCount - 1)
        state.balance = carry;
      rules.advance(state);
    }
    rules.advance(state);
    return state;
  }

  function catchTarget(state, allowed) {
    const shot = findShot(state, allowed);
    assert.ok(shot, "The planned target must be reachable");
    for (let wait = 0; wait < shot.wait; wait++) rules.tick(state);
    assert.ok(rules.advance(state));
    const balance = state.balance;
    until(state, () => state.phase !== "out");
    assert.ok(state.held && allowed(state.held));
    assert.equal(state.balance, balance);
    return balance;
  }
  const catchSample = (state) =>
    catchTarget(state, ({ material }) => material === "sampleBox");

  const samplePayouts = [];
  for (const layout of [0, 0.4, 0.8]) {
    for (const [reward, amount, pins] of [
      [0, rules.minSampleReward, 0],
      [0.5, 305, 0],
      [0.9, rules.minSampleReward, 1],
    ]) {
      const state = reachFinale(layout, reward);
      assert.equal(
        state.deposits.filter(({ material }) => material === "sampleBox")
          .length,
        1,
      );
      const balance = catchSample(state);
      assert.equal(state.stock.release, 0);
      until(state, () => state.phase !== "back");
      assert.equal(state.balance - balance, amount);
      assert.equal(state.event.amount, amount);
      assert.equal(Boolean(state.event.pin), Boolean(pins));
      assert.equal(state.stock.release, pins);
      samplePayouts.push(amount);
    }
  }
  assert.equal(Math.min(...samplePayouts), 130);
  const capped = reachFinale(0, 0.9);
  capped.stock.release = rules.supplyLimit("release");
  let opening = catchSample(capped);
  until(capped, () => capped.phase !== "back");
  assert.equal(capped.stock.release, rules.supplyLimit("release"));
  assert.equal(capped.balance - opening, rules.minSampleReward);
  assert.equal(capped.event.pin, false);
  const dropped = reachFinale(0, 0.9);
  dropped.stock.release = 1;
  opening = catchSample(dropped);
  assert.ok(rules.release(dropped));
  until(dropped, () => dropped.phase !== "back");
  assert.equal(dropped.balance, opening);
  assert.equal(dropped.stock.release, 0);
  console.log(
    "Mine Survey sample boxes: 130 minimum, 305 rich sample and 130 plus a release pin across all layouts; dropped boxes pay nothing and stock is capped.",
  );

  function middleSample(reward, lastSeconds = 4.2) {
    const state = rules.create(() => 0.4);
    state.random = () => 0;
    for (let next = 1; next < 5; next++) {
      reachShop(state);
      assert.equal(state.intel.sample, null);
      assert.ok(rules.advance(state));
    }
    reachShop(state);
    assert.equal(state.intel.name, "geodes");
    assert.equal(state.intel.sample.sector, "left");
    assert.equal(state.intel.sample.shallow, true);
    assert.deepEqual(Object.keys(state.intel.sample).sort(), [
      "sector",
      "shallow",
    ]);
    state.balance = state.nextGoal - 620;
    let rolls = 0;
    state.random = () => (rolls++ === 0 ? reward : 0);
    assert.ok(rules.advance(state));
    assert.ok(rules.advance(state));
    const before = catchSample(state);
    until(state, () => state.phase === "swing");
    assert.equal(state.balance - before, 130);
    if (lastSeconds !== null)
      state.remaining = Math.round(lastSeconds * rules.ticksPerSecond);
    return state;
  }

  const leftViolet = ({ material, x }) => material === "violet" && x === 169;
  const rightViolet = ({ material, x }) => material === "violet" && x > 320;
  function traceSampleRoute(reward, clearRock) {
    const state = middleSample(reward);
    const order = ["sample box"];
    if (clearRock) {
      assert.equal(findShot(state, leftViolet), undefined);
      catchTarget(state, ({ material }) => material === "stone");
      const dropped = rules.release(state);
      assert.equal(dropped, reward === 0.9);
      order.push(dropped ? "drop rock" : "bank rock");
      until(state, () => state.phase !== "back");
      if (mine(state, { allowed: leftViolet, limit: 1 }).length)
        order.push("left violet");
    }
    const right = mine(state, { allowed: rightViolet, stopAtGoal: true });
    order.push(...right.map(() => "right violet"));
    until(state, () => !rules.playing(state));
    assert.equal(state.stock.release, 0);
    return { order, balance: state.balance, phase: state.phase };
  }
  const samplePin = traceSampleRoute(0.9, true);
  const sampleCashSameRoute = traceSampleRoute(0, true);
  const sampleCashSafe = traceSampleRoute(0, false);
  assert.deepEqual(samplePin.order, [
    "sample box",
    "drop rock",
    "left violet",
    "right violet",
  ]);
  assert.equal(samplePin.phase, "cleared");
  assert.equal(sampleCashSameRoute.phase, "lost");
  assert.match(sampleCashSafe.order[1], /right violet/);
  assert.equal(sampleCashSafe.phase, "cleared");
  console.log(
    "Mine Survey sample decision (4.2s after opening): " +
      [samplePin, sampleCashSameRoute, sampleCashSafe]
        .map(
          ({ order, balance, phase }) =>
            order.join(" > ") + " = " + balance + " (" + phase + ")",
        )
        .join("; ") +
      ".",
  );

  const crossingRock = ({ material, x }) => material === "stone" && x === 443;
  const crossingViolet = ({ material, x }) =>
    material === "violet" && x === 483;
  const crossingHeavy = ({ material, x }) =>
    material === "cluster" && x === 478;
  function bringPinToCrossing(useEarly, purchase, priceRoll) {
    const state = middleSample(0.9);
    if (useEarly) {
      catchTarget(state, ({ material }) => material === "stone");
      assert.ok(rules.release(state));
      until(state, () => state.phase === "swing");
      assert.deepEqual(mine(state, { allowed: leftViolet, limit: 1 }), [
        "violet",
      ]);
    }
    mine(state, { allowed: rightViolet, stopAtGoal: true });
    until(state, () => !rules.playing(state));
    assert.equal(state.phase, "cleared");
    assert.equal(state.balance, 6760);
    assert.equal(state.stock.release, useEarly ? 0 : 1);
    state.random = () => priceRoll;
    assert.ok(rules.advance(state));
    assert.equal(state.intel.name, "crossing");
    assert.equal(state.intel.releaseRoute.material, "violet");
    assert.equal(state.intel.releaseRoute.sector, "right");
    const quote = rules.purchaseQuote(state, "release");
    assert.equal(
      quote.nextShortfall,
      state.nextGoal - state.balance + quote.price,
    );
    if (purchase) assert.ok(rules.buy(state, "release"));
    const paid = state.spent;
    state.random = () => 0;
    assert.ok(rules.advance(state));
    assert.equal(state.opening, 6760 - paid);
    assert.equal(state.stock.release, !useEarly || purchase ? 1 : 0);
    assert.ok(rules.advance(state));
    mine(state, {
      allowed: (item) =>
        !crossingRock(item) &&
        !crossingViolet(item) &&
        !crossingHeavy(item) &&
        !(item.travel && item.center === 376),
    });
    assert.equal(state.balance + paid, 7910);
    assert.equal(findShot(state, crossingViolet), undefined);
    return { state, paid, offer: quote.price };
  }

  for (const [priceRoll, price] of [
    [0, 89],
    [0.5, 105],
    [0.9, 126],
  ]) {
    const pinChoices = [
      ["used in chamber 6", bringPinToCrossing(true, false, priceRoll)],
      ["saved for chamber 7", bringPinToCrossing(false, false, priceRoll)],
      ["bought before chamber 7", bringPinToCrossing(true, true, priceRoll)],
    ];
    assert.ok(pinChoices.every(([, { offer }]) => offer === price));
    assert.equal(pinChoices[2][1].paid, price);
    for (const seconds of [7, 9.5, 13]) {
      const outcomes = pinChoices.map(([name, { state: start, paid }]) => {
        const state = cloneChamber(start);
        state.stock = { ...start.stock };
        state.remaining = seconds * rules.ticksPerSecond;
        const tick = state.ticks;
        const order = [];
        catchTarget(state, crossingRock);
        order.push(rules.release(state) ? "drop rock" : "bank rock");
        until(state, () => state.phase === "swing");
        let reachedAt;
        for (const [allowed, material] of [
          [crossingViolet, "violet"],
          [crossingHeavy, "heavy amber"],
        ]) {
          if (state.balance >= state.goal || !findShot(state, allowed))
            continue;
          catchTarget(state, allowed);
          until(state, () => state.phase === "swing");
          order.push(material);
          if (state.balance >= state.goal) reachedAt = state.ticks;
        }
        while (state.balance < state.goal) {
          const catches = mine(state, { stopAtGoal: true, limit: 1 });
          if (!catches.length) break;
          order.push(catches[0]);
          if (state.balance >= state.goal) reachedAt = state.ticks;
        }
        until(state, () => !rules.playing(state));
        const balance = state.result.balance;
        if (state.result.success) {
          assert.ok(rules.advance(state));
          assert.ok(rules.advance(state));
          assert.equal(state.opening, balance);
        }
        return {
          name,
          paid,
          order,
          balance,
          time:
            reachedAt === undefined
              ? null
              : (reachedAt - tick) * rules.stepTime,
        };
      });
      const [early, late, bought] = outcomes;
      assert.notEqual(late.time, null);
      assert.equal(early.order[0], "bank rock");
      assert.equal(late.order[0], "drop rock");
      assert.equal(early.time !== null, seconds === 13);
      assert.equal(bought.time !== null, seconds >= 9.5);
      if (early.time !== null)
        assert.ok(early.time > late.time && early.balance > late.balance);
      if (bought.time !== null)
        assert.ok(bought.time > late.time && bought.balance > late.balance);
      console.log(
        "Mine Survey carried release pin (" +
          price +
          ", " +
          seconds +
          "s): " +
          outcomes
            .map(
              ({ name, paid, time, balance, order }) =>
                name +
                " " +
                (time === null ? "missed" : time.toFixed(2) + "s") +
                "/" +
                balance +
                " (paid " +
                paid +
                ", " +
                order.join(" > ") +
                ")",
            )
            .join("; ") +
          ".",
      );
    }
  }

  function missOnPurpose(state) {
    for (let wait = 0; wait < 330; wait++) {
      const probe = cloneChamber(state);
      rules.advance(probe);
      until(probe, () => probe.phase !== "out");
      if (probe.event?.kind === "miss") {
        assert.ok(rules.advance(state));
        until(state, () => state.phase !== "out");
        assert.equal(state.event.kind, "miss");
        until(state, () => state.phase === "swing");
        return;
      }
      rules.tick(state);
    }
    assert.fail("A full swing should include an angle for an empty cast");
  }

  function planDelivery(state, allowed) {
    const aim = cloneChamber(state);
    let fastest;
    for (let wait = 0; wait < 330 && aim.phase === "swing"; wait++) {
      const probe = cloneChamber(aim);
      rules.advance(probe);
      until(probe, () => probe.phase !== "out");
      if (probe.held && allowed(probe.held)) {
        until(probe, () => probe.phase !== "back");
        if (
          probe.event.kind === "bank" &&
          (!fastest || probe.ticks < fastest.tick)
        )
          fastest = { wait, tick: probe.ticks };
      }
      rules.tick(aim);
    }
    return fastest;
  }

  function aimDelivery(state, { wait }) {
    for (let tick = 0; tick < wait; tick++) rules.tick(state);
    assert.ok(rules.advance(state));
  }

  function bankDelivery(state, plan) {
    aimDelivery(state, plan);
    until(state, () => state.phase === "swing");
    assert.equal(state.ticks, plan.tick);
    return state.event.amount;
  }

  function bankFastest(state, allowed) {
    const plan = planDelivery(state, allowed);
    assert.ok(
      plan,
      "The next delivery should be reachable before the deadline",
    );
    return bankDelivery(state, plan);
  }

  {
    function fork(state) {
      return {
        ...cloneChamber(state),
        stock: { ...state.stock },
        effects: { ...state.effects },
      };
    }
    for (const [variant, roll] of [0, 0.4, 0.8].entries()) {
      let draws = 0;
      const prefix = rules.create(() => (draws++ < 7 ? roll : 0));
      for (let chamber = 0; chamber < 7; chamber++) {
        assert.ok(rules.advance(prefix));
        mine(prefix, { stopAtGoal: true, hesitation: 100 });
        until(prefix, () => !rules.playing(prefix));
        assert.equal(prefix.phase, "cleared");
        assert.ok(rules.advance(prefix));
        if (chamber < 6) assert.ok(rules.advance(prefix));
      }
      assert.equal(prefix.intel.name, "deep");
      const quickX = [530, 518, 480][variant];
      const heavyX = [481, 92, 466][variant];
      const quick = ({ material, x }) => material === "violet" && x === quickX;
      const heavy = ({ material, x }) => material === "cluster" && x === heavyX;
      const runs = ["quota", "extra", "oil"].map((strategy) => {
        const state = fork(prefix);
        if (strategy === "oil") assert.ok(rules.buy(state, "oil"));
        const paid = state.spent;
        assert.ok(rules.advance(state));
        assert.equal(state.opening + paid, prefix.balance);
        assert.ok(rules.advance(state));
        while (state.balance < state.goal - 245) {
          const deliveries = mine(state, {
            allowed: (item) => !quick(item) && !heavy(item),
            limit: 1,
            hesitation: 120,
          });
          if (!deliveries.length) break;
        }
        if (state.balance < state.goal)
          assert.equal(bankFastest(state, quick), 245);
        assert.ok(state.balance >= state.goal);
        const atQuota = state.balance;
        let haul = null;
        if (strategy !== "quota") {
          const plan = planDelivery(state, heavy);
          assert.ok(plan, "The exposed deep seam should offer a closing haul");
          haul = (plan.tick - state.ticks - plan.wait) * rules.stepTime;
          assert.equal(bankDelivery(state, plan), 440);
          if (strategy === "oil") {
            const another = planDelivery(state, ({ value }) => value >= 155);
            if (another) bankDelivery(state, another);
          }
        }
        until(state, () => !rules.playing(state));
        assert.equal(state.phase, "cleared");
        const closing = state.result.balance;
        assert.equal(closing, state.opening + state.result.gained);
        assert.ok(rules.advance(state));
        assert.equal(state.nextGoal, 13120);
        assert.ok(rules.advance(state));
        assert.equal(state.opening, closing);
        assert.equal(state.goal, 13120);
        const gap = state.goal - state.opening;
        assert.ok(rules.advance(state));
        let strokes = 0;
        let lastShot;
        while (state.balance < state.goal) {
          lastShot = fork(state);
          assert.equal(mine(state, { limit: 1, hesitation: 120 }).length, 1);
          strokes++;
        }
        const goalTime = state.ticks * rules.stepTime;
        until(state, () => !rules.playing(state));
        assert.equal(state.phase, "won");
        assert.equal(state.result.opening, closing);
        const late = [];
        assert.ok(lastShot, "The finale should still require mining");
        for (const seconds of [8, 7, 6, 5]) {
          const remaining = seconds * rules.ticksPerSecond;
          if (lastShot.remaining < remaining) continue;
          const trial = fork(lastShot);
          until(trial, () => trial.remaining === remaining);
          const amountNeeded = trial.goal - trial.balance;
          function tryOneCast(position) {
            const plan = planDelivery(
              position,
              ({ value }) => value >= amountNeeded,
            );
            if (plan) bankDelivery(position, plan);
            until(position, () => !rules.playing(position));
            assert.equal(position.result.success, Boolean(plan));
            assert.equal(position.result.opening, closing);
            return Boolean(plan);
          }
          const direct = tryOneCast(fork(trial));
          missOnPurpose(trial);
          const recovered = tryOneCast(trial);
          late.push([seconds, direct, recovered]);
        }
        return {
          strategy,
          paid,
          atQuota,
          closing,
          haul,
          gap,
          strokes,
          goalTime,
          late,
        };
      });
      const [quota, extra, oil] = runs;
      assert.equal(quota.closing, extra.atQuota);
      assert.equal(quota.gap - extra.gap, 440);
      assert.equal(oil.paid, 157);
      assert.ok(oil.haul < extra.haul);
      for (const {
        strategy,
        paid,
        closing,
        gap,
        strokes,
        goalTime,
        late,
      } of runs) {
        assert.ok(
          late.length,
          "The last delivery should have a real late-clock checkpoint",
        );
        console.log(
          "Mine Survey real transition " +
            (variant + 1) +
            " " +
            strategy +
            ": paid " +
            paid +
            ", chamber 8 closes " +
            closing +
            ", finale gap " +
            gap +
            ", goal " +
            goalTime.toFixed(2) +
            "s/" +
            strokes +
            " casts; last catch clean/miss " +
            late
              .map(
                ([seconds, direct, recovered]) =>
                  seconds + "s " + Number(direct) + "/" + Number(recovered),
              )
              .join(", ") +
            ".",
        );
      }
    }
  }

  {
    const amber = ({ material, x }) => material === "cluster" && x === 467;
    function catchProbe(aim, withoutCarts = false) {
      const probe = cloneChamber(aim);
      if (withoutCarts)
        probe.deposits = probe.deposits.filter(({ travel }) => !travel);
      assert.ok(rules.advance(probe));
      until(probe, () => probe.phase !== "out");
      return probe.held;
    }
    function startCrossing(choice, priceRoll) {
      const state = middleSample(choice === "keep" ? 0.9 : 0, null);
      state.layouts[6] = 2;
      for (const [type, limit] of [
        ["stone", 1],
        ["geode", 2],
        ["jade", 1],
        ["violet", 2],
      ])
        assert.equal(
          mine(state, { allowed: ({ material }) => material === type, limit })
            .length,
          limit,
        );
      until(state, () => !rules.playing(state));
      assert.equal(state.balance, 7157);
      state.random = () => priceRoll;
      assert.ok(rules.advance(state));
      assert.equal(state.intel.cartReleaseLane, "right");
      const quote = rules.purchaseQuote(state, "release");
      const offer = quote.price;
      assert.equal(quote.nextShortfall, state.nextGoal - state.balance + offer);
      if (choice === "buy") assert.ok(rules.buy(state, "release"));
      const paid = state.spent;
      state.random = () => 0;
      assert.ok(rules.advance(state));
      assert.equal(state.opening, 7157 - paid);
      assert.equal(state.stock.release, Number(choice !== "skip"));
      assert.ok(rules.advance(state));
      for (const [type, x, limit] of [
        ["amber", null, 2],
        ["stone", 309, 1],
        ["cluster", 169, 1],
        ["violet", 321, 1],
        ["jade", 90, 1],
      ])
        assert.equal(
          mine(state, {
            allowed: (item) =>
              item.material === type && (x === null || item.x === x),
            limit,
          }).length,
          limit,
        );
      assert.equal(state.balance + paid, 8209);
      until(state, () => state.ticks === 2595);
      assert.equal(catchProbe(state)?.center, 292);
      assert.ok(amber(catchProbe(state, true)));
      return { state, offer, paid };
    }

    for (const [roll, price] of [
      [0, 89],
      [0.5, 105],
      [0.9, 126],
    ]) {
      for (const seconds of [4.6, 5.2]) {
        const results = ["keep", "buy", "skip"].map((choice) => {
          const { state, offer, paid } = startCrossing(choice, roll);
          assert.equal(offer, price);
          const opening = state.balance;
          state.remaining = Math.round(seconds * rules.ticksPerSecond);
          const start = state.ticks;
          assert.ok(rules.advance(state));
          until(state, () => state.phase !== "out");
          assert.equal(state.held?.center, 292);
          assert.equal(rules.release(state), choice !== "skip");
          until(state, () => state.phase === "swing");
          assert.equal(state.balance - opening, choice === "skip" ? 235 : 0);
          assert.equal(state.stock.release, 0);
          const plan = planDelivery(state, amber);
          let time = null;
          if (plan) {
            if (choice !== "skip") {
              const wait = cloneChamber(state);
              let blocked = false;
              while (!blocked && wait.ticks < state.ticks + plan.wait) {
                const hit = catchProbe(wait);
                if (
                  hit?.center === 445 &&
                  Math.abs(
                    wait.angle -
                      Math.atan2(467 - wait.origin.x, 340 - wait.origin.y),
                  ) < 0.11
                ) {
                  const clear = catchProbe(wait, true);
                  blocked = Boolean(clear && amber(clear));
                }
                rules.tick(wait);
              }
              assert.ok(
                blocked,
                "The second cart must block the amber before the next opening",
              );
            }
            assert.equal(bankDelivery(state, plan), 440);
            time = (state.ticks - start) * rules.stepTime;
          }
          until(state, () => !rules.playing(state));
          const outcome = {
            paid,
            time,
            balance: state.result.balance,
            success: state.result.success,
          };
          if (outcome.success) {
            assert.ok(rules.advance(state));
            assert.ok(rules.advance(state));
            assert.equal(state.opening, outcome.balance);
          }
          return outcome;
        });
        const [keep, buy, skip] = results;
        assert.ok(keep.success);
        assert.equal(keep.balance - buy.balance, price);
        assert.equal(buy.paid, price);
        assert.equal(buy.success, price <= 105);
        assert.equal(skip.success, seconds === 5.2);
        assert.ok(
          skip.success
            ? skip.balance > keep.balance
            : skip.balance < keep.balance,
        );
        console.log(
          "Mine Survey cart pin (" +
            price +
            ", " +
            seconds +
            "s): " +
            results
              .map(
                ({ time, balance, success }, index) =>
                  ["keep", "buy", "skip"][index] +
                  " " +
                  (time === null ? "no amber" : time.toFixed(2) + "s") +
                  "/" +
                  balance +
                  (success ? " cleared" : " missed"),
              )
              .join("; ") +
            ".",
        );
      }
    }
  }

  for (const [layout, roll] of [0, 0.4, 0.8].entries()) {
    for (const gap of [245, 340, 440, 480, 503]) {
      const opening = 13120 - gap;
      const ready = reachFinale(roll, 0, opening);
      assert.equal(ready.goal, 13120);
      assert.equal(ready.opening, opening);
      function route(kind, miss, verifiedLane) {
        const state = cloneChamber(ready);
        state.remaining = 16 * rules.ticksPerSecond;
        if (miss) {
          missOnPurpose(state);
          assert.equal(state.balance, opening);
          assert.equal(state.deposits.length, ready.deposits.length);
        }
        const first = finaleOpener(state, kind, verifiedLane);
        const deliveries = [first.amount];
        if (kind === "window" && state.balance < state.goal)
          deliveries.push(
            bankFastest(state, ({ material }) => material === "violet"),
          );
        if (state.balance < state.goal)
          deliveries.push(
            bankFastest(
              state,
              ({ value }) => value >= state.goal - state.balance,
            ),
          );
        assert.ok(state.remaining > 0);
        const result = {
          time: state.ticks * rules.stepTime,
          balance: state.balance,
          deliveries,
          lane: first.lane,
        };
        until(state, () => !rules.playing(state));
        assert.equal(state.phase, "won");
        assert.equal(state.result.opening, opening);
        return result;
      }
      const window = route("window", false);
      const deep = route("deep", false);
      const windowMiss = route("window", true, window.lane);
      const deepMiss = route("deep", true);
      if (gap === 245)
        assert.ok(
          window.time < deep.time,
          "A single quick catch should take less time",
        );
      if (gap === 440)
        assert.ok(
          deep.time < window.time,
          "One loaded heavy catch should reach 440 sooner",
        );
      assert.equal(
        window.deliveries.length,
        gap === 245 ? 1 : gap > 490 ? 3 : 2,
      );
      assert.equal(deep.deliveries.length, gap > 440 ? 2 : 1);
      const format = ({ time, balance, deliveries }) =>
        time.toFixed(2) + "s/" + balance + " [" + deliveries.join("+") + "]";
      console.log(
        "Mine Survey matched finale " +
          (layout + 1) +
          ", opening " +
          opening +
          " (goal time/balance): window " +
          format(window) +
          ", deep " +
          format(deep) +
          "; after a miss window " +
          format(windowMiss) +
          ", deep " +
          format(deepMiss) +
          ".",
      );
    }
  }

  {
    const missedCases = [];
    const heavyMisses = [];
    const cartCases = [];
    const rockCases = [];
    const time = ({ time }) =>
      time === null ? "missed" : time.toFixed(2) + "s";

    function findRockCatch(state) {
      const aim = cloneChamber(state);
      for (let wait = 0; wait < 330 && aim.phase === "swing"; wait++) {
        const probe = cloneChamber(aim);
        assert.ok(rules.advance(probe));
        until(probe, () => probe.phase !== "out");
        if (probe.held?.material === "stone") return { wait };
        rules.tick(aim);
      }
      return null;
    }

    for (const [variant, roll] of [0, 0.4, 0.8].entries()) {
      const finale = reachFinale(roll, 0, 13120 - 245);
      const heavyFinale = reachFinale(roll, 0, 13120 - 440);
      for (const seconds of [8, 7, 6, 5]) {
        until(
          finale,
          () => finale.remaining === seconds * rules.ticksPerSecond,
        );
        until(
          heavyFinale,
          () => heavyFinale.remaining === seconds * rules.ticksPerSecond,
        );
        const initial = finale.ticks;
        const canFinish = (state) =>
          planDelivery(
            state,
            ({ value }) => value >= state.goal - state.balance,
          );
        function finish(state) {
          const plan = canFinish(state);
          if (plan) bankDelivery(state, plan);
          const time = plan ? (state.ticks - initial) * rules.stepTime : null;
          until(state, () => !rules.playing(state));
          assert.equal(state.result.success, Boolean(plan));
          assert.equal(state.result.opening, state.opening);
          return { time, balance: state.result.balance };
        }
        const late = finish(cloneChamber(finale));
        const missed = cloneChamber(finale);
        missOnPurpose(missed);
        assert.equal(missed.balance, finale.balance);
        const recovered = finish(missed);
        missedCases.push(recovered);
        const loaded = finish(cloneChamber(heavyFinale));
        const missedHeavy = cloneChamber(heavyFinale);
        missOnPurpose(missedHeavy);
        const recoveredHeavy = finish(missedHeavy);
        heavyMisses.push(recoveredHeavy);

        const bad = cloneChamber(finale);
        const cartPlan = planDelivery(
          bad,
          ({ material }) => material === "cart",
        );
        let fallback = "";
        if (cartPlan) {
          aimDelivery(bad, cartPlan);
          until(bad, () => bad.phase !== "out");
          assert.equal(bad.held?.material, "cart");
          const reel = cloneChamber(bad);
          bad.stock = { ...bad.stock, release: 1 };
          assert.ok(rules.release(bad));
          until(bad, () => bad.phase === "swing");
          until(reel, () => reel.phase === "swing");
          assert.equal(bad.balance, finale.balance);
          assert.equal(reel.balance - bad.balance, 235);
          const dropped = finish(bad);
          const collected = finish(reel);
          cartCases.push([dropped, collected]);
          const format = (outcome) => time(outcome) + "/" + outcome.balance;
          fallback =
            ", cart drop " +
            format(dropped) +
            ", keep cart " +
            format(collected);
        }

        const rock = cloneChamber(finale);
        const rockPlan = findRockCatch(rock);
        if (rockPlan) {
          aimDelivery(rock, rockPlan);
          until(rock, () => rock.phase !== "out");
          assert.equal(rock.held?.material, "stone");
          const reel = cloneChamber(rock);
          rock.stock = { ...rock.stock, release: 1 };
          assert.ok(rules.release(rock));
          until(rock, () => rock.phase !== "back");
          until(reel, () => reel.phase !== "back");
          assert.equal(rock.balance, finale.balance);
          const dropped = finish(rock);
          const collected = finish(reel);
          rockCases.push([dropped, collected]);
          fallback +=
            ", rock drop " + time(dropped) + ", keep rock " + time(collected);
        }

        const plan = canFinish(finale);
        assert.ok(plan, "This late snapshot should have one winning delivery");
        for (const spare of [0, 1]) {
          const edge = cloneChamber(finale);
          edge.remaining = plan.tick - initial + spare;
          aimDelivery(edge, plan);
          until(edge, () => !rules.playing(edge));
          assert.equal(edge.result.success, spare === 1);
          assert.equal(edge.result.balance > edge.opening, spare === 1);
        }
        console.log(
          "Mine Survey late vault " +
            (variant + 1) +
            "/" +
            seconds +
            "s: first " +
            time(late) +
            ", after empty " +
            time(recovered) +
            fallback +
            ", in one catch at 440 " +
            time(loaded) +
            ", after empty " +
            time(recoveredHeavy) +
            "; checked banking one tick before expiry.",
        );
      }
    }
    assert.ok(missedCases.every(({ time }) => time !== null));
    assert.ok(heavyMisses.some(({ time }) => time !== null));
    assert.ok(heavyMisses.some(({ time }) => time === null));
    assert.ok(
      cartCases.some(
        ([drop, keep]) =>
          drop.time !== null && (keep.time === null || drop.time < keep.time),
      ),
    );
    assert.ok(
      rockCases.some(
        ([drop, keep]) =>
          drop.time !== null && (keep.time === null || drop.time < keep.time),
      ),
    );
  }

  function hasCartWindow(state) {
    const moving = cloneChamber(state);
    const lanes = moving.deposits
      .filter(({ material }) => material === "cluster" || material === "violet")
      .map((target) => ({
        target,
        angle: Math.atan2(target.x - state.origin.x, target.y - state.origin.y),
        blocked: false,
        open: false,
      }));
    for (let i = 0; i < 130; i++) {
      for (const lane of lanes) {
        const probe = cloneChamber(moving);
        probe.angle = lane.angle;
        rules.advance(probe);
        until(probe, () => probe.phase !== "out");
        const hit = probe.held;
        if (hit?.material === "cart") lane.blocked = true;
        if (
          hit?.material === lane.target.material &&
          hit.x === lane.target.x &&
          hit.y === lane.target.y
        )
          lane.open = true;
        if (lane.blocked && lane.open) return true;
      }
      for (let tick = 0; tick < 10; tick++) rules.tick(moving);
    }
    return false;
  }

  const times = [55, 55, 43, 41, 40, 40, 36, 38, 42];
  const fingerprints = times.map(() => new Set());
  const inventories = times.map(() => new Set());
  const audit = [];
  const purchases = [];
  for (const [variant, roll] of [0, 0.4, 0.8].entries()) {
    let calls = 0;
    const state = rules.create(() => (calls++ < 7 ? roll : 0));
    let carryIn = 0;
    let withOrder = null;
    for (let chamber = 0; chamber < rules.chamberCount; chamber++) {
      assert.equal(state.chamber, chamber);
      assert.equal(state.opening, carryIn);
      assert.equal(state.layouts[chamber], chamber < 2 ? 0 : variant);
      const tunedClock =
        (chamber === 2 && variant !== 0) || (chamber === 7 && variant === 1);
      const seconds = tunedClock ? 41 : times[chamber];
      assert.equal(state.remaining, seconds * rules.ticksPerSecond);
      assert.deepEqual(
        { ...state.effects },
        { oil: 0, assay: 0, reserve: 0, core: 0 },
      );
      const fingerprint = JSON.stringify([
        state.origin.x,
        state.deposits.map(({ material, center, y, travel, pace }) => [
          material,
          center,
          y,
          travel,
          pace,
        ]),
      ]);
      if (chamber < 2 && variant !== 0) {
        assert.ok(
          fingerprints[chamber].has(fingerprint),
          "Tutorial layouts must stay fixed",
        );
        reachShop(state, openCoreShop);
      } else {
        fingerprints[chamber].add(fingerprint);
        inventories[chamber].add(
          state.deposits
            .map(({ material }) => material)
            .sort()
            .join(","),
        );
        assert.ok(
          state.deposits.every(
            (item) => item.material !== "geode" || item.value === 110,
          ),
        );
        if (withOrder)
          assert.equal(
            JSON.stringify(withOrder.deposits),
            JSON.stringify(state.deposits),
          );
        assert.ok(rules.advance(state));
        if (chamber === 6)
          assert.ok(
            hasCartWindow(state),
            "Each crossing layout needs a timed route to valuable ore",
          );
        const mistake = cloneChamber(state);
        const skilled = mine(state, { stopAtGoal: true });
        const skilledSpare = state.remaining * rules.stepTime;
        until(state, () => !rules.playing(state));
        const message = [
          state.name,
          variant + 1,
          state.result.balance,
          state.goal,
        ].join(" / ");
        assert.equal(state.result.success, true, message);
        if (chamber === 4) {
          const shallowValue = mistake.deposits
            .filter(({ y }) => y <= 230)
            .reduce((sum, item) => sum + item.value, 0);
          assert.ok(
            carryIn + shallowValue < state.goal,
            "Shallow ore alone must fall short",
          );
          assert.ok(
            skilled.some(
              (material) =>
                material === "cluster" ||
                material === "cart" ||
                material === "stone",
            ),
          );
        }
        missOnPurpose(mistake);
        const wrong = mine(mistake, {
          allowed: ({ material }) => material === "stone",
          limit: 1,
        });
        assert.deepEqual(wrong, ["stone"], message);
        mine(mistake, { stopAtGoal: true, hesitation: 145 });
        const mistakeSpare = mistake.remaining * rules.stepTime;
        until(mistake, () => !rules.playing(mistake));
        assert.equal(
          mistake.result.success,
          true,
          message + " / recoverable mistake",
        );
        audit.push({ chamber: chamber + 1, skilledSpare, mistakeSpare });
        if (withOrder) {
          assert.equal(withOrder.chamber, chamber);
          assert.equal(withOrder.opening, carryIn - withOrder.paid);
          assert.equal(withOrder.effects.core, rules.coreLoads);
          rules.advance(withOrder);
          mine(withOrder, { stopAtGoal: true });
          until(withOrder, () => !rules.playing(withOrder));
          assert.equal(
            withOrder.result.balance,
            withOrder.opening + withOrder.gained,
          );
          purchases.push(withOrder.result.success);
        }
        if (state.phase === "cleared") openCoreShop(state);
      }
      if (state.phase === "shop") {
        // Audit the next layout with no surplus and no tools carried from this one.
        const intel = state.intel;
        carryIn = state.balance = state.goal;
        if (state.chamber > 0 || variant === 0) {
          withOrder = { ...state, stock: { ...state.stock } };
          const price = state.offers.find(({ id }) => id === "core").price;
          assert.ok(rules.buy(withOrder, "core"));
          rules.advance(withOrder);
          withOrder.paid = price;
        }
        rules.advance(state);
        const rocks = state.deposits.filter(
          ({ material }) => material === "stone",
        );
        assert.equal(intel.name, state.name);
        assert.equal(intel.rocks, rocks.length);
        assert.equal(intel.shallow, rocks.filter(({ y }) => y <= 230).length);
        assert.equal(
          intel.carts,
          state.deposits.filter(({ material }) => material === "cart").length,
        );
        assert.equal(
          intel.deep,
          state.deposits.filter(
            ({ material, y }) =>
              y >= 280 && (material === "cluster" || material === "violet"),
          ).length,
        );
      }
    }
  }
  assert.deepEqual(
    fingerprints.map((set) => set.size),
    [1, 1, 3, 3, 3, 3, 3, 3, 3],
  );
  assert.equal(audit.length, 23);
  assert.equal(purchases.length, 22);
  const purchaseWins = purchases.filter(Boolean).length;
  assert.ok(
    purchaseWins >= 20,
    "An affordable order should keep most skilled routes viable",
  );
  console.log(
    "Mine Survey purchases: " +
      purchaseWins +
      "/22 layouts cleared after buying a core order at its standard price.",
  );
  const tuned = audit.filter(({ chamber }) => [3, 4, 5, 7].includes(chamber));
  assert.equal(tuned.length, 12);
  assert.ok(
    tuned.every(
      ({ skilledSpare, mistakeSpare }) =>
        skilledSpare < 36 && mistakeSpare < skilledSpare && mistakeSpare < 27,
    ),
  );
  function comparePressure(layout, chapter) {
    let rolls = 0;
    const state = rules.create(() => (rolls++ < 7 ? layout : 0));
    for (let current = 1; current < chapter; current++) {
      reachShop(state);
      rules.advance(state);
    }
    rules.advance(state);
    missOnPurpose(state);
    missOnPurpose(state);
    assert.deepEqual(
      mine(state, {
        allowed: ({ material }) => material === "stone",
        limit: 1,
      }),
      ["stone"],
    );
    mine(state, { stopAtGoal: true, hesitation: 215 });
    assert.ok(
      state.balance >= state.goal,
      "The same cautious route should still reach its target",
    );
    return state.remaining * rules.stepTime;
  }
  const galleryMargins = [0, 0.4, 0.8].map((layout) =>
    comparePressure(layout, 3),
  );
  const terraceMargins = [0, 0.4, 0.8].map((layout) =>
    comparePressure(layout, 5),
  );
  assert.ok(Math.max(...galleryMargins) - Math.min(...galleryMargins) < 4.5);
  assert.ok(terraceMargins.every((seconds) => seconds < 14));
  console.log(
    "Mine Survey heavier mistake route, spare seconds: gallery " +
      galleryMargins.map((time) => time.toFixed(1)).join(", ") +
      "; terraces " +
      terraceMargins.map((time) => time.toFixed(1)).join(", ") +
      ".",
  );
  function range(key) {
    const values = tuned.map((entry) => entry[key]);
    return [Math.min(...values), Math.max(...values)]
      .map((value) => value.toFixed(1))
      .join("–");
  }
  console.log(
    "Mine Survey timing: 23 skilled routes and 23 recoverable mistake routes; tuned chambers spare " +
      range("skilledSpare") +
      " s skilled, " +
      range("mistakeSpare") +
      " s after mistakes.",
  );
  assert.deepEqual(
    inventories.map((set) => set.size),
    [1, 1, 3, 3, 3, 3, 3, 3, 3],
  );

  for (const route of ["light", "heavy"]) {
    const tutorial = rules.create();
    rules.advance(tutorial);
    const weight = route === "heavy";
    const catches = mine(tutorial, {
      allowed: ({ material }) =>
        weight
          ? ["amber", "cluster", "violet"].includes(material)
          : material !== "stone" && material !== "cluster",
      stopAtGoal: true,
    });
    assert.ok(tutorial.balance >= tutorial.goal, route);
    if (weight)
      assert.ok(
        catches.includes("cluster"),
        "The heavy route should use a heavy cluster",
      );
  }

  function measureDeepCast(material, usePin = false) {
    const state = rules.create();
    const deposit = state.deposits.find((item) => item.material === material);
    state.deposits = [{ ...deposit, x: state.origin.x, y: 380 }];
    rules.advance(state);
    state.angle = 0;
    rules.advance(state);
    until(state, () => state.phase === "back");
    assert.equal(state.held.material, material);
    if (usePin) {
      state.stock.release = 1;
      assert.ok(rules.release(state));
    }
    until(state, () => state.phase === "swing");
    if (usePin) assert.equal(state.gained, 0);
    return state.ticks;
  }
  function clawFixture(xOffset, moving = false, angle = 0, narrow = false) {
    const state = rules.create();
    const [sample] = state.deposits;
    const x = state.origin.x;
    const point = (distance, sideways) => ({
      x: x + distance * Math.sin(angle) + sideways * Math.cos(angle),
      y:
        state.origin.y +
        distance * Math.cos(angle) -
        sideways * Math.sin(angle),
    });
    const foreground = moving
      ? {
          ...sample,
          material: "cart",
          radius: 2,
          x: x - 26,
          y: 96,
          center: x,
          travel: 26,
          pace: Math.PI * rules.ticksPerSecond,
          offset: -Math.PI / 2,
        }
      : { ...sample, radius: 2, ...point(89, xOffset) };
    state.deposits = [
      foreground,
      { ...sample, material: "jade", ...point(164, 0) },
    ];
    if (narrow)
      state.deposits.push({ ...sample, radius: 2, ...point(110, -xOffset) });
    rules.advance(state);
    state.angle = angle;
    rules.advance(state);
    until(state, () => state.phase === "back");
    return state;
  }
  for (const side of [-1, 1]) {
    const graze = clawFixture(9 * side);
    assert.equal(
      graze.held.material,
      "amber",
      "A prong catches an off-axis target",
    );
    assert.ok(graze.held.gripX * side > 6);
    assert.equal(graze.event.x, rules.tip(graze).x + graze.held.gripX);
    assert.equal(graze.event.y, rules.tip(graze).y + graze.held.gripY);
    assert.equal(graze.event.jawSide, side);
    assert.equal(graze.held.jawSide, side);
    assert.equal(
      clawFixture(14 * side).held.material,
      "jade",
      "A clear prong must pass in front of the next target",
    );
    assert.equal(
      clawFixture(8 * side, false, 1.03 * side).held.material,
      "amber",
    );
    assert.equal(
      clawFixture(14 * side, false, 1.03 * side, true).held.material,
      "jade",
    );
  }
  const crossing = clawFixture(0, true);
  assert.equal(crossing.held.material, "cart");
  assert.ok(
    Math.abs(crossing.held.dx) < 14,
    "A moving catch must preserve its contact position, not its end-of-tick position",
  );

  const tension = rules.create();
  const centeredRock = tension.deposits.find(
    ({ material }) => material === "stone",
  );
  tension.deposits = [{ ...centeredRock, x: tension.origin.x, y: 290 }];
  rules.advance(tension);
  tension.angle = 0;
  rules.advance(tension);
  until(tension, () => tension.phase === "back");
  const startLength = tension.length;
  until(tension, () => tension.ticks - tension.held.caughtAt === 6);
  assert.equal(tension.length, startLength);
  rules.tick(tension);
  assert.ok(tension.length < startLength);
  assert.ok(rules.loadTension(tension) > 0 && rules.loadTension(tension) < 1);
  until(tension, () => rules.loadTension(tension) === 1);
  const steady = tension.length;
  rules.tick(tension);
  assert.ok(
    Math.abs(
      steady - tension.length - centeredRock.reelSpeed / rules.ticksPerSecond,
    ) < 1e-9,
  );
  for (const [material, ticks] of [
    ["violet", 164],
    ["cluster", 454],
    ["stone", 652],
  ]) {
    assert.equal(measureDeepCast(material), ticks, material);
  }
  assert.equal(measureDeepCast("stone", true), 132);

  const poor = reachFinale();
  until(poor, () => poor.remaining === 24 * rules.ticksPerSecond);
  const better = {
    ...poor,
    deposits: poor.deposits.map((item) => ({ ...item })),
  };
  mine(better, { stopAtGoal: true });
  until(better, () => !rules.playing(better));
  assert.equal(better.phase, "won");

  const rocks = mine(poor, { allowed: ({ material }) => material === "stone" });
  assert.deepEqual(rocks, ["stone", "stone"]);
  assert.equal(poor.gained, 44);
  mine(poor, { stopAtGoal: true });
  until(poor, () => !rules.playing(poor));
  assert.equal(poor.phase, "lost");

  for (const [roll, tier, expectedOffers] of [
    [0, 0.85, ["release", "oil", "assay"]],
    [0.5, 1, ["release", "reserve", "assay"]],
    [0.9, 1.2, ["release", "core", "reserve"]],
  ]) {
    const stock = rules.create(() => roll);
    reachShop(stock);
    const prices = {
      release: 85,
      oil: 155,
      assay: 130,
      reserve: 175,
      core: 145,
    };
    assert.deepEqual(
      Array.from(stock.offers, ({ id }) => id),
      expectedOffers,
    );
    assert.ok(
      stock.offers.every(
        ({ id, price }) => price === Math.round(prices[id] * tier),
      ),
    );
    const offers = JSON.stringify(stock.offers);
    const before = stock.balance;
    assert.ok(rules.buy(stock, "release"));
    assert.equal(stock.balance, before - stock.offers[0].price);
    rules.tick(stock);
    assert.equal(JSON.stringify(stock.offers), offers);
  }

  const supply = rules.create(() => 0);
  reachShop(supply);
  assert.equal(rules.buy(supply, "reserve"), false);
  assert.equal(rules.buy(supply, "oil"), true);
  assert.equal(rules.buy(supply, "oil"), false);
  for (let pin = 0; pin < 3; pin++)
    assert.equal(rules.buy(supply, "release"), true);
  assert.equal(rules.buy(supply, "release"), false);
  const coins = supply.balance;
  rules.advance(supply);
  assert.equal(supply.stock.oil, 0);
  assert.equal(supply.stock.release, 3);
  assert.equal(supply.effects.oil, 1);
  const stone = supply.deposits.find((item) => item.material === "stone");
  setupReel(supply, stone);
  const before = supply.length;
  rules.tick(supply);
  assert.ok(
    Math.abs(
      before - supply.length - (stone.reelSpeed * 1.55) / rules.ticksPerSecond,
    ) < 1e-9,
  );
  assert.equal(rules.release(supply), true);
  assert.equal(rules.release(supply), false);
  assert.equal(supply.stock.release, 2);
  const releaseTick = supply.ticks;
  const expectedReelTicks = Math.ceil(
    ((supply.length - 24) * rules.ticksPerSecond) / 540 - 1e-9,
  );
  until(supply, () => supply.phase === "swing");
  assert.equal(
    supply.ticks - releaseTick,
    expectedReelTicks,
    "Release feedback must preserve empty-reel duration",
  );
  assert.equal(supply.balance, coins);

  const powder = rules.create(() => 0.6);
  reachShop(powder);
  rules.advance(powder);
  reachShop(powder);
  powder.balance = 0;
  assert.equal(rules.buy(powder, "assay"), false);
  powder.balance = powder.goal;
  assert.ok(rules.buy(powder, "assay"));
  rules.advance(powder);
  const geode = powder.deposits.find((item) => item.material === "geode");
  assert.equal(geode.value, 195);
  setupReel(powder, geode);
  until(powder, () => powder.phase === "swing");
  assert.equal(powder.gained, 293);

  const timer = rules.create(() => 0.5);
  for (let chamber = 0; chamber < 2; chamber++) {
    reachShop(timer);
    rules.advance(timer);
  }
  reachShop(timer);
  assert.ok(rules.buy(timer, "reserve"));
  rules.advance(timer);
  assert.equal(timer.remaining / rules.ticksPerSecond, 50);
  reachShop(timer);
  rules.advance(timer);
  assert.equal(timer.remaining / rules.ticksPerSecond, 40);

  const order = rules.create(() => 0.9);
  reachShop(order);
  const receipt = order.offers.find(({ id }) => id === "core");
  assert.ok(receipt);
  const orderBalance = order.balance;
  assert.equal(rules.buy(order, "core"), true);
  assert.equal(rules.buy(order, "core"), false);
  assert.equal(order.balance, orderBalance - receipt.price);
  assert.equal(rules.buy(order, "release"), true);
  rules.advance(order);
  assert.equal(order.stock.core, 0);
  assert.equal(order.effects.core, 2);
  const rock = order.deposits.find(({ material }) => material === "stone");
  setupReel(order, rock);
  assert.equal(rules.release(order), true);
  until(order, () => order.phase === "swing");
  assert.equal(order.effects.core, 2);
  assert.equal(order.gained, 0);
  for (let delivered = 1; delivered <= 3; delivered++) {
    setupReel(order, rock);
    until(order, () => order.phase === "swing");
    const bonus = delivered <= 2 ? rules.coreReward : 0;
    assert.equal(order.event.amount, rock.value + bonus);
    assert.equal(order.event.bonus, bonus);
    assert.equal(order.effects.core, Math.max(0, 2 - delivered));
  }
  assert.equal(order.gained, rock.value * 3 + rules.coreReward * 2);
  order.balance = order.goal;
  order.remaining = 1;
  rules.tick(order);
  rules.advance(order);
  rules.advance(order);
  assert.equal(order.effects.core, 0);

  function galleryShop(roll) {
    let calls = 0;
    const state = rules.create(() => (calls++ < 7 ? roll : 0));
    reachShop(state);
    rules.advance(state);
    // The same posted price and lowest geode reward in both route comparisons.
    reachShop(state, openCoreShop);
    const offer = state.offers.find(({ id }) => id === "core");
    assert.equal(offer?.price, 145);
    return state;
  }

  const buyShallow = galleryShop(0);
  const skipShallow = galleryShop(0);
  assert.deepEqual(
    Array.from(
      buyShallow.intel.coreRoutes,
      ({ material, sector }) => material + "/" + sector,
    ),
    ["cluster/left", "violet/right"],
  );
  assert.ok(rules.buy(buyShallow, "core"));
  for (const route of [buyShallow, skipShallow]) {
    rules.advance(route);
    rules.advance(route);
  }
  const paidRocks = mine(buyShallow, {
    allowed: ({ material }) => material === "stone",
  });
  assert.deepEqual(paidRocks, ["stone", "stone"]);
  assert.equal(buyShallow.gained, 2 * (22 + rules.coreReward));
  const opened = mine(buyShallow, { stopAtGoal: true });
  assert.ok(opened.includes("cluster") && opened.includes("violet"));
  mine(skipShallow, { stopAtGoal: true });
  assert.ok(
    buyShallow.balance >= buyShallow.goal &&
      skipShallow.balance >= skipShallow.goal,
  );
  assert.ok(
    buyShallow.remaining > skipShallow.remaining,
    "The shallow order should buy a faster route to goal",
  );

  const buyDeep = galleryShop(0.8);
  const skipDeep = galleryShop(0.8);
  assert.equal(skipDeep.intel.shallow, 0);
  assert.equal(skipDeep.intel.coreRoutes.length, 0);
  assert.ok(rules.buy(buyDeep, "core"));
  for (const route of [buyDeep, skipDeep]) {
    rules.advance(route);
    rules.advance(route);
  }
  const openRoute = mine(skipDeep, { stopAtGoal: true });
  assert.ok(!openRoute.includes("stone"));
  assert.deepEqual(
    mine(buyDeep, { limit: openRoute.length }),
    openRoute,
    "Deep rocks must not displace the readily accessible route",
  );
  assert.ok(
    skipDeep.balance >= skipDeep.goal && buyDeep.balance < buyDeep.goal,
  );
  assert.equal(skipDeep.balance - buyDeep.balance, 145);
  assert.equal(buyDeep.effects.core, 2);

  function terraceOrderRun(
    layout,
    priceRoll,
    purchase,
    { hesitate = 215, chaseSecond = false } = {},
  ) {
    let calls = 0;
    const state = rules.create(() => (calls++ < 7 ? layout : 0));
    for (let chamber = 0; chamber < 4; chamber++) {
      reachShop(
        state,
        chamber === 3 ? (shop) => openCoreShop(shop, priceRoll) : rules.advance,
      );
      if (chamber < 3) rules.advance(state);
    }
    assert.equal(state.nextGoal, 5230);
    assert.equal(state.intel.shallow, 1);
    assert.equal(state.intel.rocks, 2);
    assert.equal(state.intel.coreRoutes.length, 1);
    const price = state.offers.find(({ id }) => id === "core").price;
    if (purchase) assert.ok(rules.buy(state, "core"));
    rules.advance(state);
    const startingTicks = state.remaining;
    rules.advance(state);
    assert.deepEqual(
      mine(state, {
        allowed: ({ material, y }) => material === "stone" && y <= 230,
        limit: 1,
      }),
      ["stone"],
    );
    assert.equal(state.event.bonus, purchase ? rules.coreReward : 0);
    if (chaseSecond)
      assert.deepEqual(
        mine(state, {
          allowed: ({ material }) => material === "stone",
          limit: 1,
        }),
        ["stone"],
      );
    const options = {
      allowed: ({ material }) => material !== "stone",
      hesitation: hesitate,
    };
    mine(state, { ...options, stopAtGoal: true });
    assert.ok(
      state.balance >= state.goal,
      "The compared route should reach the target",
    );
    const time = (startingTicks - state.remaining) * rules.stepTime;
    mine(state, options);
    until(state, () => !rules.playing(state));
    assert.equal(state.result.success, true);
    assert.equal(state.effects.core, purchase && !chaseSecond ? 1 : 0);
    return { price, time, balance: state.result.balance };
  }

  let highPriceDelay = 0;
  for (const layout of [0, 0.4, 0.8]) {
    for (const [priceRoll, price] of [
      [0, 132],
      [0.5, 155],
      [0.99, 186],
    ]) {
      const skip = terraceOrderRun(layout, priceRoll, false);
      const buy = terraceOrderRun(layout, priceRoll, true);
      assert.equal(buy.price, price);
      assert.equal(buy.balance - skip.balance, rules.coreReward - price);
      if (price < rules.coreReward) assert.ok(buy.time <= skip.time);
      else assert.ok(buy.time >= skip.time);
      if (price === 186)
        highPriceDelay = Math.max(highPriceDelay, buy.time - skip.time);
    }
  }
  assert.ok(
    highPriceDelay > 3,
    "An expensive order should cost an extra cast on at least one route",
  );
  const takeOne = terraceOrderRun(0, 0, true, { hesitate: 285 });
  const takeTwo = terraceOrderRun(0, 0, true, {
    hesitate: 285,
    chaseSecond: true,
  });
  assert.ok(
    takeOne.time < takeTwo.time && takeOne.balance > takeTwo.balance,
    "The deep second rock should cost both time and more valuable ore on the pressured route",
  );
  console.log(
    "Mine Survey core prices 132/155/186: one shipment changes ending cash by +18/-5/-36; high-price delay " +
      highPriceDelay.toFixed(1) +
      " s. The pressured one-rock route banks " +
      (takeOne.balance - takeTwo.balance) +
      " more than chasing the second rock.",
  );

  function crossingSetup(layout, purchase) {
    let draws = 0;
    const state = rules.create(() => (draws++ < 7 ? layout : 0));
    for (let chamber = 1; chamber < 7; chamber++) {
      reachShop(
        state,
        chamber === 6
          ? (shop) => {
              const random = shop.random;
              const rolls = [0.7, 0, 0.5, 0.5, 0.5];
              shop.random = () => rolls.shift() ?? random();
              rules.advance(shop);
              shop.random = random;
            }
          : rules.advance,
      );
      if (chamber === 6) {
        assert.ok(state.intel.carts > 0);
        assert.ok(
          state.intel.brakeRoutes.length > 0,
          "Crossing shop should identify a high-value lane interrupted by a cart",
        );
        assert.equal(state.offers.find(({ id }) => id === "brake")?.price, 145);
        if (purchase) {
          assert.ok(rules.buy(state, "brake"));
          assert.equal(rules.buy(state, "brake"), false);
        }
      }
      rules.advance(state);
    }
    return state;
  }

  function brakeProbe(state, clamp) {
    const probe = { ...cloneChamber(state), stock: { ...state.stock } };
    if (clamp) assert.ok(rules.brake(probe));
    assert.ok(rules.advance(probe));
    until(probe, () => probe.phase !== "out");
    return probe.held?.material;
  }

  const clamped = crossingSetup(0, true);
  assert.equal(
    rules.brake(clamped),
    false,
    "A ready chamber does not spend the clamp",
  );
  rules.advance(clamped);
  const unbraked = cloneChamber(clamped);
  rules.tick(unbraked);
  const carts = clamped.deposits.filter(({ travel }) => travel);
  const cartPositions = carts.map(({ x }) => x);
  const clock = clamped.remaining;
  assert.ok(rules.brake(clamped));
  assert.equal(rules.brake(clamped), false);
  const brakeTicks = rules.brakeSeconds * rules.ticksPerSecond;
  for (let tick = 0; tick < brakeTicks; tick++) rules.tick(clamped);
  assert.deepEqual(
    carts.map(({ x }) => x),
    cartPositions,
  );
  assert.equal(clamped.remaining, clock - brakeTicks);
  assert.equal(clamped.stock.brake, 0);
  rules.tick(clamped);
  assert.deepEqual(
    carts.map(({ x }) => x),
    unbraked.deposits.filter(({ travel }) => travel).map(({ x }) => x),
  );

  function waitForBrakeWindow(state) {
    const aim = cloneChamber(state);
    let fallback = null;
    let alternative = null;
    for (let wait = 0; wait <= 780; wait++) {
      if (wait >= 120 && wait % 3 === 0) {
        const hit = brakeProbe(aim, true);
        if (hit === "cluster" || hit === "violet") {
          if (brakeProbe(aim, false) === "cart") {
            const opening = { wait, hit, avoidedCart: true };
            if (hit === "cluster") return opening;
            alternative ??= opening;
          }
          fallback ??= { wait, hit, avoidedCart: false };
        }
      }
      rules.tick(aim);
    }
    return alternative ?? fallback;
  }

  let avoided = 0;
  const crossingResults = [];
  for (const roll of [0, 0.4, 0.8]) {
    const comparisons = {};
    for (const mode of ["skip", "early", "late"]) {
      const state = crossingSetup(roll, mode !== "skip");
      assert.equal(state.opening, 6760 - (mode === "skip" ? 0 : 145));
      rules.advance(state);
      if (mode === "early") assert.ok(rules.brake(state));
      if (mode === "late") {
        const window = waitForBrakeWindow(state);
        assert.ok(
          window,
          "This crossing should have a visible opening for late braking",
        );
        for (let tick = 0; tick < window.wait; tick++) rules.tick(state);
        assert.ok(rules.brake(state));
        assert.ok(rules.advance(state));
        until(state, () => state.phase !== "out");
        assert.equal(state.held?.material, window.hit);
        until(state, () => state.phase !== "back");
        avoided += Number(window.avoidedCart);
      }
      mine(state, { stopAtGoal: true, hesitation: 60 });
      assert.ok(
        state.balance >= state.goal,
        "Crossing route must reach quota: " + roll + " / " + mode,
      );
      const seconds = state.ticks * rules.stepTime;
      mine(state, { hesitation: 60 });
      until(state, () => !rules.playing(state));
      assert.equal(state.result.success, true);
      assert.equal(state.result.balance, state.opening + state.result.gained);
      comparisons[mode] = [seconds, state.result.balance];
    }
    crossingResults.push(comparisons);
    const label = Object.entries(comparisons)
      .map(
        ([mode, [seconds, balance]]) =>
          mode + " " + seconds.toFixed(1) + "s/" + balance,
      )
      .join(", ");
    console.log(
      "Mine Survey crossing " +
        crossingResults.length +
        " (target time/closing balance): " +
        label +
        ".",
    );
  }
  assert.ok(
    avoided > 0,
    "At least one late brake should open a shot that would otherwise catch a cart",
  );
  for (const roll of [0, 0.4, 0.8]) {
    const natural = crossingSetup(roll, true);
    const earlier = crossingSetup(roll, true);
    rules.advance(natural);
    rules.advance(earlier);
    assert.ok(rules.brake(earlier));
    let found = false;
    for (let tick = 0; tick < 1200; tick++) {
      if (
        tick >= 120 &&
        tick % 3 === 0 &&
        brakeProbe(natural, true) === "cluster" &&
        brakeProbe(natural, false) === "cart" &&
        brakeProbe(earlier, false) === "cart"
      ) {
        found = true;
        break;
      }
      rules.tick(natural);
      rules.tick(earlier);
    }
    assert.ok(
      found,
      "Every crossing needs a late window that an earlier clamp misses",
    );
    const late = { ...cloneChamber(natural), stock: { ...natural.stock } };
    assert.ok(rules.brake(late));
    const timed = cloneChamber(late);
    rules.advance(timed);
    until(timed, () => timed.phase === "back");
    until(timed, () => timed.phase === "swing");
    const budget = timed.ticks - natural.ticks + 1;
    const outcomes = {};
    const decisionTick = natural.ticks;
    for (const [choice, trial] of [
      ["skip", natural],
      ["early", earlier],
      ["late", late],
    ]) {
      trial.balance = trial.goal - (choice === "skip" ? 265 : 410);
      trial.gained = trial.balance - trial.opening;
      trial.remaining = budget;
      assert.ok(rules.advance(trial));
      until(trial, () => trial.phase !== "out");
      assert.equal(
        trial.held?.material,
        choice === "late" ? "cluster" : "cart",
      );
      until(trial, () => trial.phase !== "back");
      const time = (trial.ticks - decisionTick) * rules.stepTime;
      until(trial, () => !rules.playing(trial));
      outcomes[choice] = { time, balance: trial.result.balance };
      assert.equal(trial.result.success, choice === "late");
      assert.equal(
        trial.result.balance,
        trial.result.opening + trial.result.gained,
      );
    }
    assert.equal(
      outcomes.late.balance - outcomes.skip.balance,
      440 - 235 - 145,
    );
    console.log(
      "Mine Survey crossing deadline (" +
        (budget * rules.stepTime).toFixed(2) +
        "s): " +
        Object.entries(outcomes)
          .map(
            ([choice, result]) =>
              choice + " " + result.time.toFixed(2) + "s/" + result.balance,
          )
          .join(", ") +
        ".",
    );
  }

  const hurried = reachFinale();
  until(hurried, () => hurried.angle < -1.09);
  rules.advance(hurried);
  until(hurried, () => hurried.phase !== "out");
  assert.equal(hurried.event.kind, "miss");
  until(hurried, () => hurried.phase === "swing");
  assert.deepEqual(
    mine(hurried, {
      allowed: ({ material }) => material === "stone",
      limit: 1,
    }),
    ["stone"],
  );
  mine(hurried, { stopAtGoal: true, hesitation: 150 });
  const secondsLeft = hurried.remaining / rules.ticksPerSecond;
  until(hurried, () => !rules.playing(hurried));
  assert.equal(hurried.phase, "won");
  assert.ok(
    secondsLeft < 15,
    "A hesitant final-chamber route should feel the deadline",
  );

  console.log(
    "Mine Survey rules: prong hits, load buildup, single cast buffer, pressured finale, blocked routes and paired core purchases verified.",
  );
}

function testSession(app, context) {
  const { createCanvas } = require("@napi-rs/canvas");
  const attr = (element, name) => element.attributes.get(name);
  const document = new EventTarget();
  let callback;
  let now = 0;
  function dispatch(target, type, options) {
    const event = Object.assign(new Event(type, { cancelable: true }), options);
    Object.defineProperty(event, "timeStamp", { value: now });
    target.dispatchEvent(event);
  }

  const finger = {
    pointerType: "touch",
    pointerId: 1,
    isPrimary: true,
    clientX: 155,
    clientY: 240,
  };
  class Element extends EventTarget {
    attributes = new Map();
    children = [];
    dataset = {};
    textContent = "";
    hidden = false;
    constructor(tag) {
      super();
      this.tag = tag;
    }
    append(child) {
      this.children.push(child);
      child.parent = this;
    }
    contains(child) {
      return (
        this === child || this.children.some((item) => item.contains(child))
      );
    }
    focus() {
      document.activeElement = this;
    }
    setAttribute(name, value) {
      this.attributes.set(name, value);
    }
    remove() {
      this.parent.children = this.parent.children.filter(
        (element) => element !== this,
      );
    }
    fire(type, options) {
      dispatch(this, type, options);
    }
  }
  app.ui.native = {
    createElement(tag) {
      const element = new Element(tag);
      if (tag !== "canvas") return element;
      let bitmap;
      element.getContext = (kind) => {
        if (!bitmap) bitmap = createCanvas(element.width, element.height);
        const canvas = bitmap.getContext(kind);
        if (tag === "canvas") {
          const drawImage = canvas.drawImage.bind(canvas);
          canvas.drawImage = (source, ...args) =>
            drawImage(source.bitmap(), ...args);
          const rotate = canvas.rotate.bind(canvas);
          canvas.rotate = (angle) => {
            element.paintedAngle = -angle;
            element.paintedAt = now;
            rotate(angle);
          };
        }
        return canvas;
      };
      element.bitmap = () => bitmap;
      return element;
    },
    setGroup() {},
  };
  app.games.createPauseCover = (element) => (paused) => {
    element.hidden = !paused;
  };
  let restartPrompt;
  app.games.createRestartPrompt = (options) => {
    restartPrompt = options;
    return { open: () => options.onOpen() };
  };
  const window = new EventTarget();
  window.performance = { now: () => now };
  const tones = [];
  let audioClosed = false;
  const audioParam = {
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
  window.AudioContext = class {
    currentTime = 0;
    destination = {};
    async resume() {
      this.state = "running";
    }
    async close() {
      audioClosed = true;
    }
    createOscillator() {
      let pitch;
      return {
        frequency: {
          ...audioParam,
          setValueAtTime: (value) => (pitch = value),
        },
        connect: (node) => node,
        start: () => tones.push(pitch),
        stop() {},
      };
    }
    createGain() {
      return { gain: audioParam, connect() {} };
    }
  };
  window.requestAnimationFrame = (step) => {
    callback = step;
    return 1;
  };
  window.cancelAnimationFrame = () => (callback = null);
  Object.assign(context, { document, window });
  function frame(milliseconds) {
    const next = callback;
    assert.equal(typeof next, "function");
    callback = null;
    next((now += milliseconds));
  }
  const rules = app.games.mineSurveyRules;
  const create = rules.create;
  let state;
  rules.create = () => (state = create(() => 0.9));

  function verifyCadences() {
    function touchTap(canvas) {
      canvas.fire("pointerdown", finger);
      dispatch(window, "pointerup", finger);
      canvas.fire("click", finger);
    }

    const firstPress = 211;
    const model = create(() => 0);
    const initialTicks = Math.floor((firstPress * rules.ticksPerSecond) / 1000);
    const firstFraction = firstPress / 1000 - initialTicks * rules.stepTime;
    rules.advance(model);
    for (let tick = 0; tick < initialTicks; tick++) rules.tick(model);
    const angle = rules.aimPose(model, firstFraction).angle;
    const first = model.deposits.find(({ material }) => material === "amber");
    const second = model.deposits.find(({ material }) => material === "jade");
    const position = (distance, offset) => ({
      x: model.origin.x + distance * Math.sin(angle) + offset * Math.cos(angle),
      y: model.origin.y + distance * Math.cos(angle) - offset * Math.sin(angle),
    });
    const targets = [
      { ...first, radius: 3, ...position(92, 7) },
      { ...second, radius: 3, ...position(182, -7) },
    ];
    model.deposits = targets.map((item) => ({ ...item }));
    rules.advance(model, firstFraction);
    for (let step = 0; step < 150 && !rules.canQueueCast(model); step++)
      rules.tick(model);
    assert.ok(rules.canQueueCast(model));
    const bufferedPress = ((model.ticks + 0.25) * 1000) / rules.ticksPerSecond;

    const castOnly = {
      deposits: targets,
      inputs: [
        [firstPress, "ArrowDown"],
        [bufferedPress, "ArrowDown"],
      ],
    };
    const cart = {
      ...first,
      material: "cart",
      radius: 21,
      x: 510,
      y: 245,
      center: 510,
      travel: 38,
      pace: 1.17,
      offset: 0,
    };
    const equipmentModel = create(() => 0);
    equipmentModel.deposits = [...targets, cart].map((item) => ({ ...item }));
    equipmentModel.stock.release = equipmentModel.stock.brake = 1;
    const timeForInput = () =>
      ((equipmentModel.ticks + 0.25) * 1000) / rules.ticksPerSecond;
    rules.advance(equipmentModel);
    for (let tick = 0; tick < initialTicks; tick++) rules.tick(equipmentModel);
    rules.advance(equipmentModel, firstFraction);
    while (equipmentModel.phase === "out") rules.tick(equipmentModel);
    assert.equal(equipmentModel.held?.material, "amber");
    const releasePress = timeForInput();
    assert.ok(rules.release(equipmentModel));
    for (let tick = 0; tick < 15 && !rules.canQueueCast(equipmentModel); tick++)
      rules.tick(equipmentModel);
    const touchPress = timeForInput();
    assert.ok(rules.advance(equipmentModel));
    while (equipmentModel.phase !== "out") rules.tick(equipmentModel);
    for (let tick = 0; tick < 4; tick++) rules.tick(equipmentModel);
    const brakePress = timeForInput();
    const equipment = {
      deposits: [...targets, cart],
      stock: { release: 1, brake: 1 },
      inputs: [
        [firstPress, "ArrowDown"],
        [releasePress, "ArrowUp"],
        [touchPress, "touch"],
        [brakePress, "KeyB"],
      ],
      brakePress,
    };

    function replay(plan, rate, dropped = false) {
      now = 0;
      callback = null;
      const host = new Element("main");
      const abort = new AbortController();
      const session = app.games
        .get(id)
        .create({ container: host, signal: abort.signal });
      const root = host.children[0];
      const canvas = root.children[0].children[0];
      state.deposits = plan.deposits.map((item) => ({ ...item }));
      Object.assign(state.stock, plan.stock);
      if (plan.finale) {
        state.chamber = rules.chamberCount - 1;
        state.name = "vault";
        state.goal = 13120;
        state.nextGoal = undefined;
        state.balance = state.opening = state.goal - first.value;
        if (plan.remaining !== undefined) state.remaining = plan.remaining;
      }
      const trace = [];
      let previous = null;
      function record(operation) {
        return (trial, ...args) => {
          const result = operation(trial, ...args);
          const event = trial === state ? trial.event : null;
          if (event && event !== previous) {
            previous = event;
            trace.push([
              event.kind,
              trial.ticks,
              Number(trial.angle.toFixed(12)),
              event.material ?? event.mineral?.material,
              event.amount,
              event.jawSide,
            ]);
          }
          return result;
        };
      }
      const tick = rules.tick;
      const advance = rules.advance;
      const release = rules.release;
      const brake = rules.brake;
      rules.tick = record(tick);
      rules.advance = record(advance);
      rules.release = record(release);
      rules.brake = record(brake);
      try {
        touchTap(canvas);
        let frameIndex = 1;
        const driveTo = (end) => {
          for (
            let time = (frameIndex * 1000) / rate;
            time <= end;
            time = (++frameIndex * 1000) / rate
          ) {
            if (
              dropped &&
              ((time > 175 && time < 390) ||
                (plan.fold && Math.abs(time - plan.fold) < 55) ||
                (plan.handoff && Math.abs(time - plan.handoff) < 55) ||
                Math.abs(time - plan.brakePress) < 60)
            )
              continue;
            if (callback) frame(time - now);
          }
          now = end;
        };
        for (const [time, input] of plan.inputs) {
          driveTo(time);
          const previousPaint = canvas.paintedAngle;
          const paintedAt = canvas.paintedAt;
          const canAim = state.phase === "swing" && !state.queuedCast;
          if (input === "touch") touchTap(canvas);
          else if (input === "mouse") {
            const mouse = {
              ...finger,
              pointerType: "mouse",
              button: 0,
              detail: 1,
            };
            canvas.fire("pointerdown", mouse);
            assert.equal(state.phase, "out");
            canvas.fire("click", mouse);
          } else if (input === "swipe start") {
            canvas.fire("pointerdown", finger);
            assert.equal(state.phase, "swing");
          } else if (input === "swipe cancel") {
            dispatch(window, "pointermove", {
              ...finger,
              clientY: finger.clientY + 35,
            });
            dispatch(window, "pointerup", finger);
            assert.equal(state.phase, "swing");
          } else if (input === "too early") {
            root.fire("keydown", { code: "ArrowDown", repeat: false });
            assert.equal(state.queuedCast, false);
          } else root.fire("keydown", { code: input, repeat: false });
          if (canAim && state.phase === "out") {
            assert.ok(Math.abs(canvas.paintedAngle - state.angle) < 1e-12);
            const elapsed = (time - paintedAt) / 1000;
            assert.ok(
              Math.abs(previousPaint - state.angle) <= 1.65 * elapsed + 1e-12,
            );
          }
        }
        driveTo(plan.end ?? 2300);
        let hud;
        if (plan.finale) {
          if (callback) frame(0);
          const panel = root.children[1];
          const counters = panel.children.find(
            ({ className }) => className === "mine-survey-counters",
          );
          const [, gap, wallet] = counters.children;
          const status = panel.children.find(
            ({ className }) => className === "mine-survey-status",
          );
          hud = {
            phase: root.dataset.phase,
            balance: wallet.children[1].textContent,
            gap: gap.hidden ? null : gap.children[1].textContent,
            status: status.textContent,
          };
        }
        return {
          trace,
          balance: state.balance,
          cartTicks: state.cartTicks,
          cartPositions: Array.from(
            state.deposits.filter(({ travel }) => travel),
            ({ x }) => x,
          ),
          hud,
        };
      } finally {
        rules.tick = tick;
        rules.advance = advance;
        rules.release = release;
        rules.brake = brake;
        abort.abort();
        session.dispose();
      }
    }

    function checkPlan(plan) {
      const runs = [
        replay(plan, 30),
        replay(plan, 60),
        replay(plan, 120),
        replay(plan, 60, true),
      ];
      for (const [index, outcome] of runs.entries())
        assert.deepEqual(
          outcome,
          runs[2],
          "Fixed input replay must agree at " +
            ["30 FPS", "60 FPS", "120 FPS", "60 FPS with a dropped frame"][
              index
            ],
        );
      return runs[2];
    }
    const castResult = checkPlan(castOnly);
    assert.deepEqual(
      castResult.trace.map(([kind]) => kind),
      ["cast", "catch", "bank", "cast", "catch", "bank", "lost"],
    );
    assert.deepEqual(
      castResult.trace
        .filter(([kind]) => kind === "catch")
        .map((entry) => entry[3]),
      ["amber", "jade"],
    );
    assert.equal(castResult.balance, first.value + second.value);

    const queued = {
      ...model,
      deposits: model.deposits.map((item) => ({ ...item })),
    };
    assert.ok(rules.advance(queued));
    while (queued.phase === "back") rules.tick(queued);
    assert.equal(queued.event.kind, "bank");
    const bankTick = queued.ticks;
    const atTick = (tick) => (tick * 1000) / rules.ticksPerSecond;
    const handoff = checkPlan({
      ...castOnly,
      finale: true,
      handoff: atTick(bankTick),
      end: atTick(bankTick + 1.1),
    });
    assert.equal(handoff.hud.phase, "out");
    assert.equal(handoff.hud.balance, "13,120");
    assert.equal(handoff.hud.gap, "0");
    assert.match(handoff.hud.status, /banked.*bufferedCastOut$/);

    for (const spare of [0, 1]) {
      const remaining = bankTick + spare;
      const atDeadline = checkPlan({
        ...castOnly,
        inputs: [[firstPress, "ArrowDown"]],
        finale: true,
        remaining,
        handoff: atTick(bankTick),
        end: atTick(remaining + 1.1),
      });
      assert.equal(atDeadline.hud.phase, spare ? "won" : "lost");
      assert.equal(atDeadline.balance, spare ? 13120 : 13120 - first.value);
      assert.equal(atDeadline.hud.gap, null);
      assert.match(
        atDeadline.hud.status,
        spare ? /timeUp.*won$/ : /timeUp.*lost$/,
      );
      assert.doesNotMatch(atDeadline.hud.status, /banked|bufferedCastOut/);
    }

    const empty = create(() => 0);
    empty.deposits = [{ ...second, x: 540, y: 300 }];
    rules.advance(empty);
    for (let tick = 0; tick < initialTicks; tick++) rules.tick(empty);
    assert.ok(rules.advance(empty, firstFraction));
    while (empty.phase !== "swing") rules.tick(empty);
    const returned = checkPlan({
      deposits: empty.deposits,
      inputs: [[firstPress, "ArrowDown"]],
      finale: true,
      handoff: atTick(empty.ticks),
      end: atTick(empty.ticks + 1.1),
    });
    assert.equal(returned.hud.gap, String(first.value));
    assert.match(returned.hud.status, /emptyReturned$/);
    const toolsResult = checkPlan(equipment);
    assert.deepEqual(
      toolsResult.trace.map(([kind]) => kind),
      ["cast", "catch", "released", "cast", "brake", "catch", "bank"],
    );
    assert.equal(toolsResult.balance, second.value);
    assert.equal(toolsResult.trace[2][3], "amber");
    assert.equal(toolsResult.cartPositions.length, 1);

    for (const side of [-1, 1]) {
      const swing = create(() => 0);
      rules.advance(swing);
      const fold = (1.12 + 0.72 + (side < 0 ? 2 * 1.12 : 0)) / 1.65;
      const castAt = fold - side * rules.stepTime * 0.22;
      const steps = Math.floor(castAt / rules.stepTime);
      for (let tick = 0; tick < steps; tick++) rules.tick(swing);
      const fraction = castAt - steps * rules.stepTime;
      const { angle: lock, direction } = rules.aimPose(swing, fraction);
      assert.equal(direction, 1);
      assert.ok(Math.abs(lock - side * 1.12) < 0.005);
      const at = (mineral, distance, offset) => ({
        ...mineral,
        radius: 2.5,
        x: swing.origin.x + distance * Math.sin(lock) + offset * Math.cos(lock),
        y: swing.origin.y + distance * Math.cos(lock) - offset * Math.sin(lock),
      });
      const layout = [at(first, 92, 8 * side), at(second, 182, -8 * side)];
      swing.deposits = layout.map((item) => ({ ...item }));
      assert.ok(rules.advance(swing, fraction));
      for (let tick = 0; tick < 150 && !rules.canQueueCast(swing); tick++)
        rules.tick(swing);
      assert.ok(rules.canQueueCast(swing));
      const queueAt = swing.ticks * rules.stepTime;
      const outcome = checkPlan({
        deposits: layout,
        fold: fold * 1000,
        end: (queueAt + 1.8) * 1000,
        inputs: [
          [(castAt - 0.068) * 1000, "swipe start"],
          [(castAt - 0.035) * 1000, "swipe cancel"],
          [castAt * 1000, side === -1 ? "touch" : "mouse"],
          [(queueAt - rules.stepTime * 0.25) * 1000, "too early"],
          [(queueAt + rules.stepTime * 0.25) * 1000, "ArrowDown"],
        ],
      });
      assert.deepEqual(
        outcome.trace.map(([kind]) => kind),
        ["cast", "catch", "bank", "cast", "catch", "bank", "lost"],
      );
      assert.deepEqual(
        outcome.trace
          .filter(([kind]) => kind === "catch")
          .map((entry) => [entry[3], entry[5]]),
        [
          ["amber", side],
          ["jade", -side],
        ],
      );
      for (const [, , angle] of outcome.trace.filter(
        ([kind]) => kind === "cast",
      ))
        assert.ok(Math.abs(angle - lock) < 1e-12);
    }
    now = 0;
    console.log(
      "Mine Survey replay: 30, 60, 120 FPS and dropped frames agree on press angle and painted aim, both swing edges, prong contacts, buffer boundary, swipe cancellation, release and brake.",
    );
  }
  verifyCadences();

  function verifyTouchGestures() {
    for (const gesture of ["tap", "hold", "swipe", "late swipe", "cancel"]) {
      now = 0;
      callback = null;
      const host = new Element("main");
      const abort = new AbortController();
      const session = app.games
        .get(id)
        .create({ container: host, signal: abort.signal });
      const canvas = host.children[0].children[0].children[0];
      const puck = state.deposits[0];
      state.deposits = [
        { ...puck, x: state.origin.x, y: 140 },
        { ...puck, x: 510, y: 230 },
      ];
      canvas.fire("click", { pointerType: "mouse" });
      state.angle = 0;
      const untouched = {
        ...state,
        deposits: state.deposits.map((item) => ({ ...item })),
      };
      const initialBalance = state.balance;
      const initialDeposits = state.deposits.length;
      const advance = rules.advance;
      const casts = [];
      rules.advance = (model, ...args) => {
        const phase = model.phase;
        const accepted = advance(model, ...args);
        if (phase === "swing" && accepted) casts.push(model.event.tick);
        return accepted;
      };
      try {
        const press = state.ticks;
        canvas.fire("pointerdown", finger);
        assert.deepEqual(casts, [press], "Aiming must lock on pointerdown");
        assert.equal(state.phase, "swing", "The gesture is pending");
        frame(gesture === "hold" || gesture === "late swipe" ? 1500 : 30);
        assert.equal(state.balance, initialBalance);
        const moved = { ...finger, clientY: finger.clientY + 46 };
        if (gesture === "swipe") {
          dispatch(window, "pointermove", moved);
          dispatch(window, "pointerup", finger);
        } else if (gesture === "late swipe") {
          dispatch(window, "pointerup", moved);
        } else {
          dispatch(
            window,
            gesture === "cancel" ? "pointercancel" : "pointerup",
            finger,
          );
        }
        const releasePoint = gesture === "late swipe" ? moved : finger;
        canvas.fire("click", releasePoint);
        canvas.fire("click", { ...releasePoint, pointerType: "", detail: 1 });
        if (gesture === "tap") {
          assert.equal(state.event.kind, "cast");
          assert.equal(state.event.tick, press);
          assert.equal(state.angle, 0);
        }
        frame(1550);
        assert.deepEqual(casts, [press]);
        const accepted = gesture === "tap" || gesture === "hold";
        assert.equal(state.phase, "swing");
        assert.equal(
          state.balance,
          initialBalance + (accepted ? puck.value : 0),
        );
        assert.equal(state.deposits.length, initialDeposits - Number(accepted));
        if (!accepted) {
          while (untouched.ticks < state.ticks) rules.tick(untouched);
          assert.equal(state.angle, untouched.angle);
          assert.equal(state.direction, untouched.direction);
          assert.equal(state.length, untouched.length);
          const restoredAngle = canvas.paintedAngle;
          canvas.fire("pointerdown", finger);
          dispatch(window, "pointerup", finger);
          assert.equal(state.phase, "out");
          assert.ok(Math.abs(state.angle - restoredAngle) < 1e-12);
          assert.deepEqual(casts, [press, untouched.ticks]);
        }
      } finally {
        rules.advance = advance;
        abort.abort();
        session.dispose();
      }
    }
    now = 0;
    console.log(
      "Mine Survey touch gestures: immediate aim capture, one cast per tap/hold, swipe and cancellation restore the untouched swing and next aim, no duplicate compatibility click.",
    );
  }
  verifyTouchGestures();

  const host = new Element("main");
  const abort = new AbortController();
  const session = app.games
    .get(id)
    .create({ container: host, signal: abort.signal });
  const root = host.children[0];
  const [board, panel] = root.children;
  const [canvas, cover, shop] = board.children;
  const context2d = canvas.bitmap().getContext("2d");
  const controls = panel.children.find(
    (element) => element.className === "mine-survey-controls",
  );
  const [action, release, pause, sound, brakeButton] = controls.children;
  const counters = panel.children.find(
    (element) => element.className === "mine-survey-counters",
  );
  const [, miningGap, miningBalance] = counters.children;
  function expectGap(key, value) {
    assert.equal(miningGap.hidden, false);
    assert.match(miningGap.children[0].textContent, new RegExp(key + "$"));
    assert.equal(miningGap.children[1].textContent, value);
  }
  assert.equal(root.dataset.phase, "ready");
  assert.equal(attr(miningGap, "aria-live"), "polite");
  expectGap("shortfall", state.goal.toLocaleString("en"));
  state.balance = state.goal;
  document.dispatchEvent(new Event("worktime:languagechange"));
  expectGap("carrySurplus", "0");
  state.balance += 245;
  document.dispatchEvent(new Event("worktime:languagechange"));
  expectGap("carrySurplus", "+245");
  const nextGoalInExpedition = state.nextGoal;
  state.nextGoal = undefined;
  document.dispatchEvent(new Event("worktime:languagechange"));
  expectGap("surplus", "+245");
  state.nextGoal = nextGoalInExpedition;
  state.balance = 0;
  document.dispatchEvent(new Event("worktime:languagechange"));
  assert.ok(canvas.bitmap().toBuffer("image/png").length > 15000);
  const skyColor = () => Array.from(context2d.getImageData(13, 6, 1, 1).data);
  assert.deepEqual(skyColor(), [223, 240, 235, 255]);
  assert.equal(shop.hidden, true);
  canvas.fire("click");
  assert.equal(state.phase, "swing");
  assert.equal(document.activeElement, board);
  sound.fire("click");
  assert.equal(attr(sound, "aria-pressed"), "true");
  frame(0);
  frame(1000);
  assert.ok(state.ticks >= 119);
  root.fire("keydown", { code: "ArrowDown", repeat: false });
  assert.equal(state.phase, "out");
  assert.deepEqual(tones, [300]);
  assert.equal(attr(release, "aria-disabled"), "true");

  pause.fire("click");
  assert.equal(cover.hidden, false);
  assert.equal(callback, null);
  const frozen = state.remaining;
  now += 3000;
  pause.fire("click");
  frame(0);
  assert.equal(state.remaining, frozen);
  session.pause();
  assert.equal(callback, null);
  session.resume();
  assert.equal(callback, null);
  pause.fire("click");
  frame(0);

  state.balance = state.goal;
  state.remaining = 1;
  frame(20);
  assert.equal(root.dataset.phase, "cleared");
  assert.equal(miningGap.hidden, true);
  assert.equal(document.activeElement, action);
  action.fire("click");
  assert.equal(root.dataset.phase, "shop");
  const listedOffers = JSON.stringify(state.offers);
  assert.equal(shop.hidden, false);
  assert.equal(panel.hidden, true);
  assert.equal(board.tabIndex, -1);
  assert.deepEqual(skyColor(), [227, 242, 233, 255]);
  const [sign, notice, shelf, checkout] = shop.children;
  assert.match(sign.textContent, /shop$/);
  const [noticeTitle, noticeMetrics, needed, intel] = notice.children;
  const [goalLabel, goalValue] = noticeMetrics.children[0].children;
  assert.match(noticeTitle.textContent, /bulletin$/);
  assert.match(goalLabel.textContent, /nextGoal$/);
  assert.equal(goalValue.textContent, state.nextGoal.toLocaleString("en"));
  const [releaseDisplay, coreDisplay] = shelf.children;
  assert.equal(document.activeElement, noticeTitle);
  for (const display of shelf.children) {
    const pixels = display.children[0].bitmap().getContext("2d");
    assert.equal(pixels.getImageData(96, 100, 1, 1).data[3], 255);
  }
  const [summary, purchase, shopControls, checkoutFooter] = checkout.children;
  const [offerName, description, preview] = summary.children;
  function checkPurchasePreview(id) {
    const quote = rules.purchaseQuote(state, id);
    const n = state.stock.release.toLocaleString("en");
    const expected = quote.canBuy
      ? app.i18n.t("games.mineSurvey.purchasePreview", {
          n,
          amount: Math.max(
            0,
            state.nextGoal - state.balance + quote.price,
          ).toLocaleString("en"),
        })
      : app.i18n.t("games.mineSurvey.releaseCount", { n });
    assert.equal(preview.textContent, expected);
  }
  const [, shopSound] = shopControls.children;
  assert.equal(attr(shopSound, "aria-pressed"), "true");
  const [wallet, nextChamber] = checkoutFooter.children;
  const [balanceLabel, shopBalance] = wallet.children[0].children;
  assert.equal(board.contains(purchase), true);
  assert.equal(panel.contains(purchase), false);
  assert.equal(board.contains(nextChamber), true);
  assert.match(nextChamber.textContent, /next$/);
  assert.match(balanceLabel.textContent, /balance$/);
  assert.equal(shopBalance.textContent, state.balance.toLocaleString("en"));
  action.fire("click");
  assert.equal(root.dataset.phase, "shop");
  assert.equal(attr(summary, "aria-live"), "polite");
  assert.equal(shop.scrollTop, 0);
  assert.match(intel.textContent, /intelRocks/);
  assert.match(intel.textContent, /"shallow":"2"/);
  assert.doesNotMatch(intel.textContent, /intelSample/);
  state.intel.sample = { sector: "left", shallow: true };
  document.dispatchEvent(new Event("worktime:languagechange"));
  assert.match(
    intel.textContent,
    /intelSampleShallow.*lane_left.*"amount":"130"/,
  );
  state.intel.sample = null;
  document.dispatchEvent(new Event("worktime:languagechange"));
  assert.doesNotMatch(intel.textContent, /intelSample/);
  assert.match(offerName.textContent, /release$/);
  assert.match(description.textContent, /releaseInfo$/);
  checkPurchasePreview("release");
  const beforePurchase = state.balance;
  state.balance = 0;
  document.dispatchEvent(new Event("worktime:languagechange"));
  checkPurchasePreview("release");
  assert.equal(attr(purchase, "aria-disabled"), "true");
  purchase.fire("click");
  assert.equal(state.stock.release, 0);
  state.balance = state.nextGoal + state.offers[0].price + 1;
  document.dispatchEvent(new Event("worktime:languagechange"));
  checkPurchasePreview("release");
  assert.equal(rules.purchaseQuote(state, "release").nextShortfall, 0);
  state.balance = beforePurchase;
  document.dispatchEvent(new Event("worktime:languagechange"));
  purchase.fire("click");
  assert.equal(state.stock.release, 1);
  assert.equal(state.spent, state.offers[0].price);
  assert.equal(state.balance, beforePurchase - state.offers[0].price);
  checkPurchasePreview("release");
  assert.equal(shopBalance.textContent, state.balance.toLocaleString("en"));
  assert.equal(goalValue.textContent, state.nextGoal.toLocaleString("en"));
  assert.ok(
    needed.textContent.includes(
      (state.nextGoal - state.balance).toLocaleString("en"),
    ),
  );
  shop.clientHeight = 220;
  shop.scrollHeight = 300;
  coreDisplay.fire("click");
  assert.equal(shop.scrollTop, 80);
  assert.equal(attr(releaseDisplay, "aria-pressed"), "false");
  assert.equal(attr(coreDisplay, "aria-pressed"), "true");
  assert.equal(state.stock.core, 0);
  assert.match(offerName.textContent, /core$/);
  checkPurchasePreview("core");
  const corePrice = String(state.offers[1].price);
  assert.ok(purchase.textContent.includes(corePrice));
  assert.match(
    description.textContent,
    /coreNetTwo.*"one":"-24".*"two":"[+]126"/,
  );
  purchase.fire("click");
  assert.equal(state.stock.core, 1);
  assert.equal(shopBalance.textContent, state.balance.toLocaleString("en"));
  assert.equal(attr(purchase, "aria-disabled"), "true");
  assert.match(purchase.textContent, /stocked$/);
  checkPurchasePreview("core");
  assert.equal(coreDisplay.children[1].children[1].textContent, corePrice);
  purchase.fire("click");
  assert.equal(state.stock.core, 1);
  document.dispatchEvent(new Event("worktime:languagechange"));
  assert.equal(JSON.stringify(state.offers), listedOffers);
  assert.equal(attr(coreDisplay, "aria-pressed"), "true");
  canvas.fire("click");
  assert.equal(root.dataset.phase, "shop");
  const remainingBalance = state.balance;
  nextChamber.fire("click");
  assert.equal(state.chamber, 1);
  assert.equal(root.dataset.phase, "ready");
  assert.equal(shop.hidden, true);
  assert.equal(panel.hidden, false);
  assert.equal(state.balance, remainingBalance);
  assert.equal(miningBalance.children[1].textContent, shopBalance.textContent);
  assert.equal(board.tabIndex, 0);
  assert.equal(document.activeElement, action);
  assert.deepEqual(skyColor(), [223, 240, 235, 255]);
  nextChamber.fire("click");
  assert.equal(state.phase, "ready");
  now += 2000;
  action.fire("click");
  frame(0);
  assert.equal(state.ticks, 0);
  const deposits = state.deposits;
  const spare = { ...deposits[0], x: 610, y: 75 };
  function castAtTestDeposit(material) {
    const item = deposits.find((deposit) => deposit.material === material);
    state.deposits = [{ ...item, x: state.origin.x, y: 180 }, spare];
    state.angle = 0;
    root.fire("keydown", { code: "ArrowDown", repeat: false });
    frame(300);
    assert.equal(state.held?.material, material);
  }
  castAtTestDeposit("stone");
  assert.equal(tones.at(-1), 128);
  assert.ok(
    [16, 20, 24].some((offset) => {
      const pixel = context2d.getImageData(
        2 * (state.origin.x + offset),
        68,
        1,
        1,
      );
      return pixel.data.join(",") === "255,209,131,255";
    }),
    "A heavy catch must light the load indicator",
  );
  root.fire("keydown", { code: "ArrowUp", repeat: false });
  assert.equal(state.held, null);
  assert.equal(state.stock.release, 0);
  assert.equal(tones.at(-1), 370);
  const shed = state.event;
  function mineralVisible(x, y) {
    const { data } = context2d.getImageData(
      Math.round(x * 2) - 12,
      Math.round(y * 2) - 12,
      25,
      25,
    );
    for (let index = 0; index < data.length; index += 4)
      if (
        (data[index] === 120 &&
          data[index + 1] === 137 &&
          data[index + 2] === 151) ||
        (data[index] === 57 && data[index + 1] === 75 && data[index + 2] === 94)
      )
        return true;
    return false;
  }
  const releasedX = shed.x + shed.mineral.dx;
  const releasedY = shed.y + shed.mineral.dy;
  assert.equal(mineralVisible(releasedX, releasedY), true);
  frame(350);
  assert.equal(mineralVisible(releasedX + 7.7, releasedY + 41.5), true);
  assert.equal(mineralVisible(releasedX, releasedY), false);
  frame(350);
  assert.equal(mineralVisible(releasedX + 7.7, releasedY + 41.5), false);
  assert.equal(state.effects.core, 2);
  castAtTestDeposit("stone");
  frame(3000);
  assert.equal(state.effects.core, 1);
  const status = panel.children.find(
    (element) => element.className === "mine-survey-status",
  );
  assert.match(status.textContent, /coreBanked.*"bonus":"150"/);
  castAtTestDeposit("amber");
  assert.equal(tones.at(-1), 290);
  frame(500);
  assert.equal(tones.at(-1), 510);
  state.angle = -1.11;
  root.fire("keydown", { code: "ArrowDown", repeat: false });
  frame(900);
  assert.equal(tones.at(-1), 140);
  assert.match(status.textContent, /emptyReeling$/);

  state.length = 24 + 4.5 * 13.5;
  assert.equal(rules.canQueueCast(state), false);
  frame(20);
  assert.match(action.textContent, /queueCast$/);
  assert.equal(attr(action, "aria-disabled"), "false");
  const marker = rules.tip(state, 55);
  const markerPixels = context2d.getImageData(
    Math.round(marker.x * 2) - 5,
    Math.round(marker.y * 2) - 5,
    11,
    11,
  ).data;
  assert.ok(
    markerPixels.some(
      (red, index) =>
        index % 4 === 0 &&
        red === 119 &&
        markerPixels[index + 1] === 97 &&
        markerPixels[index + 2] === 70,
    ),
  );
  root.fire("keydown", { code: "ArrowDown", repeat: true });
  assert.equal(state.queuedCast, false);
  root.fire("keydown", { code: "ArrowDown", repeat: false });
  assert.equal(state.queuedCast, true);
  assert.match(action.textContent, /castQueued$/);
  assert.match(status.textContent, /castQueuedStatus$/);
  const { end } = rules.queuedGuide(state);
  function arrowVisible() {
    const { data } = context2d.getImageData(
      Math.round(end.x * 2) - 5,
      Math.round(end.y * 2) - 5,
      11,
      11,
    );
    for (let index = 0; index < data.length; index += 4)
      if (
        data[index] === 53 &&
        data[index + 1] === 133 &&
        data[index + 2] === 113 &&
        data[index + 3] === 255
      )
        return true;
    return false;
  }
  assert.equal(arrowVisible(), true);
  pause.fire("click");
  assert.equal(state.queuedCast, false);
  assert.equal(arrowVisible(), false);
  pause.fire("click");
  frame(0);
  const beforeBuffered = tones.length;
  canvas.fire("click");
  action.fire("click");
  assert.equal(state.queuedCast, true);
  assert.equal(arrowVisible(), true);
  frame(150);
  assert.equal(state.phase, "out");
  assert.equal(state.queuedCast, false);
  assert.equal(arrowVisible(), false);
  assert.deepEqual(tones.slice(beforeBuffered), [300]);

  for (
    let frameIndex = 0;
    frameIndex < 30 && state.phase === "out";
    frameIndex++
  )
    frame(50);
  assert.equal(state.phase, "back");
  assert.equal(state.held, null);
  assert.equal(state.emptyReturnTick, null);
  state.length = rules.restLength + 4.5 * 2;
  const beforeReturn = state.ticks;
  frame(20);
  assert.equal(state.phase, "swing");
  assert.equal(state.emptyReturnTick, beforeReturn + 2);
  assert.match(status.textContent, /emptyReturned$/);

  state.balance = 0;
  state.remaining = 1;
  frame(20);
  assert.equal(root.dataset.phase, "lost");
  action.fire("click");
  assert.equal(root.dataset.phase, "ready");
  assert.equal(state.chamber, 0);
  assert.equal(state.stock.release, 0);
  assert.equal(state.balance, 0);
  state.stock.brake = 1;
  const testCart = {
    ...state.deposits[0],
    material: "cart",
    x: 290,
    y: 230,
    center: 290,
    travel: 68,
    pace: 0.85,
    offset: 0,
  };
  state.deposits.push(testCart);
  action.fire("click");
  assert.equal(brakeButton.hidden, false);
  const trackColor = () =>
    Array.from(context2d.getImageData(580, 496, 1, 1).data);
  assert.deepEqual(trackColor(), [182, 119, 71, 255]);
  root.fire("keydown", { code: "KeyB", repeat: false });
  assert.equal(state.stock.brake, 0);
  assert.equal(tones.at(-1), 235);
  assert.match(brakeButton.textContent, /brakeRunning/);
  assert.deepEqual(trackColor(), [53, 133, 113, 255]);
  frame(100);
  assert.equal(testCart.x, 290);
  abort.abort();
  session.dispose();
  assert.equal(audioClosed, true);
  assert.equal(host.children.length, 0);
  assert.equal(callback, null);
  console.log(
    "Mine Survey session: native Canvas, pointer and keyboard, focus, pause, countdown, shop, retry and cleanup verified.",
  );

  const archive = app.services.gameArchive;
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, text) => values.set(key, text),
  };
  app.services.gameArchive = { ...archive, ...archive.create(() => storage) };
  const rawSave = () => JSON.parse(storage.getItem(archive.keys[id]));
  rules.create = () => (state = create(12345));
  const restoreCheckpoint = rules.restoreCheckpoint;
  rules.restoreCheckpoint = (save) => (state = restoreCheckpoint(save));
  function openSession() {
    const owner = new AbortController();
    const session = app.games
      .get(id)
      .create({ container: host, signal: owner.signal });
    const [root] = host.children;
    const [board, panel] = root.children;
    const controls = panel.children.find(
      ({ className }) => className === "mine-survey-controls",
    );
    return {
      root,
      panel,
      controls,
      canvas: board.children[0],
      close() {
        owner.abort();
        session.dispose();
      },
    };
  }
  let expedition = openSession();
  expedition.canvas.fire("pointerdown", finger);
  dispatch(window, "pointermove", { ...finger, clientX: finger.clientX + 20 });
  dispatch(window, "pointerup", { ...finger, clientX: finger.clientX + 20 });
  assert.equal(rawSave(), null);
  expedition.canvas.fire("pointerdown", finger);
  dispatch(window, "pointerup", finger);
  assert.equal(rawSave().checkpoint.phase, "ready");
  const firstSeed = rawSave().checkpoint.seed;
  frame(500);
  assert.equal(rawSave().checkpoint.seed, firstSeed);
  expedition.close();
  expedition = openSession();
  assert.equal(state.ticks, 0);
  assert.match(
    expedition.panel.children.find(
      ({ className }) => className === "mine-survey-status",
    ).textContent,
    /restoredChamber/,
  );
  expedition.panel.children
    .find(({ className }) => className === "game-button mine-survey-restart")
    .fire("click");
  expedition.root.fire("keydown", { code: "ArrowDown" });
  assert.equal(state.phase, "ready");
  restartPrompt.onCancel();
  state.balance = state.opening = state.goal;
  document.dispatchEvent(new Event("worktime:languagechange"));
  assert.equal(expedition.controls.children[5].hidden, false);
  expedition.root.fire("keydown", { code: "KeyE", repeat: true });
  assert.equal(state.phase, "ready");
  expedition.root.fire("keydown", { code: "KeyE" });
  assert.equal(state.phase, "cleared");
  assert.equal(document.activeElement, expedition.controls.children[0]);
  assert.equal(rawSave().checkpoint.reason, "left");
  expedition.controls.children[0].fire("click");
  const offerPrice = state.offers[0].price;
  expedition.close();
  expedition = openSession();
  assert.equal(state.phase, "shop");
  assert.equal(state.offers[0].price, offerPrice);
  restartPrompt.onOpen();
  restartPrompt.onConfirm();
  assert.equal(state.phase, "ready");
  assert.equal(state.balance, 0);
  assert.equal(rawSave().checkpoint, null);
  assert.equal(document.activeElement, expedition.controls.children[0]);
  expedition.controls.children[0].fire("click");
  state.reached = rules.chamberCount - 1;
  state.chamber = rules.chamberCount - 1;
  state.goal = 13120;
  state.balance = state.gained = 13400;
  expedition.root.fire("keydown", { code: "KeyE" });
  if (state.phase === "swing") {
    document.dispatchEvent(new Event("worktime:languagechange"));
    expedition.root.fire("keydown", { code: "KeyE" });
  }
  assert.equal(state.phase, "won");
  assert.equal(rawSave().best, 13400);
  assert.equal(rawSave().checkpoint, null);
  expedition.close();
  expedition = openSession();
  assert.equal(state.phase, "ready");
  assert.equal(state.balance, 0);
  assert.ok(
    expedition.panel.children.some(({ textContent }) =>
      textContent.includes('bestBalance{"amount":"13,400"}'),
    ),
  );
  expedition.close();
  console.log(
    "Mine Survey session completion: re-entry, cancel/confirm, E shortcut, persisted best and full reset.",
  );
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
