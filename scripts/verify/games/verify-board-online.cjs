"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const os = require("node:os");
const { setTimeout: delay } = require("node:timers/promises");
const { JSDOM } = require("jsdom");
const {
  historyDatabase,
} = require("../../lib/rummikub-history-test-store.cjs");
const { setupDouble } = require("../../lib/level-picker-view-double.cjs");
const {
  diskDirectory,
  memoryStore,
} = require("../../lib/game-online-test-fixtures.cjs");

const root = path.resolve(
  __dirname,
  "../../..",
  process.argv.includes("--published") ? "_site" : ".",
);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const copy = (value) =>
  JSON.parse(
    JSON.stringify(value, (key, v) => (key === "game" && v?.fen ? v.fen() : v)),
  );
const games = {
  quoridor: {
    moves: [67, 13, 81],
    cell: ".quoridor-cell",
    back: ".quoridor-actions button:nth-child(2)",
  },
  draughts: {
    moves: [
      [31, 26],
      [16, 21],
    ],
    back: "[data-draughts-action=setup]",
  },
  xiangqi: {
    moves: [
      54 * 90 + 45,
      27 * 90 + 36,
      ...Array(2)
        .fill([82 * 90 + 63, 1 * 90 + 18, 63 * 90 + 82, 18 * 90 + 1])
        .flat(),
    ],
    back: "[data-xiangqi-action=choose]",
  },
  chess: {
    moves: ["f2f3", "e7e5", "g2g4", "d8h4"],
    back: "[data-chess-action=settings]",
  },
  go: {
    moves: [0, 1, "pass", "pass", "confirm", 0, "confirm", "confirm"],
    field: 9,
    back: "[data-go-action=setup]",
  },
  junqi: { cell: ".junqi-cell", back: "[data-junqi-action=setup]" },
  "connect-four": {
    moves: [0, 1, 0, 1, 0, 1, 0],
    cell: ".connect-four-column",
    back: "[data-connect-four-action=setup]",
  },
  reversi: {
    moves: [19, 18],
    cell: ".reversi-cell",
    back: "[data-reversi-action=setup]",
  },
  "chinese-checkers": {
    cell: ".checkers-cell",
    back: "[data-checkers-action=setup]",
  },
  jungle: {
    moves: [
      [42, 35],
      [20, 27],
      [35, 42],
      [27, 20],
      [42, 35],
      [20, 27],
      [35, 42],
      [27, 20],
    ],
    cell: ".jungle-cell",
    back: "[data-jungle-action=settings]",
  },
  "ultimate-ttt": {
    moves: [1, 9],
    cell: ".uttt-cell",
    back: "[data-uttt-action=settings]",
    field: true,
  },
  "dots-and-boxes": {
    moves: [0, 3, 12, 13, 1],
    cell: ".dots-edge",
    back: ".dots-actions button:nth-child(2)",
    field: 3,
  },
};

async function until(check, description) {
  const end = Date.now() + 7000;
  while (!check()) {
    if (Date.now() > end) assert.fail(description);
    await delay(15);
  }
}

