"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { setTimeout: delay } = require("node:timers/promises");
const { JSDOM, VirtualConsole } = require("jsdom");
const { pickerDouble } = require("../../lib/level-picker-view-double.cjs");
const {
  diskDirectory,
  memoryStore,
} = require("../../lib/game-online-test-fixtures.cjs");

const project = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const root = published ? path.join(project, "_site") : project;
const read = (file) => fs.readFile(path.join(root, file), "utf8");
const gameId = "game-billiards";
const manifest = require("../../../src/games/manifest.json")[gameId];
const copy = (value) => JSON.parse(JSON.stringify(value));

async function until(check, detail) {
  const deadline = Date.now() + 7000;
  do {
    if (check()) return;
    await delay(20);
  } while (Date.now() < deadline);
  assert.fail(detail);
}

async function verifyAssets() {
  let entry;
  const context = vm.createContext({
    WorkTimeApp: {
      data: {},
      games: {
        define: (games) => (entry = games.find(({ id }) => id === gameId)),
      },
    },
    self: {},
  });
  vm.runInContext(await read("assets/js/games/catalog.js"), context);
  assert.deepEqual(Array.from(entry.rules), manifest.rules);
  vm.runInContext(await read("offline-shell.js"), context);
  const offline = context.self.WORKTIME_SHELL.apps.find(
    ({ id }) => id === gameId,
  );
  const assets = new Set(offline.files.map((file) => file.split("?")[0]));
  for (const file of [...manifest.rules, manifest.source, manifest.style])
    assert(assets.has(file), file);
  for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    for (const part of [locale, "games/" + locale]) {
      const file = "assets/js/locales/runtime/" + part + ".js";
      vm.runInContext(await read(file), context, { filename: file });
    }
    for (const key of [
      "online",
      "onlineJoinPreview",
      "onlineStatusWaitingPlayer",
      "onlineStatusYourTurn",
      "onlineStatusTheirTurn",
      "onlineStatusSendingShot",
      "onlineStatusInvalidShot",
      "onlineDraw",
    ])
      assert(
        context.WorkTimeApp.data.locales[locale]["games.billiards." + key],
      );
  }
  if (published) {
    const version = require("../../../package.json").version;
    assert.equal(
      JSON.parse(await read(".worktime-installed-version")).version,
      version,
    );
    const { resources } = JSON.parse(await read("resource-manifest.json"));
    for (const file of [...assets, "assets/css/game-session.css"])
      assert(resources[file], file);
  }
}

