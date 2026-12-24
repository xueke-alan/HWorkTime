"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { Worker } = require("node:worker_threads");
const acorn = require("acorn");
const postcss = require("postcss");

const root = path.resolve(__dirname, "../../..");
const published = process.argv.includes("--published");
const site = published ? path.join(root, "_site") : root;
const read = (asset) => fs.readFileSync(path.join(site, asset), "utf8");
const clean = (value) => JSON.parse(JSON.stringify(value));
const context = vm.createContext({
  WorkTimeApp: { games: {}, services: {} },
  performance,
  setTimeout,
  clearTimeout,
});
const load = (asset) =>
  vm.runInContext(read(asset), context, { filename: asset });
for (const module of ["rules", "ai", "engine", "grid"])
  load(`assets/js/games/rummikub-${module}.js`);
load("assets/js/services/game-archive.js");
const {
  rummikubRules: rules,
  rummikubAi: ai,
  rummikubGrid: grid,
  rummikubEngine: engine,
} = context.WorkTimeApp.games;
const { gameArchive: archive } = context.WorkTimeApp.services;
const [joker, second] = rules.jokerIds;
const [red, blue, black, orange] = rules.colors.map(
  (_, color) => (rank, copy) => rules.tileId(color, rank, copy),
);
const face = (id) => rules.tiles[id].face;
const deck = rules.tiles.map(({ id }) => id);
const run = (tile, ...ranks) => ranks.map((rank) => tile(rank));
const action = (board, faces = {}) => ({ type: "play", board, faces });

function fixture(hands, board = [], settings = {}) {
  const used = new Set([...hands.flat(), ...board.flat()]);
  return {
    ...rules.create(hands.length),
    hands,
    deck: deck.filter((id) => !used.has(id)),
    board,
    opened: hands.map(() => Boolean(board.length)),
    turn: 0,
    ...settings,
  };
}

const first = (view) => {
  for (const candidate of ai.search(view)) if (candidate) return candidate;
  return null;
};
const valid = (view, play) =>
  rules
    .playOptions(view, play.board)
    .some(
      ({ faces }) =>
        Object.keys(faces).length === Object.keys(play.faces).length &&
        Object.keys(faces).every((id) => faces[id] === play.faces[id]),
    );

test("deals 106 unique tiles, starts with highest draw, and restores the deal", () => {
  for (const seats of [2, 3, 4]) {
    const starters = new Set();
    for (let index = 1; index <= 60; index++) {
      const seed = (index * 0x9e3779b9) >>> 0;
      const state = rules.create(seats, "normal", seed);
      starters.add(state.turn);
      assert.equal(
        state.hands.every((hand) => hand.length === 14),
        true,
      );
      assert.equal(state.deck.length, 106 - 14 * seats);
      assert.equal(new Set([...state.hands.flat(), ...state.deck]).size, 106);
      assert.equal(state.timed, true);
      assert.deepEqual(clean(rules.restore(state)), clean(state));
    }
    assert.equal(starters.size, seats);
  }
  const firstDeal = rules.create(4, "normal", 19);
  assert.deepEqual(clean(firstDeal), clean(rules.create(4, "normal", 19)));
  assert.equal(rules.points([joker, second]), 60);
  assert.equal(
    rules.restore({
      ...firstDeal,
      deck: [...firstDeal.deck.slice(1), firstDeal.hands[0][0]],
    }),
    null,
  );
});

test("opens with at least thirty points of rack tiles; a joker uses its represented value", () => {
  const rack = [red(9), red(10), joker, blue(11), blue(12), second];
  const table = [run(orange, 3, 4, 5)];
  const state = fixture([rack, [black(1)]], table, { opened: [false, true] });
  const opening = [...table, [red(9), red(10), joker]];
  assert.equal(
    rules.apply(state, action(opening, { [joker]: face(red(8)) })),
    null,
  );
  assert.equal(
    rules.apply(
      state,
      action([...table, [joker, red(9), red(10)]], { [joker]: face(red(8)) }),
    ),
    null,
  );
  const next = rules.apply(state, action(opening, { [joker]: face(red(11)) }));
  assert.equal(next.opened[0], true);
  assert.equal(next.hands[0].includes(joker), false);
  const below = fixture([[red(2), red(3), joker], [blue(6)]]);
  assert.equal(first(rules.view(below)), null);
  assert.equal(rules.openingProgress([opening[1]], rack), 30);
  assert.equal(rules.groupKind(run(red, 12, 13, 1)), null);
  assert.equal(rules.groupKind([red(3), red(3, 1), blue(3)]), null);
  assert.equal(rules.groupKind([red(3), blue(3), black(3), orange(3)]), "set");
  assert.equal(
    rules.playOptions(rules.view(state), [[...table[0], red(9)], opening[1]])
      .length,
    0,
  );
  const ambiguous = fixture([[blue(10), joker, second], [red(1)]]);
  assert.ok(
    rules.playOptions(rules.view(ambiguous), [[blue(10), joker, second]])
      .length > 1,
  );
});

test("supports the four joker release patterns and rejects silently changing a joker in place", () => {
  const examples = [
    {
      board: [[red(3), blue(3), joker]],
      old: black(3),
      newBoard: [
        [red(3), blue(3), orange(3)],
        [joker, red(11), red(12)],
      ],
      hand: [orange(3), red(11), red(12)],
      next: red(10),
    },
    {
      board: [[red(2), red(3), joker, red(5), red(6)]],
      old: red(4),
      newBoard: [
        run(red, 1, 2, 3),
        run(red, 5, 6, 7),
        [joker, blue(11), blue(12)],
      ],
      hand: [red(1), red(7), blue(11), blue(12)],
      next: blue(10),
    },
    {
      board: [[blue(6), blue(7), joker]],
      old: blue(8),
      newBoard: [run(blue, 5, 6, 7), [red(10), black(10), joker]],
      hand: [blue(5), red(10), black(10)],
      next: blue(10),
    },
    {
      board: [
        [black(1), black(2), joker],
        [red(1), blue(1), orange(1)],
        [red(2), blue(2), orange(2)],
      ],
      old: black(3),
      newBoard: [
        [red(1), blue(1), orange(1), black(1)],
        [red(2), blue(2), orange(2), black(2)],
        [joker, black(10), black(11)],
      ],
      hand: run(black, 10, 11),
      next: black(9),
    },
  ];
  for (const example of examples) {
    const state = fixture([example.hand, [blue(13)]], example.board, {
      faces: { [joker]: face(example.old) },
    });
    const confirmed = rules.apply(
      state,
      action(example.newBoard, { [joker]: face(example.next) }),
    );
    assert.ok(confirmed);
    assert.equal(confirmed.hands[0].length, 0);
    assert.ok(rules.restore(confirmed));
  }
  const original = [[joker, red(11), red(12)]];
  const set = run(red, 4, 5, 6);
  const state = fixture([set, [blue(1)]], original, {
    faces: { [joker]: face(red(10)) },
  });
  assert.equal(
    rules.apply(
      state,
      action([[red(11), red(12), joker], set], { [joker]: face(red(13)) }),
    ),
    null,
  );
  assert.equal(rules.apply(state, action([set])), null);
  assert.equal(
    rules.apply(
      state,
      action([...original, set, set], { [joker]: face(red(10)) }),
    ),
    null,
  );
  assert.ok(
    rules.apply(state, action([...original, set], { [joker]: face(red(10)) })),
  );
});

test("draw ends the turn; timeout rolls back table edits and draws up to three", () => {
  const board = [run(red, 1, 2, 3)];
  const state = fixture([[blue(1)], [blue(2)]], board);
  const drawn = rules.apply(state, { type: "draw", incomplete: true });
  assert.equal(drawn.hands[0].length, 2);
  assert.equal(drawn.turn, 1);
  assert.deepEqual(clean(drawn.board), board);
  const penalized = rules.apply(state, { type: "timeout", incomplete: true });
  assert.equal(penalized.hands[0].length, 4);
  assert.deepEqual(clean(penalized.board), board);
  assert.equal(
    rules.apply(state, { type: "timeout", incomplete: false }).hands[0].length,
    2,
  );
  assert.equal(
    rules.apply(
      { ...state, deck: state.deck.slice(0, 2) },
      { type: "timeout", incomplete: true },
    ).hands[0].length,
    3,
  );
  assert.equal(
    rules.apply(
      { ...state, timed: false },
      { type: "timeout", incomplete: true },
    ),
    null,
  );
  assert.equal(rules.apply(state, { type: "pass" }), null);
});

test("empty stock triggers adjudication and only a confirmed block scores the game", () => {
  let state = {
    ...fixture([[red(1)], [blue(1)], [black(5), joker]]),
    deck: [],
  };
  for (let seat = 0; seat < 3; seat++)
    state = rules.apply(state, { type: "pass" });
  assert.equal(rules.checking(state), true);
  assert.equal(rules.result(state), null);
  assert.equal(rules.apply(state, { type: "pass" }), null);
  assert.equal(rules.resolveBlocked(state, true).passes, 0);
  const result = rules.result(rules.resolveBlocked(state, false));
  assert.deepEqual(clean(result.handPoints), [1, 1, 35]);
  assert.deepEqual(clean(result.winners), [0, 1]);
  assert.deepEqual(clean(result.scores), [17, 17, -34]);
});