// Isolated JS contexts with a DOM double, separate local journals and one disk folder.
function player(id, nickname, directory, deal) {
  const { window } = new JSDOM("<main></main>", { pretendToBeVisual: true });
  const { document } = window;
  const abort = new window.AbortController();
  const container = document.querySelector("main");
  const node = (tag) => document.createElement(tag);
  const app = {
    data: {},
    services: {},
    ui: {
      mountAeroplaneControls: (side) => (props) => {
        side.replaceChildren();
        for (const name of props.online ? ["restart"] : ["start", "online"]) {
          const button = node("button");
          button.dataset.aeroAction = name;
          side.append(button);
        }
      },
      native: { createElement: node, setGroup() {} },
      createGameHelp: () => ({ refresh() {} }),
      createRestartPrompt: () => ({ open() {} }),
      mountGameResult: () => ({ update() {}, focus() {} }),
      mountBrushResult: () => ({ paint() {} }),
      animationCompat: {
        animate: () => ({ finished: Promise.resolve(), cancel() {} }),
      },
    },

    i18n: {
      locale: "zh-CN",
      t: (key, args) =>
        [key.split(".").at(-1), ...Object.values(args ?? {})].join(" "),
    },
  };
  window.Element.prototype.getAnimations = () => [];
  window.Element.prototype.animate = function () {
    const a = { cancel() {} };
    queueMicrotask(() => a.onfinish?.());
    return a;
  };
  const history = historyDatabase();
  const context = vm.createContext({
    indexedDB: history.indexedDB,
    IDBKeyRange: history.IDBKeyRange,
    WorkTimeApp: app,
    window,
    document,
    Image: window.Image,
    getComputedStyle: window.getComputedStyle,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    crypto,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    structuredClone,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    performance,
    AbortController,
    URL,
  });
  if (id === "rummikub") {
    // The rack and board wait for measured tracks before laying out tiles.
    Object.defineProperties(window.HTMLElement.prototype, {
      clientWidth: {
        get() {
          return this.matches(".tm-rack-row, .tm-groups") ? 720 : 0;
        },
      },
      clientHeight: {
        get() {
          return this.matches(".tm-groups") ? 360 : 0;
        },
      },
    });
    context.getComputedStyle = () => ({
      paddingLeft: "0",
      paddingRight: "0",
      columnGap: "6",
      width: "48",
      height: "56",
    });
    window.HTMLElement.prototype.getBoundingClientRect = () => ({
      width: 48,
      height: 56,
      top: 0,
      left: 0,
      right: 48,
      bottom: 56,
    });
  }
  const load = (file) =>
    vm.runInContext(read(file), context, { filename: file });
  load("assets/js/games/registry.js");
  load("assets/js/games/catalog.js");
  const G = app.games;
  const entry = G.get("game-" + id);
  entry.rules.forEach(load);
  load(entry.source);
  let picker, snapshot, session, protocol;
  const saves = [];
  app.services.gameArchive = {
    keys: {},
    session: () => ({
      getItem: () => null,
      setItem: (key, value) => saves.push(value),
    }),
    newMatchSession: () => ({ id: "test" }),
  };
  Object.assign(G, {
    createLevelPicker: (opts) => (picker = setupDouble(opts, node)),
    paintDetailNumbers: (element, value) => (element.textContent = value),
    randomBoardIndex: () => 0,
    createGameSetup: (opts) => (picker = setupDouble(opts, node)),
    createIcon: () => node("i"),
    createThinkingIndicator: () => node("div"),
    createCelebration: () => ({ dispose() {} }),
    createRestartPrompt: () => ({
      isOpen: () => false,
      open: () => assert.fail("online restart"),
    }),
    createCompletionHistory: () => ({ render() {}, pause() {}, dispose() {} }),
    createUltimateTttEngine: () => ({ load: async () => {}, dispose() {} }),
    createThinkTurn: () => assert.fail("AI turn in online game"),
  });
  const store = memoryStore();
  let profile = {
    nickname,
    directories: [
      { id: nickname, label: "Test", directory, address: "192.0.2.1" },
    ],
  };
  const key = "battleship:lobby:v2";
  app.services.sharedFolderTransport.store = () => ({
    async read(k) {
      return k === key ? profile : store.read(k);
    },
    async save(k, value) {
      if (k === key) profile = value;
      else await store.save(k, value);
    },
  });
  const sessions = app.services.gameOnlineSession;
  const open = sessions.open;
  sessions.open = (opts) => {
    protocol = opts.game;
    session = open({
      ...opts,
      onChange(next) {
        snapshot = next;
        opts.onChange(next);
      },
    });
    return session;
  };
  const options = { container, signal: abort.signal };
  if (deal) {
    const rules = G.tableRules(id);
    G.tableRules = () => ({ ...rules, create: (config) => deal(G, config) });
  }
  if (id === "rummikub" && nickname === "Seat0") {
    const controller = new window.AbortController();
    let opened = false;
    const local = G.get(entry.id).create({
      container,
      signal: controller.signal,
      openOnline: () => {
        opened = true;
      },
    });
    const form = container.querySelector(".tm-setup-form");
    assert(form.querySelector('[data-tm="start"]'));
    form.querySelector('[data-tm="online"]').click();
    assert(opened);
    controller.abort();
    local.dispose();
  }
  const table = entry.rules.includes("assets/js/games/table-room.js");
  const instance = table
    ? G.createTableRoom(id, options)
    : G.get(entry.id).create(options);
  const select = (selector) => container.querySelector(selector);
  const control = (name) => select('[data-action="online-' + name + '"]');
  const status = () => select(".sea-room-status")?.textContent;
  const cell = (p) =>
    id === "go"
      ? select('[data-point="' + p + '"]')
      : ["chess", "xiangqi", "draughts"].includes(id)
        ? select('[data-square="' + p + '"]')
        : id === "jungle"
          ? select('.jungle-cell[data-square="' + p + '"]')
          : container.querySelectorAll(games[id].cell)[p];
  return {
    G,
    history: app.services.rummikubHistory,
    picker,
    instance,
    select,
    all: (selector) => [...container.querySelectorAll(selector)],
    control,
    status,
    saves,
    cell,
    state: () => snapshot?.view?.state,
    snapshot: () => snapshot,
    submit: (move) =>
      session.submit({ type: "move", move, head: snapshot.view.state.head }),
    get room() {
      return snapshot.room;
    },
    get protocol() {
      return protocol;
    },
    sync: () => session.syncNow(),
    replay: (entries) => sessions.replay(snapshot.room, entries, protocol),
    move(move) {
      if (id === "junqi") return cell(move[0]).click();
      if (id === "go" && typeof move === "string")
        return select('[data-go-action="' + move + '"]').click();
      if (id === "quoridor" && move === 81) {
        select(".quoridor-tools button:nth-child(2)").click();
        select(".quoridor-slot").click();
        select(".quoridor-slot").click();
        return;
      }
      if (id === "xiangqi") move = G.xiangqiRules.decode(move);
      if (id === "chess") move = move.match(/../g);
      for (const p of [move].flat()) cell(p).click();
    },
    async lobby() {
      if (id === "aeroplane") select("[data-aero-action=online]").click();
      else if (!table)
        picker.data.categories.find((c) => c.id === "online").run();
      await until(
        () => status() === "onlineStatusDirectoryReady",
        id + " lobby: " + status(),
      );
    },
    dispose() {
      abort.abort();
      instance.dispose();
      window.close();
    },
  };
}