function verifyRules(app) {
  const R = app.games.billiardsRules;
  const game = app.games.billiardsOnline;
  const actors = ["a".repeat(32), "b".repeat(32)];
  const makeShot = (overrides) => ({
    angle: 0,
    power: 10,
    place: null,
    color: null,
    pocket: null,
    ...overrides,
  });
  const open = (variant) => game.replay({ variant }, actors, () => null);
  const command = (state, shot, head = state.head, seat = state.turn) =>
    game.command({}, { state, actors }, { seat }, { type: "shot", head, shot });
  for (const variant of R.variants) {
    const state = open(variant);
    const { x, y } = state.position.balls[0];
    const shot = makeShot({ place: state.position.hand ? { x, y } : null });
    assert(command(state, shot));
    assert.equal(command(state, shot, "stale"), null);
    assert.equal(command(state, shot, null, 1), null);
    assert.equal(command(state, { ...shot, power: Infinity }), null);
    const { event } = command(state, shot);
    Object.assign(event, {
      seat: 0,
      actorId: actors[0],
      eventId: "c".repeat(32),
    });
    const play = (record) =>
      game.replay({ variant }, actors, (slot, valid) =>
        slot === record.slot && valid(record) ? record : null,
      );
    const resolved = play(event);
    assert.equal(resolved.shots, 1);
    assert.equal(resolved.position.reason, "contact");
    assert.equal(resolved.turn, 1);
    assert.equal(resolved.position.hand, variant === "snooker" ? "" : "any");
    assert.equal(play({ ...event, actorId: actors[1] }).shots, 0);
    const malformed = copy(event);
    malformed.payload.result.balls[1] = malformed.payload.result.balls[0];
    assert.equal(play(malformed).shots, 0);
    const badSpot = makeShot({ place: { x: 700, y: 200 } });
    if (variant === "snooker")
      assert.equal(command(state, badSpot), null, "D-zone placement");
    else assert(command(resolved, makeShot({ place: { x, y } })));
    for (const angle of [-0.2, -0.05, 0, 0.05, 0.2])
      assert(
        command(state, { ...shot, angle, power: 100 }),
        variant + " full-power break",
      );
  }
  function resolveFixture(state, shot) {
    const { event } = command(state, shot);
    const create = R.create;
    R.create = () => state.position;
    try {
      return game.replay(
        { variant: state.position.variant },
        actors,
        (slot, valid) => {
          if (slot !== event.slot) return null;
          const record = {
            ...event,
            actorId: actors[state.turn],
            seat: state.turn,
            eventId: "c".repeat(32),
          };
          assert(valid(record));
          return record;
        },
      );
    } finally {
      R.create = create;
    }
  }

  const eight = open("eight");
  eight.position.opening = false;
  eight.position.balls = [
    { id: 0, x: 400, y: 160 },
    { id: 8, x: 400, y: 75 },
    { id: 9, x: 630, y: 200 },
  ];
  eight.position.groups = [1, 2];
  assert.equal(
    command(eight, makeShot()),
    null,
    "Eight requires a called pocket",
  );
  assert.equal(command(eight, makeShot({ pocket: 6 })), null);
  const calledEight = makeShot({ angle: -Math.PI / 2, power: 40, pocket: 1 });
  assert.equal(resolveFixture(eight, calledEight).winner, 0);
  const wrongPocket = resolveFixture(eight, { ...calledEight, pocket: 2 });
  assert.equal(wrongPocket.position.reason, "illegalEight");
  assert.equal(wrongPocket.winner, 1);

  const snooker = open("snooker");
  snooker.position.stage = "color";
  snooker.position.hand = "";
  snooker.position.balls = [
    { id: 0, x: 400, y: 160 },
    { id: 16, x: 400, y: 75 },
    { id: 1, x: 630, y: 200 },
  ];
  assert.equal(command(snooker, makeShot({ color: 1 })), null);
  const yellow = resolveFixture(
    snooker,
    makeShot({ angle: -Math.PI / 2, power: 40, color: 16 }),
  );
  assert.equal(yellow.position.scores[0], 2);
  assert.equal(yellow.position.stage, "red");
  assert.equal(yellow.turn, 0, "A legal pot keeps the turn");
  assert.equal(game.validSlot("shot:512"), false);
  const position = R.create("nine", "duel");
  const cue = { x: position.balls[0].x, y: position.balls[0].y };
  let head = null;
  const draw = game.replay({ variant: "nine" }, actors, (slot, valid) => {
    const number = Number(slot.split(":")[1]);
    const seat = (number - 1) % 2;
    const event = {
      seat,
      actorId: actors[seat],
      parentId: head,
      eventId: number.toString(16).padStart(32, "0"),
      type: "shot",
      payload: {
        shot: makeShot({ place: number > 1 ? cue : null }),
        result: {
          balls: position.balls,
          log: { first: null, rails: [], drops: [] },
        },
      },
    };
    assert(valid(event));
    head = event.eventId;
    return event;
  });
  assert.equal(draw.shots, 511);
  assert.equal(draw.winner, "draw");
}

