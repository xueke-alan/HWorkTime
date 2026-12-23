"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { setTimeout: delay } = require("node:timers/promises");
const { JSDOM } = require("jsdom");
const { pickerDouble } = require("../../lib/level-picker-view-double.cjs");
const {
  diskDirectory,
  memoryStore,
} = require("../../lib/game-online-test-fixtures.cjs");

const project = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const root = published ? path.join(project, "_site") : project;
const read = (file) => fs.readFile(path.join(root, file), "utf8");
const sources = [
  "assets/js/games/gomoku-rules.js",
  "assets/js/services/shared-folder-transport.js",
  "assets/js/services/game-online-session.js",
  "assets/js/games/online-lobby.js",
  "assets/js/games/gomoku-online.js",
];
const gameId = "game-gomoku";
const copy = (value) => JSON.parse(JSON.stringify(value));
const win = [105, 0, 106, 16, 107, 32, 108, 49, 109];
const actors = ["a".repeat(32), "b".repeat(32)];
const roomId = "c".repeat(32);
const events = (moves) => {
  const result = [
    {
      roomId,
      seat: 1,
      actorId: actors[1],
      type: "join",
      slot: "join",
      eventId: "d".repeat(32),
      parentId: null,
      payload: "Guest",
    },
  ];
  for (const cell of moves) {
    const number = result.length;
    const seat = (number - 1) % 2;
    result.push({
      roomId,
      seat,
      actorId: actors[seat],
      type: "move",
      slot: "move:" + number,
      eventId: number.toString(16).padStart(32, "0"),
      parentId: number === 1 ? null : result.at(-1).eventId,
      payload: cell,
    });
  }
  return result.map((value) => ({ value }));
};

async function until(check, description) {
  const end = Date.now() + 7000;
  do {
    if (check()) return;
    await delay(20);
  } while (Date.now() < end);
  assert.fail(description);
}

function verifyRules(app) {
  const game = app.games.gomokuOnline;
  const room = {
    game: game.id,
    roomId,
    protocol: 3,
    rules: game.rules,
    code: "ABC",
    creator: actors[0],
    hostName: "Host",
    config: { forbidden: false },
  };
  const replay = (records) =>
    app.services.gameOnlineSession.replay(room, records, game);
  const first = replay(events([]));
  assert.equal(first.state.turn, 0);
  assert.equal(
    game.command(
      room,
      first,
      { seat: 1 },
      { type: "move", cell: 1, head: null },
    ),
    null,
  );
  assert.equal(replay([]).actors[1], undefined);
  assert.equal(
    game.command(
      room,
      replay([]),
      { seat: 0 },
      { type: "move", cell: 1, head: null },
    ),
    null,
  );
  const records = events(win);
  assert.equal(replay(records.toReversed()).state.winner, 0);
  assert.equal(
    replay(events([0, 105, 16, 106, 32, 107, 64, 108, 80, 109])).state.winner,
    1,
  );
  assert.equal(replay(events([105, 105])).conflict, true);
  assert.equal(replay(events([225])).conflict, true);
  assert.equal(replay([...records, records.at(-1)]).conflict, true);
  assert.equal(replay(events([...win, 2])).waiting, true);
  const stale = events([105, 0]);
  stale[2].value.parentId = null;
  assert.equal(replay(stale).conflict, true);
  const forged = events([105]);
  forged[1].value.actorId = actors[1];
  assert.equal(replay(forged).conflict, true);
  assert.equal(
    game.command(
      room,
      replay(events([105])),
      { seat: 1 },
      { type: "move", cell: 0, head: null },
    ),
    null,
  );
  const overline = [105, 0, 106, 16, 107, 32, 109, 49, 110, 65, 108];
  assert.equal(replay(events(overline)).state.winner, 0);
  room.config.forbidden = true;
  assert.equal(replay(events(overline)).conflict, true);
  assert.equal(replay(events(win)).state.winner, 0);

  const black = [],
    white = [];
  for (let cell = 0; cell < 225; cell++) {
    const side = ((cell % 15) + 2 * Math.floor(cell / 15)) % 4 < 2;
    (side ? black : white).push(cell);
  }
  const draw = black.flatMap((cell, i) =>
    i < white.length ? [cell, white[i]] : [cell],
  );
  room.config.forbidden = false;
  assert.equal(replay(events(draw)).state.winner, "draw");
  const archive = app.services.gameArchive;
  const [savedDraw] = archive.normalizeMatches(gameId, [
    {
      id: "online:" + roomId,
      finishedAt: 1,
      config: { mode: "online", human: 2, forbidden: false },
      path: draw,
    },
  ]);
  assert.equal(savedDraw.winner, 0);
  assert.equal(
    archive.restoreRecordedMatch(gameId, savedDraw.config, draw).status,
    "draw",
  );
}