function verifyProtocol(host, first) {
  const { protocol, room } = host;
  const join = {
    roomId: room.roomId,
    seat: 1,
    type: "join",
    slot: "join",
    eventId: "a".repeat(32),
    actorId: "b".repeat(32),
    parentId: null,
    payload: "Peer",
  };
  if (room.managedLobby) join.slot = "join:" + join.actorId;
  const entries = [{ value: join }];
  if (room.managedLobby)
    entries.push({
      value: {
        roomId: room.roomId,
        seat: 0,
        type: "roster",
        slot: "roster",
        eventId: "d".repeat(32),
        actorId: room.creator,
        parentId: null,
        payload: [join.actorId],
      },
    });
  const start = host.replay(entries);
  const action = { type: "move", move: first, head: null };
  assert.equal(protocol.command(room, start, { seat: 1 }, action), null);
  assert.equal(
    protocol.command(room, host.replay([]), { seat: 0 }, action),
    null,
  );
  assert.equal(
    protocol.command(
      room,
      start,
      { seat: 0 },
      { ...action, head: "f".repeat(32) },
    ),
    null,
  );
  assert.equal(protocol.validConfig(null), false);
  assert.equal(protocol.validConfig({ invalid: 1 }), false);
  const valid = protocol.command(room, start, { seat: 0 }, action);
  const event = {
    ...valid.event,
    roomId: room.roomId,
    eventId: "c".repeat(32),
    actorId: room.creator,
    seat: 0,
  };
  for (const invalid of [
    { actorId: join.actorId },
    { seat: 1 },
    { parentId: join.eventId },
    { payload: null },
    { payload: 999 },
    { payload: [0, 1, 2] },
  ])
    assert(
      host.replay([...entries, { value: { ...event, ...invalid } }]).conflict,
    );
  assert(
    host.replay([...entries, { value: event }, { value: event }]).conflict,
  );
  assert.deepEqual(
    copy(host.replay([{ value: event }, ...entries]).state.path),
    [first],
  );

  if (protocol.id === "reversi") {
    // Choosing the lowest legal square forces passes in this deterministic game.
    let view = start,
      passed = false;
    while (view.state.winner === null) {
      const { turn, head, position } = view.state;
      const move = position.legal[0].square;
      const { event } = protocol.command(
        room,
        view,
        { seat: turn },
        { type: "move", move, head },
      );
      entries.push({
        value: {
          ...event,
          roomId: room.roomId,
          eventId: entries.length.toString(16).padStart(32, "0"),
          actorId: view.actors[turn],
          seat: turn,
        },
      });
      view = host.replay(entries);
      assert(!view.conflict);
      if (view.state.position.passed) {
        passed = true;
        assert.equal(view.state.turn, turn);
      }
    }
    assert(passed);
    assert.equal(view.state.winner, view.state.position.winner - 1);
  }
}

