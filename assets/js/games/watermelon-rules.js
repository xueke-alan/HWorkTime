"use strict";
// Geometry and timings from the 720 × 1280 H5 scene (liyupi/daxigua, tag 1.0.0).
WorkTimeApp.games.watermelonRules = (() => {
  const width = 720,
    height = 1280,
    floor = 1168.332;
  const spawnY = 88.643,
    line = spawnY + 100;
  const diameters = [52, 78, 108, 119, 152, 183, 186, 258, 308, 302, 404];
  const opening = [0, 0, 0, 1, 2, 2, 3];
  const hz = 60,
    meters = 32;
  const P = globalThis.planck;
  const vector = (x, y) => P.Vec2(x / meters, y / meters);
  const material = { density: 1, friction: 1, restitution: 0.1 };
  function grow(age) {
    const p = Math.min(1, Math.max(0, age / 30)) - 1;
    return 1 + 2.70158 * p * p * p + 1.70158 * p * p;
  }
  const limitX = (x, tier) =>
    Math.max(diameters[tier] / 2, Math.min(width - diameters[tier] / 2, x));
  function create(random = Math.random) {
    const world = new P.World(vector(0, 900));
    const state = {
      world,
      random,
      fruits: [],
      contacts: [],
      merges: [],
      bursts: [],
      tick: 0,
      phase: "play",
      score: 0,
      drops: 0,
      tier: opening[0],
      nextTier: opening[1],
      aim: width / 2,
      previewAt: 0,
      warning: false,
      celebrations: [],
      overflow: null,
    };
    const walls = world.createBody();
    for (const [ax, ay, bx, by] of [
      [0, -height, 0, floor],
      [0, floor, width, floor],
      [width, floor, width, -height],
    ]) {
      walls.createFixture(P.Edge(vector(ax, ay), vector(bx, by)), {
        friction: 0.2,
      });
    }
    world.on("begin-contact", (contact) => {
      const a = contact.getFixtureA().getBody().getUserData();
      const b = contact.getFixtureB().getBody().getUserData();
      if (a && b) {
        a.touched = b.touched = true;
        if (a.tier === b.tier && a.tier < 10) state.contacts.push([a, b]);
      }
      if (a && a.landedAt === null) a.landedAt = state.tick;
      if (b && b.landedAt === null) b.landedAt = state.tick;
    });
    return state;
  }
  function spawn(state, tier, x, y, speed, growing) {
    const body = state.world.createDynamicBody({
      position: vector(limitX(x, tier), y),
      linearVelocity: vector(0, speed),
    });
    body.createFixture(
      P.Circle(growing ? 0.005 : diameters[tier] / (2 * meters)),
      material,
    );
    const fruit = {
      tier,
      body,
      born: state.tick,
      growing,
      landedAt: growing ? state.tick : null,
      touched: false,
      reserved: false,
    };
    body.setUserData(fruit);
    state.fruits.push(fruit);
    return fruit;
  }
  function pose(fruit) {
    const point = fruit.body.getPosition();
    return {
      x: point.x * meters,
      y: point.y * meters,
      angle: fruit.body.getAngle(),
    };
  }
  function ready(state) {
    return (
      state.phase === "play" &&
      !state.celebrations.length &&
      state.tick >= state.previewAt + 30
    );
  }
  function aim(state, x) {
    if (state.phase === "play") state.aim = limitX(x, state.tier);
  }
  function drop(state) {
    if (!ready(state)) return false;
    spawn(state, state.tier, state.aim, spawnY, 800, false);
    state.drops++;
    state.tier = state.nextTier;
    state.nextTier = opening[state.drops + 1] ?? Math.floor(state.random() * 5);
    state.previewAt = state.tick + 30;
    state.aim = limitX(state.aim, state.tier);
    return true;
  }
  function remove(state, fruit) {
    state.world.destroyBody(fruit.body);
    state.fruits.splice(state.fruits.indexOf(fruit), 1);
  }
  function burst(state, tier, x, y) {
    state.bursts.push({ tier, x, y, born: state.tick });
  }
  function step(state) {
    if (state.phase === "over") return;
    state.tick++;
    state.bursts = state.bursts.filter(
      (effect) => state.tick - effect.born < 36,
    );
    if (state.phase === "ending") {
      const elapsed = state.tick - state.endAt;
      if (elapsed >= 108 && (elapsed - 108) % 6 === 0 && state.fruits.length) {
        const fruit = state.fruits.at(-1),
          { x, y } = pose(fruit);
        burst(state, fruit.tier, x, y);
        state.score += fruit.tier + 1;
        remove(state, fruit);
      }
      if (elapsed >= 108 + 240 && !state.fruits.length) state.phase = "over";
      return;
    }
    // The original pop-in scales the collider too. Let neighbouring fruit move
    // aside as the flesh expands, including the small overshoot at the end.
    for (const fruit of state.fruits) {
      const age = state.tick - fruit.born;
      if (!fruit.growing || age > 30) continue;
      fruit.body.destroyFixture(fruit.body.getFixtureList());
      fruit.body.createFixture(
        P.Circle((grow(age) * diameters[fruit.tier]) / (2 * meters)),
        material,
      );
    }
    state.world.step(1 / hz, 10, 10);
    // Reserve both partners before consuming other contacts from this same physics step.
    for (const [a, b] of state.contacts) {
      if (a.reserved || b.reserved) continue;
      a.reserved = b.reserved = true;
      const first = pose(a),
        second = pose(b);
      const [from, to] = first.y < second.y ? [first, second] : [second, first];
      remove(state, a);
      remove(state, b);
      state.merges.push({ from, to, tier: a.tier, born: state.tick });
      state.score += a.tier + 1;
    }
    state.contacts.length = 0;
    for (const merge of state.merges) {
      if (state.tick - merge.born < 6) continue;
      const { x, y } = merge.to,
        tier = merge.tier + 1;
      spawn(state, tier, x, y, 100, true);
      burst(state, merge.tier, x, y);
      if (tier === 10) state.celebrations.push(state.tick);
    }
    state.merges = state.merges.filter((merge) => state.tick - merge.born < 6);
    while (
      state.celebrations.length &&
      state.tick - state.celebrations[0] >= 180
    ) {
      state.celebrations.shift();
      state.score += 100;
    }
    state.warning = false;
    for (const fruit of state.fruits) {
      if (fruit.landedAt === null) continue;
      const top =
        fruit.body.getPosition().y * meters - diameters[fruit.tier] / 2;
      if (top < line + 100) state.warning = true;
      if (
        top < line &&
        fruit.touched &&
        state.tick - fruit.landedAt > 180 &&
        !state.merges.length &&
        !state.celebrations.length
      ) {
        state.phase = "ending";
        state.endAt = state.tick;
        state.overflow = fruit;
        break;
      }
    }
  }
  return {
    width,
    height,
    floor,
    spawnY,
    line,
    diameters,
    hz,
    grow,
    create,
    pose,
    ready,
    aim,
    drop,
    step,
  };
})();