async function player(name, directory) {
  const virtualConsole = new VirtualConsole();
  const errors = [];
  virtualConsole.on("jsdomError", (error) => errors.push(error));
  const dom = new JSDOM("<main></main>", {
    url: "https://example.test/",
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  const { document } = window;
  const container = document.querySelector("main");
  const store = memoryStore();
  let lobby = {
    nickname: name,
    directories: [
      { id: name, label: "Shared", directory, address: "192.0.2.1" },
    ],
  };
  let clock = 0;
  let frameId = 0;
  const frames = new Map();
  const select = (selector) => container.querySelector(selector);
  const canvas = () => select(".billiards-stage canvas");
  let drawing;
  let definition, session, snapshot, abort, view;
  window.requestAnimationFrame = (callback) => {
    frames.set(++frameId, callback);
    return frameId;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  const app = {
    services: {},
    i18n: {
      t: (key, args) =>
        [key.split(".").at(-1), ...Object.values(args ?? {})].join(" "),
    },
    ui: { native: { createElement: (tag) => document.createElement(tag) } },
    games: {
      register: (entry) => (definition = entry),
      createHelp: () => ({ refresh() {} }),
      createRestartPrompt: () => ({}),
      createLevelPicker: (options) =>
        pickerDouble(
          options,
          (tag) => document.createElement(tag),
          (label) => document.createTextNode(label),
        ),
    },
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    window,
    document,
    crypto,
    TextEncoder,
    structuredClone,
    setTimeout,
    clearTimeout,
    performance: { now: () => performance.now() + clock },
  });
  for (const file of [
    ...manifest.rules,
    "assets/js/services/game-archive.js",
    manifest.source,
  ])
    vm.runInContext(await read(file), context, { filename: file });
  app.games.billiardsTable.draw = (target, state, sim, presentation) => {
    if (target === canvas()) drawing = { state, sim, presentation };
  };
  const transfer = app.services.sharedFolderTransport;
  transfer.store = () => ({
    async read(key) {
      return key === "battleship:lobby:v2" ? lobby : store.read(key);
    },
    async save(key, value) {
      if (key === "battleship:lobby:v2") lobby = value;
      else await store.save(key, value);
    },
  });
  const open = app.services.gameOnlineSession.open;
  app.services.gameOnlineSession.open = (options) =>
    (session = open({
      ...options,
      onChange(value) {
        snapshot = value;
        options.onChange(value);
      },
    }));
  const key = app.services.gameArchive.keys[gameId];
  const local = JSON.stringify({
    version: 1,
    state: app.games.billiardsRules.create("eight", "duel"),
  });
  window.localStorage.setItem(key, local);
  function unmount() {
    abort?.abort();
    view?.dispose();
  }
  return {
    app,
    get snapshot() {
      return snapshot;
    },
    get drawing() {
      return drawing;
    },
    sync: () => session.syncNow(),
    mount() {
      abort = new window.AbortController();
      view = definition.create({ container, signal: abort.signal });
    },
    unmount,
    close() {
      unmount();
      window.close();
      assert.deepEqual(errors, []);
    },
    select,
    action: (id) => select('[data-action="' + id + '"]'),
    choose(label) {
      const button = [...container.querySelectorAll("button")].find(
        (element) => element.textContent === label,
      );
      assert(button, label);
      button.click();
    },
    input(code) {
      const input = select(".sea-room-join input");
      input.value = code;
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    },
    space(duration = 100) {
      canvas().dispatchEvent(new window.KeyboardEvent("keydown", { key: " " }));
      clock += duration;
      canvas().dispatchEvent(new window.KeyboardEvent("keyup", { key: " " }));
    },
    frame() {
      const pending = [...frames.values()];
      frames.clear();
      clock += 16;
      pending.forEach((callback) => callback(performance.now() + clock));
    },
    drain() {
      for (let i = 0; frames.size && i < 2400; i++) this.frame();
      assert.equal(frames.size, 0, "shot animation should finish");
    },
    checkLocal() {
      assert.equal(window.localStorage.getItem(key), local);
    },
  };
}

async function openLobby(player, category) {
  player.select(".billiards-back").click();
  if (category) player.choose(category);
  player.choose("online");
  await until(
    () =>
      player.select(".sea-room-status")?.textContent ===
      "onlineStatusDirectoryReady",
    "The shared folder should become available",
  );
}

async function verifyMatch(folder) {
  const controls = { permission: true };
  const directory = diskDirectory(folder, controls);
  for (const name of ["rooms", "room-codes", "probes"])
    await directory.getDirectoryHandle(name, { create: true });
  const host = await player("Host", directory);
  const guest = await player("Guest", directory);
  try {
    verifyRules(host.app);
    host.mount();
    guest.mount();
    await Promise.all([openLobby(host, "nine"), openLobby(guest)]);
    host.action("online-create").click();
    await until(
      () => host.snapshot?.status === "Connected",
      "Host creates a room",
    );
    assert.equal(host.snapshot.room.config.variant, "nine");
    assert.equal(host.action("online-enter").hidden, true);
    guest.input(host.snapshot.room.code.toLowerCase());
    guest.action("online-join").click();
    await until(
      () => guest.action("online-join").textContent === "onlineConfirmJoin",
      "Guest sees host's variant",
    );
    assert.match(guest.select(".sea-room-panel").textContent, /Host nine/);
    guest.action("online-join").click();
    await until(() => guest.snapshot?.status === "Connected", "Guest joins");
    await host.sync();
    await until(() => !host.action("online-start").disabled, "Host can start");
    host.action("online-start").click();
    await until(
      () => host.snapshot.view.locked && guest.snapshot.view.locked,
      "Roster locked",
    );
    await until(
      () => [host, guest].every((p) => !p.action("online-enter").disabled),
      "Both sessions can enter",
    );
    for (const p of [host, guest]) p.action("online-enter").click();
    assert.equal(host.drawing.presentation.aim, true);
    assert.equal(guest.drawing.presentation.aim, false);
    guest.space();

    controls.failNext = true;
    host.space();
    host.space();
    assert.equal(
      host.drawing.presentation.strike,
      null,
      "No unacknowledged animation",
    );
    await until(
      () => host.snapshot.status === "IO",
      "Interrupted write is reported",
    );
    assert.equal(host.drawing.presentation.aim, false);
    await host.sync();
    await guest.sync();
    for (const p of [host, guest]) {
      assert.equal(p.snapshot.view.state.shots, 1);
      assert.equal(p.drawing.presentation.strike, 0);
      p.space();
      for (let i = 0; i < 8; i++) p.frame();
      assert(p.drawing.sim, "Acknowledged shot rolls on both tables");
      p.drain();
      assert.deepEqual(
        copy(p.drawing.state),
        copy(p.snapshot.view.state.position),
      );
      p.checkLocal();
    }
    assert.equal(host.snapshot.view.state.turn, 1);
    assert.equal(host.drawing.presentation.aim, false);
    assert.equal(
      guest.drawing.presentation.aim,
      false,
      "Guest must place white ball",
    );
    guest.space();
    assert.equal(guest.drawing.presentation.aim, true);
    guest.space();
    await until(
      () => guest.snapshot.view.state.shots === 2,
      "Guest takes a shot",
    );
    await host.sync();
    for (const p of [host, guest]) p.drain();
    assert.equal(host.snapshot.view.state.turn, 0);

    guest.unmount();
    guest.mount();
    await openLobby(guest);
    await until(
      () => !guest.action("online-resume").hidden,
      "Recent room is stored",
    );
    guest.action("online-resume").click();
    await until(
      () =>
        !guest.action("online-enter").hidden &&
        !guest.action("online-enter").disabled,
      "Guest resumes when the other player is present",
    );
    guest.action("online-enter").click();
    assert.equal(
      guest.drawing.presentation.strike,
      null,
      "Resume uses settled table",
    );
    assert.deepEqual(copy(guest.drawing.state), copy(host.drawing.state));
    guest.select(".billiards-back").click();
    guest.select(".game-level-picker-back").click();
    assert.equal(guest.drawing.state.variant, "eight");
    guest.checkLocal();
  } finally {
    host.close();
    guest.close();
  }
}

(async () => {
  await verifyAssets();
  const folder = await fs.mkdtemp(
    path.join(os.tmpdir(), "worktime-billiards-"),
  );
  try {
    await verifyMatch(folder);
    console.log(
      "Billiards multiplayer room, rules, animation, retry and resume passed.",
    );
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