async function verify(id, spec, directory, controls) {
  const host = player(id, "Host", directory),
    guest = player(id, "Guest", directory);
  try {
    const both = [host, guest];
    // Keep a local position open behind the room.
    if (id === "reversi") {
      host.picker.data.categories.find((c) => c.id === "local").run();
      host.move(26);
      host.select(spec.back).click();
    }
    const saved = host.saves.slice();
    await Promise.all(both.map((p) => p.lobby()));
    if (spec.field) host.picker.data.sections[0].fields[0].onChange(spec.field);
    host.control("create").click();
    await until(
      () =>
        host.snapshot()?.status === "Connected" &&
        (host.room.managedLobby ||
          host.status() === "onlineStatusWaitingPlayer"),
      id + " creation",
    );
    assert.equal(host.room.game, id);
    assert.equal(host.control("enter").hidden, true);
    guest.select(".sea-room-join input").value = host.room.code;
    guest.control("join").click();
    await until(
      () => guest.control("join").textContent === "onlineConfirmJoin",
      "join preview",
    );
    guest.control("join").click();
    if (host.room.managedLobby) {
      await until(
        () => !host.control("start").disabled,
        id + " host can lock roster",
      );
      host.control("start").click();
    }
    await until(
      () => !guest.control("enter").hidden && !guest.control("enter").disabled,
      "join confirmed",
    );
    await host.sync();
    for (const player of both) {
      player.control("enter").click();
      assert(player.picker.page.hidden);
      if (spec.field)
        assert.equal(Object.values(player.room.config)[0], spec.field);
    }
    let moves = spec.moves;
    if (id === "junqi") {
      const pieces = host.state().position.unseen;
      moves = [
        [0, pieces[0]],
        [1, pieces[1]],
      ];
    }
    if (!moves) {
      const R = host.G.chineseCheckersRules;
      const first = R.moves(R.create().board, 1)[0];
      moves = copy([first, R.moves(R.play(R.create(), first).board, 2)[0]]);
    }
    verifyProtocol(host, moves[0]);
    guest.move(moves[0]);
    host.instance.pause();
    host.move(moves[0]);
    assert.equal(host.state().path.length, 0);
    host.instance.resume();
    await host.sync();
    for (const [i, move] of moves.entries()) {
      const seat = host.state().turn;
      const player = both[seat],
        peer = both[1 - seat];
      const fail = id === "connect-four" && i === 0;
      if (id === "dots-and-boxes" && i === 3) peer.instance.pause();
      controls.failNext = fail;
      player.move(move);
      player.move(move);
      if (fail) {
        await until(
          () =>
            player.select(".gomoku-status").textContent === "onlineStatusIO",
          "failed write",
        );
        assert.equal(player.state().path.length, 0);
        await player.sync();
      }
      await until(
        () => player.state().path.length === i + 1,
        id + " move " + i,
      );
      if (id === "dots-and-boxes" && i === 3) {
        assert.equal(player.state().turn, seat);
        continue;
      }
      if (id === "dots-and-boxes" && i === 4) peer.instance.resume();
      await peer.sync();
      assert.deepEqual(copy(player.state()), copy(peer.state()));
      const full = player.replay(
        player.snapshot().view.accepted.map((value) => ({ value })),
      );
      assert.deepEqual(
        copy(player.state()),
        copy(full.state),
        id + " incremental / full replay",
      );
      assert.deepEqual(copy(player.state().path), moves.slice(0, i + 1));

      for (const p of both) {
        if (id === "quoridor") {
          if (move < 81)
            assert.equal(
              p.cell(move).dataset.side,
              String(seat === 0 ? 1 : -1),
            );
          else assert(p.select(".quoridor-wall"));
          continue;
        }
        if (id === "go" && i > 1) continue;
        const target = p.cell(
          id === "junqi"
            ? move[0]
            : id === "chess"
              ? move.slice(2)
              : id === "xiangqi"
                ? move % 90
                : [move].flat().at(-1),
        );
        if (["chess", "draughts", "go"].includes(id))
          assert(target.classList.contains("last"), id + " last");
        else if (id === "xiangqi")
          assert(target.classList.contains("is-last-to"));
        else if (id === "connect-four")
          assert(target.querySelector(".is-last"));
        else if (id === "jungle") assert.equal(target.dataset.lastMove, "to");
        else assert(target.classList.contains("is-last"), id + " last move");
      }
    }
    if (id === "connect-four") {
      assert.equal(host.state().winner, 0);
      guest.move(3);
      await guest.sync();
      assert.equal(guest.state().path.length, 7);
    }
    if (id === "jungle") {
      assert.equal(host.state().winner, "draw");
      assert.equal(guest.select(".jungle-result").dataset.outcome, "draw");
    }
    if (id === "xiangqi") assert.equal(host.state().winner, "draw");
    if (id === "chess" || id === "go")
      assert.equal(host.state().winner, spec.winner ?? 1);
    guest.select(spec.back).click();
    assert(!guest.picker.page.hidden);
    guest.control("leave").click();
    await until(() => !guest.control("resume").hidden, id + " previous match");
    if (id === "connect-four" || id === "reversi") {
      guest.control("resume").click();
      if (id === "reversi") {
        await until(
          () => guest.status() === "onlineStatusBothPresent",
          "peer presence",
        );
        guest.control("enter").click();
      }
      await until(() => guest.picker.page.hidden, "room re-entry");
      assert.deepEqual(copy(guest.state().path), moves);
    }
    host.select(spec.back).click();
    const category = id === "chess" ? "versus" : "ai";
    host.picker.data.onCategoryChange(category);
    assert.equal(host.picker.data.selectedCategoryId, category);
    assert.deepEqual(host.saves, saved);
    assert.equal(guest.saves.length, 0);
    if (id === "reversi") {
      host.picker.data.onReturn();
      assert.equal(host.cell(26).dataset.stone, "1");
      assert.equal(host.cell(19).dataset.stone, "0");
    }
    console.log(id + " online verified");
  } finally {
    host.dispose();
    guest.dispose();
  }
}