test("counts games per round, preserves results across games, and compares wins then points", () => {
  for (const seats of [2, 3, 4]) {
    let state = rules.create(seats, "hard", 99, false, 2);
    for (let index = 0; index < 2 * seats; index++) {
      const placed = run(red, 9, 10, 11);
      const ended = rules.apply(
        fixture(
          [
            placed,
            ...Array.from({ length: seats - 1 }, (_, seat) => [blue(seat + 1)]),
          ],
          [],
          {
            rounds: state.rounds,
            results: state.results,
            difficulty: state.difficulty,
            timed: state.timed,
          },
        ),
        action([placed]),
      );
      assert.equal(rules.standings(ended).wins[0], index + 1);
      assert.equal(rules.matchFinished(ended), index === 2 * seats - 1);
      assert.deepEqual(clean(rules.result(ended).winners), [0]);
      assert.ok(rules.restore(ended));
      state = rules.nextGame(ended, 100 + index);
      if (state) assert.equal(state.results.length, index + 1);
    }
    assert.equal(state, null);
  }
  const seed = rules.create(2, "normal", 8, false, 2);
  assert.deepEqual(
    clean(
      rules.standings({
        ...seed,
        results: [
          [0, 3],
          [3, 0],
        ],
      }).winners,
    ),
    [0, 1],
  );
  assert.deepEqual(
    clean(
      rules.standings({
        ...seed,
        results: [
          [0, 5],
          [3, 0],
        ],
      }).winners,
    ),
    [0],
  );
  assert.deepEqual(
    clean(
      rules.standings({
        ...seed,
        results: [
          [0, 5],
          [30, 0],
          [0, 5],
        ],
      }).winners,
    ),
    [0],
  );
});

test("round-trips a draft with joker choice and clock, and keeps older backups importable", async () => {
  const state = fixture([[red(10), blue(10), joker], [blue(1)]]);
  const draft = [
    [26, red(10)],
    [27, blue(10)],
    [28, joker],
  ];
  const envelope = {
    version: 1,
    state,
    layout: [],
    draft,
    draftChoice: 1,
    clock: { remaining: 34_450, deadline: null },
  };
  const id = "game-rummikub";
  const migrated = {
    ...envelope,
    layoutVersion: grid.layoutVersion,
    draft: draft.map(([, id], column) => [grid.slotForCell(2, column), id]),
  };
  assert.deepEqual(clean(archive.normalize(id, envelope)), clean(migrated));
  const rackLayout = {
    mode: "sets",
    rows: [[[null, red(10), blue(10)]], [[null], [joker]]],
  };
  assert.deepEqual(
    clean(archive.normalize(id, { ...envelope, rackLayout })),
    clean({
      ...migrated,
      rackLayout: { mode: "sets", rows: [[[red(10), blue(10)]], [[joker]]] },
    }),
  );
  assert.deepEqual(
    clean(
      archive.normalize(id, {
        ...envelope,
        rackLayout: {
          ...rackLayout,
          rows: [[[red(10), red(10)]], [[joker]]],
        },
      }),
    ),
    clean(migrated),
  );
  assert.throws(
    () => archive.normalize(id, { ...envelope, draft: [[0, blue(1)]] }),
    { code: "invalid" },
  );
  assert.throws(() => archive.normalize(id, { ...envelope, draftChoice: 4 }), {
    code: "invalid",
  });
  assert.throws(
    () =>
      archive.normalize(id, {
        ...envelope,
        clock: { remaining: 60_001, deadline: null },
      }),
    { code: "invalid" },
  );
  const timed = {
    ...envelope,
    clock: { remaining: 34_450, deadline: 1700000000000 },
  };
  assert.deepEqual(clean(archive.normalize(id, timed).clock), timed.clock);

  const storage = new Map([["worktime.games.tile-meld.v1", "old local data"]]);
  const owner = archive.create(() => ({
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  }));
  owner.session().setItem(archive.keys[id], JSON.stringify(envelope));
  assert.equal(owner.progressSummary(id).kind, "saved");
  const value = owner.snapshot();
  value.games["game-tile-meld"] = { state: "retired" };
  assert.deepEqual(Object.keys(archive.validate(value).games), [id]);
  await owner.replace(value, async () => ({ persisted: true }));
  assert.deepEqual(clean(owner.snapshot().games[id]), clean(migrated));
  assert.equal(storage.get("worktime.games.tile-meld.v1"), "old local data");

  const raw = Object.fromEntries(
    Object.keys(archive.keys)
      .filter((entry) => entry !== id)
      .map((entry) => [entry, null]),
  );
  storage.set(
    archive.JOURNAL,
    JSON.stringify({
      version: 1,
      revision: "legacy",
      before: { ...raw, "game-tile-meld": "old" },
    }),
  );
  owner.recover();
  assert.equal(storage.has(archive.JOURNAL), false);
  assert.deepEqual(clean(owner.snapshot().games[id]), clean(migrated));
});

test("the rack puts complete melds first and keeps all loose cards together", () => {
  const hand = [
    black(2),
    blue(2),
    orange(6),
    black(9, 1),
    red(5),
    red(9),
    orange(9),
    red(2),
    black(9),
    blue(4),
  ];
  const sameRank = grid.handGroups(hand, "sets");
  assert.deepEqual(clean(sameRank.melds), [
    [red(2), blue(2), black(2)],
    [red(9), black(9, 1), orange(9)],
  ]);
  assert.deepEqual(clean(sameRank.loose), [
    blue(4),
    red(5),
    orange(6),
    black(9),
  ]);

  // Two complete runs cover all six tiles; a single run of four leaves two spare.
  const duplicateRuns = [red(1), red(2), red(2, 1), red(3), red(3, 1), red(4)];
  const duplicateSets = [
    red(7),
    red(7, 1),
    blue(7),
    blue(7, 1),
    black(7),
    orange(7),
  ];
  for (const [cards, mode, kind] of [
    [duplicateRuns, "runs", "run"],
    [duplicateSets, "sets", "set"],
  ]) {
    const { melds, loose } = grid.handGroups(cards, mode);
    assert.equal(melds.length, 2);
    assert.ok(melds.every((group) => rules.groupKind(group) === kind));
    assert.deepEqual(clean(melds.flat().sort(rules.order)), cards);
    assert.equal(loose.length, 0);
  }

  const wild = grid.handGroups(
    [red(1), red(3), blue(9), blue(11), joker, second],
    "runs",
  );
  assert.deepEqual(clean(wild.melds), [
    [red(1), joker, red(3)],
    [blue(9), second, blue(11)],
  ]);
  assert.equal(wild.loose.length, 0);
});

test("rack grooves fill left to right before continuing on the second row", () => {
  const first = run(red, 1, 2, 3);
  const second = run(blue, 9, 10, 11);
  const loose = [red(9), black(8), orange(3), joker];
  const hand = { melds: [first, second], loose };
  const rows = (width) => clean(grid.handRows(hand, width, 50, 5, 15));
  assert.deepEqual(rows(405), [
    [first, second, loose.slice(0, 1)],
    [loose.slice(1)],
  ]);
  assert.deepEqual(rows(250), [[first], [second, loose]]);
  assert.deepEqual(rows(150), [[first], [second, loose]]);
  assert.deepEqual(clean(grid.handRows({ melds: [], loose }, 110, 50, 5, 15)), [
    [loose.slice(0, 2)],
    [loose.slice(2)],
  ]);
  assert.deepEqual(
    clean(grid.handRows({ melds: [], loose: [] }, 300, 50, 5, 15)),
    [[], []],
  );
});