async function player(name, directory) {
  const dom = new JSDOM("<main></main>", {
    url: "https://example.test/",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const { document } = window;
  const container = document.querySelector("main");
  const abort = new window.AbortController();
  const store = memoryStore();
  const directoryId = name;
  let lobby = {
    nickname: name,
    directories: [
      {
        id: directoryId,
        label: "Test server",
        directory,
        address: "192.0.2.1",
      },
    ],
  };
  let picker, registration, session, game, snapshot;
  const text = (key, params) =>
    key.split(".").at(-1) +
    (params ? " " + Object.values(params).join(" ") : "");
  const app = {
    services: {},
    data: {},
    i18n: { t: text },
    games: {
      register(entry) {
        registration = entry;
      },
      createLevelPicker(options) {
        picker = pickerDouble(
          options,
          (tag) => document.createElement(tag),
          (value) => document.createTextNode(value),
        );
        picker.categories.append(picker.historyHost);
        return picker;
      },
      createIcon: () => document.createElement("span"),
      createGomokuEngine: () => ({
        cancel() {},
        search: () =>
          Promise.reject(new Error("Online play must not invoke the engine")),
      }),
    },
    ui: {
      native: {
        createElement: (tag) => document.createElement(tag),
        setGroup() {},
      },
      animationCompat: {
        decode: () => ({ finished: Promise.resolve(), cancel() {} }),
      },
      mountBrushResult: () => ({
        image: new window.Image(),
        wash: document.createElement("span"),
        splash: document.createElement("span"),
        paint() {},
      }),
      createRestartPrompt: () => ({ isOpen: () => false }),
      mountReplayHistory(list, controls) {
        return {
          list(_, __, rows) {
            list.replaceChildren(
              ...rows.map(({ id, label, open }) => {
                const button = document.createElement("button");
                button.dataset.record = id;
                button.textContent = label;
                button.onclick = () => open(button);
                return button;
              }),
            );
          },
          controls(state) {
            controls.replaceChildren();
            if (!state) return;
            for (const name of ["play", "next", "exit"]) {
              const button = document.createElement("button");
              button.dataset.replayAction = name;
              button.onclick = state[name];
              controls.append(button);
            }
          },
          dispose() {},
        };
      },
    },
  };
  const context = vm.createContext({
    WorkTimeApp: app,
    window,
    document,
    Image: window.Image,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    crypto,
    TextEncoder,
    setTimeout,
    clearTimeout,
    structuredClone,
  });
  for (const file of [
    "assets/data/gomoku.js",
    "assets/data/gomoku-legacy.js",
    ...sources,
    "assets/js/services/game-archive.js",
    "assets/js/games/ui.js",
    "assets/js/games/gomoku.js",
  ])
    vm.runInContext(await read(file), context, { filename: file });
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
  const sessions = app.services.gameOnlineSession;
  const open = sessions.open;
  sessions.open = (opts) =>
    (session = open({
      ...opts,
      onChange(value) {
        snapshot = value;
        opts.onChange(value);
      },
    }));
  const key = app.services.gameArchive.keys[gameId];
  const local = () => JSON.parse(window.localStorage.getItem(key));
  const action = (id) => container.querySelector('[data-action="' + id + '"]');
  const category = (id) =>
    Array.from(picker.categories.children)
      .find((button) => button.textContent === id)
      .click();
  const cell = (p) => container.querySelector('[data-square="' + p + '"]');
  const status = (selector) => container.querySelector(selector)?.textContent;
  return {
    app,
    directoryId,
    transfer,
    key,
    window,
    local,
    action,
    category,
    cell,
    begin() {
      return (game = registration.create({ container, signal: abort.signal }));
    },
    get picker() {
      return picker;
    },
    get snapshot() {
      return snapshot;
    },
    status: () => status(".sea-room-status"),
    turn: () => status(".gomoku-status"),
    code: () =>
      container.querySelector(".sea-room-code").textContent.split(" ").at(-1),
    get board() {
      return container.querySelector(".gomoku-play");
    },
    input(code) {
      const input = container.querySelector(".sea-room-join input");
      input.value = code;
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    },
    sync: () => session.syncNow(),
    select: (selector) => container.querySelector(selector),
    dispose() {
      abort.abort();
      game?.dispose();
      window.close();
    },
  };
}

async function verifyInterface(folder) {
  const controls = { permission: true };
  const directory = diskDirectory(folder, controls);
  for (const group of ["rooms", "room-codes", "probes"])
    await directory.getDirectoryHandle(group, { create: true });
  const host = await player("Host", directory);
  const guest = await player("Guest", directory);
  const removed = await player("Removed", directory);
  try {
    verifyRules(host.app);
    const hostGame = host.begin();
    guest.begin();
    removed.begin();
    const seaId = "4".repeat(32);
    const transport = host.transfer.open(directory);
    const seaCode = await transport.reserveRoomCode(seaId);
    await transport.createRoom(seaId, {
      roomId: seaId,
      creator: actors[0],
      protocol: 3,
      hostName: "Captain",
      code: seaCode,
      game: "battleship",
      rules: 1,
      config: { size: 10, rule: "single" },
    });
    await host.transfer.rememberRoom(host.directoryId, seaId, seaCode);
    for (const p of [host, guest]) {
      p.category("online");
      await until(
        () => p.status() === "onlineStatusDirectoryReady",
        "The online server should be selectable",
      );
    }
    const rulesField = host.picker.data.sections[0].fields[0];
    assert.equal(rulesField.value, "off");
    rulesField.onChange("on");
    host.action("online-create").click();
    await until(
      () => host.status() === "onlineStatusWaitingPlayer",
      "Host should wait for a guest",
    );
    assert.equal(host.action("online-enter").hidden, true);
    const { room } = host.snapshot;
    assert.equal(room.config.forbidden, true);
    removed.category("online");
    await until(
      () => removed.status() === "onlineStatusDirectoryReady",
      "Third player selects host",
    );
    removed.action("online-refresh-rooms").click();
    await until(
      () =>
        removed.select(
          '[data-action="online-select-room"][data-value="' + room.code + '"]',
        ),
      "Host room discovered",
    );
    const roomButton = () =>
      removed.select(
        '[data-action="online-select-room"][data-value="' + room.code + '"]',
      );
    roomButton().click();
    await until(
      () => removed.action("online-join").textContent === "onlineConfirmJoin",
      "Discovered room preview",
    );
    roomButton().click();
    await until(
      () => removed.snapshot?.status === "Connected",
      "Third player joined",
    );
    await until(
      () => host.select('[data-action="online-kick"]'),
      "Host sees kick control",
    );
    assert.equal(removed.select('[data-action="online-kick"]'), null);
    host.select('[data-action="online-kick"]').click();
    await until(
      () => removed.snapshot?.status === "Kicked",
      "Removed player notified",
    );
    await until(() => !host.snapshot.view.actors[1], "Seat freed");
    assert.equal(removed.action("online-enter").hidden, true);
    assert.equal(removed.action("online-leave").hidden, true);
    assert.equal(removed.select(".sea-room-browser").hidden, false);
    assert.equal(removed.status(), "kicked");

    const aiDraft = {
      forbidden: false,
      difficulty: "normal",
      human: 2,
      path: [112],
    };
    host.app.services.gameArchive.session().setItem(
      host.key,
      JSON.stringify({
        version: 1,
        current: null,
        drafts: {},
        completed: {},
        match: aiDraft,
      }),
    );
    assert.equal(
      (await host.transfer.readLobby()).directories[0].lastRoom,
      seaId,
    );
    assert.equal(
      (await host.transfer.readLobby("gomoku")).directories[0].lastRoom,
      room.roomId,
    );
    guest.input(seaCode);
    guest.action("online-join").click();
    await until(
      () => guest.status() === "onlineStatusWrongGame",
      "Wrong-game room code must be rejected",
    );
    assert.equal(
      (await guest.transfer.readLobby("gomoku")).directories[0].lastRoom,
      undefined,
    );
    guest.input(host.code().toLowerCase());
    guest.action("online-join").click();
    await until(
      () => guest.action("online-join").textContent === "onlineConfirmJoin",
      "Guest should see the room preview",
    );
    assert.match(
      guest.select(".sea-room-panel").textContent,
      /onlineJoinPreview .*Host forbidden/,
    );
    guest.action("online-join").click();
    await until(
      () => guest.snapshot?.view?.actors?.[1],
      "Guest should claim white",
    );
    await host.sync();
    await until(() => !host.action("online-start").disabled, "Host can start");
    host.action("online-start").click();
    await until(
      () => host.snapshot.view.locked && guest.snapshot.view.locked,
      "Roster locked",
    );
    await until(
      () =>
        !host.action("online-enter").disabled &&
        !guest.action("online-enter").disabled,
      "Both players should be able to enter",
    );
    host.action("online-enter").click();
    guest.action("online-enter").click();
    assert.equal(host.board.hidden, false);
    assert.equal(guest.board.hidden, false);
    assert.equal(host.turn(), "onlineStatusYourTurn");
    assert.equal(guest.turn(), "onlineStatusTheirTurn");
    guest.cell(112).click();
    assert.equal(guest.cell(112).dataset.stone, "0");
    hostGame.pause();
    host.cell(105).click();
    assert.equal(host.cell(105).dataset.stone, "0");
    hostGame.resume();
    await until(
      () => host.turn() === "onlineStatusYourTurn",
      "Resuming should sync before unlocking play",
    );

    controls.failNext = true;
    host.cell(win[0]).click();
    host.cell(111).click();
    assert.equal(host.cell(win[0]).dataset.stone, "0");
    await until(
      () => host.turn() === "onlineStatusIO",
      "A failed write should lock the board",
    );
    assert.equal(host.cell(111).getAttribute("aria-disabled"), "true");
    await host.sync();
    await guest.sync();
    assert.equal(host.cell(win[0]).dataset.stone, "1");
    assert.equal(guest.cell(win[0]).dataset.stone, "1");
    assert.equal(host.cell(111).dataset.stone, "0");

    guest.select('[data-gomoku-action="choose"]').click();
    guest.action("online-leave").click();
    await until(
      () => !guest.action("online-resume").hidden,
      "Guest should have a recent room",
    );
    assert.match(
      guest.select(".sea-resume-card").textContent,
      /onlinePreviousProgress 1/,
    );
    guest.action("online-resume").click();
    await until(
      () =>
        guest.status() === "onlineStatusBothPresent" &&
        !guest.action("online-enter").disabled,
      "Resuming should wait for fresh opponent presence",
    );
    guest.action("online-enter").click();
    assert.equal(guest.cell(win[0]).dataset.stone, "1");

    await directory.getDirectoryHandle("paused", { create: true });
    await guest.sync();
    assert.equal(guest.turn(), "onlineStatusPaused");
    guest.cell(win[1]).click();
    assert.equal(guest.cell(win[1]).dataset.stone, "0");
    await directory.removeEntry("paused");
    await guest.sync();
    for (let i = 1; i < win.length; i++) {
      const [moving, watching] = i % 2 ? [guest, host] : [host, guest];
      await until(
        () =>
          moving.turn() === "onlineStatusYourTurn" &&
          moving.cell(win[i]).getAttribute("aria-disabled") === "false",
        "Expected the next turn to unlock",
      );
      moving.cell(win[i]).click();
      await until(
        () => moving.cell(win[i]).dataset.stone === String((i % 2) + 1),
        "The move should appear after confirmation",
      );
      await watching.sync();
      assert.equal(watching.cell(win[i]).dataset.stone, String((i % 2) + 1));
    }
    await host.sync();
    await guest.sync();
    assert.equal(host.turn(), "matchwon");
    assert.equal(guest.turn(), "matchlost");
    assert.deepEqual(host.local().match, aiDraft);
    const historyId = "online:" + room.roomId;
    for (const [i, p] of [host, guest].entries()) {
      assert.equal(p.local().matchHistory.length, 1);
      const [record] = p.local().matchHistory;
      assert.equal(record.id, historyId);
      assert.equal(record.winner, 1);
      assert.deepEqual(record.config, {
        mode: "online",
        human: i + 1,
        forbidden: true,
      });
      assert.deepEqual(record.path, win);
      assert.ok(Number.isSafeInteger(record.finishedAt));
      const archive = p.app.services.gameArchive;
      const saved = p.local();
      assert.deepEqual(
        copy(archive.normalize(gameId, saved)).matchHistory,
        saved.matchHistory,
      );
      const backup = archive.snapshot();
      assert.deepEqual(
        copy(archive.validate(backup).games[gameId].matchHistory),
        saved.matchHistory,
      );
      archive.session().setItem(
        p.key,
        JSON.stringify({
          version: 1,
          current: null,
          drafts: {},
          completed: {},
        }),
      );
      assert.equal(
        p.local().matchHistory.length,
        1,
        "A later ordinary save should retain the online history",
      );
      p.select('[data-gomoku-action="choose"]').click();
      p.action("online-leave").click();
      await until(
        () => !p.action("online-resume").hidden,
        "Finished room should remain viewable",
      );
      p.action("online-resume").click();
      await until(
        () => !p.board.hidden,
        "A finished room should open without an opponent",
      );
      assert.equal(p.local().matchHistory.length, 1);
      p.select('[data-gomoku-action="choose"]').click();
      p.category("easy");
      const replay = p.select('[data-record="' + historyId + '"]');
      assert.match(
        replay.textContent,
        /online · forbidden · (black|white) (victory|defeat)/,
      );
      replay.click();
      const replayButton = (name) =>
        p.select('[data-replay-action="' + name + '"]');
      for (let i = 0; i < win.length; i++) replayButton("next").click();
      assert.equal(p.cell(win.at(-1)).dataset.stone, "1");
      assert.equal(p.turn(), i ? "matchlost" : "matchwon");
      replayButton("exit").click();
      assert.equal(p.board.hidden, true);
      assert.equal(p.local().matchHistory.length, 1);
    }
  } finally {
    removed.dispose();
    host.dispose();
    guest.dispose();
  }
}

async function verifyPublished() {
  let definition;
  vm.runInNewContext(await read("assets/js/games/catalog.js"), {
    WorkTimeApp: {
      games: {
        define(entries) {
          definition = entries.find(({ id }) => id === gameId);
        },
      },
    },
  });
  assert.deepEqual(
    Array.from(definition.rules).filter((file) => sources.includes(file)),
    sources,
  );
  const manifest = JSON.parse(await read("resource-manifest.json"));
  for (const asset of [
    ...sources,
    definition.source,
    definition.style,
    "assets/css/game-session.css",
  ])
    assert.ok(manifest.resources[asset], asset);
  const context = vm.createContext({ WorkTimeApp: { data: {} } });
  for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    for (const part of [locale, "games/" + locale])
      vm.runInContext(
        await read("assets/js/locales/runtime/" + part + ".js"),
        context,
      );
    const strings = context.WorkTimeApp.data.locales[locale];
    for (const name of [
      "online",
      "onlineRule",
      "onlineHelp",
      "onlineJoinPreview",
      "onlineStatusYourTurn",
      "onlineStatusFinished",
    ])
      assert.ok(strings["games.gomoku." + name], locale + " " + name);
    assert.ok(strings["games.battleship.onlineStatusWrongGame"]);
  }
  const { version } = require("../../../package.json");
  assert.equal(
    JSON.parse(await read(".worktime-installed-version")).version,
    version,
  );
}

(async () => {
  if (published) await verifyPublished();
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "worktime-gomoku-"));
  try {
    await verifyInterface(folder);
    console.log(
      "Gomoku multiplayer rules, room isolation, recovery, finish and offline replay passed.",
    );
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