async function verifyPlanes(count, directory) {
  const players = Array.from({ length: count + 1 }, (_, i) =>
    player("aeroplane", "Player" + i, directory),
  );
  const late = players.pop();
  const [host, ...guests] = players;
  async function join(p) {
    p.select(".sea-room-join input").value = host.room.code;
    p.control("join").click();
    await until(
      () => p.control("join").textContent === "onlineConfirmJoin",
      "plane preview",
    );
    p.control("join").click();
  }
  try {
    await Promise.all([...players, late].map((p) => p.lobby()));
    host.picker.data.sections[0].fields[0].onChange(count);
    host.control("create").click();
    await until(
      () =>
        host.snapshot()?.status === "Connected" &&
        (host.room.managedLobby || host.status() === "waitingPlayers"),
      "plane creation",
    );
    await Promise.all(guests.map(join));
    await until(
      () => guests.every((p) => p.snapshot()?.status === "Connected"),
      "plane claims",
    );
    if (host.room.managedLobby) {
      await until(
        () => !host.control("start").disabled,
        "host can lock plane roster",
      );
      host.control("start").click();
      await until(() => host.snapshot()?.view?.locked, "plane roster locked");
    }
    await host.sync();
    assert(host.snapshot().view.locked);
    await Promise.all(guests.map((p) => p.sync()));
    players.sort((a, b) => a.snapshot().local.seat - b.snapshot().local.seat);
    const roster = host.snapshot().view;
    assert.equal(roster.actors.length, count);
    assert.equal(new Set(roster.names).size, count);
    for (const [seat, p] of players.entries()) {
      assert.equal(p.snapshot().local.seat, seat);
      assert.deepEqual(copy(p.snapshot().view.actors), copy(roster.actors));
      p.control("enter").click();
      assert(p.picker.page.hidden);
      assert.equal(p.select(".aero-dice").disabled, seat !== 0);
    }
    await join(late);
    await until(() => late.snapshot()?.status === "RoomFull", "full room");
    await players[1].submit(6);
    await host.submit(7);
    assert.equal(host.state().path.length, 0);
    host.G.randomBoardIndex = () => 5;
    host.select(".aero-dice").click();
    await until(() => host.state().path.length === 1, "first roll");
    host.G.randomBoardIndex = () => 0;
    await until(
      () => !host.select('[data-plane="0"]').disabled,
      "plane enabled",
    );
    host.select('[data-plane="0"]').click();
    await until(() => host.state().path.length === 2, "takeoff");
    assert.equal(host.state().turn, 0);
    for (const [seat, p] of players.entries()) {
      await p.sync();
      await until(
        () => !p.select(".aero-dice").disabled,
        "player " + seat + " roll enabled",
      );
      p.select(".aero-dice").click();
      await until(
        () => p.state().path.length === (seat === 0 ? 3 : 4 + seat),
        "plane turn " + seat,
      );
      if (seat === 0) {
        await until(
          () => !p.select('[data-plane="0"]').disabled,
          "moving plane",
        );
        p.select('[data-plane="0"]').click();
        await until(() => p.state().path.length === 4, "first flight");
      }
    }
    await host.sync();
    // The host is the only device that can play unfilled seats.
    if (count < 4) {
      assert.equal(host.state().turn, 0);
      assert.equal(host.state().position.turn, count);
      await until(() => host.state().path.length === 7, "computer rolls");
    }
    for (const p of players) {
      await p.sync();
      assert.deepEqual(copy(p.state()), copy(host.state()));
      assert.deepEqual(p.saves, []);
    }
    const guest = players.at(-1);
    guest.instance.pause();
    guest.instance.resume();
    await guest.sync();
    assert.equal(guest.snapshot().local.seat, count - 1);
    guest.select("[data-aero-action=restart]").click();
    assert(!guest.picker.page.hidden);
    if (count === 4) {
      guest.control("leave").click();
      await until(() => !guest.control("resume").hidden, "plane resume");
      guest.control("resume").click();
      await until(() => guest.status() === "allPresent", "plane presence");
      guest.control("enter").click();
      await until(() => guest.picker.page.hidden, "plane re-entry");
      assert.equal(guest.snapshot().local.seat, 3);
      assert.deepEqual(copy(guest.state()), copy(host.state()));
      guest.select("[data-aero-action=restart]").click();
    }
    guest.picker.data.onCategoryChange("local");
    assert(guest.picker.page.hidden);
    assert(!guest.select(".aero-workspace").hidden);
    console.log("aeroplane " + count + " online verified");
  } finally {
    for (const p of [...players, late]) p.dispose();
  }
}

async function main() {
  const folder = fs.mkdtempSync(
    path.join(os.tmpdir(), "hworktime-board-online-"),
  );
  try {
    const controls = { permission: true };
    const directory = diskDirectory(folder, controls);
    for (const name of ["rooms", "room-codes", "probes"])
      await directory.getDirectoryHandle(name, { create: true });
    const tables = require("./table-online-cases.cjs");
    await tables({ player, directory, until, copy, controls });
    if (process.argv.includes("--tables")) return;
    for (const count of [2, 3, 4]) await verifyPlanes(count, directory);
    for (const [id, spec] of Object.entries(games))
      await verify(id, spec, directory, controls);
    await verify(
      "chess",
      {
        ...games.chess,
        moves: ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"],
        winner: "draw",
      },
      directory,
      controls,
    );
  } finally {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