test("the rack keeps staged positions and re-sorts on confirmed plays and draws", () => {
  const existing = run(blue, 9, 10, 11);
  const played = run(red, 9, 10, 11);
  const kept = [red(4), red(5), red(6), blue(4), black(4)];
  const hand = [...played, ...kept];
  const state = fixture([hand, [orange(5)]], [existing]);
  const drawn = orange(4);
  state.deck = [...state.deck.filter((id) => id !== drawn), drawn];

  function controller(mode) {
    let savedRack;
    let finishPan;
    const listeners = {};
    const emit = (type, target, extra = {}) =>
      listeners[type]({ target, detail: 1, ...extra });
    const cellAt = (slot) =>
      game.boardView.canvas.children.find(
        ({ dataset }) => dataset.slot === slot,
      );
    const game = vm.createContext({
      rules,
      grid,
      state,
      signal: {},
      shellPaused: false,
      setup: false,
      confirming: false,
      helpOpen: false,
      computerPlay: null,
      blocked: () => false,
      root: {
        addEventListener(type, listener) {
          listeners[type] = listener;
        },
      },
      selected: new Set(),
      boardView: null,
      boardColumn: 0,
      boardRow: 0,
      boardPan: null,
      ignorePanClick: false,
      clearFlights() {},
      committedCells: new Map(existing.map((id, slot) => [slot, id])),
      rackLayout: {
        mode,
        rows: [
          [[played[0], kept[0], played[1]]],
          [[played[2], ...kept.slice(1)]],
        ],
      },
      rackSortPending: false,
      handSort: mode,
      clock: null,
      tick: null,
      setTimeout(callback) {
        finishPan = callback;
      },
      clearTimeout() {},
      newClock: () => null,
      schedule() {},
      sizeBoard() {},
      editable: () => true,
      t: (key) => key,
      getComputedStyle: () => ({
        paddingLeft: "5",
        paddingRight: "5",
        columnGap: "5",
      }),
      node(tag, className, parent) {
        const element = {
          className,
          classList: new Set(),
          children: [],
          dataset: {},
          attributes: {},
          style: { setProperty() {} },
          setAttribute(name, value) {
            this.attributes[name] = value;
          },
          removeAttribute(name) {
            if (name === "data-preview") delete this.dataset.preview;
          },
          contains(child) {
            return (
              this === child ||
              this.children.some((element) => element.contains(child))
            );
          },
          closest(selector) {
            if (selector === "[data-tile-id]")
              return this.dataset.tileId === undefined ? null : this;
            if (tag !== "button") return null;
            return selector === "button[data-tm]" || this.dataset.tm === "cell"
              ? this
              : null;
          },
          setPointerCapture() {},
          hasPointerCapture: () => false,
          getBoundingClientRect: () => ({ width: 50 }),
          remove() {
            parent.children.splice(parent.children.indexOf(element), 1);
          },
        };
        parent?.children.push(element);
        return element;
      },
      button(parent, code, label, disabled, value) {
        const button = game.node("button", "", parent);
        button.dataset.tm = code;
        button.dataset.value = value;
        button.disabled = disabled;
        return button;
      },
      tile(parent, id, action, disabled, sample) {
        const card = game.node("span", "tm-tile", parent);
        card.id = id;
        card.sample = sample;
        return card;
      },
      save() {
        savedRack = clean(game.rackLayout);
      },
      render() {
        game.clearPlacementPreview();
        game.boardView = {
          rows: game.node("div", "tm-groups"),
          geometry: grid.geometry(650, 240, game.draft.cells.keys()),
          rack: {
            grooves: [{ clientWidth: 260 }, { clientWidth: 260 }],
            tracks: [{ children: [] }, { children: [] }],
          },
        };
        game.renderBoard();
        game.fitRack();
      },
    });
    loadControllerFunctions(
      game,
      [
        "makeDraft",
        "canReturnSelection",
        "moveSelection",
        "clearPlacementPreview",
        "previewPlacement",
        "clearBoardPan",
        "commit",
        "invalidBoardTiles",
        "positionBoardTile",
        "renderBoard",
        "fitRack",
        "sortRack",
      ],
      ["click", "pointermove", "pointerout", "pointerdown", "pointerup"],
    );
    game.makeDraft();
    game.render();
    return {
      game,
      cellAt,
      emit,
      finishPan: () => finishPan(),
      select: (id) => emit("click", game.button(null, "select", "", false, id)),
      positions: () =>
        game.boardView.rack.tracks.map(({ children }) =>
          children.map((group) =>
            group.children.map(({ id, classList }) =>
              classList.has("tm-rack-slot") ? null : id,
            ),
          ),
        ),
      ghosts: () =>
        game.boardView.rack.tracks.flatMap(({ children }) =>
          children.flatMap((group) =>
            group.children.filter(({ classList }) =>
              classList.has("tm-rack-slot"),
            ),
          ),
        ),
      staged: () =>
        game.boardView.canvas.children.filter(({ dataset }) => dataset.staged),
      saved: () => savedRack,
    };
  }

  // Confirming a preview starts each tile at its displayed slot, even when
  // the meld order differs from the order in which the tiles were selected.
  const placement = controller("runs");
  const { game } = placement;
  loadControllerFunctions(game, ["captureTiles"]);
  const rack = played.map((id) => ({
    dataset: { tileId: String(id) },
    getAttribute: () => "true",
  }));
  game.body = {
    querySelectorAll: (selector) => (selector === "[data-tile-id]" ? rack : []),
    querySelector: () => null,
  };
  game.flights = new Map();
  game.visibleRect = (tile) => tile.rect ?? { top: 300 };
  const origins = (target, slot) => {
    game.makeDraft();
    game.render();
    for (const id of played.toReversed()) placement.select(id);
    if (slot !== undefined) {
      game.previewPlacement(placement.cellAt(slot));
      const preview = [...game.boardView.preview.tiles.values()];
      preview.forEach((tile, index) => {
        tile.rect = { left: 50 * (index + 1), top: 10 };
      });
    }
    const render = game.render;
    let before;
    game.render = (focus, move) => {
      before = game.captureTiles(move);
      render(focus, move);
    };
    assert.equal(placement.emit("click", placement.cellAt(target)), true);
    game.render = render;
    return played.map((id) => before.tiles.get(String(id)).rect);
  };
  assert.deepEqual(origins(4, 4), [
    { left: 50, top: 10 },
    { left: 100, top: 10 },
    { left: 150, top: 10 },
  ]);
  assert.deepEqual(
    origins(4),
    played.map(() => ({ top: 300 })),
  );
  assert.deepEqual(
    origins(4, 5),
    played.map(() => ({ top: 300 })),
  );

  for (const mode of ["runs", "sets"]) {
    const play = controller(mode);
    play.select(existing[0]);
    assert.equal(play.emit("click", play.cellAt(-1)), true);
    assert.equal(play.staged().length, 0);
    play.select(existing[0]);
    assert.equal(play.emit("click", play.cellAt(0)), true);
    for (const id of [played[2], played[0], played[1], kept[0], kept[0]])
      play.select(id);
    const avoid = play.cellAt(1);
    const start = play.cellAt(4);
    const pointer = { isPrimary: true, pointerType: "mouse", pointerId: 1 };
    play.emit("pointermove", avoid, pointer);
    assert.equal(avoid.dataset.preview, "blocked");
    assert.equal(play.emit("click", avoid), false);
    play.emit("pointermove", start, pointer);
    assert.equal(avoid.dataset.preview, undefined);
    assert.equal(start.dataset.preview, "valid");
    const preview = [...play.game.boardView.preview.tiles.values()];
    assert.deepEqual(
      preview.map(({ id }) => id),
      played,
    );
    assert.deepEqual(
      preview.map(({ style }) => style.gridArea),
      [4, 5, 6].map((slot) => play.cellAt(slot).style.gridArea),
    );
    assert.ok(
      preview.every(({ attributes }) => attributes["aria-hidden"] === "true"),
    );
    assert.equal(play.staged().length, 0);
    play.emit("pointerout", start, { relatedTarget: null });
    assert.equal(start.dataset.preview, undefined);
    play.emit("pointerdown", start, {
      ...pointer,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    play.emit("pointermove", start, {
      ...pointer,
      clientX: 12,
      clientY: 0,
      preventDefault() {},
    });
    play.emit("pointerup", start, pointer);
    play.emit("click", start);
    assert.equal(play.staged().length, 0);
    play.finishPan();
    assert.equal(play.emit("click", start), true);
    assert.deepEqual(
      play.staged().map(({ id }) => id),
      played,
    );
    assert.ok(
      play
        .staged()
        .every(
          ({ attributes }) => attributes["aria-description"] === "stagedTile",
        ),
    );
    assert.deepEqual(play.positions(), [
      [[null, kept[0], null]],
      [[null, ...kept.slice(1)]],
    ]);
    assert.deepEqual(
      play.ghosts().map(({ id }) => id),
      played,
    );
    assert.ok(
      play
        .ghosts()
        .every(
          ({ attributes, sample }) =>
            sample && attributes["aria-hidden"] === "true",
        ),
    );
    assert.equal(play.game.commit(action([[played[0]]])), false);
    play.select(played[0]);
    assert.equal(play.game.moveSelection("hand"), true);
    assert.deepEqual(
      play.staged().map(({ id }) => id),
      played.slice(1),
    );
    assert.equal(play.positions()[0][0][0], played[0]);
    assert.deepEqual(
      play.ghosts().map(({ id }) => id),
      played.slice(1),
    );
    play.select(played[0]);
    assert.equal(play.emit("click", play.cellAt(4)), true);
    play.game.makeDraft(new Map(play.game.draft.cells));
    play.game.render();
    assert.deepEqual(
      play.staged().map(({ id }) => id),
      played,
    );
    assert.equal(play.game.commit(action([existing, played])), true);
    assert.equal(play.staged().length, 0);
    assert.equal(play.ghosts().length, 0);
    const meld =
      mode === "runs" ? kept.slice(0, 3) : [red(4), blue(4), black(4)];
    assert.deepEqual(play.positions()[0][0], meld);
    assert.deepEqual(play.saved(), { mode, rows: play.positions() });
    assert.deepEqual(play.positions().flat(2).toSorted(), kept.toSorted());

    for (const take of [
      { type: "draw" },
      { type: "timeout", incomplete: true },
    ]) {
      const draw = controller(mode);
      draw.select(played[0]);
      assert.equal(draw.emit("click", draw.cellAt(3)), true);
      assert.equal(draw.game.commit(take), true);
      assert.equal(draw.staged().length, 0);
      const expected = clean(
        grid.createRackLayout(
          draw.game.state.hands[0],
          [],
          mode,
          250,
          50,
          5,
          5,
        ),
      );
      assert.deepEqual(draw.positions(), expected.rows);
      assert.deepEqual(draw.saved(), expected);
      assert.ok(draw.positions().flat(2).includes(drawn));
    }
  }
});

test("explicit rack sorting compacts visible tiles and reserves spots for staged tiles", () => {
  const meld = run(red, 9, 10, 11);
  const loose = blue(6);
  const staged = [orange(3), black(2)];
  const rack = grid.createRackLayout(
    [loose, ...meld],
    staged,
    "runs",
    250,
    50,
    5,
    15,
  );
  assert.deepEqual(clean(rack), {
    mode: "runs",
    rows: [[meld, [loose]], [staged]],
  });
  assert.deepEqual(
    clean(grid.restoreRackLayout(rack, [loose, ...meld, ...staged])),
    clean(rack),
  );
  assert.equal(grid.restoreRackLayout(rack, [loose, ...meld]), null);
});

test("the board keeps a nearly square playable area and expands at its edges", () => {
  const at = (row, column, geometry) =>
    grid.slotAt(
      geometry.offsetX +
        (column - geometry.columnStart + 0.5) * geometry.cellWidth,
      geometry.offsetY + (row - geometry.rowStart + 0.5) * geometry.cellHeight,
      geometry,
    );
  const layout = new Map([[0, red(1)]]);
  const empty = grid.geometry(650, 480, []);
  const initial = grid.geometry(650, 480, layout.keys());
  assert.equal(initial.cellWidth * grid.columns, 650);
  const sparse = grid.geometry(
    750,
    440,
    [0, 1, 2, 3, 5, 6, 7, 8].map((column) => grid.slotForCell(0, column)),
  );
  for (const board of [empty, initial, sparse]) {
    const columns = board.lastColumn - board.firstColumn + 1;
    const rows = board.lastRow - board.firstRow + 1;
    assert.equal(columns, 13);
    assert.equal(rows, 10);
    const ratio = (columns * board.cellWidth) / (rows * board.cellHeight);
    assert.ok(ratio > 1 && ratio < 1.15);
    assert.equal(board.firstColumn - board.columnStart, 2);
    assert.equal(board.columnEnd - board.lastColumn, 2);
    assert.equal(board.firstRow - board.rowStart, 1);
    assert.equal(board.rowEnd - board.lastRow, 1);
  }
  assert.equal(grid.slotAt(0, 0, initial), undefined);
  for (const [row, col] of [
    [0, initial.columnStart],
    [0, initial.firstColumn - 1],
    [0, initial.lastColumn + 1],
    [0, initial.columnEnd],
    [initial.rowStart, 0],
    [initial.rowEnd, 0],
  ])
    assert.equal(at(row, col, initial), undefined);
  const edges = [
    [0, initial.firstColumn],
    [0, initial.lastColumn],
    [initial.firstRow, 0],
    [initial.lastRow, 0],
  ];
  for (const [index, [row, col]] of edges.entries()) {
    const slot = at(row, col, initial);
    assert.equal(slot, grid.slotForCell(row, col));
    assert.equal(grid.place(layout, blue(index + 1), slot, new Set()), true);
  }
  const expanded = grid.geometry(650, 480, layout.keys());
  assert.equal(expanded.columnStart, initial.columnStart - 1);
  assert.equal(expanded.columnEnd, initial.columnEnd + 1);
  assert.equal(expanded.rowStart, initial.rowStart - 1);
  assert.equal(expanded.rowEnd, initial.rowEnd + 1);
  assert.equal(expanded.cellWidth, initial.cellWidth);
  assert.equal(at(0, 0, expanded), 0);
  for (const [row, col] of edges)
    assert.equal(at(row, col, expanded), at(row, col, initial));
  for (const [row, col] of edges) layout.delete(grid.slotForCell(row, col));
  assert.deepEqual(grid.geometry(650, 480, layout.keys()), initial);

  const tall = grid.geometry(240, 600, [], 0.75);
  assert.ok((tall.rowEnd - tall.rowStart + 1) * tall.cellHeight >= 600);
  const lowest = grid.slotForCell(grid.maxRows - 1, 0);
  const atLimit = grid.geometry(650, 240, [lowest]);
  assert.equal(atLimit.lastRow, grid.maxRows - 1);
  assert.equal(atLimit.lastRow - atLimit.firstRow + 1, 10);
  assert.equal(atLimit.rowEnd, grid.maxRows);
  assert.equal(grid.slotForCell(grid.maxRows, 0), undefined);
});

test("board tiles fit the viewport and never outgrow the rack tiles", () => {
  for (const rack of [
    { width: 52, height: 61.359375 },
    { width: 28.25, height: 33.328125 },
  ]) {
    const maxZoom = grid.wheelZoom(0.75, -5000);
    const wide = grid.geometry(1200, 480, [0], maxZoom, rack);
    assert.equal(wide.tileWidth, rack.width);
    assert.equal(wide.tileHeight, rack.height);
    const smaller = grid.geometry(1200, 480, [0], 0.75, rack);
    assert.ok(smaller.tileWidth < wide.tileWidth);
    assert.ok(smaller.tileHeight < wide.tileHeight);
    const narrow = grid.geometry(320, 480, [], maxZoom, rack);
    assert.ok(narrow.tileWidth < rack.width);
    assert.ok(narrow.tileHeight < rack.height);
  }
});

test("the live board expands around a stationary viewport at the chosen zoom", () => {
  const initial = grid.geometry(650, 480, []);
  const viewport = { column: 2.25, row: 3.5 };
  const edge = grid.slotForCell(initial.firstRow - 1, initial.firstColumn - 1);
  const right = grid.slotForCell(initial.lastRow + 1, initial.lastColumn + 1);
  const expanded = grid.geometry(
    650,
    480,
    [edge, right],
    1,
    null,
    initial,
    viewport,
  );
  assert.ok(expanded.firstColumn < initial.firstColumn);
  assert.ok(expanded.firstRow < initial.firstRow);
  assert.ok(expanded.lastColumn > initial.lastColumn);
  assert.ok(expanded.lastRow > initial.lastRow);
  const screenPosition = (board, row, column) => {
    const scrollLeft =
      board.offsetX + (viewport.column - board.columnStart) * board.cellWidth;
    const scrollTop =
      board.offsetY + (viewport.row - board.rowStart) * board.cellHeight;
    assert.ok(scrollLeft >= 0 && scrollTop >= 0);
    return [
      board.offsetX +
        (column - board.columnStart) * board.cellWidth -
        scrollLeft,
      board.offsetY + (row - board.rowStart) * board.cellHeight - scrollTop,
    ];
  };
  assert.deepEqual(
    screenPosition(expanded, 4, 5),
    screenPosition(initial, 4, 5),
  );
  const resized = grid.geometry(
    900,
    640,
    [],
    1,
    { width: 40, height: 50 },
    expanded,
    viewport,
  );
  assert.equal(resized.cellWidth, initial.cellWidth);
  assert.equal(resized.cellHeight, initial.cellHeight);
  assert.equal(resized.firstColumn, expanded.firstColumn);
  assert.equal(resized.lastRow, expanded.lastRow);
  assert.deepEqual(
    screenPosition(resized, 4, 5),
    screenPosition(initial, 4, 5),
  );
  assert.ok(resized.columnEnd + 1 >= viewport.column + 900 / resized.cellWidth);
  assert.ok(resized.rowEnd + 1 >= viewport.row + 640 / resized.cellHeight);
  const zoomed = grid.geometry(900, 640, [], 0.8, null, resized, viewport);
  assert.equal(zoomed.cellWidth, initial.cellWidth * 0.8);
  const next = grid.geometry(900, 640, [right], 0.8, null, zoomed, viewport);
  assert.equal(next.cellWidth, zoomed.cellWidth);
  assert.equal(next.cellHeight, zoomed.cellHeight);
});

test("wheel zoom clamps both ends and keeps the same slot under the pointer", () => {
  assert.equal(grid.wheelZoom(1, 5000), 0.75);
  assert.equal(grid.wheelZoom(1, -80), 1);
  const zoomedOut = grid.wheelZoom(1, 80);
  assert.ok(zoomedOut < 1);
  const zoomedBack = grid.wheelZoom(zoomedOut, -40);
  assert.ok(zoomedBack > zoomedOut && zoomedBack < 1);
  assert.equal(grid.wheelZoom(zoomedOut, -5000), 1);
  const occupied = [grid.slotForCell(-3, -4), grid.slotForCell(10, 15)];
  const before = grid.geometry(650, 240, occupied);
  const after = grid.geometry(650, 240, occupied, zoomedOut);
  const x = 143;
  const y = 134;
  const leftBefore = -before.columnStart * before.cellWidth;
  const topBefore = -before.rowStart * before.cellHeight;
  const left = grid.zoomOffset(
    leftBefore,
    x,
    before.cellWidth,
    after.cellWidth,
  );
  const top = grid.zoomOffset(
    topBefore,
    y,
    before.cellHeight,
    after.cellHeight,
  );
  assert.equal(after.columnStart, before.columnStart);
  assert.equal(after.rowStart, before.rowStart);
  assert.equal(
    grid.slotAt(left + x, top + y, after),
    grid.slotAt(leftBefore + x, topBefore + y, before),
  );
});

test("selection order forms whole melds and fits jokers into legal positions", () => {
  const cells = new Map();
  const arrange = (ids, view) =>
    Array.from(grid.selectionOrder(cells, new Set(ids), 0, view));
  const expected = [red(2), red(3), joker, red(5)];
  for (const ids of [
    [red(5), joker, red(2), red(3)],
    [red(3), red(5), red(2), joker],
  ])
    assert.deepEqual(arrange(ids), expected);
  assert.deepEqual(arrange([black(4), red(4), blue(4)]), [
    red(4),
    blue(4),
    black(4),
  ]);
  const twoJokers = arrange([second, red(13), joker, red(10)]);
  assert.equal(rules.groupKind(twoJokers), "run");
  assert.deepEqual([twoJokers[0], twoJokers[3]], [red(10), red(13)]);
  const mixed = [red(5), blue(3), joker];
  assert.deepEqual(arrange(mixed), mixed);

  const tail = [joker, red(4), red(5)];
  const view = { board: [tail], faces: { [joker]: face(red(3)) } };
  assert.deepEqual(arrange([red(5), joker, red(4)], view), tail);
  cells.set(3, red(6));
  assert.deepEqual(arrange([red(5), red(4), joker]), tail);
});

test("a selection fits on one row and moves as a unit", () => {
  const cells = new Map([
    [0, red(7)],
    [1, joker],
    [2, red(9)],
  ]);
  const geometry = grid.geometry(650, 240, cells.keys());
  const selected = new Set([blue(2), blue(1)]);
  const before = grid.ordered(cells);
  const locked = new Set(cells.values());
  for (const [slot, protectedTiles] of [
    [1, new Set()],
    [grid.slotForCell(0, geometry.lastColumn), new Set()],
    [3, locked],
  ]) {
    assert.equal(
      grid.canPlaceSelection(cells, selected, slot, geometry, protectedTiles),
      false,
    );
    assert.equal(
      grid.placeSelection(cells, selected, slot, geometry, protectedTiles),
      false,
    );
    assert.deepEqual(grid.ordered(cells), before);
  }
  assert.equal(grid.placeSelection(cells, selected, 4, geometry, locked), true);
  assert.deepEqual([cells.get(4), cells.get(5)], [...selected]);

  const moving = new Set([joker, red(7)]);
  assert.equal(grid.placeSelection(cells, moving, -1, geometry, locked), false);
  assert.equal(
    grid.placeSelection(cells, moving, -1, geometry, new Set()),
    true,
  );
  assert.deepEqual(
    [cells.get(-1), cells.get(0), cells.get(1)],
    [joker, red(7), undefined],
  );
});

test("an edge tile can extend a group across the former border and survive a reload", () => {
  const group = [red(12), blue(12), orange(12), black(12)];
  const board = [group.slice(0, 3)];
  const hand = [red(4), group[3]];
  const state = fixture([hand, [blue(1)]], board);
  const layout = new Map(
    board[0].map((id, col) => [grid.slotForCell(-2, 10 + col), id]),
  );
  const geometry = grid.geometry(650, 240, layout.keys());
  const target = grid.slotAt(
    geometry.offsetX + (13 - geometry.columnStart + 0.5) * geometry.cellWidth,
    geometry.offsetY + (-2 - geometry.rowStart + 0.5) * geometry.cellHeight,
    geometry,
  );
  assert.equal(target, grid.slotForCell(-2, 13));
  assert.equal(
    grid.canPlace(layout, group[3], target, new Set(board.flat())),
    false,
  );
  const staged = new Map(layout);
  assert.equal(grid.place(staged, group[3], target, new Set()), true);
  assert.deepEqual(clean(grid.groups(staged)), [group]);
  const envelope = {
    version: 1,
    state,
    layoutVersion: grid.layoutVersion,
    layout: grid.ordered(layout),
    draft: grid.ordered(staged),
    clock: { deadline: null, remaining: 60_000 },
  };
  assert.deepEqual(
    clean(archive.normalize("game-rummikub", envelope)),
    clean(envelope),
  );
  const next = rules.apply(state, action(grid.groups(staged)));
  const confirmed = {
    ...envelope,
    state: next,
    layout: grid.ordered(staged),
    draft: undefined,
  };
  assert.deepEqual(
    clean(archive.normalize("game-rummikub", confirmed)),
    clean(confirmed),
  );
  assert.deepEqual(
    clean(grid.ordered(grid.arrange([group], layout))),
    clean(grid.ordered(staged)),
  );
});

test("the scrollable canvas fills the board and remains draggable", () => {
  const stylesheet = postcss.parse(read("assets/css/rummikub.css"));
  const declarations = (selector) => {
    const styles = {};
    stylesheet.walkRules(".game-rummikub " + selector, (rule) => {
      rule.walkDecls(({ prop, value }) => {
        styles[prop] = value;
      });
    });
    return styles;
  };
  const desk = declarations(".tm-desk");
  assert.equal(desk.position, "relative");
  assert.equal(desk.contain, "size");
  const viewport = declarations(".tm-groups");
  assert.equal(viewport.position, "absolute");
  assert.equal(viewport.inset, "0");
  assert.equal(viewport.overflow, "auto");
  assert.equal(viewport.cursor, "grab");
  assert.equal(declarations(".tm-groups[data-panning]").cursor, "grabbing");
  assert.equal(
    declarations(".tm-board-grid > .tm-placement-preview")["pointer-events"],
    "none",
  );
  assert.equal(
    declarations(".tm-board-grid")["background-position"].replace(/\s+/g, " "),
    "0 0, 0 0, var(--tm-board-left) var(--tm-board-top)",
  );
});

test("grid preserves joker position, rejects tampering, and supports temporary reorganization", () => {
  const board = [[red(7), joker, red(9)]];
  const layout = grid.arrange(board);
  assert.ok(grid.restore(grid.ordered(layout), board));
  assert.equal(
    grid.restore(
      [
        [0, joker],
        [1, red(7)],
        [2, red(9)],
      ],
      board,
    ),
    null,
  );
  const moved = new Map(layout);
  assert.equal(
    grid.place(moved, red(7), grid.slotForCell(1, 1), new Set()),
    true,
  );
  assert.ok(grid.restoreDraft(grid.ordered(moved), layout, [], true));
  assert.equal(grid.restoreDraft(grid.ordered(moved), layout, [], false), null);
  assert.equal(grid.canPlace(layout, blue(1), 3, new Set(board.flat())), false);
  assert.equal(grid.canPlace(layout, blue(1), 4, new Set(board.flat())), true);
});

test("AI finds a legal table split, proves an impossible opener, and falls back when workers fail", async () => {
  const board = [run(blue, 1, 2, 3, 4), [red(4), orange(4), black(4)]];
  const state = fixture([[red(3), red(5)], [blue(7)]], board);
  const view = rules.view(state);
  assert.equal(Object.hasOwn(view, "hands"), false);
  assert.equal(Object.hasOwn(view, "deck"), false);
  const reachable = first(view);
  assert.ok(reachable && valid(view, reachable));
  const noPlay = rules.view(fixture([run(blue, 1, 2, 3), [red(1)]]));
  assert.equal(first(noPlay), null);
  const service = engine({ spawn: async () => null });
  const result = await new Promise((resolve) =>
    service.request([view], "normal", (actions, degraded) =>
      resolve({ actions, degraded }),
    ),
  );
  assert.equal(result.degraded, true);
  assert.ok(rules.apply(state, result.actions[0]));
  const checked = await new Promise((resolve) =>
    service.request([noPlay, view], "exact", resolve),
  );
  assert.equal(checked[0], null);
  assert.ok(valid(view, checked[1]));
  service.dispose();
});

test("worker timeout uses a legal fallback and ignores late replies", async () => {
  const state = fixture([run(red, 9, 10, 11), [blue(1)]]);
  const view = rules.view(state);
  let timeout;
  let sent;
  let terminated = false;
  const worker = {
    postMessage(message) {
      sent = message;
    },
    terminate() {
      terminated = true;
    },
  };
  const service = engine({
    spawn: () => worker,
    timers: {
      setTimeout(callback) {
        timeout = callback;
        return 1;
      },
      clearTimeout() {
        timeout = null;
      },
    },
  });
  const replies = [];
  service.request([view], "hard", (actions, degraded) =>
    replies.push({ actions, degraded }),
  );
  await new Promise(setImmediate);
  assert.ok(sent && timeout);
  timeout();
  assert.equal(terminated, true);
  assert.equal(replies[0].degraded, true);
  assert.ok(rules.apply(state, replies[0].actions[0]));
  worker.onmessage({ data: { id: sent.id, actions: [{ type: "pass" }] } });
  assert.equal(replies.length, 1);
  service.dispose();
});

function loadControllerFunctions(game, names, events = []) {
  game.room ??= null;
  const source = read("assets/js/games/rummikub.js");
  const registration = acorn
    .parse(source, { ecmaVersion: "latest" })
    .body.find(
      ({ expression }) => expression?.callee?.property?.name === "register",
    ).expression;
  const create = registration.arguments[0].properties.find(
    ({ key }) => key.name === "create",
  );
  const functions = create.value.body.body.filter(({ id }) =>
    names.includes(id?.name),
  );
  assert.equal(functions.length, names.length);
  const listeners = create.value.body.body.filter(
    ({ expression }) =>
      expression?.callee?.object?.name === "root" &&
      expression.callee.property.name === "addEventListener" &&
      events.includes(expression.arguments[0].value),
  );
  assert.equal(listeners.length, events.length);
  vm.runInContext(
    [...functions, ...listeners]
      .map(({ start, end }) => source.slice(start, end))
      .join("\n"),
    game,
  );
}

test("finished rounds and matches keep the board open and reveal each seat's tiles and score", () => {
  function node(tag, className, parent, textContent) {
    const element = {
      tag,
      className,
      textContent,
      classList: new Set(),
      dataset: {},
      children: [],
      append(...children) {
        this.children.push(...children);
        children.forEach((child) => {
          child.parentNode = this;
        });
      },
      replaceChildren() {
        this.children.length = 0;
      },
      setAttribute() {},
    };
    parent?.append(element);
    return element;
  }
  const root = Object.assign(node("div", "game-rummikub"), {
    contains: () => false,
  });
  root.dataset.view = "table";
  const notice = node("div", "tm-notice");
  const body = node("div", "tm-body", root);
  const status = node("div", "tm-status", notice);
  const header = node("div", "tm-header", root);
  const state = fixture(
    [[red(1), red(2)], [orange(3)], []],
    [run(blue, 9, 10, 11)],
  );
  const flights = new Map();
  const game = vm.createContext({
    node,
    rules,
    state,
    root,
    notice,
    body,
    header,
    status,
    flights,
    document: { activeElement: null },
    signal: {},
    t(key, data) {
      if (key === "tileCount") return String(data.count);
      if (data?.score !== undefined) return key + " " + data.score;
      return key;
    },
    i18n: { locale: "en" },
    player: (seat) => String(seat),
    setup: false,
    paused: false,
    shellPaused: false,
    computerPlay: { seat: 2, handCount: 1, opened: true, faces: {} },
    scrollRegions: [],
    selected: new Set(),
    draft: { changed: false },
    progress: {},
    gameNumber: {},
    roundNumber: {},
    message: {},
    saveWarning: false,
    timeoutDraw: null,
    degraded: false,
    switches: node("div", "tm-switches", header),
    editable: () => !rules.finished(game.state),
    rememberBoard() {},
    clearBoardInteraction() {},
    fitBoard() {},
    renderClock() {},
    captureTiles: () => ({}),
    clearFlights: () => flights.clear(),
    schedule() {},
    withIcon: (el) => el,
    button(parent, action, text, disabled) {
      return Object.assign(node("button", "", parent, text), {
        action,
        disabled,
      });
    },
    tile(parent, id, action, disabled, sample) {
      assert.equal(action, null);
      assert.equal(sample, true);
      node("span", "tm-tile", parent, id);
    },
    renderRack(parent, active) {
      node("div", "tm-rack", parent).active = active;
    },
  });
  loadControllerFunctions(game, ["render", "renderTable"]);
  const board = () =>
    body.children[0].children.find(
      ({ className }) => className === "tm-panel tm-desk",
    );
  const stockPanel = () =>
    body.children[0].children
      .find(({ className }) => className === "tm-rail")
      .children.find(({ className }) => className === "tm-panel tm-draw-panel");
  const actions = () =>
    stockPanel().children.find(
      ({ className }) => className === "tm-turn-actions",
    )?.children ?? [];
  const seatFields = (index) =>
    body.children[0].children[0].children.map(
      (seat) => seat.children[1].children[index],
    );
  const remaining = () => seatFields(1);
  game.render();
  assert.ok(board());
  const [draw] = stockPanel().children;
  assert.equal(draw.action, "draw");
  assert.equal(
    draw.children[0].children[0].textContent,
    String(state.deck.length),
  );
  assert.equal(status.textContent, "playing");
  assert.equal(
    actions().some(({ action }) => action === "next-game"),
    false,
  );
  assert.deepEqual(
    remaining().map(({ textContent }) => textContent),
    ["2", "1", "1"],
  );
  assert.ok(
    seatFields(2).every(({ className }) => className === "tm-seat-opening"),
  );
  assert.ok(seatFields(3).every((field) => field === undefined));
  game.computerPlay = null;
  game.render();
  assert.equal(root.dataset.view, "table");
  assert.ok(board());
  assert.equal(status.textContent, "won");
  assert.deepEqual(
    actions().map(({ action }) => action),
    ["next-game"],
  );
  const [human, opponent, winner] = remaining();
  assert.deepEqual(
    human.children.map(({ textContent }) => textContent),
    [red(1), red(2)],
  );
  assert.deepEqual(
    opponent.children.map(({ textContent }) => textContent),
    [orange(3)],
  );
  assert.equal(winner.textContent, "0");
  assert.ok(
    seatFields(2).every(({ className }) => className === "tm-seat-score"),
  );
  assert.deepEqual(
    seatFields(2).map(({ textContent }) => textContent),
    ["roundScore -3", "roundScore -3", "roundScore +6"],
  );
  assert.deepEqual(
    seatFields(3).map(({ textContent }) => textContent),
    ["cumulativeScore -3", "cumulativeScore -3", "cumulativeScore +6"],
  );
  assert.equal(
    body.children[0].children.find(({ className }) => className === "tm-rack")
      .active,
    false,
  );
  const priorScores = [0, 2, 1];
  game.state = { ...state, results: [priorScores] };
  game.render();
  assert.deepEqual(
    seatFields(3).map(({ textContent }) => textContent),
    ["cumulativeScore 0", "cumulativeScore -5", "cumulativeScore +5"],
  );
  game.state = { ...state, results: [priorScores, priorScores] };
  game.render();
  assert.ok(board());
  assert.equal(status.textContent, "matchWon");
  assert.deepEqual(actions(), []);
  assert.equal(remaining()[1].children[0].textContent, orange(3));
  assert.equal(seatFields(2)[2].textContent, "roundScore +6");
  assert.deepEqual(
    seatFields(3).map(({ textContent }) => textContent),
    ["totalScore +3", "totalScore -7", "totalScore +4"],
  );
});

test("computer turns vary their pauses and play before the clock runs out", () => {
  const play = action([run(red, 9, 10, 11)]);
  const state = fixture(
    [[black(1)], [...play.board[0], blue(4)], [orange(1)]],
    [],
    { turn: 1 },
  );

  function controller(currentState = state, variation = 0.5) {
    let now = 0;
    let pending = null;
    const timers = new Map();
    const moves = [];
    const game = vm.createContext({
      rules,
      ai,
      state: currentState,
      busy: false,
      clock: null,
      tick: null,
      timer: null,
      paused: false,
      degraded: false,
      knownPlays: [],
      computerPlay: null,
      performance: { now: () => now },
      Date: { now: () => now },
      Math: Object.assign(Object.create(Math), { random: () => variation }),
      blocked: () => game.paused,
      remaining: () => Math.max(0, game.clock.deadline - now),
      setTimeout(callback, delay) {
        const id = Symbol();
        timers.set(id, { callback, at: now + delay });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
      engine: {
        request(views, mode, done) {
          assert.equal(pending, null);
          pending = done;
        },
        cancel() {
          pending = null;
        },
      },
      renderClock() {},
      save() {},
      clearBoardInteraction() {},
      clearFlights() {},
      commit(move) {
        const next = rules.apply(game.state, move);
        if (!next) return false;
        game.clearTimeout(game.tick);
        game.clock = null;
        game.tick = null;
        game.state = next;
        moves.push([now, move.type]);
        game.schedule();
        return true;
      },
    });
    loadControllerFunctions(game, [
      "computerThinkTime",
      "schedule",
      "stop",
      "expire",
      "tickClock",
    ]);
    return {
      game,
      moves,
      get solving() {
        return pending !== null;
      },
      reply(move, fallbackUsed = false) {
        assert.ok(pending, "the solver starts as soon as its turn starts");
        const done = pending;
        pending = null;
        done([move], fallbackUsed);
      },
      advance(to) {
        for (;;) {
          const next = [...timers].sort(([, a], [, b]) => a.at - b.at)[0];
          if (!next || next[1].at > to) break;
          const [id, { at, callback }] = next;
          timers.delete(id);
          now = at;
          callback();
        }
        now = to;
      },
    };
  }

  const normal = controller();
  normal.game.schedule();
  assert.equal(normal.solving, true);
  normal.advance(200);
  normal.reply(play);
  normal.advance(3784);
  assert.deepEqual(normal.moves, []);
  normal.advance(3785);
  assert.deepEqual(normal.moves, [[3785, "play"]]);
  assert.equal(normal.solving, true);
  normal.advance(6500);
  normal.reply(rules.drawAction(rules.view(normal.game.state)), true);
  assert.equal(normal.game.degraded, true);
  assert.deepEqual(normal.moves, [
    [3785, "play"],
    [6500, "draw"],
  ]);

  const fastDraw = controller(state, 0);
  fastDraw.game.schedule();
  fastDraw.reply(rules.drawAction(rules.view(state)));
  fastDraw.advance(1799);
  assert.deepEqual(fastDraw.moves, []);
  fastDraw.advance(1800);
  assert.deepEqual(fastDraw.moves, [[1800, "draw"]]);

  const split = controller(
    fixture(
      [[black(1)], [red(3), red(5), blue(5)], [orange(1)]],
      [run(blue, 1, 2, 3, 4), [red(4), orange(4), black(4)]],
      { turn: 1 },
    ),
    0.8,
  );
  split.game.schedule();
  split.reply(
    action([
      run(blue, 1, 2, 3),
      run(red, 3, 4, 5),
      [blue(4), orange(4), black(4)],
    ]),
  );
  split.advance(5859);
  assert.deepEqual(split.moves, []);
  split.advance(5860);
  assert.deepEqual(split.moves, [[5860, "play"]]);

  const paused = controller();
  paused.game.knownPlays[1] = play;
  paused.game.schedule();
  paused.advance(500);
  paused.game.paused = true;
  paused.game.stop();
  paused.advance(1500);
  assert.deepEqual(paused.moves, []);
  paused.game.paused = false;
  paused.game.schedule();
  paused.advance(5284);
  assert.deepEqual(paused.moves, []);
  paused.advance(5285);
  assert.deepEqual(paused.moves, [[5285, "play"]]);

  const timed = controller();
  timed.game.clock = { remaining: 250, deadline: null };
  timed.game.schedule();
  timed.reply(play);
  timed.advance(149);
  assert.deepEqual(timed.moves, []);
  timed.advance(150);
  assert.deepEqual(timed.moves, [[150, "play"]]);

  const expired = controller();
  expired.game.clock = { remaining: 250, deadline: null };
  expired.game.schedule();
  expired.advance(251);
  assert.deepEqual(expired.moves, [[251, "timeout"]]);
});

test("computer rearrangement steps use a free cell to break placement cycles", () => {
  const [first, second, third, fixed, added] = run(red, 1, 2, 3, 4, 5);
  const previous = new Map([
    [0, first],
    [1, second],
    [2, third],
    [3, fixed],
  ]);
  const target = new Map([
    [0, second],
    [1, third],
    [2, first],
    [3, fixed],
    [4, added],
  ]);
  const cells = new Map(previous);
  const steps = grid.playSteps(previous, target);
  assert.equal(steps.length, 5);
  assert.equal(target.has(steps[0].to), false);
  for (const { id, from, to } of steps) {
    assert.equal(cells.has(to), false);
    assert.notEqual(id, fixed);
    if (from !== undefined) {
      assert.equal(cells.get(from), id);
      cells.delete(from);
    }
    cells.set(to, id);
  }
  assert.deepEqual(cells, target);
  assert.equal(steps.at(-1).id, added);
});

test("computer plays move one board tile at a time before starting the next turn", () => {
  const state = fixture(
    [[black(1)], [red(3), red(5), blue(5)]],
    [run(blue, 1, 2, 3, 4), [red(4), orange(4), black(4)]],
    { turn: 1 },
  );
  const play = action([
    run(blue, 1, 2, 3),
    run(red, 3, 4, 5),
    [blue(4), orange(4), black(4)],
  ]);
  const committedCells = grid.arrange(state.board);
  const original = new Map(committedCells);
  const timers = new Map();
  const rendered = [];
  const saved = [];
  let nextClock = 0;
  const game = vm.createContext({
    state,
    rules,
    grid,
    committedCells,
    computerPlay: null,
    timer: null,
    tick: null,
    clock: null,
    busy: false,
    boardView: null,
    paused: false,
    blocked: () => game.paused,
    newClock: () => ({ remaining: 60_000, deadline: null }),
    tickClock: () => ++nextClock,
    makeDraft() {},
    save: () => saved.push(new Map(game.committedCells)),
    render(_, move) {
      const playback = game.computerPlay;
      rendered.push({
        move: move?.id,
        count: playback?.handCount,
        cells: new Map(playback?.cells ?? game.committedCells),
      });
    },
    engine: { cancel() {} },
    clearBoardInteraction() {},
    clearFlights() {},
    setTimeout(callback, delay) {
      const id = Symbol();
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  loadControllerFunctions(game, [
    "commit",
    "placementDuration",
    "placementInterval",
    "playComputerStep",
    "schedule",
    "stop",
  ]);
  function advance(delay) {
    assert.equal(timers.size, 1);
    const [[id, step]] = timers;
    assert.equal(step.delay, delay);
    timers.delete(id);
    step.callback();
  }

  assert.equal(game.commit(play), true);
  assert.deepEqual(saved, [new Map(game.committedCells)]);
  assert.deepEqual(rendered[0], { move: undefined, count: 3, cells: original });
  advance(0);
  game.paused = true;
  game.stop();
  assert.equal(timers.size, 0);
  assert.equal(nextClock, 0);
  game.paused = false;
  game.schedule();
  advance(0);
  for (let index = 0; index < 3; index++) advance(470);
  assert.equal(nextClock, 0);
  advance(470);
  assert.equal(nextClock, 1);
  assert.equal(timers.size, 0);
  assert.deepEqual(
    rendered.slice(1, -1).map(({ move, count }) => [move, count]),
    [
      [blue(4), 3],
      [orange(4), 3],
      [black(4), 3],
      [red(3), 2],
      [red(5), 1],
    ],
  );
  for (let index = 1; index < rendered.length - 1; index++) {
    const { cells: before } = rendered[index - 1];
    const { move, cells } = rendered[index];
    assert.deepEqual(
      [...cells].filter(([, id]) => id !== move),
      [...before].filter(([, id]) => id !== move),
    );
  }
  assert.deepEqual(rendered.at(-1).cells, new Map(game.committedCells));
});

test("computer placement preserves the viewport and stationary tile elements", () => {
  const stationaryId = blue(1);
  const movingId = blue(2);
  const cards = new Map();
  const createCard = (id) => {
    const card = {
      dataset: { tileId: String(id) },
      style: {},
      remove: () => cards.delete(id),
    };
    cards.set(id, card);
    return card;
  };
  const stationary = createCard(stationaryId);
  const moving = createCard(movingId);
  const hint = {};
  const count = {};
  const canvas = {
    querySelector: () => moving,
    querySelectorAll: () => [...cards.values()],
  };
  const rows = { querySelector: () => hint };
  const game = vm.createContext({
    rules,
    grid,
    computerPlay: {
      seat: 1,
      handCount: 1,
      faces: {},
      cells: new Map([
        [0, stationaryId],
        [1, movingId],
      ]),
      steps: [{ id: movingId, from: 1, to: 2 }],
      index: 0,
    },
    timer: null,
    boardView: { canvas, rows, geometry: grid.geometry(650, 240, [0, 1, 2]) },
    body: { querySelector: () => count },
    flightLayer: {},
    blocked: () => false,
    revealSlot() {
      assert.fail("Computer placement moved the viewport");
    },
    captureTiles() {},
    clearFlights() {},
    render() {
      assert.fail("Computer placement rebuilt the table");
    },
    tile: (_, id) => createCard(id),
    t: (_, { count }) => String(count),
    setTimeout() {},
  });
  loadControllerFunctions(game, [
    "placementDuration",
    "placementInterval",
    "playComputerStep",
    "positionBoardTile",
    "invalidBoardTiles",
  ]);
  game.playComputerStep();
  assert.equal(cards.get(stationaryId), stationary);
  assert.equal(cards.get(movingId).dataset.boardSlot, 2);
  assert.equal(game.boardView.rows, rows);
  assert.equal(hint.hidden, true);
  assert.equal(count.textContent, "1");
});

test("tile flights preserve rack styling and follow placements and returns at the acting player's seat", () => {
  const css = read("assets/css/rummikub.css");
  assert.doesNotMatch(
    css,
    /\.tm-in-flight:focus-visible\s*\{[^}]*opacity:\s*1/,
  );
  assert.match(
    css,
    /button\.tm-tile\.tm-flying-tile\s*\{[^}]*transition:\s*none/,
  );
  const old = red(8);
  const left = run(red, 9, 10, 11);
  const right = run(blue, 1, 2, 3);
  const committedCells = new Map([
    [0, old],
    ...left.map((id, index) => [index + 1, id]),
    ...right.map((id, index) => [index + 5, id]),
  ]);
  const rect = (left) => ({ left, top: 5, width: 45, height: 55 });
  const played = [];
  const hidden = new Set();
  const tiles = grid.ordered(committedCells).map(([slot, id]) => ({
    dataset: { tileId: String(id) },
    getAttribute(name) {
      return this[name] ?? null;
    },
    rect: rect(slot * 50),
    classList: {
      add: () => hidden.add(id),
      remove: () => hidden.delete(id),
    },
    closest: () => null,
    cloneNode() {
      const classes = new Set();
      return {
        classList: { add: (name) => classes.add(name), remove() {} },
        style: {},
        remove() {},
        animate(keyframes, options) {
          const animation = {
            cancel() {
              this.cancelled = true;
            },
          };
          played.push({
            id,
            options,
            animation,
            classes,
            style: this.style,
            keyframes,
          });
          return animation;
        },
      };
    },
  }));
  const game = vm.createContext({
    flights: new Map(),
    root: { getBoundingClientRect: () => rect(0) },
    body: {
      querySelector: () => null,
      querySelectorAll: (selector) =>
        selector === ".tm-seat-icon"
          ? [450, 600].map((x) => ({ getBoundingClientRect: () => rect(x) }))
          : tiles.toReversed(),
    },
    flightLayer: { append() {} },
    visibleRect: (tile) => tile.rect,
  });
  loadControllerFunctions(game, [
    "captureTiles",
    "flyTiles",
    "removeFlight",
    "onlineMove",
    "placementDuration",
    "placementInterval",
  ]);
  game.flyTiles(
    {
      tiles: new Map([[String(old), { rect: rect(100) }]]),
      seats: [rect(450), rect(450)],
    },
    { type: "computer-step", seat: 1, id: old, duration: 400 },
  );
  assert.deepEqual(
    played.map(({ id, options }) => [id, options.duration]),
    [[old, 400]],
  );
  assert.deepEqual(hidden, new Set([old]));
  played[0].animation.onfinish();
  assert.equal(hidden.size, 0);

  // A changed viewport rectangle is not a move for a stationary board tile.
  played.length = 0;
  const stationary = tiles.find((tile) => tile.dataset.tileId === String(old));
  stationary.dataset.boardSlot = "0";
  game.flyTiles(
    {
      tiles: new Map([
        [String(old), { rect: rect(100), slot: "0", pressed: false }],
      ]),
    },
    { type: "position" },
  );
  assert.equal(played.length, 0);
  stationary["aria-pressed"] = "true";
  game.flyTiles(
    {
      tiles: new Map([
        [String(old), { rect: rect(100), slot: "0", pressed: false }],
      ]),
    },
    { type: "select" },
  );
  assert.equal(played.length, 1);
  // Re-rendering an unchanged destination keeps the running animation.
  const originalFlight = game.flights.get(String(old));
  const replacement = { ...stationary };
  tiles[tiles.indexOf(stationary)] = replacement;
  game.flyTiles(
    {
      tiles: new Map([
        [
          String(old),
          { rect: rect(65), slot: "0", pressed: true, flying: true },
        ],
      ]),
    },
    { type: "position" },
  );
  assert.equal(game.flights.get(String(old)), originalFlight);
  assert.equal(originalFlight.destination, replacement);
  assert.equal(played.length, 1);
  // A fast second move starts from the currently visible position.
  replacement.rect = rect(200);
  replacement.dataset.boardSlot = "4";
  game.flyTiles(
    {
      tiles: new Map([
        [
          String(old),
          { rect: rect(65), slot: "0", pressed: true, flying: true },
        ],
      ]),
    },
    { type: "position" },
  );
  assert.equal(originalFlight.animation.cancelled, true);
  assert.equal(
    played[1].keyframes[0].transform,
    "translate(-135px, 0px) scale(1, 1)",
  );
  originalFlight.animation.onfinish();
  assert.equal(hidden.has(old), true);
  played[1].animation.onfinish();
  assert.equal(hidden.has(old), false);
  replacement.rect = rect(0);
  delete replacement["aria-pressed"];
  delete replacement.dataset.boardSlot;

  played.length = 0;
  game.flyTiles(
    { tiles: new Map(), seats: [rect(450), rect(450)] },
    { type: "computer-step", seat: 1, id: left[0], duration: 400 },
  );
  assert.deepEqual(
    played.map(({ id }) => id),
    [left[0]],
  );
  const computerOrigin = played[0].keyframes[0].transform;
  played[0].animation.onfinish();

  const rackTile = tiles[0];
  rackTile.closest = (selector) => (selector === ".tm-rack-tiles" ? {} : null);
  played.length = 0;
  game.flyTiles(
    { tiles: new Map([[rackTile.dataset.tileId, { rect: rect(100) }]]) },
    { type: "sort" },
  );
  assert.deepEqual(
    [...played[0].classes],
    ["tm-flying-tile", "tm-rack-flight"],
  );
  played[0].animation.onfinish();

  // Remote edits reveal rack tiles before the player confirms the turn.
  game.room = { online: { seat: 1 } };
  game.state = { turn: 0, deckCount: 50, staged: [old] };
  const next = { ...game.state, operation: "edit", staged: [old, ...left] };
  const before = {
    tiles: new Map([[String(old), { rect: rect(100) }]]),
    seats: [rect(450), rect(600)],
  };
  for (const tile of tiles) {
    if (left.includes(Number(tile.dataset.tileId)))
      tile.dataset.staged = "true";
  }
  played.length = 0;
  game.flyTiles(before, game.onlineMove(next));
  const arrivals = played.filter(({ id }) => left.includes(id));
  assert.equal(arrivals.length, left.length);
  assert.equal(
    arrivals.find(({ id }) => id === left[0]).keyframes[0].transform,
    computerOrigin,
  );
  assert.deepEqual(
    left.map((id) => arrivals.find((flight) => flight.id === id).options.delay),
    [0, 470, 940],
  );
  assert.ok(arrivals.every(({ options }) => options.duration === 400));
  for (const arrival of arrivals.filter(({ options }) => options.delay > 0)) {
    assert.equal(arrival.options.fill, "forwards");
    assert.equal(arrival.style.opacity, "0");
  }
  assert.ok(left.every((id) => hidden.has(id)));
  assert.equal(
    played.find(({ id }) => id === old).keyframes[0].transform,
    "translate(100px, 0px) scale(1, 1)",
  );
  // Confirming the turn while the second and third tiles wait must not
  // expose the finished meld or restart all its flights at once.
  for (const flight of game.flights.values())
    flight.ghost.getBoundingClientRect = () => rect(300);
  game.state = next;
  const confirmed = game.onlineMove({ ...next, operation: "play", staged: [] });
  const pending = game.captureTiles(confirmed);
  for (const tile of tiles) delete tile.dataset.staged;
  game.flyTiles(pending, confirmed);
  assert.equal(played.length, left.length + 1);
  for (const { animation } of played) animation.onfinish();
  assert.equal(hidden.size, 0);
  const settled = {
    ...before,
    tiles: new Map(
      tiles.map((tile) => [tile.dataset.tileId, { rect: tile.rect }]),
    ),
  };
  played.length = 0;
  game.flyTiles(
    settled,
    game.onlineMove({ ...next, operation: "play", staged: [] }),
  );
  assert.equal(played.length, 0);
  assert.equal(game.onlineMove(next).fromSeat, undefined);

  // Withdrawing a queued tile cancels it before either animation is visible.
  const last = left.at(-1);
  const pendingId = String(last);
  const withoutLast = { ...next, staged: next.staged.slice(0, -1) };
  game.state = { ...next, staged: [old] };
  const batch = game.onlineMove(next);
  const fewer = new Map(settled.tiles);
  fewer.delete(pendingId);
  game.flyTiles({ ...before, tiles: fewer }, batch);
  assert.equal(played.length, 1);
  assert.equal(played[0].options.delay, 940);
  game.state = next;
  const undo = game.onlineMove(withoutLast);
  const waiting = game.captureTiles(undo);
  const [queued] = tiles.splice(
    tiles.findIndex((tile) => tile.dataset.tileId === pendingId),
    1,
  );
  game.flyTiles(waiting, undo);
  assert.equal(played.length, 1);
  assert.equal(played[0].animation.cancelled, true);
  assert.equal(game.flights.size, 0);
  tiles.push(queued);
  played.length = 0;

  // A remote return reverses the flight, including a tile still in transit.
  const returning = String(left[0]);
  const partial = { ...next, staged: [old, ...left.slice(1)] };
  const move = game.onlineMove(partial);
  const snapshot = game.captureTiles(move);
  const [removed] = tiles.splice(
    tiles.findIndex((tile) => tile.dataset.tileId === returning),
    1,
  );
  game.flyTiles(snapshot, move);
  assert.equal(played.length, 1);
  assert.equal(played[0].id, left[0]);
  assert.equal(played[0].keyframes[1].opacity, 0);
  assert.equal(played[0].options.duration, 400);
  const seatCenter = before.seats[0].left + before.seats[0].width / 2;
  assert.equal(
    parseFloat(played[0].style.left) + parseFloat(played[0].style.width) / 2,
    seatCenter,
  );
  const returningFlight = game.flights.get(returning);
  returningFlight.ghost.getBoundingClientRect = () => rect(225);
  game.state = partial;
  const replay = game.onlineMove(next);
  const midair = game.captureTiles(replay);
  game.flyTiles(midair);
  assert.equal(game.flights.get(returning), returningFlight);
  tiles.push(removed);
  game.flyTiles(midair, replay);
  assert.equal(played[0].animation.cancelled, true);
  assert.equal(
    played[1].keyframes[0].transform,
    "translate(175px, 0px) scale(1, 1)",
  );
  game.flights.get(returning).ghost.getBoundingClientRect = () => rect(150);
  game.state = next;
  const reset = game.onlineMove({ ...next, operation: "reset", staged: [] });
  const interrupted = game.captureTiles(reset);
  tiles.length = 0;
  played.length = 0;
  game.flyTiles(interrupted, reset);
  assert.equal(played.length, next.staged.length);
  const reversed = played.find(({ id }) => id === left[0]);
  const offset = 150 - parseFloat(reversed.style.left);
  assert.ok(
    reversed.keyframes[0].transform.startsWith(`translate(${offset}px,`),
  );
  assert.deepEqual(
    next.staged.map(
      (id) => played.find((flight) => flight.id === id).options.delay,
    ),
    [0, 70, 140, 210],
  );
  for (const { animation } of played) animation.onfinish();
  assert.equal(game.flights.size, 0);
  const draw = game.onlineMove({
    ...next,
    turn: 1,
    operation: "draw",
    deckCount: 49,
    staged: [],
  });
  assert.equal(draw.type, "draw");
  assert.deepEqual(draw.toSeat, next.staged);
  assert.equal(draw.seat, 0);
  game.state = { ...game.state, turn: 1, staged: [] };
  assert.equal(game.onlineMove({ ...next, turn: 1 }).fromSeat, undefined);
  game.state = { ...next, turn: 1 };
  assert.equal(game.onlineMove({ ...partial, turn: 1 }).toSeat, undefined);
});

test("remote draws fly from the stock to the previous turn's seat, including seat zero", () => {
  const rect = (left) => ({ left, top: 0, width: 40, height: 60 });
  const seats = [0, 1, 2, 3].map((seat) => rect(100 + seat * 100));
  const stockRect = rect(550);
  const played = [];
  const stock = {
    dataset: {},
    getAttribute: () => null,
    closest: () => null,
    cloneNode: () => ({
      classList: { add() {}, remove() {} },
      style: {},
      remove() {},
      animate(keyframes, options) {
        played.push({ style: this.style, keyframes, options });
        return { cancel() {} };
      },
    }),
  };
  const game = vm.createContext({
    room: { online: { seat: 2 } },
    flights: new Map(),
    root: { getBoundingClientRect: () => rect(0) },
    body: { querySelectorAll: () => [] },
    flightLayer: { append() {} },
  });
  loadControllerFunctions(game, ["onlineMove", "flyTiles", "removeFlight"]);
  const before = { stock, stockRect, seats };
  for (const turn of [0, 1, 2, 3]) {
    game.state = { turn, deckCount: 50, staged: [] };
    const next = {
      turn: (turn + 1) % seats.length,
      operation: "draw",
      deckCount: 49,
      staged: [],
    };
    played.length = 0;
    game.flyTiles(before, game.onlineMove(next));
    if (turn === game.room.online.seat) {
      assert.equal(played.length, 0);
      continue;
    }
    assert.equal(played.length, 1);
    const { style, keyframes, options } = played[0];
    const left = parseFloat(style.left);
    assert.equal(left + parseFloat(style.width) / 2, seats[turn].left + 20);
    assert.ok(
      keyframes[0].transform.startsWith(
        `translate(${stockRect.left - left}px,`,
      ),
    );
    assert.equal(keyframes[1].opacity, 0);
    assert.equal(options.duration, 480);
    game.flights.get("stock").animation.onfinish();
    assert.equal(game.flights.size, 0);
    game.state = next;
    game.flyTiles(before, game.onlineMove(next));
    assert.equal(played.length, 1);
  }
});

test("the solver proves a blocked rack and finds plays on a crowded table", async () => {
  const highs = await require("highs")();
  const impossible = fixture([[blue(13)], [black(7)]], [run(red, 1, 2, 3)]);
  assert.equal(
    ai.optimize(highs, rules.view(impossible), 1, true).impossible,
    true,
  );
  let state = rules.create(3, "normal", 1, false);
  while (!rules.checking(state) && !rules.finished(state) && state.moves < 160)
    state = rules.apply(state, ai.fallback(rules.view(state)));
  assert.ok(rules.checking(state));
  assert.ok(state.board.flat().length > 85);
  const view = rules.view(state, 1);
  const { action: playable } = ai.optimize(highs, view, 2, true);
  assert.ok(playable && valid(view, playable));
  assert.equal(rules.resolveBlocked(state, Boolean(playable)).stalled, false);
});

test(
  "the packaged worker runs the solver and reports legal moves",
  { timeout: 8000 },
  async () => {
    load("assets/vendor/rummikub/worker-source.js");
    const { rummikubWorkerSource } = context.WorkTimeApp.games;
    const worker = new Worker(
      `
    const { parentPort, workerData } = require("node:worker_threads");
    const vm = require("node:vm");
    const self = {
      location: { href: "blob:https://example.invalid/rummikub" },
      postMessage: (value) => parentPort.postMessage(value),
    };
    const context = { self, WorkerGlobalScope: function () {}, performance, atob,
      TextDecoder, TextEncoder, setTimeout, clearTimeout };
    vm.runInNewContext(workerData, context);
    vm.runInContext("optimizer.then((engine) => self.postMessage({ ready: !!engine }))", context);
    parentPort.on("message", (data) => self.onmessage({ data }));
  `,
      { workerData: rummikubWorkerSource, eval: true },
    );
    try {
      const state = fixture([[red(9), red(10), joker], [blue(1)]]);
      const views = [rules.view(state, 0), rules.view(state, 1)];
      let initialized;
      const response = await new Promise((resolve, reject) => {
        worker.on("error", reject);
        worker.on("exit", (code) => reject(Error("Worker exited: " + code)));
        worker.on("message", (message) => {
          if ("ready" in message) initialized = message.ready;
          if (message.actions) resolve(message);
        });
        worker.postMessage({ id: 1, views: clean(views), mode: "exact" });
      });
      assert.equal(initialized, true);
      assert.equal(response.id, 1);
      assert.ok(valid(views[0], response.actions[0]));
      assert.equal(response.actions[1], null);
    } finally {
      await worker.terminate();
    }
  },
);

test("catalog, locale, and offline manifest switch to Rummikub", async () => {
  context.WorkTimeApp.services.assets = { scripts() {} };
  load("assets/js/games/registry.js");
  load("assets/js/games/catalog.js");
  const games = context.WorkTimeApp.games;
  const entry = games.get("game-rummikub");
  assert.ok(entry);
  assert.equal(games.get("game-tile-meld"), undefined);
  await games.prepareArchive(["game-tile-meld", entry.id]);
  for (const asset of [...entry.rules, entry.source, entry.style])
    assert.ok(read(asset));
  const shell = { self: {} };
  vm.runInNewContext(read("offline-shell.js"), shell);
  const { version } = require(path.join(root, "package.json"));
  assert.ok(
    shell.self.WORKTIME_SHELL.cache.startsWith(`worktime-shell-${version}-`),
  );
  const manifests = JSON.stringify(shell.self.WORKTIME_SHELL);
  assert.match(manifests, /assets\/vendor\/rummikub\/worker-source\.js/);
  assert.doesNotMatch(manifests, /tile-meld/);
  assert.match(
    read("assets/js/locales/runtime/zh-CN.js"),
    /"games\.rummikub\.name":"拉密"/,
  );
  assert.doesNotMatch(read("assets/js/locales/runtime/zh-CN.js"), /"彩序"/);
  assert.match(
    read("assets/js/locales/runtime/games/zh-CN.js"),
    /"games\.rummikub\.emptyBoard":"点击选牌，再点格子放牌。"/,
  );
  if (published) {
    const { version: installed } = JSON.parse(
      read(".worktime-installed-version"),
    );
    assert.equal(installed, version);
  }
});
